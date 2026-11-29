'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertOctagon,
  ArrowRight,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileCheck2,
  Gift,
  HardHat,
  Home,
  KeyRound,
  MapPin,
  Package,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Truck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import type { GobeeInitialSessionUser } from '@/lib/gobee/getGobeeServerSession';
import { GobeePublicNavbar, GobeePublicFooter } from './GobeePublicNavbar';
import { GobeeClientWalletDrawer } from './GobeeClientWalletDrawer';
import { GobeeHexLogo } from './GobeeHexLogo';

export default function GobeePasajeroView({
  initialUser,
}: {
  initialUser: GobeeInitialSessionUser | null;
}) {
  const [walletOpen, setWalletOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number>(0);

  return (
    <div className="min-h-screen bg-white text-[#09090B] font-sans antialiased selection:bg-[#FDBE3B] selection:text-[#111827]">
      {/* Navbar limpio estilo DiDi (Blanco + 2 opciones centrales) */}
      <GobeePublicNavbar initialUser={initialUser} activeSection="pasajero" theme="light" />

      {/* ===================================================================== */}
      {/* 1. HERO ESTILO DIDI PASAJERO (IMAGEN 2) · DORADO MIEL + ARCO CURVO    */}
      {/* ===================================================================== */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#FDBE3B] via-[#F9A825] to-[#F59E0B] text-[#09090B]">
        {/* Trama sutil de panal */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 400"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.1]"
        >
          <defs>
            <pattern id="paxHoneycomb" width="52" height="90" patternUnits="userSpaceOnUse">
              <path
                d="M26 0L52 15V45L26 60L0 45V15L26 0ZM26 60V90"
                fill="none"
                stroke="#09090B"
                strokeWidth="1.5"
              />
            </pattern>
          </defs>
          <rect width="600" height="400" fill="url(#paxHoneycomb)" />
        </svg>

        <div className="max-w-7xl mx-auto pl-4 sm:pl-6 lg:pl-8 pr-4 lg:pr-0 py-12 lg:py-0 lg:min-h-[520px] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Columna Izquierda: Miga de pan + Titular + Botón Píldora */}
          <div className="lg:col-span-6 lg:py-16 space-y-6 relative z-10">
            <nav aria-label="Breadcrumb" className="inline-flex items-center gap-2 text-sm font-extrabold text-[#111827]/85">
              <Link href="/gobee?landing=1" className="inline-flex items-center gap-1.5 hover:underline">
                <Home className="w-4 h-4" />
                <span>GoBee</span>
              </Link>
              <ChevronRight className="w-4 h-4" />
              <span>Pasajero</span>
            </nav>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-black tracking-tight text-[#09090B] leading-[1.06]">
              Solicita viajes, envíos y renta a través de GoBee
            </h1>

            <p className="text-base sm:text-lg font-medium text-[#111827]/90 leading-relaxed max-w-xl">
              Es momento de redescubrir tu ciudad, enviar encomiendas urgentes o mover tu carga con tarifa justa antes de arrancar y tu <strong>primer viaje gratis ($2.50 USD)</strong> al registrarte.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/modulos/fletes?tab=viajes"
                className="min-h-[54px] px-8 rounded-full bg-[#09090B] hover:bg-zinc-800 text-white font-black text-sm sm:text-base inline-flex items-center gap-2.5 shadow-xl transition-transform active:scale-[0.99]"
              >
                <span>Pedir un viaje ahora</span>
                <ArrowRight className="w-4 h-4 text-[#FDBE3B]" />
              </Link>

              <button
                type="button"
                onClick={() => setWalletOpen(true)}
                className="min-h-[54px] px-7 rounded-full bg-white hover:bg-zinc-50 text-[#09090B] font-extrabold text-sm sm:text-base inline-flex items-center gap-2 shadow-md transition-colors cursor-pointer"
              >
                <Gift className="w-4 h-4 text-[#D97706]" />
                <span>Ver mi Bono $2.50</span>
              </button>
            </div>
          </div>

          {/* Columna Derecha: Arco Curvo Orgánico (idéntico en composición a Imagen 2) */}
          <div className="lg:col-span-6 h-full flex items-end lg:items-stretch justify-end relative z-10">
            <div className="w-full lg:min-h-[520px] rounded-[40px] lg:rounded-r-none lg:rounded-tl-[240px] lg:rounded-bl-[240px] bg-gradient-to-br from-[#0F172A] via-[#111827] to-[#090D16] border-4 lg:border-r-0 border-white/35 shadow-2xl overflow-hidden relative p-7 sm:p-10 flex flex-col justify-between text-white">
              {/* Iluminación interior cálida simulando cabina de pasajero */}
              <div className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-[#FDBE3B]/25 blur-3xl" />
              <div className="pointer-events-none absolute bottom-0 left-8 w-64 h-64 rounded-full bg-emerald-500/15 blur-3xl" />

              <div className="relative z-10 flex justify-end">
                <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-bold text-[#FDBE3B]">
                  <Sparkles className="w-3.5 h-3.5" /> Experiencia Pasajero 5 Estrellas
                </span>
              </div>

              {/* Escena central: Teléfono del Pasajero + Viaje Confirmado */}
              <div className="relative z-10 my-6 ml-auto w-full max-w-md rounded-3xl bg-white text-[#09090B] p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <GobeeHexLogo size="sm" />
                    <div>
                      <div className="text-xs font-bold text-zinc-500">Tu conductor llega en</div>
                      <div className="font-mono tabular-nums text-lg font-black text-[#09090B]">
                        03 min · Sedán A/C
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 font-mono text-xs font-black text-emerald-700">
                    $0.00 (1er Viaje)
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-[#F4F4F5] p-3">
                    <div className="text-zinc-500 font-semibold">Placa verificada</div>
                    <div className="font-mono font-black text-sm text-[#09090B] mt-0.5">
                      LBB-4821 · 4.96 ★
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#FEF3C7] p-3">
                    <div className="text-[#92400E] font-semibold">Código PIN</div>
                    <div className="font-mono font-black text-sm text-[#111827] mt-0.5">
                      4 - 8 - 2 - 9
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs font-bold text-emerald-700 bg-emerald-50 rounded-xl px-3.5 py-2">
                  <span className="inline-flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5" /> Ruta compartida por WhatsApp
                  </span>
                  <span>Activa ✓</span>
                </div>
              </div>

              <div className="relative z-10 flex flex-wrap justify-end gap-2 text-xs font-bold">
                <span className="px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15">
                  🛡️ Botón SOS ECU-911
                </span>
                <span className="px-3.5 py-1.5 rounded-full bg-[#FDBE3B] text-[#111827] font-black">
                  💳 Pago 1 toque Billetera
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. MODALIDADES DE GOBEE PASAJERO                                      */}
      {/* ===================================================================== */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-black uppercase tracking-wider">
              Catálogo para Usuarios
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-[#09090B]">
              Una solución para cada salida, envío o mudanza
            </h2>
            <p className="text-[#52525B] text-base">
              Elige cómo quieres moverte hoy. Siempre conoces la tarifa exacta antes de confirmar.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                title: 'GoBee Go (Viajes Diarios)',
                desc: 'Autos cómodos y motos ágiles para llegar a tu trabajo, universidad o casa al mejor precio de tu ciudad.',
                badge: 'Desde $2.00 USD',
                href: '/modulos/fletes?tab=viajes',
                icon: Car,
              },
              {
                title: 'GoBee XL (Familiar y Grupos)',
                desc: 'SUVs y camionetas doble cabina con amplio maletero para viajes al aeropuerto o salidas en familia.',
                badge: '4 a 6 pasajeros',
                href: '/modulos/fletes?tab=viajes',
                icon: Star,
              },
              {
                title: 'GoBee Express (Mandaditos)',
                desc: 'Envía documentos, llaves olvidadas, comida, repuestos o compras en moto, auto o pickup con entrega por PIN.',
                badge: 'Puerta a puerta',
                href: '/modulos/fletes?tab=mandaditos',
                icon: Package,
              },
              {
                title: 'GoBee Cargo (Fletes y Mudanzas)',
                desc: 'Camionetas 1.2T, furgones 3.5T y camiones para muebles, electrodomésticos o mercadería de tu negocio.',
                badge: '1.2T a 10T',
                href: '/modulos/fletes?tab=fletes&vehiculo=PICKUP_1T',
                icon: Truck,
              },
              {
                title: 'GoBee Renta (Por Horas o Días)',
                desc: 'Alquila autos o camionetas 4x4 con o sin chofer. Reservas con solo el 20% y recibes ubicación exacta en el mapa.',
                badge: 'Reserva con 20%',
                href: '/modulos/fletes?tab=renta',
                icon: KeyRound,
              },
              {
                title: 'Carga de Obra & Materiales',
                desc: 'Volquetas 14m³ y plataformas MTOP conectadas con SARA Marketplace y respaldo de Factura Electrónica SRI.',
                badge: 'Obra Civil',
                href: '/modulos/fletes?tab=fletes&vehiculo=VOLQUETA_V3A',
                icon: HardHat,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.title}
                  href={item.href}
                  className="group rounded-3xl bg-[#F4F4F5] hover:bg-zinc-200/75 border border-black/5 p-6 flex flex-col justify-between gap-5 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="w-12 h-12 rounded-2xl bg-white border border-black/10 flex items-center justify-center">
                        <Icon className="w-6 h-6 text-[#09090B]" />
                      </div>
                      <span className="px-3 py-1 rounded-full bg-white text-xs font-mono font-extrabold text-[#92400E] border border-black/10">
                        {item.badge}
                      </span>
                    </div>
                    <h3 className="font-display text-xl font-black text-[#09090B]">{item.title}</h3>
                    <p className="text-sm text-[#52525B] leading-relaxed">{item.desc}</p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#09090B] group-hover:translate-x-1 transition-transform">
                    <span>Solicitar en el mapa</span>
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. BILLETERA DIGITAL PASAJERO + BONOS Y PROMOCIONES                   */}
      {/* ===================================================================== */}
      <section className="py-16 sm:py-20 bg-[#F4F4F5] border-y border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase">
              <Wallet className="w-3.5 h-3.5" /> Billetera Digital GoBee
            </span>
            <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-[#09090B]">
              Viaja sin buscar suelto y multiplica tu saldo con promociones
            </h2>
            <p className="text-[#52525B] text-base leading-relaxed">
              Activa la campanita de notificaciones para enterarte al instante de campañas especiales de temporada (como Navidad o días festivos).
            </p>

            <div className="space-y-3">
              {[
                '🎁 Al registrarte recibes automáticamente hasta $2.50 USD para tu 1er viaje.',
                '🎄 Promo activa: Recarga $10.00 USD y recibe +$3.00 USD gratis en tu bolsillo de bonos.',
                '⚡ Paga en 1 solo toque al llegar a destino: sin esperar capturas ni buscar monedas.',
              ].map((benefit) => (
                <div
                  key={benefit}
                  className="rounded-2xl bg-white border border-black/10 p-4 text-sm font-bold text-[#09090B]"
                >
                  {benefit}
                </div>
              ))}
            </div>

            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setWalletOpen(true)}
                className="min-h-[50px] px-6 rounded-full bg-black hover:bg-zinc-800 text-white text-sm font-black inline-flex items-center gap-2 cursor-pointer"
              >
                <Wallet className="w-4 h-4 text-[#FDBE3B]" />
                <span>Abrir mi Billetera GoBee</span>
              </button>
              <Link
                href="/modulos/fletes/auth?modo=registro"
                className="min-h-[50px] px-6 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black inline-flex items-center gap-2"
              >
                <span>Crear cuenta gratis</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Seguridad 360 resumida para pasajero */}
          <div className="lg:col-span-6 rounded-3xl bg-[#09090B] text-white p-7 sm:p-9 space-y-6">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#FDBE3B] uppercase">
                <ShieldCheck className="w-4 h-4" /> Seguridad del Pasajero 24/7
              </span>
              <h3 className="font-display text-2xl sm:text-3xl font-black">
                Tranquilidad para ti y para quienes te esperan en casa
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-1.5">
                <AlertOctagon className="w-5 h-5 text-red-400" />
                <div className="font-bold text-sm">Botón SOS ECU-911</div>
                <p className="text-xs text-zinc-400">
                  Mantén presionado 2 segundos para enviar ubicación y audio silencioso de respaldo.
                </p>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-1.5">
                <Share2 className="w-5 h-5 text-[#FDBE3B]" />
                <div className="font-bold text-sm">Rastreo sin instalar App</div>
                <p className="text-xs text-zinc-400">
                  Envía el enlace por WhatsApp y tu familia ve el vehículo en vivo desde el navegador.
                </p>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-1.5">
                <UserCheck className="w-5 h-5 text-emerald-400" />
                <div className="font-bold text-sm">Placa y Socio Verificado</div>
                <p className="text-xs text-zinc-400">
                  Confirmas rostro, calificación y placa exacta antes de abordar.
                </p>
              </div>
              <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-1.5">
                <FileCheck2 className="w-5 h-5 text-sky-400" />
                <div className="font-bold text-sm">PIN + Acta Digital</div>
                <p className="text-xs text-zinc-400">
                  Código de 4 dígitos y comprobante electrónico en envíos y mudanzas.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 4. PREGUNTAS FRECUENTES DE PASAJEROS                                  */}
      {/* ===================================================================== */}
      <section className="py-16 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <h2 className="font-display text-2xl sm:text-3xl font-black text-center text-[#09090B]">
            Preguntas frecuentes de GoBee Pasajero
          </h2>

          <div className="space-y-3">
            {[
              {
                q: '¿Cómo reclamo mi primer viaje gratis de $2.50 USD?',
                a: 'Solo regístrate como Cliente en GoBee. El sistema acredita automáticamente $2.50 USD en tu bolsillo de bonos para que al finalizar tu primer viaje elijas "Pagar con Billetera GoBee".',
              },
              {
                q: '¿Necesito descargar una aplicación pesada de la tienda?',
                a: 'No. GoBee funciona al instante desde tu navegador y puedes instalarla en tu pantalla de inicio en 1 toque ocupando 0 MB de memoria.',
              },
              {
                q: '¿Cómo funcionan las promociones de la campanita (ej. Recarga $10 y gana $3)?',
                a: 'Cuando recargas el monto mínimo indicado en la promoción, recibes tu saldo completo más el bono promocional acreditado al instante en tu Billetera GoBee.',
              },
            ].map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-2xl bg-[#F4F4F5] border border-black/10 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? -1 : idx)}
                    className="w-full min-h-[56px] px-5 py-4 flex items-center justify-between gap-4 text-left font-extrabold text-sm sm:text-base text-[#09090B] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {open && (
                    <div className="px-5 pb-4 text-sm text-[#52525B] leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <GobeePublicFooter />

      <GobeeClientWalletDrawer
        isOpen={walletOpen}
        initialRechargeUSD={10}
        onClose={() => setWalletOpen(false)}
      />
    </div>
  );
}
