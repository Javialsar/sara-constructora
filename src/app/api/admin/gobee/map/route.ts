import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const ECUADOR_GEO_REF: Array<{ provincia: string; canton: string; ciudad: string; lat: number; lng: number }> = [
  { provincia: 'Loja', canton: 'Calvas', ciudad: 'Cariamanga', lat: -4.3275, lng: -79.5553 },
  { provincia: 'Loja', canton: 'Loja', ciudad: 'Loja', lat: -3.9931, lng: -79.2042 },
  { provincia: 'Loja', canton: 'Catamayo', ciudad: 'Catamayo', lat: -3.9866, lng: -79.3592 },
  { provincia: 'Loja', canton: 'Macará', ciudad: 'Macará', lat: -4.3818, lng: -79.9437 },
  { provincia: 'Pichincha', canton: 'Quito', ciudad: 'Quito', lat: -0.1807, lng: -78.4678 },
  { provincia: 'Guayas', canton: 'Guayaquil', ciudad: 'Guayaquil', lat: -2.1894, lng: -79.8891 },
  { provincia: 'Azuay', canton: 'Cuenca', ciudad: 'Cuenca', lat: -2.9001, lng: -79.0059 },
  { provincia: 'El Oro', canton: 'Machala', ciudad: 'Machala', lat: -3.2581, lng: -79.9554 },
  { provincia: 'Manabí', canton: 'Portoviejo', ciudad: 'Portoviejo', lat: -1.0546, lng: -80.4544 },
  { provincia: 'Manabí', canton: 'Manta', ciudad: 'Manta', lat: -0.9677, lng: -80.7089 },
  { provincia: 'Tungurahua', canton: 'Ambato', ciudad: 'Ambato', lat: -1.2491, lng: -78.6167 },
  { provincia: 'Santo Domingo', canton: 'Santo Domingo', ciudad: 'Santo Domingo', lat: -0.253, lng: -79.1754 },
  { provincia: 'Chimborazo', canton: 'Riobamba', ciudad: 'Riobamba', lat: -1.6635, lng: -78.6546 },
  { provincia: 'Imbabura', canton: 'Ibarra', ciudad: 'Ibarra', lat: 0.3517, lng: -78.1223 },
  { provincia: 'Cotopaxi', canton: 'Latacunga', ciudad: 'Latacunga', lat: -0.9346, lng: -78.6155 },
  { provincia: 'Esmeraldas', canton: 'Esmeraldas', ciudad: 'Esmeraldas', lat: 0.9682, lng: -79.6517 },
  { provincia: 'Los Ríos', canton: 'Babahoyo', ciudad: 'Babahoyo', lat: -1.8019, lng: -79.5344 },
  { provincia: 'Santa Elena', canton: 'Santa Elena', ciudad: 'Santa Elena', lat: -2.2262, lng: -80.8587 },
  { provincia: 'Carchi', canton: 'Tulcán', ciudad: 'Tulcán', lat: 0.8119, lng: -77.7173 },
  { provincia: 'Cañar', canton: 'Azogues', ciudad: 'Azogues', lat: -2.7397, lng: -78.8486 },
  { provincia: 'Zamora Chinchipe', canton: 'Zamora', ciudad: 'Zamora', lat: -4.0692, lng: -78.9567 },
];

function inferNearestEcuadorGeo(lat: number, lng: number) {
  let best = ECUADOR_GEO_REF[0];
  let bestDist = Infinity;
  for (const ref of ECUADOR_GEO_REF) {
    const d = (lat - ref.lat) ** 2 + (lng - ref.lng) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = ref;
    }
  }
  return best;
}

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const admin = createAdminClient();

    const [presenceRes, driversRes, activeTripsRes] = await Promise.all([
      admin.from('gobee_driver_presence').select('*').limit(300),
      admin.from('fletes_conductores').select('*, fletes_planes(nombre)').limit(300),
      admin
        .from('fletes_solicitudes')
        .select('*')
        .in('status', ['pendiente', 'aceptada', 'en_curso'])
        .order('updated_at', { ascending: false })
        .limit(100),
    ]);

    const tripByPlate = new Map<string, Record<string, unknown>>();
    const activeTrips: Array<Record<string, unknown>> = [];
    for (const t of activeTripsRes.data || []) {
      const plate = t.conductor_placa ? String(t.conductor_placa).toUpperCase() : '';
      if (plate && !tripByPlate.has(plate)) {
        tripByPlate.set(plate, t);
      }
      activeTrips.push({
        id: String(t.id),
        status: String(t.status || 'pendiente'),
        origen: String(t.origen || ''),
        destino: String(t.destino || ''),
        origenLat: typeof t.origen_lat === 'number' ? t.origen_lat : null,
        origenLng: typeof t.origen_lng === 'number' ? t.origen_lng : null,
        destinoLat: typeof t.destino_lat === 'number' ? t.destino_lat : null,
        destinoLng: typeof t.destino_lng === 'number' ? t.destino_lng : null,
        tarifa: Number(t.tarifa_acordada ?? t.tarifa ?? 0),
        conductorNombre: t.conductor_nombre ? String(t.conductor_nombre) : null,
        conductorPlaca: plate || null,
        vertical: String(t.vertical || 'viaje'),
        createdAt: String(t.created_at || ''),
      });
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
      const inferred = inferNearestEcuadorGeo(lat, lng);

      combined.push({
        id: String(p.driver_id || plate),
        name: String(p.driver_name || drv?.nombre || activeTrip?.conductor_nombre || 'Conductor GoBee'),
        plan: planRaw === 'VIP' ? 'VIP' : planRaw === 'Estandar' ? 'Estándar' : 'Basico',
        status: activeTrip ? 'En Viaje' : 'Disponible',
        vehicle: String(drv?.vehiculo || drv?.tipo_vehiculo || p.category || 'Unidad GoBee'),
        plate: plate || 'S/P',
        tipoVehiculo: String(drv?.tipo_vehiculo || p.category || 'gobee_go'),
        latitud: lat,
        longitud: lng,
        pais: 'Ecuador',
        provincia: String(drv?.provincia || inferred.provincia),
        canton: String(drv?.ciudad || inferred.canton),
        ciudad: String(drv?.ciudad || inferred.ciudad),
        sector: String(drv?.direccion || activeTrip?.origen || inferred.ciudad),
        origen: activeTrip?.origen ? String(activeTrip.origen) : 'N/A',
        destino: activeTrip?.destino ? String(activeTrip.destino) : 'N/A',
        cliente: activeTrip ? `Viaje ${String(activeTrip.status || 'en curso').toUpperCase()}` : 'N/A',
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
      const inferred = inferNearestEcuadorGeo(lat, lng);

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
        provincia: String(d.provincia || inferred.provincia),
        canton: String(d.ciudad || inferred.canton),
        ciudad: String(d.ciudad || inferred.ciudad),
        sector: String(d.direccion || inferred.ciudad),
        origen: activeTrip?.origen ? String(activeTrip.origen) : 'N/A',
        destino: activeTrip?.destino ? String(activeTrip.destino) : 'N/A',
        cliente: activeTrip ? `Viaje ${String(activeTrip.status || 'en curso').toUpperCase()}` : 'N/A',
      });
    }

    // Fallback: si un viaje aceptado/en_curso no tiene presencia GPS del conductor aún, mostrarlo en su origen
    for (const t of activeTrips) {
      const plate = t.conductorPlaca ? String(t.conductorPlaca).toUpperCase() : '';
      if (plate && seenPlates.has(plate)) continue;
      const lat = typeof t.origenLat === 'number' ? t.origenLat : null;
      const lng = typeof t.origenLng === 'number' ? t.origenLng : null;
      if (lat === null || lng === null) continue;
      const inferred = inferNearestEcuadorGeo(lat, lng);

      combined.push({
        id: `trip-${String(t.id)}`,
        name: String(t.conductorNombre || 'Viaje Activo GoBee'),
        plan: 'Estándar',
        status: 'En Viaje',
        vehicle: String(t.vertical || 'gobee_go'),
        plate: plate || 'EN RUTA',
        tipoVehiculo: String(t.vertical || 'gobee_go'),
        latitud: lat,
        longitud: lng,
        pais: 'Ecuador',
        provincia: inferred.provincia,
        canton: inferred.canton,
        ciudad: inferred.ciudad,
        sector: String(t.origen || inferred.ciudad),
        origen: String(t.origen || 'N/A'),
        destino: String(t.destino || 'N/A'),
        cliente: `Viaje ${String(t.status).toUpperCase()} ($${Number(t.tarifa || 0).toFixed(2)})`,
      });
    }

    return NextResponse.json({ success: true, drivers: combined, activeTrips });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando mapa en vivo';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, drivers: [], activeTrips: [], error: msg }, { status });
  }
}
