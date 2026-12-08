'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileWarning,
  Filter,
  MapPin,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Truck,
  User,
} from 'lucide-react';
import {
  listSecuritySosAndUafeAction,
  resolveSosAlertAdminAction,
  type UafeComplianceFlag,
} from '@/app/actions/gobeeAdminPhase23Actions';
import { createClient } from '@/lib/supabase/client';

interface DetailedSosAlert {
  id: string;
  user_id?: string | null;
  role: string;
  lat: number | null;
  lng: number | null;
  status: string;
  reason?: string | null;
  driver_name?: string | null;
  plate?: string | null;
  flete_id?: string | null;
  deactivated_at?: string | null;
  trail?: [number, number][];
  created_at: string;
}

function formatEcDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('es-EC', {
      timeZone: 'America/Guayaquil',
      dateStyle: 'medium',
      timeStyle: 'medium',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function AdminGobeeSecuritySosPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [sosAlerts, setSosAlerts] = useState<DetailedSosAlert[]>([]);
  const [uafeFlags, setUafeFlags] = useState<UafeComplianceFlag[]>([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: string; actor_email: string | null; action_type: string; target_id: string | null; created_at: string }>
  >([]);
  const [loading, setLoading] = useState(true);

  // Filtros solicitados: fecha desde/hasta, rol (conductor/pasajero) y búsqueda por nombre/placa/viaje
  const [roleFilter, setRoleFilter] = useState<'todos' | 'conductor' | 'pasajero'>('todos');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    const [res, liveSosRes] = await Promise.all([
      listSecuritySosAndUafeAction(),
      fetch('/api/admin/gobee/sos', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const mergedById = new Map<string, DetailedSosAlert>();
    if (Array.isArray(liveSosRes?.alerts)) {
      for (const a of liveSosRes.alerts as Array<Record<string, unknown>>) {
        mergedById.set(String(a.id), {
          id: String(a.id),
          user_id: a.user_id ? String(a.user_id) : null,
          role: String(a.role || 'pasajero'),
          lat: typeof a.lat === 'number' ? a.lat : null,
          lng: typeof a.lng === 'number' ? a.lng : null,
          status: String(a.status || 'activa'),
          reason: a.reason ? String(a.reason) : 'Botón de pánico activado',
          driver_name: a.driver_name ? String(a.driver_name) : null,
          plate: a.plate ? String(a.plate) : null,
          flete_id: a.flete_id ? String(a.flete_id) : null,
          deactivated_at: a.deactivated_at ? String(a.deactivated_at) : null,
          trail: Array.isArray(a.trail) ? (a.trail as [number, number][]) : undefined,
          created_at: String(a.created_at || ''),
        });
      }
    }
    if (res.success) {
      for (const a of res.sosAlerts) {
        if (!mergedById.has(a.id)) {
          mergedById.set(a.id, {
            ...a,
            driver_name: null,
            plate: null,
            flete_id: null,
            deactivated_at: null,
          });
        }
      }
      setUafeFlags(res.uafeFlags);
      setAuditLogs(res.auditLogs);
    } else if (res.error) {
      onToast?.(res.error);
    }

    setSosAlerts(
      Array.from(mergedById.values()).sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      )
    );
    setLoading(false);
  }, [onToast]);

  useEffect(() => {
    void loadSecurity();
    const supabase = createClient();
    const ch = supabase
      .channel('gobee:sos-live')
      .on('broadcast', { event: 'sos_trigger' }, ({ payload }) => {
        const p = (payload || {}) as Record<string, unknown>;
        const newId = String(p.id || `SOS-LIVE-${Date.now()}`);
        const lat = Number(p.lat);
        const lng = Number(p.lng);
        setSosAlerts((prev) => {
          if (prev.some((a) => a.id === newId)) return prev;
          const liveItem: DetailedSosAlert = {
            id: newId,
            user_id: p.user_id ? String(p.user_id) : null,
            role: String(p.role || 'pasajero'),
            lat: Number.isFinite(lat) ? lat : null,
            lng: Number.isFinite(lng) ? lng : null,
            status: 'activa',
            reason: String(p.reason || 'Alerta SOS Activa'),
            driver_name: p.driver_name
              ? String(p.driver_name)
              : p.driverName
              ? String(p.driverName)
              : null,
            plate: p.plate ? String(p.plate) : null,
            flete_id: p.flete_id ? String(p.flete_id) : null,
            deactivated_at: null,
            trail: Number.isFinite(lat) && Number.isFinite(lng) ? [[lat, lng]] : undefined,
            created_at: String(p.created_at || new Date().toISOString()),
          };
          return [liveItem, ...prev];
        });
        void loadSecurity();
        setTimeout(() => void loadSecurity(), 700);
      })
      .on('broadcast', { event: 'sos_cancel' }, ({ payload }) => {
        const p = (payload || {}) as Record<string, unknown>;
        const targetId = String(p.id || '');
        if (targetId) {
          setSosAlerts((prev) =>
            prev.map((a) =>
              a.id === targetId
                ? {
                    ...a,
                    status: 'desactivada_usuario',
                    deactivated_at: String(p.deactivated_at || new Date().toISOString()),
                  }
                : a
            )
          );
        }
        void loadSecurity();
        setTimeout(() => void loadSecurity(), 700);
      })
      .subscribe();

    const interval = setInterval(() => {
      void loadSecurity();
    }, 10000);

    return () => {
      clearInterval(interval);
      void supabase.removeChannel(ch);
    };
  }, [loadSecurity]);

  const filteredSosAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sosAlerts.filter((a) => {
      const normRole = a.role.toLowerCase().includes('conduct') ? 'conductor' : 'pasajero';
      if (roleFilter !== 'todos' && normRole !== roleFilter) return false;

      if (dateFrom && a.created_at) {
        const createdDay = new Date(a.created_at).toISOString().slice(0, 10);
        if (createdDay < dateFrom) return false;
      }
      if (dateTo && a.created_at) {
        const createdDay = new Date(a.created_at).toISOString().slice(0, 10);
        if (createdDay > dateTo) return false;
      }

      if (q) {
        const haystack = [
          a.id,
          a.role,
          a.reason,
          a.driver_name,
          a.plate,
          a.flete_id,
          a.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sosAlerts, roleFilter, dateFrom, dateTo, searchQuery]);

  const handleResolveSos = async (alertId: string) => {
    const [patchRes, actionRes] = await Promise.all([
      fetch('/api/admin/gobee/sos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId, status: 'resuelta' }),
      })
        .then((r) => r.ok)
        .catch(() => false),
      resolveSosAlertAdminAction(alertId, 'Atendida desde Centro SOS Admin'),
    ]);

    if (patchRes || actionRes.success) {
      onToast?.('Alerta SOS marcada como resuelta y auditada');
      void loadSecurity();
    } else {
      onToast?.(actionRes.error || 'Error resolviendo alerta SOS');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-500" />
            Centro SOS en Vivo, Historial Forense & Cumplimiento UAFE
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Registro inmutable de alertas SOS activadas y desactivadas (Pasajeros y Conductores) con fecha/hora Ecuador, ubicación GPS y datos del viaje.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSecurity()}
          className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Filtros avanzados de Alertas SOS */}
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar conductor, pasajero, placa o viaje..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <Filter className="w-4 h-4 text-zinc-400 shrink-0" />
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'todos' | 'conductor' | 'pasajero')}
            className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-bold"
          >
            <option value="todos">Todos los roles</option>
            <option value="conductor">Solo Conductores</option>
            <option value="pasajero">Solo Pasajeros</option>
          </select>
        </div>

        <label className="flex items-center gap-1.5 text-xs">
          <Calendar className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Fecha desde"
            className="w-full min-h-[42px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
          />
        </label>

        <label className="flex items-center gap-1.5 text-xs">
          <Calendar className="w-4 h-4 text-zinc-400 shrink-0" />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Fecha hasta"
            className="w-full min-h-[42px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
          />
        </label>
      </div>

      {/* Registro detallado de Alertas SOS */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 font-bold text-sm flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500" />
            Alertas SOS Registradas ({filteredSosAlerts.length} de {sosAlerts.length})
          </span>
        </div>

        {filteredSosAlerts.length === 0 ? (
          <div className="p-6 text-sm text-zinc-500">
            No existen alertas SOS para los filtros seleccionados.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {filteredSosAlerts.map((s) => {
              const isStillOpen = ['activa', 'en_atencion', 'ecu911_notificado'].includes(s.status);
              const badgeColor =
                s.status === 'activa'
                  ? 'bg-red-600 text-white animate-pulse'
                  : s.status === 'ecu911_notificado'
                  ? 'bg-blue-600 text-white'
                  : s.status === 'en_atencion'
                  ? 'bg-amber-500 text-slate-950'
                  : s.status === 'desactivada_usuario'
                  ? 'bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300';

              return (
                <div
                  key={s.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30"
                >
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase ${badgeColor}`}>
                        {s.status.replace('_', ' ')}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-bold uppercase text-zinc-700 dark:text-zinc-200">
                        {s.role.toLowerCase().includes('conduct') ? (
                          <Truck className="w-3.5 h-3.5 text-amber-500" />
                        ) : (
                          <User className="w-3.5 h-3.5 text-sky-500" />
                        )}
                        {s.role}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500">ID: {s.id.slice(0, 8)}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-zinc-400 block text-[10px] font-bold uppercase">Reportado por / Unidad</span>
                        <strong className="text-zinc-900 dark:text-zinc-100">
                          {s.driver_name || s.reason || 'Usuario GoBee'}
                          {s.plate ? ` · Placa ${s.plate}` : ''}
                        </strong>
                      </div>
                      <div>
                        <span className="text-zinc-400 block text-[10px] font-bold uppercase">Activación (Ecuador)</span>
                        <span className="font-mono text-zinc-700 dark:text-zinc-300">
                          {formatEcDateTime(s.created_at)}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400 block text-[10px] font-bold uppercase">Desactivación / Cierre</span>
                        <span className="font-mono text-zinc-700 dark:text-zinc-300">
                          {formatEcDateTime(s.deactivated_at)}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400 block text-[10px] font-bold uppercase">Datos del Viaje</span>
                        <span className="font-mono text-zinc-700 dark:text-zinc-300">
                          {s.flete_id || 'SOS-GENERAL'}
                          {Array.isArray(s.trail) && s.trail.length > 0 ? ` · ${s.trail.length} pts GPS` : ''}
                        </span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="text-zinc-400 block text-[10px] font-bold uppercase">Ubicación GPS Exacta</span>
                        {s.lat !== null && s.lng !== null ? (
                          <a
                            href={`https://www.google.com/maps?q=${s.lat},${s.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-blue-600 dark:text-sky-400 hover:underline font-bold"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>
                              {s.lat.toFixed(5)}, {s.lng.toFixed(5)}
                            </span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-zinc-500">Sin coordenadas</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isStillOpen && (
                    <button
                      type="button"
                      onClick={() => handleResolveSos(s.id)}
                      className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Marcar Atendida
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* UAFE & Audit Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 font-bold text-sm flex items-center gap-2">
            <FileWarning className="w-4 h-4 text-amber-500" />
            Monitoreo UAFE (Umbral RESU &ge; $10,000 USD)
          </div>
          {uafeFlags.length === 0 ? (
            <div className="p-5 text-xs text-zinc-500">Sin movimientos acumulados registrados.</div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
              {uafeFlags.map((u) => (
                <div key={u.subject} className="p-3.5 flex items-center justify-between">
                  <span className="font-bold">{u.subject}</span>
                  <span className="font-mono font-black">${u.totalVolumeUSD.toFixed(2)} USD</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
          <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 font-bold text-sm flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-500" />
            Bitácora Inmutable Admin (`gobee_security_audit_log`)
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-5 text-xs text-zinc-500">Aún no hay eventos en la bitácora de auditoría.</div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs max-h-60 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-3 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {log.action_type}
                    </span>
                    <span className="text-zinc-500 ml-2">{log.actor_email || 'admin'}</span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {formatEcDateTime(log.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
