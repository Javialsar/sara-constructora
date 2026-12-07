import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import { isTransportistaFromMetadata } from '@/lib/fletes/profilePreference';

export const dynamic = 'force-dynamic';

function extractGeoFromAddress(addr: string | null | undefined): {
  province: string;
  city: string;
  sector: string;
} {
  const raw = (addr || '').trim();
  if (!raw) {
    return { province: 'Sin registro', city: 'Sin registro', sector: 'Sin registro' };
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

export async function GET(req: NextRequest) {
  try {
    const { isAdmin } = await requireServerAuth(req);
    if (!isAdmin) {
      return NextResponse.json(
        { success: false, error: 'Acceso denegado: Se requiere rol administrador.' },
        { status: 403 }
      );
    }

    const admin = createAdminClient();

    // 1. Obtener usuarios de Auth (paginado hasta 500)
    const allAuthUsers: Array<{
      id: string;
      email?: string;
      created_at?: string;
      app_metadata?: Record<string, unknown>;
      user_metadata?: Record<string, unknown>;
    }> = [];
    for (let page = 1; page <= 5; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 100 });
      const batch = data?.users || [];
      allAuthUsers.push(...batch);
      if (batch.length < 100) break;
    }

    // 2. Consultar tablas del ecosistema GoBee de forma resiliente
    const [fcRes, dpRes, presRes, walRes, solRes] = await Promise.all([
      admin.from('fletes_conductores').select('*').limit(500),
      admin.from('driver_profiles').select('*').limit(500),
      admin.from('gobee_driver_presence').select('*').limit(500),
      admin.from('fletes_wallet').select('*').limit(500),
      admin
        .from('fletes_solicitudes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1000),
    ]);

    const fletesConductores = Array.isArray(fcRes.data) ? fcRes.data : [];
    const driverProfiles = Array.isArray(dpRes.data) ? dpRes.data : [];
    const presences = Array.isArray(presRes.data) ? presRes.data : [];
    const wallets = Array.isArray(walRes.data) ? walRes.data : [];
    const solicitudes = Array.isArray(solRes.data) ? solRes.data : [];

    const dpByUserId = new Map<string, Record<string, unknown>>();
    for (const dp of driverProfiles) {
      if (dp.user_id) dpByUserId.set(String(dp.user_id), dp);
    }
    const presByUserId = new Map<string, Record<string, unknown>>();
    for (const pr of presences) {
      if (pr.driver_id) presByUserId.set(String(pr.driver_id), pr);
    }
    const walByUserId = new Map<string, Record<string, unknown>>();
    for (const w of wallets) {
      if (w.user_id) walByUserId.set(String(w.user_id), w);
    }

    // 3. Unificar Conductores (fletes_conductores + driver_profiles + auth.users transportistas)
    const driversMap = new Map<string, Record<string, unknown>>();

    for (const fc of fletesConductores) {
      const uid = fc.user_id ? String(fc.user_id) : '';
      const key = uid || String(fc.placa || fc.id);
      const dp = uid ? dpByUserId.get(uid) : undefined;
      const pr = uid ? presByUserId.get(uid) : undefined;
      const wal = uid ? walByUserId.get(uid) : undefined;
      const estadoStr = String(fc.estado || (fc.estado_activo ? 'approved' : 'pending')).toLowerCase();

      driversMap.set(key, {
        id: String(fc.id || key),
        userId: uid || null,
        name: String(dp?.full_name || fc.nombre || 'Conductor GoBee'),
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
        walletBalance: Number(wal?.balance_usd ?? fc.saldo_billetera ?? 0),
        province: String(fc.provincia || 'Loja'),
        city: String(fc.canton || 'Cariamanga'),
        address: String(fc.direccion || 'Zona Operativa'),
        rating: Number(dp?.rating ?? fc.calificacion_promedio ?? 5.0),
        totalTrips: Number(dp?.total_trips ?? fc.total_viajes ?? 0),
        isOnline: Boolean(pr?.is_online ?? dp?.is_online ?? false),
        documents: [
          { type: 'Licencia Profesional ANT', status: dp?.onboarding_status === 'APPROVED' ? 'Verificado' : 'Subido' },
          { type: 'Matrícula y RTV', status: dp?.onboarding_status === 'APPROVED' ? 'Verificado' : 'Subido' },
        ],
      });
    }

    for (const u of allAuthUsers) {
      const appMeta = u.app_metadata || {};
      const userMeta = u.user_metadata || {};
      const isDriver = isTransportistaFromMetadata(appMeta, userMeta);
      const dp = dpByUserId.get(u.id);
      if (!isDriver && !dp) continue;

      const existing = driversMap.get(u.id);
      const pr = presByUserId.get(u.id);
      const wal = walByUserId.get(u.id);

      const metaAvatar =
        typeof userMeta.avatar_url === 'string' && userMeta.avatar_url.startsWith('http')
          ? userMeta.avatar_url
          : null;

      if (existing) {
        existing.email = u.email || existing.email;
        if (!existing.avatarUrl && (dp?.avatar_url || metaAvatar)) {
          existing.avatarUrl = (dp?.avatar_url as string) || metaAvatar;
        }
        if (!existing.name || existing.name === 'Conductor GoBee') {
          existing.name = String(userMeta.full_name || userMeta.nombre || existing.name);
        }
        continue;
      }

      const onboardingStatus = String(dp?.onboarding_status || 'PENDING_DOCS');
      const status =
        onboardingStatus === 'SUSPENDED' || onboardingStatus === 'REJECTED'
          ? 'blocked'
          : onboardingStatus === 'APPROVED'
            ? 'approved'
            : 'pending';

      driversMap.set(u.id, {
        id: u.id,
        userId: u.id,
        name: String(dp?.full_name || userMeta.full_name || userMeta.nombre || u.email?.split('@')[0] || 'Conductor GoBee'),
        email: u.email || '',
        phone: String(dp?.phone || userMeta.telefono || userMeta.phone || ''),
        avatarUrl: (dp?.avatar_url as string) || metaAvatar,
        vehicle: String(
          dp?.vehicle_brand
            ? `${dp.vehicle_brand} ${dp.vehicle_model || ''}`.trim()
            : userMeta.vehiculo || userMeta.tipo_vehiculo || 'Vehículo GoBee'
        ),
        plate: String(dp?.vehicle_plate || userMeta.placa || 'POR-REGISTRAR'),
        plan: 'Basico',
        status,
        walletBalance: Number(wal?.balance_usd ?? 0),
        province: String(userMeta.provincia || 'Loja'),
        city: String(userMeta.ciudad || userMeta.canton || 'Cariamanga'),
        address: String(userMeta.direccion || 'Registrado en App Conductor'),
        rating: Number(dp?.rating ?? 5.0),
        totalTrips: Number(dp?.total_trips ?? 0),
        isOnline: Boolean(pr?.is_online ?? dp?.is_online ?? false),
        documents: [
          { type: 'Licencia Profesional ANT', status: onboardingStatus === 'APPROVED' ? 'Verificado' : 'Subido' },
          { type: 'Matrícula y RTV', status: onboardingStatus === 'APPROVED' ? 'Verificado' : 'Subido' },
        ],
      });
    }

    // 4. Unificar Clientes / Pasajeros + Métricas por Provincia, Ciudad, Sector y Ranking VIP
    const tripStatsByClientKey = new Map<
      string,
      {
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
      const cName = String(s.cliente_nombre || '').trim().toLowerCase();
      const key = cId || (cName ? `name:${cName}` : '');
      if (!key) continue;

      const cur = tripStatsByClientKey.get(key) || {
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

    const clientsList: Array<Record<string, unknown>> = [];
    const seenClientIds = new Set<string>();

    for (const u of allAuthUsers) {
      const appMeta = u.app_metadata || {};
      const userMeta = u.user_metadata || {};
      const roleStr = String(appMeta.role || userMeta.role || '').toLowerCase();
      const isDriver = isTransportistaFromMetadata(appMeta, userMeta);

      // Incluir clientes de fletes/GoBee o usuarios que tienen viajes como pasajeros
      const stats = tripStatsByClientKey.get(u.id);
      const isGobeeClient =
        roleStr === 'cliente_fletes' ||
        roleStr === 'pasajero' ||
        (!isDriver && (Boolean(stats) || Boolean(userMeta.gobee_registered) || roleStr === 'cliente'));

      if (!isGobeeClient) continue;
      seenClientIds.add(u.id);

      const fallbackGeo = extractGeoFromAddress(String(userMeta.direccion || ''));
      const totalTrips = stats?.totalTrips ?? 0;
      const totalSpentUsd = stats?.totalSpentUsd ?? 0;

      clientsList.push({
        id: u.id,
        name: String(userMeta.full_name || userMeta.nombre || u.email?.split('@')[0] || 'Pasajero GoBee'),
        email: u.email || '',
        phone: String(userMeta.telefono || userMeta.phone || ''),
        province: stats?.province || String(userMeta.provincia || fallbackGeo.province),
        city: stats?.city || String(userMeta.ciudad || fallbackGeo.city),
        sector: stats?.sector || String(userMeta.sector || fallbackGeo.sector),
        totalTrips,
        completedTrips: stats?.completedTrips ?? 0,
        totalSpentUsd,
        lastOrigin: stats?.lastOrigin || '',
        lastDestination: stats?.lastDestination || '',
        lastTripAt: stats?.lastTripAt || u.created_at || null,
        isTopVip: totalTrips >= 3 || totalSpentUsd >= 15,
      });
    }

    clientsList.sort((a, b) => {
      const diffSpent = Number(b.totalSpentUsd || 0) - Number(a.totalSpentUsd || 0);
      if (diffSpent !== 0) return diffSpent;
      return Number(b.totalTrips || 0) - Number(a.totalTrips || 0);
    });

    return NextResponse.json({
      success: true,
      drivers: Array.from(driversMap.values()),
      clients: clientsList,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando directorio GoBee';
    const status = msg.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
