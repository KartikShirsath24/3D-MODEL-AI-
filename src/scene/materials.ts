import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

export interface ArchitecturalMaterials {
  plaster: THREE.MeshStandardMaterial;
  plasterDark: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  basaltPlinth: THREE.MeshStandardMaterial;
  roofMembrane: THREE.MeshStandardMaterial;
  travertine: THREE.MeshStandardMaterial;
  cedar: THREE.MeshStandardMaterial;
  oakFloor: THREE.MeshStandardMaterial;
  oakFurniture: THREE.MeshStandardMaterial;
  walnut: THREE.MeshStandardMaterial;
  marble: THREE.MeshPhysicalMaterial;
  bathTile: THREE.MeshStandardMaterial;
  bronzeMetal: THREE.MeshStandardMaterial;
  drainMetal: THREE.MeshStandardMaterial;
  matteBlackSteel: THREE.MeshStandardMaterial;
  brushedBrass: THREE.MeshPhysicalMaterial;
  chrome: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  glassRailing: THREE.MeshPhysicalMaterial;
  boucle: THREE.MeshPhysicalMaterial;
  sofaPillowAccent: THREE.MeshPhysicalMaterial;
  sofaPillowSage: THREE.MeshPhysicalMaterial;
  leatherCognac: THREE.MeshPhysicalMaterial;
  linenWhite: THREE.MeshPhysicalMaterial;
  linenOat: THREE.MeshPhysicalMaterial;
  linenCharcoal: THREE.MeshPhysicalMaterial;
  rugLiving: THREE.MeshStandardMaterial;
  rugBed: THREE.MeshStandardMaterial;
  ceramicCream: THREE.MeshPhysicalMaterial;
  ceramicDark: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  lawnOuter: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  leafBroadMat: THREE.MeshStandardMaterial;
  leafOliveMat: THREE.MeshStandardMaterial;
  leafCypressMat: THREE.MeshStandardMaterial;
  flowerCoralMat: THREE.MeshStandardMaterial;
  flowerIvoryMat: THREE.MeshStandardMaterial;
  trunk: THREE.MeshStandardMaterial;
  poolTile: THREE.MeshPhysicalMaterial;
  poolWater: THREE.MeshPhysicalMaterial;
  solarPanel: THREE.MeshPhysicalMaterial;
  tvScreen: THREE.MeshStandardMaterial;
  mirror: THREE.MeshStandardMaterial;
  emissiveWarm: THREE.MeshStandardMaterial;
  emissiveFire: THREE.MeshStandardMaterial;
  emissivePool: THREE.MeshStandardMaterial;
  art1: THREE.MeshStandardMaterial;
  art2: THREE.MeshStandardMaterial;
  art3: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  applyQualityFinish: (usePhysicalFinish: boolean, aoStrength?: number) => void;
  swapTextures: (tex: ProceduralTextureSet) => void;
  disposeAll: () => void;
}

export function createArchitecturalMaterials(
  tex: ProceduralTextureSet,
  isSoftwareGl: boolean
): ArchitecturalMaterials {
  const list: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    list.push(m);
    return m;
  };

  // Warm Venetian lime plaster with soft trowel normal & matte bounce
  const plaster = reg(
    new THREE.MeshStandardMaterial({
      map: tex.plasterColor,
      normalMap: tex.plasterNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: tex.plasterRough,
      color: 0xf7f3ec,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.52,
    })
  );

  const plasterDark = reg(
    new THREE.MeshStandardMaterial({
      map: tex.plasterColor,
      normalMap: tex.plasterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: tex.plasterRough,
      color: 0xcbc6bd,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.48,
    })
  );

  // Board-formed architectural concrete w/ crisp form seams & tie-rod relief
  const concrete = reg(
    new THREE.MeshStandardMaterial({
      map: tex.concreteColor,
      normalMap: tex.concreteNormal,
      normalScale: new THREE.Vector2(1.18, 1.18),
      roughnessMap: tex.concreteRough,
      color: 0xd8d5ce,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.58,
    })
  );

  // Dark honed basalt stone water-table plinth separating walls from lawn/terrace
  const basaltPlinth = reg(
    new THREE.MeshStandardMaterial({
      map: tex.basaltColor,
      normalMap: tex.basaltNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.basaltRough,
      color: 0xc2c5ca,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.62,
    })
  );

  // Ballasted river-gravel roof membrane
  const roofMembrane = reg(
    new THREE.MeshStandardMaterial({
      map: tex.gravelColor,
      normalMap: tex.gravelNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0x9fa1a4,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.4,
    })
  );

  // Honed warm Roman travertine terrace pavers
  const travertine = reg(
    new THREE.MeshStandardMaterial({
      map: tex.travertineColor,
      normalMap: tex.travertineNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: tex.travertineRough,
      color: 0xf4efe6,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.65,
    })
  );

  // Vertical oiled Western Red Cedar slat facade cladding
  const cedar = reg(
    new THREE.MeshStandardMaterial({
      map: tex.cedarColor,
      normalMap: tex.cedarNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: tex.cedarRough,
      color: 0xf2e2d2,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.55,
    })
  );

  // Wide-plank European oak flooring (satin matte oiled finish w/ gentle sheen)
  const oakFloor = reg(
    new THREE.MeshPhysicalMaterial({
      map: tex.oakColor,
      normalMap: tex.oakNormal,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: tex.oakRough,
      color: 0xf6ece0,
      roughness: 1.0,
      metalness: 0.02,
      clearcoat: 0.16,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.85,
    })
  );

  const oakFurniture = reg(
    new THREE.MeshStandardMaterial({
      map: tex.oakColor,
      normalMap: tex.oakNormal,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: tex.oakRough,
      color: 0xe6caa8,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.72,
    })
  );

  // Rich straight-grain American walnut cabinetry
  const walnut = reg(
    new THREE.MeshPhysicalMaterial({
      map: tex.walnutColor,
      normalMap: tex.walnutNormal,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: tex.walnutRough,
      color: 0xe0cdc2,
      roughness: 1.0,
      metalness: 0.03,
      clearcoat: 0.28,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.82,
    })
  );

  // Polished Calacatta Gold Marble with crisp luxury showroom clearcoat reflections
  const marble = reg(
    new THREE.MeshPhysicalMaterial({
      map: tex.marbleColor,
      roughnessMap: tex.marbleRough,
      aoMap: tex.surfaceAo,
      aoMapIntensity: 0.48,
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.06,
      reflectivity: 1.0,
      envMapIntensity: 1.48,
    })
  );

  // Large-format honed limestone bathroom tile
  const bathTile = reg(
    new THREE.MeshStandardMaterial({
      map: tex.tileColor,
      normalMap: tex.tileNormal,
      normalScale: new THREE.Vector2(0.76, 0.76),
      roughnessMap: tex.tileRough,
      aoMap: tex.surfaceAo,
      aoMapIntensity: 0.42,
      color: 0xf4f2ed,
      roughness: 0.96,
      metalness: 0.03,
      envMapIntensity: 0.88,
    })
  );

  // Brushed warm anodized bronze aluminum mullions, door frames & fascia
  const bronzeMetal = reg(
    new THREE.MeshStandardMaterial({
      color: 0x4e453b,
      normalMap: tex.metalBrushNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: tex.metalBrushRough,
      roughness: 0.78,
      metalness: 0.86,
      envMapIntensity: 1.25,
    })
  );

  // Weathered dark architectural zinc/bronze for rainwater downspouts, hoppers & scuppers
  const drainMetal = reg(
    new THREE.MeshStandardMaterial({
      color: 0x35373a,
      normalMap: tex.metalBrushNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: tex.metalBrushRough,
      roughness: 0.88,
      metalness: 0.82,
      envMapIntensity: 1.05,
    })
  );

  const matteBlackSteel = reg(
    new THREE.MeshStandardMaterial({
      color: 0x1d1f22,
      normalMap: tex.metalBrushNormal,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.4,
      metalness: 0.84,
      envMapIntensity: 1.0,
    })
  );

  const brushedBrass = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xd8ad63,
      normalMap: tex.metalBrushNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: tex.metalBrushRough,
      roughness: 0.85,
      metalness: 0.96,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
      anisotropy: 0.65,
      envMapIntensity: 1.35,
    })
  );

  const chrome = reg(
    new THREE.MeshStandardMaterial({
      color: 0xe2e6eb,
      roughness: 0.12,
      metalness: 0.98,
      envMapIntensity: 1.35,
    })
  );

  // Architectural low-iron glazing reflecting actual procedural sky & clouds
  const glass = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xcbe0e6,
      roughness: 0.025,
      metalness: 0.08,
      ior: 1.52,
      transparent: true,
      opacity: isSoftwareGl ? 0.25 : 0.29,
      depthWrite: false,
      side: THREE.DoubleSide,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.15,
    })
  );

  const glassRailing = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xd4e9f0,
      roughness: 0.04,
      metalness: 0.06,
      ior: 1.52,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.75,
    })
  );

  // Soft tactile boucle upholstery with real fabric sheen
  const boucle = reg(
    new THREE.MeshPhysicalMaterial({
      map: tex.boucleColor,
      normalMap: tex.boucleNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0xf4eee4,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 0.65,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xfffaf0),
      envMapIntensity: 0.45,
    })
  );

  const sofaPillowAccent = reg(
    new THREE.MeshPhysicalMaterial({
      normalMap: tex.linenNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0xa65f44,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.5,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color(0xdca891),
    })
  );

  const sofaPillowSage = reg(
    new THREE.MeshPhysicalMaterial({
      normalMap: tex.linenNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0x677965,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0xa9baa5),
    })
  );

  // Full-grain cognac aniline leather with pebble normal & oil sheen
  const leatherCognac = reg(
    new THREE.MeshPhysicalMaterial({
      map: tex.leatherColor,
      normalMap: tex.leatherNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: 0xf0dcd0,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.25,
      clearcoatRoughness: 0.4,
      envMapIntensity: 0.85,
    })
  );

  const linenWhite = reg(
    new THREE.MeshPhysicalMaterial({
      normalMap: tex.linenNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0xf6f4f0,
      roughness: 0.94,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xffffff),
    })
  );

  const linenOat = reg(
    new THREE.MeshPhysicalMaterial({
      normalMap: tex.linenNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0xcac0b0,
      roughness: 0.94,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color(0xeae2d4),
    })
  );

  const linenCharcoal = reg(
    new THREE.MeshPhysicalMaterial({
      normalMap: tex.linenNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      color: 0x45494e,
      roughness: 0.94,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0x888d94),
    })
  );

  const rugLiving = reg(
    new THREE.MeshStandardMaterial({
      map: tex.rugLivingColor,
      normalMap: tex.rugLivingNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.98,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      envMapIntensity: 0.35,
    })
  );

  const rugBed = reg(
    new THREE.MeshStandardMaterial({
      map: tex.rugBedColor,
      normalMap: tex.rugLivingNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.98,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      envMapIntensity: 0.35,
    })
  );

  // Glazed sculptural ceramic (tubs, sinks, vases)
  const ceramicCream = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0xf2efe8,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.0,
    })
  );

  const ceramicDark = reg(
    new THREE.MeshStandardMaterial({
      color: 0x2c3035,
      roughness: 0.34,
      metalness: 0.06,
      envMapIntensity: 0.8,
    })
  );

  // Architectural landscaped lawn w/ crisp blade normal relief & varied tone
  const grass = reg(
    new THREE.MeshStandardMaterial({
      map: tex.grassColor,
      normalMap: tex.grassNormal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: 0xdfe4d2,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.32,
    })
  );

  // Textured outer horizon turf (eliminates flat single-color green disc!)
  const lawnOuter = reg(
    new THREE.MeshStandardMaterial({
      map: tex.grassColor,
      normalMap: tex.grassNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      color: 0xaab594,
      roughness: 0.97,
      metalness: 0.0,
      envMapIntensity: 0.26,
    })
  );

  const soil = reg(
    new THREE.MeshStandardMaterial({
      color: 0x4b3b2c,
      roughness: 0.98,
      metalness: 0.0,
      envMapIntensity: 0.25,
    })
  );

  // Mottled sunlit foliage & ribbed bark
  const foliage = reg(
    new THREE.MeshStandardMaterial({
      map: tex.foliageColor,
      normalMap: tex.foliageNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: 0xe2e8d4,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.42,
    })
  );

  // Alpha-cutout botanical leaf-spray materials for instanced branching trees & shrubs
  // Note: intentionally omit vertexColors so Three.js InstancedMesh instanceColor modulates cleanly
  const leafBroadMat = reg(
    new THREE.MeshStandardMaterial({
      map: tex.leafSprigBroad,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.55,
    })
  );

  const leafOliveMat = reg(
    new THREE.MeshStandardMaterial({
      map: tex.leafSprigOlive,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.52,
    })
  );

  const leafCypressMat = reg(
    new THREE.MeshStandardMaterial({
      map: tex.leafSprigCypress,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.44,
    })
  );

  const flowerCoralMat = reg(
    new THREE.MeshStandardMaterial({
      map: tex.flowerClusterCoral,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.5,
    })
  );

  const flowerIvoryMat = reg(
    new THREE.MeshStandardMaterial({
      map: tex.flowerClusterIvory,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.52,
    })
  );

  const trunk = reg(
    new THREE.MeshStandardMaterial({
      map: tex.barkColor,
      normalMap: tex.barkNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: 0xe0d2c4,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.35,
    })
  );

  // Glossy mosaic pool shell
  const poolTile = reg(
    new THREE.MeshPhysicalMaterial({
      map: tex.poolTileColor,
      normalMap: tex.poolTileNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.8,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.0,
    })
  );

  // Shimmering animated water surface reflecting sky & clouds crisply
  const poolWater = reg(
    new THREE.MeshPhysicalMaterial({
      color: 0x2c97ac,
      normalMap: tex.waterNormal,
      normalScale: new THREE.Vector2(0.46, 0.46),
      roughness: 0.035,
      metalness: 0.08,
      ior: 1.333,
      transparent: true,
      opacity: 0.72,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      depthWrite: false,
      envMapIntensity: 2.05,
    })
  );

  // Clearcoated silicon solar panel array
  const solarPanel = reg(
    new THREE.MeshPhysicalMaterial({
      map: tex.solarColor,
      normalMap: tex.solarNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.14,
      metalness: 0.68,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
    })
  );

  const tvScreen = reg(
    new THREE.MeshStandardMaterial({
      color: 0x0b0d10,
      roughness: 0.12,
      metalness: 0.48,
      envMapIntensity: 1.2,
    })
  );

  const mirror = reg(
    new THREE.MeshStandardMaterial({
      color: 0xebf1f3,
      roughness: 0.03,
      metalness: 1.0,
      envMapIntensity: 1.4,
    })
  );

  const emissiveWarm = reg(
    new THREE.MeshStandardMaterial({
      color: 0xfff3dc,
      emissive: 0xffc777,
      emissiveIntensity: 1.5,
      roughness: 0.22,
      metalness: 0.0,
    })
  );

  const emissiveFire = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffb35c,
      emissive: 0xff6e20,
      emissiveIntensity: 2.2,
      roughness: 0.6,
      metalness: 0.0,
    })
  );

  const emissivePool = reg(
    new THREE.MeshStandardMaterial({
      color: 0xb0f2ff,
      emissive: 0x3ecbe6,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.0,
    })
  );

  const art1 = reg(new THREE.MeshStandardMaterial({ map: tex.art1, roughness: 0.72 }));
  const art2 = reg(new THREE.MeshStandardMaterial({ map: tex.art2, roughness: 0.72 }));
  const art3 = reg(new THREE.MeshStandardMaterial({ map: tex.art3, roughness: 0.72 }));

  const contactShadow = reg(
    new THREE.MeshBasicMaterial({
      map: tex.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    })
  );

  const baseClearcoat = new Map<THREE.MeshPhysicalMaterial, number>();
  const baseSheen = new Map<THREE.MeshPhysicalMaterial, number>();
  for (const mat of list) {
    if (mat instanceof THREE.MeshPhysicalMaterial) {
      baseClearcoat.set(mat, mat.clearcoat);
      baseSheen.set(mat, mat.sheen);
    }
  }

  const aoMats = [plaster, plasterDark, concrete, basaltPlinth, travertine, oakFloor, marble, bathTile];
  for (const am of [plaster, plasterDark, concrete, basaltPlinth, travertine, oakFloor]) {
    am.aoMap = tex.surfaceAo;
    am.aoMapIntensity = 0.45;
  }

  const applyQualityFinish = (usePhysicalFinish: boolean, aoStrength = 0.5) => {
    for (const [mat, cc] of baseClearcoat.entries()) {
      mat.clearcoat = usePhysicalFinish ? cc : 0;
    }
    for (const [mat, sh] of baseSheen.entries()) {
      mat.sheen = usePhysicalFinish ? sh : 0;
    }
    for (const am of aoMats) {
      am.aoMapIntensity = aoStrength;
    }
    glass.envMapIntensity = usePhysicalFinish ? 2.35 : 1.35;
    marble.envMapIntensity = usePhysicalFinish ? 1.5 : 0.85;
  };

  const swapTextures = (nextTex: ProceduralTextureSet) => {
    const assign = (mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial, key: keyof ProceduralTextureSet, slot: 'map' | 'normalMap' | 'roughnessMap' | 'aoMap') => {
      mat[slot] = nextTex[key] as THREE.Texture;
      mat.needsUpdate = true;
    };
    assign(plaster, 'plasterColor', 'map');
    assign(plaster, 'plasterNormal', 'normalMap');
    assign(plaster, 'plasterRough', 'roughnessMap');
    assign(plasterDark, 'plasterColor', 'map');
    assign(plasterDark, 'plasterNormal', 'normalMap');
    assign(plasterDark, 'plasterRough', 'roughnessMap');
    assign(concrete, 'concreteColor', 'map');
    assign(concrete, 'concreteNormal', 'normalMap');
    assign(concrete, 'concreteRough', 'roughnessMap');
    assign(basaltPlinth, 'basaltColor', 'map');
    assign(basaltPlinth, 'basaltNormal', 'normalMap');
    assign(basaltPlinth, 'basaltRough', 'roughnessMap');
    assign(travertine, 'travertineColor', 'map');
    assign(travertine, 'travertineNormal', 'normalMap');
    assign(travertine, 'travertineRough', 'roughnessMap');
    assign(cedar, 'cedarColor', 'map');
    assign(cedar, 'cedarNormal', 'normalMap');
    assign(cedar, 'cedarRough', 'roughnessMap');
    assign(oakFloor, 'oakColor', 'map');
    assign(oakFloor, 'oakNormal', 'normalMap');
    assign(oakFloor, 'oakRough', 'roughnessMap');
    assign(oakFurniture, 'oakColor', 'map');
    assign(oakFurniture, 'oakNormal', 'normalMap');
    assign(oakFurniture, 'oakRough', 'roughnessMap');
    assign(walnut, 'walnutColor', 'map');
    assign(walnut, 'walnutNormal', 'normalMap');
    assign(walnut, 'walnutRough', 'roughnessMap');
    assign(marble, 'marbleColor', 'map');
    assign(marble, 'marbleRough', 'roughnessMap');
    assign(bathTile, 'tileColor', 'map');
    assign(bathTile, 'tileNormal', 'normalMap');
    assign(bathTile, 'tileRough', 'roughnessMap');
    assign(grass, 'grassColor', 'map');
    assign(grass, 'grassNormal', 'normalMap');
    assign(lawnOuter, 'grassColor', 'map');
    assign(lawnOuter, 'grassNormal', 'normalMap');
    for (const am of aoMats) {
      assign(am, 'surfaceAo', 'aoMap');
    }
    contactShadow.map = nextTex.contactShadow;
    contactShadow.needsUpdate = true;
  };

  return {
    plaster,
    plasterDark,
    concrete,
    basaltPlinth,
    roofMembrane,
    travertine,
    cedar,
    oakFloor,
    oakFurniture,
    walnut,
    marble,
    bathTile,
    bronzeMetal,
    drainMetal,
    matteBlackSteel,
    brushedBrass,
    chrome,
    glass,
    glassRailing,
    boucle,
    sofaPillowAccent,
    sofaPillowSage,
    leatherCognac,
    linenWhite,
    linenOat,
    linenCharcoal,
    rugLiving,
    rugBed,
    ceramicCream,
    ceramicDark,
    grass,
    lawnOuter,
    soil,
    foliage,
    leafBroadMat,
    leafOliveMat,
    leafCypressMat,
    flowerCoralMat,
    flowerIvoryMat,
    trunk,
    poolTile,
    poolWater,
    solarPanel,
    tvScreen,
    mirror,
    emissiveWarm,
    emissiveFire,
    emissivePool,
    art1,
    art2,
    art3,
    contactShadow,
    applyQualityFinish,
    swapTextures,
    disposeAll: () => {
      list.forEach((m) => m.dispose());
    },
  };
}
