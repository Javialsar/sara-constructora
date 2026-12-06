'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Navigation } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useApproachVoiceAlerts } from '@/hooks/gobee/useApproachVoiceAlerts';

export interface LiveDriverPositionPayload {
  lat: number;
  lng: number;
  heading: number;
  speed: number;
  remaining_distance_m: number;
  remaining_duration_s: number;
}

export interface LiveApproachingDriverMarkerProps {
  rideId: string;
  rideStatus: string;
  driverName?: string;
  vehicleLabel?: string;
  vehicleColor?: string;
  plate?: string;
  isMuted: boolean;
  initialPosition?: { lat: number; lng: number } | null;
  onInterpolatedPosition?: (pos: {
    lat: number;
    lng: number;
    heading: number;
    remainingDistanceM: number | null;
    remainingDurationS: number | null;
  }) => void;
}

export function LiveApproachingDriverMarker({
  rideId,
  rideStatus,
  driverName,
  vehicleLabel,
  vehicleColor,
  plate,
  isMuted,
  initialPosition = null,
  onInterpolatedPosition,
}: LiveApproachingDriverMarkerProps) {
  const [remainingDistM, setRemainingDistM] = useState<number | null>(null);
  const [remainingDurS, setRemainingDurS] = useState<number | null>(null);
  const [currentHeading, setCurrentHeading] = useState<number>(0);

  const currentPosRef = useRef<{ lat: number; lng: number; heading: number } | null>(
    initialPosition ? { ...initialPosition, heading: 0 } : null
  );
  const targetPosRef = useRef<{ lat: number; lng: number; heading: number } | null>(
    initialPosition ? { ...initialPosition, heading: 0 } : null
  );
  const animStartRef = useRef<number>(0);
  const startPosRef = useRef<{ lat: number; lng: number; heading: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  useApproachVoiceAlerts({
    rideStatus,
    driverName,
    vehicleLabel,
    vehicleColor,
    plate,
    remainingDistanceM: remainingDistM,
    remainingDurationS: remainingDurS,
    isMuted,
  });

  // Suscripción Realtime Broadcast ride-tracking:[ride_id]
  useEffect(() => {
    if (!rideId || rideStatus !== 'ACCEPTED' || typeof window === 'undefined') return;

    const supabase = createClient();
    const channel = supabase
      .channel(`ride-tracking:${rideId}`, {
        config: { broadcast: { self: false, ack: false } },
      })
      .on('broadcast', { event: 'driver_location' }, (msg) => {
        const p = (msg?.payload || msg) as Partial<LiveDriverPositionPayload>;
        if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;

        startPosRef.current = currentPosRef.current || {
          lat: p.lat,
          lng: p.lng,
          heading: p.heading ?? 0,
        };
        targetPosRef.current = {
          lat: p.lat,
          lng: p.lng,
          heading: p.heading ?? 0,
        };
        animStartRef.current = performance.now();

        if (typeof p.remaining_distance_m === 'number') {
          setRemainingDistM(p.remaining_distance_m);
        }
        if (typeof p.remaining_duration_s === 'number') {
          setRemainingDurS(p.remaining_duration_s);
        }
        if (typeof p.heading === 'number') {
          setCurrentHeading(p.heading);
        }
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [rideId, rideStatus]);

  // Interpolación 60 FPS con requestAnimationFrame
  useEffect(() => {
    if (rideStatus !== 'ACCEPTED') return;
    const INTERPOLATION_MS = 2800;

    const tick = (now: number) => {
      const start = startPosRef.current;
      const target = targetPosRef.current;
      if (start && target) {
        const t = Math.min(1, (now - animStartRef.current) / INTERPOLATION_MS);
        const eased = 1 - Math.pow(1 - t, 2);
        const lat = start.lat + (target.lat - start.lat) * eased;
        const lng = start.lng + (target.lng - start.lng) * eased;
        const heading = start.heading + (target.heading - start.heading) * eased;

        currentPosRef.current = { lat, lng, heading };
        onInterpolatedPosition?.({
          lat,
          lng,
          heading,
          remainingDistanceM: remainingDistM,
          remainingDurationS: remainingDurS,
        });
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [rideStatus, onInterpolatedPosition, remainingDistM, remainingDurS]);

  if (rideStatus !== 'ACCEPTED') return null;

  const etaMinutes =
    remainingDurS !== null ? Math.max(1, Math.round(remainingDurS / 60)) : 3;
  const distDisplay =
    remainingDistM !== null
      ? remainingDistM >= 1000
        ? `${(remainingDistM / 1000).toFixed(1)} km`
        : `${Math.round(remainingDistM)} m`
      : 'En camino';

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-2 rounded-full bg-[#0F172A] text-white border-2 border-[#F59E0B] px-4 py-2 shadow-xl"
    >
      <span
        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#F59E0B] text-[#0F172A] transition-transform duration-300"
        style={{ transform: `rotate(${Math.round(currentHeading)}deg)` }}
      >
        <Navigation className="w-4 h-4 fill-[#0F172A]" />
      </span>
      <span className="text-xs sm:text-sm font-black tracking-tight tabular-nums">
        Llega en {etaMinutes} min · {distDisplay}
      </span>
    </div>
  );
}
