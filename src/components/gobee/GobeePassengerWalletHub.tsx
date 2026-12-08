'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  FileCode2,
  FileText,
  Gift,
  History,
  KeyRound,
  Loader2,
  QrCode,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { GobeeInitialSessionUser } from '@/lib/gobee/getGobeeServerSession';
import type { CuentaBancariaEmpresa } from '@/lib/services/datosBancariosService';
import { GobeePublicFooter } from './GobeePublicNavbar';
import { GobeePassengerTopBar } from './GobeePassengerTopBar';

interface WalletState {
  user_id: string;
  passenger_recharge_balance: number;
  passenger_promo_balance: number;
  passenger_total_spent_trips: number;
  first_recharge_completed: boolean;
  welcome_bonus_claimed: boolean;
  referral_code: string;
  phone_e164: string | null;
  has_transfer_pin: boolean;
}

interface PromoRules {
  welcome_bonus_amount: number;
  first_recharge_bonus_pct: number;
  referral_reward_amount: number;
  referral_min_recharge: number;
  cashback_spend_milestone: number;
  cashback_reward_pct: number;
  p2p_daily_limit: number;
  p2p_fee_usd?: number;
  p2p_free_below_usd?: number;
}

interface LedgerRow {
  id: string;
  trip_id: string | null;
  tx_type: string;
  pocket: string;
  amount: number;
  balance_after: number;
  description: string;
  created_at: string;
}

interface ReferralRow {
  id: string;
  referred_id: string;
  referral_code: string;
  status: 'pending_recharge' | 'rewarded' | 'rejected_fraud';
  qualifying_recharge_amount: number | null;
  reward_amount: number;
  rewarded_at: string | null;
  created_at: string;
}

interface TripRow {
  id: string;
  vertical: string;
  status: string;
  origin_address: string;
  dest_address: string;
  quoted_fare: number;
  final_fare: number | null;
  driver_plate: string | null;
  driver_name: string | null;
  payment_method: string;
  payment_status: string;
  sri_status: string;
  epod_url: string | null;
  ride_pdf_url: string | null;
  sri_xml_url: string | null;
  created_at: string;
}

const OFFICIAL_AMOUNTS = [5, 10, 20, 30, 50];

function formatEcuadorDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-EC', {
      timeZone: 'America/Guayaquil',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function GobeePassengerWalletHub({
  initialUser,
}: {
  initialUser: GobeeInitialSessionUser | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTabParam = searchParams.get('tab');
  const isFocusedTab =
    activeTabParam === 'recargar' ||
    activeTabParam === 'transferir' ||
    activeTabParam === 'promociones' ||
    activeTabParam === 'referidos' ||
    activeTabParam === 'historial';
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<WalletState | null>(null);
  const [rules, setRules] = useState<PromoRules>({
    welcome_bonus_amount: 2.5,
    first_recharge_bonus_pct: 20,
    referral_reward_amount: 1.0,
    referral_min_recharge: 5.0,
    cashback_spend_milestone: 50.0,
    cashback_reward_pct: 5.0,
    p2p_daily_limit: 50.0,
    p2p_fee_usd: 0.25,
    p2p_free_below_usd: 0,
  });
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [referrals, setReferrals] = useState<ReferralRow[]>([]);
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [adminBankAccounts, setAdminBankAccounts] = useState<CuentaBancariaEmpresa[]>([]);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  const [copiedBankNum, setCopiedBankNum] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Historial tabs & filters
  const [historyTab, setHistoryTab] = useState<'viajes' | 'extracto'>('viajes');
  const [ledgerFilter, setLedgerFilter] = useState<
    'ALL' | 'RECHARGE' | 'TRIP_PAYMENT' | 'P2P' | 'REFERRAL' | 'CASHBACK'
  >('ALL');

  // Modal Recarga 2 pasos (abre directo sin pantalla intermedia si viene de ?tab=recargar)
  const [rechargeModalOpen, setRechargeModalOpen] = useState(
    () => activeTabParam === 'recargar' && Boolean(initialUser)
  );
  const [rechargeStep, setRechargeStep] = useState<1 | 2>(1);
  const [rechargeAmount, setRechargeAmount] = useState<number>(10);
  const [rechargeMethod, setRechargeMethod] = useState<'card' | 'deuna' | 'bank'>('card');
  const [bankName, setBankName] = useState('Banco Pichincha');
  const [bankRef, setBankRef] = useState('');
  const [bankReceiptName, setBankReceiptName] = useState('');
  const [submittingRecharge, setSubmittingRecharge] = useState(false);

  // Modal P2P (abre directo sin pantalla intermedia si viene de ?tab=transferir)
  const [p2pModalOpen, setP2pModalOpen] = useState(
    () => activeTabParam === 'transferir' && Boolean(initialUser)
  );
  const [p2pPhone, setP2pPhone] = useState('+593');
  const [p2pAmount, setP2pAmount] = useState('5.00');
  const [p2pPin, setP2pPin] = useState('');
  const [p2pRecipient, setP2pRecipient] = useState<{ masked_name: string; phone_e164: string } | null>(null);
  const [p2pBusy, setP2pBusy] = useState(false);
  const [p2pReceipt, setP2pReceipt] = useState<{
    amount: number;
    fee: number;
    totalDebited: number;
    to: string;
    ref: string;
  } | null>(null);
  const [newPinMode, setNewPinMode] = useState(false);
  const [newPinValue, setNewPinValue] = useState('');

  // Referidos & LOPDP
  const [copiedCode, setCopiedCode] = useState(false);
  const [lopdpModalOpen, setLopdpModalOpen] = useState(false);
  const [lopdpBusy, setLopdpBusy] = useState(false);

  const loadWalletData = useCallback(async () => {
    if (!initialUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/gobee/wallet', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setWallet(data.wallet);
        if (data.rules) setRules(data.rules);
        setLedger(data.ledger || []);
        setReferrals(data.referrals || []);
        setTrips(data.trips || []);
        if (Array.isArray(data.bank_accounts) && data.bank_accounts.length > 0) {
          setAdminBankAccounts(data.bank_accounts);
          setSelectedBankAccountId((prev) => prev || data.bank_accounts[0].id);
          setBankName((prev) => prev || data.bank_accounts[0].banco);
        }
      }
    } catch {
      setBanner({ type: 'error', text: 'No se pudo cargar tu billetera GoBee.' });
    } finally {
      setLoading(false);
    }
  }, [initialUser]);

  useEffect(() => {
    loadWalletData();
  }, [loadWalletData]);

  // Sincronización reactiva al cambiar de opción en el menú hamburguesa (sin esperar ni mostrar pantallas intermedias)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (activeTabParam === 'recargar' && initialUser) {
      setP2pModalOpen(false);
      setRechargeStep(1);
      setRechargeModalOpen(true);
    } else if (activeTabParam === 'transferir' && initialUser) {
      setRechargeModalOpen(false);
      setP2pReceipt(null);
      setP2pModalOpen(true);
    } else if (
      activeTabParam === 'promociones' ||
      activeTabParam === 'referidos' ||
      activeTabParam === 'historial'
    ) {
      setRechargeModalOpen(false);
      setP2pModalOpen(false);
    }
  }, [initialUser, activeTabParam]);

  const cashbackProgress = useMemo(() => {
    const milestone = Math.max(1, Number(rules.cashback_spend_milestone || 50));
    const spent = Number(wallet?.passenger_total_spent_trips || 0);
    const currentCycleSpent = spent % milestone;
    const pct = Math.min(100, Math.round((currentCycleSpent / milestone) * 100));
    const nextBonus = Number(((milestone * Number(rules.cashback_reward_pct || 5)) / 100).toFixed(2));
    return { currentCycleSpent, milestone, pct, nextBonus };
  }, [wallet, rules]);

  const filteredLedger = useMemo(() => {
    return ledger.filter((row) => {
      if (ledgerFilter === 'ALL') return true;
      if (ledgerFilter === 'RECHARGE') return row.tx_type === 'RECHARGE' || row.tx_type === 'PROMO_FIRST_RECHARGE';
      if (ledgerFilter === 'TRIP_PAYMENT') return row.tx_type === 'TRIP_PAYMENT';
      if (ledgerFilter === 'P2P') return row.tx_type === 'P2P_OUT' || row.tx_type === 'P2P_IN';
      if (ledgerFilter === 'REFERRAL') return row.tx_type === 'PROMO_REFERRAL_REWARD';
      if (ledgerFilter === 'CASHBACK') return row.tx_type === 'PROMO_CASHBACK_MILESTONE';
      return true;
    });
  }, [ledger, ledgerFilter]);

  const handleCopyReferral = () => {
    if (!wallet?.referral_code) return;
    navigator.clipboard?.writeText(wallet.referral_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const whatsappInviteHref = useMemo(() => {
    const code = wallet?.referral_code || 'GOBEE';
    const msg = `¡Viaja con GoBee en Ecuador! Regístrate con mi código ${code}, recibe $${rules.welcome_bonus_amount.toFixed(
      2
    )} USD en tu primer viaje y al recargar desde $${rules.referral_min_recharge.toFixed(
      2
    )} USD ambos ganamos beneficios: https://sara-constructora.vercel.app/gobee/pasajero?ref=${encodeURIComponent(
      code
    )}`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [wallet, rules]);

  const handleLookupP2PRecipient = async () => {
    setP2pBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/gobee/wallet/p2p?phone=${encodeURIComponent(p2pPhone.trim())}`);
      const data = await res.json();
      if (!data.success) {
        setP2pRecipient(null);
        setBanner({ type: 'error', text: data.error || 'Usuario no encontrado.' });
      } else {
        setP2pRecipient(data.recipient);
      }
    } finally {
      setP2pBusy(false);
    }
  };

  const handleSetPin = async () => {
    setP2pBusy(true);
    try {
      const res = await fetch('/api/gobee/wallet/p2p', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_pin', pin: newPinValue }),
      });
      const data = await res.json();
      if (!data.success) {
        setBanner({ type: 'error', text: data.error || 'No se pudo guardar el PIN.' });
      } else {
        setNewPinMode(false);
        setNewPinValue('');
        setBanner({ type: 'success', text: 'PIN transaccional de 4 dígitos configurado con éxito.' });
        await loadWalletData();
      }
    } finally {
      setP2pBusy(false);
    }
  };

  const handleSendP2P = async () => {
    if (!p2pRecipient) return;
    setP2pBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/gobee/wallet/p2p', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiver_phone: p2pRecipient.phone_e164,
          amount_usd: Number(p2pAmount),
          pin: p2pPin,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setBanner({ type: 'error', text: data.error || 'No se pudo completar la transferencia P2P.' });
      } else {
        const feeCharged = Number(data.fee_usd ?? 0);
        const totalDebited = Number(data.total_debited_usd ?? Number(p2pAmount) + feeCharged);
        setP2pReceipt({
          amount: Number(p2pAmount),
          fee: feeCharged,
          totalDebited,
          to: `${p2pRecipient.masked_name} (${p2pRecipient.phone_e164})`,
          ref: data.idempotency_key || 'P2P-OK',
        });
        setP2pPin('');
        await loadWalletData();
      }
    } finally {
      setP2pBusy(false);
    }
  };

  const handleSubmitBankReceipt = async () => {
    setSubmittingRecharge(true);
    setBanner(null);
    try {
      const res = await fetch('/api/gobee/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_bank_receipt',
          amount_usd: rechargeAmount,
          bank_name: bankName,
          reference_number: bankRef,
          receipt_path: `${wallet?.user_id || 'user'}/${Date.now()}-${bankReceiptName || 'comprobante.jpg'}`,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setBanner({ type: 'error', text: data.error || 'Error enviando comprobante.' });
      } else {
        setRechargeModalOpen(false);
        setRechargeStep(1);
        setBankRef('');
        setBanner({
          type: 'success',
          text: `${data.message} Volviendo al mapa principal...`,
        });

        // Notificar en tiempo real a /admin/fletes -> Recargas IA
        try {
          const supabase = createClient();
          const ch = supabase.channel('gobee:admin-recharges-live');
          ch.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              void ch.send({
                type: 'broadcast',
                event: 'recharge_approved',
                payload: {
                  role: 'passenger',
                  amount: rechargeAmount,
                  recharge: data.recharge || null,
                  at: Date.now(),
                },
              });
              setTimeout(() => void supabase.removeChannel(ch), 1200);
            }
          });
        } catch {
          // Non-blocking
        }

        await loadWalletData();
        setTimeout(() => {
          router.push('/modulos/fletes');
        }, 1200);
      }
    } finally {
      setSubmittingRecharge(false);
    }
  };

  const handleAnonymizeLopdp = async () => {
    setLopdpBusy(true);
    try {
      const res = await fetch('/api/gobee/lopdp', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setLopdpModalOpen(false);
        setBanner({ type: 'success', text: data.message });
        await loadWalletData();
      } else {
        setBanner({ type: 'error', text: data.error || 'No se pudo procesar la solicitud LOPDP.' });
      }
    } finally {
      setLopdpBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#09090B] font-sans antialiased selection:bg-[#FDBE3B] selection:text-[#111827] flex flex-col">
      {/* BARRA SUPERIOR FIJA COMPARTIDA CON EL MAPA (SIEMPRE VISIBLE CON SALDO Y MENÚ ≡) */}
      <GobeePassengerTopBar
        userName={initialUser?.name || initialUser?.email || ''}
        isAuthenticated={Boolean(initialUser)}
        externalBalanceUSD={
          wallet ? wallet.passenger_recharge_balance + wallet.passenger_promo_balance : null
        }
        activeRoute="wallet"
      />

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6 flex-1">
        {/* Header: en modo enfocado (?tab=...) va directo al proceso con botón Volver al Mapa, sin pantalla intermedia */}
        {isFocusedTab ? (
          <div className="flex items-center justify-between gap-3">
            <Link
              href="/modulos/fletes"
              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#52525B] hover:text-[#09090B] min-h-[40px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver al Mapa</span>
            </Link>
            <Link
              href="/gobee/pasajero/billetera"
              className="text-xs font-bold text-[#D97706] hover:underline"
            >
              Ver resumen completo
            </Link>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <Link
                href="/modulos/fletes"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#52525B] hover:text-[#09090B] min-h-[44px]"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Volver al Mapa de Viajes</span>
              </Link>
              <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-[#09090B]">
                Mi Billetera GoBee
              </h1>
              <p className="text-sm text-[#52525B]">
                Circuito cerrado transparente en USD · Zona horaria Ecuador (UTC-5)
              </p>
            </div>

            {initialUser && (
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRechargeStep(1);
                    setRechargeModalOpen(true);
                  }}
                  className="min-h-[48px] px-5 rounded-full bg-[#FDBE3B] hover:bg-[#D97706] text-[#111827] font-black text-sm inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <Wallet className="w-4 h-4" />
                  <span>Recargar Saldo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setP2pReceipt(null);
                    setP2pModalOpen(true);
                  }}
                  className="min-h-[48px] px-5 rounded-full bg-[#111827] hover:bg-zinc-800 text-white font-bold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4 text-[#FDBE3B]" />
                  <span>Enviar Saldo P2P</span>
                </button>
              </div>
            )}
          </div>
        )}

        {banner && (
          <div
            className={`rounded-2xl p-4 text-sm font-bold flex items-center justify-between gap-3 border ${
              banner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              aria-label="Cerrar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {!initialUser ? (
          <div className="rounded-3xl bg-white border border-black/10 p-8 sm:p-10 text-center space-y-5 shadow-xs">
            <div className="w-16 h-16 rounded-2xl bg-[#FDBE3B] text-[#111827] mx-auto flex items-center justify-center">
              <Wallet className="w-8 h-8" />
            </div>
            <h2 className="font-display text-2xl font-black">Inicia sesión para gestionar tu Billetera GoBee</h2>
            <p className="text-sm text-[#52525B] max-w-md mx-auto">
              Consulta tu Saldo Recargado, Saldo Promocional ($2.50 en tu primer viaje), envía saldo P2P sin comisiones y descarga tus comprobantes RIDE / XML del SRI.
            </p>
            <Link
              href={`/modulos/fletes/auth?rol=cliente&modo=login&next=${encodeURIComponent('/gobee/pasajero/billetera')}`}
              className="min-h-[50px] px-8 rounded-full bg-[#111827] text-white font-black text-sm inline-flex items-center gap-2"
            >
              <span>Iniciar Sesión / Crear Cuenta</span>
              <ArrowUpRight className="w-4 h-4 text-[#FDBE3B]" />
            </Link>
          </div>
        ) : loading ? (
          <div className="rounded-3xl bg-white border border-black/10 p-12 flex flex-col items-center justify-center gap-3 text-[#52525B]">
            <Loader2 className="w-8 h-8 animate-spin text-[#D97706]" />
            <span className="text-sm font-bold">Sincronizando saldos y libro mayor inmutable...</span>
          </div>
        ) : (
          <>
            {/* ============================================================== */}
            {/* BLOQUE 1: DOBLE BOLSILLO TRANSPARENTE (Solo en vista general)  */}
            {/* ============================================================== */}
            {!isFocusedTab && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Tarjeta Principal: Ámbar Miel */}
              <div className="rounded-3xl bg-[#FDBE3B] text-[#111827] p-6 sm:p-7 shadow-md flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-block px-3 py-1 rounded-full bg-[#111827] text-[#FDBE3B] text-[11px] font-black uppercase tracking-wider">
                      Saldo Recargado
                    </span>
                    <div className="font-mono tabular-nums text-4xl sm:text-5xl font-black mt-3">
                      ${(wallet?.passenger_recharge_balance ?? 0).toFixed(2)}
                      <span className="text-lg font-bold ml-1.5">USD</span>
                    </div>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-[#111827]/10 flex items-center justify-center">
                    <Wallet className="w-6 h-6 text-[#111827]" />
                  </div>
                </div>
                <p className="text-xs sm:text-sm font-bold text-[#111827]/85">
                  Disponible para viajes y transferencias entre pasajeros · No retirable a cuentas bancarias.
                </p>
              </div>

              {/* Tarjeta Secundaria: Blanco con borde Ámbar */}
              <div className="rounded-3xl bg-white border-2 border-[#FDBE3B] text-[#09090B] p-6 sm:p-7 shadow-xs flex flex-col justify-between gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-[11px] font-black uppercase tracking-wider">
                      Saldo Promocional
                    </span>
                    <div className="font-mono tabular-nums text-4xl sm:text-5xl font-black mt-3 text-[#09090B]">
                      ${(wallet?.passenger_promo_balance ?? 0).toFixed(2)}
                      <span className="text-lg font-bold text-[#52525B] ml-1.5">USD</span>
                    </div>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] flex items-center justify-center">
                    <Gift className="w-6 h-6 text-[#D97706]" />
                  </div>
                </div>
                <p className="text-xs sm:text-sm font-bold text-[#52525B]">
                  Uso exclusivo en viajes GoBee · No transferible P2P ni retirable.
                </p>
              </div>
            </section>
            )}

            {/* Barra de Progreso de Cashback */}
            {(!isFocusedTab || activeTabParam === 'promociones') && (
            <section id="sec-promociones" className="scroll-mt-20 rounded-3xl bg-[#111827] text-white p-6 sm:p-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-5 h-5 text-[#FDBE3B]" />
                  <h2 className="font-display text-lg sm:text-xl font-black">
                    Progreso de Cashback Automático ({rules.cashback_reward_pct}%)
                  </h2>
                </div>
                <span className="font-mono tabular-nums text-xs font-black px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] w-fit">
                  Próximo bono: +${cashbackProgress.nextBonus.toFixed(2)} USD
                </span>
              </div>

              <div className="w-full h-3.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FDBE3B] to-[#D97706] transition-all duration-500"
                  style={{ width: `${cashbackProgress.pct}%` }}
                />
              </div>

              <p className="text-xs sm:text-sm text-zinc-300 font-medium">
                Llevas{' '}
                <strong className="font-mono tabular-nums text-[#FDBE3B]">
                  ${cashbackProgress.currentCycleSpent.toFixed(2)}
                </strong>{' '}
                de{' '}
                <strong className="font-mono tabular-nums text-white">
                  ${cashbackProgress.milestone.toFixed(2)}
                </strong>{' '}
                en viajes pagados para desbloquear tu próximo bono de cashback en tu Saldo Promocional.
              </p>
            </section>
            )}

            {/* ============================================================== */}
            {/* BLOQUE 4: INVITA Y GANA $1.00 USD (REFERIDOS)                  */}
            {/* ============================================================== */}
            {(!isFocusedTab || activeTabParam === 'referidos') && (
            <section id="sec-referidos" className="scroll-mt-20 rounded-3xl bg-white border border-black/10 p-6 sm:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-black uppercase">
                    <Users className="w-3.5 h-3.5" /> Programa de Referidos GoBee
                  </span>
                  <h2 className="font-display text-2xl font-black text-[#09090B]">
                    Invita y Gana ${rules.referral_reward_amount.toFixed(2)} USD por cada amigo
                  </h2>
                  <p className="text-sm text-[#52525B]">
                    Cuando tu amigo se registre con tu código y realice su primera recarga desde{' '}
                    <strong className="font-mono">${rules.referral_min_recharge.toFixed(2)} USD</strong>, acreditamos{' '}
                    <strong className="font-mono">+${rules.referral_reward_amount.toFixed(2)} USD</strong> en tu Saldo Promocional.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyReferral}
                    className="min-h-[48px] px-4 rounded-2xl bg-[#F4F4F5] hover:bg-zinc-200 border border-black/10 font-mono font-black text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span>{wallet?.referral_code || 'GB-USER'}</span>
                    {copiedCode ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#52525B]" />
                    )}
                  </button>

                  <a
                    href={whatsappInviteHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm inline-flex items-center gap-2 transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Invitar por WhatsApp</span>
                  </a>
                </div>
              </div>

              {referrals.length === 0 ? (
                <div className="rounded-2xl bg-[#FAFAFA] border border-dashed border-zinc-300 p-5 text-center text-xs sm:text-sm text-[#52525B]">
                  Aún no tienes amigos referidos registrados. Comparte tu código hoy mismo.
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-2xl overflow-hidden">
                  {referrals.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white"
                    >
                      <div>
                        <div className="text-sm font-extrabold text-[#09090B]">
                          Referido #{r.referred_id.slice(0, 8).toUpperCase()}
                        </div>
                        <div className="text-xs text-[#52525B]">{formatEcuadorDate(r.created_at)}</div>
                      </div>
                      {r.status === 'rewarded' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          ¡Completado! +${Number(r.reward_amount).toFixed(2)} acreditado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-bold">
                          Registrado · Pendiente recarga mínima de ${rules.referral_min_recharge.toFixed(2)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
            )}

            {/* ============================================================== */}
            {/* BLOQUE 5: HISTORIAL UNIFICADO (2 PESTAÑAS)                     */}
            {/* ============================================================== */}
            {(!isFocusedTab || activeTabParam === 'historial') && (
            <section id="sec-historial" className="scroll-mt-20 rounded-3xl bg-white border border-black/10 p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200 pb-4">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-[#D97706]" />
                  <h2 className="font-display text-2xl font-black text-[#09090B]">Historial Unificado</h2>
                </div>

                <div className="inline-flex rounded-full bg-[#F4F4F5] p-1 border border-black/10">
                  <button
                    type="button"
                    onClick={() => setHistoryTab('viajes')}
                    className={`min-h-[44px] px-5 rounded-full text-xs sm:text-sm font-black transition-colors cursor-pointer ${
                      historyTab === 'viajes' ? 'bg-[#111827] text-white' : 'text-[#52525B]'
                    }`}
                  >
                    Mis Viajes y Envíos
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryTab('extracto')}
                    className={`min-h-[44px] px-5 rounded-full text-xs sm:text-sm font-black transition-colors cursor-pointer ${
                      historyTab === 'extracto' ? 'bg-[#111827] text-white' : 'text-[#52525B]'
                    }`}
                  >
                    Extracto de Billetera
                  </button>
                </div>
              </div>

              {historyTab === 'viajes' ? (
                trips.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#52525B]">
                    Todavía no registras viajes o envíos completados.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {trips.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-2xl border border-zinc-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#FDBE3B] transition-colors"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-black">
                              {t.vertical}
                            </span>
                            <span className="text-xs font-mono text-[#52525B]">
                              {formatEcuadorDate(t.created_at)}
                            </span>
                            <span className="text-xs font-bold text-emerald-700">{t.status}</span>
                          </div>
                          <div className="text-sm font-extrabold text-[#09090B]">
                            {t.origin_address} → {t.dest_address}
                          </div>
                          <div className="text-xs text-[#52525B]">
                            Conductor: <strong>{t.driver_name || 'Asignado'}</strong> · Placa:{' '}
                            <span className="font-mono font-bold">{t.driver_plate || 'N/A'}</span> · SRI:{' '}
                            <span className="font-mono">{t.sri_status}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <div className="font-mono tabular-nums text-lg font-black text-[#09090B] mr-2">
                            ${Number(t.final_fare ?? t.quoted_fare).toFixed(2)} USD
                          </div>
                          {t.epod_url && (
                            <a
                              href={t.epod_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200 text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <FileText className="w-3.5 h-3.5" /> Acta e-POD
                            </a>
                          )}
                          {t.ride_pdf_url && (
                            <a
                              href={t.ride_pdf_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#FDBE3B] text-[#111827] text-xs font-black inline-flex items-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" /> RIDE PDF
                            </a>
                          )}
                          {t.sri_xml_url && (
                            <a
                              href={t.sri_xml_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#111827] text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <FileCode2 className="w-3.5 h-3.5" /> XML SRI
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  {/* Filtros Extracto */}
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'ALL', label: 'Todos' },
                        { id: 'RECHARGE', label: 'Recargas' },
                        { id: 'TRIP_PAYMENT', label: 'Pagos' },
                        { id: 'P2P', label: 'P2P' },
                        { id: 'REFERRAL', label: 'Referidos' },
                        { id: 'CASHBACK', label: 'Cashback' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setLedgerFilter(f.id)}
                        className={`min-h-[44px] px-4 rounded-full text-xs font-black border transition-colors cursor-pointer ${
                          ledgerFilter === f.id
                            ? 'bg-[#FDBE3B] text-[#111827] border-[#D97706]'
                            : 'bg-white text-[#52525B] border-zinc-200 hover:border-black/30'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {filteredLedger.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[#52525B]">
                      No hay movimientos para el filtro seleccionado.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-zinc-200 rounded-2xl">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-[#F4F4F5] text-[#52525B] uppercase text-[11px] font-black">
                          <tr>
                            <th className="p-3.5">Fecha (EC)</th>
                            <th className="p-3.5">Concepto</th>
                            <th className="p-3.5">Bolsillo</th>
                            <th className="p-3.5 text-right">Monto</th>
                            <th className="p-3.5 text-right">Saldo Resultante</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100">
                          {filteredLedger.map((row) => (
                            <tr key={row.id} className="hover:bg-zinc-50">
                              <td className="p-3.5 font-mono text-xs text-[#52525B] whitespace-nowrap">
                                {formatEcuadorDate(row.created_at)}
                              </td>
                              <td className="p-3.5 font-bold text-[#09090B]">{row.description}</td>
                              <td className="p-3.5">
                                <span className="px-2.5 py-0.5 rounded-full bg-zinc-100 text-[11px] font-bold">
                                  {row.pocket === 'PASSENGER_PROMO' ? 'Promocional' : 'Recargado'}
                                </span>
                              </td>
                              <td
                                className={`p-3.5 text-right font-mono tabular-nums font-black ${
                                  Number(row.amount) >= 0 ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {Number(row.amount) >= 0 ? '+' : ''}
                                ${Number(row.amount).toFixed(2)}
                              </td>
                              <td className="p-3.5 text-right font-mono tabular-nums font-bold text-[#09090B]">
                                ${Number(row.balance_after).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>
            )}

            {/* ============================================================== */}
            {/* PRIVACIDAD Y DERECHOS LOPDP ECUADOR                            */}
            {/* ============================================================== */}
            {!isFocusedTab && (
            <section className="rounded-3xl bg-white border border-black/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#09090B] uppercase">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Derechos LOPDP Ecuador</span>
                </div>
                <p className="text-xs sm:text-sm text-[#52525B]">
                  Descarga una copia portable de tus datos personales o solicita la anonimización de tu cuenta preservando únicamente los comprobantes tributarios exigidos por el SRI.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                <a
                  href="/api/gobee/lopdp"
                  className="min-h-[44px] px-4 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200 text-[#09090B] text-xs font-black inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar mis datos</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLopdpModalOpen(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Eliminar cuenta</span>
                </button>
              </div>
            </section>
            )}
          </>
        )}
      </main>

      {/* ==================================================================== */}
      {/* MODAL DE RECARGA RÁPIDA EN 2 PASOS                                   */}
      {/* ==================================================================== */}
      {rechargeModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-black/10">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-black">
                Recargar Billetera GoBee · Paso {rechargeStep} de 2
              </h3>
              <button
                type="button"
                onClick={() => {
                  setRechargeModalOpen(false);
                  if (activeTabParam === 'recargar') {
                    router.push('/modulos/fletes');
                  }
                }}
                className="p-2 rounded-full hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rechargeStep === 1 ? (
              <div className="space-y-4">
                {!wallet?.first_recharge_completed && (
                  <div className="rounded-2xl bg-[#FEF3C7] border border-[#F59E0B]/40 p-3.5 text-xs font-black text-[#92400E]">
                    ⚡ ¡Primera Recarga activa! Recibe +{rules.first_recharge_bonus_pct}% extra automático en tu Saldo Promocional.
                  </div>
                )}

                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {OFFICIAL_AMOUNTS.map((amt) => {
                    const selected = rechargeAmount === amt;
                    const bonus = !wallet?.first_recharge_completed
                      ? ((amt * rules.first_recharge_bonus_pct) / 100).toFixed(2)
                      : null;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setRechargeAmount(amt)}
                        className={`min-h-[64px] rounded-2xl border p-2 text-center transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#111827] text-white border-[#111827]'
                            : 'bg-[#F4F4F5] text-[#09090B] border-black/10 hover:border-black/40'
                        }`}
                      >
                        <div className="font-mono font-black text-base">${amt}</div>
                        {bonus && (
                          <div className="text-[10px] font-mono font-bold text-[#FDBE3B]">+${bonus}</div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Monto personalizado >= $1.00 USD */}
                <div className="rounded-2xl bg-[#F4F4F5] border border-black/10 p-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-black text-[#09090B]">Otro monto personalizado</div>
                    <div className="text-[11px] text-[#52525B]">Ingresa cualquier valor desde $1.00 USD</div>
                  </div>
                  <div className="flex items-center bg-white border border-zinc-300 rounded-xl px-3 min-h-[44px] w-32">
                    <span className="font-mono font-black text-zinc-500 mr-1">$</span>
                    <input
                      type="number"
                      min={1}
                      step="0.50"
                      value={rechargeAmount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) setRechargeAmount(val);
                      }}
                      onBlur={() => {
                        if (!Number.isFinite(rechargeAmount) || rechargeAmount < 1) {
                          setRechargeAmount(1);
                        }
                      }}
                      className="w-full font-mono font-black text-sm text-[#09090B] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-black uppercase text-[#52525B]">Método de Pago</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      { id: 'card', label: 'Tarjeta Kushki / PayPhone', icon: CreditCard },
                      { id: 'deuna', label: 'QR Deuna!', icon: QrCode },
                      { id: 'bank', label: 'Comprobante Bancario', icon: Building2 },
                    ].map((m) => {
                      const Icon = m.icon;
                      const active = rechargeMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setRechargeMethod(m.id as 'card' | 'deuna' | 'bank')}
                          className={`min-h-[54px] p-3 rounded-2xl border text-left flex items-center gap-2 text-xs font-extrabold cursor-pointer ${
                            active
                              ? 'bg-[#FDBE3B] text-[#111827] border-[#D97706]'
                              : 'bg-white text-[#09090B] border-zinc-200'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!Number.isFinite(rechargeAmount) || rechargeAmount < 1}
                  onClick={() => setRechargeStep(2)}
                  className="w-full min-h-[50px] rounded-full bg-[#111827] hover:bg-zinc-800 disabled:opacity-50 text-white font-black text-sm cursor-pointer"
                >
                  Continuar con ${Number(rechargeAmount || 0).toFixed(2)} USD
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {rechargeMethod === 'bank' || rechargeMethod === 'deuna' ? (
                  (() => {
                    const activeAcc =
                      adminBankAccounts.find((c) => c.id === selectedBankAccountId) ||
                      (rechargeMethod === 'deuna'
                        ? adminBankAccounts.find((c) => Boolean(c.qrUrl)) || adminBankAccounts[0]
                        : adminBankAccounts[0]);
                    return (
                      <>
                        {adminBankAccounts.length > 1 && (
                          <div className="flex flex-wrap gap-1.5">
                            {adminBankAccounts.map((acc) => (
                              <button
                                key={acc.id}
                                type="button"
                                onClick={() => {
                                  setSelectedBankAccountId(acc.id);
                                  setBankName(acc.banco);
                                }}
                                className={`min-h-[38px] px-3 rounded-xl text-xs font-black border cursor-pointer ${
                                  activeAcc?.id === acc.id
                                    ? 'bg-[#FDBE3B] text-[#111827] border-[#D97706]'
                                    : 'bg-[#F4F4F5] text-[#09090B] border-zinc-200'
                                }`}
                              >
                                {acc.banco} {acc.qrUrl ? '· QR' : ''}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="rounded-2xl bg-[#F4F4F5] border border-black/10 p-4 space-y-3">
                          {activeAcc?.qrUrl && (
                            <div className="flex flex-col items-center gap-1.5">
                              <div className="bg-white p-2.5 rounded-2xl border border-zinc-200 shadow-xs">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={activeAcc.qrUrl}
                                  alt={`QR Oficial ${activeAcc.banco}`}
                                  className="w-40 h-40 object-contain"
                                />
                              </div>
                              <span className="text-[11px] font-black text-emerald-700">
                                Escanea el Código QR Oficial ({activeAcc.banco})
                              </span>
                            </div>
                          )}

                          <div className="text-xs space-y-1 text-[#09090B]">
                            <div className="flex items-center justify-between gap-2">
                              <strong>
                                {activeAcc?.banco || 'Banco Pichincha'} · Cta. {activeAcc?.tipoCuenta || 'Ahorros'}
                              </strong>
                              {activeAcc?.numeroCuenta && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(activeAcc.numeroCuenta);
                                    setCopiedBankNum(true);
                                    setTimeout(() => setCopiedBankNum(false), 1800);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-zinc-300 font-mono font-black text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedBankNum ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                  <span>{copiedBankNum ? 'Copiado' : activeAcc.numeroCuenta}</span>
                                </button>
                              )}
                            </div>
                            <div>
                              Titular: <strong>{activeAcc?.beneficiario || 'SARA CONSTRUCTORA CIA. LTDA.'}</strong> · RUC:{' '}
                              <span className="font-mono">{activeAcc?.cedulaRuc || '1102978630'}</span>
                            </div>
                            <div>
                              Monto exacto:{' '}
                              <strong className="font-mono text-sm">
                                ${Number(rechargeAmount || 0).toFixed(2)} USD
                              </strong>
                            </div>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={bankRef}
                          onChange={(e) => setBankRef(e.target.value)}
                          placeholder="Número de comprobante / referencia de pago"
                          className="w-full min-h-[46px] px-4 rounded-xl border border-zinc-300 font-mono text-sm"
                        />
                        <label className="flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-dashed border-zinc-400 text-xs font-bold text-[#52525B] cursor-pointer">
                          <Upload className="w-4 h-4" />
                          <span>{bankReceiptName || 'Adjuntar captura/PDF del comprobante (opcional)'}</span>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            className="hidden"
                            onChange={(e) => setBankReceiptName(e.target.files?.[0]?.name || '')}
                          />
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setRechargeStep(1)}
                            className="flex-1 min-h-[48px] rounded-full bg-[#F4F4F5] font-bold text-sm cursor-pointer"
                          >
                            Atrás
                          </button>
                          <button
                            type="button"
                            disabled={submittingRecharge || bankRef.trim().length < 4}
                            onClick={handleSubmitBankReceipt}
                            className="flex-1 min-h-[48px] rounded-full bg-[#FDBE3B] text-[#111827] font-black text-sm disabled:opacity-50 cursor-pointer"
                          >
                            {submittingRecharge ? 'Validando...' : 'Validar y Acreditar'}
                          </button>
                        </div>
                      </>
                    );
                  })()
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-2xl bg-[#111827] text-white p-5 space-y-2 text-center">
                      <div className="text-xs font-bold text-[#FDBE3B] uppercase">
                        Pasarela Segura PCI-DSS SAQ-A (Kushki / PayPhone)
                      </div>
                      <div className="font-mono text-3xl font-black">
                        ${Number(rechargeAmount || 0).toFixed(2)} USD
                      </div>
                      <p className="text-xs text-zinc-300">
                        Al confirmar tu pago, el webhook verificado con HMAC-SHA256 acreditará tu recarga y bonos de forma atómica e instantánea.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setRechargeStep(1)}
                        className="flex-1 min-h-[48px] rounded-full bg-[#F4F4F5] font-bold text-sm cursor-pointer"
                      >
                        Atrás
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRechargeModalOpen(false);
                          setBanner({
                            type: 'success',
                            text: `Orden de recarga por $${Number(rechargeAmount || 0).toFixed(2)} USD iniciada vía Kushki / PayPhone.`,
                          });
                        }}
                        className="flex-1 min-h-[48px] rounded-full bg-[#FDBE3B] text-[#111827] font-black text-sm cursor-pointer"
                      >
                        Confirmar Pago
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL ENVIAR SALDO P2P                                               */}
      {/* ==================================================================== */}
      {p2pModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-black/10">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-black">Enviar Saldo a otro Pasajero (P2P)</h3>
              <button
                type="button"
                onClick={() => {
                  setP2pModalOpen(false);
                  if (activeTabParam === 'transferir') {
                    router.push('/modulos/fletes');
                  }
                }}
                className="p-2 rounded-full hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {p2pReceipt ? (
              <div className="space-y-4 text-center">
                <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
                <div className="font-display text-2xl font-black">¡Transferencia Exitosa!</div>
                <div className="rounded-2xl bg-[#F4F4F5] p-4 text-sm space-y-1">
                  <div>
                    Monto recibido por tu amigo: <strong className="font-mono">${p2pReceipt.amount.toFixed(2)} USD</strong>
                  </div>
                  <div>
                    Comisión servicio GoBee:{' '}
                    <strong className="font-mono">
                      {p2pReceipt.fee > 0 ? `$${p2pReceipt.fee.toFixed(2)} USD` : '$0.00 USD (Gratis)'}
                    </strong>
                  </div>
                  <div>
                    Total debitado: <strong className="font-mono">${p2pReceipt.totalDebited.toFixed(2)} USD</strong>
                  </div>
                  <div>
                    Receptor: <strong>{p2pReceipt.to}</strong>
                  </div>
                  <div className="text-xs font-mono text-[#52525B]">Ref: {p2pReceipt.ref}</div>
                </div>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Comprobante GoBee P2P: Te envié $${p2pReceipt.amount.toFixed(2)} USD a tu Billetera GoBee. Ref: ${p2pReceipt.ref}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] rounded-full bg-emerald-600 text-white font-black text-sm inline-flex items-center justify-center gap-2"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir Comprobante por WhatsApp</span>
                </a>
              </div>
            ) : !wallet?.has_transfer_pin || newPinMode ? (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#FEF3C7] p-4 text-xs font-bold text-[#92400E] flex items-start gap-2">
                  <KeyRound className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Configura tu PIN transaccional de 4 dígitos para proteger tus envíos P2P.</span>
                </div>
                <input
                  type="password"
                  maxLength={4}
                  inputMode="numeric"
                  value={newPinValue}
                  onChange={(e) => setNewPinValue(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Nuevo PIN de 4 dígitos"
                  className="w-full min-h-[48px] px-4 rounded-xl border border-zinc-300 font-mono text-center text-lg tracking-widest"
                />
                <button
                  type="button"
                  disabled={p2pBusy || newPinValue.length !== 4}
                  onClick={handleSetPin}
                  className="w-full min-h-[48px] rounded-full bg-[#111827] text-white font-black text-sm disabled:opacity-50 cursor-pointer"
                >
                  Guardar PIN de Seguridad
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-[#52525B]">
                  Solo se debita de tu <strong>Saldo Recargado</strong> (${wallet.passenger_recharge_balance.toFixed(2)} USD). Límite diario: ${rules.p2p_daily_limit.toFixed(2)} USD.
                </p>

                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={p2pPhone}
                    onChange={(e) => {
                      setP2pPhone(e.target.value);
                      setP2pRecipient(null);
                    }}
                    placeholder="+593991234567"
                    className="flex-1 min-h-[48px] px-4 rounded-xl border border-zinc-300 font-mono text-sm"
                  />
                  <button
                    type="button"
                    disabled={p2pBusy}
                    onClick={handleLookupP2PRecipient}
                    className="min-h-[48px] px-4 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200 font-black text-xs cursor-pointer"
                  >
                    Verificar
                  </button>
                </div>

                {p2pRecipient && (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-bold text-emerald-900">
                    Receptor verificado (LOPDP): <strong>{p2pRecipient.masked_name}</strong> ·{' '}
                    <span className="font-mono">{p2pRecipient.phone_e164}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    min="0.50"
                    step="0.50"
                    value={p2pAmount}
                    onChange={(e) => setP2pAmount(e.target.value)}
                    placeholder="Monto USD"
                    className="min-h-[48px] px-4 rounded-xl border border-zinc-300 font-mono text-sm"
                  />
                  <input
                    type="password"
                    maxLength={4}
                    inputMode="numeric"
                    value={p2pPin}
                    onChange={(e) => setP2pPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="PIN (4 dígitos)"
                    className="min-h-[48px] px-4 rounded-xl border border-zinc-300 font-mono text-center tracking-widest text-sm"
                  />
                </div>

                {(() => {
                  const amt = Math.max(0, Number(p2pAmount || 0));
                  const freeBelow = Number(rules.p2p_free_below_usd || 0);
                  const baseFee = Number(rules.p2p_fee_usd ?? 0.25);
                  const fee = amt > 0 && freeBelow > 0 && amt < freeBelow ? 0 : amt > 0 ? baseFee : 0;
                  const total = Number((amt + fee).toFixed(2));
                  const insufficient = amt > 0 && total > (wallet?.passenger_recharge_balance ?? 0);

                  return (
                    <>
                      <div className="rounded-2xl bg-[#FAFAFA] border border-zinc-200 p-3.5 text-xs space-y-1.5">
                        <div className="flex justify-between text-[#52525B]">
                          <span>Recibe tu amigo:</span>
                          <span className="font-mono font-bold text-[#09090B]">${amt.toFixed(2)} USD</span>
                        </div>
                        <div className="flex justify-between text-[#52525B]">
                          <span>Comisión servicio GoBee:</span>
                          <span className="font-mono font-bold text-[#09090B]">
                            {fee > 0 ? `$${fee.toFixed(2)} USD` : '$0.00 USD (Gratis)'}
                          </span>
                        </div>
                        <div className="pt-1.5 border-t border-zinc-200 flex justify-between font-black text-sm text-[#09090B]">
                          <span>Total a debitar:</span>
                          <span className="font-mono">${total.toFixed(2)} USD</span>
                        </div>
                        {insufficient && (
                          <p className="text-[11px] font-bold text-red-600 pt-1">
                            Saldo Recargado insuficiente (disponible: ${(wallet?.passenger_recharge_balance ?? 0).toFixed(2)} USD).
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={
                          p2pBusy ||
                          !p2pRecipient ||
                          p2pPin.length !== 4 ||
                          amt < 0.5 ||
                          insufficient
                        }
                        onClick={handleSendP2P}
                        className="w-full min-h-[50px] rounded-full bg-[#FDBE3B] hover:bg-[#D97706] text-[#111827] font-black text-sm disabled:opacity-50 cursor-pointer"
                      >
                        {p2pBusy
                          ? 'Procesando envío atómico...'
                          : `Confirmar envío · Debitar $${total.toFixed(2)} USD`}
                      </button>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL CONFIRMACIÓN ANONIMIZACIÓN LOPDP                               */}
      {/* ==================================================================== */}
      {lopdpModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2.5 text-red-700 font-black text-lg">
              <ShieldAlert className="w-6 h-6" />
              <span>Eliminar / Anonimizar Datos (LOPDP)</span>
            </div>
            <p className="text-xs sm:text-sm text-[#52525B] leading-relaxed">
              Esta acción anonimizará tu nombre, teléfono, PIN y dispositivos registrados en GoBee. Por mandato legal del SRI Ecuador, los comprobantes electrónicos y asientos tributarios se conservan bloqueados sin PII editable.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setLopdpModalOpen(false)}
                className="flex-1 min-h-[46px] rounded-full bg-[#F4F4F5] font-bold text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={lopdpBusy}
                onClick={handleAnonymizeLopdp}
                className="flex-1 min-h-[46px] rounded-full bg-red-600 hover:bg-red-700 text-white font-black text-sm disabled:opacity-50 cursor-pointer"
              >
                {lopdpBusy ? 'Procesando...' : 'Confirmar Anonimización'}
              </button>
            </div>
          </div>
        </div>
      )}

      <GobeePublicFooter />
    </div>
  );
}
