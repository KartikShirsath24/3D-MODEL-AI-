import * as THREE from 'three';
import type { ArchitecturalMaterials } from './materials';
import { createArchitecturalTree } from './furniture';
import { createRealisticShrub, createRealisticTree } from './vegetation';

export interface NeighborhoodAssembly {
  group: THREE.Group;
  streetLights: THREE.PointLight[];
  emissiveWindows: THREE.MeshStandardMaterial[];
  emissiveStreetLamp: THREE.MeshStandardMaterial;
  setNightGlow: (enabled: boolean, dimmer: number) => void;
  setQualityOptions: (opts: { streetPointLights: boolean; neighborTreeShadows: boolean }) => void;
  dispose: () => void;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  receive = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function makeAsphaltTexture(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const d = img.data;
  let s = 44123;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < S * S; i++) {
    const speckle = rand() > 0.72 ? Math.floor(rand() * 24) - 10 : Math.floor(rand() * 6) - 3;
    const v = 56 + speckle;
    const idx = i * 4;
    d[idx] = v;
    d[idx + 1] = v + 2;
    d[idx + 2] = v + 5;
    d[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // Subtle wheel wear tracks
  ctx.fillStyle = 'rgba(26,28,32,0.22)';
  ctx.fillRect(0, 120, S, 55);
  ctx.fillRect(0, 336, S, 55);
  // Subtle dashed center lane line
  ctx.fillStyle = 'rgba(225,214,185,0.72)';
  for (let x = 20; x < S; x += 128) {
    ctx.fillRect(x, 252, 62, 7);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeDrivewayPaverTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b8a85';
  ctx.fillRect(0, 0, 256, 256);
  let s = 9921;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const sh = 128 + Math.round((rand() - 0.5) * 26);
      ctx.fillStyle = `rgb(${sh},${sh - 2},${sh - 6})`;
      ctx.fillRect(col * 64 + off + 2, row * 32 + 2, 60, 28);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createCypressTree(m: ArchitecturalMaterials, height = 6.2, castLeafShadows = false): THREE.Group {
  return createRealisticTree(m, {
    height,
    species: 'cypress',
    seed: Math.round(height * 13),
    leafDensity: 0.72,
    castLeafShadows,
  });
}

function createShrubCluster(m: ArchitecturalMaterials, count = 3, scale = 1): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const a = (i * Math.PI * 2) / count;
    const rad = (0.46 + (i % 2) * 0.14) * scale;
    const shrub = createRealisticShrub(m, {
      radius: rad,
      seed: i + 1,
      hasFlowers: i % 2 === 0,
      castLeafShadows: false,
    });
    shrub.position.set(Math.cos(a) * 0.45 * scale, 0, Math.sin(a) * 0.4 * scale);
    g.add(shrub);
  }
  return g;
}

function createStreetLamp(
  m: ArchitecturalMaterials,
  lampMat: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.095, 4.4, 10),
    m.matteBlackSteel
  );
  pole.position.y = 2.2;
  pole.castShadow = true;
  g.add(pole);

  addBox(g, 0.12, 0.08, 1.05, m.matteBlackSteel, 0, 4.38, 0.42);
  addBox(g, 0.24, 0.07, 0.42, m.matteBlackSteel, 0, 4.32, 0.85);
  const lens = addBox(g, 0.2, 0.04, 0.34, lampMat, 0, 4.27, 0.85, false, false);
  lens.castShadow = false;
  return g;
}

function createModernSedan(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b4450,
    roughness: 0.22,
    metalness: 0.75,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.92 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffe4b2,
    emissiveIntensity: 0.6,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xc92a2a,
    emissive: 0xb81d1d,
    emissiveIntensity: 0.45,
  });

  // Lower body chassis
  addBox(g, 1.88, 0.54, 4.48, bodyMat, 0, 0.54, 0);
  // Sculpted cabin glasshouse
  addBox(g, 1.56, 0.5, 2.35, m.tvScreen, 0, 1.04, -0.18);
  // Roof panel
  addBox(g, 1.5, 0.06, 1.72, bodyMat, 0, 1.3, -0.14);
  // Front & rear LED light bars
  addBox(g, 1.56, 0.07, 0.06, headlightMat, 0, 0.66, 2.23, false, false);
  addBox(g, 1.58, 0.06, 0.06, taillightMat, 0, 0.68, -2.23, false, false);

  // 4 Wheels w/ metallic alloy hubs
  for (const [wx, wz] of [
    [-0.92, 1.36],
    [0.92, 1.36],
    [-0.92, -1.36],
    [0.92, -1.36],
  ]) {
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, 0.34, wz);
    tire.castShadow = true;
    g.add(tire);
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.26, 12),
      m.chrome
    );
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, 0.34, wz);
    g.add(rim);
  }
  return g;
}

function createNeighborVilla(
  m: ArchitecturalMaterials,
  winMat: THREE.MeshStandardMaterial,
  opts: {
    style: 'flat' | 'gable' | 'courtyard' | 'shed';
    wallColor: number;
    accentMat: THREE.Material;
    roofColor: number;
    width: number;
    depth: number;
    twoStory: boolean;
  }
): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: opts.wallColor,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.5,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: opts.roofColor,
    roughness: 0.72,
    metalness: 0.18,
  });
  const w = opts.width;
  const d = opts.depth;

  // Raised plinth / lawn pad
  addBox(g, w + 4.0, 0.18, d + 4.0, m.travertine, 0, 0.09, 0, false, true);

  if (opts.style === 'flat' || opts.style === 'courtyard') {
    const h1 = 3.1;
    addBox(g, w, h1, d, wallMat, 0, h1 / 2 + 0.18, 0);
    // Warm cedar accent feature panel
    addBox(g, w * 0.34, h1, 0.24, opts.accentMat, -w * 0.28, h1 / 2 + 0.18, d / 2 + 0.02);
    // Deep recessed roof overhang
    addBox(g, w + 1.4, 0.32, d + 1.4, roofMat, 0, h1 + 0.34, 0);
    addBox(g, w + 1.44, 0.1, d + 1.44, m.bronzeMetal, 0, h1 + 0.45, 0);

    // Wide lit ground windows (front & back)
    for (const faceZ of [d / 2 + 0.04, -d / 2 - 0.04]) {
      addBox(g, w * 0.46, 2.0, 0.08, m.bronzeMetal, w * 0.16, 1.38, faceZ);
      addBox(g, w * 0.42, 1.84, 0.1, winMat, w * 0.16, 1.38, faceZ, false, false);
    }

    if (opts.twoStory) {
      const h2 = 2.9;
      const uw = opts.style === 'courtyard' ? w * 0.76 : w * 0.84;
      const ud = d * 0.82;
      addBox(g, uw, h2, ud, opts.style === 'courtyard' ? m.concrete : wallMat, -w * 0.08, h1 + 0.34 + h2 / 2, -0.3);
      addBox(g, uw + 1.3, 0.3, ud + 1.3, roofMat, -w * 0.08, h1 + 0.34 + h2 + 0.15, -0.3);
      // Upper balcony railing + glowing glass
      addBox(g, uw * 0.56, 1.9, 0.08, m.bronzeMetal, -w * 0.04, h1 + 1.55, ud / 2 - 0.26);
      addBox(g, uw * 0.52, 1.74, 0.1, winMat, -w * 0.04, h1 + 1.55, ud / 2 - 0.26, false, false);
      addBox(g, uw * 0.7, 0.9, 0.05, m.glassRailing, -w * 0.04, h1 + 0.9, d / 2 - 0.1, false, false);
    }
  } else if (opts.style === 'gable') {
    const h = opts.twoStory ? 5.6 : 3.2;
    addBox(g, w, h, d, wallMat, 0, h / 2 + 0.18, 0);
    // Warm timber garage bay + front entry porch
    addBox(g, w * 0.36, 2.35, 0.16, opts.accentMat, w * 0.24, 1.35, d / 2 + 0.04);
    addBox(g, w * 0.52, 0.24, 1.8, roofMat, -w * 0.2, 2.85, d / 2 + 0.85);
    addBox(g, 0.16, 2.65, 0.16, m.bronzeMetal, -w * 0.42, 1.5, d / 2 + 1.6);
    // Lit windows on both floors
    for (const faceZ of [d / 2 + 0.04, -d / 2 - 0.04]) {
      addBox(g, w * 0.3, 1.55, 0.08, m.bronzeMetal, -w * 0.2, 1.3, faceZ);
      addBox(g, w * 0.26, 1.4, 0.1, winMat, -w * 0.2, 1.3, faceZ, false, false);
      if (opts.twoStory) {
        addBox(g, w * 0.32, 1.4, 0.08, m.bronzeMetal, -w * 0.2, 4.15, faceZ);
        addBox(g, w * 0.28, 1.24, 0.1, winMat, -w * 0.2, 4.15, faceZ, false, false);
        addBox(g, w * 0.24, 1.4, 0.08, m.bronzeMetal, w * 0.24, 4.15, faceZ);
        addBox(g, w * 0.2, 1.24, 0.1, winMat, w * 0.24, 4.15, faceZ, false, false);
      }
    }
    // Crisp pitched gable roof using extruded triangle prism
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-w / 2 - 0.55, 0);
    gableShape.lineTo(w / 2 + 0.55, 0);
    gableShape.lineTo(0, 2.45);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
      depth: d + 1.1,
      bevelEnabled: false,
    });
    gableGeo.translate(0, 0, -(d + 1.1) / 2);
    const roof = new THREE.Mesh(gableGeo, roofMat);
    roof.position.y = h + 0.14;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);
  } else {
    // Asymmetric contemporary shed-roof house
    const h = 4.6;
    addBox(g, w, h, d, wallMat, 0, h / 2 + 0.18, 0);
    addBox(g, w * 0.42, 3.2, 0.3, opts.accentMat, -w * 0.22, 1.78, d / 2 + 0.06);
    const shed = addBox(g, w + 1.4, 0.28, d + 1.3, roofMat, 0, h + 0.45, 0);
    shed.rotation.z = 0.14;
    // Tall corner glazing
    addBox(g, w * 0.38, 2.7, 0.08, m.bronzeMetal, w * 0.24, 1.85, d / 2 + 0.04);
    addBox(g, w * 0.34, 2.52, 0.1, winMat, w * 0.24, 1.85, d / 2 + 0.04, false, false);
    addBox(g, w * 0.38, 1.8, 0.08, m.bronzeMetal, w * 0.24, 3.6, -d / 2 - 0.04);
    addBox(g, w * 0.34, 1.62, 0.1, winMat, w * 0.24, 3.6, -d / 2 - 0.04, false, false);
  }

  // Front walkway & low hedge flanking entry
  addBox(g, 1.8, 0.08, 4.2, m.concrete, -w * 0.12, 0.04, d / 2 + 2.8, false, true);
  addBox(g, w * 0.36, 0.85, 0.72, m.foliage, w * 0.3, 0.42, d / 2 + 2.1);
  addBox(g, w * 0.26, 0.85, 0.72, m.foliage, -w * 0.36, 0.42, d / 2 + 2.1);

  return g;
}

export function buildNeighborhood(
  m: ArchitecturalMaterials,
  opts: { neighborTreeShadows?: boolean; streetPointLights?: boolean } = {}
): NeighborhoodAssembly {
  const group = new THREE.Group();
  const streetLights: THREE.PointLight[] = [];
  const emissiveWindows: THREE.MeshStandardMaterial[] = [];
  const neighborLeafMeshes: THREE.Object3D[] = [];
  let allowStreetLights = opts.streetPointLights ?? true;
  let lastNightEnabled = false;
  let lastNightDimmer = 0;

  const asphaltTex = makeAsphaltTexture();
  const drivewayTex = makeDrivewayPaverTexture();

  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.9,
    metalness: 0.04,
    envMapIntensity: 0.4,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xc2bfb7,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
  const drivewayMat = new THREE.MeshStandardMaterial({
    map: drivewayTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  const emissiveStreetLamp = new THREE.MeshStandardMaterial({
    color: 0xfff0d4,
    emissive: 0xffc670,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });

  // Helper to create window glow materials with subtle home-to-home warmth variance
  const makeWinMat = (tint: number) => {
    const wm = new THREE.MeshStandardMaterial({
      color: 0x5c6e7a,
      emissive: tint,
      emissiveIntensity: 0.55,
      roughness: 0.14,
      metalness: 0.5,
      envMapIntensity: 1.1,
    });
    emissiveWindows.push(wm);
    return wm;
  };

  // =========================================================================
  // 1. RESIDENTIAL STREET, CURBS, SIDEWALKS & HERO PAVER DRIVEWAY
  // =========================================================================
  // Main paved avenue running West–East along North side of hero home (Z: [-25.5, -17.5])
  addBox(group, 160, 0.06, 8.2, asphaltMat, 0, -0.025, -21.6, false, true);
  // Concrete curbs & sidewalks on both sides of the street
  addBox(group, 160, 0.14, 0.26, sidewalkMat, 0, 0.04, -17.42, false, true);
  addBox(group, 160, 0.14, 0.26, sidewalkMat, 0, 0.04, -25.78, false, true);
  addBox(group, 160, 0.1, 2.2, sidewalkMat, 0, 0.02, -16.2, false, true);
  addBox(group, 160, 0.1, 2.2, sidewalkMat, 0, 0.02, -27.0, false, true);

  // Subtle rear greenbelt walking path looping South of hero lot (Z = 21.5)
  addBox(group, 110, 0.06, 2.0, m.travertine, 0, 0.0, 21.8, false, true);

  // Hero Home Paver Driveway + Parked Modern Electric Sedan
  addBox(group, 5.2, 0.08, 12.2, drivewayMat, 11.4, 0.015, -11.4, false, true);
  const car = createModernSedan(m);
  car.position.set(11.3, 0.055, -10.8);
  car.rotation.y = Math.PI;
  group.add(car);

  // Modern architectural mailbox post at front sidewalk
  addBox(group, 0.1, 1.15, 0.1, m.matteBlackSteel, 3.6, 0.575, -14.7);
  addBox(group, 0.34, 0.24, 0.48, m.cedar, 3.6, 1.12, -14.7);

  // Street Lamp Posts lining both sides of the avenue
  const lampSpecs: Array<[number, number, number]> = [
    [-22, -17.0, Math.PI],
    [0, -17.0, Math.PI],
    [22, -17.0, Math.PI],
    [-11, -26.2, 0],
    [11, -26.2, 0],
    [33, -26.2, 0],
  ];
  for (let i = 0; i < lampSpecs.length; i++) {
    const [lx, lz, rot] = lampSpecs[i];
    const lp = createStreetLamp(m, emissiveStreetLamp);
    lp.position.set(lx, 0, lz);
    lp.rotation.y = rot;
    group.add(lp);
    // Add warm street pool light for key lamps near the hero house
    if (Math.abs(lx) <= 22) {
      const pl = new THREE.PointLight(0xffcb80, 9, 18, 1.5);
      pl.position.set(lx, 4.1, lz + (rot === 0 ? 0.9 : -0.9));
      group.add(pl);
      streetLights.push(pl);
    }
  }

  // =========================================================================
  // 2. SURROUNDING NEIGHBORHOOD HOMES (5 Distinct Architectural Residences)
  // =========================================================================
  // Neighbor 1: West Lot — Mid-Century Cedar & Plaster Pavilion
  const n1 = createNeighborVilla(m, makeWinMat(0xffcf88), {
    style: 'flat',
    wallColor: 0xe6e0d4,
    accentMat: m.cedar,
    roofColor: 0x3b3e42,
    width: 11.5,
    depth: 8.6,
    twoStory: false,
  });
  n1.position.set(-30.5, 0, -2.5);
  n1.rotation.y = Math.PI;
  group.add(n1);
  addBox(group, 4.4, 0.06, 9.2, drivewayMat, -24.5, 0.01, -12.6, false, true);

  // Neighbor 2: East Lot — Two-Story Contemporary Gabled Farmhouse
  const n2 = createNeighborVilla(m, makeWinMat(0xffd79d), {
    style: 'gable',
    wallColor: 0xefece4,
    accentMat: m.oakFurniture,
    roofColor: 0x2c3035,
    width: 11.0,
    depth: 9.0,
    twoStory: true,
  });
  n2.position.set(31.5, 0, -1.5);
  n2.rotation.y = Math.PI;
  group.add(n2);
  addBox(group, 4.6, 0.06, 9.6, drivewayMat, 27.6, 0.01, -12.4, false, true);

  // Neighbor 3: Across Street NW — Concrete & Glass Courtyard Residence
  const n3 = createNeighborVilla(m, makeWinMat(0xffc97a), {
    style: 'courtyard',
    wallColor: 0xd8d5ce,
    accentMat: m.walnut,
    roofColor: 0x34383d,
    width: 12.2,
    depth: 8.4,
    twoStory: true,
  });
  n3.position.set(-22.5, 0, -39.5);
  group.add(n3);
  addBox(group, 4.6, 0.06, 9.8, drivewayMat, -22.5, 0.01, -32.2, false, true);

  // Neighbor 4: Across Street Center — Warm Limestone Modern Villa
  const n4 = createNeighborVilla(m, makeWinMat(0xffdca6), {
    style: 'flat',
    wallColor: 0xe3d8c7,
    accentMat: m.cedar,
    roofColor: 0x414448,
    width: 12.8,
    depth: 9.2,
    twoStory: true,
  });
  n4.position.set(2.8, 0, -40.5);
  group.add(n4);
  addBox(group, 4.8, 0.06, 9.6, drivewayMat, 6.2, 0.01, -32.5, false, true);

  // Neighbor 5: Across Street NE — Asymmetric Shed-Roof Timber Residence
  const n5 = createNeighborVilla(m, makeWinMat(0xffcb82), {
    style: 'shed',
    wallColor: 0xdcded8,
    accentMat: m.cedar,
    roofColor: 0x2f3439,
    width: 10.6,
    depth: 8.6,
    twoStory: false,
  });
  n5.position.set(28.0, 0, -38.8);
  group.add(n5);
  addBox(group, 4.4, 0.06, 9.4, drivewayMat, 28.0, 0.01, -31.8, false, true);

  // =========================================================================
  // 3. PROPERTY HEDGES, PRIVACY FENCES, TREES & CYPRESS AVENUES
  // =========================================================================
  // Low horizontal cedar privacy fence separating hero parcel from East/West neighbors
  addBox(group, 0.14, 1.45, 22.0, m.cedar, -18.2, 0.725, -1.5);
  addBox(group, 0.14, 1.45, 22.0, m.cedar, 18.2, 0.725, -1.5);
  // Crisp front sidewalk border hedges framing the hero entrance
  addBox(group, 11.2, 0.78, 0.85, m.foliage, -7.8, 0.39, -14.5);
  addBox(group, 4.8, 0.78, 0.85, m.foliage, 6.0, 0.39, -14.5);

  // Tall Mediterranean cypress lines along property edges
  const cypressPositions: Array<[number, number, number]> = [
    [-16.8, -11.5, 6.8],
    [-16.8, -7.5, 6.1],
    [-16.8, -3.5, 7.2],
    [16.8, -11.2, 6.5],
    [16.8, -7.2, 7.1],
    [16.8, 5.5, 6.2],
    [16.8, 9.5, 6.9],
    [-39.0, -9.0, 7.4],
    [40.5, -8.5, 7.2],
  ];
  for (const [cx, cz, ch] of cypressPositions) {
    const c = createCypressTree(m, ch, opts.neighborTreeShadows ?? false);
    c.traverse((obj) => {
      if (obj.userData.isLeafCards) neighborLeafMeshes.push(obj);
    });
    c.position.set(cx, 0, cz);
    group.add(c);
  }

  // Broad shade trees lining the avenue & neighboring yards
  const groveSpecs: Array<[number, number, number, number]> = [
    [-19.5, 13.5, 6.8, 11],
    [-12.5, 25.5, 7.4, 12],
    [4.5, 26.8, 7.0, 13],
    [19.2, 16.5, 6.6, 14],
    [22.5, 25.2, 7.6, 15],
    [-25.5, 17.5, 7.2, 16],
    [-38.0, 8.2, 6.8, 17],
    [39.8, 10.0, 7.0, 18],
    [-14.5, -28.8, 6.2, 19],
    [14.5, -28.8, 6.4, 20],
    [-34.0, -29.2, 7.0, 21],
    [38.5, -29.0, 6.8, 22],
    [-10.2, -48.5, 7.8, 23],
    [16.5, -49.5, 8.2, 24],
    [-32.5, -49.0, 7.6, 25],
    [37.0, -49.0, 8.0, 26],
  ];
  for (const [tx, tz, th, seed] of groveSpecs) {
    const tree = createArchitecturalTree(m, th, seed);
    tree.traverse((obj) => {
      if (obj.userData.isLeafCards) {
        obj.castShadow = opts.neighborTreeShadows ?? false;
        neighborLeafMeshes.push(obj);
      }
    });
    tree.position.set(tx, 0, tz);
    group.add(tree);
  }

  // Low ornamental shrubs around street corners & hero walkway
  const shrubSpecs: Array<[number, number, number]> = [
    [-1.8, -14.2, 0.85],
    [2.8, -14.2, 0.8],
    [9.2, -13.8, 0.9],
    [-15.2, 15.2, 1.2],
    [14.5, 15.2, 1.15],
    [-8.5, 18.8, 1.1],
    [8.2, 18.8, 1.1],
    [-21.5, -14.0, 1.0],
    [22.2, -14.0, 1.05],
  ];
  for (const [sx, sz, sc] of shrubSpecs) {
    const sh = createShrubCluster(m, 3, sc);
    sh.position.set(sx, 0, sz);
    group.add(sh);
  }

  // =========================================================================
  // 4. DISTANT ROLLING LANDSCAPED HILLS (Natural Green Horizon Enclosure)
  // =========================================================================
  const hillMat1 = new THREE.MeshStandardMaterial({
    color: 0x566c44,
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.25,
  });
  const hillMat2 = new THREE.MeshStandardMaterial({
    color: 0x4b603e,
    roughness: 0.98,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  const hillSpecs: Array<[number, number, number, number, number, boolean]> = [
    [-55, -82, 46, 15, 28, true],
    [12, -92, 56, 19, 32, false],
    [68, -76, 44, 14, 26, true],
    [-88, -12, 36, 13, 46, false],
    [88, 6, 38, 12, 48, true],
    [-46, 78, 48, 14, 30, false],
    [22, 86, 54, 16, 34, true],
    [76, 68, 42, 13, 28, false],
  ];
  for (const [hx, hz, rx, ry, rz, alt] of hillSpecs) {
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 12),
      alt ? hillMat1 : hillMat2
    );
    hill.scale.set(rx, ry, rz);
    hill.position.set(hx, -ry * 0.28, hz);
    hill.receiveShadow = true;
    group.add(hill);
  }

  const setNightGlow = (enabled: boolean, dimmer: number) => {
    lastNightEnabled = enabled;
    lastNightDimmer = dimmer;
    const mult = enabled ? THREE.MathUtils.clamp(dimmer, 0, 1.2) : 0;
    streetLights.forEach((pl) => {
      pl.intensity = allowStreetLights ? 10 * mult : 0;
      pl.visible = allowStreetLights && mult > 0.02;
    });
    emissiveStreetLamp.emissiveIntensity = enabled ? 0.35 + 2.2 * mult : 0.05;
    emissiveWindows.forEach((wm) => {
      wm.emissiveIntensity = enabled ? 0.15 + 1.35 * mult : 0.06;
    });
  };

  const setQualityOptions = (q: { streetPointLights: boolean; neighborTreeShadows: boolean }) => {
    allowStreetLights = q.streetPointLights;
    setNightGlow(lastNightEnabled, lastNightDimmer);
    neighborLeafMeshes.forEach((mesh) => {
      mesh.castShadow = q.neighborTreeShadows;
    });
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
    asphaltTex.dispose();
    drivewayTex.dispose();
    asphaltMat.dispose();
    sidewalkMat.dispose();
    drivewayMat.dispose();
    emissiveStreetLamp.dispose();
    emissiveWindows.forEach((w) => w.dispose());
    hillMat1.dispose();
    hillMat2.dispose();
  };

  return {
    group,
    streetLights,
    emissiveWindows,
    emissiveStreetLamp,
    setNightGlow,
    setQualityOptions,
    dispose,
  };
}
