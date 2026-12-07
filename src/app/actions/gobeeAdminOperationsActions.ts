'use server';

import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchGobeeAdminDirectoryData } from '@/lib/gobee/adminDirectoryService';

export interface GobeeDailySeriesPoint {
  dateKey: string;
  label: string;
  tripsCount: number;
  grossRevenueUsd: number;
}

export interface GobeeDashboardMetrics {
  totalDrivers: number;
  activeDrivers: number;
  blockedDrivers: number;
  totalDriverWalletUsd: number;
  totalTrips: number;
  completedTrips: number;
  activeTrips: number;
  cancelledTrips: number;
  grossTripVolumeUsd: number;
  estimatedCommissionsUsd: number;
  totalRechargesUsd: number;
  totalRentals: number;
  activeRentals: number;
  rentalVolumeUsd: number;
  dailySeries: GobeeDailySeriesPoint[];
  generatedAt: string;
}

const DAY_LABELS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export async function getGobeeDashboardMetricsAction(): Promise<{
  success: boolean;
  metrics?: GobeeDashboardMetrics;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const admin = createAdminClient();

    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const [driversRes, tripsRes, rentalsRes, ledgerRes] = await Promise.all([
      admin.from('fletes_conductores').select('id, estado_activo, saldo_billetera'),
      admin
        .from('fletes_solicitudes')
        .select('id, status, tarifa, tarifa_acordada, created_at')
        .order('created_at', { ascending: false })
        .limit(1000),
      admin
        .from('fletes_reservas_renta')
        .select('id, estado, total_usd, abono_usd, created_at')
        .limit(500),
      admin
        .from('parametros_globales')
        .select('indirectos_default')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const drivers = Array.isArray(driversRes.data) ? driversRes.data : [];
    const totalDrivers = drivers.length;
    const activeDrivers = drivers.filter((d) => Boolean(d.estado_activo)).length;
    const blockedDrivers = totalDrivers - activeDrivers;
    const totalDriverWalletUsd = Number(
      drivers.reduce((acc, d) => acc + (Number(d.saldo_billetera) || 0), 0).toFixed(2)
    );

    const trips = Array.isArray(tripsRes.data) ? tripsRes.data : [];
    const completedStatuses = new Set(['completada', 'pagada', 'finalizado']);
    const activeStatuses = new Set(['pendiente', 'aceptada', 'en_curso']);
    const cancelledStatuses = new Set(['cancelada', 'rechazada']);

    let completedTrips = 0;
    let activeTrips = 0;
    let cancelledTrips = 0;
    let grossTripVolumeUsd = 0;

    // Build 7-day map
    const dailyMap = new Map<string, GobeeDailySeriesPoint>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dateKey = d.toISOString().slice(0, 10);
      dailyMap.set(dateKey, {
        dateKey,
        label: DAY_LABELS_ES[d.getDay()],
        tripsCount: 0,
        grossRevenueUsd: 0,
      });
    }

    for (const t of trips) {
      const st = String(t.status || 'pendiente').toLowerCase();
      const fare = Number(t.tarifa_acordada ?? t.tarifa ?? 0) || 0;

      if (completedStatuses.has(st)) {
        completedTrips++;
        grossTripVolumeUsd += fare;
      } else if (activeStatuses.has(st)) {
        activeTrips++;
      } else if (cancelledStatuses.has(st)) {
        cancelledTrips++;
      }

      if (t.created_at) {
        const key = String(t.created_at).slice(0, 10);
        const point = dailyMap.get(key);
        if (point && !cancelledStatuses.has(st)) {
          point.tripsCount += 1;
          point.grossRevenueUsd = Number((point.grossRevenueUsd + fare).toFixed(2));
        }
      }
    }

    const rentals = Array.isArray(rentalsRes.data) ? rentalsRes.data : [];
    const totalRentals = rentals.length;
    const activeRentals = rentals.filter((r) =>
      ['confirmada', 'en_curso', 'reservada', 'pendiente'].includes(String(r.estado || '').toLowerCase())
    ).length;
    const rentalVolumeUsd = Number(
      rentals.reduce((acc, r) => acc + (Number(r.total_usd) || 0), 0).toFixed(2)
    );

    // Read autonomous recharges & commissions from ledger if present
    let ledgerCommissions = 0;
    let ledgerRecharges = 0;
    const ledgerWrapper = ledgerRes.data?.indirectos_default as
      | { gobee_fintech_ledger?: { autonomousRecharges?: Array<{ amountUSD?: number }>; totalCommissionsUSD?: number } }
      | undefined;
    const ledger = ledgerWrapper?.gobee_fintech_ledger;
    if (ledger) {
      if (Array.isArray(ledger.autonomousRecharges)) {
        ledgerRecharges = ledger.autonomousRecharges.reduce(
          (acc, r) => acc + (Number(r.amountUSD) || 0),
          0
        );
      }
      if (typeof ledger.totalCommissionsUSD === 'number') {
        ledgerCommissions = ledger.totalCommissionsUSD;
      }
    }

    const estimatedCommissionsUsd = Number(
      (ledgerCommissions > 0 ? ledgerCommissions : grossTripVolumeUsd * 0.135).toFixed(2)
    );

    return {
      success: true,
      metrics: {
        totalDrivers,
        activeDrivers,
        blockedDrivers,
        totalDriverWalletUsd,
        totalTrips: trips.length,
        completedTrips,
        activeTrips,
        cancelledTrips,
        grossTripVolumeUsd: Number(grossTripVolumeUsd.toFixed(2)),
        estimatedCommissionsUsd,
        totalRechargesUsd: Number((ledgerRecharges + totalDriverWalletUsd).toFixed(2)),
        totalRentals,
        activeRentals,
        rentalVolumeUsd,
        dailySeries: Array.from(dailyMap.values()),
        generatedAt: now.toISOString(),
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error cargando métricas de GoBee',
    };
  }
}

export async function updateConductorStatusAdminAction(
  conductorId: string,
  newStatus: 'approved' | 'blocked' | 'pending'
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireMasterAdmin();
    if (!conductorId) return { success: false, error: 'ID de conductor requerido' };

    const admin = createAdminClient();
    const isActive = newStatus === 'approved';
    const onboardingStatus =
      newStatus === 'approved' ? 'APPROVED' : newStatus === 'blocked' ? 'SUSPENDED' : 'PENDING_DOCS';

    await Promise.all([
      admin
        .from('fletes_conductores')
        .update({ estado_activo: isActive })
        .or(`id.eq.${conductorId},user_id.eq.${conductorId}`)
        .then(() => {}, () => {}),
      admin
        .from('driver_profiles')
        .update({
          onboarding_status: onboardingStatus,
          is_verified: isActive,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', conductorId)
        .then(() => {}, () => {}),
    ]);

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error actualizando estado de conductor',
    };
  }
}

export async function rechargeConductorWalletAdminAction(
  conductorId: string,
  amountUSD: number
): Promise<{ success: boolean; newBalance?: number; error?: string }> {
  try {
    const auth = await requireMasterAdmin();
    const amount = Number(amountUSD);
    if (!conductorId || !Number.isFinite(amount) || amount <= 0 || amount > 10000) {
      return { success: false, error: 'Monto inválido (debe ser entre $0.01 y $10,000).' };
    }

    const admin = createAdminClient();
    const { data: current, error: readErr } = await admin
      .from('fletes_conductores')
      .select('saldo_billetera, nombre, placa')
      .eq('id', conductorId)
      .single();

    if (readErr || !current) {
      return { success: false, error: readErr?.message || 'Conductor no encontrado' };
    }

    const prevBalance = Number(current.saldo_billetera) || 0;
    const newBalance = Number((prevBalance + amount).toFixed(2));

    const { error: updErr } = await admin
      .from('fletes_conductores')
      .update({ saldo_billetera: newBalance })
      .eq('id', conductorId);

    if (updErr) return { success: false, error: updErr.message };

    // Best-effort audit log in transacciones
    await admin
      .from('transacciones')
      .insert({
        tipo: 'recarga_admin_gobee',
        monto: amount,
        estado: 'completada',
        descripcion: `Recarga admin a conductor ${current.nombre || ''} (${current.placa || conductorId}) por ${auth.user.email || auth.user.id}`,
      })
      .then(() => {}, () => {});

    return { success: true, newBalance };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error recargando billetera',
    };
  }
}

export async function deleteConductorAdminAction(
  conductorId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireMasterAdmin();
    if (!conductorId) return { success: false, error: 'ID de conductor requerido' };

    const admin = createAdminClient();
    const { error } = await admin.from('fletes_conductores').delete().eq('id', conductorId);
    if (error) {
      // Fallback: si tiene FK activas, bloquearlo en BD
      const { error: blockErr } = await admin
        .from('fletes_conductores')
        .update({ estado_activo: false })
        .eq('id', conductorId);
      if (blockErr) return { success: false, error: blockErr.message };
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error eliminando conductor',
    };
  }
}

export async function verifyConductorDocumentAdminAction(
  conductorId: string,
  docType: string,
  status: 'Subido' | 'Verificado'
): Promise<{ success: boolean; persisted?: boolean; error?: string }> {
  try {
    await requireMasterAdmin();
    if (!conductorId || !docType) return { success: false, error: 'Parámetros inválidos' };

    const admin = createAdminClient();
    const { data: row } = await admin
      .from('fletes_conductores')
      .select('id, documentos_json')
      .eq('id', conductorId)
      .maybeSingle();

    if (row && 'documentos_json' in row) {
      const currentDocs = Array.isArray(row.documentos_json) ? row.documentos_json : [];
      const updatedDocs = currentDocs.some((d: { type?: string }) => d.type === docType)
        ? currentDocs.map((d: { type?: string; status?: string }) =>
            d.type === docType ? { ...d, status, verifiedAt: new Date().toISOString() } : d
          )
        : [...currentDocs, { type: docType, status, verifiedAt: new Date().toISOString() }];

      const { error } = await admin
        .from('fletes_conductores')
        .update({ documentos_json: updatedDocs })
        .eq('id', conductorId);

      if (!error) return { success: true, persisted: true };
    }

    return { success: true, persisted: false };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error verificando documento',
    };
  }
}

export async function getGobeeDirectoryAdminAction(): Promise<{
  success: boolean;
  drivers?: Array<Record<string, unknown>>;
  clients?: Array<Record<string, unknown>>;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const data = await fetchGobeeAdminDirectoryData();
    return { success: true, ...data };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error cargando directorio GoBee',
    };
  }
}
