'use client';

import React from 'react';
import { Route, Zap, Ruler, Loader2 } from 'lucide-react';
import {
  TIER_DISPLAY_TITLES,
  type DualRouteResult,
  type GobeeServiceTier,
  type RoutePreference,
} from '@/services/gobee/routingEngine';

export interface DualRouteSelectorProps {
  serviceTier: GobeeServiceTier;
  dualRoutes: DualRouteResult | null;
  selectedPreference: RoutePreference;
  isCalculating?: boolean;
  onSelectPreference: (pref: RoutePreference) => void;
}

export function DualRouteSelector({
  serviceTier,
  dualRoutes,
  selectedPreference,
  isCalculating = false,
  onSelectPreference,
}: DualRouteSelectorProps) {
  const tierTitle = TIER_DISPLAY_TITLES[serviceTier];

  return (
    <div className="w-full rounded-2xl bg-white border border-slate-200 shadow-sm p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[#FDBE3B]/25 text-[#D97706]">
            <Route className="w-4 h-4" />
          </span>
          <h3 className="text-sm font-black tracking-tight text-[#0F172A]">
            {tierTitle}
          </h3>
        </div>
        {isCalculating && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D97706]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Calculando rutas...
          </span>
        )}
      </div>

      {!dualRoutes ? (
        <p className="text-sm font-medium text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
          Selecciona origen y destino para ver tarifas
        </p>
      ) : (
        <div
          role="radiogroup"
          aria-label="Preferencia de ruta"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
        >
          {[dualRoutes.fastest, dualRoutes.shortest].map((opt) => {
            const active = selectedPreference === opt.preference;
            const isFastest = opt.preference === 'FASTEST';
            return (
              <button
                key={opt.preference}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectPreference(opt.preference)}
                className={`min-h-[48px] flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-left transition-all border ${
                  active
                    ? 'bg-[#0F172A] text-white border-[#F59E0B] shadow-md ring-2 ring-[#FDBE3B]/50'
                    : 'bg-slate-50 hover:bg-amber-50/70 text-[#0F172A] border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      active
                        ? 'bg-[#F59E0B] text-[#0F172A]'
                        : 'bg-white text-[#D97706] border border-slate-200'
                    }`}
                  >
                    {isFastest ? (
                      <Zap className="w-4 h-4" />
                    ) : (
                      <Ruler className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold truncate">
                      {isFastest ? '⚡ Menor tráfico' : '📏 Más corta'}
                    </p>
                    <p
                      className={`text-xs font-medium truncate ${
                        active ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {isFastest
                        ? `${opt.durationMin} min · ${opt.distanceKm.toFixed(1)} km`
                        : `${opt.distanceKm.toFixed(1)} km · ${opt.durationMin} min`}
                    </p>
                  </div>
                </div>
                <span
                  className={`text-sm font-black tabular-nums shrink-0 ${
                    active ? 'text-[#FDBE3B]' : 'text-[#0F172A]'
                  }`}
                >
                  ${opt.fareUsd.toFixed(2)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
