/**
 * Gestión de preferencia de perfil UX en SARA-FLETES y utilidades de ruteo/origen de autenticación.
 *
 * IMPORTANTE (SEGURIDAD ZERO-TRUST):
 * - La preferencia almacenada en localStorage es EXCLUSIVAMENTE de experiencia de usuario (UX)
 *   para recordar qué tarjeta eligió el usuario en `/fletes`.
 * - NUNCA se utiliza para decisiones de autorización ni control de acceso.
 * - El panel de conductor (`/modulos/fletes/conductores`) permanece protegido del lado del servidor
 *   por `src/proxy.ts` y validación de sesión JWT en Supabase.
 * - Nunca se almacenan tokens, credenciales ni datos personales (PII) en esta clave.
 */

export type FletesPerfil = 'cliente' | 'conductor';
export type FletesAuthRole = 'transportista' | 'cliente_fletes';

export const GOBEE_PENDING_RIDE_STORAGE_KEY = 'gobee_pending_ride_v1';
export const GOBEE_PENDING_RIDE_TTL_MS = 30 * 60 * 1000; // 30 minutos

export interface GobeePendingPoint {
  nombre: string;
  lat: number;
  lng: number;
  ciudad?: string;
  provincia?: string;
}

export interface GobeePendingRideSnapshot {
  serviceType: 'viajes' | 'mandaditos' | 'fletes' | 'renta';
  originText: string;
  destinationText: string;
  originPoint?: GobeePendingPoint | null;
  destinationPoint?: GobeePendingPoint | null;
  vehicleType?: string;
  proposedPrice?: number | null;
  material?: string;
  weight?: number;
  rentaInit?: {
    ciudad?: string;
    modo?: 'DIAS' | 'HORAS';
    desde?: string;
    hasta?: string;
    horas?: number;
    chofer?: boolean;
    autoSearch?: boolean;
  };
  savedAt: number;
}

/**
 * Guarda temporalmente en sessionStorage la ruta/cotización pendiente antes de autenticar.
 */
export function saveGobeePendingRide(
  data: Omit<GobeePendingRideSnapshot, 'savedAt'> & { savedAt?: number }
): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: GobeePendingRideSnapshot = {
      ...data,
      savedAt: typeof data.savedAt === 'number' ? data.savedAt : Date.now(),
    };
    window.sessionStorage.setItem(GOBEE_PENDING_RIDE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Degradación elegante si sessionStorage está restringido
  }
}

/**
 * Lee y valida que la cotización pendiente en sessionStorage tenga menos de 30 minutos.
 */
export function readGobeePendingRide(
  maxAgeMs: number = GOBEE_PENDING_RIDE_TTL_MS
): GobeePendingRideSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GOBEE_PENDING_RIDE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GobeePendingRideSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;

    const savedAt = Number(parsed.savedAt || 0);
    if (!Number.isFinite(savedAt) || savedAt <= 0 || Date.now() - savedAt > maxAgeMs) {
      window.sessionStorage.removeItem(GOBEE_PENDING_RIDE_STORAGE_KEY);
      return null;
    }

    const validTabs = new Set(['viajes', 'mandaditos', 'fletes', 'renta']);
    const serviceType = validTabs.has(String(parsed.serviceType))
      ? (parsed.serviceType as GobeePendingRideSnapshot['serviceType'])
      : 'viajes';

    return {
      serviceType,
      originText: typeof parsed.originText === 'string' ? parsed.originText : '',
      destinationText: typeof parsed.destinationText === 'string' ? parsed.destinationText : '',
      originPoint: parsed.originPoint ?? null,
      destinationPoint: parsed.destinationPoint ?? null,
      vehicleType: typeof parsed.vehicleType === 'string' ? parsed.vehicleType : undefined,
      proposedPrice:
        typeof parsed.proposedPrice === 'number' && Number.isFinite(parsed.proposedPrice)
          ? parsed.proposedPrice
          : null,
      material: typeof parsed.material === 'string' ? parsed.material : undefined,
      weight:
        typeof parsed.weight === 'number' && Number.isFinite(parsed.weight)
          ? parsed.weight
          : undefined,
      rentaInit: parsed.rentaInit,
      savedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Limpia la ruta cotizada pendiente de sessionStorage una vez restaurada.
 */
export function clearGobeePendingRide(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(GOBEE_PENDING_RIDE_STORAGE_KEY);
  } catch {
    // Ignorar errores de storage
  }
}

export const FLETES_PERFIL_STORAGE_KEY = 'sara_fletes_perfil';
const STORAGE_VERSION = 'v1';

const ALLOWED_PERFILES: ReadonlySet<FletesPerfil> = new Set<FletesPerfil>([
  'cliente',
  'conductor',
]);

export const FLETES_PERFIL_DESTINO: Record<FletesPerfil, string> = {
  cliente: '/modulos/fletes',
  conductor: '/modulos/fletes/conductores',
};

const PERFIL_CHANGE_EVENT = 'sara-fletes-perfil-change';

/**
 * Lee y valida con allowlist la preferencia de perfil desde localStorage.
 * Envuelto en try/catch para soportar navegación privada o entornos sin storage.
 */
export function getStoredFletesPerfil(): FletesPerfil | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FLETES_PERFIL_STORAGE_KEY);
    if (!raw) return null;

    // Formato versionado compacto "v1:cliente" | "v1:conductor"
    if (raw.startsWith(`${STORAGE_VERSION}:`)) {
      const candidate = raw.slice(STORAGE_VERSION.length + 1) as FletesPerfil;
      return ALLOWED_PERFILES.has(candidate) ? candidate : null;
    }

    // Soporte para JSON versionado { v: 1, perfil: 'cliente' | 'conductor' }
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as { v?: number; perfil?: string };
      if (
        parsed &&
        parsed.v === 1 &&
        typeof parsed.perfil === 'string' &&
        ALLOWED_PERFILES.has(parsed.perfil as FletesPerfil)
      ) {
        return parsed.perfil as FletesPerfil;
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Persiste la preferencia de perfil ('cliente' | 'conductor') en localStorage.
 */
export function setStoredFletesPerfil(perfil: FletesPerfil): void {
  if (typeof window === 'undefined') return;
  if (!ALLOWED_PERFILES.has(perfil)) return;
  try {
    window.localStorage.setItem(
      FLETES_PERFIL_STORAGE_KEY,
      `${STORAGE_VERSION}:${perfil}`
    );
    window.dispatchEvent(new Event(PERFIL_CHANGE_EVENT));
  } catch {
    // Modo incógnito / cuota excedida: degradación elegante sin bloquear navegación
  }
}

/**
 * Limpia la preferencia de perfil almacenada.
 */
export function clearStoredFletesPerfil(): void {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage.getItem(FLETES_PERFIL_STORAGE_KEY) !== null) {
      window.localStorage.removeItem(FLETES_PERFIL_STORAGE_KEY);
      window.dispatchEvent(new Event(PERFIL_CHANGE_EVENT));
    }
  } catch {
    // Ignorar errores de acceso a storage en modo privado
  }
}

/**
 * Suscripción compatible con React 19 `useSyncExternalStore`.
 */
export function subscribeFletesPerfil(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const handleStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === FLETES_PERFIL_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener(PERFIL_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener(PERFIL_CHANGE_EVENT, onStoreChange);
  };
}

export interface ResolveInitialAuthRoleOptions {
  fallbackRole?: FletesAuthRole;
  intent?: string | null;
  redirectTo?: string | null;
}

/**
 * Mapea el query param `?rol=cliente|pasajero|conductor|transportista` al rol de registro en FletesAuth.
 * Allowlist estricta:
 * - 'cliente' | 'pasajero' | 'cliente_fletes' -> 'cliente_fletes'
 * - 'conductor' | 'transportista'             -> 'transportista'
 * - Si viene desde `intent=pedir_viaje` | `intent=iniciar_viaje`, o si `next`/`redirectTo`
 *   apunta a `/modulos/fletes` sin `/conductores`, el rol por defecto es `'cliente_fletes'`.
 */
export function resolveInitialAuthRole(
  rolParam: string | null | undefined,
  optionsOrFallback?: FletesAuthRole | ResolveInitialAuthRoleOptions
): FletesAuthRole {
  const normalized = (rolParam ?? '').trim().toLowerCase();
  if (
    normalized === 'cliente' ||
    normalized === 'pasajero' ||
    normalized === 'cliente_fletes'
  ) {
    return 'cliente_fletes';
  }
  if (normalized === 'conductor' || normalized === 'transportista') {
    return 'transportista';
  }

  if (typeof optionsOrFallback === 'string') {
    return optionsOrFallback;
  }

  const intentNorm = (optionsOrFallback?.intent ?? '').trim().toLowerCase();
  if (intentNorm === 'pedir_viaje' || intentNorm === 'iniciar_viaje') {
    return 'cliente_fletes';
  }

  const safeRedirect = sanitizeFletesRedirectTo(optionsOrFallback?.redirectTo);
  if (safeRedirect) {
    const isDriverTarget =
      safeRedirect === '/modulos/fletes/conductores' ||
      safeRedirect.startsWith('/modulos/fletes/conductores/') ||
      safeRedirect.startsWith('/modulos/fletes/conductores?') ||
      safeRedirect.startsWith('/modulos/fletes/conductores#');

    if (isDriverTarget) {
      return 'transportista';
    }
    if (safeRedirect.startsWith('/modulos/fletes')) {
      return 'cliente_fletes';
    }
  }

  return optionsOrFallback?.fallbackRole ?? 'cliente_fletes';
}

/**
 * Valida que `redirectTo` sea una ruta relativa del mismo origen que inicie con `/modulos/fletes`.
 * Rechaza `//`, `/\`, esquemas (`http:`, `javascript:`), caracteres de control, variantes codificadas
 * (`%2f`, `%5c`, `..`) y bucles hacia `/modulos/fletes/auth`.
 */
export function sanitizeFletesRedirectTo(
  rawRedirectTo: string | null | undefined
): string | null {
  if (!rawRedirectTo || typeof rawRedirectTo !== 'string') return null;
  const trimmed = rawRedirectTo.trim();
  if (trimmed.length === 0 || trimmed.length > 512) return null;

  // Rechazar caracteres de control, espacios o barras invertidas
  if (/[\u0000-\u001f\u007f\s\\]/.test(trimmed)) return null;

  // Debe iniciar con una única `/` (rechaza `//` y rutas relativas sin `/`)
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;

  // Rechazar variantes codificadas de `/`, `\` o caracteres de control y segmentos `..`
  if (/%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(trimmed)) return null;
  if (trimmed.includes('..') || trimmed.includes('://')) return null;

  try {
    const base = 'https://sara.local';
    const parsed = new URL(trimmed, base);
    if (parsed.origin !== base) return null;

    const { pathname, search, hash } = parsed;
    const isFletesPath =
      pathname === '/modulos/fletes' || pathname.startsWith('/modulos/fletes/');
    if (!isFletesPath) return null;

    // Evitar redirección circular a la página de autenticación
    if (
      pathname === '/modulos/fletes/auth' ||
      pathname.startsWith('/modulos/fletes/auth/')
    ) {
      return null;
    }

    return `${pathname}${search}${hash}`;
  } catch {
    return null;
  }
}

/**
 * Determina si el usuario autenticado tiene rol de transportista priorizando
 * `app_metadata` (controlado por servidor) sobre `user_metadata`.
 */
export function isTransportistaFromMetadata(
  appMetadata?: Record<string, unknown> | null,
  userMetadata?: Record<string, unknown> | null
): boolean {
  const appMeta = appMetadata ?? {};
  const userMeta = userMetadata ?? {};

  // Priorizar app_metadata sobre user_metadata para decisiones de rol/autorización
  const resolvedRole =
    typeof appMeta.role === 'string' && appMeta.role.trim() !== ''
      ? appMeta.role.trim()
      : typeof userMeta.role === 'string' && userMeta.role.trim() !== ''
        ? userMeta.role.trim()
        : undefined;

  const normalizedRole = resolvedRole?.toLowerCase();
  if (
    normalizedRole === 'transportista' ||
    normalizedRole === 'conductor' ||
    normalizedRole === 'driver' ||
    normalizedRole === 'chofer' ||
    normalizedRole === 'admin' ||
    normalizedRole === 'superadmin'
  ) {
    return true;
  }
  if (normalizedRole === 'cliente_fletes') return false;

  const resolvedPlaca =
    typeof appMeta.placa === 'string' && appMeta.placa.trim() !== ''
      ? appMeta.placa.trim()
      : typeof userMeta.placa === 'string' && userMeta.placa.trim() !== ''
        ? userMeta.placa.trim()
        : undefined;

  return Boolean(resolvedPlaca);
}

/**
 * Calcula el destino final post-autenticación respetando `redirectTo` seguro y
 * garantizando que un cliente nunca sea redirigido a `/modulos/fletes/conductores`.
 */
export function resolvePostAuthRedirect(
  rawRedirectTo: string | null | undefined,
  isTransportista: boolean
): string {
  const safeRedirect = sanitizeFletesRedirectTo(rawRedirectTo);

  if (safeRedirect) {
    const isDriverArea =
      safeRedirect === '/modulos/fletes/conductores' ||
      safeRedirect.startsWith('/modulos/fletes/conductores/') ||
      safeRedirect.startsWith('/modulos/fletes/conductores?') ||
      safeRedirect.startsWith('/modulos/fletes/conductores#') ||
      safeRedirect === '/modulos/fletes/mi-perfil' ||
      safeRedirect.startsWith('/modulos/fletes/mi-perfil/') ||
      safeRedirect.startsWith('/modulos/fletes/mi-perfil?') ||
      safeRedirect.startsWith('/modulos/fletes/mi-perfil#');

    // Un cliente nunca debe ser redirigido al área exclusiva del conductor
    if (isDriverArea && !isTransportista) {
      return '/modulos/fletes';
    }
    return safeRedirect;
  }

  return isTransportista ? '/modulos/fletes/conductores' : '/modulos/fletes';
}
