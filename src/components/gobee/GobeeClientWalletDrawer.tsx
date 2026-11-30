'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CreditCard,
  Gift,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import SaraUnifiedPaymentGatewayModal from '@/components/pagos/SaraUnifiedPaymentGatewayModal';
import {
  getClientGobeeWalletAction,
  rechargeClientGobeeWalletAction,
  type ClientWalletLedgerEntry,
  type EcosystemTreasuryBankInfo,
} from '@/app/actions/gobeeEcosystemWalletActions';
import {
  calculateBonusForRechargeAmount,
  DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
  DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD,
  resolveEffectiveGobeePromotions,
  type EffectiveGobeePromotionsSnapshot,
} from '@/lib/gobee/gobeePromotionsCatalog';
import {
  DEFAULT_CUENTAS_BANCARIAS,
  type CuentaBancariaEmpresa,
} from '@/lib/services/datosBancariosService';
import { TESORERIA_ECOSISTEMA_GRUPO_SARA } from '@/lib/gobee/gobeeWalletConstants';
import { GobeeHexLogo } from './GobeeHexLogo';

export interface GobeeClientWalletDrawerProps {
  isOpen: boolean;
  initialRechargeUSD?: number;
  onClose: () => void;
  onBalanceUpdated?: (totalUSD: number) => void;
}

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
  const [isFirstRechargeEligible, setIsFirstRechargeEligible] = useState(true);
  const [movimientos, setMovimientos] = useState<ClientWalletLedgerEntry[]>([]);
  const [effectivePromotions, setEffectivePromotions] = useState<EffectiveGobeePromotionsSnapshot>(
    () => resolveEffectiveGobeePromotions(DEFAULT_GOBEE_BASE_PROMOS_CONFIG, [])
  );
  const [ecosystemBankAccounts, setEcosystemBankAccounts] = useState<CuentaBancariaEmpresa[]>(
    DEFAULT_CUENTAS_BANCARIAS
  );
  const [treasuryBank, setTreasuryBank] = useState<EcosystemTreasuryBankInfo>(
    TESORERIA_ECOSISTEMA_GRUPO_SARA
  );

  const [selectedAmount, setSelectedAmount] = useState<number>(initialRechargeUSD);
  const [isGatewayOpen, setIsGatewayOpen] = useState(false);
  const [processingRecharge, setProcessingRecharge] = useState(false);
  const [feedbackState, setFeedbackState] = useState<{
    type: 'success' | 'error';
    message: string;
    auditSeal?: string;
    agents?: string[];
  } | null>(null);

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
      setIsFirstRechargeEligible(state.isFirstRechargeEligible);
      setMovimientos(state.movimientos);
      setEffectivePromotions(state.effectivePromotions);
      setEcosystemBankAccounts(
        state.ecosystemBankAccounts?.length > 0
          ? state.ecosystemBankAccounts
          : DEFAULT_CUENTAS_BANCARIAS
      );
      setTreasuryBank(state.treasuryBank || TESORERIA_ECOSISTEMA_GRUPO_SARA);
      onBalanceUpdated?.(state.totalDisponibleUSD);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setFeedbackState(null);
      refreshWallet();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const totalUSD = +(saldoRecargas + saldoBono).toFixed(2);
  const rechargeAmounts =
    effectivePromotions.rechargeAmountsUSD?.length > 0
      ? effectivePromotions.rechargeAmountsUSD
      : [...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD];

  const selectedBonusCalc = calculateBonusForRechargeAmount({
    amountUSD: selectedAmount,
    isFirstRecharge: isFirstRechargeEligible,
    effective: effectivePromotions,
  });

  const showFirstRechargeBanner =
    isFirstRechargeEligible &&
    effectivePromotions.firstRechargeEnabled &&
    effectivePromotions.firstRechargePct > 0;

  const activeSeasonalPromo = !showFirstRechargeBanner
    ? effectivePromotions.activeGeneralReloadPromo
    : null;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Billetera Digital GoBee"
        className="fixed inset-0 z-[9500] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4"
      >
        <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-[#0B1120] border border-slate-800 text-white shadow-2xl p-5 space-y-4">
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
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full bg-slate-800/90 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer transition-colors"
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
                ¡Regístrate y recibe tu 1er Viaje Gratis ($
                {effectivePromotions.welcomeFreeRideUSD.toFixed(2)} USD)!
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Crea tu cuenta de pasajero en 15 segundos para activar tu Billetera Digital GoBee,
                recibir{' '}
                <strong className="font-mono tabular-nums text-[#FDBE3B]">
                  ${effectivePromotions.welcomeFreeRideUSD.toFixed(2)} USD
                </strong>{' '}
                de bienvenida
                {effectivePromotions.firstRechargeEnabled &&
                effectivePromotions.firstRechargePct > 0 ? (
                  <>
                    {' '}
                    y ganar{' '}
                    <strong className="font-mono tabular-nums text-emerald-400">
                      +{effectivePromotions.firstRechargePct}% extra
                    </strong>{' '}
                    en tu primera recarga.
                  </>
                ) : (
                  '.'
                )}
              </p>
              <Link
                href="/modulos/fletes/auth?rol=cliente&modo=registro&next=/modulos/fletes"
                className="w-full min-h-[48px] rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm flex items-center justify-center gap-2 transition-colors"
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

              {/* Distintivo Cuadrilla IA de Validación Autónoma */}
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/35 px-3.5 py-2.5 flex items-center gap-2.5">
                <Bot className="w-4 h-4 text-emerald-400 shrink-0" />
                <p className="text-[11px] font-bold text-emerald-200 leading-snug">
                  🤖 Validación Automática IA (QR · Transferencia · Tarjeta) — Acreditación al instante sin espera humana
                </p>
              </div>

              {/* Banner de Resultado: Sello Autónomo Esmeralda o Alerta Anti-Replay Ámbar/Roja */}
              {feedbackState && (
                <div
                  role="status"
                  className={`rounded-2xl border px-3.5 py-3 text-xs space-y-1.5 animate-in fade-in ${
                    feedbackState.type === 'success'
                      ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-100'
                      : 'bg-amber-950/85 border-amber-500/60 text-amber-100'
                  }`}
                >
                  <div className="flex items-start gap-2 font-bold">
                    {feedbackState.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <span>{feedbackState.message}</span>
                  </div>
                  {feedbackState.auditSeal && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-500/25 text-[10px] font-mono">
                      <span className="text-emerald-300 font-bold">
                        Sello IA: {feedbackState.auditSeal}
                      </span>
                      {feedbackState.agents && feedbackState.agents.length > 0 && (
                        <span className="text-emerald-400/90">
                          {feedbackState.agents.join(' · ')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Banner Destacado: Promoción Primera Recarga (+20% o campaña vigente) o Temporada */}
              {showFirstRechargeBanner ? (
                <div className="rounded-2xl bg-gradient-to-r from-[#FDBE3B]/20 via-amber-500/15 to-emerald-500/10 border border-[#FDBE3B]/50 p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#FDBE3B] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{effectivePromotions.firstRechargeCampaignTitle}</span>
                    </span>
                    <span className="text-[10px] font-mono tabular-nums font-black px-2 py-0.5 rounded bg-[#FDBE3B] text-[#111827] shrink-0">
                      +{effectivePromotions.firstRechargePct}% GRATIS
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    Eres elegible para tu{' '}
                    <strong>Promoción de Primera Recarga</strong>: recibe{' '}
                    <strong className="font-mono tabular-nums text-emerald-300">
                      +{effectivePromotions.firstRechargePct}% adicional
                    </strong>{' '}
                    desde{' '}
                    <span className="font-mono tabular-nums">
                      ${effectivePromotions.firstRechargeMinUSD.toFixed(2)} USD
                    </span>{' '}
                    (tope máx.{' '}
                    <span className="font-mono tabular-nums">
                      ${effectivePromotions.firstRechargeMaxBonusUSD.toFixed(2)} USD
                    </span>
                    ).
                  </p>
                </div>
              ) : activeSeasonalPromo ? (
                <div className="rounded-2xl bg-gradient-to-r from-emerald-500/20 to-[#FDBE3B]/15 border border-emerald-400/45 p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{activeSeasonalPromo.titulo}</span>
                    </span>
                    <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-emerald-400 text-slate-950 shrink-0">
                      CAMPAÑA ACTIVA
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    {activeSeasonalPromo.descripcion}
                  </p>
                </div>
              ) : null}

              {/* Botonera Dinámica de Montos de Recarga ($5, $10, $20, $30, $50) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-slate-300">
                    Selecciona un monto para recargar tu billetera
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {ecosystemBankAccounts.length}{' '}
                    {ecosystemBankAccounts.length === 1 ? 'cuenta oficial' : 'cuentas oficiales'}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {rechargeAmounts.map((amt) => {
                    const active = selectedAmount === amt;
                    const bonusInfo = calculateBonusForRechargeAmount({
                      amountUSD: amt,
                      isFirstRecharge: isFirstRechargeEligible,
                      effective: effectivePromotions,
                    });
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setSelectedAmount(amt)}
                        className={`relative min-h-[58px] rounded-xl border p-2 flex flex-col items-center justify-center transition-all cursor-pointer ${
                          active
                            ? 'bg-[#FDBE3B] border-[#FDBE3B] text-[#111827] shadow-lg scale-[1.02]'
                            : 'bg-slate-900 border-slate-800 text-white hover:border-slate-600'
                        }`}
                      >
                        <span className="font-mono tabular-nums text-sm font-black">
                          ${amt}
                        </span>
                        {bonusInfo.bonusUSD > 0 && bonusInfo.label && (
                          <span
                            className={`font-mono tabular-nums text-[9px] font-extrabold leading-tight mt-0.5 text-center ${
                              active ? 'text-[#111827]' : 'text-emerald-400'
                            }`}
                          >
                            {bonusInfo.label}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={processingRecharge}
                  onClick={() => {
                    setFeedbackState(null);
                    setIsGatewayOpen(true);
                  }}
                  className="w-full min-h-[50px] rounded-2xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {processingRecharge ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Cuadrilla SARA-PAGOS acreditando recarga...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span className="font-mono tabular-nums">
                        Recargar ${selectedAmount.toFixed(2)} USD
                        {selectedBonusCalc.bonusUSD > 0
                          ? ` (+$${selectedBonusCalc.bonusUSD.toFixed(2)} Bono)`
                          : ''}
                      </span>
                    </>
                  )}
                </button>
                <p className="text-[10px] text-slate-400 text-center flex items-center justify-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>
                    Custodia directa en cuentas oficiales de {treasuryBank.holderName}
                  </span>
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

      {/* Pasarela Unificada Sincronizada con Cuentas Oficiales de /admin/configuracion */}
      {isGatewayOpen && (
        <SaraUnifiedPaymentGatewayModal
          isOpen={isGatewayOpen}
          onClose={() => setIsGatewayOpen(false)}
          modulo="FLETES"
          metodoInicial="qr"
          cuentasEcosistema={ecosystemBankAccounts}
          autoConfirmOnApprove={true}
          emitirFacturaAutomatica={false}
          referenciaOperacionId={`GBTOP-${Date.now().toString().slice(-6)}`}
          tituloModal="Recarga Automática · Billetera GoBee"
          subtituloModal={
            selectedBonusCalc.bonusUSD > 0
              ? `Recargas $${selectedAmount.toFixed(2)} + Recibes $${selectedBonusCalc.bonusUSD.toFixed(2)} de Bono (${selectedBonusCalc.appliedRuleTitle})`
              : `Recarga directa auto-validada a tu saldo GoBee ($${selectedAmount.toFixed(2)} USD)`
          }
          amount={selectedAmount}
          beneficiario={{
            tipo: 'sara_holding',
            etiquetaRol: 'CUENTA RECAUDADORA OFICIAL DEL ECOSISTEMA:',
            nombreCompleto: treasuryBank.holderName,
            identificacion: treasuryBank.ruc,
            subtitulo: 'Custodia Central de Billeteras Digitales GoBee',
            bancoNombre: treasuryBank.bankName,
            numeroCuenta: treasuryBank.accountNumber,
            email: treasuryBank.email,
            telefonoContacto: treasuryBank.phone,
          }}
          onPaymentSuccess={async (details) => {
            setIsGatewayOpen(false);
            setProcessingRecharge(true);
            setFeedbackState(null);

            const methodType: 'qr' | 'transferencia' | 'tarjeta' =
              details.metodo === 'qr'
                ? 'qr'
                : details.metodo === 'tarjeta'
                  ? 'tarjeta'
                  : 'transferencia';

            const res = await rechargeClientGobeeWalletAction({
              amountUSD: selectedAmount,
              methodType,
              methodName: details.metodoNombre,
              reference: details.referenciaComprobante,
              targetBankAccountId: details.cuentaDestinoId,
              voucherUrl: details.voucherUrl,
              idempotencyKey: `topup_${details.transaccionId}_${details.referenciaComprobante}`,
            });

            setProcessingRecharge(false);

            if (res.success) {
              const totalNow = +(res.saldoRecargasUSD + res.saldoBonoUSD).toFixed(2);
              setSaldoRecargas(res.saldoRecargasUSD);
              setSaldoBono(res.saldoBonoUSD);
              onBalanceUpdated?.(totalNow);
              setFeedbackState({
                type: 'success',
                message:
                  res.bonusGrantedUSD > 0
                    ? `¡Recarga validada al instante! Sumaste $${selectedAmount.toFixed(2)} + $${res.bonusGrantedUSD.toFixed(2)} USD de bono gratis.`
                    : `¡Recarga de $${selectedAmount.toFixed(2)} USD validada y acreditada al instante!`,
                auditSeal: res.agentAuditSeal,
                agents: res.validatedByAgents,
              });
              refreshWallet();
            } else {
              setFeedbackState({
                type: 'error',
                message:
                  res.error ||
                  'No se pudo validar el comprobante de recarga. Verifica la referencia e inténtalo de nuevo.',
              });
            }
          }}
        />
      )}
    </>
  );
}

export default GobeeClientWalletDrawer;
