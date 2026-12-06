'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneCall, Share2, ShieldAlert, Radio, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useForensicTelemetry } from '@/hooks/gobee/useForensicTelemetry';

export interface BidirectionalSosSystemProps {
  role: 'PASSENGER' | 'DRIVER';
  rideId: string;
  rideStatus: string;
  trackingToken?: string;
  speedKmh?: number;
  currentLocation?: { lat: number; lng: number } | null;
}

const HOLD_DURATION_MS = 2500;

export function BidirectionalSosSystem({
  role,
  rideId,
  rideStatus,
  trackingToken,
  speedKmh = 0,
  currentLocation = null,
}: BidirectionalSosSystemProps) {
  const [holdProgress, setHoldProgress] = useState(0);
  const [sosAlertId, setSosAlertId] = useState<string | null>(null);
  const [isSilentAlert, setIsSilentAlert] = useState(false);
  const [nearbySupportCount, setNearbySupportCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const holdStartRef = useRef<number>(0);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tapTimestampsRef = useRef<number[]>([]);

  const isVisibleForRole =
    role === 'DRIVER'
      ? ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'ALERT_ACTIVE'].includes(rideStatus)
      : ['ARRIVED', 'IN_PROGRESS', 'ALERT_ACTIVE'].includes(rideStatus);

  const { queuedCount, audioChunksUploaded } = useForensicTelemetry({
    sosAlertId,
    isActive: Boolean(sosAlertId),
    recordAudio: true,
    fallbackLocation: currentLocation,
  });

  const broadcastEmergencyChannel = useCallback(
    async (payload: Record<string, unknown>) => {
      try {
        const supabase = createClient();
        const channel = supabase.channel('sos-emergency-channel', {
          config: { broadcast: { self: false, ack: true } },
        });
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 1200);
          channel.subscribe((st) => {
            if (st === 'SUBSCRIBED' || st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') {
              clearTimeout(timer);
              resolve();
            }
          });
        });
        await channel.send({
          type: 'broadcast',
          event: 'sos_alert',
          payload,
        });
        await supabase.removeChannel(channel);
      } catch {
        // Silencioso si no hay conexión
      }
    },
    []
  );

  const triggerSos = useCallback(
    async (silent: boolean) => {
      if (sosAlertId) return;

      const resolveCoords = (): Promise<{ lat: number; lng: number }> =>
        new Promise((resolve) => {
          if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
            navigator.geolocation.getCurrentPosition(
              (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
              () => resolve(currentLocation || { lat: -0.1807, lng: -78.4678 }),
              { enableHighAccuracy: true, timeout: 3500 }
            );
          } else {
            resolve(currentLocation || { lat: -0.1807, lng: -78.4678 });
          }
        });

      const coords = await resolveCoords();
      try {
        const res = await fetch('/api/fletes/sos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rideId,
            triggeredBy: role,
            isSilent: silent,
            lat: coords.lat,
            lng: coords.lng,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          success?: boolean;
          alert?: { id: string };
          nearbyDrivers?: unknown[];
          trackingToken?: string;
        } | null;

        if (res.ok && data?.alert?.id) {
          setSosAlertId(data.alert.id);
          setIsSilentAlert(silent);
          const supportCount = Array.isArray(data.nearbyDrivers)
            ? data.nearbyDrivers.length
            : 0;
          setNearbySupportCount(supportCount);

          if (!silent) {
            setStatusMessage(
              role === 'DRIVER' && supportCount > 0
                ? `Alerta enviada al Centro Grupo Sara y a ${supportCount} conductores cercanos.`
                : 'Alerta SOS activa. Central Grupo Sara rastreando tu GPS cada 3 s.'
            );
          }

          await broadcastEmergencyChannel({
            sosAlertId: data.alert.id,
            rideId,
            triggeredBy: role,
            isSilent: silent,
            lat: coords.lat,
            lng: coords.lng,
            trackingToken: data.trackingToken || trackingToken || null,
            nearbyDrivers: data.nearbyDrivers || [],
            createdAt: new Date().toISOString(),
          });
        }
      } catch {
        if (!silent) {
          setStatusMessage('Sin conexión estable. Llama al 911 si necesitas ayuda inmediata.');
        }
      }
    },
    [sosAlertId, currentLocation, rideId, role, trackingToken, broadcastEmergencyChannel]
  );

  const stopHold = useCallback(() => {
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldProgress(0);
  }, []);

  const startHold = useCallback(() => {
    if (sosAlertId) return;
    holdStartRef.current = Date.now();
    holdIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartRef.current;
      const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        stopHold();
        void triggerSos(false);
      }
    }, 40);
  }, [sosAlertId, stopHold, triggerSos]);

  useEffect(() => () => stopHold(), [stopHold]);

  // Triple toque rápido sobre el indicador de velocidad para activación silenciosa del conductor
  const handleSpeedTap = () => {
    if (role !== 'DRIVER' || sosAlertId) return;
    const now = Date.now();
    const recent = tapTimestampsRef.current.filter((t) => now - t < 1200);
    recent.push(now);
    tapTimestampsRef.current = recent;
    if (recent.length >= 3) {
      tapTimestampsRef.current = [];
      void triggerSos(true);
    }
  };

  const handleShareTrustedContacts = () => {
    if (!trackingToken) return;
    const shareUrl = `https://sara-constructora.vercel.app/fletes/track/${encodeURIComponent(
      trackingToken
    )}`;
    const text = `Emergencia GoBee: Sigue mi ubicación en tiempo real aquí: ${shareUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      void navigator.share({ title: 'GoBee SOS en Vivo', text, url: shareUrl }).catch(() => {});
    } else if (typeof window !== 'undefined') {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }
  };

  if (!isVisibleForRole) return null;

  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (holdProgress / 100) * circumference;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {role === 'DRIVER' && (
          <button
            type="button"
            onClick={handleSpeedTap}
            aria-label="Indicador de velocidad"
            className="min-h-[48px] px-3.5 rounded-2xl bg-[#0F172A] text-white border border-slate-700 flex items-center gap-1.5 font-mono tabular-nums select-none"
          >
            <span className="text-base font-black">{Math.round(speedKmh)}</span>
            <span className="text-[11px] text-slate-400">km/h</span>
          </button>
        )}

        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          aria-label="Mantener presionado 2.5 segundos para activar alerta SOS"
          className={`relative min-h-[48px] px-4 rounded-2xl font-black text-sm flex items-center gap-2.5 select-none transition-colors shadow-lg ${
            sosAlertId && !isSilentAlert
              ? 'bg-red-600 text-white animate-pulse'
              : 'bg-[#0F172A] hover:bg-slate-900 text-white border border-red-500/60'
          }`}
        >
          <span className="relative inline-flex items-center justify-center w-11 h-11">
            <svg className="w-11 h-11 -rotate-90" viewBox="0 0 48 48">
              <circle
                cx="24"
                cy="24"
                r={radius}
                stroke="rgba(239,68,68,0.28)"
                strokeWidth="4"
                fill="none"
              />
              <circle
                cx="24"
                cy="24"
                r={radius}
                stroke="#EF4444"
                strokeWidth="4"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
              />
            </svg>
            <ShieldAlert className="w-5 h-5 text-red-500 absolute" />
          </span>
          <span className="text-left leading-tight">
            <span className="block">
              {sosAlertId && !isSilentAlert ? 'SOS ACTIVO' : 'SOS 2.5s'}
            </span>
            <span className="block text-[11px] font-medium text-slate-300">
              {sosAlertId && !isSilentAlert ? 'Telemetría 3s en vivo' : 'Mantén presionado'}
            </span>
          </span>
        </button>
      </div>

      {/* Panel visible solo cuando no es alerta silenciosa de conductor */}
      {sosAlertId && !isSilentAlert && (
        <div className="rounded-2xl bg-red-950/95 border border-red-500/50 text-white p-3.5 space-y-2.5 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-red-200">
              <Radio className="w-4 h-4 text-red-400 animate-ping" />
              <span>{statusMessage || 'Emergencia en curso'}</span>
            </div>
            <span className="text-[11px] font-mono text-red-200">
              Audio: {audioChunksUploaded} · Cola: {queuedCount}
            </span>
          </div>

          {nearbySupportCount > 0 && (
            <p className="text-xs text-amber-300 flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {nearbySupportCount} conductores cercanos notificados en mapa
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <a
              href="tel:911"
              className="min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <PhoneCall className="w-4 h-4" />
              Llamar ECU 911
            </a>
            <button
              type="button"
              onClick={handleShareTrustedContacts}
              disabled={!trackingToken}
              className="min-h-[44px] rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-4 h-4" />
              Compartir enlace
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
