'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Car,
  RefreshCw,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import type { GobeeDashboardMetrics } from '@/app/actions/gobeeAdminOperationsActions';

export default function AnalyticsDashboard() {
  const [metrics, setMetrics] = useState<GobeeDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/gobee/metrics', { cache: 'no-store' });
      const res = await response.json();
      if (response.ok && res.success && res.metrics) {
        setMetrics(res.metrics);
      } else {
        setError(res.error || 'No se pudieron cargar las métricas reales.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de red cargando métricas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const maxDailyRevenue = Math.max(
    1,
    ...(metrics?.dailySeries.map((d) => d.grossRevenueUsd) || [1])
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-display font-bold text-zinc-900 dark:text-zinc-50">
            Resumen Analítico GoBee
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Métricas operativas en tiempo real desde Supabase (Viajes, Fletes, Renta y Billeteras)
          </p>
        </div>
        <button
          type="button"
          onClick={loadMetrics}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
              Comisiones Estimadas
            </p>
            {loading && !metrics ? (
              <div className="h-7 w-24 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mt-1" />
            ) : (
              <p className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                ${(metrics?.estimatedCommissionsUsd ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            )}
            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
              GMV: ${(metrics?.grossTripVolumeUsd ?? 0).toFixed(2)}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
            <Wallet className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
              Liquidez Billeteras
            </p>
            {loading && !metrics ? (
              <div className="h-7 w-24 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mt-1" />
            ) : (
              <p className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                ${(metrics?.totalRechargesUsd ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            )}
            <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums mt-0.5">
              Saldos flota: ${(metrics?.totalDriverWalletUsd ?? 0).toFixed(2)}
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
              Conductores Activos
            </p>
            {loading && !metrics ? (
              <div className="h-7 w-16 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mt-1" />
            ) : (
              <p className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                {metrics?.activeDrivers ?? 0}
                <span className="text-sm font-normal text-zinc-400 ml-1">
                  / {metrics?.totalDrivers ?? 0}
                </span>
              </p>
            )}
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {metrics?.blockedDrivers ?? 0} bloqueados/pendientes
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex items-center gap-4">
          <div className="p-3 bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-xl shrink-0">
            <Truck className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wide">
              Servicios & Renta
            </p>
            {loading && !metrics ? (
              <div className="h-7 w-16 bg-zinc-200 dark:bg-zinc-800 rounded animate-pulse mt-1" />
            ) : (
              <p className="text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50">
                {metrics?.completedTrips ?? 0}
                <span className="text-xs font-normal text-emerald-600 dark:text-emerald-400 ml-2">
                  ({metrics?.activeTrips ?? 0} en curso)
                </span>
              </p>
            )}
            <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1 mt-0.5">
              <Car className="w-3.5 h-3.5" />
              {metrics?.totalRentals ?? 0} rentas (${(metrics?.rentalVolumeUsd ?? 0).toFixed(2)})
            </p>
          </div>
        </div>
      </div>

      {/* 7-Day Real Revenue Chart */}
      <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <h3 className="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <Activity className="w-5 h-5 text-amber-500" />
            Volumen Bruto — Últimos 7 Días
          </h3>
          {metrics?.generatedAt && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              Actualizado: {new Date(metrics.generatedAt).toLocaleTimeString('es-EC')}
            </span>
          )}
        </div>

        {loading && !metrics ? (
          <div className="h-56 w-full bg-zinc-100 dark:bg-zinc-800/60 rounded-xl animate-pulse" />
        ) : (
          <div className="h-56 flex items-end justify-between gap-2 sm:gap-4 pt-6">
            {(metrics?.dailySeries || []).map((item) => {
              const pct =
                item.grossRevenueUsd > 0
                  ? Math.max(8, Math.round((item.grossRevenueUsd / maxDailyRevenue) * 100))
                  : 4;
              return (
                <div key={item.dateKey} className="flex flex-col items-center flex-1 group h-full justify-end">
                  <div className="text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400 opacity-80 group-hover:opacity-100 mb-1.5 text-center">
                    ${item.grossRevenueUsd.toFixed(0)}
                    <span className="hidden sm:inline text-zinc-400 ml-1">
                      ({item.tripsCount})
                    </span>
                  </div>
                  <div
                    className={`w-full max-w-[44px] rounded-t-lg transition-all duration-300 ${
                      item.grossRevenueUsd > 0
                        ? 'bg-amber-500/80 hover:bg-amber-500'
                        : 'bg-zinc-200 dark:bg-zinc-800'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mt-2">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
