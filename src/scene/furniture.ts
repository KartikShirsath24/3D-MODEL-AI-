import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { ArchitecturalMaterials } from './materials';

function rbox(
  w: number,
  h: number,
  d: number,
  radius: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true
): THREE.Mesh {
  const r = Math.min(radius, Math.min(w, h, d) * 0.42);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

function cyl(
  rTop: number,
  rBot: number,
  h: number,
  seg: number,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

export function createSectionalSofa(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Walnut low plinth legs
  g.add(box(3.0, 0.08, 0.96, m.walnut, 0, 0.04, 0));
  g.add(box(0.96, 0.08, 1.48, m.walnut, -1.02, 0.04, 1.22));
  // Main seat cushions (soft rounded boucle silhouettes)
  g.add(rbox(0.98, 0.28, 0.92, 0.055, m.boucle, -1.0, 0.22, 0.02));
  g.add(rbox(0.98, 0.28, 0.92, 0.055, m.boucle, 0.0, 0.22, 0.02));
  g.add(rbox(0.98, 0.28, 0.92, 0.055, m.boucle, 1.0, 0.22, 0.02));
  // Chaise cushion
  g.add(rbox(0.96, 0.28, 1.48, 0.055, m.boucle, -1.01, 0.22, 1.24));
  // Backrest & arms
  g.add(rbox(3.06, 0.62, 0.19, 0.055, m.boucle, 0, 0.42, -0.4));
  g.add(rbox(0.2, 0.48, 1.0, 0.05, m.boucle, 1.54, 0.36, 0));
  g.add(rbox(0.2, 0.48, 2.46, 0.05, m.boucle, -1.54, 0.36, 0.75));
  // Soft backrest pillows
  for (const px of [-0.95, 0.0, 0.95]) {
    const p = rbox(0.76, 0.4, 0.16, 0.055, m.boucle, px, 0.54, -0.22);
    p.rotation.x = -0.18;
    g.add(p);
  }
  // Accent throw pillows & folded cashmere throw blanket over right arm
  const p1 = rbox(0.4, 0.38, 0.13, 0.045, m.sofaPillowAccent, 1.22, 0.52, -0.05);
  p1.rotation.y = -0.45;
  p1.rotation.x = -0.16;
  g.add(p1);
  const p2 = rbox(0.38, 0.36, 0.12, 0.045, m.sofaPillowSage, -1.16, 0.5, 0.12);
  p2.rotation.y = 0.5;
  p2.rotation.x = -0.15;
  g.add(p2);
  const p3 = rbox(0.38, 0.36, 0.12, 0.045, m.sofaPillowAccent, -0.68, 0.5, -0.12);
  p3.rotation.y = 0.12;
  p3.rotation.x = -0.18;
  g.add(p3);
  g.add(rbox(0.36, 0.04, 0.58, 0.015, m.linenOat, 1.53, 0.61, 0.12));
  g.add(rbox(0.035, 0.38, 0.56, 0.012, m.linenOat, 1.65, 0.44, 0.12));
  return g;
}

export function createCoffeeTable(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Round beveled marble top + fluted tambour walnut pedestal base
  g.add(cyl(0.68, 0.67, 0.05, 36, m.marble, 0, 0.365, 0));
  g.add(cyl(0.28, 0.31, 0.34, 24, m.walnut, 0, 0.17, 0));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rib = cyl(0.03, 0.03, 0.33, 8, m.walnut, Math.cos(a) * 0.295, 0.165, Math.sin(a) * 0.295);
    g.add(rib);
  }
  // Brushed brass plinth ring
  g.add(cyl(0.34, 0.34, 0.025, 28, m.brushedBrass, 0, 0.012, 0));
  // Styling tray + architectural books + ceramic sculptural vase + botanical stem
  g.add(rbox(0.44, 0.04, 0.32, 0.008, m.linenOat, -0.18, 0.405, 0.06));
  g.add(rbox(0.32, 0.035, 0.24, 0.006, m.ceramicDark, -0.18, 0.44, 0.06));
  g.add(cyl(0.055, 0.088, 0.24, 18, m.ceramicCream, 0.22, 0.505, -0.1));
  g.add(cyl(0.028, 0.048, 0.07, 14, m.ceramicCream, 0.22, 0.65, -0.1));
  // Small brass bowl & candle
  g.add(cyl(0.115, 0.072, 0.052, 20, m.brushedBrass, 0.04, 0.415, 0.28));
  g.add(cyl(0.042, 0.042, 0.08, 14, m.linenWhite, -0.26, 0.43, -0.24));
  g.add(cyl(0.02, 0.02, 0.02, 10, m.emissiveWarm, -0.26, 0.48, -0.24, false, false));
  return g;
}

export function createMediaConsole(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Floating walnut credenza
  g.add(box(2.7, 0.42, 0.46, m.walnut, 0, 0.36, 0));
  // Subtle recessed door seams
  for (const sx of [-0.675, 0.0, 0.675]) {
    g.add(box(0.012, 0.38, 0.015, m.matteBlackSteel, sx, 0.36, 0.232, false, false));
  }
  // Thin legs
  for (const lx of [-1.2, 1.2]) {
    g.add(box(0.04, 0.15, 0.38, m.matteBlackSteel, lx, 0.075, 0));
  }
  // Wall-mounted slim OLED TV above
  g.add(box(1.88, 1.06, 0.04, m.matteBlackSteel, 0, 1.48, -0.16));
  g.add(box(1.82, 1.0, 0.01, m.tvScreen, 0, 1.48, -0.135, false, false));
  // Decorative books & vessel on console
  g.add(cyl(0.07, 0.09, 0.24, 16, m.ceramicCream, -0.95, 0.69, 0.04));
  g.add(box(0.32, 0.05, 0.22, m.sofaPillowSage, 0.85, 0.595, 0.02));
  g.add(box(0.28, 0.04, 0.18, m.linenWhite, 0.85, 0.64, 0.02));
  return g;
}

export function createFireplace(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Monolithic plaster chimney breast
  g.add(box(0.46, 3.2, 1.9, m.plasterDark, 0, 1.6, 0));
  // Dark steel firebox surround
  g.add(box(0.08, 0.56, 1.24, m.matteBlackSteel, 0.22, 0.72, 0));
  // Glowing hearth embers & flame strip
  g.add(box(0.12, 0.12, 0.96, m.emissiveFire, 0.2, 0.58, 0, false, false));
  // Travertine hearth bench
  g.add(box(0.56, 0.14, 2.2, m.travertine, 0.26, 0.34, 0));
  // Framed artwork above mantel
  g.add(createFramedArt(m, m.art1, 0.92, 1.15, true));
  const art = g.children[g.children.length - 1];
  art.position.set(0.24, 1.92, 0);
  art.rotation.y = Math.PI / 2;
  return g;
}

export function createDiningSet(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Solid beveled oak tabletop
  g.add(rbox(1.16, 0.065, 2.7, 0.015, m.oakFurniture, 0, 0.75, 0));
  // Sculptural ribbed twin architectural pedestal legs + brass floor tie
  g.add(rbox(0.7, 0.72, 0.18, 0.03, m.walnut, 0, 0.36, -0.78));
  g.add(rbox(0.7, 0.72, 0.18, 0.03, m.walnut, 0, 0.36, 0.78));
  g.add(box(0.05, 0.05, 1.56, m.brushedBrass, 0, 0.12, 0));
  // Table centerpiece + minimalist ceramic plates & napkins
  g.add(cyl(0.085, 0.115, 0.26, 18, m.ceramicCream, 0, 0.91, 0));
  g.add(cyl(0.15, 0.11, 0.04, 18, m.brushedBrass, 0, 0.8, 0.48));
  for (const z of [-0.82, 0, 0.82]) {
    for (const side of [-1, 1]) {
      g.add(cyl(0.125, 0.105, 0.016, 16, m.ceramicCream, side * 0.34, 0.79, z));
      g.add(rbox(0.08, 0.014, 0.14, 0.004, m.linenOat, side * 0.34, 0.805, z));
    }
  }

  // 6 Upholstered Dining chairs (3 each side)
  const makeChair = (side: number, zPos: number) => {
    const cg = new THREE.Group();
    cg.position.set(side * 0.74, 0, zPos);
    cg.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    // Rounded upholstered seat cushion
    cg.add(rbox(0.47, 0.06, 0.45, 0.02, m.linenOat, 0, 0.45, 0));
    // Tapered walnut legs
    for (const [lx, lz] of [
      [-0.19, -0.18],
      [0.19, -0.18],
      [-0.19, 0.18],
      [0.19, 0.18],
    ]) {
      cg.add(cyl(0.019, 0.014, 0.44, 10, m.walnut, lx, 0.22, lz));
    }
    // Curved-feel rounded backrest frame
    cg.add(rbox(0.47, 0.23, 0.05, 0.018, m.oakFurniture, 0, 0.74, -0.2));
    cg.add(cyl(0.016, 0.016, 0.32, 8, m.walnut, -0.2, 0.59, -0.2));
    cg.add(cyl(0.016, 0.016, 0.32, 8, m.walnut, 0.2, 0.59, -0.2));
    return cg;
  };
  for (const z of [-0.82, 0, 0.82]) {
    g.add(makeChair(-1, z));
    g.add(makeChair(1, z));
  }
  return g;
}

export function createLinearPendant(m: ArchitecturalMaterials, dropHeight = 1.6): THREE.Group {
  const g = new THREE.Group();
  // Ceiling canopy & thin suspension rods
  g.add(box(0.14, 0.04, 0.9, m.matteBlackSteel, 0, 0, 0, false, false));
  g.add(cyl(0.008, 0.008, dropHeight, 8, m.brushedBrass, 0, -dropHeight / 2, -0.45, false, false));
  g.add(cyl(0.008, 0.008, dropHeight, 8, m.brushedBrass, 0, -dropHeight / 2, 0.45, false, false));
  // Horizontal brass bar + glowing frosted glass diffusers
  g.add(box(0.05, 0.05, 1.85, m.brushedBrass, 0, -dropHeight, 0, false, false));
  for (const z of [-0.65, 0, 0.65]) {
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), m.emissiveWarm);
    globe.position.set(0, -dropHeight - 0.09, z);
    g.add(globe);
  }
  return g;
}

export function createKitchenAssembly(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Tall brushed stainless steel refrigerator + built-in walnut double-oven pantry run
  g.add(box(0.68, 2.55, 1.0, m.walnut, 1.56, 1.275, -2.35));
  // Built-in oven glass front
  g.add(box(0.02, 0.68, 0.62, m.tvScreen, 1.215, 1.05, -2.35, false, false));
  g.add(box(0.02, 0.03, 0.56, m.chrome, 1.2, 1.32, -2.35, false, false));
  // Sleek tall French-door stainless refrigerator unit
  g.add(rbox(0.7, 2.38, 0.94, 0.015, m.chrome, 1.55, 1.19, -3.4));
  g.add(box(0.015, 2.34, 0.016, m.matteBlackSteel, 1.196, 1.19, -3.4, false, false));
  g.add(box(0.02, 0.015, 0.9, m.matteBlackSteel, 1.196, 0.86, -3.4, false, false));
  g.add(box(0.025, 0.72, 0.022, m.matteBlackSteel, 1.18, 1.48, -3.32, false, false));
  g.add(box(0.025, 0.72, 0.022, m.matteBlackSteel, 1.18, 1.48, -3.48, false, false));

  // Crisp ivory-white lower base cabinets with dark recessed toe-kick plinth
  g.add(box(0.6, 0.1, 5.1, m.matteBlackSteel, 1.6, 0.05, 0.55));
  g.add(rbox(0.66, 0.78, 5.1, 0.01, m.linenWhite, 1.57, 0.49, 0.55));
  for (const dz of [-1.25, -0.35, 0.55, 1.45, 2.35]) {
    g.add(box(0.014, 0.72, 0.014, m.plasterDark, 1.235, 0.49, dz, false, false));
  }
  // Crisp marble countertop + dark stone contrast backsplash
  g.add(box(0.7, 0.05, 5.14, m.marble, 1.55, 0.905, 0.55));
  g.add(box(0.035, 0.65, 5.14, m.plasterDark, 1.88, 1.255, 0.55));
  // Warm oak floating upper cabinets along East wall
  g.add(rbox(0.38, 0.88, 4.92, 0.012, m.oakFurniture, 1.71, 2.02, 0.55));
  // Bright warm under-cabinet LED wash strip across backsplash
  g.add(box(0.05, 0.024, 4.78, m.emissiveWarm, 1.61, 1.575, 0.55, false, false));
  // Induction cooktop + sleek black range hood
  g.add(box(0.52, 0.015, 0.84, m.tvScreen, 1.54, 0.935, 0.25, false, false));
  g.add(box(0.58, 0.06, 0.92, m.matteBlackSteel, 1.61, 1.68, 0.25));
  g.add(box(0.28, 0.85, 0.36, m.matteBlackSteel, 1.75, 2.13, 0.25));

  // Waterfall Calacatta Marble Island
  const ix = -0.35;
  const iz = 0.45;
  g.add(box(1.12, 0.06, 3.3, m.marble, ix, 0.91, iz));
  // Waterfall sides
  g.add(box(1.12, 0.91, 0.06, m.marble, ix, 0.455, iz - 1.62));
  g.add(box(1.12, 0.91, 0.06, m.marble, ix, 0.455, iz + 1.62));
  // Walnut interior cabinetry core with overhang on west side for stools
  g.add(box(0.76, 0.87, 3.18, m.walnut, ix + 0.16, 0.435, iz));
  // Undermount sink & brass gooseneck faucet
  g.add(box(0.46, 0.02, 0.72, m.matteBlackSteel, ix + 0.08, 0.935, iz + 0.45, false, false));
  g.add(cyl(0.015, 0.018, 0.34, 10, m.brushedBrass, ix + 0.34, 1.09, iz + 0.45));
  g.add(box(0.18, 0.024, 0.024, m.brushedBrass, ix + 0.25, 1.25, iz + 0.45));
  g.add(cyl(0.014, 0.014, 0.08, 8, m.brushedBrass, ix + 0.17, 1.21, iz + 0.45));

  // Fruit bowl on island
  g.add(cyl(0.16, 0.1, 0.07, 18, m.ceramicCream, ix, 0.975, iz - 0.85));

  // 3 Counter stools on west overhang
  for (const sz of [-0.72, 0.02, 0.76]) {
    const st = new THREE.Group();
    st.position.set(ix - 0.62, 0, iz + sz);
    st.add(cyl(0.18, 0.17, 0.06, 16, m.leatherCognac, 0, 0.66, 0));
    st.add(box(0.05, 0.16, 0.34, m.leatherCognac, -0.17, 0.76, 0));
    for (const [lx, lz] of [
      [-0.12, -0.12],
      [0.12, -0.12],
      [-0.12, 0.12],
      [0.12, 0.12],
    ]) {
      st.add(cyl(0.014, 0.011, 0.65, 8, m.matteBlackSteel, lx, 0.325, lz));
    }
    st.add(box(0.24, 0.015, 0.015, m.matteBlackSteel, 0, 0.22, -0.12));
    st.add(box(0.24, 0.015, 0.015, m.matteBlackSteel, 0, 0.22, 0.12));
    g.add(st);
  }
  return g;
}

/**
 * Compact proportional residential apartment kitchen (2.6m back counter run along X=-0.35
 * + slim 1.8m breakfast island facing +X) designed to fit cleanly inside tower flats with zero clipping.
 */
export function createApartmentKitchen(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Back run flush along X = 0 facing +X (total depth 0.68m, length 3.2m along Z: -1.6..+1.6)
  // Dark recessed toe-kick plinth
  g.add(box(0.56, 0.1, 2.38, m.matteBlackSteel, 0.28, 0.05, 0.41));
  // Crisp white lower base cabinets
  g.add(rbox(0.62, 0.78, 2.38, 0.01, m.linenWhite, 0.31, 0.49, 0.41));
  for (const dz of [-0.36, 0.41, 1.18]) {
    g.add(box(0.014, 0.72, 0.014, m.plasterDark, 0.626, 0.49, dz, false, false));
  }
  // Black slim cabinet edge pulls
  for (const dz of [-0.08, 0.72, 1.38]) {
    g.add(box(0.02, 0.018, 0.12, m.matteBlackSteel, 0.635, 0.82, dz, false, false));
  }
  // Calacatta marble countertop + dark charcoal stone backsplash
  g.add(box(0.68, 0.048, 2.42, m.marble, 0.34, 0.904, 0.41));
  g.add(box(0.032, 0.62, 2.42, m.plasterDark, 0.018, 1.24, 0.41));
  // Warm oak floating upper cabinets + under-cabinet LED wash strip
  g.add(rbox(0.36, 0.78, 2.38, 0.012, m.oakFurniture, 0.18, 1.94, 0.41));
  g.add(box(0.045, 0.022, 2.28, m.emissiveWarm, 0.25, 1.54, 0.41, false, false));
  // Undermount stainless sink & brass gooseneck faucet
  g.add(box(0.42, 0.02, 0.56, m.matteBlackSteel, 0.38, 0.932, 0.95, false, false));
  g.add(cyl(0.013, 0.016, 0.28, 10, m.brushedBrass, 0.16, 1.07, 0.95));
  g.add(box(0.16, 0.02, 0.02, m.brushedBrass, 0.24, 1.2, 0.95));
  // Induction cooktop & slim matte black range hood
  g.add(box(0.46, 0.014, 0.64, m.tvScreen, 0.38, 0.934, -0.15, false, false));
  g.add(box(0.5, 0.055, 0.68, m.matteBlackSteel, 0.27, 1.57, -0.15));
  // Tall stainless steel French-door refrigerator (Z: -1.6..-0.8)
  g.add(rbox(0.7, 2.22, 0.8, 0.016, m.chrome, 0.35, 1.11, -1.2));
  g.add(box(0.014, 2.18, 0.016, m.matteBlackSteel, 0.706, 1.11, -1.2, false, false));
  g.add(box(0.016, 0.014, 0.76, m.matteBlackSteel, 0.706, 0.78, -1.2, false, false));
  g.add(box(0.022, 0.62, 0.02, m.matteBlackSteel, 0.72, 1.38, -1.13, false, false));
  g.add(box(0.022, 0.62, 0.02, m.matteBlackSteel, 0.72, 1.38, -1.27, false, false));

  // Slim waterfall marble breakfast island (X: 1.48..2.18, Z: -0.5..+1.3)
  const ix = 1.82;
  const iz = 0.42;
  g.add(box(0.68, 0.05, 1.8, m.marble, ix, 0.9, iz));
  g.add(box(0.68, 0.89, 0.05, m.marble, ix, 0.445, iz - 0.875));
  g.add(box(0.68, 0.89, 0.05, m.marble, ix, 0.445, iz + 0.875));
  g.add(box(0.46, 0.85, 1.7, m.walnut, ix - 0.09, 0.425, iz));
  g.add(cyl(0.11, 0.07, 0.06, 16, m.ceramicCream, ix, 0.955, iz - 0.38));

  // 2 cognac leather counter stools tucked on +X overhang
  for (const sz of [-0.42, 0.42]) {
    const st = new THREE.Group();
    st.position.set(ix + 0.48, 0, iz + sz);
    st.add(cyl(0.16, 0.15, 0.055, 14, m.leatherCognac, 0, 0.64, 0));
    for (const [lx, lz] of [
      [-0.1, -0.1],
      [0.1, -0.1],
      [-0.1, 0.1],
      [0.1, 0.1],
    ]) {
      st.add(cyl(0.012, 0.01, 0.63, 8, m.matteBlackSteel, lx, 0.315, lz));
    }
    g.add(st);
  }
  return g;
}

export function createBedSuite(m: ArchitecturalMaterials, isPrimary = true): THREE.Group {
  const g = new THREE.Group();
  const bw = isPrimary ? 2.02 : 1.62;
  const bl = isPrimary ? 2.15 : 2.02;
  // Low walnut platform frame with warm floating under-bed LED glow strip
  g.add(rbox(bw + 0.2, 0.22, bl + 0.16, 0.02, m.walnut, 0, 0.13, 0));
  g.add(box(bw - 0.1, 0.02, bl - 0.1, m.emissiveWarm, 0, 0.02, 0, false, false));
  // Channel-tufted wide upholstered headboard
  const headW = bw + (isPrimary ? 1.1 : 0.65);
  g.add(rbox(headW, 1.14, 0.14, 0.04, m.linenOat, 0, 0.66, -bl / 2 - 0.02));
  for (let i = -3; i <= 3; i++) {
    g.add(rbox((headW - 0.2) / 7 - 0.015, 0.98, 0.045, 0.018, m.linenOat, i * ((headW - 0.2) / 7), 0.66, -bl / 2 + 0.045));
  }
  // Rounded plush mattress & layered duvet
  g.add(rbox(bw, 0.28, bl - 0.04, 0.06, m.linenWhite, 0, 0.38, 0.02));
  g.add(rbox(bw + 0.1, 0.14, bl * 0.68, 0.055, m.linenOat, 0, 0.52, bl * 0.17));
  g.add(rbox(bw + 0.12, 0.06, 0.6, 0.028, isPrimary ? m.sofaPillowSage : m.linenCharcoal, 0, 0.585, bl * 0.34));
  // Soft rounded pillows
  const pCount = isPrimary ? 4 : 2;
  const pxOff = isPrimary ? 0.5 : 0.4;
  for (let i = 0; i < pCount; i++) {
    const row = i >= 2 ? 1 : 0;
    const col = i % 2 === 0 ? -1 : 1;
    const p = rbox(isPrimary ? 0.72 : 0.64, 0.16, 0.4, 0.06, row ? m.sofaPillowAccent : m.linenWhite, col * pxOff, 0.56 - row * 0.02, -bl / 2 + 0.32 + row * 0.24);
    p.rotation.x = 0.28;
    g.add(p);
  }
  // Dual floating nightstands + warm globe lamps
  const nsX = bw / 2 + 0.48;
  for (const s of isPrimary ? [-1, 1] : [-1]) {
    g.add(rbox(0.52, 0.34, 0.44, 0.015, m.walnut, s * nsX, 0.3, -bl / 2 + 0.22));
    g.add(cyl(0.08, 0.1, 0.12, 16, m.brushedBrass, s * nsX, 0.53, -bl / 2 + 0.2));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), m.emissiveWarm);
    bulb.position.set(s * nsX, 0.65, -bl / 2 + 0.2);
    g.add(bulb);
  }
  // End-of-bed upholstered bench (primary)
  if (isPrimary) {
    g.add(rbox(1.58, 0.15, 0.48, 0.05, m.boucle, 0, 0.38, bl / 2 + 0.44));
    g.add(box(0.045, 0.32, 0.38, m.matteBlackSteel, -0.64, 0.16, bl / 2 + 0.44));
    g.add(box(0.045, 0.32, 0.38, m.matteBlackSteel, 0.64, 0.16, bl / 2 + 0.44));
  }
  return g;
}

export function createDeskSetup(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Walnut desk
  g.add(box(1.55, 0.05, 0.72, m.walnut, 0, 0.74, 0));
  g.add(box(0.36, 0.72, 0.66, m.walnut, 0.54, 0.36, 0));
  g.add(box(0.05, 0.72, 0.62, m.matteBlackSteel, -0.68, 0.36, 0));
  // Monitor & keyboard
  g.add(box(0.62, 0.36, 0.03, m.tvScreen, -0.1, 1.05, -0.18));
  g.add(box(0.12, 0.14, 0.08, m.matteBlackSteel, -0.1, 0.84, -0.2));
  g.add(box(0.36, 0.015, 0.12, m.chrome, -0.1, 0.77, 0.12, false, false));
  // Brass desk lamp
  g.add(cyl(0.08, 0.09, 0.025, 16, m.brushedBrass, -0.56, 0.775, -0.18));
  g.add(cyl(0.01, 0.01, 0.42, 8, m.brushedBrass, -0.56, 0.99, -0.18));
  const lampHead = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 16), m.emissiveWarm);
  lampHead.position.set(-0.48, 1.18, -0.12);
  lampHead.rotation.z = 0.4;
  g.add(lampHead);
  // Leather task chair
  const ch = new THREE.Group();
  ch.position.set(-0.1, 0, 0.62);
  ch.rotation.y = Math.PI + 0.18;
  ch.add(box(0.48, 0.07, 0.46, m.leatherCognac, 0, 0.46, 0));
  ch.add(box(0.46, 0.48, 0.07, m.leatherCognac, 0, 0.72, -0.2));
  ch.add(cyl(0.03, 0.03, 0.42, 10, m.matteBlackSteel, 0, 0.23, 0));
  ch.add(cyl(0.26, 0.26, 0.04, 5, m.matteBlackSteel, 0, 0.04, 0));
  g.add(ch);
  return g;
}

export function createBookshelf(m: ArchitecturalMaterials, width = 1.9, height = 2.4): THREE.Group {
  const g = new THREE.Group();
  const depth = 0.34;
  // Side frames & vertical divider
  g.add(box(0.04, height, depth, m.walnut, -width / 2, height / 2, 0));
  g.add(box(0.04, height, depth, m.walnut, width / 2, height / 2, 0));
  g.add(box(0.03, height, depth, m.walnut, 0, height / 2, 0));
  const shelves = 5;
  const bookMats = [m.linenWhite, m.sofaPillowAccent, m.sofaPillowSage, m.linenCharcoal, m.linenOat, m.ceramicDark];
  for (let i = 0; i <= shelves; i++) {
    const sy = 0.1 + i * ((height - 0.14) / shelves);
    g.add(box(width, 0.035, depth, m.walnut, 0, sy, 0));
    if (i < shelves) {
      // Populate shelves with varied architectural book blocks & ceramic objects
      const count = 4;
      for (let b = 0; b < count; b++) {
        const bx = -width * 0.4 + b * (width * 0.24) + (i % 2) * 0.06;
        const bh = 0.2 + ((i + b) % 3) * 0.06;
        const bm = bookMats[(i * 3 + b) % bookMats.length];
        g.add(box(0.11 + (b % 2) * 0.05, bh, 0.2, bm, bx, sy + bh / 2 + 0.02, 0.02));
      }
      if (i % 2 === 1) {
        g.add(cyl(0.06, 0.075, 0.18, 12, m.ceramicCream, width * 0.24, sy + 0.11, 0.02));
      }
    }
  }
  return g;
}

export function createLoungeChair(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Mid-century shell + cognac leather seat
  g.add(cyl(0.28, 0.28, 0.03, 5, m.matteBlackSteel, 0, 0.04, 0));
  g.add(cyl(0.035, 0.035, 0.34, 10, m.matteBlackSteel, 0, 0.2, 0));
  const seat = box(0.76, 0.14, 0.68, m.leatherCognac, 0, 0.41, 0.04);
  seat.rotation.x = -0.14;
  g.add(seat);
  const shellBack = box(0.78, 0.62, 0.12, m.walnut, 0, 0.72, -0.26);
  shellBack.rotation.x = -0.28;
  g.add(shellBack);
  const cushionBack = box(0.7, 0.56, 0.12, m.leatherCognac, 0, 0.72, -0.18);
  cushionBack.rotation.x = -0.28;
  g.add(cushionBack);
  // Armrests
  g.add(box(0.08, 0.14, 0.5, m.walnut, -0.39, 0.54, 0));
  g.add(box(0.08, 0.14, 0.5, m.walnut, 0.39, 0.54, 0));
  // Matching ottoman
  g.add(cyl(0.22, 0.22, 0.03, 4, m.matteBlackSteel, 0, 0.04, 0.88));
  g.add(cyl(0.03, 0.03, 0.28, 10, m.matteBlackSteel, 0, 0.19, 0.88));
  g.add(box(0.62, 0.11, 0.48, m.leatherCognac, 0, 0.36, 0.88));
  return g;
}

export function createFloorLamp(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.18, 0.2, 0.04, 20, m.marble, 0, 0.02, 0));
  g.add(cyl(0.015, 0.015, 1.56, 10, m.brushedBrass, 0, 0.82, 0));
  g.add(cyl(0.012, 0.012, 0.38, 8, m.brushedBrass, 0.16, 1.58, 0));
  g.children[g.children.length - 1].rotation.z = Math.PI / 2;
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 14), m.emissiveWarm);
  globe.position.set(0.32, 1.48, 0);
  g.add(globe);
  return g;
}

export function createSoakingTub(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Sculptural oval freestanding tub using Lathe/scaled cylinder + rim
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.36, 0.58, 28), m.ceramicCream);
  outer.scale.set(1.0, 1, 1.95);
  outer.position.set(0, 0.29, 0);
  outer.castShadow = true;
  outer.receiveShadow = true;
  g.add(outer);
  // Water surface inside tub
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.02, 24), m.poolWater);
  water.scale.set(1.0, 1, 1.88);
  water.position.set(0, 0.55, 0);
  g.add(water);
  // Floor-mounted brushed brass filler
  g.add(cyl(0.022, 0.028, 0.92, 10, m.brushedBrass, 0.58, 0.46, 0));
  g.add(box(0.26, 0.03, 0.03, m.brushedBrass, 0.45, 0.9, 0));
  return g;
}

export function createVanity(m: ArchitecturalMaterials, double = true): THREE.Group {
  const g = new THREE.Group();
  const w = double ? 2.1 : 1.05;
  g.add(box(w, 0.48, 0.52, m.walnut, 0, 0.58, 0));
  g.add(box(w + 0.04, 0.05, 0.56, m.marble, 0, 0.845, 0));
  const offsets = double ? [-0.52, 0.52] : [0];
  for (const ox of offsets) {
    // Vessel basin
    g.add(cyl(0.21, 0.16, 0.12, 20, m.ceramicCream, ox, 0.93, 0.02));
    // Brass faucet
    g.add(cyl(0.012, 0.014, 0.24, 8, m.brushedBrass, ox, 1.0, -0.18));
    // Round backlit mirror
    g.add(cyl(0.38, 0.38, 0.02, 28, m.mirror, ox, 1.66, -0.25));
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;
    g.add(cyl(0.395, 0.395, 0.015, 28, m.brushedBrass, ox, 1.66, -0.26));
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;
  }
  return g;
}

export function createToilet(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.4, 0.48, 0.2, m.ceramicCream, 0, 0.62, -0.22));
  g.add(cyl(0.18, 0.14, 0.4, 18, m.ceramicCream, 0, 0.2, 0.06));
  g.add(box(0.38, 0.04, 0.44, m.ceramicCream, 0, 0.42, 0.06));
  return g;
}

export function createFramedArt(
  m: ArchitecturalMaterials,
  artMat: THREE.Material,
  w: number,
  h: number,
  brass = false
): THREE.Group {
  const g = new THREE.Group();
  g.add(box(w + 0.06, h + 0.06, 0.04, brass ? m.brushedBrass : m.walnut, 0, 0, 0));
  g.add(box(w, h, 0.015, artMat, 0, 0, 0.016, false, false));
  return g;
}

export function createPlanter(m: ArchitecturalMaterials, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.24 * scale, 0.19 * scale, 0.46 * scale, 16, m.ceramicDark, 0, 0.23 * scale, 0));
  g.add(cyl(0.21 * scale, 0.21 * scale, 0.04 * scale, 16, m.soil, 0, 0.45 * scale, 0));
  g.add(cyl(0.02 * scale, 0.028 * scale, 0.48 * scale, 8, m.trunk, 0, 0.68 * scale, 0));
  const leaves: Array<[number, number, number, number]> = [
    [0, 1.02, 0, 0.22],
    [0.14, 0.9, 0.08, 0.17],
    [-0.14, 0.88, -0.06, 0.18],
    [0.04, 0.86, -0.14, 0.15],
  ];
  for (const [lx, ly, lz, lr] of leaves) {
    const lf = new THREE.Mesh(new THREE.DodecahedronGeometry(lr * scale, 1), m.foliage);
    lf.position.set(lx * scale, ly * scale, lz * scale);
    lf.scale.set(1, 0.8, 1);
    lf.castShadow = true;
    g.add(lf);
  }
  return g;
}

export function createArchitecturalTree(m: ArchitecturalMaterials, height = 5.4, seed = 1): THREE.Group {
  const g = new THREE.Group();
  const s = height / 5.2;
  const trunkH = height * 0.44;
  let rngState = (seed * 1664525 + 1013904223) >>> 0;
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  // Tapered slightly leaning trunk
  const trunk = cyl(0.095 * s, 0.24 * s, trunkH, 10, m.trunk, 0, trunkH / 2, 0);
  trunk.rotation.z = (rand() - 0.5) * 0.08;
  g.add(trunk);

  // Build individual diamond leaf-blade geometry (instanced for fast WebGL!)
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.09 * s, 0.14 * s, 0, 0.34 * s);
  leafShape.quadraticCurveTo(-0.09 * s, 0.14 * s, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 2);
  const leafMat = m.foliage.clone();
  leafMat.side = THREE.DoubleSide;
  leafMat.color.setHex(0xffffff);
  g.userData.ownedMaterials = [leafMat];

  const leafMatrices: THREE.Matrix4[] = [];
  const leafColors: THREE.Color[] = [];
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  const branchTips: THREE.Vector3[] = [];
  // 6 organic spreading main limbs + secondary forked branches
  for (let b = 0; b < 6; b++) {
    const ang = (b * Math.PI * 2) / 6 + seed * 0.55 + (rand() - 0.5) * 0.28;
    const len = height * (0.28 + rand() * 0.14);
    const tilt = 0.52 + rand() * 0.28;
    const bx = Math.cos(ang) * len * 0.3;
    const bz = Math.sin(ang) * len * 0.3;
    const by = trunkH * (0.82 + rand() * 0.16);
    const limb = cyl(0.028 * s, 0.072 * s, len, 7, m.trunk, bx, by, bz);
    limb.rotation.z = -Math.cos(ang) * tilt;
    limb.rotation.x = Math.sin(ang) * tilt;
    g.add(limb);

    const tipX = Math.cos(ang) * len * 0.62;
    const tipZ = Math.sin(ang) * len * 0.62;
    const tipY = by + Math.cos(tilt) * len * 0.52;
    branchTips.push(new THREE.Vector3(tipX, tipY, tipZ));

    // Secondary twig
    const sa = ang + (rand() - 0.5) * 0.85;
    const sLen = len * 0.52;
    const twig = cyl(
      0.014 * s,
      0.03 * s,
      sLen,
      5,
      m.trunk,
      tipX + Math.cos(sa) * sLen * 0.26,
      tipY + sLen * 0.24,
      tipZ + Math.sin(sa) * sLen * 0.26
    );
    twig.rotation.z = -Math.cos(sa) * 0.65;
    twig.rotation.x = Math.sin(sa) * 0.65;
    g.add(twig);
    branchTips.push(new THREE.Vector3(tipX + Math.cos(sa) * sLen * 0.45, tipY + sLen * 0.45, tipZ + Math.sin(sa) * sLen * 0.45));
  }
  branchTips.push(new THREE.Vector3(0, trunkH * 1.05 + 1.35 * s, 0));

  // Scatter angled leaf cards around every branch tip
  for (const tip of branchTips) {
    const perTip = 24;
    for (let i = 0; i < perTip; i++) {
      const r = (0.18 + rand() * 0.88) * s;
      const theta = rand() * Math.PI * 2;
      const phi = (rand() - 0.32) * Math.PI * 0.65;
      dummy.position.set(
        tip.x + Math.cos(theta) * Math.cos(phi) * r,
        tip.y + Math.sin(phi) * r * 0.68,
        tip.z + Math.sin(theta) * Math.cos(phi) * r
      );
      dummy.rotation.set(
        (rand() - 0.5) * 2.2,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 1.8
      );
      const sc = 0.72 + rand() * 0.85;
      dummy.scale.set(sc, sc * (0.9 + rand() * 0.4), sc);
      dummy.updateMatrix();
      leafMatrices.push(dummy.matrix.clone());

      // Sunlit crown highlights vs darker inner leaves
      const lightShift = dummy.position.y > trunkH + 1.15 * s ? 0.06 : -0.04;
      tmpColor.setHSL(0.24 + (rand() - 0.5) * 0.05, 0.36 + rand() * 0.14, 0.32 + rand() * 0.12 + lightShift);
      leafColors.push(tmpColor.clone());
    }
  }

  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafMatrices.length);
  for (let i = 0; i < leafMatrices.length; i++) {
    leaves.setMatrixAt(i, leafMatrices[i]);
    leaves.setColorAt(i, leafColors[i]);
  }
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  g.add(leaves);
  return g;
}

export function createPoolLounger(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(rbox(0.78, 0.08, 2.04, 0.015, m.oakFurniture, 0, 0.24, 0));
  for (const [lx, lz] of [
    [-0.32, -0.78],
    [0.32, -0.78],
    [-0.32, 0.78],
    [0.32, 0.78],
  ]) {
    g.add(box(0.05, 0.22, 0.05, m.matteBlackSteel, lx, 0.11, lz));
  }
  // Rounded plush sunbed cushion & reclined backrest
  g.add(rbox(0.72, 0.09, 1.34, 0.032, m.linenWhite, 0, 0.325, 0.32));
  const back = rbox(0.72, 0.09, 0.68, 0.032, m.linenWhite, 0, 0.49, -0.56);
  back.rotation.x = 0.56;
  g.add(back);
  // Rolled towel pillow
  const tow = cyl(0.068, 0.068, 0.54, 14, m.sofaPillowSage, 0, 0.65, -0.76);
  tow.rotation.z = Math.PI / 2;
  g.add(tow);
  return g;
}

export function createPatioUmbrella(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  // Cantilevered architectural offset umbrella
  g.add(rbox(0.68, 0.1, 0.68, 0.015, m.concrete, 0, 0.05, -0.45));
  g.add(cyl(0.038, 0.042, 2.65, 12, m.matteBlackSteel, 0, 1.35, -0.45));
  const arm = box(0.06, 0.06, 1.45, m.matteBlackSteel, 0, 2.62, 0.22);
  g.add(arm);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.88, 0.42, 8), m.linenWhite);
  canopy.position.set(0, 2.46, 0.52);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  g.add(canopy);
  // Brass finial
  g.add(cyl(0.025, 0.04, 0.08, 10, m.brushedBrass, 0, 2.69, 0.52));
  return g;
}

export function createBollardLight(m: ArchitecturalMaterials): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.055, 0.058, 0.62, 12, m.matteBlackSteel, 0, 0.31, 0));
  g.add(cyl(0.048, 0.048, 0.14, 12, m.emissiveWarm, 0, 0.62, 0, false, false));
  g.add(cyl(0.058, 0.058, 0.05, 12, m.matteBlackSteel, 0, 0.71, 0));
  return g;
}
