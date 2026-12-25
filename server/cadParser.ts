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

export interface ParsedCadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness?: number;
  level?: 1 | 2;
}

export interface ParsedCadLabel {
  x: number;
  z: number;
  text: string;
}

interface RawSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: string;
}

interface RawLabel {
  x: number;
  y: number;
  text: string;
  layer: string;
}

export interface CadParseResult {
  name: string;
  tagline: string;
  stories: 1 | 2;
  footprintWidth: number;
  footprintDepth: number;
  wallHeight: number;
  roofType: 'flat' | 'gable' | 'shed';
  palette: {
    exteriorWall: string;
    accentCladding: 'cedar' | 'concrete' | 'plasterDark' | 'walnut';
    roofColor: string;
    flooring: 'oak' | 'travertine' | 'concrete';
    lightingPreset: 'morning' | 'noon' | 'golden' | 'dusk' | 'night';
  };
  features: {
    hasPool: boolean;
    hasSolar: boolean;
    hasSkylight: boolean;
    hasBalcony: boolean;
    treeCount: number;
  };
  rooms: Array<{
    id: string;
    name: string;
    shortLabel: string;
    level: 1 | 2;
    type: RoomFunctionType;
    description: string;
    cadRect?: [number, number, number, number];
  }>;
  cadWalls: ParsedCadSegment[];
  cadStats: {
    format: 'DXF' | 'SVG';
    fileName: string;
    wallCount: number;
    roomCount: number;
    detectedUnits: string;
  };
  planAnalysis: {
    scaleStatus: 'explicit' | 'inferred' | 'missing';
    detectedUnits: string;
    wallThicknessExteriorM: number;
    wallThicknessInteriorM: number;
    elements: {
      doors: number;
      windows: number;
      columns: number;
      beams: number;
      staircases: number;
      balconies: number;
    };
    roomDimensions: Array<{
      name: string;
      level: 1 | 2;
      type: RoomFunctionType;
      widthM?: number;
      depthM?: number;
      areaSqm?: number;
    }>;
    clarificationsNeeded: string[];
    notes?: string;
  };
}

export interface CadParseOptions {
  stories?: 1 | 2 | null;
  hasPool?: boolean | null;
  fileName: string;
}

function cleanLabelText(raw: string): string {
  return raw
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/\\P/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

function inferRoomType(text: string): { type: RoomFunctionType; shortLabel: string; desc: string } | null {
  const s = text.toLowerCase();
  if (/(living|great room|salon|parlor|hall)/.test(s)) {
    return {
      type: 'living',
      shortLabel: 'Living',
      desc: 'Primary living area imported from your CAD floor plan.',
    };
  }
  if (/(dining|breakfast)/.test(s)) {
    return {
      type: 'dining',
      shortLabel: 'Dining',
      desc: 'Dining space aligned directly to the imported plan geometry.',
    };
  }
  if (/(kitchen|pantry|kitchenette)/.test(s)) {
    return {
      type: 'kitchen',
      shortLabel: 'Kitchen',
      desc: 'Kitchen zone furnished inside the imported CAD boundaries.',
    };
  }
  if (/(master|primary|main bed|suite)/.test(s)) {
    return {
      type: 'primary-bedroom',
      shortLabel: 'Primary',
      desc: 'Primary bedroom suite reconstructed from your CAD drawing.',
    };
  }
  if (/(bed|guest|br\s*\d|room\s*\d)/.test(s)) {
    return {
      type: 'bedroom',
      shortLabel: 'Bedroom',
      desc: 'Secondary bedroom proportioned from the imported CAD layout.',
    };
  }
  if (/(bath|wc|toilet|restroom|shower|ensuite|powder)/.test(s)) {
    return {
      type: 'bathroom',
      shortLabel: 'Bath',
      desc: 'Bathroom fitted with soaking tub, vanity, and porcelain tile.',
    };
  }
  if (/(study|office|library|work|den)/.test(s)) {
    return {
      type: 'study',
      shortLabel: 'Study',
      desc: 'Dedicated workspace reconstructed from your floor plan.',
    };
  }
  if (/(lounge|family|media|patio|terrace|sit)/.test(s)) {
    return {
      type: 'lounge',
      shortLabel: 'Lounge',
      desc: 'Relaxed seating lounge placed per the imported CAD diagram.',
    };
  }
  if (/(foyer|entry|vestibule|porch|lobby)/.test(s)) {
    return {
      type: 'foyer',
      shortLabel: 'Foyer',
      desc: 'Arrival foyer welcoming visitors from the north entry.',
    };
  }
  return null;
}

function titleCase(str: string): string {
  return str
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .slice(0, 36);
}

function baseNameFromFile(fileName: string): string {
  const stem = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stem) return 'Imported CAD Residence';
  return titleCase(stem).slice(0, 44);
}

function detectScale(rawW: number, rawD: number): { scale: number; units: string } {
  const span = Math.max(rawW, rawD);
  if (span > 1000) return { scale: 0.001, units: 'mm' };
  if (span > 120) return { scale: 0.01, units: 'cm' };
  if (span > 26) return { scale: 0.3048, units: 'ft' };
  return { scale: 1.0, units: 'm' };
}

function dxfInsUnitsToMeta(insUnits: number | null): { scale: number; units: string; explicit: boolean } | null {
  switch (insUnits) {
    case 1: return { scale: 0.0254, units: 'in', explicit: true };
    case 2: return { scale: 0.3048, units: 'ft', explicit: true };
    case 4: return { scale: 0.001, units: 'mm', explicit: true };
    case 5: return { scale: 0.01, units: 'cm', explicit: true };
    case 6: return { scale: 1.0, units: 'm', explicit: true };
    default: return null;
  }
}

function finalizeGeometry(
  format: 'DXF' | 'SVG',
  rawSegments: RawSegment[],
  rawLabels: RawLabel[],
  opts: CadParseOptions,
  insUnits: number | null = null
): CadParseResult {
  if (rawSegments.length === 0) {
    throw new Error(`No drawable wall lines or shapes were found in this ${format} file.`);
  }

  // Prefer wall layers when DXF carries mixed annotation/furniture layers
  const wallLayerRegex = /(wall|a-wall|struct|arch|shell|outline|perim|plan)/i;
  const wallTagged = rawSegments.filter((s) => wallLayerRegex.test(s.layer));
  const nonAnno = rawSegments.filter(
    (s) => !/(dim|title|border|hatch|text|note|anno|grid|furn)/i.test(s.layer)
  );
  const chosen = wallTagged.length >= 4 ? wallTagged : nonAnno.length >= 4 ? nonAnno : rawSegments;

  // Compute bounding box
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of chosen) {
    minX = Math.min(minX, s.x1, s.x2);
    maxX = Math.max(maxX, s.x1, s.x2);
    minY = Math.min(minY, s.y1, s.y2);
    maxY = Math.max(maxY, s.y1, s.y2);
  }
  const rawW = maxX - minX;
  const rawD = maxY - minY;
  if (!Number.isFinite(rawW) || !Number.isFinite(rawD) || rawW < 0.01 || rawD < 0.01) {
    throw new Error(`The ${format} drawing bounds appear empty or degenerate.`);
  }

  // Detect architectural element layers from raw CAD linework
  const doorSegs = rawSegments.filter((s) => /(door|a-door|opening|swing)/i.test(s.layer));
  const winSegs = rawSegments.filter((s) => /(win|glaz|a-glaz|fenestration)/i.test(s.layer));
  const colSegs = rawSegments.filter((s) => /(col|pillar|struct-col|s-col)/i.test(s.layer));
  const beamSegs = rawSegments.filter((s) => /(beam|s-beam|lintel)/i.test(s.layer));
  const stairSegs = rawSegments.filter((s) => /(stair|step|riser|a-stair)/i.test(s.layer));
  const balcSegs = rawSegments.filter((s) => /(balc|terrace|deck|veranda)/i.test(s.layer));

  const headerUnit = format === 'DXF' ? dxfInsUnitsToMeta(insUnits) : null;
  const detected =
    headerUnit ??
    (format === 'DXF'
      ? { ...detectScale(rawW, rawD), explicit: false }
      : { scale: 1, units: 'vector', explicit: false });
  let scaledW = rawW * detected.scale;
  let scaledD = rawD * detected.scale;

  // Fit smoothly inside our residential lot (11.5..17.5 m wide, 7.6..11.4 m deep) preserving aspect
  const targetMaxW = 16.5;
  const targetMaxD = 11.2;
  const targetMinSpan = 11.5;
  let fitFactor = 1.0;
  if (scaledW > targetMaxW || scaledD > targetMaxD) {
    fitFactor = Math.min(targetMaxW / scaledW, targetMaxD / scaledD);
  } else if (Math.max(scaledW, scaledD) < targetMinSpan) {
    fitFactor = Math.min(targetMaxW / scaledW, targetMaxD / scaledD, targetMinSpan / Math.max(scaledW, scaledD));
  }

  const totalScale = detected.scale * fitFactor;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const footprintWidth = Math.max(11.0, Math.min(17.5, Math.round(rawW * totalScale * 10) / 10));
  const footprintDepth = Math.max(7.6, Math.min(11.6, Math.round(rawD * totalScale * 10) / 10));

  // Normalize segments into world meters (center 0,0) and deduplicate near-identical segments
  const seen = new Set<string>();
  const cadWalls: ParsedCadSegment[] = [];
  for (const s of chosen) {
    const x1 = Math.round((s.x1 - cx) * totalScale * 100) / 100;
    const z1 = Math.round((s.y1 - cy) * totalScale * 100) / 100;
    const x2 = Math.round((s.x2 - cx) * totalScale * 100) / 100;
    const z2 = Math.round((s.y2 - cy) * totalScale * 100) / 100;
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.25) continue;

    // Canonical direction key for dedup
    const forward = x1 < x2 || (x1 === x2 && z1 <= z2);
    const key = forward
      ? `${x1.toFixed(1)},${z1.toFixed(1)}:${x2.toFixed(1)},${z2.toFixed(1)}`
      : `${x2.toFixed(1)},${z2.toFixed(1)}:${x1.toFixed(1)},${z1.toFixed(1)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // Outer perimeter segments get slightly thicker architectural masonry
    const isOuter =
      Math.abs(Math.abs(x1) - footprintWidth / 2) < 0.45 &&
      Math.abs(Math.abs(x2) - footprintWidth / 2) < 0.45;
    const isOuterZ =
      Math.abs(Math.abs(z1) - footprintDepth / 2) < 0.45 &&
      Math.abs(Math.abs(z2) - footprintDepth / 2) < 0.45;

    cadWalls.push({
      x1,
      z1,
      x2,
      z2,
      thickness: isOuter || isOuterZ ? 0.22 : 0.14,
      level: 1,
    });
    if (cadWalls.length >= 360) break;
  }

  if (cadWalls.length === 0) {
    throw new Error(`No usable wall segments remained after scaling this ${format} file.`);
  }

  // Convert text annotations to typed rooms
  const rooms: CadParseResult['rooms'] = [];
  const usedIds = new Set<string>();
  const halfW = footprintWidth / 2;
  const halfD = footprintDepth / 2;

  for (const lbl of rawLabels) {
    const clean = cleanLabelText(lbl.text);
    const match = inferRoomType(clean);
    if (!match) continue;
    const lx = (lbl.x - cx) * totalScale;
    const lz = (lbl.y - cy) * totalScale;
    if (Math.abs(lx) > halfW + 0.6 || Math.abs(lz) > halfD + 0.6) continue;

    let id: string = match.type;
    let n = 2;
    while (usedIds.has(id)) {
      id = `${match.type}-${n++}`;
    }
    usedIds.add(id);

    // Assign a conservative furnishing rectangle around each detected room label
    const rw = match.type === 'living' || match.type === 'primary-bedroom' ? 4.4 : 3.4;
    const rd = match.type === 'bathroom' || match.type === 'foyer' ? 2.9 : 3.6;
    const rx1 = Math.max(-halfW + 0.3, Math.min(halfW - 1.2, lx - rw / 2));
    const rx2 = Math.min(halfW - 0.3, Math.max(rx1 + 1.8, lx + rw / 2));
    const rz1 = Math.max(-halfD + 0.3, Math.min(halfD - 1.2, lz - rd / 2));
    const rz2 = Math.min(halfD - 0.3, Math.max(rz1 + 1.8, lz + rd / 2));

    rooms.push({
      id,
      name: titleCase(clean) || match.shortLabel,
      shortLabel: match.shortLabel,
      level: 1,
      type: match.type,
      description: match.desc,
      cadRect: [
        Math.round(rx1 * 100) / 100,
        Math.round(rz1 * 100) / 100,
        Math.round(rx2 * 100) / 100,
        Math.round(rz2 * 100) / 100,
      ],
    });
    if (rooms.length >= 10) break;
  }

  // Fallback room labels if the CAD file contained pure linework with zero room text
  if (rooms.length < 2) {
    rooms.length = 0;
    const defaults: Array<{ id: string; name: string; shortLabel: string; type: RoomFunctionType; desc: string }> = [
      { id: 'living', name: 'Main Living Space', shortLabel: 'Living', type: 'living', desc: 'Open living area placed inside your imported CAD geometry.' },
      { id: 'dining', name: 'Dining Zone', shortLabel: 'Dining', type: 'dining', desc: 'Dining room mapped onto your imported floor plan.' },
      { id: 'kitchen', name: 'Kitchen Area', shortLabel: 'Kitchen', type: 'kitchen', desc: 'Kitchen suite inside the reconstructed CAD shell.' },
      { id: 'primary-bedroom', name: 'Primary Suite', shortLabel: 'Primary', type: 'primary-bedroom', desc: 'Main bedroom suite within the imported footprint.' },
    ];
    defaults.forEach((d) => {
      rooms.push({
        id: d.id,
        name: d.name,
        shortLabel: d.shortLabel,
        level: 1,
        type: d.type,
        description: d.desc,
      });
    });
  }

  const stories: 1 | 2 = opts.stories === 2 ? 2 : 1;
  const hasPool = typeof opts.hasPool === 'boolean' ? opts.hasPool : true;

  // If user requested 2 stories on a single-sheet CAD drawing, duplicate upper walls cleanly
  const finalWalls = [...cadWalls];
  if (stories === 2) {
    cadWalls.slice(0, 120).forEach((w) => {
      finalWalls.push({ ...w, level: 2 });
    });
    const upperRooms: CadParseResult['rooms'] = [
      {
        id: 'upper-primary',
        name: 'Upper Primary Suite',
        shortLabel: 'Primary',
        level: 2,
        type: 'primary-bedroom',
        description: 'Upper-level primary suite aligned over the imported CAD footprint.',
      },
      {
        id: 'upper-bath',
        name: 'Upper Spa Bath',
        shortLabel: 'Bath',
        level: 2,
        type: 'bathroom',
        description: 'Upper bathroom suite with soaking tub and double vanity.',
      },
      {
        id: 'upper-lounge',
        name: 'Upper Gallery Lounge',
        shortLabel: 'Lounge',
        level: 2,
        type: 'lounge',
        description: 'Daylit upper gallery lounge overlooking the site.',
      },
    ];
    rooms.push(...upperRooms.slice(0, Math.max(0, 10 - rooms.length)));
  }

  const clarificationsNeeded: string[] = [];
  if (!detected.explicit) {
    clarificationsNeeded.push(
      `Drawing units were not declared in the ${format} file (assumed "${detected.units}"). Confirm real-world scale before fabrication.`
    );
  }
  if (fitFactor !== 1) {
    clarificationsNeeded.push(
      `Plan bounds (${scaledW.toFixed(1)} × ${scaledD.toFixed(1)} m) were scaled to fit the preview lot (${footprintWidth} × ${footprintDepth} m). Use Blender Studio export for exact unscaled dimensions.`
    );
  }
  if (rawLabels.length === 0) {
    clarificationsNeeded.push(
      'No room labels were detected in the CAD file; default room assignments were proposed.'
    );
  }
  if (doorSegs.length === 0 || winSegs.length === 0) {
    clarificationsNeeded.push(
      'Dedicated door/window CAD layers were not separated (e.g. A-DOOR / A-GLAZ). Verify opening swings and sill heights in Blender.'
    );
  }
  if (opts.stories == null) {
    clarificationsNeeded.push(
      'Confirm total building levels (single-story vs. multi-story) and structural floor-to-floor height.'
    );
  }

  return {
    name: baseNameFromFile(opts.fileName),
    tagline: `Imported ${format} Plan · ${cadWalls.length} Walls`,
    stories,
    footprintWidth,
    footprintDepth,
    wallHeight: 3.1,
    roofType: 'flat',
    palette: {
      exteriorWall: '#ece6da',
      accentCladding: 'cedar',
      roofColor: '#363a3f',
      flooring: 'oak',
      lightingPreset: 'golden',
    },
    features: {
      hasPool,
      hasSolar: true,
      hasSkylight: true,
      hasBalcony: stories === 2,
      treeCount: 8,
    },
    rooms,
    cadWalls: finalWalls,
    cadStats: {
      format,
      fileName: opts.fileName.slice(0, 64),
      wallCount: cadWalls.length,
      roomCount: rooms.length,
      detectedUnits: `${detected.units}${fitFactor !== 1 ? ' (fit)' : ''}`,
    },
    planAnalysis: {
      scaleStatus: detected.explicit ? 'explicit' : 'inferred',
      detectedUnits: detected.units,
      wallThicknessExteriorM: 0.22,
      wallThicknessInteriorM: 0.14,
      elements: {
        doors: Math.max(rooms.length, Math.round(doorSegs.length / 2)),
        windows: Math.max(0, Math.round(winSegs.length / 2)),
        columns: Math.round(colSegs.length / 4),
        beams: beamSegs.length,
        staircases: stairSegs.length > 0 ? Math.max(1, Math.round(stairSegs.length / 8)) : stories === 2 ? 1 : 0,
        balconies: balcSegs.length > 0 ? Math.max(1, Math.round(balcSegs.length / 4)) : stories === 2 ? 1 : 0,
      },
      roomDimensions: rooms.map((r) => ({
        name: r.name,
        level: r.level,
        type: r.type,
        ...(r.cadRect
          ? {
              widthM: Math.round((r.cadRect[2] - r.cadRect[0]) * 10) / 10,
              depthM: Math.round((r.cadRect[3] - r.cadRect[1]) * 10) / 10,
              areaSqm: Math.round((r.cadRect[2] - r.cadRect[0]) * (r.cadRect[3] - r.cadRect[1]) * 10) / 10,
            }
          : {}),
      })),
      clarificationsNeeded,
      notes: `${format} vector parser extracted ${cadWalls.length} walls across ${chosen.length} source segments.`,
    },
  };
}

/**
 * Pure TypeScript AutoCAD ASCII DXF parser supporting LINE, LWPOLYLINE, POLYLINE/VERTEX, TEXT & MTEXT.
 */
export function parseDxfToBlueprint(text: string, opts: CadParseOptions): CadParseResult {
  const rawLines = text.split(/\r?\n/);
  const pairs: Array<[number, string]> = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = Number(rawLines[i].trim());
    if (!Number.isFinite(code)) continue;
    pairs.push([code, rawLines[i + 1].trim()]);
  }

  let inHeader = false;
  let lastHeaderVar = '';
  let insUnits: number | null = null;
  let inEntities = false;
  let entityType = '';
  let layer = '0';
  let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
  let flag70 = 0;
  let textVal = '';
  let polyVerts: Array<[number, number]> = [];
  let inPolyline = false;
  let pendingVx: number | null = null;

  const segments: RawSegment[] = [];
  const labels: RawLabel[] = [];

  const flushEntity = () => {
    if (!entityType) return;
    if (entityType === 'LINE') {
      segments.push({ x1, y1, x2, y2, layer });
    } else if (entityType === 'LWPOLYLINE' || entityType === 'SEQEND') {
      for (let i = 0; i + 1 < polyVerts.length; i++) {
        segments.push({
          x1: polyVerts[i][0],
          y1: polyVerts[i][1],
          x2: polyVerts[i + 1][0],
          y2: polyVerts[i + 1][1],
          layer,
        });
      }
      if ((flag70 & 1) === 1 && polyVerts.length >= 3) {
        const first = polyVerts[0];
        const last = polyVerts[polyVerts.length - 1];
        segments.push({ x1: last[0], y1: last[1], x2: first[0], y2: first[1], layer });
      }
      polyVerts = [];
      inPolyline = false;
    } else if (entityType === 'TEXT' || entityType === 'MTEXT') {
      if (textVal.trim()) {
        labels.push({ x: x1, y: y1, text: textVal, layer });
      }
    }
    entityType = '';
    layer = '0';
    flag70 = 0;
    textVal = '';
    x1 = 0; y1 = 0; x2 = 0; y2 = 0;
    pendingVx = null;
  };

  for (let i = 0; i < pairs.length; i++) {
    const [code, val] = pairs[i];
    if (code === 2 && val === 'HEADER') {
      inHeader = true;
      continue;
    }
    if (code === 0 && val === 'ENDSEC' && inHeader) {
      inHeader = false;
      continue;
    }
    if (inHeader) {
      if (code === 9) {
        lastHeaderVar = val;
      } else if (lastHeaderVar === '$INSUNITS' && code === 70) {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) insUnits = parsed;
      }
      continue;
    }
    if (code === 2 && val === 'ENTITIES') {
      inEntities = true;
      continue;
    }
    if (code === 0 && val === 'ENDSEC' && inEntities) {
      flushEntity();
      inEntities = false;
      continue;
    }
    if (!inEntities) continue;

    if (code === 0) {
      if (val === 'VERTEX' && inPolyline) {
        pendingVx = null;
        continue;
      }
      if (val === 'SEQEND' && inPolyline) {
        entityType = 'SEQEND';
        flushEntity();
        continue;
      }
      flushEntity();
      entityType = val;
      if (val === 'POLYLINE') {
        inPolyline = true;
        polyVerts = [];
      } else if (val === 'LWPOLYLINE') {
        polyVerts = [];
      }
      continue;
    }

    if (code === 8) {
      layer = val;
    } else if (code === 70) {
      flag70 = Number(val) || 0;
    } else if (code === 1) {
      textVal += val;
    } else if (code === 3 && entityType === 'MTEXT') {
      textVal += val;
    } else if (code === 10) {
      const n = Number(val);
      if (!Number.isFinite(n)) continue;
      if (entityType === 'LWPOLYLINE' || inPolyline) {
        pendingVx = n;
      } else {
        x1 = n;
      }
    } else if (code === 20) {
      const n = Number(val);
      if (!Number.isFinite(n)) continue;
      if ((entityType === 'LWPOLYLINE' || inPolyline) && pendingVx !== null) {
        polyVerts.push([pendingVx, n]);
        pendingVx = null;
      } else {
        y1 = n;
      }
    } else if (code === 11) {
      const n = Number(val);
      if (Number.isFinite(n)) x2 = n;
    } else if (code === 21) {
      const n = Number(val);
      if (Number.isFinite(n)) y2 = n;
    }
  }
  flushEntity();

  return finalizeGeometry('DXF', segments, labels, opts, insUnits);
}

function getAttr(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i');
  const m = re.exec(tag);
  return m ? m[1] : null;
}

function getNumAttr(tag: string, name: string, fallback = 0): number {
  const raw = getAttr(tag, name);
  if (raw === null) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function parsePointsList(pointsStr: string): Array<[number, number]> {
  const nums = pointsStr
    .trim()
    .split(/[\s,]+/)
    .map((v) => Number.parseFloat(v))
    .filter((n) => Number.isFinite(n));
  const out: Array<[number, number]> = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    out.push([nums[i], nums[i + 1]]);
  }
  return out;
}

/**
 * Safe, non-executing SVG vector parser: strips DTD/ENTITY/scripts and extracts only
 * numeric line/rect/polyline/polygon coordinates and plain text room labels.
 */
export function parseSvgToBlueprint(text: string, opts: CadParseOptions): CadParseResult {
  if (/<!ENTITY|<!DOCTYPE/i.test(text)) {
    throw new Error('SVG files with DTD or entity declarations are not supported.');
  }
  // Remove dangerous or non-geometric containers before scanning
  const stripped = text
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const segments: RawSegment[] = [];
  const labels: RawLabel[] = [];

  // <line ... />
  for (const m of stripped.matchAll(/<line\b[^>]*>/gi)) {
    const tag = m[0];
    segments.push({
      x1: getNumAttr(tag, 'x1'),
      y1: getNumAttr(tag, 'y1'),
      x2: getNumAttr(tag, 'x2'),
      y2: getNumAttr(tag, 'y2'),
      layer: getAttr(tag, 'id') || 'wall',
    });
  }

  // <rect ... />
  for (const m of stripped.matchAll(/<rect\b[^>]*>/gi)) {
    const tag = m[0];
    const x = getNumAttr(tag, 'x');
    const y = getNumAttr(tag, 'y');
    const w = getNumAttr(tag, 'width');
    const h = getNumAttr(tag, 'height');
    if (w <= 0 || h <= 0) continue;
    const layer = getAttr(tag, 'id') || 'wall';
    segments.push(
      { x1: x, y1: y, x2: x + w, y2: y, layer },
      { x1: x + w, y1: y, x2: x + w, y2: y + h, layer },
      { x1: x + w, y1: y + h, x2: x, y2: y + h, layer },
      { x1: x, y1: y + h, x2: x, y2: y, layer }
    );
  }

  // <polyline ... /> and <polygon ... />
  for (const m of stripped.matchAll(/<(polyline|polygon)\b[^>]*>/gi)) {
    const kind = m[1].toLowerCase();
    const tag = m[0];
    const ptsAttr = getAttr(tag, 'points');
    if (!ptsAttr) continue;
    const pts = parsePointsList(ptsAttr);
    const layer = getAttr(tag, 'id') || 'wall';
    for (let i = 0; i + 1 < pts.length; i++) {
      segments.push({
        x1: pts[i][0],
        y1: pts[i][1],
        x2: pts[i + 1][0],
        y2: pts[i + 1][1],
        layer,
      });
    }
    if (kind === 'polygon' && pts.length >= 3) {
      segments.push({
        x1: pts[pts.length - 1][0],
        y1: pts[pts.length - 1][1],
        x2: pts[0][0],
        y2: pts[0][1],
        layer,
      });
    }
  }

  // <text x="..." y="...">...</text>
  for (const m of stripped.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
    const attrs = m[1];
    const inner = m[2].replace(/<[^>]*>/g, ' ');
    const txt = cleanLabelText(inner);
    if (!txt) continue;
    labels.push({
      x: getNumAttr(attrs, 'x'),
      y: getNumAttr(attrs, 'y'),
      text: txt,
      layer: 'text',
    });
  }

  return finalizeGeometry('SVG', segments, labels, opts);
}
