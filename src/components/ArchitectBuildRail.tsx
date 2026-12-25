import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  Loader2,
  Play,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ArchitecturalBlueprint,
  BrainBuildStage,
  SceneVerificationIssue,
  SceneVerificationReport,
} from '../data/blueprintTypes';

interface ArchitectBuildRailProps {
  blueprint: ArchitecturalBlueprint;
  activeStage: BrainBuildStage;
  autoRunning: boolean;
  verificationReport: SceneVerificationReport | null;
  qcLoading: boolean;
  qcError: string | null;
  onSelectStage: (stage: BrainBuildStage) => void;
  onNextStage: () => void;
  onPrevStage: () => void;
  onAutoRun: () => void;
  onJumpToIssue: (issue: SceneVerificationIssue) => void;
  onResolveDimensions: (widthM: number, depthM: number, wallHeightM: number) => Promise<void>;
  onRunVisualCheck: () => void;
  onClose: () => void;
}

const STAGE_META: Array<{ stage: BrainBuildStage; title: string; subtitle: string }> = [
  { stage: 1, title: '01. Plan Analysis', subtitle: 'Program, scale & circulation' },
  { stage: 2, title: '02. Structure & Slabs', subtitle: 'Foundation, columns & stair void' },
  { stage: 3, title: '03. Exterior & Openings', subtitle: 'Room-matched windows & roof' },
  { stage: 4, title: '04. Interior & Stairs', subtitle: 'Partitions, doors & glass rail' },
  { stage: 5, title: '05. Furnish & Landscape', subtitle: 'Furniture, lights & site' },
  { stage: 6, title: '06. 3D Audit & Repair', subtitle: 'Box3 collisions & AI check' },
];

export function ArchitectBuildRail({
  blueprint,
  activeStage,
  autoRunning,
  verificationReport,
  qcLoading,
  qcError,
  onSelectStage,
  onNextStage,
  onPrevStage,
  onAutoRun,
  onJumpToIssue,
  onResolveDimensions,
  onRunVisualCheck,
  onClose,
}: ArchitectBuildRailProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [editingDims, setEditingDims] = useState(false);
  const [widthVal, setWidthVal] = useState(String(blueprint.footprintWidth));
  const [depthVal, setDepthVal] = useState(String(blueprint.footprintDepth));
  const [heightVal, setHeightVal] = useState(String(blueprint.wallHeight));
  const [resolving, setResolving] = useState(false);
  const [dimError, setDimError] = useState<string | null>(null);

  const spec = blueprint.canonicalSpec;
  const extCount = spec?.walls.filter((w) => w.role === 'exterior').length ?? 0;
  const intCount = spec?.walls.filter((w) => w.role !== 'exterior').length ?? 0;
  const doorCount =
    spec?.walls.reduce(
      (sum, w) => sum + w.openings.filter((o) => o.type === 'door' || o.type === 'entry-door').length,
      0
    ) ?? 0;
  const winCount =
    spec?.walls.reduce(
      (sum, w) =>
        sum +
        w.openings.filter(
          (o) =>
            o.type === 'window' ||
            o.type === 'sliding-door' ||
            o.type === 'clerestory' ||
            o.type === 'frosted-window'
        ).length,
      0
    ) ?? 0;

  const handleApplyDims = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = Number(widthVal);
    const d = Number(depthVal);
    const h = Number(heightVal);
    if (!Number.isFinite(w) || w < 11.6 || w > 18) {
      setDimError('Width must be between 11.6 m and 18.0 m.');
      return;
    }
    if (!Number.isFinite(d) || d < 8.2 || d > 12) {
      setDimError('Depth must be between 8.2 m and 12.0 m.');
      return;
    }
    if (!Number.isFinite(h) || h < 2.9 || h > 3.6) {
      setDimError('Ceiling height must be between 2.9 m and 3.6 m.');
      return;
    }
    setDimError(null);
    setResolving(true);
    try {
      await onResolveDimensions(w, d, h);
      setEditingDims(false);
    } catch (err: unknown) {
      setDimError(err instanceof Error ? err.message : 'Unable to re-solve dimensions.');
    } finally {
      setResolving(false);
    }
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="fixed top-[62px] left-5 z-20 flex h-9 items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#d9a460]/45 px-3 text-xs font-medium text-[#f3f1ed] shadow-xl transition-colors hover:border-[#d9a460]"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.92)' }}
      >
        <Sparkles className="h-3.5 w-3.5 text-[#d9a460]" />
        <span>Architect Build · Stage {activeStage}/6</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Step-by-step Architect Build Rail"
      className="fixed top-[62px] left-5 z-20 flex max-h-[calc(100vh-210px)] w-[320px] flex-col overflow-hidden rounded-xl border border-white/12 text-[#f3f1ed] shadow-2xl"
      style={{ backgroundColor: 'rgba(17, 20, 25, 0.94)', backdropFilter: 'blur(12px)' }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 px-4 pt-3.5 pb-2.5">
        <div className="min-w-0">
          <p className="text-[11px] text-[#d9a460]">
            Architect Brain · Stage {activeStage} of 6
          </p>
          <h2 className="font-display truncate text-sm font-semibold text-white">
            {blueprint.name}
          </h2>
          <p className="font-mono-num mt-0.5 text-[11px] text-[#a3a098]">
            {blueprint.footprintWidth.toFixed(1)} × {blueprint.footprintDepth.toFixed(1)} m · {blueprint.stories}F · {blueprint.rooms.length} rooms
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Minimize build rail"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#9b9a94] hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close build rail and view finished home"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#9b9a94] hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Stage Stepper */}
      <div className="border-t border-white/8 px-3 py-2">
        <div className="flex flex-col gap-0.5">
          {STAGE_META.map((item) => {
            const isCurrent = item.stage === activeStage;
            const isDone = item.stage < activeStage || (item.stage === 6 && Boolean(verificationReport?.passed));
            return (
              <button
                key={item.stage}
                type="button"
                onClick={() => onSelectStage(item.stage)}
                className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                  isCurrent
                    ? 'bg-[#d9a460]/16 text-white'
                    : 'text-[#b6b1a7] hover:bg-white/6 hover:text-white'
                }`}
              >
                <div className="min-w-0">
                  <p className={`truncate text-xs ${isCurrent ? 'font-semibold text-[#f7d9ab]' : 'font-medium'}`}>
                    {item.title}
                  </p>
                  {isCurrent && (
                    <p className="truncate text-[11px] text-[#a3a098]">{item.subtitle}</p>
                  )}
                </div>
                <span className="ml-2 shrink-0 text-[10px]">
                  {isDone && !isCurrent ? (
                    <Check className="h-3.5 w-3.5 text-[#d9a460]" />
                  ) : isCurrent && autoRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d9a460]" />
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Stage Details (scrolls smoothly if long) */}
      <div className="flex-1 overflow-y-auto border-t border-white/8 px-4 py-3 text-xs">
        {activeStage === 1 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-white">Envelope &amp; Zoning</span>
              <button
                type="button"
                onClick={() => {
                  setWidthVal(String(blueprint.footprintWidth));
                  setDepthVal(String(blueprint.footprintDepth));
                  setHeightVal(String(blueprint.wallHeight));
                  setDimError(null);
                  setEditingDims((v) => !v);
                }}
                className="flex items-center gap-1 whitespace-nowrap text-[11px] text-[#d9a460] hover:underline"
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>{editingDims ? 'Cancel' : 'Edit Size'}</span>
              </button>
            </div>

            {editingDims ? (
              <form onSubmit={handleApplyDims} className="space-y-2 pt-1">
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[10px] text-[#a3a098]">
                    Width (m)
                    <input
                      type="number"
                      step="0.1"
                      min="11.6"
                      max="18"
                      value={widthVal}
                      onChange={(e) => setWidthVal(e.target.value)}
                      className="font-mono-num mt-0.5 w-full rounded bg-white/8 px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#d9a460]"
                    />
                  </label>
                  <label className="text-[10px] text-[#a3a098]">
                    Depth (m)
                    <input
                      type="number"
                      step="0.1"
                      min="8.2"
                      max="12"
                      value={depthVal}
                      onChange={(e) => setDepthVal(e.target.value)}
                      className="font-mono-num mt-0.5 w-full rounded bg-white/8 px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#d9a460]"
                    />
                  </label>
                  <label className="text-[10px] text-[#a3a098]">
                    Height (m)
                    <input
                      type="number"
                      step="0.1"
                      min="2.9"
                      max="3.6"
                      value={heightVal}
                      onChange={(e) => setHeightVal(e.target.value)}
                      className="font-mono-num mt-0.5 w-full rounded bg-white/8 px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#d9a460]"
                    />
                  </label>
                </div>
                {dimError && <p className="text-[11px] text-amber-300">{dimError}</p>}
                <button
                  type="submit"
                  disabled={resolving}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#d9a460] py-1.5 text-xs font-semibold text-[#14171c] hover:bg-[#e7b471] disabled:opacity-60"
                >
                  {resolving && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span>Re-Solve Plan</span>
                </button>
              </form>
            ) : (
              <>
                <p className="leading-relaxed text-[#cfc9be]">
                  {blueprint.planAnalysis?.scaleStatus === 'missing'
                    ? 'Drawing scale was not explicit; dimensions are estimated. Confirm size above before final export.'
                    : 'Public rooms are oriented South for daylight; wet rooms stack North; stair core reserves unobstructed front entry clearance.'}
                </p>
                <div className="divide-y divide-white/6 border-t border-white/8 pt-1.5 text-[11px]">
                  {blueprint.rooms.slice(0, 8).map((rm) => (
                    <div key={rm.id} className="flex items-center justify-between py-1">
                      <span className="truncate text-[#e6e2da]">{rm.name}</span>
                      <span className="font-mono-num ml-2 shrink-0 text-[#9b9a94]">
                        L{rm.level} · {rm.type}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {activeStage === 2 && (
          <div className="space-y-2 text-[#cfc9be]">
            <p className="font-medium text-white">Foundation, Slabs &amp; Column Grid</p>
            <p className="leading-relaxed">
              Showing structural slab bearings, <span className="font-mono-num text-white">{spec?.columns.length ?? 0}</span> aligned structural columns, and the exact Level 2 stairwell void cutout.
            </p>
            {spec?.stair && (
              <p className="font-mono-num text-[11px] text-[#a3a098]">
                Void: [{spec.stair.cutX1.toFixed(2)}..{spec.stair.cutX2.toFixed(2)}] × [{spec.stair.cutZ1.toFixed(2)}..{spec.stair.cutZ2.toFixed(2)}] m
              </p>
            )}
          </div>
        )}

        {activeStage === 3 && (
          <div className="space-y-2 text-[#cfc9be]">
            <p className="font-medium text-white">Room-Matched Exterior Shell</p>
            <p className="leading-relaxed">
              <span className="font-mono-num text-white">{extCount}</span> exterior bays split cleanly at interior wall joins with <span className="font-mono-num text-white">{winCount}</span> room-appropriate openings — frosted clerestory glazing for bathrooms, ribbon windows for kitchens, and terrace sliders for living spaces.
            </p>
            <p className="text-[11px] text-[#a3a098]">
              Interior ceilings locked to matte white plaster; cedar soffits restricted to exterior cantilevered eaves.
            </p>
          </div>
        )}

        {activeStage === 4 && (
          <div className="space-y-2 text-[#cfc9be]">
            <p className="font-medium text-white">Partitions, Doors &amp; Stair Core</p>
            <p className="leading-relaxed">
              Built <span className="font-mono-num text-white">{intCount}</span> interior/CAD partitions and <span className="font-mono-num text-white">{doorCount}</span> framed doorways clear of feature walls and the staircase core.
            </p>
            {spec?.stair && (
              <p className="font-mono-num text-[11px] text-[#a3a098]">
                {spec.stair.risers} risers @ {(spec.stair.riserHeight * 100).toFixed(1)} cm · +{spec.stair.entryClearanceM.toFixed(2)} m entry clearance
              </p>
            )}
          </div>
        )}

        {activeStage === 5 && (
          <div className="space-y-2 text-[#cfc9be]">
            <p className="font-medium text-white">Furnishings, Lighting &amp; Site</p>
            <p className="leading-relaxed">
              Room suites, backlit marble TV walls, wet-room fixtures, warm interior lighting, exterior pathways, pool terrace, and branched landscape trees are seated flush to finished floor levels and grade.
            </p>
          </div>
        )}

        {activeStage === 6 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-white">
                {verificationReport?.passed ? '3D Audit Passed' : '3D Audit Findings'}
              </span>
              <span className="font-mono-num text-[11px] text-[#a3a098]">
                {verificationReport?.checksRun ?? 0} checks · {verificationReport?.autoFixedCount ?? 0} repaired
              </span>
            </div>

            <div className="divide-y divide-white/8">
              {(verificationReport?.issues ?? []).map((issue) => (
                <div key={issue.id} className="py-2 first:pt-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      {issue.severity === 'error' || issue.severity === 'warning' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      ) : (
                        <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d9a460]" />
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-[#f3f1ed]">{issue.title}</p>
                        <p className="mt-0.5 text-[11px] leading-snug text-[#a3a098]">{issue.detail}</p>
                      </div>
                    </div>
                    {issue.focusPos && issue.focusTarget && (
                      <button
                        type="button"
                        onClick={() => onJumpToIssue(issue)}
                        title="Fly camera to inspect"
                        className="flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-[10px] font-medium text-[#d9a460] hover:bg-white/8"
                      >
                        <Crosshair className="h-3 w-3" />
                        <span>Jump</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {qcError && <p className="text-[11px] text-amber-300">{qcError}</p>}

            <button
              type="button"
              onClick={onRunVisualCheck}
              disabled={qcLoading}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#d9a460]/50 bg-[#d9a460]/12 py-1.5 text-xs font-medium text-[#f7d9ab] transition-colors hover:bg-[#d9a460]/22 disabled:opacity-60"
            >
              {qcLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              <span>{qcLoading ? 'Capturing Views...' : 'Run AI Visual Check'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer Navigation Controls */}
      <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2.5">
        <button
          type="button"
          onClick={onPrevStage}
          disabled={activeStage <= 1 || autoRunning}
          className="flex h-8 items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-white/8 px-2.5 text-xs font-medium text-[#f3f1ed] hover:bg-white/14 disabled:opacity-35"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>

        {activeStage < 6 && (
          <button
            type="button"
            onClick={onAutoRun}
            disabled={autoRunning}
            className="flex h-8 items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-white/15 px-2.5 text-xs font-medium text-[#e6e2da] hover:bg-white/8 disabled:opacity-50"
          >
            <Play className="h-3 w-3 text-[#d9a460]" />
            <span>Auto-Build</span>
          </button>
        )}

        <button
          type="button"
          onClick={activeStage >= 6 ? onClose : onNextStage}
          disabled={autoRunning}
          className="flex h-8 items-center gap-1 whitespace-nowrap shrink-0 rounded-lg bg-[#d9a460] px-3 text-xs font-semibold text-[#14171c] hover:bg-[#e8b673] disabled:opacity-50"
        >
          <span>{activeStage >= 6 ? 'Finish' : 'Next Stage'}</span>
          {activeStage < 6 && <ChevronRight className="h-3.5 w-3.5" />}
        </button>
      </div>
    </aside>
  );
}
