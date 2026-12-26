import * as THREE from 'three';
import type { ArchitecturalMaterials } from './materials';
import type { TreeSpecies } from './sceneManifest';

function makeRand(seed: number): () => number {
  let s = (Math.floor(seed * 9301 + 49297) >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds an arched multi-segment botanical leaf-spray card geometry so light catches
 * foliage organically from every viewing angle rather than showing flat billboard quads.
 */
function buildCurvedLeafCardGeo(w: number, h: number, bend: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(w, h, 2, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (w * 0.5 || 1);
    const ny = y / (h * 0.5 || 1);
    // Gentle cupped arch across width + natural gravity droop near upper tip
    const z = -bend * (nx * nx * 0.55 + Math.max(0, ny) * Math.max(0, ny) * 0.65);
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a tapered woody limb segment spanning cleanly from point A to point B.
 */
function addBranchSegment(
  parent: THREE.Object3D,
  mat: THREE.Material,
  a: THREE.Vector3,
  b: THREE.Vector3,
  rBottom: number,
  rTop: number,
  radialSegments = 7
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.01, dir.length());
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBottom, len, radialSegments, 1),
    mat
  );
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const alphaDepthMatCache = new Map<string, THREE.MeshDepthMaterial>();

function makeAlphaDepthMaterial(map: THREE.Texture | null, alphaTest: number): THREE.MeshDepthMaterial {
  const key = `${map?.uuid ?? 'none'}:${alphaTest.toFixed(2)}`;
  const existing = alphaDepthMatCache.get(key);
  if (existing) return existing;
  const mat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: map || undefined,
    alphaTest,
  });
  alphaDepthMatCache.set(key, mat);
  return mat;
}

let globalLeafDensityScale = 1.0;
let globalCastTreeShadows = true;

export function setGlobalVegetationQuality(opts: {
  leafDensityScale?: number;
  castTreeShadows?: boolean;
}): void {
  if (typeof opts.leafDensityScale === 'number') {
    globalLeafDensityScale = THREE.MathUtils.clamp(opts.leafDensityScale, 0.35, 1.0);
  }
  if (typeof opts.castTreeShadows === 'boolean') {
    globalCastTreeShadows = opts.castTreeShadows;
  }
}
const SPECIES_TINTS: Record<Exclude<TreeSpecies, 'palm'>, { base: number[]; tip: number[] }> = {
  oak: { base: [0.66, 0.72, 0.56], tip: [0.98, 1.05, 0.78] },
  maple: { base: [0.76, 0.62, 0.44], tip: [1.14, 0.88, 0.56] },
  olive: { base: [0.72, 0.78, 0.68], tip: [0.96, 1.04, 0.92] },
  cypress: { base: [0.58, 0.66, 0.54], tip: [0.84, 0.92, 0.72] },
};

/**
 * Generates an architectural-grade multi-species tree with flared roots, recursive
 * organic trunk/bough/branch/twig skeleton, and an InstancedMesh canopy of curved
 * alpha-cutout botanical leaf-spray cards casting dappled leaf shadows.
 * Zero spheres, zero icosahedrons, zero cones.
 */
export function createRealisticTree(
  m: ArchitecturalMaterials,
  opts: {
    height?: number;
    species?: TreeSpecies;
    seed?: number;
    leafDensity?: number;
    castLeafShadows?: boolean;
  } = {}
): THREE.Group {
  const height = opts.height ?? 5.6;
  const seed = opts.seed ?? 1;
  const rawSpecies = opts.species ?? (['oak', 'maple', 'olive'] as const)[Math.abs(Math.floor(seed)) % 3];
  const rand = makeRand(seed * 17 + 3);
  const g = new THREE.Group();
  g.name = `tree-${rawSpecies}-${seed}`;
  g.userData.isVegetation = true;
  const s = height / 5.6;
  const castLeafShadows = opts.castLeafShadows ?? globalCastTreeShadows;
  const densityScale = (opts.leafDensity ?? 1.0) * globalLeafDensityScale;

  if (rawSpecies === 'cypress') {
    // Slender vertical woody stem + densely layered upward-swept instanced conifer leaf sprays
    const stemTop = new THREE.Vector3((rand() - 0.5) * 0.14 * s, height * 0.96, (rand() - 0.5) * 0.14 * s);
    const stemMid = new THREE.Vector3((rand() - 0.5) * 0.1 * s, height * 0.48, (rand() - 0.5) * 0.1 * s);
    addBranchSegment(g, m.trunk, new THREE.Vector3(0, 0, 0), stemMid, 0.13 * s, 0.08 * s, 8);
    addBranchSegment(g, m.trunk, stemMid, stemTop, 0.08 * s, 0.018 * s, 6);

    const cardCount = Math.max(42, Math.round(densityScale * 145));
    const cardGeo = buildCurvedLeafCardGeo(0.58 * s, 0.92 * s, 0.12 * s);
    const inst = new THREE.InstancedMesh(cardGeo, m.leafCypressMat, cardCount);
    inst.castShadow = castLeafShadows;
    inst.receiveShadow = true;
    inst.userData.isLeafCards = true;
    inst.customDepthMaterial = makeAlphaDepthMaterial(m.leafCypressMat.map, 0.42);

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const tints = SPECIES_TINTS.cypress;

    for (let i = 0; i < cardCount; i++) {
      const t = 0.14 + Math.pow(rand(), 0.92) * 0.84; // height fraction along stem
      // Classic tall flame-shaped Italian cypress silhouette profile
      const profile = Math.sin(Math.pow((t - 0.1) / 0.9, 0.72) * Math.PI);
      const maxR = (0.14 + profile * 0.62) * s;
      const rad = maxR * (0.28 + rand() * 0.78);
      const ang = i * 2.39996 + (rand() - 0.5) * 0.55; // golden-angle phyllotaxis

      dummy.position.set(
        Math.cos(ang) * rad,
        t * height,
        Math.sin(ang) * rad
      );
      dummy.rotation.set(
        -0.36 + (rand() - 0.5) * 0.35, // tilted gently upward like evergreen plumes
        -ang + Math.PI / 2 + (rand() - 0.5) * 0.65,
        (rand() - 0.5) * 0.45
      );
      const cs = (0.62 + (1 - t * 0.38) * 0.52) * (0.85 + rand() * 0.32);
      dummy.scale.set(cs, cs * 1.15, cs);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      const sunMix = Math.min(1, Math.max(0, t * 0.75 + (rad / (maxR || 1)) * 0.25));
      color.setRGB(
        tints.base[0] + (tints.tip[0] - tints.base[0]) * sunMix,
        tints.base[1] + (tints.tip[1] - tints.base[1]) * sunMix,
        tints.base[2] + (tints.tip[2] - tints.base[2]) * sunMix
      );
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    g.add(inst);
    return g;
  }

  // Feather palm fallback branch
  if (rawSpecies === 'palm') {
    const segs = 5;
    let prev = new THREE.Vector3(0, 0, 0);
    const leanX = (rand() - 0.5) * 0.85 * s;
    const leanZ = (rand() - 0.5) * 0.85 * s;
    for (let i = 1; i <= segs; i++) {
      const f = i / segs;
      const next = new THREE.Vector3(leanX * f * f, height * 0.82 * f, leanZ * f * f);
      addBranchSegment(g, m.trunk, prev, next, (0.21 - f * 0.08) * s, (0.19 - f * 0.08) * s, 8);
      prev = next;
    }
    const frondCount = 13;
    const cardGeo = buildCurvedLeafCardGeo(0.75 * s, 2.35 * s, 0.52 * s);
    cardGeo.translate(0, 1.15 * s, 0);
    const inst = new THREE.InstancedMesh(cardGeo, m.leafOliveMat, frondCount);
    inst.castShadow = castLeafShadows;
    inst.receiveShadow = true;
    inst.userData.isLeafCards = true;
    inst.customDepthMaterial = makeAlphaDepthMaterial(m.leafOliveMat.map, 0.42);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < frondCount; i++) {
      const ang = (i * Math.PI * 2) / frondCount + (rand() - 0.5) * 0.25;
      dummy.position.copy(prev);
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(0.65 + (i % 3) * 0.22, ang, 0);
      const sc = 0.88 + rand() * 0.26;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
    return g;
  }

  // Broadleaf deciduous & Mediterranean olive trees: root flare -> curved trunk -> primary boughs -> secondary twigs
  const speciesKey: 'oak' | 'maple' | 'olive' = rawSpecies;
  const leafMat = speciesKey === 'olive' ? m.leafOliveMat : m.leafBroadMat;
  const tints = SPECIES_TINTS[speciesKey];

  // Subtle flared surface root buttresses grounding the tree into the lawn
  for (let r = 0; r < 4; r++) {
    const ra = (r * Math.PI * 2) / 4 + rand() * 0.5;
    addBranchSegment(
      g,
      m.trunk,
      new THREE.Vector3(Math.cos(ra) * 0.36 * s, -0.02, Math.sin(ra) * 0.36 * s),
      new THREE.Vector3(Math.cos(ra) * 0.08 * s, 0.38 * s, Math.sin(ra) * 0.08 * s),
      0.095 * s,
      0.055 * s,
      6
    );
  }

  const trunkH = height * (speciesKey === 'olive' ? 0.34 : 0.42);
  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3((rand() - 0.5) * 0.22 * s, trunkH * 0.52, (rand() - 0.5) * 0.22 * s);
  const p2 = new THREE.Vector3(
    p1.x + (rand() - 0.5) * 0.26 * s,
    trunkH,
    p1.z + (rand() - 0.5) * 0.26 * s
  );
  addBranchSegment(g, m.trunk, p0, p1, 0.22 * s, 0.16 * s, 9);
  addBranchSegment(g, m.trunk, p1, p2, 0.16 * s, 0.115 * s, 8);

  // Collect foliage anchor centers at real branch & twig tips
  const anchors: Array<{ pos: THREE.Vector3; radius: number; heightFrac: number }> = [];
  const primaryCount = speciesKey === 'olive' ? 6 : 5;

  for (let b = 0; b < primaryCount; b++) {
    const ang = (b * Math.PI * 2) / primaryCount + (rand() - 0.5) * 0.42;
    const elev = speciesKey === 'olive' ? 0.52 + rand() * 0.38 : 0.65 + rand() * 0.42;
    const bLen = height * (0.28 + rand() * 0.12);
    const start = p2.clone().add(new THREE.Vector3(0, -rand() * 0.22 * s, 0));
    const end = start.clone().add(
      new THREE.Vector3(
        Math.cos(ang) * Math.cos(elev) * bLen,
        Math.sin(elev) * bLen,
        Math.sin(ang) * Math.cos(elev) * bLen
      )
    );
    addBranchSegment(g, m.trunk, start, end, 0.088 * s, 0.044 * s, 7);
    anchors.push({ pos: end.clone(), radius: 1.05 * s, heightFrac: Math.min(1, end.y / height) });

    // 2-3 organic secondary branches fanning out from each primary limb
    const subCount = 2 + (b % 2);
    for (let sb = 0; sb < subCount; sb++) {
      const subAng = ang + (sb - (subCount - 1) * 0.5) * 0.85 + (rand() - 0.5) * 0.35;
      const subElev = elev * (0.55 + rand() * 0.65);
      const subLen = bLen * (0.52 + rand() * 0.25);
      const subOrigin = start.clone().lerp(end, 0.68 + rand() * 0.28);
      const subEnd = subOrigin.clone().add(
        new THREE.Vector3(
          Math.cos(subAng) * Math.cos(subElev) * subLen,
          Math.sin(subElev) * subLen,
          Math.sin(subAng) * Math.cos(subElev) * subLen
        )
      );
      addBranchSegment(g, m.trunk, subOrigin, subEnd, 0.04 * s, 0.016 * s, 5);
      anchors.push({
        pos: subEnd.clone(),
        radius: 0.92 * s,
        heightFrac: Math.min(1, subEnd.y / height),
      });
    }
  }

  // Central leader crown branch so canopy feels full & asymmetrical rather than hollowed out
  const leaderEnd = p2.clone().add(new THREE.Vector3((rand() - 0.5) * 0.45 * s, height * 0.38, (rand() - 0.5) * 0.45 * s));
  addBranchSegment(g, m.trunk, p2, leaderEnd, 0.075 * s, 0.025 * s, 6);
  anchors.push({ pos: leaderEnd, radius: 1.18 * s, heightFrac: 0.96 });

  // Build InstancedMesh of curved alpha-cutout leaf-spray cards clustered organically around branch tips
  const totalCards = Math.max(48, Math.round((speciesKey === 'olive' ? 140 : 165) * densityScale));
  const cardGeo = buildCurvedLeafCardGeo(1.08 * s, 1.08 * s, 0.2 * s);
  const inst = new THREE.InstancedMesh(cardGeo, leafMat, totalCards);
  inst.castShadow = castLeafShadows;
  inst.receiveShadow = true;
  inst.userData.isLeafCards = true;
  inst.customDepthMaterial = makeAlphaDepthMaterial(leafMat.map, 0.42);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < totalCards; i++) {
    const anchor = anchors[i % anchors.length];
    const phi = Math.acos(1 - 2 * rand());
    const theta = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.58) * anchor.radius;
    const ox = Math.sin(phi) * Math.cos(theta) * rad * 1.15;
    const oy = Math.cos(phi) * rad * 0.68;
    const oz = Math.sin(phi) * Math.sin(theta) * rad * 1.15;

    dummy.position.set(anchor.pos.x + ox, anchor.pos.y + oy, anchor.pos.z + oz);
    // Outward-tilted randomized angles so cards read lush and volumetric from every orbit angle
    dummy.rotation.set(
      (rand() - 0.5) * 2.1,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 1.8
    );
    const sc = (0.76 + rand() * 0.54) * (speciesKey === 'olive' ? 0.94 : 1.05);
    dummy.scale.set(sc, sc * (0.9 + rand() * 0.2), sc);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);

    // Sunlit outer/upper tips warm up while inner lower crown cools into ambient shadow
    const sunMix = Math.min(1, Math.max(0, anchor.heightFrac * 0.55 + (oy / (anchor.radius || 1)) * 0.28 + 0.25 + (rand() - 0.5) * 0.22));
    color.setRGB(
      tints.base[0] + (tints.tip[0] - tints.base[0]) * sunMix,
      tints.base[1] + (tints.tip[1] - tints.base[1]) * sunMix,
      tints.base[2] + (tints.tip[2] - tints.base[2]) * sunMix
    );
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  g.add(inst);

  return g;
}

/**
 * Generates an organic multi-stem flowering shrub or ornamental boxwood bush
 * composed solely of crossed curved alpha-cutout leaf sprays & optional perennial blooms.
 */
export function createRealisticShrub(
  m: ArchitecturalMaterials,
  opts: { radius?: number; seed?: number; hasFlowers?: boolean; castLeafShadows?: boolean } = {}
): THREE.Group {
  const rad = opts.radius ?? 0.45;
  const seed = opts.seed ?? 1;
  const rand = makeRand(seed * 31 + 7);
  const g = new THREE.Group();
  g.userData.isVegetation = true;

  const cards = Math.max(6, Math.round(12 * globalLeafDensityScale));
  const geo = buildCurvedLeafCardGeo(rad * 1.35, rad * 1.25, rad * 0.24);
  const mat = seed % 3 === 0 ? m.leafOliveMat : m.leafBroadMat;
  const inst = new THREE.InstancedMesh(geo, mat, cards);
  inst.castShadow = opts.castLeafShadows ?? false;
  inst.receiveShadow = true;
  inst.userData.isLeafCards = true;
  inst.customDepthMaterial = makeAlphaDepthMaterial(mat.map, 0.42);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < cards; i++) {
    const a = (i * Math.PI * 2) / cards + (rand() - 0.5) * 0.4;
    const d = rad * (0.14 + rand() * 0.34);
    dummy.position.set(Math.cos(a) * d, rad * (0.42 + rand() * 0.38), Math.sin(a) * d);
    dummy.rotation.set(
      (rand() - 0.5) * 1.25,
      a + (rand() - 0.5) * 0.9,
      (rand() - 0.5) * 0.8
    );
    const sc = 0.72 + rand() * 0.45;
    dummy.scale.set(sc, sc * 0.92, sc);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    const lum = 0.72 + (i / cards) * 0.32;
    color.setRGB(lum * 0.94, lum * 1.0, lum * 0.85);
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  g.add(inst);

  if (opts.hasFlowers) {
    const fMat = seed % 2 === 0 ? m.flowerCoralMat : m.flowerIvoryMat;
    const fGeo = buildCurvedLeafCardGeo(rad * 1.05, rad * 0.92, rad * 0.14);
    const fCount = 3;
    const fInst = new THREE.InstancedMesh(fGeo, fMat, fCount);
    fInst.castShadow = false;
    fInst.receiveShadow = true;
    for (let f = 0; f < fCount; f++) {
      const fa = (f * Math.PI * 2) / fCount + seed * 0.7;
      dummy.position.set(Math.cos(fa) * rad * 0.36, rad * (0.58 + rand() * 0.18), Math.sin(fa) * rad * 0.36);
      dummy.rotation.set((rand() - 0.5) * 0.35, fa, (rand() - 0.5) * 0.2);
      const fs = 0.8 + rand() * 0.3;
      dummy.scale.set(fs, fs, fs);
      dummy.updateMatrix();
      fInst.setMatrixAt(f, dummy.matrix);
    }
    fInst.instanceMatrix.needsUpdate = true;
    g.add(fInst);
  }

  return g;
}

/**
 * Generates an architectural indoor fiddle-leaf / olive planter canopy with real woody stems
 * and arching broad leaf-spray cards (replaces dodecahedron indoor foliage).
 */
export function createRealisticPlanterPlant(
  m: ArchitecturalMaterials,
  scale = 1
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Vector3(0, 0.44 * scale, 0);
  const stems: Array<[number, number, number]> = [
    [0, 1.08, 0],
    [0.14, 0.92, 0.1],
    [-0.14, 0.95, -0.08],
    [0.05, 0.88, -0.15],
  ];

  const cardGeo = buildCurvedLeafCardGeo(0.42 * scale, 0.48 * scale, 0.12 * scale);
  const cardsPerStem = 5;
  const inst = new THREE.InstancedMesh(cardGeo, m.leafBroadMat, stems.length * cardsPerStem);
  inst.castShadow = false;
  inst.receiveShadow = true;
  inst.customDepthMaterial = makeAlphaDepthMaterial(m.leafBroadMat.map, 0.42);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;

  for (let sIdx = 0; sIdx < stems.length; sIdx++) {
    const [sx, sy, sz] = stems[sIdx];
    const tip = new THREE.Vector3(sx * scale, sy * scale, sz * scale);
    addBranchSegment(g, m.trunk, base, tip, 0.018 * scale, 0.008 * scale, 6);

    for (let c = 0; c < cardsPerStem; c++) {
      const a = (c * Math.PI * 2) / cardsPerStem + sIdx * 0.8;
      dummy.position.set(
        tip.x + Math.cos(a) * 0.08 * scale,
        tip.y - 0.05 * scale + (c % 2) * 0.08 * scale,
        tip.z + Math.sin(a) * 0.08 * scale
      );
      dummy.rotation.set(0.45 + (c % 3) * 0.25, a, (c % 2 === 0 ? 1 : -1) * 0.22);
      const sc = 0.78 + (c % 3) * 0.16;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      const lum = 0.78 + (c / cardsPerStem) * 0.26;
      color.setRGB(lum * 0.94, lum * 1.0, lum * 0.88);
      inst.setColorAt(idx, color);
      idx++;
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  g.add(inst);
  return g;
}

/**
 * Single-draw-call InstancedMesh of natural tapered grass blade tufts framing
 * terrace edges, stepping stone walkways, pool coping, and planter beds so
 * flat ground planes never terminate harshly against hardscape masonry.
 */
export function createGrassTuftField(
  strips: Array<{ x1: number; z1: number; x2: number; z2: number; count: number; spread?: number }>,
  seed = 707
): THREE.InstancedMesh {
  const rand = makeRand(seed);
  // Curved tapered grass blade geometry (3 height segments, naturally leaning)
  const bladeGeo = new THREE.PlaneGeometry(0.036, 0.22, 1, 3);
  const pos = bladeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) + 0.11; // base rests at y = 0
    const t = THREE.MathUtils.clamp(y / 0.22, 0, 1);
    // Taper to pointed blade tip + gentle natural arch
    pos.setX(i, x * (1 - t * 0.88));
    pos.setY(i, y);
    pos.setZ(i, t * t * 0.055);
  }
  bladeGeo.computeVertexNormals();

  const totalBlades = strips.reduce((sum, s) => sum + s.count, 0);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.42,
  });

  const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, totalBlades);
  inst.name = 'grass-blade-tufts';
  inst.castShadow = false;
  inst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;

  for (const s of strips) {
    const spread = s.spread ?? 0.55;
    const dx = s.x2 - s.x1;
    const dz = s.z2 - s.z1;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    const nx = -dz / len;
    const nz = dx / len;

    for (let i = 0; i < s.count; i++) {
      const t = rand();
      const perp = (rand() - 0.5) * spread;
      dummy.position.set(s.x1 + dx * t + nx * perp, -0.01, s.z1 + dz * t + nz * perp);
      dummy.rotation.set(
        (rand() - 0.5) * 0.32,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.28
      );
      const sc = 0.65 + rand() * 0.95;
      dummy.scale.set(0.85 + rand() * 0.45, sc, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);

      // Rich natural green-to-warm-rye variation across blades
      const warm = rand();
      color.setRGB(
        0.24 + warm * 0.16,
        0.38 + warm * 0.18,
        0.16 + warm * 0.08
      );
      inst.setColorAt(idx, color);
      idx++;
    }
  }

  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  return inst;
}

