'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, XCircle } from 'lucide-react';

export interface WaitingTimerBannerProps {
  serviceTier: 'GO' | 'XL' | 'EXPRESS' | 'CARGO';
  arrivedAtIso: string;
  onCancelNoShow?: (waitingSeconds: number, compensationUsd: number) => void;
}

export function WaitingTimerBanner({
  serviceTier,
  arrivedAtIso,
  onCancelNoShow,
}: WaitingTimerBannerProps) {
  const courtesySeconds = serviceTier === 'CARGO' ? 600 : 180;
  const perMinuteSurcharge = serviceTier === 'CARGO' ? 0.35 : 0.15;
  const noShowCompensation = serviceTier === 'CARGO' ? 3.5 : 1.5;

  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const startMs = new Date(arrivedAtIso).getTime() || Date.now();
    const update = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [arrivedAtIso]);

  const overCourtesy = elapsedSeconds > courtesySeconds;
  const extraMinutes = overCourtesy
    ? Math.ceil((elapsedSeconds - courtesySeconds) / 60)
    : 0;
  const surchargeUsd = Number((extraMinutes * perMinuteSurcharge).toFixed(2));

  const formatMmSs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const remainingCourtesy = Math.max(0, courtesySeconds - elapsedSeconds);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border-2 p-4 space-y-3 transition-colors ${
        overCourtesy
          ? 'bg-red-950/90 border-red-500 text-white'
          : 'bg-[#0F172A] border-[#F59E0B] text-white'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {overCourtesy ? (
            <AlertTriangle className="w-6 h-6 text-red-400 shrink-0" />
          ) : (
            <Clock className="w-6 h-6 text-[#FDBE3B] shrink-0" />
          )}
          <div>
            <p className="text-sm font-black">
              {overCourtesy
                ? 'Tiempo de espera adicional'
                : 'Esperando al pasajero (cortesía)'}
            </p>
            <p className="text-xs font-semibold text-slate-300">
              {overCourtesy
                ? `Recargo acumulado: +$${surchargeUsd.toFixed(2)} USD`
                : `Cortesía gratuita restante: ${formatMmSs(remainingCourtesy)}`}
            </p>
          </div>
        </div>

        <span
          className={`text-2xl font-black font-mono tabular-nums ${
            overCourtesy ? 'text-red-300' : 'text-[#FDBE3B]'
          }`}
        >
          {formatMmSs(elapsedSeconds)}
        </span>
      </div>

      {overCourtesy && onCancelNoShow && (
        <button
          type="button"
          onClick={() => onCancelNoShow(elapsedSeconds, noShowCompensation)}
          className="w-full min-h-[52px] rounded-2xl bg-red-600 hover:bg-red-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg"
        >
          <XCircle className="w-5 h-5" />
          <span>
            Cancelar por ausencia del pasajero (+${noShowCompensation.toFixed(2)} comp.)
          </span>
        </button>
      )}
    </div>
  );
}
