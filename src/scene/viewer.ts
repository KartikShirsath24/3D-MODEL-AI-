import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  LEVEL1_Y,
  LEVEL2_Y,
  ROOMS,
  VIEW_PRESETS,
  type CameraMode,
  type RoomDefinition,
  type SiteGroundMode,
  type ViewMode,
  type ViewerState,
} from '../data/buildingData';
import type {
  ArchitecturalBlueprint,
  CanonicalBuildingSpec,
  InteriorThemeId,
  SceneVerificationReport,
} from '../data/blueprintTypes';
import { getCachedProceduralTextures } from './textures';
import { createArchitecturalMaterials } from './materials';
import { buildArchitecturalModel } from './building';
import { buildFromBlueprint } from './parametricBuilder';
import { applyBuildStageVisibility } from './sceneVerifier';
import { buildNeighborhood } from './neighborhood';
import { createSiteGroundManager } from './siteGround';
import { createSiteBuildingsManager } from './siteBuildings';
import { applyInteriorLighting, createLightingRig } from './lighting';
import { setGlobalVegetationQuality } from './vegetation';
import { buildWorldEngine } from './worldEngine';
import {
  buildTranslucentLanterns,
  createParticleSimulation,
  createSpaceColonizationBlossomTree,
} from './proceduralFoliage';
import { buildAtmosphereFX } from './atmosphereFX';
import { createCinematicPipeline } from './postprocessing';
import { GameCameraController } from './cameraController';
import { buildShowroomEnhancements, type ShowroomEnhancementHandle } from './showroomFinish';
import {
  getGpuRendererString,
  getQualityProfile,
  loadQualityPreference,
  resolveQualityTier,
  stepDownTier,
  type QualityPreference,
  type QualityProfile,
  type QualityTier,
} from './quality';
import {
  exportBlenderPythonScript,
  exportProceduralBlenderTowerScript,
  exportSceneToGLB,
  exportSceneToGLTF,
  exportSceneToOBJ,
} from './blenderExport';
import { COURTYARD_PAVILION_MANIFEST, type AcceptanceCameraSpec } from './sceneManifest';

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
  onSiteBuildingsStatus?: (status: {
    loading: boolean;
    count: number;
    error: string | null;
  }) => void;
  onQualityChange?: (info: {
    preference: QualityPreference;
    effectiveTier: QualityTier;
    cinemaFx?: boolean;
  }) => void;
  onLoadProgress?: (stage: string) => void;
}

// Reusable math objects (zero GC in render loop)
const _vec3 = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _forward = new THREE.Vector3();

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
  private textures: ReturnType<typeof getCachedProceduralTextures>;
  private materials: ReturnType<typeof createArchitecturalMaterials>;
  private building: ReturnType<typeof buildArchitecturalModel>;
  private neighborhood: ReturnType<typeof buildNeighborhood>;
  private siteGround: ReturnType<typeof createSiteGroundManager>;
  private siteBuildings: ReturnType<typeof createSiteBuildingsManager>;
  private lighting: ReturnType<typeof createLightingRig>;
  private worldEngine: ReturnType<typeof buildWorldEngine>;
  private blossomGroup: THREE.Group;
  private blossomTrees: Array<ReturnType<typeof createSpaceColonizationBlossomTree>> = [];
  private lanterns: ReturnType<typeof buildTranslucentLanterns>;
  private particles: ReturnType<typeof createParticleSimulation>;
  private atmosphereFx: ReturnType<typeof buildAtmosphereFX>;
  private cinematic: ReturnType<typeof createCinematicPipeline> | null = null;
  private gameCam: GameCameraController;
  private showroom: ShowroomEnhancementHandle | null = null;
  private animTime = 0;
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
  private activeBuildStage: number | null = null;
  private activeCoords: { lat: number; lng: number } | null = null;
  private loadedMeta: {
    rooms: RoomDefinition[];
    totalAreaSqm: number;
    level1Area: number;
    level2Area: number;
    stories: 1 | 2;
    isTower: boolean;
    towerFloors: number;
    activeTowerFloor: number;
    canonicalSpec?: CanonicalBuildingSpec;
    verificationReport?: SceneVerificationReport;
  } = {
    rooms: ROOMS,
    totalAreaSqm: 312,
    level1Area: 123,
    level2Area: 108,
    stories: 2,
    isTower: false,
    towerFloors: 1,
    activeTowerFloor: 1,
  };
  private lastGroundKey = '';
  private lastBuildingsKey = '';
  private lastBuildingsVisible = false;
  private lastBuildingsStatus: { loading: boolean; count: number; error: string | null } = {
    loading: false,
    count: 0,
    error: null,
  };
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
  private lastLightingKey = '';
  private lastInteriorKey = '';
  private lastShadowVisKey = '';
  private lastOrbitDeg = -999;
  private lastCamSig = '';
  private lastLabelsSig = '';
  private floorplanOpen = false;
  private qualityPref: QualityPreference = 'auto';
  private effectiveTier: QualityTier = 'medium';
  private qualityProfile: QualityProfile;
  private gpuRenderer = '';
  private currentDpr = 1;
  private dragActive = false;
  private dragFrameDeltas: number[] = [];
  private restoreDprTimer = 0;
  private activeTexScale = 1.0;

  constructor(
    container: HTMLElement,
    initialState: ViewerState,
    callbacks: ViewerCallbacks,
    initialBlueprint: ArchitecturalBlueprint | null = null
  ) {
    this.container = container;
    this.state = { ...initialState };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.qualityPref = initialState.qualityPreference ?? loadQualityPreference();
    this.effectiveTier = resolveQualityTier(this.qualityPref, this.isSoftwareGl);
    this.qualityProfile = getQualityProfile(this.effectiveTier, this.isSoftwareGl);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    callbacks.onLoadProgress?.('Initializing 3D engine...');

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.qualityProfile.antialias,
      powerPreference: 'high-performance',
    });
    this.gpuRenderer = getGpuRendererString(this.renderer.getContext());
    if (this.qualityPref === 'auto') {
      const refined = resolveQualityTier('auto', this.isSoftwareGl, this.gpuRenderer);
      if (refined !== this.effectiveTier) {
        this.effectiveTier = refined;
        this.qualityProfile = getQualityProfile(refined, this.isSoftwareGl);
      }
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialState.exposure;
    this.currentDpr = this.computeIdleDpr();
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = this.qualityProfile.shadowEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    container.appendChild(this.renderer.domElement);

    // Scene (procedural sky PMREM baked right after lighting rig init)
    this.scene = new THREE.Scene();

    // Camera
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.15, 760);
    const initPreset = VIEW_PRESETS[initialState.viewMode];
    this.camera.position.set(...initPreset.pos);

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...initPreset.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 210.0;
    this.controls.maxPolarAngle = Math.PI * 0.494;
    this.controls.autoRotate = !this.isSoftwareGl && initialState.autoRotate;
    this.controls.autoRotateSpeed = initialState.rotateSpeed * 2.2;
    this.controls.update();

    // Build / reuse Procedural Textures, Materials, Architecture, Neighborhood & Lighting
    callbacks.onLoadProgress?.('Preparing materials...');
    this.maxAniso = Math.min(
      this.qualityProfile.tier === 'low' ? 2 : this.qualityProfile.tier === 'ultra' ? 8 : 4,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.activeTexScale = this.qualityProfile.texScale;
    this.textures = getCachedProceduralTextures(this.maxAniso, this.activeTexScale);
    this.materials = createArchitecturalMaterials(this.textures, this.isSoftwareGl);
    this.materials.applyQualityFinish(this.qualityProfile.usePhysicalFinish, this.qualityProfile.aoStrength);
    this.gameCam = new GameCameraController(this.scene, this.camera);
    this.gameCam.attach(this.renderer.domElement);

    setGlobalVegetationQuality({
      leafDensityScale: this.qualityProfile.foliageDensity,
      castTreeShadows: this.qualityProfile.heroTreeShadows,
    });

    callbacks.onLoadProgress?.('Building architecture...');
    this.currentBlueprint = initialBlueprint;
    if (initialBlueprint) {
      const themeToUse = initialBlueprint.interiorTheme ?? initialState.interiorTheme;
      this.activeInteriorTheme = themeToUse;
      const built = buildFromBlueprint(initialBlueprint, this.materials, {
        interiorTheme: themeToUse,
      });
      this.building = built.model;
      this.activeRooms = built.rooms;
      this.activeStories = initialBlueprint.stories;
      this.isTower = Boolean(built.isTower);
      this.towerFloorsCount = built.towerFloors ?? initialBlueprint.stories;
      this.currentTowerFloor = built.activeTowerFloor ?? 1;
      this.activeCoords = initialBlueprint.siteContext
        ? { lat: initialBlueprint.siteContext.lat, lng: initialBlueprint.siteContext.lng }
        : null;
      this.loadedMeta = {
        rooms: built.rooms,
        totalAreaSqm: built.totalAreaSqm,
        level1Area: built.level1Area,
        level2Area: built.level2Area,
        stories: initialBlueprint.stories,
        isTower: Boolean(built.isTower),
        towerFloors: built.towerFloors ?? initialBlueprint.stories,
        activeTowerFloor: built.activeTowerFloor ?? 1,
        canonicalSpec: built.canonicalSpec,
        verificationReport: built.verificationReport,
      };
    } else {
      this.building = buildArchitecturalModel(this.materials, this.isSoftwareGl, {
        grassDensity: this.qualityProfile.grassDensity,
      });
    }
    this.freezeStaticMatrices(this.building.root, new Set([
      this.building.root,
      this.building.level2Group,
      this.building.roofGroup,
      this.building.waterMesh,
    ]));
    this.scene.add(this.building.root);
    this.rebuildShowroomEnhancements();
    if (this.isTower && initialState.viewMode === 'exterior') {
      const hero = this.activeRooms.find((r) => r.id === 'exterior-hero');
      if (hero) {
        this.camera.position.set(...hero.cameraPos);
        this.controls.target.set(...hero.cameraTarget);
        this.controls.update();
      }
    }

    callbacks.onLoadProgress?.('Setting up environment...');
    this.neighborhood = buildNeighborhood(this.materials, {
      neighborTreeShadows: this.qualityProfile.neighborTreeShadows,
      streetPointLights: this.qualityProfile.streetPointLights,
    });
    this.freezeStaticMatrices(this.neighborhood.group, new Set());
    this.scene.add(this.neighborhood.group);
    this.siteGround = createSiteGroundManager(this.scene);
    this.siteBuildings = createSiteBuildingsManager(this.scene);
    this.siteBuildings.setCastShadows(
      this.qualityProfile.shadowEnabled && this.effectiveTier !== 'low'
    );
    this.lighting = createLightingRig(this.scene, this.isSoftwareGl);
    this.lighting.setTowerScale(this.isTower);
    this.lighting.applyShadowQuality(
      this.qualityProfile.shadowMapSize,
      this.qualityProfile.shadowEnabled
    );
    this.lighting.setCloudOctaves(this.qualityProfile.cloudOctaves);

    // Build World Engine (Ridged Multifractal Terrain, Procedural City, Ocean Bay, Dressing Rocks)
    const isLowTier = this.isSoftwareGl || this.effectiveTier === 'low';
    this.worldEngine = buildWorldEngine(this.materials, isLowTier);
    const oceanObj = this.worldEngine.group.getObjectByName('ocean-wave-spectrum');
    this.freezeStaticMatrices(
      this.worldEngine.group,
      oceanObj ? new Set([oceanObj]) : new Set()
    );
    this.scene.add(this.worldEngine.group);

    // Space Colonization Blossom Trees flanking the courtyard & north-west garden
    this.blossomGroup = new THREE.Group();
    this.blossomGroup.name = 'space-colonization-blossoms';
    const treeA = createSpaceColonizationBlossomTree(this.materials, {
      height: 5.4,
      seed: 77,
      blossomTint: 'sakura',
    });
    treeA.group.position.set(9.8, 0, 5.4);
    const treeB = createSpaceColonizationBlossomTree(this.materials, {
      height: 4.8,
      seed: 131,
      blossomTint: 'ivory',
    });
    treeB.group.position.set(-9.6, 0, -6.2);
    this.blossomTrees = [treeA, treeB];
    this.blossomGroup.add(treeA.group, treeB.group);
    this.freezeStaticMatrices(this.blossomGroup, new Set());
    this.scene.add(this.blossomGroup);

    const blossomOrigins: THREE.Vector3[] = [];
    for (const p of treeA.crownPositions) {
      blossomOrigins.push(p.clone().add(treeA.group.position));
    }
    for (const p of treeB.crownPositions) {
      blossomOrigins.push(p.clone().add(treeB.group.position));
    }

    // Translucent rice-paper garden lanterns & GPU-friendly particle simulation
    this.lanterns = buildTranslucentLanterns(this.materials);
    this.freezeStaticMatrices(this.lanterns.group, new Set());
    this.scene.add(this.lanterns.group);

    this.particles = createParticleSimulation(blossomOrigins, isLowTier);
    this.scene.add(this.particles.group);

    // Real GLSL Sphere-Traced SDF courtyard sculpture, ray-marched pool vapor & valley mist
    this.atmosphereFx = buildAtmosphereFX();
    this.scene.add(this.atmosphereFx.group);

    // Cinematic postprocessing (Bloom + Crepuscular God Rays + Anamorphic Lens + Grade)
    if (!this.isSoftwareGl) {
      this.cinematic = createCinematicPipeline(
        this.renderer,
        this.scene,
        this.camera,
        width,
        height
      );
      this.cinematic.resize(width, height, this.currentDpr);
      this.cinematic.setQualityMode(
        this.qualityProfile.aaMode,
        this.qualityProfile.allowDof,
        this.state.dofEnabled
      );
      if (this.qualityProfile.showroomPostFx && !initialState.cinemaFx) {
        this.state.cinemaFx = true;
      }
    }

    // Configure raycaster for room proxy layer 1
    this.raycaster.layers.set(1);

    // Initial state sync
    this.applySceneState(this.state, true);

    if (!this.isSoftwareGl && this.qualityProfile.tier !== 'low') {
      this.renderer.compile(this.scene, this.camera);
    }

    // Notify React of resolved effective tier & initial cinemaFx status
    this.callbacks.onQualityChange?.({
      preference: this.qualityPref,
      effectiveTier: this.effectiveTier,
      cinemaFx: this.state.cinemaFx,
    });

    // Bind events
    this.bindEvents();
    this.requestRender();
  }

  private computeIdleDpr(): number {
    if (this.isSoftwareGl) return 1;
    return Math.min(window.devicePixelRatio || 1, this.qualityProfile.maxDprIdle);
  }

  private computeDragDpr(): number {
    if (this.isSoftwareGl) return 1;
    return Math.min(window.devicePixelRatio || 1, this.qualityProfile.maxDprDrag);
  }

  private applyPixelRatio(targetDpr: number) {
    if (Math.abs(targetDpr - this.currentDpr) < 0.04) return;
    this.currentDpr = targetDpr;
    this.renderer.setPixelRatio(targetDpr);
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.cinematic?.resize(width, height, targetDpr);
  }

  private isCinemaActive(): boolean {
    return (
      !this.isSoftwareGl &&
      this.state.cinemaFx &&
      this.qualityProfile.showroomPostFx &&
      Boolean(this.cinematic)
    );
  }

  private renderActiveFrame() {
    if (this.isCinemaActive() && this.cinematic) {
      const atm = this.lighting.getAtmosphereState();
      this.cinematic.updateSun(this.camera, atm.sunDir, atm.sunColor, atm.isNight);
      this.cinematic.setFocusDistance(
        this.camera.position.distanceTo(this.controls.target)
      );
      this.cinematic.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private rebuildShowroomEnhancements() {
    if (this.showroom) {
      this.scene.remove(this.showroom.group);
      this.showroom.dispose();
      this.showroom = null;
    }
    const fpW = this.currentBlueprint?.footprintWidth ?? 18.4;
    const fpD = this.currentBlueprint?.footprintDepth ?? 10.6;
    const activeFloorY = this.isTower ? 0.24 : LEVEL1_Y;
    const hideForPlan =
      this.state.viewMode === 'level1' || this.state.viewMode === 'level2';
    const allowReflector =
      !this.isSoftwareGl && this.qualityProfile.planarReflections && !hideForPlan;

    this.showroom = buildShowroomEnhancements({
      building: this.building,
      materials: this.materials,
      isTower: this.isTower,
      footprintWidth: fpW,
      footprintDepth: fpD,
      activeFloorY,
      enableReflectors: allowReflector,
    });
    this.showroom.group.position.copy(this.building.root.position);
    this.showroom.group.rotation.copy(this.building.root.rotation);
    this.showroom.group.scale.copy(this.building.root.scale);
    this.scene.add(this.showroom.group);

    this.gameCam.setColliders(this.showroom.colliders, {
      minX: -48,
      maxX: 48,
      minZ: -44,
      maxZ: 44,
      minY: 0.5,
      maxY: this.isTower ? this.towerFloorsCount * 3.4 + 28 : 42,
    });
  }

  private freezeStaticMatrices(root: THREE.Object3D, dynamicRoots: Set<THREE.Object3D>) {
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (dynamicRoots.has(obj)) return;
      obj.matrixAutoUpdate = false;
    });
  }

  public getQualityStatus(): { preference: QualityPreference; effectiveTier: QualityTier } {
    return { preference: this.qualityPref, effectiveTier: this.effectiveTier };
  }

  public setQualityPreference(pref: QualityPreference) {
    this.qualityPref = pref;
    this.state.qualityPreference = pref;
    const nextTier = resolveQualityTier(pref, this.isSoftwareGl, this.gpuRenderer);
    this.applyEffectiveTier(nextTier);
  }

  private applyEffectiveTier(tier: QualityTier) {
    const profile = getQualityProfile(tier, this.isSoftwareGl);
    this.effectiveTier = profile.tier;
    this.qualityProfile = profile;
    this.dragFrameDeltas.length = 0;

    setGlobalVegetationQuality({
      leafDensityScale: profile.foliageDensity,
      castTreeShadows: profile.heroTreeShadows,
    });

    if (Math.abs(profile.texScale - this.activeTexScale) > 0.05) {
      this.activeTexScale = profile.texScale;
      const nextAniso = Math.min(
        profile.tier === 'low' ? 2 : profile.tier === 'ultra' ? 8 : 4,
        this.renderer.capabilities.getMaxAnisotropy()
      );
      this.maxAniso = nextAniso;
      this.textures = getCachedProceduralTextures(nextAniso, profile.texScale);
      this.materials.swapTextures(this.textures);
    }

    this.materials.applyQualityFinish(profile.usePhysicalFinish, profile.aoStrength);
    this.renderer.shadowMap.enabled = profile.shadowEnabled;
    this.lighting.applyShadowQuality(profile.shadowMapSize, profile.shadowEnabled);
    this.lighting.setCloudOctaves(profile.cloudOctaves);
    this.neighborhood.setQualityOptions({
      streetPointLights: profile.streetPointLights,
      neighborTreeShadows: profile.neighborTreeShadows,
    });
    this.siteBuildings.setCastShadows(
      profile.shadowEnabled && profile.tier !== 'low'
    );
    this.cinematic?.setQualityMode(
      profile.aaMode,
      profile.allowDof,
      this.state.dofEnabled
    );
    this.showroom?.setReflectorsEnabled(
      !this.isSoftwareGl &&
        profile.planarReflections &&
        this.state.viewMode !== 'level1' &&
        this.state.viewMode !== 'level2'
    );

    // Update hero tree leaf shadow casting live without rebuilding meshes
    this.building.siteGroup.traverse((obj) => {
      if (obj.userData.isLeafCards) {
        obj.castShadow = profile.heroTreeShadows;
      }
    });

    applyInteriorLighting(
      this.building,
      this.materials,
      this.state.interiorLights,
      this.state.interiorDimmer,
      profile.maxHeroPointLights
    );
    this.syncAtmosphereVisibility();
    this.applyPixelRatio(this.computeIdleDpr());
    this.renderer.shadowMap.needsUpdate = true;

    this.callbacks.onQualityChange?.({
      preference: this.qualityPref,
      effectiveTier: this.effectiveTier,
      cinemaFx: this.state.cinemaFx,
    });
    this.requestRender();
  }

  private syncAtmosphereVisibility() {
    const s = this.state;
    const hideForPlan = s.viewMode === 'level1' || s.viewMode === 'level2';
    const useRealGround =
      Boolean(this.activeCoords) &&
      s.siteGroundMode !== 'studio' &&
      !hideForPlan;
    const allowDetailedFx =
      !this.isSoftwareGl &&
      (this.effectiveTier === 'high' || this.effectiveTier === 'ultra' || s.cinemaFx) &&
      !hideForPlan &&
      !useRealGround &&
      !this.isTower;

    this.worldEngine.group.visible =
      s.showNeighborhood && !hideForPlan && !useRealGround;
    this.blossomGroup.visible =
      s.showNeighborhood && !hideForPlan && !useRealGround && !this.isTower;
    this.lanterns.group.visible =
      !hideForPlan && !useRealGround && !this.isTower;
    this.particles.setEnabled(allowDetailedFx && !this.isSoftwareGl);
    this.atmosphereFx.group.visible = allowDetailedFx;
    this.atmosphereFx.setDetailedFX(allowDetailedFx);
    this.showroom?.setReflectorsEnabled(
      !this.isSoftwareGl && this.qualityProfile.planarReflections && !hideForPlan
    );
  }

  public setFloorplanOpen(open: boolean) {
    this.floorplanOpen = open;
    if (open) {
      this.lastCamSig = '';
      this.pushHudTelemetry();
    }
  }

  public getLoadedMeta() {
    return this.loadedMeta;
  }

  private bindEvents() {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.addEventListener('start', this.handleControlStart);
    this.controls.addEventListener('end', this.handleControlEnd);
    this.controls.addEventListener('change', this.handleControlChange);
  }

  private handleVisibilityChange = () => {
    if (!this.disposed && document.visibilityState === 'visible' && this.isCinemaActive()) {
      this.requestRender();
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost();
  };

  private handleContextRestored = () => {
    this.callbacks.onContextRestored();
    this.requestRender();
  };

  private handleControlStart = () => {
    this.dragActive = true;
    window.clearTimeout(this.restoreDprTimer);
    if (this.cameraTransitioning) {
      this.cameraTransitioning = false;
    }
  };

  private handleControlEnd = () => {
    this.dragActive = false;
    window.clearTimeout(this.restoreDprTimer);
    this.restoreDprTimer = window.setTimeout(() => {
      if (this.disposed || this.dragActive) return;
      const idle = this.computeIdleDpr();
      if (Math.abs(idle - this.currentDpr) >= 0.04) {
        this.applyPixelRatio(idle);
        this.requestRender();
      }
    }, 220);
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
    this.cinematic?.resize(width, height, this.currentDpr);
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
    if (this.gameCam.isGameMode()) {
      if (e.code === 'PageUp') {
        if (!this.isTower && this.activeStories === 2) this.setWalkLevel(2);
      } else if (e.code === 'PageDown') {
        if (!this.isTower) this.setWalkLevel(1);
      }
      if (
        [
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'KeyQ',
          'KeyE',
          'KeyC',
          'Space',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'ShiftLeft',
          'ShiftRight',
        ].includes(e.code)
      ) {
        this.requestRender();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  public setWalkLevel(lvl: 1 | 2) {
    this.walkLevel = lvl;
    const floorY = lvl === 1 ? LEVEL1_Y : LEVEL2_Y;
    if (this.gameCam.isGameMode()) {
      this.gameCam.setFloorElevation(floorY);
    } else {
      const eyeY = floorY + 1.62;
      const dy = eyeY - this.camera.position.y;
      this.camera.position.y = eyeY;
      this.controls.target.y += dy;
    }
    this.requestRender();
  }

  public setCameraMode(mode: CameraMode) {
    this.state.cameraMode = mode;
    this.state.walkMode = mode !== 'orbit';
    this.cameraTransitioning = false;

    if (mode === 'orbit') {
      this.gameCam.enterMode('orbit', this.camera.position, this.controls.target, LEVEL1_Y);
      this.controls.enabled = true;
      this.controls.update();
      this.requestRender();
      return;
    }

    this.controls.enabled = false;
    this.controls.autoRotate = false;

    // Pick a crisp, collision-safe spawn point on the active floor
    let floorY = this.walkLevel === 2 && !this.isTower ? LEVEL2_Y : LEVEL1_Y;
    const spawnPos = new THREE.Vector3();
    const lookAt = new THREE.Vector3();

    if (this.isTower) {
      floorY =
        this.currentTowerFloor <= 0
          ? 0.24
          : 4.6 + (this.currentTowerFloor - 1) * 3.15 + 0.22;
      if (mode === 'free-fly') {
        spawnPos.set(16, floorY + 10, 22);
        lookAt.set(0, floorY + 2, 0);
      } else if (this.currentTowerFloor <= 0) {
        // Spawn right inside Ground Reception Lobby facing north atrium desk
        spawnPos.set(0, floorY, 4.2);
        lookAt.set(0, floorY + 1.5, -3.0);
      } else {
        // Spawn inside central corridor / Flat A foyer on active tower floor
        spawnPos.set(0, floorY, 2.2);
        lookAt.set(-5.0, floorY + 1.5, 0.5);
      }
    } else if (mode === 'free-fly') {
      spawnPos.set(this.camera.position.x, Math.max(4.5, this.camera.position.y), this.camera.position.z);
      lookAt.copy(this.controls.target);
    } else {
      spawnPos.set(-1.5, floorY, 3.6);
      lookAt.set(2.0, floorY + 1.5, 0.0);
    }

    this.gameCam.enterMode(mode, spawnPos, lookAt, floorY);
    this.requestRender();
  }

  public updateState(next: ViewerState) {
    const prev = this.state;
    this.state = { ...next };
    this.applySceneState(next, false);

    if (prev.dofEnabled !== next.dofEnabled) {
      this.cinematic?.setQualityMode(
        this.qualityProfile.aaMode,
        this.qualityProfile.allowDof,
        next.dofEnabled
      );
    }

    const isTowerFlatTarget =
      this.isTower &&
      next.viewMode === 'cutaway' &&
      Boolean(next.activeRoomId && next.activeRoomId.startsWith('flat-'));

    if (prev.cameraMode !== next.cameraMode) {
      this.setCameraMode(next.cameraMode);
    } else if (prev.walkMode !== next.walkMode) {
      this.setCameraMode(next.walkMode ? 'first-person' : 'orbit');
    } else if (prev.viewMode !== next.viewMode && next.cameraMode === 'orbit' && !isTowerFlatTarget) {
      this.flyToView(next.viewMode);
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

    if (this.activeBuildStage !== null && this.activeBuildStage < 6 && !this.isTower) {
      applyBuildStageVisibility(this.building.root, this.activeBuildStage);
      if (this.activeBuildStage < 3) {
        this.building.roofGroup.visible = false;
      }
      if (this.activeBuildStage === 4) {
        this.building.roofGroup.visible = false;
      }
    }

    if (instant) {
      this.currentExploded = s.exploded;
      this.applyExplodedOffsets(s.exploded);
    }

    const hideNeighborhoodForPlan =
      s.viewMode === 'level1' || s.viewMode === 'level2';
    // Prefer explicit user SitePlacement (works for flagship & custom models), fallback to blueprint.siteContext
    this.activeCoords = s.sitePlacement
      ? { lat: s.sitePlacement.lat, lng: s.sitePlacement.lng }
      : this.currentBlueprint?.siteContext
        ? {
            lat: this.currentBlueprint.siteContext.lat,
            lng: this.currentBlueprint.siteContext.lng,
          }
        : null;
    if (!this.activeCoords) {
      this.lastGroundKey = '';
      this.lastBuildingsKey = '';
    }

    const useRealGround =
      Boolean(this.activeCoords) &&
      s.siteGroundMode !== 'studio' &&
      !hideNeighborhoodForPlan;

    // Apply exact plot offset, rotation, and scale directly on building root without rebuilding geometry
    const nextPx = s.sitePlacement && useRealGround ? s.sitePlacement.offsetXM : 0;
    const nextPz = s.sitePlacement && useRealGround ? s.sitePlacement.offsetZM : 0;
    const nextRy =
      s.sitePlacement && useRealGround
        ? -THREE.MathUtils.degToRad(s.sitePlacement.rotationDeg)
        : 0;
    const nextSc =
      s.sitePlacement && useRealGround
        ? THREE.MathUtils.clamp(s.sitePlacement.scale, 0.5, 2.0)
        : 1;
    const transformChanged =
      Math.abs(this.building.root.position.x - nextPx) > 1e-4 ||
      Math.abs(this.building.root.position.z - nextPz) > 1e-4 ||
      Math.abs(this.building.root.rotation.y - nextRy) > 1e-4 ||
      Math.abs(this.building.root.scale.x - nextSc) > 1e-4;
    if (transformChanged) {
      this.building.root.position.set(nextPx, 0, nextPz);
      this.building.root.rotation.y = nextRy;
      this.building.root.scale.setScalar(nextSc);
      this.building.root.updateMatrixWorld(true);
      if (this.showroom) {
        this.showroom.group.position.set(nextPx, 0, nextPz);
        this.showroom.group.rotation.y = nextRy;
        this.showroom.group.scale.setScalar(nextSc);
        this.showroom.group.updateMatrixWorld(true);
      }
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.neighborhood.group.visible =
      s.showNeighborhood && !hideNeighborhoodForPlan && !useRealGround && !this.isTower;

    this.syncAtmosphereVisibility();

    // Toggle synthetic outer lawn / yard slab cleanly when real satellite or street parcel is shown
    for (const child of this.building.siteGroup.children) {
      if (child.userData.isOuterLawn || child.userData.isSiteLawn) {
        child.visible = !useRealGround;
      }
    }

    this.syncSiteGround(useRealGround, s.siteGroundMode);
    const halfW = ((this.currentBlueprint?.footprintWidth ?? 26.8) * nextSc) / 2;
    const halfD = ((this.currentBlueprint?.footprintDepth ?? 15.8) * nextSc) / 2;
    this.siteBuildings.setHeroExclusion(
      nextPx,
      nextPz,
      s.sitePlacement ? s.sitePlacement.rotationDeg : 0,
      halfW,
      halfD
    );
    this.syncSiteBuildings(useRealGround && s.showContext3D);

    // Lighting & atmosphere — only update GPU lights / PMREM / shadows when actually changed
    const lightingKey = `${Math.round(s.sunAzimuth)}:${Math.round(s.sunElevation)}:${s.lightingPreset}`;
    const shadowVisKey = `${this.building.roofGroup.visible}:${this.building.level2Group.visible}:${s.showGlazing}:${s.showFurniture}:${this.activeBuildStage ?? 'all'}`;
    const interiorKey = `${s.interiorLights}:${s.interiorDimmer.toFixed(2)}`;

    if (instant || lightingKey !== this.lastLightingKey) {
      this.lastLightingKey = lightingKey;
      this.lighting.update({
        azimuthDeg: s.sunAzimuth,
        elevationDeg: s.sunElevation,
        isNight: s.lightingPreset === 'night',
        interiorLights: s.interiorLights,
        interiorDimmer: s.interiorDimmer,
        isSoftwareGl: this.isSoftwareGl,
      });
      if (!this.isSoftwareGl || instant) {
        this.lighting.bakeEnvironment(this.renderer, instant);
      }
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (instant || shadowVisKey !== this.lastShadowVisKey) {
      this.lastShadowVisKey = shadowVisKey;
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (instant || interiorKey !== this.lastInteriorKey) {
      this.lastInteriorKey = interiorKey;
      applyInteriorLighting(
        this.building,
        this.materials,
        s.interiorLights,
        s.interiorDimmer,
        this.qualityProfile.maxHeroPointLights
      );
      this.neighborhood.setNightGlow(s.interiorLights, s.interiorDimmer);
      this.lanterns.setGlow(s.interiorLights, s.interiorDimmer);
    }

    // Rotation control
    this.controls.autoRotate = !this.isSoftwareGl && s.autoRotate && !s.walkMode;
    this.controls.autoRotateSpeed = s.rotateSpeed * 2.4;
  }

  public focusOnPlacedHouse(topDown = false) {
    const p = this.state.sitePlacement;
    const tx = p ? p.offsetXM : 0;
    const tz = p ? p.offsetZM : 0;
    const sc = p ? Math.max(0.5, Math.min(2.0, p.scale)) : 1;
    if (topDown) {
      _targetPos.set(tx, (this.isTower ? 86 : 58) * sc + 16, tz + 0.1);
      _targetLook.set(tx, 0.5, tz);
    } else if (this.isTower) {
      _targetPos.set(tx + 34 * sc, 26 * sc + 8, tz + 42 * sc);
      _targetLook.set(tx, 14 * sc, tz);
    } else {
      _targetPos.set(tx + 24 * sc, 18 * sc + 6, tz + 28 * sc);
      _targetLook.set(tx, 2.2 * sc, tz);
    }
    this.cameraTransitioning = true;
    this.requestRender();
  }

  private applyExplodedOffsets(e: number) {
    this.building.level2Group.position.y = e * 4.1;
    this.building.roofGroup.position.y = e * 8.2;
    this.renderer.shadowMap.needsUpdate = true;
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

  private syncSiteBuildings(show: boolean) {
    if (!show || !this.activeCoords) {
      this.siteBuildings.setVisible(false);
      if (this.lastBuildingsVisible || this.lastBuildingsStatus.loading) {
        this.lastBuildingsVisible = false;
        this.lastBuildingsStatus = { loading: false, count: 0, error: null };
        this.callbacks.onSiteBuildingsStatus?.(this.lastBuildingsStatus);
      }
      return;
    }

    const { lat, lng } = this.activeCoords;
    const key = `${lat.toFixed(4)}:${lng.toFixed(4)}:150`;
    if (key === this.lastBuildingsKey) {
      this.siteBuildings.setVisible(true);
      if (!this.lastBuildingsVisible) {
        this.lastBuildingsVisible = true;
        this.callbacks.onSiteBuildingsStatus?.(this.lastBuildingsStatus);
      }
      return;
    }

    this.lastBuildingsKey = key;
    this.lastBuildingsVisible = true;
    this.siteBuildings.setVisible(true);
    this.lastBuildingsStatus = { loading: true, count: 0, error: null };
    this.callbacks.onSiteBuildingsStatus?.(this.lastBuildingsStatus);

    this.siteBuildings.load(lat, lng, 150).then((res) => {
      if (!res || this.disposed) return;
      if (!this.activeCoords || !this.state.showContext3D || this.state.siteGroundMode === 'studio') {
        return;
      }
      if (res.loaded) {
        this.lastBuildingsStatus = { loading: false, count: res.count, error: null };
        this.callbacks.onSiteBuildingsStatus?.(this.lastBuildingsStatus);
        this.renderer.shadowMap.needsUpdate = true;
      } else {
        this.lastBuildingsKey = '';
        this.lastBuildingsStatus = {
          loading: false,
          count: 0,
          error: res.error || '3D area unavailable',
        };
        this.callbacks.onSiteBuildingsStatus?.(this.lastBuildingsStatus);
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
    const minFloor = this.currentBlueprint.buildingKind === 'dual-3bhk-tower' ? 0 : 1;
    const clamped = Math.max(minFloor, Math.min(this.towerFloorsCount, Math.round(floorNum)));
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

  public flyToTowerFlat(
    flatId:
      | 'flat-a'
      | 'flat-b'
      | 'flat-c'
      | 'flat-d'
      | 'ground-lobby'
      | 'ground-gym'
      | 'ground-lounge'
  ) {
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
    canonicalSpec?: CanonicalBuildingSpec;
    verificationReport?: SceneVerificationReport;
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
    let canonicalSpec: CanonicalBuildingSpec | undefined;
    let verificationReport: SceneVerificationReport | undefined;

    if (!bp) {
      this.building = buildArchitecturalModel(this.materials, this.isSoftwareGl, {
        grassDensity: this.qualityProfile.grassDensity,
      });
      this.activeCoords = null;
      this.lastGroundKey = '';
      this.lastBuildingsKey = '';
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
      canonicalSpec = built.canonicalSpec;
      verificationReport = built.verificationReport;
      this.activeCoords = this.state.sitePlacement
        ? { lat: this.state.sitePlacement.lat, lng: this.state.sitePlacement.lng }
        : bp.siteContext
          ? { lat: bp.siteContext.lat, lng: bp.siteContext.lng }
          : null;
      if (!this.activeCoords) {
        this.lastGroundKey = '';
        this.lastBuildingsKey = '';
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
    this.freezeStaticMatrices(this.building.root, new Set([
      this.building.root,
      this.building.level2Group,
      this.building.roofGroup,
      this.building.waterMesh,
    ]));
    this.scene.add(this.building.root);
    this.rebuildShowroomEnhancements();
    this.lastInteriorKey = '';
    this.lastShadowVisKey = '';
    this.applySceneState(this.state, true);
    if (!this.isTower) {
      applyBuildStageVisibility(this.building.root, this.activeBuildStage);
    }
    this.renderer.shadowMap.needsUpdate = true;
    if (!this.isSoftwareGl && this.qualityProfile.tier !== 'low') {
      this.renderer.compile(this.scene, this.camera);
    }
    if (!options?.preserveCamera) {
      this.flyToView('exterior');
    }
    this.requestRender();
    this.loadedMeta = {
      rooms: resultRooms,
      totalAreaSqm,
      level1Area,
      level2Area,
      stories,
      isTower,
      towerFloors,
      activeTowerFloor,
      canonicalSpec,
      verificationReport,
    };
    return this.loadedMeta;
  }

  public setBuildStage(stage: number | null) {
    this.activeBuildStage = stage;
    if (!this.isTower) {
      applyBuildStageVisibility(this.building.root, stage);
    }
    if (stage === null || stage >= 6) {
      this.applySceneState(this.state, false);
    } else if (stage < 3) {
      this.state.viewMode = 'exterior';
      this.building.level2Group.visible = this.activeStories === 2;
      this.building.roofGroup.visible = false;
    } else if (stage === 3) {
      this.state.viewMode = 'exterior';
      this.building.level2Group.visible = this.activeStories === 2;
      this.building.roofGroup.visible = this.state.showRoof;
    } else if (stage === 4) {
      this.building.roofGroup.visible = false;
    } else {
      const hideRoofForPlan =
        this.state.viewMode === 'cutaway' ||
        this.state.viewMode === 'level1' ||
        this.state.viewMode === 'level2';
      this.building.roofGroup.visible = this.state.showRoof && !hideRoofForPlan;
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  public flyToCamera(
    pos: [number, number, number],
    target: [number, number, number],
    level?: 0 | 1 | 2
  ) {
    if (!this.isTower && level === 1) {
      this.state.viewMode = 'level1';
      this.building.roofGroup.visible = false;
      this.building.level2Group.visible = false;
    } else if (!this.isTower && level === 2 && this.activeStories === 2) {
      this.state.viewMode = 'level2';
      this.building.roofGroup.visible = false;
      this.building.level2Group.visible = true;
    }
    _targetPos.set(pos[0], pos[1], pos[2]);
    _targetLook.set(target[0], target[1], target[2]);
    this.cameraTransitioning = true;
    this.requestRender();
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

  public captureSnapshot(
    mimeType: 'image/png' | 'image/jpeg' = 'image/png',
    quality = 0.92
  ): string {
    this.renderActiveFrame();
    return this.renderer.domElement.toDataURL(mimeType, quality);
  }

  public getCameraExportPose(): {
    cameraPos: [number, number, number];
    cameraTarget: [number, number, number];
    fovDeg: number;
  } {
    return {
      cameraPos: [
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
      ],
      cameraTarget: [
        this.controls.target.x,
        this.controls.target.y,
        this.controls.target.z,
      ],
      fovDeg: this.camera.fov,
    };
  }

  public captureMultiAngleSnapshots(): string[] {
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const savedQuat = this.camera.quaternion.clone();
    const frames: string[] = [];

    const grabJpeg = (maxWidth = 1024): string => {
      this.renderer.render(this.scene, this.camera);
      const src = this.renderer.domElement;
      const scale = Math.min(1, maxWidth / Math.max(1, src.width));
      if (scale >= 0.99) {
        return src.toDataURL('image/jpeg', 0.8);
      }
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.round(src.width * scale));
      off.height = Math.max(1, Math.round(src.height * scale));
      const ctx = off.getContext('2d');
      if (!ctx) return src.toDataURL('image/jpeg', 0.78);
      ctx.drawImage(src, 0, 0, off.width, off.height);
      return off.toDataURL('image/jpeg', 0.8);
    };

    try {
      // Frame 1: Current user framing
      frames.push(grabJpeg(960));

      // Frame 2: Alternate elevated +55° orbit inspection angle
      const offset = savedPos.clone().sub(savedTarget);
      const horiz = Math.max(3, Math.hypot(offset.x, offset.z));
      const baseAngle = Math.atan2(offset.x, offset.z);
      const altAngle = baseAngle + THREE.MathUtils.degToRad(58);
      this.camera.position.set(
        savedTarget.x + Math.sin(altAngle) * horiz * 1.08,
        Math.max(savedPos.y + horiz * 0.28, savedTarget.y + 4.5),
        savedTarget.z + Math.cos(altAngle) * horiz * 1.08
      );
      this.camera.lookAt(savedTarget);
      frames.push(grabJpeg(960));
    } finally {
      this.camera.position.copy(savedPos);
      this.controls.target.copy(savedTarget);
      this.camera.quaternion.copy(savedQuat);
      this.camera.updateMatrixWorld();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    }

    return frames;
  }

  /**
   * Captures all 10 canonical acceptance benchmark viewpoints synced with
   * Blender's modules/cameras.py, then restores the user's exact viewport state.
   */
  public captureAcceptanceShotPack(
    maxDim = 960
  ): Array<{ id: AcceptanceCameraSpec['id']; label: string; dataUrl: string }> {
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const savedQuat = this.camera.quaternion.clone();
    const savedFov = this.camera.fov;
    const savedRoofVis = this.building.roofGroup.visible;
    const savedL2Vis = this.building.level2Group.visible;

    const shots: Array<{ id: AcceptanceCameraSpec['id']; label: string; dataUrl: string }> = [];
    const srcCanvas = this.renderer.domElement;

    const grab = (): string => {
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      this.renderer.render(this.scene, this.camera);
      const scale = Math.min(1, maxDim / Math.max(srcCanvas.width || 1, srcCanvas.height || 1));
      const tw = Math.max(320, Math.round((srcCanvas.width || 640) * scale));
      const th = Math.max(180, Math.round((srcCanvas.height || 360) * scale));
      const c = document.createElement('canvas');
      c.width = tw;
      c.height = th;
      const ctx = c.getContext('2d');
      if (!ctx) return srcCanvas.toDataURL('image/jpeg', 0.8);
      ctx.drawImage(srcCanvas, 0, 0, tw, th);
      return c.toDataURL('image/jpeg', 0.82);
    };

    try {
      for (const spec of COURTYARD_PAVILION_MANIFEST.acceptanceCameras) {
        this.building.roofGroup.visible = spec.viewMode !== 'cutaway';
        this.building.level2Group.visible = true;
        this.camera.fov = spec.fov;
        this.camera.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
        this.controls.target.set(spec.target[0], spec.target[1], spec.target[2]);
        this.camera.lookAt(this.controls.target);
        shots.push({ id: spec.id, label: spec.label, dataUrl: grab() });
      }
    } finally {
      this.building.roofGroup.visible = savedRoofVis;
      this.building.level2Group.visible = savedL2Vis;
      this.camera.fov = savedFov;
      this.camera.position.copy(savedPos);
      this.controls.target.copy(savedTarget);
      this.camera.quaternion.copy(savedQuat);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    }

    return shots;
  }

  public getSunAngles(): { azimuthDeg: number; elevationDeg: number } {
    return {
      azimuthDeg: this.state.sunAzimuth,
      elevationDeg: this.state.sunElevation,
    };
  }

  public async exportGLB(buildingName: string): Promise<string> {
    this.building.root.updateMatrixWorld(true);
    return exportSceneToGLB(this.building.root, buildingName);
  }

  public async exportGLTF(buildingName: string): Promise<string> {
    this.building.root.updateMatrixWorld(true);
    return exportSceneToGLTF(this.building.root, buildingName);
  }

  public exportOBJ(buildingName: string): string {
    this.building.root.updateMatrixWorld(true);
    return exportSceneToOBJ(this.building.root, buildingName);
  }

  public exportBlenderScript(opts: {
    buildingName: string;
    glbFilename: string;
    animateTurntable: boolean;
  }): string {
    const pose = this.getCameraExportPose();
    return exportBlenderPythonScript({
      buildingName: opts.buildingName,
      glbFilename: opts.glbFilename,
      sunAzimuthDeg: this.state.sunAzimuth,
      sunElevationDeg: this.state.sunElevation,
      cameraPos: pose.cameraPos,
      cameraTarget: pose.cameraTarget,
      fovDeg: pose.fovDeg,
      animateTurntable: opts.animateTurntable,
      isTower: this.isTower,
      towerFloors: this.towerFloorsCount,
      activeFloor: this.currentTowerFloor,
    });
  }

  public exportNativeTowerBlenderScript(opts: {
    buildingName: string;
    towerFloors: number;
    animateTurntable: boolean;
  }): string {
    return exportProceduralBlenderTowerScript({
      buildingName: opts.buildingName,
      towerFloors: opts.towerFloors,
      sunAzimuthDeg: this.state.sunAzimuth,
      sunElevationDeg: this.state.sunElevation,
      animateTurntable: opts.animateTurntable,
    });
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

      // 3. Game camera modes (First-Person, Third-Person, Free-Fly) with collision sliding
      if (this.gameCam.isGameMode()) {
        const gameMoved = this.gameCam.update(dt, this.keysPressed, this.controls.target);
        if (gameMoved) {
          this.cameraTransitioning = false;
          keepGoing = true;
        }
      }

      // 4. Auto-rotate or damping requires continuous tick
      if (this.controls.enabled && this.controls.autoRotate && !this.isSoftwareGl) {
        keepGoing = true;
      }

      // Subtle water texture drift during active renders
      if (this.textures.waterNormal) {
        this.textures.waterNormal.offset.x += dt * 0.03;
        this.textures.waterNormal.offset.y += dt * 0.018;
      }

      // Live shader & particle animation (world ocean waves, volumetric clouds, SDF sculpture, vapor, petals, embers)
      this.animTime += dt;
      const atm = this.lighting.getAtmosphereState();
      this.lighting.setTime(this.animTime);
      this.worldEngine.update({
        timeSec: this.animTime,
        sunDir: atm.sunDir,
        sunColor: atm.sunColor,
        skyHorizon: atm.skyHorizon,
        skyZenith: atm.skyZenith,
        isNight: atm.isNight,
        interiorLights: this.state.interiorLights,
        interiorDimmer: this.state.interiorDimmer,
      });
      if (this.atmosphereFx.group.visible) {
        this.atmosphereFx.update({
          timeSec: this.animTime,
          sunDir: atm.sunDir,
          sunColor: atm.sunColor,
          skyHorizon: atm.skyHorizon,
          isGoldenOrNight: atm.isGoldenOrNight,
        });
      }
      if (this.particles.group.visible) {
        this.particles.update(this.animTime, atm.isGoldenOrNight);
      }
      if (
        this.isCinemaActive() &&
        document.visibilityState === 'visible'
      ) {
        keepGoing = true;
      }

      const renderStartMs = performance.now();
      if (this.controls.enabled) {
        this.controls.update();
      }
      this.renderActiveFrame();
      const frameCostMs = performance.now() - renderStartMs;

      // Dynamic resolution & auto-tier governor during active motion only (zero idle CPU cost)
      if (!this.isSoftwareGl && (this.dragActive || this.cameraTransitioning || this.controls.autoRotate)) {
        const dtMs = Math.max(dt * 1000, frameCostMs);
        if (dtMs > 28 && this.currentDpr > this.computeDragDpr() + 0.04) {
          this.applyPixelRatio(this.computeDragDpr());
        }
        if (this.qualityPref === 'auto' && this.dragActive) {
          this.dragFrameDeltas.push(dtMs);
          if (this.dragFrameDeltas.length >= 12) {
            const avg =
              this.dragFrameDeltas.reduce((sum, v) => sum + v, 0) /
              this.dragFrameDeltas.length;
            this.dragFrameDeltas.length = 0;
            if (avg > 45) {
              const lower = stepDownTier(this.effectiveTier);
              if (lower) {
                this.applyEffectiveTier(lower);
              }
            }
          }
        }
      }

      // Update projected room labels & 2D minimap tracker (throttled ~10fps + dirty-checked)
      const now = performance.now();
      if (now - this.lastHudPush > 100) {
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
    // 1. Orbit azimuth readout (only push to React when integer degree changed)
    const dx = this.camera.position.x - this.controls.target.x;
    const dz = this.camera.position.z - this.controls.target.z;
    const deg = Math.round(((THREE.MathUtils.radToDeg(Math.atan2(dx, dz)) % 360) + 360) % 360);
    if (deg !== this.lastOrbitDeg) {
      this.lastOrbitDeg = deg;
      this.callbacks.onOrbitAngle(deg);
    }

    // 2. Minimap camera tracker (only push when floorplan minimap is actually open & moved)
    if (this.floorplanOpen) {
      this.camera.getWorldDirection(_forward);
      const yaw = Math.atan2(_forward.x, -_forward.z);
      const lvl: 1 | 2 =
        this.state.viewMode === 'level2' || this.camera.position.y > 4.2 ? 2 : 1;
      const sig = `${Math.round(this.camera.position.x * 10)}:${Math.round(this.camera.position.z * 10)}:${Math.round(yaw * 25)}:${lvl}`;
      if (sig !== this.lastCamSig) {
        this.lastCamSig = sig;
        this.callbacks.onCameraPose({
          x: this.camera.position.x,
          z: this.camera.position.z,
          yaw,
          level: lvl,
        });
      }
    }

    // 3. 3D Room Markers (only push when enabled & positions moved > 1px)
    if (this.state.showLabels) {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const labels: ProjectedLabel[] = [];
      let sig = '';
      for (const room of this.activeRooms) {
        if (room.level === 2 && !this.building.level2Group.visible) continue;
        if (room.level === 1 && this.state.viewMode === 'level2') continue;
        if (room.level === 0 && this.state.viewMode !== 'exterior' && this.state.viewMode !== 'top') continue;

        const yOff =
          room.level === 2 ? this.building.level2Group.position.y : 0;
        _vec3.set(room.markerPos[0], room.markerPos[1] + yOff, room.markerPos[2]);
        _vec3.project(this.camera);
        const visible = _vec3.z > -1 && _vec3.z < 1 && Math.abs(_vec3.x) < 0.96 && Math.abs(_vec3.y) < 0.92;
        const px = (_vec3.x * 0.5 + 0.5) * w;
        const py = (-_vec3.y * 0.5 + 0.5) * h;
        sig += `${room.id}:${visible ? 1 : 0}:${Math.round(px)}:${Math.round(py)}|`;
        labels.push({
          id: room.id,
          label: room.shortLabel,
          level: room.level,
          x: px,
          y: py,
          visible,
        });
      }
      if (sig !== this.lastLabelsSig) {
        this.lastLabelsSig = sig;
        this.callbacks.onLabelsUpdate(labels);
      }
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.clearTimeout(this.restoreDprTimer);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.controls.removeEventListener('start', this.handleControlStart);
    this.controls.removeEventListener('end', this.handleControlEnd);
    this.controls.removeEventListener('change', this.handleControlChange);
    this.controls.dispose();
    this.gameCam.dispose();
    if (this.showroom) {
      this.scene.remove(this.showroom.group);
      this.showroom.dispose();
      this.showroom = null;
    }

    this.cinematic?.dispose();
    this.atmosphereFx.dispose();
    this.particles.dispose();
    this.lanterns.dispose();
    for (const bt of this.blossomTrees) bt.dispose();
    this.worldEngine.dispose();
    this.lighting.dispose();
    this.siteBuildings.dispose();
    this.siteGround.dispose();
    this.neighborhood.dispose();
    this.building.dispose();
    this.materials.disposeAll();
    this.textures.disposeAll();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
