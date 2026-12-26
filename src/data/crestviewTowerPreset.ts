import type { ArchitecturalBlueprint } from './blueprintTypes';

/**
 * Default flagship 10-story crisp white minimalist residential tower with
 * dark anodized aluminum frames, a Ground Floor (Lobby, Residents' Gym,
 * Community Lounge), and 2 mirrored zero-overlap 3 BHK apartments per floor
 * around a central corridor, twin elevator core, and dogleg fire staircase.
 */
export const CRESTVIEW_TOWER_PRESET: ArchitecturalBlueprint = {
  id: 'crestview-10f-dual-3bhk',
  name: 'Crestview 10F',
  tagline:
    '10-story minimalist white residential tower with dark aluminum frames, ground-floor lobby, gym, and community lounge, and 2 mirrored zero-overlap 3 BHK apartments on every floor.',
  style: 'luxury-tower',
  buildingKind: 'dual-3bhk-tower',
  towerFloors: 10,
  interiorTheme: 'ivory-walnut',
  stories: 2,
  footprintWidth: 26.8,
  footprintDepth: 15.8,
  wallHeight: 3.15,
  roofType: 'flat',
  palette: {
    exteriorWall: '#f4f3ef',
    accentCladding: 'concrete',
    roofColor: '#efeee9',
    flooring: 'marble',
    lightingPreset: 'morning',
  },
  features: {
    hasPool: false,
    hasSolar: false,
    hasSkylight: false,
    hasBalcony: true,
    hasSkylineView: true,
    treeCount: 10,
  },
  rooms: [
    {
      id: 'flat-a-living',
      name: 'Flat A · Living & Dining (3 BHK West)',
      shortLabel: 'Flat A',
      level: 1,
      type: 'living',
      description:
        'West-wing 3 BHK residence with open living and dining hall, cantilevered outer balcony, kitchen with wash utility, and 3 sunlit bedrooms.',
    },
    {
      id: 'flat-b-living',
      name: 'Flat B · Living & Dining (3 BHK East)',
      shortLabel: 'Flat B',
      level: 1,
      type: 'living',
      description:
        'Mirrored east-wing 3 BHK residence matching the exact zero-overlap room schedule across the central lift and stair core.',
    },
    {
      id: 'ground-gym',
      name: 'Ground · Residents Fitness Gym',
      shortLabel: 'Gym',
      level: 1,
      type: 'study',
      description:
        'Street-level wellness studio fitted with treadmills, weight benches, dumbbell rack, cable rig, mirror wall, and stretch mats.',
    },
    {
      id: 'ground-lounge',
      name: 'Ground · Community Lounge',
      shortLabel: 'Lounge',
      level: 1,
      type: 'lounge',
      description:
        'Warm social lounge with twin sofa clusters, library shelving, coffee pantry counter, and communal table.',
    },
  ],
};
