import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Tileable 2D value noise using periodic grid hashing (smoothstep interpolated).
 */
function createTileableNoise(period: number, seed: number): (u: number, v: number) => number {
  const rand = seededRand(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();

  const at = (ix: number, iy: number) => {
    const x = ((ix % period) + period) % period;
    const y = ((iy % period) + period) % period;
    return grid[y * period + x];
  };

  return (u: number, v: number) => {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = at(x0, y0);
    const n10 = at(x0 + 1, y0);
    const n01 = at(x0, y0 + 1);
    const n11 = at(x0 + 1, y0 + 1);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };
}

function createFBM(basePeriod: number, octaves: number, seed: number): (u: number, v: number) => number {
  const layers = Array.from({ length: octaves }, (_, i) => ({
    fn: createTileableNoise(basePeriod * (1 << i), seed + i * 97),
    amp: Math.pow(0.5, i),
  }));
  const norm = layers.reduce((acc, l) => acc + l.amp, 0);
  return (u: number, v: number) => {
    let sum = 0;
    for (let i = 0; i < layers.length; i++) {
      sum += layers[i].fn(u, v) * layers[i].amp;
    }
    return sum / norm;
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Converts a normalized [0..1] heightfield Float32Array into a seamless
 * tangent-space RGB normal map canvas using Sobel sampling.
 */
function heightToNormalCanvas(
  height: Float32Array,
  size: number,
  strength: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const hAt = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = hAt(x - 1, y - 1);
      const t = hAt(x, y - 1);
      const tr = hAt(x + 1, y - 1);
      const l = hAt(x - 1, y);
      const r = hAt(x + 1, y);
      const bl = hAt(x - 1, y + 1);
      const b = hAt(x, y + 1);
      const br = hAt(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      d[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function grayscaleCanvas(data: Float32Array, size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const px = img.data;
  for (let i = 0; i < data.length; i++) {
    const v = clampByte(data[i] * 255);
    const idx = i * 4;
    px[idx] = v;
    px[idx + 1] = v;
    px[idx + 2] = v;
    px[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(16, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextureSet {
  // Flooring
  oakColor: THREE.CanvasTexture;
  oakNormal: THREE.CanvasTexture;
  oakRough: THREE.CanvasTexture;
  // Architectural Concrete
  concreteColor: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  concreteRough: THREE.CanvasTexture;
  // Travertine Terrace
  travertineColor: THREE.CanvasTexture;
  travertineNormal: THREE.CanvasTexture;
  travertineRough: THREE.CanvasTexture;
  // Interior Venetian Plaster
  plasterColor: THREE.CanvasTexture;
  plasterNormal: THREE.CanvasTexture;
  plasterRough: THREE.CanvasTexture;
  // Cedar Slat Cladding
  cedarColor: THREE.CanvasTexture;
  cedarNormal: THREE.CanvasTexture;
  cedarRough: THREE.CanvasTexture;
  // Walnut Cabinetry
  walnutColor: THREE.CanvasTexture;
  walnutNormal: THREE.CanvasTexture;
  walnutRough: THREE.CanvasTexture;
  // Calacatta Gold Marble
  marbleColor: THREE.CanvasTexture;
  marbleRough: THREE.CanvasTexture;
  // Bathroom Porcelain Tile
  tileColor: THREE.CanvasTexture;
  tileNormal: THREE.CanvasTexture;
  tileRough: THREE.CanvasTexture;
  // Pool Mosaic Tile
  poolTileColor: THREE.CanvasTexture;
  poolTileNormal: THREE.CanvasTexture;
  // Roof Ballast Gravel
  gravelColor: THREE.CanvasTexture;
  gravelNormal: THREE.CanvasTexture;
  // Fabrics & Leather
  boucleColor: THREE.CanvasTexture;
  boucleNormal: THREE.CanvasTexture;
  linenNormal: THREE.CanvasTexture;
  leatherColor: THREE.CanvasTexture;
  leatherNormal: THREE.CanvasTexture;
  // Metals
  metalBrushNormal: THREE.CanvasTexture;
  metalBrushRough: THREE.CanvasTexture;
  // Landscape & Botanical Alpha-Cutout Foliage
  grassColor: THREE.CanvasTexture;
  grassNormal: THREE.CanvasTexture;
  barkColor: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  foliageColor: THREE.CanvasTexture;
  foliageNormal: THREE.CanvasTexture;
  leafSprigBroad: THREE.CanvasTexture;
  leafSprigOlive: THREE.CanvasTexture;
  leafSprigCypress: THREE.CanvasTexture;
  flowerClusterCoral: THREE.CanvasTexture;
  flowerClusterIvory: THREE.CanvasTexture;
  basaltColor: THREE.CanvasTexture;
  basaltNormal: THREE.CanvasTexture;
  basaltRough: THREE.CanvasTexture;
  // Rugs & Water & Art
  rugLivingColor: THREE.CanvasTexture;
  rugLivingNormal: THREE.CanvasTexture;
  rugBedColor: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  art1: THREE.CanvasTexture;
  art2: THREE.CanvasTexture;
  art3: THREE.CanvasTexture;
  solarColor: THREE.CanvasTexture;
  solarNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  surfaceAo: THREE.CanvasTexture;
  disposeAll: () => void;
}

const cachedTextureSets = new Map<string, ProceduralTextureSet>();

/**
 * Reuses pre-generated procedural CanvasTextures across Studio mounts so returning
 * from the Home Page does not regenerate millions of FBM noise pixels on the CPU.
 * Keyed by anisotropy + texture scale tier (0.5 Low / 1.0 Medium / 2.0 High-Ultra).
 */
export function getCachedProceduralTextures(
  maxAnisotropy: number,
  texScale = 1.0
): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(8, Math.round(maxAnisotropy)));
  const normScale = texScale <= 0.6 ? 0.5 : texScale >= 1.5 ? 2.0 : 1.0;
  const key = `${aniso}:${normScale}`;
  const existing = cachedTextureSets.get(key);
  if (existing) {
    existing.waterNormal.offset.set(0, 0);
    return existing;
  }
  const createdSet = createProceduralTextures(aniso, normScale);
  const cachedWrapper: ProceduralTextureSet = {
    ...createdSet,
    disposeAll: () => {
      // Kept cached for the lifetime of the browser session so Studio re-entry is instant.
    },
  };
  cachedTextureSets.set(key, cachedWrapper);
  return cachedWrapper;
}

export function createProceduralTextures(
  maxAnisotropy: number,
  texScale = 1.0
): ProceduralTextureSet {
  const created: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };
  const scaleHero = (base: number) =>
    Math.min(1024, Math.max(128, Math.round(base * texScale)));
  const scaleSub = (base: number) =>
    Math.min(512, Math.max(128, Math.round(base * (texScale >= 1.5 ? 1.5 : texScale))));

  // =========================================================================
  // 1. WIDE-PLANK EUROPEAN OAK FLOORING (512px high-detail w/ FBM grain & normal)
  // =========================================================================
  {
    const S = scaleHero(512);
    const fbmFine = createFBM(8, 4, 11);
    const fbmKnot = createFBM(4, 3, 29);
    const rand = seededRand(101);
    const planks = 8;
    const plankH = S / planks;

    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);

    const plankTone = Array.from({ length: planks }, () => (rand() - 0.5) * 32);
    const plankShift = Array.from({ length: planks }, () => rand() * 5.0);
    const plankJoint = Array.from({ length: planks }, (_, i) => ((i * 193 + 74) % S));
    const plankRoughBase = Array.from({ length: planks }, () => 0.44 + rand() * 0.16);

    for (let y = 0; y < S; y++) {
      const pIdx = Math.floor(y / plankH);
      const localY = (y % plankH) / plankH;
      const distEdgeY = Math.min(localY, 1 - localY) * plankH;
      const bevelY = distEdgeY < 2.2 ? distEdgeY / 2.2 : 1.0;

      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const distJoint = Math.min(
          Math.abs(x - plankJoint[pIdx]),
          S - Math.abs(x - plankJoint[pIdx])
        );
        const bevelX = distJoint < 2.0 ? distJoint / 2.0 : 1.0;
        const bevel = Math.min(bevelY, bevelX);

        // Cathedral wood ring wave warped by FBM
        const warp = fbmKnot(u * 2 + plankShift[pIdx], v * 0.7 + pIdx * 0.37) * 0.9;
        const rings = Math.sin((localY * 14 + warp * 5.5 + Math.sin((u + plankShift[pIdx]) * Math.PI * 2) * 0.45) * Math.PI);
        const fiber = fbmFine(u * 1.5, v * 12.0 + plankShift[pIdx]);
        const pore = fbmFine(u * 3.0 + 0.4, v * 28.0);
        const grain = rings * 0.42 + (fiber - 0.5) * 0.65;

        const baseT = plankTone[pIdx];
        const shade = bevel < 1 ? 0.56 + 0.44 * bevel : 1.0;
        const r = (182 + baseT + grain * 18 - (pore < 0.28 ? 10 : 0)) * shade;
        const g = (144 + baseT * 0.84 + grain * 15 - (pore < 0.28 ? 9 : 0)) * shade;
        const b = (100 + baseT * 0.68 + grain * 12 - (pore < 0.28 ? 7 : 0)) * shade;

        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(r);
        img.data[p + 1] = clampByte(g);
        img.data[p + 2] = clampByte(b);
        img.data[p + 3] = 255;

        height[i] = bevel * 0.72 + (grain * 0.14 + 0.14) - (pore < 0.28 ? 0.16 : 0);
        rough[i] = bevel < 0.7 ? 0.9 : THREE.MathUtils.clamp(plankRoughBase[pIdx] + (pore < 0.28 ? 0.18 : 0) - grain * 0.08, 0.34, 0.78);
      }
    }
    colCtx.putImageData(img, 0, 0);
    var oakColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var oakNormal = track(configureTexture(heightToNormalCanvas(height, S, 3.0), false, 1, 1, maxAnisotropy));
    var oakRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 2. BOARD-FORMED ARCHITECTURAL CONCRETE (512px w/ formwork, tie-rods, weathering)
  // =========================================================================
  {
    const S = scaleHero(512);
    const fbmMottle = createFBM(4, 5, 202);
    const fbmGrit = createFBM(16, 3, 219);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);
    const rand = seededRand(205);
    const panelShade = Array.from({ length: 8 }, () => (rand() - 0.5) * 14);

    for (let y = 0; y < S; y++) {
      const py = Math.floor(y / 128);
      const ly = y % 128;
      const distY = Math.min(ly, 127 - ly);
      const seamY = distY < 3 ? distY / 3 : 1.0;

      for (let x = 0; x < S; x++) {
        const px = Math.floor(x / 256);
        const lx = x % 256;
        const distX = Math.min(lx, 255 - lx);
        const seamX = distX < 3 ? distX / 3 : 1.0;
        const seam = Math.min(seamX, seamY);

        const u = x / S;
        const v = y / S;
        const mottle = fbmMottle(u, v);
        const grit = fbmGrit(u, v);
        const pVar = panelShade[py * 2 + px];

        // Subtle recessed tie-rod holes
        const h1 = Math.hypot(lx - 42, ly - 64);
        const h2 = Math.hypot(lx - 214, ly - 64);
        const hole = Math.min(h1, h2);
        const holeDepth = hole < 6.5 ? THREE.MathUtils.clamp((hole - 2.2) / 4.3, 0, 1) : 1.0;
        const holeShadow = hole < 9.5 ? 0.62 + 0.38 * (hole / 9.5) : 1.0;

        // Slight vertical mineral drip under joints
        const formWave = Math.sin(u * Math.PI * 16 + mottle * 0.4) * 0.015;
        const base = (148 + pVar + (mottle - 0.5) * 34 + (grit - 0.5) * 18) * (0.64 + 0.36 * seam) * holeShadow;

        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(base + 1);
        img.data[p + 1] = clampByte(base + 1);
        img.data[p + 2] = clampByte(base - 2);
        img.data[p + 3] = 255;

        const pit = grit < 0.24 ? -0.18 : 0;
        height[i] = seam * 0.55 * holeDepth + mottle * 0.2 + grit * 0.2 + pit + formWave;
        rough[i] = THREE.MathUtils.clamp(0.76 + (1 - mottle) * 0.16 + (pit < 0 ? 0.14 : 0) + (1 - seam) * 0.12, 0.62, 0.98);
      }
    }
    colCtx.putImageData(img, 0, 0);
    var concreteColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var concreteNormal = track(configureTexture(heightToNormalCanvas(height, S, 3.6), false, 1, 1, maxAnisotropy));
    var concreteRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 3. WARM ROMAN TRAVERTINE / LIMESTONE TERRACE (512px w/ sedimentary veins & pits)
  // =========================================================================
  {
    const S = scaleHero(512);
    const fbmBand = createFBM(4, 4, 303);
    const fbmPit = createFBM(18, 2, 333);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);
    const rand = seededRand(307);
    const blockTone = Array.from({ length: 16 }, () => (rand() - 0.5) * 18);

    for (let y = 0; y < S; y++) {
      const row = Math.floor(y / 128);
      const stagger = (row % 2) * 64;
      const ly = y % 128;
      const seamY = Math.min(ly, 127 - ly) < 3 ? Math.min(ly, 127 - ly) / 3 : 1.0;

      for (let x = 0; x < S; x++) {
        const sx = (x + stagger) % S;
        const col = Math.floor(sx / 128);
        const lx = sx % 128;
        const seamX = Math.min(lx, 127 - lx) < 3 ? Math.min(lx, 127 - lx) / 3 : 1.0;
        const seam = Math.min(seamX, seamY);

        const u = x / S;
        const v = y / S;
        const band = fbmBand(u * 0.65 + col * 0.19, v * 4.2 + row * 0.31);
        const pits = fbmPit(u * 2.0, v * 3.0);
        const pitMask = pits < 0.2 ? 1.0 : 0.0;
        const bt = blockTone[row * 4 + col];

        const baseR = 216 + bt + (band - 0.5) * 26 - pitMask * 22;
        const baseG = 205 + bt * 0.92 + (band - 0.5) * 24 - pitMask * 21;
        const baseB = 187 + bt * 0.8 + (band - 0.5) * 20 - pitMask * 18;
        const mortar = seam < 1.0 ? 0.68 + 0.32 * seam : 1.0;

        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(baseR * mortar);
        img.data[p + 1] = clampByte(baseG * mortar);
        img.data[p + 2] = clampByte(baseB * mortar);
        img.data[p + 3] = 255;

        height[i] = seam * 0.72 + band * 0.2 - pitMask * 0.24;
        rough[i] = seam < 0.7 ? 0.96 : THREE.MathUtils.clamp(0.56 + (1 - band) * 0.2 + pitMask * 0.28, 0.48, 0.96);
      }
    }
    colCtx.putImageData(img, 0, 0);
    var travertineColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var travertineNormal = track(configureTexture(heightToNormalCanvas(height, S, 3.2), false, 1, 1, maxAnisotropy));
    var travertineRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 4. INTERIOR VENETIAN / LIME PLASTER (256px soft organic trowel texture)
  // =========================================================================
  {
    const S = scaleSub(256);
    const fbmCloud = createFBM(4, 4, 404);
    const fbmGrain = createFBM(24, 2, 421);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const cloud = fbmCloud(u, v);
        const grain = fbmGrain(u, v);
        const d = (cloud - 0.5) * 18 + (grain - 0.5) * 8;
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(237 + d);
        img.data[p + 1] = clampByte(232 + d * 0.96);
        img.data[p + 2] = clampByte(223 + d * 0.9);
        img.data[p + 3] = 255;

        height[i] = cloud * 0.45 + grain * 0.35;
        rough[i] = THREE.MathUtils.clamp(0.8 + (grain - 0.5) * 0.16 + (0.5 - cloud) * 0.1, 0.72, 0.96);
      }
    }
    colCtx.putImageData(img, 0, 0);
    var plasterColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var plasterNormal = track(configureTexture(heightToNormalCanvas(height, S, 1.35), false, 1, 1, maxAnisotropy));
    var plasterRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 5. WESTERN RED CEDAR VERTICAL SLAT CLADDING (512px deep relief normal)
  // =========================================================================
  {
    const S = scaleSub(512);
    const fbmGrain = createFBM(8, 4, 505);
    const rand = seededRand(515);
    const slats = 16;
    const slatW = S / slats;
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);
    const slatTone = Array.from({ length: slats }, () => (rand() - 0.5) * 44);
    const slatSeed = Array.from({ length: slats }, () => rand() * 4.0);

    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const sIdx = Math.floor(x / slatW);
        const lx = x % slatW;
        const gap = lx < 4 || lx >= slatW - 2;
        const edgeDist = gap ? 0 : Math.min(lx - 4, slatW - 3 - lx);
        const bevel = gap ? 0 : Math.min(1, edgeDist / 3.0);

        const u = x / S;
        const gr = fbmGrain(u * 10 + slatSeed[sIdx], v * 1.4);
        const streaks = Math.sin((lx / slatW) * Math.PI * 6 + gr * 4.2) * 0.5 + 0.5;
        const i = y * S + x;
        const p = i * 4;

        if (gap) {
          img.data[p] = 28;
          img.data[p + 1] = 20;
          img.data[p + 2] = 15;
          img.data[p + 3] = 255;
          height[i] = 0.0;
          rough[i] = 0.96;
        } else {
          const t = slatTone[sIdx];
          const shade = 0.72 + 0.28 * bevel;
          img.data[p] = clampByte((148 + t + (gr - 0.5) * 26 + streaks * 10) * shade);
          img.data[p + 1] = clampByte((95 + t * 0.72 + (gr - 0.5) * 18 + streaks * 7) * shade);
          img.data[p + 2] = clampByte((58 + t * 0.5 + (gr - 0.5) * 13 + streaks * 5) * shade);
          img.data[p + 3] = 255;
          height[i] = 0.25 + bevel * 0.6 + gr * 0.14;
          rough[i] = THREE.MathUtils.clamp(0.64 + (1 - gr) * 0.18 + (1 - bevel) * 0.16, 0.54, 0.92);
        }
      }
    }
    colCtx.putImageData(img, 0, 0);
    var cedarColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var cedarNormal = track(configureTexture(heightToNormalCanvas(height, S, 4.8), false, 1, 1, maxAnisotropy));
    var cedarRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 6. RICH AMERICAN WALNUT (256px straight satin wood grain)
  // =========================================================================
  {
    const S = 256;
    const fbm = createFBM(6, 4, 612);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const n = fbm(u * 1.4, v * 8.0);
        const w = Math.sin(v * Math.PI * 24 + n * 5.0) * 0.5 + 0.5;
        const g = w * 0.55 + n * 0.45;
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(58 + g * 44);
        img.data[p + 1] = clampByte(39 + g * 28);
        img.data[p + 2] = clampByte(27 + g * 20);
        img.data[p + 3] = 255;
        height[i] = g * 0.55;
        rough[i] = THREE.MathUtils.clamp(0.38 + (1 - g) * 0.24, 0.3, 0.68);
      }
    }
    colCtx.putImageData(img, 0, 0);
    var walnutColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var walnutNormal = track(configureTexture(heightToNormalCanvas(height, S, 1.8), false, 1, 1, maxAnisotropy));
    var walnutRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 7. CALACATTA GOLD MARBLE (512px domain-warped FBM luxury veining)
  // =========================================================================
  {
    const S = scaleHero(512);
    const fbm1 = createFBM(4, 5, 701);
    const fbm2 = createFBM(6, 4, 719);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const rough = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const warp = fbm1(u, v) * 2.1;
        const vField = Math.abs(Math.sin((u * 1.6 + v * 1.2 + warp) * Math.PI));
        const majorVein = Math.pow(Math.max(0, 1 - vField * 4.5), 2.6);
        const fineField = Math.abs(Math.sin((u * 3.1 - v * 2.2 + fbm2(u, v) * 1.8) * Math.PI));
        const goldVein = Math.pow(Math.max(0, 1 - fineField * 8.5), 3.0);
        const base = 238 + (fbm2(u, v) - 0.5) * 14;

        const r = base - majorVein * 64 - goldVein * 14;
        const g = base - majorVein * 64 - goldVein * 34;
        const b = base - majorVein * 60 - goldVein * 62;

        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(r);
        img.data[p + 1] = clampByte(g);
        img.data[p + 2] = clampByte(b);
        img.data[p + 3] = 255;
        rough[i] = THREE.MathUtils.clamp(0.09 + majorVein * 0.14 + goldVein * 0.18 + (1 - fbm2(u, v)) * 0.05, 0.07, 0.34);
      }
    }
    colCtx.putImageData(img, 0, 0);
    var marbleColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var marbleRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 8. HONED LIMESTONE BATHROOM PORCELAIN TILE (512px w/ fine speckle & grout)
  // =========================================================================
  {
    const S = scaleHero(512);
    const fbm = createFBM(6, 3, 809);
    const rand = seededRand(812);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);
    const tones = Array.from({ length: 16 }, () => (rand() - 0.5) * 14);

    for (let y = 0; y < S; y++) {
      const rIdx = Math.floor(y / 128);
      const ly = y % 128;
      const sy = Math.min(ly, 127 - ly) < 2 ? 0 : 1;
      for (let x = 0; x < S; x++) {
        const cIdx = Math.floor(x / 128);
        const lx = x % 128;
        const sx = Math.min(lx, 127 - lx) < 2 ? 0 : 1;
        const seam = sx & sy;
        const i = y * S + x;
        const p = i * 4;
        if (!seam) {
          img.data[p] = 148;
          img.data[p + 1] = 145;
          img.data[p + 2] = 138;
          img.data[p + 3] = 255;
          height[i] = 0.08;
          rough[i] = 0.94;
        } else {
          const n = fbm(x / S, y / S);
          const v = 205 + tones[rIdx * 4 + cIdx] + (n - 0.5) * 16;
          img.data[p] = clampByte(v);
          img.data[p + 1] = clampByte(v - 2);
          img.data[p + 2] = clampByte(v - 7);
          img.data[p + 3] = 255;
          height[i] = 0.8 + n * 0.12;
          rough[i] = THREE.MathUtils.clamp(0.32 + (1 - n) * 0.16, 0.25, 0.55);
        }
      }
    }
    colCtx.putImageData(img, 0, 0);
    var tileColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var tileNormal = track(configureTexture(heightToNormalCanvas(height, S, 3.0), false, 1, 1, maxAnisotropy));
    var tileRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 9. GLASSY POOL MOSAIC TILE (256px)
  // =========================================================================
  {
    const S = 256;
    const cells = 16;
    const step = S / cells;
    const rand = seededRand(881);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const hues = Array.from({ length: cells * cells }, () => rand());

    for (let y = 0; y < S; y++) {
      const cy = Math.floor(y / step);
      const ly = y % step;
      for (let x = 0; x < S; x++) {
        const cx = Math.floor(x / step);
        const lx = x % step;
        const grout = lx < 1.5 || ly < 1.5;
        const i = y * S + x;
        const p = i * 4;
        if (grout) {
          img.data[p] = 175;
          img.data[p + 1] = 205;
          img.data[p + 2] = 212;
          img.data[p + 3] = 255;
          height[i] = 0.15;
        } else {
          const h = hues[cy * cells + cx];
          img.data[p] = clampByte(34 + h * 30);
          img.data[p + 1] = clampByte(116 + h * 38);
          img.data[p + 2] = clampByte(138 + h * 42);
          img.data[p + 3] = 255;
          height[i] = 0.85;
        }
      }
    }
    colCtx.putImageData(img, 0, 0);
    var poolTileColor = track(configureTexture(colC, true, 4, 2, maxAnisotropy));
    var poolTileNormal = track(configureTexture(heightToNormalCanvas(height, S, 2.5), false, 4, 2, maxAnisotropy));
  }

  // =========================================================================
  // 10. ROOF BALLAST GRAVEL MEMBRANE (512px)
  // =========================================================================
  {
    const S = 512;
    const fbm = createFBM(12, 4, 912);
    const [colC, colCtx] = makeCanvas(S, S);
    const [hC, hCtx] = makeCanvas(S, S);
    colCtx.fillStyle = '#4e5155';
    colCtx.fillRect(0, 0, S, S);
    hCtx.fillStyle = '#505050';
    hCtx.fillRect(0, 0, S, S);
    const rand = seededRand(919);

    for (let i = 0; i < 4200; i++) {
      const px = rand() * S;
      const py = rand() * S;
      const rx = 2.0 + rand() * 4.2;
      const ry = 1.6 + rand() * 3.4;
      const rot = rand() * Math.PI;
      const base = Math.round(76 + (rand() - 0.3) * 52 + (fbm(px / S, py / S) - 0.5) * 26);
      const warm = Math.round((rand() - 0.5) * 14);
      colCtx.fillStyle = `rgb(${clampByte(base + warm)},${clampByte(base + warm * 0.6)},${clampByte(base - warm * 0.3)})`;
      hCtx.fillStyle = `rgb(${clampByte(130 + rand() * 115)},${clampByte(130 + rand() * 115)},${clampByte(130 + rand() * 115)})`;
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          if (px + ox < -10 || px + ox > S + 10 || py + oy < -10 || py + oy > S + 10) continue;
          colCtx.beginPath();
          colCtx.ellipse(px + ox, py + oy, rx, ry, rot, 0, Math.PI * 2);
          colCtx.fill();
          hCtx.beginPath();
          hCtx.ellipse(px + ox, py + oy, rx, ry, rot, 0, Math.PI * 2);
          hCtx.fill();
        }
      }
    }
    const hImg = hCtx.getImageData(0, 0, S, S).data;
    const hArr = new Float32Array(S * S);
    for (let i = 0; i < hArr.length; i++) hArr[i] = hImg[i * 4] / 255;

    var gravelColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var gravelNormal = track(configureTexture(heightToNormalCanvas(hArr, S, 3.2), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 11. TACTILE BOUCLE FABRIC & LINEN WEAVE (256px)
  // =========================================================================
  {
    const S = 256;
    const fbm = createFBM(16, 3, 1111);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const warp = Math.sin(x * 0.9) * 0.5 + 0.5;
        const weft = Math.sin(y * 0.9 + (x % 6 > 2 ? 1.5 : 0)) * 0.5 + 0.5;
        const loop = fbm(x / S * 2, y / S * 2);
        const h = warp * 0.28 + weft * 0.28 + loop * 0.44;
        const v = 216 + (h - 0.5) * 34;
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(v);
        img.data[p + 1] = clampByte(v - 5);
        img.data[p + 2] = clampByte(v - 14);
        img.data[p + 3] = 255;
        height[i] = h;
      }
    }
    colCtx.putImageData(img, 0, 0);
    var boucleColor = track(configureTexture(colC, true, 3, 3, maxAnisotropy));
    var boucleNormal = track(configureTexture(heightToNormalCanvas(height, S, 2.8), false, 3, 3, maxAnisotropy));
    var linenNormal = track(configureTexture(heightToNormalCanvas(height, S, 1.5), false, 5, 5, maxAnisotropy));
  }

  // =========================================================================
  // 12. FULL-GRAIN COGNAC ANILINE LEATHER (256px)
  // =========================================================================
  {
    const S = 256;
    const fbmMottle = createFBM(5, 4, 1201);
    const fbmPebble = createFBM(28, 2, 1217);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const m = fbmMottle(x / S, y / S);
        const peb = fbmPebble(x / S, y / S);
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(132 + (m - 0.5) * 32 + (peb - 0.5) * 14);
        img.data[p + 1] = clampByte(72 + (m - 0.5) * 20 + (peb - 0.5) * 9);
        img.data[p + 2] = clampByte(41 + (m - 0.5) * 14 + (peb - 0.5) * 6);
        img.data[p + 3] = 255;
        height[i] = peb * 0.72 + m * 0.28;
      }
    }
    colCtx.putImageData(img, 0, 0);
    var leatherColor = track(configureTexture(colC, true, 2, 2, maxAnisotropy));
    var leatherNormal = track(configureTexture(heightToNormalCanvas(height, S, 2.0), false, 2, 2, maxAnisotropy));
  }

  // =========================================================================
  // 13. DIRECTIONAL BRUSHED METAL (256px)
  // =========================================================================
  {
    const S = 256;
    const fbm = createFBM(4, 3, 1301);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const rowNoise = Math.sin(y * 1.9) * 0.2 + Math.cos(y * 4.3) * 0.15;
      for (let x = 0; x < S; x++) {
        const n = fbm(x / S, y / S * 10);
        const i = y * S + x;
        height[i] = 0.5 + rowNoise * 0.3 + (n - 0.5) * 0.4;
        rough[i] = THREE.MathUtils.clamp(0.24 + (n - 0.5) * 0.16, 0.14, 0.38);
      }
    }
    var metalBrushNormal = track(configureTexture(heightToNormalCanvas(height, S, 0.9), false, 2, 2, maxAnisotropy));
    var metalBrushRough = track(configureTexture(grayscaleCanvas(rough, S), false, 2, 2, maxAnisotropy));
  }

  // =========================================================================
  // 14. ARCHITECTURAL LAWN GRASS, TREE BARK & FOLIAGE (512px / 256px)
  // =========================================================================
  {
    const S = 512;
    const fbmMacro = createFBM(3, 4, 1401);
    const fbmTurf = createFBM(8, 4, 1404);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rand = seededRand(1414);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const macro = fbmMacro(u, v); // sun-warmed / lush-shaded natural lawn patches
        const t = fbmTurf(u, v);
        const fine = (rand() - 0.5) * 24;
        const dryPatch = macro > 0.6 ? (macro - 0.6) * 1.4 : 0;
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(70 + t * 34 + dryPatch * 32 + fine * 0.7);
        img.data[p + 1] = clampByte(96 + t * 44 + dryPatch * 14 + fine);
        img.data[p + 2] = clampByte(48 + t * 20 - dryPatch * 10 + fine * 0.45);
        img.data[p + 3] = 255;
        height[i] = 0.3 + t * 0.38 + rand() * 0.32;
      }
    }
    colCtx.putImageData(img, 0, 0);
    // Crisp layered directional blade tufts breaking up uniform turf sheen
    for (let i = 0; i < 7200; i++) {
      const bx = rand() * S;
      const by = rand() * S;
      const len = 4 + rand() * 8;
      const ang = (rand() - 0.5) * 1.25;
      const pick = rand();
      colCtx.strokeStyle =
        pick > 0.78
          ? 'rgba(156,174,98,0.36)'
          : pick > 0.4
            ? 'rgba(98,128,62,0.34)'
            : 'rgba(42,60,30,0.34)';
      colCtx.lineWidth = 1.0 + rand() * 0.6;
      colCtx.beginPath();
      colCtx.moveTo(bx, by);
      colCtx.lineTo(bx + Math.sin(ang) * len, by - Math.cos(ang) * len);
      colCtx.stroke();
    }
    var grassColor = track(configureTexture(colC, true, 9, 9, maxAnisotropy));
    var grassNormal = track(configureTexture(heightToNormalCanvas(height, S, 2.9), false, 9, 9, maxAnisotropy));
  }

  {
    const S = 256;
    const fbm = createFBM(8, 4, 1501);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const n = fbm(u * 5.0, v * 1.1);
        const ridge = Math.sin(u * Math.PI * 24 + n * 5.2) * 0.5 + 0.5;
        const h = ridge * 0.65 + n * 0.35;
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(66 + h * 42);
        img.data[p + 1] = clampByte(51 + h * 34);
        img.data[p + 2] = clampByte(40 + h * 26);
        img.data[p + 3] = 255;
        height[i] = h;
      }
    }
    colCtx.putImageData(img, 0, 0);
    var barkColor = track(configureTexture(colC, true, 1, 2, maxAnisotropy));
    var barkNormal = track(configureTexture(heightToNormalCanvas(height, S, 3.8), false, 1, 2, maxAnisotropy));
  }

  {
    const S = 256;
    const fbm = createFBM(10, 4, 1601);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const n = fbm(x / S * 2, y / S * 2);
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(56 + n * 48);
        img.data[p + 1] = clampByte(86 + n * 54);
        img.data[p + 2] = clampByte(44 + n * 32);
        img.data[p + 3] = 255;
        height[i] = n;
      }
    }
    colCtx.putImageData(img, 0, 0);
    var foliageColor = track(configureTexture(colC, true, 2, 2, maxAnisotropy));
    var foliageNormal = track(configureTexture(heightToNormalCanvas(height, S, 2.8), false, 2, 2, maxAnisotropy));
  }

  // =========================================================================
  // 14B. ALPHA-CUTOUT BOTANICAL LEAF-SPRAY ATLASES (Zero-Sphere Realistic Foliage!)
  // =========================================================================
  const buildLeafSprig = (
    seed: number,
    palette: [string, string, string],
    leafCount: number,
    narrowRatio: number,
    sizeScale = 1.0
  ): THREE.CanvasTexture => {
    const S = 512;
    const [c, ctx] = makeCanvas(S, S);
    ctx.clearRect(0, 0, S, S);
    const rand = seededRand(seed);

    // Draw organic woody center stem + side twigs
    ctx.strokeStyle = '#4e3c2c';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(S * 0.5, S * 0.94);
    ctx.quadraticCurveTo(S * 0.48, S * 0.55, S * 0.51, S * 0.16);
    ctx.stroke();

    const twigs: Array<[number, number, number, number]> = [];
    for (let t = 0; t < 5; t++) {
      const ty = S * (0.78 - t * 0.12);
      const side = t % 2 === 0 ? -1 : 1;
      const ex = S * 0.5 + side * S * (0.24 - t * 0.022);
      const ey = ty - S * (0.1 + rand() * 0.06);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(S * 0.5, ty);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      twigs.push([S * 0.5, ty, ex, ey]);
    }

    // Draw layered individual pointed leaves with veins & natural chlorophyll gradient
    for (let i = 0; i < leafCount; i++) {
      let bx = S * 0.5;
      let by = S * 0.45;
      let baseAng = -Math.PI / 2;
      if (i < twigs.length * 4) {
        const tw = twigs[i % twigs.length];
        const frac = 0.25 + rand() * 0.85;
        bx = tw[0] + (tw[2] - tw[0]) * frac;
        by = tw[1] + (tw[3] - tw[1]) * frac;
        baseAng = Math.atan2(tw[3] - tw[1], tw[2] - tw[0]) + (rand() - 0.5) * 1.4;
      } else {
        const r = Math.pow(rand(), 0.65) * S * 0.36;
        const a = rand() * Math.PI * 2;
        bx = S * 0.5 + Math.cos(a) * r;
        by = S * 0.46 + Math.sin(a) * r * 0.96;
        baseAng = a + (rand() - 0.5) * 0.8;
      }

      const len = (48 + rand() * 44) * sizeScale;
      const wid = len * narrowRatio * (0.85 + rand() * 0.32);

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(baseAng);

      const grad = ctx.createLinearGradient(0, -wid, len, wid);
      grad.addColorStop(0, palette[0]);
      grad.addColorStop(0.52, palette[1]);
      grad.addColorStop(1, palette[2]);
      ctx.fillStyle = grad;

      // Lanceolate / serrated botanical leaf contour
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.25, -wid * 1.05, len * 0.68, -wid * 0.9, len, 0);
      ctx.bezierCurveTo(len * 0.68, wid * 0.9, len * 0.25, wid * 1.05, 0, 0);
      ctx.closePath();
      ctx.fill();

      // Delicate pale center midrib vein
      ctx.strokeStyle = 'rgba(220,235,190,0.34)';
      ctx.lineWidth = Math.max(1.0, len * 0.025);
      ctx.beginPath();
      ctx.moveTo(len * 0.06, 0);
      ctx.lineTo(len * 0.88, 0);
      ctx.stroke();

      // Side veins
      ctx.strokeStyle = 'rgba(30,52,24,0.22)';
      ctx.lineWidth = 0.9;
      for (let v = 0.25; v <= 0.72; v += 0.22) {
        ctx.beginPath();
        ctx.moveTo(len * v, 0);
        ctx.lineTo(len * (v + 0.14), -wid * 0.62);
        ctx.moveTo(len * v, 0);
        ctx.lineTo(len * (v + 0.14), wid * 0.62);
        ctx.stroke();
      }
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    return track(tex);
  };

  const leafSprigBroad = buildLeafSprig(
    2101,
    ['#2a4a21', '#466f30', '#6d9444'],
    56,
    0.46,
    1.05
  );
  const leafSprigOlive = buildLeafSprig(
    2207,
    ['#4b5d44', '#697d5e', '#92a384'],
    68,
    0.26,
    0.96
  );
  const leafSprigCypress = buildLeafSprig(
    2319,
    ['#1b331c', '#2b4d2a', '#446a39'],
    84,
    0.22,
    0.85
  );

  // Ornamental flower bed cluster alpha-cutout textures
  const buildFlowerCluster = (seed: number, petals: [string, string]): THREE.CanvasTexture => {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    ctx.clearRect(0, 0, S, S);
    const rand = seededRand(seed);

    // Base green foliage blades
    for (let i = 0; i < 34; i++) {
      const bx = S * 0.5 + (rand() - 0.5) * S * 0.5;
      const by = S * 0.96;
      const tx = bx + (rand() - 0.5) * S * 0.55;
      const ty = S * (0.18 + rand() * 0.45);
      ctx.strokeStyle = rand() > 0.5 ? '#355829' : '#4a7034';
      ctx.lineWidth = 4 + rand() * 3;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo((bx + tx) * 0.5, (by + ty) * 0.55, tx, ty);
      ctx.stroke();
    }

    // Layered multi-petal blossoms
    for (let f = 0; f < 14; f++) {
      const fx = S * (0.18 + rand() * 0.64);
      const fy = S * (0.18 + rand() * 0.5);
      const rad = 11 + rand() * 8;
      ctx.save();
      ctx.translate(fx, fy);
      for (let p = 0; p < 5; p++) {
        ctx.save();
        ctx.rotate((p * Math.PI * 2) / 5 + rand() * 0.4);
        ctx.fillStyle = p % 2 === 0 ? petals[0] : petals[1];
        ctx.beginPath();
        ctx.ellipse(rad * 0.55, 0, rad * 0.65, rad * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#e8c455';
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return track(tex);
  };

  const flowerClusterCoral = buildFlowerCluster(3101, ['#d66d53', '#e79578']);
  const flowerClusterIvory = buildFlowerCluster(3209, ['#f3efe6', '#e4dcd0']);

  // Honed Dark Basalt Architectural Water-Table Plinth (512px)
  {
    const S = scaleHero(512);
    const fbm = createFBM(8, 4, 4401);
    const [colC, colCtx] = makeCanvas(S, S);
    const img = colCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      const ly = y % 256;
      const seamY = Math.min(ly, 255 - ly) < 2 ? 0.25 : 1.0;
      for (let x = 0; x < S; x++) {
        const lx = x % 256;
        const seamX = Math.min(lx, 255 - lx) < 2 ? 0.25 : 1.0;
        const seam = Math.min(seamX, seamY);
        const n = fbm(x / S, y / S);
        const base = (58 + (n - 0.5) * 26) * (0.58 + 0.42 * seam);
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(base);
        img.data[p + 1] = clampByte(base + 1);
        img.data[p + 2] = clampByte(base + 3);
        img.data[p + 3] = 255;
        height[i] = seam * 0.65 + n * 0.35;
        rough[i] = THREE.MathUtils.clamp(0.62 + (1 - n) * 0.24, 0.5, 0.92);
      }
    }
    colCtx.putImageData(img, 0, 0);
    var basaltColor = track(configureTexture(colC, true, 1, 1, maxAnisotropy));
    var basaltNormal = track(configureTexture(heightToNormalCanvas(height, S, 3.2), false, 1, 1, maxAnisotropy));
    var basaltRough = track(configureTexture(grayscaleCanvas(rough, S), false, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 15. WOVEN WOOL RUGS (512px)
  // =========================================================================
  {
    const S = 512;
    const fbm = createFBM(16, 3, 1701);
    const [rugLC, rugLCtx] = makeCanvas(S, S);
    const img = rugLCtx.createImageData(S, S);
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const weave = (Math.sin(x * 1.1) * Math.cos(y * 1.1) + 1) * 0.5;
        const n = fbm(x / S, y / S);
        const v = 216 + (n - 0.5) * 20 + (weave - 0.5) * 14;
        const i = y * S + x;
        const p = i * 4;
        img.data[p] = clampByte(v);
        img.data[p + 1] = clampByte(v - 6);
        img.data[p + 2] = clampByte(v - 16);
        img.data[p + 3] = 255;
        height[i] = weave * 0.5 + n * 0.5;
      }
    }
    rugLCtx.putImageData(img, 0, 0);
    rugLCtx.strokeStyle = 'rgba(66,62,56,0.52)';
    rugLCtx.lineWidth = 6;
    rugLCtx.strokeRect(24, 24, S - 48, S - 48);
    rugLCtx.lineWidth = 3.5;
    rugLCtx.beginPath();
    rugLCtx.moveTo(24, 172);
    rugLCtx.lineTo(S - 24, 172);
    rugLCtx.moveTo(24, 340);
    rugLCtx.lineTo(S - 24, 340);
    rugLCtx.moveTo(190, 24);
    rugLCtx.lineTo(190, S - 24);
    rugLCtx.moveTo(338, 24);
    rugLCtx.lineTo(338, S - 24);
    rugLCtx.stroke();
    var rugLivingColor = track(configureTexture(rugLC, true, 1, 1, maxAnisotropy));
    var rugLivingNormal = track(configureTexture(heightToNormalCanvas(height, S, 2.2), false, 2, 2, maxAnisotropy));

    const [rugBC, rugBCtx] = makeCanvas(S, S);
    rugBCtx.drawImage(rugLC, 0, 0);
    rugBCtx.fillStyle = 'rgba(182,176,166,0.72)';
    rugBCtx.fillRect(0, 0, S, S);
    rugBCtx.strokeStyle = 'rgba(92,88,82,0.34)';
    rugBCtx.lineWidth = 10;
    rugBCtx.strokeRect(20, 20, S - 40, S - 40);
    for (let y = 44; y < S - 36; y += 26) {
      rugBCtx.fillStyle = 'rgba(244,240,232,0.28)';
      rugBCtx.fillRect(36, y, S - 72, 6);
    }
    var rugBedColor = track(configureTexture(rugBC, true, 1, 1, maxAnisotropy));
  }

  // =========================================================================
  // 16. POOL WATER RIPPLE NORMAL MAP (256px seamless harmonic waves)
  // =========================================================================
  {
    const S = 256;
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const v = (y / S) * Math.PI * 2;
      for (let x = 0; x < S; x++) {
        const u = (x / S) * Math.PI * 2;
        height[y * S + x] =
          Math.sin(u * 2 + v * 1) * 0.35 +
          Math.cos(u * 3 - v * 2) * 0.28 +
          Math.sin(u * 1 - v * 4) * 0.22 +
          Math.cos(u * 5 + v * 3) * 0.15;
      }
    }
    var waterNormal = track(configureTexture(heightToNormalCanvas(height, S, 1.35), false, 3, 2, maxAnisotropy));
  }

  // =========================================================================
  // 17. FRAMED MINIMALIST ARTWORK CANVASES
  // =========================================================================
  const [a1, a1Ctx] = makeCanvas(256, 320);
  a1Ctx.fillStyle = '#efe9de';
  a1Ctx.fillRect(0, 0, 256, 320);
  a1Ctx.fillStyle = '#bf734f';
  a1Ctx.beginPath();
  a1Ctx.arc(128, 128, 66, 0, Math.PI * 2);
  a1Ctx.fill();
  a1Ctx.fillStyle = '#24272c';
  a1Ctx.fillRect(58, 198, 140, 72);
  a1Ctx.strokeStyle = '#efe9de';
  a1Ctx.lineWidth = 4;
  a1Ctx.beginPath();
  a1Ctx.arc(128, 198, 42, 0, Math.PI);
  a1Ctx.stroke();
  const art1 = track(configureTexture(a1, true, 1, 1, maxAnisotropy));

  const [a2, a2Ctx] = makeCanvas(320, 240);
  a2Ctx.fillStyle = '#e7e4dd';
  a2Ctx.fillRect(0, 0, 320, 240);
  a2Ctx.fillStyle = '#435855';
  a2Ctx.fillRect(28, 28, 130, 184);
  a2Ctx.fillStyle = '#cfb086';
  a2Ctx.beginPath();
  a2Ctx.arc(216, 132, 62, 0, Math.PI * 2);
  a2Ctx.fill();
  a2Ctx.strokeStyle = '#1f2328';
  a2Ctx.lineWidth = 6;
  a2Ctx.beginPath();
  a2Ctx.moveTo(100, 180);
  a2Ctx.lineTo(280, 62);
  a2Ctx.stroke();
  const art2 = track(configureTexture(a2, true, 1, 1, maxAnisotropy));

  const [a3, a3Ctx] = makeCanvas(256, 256);
  a3Ctx.fillStyle = '#292e33';
  a3Ctx.fillRect(0, 0, 256, 256);
  a3Ctx.fillStyle = '#e8dfd2';
  a3Ctx.fillRect(36, 36, 184, 92);
  a3Ctx.fillStyle = '#b48b63';
  a3Ctx.beginPath();
  a3Ctx.arc(128, 168, 52, Math.PI, 0);
  a3Ctx.fill();
  const art3 = track(configureTexture(a3, true, 1, 1, maxAnisotropy));

  // =========================================================================
  // 18. HIGH-CONTRAST MONOCRYSTALLINE SOLAR PANEL ARRAY
  // =========================================================================
  {
    const S = 256;
    const [solC, solCtx] = makeCanvas(S, S);
    const height = new Float32Array(S * S);
    solCtx.fillStyle = '#c4cbd4';
    solCtx.fillRect(0, 0, S, S);
    const cols = 4;
    const rows = 4;
    const cw = S / cols;
    const ch = S / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 2;
        const y = r * ch + 2;
        solCtx.fillStyle = '#101a2e';
        solCtx.fillRect(x, y, cw - 4, ch - 4);
        // Subtle wafer silver busbars
        solCtx.fillStyle = 'rgba(170,192,224,0.42)';
        solCtx.fillRect(x + cw * 0.28, y, 1, ch - 4);
        solCtx.fillRect(x + cw * 0.72, y, 1, ch - 4);
      }
    }
    for (let y = 0; y < S; y++) {
      const ly = y % ch;
      for (let x = 0; x < S; x++) {
        const lx = x % cw;
        height[y * S + x] = lx < 2 || ly < 2 || lx > cw - 2 || ly > ch - 2 ? 0.9 : 0.45;
      }
    }
    var solarColor = track(configureTexture(solC, true, 2, 1, maxAnisotropy));
    var solarNormal = track(configureTexture(heightToNormalCanvas(height, S, 2.0), false, 2, 1, maxAnisotropy));
  }

  // Soft Radial Contact Shadow Decal
  const [csC, csCtx] = makeCanvas(256, 256);
  const csGrad = csCtx.createRadialGradient(128, 128, 22, 128, 128, 120);
  csGrad.addColorStop(0, 'rgba(8,10,13,0.52)');
  csGrad.addColorStop(0.55, 'rgba(8,10,13,0.22)');
  csGrad.addColorStop(1, 'rgba(8,10,13,0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 256, 256);
  const contactShadow = track(configureTexture(csC, false, 1, 1, maxAnisotropy));
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  // Subtle Seamless Micro-AO / Architectural Crevice Map (for plaster/concrete/marble depth)
  const aoS = 256;
  const aoFbm = createFBM(6, 3, 9871);
  const aoData = new Float32Array(aoS * aoS);
  for (let y = 0; y < aoS; y++) {
    const v = y / aoS;
    const edgeV = Math.min(v, 1 - v);
    const edgeFade = Math.min(1, edgeV / 0.14);
    for (let x = 0; x < aoS; x++) {
      const u = x / aoS;
      const n = aoFbm(u, v);
      aoData[y * aoS + x] = 0.78 + 0.22 * (0.45 + 0.55 * n) * (0.86 + 0.14 * edgeFade);
    }
  }
  const surfaceAo = track(configureTexture(grayscaleCanvas(aoData, aoS), false, 1, 1, maxAnisotropy));
  surfaceAo.channel = 0;

  return {
    oakColor,
    oakNormal,
    oakRough,
    concreteColor,
    concreteNormal,
    concreteRough,
    travertineColor,
    travertineNormal,
    travertineRough,
    plasterColor,
    plasterNormal,
    plasterRough,
    cedarColor,
    cedarNormal,
    cedarRough,
    walnutColor,
    walnutNormal,
    walnutRough,
    marbleColor,
    marbleRough,
    tileColor,
    tileNormal,
    tileRough,
    poolTileColor,
    poolTileNormal,
    gravelColor,
    gravelNormal,
    boucleColor,
    boucleNormal,
    linenNormal,
    leatherColor,
    leatherNormal,
    metalBrushNormal,
    metalBrushRough,
    grassColor,
    grassNormal,
    barkColor,
    barkNormal,
    foliageColor,
    foliageNormal,
    leafSprigBroad,
    leafSprigOlive,
    leafSprigCypress,
    flowerClusterCoral,
    flowerClusterIvory,
    basaltColor,
    basaltNormal,
    basaltRough,
    rugLivingColor,
    rugLivingNormal,
    rugBedColor,
    waterNormal,
    art1,
    art2,
    art3,
    solarColor,
    solarNormal,
    contactShadow,
    surfaceAo,
    disposeAll: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
