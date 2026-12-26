import * as THREE from 'three';
import {
  LEVEL1_CEIL,
  LEVEL1_Y,
  LEVEL2_CEIL,
  LEVEL2_Y,
  ROOF_BASE_Y,
  ROOF_TOP_Y,
  ROOMS,
} from '../data/buildingData';
import type { ArchitecturalMaterials } from './materials';
import {
  createBedSuite,
  createBollardLight,
  createBookshelf,
  createCoffeeTable,
  createDeskSetup,
  createDiningSet,
  createFireplace,
  createFloorLamp,
  createFramedArt,
  createKitchenAssembly,
  createLinearPendant,
  createLoungeChair,
  createPatioUmbrella,
  createPlanter,
  createPoolLounger,
  createSectionalSofa,
  createSoakingTub,
  createToilet,
  createVanity,
} from './furniture';
import { createGrassTuftField, createRealisticTree } from './vegetation';
import { COURTYARD_PAVILION_MANIFEST } from './sceneManifest';
import {
  addArchitecturalPergola,
  addBacklitMarbleTvWall,
  addCanopyTieRods,
  addCoveCeilingFrame,
  addDetailedGlassWall,
  addExteriorPlinthBase,
  addGlassBalustrade,
  addHedgeBed,
  addLouverScreen,
  addLuxuryStaircase,
  addOutdoorFirePitLounge,
  addParapetCopingJoints,
  addPoolLadder,
  addRainwaterDownspout,
  addSoffitDownlights,
  addWallSconce,
  addWoodSlatFeatureWall,
} from './architecturalDetails';

export interface BuildingModel {
  root: THREE.Group;
  siteGroup: THREE.Group;
  level1Group: THREE.Group;
  level2Group: THREE.Group;
  roofGroup: THREE.Group;
  glazingObjects: THREE.Object3D[];
  furnitureObjects: THREE.Object3D[];
  roomProxyGroup: THREE.Group;
  waterMesh: THREE.Mesh;
  interiorPointLights: THREE.PointLight[];
  poolLight: THREE.PointLight;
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

const addGlassWall = addDetailedGlassWall;

function addGlassRailing(
  parent: THREE.Object3D,
  glazingList: THREE.Object3D[],
  m: ArchitecturalMaterials,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  yBottom: number,
  height = 1.05
) {
  const dx = Math.abs(x2 - x1);
  const dz = Math.abs(z2 - z1);
  const isX = dx >= dz;
  addGlassBalustrade(parent, glazingList, m, {
    axis: isX ? 'x' : 'z',
    x: (x1 + x2) / 2,
    yBottom,
    z: (z1 + z2) / 2,
    length: Math.hypot(x2 - x1, z2 - z1),
    height,
  });
}

export function buildArchitecturalModel(
  m: ArchitecturalMaterials,
  _isSoftwareGl: boolean,
  opts: { grassDensity?: number } = {}
): BuildingModel {
  const root = new THREE.Group();
  const siteGroup = new THREE.Group();
  const level1Group = new THREE.Group();
  const level2Group = new THREE.Group();
  const roofGroup = new THREE.Group();
  const roomProxyGroup = new THREE.Group();

  const glazingObjects: THREE.Object3D[] = [];
  const furnitureObjects: THREE.Object3D[] = [];
  const interiorPointLights: THREE.PointLight[] = [];

  const trackFurniture = (obj: THREE.Object3D) => {
    furnitureObjects.push(obj);
    return obj;
  };

  root.add(siteGroup, level1Group, level2Group, roofGroup, roomProxyGroup);

  // =========================================================================
  // 1. SITE, LANDSCAPE, TERRACE & SWIMMING POOL
  // =========================================================================
  // Extended architectural lawn fading naturally into horizon fog
  const outerLawn = new THREE.Mesh(new THREE.CircleGeometry(140, 64), m.lawnOuter);
  outerLawn.rotation.x = -Math.PI / 2;
  outerLawn.position.y = -0.04;
  outerLawn.receiveShadow = true;
  outerLawn.userData.isOuterLawn = true;
  siteGroup.add(outerLawn);

  // Grounded contact shadow halo right beneath house footprint
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(24, 18), m.contactShadow);
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(-0.2, -0.015, 1.0);
  siteGroup.add(contact);

  // Main groomed lawn plot
  const siteLawn = addBox(siteGroup, 36, 0.12, 34, m.grass, 0, -0.06, 2.0, false, true);
  siteLawn.userData.isSiteLawn = true;

  // Natural 3D grass blade tufts framing terrace, pool coping, walkway & planter seams
  const grassScale = THREE.MathUtils.clamp(opts.grassDensity ?? 1.0, 0.25, 1.0);
  const scaleGrass = (n: number) => Math.max(12, Math.round(n * grassScale));
  const grassTufts = createGrassTuftField([
    { x1: -9.5, z1: 7.9, x2: -9.5, z2: 12.8, count: scaleGrass(95), spread: 0.7 },
    { x1: 9.4, z1: 7.6, x2: 9.4, z2: 13.0, count: scaleGrass(95), spread: 0.7 },
    { x1: -5.8, z1: 13.15, x2: 4.8, z2: 13.15, count: scaleGrass(110), spread: 0.65 },
    { x1: -0.75, z1: -5.2, x2: -0.75, z2: -12.0, count: scaleGrass(80), spread: 0.5 },
    { x1: 1.75, z1: -5.2, x2: 1.75, z2: -12.0, count: scaleGrass(80), spread: 0.5 },
    { x1: 9.65, z1: -2.6, x2: 9.65, z2: 5.1, count: scaleGrass(70), spread: 0.45 },
    { x1: -10.8, z1: -4.9, x2: -10.8, z2: 1.4, count: scaleGrass(65), spread: 0.45 },
  ]);
  siteGroup.add(grassTufts);

  // South limestone sun terrace
  addBox(siteGroup, 18.8, 0.16, 3.2, m.travertine, 0.0, 0.08, 6.2, false, true);
  // Pool coping perimeter + subtle 0.06m bullnose overhang lip casting crisp waterline shadow
  addBox(siteGroup, 3.6, 0.15, 5.2, m.travertine, -7.3, 0.075, 10.0, false, true);
  addBox(siteGroup, 10.4, 0.15, 1.0, m.travertine, -0.5, 0.075, 12.6, false, true);
  addBox(siteGroup, 10.2, 0.045, 0.24, m.travertine, -0.5, 0.155, 7.78, true, true);
  addBox(siteGroup, 10.2, 0.045, 0.24, m.travertine, -0.5, 0.155, 12.22, true, true);
  addBox(siteGroup, 0.24, 0.045, 4.64, m.travertine, -5.52, 0.155, 10.0, true, true);
  addBox(siteGroup, 0.24, 0.045, 4.64, m.travertine, 4.52, 0.155, 10.0, true, true);
  // Cedar pool sun deck on east side of pool
  addBox(siteGroup, 4.7, 0.17, 5.3, m.oakFurniture, 6.85, 0.085, 10.25, false, true);

  // Recessed swimming pool shell & underwater steps
  addBox(siteGroup, 10.0, 0.04, 4.4, m.poolTile, -0.5, -0.22, 10.0, false, true);
  addBox(siteGroup, 10.0, 0.34, 0.12, m.poolTile, -0.5, -0.04, 7.82, false, true);
  addBox(siteGroup, 10.0, 0.34, 0.12, m.poolTile, -0.5, -0.04, 12.18, false, true);
  addBox(siteGroup, 0.12, 0.34, 4.4, m.poolTile, -5.46, -0.04, 10.0, false, true);
  addBox(siteGroup, 0.12, 0.34, 4.4, m.poolTile, 4.46, -0.04, 10.0, false, true);
  // Pool steps on east shallow end
  addBox(siteGroup, 0.55, 0.12, 2.2, m.poolTile, 4.12, -0.14, 10.0, false, true);
  addBox(siteGroup, 0.32, 0.22, 2.2, m.poolTile, 4.24, -0.08, 10.0, false, true);
  // Subtle underwater pool LED strips
  addBox(siteGroup, 8.2, 0.05, 0.04, m.emissivePool, -0.5, 0.0, 7.9, false, false);
  addBox(siteGroup, 8.2, 0.05, 0.04, m.emissivePool, -0.5, 0.0, 12.1, false, false);

  // Animated water surface plane
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.92, 4.32, 1, 1), m.poolWater);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(-0.5, 0.075, 10.0);
  waterMesh.renderOrder = 1;
  siteGroup.add(waterMesh);

  // North entry walkway stepping stones
  for (let i = 0; i < 6; i++) {
    addBox(siteGroup, 1.9, 0.07, 0.85, m.travertine, 0.5, 0.035, -5.5 - i * 1.15, false, true);
  }
  // West side gravel/concrete courtyard pad
  addBox(siteGroup, 3.0, 0.08, 9.2, m.concrete, -9.2, 0.04, 0.4, false, true);

  // Low architectural concrete perimeter garden walls
  addBox(siteGroup, 16.0, 1.05, 0.28, m.concrete, -7.2, 0.525, -13.6);
  addBox(siteGroup, 13.5, 1.05, 0.28, m.concrete, 8.4, 0.525, -13.6);
  addBox(siteGroup, 0.28, 1.0, 15.0, m.concrete, -14.8, 0.5, 2.0);
  addBox(siteGroup, 0.28, 1.0, 15.0, m.concrete, 14.8, 0.5, 2.0);

  // Pool deck loungers & umbrella
  const lg1 = trackFurniture(createPoolLounger(m));
  lg1.position.set(5.9, 0.17, 10.2);
  lg1.rotation.y = Math.PI;
  siteGroup.add(lg1);
  const lg2 = trackFurniture(createPoolLounger(m));
  lg2.position.set(7.4, 0.17, 10.2);
  lg2.rotation.y = Math.PI;
  siteGroup.add(lg2);
  const umb = trackFurniture(createPatioUmbrella(m));
  umb.position.set(6.65, 0.17, 8.7);
  siteGroup.add(umb);

  // Exterior bollard lights along walkway & pool edge
  const bollardPositions: Array<[number, number]> = [
    [-1.2, -5.6],
    [2.2, -5.6],
    [-1.2, -9.2],
    [2.2, -9.2],
    [-6.6, 8.2],
    [-6.6, 11.8],
    [8.8, 7.9],
  ];
  for (const [bx, bz] of bollardPositions) {
    const bl = createBollardLight(m);
    bl.position.set(bx, 0.0, bz);
    siteGroup.add(bl);
  }

  addPoolLadder(siteGroup, m, -5.28, 0.06, 11.45);
  // Outdoor steel & cedar terrace pergola positioned cleanly in front of L2 overhang
  addArchitecturalPergola(siteGroup, m, {
    x: -5.4,
    yBottom: 0.16,
    z: 6.45,
    width: 6.0,
    depth: 2.75,
    height: 3.02,
    rafters: 15,
  });
  addOutdoorFirePitLounge(siteGroup, furnitureObjects, m, -7.4, 0.15, 10.0);

  // Architectural facade up-down sconces flanking front and courtyard corners
  addWallSconce(siteGroup, m, -8.5, 2.25, 4.75, 'pz');
  addWallSconce(siteGroup, m, 8.5, 2.25, 4.75, 'pz');
  addWallSconce(siteGroup, m, -1.6, 2.15, -4.65, 'nz');
  addWallSconce(siteGroup, m, 2.6, 2.15, -4.65, 'nz');

  // Sculpted basalt-capped planter beds with layered flowering perennials (canonical manifest)
  for (const bed of COURTYARD_PAVILION_MANIFEST.flowerBeds) {
    addHedgeBed(siteGroup, m, bed.x, bed.z, bed.width, bed.depth, bed.seed, bed.hasFlowers);
  }

  // Multi-species branching architectural trees with alpha-cutout instanced foliage (canonical manifest)
  for (const tSpec of COURTYARD_PAVILION_MANIFEST.trees) {
    const tr = createRealisticTree(m, {
      height: tSpec.height,
      species: tSpec.species,
      seed: tSpec.seed,
    });
    tr.position.set(tSpec.x, tSpec.y ?? 0, tSpec.z);
    siteGroup.add(tr);
  }

  // Rainwater scuppers, collector hoppers, downspouts & gravel splash pads (canonical manifest)
  for (const ds of COURTYARD_PAVILION_MANIFEST.downspouts) {
    addRainwaterDownspout(siteGroup, m, ds);
  }

  // =========================================================================
  // 2. LEVEL 1 — GROUND FLOOR (floor top Y = 0.24, ceiling Y = 3.44)
  // =========================================================================
  const l1H = LEVEL1_CEIL - LEVEL1_Y; // 3.2m
  const l1Mid = LEVEL1_Y + l1H / 2;

  // Main ground floor structural concrete slab
  addBox(level1Group, 15.0, 0.24, 9.2, m.concrete, 0, 0.12, 0, true, true);
  // Warm European oak finished flooring throughout main living/dining/study/foyer
  addBox(level1Group, 14.52, 0.025, 8.72, m.oakFloor, 0, LEVEL1_Y + 0.008, 0, false, true);
  // Porcelain tile floor inset for Powder Room
  addBox(level1Group, 1.82, 0.03, 2.38, m.bathTile, -2.5, LEVEL1_Y + 0.012, -3.18, false, true);

  // Exterior structural walls Level 1 (thickness 0.24m)
  // West wall (solid concrete/plaster pier framing fireplace & study window)
  addBox(level1Group, 0.24, l1H, 4.9, m.concrete, -7.38, l1Mid, -2.15);
  addBox(level1Group, 0.24, l1H, 0.9, m.concrete, -7.38, l1Mid, 4.15);
  // West living room floor-to-ceiling window opening Z:[0.3, 3.7]
  addGlassWall(level1Group, glazingObjects, m, {
    axis: 'z',
    pos: -7.38,
    start: 0.3,
    end: 3.7,
    yBottom: LEVEL1_Y,
    height: l1H,
    mullions: 3,
  });

  // North wall (rear entry side with cedar entry surround & pivoting door)
  addBox(level1Group, 6.2, l1H, 0.24, m.plaster, -4.4, l1Mid, -4.48);
  addBox(level1Group, 5.1, l1H, 0.24, m.plaster, 4.95, l1Mid, -4.48);
  // North double-door entry surround X:[-1.3, 2.4]
  addBox(level1Group, 1.2, l1H, 0.28, m.cedar, 1.8, l1Mid, -4.48);
  // North entry door bronze frame jambs, header trim & threshold sill
  addBox(level1Group, 0.06, 2.65, 0.26, m.bronzeMetal, 0.02, LEVEL1_Y + 1.325, -4.48);
  addBox(level1Group, 0.06, 2.65, 0.26, m.bronzeMetal, 1.18, LEVEL1_Y + 1.325, -4.48);
  addBox(level1Group, 1.24, 0.07, 0.28, m.bronzeMetal, 0.6, LEVEL1_Y + 2.66, -4.48);
  addBox(level1Group, 1.22, 0.025, 0.3, m.basaltPlinth, 0.6, LEVEL1_Y + 0.012, -4.48, false, true);
  // Pivoting cedar front door (swings cleanly inward +Z into open foyer)
  const frontDoor = new THREE.Group();
  frontDoor.position.set(1.15, LEVEL1_Y, -4.48);
  frontDoor.rotation.y = 0.24;
  addBox(frontDoor, 1.1, 2.6, 0.08, m.cedar, -0.55, 1.3, 0);
  addBox(frontDoor, 0.035, 1.55, 0.04, m.brushedBrass, -0.96, 1.25, -0.07);
  addBox(frontDoor, 0.035, 1.55, 0.04, m.brushedBrass, -0.96, 1.25, 0.07);
  level1Group.add(frontDoor);
  // Transom above entry door + side glass light
  addBox(level1Group, 2.5, l1H - 2.65, 0.24, m.plaster, -0.05, LEVEL1_Y + 2.65 + (l1H - 2.65) / 2, -4.48);
  addGlassWall(level1Group, glazingObjects, m, {
    axis: 'x',
    pos: -4.48,
    start: -1.3,
    end: 0.0,
    yBottom: LEVEL1_Y,
    height: 2.65,
    mullions: 1,
  });

  // East wall (behind kitchen with long horizontal clerestory window vibe)
  addBox(level1Group, 0.24, l1H, 5.8, m.plaster, 7.38, l1Mid, -1.7);
  addBox(level1Group, 0.24, l1H, 1.2, m.concrete, 7.38, l1Mid, 4.0);
  addGlassWall(level1Group, glazingObjects, m, {
    axis: 'z',
    pos: 7.38,
    start: 1.2,
    end: 3.4,
    yBottom: LEVEL1_Y,
    height: l1H,
    mullions: 2,
  });

  // Cantilevered North Entry Portico Canopy w/ cedar soffit, recessed downlights, tie-rods & threshold drain
  addBox(level1Group, 4.6, 0.22, 1.85, m.concrete, 0.45, LEVEL1_Y + 2.9, -5.38);
  addBox(level1Group, 4.4, 0.04, 1.68, m.cedar, 0.45, LEVEL1_Y + 2.77, -5.36, false, true);
  addBox(level1Group, 4.66, 0.08, 0.06, m.bronzeMetal, 0.45, LEVEL1_Y + 2.98, -6.32);
  addCanopyTieRods(level1Group, m, {
    xPositions: [-1.45, 2.35],
    yCanopy: LEVEL1_Y + 2.98,
    zCanopy: -6.18,
    yWallAnchor: LEVEL1_Y + 4.32,
    zWall: -4.6,
    includeTrenchDrain: true,
    drainCenterX: 0.45,
    drainWidth: 2.75,
    drainY: 0.075,
  });
  addSoffitDownlights(level1Group, m, [
    [-0.95, LEVEL1_Y + 2.74, -5.38],
    [0.45, LEVEL1_Y + 2.74, -5.38],
    [1.85, LEVEL1_Y + 2.74, -5.38],
  ]);
  // Dark honed basalt water-table plinth wrapping ground-floor exterior walls cleanly above grade
  addExteriorPlinthBase(level1Group, m, {
    axis: 'z',
    pos: -7.38,
    start: -4.6,
    end: 0.3,
    yBottom: 0.0,
    outwardSign: -1,
  });
  addExteriorPlinthBase(level1Group, m, {
    axis: 'z',
    pos: 7.38,
    start: -4.6,
    end: 1.2,
    yBottom: 0.0,
    outwardSign: 1,
  });
  addExteriorPlinthBase(level1Group, m, {
    axis: 'x',
    pos: -4.48,
    start: -7.5,
    end: -1.3,
    yBottom: 0.0,
    outwardSign: -1,
  });
  addExteriorPlinthBase(level1Group, m, {
    axis: 'x',
    pos: -4.48,
    start: 2.4,
    end: 7.5,
    yBottom: 0.0,
    outwardSign: -1,
  });
  // Horizontal bronze architectural shadow-reveal strips across front walls
  addBox(level1Group, 6.0, 0.04, 0.04, m.bronzeMetal, -4.4, LEVEL1_Y + 1.45, -4.62);
  addBox(level1Group, 4.9, 0.04, 0.04, m.bronzeMetal, 4.95, LEVEL1_Y + 1.45, -4.62);

  // South wall — dramatic floor-to-ceiling sliding glass curtain wall opening onto pool!
  addBox(level1Group, 0.9, l1H, 0.24, m.concrete, -7.05, l1Mid, 4.48);
  addBox(level1Group, 0.9, l1H, 0.24, m.concrete, 7.05, l1Mid, 4.48);
  // Subtle protruding blade piers framing South terrace
  addBox(level1Group, 0.28, l1H + 0.06, 0.56, m.concrete, -7.38, l1Mid, 4.72);
  addBox(level1Group, 0.28, l1H + 0.06, 0.56, m.concrete, 7.38, l1Mid, 4.72);
  // Slender structural steel column inside south glazing
  addBox(level1Group, 0.16, l1H, 0.16, m.bronzeMetal, -1.6, l1Mid, 4.42);
  addBox(level1Group, 0.16, l1H, 0.16, m.bronzeMetal, 3.0, l1Mid, 4.42);
  addGlassWall(level1Group, glazingObjects, m, {
    axis: 'x',
    pos: 4.48,
    start: -6.6,
    end: 6.6,
    yBottom: LEVEL1_Y,
    height: l1H,
    mullions: 6,
    withHandles: true,
    withTransom: true,
    withCurtains: true,
  });

  // Interior Partitions Level 1
  // Study / Living dividing wall with wide doorway opening at X:[-3.4,-1.8]
  addBox(level1Group, 3.7, l1H, 0.14, m.plaster, -5.42, l1Mid, -0.47);
  // Study / Powder Room dividing wall
  addBox(level1Group, 0.14, l1H, 3.9, m.plaster, -3.47, l1Mid, -2.42);
  // Powder Room east wall (facing Foyer)
  addBox(level1Group, 0.14, l1H, 2.38, m.plaster, -1.53, l1Mid, -3.18);
  // Powder Room south door wall with framed doorway gap X:[-2.50, -1.58]
  addBox(level1Group, 0.92, l1H, 0.14, m.plaster, -2.96, l1Mid, -1.93);
  addBox(level1Group, 0.94, l1H - 2.2, 0.14, m.plaster, -2.03, LEVEL1_Y + 2.2 + (l1H - 2.2) / 2, -1.93);
  addBox(level1Group, 0.045, 2.2, 0.17, m.bronzeMetal, -2.49, LEVEL1_Y + 1.1, -1.93);
  addBox(level1Group, 0.045, 2.2, 0.17, m.bronzeMetal, -1.6, LEVEL1_Y + 1.1, -1.93);
  addBox(level1Group, 0.94, 0.05, 0.17, m.bronzeMetal, -2.045, LEVEL1_Y + 2.2, -1.93);
  // Hinged walnut door pivoted cleanly from east jamb, swinging inward (-Z) into powder room
  const powderDoor = new THREE.Group();
  powderDoor.position.set(-1.62, LEVEL1_Y, -1.93);
  powderDoor.rotation.y = -0.58;
  addBox(powderDoor, 0.84, 2.16, 0.05, m.oakFurniture, -0.42, 1.08, 0);
  addBox(powderDoor, 0.11, 0.025, 0.1, m.brushedBrass, -0.73, 1.02, 0);
  level1Group.add(powderDoor);

  // Floating Architectural Oak Staircase along EAST side of foyer (axis 'z', climbing +Z)
  // Leaves the North front entry door (X:[0.02,1.18]), glass sidelight, and Powder Room door 100% OPEN!
  addLuxuryStaircase(level1Group, glazingObjects, m, {
    axis: 'z',
    startX: 2.13,
    startY: LEVEL1_Y,
    endY: LEVEL2_Y,
    z: -4.12,
    runLength: 3.52,
    width: 1.22,
    railSide: 1,
  });

  // ---- LEVEL 1 FURNITURE & FIXTURES ----
  // Living Room (SW) — centered on solid dividing wall X:[-7.27, -3.57]
  const livingRug = trackFurniture(addBox(level1Group, 3.6, 0.02, 3.1, m.rugLiving, -5.1, LEVEL1_Y + 0.025, 1.95, false, true));
  livingRug.name = 'living-rug';

  const sofa = trackFurniture(createSectionalSofa(m));
  sofa.position.set(-5.05, LEVEL1_Y + 0.02, 3.05);
  sofa.rotation.y = Math.PI;
  level1Group.add(sofa);

  const cTable = trackFurniture(createCoffeeTable(m));
  cTable.position.set(-5.0, LEVEL1_Y + 0.02, 1.55);
  level1Group.add(cTable);

  const fireplace = trackFurniture(createFireplace(m));
  fireplace.position.set(-7.18, LEVEL1_Y, 2.0);
  level1Group.add(fireplace);

  // Signature backlit Calacatta marble TV wall strictly within dividing wall X:[-7.27, -3.57]
  addBacklitMarbleTvWall(level1Group, m, {
    axis: 'x',
    x: -5.42,
    yBottom: LEVEL1_Y + 0.01,
    z: -0.39,
    width: 3.36,
    height: l1H - 0.14,
    facingPositive: true,
  });
  const livingCove = new THREE.Group();
  livingCove.position.set(-5.05, 0, 1.95);
  addCoveCeilingFrame(livingCove, m, 4.5, 4.4, LEVEL1_CEIL - 0.04);
  level1Group.add(livingCove);

  const livingLamp = trackFurniture(createFloorLamp(m));
  livingLamp.position.set(-6.45, LEVEL1_Y + 0.02, 0.55);
  level1Group.add(livingLamp);

  const livingPlant = trackFurniture(createPlanter(m, 1.15));
  livingPlant.position.set(-6.55, LEVEL1_Y + 0.02, 3.72);
  level1Group.add(livingPlant);

  // Dining Room (Center-South beneath double-height atrium!)
  const dining = trackFurniture(createDiningSet(m));
  dining.position.set(0.65, LEVEL1_Y + 0.02, 2.15);
  level1Group.add(dining);

  // Dramatic double-height linear brass pendant suspended from roof skylight zone
  const pendant = trackFurniture(createLinearPendant(m, 3.9));
  pendant.position.set(0.65, LEVEL2_CEIL - 0.1, 2.15);
  level1Group.add(pendant);

  // Kitchen & Island (East Wing)
  const kitchen = trackFurniture(createKitchenAssembly(m));
  kitchen.position.set(5.32, LEVEL1_Y + 0.02, -0.5);
  level1Group.add(kitchen);

  const kitchenPlant = trackFurniture(createPlanter(m, 0.95));
  kitchenPlant.position.set(6.5, LEVEL1_Y + 0.02, 3.65);
  level1Group.add(kitchenPlant);

  // Study / Ground Floor Library (NW)
  const desk = trackFurniture(createDeskSetup(m));
  desk.position.set(-5.35, LEVEL1_Y + 0.02, -2.55);
  level1Group.add(desk);

  const shelf1 = trackFurniture(createBookshelf(m, 2.1, 2.5));
  shelf1.position.set(-5.45, LEVEL1_Y + 0.02, -4.18);
  level1Group.add(shelf1);

  const studyArt = trackFurniture(createFramedArt(m, m.art2, 1.1, 0.85, false));
  studyArt.position.set(-7.22, LEVEL1_Y + 1.65, -2.4);
  studyArt.rotation.y = Math.PI / 2;
  level1Group.add(studyArt);

  // Powder Room (North-Center)
  const powderVanity = trackFurniture(createVanity(m, false));
  powderVanity.position.set(-2.5, LEVEL1_Y + 0.02, -4.08);
  level1Group.add(powderVanity);

  const powderToilet = trackFurniture(createToilet(m));
  powderToilet.position.set(-3.0, LEVEL1_Y + 0.02, -3.1);
  powderToilet.rotation.y = Math.PI / 2;
  level1Group.add(powderToilet);

  // Foyer Entry Console & Mirror along Powder Room east wall facing +X (completely clear arrival hall!)
  const foyerConsole = trackFurniture(addBox(level1Group, 0.34, 0.04, 1.25, m.walnut, -1.26, LEVEL1_Y + 0.82, -3.15));
  addBox(foyerConsole, 0.28, 0.82, 0.04, m.matteBlackSteel, 0, -0.41, -0.52);
  addBox(foyerConsole, 0.28, 0.82, 0.04, m.matteBlackSteel, 0, -0.41, 0.52);
  const foyerArt = trackFurniture(createFramedArt(m, m.art3, 0.85, 0.85, true));
  foyerArt.position.set(-1.42, LEVEL1_Y + 1.62, -3.15);
  foyerArt.rotation.y = Math.PI / 2;
  level1Group.add(foyerArt);

  // =========================================================================
  // 3. LEVEL 2 — UPPER FLOOR (floor top Y = 3.64, ceiling Y = 6.64)
  // =========================================================================
  const l2H = LEVEL2_CEIL - LEVEL2_Y; // 3.0m
  const l2Mid = LEVEL2_Y + l2H / 2;
  const slabT = 0.2;

  // Non-overlapping exact floor slab rectangles around double-height central atrium!
  // 1. West Wing (Primary Suite & Ensuite) X:[-8.4, -1.6], Z:[-4.6, 5.2]
  addBox(level2Group, 6.8, slabT, 9.8, m.concrete, -5.0, LEVEL2_Y - slabT / 2, 0.3);
  addBox(level2Group, 6.32, 0.025, 5.2, m.oakFloor, -4.96, LEVEL2_Y + 0.012, 2.38, false, true);
  addBox(level2Group, 6.32, 0.025, 4.1, m.bathTile, -4.96, LEVEL2_Y + 0.012, -2.32, false, true);
  // 2. Center Gallery Bridge X:[-1.6, 2.8], Z:[-0.60, 0.95] — full open double-height stairwell void Z:[-4.18, -0.60]!
  addBox(level2Group, 4.4, slabT, 1.55, m.concrete, 0.6, LEVEL2_Y - slabT / 2, 0.175);
  addBox(level2Group, 4.4, 0.025, 1.53, m.oakFloor, 0.6, LEVEL2_Y + 0.012, 0.175, false, true);
  // 3. East Wing (Second Bedroom & Reading Lounge) X:[2.8, 7.5], Z:[-4.6, 5.2]
  addBox(level2Group, 4.7, slabT, 9.8, m.concrete, 5.15, LEVEL2_Y - slabT / 2, 0.3);
  addBox(level2Group, 4.38, 0.025, 9.38, m.oakFloor, 5.1, LEVEL2_Y + 0.012, 0.3, false, true);
  // 4. North Stair Cap Strip X:[-1.6, 2.8], Z:[-4.6, -4.18]
  addBox(level2Group, 4.4, slabT, 0.42, m.concrete, 0.6, LEVEL2_Y - slabT / 2, -4.39);
  // 5. South Cantilevered Balcony Bridge X:[-1.6, 2.8], Z:[4.3, 5.2]
  addBox(level2Group, 4.4, slabT, 0.9, m.concrete, 0.6, LEVEL2_Y - slabT / 2, 4.75);
  addBox(level2Group, 4.4, 0.022, 0.88, m.travertine, 0.6, LEVEL2_Y + 0.011, 4.75, false, true);

  // Exterior Architectural Cladding Level 2 (Warm vertical cedar on cantilevered west wing + crisp white plaster)
  // West Wall (cantilevered at X = -8.28)
  addBox(level2Group, 0.24, l2H, 4.6, m.cedar, -8.28, l2Mid, -2.3);
  addBox(level2Group, 0.24, l2H, 1.0, m.cedar, -8.28, l2Mid, 4.7);
  addGlassWall(level2Group, glazingObjects, m, {
    axis: 'z',
    pos: -8.28,
    start: 0.0,
    end: 4.2,
    yBottom: LEVEL2_Y,
    height: l2H,
    mullions: 3,
  });

  // North Wall
  addBox(level2Group, 7.6, l2H, 0.24, m.plaster, -4.6, l2Mid, -4.48);
  addBox(level2Group, 5.2, l2H, 0.24, m.plaster, 4.9, l2Mid, -4.48);
  // Skylit clerestory window over stair north wall
  addBox(level2Group, 3.1, 0.9, 0.24, m.plaster, 0.75, LEVEL2_Y + 0.45, -4.48);
  addBox(level2Group, 3.1, 0.36, 0.24, m.plaster, 0.75, LEVEL2_CEIL - 0.18, -4.48);
  addGlassWall(level2Group, glazingObjects, m, {
    axis: 'x',
    pos: -4.48,
    start: -0.8,
    end: 2.3,
    yBottom: LEVEL2_Y + 0.9,
    height: 1.74,
    mullions: 2,
  });

  // East Wall
  addBox(level2Group, 0.24, l2H, 4.8, m.plaster, 7.38, l2Mid, -2.2);
  addBox(level2Group, 0.24, l2H, 1.1, m.cedar, 7.38, l2Mid, 4.65);
  addGlassWall(level2Group, glazingObjects, m, {
    axis: 'z',
    pos: 7.38,
    start: 0.2,
    end: 4.1,
    yBottom: LEVEL2_Y,
    height: l2H,
    mullions: 3,
  });

  // South Facade Level 2 (cantilevered bold frame overlooking pool!)
  addBox(level2Group, 1.0, l2H, 0.24, m.cedar, -7.9, l2Mid, 5.08);
  addBox(level2Group, 0.9, l2H, 0.24, m.cedar, 7.05, l2Mid, 5.08);
  // Clean interior matte-white plaster ceilings (strictly offset below concrete slab — ZERO Z-fighting!)
  addBox(level2Group, 5.76, 0.03, 8.92, m.plaster, -4.5, LEVEL2_Y - slabT - 0.025, 0.0, false, true);
  addBox(level2Group, 4.56, 0.03, 8.92, m.plaster, 5.08, LEVEL2_Y - slabT - 0.025, 0.0, false, true);
  // Warm cedar soffit ONLY on exterior cantilevered overhangs (NEVER protruding inside Living Room ceiling!)
  addBox(level2Group, 0.98, 0.035, 9.72, m.cedar, -7.89, LEVEL2_Y - slabT - 0.025, 0.3, false, true);
  addBox(level2Group, 5.78, 0.035, 0.68, m.cedar, -4.51, LEVEL2_Y - slabT - 0.025, 4.84, false, true);
  addBox(level2Group, 4.66, 0.035, 0.68, m.cedar, 5.15, LEVEL2_Y - slabT - 0.025, 4.84, false, true);
  addSoffitDownlights(level2Group, m, [
    [-7.6, LEVEL2_Y - slabT - 0.045, 4.9],
    [-4.8, LEVEL2_Y - slabT - 0.045, 4.9],
    [-2.2, LEVEL2_Y - slabT - 0.045, 4.9],
    [0.6, LEVEL2_Y - slabT - 0.045, 4.82],
    [4.6, LEVEL2_Y - slabT - 0.045, 4.9],
    [6.6, LEVEL2_Y - slabT - 0.045, 4.9],
  ]);

  // Vertical cedar brise-soleil privacy louver screen on West cantilevered facade
  addLouverScreen(level2Group, m, {
    axis: 'z',
    x: -8.46,
    yBottom: LEVEL2_Y,
    z: 1.9,
    length: 2.35,
    height: l2H - 0.08,
  });

  // Primary bedroom south floor-to-ceiling sliding glazing w/ curtains & transoms
  addGlassWall(level2Group, glazingObjects, m, {
    axis: 'x',
    pos: 5.08,
    start: -7.4,
    end: -1.65,
    yBottom: LEVEL2_Y,
    height: l2H,
    mullions: 4,
    withHandles: true,
    withTransom: true,
    withCurtains: true,
  });
  // Reading lounge south floor-to-ceiling glazing
  addGlassWall(level2Group, glazingObjects, m, {
    axis: 'x',
    pos: 5.08,
    start: 2.85,
    end: 6.6,
    yBottom: LEVEL2_Y,
    height: l2H,
    mullions: 3,
    withTransom: true,
    withCurtains: true,
  });
  // Center bridge balcony glass balustrade
  addGlassRailing(level2Group, glazingObjects, m, -1.6, 5.1, 2.8, 5.1, LEVEL2_Y);

  // Atrium & Stairwell Frameless Glass Balustrades (ONLY along true open drop edges; stair top arrival X:[1.50..2.78] stays OPEN!)
  addGlassRailing(level2Group, glazingObjects, m, -1.55, 0.91, 2.75, 0.91, LEVEL2_Y);
  addGlassRailing(level2Group, glazingObjects, m, -1.55, -0.56, 1.48, -0.56, LEVEL2_Y);
  addGlassRailing(level2Group, glazingObjects, m, 2.82, -4.16, 2.82, -0.58, LEVEL2_Y);

  // Interior Partitions Level 2
  // Primary Suite / Ensuite dividing wall with framed doorway X:[-3.27, -2.28]
  addBox(level2Group, 4.9, l2H, 0.14, m.plaster, -5.72, l2Mid, -0.28);
  addBox(level2Group, 0.56, l2H, 0.14, m.plaster, -2.0, l2Mid, -0.28);
  addBox(level2Group, 0.99, l2H - 2.2, 0.14, m.plaster, -2.775, LEVEL2_Y + 2.2 + (l2H - 2.2) / 2, -0.28);
  addBox(level2Group, 0.045, 2.2, 0.17, m.bronzeMetal, -3.26, LEVEL2_Y + 1.1, -0.28);
  addBox(level2Group, 0.045, 2.2, 0.17, m.bronzeMetal, -2.29, LEVEL2_Y + 1.1, -0.28);
  addBox(level2Group, 1.02, 0.05, 0.17, m.bronzeMetal, -2.775, LEVEL2_Y + 2.2, -0.28);
  const ensuiteDoor = new THREE.Group();
  ensuiteDoor.position.set(-2.31, LEVEL2_Y, -0.28);
  ensuiteDoor.rotation.y = -0.52;
  addBox(ensuiteDoor, 0.88, 2.16, 0.05, m.oakFurniture, -0.44, 1.08, 0);
  addBox(ensuiteDoor, 0.11, 0.025, 0.1, m.brushedBrass, -0.76, 1.02, 0);
  level2Group.add(ensuiteDoor);

  // Primary Wing east gallery wall with genuine framed doorway Z:[-0.20, +0.80] onto Gallery Bridge!
  addBox(level2Group, 0.14, l2H, 4.25, m.plaster, -1.66, l2Mid, -2.325);
  addBox(level2Group, 0.14, l2H, 4.3, m.plaster, -1.66, l2Mid, 2.95);
  addBox(level2Group, 0.14, l2H - 2.22, 1.0, m.plaster, -1.66, LEVEL2_Y + 2.22 + (l2H - 2.22) / 2, 0.3);
  addBox(level2Group, 0.17, 2.22, 0.045, m.bronzeMetal, -1.66, LEVEL2_Y + 1.11, -0.19);
  addBox(level2Group, 0.17, 2.22, 0.045, m.bronzeMetal, -1.66, LEVEL2_Y + 1.11, 0.79);
  addBox(level2Group, 0.17, 0.05, 1.04, m.bronzeMetal, -1.66, LEVEL2_Y + 2.22, 0.3);
  const primaryDoor = new THREE.Group();
  primaryDoor.position.set(-1.66, LEVEL2_Y, -0.16);
  primaryDoor.rotation.y = -0.56;
  addBox(primaryDoor, 0.05, 2.18, 0.9, m.oakFurniture, 0, 1.09, 0.45);
  addBox(primaryDoor, 0.1, 0.025, 0.11, m.brushedBrass, 0, 1.02, 0.78);
  level2Group.add(primaryDoor);

  // East Wing corridor wall with framed doorway X:[2.95, 3.91] connecting Guest Bedroom & Reading Lounge
  addBox(level2Group, 0.14, l2H, 0.14, m.plaster, 2.88, l2Mid, 0.46);
  addBox(level2Group, 3.37, l2H, 0.14, m.plaster, 5.595, l2Mid, 0.46);
  addBox(level2Group, 0.96, l2H - 2.22, 0.14, m.plaster, 3.43, LEVEL2_Y + 2.22 + (l2H - 2.22) / 2, 0.46);
  addBox(level2Group, 0.045, 2.22, 0.17, m.bronzeMetal, 2.96, LEVEL2_Y + 1.11, 0.46);
  addBox(level2Group, 0.045, 2.22, 0.17, m.bronzeMetal, 3.9, LEVEL2_Y + 1.11, 0.46);
  addBox(level2Group, 1.0, 0.05, 0.17, m.bronzeMetal, 3.43, LEVEL2_Y + 2.22, 0.46);
  const guestDoor = new THREE.Group();
  guestDoor.position.set(2.99, LEVEL2_Y, 0.46);
  guestDoor.rotation.y = 0.56;
  addBox(guestDoor, 0.86, 2.18, 0.05, m.oakFurniture, 0.43, 1.09, 0);
  addBox(guestDoor, 0.11, 0.025, 0.1, m.brushedBrass, 0.74, 1.02, 0);
  level2Group.add(guestDoor);

  // Walk-in glass rain shower screen inside Ensuite
  const showerPane = addBox(level2Group, 0.024, 2.3, 1.55, m.glass, -6.65, LEVEL2_Y + 1.15, -3.6, false, false);
  showerPane.renderOrder = 3;
  glazingObjects.push(showerPane);

  // ---- LEVEL 2 FURNITURE & FIXTURES ----
  // Primary Bedroom Suite (SW) — centered on solid north wall X:[-8.17, -3.27]
  const bedRug = trackFurniture(addBox(level2Group, 3.6, 0.02, 3.2, m.rugBed, -5.3, LEVEL2_Y + 0.025, 2.25, false, true));
  bedRug.name = 'primary-rug';

  addWoodSlatFeatureWall(level2Group, m, {
    axis: 'x',
    x: -5.3,
    yBottom: LEVEL2_Y,
    z: -0.2,
    length: 3.6,
    height: l2H - 0.08,
  });

  const primaryBed = trackFurniture(createBedSuite(m, true));
  primaryBed.position.set(-5.3, LEVEL2_Y + 0.02, 1.02);
  level2Group.add(primaryBed);

  const bedArt = trackFurniture(createFramedArt(m, m.art2, 1.35, 0.95, true));
  bedArt.position.set(-5.3, LEVEL2_Y + 1.85, -0.14);
  level2Group.add(bedArt);

  const primaryCove = new THREE.Group();
  primaryCove.position.set(-4.95, 0, 2.35);
  addCoveCeilingFrame(primaryCove, m, 5.8, 4.8, LEVEL2_CEIL - 0.04);
  level2Group.add(primaryCove);

  const bedLamp = trackFurniture(createFloorLamp(m));
  bedLamp.position.set(-2.6, LEVEL2_Y + 0.02, 3.8);
  level2Group.add(bedLamp);

  const bedPlant = trackFurniture(createPlanter(m, 1.05));
  bedPlant.position.set(-7.35, LEVEL2_Y + 0.02, 4.25);
  level2Group.add(bedPlant);

  // Ensuite Bathroom & Walk-in Closet (NW)
  const tub = trackFurniture(createSoakingTub(m));
  tub.position.set(-5.15, LEVEL2_Y + 0.02, -3.5);
  tub.rotation.y = Math.PI / 2;
  level2Group.add(tub);

  const vanity = trackFurniture(createVanity(m, true));
  vanity.position.set(-4.75, LEVEL2_Y + 0.02, -0.68);
  vanity.rotation.y = Math.PI;
  level2Group.add(vanity);

  const ensuiteToilet = trackFurniture(createToilet(m));
  ensuiteToilet.position.set(-7.65, LEVEL2_Y + 0.02, -1.6);
  ensuiteToilet.rotation.y = Math.PI / 2;
  level2Group.add(ensuiteToilet);

  // Rain shower brass column inside glass screen
  const showerColumn = trackFurniture(addBox(level2Group, 0.04, 2.25, 0.04, m.brushedBrass, -7.85, LEVEL2_Y + 1.15, -3.55));
  addBox(showerColumn, 0.34, 0.025, 0.24, m.brushedBrass, 0.16, 1.08, 0);

  // Built-in walnut wardrobe bank along east side of ensuite
  const wardrobe = trackFurniture(addBox(level2Group, 0.65, 2.4, 2.8, m.walnut, -2.18, LEVEL2_Y + 1.2, -2.9));
  addBox(wardrobe, 0.015, 2.36, 0.02, m.matteBlackSteel, -0.33, 0, -0.46, false, false);
  addBox(wardrobe, 0.015, 2.36, 0.02, m.matteBlackSteel, -0.33, 0, 0.46, false, false);

  // Guest Bedroom / Studio (NE)
  const guestBed = trackFurniture(createBedSuite(m, false));
  guestBed.position.set(5.65, LEVEL2_Y + 0.02, -2.6);
  guestBed.rotation.y = -Math.PI / 2;
  level2Group.add(guestBed);

  const guestDesk = trackFurniture(createDeskSetup(m));
  guestDesk.position.set(5.1, LEVEL2_Y + 0.02, -0.18);
  guestDesk.rotation.y = Math.PI;
  level2Group.add(guestDesk);

  // Reading Lounge (SE)
  const loungeRug = trackFurniture(addBox(level2Group, 3.0, 0.02, 2.8, m.rugLiving, 5.25, LEVEL2_Y + 0.025, 2.75, false, true));
  loungeRug.name = 'lounge-rug';

  const loungeChair = trackFurniture(createLoungeChair(m));
  loungeChair.position.set(4.8, LEVEL2_Y + 0.02, 2.35);
  loungeChair.rotation.y = 0.65;
  level2Group.add(loungeChair);

  const loungeShelf = trackFurniture(createBookshelf(m, 2.0, 2.35));
  loungeShelf.position.set(5.35, LEVEL2_Y + 0.02, 0.72);
  level2Group.add(loungeShelf);

  const loungeLamp = trackFurniture(createFloorLamp(m));
  loungeLamp.position.set(6.35, LEVEL2_Y + 0.02, 1.5);
  level2Group.add(loungeLamp);

  const loungePlant = trackFurniture(createPlanter(m, 1.1));
  loungePlant.position.set(6.55, LEVEL2_Y + 0.02, 4.1);
  level2Group.add(loungePlant);

  // =========================================================================
  // 4. CANTILEVERED ROOF, ARCHITECTURAL SKYLIGHT & SOLAR ARRAY
  // =========================================================================
  const roofH = ROOF_TOP_Y - ROOF_BASE_Y; // 0.42m
  const roofMid = ROOF_BASE_Y + roofH / 2;
  // Build roof slab around central skylight void X:[-1.4, 2.6], Z:[-3.4, 2.6]
  // West overhang X:[-9.1, -1.4], Z:[-5.4, 5.95]
  addBox(roofGroup, 7.7, roofH, 11.35, m.roofMembrane, -5.25, roofMid, 0.275);
  // East overhang X:[2.6, 8.2], Z:[-5.4, 5.95]
  addBox(roofGroup, 5.6, roofH, 11.35, m.roofMembrane, 5.4, roofMid, 0.275);
  // North skylight header X:[-1.4, 2.6], Z:[-5.4, -3.4]
  addBox(roofGroup, 4.0, roofH, 2.0, m.roofMembrane, 0.6, roofMid, -4.4);
  // South skylight header X:[-1.4, 2.6], Z:[2.6, 5.95]
  addBox(roofGroup, 4.0, roofH, 3.35, m.roofMembrane, 0.6, roofMid, 4.275);

  // Clean interior matte-white plaster ceilings (strictly offset below roof slab — ZERO Z-fighting!)
  addBox(roofGroup, 6.76, 0.03, 9.32, m.plaster, -4.78, ROOF_BASE_Y - 0.025, 0.3, false, true);
  addBox(roofGroup, 4.66, 0.03, 9.32, m.plaster, 4.93, ROOF_BASE_Y - 0.025, 0.3, false, true);
  addBox(roofGroup, 4.0, 0.03, 0.96, m.plaster, 0.6, ROOF_BASE_Y - 0.025, -3.88, false, true);
  addBox(roofGroup, 4.0, 0.03, 2.36, m.plaster, 0.6, ROOF_BASE_Y - 0.025, 3.78, false, true);
  // Warm cedar soffit ONLY on exterior cantilevered roof eaves (never bleeding inside bedrooms/lounge!)
  addBox(roofGroup, 0.84, 0.03, 11.15, m.cedar, -8.58, ROOF_BASE_Y - 0.025, 0.275, false, true);
  addBox(roofGroup, 0.84, 0.03, 11.15, m.cedar, 7.68, ROOF_BASE_Y - 0.025, 0.275, false, true);
  addBox(roofGroup, 15.42, 0.03, 0.94, m.cedar, -0.45, ROOF_BASE_Y - 0.025, -4.83, false, true);
  addBox(roofGroup, 15.42, 0.03, 0.89, m.cedar, -0.45, ROOF_BASE_Y - 0.025, 5.405, false, true);
  addSoffitDownlights(roofGroup, m, [
    [-7.8, ROOF_BASE_Y - 0.045, 5.55],
    [-4.2, ROOF_BASE_Y - 0.045, 5.55],
    [0.6, ROOF_BASE_Y - 0.045, 5.55],
    [4.4, ROOF_BASE_Y - 0.045, 5.55],
    [7.2, ROOF_BASE_Y - 0.045, 5.55],
  ]);

  // Raised architectural parapet walls + dark bronze coping caps
  addBox(roofGroup, 17.34, 0.42, 0.24, m.concrete, -0.45, ROOF_TOP_Y + 0.21, 5.84);
  addBox(roofGroup, 17.34, 0.42, 0.24, m.concrete, -0.45, ROOF_TOP_Y + 0.21, -5.29);
  addBox(roofGroup, 0.24, 0.42, 10.9, m.concrete, -9.0, ROOF_TOP_Y + 0.21, 0.275);
  addBox(roofGroup, 0.24, 0.42, 10.9, m.concrete, 8.1, ROOF_TOP_Y + 0.21, 0.275);

  addBox(roofGroup, 17.46, 0.08, 0.34, m.bronzeMetal, -0.45, ROOF_TOP_Y + 0.44, 5.84);
  addBox(roofGroup, 17.46, 0.08, 0.34, m.bronzeMetal, -0.45, ROOF_TOP_Y + 0.44, -5.29);
  addBox(roofGroup, 0.34, 0.08, 11.46, m.bronzeMetal, -9.0, ROOF_TOP_Y + 0.44, 0.275);
  addBox(roofGroup, 0.34, 0.08, 11.46, m.bronzeMetal, 8.1, ROOF_TOP_Y + 0.44, 0.275);
  // Standing-seam expansion joint flashings along metal parapet copings
  addParapetCopingJoints(roofGroup, m, { axis: 'x', pos: 5.84, start: -9.0, end: 8.1, yTop: ROOF_TOP_Y + 0.44 });
  addParapetCopingJoints(roofGroup, m, { axis: 'x', pos: -5.29, start: -9.0, end: 8.1, yTop: ROOF_TOP_Y + 0.44 });
  addParapetCopingJoints(roofGroup, m, { axis: 'z', pos: -9.0, start: -5.29, end: 5.84, yTop: ROOF_TOP_Y + 0.44 });
  addParapetCopingJoints(roofGroup, m, { axis: 'z', pos: 8.1, start: -5.29, end: 5.84, yTop: ROOF_TOP_Y + 0.44 });

  // Rooftop timber lounge deck & architectural planters on East roof terrace
  addBox(roofGroup, 4.4, 0.08, 6.2, m.oakFurniture, 5.2, ROOF_TOP_Y + 0.04, 1.4, false, true);
  const roofPl1 = createPlanter(m, 1.05);
  roofPl1.position.set(6.9, ROOF_TOP_Y + 0.08, 4.1);
  roofGroup.add(roofPl1);
  const roofPl2 = createPlanter(m, 0.92);
  roofPl2.position.set(-7.6, ROOF_TOP_Y + 0.02, 4.3);
  roofGroup.add(roofPl2);

  // Skylight frame & bronze mullions (lets crisp sunbeams illuminate atrium & stairs!)
  const skyGroup = new THREE.Group();
  addBox(skyGroup, 4.18, 0.16, 0.14, m.bronzeMetal, 0.6, ROOF_TOP_Y + 0.08, -3.42);
  addBox(skyGroup, 4.18, 0.16, 0.14, m.bronzeMetal, 0.6, ROOF_TOP_Y + 0.08, 2.62);
  addBox(skyGroup, 0.14, 0.16, 6.18, m.bronzeMetal, -1.42, ROOF_TOP_Y + 0.08, -0.4);
  addBox(skyGroup, 0.14, 0.16, 6.18, m.bronzeMetal, 2.62, ROOF_TOP_Y + 0.08, -0.4);
  for (const sz of [-1.9, -0.4, 1.1]) {
    addBox(skyGroup, 4.0, 0.08, 0.06, m.bronzeMetal, 0.6, ROOF_TOP_Y + 0.08, sz);
  }
  const skyGlass = addBox(skyGroup, 3.94, 0.028, 5.94, m.glass, 0.6, ROOF_TOP_Y + 0.11, -0.4, false, false);
  skyGlass.renderOrder = 4;
  roofGroup.add(skyGroup);
  glazingObjects.push(skyGlass);

  // Architectural chimney flue directly over fireplace
  addBox(roofGroup, 0.72, 1.25, 0.72, m.concrete, -7.18, ROOF_TOP_Y + 0.625, 2.0);
  addBox(roofGroup, 0.84, 0.06, 0.84, m.matteBlackSteel, -7.18, ROOF_TOP_Y + 1.26, 2.0);

  // Sleek monocrystalline solar array on rear west roof section
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const panel = addBox(
        roofGroup,
        1.75,
        0.05,
        1.15,
        m.solarPanel,
        -7.2 + col * 1.98,
        ROOF_TOP_Y + 0.14,
        -3.8 + row * 1.5
      );
      panel.rotation.x = 0.14;
    }
  }

  // =========================================================================
  // 5. INTERIOR PRACTICAL POINT LIGHTS (Dimmer & Toggle Controlled)
  // =========================================================================
  const lightSpecs: Array<[number, number, number, number, number, THREE.Object3D]> = [
    // Level 1 warm practical lighting
    [-4.3, 2.75, 1.9, 0xffd29a, 14, level1Group], // Living room
    [0.65, 3.1, 2.15, 0xffca80, 16, level1Group], // Dining pendant pool
    [5.2, 2.75, 0.1, 0xffe0b2, 16, level1Group], // Kitchen island
    [0.4, 2.9, -2.5, 0xffd7a0, 11, level1Group], // Stair foyer
    [-5.3, 2.65, -2.5, 0xffcf94, 10, level1Group], // Study
    // Level 2 warm practical lighting
    [-5.0, 5.95, 2.1, 0xffcf94, 14, level2Group], // Primary bedroom
    [-5.2, 5.95, -2.4, 0xffe6c4, 12, level2Group], // Ensuite bath
    [5.0, 5.95, -2.2, 0xffd49e, 10, level2Group], // Guest bedroom
    [5.1, 5.95, 2.6, 0xffcf92, 12, level2Group], // Reading lounge
  ];
  for (const [lx, ly, lz, color, intensity, parent] of lightSpecs) {
    const pl = new THREE.PointLight(color, intensity, 14, 1.6);
    pl.position.set(lx, ly, lz);
    parent.add(pl);
    interiorPointLights.push(pl);
  }

  // Subtle turquoise pool bounce glow at dusk/night
  const poolLight = new THREE.PointLight(0x4ad5eb, 6, 12, 1.5);
  poolLight.position.set(-0.5, 0.85, 10.0);
  siteGroup.add(poolLight);

  // =========================================================================
  // 6. INVISIBLE ROOM SELECTION PROXIES (Layer 1 for cheap raycasting)
  // =========================================================================
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  for (const room of ROOMS) {
    if (!room.planRect) continue;
    const [x1, z1, x2, z2] = room.planRect;
    const baseY = room.level === 2 ? LEVEL2_Y : LEVEL1_Y;
    const h = room.level === 2 ? 2.6 : 2.8;
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(x2 - x1, h, z2 - z1),
      proxyMat
    );
    proxy.position.set((x1 + x2) / 2, baseY + h / 2, (z1 + z2) / 2);
    proxy.userData = { roomId: room.id, level: room.level };
    proxy.layers.set(1);
    roomProxyGroup.add(proxy);
  }

  // =========================================================================
  // 7. WORLD-SCALE METRIC UV NORMALIZATION (Zero Texture Stretching!)
  // =========================================================================
  const tileSizeByMat = new Map<THREE.Material, number>([
    [m.oakFloor, 2.6],
    [m.oakFurniture, 2.0],
    [m.walnut, 1.8],
    [m.concrete, 3.6],
    [m.basaltPlinth, 1.8],
    [m.travertine, 2.4],
    [m.plaster, 3.2],
    [m.plasterDark, 3.2],
    [m.cedar, 2.1],
    [m.marble, 2.4],
    [m.bathTile, 2.0],
    [m.roofMembrane, 2.6],
    [m.grass, 4.4],
  ]);

  const applyWorldBoxUVs = (group: THREE.Object3D) => {
    group.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mat = Array.isArray(mesh.material) ? undefined : mesh.material;
      if (!mat) return;
      const tileSize = tileSizeByMat.get(mat);
      if (!tileSize) return;
      if (!(mesh.geometry instanceof THREE.BoxGeometry)) return;

      const geo = mesh.geometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const norm = geo.attributes.normal as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      if (!pos || !norm || !uv) return;

      // Offset slightly by mesh position so adjacent walls/slabs feel organic
      const ox = mesh.position.x * 0.25;
      const oz = mesh.position.z * 0.25;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i) + ox;
        const py = pos.getY(i);
        const pz = pos.getZ(i) + oz;
        const nx = Math.abs(norm.getX(i));
        const ny = Math.abs(norm.getY(i));
        if (ny > 0.5) {
          uv.setXY(i, px / tileSize, pz / tileSize);
        } else if (nx > 0.5) {
          uv.setXY(i, pz / tileSize, py / tileSize);
        } else {
          uv.setXY(i, px / tileSize, py / tileSize);
        }
      }
      uv.needsUpdate = true;
    });
  };

  applyWorldBoxUVs(siteGroup);
  applyWorldBoxUVs(level1Group);
  applyWorldBoxUVs(level2Group);
  applyWorldBoxUVs(roofGroup);

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
      }
    });
    proxyMat.dispose();
  };

  return {
    root,
    siteGroup,
    level1Group,
    level2Group,
    roofGroup,
    glazingObjects,
    furnitureObjects,
    roomProxyGroup,
    waterMesh,
    interiorPointLights,
    poolLight,
    dispose,
  };
}
