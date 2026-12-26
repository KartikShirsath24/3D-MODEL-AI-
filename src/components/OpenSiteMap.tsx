import { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCw } from 'lucide-react';
import type { SitePlacement } from '../data/buildingData';

interface OpenSiteMapProps {
  center: { lat: number; lng: number };
  zoom: number;
  layer: 'satellite' | 'streets';
  placement: SitePlacement;
  footprintWidthM: number;
  footprintDepthM: number;
  onCenterChange: (lat: number, lng: number) => void;
  onZoomChange: (zoom: number) => void;
  onPlacementChange: (patch: Partial<SitePlacement>) => void;
}

const TILE_PX = 256;

function latLngToWorldPx(lat: number, lng: number, zoom: number) {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const scale = TILE_PX * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldPxToLatLng(wx: number, wy: number, zoom: number) {
  const scale = TILE_PX * Math.pow(2, zoom);
  const lng = (wx / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    lat: Math.max(-85, Math.min(85, Math.round(lat * 100000) / 100000)),
    lng: Math.max(-180, Math.min(180, Math.round(((((lng + 180) % 360) + 360) % 360 - 180) * 100000) / 100000)),
  };
}

function metersPerPxAtLat(lat: number, zoom: number): number {
  const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return (156543.03392 * Math.cos(rad)) / Math.pow(2, zoom);
}

type DragState =
  | { kind: 'pan'; startX: number; startY: number; startWx: number; startWy: number; moved: boolean }
  | { kind: 'move-house'; startX: number; startY: number; origOffX: number; origOffZ: number }
  | { kind: 'rotate'; houseScreenX: number; houseScreenY: number }
  | { kind: 'scale'; houseScreenX: number; houseScreenY: number; startDist: number; origScale: number };

export function OpenSiteMap({
  center,
  zoom,
  layer,
  placement,
  footprintWidthM,
  footprintDepthM,
  onCenterChange,
  onZoomChange,
  onPlacementChange,
}: OpenSiteMapProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 720, h: 340 });
  const [dragMode, setDragMode] = useState<DragState['kind'] | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [failedTiles, setFailedTiles] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reset fallback tracking when switching layer
  useEffect(() => {
    setFailedTiles(new Set());
  }, [layer]);

  const mpp = metersPerPxAtLat(center.lat, zoom);
  const centerWorld = latLngToWorldPx(center.lat, center.lng, zoom);
  const pinWorld = latLngToWorldPx(placement.lat, placement.lng, zoom);

  // Pin position in container CSS pixels
  const pinScreenX = size.w / 2 + (pinWorld.x - centerWorld.x);
  const pinScreenY = size.h / 2 + (pinWorld.y - centerWorld.y);

  // House center in container CSS pixels (offset in meters from pin: +X East, +Z South)
  const houseScreenX = pinScreenX + placement.offsetXM / mpp;
  const houseScreenY = pinScreenY + placement.offsetZM / mpp;

  // Scaled footprint size in screen pixels (with minimum grabbable floor when zoomed out)
  const realWpx = (footprintWidthM * placement.scale) / mpp;
  const realDpx = (footprintDepthM * placement.scale) / mpp;
  const drawWpx = Math.max(30, realWpx);
  const drawDpx = Math.max(22, realDpx);
  const isTinyScale = realWpx < 28;

  // Compute visible slippy tile indices
  const maxTileIdx = Math.pow(2, zoom) - 1;
  const topLeftWx = centerWorld.x - size.w / 2;
  const topLeftWy = centerWorld.y - size.h / 2;
  const minTx = Math.floor(topLeftWx / TILE_PX) - 0;
  const maxTx = Math.floor((topLeftWx + size.w) / TILE_PX);
  const minTy = Math.max(0, Math.floor(topLeftWy / TILE_PX));
  const maxTy = Math.min(maxTileIdx, Math.floor((topLeftWy + size.h) / TILE_PX));

  const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
  const nTiles = Math.pow(2, zoom);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const wrappedX = ((tx % nTiles) + nTiles) % nTiles;
      const key = `${layer}-${zoom}-${wrappedX}-${ty}`;
      const effectiveLayer =
        layer === 'satellite' && (zoom > 18 || failedTiles.has(key)) ? 'sentinel' : layer;
      const effZ = effectiveLayer === 'sentinel' ? Math.min(zoom, 14) : zoom;
      const effUrl =
        effectiveLayer === 'sentinel' && zoom > 14
          ? `/api/site-tile?layer=streets&z=${zoom}&x=${wrappedX}&y=${ty}`
          : `/api/site-tile?layer=${effectiveLayer}&z=${effZ}&x=${wrappedX}&y=${ty}`;
      tiles.push({
        key,
        url: effUrl,
        left: tx * TILE_PX - topLeftWx,
        top: ty * TILE_PX - topLeftWy,
      });
    }
  }

  const handleMapPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      startWx: centerWorld.x,
      startWy: centerWorld.y,
      moved: false,
    };
    setDragMode('pan');
  };

  const handleHousePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'move-house',
      startX: e.clientX,
      startY: e.clientY,
      origOffX: placement.offsetXM,
      origOffZ: placement.offsetZM,
    };
    setDragMode('move-house');
  };

  const handleRotatePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'rotate',
      houseScreenX,
      houseScreenY,
    };
    setDragMode('rotate');
  };

  const handleScalePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    dragRef.current = {
      kind: 'scale',
      houseScreenX,
      houseScreenY,
      startDist: Math.max(12, Math.hypot(lx - houseScreenX, ly - houseScreenY)),
      origScale: placement.scale,
    };
    setDragMode('scale');
  };

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d) return;

      if (d.kind === 'pan') {
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (Math.hypot(dx, dy) > 4) d.moved = true;
        if (d.moved) {
          const next = worldPxToLatLng(d.startWx - dx, d.startWy - dy, zoom);
          onCenterChange(next.lat, next.lng);
        }
      } else if (d.kind === 'move-house') {
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        const nextOffX = Math.max(-140, Math.min(140, Math.round((d.origOffX + dx * mpp) * 10) / 10));
        const nextOffZ = Math.max(-140, Math.min(140, Math.round((d.origOffZ + dy * mpp) * 10) / 10));
        onPlacementChange({ offsetXM: nextOffX, offsetZM: nextOffZ });
      } else if (d.kind === 'rotate') {
        const rect = boxRef.current?.getBoundingClientRect();
        if (!rect) return;
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        // 0 deg points straight North (-Y)
        const angle = (Math.atan2(lx - d.houseScreenX, -(ly - d.houseScreenY)) * 180) / Math.PI;
        const norm = Math.round(((angle % 360) + 360) % 360);
        onPlacementChange({ rotationDeg: norm });
      } else if (d.kind === 'scale') {
        const rect = boxRef.current?.getBoundingClientRect();
        if (!rect) return;
        const lx = e.clientX - rect.left;
        const ly = e.clientY - rect.top;
        const curDist = Math.max(8, Math.hypot(lx - d.houseScreenX, ly - d.houseScreenY));
        const nextScale = Math.max(0.5, Math.min(2.0, Math.round((d.origScale * (curDist / d.startDist)) * 100) / 100));
        onPlacementChange({ scale: nextScale });
      }
    },
    [mpp, onCenterChange, onPlacementChange, zoom]
  );

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDragMode(null);
    if (d && d.kind === 'pan' && !d.moved) {
      // Clean click on map sets exact pin position & centers house on it
      const rect = boxRef.current?.getBoundingClientRect();
      if (!rect) return;
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      const clicked = worldPxToLatLng(topLeftWx + lx, topLeftWy + ly, zoom);
      onPlacementChange({ lat: clicked.lat, lng: clicked.lng, offsetXM: 0, offsetZM: 0 });
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1 : -1;
    const nextZoom = Math.max(3, Math.min(18, zoom + delta));
    if (nextZoom !== zoom) {
      onZoomChange(nextZoom);
    }
  };

  const handleTileError = (key: string) => {
    setFailedTiles((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  // Dynamic scale bar length in meters
  const scaleBarTargetPx = 72;
  const rawMeters = scaleBarTargetPx * mpp;
  const niceSteps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const scaleMeters = niceSteps.find((s) => s >= rawMeters * 0.7) ?? 10000;
  const scalePx = Math.max(32, Math.min(120, scaleMeters / mpp));

  return (
    <div
      ref={boxRef}
      onPointerDown={handleMapPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      className="relative h-[320px] w-full overflow-hidden rounded-xl border border-white/14 bg-[#262d34] select-none touch-none sm:h-[370px]"
      style={{
        cursor:
          dragMode === 'pan'
            ? 'grabbing'
            : dragMode === 'move-house'
              ? 'grabbing'
              : dragMode === 'rotate'
                ? 'crosshair'
                : 'crosshair',
      }}
    >
      {/* Slippy tile mosaic */}
      <div className="pointer-events-none absolute inset-0">
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            onError={() => handleTileError(t.key)}
            className="absolute block h-[256px] w-[256px]"
            style={{
              left: `${t.left}px`,
              top: `${t.top}px`,
            }}
          />
        ))}
      </div>

      {/* Subtle pin crosshair at exact (lat, lng) */}
      <div
        className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${pinScreenX}px`, top: `${pinScreenY}px` }}
      >
        <div className="h-full w-full rounded-full border-2 border-[#d9a460] bg-[#111419]/60" />
        <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#d9a460]" />
      </div>

      {/* Interactive Draggable / Rotatable / Scalable House Footprint Overlay */}
      <div
        onPointerDown={handleHousePointerDown}
        title="Drag to position house on your plot"
        className="absolute z-10 flex items-center justify-center rounded-[2px] border-2 border-[#d9a460] bg-[#d9a460]/30 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
        style={{
          left: `${houseScreenX}px`,
          top: `${houseScreenY}px`,
          width: `${drawWpx}px`,
          height: `${drawDpx}px`,
          transform: `translate(-50%, -50%) rotate(${placement.rotationDeg}deg)`,
          cursor: dragMode === 'move-house' ? 'grabbing' : 'grab',
        }}
      >
        {/* Front Entry Arrow pointing North (0°) relative to house */}
        <div className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2">
          <div className="h-0 w-0 border-x-[6px] border-b-[9px] border-x-transparent border-b-[#f7d9ab]" />
        </div>

        {/* Center label when big enough */}
        {!isTinyScale && drawWpx > 54 && (
          <span
            className="pointer-events-none rounded bg-[#111419]/75 px-1 py-0.5 font-mono-num text-[9px] font-semibold text-[#f7d9ab]"
            style={{ transform: `rotate(${-placement.rotationDeg}deg)` }}
          >
            {(footprintWidthM * placement.scale).toFixed(0)}×{(footprintDepthM * placement.scale).toFixed(0)}m
          </span>
        )}

        {/* Rotation Handle Stem + Knob */}
        <div className="pointer-events-none absolute -top-8 left-1/2 h-5 w-[2px] -translate-x-1/2 bg-[#d9a460]" />
        <button
          type="button"
          onPointerDown={handleRotatePointerDown}
          title="Drag to rotate house direction"
          aria-label="Rotate house footprint"
          className="absolute -top-11 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full border border-[#14171c] bg-[#f7d9ab] text-[#14171c] shadow-md hover:bg-white"
          style={{ cursor: 'grab' }}
        >
          <RotateCw className="h-2.5 w-2.5" />
        </button>

        {/* Bottom-right Scale Handle */}
        <button
          type="button"
          onPointerDown={handleScalePointerDown}
          title="Drag corner to scale house footprint"
          aria-label="Scale house footprint"
          className="absolute -right-2 -bottom-2 h-4 w-4 rounded-sm border border-[#14171c] bg-[#d9a460] shadow-md hover:bg-[#f7d9ab]"
          style={{ cursor: 'nwse-resize' }}
        />
      </div>

      {/* Zoom controls */}
      <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onZoomChange(Math.min(18, zoom + 1));
          }}
          aria-label="Zoom in"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-[#111419]/92 text-white hover:bg-[#1c222b]"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onZoomChange(Math.max(3, zoom - 1));
          }}
          aria-label="Zoom out"
          className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-[#111419]/92 text-white hover:bg-[#1c222b]"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Helpful hint & zoom indicator */}
      <div
        className="pointer-events-none absolute bottom-2.5 left-2.5 z-20 flex items-center gap-2 rounded-md border border-white/12 px-2.5 py-1 text-[10px] text-[#f3f1ed]"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.88)' }}
      >
        <span>Click map to pin</span>
        <span className="text-[#d9a460]">·</span>
        <span>Drag box to align</span>
        <span className="text-[#d9a460]">·</span>
        <span>Top handle rotates</span>
        <span className="text-[#d9a460]">·</span>
        <span>Corner scales</span>
      </div>

      {/* Scale Bar + Attribution */}
      <div className="pointer-events-none absolute right-2.5 bottom-2.5 z-20 flex flex-col items-end gap-1">
        <div
          className="flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono-num text-[9px] text-[#e8e3da]"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.84)' }}
        >
          <span
            className="inline-block h-[2px] bg-[#d9a460]"
            style={{ width: `${scalePx}px` }}
          />
          <span>{scaleMeters >= 1000 ? `${scaleMeters / 1000} km` : `${scaleMeters} m`}</span>
        </div>
        <span
          className="rounded px-1.5 py-0.5 text-[9px] text-[#cfc9be]"
          style={{ backgroundColor: 'rgba(17, 20, 25, 0.8)' }}
        >
          {layer === 'streets'
            ? '© OpenStreetMap contributors'
            : 'Imagery © Esri, Maxar, Earthstar Geographics'}
        </span>
      </div>
    </div>
  );
}
