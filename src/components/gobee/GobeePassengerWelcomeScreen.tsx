'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Gift, Sparkles, User } from 'lucide-react';
import type { EffectiveGobeePromotionsSnapshot } from '@/lib/gobee/gobeePromotionsCatalog';
import {
  DEFAULT_GOBEE_WELCOME_THEME_CONFIG,
  type GobeeSeasonalThemeItem,
  type GobeeWelcomeThemeConfig,
} from '@/app/api/gobee/welcome-theme/route';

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
  greetingBadge: string;
  effectivePromos: EffectiveGobeePromotionsSnapshot;
  onStartLogin: (preselectedModalidad?: 'viajes' | 'mandaditos' | 'fletes' | 'renta') => void;
  onStartRegister: (preselectedModalidad?: 'viajes' | 'mandaditos' | 'fletes' | 'renta') => void;
}

export function GobeePassengerWelcomeScreen({
  greetingBadge,
  effectivePromos,
  onStartLogin,
  onStartRegister,
}: GobeePassengerWelcomeScreenProps) {
  const [themeConfig, setThemeConfig] = useState<GobeeWelcomeThemeConfig>(
    DEFAULT_GOBEE_WELCOME_THEME_CONFIG
  );
  const [activeTheme, setActiveTheme] = useState<GobeeSeasonalThemeItem>(
    DEFAULT_GOBEE_WELCOME_THEME_CONFIG.themes[0]
  );

  // Cargar configuración dinámica de portada por temporada desde /admin/fletes -> Portada & Temporadas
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
        title: effectivePromos.firstRechargeCampaignTitle || `Bono +${effectivePromos.firstRechargePct}% 1ra Recarga`,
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
  }, [effectivePromos, themeConfig.serviceImages]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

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
    <div className="min-h-[100dvh] w-full bg-gradient-to-b from-[#FFFDF7] via-[#FFFDF7] to-[#FFF6D6] text-[#111827] flex flex-col items-center justify-center sm:py-6">
      <div className="w-full max-w-[430px] min-h-[100dvh] sm:min-h-0 sm:rounded-[36px] sm:shadow-2xl sm:border sm:border-amber-200/80 bg-[#FFFDF7] flex flex-col justify-between overflow-hidden relative">
        {/* ================================================================ */}
        {/* 1. HERO SUPERIOR: CIELO ANDINO + LOGO GOBEE + ABEJA + CIUDAD     */}
        {/* ================================================================ */}
        <div className="relative w-full pt-4 pb-0 overflow-hidden bg-gradient-to-b from-[#E0F2FE] via-[#F0F9FF] to-[#FFFDF7]">
          {/* Panal decorativo superior izquierdo */}
          <svg
            aria-hidden="true"
            viewBox="0 0 120 90"
            className="absolute -top-3 -left-3 w-28 h-20 text-[#FDBE3B] opacity-90 pointer-events-none"
          >
            <polygon points="22,2 40,12 40,32 22,42 4,32 4,12" fill="currentColor" stroke="#FFFDF7" strokeWidth="2.5" />
            <polygon points="60,2 78,12 78,32 60,42 42,32 42,12" fill="#F59E0B" opacity="0.85" stroke="#FFFDF7" strokeWidth="2.5" />
            <polygon points="41,34 59,44 59,64 41,74 23,64 23,44" fill="#FCD34D" opacity="0.75" stroke="#FFFDF7" strokeWidth="2.5" />
          </svg>

          {/* Saludo discreto superior derecho */}
          <div className="relative z-10 flex justify-end px-4">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/85 backdrop-blur-xs border border-amber-200/80 text-[10px] font-black uppercase tracking-wider text-[#92400E] shadow-xs">
              {greetingBadge}
            </span>
          </div>

          {/* Abeja + Marca GOBEE + Eslogan */}
          <div className="relative z-10 flex flex-col items-center text-center px-5 pt-1 pb-2">
            {/* Abejita amigable con estela punteada */}
            <div className="flex items-center justify-center gap-1 mb-0.5">
              <svg viewBox="0 0 140 38" className="w-36 h-9 overflow-visible" aria-hidden="true">
                <path
                  d="M12 30 Q 48 6, 86 18"
                  fill="none"
                  stroke="#111827"
                  strokeWidth="2.2"
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
                <g transform="translate(88, 2)">
                  <ellipse cx="14" cy="10" rx="7" ry="10" fill="#FFFFFF" stroke="#111827" strokeWidth="1.8" transform="rotate(-22 14 10)" />
                  <ellipse cx="22" cy="9" rx="6" ry="9" fill="#FFFFFF" stroke="#111827" strokeWidth="1.8" transform="rotate(14 22 9)" />
                  <ellipse cx="20" cy="21" rx="13" ry="10" fill="#FDBE3B" stroke="#111827" strokeWidth="2" />
                  <path d="M15 12 C 13 18, 13 24, 15 30" stroke="#111827" strokeWidth="2.6" fill="none" />
                  <path d="M21 11 C 19 18, 19 24, 21 31" stroke="#111827" strokeWidth="2.6" fill="none" />
                  <circle cx="28" cy="19" r="1.6" fill="#111827" />
                  <path d="M26 24 Q 29 26, 31 23" stroke="#111827" strokeWidth="1.6" fill="none" strokeLinecap="round" />
                </g>
              </svg>
            </div>

            {/* Wordmark GOBEE con medio hexágono dorado */}
            <div className="inline-flex items-center gap-1">
              <span className="inline-flex items-center font-display text-[42px] sm:text-[46px] font-black tracking-tight leading-none">
                <span className="inline-block w-3.5 h-10 border-l-[4px] border-t-[4px] border-b-[4px] border-[#FDBE3B] rounded-l-lg mr-1.5" />
                <span className="text-[#111827]">GO</span>
                <span className="text-[#FDBE3B]">BEE</span>
              </span>
            </div>

            <p className="text-sm font-extrabold italic text-[#1E293B] mt-1">
              {activeTheme.tagline || 'Tu viaje seguro y placentero'}
            </p>
            <div className="w-36 h-1 rounded-full bg-gradient-to-r from-transparent via-[#FDBE3B] to-transparent mt-1" />
          </div>

          {/* Fondo Dinámico por Temporada (configurable desde /admin/fletes -> Portada & Temporadas) */}
          <div className="relative w-full h-36 sm:h-40 mt-1 overflow-hidden">
            <img
              src={activeTheme.heroImageUrl || '/gobee/welcome/hero-andes.jpg'}
              alt={activeTheme.name || 'Portada GoBee'}
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-[#F0F9FF] to-transparent" />
            <svg
              viewBox="0 0 430 34"
              preserveAspectRatio="none"
              className="absolute bottom-0 inset-x-0 w-full h-7 text-[#FFFDF7]"
              aria-hidden="true"
            >
              <path d="M0,26 Q215,-6 430,26 L430,34 L0,34 Z" fill="currentColor" />
            </svg>
          </div>
        </div>

        {/* ================================================================ */}
        {/* 2. CARRUSEL TIPO PERSIANA (DERECHA → IZQUIERDA · CADA 2 SEG)     */}
        {/* ================================================================ */}
        <div className="px-5 pt-1 pb-2 flex-1 flex flex-col justify-center">
          {/* Encabezado pill dorado dinámico */}
          <div className="flex items-center justify-center gap-2 mb-3">
            <span className="h-[2px] flex-1 bg-gradient-to-r from-transparent to-[#FDBE3B]" />
            <span
              className={`px-4 py-1.5 rounded-full text-xs font-black tracking-wide shadow-xs inline-flex items-center gap-1.5 transition-colors ${
                currentSlide?.kind === 'promo'
                  ? 'bg-[#111827] text-[#FDBE3B]'
                  : 'bg-[#FDBE3B] text-[#111827]'
              }`}
            >
              {currentSlide?.kind === 'promo' && <Gift className="w-3.5 h-3.5" />}
              <span>{currentSlide?.badge || 'Nuestros Servicios'}</span>
            </span>
            <span className="h-[2px] flex-1 bg-gradient-to-l from-transparent to-[#FDBE3B]" />
          </div>

          {/* Ventana del carrusel persiana */}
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
                      className="w-full rounded-3xl border-2 border-[#FDBE3B]/55 hover:border-[#FDBE3B] p-4 shadow-sm flex flex-col items-center text-left transition-all active:scale-[0.99] cursor-pointer relative overflow-hidden"
                    >
                      <div className="w-full h-32 sm:h-36 rounded-2xl flex items-center justify-center overflow-hidden">
                        <img
                          src={slide.imageSrc}
                          alt={slide.title}
                          className="max-h-full max-w-[86%] object-contain mix-blend-multiply drop-shadow-xs"
                        />
                      </div>

                      <div className="w-full mt-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="font-display text-xl font-black text-[#111827] leading-tight truncate">
                            {slide.title}
                          </h2>
                          <p className="text-xs font-semibold text-[#52525B] mt-0.5 truncate">
                            {slide.subtitle}
                          </p>
                        </div>
                        <span className="w-10 h-10 rounded-full bg-[#FDBE3B] text-[#111827] flex items-center justify-center shrink-0 shadow-sm">
                          <ChevronRight className="w-5 h-5 stroke-[2.75]" />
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
                      className="w-full rounded-3xl border-2 border-[#FDBE3B] p-5 shadow-md text-left flex flex-col justify-between min-h-[214px] sm:min-h-[228px] transition-all active:scale-[0.99] cursor-pointer relative overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B]/20 border border-[#FDBE3B]/40 text-[#FDBE3B] text-[10px] font-black uppercase tracking-wider">
                          <Sparkles className="w-3 h-3" /> {slide.badge}
                        </span>
                        {slide.highlightValue && (
                          <span className="font-mono tabular-nums text-base font-black px-3 py-1 rounded-xl bg-[#FDBE3B] text-[#111827]">
                            {slide.highlightValue}
                          </span>
                        )}
                      </div>

                      <div className="my-3 space-y-1.5">
                        <h2 className="font-display text-2xl font-black text-white leading-tight">
                          {slide.title}
                        </h2>
                        <p className="text-xs font-medium text-slate-300 leading-relaxed">
                          {slide.subtitle}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-white/10">
                        <span className="text-xs font-black text-[#FDBE3B]">
                          Aprovechar promoción ahora
                        </span>
                        <span className="w-9 h-9 rounded-full bg-[#FDBE3B] text-[#111827] flex items-center justify-center shrink-0">
                          <ChevronRight className="w-5 h-5 stroke-[2.75]" />
                        </span>
                      </div>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Indicadores táctiles del carrusel */}
          <div className="flex items-center justify-center gap-1.5 mt-3">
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
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    active ? 'w-7 bg-[#FDBE3B]' : 'w-2 bg-amber-300/60 hover:bg-amber-400'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* ================================================================ */}
        {/* 3. BOTÓN PRINCIPAL INICIAR SESIÓN + CREAR CUENTA + PANAL INFERIOR */}
        {/* ================================================================ */}
        <div className="relative px-5 pt-2 pb-6 space-y-2.5">
          <button
            type="button"
            onClick={() => onStartLogin()}
            className="w-full min-h-[54px] px-5 rounded-full bg-[#111827] hover:bg-[#1E293B] border-2 border-[#FDBE3B] text-white font-black text-base shadow-lg shadow-amber-500/15 flex items-center justify-between transition-all active:scale-[0.98] cursor-pointer"
          >
            <span className="inline-flex items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
                <User className="w-4 h-4 text-white" />
              </span>
              <span className="h-5 w-[1px] bg-white/25" />
              <span>Iniciar Sesión</span>
            </span>
            <ChevronRight className="w-5 h-5 text-[#FDBE3B]" />
          </button>

          <button
            type="button"
            onClick={() => onStartRegister()}
            className="w-full min-h-[42px] rounded-full text-xs font-extrabold text-[#52525B] hover:text-[#111827] transition-colors cursor-pointer"
          >
            ¿Eres nuevo en GoBee?{' '}
            <span className="text-[#B45309] underline underline-offset-2">
              Crear Cuenta Gratis
            </span>
          </button>

          {/* Decoración inferior izquierda panal */}
          <svg
            aria-hidden="true"
            viewBox="0 0 120 50"
            className="absolute bottom-0 left-0 w-24 h-10 text-[#FDBE3B] opacity-55 pointer-events-none"
          >
            <polygon points="18,10 34,20 34,38 18,48 2,38 2,20" fill="currentColor" />
            <polygon points="54,18 70,28 70,46 54,56 38,46 38,28" fill="#F59E0B" opacity="0.7" />
          </svg>
        </div>
      </div>
    </div>
  );
}
