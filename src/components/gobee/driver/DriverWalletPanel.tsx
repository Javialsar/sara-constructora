'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  Wallet,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { CuentaBancariaEmpresa } from '@/lib/services/datosBancariosService';

export interface DriverWalletPanelProps {
  userId: string;
  plate?: string;
  onRechargeTransferClick?: () => void;
  onBalanceSynced?: (balanceUsd: number) => void;
}

export async function settleCompletedRideAndEmitSri(
  rideId: string,
  paymentMethod: 'WALLET' | 'CASH' | 'TRANSFER' | 'PAYPHONE' | 'QR' | 'DEUNA' = 'WALLET'
): Promise<{
  settled: boolean;
  error?: string;
}> {
  try {
    const res = await fetch('/api/gobee/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'settle',
        trip_id: rideId,
        payment_method: paymentMethod,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success) {
      await fetch('/api/facturacion/firmas', { method: 'GET' }).catch(() => {});
      return { settled: true };
    }

    const supabase = createClient();
    const { error } = await supabase.rpc('settle_ride_wallet_atomic', {
      p_ride_id: rideId,
    });
    if (error) {
      return { settled: false, error: data?.error || error.message };
    }
    return { settled: true };
  } catch (err) {
    return {
      settled: false,
      error: err instanceof Error ? err.message : 'Error liquidando billetera',
    };
  }
}

export function DriverWalletPanel({
  userId,
  plate,
  onRechargeTransferClick,
  onBalanceSynced,
}: DriverWalletPanelProps) {
  const [balanceUsd, setBalanceUsd] = useState<number>(0);
  const [withdrawableUsd, setWithdrawableUsd] = useState<number>(0);
  const [totalEarnedUsd, setTotalEarnedUsd] = useState<number>(0);
  const [totalCommissionUsd, setTotalCommissionUsd] = useState<number>(0);
  const [canReceiveRides, setCanReceiveRides] = useState<boolean>(true);
  const [adminBankAccounts, setAdminBankAccounts] = useState<CuentaBancariaEmpresa[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [copiedAccount, setCopiedAccount] = useState(false);

  const [loading, setLoading] = useState(true);
  const [rechargingGateway, setRechargingGateway] = useState<'deuna' | 'payphone' | null>(null);
  const [rechargeAmount, setRechargeAmount] = useState<number>(10);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [voucherMethod, setVoucherMethod] = useState<'DEUNA' | 'PAYPHONE' | 'TRANSFER' | null>(null);
  const [voucherRef, setVoucherRef] = useState('');
  const [submittingVoucher, setSubmittingVoucher] = useState(false);

  const fetchWallet = useCallback(async () => {
    setLoading(true);
    try {
      const qs = plate ? `?plate=${encodeURIComponent(plate)}` : '';
      const res = await fetch(`/api/gobee/driver/wallet${qs}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        const unified = Number(data.driver_recharge_balance || 0);
        setBalanceUsd(unified);
        setWithdrawableUsd(Number(data.driver_withdrawable_balance || 0));
        setTotalEarnedUsd(Number(data.total_earned_usd || 0));
        setTotalCommissionUsd(Number(data.total_commission_usd || 0));
        setCanReceiveRides(Boolean(data.can_receive_rides));
        if (Array.isArray(data.bank_accounts) && data.bank_accounts.length > 0) {
          setAdminBankAccounts(data.bank_accounts);
          setSelectedAccountId((prev) => prev || data.bank_accounts[0].id);
        }
        onBalanceSynced?.(unified);
      }
    } finally {
      setLoading(false);
    }
  }, [plate, onBalanceSynced]);

  useEffect(() => {
    if (userId) {
      void fetchWallet();
    }
  }, [userId, fetchWallet]);

  const activeAccount =
    adminBankAccounts.find((c) => c.id === selectedAccountId) ||
    adminBankAccounts.find((c) => Boolean(c.qrUrl)) ||
    adminBankAccounts[0] ||
    null;

  const openAdminBankVoucher = (
    method: 'DEUNA' | 'PAYPHONE' | 'TRANSFER',
    accountsFromApi?: CuentaBancariaEmpresa[]
  ) => {
    const list =
      Array.isArray(accountsFromApi) && accountsFromApi.length > 0
        ? accountsFromApi
        : adminBankAccounts;
    if (Array.isArray(accountsFromApi) && accountsFromApi.length > 0) {
      setAdminBankAccounts(accountsFromApi);
    }
    // Para Deuna!, priorizar la cuenta que tenga QR oficial cargado (ej. Banco Pichincha)
    const preferred =
      method === 'DEUNA'
        ? list.find((c) => Boolean(c.qrUrl)) ||
          list.find((c) => c.banco.toLowerCase().includes('pichincha')) ||
          list[0]
        : list[0];
    if (preferred) {
      setSelectedAccountId(preferred.id);
    }
    setVoucherMethod(method);
  };

  const handleQuickRecharge = async (gateway: 'deuna' | 'payphone') => {
    setRechargingGateway(gateway);
    setFeedback(null);
    try {
      const endpoint = gateway === 'deuna' ? '/api/pagos/deuna' : '/api/pagos/payphone';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountUsd: rechargeAmount,
          intentType: 'topup',
          description: `Recarga Billetera GoBee Conductor ($${rechargeAmount})`,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        fallbackMode?: string;
        payWithPayPhone?: string;
        qrPayload?: string;
        bankAccounts?: CuentaBancariaEmpresa[];
        message?: string;
      } | null;

      if (!res.ok || !data?.success) {
        openAdminBankVoucher(gateway === 'deuna' ? 'DEUNA' : 'PAYPHONE', data?.bankAccounts);
        setFeedback({
          ok: true,
          text: 'Usa el Código QR o la cuenta bancaria oficial configurada en Administración y registra tu comprobante abajo.',
        });
        return;
      }

      if (data.fallbackMode === 'INSTITUTIONAL_QR') {
        openAdminBankVoucher(gateway === 'deuna' ? 'DEUNA' : 'PAYPHONE', data.bankAccounts);
        setFeedback({
          ok: true,
          text:
            data.message ||
            'Escanea el Código QR Oficial o transfiere a la cuenta configurada por Administración y registra tu comprobante.',
        });
        return;
      }

      if (gateway === 'payphone' && data.payWithPayPhone) {
        window.open(data.payWithPayPhone, '_blank', 'noopener,noreferrer');
        setFeedback({
          ok: true,
          text: 'Ventana de pago PayPhone abierta para completar tu recarga.',
        });
      } else {
        setFeedback({
          ok: true,
          text: 'QR dinámico Deuna! generado. Completa el pago para acreditar tu saldo.',
        });
      }
    } catch {
      openAdminBankVoucher(gateway === 'deuna' ? 'DEUNA' : 'PAYPHONE');
      setFeedback({
        ok: false,
        text: 'Pasarela automática no disponible temporalmente. Usa los datos bancarios y QR oficiales de abajo.',
      });
    } finally {
      setRechargingGateway(null);
    }
  };

  const handleSubmitVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voucherMethod || voucherRef.trim().length < 4) return;
    setSubmittingVoucher(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/gobee/driver/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_driver_recharge',
          amount_usd: rechargeAmount,
          method: voucherMethod,
          bank_name: activeAccount?.banco || voucherMethod,
          plate: plate || undefined,
          reference_number: voucherRef.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        if (typeof data.new_balance_usd === 'number') {
          setBalanceUsd(data.new_balance_usd);
          setCanReceiveRides(data.new_balance_usd > 0);
          onBalanceSynced?.(data.new_balance_usd);
        }
        setFeedback({ ok: true, text: data.message });
        setVoucherRef('');
        setVoucherMethod(null);
        void fetchWallet();

        // Notificar en tiempo real a /admin/fletes -> Recargas IA
        try {
          const supabase = createClient();
          const ch = supabase.channel('gobee:admin-recharges-live');
          ch.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              void ch.send({
                type: 'broadcast',
                event: 'recharge_approved',
                payload: { role: 'driver', amount: rechargeAmount, at: Date.now() },
              });
              setTimeout(() => void supabase.removeChannel(ch), 1500);
            }
          });
        } catch {}
      } else {
        setFeedback({ ok: false, text: data?.error || 'No se pudo registrar el comprobante.' });
      }
    } finally {
      setSubmittingVoucher(false);
    }
  };

  const handleCopyAccountNumber = () => {
    if (!activeAccount?.numeroCuenta) return;
    navigator.clipboard?.writeText(activeAccount.numeroCuenta);
    setCopiedAccount(true);
    setTimeout(() => setCopiedAccount(false), 2000);
  };

  return (
    <section
      aria-label="Billetera Prepago GoBee Conductor"
      className="rounded-3xl bg-[#0F172A] border border-[#F59E0B]/40 text-white p-5 space-y-4 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-2xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-base font-black">Billetera Atómica GoBee</h3>
            <p className="text-xs text-slate-400">Saldo Operativo Unificado · Liquidación SRI</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canReceiveRides ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-black">
              <ShieldCheck className="w-3.5 h-3.5" />
              Apto para recibir viajes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-black">
              <AlertTriangle className="w-3.5 h-3.5" />
              Sin saldo · Viajes pausados
            </span>
          )}

          <button
            type="button"
            onClick={() => void fetchWallet()}
            aria-label="Actualizar saldo"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 text-[#FDBE3B] ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {!canReceiveRides && !loading && (
        <div className="rounded-2xl bg-rose-950/70 border border-rose-500/40 p-3.5 text-xs font-bold text-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>
            Tu Saldo de Recarga es <strong>$0.00 USD</strong>. Mientras no tengas saldo operativo, el sistema no te notificará solicitudes de viajes. Recarga desde $5.00 USD o traspasa desde tu Saldo de Retiro.
          </span>
        </div>
      )}

      {/* Saldo y métricas unificadas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <span className="text-xs font-bold text-slate-400">Saldo de Recarga (Operativo)</span>
          <p className="text-2xl font-black font-mono tabular-nums text-[#FDBE3B] mt-1">
            ${balanceUsd.toFixed(2)}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
            Saldo Retirable / Ganancia Neta
          </span>
          <p className="text-xl font-black font-mono tabular-nums text-emerald-400 mt-1">
            ${Math.max(withdrawableUsd, totalEarnedUsd).toFixed(2)}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 text-amber-400" />
            Comisiones Descontadas
          </span>
          <p className="text-xl font-black font-mono tabular-nums text-slate-200 mt-1">
            ${totalCommissionUsd.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Montos rápidos */}
      <div className="flex items-center gap-2">
        {[5, 10, 20, 50].map((amt) => (
          <button
            key={amt}
            type="button"
            onClick={() => setRechargeAmount(amt)}
            className={`min-h-[44px] flex-1 rounded-xl font-mono font-black text-sm border transition-colors cursor-pointer ${
              rechargeAmount === amt
                ? 'bg-[#F59E0B] text-[#0F172A] border-[#FDBE3B]'
                : 'bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            ${amt}
          </button>
        ))}
      </div>

      {/* Botones de recarga rápida */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          disabled={rechargingGateway !== null}
          onClick={() => void handleQuickRecharge('deuna')}
          className="min-h-[52px] rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {rechargingGateway === 'deuna' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <QrCode className="w-4 h-4" />
          )}
          <span>Deuna! (${rechargeAmount})</span>
        </button>

        <button
          type="button"
          disabled={rechargingGateway !== null}
          onClick={() => void handleQuickRecharge('payphone')}
          className="min-h-[52px] rounded-2xl bg-[#F59E0B] hover:bg-[#FDBE3B] text-[#0F172A] font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {rechargingGateway === 'payphone' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CreditCard className="w-4 h-4" />
          )}
          <span>PayPhone (${rechargeAmount})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            openAdminBankVoucher('TRANSFER');
            onRechargeTransferClick?.();
          }}
          className="min-h-[52px] rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <UploadCloud className="w-4 h-4 text-[#FDBE3B]" />
          <span>Comprobante</span>
        </button>
      </div>

      {/* Panel inline sincronizado en vivo con /admin/configuracion (Cuentas Bancarias y QR Oficial) */}
      {voucherMethod && activeAccount && (
        <form
          onSubmit={handleSubmitVoucher}
          className="rounded-2xl bg-slate-950 border border-[#FDBE3B]/40 p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase text-[#FDBE3B]">
              Recarga ${rechargeAmount}.00 USD · Cuentas Oficiales de Administración ({voucherMethod})
            </span>
            <button
              type="button"
              onClick={() => setVoucherMethod(null)}
              className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Selector de cuentas configuradas en /admin/configuracion */}
          {adminBankAccounts.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {adminBankAccounts.map((acc) => {
                const selected = acc.id === activeAccount.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSelectedAccountId(acc.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-black border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#FDBE3B] text-[#111827] border-[#FDBE3B]'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {acc.banco} {acc.qrUrl ? '· QR Oficial' : ''}
                  </button>
                );
              })}
            </div>
          )}

          {/* Datos bancarios reales + Código QR Oficial desde /admin/configuracion */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center rounded-2xl bg-slate-900/90 border border-slate-800 p-4">
            {activeAccount.qrUrl && (
              <div className="md:col-span-4 flex flex-col items-center gap-2">
                <div className="bg-white p-2.5 rounded-2xl shadow-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeAccount.qrUrl}
                    alt={`Código QR Oficial ${activeAccount.banco}`}
                    className="w-36 h-36 object-contain"
                  />
                </div>
                <span className="text-[10px] font-bold uppercase text-emerald-400">
                  QR Oficial {activeAccount.banco}
                </span>
              </div>
            )}

            <div className={`${activeAccount.qrUrl ? 'md:col-span-8' : 'md:col-span-12'} space-y-2 text-xs`}>
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div>
                  <span className="text-slate-400 block">Banco y Tipo de Cuenta</span>
                  <strong className="text-sm text-white">
                    {activeAccount.banco} · Cta. de {activeAccount.tipoCuenta}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAccountNumber}
                  className="min-h-[38px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-[#FDBE3B] font-mono text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedAccount ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAccount ? 'Copiado' : activeAccount.numeroCuenta}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-300">
                <div>
                  <span className="text-slate-400 block text-[11px]">Beneficiario / Titular</span>
                  <strong className="text-white">{activeAccount.beneficiario}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Cédula / RUC</span>
                  <strong className="font-mono text-white">{activeAccount.cedulaRuc}</strong>
                </div>
                {activeAccount.correoComprobantes && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block text-[11px]">Correo para Comprobantes</span>
                    <strong className="font-mono text-sky-300">{activeAccount.correoComprobantes}</strong>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              minLength={4}
              value={voucherRef}
              onChange={(e) => setVoucherRef(e.target.value)}
              placeholder="Nro. de comprobante / referencia de pago"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:border-[#FDBE3B] focus:outline-none"
            />
            <button
              type="submit"
              disabled={submittingVoucher || voucherRef.trim().length < 4}
              className="min-h-[44px] px-5 rounded-xl bg-[#FDBE3B] hover:bg-[#D97706] text-[#111827] font-black text-xs cursor-pointer disabled:opacity-50"
            >
              {submittingVoucher ? 'Enviando...' : 'Registrar Recarga'}
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-bold flex items-center gap-2 border ${
            feedback.ok
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </section>
  );
}
