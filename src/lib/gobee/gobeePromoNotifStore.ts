import 'server-only';

// ============================================================================
// CAPA DE PERSISTENCIA GOBEE: NOTIFICACIONES, PROMOCIONES Y CONFIG BASE
// - Fuente principal: tablas dedicadas (gobee_notificaciones, gobee_promociones,
//   gobee_promociones_config) creadas por la migración
//   supabase/migrations/20261130_gobee_notificaciones_promociones.sql
// - Respaldo transitorio: parametros_globales.indirectos_default (JSON) mientras
//   la migración no se haya ejecutado en Supabase.
// Solo se usa desde Server Actions protegidas (service_role).
// ============================================================================

import { createSupabaseAdminClient } from '@/lib/supabase-server';
import {
  ecuadorLocalInputToIso,
  isoToEcuadorLocalInput,
  type GobeeScheduledNotification,
} from '@/lib/gobee/ecuadorGeoCatalog';
import {
  DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
  sanitizeRechargeAmountsList,
  type GobeeBasePromotionsConfig,
  type GobeeScheduledPromotion,
} from '@/lib/gobee/gobeePromotionsCatalog';

type AdminClient = Awaited<ReturnType<typeof createSupabaseAdminClient>>;

let tablesAvailableCache: { value: boolean; at: number } | null = null;

function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    /relation .* does not exist|could not find the table/i.test(err.message || '')
  );
}

async function tablesAvailable(admin: AdminClient): Promise<boolean> {
  if (tablesAvailableCache && Date.now() - tablesAvailableCache.at < 60_000) {
    return tablesAvailableCache.value;
  }
  const { error } = await admin.from('gobee_promociones_config').select('id').limit(1);
  const value = !isMissingTableError(error) && !error;
  tablesAvailableCache = { value, at: Date.now() };
  return value;
}

// ---------------------------------------------------------------------------
// Respaldo JSON (solo claves GoBee; nunca reescribe claves ajenas con datos viejos)
// ---------------------------------------------------------------------------
async function readJsonKey<T>(admin: AdminClient, key: string): Promise<T | undefined> {
  const { data } = await admin
    .from('parametros_globales')
    .select(`indirectos_default->${key}`)
    .eq('id', 1)
    .maybeSingle();
  const row = (data || {}) as Record<string, unknown>;
  return row[key] as T | undefined;
}

async function writeJsonKey(admin: AdminClient, key: string, value: unknown): Promise<string | null> {
  // Lectura inmediatamente previa a la escritura para minimizar pisado de otras claves
  const { data } = await admin
    .from('parametros_globales')
    .select('indirectos_default')
    .eq('id', 1)
    .maybeSingle();
  const current = ((data?.indirectos_default as Record<string, unknown>) || {}) as Record<string, unknown>;
  const { error } = await admin
    .from('parametros_globales')
    .update({ indirectos_default: { ...current, [key]: value }, updated_at: new Date().toISOString() })
    .eq('id', 1);
  return error ? error.message : null;
}

// ---------------------------------------------------------------------------
// Mapeos fila <-> modelo de la app
// ---------------------------------------------------------------------------
type NotifRow = {
  id: string;
  titulo: string;
  mensaje: string;
  audiencia: GobeeScheduledNotification['audiencia'];
  fecha_inicio: string;
  fecha_fin: string;
  alcance_zona: GobeeScheduledNotification['alcanceZona'];
  pais: string;
  provincia: string;
  ciudad: string;
  bono_recarga_min_usd: number | string | null;
  bono_regalo_usd: number | string | null;
  pausada: boolean;
  linked_promo_id: string | null;
  created_at: string;
};

function notifFromRow(r: NotifRow): GobeeScheduledNotification {
  return {
    id: r.id,
    titulo: r.titulo,
    mensaje: r.mensaje,
    audiencia: r.audiencia,
    fechaInicio: isoToEcuadorLocalInput(r.fecha_inicio),
    fechaFin: isoToEcuadorLocalInput(r.fecha_fin),
    alcanceZona: r.alcance_zona,
    pais: r.pais,
    provincia: r.provincia,
    ciudad: r.ciudad,
    bonoRecargaMinUSD: r.bono_recarga_min_usd != null ? Number(r.bono_recarga_min_usd) : undefined,
    bonoRegaloUSD: r.bono_regalo_usd != null ? Number(r.bono_regalo_usd) : undefined,
    pausada: r.pausada,
    createdAt: r.created_at,
  };
}

function notifToRow(n: GobeeScheduledNotification, extra?: { linkedPromoId?: string; createdBy?: string }) {
  return {
    id: n.id,
    titulo: n.titulo,
    mensaje: n.mensaje,
    audiencia: n.audiencia,
    fecha_inicio: ecuadorLocalInputToIso(n.fechaInicio),
    fecha_fin: ecuadorLocalInputToIso(n.fechaFin),
    alcance_zona: n.alcanceZona,
    pais: n.pais || 'Ecuador',
    provincia: n.provincia || '',
    ciudad: n.ciudad || '',
    bono_recarga_min_usd: n.bonoRecargaMinUSD ?? null,
    bono_regalo_usd: n.bonoRegaloUSD ?? null,
    pausada: Boolean(n.pausada),
    linked_promo_id: extra?.linkedPromoId ?? null,
    ...(extra?.createdBy ? { created_by: extra.createdBy } : {}),
  };
}

type PromoRow = {
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string;
  tipo: GobeeScheduledPromotion['tipo'];
  reward_mode: GobeeScheduledPromotion['rewardMode'];
  valor_porcentaje: number | string | null;
  valor_fijo_usd: number | string | null;
  recarga_minima_usd: number | string;
  tope_maximo_bono_usd: number | string | null;
  override_montos_usd: (number | string)[] | null;
  fecha_inicio: string;
  fecha_fin: string;
  prioridad: number;
  alcance_zona: GobeeScheduledPromotion['alcanceZona'];
  pais: string;
  provincia: string;
  ciudad: string;
  auto_notify_pasajeros: boolean;
  linked_notification_id: string | null;
  pausada: boolean;
  created_at: string;
  updated_at: string;
};

function promoFromRow(r: PromoRow): GobeeScheduledPromotion {
  return {
    id: r.id,
    codigo: r.codigo,
    titulo: r.titulo,
    descripcion: r.descripcion,
    tipo: r.tipo,
    rewardMode: r.reward_mode,
    valorPorcentaje: r.valor_porcentaje != null ? Number(r.valor_porcentaje) : undefined,
    valorFijoUSD: r.valor_fijo_usd != null ? Number(r.valor_fijo_usd) : undefined,
    recargaMinimaUSD: Number(r.recarga_minima_usd || 0),
    topeMaximoBonoUSD: r.tope_maximo_bono_usd != null ? Number(r.tope_maximo_bono_usd) : undefined,
    overrideRechargeAmountsUSD: Array.isArray(r.override_montos_usd)
      ? r.override_montos_usd.map(Number)
      : undefined,
    fechaInicio: isoToEcuadorLocalInput(r.fecha_inicio),
    fechaFin: isoToEcuadorLocalInput(r.fecha_fin),
    prioridad: r.prioridad,
    alcanceZona: r.alcance_zona,
    pais: r.pais,
    provincia: r.provincia,
    ciudad: r.ciudad,
    autoNotifyPassengers: r.auto_notify_pasajeros,
    linkedNotificationId: r.linked_notification_id || undefined,
    pausada: r.pausada,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function promoToRow(p: GobeeScheduledPromotion, createdBy?: string) {
  return {
    id: p.id,
    codigo: p.codigo,
    titulo: p.titulo,
    descripcion: p.descripcion,
    tipo: p.tipo,
    reward_mode: p.rewardMode,
    valor_porcentaje: p.valorPorcentaje ?? null,
    valor_fijo_usd: p.valorFijoUSD ?? null,
    recarga_minima_usd: p.recargaMinimaUSD || 0,
    tope_maximo_bono_usd: p.topeMaximoBonoUSD ?? null,
    override_montos_usd: p.overrideRechargeAmountsUSD ?? null,
    fecha_inicio: ecuadorLocalInputToIso(p.fechaInicio),
    fecha_fin: ecuadorLocalInputToIso(p.fechaFin),
    prioridad: p.prioridad,
    alcance_zona: p.alcanceZona,
    pais: p.pais || 'Ecuador',
    provincia: p.provincia || '',
    ciudad: p.ciudad || '',
    auto_notify_pasajeros: p.autoNotifyPassengers,
    linked_notification_id: p.linkedNotificationId ?? null,
    pausada: p.pausada,
    ...(createdBy ? { created_by: createdBy } : {}),
  };
}

// ---------------------------------------------------------------------------
// NOTIFICACIONES
// ---------------------------------------------------------------------------
export async function storeListNotifications(): Promise<GobeeScheduledNotification[]> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { data, error } = await admin
      .from('gobee_notificaciones')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return (data as NotifRow[]).map(notifFromRow);
  }
  const list = await readJsonKey<GobeeScheduledNotification[]>(admin, 'gobee_scheduled_notifications');
  return Array.isArray(list) ? list : [];
}

export async function storeUpsertNotification(
  n: GobeeScheduledNotification,
  extra?: { linkedPromoId?: string; createdBy?: string }
): Promise<void> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { error } = await admin.from('gobee_notificaciones').upsert(notifToRow(n, extra));
    if (error) throw new Error(error.message);
    return;
  }
  const list = (await readJsonKey<GobeeScheduledNotification[]>(admin, 'gobee_scheduled_notifications')) || [];
  const next = [n, ...list.filter((x) => x.id !== n.id)].slice(0, 300);
  const err = await writeJsonKey(admin, 'gobee_scheduled_notifications', next);
  if (err) throw new Error(err);
}

export async function storeSetNotificationPaused(id: string, paused?: boolean): Promise<void> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    let nextPaused = paused;
    if (nextPaused === undefined) {
      const { data } = await admin.from('gobee_notificaciones').select('pausada').eq('id', id).maybeSingle();
      nextPaused = !data?.pausada;
    }
    const { error } = await admin.from('gobee_notificaciones').update({ pausada: nextPaused }).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const list = (await readJsonKey<GobeeScheduledNotification[]>(admin, 'gobee_scheduled_notifications')) || [];
  const next = list.map((x) => (x.id === id ? { ...x, pausada: paused ?? !x.pausada } : x));
  const err = await writeJsonKey(admin, 'gobee_scheduled_notifications', next);
  if (err) throw new Error(err);
}

export async function storeDeleteNotification(id: string): Promise<void> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { error } = await admin.from('gobee_notificaciones').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const list = (await readJsonKey<GobeeScheduledNotification[]>(admin, 'gobee_scheduled_notifications')) || [];
  const err = await writeJsonKey(
    admin,
    'gobee_scheduled_notifications',
    list.filter((x) => x.id !== id)
  );
  if (err) throw new Error(err);
}

// ---------------------------------------------------------------------------
// PROMOCIONES PROGRAMADAS
// ---------------------------------------------------------------------------
export async function storeListPromotions(): Promise<GobeeScheduledPromotion[]> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { data, error } = await admin
      .from('gobee_promociones')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return (data as PromoRow[]).map(promoFromRow);
  }
  const list = await readJsonKey<GobeeScheduledPromotion[]>(admin, 'gobee_scheduled_promotions');
  return Array.isArray(list) ? list : [];
}

export async function storeGetPromotion(id: string): Promise<GobeeScheduledPromotion | undefined> {
  const list = await storeListPromotions();
  return list.find((p) => p.id === id);
}

export async function storeUpsertPromotion(p: GobeeScheduledPromotion, createdBy?: string): Promise<void> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { error } = await admin.from('gobee_promociones').upsert(promoToRow(p, createdBy));
    if (error) throw new Error(error.message);
    return;
  }
  const list = (await readJsonKey<GobeeScheduledPromotion[]>(admin, 'gobee_scheduled_promotions')) || [];
  const exists = list.some((x) => x.id === p.id);
  const next = exists ? list.map((x) => (x.id === p.id ? p : x)) : [p, ...list].slice(0, 300);
  const err = await writeJsonKey(admin, 'gobee_scheduled_promotions', next);
  if (err) throw new Error(err);
}

export async function storeDeletePromotion(id: string): Promise<void> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { error } = await admin.from('gobee_promociones').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const list = (await readJsonKey<GobeeScheduledPromotion[]>(admin, 'gobee_scheduled_promotions')) || [];
  const err = await writeJsonKey(
    admin,
    'gobee_scheduled_promotions',
    list.filter((x) => x.id !== id)
  );
  if (err) throw new Error(err);
}

// ---------------------------------------------------------------------------
// CONFIGURACIÓN BASE PERMANENTE
// ---------------------------------------------------------------------------
export async function storeGetBaseConfig(): Promise<GobeeBasePromotionsConfig> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { data } = await admin.from('gobee_promociones_config').select('*').eq('id', 1).maybeSingle();
    if (data) {
      return {
        welcomeFreeRideEnabled: Boolean(data.welcome_free_ride_enabled),
        welcomeFreeRideUSD: Number(data.welcome_free_ride_usd),
        firstRechargeBonusEnabled: Boolean(data.first_recharge_enabled),
        firstRechargeBonusPct: Number(data.first_recharge_pct),
        firstRechargeMinUSD: Number(data.first_recharge_min_usd),
        firstRechargeMaxBonusUSD: Number(data.first_recharge_max_bonus_usd),
        rechargeAmountsUSD: sanitizeRechargeAmountsList(data.montos_recarga_usd),
        maxPromoPerTripUSD: Number(data.max_promo_per_trip_usd),
        updatedAt: String(data.updated_at),
      };
    }
    return { ...DEFAULT_GOBEE_BASE_PROMOS_CONFIG };
  }
  const stored = await readJsonKey<Partial<GobeeBasePromotionsConfig>>(admin, 'gobee_promotions_config');
  return {
    ...DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
    ...(stored || {}),
    rechargeAmountsUSD: sanitizeRechargeAmountsList(
      stored?.rechargeAmountsUSD ?? DEFAULT_GOBEE_BASE_PROMOS_CONFIG.rechargeAmountsUSD
    ),
  };
}

export async function storeSaveBaseConfig(cfg: GobeeBasePromotionsConfig, updatedBy?: string): Promise<void> {
  const admin = await createSupabaseAdminClient();
  if (await tablesAvailable(admin)) {
    const { error } = await admin.from('gobee_promociones_config').upsert({
      id: 1,
      welcome_free_ride_enabled: cfg.welcomeFreeRideEnabled,
      welcome_free_ride_usd: cfg.welcomeFreeRideUSD,
      first_recharge_enabled: cfg.firstRechargeBonusEnabled,
      first_recharge_pct: cfg.firstRechargeBonusPct,
      first_recharge_min_usd: cfg.firstRechargeMinUSD,
      first_recharge_max_bonus_usd: cfg.firstRechargeMaxBonusUSD,
      montos_recarga_usd: cfg.rechargeAmountsUSD,
      max_promo_per_trip_usd: cfg.maxPromoPerTripUSD,
      ...(updatedBy ? { updated_by: updatedBy } : {}),
    });
    if (error) throw new Error(error.message);
    return;
  }
  const err = await writeJsonKey(admin, 'gobee_promotions_config', cfg);
  if (err) throw new Error(err);
}

/** Indica al panel admin qué almacenamiento está activo. */
export async function storeBackendLabel(): Promise<'tablas' | 'json'> {
  const admin = await createSupabaseAdminClient();
  return (await tablesAvailable(admin)) ? 'tablas' : 'json';
}
