import { haversineDistanceMeters } from '@/lib/telemetry/geofencing';

export type GobeeServiceTier = 'GO' | 'XL' | 'EXPRESS' | 'CARGO';
export type RoutePreference = 'FASTEST' | 'SHORTEST';

export interface GeoCoordinate {
  lat: number;
  lng: number;
}

export interface DualRouteOption {
  preference: RoutePreference;
  label: string;
  durationMin: number;
  distanceKm: number;
  fareUsd: number;
  polyline: string;
  coordinates: [number, number][];
  source: 'mapbox' | 'osrm';
}

export interface DualRouteResult {
  fastest: DualRouteOption;
  shortest: DualRouteOption;
  defaultPreference: RoutePreference;
}

export interface RideCheckEvaluation {
  anomalyDetected: boolean;
  reason: 'DEVIATION_300M' | 'STOPPED_180S' | null;
  deviationMeters: number;
  stoppedSeconds: number;
  message: string | null;
}

export const TIER_DISPLAY_TITLES: Record<GobeeServiceTier, string> = {
  GO: 'Viaje Urbano',
  XL: 'Viaje XL',
  EXPRESS: 'Envío Express',
  CARGO: 'Flete On-Demand',
};

const FARE_RATES: Record<
  GobeeServiceTier,
  { base: number; perKm: number; min: number }
> = {
  GO: { base: 1.5, perKm: 0.42, min: 2.0 },
  XL: { base: 2.25, perKm: 0.58, min: 3.0 },
  EXPRESS: { base: 1.0, perKm: 0.3, min: 1.5 },
  CARGO: { base: 3.5, perKm: 0.85, min: 5.0 },
};

export function computeTierFareUsd(
  tier: GobeeServiceTier,
  distanceKm: number,
  weightTon = 0
): number {
  const cfg = FARE_RATES[tier];
  const weightSurcharge =
    tier === 'CARGO' ? Math.max(0, weightTon) * 1.25 : 0;
  const raw = cfg.base + Math.max(0.5, distanceKm) * cfg.perKm + weightSurcharge;
  return Number(Math.max(cfg.min, raw).toFixed(2));
}

export function decodePolyline(
  encoded: string,
  precision = 5
): [number, number][] {
  const coordinates: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const factor = Math.pow(10, precision);

  while (index < encoded.length) {
    let b = 0;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coordinates.push([lat / factor, lng / factor]);
  }
  return coordinates;
}

export function encodePolyline(
  coords: [number, number][],
  precision = 5
): string {
  const factor = Math.pow(10, precision);
  let output = '';
  let prevLat = 0;
  let prevLng = 0;

  const encodeValue = (val: number) => {
    let v = val < 0 ? ~(val << 1) : val << 1;
    while (v >= 0x20) {
      output += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    output += String.fromCharCode(v + 63);
  };

  for (const [lat, lng] of coords) {
    const iLat = Math.round(lat * factor);
    const iLng = Math.round(lng * factor);
    encodeValue(iLat - prevLat);
    encodeValue(iLng - prevLng);
    prevLat = iLat;
    prevLng = iLng;
  }
  return output;
}

interface RawRouteCandidate {
  durationSec: number;
  distanceMeters: number;
  polyline: string;
  coordinates: [number, number][];
  source: 'mapbox' | 'osrm';
}

async function fetchMapboxRoutes(
  origin: GeoCoordinate,
  destination: GeoCoordinate
): Promise<RawRouteCandidate[]> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;
  if (!token) return [];

  const url = `https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?alternatives=true&geometries=polyline&overview=full&access_token=${encodeURIComponent(
    token
  )}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    routes?: Array<{
      duration: number;
      distance: number;
      geometry: string;
    }>;
  } | null;

  if (!data?.routes || data.routes.length === 0) return [];
  return data.routes.map((r) => ({
    durationSec: Number(r.duration || 0),
    distanceMeters: Number(r.distance || 0),
    polyline: String(r.geometry || ''),
    coordinates: r.geometry ? decodePolyline(r.geometry, 5) : [],
    source: 'mapbox' as const,
  }));
}

async function fetchOsrmRoutes(
  origin: GeoCoordinate,
  destination: GeoCoordinate
): Promise<RawRouteCandidate[]> {
  const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?alternatives=true&overview=full&geometries=polyline`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6500) });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    routes?: Array<{
      duration: number;
      distance: number;
      geometry: string;
    }>;
  } | null;

  if (!data?.routes || data.routes.length === 0) return [];
  return data.routes.map((r) => ({
    durationSec: Number(r.duration || 0),
    distanceMeters: Number(r.distance || 0),
    polyline: String(r.geometry || ''),
    coordinates: r.geometry ? decodePolyline(r.geometry, 5) : [],
    source: 'osrm' as const,
  }));
}

function buildGeodesicFallback(
  origin: GeoCoordinate,
  destination: GeoCoordinate
): RawRouteCandidate {
  const straightMeters = haversineDistanceMeters(origin, destination);
  const roadMeters = Math.max(500, straightMeters * 1.32);
  const durationSec = Math.max(240, (roadMeters / 1000) * 145);
  const coords: [number, number][] = [
    [origin.lat, origin.lng],
    [destination.lat, destination.lng],
  ];
  return {
    durationSec,
    distanceMeters: roadMeters,
    polyline: encodePolyline(coords, 5),
    coordinates: coords,
    source: 'osrm',
  };
}

/**
 * Calcula simultáneamente dos rutas reales:
 * - Opción A (FASTEST): Menor tiempo estimado de llegada evitando tráfico.
 * - Opción B (SHORTEST): Menor kilometraje físico (predeterminada en CARGO).
 */
export async function calculateDualRoutes(
  origin: GeoCoordinate,
  destination: GeoCoordinate,
  serviceTier: GobeeServiceTier = 'GO',
  weightTon = 0
): Promise<DualRouteResult> {
  let candidates: RawRouteCandidate[] = [];
  try {
    candidates = await fetchMapboxRoutes(origin, destination);
  } catch {
    candidates = [];
  }

  if (candidates.length === 0) {
    try {
      candidates = await fetchOsrmRoutes(origin, destination);
    } catch {
      candidates = [];
    }
  }

  if (candidates.length === 0) {
    candidates = [buildGeodesicFallback(origin, destination)];
  }

  const fastestCandidate = [...candidates].sort(
    (a, b) => a.durationSec - b.durationSec
  )[0];
  const shortestCandidate = [...candidates].sort(
    (a, b) => a.distanceMeters - b.distanceMeters
  )[0];

  const toOption = (
    c: RawRouteCandidate,
    preference: RoutePreference,
    label: string
  ): DualRouteOption => {
    const distanceKm = Number(Math.max(0.5, c.distanceMeters / 1000).toFixed(2));
    const durationMin = Math.max(2, Math.round(c.durationSec / 60));
    return {
      preference,
      label,
      durationMin,
      distanceKm,
      fareUsd: computeTierFareUsd(serviceTier, distanceKm, weightTon),
      polyline: c.polyline,
      coordinates: c.coordinates,
      source: c.source,
    };
  };

  return {
    fastest: toOption(fastestCandidate, 'FASTEST', '⚡ Menor tráfico'),
    shortest: toOption(shortestCandidate, 'SHORTEST', '📏 Más corta'),
    defaultPreference: serviceTier === 'CARGO' ? 'SHORTEST' : 'FASTEST',
  };
}

/**
 * RideCheck: evalúa desvío > 300 m respecto a selected_polyline o detención > 180 s.
 */
export function evaluateRideCheckDeviation(params: {
  currentPos: GeoCoordinate;
  selectedPolyline: string | [number, number][];
  speedKmh: number;
  stoppedSeconds: number;
  isAuthorizedReroute?: boolean;
}): RideCheckEvaluation {
  if (params.isAuthorizedReroute) {
    return {
      anomalyDetected: false,
      reason: null,
      deviationMeters: 0,
      stoppedSeconds: params.stoppedSeconds,
      message: null,
    };
  }

  const routeCoords: [number, number][] = Array.isArray(params.selectedPolyline)
    ? params.selectedPolyline
    : decodePolyline(params.selectedPolyline, 5);

  let minDist = Infinity;
  for (const [lat, lng] of routeCoords) {
    const d = haversineDistanceMeters(params.currentPos, { lat, lng });
    if (d < minDist) minDist = d;
  }
  const deviationMeters = Number.isFinite(minDist) ? Math.round(minDist) : 0;

  if (deviationMeters > 300) {
    return {
      anomalyDetected: true,
      reason: 'DEVIATION_300M',
      deviationMeters,
      stoppedSeconds: params.stoppedSeconds,
      message: `Detectamos un desvío de ${deviationMeters} m fuera de tu ruta planificada. ¿Todo está bien?`,
    };
  }

  if (params.speedKmh < 2.5 && params.stoppedSeconds > 180) {
    return {
      anomalyDetected: true,
      reason: 'STOPPED_180S',
      deviationMeters,
      stoppedSeconds: params.stoppedSeconds,
      message: `El vehículo lleva ${Math.round(params.stoppedSeconds / 60)} min detenido fuera de ruta habitual. ¿Necesitas ayuda?`,
    };
  }

  return {
    anomalyDetected: false,
    reason: null,
    deviationMeters,
    stoppedSeconds: params.stoppedSeconds,
    message: null,
  };
}
