'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Download,
  Gift,
  Home,
  QrCode,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Truck,
  UserCheck,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type { GobeeInitialSessionUser } from '@/lib/gobee/getGobeeServerSession';
import { GobeePublicNavbar, GobeePublicFooter } from './GobeePublicNavbar';
import { GobeeHexLogo } from './GobeeHexLogo';
import { GobeeClientWalletDrawer } from './GobeeClientWalletDrawer';

export default function GobeeTiendaOnlineView({
  initialUser,
}: {
  initialUser: GobeeInitialSessionUser | null;
}) {
  const router = useRouter();
  const [iosGuideModal, setIosGuideModal] = useState<'cliente' | 'conductor' | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [rechargeTargetPocket, setRechargeTargetPocket] = useState<'pasajero' | 'conductor'>(
    initialUser?.isDriver ? 'conductor' : 'pasajero'
  );

  const handleInstallAppClick = (role: 'cliente' | 'conductor') => {
    if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      setIosGuideModal(role);
      return;
    }
    if (role === 'conductor') {
      router.push('/modulos/fletes/conductores?install=1');
    } else {
      router.push('/modulos/fletes?install=1');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F4F5] text-[#09090B] font-sans antialiased selection:bg-[#FDBE3B] selection:text-[#111827] flex flex-col justify-between">
      <GobeePublicNavbar initialUser={initialUser} activeSection="tienda" theme="light" />

      <main className="flex-1">
        {/* =================================================================== */}
        {/* 1. CENTRO DE APPS GOBEE — 0 MB DE TIENDA (FIEL A IMAGEN 2)          */}
        {/* =================================================================== */}
        <section className="py-14 sm:py-20 bg-[#F4F4F5] border-b border-zinc-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <nav
              aria-label="Breadcrumb"
              className="inline-flex items-center gap-2 text-xs font-extrabold text-zinc-500"
            >
              <Link href="/gobee?landing=1" className="inline-flex items-center gap-1.5 hover:text-[#09090B]">
                <Home className="w-3.5 h-3.5" />
                <span>GoBee</span>
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#09090B]">Tienda Online</span>
            </nav>

            <div className="space-y-2.5 max-w-3xl">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase tracking-wider">
                <Zap className="w-3.5 h-3.5" /> Tienda de Aplicaciones & Servicios GoBee
              </span>
              <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-[#09090B]">
                Lleva GoBee en tu pantalla de inicio — 0 MB de tienda
              </h1>
              <p className="text-base text-[#52525B]">
                Instala la Super-App Web Progresiva en 1 toque en Android o iPhone, sin ocupar memoria de tu teléfono.
              </p>
            </div>

            {/* Las 2 Tarjetas Gemelas con QR (Idénticas a Imagen 2 con isotipo Panal) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              {/* Tarjeta 1: App GoBee Cliente */}
              <div className="rounded-3xl bg-white border border-black/10 p-7 flex items-center justify-between gap-5 shadow-xs">
                <div className="space-y-3.5">
                  <div className="inline-flex items-center gap-2.5">
                    <GobeeHexLogo size="sm" />
                    <span className="font-display text-xl font-black text-[#09090B]">
                      App GoBee Cliente
                    </span>
                  </div>
                  <p className="text-sm text-[#52525B] leading-relaxed">
                    Pide viajes, mandaditos, fletes y alquila vehículos con GPS directo desde tu pantalla principal.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleInstallAppClick('cliente')}
                    className="min-h-[48px] px-5 rounded-xl bg-black hover:bg-[#111827] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Download className="w-4 h-4 text-[#FDBE3B]" />
                    <span>Instalar / Abrir App Cliente</span>
                  </button>
                </div>

                <div className="hidden sm:flex w-28 h-28 rounded-2xl bg-[#F4F4F5] border border-black/10 flex-col items-center justify-center shrink-0 p-2.5 text-center">
                  <QrCode className="w-14 h-14 text-[#09090B]" />
                  <span className="text-[10px] font-mono font-bold text-[#52525B] mt-1">
                    /modulos/fletes
                  </span>
                </div>
              </div>

              {/* Tarjeta 2: App GoBee Conductor */}
              <div className="rounded-3xl bg-white border border-black/10 p-7 flex items-center justify-between gap-5 shadow-xs">
                <div className="space-y-3.5">
                  <div className="inline-flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-[#111827] text-[#FDBE3B] flex items-center justify-center font-black">
                      <Truck className="w-4 h-4" />
                    </span>
                    <span className="font-display text-xl font-black text-[#09090B]">
                      App GoBee Conductor
                    </span>
                  </div>
                  <p className="text-sm text-[#52525B] leading-relaxed">
                    Cabina con radar de solicitudes por voz, navegación giro a giro y confirmación instantánea de pagos.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleInstallAppClick('conductor')}
                    className="min-h-[48px] px-5 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Instalar / Abrir Cabina Socio</span>
                  </button>
                </div>

                <div className="hidden sm:flex w-28 h-28 rounded-2xl bg-[#F4F4F5] border border-black/10 flex-col items-center justify-center shrink-0 p-2.5 text-center">
                  <QrCode className="w-14 h-14 text-[#09090B]" />
                  <span className="text-[10px] font-mono font-bold text-[#52525B] mt-1">
                    Cabina Socio
                  </span>
                </div>
              </div>
            </div>

            {/* Ventajas rápidas de la App Web Progresiva */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              {[
                '✓ Cero espacio ocupado en tu celular (0 MB de descarga pesada)',
                '✓ Actualizaciones automáticas al instante en Android, iPhone y PC',
                '✓ Acceso en 1 toque con tu sesión y Billetera GoBee siempre listas',
              ].map((txt) => (
                <div
                  key={txt}
                  className="rounded-2xl bg-white border border-black/8 px-4 py-3.5 text-xs sm:text-sm font-bold text-[#09090B]"
                >
                  {txt}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* =================================================================== */}
        {/* 2. RECARGAS DIGITALES + CONEXIÓN CON TIENDA MAYORISTA SARA          */}
        {/* =================================================================== */}
        <section className="py-16 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Paquetes de Recarga Billetera en Línea (Zero-Trust: exige sesión + selector de bolsillo) */}
            <div className="rounded-3xl bg-[#09090B] text-white p-7 sm:p-8 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase">
                  <Gift className="w-3.5 h-3.5" /> Recargas Online · +20% 1ra Recarga
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-black">
                  Recarga tu Billetera GoBee en línea y gana viajes gratis
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Compra saldo digital desde <strong className="text-white">$5, $10, $20, $30 o $50 USD</strong> con QR Deuna!, PayPhone, Tarjeta o Transferencia. Recibe{' '}
                  <strong className="text-[#FDBE3B]">+$2.50 USD</strong> de bienvenida en tu 1er viaje y{' '}
                  <strong className="text-[#FDBE3B]">+20% extra automático</strong> en tu primera recarga.
                </p>

                {initialUser ? (
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                      <UserCheck className="w-4 h-4 shrink-0" />
                      <span>
                        Titular verificado:{' '}
                        <strong className="text-white">
                          {initialUser.name || initialUser.email || 'Usuario GoBee'}
                        </strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRechargeTargetPocket('pasajero')}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-black border transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                          rechargeTargetPocket === 'pasajero'
                            ? 'bg-[#FDBE3B] text-[#111827] border-[#FDBE3B]'
                            : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/30'
                        }`}
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>Billetera Pasajero</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRechargeTargetPocket('conductor')}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-black border transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                          rechargeTargetPocket === 'conductor'
                            ? 'bg-[#FDBE3B] text-[#111827] border-[#FDBE3B]'
                            : 'bg-zinc-900 text-zinc-300 border-white/10 hover:border-white/30'
                        }`}
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Saldo Conductor</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white/5 border border-[#FDBE3B]/30 p-3.5 text-xs text-zinc-300">
                    Para proteger tu dinero y acreditar el saldo a tu cuenta exacta, primero inicia sesión o regístrate como Pasajero o Conductor.
                  </div>
                )}
              </div>

              <div>
                {initialUser ? (
                  rechargeTargetPocket === 'conductor' ? (
                    <Link
                      href="/modulos/fletes/conductores?tab=billetera"
                      className="min-h-[48px] px-6 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black inline-flex items-center gap-2"
                    >
                      <span>Recargar Saldo Operativo Conductor</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  ) : (
                    <div className="flex flex-wrap gap-2.5">
                      <Link
                        href="/gobee/pasajero/billetera"
                        className="min-h-[48px] px-6 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black inline-flex items-center gap-2"
                      >
                        <span>Recargar Billetera Pasajero</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setWalletOpen(true)}
                        className="min-h-[48px] px-5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Recarga Rápida Aquí</span>
                      </button>
                    </div>
                  )
                ) : (
                  <div className="flex flex-wrap gap-2.5">
                    <Link
                      href={`/modulos/fletes/auth?rol=cliente&modo=registro&next=${encodeURIComponent(
                        '/gobee/pasajero/billetera'
                      )}`}
                      className="min-h-[48px] px-6 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black inline-flex items-center gap-2"
                    >
                      <span>Registrarme / Ingresar (Pasajero)</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    <Link
                      href={`/modulos/fletes/auth?rol=conductor&modo=login&next=${encodeURIComponent(
                        '/modulos/fletes/conductores'
                      )}`}
                      className="min-h-[48px] px-5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-extrabold inline-flex items-center gap-2"
                    >
                      <Truck className="w-4 h-4 text-[#FDBE3B]" />
                      <span>Soy Conductor · Ingresar</span>
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {/* Conexión directa con SARA Marketplace (Compra + Envío GoBee) */}
            <div className="rounded-3xl bg-[#F4F4F5] border border-black/10 p-7 sm:p-8 flex flex-col justify-between space-y-5">
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-black/10 text-xs font-extrabold text-[#92400E]">
                  <ShoppingCart className="w-3.5 h-3.5" /> Compra y Despacho Integrado
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-black text-[#09090B]">
                  ¿Buscas ferretería, materiales o suministros con entrega a domicilio?
                </h2>
                <p className="text-sm text-[#52525B] leading-relaxed">
                  Compra en línea en <strong>SARA Marketplace</strong> y recibe tu pedido directamente en tu obra o domicilio a través de la flota verificada de GoBee.
                </p>
              </div>
              <div>
                <Link
                  href="/modulos/compras"
                  className="min-h-[48px] px-6 rounded-full bg-black hover:bg-zinc-800 text-white text-sm font-black inline-flex items-center gap-2"
                >
                  <span>Ir a Tienda SARA Marketplace</span>
                  <ArrowRight className="w-4 h-4 text-[#FDBE3B]" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <GobeePublicFooter />

      <GobeeClientWalletDrawer
        isOpen={walletOpen}
        initialRechargeUSD={10}
        onClose={() => setWalletOpen(false)}
      />

      {iosGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white text-[#09090B] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black">
                Instalar GoBee {iosGuideModal === 'conductor' ? 'Conductor' : 'Cliente'} en iPhone
              </h3>
              <button
                type="button"
                onClick={() => setIosGuideModal(null)}
                className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-3 text-sm text-[#52525B]">
              <li className="p-3 rounded-xl bg-[#F4F4F5] font-medium">
                <strong className="text-[#09090B]">Paso 1:</strong> Abre la app pulsando abajo y toca <strong>Compartir</strong> en Safari.
              </li>
              <li className="p-3 rounded-xl bg-[#F4F4F5] font-medium">
                <strong className="text-[#09090B]">Paso 2:</strong> Elige{' '}
                <strong>«Agregar a pantalla de inicio»</strong>.
              </li>
            </ol>
            <Link
              href={
                iosGuideModal === 'conductor'
                  ? '/modulos/fletes/conductores'
                  : '/modulos/fletes'
              }
              className="w-full min-h-[48px] rounded-xl bg-black text-white font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <span>Continuar a la App</span>
              <ArrowRight className="w-4 h-4 text-[#FDBE3B]" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
