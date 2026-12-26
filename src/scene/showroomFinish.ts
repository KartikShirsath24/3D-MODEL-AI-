import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { BuildingModel } from './building';
import type { ArchitecturalMaterials } from './materials';
import type { ColliderBox } from './cameraController';

export interface ShowroomEnhancementHandle {
  group: THREE.Group;
  colliders: ColliderBox[];
  setReflectorsEnabled: (enabled: boolean) => void;
  setTrimVisible: (visible: boolean) => void;
  dispose: () => void;
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/**
 * Semi-transparent Fresnel-inspired planar reflection shader layered cleanly
 * over PBR marble floors so veining & tile seams stay sharp while real walls,
 * furniture, and sky reflect crisply.
 */
const SUBTLE_MARBLE_REFLECTOR_SHADER = {
  name: 'SubtleMarbleReflectorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uOpacity: { value: 0.22 },
  },
  vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vUv = textureMatrix * vec4( position, 1.0 );
      vec4 wp = modelMatrix * vec4( position, 1.0 );
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uOpacity;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vec4 base = texture2DProj( tDiffuse, vUv );
      vec3 viewDir = normalize( cameraPosition - vWorldPos );
      float fresnel = pow( 1.0 - max( viewDir.y, 0.0 ), 3.0 );
      float alpha = clamp( uOpacity * ( 0.45 + 0.95 * fresnel ), 0.08, 0.44 );
      gl_FragColor = vec4( base.rgb * color, alpha );
    }
  `,
};

/**
 * Shared luxury showroom post-build enrichment pass run identically on:
 * - Default Crestview 10F Dual 3 BHK Minimalist Tower
 * - Empire 14F Residential Tower
 * - Every uploaded floor plan (PDF, image, CAD/DXF)
 */
export function buildShowroomEnhancements(opts: {
  building: BuildingModel;
  materials: ArchitecturalMaterials;
  isTower: boolean;
  footprintWidth: number;
  footprintDepth: number;
  activeFloorY: number;
  enableReflectors: boolean;
}): ShowroomEnhancementHandle {
  const {
    building,
    materials,
    isTower,
    footprintWidth,
    footprintDepth,
    activeFloorY,
    enableReflectors,
  } = opts;

  const group = new THREE.Group();
  group.name = 'showroom-enhancements';

  const trimGroup = new THREE.Group();
  trimGroup.name = 'showroom-trim-ao';
  group.add(trimGroup);

  const reflectorGroup = new THREE.Group();
  reflectorGroup.name = 'showroom-reflectors';
  group.add(reflectorGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const reflectors: Reflector[] = [];
  const colliders: ColliderBox[] = [];

  building.root.updateMatrixWorld(true);

  const halfW = Math.max(4, footprintWidth * 0.5) + 1.5;
  const halfD = Math.max(4, footprintDepth * 0.5) + 1.5;

  // 1. Contact-shadow AO decals beneath furniture pieces so everything reads grounded
  const aoGeo = new THREE.PlaneGeometry(1, 1);
  aoGeo.rotateX(-Math.PI / 2);
  disposables.push(aoGeo);

  const aoMatrices: THREE.Matrix4[] = [];
  const seenFurniture = new Set<THREE.Object3D>();
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  for (const furnObj of building.furnitureObjects) {
    if (seenFurniture.has(furnObj)) continue;
    seenFurniture.add(furnObj);

    furnObj.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!child.visible || child.userData.isContactShadow) return;
      const geo = child.geometry;
      if (!geo) return;
      _box.setFromObject(child);
      if (_box.isEmpty()) return;
      _box.getSize(_size);
      _box.getCenter(_center);

      if (Math.abs(_center.x) > halfW || Math.abs(_center.z) > halfD) return;
      if (_size.x > 6.5 || _size.z > 6.5) return;
      if (_size.y < 0.16) return;
      if (_size.x < 0.25 && _size.z < 0.25) return;

      if (_size.x >= 0.4 && _size.z >= 0.4 && _size.y >= 0.22 && aoMatrices.length < 320) {
        pos.set(_center.x, _box.min.y + 0.009, _center.z);
        scl.set(_size.x * 1.18, 1, _size.z * 1.18);
        mat4.compose(pos, quat, scl);
        aoMatrices.push(mat4.clone());
      }

      if (_size.y >= 0.35 && _size.y <= 2.4 && (_size.x >= 0.4 || _size.z >= 0.4)) {
        colliders.push({
          minX: _box.min.x,
          maxX: _box.max.x,
          minY: _box.min.y,
          maxY: _box.max.y,
          minZ: _box.min.z,
          maxZ: _box.max.z,
        });
      }
    });
  }

  if (aoMatrices.length > 0) {
    const aoMat = materials.contactShadow.clone();
    aoMat.opacity = 0.28;
    disposables.push(aoMat);
    const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoMatrices.length);
    aoInst.name = 'furniture-contact-ao';
    aoInst.renderOrder = 2;
    aoMatrices.forEach((m, i) => aoInst.setMatrixAt(i, m));
    aoInst.instanceMatrix.needsUpdate = true;
    trimGroup.add(aoInst);
  }

  // 2. Scan architectural structure for wall collision AABBs + subtle baseboard shadow-gap strips
  const baseGeo = new THREE.BoxGeometry(1, 0.085, 1);
  disposables.push(baseGeo);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x20242a,
    roughness: 0.48,
    metalness: 0.45,
  });
  disposables.push(baseMat);
  const baseMatrices: THREE.Matrix4[] = [];

  const scanRoot = (root: THREE.Object3D, skipNames: Set<string>) => {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!obj.visible) return;
      if (obj.userData.isContactShadow || obj.userData.isOuterLawn || obj.userData.isSiteLawn) {
        return;
      }
      if (skipNames.has(obj.name)) return;
      if (building.furnitureObjects.includes(obj)) return;
      if (obj instanceof THREE.InstancedMesh) return;

      _box.setFromObject(obj);
      if (_box.isEmpty()) return;
      _box.getSize(_size);
      _box.getCenter(_center);

      if (Math.abs(_center.x) > halfW || Math.abs(_center.z) > halfD) return;
      const isHorizontalSlab = _size.y < 0.45 && Math.max(_size.x, _size.z) > 2.0;
      if (isHorizontalSlab) return;

      const minPlan = Math.min(_size.x, _size.z);
      const maxPlan = Math.max(_size.x, _size.z);
      const isWall = _size.y >= 1.4 && minPlan >= 0.05 && minPlan <= 0.72 && maxPlan >= 0.55;
      const isColumn = _size.y >= 1.8 && minPlan >= 0.25 && maxPlan <= 1.25;

      if (isWall || isColumn) {
        colliders.push({
          minX: _box.min.x,
          maxX: _box.max.x,
          minY: _box.min.y,
          maxY: _box.max.y,
          minZ: _box.min.z,
          maxZ: _box.max.z,
        });

        if (
          isWall &&
          maxPlan >= 1.4 &&
          Math.abs(_box.min.y - activeFloorY) < 0.45 &&
          baseMatrices.length < 180
        ) {
          pos.set(_center.x, _box.min.y + 0.044, _center.z);
          scl.set(_size.x + 0.014, 1, _size.z + 0.014);
          mat4.compose(pos, quat, scl);
          baseMatrices.push(mat4.clone());
        }
      }
    });
  };

  scanRoot(building.level1Group, new Set(['lawn', 'site-lawn', 'outer-lawn']));
  if (building.level2Group.visible) {
    scanRoot(building.level2Group, new Set(['lawn', 'site-lawn', 'outer-lawn']));
  }

  if (baseMatrices.length > 0) {
    const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, baseMatrices.length);
    baseInst.name = 'showroom-baseboards';
    baseInst.castShadow = false;
    baseInst.receiveShadow = true;
    baseMatrices.forEach((m, i) => baseInst.setMatrixAt(i, m));
    baseInst.instanceMatrix.needsUpdate = true;
    trimGroup.add(baseInst);
  }

  // 3. Real-time Fresnel planar luxury marble floor reflection (High/Ultra tiers only)
  const addHeroReflector = (w: number, d: number, x: number, y: number, z: number) => {
    const rGeo = new THREE.PlaneGeometry(w, d);
    disposables.push(rGeo);
    const reflector = new Reflector(rGeo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: 0xffffff,
      multisample: 0,
      shader: SUBTLE_MARBLE_REFLECTOR_SHADER,
    });
    const rMat = reflector.material as THREE.ShaderMaterial;
    rMat.transparent = true;
    rMat.depthWrite = false;
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(x, y, z);
    reflector.renderOrder = 1;
    reflectors.push(reflector);
    reflectorGroup.add(reflector);
  };

  if (isTower) {
    // Crisp ground-floor Reception Lobby marble reflection
    addHeroReflector(5.6, 8.6, 0, 0.25, 0.9);
  } else {
    const rw = Math.min(8.5, footprintWidth * 0.44);
    const rd = Math.min(6.0, footprintDepth * 0.4);
    if (rw >= 2.4 && rd >= 2.4) {
      addHeroReflector(rw, rd, 0, activeFloorY + 0.015, 0.8);
    }
  }

  reflectorGroup.visible = enableReflectors;

  return {
    group,
    colliders,
    setReflectorsEnabled: (enabled: boolean) => {
      reflectorGroup.visible = enabled;
    },
    setTrimVisible: (visible: boolean) => {
      trimGroup.visible = visible;
    },
    dispose: () => {
      for (const r of reflectors) {
        r.dispose();
      }
      disposables.forEach((d) => d.dispose());
    },
  };
}
