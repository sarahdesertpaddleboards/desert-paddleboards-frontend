/**
 * GOOGLE MAPS FRONTEND INTEGRATION - ESSENTIAL GUIDE
 *
 * USAGE FROM PARENT COMPONENT:
 * ======
 *
 * const mapRef = useRef<google.maps.Map | null>(null);
 *
 * <MapView
 *   initialCenter={{ lat: 40.7128, lng: -74.0060 }}
 *   initialZoom={15}
 *   onMapReady={(map) => {
 *     mapRef.current = map; // Store to control map from parent anytime, google map itself is in charge of the re-rendering, not react state.
 * </MapView>
 *
 * ======
 * Available Libraries and Core Features:
 * -------------------------------
 * 📍 MARKER (from `marker` library)
 * - Attaches to map using { map, position }
 * new google.maps.marker.AdvancedMarkerElement({
 *   map,
 *   position: { lat: 37.7749, lng: -122.4194 },
 *   title: "San Francisco",
 * });
 *
 * -------------------------------
 * 🏢 PLACES (from `places` library)
 * - Does not attach directly to map; use data with your map manually.
 * const place = new google.maps.places.Place({ id: PLACE_ID });
 * await place.fetchFields({ fields: ["displayName", "location"] });
 * map.setCenter(place.location);
 * new google.maps.marker.AdvancedMarkerElement({ map, position: place.location });
 *
 * -------------------------------
 * 🧭 GEOCODER (from `geocoding` library)
 * - Standalone service; manually apply results to map.
 * const geocoder = new google.maps.Geocoder();
 * geocoder.geocode({ address: "New York" }, (results, status) => {
 *   if (status === "OK" && results[0]) {
 *     map.setCenter(results[0].geometry.location);
 *     new google.maps.marker.AdvancedMarkerElement({
 *       map,
 *       position: results[0].geometry.location,
 *     });
 *   }
 * });
 *
 * -------------------------------
 * 📐 GEOMETRY (from `geometry` library)
 * - Pure utility functions; not attached to map.
 * const dist = google.maps.geometry.spherical.computeDistanceBetween(p1, p2);
 *
 * -------------------------------
 * 🛣️ ROUTES (from `routes` library)
 * - Combines DirectionsService (standalone) + DirectionsRenderer (map-attached)
 * const directionsService = new google.maps.DirectionsService();
 * const directionsRenderer = new google.maps.DirectionsRenderer({ map });
 * directionsService.route(
 *   { origin, destination, travelMode: "DRIVING" },
 *   (res, status) => status === "OK" && directionsRenderer.setDirections(res)
 * );
 *
 * -------------------------------
 * 🌦️ MAP LAYERS (attach directly to map)
 * - new google.maps.TrafficLayer().setMap(map);
 * - new google.maps.TransitLayer().setMap(map);
 * - new google.maps.BicyclingLayer().setMap(map);
 *
 * -------------------------------
 * ✅ SUMMARY
 * - “map-attached” → AdvancedMarkerElement, DirectionsRenderer, Layers.
 * - “standalone” → Geocoder, DirectionsService, DistanceMatrixService, ElevationService.
 * - “data-only” → Place, Geometry utilities.
 */

/// <reference types="@types/google.maps" />

import { useEffect, useRef } from "react";
import { usePersistFn } from "@/hooks/usePersistFn";
import { cn } from "@/lib/utils";

declare global {
  interface Window {
    google?: typeof google;
  }
}

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

// Load the Google Maps JS API exactly once. We cache a single promise so
// concurrent/repeat callers share one load (no "loaded multiple times" /
// "already defined" spam), and we REMOVE the bootstrap <script> after it
// loads — leaving it in the DOM conflicts with Google's own library loader
// and leaves new google.maps.Map() silently producing no map.
let mapsScriptPromise: Promise<void> | null = null;

export function loadMapScript(): Promise<void> {
  if (typeof window !== "undefined" && window.google?.maps?.Map) {
    return Promise.resolve();
  }
  if (mapsScriptPromise) return mapsScriptPromise;

  mapsScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    // Classic loading (no loading=async): onload fires when the API +
    // libraries are ready, so new google.maps.Map works immediately.
    script.src = `https://maps.googleapis.com/maps/api/js?key=${API_KEY}&v=weekly&libraries=marker,places,geocoding,geometry`;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = () => {
      resolve();
      script.remove();
    };
    script.onerror = () => {
      mapsScriptPromise = null; // allow a retry on a later mount
      reject(new Error("Failed to load Google Maps script"));
    };
    document.head.appendChild(script);
  });
  return mapsScriptPromise;
}

interface MapViewProps {
  className?: string;
  initialCenter?: google.maps.LatLngLiteral;
  initialZoom?: number;
  onMapReady?: (map: google.maps.Map) => void;
  /** Called if the map fails to load or render (e.g. a Maps API/account
   *  issue), so the parent can hide the empty map area gracefully. */
  onUnavailable?: () => void;
}

export function MapView({
  className,
  initialCenter = { lat: 37.7749, lng: -122.4194 },
  initialZoom = 12,
  onMapReady,
  onUnavailable,
}: MapViewProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);

  const init = usePersistFn(async () => {
    if (map.current) return; // already initialised — never create the map twice
    try {
      await loadMapScript();
    } catch {
      onUnavailable?.();
      return;
    }
    if (map.current || !mapContainer.current) return;
    map.current = new window.google.maps.Map(mapContainer.current, {
      zoom: initialZoom,
      center: initialCenter,
      mapTypeControl: true,
      fullscreenControl: true,
      zoomControl: true,
      streetViewControl: true,
      // Real project Map ID (vector, JavaScript) under the polar-cargo Cloud
      // project — required for AdvancedMarkerElement to render. The previous
      // "DEMO_MAP_ID" placeholder renders tiles but silently drops markers on
      // a real (referrer-restricted) domain. Map IDs are public identifiers.
      mapId: "e25c1a7a2912c3c0afc55fee",
    });
    if (onMapReady) {
      onMapReady(map.current);
    }
    // The Maps API can silently fail to render (no error) on an account/billing
    // issue, so hide the box if nothing ever draws. Wait for "tilesloaded":
    // the vector Map ID often takes longer than 4s on a cold first visit, and
    // the old 4s .gm-style check hid maps that were about to appear.
    let rendered = false;
    window.google.maps.event.addListenerOnce(map.current, "tilesloaded", () => {
      rendered = true;
    });
    window.setTimeout(() => {
      if (rendered || mapContainer.current?.querySelector(".gm-style")) return;
      onUnavailable?.();
    }, 15000);
  });

  // Lazy-load: only fetch the (heavy) Google Maps script when the map is
  // about to scroll into view, not on every page load. Falls back to loading
  // straight away where IntersectionObserver isn't available.
  useEffect(() => {
    const el = mapContainer.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      init();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          init();
        }
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [init]);

  return (
    <div ref={mapContainer} className={cn("w-full h-[500px]", className)} />
  );
}
