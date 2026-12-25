import type { LightingPresetId } from './buildingData';

export type BuildingStyle =
  | 'modern-pavilion'
  | 'coastal-villa'
  | 'scandinavian-gable'
  | 'desert-courtyard'
  | 'urban-loft'
  | 'luxury-tower';

export type BuildingKind = 'villa' | 'tower';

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
  | 'foyer';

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
  openingCount?: number;
  columnCount?: number;
  detectedUnits?: string;
  dimensionPreserved?: boolean;
  warnings?: string[];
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
  siteContext?: SiteLocationContext;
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
