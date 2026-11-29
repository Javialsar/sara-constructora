'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  Landmark,
  Loader2,
  AlertCircle,
  TrendingUp,
} from 'lucide-react';
import {
  getDriverDualWalletAction,
  requestDriverBankWithdrawalAction,
  transferDriverRetiroToRecargasAction,
  type DriverDualLedgerEntry,
  type DriverWithdrawalRequest,
} from '@/app/actions/gobeeEcosystemWalletActions';
import { MIN_DRIVER_WITHDRAWAL_USD } from '@/lib/gobee/gobeeWalletConstants';
import type { DriverBankConfig } from '@/app/actions/saraFletesWalletActions';

export interface DriverDualPocketCardProps {
  plate: string;
  driverName: string;
  bankConfig: DriverBankConfig;
  onRecargasBalanceSynced?: (newRecargasUSD: number) => void;
}

export function DriverDualPocketCard({
  plate,
  driverName,
  bankConfig,
  onRecargasBalanceSynced,
}: DriverDualPocketCardProps) {
  const [loading, setLoading] = useState(true);
  const [saldoRetiro, setSaldoRetiro] = useState(0);
  const [movimientos, setMovimientos] = useState<DriverDualLedgerEntry[]>([]);
  const [retiros, setRetiros] = useState<DriverWithdrawalRequest[]>([]);
  const [amountInput, setAmountInput] = useState<string>('10');
  const [processing, setProcessing] = useState<'withdraw' | 'transfer' | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadState = async () => {
    if (!plate) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getDriverDualWalletAction(plate);
      setSaldoRetiro(res.saldoRetiroUSD);
      setMovimientos(res.movimientosRetiro);
      setRetiros(res.solicitudesRetiro);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plate]);

  const handleWithdrawToBank = async () => {
    setFeedback(null);
    const val = Number(amountInput) || 0;
    setProcessing('withdraw');
    const res = await requestDriverBankWithdrawalAction({
      plate,
      driverName,
      amountUSD: val,
      bankName: bankConfig.bankName,
      accountType: bankConfig.accountType,
      accountNumber: bankConfig.accountNumber,
      holderName: bankConfig.holderName || driverName,
      holderId: bankConfig.holderId,
      phone: bankConfig.phone,
    });
    setProcessing(null);

    if (res.success) {
      setSaldoRetiro(res.nuevoSaldoRetiroUSD);
      setFeedback({
        ok: true,
        text: `Solicitud de retiro por $${val.toFixed(2)} USD enviada a Tesorería GoBee (${bankConfig.bankName}).`,
      });
      loadState();
    } else {
      setFeedback({ ok: false, text: res.error || 'No se pudo solicitar el retiro.' });
    }
  };

  const handleTransferToRecargas = async () => {
    setFeedback(null);
    const val = Number(amountInput) || 0;
    setProcessing('transfer');
    const res = await transferDriverRetiroToRecargasAction({
      plate,
      amountUSD: val,
    });
    setProcessing(null);

    if (res.success) {
      setSaldoRetiro(res.nuevoSaldoRetiroUSD);
      onRecargasBalanceSynced?.(res.nuevoSaldoRecargasUSD);
      setFeedback({
        ok: true,
        text: `¡Listo! Pasaste $${val.toFixed(2)} USD al instante hacia tu Saldo de Recargas.`,
      });
      loadState();
    } else {
      setFeedback({ ok: false, text: res.error || 'No se pudo realizar el traspaso.' });
    }
  };

  return (
    <div className="rounded-2xl bg-gradient-to-br from-emerald-950/50 via-slate-900 to-slate-950 border border-emerald-500/40 p-6 space-y-5 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-black uppercase tracking-wider">
            <TrendingUp className="w-3.5 h-3.5" /> Bolsillo de Ganancias Digitales (100% Retirable)
          </span>
          <h3 className="text-xl font-black text-white mt-1.5">
            Saldo de Retiro Bancario · Placa {plate || 'ACTIVA'}
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            Se incrementa automáticamente cuando un cliente te paga con su Billetera GoBee (ya descontada la comisión del viaje).
          </p>
        </div>

        <div className="text-left sm:text-right shrink-0 bg-slate-950/80 border border-emerald-500/30 rounded-2xl px-5 py-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Disponible para retirar
          </div>
          <div className="font-mono tabular-nums text-3xl font-black text-emerald-400">
            ${saldoRetiro.toFixed(2)} <span className="text-xs text-slate-400">USD</span>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-bold flex items-center gap-2 border ${
            feedback.ok
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Acciones sobre Saldo de Retiro */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-slate-950/70 rounded-2xl p-4 border border-slate-800">
        <div className="md:col-span-4">
          <label className="block text-[11px] font-bold text-slate-400 mb-1">
            Monto a retirar o traspasar ($ USD · mín. retiro ${MIN_DRIVER_WITHDRAWAL_USD.toFixed(2)})
          </label>
          <input
            type="number"
            min={1}
            step="0.5"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 font-mono text-base font-black text-white focus:border-emerald-400 focus:outline-none"
          />
        </div>

        <div className="md:col-span-4">
          <button
            type="button"
            disabled={processing !== null || loading}
            onClick={handleWithdrawToBank}
            className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            {processing === 'withdraw' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Landmark className="w-4 h-4" />
            )}
            <span>Retirar a {bankConfig.bankName || 'mi Banco'}</span>
          </button>
        </div>

        <div className="md:col-span-4">
          <button
            type="button"
            disabled={processing !== null || loading}
            onClick={handleTransferToRecargas}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] disabled:opacity-50 text-[#111827] font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            {processing === 'transfer' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowRightLeft className="w-4 h-4" />
            )}
            <span>Pasar a Saldo de Recargas (1 clic)</span>
          </button>
        </div>
      </div>

      {/* Últimos asientos del bolsillo de retiro */}
      {movimientos.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Detalle de asignaciones digitales y comisiones descontadas
          </h4>
          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
            {movimientos.slice(0, 8).map((m) => {
              const pos = m.amountUSD >= 0;
              return (
                <div
                  key={m.id}
                  className="rounded-xl bg-slate-950/80 border border-slate-800/80 px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {pos ? (
                      <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <ArrowUpRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span className="truncate text-slate-200">{m.title}</span>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-black shrink-0 ${
                      pos ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {pos ? '+' : ''}
                    ${m.amountUSD.toFixed(2)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {retiros.length > 0 && (
        <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 flex flex-wrap gap-2">
          <span className="font-bold text-slate-300">Último retiro bancario:</span>
          <span className="font-mono">
            ${retiros[0].amountUSD.toFixed(2)} ({retiros[0].bankName}) —{' '}
            {retiros[0].status === 'approved'
              ? 'Transferido ✓'
              : retiros[0].status === 'rejected'
              ? 'Reversado'
              : 'En proceso Tesorería'}
          </span>
        </div>
      )}
    </div>
  );
}

export default DriverDualPocketCard;
