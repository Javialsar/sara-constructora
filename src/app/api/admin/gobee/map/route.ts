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

    const [presenceRes, ubicRes, profilesRes, driversRes, activeTripsRes] = await Promise.all([
      admin.from('gobee_driver_presence').select('*').limit(300),
      admin.from('fletes_ubicaciones').select('*').limit(300),
      admin.from('driver_profiles').select('*').limit(300),
      admin.from('fletes_conductores').select('*, fletes_planes(nombre)').limit(300),
      admin
        .from('fletes_solicitudes')
        .select('*')
        .in('status', ['pendiente', 'aceptada', 'en_curso'])
        .order('updated_at', { ascending: false })
        .limit(100),
    ]);

    const tripByPlate = new Map<string, Record<string, unknown>>();
    const tripByDriverId = new Map<string, Record<string, unknown>>();
    const tripByDriverName = new Map<string, Record<string, unknown>>();
    const activeTrips: Array<Record<string, unknown>> = [];

    for (const t of activeTripsRes.data || []) {
      const plate = t.conductor_placa ? String(t.conductor_placa).toUpperCase() : '';
      const drvId = t.conductor_id ? String(t.conductor_id) : '';
      const drvName = t.conductor_nombre ? String(t.conductor_nombre).trim().toLowerCase() : '';
      if (plate && !tripByPlate.has(plate)) tripByPlate.set(plate, t);
      if (drvId && !tripByDriverId.has(drvId)) tripByDriverId.set(drvId, t);
      if (drvName && !tripByDriverName.has(drvName)) tripByDriverName.set(drvName, t);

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
    const driverByUserId = new Map<string, Record<string, unknown>>();
    for (const d of driversRes.data || []) {
      const p = String(d.placa || d.plate || '').toUpperCase();
      if (p) driverByPlate.set(p, d);
      if (d.user_id) driverByUserId.set(String(d.user_id), d);
    }

    const profileByUserId = new Map<string, Record<string, unknown>>();
    for (const dp of profilesRes.data || []) {
      if (dp.user_id) profileByUserId.set(String(dp.user_id), dp);
    }

    const combined: Array<Record<string, unknown>> = [];
    const seenDriverKeys = new Set<string>();

    // 1. Presencia en vivo desde gobee_driver_presence (cada conductor conectado es 1 unidad)
    for (const p of presenceRes.data || []) {
      const lat = Number(p.lat);
      const lng = Number(p.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const plate = String(p.plate || '').toUpperCase();
      const drvId = p.driver_id ? String(p.driver_id) : '';
      const drv = (drvId && driverByUserId.get(drvId)) || (plate ? driverByPlate.get(plate) : undefined);
      const dp = drvId ? profileByUserId.get(drvId) : undefined;
      const name = String(
        dp?.full_name || p.driver_name || drv?.nombre || 'Conductor GoBee'
      ).trim();

      const dedupKey = drvId || plate || name.toLowerCase();
      if (seenDriverKeys.has(dedupKey)) continue;
      seenDriverKeys.add(dedupKey);
      if (plate) seenDriverKeys.add(plate);
      seenDriverKeys.add(name.toLowerCase());

      const activeTrip =
        (drvId && tripByDriverId.get(drvId)) ||
        (plate && tripByPlate.get(plate)) ||
        tripByDriverName.get(name.toLowerCase());
      const planRaw = (drv?.fletes_planes as { nombre?: string } | undefined)?.nombre;
      const inferred = inferNearestEcuadorGeo(lat, lng);

      combined.push({
        id: drvId || plate || name,
        name,
        plan: planRaw === 'VIP' ? 'VIP' : planRaw === 'Estandar' ? 'Estándar' : 'Basico',
        status: activeTrip ? 'En Viaje' : 'Disponible',
        vehicle: String(
          dp?.vehicle_brand
            ? `${dp.vehicle_brand} ${dp.vehicle_model || ''}`.trim()
            : drv?.vehiculo || drv?.tipo_vehiculo || p.category || 'Unidad GoBee'
        ),
        plate: plate || String(dp?.vehicle_plate || 'S/P'),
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

    // 1b. Presencia desde fletes_ubicaciones (conductores que transmiten por /api/fletes/ubicaciones)
    for (const ub of ubicRes.data || []) {
      const lat = Number(ub.lat);
      const lng = Number(ub.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const plate = String(ub.placa || '').toUpperCase();
      const drvId = ub.conductor_id ? String(ub.conductor_id) : '';
      const drv = (drvId && driverByUserId.get(drvId)) || (plate ? driverByPlate.get(plate) : undefined);
      const dp = drvId ? profileByUserId.get(drvId) : undefined;
      const name = String(dp?.full_name || ub.driver_name || drv?.nombre || 'Conductor GoBee').trim();

      const dedupKey = drvId || plate || name.toLowerCase();
      if (seenDriverKeys.has(dedupKey)) continue;
      seenDriverKeys.add(dedupKey);
      if (plate) seenDriverKeys.add(plate);
      seenDriverKeys.add(name.toLowerCase());

      const activeTrip =
        (drvId && tripByDriverId.get(drvId)) ||
        (plate && tripByPlate.get(plate)) ||
        tripByDriverName.get(name.toLowerCase());
      const planRaw = (drv?.fletes_planes as { nombre?: string } | undefined)?.nombre;
      const inferred = inferNearestEcuadorGeo(lat, lng);

      combined.push({
        id: drvId || plate || name,
        name,
        plan: planRaw === 'VIP' ? 'VIP' : planRaw === 'Estandar' ? 'Estándar' : 'Basico',
        status: activeTrip ? 'En Viaje' : 'Disponible',
        vehicle: String(
          dp?.vehicle_brand
            ? `${dp.vehicle_brand} ${dp.vehicle_model || ''}`.trim()
            : drv?.vehiculo || ub.tipo_vehiculo || 'Unidad GoBee'
        ),
        plate: plate || String(dp?.vehicle_plate || 'S/P'),
        tipoVehiculo: String(drv?.tipo_vehiculo || ub.tipo_vehiculo || 'gobee_go'),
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

    // 2. Conductores en driver_profiles (ej. conectados con GPS en profile)
    for (const dp of profilesRes.data || []) {
      const drvId = dp.user_id ? String(dp.user_id) : String(dp.id);
      const plate = String(dp.vehicle_plate || '').toUpperCase();
      const name = String(dp.full_name || 'Conductor GoBee').trim();
      if (
        seenDriverKeys.has(drvId) ||
        (plate && seenDriverKeys.has(plate)) ||
        seenDriverKeys.has(name.toLowerCase())
      ) {
        continue;
      }

      const lat = Number(dp.current_lat ?? dp.lat);
      const lng = Number(dp.current_lng ?? dp.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      seenDriverKeys.add(drvId);
      if (plate) seenDriverKeys.add(plate);
      seenDriverKeys.add(name.toLowerCase());

      const drv = (drvId && driverByUserId.get(drvId)) || (plate ? driverByPlate.get(plate) : undefined);
      const activeTrip =
        (drvId && tripByDriverId.get(drvId)) ||
        (plate && tripByPlate.get(plate)) ||
        tripByDriverName.get(name.toLowerCase());
      const inferred = inferNearestEcuadorGeo(lat, lng);

      combined.push({
        id: drvId,
        name,
        plan: 'VIP',
        status: activeTrip ? 'En Viaje' : 'Disponible',
        vehicle: dp.vehicle_brand ? `${dp.vehicle_brand} ${dp.vehicle_model || ''}`.trim() : 'Unidad GoBee',
        plate: plate || 'S/P',
        tipoVehiculo: String(drv?.tipo_vehiculo || 'gobee_go'),
        latitud: lat,
        longitud: lng,
        pais: 'Ecuador',
        provincia: String(drv?.provincia || inferred.provincia),
        canton: String(drv?.ciudad || inferred.canton),
        ciudad: String(drv?.ciudad || inferred.ciudad),
        sector: String(drv?.direccion || inferred.ciudad),
        origen: activeTrip?.origen ? String(activeTrip.origen) : 'N/A',
        destino: activeTrip?.destino ? String(activeTrip.destino) : 'N/A',
        cliente: activeTrip ? `Viaje ${String(activeTrip.status || 'en curso').toUpperCase()}` : 'N/A',
      });
    }

    // 3. Conductores en fletes_conductores con coordenadas
    for (const d of driversRes.data || []) {
      const drvId = d.user_id ? String(d.user_id) : String(d.id);
      const plate = String(d.placa || d.plate || '').toUpperCase();
      const name = String(d.nombre || 'Conductor GoBee').trim();
      if (
        seenDriverKeys.has(drvId) ||
        (plate && seenDriverKeys.has(plate)) ||
        seenDriverKeys.has(name.toLowerCase())
      ) {
        continue;
      }

      const lat = Number(d.latitud);
      const lng = Number(d.longitud);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      seenDriverKeys.add(drvId);
      if (plate) seenDriverKeys.add(plate);
      seenDriverKeys.add(name.toLowerCase());

      const activeTrip =
        (drvId && tripByDriverId.get(drvId)) ||
        (plate && tripByPlate.get(plate)) ||
        tripByDriverName.get(name.toLowerCase());
      const planRaw = (d.fletes_planes as { nombre?: string } | undefined)?.nombre;
      const inferred = inferNearestEcuadorGeo(lat, lng);

      combined.push({
        id: String(d.id),
        name,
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

    return NextResponse.json({ success: true, drivers: combined, activeTrips });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando mapa en vivo';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, drivers: [], activeTrips: [], error: msg }, { status });
  }
}
