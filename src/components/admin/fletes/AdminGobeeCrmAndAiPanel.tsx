'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Flag, MessageSquare, Send, Users } from 'lucide-react';
import {
  listCrmTicketsAndFlagsAction,
  runGobeeAiCopilotQueryAction,
  toggleFeatureFlagAction,
  type AdminFeatureFlag,
  type AdminSupportTicket,
} from '@/app/actions/gobeeAdminPhase23Actions';

export default function AdminGobeeCrmAndAiPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [flags, setFlags] = useState<AdminFeatureFlag[]>([]);
  const [ridersCount, setRidersCount] = useState(0);
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [copilotReply, setCopilotReply] = useState<{ answer: string; recommendedAction?: string } | null>(null);
  const [askingAi, setAskingAi] = useState(false);

  const loadAll = useCallback(async () => {
    const res = await listCrmTicketsAndFlagsAction();
    if (res.success) {
      setTickets(res.tickets);
      setFlags(res.flags);
      setRidersCount(res.ridersCount);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleFlag = async (flagKey: string, current: boolean) => {
    const res = await toggleFeatureFlagAction(flagKey, !current);
    if (res.success) {
      setFlags((prev) =>
        prev.map((f) => (f.flag_key === flagKey ? { ...f, enabled: !current } : f))
      );
      onToast?.(`Feature Flag "${flagKey}" ${!current ? 'activado' : 'desactivado'}`);
    } else {
      onToast?.(res.error || 'Error actualizando flag');
    }
  };

  const handleAskCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!copilotPrompt.trim()) return;
    setAskingAi(true);
    const res = await runGobeeAiCopilotQueryAction(copilotPrompt);
    setCopilotReply({ answer: res.answer, recommendedAction: res.recommendedAction });
    setAskingAi(false);
  };

  return (
    <div className="space-y-6">
      {/* Copiloto Operativo IA */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
              <Bot className="w-5 h-5 text-amber-500" />
              Copiloto Operativo IA (Diagnóstico Read-Only en Tiempo Real)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Consulta el estado de liquidez, matching, cancelaciones y márgenes de promociones.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-bold font-mono">
            <Users className="w-3.5 h-3.5 text-amber-500" /> {ridersCount} Pasajeros CRM
          </span>
        </div>

        <form onSubmit={handleAskCopilot} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={copilotPrompt}
            onChange={(e) => setCopilotPrompt(e.target.value)}
            placeholder="Ej: ¿Cómo está el ratio demanda/oferta o el margen de promociones hoy?"
            className="flex-1 min-h-[44px] px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm outline-none focus:ring-2 focus:ring-amber-500"
          />
          <button
            type="submit"
            disabled={askingAi}
            className="min-h-[44px] px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-zinc-950 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {askingAi ? 'Analizando...' : 'Consultar IA'}
          </button>
        </form>

        {copilotReply && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-sm">
            <p className="text-zinc-900 dark:text-zinc-100 font-medium">{copilotReply.answer}</p>
            {copilotReply.recommendedAction && (
              <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                Acción recomendada: {copilotReply.recommendedAction}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Feature Flags + Tickets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Flag className="w-4 h-4 text-amber-500" />
            Feature Flags & Experimentación ({flags.length})
          </h3>
          {flags.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Aplica la migración SQL `20261207_gobee_admin_v2_v3.sql` para gestionar Feature Flags dinámicos.
            </p>
          ) : (
            <div className="space-y-2">
              {flags.map((f) => (
                <div
                  key={f.flag_key}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/50"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">{f.label}</p>
                    <p className="text-[11px] text-zinc-500 truncate">{f.description || f.flag_key}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleFlag(f.flag_key, f.enabled)}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      f.enabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {f.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-blue-500" />
            Mesa de Tickets y Disputas ({tickets.length})
          </h3>
          {tickets.length === 0 ? (
            <p className="text-xs text-zinc-500">No hay tickets de soporte abiertos.</p>
          ) : (
            <div className="space-y-2">
              {tickets.map((t) => (
                <div key={t.id} className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{t.subject}</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
                      {t.status}
                    </span>
                  </div>
                  <p className="text-zinc-500">
                    {t.user_email || 'Usuario'} · Categoría: {t.category}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
