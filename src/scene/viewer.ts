import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  LEVEL1_Y,
  LEVEL2_Y,
  ROOMS,
  VIEW_PRESETS,
  type RoomDefinition,
  type SiteGroundMode,
  type ViewMode,
  type ViewerState,
} from '../data/buildingData';
import type {
  ArchitecturalBlueprint,
  InteriorThemeId,
} from '../data/blueprintTypes';
import { createProceduralTextures } from './textures';
import { createArchitecturalMaterials } from './materials';
import { buildArchitecturalModel } from './building';
import { buildFromBlueprint } from './parametricBuilder';
import { buildNeighborhood } from './neighborhood';
import { createSiteGroundManager } from './siteGround';
import { applyInteriorLighting, createLightingRig, createOutdoorEnvTexture } from './lighting';

export interface ProjectedLabel {
  id: string;
  label: string;
  level: 0 | 1 | 2;
  x: number;
  y: number;
  visible: boolean;
}

export interface CameraTrackerPose {
  x: number;
  z: number;
  yaw: number; // radians, 0 pointing -Z
  level: 1 | 2;
}

export interface ViewerCallbacks {
  onSelectRoom: (roomId: string | null) => void;
  onLabelsUpdate: (labels: ProjectedLabel[]) => void;
  onCameraPose: (pose: CameraTrackerPose) => void;
  onOrbitAngle: (deg: number) => void;
  onContextLost: () => void;
  onContextRestored: () => void;
  onSiteGroundStatus?: (status: {
    loading: boolean;
    attribution: string;
    error: string | null;
  }) => void;
}

// Reusable math objects (zero GC in render loop)
const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class ArchitecturalViewer {
  private container: HTMLElement;
  private callbacks: ViewerCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ReturnType<typeof createProceduralTextures>;
  private materials: ReturnType<typeof createArchitecturalMaterials>;
  private building: ReturnType<typeof buildArchitecturalModel>;
  private neighborhood: ReturnType<typeof buildNeighborhood>;
  private siteGround: ReturnType<typeof createSiteGroundManager>;
  private lighting: ReturnType<typeof createLightingRig>;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private clock = new THREE.Clock();

  private state: ViewerState;
  private maxAniso = 1;
  private activeRooms: RoomDefinition[] = ROOMS;
  private activeStories: 1 | 2 = 2;
  private currentBlueprint: ArchitecturalBlueprint | null = null;
  private isTower = false;
  private currentTowerFloor = 1;
  private towerFloorsCount = 12;
  private activeInteriorTheme: InteriorThemeId = 'ivory-walnut';
  private activeCoords: { lat: number; lng: number } | null = null;
  private lastGroundKey = '';
  private envMode: 'day' | 'golden' | 'night' = 'golden';
  private envTex: THREE.Texture | null = null;
  private syncedGlbGroup: THREE.Group | null = null;
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;

  // Smooth transition targets
  private cameraTransitioning = false;
  private currentExploded = 0;
  private keysPressed = new Set<string>();
  private walkLevel: 1 | 2 = 1;
  private pointerDownPos = { x: 0, y: 0 };
  private lastHudPush = 0;

  constructor(
    container: HTMLElement,
    initialState: ViewerState,
    callbacks: ViewerCallbacks
  ) {
    this.container = container;
    this.state = { ...initialState };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialState.exposure;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Scene & Outdoor Sky-Matched PMREM Environment (replaces indoor RoomEnvironment)
    this.scene = new THREE.Scene();
    this.envMode =
      initialState.lightingPreset === 'night' || initialState.lightingPreset === 'dusk'
        ? 'night'
        : initialState.lightingPreset === 'golden'
          ? 'golden'
          : 'day';
    this.envTex = createOutdoorEnvTexture(this.renderer, this.envMode);
    this.scene.environment = this.envTex;

    // Camera
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.15, 760);
    const initPreset = VIEW_PRESETS[initialState.viewMode];
    this.camera.position.set(...initPreset.pos);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...initPreset.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 210.0;
    this.controls.maxPolarAngle = Math.PI * 0.494;
    this.controls.autoRotate = !this.isSoftwareGl && initialState.autoRotate;
    this.controls.autoRotateSpeed = initialState.rotateSpeed * 2.2;
    this.controls.update();

    // Build Procedural Textures, Materials, Architecture, Neighborhood & Lighting
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(this.maxAniso);
    this.materials = createArchitecturalMaterials(this.textures, this.isSoftwareGl);
    this.building = buildArchitecturalModel(this.materials, this.isSoftwareGl);
    this.scene.add(this.building.root);
    this.neighborhood = buildNeighborhood(this.materials);
    this.scene.add(this.neighborhood.group);
    this.siteGround = createSiteGroundManager(this.scene);
    this.lighting = createLightingRig(this.scene, this.isSoftwareGl);

    // Configure raycaster for room proxy layer 1
    this.raycaster.layers.set(1);

    // Initial state sync
    this.applySceneState(initialState, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.bindEvents();
    this.requestRender();
  }

  private bindEvents() {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.addEventListener('start', this.handleControlStart);
    this.controls.addEventListener('change', this.handleControlChange);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost();
  };

  private handleContextRestored = () => {
    this.callbacks.onContextRestored();
    this.requestRender();
  };

  private handleControlStart = () => {
    if (this.cameraTransitioning) {
      this.cameraTransitioning = false;
    }
  };

  private handleControlChange = () => {
    this.requestRender();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (dist > 6) return; // Dragged camera, not a click

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(
      this.building.roomProxyGroup.children,
      false
    );
    const valid = hits.find((h) => {
      const lvl = h.object.userData.level as number;
      if (lvl === 2 && !this.building.level2Group.visible) return false;
      return true;
    });
    if (valid) {
      this.callbacks.onSelectRoom(valid.object.userData.roomId as string);
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }
    this.keysPressed.add(e.code);
    if (this.state.walkMode && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE'].includes(e.code)) {
      if (e.code === 'KeyQ') this.setWalkLevel(1);
      if (e.code === 'KeyE') this.setWalkLevel(2);
      this.requestRender();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  public setWalkLevel(lvl: 1 | 2) {
    this.walkLevel = lvl;
    const eyeY = (lvl === 1 ? LEVEL1_Y : LEVEL2_Y) + 1.62;
    const dy = eyeY - this.camera.position.y;
    this.camera.position.y = eyeY;
    this.controls.target.y += dy;
    this.requestRender();
  }

  public updateState(next: ViewerState) {
    const prev = this.state;
    this.state = { ...next };
    this.applySceneState(next, false);

    const isTowerFlatTarget =
      this.isTower &&
      next.viewMode === 'cutaway' &&
      Boolean(next.activeRoomId && next.activeRoomId.startsWith('flat-'));

    if (prev.viewMode !== next.viewMode && !next.walkMode && !isTowerFlatTarget) {
      this.flyToView(next.viewMode);
    }
    if (prev.walkMode !== next.walkMode && next.walkMode) {
      this.enterWalkMode();
    }
    this.requestRender();
  }

  private applySceneState(s: ViewerState, instant: boolean) {
    this.renderer.toneMappingExposure = s.exposure;

    // Layer visibility based on view mode + manual toggles
    const hideRoofForPlan =
      s.viewMode === 'cutaway' || s.viewMode === 'level1' || s.viewMode === 'level2';
    this.building.roofGroup.visible = s.showRoof && !hideRoofForPlan;
    this.building.level2Group.visible =
      this.isTower
        ? true
        : this.activeStories === 2 && s.viewMode !== 'level1';

    this.building.glazingObjects.forEach((g) => {
      g.visible = s.showGlazing;
    });
    this.building.furnitureObjects.forEach((f) => {
      f.visible = s.showFurniture;
    });

    if (instant) {
      this.currentExploded = s.exploded;
      this.applyExplodedOffsets(s.exploded);
    }

    const hideNeighborhoodForPlan =
      s.viewMode === 'level1' || s.viewMode === 'level2';
    const useRealGround =
      Boolean(this.activeCoords) &&
      s.siteGroundMode !== 'studio' &&
      !hideNeighborhoodForPlan;

    this.neighborhood.group.visible =
      s.showNeighborhood && !hideNeighborhoodForPlan && !useRealGround && !this.isTower;

    // Toggle synthetic outer lawn / yard slab cleanly when real satellite or street parcel is shown
    for (const child of this.building.siteGroup.children) {
      if (child.userData.isOuterLawn || child.userData.isSiteLawn) {
        child.visible = !useRealGround;
      }
    }

    this.syncSiteGround(useRealGround, s.siteGroundMode);

    // Sync outdoor PMREM environment to time-of-day preset
    const nextEnvMode: 'day' | 'golden' | 'night' =
      s.lightingPreset === 'night' || s.lightingPreset === 'dusk'
        ? 'night'
        : s.lightingPreset === 'golden'
          ? 'golden'
          : 'day';
    if (nextEnvMode !== this.envMode && !this.isSoftwareGl) {
      this.envMode = nextEnvMode;
      this.envTex?.dispose();
      this.envTex = createOutdoorEnvTexture(this.renderer, nextEnvMode);
      this.scene.environment = this.envTex;
    }

    // Lighting & atmosphere
    this.lighting.update({
      azimuthDeg: s.sunAzimuth,
      elevationDeg: s.sunElevation,
      isNight: s.lightingPreset === 'night',
      interiorLights: s.interiorLights,
      interiorDimmer: s.interiorDimmer,
      isSoftwareGl: this.isSoftwareGl,
    });
    applyInteriorLighting(
      this.building,
      this.materials,
      s.interiorLights,
      s.interiorDimmer
    );
    this.neighborhood.setNightGlow(s.interiorLights, s.interiorDimmer);

    // Rotation control
    this.controls.autoRotate = !this.isSoftwareGl && s.autoRotate && !s.walkMode;
    this.controls.autoRotateSpeed = s.rotateSpeed * 2.4;
  }

  private applyExplodedOffsets(e: number) {
    this.building.level2Group.position.y = e * 4.1;
    this.building.roofGroup.position.y = e * 8.2;
  }

  public flyToView(mode: ViewMode) {
    if (this.isTower && mode === 'exterior') {
      const hero = this.activeRooms.find((r) => r.id === 'exterior-hero');
      if (hero) {
        _targetPos.set(...hero.cameraPos);
        _targetLook.set(...hero.cameraTarget);
        this.cameraTransitioning = true;
        this.requestRender();
        return;
      }
    }
    if (this.isTower && mode === 'cutaway') {
      const slice = this.activeRooms.find((r) => r.id === 'floorplate-cutaway');
      if (slice) {
        _targetPos.set(...slice.cameraPos);
        _targetLook.set(...slice.cameraTarget);
        this.cameraTransitioning = true;
        this.requestRender();
        return;
      }
    }
    const preset = VIEW_PRESETS[mode];
    _targetPos.set(...preset.pos);
    _targetLook.set(...preset.target);
    this.cameraTransitioning = true;
    this.requestRender();
  }

  private syncSiteGround(useRealGround: boolean, mode: SiteGroundMode) {
    if (!useRealGround || !this.activeCoords || mode === 'studio') {
      this.siteGround.setVisible(false);
      if (!this.activeCoords || mode === 'studio') {
        this.callbacks.onSiteGroundStatus?.({
          loading: false,
          attribution: '',
          error: null,
        });
      }
      return;
    }

    const { lat, lng } = this.activeCoords;
    const key = `${mode}:${lat.toFixed(5)}:${lng.toFixed(5)}`;
    if (key === this.lastGroundKey) {
      this.siteGround.setVisible(true);
      this.callbacks.onSiteGroundStatus?.({
        loading: false,
        attribution: this.siteGround.getAttribution(),
        error: null,
      });
      return;
    }

    this.lastGroundKey = key;
    this.siteGround.setVisible(true);
    this.callbacks.onSiteGroundStatus?.({
      loading: true,
      attribution: '',
      error: null,
    });

    this.siteGround.load(lat, lng, mode, this.maxAniso).then((res) => {
      if (!res || this.disposed) return;
      if (!this.activeCoords || this.state.siteGroundMode === 'studio') return;
      if (res.loaded) {
        this.callbacks.onSiteGroundStatus?.({
          loading: false,
          attribution: res.attribution,
          error: null,
        });
      } else {
        this.lastGroundKey = '';
        this.callbacks.onSiteGroundStatus?.({
          loading: false,
          attribution: res.attribution,
          error: res.error || 'Real-world imagery unavailable.',
        });
      }
      this.requestRender();
    });
  }

  public setInteriorTheme(theme: InteriorThemeId): RoomDefinition[] | null {
    this.activeInteriorTheme = theme;
    this.state.interiorTheme = theme;
    if (!this.currentBlueprint) {
      // Flagship scene: subtly tint oak flooring / plaster for instant feedback
      const tintMap: Record<InteriorThemeId, { floor: number; wall: number }> = {
        'ivory-walnut': { floor: 0xf1eee8, wall: 0xf8f6f2 },
        'warm-oak': { floor: 0xd7b892, wall: 0xf4efe6 },
        'dark-obsidian': { floor: 0x3b3d42, wall: 0xc9c4bc },
      };
      const t = tintMap[theme];
      this.materials.oakFloor.color.setHex(t.floor);
      this.materials.plaster.color.setHex(t.wall);
      this.requestRender();
      return null;
    }
    const res = this.loadBlueprint(this.currentBlueprint, this.state.siteGroundMode, {
      activeTowerFloor: this.currentTowerFloor,
      interiorTheme: theme,
      preserveCamera: true,
    });
    return res.rooms;
  }

  public flyToTowerFloor(floorNum: number, openSlice = true): RoomDefinition[] | null {
    if (!this.currentBlueprint || !this.isTower) return null;
    const clamped = Math.max(1, Math.min(this.towerFloorsCount, Math.round(floorNum)));
    this.currentTowerFloor = clamped;
    this.state.selectedTowerFloor = clamped;
    const res = this.loadBlueprint(this.currentBlueprint, this.state.siteGroundMode, {
      activeTowerFloor: clamped,
      interiorTheme: this.activeInteriorTheme,
      preserveCamera: true,
    });
    if (openSlice) {
      this.state.viewMode = 'cutaway';
      this.building.roofGroup.visible = false;
      const sliceStop = res.rooms.find((r) => r.id === 'floorplate-cutaway');
      if (sliceStop) {
        _targetPos.set(...sliceStop.cameraPos);
        _targetLook.set(...sliceStop.cameraTarget);
        this.cameraTransitioning = true;
        this.requestRender();
      }
    }
    return res.rooms;
  }

  public flyToTowerFlat(flatId: 'flat-a' | 'flat-b' | 'flat-c' | 'flat-d') {
    if (!this.isTower) return;
    this.state.viewMode = 'cutaway';
    this.building.roofGroup.visible = false;
    const flatStop = this.activeRooms.find((r) => r.id === flatId);
    if (flatStop) {
      _targetPos.set(...flatStop.cameraPos);
      _targetLook.set(...flatStop.cameraTarget);
      this.cameraTransitioning = true;
      this.requestRender();
    }
  }

  public loadBlueprint(
    bp: ArchitecturalBlueprint | null,
    preferredGroundMode?: SiteGroundMode,
    options?: {
      activeTowerFloor?: number;
      interiorTheme?: InteriorThemeId;
      preserveCamera?: boolean;
    }
  ): {
    rooms: RoomDefinition[];
    totalAreaSqm: number;
    level1Area: number;
    level2Area: number;
    stories: 1 | 2;
    isTower: boolean;
    towerFloors: number;
    activeTowerFloor: number;
  } {
    this.scene.remove(this.building.root);
    this.building.dispose();

    this.currentBlueprint = bp;
    let resultRooms: RoomDefinition[] = ROOMS;
    let totalAreaSqm = 312;
    let level1Area = 123;
    let level2Area = 108;
    let stories: 1 | 2 = 2;
    let isTower = false;
    let towerFloors = 1;
    let activeTowerFloor = 1;

    if (!bp) {
      this.building = buildArchitecturalModel(this.materials, this.isSoftwareGl);
      this.activeCoords = null;
      this.lastGroundKey = '';
      // Reset flagship base tints
      this.materials.oakFloor.color.setHex(0xffffff);
      this.materials.plaster.color.setHex(0xf3eee6);
    } else {
      const themeToUse =
        options?.interiorTheme ?? bp.interiorTheme ?? this.activeInteriorTheme;
      this.activeInteriorTheme = themeToUse;
      const built = buildFromBlueprint(bp, this.materials, {
        activeTowerFloor: options?.activeTowerFloor,
        interiorTheme: themeToUse,
      });
      this.building = built.model;
      resultRooms = built.rooms;
      totalAreaSqm = built.totalAreaSqm;
      level1Area = built.level1Area;
      level2Area = built.level2Area;
      stories = bp.stories;
      isTower = Boolean(built.isTower);
      towerFloors = built.towerFloors ?? stories;
      activeTowerFloor = built.activeTowerFloor ?? 1;
      this.activeCoords = bp.siteContext
        ? { lat: bp.siteContext.lat, lng: bp.siteContext.lng }
        : null;
      if (!this.activeCoords) {
        this.lastGroundKey = '';
      }
    }

    if (preferredGroundMode) {
      this.state.siteGroundMode = preferredGroundMode;
    }

    this.activeRooms = resultRooms;
    this.activeStories = stories;
    this.isTower = isTower;
    this.towerFloorsCount = towerFloors;
    this.currentTowerFloor = activeTowerFloor;
    this.lighting.setTowerScale(isTower);
    this.scene.add(this.building.root);
    this.applySceneState(this.state, true);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    if (!options?.preserveCamera) {
      this.flyToView('exterior');
    }
    this.requestRender();
    return {
      rooms: resultRooms,
      totalAreaSqm,
      level1Area,
      level2Area,
      stories,
      isTower,
      towerFloors,
      activeTowerFloor,
    };
  }

  public flyToRoom(roomId: string) {
    const room = this.activeRooms.find((r) => r.id === roomId);
    if (!room) return;
    _targetPos.set(...room.cameraPos);
    _targetLook.set(...room.cameraTarget);
    if (this.state.walkMode) {
      this.walkLevel = room.level === 2 ? 2 : 1;
      const base = this.walkLevel === 2 ? LEVEL2_Y : LEVEL1_Y;
      _targetPos.y = base + 1.62;
      _targetLook.y = base + 1.48;
    }
    this.cameraTransitioning = true;
    this.requestRender();
  }

  public enterWalkMode() {
    this.walkLevel = this.state.viewMode === 'level2' ? 2 : 1;
    const eyeY = (this.walkLevel === 1 ? LEVEL1_Y : LEVEL2_Y) + 1.62;
    if (this.state.viewMode === 'street') {
      _targetPos.set(0.6, 1.82, -13.6);
      _targetLook.set(0.5, 2.0, -3.5);
    } else {
      _targetPos.set(1.2, eyeY, 12.8);
      _targetLook.set(-0.6, eyeY + 0.08, 0.5);
    }
    this.cameraTransitioning = true;
    this.requestRender();
  }

  public setOrbitAzimuth(angleDeg: number) {
    const rad = THREE.MathUtils.degToRad(angleDeg);
    const offset = _vec3.copy(this.camera.position).sub(this.controls.target);
    const horizDist = Math.max(2, Math.hypot(offset.x, offset.z));
    this.camera.position.x = this.controls.target.x + Math.sin(rad) * horizDist;
    this.camera.position.z = this.controls.target.z + Math.cos(rad) * horizDist;
    this.cameraTransitioning = false;
    this.controls.update();
    this.requestRender();
  }

  public captureSnapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  public requestRender = () => {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;
      const dt = Math.min(this.clock.getDelta(), 0.05);
      let keepGoing = false;

      // 1. Smooth exploded-stack damping
      const expDelta = Math.abs(this.state.exploded - this.currentExploded);
      if (expDelta > 0.002) {
        this.currentExploded = this.isSoftwareGl
          ? this.state.exploded
          : THREE.MathUtils.damp(this.currentExploded, this.state.exploded, 7, dt);
        this.applyExplodedOffsets(this.currentExploded);
        if (!this.isSoftwareGl) keepGoing = true;
      }

      // 2. Smooth camera transition glide
      if (this.cameraTransitioning) {
        if (this.isSoftwareGl) {
          this.camera.position.copy(_targetPos);
          this.controls.target.copy(_targetLook);
          this.cameraTransitioning = false;
        } else {
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetPos.x, 5.2, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetPos.y, 5.2, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetPos.z, 5.2, dt);
          this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetLook.x, 5.2, dt);
          this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetLook.y, 5.2, dt);
          this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetLook.z, 5.2, dt);

          const remaining =
            this.camera.position.distanceTo(_targetPos) +
            this.controls.target.distanceTo(_targetLook);
          if (remaining < 0.04) {
            this.cameraTransitioning = false;
          } else {
            keepGoing = true;
          }
        }
      }

      // 3. First-person WASD walkthrough movement
      if (this.state.walkMode && this.keysPressed.size > 0) {
        const speed = 4.2 * Math.max(dt, 0.016);
        this.camera.getWorldDirection(_forward);
        _forward.y = 0;
        _forward.normalize();
        _right.crossVectors(_forward, _up).normalize();
        let moved = false;
        if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) {
          this.camera.position.addScaledVector(_forward, speed);
          this.controls.target.addScaledVector(_forward, speed);
          moved = true;
        }
        if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) {
          this.camera.position.addScaledVector(_forward, -speed);
          this.controls.target.addScaledVector(_forward, -speed);
          moved = true;
        }
        if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) {
          this.camera.position.addScaledVector(_right, -speed);
          this.controls.target.addScaledVector(_right, -speed);
          moved = true;
        }
        if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) {
          this.camera.position.addScaledVector(_right, speed);
          this.controls.target.addScaledVector(_right, speed);
          moved = true;
        }
        if (moved) {
          this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -42, 42);
          this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -32, 26);
          this.cameraTransitioning = false;
          keepGoing = true;
        }
      }

      // 4. Auto-rotate or damping requires continuous tick
      if (this.controls.autoRotate && !this.isSoftwareGl) {
        keepGoing = true;
      }

      // Subtle water texture drift during active renders
      if (this.textures.waterNormal) {
        this.textures.waterNormal.offset.x += dt * 0.03;
        this.textures.waterNormal.offset.y += dt * 0.018;
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);

      // Update projected room labels & 2D minimap tracker (throttled ~25fps)
      const now = performance.now();
      if (now - this.lastHudPush > 40) {
        this.lastHudPush = now;
        this.pushHudTelemetry();
      }

      const finish = () => {
        this.renderBusy = false;
        if (this.renderDirty || keepGoing) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(finish);
      } else {
        finish();
      }
    });
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private pushHudTelemetry() {
    // 1. Orbit azimuth readout
    const dx = this.camera.position.x - this.controls.target.x;
    const dz = this.camera.position.z - this.controls.target.z;
    const deg = ((THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) % 360) + 360) % 360;
    this.callbacks.onOrbitAngle(Math.round(deg));

    // 2. Minimap camera tracker
    this.camera.getWorldDirection(_forward);
    const yaw = Math.atan2(_forward.x, -_forward.z);
    const lvl: 1 | 2 =
      this.state.viewMode === 'level2' || this.camera.position.y > 4.2 ? 2 : 1;
    this.callbacks.onCameraPose({
      x: this.camera.position.x,
      z: this.camera.position.z,
      yaw,
      level: lvl,
    });

    // 3. 3D Room Markers
    if (this.state.showLabels) {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const labels: ProjectedLabel[] = [];
      for (const room of this.activeRooms) {
        if (room.level === 2 && !this.building.level2Group.visible) continue;
        if (room.level === 1 && this.state.viewMode === 'level2') continue;
        if (room.level === 0 && this.state.viewMode !== 'exterior' && this.state.viewMode !== 'top') continue;

        const yOff =
          room.level === 2 ? this.building.level2Group.position.y : 0;
        _vec3.set(room.markerPos[0], room.markerPos[1] + yOff, room.markerPos[2]);
        _vec3.project(this.camera);
        const visible = _vec3.z > -1 && _vec3.z < 1 && Math.abs(_vec3.x) < 0.96 && Math.abs(_vec3.y) < 0.92;
        labels.push({
          id: room.id,
          label: room.shortLabel,
          level: room.level,
          x: (_vec3.x * 0.5 + 0.5) * w,
          y: (-_vec3.y * 0.5 + 0.5) * h,
          visible,
        });
      }
      this.callbacks.onLabelsUpdate(labels);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.removeEventListener('start', this.handleControlStart);
    this.controls.removeEventListener('change', this.handleControlChange);
    this.controls.dispose();

    this.lighting.dispose();
    this.siteGround.dispose();
    this.neighborhood.dispose();
    this.building.dispose();
    this.clearSyncedGlb();
    this.envTex?.dispose();
    this.envTex = null;
    this.materials.disposeAll();
    this.textures.disposeAll();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }

  public clearSyncedGlb() {
    if (!this.syncedGlbGroup) return;
    this.scene.remove(this.syncedGlbGroup);
    this.syncedGlbGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose?.());
      }
    });
    this.syncedGlbGroup = null;
    this.building.root.visible = true;
    this.requestRender();
  }

  /**
   * Loads an approved Blender-exported .glb model into the interactive WebGL viewport,
   * synchronizing exact studio geometry & PBR materials with real-time navigation.
   */
  public async loadSyncedGlb(url: string): Promise<void> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    this.clearSyncedGlb();
    const group = gltf.scene;
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    this.syncedGlbGroup = group;
    this.building.root.visible = false;
    this.scene.add(group);
    this.requestRender();
  }
}
