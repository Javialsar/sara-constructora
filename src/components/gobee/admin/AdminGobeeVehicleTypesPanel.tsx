'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import type { GobeeConfiguredVehicleType } from '@/app/api/gobee/vehicle-types/route';
import type { GobeeModalidadKey } from '@/lib/fletes/vehicleTaxonomy';

const MODALIDAD_OPTIONS: Array<{ id: GobeeModalidadKey; label: string }> = [
  { id: 'viajes', label: 'Viajes' },
  { id: 'mandaditos', label: 'Mandaditos' },
  { id: 'fletes', label: 'Fletes' },
  { id: 'renta', label: 'Renta' },
];

export function AdminGobeeVehicleTypesPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [vehicles, setVehicles] = useState<GobeeConfiguredVehicleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/gobee/vehicle-types?all=1', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.success && Array.isArray(data.vehicles)) {
        setVehicles(data.vehicles);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVehicles();
  }, [loadVehicles]);

  const handleAddVehicle = () => {
    const next: GobeeConfiguredVehicleType = {
      id: `VEH_${Date.now().toString().slice(-4)}`,
      label: 'Nuevo Tipo de Vehículo',
      subtitulo: 'Descripción corta del servicio',
      icono: '🚗',
      capacidadTexto: 'Hasta 4 pasajeros',
      licenciaAnt: 'Tipo B',
      tarifaBaseMinUSD: 1.75,
      costoKmUSD: 0.5,
      costoMinUSD: 0.08,
      tiempoLlegadaMinutos: 5,
      allowedModalidades: ['viajes'],
      popular: false,
      active: true,
    };
    setVehicles((prev) => [next, ...prev]);
  };

  const updateField = (idx: number, patch: Partial<GobeeConfiguredVehicleType>) => {
    setVehicles((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  const toggleModalidad = (idx: number, mod: GobeeModalidadKey) => {
    setVehicles((prev) =>
      prev.map((v, i) => {
        if (i !== idx) return v;
        const exists = v.allowedModalidades.includes(mod);
        const nextMods = exists
          ? v.allowedModalidades.filter((m) => m !== mod)
          : [...v.allowedModalidades, mod];
        return { ...v, allowedModalidades: nextMods };
      })
    );
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/gobee/vehicle-types', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vehicles }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setVehicles(data.vehicles);
        onToast?.('Tipos de vehículos guardados y sincronizados con Registro de Conductores y Pasajeros.');
      } else {
        onToast?.(data?.error || 'Error guardando tipos de vehículos.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
        <span className="text-sm font-bold">Cargando catálogo de Tipos de Vehículos...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div>
          <h2 className="font-display text-lg font-black text-slate-900 flex items-center gap-2">
            <Car className="w-5 h-5 text-amber-500" />
            Catálogo Maestro de Tipos de Vehículos GoBee
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Todo cambio aquí se sincroniza en vivo con el <strong>Registro del Conductor</strong> y con las tarjetas de selección del <strong>Pasajero</strong> (Viajes, Mandaditos, Fletes y Renta).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadVehicles()}
            className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Recargar
          </button>
          <button
            type="button"
            onClick={handleAddVehicle}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#FDBE3B]" /> Agregar Vehículo
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAll}
            className="min-h-[42px] px-5 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Guardando...' : 'Guardar Cambios'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {vehicles.map((v, idx) => (
          <div
            key={`${v.id}-${idx}`}
            className={`bg-white rounded-2xl border p-5 space-y-4 shadow-xs ${
              v.active ? 'border-slate-200' : 'border-rose-200 bg-rose-50/30 opacity-80'
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={v.icono}
                  onChange={(e) => updateField(idx, { icono: e.target.value })}
                  className="w-11 h-10 text-center text-lg rounded-xl border border-slate-200 bg-slate-50"
                  aria-label="Ícono"
                />
                <div>
                  <input
                    type="text"
                    value={v.label}
                    onChange={(e) => updateField(idx, { label: e.target.value })}
                    className="font-black text-sm text-slate-900 bg-transparent border-b border-transparent focus:border-amber-500 focus:outline-none"
                  />
                  <div className="text-[11px] font-mono text-slate-400">Código: {v.id}</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateField(idx, { active: !v.active })}
                  className={`px-3 py-1 rounded-full text-[11px] font-black cursor-pointer ${
                    v.active
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {v.active ? 'Activo' : 'Inactivo'}
                </button>
                <button
                  type="button"
                  onClick={() => setVehicles((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                  aria-label="Eliminar vehículo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Capacidad</span>
                <input
                  type="text"
                  value={v.capacidadTexto}
                  onChange={(e) => updateField(idx, { capacidadTexto: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Licencia ANT</span>
                <input
                  type="text"
                  value={v.licenciaAnt}
                  onChange={(e) => updateField(idx, { licenciaAnt: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Tarifa Mín. ($)</span>
                <input
                  type="number"
                  step="0.25"
                  min={0.5}
                  value={v.tarifaBaseMinUSD}
                  onChange={(e) => updateField(idx, { tarifaBaseMinUSD: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">USD / km</span>
                <input
                  type="number"
                  step="0.05"
                  min={0.1}
                  value={v.costoKmUSD}
                  onChange={(e) => updateField(idx, { costoKmUSD: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">USD / min</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={v.costoMinUSD}
                  onChange={(e) => updateField(idx, { costoMinUSD: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">ETA (min)</span>
                <input
                  type="number"
                  min={1}
                  value={v.tiempoLlegadaMinutos}
                  onChange={(e) => updateField(idx, { tiempoLlegadaMinutos: Number(e.target.value) })}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono text-xs"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Modalidades donde aparece este vehículo
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {MODALIDAD_OPTIONS.map((mod) => {
                  const enabled = v.allowedModalidades.includes(mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => toggleModalidad(idx, mod.id)}
                      className={`min-h-[38px] rounded-xl text-[11px] font-black border inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        enabled
                          ? 'bg-[#FDBE3B] border-[#D97706] text-[#111827]'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      {enabled && <CheckCircle2 className="w-3 h-3" />}
                      <span>{mod.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
