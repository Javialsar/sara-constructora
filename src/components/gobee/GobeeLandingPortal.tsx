'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpDown,
  Car,
  ChevronRight,
  Crosshair,
  Download,
  Gift,
  HardHat,
  KeyRound,
  Landmark,
  Loader2,
  MapPin,
  Navigation,
  Package,
  QrCode,
  Radio,
  Share2,
  ShieldCheck,
  Smartphone,
  Star,
  TrendingUp,
  Truck,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  SaraFreightRoutingService,
  type SugerenciaDireccion,
} from '@/lib/services/saraFreightRoutingService';
import type { CategoriaVehiculo } from '@/lib/services/saraFreightPricingService';
import type { GobeeInitialSessionUser } from '@/lib/gobee/getGobeeServerSession';
import { saveGobeePendingRide } from '@/lib/fletes/profilePreference';
import { getPublicEffectiveGobeePromotionsAction } from '@/app/actions/gobeePromotionsActions';
import {
  DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
  resolveEffectiveGobeePromotions,
  type EffectiveGobeePromotionsSnapshot,
} from '@/lib/gobee/gobeePromotionsCatalog';
import { GobeeHexLogo } from './GobeeHexLogo';
import { GobeePublicNavbar, GobeePublicFooter } from './GobeePublicNavbar';

export type { GobeeInitialSessionUser };

type HeroTabKey = 'viajes' | 'mandaditos' | 'fletes' | 'renta';

interface GobeeLandingPortalProps {
  initialUser: GobeeInitialSessionUser | null;
  forceLanding?: boolean;
}

const POPULAR_CITIES = ['Loja', 'Quito', 'Guayaquil', 'Cuenca', 'Cariamanga', 'Manta'];

const FLETES_VEHICLE_CHIPS: { id: CategoriaVehiculo; label: string; cap: string }[] = [
  { id: 'PICKUP_1T', label: 'Camioneta', cap: '1.2T' },
  { id: 'FURGON_3T', label: 'Furgón', cap: '3.5T' },
  { id: 'CAMION_5T', label: 'Camión', cap: '5T' },
  { id: 'VOLQUETA_V3A', label: 'Volqueta', cap: '14m³' },
];

function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function GobeeLandingPortal({
  initialUser,
  forceLanding = false,
}: GobeeLandingPortalProps) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<HeroTabKey>('viajes');
  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [originSelected, setOriginSelected] = useState<SugerenciaDireccion | null>(null);
  const [destSelected, setDestSelected] = useState<SugerenciaDireccion | null>(null);
  const [originSugs, setOriginSugs] = useState<SugerenciaDireccion[]>([]);
  const [destSugs, setDestSugs] = useState<SugerenciaDireccion[]>([]);
  const [showOriginSugs, setShowOriginSugs] = useState(false);
  const [showDestSugs, setShowDestSugs] = useState(false);
  const [searchingOrigin, setSearchingOrigin] = useState(false);
  const [searchingDest, setSearchingDest] = useState(false);
  const [gpsDetecting, setGpsDetecting] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<[number, number] | null>(null);
  const [selectedFleteVehicle, setSelectedFleteVehicle] = useState<CategoriaVehiculo>('PICKUP_1T');
  const [formHint, setFormHint] = useState<string | null>(null);

  const todayStr = useMemo(() => toDateInputValue(new Date()), []);
  const tomorrowStr = useMemo(() => toDateInputValue(new Date(Date.now() + 86400000)), []);
  const [rentaCiudad, setRentaCiudad] = useState('Loja');
  const [rentaModo, setRentaModo] = useState<'DIAS' | 'HORAS'>('DIAS');
  const [rentaDesde, setRentaDesde] = useState(todayStr);
  const [rentaHasta, setRentaHasta] = useState(tomorrowStr);
  const [rentaHoras, setRentaHoras] = useState<number>(4);
  const [rentaConChofer, setRentaConChofer] = useState(false);

  const [iosGuideModal, setIosGuideModal] = useState<'cliente' | 'conductor' | null>(null);
  const [effectivePromos, setEffectivePromos] = useState<EffectiveGobeePromotionsSnapshot>(() =>
    resolveEffectiveGobeePromotions(DEFAULT_GOBEE_BASE_PROMOS_CONFIG, [])
  );

  useEffect(() => {
    let active = true;
    getPublicEffectiveGobeePromotionsAction()
      .then((snapshot) => {
        if (active && snapshot) {
          setEffectivePromos(snapshot);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const originWrapRef = useRef<HTMLDivElement>(null);
  const destWrapRef = useRef<HTMLDivElement>(null);
  const originTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const destTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (forceLanding || typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: minimal-ui)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isStandalone) {
      router.replace(initialUser?.isDriver ? '/modulos/fletes/conductores' : '/modulos/fletes');
    }
  }, [forceLanding, router, initialUser]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = setTimeout(() => {
      router.prefetch('/modulos/fletes');
      router.prefetch('/gobee/pasajero');
      router.prefetch('/gobee/conductor');
      router.prefetch('/gobee/seguridad');
      router.prefetch('/gobee/tienda-online');
    }, 800);
    return () => clearTimeout(timer);
  }, [router]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (originWrapRef.current && !originWrapRef.current.contains(e.target as Node)) {
        setShowOriginSugs(false);
      }
      if (destWrapRef.current && !destWrapRef.current.contains(e.target as Node)) {
        setShowDestSugs(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleOriginChange = (val: string) => {
    setOriginText(val);
    setOriginSelected(null);
    setFormHint(null);
    if (originTimerRef.current) clearTimeout(originTimerRef.current);

    if (val.trim().length >= 2) {
      setSearchingOrigin(true);
      originTimerRef.current = setTimeout(async () => {
        try {
          const results = await SaraFreightRoutingService.buscarSugerenciasDireccion(
            val,
            gpsCoords || undefined
          );
          setOriginSugs(results.slice(0, 6));
          setShowOriginSugs(results.length > 0);
        } catch {
          setOriginSugs([]);
        } finally {
          setSearchingOrigin(false);
        }
      }, 180);
    } else {
      setOriginSugs([]);
      setShowOriginSugs(false);
      setSearchingOrigin(false);
    }
  };

  const handleDestChange = (val: string) => {
    setDestText(val);
    setDestSelected(null);
    setFormHint(null);
    if (destTimerRef.current) clearTimeout(destTimerRef.current);

    if (val.trim().length >= 2) {
      setSearchingDest(true);
      destTimerRef.current = setTimeout(async () => {
        try {
          const bias: [number, number] | undefined = originSelected
            ? [originSelected.lat, originSelected.lng]
            : gpsCoords || undefined;
          const results = await SaraFreightRoutingService.buscarSugerenciasDireccion(val, bias);
          setDestSugs(results.slice(0, 6));
          setShowDestSugs(results.length > 0);
        } catch {
          setDestSugs([]);
        } finally {
          setSearchingDest(false);
        }
      }, 180);
    } else {
      setDestSugs([]);
      setShowDestSugs(false);
      setSearchingDest(false);
    }
  };

  const handleUseMyGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setOriginText('Mi ubicación actual (GPS)');
      return;
    }
    setGpsDetecting(true);
    setFormHint(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setGpsCoords(coords);
        setOriginText('Mi ubicación actual (GPS verificado)');
        setOriginSelected({
          id: 'gps-current',
          titulo: 'Mi ubicación actual (GPS)',
          subtitulo: `${coords[0].toFixed(4)}, ${coords[1].toFixed(4)}`,
          lat: coords[0],
          lng: coords[1],
          ciudad: 'Ecuador',
          provincia: 'Ecuador',
          tipo: 'geo',
        });
        setGpsDetecting(false);
      },
      () => {
        setOriginText('Mi ubicación actual (GPS)');
        setGpsDetecting(false);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleSwapAddresses = () => {
    const prevOrigTxt = originText;
    const prevOrigSel = originSelected;
    setOriginText(destText);
    setOriginSelected(destSelected);
    setDestText(prevOrigTxt);
    setDestSelected(prevOrigSel);
  };

  const persistHeroQuoteSnapshot = () => {
    if (activeTab === 'renta') {
      const city = rentaCiudad.trim() || 'Loja';
      saveGobeePendingRide({
        serviceType: 'renta',
        originText: city,
        destinationText: `Renta en ${city} (${
          rentaModo === 'DIAS' ? `${rentaDesde} → ${rentaHasta}` : `${rentaHoras} horas`
        })`,
        originPoint: null,
        destinationPoint: null,
        vehicleType: 'PICKUP_1T',
        rentaInit: {
          ciudad: city,
          modo: rentaModo,
          desde: rentaDesde,
          hasta: rentaHasta,
          horas: rentaHoras,
          chofer: rentaConChofer,
          autoSearch: true,
        },
      });
      return;
    }

    const origPoint = originSelected
      ? {
          nombre: originSelected.titulo,
          lat: originSelected.lat,
          lng: originSelected.lng,
          ciudad: originSelected.ciudad || 'Ecuador',
          provincia: originSelected.provincia || 'Ecuador',
        }
      : gpsCoords
        ? {
            nombre: originText.trim() || 'Mi ubicación actual (GPS)',
            lat: gpsCoords[0],
            lng: gpsCoords[1],
            ciudad: 'Ecuador',
            provincia: 'Ecuador',
          }
        : null;

    const destPoint = destSelected
      ? {
          nombre: destSelected.titulo,
          lat: destSelected.lat,
          lng: destSelected.lng,
          ciudad: destSelected.ciudad || 'Ecuador',
          provincia: destSelected.provincia || 'Ecuador',
        }
      : null;

    saveGobeePendingRide({
      serviceType: activeTab,
      originText: originSelected?.titulo || originText.trim(),
      destinationText: destSelected?.titulo || destText.trim(),
      originPoint: origPoint,
      destinationPoint: destPoint,
      vehicleType: activeTab === 'fletes' ? selectedFleteVehicle : 'PICKUP_1T',
    });
  };

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormHint(null);

    if (activeTab !== 'renta' && !destText.trim()) {
      setFormHint('Ingresa tu punto de destino para calcular la tarifa exacta en el mapa.');
      return;
    }

    if (!initialUser) {
      persistHeroQuoteSnapshot();
      const nextTarget = `/modulos/fletes?resumeRide=1&tab=${activeTab}`;
      router.push(
        `/modulos/fletes/auth?rol=cliente&intent=iniciar_viaje&next=${encodeURIComponent(
          nextTarget
        )}`
      );
      return;
    }

    if (activeTab === 'renta') {
      const qs = new URLSearchParams({
        tab: 'renta',
        ciudad: rentaCiudad.trim() || 'Loja',
        modo: rentaModo,
        desde: rentaDesde,
        hasta: rentaHasta,
        horas: String(rentaHoras),
        chofer: rentaConChofer ? '1' : '0',
        autoQuote: '1',
      });
      router.push(`/modulos/fletes?${qs.toString()}`);
      return;
    }

    const qs = new URLSearchParams({
      tab: activeTab,
      destino: destSelected?.titulo || destText.trim(),
      autoQuote: '1',
    });

    if (originText.trim()) {
      qs.set('origen', originSelected?.titulo || originText.trim());
    } else {
      qs.set('useGps', '1');
    }

    if (originSelected) {
      qs.set('latO', String(originSelected.lat));
      qs.set('lngO', String(originSelected.lng));
      if (originSelected.ciudad) qs.set('ciudadO', originSelected.ciudad);
      if (originSelected.provincia) qs.set('provO', originSelected.provincia);
    } else if (gpsCoords) {
      qs.set('latO', String(gpsCoords[0]));
      qs.set('lngO', String(gpsCoords[1]));
    }

    if (destSelected) {
      qs.set('latD', String(destSelected.lat));
      qs.set('lngD', String(destSelected.lng));
      if (destSelected.ciudad) qs.set('ciudadD', destSelected.ciudad);
      if (destSelected.provincia) qs.set('provD', destSelected.provincia);
    }

    if (activeTab === 'fletes') {
      qs.set('vehiculo', selectedFleteVehicle);
    }

    router.push(`/modulos/fletes?${qs.toString()}`);
  };

  const handleOpenFullMap = () => {
    const hasDraft = activeTab === 'renta' || Boolean(destText.trim() || originText.trim());
    if (!initialUser) {
      if (hasDraft) {
        persistHeroQuoteSnapshot();
      }
      const nextTarget = hasDraft
        ? `/modulos/fletes?resumeRide=1&tab=${activeTab}`
        : `/modulos/fletes?tab=${activeTab}`;
      router.push(
        `/modulos/fletes/auth?rol=cliente&intent=iniciar_viaje&next=${encodeURIComponent(
          nextTarget
        )}`
      );
      return;
    }
    router.push(`/modulos/fletes?tab=${activeTab}`);
  };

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

  const heroShowcase = useMemo(() => {
    switch (activeTab) {
      case 'mandaditos':
        return {
          badge: 'GOBEE EXPRESS · PUERTA A PUERTA',
          vehicle: 'Moto / Auto / Pickup Express',
          plate: 'LBA-2094',
          eta: '04 min · 1.8 km',
          price: '$2.25',
          pin: '7314',
          caption: 'Entrega validada con código PIN de 4 dígitos y foto de conformidad.',
        };
      case 'fletes':
        return {
          badge: 'GOBEE CARGO & OBRA · MTOP',
          vehicle:
            FLETES_VEHICLE_CHIPS.find((c) => c.id === selectedFleteVehicle)?.label +
              ' · ' +
              FLETES_VEHICLE_CHIPS.find((c) => c.id === selectedFleteVehicle)?.cap ||
            'Camioneta · 1.2T',
          plate: 'PAA-8412',
          eta: '09 min · Ruta Óptima',
          price: '$15.00',
          pin: '9042',
          caption: 'Cubicación justa, rastreo satelital en carretera y Acta Digital e-POD.',
        };
      case 'renta':
        return {
          badge: `GOBEE RENTA · ${rentaCiudad.toUpperCase()}`,
          vehicle: rentaConChofer ? 'Camioneta 4x4 + Chofer' : 'SUV / Camioneta Sin Chofer',
          plate: 'GSA-5510',
          eta: rentaModo === 'DIAS' ? 'Reserva con 20%' : `${rentaHoras} horas hoy`,
          price: rentaModo === 'DIAS' ? '$65/día' : '$12/hora',
          pin: '5180',
          caption: 'Bloqueo automático de calendario, pin exacto de retiro y voucher garantizado.',
        };
      default:
        return {
          badge: 'GOBEE GO & XL · VIAJE SEGURO',
          vehicle: 'Sedán Confort A/C · Verificado',
          plate: 'LBB-4821',
          eta: '03 min · 0.9 km',
          price: '$2.00',
          pin: '4829',
          caption: 'Tarifa clara antes de subir, botón SOS ECU-911 y link en vivo por WhatsApp.',
        };
    }
  }, [activeTab, selectedFleteVehicle, rentaCiudad, rentaModo, rentaHoras, rentaConChofer]);

  return (
    <div className="min-h-screen bg-white text-[#09090B] font-sans antialiased selection:bg-[#FDBE3B] selection:text-[#111827]">
      {/* ===================================================================== */}
      {/* 1. NAVBAR SIMPLIFICADO (SOLO GOBEE PASAJERO | GOBEE CONDUCTOR)        */}
      {/* ===================================================================== */}
      <GobeePublicNavbar initialUser={initialUser} activeSection="home" theme="light" />

      {/* ===================================================================== */}
      {/* 2. HERO PRINCIPAL COTIZADOR MULTIMODAL (ESPACIADO LIMPIO SIN CORTE)   */}
      {/* ===================================================================== */}
      <section className="relative bg-white pt-12 pb-16 lg:py-20 border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Izquierda: Cotizador */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F4F4F5] border border-black/10 text-xs font-bold text-[#111827]">
                  <span className="w-2 h-2 rounded-full bg-[#059669]" />
                  <span>GoBee · Respaldado por Grupo SARA</span>
                </span>
                <Link
                  href={`/modulos/fletes/auth?rol=cliente&modo=registro&intent=pedir_viaje&next=${encodeURIComponent(
                    '/modulos/fletes?tab=' + activeTab
                  )}`}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs font-black transition-colors"
                >
                  <span>
                    🎁 Regístrate · 1er Viaje Gratis (
                    <span className="font-mono tabular-nums">
                      ${effectivePromos.welcomeFreeRideUSD.toFixed(2)}
                    </span>
                    )
                  </span>
                </Link>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-[#09090B] leading-[1.06]">
                Muévete, envía o fleta en minutos.{' '}
                <span className="underline decoration-[#FDBE3B] decoration-[6px] underline-offset-4">
                  Precio claro
                </span>{' '}
                antes de arrancar.
              </h1>

              <p className="text-[15px] sm:text-base text-[#52525B] leading-relaxed max-w-xl">
                Viajes urbanos, mandaditos al instante, fletes de carga y renta de vehículos en una sola plataforma ecuatoriana con rastreo satelital en vivo.
              </p>
            </div>

            {/* Selector 4 Modalidades */}
            <div
              role="tablist"
              aria-label="Modalidad GoBee"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-[#F4F4F5] border border-black/10"
            >
              {(
                [
                  { key: 'viajes', label: 'Viajes', icon: Car },
                  { key: 'mandaditos', label: 'Mandaditos', icon: Package },
                  { key: 'fletes', label: 'Fletes', icon: Truck },
                  { key: 'renta', label: 'Renta', icon: KeyRound },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.key);
                      setFormHint(null);
                    }}
                    className={`min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 px-2 transition-all cursor-pointer ${
                      active
                        ? 'bg-black text-white shadow-md'
                        : 'text-[#52525B] hover:text-[#09090B] hover:bg-white/70'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-[#FDBE3B]' : 'text-current'}`} />
                    <span className="text-xs font-extrabold tracking-tight">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Formulario */}
            <form onSubmit={handleHeroSubmit} className="space-y-3.5">
              {activeTab !== 'renta' ? (
                <>
                  <div className="relative space-y-2.5">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[21px] top-[26px] bottom-[26px] w-[2px] bg-zinc-900 z-10"
                    />

                    {/* Origen */}
                    <div ref={originWrapRef} className="relative">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-[3px] border-black z-20"
                      />
                      <input
                        type="text"
                        inputMode="search"
                        enterKeyHint="next"
                        value={originText}
                        onChange={(e) => handleOriginChange(e.target.value)}
                        onFocus={() => originSugs.length > 0 && setShowOriginSugs(true)}
                        placeholder={
                          activeTab === 'fletes'
                            ? 'Punto de carga, bodega o ubicación actual'
                            : 'Punto de partida (o usa tu GPS)'
                        }
                        className="w-full min-h-[54px] pl-11 pr-28 py-3 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200/70 focus:bg-white border border-transparent focus:border-black text-base font-medium text-[#09090B] placeholder:text-zinc-500 outline-none transition-all"
                      />
                      <button
                        type="button"
                        onClick={handleUseMyGps}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] px-3 rounded-lg bg-white hover:bg-[#FDBE3B] border border-black/10 text-xs font-bold text-[#111827] inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                      >
                        {gpsDetecting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" />
                        )}
                        <span>Mi GPS</span>
                      </button>

                      {showOriginSugs && originSugs.length > 0 && (
                        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden">
                          {originSugs.map((sug) => (
                            <button
                              key={sug.id}
                              type="button"
                              onClick={() => {
                                setOriginText(sug.titulo);
                                setOriginSelected(sug);
                                setShowOriginSugs(false);
                              }}
                              className="w-full px-4 py-3 text-left hover:bg-[#F4F4F5] flex items-start gap-3 border-b border-zinc-100 last:border-b-0 cursor-pointer"
                            >
                              <MapPin className="w-4 h-4 text-[#92400E] shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-[#09090B] truncate">
                                  {sug.titulo}
                                </div>
                                <div className="text-xs text-[#52525B] truncate">
                                  {sug.subtitulo || `${sug.ciudad}, ${sug.provincia}`}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchingOrigin && (
                        <span className="absolute right-24 top-1/2 -translate-y-1/2 text-zinc-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                        </span>
                      )}
                    </div>

                    {(originText || destText) && (
                      <button
                        type="button"
                        onClick={handleSwapAddresses}
                        title="Intercambiar origen y destino"
                        className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-white border border-zinc-300 shadow-sm flex items-center justify-center text-zinc-700 hover:bg-black hover:text-white transition-colors cursor-pointer"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Destino */}
                    <div ref={destWrapRef} className="relative">
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-3 h-3 rounded-[2px] bg-black z-20"
                      />
                      <input
                        type="text"
                        inputMode="search"
                        enterKeyHint="go"
                        value={destText}
                        onChange={(e) => handleDestChange(e.target.value)}
                        onFocus={() => destSugs.length > 0 && setShowDestSugs(true)}
                        placeholder={
                          activeTab === 'viajes'
                            ? '¿A dónde vas?'
                            : activeTab === 'mandaditos'
                            ? '¿A dónde enviamos tu encomienda?'
                            : '¿Dónde descargamos la mercadería o material?'
                        }
                        className="w-full min-h-[54px] pl-11 pr-12 py-3 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200/70 focus:bg-white border border-transparent focus:border-black text-base font-medium text-[#09090B] placeholder:text-zinc-500 outline-none transition-all"
                      />

                      {showDestSugs && destSugs.length > 0 && (
                        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden">
                          {destSugs.map((sug) => (
                            <button
                              key={sug.id}
                              type="button"
                              onClick={() => {
                                setDestText(sug.titulo);
                                setDestSelected(sug);
                                setShowDestSugs(false);
                              }}
                              className="w-full px-4 py-3 text-left hover:bg-[#F4F4F5] flex items-start gap-3 border-b border-zinc-100 last:border-b-0 cursor-pointer"
                            >
                              <Navigation className="w-4 h-4 text-black shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-[#09090B] truncate">
                                  {sug.titulo}
                                </div>
                                <div className="text-xs text-[#52525B] truncate">
                                  {sug.subtitulo || `${sug.ciudad}, ${sug.provincia}`}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchingDest && (
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400">
                          <Loader2 className="w-4 h-4 animate-spin" />
                        </span>
                      )}
                    </div>
                  </div>

                  {activeTab === 'fletes' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                      {FLETES_VEHICLE_CHIPS.map((v) => {
                        const active = selectedFleteVehicle === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelectedFleteVehicle(v.id)}
                            className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left transition-all cursor-pointer ${
                              active
                                ? 'bg-[#111827] border-[#111827] text-white'
                                : 'bg-[#F4F4F5] border-black/10 text-[#09090B] hover:border-black/30'
                            }`}
                          >
                            <div className="text-xs font-extrabold leading-tight">{v.label}</div>
                            <div
                              className={`text-[11px] font-mono tabular-nums ${
                                active ? 'text-[#FDBE3B]' : 'text-[#52525B]'
                              }`}
                            >
                              {v.cap}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3 rounded-2xl bg-[#F4F4F5] p-4 border border-black/10">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#52525B] mb-1.5">
                      Ciudad de retiro en Ecuador
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {POPULAR_CITIES.map((city) => (
                        <button
                          key={city}
                          type="button"
                          onClick={() => setRentaCiudad(city)}
                          className={`min-h-[38px] px-3.5 rounded-full text-xs font-extrabold transition-colors cursor-pointer ${
                            rentaCiudad === city
                              ? 'bg-black text-[#FDBE3B]'
                              : 'bg-white text-[#09090B] border border-black/10 hover:border-black/30'
                          }`}
                        >
                          {city}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex p-1 rounded-xl bg-white border border-black/10">
                      {(['DIAS', 'HORAS'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setRentaModo(m)}
                          className={`flex-1 min-h-[36px] rounded-lg text-xs font-extrabold cursor-pointer ${
                            rentaModo === m ? 'bg-[#FDBE3B] text-[#111827]' : 'text-[#52525B]'
                          }`}
                        >
                          {m === 'DIAS' ? 'Por días' : 'Por horas'}
                        </button>
                      ))}
                    </div>

                    <div className="flex p-1 rounded-xl bg-white border border-black/10">
                      <button
                        type="button"
                        onClick={() => setRentaConChofer(false)}
                        className={`flex-1 min-h-[36px] rounded-lg text-xs font-extrabold cursor-pointer ${
                          !rentaConChofer ? 'bg-black text-white' : 'text-[#52525B]'
                        }`}
                      >
                        Sin chofer
                      </button>
                      <button
                        type="button"
                        onClick={() => setRentaConChofer(true)}
                        className={`flex-1 min-h-[36px] rounded-lg text-xs font-extrabold cursor-pointer ${
                          rentaConChofer ? 'bg-black text-white' : 'text-[#52525B]'
                        }`}
                      >
                        Con chofer
                      </button>
                    </div>
                  </div>

                  {rentaModo === 'DIAS' ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#52525B] mb-1">
                          Retiro
                        </label>
                        <input
                          type="date"
                          min={todayStr}
                          value={rentaDesde}
                          onChange={(e) => setRentaDesde(e.target.value)}
                          className="w-full min-h-[46px] px-3 rounded-xl bg-white border border-black/15 text-sm font-mono font-bold text-[#09090B]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#52525B] mb-1">
                          Devolución
                        </label>
                        <input
                          type="date"
                          min={rentaDesde}
                          value={rentaHasta}
                          onChange={(e) => setRentaHasta(e.target.value)}
                          className="w-full min-h-[46px] px-3 rounded-xl bg-white border border-black/15 text-sm font-mono font-bold text-[#09090B]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2">
                      {[2, 4, 8, 12].map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setRentaHoras(h)}
                          className={`min-h-[42px] rounded-xl font-mono text-xs font-black border cursor-pointer ${
                            rentaHoras === h
                              ? 'bg-black text-[#FDBE3B] border-black'
                              : 'bg-white text-[#09090B] border-black/15'
                          }`}
                        >
                          {h} horas
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {formHint && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[#78350F] text-xs font-bold"
                >
                  {formHint}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="min-h-[54px] px-7 rounded-xl bg-black hover:bg-[#111827] text-white font-extrabold text-base inline-flex items-center justify-center gap-3 shadow-lg active:scale-[0.99] transition-all cursor-pointer"
                >
                  <span>
                    {activeTab === 'renta' ? 'Ver vehículos disponibles' : 'Ver precios'}
                  </span>
                  <span className="w-7 h-7 rounded-lg bg-[#FDBE3B] text-[#111827] flex items-center justify-center">
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenFullMap}
                  className="min-h-[54px] px-5 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200/80 text-[#09090B] text-sm font-bold inline-flex items-center justify-center gap-2 border border-black/10 transition-colors cursor-pointer"
                >
                  <span>Abrir mapa completo</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>

          {/* Derecha: Tarjeta Táctica */}
          <div className="lg:col-span-6">
            <div className="relative rounded-3xl bg-[#0B1120] text-white p-6 sm:p-8 shadow-2xl border border-black/10 overflow-hidden">
              <svg
                aria-hidden="true"
                viewBox="0 0 600 420"
                className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
              >
                <defs>
                  <pattern id="gobeeGrid" width="48" height="48" patternUnits="userSpaceOnUse">
                    <path
                      d="M 48 0 L 0 0 0 48"
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>
                <rect width="600" height="420" fill="url(#gobeeGrid)" />
                <path
                  d="M 85 320 C 170 300, 210 190, 315 180 C 400 172, 445 110, 515 88"
                  fill="none"
                  stroke="#FDBE3B"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <circle cx="85" cy="320" r="9" fill="#FFFFFF" stroke="#000000" strokeWidth="4" />
                <rect x="505" y="78" width="18" height="18" rx="4" fill="#FDBE3B" />
              </svg>

              <div className="relative z-10 flex flex-col justify-between min-h-[360px] space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/80 border border-white/15 text-[11px] font-mono font-bold text-[#FBBF24]">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    {heroShowcase.badge}
                  </span>
                  <span className="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-mono tabular-nums font-bold">
                    {heroShowcase.eta}
                  </span>
                </div>

                <div className="my-auto bg-zinc-950/90 backdrop-blur-md rounded-2xl p-5 border border-white/15 shadow-2xl space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs text-zinc-400 font-semibold">Unidad verificada</div>
                      <div className="text-lg font-extrabold text-white">{heroShowcase.vehicle}</div>
                      <div className="inline-flex items-center gap-2 pt-0.5">
                        <span className="px-2.5 py-0.5 rounded-md bg-black border border-[#F59E0B] font-mono tabular-nums text-xs font-black text-white">
                          {heroShowcase.plate}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#FBBF24]">
                          <Star className="w-3.5 h-3.5 fill-[#FBBF24]" /> 4.95
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs text-zinc-400 font-semibold">Tarifa referencia</div>
                      <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-[#FDBE3B]">
                        {heroShowcase.price}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-zinc-300">PIN Seguro:</span>
                      <div className="flex items-center gap-1 font-mono tabular-nums">
                        {heroShowcase.pin.split('').map((digit, i) => (
                          <span
                            key={i}
                            className="w-7 h-8 rounded-lg bg-zinc-900 border border-[#F59E0B]/50 flex items-center justify-center text-xs font-black text-white"
                          >
                            {digit}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                      <Share2 className="w-3.5 h-3.5" />
                      Link WhatsApp sin App
                    </span>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-zinc-300 bg-black/65 rounded-xl px-4 py-2.5 border border-white/10">
                  {heroShowcase.caption}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. MACRO-SECCIÓN A: TODAS LAS CARACTERÍSTICAS DE GOBEE PASAJERO       */}
      {/* ===================================================================== */}
      <section className="py-16 sm:py-20 bg-[#F4F4F5] border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase tracking-wider">
                <Car className="w-3.5 h-3.5" /> 01 · GoBee Pasajero
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-[#09090B]">
                Todo lo que tienes como Pasajero, Cliente y Empresa
              </h2>
              <p className="text-sm sm:text-base text-[#52525B]">
                Muévete por tu ciudad, envía encomiendas, traslada mercadería o alquila vehículos con respaldo y promociones reales.
              </p>
            </div>

            <Link
              href="/gobee/pasajero"
              className="min-h-[50px] px-6 rounded-full bg-black hover:bg-zinc-800 text-white font-black text-sm inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
            >
              <span>Entrar a GoBee Pasajero</span>
              <ArrowRight className="w-4 h-4 text-[#FDBE3B]" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                title: 'Viajes Urbanos Go & XL',
                desc: 'Autos confortables, motos rápidas y SUVs familiares con tarifa acordada antes de arrancar.',
                icon: Car,
              },
              {
                title: 'Mandaditos Express con PIN',
                desc: 'Envía llaves, compras, repuestos o documentos urgentes en moto, auto o pickup con confirmación de 4 dígitos.',
                icon: Package,
              },
              {
                title: 'Fletes, Mudanzas y Obra Civil',
                desc: 'Desde camionetas 1.2T hasta volquetas 14m³ MTOP con Acta Digital e-POD y Facturación SRI.',
                icon: HardHat,
              },
              {
                title: 'Renta por Horas o Días',
                desc: 'Alquila el vehículo ideal con o sin chofer reservando con el 20% y punto exacto de retiro en el mapa.',
                icon: KeyRound,
              },
              {
                title: 'Billetera Digital + 1er Viaje Gratis',
                desc: `Recibe $${effectivePromos.welcomeFreeRideUSD.toFixed(
                  2
                )} al registrarte, obtén +${
                  effectivePromos.firstRechargePct
                }% extra en tu primera recarga ($5, $10, $20, $30, $50) y paga en 1 toque.`,
                icon: Gift,
              },
              {
                title: 'Seguridad 360° Ecuador',
                desc: 'Botón SOS flotante hacia ECU-911 con audio silencioso y enlace de rastreo en vivo por WhatsApp sin instalar app.',
                icon: ShieldCheck,
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-3xl bg-white border border-black/8 p-6 space-y-3 shadow-2xs"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#111827] flex items-center justify-center">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-[#09090B]">
                    {feat.title}
                  </h3>
                  <p className="text-sm text-[#52525B] leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 4. MACRO-SECCIÓN B: TODAS LAS CARACTERÍSTICAS DE GOBEE CONDUCTOR      */}
      {/* ===================================================================== */}
      <section className="py-16 sm:py-20 bg-[#09090B] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FDBE3B]/15 border border-[#FDBE3B]/40 text-xs font-black uppercase tracking-wider text-[#FDBE3B]">
                <UserCheck className="w-3.5 h-3.5" /> 02 · GoBee Conductor
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
                Todo lo que tienes como Socio Conductor y Propietario
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Conduce en tus propios horarios, combina múltiples servicios y retira tus ganancias digitales directo a tu cuenta bancaria.
              </p>
            </div>

            <Link
              href="/gobee/conductor"
              className="min-h-[50px] px-6 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
            >
              <span>Entrar a GoBee Conductor</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                title: '4 Fuentes de Ingreso en 1 Cuenta',
                desc: 'Activa simultáneamente Viajes, Mandaditos, Fletes o Renta según tu moto, auto, pickup o camión para eliminar tiempos muertos.',
                icon: TrendingUp,
              },
              {
                title: 'Billetera Dual con Saldo de Retiro',
                desc: 'Separamos tu Saldo de Recargas (para efectivo) de tu Saldo de Retiro 100% transferible a tu banco cuando te pagan con Billetera.',
                icon: Landmark,
              },
              {
                title: 'Anfitrión GoBee Renta (20% Abono)',
                desc: 'Pon tu auto, camioneta 4x4 o maquinaria a producir por horas o días con garantía, código PIN y bloqueo automático de calendario.',
                icon: KeyRound,
              },
              {
                title: 'Retornos Pagados (Backhaul)',
                desc: 'En carga pesada y volquetas conectamos despachos de obra y canteras para que no regreses vacío.',
                icon: Truck,
              },
              {
                title: 'Cabina Inteligente por Voz',
                desc: 'Alertas habladas en español ("Tienes una solicitud de viaje", "El pago es exitoso") y navegación integrada.',
                icon: Radio,
              },
              {
                title: 'Pasajeros Verificados & SOS 24/7',
                desc: 'Todos los clientes se registran con nombre y WhatsApp verificado, con monitoreo activo y respaldo Grupo SARA.',
                icon: ShieldCheck,
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-3xl bg-[#111827] border border-white/10 p-6 space-y-3"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#FDBE3B]/15 border border-[#FDBE3B]/30 text-[#FDBE3B] flex items-center justify-center">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-white">{feat.title}</h3>
                  <p className="text-sm text-zinc-300 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 5. INSTALACIÓN DUAL PWA (0 MB DE TIENDA)                              */}
      {/* ===================================================================== */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-black text-[#09090B]">
              Lleva GoBee en tu pantalla de inicio — 0 MB de tienda
            </h2>
            <p className="text-sm text-[#52525B]">
              Instala cualquiera de las dos aplicaciones web progresivas en 1 toque en Android o iPhone.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl bg-[#F4F4F5] border border-black/10 p-6 flex items-center justify-between gap-5">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2.5">
                  <GobeeHexLogo size="sm" />
                  <span className="font-display text-lg font-black text-[#09090B]">
                    App GoBee Pasajero
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#52525B]">
                  Pide viajes, mandaditos, fletes y usa tu billetera con bonos desde tu pantalla principal.
                </p>
                <button
                  type="button"
                  onClick={() => handleInstallAppClick('cliente')}
                  className="min-h-[46px] px-4 rounded-xl bg-black hover:bg-[#111827] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#FDBE3B]" />
                  <span>Instalar / Abrir GoBee Pasajero</span>
                </button>
              </div>
              <div className="hidden sm:flex w-24 h-24 rounded-2xl bg-white border border-black/10 flex-col items-center justify-center shrink-0 p-2 text-center">
                <QrCode className="w-12 h-12 text-[#09090B]" />
                <span className="text-[10px] font-mono font-bold text-[#52525B] mt-1">
                  Pasajero
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-[#F4F4F5] border border-black/10 p-6 flex items-center justify-between gap-5">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-[#111827] text-[#FDBE3B] flex items-center justify-center font-black">
                    <Truck className="w-4 h-4" />
                  </span>
                  <span className="font-display text-lg font-black text-[#09090B]">
                    App GoBee Conductor
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#52525B]">
                  Cabina con radar por voz, navegación y billetera dual con retiro a tu banco.
                </p>
                <button
                  type="button"
                  onClick={() => handleInstallAppClick('conductor')}
                  className="min-h-[46px] px-4 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Instalar / Abrir GoBee Conductor</span>
                </button>
              </div>
              <div className="hidden sm:flex w-24 h-24 rounded-2xl bg-white border border-black/10 flex-col items-center justify-center shrink-0 p-2 text-center">
                <QrCode className="w-12 h-12 text-[#09090B]" />
                <span className="text-[10px] font-mono font-bold text-[#52525B] mt-1">
                  Conductor
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <GobeePublicFooter />

      {iosGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white text-[#09090B] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black">
                Instalar GoBee {iosGuideModal === 'conductor' ? 'Conductor' : 'Pasajero'} en iPhone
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
                <strong className="text-[#09090B]">Paso 1:</strong> Abre la cabina pulsando abajo y toca <strong>Compartir</strong> en Safari.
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
