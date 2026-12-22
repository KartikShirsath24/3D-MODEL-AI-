import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ArchitecturalMaterials } from './materials';

export function addDetailBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  receive = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

export function addRoundedBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  radius: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  cast = true,
  receive = true
): THREE.Mesh {
  const r = Math.min(radius, Math.min(w, h, d) * 0.42);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

/**
 * Multi-layered luxury curtain wall with deep anodized bronze sill/header,
 * sliding track offset panels, horizontal transom bar, slim vertical mullions,
 * door pull handles, and optional sheer linen floor-to-ceiling drapes.
 */
export function addDetailedGlassWall(
  parent: THREE.Object3D,
  glazingList: THREE.Object3D[],
  m: ArchitecturalMaterials,
  opts: {
    axis: 'x' | 'z';
    pos: number;
    start: number;
    end: number;
    yBottom: number;
    height: number;
    mullions: number;
    withHandles?: boolean;
    withTransom?: boolean;
    withCurtains?: boolean;
  }
) {
  const g = new THREE.Group();
  const len = opts.end - opts.start;
  const mid = (opts.start + opts.end) / 2;
  const yMid = opts.yBottom + opts.height / 2;
  const frameT = 0.085;
  const frameD = 0.18;
  const glassT = 0.022;
  const transomY = opts.yBottom + opts.height * 0.78;
  const addTransom = Boolean(opts.withTransom && opts.height >= 2.6);

  if (opts.axis === 'x') {
    // Deep recessed outer casing + sill drip lip
    addDetailBox(g, len, frameT, frameD, m.bronzeMetal, mid, opts.yBottom + frameT / 2, opts.pos);
    addDetailBox(g, len + 0.08, 0.03, frameD + 0.08, m.bronzeMetal, mid, opts.yBottom + 0.015, opts.pos + 0.02);
    addDetailBox(g, len, frameT + 0.02, frameD, m.bronzeMetal, mid, opts.yBottom + opts.height - (frameT + 0.02) / 2, opts.pos);

    if (addTransom) {
      addDetailBox(g, len - 0.08, 0.045, 0.09, m.bronzeMetal, mid, transomY, opts.pos);
    }

    // Offset sliding panes for realistic glass overlap shadows & reflections
    const bayW = len / opts.mullions;
    for (let i = 0; i < opts.mullions; i++) {
      const bx = opts.start + (i + 0.5) * bayW;
      const trackOffset = i % 2 === 0 ? 0.022 : -0.022;
      const pane = addDetailBox(
        g,
        bayW - 0.04,
        opts.height - frameT * 2,
        glassT,
        m.glass,
        bx,
        yMid,
        opts.pos + trackOffset,
        false,
        false
      );
      pane.renderOrder = 3;

      // Inner slim sliding stile rails
      addDetailBox(g, 0.032, opts.height - frameT * 2, 0.042, m.matteBlackSteel, bx - bayW / 2 + 0.03, yMid, opts.pos + trackOffset);
      addDetailBox(g, 0.032, opts.height - frameT * 2, 0.042, m.matteBlackSteel, bx + bayW / 2 - 0.03, yMid, opts.pos + trackOffset);

      if (opts.withHandles && i === Math.floor(opts.mullions / 2)) {
        addDetailBox(g, 0.018, 0.42, 0.035, m.brushedBrass, bx - bayW / 2 + 0.14, opts.yBottom + 1.08, opts.pos + trackOffset + 0.045);
        addDetailBox(g, 0.018, 0.42, 0.035, m.brushedBrass, bx - bayW / 2 + 0.14, opts.yBottom + 1.08, opts.pos + trackOffset - 0.045);
      }
    }

    for (let i = 0; i <= opts.mullions; i++) {
      const mx = opts.start + i * bayW;
      const isEnd = i === 0 || i === opts.mullions;
      addDetailBox(g, isEnd ? 0.085 : 0.055, opts.height, frameD - 0.02, m.bronzeMetal, mx, yMid, opts.pos);
    }

    // Pleated sheer architectural curtains framing both interior edges
    if (opts.withCurtains && len >= 3.0) {
      const curtainMat = m.linenOat;
      const folds = 6;
      for (const side of [-1, 1]) {
        const edgeX = side < 0 ? opts.start + 0.36 : opts.end - 0.36;
        for (let f = 0; f < folds; f++) {
          const fx = edgeX + side * (f - 2.5) * 0.075;
          const fz = opts.pos - 0.24 + (f % 2 === 0 ? 0.04 : -0.04);
          const col = new THREE.Mesh(
            new THREE.CylinderGeometry(0.042, 0.046, opts.height - 0.1, 8),
            curtainMat
          );
          col.position.set(fx, yMid, fz);
          col.castShadow = true;
          col.receiveShadow = true;
          g.add(col);
        }
      }
    }
  } else {
    addDetailBox(g, frameD, frameT, len, m.bronzeMetal, opts.pos, opts.yBottom + frameT / 2, mid);
    addDetailBox(g, frameD + 0.08, 0.03, len + 0.08, m.bronzeMetal, opts.pos, opts.yBottom + 0.015, mid);
    addDetailBox(g, frameD, frameT + 0.02, len, m.bronzeMetal, opts.pos, opts.yBottom + opts.height - (frameT + 0.02) / 2, mid);

    if (addTransom) {
      addDetailBox(g, 0.09, 0.045, len - 0.08, m.bronzeMetal, opts.pos, transomY, mid);
    }

    const bayD = len / opts.mullions;
    for (let i = 0; i < opts.mullions; i++) {
      const bz = opts.start + (i + 0.5) * bayD;
      const trackOffset = i % 2 === 0 ? 0.02 : -0.02;
      const pane = addDetailBox(
        g,
        glassT,
        opts.height - frameT * 2,
        bayD - 0.04,
        m.glass,
        opts.pos + trackOffset,
        yMid,
        bz,
        false,
        false
      );
      pane.renderOrder = 3;
      addDetailBox(g, 0.042, opts.height - frameT * 2, 0.032, m.matteBlackSteel, opts.pos + trackOffset, yMid, bz - bayD / 2 + 0.03);
      addDetailBox(g, 0.042, opts.height - frameT * 2, 0.032, m.matteBlackSteel, opts.pos + trackOffset, yMid, bz + bayD / 2 - 0.03);
    }

    for (let i = 0; i <= opts.mullions; i++) {
      const mz = opts.start + i * bayD;
      const isEnd = i === 0 || i === opts.mullions;
      addDetailBox(g, frameD - 0.02, opts.height, isEnd ? 0.085 : 0.055, m.bronzeMetal, opts.pos, yMid, mz);
    }
  }

  parent.add(g);
  glazingList.push(g);
}

/**
 * Framed architectural vertical cedar brise-soleil louver screen.
 */
export function addLouverScreen(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  opts: {
    axis: 'x' | 'z';
    x: number;
    yBottom: number;
    z: number;
    length: number;
    height: number;
    spacing?: number;
  }
) {
  const g = new THREE.Group();
  const spacing = opts.spacing ?? 0.16;
  const count = Math.max(3, Math.floor(opts.length / spacing));
  const midY = opts.yBottom + opts.height / 2;
  g.position.set(opts.x, 0, opts.z);

  if (opts.axis === 'x') {
    addDetailBox(g, opts.length, 0.06, 0.1, m.matteBlackSteel, 0, opts.yBottom + 0.03, 0);
    addDetailBox(g, opts.length, 0.06, 0.1, m.matteBlackSteel, 0, opts.yBottom + opts.height - 0.03, 0);
    addDetailBox(g, 0.06, opts.height, 0.1, m.matteBlackSteel, -opts.length / 2, midY, 0);
    addDetailBox(g, 0.06, opts.height, 0.1, m.matteBlackSteel, opts.length / 2, midY, 0);
    for (let i = 1; i < count; i++) {
      const lx = -opts.length / 2 + (i * opts.length) / count;
      const slat = addDetailBox(g, 0.038, opts.height - 0.1, 0.11, m.cedar, lx, midY, 0);
      slat.rotation.y = 0.28;
    }
  } else {
    addDetailBox(g, 0.1, 0.06, opts.length, m.matteBlackSteel, 0, opts.yBottom + 0.03, 0);
    addDetailBox(g, 0.1, 0.06, opts.length, m.matteBlackSteel, 0, opts.yBottom + opts.height - 0.03, 0);
    addDetailBox(g, 0.1, opts.height, 0.06, m.matteBlackSteel, 0, midY, -opts.length / 2);
    addDetailBox(g, 0.1, opts.height, 0.06, m.matteBlackSteel, 0, midY, opts.length / 2);
    for (let i = 1; i < count; i++) {
      const lz = -opts.length / 2 + (i * opts.length) / count;
      const slat = addDetailBox(g, 0.11, opts.height - 0.1, 0.038, m.cedar, 0, midY, lz);
      slat.rotation.y = 0.28;
    }
  }

  parent.add(g);
}

/**
 * Architectural steel & cedar rafter pergola with warm recessed linear LED strip.
 */
export function addArchitecturalPergola(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  opts: {
    x: number;
    yBottom: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    rafters?: number;
  }
) {
  const g = new THREE.Group();
  g.position.set(opts.x, opts.yBottom, opts.z);
  const { width: w, depth: d, height: h } = opts;
  const hw = w / 2;
  const hd = d / 2;

  // Slim matte-black steel corner columns w/ base anchor plates
  for (const [cx, cz] of [
    [-hw + 0.09, hd - 0.09],
    [hw - 0.09, hd - 0.09],
    [-hw + 0.09, -hd + 0.09],
    [hw - 0.09, -hd + 0.09],
  ]) {
    addDetailBox(g, 0.12, h, 0.12, m.matteBlackSteel, cx, h / 2, cz);
    addDetailBox(g, 0.22, 0.03, 0.22, m.matteBlackSteel, cx, 0.015, cz);
  }

  // Deep perimeter fascia frame
  addDetailBox(g, w, 0.22, 0.12, m.bronzeMetal, 0, h + 0.02, hd - 0.06);
  addDetailBox(g, w, 0.22, 0.12, m.bronzeMetal, 0, h + 0.02, -hd + 0.06);
  addDetailBox(g, 0.12, 0.22, d, m.bronzeMetal, -hw + 0.06, h + 0.02, 0);
  addDetailBox(g, 0.12, 0.22, d, m.bronzeMetal, hw - 0.06, h + 0.02, 0);

  // Subtle recessed warm LED soffit wash bar inside front fascia
  addDetailBox(g, w - 0.4, 0.02, 0.035, m.emissiveWarm, 0, h - 0.08, hd - 0.12, false, false);

  // Closely spaced cedar rafters casting dramatic linear stripes
  const count = opts.rafters ?? Math.max(8, Math.round(w / 0.34));
  for (let i = 1; i < count; i++) {
    const rx = -hw + 0.12 + (i * (w - 0.24)) / count;
    addDetailBox(g, 0.065, 0.15, d - 0.16, m.cedar, rx, h + 0.01, 0);
  }

  parent.add(g);
}

/**
 * Architectural up-down cylindrical exterior wall sconce.
 */
export function addWallSconce(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  x: number,
  y: number,
  z: number,
  normalAxis: 'px' | 'nx' | 'pz' | 'nz' = 'pz'
) {
  const g = new THREE.Group();
  const offset = 0.08;
  const px = normalAxis === 'px' ? offset : normalAxis === 'nx' ? -offset : 0;
  const pz = normalAxis === 'pz' ? offset : normalAxis === 'nz' ? -offset : 0;
  g.position.set(x + px, y, z + pz);

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.28, 12),
    m.matteBlackSteel
  );
  body.castShadow = true;
  g.add(body);

  const topLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.038, 0.022, 12),
    m.emissiveWarm
  );
  topLens.position.y = 0.142;
  g.add(topLens);

  const botLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.038, 0.022, 12),
    m.emissiveWarm
  );
  botLens.position.y = -0.142;
  g.add(botLens);

  parent.add(g);
}

/**
 * Frameless architectural glass balustrade with aluminum shoe rail,
 * vertical spigot clamps, and warm oak or bronze top handrail.
 */
export function addGlassBalustrade(
  parent: THREE.Object3D,
  glazingList: THREE.Object3D[],
  m: ArchitecturalMaterials,
  opts: {
    axis: 'x' | 'z';
    x: number;
    yBottom: number;
    z: number;
    length: number;
    height?: number;
  }
) {
  const h = opts.height ?? 1.04;
  const g = new THREE.Group();
  g.position.set(opts.x, opts.yBottom, opts.z);
  const panels = Math.max(2, Math.round(opts.length / 1.4));

  if (opts.axis === 'x') {
    addDetailBox(g, opts.length, 0.06, 0.065, m.bronzeMetal, 0, 0.03, 0);
    addDetailBox(g, opts.length, 0.038, 0.055, m.oakFurniture, 0, h, 0);
    const pane = addDetailBox(g, opts.length - 0.04, h - 0.08, 0.02, m.glassRailing, 0, h / 2 + 0.02, 0, false, false);
    pane.renderOrder = 2;
    glazingList.push(pane);
    for (let i = 0; i <= panels; i++) {
      const px = -opts.length / 2 + (i * opts.length) / panels;
      addDetailBox(g, 0.03, 0.16, 0.085, m.matteBlackSteel, px, 0.09, 0);
      if (i > 0 && i < panels) {
        addDetailBox(g, 0.015, h - 0.08, 0.035, m.bronzeMetal, px, h / 2 + 0.02, 0);
      }
    }
  } else {
    addDetailBox(g, 0.065, 0.06, opts.length, m.bronzeMetal, 0, 0.03, 0);
    addDetailBox(g, 0.055, 0.038, opts.length, m.oakFurniture, 0, h, 0);
    const pane = addDetailBox(g, 0.02, h - 0.08, opts.length - 0.04, m.glassRailing, 0, h / 2 + 0.02, 0, false, false);
    pane.renderOrder = 2;
    glazingList.push(pane);
    for (let i = 0; i <= panels; i++) {
      const pz = -opts.length / 2 + (i * opts.length) / panels;
      addDetailBox(g, 0.085, 0.16, 0.03, m.matteBlackSteel, 0, 0.09, pz);
      if (i > 0 && i < panels) {
        addDetailBox(g, 0.035, h - 0.08, 0.015, m.bronzeMetal, 0, h / 2 + 0.02, pz);
      }
    }
  }

  parent.add(g);
}

/**
 * Floating timber staircase with twin steel stringers, LED step glow strips,
 * frameless glass guardrail, and continuous oak handrail.
 */
export function addLuxuryStaircase(
  parent: THREE.Object3D,
  glazingList: THREE.Object3D[],
  m: ArchitecturalMaterials,
  opts: {
    startX: number;
    startY: number;
    endY: number;
    z: number;
    runLength?: number;
    width?: number;
  }
) {
  const g = new THREE.Group();
  const runLength = opts.runLength ?? 3.4;
  const width = opts.width ?? 1.18;
  const steps = 16;
  const totalRise = opts.endY - opts.startY;
  const rise = totalRise / steps;
  const treadDepth = runLength / steps;
  const diag = Math.hypot(runLength, totalRise);
  const angle = Math.atan2(totalRise, runLength);

  for (let i = 0; i < steps; i++) {
    const tx = opts.startX + (i + 0.5) * treadDepth;
    const ty = opts.startY + (i + 1) * rise - 0.035;
    addRoundedBox(g, treadDepth + 0.055, 0.068, width, 0.012, m.oakFurniture, tx, ty, opts.z);
    // Warm recessed LED strip beneath nosing
    if (i % 2 === 0) {
      addDetailBox(g, 0.02, 0.012, width * 0.78, m.emissiveWarm, tx - treadDepth / 2 + 0.01, ty - 0.036, opts.z, false, false);
    }
  }

  // Twin slim steel mono-stringers
  for (const sz of [opts.z - width * 0.28, opts.z + width * 0.28]) {
    const sp = addDetailBox(
      g,
      diag,
      0.13,
      0.065,
      m.matteBlackSteel,
      opts.startX + runLength / 2,
      (opts.startY + opts.endY) / 2 - 0.14,
      sz
    );
    sp.rotation.z = angle;
  }

  // Diagonal frameless glass guardrail + oak handrail on front side
  const railZ = opts.z + width / 2 + 0.03;
  const glassRail = addDetailBox(
    g,
    diag,
    0.92,
    0.02,
    m.glassRailing,
    opts.startX + runLength / 2,
    (opts.startY + opts.endY) / 2 + 0.44,
    railZ,
    false,
    false
  );
  glassRail.rotation.z = angle;
  glassRail.renderOrder = 2;
  glazingList.push(glassRail);

  const handRail = addDetailBox(
    g,
    diag + 0.1,
    0.045,
    0.055,
    m.oakFurniture,
    opts.startX + runLength / 2,
    (opts.startY + opts.endY) / 2 + 0.91,
    railZ
  );
  handRail.rotation.z = angle;

  parent.add(g);
}

/**
 * Vertical walnut slat accent wall panel for living rooms, dining walls, and primary suites.
 */
export function addWoodSlatFeatureWall(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  opts: {
    axis: 'x' | 'z';
    x: number;
    yBottom: number;
    z: number;
    length: number;
    height: number;
  }
) {
  const g = new THREE.Group();
  g.position.set(opts.x, opts.yBottom, opts.z);
  const midY = opts.height / 2;
  const count = Math.max(8, Math.round(opts.length / 0.12));

  if (opts.axis === 'x') {
    addDetailBox(g, opts.length, opts.height, 0.024, m.matteBlackSteel, 0, midY, 0, false, true);
    for (let i = 0; i < count; i++) {
      const sx = -opts.length / 2 + 0.05 + (i * (opts.length - 0.1)) / Math.max(1, count - 1);
      addDetailBox(g, 0.046, opts.height - 0.04, 0.042, m.walnut, sx, midY, 0.026, false, true);
    }
  } else {
    addDetailBox(g, 0.024, opts.height, opts.length, m.matteBlackSteel, 0, midY, 0, false, true);
    for (let i = 0; i < count; i++) {
      const sz = -opts.length / 2 + 0.05 + (i * (opts.length - 0.1)) / Math.max(1, count - 1);
      addDetailBox(g, 0.042, opts.height - 0.04, 0.046, m.walnut, 0.026, midY, sz, false, true);
    }
  }

  parent.add(g);
}

/**
 * Subtle warm recessed ceiling / soffit downlight discs.
 */
export function addSoffitDownlights(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  positions: Array<[number, number, number]>
) {
  for (const [lx, ly, lz] of positions) {
    const trim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.018, 14),
      m.matteBlackSteel
    );
    trim.position.set(lx, ly, lz);
    parent.add(trim);
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.058, 0.02, 14),
      m.emissiveWarm
    );
    lens.position.set(lx, ly - 0.004, lz);
    parent.add(lens);
  }
}

/**
 * Sculpted landscaped planter bed with stone coping, dark mulch soil,
 * river boulders, and layered organic shrub foliage.
 */
export function addHedgeBed(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  x: number,
  z: number,
  w: number,
  d: number,
  seed = 1
) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  // Architectural stone curbing
  addDetailBox(g, w, 0.24, d, m.concrete, 0, 0.12, 0);
  // Dark mulch bed recessed slightly
  addDetailBox(g, w - 0.18, 0.06, d - 0.18, m.soil, 0, 0.23, 0, false, true);

  // Organic layered boxwood & ornamental grass tufts
  const isLongX = w >= d;
  const span = isLongX ? w - 0.55 : d - 0.55;
  const count = Math.max(2, Math.round(span / 0.72));
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : -0.5 + i / (count - 1);
    const px = isLongX ? t * span : ((i % 2) * 2 - 1) * (w * 0.12);
    const pz = isLongX ? ((i % 2) * 2 - 1) * (d * 0.12) : t * span;
    const r = 0.34 + ((i + seed) % 3) * 0.08;
    const shrubMat = m.foliage.clone();
    shrubMat.color.offsetHSL(((i + seed) % 3 - 1) * 0.02, 0, ((i % 2) * 0.04) - 0.01);
    const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), shrubMat);
    shrub.position.set(px, 0.24 + r * 0.62, pz);
    shrub.scale.set(1.05, 0.76, 1.02);
    shrub.castShadow = true;
    shrub.receiveShadow = true;
    g.add(shrub);
  }

  // Accent architectural river boulders
  for (let b = 0; b < 2; b++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + b * 0.05, 0), m.plasterDark);
    rock.position.set((b === 0 ? -1 : 1) * w * 0.28, 0.26, (b === 0 ? 1 : -1) * d * 0.22);
    rock.scale.set(1.25, 0.65, 1.0);
    rock.castShadow = true;
    g.add(rock);
  }

  parent.add(g);
}

/**
 * Outdoor sunken-feel travertine fire-pit with glowing embers and wrap-around teak lounge sofas.
 */
export function addOutdoorFirePitLounge(
  parent: THREE.Object3D,
  furnitureList: THREE.Object3D[],
  m: ArchitecturalMaterials,
  x: number,
  y: number,
  z: number
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);

  // Low honed travertine fire table
  addRoundedBox(g, 1.32, 0.36, 1.32, 0.04, m.travertine, 0, 0.18, 0);
  addDetailBox(g, 0.72, 0.08, 0.72, m.matteBlackSteel, 0, 0.35, 0);
  addDetailBox(g, 0.54, 0.09, 0.54, m.emissiveFire, 0, 0.37, 0, false, false);

  // Two opposing low-slung teak & boucle outdoor sofas
  for (const side of [-1, 1]) {
    const sg = new THREE.Group();
    sg.position.set(0, 0, side * 1.48);
    sg.rotation.y = side > 0 ? Math.PI : 0;
    addDetailBox(sg, 2.1, 0.12, 0.84, m.oakFurniture, 0, 0.12, 0);
    addRoundedBox(sg, 1.98, 0.2, 0.78, 0.045, m.linenWhite, 0, 0.28, 0.02);
    addRoundedBox(sg, 2.02, 0.34, 0.16, 0.045, m.linenWhite, 0, 0.5, -0.32);
    addDetailBox(sg, 0.09, 0.42, 0.82, m.oakFurniture, -1.03, 0.3, 0);
    addDetailBox(sg, 0.09, 0.42, 0.82, m.oakFurniture, 1.03, 0.3, 0);
    const p1 = addRoundedBox(sg, 0.36, 0.32, 0.11, 0.04, m.sofaPillowAccent, -0.68, 0.48, -0.14);
    p1.rotation.y = 0.28;
    p1.rotation.x = -0.18;
    const p2 = addRoundedBox(sg, 0.36, 0.32, 0.11, 0.04, m.sofaPillowSage, 0.68, 0.48, -0.14);
    p2.rotation.y = -0.28;
    p2.rotation.x = -0.18;
    g.add(sg);
  }

  parent.add(g);
  furnitureList.push(g);
}

/**
 * Brushed stainless steel swimming pool entry ladder.
 */
export function addPoolLadder(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  x: number,
  y: number,
  z: number
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  for (const dx of [-0.26, 0.26]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.92, 10), m.chrome);
    post.position.set(dx, 0.28, 0);
    g.add(post);
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 10), m.chrome);
    topBar.rotation.x = Math.PI / 2;
    topBar.position.set(dx, 0.72, -0.2);
    g.add(topBar);
    const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 10), m.chrome);
    drop.position.set(dx, 0.56, -0.4);
    g.add(drop);
  }
  parent.add(g);
}

/**
 * Sleek modern parked electric SUV for front arrival driveway realism.
 */
export function addParkedSUV(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  x: number,
  z: number,
  yaw = 0
) {
  const g = new THREE.Group();
  g.position.set(x, 0.04, z);
  g.rotation.y = yaw;

  const paintMat = m.plasterDark.clone();
  paintMat.color.setHex(0x282d35);
  paintMat.roughness = 0.28;
  paintMat.metalness = 0.65;

  // Lower sculpted body
  addRoundedBox(g, 1.98, 0.62, 4.55, 0.14, paintMat, 0, 0.68, 0);
  // Cabin greenhouse
  addRoundedBox(g, 1.72, 0.56, 2.52, 0.16, paintMat, 0, 1.24, -0.22);
  // Wrap-around dark tinted windows
  addRoundedBox(g, 1.74, 0.4, 2.28, 0.08, m.tvScreen, 0, 1.23, -0.22, false, false);
  // Panoramic glass roof
  addDetailBox(g, 1.38, 0.03, 1.8, m.tvScreen, 0, 1.525, -0.22, false, false);
  // LED headlight bar & taillight bar
  addDetailBox(g, 1.56, 0.06, 0.04, m.emissiveWarm, 0, 0.78, 2.26, false, false);
  addDetailBox(g, 1.62, 0.055, 0.04, m.emissiveFire, 0, 0.86, -2.26, false, false);

  // 4 alloy wheels + tires
  for (const [wx, wz] of [
    [-0.96, 1.38],
    [0.96, 1.38],
    [-0.96, -1.38],
    [0.96, -1.38],
  ]) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.26, 20), m.matteBlackSteel);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, 0.37, wz);
    tire.castShadow = true;
    g.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.275, 16), m.chrome);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, 0.37, wz);
    g.add(rim);
  }

  parent.add(g);
}

/**
 * Signature luxury interior focal point (Image 2 reference):
 * Backlit Calacatta marble TV wall flanked by vertical fluted walnut slat panels,
 * glowing vertical warm LED cove seams, slim wall-mounted OLED TV,
 * and floating two-tone ivory & walnut media credenza with warm under-glow strip.
 */
export function addBacklitMarbleTvWall(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  opts: {
    axis: 'x' | 'z';
    x: number;
    yBottom: number;
    z: number;
    width: number;
    height: number;
    facingPositive?: boolean;
  }
) {
  const g = new THREE.Group();
  g.position.set(opts.x, opts.yBottom, opts.z);
  const sign = opts.facingPositive === false ? -1 : 1;
  if (opts.axis === 'z') {
    g.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
  } else if (sign < 0) {
    g.rotation.y = Math.PI;
  }

  const w = Math.max(2.6, opts.width);
  const h = opts.height;
  const marbleW = w * 0.56;
  const wingW = (w - marbleW) / 2;

  // Center luminous Calacatta marble slab
  addDetailBox(g, marbleW, h, 0.055, m.marble, 0, h / 2, 0.03, false, true);

  // Subtle recessed dark backing behind side fluted walnut wings
  for (const side of [-1, 1]) {
    const cx = side * (marbleW / 2 + wingW / 2);
    addDetailBox(g, wingW, h, 0.025, m.matteBlackSteel, cx, h / 2, 0.012, false, true);
    const slats = Math.max(4, Math.round(wingW / 0.1));
    for (let i = 0; i < slats; i++) {
      const sx = cx - wingW / 2 + 0.04 + (i * (wingW - 0.08)) / Math.max(1, slats - 1);
      addDetailBox(g, 0.044, h - 0.04, 0.048, m.walnut, sx, h / 2, 0.035, false, true);
    }
    // Vertical glowing warm LED cove seam washing across the marble edge!
    addDetailBox(g, 0.028, h - 0.12, 0.032, m.emissiveWarm, side * (marbleW / 2 + 0.01), h / 2, 0.05, false, false);
  }

  // Ultra-slim wall-mounted OLED TV centered on marble slab
  const tvW = Math.min(1.78, marbleW * 0.82);
  const tvH = tvW * 0.56;
  addDetailBox(g, tvW + 0.05, tvH + 0.05, 0.035, m.matteBlackSteel, 0, Math.min(1.62, h * 0.54), 0.075);
  addDetailBox(g, tvW, tvH, 0.012, m.tvScreen, 0, Math.min(1.62, h * 0.54), 0.095, false, false);

  // Floating two-tone ivory & walnut media credenza with under-cabinet LED floor wash
  const consoleW = Math.min(w * 0.88, 2.85);
  addRoundedBox(g, consoleW, 0.34, 0.42, 0.018, m.linenWhite, 0, 0.48, 0.25);
  // Warm walnut drawer front inlay on right/bottom accent
  addRoundedBox(g, consoleW * 0.52, 0.24, 0.03, 0.008, m.walnut, consoleW * 0.18, 0.48, 0.46);
  // Warm under-console LED glow bar
  addDetailBox(g, consoleW - 0.18, 0.022, 0.04, m.emissiveWarm, 0, 0.3, 0.34, false, false);
  // Styled ceramic vessel & stacked art books
  addDetailBox(g, 0.32, 0.04, 0.22, m.ceramicDark, -consoleW * 0.34, 0.67, 0.26);
  addDetailBox(g, 0.26, 0.035, 0.18, m.linenOat, -consoleW * 0.34, 0.708, 0.26);
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.078, 0.2, 16), m.ceramicCream);
  vase.position.set(consoleW * 0.32, 0.75, 0.24);
  g.add(vase);

  parent.add(g);
}

/**
 * Architectural perimeter false-ceiling cove frame with warm hidden LED wash strips
 * and slim black pin-spot downlights around the room ceiling edge.
 */
export function addCoveCeilingFrame(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  w: number,
  d: number,
  ceilY: number
) {
  const g = new THREE.Group();
  const band = Math.min(0.46, Math.min(w, d) * 0.14);
  const h = 0.11;
  const y = ceilY - h / 2;

  // Perimeter dropped plaster soffit ring
  addDetailBox(g, w, h, band, m.linenWhite, 0, y, -d / 2 + band / 2, false, true);
  addDetailBox(g, w, h, band, m.linenWhite, 0, y, d / 2 - band / 2, false, true);
  addDetailBox(g, band, h, d - band * 2, m.linenWhite, -w / 2 + band / 2, y, 0, false, true);
  addDetailBox(g, band, h, d - band * 2, m.linenWhite, w / 2 - band / 2, y, 0, false, true);

  // Inner glowing LED cove ribbon tucked cleanly inside soffit step
  const iw = w - band * 2;
  const id = d - band * 2;
  const ly = ceilY - 0.04;
  addDetailBox(g, iw, 0.025, 0.03, m.emissiveWarm, 0, ly, -id / 2, false, false);
  addDetailBox(g, iw, 0.025, 0.03, m.emissiveWarm, 0, ly, id / 2, false, false);
  addDetailBox(g, 0.03, 0.025, id, m.emissiveWarm, -iw / 2, ly, 0, false, false);
  addDetailBox(g, 0.03, 0.025, id, m.emissiveWarm, iw / 2, ly, 0, false, false);

  parent.add(g);
}

/**
 * Generates a crisp procedural multi-story facade window-grid CanvasTexture
 * with realistic mullions, recessed glazing, curtains/blinds variation, and spandrel bands.
 * Tiled cleanly in world space (1 tile = cols*3.0m wide x rows*3.2m tall).
 */
export function createFacadeGridTexture(opts: {
  cols: number;
  rows: number;
  wallHex: string;
  spandrelHex: string;
  glassHex: string;
  litRatio?: number;
  seed?: number;
  anisotropy?: number;
}): THREE.CanvasTexture {
  const cw = 512;
  const ch = 512;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = opts.wallHex;
  ctx.fillRect(0, 0, cw, ch);

  const cellW = cw / opts.cols;
  const cellH = ch / opts.rows;
  const litRatio = opts.litRatio ?? 0.2;
  let rng = (opts.seed ?? 1) * 9301 + 49297;
  const rand = () => {
    rng = (rng * 16807) % 2147483647;
    return (rng - 1) / 2147483646;
  };

  for (let r = 0; r < opts.rows; r++) {
    const ry = r * cellH;
    // Recessed horizontal spandrel shadow band per floor
    ctx.fillStyle = opts.spandrelHex;
    ctx.fillRect(0, ry + cellH * 0.72, cw, cellH * 0.22);

    // Crisp horizontal slab ledge highlight
    ctx.fillStyle = opts.wallHex;
    ctx.fillRect(0, ry + cellH * 0.9, cw, cellH * 0.1);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, ry + cellH * 0.98, cw, Math.max(1, cellH * 0.03));

    for (let c = 0; c < opts.cols; c++) {
      const cx = c * cellW;
      const padX = cellW * 0.14;
      const winW = cellW - padX * 2;
      const winH = cellH * 0.62;
      const wy = ry + cellH * 0.08;

      // Recessed window reveal shadow
      ctx.fillStyle = 'rgba(18, 20, 24, 0.45)';
      ctx.fillRect(cx + padX - 2, wy - 2, winW + 4, winH + 4);

      const isLit = rand() < litRatio;
      if (isLit) {
        const g = ctx.createLinearGradient(0, wy, 0, wy + winH);
        g.addColorStop(0, '#f0dcba');
        g.addColorStop(1, '#c9ab7a');
        ctx.fillStyle = g;
      } else {
        const g = ctx.createLinearGradient(0, wy, 0, wy + winH);
        g.addColorStop(0, '#4f687d');
        g.addColorStop(0.52, opts.glassHex);
        g.addColorStop(1, '#1d2730');
        ctx.fillStyle = g;
      }
      ctx.fillRect(cx + padX, wy, winW, winH);

      // Subtle sheer blind on ~35% of unlit windows for photorealistic depth
      if (!isLit && rand() < 0.35) {
        ctx.fillStyle = 'rgba(220, 218, 212, 0.22)';
        ctx.fillRect(cx + padX + 2, wy + 2, winW - 4, winH * (0.28 + rand() * 0.25));
      }

      // Slim dark center mullion & transom bars
      ctx.fillStyle = 'rgba(18, 22, 26, 0.85)';
      ctx.fillRect(cx + padX + winW * 0.5 - 1.2, wy, 2.4, winH);
      ctx.fillRect(cx + padX, wy + winH * 0.6, winW, 1.8);

      // Subtle glass balcony rail bar across lower third
      ctx.fillStyle = 'rgba(235, 240, 245, 0.42)';
      ctx.fillRect(cx + padX - 1, wy + winH * 0.66, winW + 2, 2.2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = opts.anisotropy ?? 8;
  tex.needsUpdate = true;
  return tex;
}

/** Helper to tile a BoxGeometry's side faces strictly to physical meters (no stretched windows!) */
function applyFacadeBoxUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number, tileW: number, tileH: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, 0, 0);
    } else if (nx > 0.5) {
      const u = (pos.getZ(i) + d / 2) / tileW;
      const v = (pos.getY(i) + h / 2) / tileH;
      uv.setXY(i, u, v);
    } else {
      const u = (pos.getX(i) + w / 2) / tileW;
      const v = (pos.getY(i) + h / 2) / tileH;
      uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
}

/** Multi-puff organic architectural street tree with trunk flare & soil curb grate */
function addUrbanStreetTree(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  x: number,
  z: number,
  seed: number,
  groundY = 0.12
) {
  const tg = new THREE.Group();
  tg.position.set(x, groundY, z);

  // Recessed square dark soil tree grate set into sidewalk
  addDetailBox(tg, 1.5, 0.03, 1.5, m.soil, 0, 0.015, 0, false, true);
  addDetailBox(tg, 1.62, 0.038, 0.08, m.concrete, 0, 0.019, 0.77, false, true);
  addDetailBox(tg, 1.62, 0.038, 0.08, m.concrete, 0, 0.019, -0.77, false, true);
  addDetailBox(tg, 0.08, 0.038, 1.46, m.concrete, 0.77, 0.019, 0, false, true);
  addDetailBox(tg, 0.08, 0.038, 1.46, m.concrete, -0.77, 0.019, 0, false, true);

  const h = 4.6 + (seed % 3) * 0.85;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.21, h * 0.56, 8),
    m.trunk
  );
  trunk.position.set(0, h * 0.28, 0);
  trunk.castShadow = true;
  tg.add(trunk);

  // Forked secondary limbs for organic silhouette
  for (let b = 0; b < 3; b++) {
    const ba = (b * Math.PI * 2) / 3 + seed * 0.7;
    const limb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.08, 1.25, 6),
      m.trunk
    );
    limb.position.set(Math.cos(ba) * 0.32, h * 0.54, Math.sin(ba) * 0.32);
    limb.rotation.z = -Math.cos(ba) * 0.52;
    limb.rotation.x = Math.sin(ba) * 0.52;
    tg.add(limb);
  }

  // Multi-cluster layered canopy puffs
  const puffs: Array<[number, number, number, number]> = [
    [0, h * 0.78, 0, 1.45],
    [0.95, h * 0.66, 0.55, 1.02],
    [-0.92, h * 0.69, 0.62, 0.98],
    [0.65, h * 0.71, -0.88, 1.04],
    [-0.78, h * 0.64, -0.72, 0.92],
  ];
  for (let i = 0; i < puffs.length; i++) {
    const [px, py, pz, r] = puffs[i];
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m.foliage);
    puff.scale.set(1.08, 0.78, 1.02);
    puff.position.set(px, py, pz);
    puff.rotation.set(seed * 0.3 + i, i * 1.1, seed * 0.2);
    puff.castShadow = true;
    puff.receiveShadow = true;
    tg.add(puff);
  }

  parent.add(tg);
}

/** Tapered contemporary urban LED streetlamp */
function addStreetLamp(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  x: number,
  z: number,
  rotY: number,
  groundY = 0.12
) {
  const g = new THREE.Group();
  g.position.set(x, groundY, z);
  g.rotation.y = rotY;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.095, 5.4, 8), m.matteBlackSteel);
  pole.position.y = 2.7;
  pole.castShadow = true;
  g.add(pole);
  addDetailBox(g, 0.1, 0.08, 1.15, m.matteBlackSteel, 0, 5.38, 0.52);
  addDetailBox(g, 0.16, 0.04, 0.42, m.emissiveWarm, 0, 5.33, 0.95, false, false);
  parent.add(g);
}

/**
 * Surrounding dense urban neighborhood with non-overlapping asphalt avenues,
 * clean intersections with zebra crosswalks, raised curbs & sidewalks, streetlamps,
 * organic multi-puff street trees, parked sedans/SUVs, and world-space tiled
 * mid/high-rise apartment blocks with articulated parapet rooftops.
 */
export function addSkylineBackdrop(
  parent: THREE.Object3D,
  m: ArchitecturalMaterials,
  localMaterials: THREE.Material[],
  localTextures?: THREE.Texture[]
) {
  const g = new THREE.Group();
  g.name = 'skyline-backdrop';

  const trackTex = (t: THREE.Texture) => {
    if (localTextures) localTextures.push(t);
    return t;
  };

  // Asphalt, concrete curbing, crosswalk, & lane paint materials
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x303338,
    roughness: 0.94,
    metalness: 0.03,
  });
  const laneMarkMat = new THREE.MeshStandardMaterial({
    color: 0xe6e3da,
    roughness: 0.85,
  });
  const yellowMarkMat = new THREE.MeshStandardMaterial({
    color: 0xd9b35b,
    roughness: 0.85,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xc2beb5,
    roughness: 0.9,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x9c9890,
    roughness: 0.92,
  });
  localMaterials.push(asphaltMat, laneMarkMat, yellowMarkMat, sidewalkMat, curbMat);

  // Clean non-overlapping urban grid geometry around the central block:
  // East/West avenues centered at X = ±30 (width 10m -> inner edge ±25, outer edge ±35)
  // North/South avenues centered at Z = ±28 (width 10m -> inner edge ±23, outer edge ±33)
  const rX = 30.0;
  const rZ = 28.0;
  const roadW = 10.0;
  const swW = 2.6;
  const outerSpan = 148;
  const roadY = 0.0;
  const markY = 0.038;

  // 1. 4 clean intersection squares (no Z-fighting!)
  for (const sx of [-rX, rX]) {
    for (const sz of [-rZ, rZ]) {
      addDetailBox(g, roadW, 0.06, roadW, asphaltMat, sx, roadY, sz, false, true);
    }
  }

  // 2. Central horizontal segments (between X = -25..+25) + outer horizontal extensions
  const hSegs: Array<[number, number]> = [
    [0, (rX - roadW / 2) * 2],                  // Center segment: 50m wide
    [-rX - roadW / 2 - (outerSpan / 2 - rX - roadW / 2) / 2, outerSpan / 2 - rX - roadW / 2],
    [rX + roadW / 2 + (outerSpan / 2 - rX - roadW / 2) / 2, outerSpan / 2 - rX - roadW / 2],
  ];
  for (const z of [-rZ, rZ]) {
    for (const [cx, len] of hSegs) {
      addDetailBox(g, len, 0.06, roadW, asphaltMat, cx, roadY, z, false, true);
      // Raised sidewalks & curb edges ONLY alongside road segments (never across intersections!)
      addDetailBox(g, len, 0.14, swW, sidewalkMat, cx, 0.05, z - roadW / 2 - swW / 2, false, true);
      addDetailBox(g, len, 0.14, swW, sidewalkMat, cx, 0.05, z + roadW / 2 + swW / 2, false, true);
      // Edge stripes
      addDetailBox(g, len, 0.012, 0.11, laneMarkMat, cx, markY, z - roadW * 0.44, false, false);
      addDetailBox(g, len, 0.012, 0.11, laneMarkMat, cx, markY, z + roadW * 0.44, false, false);
      // Center dashed yellow divider
      for (let mx = cx - len / 2 + 3.2; mx < cx + len / 2 - 3.2; mx += 6.2) {
        addDetailBox(g, 2.8, 0.014, 0.14, yellowMarkMat, mx, markY, z, false, false);
      }
    }
    // Zebra crosswalks framing both sides of the central block
    for (const endX of [-rX + roadW / 2 + 1.4, rX - roadW / 2 - 1.4]) {
      for (let sz = z - roadW / 2 + 0.8; sz <= z + roadW / 2 - 0.8; sz += 1.05) {
        addDetailBox(g, 2.2, 0.016, 0.45, laneMarkMat, endX, markY + 0.002, sz, false, false);
      }
    }
  }

  // 3. Central vertical segments (between Z = -23..+23) + outer vertical extensions
  const vSegs: Array<[number, number]> = [
    [0, (rZ - roadW / 2) * 2],                  // Center segment: 46m tall
    [-rZ - roadW / 2 - (outerSpan / 2 - rZ - roadW / 2) / 2, outerSpan / 2 - rZ - roadW / 2],
    [rZ + roadW / 2 + (outerSpan / 2 - rZ - roadW / 2) / 2, outerSpan / 2 - rZ - roadW / 2],
  ];
  for (const x of [-rX, rX]) {
    for (const [cz, len] of vSegs) {
      addDetailBox(g, roadW, 0.06, len, asphaltMat, x, roadY, cz, false, true);
      addDetailBox(g, swW, 0.14, len, sidewalkMat, x - roadW / 2 - swW / 2, 0.05, cz, false, true);
      addDetailBox(g, swW, 0.14, len, sidewalkMat, x + roadW / 2 + swW / 2, 0.05, cz, false, true);
      addDetailBox(g, 0.11, 0.012, len, laneMarkMat, x - roadW * 0.44, markY, cz, false, false);
      addDetailBox(g, 0.11, 0.012, len, laneMarkMat, x + roadW * 0.44, markY, cz, false, false);
      for (let mz = cz - len / 2 + 3.2; mz < cz + len / 2 - 3.2; mz += 6.2) {
        addDetailBox(g, 0.14, 0.014, 2.8, yellowMarkMat, x, markY, mz, false, false);
      }
    }
    for (const endZ of [-rZ + roadW / 2 + 1.4, rZ - roadW / 2 - 1.4]) {
      for (let sx = x - roadW / 2 + 0.8; sx <= x + roadW / 2 - 0.8; sx += 1.05) {
        addDetailBox(g, 0.45, 0.016, 2.2, laneMarkMat, sx, markY + 0.002, endZ, false, false);
      }
    }
  }

  // 4. Clean corner sidewalk pads connecting H & V sidewalks seamlessly
  for (const sx of [-rX, rX]) {
    for (const sz of [-rZ, rZ]) {
      for (const ox of [-1, 1]) {
        for (const oz of [-1, 1]) {
          addDetailBox(
            g,
            swW,
            0.14,
            swW,
            sidewalkMat,
            sx + ox * (roadW / 2 + swW / 2),
            0.05,
            sz + oz * (roadW / 2 + swW / 2),
            false,
            true
          );
        }
      }
    }
  }

  // 5. Realistic parked sedans/SUVs along the perimeter avenues
  addParkedSUV(g, m, -14.5, rZ - 2.6, Math.PI / 2);
  addParkedSUV(g, m, 13.0, rZ + 2.6, -Math.PI / 2);
  addParkedSUV(g, m, -rX + 2.6, 8.0, 0);
  addParkedSUV(g, m, rX - 2.6, -10.0, Math.PI);

  // 6. Modern urban streetlamps at perimeter sidewalk edges
  for (const [lx, lz, rot] of [
    [-19, rZ - roadW / 2 - 0.45, 0],
    [0, rZ - roadW / 2 - 0.45, 0],
    [19, rZ - roadW / 2 - 0.45, 0],
    [-19, -rZ + roadW / 2 + 0.45, Math.PI],
    [19, -rZ + roadW / 2 + 0.45, Math.PI],
    [rX - roadW / 2 - 0.45, -14, Math.PI / 2],
    [rX - roadW / 2 - 0.45, 14, Math.PI / 2],
    [-rX + roadW / 2 + 0.45, -14, -Math.PI / 2],
    [-rX + roadW / 2 + 0.45, 14, -Math.PI / 2],
  ] as Array<[number, number, number]>) {
    addStreetLamp(g, m, lx, lz, rot);
  }

  // 7. Distinct world-space tiled architectural facade palettes (no stretched windows!)
  const texWarm = trackTex(
    createFacadeGridTexture({
      cols: 4,
      rows: 4,
      wallHex: '#dbc1a7',
      spandrelHex: '#8d6e58',
      glassHex: '#2f3d48',
      litRatio: 0.22,
      seed: 3,
    })
  );
  const texIvory = trackTex(
    createFacadeGridTexture({
      cols: 4,
      rows: 4,
      wallHex: '#e6e2da',
      spandrelHex: '#635c55',
      glassHex: '#314454',
      litRatio: 0.18,
      seed: 7,
    })
  );
  const texCool = trackTex(
    createFacadeGridTexture({
      cols: 4,
      rows: 4,
      wallHex: '#c8cdd3',
      spandrelHex: '#4f565f',
      glassHex: '#293947',
      litRatio: 0.25,
      seed: 11,
    })
  );

  const matWarm = new THREE.MeshStandardMaterial({ map: texWarm, roughness: 0.72, metalness: 0.08 });
  const matIvory = new THREE.MeshStandardMaterial({ map: texIvory, roughness: 0.65, metalness: 0.1 });
  const matCool = new THREE.MeshStandardMaterial({ map: texCool, roughness: 0.52, metalness: 0.24 });
  const roofGrassMat = new THREE.MeshStandardMaterial({ color: 0x5c7e47, roughness: 0.94 });
  const roofPadMat = new THREE.MeshStandardMaterial({ color: 0x8e8c87, roughness: 0.9 });
  localMaterials.push(matWarm, matIvory, matCool, roofGrassMat, roofPadMat);

  const facadeMats = [matWarm, matIvory, matCool];

  // Surrounding urban apartment blocks positioned neatly behind outer sidewalks
  const specs: Array<[number, number, number, number, number, number]> = [
    // South-side & East/West mid-rise blocks
    [-49, 49, 20, 38, 17, 0],
    [-15, 51, 22, 48, 16, 1],
    [16, 51, 20, 44, 16, 2],
    [49, 49, 20, 34, 17, 0],
    [52, 10, 18, 40, 18, 0],
    [52, -16, 18, 46, 16, 1],
    [-51, 10, 18, 42, 18, 2],
    [-51, -18, 18, 34, 16, 0],
    // North skyline high-rises framing distant views
    [-48, -50, 22, 46, 16, 1],
    [-14, -52, 24, 58, 18, 2],
    [18, -52, 22, 48, 16, 0],
    [49, -50, 20, 42, 16, 1],
    // Outer dramatic skyline ring
    [-22, 86, 24, 68, 18, 2],
    [14, 88, 24, 62, 18, 1],
    [48, 82, 22, 54, 16, 0],
  ];

  // Physical tile size for 4-col x 4-row texture: 12m wide x 12.8m tall (3.0m bays x 3.2m floors!)
  const tileW = 12.0;
  const tileH = 12.8;

  for (let i = 0; i < specs.length; i++) {
    const [tx, tz, tw, th, td, matIdx] = specs[i];
    const bodyMat = facadeMats[matIdx % facadeMats.length];
    const geo = new THREE.BoxGeometry(tw, th, td);
    applyFacadeBoxUVs(geo, tw, th, td, tileW, tileH);
    const towerMesh = new THREE.Mesh(geo, bodyMat);
    towerMesh.position.set(tx, th / 2 - 0.05, tz);
    towerMesh.receiveShadow = true;
    g.add(towerMesh);

    // Podium ground base band
    addDetailBox(g, tw + 0.4, 3.6, td + 0.4, curbMat, tx, 1.8, tz, false, true);

    // Realistic rooftop slab + 4 perimeter parapet walls (NEVER a solid floating lid!)
    const ry = th - 0.05;
    addDetailBox(g, tw, 0.25, td, roofPadMat, tx, ry + 0.12, tz, false, false);
    addDetailBox(g, tw + 0.4, 0.9, 0.45, m.concrete, tx, ry + 0.55, tz + td / 2 - 0.2, false, false);
    addDetailBox(g, tw + 0.4, 0.9, 0.45, m.concrete, tx, ry + 0.55, tz - td / 2 + 0.2, false, false);
    addDetailBox(g, 0.45, 0.9, td, m.concrete, tx + tw / 2 - 0.2, ry + 0.55, tz, false, false);
    addDetailBox(g, 0.45, 0.9, td, m.concrete, tx - tw / 2 + 0.2, ry + 0.55, tz, false, false);

    // Green landscaped terrace patch + rooftop stair bulkhead + HVAC units
    addDetailBox(g, tw - 3.6, 0.14, td - 3.6, roofGrassMat, tx, ry + 0.3, tz, false, false);
    addDetailBox(g, tw * 0.28, 2.4, td * 0.28, m.plasterDark, tx + tw * 0.18, ry + 1.4, tz - td * 0.16, false, false);
    addDetailBox(g, tw * 0.3, 0.22, td * 0.3, m.concrete, tx + tw * 0.18, ry + 2.65, tz - td * 0.16, false, false);
    addDetailBox(g, 2.2, 1.0, 1.4, curbMat, tx - tw * 0.24, ry + 0.72, tz + td * 0.18, false, false);
  }

  // Lush multi-puff street trees neatly set inside curb grates away from intersections
  const treeCoords: Array<[number, number]> = [
    [-19, 21.7], [-9.5, 21.7], [9.5, 21.7], [19, 21.7],
    [-19, -21.7], [-11, -21.7], [11, -21.7], [19, -21.7],
    [23.7, -11], [23.7, 0], [23.7, 11],
    [-23.7, -11], [-23.7, 0], [-23.7, 11],
    [36.3, -12], [36.3, 0], [36.3, 12],
    [-36.3, -12], [-36.3, 0], [-36.3, 12],
    [-16, 34.3], [0, 34.3], [16, 34.3],
    [-16, -34.3], [0, -34.3], [16, -34.3],
  ];
  for (let i = 0; i < treeCoords.length; i++) {
    const [lx, lz] = treeCoords[i];
    addUrbanStreetTree(g, m, lx, lz, i + 1);
  }

  parent.add(g);
}
