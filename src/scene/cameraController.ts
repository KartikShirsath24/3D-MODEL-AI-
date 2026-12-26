import * as THREE from 'three';
import type { CameraMode } from '../data/buildingData';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface CameraBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _wishDir = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();
const _lookAt = new THREE.Vector3();

const EYE_HEIGHT = 1.64;
const AVATAR_RADIUS = 0.3;
const THIRD_PERSON_DIST = 3.85;
const THIRD_PERSON_HEIGHT = 2.05;

/**
 * Minimalist articulated architectural scale figure used in Third-Person mode.
 * Tailored charcoal silhouette with warm ivory collar so it reads crisply inside
 * bright white luxury showroom interiors without looking cartoonish.
 */
function buildArchitecturalAvatar(): {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  dispose: () => void;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const root = new THREE.Group();
  root.name = 'walkthrough-avatar';

  const coatMat = new THREE.MeshStandardMaterial({
    color: 0x2a313b,
    roughness: 0.72,
    metalness: 0.08,
  });
  const trousersMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    roughness: 0.84,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdcc0a8,
    roughness: 0.65,
    metalness: 0.0,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xe9e3d7,
    roughness: 0.78,
  });
  disposables.push(coatMat, trousersMat, skinMat, accentMat);

  const mkGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  // Legs (pivoted at hip y = 0.86)
  const legGeo = mkGeo(new THREE.CapsuleGeometry(0.085, 0.56, 6, 12));
  const shoeGeo = mkGeo(new THREE.BoxGeometry(0.14, 0.08, 0.25));
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.11, 0.86, 0);
  const lLegMesh = new THREE.Mesh(legGeo, trousersMat);
  lLegMesh.position.y = -0.39;
  lLegMesh.castShadow = true;
  const lShoe = new THREE.Mesh(shoeGeo, coatMat);
  lShoe.position.set(0, -0.82, 0.04);
  leftLeg.add(lLegMesh, lShoe);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.11, 0.86, 0);
  const rLegMesh = new THREE.Mesh(legGeo, trousersMat);
  rLegMesh.position.y = -0.39;
  rLegMesh.castShadow = true;
  const rShoe = new THREE.Mesh(shoeGeo, coatMat);
  rShoe.position.set(0, -0.82, 0.04);
  rightLeg.add(rLegMesh, rShoe);

  // Torso (y = 0.88 .. 1.44)
  const torsoGeo = mkGeo(new THREE.CapsuleGeometry(0.19, 0.34, 8, 14));
  const torso = new THREE.Mesh(torsoGeo, coatMat);
  torso.position.y = 1.16;
  torso.scale.set(1.06, 1.0, 0.68);
  torso.castShadow = true;

  const collarGeo = mkGeo(new THREE.CylinderGeometry(0.095, 0.125, 0.07, 14));
  const collar = new THREE.Mesh(collarGeo, accentMat);
  collar.position.y = 1.44;

  // Head
  const headGeo = mkGeo(new THREE.SphereGeometry(0.125, 16, 14));
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.6;
  head.castShadow = true;

  const hairGeo = mkGeo(new THREE.SphereGeometry(0.128, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const hair = new THREE.Mesh(hairGeo, trousersMat);
  hair.position.set(0, 1.62, -0.01);

  // Arms (pivoted at shoulder y = 1.38)
  const armGeo = mkGeo(new THREE.CapsuleGeometry(0.058, 0.44, 6, 10));
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 1.38, 0);
  const lArmMesh = new THREE.Mesh(armGeo, coatMat);
  lArmMesh.position.y = -0.26;
  lArmMesh.castShadow = true;
  leftArm.add(lArmMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 1.38, 0);
  const rArmMesh = new THREE.Mesh(armGeo, coatMat);
  rArmMesh.position.y = -0.26;
  rArmMesh.castShadow = true;
  rightArm.add(rArmMesh);

  // Soft ground shadow disc under avatar
  const discGeo = mkGeo(new THREE.CircleGeometry(0.32, 20));
  const discMat = new THREE.MeshBasicMaterial({
    color: 0x0b0e12,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  disposables.push(discMat);
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.012;

  root.add(disc, leftLeg, rightLeg, torso, collar, head, hair, leftArm, rightArm);
  root.visible = false;

  return {
    root,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Unified 4-mode game camera controller (Orbit, First-Person, Third-Person, Free-Fly)
 * with smooth drag mouse-look, Sprint, Q/E lift, and AABB sliding wall/furniture collision.
 */
export class GameCameraController {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private avatar: ReturnType<typeof buildArchitecturalAvatar>;
  private mode: CameraMode = 'orbit';
  private colliders: ColliderBox[] = [];
  private bounds: CameraBounds = {
    minX: -48,
    maxX: 48,
    minZ: -44,
    maxZ: 44,
    minY: 0.6,
    maxY: 65,
  };

  // Player foot position (y = floor elevation) + look angles
  private footPos = new THREE.Vector3(0, 0.24, 6);
  private yaw = 0; // radians, 0 faces -Z
  private pitch = -0.04; // radians, clamped
  private walkPhase = 0;
  private moveSpeed = 0;
  private looking = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private domElement: HTMLElement | null = null;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.scene = scene;
    this.camera = camera;
    this.avatar = buildArchitecturalAvatar();
    this.scene.add(this.avatar.root);
  }

  public attach(dom: HTMLElement) {
    this.domElement = dom;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('blur', this.onBlur);
  }

  public detach() {
    if (this.domElement) {
      this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('blur', this.onBlur);
    this.domElement = null;
  }

  public setColliders(boxes: ColliderBox[], bounds?: Partial<CameraBounds>) {
    this.colliders = boxes;
    if (bounds) {
      this.bounds = { ...this.bounds, ...bounds };
    }
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public isGameMode(): boolean {
    return this.mode !== 'orbit';
  }

  public setFloorElevation(floorY: number) {
    this.footPos.y = floorY;
    this.avatar.root.position.copy(this.footPos);
    if (this.mode === 'first-person') {
      this.camera.position.y = floorY + EYE_HEIGHT;
    } else if (this.mode === 'third-person') {
      this.applyThirdPersonCamera(1.0);
    }
  }

  public enterMode(
    nextMode: CameraMode,
    spawnPos: THREE.Vector3,
    lookTarget: THREE.Vector3,
    floorY: number
  ) {
    this.mode = nextMode;
    this.looking = false;
    this.walkPhase = 0;

    if (nextMode === 'orbit') {
      this.avatar.root.visible = false;
      return;
    }

    // Orient yaw/pitch toward lookTarget
    const dx = lookTarget.x - spawnPos.x;
    const dz = lookTarget.z - spawnPos.z;
    const dy = lookTarget.y - (floorY + EYE_HEIGHT);
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.9, 0.9);

    if (nextMode === 'free-fly') {
      this.footPos.copy(spawnPos);
      this.camera.position.copy(spawnPos);
      this.avatar.root.visible = false;
      this.applyFirstPersonLook();
    } else if (nextMode === 'first-person') {
      this.footPos.set(spawnPos.x, floorY, spawnPos.z);
      this.resolveSpawnOverlap();
      this.avatar.root.visible = false;
      this.camera.position.set(this.footPos.x, floorY + EYE_HEIGHT, this.footPos.z);
      this.applyFirstPersonLook();
    } else if (nextMode === 'third-person') {
      this.footPos.set(spawnPos.x, floorY, spawnPos.z);
      this.resolveSpawnOverlap();
      this.avatar.root.visible = true;
      this.avatar.root.position.copy(this.footPos);
      this.avatar.root.rotation.y = this.yaw + Math.PI;
      this.applyThirdPersonCamera(1.0);
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.mode === 'orbit') return;
    if (e.button !== 0 && e.button !== 2) return;
    this.looking = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.mode === 'orbit' || !this.looking) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const sensitivity = 0.0038;
    this.yaw -= dx * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sensitivity, -1.12, 1.12);
  };

  private onPointerUp = () => {
    this.looking = false;
  };

  private onBlur = () => {
    this.looking = false;
  };

  private resolveSpawnOverlap() {
    // Gently nudge player out of any collider if spawn point landed inside furniture
    for (let iter = 0; iter < 4; iter++) {
      let pushed = false;
      const bodyMinY = this.footPos.y + 0.25;
      const bodyMaxY = this.footPos.y + 1.55;
      for (const b of this.colliders) {
        if (b.maxY < bodyMinY || b.minY > bodyMaxY) continue;
        if (
          this.footPos.x + AVATAR_RADIUS > b.minX &&
          this.footPos.x - AVATAR_RADIUS < b.maxX &&
          this.footPos.z + AVATAR_RADIUS > b.minZ &&
          this.footPos.z - AVATAR_RADIUS < b.maxZ
        ) {
          const pushL = this.footPos.x + AVATAR_RADIUS - b.minX;
          const pushR = b.maxX - (this.footPos.x - AVATAR_RADIUS);
          const pushF = this.footPos.z + AVATAR_RADIUS - b.minZ;
          const pushB = b.maxZ - (this.footPos.z - AVATAR_RADIUS);
          const minPush = Math.min(pushL, pushR, pushF, pushB);
          if (minPush === pushL) this.footPos.x -= pushL + 0.04;
          else if (minPush === pushR) this.footPos.x += pushR + 0.04;
          else if (minPush === pushF) this.footPos.z -= pushF + 0.04;
          else this.footPos.z += pushB + 0.04;
          pushed = true;
        }
      }
      if (!pushed) break;
    }
  }

  private isBlocked(x: number, y: number, z: number): boolean {
    const bodyMinY = y + 0.28;
    const bodyMaxY = y + 1.55;
    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (b.maxY < bodyMinY || b.minY > bodyMaxY) continue;
      if (
        x + AVATAR_RADIUS > b.minX &&
        x - AVATAR_RADIUS < b.maxX &&
        z + AVATAR_RADIUS > b.minZ &&
        z - AVATAR_RADIUS < b.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  private applyFirstPersonLook() {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = 0;
  }

  private applyThirdPersonCamera(alpha: number) {
    const cosP = Math.cos(this.pitch * 0.65);
    const sinP = Math.sin(this.pitch * 0.65);
    const camDist = THIRD_PERSON_DIST * Math.max(0.55, cosP);
    const backX = Math.sin(this.yaw) * camDist;
    const backZ = Math.cos(this.yaw) * camDist;
    const targetY = this.footPos.y + THIRD_PERSON_HEIGHT - sinP * 1.4;

    _desiredCam.set(
      THREE.MathUtils.clamp(this.footPos.x + backX, this.bounds.minX, this.bounds.maxX),
      THREE.MathUtils.clamp(targetY, this.footPos.y + 0.9, this.bounds.maxY),
      THREE.MathUtils.clamp(this.footPos.z + backZ, this.bounds.minZ, this.bounds.maxZ)
    );

    // Pull chase camera closer if a wall sits directly behind the avatar
    const testSteps = 5;
    for (let i = 1; i <= testSteps; i++) {
      const t = i / testSteps;
      const sx = THREE.MathUtils.lerp(this.footPos.x, _desiredCam.x, t);
      const sz = THREE.MathUtils.lerp(this.footPos.z, _desiredCam.z, t);
      if (this.isBlocked(sx, this.footPos.y, sz)) {
        const safe = Math.max(0.28, (i - 0.6) / testSteps);
        _desiredCam.x = THREE.MathUtils.lerp(this.footPos.x, _desiredCam.x, safe);
        _desiredCam.z = THREE.MathUtils.lerp(this.footPos.z, _desiredCam.z, safe);
        break;
      }
    }

    this.camera.position.lerp(_desiredCam, alpha);
    _lookAt.set(
      this.footPos.x - Math.sin(this.yaw) * 0.6,
      this.footPos.y + 1.42 + sinP * 0.55,
      this.footPos.z - Math.cos(this.yaw) * 0.6
    );
    this.camera.lookAt(_lookAt);
  }

  /**
   * Advances active game camera physics, collision sliding, and avatar animation.
   * Returns true if the scene changed and should keep rendering.
   */
  public update(dt: number, keys: Set<string>, controlsTargetOut: THREE.Vector3): boolean {
    if (this.mode === 'orbit') return false;

    const clampedDt = Math.min(Math.max(dt, 0.008), 0.05);
    const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const baseSpeed = this.mode === 'free-fly' ? 7.8 : 3.9;
    const speed = baseSpeed * (sprinting ? 1.85 : 1.0);

    // Forward & Right on horizontal plane from yaw (0 = -Z)
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.crossVectors(_fwd, _up).normalize();

    let moveF = 0;
    let moveR = 0;
    let moveY = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveF += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveF -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveR += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveR -= 1;
    if (this.mode === 'free-fly') {
      if (keys.has('KeyE') || keys.has('Space')) moveY += 1;
      if (keys.has('KeyQ') || keys.has('KeyC')) moveY -= 1;
    }

    _wishDir.set(0, 0, 0);
    if (moveF !== 0 || moveR !== 0) {
      _wishDir.addScaledVector(_fwd, moveF).addScaledVector(_right, moveR).normalize();
    }

    const moving = _wishDir.lengthSq() > 0.001 || moveY !== 0;

    if (this.mode === 'free-fly') {
      if (moveF !== 0) {
        const pitchFwdY = Math.sin(this.pitch) * moveF;
        this.footPos.y += pitchFwdY * speed * clampedDt * 0.7;
      }
      this.footPos.x += _wishDir.x * speed * clampedDt;
      this.footPos.z += _wishDir.z * speed * clampedDt;
      this.footPos.y += moveY * speed * clampedDt;
      this.footPos.x = THREE.MathUtils.clamp(this.footPos.x, this.bounds.minX, this.bounds.maxX);
      this.footPos.z = THREE.MathUtils.clamp(this.footPos.z, this.bounds.minZ, this.bounds.maxZ);
      this.footPos.y = THREE.MathUtils.clamp(this.footPos.y, this.bounds.minY, this.bounds.maxY);

      this.camera.position.copy(this.footPos);
      this.applyFirstPersonLook();
      controlsTargetOut.copy(this.footPos).addScaledVector(_fwd, 6);
      return moving || this.looking;
    }

    // Grounded collision sliding for First-Person & Third-Person
    const nextX = THREE.MathUtils.clamp(
      this.footPos.x + _wishDir.x * speed * clampedDt,
      this.bounds.minX,
      this.bounds.maxX
    );
    const nextZ = THREE.MathUtils.clamp(
      this.footPos.z + _wishDir.z * speed * clampedDt,
      this.bounds.minZ,
      this.bounds.maxZ
    );

    const prevX = this.footPos.x;
    const prevZ = this.footPos.z;
    if (!this.isBlocked(nextX, this.footPos.y, this.footPos.z)) {
      this.footPos.x = nextX;
    }
    if (!this.isBlocked(this.footPos.x, this.footPos.y, nextZ)) {
      this.footPos.z = nextZ;
    }

    const actualDist = Math.hypot(this.footPos.x - prevX, this.footPos.z - prevZ);
    const instantSpeed = actualDist / clampedDt;
    this.moveSpeed = THREE.MathUtils.damp(this.moveSpeed, instantSpeed, 10, clampedDt);

    if (this.mode === 'first-person') {
      // Subtle natural walking head bob
      const bob = this.moveSpeed > 0.2 ? Math.sin(this.walkPhase * 1.0) * 0.024 : 0;
      if (this.moveSpeed > 0.15) {
        this.walkPhase += clampedDt * (sprinting ? 11.5 : 7.8);
      }
      this.camera.position.set(this.footPos.x, this.footPos.y + EYE_HEIGHT + bob, this.footPos.z);
      this.applyFirstPersonLook();
      controlsTargetOut.set(
        this.footPos.x + _fwd.x * 5,
        this.footPos.y + EYE_HEIGHT + Math.sin(this.pitch) * 5,
        this.footPos.z + _fwd.z * 5
      );
      return moving || this.looking || this.moveSpeed > 0.08;
    }

    // Third-Person mode: update avatar facing & articulated limb swing
    this.avatar.root.position.copy(this.footPos);
    if (_wishDir.lengthSq() > 0.001) {
      const targetHeading = Math.atan2(_wishDir.x, _wishDir.z);
      let diff = targetHeading - this.avatar.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.avatar.root.rotation.y += diff * Math.min(1, clampedDt * 12);
    }

    if (this.moveSpeed > 0.15) {
      this.walkPhase += clampedDt * (sprinting ? 12.0 : 8.2);
    }
    const swingAmp = Math.min(0.55, this.moveSpeed * 0.11);
    const s = Math.sin(this.walkPhase) * swingAmp;
    this.avatar.leftLeg.rotation.x = s;
    this.avatar.rightLeg.rotation.x = -s;
    this.avatar.leftArm.rotation.x = -s * 0.72;
    this.avatar.rightArm.rotation.x = s * 0.72;

    this.applyThirdPersonCamera(Math.min(1, clampedDt * 11));
    controlsTargetOut.set(this.footPos.x, this.footPos.y + 1.4, this.footPos.z);
    return moving || this.looking || this.moveSpeed > 0.08;
  }

  public dispose() {
    this.detach();
    this.scene.remove(this.avatar.root);
    this.avatar.dispose();
  }
}
