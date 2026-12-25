import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  ExternalLink,
  FileUp,
  Map,
  MapPin,
  Palette,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEFAULT_VIEWER_STATE,
  LIGHTING_PRESETS,
  ROOMS,
  TOUR_STOPS,
  type LightingPresetId,
  type RoomDefinition,
  type SiteGroundMode,
  type ViewerState,
} from './data/buildingData';
import {
  INTERIOR_THEMES,
  type ArchitecturalBlueprint,
  type InteriorThemeId,
} from './data/blueprintTypes';
import {
  ArchitecturalViewer,
  type CameraTrackerPose,
  type ProjectedLabel,
} from './scene/viewer';
import { ControlDock } from './components/ControlDock';
import { FloorplanMiniMap } from './components/FloorplanMiniMap';
import {
  AIGeneratorModal,
  type GeneratorModalTab,
} from './components/AIGeneratorModal';
import { SiteMapModal } from './components/SiteMapModal';
import { StudioModal } from './components/StudioModal';

const SAVED_STORAGE_KEY = 'atelier-plan-saved-v1';

const FLAGSHIP_META = {
  name: 'Courtyard Pavilion',
  totalAreaSqm: 312,
  level1Area: 123,
  level2Area: 108,
  stories: 2 as 1 | 2,
};

function loadSavedBlueprints(): ArchitecturalBlueprint[] {
  try {
    const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ArchitecturalBlueprint =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          (item.stories === 1 || item.stories === 2) &&
          Array.isArray(item.rooms)
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<ArchitecturalViewer | null>(null);

  const [state, setState] = useState<ViewerState>(DEFAULT_VIEWER_STATE);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showFloorplan, setShowFloorplan] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);
  const [showSiteMap, setShowSiteMap] = useState(false);
  const [showStudio, setShowStudio] = useState(false);
  const [showSiteBrief, setShowSiteBrief] = useState(false);
  const [siteGroundStatus, setSiteGroundStatus] = useState<{
    loading: boolean;
    attribution: string;
    error: string | null;
  }>({ loading: false, attribution: '', error: null });
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [generatorTab, setGeneratorTab] = useState<GeneratorModalTab>('generate');
  const [currentBlueprint, setCurrentBlueprint] =
    useState<ArchitecturalBlueprint | null>(null);
  const [savedBlueprints, setSavedBlueprints] = useState<ArchitecturalBlueprint[]>(
    () => loadSavedBlueprints()
  );
  const [activeRooms, setActiveRooms] = useState<RoomDefinition[]>(ROOMS);
  const [homeMeta, setHomeMeta] = useState(FLAGSHIP_META);
  const [towerMeta, setTowerMeta] = useState({
    isTower: false,
    towerFloors: 1,
    activeTowerFloor: 1,
  });
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const [orbitAngleDeg, setOrbitAngleDeg] = useState(42);
  const [cameraPose, setCameraPose] = useState<CameraTrackerPose>({
    x: 16.5,
    z: 18.8,
    yaw: -0.7,
    level: 1,
  });
  const [contextLost, setContextLost] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);

  const activeRoom = activeRooms.find((r) => r.id === state.activeRoomId) ?? null;

  const selectRoom = useCallback(
    (roomId: string | null) => {
      if (!roomId) {
        setState((prev) => ({ ...prev, activeRoomId: null }));
        return;
      }
      const room = activeRooms.find((r) => r.id === roomId);
      if (!room) return;
      setState((prev) => ({
        ...prev,
        activeRoomId: room.id,
        tourPlaying: false,
        viewMode: prev.walkMode ? prev.viewMode : room.preferredView,
      }));
      // Defer flyToRoom slightly so visibility updates apply cleanly
      window.setTimeout(() => {
        viewerRef.current?.flyToRoom(room.id);
      }, 16);
    },
    [activeRooms]
  );

  // Mount Three.js viewer once inside isolated container
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const viewer = new ArchitecturalViewer(el, DEFAULT_VIEWER_STATE, {
      onSelectRoom: (id) => {
        if (id) {
          setState((prev) => ({ ...prev, activeRoomId: id, tourPlaying: false }));
        }
      },
      onLabelsUpdate: (next) => setLabels(next),
      onCameraPose: (pose) => setCameraPose(pose),
      onOrbitAngle: (deg) => setOrbitAngleDeg(deg),
      onContextLost: () => setContextLost(true),
      onContextRestored: () => setContextLost(false),
      onSiteGroundStatus: (status) => setSiteGroundStatus(status),
    });
    viewerRef.current = viewer;

    return () => {
      viewer.dispose();
      viewerRef.current = null;
    };
  }, []);

  // Sync React state changes into the Three.js controller without tearing down the canvas
  useEffect(() => {
    viewerRef.current?.updateState(state);
  }, [state]);

  // Guided auto-tour progression
  useEffect(() => {
    if (!state.tourPlaying) return;
    const stops = currentBlueprint
      ? activeRooms.map((room) => ({
          roomId: room.id,
          viewMode: room.preferredView,
          durationMs: room.level === 0 ? 4800 : 4200,
        }))
      : TOUR_STOPS;
    if (stops.length === 0) return;
    const stop = stops[tourIndex % stops.length];
    setState((prev) => ({
      ...prev,
      viewMode: stop.viewMode,
      activeRoomId: stop.roomId,
      walkMode: false,
    }));
    viewerRef.current?.flyToRoom(stop.roomId);

    const timer = window.setTimeout(() => {
      setTourIndex((i) => (i + 1) % stops.length);
    }, stop.durationMs);

    return () => window.clearTimeout(timer);
  }, [state.tourPlaying, tourIndex, currentBlueprint, activeRooms]);

  // Listen for Google Maps Platform quota / auth events
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Keyboard shortcut H to toggle Cinema / Zen mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const patchState = useCallback((patch: Partial<ViewerState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectPreset = useCallback((presetId: LightingPresetId) => {
    const p = LIGHTING_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setState((prev) => ({
      ...prev,
      lightingPreset: p.id,
      sunAzimuth: p.azimuth,
      sunElevation: p.elevation,
      timeHours: p.timeHours,
      interiorLights: p.interiorLights,
      interiorDimmer: p.interiorDimmer,
      exposure: p.exposure,
    }));
  }, []);

  const handleOrbitAngle = useCallback((deg: number) => {
    setOrbitAngleDeg(deg);
    setState((prev) => ({ ...prev, autoRotate: false }));
    viewerRef.current?.setOrbitAzimuth(deg);
  }, []);

  const applyBlueprint = useCallback(
    (bp: ArchitecturalBlueprint | null, saveNew = false) => {
      const nextGroundMode: SiteGroundMode = bp?.siteContext ? 'satellite' : 'studio';
      const result = viewerRef.current?.loadBlueprint(bp, nextGroundMode);
      if (result) {
        setActiveRooms(result.rooms);
        setTowerMeta({
          isTower: result.isTower,
          towerFloors: result.towerFloors,
          activeTowerFloor: result.activeTowerFloor,
        });
        setHomeMeta(
          bp
            ? {
                name: bp.name,
                totalAreaSqm: result.totalAreaSqm,
                level1Area: result.level1Area,
                level2Area: result.level2Area,
                stories: result.stories,
              }
            : FLAGSHIP_META
        );
      } else if (!bp) {
        setActiveRooms(ROOMS);
        setHomeMeta(FLAGSHIP_META);
        setTowerMeta({ isTower: false, towerFloors: 1, activeTowerFloor: 1 });
      }

      setCurrentBlueprint(bp);
      setShowSiteBrief(Boolean(bp?.siteContext));
      setTourIndex(0);

      if (bp && saveNew) {
        setSavedBlueprints((prev) => {
          // Do not persist external Google Maps place citations in browser storage
          const storableBp: ArchitecturalBlueprint = bp.siteContext
            ? { ...bp, siteContext: { ...bp.siteContext, places: [] } }
            : bp;
          const next = [storableBp, ...prev.filter((item) => item.id !== bp.id)].slice(0, 6);
          try {
            window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage quota errors
          }
          return next;
        });
      }

      const targetPreset = bp
        ? LIGHTING_PRESETS.find((x) => x.id === bp.palette.lightingPreset)
        : undefined;

      setState((prev) => ({
        ...prev,
        activeRoomId: null,
        tourPlaying: false,
        walkMode: false,
        autoRotate: false,
        viewMode: 'exterior',
        siteGroundMode: nextGroundMode,
        interiorTheme: bp?.interiorTheme ?? prev.interiorTheme,
        selectedTowerFloor: result?.isTower ? result.activeTowerFloor : null,
        exploded: 0,
        ...(targetPreset
          ? {
              lightingPreset: targetPreset.id,
              sunAzimuth: targetPreset.azimuth,
              sunElevation: targetPreset.elevation,
              timeHours: targetPreset.timeHours,
              interiorLights: targetPreset.interiorLights,
              interiorDimmer: targetPreset.interiorDimmer,
              exposure: targetPreset.exposure,
            }
          : {}),
      }));
    },
    []
  );

  const handleSelectInteriorTheme = useCallback((theme: InteriorThemeId) => {
    const updatedRooms = viewerRef.current?.setInteriorTheme(theme);
    if (updatedRooms) setActiveRooms(updatedRooms);
    setState((prev) => ({ ...prev, interiorTheme: theme }));
  }, []);

  const handleSelectTowerFloor = useCallback((floorNum: number) => {
    const updatedRooms = viewerRef.current?.flyToTowerFloor(floorNum, true);
    if (updatedRooms) setActiveRooms(updatedRooms);
    setTowerMeta((prev) => ({ ...prev, activeTowerFloor: floorNum }));
    setState((prev) => ({
      ...prev,
      viewMode: 'cutaway',
      selectedTowerFloor: floorNum,
      activeRoomId: 'floorplate-cutaway',
      tourPlaying: false,
      walkMode: false,
    }));
  }, []);

  const handleSelectTowerFlat = useCallback(
    (flatId: 'flat-a' | 'flat-b' | 'flat-c' | 'flat-d') => {
      setState((prev) => ({
        ...prev,
        viewMode: 'cutaway',
        activeRoomId: flatId,
        tourPlaying: false,
        walkMode: false,
      }));
      window.setTimeout(() => {
        viewerRef.current?.flyToTowerFlat(flatId);
      }, 16);
    },
    []
  );

  const handleToggleTour = useCallback(() => {
    setState((prev) => {
      const nextPlaying = !prev.tourPlaying;
      if (nextPlaying) {
        setTourIndex(0);
      }
      return {
        ...prev,
        tourPlaying: nextPlaying,
        autoRotate: false,
        walkMode: false,
      };
    });
  }, []);

  const handleStepRoom = useCallback(
    (dir: -1 | 1) => {
      if (activeRooms.length === 0) return;
      const idx = state.activeRoomId
        ? activeRooms.findIndex((r) => r.id === state.activeRoomId)
        : 0;
      const safeIdx = idx === -1 ? 0 : idx;
      const nextIdx = (safeIdx + dir + activeRooms.length) % activeRooms.length;
      selectRoom(activeRooms[nextIdx].id);
    },
    [state.activeRoomId, activeRooms, selectRoom]
  );

  const handleSnapshot = useCallback(() => {
    const url = viewerRef.current?.captureSnapshot();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = 'atelier-plan-view.png';
    a.click();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#14171c] select-none">
      {/* Compact Google Maps Platform Quota Notice (only when quota event fires) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs text-center fixed top-0 left-0 right-0 z-50 shadow-sm flex items-center justify-center gap-3">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setMapsQuotaExceeded(false)}
            aria-label="Dismiss notice"
            className="rounded p-0.5 text-amber-900 hover:bg-amber-200/70"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        aria-label="Interactive 3D architectural building model viewport"
      />

      {/* WebGL context-loss fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14171c]/95 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-white/12 bg-[#1c2026] p-6">
            <h2 className="font-display text-lg font-semibold text-white">
              Display Context Interrupted
            </h2>
            <p className="mt-2 text-sm text-[#a8a49c]">
              The 3D view paused briefly. Wait a moment or reload to restore the building model.
            </p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Architectural Title & Unboxed Specs */}
      <header className="pointer-events-none fixed top-4 left-5 z-10 flex flex-col gap-0.5">
        <h1 className="font-display text-lg font-semibold tracking-tight text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">
          Atelier Plan
        </h1>
        <p className="text-xs text-[#e2ded7]/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)]">
          {homeMeta.name}
          <span aria-hidden="true" className="mx-1.5 text-[#d9a460]">·</span>
          <span className="font-mono-num">{homeMeta.totalAreaSqm} m²</span>
          <span aria-hidden="true" className="mx-1.5 text-[#d9a460]">·</span>
          {towerMeta.isTower
            ? `${towerMeta.towerFloors} Floors`
            : `${homeMeta.stories} ${homeMeta.stories === 1 ? 'Level' : 'Levels'}`}
          {currentBlueprint?.siteContext && (
            <>
              <span aria-hidden="true" className="mx-1.5 text-[#d9a460]">·</span>
              <span className="font-mono-num">
                {currentBlueprint.siteContext.lat.toFixed(4)}°, {currentBlueprint.siteContext.lng.toFixed(4)}°
              </span>
            </>
          )}
        </p>
        {/* Live "Try different interior" theme switcher */}
        {!dockCollapsed && (
          <div className="pointer-events-auto mt-1.5 flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-[#111419]/88 px-2 py-0.5 text-[10px]">
              <Palette className="h-3 w-3 text-[#d9a460]" />
              <span className="mr-0.5 text-[#a8a49c]">Interior</span>
              {INTERIOR_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => handleSelectInteriorTheme(theme.id)}
                  className={`flex items-center gap-1 rounded px-1.5 py-0.5 font-medium whitespace-nowrap transition-colors ${
                    state.interiorTheme === theme.id
                      ? 'bg-[#d9a460] text-[#14171c]'
                      : 'text-[#d4cfc6] hover:text-white'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full border border-black/30"
                    style={{ backgroundColor: theme.swatch }}
                  />
                  <span>{theme.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {currentBlueprint?.siteContext && !showSiteBrief && (
          <div className="pointer-events-auto mt-1 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowSiteBrief(true)}
              className="flex w-fit items-center gap-1 rounded-md border border-white/15 bg-[#111419]/88 px-2 py-0.5 text-[11px] font-medium text-[#f7d9ab] hover:border-[#d9a460]"
            >
              <MapPin className="h-3 w-3 text-[#d9a460]" />
              <span>Site Brief</span>
            </button>
            <div className="flex rounded-md border border-white/15 bg-[#111419]/88 p-0.5 text-[10px]">
              {(['satellite', 'streets', 'studio'] as const).map((gm) => (
                <button
                  key={gm}
                  type="button"
                  onClick={() => patchState({ siteGroundMode: gm })}
                  className={`rounded px-1.5 py-0.5 font-medium capitalize transition-colors ${
                    state.siteGroundMode === gm
                      ? 'bg-[#d9a460] text-[#14171c]'
                      : 'text-[#c6c2ba] hover:text-white'
                  }`}
                >
                  {gm}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Interactive "Choose your floor" & "Choose your flat" Selector for High-Rise Residential Towers */}
      {towerMeta.isTower && !dockCollapsed && (
        <aside
          aria-label="Choose your floor and flat"
          className="fixed top-[68px] right-4 z-20 flex w-[134px] flex-col gap-2 rounded-xl border border-white/12 p-2.5 text-[#f3f1ed] shadow-2xl"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.92)' }}
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1 px-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#d9a460]">
              <Building2 className="h-3 w-3" />
              <span>Floors</span>
            </div>
            <div className="grid max-h-[168px] grid-cols-2 gap-1 overflow-y-auto pr-0.5">
              {Array.from({ length: towerMeta.towerFloors }, (_, i) => towerMeta.towerFloors - i).map(
                (fNum) => {
                  const active = towerMeta.activeTowerFloor === fNum;
                  return (
                    <button
                      key={fNum}
                      type="button"
                      onClick={() => handleSelectTowerFloor(fNum)}
                      className={`rounded-md px-1.5 py-1 text-[11px] font-mono-num font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#d9a460] text-[#14171c]'
                          : 'bg-white/5 text-[#d4cfc6] hover:bg-white/12 hover:text-white'
                      }`}
                    >
                      F{fNum}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
            <div className="px-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#d9a460]">
              Choose your flat
            </div>
            <div className="grid grid-cols-2 gap-1">
              {([
                { id: 'flat-a', label: 'Flat A', tag: '3BHK' },
                { id: 'flat-b', label: 'Flat B', tag: '2BHK' },
                { id: 'flat-c', label: 'Flat C', tag: '2BHK' },
                { id: 'flat-d', label: 'Flat D', tag: '3BHK' },
              ] as const).map((flat) => {
                const active = state.activeRoomId === flat.id;
                return (
                  <button
                    key={flat.id}
                    type="button"
                    onClick={() => handleSelectTowerFlat(flat.id)}
                    className={`flex flex-col items-center rounded-md px-1 py-1 text-[10px] leading-tight transition-colors ${
                      active
                        ? 'bg-[#d9a460] text-[#14171c]'
                        : 'bg-white/5 text-[#d4cfc6] hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    <span className="font-semibold whitespace-nowrap">{flat.label}</span>
                    <span
                      className={`font-mono-num text-[9px] ${
                        active ? 'text-[#14171c]/80' : 'text-[#9e9990]'
                      }`}
                    >
                      {flat.tag}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
            <button
              type="button"
              onClick={() => {
                setState((prev) => ({
                  ...prev,
                  activeRoomId: 'floorplate-cutaway',
                  viewMode: 'cutaway',
                  tourPlaying: false,
                  walkMode: false,
                }));
                window.setTimeout(() => {
                  viewerRef.current?.flyToView('cutaway');
                }, 16);
              }}
              className={`rounded-md border py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                state.viewMode === 'cutaway' && state.activeRoomId === 'floorplate-cutaway'
                  ? 'border-[#d9a460]/70 bg-[#d9a460]/20 text-[#f7d9ab]'
                  : 'border-white/14 bg-white/5 text-[#e6e1d7] hover:bg-white/12'
              }`}
            >
              Floor Plan
            </button>
            <button
              type="button"
              onClick={() => {
                setState((prev) => ({
                  ...prev,
                  activeRoomId: null,
                  viewMode: 'exterior',
                  tourPlaying: false,
                  walkMode: false,
                }));
                viewerRef.current?.flyToView('exterior');
              }}
              className={`rounded-md border py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                state.viewMode === 'exterior'
                  ? 'border-[#d9a460]/70 bg-[#d9a460]/20 text-[#f7d9ab]'
                  : 'border-white/14 bg-white/5 text-[#e6e1d7] hover:bg-white/12'
              }`}
            >
              Full Tower
            </button>
          </div>
        </aside>
      )}

      {/* Top-Right Compact Utility Controls */}
      <div className="fixed top-4 right-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowSiteMap(true)}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#d9a460]/55 bg-[#111419]/92 px-3 text-xs font-medium text-[#f7d9ab] transition-colors hover:border-[#d9a460] hover:bg-[#1a1f27]"
        >
          <MapPin className="h-3.5 w-3.5 text-[#d9a460]" />
          <span>Site Map</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setGeneratorTab('generate');
            setShowGenerator(true);
          }}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#d9a460] px-3 text-xs font-semibold text-[#14171c] transition-colors hover:bg-[#ebb875]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>AI Generate</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setGeneratorTab('import');
            setShowGenerator(true);
          }}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/15 bg-[#111419]/88 px-3 text-xs font-medium text-[#f3f1ed] transition-colors hover:bg-[#1a1f27]"
        >
          <FileUp className="h-3.5 w-3.5 text-[#d9a460]" />
          <span>Import CAD</span>
        </button>
        <button
          type="button"
          onClick={() => setShowFloorplan((s) => !s)}
          className={`flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-3 text-xs font-medium transition-colors ${
            showFloorplan
              ? 'border-[#d9a460]/70 bg-[#d9a460] text-[#14171c]'
              : 'border-white/15 bg-[#111419]/88 text-[#f3f1ed] hover:bg-[#1a1f27]'
          }`}
        >
          <Map className="h-3.5 w-3.5" />
          <span>Floor Plan</span>
        </button>
        <button
          type="button"
          onClick={handleSnapshot}
          title="Save PNG snapshot"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#111419]/88 text-[#f3f1ed] transition-colors hover:bg-[#1a1f27]"
        >
          <Camera className="h-4 w-4" />
          <span className="sr-only">Save Snapshot</span>
        </button>
      </div>

      {/* Interactive 3D Projected Room Labels (toggled via dock) */}
      {state.showLabels && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {labels
            .filter((l) => l.visible)
            .map((l) => {
              const isSelected = state.activeRoomId === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => selectRoom(l.id)}
                  className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? 'border-[#d9a460] bg-[#d9a460] text-[#14171c]'
                      : 'border-white/25 bg-[#111419]/88 text-[#f3f1ed] hover:border-[#d9a460]'
                  }`}
                  style={{ left: `${l.x}px`, top: `${l.y}px` }}
                >
                  {l.label}
                </button>
              );
            })}
        </div>
      )}

      {/* Optional 2D SVG Floorplan Mini-Map */}
      {showFloorplan && (
        <FloorplanMiniMap
          rooms={activeRooms}
          level1Area={homeMeta.level1Area}
          level2Area={homeMeta.level2Area}
          stories={homeMeta.stories}
          isCustomPlan={Boolean(currentBlueprint)}
          cadWalls={currentBlueprint?.cadWalls}
          activeRoomId={state.activeRoomId}
          cameraPose={cameraPose}
          onSelectRoom={(id) => selectRoom(id)}
          onClose={() => setShowFloorplan(false)}
        />
      )}

      {/* Grounded Real-World Architectural Site Brief Card */}
      {currentBlueprint?.siteContext && showSiteBrief && !dockCollapsed && (
        <aside
          aria-label="Real-world site brief"
          className="fixed top-[104px] left-5 z-20 max-h-[52vh] w-[308px] overflow-y-auto rounded-xl border border-white/12 p-3.5 text-[#f3f1ed] shadow-2xl"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.94)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-mono-num text-[10px] text-[#d9a460]">
                {currentBlueprint.siteContext.lat.toFixed(4)}°, {currentBlueprint.siteContext.lng.toFixed(4)}°
              </p>
              <h2 className="font-display text-sm font-semibold text-white">
                Site Context &amp; Design Brief
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowSiteBrief(false)}
              aria-label="Close site brief"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#9b9a94] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#cfc9be]">
            {currentBlueprint.siteContext.briefText}
          </p>
          {currentBlueprint.siteContext.places.length > 0 && (
            <div className="mt-2.5 border-t border-white/8 pt-2">
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-[#8d8a82]">
                Google Maps Places
              </p>
              <div className="flex flex-wrap gap-1.5">
                {currentBlueprint.siteContext.places.map((p) => (
                  <a
                    key={p.url}
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 rounded-md border border-white/12 bg-white/4 px-2 py-1 text-[11px] text-[#f7d9ab] hover:border-[#d9a460]"
                  >
                    <span className="max-w-[180px] truncate">{p.name || 'View on Maps'}</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
          <div className="mt-3 border-t border-white/8 pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#9b9a94]">
              <span className="font-medium uppercase tracking-wide">3D Ground Layer</span>
              {siteGroundStatus.loading && (
                <span className="text-[#f7d9ab]">Loading imagery...</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/6 p-0.5 text-[11px]">
              {([
                { id: 'satellite', label: 'Satellite' },
                { id: 'streets', label: 'Streets' },
                { id: 'studio', label: 'Studio' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchState({ siteGroundMode: opt.id })}
                  className={`rounded-md py-1 font-medium transition-colors ${
                    state.siteGroundMode === opt.id
                      ? 'bg-[#d9a460] text-[#14171c]'
                      : 'text-[#c6c2ba] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {siteGroundStatus.error && state.siteGroundMode !== 'studio' && (
              <p className="mt-1.5 text-[10px] text-amber-300/90">
                {siteGroundStatus.error}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowSiteMap(true)}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-white/5 py-1.5 text-xs font-medium text-[#e6e1d7] hover:bg-white/10"
          >
            <MapPin className="h-3.5 w-3.5 text-[#d9a460]" />
            <span>Change Coordinates</span>
          </button>
        </aside>
      )}

      {/* Selected Room Spec Card (shown only on active room selection) */}
      {activeRoom && !dockCollapsed && (
        <section
          aria-label="Selected room details"
          className="fixed bottom-[164px] left-5 z-10 w-[268px] rounded-xl border border-white/12 p-3.5 text-[#f3f1ed] shadow-xl"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.92)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] text-[#d9a460]">
                {activeRoom.level === 0 ? 'Site' : `Level ${activeRoom.level}`}
                <span aria-hidden="true" className="mx-1 text-white/30">·</span>
                <span className="font-mono-num">{activeRoom.areaSqm} m²</span>
              </p>
              <h2 className="font-display text-sm font-semibold text-white">
                {activeRoom.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => selectRoom(null)}
              aria-label="Dismiss room details"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#9b9a94] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#c6c2ba]">
            {activeRoom.description}
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-white/8 pt-2 text-[11px] text-[#a3a098]">
            <span className="font-mono-num">{activeRoom.dimensions}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleStepRoom(-1)}
                aria-label="Previous room"
                className="flex h-6 w-6 items-center justify-center rounded bg-white/6 text-[#f3f1ed] hover:bg-white/14"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleStepRoom(1)}
                aria-label="Next room"
                className="flex h-6 w-6 items-center justify-center rounded bg-white/6 text-[#f3f1ed] hover:bg-white/14"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Subtle Walk-Inside helper chip */}
      {state.walkMode && !dockCollapsed && (
        <div
          className="pointer-events-none fixed top-16 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-white/12 px-3 py-1 text-[11px] text-[#e6e2da]"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.88)' }}
        >
          Drag to look · W A S D or Arrows to walk · Q / E to switch levels
        </div>
      )}

      {/* Unboxed open imagery attribution when real satellite/street ground is active */}
      {currentBlueprint?.siteContext &&
        state.siteGroundMode !== 'studio' &&
        siteGroundStatus.attribution && (
          <div className="pointer-events-none fixed right-4 bottom-2.5 z-10 text-[10px] text-[#e6e2da]/75 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
            {siteGroundStatus.attribution}
          </div>
        )}

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        state={state}
        rooms={activeRooms}
        stories={homeMeta.stories}
        collapsed={dockCollapsed}
        orbitAngleDeg={orbitAngleDeg}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        onPatch={patchState}
        onSelectPreset={handleSelectPreset}
        onSelectRoom={(id) => selectRoom(id)}
        onOrbitAngleChange={handleOrbitAngle}
        onToggleTour={handleToggleTour}
        onWalkLevel={(lvl) => viewerRef.current?.setWalkLevel(lvl)}
      />

      {/* AI Architectural Model Generator & CAD Importer Modal */}
      {showGenerator && (
        <AIGeneratorModal
          initialTab={generatorTab}
          currentBlueprint={currentBlueprint}
          savedBlueprints={savedBlueprints}
          onClose={() => setShowGenerator(false)}
          onGenerated={(bp) => applyBlueprint(bp, true)}
          onSelectSaved={(bp) => applyBlueprint(bp, false)}
        />
      )}

      {/* Real-World Google Maps Coordinate Site Designer Modal */}
      {showSiteMap && (
        <SiteMapModal
          initialCoords={
            currentBlueprint?.siteContext
              ? {
                  lat: currentBlueprint.siteContext.lat,
                  lng: currentBlueprint.siteContext.lng,
                }
              : null
          }
          onClose={() => setShowSiteMap(false)}
          onGenerated={(bp) => applyBlueprint(bp, true)}
        />
      )}

      {showStudio && (
        <StudioModal
          currentBlueprint={currentBlueprint}
          interiorTheme={state.interiorTheme}
          activeTowerFloor={state.selectedTowerFloor}
          onClose={() => setShowStudio(false)}
          onSyncGlb={async (url) => {
            await viewerRef.current?.loadSyncedGlb(url);
          }}
          onResetGlb={() => viewerRef.current?.clearSyncedGlb()}
        />
      )}
    </main>
  );
}
