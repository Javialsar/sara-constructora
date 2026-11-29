'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Gift,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import SaraUnifiedPaymentGatewayModal from '@/components/pagos/SaraUnifiedPaymentGatewayModal';
import {
  getClientGobeeWalletAction,
  rechargeClientGobeeWalletAction,
  type ClientWalletLedgerEntry,
  type GobeePromoCampaign,
} from '@/app/actions/gobeeEcosystemWalletActions';
import { TESORERIA_ECOSISTEMA_GRUPO_SARA } from '@/lib/gobee/gobeeWalletConstants';
import { GobeeHexLogo } from './GobeeHexLogo';

export interface GobeeClientWalletDrawerProps {
  isOpen: boolean;
  initialRechargeUSD?: number;
  onClose: () => void;
  onBalanceUpdated?: (totalUSD: number) => void;
}

const QUICK_AMOUNTS = [5, 10, 20, 50];

export function GobeeClientWalletDrawer({
  isOpen,
  initialRechargeUSD = 10,
  onClose,
  onBalanceUpdated,
}: GobeeClientWalletDrawerProps) {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [fullName, setFullName] = useState('Cliente GoBee');
  const [saldoRecargas, setSaldoRecargas] = useState(0);
  const [saldoBono, setSaldoBono] = useState(0);
  const [movimientos, setMovimientos] = useState<ClientWalletLedgerEntry[]>([]);
  const [promos, setPromos] = useState<GobeePromoCampaign[]>([]);

  const [selectedAmount, setSelectedAmount] = useState<number>(initialRechargeUSD);
  const [isGatewayOpen, setIsGatewayOpen] = useState(false);
  const [processingRecharge, setProcessingRecharge] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  useEffect(() => {
    if (initialRechargeUSD && initialRechargeUSD >= 2) {
      setSelectedAmount(initialRechargeUSD);
    }
  }, [initialRechargeUSD]);

  const refreshWallet = async () => {
    setLoading(true);
    try {
      const state = await getClientGobeeWalletAction();
      setAuthenticated(state.authenticated);
      if (state.fullName) setFullName(state.fullName);
      setSaldoRecargas(state.saldoRecargasUSD);
      setSaldoBono(state.saldoBonoUSD);
      setMovimientos(state.movimientos);
      setPromos(state.promos);
      onBalanceUpdated?.(state.totalDisponibleUSD);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setFeedbackBanner(null);
      refreshWallet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const totalUSD = +(saldoRecargas + saldoBono).toFixed(2);
  const bestMatchingPromo = promos
    .filter((p) => p.active && selectedAmount >= p.minRechargeUSD)
    .sort((a, b) => b.bonusUSD - a.bonusUSD)[0];

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Billetera Digital GoBee"
        className="fixed inset-0 z-[9500] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4"
      >
        <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-[#0B1120] border border-slate-800 text-white shadow-2xl p-5 space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <GobeeHexLogo size="sm" />
              <div>
                <h2 className="font-display text-lg font-black text-white leading-tight">
                  Billetera Go<span className="text-[#FDBE3B]">Bee</span>
                </h2>
                <p className="text-[11px] text-slate-400">
                  Recarga, acumula bonos y paga en 1 toque
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar billetera"
              className="w-9 h-9 rounded-full bg-slate-800/90 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#FDBE3B]" />
              <span>Sincronizando tu Billetera GoBee...</span>
            </div>
          ) : !authenticated ? (
            <div className="rounded-2xl bg-slate-900 border border-[#FDBE3B]/40 p-5 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FDBE3B]/20 text-[#FDBE3B] flex items-center justify-center">
                <Gift className="w-6 h-6" />
              </div>
              <h3 className="font-display text-lg font-black text-white">
                ¡Regístrate y recibe tu 1er Viaje Gratis ($2.50 USD)!
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Crea tu cuenta de cliente en 15 segundos para activar tu Billetera Digital GoBee, recibir tu bono de bienvenida y aprovechar promociones de recarga.
              </p>
              <Link
                href="/modulos/fletes/auth?modo=registro"
                className="w-full min-h-[48px] rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm flex items-center justify-center gap-2"
              >
                <span>Crear Cuenta y Reclamar Viaje Gratis</span>
              </Link>
            </div>
          ) : (
            <>
              {/* Tarjeta Principal de Saldos */}
              <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-[#111827] to-black border border-[#FDBE3B]/40 p-4 space-y-3 shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">
                    Total disponible para viajar
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {fullName.split(' ')[0]}
                  </span>
                </div>

                <div className="font-mono tabular-nums text-3xl font-black text-[#FDBE3B]">
                  ${totalUSD.toFixed(2)} <span className="text-xs text-slate-300">USD</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                  <div className="rounded-xl bg-white/5 px-3 py-2">
                    <div className="text-[10px] text-slate-400 font-semibold">Saldo Recargas</div>
                    <div className="font-mono tabular-nums text-sm font-black text-white">
                      ${saldoRecargas.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#FDBE3B]/10 border border-[#FDBE3B]/25 px-3 py-2">
                    <div className="text-[10px] text-[#FDBE3B] font-bold flex items-center gap-1">
                      <Gift className="w-3 h-3" /> Bonos Viaje
                    </div>
                    <div className="font-mono tabular-nums text-sm font-black text-[#FDBE3B]">
                      ${saldoBono.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              {feedbackBanner && (
                <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/40 px-3.5 py-2.5 text-xs font-bold text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{feedbackBanner}</span>
                </div>
              )}

              {/* Promoción Activa Destacada */}
              {promos[0] && (
                <div className="rounded-2xl bg-gradient-to-r from-[#FDBE3B]/20 to-amber-600/10 border border-[#FDBE3B]/45 p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#FDBE3B] flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> {promos[0].title}
                    </span>
                    <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-[#FDBE3B] text-[#111827]">
                      ACTIVA
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">{promos[0].description}</p>
                </div>
              )}

              {/* Selector Rápido de Recarga */}
              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-slate-300">
                  Selecciona un monto para recargar tu billetera
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {QUICK_AMOUNTS.map((amt) => {
                    const active = selectedAmount === amt;
                    const promoForAmt = promos.find((p) => p.active && amt >= p.minRechargeUSD);
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setSelectedAmount(amt)}
                        className={`relative min-h-[54px] rounded-xl border p-2 flex flex-col items-center justify-center transition-all cursor-pointer ${
                          active
                            ? 'bg-[#FDBE3B] border-[#FDBE3B] text-[#111827] shadow-lg'
                            : 'bg-slate-900 border-slate-800 text-white hover:border-slate-600'
                        }`}
                      >
                        <span className="font-mono tabular-nums text-sm font-black">${amt}</span>
                        {promoForAmt && (
                          <span
                            className={`text-[9px] font-extrabold leading-none mt-0.5 ${
                              active ? 'text-[#111827]' : 'text-emerald-400'
                            }`}
                          >
                            +${promoForAmt.bonusUSD} gratis
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={processingRecharge}
                  onClick={() => setIsGatewayOpen(true)}
                  className="w-full min-h-[50px] rounded-2xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer"
                >
                  {processingRecharge ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Acreditando saldo...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span>
                        Recargar ${selectedAmount.toFixed(2)} USD
                        {bestMatchingPromo ? ` (+$${bestMatchingPromo.bonusUSD.toFixed(2)} Bono)` : ''}
                      </span>
                    </>
                  )}
                </button>
                <p className="text-[10px] text-slate-400 text-center flex items-center justify-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  Custodia directa en Tesorería Oficial Grupo SARA
                </p>
              </div>

              {/* Historial Reciente */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Movimientos recientes
                </h3>
                {movimientos.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">Aún no registras movimientos.</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {movimientos.slice(0, 8).map((m) => {
                      const isPositive = m.amountUSD >= 0;
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl bg-slate-900/90 border border-slate-800/80 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isPositive ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            )}
                            <span className="truncate text-slate-200 font-medium">{m.title}</span>
                          </div>
                          <span
                            className={`font-mono tabular-nums font-black shrink-0 ${
                              isPositive ? 'text-emerald-400' : 'text-white'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            ${m.amountUSD.toFixed(2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pasarela Unificada hacia Cuentas del Dueño del Ecosistema */}
      {isGatewayOpen && (
        <SaraUnifiedPaymentGatewayModal
          isOpen={isGatewayOpen}
          onClose={() => setIsGatewayOpen(false)}
          modulo="FLETES"
          metodoInicial="qr"
          referenciaOperacionId={`GBTOP-${Date.now().toString().slice(-6)}`}
          tituloModal="Recarga de Billetera Digital · GoBee"
          subtituloModal={
            bestMatchingPromo
              ? `Recargas $${selectedAmount.toFixed(2)} + Recibes $${bestMatchingPromo.bonusUSD.toFixed(2)} de Bono`
              : `Recarga directa a tu saldo GoBee ($${selectedAmount.toFixed(2)} USD)`
          }
          amount={selectedAmount}
          beneficiario={{
            tipo: 'sara_holding',
            etiquetaRol: 'CUENTA RECAUDADORA DEL ECOSISTEMA:',
            nombreCompleto: TESORERIA_ECOSISTEMA_GRUPO_SARA.holderName,
            identificacion: TESORERIA_ECOSISTEMA_GRUPO_SARA.ruc,
            subtitulo: 'Custodia Central de Billeteras Digitales GoBee',
            bancoNombre: TESORERIA_ECOSISTEMA_GRUPO_SARA.bankName,
            numeroCuenta: TESORERIA_ECOSISTEMA_GRUPO_SARA.accountNumber,
            email: TESORERIA_ECOSISTEMA_GRUPO_SARA.email,
            telefonoContacto: TESORERIA_ECOSISTEMA_GRUPO_SARA.phone,
          }}
          onPaymentSuccess={async (details) => {
            setIsGatewayOpen(false);
            setProcessingRecharge(true);
            const res = await rechargeClientGobeeWalletAction({
              amountUSD: selectedAmount,
              methodName: details.metodoNombre,
              reference: details.referenciaComprobante,
              promoId: bestMatchingPromo?.id,
              idempotencyKey: `topup_${details.referenciaComprobante}`,
            });
            setProcessingRecharge(false);

            if (res.success) {
              const totalNow = +(res.saldoRecargasUSD + res.saldoBonoUSD).toFixed(2);
              setSaldoRecargas(res.saldoRecargasUSD);
              setSaldoBono(res.saldoBonoUSD);
              onBalanceUpdated?.(totalNow);
              setFeedbackBanner(
                res.bonusGrantedUSD > 0
                  ? `¡Recarga acreditada! Sumaste $${selectedAmount.toFixed(2)} + $${res.bonusGrantedUSD.toFixed(2)} USD de bono gratis.`
                  : `¡Recarga de $${selectedAmount.toFixed(2)} USD acreditada exitosamente!`
              );
              refreshWallet();
            }
          }}
        />
      )}
    </>
  );
}

export default GobeeClientWalletDrawer;
