'use client';

import React, { useState } from 'react';
import { Compass, Loader2, MapPin, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { SaraFreightRoutingService } from '@/lib/services/saraFreightRoutingService';

export interface DestinationFilterBarProps {
  userId: string;
  isActive: boolean;
  destinationLabel?: string;
  onFilterChanged: (active: boolean, target?: { label: string; lat: number; lng: number }) => void;
}

export function DestinationFilterBar({
  userId,
  isActive,
  destinationLabel = '',
  onFilterChanged,
}: DestinationFilterBarProps) {
  const [query, setQuery] = useState(destinationLabel);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const results = await SaraFreightRoutingService.buscarSugerenciasDireccion(query.trim());
      if (!results || results.length === 0) {
        setErrorMsg('No se encontró ese destino. Intenta con un cantón o sector.');
        return;
      }
      const best = results[0];
      const supabase = createClient();
      await supabase
        .from('driver_profiles')
        .update({
          destination_filter_active: true,
          destination_filter_point: `SRID=4326;POINT(${best.lng} ${best.lat})`,
        })
        .eq('user_id', userId);

      setQuery(best.titulo);
      onFilterChanged(true, { label: best.titulo, lat: best.lat, lng: best.lng });
    } catch {
      setErrorMsg('No se pudo activar el filtro rumbo a destino.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      const supabase = createClient();
      await supabase
        .from('driver_profiles')
        .update({
          destination_filter_active: false,
          destination_filter_point: null,
        })
        .eq('user_id', userId);
      setQuery('');
      onFilterChanged(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleActivate}
      className="rounded-2xl bg-[#0F172A] border border-slate-800 p-3.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#FDBE3B]">
          <Compass className="w-4 h-4" />
          Rumbo a Mi Destino
        </span>
        {isActive && (
          <button
            type="button"
            onClick={handleClear}
            className="text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" /> Desactivar
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <MapPin className="w-4 h-4 text-[#FDBE3B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ej. Cariamanga, Loja Centro..."
            className="w-full min-h-[48px] rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3 text-sm text-white focus:border-[#F59E0B] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={saving || !query.trim()}
          className="min-h-[48px] px-4 rounded-xl bg-[#F59E0B] hover:bg-[#FDBE3B] disabled:opacity-50 text-[#0F172A] font-black text-xs shrink-0 flex items-center gap-1.5"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Fijar'}
        </button>
      </div>

      {errorMsg && <p className="text-xs text-red-300 font-semibold">{errorMsg}</p>}
    </form>
  );
}
