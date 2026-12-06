'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  MessageSquare,
  Phone,
  Share2,
  ShieldCheck,
  Star,
} from 'lucide-react';

export interface DriverIdentityInfo {
  name: string;
  avatarUrl?: string | null;
  rating: number;
  totalTrips: number;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleColor: string;
  vehiclePlate: string;
  phone?: string | null;
}

export interface DriverAssignedCardProps {
  driver: DriverIdentityInfo | null;
  securityPin: string;
  trackingToken: string;
  rideStatus: 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS' | 'ALERT_ACTIVE';
  etaText?: string;
  onCallDriver?: () => void;
  onOpenChat?: () => void;
}

export function DriverAssignedCard({
  driver,
  securityPin,
  trackingToken,
  rideStatus,
  etaText,
  onCallDriver,
  onOpenChat,
}: DriverAssignedCardProps) {
  const [imgError, setImgError] = useState(false);

  if (!driver) {
    return (
      <div className="w-full rounded-2xl bg-white border border-slate-200 shadow-xl p-4 animate-pulse space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-200" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-40 bg-slate-200 rounded" />
            <div className="h-3 w-28 bg-slate-200 rounded" />
          </div>
        </div>
        <div className="h-12 w-full bg-slate-100 rounded-xl" />
      </div>
    );
  }

  const initials = driver.name
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const handleShareLive = () => {
    const origin =
      typeof window !== 'undefined'
        ? window.location.origin
        : 'https://sara-constructora.vercel.app';
    const url = `${origin}/fletes/track/${encodeURIComponent(trackingToken)}`;
    const text = `Viajo seguro con GoBee. Conductor: ${driver.name} · ${driver.vehicleBrand} ${driver.vehicleModel} (${driver.vehicleColor}) · Placa ${driver.vehiclePlate}. Sigue mi viaje en vivo: ${url}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      void navigator.share({ title: 'Mi viaje GoBee en vivo', text, url }).catch(() => {});
    } else if (typeof window !== 'undefined') {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <section
      aria-label="Conductor asignado"
      className="w-full rounded-2xl bg-white border-2 border-[#F59E0B]/60 shadow-2xl p-4 space-y-3.5 text-[#0F172A]"
    >
      {/* Cabecera de estado */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDBE3B]/25 text-[#0F172A] px-3 py-1 text-xs font-black">
          <ShieldCheck className="w-4 h-4 text-[#D97706]" />
          {rideStatus === 'ARRIVED'
            ? 'Conductor en el punto'
            : rideStatus === 'IN_PROGRESS'
            ? 'Viaje en curso'
            : etaText || 'Conductor en camino'}
        </span>

        {/* PIN de Seguridad */}
        <div className="flex items-center gap-1.5 rounded-xl bg-[#0F172A] text-white px-3 py-1.5">
          <span className="text-[11px] font-bold text-slate-300 uppercase">PIN</span>
          <span className="text-base font-black font-mono tracking-widest text-[#FDBE3B]">
            {securityPin}
          </span>
        </div>
      </div>

      {/* Identidad del Conductor + Placa */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            {driver.avatarUrl && !imgError ? (
              <img
                src={driver.avatarUrl}
                alt={driver.name}
                onError={() => setImgError(true)}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-[#F59E0B]"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-[#0F172A] text-[#FDBE3B] font-black text-lg flex items-center justify-center border-2 border-[#F59E0B]">
                {initials || 'GB'}
              </div>
            )}
            <span
              title="Verificado ANT"
              className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center border-2 border-white shadow"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          </div>

          <div className="min-w-0">
            <h4 className="text-base font-black truncate text-[#0F172A]">
              {driver.name}
            </h4>
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
              <span className="inline-flex items-center gap-1 text-[#D97706]">
                <Star className="w-3.5 h-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                {driver.rating.toFixed(1)}
              </span>
              <span>·</span>
              <span>{driver.totalTrips} viajes</span>
            </div>
            <p className="text-sm font-semibold text-slate-700 truncate mt-0.5">
              {driver.vehicleBrand} {driver.vehicleModel} · {driver.vehicleColor}
            </p>
          </div>
        </div>

        {/* Matrícula de alta legibilidad */}
        <div className="shrink-0 rounded-xl bg-slate-50 border-2 border-[#0F172A] px-3 py-1.5 text-center shadow-sm">
          <span className="block text-[9px] font-black uppercase tracking-wider text-slate-500">
            ECUADOR
          </span>
          <span className="block text-base font-black font-mono tracking-widest text-[#0F172A]">
            {driver.vehiclePlate}
          </span>
        </div>
      </div>

      {/* Acciones táctiles >= 48px */}
      <div className="grid grid-cols-3 gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            if (onCallDriver) onCallDriver();
            else if (driver.phone) window.location.href = `tel:${driver.phone}`;
          }}
          className="min-h-[48px] rounded-2xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition-colors"
        >
          <Phone className="w-4 h-4 text-[#FDBE3B]" />
          <span>Llamar</span>
        </button>

        <button
          type="button"
          onClick={onOpenChat}
          className="min-h-[48px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-bold text-sm flex items-center justify-center gap-1.5 transition-colors"
        >
          <MessageSquare className="w-4 h-4 text-[#D97706]" />
          <span>Chat</span>
        </button>

        <button
          type="button"
          onClick={handleShareLive}
          className="min-h-[48px] rounded-2xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#0F172A] font-black text-sm flex items-center justify-center gap-1.5 transition-colors"
        >
          <Share2 className="w-4 h-4" />
          <span>Compartir</span>
        </button>
      </div>
    </section>
  );
}
