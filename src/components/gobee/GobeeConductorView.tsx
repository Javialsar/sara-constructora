'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  DollarSign,
  FileCheck,
  Home,
  KeyRound,
  Landmark,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import type { GobeeInitialSessionUser } from '@/lib/gobee/getGobeeServerSession';
import { GobeePublicNavbar, GobeePublicFooter } from './GobeePublicNavbar';

export default function GobeeConductorView({
  initialUser,
}: {
  initialUser: GobeeInitialSessionUser | null;
}) {
  const [simVehicle, setSimVehicle] = useState<'urbano' | 'pickup' | 'pesado'>('urbano');
  const [simHoursPerDay, setSimHoursPerDay] = useState<number>(7);
  const [simDaysPerWeek, setSimDaysPerWeek] = useState<number>(6);
  const [openReqIdx, setOpenReqIdx] = useState<number>(0);

  const driverProjection = useMemo(() => {
    const hourlyNetRates = {
      urbano: 8.5,
      pickup: 14.5,
      pesado: 28.0,
    };
    const rate = hourlyNetRates[simVehicle];
    const base = Math.round(rate * simHoursPerDay * simDaysPerWeek);
    const bonus = simVehicle === 'pesado' ? Math.round(base * 0.18) : Math.round(base * 0.08);
    return { base, bonus, total: base + bonus };
  }, [simVehicle, simHoursPerDay, simDaysPerWeek]);

  return (
    <div className="min-h-screen bg-white text-[#09090B] font-sans antialiased selection:bg-[#FDBE3B] selection:text-[#111827]">
      {/* Navbar limpio estilo DiDi (Blanco + 2 opciones centrales) */}
      <GobeePublicNavbar initialUser={initialUser} activeSection="conductor" theme="light" />

      {/* ===================================================================== */}
      {/* 1. HERO ESTILO DIDI CONDUCTOR (IMAGEN 3)                              */}
      {/* ===================================================================== */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#FDBE3B] via-[#F9A825] to-[#F59E0B] text-[#09090B]">
        <svg
          aria-hidden="true"
          viewBox="0 0 600 400"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.1]"
        >
          <defs>
            <pattern id="drvHoneycomb" width="52" height="90" patternUnits="userSpaceOnUse">
              <path
                d="M26 0L52 15V45L26 60L0 45V15L26 0ZM26 60V90"
                fill="none"
                stroke="#09090B"
                strokeWidth="1.5"
              />
            </pattern>
          </defs>
          <rect width="600" height="400" fill="url(#drvHoneycomb)" />
        </svg>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center relative z-10">
          {/* Columna Izquierda: Miga de pan + Titular + CTA Píldora */}
          <div className="lg:col-span-6 space-y-6">
            <nav aria-label="Breadcrumb" className="inline-flex items-center gap-2 text-sm font-extrabold text-[#111827]/85">
              <Link href="/gobee?landing=1" className="inline-flex items-center gap-1.5 hover:underline">
                <Home className="w-4 h-4" />
                <span>GoBee</span>
              </Link>
              <ChevronRight className="w-4 h-4" />
              <span>Conductor</span>
            </nav>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-black tracking-tight text-[#09090B] leading-[1.06]">
              Genera ingresos extra con GoBee Conductor
            </h1>

            <p className="text-base sm:text-lg font-medium text-[#111827]/90 leading-relaxed max-w-xl">
              Regístrate como Socio Conductor o Propietario, accede a una tasa de servicio competitiva en cuatro modalidades y <strong>retira tus ganancias digitales directo a tu banco</strong>.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/modulos/fletes/auth?rol=conductor&modo=registro"
                className="min-h-[54px] px-8 rounded-full bg-white hover:bg-zinc-50 text-[#09090B] font-black text-sm sm:text-base inline-flex items-center gap-2.5 shadow-xl transition-transform active:scale-[0.99]"
              >
                <span>Regístrate como Conductor</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                href="/modulos/fletes/conductores"
                className="min-h-[54px] px-7 rounded-full bg-[#09090B] hover:bg-zinc-800 text-white font-extrabold text-sm sm:text-base inline-flex items-center gap-2 shadow-lg transition-colors"
              >
                <span>Ya soy socio · Ir a Cabina</span>
              </Link>
            </div>
          </div>

          {/* Columna Derecha: Ilustración Conductor al Volante + Burbujas $ y + (Estilo Imagen 3) */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <div className="relative w-full max-w-md py-6 flex items-center justify-center">
              {/* Burbuja Flotante Superior: Ganancias Directas ($) */}
              <div className="absolute -top-1 right-4 sm:right-8 z-20 rounded-2xl bg-white px-4 py-3 shadow-2xl flex items-center gap-2.5 border border-black/5">
                <span className="w-10 h-10 rounded-full bg-[#F59E0B] text-[#111827] flex items-center justify-center font-black text-lg">
                  $
                </span>
                <div>
                  <div className="text-[11px] font-bold text-zinc-500">Saldo de Retiro</div>
                  <div className="font-mono text-sm font-black text-[#09090B]">
                    100% Retirable al Banco
                  </div>
                </div>
              </div>

              {/* Burbuja Flotante Derecha: Escudo Seguridad (+) */}
              <div className="absolute bottom-8 -right-1 sm:right-2 z-20 rounded-2xl bg-[#0EA5E9] text-white px-4 py-3 shadow-2xl flex items-center gap-2.5">
                <ShieldCheck className="w-7 h-7 text-white shrink-0" />
                <div>
                  <div className="text-[11px] font-bold text-sky-100">Viaje Protegido</div>
                  <div className="text-xs font-black">Clientes Verificados + SOS</div>
                </div>
              </div>

              {/* Ilustración Central Conductor + Volante */}
              <div className="w-72 h-72 sm:w-80 sm:h-80 rounded-full bg-[#111827] border-8 border-white/40 shadow-2xl flex flex-col items-center justify-center relative overflow-hidden">
                <svg viewBox="0 0 260 260" className="w-64 h-64" aria-hidden="true">
                  {/* Fondo resplandor */}
                  <circle cx="130" cy="130" r="98" fill="#1E293B" />
                  {/* Torso camiseta amarilla/dorada socio GoBee */}
                  <path
                    d="M62 238 C68 178, 96 162, 130 162 C164 162, 192 178, 198 238 Z"
                    fill="#FDBE3B"
                  />
                  {/* Cuello y rostro amigable */}
                  <rect x="118" y="136" width="24" height="30" rx="10" fill="#8D5524" />
                  <circle cx="130" cy="108" r="32" fill="#A66A38" />
                  {/* Cabello */}
                  <path
                    d="M98 104 C98 76, 162 76, 162 104 C154 92, 106 92, 98 104 Z"
                    fill="#09090B"
                  />
                  {/* Ojos y sonrisa */}
                  <circle cx="119" cy="108" r="3" fill="#09090B" />
                  <circle cx="141" cy="108" r="3" fill="#09090B" />
                  <path
                    d="M120 121 Q130 130 140 121"
                    fill="none"
                    stroke="#09090B"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  {/* Volante negro en primer plano */}
                  <circle
                    cx="130"
                    cy="202"
                    r="44"
                    fill="none"
                    stroke="#09090B"
                    strokeWidth="12"
                  />
                  <circle cx="130" cy="202" r="12" fill="#FDBE3B" stroke="#09090B" strokeWidth="5" />
                  <line x1="90" y1="202" x2="170" y2="202" stroke="#09090B" strokeWidth="8" />
                  <line x1="130" y1="202" x2="130" y2="244" stroke="#09090B" strokeWidth="8" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. EXPLICACIÓN DE LA BILLETERA DUAL DEL CONDUCTOR                     */}
      {/* ===================================================================== */}
      <section className="py-16 sm:py-20 bg-white border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-black uppercase tracking-wider">
              Finanzas Claras
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-[#09090B]">
              Tu Billetera Digital con Doble Saldo Transparente
            </h2>
            <p className="text-[#52525B] text-base">
              Separamos tu crédito operativo de tus ganancias reales para que siempre tengas el control de tu dinero.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-3xl bg-[#F4F4F5] border border-black/10 p-7 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#111827] text-[#FDBE3B] flex items-center justify-center">
                <Wallet className="w-6 h-6" />
              </div>
              <h3 className="font-display text-2xl font-black text-[#09090B]">
                1. Saldo de Recargas (Operativo)
              </h3>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Se usa únicamente cuando el pasajero te paga <strong>en efectivo en tu mano</strong>. Tú cobras el 100% del viaje en ese instante y el sistema resta solo el porcentaje de comisión desde este bolsillo.
              </p>
            </div>

            <div className="rounded-3xl bg-[#09090B] text-white p-7 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center">
                <Landmark className="w-6 h-6" />
              </div>
              <h3 className="font-display text-2xl font-black text-white">
                2. Saldo de Retiro (100% Retirable a tu Banco)
              </h3>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Cuando un cliente paga con su <strong>Billetera GoBee o con un bono promocional</strong>, el sistema te acredita el viaje, resta automáticamente la comisión y suma el neto a tu Saldo de Retiro. Puedes transferirlo a tu banco o pasarlo en 1 clic a tu Saldo de Recargas.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. SIMULADOR INTERACTIVO DE GANANCIAS SEMANALES + REQUISITOS ECUADOR  */}
      {/* ===================================================================== */}
      <section className="py-16 sm:py-20 bg-[#F4F4F5] border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Simulador */}
          <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-8 border border-black/10 shadow-xs space-y-6">
            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase">
                Calculadora Socio GoBee
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#09090B]">
                Calcula cuánto puedes generar por semana
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'urbano', title: 'Moto / Auto', sub: 'Viajes + Mandaditos' },
                  { id: 'pickup', title: 'Camioneta Pickup', sub: 'Mudanzas + Envíos' },
                  { id: 'pesado', title: 'Camión / Volqueta', sub: 'Obra + Backhaul' },
                ] as const
              ).map((opt) => {
                const active = simVehicle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSimVehicle(opt.id)}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-black text-white border-black shadow-md'
                        : 'bg-[#F4F4F5] text-[#09090B] border-black/10 hover:border-black/30'
                    }`}
                  >
                    <div className="text-sm font-extrabold">{opt.title}</div>
                    <div className={`text-xs ${active ? 'text-[#FDBE3B]' : 'text-[#52525B]'}`}>
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-bold text-[#09090B]">
                  <span>Horas activas al día</span>
                  <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-[#F4F4F5]">
                    {simHoursPerDay} h / día
                  </span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={10}
                  value={simHoursPerDay}
                  onChange={(e) => setSimHoursPerDay(Number(e.target.value))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs font-bold text-[#09090B]">
                  <span>Días por semana</span>
                  <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-[#F4F4F5]">
                    {simDaysPerWeek} días / sem
                  </span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={7}
                  value={simDaysPerWeek}
                  onChange={(e) => setSimDaysPerWeek(Number(e.target.value))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </div>

            <div className="rounded-2xl bg-[#111827] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                  Ingreso semanal estimado
                </div>
                <div className="text-3xl sm:text-4xl font-black font-mono tabular-nums text-[#FDBE3B] mt-1">
                  ${driverProjection.total.toLocaleString('en-US')} USD
                </div>
                <div className="text-xs text-emerald-300 font-mono mt-1">
                  Incluye +${driverProjection.bonus} USD combinando múltiples servicios
                </div>
              </div>

              <Link
                href="/modulos/fletes/auth?rol=conductor&modo=registro"
                className="min-h-[50px] px-6 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
              >
                <span>Empezar ahora</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Requisitos en Ecuador */}
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display text-2xl font-black text-[#09090B]">
              Requisitos para registrarte en Ecuador
            </h3>
            <p className="text-sm text-[#52525B]">
              Proceso 100% en línea. Elige qué servicios deseas activar con tu vehículo.
            </p>

            <div className="space-y-2.5">
              {[
                {
                  title: '1. Documentos Personales',
                  body: 'Cédula de identidad ecuatoriana vigente y licencia acorde a tu unidad: Tipo A (moto), Tipo B (auto/camioneta particular) o Tipo C/E (camiones, volquetas y transporte comercial).',
                },
                {
                  title: '2. Documentos del Vehículo',
                  body: 'Matrícula vehicular vigente al día, Revisión Técnica Vehicular (RTV) aprobada, pago vigente del SPPAT (Sistema Público para Pago de Accidentes de Tránsito) y placas visibles. En el registro eliges con un clic si harás Viajes, Mandaditos, Fletes, Renta o todas las verticales.',
                },
                {
                  title: '3. Cuenta Bancaria para Retiros',
                  body: 'Certificado bancario vigente de tu cuenta de ahorros o corriente en Ecuador (Banco Pichincha, Guayaquil, Pacífico, Produbanco, Deuna o cooperativa regulada por la SEPS) emitida a nombre del titular registrado para recibir tus retiros de ganancias digitales.',
                },
              ].map((item, idx) => {
                const open = openReqIdx === idx;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-white border border-black/10 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenReqIdx(open ? -1 : idx)}
                      className="w-full min-h-[54px] px-5 py-3.5 flex items-center justify-between gap-3 text-left font-extrabold text-sm text-[#09090B] cursor-pointer"
                    >
                      <span>{item.title}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {open ? (
                      <div className="px-5 pb-4 text-xs sm:text-sm text-[#52525B] leading-relaxed border-t border-zinc-100 pt-3">
                        {item.body}
                      </div>
                    ) : (
                      <div className="px-5 pb-3.5 text-xs text-[#71717A] line-clamp-2">
                        {item.body}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 4. MODALIDAD EXTRA: ANFITRIÓN DE RENTA VEHICULAR                      */}
      {/* ===================================================================== */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl bg-[#09090B] text-white p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase">
                <KeyRound className="w-3.5 h-3.5" /> Ingreso Pasivo Adicional
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-black">
                ¿Tienes un auto, camioneta 4x4 o maquinaria detenida? Ponla en GoBee Renta
              </h2>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                Cada reserva exige <strong>abono anticipado del 20%</strong>, depósito de garantía, entrega con <strong>Código PIN</strong> y bloqueo automático de tu vehículo en las fechas alquiladas.
              </p>
            </div>
            <div className="lg:col-span-4 flex lg:justify-end">
              <Link
                href="/modulos/fletes/auth?rol=conductor&modo=registro"
                className="min-h-[52px] px-7 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm inline-flex items-center gap-2"
              >
                <span>Publicar mi Vehículo</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <GobeePublicFooter />
    </div>
  );
}
