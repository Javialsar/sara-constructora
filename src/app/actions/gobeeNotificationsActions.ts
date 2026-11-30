'use server';

// ============================================================================
// SERVER ACTIONS: MOTOR DE NOTIFICACIONES PROGRAMADAS Y ZONIFICADAS GOBEE
// Almacenamiento persistente en Supabase + Ejecución automática por fechaInicio /
// fechaFin, audiencia (pasajero | conductor | ambos) y zona (país | provincia | ciudad)
// ============================================================================

import { createSupabaseAdminClient } from '@/lib/supabase-server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import {
  computeNotificationExecutionStatus,
  doesNotificationMatchUserZone,
  type GobeeAudienceTarget,
  type GobeeScheduledNotification,
  type GobeeZoneScope,
} from '@/lib/gobee/ecuadorGeoCatalog';
import { createGobeeRechargePromoAction } from './gobeeEcosystemWalletActions';

function buildSeedNotifications(): GobeeScheduledNotification[] {
  const now = new Date();
  const startIso = new Date(now.getTime() - 86400000).toISOString().slice(0, 16);
  const endYearIso = new Date(now.getFullYear(), 11, 31, 23, 59).toISOString().slice(0, 16);

  return [
    {
      id: 'GBN-SEED-NAVIDAD',
      titulo: '🎄 Promo Navidad GoBee: Recarga $10 y recibe +$3.00 Gratis',
      mensaje:
        'Recarga $10.00 USD o más en tu Billetera GoBee y recibe un viaje gratis de hasta $3.00 USD acreditado al instante.',
      audiencia: 'pasajero',
      fechaInicio: startIso,
      fechaFin: endYearIso,
      alcanceZona: 'pais',
      pais: 'Ecuador',
      provincia: '',
      ciudad: '',
      bonoRecargaMinUSD: 10,
      bonoRegaloUSD: 3,
      pausada: false,
      createdAt: now.toISOString(),
    },
    {
      id: 'GBN-SEED-CONDUCTOR',
      titulo: '🚘 Alta Demanda GoBee: Saldo de Retiro Bancario Activo',
      mensaje:
        'Conéctate en tu ciudad: todos los viajes pagados con Billetera GoBee acreditan tu ganancia neta directo a tu Saldo de Retiro bancario.',
      audiencia: 'conductor',
      fechaInicio: startIso,
      fechaFin: endYearIso,
      alcanceZona: 'todos',
      pais: 'Ecuador',
      provincia: '',
      ciudad: '',
      pausada: false,
      createdAt: now.toISOString(),
    },
  ];
}

async function readScheduledNotificationsStore(): Promise<{
  list: GobeeScheduledNotification[];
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

  const stored = rawIndirectos.gobee_scheduled_notifications as
    | GobeeScheduledNotification[]
    | undefined;

  if (!Array.isArray(stored)) {
    const seeded = buildSeedNotifications();
    await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_scheduled_notifications: seeded,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);
    return { list: seeded, rawIndirectos };
  }

  return { list: stored, rawIndirectos };
}

async function writeScheduledNotificationsStore(
  list: GobeeScheduledNotification[],
  rawIndirectos: Record<string, unknown>
): Promise<void> {
  const admin = await createSupabaseAdminClient();
  await admin
    .from('parametros_globales')
    .update({
      indirectos_default: {
        ...rawIndirectos,
        gobee_scheduled_notifications: list,
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1);
}

/**
 * Lista todas las notificaciones almacenadas para el Panel Administrativo de Sara-Viajes (GoBee).
 */
export async function listAdminGobeeNotificationsAction(): Promise<{
  success: boolean;
  notifications: GobeeScheduledNotification[];
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const { list } = await readScheduledNotificationsStore();
    return {
      success: true,
      notifications: list,
    };
  } catch (err: unknown) {
    return {
      success: false,
      notifications: [],
      error: err instanceof Error ? err.message : 'Error al cargar notificaciones programadas',
    };
  }
}

/**
 * Almacena y programa una nueva notificación con ejecución automática por fechas, audiencia y zonificación.
 */
export async function createScheduledGobeeNotificationAction(input: {
  titulo: string;
  mensaje: string;
  audiencia: GobeeAudienceTarget;
  fechaInicio: string;
  fechaFin: string;
  alcanceZona: GobeeZoneScope;
  pais?: string;
  provincia?: string;
  ciudad?: string;
  bonoRecargaMinUSD?: number;
  bonoRegaloUSD?: number;
}): Promise<{
  success: boolean;
  notification?: GobeeScheduledNotification;
  error?: string;
}> {
  try {
    await requireMasterAdmin();

    const titulo = (input.titulo || '').trim();
    const mensaje = (input.mensaje || '').trim();
    if (!titulo || !mensaje) {
      return { success: false, error: 'Ingresa el título y el mensaje de la notificación.' };
    }
    if (!input.fechaInicio || !input.fechaFin) {
      return { success: false, error: 'Selecciona la fecha de inicio y la fecha final.' };
    }

    const startMs = new Date(input.fechaInicio).getTime();
    const endMs = new Date(input.fechaFin).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return {
        success: false,
        error: 'La fecha final debe ser posterior a la fecha de inicio.',
      };
    }

    const { list, rawIndirectos } = await readScheduledNotificationsStore();
    const nowIso = new Date().toISOString();

    const newItem: GobeeScheduledNotification = {
      id: `GBN-${Date.now().toString().slice(-6)}`,
      titulo,
      mensaje,
      audiencia: input.audiencia,
      fechaInicio: input.fechaInicio,
      fechaFin: input.fechaFin,
      alcanceZona: input.alcanceZona,
      pais: input.alcanceZona === 'todos' ? 'Todos' : (input.pais || 'Ecuador').trim(),
      provincia:
        input.alcanceZona === 'provincia' || input.alcanceZona === 'ciudad'
          ? (input.provincia || '').trim()
          : '',
      ciudad: input.alcanceZona === 'ciudad' ? (input.ciudad || '').trim() : '',
      bonoRecargaMinUSD:
        input.bonoRecargaMinUSD && input.bonoRecargaMinUSD > 0
          ? Number(input.bonoRecargaMinUSD)
          : undefined,
      bonoRegaloUSD:
        input.bonoRegaloUSD && input.bonoRegaloUSD > 0 ? Number(input.bonoRegaloUSD) : undefined,
      pausada: false,
      createdAt: nowIso,
    };

    const updated = [newItem, ...list].slice(0, 300);
    await writeScheduledNotificationsStore(updated, rawIndirectos);

    // Si incluye bono promocional de recarga para pasajeros, sincronizar regla con la Billetera
    if (
      (input.audiencia === 'pasajero' || input.audiencia === 'ambos') &&
      newItem.bonoRecargaMinUSD &&
      newItem.bonoRegaloUSD
    ) {
      await createGobeeRechargePromoAction({
        title: newItem.titulo,
        description: newItem.mensaje,
        minRechargeUSD: newItem.bonoRecargaMinUSD,
        bonusUSD: newItem.bonoRegaloUSD,
      });
    }

    return {
      success: true,
      notification: newItem,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo almacenar la notificación',
    };
  }
}

/**
 * Pausar o reanudar manualmente una notificación almacenada.
 */
export async function togglePauseGobeeNotificationAction(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const { list, rawIndirectos } = await readScheduledNotificationsStore();
    const next = list.map((item) =>
      item.id === id ? { ...item, pausada: !item.pausada } : item
    );
    await writeScheduledNotificationsStore(next, rawIndirectos);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al actualizar estado',
    };
  }
}

/**
 * Eliminar una notificación almacenada.
 */
export async function deleteGobeeNotificationAction(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const { list, rawIndirectos } = await readScheduledNotificationsStore();
    const next = list.filter((item) => item.id !== id);
    await writeScheduledNotificationsStore(next, rawIndirectos);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al eliminar notificación',
    };
  }
}

/**
 * EJECUCIÓN AUTOMÁTICA EN LA CAMPANITA DE PASAJEROS Y CONDUCTORES:
 * Devuelve únicamente las notificaciones cuya ventana (fechaInicio <= ahora <= fechaFin)
 * está activa en este instante y coinciden con el rol (pasajero/conductor/ambos) y zona geográfica.
 */
export async function getActiveZonedNotificationsForBellAction(params: {
  role: 'cliente' | 'conductor';
  pais?: string;
  provincia?: string;
  ciudad?: string;
}): Promise<GobeeScheduledNotification[]> {
  try {
    const { list } = await readScheduledNotificationsStore();
    const now = new Date();
    const expectedAudience: GobeeAudienceTarget =
      params.role === 'conductor' ? 'conductor' : 'pasajero';

    return list.filter((n) => {
      const status = computeNotificationExecutionStatus(n, now);
      if (status !== 'en_ejecucion') return false;

      const matchesRole = n.audiencia === 'ambos' || n.audiencia === expectedAudience;
      if (!matchesRole) return false;

      return doesNotificationMatchUserZone(n, {
        pais: params.pais || 'Ecuador',
        provincia: params.provincia,
        ciudad: params.ciudad,
      });
    });
  } catch {
    return [];
  }
}
