import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { RoomDefinition } from '../data/buildingData';
import type { CadWallSegment } from '../data/blueprintTypes';
import type { CameraTrackerPose } from '../scene/viewer';

interface FloorplanMiniMapProps {
  rooms: RoomDefinition[];
  level1Area: number;
  level2Area: number;
  stories: 1 | 2;
  isCustomPlan?: boolean;
  cadWalls?: CadWallSegment[];
  activeRoomId: string | null;
  cameraPose: CameraTrackerPose;
  onSelectRoom: (roomId: string) => void;
  onClose: () => void;
}

const VB_W = 280;
const VB_H = 184;

export function FloorplanMiniMap({
  rooms,
  level1Area,
  level2Area,
  stories,
  isCustomPlan = false,
  cadWalls,
  activeRoomId,
  cameraPose,
  onSelectRoom,
  onClose,
}: FloorplanMiniMapProps) {
  const [planLevel, setPlanLevel] = useState<1 | 2>(
    stories === 1 ? 1 : cameraPose.level
  );

  useEffect(() => {
    if (stories === 1 && planLevel !== 1) {
      setPlanLevel(1);
    }
  }, [stories, planLevel]);

  useEffect(() => {
    const active = rooms.find((r) => r.id === activeRoomId);
    if (active && (active.level === 1 || active.level === 2)) {
      setPlanLevel(stories === 1 ? 1 : active.level);
    }
  }, [activeRoomId, rooms, stories]);

  const effectiveLevel: 1 | 2 = stories === 1 ? 1 : planLevel;
  const levelRooms = useMemo(
    () => rooms.filter((r) => r.level === effectiveLevel && r.planRect),
    [rooms, effectiveLevel]
  );

  const bounds = useMemo(() => {
    if (!isCustomPlan) {
      return { xMin: -9.6, xMax: 8.8, zMin: -5.6, zMax: 6.4 };
    }
    const allRects = rooms.filter((r) => r.planRect).map((r) => r.planRect!);
    if (allRects.length === 0) {
      return { xMin: -9.6, xMax: 8.8, zMin: -5.6, zMax: 6.4 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x1, z1, x2, z2] of allRects) {
      minX = Math.min(minX, x1, x2);
      maxX = Math.max(maxX, x1, x2);
      minZ = Math.min(minZ, z1, z2);
      maxZ = Math.max(maxZ, z1, z2);
    }
    const padX = Math.max(1.4, (maxX - minX) * 0.14);
    const padZ = Math.max(1.4, (maxZ - minZ) * 0.18);
    return {
      xMin: minX - padX,
      xMax: maxX + padX,
      zMin: minZ - padZ,
      zMax: maxZ + padZ + 0.8,
    };
  }, [rooms, isCustomPlan]);

  const customSlabRect = useMemo(() => {
    if (!isCustomPlan || levelRooms.length === 0) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const r of levelRooms) {
      const [x1, z1, x2, z2] = r.planRect!;
      minX = Math.min(minX, x1, x2);
      maxX = Math.max(maxX, x1, x2);
      minZ = Math.min(minZ, z1, z2);
      maxZ = Math.max(maxZ, z1, z2);
    }
    return [minX, minZ, maxX, maxZ] as const;
  }, [isCustomPlan, levelRooms]);

  const toSvgX = (wx: number) => ((wx - bounds.xMin) / (bounds.xMax - bounds.xMin)) * VB_W;
  const toSvgY = (wz: number) => ((wz - bounds.zMin) / (bounds.zMax - bounds.zMin)) * VB_H;

  const camX = toSvgX(cameraPose.x);
  const camY = toSvgY(cameraPose.z);
  const inBounds = camX > -20 && camX < VB_W + 20 && camY > -20 && camY < VB_H + 20;
  const coneDeg = (cameraPose.yaw * 180) / Math.PI;

  return (
    <aside
      aria-label="Interactive architectural floor plan"
      className="fixed top-16 right-4 z-20 w-[304px] rounded-xl border border-white/12 p-3 text-[#f3f1ed] shadow-2xl"
      style={{ backgroundColor: 'rgba(17, 20, 25, 0.94)' }}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-white/6 p-0.5">
          <button
            type="button"
            onClick={() => setPlanLevel(1)}
            className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
              effectiveLevel === 1
                ? 'bg-[#d9a460] text-[#14171c]'
                : 'text-[#b6b4ae] hover:text-white'
            }`}
          >
            Level 1
          </button>
          {stories === 2 && (
            <button
              type="button"
              onClick={() => setPlanLevel(2)}
              className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                effectiveLevel === 2
                  ? 'bg-[#d9a460] text-[#14171c]'
                  : 'text-[#b6b4ae] hover:text-white'
              }`}
            >
              Level 2
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono-num text-[10px] text-[#9b9a94]">
            {effectiveLevel === 1 ? `${level1Area} m²` : `${level2Area} m²`}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close floor plan"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[#9b9a94] hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-white/10 bg-[#181c22]">
        <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="block w-full h-auto">
          {/* Outer architectural slab outline */}
          {isCustomPlan ? (
            customSlabRect && (
              <rect
                x={toSvgX(customSlabRect[0])}
                y={toSvgY(customSlabRect[1])}
                width={toSvgX(customSlabRect[2]) - toSvgX(customSlabRect[0])}
                height={toSvgY(customSlabRect[3]) - toSvgY(customSlabRect[1])}
                fill="#21262e"
                stroke="rgba(243,241,237,0.35)"
                strokeWidth="1.5"
              />
            )
          ) : effectiveLevel === 1 ? (
            <rect
              x={toSvgX(-7.5)}
              y={toSvgY(-4.6)}
              width={toSvgX(7.5) - toSvgX(-7.5)}
              height={toSvgY(4.6) - toSvgY(-4.6)}
              fill="#21262e"
              stroke="rgba(243,241,237,0.35)"
              strokeWidth="1.5"
            />
          ) : (
            <g>
              <rect
                x={toSvgX(-8.4)}
                y={toSvgY(-4.6)}
                width={toSvgX(7.5) - toSvgX(-8.4)}
                height={toSvgY(5.2) - toSvgY(-4.6)}
                fill="#181c22"
                stroke="rgba(243,241,237,0.3)"
                strokeWidth="1.2"
                strokeDasharray="3 2"
              />
              {/* Highlight atrium void */}
              <rect
                x={toSvgX(-1.6)}
                y={toSvgY(0.6)}
                width={toSvgX(2.8) - toSvgX(-1.6)}
                height={toSvgY(4.3) - toSvgY(0.6)}
                fill="#111419"
                stroke="rgba(217,164,96,0.28)"
                strokeWidth="1"
              />
              <text
                x={(toSvgX(-1.6) + toSvgX(2.8)) / 2}
                y={(toSvgY(0.6) + toSvgY(4.3)) / 2 + 3}
                textAnchor="middle"
                fill="rgba(243,241,237,0.32)"
                fontSize="8"
              >
                Void
              </text>
            </g>
          )}

          {/* Clickable rooms */}
          {levelRooms.map((room) => {
            const [x1, z1, x2, z2] = room.planRect!;
            const rx = toSvgX(Math.min(x1, x2));
            const ry = toSvgY(Math.min(z1, z2));
            const rw = Math.abs(toSvgX(x2) - toSvgX(x1));
            const rh = Math.abs(toSvgY(z2) - toSvgY(z1));
            const active = activeRoomId === room.id;

            return (
              <g
                key={room.id}
                className="cursor-pointer"
                onClick={() => onSelectRoom(room.id)}
              >
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={active ? 'rgba(217, 164, 96, 0.28)' : 'rgba(255,255,255,0.03)'}
                  stroke={active ? '#d9a460' : 'rgba(243,241,237,0.28)'}
                  strokeWidth={active ? 1.5 : 0.9}
                  className="transition-colors hover:fill-white/10"
                />
                <text
                  x={rx + rw / 2}
                  y={ry + rh / 2 + 2.5}
                  textAnchor="middle"
                  fill={active ? '#f7d9ab' : '#cfc9be'}
                  fontSize="8.2"
                  fontWeight={active ? 600 : 500}
                >
                  {room.shortLabel}
                </text>
              </g>
            );
          })}

          {/* Exact CAD wall overlay when imported from DXF/SVG */}
          {cadWalls &&
            cadWalls
              .filter((w) => (w.level ?? 1) === effectiveLevel)
              .map((w, idx) => (
                <line
                  key={`cadw-${idx}`}
                  x1={toSvgX(w.x1)}
                  y1={toSvgY(w.z1)}
                  x2={toSvgX(w.x2)}
                  y2={toSvgY(w.z2)}
                  stroke="rgba(247,217,171,0.75)"
                  strokeWidth={w.thickness && w.thickness >= 0.2 ? 1.8 : 1.0}
                  strokeLinecap="square"
                />
              ))}

          {/* South terrace indicator */}
          <text
            x={VB_W / 2}
            y={VB_H - 6}
            textAnchor="middle"
            fill="rgba(243,241,237,0.36)"
            fontSize="7.2"
          >
            {isCustomPlan ? 'South Terrace & Entry' : 'South Terrace & Pool'}
          </text>

          {/* Live camera position & view cone */}
          {inBounds && (
            <g transform={`translate(${camX}, ${camY}) rotate(${coneDeg})`}>
              <polygon
                points="0,0 -11,-22 11,-22"
                fill="rgba(217, 164, 96, 0.22)"
              />
              <circle r="3.4" fill="#d9a460" stroke="#111419" strokeWidth="1.2" />
            </g>
          )}
        </svg>
      </div>

      <p className="mt-2 text-[11px] text-[#9b9a94]">
        Click any room on the plan to glide straight inside.
      </p>
    </aside>
  );
}
