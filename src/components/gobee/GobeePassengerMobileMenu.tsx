'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Gift,
  History,
  Menu,
  Send,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { WelcomeVoiceGreeting } from './WelcomeVoiceGreeting';

interface GobeePassengerMobileMenuProps {
  userName?: string | null;
  onOpenQuickWallet?: () => void;
}

export function GobeePassengerMobileMenu({
  userName,
  onOpenQuickWallet,
}: GobeePassengerMobileMenuProps) {
  const [open, setOpen] = useState(false);
  const [rechargeBalance, setRechargeBalance] = useState<number>(0);
  const [promoBalance, setPromoBalance] = useState<number>(0);

  const loadBalances = useCallback(async () => {
    try {
      const res = await fetch('/api/gobee/wallet', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && data.wallet) {
        setRechargeBalance(Number(data.wallet.passenger_recharge_balance || 0));
        setPromoBalance(Number(data.wallet.passenger_promo_balance || 0));
      }
    } catch {
      // Fallback silencioso offline
    }
  }, []);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  const totalBalance = rechargeBalance + promoBalance;

  return (
    <>
      {/* Pill táctil siempre visible en móvil y escritorio: Saldo + Billetera */}
      <button
        type="button"
        onClick={() => {
          void loadBalances();
          setOpen(true);
        }}
        className="min-h-[40px] px-2.5 sm:px-3 py-1 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs font-black inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
        aria-label="Abrir Billetera y Menú del Pasajero"
      >
        <Wallet className="w-3.5 h-3.5 shrink-0" />
        <span className="font-mono tabular-nums">${totalBalance.toFixed(2)}</span>
        <Menu className="w-3.5 h-3.5 shrink-0" />
      </button>

      {/* Drawer lateral del Pasajero (Billetera, Recargar, Saldo Promociones, Historial, Referidos) */}
      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-[86vw] max-w-sm h-full bg-[#0B1120] border-l border-slate-800 text-white p-5 flex flex-col justify-between overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              {/* Cabecera */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-wider text-[#FDBE3B]">
                    Menú Pasajero GoBee
                  </div>
                  <div className="text-base font-black text-white mt-0.5">
                    {userName || 'Pasajero GoBee'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Cerrar menú"
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5 text-slate-200" />
                </button>
              </div>

              {/* Doble Bolsillo en vivo: Saldo Recargado + Saldo de Promociones */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-[#FDBE3B] text-[#111827] p-3.5">
                  <div className="text-[10px] font-black uppercase">Saldo Recargado</div>
                  <div className="font-mono tabular-nums text-xl font-black mt-1">
                    ${rechargeBalance.toFixed(2)}
                  </div>
                  <div className="text-[10px] font-bold opacity-80 mt-0.5">Viajes y P2P</div>
                </div>

                <div className="rounded-2xl bg-slate-900 border border-[#FDBE3B]/50 text-white p-3.5">
                  <div className="text-[10px] font-black uppercase text-[#FDBE3B] flex items-center gap-1">
                    <Gift className="w-3 h-3" /> Promociones
                  </div>
                  <div className="font-mono tabular-nums text-xl font-black text-emerald-400 mt-1">
                    ${promoBalance.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Bonos y Cashback</div>
                </div>
              </div>

              {/* Accesos rápidos */}
              <nav className="space-y-2">
                <Link
                  href="/gobee/pasajero/billetera"
                  onClick={() => setOpen(false)}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2">
                    <Wallet className="w-4 h-4" /> Recargar Billetera (+20% 1ra recarga)
                  </span>
                  <ArrowUpRight className="w-4 h-4" />
                </Link>

                {onOpenQuickWallet && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpenQuickWallet();
                    }}
                    className="w-full min-h-[46px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-bold text-xs flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Send className="w-4 h-4 text-[#FDBE3B]" /> Recarga Rápida sin salir del mapa
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-slate-400" />
                  </button>
                )}

                <Link
                  href="/gobee/pasajero/billetera"
                  onClick={() => setOpen(false)}
                  className="w-full min-h-[46px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-100 font-bold text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2">
                    <History className="w-4 h-4 text-sky-400" /> Historial de Viajes y Extracto
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-slate-400" />
                </Link>

                <Link
                  href="/gobee/pasajero/billetera"
                  onClick={() => setOpen(false)}
                  className="w-full min-h-[46px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-100 font-bold text-xs flex items-center justify-between"
                >
                  <span className="inline-flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" /> Invita y Gana $1.00 USD
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-slate-400" />
                </Link>
              </nav>
            </div>

            {/* Control de Audio de Bienvenida */}
            <div className="pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-400">Saludo y avisos de voz</span>
              <WelcomeVoiceGreeting role="PASSENGER" className="bg-slate-900 text-white border-slate-700" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
