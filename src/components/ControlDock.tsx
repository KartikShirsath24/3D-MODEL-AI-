import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Footprints,
  Layers,
  Lightbulb,
  Pause,
  Play,
  RotateCw,
  Sun,
} from 'lucide-react';
import {
  LIGHTING_PRESETS,
  VIEW_PRESETS,
  type CameraMode,
  type LightingPresetId,
  type RoomDefinition,
  type ViewMode,
  type ViewerState,
} from '../data/buildingData';

import {
  formatTierLabel,
  type QualityPreference,
  type QualityTier,
} from '../scene/quality';

type DockTab = 'tour' | 'lighting' | 'model';

interface ControlDockProps {
  state: ViewerState;
  rooms: RoomDefinition[];
  stories: 1 | 2;
  collapsed: boolean;
  orbitAngleDeg: number;
  effectiveQualityTier: QualityTier;
  onToggleCollapse: () => void;
  onPatch: (patch: Partial<ViewerState>) => void;
  onSelectPreset: (id: LightingPresetId) => void;
  onSelectRoom: (roomId: string) => void;
  onOrbitAngleChange: (deg: number) => void;
  onToggleTour: () => void;
  onWalkLevel: (level: 1 | 2) => void;
  onSelectQuality: (pref: QualityPreference) => void;
}

const VIEW_MODES: ViewMode[] = ['exterior', 'street', 'cutaway', 'level1', 'level2', 'top'];

export function ControlDock({
  state,
  rooms,
  stories,
  collapsed,
  orbitAngleDeg,
  effectiveQualityTier,
  onToggleCollapse,
  onPatch,
  onSelectPreset,
  onSelectRoom,
  onOrbitAngleChange,
  onToggleTour,
  onWalkLevel,
  onSelectQuality,
}: ControlDockProps) {
  const [tab, setTab] = useState<DockTab>('tour');
  const availableViewModes =
    stories === 1 ? VIEW_MODES.filter((mode) => mode !== 'level2') : VIEW_MODES;

  return (
    <div
      className="fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center transition-transform duration-300 ease-out"
      style={{
        width: 'min(940px, 94vw)',
        transform: collapsed
          ? 'translate(-50%, calc(100% - 34px))'
          : 'translate(-50%, 0)',
      }}
    >
      {/* Attached collapse / expand tab */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={collapsed ? 'Show controls' : 'Hide controls'}
        className="flex h-[30px] items-center gap-1.5 rounded-t-lg border border-b-0 border-white/12 px-3.5 text-[11px] font-medium text-[#cfc9be] transition-colors hover:text-white"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.92)' }}
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5 text-[#d9a460]" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5 text-[#d9a460]" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Main unified bottom dock — solid semi-opaque RGBA (zero backdrop-blur) */}
      <div
        className="w-full rounded-xl rounded-t-xl border border-white/12 px-4 py-3 text-[#f3f1ed] shadow-2xl"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.94)' }}
      >
        {/* Top Row: Tabs + Quick Tour / Rotate Actions */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-white/5 p-0.5">
            <button
              type="button"
              onClick={() => setTab('tour')}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'tour'
                  ? 'bg-white/12 text-white'
                  : 'text-[#a3a098] hover:text-white'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Tour &amp; Plan</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('lighting')}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'lighting'
                  ? 'bg-white/12 text-white'
                  : 'text-[#a3a098] hover:text-white'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Lighting</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('model')}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === 'model'
                  ? 'bg-white/12 text-white'
                  : 'text-[#a3a098] hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Rotation &amp; Cut</span>
            </button>
          </div>

          {/* Primary action shortcuts */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPatch({ autoRotate: !state.autoRotate, walkMode: false, cameraMode: 'orbit' })}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                state.autoRotate
                  ? 'border-[#d9a460]/60 bg-[#d9a460]/18 text-[#f7d9ab]'
                  : 'border-white/10 bg-white/4 text-[#cfc9be] hover:text-white'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Spin</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const entering = state.cameraMode === 'orbit';
                onPatch({
                  cameraMode: entering ? 'first-person' : 'orbit',
                  walkMode: entering,
                  autoRotate: false,
                  tourPlaying: false,
                });
              }}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                state.cameraMode !== 'orbit'
                  ? 'border-[#d9a460]/60 bg-[#d9a460]/18 text-[#f7d9ab]'
                  : 'border-white/10 bg-white/4 text-[#cfc9be] hover:text-white'
              }`}
            >
              <Footprints className="h-3.5 w-3.5" />
              <span>{state.cameraMode === 'orbit' ? 'Walk Inside' : 'Exit Walk'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTour}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                state.tourPlaying
                  ? 'bg-[#e6b370] text-[#14171c]'
                  : 'bg-[#d9a460] text-[#14171c] hover:bg-[#e7b676]'
              }`}
            >
              {state.tourPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause Tour</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Guided Tour</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tab 1: Tour & Plan Views */}
        {tab === 'tour' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {availableViewModes.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onPatch({
                        viewMode: mode,
                        walkMode: false,
                        cameraMode: 'orbit',
                        tourPlaying: false,
                      })
                    }
                    className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      state.viewMode === mode && state.cameraMode === 'orbit'
                        ? 'bg-[#d9a460] text-[#14171c]'
                        : 'bg-white/5 text-[#cfc9be] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {VIEW_PRESETS[mode].label}
                  </button>
                ))}
              </div>

              {/* 4-Mode Interactive Game Camera Selector */}
              <div className="flex flex-wrap items-center gap-1 rounded-md bg-white/4 p-0.5">
                {(
                  [
                    ['orbit', 'Orbit'],
                    ['first-person', '1st-Person'],
                    ['third-person', '3rd-Person'],
                    ['free-fly', 'Free-Fly'],
                  ] as Array<[CameraMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onPatch({
                        cameraMode: mode,
                        walkMode: mode !== 'orbit',
                        autoRotate: false,
                        tourPlaying: false,
                      })
                    }
                    className={`whitespace-nowrap shrink-0 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      state.cameraMode === mode
                        ? 'bg-[#d9a460]/25 text-[#f7d9ab] ring-1 ring-[#d9a460]/60'
                        : 'text-[#a3a098] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {state.cameraMode !== 'orbit' && stories === 2 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onWalkLevel(1)}
                    className="whitespace-nowrap shrink-0 rounded-md bg-white/8 px-2.5 py-1 text-[11px] font-medium text-[#f3f1ed] hover:bg-white/15"
                  >
                    Level 1
                  </button>
                  <button
                    type="button"
                    onClick={() => onWalkLevel(2)}
                    className="whitespace-nowrap shrink-0 rounded-md bg-white/8 px-2.5 py-1 text-[11px] font-medium text-[#f3f1ed] hover:bg-white/15"
                  >
                    Level 2
                  </button>
                </div>
              )}
            </div>

            {/* Horizontal scrollable room jump strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="shrink-0 pr-1 text-[11px] text-[#8d8a82]">Rooms:</span>
              {rooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => onSelectRoom(room.id)}
                  className={`whitespace-nowrap shrink-0 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    state.activeRoomId === room.id
                      ? 'border-[#d9a460]/70 bg-[#d9a460]/20 text-[#f7d9ab]'
                      : 'border-white/8 bg-transparent text-[#b8b4ac] hover:border-white/20 hover:text-white'
                  }`}
                >
                  {room.shortLabel}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tab 2: Lighting Controls */}
        {tab === 'lighting' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[auto_1fr_1fr_1fr]">
            <div className="flex flex-wrap items-center gap-1">
              {LIGHTING_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPreset(p.id)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    state.lightingPreset === p.id
                      ? 'bg-[#d9a460] text-[#14171c]'
                      : 'bg-white/5 text-[#cfc9be] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#a3a098]">Sun Rotation</span>
                <span className="font-mono-num text-[#f3f1ed]">{Math.round(state.sunAzimuth)}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={1}
                value={state.sunAzimuth}
                onChange={(e) => onPatch({ sunAzimuth: Number(e.target.value) })}
                className="studio-slider"
              />
            </label>

            <label className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#a3a098]">Sun Height</span>
                <span className="font-mono-num text-[#f3f1ed]">{Math.round(state.sunElevation)}°</span>
              </div>
              <input
                type="range"
                min={6}
                max={82}
                step={1}
                value={state.sunElevation}
                onChange={(e) => onPatch({ sunElevation: Number(e.target.value) })}
                className="studio-slider"
              />
            </label>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onPatch({ interiorLights: !state.interiorLights })}
                className={`flex h-8 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                  state.interiorLights
                    ? 'border-[#d9a460]/60 bg-[#d9a460]/18 text-[#f7d9ab]'
                    : 'border-white/12 bg-white/4 text-[#9b9a94]'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>{state.interiorLights ? 'On' : 'Off'}</span>
              </button>
              <label className="flex flex-1 flex-col gap-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#a3a098]">Interior</span>
                  <span className="font-mono-num text-[#f3f1ed]">
                    {Math.round(state.interiorDimmer * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={state.interiorDimmer}
                  onChange={(e) =>
                    onPatch({
                      interiorDimmer: Number(e.target.value),
                      interiorLights: Number(e.target.value) > 0,
                    })
                  }
                  className="studio-slider"
                />
              </label>
            </div>
          </div>
        )}

        {/* Tab 3: Rotation, Exploded Stack, Visibility Layers & Quality */}
        {tab === 'model' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
              <label className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#a3a098]">Orbit Angle</span>
                  <span className="font-mono-num text-[#f3f1ed]">{orbitAngleDeg}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  value={orbitAngleDeg}
                  onChange={(e) => onOrbitAngleChange(Number(e.target.value))}
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#a3a098]">Explode Floors</span>
                  <span className="font-mono-num text-[#f3f1ed]">
                    {Math.round(state.exploded * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={state.exploded}
                  onChange={(e) => onPatch({ exploded: Number(e.target.value) })}
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#a3a098]">Exposure</span>
                  <span className="font-mono-num text-[#f3f1ed]">
                    {state.exposure.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.45}
                  step={0.02}
                  value={state.exposure}
                  onChange={(e) => onPatch({ exposure: Number(e.target.value) })}
                  className="studio-slider"
                />
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['showNeighborhood', 'Area'],
                    ['showRoof', 'Roof'],
                    ['showGlazing', 'Glass'],
                    ['showFurniture', 'Furn.'],
                    ['showLabels', 'Labels'],
                  ] as const
                ).map(([key, lbl]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onPatch({ [key]: !state[key] })}
                    className={`flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      state[key]
                        ? 'border-[#d9a460]/60 bg-[#d9a460]/18 text-[#f7d9ab]'
                        : 'border-white/10 bg-white/4 text-[#9b9a94] hover:text-white'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                    <span>{lbl}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="pr-1 text-[11px] text-[#8d8a82]">Quality:</span>
                {(
                  [
                    ['auto', 'Auto'],
                    ['low', 'Low'],
                    ['medium', 'Medium'],
                    ['high', 'High'],
                    ['ultra', 'Ultra'],
                  ] as const
                ).map(([pref, label]) => (
                  <button
                    key={pref}
                    type="button"
                    onClick={() => onSelectQuality(pref)}
                    className={`whitespace-nowrap shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      state.qualityPreference === pref
                        ? 'border-[#d9a460]/70 bg-[#d9a460]/20 text-[#f7d9ab]'
                        : 'border-white/10 bg-white/4 text-[#b8b4ac] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPatch({ cinemaFx: !state.cinemaFx })}
                  className={`whitespace-nowrap shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    state.cinemaFx
                      ? 'border-[#d9a460]/70 bg-[#d9a460]/20 text-[#f7d9ab]'
                      : 'border-white/10 bg-white/4 text-[#b8b4ac] hover:text-white'
                  }`}
                >
                  Showroom FX: {state.cinemaFx ? 'On' : 'Off'}
                </button>
                {effectiveQualityTier === 'ultra' && (
                  <button
                    type="button"
                    onClick={() => onPatch({ dofEnabled: !state.dofEnabled })}
                    className={`whitespace-nowrap shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      state.dofEnabled
                        ? 'border-[#d9a460]/70 bg-[#d9a460]/20 text-[#f7d9ab]'
                        : 'border-white/10 bg-white/4 text-[#b8b4ac] hover:text-white'
                    }`}
                  >
                    DOF: {state.dofEnabled ? 'On' : 'Off'}
                  </button>
                )}
                <span className="text-[11px] text-[#8d8a82]">
                  {state.qualityPreference === 'auto'
                    ? `Auto · ${formatTierLabel(effectiveQualityTier)}`
                    : formatTierLabel(effectiveQualityTier)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
