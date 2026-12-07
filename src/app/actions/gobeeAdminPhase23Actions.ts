'use server';

import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

async function recordAdminAuditLog(params: {
  actorId: string;
  actorEmail?: string;
  actorRole: string;
  actionType: string;
  targetTable?: string;
  targetId?: string;
  beforeState?: unknown;
  afterState?: unknown;
}) {
  try {
    const admin = createAdminClient();
    await admin.from('gobee_security_audit_log').insert({
      actor_id: params.actorId,
      actor_email: params.actorEmail || null,
      actor_role: params.actorRole,
      action_type: params.actionType,
      target_table: params.targetTable || null,
      target_id: params.targetId || null,
      before_state: params.beforeState ?? null,
      after_state: params.afterState ?? null,
    });
  } catch {
    // Non-blocking if migration not yet applied
  }
}

/* ============================================================================
 * 1. DESPACHO MULTI-VERTICAL & BACKHAUL
 * ========================================================================== */

export interface LiveDispatchItem {
  id: string;
  origen: string;
  destino: string;
  status: string;
  vertical: string;
  tarifa: number;
  conductor_nombre: string | null;
  conductor_placa: string | null;
  tipo_vehiculo: string | null;
  es_backhaul: boolean;
  created_at: string;
}

export async function listLiveDispatchQueueAction(
  verticalFilter = 'todas',
  statusFilter = 'todas'
): Promise<{ success: boolean; items: LiveDispatchItem[]; error?: string }> {
  try {
    await requireMasterAdmin();
    const admin = createAdminClient();

    let query = admin
      .from('fletes_solicitudes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (statusFilter !== 'todas') {
      query = query.eq('status', statusFilter);
    }

    const { data, error } = await query;
    if (error) return { success: false, items: [], error: error.message };

    const items: LiveDispatchItem[] = (data || [])
      .map((row: Record<string, unknown>) => ({
        id: String(row.id),
        origen: String(row.origen || ''),
        destino: String(row.destino || ''),
        status: String(row.status || 'pendiente'),
        vertical: String(row.vertical || (row.material ? 'flete_mtop' : 'viaje')),
        tarifa: Number(row.tarifa_acordada ?? row.tarifa ?? 0),
        conductor_nombre: row.conductor_nombre ? String(row.conductor_nombre) : null,
        conductor_placa: row.conductor_placa ? String(row.conductor_placa) : null,
        tipo_vehiculo: row.tipo_vehiculo ? String(row.tipo_vehiculo) : null,
        es_backhaul: Boolean(row.es_backhaul),
        created_at: String(row.created_at || ''),
      }))
      .filter((item) => verticalFilter === 'todas' || item.vertical === verticalFilter);

    return { success: true, items };
  } catch (err) {
    return {
      success: false,
      items: [],
      error: err instanceof Error ? err.message : 'Error listando despacho en vivo',
    };
  }
}

export async function reassignDispatchDriverAction(
  solicitudId: string,
  conductorId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireMasterAdmin();
    const admin = createAdminClient();

    const { data: driver, error: drvErr } = await admin
      .from('fletes_conductores')
      .select('id, nombre, placa, telefono')
      .eq('id', conductorId)
      .single();

    if (drvErr || !driver) {
      return { success: false, error: 'Conductor no encontrado' };
    }

    const { error } = await admin
      .from('fletes_solicitudes')
      .update({
        conductor_id: driver.id,
        conductor_nombre: driver.nombre,
        conductor_placa: driver.placa,
        conductor_telefono: driver.telefono,
        status: 'aceptada',
        updated_at: new Date().toISOString(),
      })
      .eq('id', solicitudId);

    if (error) return { success: false, error: error.message };

    await recordAdminAuditLog({
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      actorRole: auth.role,
      actionType: 'REASSIGN_DISPATCH_DRIVER',
      targetTable: 'fletes_solicitudes',
      targetId: solicitudId,
      afterState: { conductor_id: driver.id, placa: driver.placa },
    });

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error reasignando conductor',
    };
  }
}

/* ============================================================================
 * 2. RENTA DE VEHÍCULOS (ESTILO TURO) & GARANTÍAS ESCROW
 * ========================================================================== */

export interface AdminRentaVehicle {
  id: string;
  marca: string;
  modelo: string;
  placa: string;
  modalidad: string;
  tarifa_dia_usd: number;
  disponible: boolean;
  ciudad: string;
}

export interface AdminRentaBooking {
  id: string;
  vehiculo_id: string;
  estado: string;
  modalidad_chofer: string;
  total_usd: number;
  abono_usd: number;
  deposito_garantia_usd: number;
  pin_desbloqueo: string | null;
  fecha_inicio: string;
  fecha_fin: string;
}

export async function listRentaFleetAndBookingsAction(): Promise<{
  success: boolean;
  vehicles: AdminRentaVehicle[];
  bookings: AdminRentaBooking[];
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = createAdminClient();

    const [vehRes, bookRes] = await Promise.all([
      admin.from('fletes_vehiculos').select('*').limit(100),
      admin.from('fletes_reservas_renta').select('*').order('created_at', { ascending: false }).limit(100),
    ]);

    const vehicles: AdminRentaVehicle[] = (vehRes.data || []).map((v: Record<string, unknown>) => ({
      id: String(v.id),
      marca: String(v.marca || 'Vehículo'),
      modelo: String(v.modelo || 'GoBee'),
      placa: String(v.placa || 'S/P'),
      modalidad: String(v.modalidad || 'RENTA_TEMPORAL'),
      tarifa_dia_usd: Number(v.tarifa_dia_usd ?? v.precio_dia ?? 0),
      disponible: Boolean(v.disponible ?? true),
      ciudad: String(v.ciudad || 'Quito'),
    }));

    const bookings: AdminRentaBooking[] = (bookRes.data || []).map((b: Record<string, unknown>) => ({
      id: String(b.id),
      vehiculo_id: String(b.vehiculo_id || ''),
      estado: String(b.estado || 'pendiente'),
      modalidad_chofer: String(b.modalidad_chofer || 'SIN_CHOFER'),
      total_usd: Number(b.total_usd || 0),
      abono_usd: Number(b.abono_usd || 0),
      deposito_garantia_usd: Number(b.deposito_garantia_usd ?? b.deposito_garantia ?? 0),
      pin_desbloqueo: b.pin_desbloqueo ? String(b.pin_desbloqueo) : null,
      fecha_inicio: String(b.fecha_inicio || b.created_at || ''),
      fecha_fin: String(b.fecha_fin || ''),
    }));

    return { success: true, vehicles, bookings };
  } catch (err) {
    return {
      success: false,
      vehicles: [],
      bookings: [],
      error: err instanceof Error ? err.message : 'Error listando módulo de Renta',
    };
  }
}

export async function resolveRentaEscrowDepositAction(
  reservaId: string,
  decision: 'liberado_cliente' | 'ejecutado_danos',
  notes: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireMasterAdmin();
    const admin = createAdminClient();

    const nextEstado = decision === 'liberado_cliente' ? 'completada' : 'disputa_danos';
    await admin
      .from('fletes_reservas_renta')
      .update({ estado: nextEstado, updated_at: new Date().toISOString() })
      .eq('id', reservaId);

    await admin
      .from('fletes_renta_garantias_escrow')
      .upsert({
        reserva_id: reservaId,
        estado: decision,
        notas_resolucion: notes,
        resuelto_por_admin_id: auth.user.id,
        updated_at: new Date().toISOString(),
      })
      .then(() => {}, () => {});

    await recordAdminAuditLog({
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      actorRole: auth.role,
      actionType: 'RESOLVE_RENTA_ESCROW',
      targetTable: 'fletes_reservas_renta',
      targetId: reservaId,
      afterState: { decision, notes },
    });

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error resolviendo garantía de renta',
    };
  }
}

/* ============================================================================
 * 3. CENTRO SOS, TELEMETRÍA FORENSE, KYC BIOMÉTRICO & UAFE
 * ========================================================================== */

export interface AdminSosAlert {
  id: string;
  user_id: string | null;
  role: string;
  lat: number | null;
  lng: number | null;
  status: string;
  reason: string | null;
  created_at: string;
}

export interface UafeComplianceFlag {
  subject: string;
  totalVolumeUSD: number;
  exceedsResu10k: boolean;
  txCount: number;
}

export async function listSecuritySosAndUafeAction(): Promise<{
  success: boolean;
  sosAlerts: AdminSosAlert[];
  uafeFlags: UafeComplianceFlag[];
  auditLogs: Array<{ id: string; actor_email: string | null; action_type: string; target_id: string | null; created_at: string }>;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = createAdminClient();

    const [sosRes, rideSosRes, legacySosRes, ledgerRes, auditRes] = await Promise.all([
      admin.from('fletes_alertas_sos').select('*').order('created_at', { ascending: false }).limit(50),
      admin.from('sos_alerts').select('*').order('created_at', { ascending: false }).limit(50),
      admin.from('fletes_sos_alerts').select('*').order('created_at', { ascending: false }).limit(50),
      admin.from('parametros_globales').select('indirectos_default').eq('id', 1).maybeSingle(),
      admin.from('gobee_security_audit_log').select('id, actor_email, action_type, target_id, created_at').order('created_at', { ascending: false }).limit(30),
    ]);

    const sosAlerts: AdminSosAlert[] = [
      ...(rideSosRes.data || []).map((s: Record<string, unknown>) => ({
        id: String(s.id),
        user_id: s.reporter_user_id ? String(s.reporter_user_id) : null,
        role: String(s.triggered_by || 'PASSENGER').toLowerCase() === 'driver' ? 'conductor' : 'pasajero',
        lat: null,
        lng: null,
        status: String(s.status || 'ACTIVE').toUpperCase() === 'RESOLVED' ? 'resuelta' : 'activa',
        reason: s.is_silent ? 'SOS Silencioso (En Viaje)' : 'SOS En Viaje',
        created_at: String(s.created_at || ''),
      })),
      ...(legacySosRes.data || []).map((s: Record<string, unknown>) => ({
        id: String(s.id),
        user_id: s.user_id ? String(s.user_id) : null,
        role: String(s.role || 'customer').toLowerCase() === 'driver' ? 'conductor' : 'pasajero',
        lat: typeof s.lat === 'number' ? s.lat : null,
        lng: typeof s.lng === 'number' ? s.lng : null,
        status: String(s.status || 'OPEN').toUpperCase() === 'RESOLVED' ? 'resuelta' : 'activa',
        reason: s.alert_type ? String(s.alert_type) : 'manual_sos',
        created_at: String(s.created_at || ''),
      })),
      ...(sosRes.data || []).map((s: Record<string, unknown>) => ({
        id: String(s.id),
        user_id: s.user_id ? String(s.user_id) : null,
        role: String(s.role || 'pasajero'),
        lat: typeof s.lat === 'number' ? s.lat : null,
        lng: typeof s.lng === 'number' ? s.lng : null,
        status: String(s.status || 'activa'),
        reason: s.reason ? String(s.reason) : null,
        created_at: String(s.created_at || ''),
      })),
    ].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

    // UAFE RESU ($10,000 USD monthly accumulation check)
    const volumeBySubject = new Map<string, { total: number; count: number }>();
    const ledgerWrapper = ledgerRes.data?.indirectos_default as
      | {
          gobee_fintech_ledger?: {
            autonomousRecharges?: Array<{ userEmail?: string; amountUSD?: number }>;
            withdrawals?: Array<{ plate?: string; driverName?: string; amountUSD?: number }>;
          };
        }
      | undefined;
    const ledger = ledgerWrapper?.gobee_fintech_ledger;
    for (const r of ledger?.autonomousRecharges || []) {
      const key = r.userEmail || 'usuario';
      const cur = volumeBySubject.get(key) || { total: 0, count: 0 };
      cur.total += Number(r.amountUSD || 0);
      cur.count += 1;
      volumeBySubject.set(key, cur);
    }
    for (const w of ledger?.withdrawals || []) {
      const key = `${w.driverName || 'Conductor'} (${w.plate || 'S/P'})`;
      const cur = volumeBySubject.get(key) || { total: 0, count: 0 };
      cur.total += Number(w.amountUSD || 0);
      cur.count += 1;
      volumeBySubject.set(key, cur);
    }

    const uafeFlags: UafeComplianceFlag[] = Array.from(volumeBySubject.entries())
      .map(([subject, stat]) => ({
        subject,
        totalVolumeUSD: Number(stat.total.toFixed(2)),
        exceedsResu10k: stat.total >= 10000,
        txCount: stat.count,
      }))
      .sort((a, b) => b.totalVolumeUSD - a.totalVolumeUSD)
      .slice(0, 15);

    const auditLogs = (auditRes.data || []).map((a: Record<string, unknown>) => ({
      id: String(a.id),
      actor_email: a.actor_email ? String(a.actor_email) : null,
      action_type: String(a.action_type || ''),
      target_id: a.target_id ? String(a.target_id) : null,
      created_at: String(a.created_at || ''),
    }));

    return { success: true, sosAlerts, uafeFlags, auditLogs };
  } catch (err) {
    return {
      success: false,
      sosAlerts: [],
      uafeFlags: [],
      auditLogs: [],
      error: err instanceof Error ? err.message : 'Error cargando Centro SOS y UAFE',
    };
  }
}

export async function resolveSosAlertAdminAction(
  alertId: string,
  resolutionNote: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireMasterAdmin();
    const admin = createAdminClient();

    const { error } = await admin
      .from('fletes_alertas_sos')
      .update({ status: 'resuelta', updated_at: new Date().toISOString() })
      .eq('id', alertId);

    if (error) return { success: false, error: error.message };

    await recordAdminAuditLog({
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      actorRole: auth.role,
      actionType: 'RESOLVE_SOS_ALERT',
      targetTable: 'fletes_alertas_sos',
      targetId: alertId,
      afterState: { status: 'resuelta', resolutionNote },
    });

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error resolviendo alerta SOS',
    };
  }
}

/* ============================================================================
 * 4. CRM PASAJEROS, TICKETS/DISPUTAS, FEATURE FLAGS & COPILOTO IA
 * ========================================================================== */

export interface AdminFeatureFlag {
  flag_key: string;
  label: string;
  description: string | null;
  scope_city: string;
  enabled: boolean;
}

export interface AdminSupportTicket {
  id: string;
  trip_id: string | null;
  user_email: string | null;
  category: string;
  subject: string;
  status: string;
  refund_usd: number;
  created_at: string;
}

export async function listCrmTicketsAndFlagsAction(): Promise<{
  success: boolean;
  tickets: AdminSupportTicket[];
  flags: AdminFeatureFlag[];
  ridersCount: number;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = createAdminClient();

    const [ticketsRes, flagsRes, ledgerRes] = await Promise.all([
      admin.from('gobee_support_tickets').select('*').order('created_at', { ascending: false }).limit(50),
      admin.from('gobee_feature_flags').select('*').order('flag_key', { ascending: true }),
      admin.from('parametros_globales').select('indirectos_default').eq('id', 1).maybeSingle(),
    ]);

    const tickets: AdminSupportTicket[] = (ticketsRes.data || []).map((t: Record<string, unknown>) => ({
      id: String(t.id),
      trip_id: t.trip_id ? String(t.trip_id) : null,
      user_email: t.user_email ? String(t.user_email) : null,
      category: String(t.category || 'tarifa'),
      subject: String(t.subject || ''),
      status: String(t.status || 'abierto'),
      refund_usd: Number(t.refund_usd || 0),
      created_at: String(t.created_at || ''),
    }));

    const flags: AdminFeatureFlag[] = (flagsRes.data || []).map((f: Record<string, unknown>) => ({
      flag_key: String(f.flag_key),
      label: String(f.label || f.flag_key),
      description: f.description ? String(f.description) : null,
      scope_city: String(f.scope_city || 'Nacional'),
      enabled: Boolean(f.enabled),
    }));

    const ledgerWrapper = ledgerRes.data?.indirectos_default as
      | { gobee_fintech_ledger?: { clientWallets?: Record<string, unknown> } }
      | undefined;
    const ridersCount = Object.keys(ledgerWrapper?.gobee_fintech_ledger?.clientWallets || {}).length;

    return { success: true, tickets, flags, ridersCount };
  } catch (err) {
    return {
      success: false,
      tickets: [],
      flags: [],
      ridersCount: 0,
      error: err instanceof Error ? err.message : 'Error cargando CRM, Tickets y Flags',
    };
  }
}

export async function toggleFeatureFlagAction(
  flagKey: string,
  enabled: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireMasterAdmin();
    const admin = createAdminClient();

    const { error } = await admin
      .from('gobee_feature_flags')
      .update({ enabled, updated_at: new Date().toISOString() })
      .eq('flag_key', flagKey);

    if (error) return { success: false, error: error.message };

    await recordAdminAuditLog({
      actorId: auth.user.id,
      actorEmail: auth.user.email,
      actorRole: auth.role,
      actionType: 'TOGGLE_FEATURE_FLAG',
      targetTable: 'gobee_feature_flags',
      targetId: flagKey,
      afterState: { enabled },
    });

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error actualizando feature flag',
    };
  }
}

export async function runGobeeAiCopilotQueryAction(question: string): Promise<{
  success: boolean;
  answer: string;
  recommendedAction?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = createAdminClient();

    const [solicitudesRes, driversRes, sosRes] = await Promise.all([
      admin.from('fletes_solicitudes').select('status, tarifa, vertical').limit(300),
      admin.from('fletes_conductores').select('estado_activo, saldo_billetera'),
      admin.from('fletes_alertas_sos').select('status').eq('status', 'activa'),
    ]);

    const rows = solicitudesRes.data || [];
    const pending = rows.filter((r) => r.status === 'pendiente').length;
    const cancelled = rows.filter((r) => r.status === 'cancelada').length;
    const completed = rows.filter((r) => ['completada', 'pagada'].includes(String(r.status))).length;
    const drivers = driversRes.data || [];
    const activeDrivers = drivers.filter((d) => Boolean(d.estado_activo)).length;
    const lowBalanceDrivers = drivers.filter((d) => Number(d.saldo_billetera || 0) < 5).length;
    const activeSos = (sosRes.data || []).length;

    const q = question.toLowerCase();
    let answer = `Diagnóstico en tiempo real: ${activeDrivers}/${drivers.length} conductores activos, ${pending} solicitudes pendientes, ${completed} completadas y ${cancelled} canceladas.`;
    let recommendedAction = 'Mantener monitoreo operativo estándar.';

    if (activeSos > 0) {
      answer += ` ⚠️ Hay ${activeSos} alerta(s) SOS activa(s) esperando atención inmediata.`;
      recommendedAction = 'Atender inmediatamente la pestaña Centro SOS & Telemetría.';
    } else if (q.includes('cancel') || q.includes('match') || pending > activeDrivers) {
      answer += ` Ratio demanda/oferta actual: ${pending} pendientes vs ${activeDrivers} activos. ${lowBalanceDrivers} conductores tienen saldo < $5.00 USD y no pueden recibir viajes con comisión.`;
      recommendedAction =
        'Activar campaña de recarga rápida para conductores con saldo < $5 y habilitar bandas P2P dinámicas.';
    } else if (q.includes('margen') || q.includes('promo')) {
      answer += ` Las categorías GoBee operan con comisiones reales del 10% al 15% (promedio 13.5%). El límite máximo auto-financiado de bono sin subsidio CAC es ~15.6%.`;
      recommendedAction = 'Verificar que ninguna campaña supere el 15% sin presupuesto CAC explícito.';
    }

    return { success: true, answer, recommendedAction };
  } catch (err) {
    return {
      success: false,
      answer: err instanceof Error ? err.message : 'Error ejecutando Copiloto IA',
    };
  }
}
