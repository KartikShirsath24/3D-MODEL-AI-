import type {
  ArchitecturalBlueprint,
  InteriorThemeId,
} from './blueprintTypes';
import type {
  ArchitecturalSceneIR,
  BalconyIR,
  BeamIR,
  CameraPresetIR,
  ColumnIR,
  FurnitureItemIR,
  LightingPresetIR,
  MaterialId,
  RenderTier,
  RoomIR,
  ShrubInstanceIR,
  SlabIR,
  StaircaseIR,
  TreeInstanceIR,
  WallIR,
} from './sceneIR';
import { LEVEL1_Y, LEVEL2_Y, ROOF_BASE_Y, ROOMS } from './buildingData';

function themeMaterials(theme: InteriorThemeId): { floor: MaterialId; wall: MaterialId; accent: MaterialId } {
  if (theme === 'warm-oak') {
    return { floor: 'wood_oak', wall: 'paint_plaster_warm', accent: 'wood_oak' };
  }
  if (theme === 'dark-obsidian') {
    return { floor: 'stone_slate', wall: 'paint_plaster_charcoal', accent: 'wood_walnut' };
  }
  return { floor: 'marble_calacatta', wall: 'paint_plaster_ivory', accent: 'wood_walnut' };
}

function defaultVillaCameras(W: number, D: number, stories: number, roofY: number, poolZ: number | null): CameraPresetIR[] {
  const halfW = W / 2;
  const halfD = D / 2;
  const midY = stories >= 2 ? 3.2 : 1.7;
  const frontZ = Math.max(halfD + 16.5, 22.0);
  return [
    {
      id: 'exterior_front',
      label: 'Exterior Front View',
      position: [W * 0.95, stories >= 2 ? 5.8 : 3.8, frontZ],
      target: [0, midY * 0.9, 0.5],
      focalLengthMm: 28,
      fStop: 8.0,
      useDof: false,
    },
    {
      id: 'exterior_aerial',
      label: 'Exterior Aerial View',
      position: [W * 1.45, Math.max(15.5, roofY * 2.2), frontZ * 1.05],
      target: [0, 1.5, poolZ ? 2.0 : 0],
      focalLengthMm: 30,
      fStop: 11.0,
      useDof: false,
    },
    {
      id: 'side_elevation',
      label: 'Side Elevation',
      position: [-(halfW + 19.5), midY + 0.8, 0.8],
      target: [0, midY, 0.0],
      focalLengthMm: 42,
      fStop: 11.0,
      useDof: false,
    },
    {
      id: 'facade_closeup',
      label: 'Facade Close-up',
      position: [-halfW * 0.72, stories >= 2 ? 4.4 : 2.6, halfD + 7.2],
      target: [-halfW * 0.35, stories >= 2 ? 3.1 : 1.9, halfD],
      focalLengthMm: 50,
      fStop: 4.0,
      useDof: true,
    },
    {
      id: 'landscape_closeup',
      label: 'Landscape Close-up',
      position: [halfW + 5.8, 2.2, (poolZ ?? halfD + 4.5) + 4.6],
      target: [halfW * 0.35, 1.35, poolZ ?? halfD + 2.8],
      focalLengthMm: 38,
      fStop: 3.5,
      useDof: true,
    },
    {
      id: 'living_room',
      label: 'Living Room',
      position: [-halfW + 1.4, 1.68, halfD - 0.85],
      target: [-halfW * 0.38, 1.32, 0.15],
      focalLengthMm: 22,
      fStop: 4.5,
      useDof: true,
    },
    {
      id: 'kitchen',
      label: 'Kitchen',
      position: [halfW * 0.25, 1.72, halfD - 1.15],
      target: [halfW * 0.68, 1.25, -0.6],
      focalLengthMm: 24,
      fStop: 5.6,
      useDof: true,
    },
    {
      id: 'bedroom',
      label: 'Bedroom',
      position: stories >= 2 ? [-halfW * 0.28, LEVEL2_Y + 1.65, halfD - 0.7] : [halfW * 0.35, 1.68, halfD - 0.8],
      target: stories >= 2 ? [-halfW * 0.68, LEVEL2_Y + 1.1, 0.6] : [halfW * 0.65, 1.1, -1.5],
      focalLengthMm: 24,
      fStop: 4.0,
      useDof: true,
    },
    {
      id: 'roof_view',
      label: 'Roof View',
      position: [W * 0.88, roofY + 9.5, -D * 1.45],
      target: [0, roofY + 0.4, 0],
      focalLengthMm: 28,
      fStop: 11.0,
      useDof: false,
    },
    {
      id: 'cutaway',
      label: 'Complete Building Cutaway',
      position: [W * 1.05, roofY + 8.8, D * 1.95],
      target: [0, midY * 0.75, 0],
      focalLengthMm: 32,
      fStop: 11.0,
      useDof: false,
      hideRoof: true,
      cutawayLevel: stories >= 2 ? 2 : 1,
    },
  ];
}

function defaultTowerCameras(
  podW: number,
  podD: number,
  towerFloors: number,
  podiumH: number,
  floorH: number,
  activeFloor: number
): CameraPresetIR[] {
  const topY = podiumH + towerFloors * floorH;
  const activeY = podiumH + (activeFloor - 1) * floorH;
  const pz = podD / 2 + 4.3;
  return [
    {
      id: 'exterior_front',
      label: 'Exterior Front View',
      position: [28, topY * 0.44, 52],
      target: [0, topY * 0.46, 0],
      focalLengthMm: 28,
      fStop: 11.0,
      useDof: false,
    },
    {
      id: 'exterior_aerial',
      label: 'Exterior Aerial View',
      position: [38, topY + 26, 48],
      target: [0, topY * 0.42, 0],
      focalLengthMm: 28,
      fStop: 11.0,
      useDof: false,
    },
    {
      id: 'side_elevation',
      label: 'Side Elevation',
      position: [-56, topY * 0.46, 2],
      target: [0, topY * 0.46, 0],
      focalLengthMm: 45,
      fStop: 11.0,
      useDof: false,
    },
    {
      id: 'facade_closeup',
      label: 'Facade Close-up',
      position: [-14, podiumH + floorH * 5.2, 22],
      target: [-7.5, podiumH + floorH * 5.0, 8.8],
      focalLengthMm: 50,
      fStop: 5.6,
      useDof: true,
    },
    {
      id: 'landscape_closeup',
      label: 'Landscape Close-up',
      position: [13, 2.8, pz + 11.5],
      target: [0, 1.8, pz - 1.5],
      focalLengthMm: 35,
      fStop: 4.0,
      useDof: true,
    },
    {
      id: 'living_room',
      label: 'Living Room',
      position: [-8.6, activeY + 1.85, 7.2],
      target: [-8.75, activeY + 1.45, 0.4],
      focalLengthMm: 22,
      fStop: 4.5,
      useDof: true,
      hideRoof: true,
      cutawayLevel: activeFloor,
    },
    {
      id: 'kitchen',
      label: 'Kitchen',
      position: [-6.4, activeY + 1.8, 7.6],
      target: [-4.2, activeY + 1.25, 5.9],
      focalLengthMm: 22,
      fStop: 5.6,
      useDof: true,
      hideRoof: true,
      cutawayLevel: activeFloor,
    },
    {
      id: 'bedroom',
      label: 'Bedroom',
      position: [-11.8, activeY + 1.85, 7.7],
      target: [-12.2, activeY + 1.2, 4.6],
      focalLengthMm: 22,
      fStop: 4.5,
      useDof: true,
      hideRoof: true,
      cutawayLevel: activeFloor,
    },
    {
      id: 'roof_view',
      label: 'Roof View',
      position: [24, topY + 18, 22],
      target: [0, topY + 1.0, 0],
      focalLengthMm: 26,
      fStop: 11.0,
      useDof: false,
    },
    {
      id: 'cutaway',
      label: 'Complete Building Cutaway',
      position: [22, activeY + 20, 24],
      target: [0, activeY + 1.0, 0],
      focalLengthMm: 28,
      fStop: 11.0,
      useDof: false,
      hideRoof: true,
      cutawayLevel: activeFloor,
    },
  ];
}

function sunForPreset(preset: LightingPresetIR): { az: number; el: number; ev: number; interior: boolean; dimmer: number } {
  switch (preset) {
    case 'morning':
      return { az: 112, el: 24, ev: 0.15, interior: false, dimmer: 0.4 };
    case 'noon':
      return { az: 196, el: 62, ev: -0.35, interior: false, dimmer: 0.25 };
    case 'dusk':
      return { az: 268, el: 8, ev: 0.55, interior: true, dimmer: 0.95 };
    case 'night':
      return { az: 318, el: 36, ev: 0.85, interior: true, dimmer: 1.0 };
    case 'golden':
    default:
      return { az: 236, el: 18, ev: 0.25, interior: true, dimmer: 0.72 };
  }
}

/**
 * Compiles the Flagship Courtyard Pavilion villa into the canonical Scene IR.
 */
export function compileFlagshipVillaIR(
  theme: InteriorThemeId = 'ivory-walnut',
  lightingPreset: LightingPresetIR = 'golden',
  tier: RenderTier = 'professional'
): ArchitecturalSceneIR {
  const tm = themeMaterials(theme);
  const sun = sunForPreset(lightingPreset);
  const W = 15.0;
  const D = 9.2;
  const l1H = 3.2;
  const l2H = 3.0;

  const slabs: SlabIR[] = [
    {
      id: 'slab-l1-base',
      level: 1,
      polygon: [[-7.5, -4.6], [7.5, -4.6], [7.5, 4.6], [-7.5, 4.6]],
      elevation: 0.0,
      thickness: 0.24,
      materialTop: tm.floor,
      materialBottom: 'concrete_boardformed',
      hasFasciaTrim: true,
    },
    {
      id: 'slab-terrace-south',
      level: 1,
      polygon: [[-9.4, 4.6], [9.4, 4.6], [9.4, 7.8], [-9.4, 7.8]],
      elevation: 0.0,
      thickness: 0.16,
      materialTop: 'stone_travertine',
      materialBottom: 'concrete_smooth',
    },
    {
      id: 'slab-pool-deck-east',
      level: 1,
      polygon: [[4.5, 7.8], [9.2, 7.8], [9.2, 12.9], [4.5, 12.9]],
      elevation: 0.0,
      thickness: 0.17,
      materialTop: 'wood_teak',
      materialBottom: 'concrete_smooth',
    },
    {
      id: 'slab-l2-west',
      level: 2,
      polygon: [[-8.4, -4.6], [-1.6, -4.6], [-1.6, 5.2], [-8.4, 5.2]],
      elevation: LEVEL2_Y - 0.2,
      thickness: 0.2,
      materialTop: tm.floor,
      materialBottom: 'wood_cedar',
      hasFasciaTrim: true,
      hasSoffitLights: true,
    },
    {
      id: 'slab-l2-bridge',
      level: 2,
      polygon: [[-1.6, -1.6], [2.8, -1.6], [2.8, 0.6], [-1.6, 0.6]],
      elevation: LEVEL2_Y - 0.2,
      thickness: 0.2,
      materialTop: tm.floor,
      materialBottom: 'wood_cedar',
      hasSoffitLights: true,
    },
    {
      id: 'slab-l2-east',
      level: 2,
      polygon: [[2.8, -4.6], [7.5, -4.6], [7.5, 5.2], [2.8, 5.2]],
      elevation: LEVEL2_Y - 0.2,
      thickness: 0.2,
      materialTop: tm.floor,
      materialBottom: 'wood_cedar',
      hasFasciaTrim: true,
      hasSoffitLights: true,
    },
    {
      id: 'slab-l2-stair-cap',
      level: 2,
      polygon: [[-1.6, -4.6], [2.8, -4.6], [2.8, -4.18], [-1.6, -4.18]],
      elevation: LEVEL2_Y - 0.2,
      thickness: 0.2,
      materialTop: 'concrete_smooth',
      materialBottom: 'concrete_smooth',
    },
    {
      id: 'slab-l2-balcony',
      level: 2,
      polygon: [[-1.6, 4.3], [2.8, 4.3], [2.8, 5.2], [-1.6, 5.2]],
      elevation: LEVEL2_Y - 0.2,
      thickness: 0.2,
      materialTop: 'stone_travertine',
      materialBottom: 'wood_cedar',
    },
  ];

  const walls: WallIR[] = [
    // Level 1 Exterior
    {
      id: 'w-l1-west',
      level: 1,
      x1: -7.38,
      z1: -4.6,
      x2: -7.38,
      z2: 4.6,
      thickness: 0.26,
      height: l1H,
      isExterior: true,
      isStructural: true,
      materialExterior: 'concrete_boardformed',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l1-west-glaze',
          kind: 'floor-to-ceiling-glazing',
          offset: 4.9,
          width: 3.4,
          height: l1H - 0.08,
          sillHeight: 0.0,
          mullions: 3,
          hasTransom: true,
          hasCurtains: true,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    {
      id: 'w-l1-north',
      level: 1,
      x1: -7.5,
      z1: -4.48,
      x2: 7.5,
      z2: -4.48,
      thickness: 0.26,
      height: l1H,
      isExterior: true,
      isStructural: true,
      materialExterior: 'paint_plaster_warm',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-front-door',
          kind: 'pivot-door',
          offset: 7.5,
          width: 1.25,
          height: 2.65,
          sillHeight: 0.0,
          swingDeg: 18,
          materialFrame: 'metal_bronze',
          materialLeaf: 'wood_cedar',
        },
        {
          id: 'op-entry-sidelight',
          kind: 'floor-to-ceiling-glazing',
          offset: 6.18,
          width: 1.32,
          height: 2.65,
          sillHeight: 0.0,
          mullions: 1,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    {
      id: 'w-l1-east',
      level: 1,
      x1: 7.38,
      z1: -4.6,
      x2: 7.38,
      z2: 4.6,
      thickness: 0.26,
      height: l1H,
      isExterior: true,
      isStructural: true,
      materialExterior: 'paint_plaster_warm',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l1-east-win',
          kind: 'floor-to-ceiling-glazing',
          offset: 5.8,
          width: 2.2,
          height: l1H - 0.1,
          sillHeight: 0.0,
          mullions: 2,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    {
      id: 'w-l1-south',
      level: 1,
      x1: -7.5,
      z1: 4.48,
      x2: 7.5,
      z2: 4.48,
      thickness: 0.26,
      height: l1H,
      isExterior: true,
      isStructural: true,
      materialExterior: 'concrete_boardformed',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l1-south-slider',
          kind: 'sliding-door',
          offset: 0.9,
          width: 13.2,
          height: l1H - 0.08,
          sillHeight: 0.0,
          mullions: 6,
          hasTransom: true,
          hasCurtains: true,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    // Level 1 Interior partitions
    {
      id: 'w-l1-study-living',
      level: 1,
      x1: -7.26,
      z1: -0.47,
      x2: -3.55,
      z2: -0.47,
      thickness: 0.15,
      height: l1H,
      isExterior: false,
      materialExterior: tm.wall,
      materialInterior: tm.wall,
      openings: [],
      source: 'plan',
      dimensionConfidence: 'exact',
    },
    {
      id: 'w-l1-study-wc',
      level: 1,
      x1: -3.47,
      z1: -4.36,
      x2: -3.47,
      z2: -0.47,
      thickness: 0.15,
      height: l1H,
      isExterior: false,
      materialExterior: tm.wall,
      materialInterior: tm.wall,
      openings: [],
      source: 'plan',
      dimensionConfidence: 'exact',
    },
    {
      id: 'w-l1-wc-east',
      level: 1,
      x1: -1.53,
      z1: -4.36,
      x2: -1.53,
      z2: -1.93,
      thickness: 0.15,
      height: l1H,
      isExterior: false,
      materialExterior: tm.wall,
      materialInterior: 'ceramic_porcelain',
      openings: [],
      source: 'plan',
      dimensionConfidence: 'exact',
    },
    {
      id: 'w-l1-wc-south',
      level: 1,
      x1: -3.47,
      z1: -1.93,
      x2: -1.53,
      z2: -1.93,
      thickness: 0.15,
      height: l1H,
      isExterior: false,
      materialExterior: tm.wall,
      materialInterior: 'ceramic_porcelain',
      openings: [
        {
          id: 'op-wc-door',
          kind: 'door',
          offset: 0.85,
          width: 0.84,
          height: 2.2,
          sillHeight: 0.0,
          swingDeg: 32,
          materialLeaf: 'wood_oak',
        },
      ],
      source: 'plan',
      dimensionConfidence: 'exact',
    },
    // Level 2 Exterior (cantilevered west suite in vertical cedar)
    {
      id: 'w-l2-west',
      level: 2,
      x1: -8.28,
      z1: -4.6,
      x2: -8.28,
      z2: 5.2,
      thickness: 0.26,
      height: l2H,
      isExterior: true,
      isStructural: true,
      materialExterior: 'wood_cedar',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l2-west-glaze',
          kind: 'floor-to-ceiling-glazing',
          offset: 4.6,
          width: 4.2,
          height: l2H - 0.08,
          sillHeight: 0.0,
          mullions: 3,
          hasTransom: true,
          hasCurtains: true,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    {
      id: 'w-l2-north',
      level: 2,
      x1: -8.4,
      z1: -4.48,
      x2: 7.5,
      z2: -4.48,
      thickness: 0.26,
      height: l2H,
      isExterior: true,
      isStructural: true,
      materialExterior: 'paint_plaster_warm',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l2-clerestory',
          kind: 'window',
          offset: 7.6,
          width: 3.1,
          height: 1.74,
          sillHeight: 0.9,
          mullions: 2,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    {
      id: 'w-l2-east',
      level: 2,
      x1: 7.38,
      z1: -4.6,
      x2: 7.38,
      z2: 5.2,
      thickness: 0.26,
      height: l2H,
      isExterior: true,
      isStructural: true,
      materialExterior: 'wood_cedar',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l2-east-glaze',
          kind: 'floor-to-ceiling-glazing',
          offset: 4.8,
          width: 3.9,
          height: l2H - 0.08,
          sillHeight: 0.0,
          mullions: 3,
          hasCurtains: true,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    {
      id: 'w-l2-south-west',
      level: 2,
      x1: -8.4,
      z1: 5.08,
      x2: -1.6,
      z2: 5.08,
      thickness: 0.26,
      height: l2H,
      isExterior: true,
      materialExterior: 'wood_cedar',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l2-primary-slider',
          kind: 'sliding-door',
          offset: 0.95,
          width: 5.65,
          height: l2H - 0.08,
          sillHeight: 0.0,
          mullions: 4,
          hasTransom: true,
          hasCurtains: true,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    {
      id: 'w-l2-south-east',
      level: 2,
      x1: 2.8,
      z1: 5.08,
      x2: 7.5,
      z2: 5.08,
      thickness: 0.26,
      height: l2H,
      isExterior: true,
      materialExterior: 'wood_cedar',
      materialInterior: tm.wall,
      source: 'plan',
      dimensionConfidence: 'exact',
      openings: [
        {
          id: 'op-l2-lounge-slider',
          kind: 'sliding-door',
          offset: 0.2,
          width: 3.65,
          height: l2H - 0.08,
          sillHeight: 0.0,
          mullions: 3,
          hasTransom: true,
          hasCurtains: true,
          materialFrame: 'metal_bronze',
        },
      ],
    },
    // Level 2 Interior partitions
    {
      id: 'w-l2-primary-bath',
      level: 2,
      x1: -8.16,
      z1: -0.28,
      x2: -1.66,
      z2: -0.28,
      thickness: 0.15,
      height: l2H,
      isExterior: false,
      materialExterior: tm.wall,
      materialInterior: tm.wall,
      openings: [
        { id: 'op-ensuite-door', kind: 'door', offset: 4.95, width: 0.9, height: 2.2, sillHeight: 0.0, swingDeg: 0, materialLeaf: 'wood_walnut' },
      ],
      source: 'plan',
      dimensionConfidence: 'exact',
    },
    {
      id: 'w-l2-west-corridor',
      level: 2,
      x1: -1.66,
      z1: -4.48,
      x2: -1.66,
      z2: 5.08,
      thickness: 0.15,
      height: l2H,
      isExterior: false,
      materialExterior: tm.wall,
      materialInterior: tm.wall,
      openings: [
        { id: 'op-primary-door', kind: 'door', offset: 4.1, width: 0.98, height: 2.2, sillHeight: 0.0, swingDeg: 25, materialLeaf: 'wood_walnut' },
      ],
      source: 'plan',
      dimensionConfidence: 'exact',
    },
    {
      id: 'w-l2-east-div',
      level: 2,
      x1: 2.86,
      z1: 0.46,
      x2: 7.26,
      z2: 0.46,
      thickness: 0.15,
      height: l2H,
      isExterior: false,
      materialExterior: tm.wall,
      materialInterior: tm.wall,
      openings: [],
      source: 'plan',
      dimensionConfidence: 'exact',
    },
  ];

  const columns: ColumnIR[] = [
    { id: 'col-s1', level: 1, x: -1.6, z: 4.42, width: 0.18, depth: 0.18, height: l1H, shape: 'rect', material: 'metal_bronze' },
    { id: 'col-s2', level: 1, x: 3.0, z: 4.42, width: 0.18, depth: 0.18, height: l1H, shape: 'rect', material: 'metal_bronze' },
    { id: 'col-pier-w', level: 1, x: -7.38, z: 4.72, width: 0.28, depth: 0.56, height: l1H, shape: 'rect', material: 'concrete_boardformed' },
    { id: 'col-pier-e', level: 1, x: 7.38, z: 4.72, width: 0.28, depth: 0.56, height: l1H, shape: 'rect', material: 'concrete_boardformed' },
  ];

  const beams: BeamIR[] = [
    { id: 'beam-l1-south', level: 1, x1: -7.5, z1: 4.42, x2: 7.5, z2: 4.42, width: 0.28, depth: 0.22, soffitElevation: LEVEL2_Y - 0.42, material: 'metal_bronze' },
    { id: 'beam-portico', level: 1, x1: -1.85, z1: -5.38, x2: 2.75, z2: -5.38, width: 1.85, depth: 0.22, soffitElevation: LEVEL1_Y + 2.79, material: 'concrete_boardformed' },
  ];

  const balconies: BalconyIR[] = [
    {
      id: 'bal-l2-center',
      level: 2,
      x: 0.6,
      z: 4.75,
      width: 4.4,
      depth: 0.9,
      elevation: LEVEL2_Y,
      railingSides: ['south'],
      railingHeight: 1.05,
      materialDeck: 'stone_travertine',
      materialRailing: 'glass_railing',
    },
  ];

  const stairs: StaircaseIR[] = [
    {
      id: 'stair-main',
      levelFrom: 1,
      levelTo: 2,
      kind: 'straight-floating',
      startX: -1.25,
      startZ: -3.35,
      directionDeg: 0,
      width: 1.32,
      runLength: 3.9,
      totalRise: LEVEL2_Y - LEVEL1_Y,
      stepCount: 16,
      hasGlassRail: true,
      hasLedTreads: true,
      materialTread: 'wood_oak',
      materialStringer: 'metal_black_steel',
    },
  ];

  const rooms: RoomIR[] = ROOMS.filter((r) => r.level > 0 && r.planRect).map((r) => ({
    id: r.id,
    name: r.name,
    shortLabel: r.shortLabel,
    level: r.level,
    type:
      r.id === 'living'
        ? 'living'
        : r.id === 'dining'
          ? 'dining'
          : r.id === 'kitchen'
            ? 'kitchen'
            : r.id === 'primary-bed'
              ? 'primary-bedroom'
              : r.id === 'bedroom-2'
                ? 'bedroom'
                : r.id === 'ensuite' || r.id === 'powder'
                  ? 'bathroom'
                  : r.id === 'study'
                    ? 'study'
                    : r.id === 'foyer' || r.id === 'gallery'
                      ? 'foyer'
                      : 'lounge',
    bounds: r.planRect!,
    areaSqm: r.areaSqm,
    ceilingHeight: r.level === 2 ? 3.0 : 3.2,
    description: r.description,
    materialFloor: r.id === 'ensuite' || r.id === 'powder' ? 'ceramic_porcelain' : tm.floor,
    materialWall: tm.wall,
    hasCoveCeiling: r.id === 'living' || r.id === 'primary-bed' || r.id === 'dining',
    hasFeatureTvWall: r.id === 'living',
    hasWoodSlatWall: r.id === 'primary-bed',
    dimensionSource: 'exact-plan',
  }));

  const furniture: FurnitureItemIR[] = [
    { id: 'f-sofa', level: 1, roomId: 'living', asset: 'sectional_sofa', x: -4.35, y: LEVEL1_Y, z: 3.05, rotationDeg: 180 },
    { id: 'f-ctable', level: 1, roomId: 'living', asset: 'coffee_table', x: -4.25, y: LEVEL1_Y, z: 1.55, rotationDeg: 0 },
    { id: 'f-tvwall', level: 1, roomId: 'living', asset: 'tv_feature_wall', x: -4.75, y: LEVEL1_Y, z: -0.35, rotationDeg: 0, scale: [3.6, l1H - 0.14, 1] },
    { id: 'f-fireplace', level: 1, roomId: 'living', asset: 'fireplace', x: -7.12, y: LEVEL1_Y, z: 2.0, rotationDeg: 0 },
    { id: 'f-lamp1', level: 1, roomId: 'living', asset: 'floor_lamp', x: -6.45, y: LEVEL1_Y, z: 0.55, rotationDeg: 0 },
    { id: 'f-plant1', level: 1, roomId: 'living', asset: 'planter_indoor', x: -6.55, y: LEVEL1_Y, z: 3.72, rotationDeg: 0 },
    { id: 'f-dining', level: 1, roomId: 'dining', asset: 'dining_set', x: 0.65, y: LEVEL1_Y, z: 2.15, rotationDeg: 0 },
    { id: 'f-pendant', level: 1, roomId: 'dining', asset: 'linear_pendant', x: 0.65, y: ROOF_BASE_Y - 0.1, z: 2.15, rotationDeg: 0 },
    { id: 'f-kitchen', level: 1, roomId: 'kitchen', asset: 'kitchen_island_assembly', x: 5.32, y: LEVEL1_Y, z: -0.5, rotationDeg: 0 },
    { id: 'f-desk', level: 1, roomId: 'study', asset: 'desk_executive', x: -5.35, y: LEVEL1_Y, z: -2.55, rotationDeg: 0 },
    { id: 'f-shelf1', level: 1, roomId: 'study', asset: 'bookshelf', x: -5.45, y: LEVEL1_Y, z: -4.18, rotationDeg: 0 },
    { id: 'f-wc-van', level: 1, roomId: 'powder', asset: 'vanity_single', x: -2.5, y: LEVEL1_Y, z: -4.08, rotationDeg: 0 },
    { id: 'f-wc-toi', level: 1, roomId: 'powder', asset: 'toilet', x: -3.0, y: LEVEL1_Y, z: -3.1, rotationDeg: 90 },
    { id: 'f-bed-p', level: 2, roomId: 'primary-bed', asset: 'bed_king_suite', x: -5.05, y: LEVEL2_Y, z: 1.02, rotationDeg: 0 },
    { id: 'f-tub', level: 2, roomId: 'ensuite', asset: 'soaking_tub', x: -5.15, y: LEVEL2_Y, z: -3.5, rotationDeg: 90 },
    { id: 'f-van-d', level: 2, roomId: 'ensuite', asset: 'vanity_double', x: -4.75, y: LEVEL2_Y, z: -0.68, rotationDeg: 180 },
    { id: 'f-toi-e', level: 2, roomId: 'ensuite', asset: 'toilet', x: -7.65, y: LEVEL2_Y, z: -1.6, rotationDeg: 90 },
    { id: 'f-shower', level: 2, roomId: 'ensuite', asset: 'shower_enclosure', x: -7.25, y: LEVEL2_Y, z: -3.6, rotationDeg: 0 },
    { id: 'f-ward', level: 2, roomId: 'ensuite', asset: 'wardrobe', x: -2.18, y: LEVEL2_Y, z: -2.9, rotationDeg: 0 },
    { id: 'f-bed-g', level: 2, roomId: 'bedroom-2', asset: 'bed_queen_suite', x: 5.65, y: LEVEL2_Y, z: -2.6, rotationDeg: -90 },
    { id: 'f-lounge', level: 2, roomId: 'lounge', asset: 'lounge_chair', x: 4.6, y: LEVEL2_Y, z: 2.35, rotationDeg: 38 },
    { id: 'f-pergola', level: 0, asset: 'pergola', x: -5.4, y: 0.16, z: 6.45, rotationDeg: 0, scale: [6.0, 3.02, 2.75] },
    { id: 'f-firepit', level: 0, asset: 'fire_pit_lounge', x: -7.4, y: 0.16, z: 10.0, rotationDeg: 0 },
    { id: 'f-lg1', level: 0, asset: 'pool_lounger', x: 5.9, y: 0.17, z: 10.2, rotationDeg: 180 },
    { id: 'f-lg2', level: 0, asset: 'pool_lounger', x: 7.4, y: 0.17, z: 10.2, rotationDeg: 180 },
    { id: 'f-umb', level: 0, asset: 'patio_umbrella', x: 6.65, y: 0.17, z: 8.7, rotationDeg: 0 },
    { id: 'f-car', level: 0, asset: 'sedan_modern', x: 11.3, y: 0.04, z: -10.8, rotationDeg: 180 },
  ];

  const trees: TreeInstanceIR[] = [
    { id: 'tr-1', species: 'oak', x: -11.8, y: 0, z: 7.6, height: 6.8, rotationDeg: 18, seed: 11 },
    { id: 'tr-2', species: 'olive', x: -11.4, y: 0, z: -7.8, height: 5.4, rotationDeg: 85, seed: 22 },
    { id: 'tr-3', species: 'maple', x: 16.0, y: 0, z: -9.4, height: 6.1, rotationDeg: 140, seed: 33 },
    { id: 'tr-4', species: 'palm', x: 12.6, y: 0, z: 9.8, height: 6.5, rotationDeg: 40, seed: 44 },
    { id: 'tr-5', species: 'birch', x: 7.2, y: 0, z: -11.4, height: 5.6, rotationDeg: 210, seed: 55 },
    { id: 'tr-6', species: 'oak', x: -5.8, y: 0, z: -11.2, height: 6.2, rotationDeg: 295, seed: 66 },
    { id: 'tr-c1', species: 'cypress', x: -16.2, y: 0, z: -10.5, height: 7.0, rotationDeg: 12, seed: 71 },
    { id: 'tr-c2', species: 'cypress', x: -16.2, y: 0, z: -6.5, height: 6.4, rotationDeg: 90, seed: 72 },
    { id: 'tr-c3', species: 'cypress', x: 16.8, y: 0, z: -11.8, height: 6.8, rotationDeg: 45, seed: 73 },
    { id: 'tr-c4', species: 'cypress', x: 16.2, y: 0, z: 6.5, height: 6.3, rotationDeg: 170, seed: 74 },
  ];

  const shrubs: ShrubInstanceIR[] = [
    { id: 'sh-1', species: 'ornamental_grass', x: 10.4, y: 0.22, z: -1.4, radius: 0.55, height: 0.72, seed: 101 },
    { id: 'sh-2', species: 'lavender', x: 10.4, y: 0.22, z: 0.5, radius: 0.58, height: 0.55, hasFlowers: true, seed: 102 },
    { id: 'sh-3', species: 'boxwood', x: 10.4, y: 0.22, z: 2.4, radius: 0.62, height: 0.65, seed: 103 },
    { id: 'sh-4', species: 'bougainvillea', x: 10.4, y: 0.22, z: 4.1, radius: 0.65, height: 0.85, hasFlowers: true, seed: 104 },
    { id: 'sh-5', species: 'agave', x: -11.4, y: 0.22, z: -3.2, radius: 0.6, height: 0.58, seed: 105 },
    { id: 'sh-6', species: 'fern', x: -11.4, y: 0.22, z: -1.1, radius: 0.55, height: 0.52, seed: 106 },
    { id: 'sh-7', species: 'lavender', x: -6.4, y: 0.22, z: -6.2, radius: 0.55, height: 0.52, hasFlowers: true, seed: 107 },
    { id: 'sh-8', species: 'bougainvillea', x: 6.6, y: 0.22, z: -6.2, radius: 0.62, height: 0.78, hasFlowers: true, seed: 108 },
    { id: 'sh-9', species: 'ornamental_grass', x: 8.6, y: 0.0, z: 12.8, radius: 0.6, height: 0.76, seed: 109 },
    { id: 'sh-10', species: 'agave', x: -8.9, y: 0.0, z: 12.4, radius: 0.62, height: 0.6, seed: 110 },
  ];

  return {
    version: '1.0.0',
    metadata: {
      name: 'Courtyard Pavilion',
      tagline: 'Cantilevered Contemporary Courtyard Residence',
      projectCode: 'AP-VILLA-FLAGSHIP',
      buildingKind: 'villa',
      style: 'modern-pavilion',
      units: 'm',
      originalUnitsDetected: 'm',
      sourceType: 'flagship',
      dimensionPreserved: true,
      warnings: [],
      footprintWidth: W,
      footprintDepth: D,
      stories: 2,
      totalAreaSqm: 312,
    },
    theme,
    lighting: {
      preset: lightingPreset,
      sunAzimuthDeg: sun.az,
      sunElevationDeg: sun.el,
      exposureEv: sun.ev,
      interiorLightsEnabled: sun.interior,
      interiorDimmer: sun.dimmer,
    },
    renderSettings: {
      tier,
      engine: 'CYCLES',
      colorManagement: 'AgX',
    },
    levels: [
      { number: 1, label: 'Ground Level', elevation: LEVEL1_Y, floorToFloor: 3.4, ceilingHeight: 3.2 },
      { number: 2, label: 'Upper Level', elevation: LEVEL2_Y, floorToFloor: 3.0, ceilingHeight: 3.0 },
    ],
    slabs,
    walls,
    columns,
    beams,
    balconies,
    stairs,
    roof: {
      kind: 'flat',
      elevation: ROOF_BASE_Y,
      overhang: 0.85,
      parapetHeight: 0.42,
      parapetThickness: 0.24,
      ridgeHeight: 0.0,
      hasSkylight: true,
      skylightBounds: { x: 0.6, z: -0.4, width: 4.0, depth: 6.0 },
      hasSolar: true,
      solarCount: 6,
      hasRooftopGarden: true,
      materialRoof: 'gravel_roof_ballast',
      materialSoffit: 'wood_cedar',
      materialCoping: 'metal_bronze',
    },
    rooms,
    furniture,
    landscape: {
      terrainWidth: 160,
      terrainDepth: 160,
      terrainRelief: 1.8,
      hasLawnGrassScatter: true,
      grassDensity: tier === 'ultra' ? 'high' : tier === 'professional' ? 'medium' : 'low',
      pool: {
        x: -0.5,
        z: 10.0,
        width: 10.0,
        depth: 4.4,
        waterDepth: 1.45,
        hasSteps: true,
        hasLadder: true,
        hasUnderwaterLed: true,
      },
      driveway: {
        x: 11.4,
        z: -11.4,
        width: 5.2,
        depth: 12.2,
        material: 'paver_granite',
      },
      pathways: [
        {
          points: [[0.5, -4.8], [0.5, -13.0]],
          width: 1.9,
          material: 'stone_travertine',
          steppingStones: true,
        },
      ],
      planterBeds: [
        { x: 10.4, z: 1.2, width: 1.35, depth: 7.8, height: 0.28 },
        { x: -11.4, z: -1.8, width: 1.35, depth: 6.2, height: 0.28 },
        { x: 6.6, z: -6.2, width: 4.2, depth: 1.25, height: 0.28 },
        { x: -6.4, z: -6.2, width: 3.8, depth: 1.25, height: 0.28 },
      ],
      trees,
      shrubs,
      contextBuildings: [
        { x: -30.5, z: -2.5, width: 11.5, depth: 8.6, height: 3.8, style: 'villa-flat', rotationDeg: 180 },
        { x: 31.5, z: -1.5, width: 11.0, depth: 9.0, height: 6.4, style: 'villa-gable', rotationDeg: 180 },
        { x: -22.5, z: -39.5, width: 12.2, depth: 8.4, height: 6.6, style: 'villa-flat', rotationDeg: 0 },
        { x: 2.8, z: -40.5, width: 12.8, depth: 9.2, height: 6.8, style: 'villa-flat', rotationDeg: 0 },
      ],
      includeStreet: true,
      includeDistantHills: true,
    },
    cameras: defaultVillaCameras(W, D, 2, ROOF_BASE_Y + 0.42, 10.0),
  };
}

/**
 * Compiles any ArchitecturalBlueprint (villa or luxury tower, AI or CAD-imported)
 * into the canonical ArchitecturalSceneIR v1.0.
 */
export function compileBlueprintToSceneIR(
  bp: ArchitecturalBlueprint | null,
  options?: { tier?: RenderTier; activeTowerFloor?: number; theme?: InteriorThemeId }
): ArchitecturalSceneIR {
  const tier = options?.tier ?? 'professional';
  if (!bp) {
    return compileFlagshipVillaIR(options?.theme ?? 'ivory-walnut', 'golden', tier);
  }

  const theme = options?.theme ?? bp.interiorTheme ?? 'ivory-walnut';
  const tm = themeMaterials(theme);
  const sun = sunForPreset(bp.palette.lightingPreset);
  const warnings: string[] = [];

  if (bp.buildingKind === 'tower' || bp.style === 'luxury-tower') {
    const towerFloors = Math.max(4, Math.min(16, Math.round(bp.towerFloors ?? 12)));
    const activeFloor = Math.max(1, Math.min(towerFloors, Math.round(options?.activeTowerFloor ?? Math.round(towerFloors * 0.65))));
    const podiumH = 4.4;
    const floorH = 3.2;
    const podW = 31.6;
    const podD = 20.8;
    const totalTop = podiumH + towerFloors * floorH;
    const activeY = podiumH + (activeFloor - 1) * floorH;

    return {
      version: '1.0.0',
      metadata: {
        name: bp.name,
        tagline: bp.tagline,
        projectCode: `AP-TOWER-${towerFloors}F`,
        buildingKind: 'tower',
        style: 'luxury-tower',
        units: 'm',
        sourceType: bp.siteContext ? 'site-map' : 'ai-prompt',
        dimensionPreserved: true,
        warnings: ['Tower typical floorplan generated from architectural H-core template.'],
        footprintWidth: 28.0,
        footprintDepth: 17.2,
        stories: towerFloors,
        totalAreaSqm: towerFloors * 352,
        siteCoords: bp.siteContext
          ? { lat: bp.siteContext.lat, lng: bp.siteContext.lng, locationTitle: bp.siteContext.locationTitle }
          : undefined,
      },
      theme,
      lighting: {
        preset: bp.palette.lightingPreset,
        sunAzimuthDeg: sun.az,
        sunElevationDeg: sun.el,
        exposureEv: sun.ev,
        interiorLightsEnabled: sun.interior,
        interiorDimmer: sun.dimmer,
      },
      renderSettings: {
        tier,
        engine: 'CYCLES',
        colorManagement: 'AgX',
      },
      levels: [
        { number: 0, label: 'Podium Lobby', elevation: 0.22, floorToFloor: podiumH, ceilingHeight: podiumH - 0.3 },
        { number: activeFloor, label: `Active Floor F${activeFloor}`, elevation: activeY + 0.22, floorToFloor: floorH, ceilingHeight: floorH - 0.22 },
      ],
      slabs: [
        {
          id: 'slab-tower-podium',
          level: 0,
          polygon: [[-podW / 2, -podD / 2], [podW / 2, -podD / 2], [podW / 2, podD / 2], [-podW / 2, podD / 2]],
          elevation: 0.0,
          thickness: 0.22,
          materialTop: 'stone_travertine',
          materialBottom: 'concrete_smooth',
          hasFasciaTrim: true,
        },
      ],
      walls: [],
      columns: [],
      beams: [],
      balconies: [],
      stairs: [
        {
          id: 'stair-tower-core',
          levelFrom: activeFloor,
          levelTo: activeFloor + 1,
          kind: 'dogleg-core',
          startX: -1.65,
          startZ: -2.84,
          directionDeg: 0,
          width: 1.38,
          runLength: 3.06,
          totalRise: floorH,
          stepCount: 18,
          hasGlassRail: false,
          hasLedTreads: false,
          materialTread: 'concrete_smooth',
          materialStringer: 'metal_black_steel',
        },
      ],
      roof: {
        kind: 'parapet-terrace',
        elevation: totalTop,
        overhang: 0.2,
        parapetHeight: 1.05,
        parapetThickness: 0.26,
        ridgeHeight: 0,
        hasSkylight: false,
        hasSolar: true,
        solarCount: 8,
        hasRooftopGarden: true,
        materialRoof: 'stone_travertine',
        materialSoffit: 'concrete_smooth',
        materialCoping: 'metal_bronze',
      },
      rooms: [
        { id: 'flat-a', name: `F${activeFloor} · Flat A (3BHK)`, shortLabel: 'Flat A', level: activeFloor, type: 'living', bounds: [-14, 0, -3.8, 8.6], areaSqm: 88, ceilingHeight: 2.98, description: 'Corner 3BHK panoramic suite.', materialFloor: tm.floor, materialWall: tm.wall, hasCoveCeiling: true, hasFeatureTvWall: true, dimensionSource: 'program-derived' },
        { id: 'flat-b', name: `F${activeFloor} · Flat B (2BHK)`, shortLabel: 'Flat B', level: activeFloor, type: 'living', bounds: [-14, -8.6, -3.8, 0], areaSqm: 88, ceilingHeight: 2.98, description: 'North-west 2BHK suite.', materialFloor: tm.floor, materialWall: tm.wall, hasCoveCeiling: true, hasFeatureTvWall: true, dimensionSource: 'program-derived' },
        { id: 'flat-c', name: `F${activeFloor} · Flat C (2BHK)`, shortLabel: 'Flat C', level: activeFloor, type: 'living', bounds: [3.8, -8.6, 14, 0], areaSqm: 88, ceilingHeight: 2.98, description: 'North-east 2BHK suite.', materialFloor: tm.floor, materialWall: tm.wall, hasCoveCeiling: true, hasFeatureTvWall: true, dimensionSource: 'program-derived' },
        { id: 'flat-d', name: `F${activeFloor} · Flat D (3BHK)`, shortLabel: 'Flat D', level: activeFloor, type: 'living', bounds: [3.8, 0, 14, 8.6], areaSqm: 88, ceilingHeight: 2.98, description: 'Corner 3BHK sunlit suite.', materialFloor: tm.floor, materialWall: tm.wall, hasCoveCeiling: true, hasFeatureTvWall: true, dimensionSource: 'program-derived' },
      ],
      furniture: [
        { id: 't-suv-1', level: 0, asset: 'suv_electric', x: -3.4, y: 0.05, z: -podD / 2 - 2.6, rotationDeg: 90 },
        { id: 't-suv-2', level: 0, asset: 'suv_electric', x: 3.4, y: 0.05, z: -podD / 2 - 2.6, rotationDeg: 90 },
        { id: 't-pergola-roof', level: towerFloors, asset: 'pergola', x: 0, y: totalTop + 0.3, z: 2.5, rotationDeg: 0, scale: [6.0, 2.7, 4.0] },
        { id: 't-lg1', level: 0, asset: 'pool_lounger', x: 7.5, y: 0.2, z: podD / 2 + 3.4, rotationDeg: -90 },
        { id: 't-lg2', level: 0, asset: 'pool_lounger', x: 7.5, y: 0.2, z: podD / 2 + 5.2, rotationDeg: -90 },
        { id: 't-lg3', level: 0, asset: 'pool_lounger', x: -7.5, y: 0.2, z: podD / 2 + 3.4, rotationDeg: 90 },
        { id: 't-lg4', level: 0, asset: 'pool_lounger', x: -7.5, y: 0.2, z: podD / 2 + 5.2, rotationDeg: 90 },
        { id: 't-umb', level: 0, asset: 'patio_umbrella', x: 8.2, y: 0.2, z: podD / 2 + 4.3, rotationDeg: 0 },
      ],
      landscape: {
        terrainWidth: 190,
        terrainDepth: 190,
        terrainRelief: 0.8,
        hasLawnGrassScatter: true,
        grassDensity: tier === 'ultra' ? 'high' : 'medium',
        pool: {
          x: 0,
          z: podD / 2 + 4.3,
          width: 12.0,
          depth: 4.2,
          waterDepth: 1.5,
          hasSteps: true,
          hasLadder: true,
          hasUnderwaterLed: true,
        },
        driveway: {
          x: 0,
          z: -podD / 2 - 6.5,
          width: 14.0,
          depth: 12.6,
          material: 'asphalt_road',
        },
        pathways: [
          { points: [[-8, podD / 2 + 1.4], [8, podD / 2 + 1.4]], width: 2.2, material: 'stone_travertine' },
        ],
        planterBeds: [
          { x: -12.6, z: podD / 2 + 4.3, width: 5.2, depth: 1.8, height: 0.32 },
          { x: 12.6, z: podD / 2 + 4.3, width: 5.2, depth: 1.8, height: 0.32 },
        ],
        trees: [
          { id: 'tt-1', species: 'palm', x: -18.5, y: 0, z: -8.5, height: 7.4, rotationDeg: 14, seed: 201 },
          { id: 'tt-2', species: 'palm', x: 18.5, y: 0, z: -8.5, height: 7.8, rotationDeg: 82, seed: 202 },
          { id: 'tt-3', species: 'palm', x: -18.5, y: 0, z: 0.5, height: 6.9, rotationDeg: 133, seed: 203 },
          { id: 'tt-4', species: 'palm', x: 18.5, y: 0, z: 0.5, height: 7.2, rotationDeg: 245, seed: 204 },
          { id: 'tt-5', species: 'oak', x: -18.8, y: 0, z: 9.2, height: 6.8, rotationDeg: 35, seed: 205 },
          { id: 'tt-6', species: 'maple', x: 18.8, y: 0, z: 9.2, height: 6.5, rotationDeg: 192, seed: 206 },
        ],
        shrubs: [
          { id: 'ts-1', species: 'bougainvillea', x: -13.6, y: 0.28, z: podD / 2 + 4.3, radius: 0.72, height: 0.85, hasFlowers: true, seed: 301 },
          { id: 'ts-2', species: 'ornamental_grass', x: -11.4, y: 0.28, z: podD / 2 + 4.3, radius: 0.65, height: 0.78, seed: 302 },
          { id: 'ts-3', species: 'bougainvillea', x: 13.6, y: 0.28, z: podD / 2 + 4.3, radius: 0.72, height: 0.85, hasFlowers: true, seed: 303 },
          { id: 'ts-4', species: 'ornamental_grass', x: 11.4, y: 0.28, z: podD / 2 + 4.3, radius: 0.65, height: 0.78, seed: 304 },
        ],
        contextBuildings: [
          { x: -52, z: -48, width: 22, depth: 16, height: 34, style: 'urban-tower' },
          { x: 0, z: -56, width: 26, depth: 18, height: 42, style: 'urban-tower' },
          { x: 54, z: -46, width: 20, depth: 16, height: 30, style: 'urban-tower' },
          { x: -54, z: 22, width: 22, depth: 18, height: 24, style: 'midrise' },
          { x: 56, z: 18, width: 24, depth: 18, height: 28, style: 'midrise' },
        ],
        includeStreet: true,
        includeDistantHills: false,
      },
      tower: {
        floorCount: towerFloors,
        podiumHeight: podiumH,
        typicalFloorHeight: floorH,
        activeFloor,
        wingWidth: 10.2,
        wingDepth: 17.2,
        coreWidth: 7.6,
        coreDepth: 10.8,
        flatsPerFloor: 4,
        hasTwinElevators: true,
        hasDoglegFireStair: true,
        hasRooftopGarden: true,
      },
      cameras: defaultTowerCameras(podW, podD, towerFloors, podiumH, floorH, activeFloor),
    };
  }

  // Villa blueprint compilation (honoring cadWalls when present!)
  const W = bp.footprintWidth;
  const D = bp.footprintDepth;
  const halfW = W / 2;
  const halfD = D / 2;
  const wallH = bp.wallHeight;
  const l1Y = 0.24;
  const l2Y = l1Y + wallH + 0.2;
  const roofY = bp.stories === 2 ? l2Y + wallH : l1Y + wallH;
  const accentMat: MaterialId =
    bp.palette.accentCladding === 'concrete'
      ? 'concrete_boardformed'
      : bp.palette.accentCladding === 'walnut'
        ? 'wood_walnut'
        : bp.palette.accentCladding === 'plasterDark'
          ? 'paint_plaster_charcoal'
          : 'wood_cedar';

  const walls: WallIR[] = [];
  if (bp.cadWalls && bp.cadWalls.length > 0) {
    bp.cadWalls.forEach((seg, idx) => {
      walls.push({
        id: `cad-w-${idx + 1}`,
        level: seg.level ?? 1,
        x1: seg.x1,
        z1: seg.z1,
        x2: seg.x2,
        z2: seg.z2,
        thickness: seg.thickness ?? 0.16,
        height: wallH,
        isExterior: (seg.thickness ?? 0.16) >= 0.2,
        materialExterior: 'paint_plaster_warm',
        materialInterior: tm.wall,
        openings: [],
        source: 'cad',
        dimensionConfidence: 'exact',
      });
    });
  } else {
    warnings.push('No CAD wall segments provided; exterior shell synthesized from blueprint footprint bounds.');
    for (let lvl = 1; lvl <= bp.stories; lvl++) {
      walls.push(
        {
          id: `v-l${lvl}-south`,
          level: lvl,
          x1: -halfW,
          z1: halfD - 0.13,
          x2: halfW,
          z2: halfD - 0.13,
          thickness: 0.26,
          height: wallH,
          isExterior: true,
          materialExterior: accentMat,
          materialInterior: tm.wall,
          source: 'derived',
          dimensionConfidence: 'inferred',
          openings: [
            {
              id: `op-l${lvl}-s`,
              kind: 'sliding-door',
              offset: 0.95,
              width: Math.max(2.4, W - 1.9),
              height: wallH - 0.08,
              sillHeight: 0.0,
              mullions: Math.max(3, Math.round(W / 2.2)),
              hasTransom: true,
              hasCurtains: true,
            },
          ],
        },
        {
          id: `v-l${lvl}-north`,
          level: lvl,
          x1: -halfW,
          z1: -halfD + 0.13,
          x2: halfW,
          z2: -halfD + 0.13,
          thickness: 0.26,
          height: wallH,
          isExterior: true,
          materialExterior: 'paint_plaster_warm',
          materialInterior: tm.wall,
          source: 'derived',
          dimensionConfidence: 'inferred',
          openings: lvl === 1
            ? [{ id: 'op-v-front-door', kind: 'pivot-door', offset: halfW - 0.65, width: 1.24, height: 2.58, sillHeight: 0, swingDeg: 14, materialLeaf: 'wood_cedar' }]
            : [{ id: 'op-v-l2-win', kind: 'window', offset: halfW - 1.6, width: 3.2, height: wallH - 1.0, sillHeight: 0.9, mullions: 3 }],
        },
        {
          id: `v-l${lvl}-west`,
          level: lvl,
          x1: -halfW + 0.13,
          z1: -halfD,
          x2: -halfW + 0.13,
          z2: halfD,
          thickness: 0.26,
          height: wallH,
          isExterior: true,
          materialExterior: accentMat,
          materialInterior: tm.wall,
          source: 'derived',
          dimensionConfidence: 'inferred',
          openings: [{ id: `op-l${lvl}-w`, kind: 'floor-to-ceiling-glazing', offset: D * 0.54, width: Math.max(1.8, D * 0.36), height: wallH - 0.08, sillHeight: 0, mullions: 3 }],
        },
        {
          id: `v-l${lvl}-east`,
          level: lvl,
          x1: halfW - 0.13,
          z1: -halfD,
          x2: halfW - 0.13,
          z2: halfD,
          thickness: 0.26,
          height: wallH,
          isExterior: true,
          materialExterior: 'paint_plaster_warm',
          materialInterior: tm.wall,
          source: 'derived',
          dimensionConfidence: 'inferred',
          openings: [{ id: `op-l${lvl}-e`, kind: 'floor-to-ceiling-glazing', offset: D * 0.56, width: Math.max(1.8, D * 0.34), height: wallH - 0.08, sillHeight: 0, mullions: 3 }],
        }
      );
    }
  }

  const rooms: RoomIR[] = bp.rooms.map((r, i) => {
    const b: [number, number, number, number] = r.cadRect ?? [
      -halfW + 0.3 + (i % 2) * (W * 0.45),
      -halfD + 0.3 + (Math.floor(i / 2) % 2) * (D * 0.45),
      -halfW + 0.3 + ((i % 2) + 1) * (W * 0.45),
      -halfD + 0.3 + ((Math.floor(i / 2) % 2) + 1) * (D * 0.45),
    ];
    return {
      id: r.id,
      name: r.name,
      shortLabel: r.shortLabel,
      level: r.level,
      type: r.type,
      bounds: b,
      areaSqm: Math.round(Math.abs((b[2] - b[0]) * (b[3] - b[1])) * 10) / 10,
      ceilingHeight: wallH,
      description: r.description,
      materialFloor: r.type === 'bathroom' ? 'ceramic_porcelain' : tm.floor,
      materialWall: tm.wall,
      hasCoveCeiling: r.type === 'living' || r.type === 'primary-bedroom' || r.type === 'dining',
      hasFeatureTvWall: r.type === 'living',
      dimensionSource: r.cadRect ? 'cad-label' : 'program-derived',
    };
  });

  const poolZ = bp.features.hasPool ? halfD + 6.1 : null;
  const trees: TreeInstanceIR[] = [];
  const speciesCycle: TreeInstanceIR['species'][] = ['oak', 'olive', 'maple', 'palm', 'birch', 'cypress'];
  const ringPts: Array<[number, number, number]> = [
    [-halfW - 4.8, halfD + 3.2, 6.2],
    [halfW + 4.8, -halfD - 2.6, 5.8],
    [-halfW - 4.5, -halfD - 3.0, 5.5],
    [halfW + 5.2, halfD + 4.6, 6.0],
    [-halfW - 4.2, -0.5, 5.4],
    [halfW + 4.8, 0.2, 5.6],
    [-6.2, -halfD - 5.4, 5.2],
    [7.0, -halfD - 5.2, 5.5],
  ];
  for (let i = 0; i < Math.min(bp.features.treeCount, ringPts.length); i++) {
    const [tx, tz, th] = ringPts[i];
    trees.push({
      id: `bp-tr-${i + 1}`,
      species: speciesCycle[i % speciesCycle.length],
      x: tx,
      y: 0,
      z: tz,
      height: th,
      rotationDeg: (i * 57) % 360,
      seed: 400 + i * 13,
    });
  }

  return {
    version: '1.0.0',
    metadata: {
      name: bp.name,
      tagline: bp.tagline,
      projectCode: bp.id.toUpperCase(),
      buildingKind: 'villa',
      style: bp.style,
      units: 'm',
      originalUnitsDetected: bp.cadStats?.detectedUnits ?? 'm',
      sourceType: bp.cadStats
        ? bp.cadStats.format === 'DXF'
          ? 'dxf'
          : bp.cadStats.format === 'SVG'
            ? 'svg'
            : bp.cadStats.format === 'PDF'
              ? 'pdf-vision'
              : bp.cadStats.format === 'IMAGE'
                ? 'image-vision'
                : 'json'
        : bp.siteContext
          ? 'site-map'
          : 'ai-prompt',
      dimensionPreserved: Boolean(bp.cadWalls?.length) || !bp.cadStats,
      warnings,
      footprintWidth: W,
      footprintDepth: D,
      stories: bp.stories,
      totalAreaSqm: Math.round(W * D * bp.stories),
      siteCoords: bp.siteContext
        ? { lat: bp.siteContext.lat, lng: bp.siteContext.lng, locationTitle: bp.siteContext.locationTitle }
        : undefined,
    },
    theme,
    lighting: {
      preset: bp.palette.lightingPreset,
      sunAzimuthDeg: sun.az,
      sunElevationDeg: sun.el,
      exposureEv: sun.ev,
      interiorLightsEnabled: sun.interior,
      interiorDimmer: sun.dimmer,
    },
    renderSettings: {
      tier,
      engine: 'CYCLES',
      colorManagement: 'AgX',
    },
    levels: Array.from({ length: bp.stories }, (_, i) => ({
      number: i + 1,
      label: i === 0 ? 'Ground Level' : 'Upper Level',
      elevation: i === 0 ? l1Y : l2Y,
      floorToFloor: wallH + 0.2,
      ceilingHeight: wallH,
    })),
    slabs: Array.from({ length: bp.stories }, (_, i) => ({
      id: `bp-slab-${i + 1}`,
      level: i + 1,
      polygon: [[-halfW, -halfD], [halfW, -halfD], [halfW, halfD], [-halfW, halfD]],
      elevation: i === 0 ? 0.0 : l2Y - 0.22,
      thickness: 0.22,
      materialTop: tm.floor,
      materialBottom: i === 0 ? 'concrete_boardformed' : 'wood_cedar',
      hasFasciaTrim: true,
      hasSoffitLights: i > 0,
    })),
    walls,
    columns: [],
    beams: [],
    balconies: bp.features.hasBalcony && bp.stories === 2
      ? [{
          id: 'bp-bal-s',
          level: 2,
          x: 0,
          z: halfD + 0.65,
          width: W + 0.8,
          depth: 1.3,
          elevation: l2Y,
          railingSides: ['south', 'east', 'west'],
          railingHeight: 1.05,
          materialDeck: 'stone_travertine',
          materialRailing: 'glass_railing',
        }]
      : [],
    stairs: bp.stories === 2
      ? [{
          id: 'bp-stair-1',
          levelFrom: 1,
          levelTo: 2,
          kind: 'straight-floating',
          startX: -1.7,
          startZ: -halfD + 1.15,
          directionDeg: 0,
          width: 1.16,
          runLength: 3.4,
          totalRise: l2Y - l1Y,
          stepCount: 16,
          hasGlassRail: true,
          hasLedTreads: true,
          materialTread: 'wood_oak',
          materialStringer: 'metal_black_steel',
        }]
      : [],
    roof: {
      kind: bp.roofType,
      elevation: roofY,
      overhang: 1.4,
      parapetHeight: 0.52,
      parapetThickness: 0.24,
      ridgeHeight: bp.roofType === 'gable' ? 2.75 : bp.roofType === 'shed' ? 1.4 : 0,
      hasSkylight: bp.features.hasSkylight,
      skylightBounds: bp.features.hasSkylight ? { x: -halfW * 0.18, z: 0, width: 3.8, depth: 3.2 } : undefined,
      hasSolar: bp.features.hasSolar,
      solarCount: 5,
      hasRooftopGarden: bp.roofType === 'flat',
      materialRoof: bp.roofType === 'flat' ? 'gravel_roof_ballast' : 'metal_bronze',
      materialSoffit: 'wood_cedar',
      materialCoping: 'metal_bronze',
    },
    rooms,
    furniture: [],
    landscape: {
      terrainWidth: 160,
      terrainDepth: 160,
      terrainRelief: 1.4,
      hasLawnGrassScatter: true,
      grassDensity: tier === 'ultra' ? 'high' : 'medium',
      pool: bp.features.hasPool
        ? {
            x: 0,
            z: halfD + 6.1,
            width: Math.min(10.2, W * 0.68),
            depth: 4.3,
            waterDepth: 1.45,
            hasSteps: true,
            hasLadder: true,
            hasUnderwaterLed: true,
          }
        : undefined,
      driveway: {
        x: -halfW * 0.48 - 1.8,
        z: -halfD - 4.4,
        width: 3.8,
        depth: 8.8,
        material: 'paver_granite',
      },
      pathways: [
        { points: [[0.3, -halfD - 0.8], [0.3, -halfD - 8.5]], width: 2.0, material: 'stone_travertine', steppingStones: true },
      ],
      planterBeds: [
        { x: -halfW - 1.85, z: 0.4, width: 1.35, depth: D * 0.85, height: 0.28 },
        { x: halfW + 1.85, z: 0.4, width: 1.35, depth: D * 0.85, height: 0.28 },
      ],
      trees,
      shrubs: [
        { id: 'bs-1', species: 'lavender', x: -halfW - 1.85, y: 0.24, z: -1.5, radius: 0.55, height: 0.55, hasFlowers: true, seed: 501 },
        { id: 'bs-2', species: 'ornamental_grass', x: -halfW - 1.85, y: 0.24, z: 1.5, radius: 0.55, height: 0.72, seed: 502 },
        { id: 'bs-3', species: 'bougainvillea', x: halfW + 1.85, y: 0.24, z: -1.2, radius: 0.62, height: 0.8, hasFlowers: true, seed: 503 },
        { id: 'bs-4', species: 'agave', x: halfW + 1.85, y: 0.24, z: 1.8, radius: 0.58, height: 0.58, seed: 504 },
      ],
      contextBuildings: [],
      includeStreet: true,
      includeDistantHills: true,
    },
    cameras: defaultVillaCameras(W, D, bp.stories, roofY + 0.52, poolZ),
  };
}
