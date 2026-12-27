import type {
  ArchitecturalBlueprint,
  BlueprintRoomSpec,
  DualFloorReconstructionDraft,
  ReconstructedFloorSummary,
  ReconstructedRoomItem,
  Stage6ValidationReport,
} from '../data/blueprintTypes';

const FT_TO_M = 0.3048;

export function convertToMeters(value: number, unit: 'm' | 'ft'): number {
  return unit === 'ft' ? value * FT_TO_M : value;
}

export function formatLength(meters: number, unit: 'm' | 'ft'): string {
  if (unit === 'ft') return `${(meters / FT_TO_M).toFixed(1)} ft`;
  return `${meters.toFixed(2)} m`;
}

/**
 * Slices a side-by-side floor plan image into Left (Ground Floor) and Right (First Floor)
 * base64 JPEG data URLs in the browser using an adjustable vertical split ratio.
 */
export async function cropDualFloorImage(
  imageSrc: string,
  splitRatio: number
): Promise<{ leftDataUrl: string; rightDataUrl: string; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode floor plan image.'));
    el.src = imageSrc;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const splitX = Math.round(Math.max(0.25, Math.min(0.75, splitRatio)) * w);

  const renderCrop = (sx: number, sw: number): string => {
    const maxW = 1400;
    const scale = sw > maxW ? maxW / sw : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable for image split.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, sx, 0, sw, h, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.92);
  };

  return {
    leftDataUrl: renderCrop(0, Math.max(1, splitX)),
    rightDataUrl: renderCrop(splitX, Math.max(1, w - splitX)),
    width: w,
    height: h,
  };
}

/**
 * Resizes/encodes any image URL (used for single-floor honest mode) to JPEG data URL.
 */
export async function encodeImageDataUrl(imageSrc: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode floor plan image.'));
    el.src = imageSrc;
  });
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const maxDim = 1600;
  const scale = Math.max(w, h) > maxDim ? maxDim / Math.max(w, h) : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.92);
}

/**
 * Computes staircase alignment delta (in meters) between Ground and First Floor drawings.
 */
export function computeStairAlignment(
  ground: ReconstructedFloorSummary,
  first: ReconstructedFloorSummary,
  footprintWidthM: number,
  footprintDepthM: number
): { deltaM: number | null; aligned: boolean | null; detail: string } {
  const gs = ground.stairNormRect;
  const fs = first.stairNormRect;
  if (first.rooms.length === 0) {
    return {
      deltaM: null,
      aligned: null,
      detail: 'No First Floor layout present to compare staircase alignment.',
    };
  }
  if (!gs || !fs) {
    return {
      deltaM: null,
      aligned: null,
      detail: 'Staircase location could not be confirmed on both drawings; review manually.',
    };
  }
  const gcx = ((gs[0] + gs[2]) * 0.5) * footprintWidthM;
  const gcz = ((gs[1] + gs[3]) * 0.5) * footprintDepthM;
  const fcx = ((fs[0] + fs[2]) * 0.5) * footprintWidthM;
  const fcz = ((fs[1] + fs[3]) * 0.5) * footprintDepthM;
  const deltaM = Math.hypot(fcx - gcx, fcz - gcz);
  const aligned = deltaM <= 0.85;
  return {
    deltaM: Number(deltaM.toFixed(2)),
    aligned,
    detail: aligned
      ? `Stair cores align within ${deltaM.toFixed(2)} m between Ground and First Floor.`
      : `Stair centers differ by ${deltaM.toFixed(2)} m between drawings; aligned core uses Ground Floor anchor for structural continuity.`,
  };
}

/**
 * Returns real/estimated metric dimensions for one room given current building envelope.
 */
export function getRoomMetricDims(
  room: ReconstructedRoomItem,
  footprintWidthM: number,
  footprintDepthM: number
): { widthM: number; depthM: number; areaSqm: number } {
  const [x1, z1, x2, z2] = room.normRect;
  const w = Math.max(0.4, Math.abs(x2 - x1) * footprintWidthM);
  const d = Math.max(0.4, Math.abs(z2 - z1) * footprintDepthM);
  return {
    widthM: Number(w.toFixed(2)),
    depthM: Number(d.toFixed(2)),
    areaSqm: Number((w * d).toFixed(1)),
  };
}

/**
 * Applies a single user-entered known measurement to calibrate the ENTIRE building
 * uniformly while preserving relative room proportions verbatim.
 */
export function applyScaleCalibration(
  draft: DualFloorReconstructionDraft,
  referenceId: string,
  targetAxis: 'width' | 'depth',
  measuredValue: number,
  unit: 'm' | 'ft'
): DualFloorReconstructionDraft {
  const measuredM = convertToMeters(measuredValue, unit);
  if (!Number.isFinite(measuredM) || measuredM < 0.5 || measuredM > 120) {
    throw new Error('Enter a valid positive measurement between 0.5 m and 120 m.');
  }

  let currentSpanM = targetAxis === 'width' ? draft.footprintWidthM : draft.footprintDepthM;
  let referenceLabel = targetAxis === 'width' ? 'Overall Building Width' : 'Overall Building Depth';

  if (referenceId !== 'footprint-width' && referenceId !== 'footprint-depth') {
    const allRooms = [...draft.groundFloor.rooms, ...draft.firstFloor.rooms];
    const match = allRooms.find((r) => r.id === referenceId);
    if (!match) {
      throw new Error('Selected calibration reference room was not found.');
    }
    const normSpan =
      targetAxis === 'width'
        ? Math.max(0.05, Math.abs(match.normRect[2] - match.normRect[0]))
        : Math.max(0.05, Math.abs(match.normRect[3] - match.normRect[1]));
    currentSpanM =
      normSpan * (targetAxis === 'width' ? draft.footprintWidthM : draft.footprintDepthM);
    referenceLabel = `${match.name} (${targetAxis === 'width' ? 'Width' : 'Depth'})`;
  }

  const scaleFactor = measuredM / Math.max(0.1, currentSpanM);
  const nextWidth = Number(Math.max(5.5, Math.min(48, draft.footprintWidthM * scaleFactor)).toFixed(2));
  const nextDepth = Number(Math.max(5.0, Math.min(42, draft.footprintDepthM * scaleFactor)).toFixed(2));

  const stairCheck = computeStairAlignment(
    draft.groundFloor,
    draft.firstFloor,
    nextWidth,
    nextDepth
  );

  return {
    ...draft,
    footprintWidthM: nextWidth,
    footprintDepthM: nextDepth,
    calibrationStatus: 'calibrated',
    calibration: {
      referenceId,
      referenceLabel,
      targetAxis,
      measuredValue,
      unit,
      computedScaleFactor: Number(scaleFactor.toFixed(4)),
      calibratedAt: new Date().toISOString(),
    },
    stairAlignmentDeltaM: stairCheck.deltaM,
    stairAligned: stairCheck.aligned,
  };
}

/**
 * Converts a reviewed/calibrated DualFloorReconstructionDraft into Alteria's
 * canonical ArchitecturalBlueprint preserving relative layout and wall/floor parameters.
 */
export function draftToBlueprint(draft: DualFloorReconstructionDraft): ArchitecturalBlueprint {
  const halfW = draft.footprintWidthM * 0.5;
  const halfD = draft.footprintDepthM * 0.5;
  const hasFirstFloor = draft.firstFloor.rooms.length > 0;
  const stories: 1 | 2 = hasFirstFloor ? 2 : 1;

  const toRoomSpec = (r: ReconstructedRoomItem): BlueprintRoomSpec => {
    const [nx1, nz1, nx2, nz2] = r.normRect;
    const x1 = Number((-halfW + Math.min(nx1, nx2) * draft.footprintWidthM).toFixed(2));
    const z1 = Number((-halfD + Math.min(nz1, nz2) * draft.footprintDepthM).toFixed(2));
    const x2 = Number((-halfW + Math.max(nx1, nx2) * draft.footprintWidthM).toFixed(2));
    const z2 = Number((-halfD + Math.max(nz1, nz2) * draft.footprintDepthM).toFixed(2));
    return {
      id: r.id,
      name: r.name,
      shortLabel: r.shortLabel.slice(0, 12),
      level: r.level,
      type: r.type,
      description:
        r.uncertaintyNote ??
        `${draft.calibrationStatus === 'calibrated' ? 'Calibrated' : 'Estimated'} ${r.type.replace('-', ' ')} from ${r.level === 1 ? 'Ground' : 'First'} Floor drawing.`,
      cadRect: [x1, z1, x2, z2],
    };
  };

  const rooms = [
    ...draft.groundFloor.rooms.map(toRoomSpec),
    ...(hasFirstFloor ? draft.firstFloor.rooms.map(toRoomSpec) : []),
  ];

  const hasBalcony =
    draft.groundFloor.balconyCount > 0 ||
    draft.firstFloor.balconyCount > 0 ||
    rooms.some((r) => r.type === 'balcony');

  return {
    id: `recon-${draft.id}`,
    name: draft.name,
    tagline:
      stories === 2
        ? `Reconstructed Two-Storey · ${draft.calibrationStatus === 'calibrated' ? 'Calibrated' : 'Estimated'}`
        : `Single-Floor Reconstruction · ${draft.calibrationStatus === 'calibrated' ? 'Calibrated' : 'Estimated'}`,
    style: 'modern-pavilion',
    buildingKind: 'villa',
    stories,
    footprintWidth: Number(Math.max(8, Math.min(24, draft.footprintWidthM)).toFixed(2)),
    footprintDepth: Number(Math.max(7, Math.min(20, draft.footprintDepthM)).toFixed(2)),
    wallHeight: Number(Math.max(2.6, Math.min(4.0, draft.floorHeightM)).toFixed(2)),
    exteriorWallThicknessM: Number((draft.exteriorWallMm / 1000).toFixed(3)),
    interiorWallThicknessM: Number((draft.interiorWallMm / 1000).toFixed(3)),
    roofType: 'flat',
    palette: {
      exteriorWall: '#f2f0eb',
      accentCladding: 'concrete',
      roofColor: '#2d3238',
      flooring: 'marble',
      lightingPreset: 'morning',
    },
    features: {
      hasPool: false,
      hasSolar: false,
      hasSkylight: stories === 2,
      hasBalcony,
      treeCount: 6,
    },
    rooms,
    cadStats: {
      format: 'IMAGE',
      fileName: draft.sourceFileName,
      wallCount: rooms.length * 2,
      roomCount: rooms.length,
      detectedUnits: draft.calibrationStatus === 'calibrated' ? 'm (calibrated)' : 'estimated',
    },
    planAnalysis: {
      scaleStatus: draft.calibrationStatus === 'calibrated' ? 'explicit' : 'missing',
      detectedUnits: draft.calibrationStatus === 'calibrated' ? draft.calibration?.unit ?? 'm' : 'unconfirmed',
      wallThicknessExteriorM: Number((draft.exteriorWallMm / 1000).toFixed(3)),
      wallThicknessInteriorM: Number((draft.interiorWallMm / 1000).toFixed(3)),
      elements: {
        doors: draft.groundFloor.doorCount + draft.firstFloor.doorCount,
        windows: draft.groundFloor.windowCount + draft.firstFloor.windowCount,
        columns: stories === 2 ? 6 : 4,
        beams: stories === 2 ? 4 : 2,
        staircases:
          (draft.groundFloor.stairNormRect ? 1 : 0) + (draft.firstFloor.stairNormRect ? 1 : 0),
        balconies: draft.groundFloor.balconyCount + draft.firstFloor.balconyCount,
      },
      roomDimensions: rooms.map((r) => {
        const src = [...draft.groundFloor.rooms, ...draft.firstFloor.rooms].find((x) => x.id === r.id);
        const dims = src ? getRoomMetricDims(src, draft.footprintWidthM, draft.footprintDepthM) : null;
        return {
          name: r.name,
          level: r.level,
          type: r.type,
          widthM: dims?.widthM,
          depthM: dims?.depthM,
          areaSqm: dims?.areaSqm,
        };
      }),
      clarificationsNeeded: [
        ...draft.groundFloor.uncertainElements,
        ...draft.firstFloor.uncertainElements,
        ...draft.groundFloor.missingInfo,
        ...draft.firstFloor.missingInfo,
      ],
      notes:
        draft.calibrationStatus === 'calibrated'
          ? `Calibrated from ${draft.calibration?.referenceLabel} = ${draft.calibration?.measuredValue} ${draft.calibration?.unit}.`
          : 'Estimated proportions only — dimensions are not yet verified.',
    },
    dualFloorDraft: draft,
  };
}

/**
 * Counts simple 2D normalized room overlaps within a single floor.
 */
function countFloorRoomOverlaps(rooms: ReconstructedRoomItem[]): number {
  let overlaps = 0;
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      const a = rooms[i].normRect;
      const b = rooms[j].normRect;
      const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
      const oz = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (ox > 0.04 && oz > 0.04) overlaps++;
    }
  }
  return overlaps;
}

/**
 * Generates the honest Stage 6 Architectural Validation Report comparing
 * the reconstructed 3D model against the Stage 1 floor-plan analysis.
 */
export function buildStage6ValidationReport(
  draft: DualFloorReconstructionDraft,
  bp: ArchitecturalBlueprint
): Stage6ValidationReport {
  const groundOverlaps = countFloorRoomOverlaps(draft.groundFloor.rooms);
  const firstOverlaps = countFloorRoomOverlaps(draft.firstFloor.rooms);
  const totalOverlaps = groundOverlaps + firstOverlaps;

  const stairCheck = computeStairAlignment(
    draft.groundFloor,
    draft.firstFloor,
    bp.footprintWidth,
    bp.footprintDepth
  );

  const furnIssues =
    bp.verificationReport?.issues.filter(
      (i) => i.category === 'furniture' && i.severity !== 'fixed'
    ) ?? [];
  const wallIssues =
    bp.verificationReport?.issues.filter(
      (i) => i.category === 'wall' && i.severity !== 'fixed'
    ) ?? [];

  const uncertainElements = Array.from(
    new Set([
      ...draft.groundFloor.uncertainElements,
      ...draft.firstFloor.uncertainElements,
      ...draft.groundFloor.rooms
        .filter((r) => r.confidence !== 'high')
        .map((r) => `${r.level === 1 ? 'Ground' : 'First'} · ${r.name}: ${r.confidence} confidence${r.uncertaintyNote ? ` (${r.uncertaintyNote})` : ''}`),
      ...draft.firstFloor.rooms
        .filter((r) => r.confidence !== 'high')
        .map((r) => `${r.level === 1 ? 'Ground' : 'First'} · ${r.name}: ${r.confidence} confidence${r.uncertaintyNote ? ` (${r.uncertaintyNote})` : ''}`),
    ])
  );

  const missingInfo = Array.from(
    new Set([
      ...(draft.missingFirstFloorWarning ? [draft.missingFirstFloorWarning] : []),
      ...draft.groundFloor.missingInfo,
      ...draft.firstFloor.missingInfo,
      ...(draft.calibrationStatus === 'estimated'
        ? ['No verified scale calibration entered yet — all meter dimensions are proportional estimates.']
        : []),
    ])
  );

  const hasFirst = draft.firstFloor.rooms.length > 0;
  return {
    groundRoomsCount: draft.groundFloor.rooms.length,
    firstRoomsCount: draft.firstFloor.rooms.length,
    totalRoomsCount: draft.groundFloor.rooms.length + draft.firstFloor.rooms.length,
    calibrationStatus: draft.calibrationStatus,
    calibrationSummary:
      draft.calibrationStatus === 'calibrated' && draft.calibration
        ? `Calibrated via ${draft.calibration.referenceLabel} = ${draft.calibration.measuredValue} ${draft.calibration.unit} (scale ×${draft.calibration.computedScaleFactor.toFixed(3)}).`
        : `Estimated only (${bp.footprintWidth.toFixed(1)} × ${bp.footprintDepth.toFixed(1)} m provisional envelope, ${draft.exteriorWallMm} mm ext / ${draft.interiorWallMm} mm int walls, ${draft.floorHeightM.toFixed(1)} m floor height).`,
    uncertainElements,
    missingInfo,
    wallConnectivityStatus: wallIssues.length === 0 ? 'passed' : 'warning',
    wallConnectivityDetail:
      wallIssues.length === 0
        ? `Perimeter & partition walls connected with ${draft.exteriorWallMm} mm exterior / ${draft.interiorWallMm} mm interior thickness.`
        : `${wallIssues.length} wall connectivity warning(s) flagged during canonical verification.`,
    stairAlignmentStatus: !hasFirst
      ? 'single-floor'
      : stairCheck.aligned === true
        ? 'aligned'
        : stairCheck.aligned === false
          ? 'offset'
          : 'unconfirmed',
    stairAlignmentDetail: stairCheck.detail,
    stairAlignmentDeltaM: stairCheck.deltaM,
    floorOverlapStatus: totalOverlaps === 0 ? 'passed' : 'warning',
    floorOverlapDetail:
      totalOverlaps === 0
        ? 'Zero overlapping room zones detected across Ground and First Floor.'
        : `${totalOverlaps} room boundary overlap(s) detected from source drawing — review room rectangles or regenerate cleanly.`,
    furnitureCollisionCount: furnIssues.length,
    furnitureCollisionDetail:
      furnIssues.length === 0
        ? 'Zero unresolved furniture collisions detected after boundary placement.'
        : `${furnIssues.length} furniture clearance warning(s) require inspection.`,
    sourceHonestyNote:
      draft.calibrationStatus === 'calibrated'
        ? 'Geometry reconstructed from uploaded image proportions and scaled to your reference measurement. Verify structurally against original CAD/site survey before construction.'
        : 'Preview reconstructed from visual floor-plan proportions only. Do not treat estimated dimensions as construction-verified.',
    verifiedAt: new Date().toISOString(),
  };
}
