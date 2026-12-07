import { createAdminClient } from '@/lib/supabase/admin';
import { isTransportistaFromMetadata } from '@/lib/fletes/profilePreference';

function extractGeoFromAddress(addr: string | null | undefined): {
  province: string;
  city: string;
  sector: string;
} {
  const raw = (addr || '').trim();
  if (!raw) {
    return { province: 'Loja', city: 'Cariamanga', sector: 'Centro' };
  }
  const lower = raw.toLowerCase();
  let province = 'Loja';
  let city = 'Cariamanga';

  if (lower.includes('quito') || lower.includes('pichincha') || lower.includes('cumbay') || lower.includes('tumbaco')) {
    province = 'Pichincha';
    city = 'Quito';
  } else if (lower.includes('guayaquil') || lower.includes('guayas') || lower.includes('samborond')) {
    province = 'Guayas';
    city = 'Guayaquil';
  } else if (lower.includes('cuenca') || lower.includes('azuay')) {
    province = 'Azuay';
    city = 'Cuenca';
  } else if (lower.includes('loja') && !lower.includes('cariamanga')) {
    province = 'Loja';
    city = 'Loja';
  } else if (lower.includes('cariamanga') || lower.includes('calvas')) {
    province = 'Loja';
    city = 'Cariamanga';
  } else if (lower.includes('ambato') || lower.includes('tungurahua')) {
    province = 'Tungurahua';
    city = 'Ambato';
  } else if (lower.includes('manta') || lower.includes('portoviejo') || lower.includes('manab')) {
    province = 'Manabí';
    city = lower.includes('manta') ? 'Manta' : 'Portoviejo';
  } else if (lower.includes('machala') || lower.includes('el oro')) {
    province = 'El Oro';
    city = 'Machala';
  }

  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const sector = parts[0] || raw;
  return { province, city, sector };
}

export async function fetchGobeeAdminDirectoryData() {
  const admin = createAdminClient();

  // Best-effort auth.admin.listUsers (si falla en Supabase no bloquea las tablas reales)
  const allAuthUsers: Array<{
    id: string;
    email?: string;
    created_at?: string;
    app_metadata?: Record<string, unknown>;
    user_metadata?: Record<string, unknown>;
  }> = [];

  try {
    for (let page = 1; page <= 10; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
      if (error) break;
      const batch = data?.users || [];
      allAuthUsers.push(...batch);
      if (batch.length < 100) break;
    }
  } catch {
    // Ignorar si listUsers falla
  }

  const [fcRes, dpRes, presRes, ubicRes, walRes, solRes, clientesRes, ledgerRes] = await Promise.all([
    admin.from('fletes_conductores').select('*').limit(500),
    admin.from('driver_profiles').select('*').limit(500),
    admin.from('gobee_driver_presence').select('*').limit(500),
    admin.from('fletes_ubicaciones').select('*').limit(500),
    admin.from('fletes_wallet').select('*').limit(500),
    admin.from('fletes_solicitudes').select('*').order('created_at', { ascending: false }).limit(1000),
    admin.from('clientes').select('*').is('deleted_at', null).order('created_at', { ascending: false }).limit(500),
    admin.from('parametros_globales').select('indirectos_default').eq('id', 1).maybeSingle(),
  ]);

  const fletesConductores = Array.isArray(fcRes.data) ? fcRes.data : [];
  const driverProfiles = Array.isArray(dpRes.data) ? dpRes.data : [];
  const presences = Array.isArray(presRes.data) ? presRes.data : [];
  const ubicaciones = Array.isArray(ubicRes.data) ? ubicRes.data : [];
  const wallets = Array.isArray(walRes.data) ? walRes.data : [];
  const solicitudes = Array.isArray(solRes.data) ? solRes.data : [];
  const clientesRows = Array.isArray(clientesRes.data) ? clientesRes.data : [];

  const dpByUserId = new Map<string, Record<string, unknown>>();
  for (const dp of driverProfiles) {
    if (dp.user_id) dpByUserId.set(String(dp.user_id), dp);
  }
  const presByUserId = new Map<string, Record<string, unknown>>();
  for (const pr of presences) {
    if (pr.driver_id) presByUserId.set(String(pr.driver_id), pr);
  }
  const ubicByUserId = new Map<string, Record<string, unknown>>();
  const ubicByPlate = new Map<string, Record<string, unknown>>();
  for (const ub of ubicaciones) {
    if (ub.conductor_id) ubicByUserId.set(String(ub.conductor_id), ub);
    if (ub.placa) ubicByPlate.set(String(ub.placa).toUpperCase(), ub);
  }
  const walByUserId = new Map<string, Record<string, unknown>>();
  for (const w of wallets) {
    if (w.user_id) walByUserId.set(String(w.user_id), w);
  }

  const driversMap = new Map<string, Record<string, unknown>>();

  // 1. Conductores desde fletes_conductores
  for (const fc of fletesConductores) {
    const uid = fc.user_id ? String(fc.user_id) : '';
    const key = uid || String(fc.placa || fc.id);
    const dp = uid ? dpByUserId.get(uid) : undefined;
    const pr = uid ? presByUserId.get(uid) : undefined;
    const ub = (uid && ubicByUserId.get(uid)) || (fc.placa ? ubicByPlate.get(String(fc.placa).toUpperCase()) : undefined);
    const wal = uid ? walByUserId.get(uid) : undefined;
    const estadoStr = String(fc.estado || (fc.estado_activo ? 'approved' : 'pending')).toLowerCase();

    driversMap.set(key, {
      id: String(fc.id || key),
      userId: uid || null,
      name: String(dp?.full_name || fc.nombre || ub?.driver_name || 'Conductor GoBee'),
      email: '',
      phone: String(dp?.phone || fc.telefono || ''),
      avatarUrl: (dp?.avatar_url as string) || null,
      vehicle: String(
        dp?.vehicle_brand
          ? `${dp.vehicle_brand} ${dp.vehicle_model || ''}`.trim()
          : fc.vehiculo || 'Vehículo Verificado'
      ),
      plate: String(dp?.vehicle_plate || fc.placa || 'SIN-PLACA'),
      plan: Number(fc.plan_id) === 3 ? 'VIP' : Number(fc.plan_id) === 2 ? 'Estandar' : 'Basico',
      status:
        estadoStr === 'blocked' || estadoStr === 'suspended'
          ? 'blocked'
          : estadoStr === 'approved' || fc.estado_activo === true
            ? 'approved'
            : 'pending',
      walletBalance: Number(wal?.balance_usd ?? ub?.billetera ?? fc.saldo_billetera ?? 0),
      province: String(fc.provincia || 'Loja'),
      city: String(fc.canton || 'Cariamanga'),
      address: String(fc.direccion || 'Zona Operativa'),
      rating: Number(dp?.rating ?? fc.calificacion_promedio ?? 5.0),
      totalTrips: Number(dp?.total_trips ?? fc.total_viajes ?? 0),
      isOnline: Boolean(pr?.is_online ?? dp?.is_online ?? ub?.disponible ?? false),
      documents: [
        { type: 'Licencia Profesional ANT', status: dp?.onboarding_status === 'APPROVED' ? 'Verificado' : 'Subido' },
        { type: 'Matrícula y RTV', status: dp?.onboarding_status === 'APPROVED' ? 'Verificado' : 'Subido' },
      ],
    });
  }

  // 2. Conductores directos desde driver_profiles (NO depende de listUsers)
  for (const dp of driverProfiles) {
    const uid = dp.user_id ? String(dp.user_id) : String(dp.id);
    if (!uid || driversMap.has(uid)) continue;

    const pr = presByUserId.get(uid);
    const plate = String(dp.vehicle_plate || 'POR-REGISTRAR').toUpperCase();
    const ub = ubicByUserId.get(uid) || ubicByPlate.get(plate);
    const wal = walByUserId.get(uid);
    const onboardingStatus = String(dp.onboarding_status || 'PENDING_DOCS').toUpperCase();
    const status =
      onboardingStatus === 'SUSPENDED' || onboardingStatus === 'REJECTED' || onboardingStatus === 'BLOCKED'
        ? 'blocked'
        : onboardingStatus === 'APPROVED' || dp.is_verified === true
          ? 'approved'
          : 'pending';

    driversMap.set(uid, {
      id: uid,
      userId: uid,
      name: String(dp.full_name || ub?.driver_name || 'Conductor GoBee'),
      email: '',
      phone: String(dp.phone || ''),
      avatarUrl: (dp.avatar_url as string) || null,
      vehicle: dp.vehicle_brand
        ? `${dp.vehicle_brand} ${dp.vehicle_model || ''}`.trim()
        : 'Vehículo Verificado GoBee',
      plate,
      plan: 'VIP',
      status,
      walletBalance: Number(wal?.balance_usd ?? ub?.billetera ?? 0),
      province: 'Loja',
      city: 'Cariamanga',
      address: 'Registrado en App Conductor',
      rating: Number(dp.rating ?? 5.0),
      totalTrips: Number(dp.total_trips ?? 0),
      isOnline: Boolean(pr?.is_online ?? dp.is_online ?? ub?.disponible ?? false),
      documents: [
        { type: 'Licencia Profesional ANT', status: onboardingStatus === 'APPROVED' ? 'Verificado' : 'Subido' },
        { type: 'Matrícula y RTV', status: onboardingStatus === 'APPROVED' ? 'Verificado' : 'Subido' },
      ],
    });
  }

  // 3. Conductores desde gobee_driver_presence si aún no están en driver_profiles
  for (const pr of presences) {
    const uid = pr.driver_id ? String(pr.driver_id) : '';
    const plate = String(pr.plate || '').toUpperCase();
    if (!uid || driversMap.has(uid)) continue;
    const wal = walByUserId.get(uid);
    driversMap.set(uid, {
      id: uid,
      userId: uid,
      name: String(pr.driver_name || 'Conductor GoBee'),
      email: '',
      phone: '',
      avatarUrl: null,
      vehicle: String(pr.category || 'gobee_go'),
      plate: plate || 'POR-REGISTRAR',
      plan: 'Basico',
      status: 'pending',
      walletBalance: Number(wal?.balance_usd ?? 0),
      province: 'Loja',
      city: 'Cariamanga',
      address: 'Conectado en Radar',
      rating: 5.0,
      totalTrips: 0,
      isOnline: Boolean(pr.is_online ?? true),
      documents: [
        { type: 'Licencia Profesional ANT', status: 'Subido' },
        { type: 'Matrícula y RTV', status: 'Subido' },
      ],
    });
  }

  // 4. Enriquecer con auth.users si listUsers respondió
  for (const u of allAuthUsers) {
    const appMeta = u.app_metadata || {};
    const userMeta = u.user_metadata || {};
    const isDriver = isTransportistaFromMetadata(appMeta, userMeta);
    const existing = driversMap.get(u.id);
    if (!existing && !isDriver) continue;

    const metaAvatar =
      typeof userMeta.avatar_url === 'string' && userMeta.avatar_url.startsWith('http')
        ? userMeta.avatar_url
        : null;

    if (existing) {
      existing.email = u.email || existing.email;
      if (!existing.avatarUrl && metaAvatar) existing.avatarUrl = metaAvatar;
      if (!existing.phone && (userMeta.telefono || userMeta.phone)) {
        existing.phone = String(userMeta.telefono || userMeta.phone);
      }
    } else if (isDriver) {
      driversMap.set(u.id, {
        id: u.id,
        userId: u.id,
        name: String(userMeta.full_name || userMeta.nombre || u.email?.split('@')[0] || 'Conductor GoBee'),
        email: u.email || '',
        phone: String(userMeta.telefono || userMeta.phone || ''),
        avatarUrl: metaAvatar,
        vehicle: String(userMeta.vehiculo || userMeta.tipo_vehiculo || 'Vehículo GoBee'),
        plate: String(userMeta.placa || 'POR-REGISTRAR'),
        plan: 'Basico',
        status: 'pending',
        walletBalance: 0,
        province: String(userMeta.provincia || 'Loja'),
        city: String(userMeta.ciudad || userMeta.canton || 'Cariamanga'),
        address: String(userMeta.direccion || 'Registrado en App Conductor'),
        rating: 5.0,
        totalTrips: 0,
        isOnline: false,
        documents: [
          { type: 'Licencia Profesional ANT', status: 'Subido' },
          { type: 'Matrícula y RTV', status: 'Subido' },
        ],
      });
    }
  }

  // =========================================================================
  // CLIENTES Y PASAJEROS GOBEE (desde solicitudes + clientes + ledger + auth)
  // =========================================================================
  const tripStatsByClientKey = new Map<
    string,
    {
      displayName: string;
      totalTrips: number;
      completedTrips: number;
      totalSpentUsd: number;
      lastTripAt: string | null;
      lastOrigin: string;
      lastDestination: string;
      province: string;
      city: string;
      sector: string;
    }
  >();

  for (const s of solicitudes) {
    const cId = s.cliente_id ? String(s.cliente_id) : '';
    const rawName = String((s as Record<string, unknown>).cliente_nombre || '').trim();
    const key = cId || (rawName ? `name:${rawName.toLowerCase()}` : '');
    if (!key) continue;

    const cur = tripStatsByClientKey.get(key) || {
      displayName: rawName || 'Pasajero GoBee',
      totalTrips: 0,
      completedTrips: 0,
      totalSpentUsd: 0,
      lastTripAt: null,
      lastOrigin: '',
      lastDestination: '',
      province: 'Loja',
      city: 'Cariamanga',
      sector: 'Centro',
    };

    const st = String(s.status || '').toLowerCase();
    const fare = Number(s.tarifa_acordada || s.tarifa || 0);
    cur.totalTrips += 1;
    if (st === 'completada' || st === 'pagada' || st === 'aceptada' || st === 'en_curso') {
      cur.completedTrips += 1;
      cur.totalSpentUsd = Number((cur.totalSpentUsd + fare).toFixed(2));
    }

    const createdAt = s.created_at ? String(s.created_at) : null;
    if (!cur.lastTripAt || (createdAt && createdAt > cur.lastTripAt)) {
      cur.lastTripAt = createdAt;
      cur.lastOrigin = String(s.origen || '');
      cur.lastDestination = String(s.destino || '');
      const geo = extractGeoFromAddress(cur.lastOrigin || cur.lastDestination);
      cur.province = geo.province;
      cur.city = geo.city;
      cur.sector = geo.sector;
    }

    tripStatsByClientKey.set(key, cur);
  }

  const clientsByKey = new Map<string, Record<string, unknown>>();

  // A. Desde tabla public.clientes (clientes reales registrados)
  for (const c of clientesRows) {
    const uid = c.user_id || c.auth_id || c.id;
    const fullName = `${c.nombre || ''} ${c.apellido || ''}`.trim() || String(c.email || 'Cliente GoBee');
    const stats = tripStatsByClientKey.get(String(uid)) || tripStatsByClientKey.get(`name:${fullName.toLowerCase()}`);
    const totalTrips = stats?.totalTrips ?? 0;
    const totalSpentUsd = stats?.totalSpentUsd ?? 0;

    clientsByKey.set(String(c.email || uid).toLowerCase(), {
      id: String(uid),
      name: fullName,
      email: String(c.email || ''),
      phone: String(c.telefono || ''),
      province: stats?.province || 'Loja',
      city: stats?.city || 'Cariamanga',
      sector: stats?.sector || 'Centro',
      totalTrips,
      completedTrips: stats?.completedTrips ?? 0,
      totalSpentUsd,
      lastOrigin: stats?.lastOrigin || '',
      lastDestination: stats?.lastDestination || '',
      lastTripAt: stats?.lastTripAt || c.created_at || null,
      isTopVip: totalTrips >= 3 || totalSpentUsd >= 15,
    });
  }

  // B. Desde billeteras de clientes en gobee_fintech_ledger
  const ledgerWrapper = ledgerRes.data?.indirectos_default as
    | {
        gobee_fintech_ledger?: {
          clientWallets?: Record<
            string,
            { userId?: string; email?: string; fullName?: string; saldoRecargasUSD?: number; updatedAt?: string }
          >;
        };
      }
    | undefined;
  const ledgerWallets = ledgerWrapper?.gobee_fintech_ledger?.clientWallets || {};
  for (const [k, cw] of Object.entries(ledgerWallets)) {
    const dedupKey = String(cw.email || cw.userId || k).toLowerCase();
    if (clientsByKey.has(dedupKey)) continue;
    const stats = cw.userId ? tripStatsByClientKey.get(cw.userId) : undefined;
    const totalTrips = stats?.totalTrips ?? 0;
    const totalSpentUsd = stats?.totalSpentUsd ?? 0;

    clientsByKey.set(dedupKey, {
      id: String(cw.userId || k),
      name: String(cw.fullName || cw.email || 'Pasajero GoBee'),
      email: String(cw.email || ''),
      phone: '',
      province: stats?.province || 'Loja',
      city: stats?.city || 'Cariamanga',
      sector: stats?.sector || 'Centro',
      totalTrips,
      completedTrips: stats?.completedTrips ?? 0,
      totalSpentUsd,
      lastOrigin: stats?.lastOrigin || '',
      lastDestination: stats?.lastDestination || '',
      lastTripAt: stats?.lastTripAt || cw.updatedAt || null,
      isTopVip: totalTrips >= 3 || totalSpentUsd >= 15,
    });
  }

  // C. Desde solicitudes activas/históricas que no estén en clientes ni ledger
  for (const [key, stats] of tripStatsByClientKey.entries()) {
    const alreadyExists = Array.from(clientsByKey.values()).some(
      (cl) => cl.id === key || `name:${String(cl.name).toLowerCase()}` === key
    );
    if (alreadyExists) continue;
    clientsByKey.set(key, {
      id: key,
      name: stats.displayName,
      email: '',
      phone: '',
      province: stats.province,
      city: stats.city,
      sector: stats.sector,
      totalTrips: stats.totalTrips,
      completedTrips: stats.completedTrips,
      totalSpentUsd: stats.totalSpentUsd,
      lastOrigin: stats.lastOrigin,
      lastDestination: stats.lastDestination,
      lastTripAt: stats.lastTripAt,
      isTopVip: stats.totalTrips >= 3 || stats.totalSpentUsd >= 15,
    });
  }

  const clientsList = Array.from(clientsByKey.values()).sort((a, b) => {
    const diffSpent = Number(b.totalSpentUsd || 0) - Number(a.totalSpentUsd || 0);
    if (diffSpent !== 0) return diffSpent;
    return Number(b.totalTrips || 0) - Number(a.totalTrips || 0);
  });

  return {
    drivers: Array.from(driversMap.values()),
    clients: clientsList,
  };
}
