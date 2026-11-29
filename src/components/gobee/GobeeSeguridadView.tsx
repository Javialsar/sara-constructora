'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  FileCheck2,
  Home,
  KeyRound,
  Share2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { GobeeInitialSessionUser } from '@/lib/gobee/getGobeeServerSession';
import { GobeePublicNavbar, GobeePublicFooter } from './GobeePublicNavbar';

export default function GobeeSeguridadView({
  initialUser,
}: {
  initialUser: GobeeInitialSessionUser | null;
}) {
  return (
    <div className="min-h-screen bg-black text-white font-sans antialiased selection:bg-[#FDBE3B] selection:text-[#111827] flex flex-col justify-between">
      <GobeePublicNavbar initialUser={initialUser} activeSection="seguridad" theme="dark" />

      <main className="flex-1">
        {/* =================================================================== */}
        {/* SECCIÓN PRINCIPAL: SEGURIDAD ACTIVA 360° ECUADOR (FIEL A IMAGEN 1)  */}
        {/* =================================================================== */}
        <section className="py-14 sm:py-20 bg-black text-white border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <nav
              aria-label="Breadcrumb"
              className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400"
            >
              <Link href="/gobee?landing=1" className="inline-flex items-center gap-1.5 hover:text-[#FDBE3B]">
                <Home className="w-3.5 h-3.5" />
                <span>GoBee</span>
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#FDBE3B]">Seguridad</span>
            </nav>

            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-3.5 max-w-2xl">
                <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-xs font-mono font-bold uppercase tracking-wider text-[#FBBF24]">
                  <ShieldCheck className="w-4 h-4" />
                  Seguridad Activa 360° · Ecuador
                </span>
                <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-white leading-[1.08]">
                  Seguridad de verdad, desde que pides hasta que entregas.
                </h1>
                <p className="text-zinc-300 text-base sm:text-lg leading-relaxed">
                  Cada viaje, mandadito, flete y renta opera con herramientas reales activas pensadas para nuestras calles y carreteras.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 font-mono text-xs">
                <span className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-white/15 text-emerald-300 font-bold">
                  ✓ ECU-911 Directo
                </span>
                <span className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-white/15 text-[#FBBF24] font-bold">
                  ✓ Rastreo sin instalar App
                </span>
                <span className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-white/15 text-white font-bold">
                  ✓ Acta Digital e-POD
                </span>
              </div>
            </div>

            {/* Bento de 5 Pilares Reales (Idéntico a Imagen 1) */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {/* Pilar 1: Botón SOS Flotante */}
              <div className="lg:col-span-2 rounded-2xl bg-[#111827] border border-white/15 p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div className="space-y-3">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#DC2626] text-white text-xs font-black uppercase">
                    <AlertOctagon className="w-3.5 h-3.5" /> Botón SOS Flotante
                  </span>
                  <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                    Alerta silenciosa + ECU-911 + Audio de respaldo
                  </h2>
                  <p className="text-sm text-zinc-300 leading-relaxed max-w-xl">
                    Mantén presionado 2 segundos durante cualquier viaje: notificamos a tus contactos de confianza y central SARA con coordenadas exactas y grabación de audio, incluso en modo silencioso.
                  </p>
                </div>
                <div className="shrink-0 w-24 h-24 rounded-full bg-[#DC2626]/20 border-2 border-[#DC2626] flex flex-col items-center justify-center text-white font-mono shadow-[0_0_30px_rgba(220,38,38,0.28)]">
                  <span className="text-base font-black">SOS</span>
                  <span className="text-[11px] text-red-200">2.0 seg</span>
                </div>
              </div>

              {/* Pilar 2: Rastreo en vivo sin descargar nada */}
              <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 sm:p-7 space-y-3">
                <Share2 className="w-7 h-7 text-[#FBBF24]" />
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                  Rastreo en vivo sin descargar nada
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Envía un enlace único por WhatsApp. Tu familia o tu cliente en obra sigue el vehículo, ETA y placa en tiempo real desde cualquier navegador.
                </p>
              </div>

              {/* Pilar 3: Conductor y placa verificados */}
              <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 sm:p-7 space-y-3">
                <UserCheck className="w-7 h-7 text-emerald-400" />
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                  Conductor y placa verificados
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Antes de abrir la puerta o subir tu mercadería, validas foto, calificación, categoría vehicular y número de placa exacto en pantalla.
                </p>
              </div>

              {/* Pilar 4: Código PIN de recepción y renta */}
              <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 sm:p-7 space-y-3">
                <KeyRound className="w-7 h-7 text-[#FBBF24]" />
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                  Código PIN de recepción y renta
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Ninguna encomienda ni vehículo rentado se libera sin el código numérico de 4 dígitos del titular. Cero entregas equivocadas.
                </p>
              </div>

              {/* Pilar 5: Acta Digital e-POD & Factura SRI */}
              <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 sm:p-7 space-y-3">
                <FileCheck2 className="w-7 h-7 text-emerald-400" />
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                  Acta Digital e-POD & Factura SRI
                </h2>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  Cada entrega pesada o corporativa cierra con coordenada GPS, hora exacta, evidencia digital y respaldo tributario Grupo SARA.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* =================================================================== */}
        {/* PROTOCOLO EN 3 ETAPAS: ANTES · DURANTE · AL FINALIZAR               */}
        {/* =================================================================== */}
        <section className="py-16 bg-zinc-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                Cómo te protegemos en cada etapa del recorrido
              </h2>
              <p className="text-sm text-zinc-400">
                Tanto pasajeros como socios conductores cuentan con identidad validada en todo momento.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  step: '01 · Antes de subir o cargar',
                  title: 'Identidad recíproca verificada',
                  desc: 'Tanto el cliente como el conductor se registran con nombre y teléfono verificado. Siempre ves placa exacta y calificación antes de iniciar.',
                },
                {
                  step: '02 · Durante el trayecto',
                  title: 'Monitoreo GPS + Botón SOS 24/7',
                  desc: 'El botón rojo SOS permanece accesible en pantalla y puedes compartir tu ubicación en vivo por WhatsApp con un solo toque.',
                },
                {
                  step: '03 · Al llegar a destino',
                  title: 'Cierre con PIN y pago seguro',
                  desc: 'Confirmas con tu código de 4 dígitos, pagas en 1 toque con tu Billetera GoBee y calificas el servicio.',
                },
              ].map((s) => (
                <div
                  key={s.step}
                  className="rounded-2xl bg-[#111827] border border-white/10 p-6 space-y-2.5"
                >
                  <span className="text-xs font-mono font-bold text-[#FDBE3B] uppercase">
                    {s.step}
                  </span>
                  <h3 className="font-display text-lg font-extrabold text-white">{s.title}</h3>
                  <p className="text-sm text-zinc-300 leading-relaxed">{s.desc}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/modulos/fletes"
                className="min-h-[50px] px-7 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black inline-flex items-center gap-2 transition-colors"
              >
                <span>Viajar seguro ahora</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/gobee/tienda-online"
                className="min-h-[50px] px-7 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <span>Instalar App en mi teléfono</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <GobeePublicFooter />
    </div>
  );
}
