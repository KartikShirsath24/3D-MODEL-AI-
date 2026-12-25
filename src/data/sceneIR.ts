/**
 * Canonical Architectural Scene Intermediate Representation (Scene IR v1.0).
 *
 * Single source of truth synchronized across:
 *   - Gemini Architectural Intelligence (plan interpretation without inventing dimensions)
 *   - CAD / DXF / SVG / JSON / IFC Importer
 *   - Blender Professional Modeling & Cycles Rendering Engine (`blender/build_project.py`)
 *   - Three.js Real-Time WebGL Viewport (`src/scene/`)
 *   - Independent AI Quality-Control Inspector (`qc/inspector.py`)
 *   - Higgsfield Geometry-Locked Cinematic Video Adapter (`blender/higgsfield_pipeline.py`)
 *
 * Units: Right-handed meters. Plan coordinates are (x, z) in WebGL / (x, -z) in Blender Z-up.
 * Floor elevations are explicit in meters (y in WebGL / z in Blender).
 */

export type SceneIRVersion = '1.0.0';
export type BuildingKind = 'villa' | 'tower';
export type RoofStyle = 'flat' | 'gable' | 'shed' | 'hip' | 'parapet-terrace';
export type RenderTier = 'preview' | 'professional' | 'ultra';
export type LightingPresetIR = 'morning' | 'noon' | 'golden' | 'dusk' | 'night';

export type MaterialId =
  | 'marble_calacatta'
  | 'marble_emperador'
  | 'granite_flamed'
  | 'concrete_boardformed'
  | 'concrete_smooth'
  | 'stone_travertine'
  | 'stone_limestone'
  | 'stone_slate'
  | 'wood_oak'
  | 'wood_walnut'
  | 'wood_cedar'
  | 'wood_teak'
  | 'brick_handlaid'
  | 'glass_low_iron'
  | 'glass_railing'
  | 'glass_frosted'
  | 'metal_bronze'
  | 'metal_black_steel'
  | 'metal_brass'
  | 'metal_chrome'
  | 'ceramic_porcelain'
  | 'ceramic_glazed_white'
  | 'ceramic_pool_mosaic'
  | 'paint_plaster_warm'
  | 'paint_plaster_ivory'
  | 'paint_plaster_charcoal'
  | 'fabric_boucle'
  | 'fabric_linen_oat'
  | 'fabric_linen_white'
  | 'fabric_leather_cognac'
  | 'fabric_rug_wool'
  | 'grass_meadow'
  | 'soil_mulch'
  | 'bark_oak'
  | 'foliage_broadleaf'
  | 'foliage_cypress'
  | 'foliage_palm'
  | 'water_pool'
  | 'asphalt_road'
  | 'paver_granite'
  | 'solar_monocrystalline'
  | 'gravel_roof_ballast'
  | 'emissive_warm_led'
  | 'emissive_pool_led'
  | 'emissive_fire';

export interface WallOpeningIR {
  id: string;
  kind: 'door' | 'pivot-door' | 'sliding-door' | 'window' | 'floor-to-ceiling-glazing' | 'arch';
  /** Offset distance from wall start (x1, z1) in meters along wall axis */
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
  mullions?: number;
  hasTransom?: boolean;
  hasCurtains?: boolean;
  swingDeg?: number;
  materialFrame?: MaterialId;
  materialLeaf?: MaterialId;
}

export interface WallIR {
  id: string;
  level: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  height: number;
  isExterior: boolean;
  isStructural?: boolean;
  materialExterior: MaterialId;
  materialInterior: MaterialId;
  openings: WallOpeningIR[];
  source: 'plan' | 'cad' | 'derived';
  /** Explicit flag so QC knows if a dimension was inferred rather than measured from plan */
  dimensionConfidence?: 'exact' | 'inferred';
}

export interface ColumnIR {
  id: string;
  level: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  shape: 'rect' | 'round';
  material: MaterialId;
}

export interface BeamIR {
  id: string;
  level: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  depth: number;
  soffitElevation: number;
  material: MaterialId;
}

export interface SlabIR {
  id: string;
  level: number;
  /** Ordered CCW polygon points [x, z] in meters */
  polygon: Array<[number, number]>;
  /** Optional interior void cutouts (stairwells, double-height atria) */
  holes?: Array<Array<[number, number]>>;
  elevation: number;
  thickness: number;
  materialTop: MaterialId;
  materialBottom: MaterialId;
  hasFasciaTrim?: boolean;
  hasSoffitLights?: boolean;
}

export interface BalconyIR {
  id: string;
  level: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  elevation: number;
  railingSides: Array<'north' | 'south' | 'east' | 'west'>;
  railingHeight: number;
  materialDeck: MaterialId;
  materialRailing: MaterialId;
}

export interface StaircaseIR {
  id: string;
  levelFrom: number;
  levelTo: number;
  kind: 'straight-floating' | 'dogleg-core' | 'l-shaped';
  startX: number;
  startZ: number;
  directionDeg: number;
  width: number;
  runLength: number;
  totalRise: number;
  stepCount: number;
  hasGlassRail: boolean;
  hasLedTreads: boolean;
  materialTread: MaterialId;
  materialStringer: MaterialId;
}

export interface RoofIR {
  kind: RoofStyle;
  elevation: number;
  overhang: number;
  parapetHeight: number;
  parapetThickness: number;
  ridgeHeight: number;
  pitchDeg?: number;
  hasSkylight: boolean;
  skylightBounds?: { x: number; z: number; width: number; depth: number };
  hasSolar: boolean;
  solarCount?: number;
  hasRooftopGarden?: boolean;
  materialRoof: MaterialId;
  materialSoffit: MaterialId;
  materialCoping: MaterialId;
  polygon?: Array<[number, number]>;
}

export interface RoomIR {
  id: string;
  name: string;
  shortLabel: string;
  level: number;
  type:
    | 'living'
    | 'dining'
    | 'kitchen'
    | 'primary-bedroom'
    | 'bedroom'
    | 'bathroom'
    | 'study'
    | 'lounge'
    | 'foyer'
    | 'lobby'
    | 'core';
  bounds: [number, number, number, number]; // [xMin, zMin, xMax, zMax] in meters
  areaSqm: number;
  ceilingHeight: number;
  description: string;
  materialFloor: MaterialId;
  materialWall: MaterialId;
  hasCoveCeiling?: boolean;
  hasFeatureTvWall?: boolean;
  hasWoodSlatWall?: boolean;
  dimensionSource: 'exact-plan' | 'cad-label' | 'program-derived';
}

export interface FurnitureItemIR {
  id: string;
  level: number;
  roomId?: string;
  asset:
    | 'sectional_sofa'
    | 'coffee_table'
    | 'dining_set'
    | 'kitchen_island_assembly'
    | 'apartment_kitchen'
    | 'bed_king_suite'
    | 'bed_queen_suite'
    | 'desk_executive'
    | 'bookshelf'
    | 'lounge_chair'
    | 'floor_lamp'
    | 'linear_pendant'
    | 'soaking_tub'
    | 'vanity_double'
    | 'vanity_single'
    | 'toilet'
    | 'shower_enclosure'
    | 'wardrobe'
    | 'fireplace'
    | 'tv_feature_wall'
    | 'planter_indoor'
    | 'pool_lounger'
    | 'patio_umbrella'
    | 'fire_pit_lounge'
    | 'outdoor_dining'
    | 'bollard_light'
    | 'wall_sconce'
    | 'pergola'
    | 'sedan_modern'
    | 'suv_electric'
    | 'framed_art';
  x: number;
  y: number;
  z: number;
  rotationDeg: number;
  scale?: [number, number, number];
  materialOverrides?: Record<string, MaterialId>;
}

export interface TreeInstanceIR {
  id: string;
  species: 'oak' | 'olive' | 'maple' | 'cypress' | 'palm' | 'birch';
  x: number;
  y: number;
  z: number;
  height: number;
  rotationDeg: number;
  seed: number;
}

export interface ShrubInstanceIR {
  id: string;
  species: 'boxwood' | 'ornamental_grass' | 'bougainvillea' | 'lavender' | 'fern' | 'agave';
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  hasFlowers?: boolean;
  seed: number;
}

export interface LandscapeIR {
  terrainWidth: number;
  terrainDepth: number;
  terrainRelief: number;
  hasLawnGrassScatter: boolean;
  grassDensity: 'low' | 'medium' | 'high';
  pool?: {
    x: number;
    z: number;
    width: number;
    depth: number;
    waterDepth: number;
    hasSteps: boolean;
    hasLadder: boolean;
    hasUnderwaterLed: boolean;
    hasInfinityEdge?: boolean;
  };
  driveway?: {
    x: number;
    z: number;
    width: number;
    depth: number;
    material: MaterialId;
  };
  pathways: Array<{
    points: Array<[number, number]>;
    width: number;
    material: MaterialId;
    steppingStones?: boolean;
  }>;
  planterBeds: Array<{
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
  }>;
  trees: TreeInstanceIR[];
  shrubs: ShrubInstanceIR[];
  contextBuildings: Array<{
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    style: 'villa-flat' | 'villa-gable' | 'urban-tower' | 'midrise';
    rotationDeg?: number;
  }>;
  includeStreet: boolean;
  includeDistantHills: boolean;
}

export interface CameraPresetIR {
  id:
    | 'exterior_front'
    | 'exterior_aerial'
    | 'side_elevation'
    | 'facade_closeup'
    | 'landscape_closeup'
    | 'living_room'
    | 'kitchen'
    | 'bedroom'
    | 'roof_view'
    | 'cutaway';
  label: string;
  position: [number, number, number]; // [x, y, z] in WebGL meters (converted to Blender Z-up inside bpy)
  target: [number, number, number];
  focalLengthMm: number;
  fStop: number;
  useDof: boolean;
  cutawayLevel?: number;
  hideRoof?: boolean;
}

export interface TowerSpecIR {
  floorCount: number;
  podiumHeight: number;
  typicalFloorHeight: number;
  activeFloor: number;
  wingWidth: number;
  wingDepth: number;
  coreWidth: number;
  coreDepth: number;
  flatsPerFloor: 4;
  hasTwinElevators: boolean;
  hasDoglegFireStair: boolean;
  hasRooftopGarden: boolean;
}

export interface ArchitecturalMetadataIR {
  name: string;
  tagline: string;
  projectCode: string;
  buildingKind: BuildingKind;
  style: string;
  units: 'm' | 'mm' | 'cm' | 'ft';
  originalUnitsDetected?: string;
  sourceType: 'flagship' | 'ai-prompt' | 'dxf' | 'svg' | 'json' | 'image-vision' | 'pdf-vision' | 'site-map';
  dimensionPreserved: boolean;
  warnings: string[];
  footprintWidth: number;
  footprintDepth: number;
  stories: number;
  totalAreaSqm: number;
  siteCoords?: { lat: number; lng: number; locationTitle?: string };
}

export interface ArchitecturalSceneIR {
  version: SceneIRVersion;
  metadata: ArchitecturalMetadataIR;
  theme: 'ivory-walnut' | 'warm-oak' | 'dark-obsidian';
  lighting: {
    preset: LightingPresetIR;
    sunAzimuthDeg: number;
    sunElevationDeg: number;
    exposureEv: number;
    interiorLightsEnabled: boolean;
    interiorDimmer: number;
    hdriPath?: string;
  };
  renderSettings: {
    tier: RenderTier;
    engine: 'CYCLES';
    colorManagement: 'AgX';
  };
  levels: Array<{
    number: number;
    label: string;
    elevation: number;
    floorToFloor: number;
    ceilingHeight: number;
  }>;
  slabs: SlabIR[];
  walls: WallIR[];
  columns: ColumnIR[];
  beams: BeamIR[];
  balconies: BalconyIR[];
  stairs: StaircaseIR[];
  roof: RoofIR;
  rooms: RoomIR[];
  furniture: FurnitureItemIR[];
  landscape: LandscapeIR;
  tower?: TowerSpecIR;
  cameras: CameraPresetIR[];
}
