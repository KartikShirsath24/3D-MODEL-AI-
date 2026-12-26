import type { QualityPreference } from '../scene/quality';

export type ViewMode = 'exterior' | 'street' | 'cutaway' | 'level1' | 'level2' | 'top';

export type CameraMode = 'orbit' | 'first-person' | 'third-person' | 'free-fly';

export type SiteGroundMode = 'satellite' | 'streets' | 'studio';

export interface SitePlacement {
  lat: number;
  lng: number;
  offsetXM: number; // meters East (+) / West (-) relative to pinned (lat, lng)
  offsetZM: number; // meters South (+) / North (-) relative to pinned (lat, lng)
  rotationDeg: number; // clockwise degrees from North-facing front entry (0..360)
  scale: number; // uniform footprint scale (0.5..2.0)
  label?: string;
}

export type LightingPresetId = 'morning' | 'noon' | 'golden' | 'dusk' | 'night';

export type ViewerInteriorTheme = 'ivory-walnut' | 'warm-oak' | 'dark-obsidian';

export interface LightingPreset {
  id: LightingPresetId;
  label: string;
  timeHours: number; // 0..24
  azimuth: number; // degrees 0..360
  elevation: number; // degrees 6..84
  interiorLights: boolean;
  interiorDimmer: number; // 0..1
  exposure: number; // 0.7..1.5
}

export interface RoomDefinition {
  id: string;
  name: string;
  shortLabel: string;
  level: 0 | 1 | 2; // 0 = exterior/site
  dimensions: string;
  areaSqm: number;
  ceilingHeight: string;
  description: string;
  // Camera pose for smooth guided / click transition
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  // 3D label marker anchor (x, y, z) in world meters
  markerPos: [number, number, number];
  // View mode recommended when inspecting this room
  preferredView: ViewMode;
  // Exact 2D floorplan rectangle [xMin, zMin, xMax, zMax] in world meters
  planRect?: [number, number, number, number];
}

export interface ViewerState {
  viewMode: ViewMode;
  lightingPreset: LightingPresetId;
  sunAzimuth: number;
  sunElevation: number;
  timeHours: number;
  interiorLights: boolean;
  interiorDimmer: number;
  exposure: number;
  autoRotate: boolean;
  rotateSpeed: number;
  exploded: number; // 0..1
  showRoof: boolean;
  showGlazing: boolean;
  showFurniture: boolean;
  showLabels: boolean;
  showNeighborhood: boolean;
  siteGroundMode: SiteGroundMode;
  sitePlacement: SitePlacement | null;
  showContext3D: boolean;
  interiorTheme: ViewerInteriorTheme;
  qualityPreference: QualityPreference;
  cinemaFx: boolean;
  dofEnabled: boolean;
  cameraMode: CameraMode;
  selectedTowerFloor: number | null; // 1..towerFloors for high-rise tour jump
  activeRoomId: string | null;
  tourPlaying: boolean;
  walkMode: boolean;
}

export const LEVEL1_Y = 0.24;
export const LEVEL1_CEIL = 3.44;
export const LEVEL2_Y = 3.64;
export const LEVEL2_CEIL = 6.64;
export const ROOF_BASE_Y = 6.64;
export const ROOF_TOP_Y = 7.06;

export const LIGHTING_PRESETS: LightingPreset[] = [
  {
    id: 'morning',
    label: 'Morning',
    timeHours: 8.2,
    azimuth: 112,
    elevation: 24,
    interiorLights: false,
    interiorDimmer: 0.45,
    exposure: 1.08,
  },
  {
    id: 'noon',
    label: 'Midday',
    timeHours: 13.0,
    azimuth: 196,
    elevation: 62,
    interiorLights: false,
    interiorDimmer: 0.35,
    exposure: 1.02,
  },
  {
    id: 'golden',
    label: 'Golden',
    timeHours: 17.6,
    azimuth: 242,
    elevation: 18,
    interiorLights: true,
    interiorDimmer: 0.65,
    exposure: 1.12,
  },
  {
    id: 'dusk',
    label: 'Dusk',
    timeHours: 19.7,
    azimuth: 268,
    elevation: 8,
    interiorLights: true,
    interiorDimmer: 0.95,
    exposure: 1.18,
  },
  {
    id: 'night',
    label: 'Night',
    timeHours: 22.5,
    azimuth: 318,
    elevation: 36,
    interiorLights: true,
    interiorDimmer: 1.0,
    exposure: 1.24,
  },
];

export const ROOMS: RoomDefinition[] = [
  {
    id: 'street-arrival',
    name: 'Front Street & Arrival',
    shortLabel: 'Street',
    level: 0,
    dimensions: 'Residential block',
    areaSqm: 840,
    ceilingHeight: 'Open sky',
    description:
      'Tree-lined avenue framed by neighboring modern homes, paver driveway, parked sedan, and stone entry path.',
    cameraPos: [4.2, 2.35, -20.8],
    cameraTarget: [0.5, 2.9, -4.2],
    markerPos: [0.5, 1.8, -14.8],
    preferredView: 'street',
  },
  {
    id: 'exterior-hero',
    name: 'South Courtyard & Pool',
    shortLabel: 'Courtyard',
    level: 0,
    dimensions: '18.4 × 10.6 m',
    areaSqm: 195,
    ceilingHeight: 'Open sky',
    description:
      'Cantilevered pavilion opening onto limestone terraces, a sunken lap pool, and cedar deck loungers.',
    cameraPos: [18.5, 8.6, 22.8],
    cameraTarget: [-0.4, 2.6, 0.5],
    markerPos: [-0.5, 1.4, 9.9],
    preferredView: 'exterior',
  },
  {
    id: 'living',
    name: 'Living Room',
    shortLabel: 'Living',
    level: 1,
    dimensions: '5.7 × 4.8 m',
    areaSqm: 27.4,
    ceilingHeight: '3.2 m',
    description:
      'Corner glazing frames the pool while a monolithic plaster hearth anchors the L-shaped boucle sectional.',
    cameraPos: [-3.2, 2.05, 3.85],
    cameraTarget: [-5.1, 1.15, 0.9],
    markerPos: [-4.6, 1.8, 1.8],
    preferredView: 'level1',
    planRect: [-7.26, -0.4, -1.6, 4.36],
  },
  {
    id: 'dining',
    name: 'Dining Room',
    shortLabel: 'Dining',
    level: 1,
    dimensions: '4.7 × 4.2 m',
    areaSqm: 19.7,
    ceilingHeight: '6.4 m atrium',
    description:
      'Eight-seat solid oak table positioned beneath the double-height skylight void and linear brass pendant.',
    cameraPos: [0.6, 2.35, 6.2],
    cameraTarget: [0.8, 1.25, 1.6],
    markerPos: [0.8, 1.8, 2.2],
    preferredView: 'level1',
    planRect: [-1.46, 0.2, 3.0, 4.36],
  },
  {
    id: 'kitchen',
    name: 'Kitchen & Island',
    shortLabel: 'Kitchen',
    level: 1,
    dimensions: '4.1 × 8.7 m',
    areaSqm: 35.7,
    ceilingHeight: '3.2 m',
    description:
      'Matte walnut cabinetry paired with a waterfall Calacatta marble island and concealed under-cabinet lighting.',
    cameraPos: [3.6, 2.3, 4.4],
    cameraTarget: [5.4, 1.35, -0.9],
    markerPos: [5.3, 1.8, -0.4],
    preferredView: 'level1',
    planRect: [3.14, -4.36, 7.26, 4.36],
  },
  {
    id: 'foyer',
    name: 'Foyer & Staircase',
    shortLabel: 'Stair',
    level: 1,
    dimensions: '4.7 × 4.6 m',
    areaSqm: 21.6,
    ceilingHeight: '6.4 m skylight',
    description:
      'Floating oak treads on a matte steel stringer rise directly beneath the central roof skylight.',
    cameraPos: [0.5, 2.4, 0.5],
    cameraTarget: [0.7, 2.2, -3.3],
    markerPos: [0.7, 2.4, -2.5],
    preferredView: 'cutaway',
    planRect: [-1.46, -4.36, 3.0, 0.2],
  },
  {
    id: 'study',
    name: 'Ground Floor Study',
    shortLabel: 'Study',
    level: 1,
    dimensions: '3.7 × 3.8 m',
    areaSqm: 14.1,
    ceilingHeight: '3.2 m',
    description:
      'Quiet north-west library with executive walnut desk, full-height shelving, and acoustic plaster walls.',
    cameraPos: [-3.9, 2.05, -0.9],
    cameraTarget: [-5.8, 1.2, -3.2],
    markerPos: [-5.5, 1.8, -2.4],
    preferredView: 'level1',
    planRect: [-7.26, -4.36, -3.54, -0.54],
  },
  {
    id: 'powder',
    name: 'Powder Room',
    shortLabel: 'WC',
    level: 1,
    dimensions: '1.8 × 2.4 m',
    areaSqm: 4.3,
    ceilingHeight: '3.2 m',
    description:
      'Compact guest washroom featuring a fluted stone vanity, backlit round mirror, and brass fixtures.',
    cameraPos: [-2.4, 2.05, -0.8],
    cameraTarget: [-2.5, 1.1, -3.8],
    markerPos: [-2.5, 1.8, -3.2],
    preferredView: 'level1',
    planRect: [-3.4, -4.36, -1.6, -2.0],
  },
  {
    id: 'gallery',
    name: 'Upper Mezzanine',
    shortLabel: 'Gallery',
    level: 2,
    dimensions: '4.4 × 2.2 m',
    areaSqm: 9.7,
    ceilingHeight: '3.0 m',
    description:
      'Skybridge corridor linking both upper wings with frameless glass balustrades overlooking the atrium.',
    cameraPos: [0.6, 5.5, -0.5],
    cameraTarget: [-3.2, 4.4, 2.2],
    markerPos: [0.6, 5.2, -0.5],
    preferredView: 'level2',
    planRect: [-1.6, -1.6, 2.8, 0.6],
  },
  {
    id: 'primary-bed',
    name: 'Primary Bedroom',
    shortLabel: 'Primary',
    level: 2,
    dimensions: '6.4 × 5.2 m',
    areaSqm: 33.3,
    ceilingHeight: '3.0 m',
    description:
      'Cantilevered west suite with a low walnut platform bed, wool area rug, and wrap-around terrace glazing.',
    cameraPos: [-2.6, 5.55, 4.5],
    cameraTarget: [-5.8, 4.5, 1.8],
    markerPos: [-5.2, 5.2, 2.3],
    preferredView: 'level2',
    planRect: [-8.16, -0.2, -1.74, 4.96],
  },
  {
    id: 'ensuite',
    name: 'Ensuite Bath & Closet',
    shortLabel: 'Ensuite',
    level: 2,
    dimensions: '6.4 × 4.0 m',
    areaSqm: 25.6,
    ceilingHeight: '3.0 m',
    description:
      'Spa-like stone bath with freestanding soaking tub, double marble vanity, walk-in rain shower, and wardrobe.',
    cameraPos: [-2.5, 5.65, -0.9],
    cameraTarget: [-6.1, 4.45, -2.8],
    markerPos: [-5.3, 5.2, -2.4],
    preferredView: 'level2',
    planRect: [-8.16, -4.36, -1.74, -0.34],
  },
  {
    id: 'bedroom-2',
    name: 'Guest Bedroom',
    shortLabel: 'Guest',
    level: 2,
    dimensions: '4.3 × 4.8 m',
    areaSqm: 20.6,
    ceilingHeight: '3.0 m',
    description:
      'Bright north-east bedroom with upholstered bed, integrated study desk, and full-width wardrobe wall.',
    cameraPos: [3.6, 5.55, -0.2],
    cameraTarget: [5.7, 4.55, -2.8],
    markerPos: [5.1, 5.2, -2.1],
    preferredView: 'level2',
    planRect: [2.94, -4.36, 7.26, 0.4],
  },
  {
    id: 'lounge',
    name: 'Reading Lounge',
    shortLabel: 'Lounge',
    level: 2,
    dimensions: '4.3 × 4.4 m',
    areaSqm: 18.9,
    ceilingHeight: '3.0 m',
    description:
      'Sun-drenched south-east retreat furnished with leather lounge seating, shelving, and pool views.',
    cameraPos: [3.4, 5.55, 4.6],
    cameraTarget: [5.6, 4.45, 2.0],
    markerPos: [5.1, 5.2, 2.7],
    preferredView: 'level2',
    planRect: [2.94, 0.54, 7.26, 4.96],
  },
];

export const VIEW_PRESETS: Record<
  ViewMode,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  exterior: {
    label: 'Exterior',
    pos: [21.5, 9.2, 26.0],
    target: [-0.2, 2.6, -1.0],
  },
  street: {
    label: 'Street View',
    pos: [4.2, 2.45, -21.0],
    target: [0.5, 2.9, -4.0],
  },
  cutaway: {
    label: 'Cutaway',
    pos: [14.2, 13.8, 15.6],
    target: [-0.3, 2.6, 0.3],
  },
  level1: {
    label: 'Ground Plan',
    pos: [0.2, 18.5, 11.2],
    target: [-0.2, 0.4, 0.4],
  },
  level2: {
    label: 'Upper Plan',
    pos: [0.2, 19.8, 11.8],
    target: [-0.3, 3.8, 0.4],
  },
  top: {
    label: 'Aerial Estate',
    pos: [0.0, 42.0, 14.0],
    target: [0.0, 1.0, -8.0],
  },
};

export const TOUR_STOPS: Array<{
  roomId: string;
  viewMode: ViewMode;
  durationMs: number;
}> = [
  { roomId: 'street-arrival', viewMode: 'street', durationMs: 4200 },
  { roomId: 'exterior-hero', viewMode: 'exterior', durationMs: 4000 },
  { roomId: 'foyer', viewMode: 'cutaway', durationMs: 3600 },
  { roomId: 'living', viewMode: 'level1', durationMs: 3800 },
  { roomId: 'dining', viewMode: 'cutaway', durationMs: 3600 },
  { roomId: 'kitchen', viewMode: 'level1', durationMs: 3600 },
  { roomId: 'study', viewMode: 'level1', durationMs: 3400 },
  { roomId: 'gallery', viewMode: 'level2', durationMs: 3400 },
  { roomId: 'primary-bed', viewMode: 'level2', durationMs: 3800 },
  { roomId: 'ensuite', viewMode: 'level2', durationMs: 3600 },
  { roomId: 'lounge', viewMode: 'level2', durationMs: 3400 },
  { roomId: 'exterior-hero', viewMode: 'top', durationMs: 4000 },
];

export const DEFAULT_VIEWER_STATE: ViewerState = {
  viewMode: 'exterior',
  lightingPreset: 'golden',
  sunAzimuth: 234,
  sunElevation: 26,
  timeHours: 16.9,
  interiorLights: true,
  interiorDimmer: 0.72,
  exposure: 1.08,
  autoRotate: false,
  rotateSpeed: 0.6,
  exploded: 0,
  showRoof: true,
  showGlazing: true,
  showFurniture: true,
  showLabels: false,
  showNeighborhood: true,
  siteGroundMode: 'studio',
  sitePlacement: null,
  showContext3D: true,
  interiorTheme: 'ivory-walnut',
  qualityPreference: 'auto',
  cinemaFx: true,
  dofEnabled: false,
  cameraMode: 'orbit',
  selectedTowerFloor: null,
  activeRoomId: null,
  tourPlaying: false,
  walkMode: false,
};
