import * as THREE from 'three';
import type { ArchitecturalMaterials } from './materials';

/** Deterministic pseudo-random generator for reproducible world layout */
function makeRand(seed: number): () => number {
  let s = (Math.floor(seed * 9301 + 49297) >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Fast smooth 2D value noise for terrain heightfields
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/**
 * Ridged Multifractal Noise (Musgrave) producing sharp alpine ridges & valleys.
 */
function ridgedFbm(x: number, z: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    let n = noise2(x * freq, z * freq) * 2.0 - 1.0;
    n = 1.0 - Math.abs(n);
    n *= n * weight;
    weight = Math.min(1.0, Math.max(0.15, n * 1.65));
    sum += n * amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum;
}

/**
 * Exact continuous world height function so every boulder, tree, lantern, and
 * city block sits flush on the ground with zero floating or clipping.
 * Smoothly flattens inside the hero house, street, and neighboring parcel zone.
 */
export function worldGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x * 0.92, z * 0.95);
  // Keep residential neighborhood parcel completely flat up to 52m radius
  const parcelMask = THREE.MathUtils.smoothstep(dist, 54, 128);
  if (parcelMask <= 0.0001) return -0.05;

  // Open coastal bay in the far South-East (+Z/+X quadrant beyond 115m)
  const bayAngle = Math.atan2(z, x);
  const bayBias = THREE.MathUtils.smoothstep(bayAngle, 0.25, 1.35) *
    THREE.MathUtils.smoothstep(2.45 - bayAngle, 0.15, 0.95);
  const bayCut = bayBias * THREE.MathUtils.smoothstep(dist, 92, 165);

  const ridge = ridgedFbm(x * 0.0085 + 3.1, z * 0.0085 - 1.7, 5);
  const detail = (noise2(x * 0.04, z * 0.04) - 0.5) * 3.8;
  const height = (ridge * 38.0 - 6.0 + detail) * parcelMask;

  // Carve coastal bay basin smoothly below sea level (-1.6m)
  const seaCarve = THREE.MathUtils.lerp(height, -4.5, bayCut * 0.94);
  return Math.max(-5.5, seaCarve);
}

/**
 * Builds the continuous Ridged Multifractal Terrain ring with slope/elevation
 * PBR biome coloring (meadow grass, olive scrub, limestone cliff, ridge crest).
 */
function buildRidgedTerrain(segments = 112): THREE.Mesh {
  const size = 560;
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = worldGroundHeightAt(x, z);
    pos.setY(i, y);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const col = new THREE.Color();
  const cSand = new THREE.Color(0x9b927c);
  const cMeadow = new THREE.Color(0x4c613d);
  const cHighGrass = new THREE.Color(0x5c6844);
  const cRock = new THREE.Color(0x6b6c6a);
  const cCrest = new THREE.Color(0xcbd1d4);

  for (let i = 0; i < count; i++) {
    const y = pos.getY(i);
    const ny = norm.getY(i); // 1 = flat, 0 = vertical cliff
    const slope = 1.0 - THREE.MathUtils.clamp(ny, 0, 1);

    if (y < -0.5) {
      col.copy(cSand);
    } else if (y < 6.0) {
      col.copy(cMeadow).lerp(cHighGrass, THREE.MathUtils.clamp(y / 6.0, 0, 1));
    } else {
      col.copy(cHighGrass).lerp(cRock, THREE.MathUtils.clamp((y - 6.0) / 14.0, 0, 1));
    }

    // Steep slopes expose stratified limestone/granite rock
    if (slope > 0.22) {
      col.lerp(cRock, THREE.MathUtils.smoothstep(slope, 0.22, 0.56));
    }
    // Highest ridge peaks catch crisp cool mineral/alpine dust
    if (y > 21.0) {
      col.lerp(cCrest, THREE.MathUtils.smoothstep(y, 21.0, 32.0) * 0.72);
    }
    // Subtle organic variation
    const v = 0.92 + hash2(Math.round(pos.getX(i) * 0.5), Math.round(pos.getZ(i) * 0.5)) * 0.14;
    colors[i * 3] = Math.min(1, col.r * v);
    colors[i * 3 + 1] = Math.min(1, col.g * v);
    colors[i * 3 + 2] = Math.min(1, col.b * v);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.3,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ridged-fractal-terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/** Generates a procedural skyscraper facade texture with lit evening window bands */
function makeCityFacadeTexture(): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const S = 256;
  const colC = document.createElement('canvas');
  colC.width = S;
  colC.height = S;
  const cCtx = colC.getContext('2d')!;
  cCtx.fillStyle = '#36414d';
  cCtx.fillRect(0, 0, S, S);

  const emC = document.createElement('canvas');
  emC.width = S;
  emC.height = S;
  const eCtx = emC.getContext('2d')!;
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, S, S);

  const rand = makeRand(909);
  const cols = 12;
  const rows = 24;
  const cw = S / cols;
  const ch = S / rows;

  for (let r = 0; r < rows; r++) {
    // Structural spandrel band
    cCtx.fillStyle = r % 6 === 0 ? '#4e5864' : '#2a333e';
    cCtx.fillRect(0, r * ch, S, ch * 0.32);

    for (let c = 0; c < cols; c++) {
      const lit = rand();
      const x = c * cw + 2;
      const y = r * ch + ch * 0.36;
      const w = cw - 4;
      const h = ch * 0.56;
      cCtx.fillStyle = lit > 0.62 ? '#7f93a8' : '#232e3b';
      cCtx.fillRect(x, y, w, h);

      if (lit > 0.66) {
        const warm = rand() > 0.35;
        eCtx.fillStyle = warm ? `rgb(255,${190 + Math.round(rand() * 45)},${120 + Math.round(rand() * 50)})` : '#b4d2f0';
        eCtx.fillRect(x, y, w, h);
      }
    }
  }

  const map = new THREE.CanvasTexture(colC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;

  const emissiveMap = new THREE.CanvasTexture(emC);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

/**
 * Shape-Grammar Procedural City Skyline along the far horizon behind the hills.
 * Recursively applies podium -> tower setback -> crown spire rules into 3 InstancedMeshes.
 */
function buildProceduralCity(): {
  group: THREE.Group;
  emissiveMat: THREE.MeshStandardMaterial;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'procedural-city-skyline';

  const { map, emissiveMap } = makeCityFacadeTexture();
  const towerMat = new THREE.MeshStandardMaterial({
    map,
    emissive: new THREE.Color(0xffd093),
    emissiveMap,
    emissiveIntensity: 0.4,
    roughness: 0.38,
    metalness: 0.52,
    envMapIntensity: 0.9,
  });
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0x2f3640,
    roughness: 0.42,
    metalness: 0.65,
    envMapIntensity: 0.85,
  });

  const rand = makeRand(2027);
  const podiumBoxes: THREE.Matrix4[] = [];
  const shaftBoxes: THREE.Matrix4[] = [];
  const spireBoxes: THREE.Matrix4[] = [];
  const shaftColors: THREE.Color[] = [];

  const dummy = new THREE.Object3D();
  const palette = [0x9fb0c2, 0xb8c4cf, 0x8998a6, 0xc3b8a8, 0x7c8b99];

  // Place 2 clustered architectural skyline districts on North-West and North-East horizon
  const districts = [
    { cx: -65, cz: -185, radius: 55, count: 30 },
    { cx: 92, cz: -190, radius: 48, count: 24 },
  ];

  for (const d of districts) {
    for (let i = 0; i < d.count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * d.radius;
      const bx = d.cx + Math.cos(ang) * dist;
      const bz = d.cz + Math.sin(ang) * dist;
      const groundY = Math.max(-0.2, worldGroundHeightAt(bx, bz) - 1.2);

      // Shape grammar rules:
      // Rule 1: Base Podium
      const baseW = 7.5 + rand() * 8.5;
      const baseD = 7.5 + rand() * 8.5;
      const podiumH = 6.0 + rand() * 8.0;
      dummy.position.set(bx, groundY + podiumH * 0.5, bz);
      dummy.rotation.set(0, (rand() - 0.5) * 0.14, 0);
      dummy.scale.set(baseW, podiumH, baseD);
      dummy.updateMatrix();
      podiumBoxes.push(dummy.matrix.clone());

      // Rule 2: Main Shaft (center-weighted height falloff)
      const centrality = 1.0 - THREE.MathUtils.clamp(dist / d.radius, 0, 1);
      const shaftH = 14.0 + centrality * 42.0 + rand() * 18.0;
      const shaftScale = 0.64 + rand() * 0.24;
      dummy.position.set(bx, groundY + podiumH + shaftH * 0.5, bz);
      dummy.scale.set(baseW * shaftScale, shaftH, baseD * shaftScale);
      dummy.updateMatrix();
      shaftBoxes.push(dummy.matrix.clone());
      shaftColors.push(new THREE.Color(palette[Math.floor(rand() * palette.length)]));

      // Rule 3: Optional Setback Crown / Mechanical Penthouse Spire
      if (rand() > 0.35) {
        const crownH = 3.5 + rand() * 9.0;
        const crownScale = shaftScale * (0.48 + rand() * 0.25);
        dummy.position.set(bx, groundY + podiumH + shaftH + crownH * 0.5, bz);
        dummy.scale.set(baseW * crownScale, crownH, baseD * crownScale);
        dummy.updateMatrix();
        spireBoxes.push(dummy.matrix.clone());
      }
    }
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const podiumInst = new THREE.InstancedMesh(boxGeo, crownMat, podiumBoxes.length);
  podiumBoxes.forEach((mtx, i) => podiumInst.setMatrixAt(i, mtx));
  podiumInst.instanceMatrix.needsUpdate = true;
  podiumInst.computeBoundingSphere();
  podiumInst.receiveShadow = false;
  podiumInst.castShadow = false;
  group.add(podiumInst);

  const shaftInst = new THREE.InstancedMesh(boxGeo, towerMat, shaftBoxes.length);
  shaftBoxes.forEach((mtx, i) => {
    shaftInst.setMatrixAt(i, mtx);
    shaftInst.setColorAt(i, shaftColors[i]);
  });
  shaftInst.instanceMatrix.needsUpdate = true;
  if (shaftInst.instanceColor) shaftInst.instanceColor.needsUpdate = true;
  shaftInst.computeBoundingSphere();
  shaftInst.receiveShadow = false;
  shaftInst.castShadow = false;
  group.add(shaftInst);

  const spireInst = new THREE.InstancedMesh(boxGeo, crownMat, spireBoxes.length);
  spireBoxes.forEach((mtx, i) => spireInst.setMatrixAt(i, mtx));
  spireInst.instanceMatrix.needsUpdate = true;
  spireInst.computeBoundingSphere();
  group.add(spireInst);

  return {
    group,
    emissiveMat: towerMat,
    dispose: () => {
      boxGeo.dispose();
      map.dispose();
      emissiveMap.dispose();
      towerMat.dispose();
      crownMat.dispose();
    },
  };
}

const OCEAN_VERT = `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWaveHeight;

  // Sum of directional Gerstner trochoidal waves (Ocean Wave Spectrum)
  vec3 gerstner(vec2 p, vec2 dir, float steepness, float wavelength, float speed, inout vec3 tangent, inout vec3 binormal) {
    float k = 6.2831853 / wavelength;
    float c = sqrt(9.8 / k) * speed;
    vec2 d = normalize(dir);
    float f = k * (dot(d, p) - c * uTime);
    float a = steepness / k;
    tangent += vec3(-d.x * d.x * (steepness * sin(f)), d.x * (steepness * cos(f)), -d.x * d.y * (steepness * sin(f)));
    binormal += vec3(-d.x * d.y * (steepness * sin(f)), d.y * (steepness * cos(f)), -d.y * d.y * (steepness * sin(f)));
    return vec3(d.x * (a * cos(f)), a * sin(f), d.y * (a * cos(f)));
  }

  void main() {
    vec3 p = position;
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    vec3 disp = vec3(0.0);
    disp += gerstner(p.xz, vec2(0.8, 0.55), 0.14, 24.0, 0.8, tangent, binormal);
    disp += gerstner(p.xz, vec2(-0.35, 0.92), 0.11, 14.0, 0.9, tangent, binormal);
    disp += gerstner(p.xz, vec2(0.45, -0.82), 0.08, 8.5, 1.05, tangent, binormal);
    p += disp;
    vWaveHeight = disp.y;
    vNormal = normalize(cross(binormal, tangent));
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWaveHeight;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 41.2);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    // Dual-phase flow-map micro-ripples
    vec2 flowUv = vWorldPos.xz * 0.18;
    float p0 = fract(uTime * 0.06);
    float p1 = fract(uTime * 0.06 + 0.5);
    float blend = abs(2.0 * p0 - 1.0);
    vec2 flowDir = vec2(0.65, 0.42);
    float nA = noise2(flowUv + flowDir * p0 * 4.0);
    float nB = noise2(flowUv + flowDir * p1 * 4.0 + vec2(3.1, -1.7));
    float ripple = mix(nA, nB, blend);

    vec3 N = normalize(vNormal + vec3((ripple - 0.5) * 0.14, 0.0, (ripple - 0.5) * 0.14));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 refl = reflect(-V, N);
    float skyT = clamp(refl.y, 0.0, 1.0);
    vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(skyT, 0.55));

    // Subsurface turquoise crest scatter
    float sss = clamp(vWaveHeight * 0.8 + 0.35, 0.0, 1.0) * pow(max(dot(-L, V), 0.0), 2.5);
    vec3 waterCol = mix(uDeepColor, uShallowColor, clamp(vWaveHeight * 0.65 + 0.25, 0.0, 1.0));
    waterCol += uShallowColor * sss * 0.45;
    vec3 col = mix(waterCol, skyRefl, clamp(fresnel * 0.88 + 0.08, 0.0, 0.96));

    // Crisp sun specular glitter path
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 180.0);
    col += uSunColor * spec * 1.9;

    // Whitecap foam near wave crests
    float foam = smoothstep(0.55, 0.92, vWaveHeight + (ripple - 0.5) * 0.28);
    col = mix(col, vec3(0.9, 0.95, 0.98), foam * 0.55);

    // Horizon aerial fog blend
    float dist = length(vWorldPos.xz - cameraPosition.xz);
    float fogF = clamp(1.0 - exp(-pow(dist * 0.0029, 2.0)), 0.0, 1.0);
    col = mix(col, uSkyHorizon, fogF);

    gl_FragColor = vec4(col, 0.96);
  }
`;

/** Instanced river boulders & natural rock outcrops grounded flush on the terrain */
function buildWorldDressing(m: ArchitecturalMaterials): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'world-dressing-rocks';

  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  // Subtle organic rock facet displacement
  const pos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const k = 0.82 + hash2(Math.round(vx * 10), Math.round(vz * 10)) * 0.34;
    pos.setXYZ(i, vx * k, vy * (0.62 + k * 0.25), vz * k);
  }
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    map: m.basaltPlinth.map,
    normalMap: m.basaltPlinth.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.42,
  });

  const rand = makeRand(4044);
  const count = 64;
  const inst = new THREE.InstancedMesh(rockGeo, rockMat, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let placed = 0;
  for (let i = 0; i < count * 3 && placed < count; i++) {
    // Ring around perimeter garden edges & rolling hills (staying clear of house & street)
    const ang = rand() * Math.PI * 2;
    const rad = i < count ? 15.5 + rand() * 8.5 : 44 + rand() * 58;
    const rx = Math.cos(ang) * rad;
    const rz = Math.sin(ang) * rad;
    // Keep front street, driveway & neighbor pads clear
    if (rz > -28 && rz < -14 && Math.abs(rx) < 42) continue;
    if (Math.abs(rx) < 14 && Math.abs(rz) < 15) continue;
    if (rx > 8 && rx < 15 && rz > -16 && rz < -6) continue;

    const gy = worldGroundHeightAt(rx, rz);
    if (gy < -0.6) continue;

    const isGardenStone = rad < 28;
    const sx = isGardenStone ? 0.24 + rand() * 0.36 : 1.1 + rand() * 2.4;
    const sy = sx * (0.45 + rand() * 0.32);
    const sz = sx * (0.78 + rand() * 0.42);
    dummy.position.set(rx, gy + sy * 0.3, rz);
    dummy.rotation.set(rand() * 0.25, rand() * Math.PI * 2, rand() * 0.25);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    inst.setMatrixAt(placed, dummy.matrix);

    const tone = 0.56 + rand() * 0.26;
    color.setRGB(tone * 1.02, tone * 1.0, tone * 0.94);
    inst.setColorAt(placed, color);
    placed++;
  }
  inst.count = placed;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  inst.castShadow = false;
  inst.receiveShadow = true;
  group.add(inst);

  return {
    group,
    dispose: () => {
      rockGeo.dispose();
      rockMat.dispose();
    },
  };
}

export interface WorldEngineAssembly {
  group: THREE.Group;
  oceanMat: THREE.ShaderMaterial;
  cityEmissiveMat: THREE.MeshStandardMaterial;
  update: (params: {
    timeSec: number;
    sunDir: THREE.Vector3;
    sunColor: THREE.Color;
    skyHorizon: THREE.Color;
    skyZenith: THREE.Color;
    isNight: boolean;
    interiorLights: boolean;
    interiorDimmer: number;
  }) => void;
  dispose: () => void;
}

export function buildWorldEngine(
  m: ArchitecturalMaterials,
  isLowTier: boolean
): WorldEngineAssembly {
  const group = new THREE.Group();
  group.name = 'world-engine-root';

  // 1. Ridged Multifractal Terrain Ring
  const terrain = buildRidgedTerrain(isLowTier ? 64 : 108);
  group.add(terrain);

  // 2. Shape-Grammar Procedural Horizon City
  const city = buildProceduralCity();
  group.add(city.group);

  // 3. Coastal Horizon Ocean Wave Spectrum (Gerstner + Dual Flow Map)
  const oceanGeo = new THREE.PlaneGeometry(340, 220, isLowTier ? 28 : 56, isLowTier ? 20 : 40);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.6).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d4) },
      uSkyHorizon: { value: new THREE.Color(0xd5e4f0) },
      uSkyZenith: { value: new THREE.Color(0x3a6fa8) },
      uDeepColor: { value: new THREE.Color(0x0c344d) },
      uShallowColor: { value: new THREE.Color(0x1b6d7c) },
    },
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    transparent: true,
    depthWrite: true,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.name = 'ocean-wave-spectrum';
  ocean.position.set(108, -1.6, 175);
  group.add(ocean);

  // 4. Instanced World Dressing Rocks
  const dressing = buildWorldDressing(m);
  group.add(dressing.group);

  const update: WorldEngineAssembly['update'] = (p) => {
    oceanMat.uniforms.uTime.value = p.timeSec;
    oceanMat.uniforms.uSunDir.value.copy(p.sunDir);
    oceanMat.uniforms.uSunColor.value.copy(p.sunColor);
    oceanMat.uniforms.uSkyHorizon.value.copy(p.skyHorizon);
    oceanMat.uniforms.uSkyZenith.value.copy(p.skyZenith);

    const glow = p.interiorLights ? p.interiorDimmer : 0;
    city.emissiveMat.emissiveIntensity = p.isNight ? 0.85 + glow * 0.75 : glow * 0.45;
  };

  const dispose = () => {
    terrain.geometry.dispose();
    (terrain.material as THREE.Material).dispose();
    city.dispose();
    oceanGeo.dispose();
    oceanMat.dispose();
    dressing.dispose();
  };

  return {
    group,
    oceanMat,
    cityEmissiveMat: city.emissiveMat,
    update,
    dispose,
  };
}
