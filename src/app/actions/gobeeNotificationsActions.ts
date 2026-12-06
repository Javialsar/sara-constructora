'use server';

// ============================================================================
// SERVER ACTIONS: MOTOR DE NOTIFICACIONES PROGRAMADAS Y ZONIFICADAS GOBEE
// Persistencia en tablas dedicadas (gobee_notificaciones) vía gobeePromoNotifStore
// con respaldo automático al JSON si aún no se ejecuta la migración SQL.
// ============================================================================

import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import {
  computeNotificationExecutionStatus,
  doesNotificationMatchUserZone,
  type GobeeAudienceTarget,
  type GobeeScheduledNotification,
  type GobeeZoneScope,
} from '@/lib/gobee/ecuadorGeoCatalog';
import {
  storeDeleteNotification,
  storeListNotifications,
  storeSetNotificationPaused,
  storeUpsertNotification,
} from '@/lib/gobee/gobeePromoNotifStore';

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
    const list = await storeListNotifications();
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
    const auth = await requireMasterAdmin();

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

    await storeUpsertNotification(newItem, { createdBy: auth.user.id });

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
    await storeSetNotificationPaused(id);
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
    await storeDeleteNotification(id);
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
    const list = await storeListNotifications();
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
