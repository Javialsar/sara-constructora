import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const admin = createAdminClient();

    const [presenceRes, driversRes, activeTripsRes] = await Promise.all([
      admin.from('gobee_driver_presence').select('*').limit(300),
      admin.from('fletes_conductores').select('*, fletes_planes(nombre)').limit(300),
      admin
        .from('fletes_solicitudes')
        .select('id, conductor_placa, origen, destino, status')
        .in('status', ['aceptada', 'en_curso'])
        .limit(100),
    ]);

    const tripByPlate = new Map<string, { origen: string; destino: string; status: string }>();
    for (const t of activeTripsRes.data || []) {
      if (t.conductor_placa) {
        tripByPlate.set(String(t.conductor_placa).toUpperCase(), {
          origen: String(t.origen || ''),
          destino: String(t.destino || ''),
          status: String(t.status || ''),
        });
      }
    }

    const driverByPlate = new Map<string, Record<string, unknown>>();
    for (const d of driversRes.data || []) {
      const p = String(d.placa || d.plate || '').toUpperCase();
      if (p) driverByPlate.set(p, d);
    }

    const combined: Array<Record<string, unknown>> = [];
    const seenPlates = new Set<string>();

    for (const p of presenceRes.data || []) {
      const lat = Number(p.lat);
      const lng = Number(p.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const plate = String(p.plate || '').toUpperCase();
      seenPlates.add(plate);
      const drv = driverByPlate.get(plate);
      const activeTrip = tripByPlate.get(plate);
      const planRaw = (drv?.fletes_planes as { nombre?: string } | undefined)?.nombre;

      combined.push({
        id: String(p.driver_id || plate),
        name: String(p.driver_name || drv?.nombre || 'Conductor GoBee'),
        plan: planRaw === 'VIP' ? 'VIP' : planRaw === 'Estandar' ? 'Estándar' : 'Basico',
        status: activeTrip ? 'En Viaje' : 'Disponible',
        vehicle: String(drv?.vehiculo || drv?.tipo_vehiculo || p.category || 'Unidad GoBee'),
        plate: plate || 'S/P',
        tipoVehiculo: String(drv?.tipo_vehiculo || p.category || 'gobee_go'),
        latitud: lat,
        longitud: lng,
        pais: 'Ecuador',
        provincia: String(drv?.provincia || 'Pichincha'),
        canton: String(drv?.ciudad || 'Quito'),
        ciudad: String(drv?.ciudad || 'Quito'),
        sector: String(drv?.direccion || 'Centro'),
        origen: activeTrip?.origen || 'N/A',
        destino: activeTrip?.destino || 'N/A',
        cliente: activeTrip ? 'Pasajero en Ruta' : 'N/A',
      });
    }

    for (const d of driversRes.data || []) {
      const plate = String(d.placa || d.plate || '').toUpperCase();
      if (plate && seenPlates.has(plate)) continue;
      const lat = Number(d.latitud);
      const lng = Number(d.longitud);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const activeTrip = tripByPlate.get(plate);
      const planRaw = (d.fletes_planes as { nombre?: string } | undefined)?.nombre;

      combined.push({
        id: String(d.id),
        name: String(d.nombre || 'Conductor GoBee'),
        plan: planRaw === 'VIP' ? 'VIP' : planRaw === 'Estandar' ? 'Estándar' : 'Basico',
        status: activeTrip ? 'En Viaje' : 'Disponible',
        vehicle: String(d.vehiculo || d.tipo_vehiculo || 'Unidad GoBee'),
        plate: plate || 'S/P',
        tipoVehiculo: String(d.tipo_vehiculo || 'Camioneta'),
        latitud: lat,
        longitud: lng,
        pais: 'Ecuador',
        provincia: String(d.provincia || 'Pichincha'),
        canton: String(d.ciudad || 'Quito'),
        ciudad: String(d.ciudad || 'Quito'),
        sector: String(d.direccion || 'Centro'),
        origen: activeTrip?.origen || 'N/A',
        destino: activeTrip?.destino || 'N/A',
        cliente: activeTrip ? 'Pasajero en Ruta' : 'N/A',
      });
    }

    return NextResponse.json({ success: true, drivers: combined });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando mapa en vivo';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, drivers: [], error: msg }, { status });
  }
}
