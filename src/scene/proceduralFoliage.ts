import * as THREE from 'three';
import type { ArchitecturalMaterials } from './materials';

function makeRand(seed: number): () => number {
  let s = (Math.floor(seed * 9301 + 49297) >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Creates a soft radial glowing blossom petal texture for sakura/magnolia canopies */
function makeBlossomSpriteTexture(innerHex: string, edgeHex: string): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  // Cluster of 5 overlapping soft petals per card for lush architectural silhouette
  const centers: Array<[number, number, number]> = [
    [64, 58, 22],
    [40, 68, 19],
    [88, 66, 20],
    [52, 42, 18],
    [78, 44, 18],
  ];
  for (const [cx, cy, r] of centers) {
    for (let p = 0; p < 5; p++) {
      const a = (p * Math.PI * 2) / 5 + cx * 0.05;
      const px = cx + Math.cos(a) * r * 0.56;
      const py = cy + Math.sin(a) * r * 0.56;
      const g = ctx.createRadialGradient(px, py, 1, px, py, r * 0.65);
      g.addColorStop(0, innerHex);
      g.addColorStop(0.7, edgeHex);
      g.addColorStop(1, 'rgba(255,220,230,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#f2c166';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an organic blossoming tree using the true Space Colonization algorithm:
 * attraction points fill an asymmetric crown volume; woody branch nodes iteratively
 * grow toward nearby attractors, prune reached points, and crown terminal tips with
 * instanced sakura/magnolia blossom cards.
 */
export function createSpaceColonizationBlossomTree(
  m: ArchitecturalMaterials,
  opts: { height?: number; seed?: number; blossomTint?: 'sakura' | 'ivory' } = {}
): { group: THREE.Group; crownPositions: THREE.Vector3[]; dispose: () => void } {
  const height = opts.height ?? 5.4;
  const seed = opts.seed ?? 77;
  const rand = makeRand(seed * 29 + 11);
  const group = new THREE.Group();
  group.name = `space-colonization-blossom-${seed}`;
  group.userData.isVegetation = true;

  // 1. Seed crown attraction points inside a sculpted asymmetric cloud
  const attractors: THREE.Vector3[] = [];
  const crownCenter = new THREE.Vector3(0, height * 0.68, 0);
  const crownRx = height * 0.44;
  const crownRy = height * 0.28;
  const crownRz = height * 0.42;
  for (let i = 0; i < 110; i++) {
    const phi = Math.acos(1 - 2 * rand());
    const theta = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.55);
    attractors.push(
      new THREE.Vector3(
        crownCenter.x + Math.sin(phi) * Math.cos(theta) * rad * crownRx,
        crownCenter.y + Math.cos(phi) * rad * crownRy,
        crownCenter.z + Math.sin(phi) * Math.sin(theta) * rad * crownRz
      )
    );
  }

  // 2. Grow trunk nodes upward until crown attractors fall within influence radius
  interface BranchNode {
    pos: THREE.Vector3;
    parent: number;
    children: number[];
    thickness: number;
  }
  const nodes: BranchNode[] = [
    { pos: new THREE.Vector3(0, 0, 0), parent: -1, children: [], thickness: 0.22 },
  ];
  const stepLen = height * 0.068;
  const influenceDist = height * 0.48;
  const killDist = height * 0.14;

  // Initial graceful curved trunk
  let trunkIdx = 0;
  for (let k = 0; k < 5; k++) {
    const prev = nodes[trunkIdx];
    const nextPos = prev.pos.clone().add(
      new THREE.Vector3((rand() - 0.5) * 0.16, stepLen * 1.15, (rand() - 0.5) * 0.16)
    );
    const nextIdx = nodes.length;
    nodes.push({ pos: nextPos, parent: trunkIdx, children: [], thickness: 0.16 });
    prev.children.push(nextIdx);
    trunkIdx = nextIdx;
  }

  // 3. Space Colonization iteration
  const avgDirs = new Map<number, { dir: THREE.Vector3; count: number }>();
  for (let iter = 0; iter < 42 && attractors.length > 0; iter++) {
    avgDirs.clear();
    const remaining: THREE.Vector3[] = [];

    for (const a of attractors) {
      let bestNode = -1;
      let bestDist = influenceDist;
      for (let i = 0; i < nodes.length; i++) {
        const d = a.distanceTo(nodes[i].pos);
        if (d < bestDist) {
          bestDist = d;
          bestNode = i;
        }
      }
      if (bestDist < killDist) continue; // reached & consumed
      remaining.push(a);
      if (bestNode !== -1) {
        const dir = a.clone().sub(nodes[bestNode].pos).normalize();
        const entry = avgDirs.get(bestNode);
        if (entry) {
          entry.dir.add(dir);
          entry.count++;
        } else {
          avgDirs.set(bestNode, { dir, count: 1 });
        }
      }
    }
    attractors.length = 0;
    attractors.push(...remaining);

    if (avgDirs.size === 0) break;
    for (const [nodeIdx, { dir }] of avgDirs.entries()) {
      const parent = nodes[nodeIdx];
      dir.normalize();
      // Subtle upward phototropism bias
      dir.y += 0.18;
      dir.normalize();
      const childPos = parent.pos.clone().addScaledVector(dir, stepLen);
      const childIdx = nodes.length;
      nodes.push({ pos: childPos, parent: nodeIdx, children: [], thickness: 0.025 });
      parent.children.push(childIdx);
    }
  }

  // 4. Pipe-model recursive branch thickness propagation
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (nodes[i].children.length === 0) {
      nodes[i].thickness = 0.024;
    } else {
      let areaSum = 0;
      for (const cIdx of nodes[i].children) {
        areaSum += nodes[cIdx].thickness * nodes[cIdx].thickness;
      }
      nodes[i].thickness = Math.min(0.24, Math.sqrt(areaSum) * 0.96);
    }
  }

  // 5. Render all colonized branch segments in a SINGLE InstancedMesh draw call
  const branchGeo = new THREE.CylinderGeometry(0.68, 1.0, 1.0, 7, 1);
  const segCount = Math.max(1, nodes.length - 1);
  const branchInst = new THREE.InstancedMesh(branchGeo, m.trunk, segCount);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  let segIdx = 0;
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    const p = nodes[n.parent];
    dir.subVectors(n.pos, p.pos);
    const len = Math.max(0.05, dir.length());
    dummy.position.copy(p.pos).add(n.pos).multiplyScalar(0.5);
    dummy.quaternion.setFromUnitVectors(up, dir.normalize());
    dummy.scale.set(p.thickness, len * 1.08, p.thickness);
    dummy.updateMatrix();
    branchInst.setMatrixAt(segIdx++, dummy.matrix);
  }
  branchInst.count = segIdx;
  branchInst.instanceMatrix.needsUpdate = true;
  branchInst.computeBoundingSphere();
  branchInst.castShadow = true;
  branchInst.receiveShadow = true;
  group.add(branchInst);

  // 6. Dress terminal & upper colonized tips with translucent sakura/magnolia blossoms
  const tips = nodes.filter((n) => n.children.length === 0 || n.pos.y > height * 0.56);
  const blossomTex =
    opts.blossomTint === 'ivory'
      ? makeBlossomSpriteTexture('#fff9f0', '#f3e2d3')
      : makeBlossomSpriteTexture('#fff0f5', '#f5adc4');

  const blossomMat = new THREE.MeshStandardMaterial({
    map: blossomTex,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    color: 0xffffff,
    emissive: new THREE.Color(opts.blossomTint === 'ivory' ? 0xffeede : 0xffb8cf),
    emissiveIntensity: 0.14, // subtle translucent backlit glow
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });

  const blossomGeo = new THREE.PlaneGeometry(0.68, 0.68);
  const cardsPerTip = 4;
  const blossomCount = tips.length * cardsPerTip;
  const blossomInst = new THREE.InstancedMesh(blossomGeo, blossomMat, blossomCount);
  const color = new THREE.Color();
  const crownPositions: THREE.Vector3[] = [];
  let bIdx = 0;

  for (const tip of tips) {
    crownPositions.push(tip.pos.clone());
    for (let c = 0; c < cardsPerTip; c++) {
      dummy.position.set(
        tip.pos.x + (rand() - 0.5) * 0.42,
        tip.pos.y + (rand() - 0.4) * 0.34,
        tip.pos.z + (rand() - 0.5) * 0.42
      );
      dummy.rotation.set(
        (rand() - 0.5) * 1.9,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 1.6
      );
      const sc = 0.75 + rand() * 0.68;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      blossomInst.setMatrixAt(bIdx, dummy.matrix);
      const sunTint = 0.86 + rand() * 0.22;
      color.setRGB(sunTint, sunTint * 0.96, sunTint * 0.98);
      blossomInst.setColorAt(bIdx, color);
      bIdx++;
    }
  }
  blossomInst.instanceMatrix.needsUpdate = true;
  if (blossomInst.instanceColor) blossomInst.instanceColor.needsUpdate = true;
  blossomInst.computeBoundingSphere();
  blossomInst.castShadow = false;
  blossomInst.receiveShadow = true;
  group.add(blossomInst);

  return {
    group,
    crownPositions,
    dispose: () => {
      branchGeo.dispose();
      blossomGeo.dispose();
      blossomTex.dispose();
      blossomMat.dispose();
    },
  };
}

/**
 * Translucent architectural stone & rice-paper garden lanterns with warm subsurface glow.
 * Placed along the pool coping, terrace steps, and north entry stepping path.
 */
export function buildTranslucentLanterns(m: ArchitecturalMaterials): {
  group: THREE.Group;
  setGlow: (enabled: boolean, dimmer: number) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'translucent-garden-lanterns';

  const paperMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff5e0,
    emissive: new THREE.Color(0xffb454),
    emissiveIntensity: 1.4,
    roughness: 0.72,
    metalness: 0.0,
    transparent: true,
    opacity: 0.94,
    envMapIntensity: 0.4,
  });

  const spots: Array<[number, number, number]> = [
    [-6.1, 0.16, 12.6],
    [5.2, 0.16, 12.6],
    [-1.1, 0.04, -5.8],
    [2.1, 0.04, -5.8],
    [-1.1, 0.04, -9.2],
    [2.1, 0.04, -9.2],
    [9.1, 0.17, 8.2],
    [9.1, 0.17, 12.4],
  ];

  const baseGeo = new THREE.BoxGeometry(0.32, 0.08, 0.32);
  const coreGeo = new THREE.BoxGeometry(0.2, 0.36, 0.2);
  const capGeo = new THREE.CylinderGeometry(0.05, 0.26, 0.1, 4);
  capGeo.rotateY(Math.PI / 4);

  for (const [lx, ly, lz] of spots) {
    const lg = new THREE.Group();
    const base = new THREE.Mesh(baseGeo, m.basaltPlinth);
    base.position.y = 0.04;
    lg.add(base);

    const core = new THREE.Mesh(coreGeo, paperMat);
    core.position.y = 0.26;
    lg.add(core);

    const cap = new THREE.Mesh(capGeo, m.bronzeMetal);
    cap.position.y = 0.49;
    cap.castShadow = true;
    lg.add(cap);

    // Corner slender frame ribs
    const ribGeo = new THREE.BoxGeometry(0.018, 0.38, 0.018);
    for (const [rx, rz] of [
      [-0.1, -0.1],
      [0.1, -0.1],
      [-0.1, 0.1],
      [0.1, 0.1],
    ]) {
      const rib = new THREE.Mesh(ribGeo, m.bronzeMetal);
      rib.position.set(rx, 0.26, rz);
      lg.add(rib);
    }

    lg.position.set(lx, ly, lz);
    group.add(lg);
  }

  return {
    group,
    setGlow: (enabled, dimmer) => {
      paperMat.emissiveIntensity = enabled ? 0.55 + dimmer * 2.15 : 0.08;
    },
    dispose: () => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      paperMat.dispose();
    },
  };
}

export interface ParticleSimulation {
  group: THREE.Group;
  update: (timeSec: number, isNightOrDusk: boolean) => void;
  setEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

/**
 * Unified GPU-friendly particle simulation:
 * 1) Tumbling sakura blossom petals drifting from the Space Colonization trees
 * 2) Warm fire-pit embers rising from the outdoor terrace fire pit
 * 3) Sunlit dust motes / evening fireflies around the courtyard & pool
 */
export function createParticleSimulation(
  blossomOrigins: THREE.Vector3[],
  isLowTier: boolean
): ParticleSimulation {
  const group = new THREE.Group();
  group.name = 'particle-simulation';

  const makeDiscTex = (inner: string, outer: string) => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const rand = makeRand(777);

  // --- 1. Drifting Blossom Petals ---
  const petalCount = isLowTier ? 60 : 140;
  const petalPos = new Float32Array(petalCount * 3);
  const petalSeed = new Float32Array(petalCount * 3);
  for (let i = 0; i < petalCount; i++) {
    const origin =
      blossomOrigins[i % Math.max(1, blossomOrigins.length)] ??
      new THREE.Vector3(9.5, 4.2, 6.2);
    petalPos[i * 3] = origin.x + (rand() - 0.5) * 2.8;
    petalPos[i * 3 + 1] = rand() * 4.5 + 0.4;
    petalPos[i * 3 + 2] = origin.z + (rand() - 0.5) * 2.8;
    petalSeed[i * 3] = rand() * 100;
    petalSeed[i * 3 + 1] = 0.25 + rand() * 0.45; // fall speed
    petalSeed[i * 3 + 2] = origin.y;
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
  const petalTex = makeDiscTex('rgba(255,222,232,1)', 'rgba(248,184,204,0)');
  const petalMat = new THREE.PointsMaterial({
    map: petalTex,
    size: 0.24,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const petals = new THREE.Points(petalGeo, petalMat);
  petals.frustumCulled = false;
  group.add(petals);

  // --- 2. Outdoor Fire-Pit Embers (anchored at [-7.4, 0.45, 10.0]) ---
  const emberCount = isLowTier ? 24 : 52;
  const emberPos = new Float32Array(emberCount * 3);
  const emberPhase = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    emberPhase[i * 3] = rand();
    emberPhase[i * 3 + 1] = (rand() - 0.5) * 0.5;
    emberPhase[i * 3 + 2] = (rand() - 0.5) * 0.5;
    emberPos[i * 3] = -7.4;
    emberPos[i * 3 + 1] = 0.5;
    emberPos[i * 3 + 2] = 10.0;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberTex = makeDiscTex('rgba(255,212,112,1)', 'rgba(255,80,18,0)');
  const emberMat = new THREE.PointsMaterial({
    map: emberTex,
    size: 0.14,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  group.add(embers);

  // --- 3. Courtyard Fireflies / Warm Dusk Motes ---
  const moteCount = isLowTier ? 28 : 65;
  const moteBase = new Float32Array(moteCount * 3);
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    moteBase[i * 3] = (rand() - 0.5) * 24;
    moteBase[i * 3 + 1] = 0.7 + rand() * 3.8;
    moteBase[i * 3 + 2] = (rand() - 0.25) * 22;
    motePos[i * 3] = moteBase[i * 3];
    motePos[i * 3 + 1] = moteBase[i * 3 + 1];
    motePos[i * 3 + 2] = moteBase[i * 3 + 2];
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteTex = makeDiscTex('rgba(255,238,168,1)', 'rgba(255,205,96,0)');
  const moteMat = new THREE.PointsMaterial({
    map: moteTex,
    size: 0.16,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  group.add(motes);

  const petalBasePos = new Float32Array(petalPos);

  const update = (timeSec: number, isNightOrDusk: boolean) => {
    const pArr = (petalGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < petalCount; i++) {
      const seed = petalSeed[i * 3];
      const speed = petalSeed[i * 3 + 1];
      const maxH = Math.max(2.6, petalSeed[i * 3 + 2]);
      const fall = (timeSec * speed + seed) % maxH;
      pArr[i * 3] = petalBasePos[i * 3] + Math.sin(timeSec * 0.75 + seed) * 1.1 + fall * 0.32;
      pArr[i * 3 + 1] = Math.max(0.08, maxH - fall);
      pArr[i * 3 + 2] = petalBasePos[i * 3 + 2] + Math.cos(timeSec * 0.6 + seed * 1.3) * 0.85;
    }
    petalGeo.attributes.position.needsUpdate = true;

    const eArr = (emberGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < emberCount; i++) {
      const cycle = (timeSec * 0.65 + emberPhase[i * 3]) % 1.0;
      const sway = Math.sin(timeSec * 2.4 + i * 1.7) * 0.16 * cycle;
      eArr[i * 3] = -7.4 + emberPhase[i * 3 + 1] * 0.55 + sway;
      eArr[i * 3 + 1] = 0.52 + cycle * 2.3;
      eArr[i * 3 + 2] = 10.0 + emberPhase[i * 3 + 2] * 0.55 + Math.cos(timeSec * 2.0 + i) * 0.12 * cycle;
    }
    emberGeo.attributes.position.needsUpdate = true;

    const mArr = (moteGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < moteCount; i++) {
      mArr[i * 3] = moteBase[i * 3] + Math.sin(timeSec * 0.45 + i) * 0.75;
      mArr[i * 3 + 1] = moteBase[i * 3 + 1] + Math.cos(timeSec * 0.6 + i * 0.7) * 0.45;
      mArr[i * 3 + 2] = moteBase[i * 3 + 2] + Math.sin(timeSec * 0.35 + i * 1.3) * 0.65;
    }
    moteGeo.attributes.position.needsUpdate = true;
    moteMat.opacity = isNightOrDusk ? 0.85 : 0.24;
  };

  return {
    group,
    update,
    setEnabled: (enabled) => {
      group.visible = enabled;
    },
    dispose: () => {
      petalGeo.dispose();
      petalTex.dispose();
      petalMat.dispose();
      emberGeo.dispose();
      emberTex.dispose();
      emberMat.dispose();
      moteGeo.dispose();
      moteTex.dispose();
      moteMat.dispose();
    },
  };
}
