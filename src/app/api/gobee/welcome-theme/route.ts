import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export interface GobeeSeasonalThemeItem {
  id: string;
  name: string;
  tagline: string;
  heroImageUrl: string;
  startDate?: string; // YYYY-MM-DD (opcional para programación automática)
  endDate?: string;   // YYYY-MM-DD
}

export interface GobeeWelcomeThemeConfig {
  activeThemeId: string;
  carouselIntervalMs: number;
  serviceImages: {
    viajes: string;
    mandaditos: string;
    fletes: string;
    renta: string;
  };
  themes: GobeeSeasonalThemeItem[];
  updatedAt?: string;
}

export const DEFAULT_GOBEE_WELCOME_THEME_CONFIG: GobeeWelcomeThemeConfig = {
  activeThemeId: 'andes-base',
  carouselIntervalMs: 2000,
  serviceImages: {
    viajes: '/gobee/welcome/card-viajes.jpg',
    mandaditos: '/gobee/welcome/card-mandaditos.jpg',
    fletes: '/gobee/welcome/card-fletes.jpg',
    renta: '/gobee/welcome/card-renta.jpg',
  },
  themes: [
    {
      id: 'andes-base',
      name: 'Andes · Cariamanga Base',
      tagline: 'Tu viaje seguro y placentero',
      heroImageUrl: '/gobee/welcome/hero-andes.jpg',
      startDate: '',
      endDate: '',
    },
  ],
};

function getTodayEcuadorIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Guayaquil',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return parts; // YYYY-MM-DD
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function resolveActiveWelcomeTheme(
  config: GobeeWelcomeThemeConfig
): GobeeSeasonalThemeItem {
  const today = getTodayEcuadorIso();
  const list =
    Array.isArray(config.themes) && config.themes.length > 0
      ? config.themes
      : DEFAULT_GOBEE_WELCOME_THEME_CONFIG.themes;

  // 1. Prioridad a tema programado vigente por rango de fechas
  const scheduledMatch = list.find(
    (t) =>
      t.startDate &&
      t.endDate &&
      t.startDate.length >= 10 &&
      t.endDate.length >= 10 &&
      today >= t.startDate.slice(0, 10) &&
      today <= t.endDate.slice(0, 10)
  );
  if (scheduledMatch) return scheduledMatch;

  // 2. Tema activado manualmente por el administrador
  const manualMatch = list.find((t) => t.id === config.activeThemeId);
  return manualMatch || list[0];
}

function parseConfig(rawIndirectos: Record<string, unknown>): GobeeWelcomeThemeConfig {
  const saved = rawIndirectos.gobee_welcome_theme as Partial<GobeeWelcomeThemeConfig> | undefined;
  if (!saved || typeof saved !== 'object') {
    return DEFAULT_GOBEE_WELCOME_THEME_CONFIG;
  }
  const themes =
    Array.isArray(saved.themes) && saved.themes.length > 0
      ? saved.themes.filter((t) => t && t.id && t.heroImageUrl)
      : DEFAULT_GOBEE_WELCOME_THEME_CONFIG.themes;

  const interval = Number(saved.carouselIntervalMs);
  return {
    activeThemeId:
      typeof saved.activeThemeId === 'string' && saved.activeThemeId
        ? saved.activeThemeId
        : themes[0].id,
    carouselIntervalMs:
      Number.isFinite(interval) && interval >= 1000 && interval <= 8000 ? interval : 2000,
    serviceImages: {
      viajes: saved.serviceImages?.viajes || DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.viajes,
      mandaditos:
        saved.serviceImages?.mandaditos || DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.mandaditos,
      fletes: saved.serviceImages?.fletes || DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.fletes,
      renta: saved.serviceImages?.renta || DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.renta,
    },
    themes,
    updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : undefined,
  };
}

export async function GET() {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const rawIndirectos = ((data?.indirectos_default as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;
    const config = parseConfig(rawIndirectos);
    const resolvedTheme = resolveActiveWelcomeTheme(config);

    return NextResponse.json({
      success: true,
      config,
      resolvedTheme,
    });
  } catch (err) {
    return NextResponse.json({
      success: true,
      config: DEFAULT_GOBEE_WELCOME_THEME_CONFIG,
      resolvedTheme: DEFAULT_GOBEE_WELCOME_THEME_CONFIG.themes[0],
      warning: err instanceof Error ? err.message : undefined,
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireMasterAdmin(req);
    const body = (await req.json().catch(() => ({}))) as Partial<GobeeWelcomeThemeConfig>;

    if (!Array.isArray(body.themes) || body.themes.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Debe existir al menos un tema/fondo de portada.' },
        { status: 400 }
      );
    }

    const sanitizedThemes: GobeeSeasonalThemeItem[] = body.themes
      .map((t, idx) => ({
        id: String(t.id || `theme-${Date.now()}-${idx}`).trim(),
        name: String(t.name || 'Temporada GoBee').trim().slice(0, 80),
        tagline: String(t.tagline || 'Tu viaje seguro y placentero').trim().slice(0, 120),
        heroImageUrl: String(t.heroImageUrl || '/gobee/welcome/hero-andes.jpg').trim(),
        startDate: typeof t.startDate === 'string' ? t.startDate.trim() : '',
        endDate: typeof t.endDate === 'string' ? t.endDate.trim() : '',
      }))
      .slice(0, 15);

    const interval = Number(body.carouselIntervalMs ?? 2000);
    const nextConfig: GobeeWelcomeThemeConfig = {
      activeThemeId:
        typeof body.activeThemeId === 'string' &&
        sanitizedThemes.some((t) => t.id === body.activeThemeId)
          ? body.activeThemeId
          : sanitizedThemes[0].id,
      carouselIntervalMs:
        Number.isFinite(interval) && interval >= 1000 && interval <= 8000
          ? Math.round(interval)
          : 2000,
      serviceImages: {
        viajes:
          String(body.serviceImages?.viajes || '').trim() ||
          DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.viajes,
        mandaditos:
          String(body.serviceImages?.mandaditos || '').trim() ||
          DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.mandaditos,
        fletes:
          String(body.serviceImages?.fletes || '').trim() ||
          DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.fletes,
        renta:
          String(body.serviceImages?.renta || '').trim() ||
          DEFAULT_GOBEE_WELCOME_THEME_CONFIG.serviceImages.renta,
      },
      themes: sanitizedThemes,
      updatedAt: new Date().toISOString(),
    };

    const admin = createAdminClient();
    const { data: current } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const rawIndirectos = ((current?.indirectos_default as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;

    const { error } = await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_welcome_theme: nextConfig,
        },
      })
      .eq('id', 1);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await admin
      .from('gobee_security_audit_log')
      .insert({
        actor_id: auth.user.id,
        actor_email: auth.user.email || null,
        actor_role: auth.role,
        action_type: 'UPDATE_WELCOME_THEME_CONFIG',
        target_table: 'parametros_globales',
        target_id: '1',
        after_state: {
          activeThemeId: nextConfig.activeThemeId,
          themesCount: nextConfig.themes.length,
          carouselIntervalMs: nextConfig.carouselIntervalMs,
        },
      })
      .then(() => {}, () => {});

    return NextResponse.json({
      success: true,
      config: nextConfig,
      resolvedTheme: resolveActiveWelcomeTheme(nextConfig),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error guardando configuración de portada';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
