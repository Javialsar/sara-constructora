'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Gift,
  History,
  MapPin,
  Menu,
  ShieldAlert,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { GobeeBrandBadge } from './GobeeBrandBadge';
import { WelcomeVoiceGreeting } from './WelcomeVoiceGreeting';
import { createClient } from '@/lib/supabase/client';

export interface GobeePassengerTopBarProps {
  userName?: string | null;
  isAuthenticated: boolean;
  externalBalanceUSD?: number | null;
  activeRoute: 'map' | 'wallet';
  onOpenQuickWallet?: () => void;
  onRequestExit?: () => void;
  authEntryHref?: string;
}

export function GobeePassengerTopBar({
  userName,
  isAuthenticated,
  externalBalanceUSD,
  activeRoute,
  onOpenQuickWallet,
  onRequestExit,
  authEntryHref = '/modulos/fletes/auth?rol=cliente',
}: GobeePassengerTopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [rechargeBalance, setRechargeBalance] = useState<number>(0);
  const [promoBalance, setPromoBalance] = useState<number>(0);
  const [resolvedName, setResolvedName] = useState<string>(userName || '');
  const [resolvedAuth, setResolvedAuth] = useState<boolean>(isAuthenticated);

  useEffect(() => {
    if (userName) setResolvedName(userName);
    if (isAuthenticated) setResolvedAuth(true);
  }, [userName, isAuthenticated]);

  // Hidratar nombre y apellido real del pasajero directamente desde Supabase Auth si el prop aún no llegó
  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const hydrateFromUser = (u: { email?: string; user_metadata?: Record<string, unknown> } | null) => {
      if (!active || !u) return;
      const meta = u.user_metadata || {};
      const fullName =
        String(meta.full_name || '').trim() ||
        [meta.nombre, meta.apellido].filter(Boolean).join(' ').trim() ||
        (u.email ? u.email.split('@')[0] : '');
      if (fullName) setResolvedName(fullName);
      setResolvedAuth(true);
    };

    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) {
        hydrateFromUser(data.session.user);
      } else {
        supabase.auth.getUser().then(({ data: uData }) => hydrateFromUser(uData?.user ?? null)).catch(() => {});
      }
    }).catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const loadBalances = useCallback(async () => {
    if (!resolvedAuth) return;
    try {
      const res = await fetch('/api/gobee/wallet', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.wallet) {
        setRechargeBalance(Number(data.wallet.passenger_recharge_balance || 0));
        setPromoBalance(Number(data.wallet.passenger_promo_balance || 0));
      }
    } catch {
      // Silencioso offline
    }
  }, [resolvedAuth]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  const computedTotal = rechargeBalance + promoBalance;
  const displayBalance =
    typeof externalBalanceUSD === 'number' && externalBalanceUSD > computedTotal
      ? externalBalanceUSD
      : computedTotal;

  return (
    <>
      {/* BARRA SUPERIOR FIJA (SIEMPRE VISIBLE EN MAPA Y BILLETERA · POR ENCIMA DE SOS) */}
      <header className="h-14 sticky top-0 inset-x-0 bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-800/90 px-2.5 sm:px-4 flex items-center justify-between gap-2 z-[70] shrink-0">
        {/* Izquierda: Menú Hamburguesa Independiente + Logo GoBee Cliente */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              void loadBalances();
              setMenuOpen((prev) => !prev);
            }}
            aria-label={menuOpen ? 'Cerrar menú pasajero' : 'Abrir menú pasajero'}
            aria-expanded={menuOpen}
            className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            {menuOpen ? <X className="w-5 h-5 text-[#FDBE3B]" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link href="/modulos/fletes" className="min-w-0 flex items-center">
            <GobeeBrandBadge role="Cliente" theme="dark" />
          </Link>
        </div>

        {/* Derecha: Pastilla de Saldo SIEMPRE VISIBLE + Salir */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {resolvedAuth ? (
            onOpenQuickWallet && activeRoute === 'map' ? (
              <button
                type="button"
                onClick={() => {
                  void loadBalances();
                  onOpenQuickWallet();
                }}
                aria-label="Ver saldo y recargar billetera"
                className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-mono tabular-nums font-black text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>${displayBalance.toFixed(2)}</span>
              </button>
            ) : (
              <Link
                href="/gobee/pasajero/billetera?tab=recargar"
                aria-label="Ver saldo y recargar billetera"
                className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-mono tabular-nums font-black text-xs inline-flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>${displayBalance.toFixed(2)}</span>
              </Link>
            )
          ) : (
            <Link
              href={authEntryHref}
              className="min-h-[40px] px-3 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs font-black inline-flex items-center gap-1"
            >
              <span>Ingresar</span>
            </Link>
          )}

          {onRequestExit ? (
            <button
              type="button"
              onClick={onRequestExit}
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl border border-slate-700 hover:border-slate-500 bg-slate-950/70 text-slate-200 hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Salir
            </button>
          ) : (
            <Link
              href="/gobee"
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl border border-slate-700 hover:border-slate-500 bg-slate-950/70 text-slate-200 hover:text-white text-xs font-bold inline-flex items-center transition-colors"
            >
              Salir
            </Link>
          )}
        </div>
      </header>

      {/* DRAWER IZQUIERDO DEBAJO DE LA BARRA FIJA (top-14, z-[60] por encima del botón SOS) */}
      {menuOpen && (
        <div
          className="fixed top-14 inset-x-0 bottom-0 z-[60] bg-black/65 backdrop-blur-xs flex justify-start"
          onClick={() => setMenuOpen(false)}
        >
          <aside
            className="w-[84vw] max-w-[320px] h-full bg-[#0B1120] border-r border-slate-800 text-white p-4 flex flex-col justify-between overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-4">
              {/* Perfil + Doble Bolsillo en vivo */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-full bg-[#FDBE3B] text-[#111827] font-black text-sm flex items-center justify-center uppercase shrink-0">
                    {(resolvedName || 'P').charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#FDBE3B]">
                      Pasajero GoBee
                    </div>
                    <div className="text-sm font-black text-white truncate">
                      {resolvedName || 'Pasajero GoBee'}
                    </div>
                  </div>
                </div>

                {resolvedAuth && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-[#FDBE3B] text-[#111827] p-2.5">
                      <div className="text-[9px] font-black uppercase">Recargado</div>
                      <div className="font-mono tabular-nums text-base font-black">
                        ${rechargeBalance.toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-950 border border-[#FDBE3B]/40 text-white p-2.5">
                      <div className="text-[9px] font-black uppercase text-[#FDBE3B] flex items-center gap-1">
                        <Gift className="w-2.5 h-2.5" /> Promos
                      </div>
                      <div className="font-mono tabular-nums text-base font-black text-emerald-400">
                        ${promoBalance.toFixed(2)}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 6 Accesos Principales */}
              <nav className="space-y-1.5">
                {activeRoute === 'map' ? (
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-800 text-white font-black text-xs flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MapPin className="w-4 h-4 text-[#FDBE3B]" /> Mapa de Viajes (Activo)
                    </span>
                  </button>
                ) : (
                  <Link
                    href="/modulos/fletes"
                    onClick={() => setMenuOpen(false)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-xs flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <MapPin className="w-4 h-4" /> Volver al Mapa
                    </span>
                    <ArrowUpRight className="w-4 h-4" />
                  </Link>
                )}

                <Link
                  href="/gobee/pasajero/billetera?tab=recargar"
                  onClick={() => setMenuOpen(false)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white font-bold text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Wallet className="w-4 h-4 text-[#FDBE3B]" /> Recargar Billetera
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#FDBE3B]/20 text-[#FDBE3B] text-[10px] font-black">
                    +20% 1ra
                  </span>
                </Link>

                <Link
                  href="/gobee/pasajero/billetera?tab=promociones"
                  onClick={() => setMenuOpen(false)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white font-bold text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Gift className="w-4 h-4 text-emerald-400" /> Promociones y Cashback
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-slate-400" />
                </Link>

                <Link
                  href="/gobee/pasajero/billetera?tab=historial"
                  onClick={() => setMenuOpen(false)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white font-bold text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <History className="w-4 h-4 text-sky-400" /> Historial de Viajes y Extracto
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-slate-400" />
                </Link>

                <Link
                  href="/gobee/pasajero/billetera?tab=referidos"
                  onClick={() => setMenuOpen(false)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white font-bold text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-amber-400" /> Invita y Gana $1.00 USD
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-slate-400" />
                </Link>

                <a
                  href="tel:911"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-rose-200 font-black text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-rose-400" /> Seguridad SOS 24/7 (ECU-911)
                  </span>
                </a>
              </nav>
            </div>

            {/* Footer: Saludo y avisos de voz */}
            <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-400">Avisos de voz</span>
              <WelcomeVoiceGreeting
                role="PASSENGER"
                userName={userName}
                className="bg-slate-900 text-white border-slate-700"
              />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
