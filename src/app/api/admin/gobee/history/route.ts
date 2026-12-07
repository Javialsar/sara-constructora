import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchGobeeAdminDirectoryData } from '@/lib/gobee/adminDirectoryService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const { searchParams } = new URL(req.url);
    const fromParam = searchParams.get('from')?.trim() || '';
    const toParam = searchParams.get('to')?.trim() || '';

    const fromTs = fromParam ? new Date(`${fromParam}T00:00:00.000Z`).getTime() : 0;
    const toTs = toParam ? new Date(`${toParam}T23:59:59.999Z`).getTime() : Number.MAX_SAFE_INTEGER;

    const admin = createAdminClient();
    const [dirData, tripsRes, dpRes] = await Promise.all([
      fetchGobeeAdminDirectoryData(),
      admin.from('fletes_solicitudes').select('*').order('created_at', { ascending: false }).limit(1000),
      admin.from('driver_profiles').select('user_id, created_at, updated_at').limit(500),
    ]);

    const dpDates = new Map<string, { created_at?: string; updated_at?: string }>();
    for (const d of dpRes.data || []) {
      if (d.user_id) dpDates.set(String(d.user_id), d);
    }

    const allTrips = (tripsRes.data || []).map((t: Record<string, unknown>) => ({
      id: String(t.id),
      createdAt: String(t.created_at || ''),
      vertical: String(t.vertical || (t.material ? 'flete_mtop' : 'viaje')),
      origen: String(t.origen || ''),
      destino: String(t.destino || ''),
      status: String(t.status || 'pendiente'),
      tarifa: Number(t.tarifa_acordada ?? t.tarifa ?? 0),
      conductorId: t.conductor_id ? String(t.conductor_id) : null,
      conductorNombre: t.conductor_nombre ? String(t.conductor_nombre) : 'Sin asignar',
      conductorPlaca: t.conductor_placa ? String(t.conductor_placa) : 'N/A',
      clienteId: t.cliente_id ? String(t.cliente_id) : null,
      distanciaKm: Number(t.distancia_km || 0),
    }));

    const trips = allTrips.filter((t) => {
      if (!t.createdAt) return true;
      const ms = new Date(t.createdAt).getTime();
      return ms >= fromTs && ms <= toTs;
    });

    // Enriquecer historial de conductores con viajes y facturación en el rango de fechas
    const drivers = (dirData.drivers || []).map((d: Record<string, unknown>) => {
      const uid = String(d.userId || d.id || '');
      const plate = String(d.plate || '').toUpperCase();
      const drvTrips = trips.filter(
        (t) =>
          (uid && t.conductorId === uid) ||
          (plate && plate !== 'POR-REGISTRAR' && t.conductorPlaca.toUpperCase() === plate) ||
          (d.name && t.conductorNombre.toLowerCase() === String(d.name).toLowerCase())
      );
      const completed = drvTrips.filter((t) =>
        ['completada', 'pagada', 'aceptada', 'en_curso'].includes(t.status.toLowerCase())
      );
      const revenueUsd = Number(completed.reduce((acc, t) => acc + t.tarifa, 0).toFixed(2));
      const dates = dpDates.get(uid);

      return {
        id: String(d.id),
        name: String(d.name || 'Conductor GoBee'),
        phone: String(d.phone || ''),
        plate: String(d.plate || 'POR-REGISTRAR'),
        vehicle: String(d.vehicle || 'Unidad GoBee'),
        status: String(d.status || 'pending'),
        province: String(d.province || 'Loja'),
        city: String(d.city || 'Cariamanga'),
        walletBalance: Number(d.walletBalance || 0),
        tripsInRange: drvTrips.length,
        completedInRange: completed.length,
        revenueInRangeUsd: revenueUsd,
        registeredAt: dates?.created_at || null,
        lastActiveAt: dates?.updated_at || null,
      };
    });

    const clients = (dirData.clients || []).filter((c: Record<string, unknown>) => {
      if (!fromParam && !toParam) return true;
      const dt = c.lastTripAt ? new Date(String(c.lastTripAt)).getTime() : 0;
      if (!dt) return true;
      return dt >= fromTs && dt <= toTs;
    });

    const completedTrips = trips.filter((t) =>
      ['completada', 'pagada', 'aceptada', 'en_curso'].includes(t.status.toLowerCase())
    );
    const grossVolumeUsd = Number(completedTrips.reduce((acc, t) => acc + t.tarifa, 0).toFixed(2));
    const estimatedCommissionsUsd = Number((grossVolumeUsd * 0.135).toFixed(2));

    return NextResponse.json({
      success: true,
      summary: {
        totalTrips: trips.length,
        completedTrips: completedTrips.length,
        grossVolumeUsd,
        estimatedCommissionsUsd,
        driversCount: drivers.length,
        clientsCount: clients.length,
      },
      drivers,
      clients,
      trips,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error generando historial y reportes';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
