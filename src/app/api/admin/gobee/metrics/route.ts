import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import type { GobeeDailySeriesPoint, GobeeDashboardMetrics } from '@/app/actions/gobeeAdminOperationsActions';

export const dynamic = 'force-dynamic';

const DAY_LABELS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const admin = createAdminClient();
    const now = new Date();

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
      admin.from('parametros_globales').select('indirectos_default').eq('id', 1).maybeSingle(),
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

    let ledgerCommissions = 0;
    let ledgerRecharges = 0;
    const ledgerWrapper = ledgerRes.data?.indirectos_default as
      | {
          gobee_fintech_ledger?: {
            autonomousRecharges?: Array<{ amountUSD?: number }>;
            totalCommissionsUSD?: number;
          };
        }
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

    const metrics: GobeeDashboardMetrics = {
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
    };

    return NextResponse.json({ success: true, metrics });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando métricas GoBee';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
