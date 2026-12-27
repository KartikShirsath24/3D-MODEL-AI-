import type {
  ArchitecturalBlueprint,
  BlueprintRoomSpec,
  CanonicalBuildingSpec,
  CanonicalColumn,
  CanonicalOpening,
  CanonicalRoomZone,
  CanonicalStairCore,
  CanonicalWallSegment,
  RoomFunctionType,
} from '../data/blueprintTypes';
import { computeVillaStairPlan, runArchitectBrain } from './architectBrain';

const EXT_WALL_T = 0.28;
const INT_WALL_T = 0.14;
const EXT_INSET = 0.14; // centerline of exterior wall from footprint edge

function roomRole(type: RoomFunctionType): CanonicalRoomZone['role'] {
  if (type === 'living' || type === 'dining' || type === 'lounge' || type === 'verandah' || type === 'balcony') return 'public';
  if (type === 'kitchen' || type === 'bathroom' || type === 'utility') return 'wet';
  if (type === 'foyer' || type === 'parking') return 'circulation';
  return 'private';
}

function chooseOpeningForRoom(
  type: RoomFunctionType | null,
  segLen: number,
  wallH: number,
  edge: 'north' | 'south' | 'east' | 'west',
  level: 1 | 2,
  idPrefix: string
): CanonicalOpening | null {
  if (segLen < 1.35) return null;
  const maxOpenW = Math.max(0.75, segLen - 0.56); // >= 0.28m solid pier each side

  // Bathroom: privacy frosted clerestory window (never exposes tub/toilet to clear full glazing!)
  if (type === 'bathroom') {
    const w = Math.min(1.65, maxOpenW);
    return {
      id: `${idPrefix}-bath-win`,
      type: 'frosted-window',
      offsetM: (segLen - w) / 2,
      widthM: w,
      sillM: Math.min(1.65, wallH - 0.9),
      headM: wallH - 0.28,
      label: 'Privacy Clerestory',
    };
  }

  // Kitchen / Utility: counter-clearance ribbon window
  if (type === 'kitchen' || type === 'utility') {
    const w = Math.min(type === 'utility' ? 1.5 : 2.6, maxOpenW);
    return {
      id: `${idPrefix}-kit-win`,
      type: 'window',
      offsetM: (segLen - w) / 2,
      widthM: w,
      sillM: 1.12,
      headM: wallH - 0.36,
      label: type === 'utility' ? 'Utility Vent Window' : 'Kitchen Ribbon Window',
    };
  }

  // Open covered outdoor zones (Verandah / Balcony / Parking)
  if (type === 'verandah' || type === 'balcony' || type === 'parking') {
    const w = Math.min(segLen - 0.6, Math.max(1.8, segLen * 0.8));
    return {
      id: `${idPrefix}-open-bay`,
      type: 'sliding-door',
      offsetM: (segLen - w) / 2,
      widthM: w,
      sillM: 0,
      headM: Math.min(wallH - 0.14, 2.86),
      label:
        type === 'parking'
          ? 'Parking Entry Opening'
          : type === 'balcony'
            ? 'Balcony Opening'
            : 'Verandah Opening',
    };
  }

  // Living / Dining / Lounge on South terrace: wide floor-to-ceiling sliding glass door
  if ((type === 'living' || type === 'dining' || type === 'lounge') && edge === 'south' && segLen >= 2.1) {
    const w = Math.min(segLen - 0.72, Math.max(1.8, segLen * 0.78));
    return {
      id: `${idPrefix}-slider`,
      type: 'sliding-door',
      offsetM: (segLen - w) / 2,
      widthM: w,
      sillM: 0,
      headM: Math.min(wallH - 0.14, 2.86),
      label: 'Terrace Sliding Glazing',
    };
  }

  // Living / Dining / Lounge on East/West or upper South: generous picture window
  if (type === 'living' || type === 'dining' || type === 'lounge') {
    const w = Math.min(3.2, maxOpenW);
    return {
      id: `${idPrefix}-pic-win`,
      type: 'window',
      offsetM: (segLen - w) / 2,
      widthM: w,
      sillM: level === 1 && edge !== 'north' ? 0.22 : 0.45,
      headM: wallH - 0.28,
      label: 'Panoramic Window',
    };
  }

  // Primary Bedroom / Bedroom: framed window leaving solid wall flanks for headboard & nightstands
  if (type === 'primary-bedroom' || type === 'bedroom') {
    const w = Math.min(edge === 'south' ? 2.6 : 1.9, maxOpenW);
    return {
      id: `${idPrefix}-bed-win`,
      type: edge === 'south' && level === 2 ? 'sliding-door' : 'window',
      offsetM: (segLen - w) / 2,
      widthM: w,
      sillM: edge === 'south' && level === 2 ? 0 : 0.72,
      headM: wallH - 0.34,
      label: edge === 'south' && level === 2 ? 'Balcony Slider' : 'Bedroom Window',
    };
  }

  // Study / Foyer / Default
  const w = Math.min(1.9, maxOpenW);
  return {
    id: `${idPrefix}-std-win`,
    type: 'window',
    offsetM: (segLen - w) / 2,
    widthM: w,
    sillM: 0.85,
    headM: wallH - 0.32,
    label: 'Daylight Window',
  };
}

/**
 * Picks the dominant room adjoining an exterior wall segment midpoint so every
 * exterior window/slider matches the room directly behind it.
 */
function findAdjoiningRoom(
  rooms: CanonicalRoomZone[],
  edge: 'north' | 'south' | 'east' | 'west',
  coord: number
): CanonicalRoomZone | null {
  let best: CanonicalRoomZone | null = null;
  let bestDist = Infinity;
  for (const r of rooms) {
    const edgeMatch =
      edge === 'north'
        ? Math.abs(r.z1 - Math.min(...rooms.map((q) => q.z1))) < 0.6
        : edge === 'south'
          ? Math.abs(r.z2 - Math.max(...rooms.map((q) => q.z2))) < 0.6
          : edge === 'west'
            ? Math.abs(r.x1 - Math.min(...rooms.map((q) => q.x1))) < 0.6
            : Math.abs(r.x2 - Math.max(...rooms.map((q) => q.x2))) < 0.6;
    if (!edgeMatch) continue;
    const spanMin = edge === 'north' || edge === 'south' ? r.x1 : r.z1;
    const spanMax = edge === 'north' || edge === 'south' ? r.x2 : r.z2;
    if (coord >= spanMin - 0.05 && coord <= spanMax + 0.05) {
      return r;
    }
    const d = Math.min(Math.abs(coord - spanMin), Math.abs(coord - spanMax));
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

/**
 * Splits a floor into smart, non-overlapping room zones:
 * - Sunlit South row gets living / dining / lounge / primary-bedroom
 * - North row gets foyer / kitchen / study / bathroom (with wet rooms grouped adjacently!)
 * - Respects exact imported CAD rects when present.
 */
function solveFloorZones(
  specs: BlueprintRoomSpec[],
  level: 1 | 2,
  halfW: number,
  halfD: number
): CanonicalRoomZone[] {
  const pad = EXT_WALL_T;
  const xMin = -halfW + pad;
  const xMax = halfW - pad;
  const zMin = -halfD + pad;
  const zMax = halfD - pad;
  if (specs.length === 0) return [];

  const hasCustomRects = specs.some((s) => Array.isArray(s.cadRect) && s.cadRect.length === 4);
  if (hasCustomRects) {
    return specs.map((spec, idx) => {
      let x1 = xMin;
      let z1 = zMin;
      let x2 = xMax;
      let z2 = zMax;
      if (spec.cadRect) {
        x1 = Math.max(xMin, Math.min(xMax - 1.2, Math.min(spec.cadRect[0], spec.cadRect[2])));
        x2 = Math.min(xMax, Math.max(x1 + 1.2, Math.max(spec.cadRect[0], spec.cadRect[2])));
        z1 = Math.max(zMin, Math.min(zMax - 1.2, Math.min(spec.cadRect[1], spec.cadRect[3])));
        z2 = Math.min(zMax, Math.max(z1 + 1.2, Math.max(spec.cadRect[1], spec.cadRect[3])));
      } else {
        const w = (xMax - xMin) / specs.length;
        x1 = xMin + idx * w;
        x2 = x1 + w;
      }
      return {
        id: spec.id,
        name: spec.name,
        shortLabel: spec.shortLabel,
        level,
        type: spec.type,
        role: roomRole(spec.type),
        x1,
        z1,
        x2,
        z2,
        description: spec.description,
        areaSqm: Math.round((x2 - x1) * (z2 - z1)),
        featureWallEdge: 'north',
        daylightEdge: z2 >= zMax - 0.5 ? 'south' : 'north',
      };
    });
  }

  if (specs.length === 1) {
    const s = specs[0];
    return [
      {
        id: s.id,
        name: s.name,
        shortLabel: s.shortLabel,
        level,
        type: s.type,
        role: roomRole(s.type),
        x1: xMin,
        z1: zMin,
        x2: xMax,
        z2: zMax,
        description: s.description,
        areaSqm: Math.round((xMax - xMin) * (zMax - zMin)),
        featureWallEdge: 'north',
        daylightEdge: 'south',
      },
    ];
  }

  // Sort South-preferred rooms first, and group wet rooms (kitchen, bathroom) together on North
  const scoreSouth = (t: RoomFunctionType) => {
    if (t === 'living' || t === 'primary-bedroom') return 5;
    if (t === 'dining' || t === 'lounge') return 4;
    if (t === 'bedroom') return 2;
    return 0;
  };
  const scoreNorthOrder = (t: RoomFunctionType) => {
    if (t === 'study') return 0;
    if (t === 'foyer') return 1;
    if (t === 'bathroom') return 2;
    if (t === 'kitchen') return 3;
    return 4;
  };

  const sorted = [...specs].sort((a, b) => scoreSouth(b.type) - scoreSouth(a.type));
  const southCount = Math.max(1, Math.ceil(sorted.length / 2));
  const southRooms = sorted.slice(0, southCount);
  const northRooms = sorted
    .slice(southCount)
    .sort((a, b) => scoreNorthOrder(a.type) - scoreNorthOrder(b.type));

  // Give the sunlit South public/primary row slightly more depth (54% of depth)
  const zSplit =
    northRooms.length > 0
      ? zMin + (zMax - zMin) * 0.46
      : zMin;

  // Weight widths realistically so bathrooms stay compact (0.72x) while living/primary feel generous (1.25x)
  const roomWeight = (t: RoomFunctionType) => {
    if (t === 'living' || t === 'primary-bedroom') return 1.28;
    if (t === 'kitchen' || t === 'dining') return 1.05;
    if (t === 'bathroom') return 0.72;
    return 0.92;
  };

  const packRow = (
    row: BlueprintRoomSpec[],
    rowZ1: number,
    rowZ2: number,
    daylightEdge: 'south' | 'north'
  ): CanonicalRoomZone[] => {
    const totalW = xMax - xMin;
    const sumWt = row.reduce((acc, s) => acc + roomWeight(s.type), 0);
    let cursor = xMin;
    return row.map((s, idx) => {
      const rw = idx === row.length - 1 ? xMax - cursor : (totalW * roomWeight(s.type)) / sumWt;
      const x1 = cursor;
      const x2 = cursor + rw;
      cursor = x2;
      return {
        id: s.id,
        name: s.name,
        shortLabel: s.shortLabel,
        level,
        type: s.type,
        role: roomRole(s.type),
        x1,
        z1: rowZ1,
        x2,
        z2: rowZ2,
        description: s.description,
        areaSqm: Math.max(4, Math.round((x2 - x1) * (rowZ2 - rowZ1))),
        featureWallEdge: daylightEdge === 'south' ? 'north' : 'south',
        daylightEdge,
      };
    });
  };

  const out = packRow(southRooms, zSplit, zMax, 'south');
  if (northRooms.length > 0) {
    out.push(...packRow(northRooms, zMin, zSplit, 'north'));
  }
  return out;
}

function segmentIntersectsRect(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  rx1: number,
  rz1: number,
  rx2: number,
  rz2: number,
  pad = 0.08
): boolean {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minZ = Math.min(z1, z2);
  const maxZ = Math.max(z1, z2);
  return !(maxX < rx1 - pad || minX > rx2 + pad || maxZ < rz1 - pad || minZ > rz2 + pad);
}

/**
 * Builds exterior walls SPLIT cleanly at every interior partition join coordinate
 * so interior walls NEVER terminate inside a glass window or sliding door!
 */
function buildMatchedExteriorWalls(
  level: 1 | 2,
  rooms: CanonicalRoomZone[],
  halfW: number,
  halfD: number,
  wallH: number,
  splitXCoords: number[],
  splitZCoords: number[],
  hasFrontEntryDoor: boolean
): CanonicalWallSegment[] {
  const walls: CanonicalWallSegment[] = [];
  const xMin = -halfW + EXT_INSET;
  const xMax = halfW - EXT_INSET;
  const zMin = -halfD + EXT_INSET;
  const zMax = halfD - EXT_INSET;

  const dedupeSorted = (vals: number[], lo: number, hi: number) => {
    const clamped = vals
      .filter((v) => v > lo + 0.55 && v < hi - 0.55)
      .sort((a, b) => a - b);
    const out = [lo];
    for (const v of clamped) {
      if (v - out[out.length - 1] >= 0.65) out.push(v);
    }
    if (hi - out[out.length - 1] < 0.65 && out.length > 1) {
      out[out.length - 1] = hi;
    } else {
      out.push(hi);
    }
    return out;
  };

  // North edge (-halfD) — include front entry door + sidelight splits on Level 1!
  const northSplits = hasFrontEntryDoor
    ? [...splitXCoords, -1.65, 0.72]
    : splitXCoords;
  const nPts = dedupeSorted(northSplits, xMin, xMax);
  for (let i = 0; i < nPts.length - 1; i++) {
    const sx1 = nPts[i];
    const sx2 = nPts[i + 1];
    const segLen = sx2 - sx1;
    const midX = (sx1 + sx2) / 2;
    const id = `ext-L${level}-N-${i}`;
    const openings: CanonicalOpening[] = [];
    if (hasFrontEntryDoor && sx1 <= 0 && sx2 >= 0) {
      // Reserve clean centered pivot front door X:[-0.62, +0.62] + frosted sidelight on West
      const doorW = Math.min(1.24, Math.max(0.95, segLen - 0.36));
      const doorOffset = Math.max(0.18, Math.min(segLen - doorW - 0.18, -doorW / 2 - sx1));
      openings.push({
        id: `${id}-entry-door`,
        type: 'entry-door',
        offsetM: doorOffset,
        widthM: doorW,
        sillM: 0,
        headM: Math.min(2.58, wallH - 0.32),
        hingeSide: 'end',
        swingDir: 1,
        label: 'Main Entry Door',
      });
      if (doorOffset >= 0.78) {
        const slW = Math.min(0.68, doorOffset - 0.22);
        openings.push({
          id: `${id}-sidelight`,
          type: 'frosted-window',
          offsetM: Math.max(0.12, doorOffset - slW - 0.12),
          widthM: slW,
          sillM: 0,
          headM: Math.min(2.58, wallH - 0.32),
          label: 'Entry Sidelight',
        });
      }
    } else {
      const rm = findAdjoiningRoom(rooms, 'north', midX);
      const op = chooseOpeningForRoom(rm?.type ?? null, segLen, wallH, 'north', level, id);
      if (op) openings.push(op);
    }
    walls.push({
      id,
      level,
      role: 'exterior',
      axis: 'x',
      x1: sx1,
      z1: zMin,
      x2: sx2,
      z2: zMin,
      thickness: EXT_WALL_T,
      materialRole: hasFrontEntryDoor && sx1 <= 0 && sx2 >= 0 ? 'accent' : 'extWall',
      openings,
    });
  }

  // South edge (+halfD)
  const sPts = dedupeSorted(splitXCoords, xMin, xMax);
  for (let i = 0; i < sPts.length - 1; i++) {
    const sx1 = sPts[i];
    const sx2 = sPts[i + 1];
    const midX = (sx1 + sx2) / 2;
    const id = `ext-L${level}-S-${i}`;
    const rm = findAdjoiningRoom(rooms, 'south', midX);
    const op = chooseOpeningForRoom(rm?.type ?? null, sx2 - sx1, wallH, 'south', level, id);
    walls.push({
      id,
      level,
      role: 'exterior',
      axis: 'x',
      x1: sx1,
      z1: zMax,
      x2: sx2,
      z2: zMax,
      thickness: EXT_WALL_T,
      materialRole: 'extWall',
      openings: op ? [op] : [],
    });
  }

  // West edge (-halfW) — warm cedar/accent wing
  const wPts = dedupeSorted(splitZCoords, zMin, zMax);
  for (let i = 0; i < wPts.length - 1; i++) {
    const sz1 = wPts[i];
    const sz2 = wPts[i + 1];
    const midZ = (sz1 + sz2) / 2;
    const id = `ext-L${level}-W-${i}`;
    const rm = findAdjoiningRoom(rooms, 'west', midZ);
    const op = chooseOpeningForRoom(rm?.type ?? null, sz2 - sz1, wallH, 'west', level, id);
    walls.push({
      id,
      level,
      role: 'exterior',
      axis: 'z',
      x1: xMin,
      z1: sz1,
      x2: xMin,
      z2: sz2,
      thickness: EXT_WALL_T,
      materialRole: 'accent',
      openings: op ? [op] : [],
    });
  }

  // East edge (+halfW)
  const ePts = dedupeSorted(splitZCoords, zMin, zMax);
  for (let i = 0; i < ePts.length - 1; i++) {
    const sz1 = ePts[i];
    const sz2 = ePts[i + 1];
    const midZ = (sz1 + sz2) / 2;
    const id = `ext-L${level}-E-${i}`;
    const rm = findAdjoiningRoom(rooms, 'east', midZ);
    const op = chooseOpeningForRoom(rm?.type ?? null, sz2 - sz1, wallH, 'east', level, id);
    walls.push({
      id,
      level,
      role: 'exterior',
      axis: 'z',
      x1: xMax,
      z1: sz1,
      x2: xMax,
      z2: sz2,
      thickness: EXT_WALL_T,
      materialRole: i === 0 ? 'extWall' : 'accent',
      openings: op ? [op] : [],
    });
  }

  return walls;
}

/**
 * Generates collision-free interior walls between adjacent solved room zones,
 * keeping every doorway well clear of the staircase cutout and front entry foyer!
 */
function buildInteriorWalls(
  level: 1 | 2,
  rooms: CanonicalRoomZone[],
  halfW: number,
  halfD: number,
  wallH: number,
  stair: CanonicalStairCore | undefined,
  solverNotes: string[]
): { walls: CanonicalWallSegment[]; splitX: number[]; splitZ: number[] } {
  const walls: CanonicalWallSegment[] = [];
  const drawn = new Set<string>();
  const splitX: number[] = [];
  const splitZ: number[] = [];
  const doorW = 0.92;
  const doorH = Math.min(2.18, wallH - 0.35);

  const interiorXLo = -halfW + EXT_WALL_T + 0.12;
  const interiorXHi = halfW - EXT_WALL_T - 0.12;
  const interiorZLo = -halfD + EXT_WALL_T + 0.12;
  const interiorZHi = halfD - EXT_WALL_T - 0.12;

  const pushWall = (
    axis: 'x' | 'z',
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    label: string,
    preferOffset: 'start' | 'end' = 'start'
  ) => {
    const key = `${axis}:${x1.toFixed(1)}:${z1.toFixed(1)}:${x2.toFixed(1)}:${z2.toFixed(1)}`;
    if (drawn.has(key)) return;
    drawn.add(key);

    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 1.2) return;

    // Never run an interior drywall partition directly through the stairwell opening!
    if (stair && segmentIntersectsRect(x1, z1, x2, z2, stair.cutX1, stair.cutZ1, stair.cutX2, stair.cutZ2, 0.14)) {
      if (axis === 'z') {
        solverNotes.push(`Trimmed interior partition ${label} on Level ${level} to keep stairwell void open.`);
        return;
      }
      // Split horizontal spine cleanly around stair X cutout
      const leftEnd = Math.min(x2, stair.cutX1 - 0.08);
      const rightStart = Math.max(x1, stair.cutX2 + 0.08);
      if (leftEnd - x1 >= 1.2) pushWall('x', x1, z1, leftEnd, z2, `${label}-W`, 'start');
      if (x2 - rightStart >= 1.2) pushWall('x', rightStart, z1, x2, z2, `${label}-E`, 'end');
      solverNotes.push(`Split horizontal partition ${label} on Level ${level} around staircase void.`);
      return;
    }

    const openings: CanonicalOpening[] = [];
    // Skip punching a door right in front of the main entry corridor X:[-0.8..+1.3] on L1 North
    const isNearEntryFoyer =
      level === 1 && axis === 'z' && x1 > -0.75 && x1 < 1.35 && Math.min(z1, z2) < -halfD + 2.2;

    if (len >= doorW + 0.72 && !isNearEntryFoyer) {
      const stub = 0.24;
      const offsetM =
        preferOffset === 'start'
          ? stub
          : Math.max(stub, len - stub - doorW);
      openings.push({
        id: `int-door-L${level}-${walls.length}`,
        type: 'door',
        offsetM,
        widthM: doorW,
        sillM: 0,
        headM: doorH,
        hingeSide: 'start',
        swingDir: 1,
        label: `${label} Door`,
      });
    }

    walls.push({
      id: `int-wall-L${level}-${walls.length}`,
      level,
      role: 'interior',
      axis,
      x1,
      z1,
      x2,
      z2,
      thickness: INT_WALL_T,
      materialRole: 'plaster',
      openings,
    });
  };

  for (const r of rooms) {
    // Horizontal spine edge (r.z1)
    if (r.z1 > interiorZLo && r.z1 < interiorZHi) {
      splitZ.push(r.z1);
      pushWall('x', r.x1, r.z1, r.x2, r.z1, r.shortLabel, 'start');
    }
    // Vertical room divider (r.x2)
    if (r.x2 > interiorXLo && r.x2 < interiorXHi) {
      splitX.push(r.x2);
      pushWall('z', r.x2, r.z1, r.x2, r.z2, r.shortLabel, 'end');
    }
  }

  return { walls, splitX, splitZ };
}

/**
 * Generates canonical structural columns at exterior corners and primary spine intersections.
 */
function buildStructuralColumns(
  level: 1 | 2,
  halfW: number,
  halfD: number,
  splitX: number[],
  splitZ: number[],
  stair?: CanonicalStairCore
): CanonicalColumn[] {
  const cols: CanonicalColumn[] = [];
  const xMin = -halfW + EXT_INSET;
  const xMax = halfW - EXT_INSET;
  const zMin = -halfD + EXT_INSET;
  const zMax = halfD - EXT_INSET;
  const pts: Array<[number, number]> = [
    [xMin, zMin],
    [xMax, zMin],
    [xMin, zMax],
    [xMax, zMax],
  ];
  for (const sx of splitX) {
    if (Math.abs(sx - xMin) > 1.2 && Math.abs(sx - xMax) > 1.2) {
      pts.push([sx, zMax]);
    }
  }
  for (const sz of splitZ) {
    if (Math.abs(sz - zMin) > 1.2 && Math.abs(sz - zMax) > 1.2) {
      pts.push([xMin, sz], [xMax, sz]);
    }
  }
  const seen = new Set<string>();
  pts.forEach(([x, z], idx) => {
    const key = `${x.toFixed(1)}:${z.toFixed(1)}`;
    if (seen.has(key)) return;
    if (stair && x > stair.cutX1 - 0.1 && x < stair.cutX2 + 0.1 && z > stair.cutZ1 - 0.1 && z < stair.cutZ2 + 0.1) {
      return;
    }
    seen.add(key);
    cols.push({
      id: `col-L${level}-${idx}`,
      level,
      x,
      z,
      sizeM: 0.22,
    });
  });
  return cols;
}

/**
 * Master Canonical Architectural Constraint Solver.
 * Produces one conflict-free Building Spec shared by both the live Three.js
 * progressive builder AND Blender 4.x Cycles export.
 */
export function solveCanonicalBuilding(rawBp: ArchitecturalBlueprint): {
  blueprint: ArchitecturalBlueprint;
  spec: CanonicalBuildingSpec;
} {
  // First run high-level architectural program & code checks
  const { blueprint: bp } = runArchitectBrain(rawBp);
  const solverNotes: string[] = [];

  const W = bp.footprintWidth;
  const D = bp.footprintDepth;
  const halfW = W / 2;
  const halfD = D / 2;
  const wallH = bp.wallHeight;
  const l1Y = 0.24;
  const l2Y = l1Y + wallH + 0.2;
  const roofBaseY = bp.stories === 2 ? l2Y + wallH : l1Y + wallH;

  let stair: CanonicalStairCore | undefined;
  if (bp.stories === 2 && bp.buildingKind !== 'tower' && bp.style !== 'luxury-tower') {
    const solved = computeVillaStairPlan(W, D, l1Y, l2Y);
    stair = {
      ...solved,
      railEdges: ['west', 'east', 'north'],
      openEdge: 'south',
    };
    solverNotes.push(
      `Reserved stair core on East foyer (+${solved.entryClearanceM.toFixed(2)}m clear of front door, ${solved.risers} risers @ ${(solved.riserHeight * 100).toFixed(1)}cm).`
    );
  }

  const l1Specs = bp.rooms.filter((r) => r.level === 1 || bp.stories === 1);
  const l2Specs = bp.stories === 2 ? bp.rooms.filter((r) => r.level === 2) : [];

  const l1Rooms = solveFloorZones(l1Specs, 1, halfW, halfD);
  const l2Rooms = bp.stories === 2 ? solveFloorZones(l2Specs, 2, halfW, halfD) : [];

  const allWalls: CanonicalWallSegment[] = [];
  const allCols: CanonicalColumn[] = [];

  const cadL1 = (bp.cadWalls ?? []).filter((w) => (w.level ?? 1) === 1);
  const cadL2 = (bp.cadWalls ?? []).filter((w) => (w.level ?? 1) === 2);

  // Level 1 walls (use CAD walls WITH auto-carved doorway openings when supplied!)
  if (cadL1.length > 0) {
    cadL1.forEach((seg, idx) => {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.18) return;
      const t = seg.thickness ?? 0.16;
      const isExt = t >= 0.2;
      const openings: CanonicalOpening[] = [];
      if (!isExt && len >= 1.6) {
        openings.push({
          id: `cad-door-L1-${idx}`,
          type: 'door',
          offsetM: Math.min(len - 1.15, 0.28),
          widthM: 0.92,
          sillM: 0,
          headM: Math.min(2.18, wallH - 0.35),
          hingeSide: 'start',
          swingDir: 1,
          label: 'CAD Partition Door',
        });
      }
      allWalls.push({
        id: `cad-L1-${idx}`,
        level: 1,
        role: 'cad',
        axis: Math.abs(dz) < 0.08 ? 'x' : Math.abs(dx) < 0.08 ? 'z' : 'angled',
        x1: seg.x1,
        z1: seg.z1,
        x2: seg.x2,
        z2: seg.z2,
        thickness: t,
        materialRole: isExt ? 'extWall' : 'plaster',
        openings,
      });
    });
    solverNotes.push(`Preserved ${cadL1.length} imported Level 1 CAD walls with auto-carved framed doorways.`);
    allCols.push(...buildStructuralColumns(1, halfW, halfD, [], [], stair));
  } else {
    const int1 = buildInteriorWalls(1, l1Rooms, halfW, halfD, wallH, stair, solverNotes);
    const ext1 = buildMatchedExteriorWalls(1, l1Rooms, halfW, halfD, wallH, int1.splitX, int1.splitZ, true);
    allWalls.push(...ext1, ...int1.walls);
    allCols.push(...buildStructuralColumns(1, halfW, halfD, int1.splitX, int1.splitZ, stair));
  }

  // Level 2 walls
  if (bp.stories === 2) {
    if (cadL2.length > 0) {
      cadL2.forEach((seg, idx) => {
        const dx = seg.x2 - seg.x1;
        const dz = seg.z2 - seg.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.18) return;
        const t = seg.thickness ?? 0.16;
        const isExt = t >= 0.2;
        const openings: CanonicalOpening[] = [];
        if (!isExt && len >= 1.6) {
          openings.push({
            id: `cad-door-L2-${idx}`,
            type: 'door',
            offsetM: Math.min(len - 1.15, 0.28),
            widthM: 0.92,
            sillM: 0,
            headM: Math.min(2.18, wallH - 0.35),
            hingeSide: 'start',
            swingDir: 1,
            label: 'CAD Partition Door',
          });
        }
        allWalls.push({
          id: `cad-L2-${idx}`,
          level: 2,
          role: 'cad',
          axis: Math.abs(dz) < 0.08 ? 'x' : Math.abs(dx) < 0.08 ? 'z' : 'angled',
          x1: seg.x1,
          z1: seg.z1,
          x2: seg.x2,
          z2: seg.z2,
          thickness: t,
          materialRole: isExt ? 'extWall' : 'plaster',
          openings,
        });
      });
      allCols.push(...buildStructuralColumns(2, halfW, halfD, [], [], stair));
    } else {
      const int2 = buildInteriorWalls(2, l2Rooms, halfW, halfD, wallH, stair, solverNotes);
      const ext2 = buildMatchedExteriorWalls(2, l2Rooms, halfW, halfD, wallH, int2.splitX, int2.splitZ, false);
      allWalls.push(...ext2, ...int2.walls);
      allCols.push(...buildStructuralColumns(2, halfW, halfD, int2.splitX, int2.splitZ, stair));
    }
  }

  const extOverride =
    typeof rawBp.exteriorWallThicknessM === 'number' &&
    rawBp.exteriorWallThicknessM >= 0.1 &&
    rawBp.exteriorWallThicknessM <= 0.6
      ? rawBp.exteriorWallThicknessM
      : null;
  const intOverride =
    typeof rawBp.interiorWallThicknessM === 'number' &&
    rawBp.interiorWallThicknessM >= 0.06 &&
    rawBp.interiorWallThicknessM <= 0.4
      ? rawBp.interiorWallThicknessM
      : null;
  if (extOverride || intOverride) {
    for (const w of allWalls) {
      if (w.role === 'exterior' && extOverride) w.thickness = extOverride;
      if (w.role === 'interior' && intOverride) w.thickness = intOverride;
    }
    solverNotes.push(
      `Applied configured wall thickness: ${Math.round((extOverride ?? EXT_WALL_T) * 1000)} mm ext / ${Math.round((intOverride ?? INT_WALL_T) * 1000)} mm int.`
    );
  }

  solverNotes.push(
    `Aligned ${allWalls.filter((w) => w.role === 'exterior').length} room-matched exterior wall bays and ${allWalls.filter((w) => w.openings.some((o) => o.type === 'door' || o.type === 'entry-door')).length} framed doorways.`
  );

  const spec: CanonicalBuildingSpec = {
    version: 1,
    footprintWidth: W,
    footprintDepth: D,
    wallHeight: wallH,
    stories: bp.stories,
    l1Y,
    l2Y,
    roofBaseY,
    rooms: [...l1Rooms, ...l2Rooms],
    walls: allWalls,
    columns: allCols,
    stair,
    ceilingPolicy: {
      interiorMaterial: 'plaster',
      exteriorSoffitMaterial: 'cedar',
      slabGapM: 0.01,
    },
    solverNotes,
  };

  return {
    blueprint: { ...bp, canonicalSpec: spec },
    spec,
  };
}
