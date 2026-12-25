import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  Film,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';
import type {
  ArchitecturalBlueprint,
  QualityControlReport,
} from '../data/blueprintTypes';
import { downloadJsonFile } from '../scene/blenderExport';
import type { ArchitecturalViewer } from '../scene/viewer';

export type StudioPipelineTab = 'blender' | 'qc' | 'higgsfield';
export type BlenderRenderPreset = 'preview' | 'professional' | 'ultra';

interface StudioPipelineModalProps {
  initialTab?: StudioPipelineTab;
  buildingName: string;
  activeRoomName: string | null;
  lightingLabel: string;
  isTower: boolean;
  towerFloors: number;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  blueprint: ArchitecturalBlueprint | null;
  qcReport: QualityControlReport | null;
  onQcReport: (report: QualityControlReport | null) => void;
  viewerRef: RefObject<ArchitecturalViewer | null>;
  onLoadEmpireTower?: () => void;
  onClose: () => void;
}

const MODEL_LABELS: Record<string, string> = {
  'wan-3.0': 'Wan 3.0 (1080p)',
  'wan-2.7': 'Wan 2.7 (1080p)',
  'kling-2.6-pro': 'Kling 2.6 Pro',
};

const RENDER_PRESET_CARDS: Array<{
  id: BlenderRenderPreset;
  label: string;
  spec: string;
}> = [
  { id: 'preview', label: 'Preview', spec: '64 spp · 720p' },
  { id: 'professional', label: 'Professional', spec: '192 spp · 1080p' },
  { id: 'ultra', label: 'Ultra 4K', spec: '512 spp · 2160p' },
];

const MATERIAL_SCHEDULE = [
  { id: 'wood', name: 'Natural Wood Grain (Oak & Walnut)', maps: 'Wave Grain · Bump · Roughness Map' },
  { id: 'marble', name: 'Calacatta Marble with Veins', maps: 'Noise-Warped Veins · Clearcoat 0.85' },
  { id: 'granite', name: 'Honed Speckled Granite', maps: 'High-Freq Mineral · Roughness 0.22-0.42' },
  { id: 'concrete', name: 'Board-Formed Concrete', maps: 'Scale Noise · AO Crevice · Micro-Bevel' },
  { id: 'stone', name: 'Natural Travertine Stone', maps: 'Porous Bump · AO Crevice · Warm Albedo' },
  { id: 'brick', name: 'Running-Bond Exterior Brick', maps: 'Procedural Brick · Mortar Relief' },
  { id: 'tile', name: 'Rectified Ceramic Tile', maps: 'Grid Joints · Satin Glaze 0.34' },
  { id: 'glass', name: 'Thin Fresnel Architectural Glass', maps: 'IOR 1.52 · Transmission 0.92 · Clearcoat' },
  { id: 'metal', name: 'Brushed Bronze & Brass', maps: 'Anisotropic Noise · Metallic 0.88-0.96' },
  { id: 'plaster', name: 'Matte Painted Lime Plaster', maps: 'Subtle Trowel · AO Crevice Mix' },
  { id: 'fabric', name: 'Woven Boucle & Linen', maps: 'Fine Micro-Bump · Roughness 0.94' },
  { id: 'leather', name: 'Full-Grain Aniline Leather', maps: 'Pebble Grain · Satin Sheen 0.42' },
  { id: 'grass', name: 'Varied Organic Grass & Soil', maps: 'Color Variation · Deep Relief' },
  { id: 'water', name: 'Rippled Reflective Pool Water', maps: 'IOR 1.333 · Wave Bump · Transmission' },
];

const GEOMETRY_GUARDRAIL =
  'Strict continuity: preserve exact approved architectural facade, window bay spacing, proportions, roofline, and PBR materials without altering structural geometry.';

const SEQUENCE_PRESETS: Array<{ id: string; label: string; motion: string }> = [
  {
    id: 'exterior-orbit',
    label: 'Exterior Orbit',
    motion: 'Smooth stabilized drone orbit slowly curving around the front elevation, showcasing crisp balconies, rooflines, and landscaping.',
  },
  {
    id: 'interior-dolly',
    label: 'Interior Dolly',
    motion: 'Slow architectural gimbal dolly-in gliding through the interior space, capturing natural window reflections and wood/marble texture relief.',
  },
  {
    id: 'landscape-flyover',
    label: 'Landscape Flyover',
    motion: 'Gentle descending aerial flyover gliding over tree canopies, stone pathways, and pool terrace toward the main entrance facade.',
  },
  {
    id: 'day-to-night',
    label: 'Day-to-Night',
    motion: 'Locked architectural hero frame transitioning smoothly from golden hour sunlight into twilight blue hour as warm interior lights turn on.',
  },
  {
    id: 'hero-reveal',
    label: 'Hero Reveal',
    motion: 'Low-angle tilt-up architectural reveal from the podium terrace and greenery climbing cleanly to the full facade crown.',
  },
];

function slugifyName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'atelier-plan-model';
}

function buildDefaultPrompt(
  buildingName: string,
  activeRoomName: string | null,
  lightingLabel: string,
  isTower: boolean,
  motionOverride?: string,
  lockGeometry = true
): string {
  const subject = activeRoomName
    ? `${activeRoomName} inside ${buildingName}`
    : isTower
      ? `${buildingName} luxury residential tower with illuminated glass balconies`
      : `${buildingName} modern architectural residence`;
  const motion =
    motionOverride ??
    (activeRoomName
      ? SEQUENCE_PRESETS[1].motion
      : SEQUENCE_PRESETS[0].motion);
  const core = `Photorealistic architectural film of ${subject}, ${lightingLabel.toLowerCase()} lighting, 35mm cinema lens. ${motion}`;
  return lockGeometry ? `${core} ${GEOMETRY_GUARDRAIL}` : core;
}

export function StudioPipelineModal({
  initialTab = 'blender',
  buildingName,
  activeRoomName,
  lightingLabel,
  isTower,
  towerFloors,
  sunAzimuthDeg,
  sunElevationDeg,
  blueprint,
  qcReport,
  onQcReport,
  viewerRef,
  onLoadEmpireTower,
  onClose,
}: StudioPipelineModalProps) {
  const [activeTab, setActiveTab] = useState<StudioPipelineTab>(initialTab);

  // Blender Studio Engine state
  const [renderPreset, setRenderPreset] = useState<BlenderRenderPreset>('professional');
  const [animateTurntable, setAnimateTurntable] = useState(true);
  const [renderImages, setRenderImages] = useState(false);
  const [exportingKind, setExportingKind] = useState<
    'bundle' | 'glb' | 'gltf' | 'obj' | 'py' | 'native' | 'manifest' | null
  >(null);
  const [lastGlbFilename, setLastGlbFilename] = useState<string>(
    `${slugifyName(buildingName)}.glb`
  );
  const [blenderStatus, setBlenderStatus] = useState<string | null>(null);
  const [blenderError, setBlenderError] = useState<string | null>(null);

  // AI Quality Control state
  const [qcLoading, setQcLoading] = useState(false);
  const [qcError, setQcError] = useState<string | null>(null);
  const [qcFrames, setQcFrames] = useState<string[]>([]);

  // Higgsfield AI Video state
  const [hfConfigured, setHfConfigured] = useState<boolean | null>(null);
  const [hfModels, setHfModels] = useState<string[]>(['wan-3.0', 'wan-2.7', 'kling-2.6-pro']);
  const [model, setModel] = useState<string>('wan-3.0');
  const [duration, setDuration] = useState<5 | 10>(5);
  const [aspectRatio, setAspectRatio] = useState<'adaptive' | '16:9' | '9:16' | '1:1'>('16:9');
  const [lockGeometry, setLockGeometry] = useState(true);
  const [selectedSequenceId, setSelectedSequenceId] = useState<string>(
    activeRoomName ? 'interior-dolly' : 'exterior-orbit'
  );
  const [prompt, setPrompt] = useState<string>(() =>
    buildDefaultPrompt(buildingName, activeRoomName, lightingLabel, isTower, undefined, true)
  );
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [uploadDataUrl, setUploadDataUrl] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [jobRequestId, setJobRequestId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [hfLoading, setHfLoading] = useState(false);
  const [hfError, setHfError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const activeQcFixes = (qcReport?.defects ?? [])
    .filter((d) => d.blenderFixDirective.trim().length > 0)
    .map((d) => ({
      id: d.id,
      category: d.category,
      blenderFixDirective: d.blenderFixDirective,
      autoFixAction: d.autoFixAction,
    }));

  const captureFrame = useCallback(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    try {
      const png = viewer.captureSnapshot('image/png');
      const jpeg = viewer.captureSnapshot('image/jpeg', 0.9);
      setPreviewDataUrl(png);
      setUploadDataUrl(jpeg);
      setHfError(null);
    } catch {
      setHfError('Could not capture the current 3D frame. Try interacting with the view first.');
    }
  }, [viewerRef]);

  useEffect(() => {
    setLastGlbFilename(`${slugifyName(buildingName)}.glb`);
  }, [buildingName]);

  useEffect(() => {
    let active = true;
    fetch('/api/higgsfield/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean; models?: string[] } | null) => {
        if (!active || !data) return;
        setHfConfigured(Boolean(data.configured));
        if (Array.isArray(data.models) && data.models.length > 0) {
          setHfModels(data.models);
          setModel((prev) => (data.models!.includes(prev) ? prev : data.models![0]));
        }
      })
      .catch(() => {
        if (active) setHfConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (activeTab === 'higgsfield' && !previewDataUrl) {
      captureFrame();
    }
  }, [activeTab, previewDataUrl, captureFrame]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!jobRequestId) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(`/api/higgsfield/job/${encodeURIComponent(jobRequestId)}`);
        const data = (await res.json()) as {
          status?: string;
          videoUrl?: string;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setHfError(data?.error || 'Could not check render job status.');
          setHfLoading(false);
          setJobRequestId(null);
          return;
        }
        const status = data.status || 'processing';
        setJobStatus(status);
        if (status === 'completed' || data.videoUrl) {
          if (data.videoUrl) {
            setVideoUrl(data.videoUrl);
          } else {
            setHfError('Render finished without a playable video URL.');
          }
          setHfLoading(false);
          setJobRequestId(null);
          return;
        }
        if (status === 'failed' || status === 'cancelled' || status === 'error') {
          setHfError(data.error || `Higgsfield render ${status}.`);
          setHfLoading(false);
          setJobRequestId(null);
          return;
        }
        pollTimerRef.current = window.setTimeout(poll, 4000);
      } catch {
        if (!cancelled) {
          setHfError('Connection interrupted while checking render status.');
          setHfLoading(false);
          setJobRequestId(null);
        }
      }
    };

    pollTimerRef.current = window.setTimeout(poll, 3000);
    return () => {
      cancelled = true;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, [jobRequestId]);

  const handleDownloadBlenderBundle = async () => {
    setExportingKind('bundle');
    setBlenderError(null);
    setBlenderStatus(null);
    try {
      const liveSun = viewerRef.current?.getSunAngles();
      const res = await fetch('/api/blender/export-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingName,
          preset: renderPreset,
          animateTurntable,
          renderImages,
          sunAzimuthDeg: liveSun?.azimuthDeg ?? sunAzimuthDeg,
          sunElevationDeg: liveSun?.elevationDeg ?? sunElevationDeg,
          blueprint: blueprint ?? {
            name: buildingName,
            buildingKind: isTower ? 'tower' : 'villa',
            towerFloors: isTower ? towerFloors : undefined,
          },
          qcCorrections: activeQcFixes,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Could not generate Blender studio bundle.');
      }
      const blob = await res.blob();
      const filename = `${slugifyName(buildingName)}-blender-studio.zip`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setBlenderStatus(
        `Downloaded ${filename} (7 modular Python files, 14 PBR material classes, Cycles ${renderPreset} preset${
          activeQcFixes.length > 0 ? `, + ${activeQcFixes.length} AI QC fixes` : ''
        }). Run build_project.py in Blender 4.x locally to produce the .blend & Cycles renders.`
      );
    } catch (err: unknown) {
      setBlenderError(err instanceof Error ? err.message : 'Blender bundle export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportGLB = async () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    setExportingKind('glb');
    setBlenderError(null);
    setBlenderStatus(null);
    try {
      const filename = await viewer.exportGLB(buildingName);
      setLastGlbFilename(filename);
      setBlenderStatus(`Exported ${filename} at metric scale (1 unit = 1m).`);
    } catch (err: unknown) {
      setBlenderError(err instanceof Error ? err.message : 'GLB export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportGLTF = async () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    setExportingKind('gltf');
    setBlenderError(null);
    setBlenderStatus(null);
    try {
      const filename = await viewer.exportGLTF(buildingName);
      setBlenderStatus(`Exported editable ${filename} (JSON glTF 2.0 with embedded PBR data).`);
    } catch (err: unknown) {
      setBlenderError(err instanceof Error ? err.message : 'GLTF export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportOBJ = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    setExportingKind('obj');
    setBlenderError(null);
    setBlenderStatus(null);
    try {
      const filename = viewer.exportOBJ(buildingName);
      setBlenderStatus(`Exported ${filename} (Wavefront OBJ geometry).`);
    } catch (err: unknown) {
      setBlenderError(err instanceof Error ? err.message : 'OBJ export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportPython = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    setExportingKind('py');
    setBlenderError(null);
    setBlenderStatus(null);
    try {
      const scriptFile = viewer.exportBlenderScript({
        buildingName,
        glbFilename: lastGlbFilename,
        animateTurntable,
      });
      setBlenderStatus(
        `Saved ${scriptFile}. Place beside ${lastGlbFilename} and run inside Blender 4.x Scripting tab.`
      );
    } catch (err: unknown) {
      setBlenderError(err instanceof Error ? err.message : 'Blender script export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportNativeTower = () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    setExportingKind('native');
    setBlenderError(null);
    setBlenderStatus(null);
    try {
      const scriptFile = viewer.exportNativeTowerBlenderScript({
        buildingName: isTower ? buildingName : 'Atelier Empire',
        towerFloors: isTower ? towerFloors : 14,
        animateTurntable,
      });
      setBlenderStatus(
        `Saved ${scriptFile}. Run standalone inside Blender 4.x to construct the native H-tower.`
      );
    } catch (err: unknown) {
      setBlenderError(
        err instanceof Error ? err.message : 'Native Blender tower script export failed.'
      );
    } finally {
      setExportingKind(null);
    }
  };

  const handleDownloadMaterialSchedule = () => {
    setExportingKind('manifest');
    try {
      const filename = `${slugifyName(buildingName)}-material-asset-schedule.json`;
      downloadJsonFile(
        {
          project: buildingName,
          generatedAt: new Date().toISOString(),
          buildingKind: isTower ? 'tower' : 'villa',
          renderPreset,
          planAnalysis: blueprint?.planAnalysis ?? null,
          materialsCatalog: MATERIAL_SCHEDULE,
          deliverableFormats: [
            'Blender 4.x Modular Studio (.zip -> .blend)',
            'Binary glTF (.glb)',
            'JSON glTF (.gltf)',
            'Wavefront OBJ (.obj)',
            'IFC4 / BIM Interchange (via Blender bundle ifcopenshell module)',
          ],
        },
        filename
      );
      setBlenderStatus(`Downloaded ${filename}.`);
    } finally {
      setExportingKind(null);
    }
  };

  const handleRunQualityControl = async () => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    setQcLoading(true);
    setQcError(null);
    try {
      const frames = viewer.captureMultiAngleSnapshots();
      setQcFrames(frames);
      const res = await fetch('/api/qc-inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buildingName,
          frames,
          blueprint: blueprint ?? {
            name: buildingName,
            buildingKind: isTower ? 'tower' : 'villa',
            towerFloors: isTower ? towerFloors : undefined,
          },
        }),
      });
      const data = (await res.json()) as { report?: QualityControlReport; error?: string };
      if (!res.ok) {
        throw new Error(data?.error || 'AI quality-control inspection failed.');
      }
      const report = data?.report;
      if (!report || !report.categoryScores) {
        throw new Error('Quality-control agent returned an invalid report format.');
      }
      onQcReport(report);
    } catch (err: unknown) {
      setQcError(err instanceof Error ? err.message : 'Quality-control inspection failed.');
    } finally {
      setQcLoading(false);
    }
  };

  const handleDownloadQcReport = () => {
    if (!qcReport) return;
    downloadJsonFile(qcReport, `${slugifyName(buildingName)}-validation-report.json`);
  };

  const handleSelectSequence = (presetId: string) => {
    setSelectedSequenceId(presetId);
    const chosen = SEQUENCE_PRESETS.find((p) => p.id === presetId);
    if (!chosen) return;
    setPrompt(
      buildDefaultPrompt(
        buildingName,
        activeRoomName,
        lightingLabel,
        isTower,
        chosen.motion,
        lockGeometry
      )
    );
  };

  const handleToggleGuardrail = (checked: boolean) => {
    setLockGeometry(checked);
    const chosen = SEQUENCE_PRESETS.find((p) => p.id === selectedSequenceId);
    setPrompt(
      buildDefaultPrompt(
        buildingName,
        activeRoomName,
        lightingLabel,
        isTower,
        chosen?.motion,
        checked
      )
    );
  };

  const handleDownloadFrame = () => {
    if (!previewDataUrl) {
      captureFrame();
      return;
    }
    const a = document.createElement('a');
    a.href = previewDataUrl;
    a.download = `${slugifyName(buildingName)}-frame.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt.trim());
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setHfError('Could not copy automatically. Select the prompt text to copy it manually.');
    }
  };

  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadDataUrl) {
      captureFrame();
      setHfError('Captured a fresh frame — click Generate again to submit.');
      return;
    }
    const cleanedPrompt = prompt.trim();
    if (cleanedPrompt.length < 4) {
      setHfError('Enter a short camera direction prompt first.');
      return;
    }

    setHfLoading(true);
    setHfError(null);
    setVideoUrl(null);
    setJobStatus('uploading frame');

    try {
      const res = await fetch('/api/higgsfield/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: uploadDataUrl,
          prompt: cleanedPrompt,
          model,
          duration,
          aspectRatio,
        }),
      });
      const data = (await res.json()) as {
        requestId?: string;
        status?: string;
        error?: string;
      };
      if (!res.ok) {
        setHfError(data?.error || 'Could not start Higgsfield video render.');
        setHfLoading(false);
        setJobStatus(null);
        return;
      }
      if (!data.requestId) {
        setHfError('Higgsfield did not return a render job ID.');
        setHfLoading(false);
        setJobStatus(null);
        return;
      }
      setJobStatus(data.status || 'queued');
      setJobRequestId(data.requestId);
    } catch {
      setHfError('Network error while connecting to the Higgsfield bridge.');
      setHfLoading(false);
      setJobStatus(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Atelier Architectural Studio Engine"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-[660px] flex-col rounded-2xl border border-white/12 p-5 text-[#f3f1ed] shadow-2xl"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.96)' }}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/8 pb-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Studio Engine &amp; Deliverables
            </h2>
            <p className="mt-0.5 text-xs text-[#a8a49c]">
              Modular Blender 4.x Cycles bundle, AI multi-angle quality control, and geometry-locked Higgsfield video.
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

        {/* 3-Tab Switcher */}
        <div className="mt-3.5 flex shrink-0 items-center gap-1 rounded-lg bg-white/5 p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('blender')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'blender'
                ? 'bg-[#d9a460] text-[#14171c]'
                : 'text-[#b8b4ac] hover:text-white'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>Blender Engine</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('qc')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'qc'
                ? 'bg-[#d9a460] text-[#14171c]'
                : 'text-[#b8b4ac] hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              AI Quality Control{activeQcFixes.length > 0 ? ` (${activeQcFixes.length})` : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('higgsfield')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'higgsfield'
                ? 'bg-[#d9a460] text-[#14171c]'
                : 'text-[#b8b4ac] hover:text-white'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            <span>Higgsfield Video</span>
          </button>
        </div>

        {/* Scrollable Tab Body */}
        <div className="mt-4 overflow-y-auto pr-0.5">
          {activeTab === 'blender' && (
            <div className="flex flex-col gap-3.5">
              {/* Honest Sandbox Note + Active Project */}
              <div className="rounded-xl border border-white/10 bg-[#171b22] p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">{buildingName}</p>
                    <p className="mt-0.5 text-[11px] text-[#a8a49c]">
                      Blender Cycles runs locally on your workstation (not inside this browser container). Download the complete <strong className="text-[#f7d9ab]">.ZIP Studio Bundle</strong> and run <code className="font-mono-num text-white">build_project.py</code> in Blender 4.x to generate your editable <code className="font-mono-num text-white">.blend</code>, multi-camera PNG pack, geometry audit, and IFC4/BIM export.
                    </p>
                  </div>
                </div>

                {activeQcFixes.length > 0 && (
                  <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span>
                      <strong>{activeQcFixes.length}</strong> AI Quality Control correction directives will be injected automatically into <code className="font-mono-num">modules/qc_validator.py</code>.
                    </span>
                  </div>
                )}

                {onLoadEmpireTower && !isTower && (
                  <button
                    type="button"
                    onClick={() => {
                      onLoadEmpireTower();
                      onClose();
                    }}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#d9a460]/50 bg-[#d9a460]/12 py-1.5 text-xs font-medium text-[#f7d9ab] transition-colors hover:bg-[#d9a460]/22"
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>Load Atelier Empire 14-Story Tower</span>
                  </button>
                )}
              </div>

              {/* Cycles Render Quality Preset */}
              <div>
                <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-[#9b9a94]">
                  Cycles Render Quality Preset
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {RENDER_PRESET_CARDS.map((p) => {
                    const active = renderPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setRenderPreset(p.id)}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors ${
                          active
                            ? 'border-[#d9a460] bg-[#d9a460]/15 text-white'
                            : 'border-white/10 bg-white/4 text-[#cfc9be] hover:border-white/25'
                        }`}
                      >
                        <span className="text-xs font-semibold">{p.label}</span>
                        <span className="font-mono-num mt-0.5 text-[10px] text-[#a8a49c]">
                          {p.spec}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bundle Options */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/4 px-3 py-2 text-[11px] text-[#d4cfc6] hover:border-white/20">
                  <span>360° turntable rig (120f)</span>
                  <input
                    type="checkbox"
                    checked={animateTurntable}
                    onChange={(e) => setAnimateTurntable(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#d9a460]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/4 px-3 py-2 text-[11px] text-[#d4cfc6] hover:border-white/20">
                  <span>Auto-render camera PNGs</span>
                  <input
                    type="checkbox"
                    checked={renderImages}
                    onChange={(e) => setRenderImages(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#d9a460]"
                  />
                </label>
              </div>

              {/* Primary Bundle Action */}
              <button
                type="button"
                onClick={handleDownloadBlenderBundle}
                disabled={exportingKind !== null}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#d9a460] px-4 py-2.5 text-xs font-semibold text-[#14171c] transition-colors hover:bg-[#ebb875] disabled:opacity-60"
              >
                {exportingKind === 'bundle' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Package className="h-4 w-4" />
                )}
                <span>Download Blender 4.x Studio Bundle (.ZIP · 10+2 Modules + 10-Shot Pack)</span>
              </button>

              {/* Individual Deliverables Grid */}
              <div>
                <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-[#9b9a94]">
                  Direct 3D &amp; Data Deliverables
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={handleExportGLB}
                    disabled={exportingKind !== null}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12 disabled:opacity-60"
                  >
                    {exportingKind === 'glb' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-[#d9a460]" />}
                    <span>Export .GLB</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGLTF}
                    disabled={exportingKind !== null}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12 disabled:opacity-60"
                  >
                    {exportingKind === 'gltf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-[#d9a460]" />}
                    <span>Export .GLTF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportOBJ}
                    disabled={exportingKind !== null}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12 disabled:opacity-60"
                  >
                    {exportingKind === 'obj' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-[#d9a460]" />}
                    <span>Export .OBJ</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPython}
                    disabled={exportingKind !== null}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12 disabled:opacity-60"
                  >
                    {exportingKind === 'py' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileCode2 className="h-3.5 w-3.5 text-[#d9a460]" />}
                    <span>Cycles .PY</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportNativeTower}
                    disabled={exportingKind !== null}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12 disabled:opacity-60"
                  >
                    {exportingKind === 'native' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileCode2 className="h-3.5 w-3.5 text-[#d9a460]" />}
                    <span>H-Tower .PY</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadMaterialSchedule}
                    disabled={exportingKind !== null}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-2.5 py-2 text-xs font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12 disabled:opacity-60"
                  >
                    {exportingKind === 'manifest' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileJson className="h-3.5 w-3.5 text-[#d9a460]" />}
                    <span>Materials .JSON</span>
                  </button>
                </div>
              </div>

              {blenderStatus && (
                <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-200">
                  {blenderStatus}
                </div>
              )}
              {blenderError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200"
                >
                  {blenderError}
                </div>
              )}
            </div>
          )}

          {activeTab === 'qc' && (
            <div className="flex flex-col gap-3.5">
              <div className="rounded-xl border border-white/10 bg-[#171b22] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Independent AI Multi-Angle Quality Control
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#a8a49c]">
                      Captures 2 distinct 3D angles (without losing your view), compares geometry against the blueprint metadata, flags defects, and generates Blender fix directives.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunQualityControl}
                    disabled={qcLoading}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#d9a460] px-3 py-2 text-xs font-semibold text-[#14171c] whitespace-nowrap transition-colors hover:bg-[#ebb875] disabled:opacity-60"
                  >
                    {qcLoading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Inspecting...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>{qcReport ? 'Re-run QC' : 'Run QC Inspect'}</span>
                      </>
                    )}
                  </button>
                </div>

                {qcFrames.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {qcFrames.map((src, idx) => (
                      <div key={idx} className="overflow-hidden rounded-lg border border-white/10 bg-black">
                        <img
                          src={src}
                          alt={`QC inspection angle ${idx + 1}`}
                          className="h-[88px] w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {qcError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200"
                >
                  {qcError}
                </div>
              )}

              {qcReport ? (
                <div className="flex flex-col gap-3">
                  {/* Overall Verdict */}
                  <div className="rounded-xl border border-white/10 bg-[#171b22] p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-2xl font-semibold text-white">
                            {qcReport.overallScore}
                            <span className="text-xs font-normal text-[#9b9a94]">/100</span>
                          </span>
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              qcReport.approvalStatus === 'approved_preview'
                                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                : qcReport.approvalStatus === 'requires_human_review'
                                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-100'
                                  : 'border-red-400/40 bg-red-500/15 text-red-200'
                            }`}
                          >
                            {qcReport.approvalStatus === 'approved_preview'
                              ? 'Approved Preview'
                              : qcReport.approvalStatus === 'requires_human_review'
                                ? 'Human Review'
                                : 'Needs Correction'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#cfc9be]">
                          {qcReport.summary}
                        </p>
                      </div>
                    </div>

                    <p className="mt-2.5 rounded-lg border border-white/8 bg-white/4 px-2.5 py-1.5 text-[11px] text-[#a8a49c]">
                      <strong className="text-[#f7d9ab]">Accuracy disclaimer:</strong>{' '}
                      {qcReport.bimAccuracyNote}
                    </p>

                    {/* 6 Category Bars */}
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[11px] sm:grid-cols-3">
                      {([
                        ['Plan Alignment', qcReport.categoryScores?.planAlignment ?? 0],
                        ['Proportions', qcReport.categoryScores?.proportions ?? 0],
                        ['Geometry', qcReport.categoryScores?.geometryIntegrity ?? 0],
                        ['Materials', qcReport.categoryScores?.materialsTextures ?? 0],
                        ['Nature', qcReport.categoryScores?.natureEnvironment ?? 0],
                        ['Lighting', qcReport.categoryScores?.lightingComposition ?? 0],
                      ] as const).map(([label, score]) => (
                        <div key={label}>
                          <div className="flex justify-between text-[#cfc9be]">
                            <span>{label}</span>
                            <span className="font-mono-num text-white">{score}</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(0, Math.min(100, score))}%`,
                                backgroundColor:
                                  score >= 78 ? '#56c28b' : score >= 55 ? '#d9a460' : '#df6c6c',
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Defects List */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-[#9b9a94]">
                        Detected Issues &amp; Blender Directives ({(qcReport.defects ?? []).length})
                      </p>
                      <button
                        type="button"
                        onClick={handleDownloadQcReport}
                        className="flex items-center gap-1 text-[11px] font-medium text-[#d9a460] hover:text-[#f7d9ab]"
                      >
                        <Download className="h-3 w-3" />
                        <span>Validation Report .JSON</span>
                      </button>
                    </div>

                    {(qcReport.defects ?? []).length === 0 ? (
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>No critical defects flagged in this preview pass.</span>
                      </div>
                    ) : (
                      (qcReport.defects ?? []).map((defect) => (
                        <div
                          key={defect.id}
                          className="rounded-xl border border-white/10 bg-[#171b22] p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                defect.severity === 'critical'
                                  ? 'bg-red-500/20 text-red-200'
                                  : defect.severity === 'warning'
                                    ? 'bg-amber-500/20 text-amber-100'
                                    : 'bg-sky-500/20 text-sky-200'
                              }`}
                            >
                              {defect.severity}
                            </span>
                            <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] capitalize text-[#cfc9be]">
                              {defect.category}
                            </span>
                            {defect.autoFixAction && (
                              <span className="font-mono-num rounded bg-[#d9a460]/18 px-1.5 py-0.5 text-[10px] text-[#f7d9ab]">
                                auto: {defect.autoFixAction}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-[#e6e1d7]">{defect.finding}</p>
                          <p className="mt-1 text-[11px] text-[#a8a49c]">
                            <strong className="text-[#d9a460]">Blender Fix:</strong>{' '}
                            {defect.blenderFixDirective}
                          </p>
                        </div>
                      ))
                    )}

                    {activeQcFixes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('blender')}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#d9a460]/60 bg-[#d9a460]/12 py-2 text-xs font-semibold text-[#f7d9ab] hover:bg-[#d9a460]/22"
                      >
                        <Package className="h-3.5 w-3.5" />
                        <span>Apply {activeQcFixes.length} Fixes in Blender Studio Bundle</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                !qcLoading && (
                  <div className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center text-xs text-[#9b9a94]">
                    Click <strong className="text-white">Run QC Inspect</strong> to evaluate the current 3D model across multiple angles against the source blueprint.
                  </div>
                )
              )}
            </div>
          )}

          {activeTab === 'higgsfield' && (
            <form onSubmit={handleGenerateVideo} className="flex flex-col gap-3">
              {/* Connection status notice */}
              <div
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[11px] ${
                  hfConfigured
                    ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-400/30 bg-amber-500/10 text-amber-100'
                }`}
              >
                <span>
                  {hfConfigured === null
                    ? 'Checking Higgsfield API connection...'
                    : hfConfigured
                      ? 'Higgsfield API connected server-side and ready to render.'
                      : 'Add HIGGSFIELD_API_KEY in Settings → Secrets for direct rendering, or download the PNG frame & copy the prompt below.'}
                </span>
                <a
                  href="https://higgsfield.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex shrink-0 items-center gap-1 font-medium text-[#f7d9ab] hover:underline"
                >
                  <span>Open</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {/* Architectural Continuity Sequence Presets */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-[#9b9a94]">
                    Sequence Preset
                  </span>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#d4cfc6]">
                    <input
                      type="checkbox"
                      checked={lockGeometry}
                      onChange={(e) => handleToggleGuardrail(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#d9a460]"
                    />
                    <span>Lock approved geometry</span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SEQUENCE_PRESETS.map((seq) => (
                    <button
                      key={seq.id}
                      type="button"
                      onClick={() => handleSelectSequence(seq.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        selectedSequenceId === seq.id
                          ? 'border-[#d9a460] bg-[#d9a460] text-[#14171c]'
                          : 'border-white/12 bg-white/4 text-[#cfc9be] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {seq.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Frame Preview + Controls */}
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative h-[132px] w-full shrink-0 overflow-hidden rounded-xl border border-white/12 bg-[#14171c] sm:w-[224px]">
                  {previewDataUrl ? (
                    <img
                      src={previewDataUrl}
                      alt="Current 3D viewport frame for Higgsfield AI video"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-[#8d8a82]">
                      No frame captured
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label
                        htmlFor="hf-model"
                        className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-[#9b9a94]"
                      >
                        Model
                      </label>
                      <select
                        id="hf-model"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        className="w-full rounded-lg border border-white/12 bg-[#1a1f26] px-2 py-1.5 text-xs text-white focus:border-[#d9a460] focus:outline-none"
                      >
                        {hfModels.map((m) => (
                          <option key={m} value={m}>
                            {MODEL_LABELS[m] || m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="hf-aspect"
                        className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-[#9b9a94]"
                      >
                        Aspect Ratio
                      </label>
                      <select
                        id="hf-aspect"
                        value={aspectRatio}
                        onChange={(e) =>
                          setAspectRatio(e.target.value as 'adaptive' | '16:9' | '9:16' | '1:1')
                        }
                        className="w-full rounded-lg border border-white/12 bg-[#1a1f26] px-2 py-1.5 text-xs text-white focus:border-[#d9a460] focus:outline-none"
                      >
                        <option value="16:9">16:9 Landscape</option>
                        <option value="9:16">9:16 Reel / Vertical</option>
                        <option value="1:1">1:1 Square</option>
                        <option value="adaptive">Adaptive</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 rounded-lg bg-white/6 p-0.5 text-[11px]">
                      {([5, 10] as const).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setDuration(sec)}
                          className={`rounded-md px-2.5 py-1 font-mono-num font-medium transition-colors ${
                            duration === sec
                              ? 'bg-[#d9a460] text-[#14171c]'
                              : 'text-[#b8b4ac] hover:text-white'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={captureFrame}
                        className="flex h-8 items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2 text-[11px] font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Refresh</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadFrame}
                        className="flex h-8 items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2 text-[11px] font-medium text-[#e6e1d7] whitespace-nowrap hover:bg-white/12"
                      >
                        <Download className="h-3 w-3" />
                        <span>PNG</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Camera Motion Prompt */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="hf-prompt" className="text-xs font-medium text-[#d4cfc6]">
                    Cinematic camera prompt
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="flex items-center gap-1 text-[11px] font-medium text-[#d9a460] hover:text-[#f7d9ab]"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy Prompt</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  id="hf-prompt"
                  rows={3}
                  maxLength={500}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full resize-none rounded-xl border border-white/12 bg-[#1a1f26] p-2.5 text-xs text-white placeholder-[#78756e] focus:border-[#d9a460] focus:outline-none"
                />
              </div>

              {videoUrl && (
                <div className="overflow-hidden rounded-xl border border-[#d9a460]/45 bg-black">
                  <video
                    src={videoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="max-h-[220px] w-full object-contain"
                  />
                  <div className="flex items-center justify-between bg-[#161a20] px-3 py-1.5 text-[11px]">
                    <span className="text-emerald-300">Render complete</span>
                    <a
                      href={videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 font-medium text-[#f7d9ab] hover:underline"
                    >
                      <Download className="h-3 w-3" />
                      <span>Open / Download Video</span>
                    </a>
                  </div>
                </div>
              )}

              {hfError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200"
                >
                  {hfError}
                </div>
              )}

              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#9b9a94]">
                  {jobStatus ? `Status: ${jobStatus}` : 'Sends current 3D frame securely via server bridge'}
                </span>

                <button
                  type="submit"
                  disabled={hfLoading}
                  className="flex items-center gap-1.5 rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] whitespace-nowrap transition-colors hover:bg-[#ebb875] disabled:opacity-60"
                >
                  {hfLoading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Rendering...</span>
                    </>
                  ) : (
                    <>
                      <Video className="h-3.5 w-3.5" />
                      <span>Generate Video</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
