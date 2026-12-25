/**
 * Canonical Shared Scene Manifest (Single Source of Truth)
 * Shared between the real-time WebGL viewport (src/scene/*) and the offline
 * Blender 4.x Cycles Studio Engine (server/blenderEngine.ts) so building
 * proportions, landscaping placements, species, facade detailing, and all
 * 10 acceptance-test camera viewpoints stay synchronized across both engines.
 */

export type TreeSpecies = 'oak' | 'olive' | 'maple' | 'cypress' | 'palm';

export interface SceneTreePlacement {
  id: string;
  species: TreeSpecies;
  x: number;
  z: number;
  height: number;
  seed: number;
  y?: number;
}

export interface ScenePlanterPlacement {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  seed: number;
  hasFlowers: boolean;
}

export interface SceneDownspoutPlacement {
  id: string;
  x: number;
  z: number;
  yBottom: number;
  yTop: number;
  facing: 'px' | 'nx' | 'pz' | 'nz';
}

export interface AcceptanceCameraSpec {
  id:
    | 'exterior-front'
    | 'exterior-aerial'
    | 'side-elevation'
    | 'facade-closeup'
    | 'landscape-closeup'
    | 'interior-living'
    | 'interior-kitchen'
    | 'interior-bedroom'
    | 'roof-detail'
    | 'full-cutaway'
    | 'hero-final';
  label: string;
  pos: [number, number, number]; // Three.js Y-up meters
  target: [number, number, number];
  fov: number;
  viewMode: 'exterior' | 'cutaway' | 'interior';
}

export interface CanonicalSceneManifest {
  version: '2.0';
  projectName: string;
  trees: SceneTreePlacement[];
  flowerBeds: ScenePlanterPlacement[];
  downspouts: SceneDownspoutPlacement[];
  acceptanceCameras: AcceptanceCameraSpec[];
}

/** Canonical landscaping & facade detailing manifest for the flagship Courtyard Pavilion */
export const COURTYARD_PAVILION_MANIFEST: CanonicalSceneManifest = {
  version: '2.0',
  projectName: 'Courtyard Pavilion',
  trees: [
    { id: 'hero-oak-sw', species: 'oak', x: -11.8, z: 7.6, height: 6.8, seed: 101 },
    { id: 'hero-maple-nw', species: 'maple', x: -11.4, z: -7.8, height: 5.9, seed: 202 },
    { id: 'hero-olive-ne', species: 'olive', x: 11.6, z: -7.2, height: 5.6, seed: 303 },
    { id: 'hero-oak-se', species: 'oak', x: 12.2, z: 9.2, height: 6.0, seed: 404 },
    { id: 'hero-olive-e', species: 'olive', x: 7.8, z: -11.0, height: 4.8, seed: 505 },
    { id: 'hero-maple-w', species: 'maple', x: -5.8, z: -11.2, height: 5.2, seed: 606 },
    { id: 'accent-cypress-1', species: 'cypress', x: -10.5, z: -4.2, height: 6.4, seed: 707 },
    { id: 'accent-cypress-2', species: 'cypress', x: 10.6, z: -4.2, height: 6.2, seed: 808 },
  ],
  flowerBeds: [
    { id: 'bed-east-terrace', x: 10.5, z: 1.2, width: 1.35, depth: 7.8, seed: 1, hasFlowers: true },
    { id: 'bed-west-court', x: -11.6, z: -1.8, width: 1.35, depth: 6.2, seed: 2, hasFlowers: true },
    { id: 'bed-entry-east', x: 6.6, z: -6.2, width: 4.2, depth: 1.25, seed: 3, hasFlowers: true },
    { id: 'bed-entry-west', x: -6.4, z: -6.2, width: 3.8, depth: 1.25, seed: 4, hasFlowers: true },
  ],
  downspouts: [
    { id: 'ds-sw', x: -7.45, z: 4.55, yBottom: 0.08, yTop: 6.64, facing: 'nx' },
    { id: 'ds-nw', x: -7.45, z: -4.52, yBottom: 0.08, yTop: 6.64, facing: 'nx' },
    { id: 'ds-ne', x: 7.45, z: -4.52, yBottom: 0.08, yTop: 6.64, facing: 'px' },
    { id: 'ds-se', x: 7.45, z: 4.55, yBottom: 0.08, yTop: 6.64, facing: 'px' },
  ],
  acceptanceCameras: [
    {
      id: 'exterior-front',
      label: 'Exterior Front',
      pos: [12.5, 4.2, 20.5],
      target: [-0.4, 2.8, 1.5],
      fov: 42,
      viewMode: 'exterior',
    },
    {
      id: 'exterior-aerial',
      label: 'Exterior Aerial',
      pos: [22.0, 17.5, 22.0],
      target: [-0.4, 2.2, 1.2],
      fov: 40,
      viewMode: 'exterior',
    },
    {
      id: 'side-elevation',
      label: 'Side Elevation',
      pos: [-21.0, 4.0, 1.5],
      target: [-2.0, 3.0, 1.5],
      fov: 38,
      viewMode: 'exterior',
    },
    {
      id: 'facade-closeup',
      label: 'Facade Close-Up',
      pos: [-6.8, 3.1, 10.6],
      target: [-4.2, 3.1, 4.6],
      fov: 38,
      viewMode: 'exterior',
    },
    {
      id: 'landscape-closeup',
      label: 'Landscape Close-Up',
      pos: [-11.8, 2.4, 14.5],
      target: [-8.2, 2.1, 6.2],
      fov: 42,
      viewMode: 'exterior',
    },
    {
      id: 'interior-living',
      label: 'Living Room',
      pos: [-1.4, 1.78, 3.45],
      target: [-5.1, 1.45, 0.8],
      fov: 54,
      viewMode: 'interior',
    },
    {
      id: 'interior-kitchen',
      label: 'Kitchen',
      pos: [2.2, 1.82, 3.15],
      target: [5.5, 1.35, -0.4],
      fov: 52,
      viewMode: 'interior',
    },
    {
      id: 'interior-bedroom',
      label: 'Primary Bedroom',
      pos: [-2.2, 5.15, 3.85],
      target: [-5.3, 4.7, 0.8],
      fov: 52,
      viewMode: 'interior',
    },
    {
      id: 'roof-detail',
      label: 'Roof Detail',
      pos: [-11.5, 9.6, 8.2],
      target: [-3.8, 7.1, 0.6],
      fov: 38,
      viewMode: 'exterior',
    },
    {
      id: 'full-cutaway',
      label: 'Full Building Cutaway',
      pos: [15.0, 12.8, 16.0],
      target: [0.0, 2.0, 0.4],
      fov: 42,
      viewMode: 'cutaway',
    },
    {
      id: 'hero-final',
      label: 'Hero Architectural',
      pos: [16.5, 5.8, 18.8],
      target: [-0.4, 3.1, 1.4],
      fov: 38,
      viewMode: 'exterior',
    },
  ],
};
