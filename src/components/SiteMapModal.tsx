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
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { SitePlacement } from '../data/buildingData';
import type { ArchitecturalBlueprint, BuildingStyle } from '../data/blueprintTypes';
import { OpenSiteMap } from './OpenSiteMap';

interface SiteMapModalProps {
  initialPlacement?: SitePlacement | null;
  initialCoords?: { lat: number; lng: number } | null;
  buildingName: string;
  footprintWidthM: number;
  footprintDepthM: number;
  onClose: () => void;
  onPlaceHouse: (placement: SitePlacement, groundMode: 'satellite' | 'streets') => void;
  onClearPlacement?: () => void;
  onGenerated: (bp: ArchitecturalBlueprint) => void;
}

const DEFAULT_COORDS = { lat: 34.0259, lng: -118.7798 };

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

/** Extracts (lat, lng) from raw paste strings or Google Maps URLs containing @lat,lng */
function parseLatLngPaste(raw: string): { lat: number; lng: number } | null {
  const s = raw.trim();
  const urlMatch = s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (urlMatch) {
    const la = Number(urlMatch[1]);
    const ln = Number(urlMatch[2]);
    if (Number.isFinite(la) && Number.isFinite(ln) && la >= -90 && la <= 90 && ln >= -180 && ln <= 180) {
      return { lat: la, lng: ln };
    }
  }
  const pairMatch = s.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (pairMatch) {
    const la = Number(pairMatch[1]);
    const ln = Number(pairMatch[2]);
    if (Number.isFinite(la) && Number.isFinite(ln) && la >= -90 && la <= 90 && ln >= -180 && ln <= 180) {
      return { lat: la, lng: ln };
    }
  }
  return null;
}

function roundCoord(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(v * 100000) / 100000));
}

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

/** Zero-quota address search backed by cached /api/geocode-search (Nominatim) */
function OpenAddressSearchBar({
  onSelectLocation,
}: {
  onSelectLocation: (lat: number, lng: number, label: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ label: string; lat: number; lng: number }>>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [emptySearched, setEmptySearched] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLatLngPaste(query);
    if (parsed) {
      onSelectLocation(parsed.lat, parsed.lng, `${parsed.lat.toFixed(4)}°, ${parsed.lng.toFixed(4)}°`);
      setQuery('');
      setResults([]);
      setSearchError(null);
      setEmptySearched(false);
      return;
    }
    if (results.length > 0) {
      const first = results[0];
      onSelectLocation(first.lat, first.lng, first.label);
      setQuery('');
      setResults([]);
    }
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3 || parseLatLngPaste(trimmed)) {
      setResults([]);
      setSearchError(null);
      setEmptySearched(false);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      setEmptySearched(false);
      try {
        const res = await fetch(`/api/geocode-search?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setResults([]);
          setSearchError(data?.error || 'Could not search address right now.');
        } else {
          const list = Array.isArray(data?.results) ? data.results : [];
          setResults(list);
          setEmptySearched(list.length === 0);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setSearchError('Search offline. Click the map or paste coordinates.');
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 360);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <form onSubmit={handleSubmit} className="relative min-w-[200px] flex-1">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#8d8a82]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search address, city, or paste lat, lng / map link..."
          className="h-9 w-full rounded-lg border border-white/14 bg-[#1a1f26] pl-8 pr-8 text-xs text-white placeholder-[#7d7971] focus:border-[#d9a460] focus:outline-none"
        />
        {searching && (
          <Loader2 className="absolute right-2.5 h-3.5 w-3.5 animate-spin text-[#d9a460]" />
        )}
      </div>

      {searchError && (
        <div className="mt-1 rounded-md bg-red-500/12 px-2.5 py-1 text-[11px] text-red-200">
          {searchError}
        </div>
      )}

      {emptySearched && !searching && !searchError && (
        <div className="absolute top-10 right-0 left-0 z-30 rounded-lg border border-white/14 bg-[#181c23] px-3 py-2 text-[11px] text-[#a8a49c] shadow-2xl">
          No matching address found. Try a broader city name, click the map, or paste coordinates.
        </div>
      )}

      {results.length > 0 && (
        <ul className="absolute top-10 right-0 left-0 z-30 max-h-48 overflow-y-auto rounded-lg border border-white/14 bg-[#181c23] p-1 shadow-2xl">
          {results.map((r) => (
            <li key={`${r.lat}:${r.lng}:${r.label}`}>
              <button
                type="button"
                onClick={() => {
                  onSelectLocation(r.lat, r.lng, r.label);
                  setQuery('');
                  setResults([]);
                  setEmptySearched(false);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#dfd9cf] hover:bg-[#d9a460]/18 hover:text-white"
              >
                <MapPin className="h-3 w-3 shrink-0 text-[#d9a460]" />
                <span className="truncate">{r.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

/** Optional Google Places API (New) autocomplete when user selects Google Maps provider */
function GooglePlacesSearchBar({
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
  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  useEffect(() => {
    const trimmed = query.trim();
    if (!placesLib || trimmed.length < 3 || parseLatLngPaste(trimmed)) {
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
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
          setSuggestions(res.suggestions ?? []);
          setSearching(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setSuggestions([]);
          setSearching(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (/RESOURCE_EXHAUSTED|Quota|429/i.test(msg)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSearchError('Google search unavailable right now. Switch to Open Satellite or click the map.');
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query]);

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
    } catch {
      setSearchError('Could not load that location.');
    }
  };

  return (
    <div className="relative min-w-[200px] flex-1">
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
        <div className="mt-1 rounded-md bg-red-500/12 px-2.5 py-1 text-[11px] text-red-200">
          {searchError}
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
  initialPlacement,
  initialCoords,
  buildingName,
  footprintWidthM,
  footprintDepthM,
  onClose,
  onPlaceHouse,
  onClearPlacement,
  onGenerated,
}: SiteMapModalProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const startPos = initialPlacement
    ? { lat: initialPlacement.lat, lng: initialPlacement.lng }
    : initialCoords ?? DEFAULT_COORDS;

  // Always default to zero-quota Open Satellite map so placement works immediately without any key or billing cap
  const [provider, setProvider] = useState<'open' | 'google'>('open');
  const [openLayer, setOpenLayer] = useState<'satellite' | 'streets'>('satellite');
  const [googleMapType, setGoogleMapType] = useState<'hybrid' | 'satellite' | 'roadmap'>('hybrid');

  const [placement, setPlacement] = useState<SitePlacement>(() => ({
    lat: startPos.lat,
    lng: startPos.lng,
    offsetXM: initialPlacement?.offsetXM ?? 0,
    offsetZM: initialPlacement?.offsetZM ?? 0,
    rotationDeg: initialPlacement?.rotationDeg ?? 0,
    scale: initialPlacement?.scale ?? 1,
    label: initialPlacement?.label,
  }));

  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>(startPos);
  const [zoom, setZoom] = useState(17);
  const [latInput, setLatInput] = useState(startPos.lat.toFixed(5));
  const [lngInput, setLngInput] = useState(startPos.lng.toFixed(5));
  const [cameraTarget, setCameraTarget] = useState<{
    lat: number;
    lng: number;
    seq: number;
    zoom?: number;
  } | null>(null);

  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opt-in collapsible AI redesign panel (never triggered by default!)
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [stylePref, setStylePref] = useState<'auto' | BuildingStyle>('auto');
  const [stories, setStories] = useState<'auto' | 1 | 2>('auto');
  const [poolPref, setPoolPref] = useState<'auto' | 'yes' | 'no'>('auto');
  const [notes, setNotes] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const patchPlacement = useCallback((patch: Partial<SitePlacement>) => {
    setPlacement((prev) => {
      const next = { ...prev, ...patch };
      if (typeof patch.lat === 'number') setLatInput(patch.lat.toFixed(5));
      if (typeof patch.lng === 'number') setLngInput(patch.lng.toFixed(5));
      return next;
    });
    setError(null);
  }, []);

  const movePin = useCallback((lat: number, lng: number, targetZoom = 17, label?: string) => {
    const safeLat = roundCoord(lat, -85, 85);
    const safeLng = roundCoord(lng, -180, 180);
    setPlacement((prev) => ({
      ...prev,
      lat: safeLat,
      lng: safeLng,
      offsetXM: 0,
      offsetZM: 0,
      label: label ?? prev.label,
    }));
    setMapCenter({ lat: safeLat, lng: safeLng });
    setZoom(targetZoom);
    setLatInput(safeLat.toFixed(5));
    setLngInput(safeLng.toFixed(5));
    setError(null);
    setCameraTarget((prev) => ({
      lat: safeLat,
      lng: safeLng,
      seq: (prev?.seq ?? 0) + 1,
      zoom: targetZoom,
    }));
  }, []);

  const handleGoogleMapClick = useCallback((ev: MapMouseEvent) => {
    const pt = ev.detail.latLng;
    if (!pt) return;
    const safeLat = roundCoord(pt.lat, -85, 85);
    const safeLng = roundCoord(pt.lng, -180, 180);
    patchPlacement({ lat: safeLat, lng: safeLng, offsetXM: 0, offsetZM: 0 });
  }, [patchPlacement]);

  const handleApplyCoords = () => {
    const pasted = parseLatLngPaste(`${latInput}, ${lngInput}`) || parseLatLngPaste(latInput);
    const la = pasted ? pasted.lat : Number(latInput);
    const ln = pasted ? pasted.lng : Number(lngInput);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -85 || la > 85 || ln < -180 || ln > 180) {
      setError('Enter valid coordinates: Latitude (-85 to 85), Longitude (-180 to 180).');
      return;
    }
    movePin(la, ln, 18);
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
        movePin(pos.coords.latitude, pos.coords.longitude, 18, 'My Current Site');
      },
      () => {
        setLocating(false);
        setError('Could not read your device location. Click the map or enter coordinates.');
      },
      { timeout: 8000 }
    );
  };

  const handlePlaceCurrentHouse = () => {
    const pasted = parseLatLngPaste(latInput);
    const la = pasted ? pasted.lat : Number(latInput);
    const ln = pasted ? pasted.lng : Number(lngInput);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -85 || la > 85 || ln < -180 || ln > 180) {
      setError('Enter valid latitude and longitude coordinates.');
      return;
    }
    const groundMode: 'satellite' | 'streets' =
      provider === 'open'
        ? openLayer
        : googleMapType === 'roadmap'
          ? 'streets'
          : 'satellite';
    onPlaceHouse(
      {
        ...placement,
        lat: roundCoord(la, -85, 85),
        lng: roundCoord(ln, -180, 180),
      },
      groundMode
    );
    onClose();
  };

  const handleDesignForSite = async (e: React.FormEvent) => {
    e.preventDefault();
    const la = Number(latInput);
    const ln = Number(lngInput);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -85 || la > 85 || ln < -180 || ln > 180) {
      setError('Please enter valid latitude and longitude coordinates.');
      return;
    }

    setAiLoading(true);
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
      setAiLoading(false);
    }
  };

  const mapContent = (
    <div className="flex flex-col gap-3">
      {/* Top Toolbar: Address Search + GPS + Layer Toggle */}
      <div className="flex flex-wrap items-center gap-2">
        {provider === 'google' && apiKey ? (
          <GooglePlacesSearchBar onSelectLocation={(la, ln, lbl) => movePin(la, ln, 18, lbl)} />
        ) : (
          <OpenAddressSearchBar onSelectLocation={(la, ln, lbl) => movePin(la, ln, 18, lbl)} />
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

        {provider === 'open' ? (
          <div className="flex rounded-lg bg-white/6 p-0.5 text-[11px]">
            {(['satellite', 'streets'] as const).map((ly) => (
              <button
                key={ly}
                type="button"
                onClick={() => setOpenLayer(ly)}
                className={`rounded-md px-2 py-1 font-medium capitalize transition-colors ${
                  openLayer === ly
                    ? 'bg-[#d9a460] text-[#14171c]'
                    : 'text-[#b8b4ac] hover:text-white'
                }`}
              >
                {ly === 'streets' ? 'Map' : 'Satellite'}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex rounded-lg bg-white/6 p-0.5 text-[11px]">
            {(['hybrid', 'satellite', 'roadmap'] as const).map((mt) => (
              <button
                key={mt}
                type="button"
                onClick={() => setGoogleMapType(mt)}
                className={`rounded-md px-2 py-1 font-medium capitalize transition-colors ${
                  googleMapType === mt
                    ? 'bg-[#d9a460] text-[#14171c]'
                    : 'text-[#b8b4ac] hover:text-white'
                }`}
              >
                {mt === 'roadmap' ? 'Map' : mt}
              </button>
            ))}
          </div>
        )}

        {apiKey && (
          <div className="flex rounded-lg border border-white/12 bg-white/4 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setProvider('open')}
              className={`rounded px-2 py-1 font-medium ${
                provider === 'open' ? 'bg-white/14 text-white' : 'text-[#9b9a94] hover:text-white'
              }`}
            >
              Open Map
            </button>
            <button
              type="button"
              onClick={() => setProvider('google')}
              className={`rounded px-2 py-1 font-medium ${
                provider === 'google' ? 'bg-white/14 text-white' : 'text-[#9b9a94] hover:text-white'
              }`}
            >
              Google
            </button>
          </div>
        )}
      </div>

      {/* Live Interactive Map Canvas */}
      {provider === 'google' && apiKey ? (
        <div className="relative h-[320px] w-full overflow-hidden rounded-xl border border-white/12 sm:h-[370px]">
          <GoogleMap
            defaultCenter={{ lat: placement.lat, lng: placement.lng }}
            defaultZoom={17}
            mapId="DEMO_MAP_ID"
            mapTypeId={googleMapType}
            gestureHandling="greedy"
            disableDefaultUI
            zoomControl
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={handleGoogleMapClick}
            style={{ width: '100%', height: '100%' }}
          >
            <MapCameraSync target={cameraTarget} />
            <AdvancedMarker
              position={{ lat: placement.lat, lng: placement.lng }}
              title="Selected Building Site"
            >
              <Pin background="#d9a460" borderColor="#14171c" glyphColor="#14171c" />
            </AdvancedMarker>
          </GoogleMap>
          <div
            className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-md border border-white/12 px-2.5 py-1 text-[11px] text-[#f3f1ed]"
            style={{ backgroundColor: 'rgba(17, 20, 25, 0.88)' }}
          >
            <Compass className="h-3.5 w-3.5 text-[#d9a460]" />
            <span>Click map to pin; fine-tune footprint below or in Open Map</span>
          </div>
        </div>
      ) : (
        <OpenSiteMap
          center={mapCenter}
          zoom={zoom}
          layer={openLayer}
          placement={placement}
          footprintWidthM={footprintWidthM}
          footprintDepthM={footprintDepthM}
          onCenterChange={(la, ln) => setMapCenter({ lat: la, lng: ln })}
          onZoomChange={(z) => setZoom(z)}
          onPlacementChange={patchPlacement}
        />
      )}

      {/* Compact Footprint Alignment Readout & Precision Sliders */}
      <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 sm:grid-cols-[1fr_1fr_auto]">
        <label className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#a3a098]">Rotation (Front Arrow)</span>
            <span className="font-mono-num text-[#f3f1ed]">{Math.round(placement.rotationDeg)}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={359}
            step={1}
            value={Math.round(placement.rotationDeg)}
            onChange={(e) => patchPlacement({ rotationDeg: Number(e.target.value) })}
            className="studio-slider"
          />
        </label>

        <label className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#a3a098]">
              Footprint Scale ({(footprintWidthM * placement.scale).toFixed(1)}×{(footprintDepthM * placement.scale).toFixed(1)} m)
            </span>
            <span className="font-mono-num text-[#f3f1ed]">{placement.scale.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={placement.scale}
            onChange={(e) => patchPlacement({ scale: Number(e.target.value) })}
            className="studio-slider"
          />
        </label>

        <div className="flex items-center justify-end gap-2">
          <span className="font-mono-num text-[10px] text-[#9b9a94]">
            E/W {placement.offsetXM >= 0 ? '+' : ''}{placement.offsetXM.toFixed(1)}m · N/S {placement.offsetZM >= 0 ? '+' : ''}{placement.offsetZM.toFixed(1)}m
          </span>
          <button
            type="button"
            onClick={() => patchPlacement({ offsetXM: 0, offsetZM: 0, rotationDeg: 0, scale: 1 })}
            title="Reset alignment"
            className="flex h-7 items-center gap-1 rounded-md border border-white/12 bg-white/5 px-2 text-[11px] text-[#cfc9be] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Exact Coordinate Inputs + Quick Locations */}
      <div className="flex flex-wrap items-end justify-between gap-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[#9b9a94]">Latitude</span>
            <input
              type="text"
              inputMode="decimal"
              value={latInput}
              onChange={(e) => {
                const val = e.target.value;
                const parsed = parseLatLngPaste(val);
                if (parsed) {
                  setLatInput(parsed.lat.toFixed(5));
                  setLngInput(parsed.lng.toFixed(5));
                } else {
                  setLatInput(val);
                }
              }}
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
            Go to Coords
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {QUICK_SITES.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => movePin(s.lat, s.lng, 17, s.label)}
              className="rounded-md border border-white/10 bg-white/4 px-2 py-1 text-[11px] text-[#cfc9be] hover:border-[#d9a460]/60 hover:text-white"
            >
              {s.label}
            </button>
          ))}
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

      {/* Primary Action Bar: Instant Zero-Quota Placement */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-3">
        <div className="flex items-center gap-2">
          <span className="font-mono-num text-[11px] text-[#9b9a94]">
            Pin: {placement.lat.toFixed(5)}°, {placement.lng.toFixed(5)}°
          </span>
          {initialPlacement && onClearPlacement && (
            <button
              type="button"
              onClick={() => {
                onClearPlacement();
                onClose();
              }}
              className="flex items-center gap-1 rounded-md border border-white/10 bg-white/4 px-2 py-1 text-[11px] text-[#b8b4ac] hover:border-red-400/40 hover:text-red-200"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear Plot</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handlePlaceCurrentHouse}
          className="flex items-center gap-2 rounded-lg bg-[#d9a460] px-4 py-2 text-xs font-semibold text-[#14171c] transition-colors hover:bg-[#ebb875]"
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>Place {buildingName} Here</span>
        </button>
      </div>

      {/* Clearly Separated Optional AI Redesign Accordion (Opt-In Only) */}
      <div className="rounded-lg border border-white/8 bg-white/[0.02]">
        <button
          type="button"
          onClick={() => setShowAiPanel((o) => !o)}
          className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-[#b8b4ac] hover:text-white"
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-[#d9a460]" />
            <span>Optional: Redesign a brand-new house for this site (uses AI quota)</span>
          </span>
          {showAiPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        {showAiPanel && (
          <form onSubmit={handleDesignForSite} className="flex flex-col gap-3 border-t border-white/8 p-3">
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
              placeholder="Optional architectural brief (e.g. Infinity pool facing sunset, cantilevered suite)"
              className="h-9 w-full rounded-lg border border-white/12 bg-[#1a1f26] px-3 text-xs text-white placeholder-[#78756e] focus:border-[#d9a460] focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={aiLoading}
                className="flex items-center gap-2 rounded-lg border border-[#d9a460]/60 bg-[#d9a460]/18 px-3.5 py-1.5 text-xs font-medium text-[#f7d9ab] hover:bg-[#d9a460]/28 disabled:opacity-60"
              >
                {aiLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Designing New House...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Redesign New House with AI</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Locate House on Real-World Map"
    >
      <div
        className="max-h-[94vh] w-full max-w-[860px] overflow-y-auto rounded-2xl border border-white/12 p-5 text-[#f3f1ed] shadow-2xl"
        style={{ backgroundColor: 'rgba(17, 20, 25, 0.98)' }}
      >
        <div className="mb-3.5 flex items-start justify-between gap-3 border-b border-white/8 pb-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Locate House on Your Real-World Plot
            </h2>
            <p className="mt-0.5 text-xs text-[#a8a49c]">
              Search any address or paste coordinates, drag/rotate/scale your house footprint on the map, and place it directly — instant with zero AI quota used.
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

        {provider === 'google' && apiKey ? (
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
