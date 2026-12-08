'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  RefreshCw,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import {
  listSecuritySosAndUafeAction,
  resolveSosAlertAdminAction,
  type AdminSosAlert,
  type UafeComplianceFlag,
} from '@/app/actions/gobeeAdminPhase23Actions';
import { createClient } from '@/lib/supabase/client';

export default function AdminGobeeSecuritySosPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [sosAlerts, setSosAlerts] = useState<AdminSosAlert[]>([]);
  const [uafeFlags, setUafeFlags] = useState<UafeComplianceFlag[]>([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: string; actor_email: string | null; action_type: string; target_id: string | null; created_at: string }>
  >([]);
  const [loading, setLoading] = useState(true);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    const [res, liveSosRes] = await Promise.all([
      listSecuritySosAndUafeAction(),
      fetch('/api/admin/gobee/sos', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const mergedById = new Map<string, AdminSosAlert>();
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
          created_at: String(a.created_at || ''),
        });
      }
    }
    if (res.success) {
      for (const a of res.sosAlerts) {
        if (!mergedById.has(a.id)) mergedById.set(a.id, a);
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
      .on('broadcast', { event: 'sos_trigger' }, () => {
        void loadSecurity();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [loadSecurity]);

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
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-500" />
            Centro SOS en Vivo, Cumplimiento UAFE RESU & Bitácora Inmutable
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Atención a emergencias (`fletes_alertas_sos`), umbrales antilavado UAFE (&ge; $10,000 USD) y auditoría Zero-Trust.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSecurity}
          className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* SOS Queue */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 font-bold text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-500" />
          Alertas SOS Registradas ({sosAlerts.length})
        </div>
        {sosAlerts.length === 0 ? (
          <div className="p-6 text-sm text-zinc-500">Sin alertas SOS activas o recientes.</div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {sosAlerts.map((s) => (
              <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        s.status === 'activa'
                          ? 'bg-red-600 text-white animate-pulse'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }`}
                    >
                      {s.status.toUpperCase()}
                    </span>
                    <span className="text-xs font-bold uppercase text-zinc-600 dark:text-zinc-300">
                      Rol: {s.role}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 font-mono">
                    Coords: {s.lat ?? 'N/D'}, {s.lng ?? 'N/D'} · {s.reason || 'Botón de pánico activado'}
                  </p>
                </div>
                {s.status === 'activa' && (
                  <button
                    type="button"
                    onClick={() => handleResolveSos(s.id)}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Marcar Atendida
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* UAFE RESU Monitor + Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <FileWarning className="w-4 h-4 text-amber-500" />
            Monitoreo UAFE (Umbral RESU &ge; $10,000 USD)
          </h3>
          {uafeFlags.length === 0 ? (
            <p className="text-xs text-zinc-500">Sin movimientos acumulados registrados.</p>
          ) : (
            <div className="space-y-2">
              {uafeFlags.map((u) => (
                <div
                  key={u.subject}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{u.subject}</p>
                    <p className="text-zinc-500">{u.txCount} transacciones</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums font-bold">${u.totalVolumeUSD.toFixed(2)}</p>
                    {u.exceedsResu10k && (
                      <span className="text-[10px] font-bold text-red-600 dark:text-red-400">
                        ALERTA RESU
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-500" />
            Bitácora Inmutable Admin (`gobee_security_audit_log`)
          </h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-zinc-500">Aún no hay eventos en la bitácora de auditoría.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-zinc-800 dark:text-zinc-200 truncate">
                      {log.action_type}
                    </p>
                    <p className="text-zinc-500 truncate">{log.actor_email || 'Admin'}</p>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                    {log.created_at ? new Date(log.created_at).toLocaleTimeString('es-EC') : ''}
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
