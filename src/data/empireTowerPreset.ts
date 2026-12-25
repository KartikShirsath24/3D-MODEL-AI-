import type { ArchitecturalBlueprint } from './blueprintTypes';

/**
 * High-precision 14-story luxury H-shaped residential tower preset featuring
 * crisp white structural fins, recessed bronze-framed glazing bays, stacked glass
 * balconies, palm-lined timber podium, landscaped sky garden, and 4 furnished flats
 * per floor around a twin-elevator & dogleg-stair central core.
 */
export const EMPIRE_TOWER_PRESET: ArchitecturalBlueprint = {
  id: 'atelier-empire-14f',
  name: 'Atelier Empire',
  tagline:
    '14-story luxury H-plan residential tower with crisp white structural fins, cantilevered glass balconies, palm-lined timber podium, and backlit marble suites.',
  style: 'luxury-tower',
  buildingKind: 'tower',
  towerFloors: 14,
  interiorTheme: 'ivory-walnut',
  stories: 2,
  footprintWidth: 28,
  footprintDepth: 17.2,
  wallHeight: 3.2,
  roofType: 'flat',
  palette: {
    exteriorWall: '#f0eee9',
    accentCladding: 'walnut',
    roofColor: '#e6e3dc',
    flooring: 'marble',
    lightingPreset: 'morning',
  },
  features: {
    hasPool: true,
    hasSolar: false,
    hasSkylight: false,
    hasBalcony: true,
    hasSkylineView: true,
    treeCount: 10,
  },
  rooms: [
    {
      id: 'flat-a-living',
      name: 'Flat A · Living Suite',
      shortLabel: 'Living',
      level: 1,
      type: 'living',
      description:
        'Panoramic corner suite with backlit Calacatta marble TV wall, fluted walnut slats, floating two-tone console, and sheer skyline drapes.',
    },
    {
      id: 'flat-a-kitchen',
      name: 'Flat A · Modern Kitchen',
      shortLabel: 'Kitchen',
      level: 1,
      type: 'kitchen',
      description:
        'Compact open kitchen with stainless French-door refrigerator, matte ivory base cabinets, warm oak uppers, and under-cabinet LED glow.',
    },
    {
      id: 'flat-a-bedroom',
      name: 'Flat A · Primary Bedroom',
      shortLabel: 'Bedroom',
      level: 2,
      type: 'primary-bedroom',
      description:
        'Sunlit corner bedroom suite with built-in walnut wardrobe, woven rug, and private balcony views.',
    },
    {
      id: 'flat-a-bath',
      name: 'Flat A · En-Suite Spa',
      shortLabel: 'Bath',
      level: 2,
      type: 'bathroom',
      description:
        'Tiled en-suite bathroom featuring freestanding oval soaking tub, glass walk-in rain shower, and floating walnut vanity.',
    },
  ],
};
