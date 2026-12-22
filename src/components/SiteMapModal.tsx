/// <reference types="google.maps" />
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Crosshair,
  Globe,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { ArchitecturalBlueprint, BuildingStyle } from '../data/blueprintTypes';

interface SiteMapModalProps {
  initialCoords?: { lat: number; lng: number } | null;
  onClose: () => void;
  onGenerated: (bp: ArchitecturalBlueprint) => void;
}

const DEFAULT_COORDS = { lat: 34.0259, lng: -118.7798 }; // Malibu coast starting view (editable)

const STYLE_OPTIONS: Array<{ id: 'auto' | BuildingStyle; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'coastal-villa', label: 'Coastal' },
  { id: 'desert-courtyard', label: 'Desert' },
  { id: 'scandinavian-gable', label: 'Nordic' },
  { id: 'modern-pavilion', label: 'Modern' },
  { id: 'urban-loft', label: 'Urban' },
];

const QUICK_SITES: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'Malibu Bluff', lat: 34.0259, lng: -118.7798 },
  { label: 'Lake Como', lat: 45.9869, lng: 9.2618 },
  { label: 'Sedona Ridge', lat: 34.8697, lng: -111.761 },
  { label: 'Kyoto Hills', lat: 35.0116, lng: 135.7681 },
];

function MapCameraSync({
  target,
}: {
  target: { lat: number; lng: number; seq: number; zoom?: number } | null;
}) {
  const map = useMap();
  const lastSeqRef = useRef(0);

  useEffect(() => {
    if (!map || !target || target.seq === lastSeqRef.current) return;
    lastSeqRef.current = target.seq;
    map.panTo({ lat: target.lat, lng: target.lng });
    if (target.zoom) {
      map.setZoom(target.zoom);
    }
  }, [map, target]);

  return null;
}

function PlacesSearchBar({
  onSelectLocation,
}: {
  onSelectLocation: (lat: number, lng: number, label?: string) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 3) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    const requestKey = `${trimmed}::${retryTick}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setSearching(true);
      setSearchError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions ?? []);
          setSearching(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setSearching(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (/RESOURCE_EXHAUSTED|Quota|429/i.test(msg)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSearchError('Place search unavailable right now. Click the map or enter coordinates.');
          console.error('Autocomplete error:', err);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (!completed && lastFetchedKeyRef.current === requestKey) {
        lastFetchedKeyRef.current = null;
        setSearching(false);
      }
    };
  }, [placesLib, trimmed, retryTick]);

  const handlePick = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
      const loc = place.location;
      if (loc) {
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          onSelectRef.current(lat, lng, place.displayName ?? place.formattedAddress ?? undefined);
        }
      }
      setQuery('');
      setSuggestions([]);
      sessionTokenRef.current = null;
      lastFetchedKeyRef.current = null;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/RESOURCE_EXHAUSTED|Quota|429/i.test(msg)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError('Could not load that location. Click directly on the map instead.');
      console.error('Place fetchFields error:', err);
    }
  };

  return (
    <div className="relative flex-1">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#8d8a82]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search city, neighborhood, or plot address..."
          className="h-9 w-full rounded-lg border border-white/14 bg-[#1a1f26] pl-8 pr-8 text-xs text-white placeholder-[#7d7971] focus:border-[#d9a460] focus:outline-none"
        />
        {searching && (
          <Loader2 className="absolute right-2.5 h-3.5 w-3.5 animate-spin text-[#d9a460]" />
        )}
      </div>

      {searchError && (
        <div className="mt-1 flex items-center justify-between rounded-md bg-red-500/12 px-2.5 py-1 text-[11px] text-red-200">
          <span>{searchError}</span>
          <button
            type="button"
            onClick={() => {
              lastFetchedKeyRef.current = null;
              setRetryTick((t) => t + 1);
            }}
            className="ml-2 underline hover:text-white"
          >
            Retry
          </button>
        </div>
      )}

      {suggestions.length > 0 && (
        <ul className="absolute top-10 right-0 left-0 z-30 max-h-48 overflow-y-auto rounded-lg border border-white/14 bg-[#181c23] p-1 shadow-2xl">
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handlePick(s)}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#dfd9cf] hover:bg-[#d9a460]/18 hover:text-white"
                >
                  <MapPin className="h-3 w-3 shrink-0 text-[#d9a460]" />
                  <span className="truncate">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function SiteMapModal({
  initialCoords,
  onClose,
  onGenerated,
}: SiteMapModalProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const startPos = initialCoords ?? DEFAULT_COORDS;
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(startPos);
  const [latInput, setLatInput] = useState(startPos.lat.toFixed(5));
  const [lngInput, setLngInput] = useState(startPos.lng.toFixed(5));
  const [cameraTarget, setCameraTarget] = useState<{
    lat: number;
    lng: number;
    seq: number;
    zoom?: number;
  } | null>(null);
  const [mapType, setMapType] = useState<'hybrid' | 'roadmap' | 'satellite'>('hybrid');
  const [stylePref, setStylePref] = useState<'auto' | BuildingStyle>('auto');
  const [stories, setStories] = useState<'auto' | 1 | 2>('auto');
  const [poolPref, setPoolPref] = useState<'auto' | 'yes' | 'no'>('auto');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const movePin = useCallback((lat: number, lng: number, zoom?: number) => {
    const safeLat = Math.max(-90, Math.min(90, Math.round(lat * 100000) / 100000));
    const safeLng = Math.max(-180, Math.min(180, Math.round(lng * 100000) / 100000));
    setCoords({ lat: safeLat, lng: safeLng });
    setLatInput(safeLat.toFixed(5));
    setLngInput(safeLng.toFixed(5));
    setError(null);
    setCameraTarget((prev) => ({
      lat: safeLat,
      lng: safeLng,
      seq: (prev?.seq ?? 0) + 1,
      zoom,
    }));
  }, []);

  const handleMapClick = useCallback((ev: MapMouseEvent) => {
    const pt = ev.detail.latLng;
    if (!pt) return;
    const safeLat = Math.max(-90, Math.min(90, Math.round(pt.lat * 100000) / 100000));
    const safeLng = Math.max(-180, Math.min(180, Math.round(pt.lng * 100000) / 100000));
    setCoords({ lat: safeLat, lng: safeLng });
    setLatInput(safeLat.toFixed(5));
    setLngInput(safeLng.toFixed(5));
    setError(null);
  }, []);

  const handleApplyCoords = () => {
    const la = Number(latInput);
    const ln = Number(lngInput);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) {
      setError('Enter valid coordinates: Latitude (-90 to 90), Longitude (-180 to 180).');
      return;
    }
    movePin(la, ln, 16);
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setError('Location services are not available in this browser.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        movePin(pos.coords.latitude, pos.coords.longitude, 17);
      },
      () => {
        setLocating(false);
        setError('Could not read your device location. Click the map or enter coordinates.');
      },
      { timeout: 8000 }
    );
  };

  const handleDesignForSite = async (e: React.FormEvent) => {
    e.preventDefault();
    const la = Number(latInput);
    const ln = Number(lngInput);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) {
      setError('Please enter valid latitude and longitude coordinates.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/design-for-location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: la,
          lng: ln,
          style: stylePref === 'auto' ? undefined : stylePref,
          stories: stories === 'auto' ? undefined : stories,
          hasPool: poolPref === 'auto' ? undefined : poolPref === 'yes',
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (!res.ok) {
        throw new Error(data?.error || 'Could not design a residence for this site.');
      }
      if (!data?.blueprint) {
        throw new Error('The architect did not return a valid residence design.');
      }
      onGenerated(data.blueprint as ArchitecturalBlueprint);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Something went wrong while designing for this site.'
      );
    } finally {
      setLoading(false);
    }
  };

  const mapContent = (
    <div className="flex flex-col gap-3">
      {/* Search + Map Type + GPS Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {apiKey ? (
          <PlacesSearchBar onSelectLocation={(la, ln) => movePin(la, ln, 16)} />
        ) : (
          <div className="flex-1 text-xs text-[#9b9a94]">
            Enter exact site coordinates below to design a location-aware luxury residence.
          </div>
        )}

        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={locating}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/14 bg-white/5 px-2.5 text-xs font-medium text-[#e6e1d7] hover:bg-white/10"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d9a460]" />
          ) : (
            <Crosshair className="h-3.5 w-3.5 text-[#d9a460]" />
          )}
          <span>My Site</span>
        </button>

        {apiKey && (
          <div className="flex rounded-lg bg-white/6 p-0.5 text-[11px]">
            {(['hybrid', 'satellite', 'roadmap'] as const).map((mt) => (
              <button
                key={mt}
                type="button"
                onClick={() => setMapType(mt)}
                className={`rounded-md px-2 py-1 font-medium capitalize transition-colors ${
                  mapType === mt
                    ? 'bg-[#d9a460] text-[#14171c]'
                    : 'text-[#b8b4ac] hover:text-white'
                }`}
              >
                {mt === 'roadmap' ? 'Map' : mt}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Google Map Canvas (explicit height prevents CF2 collapse) */}
      {apiKey ? (
        <div className="relative h-[300px] w-full overflow-hidden rounded-xl border border-white/12 sm:h-[340px]">
          <GoogleMap
            defaultCenter={coords}
            defaultZoom={15}
            mapId="DEMO_MAP_ID"
            mapTypeId={mapType}
            gestureHandling="greedy"
            disableDefaultUI
            zoomControl
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={handleMapClick}
            style={{ width: '100%', height: '100%' }}
          >
            <MapCameraSync target={cameraTarget} />
            <AdvancedMarker position={coords} title="Selected Building Site">
              <Pin
                background="#d9a460"
                borderColor="#14171c"
                glyphColor="#14171c"
              />
            </AdvancedMarker>
          </GoogleMap>
          <div
            className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-md border border-white/12 px-2.5 py-1 text-[11px] text-[#f3f1ed]"
            style={{ backgroundColor: 'rgba(17, 20, 25, 0.88)' }}
          >
            <Compass className="h-3.5 w-3.5 text-[#d9a460]" />
            <span>Click anywhere on the map to move your site pin</span>
          </div>
        </div>
      ) : (
        <div className="flex h-[180px] flex-col items-center justify-center rounded-xl border border-white/12 bg-[#171b22] px-6 text-center">
          <Globe className="mb-2 h-6 w-6 text-[#d9a460]" />
          <p className="text-sm font-medium text-white">Map Preview Unavailable</p>
          <p className="mt-1 text-xs text-[#9b9a94]">
            Add a Google Maps API key in Secrets to view the interactive satellite map, or type coordinates directly below.
          </p>
        </div>
      )}

      {/* Exact Coordinate Inputs + Quick Locations */}
      <div className="flex flex-wrap items-end justify-between gap-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[#9b9a94]">Latitude</span>
            <input
              type="text"
              inputMode="decimal"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
              className="font-mono-num h-8 w-[124px] rounded-lg border border-white/14 bg-[#1a1f26] px-2.5 text-xs text-white focus:border-[#d9a460] focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[#9b9a94]">Longitude</span>
            <input
              type="text"
              inputMode="decimal"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
              className="font-mono-num h-8 w-[124px] rounded-lg border border-white/14 bg-[#1a1f26] px-2.5 text-xs text-white focus:border-[#d9a460] focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={handleApplyCoords}
            className="h-8 rounded-lg border border-white/14 bg-white/6 px-3 text-xs font-medium text-[#e6e1d7] hover:bg-white/12"
          >
            Pin Coords
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {QUICK_SITES.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => movePin(s.lat, s.lng, 15)}
              className="rounded-md border border-white/10 bg-white/4 px-2 py-1 text-[11px] text-[#cfc9be] hover:border-[#d9a460]/60 hover:text-white"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Luxury Design Brief Form */}
      <form onSubmit={handleDesignForSite} className="flex flex-col gap-3 border-t border-white/8 pt-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[#9b9a94]">Style</span>
            <div className="flex flex-wrap rounded-lg bg-white/6 p-0.5">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStylePref(opt.id)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    stylePref === opt.id
                      ? 'bg-[#d9a460] text-[#14171c]'
                      : 'text-[#b8b4ac] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[#9b9a94]">Floors</span>
            <div className="flex rounded-lg bg-white/6 p-0.5">
              {(['auto', 1, 2] as const).map((opt) => (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={() => setStories(opt)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    stories === opt
                      ? 'bg-[#d9a460] text-[#14171c]'
                      : 'text-[#b8b4ac] hover:text-white'
                  }`}
                >
                  {opt === 'auto' ? 'Auto' : opt}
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
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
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

        <input
          type="text"
          maxLength={320}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional architectural brief (e.g. Infinity pool facing sunset, cantilevered primary suite, limestone terrace)"
          className="h-9 w-full rounded-lg border border-white/12 bg-[#1a1f26] px-3 text-xs text-white placeholder-[#78756e] focus:border-[#d9a460] focus:outline-none"
        />

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-400/35 bg-red-500/12 px-3 py-2 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <span className="font-mono-num text-[11px] text-[#9b9a94]">
            Pin: {coords.lat.toFixed(5)}°, {coords.lng.toFixed(5)}°
          </span>
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-2 rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] transition-colors hover:bg-[#ebb875] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Analyzing Site &amp; Designing...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Design Luxury Home for Site</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Place Coordinates on Real-World Map"
    >
      <div
        className="max-h-[94vh] w-full max-w-[820px] overflow-y-auto rounded-2xl border border-white/12 p-5 text-[#f3f1ed] shadow-2xl"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.98)' }}
      >
        <div className="mb-3.5 flex items-start justify-between gap-3 border-b border-white/8 pb-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Site Coordinates &amp; Real-World Map
            </h2>
            <p className="mt-0.5 text-xs text-[#a8a49c]">
              Place a pin or enter exact coordinates to design a bespoke residence placed directly on that location&apos;s satellite parcel.
            </p>
            <p className="mt-1 text-[11px] text-[#8d8a82]">
              The 3D viewport uses open attribution-based imagery (no key needed). The interactive Google Maps picker is subject to Google Maps Platform monthly free usage caps rather than unlimited lifetime free access.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close site map"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9b9a94] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {apiKey ? (
          <APIProvider apiKey={apiKey} language="en">
            {mapContent}
          </APIProvider>
        ) : (
          mapContent
        )}
      </div>
    </div>
  );
}
