'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Loader2,
  QrCode,
  RefreshCw,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export interface DriverWalletPanelProps {
  userId: string;
  onRechargeTransferClick?: () => void;
}

export async function settleCompletedRideAndEmitSri(rideId: string): Promise<{
  settled: boolean;
  error?: string;
}> {
  try {
    const supabase = createClient();
    const { error } = await supabase.rpc('settle_ride_wallet_atomic', {
      p_ride_id: rideId,
    });
    if (error) {
      return { settled: false, error: error.message };
    }
    // Notificar estado de firmas/facturación SRI autenticado
    await fetch('/api/facturacion/firmas', { method: 'GET' }).catch(() => {});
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
  onRechargeTransferClick,
}: DriverWalletPanelProps) {
  const [balanceUsd, setBalanceUsd] = useState<number>(0);
  const [totalEarnedUsd, setTotalEarnedUsd] = useState<number>(0);
  const [totalCommissionUsd, setTotalCommissionUsd] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [rechargingGateway, setRechargingGateway] = useState<'deuna' | 'payphone' | null>(
    null
  );
  const [rechargeAmount, setRechargeAmount] = useState<number>(10);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchWallet = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('fletes_wallet')
        .select('balance_usd, total_earned_usd, total_commission_usd')
        .eq('user_id', userId)
        .maybeSingle();

      if (data) {
        setBalanceUsd(Number(data.balance_usd || 0));
        setTotalEarnedUsd(Number(data.total_earned_usd || 0));
        setTotalCommissionUsd(Number(data.total_commission_usd || 0));
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void fetchWallet();
  }, [fetchWallet]);

  const handleQuickRecharge = async (gateway: 'deuna' | 'payphone') => {
    setRechargingGateway(gateway);
    setFeedback(null);
    try {
      const endpoint =
        gateway === 'deuna' ? '/api/pagos/deuna' : '/api/pagos/payphone';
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
        payWithPayPhone?: string;
        qrPayload?: string;
      } | null;

      if (!res.ok || !data?.success) {
        setFeedback(data?.error || 'No se pudo iniciar la recarga.');
        return;
      }

      if (gateway === 'payphone' && data.payWithPayPhone) {
        window.open(data.payWithPayPhone, '_blank', 'noopener,noreferrer');
        setFeedback('Ventana de pago PayPhone abierta para completar tu recarga.');
      } else {
        setFeedback('QR dinámico Deuna! generado. Completa el pago para acreditar tu saldo.');
      }
    } catch {
      setFeedback('Error de red iniciando la recarga.');
    } finally {
      setRechargingGateway(null);
    }
  };

  return (
    <section
      aria-label="Billetera Prepago GoBee Conductor"
      className="rounded-3xl bg-[#0F172A] border border-[#F59E0B]/40 text-white p-5 space-y-4 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-2xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-base font-black">Billetera Atómica GoBee</h3>
            <p className="text-xs text-slate-400">Liquidación instantánea · SRI</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void fetchWallet()}
          aria-label="Actualizar saldo"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
        >
          <RefreshCw className={`w-4 h-4 text-[#FDBE3B] ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Saldo y métricas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <span className="text-xs font-bold text-slate-400">Saldo Disponible</span>
          <p className="text-2xl font-black font-mono tabular-nums text-[#FDBE3B] mt-1">
            ${balanceUsd.toFixed(2)}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
            Ganancia Neta
          </span>
          <p className="text-xl font-black font-mono tabular-nums text-emerald-400 mt-1">
            ${totalEarnedUsd.toFixed(2)}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5">
          <span className="text-xs font-bold text-slate-400 flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 text-amber-400" />
            Comisiones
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
            className={`min-h-[44px] flex-1 rounded-xl font-mono font-black text-sm border transition-colors ${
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
          className="min-h-[52px] rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-black text-sm flex items-center justify-center gap-2"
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
          className="min-h-[52px] rounded-2xl bg-[#F59E0B] hover:bg-[#FDBE3B] text-[#0F172A] font-black text-sm flex items-center justify-center gap-2"
        >
          {rechargingGateway === 'payphone' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CreditCard className="w-4 h-4" />
          )}
          <span>PayPhone (${rechargeAmount})</span>
        </button>

        {onRechargeTransferClick && (
          <button
            type="button"
            onClick={onRechargeTransferClick}
            className="min-h-[52px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <UploadCloud className="w-4 h-4 text-[#FDBE3B]" />
            <span>Comprobante</span>
          </button>
        )}
      </div>

      {feedback && (
        <p className="text-xs font-semibold text-[#FDBE3B] bg-slate-900 rounded-xl p-3 border border-slate-800">
          {feedback}
        </p>
      )}
    </section>
  );
}
