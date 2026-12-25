import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { ArchitecturalBlueprint, InteriorThemeId } from '../data/blueprintTypes';
import type { RenderTier } from '../data/sceneIR';

interface StudioModalProps {
  currentBlueprint: ArchitecturalBlueprint | null;
  interiorTheme: InteriorThemeId;
  activeTowerFloor: number | null;
  onClose: () => void;
  onSyncGlb: (glbUrl: string) => Promise<void>;
  onResetGlb: () => void;
}

interface EngineStatus {
  blenderInstalled: boolean;
  blenderVersion: string;
  pythonInstalled: boolean;
  ifcAvailable: boolean;
  higgsfieldConfigured: boolean;
  geminiConfigured: boolean;
}

interface QcReport {
  status: 'PASS' | 'PASS_WITH_WARNINGS' | 'FAIL';
  score: number;
  summary: { totalChecks: number; passed: number; errors: number; warnings: number };
  checks: Array<{ id: string; category: string; passed: boolean; severity: string; detail: string }>;
  corrections: Array<{ checkId: string; instruction: string }>;
}

interface RenderJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  tier: RenderTier;
  error?: string;
  renders?: Array<{ id: string; label: string; url: string; sizeBytes: number }>;
  glbUrl?: string;
  qc?: QcReport;
}

const DEFAULT_VIEWS = [
  { id: 'exterior_front', label: 'Exterior Front' },
  { id: 'exterior_aerial', label: 'Aerial' },
  { id: 'side_elevation', label: 'Side Elevation' },
  { id: 'facade_closeup', label: 'Facade Close-up' },
  { id: 'landscape_closeup', label: 'Landscape' },
  { id: 'living_room', label: 'Living Room' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'roof_view', label: 'Roof View' },
  { id: 'cutaway', label: 'Cutaway' },
];

export function StudioModal({
  currentBlueprint,
  interiorTheme,
  activeTowerFloor,
  onClose,
  onSyncGlb,
  onResetGlb,
}: StudioModalProps) {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [tier, setTier] = useState<RenderTier>('preview');
  const [selectedViews, setSelectedViews] = useState<string[]>(['exterior_front', 'living_room', 'cutaway']);
  const [qc, setQc] = useState<QcReport | null>(null);
  const [job, setJob] = useState<RenderJob | null>(null);
  const [hfSequence, setHfSequence] = useState('cinematic_showcase');
  const [hfInfo, setHfInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [glbSynced, setGlbSynced] = useState(false);

  useEffect(() => {
    fetch('/api/engine-status')
      .then((r) => r.json())
      .then((data) => setStatus(data))
      .catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    if (!job || job.status !== 'running') return;
    const timer = window.setInterval(() => {
      fetch(`/api/render-job/${job.id}`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.job) {
            setJob(d.job);
            if (d.job.qc) setQc(d.job.qc);
          }
        })
        .catch(() => {});
    }, 2500);
    return () => window.clearInterval(timer);
  }, [job]);

  const toggleView = (id: string) => {
    setSelectedViews((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const downloadJson = (data: unknown, fileName: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportIR = async () => {
    setBusy('ir');
    setError(null);
    try {
      const res = await fetch('/api/scene-ir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: currentBlueprint, tier, theme: interiorTheme, activeTowerFloor }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to compile Scene IR.');
      downloadJson(data.ir, `${(currentBlueprint?.name || 'courtyard-pavilion').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-scene-ir.json`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to export Scene IR.');
    } finally {
      setBusy(null);
    }
  };

  const handleRunQC = async () => {
    setBusy('qc');
    setError(null);
    try {
      const res = await fetch('/api/qc-inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: currentBlueprint }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'QC inspection failed.');
      setQc(data.report);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to run QC check.');
    } finally {
      setBusy(null);
    }
  };

  const handleStartRender = async () => {
    if (selectedViews.length === 0) {
      setError('Select at least one camera view to render.');
      return;
    }
    setBusy('render');
    setError(null);
    try {
      const res = await fetch('/api/render-job', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: currentBlueprint, tier, views: selectedViews }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start Blender render job.');
      setJob(data.job);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Render launch failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleExportHiggsfield = async () => {
    setBusy('hf');
    setError(null);
    setHfInfo(null);
    try {
      const res = await fetch('/api/higgsfield-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blueprint: currentBlueprint, sequence: hfSequence, jobId: job?.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Higgsfield export failed.');
      downloadJson(data.manifest, `higgsfield-${hfSequence}.json`);
      setHfInfo(
        `Exported ${data.manifest.shotCount} geometry-locked shots (${data.manifest.totalDurationSec}s).` +
          (data.manifest.apiConfigured ? '' : ' Add HIGGSFIELD_API_KEY for live submission.')
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to export Higgsfield manifest.');
    } finally {
      setBusy(null);
    }
  };

  const handleSyncGlb = async () => {
    if (!job?.glbUrl) return;
    setBusy('glb');
    setError(null);
    try {
      await onSyncGlb(job.glbUrl);
      setGlbSynced(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load synced GLB.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Blender Cycles Studio and Export"
    >
      <div
        className="max-h-[92vh] w-full max-w-[700px] overflow-y-auto rounded-2xl border border-white/12 p-5 text-[#f3f1ed] shadow-2xl"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.98)' }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/8 pb-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Studio &amp; Export Pipeline
            </h2>
            <p className="mt-0.5 text-xs text-[#a8a49c]">
              Blender Cycles (AgX) rendering, Scene IR sync, independent QC inspection &amp; Higgsfield video manifests.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9b9a94] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Engine Capability Badges */}
        <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
          <span
            className={`rounded-md border px-2 py-0.5 ${
              status?.blenderInstalled
                ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200'
                : 'border-amber-400/40 bg-amber-500/12 text-amber-200'
            }`}
          >
            {status?.blenderInstalled ? status.blenderVersion : 'Blender Local/Worker Mode'}
          </span>
          <span
            className={`rounded-md border px-2 py-0.5 ${
              status?.geminiConfigured
                ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-200'
                : 'border-white/15 bg-white/5 text-[#b8b4ac]'
            }`}
          >
            Gemini {status?.geminiConfigured ? 'Ready' : 'Key Unset'}
          </span>
          <span className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[#b8b4ac]">
            IFC4 {status?.ifcAvailable ? 'Ready' : 'Install ifcopenshell'}
          </span>
          <span className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[#b8b4ac]">
            Higgsfield {status?.higgsfieldConfigured ? 'Live API' : 'Manifest Export'}
          </span>
        </div>

        {/* 1. Render Quality Mode & Camera Views */}
        <div className="mt-4 rounded-xl border border-white/10 bg-[#171b22] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">1. Blender Cycles Render Mode</span>
            <div className="flex rounded-lg bg-white/6 p-0.5 text-[11px]">
              {(['preview', 'professional', 'ultra'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTier(t)}
                  className={`rounded-md px-2.5 py-1 font-medium capitalize transition-colors ${
                    tier === t ? 'bg-[#d9a460] text-[#14171c]' : 'text-[#b8b4ac] hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {DEFAULT_VIEWS.map((v) => {
              const active = selectedViews.includes(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => toggleView(v.id)}
                  className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                    active
                      ? 'border-[#d9a460]/70 bg-[#d9a460]/18 text-[#f7d9ab]'
                      : 'border-white/10 bg-white/4 text-[#a8a49c] hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleStartRender}
              disabled={busy === 'render' || job?.status === 'running'}
              className="flex items-center gap-1.5 rounded-lg bg-[#d9a460] px-3.5 py-1.5 text-xs font-semibold text-[#14171c] hover:bg-[#ebb875] disabled:opacity-55"
            >
              {busy === 'render' || job?.status === 'running' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{job?.status === 'running' ? 'Rendering Cycles...' : 'Render in Blender'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportIR}
              disabled={busy === 'ir'}
              className="flex items-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#e6e1d7] hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5 text-[#d9a460]" />
              <span>Export Scene IR JSON</span>
            </button>

            <button
              type="button"
              onClick={handleRunQC}
              disabled={busy === 'qc'}
              className="flex items-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#e6e1d7] hover:bg-white/10"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#d9a460]" />
              <span>Run AI QC Check</span>
            </button>
          </div>
        </div>

        {/* Completed Cycles Renders & GLB Sync */}
        {job?.status === 'completed' && job.renders && job.renders.length > 0 && (
          <div className="mt-3.5 rounded-xl border border-emerald-400/25 bg-emerald-500/8 p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-200">
                Cycles Render Complete ({job.renders.length} views)
              </span>
              <div className="flex items-center gap-2">
                {job.glbUrl && (
                  <button
                    type="button"
                    onClick={glbSynced ? () => { onResetGlb(); setGlbSynced(false); } : handleSyncGlb}
                    className="flex items-center gap-1 rounded-md border border-[#d9a460]/60 bg-[#d9a460]/20 px-2.5 py-1 text-[11px] font-medium text-[#f7d9ab]"
                  >
                    {glbSynced ? <RefreshCw className="h-3 w-3" /> : <Layers className="h-3 w-3" />}
                    <span>{glbSynced ? 'Restore Procedural' : 'Sync GLB to Viewport'}</span>
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {job.renders.map((r) => (
                <a
                  key={r.id}
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="overflow-hidden rounded-lg border border-white/12 bg-black/40"
                >
                  <img src={r.url} alt={r.label} className="aspect-video w-full object-cover" />
                  <div className="px-2 py-1 text-[10px] text-[#e6e1d7]">{r.label}</div>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* QC Inspection Report */}
        {qc && (
          <div className="mt-3.5 rounded-xl border border-white/10 bg-[#171b22] p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                {qc.status === 'PASS' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <TriangleAlert className="h-4 w-4 text-amber-400" />
                )}
                <span>QC Inspection: {qc.status} ({qc.score}/100)</span>
              </div>
              <span className="font-mono-num text-[11px] text-[#a8a49c]">
                {qc.summary.passed}/{qc.summary.totalChecks} checks
              </span>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] sm:grid-cols-2">
              {qc.checks.map((c) => (
                <div key={c.id} className="rounded-md bg-white/4 px-2 py-1 text-[#cfc9be]">
                  <span className={c.passed ? 'text-emerald-400' : 'text-amber-400'}>
                    {c.passed ? '✓' : '!'}{' '}
                  </span>
                  <span className="font-medium text-white">{c.category}:</span> {c.detail}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. Higgsfield Geometry-Locked Video Walkthrough */}
        <div className="mt-3.5 rounded-xl border border-white/10 bg-[#171b22] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Film className="h-3.5 w-3.5 text-[#d9a460]" />
              <span>2. Higgsfield Cinematic Video (Geometry-Locked)</span>
            </span>
            <select
              value={hfSequence}
              onChange={(e) => setHfSequence(e.target.value)}
              className="rounded-md border border-white/14 bg-[#111419] px-2 py-1 text-[11px] text-[#f3f1ed]"
            >
              <option value="cinematic_showcase">Cinematic Showcase</option>
              <option value="exterior_flyover">Exterior Flyover</option>
              <option value="interior_walkthrough">Interior Walkthrough</option>
              <option value="landscape_presentation">Landscape Presentation</option>
              <option value="day_to_night">Day-to-Night Transition</option>
            </select>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportHiggsfield}
              disabled={busy === 'hf'}
              className="flex items-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#e6e1d7] hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5 text-[#d9a460]" />
              <span>Export Video Shot Manifest</span>
            </button>
            {hfInfo && <span className="text-[11px] text-emerald-300">{hfInfo}</span>}
          </div>
        </div>

        {(error || job?.error) && (
          <div role="alert" className="mt-3 rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200">
            {error || job?.error}
          </div>
        )}
      </div>
    </div>
  );
}
