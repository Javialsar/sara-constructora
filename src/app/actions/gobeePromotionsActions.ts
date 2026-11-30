'use server';

// ============================================================================
// SERVER ACTIONS: VIÑETA «PROMOCIONES» DE SARA-VIAJES (GOBEE)
// Gestión Zero-Trust de montos de recarga ($5, $10, $20, $30, $50), bono de
// 1er viaje gratis y % de primera recarga con campañas por fechaInicio/fechaFin.
// ============================================================================

import { createSupabaseAdminClient } from '@/lib/supabase-server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import {
  DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
  resolveEffectiveGobeePromotions,
  sanitizeRechargeAmountsList,
  type EffectiveGobeePromotionsSnapshot,
  type GobeeBasePromotionsConfig,
  type GobeePromotionType,
  type GobeeRewardMode,
  type GobeeScheduledPromotion,
} from '@/lib/gobee/gobeePromotionsCatalog';
import type { GobeeScheduledNotification, GobeeZoneScope } from '@/lib/gobee/ecuadorGeoCatalog';

function buildSeedScheduledPromotions(): GobeeScheduledPromotion[] {
  const now = new Date();
  const futureStart = new Date(now.getFullYear(), 11, 15, 0, 0).toISOString().slice(0, 16);
  const futureEnd = new Date(now.getFullYear(), 11, 31, 23, 59).toISOString().slice(0, 16);

  return [
    {
      id: 'GBP-SEED-NAVIDAD-25',
      codigo: 'NAVIDAD-25',
      titulo: '🎄 Especial Fin de Año: +25% en tu Primera Recarga GoBee',
      descripcion:
        'Durante temporada navideña, tu primera recarga en Billetera GoBee sube automáticamente del 20% al 25% de saldo extra.',
      tipo: 'PORCENTAJE_PRIMERA_RECARGA',
      rewardMode: 'PORCENTAJE',
      valorPorcentaje: 25,
      recargaMinimaUSD: 5,
      topeMaximoBonoUSD: 20,
      overrideRechargeAmountsUSD: [5, 10, 20, 30, 50],
      fechaInicio: futureStart,
      fechaFin: futureEnd,
      prioridad: 20,
      alcanceZona: 'pais',
      pais: 'Ecuador',
      provincia: '',
      ciudad: '',
      autoNotifyPassengers: true,
      pausada: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
  ];
}

async function readPromotionsStore(): Promise<{
  baseConfig: GobeeBasePromotionsConfig;
  scheduledPromotions: GobeeScheduledPromotion[];
  rawIndirectos: Record<string, unknown>;
}> {
  const admin = await createSupabaseAdminClient();
  const { data } = await admin
    .from('parametros_globales')
    .select('indirectos_default')
    .eq('id', 1)
    .maybeSingle();

  const rawIndirectos = ((data?.indirectos_default as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;

  const storedBase = rawIndirectos.gobee_promotions_config as Partial<GobeeBasePromotionsConfig> | undefined;
  const storedScheduled = rawIndirectos.gobee_scheduled_promotions as
    | GobeeScheduledPromotion[]
    | undefined;

  const baseConfig: GobeeBasePromotionsConfig = {
    ...DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
    ...(storedBase || {}),
    rechargeAmountsUSD: sanitizeRechargeAmountsList(
      storedBase?.rechargeAmountsUSD ?? DEFAULT_GOBEE_BASE_PROMOS_CONFIG.rechargeAmountsUSD
    ),
  };

  if (!Array.isArray(storedScheduled)) {
    const seeded = buildSeedScheduledPromotions();
    await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_promotions_config: baseConfig,
          gobee_scheduled_promotions: seeded,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);
    return { baseConfig, scheduledPromotions: seeded, rawIndirectos };
  }

  return {
    baseConfig,
    scheduledPromotions: storedScheduled,
    rawIndirectos,
  };
}

/**
 * Acción pública ligera para alimentar en tiempo real la Pantalla de Autenticación,
 * GoBee Pasajero y la Billetera Digital del Cliente con los montos y porcentajes vigentes hoy.
 */
export async function getPublicEffectiveGobeePromotionsAction(zone?: {
  pais?: string;
  provincia?: string;
  ciudad?: string;
}): Promise<EffectiveGobeePromotionsSnapshot> {
  try {
    const { baseConfig, scheduledPromotions } = await readPromotionsStore();
    return resolveEffectiveGobeePromotions(baseConfig, scheduledPromotions, {
      now: new Date(),
      pais: zone?.pais || 'Ecuador',
      provincia: zone?.provincia,
      ciudad: zone?.ciudad,
    });
  } catch {
    return resolveEffectiveGobeePromotions(DEFAULT_GOBEE_BASE_PROMOS_CONFIG, [], {
      now: new Date(),
    });
  }
}

/**
 * Obtiene el paquete completo de configuración base + campañas programadas + estado efectivo hoy
 * para el Panel Administrativo de Sara-Viajes (GoBee).
 */
export async function getAdminGobeePromotionsBundleAction(): Promise<{
  success: boolean;
  baseConfig: GobeeBasePromotionsConfig;
  scheduledPromotions: GobeeScheduledPromotion[];
  effectiveNow: EffectiveGobeePromotionsSnapshot;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const { baseConfig, scheduledPromotions } = await readPromotionsStore();
    const effectiveNow = resolveEffectiveGobeePromotions(baseConfig, scheduledPromotions, {
      now: new Date(),
    });
    return {
      success: true,
      baseConfig,
      scheduledPromotions,
      effectiveNow,
    };
  } catch (err: unknown) {
    return {
      success: false,
      baseConfig: DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
      scheduledPromotions: [],
      effectiveNow: resolveEffectiveGobeePromotions(DEFAULT_GOBEE_BASE_PROMOS_CONFIG, []),
      error: err instanceof Error ? err.message : 'Error al consultar promociones GoBee',
    };
  }
}

/**
 * Guarda la Configuración Base Permanente (Montos oficiales $5, $10, $20, $30, $50,
 * Bono 1er Viaje Gratis y % Primera Recarga Base).
 */
export async function saveGobeeBasePromotionsConfigAction(input: {
  welcomeFreeRideEnabled: boolean;
  welcomeFreeRideUSD: number;
  firstRechargeBonusEnabled: boolean;
  firstRechargeBonusPct: number;
  firstRechargeMinUSD: number;
  firstRechargeMaxBonusUSD: number;
  rechargeAmountsUSD: number[];
  maxPromoPerTripUSD?: number;
}): Promise<{
  success: boolean;
  baseConfig?: GobeeBasePromotionsConfig;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = await createSupabaseAdminClient();
    const { scheduledPromotions, rawIndirectos } = await readPromotionsStore();

    const nextBase: GobeeBasePromotionsConfig = {
      welcomeFreeRideEnabled: Boolean(input.welcomeFreeRideEnabled),
      welcomeFreeRideUSD: Math.min(25, Math.max(0, +(Number(input.welcomeFreeRideUSD) || 0).toFixed(2))),
      firstRechargeBonusEnabled: Boolean(input.firstRechargeBonusEnabled),
      firstRechargeBonusPct: Math.min(100, Math.max(0, +(Number(input.firstRechargeBonusPct) || 0).toFixed(2))),
      firstRechargeMinUSD: Math.min(200, Math.max(2, +(Number(input.firstRechargeMinUSD) || 5).toFixed(2))),
      firstRechargeMaxBonusUSD: Math.min(100, Math.max(1, +(Number(input.firstRechargeMaxBonusUSD) || 20).toFixed(2))),
      rechargeAmountsUSD: sanitizeRechargeAmountsList(input.rechargeAmountsUSD),
      maxPromoPerTripUSD: Math.min(25, Math.max(1, +(Number(input.maxPromoPerTripUSD ?? 3) || 3).toFixed(2))),
      updatedAt: new Date().toISOString(),
    };

    const { error } = await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_promotions_config: nextBase,
          gobee_scheduled_promotions: scheduledPromotions,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);

    if (error) return { success: false, error: error.message };
    return { success: true, baseConfig: nextBase };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al guardar configuración base de promociones',
    };
  }
}

/**
 * Crea o actualiza una Campaña Programada de Promoción con vigencia automática [fechaInicio, fechaFin]
 * y sincronización opcional hacia la campanita de Pasajeros.
 */
export async function upsertScheduledGobeePromotionAction(input: {
  id?: string;
  codigo?: string;
  titulo: string;
  descripcion: string;
  tipo: GobeePromotionType;
  rewardMode: GobeeRewardMode;
  valorPorcentaje?: number;
  valorFijoUSD?: number;
  recargaMinimaUSD?: number;
  topeMaximoBonoUSD?: number;
  overrideRechargeAmountsUSD?: number[];
  fechaInicio: string;
  fechaFin: string;
  prioridad?: number;
  alcanceZona: GobeeZoneScope;
  pais?: string;
  provincia?: string;
  ciudad?: string;
  autoNotifyPassengers?: boolean;
}): Promise<{
  success: boolean;
  promotion?: GobeeScheduledPromotion;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const titulo = (input.titulo || '').trim();
    const descripcion = (input.descripcion || '').trim();

    if (!titulo || !descripcion) {
      return { success: false, error: 'Ingresa el título y descripción de la promoción.' };
    }
    if (!input.fechaInicio || !input.fechaFin) {
      return { success: false, error: 'Configura la fecha de inicio y la fecha final.' };
    }

    const startMs = new Date(input.fechaInicio).getTime();
    const endMs = new Date(input.fechaFin).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return { success: false, error: 'La fecha final debe ser posterior a la fecha de inicio.' };
    }

    const admin = await createSupabaseAdminClient();
    const { baseConfig, scheduledPromotions, rawIndirectos } = await readPromotionsStore();
    const nowIso = new Date().toISOString();

    const existing = input.id ? scheduledPromotions.find((p) => p.id === input.id) : undefined;
    const promoId = existing?.id || `GBP-${Date.now().toString().slice(-6)}`;
    const linkedNotifId = existing?.linkedNotificationId || `GBN-PROMO-${promoId.slice(-6)}`;

    const cleanOverrideAmounts =
      Array.isArray(input.overrideRechargeAmountsUSD) && input.overrideRechargeAmountsUSD.length > 0
        ? sanitizeRechargeAmountsList(input.overrideRechargeAmountsUSD)
        : undefined;

    const item: GobeeScheduledPromotion = {
      id: promoId,
      codigo: ((input.codigo || promoId).trim().toUpperCase()).slice(0, 24),
      titulo,
      descripcion,
      tipo: input.tipo,
      rewardMode: input.tipo === 'PRIMER_VIAJE_REGISTRO' ? 'MONTO_FIJO_USD' : input.rewardMode,
      valorPorcentaje:
        input.rewardMode === 'PORCENTAJE' && input.tipo !== 'PRIMER_VIAJE_REGISTRO'
          ? Math.min(100, Math.max(1, +(Number(input.valorPorcentaje) || 20).toFixed(2)))
          : undefined,
      valorFijoUSD:
        input.rewardMode === 'MONTO_FIJO_USD' || input.tipo === 'PRIMER_VIAJE_REGISTRO'
          ? Math.min(100, Math.max(0.5, +(Number(input.valorFijoUSD) || 2.5).toFixed(2)))
          : undefined,
      recargaMinimaUSD:
        input.tipo === 'PRIMER_VIAJE_REGISTRO'
          ? 0
          : Math.min(200, Math.max(2, +(Number(input.recargaMinimaUSD) || 5).toFixed(2))),
      topeMaximoBonoUSD: Math.min(100, Math.max(1, +(Number(input.topeMaximoBonoUSD) || 20).toFixed(2))),
      overrideRechargeAmountsUSD: cleanOverrideAmounts,
      fechaInicio: input.fechaInicio,
      fechaFin: input.fechaFin,
      prioridad: Math.min(100, Math.max(1, Math.round(Number(input.prioridad) || 15))),
      alcanceZona: input.alcanceZona,
      pais: input.alcanceZona === 'todos' ? 'Todos' : (input.pais || 'Ecuador').trim(),
      provincia:
        input.alcanceZona === 'provincia' || input.alcanceZona === 'ciudad'
          ? (input.provincia || '').trim()
          : '',
      ciudad: input.alcanceZona === 'ciudad' ? (input.ciudad || '').trim() : '',
      autoNotifyPassengers: Boolean(input.autoNotifyPassengers),
      linkedNotificationId: input.autoNotifyPassengers ? linkedNotifId : undefined,
      pausada: existing?.pausada ?? false,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const nextPromos = existing
      ? scheduledPromotions.map((p) => (p.id === promoId ? item : p))
      : [item, ...scheduledPromotions].slice(0, 300);

    // Sincronización automática con la campanita de Pasajeros si autoNotifyPassengers está activo
    const currentNotifs = Array.isArray(rawIndirectos.gobee_scheduled_notifications)
      ? ([...(rawIndirectos.gobee_scheduled_notifications as GobeeScheduledNotification[])])
      : [];

    let nextNotifs = currentNotifs.filter((n) => n.id !== linkedNotifId);
    if (item.autoNotifyPassengers) {
      const notifItem: GobeeScheduledNotification = {
        id: linkedNotifId,
        titulo: `🎁 ${item.titulo}`,
        mensaje: item.descripcion,
        audiencia: 'pasajero',
        fechaInicio: item.fechaInicio,
        fechaFin: item.fechaFin,
        alcanceZona: item.alcanceZona,
        pais: item.pais,
        provincia: item.provincia,
        ciudad: item.ciudad,
        bonoRecargaMinUSD: item.recargaMinimaUSD > 0 ? item.recargaMinimaUSD : 5,
        bonoRegaloUSD: item.valorFijoUSD,
        pausada: item.pausada,
        createdAt: item.createdAt,
      };
      nextNotifs = [notifItem, ...nextNotifs].slice(0, 300);
    }

    const { error } = await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_promotions_config: baseConfig,
          gobee_scheduled_promotions: nextPromos,
          gobee_scheduled_notifications: nextNotifs,
        },
        updated_at: nowIso,
      })
      .eq('id', 1);

    if (error) return { success: false, error: error.message };
    return { success: true, promotion: item };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo guardar la promoción programada',
    };
  }
}

/**
 * Pausa o reanuda una promoción programada (sincronizando también su aviso vinculado).
 */
export async function togglePauseScheduledGobeePromotionAction(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = await createSupabaseAdminClient();
    const { baseConfig, scheduledPromotions, rawIndirectos } = await readPromotionsStore();

    let linkedIdToSync: string | undefined;
    let nextPausedState = false;

    const nextPromos = scheduledPromotions.map((p) => {
      if (p.id !== id) return p;
      nextPausedState = !p.pausada;
      linkedIdToSync = p.linkedNotificationId;
      return { ...p, pausada: nextPausedState, updatedAt: new Date().toISOString() };
    });

    const currentNotifs = Array.isArray(rawIndirectos.gobee_scheduled_notifications)
      ? (rawIndirectos.gobee_scheduled_notifications as GobeeScheduledNotification[])
      : [];

    const nextNotifs = linkedIdToSync
      ? currentNotifs.map((n) => (n.id === linkedIdToSync ? { ...n, pausada: nextPausedState } : n))
      : currentNotifs;

    await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_promotions_config: baseConfig,
          gobee_scheduled_promotions: nextPromos,
          gobee_scheduled_notifications: nextNotifs,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);

    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al cambiar estado de la promoción',
    };
  }
}

/**
 * Elimina una promoción programada (y su notificación vinculada si existía).
 */
export async function deleteScheduledGobeePromotionAction(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = await createSupabaseAdminClient();
    const { baseConfig, scheduledPromotions, rawIndirectos } = await readPromotionsStore();

    const target = scheduledPromotions.find((p) => p.id === id);
    const nextPromos = scheduledPromotions.filter((p) => p.id !== id);

    const currentNotifs = Array.isArray(rawIndirectos.gobee_scheduled_notifications)
      ? (rawIndirectos.gobee_scheduled_notifications as GobeeScheduledNotification[])
      : [];

    const nextNotifs = target?.linkedNotificationId
      ? currentNotifs.filter((n) => n.id !== target.linkedNotificationId)
      : currentNotifs;

    await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_promotions_config: baseConfig,
          gobee_scheduled_promotions: nextPromos,
          gobee_scheduled_notifications: nextNotifs,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);

    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al eliminar la promoción',
    };
  }
}
