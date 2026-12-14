import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Map as MapIcon, Satellite, X } from "lucide-react";
import { getDefaultMapsKey, type PlaceLite } from "@/lib/places.functions";
import { decodePolyline } from "@/lib/tour-route";
import {
  activeUserKey,
  effectiveMapsKey,
  isMapsKeyRejected,
  markMapsKeyRejected,
  shouldRetryAfterKeyFailure,
} from "@/lib/user-key";

declare global {
  interface Window {
    google?: any;
    __initBlrMap?: () => void;
    gm_authFailure?: () => void;
  }
}

let loaderPromise: Promise<void> | null = null;

function loadMaps(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps) return Promise.resolve();
  if (loaderPromise) return loaderPromise;
  loaderPromise = (async () => {
    let fallback = "";
    if (!activeUserKey()) {
      try { fallback = await getDefaultMapsKey(); } catch { /* use built-in */ }
    }
    return fallback;
  })().then((ownDefault) => new Promise<void>((resolve, reject) => {
    const usingUserKey = Boolean(activeUserKey());
    const key = activeUserKey() || ownDefault || effectiveMapsKey();
    const channel = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID;
    window.__initBlrMap = () => resolve();
    // Google calls this global when it rejects the key in use (billing off,
    // referrer restrictions, disabled API). Fall back to the built-in key.
    window.gm_authFailure = () => {
      if (usingUserKey) markMapsKeyRejected();
      if (shouldRetryAfterKeyFailure()) {
        window.location.reload();
        return;
      }
      loaderPromise = null;
      reject(new Error("maps-key-rejected"));
    };
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=geometry&loading=async&callback=__initBlrMap&channel=${channel}`;
    s.async = true;
    s.onerror = () => reject(new Error("Failed to load map"));
    document.head.appendChild(s);
  }));
  loaderPromise.catch(() => { loaderPromise = null; });
  return loaderPromise;
}

export type MapMarker = PlaceLite & { kind?: string };

export const MARKER_STYLE: Record<string, { color: string; glyph: string; label: string }> = {
  main: { color: "#c2410c", glyph: "", label: "Selected place" },
  parking: { color: "#2563eb", glyph: "P", label: "Parking" },
  streetfood: { color: "#ea580c", glyph: "", label: "Street food" },
  shopping: { color: "#7c3aed", glyph: "", label: "Shopping" },
  sights: { color: "#0f766e", glyph: "", label: "Must see" },
  stays: { color: "#be185d", glyph: "H", label: "Hotels & stays" },
  cafes: { color: "#b45309", glyph: "", label: "Cafes & eats" },
  evcar: { color: "#16a34a", glyph: "⚡", label: "Car charging" },
  evbike: { color: "#84cc16", glyph: "⚡", label: "Bike charging" },
};

type Props = {
  center: { lat: number; lng: number };
  main?: PlaceLite | null;
  markers: MapMarker[];
  onMarkerClick?: (p: PlaceLite) => void;
  onPoiSelect?: (placeId: string) => void;
  onBlockedMapClick?: () => void;
  canSearch?: boolean;
  routePolyline?: string | null;
  threeD?: boolean;
  satellite?: boolean;
  onSatelliteChange?: (value: boolean) => void;
};

export function MapView({
  center,
  main,
  markers,
  onMarkerClick,
  onPoiSelect,
  onBlockedMapClick,
  canSearch = true,
  routePolyline,
  threeD,
  satellite: controlledSatellite,
  onSatelliteChange,
}: Props) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<any>(null);
  const drawn = useRef<any[]>([]);
  const line = useRef<any>(null);
  const poiRef = useRef(onPoiSelect);
  poiRef.current = onPoiSelect;
  const markerClickRef = useRef(onMarkerClick);
  markerClickRef.current = onMarkerClick;
  const blockedClickRef = useRef(onBlockedMapClick);
  blockedClickRef.current = onBlockedMapClick;
  const canSearchRef = useRef(canSearch);
  canSearchRef.current = canSearch;
  const drawnSignatureRef = useRef("");
  const latestMarkersRef = useRef<{ main?: PlaceLite | null; markers: MapMarker[] }>({ main, markers });
  latestMarkersRef.current = { main, markers };
  const [mapReady, setMapReady] = useState(false);
  const [internalSatellite, setInternalSatellite] = useState(false);
  const isControlledSatellite = typeof controlledSatellite === "boolean";
  const satellite = isControlledSatellite ? controlledSatellite : internalSatellite;
  const setSatellite = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(satelliteRef.current) : next;
    if (isControlledSatellite) {
      onSatelliteChange?.(resolved);
    } else {
      setInternalSatellite(resolved);
    }
  };
  const satelliteRef = useRef(satellite);
  satelliteRef.current = satellite;
  // Set client-side only to avoid an SSR hydration mismatch.
  const [keyNotice, setKeyNotice] = useState(false);
  useEffect(() => {
    setKeyNotice(isMapsKeyRejected());
  }, []);

  const legend = useMemo(() => {
    const keys = Array.from(new Set(markers.map((m) => m.kind).filter(Boolean) as string[]));
    return keys.filter((k) => MARKER_STYLE[k]);
  }, [markers]);

  useEffect(() => {
    let cancelled = false;
    loadMaps()
      .then(() => {
        if (cancelled || !el.current || !window.google) return;
        if (!map.current) {
          map.current = new window.google.maps.Map(el.current, {
            center,
            zoom: 14,
            disableDefaultUI: true,
            zoomControl: true,
            rotateControl: true,
            tiltInteractionEnabled: true,
            gestureHandling: "greedy",
            clickableIcons: canSearchRef.current,
          });
          // Tapping any Google POI or map location: block and prompt for premium
          // when search access has expired; otherwise load the place's details.
          map.current.addListener("click", (e: any) => {
            if (!canSearchRef.current) {
              e?.stop?.();
              blockedClickRef.current?.();
              return;
            }
            if (e?.placeId) {
              e.stop?.();
              poiRef.current?.(e.placeId);
            }
          });
        }
        setMapReady(true);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setKeyNotice(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Dynamically disable Google's built-in clickable POI icons whenever search is blocked
  useEffect(() => {
    if (!map.current) return;
    map.current.setOptions({ clickableIcons: canSearch });
  }, [canSearch]);

  useEffect(() => {
    if (!map.current || routePolyline) return;
    map.current.panTo(center);
  }, [center.lat, center.lng, routePolyline]);

  useEffect(() => {
    let raf = 0;
    const apply = () => {
      if (!map.current || !window.google) {
        raf = window.setTimeout(apply, 200) as unknown as number;
        return;
      }
      map.current.setMapTypeId(
        satellite ? window.google.maps.MapTypeId.HYBRID : window.google.maps.MapTypeId.ROADMAP
      );
    };
    apply();
    return () => clearTimeout(raf);
  }, [satellite]);

  useEffect(() => {
    let raf = 0;
    const apply = () => {
      if (!map.current || !window.google) {
        raf = window.setTimeout(apply, 200) as unknown as number;
        return;
      }
      if (routePolyline) {
        map.current.setTilt(0);
        map.current.setHeading(0);
        return;
      }
      if (threeD) {
        map.current.setCenter(center);
        if (satellite) {
          map.current.setZoom(19);
          // 45° aerial imagery only kicks in once the tiles for this zoom exist,
          // so re-apply tilt/heading after the first tile load.
          const tiltIn = () => {
            map.current.setTilt(45);
            map.current.setHeading(45);
          };
          tiltIn();
          window.google.maps.event.addListenerOnce(map.current, "tilesloaded", tiltIn);
          window.google.maps.event.addListenerOnce(map.current, "idle", tiltIn);
        } else {
          map.current.setTilt(0);
          map.current.setHeading(0);
          map.current.setZoom(16);
        }
      } else {
        map.current.setTilt(0);
        map.current.setHeading(0);
        map.current.setZoom(14);
      }
    };
    apply();
    return () => clearTimeout(raf);
  }, [threeD, satellite, center.lat, center.lng, routePolyline]);

  const markersSignature = useMemo(() => {
    const mainKey = main ? `main:${main.id}:${main.lat}:${main.lng}:${main.name}` : "";
    const restKey = markers
      .map((p) => `${p.id}:${p.lat}:${p.lng}:${p.kind ?? ""}:${p.name}`)
      .join("|");
    return `${mainKey}||${restKey}`;
  }, [main, markers]);

  useEffect(() => {
    if (!mapReady || !map.current || !window.google) return;
    if (drawnSignatureRef.current === markersSignature) return;
    drawnSignatureRef.current = markersSignature;
    drawn.current.forEach((m) => m.setMap(null));
    drawn.current = [];
    const { main: currentMain, markers: currentMarkers } = latestMarkersRef.current;
    const all: MapMarker[] = [
      ...(currentMain ? [{ ...currentMain, kind: "main" }] : []),
      ...currentMarkers,
    ];
    all.forEach((p) => {
      const style = MARKER_STYLE[p.kind ?? ""] ?? { color: "#0f766e", glyph: "" };
      const isMain = p.kind === "main";
      const marker = new window.google.maps.Marker({
        position: { lat: p.lat, lng: p.lng },
        map: map.current,
        title: p.name,
        zIndex: isMain ? 999 : p.kind?.startsWith("ev") ? 500 : 1,
        label: style.glyph
          ? { text: style.glyph, color: "#ffffff", fontSize: "11px", fontWeight: "700" }
          : undefined,
        icon: {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: isMain ? 11 : style.glyph ? 9 : 6,
          fillColor: style.color,
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      marker.addListener("click", () => {
        if (!canSearchRef.current) {
          blockedClickRef.current?.();
          return;
        }
        markerClickRef.current?.(p);
      });
      drawn.current.push(marker);
    });
  }, [mapReady, markersSignature]);

  useEffect(() => {
    if (!mapReady || !map.current || !window.google?.maps) return;
    if (line.current) {
      line.current.setMap(null);
      line.current = null;
    }
    if (!routePolyline) return;
    const path = window.google.maps.geometry?.encoding?.decodePath
      ? window.google.maps.geometry.encoding.decodePath(routePolyline)
      : decodePolyline(routePolyline);
    if (!path || path.length === 0) return;
    line.current = new window.google.maps.Polyline({
      path,
      map: map.current,
      strokeColor: "#c2410c",
      strokeOpacity: 0.9,
      strokeWeight: 5,
    });
    const bounds = new window.google.maps.LatLngBounds();
    path.forEach((pt: any) => bounds.extend(pt));
    map.current.fitBounds(bounds, 60);
  }, [mapReady, routePolyline]);

  return (
    <div className="relative h-full w-full">
      {keyNotice ? (
        <div
          className="absolute left-3 right-3 top-2 z-20 flex items-start gap-2 rounded-xl border border-amber-300/60 bg-card/95 p-2.5 text-xs shadow-[var(--shadow-card)] backdrop-blur"
          role="status"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
          <p className="text-muted-foreground">
            Your Google Maps key isn't working (billing may be off or restrictions block this site).
            The app is using its built-in map key instead — enable billing for your key in Google
            Cloud or update it in the API key settings.
          </p>
          <button
            type="button"
            aria-label="Dismiss map key notice"
            onClick={() => setKeyNotice(false)}
            className="ml-auto rounded p-0.5 text-muted-foreground transition hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      <div ref={el} className="h-full w-full" aria-label="Map of the selected place" />
      {!isControlledSatellite ? (
        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          aria-pressed={satellite}
          title={satellite ? "Switch to normal map" : "Switch to satellite view"}
          className="absolute right-3 top-[3.75rem] z-10 inline-flex items-center gap-2 rounded-full border border-border bg-card/90 px-3 py-2 text-xs font-semibold text-card-foreground shadow-[var(--shadow-card)] backdrop-blur transition-colors hover:bg-accent"
        >
          {satellite ? <MapIcon className="size-4" /> : <Satellite className="size-4" />}
          {satellite ? "Normal" : "Satellite"}
        </button>
      ) : null}
      {legend.length ? (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-xl border border-border bg-card/90 p-2 text-[11px] shadow-[var(--shadow-card)] backdrop-blur">
          <p className="mb-1 font-semibold text-card-foreground">Map legend</p>
          <ul className="space-y-1">
            <li className="flex items-center gap-2">
              <span
                className="inline-block size-2.5 rounded-full ring-2 ring-background"
                style={{ backgroundColor: MARKER_STYLE.main.color }}
              />
              <span className="text-muted-foreground">Selected place</span>
            </li>
            {legend.map((k) => (
              <li key={k} className="flex items-center gap-2">
                <span
                  className="inline-flex size-3.5 items-center justify-center rounded-full text-[8px] font-bold text-white ring-2 ring-background"
                  style={{ backgroundColor: MARKER_STYLE[k].color }}
                >
                  {MARKER_STYLE[k].glyph}
                </span>
                <span className="text-muted-foreground">{MARKER_STYLE[k].label}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
