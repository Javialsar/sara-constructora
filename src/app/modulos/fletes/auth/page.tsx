'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertOctagon,
  ArrowLeft,
  Car,
  CheckCircle2,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MoonStar,
  Phone,
  Radio,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  Truck,
  User,
  Wallet,
  Zap,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  type FletesAuthRole,
  type GobeePendingRideSnapshot,
  isTransportistaFromMetadata,
  readGobeePendingRide,
  resolveInitialAuthRole,
  resolvePostAuthRedirect,
  setStoredFletesPerfil,
} from '@/lib/fletes/profilePreference';
import { getPublicEffectiveGobeePromotionsAction } from '@/app/actions/gobeePromotionsActions';
import {
  DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
  calculateBonusForRechargeAmount,
  resolveEffectiveGobeePromotions,
  type EffectiveGobeePromotionsSnapshot,
} from '@/lib/gobee/gobeePromotionsCatalog';
import { GOBEE_BRAND } from '@/lib/gobee/gobeeTypes';
import { GobeeHexLogo } from '@/components/gobee/GobeeHexLogo';
import { GobeePassengerWelcomeScreen } from '@/components/gobee/GobeePassengerWelcomeScreen';
import {
  DRIVER_VEHICLE_CATALOG,
  getAllowedModalidadesForVehicle,
} from '@/lib/fletes/vehicleTaxonomy';
import type { GobeeConfiguredVehicleType } from '@/app/api/gobee/vehicle-types/route';
import { speakGobeeText, unlockGobeeSpeech } from '@/components/gobee/WelcomeVoiceGreeting';

const AUTOFILL_DARK_CLASS =
  '[&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_#090f1d] [&:-webkit-autofill]:[-webkit-text-fill-color:#f8fafc] [&:-webkit-autofill]:caret-white';

type TimePeriod = 'morning' | 'afternoon' | 'night';

interface GreetingTheme {
  period: TimePeriod;
  badge: string;
  clientTitle: string;
  driverTitle: string;
  clientSub: string;
  driverSub: string;
  topGlow: string;
  bottomGlow: string;
}

function getGreetingByHour(hour: number): GreetingTheme {
  if (hour >= 5 && hour < 12) {
    return {
      period: 'morning',
      badge: 'BUENOS DÍAS · ECUADOR',
      clientTitle: '¡Buenos días! ¿A dónde arrancamos hoy?',
      driverTitle: '¡Buenos días, socio! Ruta activa para facturar.',
      clientSub:
        'Inicia sesión o regístrate en segundos para pedir viajes, mandaditos, fletes o renta.',
      driverSub: 'Conéctate a tu cabina para recibir viajes, encomiendas y fletes cercanos.',
      topGlow: 'bg-[#FDBE3B]/25',
      bottomGlow: 'bg-amber-500/15',
    };
  }
  if (hour >= 12 && hour < 18) {
    return {
      period: 'afternoon',
      badge: 'BUENAS TARDES · RUTA EN VIVO',
      clientTitle: '¡Buenas tardes! Tu ciudad en movimiento.',
      driverTitle: '¡Buenas tardes! Alta demanda en tu zona.',
      clientSub: 'Tarifa clara en dólares, placa verificada y seguimiento GPS en tiempo real.',
      driverSub: 'Alterna entre viajes, mandaditos y fletes sin tiempos muertos.',
      topGlow: 'bg-amber-500/22',
      bottomGlow: 'bg-emerald-500/14',
    };
  }
  return {
    period: 'night',
    badge: 'BUENAS NOCHES · MONITOREO SOS 24/7',
    clientTitle: '¡Buenas noches! Viaja seguro y monitoreado.',
    driverTitle: '¡Buenas noches! Radar GPS y SOS 24/7 activos.',
    clientSub: 'Comparte tu ruta en vivo por WhatsApp y viaja con conductores verificados.',
    driverSub: 'Recibe solicitudes verificadas con alerta de voz y cobro directo garantizado.',
    topGlow: 'bg-[#FDBE3B]/18',
    bottomGlow: 'bg-sky-500/15',
  };
}

function GobeeAuthForm() {
  const searchParams = useSearchParams();
  const rolQuery = searchParams.get('rol') ?? searchParams.get('role');
  const appQuery = (searchParams.get('app') ?? '').trim().toLowerCase();
  const modoQuery = searchParams.get('modo') ?? searchParams.get('mode');
  const redirectToQuery =
    searchParams.get('next') ??
    searchParams.get('redirectTo') ??
    searchParams.get('redirect');
  const intentQuery = (searchParams.get('intent') ?? '').trim().toLowerCase();
  const switchAccount = searchParams.get('switchAccount') === '1';

  const isRideIntent = intentQuery === 'iniciar_viaje' || intentQuery === 'pedir_viaje';
  const normalizedAppRole =
    appQuery === 'conductor' || appQuery === 'driver'
      ? 'conductor'
      : appQuery === 'pasajero' || appQuery === 'cliente'
        ? 'cliente'
        : null;

  const isRoleLocked = searchParams.get('showRoleSwitch') !== '1';

  const initialRole = resolveInitialAuthRole(normalizedAppRole ?? rolQuery, {
    intent: intentQuery,
    redirectTo: redirectToQuery,
  });

  const [isLogin, setIsLogin] = useState(
    modoQuery !== 'registro' && modoQuery !== 'register'
  );
  const [showWelcomeCover, setShowWelcomeCover] = useState<boolean>(
    () => !switchAccount && initialRole !== 'transportista' && modoQuery !== 'registro' && modoQuery !== 'register'
  );
  const [selectedModalidadFromCover, setSelectedModalidadFromCover] = useState<
    'viajes' | 'mandaditos' | 'fletes' | 'renta' | null
  >(null);
  const [userRoleOverride, setUserRoleOverride] = useState<FletesAuthRole | null>(null);
  const userRole: FletesAuthRole = userRoleOverride ?? initialRole;

  // Promociones dinámicas GoBee (inicialización instantánea con reglas base para cero parpadeo)
  const [effectivePromos, setEffectivePromos] = useState<EffectiveGobeePromotionsSnapshot>(() =>
    resolveEffectiveGobeePromotions(DEFAULT_GOBEE_BASE_PROMOS_CONFIG, [])
  );
  const [selectedRechargeUSD, setSelectedRechargeUSD] = useState<number>(10);
  const [pendingRide, setPendingRide] = useState<GobeePendingRideSnapshot | null>(null);

  // Reloj y saludo contextual del dispositivo
  const [currentHour, setCurrentHour] = useState<number>(12);
  const [clockLabel, setClockLabel] = useState<string>('');
  const [checkingExistingSession, setCheckingExistingSession] = useState(!switchAccount);
  const [returningUserSplash, setReturningUserSplash] = useState<{
    name: string;
    destination: string;
    isDriver: boolean;
  } | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [placa, setPlaca] = useState('');
  const [vehicleCatalog, setVehicleCatalog] = useState<
    Array<{
      id: string;
      label: string;
      licenciaAnt: string;
      allowedModalidades: Array<'viajes' | 'mandaditos' | 'fletes' | 'renta'>;
    }>
  >(() =>
    DRIVER_VEHICLE_CATALOG.map((v) => ({
      id: v.id,
      label: v.label,
      licenciaAnt: v.licenciaAnt,
      allowedModalidades: [...v.allowedModalidades],
    }))
  );
  const [vehicleCategory, setVehicleCategory] = useState<string>('AUTO_SEDAN');
  const [serviciosHabilitados, setServiciosHabilitados] = useState<string[]>([
    'viajes',
    'mandaditos',
    'renta',
  ]);

  const getAllowedForSelectedVehicle = (catId: string) => {
    const found = vehicleCatalog.find((v) => v.id === catId);
    if (found && found.allowedModalidades.length > 0) return found.allowedModalidades;
    return getAllowedModalidadesForVehicle(catId);
  };
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supabase = createClient();
  const isDriverMode = userRole === 'transportista';

  const effectiveRedirectTarget =
    selectedModalidadFromCover
      ? `/modulos/fletes?tab=${selectedModalidadFromCover}`
      : redirectToQuery || (isRideIntent && !isDriverMode ? '/modulos/fletes' : null);

  // Sincronizar modo cuando cambia el parámetro de búsqueda
  useEffect(() => {
    if (modoQuery === 'registro' || modoQuery === 'register') {
      setIsLogin(false);
    } else if (modoQuery === 'login' || modoQuery === 'ingresar') {
      setIsLogin(true);
    }
  }, [modoQuery]);

  // Cargar ruta cotizada pendiente (si el pasajero viene desde el cotizador o mapa)
  // y promociones vigentes reales desde el catálogo administrativo
  useEffect(() => {
    const savedRide = readGobeePendingRide();
    if (savedRide) {
      setPendingRide(savedRide);
    }

    let active = true;
    getPublicEffectiveGobeePromotionsAction()
      .then((snapshot) => {
        if (!active || !snapshot) return;
        setEffectivePromos(snapshot);
        if (
          Array.isArray(snapshot.rechargeAmountsUSD) &&
          snapshot.rechargeAmountsUSD.length > 0
        ) {
          setSelectedRechargeUSD((prev) =>
            snapshot.rechargeAmountsUSD.includes(prev)
              ? prev
              : snapshot.rechargeAmountsUSD[1] ?? snapshot.rechargeAmountsUSD[0]
          );
        }
      })
      .catch(() => {
        // Mantiene valores base determinísticos sin interrumpir UX
      });

    // Cargar catálogo vivo de tipos de vehículos configurados en /admin/fletes
    fetch('/api/gobee/vehicle-types', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { vehicleTypes?: GobeeConfiguredVehicleType[] } | null) => {
        if (!active || !data?.vehicleTypes || data.vehicleTypes.length === 0) return;
        const mapped = data.vehicleTypes
          .filter((v) => v.active !== false)
          .map((v) => ({
            id: v.id,
            label: v.label,
            licenciaAnt: v.licenciaAnt || 'Licencia B',
            allowedModalidades: v.allowedModalidades,
          }));
        if (mapped.length > 0) {
          setVehicleCatalog(mapped);
          setVehicleCategory((prev) => {
            const exists = mapped.find((m) => m.id === prev);
            const target = exists ?? mapped[0];
            setServiciosHabilitados([...target.allowedModalidades]);
            return target.id;
          });
        }
      })
      .catch(() => {
        // Mantiene catálogo base local si falla la red
      });

    return () => {
      active = false;
    };
  }, []);

  // Sincronizar hora local del sistema para el saludo vivo
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentHour(now.getHours());
      setClockLabel(
        now.toLocaleTimeString('es-EC', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      );
    };
    updateClock();
    const interval = setInterval(updateClock, 30000);
    return () => clearInterval(interval);
  }, []);

  const greeting = useMemo(() => getGreetingByHour(currentHour), [currentHour]);

  const selectedBonusDetail = useMemo(
    () =>
      calculateBonusForRechargeAmount({
        amountUSD: selectedRechargeUSD,
        isFirstRecharge: true,
        effective: effectivePromos,
      }),
    [selectedRechargeUSD, effectivePromos]
  );

  const navigateWithFreshSession = (destination: string) => {
    if (typeof window !== 'undefined') {
      window.location.assign(destination);
    }
  };

  // Reingreso Mágico: si el cliente o conductor YA tiene sesión iniciada en el dispositivo,
  // saludarlo por su nombre según la hora y llevarlo directo a su destino o viaje pendiente.
  useEffect(() => {
    if (switchAccount) {
      setCheckingExistingSession(false);
      return;
    }

    let cancelled = false;
    let redirectTimer: ReturnType<typeof setTimeout> | null = null;

    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (cancelled) return;

        if (user) {
          const appMeta = (user.app_metadata || {}) as Record<string, unknown>;
          const userMeta = (user.user_metadata || {}) as Record<string, unknown>;
          if (typeof userMeta.avatar_url === 'string' && userMeta.avatar_url.startsWith('data:')) {
            await supabase.auth.updateUser({ data: { avatar_url: null } }).catch(() => {});
          }
          const isDriver = isTransportistaFromMetadata(appMeta, userMeta);
          const rawName =
            String(userMeta.full_name || userMeta.nombre || '').trim() ||
            (user.email ? user.email.split('@')[0] : 'Bienvenido');
          const firstName = rawName.split(' ')[0];
          const destination = resolvePostAuthRedirect(effectiveRedirectTarget, isDriver);

          setReturningUserSplash({
            name: firstName,
            destination,
            isDriver: isDriver && !isRideIntent,
          });
          setCheckingExistingSession(false);

          // Reproducir audio de bienvenida personalizado (si el navegador bloquea autoplay, se desbloquea al primer toque)
          const driverMode = isDriver && !isRideIntent;
          const isFem = isLikelyFemaleName(firstName);
          const sal = getTimeSalutation();
          const splashPhrase = driverMode
            ? `¡${sal}, ${firstName}! Bienvenido a GoBee. Hoy será nuestro mejor día, muchos éxitos en tu ruta.`
            : `¡${sal}, ${firstName}! ${isFem ? 'Bienvenida' : 'Bienvenido'} a GoBee, el mejor servicio de viajes. Siéntete ${isFem ? 'segura' : 'seguro'} en todo momento.`;

          speakGobeeText(splashPhrase, false);

          const unlockOnTap = () => {
            speakGobeeText(splashPhrase, false);
          };
          window.addEventListener('pointerdown', unlockOnTap, { once: true });

          redirectTimer = setTimeout(() => {
            window.removeEventListener('pointerdown', unlockOnTap);
            if (!cancelled) {
              navigateWithFreshSession(destination);
            }
          }, 3600);
          return;
        }
      } catch {
        // Si no hay sesión válida, mostrar bienvenida interactiva de autenticación
      } finally {
        if (!cancelled) setCheckingExistingSession(false);
      }
    })();

    return () => {
      cancelled = true;
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [effectiveRedirectTarget, isRideIntent, supabase, switchAccount]);

  const handleRoleSwitch = (nextRole: FletesAuthRole) => {
    setUserRoleOverride(nextRole);
    setStoredFletesPerfil(nextRole === 'transportista' ? 'conductor' : 'cliente');
    setError(null);
  };

  const toggleServicioRegistro = (srv: string) => {
    setServiciosHabilitados((prev) => {
      if (prev.includes(srv)) {
        if (prev.length === 1) return prev;
        return prev.filter((s) => s !== srv);
      }
      return [...prev, srv];
    });
  };

  const handleSwitchAccount = async () => {
    await supabase.auth.signOut();
    setReturningUserSplash(null);
  };

  const isLikelyFemaleName = (firstName: string): boolean => {
    const lower = firstName.trim().toLowerCase();
    if (!lower) return false;
    const maleExceptions = new Set(['borja', 'luca', 'bautista', 'joshua', 'noa', 'ezra']);
    if (maleExceptions.has(lower)) return false;
    return lower.endsWith('a');
  };

  const getTimeSalutation = () =>
    greeting.period === 'morning'
      ? 'Buenos días'
      : greeting.period === 'afternoon'
        ? 'Buenas tardes'
        : 'Buenas noches';

  const triggerWelcomeAndRedirect = (
    firstName: string,
    destination: string,
    isDriver: boolean
  ) => {
    const cleanName = firstName.trim() || (isDriver ? 'Socio' : 'Pasajero');
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        isDriver ? 'gobee_welcome_spoken_DRIVER' : 'gobee_welcome_spoken_PASSENGER',
        '1'
      );
    }

    const salutation = getTimeSalutation();
    const female = isLikelyFemaleName(cleanName);
    const voiceMsg = isDriver
      ? `Hola ${cleanName}, bienvenido a GoBee, hoy será nuestro mejor día, muchos éxitos.`
      : `${salutation} ${cleanName}, ${female ? 'bienvenida' : 'bienvenido'} a GoBee, el mejor servicio de viajes, siéntete ${female ? 'segura' : 'seguro'}.`;

    setReturningUserSplash({
      name: cleanName,
      destination,
      isDriver,
    });

    let navigated = false;
    let minDelayElapsed = false;
    let speechFinished = false;

    const tryNavigate = () => {
      if (navigated || !minDelayElapsed || !speechFinished) return;
      navigated = true;
      navigateWithFreshSession(destination);
    };

    // Permanece al menos 4.0 segundos y espera a que termine el saludo completo (tope máximo 8.0 s)
    setTimeout(() => {
      minDelayElapsed = true;
      tryNavigate();
    }, 4000);

    setTimeout(() => {
      if (!navigated) {
        navigated = true;
        navigateWithFreshSession(destination);
      }
    }, 8000);

    speakGobeeText(voiceMsg, false, () => {
      speechFinished = true;
      tryNavigate();
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockGobeeSpeech();
    setError(null);
    setLoading(true);

    try {
      if (isLogin) {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          throw new Error(
            signInError.message === 'Invalid login credentials'
              ? 'Correo o contraseña incorrectos. Verifica tus datos o crea tu cuenta gratis.'
              : signInError.message
          );
        }

        const appMeta = data.user?.app_metadata as Record<string, unknown> | undefined;
        const userMeta = data.user?.user_metadata as Record<string, unknown> | undefined;

        if (typeof userMeta?.avatar_url === 'string' && userMeta.avatar_url.startsWith('data:')) {
          await supabase.auth.updateUser({ data: { avatar_url: null } }).catch(() => {});
        }

        const explicitClientRole =
          String(appMeta?.role || userMeta?.role || '').toLowerCase() === 'cliente_fletes';

        const isTransportista =
          isTransportistaFromMetadata(appMeta, userMeta) ||
          (isDriverMode && !explicitClientRole);

        setStoredFletesPerfil(!isDriverMode ? 'cliente' : isTransportista ? 'conductor' : 'cliente');
        const destination = resolvePostAuthRedirect(effectiveRedirectTarget, isTransportista);
        const rawName =
          String(userMeta?.full_name || userMeta?.nombre || '').trim() ||
          (data.user?.email ? data.user.email.split('@')[0] : 'Viajero');
        const firstName = rawName.split(' ')[0];
        triggerWelcomeAndRedirect(firstName, destination, isTransportista && !isRideIntent);
      } else {
        if (isDriverMode && (!nombre.trim() || !placa.trim())) {
          throw new Error('Ingresa tu nombre completo y la placa de tu vehículo.');
        }
        if (!isDriverMode && !nombre.trim()) {
          throw new Error('Ingresa tu nombre completo para crear tu cuenta.');
        }

        const response = await fetch('/api/auth/register-fletes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim(),
            password,
            nombre: nombre.trim(),
            telefono: telefono.trim() || '0990000000',
            userRole,
            placa: placa.trim().toUpperCase(),
            vehicleCategory: isDriverMode ? vehicleCategory : undefined,
            serviciosHabilitados: isDriverMode ? serviciosHabilitados : undefined,
          }),
        });

        const resData = await response.json();
        if (!response.ok || !resData.success) {
          throw new Error(resData.error || 'No se pudo crear la cuenta.');
        }

        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;

        const isTransportista =
          isTransportistaFromMetadata(
            signInData.user?.app_metadata as Record<string, unknown> | undefined,
            signInData.user?.user_metadata as Record<string, unknown> | undefined
          ) || isDriverMode;

        setStoredFletesPerfil(!isDriverMode ? 'cliente' : isTransportista ? 'conductor' : 'cliente');
        const destination = resolvePostAuthRedirect(effectiveRedirectTarget, isTransportista);
        const firstName = nombre.trim().split(' ')[0] || 'Viajero';
        triggerWelcomeAndRedirect(firstName, destination, isTransportista && !isRideIntent);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error de autenticación';
      setError(message);
      setLoading(false);
    }
  };

  const PeriodIcon =
    greeting.period === 'morning' ? Sunrise : greeting.period === 'afternoon' ? Sun : MoonStar;

  // Pantalla de Bienvenida Honeycomb Premium después de autenticar
  if (returningUserSplash) {
    const salutation = getTimeSalutation();
    const female = isLikelyFemaleName(returningUserSplash.name);

    return (
      <main className="relative min-h-dvh bg-[#070B14] text-white flex flex-col items-center justify-center px-5 text-center overflow-hidden">
        {/* Trama Honeycomb sutil */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 600"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.06]"
        >
          <defs>
            <pattern id="authSplashHex" width="52" height="90" patternUnits="userSpaceOnUse">
              <path
                d="M26 0L52 15V45L26 60L0 45V15L26 0ZM26 60V90"
                fill="none"
                stroke="#FDBE3B"
                strokeWidth="1.4"
              />
            </pattern>
          </defs>
          <rect width="600" height="600" fill="url(#authSplashHex)" />
        </svg>

        <div
          className={`pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full blur-3xl ${greeting.topGlow}`}
        />
        <div
          className={`pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full blur-3xl ${greeting.bottomGlow}`}
        />

        <div className="relative z-10 max-w-md w-full rounded-3xl bg-[#0B1120]/90 backdrop-blur-xl border border-[#FDBE3B]/30 shadow-[0_24px_80px_rgba(0,0,0,0.65)] p-7 sm:p-8 space-y-6">
          <div className="mx-auto flex justify-center">
            <div className="relative">
              <div className="absolute -inset-3 rounded-full bg-[#FDBE3B]/20 blur-xl animate-pulse" />
              <GobeeHexLogo size="lg" className="relative" />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#FDBE3B]/15 border border-[#FDBE3B]/35 text-[11px] font-mono tabular-nums font-black text-[#FDBE3B]">
              <PeriodIcon className="w-3.5 h-3.5" />
              <span>
                {clockLabel ? `${clockLabel} · ` : ''}
                {returningUserSplash.isDriver ? 'CABINA VERIFICADA' : 'SESIÓN VERIFICADA'}
              </span>
            </div>

            {returningUserSplash.isDriver ? (
              <>
                <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
                  ¡{salutation}, <span className="text-[#FDBE3B]">{returningUserSplash.name}</span>!
                </h1>
                <p className="text-base font-extrabold text-[#FDBE3B]/95">
                  Bienvenido a GoBee Conductor
                </p>
                <p className="text-sm sm:text-base font-medium text-slate-200 leading-relaxed">
                  Hoy será nuestro mejor día. <span className="text-emerald-400 font-bold">¡Muchos éxitos en tu ruta!</span>
                </p>
              </>
            ) : (
              <>
                <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
                  ¡{salutation}, <span className="text-[#FDBE3B]">{returningUserSplash.name}</span>!
                </h1>
                <p className="text-base font-extrabold text-[#FDBE3B]/95">
                  {female ? 'Bienvenida' : 'Bienvenido'} a GoBee
                </p>
                <p className="text-sm sm:text-base font-medium text-slate-200 leading-relaxed">
                  El mejor servicio de viajes. <span className="text-emerald-400 font-bold">Siéntete {female ? 'segura' : 'seguro'} en todo momento.</span>
                </p>
              </>
            )}
          </div>

          {/* Chips de respaldo */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-slate-300">
            <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
              GPS en vivo
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
              {returningUserSplash.isDriver ? 'Tarifa Justa' : 'Conductores ANT'}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10">
              SOS 911 24/7
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full w-full bg-gradient-to-r from-[#D97706] via-[#FDBE3B] to-emerald-400 animate-pulse rounded-full" />
          </div>

          <div className="flex flex-col items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                const phrase = returningUserSplash.isDriver
                  ? `¡${salutation}, ${returningUserSplash.name}! Bienvenido a GoBee. Hoy será nuestro mejor día, muchos éxitos en tu ruta.`
                  : `¡${salutation}, ${returningUserSplash.name}! ${female ? 'Bienvenida' : 'Bienvenido'} a GoBee, el mejor servicio de viajes. Siéntete ${female ? 'segura' : 'seguro'} en todo momento.`;
                speakGobeeText(phrase, false);
              }}
              className="min-h-[44px] px-4 rounded-full bg-[#FDBE3B]/15 hover:bg-[#FDBE3B]/25 border border-[#FDBE3B]/40 text-xs font-black text-[#FDBE3B] inline-flex items-center gap-2 cursor-pointer"
            >
              <span>🔊 Escuchar bienvenida</span>
            </button>

            <button
              type="button"
              onClick={handleSwitchAccount}
              className="min-h-[44px] px-4 text-xs font-semibold text-slate-400 hover:text-white underline underline-offset-4 cursor-pointer"
            >
              ¿No eres {returningUserSplash.name}? Cambiar de cuenta
            </button>
          </div>
        </div>
      </main>
    );
  }

  // Portada de Bienvenida Móvil Ganadora para Pasajeros (Hero GoBee + Carrusel Persiana Servicios/Promos + Iniciar Sesión)
  if (!isDriverMode && showWelcomeCover && !checkingExistingSession) {
    return (
      <GobeePassengerWelcomeScreen
        greetingBadge={greeting.badge}
        effectivePromos={effectivePromos}
        onStartLogin={(mod) => {
          if (mod) setSelectedModalidadFromCover(mod);
          setIsLogin(true);
          setShowWelcomeCover(false);
        }}
        onStartRegister={(mod) => {
          if (mod) setSelectedModalidadFromCover(mod);
          setIsLogin(false);
          setShowWelcomeCover(false);
        }}
      />
    );
  }

  return (
    <main className="relative min-h-dvh bg-[#070B14] text-white flex flex-col justify-between px-4 py-5 sm:py-8 overflow-x-hidden pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      {/* Iluminación ambiental viva dependiente de la hora actual del sistema */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-24 -right-20 w-80 h-80 rounded-full blur-3xl transition-colors duration-700 ${greeting.topGlow}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-28 -left-20 w-80 h-80 rounded-full blur-3xl transition-colors duration-700 ${greeting.bottomGlow}`}
      />

      {/* Barra superior compacta: Volver + Reloj del sistema */}
      <div
        className={`relative z-10 w-full ${
          !isDriverMode ? 'max-w-5xl' : 'max-w-[440px]'
        } mx-auto flex items-center justify-between gap-2 pb-3`}
      >
        {!isDriverMode ? (
          <button
            type="button"
            onClick={() => setShowWelcomeCover(true)}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#FDBE3B]" />
            <span>Volver</span>
          </button>
        ) : (
          <Link
            href="/gobee?landing=1"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-bold text-slate-200 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#FDBE3B]" />
            <span>Conoce GoBee</span>
          </Link>
        )}

        <div className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-slate-800 text-[11px] font-mono tabular-nums font-bold text-[#FDBE3B]">
          <PeriodIcon className="w-3.5 h-3.5" />
          <span>{clockLabel || 'ECUADOR'}</span>
        </div>
      </div>

      {/* CINTA SUPERIOR DESTACADA AL PEDIR / INICIAR VIAJE */}
      {!isDriverMode && (isRideIntent || Boolean(pendingRide?.destinationText)) && (
        <div className="relative z-10 w-full max-w-5xl mx-auto mb-4">
          <div className="rounded-2xl bg-gradient-to-r from-[#FDBE3B]/20 via-amber-500/15 to-emerald-500/15 border border-[#FDBE3B]/50 px-4 py-3.5 shadow-lg shadow-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#FDBE3B] text-[#111827] flex items-center justify-center shrink-0 font-black text-sm">
                📍
              </span>
              <p className="text-xs sm:text-sm font-extrabold text-amber-100 leading-snug">
                📍 Inicia sesión o regístrate para iniciar tu viaje GoBee y activar todos tus beneficios de pasajero
              </p>
            </div>

            {pendingRide?.destinationText && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/85 border border-emerald-400/35 text-xs text-emerald-300 shrink-0">
                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate max-w-[230px] font-bold">
                  Ruta cotizada lista: {pendingRide.originText || 'Tu GPS'} → {pendingRide.destinationText}
                </span>
                {typeof pendingRide.proposedPrice === 'number' && pendingRide.proposedPrice > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-200 font-mono tabular-nums font-black">
                    ${pendingRide.proposedPrice.toFixed(2)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONTENEDOR PRINCIPAL: 2 COLUMNAS EN MODO PASAJERO (DESKTOP) / COMPACTO EN MÓVIL */}
      <div
        className={`relative z-10 w-full ${
          !isDriverMode
            ? 'max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
            : 'max-w-[440px]'
        } mx-auto my-auto`}
      >
        {/* COLUMNA FORMULARIO DE AUTENTICACIÓN */}
        <div
          className={`${
            !isDriverMode ? 'lg:col-span-6' : 'w-full'
          } rounded-[30px] bg-slate-900/92 backdrop-blur-xl border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.7)] p-5 sm:p-6 space-y-4`}
        >
          {/* Cabecera Dinámica por Hora + Emblema Panal GoBee */}
          <div className="space-y-2.5 text-center">
            <div className="flex items-center justify-center gap-2.5">
              <GobeeHexLogo size="md" />
              <div className="text-left leading-none">
                <div className="font-display text-2xl font-black tracking-tight text-white">
                  Go<span className="text-[#FDBE3B]">Bee</span>
                </div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#FDBE3B]">
                  {greeting.badge}
                </span>
              </div>
            </div>

            {!isDriverMode && effectivePromos.welcomeFreeRideEnabled && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDBE3B]/18 border border-[#FDBE3B]/45 text-[11px] font-black text-[#FDBE3B]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>
                  🎁 Crea tu cuenta y recibe tu 1er Viaje Gratis (
                  <span className="font-mono tabular-nums">
                    ${effectivePromos.welcomeFreeRideUSD.toFixed(2)} USD
                  </span>
                  )
                </span>
              </div>
            )}

            <h1 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white leading-snug pt-1">
              {isDriverMode ? greeting.driverTitle : greeting.clientTitle}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
              {isDriverMode ? greeting.driverSub : greeting.clientSub}
            </p>
          </div>

          {/* SELECTOR DE PERFIL: BLOQUEADO AL ROL DE ORIGEN (PASAJERO O CONDUCTOR) O DUAL SI ES ACCESO DIRECTO */}
          {isRoleLocked ? (
            <div className="flex items-center justify-center">
              <div className="inline-flex items-center gap-2.5 rounded-2xl bg-[#FDBE3B]/15 border border-[#FDBE3B]/45 px-4 py-2.5 text-[#FDBE3B]">
                <span className="w-7 h-7 rounded-xl bg-[#FDBE3B] text-[#111827] flex items-center justify-center shrink-0">
                  {isDriverMode ? <Truck className="w-4 h-4" /> : <Car className="w-4 h-4" />}
                </span>
                <div className="text-left leading-tight">
                  <div className="text-xs font-black text-white">
                    {isDriverMode ? 'Portal Conductor · GoBee' : 'Portal Pasajero · GoBee'}
                  </div>
                  <div className="text-[10px] font-semibold text-[#FDBE3B]">
                    {isDriverMode
                      ? 'Cabina exclusiva para socios conductores'
                      : 'Viajes, envíos y fletes seguros'}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 text-center">
                ¿Cómo deseas ingresar hoy?
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleRoleSwitch('cliente_fletes')}
                  className={`min-h-[56px] rounded-2xl px-3 py-2 border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                    !isDriverMode
                      ? 'bg-[#FDBE3B] border-[#FDBE3B] text-[#111827] shadow-lg shadow-amber-500/20'
                      : 'bg-[#090f1d] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      !isDriverMode ? 'bg-[#111827] text-[#FDBE3B]' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Car className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-black leading-tight">Soy Pasajero</div>
                    <div
                      className={`text-[10px] font-semibold truncate ${
                        !isDriverMode ? 'text-[#111827]/80' : 'text-slate-400'
                      }`}
                    >
                      Viajes, envíos y renta
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleRoleSwitch('transportista')}
                  className={`min-h-[56px] rounded-2xl px-3 py-2 border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                    isDriverMode
                      ? 'bg-[#FDBE3B] border-[#FDBE3B] text-[#111827] shadow-lg shadow-amber-500/20'
                      : 'bg-[#090f1d] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isDriverMode ? 'bg-[#111827] text-[#FDBE3B]' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Truck className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-black leading-tight">Soy Conductor</div>
                    <div
                      className={`text-[10px] font-semibold truncate ${
                        isDriverMode ? 'text-[#111827]/80' : 'text-slate-400'
                      }`}
                    >
                      Cabina y ganancias
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Selector segmentado Iniciar Sesión / Crear Cuenta Gratis */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setIsLogin(true);
                setError(null);
              }}
              className={`min-h-[44px] rounded-xl text-xs font-black transition-all cursor-pointer ${
                isLogin ? 'bg-white text-[#111827] shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setIsLogin(false);
                setError(null);
              }}
              className={`min-h-[44px] rounded-xl text-xs font-black transition-all cursor-pointer ${
                !isLogin ? 'bg-white text-[#111827] shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Crear Cuenta Gratis
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {checkingExistingSession ? (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-[#FDBE3B]" />
              <span>Verificando sesión activa...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {!isLogin && (
                <>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      required
                      type="text"
                      autoComplete="name"
                      value={nombre}
                      onChange={(e) => setNombre(e.target.value)}
                      className={`w-full min-h-[48px] pl-10 pr-3.5 bg-[#090f1d] border border-slate-800 rounded-2xl text-base text-white placeholder-slate-500 focus:border-[#FDBE3B] focus:outline-none ${AUTOFILL_DARK_CLASS}`}
                      placeholder="Nombre y apellido"
                    />
                  </div>

                  <div className={`grid ${isDriverMode ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                    <div className="relative">
                      <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={telefono}
                        onChange={(e) => setTelefono(e.target.value)}
                        className={`w-full min-h-[48px] pl-10 pr-3 bg-[#090f1d] border border-slate-800 rounded-2xl text-base font-mono tabular-nums text-white placeholder-slate-500 focus:border-[#FDBE3B] focus:outline-none ${AUTOFILL_DARK_CLASS}`}
                        placeholder={isDriverMode ? 'WhatsApp' : 'Número de WhatsApp (ej. 099...)'}
                      />
                    </div>

                    {isDriverMode && (
                      <div className="relative">
                        <Truck className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                        <input
                          required
                          type="text"
                          value={placa}
                          onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                          className={`w-full min-h-[48px] pl-9 pr-2.5 bg-[#090f1d] border border-slate-800 rounded-2xl text-base font-mono uppercase text-white placeholder-slate-500 focus:border-[#FDBE3B] focus:outline-none ${AUTOFILL_DARK_CLASS}`}
                          placeholder="Placa"
                        />
                      </div>
                    )}
                  </div>

                  {isDriverMode && (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Tipo de vehículo (Normativa ANT)
                        </span>
                        <select
                          required
                          value={vehicleCategory}
                          onChange={(e) => {
                            const nextCat = e.target.value;
                            setVehicleCategory(nextCat);
                            setServiciosHabilitados([...getAllowedForSelectedVehicle(nextCat)]);
                          }}
                          className="w-full min-h-[48px] px-3.5 bg-[#090f1d] border border-slate-800 rounded-2xl text-sm font-bold text-white focus:border-[#FDBE3B] focus:outline-none"
                        >
                          {vehicleCatalog.map((veh) => (
                            <option key={veh.id} value={veh.id} className="bg-[#090f1d] text-white">
                              {veh.label} ({veh.licenciaAnt})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Servicios compatibles con tu vehículo
                        </span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[
                            { id: 'viajes', label: 'Viajes' },
                            { id: 'mandaditos', label: 'Mandaditos' },
                            { id: 'fletes', label: 'Fletes' },
                            { id: 'renta', label: 'Renta' },
                          ].map((srv) => {
                            const allowed = getAllowedForSelectedVehicle(vehicleCategory).includes(
                              srv.id as 'viajes' | 'mandaditos' | 'fletes' | 'renta'
                            );
                            const active = allowed && serviciosHabilitados.includes(srv.id);
                            return (
                              <button
                                key={srv.id}
                                type="button"
                                disabled={!allowed}
                                onClick={() => allowed && toggleServicioRegistro(srv.id)}
                                className={`min-h-[44px] rounded-xl text-[11px] font-bold border transition-colors ${
                                  !allowed
                                    ? 'bg-slate-950/40 border-slate-800/50 text-slate-600 cursor-not-allowed line-through'
                                    : active
                                    ? 'bg-[#FDBE3B] border-[#FDBE3B] text-[#111827] cursor-pointer'
                                    : 'bg-[#090f1d] border-slate-800 text-slate-400 cursor-pointer'
                                }`}
                              >
                                {srv.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  required
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`w-full min-h-[48px] pl-10 pr-3.5 bg-[#090f1d] border border-slate-800 rounded-2xl text-base text-white placeholder-slate-500 focus:border-[#FDBE3B] focus:outline-none ${AUTOFILL_DARK_CLASS}`}
                  placeholder="Correo electrónico"
                />
              </div>

              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`w-full min-h-[48px] pl-10 pr-12 bg-[#090f1d] border border-slate-800 rounded-2xl text-base text-white placeholder-slate-500 focus:border-[#FDBE3B] focus:outline-none ${AUTOFILL_DARK_CLASS}`}
                  placeholder="Contraseña"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#FDBE3B] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[52px] rounded-2xl bg-[#FDBE3B] hover:bg-[#F59E0B] disabled:opacity-50 text-[#111827] font-black text-sm sm:text-base shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {isDriverMode ? 'Abriendo tu cabina...' : 'Preparando tu viaje GoBee...'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      {isLogin
                        ? isDriverMode
                          ? 'Entrar a mi Cabina'
                          : isRideIntent || pendingRide?.destinationText
                            ? 'Iniciar Sesión y Continuar mi Viaje'
                            : 'Continuar al Mapa GoBee'
                        : isDriverMode
                          ? 'Registrarme como Conductor'
                          : isRideIntent || pendingRide?.destinationText
                            ? 'Crear Cuenta e Iniciar mi Viaje'
                            : 'Crear mi Cuenta de Pasajero'}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* 3 sellos de seguridad + válvula anti-rebote */}
          <div className="pt-2 border-t border-slate-800/80 space-y-3">
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-2 py-1.5 flex items-center justify-center gap-1">
                <Radio className="w-3.5 h-3.5 text-[#FDBE3B] shrink-0" />
                <span className="text-[10px] font-bold text-slate-300">GPS Vivo</span>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-2 py-1.5 flex items-center justify-center gap-1">
                <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="text-[10px] font-bold text-slate-300">Tarifa Justa</span>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-2 py-1.5 flex items-center justify-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="text-[10px] font-bold text-slate-300">SOS 911</span>
              </div>
            </div>

            <div className="text-center">
              <Link
                href="/gobee?landing=1"
                className="inline-flex items-center gap-1 min-h-[44px] px-2 text-xs font-semibold text-slate-400 hover:text-[#FDBE3B] transition-colors"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Explorar tarifas y cómo funciona GoBee primero →</span>
              </Link>
            </div>
          </div>
        </div>

        {/* ESCAPARATE INTERACTIVO DE BENEFICIOS DE PASAJERO AUTENTICADO (!isDriverMode) */}
        {!isDriverMode && (
          <section
            aria-label="Beneficios exclusivos de Pasajero GoBee"
            className="lg:col-span-6 rounded-[30px] bg-slate-900/88 backdrop-blur-xl border border-[#FDBE3B]/25 shadow-[0_24px_80px_rgba(0,0,0,0.65)] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#FDBE3B]">
                  BENEFICIOS ACTIVOS · CUENTA PASAJERO
                </span>
                <h2 className="font-display text-lg sm:text-xl font-black text-white leading-tight mt-0.5">
                  Todo lo que desbloqueas al autenticarte
                </h2>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono font-bold text-emerald-300 shrink-0">
                ACTIVO HOY
              </span>
            </div>

            {/* 1. 🎁 Nuevo Pasajero: 1er Viaje Gratis */}
            <div className="rounded-2xl bg-[#090f1d] border border-[#FDBE3B]/35 p-4 flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#FDBE3B]/20 border border-[#FDBE3B]/40 text-[#FDBE3B] flex items-center justify-center shrink-0">
                <Gift className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black text-white">🎁 Nuevo Pasajero</span>
                  <span className="px-2 py-0.5 rounded-lg bg-[#FDBE3B] text-[#111827] text-[11px] font-mono tabular-nums font-black">
                    1er Viaje Gratis (${effectivePromos.welcomeFreeRideUSD.toFixed(2)} USD)
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Acreditado automáticamente en tu bolsillo de bonos al crear tu cuenta por primera vez para descontar en tu viaje.
                </p>
              </div>
            </div>

            {/* 2. ⚡ Promoción Primera Recarga (+% Extra) con píldoras interactivas */}
            <div className="rounded-2xl bg-[#090f1d] border border-emerald-500/30 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-400 flex items-center justify-center shrink-0">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs sm:text-sm font-black text-white">
                      ⚡ Promoción Primera Recarga (
                      <span className="font-mono tabular-nums text-emerald-400">
                        +{effectivePromos.firstRechargePct}%
                      </span>{' '}
                      Extra)
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Toca un monto oficial para ver cuánto saldo extra recibes al instante:
                    </p>
                  </div>
                </div>
              </div>

              {/* Grilla de píldoras interactivas ($5, $10, $20, $30, $50 o montos configurados en Admin) */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {effectivePromos.rechargeAmountsUSD.map((amt) => {
                  const bonusCalc = calculateBonusForRechargeAmount({
                    amountUSD: amt,
                    isFirstRecharge: true,
                    effective: effectivePromos,
                  });
                  const isSelected = selectedRechargeUSD === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSelectedRechargeUSD(amt)}
                      className={`min-h-[54px] rounded-xl px-2 py-1.5 border flex flex-col items-center justify-center transition-all cursor-pointer font-mono tabular-nums ${
                        isSelected
                          ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-md shadow-emerald-500/15'
                          : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="text-xs font-black">${amt}</span>
                      <span
                        className={`text-[10px] font-extrabold ${
                          isSelected ? 'text-emerald-300' : 'text-[#FDBE3B]'
                        }`}
                      >
                        +${bonusCalc.bonusUSD.toFixed(2)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Resumen vivo del monto seleccionado */}
              <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/30 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-200 font-semibold">
                  Si recargas{' '}
                  <strong className="font-mono tabular-nums text-white">
                    ${selectedRechargeUSD.toFixed(2)}
                  </strong>{' '}
                  → recibes{' '}
                  <strong className="font-mono tabular-nums text-emerald-300">
                    +${selectedBonusDetail.bonusUSD.toFixed(2)} gratis
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums font-black text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Total ${(selectedRechargeUSD + selectedBonusDetail.bonusUSD).toFixed(2)} USD
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Validación automática sin esperas ni capturas manuales en tu Billetera Digital GoBee.
              </p>
            </div>

            {/* 3. 🛡️ Seguridad y Pago 1-Toque */}
            <div className="rounded-2xl bg-[#090f1d] border border-slate-800 p-4 space-y-2.5">
              <div className="text-xs font-black text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
                <span>🛡️ Seguridad 360° y Pago 1-Toque</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
                <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-3 py-2 flex items-center gap-2">
                  <Wallet className="w-3.5 h-3.5 text-[#FDBE3B] shrink-0" />
                  <span className="font-semibold">Billetera Digital GoBee 1-Toque</span>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-3 py-2 flex items-center gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="font-semibold">PIN de seguridad de 4 dígitos</span>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-3 py-2 flex items-center gap-2">
                  <Share2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-semibold">Rastreo en vivo por WhatsApp</span>
                </div>
                <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-3 py-2 flex items-center gap-2">
                  <AlertOctagon className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="font-semibold">Botón SOS conectado ECU-911</span>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Pie corporativo */}
      <p className="relative z-10 text-center text-[10px] font-mono text-slate-500 pt-4">
        {GOBEE_BRAND.seal} · SEGURIDAD 24/7 ECUADOR
      </p>
    </main>
  );
}

export default function FletesAuth() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#070B14] flex items-center justify-center text-[#FDBE3B] text-sm font-bold">
          Cargando GoBee...
        </div>
      }
    >
      <GobeeAuthForm />
    </Suspense>
  );
}
