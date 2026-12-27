import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Columns2,
  Compass,
  ExternalLink,
  FileUp,
  Film,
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
  type SitePlacement,
  type ViewerState,
} from './data/buildingData';
import {
  INTERIOR_THEMES,
  type AgentUiAction,
  type ArchitecturalBlueprint,
  type BrainBuildStage,
  type InteriorThemeId,
  type QualityControlReport,
  type SceneVerificationIssue,
  type SceneVerificationReport,
} from './data/blueprintTypes';
import { CRESTVIEW_TOWER_PRESET } from './data/crestviewTowerPreset';
import { EMPIRE_TOWER_PRESET } from './data/empireTowerPreset';
import {
  ArchitecturalViewer,
  type CameraTrackerPose,
  type ProjectedLabel,
} from './scene/viewer';
import {
  loadQualityPreference,
  saveQualityPreference,
  type QualityPreference,
  type QualityTier,
} from './scene/quality';
import { ControlDock } from './components/ControlDock';
import { ArchitectBuildRail } from './components/ArchitectBuildRail';
import { AtelierAIChat } from './components/AtelierAIChat';
import { HomePage, type StudioLaunchIntent } from './components/HomePage';
import { FloorplanMiniMap } from './components/FloorplanMiniMap';
import {
  AIGeneratorModal,
  type GeneratorModalTab,
} from './components/AIGeneratorModal';
import { SiteMapModal } from './components/SiteMapModal';
import {
  StudioPipelineModal,
  type StudioPipelineTab,
} from './components/StudioPipelineModal';
import { DualFloorReviewModal } from './components/DualFloorReviewModal';

const SAVED_STORAGE_KEY = 'atelier-plan-saved-v1';
const PLACEMENT_STORAGE_KEY = 'atelier-plan-placement-v1';

function loadSavedPlacement(): SitePlacement | null {
  try {
    const raw = window.localStorage.getItem(PLACEMENT_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return null;
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -85 || lat > 85 || lng < -180 || lng > 180) {
      return null;
    }
    return {
      lat,
      lng,
      offsetXM: Number.isFinite(Number(p.offsetXM)) ? Number(p.offsetXM) : 0,
      offsetZM: Number.isFinite(Number(p.offsetZM)) ? Number(p.offsetZM) : 0,
      rotationDeg: Number.isFinite(Number(p.rotationDeg)) ? Number(p.rotationDeg) : 0,
      scale: Number.isFinite(Number(p.scale)) ? Math.max(0.5, Math.min(2.0, Number(p.scale))) : 1,
      label: typeof p.label === 'string' ? p.label.slice(0, 120) : undefined,
    };
  } catch {
    return null;
  }
}

const FLAGSHIP_META = {
  name: 'Crestview 10F',
  totalAreaSqm: 4343,
  level1Area: 423,
  level2Area: 392,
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
  const pendingLaunchRef = useRef<StudioLaunchIntent | null>(null);

  const [showHome, setShowHome] = useState(true);
  const [state, setState] = useState<ViewerState>(() => {
    const savedPlacement = loadSavedPlacement();
    return {
      ...DEFAULT_VIEWER_STATE,
      qualityPreference: loadQualityPreference(),
      sitePlacement: savedPlacement,
      siteGroundMode: savedPlacement ? 'satellite' : 'studio',
    };
  });
  const [placementToast, setPlacementToast] = useState<string | null>(null);
  const [effectiveQualityTier, setEffectiveQualityTier] = useState<QualityTier>('medium');
  const [studioLoadingStage, setStudioLoadingStage] = useState<string | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showFloorplan, setShowFloorplan] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);
  const [showDualFloor, setShowDualFloor] = useState(false);
  const [dualFloorMode, setDualFloorMode] = useState<'upload' | 'report'>('upload');
  const [showSiteMap, setShowSiteMap] = useState(false);
  const [showStudioModal, setShowStudioModal] = useState(false);
  const [showArchitectChat, setShowArchitectChat] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioPipelineTab>('blender');
  const [showSiteBrief, setShowSiteBrief] = useState(false);
  const [dismissedPlanAlertId, setDismissedPlanAlertId] = useState<string | null>(null);
  const [qcReport, setQcReport] = useState<QualityControlReport | null>(null);
  const [brainStage, setBrainStage] = useState<BrainBuildStage | null>(null);
  const [brainAutoRun, setBrainAutoRun] = useState(false);
  const [verificationReport, setVerificationReport] =
    useState<SceneVerificationReport | null>(null);
  const [qcLoading, setQcLoading] = useState(false);
  const [qcError, setQcError] = useState<string | null>(null);
  const [siteGroundStatus, setSiteGroundStatus] = useState<{
    loading: boolean;
    attribution: string;
    error: string | null;
  }>({ loading: false, attribution: '', error: null });
  const [siteBuildingsStatus, setSiteBuildingsStatus] = useState<{
    loading: boolean;
    count: number;
    error: string | null;
  }>({ loading: false, count: 0, error: null });
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [generatorTab, setGeneratorTab] = useState<GeneratorModalTab>('generate');
  const [currentBlueprint, setCurrentBlueprint] =
    useState<ArchitecturalBlueprint | null>(CRESTVIEW_TOWER_PRESET);
  const [savedBlueprints, setSavedBlueprints] = useState<ArchitecturalBlueprint[]>(
    () => loadSavedBlueprints()
  );
  const [activeRooms, setActiveRooms] = useState<RoomDefinition[]>(ROOMS);
  const [homeMeta, setHomeMeta] = useState(FLAGSHIP_META);
  const [towerMeta, setTowerMeta] = useState({
    isTower: true,
    towerFloors: 10,
    activeTowerFloor: 10,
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

  // Mount Three.js viewer when entering the live 3D Studio (yields 1 frame so loading overlay paints immediately)
  useEffect(() => {
    if (showHome) {
      setStudioLoadingStage(null);
      return;
    }
    const el = mountRef.current;
    if (!el) return;

    let cancelled = false;
    let mountedViewer: ArchitecturalViewer | null = null;
    setStudioLoadingStage('Preparing 3D studio...');

    const initTimer = window.setTimeout(() => {
      if (cancelled || !mountRef.current) return;

      const intent = pendingLaunchRef.current;
      pendingLaunchRef.current = null;
      const launchBp =
        intent === 'empire-tower'
          ? EMPIRE_TOWER_PRESET
          : (currentBlueprint ?? CRESTVIEW_TOWER_PRESET);
      const launchGroundMode: SiteGroundMode =
        intent === 'empire-tower'
          ? 'studio'
          : launchBp?.siteContext
            ? 'satellite'
            : state.siteGroundMode;
      const launchPreset =
        intent === 'empire-tower'
          ? LIGHTING_PRESETS.find((x) => x.id === EMPIRE_TOWER_PRESET.palette.lightingPreset)
          : undefined;
      const launchState: ViewerState = {
        ...state,
        viewMode: 'exterior',
        walkMode: false, cameraMode: 'orbit',
        tourPlaying: false,
        siteGroundMode: launchGroundMode,
        ...(launchPreset
          ? {
              lightingPreset: launchPreset.id,
              sunAzimuth: launchPreset.azimuth,
              sunElevation: launchPreset.elevation,
              timeHours: launchPreset.timeHours,
              interiorLights: launchPreset.interiorLights,
              interiorDimmer: launchPreset.interiorDimmer,
              exposure: launchPreset.exposure,
            }
          : {}),
      };

      const viewer = new ArchitecturalViewer(
        mountRef.current,
        launchState,
        {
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
          onSiteBuildingsStatus: (status) => setSiteBuildingsStatus(status),
          onQualityChange: (info) => {
            setEffectiveQualityTier(info.effectiveTier);
            if (typeof info.cinemaFx === 'boolean') {
              setState((prev) =>
                prev.cinemaFx === info.cinemaFx
                  ? prev
                  : { ...prev, cinemaFx: info.cinemaFx! }
              );
            }
          },
          onLoadProgress: (stage) => {
            if (!cancelled) setStudioLoadingStage(stage);
          },
        },
        launchBp
      );
      mountedViewer = viewer;
      viewerRef.current = viewer;
      viewer.setFloorplanOpen(showFloorplan);

      const meta = viewer.getLoadedMeta();
      if (intent === 'empire-tower') {
        setCurrentBlueprint({
          ...EMPIRE_TOWER_PRESET,
          canonicalSpec: meta.canonicalSpec ?? EMPIRE_TOWER_PRESET.canonicalSpec,
          verificationReport: meta.verificationReport ?? EMPIRE_TOWER_PRESET.verificationReport,
        });
        setActiveRooms(meta.rooms);
        setTowerMeta({
          isTower: meta.isTower,
          towerFloors: meta.towerFloors,
          activeTowerFloor: meta.activeTowerFloor,
        });
        setHomeMeta({
          name: EMPIRE_TOWER_PRESET.name,
          totalAreaSqm: meta.totalAreaSqm,
          level1Area: meta.level1Area,
          level2Area: meta.level2Area,
          stories: meta.stories,
        });
        setState({ ...launchState, selectedTowerFloor: meta.activeTowerFloor });
      } else if (launchBp) {
        setActiveRooms(meta.rooms);
        setTowerMeta({
          isTower: meta.isTower,
          towerFloors: meta.towerFloors,
          activeTowerFloor: meta.activeTowerFloor,
        });
        setVerificationReport(meta.verificationReport ?? null);
        setHomeMeta({
          name: launchBp.name,
          totalAreaSqm: meta.totalAreaSqm,
          level1Area: meta.level1Area,
          level2Area: meta.level2Area,
          stories: meta.stories,
        });
        setState(launchState);
      }

      setStudioLoadingStage(null);
    }, 16);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      if (mountedViewer) {
        mountedViewer.dispose();
        viewerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHome]);

  // Gate 2D minimap camera telemetry so closed minimap triggers zero React updates
  useEffect(() => {
    if (showHome) return;
    viewerRef.current?.setFloorplanOpen(showFloorplan);
  }, [showFloorplan, showHome]);

  // Sync React state changes into the Three.js controller without tearing down the canvas
  useEffect(() => {
    if (showHome) return;
    viewerRef.current?.updateState(state);
  }, [state, showHome]);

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
      walkMode: false, cameraMode: 'orbit',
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

  const focusCameraForBrainStage = useCallback(
    (stage: BrainBuildStage, bp: ArchitecturalBlueprint | null) => {
      if (!viewerRef.current) return;
      const w = bp?.footprintWidth ?? 14.5;
      const d = bp?.footprintDepth ?? 9.6;
      const h = bp?.wallHeight ?? 3.2;
      if (stage === 1 || stage === 2) {
        viewerRef.current.flyToCamera([w * 0.95, Math.max(8.5, h * 2.8), d * 1.35], [0, 1.1, 0]);
      } else if (stage === 3) {
        viewerRef.current.flyToCamera([w * 1.15, 5.4, d * 1.65], [0, h * 0.9, 0]);
      } else if (stage === 4) {
        viewerRef.current.flyToCamera([w * 0.28, h * 0.72, d * 0.42], [1.2, h * 0.48, -d * 0.22], 1);
      } else if (stage === 5) {
        viewerRef.current.flyToCamera([-w * 0.16, h * 0.65, d * 0.34], [0.4, 1.0, 0.2], 1);
      } else {
        setState((prev) => ({ ...prev, viewMode: 'exterior' }));
        viewerRef.current.flyToView('exterior');
      }
    },
    []
  );

  // Timed auto-build progression (Stages 1 -> 6)
  useEffect(() => {
    if (!brainAutoRun || brainStage === null) return;
    if (brainStage >= 6) {
      setBrainAutoRun(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const next = (brainStage + 1) as BrainBuildStage;
      setBrainStage(next);
      viewerRef.current?.setBuildStage(next);
      focusCameraForBrainStage(next, currentBlueprint);
      if (next >= 6) setBrainAutoRun(false);
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [brainAutoRun, brainStage, currentBlueprint, focusCameraForBrainStage]);

  const applyBlueprint = useCallback(
    (bp: ArchitecturalBlueprint | null, saveNew = false) => {
      const nextGroundMode: SiteGroundMode = bp?.siteContext ? 'satellite' : 'studio';
      const result = viewerRef.current?.loadBlueprint(bp, nextGroundMode);
      const isCustomVilla = Boolean(bp && !result?.isTower);
      const shouldStartBrain = isCustomVilla && saveNew;
      const mergedBp: ArchitecturalBlueprint | null = bp
        ? {
            ...bp,
            canonicalSpec: result?.canonicalSpec ?? bp.canonicalSpec,
            verificationReport: result?.verificationReport ?? bp.verificationReport,
          }
        : null;

      if (result) {
        setActiveRooms(result.rooms);
        setTowerMeta({
          isTower: result.isTower,
          towerFloors: result.towerFloors,
          activeTowerFloor: result.activeTowerFloor,
        });
        setVerificationReport(result.verificationReport ?? null);
        setHomeMeta(
          mergedBp
            ? {
                name: mergedBp.name,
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
        setVerificationReport(null);
      }

      setBrainAutoRun(false);
      if (shouldStartBrain) {
        setBrainStage(1);
        viewerRef.current?.setBuildStage(1);
      } else {
        setBrainStage(null);
        viewerRef.current?.setBuildStage(null);
      }

      setCurrentBlueprint(mergedBp);
      setQcReport(null);
      setQcError(null);
      setDismissedPlanAlertId(null);
      setShowSiteBrief(Boolean(mergedBp?.siteContext) && !shouldStartBrain);
      setTourIndex(0);

      if (mergedBp && saveNew) {
        setSavedBlueprints((prev) => {
          // Do not persist external Google Maps place citations in browser storage
          const storableBp: ArchitecturalBlueprint = mergedBp.siteContext
            ? { ...mergedBp, siteContext: { ...mergedBp.siteContext, places: [] } }
            : mergedBp;
          const next = [storableBp, ...prev.filter((item) => item.id !== mergedBp.id)].slice(0, 6);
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
        walkMode: false, cameraMode: 'orbit',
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
      walkMode: false, cameraMode: 'orbit',
    }));
  }, []);

  const handleSelectTowerFlat = useCallback(
    (
      flatId:
        | 'flat-a'
        | 'flat-b'
        | 'flat-c'
        | 'flat-d'
        | 'ground-lobby'
        | 'ground-gym'
        | 'ground-lounge'
    ) => {
      const isDual = currentBlueprint?.buildingKind === 'dual-3bhk-tower';
      if (flatId.startsWith('ground-') && towerMeta.activeTowerFloor !== 0) {
        const updatedRooms = viewerRef.current?.flyToTowerFloor(0, false);
        if (updatedRooms) setActiveRooms(updatedRooms);
        setTowerMeta((prev) => ({ ...prev, activeTowerFloor: 0 }));
      } else if (
        isDual &&
        (flatId === 'flat-a' || flatId === 'flat-b') &&
        towerMeta.activeTowerFloor === 0
      ) {
        const updatedRooms = viewerRef.current?.flyToTowerFloor(1, false);
        if (updatedRooms) setActiveRooms(updatedRooms);
        setTowerMeta((prev) => ({ ...prev, activeTowerFloor: 1 }));
      }
      setState((prev) => ({
        ...prev,
        viewMode: 'cutaway',
        activeRoomId: flatId,
        tourPlaying: false,
        walkMode: false, cameraMode: 'orbit',
      }));
      window.setTimeout(() => {
        viewerRef.current?.flyToTowerFlat(flatId);
      }, 24);
    },
    [currentBlueprint?.buildingKind, towerMeta.activeTowerFloor]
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
        walkMode: false, cameraMode: 'orbit',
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

  const handleSelectBrainStage = useCallback(
    (stage: BrainBuildStage) => {
      setBrainAutoRun(false);
      setBrainStage(stage);
      viewerRef.current?.setBuildStage(stage);
      if (stage >= 6) {
        setState((prev) => ({ ...prev, viewMode: 'exterior', activeRoomId: null }));
      }
      focusCameraForBrainStage(stage, currentBlueprint);
    },
    [currentBlueprint, focusCameraForBrainStage]
  );

  const handleJumpToIssue = useCallback((issue: SceneVerificationIssue) => {
    setBrainAutoRun(false);
    setBrainStage(6);
    viewerRef.current?.setBuildStage(6);
    if (issue.level === 1 || issue.level === 2) {
      setState((prev) => ({
        ...prev,
        viewMode: issue.level === 2 ? 'level2' : 'level1',
        activeRoomId: null,
        tourPlaying: false,
      }));
    }
    if (issue.focusPos && issue.focusTarget) {
      const pos = issue.focusPos;
      const target = issue.focusTarget;
      window.setTimeout(() => {
        viewerRef.current?.flyToCamera(pos, target, issue.level);
      }, 20);
    }
  }, []);

  const handleResolveDimensions = useCallback(
    async (widthM: number, depthM: number, wallHeightM: number) => {
      if (!currentBlueprint) return;
      const response = await fetch('/api/brain/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blueprint: {
            ...currentBlueprint,
            footprintWidth: widthM,
            footprintDepth: depthM,
            wallHeight: wallHeightM,
          },
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.blueprint) {
        throw new Error(payload?.error || 'Could not re-solve plan dimensions.');
      }
      const solved = payload.blueprint as ArchitecturalBlueprint;
      const result = viewerRef.current?.loadBlueprint(solved, state.siteGroundMode, {
        preserveCamera: true,
      });
      const merged: ArchitecturalBlueprint = {
        ...solved,
        canonicalSpec: result?.canonicalSpec ?? solved.canonicalSpec,
        verificationReport: result?.verificationReport ?? solved.verificationReport,
      };
      setCurrentBlueprint(merged);
      if (result) {
        setActiveRooms(result.rooms);
        setVerificationReport(result.verificationReport ?? null);
        setHomeMeta({
          name: merged.name,
          totalAreaSqm: result.totalAreaSqm,
          level1Area: result.level1Area,
          level2Area: result.level2Area,
          stories: result.stories,
        });
      }
      setBrainStage(1);
      viewerRef.current?.setBuildStage(1);
      focusCameraForBrainStage(1, merged);
    },
    [currentBlueprint, state.siteGroundMode, focusCameraForBrainStage]
  );

  const handleRunVisualCheck = useCallback(async () => {
    if (!currentBlueprint || !viewerRef.current) return;
    setQcLoading(true);
    setQcError(null);
    try {
      viewerRef.current.setBuildStage(6);
      setBrainStage(6);
      const frames = viewerRef.current.captureMultiAngleSnapshots();
      const response = await fetch('/api/qc-inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          frames,
          blueprint: currentBlueprint,
          buildingName: homeMeta.name,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.report) {
        throw new Error(payload?.error || 'AI visual inspection failed.');
      }
      setQcReport(payload.report as QualityControlReport);
      setStudioTab('qc');
      setShowStudioModal(true);
    } catch (err: unknown) {
      setQcError(err instanceof Error ? err.message : 'Unable to run AI visual check.');
    } finally {
      setQcLoading(false);
    }
  }, [currentBlueprint, homeMeta.name]);

  const handleExecuteAgentAction = useCallback(
    (action: AgentUiAction) => {
      if (action.type === 'apply_blueprint') {
        const bp = action.blueprint;
        const result = viewerRef.current?.loadBlueprint(
          bp,
          bp.siteContext ? 'satellite' : state.siteGroundMode,
          { preserveCamera: !action.saveNew }
        );
        const merged: ArchitecturalBlueprint = {
          ...bp,
          canonicalSpec: result?.canonicalSpec ?? bp.canonicalSpec,
          verificationReport: result?.verificationReport ?? bp.verificationReport,
        };
        setCurrentBlueprint(merged);
        if (result) {
          setActiveRooms(result.rooms);
          setVerificationReport(result.verificationReport ?? null);
          setTowerMeta({
            isTower: result.isTower,
            towerFloors: result.towerFloors,
            activeTowerFloor: result.activeTowerFloor,
          });
          setHomeMeta({
            name: merged.name,
            totalAreaSqm: result.totalAreaSqm,
            level1Area: result.level1Area,
            level2Area: result.level2Area,
            stories: result.stories,
          });
        }
        if (action.saveNew) {
          setSavedBlueprints((prev) => {
            const storableBp: ArchitecturalBlueprint = merged.siteContext
              ? { ...merged, siteContext: { ...merged.siteContext, places: [] } }
              : merged;
            const next = [storableBp, ...prev.filter((item) => item.id !== merged.id)].slice(0, 6);
            try {
              window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
            } catch {
              // Ignore storage quota errors
            }
            return next;
          });
        }
        if (action.startBuildRail) {
          setBrainAutoRun(false);
          setBrainStage(1);
          viewerRef.current?.setBuildStage(1);
          focusCameraForBrainStage(1, merged);
        }
        const preset = LIGHTING_PRESETS.find((p) => p.id === merged.palette.lightingPreset);
        if (preset) {
          setState((prev) => ({
            ...prev,
            interiorTheme: merged.interiorTheme ?? prev.interiorTheme,
            lightingPreset: preset.id,
            sunAzimuth: preset.azimuth,
            sunElevation: preset.elevation,
            timeHours: preset.timeHours,
            interiorLights: preset.interiorLights,
            interiorDimmer: preset.interiorDimmer,
            exposure: preset.exposure,
          }));
        }
      } else if (action.type === 'set_view_mode') {
        setState((prev) => ({
          ...prev,
          viewMode: action.viewMode,
          walkMode: false, cameraMode: 'orbit',
          tourPlaying: false,
        }));
      } else if (action.type === 'set_lighting_preset') {
        handleSelectPreset(action.preset);
      } else if (action.type === 'set_interior_theme') {
        handleSelectInteriorTheme(action.theme);
      } else if (action.type === 'set_build_stage') {
        setBrainAutoRun(false);
        setBrainStage(action.stage);
        viewerRef.current?.setBuildStage(action.stage);
        if (action.stage !== null) {
          focusCameraForBrainStage(action.stage, currentBlueprint);
        } else {
          setState((prev) => ({ ...prev, viewMode: 'exterior' }));
        }
      } else if (action.type === 'focus_room') {
        const q = action.roomQuery.toLowerCase();
        const match = activeRooms.find(
          (r) =>
            r.id.toLowerCase().includes(q) ||
            r.name.toLowerCase().includes(q) ||
            r.shortLabel.toLowerCase().includes(q)
        );
        if (match) selectRoom(match.id);
      } else if (action.type === 'open_studio_tab') {
        setStudioTab(action.tab);
        setShowStudioModal(true);
      }
    },
    [
      state.siteGroundMode,
      activeRooms,
      currentBlueprint,
      focusCameraForBrainStage,
      handleSelectPreset,
      handleSelectInteriorTheme,
      selectRoom,
    ]
  );

  const handleSelectQuality = useCallback((pref: QualityPreference) => {
    saveQualityPreference(pref);
    setState((prev) => ({ ...prev, qualityPreference: pref }));
    viewerRef.current?.setQualityPreference(pref);
  }, []);

  const handlePlaceHouse = useCallback(
    (placement: SitePlacement, groundMode: 'satellite' | 'streets') => {
      try {
        window.localStorage.setItem(PLACEMENT_STORAGE_KEY, JSON.stringify(placement));
      } catch {
        // Ignore storage quota errors
      }
      setState((prev) => ({
        ...prev,
        sitePlacement: placement,
        siteGroundMode: groundMode,
        viewMode: 'exterior',
        walkMode: false, cameraMode: 'orbit',
        tourPlaying: false,
      }));
      setPlacementToast(
        placement.label
          ? `Placed on ${placement.label.split(',')[0]}`
          : `Placed at ${placement.lat.toFixed(4)}°, ${placement.lng.toFixed(4)}°`
      );
      window.setTimeout(() => {
        viewerRef.current?.focusOnPlacedHouse(false);
      }, 40);
      window.setTimeout(() => {
        setPlacementToast(null);
      }, 3600);
    },
    []
  );

  const handleClearPlacement = useCallback(() => {
    try {
      window.localStorage.removeItem(PLACEMENT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setState((prev) => ({
      ...prev,
      sitePlacement: null,
      siteGroundMode: currentBlueprint?.siteContext ? prev.siteGroundMode : 'studio',
    }));
    setPlacementToast(null);
  }, [currentBlueprint]);

  const handleEnterStudio = useCallback((intent: StudioLaunchIntent) => {
    pendingLaunchRef.current = intent;
    setStudioLoadingStage('Preparing 3D studio...');
    setShowGenerator(intent === 'generate' || intent === 'import');
    if (intent === 'generate') setGeneratorTab('generate');
    if (intent === 'import') setGeneratorTab('import');
    setShowSiteMap(intent === 'site-map');
    setShowArchitectChat(intent === 'ai-chat');
    if (intent === 'export') {
      setStudioTab('blender');
      setShowStudioModal(true);
    } else {
      setShowStudioModal(false);
    }
    setShowHome(false);
  }, []);

  if (showHome) {
    return (
      <HomePage
        onEnterStudio={handleEnterStudio}
        savedCount={savedBlueprints.length}
      />
    );
  }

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

      {/* Lightweight non-blocking Studio mount overlay */}
      {studioLoadingStage && (
        <div
          className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-[#14171c] text-center"
          role="status"
          aria-live="polite"
        >
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#d9a460]/30 border-t-[#d9a460]" />
          <p className="font-display text-sm font-medium tracking-wide text-[#f3f1ed]">
            {studioLoadingStage}
          </p>
        </div>
      )}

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
        <button
          type="button"
          onClick={() => setShowHome(true)}
          title="Return to Atelier Plan Home"
          className="pointer-events-auto w-fit text-left font-display text-lg font-semibold tracking-tight text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)] transition-colors hover:text-[#f7d9ab]"
        >
          Atelier Plan
        </button>
        <p className="text-xs text-[#e2ded7]/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)]">
          {homeMeta.name}
          <span aria-hidden="true" className="mx-1.5 text-[#d9a460]">·</span>
          <span className="font-mono-num">{homeMeta.totalAreaSqm} m²</span>
          <span aria-hidden="true" className="mx-1.5 text-[#d9a460]">·</span>
          {towerMeta.isTower
            ? `${towerMeta.towerFloors} Floors`
            : `${homeMeta.stories} ${homeMeta.stories === 1 ? 'Level' : 'Levels'}`}
          {(state.sitePlacement || currentBlueprint?.siteContext) && (
            <>
              <span aria-hidden="true" className="mx-1.5 text-[#d9a460]">·</span>
              <span className="font-mono-num">
                {(state.sitePlacement?.lat ?? currentBlueprint!.siteContext!.lat).toFixed(4)}°,{' '}
                {(state.sitePlacement?.lng ?? currentBlueprint!.siteContext!.lng).toFixed(4)}°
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
            <button
              type="button"
              onClick={() => applyBlueprint(CRESTVIEW_TOWER_PRESET, false)}
              className={`flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                currentBlueprint?.id === CRESTVIEW_TOWER_PRESET.id
                  ? 'border-[#d9a460] bg-[#d9a460] text-[#14171c]'
                  : 'border-[#d9a460]/45 bg-[#111419]/88 text-[#f7d9ab] hover:border-[#d9a460]'
              }`}
            >
              <Building2 className="h-3 w-3" />
              <span>Crestview 10F</span>
            </button>
            <button
              type="button"
              onClick={() => applyBlueprint(EMPIRE_TOWER_PRESET, false)}
              className={`flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                towerMeta.isTower && currentBlueprint?.id === EMPIRE_TOWER_PRESET.id
                  ? 'border-[#d9a460] bg-[#d9a460] text-[#14171c]'
                  : 'border-white/20 bg-[#111419]/88 text-[#d4cfc6] hover:border-[#d9a460] hover:text-white'
              }`}
            >
              <Building2 className="h-3 w-3" />
              <span>Empire 14F</span>
            </button>
          </div>
        )}
        {(state.sitePlacement || currentBlueprint?.siteContext) && !showSiteBrief && (
          <div className="pointer-events-auto mt-1 flex flex-wrap items-center gap-1.5">
            {currentBlueprint?.siteContext && (
              <button
                type="button"
                onClick={() => setShowSiteBrief(true)}
                className="flex w-fit items-center gap-1 rounded-md border border-white/15 bg-[#111419]/88 px-2 py-0.5 text-[11px] font-medium text-[#f7d9ab] hover:border-[#d9a460]"
              >
                <MapPin className="h-3 w-3 text-[#d9a460]" />
                <span>Site Brief</span>
              </button>
            )}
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
            {state.siteGroundMode !== 'studio' && (
              <button
                type="button"
                onClick={() => patchState({ showContext3D: !state.showContext3D })}
                title="Toggle real-world neighboring 3D buildings within 150 m"
                className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  state.showContext3D
                    ? 'border-[#d9a460] bg-[#d9a460] text-[#14171c]'
                    : 'border-white/15 bg-[#111419]/88 text-[#c6c2ba] hover:border-[#d9a460] hover:text-white'
                }`}
              >
                3D Area
              </button>
            )}
            {state.sitePlacement && (
              <>
                <button
                  type="button"
                  onClick={() => viewerRef.current?.focusOnPlacedHouse(true)}
                  className="rounded-md border border-white/15 bg-[#111419]/88 px-2 py-0.5 text-[10px] font-medium text-[#e6e1d7] hover:border-[#d9a460] hover:text-white"
                >
                  Top Plot
                </button>
                <button
                  type="button"
                  onClick={() => setShowSiteMap(true)}
                  className="rounded-md border border-[#d9a460]/45 bg-[#111419]/88 px-2 py-0.5 text-[10px] font-medium text-[#f7d9ab] hover:border-[#d9a460]"
                >
                  Adjust Plot
                </button>
                <button
                  type="button"
                  onClick={handleClearPlacement}
                  className="rounded-md border border-white/12 bg-[#111419]/88 px-2 py-0.5 text-[10px] font-medium text-[#a8a49c] hover:text-white"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        )}
      </header>

      {/* Interactive "Choose your floor" & "Choose your flat" Selector for High-Rise Residential Towers */}
      {towerMeta.isTower && !dockCollapsed && !showArchitectChat && (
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
              {currentBlueprint?.buildingKind === 'dual-3bhk-tower' && (
                <button
                  type="button"
                  onClick={() => handleSelectTowerFloor(0)}
                  className={`col-span-2 rounded-md px-1.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    towerMeta.activeTowerFloor === 0
                      ? 'bg-[#d9a460] text-[#14171c]'
                      : 'bg-white/5 text-[#d4cfc6] hover:bg-white/12 hover:text-white'
                  }`}
                >
                  G · Amenities
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
            <div className="px-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#d9a460]">
              {currentBlueprint?.buildingKind === 'dual-3bhk-tower'
                ? '3 BHK Flats'
                : 'Choose your flat'}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {(currentBlueprint?.buildingKind === 'dual-3bhk-tower'
                ? ([
                    { id: 'flat-a', label: 'Flat A', tag: '3BHK W' },
                    { id: 'flat-b', label: 'Flat B', tag: '3BHK E' },
                  ] as const)
                : ([
                    { id: 'flat-a', label: 'Flat A', tag: '3BHK' },
                    { id: 'flat-b', label: 'Flat B', tag: '2BHK' },
                    { id: 'flat-c', label: 'Flat C', tag: '2BHK' },
                    { id: 'flat-d', label: 'Flat D', tag: '3BHK' },
                  ] as const)
              ).map((flat) => {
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

          {currentBlueprint?.buildingKind === 'dual-3bhk-tower' && (
            <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
              <div className="px-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#d9a460]">
                Ground Floor
              </div>
              <div className="grid grid-cols-3 gap-1">
                {([
                  { id: 'ground-lobby', label: 'Lobby' },
                  { id: 'ground-gym', label: 'Gym' },
                  { id: 'ground-lounge', label: 'Lounge' },
                ] as const).map((am) => {
                  const active = state.activeRoomId === am.id;
                  return (
                    <button
                      key={am.id}
                      type="button"
                      onClick={() => handleSelectTowerFlat(am.id)}
                      className={`rounded-md py-1 text-[9.5px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#d9a460] text-[#14171c]'
                          : 'bg-white/5 text-[#d4cfc6] hover:bg-white/12 hover:text-white'
                      }`}
                    >
                      {am.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
            <button
              type="button"
              onClick={() => {
                setState((prev) => ({
                  ...prev,
                  activeRoomId: 'floorplate-cutaway',
                  viewMode: 'cutaway',
                  tourPlaying: false,
                  walkMode: false, cameraMode: 'orbit',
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
                  walkMode: false, cameraMode: 'orbit',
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
          onClick={() => setShowArchitectChat((s) => !s)}
          className={`flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-3 text-xs font-semibold transition-colors ${
            showArchitectChat
              ? 'border-[#d9a460] bg-[#d9a460] text-[#14171c]'
              : 'border-[#d9a460]/65 bg-[#111419]/92 text-[#f7d9ab] hover:border-[#d9a460] hover:bg-[#1a1f27]'
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>Atelier AI</span>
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
          onClick={() => {
            setDualFloorMode('upload');
            setShowDualFloor(true);
          }}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/15 bg-[#111419]/88 px-3 text-xs font-medium text-[#f3f1ed] transition-colors hover:border-[#d9a460]/60 hover:bg-[#1a1f27]"
        >
          <Columns2 className="h-3.5 w-3.5 text-[#d9a460]" />
          <span>Dual-Floor</span>
        </button>
        {currentBlueprint?.stage6Report && (
          <button
            type="button"
            onClick={() => {
              setDualFloorMode('report');
              setShowDualFloor(true);
            }}
            className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#d9a460]/55 bg-[#111419]/92 px-3 text-xs font-medium text-[#f7d9ab] transition-colors hover:border-[#d9a460] hover:bg-[#1a1f27]"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-[#d9a460]" />
            <span>Validation</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setStudioTab('blender');
            setShowStudioModal(true);
          }}
          className="flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-white/15 bg-[#111419]/88 px-3 text-xs font-medium text-[#f3f1ed] transition-colors hover:border-[#d9a460]/60 hover:bg-[#1a1f27]"
        >
          <Film className="h-3.5 w-3.5 text-[#d9a460]" />
          <span>Studio / Export</span>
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

      {/* Step-by-Step Architectural AI Brain Build Rail */}
      {currentBlueprint && brainStage !== null && !towerMeta.isTower && !dockCollapsed && (
        <ArchitectBuildRail
          blueprint={currentBlueprint}
          activeStage={brainStage}
          autoRunning={brainAutoRun}
          verificationReport={verificationReport}
          qcLoading={qcLoading}
          qcError={qcError}
          onSelectStage={handleSelectBrainStage}
          onNextStage={() =>
            handleSelectBrainStage(Math.min(6, brainStage + 1) as BrainBuildStage)
          }
          onPrevStage={() =>
            handleSelectBrainStage(Math.max(1, brainStage - 1) as BrainBuildStage)
          }
          onAutoRun={() => {
            if (brainAutoRun) {
              setBrainAutoRun(false);
            } else {
              if (brainStage >= 6) {
                setBrainStage(1);
                viewerRef.current?.setBuildStage(1);
                focusCameraForBrainStage(1, currentBlueprint);
              }
              setBrainAutoRun(true);
            }
          }}
          onJumpToIssue={handleJumpToIssue}
          onResolveDimensions={handleResolveDimensions}
          onRunVisualCheck={handleRunVisualCheck}
          onClose={() => {
            setBrainAutoRun(false);
            setBrainStage(null);
            viewerRef.current?.setBuildStage(null);
            setState((prev) => ({ ...prev, viewMode: 'exterior' }));
          }}
        />
      )}

      {/* Grounded Real-World Architectural Site Brief Card */}
      {currentBlueprint?.siteContext && showSiteBrief && brainStage === null && !dockCollapsed && (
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

      {/* Plan Verification Card (shown when imported plan has missing scale/dimensions) */}
      {currentBlueprint?.planAnalysis &&
        currentBlueprint.planAnalysis.clarificationsNeeded.length > 0 &&
        dismissedPlanAlertId !== currentBlueprint.id &&
        !(currentBlueprint.siteContext && showSiteBrief) &&
        brainStage === null &&
        !dockCollapsed && (
          <aside
            aria-label="Plan verification needed"
            className="fixed top-[116px] left-5 z-20 max-h-[48vh] w-[308px] overflow-y-auto rounded-xl border border-amber-400/35 p-3.5 text-[#f3f1ed] shadow-2xl"
            style={{ backgroundColor: 'rgba(17, 20, 25, 0.94)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                    Plan Verification · Scale: {currentBlueprint.planAnalysis.scaleStatus}
                  </p>
                  <h2 className="font-display text-sm font-semibold text-white">
                    Confirm Missing Dimensions
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedPlanAlertId(currentBlueprint.id)}
                aria-label="Dismiss plan verification notice"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#9b9a94] hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-white/5 p-1.5 text-center text-[10px]">
              <div>
                <p className="font-mono-num text-xs font-semibold text-white">
                  {currentBlueprint.planAnalysis.elements.doors}
                </p>
                <p className="text-[#9b9a94]">Doors</p>
              </div>
              <div>
                <p className="font-mono-num text-xs font-semibold text-white">
                  {currentBlueprint.planAnalysis.elements.windows}
                </p>
                <p className="text-[#9b9a94]">Windows</p>
              </div>
              <div>
                <p className="font-mono-num text-xs font-semibold text-white">
                  {currentBlueprint.planAnalysis.elements.columns +
                    currentBlueprint.planAnalysis.elements.staircases}
                </p>
                <p className="text-[#9b9a94]">Cols/Stairs</p>
              </div>
            </div>
            <ul className="mt-2.5 flex flex-col gap-1.5 text-[11px] leading-snug text-[#d4cfc6]">
              {currentBlueprint.planAnalysis.clarificationsNeeded.slice(0, 4).map((q, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="mt-0.5 text-amber-300">•</span>
                  <span>{q}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                setStudioTab('qc');
                setShowStudioModal(true);
              }}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#d9a460]/55 bg-[#d9a460]/12 py-1.5 text-xs font-medium text-[#f7d9ab] hover:bg-[#d9a460]/22"
            >
              <span>Inspect in Studio Engine QC</span>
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

      {/* Mode-specific game camera helper chip */}
      {state.cameraMode !== 'orbit' && !dockCollapsed && (
        <div
          className="pointer-events-none fixed top-16 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-white/12 px-3 py-1 text-[11px] text-[#e6e2da]"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.88)' }}
        >
          {state.cameraMode === 'free-fly'
            ? 'Free-Fly · Drag to look · W A S D move · Q / E descend & lift · Shift boost'
            : state.cameraMode === 'third-person'
              ? '3rd-Person · Drag to orbit · W A S D walk · Shift sprint · PageUp/Down floor'
              : '1st-Person · Drag to look · W A S D walk · Shift sprint · PageUp/Down floor'}
        </div>
      )}

      {/* Unboxed confirmation toast when house is placed on a real plot */}
      {placementToast && (
        <div
          role="status"
          className="pointer-events-none fixed top-16 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-[#d9a460]/50 px-3.5 py-1.5 text-xs font-medium text-[#f7d9ab] shadow-lg"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.92)' }}
        >
          {placementToast}
        </div>
      )}

      {/* Unboxed open imagery attribution & subtle 3D area readout when real satellite/street ground is active */}
      {(state.sitePlacement || currentBlueprint?.siteContext) &&
        state.siteGroundMode !== 'studio' &&
        (siteGroundStatus.attribution ||
          (state.showContext3D &&
            (siteBuildingsStatus.loading ||
              siteBuildingsStatus.count > 0 ||
              siteBuildingsStatus.error))) && (
          <div className="pointer-events-none fixed right-4 bottom-2.5 z-10 flex items-center gap-2 text-[10px] text-[#e6e2da]/75 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
            {state.showContext3D && siteBuildingsStatus.loading && (
              <span className="text-[#f7d9ab]">Loading 3D area...</span>
            )}
            {state.showContext3D && !siteBuildingsStatus.loading && siteBuildingsStatus.count > 0 && (
              <span className="font-mono-num text-[#f7d9ab]/90">
                {siteBuildingsStatus.count} 3D buildings
              </span>
            )}
            {state.showContext3D && !siteBuildingsStatus.loading && siteBuildingsStatus.error && (
              <span className="text-amber-300/90">{siteBuildingsStatus.error}</span>
            )}
            {siteGroundStatus.attribution && <span>{siteGroundStatus.attribution}</span>}
          </div>
        )}

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        state={state}
        rooms={activeRooms}
        stories={homeMeta.stories}
        collapsed={dockCollapsed}
        orbitAngleDeg={orbitAngleDeg}
        effectiveQualityTier={effectiveQualityTier}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        onPatch={patchState}
        onSelectPreset={handleSelectPreset}
        onSelectRoom={(id) => selectRoom(id)}
        onOrbitAngleChange={handleOrbitAngle}
        onToggleTour={handleToggleTour}
        onWalkLevel={(lvl) => viewerRef.current?.setWalkLevel(lvl)}
        onSelectQuality={handleSelectQuality}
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
          onOpenDualFloor={() => {
            setDualFloorMode('upload');
            setShowDualFloor(true);
          }}
        />
      )}

      {/* Dual-Floor Architectural Reconstruction (Test 001) & Stage 6 Report */}
      <DualFloorReviewModal
        open={showDualFloor}
        initialMode={dualFloorMode}
        activeReport={currentBlueprint?.stage6Report ?? null}
        activeDraft={currentBlueprint?.dualFloorDraft ?? null}
        onClose={() => setShowDualFloor(false)}
        onBuildBlueprint={(bp) => applyBlueprint(bp, true)}
      />

      {/* Real-World Interactive Plot Locator & Site Map Modal */}
      {showSiteMap && (
        <SiteMapModal
          initialPlacement={state.sitePlacement}
          initialCoords={
            currentBlueprint?.siteContext
              ? {
                  lat: currentBlueprint.siteContext.lat,
                  lng: currentBlueprint.siteContext.lng,
                }
              : null
          }
          buildingName={homeMeta.name}
          footprintWidthM={currentBlueprint?.footprintWidth ?? 26.8}
          footprintDepthM={currentBlueprint?.footprintDepth ?? 15.8}
          onClose={() => setShowSiteMap(false)}
          onPlaceHouse={handlePlaceHouse}
          onClearPlacement={handleClearPlacement}
          onGenerated={(bp) => applyBlueprint(bp, true)}
        />
      )}

      {/* Blender 4.x Studio Engine, AI QC & Higgsfield Video Bridge */}
      {showStudioModal && (
        <StudioPipelineModal
          initialTab={studioTab}
          buildingName={homeMeta.name}
          activeRoomName={activeRoom ? activeRoom.name : null}
          lightingLabel={
            LIGHTING_PRESETS.find((p) => p.id === state.lightingPreset)?.label ??
            'Daylight'
          }
          isTower={towerMeta.isTower}
          towerFloors={towerMeta.towerFloors}
          sunAzimuthDeg={state.sunAzimuth}
          sunElevationDeg={state.sunElevation}
          blueprint={currentBlueprint}
          qcReport={qcReport}
          onQcReport={setQcReport}
          viewerRef={viewerRef}
          onLoadEmpireTower={() => applyBlueprint(EMPIRE_TOWER_PRESET, false)}
          onClose={() => setShowStudioModal(false)}
        />
      )}
      {/* Atelier AI — Conversational Architect & BIM Co-Pilot */}
      {showArchitectChat && (
        <AtelierAIChat
          buildingName={homeMeta.name}
          currentBlueprint={currentBlueprint}
          onExecuteAction={handleExecuteAgentAction}
          onCaptureViewport={() =>
            viewerRef.current?.captureSnapshot('image/jpeg', 0.82) ?? null
          }
          onClose={() => setShowArchitectChat(false)}
        />
      )}
    </main>
  );
}
