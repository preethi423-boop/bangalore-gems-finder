import { useEffect, useRef, useState, type ReactNode } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import { Loader2, Maximize2, Minimize2, Navigation } from "lucide-react";
import type { PlaceLite } from "@/lib/places.functions";
import type { MapMarker } from "@/components/MapView";
import { MARKER_STYLE } from "@/components/MapView";
import { decodePolyline } from "@/lib/tour-route";

type OsmMapProps = {
  center: { lat: number; lng: number };
  main?: PlaceLite | null;
  markers: MapMarker[];
  onMarkerClick?: (p: PlaceLite) => void;
  routePolyline?: string | null;
  userLocation?: { lat: number; lng: number } | null;
  onLocateMe?: () => void;
  locating?: boolean;
  fullMap?: boolean;
  onToggleFullMap?: () => void;
  floatingControlsClassName?: string;
  extraFloatingControl?: ReactNode;
};

let pmtilesProtocolRegistered = false;

function ensurePmtilesProtocol() {
  if (pmtilesProtocolRegistered || typeof window === "undefined") return;
  const protocol = new Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile.bind(protocol));
  pmtilesProtocolRegistered = true;
}

function buildRasterFallbackStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [{ id: "osm-tiles", type: "raster", source: "osm" }],
  };
}

function buildPmtilesStyle(pmtilesUrl: string): maplibregl.StyleSpecification {
  const absoluteUrl = pmtilesUrl.startsWith("http")
    ? pmtilesUrl
    : `${window.location.origin}${pmtilesUrl.startsWith("/") ? "" : "/"}${pmtilesUrl}`;
  return {
    version: 8,
    sources: {
      protomaps: {
        type: "vector",
        url: `pmtiles://${absoluteUrl}`,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#f4f6f4" } },
      { id: "water", type: "fill", source: "protomaps", "source-layer": "water", paint: { "fill-color": "#bfe0f7" } },
      { id: "parks", type: "fill", source: "protomaps", "source-layer": "park", paint: { "fill-color": "#d8eed2" } },
      { id: "landuse", type: "fill", source: "protomaps", "source-layer": "landuse", paint: { "fill-color": "#eceee8" } },
      { id: "buildings", type: "fill", source: "protomaps", "source-layer": "building", paint: { "fill-color": "#e2e5e2" } },
      { id: "roads-minor", type: "line", source: "protomaps", "source-layer": "transportation", paint: { "line-color": "#ffffff", "line-width": 1.6 } },
      { id: "roads-major", type: "line", source: "protomaps", "source-layer": "transportation", filter: ["in", "class", "motorway", "trunk", "primary", "secondary"], paint: { "line-color": "#f9d689", "line-width": 3 } },
      { id: "places", type: "symbol", source: "protomaps", "source-layer": "place", layout: { "text-field": ["get", "name"], "text-size": 12 }, paint: { "text-color": "#1e293b", "text-halo-color": "#ffffff", "text-halo-width": 1.2 } },
    ],
  };
}

export function OsmMapView({
  center,
  main,
  markers,
  onMarkerClick,
  routePolyline,
  userLocation,
  onLocateMe,
  locating = false,
  fullMap = false,
  onToggleFullMap,
  floatingControlsClassName = "right-3 bottom-6",
  extraFloatingControl,
}: OsmMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerObjsRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let cancelled = false;
    ensurePmtilesProtocol();

    const init = async () => {
      const configuredUrl = String(import.meta.env.VITE_INDIA_PMTILES_URL ?? "").trim();
      let style: maplibregl.StyleSpecification = buildRasterFallbackStyle();

      if (configuredUrl) {
        try {
          const check = await fetch(configuredUrl, { method: "HEAD" });
          if (check.ok) {
            style = buildPmtilesStyle(configuredUrl);
          }
        } catch {
          // Fall back smoothly to standard OSM raster tiles until .pmtiles is uploaded.
        }
      }

      if (cancelled || !containerRef.current) return;
      const map = new maplibregl.Map({
        container: containerRef.current,
        style,
        center: [center.lng, center.lat],
        zoom: 13.5,
        attributionControl: true,
      });
      map.on("load", () => {
        if (!cancelled) setReady(true);
      });
      mapRef.current = map;
    };

    void init();
    return () => {
      cancelled = true;
      markerObjsRef.current.forEach((m) => m.remove());
      markerObjsRef.current = [];
      userMarkerRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.easeTo({ center: [center.lng, center.lat], duration: 500 });
  }, [center.lat, center.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (!userLocation) return;

    const el = document.createElement("div");
    el.className = "h-4 w-4 rounded-full border-2 border-white bg-blue-600 shadow-md";
    userMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);
  }, [userLocation?.lat, userLocation?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markerObjsRef.current.forEach((m) => m.remove());
    markerObjsRef.current = [];

    const addPin = (place: MapMarker, isMain: boolean) => {
      const style = MARKER_STYLE[isMain ? "main" : (place.kind ?? "sights")] ?? MARKER_STYLE.sights;
      const el = document.createElement("button");
      el.type = "button";
      el.title = place.name;
      const isCompact = Boolean(place.isCompact && !isMain && !place.isRouteHighlight);
      const size = isMain ? 34 : isCompact ? 22 : 28;
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.borderRadius = "9999px";
      el.style.backgroundColor = style.color;
      el.style.color = "#ffffff";
      el.style.border = "2px solid #ffffff";
      el.style.boxShadow = "0 2px 6px rgba(15,23,42,0.35)";
      el.style.display = "flex";
      el.style.alignItems = "center";
      el.style.justifyContent = "center";
      el.style.fontSize = isCompact ? "11px" : "13px";
      el.style.fontWeight = "700";
      el.style.cursor = "pointer";
      el.textContent = place.routeIndex ? String(place.routeIndex) : style.glyph;
      el.onclick = () => onMarkerClick?.(place);

      const m = new maplibregl.Marker({ element: el })
        .setLngLat([place.lng, place.lat])
        .addTo(map);
      markerObjsRef.current.push(m);
    };

    if (main) addPin(main, true);
    for (const p of markers) {
      if (main && p.id === main.id) continue;
      addPin(p, false);
    }
  }, [main, markers, onMarkerClick]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const sourceId = "namma-osm-route";
    if (map.getLayer("namma-osm-route-line")) map.removeLayer("namma-osm-route-line");
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    if (!routePolyline) return;

    const coords = decodePolyline(routePolyline).map((pt) => [pt.lng, pt.lat] as [number, number]);
    if (coords.length < 2) return;

    map.addSource(sourceId, {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: coords },
      },
    });
    map.addLayer({
      id: "namma-osm-route-line",
      type: "line",
      source: sourceId,
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": "#059669", "line-width": 5, "line-opacity": 0.9 },
    });

    const bounds = coords.reduce(
      (b, c) => b.extend(c),
      new maplibregl.LngLatBounds(coords[0], coords[0]),
    );
    map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 500 });
  }, [routePolyline, ready]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />
      <div className={`pointer-events-auto absolute z-10 flex flex-col gap-2 ${floatingControlsClassName}`}>
        {onLocateMe && (
          <button
            type="button"
            onClick={onLocateMe}
            aria-label="Center on my location"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-700 shadow-md hover:bg-slate-50"
          >
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Navigation className="h-4 w-4" />}
          </button>
        )}
        {onToggleFullMap && (
          <button
            type="button"
            onClick={onToggleFullMap}
            aria-label={fullMap ? "Exit full screen" : "Full screen map"}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-700 shadow-md hover:bg-slate-50"
          >
            {fullMap ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        )}
        {extraFloatingControl}
      </div>
    </div>
  );
}
