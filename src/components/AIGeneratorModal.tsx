import { useRef, useState } from 'react';
import {
  Columns2,
  Download,
  FileCode2,
  FileUp,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  INTERIOR_THEMES,
  PROMPT_INSPIRATIONS,
  type ArchitecturalBlueprint,
  type BuildingKind,
  type InteriorThemeId,
} from '../data/blueprintTypes';
import { buildSampleDxfContent } from '../data/sampleDxf';

export type GeneratorModalTab = 'generate' | 'import';

interface AIGeneratorModalProps {
  initialTab?: GeneratorModalTab;
  currentBlueprint: ArchitecturalBlueprint | null;
  savedBlueprints: ArchitecturalBlueprint[];
  onClose: () => void;
  onGenerated: (bp: ArchitecturalBlueprint) => void;
  onSelectSaved: (bp: ArchitecturalBlueprint | null) => void;
  onOpenDualFloor?: () => void;
}

const ACCEPTED_TYPES = '.dxf,.svg,.json,.png,.jpg,.jpeg,.webp,.pdf';
const MAX_CLIENT_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function AIGeneratorModal({
  initialTab = 'generate',
  currentBlueprint,
  savedBlueprints,
  onClose,
  onGenerated,
  onSelectSaved,
  onOpenDualFloor,
}: AIGeneratorModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<GeneratorModalTab>(initialTab);
  const [prompt, setPrompt] = useState('');
  const [cadNotes, setCadNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [stories, setStories] = useState<'auto' | 1 | 2>('auto');
  const [poolPref, setPoolPref] = useState<'auto' | 'yes' | 'no'>('auto');
  const [buildingKind, setBuildingKind] = useState<'auto' | BuildingKind>('auto');
  const [interiorTheme, setInteriorTheme] = useState<InteriorThemeId>('ivory-walnut');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickFile = (file: File | null) => {
    setError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const allowed = new Set(['dxf', 'svg', 'json', 'png', 'jpg', 'jpeg', 'webp', 'pdf']);
    if (!allowed.has(ext)) {
      setError('Supported formats: DXF, SVG, JSON, PNG, JPG, WebP, or PDF.');
      return;
    }
    if (file.size > MAX_CLIENT_BYTES) {
      setError('File exceeds the 5 MB limit. Please upload a smaller CAD diagram.');
      return;
    }
    setSelectedFile(file);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (cleaned.length < 4) {
      setError('Describe the home style, rooms, roof, or outdoor space first.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: cleaned,
          stories: buildingKind === 'tower' || stories === 'auto' ? undefined : stories,
          hasPool: poolPref === 'auto' ? undefined : poolPref === 'yes',
          buildingKind: buildingKind === 'auto' ? undefined : buildingKind,
          interiorTheme,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate a building plan.');
      }
      if (!data?.blueprint) {
        throw new Error('The generator did not return a valid building design.');
      }
      onGenerated(data.blueprint as ArchitecturalBlueprint);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong while generating the home.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleImportCad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Choose a DXF, SVG, JSON, image, or PDF CAD drawing first.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const contentBase64 = await readFileAsBase64(selectedFile);
      const res = await fetch('/api/import-cad', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: selectedFile.name,
          contentBase64,
          notes: cadNotes.trim() || undefined,
          stories: stories === 'auto' ? undefined : stories,
          hasPool: poolPref === 'auto' ? undefined : poolPref === 'yes',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not import that CAD file.');
      }
      if (!data?.blueprint) {
        throw new Error('The importer did not return a valid 3D building plan.');
      }
      onGenerated(data.blueprint as ArchitecturalBlueprint);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong while importing the CAD file.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadSampleDxf = () => {
    const content = buildSampleDxfContent();
    const blob = new Blob([content], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'courtyard-sample-plan.dxf';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentJson = () => {
    if (!currentBlueprint) return;
    const blob = new Blob([JSON.stringify(currentBlueprint, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = currentBlueprint.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
    a.download = `${slug || 'atelier-plan'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedExt = selectedFile?.name.split('.').pop()?.toUpperCase() ?? '';
  const isImageOrPdf = ['PNG', 'JPG', 'JPEG', 'WEBP', 'PDF'].includes(selectedExt);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI Builder and CAD Importer"
    >
      <div
        className="w-full max-w-[580px] rounded-2xl border border-white/12 p-5 text-[#f3f1ed] shadow-2xl"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.98)' }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/8 pb-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {activeTab === 'generate' ? 'Generate 3D Building Plan' : 'Import CAD Diagram'}
            </h2>
            <p className="mt-0.5 text-xs text-[#a8a49c]">
              {activeTab === 'generate'
                ? 'Describe your home and AI builds the full 3D exterior, roof, furnished rooms, floor plan, and lighting.'
                : 'Upload DXF, SVG, JSON, PDF, or blueprint images to reconstruct a furnished 3D walkthrough.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9b9a94] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="mt-3.5 flex items-center gap-1 rounded-lg bg-white/5 p-0.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('generate');
              setError(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'generate'
                ? 'bg-[#d9a460] text-[#14171c]'
                : 'text-[#b8b4ac] hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI Prompt</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('import');
              setError(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'import'
                ? 'bg-[#d9a460] text-[#14171c]'
                : 'text-[#b8b4ac] hover:text-white'
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            <span>Import CAD</span>
          </button>
        </div>

        {activeTab === 'generate' ? (
          <form onSubmit={handleGenerate} className="mt-4 flex flex-col gap-3.5">
            {/* Prompt Input */}
            <div>
              <label
                htmlFor="ai-home-prompt"
                className="mb-1.5 block text-xs font-medium text-[#d4cfc6]"
              >
                Describe your dream home
              </label>
              <textarea
                id="ai-home-prompt"
                rows={3}
                maxLength={600}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Two-story coastal villa with cedar walls, shed roof, travertine floors, 3 bedrooms, kitchen island, soaking tub, and swimming pool at dusk."
                className="w-full resize-none rounded-xl border border-white/12 bg-[#1a1f26] p-3 text-sm text-white placeholder-[#78756e] focus:border-[#d9a460] focus:outline-none"
              />
            </div>

            {/* Quick inspiration prompts */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] text-[#8d8a82]">Try:</span>
              {PROMPT_INSPIRATIONS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setPrompt(item.prompt)}
                  className="whitespace-nowrap rounded-md border border-white/10 bg-white/4 px-2.5 py-1 text-[11px] text-[#cfc9be] transition-colors hover:border-[#d9a460]/60 hover:text-white"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Optional compact preferences */}
            <div className="flex flex-col gap-2.5 border-t border-white/8 pt-3 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#9b9a94]">Type</span>
                  <div className="flex rounded-lg bg-white/6 p-0.5">
                    {(['auto', 'villa', 'tower'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setBuildingKind(opt)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                          buildingKind === opt
                            ? 'bg-[#d9a460] text-[#14171c]'
                            : 'text-[#b8b4ac] hover:text-white'
                        }`}
                      >
                        {opt === 'auto' ? 'Auto' : opt === 'villa' ? 'Villa' : 'Tower'}
                      </button>
                    ))}
                  </div>
                </div>

                {buildingKind !== 'tower' && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#9b9a94]">Stories</span>
                    <div className="flex rounded-lg bg-white/6 p-0.5">
                      {(['auto', 1, 2] as const).map((opt) => (
                        <button
                          key={String(opt)}
                          type="button"
                          onClick={() => setStories(opt)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            stories === opt
                              ? 'bg-[#d9a460] text-[#14171c]'
                              : 'text-[#b8b4ac] hover:text-white'
                          }`}
                        >
                          {opt === 'auto' ? 'Auto' : opt === 1 ? '1 Floor' : '2 Floors'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <span className="text-[#9b9a94]">Pool</span>
                  <div className="flex rounded-lg bg-white/6 p-0.5">
                    {(['auto', 'yes', 'no'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setPoolPref(opt)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          poolPref === opt
                            ? 'bg-[#d9a460] text-[#14171c]'
                            : 'text-[#b8b4ac] hover:text-white'
                        }`}
                      >
                        {opt === 'auto' ? 'Auto' : opt === 'yes' ? 'Yes' : 'No'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 text-[#9b9a94]">Interior</span>
                <div className="flex rounded-lg bg-white/6 p-0.5">
                  {INTERIOR_THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setInteriorTheme(theme.id)}
                      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        interiorTheme === theme.id
                          ? 'bg-[#d9a460] text-[#14171c]'
                          : 'text-[#b8b4ac] hover:text-white'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black/30"
                        style={{ backgroundColor: theme.swatch }}
                      />
                      <span>{theme.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {currentBlueprint ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSaved(null);
                        onClose();
                      }}
                      className="flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-2 text-xs font-medium text-[#cfc9be] hover:bg-white/8 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Restore Flagship</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCurrentJson}
                      className="flex items-center gap-1.5 rounded-lg border border-white/12 px-2.5 py-2 text-xs font-medium text-[#cfc9be] hover:bg-white/8 hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export</span>
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] text-[#7e7b74]">
                    Generates editable 3D model &amp; floor plan
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] transition-colors hover:bg-[#ebb875] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Designing Home...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Build 3D Home</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleImportCad} className="mt-4 flex flex-col gap-3.5">
            {onOpenDualFloor && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#d9a460]/40 bg-[#d9a460]/10 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#d9a460]/20 text-[#d9a460]">
                    <Columns2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#f7e2c1]">
                      Dual-Floor Reconstruction (Test 001)
                    </p>
                    <p className="truncate text-[11px] text-[#c7baa2]">
                      Split Left=Ground / Right=First, review detections &amp; calibrate scale before 3D.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDualFloor();
                  }}
                  className="shrink-0 rounded-lg bg-[#d9a460] px-2.5 py-1.5 text-[11px] font-semibold text-[#14171c] hover:bg-[#ebb875]"
                >
                  Open
                </button>
              </div>
            )}

            {/* Drag & Drop CAD File Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0] ?? null;
                pickFile(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
                dragActive
                  ? 'border-[#d9a460] bg-[#d9a460]/10'
                  : selectedFile
                    ? 'border-[#d9a460]/60 bg-[#1c2128]'
                    : 'border-white/18 bg-[#181c23] hover:border-white/35'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_TYPES}
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
              {selectedFile ? (
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#d9a460]/15 text-[#d9a460]">
                    <FileCode2 className="h-5 w-5" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-medium text-white">{selectedFile.name}</p>
                    <p className="font-mono-num text-[11px] text-[#a8a49c]">
                      {selectedExt} · {formatBytes(selectedFile.size)} · Click to replace
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-white/6 text-[#d9a460]">
                    <Upload className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-medium text-white">
                    Drop a CAD drawing or click to browse
                  </p>
                  <p className="mt-1 text-[11px] text-[#9b9a94]">
                    AutoCAD ASCII .DXF · Architectural .SVG · .JSON · .PDF · .PNG / .JPG / .WebP (max 5 MB)
                  </p>
                </>
              )}
            </div>

            {/* Optional template download & quick hint */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9b9a94]">
              <span>
                {isImageOrPdf
                  ? 'AI vision reads rooms & proportions directly from blueprint images.'
                  : 'DXF & SVG files extrude exact 3D walls directly from your CAD linework.'}
              </span>
              <button
                type="button"
                onClick={handleDownloadSampleDxf}
                className="flex shrink-0 items-center gap-1 rounded-md border border-white/12 px-2 py-1 text-[11px] font-medium text-[#d9a460] hover:border-[#d9a460]/60 hover:bg-[#d9a460]/10"
              >
                <Download className="h-3 w-3" />
                <span>Sample .DXF</span>
              </button>
            </div>

            {/* Optional notes for image/PDF blueprints */}
            {isImageOrPdf && (
              <div>
                <label
                  htmlFor="cad-notes"
                  className="mb-1 block text-xs font-medium text-[#d4cfc6]"
                >
                  Optional style or material notes
                </label>
                <input
                  id="cad-notes"
                  type="text"
                  maxLength={300}
                  value={cadNotes}
                  onChange={(e) => setCadNotes(e.target.value)}
                  placeholder="e.g. Gable roof, warm oak flooring, cedar siding at golden hour"
                  className="w-full rounded-lg border border-white/12 bg-[#1a1f26] px-3 py-2 text-xs text-white placeholder-[#78756e] focus:border-[#d9a460] focus:outline-none"
                />
              </div>
            )}

            {/* Compact floor & pool overrides */}
            <div className="flex flex-wrap items-center gap-4 border-t border-white/8 pt-3 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[#9b9a94]">Stories</span>
                <div className="flex rounded-lg bg-white/6 p-0.5">
                  {(['auto', 1, 2] as const).map((opt) => (
                    <button
                      key={String(opt)}
                      type="button"
                      onClick={() => setStories(opt)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        stories === opt
                          ? 'bg-[#d9a460] text-[#14171c]'
                          : 'text-[#b8b4ac] hover:text-white'
                      }`}
                    >
                      {opt === 'auto' ? 'Auto' : opt === 1 ? '1 Floor' : '2 Floors'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[#9b9a94]">Pool</span>
                <div className="flex rounded-lg bg-white/6 p-0.5">
                  {(['auto', 'yes', 'no'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPoolPref(opt)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        poolPref === opt
                          ? 'bg-[#d9a460] text-[#14171c]'
                          : 'text-[#b8b4ac] hover:text-white'
                      }`}
                    >
                      {opt === 'auto' ? 'Auto' : opt === 'yes' ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            <div className="mt-1 flex items-center justify-between gap-2">
              {currentBlueprint ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectSaved(null);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-2 text-xs font-medium text-[#cfc9be] hover:bg-white/8 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restore Flagship</span>
                </button>
              ) : (
                <span className="text-[11px] text-[#7e7b74]">
                  Extrudes 3D walls, rooms &amp; interactive floor plan
                </span>
              )}

              <button
                type="submit"
                disabled={loading || !selectedFile}
                className="flex items-center gap-2 rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] transition-colors hover:bg-[#ebb875] disabled:opacity-55"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Parsing CAD...</span>
                  </>
                ) : (
                  <>
                    <FileUp className="h-3.5 w-3.5" />
                    <span>Build from CAD</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Session Generated / Imported Designs Gallery */}
        {savedBlueprints.length > 0 && (
          <div className="mt-4 border-t border-white/8 pt-3.5">
            <p className="mb-2 text-[11px] font-medium text-[#9b9a94]">
              Recent Homes &amp; CAD Imports
            </p>
            <div className="flex flex-wrap gap-1.5">
              {savedBlueprints.map((bp) => {
                const active = currentBlueprint?.id === bp.id;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      onSelectSaved(bp);
                      onClose();
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                      active
                        ? 'border-[#d9a460] bg-[#d9a460]/18 text-[#f7d9ab]'
                        : 'border-white/10 bg-white/4 text-[#cfc9be] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <div className="font-medium">{bp.name}</div>
                    <div className="text-[10px] text-[#9b9a94]">
                      {bp.cadStats ? `${bp.cadStats.format} · ` : ''}
                      {bp.stories} {bp.stories === 1 ? 'Floor' : 'Floors'}
                      {bp.cadStats?.wallCount ? ` · ${bp.cadStats.wallCount} walls` : ` · ${bp.roofType} roof`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
