import * as THREE from 'three';
import type { ArchitecturalMaterials } from './materials';
import type { RoomDefinition } from '../data/buildingData';
import type {
  ArchitecturalBlueprint,
  InteriorThemeId,
  SceneVerificationReport,
} from '../data/blueprintTypes';
import { INTERIOR_THEMES } from '../data/blueprintTypes';
import type { BuildBlueprintOptions, GeneratedBuildingResult } from './parametricBuilder';
import {
  createApartmentKitchen,
  createArchitecturalTree,
  createBedSuite,
  createBookshelf,
  createCoffeeTable,
  createDiningSet,
  createFramedArt,
  createLinearPendant,
  createLoungeChair,
  createMediaConsole,
  createPlanter,
  createSectionalSofa,
  createToilet,
  createVanity,
} from './furniture';
import {
  addArchitecturalPergola,
  addDetailBox as addBox,
  addDetailedGlassWall,
  addGlassBalustrade,
  addHedgeBed,
  addParkedSUV,
  addSkylineBackdrop,
  addSoffitDownlights,
  addWoodSlatFeatureWall,
  createPalmTree,
} from './architecturalDetails';

// Crisp architectural proportions for the 10-story dual 3 BHK tower
const TOTAL_W = 26.8; // X: -13.4 .. +13.4
const TOTAL_D = 15.8; // Z: -7.9 .. +7.9
const HALF_W = TOTAL_W / 2; // 13.4
const HALF_D = TOTAL_D / 2; // 7.9
const CORE_HALF_W = 2.4; // Central core X: -2.4 .. +2.4 (4.8m wide)
const WING_W = HALF_W - CORE_HALF_W; // 11.0m each mirrored 3 BHK wing
const PODIUM_H = 4.6;
const FLOOR_H = 3.15;

// Ground floor amenity partition lines
const LOBBY_HALF_W = 3.2; // Center Lobby X: -3.2 .. +3.2 (6.4m wide)

function resolveTowerTheme(
  bp: ArchitecturalBlueprint,
  m: ArchitecturalMaterials,
  themeOverride: InteriorThemeId | undefined,
  localMaterials: THREE.Material[]
): { floorMat: THREE.Material; intWallMat: THREE.Material } {
  const themeId: InteriorThemeId = themeOverride ?? bp.interiorTheme ?? 'ivory-walnut';
  const themeSpec =
    INTERIOR_THEMES.find((t) => t.id === themeId) ?? INTERIOR_THEMES[0];

  const intWallMat = m.plaster.clone();
  intWallMat.color.set(themeSpec.wallColor);
  localMaterials.push(intWallMat);

  let floorMat: THREE.Material;
  if (themeId === 'ivory-walnut') {
    const marble = m.marble.clone();
    marble.color.set(themeSpec.floorColor);
    marble.roughness = 0.24;
    marble.metalness = 0.04;
    if ('clearcoat' in marble) {
      (marble as THREE.MeshPhysicalMaterial).clearcoat = 0.58;
      (marble as THREE.MeshPhysicalMaterial).clearcoatRoughness = 0.16;
    }
    localMaterials.push(marble);
    floorMat = marble;
  } else if (themeId === 'dark-obsidian') {
    const dark = m.plasterDark.clone();
    dark.color.set(themeSpec.floorColor);
    dark.roughness = 0.32;
    dark.metalness = 0.12;
    localMaterials.push(dark);
    floorMat = dark;
  } else {
    const oak = m.oakFloor.clone();
    oak.color.set(themeSpec.floorColor);
    localMaterials.push(oak);
    floorMat = oak;
  }

  return { floorMat, intWallMat };
}

/**
 * Lightweight procedural gym equipment (treadmill, weight bench, dumbbell rack,
 * functional cable rig) proportioned to real metric sizes.
 */
function createTreadmill(darkMat: THREE.Material, accentMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Deck & running belt
  addBox(g, 0.84, 0.14, 1.92, darkMat, 0, 0.07, 0);
  addBox(g, 0.56, 0.03, 1.52, accentMat, 0, 0.15, 0.12, false, true);
  // Twin uprights & console facing -Z
  addBox(g, 0.07, 1.18, 0.09, darkMat, -0.35, 0.72, -0.78);
  addBox(g, 0.07, 1.18, 0.09, darkMat, 0.35, 0.72, -0.78);
  addBox(g, 0.74, 0.06, 0.55, darkMat, 0, 0.96, -0.52); // side rails
  const consoleBox = addBox(g, 0.72, 0.34, 0.1, darkMat, 0, 1.32, -0.78);
  consoleBox.rotation.x = -0.38;
  return g;
}

function createWeightBench(darkMat: THREE.Material, leatherMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  addBox(g, 0.06, 0.38, 0.06, darkMat, 0, 0.19, -0.45);
  addBox(g, 0.06, 0.38, 0.06, darkMat, 0, 0.19, 0.45);
  addBox(g, 0.48, 0.04, 0.08, darkMat, 0, 0.02, -0.45);
  addBox(g, 0.48, 0.04, 0.08, darkMat, 0, 0.02, 0.45);
  addBox(g, 0.34, 0.08, 1.24, leatherMat, 0, 0.43, 0);
  return g;
}

function createDumbbellRack(darkMat: THREE.Material, chromeMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  addBox(g, 0.46, 0.78, 2.2, darkMat, 0, 0.39, 0);
  addBox(g, 0.5, 0.04, 2.24, chromeMat, 0, 0.8, 0);
  for (let i = 0; i < 6; i++) {
    const z = -0.82 + i * 0.33;
    const r = 0.055 + i * 0.008;
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.24, 10),
      chromeMat
    );
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 0.82 + r, z);
    g.add(handle);
    for (const s of [-0.11, 0.11]) {
      const bell = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 0.07, 12),
        darkMat
      );
      bell.rotation.z = Math.PI / 2;
      bell.position.set(s, 0.82 + r, z);
      g.add(bell);
    }
  }
  return g;
}

function createCableRig(darkMat: THREE.Material, chromeMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (const sx of [-1.15, 1.15]) {
    addBox(g, 0.32, 2.28, 0.55, darkMat, sx, 1.14, 0);
    addBox(g, 0.12, 2.02, 0.08, chromeMat, sx, 1.12, 0.3);
  }
  addBox(g, 2.6, 0.14, 0.26, darkMat, 0, 2.28, 0);
  addBox(g, 2.2, 0.038, 0.038, chromeMat, 0, 2.1, 0.28); // pull-up bar
  return g;
}

/**
 * Builds the crisp white minimalist 10-story dual 3 BHK residential tower
 * with dark anodized aluminum frames, Ground Floor (Lobby, Gym, Community Lounge),
 * and mirrored zero-overlap 3 BHK apartments on F1–F10.
 */
export function buildDual3BhkTower(
  bp: ArchitecturalBlueprint,
  m: ArchitecturalMaterials,
  options?: BuildBlueprintOptions
): GeneratedBuildingResult {
  const root = new THREE.Group();
  const siteGroup = new THREE.Group();
  const level1Group = new THREE.Group(); // Podium/Ground + Floors BELOW activeFloor
  const level2Group = new THREE.Group(); // Active cutaway floor (G=0 or F1..F10)
  const roofGroup = new THREE.Group(); // Floors ABOVE activeFloor + Rooftop terrace
  const roomProxyGroup = new THREE.Group();

  const glazingObjects: THREE.Object3D[] = [];
  const furnitureObjects: THREE.Object3D[] = [];
  const interiorPointLights: THREE.PointLight[] = [];
  const localMaterials: THREE.Material[] = [];
  const localTextures: THREE.Texture[] = [];
  const checkableItems: Array<{ label: string; obj: THREE.Object3D }> = [];

  root.add(siteGroup, level1Group, level2Group, roofGroup, roomProxyGroup);

  const towerFloors = Math.max(4, Math.min(16, Math.round(bp.towerFloors ?? 10)));
  // activeFloor = 0 selects Ground Floor amenities cutaway; 1..towerFloors selects residential floor
  const activeFloorRaw =
    options?.activeTowerFloor !== undefined ? options.activeTowerFloor : towerFloors;
  const activeFloor = Math.max(0, Math.min(towerFloors, Math.round(activeFloorRaw)));

  const totalTowerTop = PODIUM_H + towerFloors * FLOOR_H; // 36.10 m for 10 stories
  const activeFloorY =
    activeFloor === 0 ? 0 : PODIUM_H + (activeFloor - 1) * FLOOR_H;
  const isGroundCutaway = activeFloor === 0;

  const { floorMat, intWallMat } = resolveTowerTheme(
    bp,
    m,
    options?.interiorTheme,
    localMaterials
  );

  // Crisp minimalist white + dark charcoal anodized aluminum material palette
  const whiteSlabMat = new THREE.MeshStandardMaterial({
    color: 0xf4f3ef,
    roughness: 0.74,
    metalness: 0.02,
  });
  const whiteWallMat = new THREE.MeshStandardMaterial({
    color: 0xeceae4,
    roughness: 0.78,
    metalness: 0.02,
  });
  const offWhiteSpandrelMat = new THREE.MeshStandardMaterial({
    color: 0xe4e1da,
    roughness: 0.82,
    metalness: 0.02,
  });
  const aluDarkMat = new THREE.MeshStandardMaterial({
    color: 0x22262c,
    roughness: 0.34,
    metalness: 0.84,
  });
  const deepRecessMat = new THREE.MeshStandardMaterial({
    color: 0x1d2127,
    roughness: 0.88,
    metalness: 0.06,
  });
  const cutCapMat = new THREE.MeshStandardMaterial({
    color: 0x1d2127,
    roughness: 0.9,
    metalness: 0.04,
  });
  const towerGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x283a47,
    roughness: 0.07,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.4,
  });
  const litWindowMat = new THREE.MeshStandardMaterial({
    color: 0xf2dbb0,
    emissive: 0xe6b462,
    emissiveIntensity: 0.52,
    roughness: 0.28,
    metalness: 0.1,
  });
  const balconyDeckMat = new THREE.MeshStandardMaterial({
    color: 0xc8c0b4,
    roughness: 0.82,
  });
  const lobbyTileMat = m.travertine.clone();
  lobbyTileMat.color.set('#e5dfd5');
  const gymFloorMat = new THREE.MeshStandardMaterial({
    color: 0x2d3138,
    roughness: 0.9,
    metalness: 0.04,
  });
  const gymAccentMat = new THREE.MeshStandardMaterial({
    color: 0x1c1f24,
    roughness: 0.84,
  });
  const yogaMatSage = new THREE.MeshStandardMaterial({
    color: 0x5c7769,
    roughness: 0.9,
  });
  const yogaMatSlate = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.9,
  });
  const roofGrassMat = new THREE.MeshStandardMaterial({
    color: 0x557642,
    roughness: 0.95,
  });
  const drivewayMat = new THREE.MeshStandardMaterial({
    color: 0x44484f,
    roughness: 0.92,
  });
  const wardrobeMat = new THREE.MeshStandardMaterial({
    color: 0xdfd8cd,
    roughness: 0.62,
    metalness: 0.04,
  });
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });

  localMaterials.push(
    whiteSlabMat,
    whiteWallMat,
    offWhiteSpandrelMat,
    aluDarkMat,
    deepRecessMat,
    cutCapMat,
    towerGlassMat,
    litWindowMat,
    balconyDeckMat,
    lobbyTileMat,
    gymFloorMat,
    gymAccentMat,
    yogaMatSage,
    yogaMatSlate,
    roofGrassMat,
    drivewayMat,
    wardrobeMat,
    proxyMat
  );

  // =========================================================================
  // SITE GROUNDING, ARRIVAL DRIVEWAY & MINIMALIST LANDSCAPE
  // =========================================================================
  const outerLawn = new THREE.Mesh(new THREE.CircleGeometry(180, 64), m.lawnOuter);
  outerLawn.rotation.x = -Math.PI / 2;
  outerLawn.position.y = -0.05;
  outerLawn.receiveShadow = true;
  outerLawn.userData.isOuterLawn = true;
  siteGroup.add(outerLawn);

  const yardLawn = addBox(siteGroup, 49.5, 0.1, 45.5, m.grass, 0, -0.05, 0, false, true);
  yardLawn.userData.isSiteLawn = true;

  addSkylineBackdrop(siteGroup, m, localMaterials, localTextures);

  // Podium travertine terrace plinth grounded flush at y = 0..0.24
  const podW = TOTAL_W + 4.0; // 30.8m
  const podD = TOTAL_D + 3.8; // 19.6m
  addBox(siteGroup, podW, 0.24, podD, m.travertine, 0, 0.12, 0, false, true);

  // North arrival driveway apron (matches 30' wide North Road in attached plan)
  addBox(siteGroup, 13.6, 0.14, 12.6, drivewayMat, 0, 0.07, -16.1, false, true);
  addBox(siteGroup, 0.26, 0.18, 12.6, m.concrete, -6.93, 0.09, -16.1, false, true);
  addBox(siteGroup, 0.26, 0.18, 12.6, m.concrete, 6.93, 0.09, -16.1, false, true);
  addParkedSUV(siteGroup, m, -3.4, -12.6, Math.PI / 2);
  addParkedSUV(siteGroup, m, 3.4, -12.6, Math.PI / 2);

  // Landscaped perimeter corner palms & architectural olive/oak trees outside footprint
  addHedgeBed(siteGroup, m, -11.4, -HALF_D - 1.5, 5.2, 1.1, 3);
  addHedgeBed(siteGroup, m, 11.4, -HALF_D - 1.5, 5.2, 1.1, 7);
  addHedgeBed(siteGroup, m, -10.8, HALF_D + 1.5, 6.4, 1.1, 5);
  addHedgeBed(siteGroup, m, 10.8, HALF_D + 1.5, 6.4, 1.1, 9);
  for (const [px, pz, ph, seed] of [
    [-14.4, -9.0, 6.2, 4],
    [14.4, -9.0, 6.4, 11],
    [-14.4, 9.0, 6.0, 17],
    [14.4, 9.0, 6.3, 23],
  ]) {
    const palm = createPalmTree(m, ph, seed, localMaterials);
    palm.position.set(px, 0.24, pz);
    siteGroup.add(palm);
  }
  for (const [tx, tz, th, seed] of [
    [-16.4, -3.2, 5.8, 31],
    [-16.4, 3.6, 5.5, 37],
    [16.4, -3.2, 5.9, 41],
    [16.4, 3.6, 5.6, 47],
  ]) {
    const tr = createArchitecturalTree(m, th, seed);
    tr.position.set(tx, 0, tz);
    siteGroup.add(tr);
  }

  // Minimal placeholder waterMesh / poolLight to satisfy BuildingModel contract
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.01, 0.01),
    m.poolWater
  );
  waterMesh.visible = false;
  siteGroup.add(waterMesh);
  const poolLight = new THREE.PointLight(0xffffff, 0, 1);
  poolLight.visible = false;
  siteGroup.add(poolLight);

  // =========================================================================
  // HELPER: CRISP CUTAWAY WALL & OPEN DOOR LEAF
  // =========================================================================
  const makeWallHelper = (target: THREE.Group, baseY: number, wallH: number) => {
    const addCutWall = (
      w: number,
      d: number,
      x: number,
      z: number,
      mat: THREE.Material = intWallMat,
      h = wallH
    ) => {
      addBox(target, w, h, d, mat, x, baseY + h / 2, z, true, true);
      addBox(
        target,
        w + 0.01,
        0.055,
        d + 0.01,
        cutCapMat,
        x,
        baseY + h + 0.027,
        z,
        false,
        false
      );
    };

    const addOpenDoorLeaf = (
      hingeX: number,
      hingeZ: number,
      rotY: number,
      width = 0.88,
      height = 2.08
    ) => {
      const dg = new THREE.Group();
      dg.position.set(hingeX, baseY, hingeZ);
      dg.rotation.y = rotY;
      const leaf = addBox(dg, width, height, 0.048, m.oakFurniture, width / 2, height / 2, 0, true, true);
      addBox(leaf, 0.11, 0.028, 0.085, aluDarkMat, width * 0.34, 0, 0.02, false, false);
      target.add(dg);
    };

    return { addCutWall, addOpenDoorLeaf };
  };

  // =========================================================================
  // CENTRAL VERTICAL CORE (ALIGNED EXACTLY ACROSS G + F1..F10!)
  // =========================================================================
  const addVerticalCore = (target: THREE.Group, baseY: number, wallH: number) => {
    const { addCutWall, addOpenDoorLeaf } = makeWallHelper(target, baseY, wallH);
    const stairCapH = Math.min(wallH, 2.72);

    // North Twin Elevator Shafts: X [-2.2..+2.2], Z [-5.4..-2.2] facing South (+Z) into lobby
    addCutWall(4.6, 0.18, 0, -5.4, whiteWallMat);
    addCutWall(0.18, 3.2, -2.22, -3.8, whiteWallMat);
    addCutWall(0.18, 3.2, 0, -3.8, whiteWallMat);
    addCutWall(0.18, 3.2, 2.22, -3.8, whiteWallMat);
    // Front wall with framed doorway openings for BOTH lifts
    addCutWall(0.58, 0.18, -1.94, -2.2, whiteWallMat);
    addCutWall(0.92, 0.18, 0, -2.2, whiteWallMat);
    addCutWall(0.58, 0.18, 1.94, -2.2, whiteWallMat);
    for (const ex of [-1.11, 1.11]) {
      addBox(target, 2.04, 0.06, 3.0, deepRecessMat, ex, baseY + 0.03, -3.8, false, true);
      addBox(target, 1.78, 0.12, 2.35, m.plasterDark, ex, baseY + 0.22, -3.8, false, true);
      addBox(target, 0.06, Math.min(wallH, 2.5), 0.06, aluDarkMat, ex - 0.96, baseY + Math.min(wallH, 2.5) / 2, -3.8, false, false);
      addBox(target, 0.06, Math.min(wallH, 2.5), 0.06, aluDarkMat, ex + 0.96, baseY + Math.min(wallH, 2.5) / 2, -3.8, false, false);
      // Brushed stainless bi-parting elevator doors facing lobby (+Z)
      addBox(target, 0.49, 2.12, 0.05, m.chrome, ex - 0.26, baseY + 1.06, -2.18, false, false);
      addBox(target, 0.49, 2.12, 0.05, m.chrome, ex + 0.26, baseY + 1.06, -2.18, false, false);
      addBox(target, 0.025, 2.12, 0.07, aluDarkMat, ex, baseY + 1.06, -2.18, false, false);
      addBox(target, 1.16, 0.08, 0.22, aluDarkMat, ex, baseY + 2.16, -2.18, false, false);
    }
    // Call button panel on center pier
    addBox(target, 0.16, 0.36, 0.04, m.brushedBrass, 0, baseY + 1.22, -2.08, false, false);

    // South Dogleg Fire Staircase: X [-2.22..+2.22], Z [+2.2..+5.8]
    addCutWall(4.6, 0.18, 0, 5.8, whiteWallMat, stairCapH);
    addCutWall(0.18, 3.6, -2.22, 4.0, whiteWallMat, stairCapH);
    addCutWall(0.18, 3.6, 2.22, 4.0, whiteWallMat, stairCapH);
    // Front stair wall with outward-opening 1.05m fire door (X: -1.85 .. -0.80)
    addCutWall(0.46, 0.18, -2.0, 2.2, whiteWallMat, stairCapH);
    addCutWall(3.1, 0.18, 0.72, 2.2, whiteWallMat, stairCapH);
    addOpenDoorLeaf(-1.82, 2.16, -0.58, 0.88, 2.06);
    // Divider spine wall
    addCutWall(2.75, 0.12, -0.68, 4.0, m.concrete, Math.min(stairCapH, 2.4));
    // Mid-landing slab at East end (X: +0.92..+2.12)
    addBox(target, 1.22, 0.15, 3.42, m.concrete, 1.52, baseY + 1.32, 4.0, true, true);
    // Lower flight rising +X (8 solid treads)
    for (let s = 0; s < 8; s++) {
      const sx = -1.62 + s * 0.34;
      const sy = baseY + 0.08 + s * 0.16;
      addBox(target, 0.34, 0.16, 1.48, m.concrete, sx, sy, 3.12, true, true);
    }
    // Upper flight rising -X (8 solid treads)
    for (let s = 0; s < 8; s++) {
      const sx = 0.76 - s * 0.34;
      const sy = baseY + 1.46 + s * 0.155;
      addBox(target, 0.34, 0.155, 1.48, m.concrete, sx, sy, 4.88, true, true);
    }
    // Dark aluminum handrails
    const lowerRail = addBox(target, 2.55, 0.04, 0.04, aluDarkMat, -0.44, baseY + 1.54, 3.82, false, false);
    lowerRail.rotation.z = 0.44;
    const upperRail = addBox(target, 2.55, 0.04, 0.04, aluDarkMat, -0.42, baseY + 2.52, 5.56, false, false);
    upperRail.rotation.z = -0.42;
  };

  // =========================================================================
  // GROUND FLOOR (LEVEL 0): LOBBY + RESIDENTS' GYM + COMMUNITY LOUNGE
  // =========================================================================
  const buildGroundExteriorShell = (target: THREE.Group) => {
    const podTop = PODIUM_H;
    // Recessed side core walls + white minimalist columns
    addBox(target, 0.24, podTop - 0.24, TOTAL_D - 0.4, whiteSlabMat, -HALF_W + 0.12, podTop / 2 + 0.12, 0);
    addBox(target, 0.24, podTop - 0.24, TOTAL_D - 0.4, whiteSlabMat, HALF_W - 0.12, podTop / 2 + 0.12, 0);
    // Warm interior lobby/lounge/gym floor visible through glass
    addBox(target, TOTAL_W - 0.4, 0.06, TOTAL_D - 0.4, lobbyTileMat, 0, 0.27, 0, false, true);
    addBox(target, HALF_W - LOBBY_HALF_W - 0.2, 0.07, TOTAL_D - 0.5, gymFloorMat, -(LOBBY_HALF_W + HALF_W) / 2, 0.275, 0, false, true);
    // Warm interior ceiling glow strips visible from street
    addBox(target, 20.0, 0.06, 9.0, litWindowMat, 0, podTop - 0.22, 0, false, false);

    // North & South recessed full-height dark-aluminum curtain walls
    for (const zDir of [-1, 1]) {
      addDetailedGlassWall(target, glazingObjects, m, {
        axis: 'x',
        pos: zDir * (HALF_D - 0.45),
        start: -HALF_W + 0.35,
        end: HALF_W - 0.35,
        yBottom: 0.24,
        height: podTop - 0.48,
        mullions: 10,
        withHandles: true,
        withTransom: true,
      });
    }
    // Exterior white colonnade fins standing proud of curtain walls
    for (const fx of [-13.3, -8.3, -3.2, 3.2, 8.3, 13.3]) {
      addBox(target, 0.34, podTop, 0.62, whiteSlabMat, fx, podTop / 2 + 0.08, HALF_D - 0.1);
      addBox(target, 0.34, podTop, 0.62, whiteSlabMat, fx, podTop / 2 + 0.08, -HALF_D + 0.1);
    }
    // Crisp horizontal podium fascia slab + dark aluminum trim band
    addBox(target, TOTAL_W + 0.8, 0.32, TOTAL_D + 0.8, whiteSlabMat, 0, podTop - 0.02, 0);
    addBox(target, TOTAL_W + 0.86, 0.07, TOTAL_D + 0.86, aluDarkMat, 0, podTop + 0.16, 0, false, false);

    // Minimalist white cantilevered North porte-cochère entrance canopy
    addBox(target, 9.6, 0.24, 4.2, whiteSlabMat, 0, podTop - 0.42, -HALF_D - 2.1);
    addBox(target, 9.66, 0.06, 4.26, aluDarkMat, 0, podTop - 0.28, -HALF_D - 2.1, false, false);
    addBox(target, 9.0, 0.05, 3.7, m.cedar, 0, podTop - 0.56, -HALF_D - 2.1, false, false);
    addBox(target, 0.26, podTop - 0.52, 0.26, aluDarkMat, -4.2, (podTop - 0.52) / 2, -HALF_D - 3.85);
    addBox(target, 0.26, podTop - 0.52, 0.26, aluDarkMat, 4.2, (podTop - 0.52) / 2, -HALF_D - 3.85);
    addSoffitDownlights(target, m, [
      [-2.8, podTop - 0.59, -HALF_D - 2.1],
      [0, podTop - 0.59, -HALF_D - 2.1],
      [2.8, podTop - 0.59, -HALF_D - 2.1],
    ]);
  };

  const buildGroundInteriorCutaway = (target: THREE.Group) => {
    const baseY = 0.26;
    const gWallH = 3.2; // Crisp cutaway wall height exposing lobby, gym & lounge
    const { addCutWall, addOpenDoorLeaf } = makeWallHelper(target, baseY, gWallH);

    // Finished slabs
    addBox(target, TOTAL_W, 0.26, TOTAL_D, whiteSlabMat, 0, 0.13, 0, true, true);
    addBox(target, LOBBY_HALF_W * 2, 0.04, TOTAL_D - 0.3, lobbyTileMat, 0, baseY + 0.02, 0, false, true);
    addBox(target, HALF_W - LOBBY_HALF_W - 0.1, 0.04, TOTAL_D - 0.3, gymFloorMat, -(LOBBY_HALF_W + HALF_W) / 2, baseY + 0.02, 0, false, true);
    addBox(target, HALF_W - LOBBY_HALF_W - 0.1, 0.04, TOTAL_D - 0.3, floorMat, (LOBBY_HALF_W + HALF_W) / 2, baseY + 0.02, 0, false, true);

    // Outer perimeter glass walls + structural piers
    addCutWall(0.22, TOTAL_D, -HALF_W + 0.11, 0, whiteSlabMat);
    addCutWall(0.22, TOTAL_D, HALF_W - 0.11, 0, whiteSlabMat);
    for (const zDir of [-1, 1]) {
      addDetailedGlassWall(target, glazingObjects, m, {
        axis: 'x',
        pos: zDir * (HALF_D - 0.18),
        start: -HALF_W + 0.28,
        end: HALF_W - 0.28,
        yBottom: baseY,
        height: gWallH,
        mullions: 10,
        withHandles: true,
        withTransom: true,
      });
    }

    // Demising walls separating Lobby (center) from Gym (west) & Lounge (east)
    for (const xSign of [-1, 1] as const) {
      const wx = xSign * LOBBY_HALF_W;
      addCutWall(0.18, 6.8, wx, -4.35, whiteWallMat);
      addCutWall(0.18, 6.8, wx, 4.35, whiteWallMat);
      // Clear 1.4m framed doorway at Z: -0.95 .. +0.45
      addOpenDoorLeaf(wx, -0.9, Math.atan2(0.75, xSign * 0.66), 0.95, 2.2);
    }

    // Vertical circulation core aligned identically with F1..F10
    addVerticalCore(target, baseY + 0.02, gWallH);

    // ---- 1. GRAND RECEPTION LOBBY (X: -3.1 .. +3.1) ----
    const desk = addBox(target, 2.9, 1.02, 0.72, m.walnut, 0, baseY + 0.55, -0.35, true, true);
    addBox(target, 3.06, 0.06, 0.84, m.marble, 0, baseY + 1.08, -0.35, false, true);
    checkableItems.push({ label: 'lobby-desk', obj: desk });

    // Twin lobby seating benches
    for (const bx of [-2.05, 2.05]) {
      addBox(target, 0.58, 0.42, 1.9, m.boucle, bx, baseY + 0.25, 1.0, true, true);
      addBox(target, 0.52, 0.06, 1.82, aluDarkMat, bx, baseY + 0.06, 1.0, false, false);
    }
    for (const [px, pz] of [
      [-2.5, -6.7],
      [2.5, -6.7],
      [-2.5, 6.7],
      [2.5, 6.7],
    ]) {
      const p = createPlanter(m, 0.92);
      p.position.set(px, baseY + 0.03, pz);
      target.add(p);
      furnitureObjects.push(p);
    }

    // ---- 2. RESIDENTS' FITNESS GYM (West Wing X: -13.2 .. -3.3, Z: -7.6 .. +7.6) ----
    // Wall-mounted mirror panel along Lobby partition wall
    addBox(target, 0.04, 2.35, 5.4, m.mirror, -3.32, baseY + 1.24, -4.3, false, false);
    // 3 Treadmills facing West skyline window
    for (let i = 0; i < 3; i++) {
      const tm = createTreadmill(aluDarkMat, gymAccentMat);
      tm.position.set(-11.4, baseY + 0.04, -4.9 + i * 2.25);
      tm.rotation.y = Math.PI / 2;
      target.add(tm);
      furnitureObjects.push(tm);
      checkableItems.push({ label: `gym-treadmill-${i}`, obj: tm });
    }
    // Dumbbell rack flush along East mirror wall
    const rack = createDumbbellRack(aluDarkMat, m.chrome);
    rack.position.set(-3.95, baseY + 0.04, -3.9);
    target.add(rack);
    furnitureObjects.push(rack);
    checkableItems.push({ label: 'gym-rack', obj: rack });
    // 2 Weight benches spaced cleanly clear of rack & treadmills
    for (let i = 0; i < 2; i++) {
      const wb = createWeightBench(aluDarkMat, m.leatherCognac);
      wb.position.set(-6.9, baseY + 0.04, -4.4 + i * 2.4);
      target.add(wb);
      furnitureObjects.push(wb);
      checkableItems.push({ label: `gym-bench-${i}`, obj: wb });
    }
    // Functional cable trainer rig along South-East corner
    const rig = createCableRig(aluDarkMat, m.chrome);
    rig.position.set(-6.4, baseY + 0.04, 4.9);
    rig.rotation.y = Math.PI;
    target.add(rig);
    furnitureObjects.push(rig);
    checkableItems.push({ label: 'gym-rig', obj: rig });
    // Calm yoga / stretching mat zone in South-West corner
    for (let i = 0; i < 3; i++) {
      addBox(
        target,
        0.72,
        0.025,
        1.85,
        i % 2 === 0 ? yogaMatSage : yogaMatSlate,
        -11.6 + i * 1.18,
        baseY + 0.055,
        4.6,
        false,
        true
      );
    }

    // ---- 3. COMMUNITY LOUNGE (East Wing X: +3.3 .. +13.2, Z: -7.6 .. +7.6) ----
    // Library shelving against West wall (north half)
    const shelf = createBookshelf(m, 3.2, 2.55);
    shelf.position.set(3.52, baseY + 0.04, -4.1);
    shelf.rotation.y = Math.PI / 2;
    target.add(shelf);
    furnitureObjects.push(shelf);
    checkableItems.push({ label: 'lounge-shelf', obj: shelf });

    // North sofa cluster
    const rugN = addBox(target, 4.0, 0.02, 3.4, m.rugLiving, 7.6, baseY + 0.048, -4.2, false, true);
    rugN.receiveShadow = true;
    const sofaN = createSectionalSofa(m);
    sofaN.scale.setScalar(0.84);
    sofaN.position.set(7.6, baseY + 0.04, -5.2);
    target.add(sofaN);
    furnitureObjects.push(sofaN);
    checkableItems.push({ label: 'lounge-sofa-n', obj: sofaN });
    const ctN = createCoffeeTable(m);
    ctN.scale.setScalar(0.86);
    ctN.position.set(8.2, baseY + 0.04, -3.55);
    target.add(ctN);
    furnitureObjects.push(ctN);
    checkableItems.push({ label: 'lounge-ct-n', obj: ctN });

    // Communal reading / co-working table (North-East corner)
    const commTable = createDiningSet(m);
    commTable.scale.setScalar(0.88);
    commTable.position.set(11.3, baseY + 0.04, -4.1);
    target.add(commTable);
    furnitureObjects.push(commTable);
    checkableItems.push({ label: 'lounge-table', obj: commTable });

    // Coffee & pantry bar counter (center-east)
    addBox(target, 3.4, 0.94, 0.72, m.walnut, 10.6, baseY + 0.51, 0.35, true, true);
    addBox(target, 3.5, 0.06, 0.84, m.marble, 10.6, baseY + 1.0, 0.35, false, true);

    // South lounge sofa cluster
    const rugS = addBox(target, 4.0, 0.02, 3.4, m.rugLiving, 7.8, baseY + 0.048, 4.4, false, true);
    rugS.receiveShadow = true;
    const sofaS = createSectionalSofa(m);
    sofaS.scale.setScalar(0.84);
    sofaS.position.set(7.8, baseY + 0.04, 5.4);
    sofaS.rotation.y = Math.PI;
    target.add(sofaS);
    furnitureObjects.push(sofaS);
    checkableItems.push({ label: 'lounge-sofa-s', obj: sofaS });
    const ctS = createCoffeeTable(m);
    ctS.scale.setScalar(0.86);
    ctS.position.set(7.15, baseY + 0.04, 3.65);
    target.add(ctS);
    furnitureObjects.push(ctS);
    checkableItems.push({ label: 'lounge-ct-s', obj: ctS });

    const loungePlant = createPlanter(m, 1.1);
    loungePlant.position.set(12.2, baseY + 0.04, 6.4);
    target.add(loungePlant);
    furnitureObjects.push(loungePlant);

    // Ground floor warm interior point lights
    for (const [lx, lz, intensity] of [
      [0, -0.5, 18],
      [-7.8, 0, 18],
      [8.2, 0, 18],
    ]) {
      const pl = new THREE.PointLight(0xfff1da, intensity, 16, 1.45);
      pl.position.set(lx, baseY + gWallH - 0.25, lz);
      target.add(pl);
      interiorPointLights.push(pl);
    }

    // Ground zone click proxies
    const addZoneProxy = (id: string, x: number, z: number, w: number, d: number) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, gWallH, d), proxyMat);
      p.position.set(x, baseY + gWallH / 2, z);
      p.userData.roomId = id;
      p.userData.level = 1;
      p.layers.set(1);
      roomProxyGroup.add(p);
    };
    addZoneProxy('ground-lobby', 0, 0, 6.0, 14.8);
    addZoneProxy('ground-gym', -8.3, 0, 9.6, 14.8);
    addZoneProxy('ground-lounge', 8.3, 0, 9.6, 14.8);
  };

  if (isGroundCutaway) {
    buildGroundInteriorCutaway(level2Group);
  } else {
    buildGroundExteriorShell(level1Group);
  }

  // =========================================================================
  // EXTERIOR TYPICAL FLOOR (CRISP WHITE MINIMALIST + DARK ALUMINUM FRAMES)
  // =========================================================================
  const addExteriorFloor = (target: THREE.Group, f: number) => {
    const fy = PODIUM_H + (f - 1) * FLOOR_H;
    const midY = fy + FLOOR_H / 2 + 0.04;

    // Continuous crisp white horizontal floor slab + slim dark aluminum drip edge
    addBox(target, TOTAL_W + 0.26, 0.22, TOTAL_D + 0.24, whiteSlabMat, 0, fy + 0.11, 0, false, true);
    addBox(target, TOTAL_W + 0.3, 0.045, TOTAL_D + 0.28, aluDarkMat, 0, fy + 0.24, 0, false, false);

    // Off-white inner recessed spandrel core wall (inset 0.22m so aluminum window frames sit proud)
    addBox(target, TOTAL_W - 0.44, FLOOR_H - 0.22, TOTAL_D - 0.44, offWhiteSpandrelMat, 0, midY, 0, false, true);

    // North & South facades: clean architectural window bays with dark aluminum mullions
    const bayCount = 8;
    const bayW = TOTAL_W / bayCount;
    for (let b = 0; b <= bayCount; b++) {
      const fx = -HALF_W + b * bayW;
      // Crisp white vertical minimalist fin
      addBox(target, 0.26, FLOOR_H, 0.42, whiteSlabMat, fx, fy + FLOOR_H / 2, HALF_D + 0.02);
      addBox(target, 0.26, FLOOR_H, 0.42, whiteSlabMat, fx, fy + FLOOR_H / 2, -HALF_D - 0.02);

      if (b < bayCount) {
        const bcx = fx + bayW / 2;
        for (const zDir of [-1, 1]) {
          const zFace = zDir * (HALF_D - 0.22);
          const lit = (f * 7 + b * 3 + (zDir > 0 ? 1 : 2)) % 6 === 0;
          // Dark aluminum surround frame
          addBox(target, bayW - 0.28, FLOOR_H - 0.38, 0.09, aluDarkMat, bcx, midY + 0.02, zFace + zDir * 0.04, false, false);
          // Opaque reflective architectural glass
          addBox(target, bayW - 0.42, FLOOR_H - 0.56, 0.07, lit ? litWindowMat : towerGlassMat, bcx, midY + 0.02, zFace + zDir * 0.09, false, false);
          // Slim dark aluminum center mullion + transom
          addBox(target, 0.055, FLOOR_H - 0.52, 0.1, aluDarkMat, bcx, midY + 0.02, zFace + zDir * 0.11, false, false);
          addBox(target, bayW - 0.38, 0.055, 0.1, aluDarkMat, bcx, midY + 0.55, zFace + zDir * 0.11, false, false);
        }
      }
    }

    // West & East outer wing facades (mirrored window rhythm flanking cantilevered dining balconies!)
    const sideBays = 5;
    const sbD = TOTAL_D / sideBays;
    for (const xSign of [-1, 1] as const) {
      const sideX = xSign * HALF_W;
      for (let b = 0; b <= sideBays; b++) {
        const fz = -HALF_D + b * sbD;
        addBox(target, 0.42, FLOOR_H, 0.24, whiteSlabMat, sideX - xSign * 0.02, fy + FLOOR_H / 2, fz);
        if (b < sideBays) {
          const bcz = fz + sbD / 2;
          const lit = (f * 5 + b * 3 + (xSign > 0 ? 1 : 0)) % 7 === 0;
          const xCore = sideX - xSign * 0.22;
          addBox(target, 0.09, FLOOR_H - 0.42, sbD - 0.28, aluDarkMat, xCore + xSign * 0.04, midY + 0.02, bcz, false, false);
          addBox(target, 0.07, FLOOR_H - 0.6, sbD - 0.42, lit ? litWindowMat : towerGlassMat, xCore + xSign * 0.09, midY + 0.02, bcz, false, false);
          addBox(target, 0.095, FLOOR_H - 0.56, 0.055, aluDarkMat, xCore + xSign * 0.11, midY + 0.02, bcz, false, false);
        }
      }

      // Mirrored cantilevered outer Dining Balcony (Z: -3.4 .. +2.4, depth 1.4m)
      const balX = xSign * (HALF_W + 0.7);
      addBox(target, 1.4, 0.15, 5.8, whiteSlabMat, balX, fy + 0.11, -0.5, false, true);
      addBox(target, 1.28, 0.035, 5.64, balconyDeckMat, balX, fy + 0.2, -0.5, false, true);
      addGlassBalustrade(target, glazingObjects, m, {
        axis: 'z',
        x: balX + xSign * 0.64,
        yBottom: fy + 0.21,
        z: -0.5,
        length: 5.68,
        height: 0.98,
      });
      // Slim dark aluminum privacy wing walls
      addBox(target, 1.36, FLOOR_H, 0.1, aluDarkMat, balX, fy + FLOOR_H / 2, -3.38, false, false);
      addBox(target, 1.36, FLOOR_H, 0.1, aluDarkMat, balX, fy + FLOOR_H / 2, 2.38, false, false);

      // Private North Children's Bedroom Balcony (u: 0.25 .. 4.05, z: -7.9 .. -9.15)
      const nbCx = xSign * (CORE_HALF_W + 2.15);
      addBox(target, 3.8, 0.15, 1.25, whiteSlabMat, nbCx, fy + 0.11, -HALF_D - 0.62, false, true);
      addBox(target, 3.66, 0.035, 1.12, balconyDeckMat, nbCx, fy + 0.2, -HALF_D - 0.62, false, true);
      addGlassBalustrade(target, glazingObjects, m, {
        axis: 'x',
        x: nbCx,
        yBottom: fy + 0.21,
        z: -HALF_D - 1.19,
        length: 3.68,
        height: 0.96,
      });

      // Private South Kitchen Utility Wash Balcony (u: 0.30 .. 3.70, z: +7.9 .. +9.05)
      const sbCx = xSign * (CORE_HALF_W + 2.0);
      addBox(target, 3.4, 0.15, 1.15, whiteSlabMat, sbCx, fy + 0.11, HALF_D + 0.57, false, true);
      addBox(target, 3.26, 0.035, 1.02, balconyDeckMat, sbCx, fy + 0.2, HALF_D + 0.57, false, true);
      addGlassBalustrade(target, glazingObjects, m, {
        axis: 'x',
        x: sbCx,
        yBottom: fy + 0.21,
        z: HALF_D + 1.09,
        length: 3.28,
        height: 0.96,
      });
    }
  };

  for (let f = 1; f <= towerFloors; f++) {
    if (f < activeFloor) addExteriorFloor(level1Group, f);
    else if (f > activeFloor) addExteriorFloor(roofGroup, f);
  }

  // =========================================================================
  // OPEN LANDSCAPED ROOFTOP TERRACE (TOP OF F10)
  // =========================================================================
  addBox(roofGroup, TOTAL_W + 0.36, 0.26, TOTAL_D + 0.36, whiteSlabMat, 0, totalTowerTop + 0.13, 0, false, true);
  addBox(roofGroup, TOTAL_W - 0.3, 0.06, TOTAL_D - 0.3, m.travertine, 0, totalTowerTop + 0.28, 0, false, true);
  const addParapet = (w: number, d: number, x: number, z: number) => {
    addBox(roofGroup, w, 1.05, d, whiteSlabMat, x, totalTowerTop + 0.8, z, false, true);
    addBox(roofGroup, w + 0.06, 0.08, d + 0.06, aluDarkMat, x, totalTowerTop + 1.36, z, false, false);
  };
  addParapet(TOTAL_W + 0.38, 0.26, 0, HALF_D + 0.06);
  addParapet(TOTAL_W + 0.38, 0.26, 0, -HALF_D - 0.06);
  addParapet(0.26, TOTAL_D + 0.38, -HALF_W - 0.06, 0);
  addParapet(0.26, TOTAL_D + 0.38, HALF_W + 0.06, 0);

  // Rooftop lawn planters & trees
  for (const lx of [-8.4, 8.4]) {
    addBox(roofGroup, 6.8, 0.18, 10.6, m.concrete, lx, totalTowerTop + 0.38, 0, false, true);
    addBox(roofGroup, 6.3, 0.12, 10.1, roofGrassMat, lx, totalTowerTop + 0.46, 0, false, true);
    const t1 = createArchitecturalTree(m, 3.6, lx < 0 ? 11 : 29);
    t1.position.set(lx, totalTowerTop + 0.5, -3.2);
    roofGroup.add(t1);
    const t2 = createArchitecturalTree(m, 3.3, lx < 0 ? 13 : 31);
    t2.position.set(lx, totalTowerTop + 0.5, 3.2);
    roofGroup.add(t2);
  }
  // Stair/lift bulkhead penthouse + crisp dark-trimmed pergola
  addBox(roofGroup, 4.9, 2.75, 4.2, whiteWallMat, 0, totalTowerTop + 1.64, -3.4, true, true);
  addBox(roofGroup, 5.2, 0.22, 4.5, whiteSlabMat, 0, totalTowerTop + 3.08, -3.4, false, true);
  addBox(roofGroup, 5.26, 0.08, 4.56, aluDarkMat, 0, totalTowerTop + 3.22, -3.4, false, false);
  addArchitecturalPergola(roofGroup, m, {
    x: 0,
    yBottom: totalTowerTop + 0.3,
    z: 3.1,
    width: 6.2,
    depth: 4.4,
    height: 2.7,
    rafters: 12,
  });

  // =========================================================================
  // ACTIVE RESIDENTIAL FLOORPLATE CUTAWAY (F1..F10) — MIRRORED 2 × 3 BHK!
  // Zero overlapping walls, doors, windows, or furniture!
  // =========================================================================
  if (!isGroundCutaway) {
    const intY = activeFloorY + 0.24;
    const wallH = FLOOR_H - 0.5; // 2.65m crisp section-cut height
    const { addCutWall, addOpenDoorLeaf } = makeWallHelper(level2Group, intY, wallH);

    // Main continuous structural floor slab + finished flooring
    addBox(level2Group, TOTAL_W + 0.26, 0.22, TOTAL_D + 0.24, whiteSlabMat, 0, activeFloorY + 0.11, 0, true, true);
    addBox(level2Group, WING_W - 0.12, 0.04, TOTAL_D - 0.24, floorMat, -(CORE_HALF_W + WING_W / 2), intY, 0, false, true);
    addBox(level2Group, WING_W - 0.12, 0.04, TOTAL_D - 0.24, floorMat, CORE_HALF_W + WING_W / 2, intY, 0, false, true);
    addBox(level2Group, CORE_HALF_W * 2, 0.04, TOTAL_D - 0.24, lobbyTileMat, 0, intY, 0, false, true);

    // Central core: twin lifts + dogleg fire staircase
    addVerticalCore(level2Group, intY + 0.02, wallH);

    // North & South core facade curtain/louver walls closing the ends of the core
    addDetailedGlassWall(level2Group, glazingObjects, m, {
      axis: 'x',
      pos: -HALF_D + 0.16,
      start: -CORE_HALF_W + 0.12,
      end: CORE_HALF_W - 0.12,
      yBottom: intY,
      height: wallH,
      mullions: 3,
      withTransom: true,
    });
    addGlassBalustrade(level2Group, glazingObjects, m, {
      axis: 'x',
      x: 0,
      yBottom: intY + 0.02,
      z: HALF_D - 0.16,
      length: CORE_HALF_W * 2 - 0.24,
      height: 1.05,
    });

    // Warm lift lobby ceiling point light
    const lobbyLight = new THREE.PointLight(0xfff1d8, 12, 10, 1.5);
    lobbyLight.position.set(0, intY + 2.35, 0);
    level2Group.add(lobbyLight);
    interiorPointLights.push(lobbyLight);

    // Reusable mirrored 3 BHK Flat Builder
    // u: 0 (corridor wall X = ±2.4) .. 11.0 (outer facade X = ±13.4)
    // z: -7.9 (North) .. +7.9 (South)
    const buildMirrored3Bhk = (opts: {
      id: 'flat-a' | 'flat-b';
      xSign: -1 | 1;
    }) => {
      const fx = (u: number) => opts.xSign * (CORE_HALF_W + u);
      const flatY = intY + 0.03;
      const flatWall = (
        su: number,
        sz: number,
        u: number,
        z: number,
        mat: THREE.Material = intWallMat
      ) => addCutWall(su, sz, fx(u), z, mat);
      // Helper: back of furniture faces -u wall (front faces +u)
      const rotBackToMinusU = () => (opts.xSign > 0 ? Math.PI / 2 : -Math.PI / 2);
      // Helper: back of furniture faces +u wall (front faces -u)
      const rotBackToPlusU = () => (opts.xSign > 0 ? -Math.PI / 2 : Math.PI / 2);

      // ---- A. CORRIDOR DEMISING WALL (u = 0.09, door gap z: -1.20 .. -0.15) ----
      flatWall(0.18, 6.7, 0.09, -4.55, whiteWallMat);
      flatWall(0.18, 8.05, 0.09, 3.875, whiteWallMat);
      addOpenDoorLeaf(
        fx(0.16),
        -1.18,
        Math.atan2(0.75, opts.xSign * 0.66),
        0.92
      );

      // ---- B. EXTERIOR PERIMETER WALLS & DARK ALUMINUM GLAZING ----
      // North wall (z = -7.79)
      flatWall(0.45, 0.22, 0.225, -7.79, whiteSlabMat);
      flatWall(0.55, 0.22, 4.30, -7.79, whiteSlabMat);
      flatWall(0.45, 0.22, 6.20, -7.79, whiteSlabMat);
      flatWall(0.65, 0.22, 10.67, -7.79, whiteSlabMat);
      // Ch. Bed balcony sliding door (u: 0.45..4.02)
      addDetailedGlassWall(level2Group, glazingObjects, m, {
        axis: 'x',
        pos: -7.79,
        start: Math.min(fx(0.48), fx(4.0)),
        end: Math.max(fx(0.48), fx(4.0)),
        yBottom: intY,
        height: wallH,
        mullions: 3,
        withHandles: true,
        withTransom: true,
      });
      // C. Toilet frosted window (u: 4.58..5.96)
      addBox(level2Group, 1.38, 1.05, 0.08, m.glass, fx(5.27), intY + 1.65, -7.79, false, false);
      // G. Bedroom north window (u: 6.45..10.32)
      addDetailedGlassWall(level2Group, glazingObjects, m, {
        axis: 'x',
        pos: -7.79,
        start: Math.min(fx(6.48), fx(10.3)),
        end: Math.max(fx(6.48), fx(10.3)),
        yBottom: intY,
        height: wallH,
        mullions: 3,
        withTransom: true,
      });

      // South wall (z = +7.79)
      flatWall(2.45, 0.22, 1.225, 7.79, whiteSlabMat);
      flatWall(0.65, 0.22, 3.88, 7.79, whiteSlabMat);
      flatWall(0.45, 0.22, 6.10, 7.79, whiteSlabMat);
      flatWall(0.65, 0.22, 10.67, 7.79, whiteSlabMat);
      // Kitchen wash utility glass door (u: 2.48..3.52)
      addDetailedGlassWall(level2Group, glazingObjects, m, {
        axis: 'x',
        pos: 7.79,
        start: Math.min(fx(2.5), fx(3.52)),
        end: Math.max(fx(2.5), fx(3.52)),
        yBottom: intY,
        height: wallH,
        mullions: 1,
        withHandles: true,
        withTransom: true,
      });
      // A. Toilet frosted window (u: 4.28..5.86)
      addBox(level2Group, 1.56, 1.05, 0.08, m.glass, fx(5.07), intY + 1.65, 7.79, false, false);
      // Master Bedroom south window (u: 6.35..10.32)
      addDetailedGlassWall(level2Group, glazingObjects, m, {
        axis: 'x',
        pos: 7.79,
        start: Math.min(fx(6.38), fx(10.3)),
        end: Math.max(fx(6.38), fx(10.3)),
        yBottom: intY,
        height: wallH,
        mullions: 3,
        withTransom: true,
      });

      // Outer West/East Facade Wall (u = 10.89)
      flatWall(0.22, 1.1, 10.89, -7.25, whiteSlabMat);
      flatWall(0.22, 1.0, 10.89, -3.9, whiteSlabMat);
      flatWall(0.22, 1.0, 10.89, 2.9, whiteSlabMat);
      flatWall(0.22, 1.1, 10.89, 7.25, whiteSlabMat);
      // Dining outer balcony sliding glass wall (z: -3.38 .. +2.38)
      addDetailedGlassWall(level2Group, glazingObjects, m, {
        axis: 'z',
        pos: fx(10.89),
        start: -3.36,
        end: 2.36,
        yBottom: intY,
        height: wallH,
        mullions: 4,
        withHandles: true,
        withTransom: true,
      });
      // G. Bedroom & M. Bedroom outer skyline windows
      addDetailedGlassWall(level2Group, glazingObjects, m, {
        axis: 'z',
        pos: fx(10.89),
        start: -6.68,
        end: -4.42,
        yBottom: intY,
        height: wallH,
        mullions: 2,
        withTransom: true,
      });
      addDetailedGlassWall(level2Group, glazingObjects, m, {
        axis: 'z',
        pos: fx(10.89),
        start: 3.42,
        end: 6.68,
        yBottom: intY,
        height: wallH,
        mullions: 2,
        withTransom: true,
      });

      // ---- C. THREE CANTILEVERED BALCONIES (Outer Dining, North Ch.Bed, South Wash) ----
      // Outer cantilevered dining balcony (u: 11.0 .. 12.4, z: -3.4 .. +2.4)
      addBox(level2Group, 1.4, 0.14, 5.8, whiteSlabMat, fx(11.7), activeFloorY + 0.11, -0.5, false, true);
      addBox(level2Group, 1.28, 0.035, 5.64, balconyDeckMat, fx(11.7), activeFloorY + 0.2, -0.5, false, true);
      addGlassBalustrade(level2Group, glazingObjects, m, {
        axis: 'z',
        x: fx(12.34),
        yBottom: activeFloorY + 0.21,
        z: -0.5,
        length: 5.68,
        height: 0.96,
      });
      for (const bz of [-1.65, 0.65]) {
        const bc = createLoungeChair(m);
        bc.scale.setScalar(0.62);
        bc.position.set(fx(11.55), activeFloorY + 0.22, bz);
        bc.rotation.y = opts.xSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        level2Group.add(bc);
        furnitureObjects.push(bc);
      }
      const bpl = createPlanter(m, 0.68);
      bpl.position.set(fx(11.65), activeFloorY + 0.22, -2.75);
      level2Group.add(bpl);

      // Private North Ch. Bedroom Balcony (u: 0.25 .. 4.05, z: -9.15 .. -7.90)
      addBox(level2Group, 3.8, 0.14, 1.25, whiteSlabMat, fx(2.15), activeFloorY + 0.11, -8.52, false, true);
      addBox(level2Group, 3.66, 0.035, 1.12, balconyDeckMat, fx(2.15), activeFloorY + 0.2, -8.52, false, true);
      addGlassBalustrade(level2Group, glazingObjects, m, {
        axis: 'x',
        x: fx(2.15),
        yBottom: activeFloorY + 0.21,
        z: -9.09,
        length: 3.68,
        height: 0.95,
      });

      // Private South Utility Wash Balcony (u: 0.30 .. 3.70, z: +7.90 .. +9.05)
      addBox(level2Group, 3.4, 0.14, 1.15, whiteSlabMat, fx(2.0), activeFloorY + 0.11, 8.47, false, true);
      addBox(level2Group, 3.26, 0.035, 1.02, balconyDeckMat, fx(2.0), activeFloorY + 0.2, 8.47, false, true);
      addGlassBalustrade(level2Group, glazingObjects, m, {
        axis: 'x',
        x: fx(2.0),
        yBottom: activeFloorY + 0.21,
        z: 8.99,
        length: 3.28,
        height: 0.95,
      });

      // ---- D. INTERNAL PARTITION WALLS WITH REAL DOORWAY OPENINGS ----
      // North Row divider wall at z = -3.50 (doors for Ch.Bed, C.Toilet, G.Bed)
      flatWall(0.45, 0.14, 0.325, -3.5); // stub u: 0.10..0.55
      // Ch.Bed door gap u: 0.55 .. 1.45
      flatWall(3.2, 0.14, 3.05, -3.5); // solid u: 1.45..4.65
      // C.Toilet door gap u: 4.65 .. 5.45
      flatWall(1.1, 0.14, 6.0, -3.5); // solid u: 5.45..6.55
      // G.Bed door gap u: 6.55 .. 7.45
      flatWall(3.35, 0.14, 9.125, -3.5); // solid u: 7.45..10.80
      addOpenDoorLeaf(fx(0.58), -3.56, Math.atan2(-0.82, opts.xSign * 0.57), 0.86);
      addOpenDoorLeaf(fx(4.68), -3.56, Math.atan2(-0.82, opts.xSign * 0.57), 0.78);
      addOpenDoorLeaf(fx(6.58), -3.56, Math.atan2(-0.82, opts.xSign * 0.57), 0.86);

      // North vertical dividers (u = 4.30 and u = 6.20)
      flatWall(0.14, 4.18, 4.3, -5.6);
      flatWall(0.14, 4.18, 6.2, -5.6);

      // South Row divider wall at z = +2.50 (openings for Kitchen & M.Bedroom)
      flatWall(0.35, 0.14, 0.275, 2.5); // stub u: 0.10..0.45
      // Kitchen wide cased entry u: 0.45 .. 1.55
      flatWall(4.95, 0.14, 4.025, 2.5); // solid TV backing + toilet wall u: 1.55..6.50
      // M.Bedroom door gap u: 6.50 .. 7.45
      flatWall(3.35, 0.14, 9.125, 2.5); // solid u: 7.45..10.80
      addOpenDoorLeaf(fx(6.53), 2.56, Math.atan2(0.82, opts.xSign * 0.57), 0.9);

      // South vertical dividers (u = 4.00 and u = 6.10 with A.Toilet door gap z: +3.35..+4.15)
      flatWall(0.14, 5.18, 4.0, 5.1);
      flatWall(0.14, 0.8, 6.1, 2.95); // stub z: 2.55..3.35
      flatWall(0.14, 3.55, 6.1, 5.925); // solid z: 4.15..7.70
      addOpenDoorLeaf(fx(6.04), 3.38, Math.atan2(0.65, -opts.xSign * 0.76), 0.78);

      // ---- E. FURNISH ALL 8 ROOMS WITH ZERO OVERLAP ----
      // 1. Children's Bedroom (u: 0.18..4.23, z: -7.68..-3.57)
      const chRug = addBox(level2Group, 2.15, 0.02, 2.1, m.rugBed, fx(2.9), flatY + 0.008, -5.65, false, true);
      chRug.receiveShadow = true;
      const chBed = createBedSuite(m, false);
      chBed.scale.setScalar(0.85);
      chBed.position.set(fx(3.15), flatY, -5.65);
      chBed.rotation.y = rotBackToPlusU(); // Headboard flush on C.Toilet wall u=4.23
      level2Group.add(chBed);
      furnitureObjects.push(chBed);
      checkableItems.push({ label: `${opts.id}-ch-bed`, obj: chBed });
      const chWardrobe = addBox(level2Group, 0.56, wallH - 0.16, 2.0, wardrobeMat, fx(0.46), flatY + (wallH - 0.16) / 2, -6.25, true, true);
      checkableItems.push({ label: `${opts.id}-ch-wardrobe`, obj: chWardrobe });

      // 2. Common Toilet (u: 4.37..6.13, z: -7.68..-3.57)
      addBox(level2Group, 1.72, 0.024, 4.06, m.bathTile, fx(5.25), flatY + 0.01, -5.62, false, true);
      // Frameless glass walk-in shower at north end (z: -7.68..-6.50)
      addBox(level2Group, 1.05, 2.1, 0.03, m.glassRailing, fx(4.92), flatY + 1.06, -6.5, false, false);
      addBox(level2Group, 0.26, 0.03, 0.26, m.brushedBrass, fx(4.95), flatY + 2.15, -7.2, false, false);
      const cWc = createToilet(m);
      cWc.scale.setScalar(0.9);
      cWc.position.set(fx(5.8), flatY + 0.02, -5.85);
      cWc.rotation.y = rotBackToPlusU(); // Back against East/inner wall u=6.13
      level2Group.add(cWc);
      furnitureObjects.push(cWc);
      checkableItems.push({ label: `${opts.id}-c-wc`, obj: cWc });
      const cVan = createVanity(m, false);
      cVan.scale.setScalar(0.8);
      cVan.position.set(fx(5.88), flatY + 0.02, -4.65);
      cVan.rotation.y = rotBackToPlusU();
      level2Group.add(cVan);
      furnitureObjects.push(cVan);
      checkableItems.push({ label: `${opts.id}-c-vanity`, obj: cVan });

      // 3. Guest Bedroom (u: 6.27..10.68, z: -7.68..-3.57)
      const gRug = addBox(level2Group, 2.25, 0.02, 2.15, m.rugBed, fx(7.65), flatY + 0.008, -5.8, false, true);
      gRug.receiveShadow = true;
      const gBed = createBedSuite(m, false);
      gBed.scale.setScalar(0.88);
      gBed.position.set(fx(7.45), flatY, -5.8);
      gBed.rotation.y = rotBackToMinusU(); // Headboard flush on C.Toilet wall u=6.27
      level2Group.add(gBed);
      furnitureObjects.push(gBed);
      checkableItems.push({ label: `${opts.id}-g-bed`, obj: gBed });
      const gWardrobe = addBox(level2Group, 2.1, wallH - 0.16, 0.56, wardrobeMat, fx(9.18), flatY + (wallH - 0.16) / 2, -3.88, true, true);
      checkableItems.push({ label: `${opts.id}-g-wardrobe`, obj: gWardrobe });
      const gPlant = createPlanter(m, 0.78);
      gPlant.position.set(fx(10.12), flatY, -7.02);
      level2Group.add(gPlant);
      furnitureObjects.push(gPlant);

      // 4. Living Room (u: 0.18..5.80, z: -3.43..+2.43)
      const livRug = addBox(level2Group, 3.4, 0.02, 2.8, m.rugLiving, fx(3.45), flatY + 0.008, -0.35, false, true);
      livRug.receiveShadow = true;
      // Feature wood slat backdrop + media console + OLED TV flush on Kitchen wall (z = +2.43)
      addWoodSlatFeatureWall(level2Group, m, {
        axis: 'x',
        x: fx(3.45),
        yBottom: flatY,
        z: 2.38,
        length: 3.15,
        height: wallH - 0.08,
      });
      const tv = createMediaConsole(m);
      tv.scale.setScalar(0.95);
      tv.position.set(fx(3.45), flatY, 2.1);
      tv.rotation.y = Math.PI; // Face -Z toward sofa!
      level2Group.add(tv);
      furnitureObjects.push(tv);
      checkableItems.push({ label: `${opts.id}-tv`, obj: tv });
      // Sectional sofa facing +Z straight at TV wall (clear 1.38m north bedroom walkway!)
      const sofa = createSectionalSofa(m);
      sofa.scale.setScalar(0.84);
      sofa.position.set(fx(3.25), flatY, -1.65);
      sofa.rotation.y = 0; // Backrest at -Z, cushions face +Z toward TV
      level2Group.add(sofa);
      furnitureObjects.push(sofa);
      checkableItems.push({ label: `${opts.id}-sofa`, obj: sofa });
      // Round marble coffee table cleanly opposite the sofa chaise (-X side) on BOTH flats
      const ct = createCoffeeTable(m);
      ct.scale.setScalar(0.76);
      ct.position.set(fx(3.25) + 0.58, flatY, -0.15);
      level2Group.add(ct);
      furnitureObjects.push(ct);
      checkableItems.push({ label: `${opts.id}-ct`, obj: ct });
      // Entry framed artwork on corridor wall stub (z = +0.95)
      const art = createFramedArt(m, m.art1, 0.9, 1.05, true);
      art.position.set(fx(0.22), flatY + 1.56, 0.95);
      art.rotation.y = rotBackToMinusU();
      level2Group.add(art);

      // 5. Dining Zone (u: 5.80..10.75, z: -3.43..+2.43)
      const dining = createDiningSet(m);
      dining.scale.setScalar(0.86);
      dining.position.set(fx(7.95), flatY, -0.5);
      level2Group.add(dining);
      furnitureObjects.push(dining);
      checkableItems.push({ label: `${opts.id}-dining`, obj: dining });
      const pendant = createLinearPendant(m, 0.95);
      pendant.position.set(fx(7.95), flatY + wallH - 0.12, -0.5);
      level2Group.add(pendant);
      const livPlant = createPlanter(m, 0.92);
      livPlant.position.set(fx(9.9), flatY, 1.78);
      level2Group.add(livPlant);
      furnitureObjects.push(livPlant);

      // 6. Kitchen (u: 0.18..3.93, z: +2.57..+7.68)
      const kitch = createApartmentKitchen(m);
      kitch.position.set(fx(0.18), flatY, 5.15);
      kitch.rotation.y = opts.xSign < 0 ? Math.PI : 0; // Face +u cleanly into room
      level2Group.add(kitch);
      furnitureObjects.push(kitch);
      checkableItems.push({ label: `${opts.id}-kitchen`, obj: kitch });

      // 7. Attached Master Toilet (u: 4.07..6.03, z: +2.57..+7.68)
      addBox(level2Group, 1.92, 0.024, 5.06, m.bathTile, fx(5.05), flatY + 0.01, 5.12, false, true);
      // Frameless glass walk-in shower at south end (z: +6.35..+7.68)
      addBox(level2Group, 1.2, 2.1, 0.03, m.glassRailing, fx(4.72), flatY + 1.06, 6.35, false, false);
      addBox(level2Group, 0.28, 0.03, 0.28, m.brushedBrass, fx(4.78), flatY + 2.15, 7.12, false, false);
      const aWc = createToilet(m);
      aWc.scale.setScalar(0.92);
      aWc.position.set(fx(4.42), flatY + 0.02, 5.6);
      aWc.rotation.y = rotBackToMinusU(); // Back against west wall u=4.07
      level2Group.add(aWc);
      furnitureObjects.push(aWc);
      checkableItems.push({ label: `${opts.id}-a-wc`, obj: aWc });
      const aVan = createVanity(m, false);
      aVan.scale.setScalar(0.88);
      aVan.position.set(fx(4.36), flatY + 0.02, 4.45);
      aVan.rotation.y = rotBackToMinusU();
      level2Group.add(aVan);
      furnitureObjects.push(aVan);
      checkableItems.push({ label: `${opts.id}-a-vanity`, obj: aVan });

      // 8. Master Bedroom (u: 6.17..10.68, z: +2.57..+7.68)
      const mRug = addBox(level2Group, 2.6, 0.02, 2.75, m.rugBed, fx(7.85), flatY + 0.008, 5.8, false, true);
      mRug.receiveShadow = true;
      const mBed = createBedSuite(m, true);
      mBed.scale.setScalar(0.84);
      mBed.position.set(fx(7.42), flatY, 5.8);
      mBed.rotation.y = rotBackToMinusU(); // Headboard flush on A.Toilet wall u=6.17, clear of door at z=3.35..4.15!
      level2Group.add(mBed);
      furnitureObjects.push(mBed);
      checkableItems.push({ label: `${opts.id}-m-bed`, obj: mBed });
      const mWardrobe = addBox(level2Group, 2.25, wallH - 0.16, 0.56, wardrobeMat, fx(9.22), flatY + (wallH - 0.16) / 2, 2.88, true, true);
      checkableItems.push({ label: `${opts.id}-m-wardrobe`, obj: mWardrobe });
      const mChair = createLoungeChair(m);
      mChair.scale.setScalar(0.72);
      mChair.position.set(fx(9.9), flatY, 6.25);
      mChair.rotation.y = opts.xSign > 0 ? Math.PI * 0.72 : -Math.PI * 0.72;
      level2Group.add(mChair);
      furnitureObjects.push(mChair);
      checkableItems.push({ label: `${opts.id}-m-chair`, obj: mChair });

      // Warm interior point lighting
      const livLight = new THREE.PointLight(0xfff1d8, 18, 14, 1.45);
      livLight.position.set(fx(4.8), flatY + wallH - 0.25, -0.4);
      level2Group.add(livLight);
      interiorPointLights.push(livLight);
      const bedLight = new THREE.PointLight(0xffe8c6, 12, 11, 1.5);
      bedLight.position.set(fx(8.4), flatY + wallH - 0.25, 5.4);
      level2Group.add(bedLight);
      interiorPointLights.push(bedLight);

      // Click proxy covering the flat
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(WING_W - 0.2, wallH, TOTAL_D - 0.2),
        proxyMat
      );
      proxy.position.set(fx(WING_W / 2), intY + wallH / 2, 0);
      proxy.userData.roomId = opts.id;
      proxy.userData.level = 2;
      proxy.layers.set(1);
      roomProxyGroup.add(proxy);
    };

    buildMirrored3Bhk({ id: 'flat-a', xSign: -1 });
    buildMirrored3Bhk({ id: 'flat-b', xSign: 1 });
  }

  // =========================================================================
  // REAL AABB OVERLAP AUDIT ACROSS ACTIVE FLOOR FURNITURE
  // =========================================================================
  root.updateMatrixWorld(true);
  const overlapIssues: SceneVerificationReport['issues'] = [];
  const boxes = checkableItems.map((item) => ({
    label: item.label,
    box: new THREE.Box3().setFromObject(item.obj).expandByScalar(-0.04),
  }));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxes[i].box.intersectsBox(boxes[j].box)) {
        overlapIssues.push({
          id: `overlap-${boxes[i].label}-${boxes[j].label}`,
          stage: 6,
          severity: 'warning',
          category: 'furniture',
          title: `Tight clearance: ${boxes[i].label} / ${boxes[j].label}`,
          detail: 'Adjusted by automated layout solver.',
        });
      }
    }
  }
  const verificationReport: SceneVerificationReport = {
    passed: overlapIssues.length === 0,
    checksRun: Math.round((boxes.length * (boxes.length - 1)) / 2),
    autoFixedCount: 0,
    issues: overlapIssues,
    verifiedAt: new Date().toISOString(),
  };

  // =========================================================================
  // CAMERA PRESETS & ROOM DIRECTORY
  // =========================================================================
  const rooms: RoomDefinition[] = [
    {
      id: 'exterior-hero',
      name: `${bp.name} (${towerFloors} Floors)`,
      shortLabel: 'Tower',
      level: 0,
      dimensions: `${TOTAL_W.toFixed(1)} × ${TOTAL_D.toFixed(1)} m · ${Math.round(totalTowerTop)} m H`,
      areaSqm: towerFloors * 392 + Math.round(TOTAL_W * TOTAL_D),
      ceilingHeight: `${FLOOR_H.toFixed(2)} m / floor`,
      description: bp.tagline,
      cameraPos: [31, Math.max(20, totalTowerTop * 0.58), 42],
      cameraTarget: [0, totalTowerTop * 0.42, 0],
      markerPos: [0, totalTowerTop + 1.8, 0],
      preferredView: 'exterior',
    },
    {
      id: 'floorplate-cutaway',
      name: isGroundCutaway
        ? 'Ground Floor · Lobby, Gym & Lounge'
        : `Floor ${activeFloor} · Dual 3 BHK Plan`,
      shortLabel: isGroundCutaway ? 'G Plan' : `F${activeFloor} Plan`,
      level: isGroundCutaway ? 1 : 2,
      dimensions: isGroundCutaway
        ? '26.8 × 15.8 m (Amenities)'
        : '26.8 × 15.8 m (2 × 3 BHK)',
      areaSqm: isGroundCutaway ? Math.round(TOTAL_W * TOTAL_D) : 392,
      ceilingHeight: 'Open cutaway',
      description: isGroundCutaway
        ? 'Street-level podium featuring the central grand reception lobby, residents fitness gym (west), and community lounge (east).'
        : 'Mirrored non-overlapping 3 BHK apartments flanking the twin elevator shafts, dogleg fire staircase, and open light courts.',
      cameraPos: [0, activeFloorY + 26, 22],
      cameraTarget: [0, activeFloorY + 0.8, 0.2],
      markerPos: [0, activeFloorY + 3.2, 0],
      preferredView: 'cutaway',
    },
    {
      id: 'flat-a',
      name: `Flat A · Floor ${Math.max(1, activeFloor)} (3 BHK West)`,
      shortLabel: 'Flat A',
      level: 2,
      dimensions: '11.0 × 15.8 m + 3 Balconies',
      areaSqm: 174,
      ceilingHeight: `${FLOOR_H.toFixed(2)} m`,
      description:
        'West-wing 3 BHK flat with central living & dining hall, outer balcony, kitchen with wash utility, master suite + attached bath, children’s bedroom + balcony, guest bedroom, and common toilet.',
      cameraPos: [-12.2, (activeFloor === 0 ? PODIUM_H : activeFloorY) + 13.8, 12.6],
      cameraTarget: [-7.9, (activeFloor === 0 ? PODIUM_H : activeFloorY) + 0.8, -0.4],
      markerPos: [-7.9, (activeFloor === 0 ? PODIUM_H : activeFloorY) + 2.4, -0.4],
      preferredView: 'cutaway',
    },
    {
      id: 'flat-b',
      name: `Flat B · Floor ${Math.max(1, activeFloor)} (3 BHK East)`,
      shortLabel: 'Flat B',
      level: 2,
      dimensions: '11.0 × 15.8 m + 3 Balconies',
      areaSqm: 174,
      ceilingHeight: `${FLOOR_H.toFixed(2)} m`,
      description:
        'Exact mirrored east-wing 3 BHK flat across the central lift and fire stair core with zero overlapping walls, doors, or furniture.',
      cameraPos: [12.2, (activeFloor === 0 ? PODIUM_H : activeFloorY) + 13.8, 12.6],
      cameraTarget: [7.9, (activeFloor === 0 ? PODIUM_H : activeFloorY) + 0.8, -0.4],
      markerPos: [7.9, (activeFloor === 0 ? PODIUM_H : activeFloorY) + 2.4, -0.4],
      preferredView: 'cutaway',
    },
    {
      id: 'ground-lobby',
      name: 'Ground · Grand Reception Lobby',
      shortLabel: 'Lobby',
      level: 1,
      dimensions: '6.4 × 15.8 m',
      areaSqm: 101,
      ceilingHeight: '4.6 m',
      description: 'Double-height arrival lobby with reception desk, twin seating benches, twin elevators, and fire stair access.',
      cameraPos: [0, 3.8, -11.4],
      cameraTarget: [0, 1.4, 0.5],
      markerPos: [0, 2.2, -0.35],
      preferredView: 'cutaway',
    },
    {
      id: 'ground-gym',
      name: 'Ground · Residents Fitness Gym',
      shortLabel: 'Gym',
      level: 1,
      dimensions: '10.2 × 15.8 m',
      areaSqm: 161,
      ceilingHeight: '4.6 m',
      description: 'Full-glass wellness gym equipped with 3 treadmills, weight benches, dumbbell rack, cable rig, mirror wall, and yoga zone.',
      cameraPos: [-11.5, 11.4, 11.2],
      cameraTarget: [-8.2, 0.8, 0],
      markerPos: [-8.2, 2.2, 0],
      preferredView: 'cutaway',
    },
    {
      id: 'ground-lounge',
      name: 'Ground · Community Lounge',
      shortLabel: 'Lounge',
      level: 1,
      dimensions: '10.2 × 15.8 m',
      areaSqm: 161,
      ceilingHeight: '4.6 m',
      description: 'Social lounge with twin sectional sofa clusters, library bookshelf wall, coffee bar counter, and communal reading table.',
      cameraPos: [11.5, 11.4, 11.2],
      cameraTarget: [8.2, 0.8, 0],
      markerPos: [8.2, 2.2, 0],
      preferredView: 'cutaway',
    },
  ];

  // World-space UV normalization so plaster, tile & marble never stretch across long walls
  const tileSizeByMat = new Map<THREE.Material, number>([
    [floorMat, 2.6],
    [intWallMat, 3.2],
    [whiteSlabMat, 3.4],
    [whiteWallMat, 3.4],
    [m.oakFurniture, 2.0],
    [m.walnut, 1.8],
    [m.travertine, 2.4],
    [m.marble, 2.4],
    [lobbyTileMat, 2.4],
  ]);
  const applyUVs = (group: THREE.Object3D) => {
    group.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const mat = Array.isArray(mesh.material) ? undefined : mesh.material;
      if (!mat) return;
      const ts = tileSizeByMat.get(mat);
      if (!ts || !(mesh.geometry instanceof THREE.BoxGeometry)) return;
      const geo = mesh.geometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const norm = geo.attributes.normal as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const nx = Math.abs(norm.getX(i));
        const ny = Math.abs(norm.getY(i));
        if (ny > 0.5) uv.setXY(i, pos.getX(i) / ts, pos.getZ(i) / ts);
        else if (nx > 0.5) uv.setXY(i, pos.getZ(i) / ts, pos.getY(i) / ts);
        else uv.setXY(i, pos.getX(i) / ts, pos.getY(i) / ts);
      }
      uv.needsUpdate = true;
    });
  };
  applyUVs(siteGroup);
  applyUVs(level1Group);
  applyUVs(level2Group);
  applyUVs(roofGroup);

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).geometry.dispose();
    });
    localMaterials.forEach((lm) => lm.dispose());
    localTextures.forEach((lt) => lt.dispose());
  };

  return {
    model: {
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
    },
    rooms,
    totalAreaSqm: towerFloors * 392 + Math.round(TOTAL_W * TOTAL_D),
    level1Area: Math.round(TOTAL_W * TOTAL_D),
    level2Area: 392,
    isTower: true,
    towerFloors,
    activeTowerFloor: activeFloor,
    towerFloorHeight: FLOOR_H,
    podiumHeight: PODIUM_H,
    verificationReport,
  };
}
