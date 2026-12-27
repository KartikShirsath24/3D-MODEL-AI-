import type { LightingPresetId } from './buildingData';

export type BuildingStyle =
  | 'modern-pavilion'
  | 'coastal-villa'
  | 'scandinavian-gable'
  | 'desert-courtyard'
  | 'urban-loft'
  | 'luxury-tower';

export type BuildingKind = 'villa' | 'tower' | 'dual-3bhk-tower';

export type InteriorThemeId = 'ivory-walnut' | 'warm-oak' | 'dark-obsidian';

export type RoofType = 'flat' | 'gable' | 'shed';

export type AccentCladding = 'cedar' | 'concrete' | 'plasterDark' | 'walnut';

export type FlooringType = 'oak' | 'travertine' | 'concrete' | 'marble';

export type RoomFunctionType =
  | 'living'
  | 'dining'
  | 'kitchen'
  | 'primary-bedroom'
  | 'bedroom'
  | 'bathroom'
  | 'study'
  | 'lounge'
  | 'foyer'
  | 'verandah'
  | 'balcony'
  | 'utility'
  | 'parking';

export type DimensionConfidence = 'high' | 'medium' | 'low';

export type CalibrationStatus = 'estimated' | 'calibrated';

export interface ReconstructedRoomItem {
  id: string;
  name: string;
  shortLabel: string;
  level: 1 | 2;
  type: RoomFunctionType;
  /** Normalized bounding rect [x1, z1, x2, z2] in [0..1] across its floor drawing */
  normRect: [number, number, number, number];
  confidence: DimensionConfidence;
  uncertaintyNote?: string;
}

export interface ReconstructedFloorSummary {
  level: 1 | 2;
  rooms: ReconstructedRoomItem[];
  doorCount: number;
  doorSwingNotes: string[];
  windowCount: number;
  stairNormRect?: [number, number, number, number] | null;
  balconyCount: number;
  verandahCount: number;
  utilityCount: number;
  parkingCount: number;
  externalWallNote: string;
  uncertainElements: string[];
  missingInfo: string[];
  notes?: string;
}

export interface ScaleCalibrationRecord {
  referenceId: string; // 'footprint-width' | 'footprint-depth' | room.id
  referenceLabel: string;
  targetAxis: 'width' | 'depth';
  measuredValue: number;
  unit: 'm' | 'ft';
  computedScaleFactor: number;
  calibratedAt: string;
}

export interface DualFloorReconstructionDraft {
  id: string;
  name: string;
  sourceFileName: string;
  splitMode: 'dual' | 'single';
  splitRatio: number; // 0.35..0.65 vertical split line for Left=Ground / Right=First
  leftCropDataUrl?: string;
  rightCropDataUrl?: string;
  groundFloor: ReconstructedFloorSummary;
  firstFloor: ReconstructedFloorSummary;
  footprintWidthM: number;
  footprintDepthM: number;
  exteriorWallMm: number; // default 230
  interiorWallMm: number; // default 115
  floorHeightM: number; // default 3.0
  calibrationStatus: CalibrationStatus;
  calibration?: ScaleCalibrationRecord;
  stairAlignmentDeltaM: number | null;
  stairAligned: boolean | null;
  missingFirstFloorWarning?: string;
  analyzedAt: string;
}

export interface Stage6ValidationReport {
  groundRoomsCount: number;
  firstRoomsCount: number;
  totalRoomsCount: number;
  calibrationStatus: CalibrationStatus;
  calibrationSummary: string;
  uncertainElements: string[];
  missingInfo: string[];
  wallConnectivityStatus: 'passed' | 'warning';
  wallConnectivityDetail: string;
  stairAlignmentStatus: 'aligned' | 'offset' | 'unconfirmed' | 'single-floor';
  stairAlignmentDetail: string;
  stairAlignmentDeltaM: number | null;
  floorOverlapStatus: 'passed' | 'warning';
  floorOverlapDetail: string;
  furnitureCollisionCount: number;
  furnitureCollisionDetail: string;
  sourceHonestyNote: string;
  verifiedAt: string;
}

export interface CadWallSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness?: number;
  level?: 1 | 2;
}

export interface BlueprintRoomSpec {
  id: string;
  name: string;
  shortLabel: string;
  level: 1 | 2;
  type: RoomFunctionType;
  description: string;
  cadRect?: [number, number, number, number]; // optional [x1, z1, x2, z2] in meters
}

export interface CadImportStats {
  format: 'DXF' | 'SVG' | 'JSON' | 'IMAGE' | 'PDF';
  fileName: string;
  wallCount: number;
  roomCount: number;
  detectedUnits?: string;
}

export interface SitePlaceCitation {
  name?: string;
  url: string;
}

export interface SiteLocationContext {
  lat: number;
  lng: number;
  locationTitle: string;
  briefText: string;
  architectRationale: string;
  places: SitePlaceCitation[];
}

export interface PlanRoomDimension {
  name: string;
  level: 1 | 2;
  type: RoomFunctionType;
  widthM?: number;
  depthM?: number;
  areaSqm?: number;
}

export interface PlanElementCounts {
  doors: number;
  windows: number;
  columns: number;
  beams: number;
  staircases: number;
  balconies: number;
}

export interface PlanAnalysis {
  scaleStatus: 'explicit' | 'inferred' | 'missing';
  detectedUnits: string;
  wallThicknessExteriorM: number;
  wallThicknessInteriorM: number;
  elements: PlanElementCounts;
  roomDimensions: PlanRoomDimension[];
  clarificationsNeeded: string[];
  notes?: string;
}

export interface QualityControlDefect {
  id: string;
  severity: 'critical' | 'warning' | 'suggestion';
  category:
    | 'dimensions'
    | 'architecture'
    | 'geometry'
    | 'materials'
    | 'vegetation'
    | 'lighting';
  finding: string;
  blenderFixDirective: string;
  autoFixAction?: string;
}

export interface QualityControlReport {
  overallScore: number;
  approvalStatus:
    | 'needs_correction'
    | 'requires_human_review'
    | 'approved_preview';
  summary: string;
  bimAccuracyNote: string;
  categoryScores: {
    planAlignment: number;
    proportions: number;
    geometryIntegrity: number;
    materialsTextures: number;
    natureEnvironment: number;
    lightingComposition: number;
  };
  defects: QualityControlDefect[];
  generatedAt: string;
}

export interface ArchitectAuditCheck {
  rule: string;
  status: 'passed' | 'fixed' | 'warning';
  detail: string;
}

export interface ArchitectAuditSummary {
  score: number;
  checksPassed: number;
  totalChecks: number;
  autoFixes: string[];
  warnings: string[];
  checks: ArchitectAuditCheck[];
  stairZone?: {
    axis: 'x' | 'z';
    startX: number;
    startZ: number;
    runLength: number;
    width: number;
    cutX1: number;
    cutZ1: number;
    cutX2: number;
    cutZ2: number;
  };
  verifiedAt: string;
}

export type OpeningKind =
  | 'door'
  | 'sliding-door'
  | 'window'
  | 'clerestory'
  | 'frosted-window'
  | 'entry-door';

export interface CanonicalOpening {
  id: string;
  type: OpeningKind;
  offsetM: number; // distance from wall (x1,z1) start along segment length
  widthM: number;
  sillM: number;
  headM: number;
  hingeSide?: 'start' | 'end';
  swingDir?: 1 | -1;
  label?: string;
}

export interface CanonicalWallSegment {
  id: string;
  level: 1 | 2;
  role: 'exterior' | 'interior' | 'cad';
  axis: 'x' | 'z' | 'angled';
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  materialRole: 'extWall' | 'accent' | 'plaster';
  openings: CanonicalOpening[];
}

export interface CanonicalRoomZone {
  id: string;
  name: string;
  shortLabel: string;
  level: 1 | 2;
  type: RoomFunctionType;
  role: 'public' | 'private' | 'wet' | 'circulation';
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  description: string;
  areaSqm: number;
  featureWallEdge?: 'north' | 'south' | 'east' | 'west';
  daylightEdge?: 'north' | 'south' | 'east' | 'west';
}

export interface CanonicalColumn {
  id: string;
  level: 1 | 2;
  x: number;
  z: number;
  sizeM: number;
}

export interface CanonicalStairCore {
  axis: 'x' | 'z';
  startX: number;
  startZ: number;
  runLength: number;
  width: number;
  risers: number;
  riserHeight: number;
  treadDepth: number;
  cutX1: number;
  cutZ1: number;
  cutX2: number;
  cutZ2: number;
  railEdges: Array<'north' | 'south' | 'east' | 'west'>;
  openEdge: 'north' | 'south' | 'east' | 'west';
  entryClearanceM: number;
  landingClearanceM: number;
}

export interface CanonicalBuildingSpec {
  version: 1;
  footprintWidth: number;
  footprintDepth: number;
  wallHeight: number;
  stories: 1 | 2;
  l1Y: number;
  l2Y: number;
  roofBaseY: number;
  rooms: CanonicalRoomZone[];
  walls: CanonicalWallSegment[];
  columns: CanonicalColumn[];
  stair?: CanonicalStairCore;
  ceilingPolicy: {
    interiorMaterial: 'plaster';
    exteriorSoffitMaterial: 'cedar';
    slabGapM: number;
  };
  solverNotes: string[];
}

export type BrainBuildStage = 1 | 2 | 3 | 4 | 5 | 6;

export type BrainStageStatus =
  | 'pending'
  | 'building'
  | 'review'
  | 'passed'
  | 'fixed'
  | 'error';

export interface BrainStageInfo {
  stage: BrainBuildStage;
  title: string;
  subtitle: string;
  status: BrainStageStatus;
  summary?: string;
  detailLines?: string[];
}

export interface SceneVerificationIssue {
  id: string;
  stage: BrainBuildStage;
  severity: 'error' | 'warning' | 'fixed';
  category:
    | 'door'
    | 'window'
    | 'stair'
    | 'furniture'
    | 'ceiling'
    | 'grounding'
    | 'wall';
  title: string;
  detail: string;
  focusPos?: [number, number, number];
  focusTarget?: [number, number, number];
  level?: 1 | 2;
}

export interface SceneVerificationReport {
  passed: boolean;
  checksRun: number;
  autoFixedCount: number;
  issues: SceneVerificationIssue[];
  verifiedAt: string;
}

export interface ArchitecturalBlueprint {
  id: string;
  name: string;
  tagline: string;
  style: BuildingStyle;
  buildingKind?: BuildingKind;
  towerFloors?: number; // 4..16 for residential towers
  interiorTheme?: InteriorThemeId;
  stories: 1 | 2;
  footprintWidth: number; // 11..18 m
  footprintDepth: number; // 7.5..12 m
  wallHeight: number; // 2.9..3.6 m
  exteriorWallThicknessM?: number;
  interiorWallThicknessM?: number;
  roofType: RoofType;
  palette: {
    exteriorWall: string; // hex
    accentCladding: AccentCladding;
    roofColor: string; // hex
    flooring: FlooringType;
    lightingPreset: LightingPresetId;
  };
  features: {
    hasPool: boolean;
    hasSolar: boolean;
    hasSkylight: boolean;
    hasBalcony: boolean;
    hasSkylineView?: boolean;
    treeCount: number; // 4..12
  };
  rooms: BlueprintRoomSpec[];
  cadWalls?: CadWallSegment[];
  cadStats?: CadImportStats;
  planAnalysis?: PlanAnalysis;
  siteContext?: SiteLocationContext;
  architectAudit?: ArchitectAuditSummary;
  canonicalSpec?: CanonicalBuildingSpec;
  verificationReport?: SceneVerificationReport;
  dualFloorDraft?: DualFloorReconstructionDraft;
  stage6Report?: Stage6ValidationReport;
}

export const INTERIOR_THEMES: Array<{
  id: InteriorThemeId;
  label: string;
  floorColor: string;
  wallColor: string;
  swatch: string;
}> = [
  {
    id: 'ivory-walnut',
    label: 'Ivory & Walnut',
    floorColor: '#f1eee8',
    wallColor: '#f8f6f2',
    swatch: '#e8e2d7',
  },
  {
    id: 'warm-oak',
    label: 'Warm Oak',
    floorColor: '#d7b892',
    wallColor: '#f4efe6',
    swatch: '#c8a378',
  },
  {
    id: 'dark-obsidian',
    label: 'Dark Obsidian',
    floorColor: '#3a3b3e',
    wallColor: '#c9c4bc',
    swatch: '#2c2d31',
  },
];

export const PROMPT_INSPIRATIONS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Skyline Tower',
    prompt:
      '14-story luxury modern residential high-rise apartment tower with crisp white structural window grid fins, dark charcoal recessed spandrel bands, stacked glass balconies, landscaped podium with palms, backlit marble TV living suite, fluted walnut slats, glossy ivory marble floors, open modern kitchen, and city skyline views.',
  },
  {
    label: 'Desert Courtyard',
    prompt:
      'Single-story desert modern courtyard home in warm sand stucco and raw concrete, flat overhanging roof with skylight, backlit marble living room wall, open kitchen, dining, 2 bedrooms, study, and lap pool at golden hour.',
  },
  {
    label: 'Nordic Gable',
    prompt:
      'Two-story Scandinavian white gabled farmhouse with warm oak floors, dark charcoal standing-seam roof, cozy living room, large dining & kitchen, 3 bedrooms, spa bathroom, and solar panels in crisp morning light.',
  },
  {
    label: 'Coastal Glass Villa',
    prompt:
      'Breezy two-story coastal contemporary villa with cedar cladding, shed roof, glossy marble floors, huge pool terrace, panoramic lounge, primary suite with soaking tub, guest bedroom, and dusk lighting.',
  },
];

export interface AgentToolTrace {
  id: string;
  name: string;
  label: string;
  status: 'done' | 'error';
  summary: string;
}

export type AgentUiAction =
  | {
      type: 'apply_blueprint';
      blueprint: ArchitecturalBlueprint;
      saveNew: boolean;
      startBuildRail?: boolean;
    }
  | {
      type: 'set_view_mode';
      viewMode: 'exterior' | 'street' | 'cutaway' | 'level1' | 'level2' | 'top';
    }
  | {
      type: 'set_lighting_preset';
      preset: LightingPresetId;
    }
  | {
      type: 'set_interior_theme';
      theme: InteriorThemeId;
    }
  | {
      type: 'set_build_stage';
      stage: BrainBuildStage | null;
    }
  | {
      type: 'focus_room';
      roomQuery: string;
    }
  | {
      type: 'open_studio_tab';
      tab: 'blender' | 'qc' | 'higgsfield';
    };

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageDataUrl?: string;
  thinking?: string;
  tools?: AgentToolTrace[];
  actions?: AgentUiAction[];
  createdAt: string;
  error?: boolean;
}

export interface AgentConversation {
  id: string;
  title: string;
  messages: AgentMessage[];
  updatedAt: string;
}

