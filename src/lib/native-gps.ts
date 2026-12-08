'use client';

/**
 * Servicio de Geolocalización Nativa en Segundo Plano — GoBee Conductor (Capacitor 6+)
 * Detecta Capacitor.isNativePlatform(), activa Foreground Service en Android
 * ("GoBee Conductor activo · Buscando viajes") y envía telemetría suavizada cada 3-5s
 * a Supabase Realtime Broadcast ahorrando batería cuando el vehículo está detenido.
 */

import { createClient } from '@/lib/supabase/client';

export interface NativeGpsPoint {
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  accuracy: number;
  timestamp: number;
}

interface CapacitorBridgeGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    BackgroundGeolocation?: {
      addWatcher: (
        options: Record<string, unknown>,
        callback: (location?: Record<string, unknown>, error?: { code?: string; message?: string }) => void
      ) => Promise<string>;
      removeWatcher: (options: { id: string }) => Promise<void>;
    };
  };
}

function getCapacitorBridge(): CapacitorBridgeGlobal | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorBridgeGlobal }).Capacitor;
  return cap || null;
}

export function isNativeCapacitorPlatform(): boolean {
  try {
    const cap = getCapacitorBridge();
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export class GobeeNativeGpsService {
  private watcherId: string | null = null;
  private webWatchId: number | null = null;
  private lastBroadcastAt = 0;
  private smoothedLat: number | null = null;
  private smoothedLng: number | null = null;
  private lastBroadcastPoint: { lat: number; lng: number } | null = null;
  private channel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null;

  async start(driverId: string, onPoint?: (pt: NativeGpsPoint) => void): Promise<{ mode: 'capacitor_bg' | 'web_gps' }> {
    const supabase = createClient();
    this.channel = supabase.channel(`gobee:driver-telemetry:${driverId}`, {
      config: { broadcast: { self: false } },
    });
    this.channel.subscribe();

    const processRawCoordinate = (raw: NativeGpsPoint) => {
      // Filtro exponencial (EMA) de suavizado para evitar saltos GPS en zonas andinas
      const alpha = 0.35;
      if (this.smoothedLat === null || this.smoothedLng === null) {
        this.smoothedLat = raw.lat;
        this.smoothedLng = raw.lng;
      } else {
        this.smoothedLat = alpha * raw.lat + (1 - alpha) * this.smoothedLat;
        this.smoothedLng = alpha * raw.lng + (1 - alpha) * this.smoothedLng;
      }

      const smoothed: NativeGpsPoint = {
        ...raw,
        lat: Number(this.smoothedLat.toFixed(6)),
        lng: Number(this.smoothedLng.toFixed(6)),
      };

      onPoint?.(smoothed);

      const now = Date.now();
      const elapsedMs = now - this.lastBroadcastAt;

      // Ahorro de batería: si el vehículo está detenido (< 8m de movimiento), emitir solo cada 20s
      const movedMeters = this.lastBroadcastPoint
        ? haversineMeters(
            this.lastBroadcastPoint.lat,
            this.lastBroadcastPoint.lng,
            smoothed.lat,
            smoothed.lng
          )
        : 999;

      const isStationary = movedMeters < 8 && smoothed.speedKmh < 3;
      const minIntervalMs = isStationary ? 20000 : 3500;

      if (elapsedMs >= minIntervalMs) {
        this.lastBroadcastAt = now;
        this.lastBroadcastPoint = { lat: smoothed.lat, lng: smoothed.lng };
        void this.channel?.send({
          type: 'broadcast',
          event: 'driver_location',
          payload: {
            driver_id: driverId,
            lat: smoothed.lat,
            lng: smoothed.lng,
            speed_kmh: smoothed.speedKmh,
            heading: smoothed.heading,
            is_stationary: isStationary,
            recorded_at: new Date(now).toISOString(),
          },
        });
      }
    };

    const cap = getCapacitorBridge();
    if (isNativeCapacitorPlatform() && cap?.Plugins?.BackgroundGeolocation) {
      this.watcherId = await cap.Plugins.BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: 'GoBee Conductor activo · Buscando viajes',
          backgroundMessage: 'Compartiendo tu ubicación GPS en tiempo real para recibir solicitudes cercanas.',
          requestPermissions: true,
          stale: false,
          distanceFilter: 5,
        },
        (location, error) => {
          if (error || !location) return;
          processRawCoordinate({
            lat: Number(location.latitude),
            lng: Number(location.longitude),
            speedKmh: Math.max(0, Number(location.speed || 0) * 3.6),
            heading: Number(location.bearing || 0),
            accuracy: Number(location.accuracy || 15),
            timestamp: Number(location.time || Date.now()),
          });
        }
      );
      return { mode: 'capacitor_bg' };
    }

    // Fallback Web Geolocation API cuando corre en navegador PWA
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      this.webWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          processRawCoordinate({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            speedKmh: Math.max(0, (pos.coords.speed || 0) * 3.6),
            heading: pos.coords.heading || 0,
            accuracy: pos.coords.accuracy || 20,
            timestamp: pos.timestamp,
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    }

    return { mode: 'web_gps' };
  }

  async stop(): Promise<void> {
    const cap = getCapacitorBridge();
    if (this.watcherId && cap?.Plugins?.BackgroundGeolocation) {
      await cap.Plugins.BackgroundGeolocation.removeWatcher({ id: this.watcherId });
      this.watcherId = null;
    }
    if (this.webWatchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(this.webWatchId);
      this.webWatchId = null;
    }
    if (this.channel) {
      const supabase = createClient();
      await supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
