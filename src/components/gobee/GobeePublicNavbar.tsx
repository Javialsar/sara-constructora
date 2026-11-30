'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  LogOut,
  Menu,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { GobeeInitialSessionUser } from '@/lib/gobee/getGobeeServerSession';
import { GobeeHexLogo } from './GobeeHexLogo';
import { GobeeNotificationBell } from './GobeeNotificationBell';
import { GobeeClientWalletDrawer } from './GobeeClientWalletDrawer';

export interface GobeePublicNavbarProps {
  initialUser: GobeeInitialSessionUser | null;
  activeSection?: 'home' | 'pasajero' | 'conductor' | 'seguridad' | 'tienda';
  theme?: 'dark' | 'light';
}

export function GobeePublicNavbar({
  initialUser,
  activeSection = 'home',
  theme = 'dark',
}: GobeePublicNavbarProps) {
  const router = useRouter();
  const supabase = createClient();

  const [sessionUser, setSessionUser] = useState<GobeeInitialSessionUser | null>(initialUser);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [walletDrawerOpen, setWalletDrawerOpen] = useState(false);
  const [walletSuggestedAmt, setWalletSuggestedAmt] = useState(10);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
    router.refresh();
  };

  const isLight = theme === 'light';

  return (
    <>
      <header
        className={`sticky top-0 z-50 h-16 border-b transition-colors ${
          isLight
            ? 'bg-white/95 backdrop-blur-md text-[#09090B] border-zinc-200'
            : 'bg-black text-white border-white/10'
        }`}
      >
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* IZQUIERDA: Volver al Ecosistema + Marca GoBee Panal */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/"
              title="Volver al Ecosistema Grupo SARA"
              className={`inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors ${
                isLight
                  ? 'bg-zinc-100 hover:bg-zinc-200 text-[#09090B]'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <Link href="/gobee?landing=1" className="inline-flex items-center gap-2.5 group">
              <GobeeHexLogo size="sm" className="group-hover:scale-105 transition-transform" />
              <div className="leading-none">
                <span
                  className={`font-display text-xl font-black tracking-tight ${
                    isLight ? 'text-[#09090B]' : 'text-white'
                  }`}
                >
                  Go<span className="text-[#F59E0B]">Bee</span>
                </span>
                <span
                  className={`hidden sm:block text-[10px] font-semibold tracking-wide ${
                    isLight ? 'text-zinc-500' : 'text-zinc-400'
                  }`}
                >
                  by Grupo SARA
                </span>
              </div>
            </Link>
          </div>

          {/* CENTRO: 4 OPCIONES EQUILIBRADAS ESTILO DIDI (PASAJERO | CONDUCTOR | SEGURIDAD | TIENDA ONLINE) */}
          <nav
            className="hidden lg:flex items-center gap-1.5"
            aria-label="Navegación principal GoBee"
          >
            <Link
              href="/gobee/pasajero"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-extrabold transition-all ${
                activeSection === 'pasajero'
                  ? 'bg-[#FDBE3B] text-[#111827] shadow-xs'
                  : isLight
                  ? 'text-[#09090B] hover:bg-zinc-100'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Car className="w-4 h-4" />
              <span>GoBee Pasajero</span>
            </Link>

            <Link
              href="/gobee/conductor"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-extrabold transition-all ${
                activeSection === 'conductor'
                  ? 'bg-[#FDBE3B] text-[#111827] shadow-xs'
                  : isLight
                  ? 'text-[#09090B] hover:bg-zinc-100'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>GoBee Conductor</span>
            </Link>

            <Link
              href="/gobee/seguridad"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-extrabold transition-all ${
                activeSection === 'seguridad'
                  ? 'bg-[#FDBE3B] text-[#111827] shadow-xs'
                  : isLight
                  ? 'text-[#09090B] hover:bg-zinc-100'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Seguridad</span>
            </Link>

            <Link
              href="/gobee/tienda-online"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-extrabold transition-all ${
                activeSection === 'tienda'
                  ? 'bg-[#FDBE3B] text-[#111827] shadow-xs'
                  : isLight
                  ? 'text-[#09090B] hover:bg-zinc-100'
                  : 'text-zinc-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>Tienda Online</span>
            </Link>
          </nav>

          {/* DERECHA: Billetera + Campanita + Acción Contextual */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setWalletSuggestedAmt(10);
                setWalletDrawerOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-extrabold transition-colors cursor-pointer ${
                isLight
                  ? 'bg-zinc-100 hover:bg-zinc-200 border-black/10 text-[#09090B]'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-[#FDBE3B]/35 text-[#FDBE3B]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Billetera</span>
            </button>

            <GobeeNotificationBell
              role={activeSection === 'conductor' ? 'conductor' : 'cliente'}
              theme={isLight ? 'light' : 'dark'}
              onOpenWalletWithPromo={(amt) => {
                setWalletSuggestedAmt(amt);
                setWalletDrawerOpen(true);
              }}
            />

            {sessionUser ? (
              <>
                <div
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs ${
                    isLight
                      ? 'bg-zinc-100 border-black/10 text-[#09090B]'
                      : 'bg-zinc-900 border-white/15 text-zinc-100'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-[#FDBE3B] text-[#111827] font-black flex items-center justify-center uppercase">
                    {sessionUser.name.charAt(0)}
                  </span>
                  <span className="font-semibold max-w-[110px] truncate">
                    Hola, {sessionUser.name.split(' ')[0]}
                  </span>
                </div>

                {activeSection === 'conductor' ? (
                  <Link
                    href="/modulos/fletes/conductores"
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#09090B] hover:bg-zinc-800 text-white border border-white/15 text-sm font-black transition-colors"
                  >
                    <span>Ir a Cabina</span>
                    <ArrowRight className="w-4 h-4 text-[#FDBE3B]" />
                  </Link>
                ) : activeSection === 'pasajero' ? (
                  <>
                    <Link
                      href="/modulos/fletes?tab=viajes"
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black transition-colors shadow-xs"
                    >
                      <span>Iniciar Viaje</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    {sessionUser.isDriver && (
                      <Link
                        href="/modulos/fletes/conductores"
                        className={`min-h-[44px] inline-flex items-center px-3 py-2 rounded-full text-xs font-bold border transition-colors ${
                          isLight
                            ? 'border-black/15 text-zinc-700 hover:bg-zinc-100'
                            : 'border-white/15 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        Cabina
                      </Link>
                    )}
                  </>
                ) : (
                  <Link
                    href={sessionUser.isDriver ? '/modulos/fletes/conductores' : '/modulos/fletes'}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black transition-colors"
                  >
                    <span>{sessionUser.isDriver ? 'Ir a Cabina' : 'Ir al Mapa'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                )}

                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Cerrar sesión"
                  className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                    isLight
                      ? 'text-zinc-500 hover:text-black hover:bg-zinc-100'
                      : 'text-zinc-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : activeSection === 'conductor' ? (
              <Link
                href="/modulos/fletes/auth?rol=conductor&modo=registro&next=/modulos/fletes/conductores"
                className="min-h-[44px] inline-flex items-center px-4 py-2 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black transition-colors"
              >
                Regístrate como Conductor
              </Link>
            ) : (
              <>
                <Link
                  href="/modulos/fletes/auth?rol=cliente&next=/modulos/fletes"
                  className={`min-h-[44px] inline-flex items-center px-3.5 py-2 rounded-full text-sm font-semibold transition-colors ${
                    isLight ? 'text-[#09090B] hover:bg-zinc-100' : 'text-white hover:bg-white/10'
                  }`}
                >
                  Iniciar sesión
                </Link>
                <Link
                  href="/modulos/fletes/auth?rol=cliente&modo=registro&next=/modulos/fletes"
                  className="min-h-[44px] inline-flex items-center px-4 py-2 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black transition-colors"
                >
                  Regístrate
                </Link>
              </>
            )}
          </div>

          {/* MÓVIL / TABLET (< lg): Campanita + Menú Limpio */}
          <div className="flex lg:hidden items-center gap-2">
            <GobeeNotificationBell
              role={activeSection === 'conductor' ? 'conductor' : 'cliente'}
              theme={isLight ? 'light' : 'dark'}
              onOpenWalletWithPromo={(amt) => {
                setWalletSuggestedAmt(amt);
                setWalletDrawerOpen(true);
              }}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menú GoBee"
              className={`w-11 h-11 rounded-full flex items-center justify-center ${
                isLight ? 'text-[#09090B] hover:bg-zinc-100' : 'text-white hover:bg-white/10'
              }`}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Drawer Móvil / Tablet (< lg) */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-black text-white border-b border-white/15 px-4 pt-3 pb-6 space-y-2.5 shadow-2xl">
            <Link
              href="/gobee/pasajero"
              onClick={() => setMobileMenuOpen(false)}
              className={`min-h-[52px] rounded-2xl px-4 flex items-center justify-between font-extrabold text-sm border ${
                activeSection === 'pasajero'
                  ? 'bg-[#FDBE3B] text-[#111827] border-[#FDBE3B]'
                  : 'bg-zinc-900 text-white border-white/10'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Car className="w-4 h-4" />
                GoBee Pasajero
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href="/gobee/conductor"
              onClick={() => setMobileMenuOpen(false)}
              className={`min-h-[52px] rounded-2xl px-4 flex items-center justify-between font-extrabold text-sm border ${
                activeSection === 'conductor'
                  ? 'bg-[#FDBE3B] text-[#111827] border-[#FDBE3B]'
                  : 'bg-zinc-900 text-white border-white/10'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <UserCheck className="w-4 h-4" />
                GoBee Conductor
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href="/gobee/seguridad"
              onClick={() => setMobileMenuOpen(false)}
              className={`min-h-[52px] rounded-2xl px-4 flex items-center justify-between font-extrabold text-sm border ${
                activeSection === 'seguridad'
                  ? 'bg-[#FDBE3B] text-[#111827] border-[#FDBE3B]'
                  : 'bg-zinc-900 text-white border-white/10'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4" />
                Seguridad
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href="/gobee/tienda-online"
              onClick={() => setMobileMenuOpen(false)}
              className={`min-h-[52px] rounded-2xl px-4 flex items-center justify-between font-extrabold text-sm border ${
                activeSection === 'tienda'
                  ? 'bg-[#FDBE3B] text-[#111827] border-[#FDBE3B]'
                  : 'bg-zinc-900 text-white border-white/10'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Smartphone className="w-4 h-4" />
                Tienda Online
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setWalletSuggestedAmt(10);
                  setWalletDrawerOpen(true);
                }}
                className="min-h-[46px] rounded-xl bg-zinc-900 border border-[#FDBE3B]/40 text-xs font-extrabold text-[#FDBE3B] flex items-center justify-center gap-1.5"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Mi Billetera</span>
              </button>

              <Link
                href={
                  sessionUser
                    ? activeSection === 'pasajero'
                      ? '/modulos/fletes?tab=viajes'
                      : sessionUser.isDriver
                        ? '/modulos/fletes/conductores'
                        : '/modulos/fletes'
                    : activeSection === 'conductor'
                      ? '/modulos/fletes/auth?rol=conductor&modo=registro&next=/modulos/fletes/conductores'
                      : '/modulos/fletes/auth?rol=cliente&modo=registro&next=/modulos/fletes'
                }
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[46px] rounded-xl bg-[#FDBE3B] text-[#111827] text-xs font-black flex items-center justify-center gap-1.5"
              >
                <span>
                  {sessionUser
                    ? activeSection === 'pasajero'
                      ? 'Iniciar Viaje'
                      : sessionUser.isDriver
                        ? 'Ir a Cabina'
                        : 'Ir al Mapa'
                    : 'Ingresar / Registro'}
                </span>
              </Link>
            </div>

            {sessionUser && activeSection === 'pasajero' && sessionUser.isDriver && (
              <Link
                href="/modulos/fletes/conductores"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] rounded-xl bg-zinc-900 border border-white/10 text-xs font-semibold text-zinc-300 flex items-center justify-center gap-1.5"
              >
                <span>Ir a Cabina de Conductor →</span>
              </Link>
            )}
          </div>
        )}
      </header>

      <GobeeClientWalletDrawer
        isOpen={walletDrawerOpen}
        initialRechargeUSD={walletSuggestedAmt}
        onClose={() => setWalletDrawerOpen(false)}
      />
    </>
  );
}

export function GobeePublicFooter() {
  return (
    <footer className="bg-black text-zinc-400 py-12 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2.5 text-white font-display font-black text-lg">
            <GobeeHexLogo size="xs" />
            <span>
              Go<span className="text-[#FDBE3B]">Bee</span>
            </span>
            <span className="text-xs font-sans font-normal text-zinc-400">
              · Un servicio de GRUPO SARA
            </span>
          </div>
          <p className="text-xs text-zinc-500">
            Movilidad urbana, encomiendas, carga pesada MTOP y renta vehicular en las 24 provincias del Ecuador.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-zinc-300">
          <Link href="/gobee?landing=1" className="hover:text-[#FDBE3B] transition-colors">
            Inicio GoBee
          </Link>
          <Link href="/gobee/pasajero" className="hover:text-[#FDBE3B] transition-colors">
            GoBee Pasajero
          </Link>
          <Link href="/gobee/conductor" className="hover:text-[#FDBE3B] transition-colors">
            GoBee Conductor
          </Link>
          <Link href="/gobee/seguridad" className="hover:text-[#FDBE3B] transition-colors">
            Seguridad
          </Link>
          <Link href="/gobee/tienda-online" className="hover:text-[#FDBE3B] transition-colors">
            Tienda Online
          </Link>
          <Link href="/" className="hover:text-[#FDBE3B] transition-colors">
            Ecosistema Grupo SARA
          </Link>
          <Link href="/privacidad" className="hover:text-[#FDBE3B] transition-colors">
            Privacidad
          </Link>
        </div>
      </div>
    </footer>
  );
}
