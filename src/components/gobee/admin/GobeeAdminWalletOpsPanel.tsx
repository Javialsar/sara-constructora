'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';

interface PromoRulesConfig {
  welcome_bonus_amount: number;
  first_recharge_bonus_pct: number;
  referral_reward_amount: number;
  referral_min_recharge: number;
  cashback_spend_milestone: number;
  cashback_reward_pct: number;
  p2p_daily_limit: number;
}

interface BankRechargeRow {
  id: string;
  user_id: string;
  amount_usd: number;
  bank_name: string;
  reference_number: string;
  receipt_path: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

interface AuditLogRow {
  id: string;
  admin_id: string;
  action: string;
  target_id: string | null;
  ip_address: string | null;
  created_at: string;
}

export function GobeeAdminWalletOpsPanel() {
  const [loading, setLoading] = useState(true);
  const [savingRules, setSavingRules] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [rules, setRules] = useState<PromoRulesConfig>({
    welcome_bonus_amount: 2.5,
    first_recharge_bonus_pct: 20,
    referral_reward_amount: 1.0,
    referral_min_recharge: 5.0,
    cashback_spend_milestone: 50.0,
    cashback_reward_pct: 5.0,
    p2p_daily_limit: 50.0,
  });
  const [bankRecharges, setBankRecharges] = useState<BankRechargeRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/gobee/wallet-ops', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        if (data.rules) setRules(data.rules);
        setBankRecharges(data.bank_recharges || []);
        setAuditLogs(data.audit_logs || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/gobee/wallet-ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_promo_rules', ...rules }),
      });
      const data = await res.json();
      setNotice(
        data.success
          ? 'Reglas promocionales actualizadas y auditadas en admin_audit_logs.'
          : data.error || 'Error guardando reglas.'
      );
      if (data.success) await loadData();
    } finally {
      setSavingRules(false);
    }
  };

  const handleReviewRecharge = async (rechargeId: string, decision: 'approved' | 'rejected') => {
    setNotice(null);
    const res = await fetch('/api/admin/gobee/wallet-ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'review_bank_recharge',
        recharge_id: rechargeId,
        decision,
      }),
    });
    const data = await res.json();
    setNotice(
      data.success
        ? decision === 'approved'
          ? 'Recarga aprobada y acreditada atómicamente vía rpc_process_recharge_and_rewards.'
          : 'Comprobante bancario rechazado y registrado en auditoría.'
        : data.error || 'Error procesando comprobante.'
    );
    await loadData();
  };

  const handleOpenSignedReceipt = async (path: string) => {
    const res = await fetch(
      `/api/admin/gobee/wallet-ops?action=signed_url&bucket=gobee-bank-receipts&path=${encodeURIComponent(path)}`
    );
    const data = await res.json();
    if (data.success && data.signed_url) {
      window.open(data.signed_url, '_blank', 'noopener,noreferrer');
    } else {
      setNotice(data.error || 'No se pudo generar URL firmada (15 min).');
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-8 flex items-center justify-center gap-3 text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#FDBE3B]" />
        <span className="text-sm font-bold">Cargando Gobernanza Financiera GoBee...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div className="rounded-xl bg-[#FDBE3B]/15 border border-[#FDBE3B]/40 text-[#FDBE3B] px-4 py-3 text-xs sm:text-sm font-bold">
          {notice}
        </div>
      )}

      {/* 1. Editor de Reglas Promocionales (promo_rules_config) */}
      <form
        onSubmit={handleSaveRules}
        className="rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-white font-black">
            <SlidersHorizontal className="w-5 h-5 text-[#FDBE3B]" />
            <span>Editor de Reglas Promocionales (promo_rules_config)</span>
          </div>
          <button
            type="submit"
            disabled={savingRules}
            className="min-h-[44px] px-4 rounded-xl bg-[#FDBE3B] hover:bg-[#D97706] text-[#111827] font-black text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{savingRules ? 'Guardando...' : 'Guardar Reglas'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { key: 'welcome_bonus_amount', label: 'Bono Bienvenida ($)' },
            { key: 'first_recharge_bonus_pct', label: '1ra Recarga (%)' },
            { key: 'referral_reward_amount', label: 'Premio Referido ($)' },
            { key: 'referral_min_recharge', label: 'Recarga Mín. Ref. ($)' },
            { key: 'cashback_spend_milestone', label: 'Hito Cashback ($)' },
            { key: 'cashback_reward_pct', label: 'Cashback (%)' },
            { key: 'p2p_daily_limit', label: 'Límite Diario P2P ($)' },
          ].map((field) => (
            <label key={field.key} className="space-y-1 text-xs">
              <span className="text-slate-400 font-bold block">{field.label}</span>
              <input
                type="number"
                step="0.01"
                value={rules[field.key as keyof PromoRulesConfig]}
                onChange={(e) =>
                  setRules((prev) => ({
                    ...prev,
                    [field.key]: Number(e.target.value),
                  }))
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-sm"
              />
            </label>
          ))}
        </div>
      </form>

      {/* 2. Bandeja de Recargas por Transferencia Bancaria (URLs Firmadas 15m) */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-white font-black">
            <FileCheck2 className="w-5 h-5 text-emerald-400" />
            <span>Validación de Comprobantes Bancarios (URLs Firmadas 15 min)</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="min-h-[40px] px-3 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Actualizar
          </button>
        </div>

        {bankRecharges.length === 0 ? (
          <div className="text-xs text-slate-400 py-4 text-center">
            No existen comprobantes bancarios pendientes de revisión.
          </div>
        ) : (
          <div className="space-y-2.5">
            {bankRecharges.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl bg-slate-950 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-0.5">
                  <div className="font-mono font-black text-[#FDBE3B] text-sm">
                    ${Number(rec.amount_usd).toFixed(2)} USD · {rec.bank_name}
                  </div>
                  <div className="text-slate-300">
                    Ref: <span className="font-mono">{rec.reference_number}</span> · Estado:{' '}
                    <span className="uppercase font-bold">{rec.status}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenSignedReceipt(rec.receipt_path)}
                    className="min-h-[40px] px-3 rounded-lg bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Ver Comprobante
                  </button>
                  {rec.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleReviewRecharge(rec.id, 'approved')}
                        className="min-h-[40px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Aprobar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewRecharge(rec.id, 'rejected')}
                        className="min-h-[40px] px-3 rounded-lg bg-red-600 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Rechazar
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Visor Inmutable admin_audit_logs */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2 text-white font-black">
          <ShieldCheck className="w-5 h-5 text-sky-400" />
          <span>Visor de Auditoría Administrativa (admin_audit_logs)</span>
        </div>
        {auditLogs.length === 0 ? (
          <div className="text-xs text-slate-400 py-3">Sin registros de auditoría aún.</div>
        ) : (
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-800 text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-black text-sky-300">{log.action}</span>
                  <span className="text-slate-400 ml-2">Target: {log.target_id || 'N/A'}</span>
                </div>
                <span className="font-mono text-slate-500">
                  {new Date(log.created_at).toLocaleString('es-EC', { timeZone: 'America/Guayaquil' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
