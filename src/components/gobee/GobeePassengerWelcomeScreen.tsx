'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Gift, Sparkles, Truck, User } from 'lucide-react';
import type { EffectiveGobeePromotionsSnapshot } from '@/lib/gobee/gobeePromotionsCatalog';
import {
  DEFAULT_GOBEE_DRIVER_CARDS,
  DEFAULT_GOBEE_WELCOME_THEME_CONFIG,
  type GobeeSeasonalThemeItem,
  type GobeeWelcomeThemeConfig,
} from '@/lib/gobee/welcomeThemeConfig';

const HONEYCOMB_LIGHT_BG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='42' viewBox='0 0 48 42'%3E%3Cpath d='M12 0L24 7v14l-12 7L0 21V7zM36 0l12 7v14l-12 7-12-7V7zM24 21l12 7v14l-12 7-12-7V28z' fill='none' stroke='%23F59E0B' stroke-opacity='0.22' stroke-width='1.4'/%3E%3C/svg%3E\")";

const HONEYCOMB_DARK_BG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='42' viewBox='0 0 48 42'%3E%3Cpath d='M12 0L24 7v14l-12 7L0 21V7zM36 0l12 7v14l-12 7-12-7V7zM24 21l12 7v14l-12 7-12-7V28z' fill='none' stroke='%23FDBE3B' stroke-opacity='0.14' stroke-width='1.3'/%3E%3C/svg%3E\")";

interface WelcomeCarouselSlide {
  id: string;
  kind: 'service' | 'promo';
  modalidad?: 'viajes' | 'mandaditos' | 'fletes' | 'renta';
  badge: string;
  title: string;
  subtitle: string;
  imageSrc?: string;
  highlightValue?: string;
}

export interface GobeePassengerWelcomeScreenProps {
  role?: 'passenger' | 'driver';
  greetingBadge: string;
  effectivePromos: EffectiveGobeePromotionsSnapshot;
  onStartLogin: (preselectedModalidad?: 'viajes' | 'mandaditos' | 'fletes' | 'renta') => void;
  onStartRegister: (preselectedModalidad?: 'viajes' | 'mandaditos' | 'fletes' | 'renta') => void;
}

export function GobeePassengerWelcomeScreen({
  role = 'passenger',
  greetingBadge,
  effectivePromos,
  onStartLogin,
  onStartRegister,
}: GobeePassengerWelcomeScreenProps) {
  const isDriver = role === 'driver';

  const [themeConfig, setThemeConfig] = useState<GobeeWelcomeThemeConfig>(
    DEFAULT_GOBEE_WELCOME_THEME_CONFIG
  );
  const [activeTheme, setActiveTheme] = useState<GobeeSeasonalThemeItem>(
    DEFAULT_GOBEE_WELCOME_THEME_CONFIG.themes[0]
  );

  // Cargar configuración dinámica de portada (Sección 1, Sección 2, tarjetas pasajeros y tarjetas conductores)
  useEffect(() => {
    let mounted = true;
    fetch('/api/gobee/welcome-theme', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            config?: GobeeWelcomeThemeConfig;
            resolvedTheme?: GobeeSeasonalThemeItem;
          } | null
        ) => {
          if (!mounted || !data) return;
          if (data.config) setThemeConfig(data.config);
          if (data.resolvedTheme) setActiveTheme(data.resolvedTheme);
        }
      )
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const slides: WelcomeCarouselSlide[] = useMemo(() => {
    if (isDriver) {
      const driverList =
        Array.isArray(themeConfig.driverCards) && themeConfig.driverCards.length > 0
          ? themeConfig.driverCards
          : DEFAULT_GOBEE_DRIVER_CARDS;
      return driverList.map((c) => ({
        id: c.id,
        kind: 'service' as const,
        badge: 'Socio Conductor GoBee',
        title: c.title,
        subtitle: c.subtitle,
        imageSrc: c.imageUrl,
      }));
    }

    const baseServices: WelcomeCarouselSlide[] = [
      {
        id: 'srv-viajes',
        kind: 'service',
        modalidad: 'viajes',
        badge: 'Nuestros Servicios',
        title: 'Viajes',
        subtitle: 'Viaja seguro y con tarifa justa',
        imageSrc: themeConfig.serviceImages.viajes,
      },
      {
        id: 'srv-mandaditos',
        kind: 'service',
        modalidad: 'mandaditos',
        badge: 'Nuestros Servicios',
        title: 'Mandaditos',
        subtitle: 'Lo que necesitas, rápido a tu puerta',
        imageSrc: themeConfig.serviceImages.mandaditos,
      },
      {
        id: 'srv-fletes',
        kind: 'service',
        modalidad: 'fletes',
        badge: 'Nuestros Servicios',
        title: 'Fletes y Envíos',
        subtitle: 'Carga pesada y mudanzas seguras',
        imageSrc: themeConfig.serviceImages.fletes,
      },
      {
        id: 'srv-renta',
        kind: 'service',
        modalidad: 'renta',
        badge: 'Nuestros Servicios',
        title: 'Renta de Vehículos',
        subtitle: 'Alquila por horas o días con seguro',
        imageSrc: themeConfig.serviceImages.renta,
      },
    ];

    const promoSlides: WelcomeCarouselSlide[] = [];

    if (effectivePromos.welcomeFreeRideEnabled && effectivePromos.welcomeFreeRideUSD > 0) {
      promoSlides.push({
        id: 'promo-welcome',
        kind: 'promo',
        modalidad: 'viajes',
        badge: 'Promoción Activa',
        title: '1er Viaje Gratis',
        subtitle: 'Crea tu cuenta y recibe bono inmediato',
        highlightValue: `$${effectivePromos.welcomeFreeRideUSD.toFixed(2)} USD`,
      });
    }

    if (effectivePromos.firstRechargeEnabled && effectivePromos.firstRechargePct > 0) {
      promoSlides.push({
        id: 'promo-recharge',
        kind: 'promo',
        modalidad: 'viajes',
        badge: 'Promoción Activa',
        title:
          effectivePromos.firstRechargeCampaignTitle ||
          `Bono +${effectivePromos.firstRechargePct}% 1ra Recarga`,
        subtitle: `Recarga desde $${effectivePromos.firstRechargeMinUSD.toFixed(2)} con QR o transferencia y recibe saldo extra`,
        highlightValue: `+${effectivePromos.firstRechargePct}%`,
      });
    }

    if (effectivePromos.activeGeneralReloadPromo?.titulo) {
      const p = effectivePromos.activeGeneralReloadPromo;
      promoSlides.push({
        id: `promo-sched-${p.id}`,
        kind: 'promo',
        modalidad: 'viajes',
        badge: 'Promo Especial GoBee',
        title: p.titulo,
        subtitle: p.descripcion || 'Promoción vigente por tiempo limitado en tu ciudad',
        highlightValue: p.valorPorcentaje
          ? `+${p.valorPorcentaje}%`
          : p.valorFijoUSD
          ? `$${p.valorFijoUSD.toFixed(2)}`
          : 'ACTIVA',
      });
    }

    return [...baseServices, ...promoSlides];
  }, [isDriver, effectivePromos, themeConfig.serviceImages, themeConfig.driverCards]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveIndex(0);
  }, [isDriver]);

  // Avance automático tipo persiana de derecha a izquierda (velocidad configurable desde Admin)
  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    const intervalMs = Math.max(1200, Math.min(6000, Number(themeConfig.carouselIntervalMs || 2000)));
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isPaused, slides.length, themeConfig.carouselIntervalMs]);

  const currentSlide = slides[activeIndex] || slides[0];

  const handleTouchStart = (e: React.TouchEvent) => {
    setIsPaused(true);
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX !== null && endX !== null) {
      const diff = startX - endX;
      if (diff > 35) {
        setActiveIndex((prev) => (prev + 1) % slides.length);
      } else if (diff < -35) {
        setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
      }
    }
    setTimeout(() => setIsPaused(false), 3000);
  };

  return (
    <div className="h-[100dvh] sm:min-h-[100dvh] sm:h-auto w-full bg-gradient-to-b from-[#FFFDF7] via-[#FFFDF7] to-[#FFF6D6] text-[#111827] flex flex-col items-center justify-center sm:py-6 overflow-hidden">
      <div className="w-full max-w-[430px] h-[100dvh] sm:h-auto sm:rounded-[36px] sm:shadow-2xl sm:border sm:border-amber-200/80 bg-[#FFFDF7] flex flex-col overflow-hidden relative">
        {/* ================================================================ */}
        {/* 1. SECCIÓN 1 (+40%) + SECCIÓN 2 (+20%) — 100% ANCHO Y ALTO       */}
        {/* ================================================================ */}
        <div className="relative w-full shrink-0 overflow-hidden">
          {/* Sección 1 (+40% altura): Cabecera Superior / Logotipo GoBee */}
          <div className="relative w-full h-[29.5dvh] min-h-[196px] max-h-[268px] sm:h-[246px] overflow-hidden">
            <img
              src={activeTheme.section1ImageUrl || '/gobee/welcome/gobee-key-header.jpg'}
              alt="GoBee · Tu viaje seguro y placentero"
              className="w-full h-full block object-fill"
            />
            {/* Saludo discreto según hora del sistema */}
            <div className="absolute top-2 right-2.5 z-10">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/90 backdrop-blur-xs border border-amber-300/80 text-[9px] font-black uppercase tracking-wider text-[#92400E] shadow-xs">
                {greetingBadge}
              </span>
            </div>
            {isDriver && (
              <div className="absolute bottom-2 left-2.5 z-10">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#111827]/90 border border-[#FDBE3B] text-[9.5px] font-black uppercase tracking-wider text-[#FDBE3B] shadow">
                  <Truck className="w-3 h-3" /> Portal Conductor
                </span>
              </div>
            )}
          </div>

          {/* Sección 2 (+20% altura): Fotografía / Banner Dinámico de Temporada */}
          <div className="relative w-full h-[21.5dvh] min-h-[144px] max-h-[194px] sm:h-[178px] overflow-hidden border-b border-amber-200/70">
            <img
              src={activeTheme.heroImageUrl || '/gobee/welcome/hero-andes.jpg'}
              alt={activeTheme.name || 'Temporada GoBee'}
              className="w-full h-full block object-fill"
            />
            {activeTheme.tagline &&
              activeTheme.tagline.trim().toLowerCase() !== 'tu viaje seguro y placentero' && (
                <div className="absolute bottom-1.5 inset-x-0 flex justify-center px-3 z-10">
                  <span className="px-3 py-0.5 rounded-full bg-[#111827]/80 backdrop-blur-xs text-[#FDBE3B] text-[10px] font-black tracking-wide shadow">
                    {activeTheme.tagline}
                  </span>
                </div>
              )}
          </div>
        </div>

        {/* ================================================================ */}
        {/* 2. CARRUSEL TIPO PERSIANA (TARJETAS UNIFORMES CON FONDO COLMENA) */}
        {/* ================================================================ */}
        <div className="px-4 pt-1.5 pb-0.5 shrink-0 flex flex-col">
          {/* Encabezado pill dorado dinámico */}
          <div className="flex items-center justify-center gap-2 mb-1.5">
            <span className="h-[2px] flex-1 bg-gradient-to-r from-transparent to-[#FDBE3B]" />
            <span
              className={`px-3.5 py-1 rounded-full text-[11px] font-black tracking-wide shadow-xs inline-flex items-center gap-1.5 transition-colors ${
                currentSlide?.kind === 'promo'
                  ? 'bg-[#111827] text-[#FDBE3B]'
                  : 'bg-[#FDBE3B] text-[#111827]'
              }`}
            >
              {currentSlide?.kind === 'promo' && <Gift className="w-3.5 h-3.5" />}
              <span>
                {currentSlide?.badge || (isDriver ? 'Socio Conductor GoBee' : 'Nuestros Servicios')}
              </span>
            </span>
            <span className="h-[2px] flex-1 bg-gradient-to-l from-transparent to-[#FDBE3B]" />
          </div>

          {/* Ventana del carrusel persiana (altura idéntica en todas las tarjetas) */}
          <div
            className="w-full overflow-hidden rounded-3xl"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div
              className="flex transition-transform duration-500 ease-out"
              style={{ transform: `translateX(-${activeIndex * 100}%)` }}
            >
              {slides.map((slide) => (
                <div key={slide.id} className="w-full shrink-0 px-0.5">
                  {slide.kind === 'service' ? (
                    <button
                      type="button"
                      onClick={() => onStartLogin(slide.modalidad)}
                      style={{
                        backgroundColor: '#FFF9E6',
                        backgroundImage: `radial-gradient(circle at 50% 42%, rgba(255,252,240,0.92) 0%, rgba(255,248,225,0.68) 55%, rgba(253,190,59,0.22) 100%), ${HONEYCOMB_LIGHT_BG}`,
                        backgroundSize: '100% 100%, 48px 42px',
                      }}
                      className="w-full h-[132px] sm:h-[152px] rounded-3xl border-2 border-[#FDBE3B]/55 hover:border-[#FDBE3B] px-3.5 py-2 shadow-sm flex flex-col justify-between text-left transition-all active:scale-[0.99] cursor-pointer relative overflow-hidden"
                    >
                      <div className="w-full h-[74px] sm:h-[88px] rounded-2xl flex items-center justify-center overflow-hidden">
                        <img
                          src={slide.imageSrc}
                          alt={slide.title}
                          className="max-h-full max-w-[82%] object-contain mix-blend-multiply drop-shadow-xs"
                        />
                      </div>

                      <div className="w-full flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <h2 className="font-display text-base sm:text-lg font-black text-[#111827] leading-tight truncate">
                            {slide.title}
                          </h2>
                          <p className="text-[11px] font-semibold text-[#52525B] mt-0.5 truncate">
                            {slide.subtitle}
                          </p>
                        </div>
                        <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#FDBE3B] text-[#111827] flex items-center justify-center shrink-0 shadow-sm">
                          <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.75]" />
                        </span>
                      </div>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartRegister(slide.modalidad)}
                      style={{
                        backgroundColor: '#0F172A',
                        backgroundImage: `radial-gradient(circle at 80% 18%, rgba(253,190,59,0.22) 0%, rgba(15,23,42,0.88) 65%), ${HONEYCOMB_DARK_BG}`,
                        backgroundSize: '100% 100%, 48px 42px',
                      }}
                      className="w-full h-[132px] sm:h-[152px] rounded-3xl border-2 border-[#FDBE3B] px-3.5 py-2.5 shadow-md text-left flex flex-col justify-between transition-all active:scale-[0.99] cursor-pointer relative overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FDBE3B]/20 border border-[#FDBE3B]/40 text-[#FDBE3B] text-[9px] font-black uppercase tracking-wider">
                          <Sparkles className="w-2.5 h-2.5" /> {slide.badge}
                        </span>
                        {slide.highlightValue && (
                          <span className="font-mono tabular-nums text-[11px] font-black px-2 py-0.5 rounded-lg bg-[#FDBE3B] text-[#111827]">
                            {slide.highlightValue}
                          </span>
                        )}
                      </div>

                      <div className="space-y-0.5 min-w-0">
                        <h2 className="font-display text-base sm:text-lg font-black text-white leading-tight truncate">
                          {slide.title}
                        </h2>
                        <p className="text-[10.5px] font-medium text-slate-300 leading-tight line-clamp-2">
                          {slide.subtitle}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-white/10">
                        <span className="text-[10.5px] font-black text-[#FDBE3B]">
                          Aprovechar promoción ahora
                        </span>
                        <span className="w-7 h-7 rounded-full bg-[#FDBE3B] text-[#111827] flex items-center justify-center shrink-0">
                          <ChevronRight className="w-4 h-4 stroke-[2.75]" />
                        </span>
                      </div>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Indicadores táctiles del carrusel */}
          <div className="flex items-center justify-center gap-1.5 mt-1.5">
            {slides.map((s, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Ver ${s.title}`}
                  onClick={() => {
                    setActiveIndex(idx);
                    setIsPaused(true);
                    setTimeout(() => setIsPaused(false), 3500);
                  }}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    active ? 'w-6 bg-[#FDBE3B]' : 'w-1.5 bg-amber-300/60 hover:bg-amber-400'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* ================================================================ */}
        {/* 3. BOTÓN INICIAR SESIÓN + REGISTRO + FRANJA PANAL DE COLMENA     */}
        {/* ================================================================ */}
        <div className="relative z-10 px-4 pt-1.5 pb-0.5 space-y-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onStartLogin()}
            className="w-full min-h-[44px] px-4 rounded-full bg-[#111827] hover:bg-[#1E293B] border-2 border-[#FDBE3B] text-white font-black text-[14.5px] shadow-lg shadow-amber-500/15 flex items-center justify-between transition-all active:scale-[0.98] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              <span className="w-6.5 h-6.5 rounded-full bg-white/10 flex items-center justify-center">
                {isDriver ? (
                  <Truck className="w-3.5 h-3.5 text-[#FDBE3B]" />
                ) : (
                  <User className="w-3.5 h-3.5 text-white" />
                )}
              </span>
              <span className="h-4 w-[1px] bg-white/25" />
              <span>{isDriver ? 'Iniciar Sesión Conductor' : 'Iniciar Sesión'}</span>
            </span>
            <ChevronRight className="w-5 h-5 text-[#FDBE3B]" />
          </button>

          <button
            type="button"
            onClick={() => onStartRegister()}
            className="w-full min-h-[26px] rounded-full text-[11.5px] font-extrabold text-[#52525B] hover:text-[#111827] transition-colors cursor-pointer"
          >
            {isDriver ? '¿Quieres conducir en GoBee?' : '¿Eres nuevo en GoBee?'}{' '}
            <span className="text-[#B45309] underline underline-offset-2">
              {isDriver ? 'Regístrate como Conductor' : 'Crear Cuenta Gratis'}
            </span>
          </button>
        </div>

        {/* Franja inferior visible de Panal de Colmena + Estela Abejita GoBee */}
        <div className="relative w-full flex-1 min-h-[34px] sm:h-[48px] overflow-hidden pointer-events-none mt-auto">
          <svg
            aria-hidden="true"
            viewBox="0 0 210 80"
            className="absolute bottom-0 left-0 w-36 h-12"
          >
            <polygon points="22,6 42,17 42,39 22,50 2,39 2,17" fill="#FDBE3B" stroke="#FFFDF7" strokeWidth="2.5" />
            <polygon points="64,6 84,17 84,39 64,50 44,39 44,17" fill="#F59E0B" opacity="0.88" stroke="#FFFDF7" strokeWidth="2.5" />
            <polygon points="43,41 63,52 63,74 43,85 23,74 23,52" fill="#FBBF24" stroke="#FFFDF7" strokeWidth="2.5" />
            <polygon points="85,41 105,52 105,74 85,85 65,74 65,52" fill="#FCD34D" opacity="0.85" stroke="#FFFDF7" strokeWidth="2.5" />
            <polygon points="127,41 147,52 147,74 127,85 107,74 107,52" fill="#FDE68A" opacity="0.7" stroke="#FFFDF7" strokeWidth="2.5" />
            <polygon points="1,41 21,52 21,74 1,85 -19,74 -19,52" fill="#F59E0B" stroke="#FFFDF7" strokeWidth="2.5" />
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 220 56"
            className="absolute bottom-0.5 right-3 w-36 h-10"
          >
            <path
              d="M8 46 Q 92 14, 168 32"
              fill="none"
              stroke="#F59E0B"
              strokeOpacity="0.65"
              strokeWidth="2"
              strokeDasharray="5 5"
              strokeLinecap="round"
            />
            <g transform="translate(172, 12) scale(0.85)">
              <ellipse cx="14" cy="10" rx="6" ry="9" fill="#FFFFFF" stroke="#111827" strokeWidth="1.8" transform="rotate(-22 14 10)" />
              <ellipse cx="21" cy="9" rx="5.5" ry="8.5" fill="#FFFFFF" stroke="#111827" strokeWidth="1.8" transform="rotate(14 21 9)" />
              <ellipse cx="19" cy="20" rx="12" ry="9" fill="#FDBE3B" stroke="#111827" strokeWidth="2" />
              <path d="M14 12 C 12 17, 12 23, 14 28" stroke="#111827" strokeWidth="2.4" fill="none" />
              <path d="M20 11 C 18 17, 18 23, 20 29" stroke="#111827" strokeWidth="2.4" fill="none" />
              <circle cx="26.5" cy="18.5" r="1.5" fill="#111827" />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
