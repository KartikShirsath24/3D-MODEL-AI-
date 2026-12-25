import * as THREE from 'three';
import type { ArchitecturalMaterials } from './materials';
import type { BuildingModel } from './building';
import type { RoomDefinition } from '../data/buildingData';
import type {
  ArchitecturalBlueprint,
  BlueprintRoomSpec,
  InteriorThemeId,
} from '../data/blueprintTypes';
import { INTERIOR_THEMES } from '../data/blueprintTypes';
import {
  createArchitecturalTree,
  createBedSuite,
  createBollardLight,
  createBookshelf,
  createCoffeeTable,
  createDeskSetup,
  createDiningSet,
  createFireplace,
  createFloorLamp,
  createApartmentKitchen,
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

import {
  addArchitecturalPergola,
  addBacklitMarbleTvWall,
  addCoveCeilingFrame,
  addDetailBox as addBox,
  addDetailedGlassWall,
  addGlassBalustrade,
  addHedgeBed,
  addLouverScreen,
  addLuxuryStaircase,
  addOutdoorFirePitLounge,
  addParkedSUV,
  addPoolLadder,
  addRoundedBox,
  addSkylineBackdrop,
  addSoffitDownlights,
  addWallSconce,
  addWoodSlatFeatureWall,
} from './architecturalDetails';

export interface BuildBlueprintOptions {
  activeTowerFloor?: number;
  interiorTheme?: InteriorThemeId;
}

export interface GeneratedBuildingResult {
  model: BuildingModel;
  rooms: RoomDefinition[];
  totalAreaSqm: number;
  level1Area: number;
  level2Area: number;
  isTower?: boolean;
  towerFloors?: number;
  activeTowerFloor?: number;
  towerFloorHeight?: number;
  podiumHeight?: number;
}

const addGlassWall = addDetailedGlassWall;

interface PartitionRect {
  spec: BlueprintRoomSpec;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

/**
 * Splits a floor footprint neatly into non-overlapping South (sunlit) and North room rows.
 */
function layoutFloorRooms(
  specs: BlueprintRoomSpec[],
  halfW: number,
  halfD: number
): PartitionRect[] {
  const pad = 0.24;
  const xMin = -halfW + pad;
  const xMax = halfW - pad;
  const zMin = -halfD + pad;
  const zMax = halfD - pad;
  if (specs.length === 0) return [];
  if (specs.length === 1) {
    return [{ spec: specs[0], x1: xMin, z1: zMin, x2: xMax, z2: zMax }];
  }

  // Prefer living, dining, lounge, primary-bedroom on sunlit South row
  const southPref = new Set(['living', 'dining', 'primary-bedroom', 'lounge']);
  const sorted = [...specs].sort(
    (a, b) => Number(southPref.has(b.type)) - Number(southPref.has(a.type))
  );
  const southCount = Math.ceil(sorted.length / 2);
  const southRooms = sorted.slice(0, southCount);
  const northRooms = sorted.slice(southCount);

  const zSplit = northRooms.length > 0 ? -0.15 : zMin;
  const out: PartitionRect[] = [];

  const sW = (xMax - xMin) / southRooms.length;
  southRooms.forEach((spec, idx) => {
    out.push({
      spec,
      x1: xMin + idx * sW,
      z1: zSplit,
      x2: xMin + (idx + 1) * sW,
      z2: zMax,
    });
  });

  if (northRooms.length > 0) {
    const nW = (xMax - xMin) / northRooms.length;
    northRooms.forEach((spec, idx) => {
      out.push({
        spec,
        x1: xMin + idx * nW,
        z1: zMin,
        x2: xMin + (idx + 1) * nW,
        z2: zSplit,
      });
    });
  }
  return out;
}

function furnishRoom(
  parent: THREE.Group,
  furnitureList: THREE.Object3D[],
  m: ArchitecturalMaterials,
  rect: PartitionRect,
  floorY: number,
  wallH: number
) {
  const cx = (rect.x1 + rect.x2) / 2;
  const cz = (rect.z1 + rect.z2) / 2;
  const rw = rect.x2 - rect.x1;
  const rd = rect.z2 - rect.z1;
  const scaleFit = Math.min(1, Math.min(rw / 4.4, rd / 3.8));
  const roomGroup = new THREE.Group();
  roomGroup.position.set(cx, floorY + 0.02, cz);

  const t = rect.spec.type;
  if (t === 'living') {
    const rug = addBox(roomGroup, Math.min(3.8, rw * 0.78), 0.02, Math.min(3.1, rd * 0.72), m.rugLiving, 0, 0.006, 0, false, true);
    rug.receiveShadow = true;
    const sofa = createSectionalSofa(m);
    sofa.scale.setScalar(Math.max(0.72, scaleFit * 0.92));
    sofa.position.set(0, 0, rd * 0.16);
    sofa.rotation.y = Math.PI;
    roomGroup.add(sofa);
    const table = createCoffeeTable(m);
    table.scale.setScalar(Math.max(0.75, scaleFit));
    table.position.set(0, 0, -rd * 0.14);
    roomGroup.add(table);
    const lamp = createFloorLamp(m);
    lamp.position.set(-rw * 0.34, 0, rd * 0.2);
    roomGroup.add(lamp);
    const plant = createPlanter(m, 1.18);
    plant.position.set(rw * 0.36, 0, rd * 0.24);
    roomGroup.add(plant);
    // Signature backlit Calacatta marble TV feature wall + fluted walnut slats + floating LED console
    if (rw >= 4.2) {
      addBacklitMarbleTvWall(roomGroup, m, {
        axis: 'x',
        x: 0,
        yBottom: 0,
        z: -rd / 2 + 0.14,
        width: Math.min(3.55, rw * 0.72),
        height: wallH - 0.14,
        facingPositive: true,
      });
      const fp = createFireplace(m);
      fp.scale.setScalar(0.82);
      fp.position.set(-rw / 2 + 0.26, 0, 0);
      roomGroup.add(fp);
    } else {
      addBacklitMarbleTvWall(roomGroup, m, {
        axis: 'x',
        x: 0,
        yBottom: 0,
        z: -rd / 2 + 0.14,
        width: Math.min(3.0, rw * 0.84),
        height: wallH - 0.14,
        facingPositive: true,
      });
    }
    addCoveCeilingFrame(roomGroup, m, Math.max(2.0, rw - 0.24), Math.max(2.0, rd - 0.24), wallH - 0.04);
  } else if (t === 'dining') {
    const dining = createDiningSet(m);
    dining.scale.setScalar(Math.max(0.72, scaleFit * 0.92));
    roomGroup.add(dining);
    const pendant = createLinearPendant(m, Math.max(0.95, wallH - 2.15));
    pendant.position.set(0, wallH - 0.05, 0);
    roomGroup.add(pendant);
    const art = createFramedArt(m, m.art1, Math.min(1.4, rw * 0.45), 0.95, true);
    art.position.set(0, 1.65, -rd / 2 + 0.14);
    roomGroup.add(art);
    addCoveCeilingFrame(roomGroup, m, Math.max(2.0, rw - 0.24), Math.max(2.0, rd - 0.24), wallH - 0.04);
  } else if (t === 'kitchen') {
    const kitchen = createKitchenAssembly(m);
    const ks = Math.min(0.92, Math.min(rw / 4.2, rd / 6.2));
    kitchen.scale.setScalar(Math.max(0.6, ks));
    kitchen.position.set(0, 0, 0);
    roomGroup.add(kitchen);
    addCoveCeilingFrame(roomGroup, m, Math.max(2.0, rw - 0.24), Math.max(2.0, rd - 0.24), wallH - 0.04);
  } else if (t === 'primary-bedroom' || t === 'bedroom') {
    const isPrim = t === 'primary-bedroom';
    addWoodSlatFeatureWall(roomGroup, m, {
      axis: 'x',
      x: 0,
      yBottom: 0,
      z: -rd / 2 + 0.14,
      length: Math.min(isPrim ? 3.8 : 2.6, rw * 0.8),
      height: wallH - 0.08,
    });
    const rug = addBox(roomGroup, Math.min(3.5, rw * 0.78), 0.02, Math.min(3.0, rd * 0.74), m.rugBed, 0, 0.005, 0, false, true);
    rug.receiveShadow = true;
    const bed = createBedSuite(m, isPrim);
    bed.scale.setScalar(Math.max(0.72, scaleFit * 0.92));
    bed.position.set(0, 0, -rd * 0.14);
    roomGroup.add(bed);
    const art = createFramedArt(m, isPrim ? m.art2 : m.art1, 1.15, 0.85, isPrim);
    art.position.set(0, 1.78, -rd / 2 + 0.19);
    roomGroup.add(art);
    if (isPrim) {
      addCoveCeilingFrame(roomGroup, m, Math.max(2.0, rw - 0.24), Math.max(2.0, rd - 0.24), wallH - 0.04);
    }
    if (isPrim && rw >= 3.8) {
      const plant = createPlanter(m, 0.95);
      plant.position.set(rw * 0.36, 0, rd * 0.28);
      roomGroup.add(plant);
    }
  } else if (t === 'bathroom') {
    addBox(roomGroup, rw - 0.04, 0.024, rd - 0.04, m.bathTile, 0, 0.005, 0, false, true);
    const tub = createSoakingTub(m);
    tub.scale.setScalar(Math.max(0.72, scaleFit * 0.92));
    tub.position.set(-rw * 0.18, 0, -rd * 0.18);
    tub.rotation.y = Math.PI / 2;
    roomGroup.add(tub);
    const van = createVanity(m, rw >= 3.4);
    van.scale.setScalar(Math.max(0.7, scaleFit * 0.88));
    van.position.set(rw * 0.12, 0, rd * 0.28);
    van.rotation.y = Math.PI;
    roomGroup.add(van);
    const wc = createToilet(m);
    wc.position.set(rw * 0.32, 0, -rd * 0.24);
    wc.rotation.y = -Math.PI / 2;
    roomGroup.add(wc);
  } else if (t === 'study') {
    const desk = createDeskSetup(m);
    desk.scale.setScalar(Math.max(0.76, scaleFit));
    desk.position.set(0, 0, 0.1);
    roomGroup.add(desk);
    const shelf = createBookshelf(m, Math.min(2.0, rw * 0.65), Math.min(2.4, wallH - 0.5));
    shelf.position.set(0, 0, -rd / 2 + 0.24);
    roomGroup.add(shelf);
  } else if (t === 'lounge') {
    addBox(roomGroup, Math.min(2.8, rw * 0.72), 0.02, Math.min(2.6, rd * 0.72), m.rugLiving, 0, 0.005, 0, false, true);
    const ch = createLoungeChair(m);
    ch.scale.setScalar(Math.max(0.78, scaleFit * 0.95));
    ch.position.set(-0.2, 0, 0.1);
    ch.rotation.y = 0.55;
    roomGroup.add(ch);
    const lamp = createFloorLamp(m);
    lamp.position.set(rw * 0.26, 0, -rd * 0.2);
    roomGroup.add(lamp);
    const plant = createPlanter(m, 1.0);
    plant.position.set(rw * 0.34, 0, rd * 0.28);
    roomGroup.add(plant);
  } else {
    // Foyer
    const consoleTop = addBox(roomGroup, 1.35, 0.04, 0.36, m.walnut, 0, 0.82, -rd * 0.22);
    addBox(consoleTop, 0.04, 0.82, 0.3, m.matteBlackSteel, -0.58, -0.41, 0);
    addBox(consoleTop, 0.04, 0.82, 0.3, m.matteBlackSteel, 0.58, -0.41, 0);
    const art = createFramedArt(m, m.art3, 0.8, 0.8, true);
    art.position.set(0, 1.62, -rd / 2 + 0.12);
    roomGroup.add(art);
    const plant = createPlanter(m, 0.9);
    plant.position.set(rw * 0.3, 0, rd * 0.2);
    roomGroup.add(plant);
  }

  parent.add(roomGroup);
  furnitureList.push(roomGroup);
}

function resolveThemeMaterials(
  bp: ArchitecturalBlueprint,
  m: ArchitecturalMaterials,
  themeOverride: InteriorThemeId | undefined,
  localMaterials: THREE.Material[]
): { floorMat: THREE.Material; intWallMat: THREE.Material; themeId: InteriorThemeId } {
  const themeId: InteriorThemeId = themeOverride ?? bp.interiorTheme ?? 'ivory-walnut';
  const themeSpec =
    INTERIOR_THEMES.find((t) => t.id === themeId) ?? INTERIOR_THEMES[0];

  const intWallMat = m.plaster.clone();
  intWallMat.color.set(themeSpec.wallColor);
  localMaterials.push(intWallMat);

  let floorMat: THREE.Material;
  if (themeId === 'ivory-walnut' || bp.palette.flooring === 'marble') {
    const marbleFloor = m.marble.clone();
    marbleFloor.color.set(themeSpec.floorColor);
    marbleFloor.roughness = themeId === 'dark-obsidian' ? 0.28 : 0.22;
    marbleFloor.metalness = 0.05;
    if ('clearcoat' in marbleFloor) {
      (marbleFloor as THREE.MeshPhysicalMaterial).clearcoat = 0.7;
      (marbleFloor as THREE.MeshPhysicalMaterial).clearcoatRoughness = 0.14;
    }
    localMaterials.push(marbleFloor);
    floorMat = marbleFloor;
  } else if (themeId === 'dark-obsidian') {
    const darkFloor = m.plasterDark.clone();
    darkFloor.color.set(themeSpec.floorColor);
    darkFloor.roughness = 0.3;
    darkFloor.metalness = 0.14;
    localMaterials.push(darkFloor);
    floorMat = darkFloor;
  } else if (bp.palette.flooring === 'travertine' && !themeOverride) {
    floorMat = m.travertine;
  } else if (bp.palette.flooring === 'concrete' && !themeOverride) {
    floorMat = m.concrete;
  } else {
    const oakClone = m.oakFloor.clone();
    oakClone.color.set(themeSpec.floorColor);
    localMaterials.push(oakClone);
    floorMat = oakClone;
  }

  return { floorMat, intWallMat, themeId };
}

function buildTowerFromBlueprint(
  bp: ArchitecturalBlueprint,
  m: ArchitecturalMaterials,
  options?: BuildBlueprintOptions
): GeneratedBuildingResult {
  const root = new THREE.Group();
  const siteGroup = new THREE.Group();
  const level1Group = new THREE.Group(); // Podium + Floors BELOW activeFloor
  const level2Group = new THREE.Group(); // ACTIVE Sliced 4-Flat Floorplate + Core
  const roofGroup = new THREE.Group(); // Floors ABOVE activeFloor + Open Landscaped Rooftop
  const roomProxyGroup = new THREE.Group();

  const glazingObjects: THREE.Object3D[] = [];
  const furnitureObjects: THREE.Object3D[] = [];
  const interiorPointLights: THREE.PointLight[] = [];
  const localMaterials: THREE.Material[] = [];
  const localTextures: THREE.Texture[] = [];

  root.add(siteGroup, level1Group, level2Group, roofGroup, roomProxyGroup);

  const towerFloors = Math.max(4, Math.min(16, Math.round(bp.towerFloors ?? 12)));
  const activeFloor = Math.max(
    1,
    Math.min(
      towerFloors,
      Math.round(options?.activeTowerFloor ?? Math.max(3, Math.round(towerFloors * 0.65)))
    )
  );
  const podiumH = 4.4;
  const floorH = 3.2;
  const totalTowerTop = podiumH + towerFloors * floorH;
  const activeFloorY = podiumH + (activeFloor - 1) * floorH;

  const { floorMat, intWallMat } = resolveThemeMaterials(
    bp,
    m,
    options?.interiorTheme,
    localMaterials
  );

  // Real textured PBR architectural facade materials (eliminates flat solid-color tower look)
  const whiteFinMat = m.plaster.clone();
  whiteFinMat.color.setHex(0xf2f0eb);
  whiteFinMat.roughness = 0.78;
  whiteFinMat.envMapIntensity = 0.72;
  const whiteSlabMat = m.concrete.clone();
  whiteSlabMat.color.setHex(0xe8e5de);
  whiteSlabMat.roughness = 0.84;
  whiteSlabMat.envMapIntensity = 0.65;
  const spandrelMat = m.concrete.clone();
  spandrelMat.color.setHex(0x413d39);
  spandrelMat.roughness = 0.78;
  spandrelMat.metalness = 0.08;
  spandrelMat.envMapIntensity = 0.68;
  const deepRecessMat = m.plasterDark.clone();
  deepRecessMat.color.setHex(0x282623);
  deepRecessMat.roughness = 0.9;
  const cutCapMat = m.concrete.clone();
  cutCapMat.color.setHex(0x232528);
  cutCapMat.roughness = 0.94;
  const lobbyTileMat = m.travertine.clone();
  lobbyTileMat.color.set('#d5cfc4');
  // Architectural sky-reflective tinted glazing with subtle clearcoat
  const towerGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x365268,
    roughness: 0.05,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
    envMapIntensity: 1.65,
  });
  const litWindowMat = new THREE.MeshStandardMaterial({
    color: 0xf2dbb0,
    emissive: 0xe8b566,
    emissiveIntensity: 0.72,
    roughness: 0.25,
    metalness: 0.1,
  });
  const roofGrassMat = m.grass.clone();
  roofGrassMat.color.setHex(0x9fb886);
  const balconyDeckMat = m.travertine.clone();
  balconyDeckMat.color.setHex(0xc9bfb0);
  const drivewayMat = m.concrete.clone();
  drivewayMat.color.setHex(0x52555c);
  drivewayMat.roughness = 0.92;
  localMaterials.push(
    whiteFinMat,
    whiteSlabMat,
    spandrelMat,
    deepRecessMat,
    cutCapMat,
    lobbyTileMat,
    towerGlassMat,
    litWindowMat,
    roofGrassMat,
    balconyDeckMat,
    drivewayMat
  );

  // Site lawn (tagged so Real Satellite mode cleanly hides synthetic lawn)
  const outerLawn = new THREE.Mesh(new THREE.CircleGeometry(180, 64), m.lawnOuter);
  outerLawn.rotation.x = -Math.PI / 2;
  outerLawn.position.y = -0.05;
  outerLawn.receiveShadow = true;
  outerLawn.userData.isOuterLawn = true;
  siteGroup.add(outerLawn);

  const yardLawn = addBox(siteGroup, 49.5, 0.1, 45.5, m.grass, 0, -0.05, 0, false, true);
  yardLawn.userData.isSiteLawn = true;

  // Surrounding urban city blocks, non-overlapping avenues, crosswalks, streetlamps, trees
  addSkylineBackdrop(siteGroup, m, localMaterials, localTextures);

  // Grounded podium plinth (travertine deck seated cleanly at y=0..0.22)
  const podW = 31.6;
  const podD = 20.8;
  addBox(siteGroup, podW + 4.4, 0.22, podD + 3.6, m.travertine, 0, 0.11, 0, false, true);

  // Seamless arrival asphalt driveway apron connecting North Avenue (Z=-23) right under porte-cochère
  addBox(siteGroup, 14.0, 0.13, 12.6, drivewayMat, 0, 0.065, -16.9, false, true);
  addBox(siteGroup, 0.28, 0.16, 12.6, m.concrete, -7.14, 0.08, -16.9, false, true);
  addBox(siteGroup, 0.28, 0.16, 12.6, m.concrete, 7.14, 0.08, -16.9, false, true);

  // Grand double-height glazed reception podium (glazing recessed inside perimeter colonnade — NOT buried!)
  const lobbyHalfD = podD / 2 - 1.1; // Recessed glass line at ±9.3m
  // Solid interior core walls (East/West opaque side flanks + recessed interior back reception wall)
  addBox(level1Group, 5.2, podiumH - 0.22, podD - 2.2, spandrelMat, -podW / 2 + 2.6, podiumH / 2 + 0.11, 0, true, true);
  addBox(level1Group, 5.2, podiumH - 0.22, podD - 2.2, spandrelMat, podW / 2 - 2.6, podiumH / 2 + 0.11, 0, true, true);
  // Warm interior marble lobby floor & glowing walnut reception counter visible behind glass
  addBox(level1Group, podW - 10.4, 0.08, (podD - 2.2), lobbyTileMat, 0, 0.26, 0, false, true);
  addBox(level1Group, 6.2, 1.05, 0.85, m.walnut, 0, 0.74, -2.5, true, true);
  addBox(level1Group, 6.4, 0.06, 0.95, m.marble, 0, 1.29, -2.5, false, true);
  // Warm lobby ceiling glow panel visible from street
  addBox(level1Group, 14.0, 0.06, 8.0, litWindowMat, 0, podiumH - 0.22, 0, false, false);

  // True South & North recessed glazing curtain walls (clear glass!)
  addGlassWall(level1Group, glazingObjects, m, {
    axis: 'x',
    pos: lobbyHalfD,
    start: -podW / 2 + 5.2,
    end: podW / 2 - 5.2,
    yBottom: 0.24,
    height: podiumH - 0.52,
    mullions: 8,
    withHandles: true,
    withTransom: true,
  });
  addGlassWall(level1Group, glazingObjects, m, {
    axis: 'x',
    pos: -lobbyHalfD,
    start: -podW / 2 + 5.2,
    end: podW / 2 - 5.2,
    yBottom: 0.24,
    height: podiumH - 0.52,
    mullions: 8,
    withHandles: true,
    withTransom: true,
  });

  // Sculpted white colonnade piers standing proudly outside glass line
  for (let i = -3; i <= 3; i++) {
    addBox(level1Group, 0.56, podiumH, 0.72, whiteFinMat, i * 4.7, podiumH / 2 + 0.11, podD / 2 - 0.36);
    addBox(level1Group, 0.56, podiumH, 0.72, whiteFinMat, i * 4.7, podiumH / 2 + 0.11, -podD / 2 + 0.36);
  }
  // Crisp horizontal podium cornice canopy slab
  addBox(level1Group, podW + 1.0, 0.34, podD + 1.0, whiteFinMat, 0, podiumH + 0.02, 0);

  // Grand North arrival porte-cochère canopy with warm cedar soffit & recessed downlights
  addBox(level1Group, 11.4, 0.26, 4.8, whiteFinMat, 0, podiumH - 0.34, -podD / 2 - 2.4);
  addBox(level1Group, 10.6, 0.06, 4.2, m.cedar, 0, podiumH - 0.49, -podD / 2 - 2.4, false, false);
  // Twin structural canopy support columns grounded cleanly to driveway
  addBox(level1Group, 0.34, podiumH - 0.4, 0.34, m.matteBlackSteel, -4.9, (podiumH - 0.4) / 2, -podD / 2 - 4.3);
  addBox(level1Group, 0.34, podiumH - 0.4, 0.34, m.matteBlackSteel, 4.9, (podiumH - 0.4) / 2, -podD / 2 - 4.3);
  addSoffitDownlights(level1Group, m, [
    [-3.4, podiumH - 0.52, -podD / 2 - 2.4],
    [0, podiumH - 0.52, -podD / 2 - 2.4],
    [3.4, podiumH - 0.52, -podD / 2 - 2.4],
  ]);
  addParkedSUV(siteGroup, m, -3.2, -podD / 2 - 2.5, Math.PI / 2);
  addParkedSUV(siteGroup, m, 3.2, -podD / 2 - 2.5, Math.PI / 2);

  // Recessed South courtyard swimming pool terrace with stone coping border & ladder
  const pw = 12.0;
  const pd = 4.2;
  const pz = podD / 2 + 4.3;
  const poolLight = new THREE.PointLight(0x4ad5eb, 7.5, 16, 1.5);
  addBox(siteGroup, pw + 5.6, 0.2, pd + 2.6, m.travertine, 0, 0.1, pz, false, true);
  // Mosaic basin walls & rim coping cleanly framing recessed water
  addBox(siteGroup, pw, 0.06, pd, m.poolTile, 0, 0.05, pz, false, true);
  addBox(siteGroup, pw + 0.5, 0.08, 0.32, m.concrete, 0, 0.22, pz + pd / 2 + 0.12, false, true);
  addBox(siteGroup, pw + 0.5, 0.08, 0.32, m.concrete, 0, 0.22, pz - pd / 2 - 0.12, false, true);
  addBox(siteGroup, 0.32, 0.08, pd + 0.5, m.concrete, pw / 2 + 0.12, 0.22, pz, false, true);
  addBox(siteGroup, 0.32, 0.08, pd + 0.5, m.concrete, -pw / 2 - 0.12, 0.22, pz, false, true);
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.08, pd - 0.08), m.poolWater);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, 0.2, pz);
  waterMesh.renderOrder = 1;
  siteGroup.add(waterMesh);
  addPoolLadder(siteGroup, m, pw / 2 - 1.2, 0.22, pz - pd / 2 + 0.08);
  poolLight.position.set(0, 1.0, pz);
  siteGroup.add(poolLight);

  for (const [lx, lz] of [
    [pw / 2 + 1.5, pz - 0.9],
    [pw / 2 + 1.5, pz + 0.9],
    [-pw / 2 - 1.5, pz - 0.9],
    [-pw / 2 - 1.5, pz + 0.9],
  ]) {
    const lg = createPoolLounger(m);
    lg.position.set(lx, 0.2, lz);
    lg.rotation.y = lx > 0 ? -Math.PI / 2 : Math.PI / 2;
    siteGroup.add(lg);
    furnitureObjects.push(lg);
  }
  const umb = createPatioUmbrella(m);
  umb.position.set(pw / 2 + 2.2, 0.2, pz);
  siteGroup.add(umb);
  furnitureObjects.push(umb);

  // Landscaped podium corner hedge beds & architectural multi-puff trees
  addHedgeBed(siteGroup, m, -12.6, pz, 5.2, 1.8, 3);
  addHedgeBed(siteGroup, m, 12.6, pz, 5.2, 1.8, 7);
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tx = side * (podW / 2 + 2.8);
    const tz = -8.5 + Math.floor(i / 2) * 8.5;
    const tr = createArchitecturalTree(m, 5.8 + (i % 2) * 1.1, i + 12);
    tr.position.set(tx, 0, tz);
    siteGroup.add(tr);
  }

  // =========================================================================
  // EXACT NON-OVERLAPPING H-SHAPED FOOTPRINT (Zero Z-Fighting!)
  // West Wing:  X [-14.0 .. -3.8] (w=10.2, cx=-8.9), Z [-8.6 .. +8.6] (d=17.2)
  // East Wing:  X [+3.8 .. +14.0] (w=10.2, cx=+8.9), Z [-8.6 .. +8.6] (d=17.2)
  // Core Bridge: X [-3.8 .. +3.8] (w=7.6,  cx=0),    Z [-5.4 .. +5.4] (d=10.8)
  // =========================================================================
  const wings: Array<{ cx: number; w: number; cz: number; d: number; bays: number; isCore?: boolean }> = [
    { cx: -8.9, w: 10.2, cz: 0, d: 17.2, bays: 4 },
    { cx: 8.9, w: 10.2, cz: 0, d: 17.2, bays: 4 },
    { cx: 0, w: 7.6, cz: 0, d: 10.8, bays: 3, isCore: true },
  ];

  // Crisp exterior residential story builder (zero overlapping slab seams!)
  const addExteriorFloor = (targetGroup: THREE.Group, f: number) => {
    const fy = podiumH + (f - 1) * floorH;
    const midY = fy + floorH / 2 + 0.05;

    for (let wi = 0; wi < wings.length; wi++) {
      const wing = wings[wi];
      // Exact flush horizontal floor slab (zero overlap between wings & core!)
      addBox(
        targetGroup,
        wing.isCore ? wing.w - 0.02 : wing.w,
        0.22,
        wing.d + (wing.isCore ? 0.36 : 0.44),
        whiteSlabMat,
        wing.cx,
        fy + 0.11,
        wing.cz,
        false,
        true
      );
      // Recessed dark taupe/charcoal structural core wall
      addBox(
        targetGroup,
        wing.isCore ? wing.w - 0.04 : wing.w - 0.38,
        floorH - 0.22,
        wing.d - 0.46,
        spandrelMat,
        wing.cx,
        midY,
        wing.cz,
        false,
        true
      );

      // Protruding crisp white vertical pilaster fins + deep recessed mullioned windows on South & North
      const bayW = wing.w / wing.bays;
      for (let b = 0; b <= wing.bays; b++) {
        const fx = wing.cx - wing.w / 2 + b * bayW;
        // Skip duplicated edge fin on core bridge edges so fins never double-up
        if (!(wing.isCore && (b === 0 || b === wing.bays))) {
          addBox(targetGroup, 0.26, floorH, 0.52, whiteFinMat, fx, fy + floorH / 2, wing.cz + wing.d / 2 + 0.02);
          addBox(targetGroup, 0.26, floorH, 0.52, whiteFinMat, fx, fy + floorH / 2, wing.cz - wing.d / 2 - 0.02);
        }

        if (b < wing.bays) {
          const bcx = fx + bayW / 2;
          for (const side of [1, -1]) {
            const zFace = wing.cz + side * (wing.d / 2 - 0.23);
            const lit = (f * 7 + b * 3 + wi * 5 + (side > 0 ? 1 : 2)) % 5 === 0;
            // Opaque dark recess shadow surround
            addBox(
              targetGroup,
              bayW - 0.34,
              floorH - 0.48,
              0.12,
              deepRecessMat,
              bcx,
              midY + 0.02,
              zFace + side * 0.04,
              false,
              false
            );
            // Opaque reflective architectural glass (zero alpha flicker!)
            addBox(
              targetGroup,
              bayW - 0.48,
              floorH - 0.68,
              0.08,
              lit ? litWindowMat : towerGlassMat,
              bcx,
              midY + 0.02,
              zFace + side * 0.1,
              false,
              false
            );
            // Slim anodized bronze center mullion & horizontal transom bar
            addBox(
              targetGroup,
              0.055,
              floorH - 0.64,
              0.1,
              m.bronzeMetal,
              bcx,
              midY + 0.02,
              zFace + side * 0.12,
              false,
              false
            );
            addBox(
              targetGroup,
              bayW - 0.44,
              0.055,
              0.1,
              m.bronzeMetal,
              bcx,
              midY + 0.62,
              zFace + side * 0.12,
              false,
              false
            );
          }
        }
      }

      // Outer East/West wing flanks AND inner H-well walls with properly proud mullioned windows
      if (!wing.isCore) {
        const sideBays = 5;
        const sbD = wing.d / sideBays;
        for (const sideSign of [-1, 1]) {
          const sideX = wing.cx + sideSign * (wing.w / 2);
          for (let b = 0; b <= sideBays; b++) {
            const fz = wing.cz - wing.d / 2 + b * sbD;
            addBox(targetGroup, 0.44, floorH, 0.24, whiteFinMat, sideX - sideSign * 0.04, fy + floorH / 2, fz);
            if (b < sideBays) {
              const bcz = fz + sbD / 2;
              const isLit = (f * 3 + b * 5 + (sideSign > 0 ? 1 : 0)) % 6 === 0;
              // Dark recess frame proud of spandrel core wall (at sideX - sideSign*0.19)
              const xCore = sideX - sideSign * 0.19;
              addBox(
                targetGroup,
                0.08,
                floorH - 0.56,
                sbD - 0.34,
                deepRecessMat,
                xCore + sideSign * 0.04,
                midY + 0.02,
                bcz,
                false,
                false
              );
              addBox(
                targetGroup,
                0.07,
                floorH - 0.76,
                sbD - 0.5,
                isLit ? litWindowMat : towerGlassMat,
                xCore + sideSign * 0.08,
                midY + 0.02,
                bcz,
                false,
                false
              );
              addBox(
                targetGroup,
                0.085,
                floorH - 0.72,
                0.055,
                m.bronzeMetal,
                xCore + sideSign * 0.1,
                midY + 0.02,
                bcz,
                false,
                false
              );
            }
          }
        }

        // Stacked cantilevered glass balconies on South & North wing fronts
        for (const zDir of [1, -1]) {
          const balZ = wing.cz + zDir * (wing.d / 2 + 0.72);
          addBox(
            targetGroup,
            wing.w - 0.24,
            0.14,
            1.28,
            whiteFinMat,
            wing.cx,
            fy + 0.11,
            balZ,
            false,
            true
          );
          addBox(
            targetGroup,
            wing.w - 0.36,
            0.04,
            1.16,
            balconyDeckMat,
            wing.cx,
            fy + 0.2,
            balZ,
            false,
            true
          );
          addGlassBalustrade(targetGroup, glazingObjects, m, {
            axis: 'x',
            x: wing.cx,
            yBottom: fy + 0.21,
            z: balZ + zDir * 0.58,
            length: wing.w - 0.36,
            height: 0.98,
          });
          // Subtle side glass privacy returns on each balcony
          addBox(targetGroup, 0.08, 1.05, 1.24, whiteFinMat, wing.cx - wing.w / 2 + 0.16, fy + 0.7, balZ, false, false);
          addBox(targetGroup, 0.08, 1.05, 1.24, whiteFinMat, wing.cx + wing.w / 2 - 0.16, fy + 0.7, balZ, false, false);
        }
      }
    }
  };

  // Slice cleanly: floors < activeFloor in level1Group, activeFloor in level2Group, floors > activeFloor in roofGroup
  for (let f = 1; f <= towerFloors; f++) {
    if (f < activeFloor) addExteriorFloor(level1Group, f);
    else if (f > activeFloor) addExteriorFloor(roofGroup, f);
  }

  // =========================================================================
  // OPEN LANDSCAPED ROOFTOP GARDEN TERRACE (FIXED — NO SOLID HOVERING LID!)
  // =========================================================================
  const addRoofParapetEdge = (w: number, d: number, x: number, z: number) => {
    addBox(roofGroup, w, 0.95, d, whiteFinMat, x, totalTowerTop + 0.7, z, false, true);
    addBox(roofGroup, w + 0.06, 0.09, d + 0.06, m.bronzeMetal, x, totalTowerTop + 1.2, z, false, false);
  };
  for (const wing of wings) {
    // Structural roof slab
    addBox(
      roofGroup,
      wing.isCore ? wing.w - 0.02 : wing.w + 0.32,
      0.26,
      wing.d + 0.32,
      whiteFinMat,
      wing.cx,
      totalTowerTop + 0.13,
      wing.cz,
      false,
      true
    );
    // Crisp open travertine terrace deck pavers
    addBox(
      roofGroup,
      wing.w - 0.4,
      0.06,
      wing.d - 0.4,
      m.travertine,
      wing.cx,
      totalTowerTop + 0.28,
      wing.cz,
      false,
      true
    );
    // South & North perimeter parapet walls with bronze coping
    addRoofParapetEdge(wing.w + 0.36, 0.26, wing.cx, wing.cz + wing.d / 2 + 0.06);
    addRoofParapetEdge(wing.w + 0.36, 0.26, wing.cx, wing.cz - wing.d / 2 - 0.06);
    // Outer East & West parapet walls (skip shared inner core seam)
    if (!wing.isCore) {
      const outerSide = wing.cx < 0 ? -1 : 1;
      addRoofParapetEdge(0.26, wing.d + 0.36, wing.cx + outerSide * (wing.w / 2 + 0.06), wing.cz);
    }
  }

  // Rooftop manicured green lawn beds, curbing, organic trees, pergolas & mechanical bulkhead
  for (const lx of [-8.9, 8.9]) {
    addBox(roofGroup, 7.6, 0.18, 12.8, m.concrete, lx, totalTowerTop + 0.36, 0, false, true);
    addBox(roofGroup, 7.1, 0.12, 12.3, roofGrassMat, lx, totalTowerTop + 0.44, 0, false, true);
    const rt1 = createArchitecturalTree(m, 3.8, lx < 0 ? 31 : 47);
    rt1.position.set(lx, totalTowerTop + 0.48, -3.8);
    roofGroup.add(rt1);
    const rt2 = createArchitecturalTree(m, 3.4, lx < 0 ? 33 : 51);
    rt2.position.set(lx, totalTowerTop + 0.48, 3.8);
    roofGroup.add(rt2);
    addHedgeBed(roofGroup, m, lx - 2.3, 0, 1.4, 5.2, lx < 0 ? 2 : 5);
  }
  // Properly framed stair/lift bulkhead penthouse with dark louver vents
  addBox(roofGroup, 4.8, 2.7, 4.2, spandrelMat, 0, totalTowerTop + 1.61, -2.5, true, true);
  addBox(roofGroup, 5.1, 0.22, 4.5, whiteFinMat, 0, totalTowerTop + 3.04, -2.5, false, true);
  addBox(roofGroup, 1.8, 0.85, 0.08, m.bronzeMetal, 0, totalTowerTop + 1.85, -0.36, false, false);
  addArchitecturalPergola(roofGroup, m, {
    x: 0,
    yBottom: totalTowerTop + 0.3,
    z: 2.5,
    width: 6.0,
    depth: 4.0,
    height: 2.7,
    rafters: 12,
  });

  // =========================================================================
  // ACTIVE SLICEABLE 4-FLAT ARCHITECTURAL FLOORPLATE (ZERO-COLLISION LAYOUT!)
  // =========================================================================
  const intY = activeFloorY + 0.22;
  const wallH = floorH - 0.42; // 2.78m clean architectural cutaway height

  // Helper to add a crisp cutaway wall topped with dark charcoal section-cut cap
  const addCutWall = (
    w: number,
    d: number,
    x: number,
    z: number,
    mat: THREE.Material = intWallMat,
    h = wallH
  ) => {
    addBox(level2Group, w, h, d, mat, x, intY + h / 2, z, true, true);
    addBox(level2Group, w + 0.012, 0.055, d + 0.012, cutCapMat, x, intY + h + 0.027, z, false, false);
  };

  // Helper to add a crisp open wooden door leaf + frame inside any doorway opening
  const addOpenDoorLeaf = (x: number, z: number, rotY: number, width = 0.92) => {
    const dg = new THREE.Group();
    dg.position.set(x, intY, z);
    dg.rotation.y = rotY;
    const leaf = addBox(dg, width, 2.08, 0.055, m.oakFurniture, width / 2, 1.04, 0, true, true);
    addBox(leaf, 0.12, 0.03, 0.09, m.brushedBrass, width * 0.36, 0.0, 0.02, false, false);
    level2Group.add(dg);
  };

  // Non-overlapping floorplate structural slabs & finished flooring
  for (const wing of wings) {
    addBox(
      level2Group,
      wing.isCore ? wing.w - 0.02 : wing.w,
      0.22,
      wing.d + (wing.isCore ? 0.36 : 0.44),
      whiteSlabMat,
      wing.cx,
      activeFloorY + 0.11,
      wing.cz,
      true,
      true
    );
  }
  addBox(level2Group, 10.0, 0.04, 16.9, floorMat, -8.9, intY + 0.02, 0, false, true);
  addBox(level2Group, 10.0, 0.04, 16.9, floorMat, 8.9, intY + 0.02, 0, false, true);
  addBox(level2Group, 7.56, 0.04, 10.6, lobbyTileMat, 0, intY + 0.02, 0, false, true);

  // ---- CENTRAL CORE: TWIN ELEVATOR SHAFTS, LIFT LOBBY & DOGLEG FIRE STAIRCASE ----
  // Outer recessed H-well core walls
  addCutWall(7.6, 0.2, 0, 5.3, whiteFinMat);
  addCutWall(7.6, 0.2, 0, -5.3, whiteFinMat);

  // Twin side-by-side elevator shafts on South core flank (Z: +2.0 .. +5.3, X: -2.6 .. +2.6)
  addCutWall(0.2, 3.2, -2.6, 3.65, whiteFinMat);
  addCutWall(0.2, 3.2, 0, 3.65, whiteFinMat);
  addCutWall(0.2, 3.2, 2.6, 3.65, whiteFinMat);
  // Front shaft wall WITH real doorway openings for BOTH elevators (NEVER burying the doors!)
  addCutWall(0.75, 0.2, -2.32, 2.0, whiteFinMat);
  addCutWall(1.36, 0.2, 0, 2.0, whiteFinMat);
  addCutWall(0.75, 0.2, 2.32, 2.0, whiteFinMat);
  for (const ex of [-1.3, 1.3]) {
    // Deep dark hollow shaft floor + cab guide rails
    addBox(level2Group, 2.4, 0.08, 3.0, deepRecessMat, ex, intY + 0.04, 3.65, false, true);
    addBox(level2Group, 2.1, 0.14, 2.4, m.plasterDark, ex, intY + 0.25, 3.65, false, true);
    addBox(level2Group, 0.08, 2.6, 0.08, m.matteBlackSteel, ex - 1.15, intY + 1.3, 3.65, false, false);
    addBox(level2Group, 0.08, 2.6, 0.08, m.matteBlackSteel, ex + 1.15, intY + 1.3, 3.65, false, false);
    // Cleanly framed brushed steel bi-parting elevator doors facing the central lobby (-Z)
    addBox(level2Group, 0.56, 2.16, 0.05, m.chrome, ex - 0.3, intY + 1.08, 2.0, false, false);
    addBox(level2Group, 0.56, 2.16, 0.05, m.chrome, ex + 0.3, intY + 1.08, 2.0, false, false);
    addBox(level2Group, 0.03, 2.16, 0.07, m.matteBlackSteel, ex, intY + 1.08, 2.0, false, false);
    addBox(level2Group, 1.32, 0.09, 0.24, m.matteBlackSteel, ex, intY + 2.2, 2.0, false, false);
  }
  // Illuminated brushed brass elevator call button panel on center pier
  addBox(level2Group, 0.18, 0.42, 0.04, m.brushedBrass, 0, intY + 1.25, 1.88, false, false);

  // Double-run concrete dogleg fire staircase on North core flank (Z: -5.3 .. -2.0, X: -2.8 .. +2.8)
  addCutWall(0.2, 3.2, -2.8, -3.65, whiteFinMat);
  addCutWall(0.2, 3.2, 2.8, -3.65, whiteFinMat);
  // Front stair wall with real 1.05m fire-door opening at X = -2.1..-1.05
  addCutWall(0.65, 0.2, -2.48, -2.0, whiteFinMat);
  addCutWall(3.85, 0.2, 0.92, -2.0, whiteFinMat);
  addOpenDoorLeaf(-2.12, -1.9, 0.5, 0.9);
  // Central concrete divider spine wall inside stairwell
  addCutWall(3.3, 0.14, -0.35, -3.65, m.concrete, 2.55);
  // Mid-landing slab cleanly fitted at east end (X: +1.4..+2.7, Z: -5.2..-2.1)
  addBox(level2Group, 1.32, 0.16, 3.05, m.concrete, 2.04, intY + 1.34, -3.65, true, true);
  // Lower flight rising +X (9 solid treads, intY -> intY+1.35)
  for (let s = 0; s < 9; s++) {
    const sx = -1.65 + s * 0.34;
    const sy = intY + 0.075 + s * 0.15;
    addBox(level2Group, 0.34, 0.15, 1.38, m.concrete, sx, sy, -2.84, true, true);
  }
  // Upper flight climbing back -X (9 solid treads, intY+1.35 -> intY+2.68, flush under wall top!)
  for (let s = 0; s < 9; s++) {
    const sx = 1.18 - s * 0.34;
    const sy = intY + 1.48 + s * 0.145;
    addBox(level2Group, 0.34, 0.145, 1.38, m.concrete, sx, sy, -4.46, true, true);
  }
  // Matte-black steel handrails along both stair runs
  for (const [rz, ry0, rotZ] of [
    [-2.84, intY + 0.95, 0.42],
    [-4.46, intY + 2.35, -0.42],
  ] as Array<[number, number, number]>) {
    const rail = addBox(level2Group, 3.2, 0.045, 0.045, m.matteBlackSteel, -0.25, ry0 + 0.55, rz + 0.66, false, false);
    rail.rotation.z = rotZ;
  }

  // Party demising walls separating Flat A/B (West) and Flat D/C (East)
  addCutWall(10.2, 0.22, -8.9, 0, intWallMat);
  addCutWall(10.2, 0.22, 8.9, 0, intWallMat);

  // Core-to-wing demising walls at X = ±3.8 with clean 1.05m framed apartment entry doors!
  for (const xSign of [-1, 1] as const) {
    const wx = xSign * 3.8;
    // Outer shadow-well flanks closing flats cleanly behind Z = ±5.3
    addCutWall(0.22, 3.3, wx, 6.95, whiteFinMat);
    addCutWall(0.22, 3.3, wx, -6.95, whiteFinMat);
    // Short stub framing South apartment entry doorway (doorway gap Z = +0.65 .. +1.70)
    addCutWall(0.22, 0.6, wx, 0.3, intWallMat);
    addCutWall(0.22, 3.6, wx, 3.5, intWallMat);
    // Short stub framing North apartment entry doorway (doorway gap Z = -1.70 .. -0.65)
    addCutWall(0.22, 0.6, wx, -0.3, intWallMat);
    addCutWall(0.22, 3.6, wx, -3.5, intWallMat);
    // Open oak apartment entry door leaves swinging gently inward
    addOpenDoorLeaf(wx, 0.7, xSign < 0 ? Math.PI - 0.65 : 0.65, 0.92);
    addOpenDoorLeaf(wx, -0.7, xSign < 0 ? Math.PI + 0.65 : -0.65, 0.92);
  }

  // Warm ambient lobby lighting
  const lobbyLight = new THREE.PointLight(0xfff1d8, 12, 11, 1.5);
  lobbyLight.position.set(0, intY + 2.4, 0);
  level2Group.add(lobbyLight);
  interiorPointLights.push(lobbyLight);

  // =========================================================================
  // REUSABLE ZERO-COLLISION CORNER FLAT BUILDER (Local u: 0..10.2, v: 0..8.6)
  // u=0 is lobby wall (X=±3.8), u=10.2 is outer skyline window (X=±14.0)
  // v=0 is party wall (Z=0),    v=8.6  is balcony sliding wall (Z=±8.6)
  // =========================================================================
  const furnishCornerFlat = (opts: {
    id: 'flat-a' | 'flat-b' | 'flat-c' | 'flat-d';
    xSign: -1 | 1;
    zSign: -1 | 1;
    isHeroSuite?: boolean;
  }) => {
    // Transform flat local coords (u, v) -> world (x, z)
    const fx = (u: number) => opts.xSign * (3.8 + u);
    const fz = (v: number) => opts.zSign * v;
    const flatY = intY + 0.04;

    // Helper for placing cut wall using local (u, v) box size (su, sv) centered at (u, v)
    const flatWall = (su: number, sv: number, u: number, v: number, mat: THREE.Material = intWallMat) => {
      addCutWall(su, sv, fx(u), fz(v), mat);
    };

    // 1. Exterior Structural Perimeter + Panoramic Glazing + Balcony Deck
    // Outer wing corner piers + skyline window bay
    flatWall(0.22, 3.6, 10.1, 1.9, whiteFinMat);
    addGlassWall(level2Group, glazingObjects, m, {
      axis: 'z',
      pos: fx(10.1),
      start: Math.min(fz(3.7), fz(8.4)),
      end: Math.max(fz(3.7), fz(8.4)),
      yBottom: intY,
      height: wallH,
      mullions: 2,
      withTransom: true,
      withCurtains: Boolean(opts.isHeroSuite),
    });
    // Balcony panoramic glass wall framed cleanly between outer corner pier and inner core wall
    flatWall(0.35, 0.22, 0.2, 8.5, whiteFinMat);
    flatWall(0.42, 0.22, 6.75, 8.5, whiteFinMat);
    flatWall(0.35, 0.22, 10.0, 8.5, whiteFinMat);
    addGlassWall(level2Group, glazingObjects, m, {
      axis: 'x',
      pos: fz(8.5),
      start: Math.min(fx(0.4), fx(6.5)),
      end: Math.max(fx(0.4), fx(6.5)),
      yBottom: intY,
      height: wallH,
      mullions: 4,
      withHandles: true,
      withTransom: true,
      withCurtains: Boolean(opts.isHeroSuite),
    });
    addGlassWall(level2Group, glazingObjects, m, {
      axis: 'x',
      pos: fz(8.5),
      start: Math.min(fx(7.0), fx(9.8)),
      end: Math.max(fx(7.0), fx(9.8)),
      yBottom: intY,
      height: wallH,
      mullions: 2,
      withTransom: true,
    });

    // Private Cantilevered Balcony Slab, Decking, Railing & Outdoor Lounge Chairs
    const balZ = fz(9.32);
    addBox(level2Group, 10.0, 0.14, 1.38, whiteFinMat, fx(5.1), activeFloorY + 0.11, balZ, false, true);
    addBox(level2Group, 9.8, 0.04, 1.24, balconyDeckMat, fx(5.1), activeFloorY + 0.2, balZ, false, true);
    addGlassBalustrade(level2Group, glazingObjects, m, {
      axis: 'x',
      x: fx(5.1),
      yBottom: activeFloorY + 0.21,
      z: fz(9.94),
      length: 9.84,
      height: 0.96,
    });
    // Balcony furniture
    const bc1 = createLoungeChair(m);
    bc1.scale.setScalar(0.68);
    bc1.position.set(fx(4.3), activeFloorY + 0.22, fz(9.25));
    bc1.rotation.y = opts.zSign > 0 ? Math.PI * 0.85 : Math.PI * 0.15;
    level2Group.add(bc1);
    furnitureObjects.push(bc1);
    const bc2 = createLoungeChair(m);
    bc2.scale.setScalar(0.68);
    bc2.position.set(fx(5.9), activeFloorY + 0.22, fz(9.25));
    bc2.rotation.y = opts.zSign > 0 ? -Math.PI * 0.85 : -Math.PI * 0.15;
    level2Group.add(bc2);
    furnitureObjects.push(bc2);
    const bp1 = createPlanter(m, 0.72);
    bp1.position.set(fx(1.2), activeFloorY + 0.22, fz(9.28));
    level2Group.add(bp1);
    furnitureObjects.push(bp1);

    // 2. Clean Internal Bedroom & Bathroom Partitions (with real doorway openings!)
    // Vertical wall at u=6.75 separating Living from Bath/Bedroom (open doorway gap v=4.1..5.0!)
    flatWall(0.15, 4.0, 6.75, 2.1); // Bath west wall
    flatWall(0.15, 3.45, 6.75, 6.75); // Bedroom west wall
    addOpenDoorLeaf(fx(6.75), fz(4.15), opts.xSign < 0 ? Math.PI - 0.55 : 0.55, 0.86);
    // Horizontal wall at v=3.62 separating Bathroom (v=0..3.55) from Primary Bedroom (v=3.7..8.4)
    flatWall(1.9, 0.15, 9.05, 3.62); // Solid wall segment behind vanity
    flatWall(0.32, 0.15, 6.95, 3.62); // Small stub forming en-suite door gap u=7.1..8.05
    addOpenDoorLeaf(fx(8.05), fz(3.62), opts.zSign > 0 ? Math.PI + 0.5 : -0.5, 0.84);

    // 3. Entry Foyer & Dining Nook (u: 0.2..3.1, v: 0.2..4.1) — CLEAR path from entry door!
    const artEntry = createFramedArt(m, m.art3, 0.82, 0.82, true);
    artEntry.position.set(fx(1.8), flatY + 1.55, fz(0.16));
    artEntry.rotation.y = opts.zSign > 0 ? 0 : Math.PI;
    level2Group.add(artEntry);
    const din = createDiningSet(m);
    din.scale.setScalar(0.58);
    din.position.set(fx(1.8), flatY, fz(2.85));
    level2Group.add(din);
    furnitureObjects.push(din);

    // 4. Compact Proportional Modern Apartment Kitchen (u: 0.12..2.5, v: 4.5..7.9)
    // Back counter + stainless French-door fridge flush against inner lobby wall (u=0.14)!
    const kitch = createApartmentKitchen(m);
    kitch.position.set(fx(0.14), flatY, fz(6.15));
    kitch.rotation.y = opts.xSign < 0 ? Math.PI : 0; // Face +u (inward toward living suite!)
    level2Group.add(kitch);
    furnitureObjects.push(kitch);

    // 5. Signature Panoramic Living Suite (u: 3.15..6.6, v: 0.2..8.3)
    const livU = 4.95;
    // Plush woven living rug cleanly centered between TV wall & sofa
    const rug = addBox(level2Group, 2.75, 0.02, 3.3, m.rugLiving, fx(livU), flatY + 0.008, fz(4.15), false, true);
    rug.receiveShadow = true;
    // Backlit Calacatta marble TV feature wall flush on party wall (v=0.18)
    addBacklitMarbleTvWall(level2Group, m, {
      axis: 'x',
      x: fx(livU),
      yBottom: flatY,
      z: fz(0.14),
      width: 3.2,
      height: wallH - 0.12,
      facingPositive: opts.zSign > 0,
    });
    // Round beveled marble coffee table (clear 0.5m walkway to sofa chaise!)
    const ct = createCoffeeTable(m);
    ct.scale.setScalar(0.8);
    ct.position.set(fx(livU), flatY, fz(2.65));
    level2Group.add(ct);
    furnitureObjects.push(ct);
    // Sectional boucle sofa facing straight at the TV wall (rotation.y=Math.PI when zSign>0 -> faces -Z!)
    const sofa = createSectionalSofa(m);
    sofa.scale.setScalar(0.74);
    sofa.position.set(fx(livU), flatY, fz(5.25));
    sofa.rotation.y = opts.zSign > 0 ? Math.PI : 0;
    level2Group.add(sofa);
    furnitureObjects.push(sofa);
    // Tall architectural tropical planter beside sunlit balcony glass
    const livPlant = createPlanter(m, opts.isHeroSuite ? 1.25 : 1.0);
    livPlant.position.set(fx(6.15), flatY, fz(7.55));
    level2Group.add(livPlant);
    furnitureObjects.push(livPlant);

    // 6. Primary Bedroom (u: 6.9..10.0, v: 3.7..8.4)
    const bedRug = addBox(level2Group, 2.45, 0.02, 2.8, m.rugBed, fx(8.5), flatY + 0.006, fz(6.25), false, true);
    bedRug.receiveShadow = true;
    const bed = createBedSuite(m, true);
    bed.scale.setScalar(0.68);
    // Headboard anchored flush against partition wall (u=6.92), bed pointing +u toward outer corner skyline view!
    bed.position.set(fx(7.85), flatY, fz(6.45));
    bed.rotation.y = opts.xSign < 0 ? -Math.PI / 2 : Math.PI / 2;
    level2Group.add(bed);
    furnitureObjects.push(bed);
    // Built-in walnut floor-to-ceiling wardrobe along bedroom north wall (v=3.92)
    addBox(level2Group, 1.85, wallH - 0.16, 0.56, m.walnut, fx(8.85), flatY + (wallH - 0.16) / 2, fz(4.02), true, true);

    // 7. En-suite Tiled Bathroom (u: 6.85..9.98, v: 0.12..3.52) — STRICTLY INSIDE WALLS!
    addBox(level2Group, 3.08, 0.032, 3.36, m.bathTile, fx(8.42), flatY + 0.012, fz(1.82), false, true);
    // Freestanding oval soaking tub along outer window wall
    const tub = createSoakingTub(m);
    tub.scale.setScalar(0.76);
    tub.position.set(fx(9.28), flatY + 0.02, fz(1.25));
    level2Group.add(tub);
    furnitureObjects.push(tub);
    // Frameless glass walk-in rain shower in inner corner (u: 7.0..8.1, v: 0.2..1.35)
    addBox(level2Group, 0.03, 2.2, 1.12, m.glassRailing, fx(8.05), flatY + 1.1, fz(0.78), false, false);
    addBox(level2Group, 0.3, 0.035, 0.3, m.brushedBrass, fx(7.45), flatY + 2.22, fz(0.7), false, false);
    // Floating walnut vanity with round backlit mirror flush against v=3.5 wall facing -v
    const van = createVanity(m, false);
    van.scale.setScalar(0.84);
    van.position.set(fx(8.95), flatY + 0.02, fz(3.22));
    van.rotation.y = opts.zSign > 0 ? Math.PI : 0;
    level2Group.add(van);
    furnitureObjects.push(van);
    // Ceramic WC toilet neatly positioned beside shower
    const wc = createToilet(m);
    wc.scale.setScalar(0.92);
    wc.position.set(fx(7.42), flatY + 0.02, fz(2.85));
    wc.rotation.y = opts.xSign < 0 ? -Math.PI / 2 : Math.PI / 2;
    level2Group.add(wc);
    furnitureObjects.push(wc);

    // Practical warm interior lighting inside each living suite
    const pl = new THREE.PointLight(0xfff0d6, opts.isHeroSuite ? 22 : 13, 12, 1.45);
    pl.position.set(fx(livU), flatY + wallH - 0.35, fz(4.1));
    level2Group.add(pl);
    interiorPointLights.push(pl);

    // Invisible raycast proxy box so clicking any flat in the cutaway selects & flies inside!
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(9.8, wallH, 8.2),
      proxyMat
    );
    proxy.position.set(fx(5.1), intY + wallH / 2, fz(4.3));
    proxy.userData.roomId = opts.id;
    proxy.userData.level = 2;
    proxy.layers.set(1);
    roomProxyGroup.add(proxy);
  };

  // Shared invisible material for clickable room hitboxes
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });

  // Furnish ALL 4 precision corner apartments!
  furnishCornerFlat({ id: 'flat-a', xSign: -1, zSign: 1, isHeroSuite: true });
  furnishCornerFlat({ id: 'flat-b', xSign: -1, zSign: -1 });
  furnishCornerFlat({ id: 'flat-c', xSign: 1, zSign: -1 });
  furnishCornerFlat({ id: 'flat-d', xSign: 1, zSign: 1 });

  // Photography-grade camera angles computed directly from flat local coords (zero wall clipping!)
  const makeFlatCamera = (xSign: -1 | 1, zSign: -1 | 1) => ({
    cameraPos: [xSign * (3.8 + 4.35), intY + 1.56, zSign * 7.45] as [number, number, number],
    cameraTarget: [xSign * (3.8 + 4.75), intY + 1.15, zSign * 1.1] as [number, number, number],
    markerPos: [xSign * (3.8 + 5.1), intY + 2.2, zSign * 4.4] as [number, number, number],
  });
  const camA = makeFlatCamera(-1, 1);
  const camB = makeFlatCamera(-1, -1);
  const camC = makeFlatCamera(1, -1);
  const camD = makeFlatCamera(1, 1);

  const rooms: RoomDefinition[] = [
    {
      id: 'exterior-hero',
      name: `${bp.name} (${towerFloors} Floors)`,
      shortLabel: 'Tower',
      level: 0,
      dimensions: `${towerFloors} Stories · ${Math.round(totalTowerTop)} m`,
      areaSqm: towerFloors * 352,
      ceilingHeight: `${floorH.toFixed(1)} m / floor`,
      description: bp.tagline,
      cameraPos: [34, Math.max(20, totalTowerTop * 0.62), 48],
      cameraTarget: [0, totalTowerTop * 0.44, 0],
      markerPos: [0, totalTowerTop + 1.8, 0],
      preferredView: 'exterior',
    },
    {
      id: 'floorplate-cutaway',
      name: `Floor ${activeFloor} · Full Floorplate`,
      shortLabel: `F${activeFloor} Plan`,
      level: 2,
      dimensions: '28.0 × 17.2 m (4 Flats)',
      areaSqm: 352,
      ceilingHeight: 'Open cutaway',
      description:
        'Sliced architectural floorplate exposing all 4 furnished flats around the twin elevator shafts and double-run fire staircase.',
      cameraPos: [-13, activeFloorY + 22.5, 24.5],
      cameraTarget: [0, activeFloorY + 1.0, 0.4],
      markerPos: [0, activeFloorY + 3.2, 0],
      preferredView: 'cutaway',
    },
    {
      id: 'flat-a',
      name: `Flat A · Floor ${activeFloor} (3BHK SW)`,
      shortLabel: 'Flat A',
      level: 2,
      dimensions: '10.2 × 8.6 m + Balcony',
      areaSqm: 88,
      ceilingHeight: `${wallH.toFixed(1)} m`,
      description:
        'Signature corner suite featuring backlit Calacatta marble TV wall, fluted walnut slats, compact island kitchen, walk-in rain shower, and skyline balcony.',
      ...camA,
      preferredView: 'cutaway',
    },
    {
      id: 'flat-b',
      name: `Flat B · Floor ${activeFloor} (2BHK NW)`,
      shortLabel: 'Flat B',
      level: 2,
      dimensions: '10.2 × 8.6 m + Balcony',
      areaSqm: 82,
      ceilingHeight: `${wallH.toFixed(1)} m`,
      description:
        'Quiet garden-facing two-bedroom residence with backlit marble media wall, dining nook, modern island kitchen, and en-suite soaking tub.',
      ...camB,
      preferredView: 'cutaway',
    },
    {
      id: 'flat-c',
      name: `Flat C · Floor ${activeFloor} (2BHK NE)`,
      shortLabel: 'Flat C',
      level: 2,
      dimensions: '10.2 × 8.6 m + Balcony',
      areaSqm: 82,
      ceilingHeight: `${wallH.toFixed(1)} m`,
      description:
        'Bright north-east corner flat overlooking city towers with open-plan living/dining, stainless kitchen, and private skyline balcony.',
      ...camC,
      preferredView: 'cutaway',
    },
    {
      id: 'flat-d',
      name: `Flat D · Floor ${activeFloor} (3BHK SE)`,
      shortLabel: 'Flat D',
      level: 2,
      dimensions: '10.2 × 8.6 m + Balcony',
      areaSqm: 88,
      ceilingHeight: `${wallH.toFixed(1)} m`,
      description:
        'Sunlit south-east terrace residence with panoramic glazing, marble TV feature wall, modern kitchen, and glass rain shower en-suite.',
      ...camD,
      preferredView: 'cutaway',
    },
    {
      id: 'street-arrival',
      name: 'Podium Arrival & Pool',
      shortLabel: 'Podium',
      level: 0,
      dimensions: `${podW} × ${podD} m podium`,
      areaSqm: Math.round(podW * podD),
      ceilingHeight: 'Open sky',
      description: 'Double-height glazed reception lobby with porte-cochère canopy, arrival driveway, and courtyard swimming pool terrace.',
      cameraPos: [20, 6.2, 26],
      cameraTarget: [0, 3.4, 2.0],
      markerPos: [0, 2.2, pz],
      preferredView: 'exterior',
    },
  ];

  // World-space UV normalization
  const tileSizeByMat = new Map<THREE.Material, number>([
    [floorMat, 2.6],
    [intWallMat, 3.2],
    [whiteFinMat, 3.4],
    [spandrelMat, 3.2],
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
      const owned = obj.userData?.ownedMaterials as THREE.Material[] | undefined;
      if (Array.isArray(owned)) owned.forEach((mat) => mat.dispose());
    });
    localMaterials.forEach((lm) => lm.dispose());
    localTextures.forEach((lt) => lt.dispose());
    proxyMat.dispose();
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
    totalAreaSqm: towerFloors * 352,
    level1Area: Math.round(podW * podD),
    level2Area: 352,
    isTower: true,
    towerFloors,
    activeTowerFloor: activeFloor,
    towerFloorHeight: floorH,
    podiumHeight: podiumH,
  };
}

export function buildFromBlueprint(
  bp: ArchitecturalBlueprint,
  m: ArchitecturalMaterials,
  options?: BuildBlueprintOptions
): GeneratedBuildingResult {
  if (bp.buildingKind === 'tower' || bp.style === 'luxury-tower') {
    return buildTowerFromBlueprint(bp, m, options);
  }

  const root = new THREE.Group();
  const siteGroup = new THREE.Group();
  const level1Group = new THREE.Group();
  const level2Group = new THREE.Group();
  const roofGroup = new THREE.Group();
  const roomProxyGroup = new THREE.Group();

  const glazingObjects: THREE.Object3D[] = [];
  const furnitureObjects: THREE.Object3D[] = [];
  const interiorPointLights: THREE.PointLight[] = [];
  const localMaterials: THREE.Material[] = [];

  root.add(siteGroup, level1Group, level2Group, roofGroup, roomProxyGroup);

  // Clone base materials to apply AI-selected wall / roof colors while preserving full PBR normal & roughness maps!
  const extWallMat = m.plaster.clone();
  extWallMat.color.set(bp.palette.exteriorWall);
  localMaterials.push(extWallMat);

  const roofMat = m.roofMembrane.clone();
  roofMat.color.set(bp.palette.roofColor);
  localMaterials.push(roofMat);

  const accentMat =
    bp.palette.accentCladding === 'concrete'
      ? m.concrete
      : bp.palette.accentCladding === 'plasterDark'
        ? m.plasterDark
        : bp.palette.accentCladding === 'walnut'
          ? m.walnut
          : m.cedar;

  const { floorMat, intWallMat } = resolveThemeMaterials(
    bp,
    m,
    options?.interiorTheme,
    localMaterials
  );

  // Show urban skyline outside windows when requested or urban-loft style
  if (bp.features.hasSkylineView || bp.style === 'urban-loft') {
    addSkylineBackdrop(siteGroup, m, localMaterials);
  }

  const W = bp.footprintWidth;
  const D = bp.footprintDepth;
  const halfW = W / 2;
  const halfD = D / 2;
  const wallH = bp.wallHeight;
  const l1Y = 0.24;
  const l2Y = l1Y + wallH + 0.2;
  const roofBaseY = bp.stories === 2 ? l2Y + wallH : l1Y + wallH;

  // =========================================================================
  // 1. SITE, TERRACE, OPTIONAL POOL & LANDSCAPING
  // =========================================================================
  const outerLawn = new THREE.Mesh(new THREE.CircleGeometry(140, 64), m.lawnOuter);
  outerLawn.rotation.x = -Math.PI / 2;
  outerLawn.position.y = -0.04;
  outerLawn.receiveShadow = true;
  outerLawn.userData.isOuterLawn = true;
  siteGroup.add(outerLawn);

  const contact = new THREE.Mesh(new THREE.PlaneGeometry(W + 10, D + 10), m.contactShadow);
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, -0.015, 0.8);
  siteGroup.add(contact);

  const yardLawn = addBox(siteGroup, 36, 0.12, 34, m.grass, 0, -0.06, 2.0, false, true);
  yardLawn.userData.isSiteLawn = true;

  // Architectural foundation plinth with recessed warm LED perimeter riser
  addBox(siteGroup, W + 0.55, 0.22, D + 0.55, m.concrete, 0, 0.09, 0);
  addBox(siteGroup, W + 0.58, 0.025, 0.04, m.emissiveWarm, 0, 0.03, halfD + 0.28, false, false);

  // Sunlit south limestone terrace scaled to house width + timber deck transition
  addBox(siteGroup, W + 4.4, 0.16, 4.0, m.travertine, 0, 0.08, halfD + 2.0, false, true);
  addBox(siteGroup, W + 4.44, 0.04, 0.08, m.bronzeMetal, 0, 0.14, halfD + 4.02);

  // Cantilevered steel & cedar terrace pergola + sunken-feel fire-pit lounge on West wing
  const pergolaW = Math.min(5.2, W * 0.36);
  const pergolaX = -halfW + pergolaW * 0.48 - 0.6;
  addArchitecturalPergola(siteGroup, m, {
    x: pergolaX,
    yBottom: 0.16,
    z: halfD + 2.0,
    width: pergolaW,
    depth: 3.4,
    height: wallH - 0.15,
    rafters: Math.max(9, Math.round(pergolaW / 0.32)),
  });

  // Entry stepping stones & architectural concrete arrival driveway w/ parked electric SUV
  const stepStart = -halfD - 1.0;
  for (let i = 0; i < 6; i++) {
    const z = stepStart - i * 1.18;
    if (z < -14.8) break;
    addRoundedBox(siteGroup, 2.05, 0.075, 0.86, 0.015, m.travertine, 0.3, 0.038, z, false, true);
  }
  const driveX = -halfW * 0.48 - 1.8;
  addBox(siteGroup, 3.8, 0.055, 8.8, m.concrete, driveX, 0.025, -halfD - 4.4, false, true);
  addBox(siteGroup, 3.84, 0.06, 0.08, m.matteBlackSteel, driveX, 0.03, -halfD - 2.2, false, true);
  addBox(siteGroup, 3.84, 0.06, 0.08, m.matteBlackSteel, driveX, 0.03, -halfD - 5.2, false, true);
  addParkedSUV(siteGroup, m, driveX, -halfD - 4.8, 0.0);

  // Low architectural privacy wing walls + sculpted stone planter hedge beds
  addHedgeBed(siteGroup, m, -halfW - 1.85, 0.4, 1.35, D * 0.88, 1);
  addHedgeBed(siteGroup, m, halfW + 1.85, 0.4, 1.35, D * 0.88, 2);
  addHedgeBed(siteGroup, m, halfW * 0.42 + 1.2, -halfD - 1.65, W * 0.36, 1.25, 3);
  addHedgeBed(siteGroup, m, -halfW * 0.56, halfD + 4.35, 3.2, 1.1, 4);

  // Optional swimming pool, coping bevel, underwater steps, stainless ladder & fire-pit lounge
  let waterMesh: THREE.Mesh;
  const poolLight = new THREE.PointLight(0x4ad5eb, 6.5, 13, 1.5);
  if (bp.features.hasPool) {
    const pw = Math.min(10.2, W * 0.68);
    const pd = 4.3;
    const pz = halfD + 6.1;
    // Honed travertine coping lip framing the pool basin
    addBox(siteGroup, W + 4.2, 0.15, 1.15, m.travertine, 0, 0.075, pz + pd / 2 + 0.55, false, true);
    addBox(siteGroup, 3.8, 0.16, pd + 1.4, m.travertine, -pw / 2 - 1.9, 0.08, pz, false, true);
    addBox(siteGroup, 4.7, 0.18, pd + 1.4, m.oakFurniture, pw / 2 + 2.35, 0.09, pz, false, true);
    addBox(siteGroup, pw + 0.3, 0.05, 0.24, m.travertine, 0, 0.135, pz - pd / 2 - 0.1, false, true);
    addBox(siteGroup, pw + 0.3, 0.05, 0.24, m.travertine, 0, 0.135, pz + pd / 2 + 0.1, false, true);
    // Basin shell & underwater steps
    addBox(siteGroup, pw, 0.04, pd, m.poolTile, 0, -0.22, pz, false, true);
    addBox(siteGroup, pw, 0.36, 0.12, m.poolTile, 0, -0.04, pz - pd / 2, false, true);
    addBox(siteGroup, pw, 0.36, 0.12, m.poolTile, 0, -0.04, pz + pd / 2, false, true);
    addBox(siteGroup, 0.12, 0.36, pd, m.poolTile, -pw / 2, -0.04, pz, false, true);
    addBox(siteGroup, 0.12, 0.36, pd, m.poolTile, pw / 2, -0.04, pz, false, true);
    addBox(siteGroup, 0.55, 0.12, 2.2, m.poolTile, pw / 2 - 0.34, -0.14, pz, false, true);
    addBox(siteGroup, 0.32, 0.22, 2.2, m.poolTile, pw / 2 - 0.2, -0.08, pz, false, true);
    addBox(siteGroup, pw * 0.84, 0.05, 0.04, m.emissivePool, 0, 0.0, pz - pd / 2 + 0.08, false, false);
    addBox(siteGroup, pw * 0.84, 0.05, 0.04, m.emissivePool, 0, 0.0, pz + pd / 2 - 0.08, false, false);

    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.08, pd - 0.08), m.poolWater);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0.08, pz);
    waterMesh.renderOrder = 1;
    siteGroup.add(waterMesh);

    addPoolLadder(siteGroup, m, -pw / 2 + 0.18, 0.06, pz + pd / 2 - 0.55);

    const lg1 = createPoolLounger(m);
    lg1.position.set(pw / 2 + 1.35, 0.18, pz + 0.25);
    lg1.rotation.y = Math.PI;
    siteGroup.add(lg1);
    const lg2 = createPoolLounger(m);
    lg2.position.set(pw / 2 + 2.88, 0.18, pz + 0.25);
    lg2.rotation.y = Math.PI;
    siteGroup.add(lg2);
    const umb = createPatioUmbrella(m);
    umb.position.set(pw / 2 + 2.1, 0.18, pz - 1.3);
    siteGroup.add(umb);
    furnitureObjects.push(lg1, lg2, umb);

    // Fire-pit lounge on west pool terrace wing
    addOutdoorFirePitLounge(siteGroup, furnitureObjects, m, -pw / 2 - 2.0, 0.16, pz);

    poolLight.position.set(0, 0.85, pz);
    siteGroup.add(poolLight);
  } else {
    // Hidden zero-scale placeholder mesh so viewer water reference stays valid
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), m.poolWater);
    waterMesh.visible = false;
    siteGroup.add(waterMesh);
    poolLight.visible = false;
    siteGroup.add(poolLight);

    // When no pool, make the south courtyard a grand fire-pit lounge terrace
    addBox(siteGroup, W * 0.72, 0.14, 4.4, m.travertine, 0.8, 0.07, halfD + 6.0, false, true);
    addOutdoorFirePitLounge(siteGroup, furnitureObjects, m, 0.8, 0.14, halfD + 6.0);
  }

  // Bollard lights along entry walkway & garden edge
  for (const [bx, bz] of [
    [-1.15, stepStart - 0.2],
    [1.75, stepStart - 0.2],
    [-1.15, stepStart - 3.6],
    [1.75, stepStart - 3.6],
    [halfW + 1.8, halfD + 3.2],
    [-halfW - 1.8, halfD + 3.2],
  ]) {
    const bl = createBollardLight(m);
    bl.position.set(bx, 0, bz);
    siteGroup.add(bl);
  }

  // Architectural shade trees around the perimeter
  const ringTrees: Array<[number, number, number]> = [
    [-halfW - 4.8, halfD + 3.2, 6.0],
    [halfW + 4.8, -halfD - 2.6, 5.7],
    [-halfW - 4.5, -halfD - 3.0, 5.3],
    [halfW + 5.2, halfD + 4.6, 5.6],
    [-halfW - 4.2, -0.5, 5.0],
    [halfW + 4.8, 0.2, 5.2],
    [-6.2, -halfD - 5.4, 4.9],
    [7.0, -halfD - 5.2, 5.1],
    [-10.8, halfD + 6.8, 5.4],
    [11.0, halfD + 7.2, 5.7],
    [-3.2, halfD + 9.8, 4.8],
    [4.4, halfD + 10.2, 5.0],
  ];
  for (let i = 0; i < Math.min(bp.features.treeCount, ringTrees.length); i++) {
    const [tx, tz, th] = ringTrees[i];
    const tree = createArchitecturalTree(m, th, i + 1);
    tree.position.set(tx, 0, tz);
    siteGroup.add(tree);
  }

  // =========================================================================
  // 2. BUILD LEVEL 1 & LEVEL 2 SHELLS, PARTITIONS, GLAZING & FURNISHINGS
  // =========================================================================
  const buildFloorShell = (
    group: THREE.Group,
    floorY: number,
    floorSpecs: BlueprintRoomSpec[],
    isUpper: boolean
  ): PartitionRect[] => {
    const midY = floorY + wallH / 2;
    const isCantileverBalcony = isUpper && bp.features.hasBalcony;
    const extW = isCantileverBalcony ? W + 1.1 : W + (isUpper ? 0.5 : 0.2);
    const extD = isCantileverBalcony ? D + 1.5 : D + (isUpper ? 0.5 : 0.2);
    const slabZ = isCantileverBalcony ? 0.55 : 0;

    // Projecting architectural concrete eyebrow floor slab + bronze drip fascia + cedar soffit underside
    addBox(group, extW, 0.24, extD, m.concrete, 0, floorY - 0.12, slabZ);
    addBox(group, extW + 0.06, 0.11, 0.06, m.bronzeMetal, 0, floorY - 0.04, slabZ + extD / 2 + 0.02);
    addBox(group, extW + 0.06, 0.11, 0.06, m.bronzeMetal, 0, floorY - 0.04, slabZ - extD / 2 - 0.02);
    addBox(group, 0.06, 0.11, extD + 0.06, m.bronzeMetal, -extW / 2 - 0.02, floorY - 0.04, slabZ);
    addBox(group, 0.06, 0.11, extD + 0.06, m.bronzeMetal, extW / 2 + 0.02, floorY - 0.04, slabZ);

    if (isUpper) {
      // Warm timber soffit lining underneath the cantilevered upper overhang
      addBox(group, extW - 0.2, 0.04, extD - 0.2, m.cedar, 0, floorY - 0.25, slabZ, false, true);
      // Recessed warm soffit downlights washing the terrace below
      const dlZ = slabZ + extD / 2 - 0.5;
      addSoffitDownlights(group, m, [
        [-halfW + 1.2, floorY - 0.275, dlZ],
        [-halfW * 0.35, floorY - 0.275, dlZ],
        [halfW * 0.35, floorY - 0.275, dlZ],
        [halfW - 1.2, floorY - 0.275, dlZ],
      ]);
      // Slim black structural steel piloti columns supporting the deep cantilevered balcony
      if (isCantileverBalcony) {
        for (const px of [-halfW + 0.35, halfW - 0.35]) {
          addBox(group, 0.14, wallH + 0.2, 0.14, m.matteBlackSteel, px, l1Y + (wallH + 0.2) / 2, halfD + 1.1);
        }
      }
    }

    // Interior flooring + sleek dark recessed perimeter reveal baseboards
    addBox(group, W - 0.36, 0.024, D - 0.36, floorMat, 0, floorY + 0.012, 0, false, true);
    addBox(group, W - 0.42, 0.08, 0.04, m.matteBlackSteel, 0, floorY + 0.05, -halfD + 0.25, false, false);
    addBox(group, 0.04, 0.08, D - 0.5, m.matteBlackSteel, -halfW + 0.25, floorY + 0.05, 0, false, false);
    addBox(group, 0.04, 0.08, D - 0.5, m.matteBlackSteel, halfW - 0.25, floorY + 0.05, 0, false, false);

    // Determine room furnishing rectangles: honor imported CAD rectangles when present
    const hasCustomRects = floorSpecs.some((s) => Array.isArray(s.cadRect) && s.cadRect.length === 4);
    const rects: PartitionRect[] = hasCustomRects
      ? floorSpecs.map((spec, idx) => {
          if (spec.cadRect) {
            const [x1, z1, x2, z2] = spec.cadRect;
            return { spec, x1, z1, x2, z2 };
          }
          const fallback = layoutFloorRooms(floorSpecs, halfW, halfD)[idx];
          return fallback ?? { spec, x1: -2, z1: -2, x2: 2, z2: 2 };
        })
      : layoutFloorRooms(floorSpecs, halfW, halfD);

    const floorWalls = (bp.cadWalls ?? []).filter((w) => (w.level ?? 1) === (isUpper ? 2 : 1));
    const usingExactCadWalls = floorWalls.length > 0;

    if (usingExactCadWalls) {
      for (const seg of floorWalls) {
        const dx = seg.x2 - seg.x1;
        const dz = seg.z2 - seg.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.18) continue;
        const t = seg.thickness ?? 0.16;
        const isExteriorWall = t >= 0.2;
        const mat = isExteriorWall ? extWallMat : m.plaster;
        const wallMesh = addBox(
          group,
          len,
          wallH,
          t,
          mat,
          (seg.x1 + seg.x2) / 2,
          midY,
          (seg.z1 + seg.z2) / 2
        );
        wallMesh.rotation.y = -Math.atan2(dz, dx);
      }

      addGlassWall(group, glazingObjects, m, {
        axis: 'x',
        pos: halfD - 0.08,
        start: -halfW * 0.45,
        end: halfW * 0.45,
        yBottom: floorY,
        height: wallH * 0.96,
        mullions: 4,
        withHandles: true,
        withTransom: true,
      });
    } else {
      // Articulated architectural wing piers & recessed glazing bays
      // West facade with protruding board-formed concrete fin & vertical cedar louver screen
      addBox(group, 0.28, wallH, D * 0.54, accentMat, -halfW + 0.12, midY, -D * 0.23);
      addBox(group, 0.55, wallH + 0.04, 0.34, m.concrete, -halfW - 0.1, midY, 0.12);
      addBox(group, 0.28, wallH, 0.68, accentMat, -halfW + 0.12, midY, halfD - 0.34);
      addGlassWall(group, glazingObjects, m, {
        axis: 'z',
        pos: -halfW + 0.12,
        start: D * 0.04,
        end: halfD - 0.68,
        yBottom: floorY,
        height: wallH,
        mullions: 3,
        withTransom: true,
      });
      if (isUpper) {
        addLouverScreen(group, m, {
          axis: 'z',
          x: -halfW - 0.06,
          yBottom: floorY,
          z: D * 0.22,
          length: D * 0.28,
          height: wallH - 0.08,
        });
      }

      // East facade with architectural reveal strip & corner curtain wall
      addBox(group, 0.28, wallH, D * 0.56, extWallMat, halfW - 0.12, midY, -D * 0.22);
      addBox(group, 0.06, 0.06, D * 0.54, m.bronzeMetal, halfW + 0.03, floorY + wallH * 0.45, -D * 0.22);
      addBox(group, 0.52, wallH + 0.04, 0.32, m.concrete, halfW + 0.1, midY, 0.18);
      addBox(group, 0.28, wallH, 0.68, accentMat, halfW - 0.12, midY, halfD - 0.34);
      addGlassWall(group, glazingObjects, m, {
        axis: 'z',
        pos: halfW - 0.12,
        start: D * 0.06,
        end: halfD - 0.68,
        yBottom: floorY,
        height: wallH,
        mullions: 3,
        withTransom: true,
      });

      // Architectural exterior up-down sconces on side wing piers
      addWallSconce(group, m, -halfW - 0.03, floorY + 1.95, halfD - 0.35, 'nx');
      addWallSconce(group, m, halfW + 0.03, floorY + 1.95, halfD - 0.35, 'px');

      // North street-arrival facade with deep recessed entry portico canopy & sidelight glass
      if (!isUpper) {
        addBox(group, W * 0.4, wallH, 0.28, extWallMat, -W * 0.3, midY, -halfD + 0.12);
        addBox(group, W * 0.4, wallH, 0.28, extWallMat, W * 0.3, midY, -halfD + 0.12);
        addBox(group, W * 0.22, wallH - 2.6, 0.28, accentMat, 0, floorY + 2.6 + (wallH - 2.6) / 2, -halfD + 0.12);
        // Horizontal architectural shadow reveal bands across north plaster walls
        addBox(group, W * 0.38, 0.04, 0.04, m.bronzeMetal, -W * 0.3, floorY + 1.35, -halfD - 0.03);
        addBox(group, W * 0.38, 0.04, 0.04, m.bronzeMetal, W * 0.3, floorY + 1.35, -halfD - 0.03);

        // Deep cantilevered entry portico canopy with cedar soffit & recessed lights
        addBox(group, 4.4, 0.22, 1.8, m.concrete, 0.15, floorY + 2.86, -halfD - 0.8);
        addBox(group, 4.2, 0.04, 1.65, m.cedar, 0.15, floorY + 2.74, -halfD - 0.78, false, true);
        addBox(group, 4.44, 0.08, 0.06, m.bronzeMetal, 0.15, floorY + 2.94, -halfD - 1.72);
        addSoffitDownlights(group, m, [
          [-0.9, floorY + 2.71, -halfD - 0.8],
          [0.15, floorY + 2.71, -halfD - 0.8],
          [1.2, floorY + 2.71, -halfD - 0.8],
        ]);
        // Vertical architectural sconces flanking grand pivot entry door
        addWallSconce(group, m, -1.65, floorY + 1.85, -halfD - 0.04, 'nz');
        addWallSconce(group, m, 1.85, floorY + 1.85, -halfD - 0.04, 'nz');

        // Pivoting wide walnut/cedar entry door + tall brushed brass pull handle + frosted sidelight
        const door = new THREE.Group();
        door.position.set(0.65, floorY, -halfD + 0.14);
        door.rotation.y = 0.22;
        addRoundedBox(door, 1.24, 2.58, 0.09, 0.012, m.cedar, -0.62, 1.29, 0);
        addBox(door, 0.035, 1.65, 0.04, m.brushedBrass, -1.04, 1.25, -0.075);
        addBox(door, 0.035, 1.65, 0.04, m.brushedBrass, -1.04, 1.25, 0.075);
        group.add(door);
        addGlassWall(group, glazingObjects, m, {
          axis: 'x',
          pos: -halfD + 0.14,
          start: -W * 0.1,
          end: -0.62,
          yBottom: floorY,
          height: 2.58,
          mullions: 1,
        });
      } else {
        addBox(group, W * 0.34, wallH, 0.28, extWallMat, -W * 0.33, midY, -halfD + 0.12);
        addBox(group, W * 0.34, wallH, 0.28, extWallMat, W * 0.33, midY, -halfD + 0.12);
        addBox(group, W * 0.32, 0.88, 0.28, extWallMat, 0, floorY + 0.44, -halfD + 0.12);
        addGlassWall(group, glazingObjects, m, {
          axis: 'x',
          pos: -halfD + 0.12,
          start: -W * 0.16,
          end: W * 0.16,
          yBottom: floorY + 0.88,
          height: wallH - 0.88,
          mullions: 3,
          withTransom: true,
        });
        addLouverScreen(group, m, {
          axis: 'x',
          x: -W * 0.27,
          yBottom: floorY + 0.1,
          z: -halfD - 0.08,
          length: W * 0.18,
          height: wallH - 0.2,
        });
      }

      // Grand South floor-to-ceiling sliding glazing framed by protruding concrete blade piers
      addBox(group, 0.95, wallH, 0.28, accentMat, -halfW + 0.475, midY, halfD - 0.12);
      addBox(group, 0.95, wallH, 0.28, accentMat, halfW - 0.475, midY, halfD - 0.12);
      addBox(group, 0.28, wallH + 0.08, 0.52, m.concrete, -halfW + 0.12, midY, halfD + 0.12);
      addBox(group, 0.28, wallH + 0.08, 0.52, m.concrete, halfW - 0.12, midY, halfD + 0.12);
      addWallSconce(group, m, -halfW + 0.52, floorY + 1.95, halfD + 0.04, 'pz');
      addWallSconce(group, m, halfW - 0.52, floorY + 1.95, halfD + 0.04, 'pz');
      addGlassWall(group, glazingObjects, m, {
        axis: 'x',
        pos: halfD - 0.12,
        start: -halfW + 0.95,
        end: halfW - 0.95,
        yBottom: floorY,
        height: wallH,
        mullions: Math.max(4, Math.round(W / 2.2)),
        withHandles: true,
        withTransom: true,
        withCurtains: true,
      });
    }

    // Upper balcony wrap-around glass balustrade w/ aluminum shoe & oak handrail
    if (isCantileverBalcony) {
      const bz = slabZ + extD / 2 - 0.08;
      addGlassBalustrade(group, glazingObjects, m, {
        axis: 'x',
        x: 0,
        yBottom: floorY,
        z: bz,
        length: extW - 0.18,
      });
      addGlassBalustrade(group, glazingObjects, m, {
        axis: 'z',
        x: -extW / 2 + 0.08,
        yBottom: floorY,
        z: slabZ + (extD / 2 - halfD) * 0.5 + 0.1,
        length: extD - halfD * 2 + 0.4,
      });
      addGlassBalustrade(group, glazingObjects, m, {
        axis: 'z',
        x: extW / 2 - 0.08,
        yBottom: floorY,
        z: slabZ + (extD / 2 - halfD) * 0.5 + 0.1,
        length: extD - halfD * 2 + 0.4,
      });
      // Exterior balcony lounge chairs
      const bc = createLoungeChair(m);
      bc.scale.setScalar(0.85);
      bc.position.set(halfW * 0.45, floorY + 0.02, halfD + 0.42);
      bc.rotation.y = Math.PI * 0.82;
      group.add(bc);
      furnitureObjects.push(bc);
    }

    // Interior partition walls w/ doorway gaps between adjacent rooms
    const drawn = new Set<string>();
    rects.forEach((r) => {
      if (!usingExactCadWalls) {
        if (Math.abs(r.z1 - (-halfD + 0.24)) > 0.2) {
          const key = `H:${r.x1.toFixed(1)}:${r.x2.toFixed(1)}:${r.z1.toFixed(1)}`;
          if (!drawn.has(key)) {
            drawn.add(key);
            const len = r.x2 - r.x1;
            if (len > 1.8) {
              addBox(group, len * 0.42, wallH, 0.14, intWallMat, r.x1 + len * 0.21, midY, r.z1);
              addBox(group, len * 0.34, wallH, 0.14, intWallMat, r.x2 - len * 0.17, midY, r.z1);
            }
          }
        }
        if (Math.abs(r.x2 - (halfW - 0.24)) > 0.2) {
          const key = `V:${r.x2.toFixed(1)}:${r.z1.toFixed(1)}:${r.z2.toFixed(1)}`;
          if (!drawn.has(key)) {
            drawn.add(key);
            const len = r.z2 - r.z1;
            if (len > 1.8) {
              addBox(group, 0.14, wallH, len * 0.44, intWallMat, r.x2, midY, r.z1 + len * 0.22);
              addBox(group, 0.14, wallH, len * 0.28, intWallMat, r.x2, midY, r.z2 - len * 0.14);
            }
          }
        }
      }

      furnishRoom(group, furnitureObjects, m, r, floorY, wallH);

      const pl = new THREE.PointLight(0xffd29a, 14, 13, 1.6);
      pl.position.set((r.x1 + r.x2) / 2, floorY + wallH - 0.55, (r.z1 + r.z2) / 2);
      group.add(pl);
      interiorPointLights.push(pl);
    });

    return rects;
  };

  const l1Specs = bp.rooms.filter((r) => r.level === 1 || bp.stories === 1);
  const l2Specs = bp.stories === 2 ? bp.rooms.filter((r) => r.level === 2) : [];

  const l1Rects = buildFloorShell(level1Group, l1Y, l1Specs, false);
  const l2Rects = bp.stories === 2 ? buildFloorShell(level2Group, l2Y, l2Specs, true) : [];

  // Floating oak staircase with LED tread strips & frameless glass balustrade
  if (bp.stories === 2) {
    addLuxuryStaircase(level1Group, glazingObjects, m, {
      startX: -1.7,
      startY: l1Y,
      endY: l2Y,
      z: -halfD + 1.15,
      runLength: 3.4,
      width: 1.16,
    });
  } else {
    level2Group.visible = false;
  }

  // =========================================================================
  // 3. HIGH-CRAFT ARCHITECTURAL ROOF ASSEMBLY (FLAT / GABLE / SHED)
  // =========================================================================
  const rw = W + 2.8;
  const rd = D + 2.8;
  if (bp.roofType === 'flat') {
    const parapetH = 0.52;
    const parapetT = 0.24;
    // Recessed gravel roof deck slab + cedar soffit underside (cut cleanly open for skylight when enabled)
    if (bp.features.hasSkylight) {
      const skW = 3.8;
      const skD = 3.2;
      const skX = -halfW * 0.18;
      const leftW = skX - skW / 2 - -rw / 2;
      const rightW = rw / 2 - (skX + skW / 2);
      const backD = (rd - skD) / 2;
      addBox(roofGroup, leftW, 0.28, rd, roofMat, -rw / 2 + leftW / 2, roofBaseY + 0.14, 0);
      addBox(roofGroup, rightW, 0.28, rd, roofMat, rw / 2 - rightW / 2, roofBaseY + 0.14, 0);
      addBox(roofGroup, skW, 0.28, backD, roofMat, skX, roofBaseY + 0.14, -(rd + skD) / 4);
      addBox(roofGroup, skW, 0.28, backD, roofMat, skX, roofBaseY + 0.14, (rd + skD) / 4);
      addBox(roofGroup, Math.max(0.2, leftW - 0.1), 0.04, rd - 0.18, m.cedar, -rw / 2 + leftW / 2, roofBaseY - 0.01, 0, false, true);
      addBox(roofGroup, Math.max(0.2, rightW - 0.1), 0.04, rd - 0.18, m.cedar, rw / 2 - rightW / 2, roofBaseY - 0.01, 0, false, true);
      addBox(roofGroup, skW, 0.04, Math.max(0.2, backD - 0.1), m.cedar, skX, roofBaseY - 0.01, -(rd + skD) / 4, false, true);
      addBox(roofGroup, skW, 0.04, Math.max(0.2, backD - 0.1), m.cedar, skX, roofBaseY - 0.01, (rd + skD) / 4, false, true);
    } else {
      addBox(roofGroup, rw, 0.28, rd, roofMat, 0, roofBaseY + 0.14, 0);
      addBox(roofGroup, rw - 0.18, 0.04, rd - 0.18, m.cedar, 0, roofBaseY - 0.01, 0, false, true);
    }
    addSoffitDownlights(roofGroup, m, [
      [-halfW + 1.4, roofBaseY - 0.03, halfD + 0.85],
      [0, roofBaseY - 0.03, halfD + 0.85],
      [halfW - 1.4, roofBaseY - 0.03, halfD + 0.85],
      [-halfW + 1.4, roofBaseY - 0.03, -halfD - 0.85],
      [halfW - 1.4, roofBaseY - 0.03, -halfD - 0.85],
    ]);

    // Raised perimeter parapet walls with bronze metal coping caps
    addBox(roofGroup, rw, parapetH, parapetT, m.concrete, 0, roofBaseY + 0.28 + parapetH / 2, rd / 2 - parapetT / 2);
    addBox(roofGroup, rw, parapetH, parapetT, m.concrete, 0, roofBaseY + 0.28 + parapetH / 2, -rd / 2 + parapetT / 2);
    addBox(roofGroup, parapetT, parapetH, rd - parapetT * 2, m.concrete, -rw / 2 + parapetT / 2, roofBaseY + 0.28 + parapetH / 2, 0);
    addBox(roofGroup, parapetT, parapetH, rd - parapetT * 2, m.concrete, rw / 2 - parapetT / 2, roofBaseY + 0.28 + parapetH / 2, 0);

    addBox(roofGroup, rw + 0.12, 0.08, parapetT + 0.1, m.bronzeMetal, 0, roofBaseY + 0.28 + parapetH + 0.04, rd / 2 - parapetT / 2);
    addBox(roofGroup, rw + 0.12, 0.08, parapetT + 0.1, m.bronzeMetal, 0, roofBaseY + 0.28 + parapetH + 0.04, -rd / 2 + parapetT / 2);
    addBox(roofGroup, parapetT + 0.1, 0.08, rd + 0.12, m.bronzeMetal, -rw / 2 + parapetT / 2, roofBaseY + 0.28 + parapetH + 0.04, 0);
    addBox(roofGroup, parapetT + 0.1, 0.08, rd + 0.12, m.bronzeMetal, rw / 2 - parapetT / 2, roofBaseY + 0.28 + parapetH + 0.04, 0);

    // Subtle rooftop timber terrace deck & planters (positioned cleanly clear of skylight void)
    const deckMinX = bp.features.hasSkylight ? -halfW * 0.18 + 2.2 : 0.2;
    const deckMaxX = rw / 2 - parapetT - 0.35;
    if (deckMaxX - deckMinX >= 1.8) {
      const deckW = Math.min(W * 0.42, deckMaxX - deckMinX);
      const deckX = deckMaxX - deckW / 2;
      addBox(roofGroup, deckW, 0.08, D * 0.5, m.oakFurniture, deckX, roofBaseY + 0.32, halfD * 0.16, false, true);
      const roofPl = createPlanter(m, 1.0);
      roofPl.position.set(deckX + deckW * 0.3, roofBaseY + 0.36, halfD * 0.36);
      roofGroup.add(roofPl);
    }
    const roofPl2 = createPlanter(m, 0.9);
    roofPl2.position.set(-halfW * 0.68, roofBaseY + 0.28, halfD * 0.42);
    roofGroup.add(roofPl2);

    if (bp.features.hasSkylight) {
      const skW = 3.8;
      const skD = 3.2;
      const skX = -halfW * 0.18;
      const skY = roofBaseY + 0.38;
      addBox(roofGroup, skW + 0.28, 0.24, 0.14, m.bronzeMetal, skX, skY, -skD / 2);
      addBox(roofGroup, skW + 0.28, 0.24, 0.14, m.bronzeMetal, skX, skY, skD / 2);
      addBox(roofGroup, 0.14, 0.24, skD + 0.28, m.bronzeMetal, skX - skW / 2, skY, 0);
      addBox(roofGroup, 0.14, 0.24, skD + 0.28, m.bronzeMetal, skX + skW / 2, skY, 0);
      // Skylight mullions dividing glass atrium grid
      for (let i = -1; i <= 1; i++) {
        addBox(roofGroup, 0.05, 0.08, skD, m.bronzeMetal, skX + i * (skW / 4), skY + 0.1, 0);
      }
      const sg = addBox(roofGroup, skW - 0.1, 0.03, skD - 0.1, m.glass, skX, skY + 0.12, 0, false, false);
      glazingObjects.push(sg);
    }
  } else if (bp.roofType === 'gable') {
    const peak = 2.75;
    const shape = new THREE.Shape();
    shape.moveTo(-rw / 2, 0);
    shape.lineTo(rw / 2, 0);
    shape.lineTo(0, peak);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: rd, bevelEnabled: false });
    geo.translate(0, 0, -rd / 2);
    const mesh = new THREE.Mesh(geo, roofMat);
    mesh.position.y = roofBaseY - 0.02;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    roofGroup.add(mesh);
    // Warm cedar-lined overhanging soffit eaves + recessed eave lights
    addBox(roofGroup, rw, 0.06, rd, m.cedar, 0, roofBaseY - 0.02, 0, false, true);
    addSoffitDownlights(roofGroup, m, [
      [-halfW + 0.8, roofBaseY - 0.055, halfD + 0.65],
      [halfW - 0.8, roofBaseY - 0.055, halfD + 0.65],
      [-halfW + 0.8, roofBaseY - 0.055, -halfD - 0.65],
      [halfW - 0.8, roofBaseY - 0.055, -halfD - 0.65],
    ]);
    // Standing-seam dark bronze architectural roof ribs
    const slopeLen = Math.hypot(rw / 2, peak);
    const slopeAng = Math.atan2(peak, rw / 2);
    const ribCount = Math.max(8, Math.round(rd / 0.9));
    for (let i = 0; i <= ribCount; i++) {
      const rz = -rd / 2 + 0.25 + (i * (rd - 0.5)) / ribCount;
      for (const side of [-1, 1]) {
        const rib = addBox(roofGroup, slopeLen, 0.08, 0.045, m.bronzeMetal, side * (rw / 4), roofBaseY + peak / 2 + 0.04, rz);
        rib.rotation.z = side > 0 ? -slopeAng : slopeAng;
      }
    }
    // Crisp bronze ridge cap beam
    addBox(roofGroup, 0.28, 0.18, rd + 0.14, m.bronzeMetal, 0, roofBaseY + peak + 0.06, 0);
  } else {
    // Architectural shed roof with clerestory ribbon glass, standing seams & timber soffit
    const shedTilt = 0.13;
    const shed = addBox(roofGroup, rw + 0.6, 0.3, rd + 0.6, roofMat, 0, roofBaseY + 1.05, 0);
    shed.rotation.z = shedTilt;
    const soffit = addBox(roofGroup, rw + 0.5, 0.04, rd + 0.5, m.cedar, 0, roofBaseY + 0.88, 0, false, true);
    soffit.rotation.z = shedTilt;
    const fascia = addBox(roofGroup, rw + 0.68, 0.16, 0.09, m.bronzeMetal, 0, roofBaseY + 1.05, (rd + 0.6) / 2);
    fascia.rotation.z = shedTilt;
    // Standing-seam ribs along shed slope
    for (let i = 0; i <= 10; i++) {
      const rz = -rd / 2 + (i * rd) / 10;
      const rib = addBox(roofGroup, rw + 0.62, 0.06, 0.045, m.bronzeMetal, 0, roofBaseY + 1.22, rz);
      rib.rotation.z = shedTilt;
    }
    // Clerestory daylight ribbon tucked along high east edge
    addGlassWall(roofGroup, glazingObjects, m, {
      axis: 'z',
      pos: halfW - 0.12,
      start: -halfD + 0.5,
      end: halfD - 0.5,
      yBottom: roofBaseY + 0.05,
      height: 0.72,
      mullions: 4,
    });
  }

  if (bp.features.hasSolar) {
    for (let i = 0; i < 5; i++) {
      const sx = -halfW * 0.64 + i * 1.85;
      const sy = roofBaseY + (bp.roofType === 'flat' ? 0.56 : bp.roofType === 'gable' ? 1.72 : 1.32);
      const sz = -halfD * 0.4;
      const sp = addBox(roofGroup, 1.65, 0.05, 1.05, m.solarPanel, sx, sy, sz);
      sp.rotation.x = 0.22;
      // Angled aluminum mounting frame strut
      if (bp.roofType === 'flat') {
        addBox(roofGroup, 0.06, 0.28, 0.06, m.matteBlackSteel, sx - 0.6, sy - 0.18, sz - 0.35);
        addBox(roofGroup, 0.06, 0.28, 0.06, m.matteBlackSteel, sx + 0.6, sy - 0.18, sz - 0.35);
      }
    }
  }

  // =========================================================================
  // 4. WORLD-SPACE METRIC UV NORMALIZATION
  // =========================================================================
  const tileSizeByMat = new Map<THREE.Material, number>([
    [m.oakFloor, 2.6],
    [floorMat, 2.6],
    [extWallMat, 3.2],
    [roofMat, 2.6],
    [m.oakFurniture, 2.0],
    [m.walnut, 1.8],
    [m.concrete, 3.6],
    [m.travertine, 2.4],
    [m.plaster, 3.2],
    [m.plasterDark, 3.2],
    [m.cedar, 2.1],
    [m.marble, 2.4],
    [m.bathTile, 2.0],
  ]);

  const applyWorldBoxUVs = (group: THREE.Object3D) => {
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
  applyWorldBoxUVs(siteGroup);
  applyWorldBoxUVs(level1Group);
  applyWorldBoxUVs(level2Group);
  applyWorldBoxUVs(roofGroup);

  // =========================================================================
  // 5. BUILD MATCHING ROOM METADATA, FLOORPLAN RECTS & RAYCAST PROXIES
  // =========================================================================
  const rooms: RoomDefinition[] = [
    {
      id: 'street-arrival',
      name: 'Front Street & Arrival',
      shortLabel: 'Street',
      level: 0,
      dimensions: 'Residential block',
      areaSqm: 840,
      ceilingHeight: 'Open sky',
      description: 'Tree-lined neighborhood street framing the front arrival of your custom home.',
      cameraPos: [4.2, 2.35, -20.8],
      cameraTarget: [0.2, 2.8, -4.0],
      markerPos: [0.2, 1.8, -14.8],
      preferredView: 'street',
    },
    {
      id: 'exterior-hero',
      name: bp.features.hasPool ? 'South Courtyard & Pool' : 'South Garden Terrace',
      shortLabel: 'Courtyard',
      level: 0,
      dimensions: `${Math.round(W + 4)} × 10.6 m`,
      areaSqm: Math.round((W + 4) * 10.6),
      ceilingHeight: 'Open sky',
      description: bp.tagline,
      cameraPos: [W * 1.25, 8.8, D * 2.45],
      cameraTarget: [0, bp.stories === 2 ? 2.8 : 1.8, 0.5],
      markerPos: [0, 1.4, halfD + 4.8],
      preferredView: 'exterior',
    },
  ];

  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const registerRect = (r: PartitionRect, baseY: number) => {
    const rw = r.x2 - r.x1;
    const rd = r.z2 - r.z1;
    const area = Math.round(rw * rd * 10) / 10;
    const cx = (r.x1 + r.x2) / 2;
    const cz = (r.z1 + r.z2) / 2;
    const lvl = r.spec.level;
    rooms.push({
      id: r.spec.id,
      name: r.spec.name,
      shortLabel: r.spec.shortLabel,
      level: lvl,
      dimensions: `${rw.toFixed(1)} × ${rd.toFixed(1)} m`,
      areaSqm: area,
      ceilingHeight: `${wallH.toFixed(1)} m`,
      description: r.spec.description,
      cameraPos: [cx + rw * 0.25, baseY + 1.9, cz + rd * 0.72],
      cameraTarget: [cx, baseY + 1.15, cz - rd * 0.12],
      markerPos: [cx, baseY + 1.7, cz],
      preferredView: lvl === 2 ? 'level2' : 'level1',
      planRect: [r.x1, r.z1, r.x2, r.z2],
    });
    const proxy = new THREE.Mesh(
      new THREE.BoxGeometry(rw, wallH - 0.3, rd),
      proxyMat
    );
    proxy.position.set(cx, baseY + (wallH - 0.3) / 2, cz);
    proxy.userData = { roomId: r.spec.id, level: lvl };
    proxy.layers.set(1);
    roomProxyGroup.add(proxy);
  };

  l1Rects.forEach((r) => registerRect(r, l1Y));
  l2Rects.forEach((r) => registerRect(r, l2Y));

  const level1Area = Math.round(W * D);
  const level2Area = bp.stories === 2 ? Math.round(W * D) : 0;

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
      const owned = obj.userData?.ownedMaterials as THREE.Material[] | undefined;
      if (Array.isArray(owned)) owned.forEach((mat) => mat.dispose());
    });
    localMaterials.forEach((lm) => lm.dispose());
    proxyMat.dispose();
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
    totalAreaSqm: level1Area + level2Area,
    level1Area,
    level2Area,
  };
}
