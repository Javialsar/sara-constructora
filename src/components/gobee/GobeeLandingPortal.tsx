'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertOctagon,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Building2,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Crosshair,
  DollarSign,
  Download,
  FileCheck2,
  FileText,
  HardHat,
  KeyRound,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  Package,
  QrCode,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Truck,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  SaraFreightRoutingService,
  type SugerenciaDireccion,
} from '@/lib/services/saraFreightRoutingService';
import type { CategoriaVehiculo } from '@/lib/services/saraFreightPricingService';
import { GobeeHexLogo } from './GobeeHexLogo';
import { GobeeNotificationBell } from './GobeeNotificationBell';
import { GobeeClientWalletDrawer } from './GobeeClientWalletDrawer';

export interface GobeeInitialSessionUser {
  id: string;
  email: string;
  name: string;
  isDriver: boolean;
}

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
  const supabase = createClient();

  const [sessionUser, setSessionUser] = useState<GobeeInitialSessionUser | null>(initialUser);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Hero Widget states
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

  // Renta mode states
  const todayStr = useMemo(() => toDateInputValue(new Date()), []);
  const tomorrowStr = useMemo(() => toDateInputValue(new Date(Date.now() + 86400000)), []);
  const [rentaCiudad, setRentaCiudad] = useState('Loja');
  const [rentaModo, setRentaModo] = useState<'DIAS' | 'HORAS'>('DIAS');
  const [rentaDesde, setRentaDesde] = useState(todayStr);
  const [rentaHasta, setRentaHasta] = useState(tomorrowStr);
  const [rentaHoras, setRentaHoras] = useState<number>(4);
  const [rentaConChofer, setRentaConChofer] = useState(false);

  // Simulador de ingresos conductor
  const [simVehicle, setSimVehicle] = useState<'urbano' | 'pickup' | 'pesado'>('urbano');
  const [simHoursPerDay, setSimHoursPerDay] = useState<number>(7);
  const [simDaysPerWeek, setSimDaysPerWeek] = useState<number>(6);
  const [openReqIdx, setOpenReqIdx] = useState<number>(0);

  // Modal guía instalación iOS / QR y Billetera Cliente
  const [iosGuideModal, setIosGuideModal] = useState<'cliente' | 'conductor' | null>(null);
  const [walletDrawerOpen, setWalletDrawerOpen] = useState(false);
  const [walletSuggestedAmt, setWalletSuggestedAmt] = useState(10);

  const originWrapRef = useRef<HTMLDivElement>(null);
  const destWrapRef = useRef<HTMLDivElement>(null);
  const originTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const destTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Smart Bypass para PWA instalada en escritorio/tablet
  useEffect(() => {
    if (forceLanding || typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: minimal-ui)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isStandalone) {
      router.replace(sessionUser?.isDriver ? '/modulos/fletes/conductores' : '/modulos/fletes');
    }
  }, [forceLanding, router, sessionUser]);

  // Prefetch de la cabina operativa cuando el navegador está libre
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = setTimeout(() => {
      router.prefetch('/modulos/fletes');
      router.prefetch('/modulos/fletes/auth');
    }, 900);
    return () => clearTimeout(timer);
  }, [router]);

  // Cerrar dropdowns de autocompletado al clic afuera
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

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormHint(null);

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

    if (!destText.trim()) {
      setFormHint('Ingresa tu punto de destino para calcular la tarifa exacta en el mapa.');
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

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
    router.refresh();
  };

  const selectTabAndScroll = (tab: HeroTabKey) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    const el = document.getElementById('gobee-hero-widget');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // Cálculo transparente del micro-simulador de ingresos semanales
  const driverProjection = useMemo(() => {
    const hourlyNetRates = {
      urbano: 8.5, // Moto / Auto combinando viajes + mandaditos sin horas muertas
      pickup: 14.5, // Camioneta 1.2T mudanzas + ferretería + mandaditos grandes
      pesado: 28.0, // Camión / Volqueta 14m³ con retorno pagado Backhaul
    };
    const rate = hourlyNetRates[simVehicle];
    const grossWeekly = Math.round(rate * simHoursPerDay * simDaysPerWeek);
    const backhaulBonus = simVehicle === 'pesado' ? Math.round(grossWeekly * 0.18) : Math.round(grossWeekly * 0.08);
    return {
      base: grossWeekly,
      bonus: backhaulBonus,
      total: grossWeekly + backhaulBonus,
    };
  }, [simVehicle, simHoursPerDay, simDaysPerWeek]);

  // Datos dinámicos para la tarjeta visual derecha del Hero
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
      {/* 1. NAVBAR STICKY ESTILO UBER (#000000) + SESIÓN UNIFICADA SUPABASE     */}
      {/* ===================================================================== */}
      <header className="sticky top-0 z-50 h-16 bg-black text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Izquierda: Identidad GoBee + Verticales */}
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                title="Volver al Ecosistema Grupo SARA"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <Link href="/gobee?landing=1" className="inline-flex items-center gap-2.5 group">
                <GobeeHexLogo size="sm" className="group-hover:scale-105 transition-transform" />
                <div className="leading-none">
                  <span className="font-display text-xl font-black tracking-tight text-white">
                    Go<span className="text-[#FDBE3B]">Bee</span>
                  </span>
                  <span className="hidden sm:block text-[10px] font-semibold text-zinc-400 tracking-wide">
                    by Grupo SARA
                  </span>
                </div>
              </Link>
            </div>

            <nav className="hidden lg:flex items-center gap-1" aria-label="Servicios GoBee">
              {(
                [
                  { key: 'viajes', label: 'Viaja' },
                  { key: 'mandaditos', label: 'Mandaditos' },
                  { key: 'fletes', label: 'Fletes' },
                  { key: 'renta', label: 'Renta' },
                ] as { key: HeroTabKey; label: string }[]
              ).map((item) => {
                const isActive = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTabAndScroll(item.key)}
                    className={`px-3.5 py-2 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white/15 text-[#FDBE3B]'
                        : 'text-zinc-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <span className="h-4 w-px bg-white/15 mx-1.5" aria-hidden="true" />
              <a
                href="#conduce"
                className="px-3.5 py-2 rounded-full text-sm font-semibold text-zinc-200 hover:bg-white/10 hover:text-white transition-colors"
              >
                Conduce
              </a>
              <a
                href="#seguridad"
                className="px-3.5 py-2 rounded-full text-sm font-semibold text-zinc-200 hover:bg-white/10 hover:text-white transition-colors"
              >
                Seguridad
              </a>
              <a
                href="#empresas"
                className="px-3.5 py-2 rounded-full text-sm font-semibold text-zinc-200 hover:bg-white/10 hover:text-white transition-colors"
              >
                Empresas
              </a>
            </nav>
          </div>

          {/* Derecha: Campanita + Billetera + Estado de Sesión SSO */}
          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setWalletSuggestedAmt(10);
                setWalletDrawerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-[#FDBE3B]/35 text-xs font-extrabold text-[#FDBE3B] cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Billetera GoBee</span>
            </button>

            <GobeeNotificationBell
              role="cliente"
              theme="dark"
              onOpenWalletWithPromo={(amt) => {
                setWalletSuggestedAmt(amt);
                setWalletDrawerOpen(true);
              }}
            />

            {sessionUser ? (
              <>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-900 border border-white/15 text-xs">
                  <span className="w-6 h-6 rounded-full bg-[#FDBE3B] text-[#111827] font-black flex items-center justify-center uppercase">
                    {sessionUser.name.charAt(0)}
                  </span>
                  <span className="font-semibold text-zinc-100 max-w-[130px] truncate">
                    Hola, {sessionUser.name.split(' ')[0]}
                  </span>
                </div>
                <Link
                  href={sessionUser.isDriver ? '/modulos/fletes/conductores' : '/modulos/fletes'}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black transition-colors"
                >
                  <span>{sessionUser.isDriver ? 'Ir a Cabina' : 'Ir al Mapa'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Cerrar sesión"
                  className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/modulos/fletes/auth"
                  className="px-4 py-2 rounded-full text-sm font-semibold text-white hover:bg-white/10 transition-colors"
                >
                  Iniciar sesión
                </Link>
                <Link
                  href="/modulos/fletes/auth?modo=registro"
                  className="px-4 py-2 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black transition-colors"
                >
                  Regístrate
                </Link>
              </>
            )}
          </div>

          {/* Botón Menú Móvil */}
          <div className="flex md:hidden items-center gap-2">
            <Link
              href={
                sessionUser
                  ? sessionUser.isDriver
                    ? '/modulos/fletes/conductores'
                    : '/modulos/fletes'
                  : '/modulos/fletes/auth'
              }
              className="px-3.5 py-2 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black"
            >
              {sessionUser ? 'Abrir Mapa' : 'Ingresar'}
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menú"
              className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/10"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Drawer Móvil */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-black border-b border-white/15 px-4 pt-3 pb-6 space-y-2 shadow-2xl">
            <div className="grid grid-cols-2 gap-2 pb-2">
              {(
                [
                  { key: 'viajes', label: '🚕 Viajes' },
                  { key: 'mandaditos', label: '📦 Mandaditos' },
                  { key: 'fletes', label: '🚛 Fletes' },
                  { key: 'renta', label: '🔑 Renta' },
                ] as { key: HeroTabKey; label: string }[]
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => selectTabAndScroll(t.key)}
                  className="min-h-[48px] rounded-xl bg-zinc-900 border border-white/10 text-left px-3.5 text-sm font-bold text-white"
                >
                  {t.label}
                </button>
              ))}
            </div>
            <a
              href="#conduce"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-3 px-3 rounded-xl text-sm font-semibold text-zinc-200 hover:bg-white/10"
            >
              Conduce y gana con GoBee
            </a>
            <a
              href="#seguridad"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-3 px-3 rounded-xl text-sm font-semibold text-zinc-200 hover:bg-white/10"
            >
              Seguridad Activa 360°
            </a>
            <a
              href="#empresas"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-3 px-3 rounded-xl text-sm font-semibold text-zinc-200 hover:bg-white/10"
            >
              GoBee para Empresas y Obras
            </a>
          </div>
        )}
      </header>

      {/* ===================================================================== */}
      {/* 2. HERO TRANSACCIONAL "ZERO-SCROLL" (ESTILO UBER.COM/US/ES/)          */}
      {/* ===================================================================== */}
      <section
        id="gobee-hero-widget"
        className="relative bg-white pt-8 pb-14 lg:py-16 border-b border-zinc-200/80"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* COLUMNA IZQUIERDA: Cotizador Vivo Multimodal */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F4F4F5] border border-black/10 text-xs font-bold text-[#111827]">
                  <span className="w-2 h-2 rounded-full bg-[#059669]" />
                  <span>GoBee · Respaldado por Grupo SARA</span>
                </div>
                <Link
                  href="/modulos/fletes/auth?modo=registro"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs font-black shadow-2xs transition-colors"
                >
                  <span>🎁 Regístrate · 1er Viaje Gratis ($2.50)</span>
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

            {/* Selector de 4 Pestañas Estilo Uber */}
            <div
              role="tablist"
              aria-label="Modalidad GoBee"
              className="grid grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-[#F4F4F5] border border-black/10"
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
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-[#FDBE3B]' : 'text-current'}`}
                    />
                    <span className="text-xs font-extrabold tracking-tight">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Formulario Transaccional */}
            <form onSubmit={handleHeroSubmit} className="space-y-3.5">
              {activeTab !== 'renta' ? (
                <>
                  {/* Conector Geométrico Clásico ● ─── ■ */}
                  <div className="relative space-y-2.5">
                    {/* Línea conectora izquierda */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-[21px] top-[26px] bottom-[26px] w-[2px] bg-zinc-900 z-10"
                    />

                    {/* Input Origen */}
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
                        title="Usar mi ubicación GPS actual"
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] px-3 rounded-lg bg-white hover:bg-[#FDBE3B] border border-black/10 text-xs font-bold text-[#111827] inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                      >
                        {gpsDetecting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" />
                        )}
                        <span>Mi GPS</span>
                      </button>

                      {/* Sugerencias Origen */}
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

                    {/* Botón Intercambiar Origen ⇅ Destino */}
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

                    {/* Input Destino */}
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

                      {/* Sugerencias Destino */}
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

                  {/* Selector compacto de tonelaje cuando está en Fletes */}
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
                /* MODO RENTA VEHICULAR IN-PLACE */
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

              {/* Botones Primario + Secundario */}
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

                {!sessionUser ? (
                  <Link
                    href="/modulos/fletes/auth"
                    className="min-h-[54px] px-5 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200/80 text-[#09090B] text-sm font-bold inline-flex items-center justify-center border border-black/10 transition-colors"
                  >
                    Inicia sesión para ver tu actividad reciente
                  </Link>
                ) : (
                  <Link
                    href="/modulos/fletes"
                    className="min-h-[54px] px-5 rounded-xl bg-[#F4F4F5] hover:bg-zinc-200/80 text-[#09090B] text-sm font-bold inline-flex items-center justify-center gap-2 border border-black/10 transition-colors"
                  >
                    <span>Abrir mapa completo</span>
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                )}
              </div>
            </form>
          </div>

          {/* COLUMNA DERECHA: Visual Táctico en Vivo (0 KB de Leaflet, LCP < 1.5s) */}
          <div className="lg:col-span-6">
            <div className="relative rounded-3xl bg-[#0B1120] text-white p-6 sm:p-8 shadow-2xl border border-black/10 overflow-hidden">
              {/* Retícula vial vectorial ligera */}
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
                {/* Polilínea de ruta estilo GPS GoBee */}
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
                {/* Barra superior telemetría */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/80 border border-white/15 text-[11px] font-mono font-bold text-[#FBBF24]">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    {heroShowcase.badge}
                  </span>
                  <span className="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-mono tabular-nums font-bold">
                    {heroShowcase.eta}
                  </span>
                </div>

                {/* Centro visual: Tarjeta flotante de cotización y verificación */}
                <div className="my-auto bg-zinc-950/90 backdrop-blur-md rounded-2xl p-5 border border-white/15 shadow-2xl space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs text-zinc-400 font-semibold">Unidad verificada</div>
                      <div className="text-lg font-extrabold text-white">
                        {heroShowcase.vehicle}
                      </div>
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

                  {/* PIN de 4 dígitos + Rastreo */}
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

                {/* Pie de la tarjeta */}
                <p className="text-xs sm:text-sm text-zinc-300 bg-black/65 rounded-xl px-4 py-2.5 border border-white/10">
                  {heroShowcase.caption}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. BENTO GRID DE "SUGERENCIAS" (ESTILO UBER.COM/US/ES/)               */}
      {/* ===================================================================== */}
      <section className="py-14 sm:py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4 mb-7">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-[#09090B]">
                Sugerencias para hoy
              </h2>
              <p className="text-sm text-[#52525B] mt-1">
                Elige un servicio y pasa directo al mapa con la modalidad configurada.
              </p>
            </div>
          </div>

          {/* En móvil: carrusel horizontal snap; en desktop: grilla 3x2 */}
          <div className="flex md:grid md:grid-cols-2 lg:grid-cols-3 gap-4 overflow-x-auto md:overflow-visible snap-x snap-mandatory pb-2 md:pb-0">
            {[
              {
                title: 'Viajes sin sorpresas',
                desc: 'Tarifa acordada desde el primer toque. Conductor verificado y ruta compartible.',
                cta: 'Pedir viaje',
                href: '/modulos/fletes?tab=viajes',
                icon: Car,
                badge: 'Go · XL',
              },
              {
                title: 'Mandaditos Express',
                desc: 'Llaves, documentos, repuestos o compras puerta a puerta en moto, auto o pickup.',
                cta: 'Enviar ahora',
                href: '/modulos/fletes?tab=mandaditos',
                icon: Package,
                badge: 'PIN 4 dígitos',
              },
              {
                title: 'Fletes y Mudanzas',
                desc: 'Camionetas 1.2T y furgones 3.5T con precio justo por ruta real y rastreo GPS.',
                cta: 'Cotizar flete',
                href: '/modulos/fletes?tab=fletes&vehiculo=PICKUP_1T',
                icon: Truck,
                badge: '1.2T – 10T',
              },
              {
                title: 'GoBee Renta',
                desc: 'Alquila vehículos por horas o días con o sin chofer. Reserva con el 20%.',
                cta: 'Explorar flota',
                href: '/modulos/fletes?tab=renta',
                icon: KeyRound,
                badge: 'Horas / Días',
              },
              {
                title: 'Obra Civil & Áridos',
                desc: 'Volquetas 14m³ y plataformas pesadas MTOP conectadas con SARA Marketplace.',
                cta: 'Pedir volqueta',
                href: '/modulos/fletes?tab=fletes&vehiculo=VOLQUETA_V3A',
                icon: HardHat,
                badge: 'MTOP · Obra',
              },
              {
                title: 'Conduce y gana en USD',
                desc: 'Una sola cuenta para recibir viajes, mandaditos, fletes o poner tu auto en renta.',
                cta: 'Registrarme',
                href: '/modulos/fletes/auth?rol=conductor',
                icon: DollarSign,
                badge: 'Socios GoBee',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.title}
                  href={card.href}
                  className="snap-start shrink-0 w-[82vw] sm:w-[340px] md:w-auto group rounded-2xl bg-[#F4F4F5] hover:bg-zinc-200/75 border border-black/5 p-5 flex items-center justify-between gap-4 min-h-[154px] transition-colors"
                >
                  <div className="space-y-2.5 flex-1">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-white text-[11px] font-extrabold text-[#92400E] border border-black/10">
                      {card.badge}
                    </span>
                    <h3 className="font-display text-lg font-extrabold text-[#09090B]">
                      {card.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#52525B] leading-snug">{card.desc}</p>
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white group-hover:bg-black group-hover:text-white text-xs font-extrabold text-[#09090B] shadow-2xs transition-colors">
                      <span>{card.cta}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="w-16 h-16 rounded-2xl bg-white border border-black/10 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Icon className="w-8 h-8 text-[#111827]" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 4. ESCUDO "SEGURIDAD ACTIVA 360° ECUADOR" (ESTILO DIDI + UBER SAFETY) */}
      {/* ===================================================================== */}
      <section id="seguridad" className="py-16 sm:py-20 bg-black text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-xs font-mono font-bold uppercase tracking-wider text-[#FBBF24]">
                <ShieldCheck className="w-4 h-4" />
                Seguridad Activa 360° · Ecuador
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
                Seguridad de verdad, desde que pides hasta que entregas.
              </h2>
              <p className="text-zinc-300 text-base leading-relaxed">
                Cada viaje, mandadito, flete y renta opera con herramientas reales activas pensadas para nuestras calles y carreteras.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 font-mono text-xs">
              <span className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/15 text-emerald-300">
                ✓ ECU-911 Directo
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/15 text-[#FBBF24]">
                ✓ Rastreo sin instalar App
              </span>
              <span className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/15 text-white">
                ✓ Acta Digital e-POD
              </span>
            </div>
          </div>

          {/* Bento de 5 Pilares Reales */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Pilar 1: SOS 2 segundos */}
            <div className="lg:col-span-2 rounded-2xl bg-[#111827] border border-white/15 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#DC2626] text-white text-xs font-black uppercase">
                  <AlertOctagon className="w-3.5 h-3.5" /> Botón SOS Flotante
                </span>
                <h3 className="font-display text-xl font-extrabold text-white">
                  Alerta silenciosa + ECU-911 + Audio de respaldo
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed max-w-xl">
                  Mantén presionado 2 segundos durante cualquier viaje: notificamos a tus contactos de confianza y central SARA con coordenadas exactas y grabación de audio, incluso en modo silencioso.
                </p>
              </div>
              <div className="shrink-0 w-20 h-20 rounded-full bg-[#DC2626]/20 border-2 border-[#DC2626] flex flex-col items-center justify-center text-white font-mono">
                <span className="text-sm font-black">SOS</span>
                <span className="text-[10px] text-red-200">2.0 seg</span>
              </div>
            </div>

            {/* Pilar 2: Link público sin app */}
            <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 space-y-3">
              <Share2 className="w-7 h-7 text-[#FBBF24]" />
              <h3 className="font-display text-lg font-extrabold text-white">
                Rastreo en vivo sin descargar nada
              </h3>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Envía un enlace único por WhatsApp. Tu familia o tu cliente en obra sigue el vehículo, ETA y placa en tiempo real desde cualquier navegador.
              </p>
            </div>

            {/* Pilar 3: Placa y conductor verificados */}
            <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 space-y-3">
              <UserCheck className="w-7 h-7 text-emerald-400" />
              <h3 className="font-display text-lg font-extrabold text-white">
                Conductor y placa verificados
              </h3>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Antes de abrir la puerta o subir tu mercadería, validas foto, calificación, categoría vehicular y número de placa exacto en pantalla.
              </p>
            </div>

            {/* Pilar 4: PIN de 4 dígitos */}
            <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 space-y-3">
              <KeyRound className="w-7 h-7 text-[#FBBF24]" />
              <h3 className="font-display text-lg font-extrabold text-white">
                Código PIN de recepción y renta
              </h3>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Ninguna encomienda ni vehículo rentado se libera sin el código numérico de 4 dígitos del titular. Cero entregas equivocadas.
              </p>
            </div>

            {/* Pilar 5: Acta Digital e-POD */}
            <div className="rounded-2xl bg-[#111827] border border-white/15 p-6 space-y-3">
              <FileCheck2 className="w-7 h-7 text-emerald-400" />
              <h3 className="font-display text-lg font-extrabold text-white">
                Acta Digital e-POD & Factura SRI
              </h3>
              <p className="text-sm text-zinc-300 leading-relaxed">
                Cada entrega pesada o corporativa cierra con coordenada GPS, hora exacta, evidencia digital y respaldo tributario Grupo SARA.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 5. EMBUDO SOCIO CONDUCTOR + SIMULADOR SEMANAL USD (ESTILO DIDI/UBER)  */}
      {/* ===================================================================== */}
      <section id="conduce" className="py-16 sm:py-20 bg-[#F4F4F5] border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Izquierda: Simulador Interactivo */}
          <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-8 border border-black/10 shadow-sm space-y-6">
            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase tracking-wider">
                Conduce con GoBee
              </span>
              <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-[#09090B]">
                Una sola cuenta, cuatro fuentes de ingreso en dólares.
              </h2>
              <p className="text-sm sm:text-base text-[#52525B]">
                Alterna entre pasajeros, mandaditos, fletes y retornos pagados (Backhaul) para eliminar horas muertas.
              </p>
            </div>

            {/* Selector de vehículo simulador */}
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

            {/* Controles Horas y Días */}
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

            {/* Resultado proyectado */}
            <div className="rounded-2xl bg-[#111827] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                  Ingreso semanal estimado en Ecuador
                </div>
                <div className="text-3xl sm:text-4xl font-black font-mono tabular-nums text-[#FDBE3B] mt-1">
                  ${driverProjection.total.toLocaleString('en-US')} USD
                </div>
                <div className="text-xs text-emerald-300 font-mono mt-1">
                  Incluye +${driverProjection.bonus} USD por combinación multi-servicio / retorno
                </div>
              </div>

              <Link
                href="/modulos/fletes/auth?rol=conductor"
                className="min-h-[50px] px-6 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
              >
                <span>Registrar mi vehículo</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Derecha: Requisitos claros en Ecuador (Estilo DiDi Ecuador) */}
          <div className="lg:col-span-5 space-y-4">
            <h3 className="font-display text-2xl font-black text-[#09090B]">
              Requisitos para conducir en Ecuador
            </h3>
            <p className="text-sm text-[#52525B]">
              Activación digital rápida y sin trámites presenciales innecesarios.
            </p>

            <div className="space-y-2.5">
              {[
                {
                  title: '1. Documentos del Socio Conductor',
                  body: 'Cédula de ciudadanía ecuatoriana vigente (o RUC/RIMPE si deseas emitir factura) y licencia según tu unidad: Tipo A (moto), Tipo B (auto/camioneta liviana) o Tipo C/E (carga pesada y comercial).',
                },
                {
                  title: '2. Requisitos del Vehículo',
                  body: 'Matrícula vigente al día, placas legibles y vehículo en óptimas condiciones mecánicas y de presentación. Puedes habilitar simultáneamente Viajes, Mandaditos, Fletes o Renta.',
                },
                {
                  title: '3. Cobros directos y transparentes',
                  body: 'Recibe pagos directos de tus clientes en efectivo, transferencia inmediata o liquidación garantizada a tu banco o cooperativa nacional.',
                },
              ].map((item, idx) => {
                const isOpen = openReqIdx === idx;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-white border border-black/10 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenReqIdx(isOpen ? -1 : idx)}
                      className="w-full min-h-[54px] px-5 py-3.5 flex items-center justify-between gap-3 text-left font-extrabold text-sm text-[#09090B] cursor-pointer"
                    >
                      <span>{item.title}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-xs sm:text-sm text-[#52525B] leading-relaxed border-t border-zinc-100 pt-3">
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
      {/* 6. RENTA VEHICULAR P2P + GOBEE EMPRESAS Y CONSTRUCTORAS               */}
      {/* ===================================================================== */}
      <section id="empresas" className="py-16 sm:py-20 bg-white border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Bloque A: Propietarios Renta */}
          <div className="rounded-3xl bg-[#F4F4F5] border border-black/10 p-7 sm:p-9 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-black/10 text-xs font-extrabold text-[#92400E]">
                <KeyRound className="w-3.5 h-3.5" /> Anfitriones GoBee Renta
              </span>
              <h3 className="font-display text-2xl sm:text-3xl font-black text-[#09090B]">
                Pon tu auto, 4x4 o maquinaria a producir cuando no la uses.
              </h3>
              <p className="text-sm sm:text-base text-[#52525B] leading-relaxed">
                Publica tu unidad por horas o días con cuatro candados de protección que ninguna red informal ofrece:
              </p>

              <ul className="space-y-2.5 pt-2 text-sm text-[#09090B]">
                {[
                  'Abono obligatorio del 20% al reservar + depósito de garantía.',
                  'Entrega y devolución validadas con Código PIN único.',
                  'Ubicación exacta privada en el mapa hasta confirmar el abono.',
                  'Bloqueo automático de calendario para evitar cruces de horarios.',
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5 font-medium">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/modulos/fletes/auth?rol=conductor"
                className="min-h-[48px] px-5 rounded-xl bg-black hover:bg-[#111827] text-white text-sm font-extrabold inline-flex items-center gap-2 transition-colors"
              >
                <span>Publicar mi vehículo</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/modulos/fletes?tab=renta"
                className="min-h-[48px] px-5 rounded-xl bg-white hover:bg-zinc-100 text-[#09090B] border border-black/15 text-sm font-bold inline-flex items-center"
              >
                Ver catálogo en renta
              </Link>
            </div>
          </div>

          {/* Bloque B: GoBee Empresas & Obra Civil */}
          <div className="rounded-3xl bg-[#09090B] text-white p-7 sm:p-9 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-xs font-black uppercase">
                <Building2 className="w-3.5 h-3.5" /> GoBee Empresas & Obra Civil
              </span>
              <h3 className="font-display text-2xl sm:text-3xl font-black text-white">
                Logística corporativa diseñada para el SRI, el MTOP y la construcción.
              </h3>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
                Superamos cualquier app tradicional integrando transporte de personal, compras de materiales y carga pesada bajo un mismo centro de costos:
              </p>

              <ul className="space-y-2.5 pt-2 text-sm text-zinc-100">
                {[
                  'Facturación Electrónica SRI 100% deducible + Guías de Remisión.',
                  'Control de pesos por eje MTOP (2DB 18T, Volqueta V3A 14m³, 3S3 51T).',
                  'Optimización Backhaul (-25% a -35% combinando desalojo y cantera).',
                  'Integración nativa con SARA-CONSTRUCTORA y SARA-MARKETPLACE.',
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5 font-medium">
                    <Check className="w-4 h-4 text-[#FDBE3B] shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/modulos/fletes?tab=fletes"
                className="min-h-[48px] px-5 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-sm font-black inline-flex items-center gap-2 transition-colors"
              >
                <span>Despachar carga corporativa</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/modulos/compras"
                className="min-h-[48px] px-5 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/15 text-sm font-bold inline-flex items-center"
              >
                Ir a SARA Marketplace
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 7. INSTALACIÓN DUAL PWA / QR (0 MB DE TIENDA · CLIENTE & CONDUCTOR)   */}
      {/* ===================================================================== */}
      <section className="py-16 bg-[#F4F4F5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-black text-[#09090B]">
              Lleva GoBee en tu pantalla de inicio — 0 MB de tienda
            </h2>
            <p className="text-sm text-[#52525B]">
              Instala la Super-App Web Progresiva en 1 toque en Android o iPhone, sin ocupar memoria de tu teléfono.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* App Cliente */}
            <div className="rounded-2xl bg-white border border-black/10 p-6 flex items-center justify-between gap-5 shadow-2xs">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2">
                  <span className="w-9 h-9 rounded-xl bg-[#FDBE3B] text-[#111827] flex items-center justify-center font-black">
                    <Navigation className="w-4 h-4 fill-[#111827]" />
                  </span>
                  <span className="font-display text-lg font-black text-[#09090B]">
                    App GoBee Cliente
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#52525B]">
                  Pide viajes, mandaditos, fletes y alquila vehículos con GPS directo desde tu pantalla principal.
                </p>
                <button
                  type="button"
                  onClick={() => handleInstallAppClick('cliente')}
                  className="min-h-[46px] px-4 rounded-xl bg-black hover:bg-[#111827] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#FDBE3B]" />
                  <span>Instalar / Abrir App Cliente</span>
                </button>
              </div>
              <div className="hidden sm:flex w-24 h-24 rounded-2xl bg-[#F4F4F5] border border-black/10 flex-col items-center justify-center shrink-0 p-2 text-center">
                <QrCode className="w-12 h-12 text-[#09090B]" />
                <span className="text-[10px] font-mono font-bold text-[#52525B] mt-1">
                  /modulos/fletes
                </span>
              </div>
            </div>

            {/* App Conductor */}
            <div className="rounded-2xl bg-white border border-black/10 p-6 flex items-center justify-between gap-5 shadow-2xs">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2">
                  <span className="w-9 h-9 rounded-xl bg-[#111827] text-[#FDBE3B] flex items-center justify-center font-black">
                    <Truck className="w-4 h-4" />
                  </span>
                  <span className="font-display text-lg font-black text-[#09090B]">
                    App GoBee Conductor
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#52525B]">
                  Cabina con radar de solicitudes por voz, navegación giro a giro y confirmación instantánea de pagos.
                </p>
                <button
                  type="button"
                  onClick={() => handleInstallAppClick('conductor')}
                  className="min-h-[46px] px-4 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Instalar / Abrir Cabina Socio</span>
                </button>
              </div>
              <div className="hidden sm:flex w-24 h-24 rounded-2xl bg-[#F4F4F5] border border-black/10 flex-col items-center justify-center shrink-0 p-2 text-center">
                <QrCode className="w-12 h-12 text-[#09090B]" />
                <span className="text-[10px] font-mono font-bold text-[#52525B] mt-1">
                  Cabina Socio
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* FOOTER EJECUTIVO GOBEE · GRUPO SARA                                   */}
      {/* ===================================================================== */}
      <footer className="bg-black text-zinc-400 py-12 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-white font-display font-black text-lg">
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
            <Link href="/" className="hover:text-[#FDBE3B] transition-colors">
              Ecosistema Grupo SARA
            </Link>
            <Link href="/modulos/fletes" className="hover:text-[#FDBE3B] transition-colors">
              Mapa Operativo
            </Link>
            <Link
              href="/modulos/fletes/auth?rol=conductor"
              className="hover:text-[#FDBE3B] transition-colors"
            >
              Portal Conductores
            </Link>
            <Link href="/privacidad" className="hover:text-[#FDBE3B] transition-colors">
              Privacidad
            </Link>
          </div>
        </div>
      </footer>

      {/* Drawer de Billetera Digital GoBee y Promociones */}
      <GobeeClientWalletDrawer
        isOpen={walletDrawerOpen}
        initialRechargeUSD={walletSuggestedAmt}
        onClose={() => setWalletDrawerOpen(false)}
      />

      {/* Modal Guía Visual 2 Pasos para iOS Safari */}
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
                <strong className="text-[#09090B]">Paso 1:</strong> Abre la cabina pulsando el botón de abajo y toca el ícono <strong>Compartir</strong> en la barra de Safari.
              </li>
              <li className="p-3 rounded-xl bg-[#F4F4F5] font-medium">
                <strong className="text-[#09090B]">Paso 2:</strong> Selecciona{' '}
                <strong>«Agregar a pantalla de inicio»</strong> para tener acceso directo en 1 toque.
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
