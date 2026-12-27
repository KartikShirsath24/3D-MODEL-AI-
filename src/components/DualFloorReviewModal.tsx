import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Columns2,
  Loader2,
  Ruler,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import type {
  ArchitecturalBlueprint,
  DualFloorReconstructionDraft,
  ReconstructedRoomItem,
  RoomFunctionType,
  Stage6ValidationReport,
} from '../data/blueprintTypes';
import {
  applyScaleCalibration,
  buildStage6ValidationReport,
  cropDualFloorImage,
  draftToBlueprint,
  encodeImageDataUrl,
  getRoomMetricDims,
} from '../utils/reconstructionMath';
import { solveCanonicalBuilding } from '../scene/canonicalSolver';

interface DualFloorReviewModalProps {
  open: boolean;
  initialMode?: 'upload' | 'report';
  activeReport?: Stage6ValidationReport | null;
  activeDraft?: DualFloorReconstructionDraft | null;
  onClose: () => void;
  onBuildBlueprint: (bp: ArchitecturalBlueprint) => void;
}

const ROOM_TYPES: RoomFunctionType[] = [
  'living',
  'dining',
  'kitchen',
  'primary-bedroom',
  'bedroom',
  'bathroom',
  'study',
  'lounge',
  'foyer',
  'verandah',
  'balcony',
  'utility',
  'parking',
];

const WORKSPACE_SAMPLE_URL = '/assets/aistudio/images_8ebde850.jpg';

type ReviewTab = 'rooms' | 'structure' | 'calibrate' | 'uncertain';

export function DualFloorReviewModal({
  open,
  initialMode = 'upload',
  activeReport = null,
  activeDraft = null,
  onClose,
  onBuildBlueprint,
}: DualFloorReviewModalProps) {
  const [viewMode, setViewMode] = useState<'upload' | 'review' | 'report'>('upload');
  const [splitMode, setSplitMode] = useState<'dual' | 'single'>('dual');
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [isWorkspaceSample, setIsWorkspaceSample] = useState(false);

  const [extWallMm, setExtWallMm] = useState(230);
  const [intWallMm, setIntWallMm] = useState(115);
  const [floorHeightM, setFloorHeightM] = useState(3.0);

  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState<DualFloorReconstructionDraft | null>(null);
  const [reviewTab, setReviewTab] = useState<ReviewTab>('rooms');

  // Scale calibration state
  const [calRefId, setCalRefId] = useState('footprint-width');
  const [calAxis, setCalAxis] = useState<'width' | 'depth'>('width');
  const [calValue, setCalValue] = useState('12');
  const [calUnit, setCalUnit] = useState<'m' | 'ft'>('m');
  const [calMsg, setCalMsg] = useState<string | null>(null);

  const [report, setReport] = useState<Stage6ValidationReport | null>(null);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    if (initialMode === 'report' && activeReport) {
      setReport(activeReport);
      if (activeDraft) setDraft(activeDraft);
      setViewMode('report');
    } else if (activeDraft) {
      setDraft(activeDraft);
      setViewMode('review');
    } else {
      setViewMode(draft ? 'review' : 'upload');
    }
    setError(null);
    setCalMsg(null);
  }, [open, initialMode, activeReport, activeDraft, draft]);

  if (!open) return null;

  const handlePickFile = (file: File | null) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      setError('Please upload a PNG, JPG, or WebP architectural floor-plan image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSourceUrl(String(reader.result));
      setSourceName(file.name);
      setIsWorkspaceSample(false);
      setSplitMode('dual');
      setSplitRatio(0.5);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleLoadWorkspaceSample = () => {
    setSourceUrl(WORKSPACE_SAMPLE_URL);
    setSourceName('images_8ebde850.jpg');
    setIsWorkspaceSample(true);
    // Honest: images_8ebde850.jpg is a single-floor 4-flat plan, not Left=Ground / Right=First
    setSplitMode('single');
    setError(null);
  };

  const handleRunAnalysis = async () => {
    if (!sourceUrl) {
      setError('Upload a dual-floor floor plan image or load the workspace plan first.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      let groundImageBase64 = '';
      let firstImageBase64 = '';
      if (splitMode === 'dual') {
        setLoadingText('Splitting Left (Ground) & Right (First) drawings...');
        const cropped = await cropDualFloorImage(sourceUrl, splitRatio);
        groundImageBase64 = cropped.leftDataUrl;
        firstImageBase64 = cropped.rightDataUrl;
      } else {
        setLoadingText('Preparing floor plan for Stage 1 analysis...');
        groundImageBase64 = await encodeImageDataUrl(sourceUrl);
      }

      setLoadingText(
        splitMode === 'dual'
          ? 'Analyzing Ground & First Floor independently via Gemini Vision...'
          : 'Analyzing single-floor drawing via Gemini Vision...'
      );

      const res = await fetch('/api/reconstruct-dual-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: sourceName,
          splitMode,
          splitRatio,
          groundImageBase64,
          firstImageBase64: splitMode === 'dual' ? firstImageBase64 : undefined,
          exteriorWallMm: extWallMm,
          interiorWallMm: intWallMm,
          floorHeightM,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not analyze the uploaded floor plan.');
      }
      const nextDraft = data.draft as DualFloorReconstructionDraft;
      nextDraft.leftCropDataUrl = groundImageBase64;
      nextDraft.rightCropDataUrl = firstImageBase64 || undefined;
      setDraft(nextDraft);
      setExtWallMm(nextDraft.exteriorWallMm);
      setIntWallMm(nextDraft.interiorWallMm);
      setFloorHeightM(nextDraft.floorHeightM);
      setCalValue(nextDraft.footprintWidthM.toFixed(1));
      setCalRefId('footprint-width');
      setCalAxis('width');
      setCalUnit('m');
      setCalMsg(null);
      setReviewTab('rooms');
      setViewMode('review');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Analysis failed. Please try again.');
    } finally {
      setLoading(false);
      setLoadingText('');
    }
  };

  const updateRoom = (
    level: 1 | 2,
    roomId: string,
    patch: Partial<Pick<ReconstructedRoomItem, 'name' | 'type' | 'shortLabel'>>
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const key = level === 1 ? 'groundFloor' : 'firstFloor';
      return {
        ...prev,
        [key]: {
          ...prev[key],
          rooms: prev[key].rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)),
        },
      };
    });
  };

  const handleApplyCalibration = () => {
    if (!draft) return;
    setError(null);
    setCalMsg(null);
    try {
      const numeric = Number(calValue);
      const next = applyScaleCalibration(draft, calRefId, calAxis, numeric, calUnit);
      setDraft(next);
      setCalMsg(
        `Calibrated to ${numeric} ${calUnit} — envelope updated to ${next.footprintWidthM.toFixed(2)} × ${next.footprintDepthM.toFixed(2)} m (proportional scale preserved).`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid calibration measurement.');
    }
  };

  const handleBuild3D = () => {
    if (!draft) return;
    const syncedDraft: DualFloorReconstructionDraft = {
      ...draft,
      exteriorWallMm: extWallMm,
      interiorWallMm: intWallMm,
      floorHeightM,
    };
    const rawBp = draftToBlueprint(syncedDraft);
    const { blueprint: solvedBp } = solveCanonicalBuilding(rawBp);
    const stage6 = buildStage6ValidationReport(syncedDraft, solvedBp);
    const finalBp: ArchitecturalBlueprint = {
      ...solvedBp,
      dualFloorDraft: syncedDraft,
      stage6Report: stage6,
    };
    setDraft(syncedDraft);
    setReport(stage6);
    onBuildBlueprint(finalBp);
    setViewMode('report');
  };

  const allRooms = draft ? [...draft.groundFloor.rooms, ...draft.firstFloor.rooms] : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 8, 12, 0.82)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Dual-Floor Architectural Reconstruction"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/12 text-[#f3f1ed] shadow-2xl"
        style={{ backgroundColor: '#111419' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d9a460]/18 text-[#d9a460]">
              {viewMode === 'report' ? (
                <ClipboardCheck className="h-4 w-4" />
              ) : (
                <Columns2 className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-white">
                {viewMode === 'report'
                  ? 'Stage 6 Architectural Validation Report'
                  : viewMode === 'review'
                    ? 'Review & Scale Calibration · Before 3D Build'
                    : 'Dual-Floor Reconstruction · Test 001'}
              </h2>
              <p className="text-[11px] text-[#9a968e]">
                {viewMode === 'report'
                  ? 'Honest audit comparing reconstructed 3D geometry against Stage 1 plan data'
                  : 'Left = Ground Floor · Right = First Floor · Independent Vision + Scale Calibration'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {draft && (
              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'upload' ? 'review' : 'upload')}
                className="rounded-lg border border-white/12 px-2.5 py-1 text-[11px] text-[#cfc9be] hover:bg-white/8 hover:text-white"
              >
                {viewMode === 'upload' ? 'Back to Review' : 'Change Image'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close reconstruction modal"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9a968e] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Upload & Split Preview */}
          {viewMode === 'upload' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-white/5 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSplitMode('dual')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      splitMode === 'dual'
                        ? 'bg-[#d9a460] text-[#14171c]'
                        : 'text-[#b8b4ac] hover:text-white'
                    }`}
                  >
                    Dual-Floor (Left = Ground / Right = First)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMode('single')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      splitMode === 'single'
                        ? 'bg-[#d9a460] text-[#14171c]'
                        : 'text-[#b8b4ac] hover:text-white'
                    }`}
                  >
                    Single Floor
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleLoadWorkspaceSample}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#e6e2da] hover:bg-white/10"
                >
                  Load Workspace Plan (Single-Floor Test)
                </button>
              </div>

              {isWorkspaceSample && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/8 px-3 py-2 text-[11px] text-amber-100">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>
                    The saved workspace drawing (<strong>images_8ebde850.jpg</strong>) is a single-floor 4-flat layout, not a side-by-side Ground + First house plan. It runs honestly in Single Floor mode with a missing First Floor warning—drop your dual-floor image below to reconstruct both storeys.
                  </span>
                </div>
              )}

              {/* Dropzone / Split Divider Preview */}
              {!sourceUrl ? (
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-white/3 px-6 py-10 text-center transition-colors hover:border-[#d9a460]/60 hover:bg-white/5">
                  <Upload className="h-6 w-6 text-[#d9a460]" />
                  <p className="text-xs font-medium text-white">
                    Upload your side-by-side Ground &amp; First Floor drawing (PNG / JPG / WebP)
                  </p>
                  <p className="text-[11px] text-[#8d8a82]">
                    No CAD required · Both floors are cropped and analyzed independently before building 3D
                  </p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => handlePickFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="relative overflow-hidden rounded-xl border border-white/12 bg-white">
                    <img
                      src={sourceUrl}
                      alt="Uploaded floor plan preview"
                      className="max-h-[300px] w-full object-contain"
                    />
                    {splitMode === 'dual' && (
                      <>
                        <div
                          className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#d9a460] shadow-[0_0_8px_rgba(217,164,96,0.9)]"
                          style={{ left: `${splitRatio * 100}%` }}
                        />
                        <span
                          className="pointer-events-none absolute top-2 left-2 rounded px-2 py-0.5 text-[10px] font-semibold text-white"
                          style={{ backgroundColor: 'rgba(17,20,25,0.85)' }}
                        >
                          GROUND FLOOR (LEFT)
                        </span>
                        <span
                          className="pointer-events-none absolute top-2 right-2 rounded px-2 py-0.5 text-[10px] font-semibold text-white"
                          style={{ backgroundColor: 'rgba(17,20,25,0.85)' }}
                        >
                          FIRST FLOOR (RIGHT)
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[11px] text-[#a3a098]">{sourceName}</span>
                    {splitMode === 'dual' && (
                      <label className="flex items-center gap-2 text-[11px] text-[#cfc9be]">
                        <span>Split Line</span>
                        <input
                          type="range"
                          min={0.3}
                          max={0.7}
                          step={0.01}
                          value={splitRatio}
                          onChange={(e) => setSplitRatio(Number(e.target.value))}
                          className="studio-slider w-32"
                        />
                        <span className="font-mono-num">{Math.round(splitRatio * 100)}%</span>
                      </label>
                    )}
                    <label className="cursor-pointer rounded-md border border-white/12 px-2.5 py-1 text-[11px] text-[#cfc9be] hover:bg-white/8 hover:text-white">
                      Replace Image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handlePickFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Default Metric Structural Parameters */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-white/3 p-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-[11px]">
                  <span className="text-[#a3a098]">Exterior Wall (mm)</span>
                  <input
                    type="number"
                    min={100}
                    max={450}
                    value={extWallMm}
                    onChange={(e) => setExtWallMm(Number(e.target.value) || 230)}
                    className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 font-mono-num text-xs text-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px]">
                  <span className="text-[#a3a098]">Interior Wall (mm)</span>
                  <input
                    type="number"
                    min={75}
                    max={300}
                    value={intWallMm}
                    onChange={(e) => setIntWallMm(Number(e.target.value) || 115)}
                    className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 font-mono-num text-xs text-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[11px]">
                  <span className="text-[#a3a098]">Floor Height (m)</span>
                  <input
                    type="number"
                    min={2.6}
                    max={4.2}
                    step={0.1}
                    value={floorHeightM}
                    onChange={(e) => setFloorHeightM(Number(e.target.value) || 3.0)}
                    className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 font-mono-num text-xs text-white"
                  />
                </label>
              </div>
            </div>
          )}

          {/* STEP 2: Interactive Pre-Build Review & Scale Calibration */}
          {viewMode === 'review' && draft && (
            <div className="flex flex-col gap-4">
              {/* Source Crop Previews + Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/3 px-3 py-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-white">{draft.name}</span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      draft.calibrationStatus === 'calibrated'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {draft.calibrationStatus === 'calibrated'
                      ? 'Calibrated (User Reference)'
                      : 'Estimated Only'}
                  </span>
                  <span className="font-mono-num text-[11px] text-[#a3a098]">
                    {draft.footprintWidthM.toFixed(1)} × {draft.footprintDepthM.toFixed(1)} m
                  </span>
                </div>
                <span className="text-[11px] text-[#a3a098]">
                  Ground: {draft.groundFloor.rooms.length} rooms · First: {draft.firstFloor.rooms.length} rooms
                </span>
              </div>

              {draft.missingFirstFloorWarning && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>{draft.missingFirstFloorWarning}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {draft.leftCropDataUrl && (
                  <div className="overflow-hidden rounded-lg border border-white/10 bg-white">
                    <div className="bg-[#1a1f27] px-2.5 py-1 text-[10px] font-semibold text-[#d9a460]">
                      GROUND FLOOR SOURCE (LEFT)
                    </div>
                    <img
                      src={draft.leftCropDataUrl}
                      alt="Ground floor crop"
                      className="max-h-36 w-full object-contain"
                    />
                  </div>
                )}
                {draft.rightCropDataUrl && (
                  <div className="overflow-hidden rounded-lg border border-white/10 bg-white">
                    <div className="bg-[#1a1f27] px-2.5 py-1 text-[10px] font-semibold text-[#d9a460]">
                      FIRST FLOOR SOURCE (RIGHT)
                    </div>
                    <img
                      src={draft.rightCropDataUrl}
                      alt="First floor crop"
                      className="max-h-36 w-full object-contain"
                    />
                  </div>
                )}
              </div>

              {/* Review Tabs */}
              <div className="flex flex-wrap items-center gap-1 border-b border-white/10 pb-2">
                {(
                  [
                    ['rooms', `Detected Rooms (${allRooms.length})`],
                    ['structure', 'Structure & Openings'],
                    ['calibrate', 'Scale Calibration'],
                    [
                      'uncertain',
                      `Uncertain & Missing (${
                        draft.groundFloor.uncertainElements.length +
                        draft.firstFloor.uncertainElements.length +
                        draft.groundFloor.missingInfo.length +
                        draft.firstFloor.missingInfo.length
                      })`,
                    ],
                  ] as Array<[ReviewTab, string]>
                ).map(([t, label]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setReviewTab(t)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      reviewTab === t
                        ? 'bg-white/12 text-white'
                        : 'text-[#9a968e] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {reviewTab === 'rooms' && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[draft.groundFloor, draft.firstFloor].map((fl) => (
                    <div key={fl.level} className="flex flex-col gap-2">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#d9a460]">
                        {fl.level === 1 ? 'Ground Floor' : 'First Floor'} ({fl.rooms.length})
                      </h3>
                      {fl.rooms.length === 0 ? (
                        <p className="rounded-lg border border-white/8 bg-white/3 px-3 py-2 text-[11px] text-[#9a968e]">
                          No rooms detected for this floor.
                        </p>
                      ) : (
                        fl.rooms.map((r) => {
                          const dims = getRoomMetricDims(
                            r,
                            draft.footprintWidthM,
                            draft.footprintDepthM
                          );
                          return (
                            <div
                              key={r.id}
                              className="flex flex-col gap-1.5 rounded-lg border border-white/10 bg-white/3 p-2.5"
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={r.name}
                                  onChange={(e) =>
                                    updateRoom(fl.level, r.id, {
                                      name: e.target.value,
                                      shortLabel: e.target.value.slice(0, 12),
                                    })
                                  }
                                  className="min-w-0 flex-1 rounded bg-[#1a1f27] px-2 py-1 text-xs text-white"
                                />
                                <select
                                  value={r.type}
                                  onChange={(e) =>
                                    updateRoom(fl.level, r.id, {
                                      type: e.target.value as RoomFunctionType,
                                    })
                                  }
                                  className="rounded bg-[#1a1f27] px-2 py-1 text-[11px] text-[#e6e2da]"
                                >
                                  {ROOM_TYPES.map((rt) => (
                                    <option key={rt} value={rt}>
                                      {rt}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="font-mono-num text-[#a3a098]">
                                  ~{dims.widthM} × {dims.depthM} m ({dims.areaSqm} m²) ·{' '}
                                  {draft.calibrationStatus === 'calibrated'
                                    ? 'Calibrated'
                                    : 'Estimated'}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 uppercase ${
                                    r.confidence === 'high'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : r.confidence === 'low'
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-white/10 text-[#cfc9be]'
                                  }`}
                                >
                                  {r.confidence}
                                </span>
                              </div>
                              {r.uncertaintyNote && (
                                <p className="text-[10px] text-amber-200/80">{r.uncertaintyNote}</p>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  ))}
                </div>
              )}

              {reviewTab === 'structure' && (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span className="text-[#a3a098]">Exterior Wall Thickness (mm)</span>
                      <input
                        type="number"
                        min={100}
                        max={450}
                        value={extWallMm}
                        onChange={(e) => setExtWallMm(Number(e.target.value) || 230)}
                        className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 font-mono-num text-xs text-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span className="text-[#a3a098]">Interior Partition (mm)</span>
                      <input
                        type="number"
                        min={75}
                        max={300}
                        value={intWallMm}
                        onChange={(e) => setIntWallMm(Number(e.target.value) || 115)}
                        className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 font-mono-num text-xs text-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px]">
                      <span className="text-[#a3a098]">Floor-to-Floor Height (m)</span>
                      <input
                        type="number"
                        min={2.6}
                        max={4.2}
                        step={0.1}
                        value={floorHeightM}
                        onChange={(e) => setFloorHeightM(Number(e.target.value) || 3.0)}
                        className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 font-mono-num text-xs text-white"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[draft.groundFloor, draft.firstFloor].map((fl) => (
                      <div
                        key={fl.level}
                        className="rounded-lg border border-white/10 bg-white/3 p-3 text-xs"
                      >
                        <div className="mb-1.5 font-semibold text-[#d9a460]">
                          {fl.level === 1 ? 'Ground Floor Openings' : 'First Floor Openings'}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 font-mono-num text-[11px] text-[#e6e2da]">
                          <span>Doors: {fl.doorCount}</span>
                          <span>Windows: {fl.windowCount}</span>
                          <span>Balconies: {fl.balconyCount}</span>
                          <span>Verandah: {fl.verandahCount}</span>
                          <span>Utility: {fl.utilityCount}</span>
                          <span>Parking: {fl.parkingCount}</span>
                        </div>
                        {fl.doorSwingNotes.length > 0 && (
                          <p className="mt-2 text-[10px] text-[#a3a098]">
                            Swings: {fl.doorSwingNotes.slice(0, 3).join('; ')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {reviewTab === 'calibrate' && (
                <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/3 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <Ruler className="h-4 w-4 text-[#d9a460]" />
                    <span>Enter One Known Measurement to Calibrate Entire Building</span>
                  </div>
                  <p className="text-[11px] text-[#a3a098]">
                    Because raster plan images lack guaranteed scale, enter any single real measurement below. Every room, wall, and footprint scales proportionally without changing the drawing layout.
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <select
                      value={calRefId}
                      onChange={(e) => {
                        const v = e.target.value;
                        setCalRefId(v);
                        if (v === 'footprint-depth') setCalAxis('depth');
                        else if (v === 'footprint-width') setCalAxis('width');
                      }}
                      className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 text-xs text-white sm:col-span-2"
                    >
                      <option value="footprint-width">Overall Building Width</option>
                      <option value="footprint-depth">Overall Building Depth</option>
                      {allRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          L{r.level} · {r.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step={0.1}
                      min={0.5}
                      value={calValue}
                      onChange={(e) => setCalValue(e.target.value)}
                      className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 font-mono-num text-xs text-white"
                      placeholder="Known length"
                    />
                    <select
                      value={calUnit}
                      onChange={(e) => setCalUnit(e.target.value as 'm' | 'ft')}
                      className="rounded-md border border-white/12 bg-[#1a1f27] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="m">Meters (m)</option>
                      <option value="ft">Feet (ft)</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] text-[#a3a098]">
                      <span>Axis:</span>
                      <button
                        type="button"
                        onClick={() => setCalAxis('width')}
                        className={`rounded px-2 py-0.5 ${calAxis === 'width' ? 'bg-white/15 text-white' : 'bg-white/5'}`}
                      >
                        Width
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalAxis('depth')}
                        className={`rounded px-2 py-0.5 ${calAxis === 'depth' ? 'bg-white/15 text-white' : 'bg-white/5'}`}
                      >
                        Depth
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyCalibration}
                      className="rounded-lg bg-[#d9a460] px-3.5 py-1.5 text-xs font-semibold text-[#14171c] hover:bg-[#e7b676]"
                    >
                      Apply Calibration
                    </button>
                  </div>
                  {calMsg && (
                    <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{calMsg}</span>
                    </div>
                  )}
                </div>
              )}

              {reviewTab === 'uncertain' && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-amber-400/25 bg-amber-500/6 p-3">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase text-amber-300">
                      Uncertain Elements
                    </div>
                    <ul className="space-y-1 text-[11px] text-[#e6e2da]">
                      {[
                        ...draft.groundFloor.uncertainElements,
                        ...draft.firstFloor.uncertainElements,
                      ].length === 0 ? (
                        <li className="text-[#9a968e]">None explicitly flagged.</li>
                      ) : (
                        [
                          ...draft.groundFloor.uncertainElements.map((s) => `G · ${s}`),
                          ...draft.firstFloor.uncertainElements.map((s) => `F1 · ${s}`),
                        ].map((item, idx) => <li key={idx}>• {item}</li>)
                      )}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/3 p-3">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase text-[#d9a460]">
                      Missing Information
                    </div>
                    <ul className="space-y-1 text-[11px] text-[#e6e2da]">
                      {[
                        ...draft.groundFloor.missingInfo.map((s) => `G · ${s}`),
                        ...draft.firstFloor.missingInfo.map((s) => `F1 · ${s}`),
                      ].map((item, idx) => (
                        <li key={idx}>• {item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: Stage 6 Architectural Validation Report */}
          {viewMode === 'report' && report && (
            <div className="flex flex-col gap-3">
              <div className="rounded-lg border border-amber-400/25 bg-amber-500/8 px-3 py-2 text-[11px] text-amber-100">
                {report.sourceHonestyNote}
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-white/3 p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#9a968e]">
                    Detected Rooms
                  </div>
                  <div className="mt-1 font-mono-num text-sm font-semibold text-white">
                    Ground: {report.groundRoomsCount} · First: {report.firstRoomsCount}
                  </div>
                  <p className="mt-1 text-[11px] text-[#b8b4ac]">{report.calibrationSummary}</p>
                </div>

                <div className="rounded-lg border border-white/10 bg-white/3 p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#9a968e]">
                    Staircase Alignment
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white capitalize">
                    {report.stairAlignmentStatus}
                    {report.stairAlignmentDeltaM !== null ? ` (Δ ${report.stairAlignmentDeltaM} m)` : ''}
                  </div>
                  <p className="mt-1 text-[11px] text-[#b8b4ac]">{report.stairAlignmentDetail}</p>
                </div>

                <div className="rounded-lg border border-white/10 bg-white/3 p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#9a968e]">
                    Wall Connectivity
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white capitalize">
                    {report.wallConnectivityStatus}
                  </div>
                  <p className="mt-1 text-[11px] text-[#b8b4ac]">{report.wallConnectivityDetail}</p>
                </div>

                <div className="rounded-lg border border-white/10 bg-white/3 p-3">
                  <div className="text-[10px] font-semibold uppercase text-[#9a968e]">
                    Floor Overlap &amp; Furniture Collisions
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {report.floorOverlapStatus === 'passed' ? 'No Overlaps' : 'Review Overlaps'} ·{' '}
                    {report.furnitureCollisionCount} collisions
                  </div>
                  <p className="mt-1 text-[11px] text-[#b8b4ac]">
                    {report.floorOverlapDetail} {report.furnitureCollisionDetail}
                  </p>
                </div>
              </div>

              {(report.uncertainElements.length > 0 || report.missingInfo.length > 0) && (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  <div className="rounded-lg border border-white/10 bg-white/3 p-3">
                    <div className="mb-1 text-[10px] font-semibold uppercase text-amber-300">
                      Uncertain Elements ({report.uncertainElements.length})
                    </div>
                    <ul className="space-y-1 text-[11px] text-[#cfc9be]">
                      {report.uncertainElements.slice(0, 8).map((u, i) => (
                        <li key={i}>• {u}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/3 p-3">
                    <div className="mb-1 text-[10px] font-semibold uppercase text-[#d9a460]">
                      Missing Information ({report.missingInfo.length})
                    </div>
                    <ul className="space-y-1 text-[11px] text-[#cfc9be]">
                      {report.missingInfo.slice(0, 8).map((m, i) => (
                        <li key={i}>• {m}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3">
          <div className="text-[11px] text-[#8d8a82]">
            {loading
              ? loadingText
              : viewMode === 'review'
                ? 'Defaults: 230mm ext · 115mm int · 3.0m floor height'
                : viewMode === 'report'
                  ? 'Use Dock → Ground Plan / Upper Plan / Cutaway / 1st-Person to inspect'
                  : 'Reuses Alteria Gemini Vision + Canonical Solver + Showroom 3D'}
          </div>
          <div className="flex items-center gap-2">
            {viewMode === 'upload' && (
              <button
                type="button"
                disabled={loading || !sourceUrl}
                onClick={handleRunAnalysis}
                className="flex items-center gap-2 rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] hover:bg-[#e7b676] disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <>
                    <Columns2 className="h-3.5 w-3.5" />
                    <span>Analyze &amp; Review</span>
                  </>
                )}
              </button>
            )}
            {viewMode === 'review' && (
              <button
                type="button"
                onClick={handleBuild3D}
                className="flex items-center gap-2 rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] hover:bg-[#e7b676]"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Build 3D Model</span>
              </button>
            )}
            {viewMode === 'report' && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] hover:bg-[#e7b676]"
              >
                Explore 3D Model
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
