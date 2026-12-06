'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Navigation,
  Ruler,
  ShieldCheck,
  Star,
  Wallet,
  Zap,
} from 'lucide-react';

export interface IncomingRideOfferData {
  rideId: string;
  isChained?: boolean;
  serviceTier: 'GO' | 'XL' | 'EXPRESS' | 'CARGO';
  netEarningsUsd: number;
  totalFareUsd: number;
  platformFeeUsd: number;
  distanceKm: number;
  pickupDistanceKm: number;
  pickupEtaMin: number;
  routePreference: 'FASTEST' | 'SHORTEST';
  paymentMethod: 'Efectivo' | 'Deuna!' | 'PayPhone' | 'Tarjeta';
  originAddress: string;
  destinationAddress: string;
  passenger: {
    name: string;
    avatarUrl?: string | null;
    rating: number;
    totalTrips: number;
    verified: boolean;
  };
}

export interface IncomingRideOfferCardProps {
  offer: IncomingRideOfferData;
  onAccept: (rideId: string) => void;
  onDismiss: (rideId: string) => void;
  countdownSeconds?: number;
}

export function IncomingRideOfferCard({
  offer,
  onAccept,
  onDismiss,
  countdownSeconds = 15,
}: IncomingRideOfferCardProps) {
  const [secondsLeft, setSecondsLeft] = useState(countdownSeconds);

  useEffect(() => {
    setSecondsLeft(countdownSeconds);
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onDismiss(offer.rideId);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [offer.rideId, countdownSeconds, onDismiss]);

  const progressPct = Math.max(0, Math.min(100, (secondsLeft / countdownSeconds) * 100));
  const usdPerKm =
    offer.distanceKm > 0 ? (offer.netEarningsUsd / offer.distanceKm).toFixed(2) : '0.00';
  const initials = offer.passenger.name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      role="dialog"
      aria-label="Nueva solicitud de viaje GoBee"
      className="w-full max-w-lg mx-auto rounded-3xl bg-[#0F172A] border-2 border-[#F59E0B] text-white shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden"
    >
      {/* Barra de cuenta regresiva 15s */}
      <div className="h-2.5 w-full bg-slate-800">
        <div
          className="h-full bg-gradient-to-r from-[#D97706] via-[#FDBE3B] to-emerald-400 transition-all duration-1000 linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="p-5 space-y-4">
        {/* Encabezado: Modalidad + Ruta elegida + Tiempo restante */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[#F59E0B] text-[#0F172A] font-black text-xs uppercase">
              {offer.isChained ? 'Viaje Encadenado' : `GoBee ${offer.serviceTier}`}
            </span>
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-800 text-[#FDBE3B] font-bold text-xs border border-slate-700">
              {offer.routePreference === 'FASTEST' ? (
                <>
                  <Zap className="w-3.5 h-3.5" /> ⚡ Menor tráfico
                </>
              ) : (
                <>
                  <Ruler className="w-3.5 h-3.5" /> 📏 Más corta
                </>
              )}
            </span>
          </div>
          <span className="font-mono font-black text-sm text-[#FDBE3B] tabular-nums">
            {secondsLeft}s
          </span>
        </div>

        {/* Ganancia Neta Gigante + Desglose */}
        <div className="rounded-2xl bg-slate-900/90 border border-[#F59E0B]/40 p-4 flex items-center justify-between gap-3">
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              Ganancia Neta Garantizada
            </span>
            <span className="block text-3xl sm:text-4xl font-black text-[#FDBE3B] font-mono tabular-nums">
              +${offer.netEarningsUsd.toFixed(2)}{' '}
              <span className="text-base font-extrabold text-amber-200">netos</span>
            </span>
            <span className="block text-xs font-semibold text-slate-300 mt-1">
              Cliente paga ${offer.totalFareUsd.toFixed(2)} · Comisión -${offer.platformFeeUsd.toFixed(2)}
            </span>
          </div>

          <div className="text-right shrink-0 space-y-1">
            <span className="inline-block px-3 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono font-black text-sm">
              ${usdPerKm}/km
            </span>
            <span className="block text-xs font-bold text-slate-300">
              <Wallet className="w-3.5 h-3.5 inline mr-1 text-[#FDBE3B]" />
              {offer.paymentMethod}
            </span>
          </div>
        </div>

        {/* Perfil Verificado del Pasajero */}
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-900/60 border border-slate-800 p-3.5">
          <div className="flex items-center gap-3 min-w-0">
            {offer.passenger.avatarUrl ? (
              <img
                src={offer.passenger.avatarUrl}
                alt={offer.passenger.name}
                className="w-12 h-12 rounded-2xl object-cover border-2 border-[#F59E0B]"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-[#FDBE3B]/20 text-[#FDBE3B] border border-[#F59E0B]/40 flex items-center justify-center font-black text-base shrink-0">
                {initials || 'P'}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-black text-white truncate">
                  {offer.passenger.name}
                </span>
                {offer.passenger.verified && (
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                <span className="inline-flex items-center gap-1 text-[#FDBE3B]">
                  <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                  {offer.passenger.rating.toFixed(1)}
                </span>
                <span>·</span>
                <span>{offer.passenger.totalTrips} viajes</span>
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="block text-xs font-black text-[#FDBE3B]">
              a {offer.pickupDistanceKm.toFixed(1)} km · {offer.pickupEtaMin} min
            </span>
            <span className="block text-xs font-semibold text-slate-400">
              Viaje de {offer.distanceKm.toFixed(1)} km
            </span>
          </div>
        </div>

        {/* Origen y Destino */}
        <div className="space-y-2 text-sm">
          <div className="flex items-start gap-2.5">
            <Navigation className="w-4 h-4 text-emerald-400 mt-1 shrink-0" />
            <p className="font-bold text-white leading-snug">{offer.originAddress}</p>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-[#F59E0B] mt-1 shrink-0" />
            <p className="font-semibold text-slate-300 leading-snug">{offer.destinationAddress}</p>
          </div>
        </div>

        {/* Botones Gigantes >= 56px */}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onDismiss(offer.rideId)}
            className="min-h-[56px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-base transition-colors"
          >
            Omitir
          </button>
          <button
            type="button"
            onClick={() => onAccept(offer.rideId)}
            className="col-span-2 min-h-[56px] rounded-2xl bg-[#F59E0B] hover:bg-[#FDBE3B] text-[#0F172A] font-black text-lg flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-[0.99]"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>Aceptar Viaje</span>
          </button>
        </div>
      </div>
    </div>
  );
}
