import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Heart,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Satellite,
  Star,
  X,
} from "lucide-react";
import { getDefaultMapsKey, type PlaceLite } from "@/lib/places.functions";
import { decodePolyline } from "@/lib/tour-route";
import {
  activeUserKey,
  effectiveMapsKey,
  isMapsKeyRejected,
  isZeroGoogleApiMode,
  markMapsKeyRejected,
  shouldRetryAfterKeyFailure,
} from "@/lib/user-key";
import { OsmMapView } from "@/components/OsmMapView";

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
      try {
        fallback = await getDefaultMapsKey();
      } catch {
        /* use built-in */
      }
    }
    return fallback;
  })().then(
    (ownDefault) =>
      new Promise<void>((resolve, reject) => {
        const usingUserKey = Boolean(activeUserKey());
        const key = activeUserKey() || ownDefault || effectiveMapsKey();
        const channel = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID;
        window.__initBlrMap = () => resolve();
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
      }),
  );
  loaderPromise.catch(() => {
    loaderPromise = null;
  });
  return loaderPromise;
}

export type MapMarker = PlaceLite & {
  kind?: string;
  routeIndex?: number;
  isRouteHighlight?: boolean;
  isCompact?: boolean;
};

export const MARKER_STYLE: Record<string, { color: string; glyph: string; label: string }> = {
  main: { color: "#8F3A00", glyph: "★", label: "Selected place" },
  parking: { color: "#2563EB", glyph: "P", label: "Parking" },
  streetfood: { color: "#EA580C", glyph: "🍽", label: "Food" },
  shopping: { color: "#7C3AED", glyph: "🛍", label: "Shopping" },
  sights: { color: "#15803D", glyph: "🏛", label: "Must see" },
  stays: { color: "#BE185D", glyph: "H", label: "Hotels & stays" },
  cafes: { color: "#D97706", glyph: "☕", label: "Cafes & eats" },
  evcar: { color: "#16A34A", glyph: "⚡", label: "Car EV" },
  evbike: { color: "#65A30D", glyph: "⚡", label: "Bike EV" },
  route_first: { color: "#059669", glyph: "1", label: "1st Place" },
  route_second: { color: "#2563EB", glyph: "2", label: "2nd Place" },
  route_stop: { color: "#8F3A00", glyph: "•", label: "Route stop" },
};

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Generate a crisp teardrop SVG data URI for category pins */
function buildPinSvgUrl(color: string, isMain: boolean): string {
  const size = isMain ? 38 : 30;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${Math.round(
    size * 1.24,
  )}" viewBox="0 0 36 44"><defs><filter id="s" x="-20%" y="-10%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="1.8" flood-color="#0f172a" flood-opacity="0.28"/></filter></defs><path filter="url(#s)" d="M18 2C9.7 2 3 8.7 3 17c0 10.2 13.6 23.1 14.3 23.8.4.4 1 .4 1.4 0C19.4 40.1 33 27.2 33 17 33 8.7 26.3 2 18 2z" fill="${color}" stroke="#ffffff" stroke-width="2.5"/><circle cx="18" cy="16.5" r="5.5" fill="#ffffff"/></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/** Generate a crisp cluster badge SVG */
function buildClusterSvgUrl(count: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="42" viewBox="0 0 42 42"><circle cx="21" cy="21" r="19" fill="#8F3A00" fill-opacity="0.22"/><circle cx="21" cy="21" r="14" fill="#8F3A00" stroke="#ffffff" stroke-width="2.5"/><text x="21" y="25.5" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="12" font-weight="700">${count}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function escapeOverlayText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Animated HTML/CSS OverlayView marker for route plan stops.
 * Clearly highlights 1st place (emerald) and 2nd place (royal blue) with
 * dual pulsing radar rings, gentle bounce animation, and readable floating labels.
 */
function createRouteStopOverlay(
  googleMaps: any,
  mapInstance: any,
  place: MapMarker,
  onClick: () => void,
) {
  const idx = place.routeIndex ?? 1;
  const isFirst = idx === 1;
  const isSecond = idx === 2;
  const isHighlighted = Boolean(place.isRouteHighlight || isFirst || isSecond);
  const accent = isFirst ? "#059669" : isSecond ? "#2563EB" : "#8F3A00";
  const ringColor = isFirst
    ? "rgba(5, 150, 105, 0.55)"
    : isSecond
      ? "rgba(37, 99, 235, 0.55)"
      : "rgba(143, 58, 0, 0.3)";
  const badgePrefix = isFirst ? "1st" : isSecond ? "2nd" : `#${idx}`;
  const shortName =
    place.name.length > 26 ? `${place.name.slice(0, 25).trim()}…` : place.name;

  class RouteStopOverlay extends googleMaps.OverlayView {
    private container: HTMLDivElement | null = null;
    private readonly position = new googleMaps.LatLng(place.lat, place.lng);

    onAdd() {
      const div = document.createElement("div");
      div.style.position = "absolute";
      div.style.cursor = "pointer";
      div.style.userSelect = "none";
      div.style.zIndex = isFirst ? "1200" : isSecond ? "1150" : String(1050 - idx);

      const bounceClass = isFirst
        ? "ns-route-pin-bounce"
        : isSecond
          ? "ns-route-pin-bounce-second"
          : "";

      div.innerHTML = `
        <div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);padding-bottom:4px;">
          <div style="margin-bottom:5px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;border-radius:9999px;background:#ffffff;border:2px solid ${accent};padding:3px 9px 3px 4px;box-shadow:0 8px 20px -4px rgba(15,23,42,0.34);font-family:system-ui,-apple-system,sans-serif;">
            <span style="display:inline-flex;align-items:center;justify-content:center;border-radius:9999px;background:${accent};color:#ffffff;font-size:10px;font-weight:800;padding:2px 6px;letter-spacing:0.02em;">${badgePrefix}</span>
            <span style="font-size:11.5px;font-weight:700;color:#0f172a;max-width:170px;overflow:hidden;text-overflow:ellipsis;">${escapeOverlayText(shortName)}</span>
          </div>
          <div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;">
            ${
              isHighlighted
                ? `<span class="ns-route-pulse-ring" style="background:${ringColor};"></span>
                   <span class="ns-route-pulse-ring-2" style="background:${ringColor};"></span>`
                : ""
            }
            <div class="${bounceClass}" style="position:relative;z-index:2;width:${isHighlighted ? "38px" : "32px"};height:${isHighlighted ? "38px" : "32px"};border-radius:9999px;background:${accent};border:3px solid #ffffff;box-shadow:0 6px 16px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;font-size:${isHighlighted ? "16px" : "13px"};font-weight:800;">
              ${idx}
            </div>
          </div>
          <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid ${accent};margin-top:-3px;filter:drop-shadow(0 2px 2px rgba(15,23,42,0.25));"></div>
        </div>
      `;

      div.addEventListener("click", (e) => {
        e.stopPropagation();
        onClick();
      });

      this.container = div;
      const panes = this.getPanes();
      panes?.overlayMouseTarget?.appendChild(div);
    }

    draw() {
      if (!this.container) return;
      const projection = this.getProjection();
      if (!projection) return;
      const point = projection.fromLatLngToDivPixel(this.position);
      if (!point) return;
      this.container.style.left = `${point.x}px`;
      this.container.style.top = `${point.y}px`;
    }

    onRemove() {
      if (this.container && this.container.parentNode) {
        this.container.parentNode.removeChild(this.container);
      }
      this.container = null;
    }
  }

  const overlay = new RouteStopOverlay();
  overlay.setMap(mapInstance);
  return overlay;
}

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
  userLocation?: { lat: number; lng: number } | null;
  onLocateMe?: () => void;
  locating?: boolean;
  fullMap?: boolean;
  onToggleFullMap?: () => void;
  favoriteIds?: Set<string>;
  onToggleFavorite?: (p: PlaceLite) => void;
  enablePreviewCard?: boolean;
  floatingControlsClassName?: string;
  extraFloatingControl?: ReactNode;
};

export function MapView(props: Props) {
  if (isZeroGoogleApiMode()) {
    return (
      <OsmMapView
        center={props.center}
        main={props.main}
        markers={props.markers}
        onMarkerClick={props.onMarkerClick}
        routePolyline={props.routePolyline}
        userLocation={props.userLocation}
        onLocateMe={props.onLocateMe}
        locating={props.locating}
        fullMap={props.fullMap}
        onToggleFullMap={props.onToggleFullMap}
        floatingControlsClassName={props.floatingControlsClassName}
        extraFloatingControl={props.extraFloatingControl}
      />
    );
  }
  return <GoogleMapViewInner {...props} />;
}

function GoogleMapViewInner({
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
  userLocation,
  onLocateMe,
  locating = false,
  fullMap = false,
  onToggleFullMap,
  favoriteIds,
  onToggleFavorite,
  enablePreviewCard = false,
  floatingControlsClassName = "right-3 bottom-6",
  extraFloatingControl,
}: Props) {
  const el = useRef<HTMLDivElement | null>(null);
  const map = useRef<any>(null);
  const drawn = useRef<any[]>([]);
  const userLocMarkerRef = useRef<any>(null);
  const userLocHaloRef = useRef<any>(null);
  const line = useRef<any>(null);
  const routeHaloRef = useRef<any>(null);
  const routeFlowRef = useRef<any>(null);
  const routeAnimRafRef = useRef<number | null>(null);
  const poiRef = useRef(onPoiSelect);
  poiRef.current = onPoiSelect;
  const markerClickRef = useRef(onMarkerClick);
  markerClickRef.current = onMarkerClick;
  const blockedClickRef = useRef(onBlockedMapClick);
  blockedClickRef.current = onBlockedMapClick;
  const canSearchRef = useRef(canSearch);
  canSearchRef.current = canSearch;
  const enablePreviewRef = useRef(enablePreviewCard);
  enablePreviewRef.current = enablePreviewCard;
  const drawnSignatureRef = useRef("");
  const latestMarkersRef = useRef<{ main?: PlaceLite | null; markers: MapMarker[] }>({
    main,
    markers,
  });
  latestMarkersRef.current = { main, markers };

  const [mapReady, setMapReady] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(14);
  const [previewPlace, setPreviewPlace] = useState<MapMarker | null>(null);
  const [internalSatellite, setInternalSatellite] = useState(false);
  const isControlledSatellite = typeof controlledSatellite === "boolean";
  const satellite = isControlledSatellite ? controlledSatellite : internalSatellite;
  const satelliteRef = useRef(satellite);
  satelliteRef.current = satellite;

  const setSatellite = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(satelliteRef.current) : next;
    if (isControlledSatellite) {
      onSatelliteChange?.(resolved);
    } else {
      setInternalSatellite(resolved);
    }
  };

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
            zoomControl: false,
            rotateControl: true,
            tiltInteractionEnabled: true,
            gestureHandling: "greedy",
            clickableIcons: canSearchRef.current,
          });

          map.current.addListener("zoom_changed", () => {
            const z = map.current?.getZoom?.();
            if (typeof z === "number") setZoomLevel(z);
          });

          map.current.addListener("click", (e: any) => {
            setPreviewPlace(null);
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

  useEffect(() => {
    if (!map.current) return;
    map.current.setOptions({ clickableIcons: canSearch });
  }, [canSearch]);

  useEffect(() => {
    if (!map.current || routePolyline) return;
    map.current.panTo(center);
  }, [center.lat, center.lng, routePolyline]);

  // Draw pulsing blue dot + translucent halo for current user location
  useEffect(() => {
    if (!mapReady || !map.current || !window.google?.maps) return;
    if (userLocMarkerRef.current) {
      userLocMarkerRef.current.setMap(null);
      userLocMarkerRef.current = null;
    }
    if (userLocHaloRef.current) {
      userLocHaloRef.current.setMap(null);
      userLocHaloRef.current = null;
    }
    if (!userLocation) return;

    userLocHaloRef.current = new window.google.maps.Circle({
      map: map.current,
      center: userLocation,
      radius: 180,
      fillColor: "#2563EB",
      fillOpacity: 0.16,
      strokeColor: "#3B82F6",
      strokeOpacity: 0.35,
      strokeWeight: 1,
      clickable: false,
      zIndex: 800,
    });

    userLocMarkerRef.current = new window.google.maps.Marker({
      position: userLocation,
      map: map.current,
      title: "Your current location",
      zIndex: 950,
      clickable: false,
      icon: {
        path: window.google.maps.SymbolPath.CIRCLE,
        scale: 8,
        fillColor: "#2563EB",
        fillOpacity: 1,
        strokeColor: "#FFFFFF",
        strokeWeight: 3,
      },
    });
  }, [mapReady, userLocation?.lat, userLocation?.lng]);

  useEffect(() => {
    let raf = 0;
    const apply = () => {
      if (!map.current || !window.google) {
        raf = window.setTimeout(apply, 200) as unknown as number;
        return;
      }
      map.current.setMapTypeId(
        satellite ? window.google.maps.MapTypeId.HYBRID : window.google.maps.MapTypeId.ROADMAP,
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

  // Bucket zoom for lightweight clustering without excessive redraws
  const clusterBucket = zoomLevel >= 15 ? 0 : zoomLevel >= 13 ? 1 : 2;

  const markersSignature = useMemo(() => {
    const mainKey = main ? `main:${main.id}:${main.lat}:${main.lng}:${main.name}` : "";
    const restKey = markers
      .map((p) => `${p.id}:${p.lat}:${p.lng}:${p.kind ?? ""}:${p.routeIndex ?? ""}:${p.isRouteHighlight ? 1 : 0}:${p.isCompact ? 1 : 0}:${p.name}`)
      .join("|");
    return `${clusterBucket}::${mainKey}||${restKey}`;
  }, [main, markers, clusterBucket]);

  useEffect(() => {
    if (!mapReady || !map.current || !window.google) return;
    if (drawnSignatureRef.current === markersSignature) return;
    drawnSignatureRef.current = markersSignature;
    drawn.current.forEach((m) => m.setMap(null));
    drawn.current = [];

    const { main: currentMain, markers: currentMarkers } = latestMarkersRef.current;

    // Draw main selected marker first
    if (currentMain) {
      const mainMarker = new window.google.maps.Marker({
        position: { lat: currentMain.lat, lng: currentMain.lng },
        map: map.current,
        title: currentMain.name,
        zIndex: 999,
        icon: {
          url: buildPinSvgUrl(MARKER_STYLE.main.color, true),
          scaledSize: new window.google.maps.Size(38, 47),
          anchor: new window.google.maps.Point(19, 45),
        },
      });
      mainMarker.addListener("click", () => {
        if (!canSearchRef.current) {
          blockedClickRef.current?.();
          return;
        }
        if (enablePreviewRef.current) {
          setPreviewPlace({ ...currentMain, kind: "main" });
        } else {
          markerClickRef.current?.(currentMain);
        }
      });
      drawn.current.push(mainMarker);
    }

    // Lightweight spatial grid clustering when zoomed out with many markers
    const hasRouteMarkers = currentMarkers.some((m) => typeof m.routeIndex === "number");
    const shouldCluster = !hasRouteMarkers && clusterBucket > 0 && currentMarkers.length > 14;
    const gridDeg = clusterBucket === 2 ? 0.028 : 0.011;

    if (shouldCluster) {
      const buckets = new Map<string, MapMarker[]>();
      for (const p of currentMarkers) {
        const key = `${Math.floor(p.lat / gridDeg)}:${Math.floor(p.lng / gridDeg)}`;
        const arr = buckets.get(key) ?? [];
        arr.push(p);
        buckets.set(key, arr);
      }

      buckets.forEach((group) => {
        if (group.length === 1) {
          const p = group[0];
          const style = MARKER_STYLE[p.kind ?? ""] ?? { color: "#15803D", glyph: "", label: "Place" };
          const marker = new window.google.maps.Marker({
            position: { lat: p.lat, lng: p.lng },
            map: map.current,
            title: p.name,
            zIndex: p.kind?.startsWith("ev") ? 500 : 10,
            icon: {
              url: buildPinSvgUrl(style.color, false),
              scaledSize: new window.google.maps.Size(30, 37),
              anchor: new window.google.maps.Point(15, 36),
            },
          });
          marker.addListener("click", () => {
            if (!canSearchRef.current) {
              blockedClickRef.current?.();
              return;
            }
            if (enablePreviewRef.current) {
              setPreviewPlace(p);
              map.current?.panTo({ lat: p.lat, lng: p.lng });
            } else {
              markerClickRef.current?.(p);
            }
          });
          drawn.current.push(marker);
        } else {
          const avgLat = group.reduce((s, p) => s + p.lat, 0) / group.length;
          const avgLng = group.reduce((s, p) => s + p.lng, 0) / group.length;
          const clusterMarker = new window.google.maps.Marker({
            position: { lat: avgLat, lng: avgLng },
            map: map.current,
            title: `${group.length} places — tap to zoom in`,
            zIndex: 600,
            icon: {
              url: buildClusterSvgUrl(group.length),
              scaledSize: new window.google.maps.Size(42, 42),
              anchor: new window.google.maps.Point(21, 21),
            },
          });
          clusterMarker.addListener("click", () => {
            map.current?.panTo({ lat: avgLat, lng: avgLng });
            const curZoom = map.current?.getZoom?.() ?? 13;
            map.current?.setZoom(Math.min(17, curZoom + 2));
          });
          drawn.current.push(clusterMarker);
        }
      });
      return;
    }

    // Individual category pins (or animated numbered overlays for route plan stops)
    currentMarkers.forEach((p) => {
      if (typeof p.routeIndex === "number") {
        const overlay = createRouteStopOverlay(window.google.maps, map.current, p, () => {
          if (!canSearchRef.current) {
            blockedClickRef.current?.();
            return;
          }
          if (enablePreviewRef.current) {
            setPreviewPlace(p);
            map.current?.panTo({ lat: p.lat, lng: p.lng });
          } else {
            markerClickRef.current?.(p);
          }
        });
        drawn.current.push(overlay);
        return;
      }

      const style = MARKER_STYLE[p.kind ?? ""] ?? { color: "#15803D", glyph: "", label: "Place" };
      const compactPin = Boolean(p.isCompact || hasRouteMarkers);
      const pinW = compactPin ? 20 : 30;
      const pinH = compactPin ? 25 : 37;
      const marker = new window.google.maps.Marker({
        position: { lat: p.lat, lng: p.lng },
        map: map.current,
        title: p.name,
        opacity: compactPin ? 0.86 : 1,
        zIndex: p.kind?.startsWith("ev") ? (compactPin ? 450 : 500) : compactPin ? 8 : 10,
        icon: {
          url: buildPinSvgUrl(style.color, false),
          scaledSize: new window.google.maps.Size(pinW, pinH),
          anchor: new window.google.maps.Point(pinW / 2, pinH - 1),
        },
      });
      marker.addListener("click", () => {
        if (!canSearchRef.current) {
          blockedClickRef.current?.();
          return;
        }
        if (enablePreviewRef.current) {
          setPreviewPlace(p);
          map.current?.panTo({ lat: p.lat, lng: p.lng });
        } else {
          markerClickRef.current?.(p);
        }
      });
      drawn.current.push(marker);
    });
  }, [mapReady, markersSignature, clusterBucket]);

  useEffect(() => {
    if (!mapReady || !map.current || !window.google?.maps) return;

    const clearRouteLayers = () => {
      if (routeAnimRafRef.current !== null) {
        window.cancelAnimationFrame(routeAnimRafRef.current);
        routeAnimRafRef.current = null;
      }
      if (routeFlowRef.current) {
        routeFlowRef.current.setMap(null);
        routeFlowRef.current = null;
      }
      if (line.current) {
        line.current.setMap(null);
        line.current = null;
      }
      if (routeHaloRef.current) {
        routeHaloRef.current.setMap(null);
        routeHaloRef.current = null;
      }
    };

    clearRouteLayers();
    if (!routePolyline) return;

    const path = window.google.maps.geometry?.encoding?.decodePath
      ? window.google.maps.geometry.encoding.decodePath(routePolyline)
      : decodePolyline(routePolyline);
    if (!path || path.length === 0) return;

    // 1. Soft amber glow halo underneath the route
    routeHaloRef.current = new window.google.maps.Polyline({
      path,
      map: map.current,
      strokeColor: "#F59E0B",
      strokeOpacity: 0.24,
      strokeWeight: 12,
      clickable: false,
      zIndex: 20,
    });

    // 2. Solid Namma-Spot brand base route line
    line.current = new window.google.maps.Polyline({
      path,
      map: map.current,
      strokeColor: "#8F3A00",
      strokeOpacity: 0.92,
      strokeWeight: 5.5,
      clickable: false,
      zIndex: 25,
    });

    // 3. Animated flowing directional dashes + gliding arrow indicator from 1st -> 2nd stop
    const dashSymbol = {
      path: "M 0,-1 0,1",
      strokeOpacity: 0.92,
      strokeColor: "#FEF3C7",
      strokeWeight: 2.8,
      scale: 3.4,
    };

    const arrowSymbol = {
      path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
      scale: 5.2,
      strokeColor: "#FFFFFF",
      strokeWeight: 2.2,
      fillColor: "#8F3A00",
      fillOpacity: 1,
    };

    const flowLine = new window.google.maps.Polyline({
      path,
      map: map.current,
      strokeOpacity: 0,
      clickable: false,
      zIndex: 30,
      icons: [
        { icon: dashSymbol, offset: "0px", repeat: "22px" },
        { icon: arrowSymbol, offset: "0%" },
      ],
    });
    routeFlowRef.current = flowLine;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!prefersReducedMotion) {
      let lastTs: number | null = null;
      let dashOffsetPx = 0;
      let arrowPct = 0;

      const step = (ts: number) => {
        if (!routeFlowRef.current) return;
        if (lastTs === null) lastTs = ts;
        const dt = Math.min(ts - lastTs, 100);
        lastTs = ts;

        dashOffsetPx = (dashOffsetPx + (dt / 1000) * 26) % 22;
        arrowPct = (arrowPct + (dt / 8500) * 100) % 100;

        const icons = routeFlowRef.current.get("icons");
        if (icons && icons.length >= 2) {
          icons[0].offset = `${dashOffsetPx.toFixed(1)}px`;
          icons[1].offset = `${arrowPct.toFixed(2)}%`;
          routeFlowRef.current.set("icons", icons);
        }

        routeAnimRafRef.current = window.requestAnimationFrame(step);
      };

      routeAnimRafRef.current = window.requestAnimationFrame(step);
    }

    const bounds = new window.google.maps.LatLngBounds();
    path.forEach((pt: any) => bounds.extend(pt));
    latestMarkersRef.current.markers
      .filter((m) => typeof m.routeIndex === "number")
      .forEach((m) => bounds.extend({ lat: m.lat, lng: m.lng }));
    map.current.fitBounds(bounds, { top: 96, right: 72, bottom: 72, left: 72 });

    return clearRouteLayers;
  }, [mapReady, routePolyline]);

  // Keep all user-selected route plan stops clearly framed even before Plan route is clicked
  const routeStopsBoundsKey = useMemo(
    () =>
      markers
        .filter((m) => typeof m.routeIndex === "number")
        .map((m) => `${m.routeIndex}:${m.lat.toFixed(5)},${m.lng.toFixed(5)}`)
        .join("|"),
    [markers],
  );

  useEffect(() => {
    if (!mapReady || !map.current || !window.google?.maps || !routeStopsBoundsKey) return;
    if (routePolyline) return; // handled together with polyline above
    const routePts = latestMarkersRef.current.markers.filter((m) => typeof m.routeIndex === "number");
    if (routePts.length === 1) {
      map.current.panTo({ lat: routePts[0].lat, lng: routePts[0].lng });
      return;
    }
    if (routePts.length >= 2) {
      const bounds = new window.google.maps.LatLngBounds();
      routePts.forEach((m) => bounds.extend({ lat: m.lat, lng: m.lng }));
      map.current.fitBounds(bounds, { top: 96, right: 72, bottom: 72, left: 72 });
    }
  }, [mapReady, routeStopsBoundsKey, routePolyline]);

  const refOrigin = userLocation ?? center;
  const previewDistance = previewPlace
    ? haversineKm(refOrigin, { lat: previewPlace.lat, lng: previewPlace.lng })
    : null;
  const previewFav = previewPlace ? Boolean(favoriteIds?.has(previewPlace.id)) : false;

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

      <div ref={el} className="h-full w-full" aria-label="Interactive Namma Spot map" />

      {/* Floating Circular White Map Controls matching the reference screenshot */}
      <div
        className={`pointer-events-auto absolute z-20 flex flex-col items-center gap-2 ${floatingControlsClassName}`}
      >
        {onLocateMe ? (
          <button
            type="button"
            onClick={onLocateMe}
            disabled={locating}
            aria-label="Current location"
            title="Current location"
            className="flex size-9 sm:size-10 items-center justify-center rounded-full bg-white text-[#0F172A] shadow-[var(--shadow-float)] ring-1 ring-slate-200/80 transition-all duration-200 hover:bg-orange-50/70 hover:text-[#8F3A00] active:scale-95 disabled:opacity-70"
          >
            {locating ? (
              <Loader2 className="size-4 animate-spin text-[#8F3A00]" />
            ) : (
              <Navigation className="size-4" />
            )}
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          aria-pressed={satellite}
          aria-label={satellite ? "Switch to normal map" : "Switch to satellite view"}
          title={satellite ? "Normal view" : "Satellite view"}
          className={`flex size-9 sm:size-10 items-center justify-center rounded-full shadow-[var(--shadow-float)] ring-1 transition-all duration-200 active:scale-95 ${
            satellite
              ? "bg-[#8F3A00] text-white ring-[#8F3A00]"
              : "bg-white text-[#0F172A] ring-slate-200/80 hover:bg-orange-50/70 hover:text-[#8F3A00]"
          }`}
        >
          {satellite ? <MapIcon className="size-4" /> : <Layers className="size-4" />}
        </button>

        {onToggleFullMap ? (
          <button
            type="button"
            onClick={onToggleFullMap}
            aria-pressed={fullMap}
            aria-label={fullMap ? "Exit full-screen map" : "Full-screen map"}
            title={fullMap ? "Exit full-screen map" : "Full-screen map"}
            className={`flex size-9 sm:size-10 items-center justify-center rounded-full shadow-[var(--shadow-float)] ring-1 transition-all duration-200 active:scale-95 ${
              fullMap
                ? "bg-[#8F3A00] text-white ring-[#8F3A00]"
                : "bg-white text-[#0F172A] ring-slate-200/80 hover:bg-orange-50/70 hover:text-[#8F3A00]"
            }`}
          >
            {fullMap ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
        ) : null}

        {extraFloatingControl}
      </div>

      {/* Legacy standalone Satellite pill only when not using floating controls */}
      {!isControlledSatellite && !onLocateMe && !onToggleFullMap ? (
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

      {/* Floating Place Preview Card when tapping a marker */}
      {previewPlace ? (
        <div className="ns-animate-pop pointer-events-auto absolute top-3 left-3 right-14 lg:top-auto lg:bottom-6 z-30 max-w-xs sm:max-w-sm rounded-2xl border border-slate-200/90 bg-white/98 p-2.5 sm:p-3 shadow-[0_16px_36px_-10px_rgba(15,23,42,0.26)] backdrop-blur">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      MARKER_STYLE[previewPlace.kind ?? ""]?.color ?? MARKER_STYLE.main.color,
                  }}
                />
                <h4 className="truncate text-sm font-bold text-[#0F172A]">{previewPlace.name}</h4>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500">{previewPlace.address}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                {previewDistance != null ? (
                  <span className="inline-flex items-center gap-1 text-[#8F3A00]">
                    <MapPin className="size-3" />
                    {previewDistance.toFixed(1)} km away
                  </span>
                ) : null}
                {typeof previewPlace.rating === "number" && previewPlace.rating > 0 ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                    <Star className="size-3 fill-amber-400 text-amber-400" />
                    {previewPlace.rating.toFixed(1)}
                  </span>
                ) : null}
                {previewPlace.primaryType ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {previewPlace.primaryType}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onToggleFavorite ? (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(previewPlace)}
                  aria-label="Toggle favourite"
                  className="flex size-7 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-orange-50 active:scale-90"
                >
                  <Heart
                    className={`size-3.5 ${
                      previewFav ? "fill-[#FF4D4F] text-[#FF4D4F]" : "text-slate-500"
                    }`}
                  />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setPreviewPlace(null)}
                aria-label="Close preview"
                className="flex size-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              const target = previewPlace;
              setPreviewPlace(null);
              markerClickRef.current?.(target);
            }}
            className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#8F3A00] px-3 py-2 text-xs font-bold text-white transition hover:brightness-110 active:scale-[0.98]"
          >
            <span>View Details</span>
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Compact Map Legend (hidden while preview card is open) */}
      {legend.length && !previewPlace ? (
        <div className="pointer-events-none absolute bottom-4 left-3 z-10 hidden rounded-2xl border border-slate-200/80 bg-white/92 p-2.5 text-[11px] shadow-[var(--shadow-card)] backdrop-blur sm:block">
          <p className="mb-1.5 font-bold text-[#0F172A]">Map legend</p>
          <ul className="space-y-1">
            {legend.map((k) => (
              <li key={k} className="flex items-center gap-2">
                <span
                  className="inline-block size-2.5 rounded-full ring-2 ring-white"
                  style={{ backgroundColor: MARKER_STYLE[k].color }}
                />
                <span className="font-medium text-slate-600">{MARKER_STYLE[k].label}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
