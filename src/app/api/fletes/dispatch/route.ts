import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { isRequestCompatibleWithDriver } from '@/lib/fletes/vehicleTaxonomy';
import {
  DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG,
  sanitizeGobeeDispatchRoutingConfig,
  calculateDetourFairAdjustment,
  DETOUR_REASON_LABELS,
  type GobeeDispatchRoutingConfig,
  type GobeeTripStop,
  type GobeeDetourProposal,
  type GobeeDetourReason,
  type GobeeTripAdjustmentsRecord,
} from '@/lib/gobee/dispatchRoutingConfig';

export const dynamic = 'force-dynamic';

type AdminClient = ReturnType<typeof createAdminClient>;

const MAX_TRIP_ADJUSTMENTS_ENTRIES = 150;
const SOLICITUD_PRIORITY_ORDER = ['pagada', 'completada', 'en_curso', 'aceptada', 'cancelada', 'pendiente'];

// Sin estado en memoria: toda telemetría y despacho se persiste en PostgreSQL + PostGIS
function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isValidGeoCoord(lat: unknown, lng: unknown): boolean {
  const nLat = Number(lat);
  const nLng = Number(lng);
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    !(nLat === 0 && nLng === 0) &&
    Math.abs(nLat) <= 90 &&
    Math.abs(nLng) <= 180
  );
}

function isHeavyFreightRequest(reqRow: Record<string, unknown>): boolean {
  const modalidadText = [reqRow.vertical, reqRow.modalidad]
    .map((v) => String(v || '').toLowerCase())
    .join(' ');
  const vehicleText = [reqRow.tipo_vehiculo, reqRow.vehiculo_nombre]
    .map((v) => String(v || '').toLowerCase())
    .join(' ');
  const heavyPattern =
    /(flete|carga|camion|camión|volqueta|plataforma|renta|furgon|furgón|tracto|mula|cama_baja|3s3|3s2|v3a|2db|pickup_1t)/;
  return heavyPattern.test(modalidadText) || heavyPattern.test(vehicleText);
}

function sanitizeTripStops(rawStops: unknown, maxStops: number): GobeeTripStop[] {
  if (!Array.isArray(rawStops) || maxStops <= 0) return [];
  const validStatuses = new Set(['pending', 'accepted', 'completed', 'rejected']);
  const sanitized: GobeeTripStop[] = [];
  for (let i = 0; i < rawStops.length && sanitized.length < maxStops; i++) {
    const item = rawStops[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const address = typeof item.address === 'string' ? item.address.trim() : '';
    const lat = Number(item.lat);
    const lng = Number(item.lng);
    if (!address || !isValidGeoCoord(lat, lng)) continue;
    const rawStatus = typeof item.status === 'string' && validStatuses.has(item.status)
      ? (item.status as GobeeTripStop['status'])
      : 'accepted';
    const rawFee = Number(item.extraFeeUSD);
    sanitized.push({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `stop_${Date.now()}_${i}`,
      address: address.slice(0, 220),
      lat,
      lng,
      note:
        typeof item.note === 'string' && item.note.trim()
          ? item.note.trim().slice(0, 200)
          : undefined,
      addedMidTrip: Boolean(item.addedMidTrip),
      status: rawStatus,
      extraFeeUSD: Number.isFinite(rawFee) && rawFee >= 0 ? Number(rawFee.toFixed(2)) : 0,
      requestedAt:
        typeof item.requestedAt === 'string' && item.requestedAt
          ? item.requestedAt
          : new Date().toISOString(),
    });
  }
  return sanitized;
}

async function loadIndirectosDefault(admin: AdminClient): Promise<Record<string, unknown>> {
  try {
    const { data } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();
    if (data?.indirectos_default && typeof data.indirectos_default === 'object' && !Array.isArray(data.indirectos_default)) {
      return data.indirectos_default as Record<string, unknown>;
    }
  } catch {
    // fallback seguro
  }
  return {};
}

function parseTripAdjustmentsFromIndirectos(
  rawIndirectos: Record<string, unknown>
): Record<string, GobeeTripAdjustmentsRecord> {
  const raw = rawIndirectos.gobee_trip_adjustments;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, GobeeTripAdjustmentsRecord> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Partial<GobeeTripAdjustmentsRecord>;
    result[key] = {
      codigoAcceso: typeof rec.codigoAcceso === 'string' && rec.codigoAcceso ? rec.codigoAcceso : key,
      paradas: Array.isArray(rec.paradas) ? rec.paradas : [],
      detourProposal: rec.detourProposal && typeof rec.detourProposal === 'object' ? rec.detourProposal : null,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date(0).toISOString(),
    };
  }
  return result;
}

async function loadDispatchRoutingConfig(admin: AdminClient): Promise<GobeeDispatchRoutingConfig> {
  const rawIndirectos = await loadIndirectosDefault(admin);
  const cfg = rawIndirectos.gobee_dispatch_routing_config as Partial<GobeeDispatchRoutingConfig> | undefined;
  return cfg && typeof cfg === 'object'
    ? sanitizeGobeeDispatchRoutingConfig(cfg)
    : { ...DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG };
}

async function loadTripAdjustmentsMap(admin: AdminClient): Promise<Record<string, GobeeTripAdjustmentsRecord>> {
  const rawIndirectos = await loadIndirectosDefault(admin);
  return parseTripAdjustmentsFromIndirectos(rawIndirectos);
}

async function saveTripAdjustment(
  admin: AdminClient,
  codigoAcceso: string,
  patchFn: (current: GobeeTripAdjustmentsRecord) => GobeeTripAdjustmentsRecord
): Promise<GobeeTripAdjustmentsRecord> {
  const rawIndirectos = await loadIndirectosDefault(admin);
  const currentMap = parseTripAdjustmentsFromIndirectos(rawIndirectos);
  const nowIso = new Date().toISOString();
  const baseRecord: GobeeTripAdjustmentsRecord = currentMap[codigoAcceso] || {
    codigoAcceso,
    paradas: [],
    detourProposal: null,
    updatedAt: nowIso,
  };
  const patched = patchFn({
    ...baseRecord,
    paradas: Array.isArray(baseRecord.paradas) ? [...baseRecord.paradas] : [],
  });
  const nextRecord: GobeeTripAdjustmentsRecord = {
    codigoAcceso,
    paradas: Array.isArray(patched.paradas) ? patched.paradas : [],
    detourProposal: patched.detourProposal || null,
    updatedAt: nowIso,
  };

  const mergedEntries = Object.entries({
    ...currentMap,
    [codigoAcceso]: nextRecord,
  }).sort((a, b) => {
    const ta = new Date(a[1].updatedAt || 0).getTime();
    const tb = new Date(b[1].updatedAt || 0).getTime();
    return tb - ta;
  });

  const prunedMap: Record<string, GobeeTripAdjustmentsRecord> = {};
  for (const [k, v] of mergedEntries.slice(0, MAX_TRIP_ADJUSTMENTS_ENTRIES)) {
    prunedMap[k] = v;
  }

  const { error } = await admin
    .from('parametros_globales')
    .update({
      indirectos_default: {
        ...rawIndirectos,
        gobee_trip_adjustments: prunedMap,
      },
    })
    .eq('id', 1);

  if (error) {
    throw new Error(`No se pudo persistir ajuste del viaje: ${error.message}`);
  }

  return nextRecord;
}

async function resolveSolicitudRow(
  admin: AdminClient,
  id: string | null,
  codigoAcceso: string | null
): Promise<Record<string, unknown> | null> {
  if (codigoAcceso) {
    const { data: rows } = await admin
      .from('fletes_solicitudes')
      .select('*')
      .eq('codigo_acceso', codigoAcceso)
      .order('updated_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(5);
    const list = Array.isArray(rows) ? rows : [];
    if (list.length === 0) return null;
    const sorted = list.sort((a, b) => {
      const pa = SOLICITUD_PRIORITY_ORDER.indexOf(String(a.status || 'pendiente'));
      const pb = SOLICITUD_PRIORITY_ORDER.indexOf(String(b.status || 'pendiente'));
      const ra = pa === -1 ? 99 : pa;
      const rb = pb === -1 ? 99 : pb;
      if (ra !== rb) return ra - rb;
      return (
        new Date(b.updated_at || b.created_at || 0).getTime() -
        new Date(a.updated_at || a.created_at || 0).getTime()
      );
    });
    return (sorted[0] as Record<string, unknown>) || null;
  }
  if (id) {
    const { data } = await admin
      .from('fletes_solicitudes')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    return (data as Record<string, unknown>) || null;
  }
  return null;
}

async function updateSolicitudTarifaAcordada(
  admin: AdminClient,
  id: string | null,
  codigoAcceso: string | null,
  nextFareUSD: number
): Promise<void> {
  const nowIso = new Date().toISOString();
  const run = async (payload: Record<string, unknown>) => {
    const q = admin.from('fletes_solicitudes').update(payload);
    return codigoAcceso ? q.eq('codigo_acceso', codigoAcceso) : q.eq('id', id!);
  };
  const { error } = await run({ tarifa_acordada: nextFareUSD, updated_at: nowIso });
  if (error && (error.message?.includes('column') || error.code === '42703')) {
    await run({ tarifa: nextFareUSD }).then(() => {}, () => {});
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireServerAuth(req);
    const admin = createAdminClient();
    const { searchParams } = new URL(req.url);
    const codigoAcceso = searchParams.get('codigoAcceso')?.trim();

    if (codigoAcceso) {
      const [{ data: rows, error }, routingConfig, adjustmentsMap] = await Promise.all([
        admin
          .from('fletes_solicitudes')
          .select('*')
          .eq('codigo_acceso', codigoAcceso)
          .order('updated_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(5),
        loadDispatchRoutingConfig(admin),
        loadTripAdjustmentsMap(admin),
      ]);

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      const list = Array.isArray(rows) ? rows : [];
      const data =
        list.sort((a, b) => {
          const pa = SOLICITUD_PRIORITY_ORDER.indexOf(String(a.status || 'pendiente'));
          const pb = SOLICITUD_PRIORITY_ORDER.indexOf(String(b.status || 'pendiente'));
          const ra = pa === -1 ? 99 : pa;
          const rb = pb === -1 ? 99 : pb;
          if (ra !== rb) return ra - rb;
          return (
            new Date(b.updated_at || b.created_at || 0).getTime() -
            new Date(a.updated_at || a.created_at || 0).getTime()
          );
        })[0] || null;

      // Leer telemetría en vivo desde PostGIS (gobee_driver_presence) en lugar de Map en memoria
      let driverTelemetry: {
        lat: number;
        lng: number;
        heading?: number;
        speedKmh?: number;
        updatedAt: number;
      } | null = null;

      let driverAvatarUrl: string | null =
        typeof data?.conductor_avatar_url === 'string' && data.conductor_avatar_url
          ? data.conductor_avatar_url
          : null;

      if (!driverAvatarUrl && data?.conductor_id) {
        const { data: drvById } = await admin
          .from('driver_profiles')
          .select('avatar_url')
          .eq('user_id', String(data.conductor_id))
          .maybeSingle();
        if (drvById?.avatar_url) {
          driverAvatarUrl = drvById.avatar_url;
        }
      }

      if (data?.conductor_placa) {
        const { data: presence } = await admin
          .from('gobee_driver_presence')
          .select('driver_id, lat, lng, heading, speed_kmh, updated_at')
          .eq('plate', String(data.conductor_placa).toUpperCase())
          .maybeSingle();

        if (presence) {
          driverTelemetry = {
            lat: Number(presence.lat),
            lng: Number(presence.lng),
            heading: Number(presence.heading || 0),
            speedKmh: Number(presence.speed_kmh || 0),
            updatedAt: new Date(presence.updated_at).getTime(),
          };
        }

        if (!driverAvatarUrl) {
          const { data: drvProfile } = await admin
            .from('driver_profiles')
            .select('avatar_url')
            .eq('vehicle_plate', String(data.conductor_placa).toUpperCase())
            .maybeSingle();
          if (drvProfile?.avatar_url) {
            driverAvatarUrl = drvProfile.avatar_url;
          }
        }

        if (!driverAvatarUrl && presence?.driver_id) {
          const { data: authUser } = await admin.auth.admin.getUserById(String(presence.driver_id));
          const metaAvatar = authUser?.user?.user_metadata?.avatar_url;
          if (typeof metaAvatar === 'string' && metaAvatar) {
            driverAvatarUrl = metaAvatar;
          }
        }
      }

      if (!driverAvatarUrl && data?.conductor_nombre) {
        const { data: drvByName } = await admin
          .from('driver_profiles')
          .select('avatar_url')
          .eq('full_name', String(data.conductor_nombre).trim())
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (drvByName?.avatar_url) {
          driverAvatarUrl = drvByName.avatar_url;
        }
      }

      if (!driverAvatarUrl && data?.conductor_id) {
        const { data: authUser } = await admin.auth.admin.getUserById(String(data.conductor_id));
        const metaAvatar = authUser?.user?.user_metadata?.avatar_url;
        if (typeof metaAvatar === 'string' && metaAvatar) {
          driverAvatarUrl = metaAvatar;
        }
      }

      const tripAdj = adjustmentsMap[codigoAcceso] || null;
      const paradas = tripAdj?.paradas || [];
      const detourProposal = tripAdj?.detourProposal || null;
      const resolvedAvatarUrl = driverAvatarUrl || data?.conductor_avatar_url || null;

      return NextResponse.json({
        success: true,
        request: data
          ? {
              ...data,
              conductor_avatar_url: resolvedAvatarUrl,
              paradas,
              detourProposal,
            }
          : null,
        driverTelemetry,
        driverAvatarUrl: resolvedAvatarUrl,
        paradas,
        detourProposal,
        routingConfig,
      });
    }

    // REGLA DE NEGOCIO GOBEE: Si el conductor no tiene saldo de recarga (> $0.00),
    // NO se le notifican ni entregan solicitudes de viajes pendientes.
    let driverBalanceUsd = 0;
    const { data: walletRow } = await admin
      .from('wallets')
      .select('driver_recharge_balance')
      .eq('user_id', auth.user.id)
      .maybeSingle();

    if (walletRow && Number(walletRow.driver_recharge_balance) > 0) {
      driverBalanceUsd = Number(walletRow.driver_recharge_balance);
    } else {
      const userPlate = String(auth.user.user_metadata?.placa || '').trim().toUpperCase();
      if (userPlate) {
        const { data: condRow } = await admin
          .from('fletes_conductores')
          .select('saldo_billetera')
          .eq('placa', userPlate)
          .limit(1)
          .maybeSingle();
        driverBalanceUsd = Number(condRow?.saldo_billetera || 0);
      }
    }

    if (!auth.isAdmin && driverBalanceUsd <= 0) {
      return NextResponse.json({
        success: true,
        requests: [],
        blocked_low_balance: true,
        driver_balance_usd: driverBalanceUsd,
        message:
          'Sin saldo de recarga operativo ($0.00 USD). Recarga tu Billetera Conductor para recibir notificaciones de viajes.',
      });
    }

    // Resolver ubicación GPS del conductor para Geo-Fencing por zona/radio
    const rawLatParam = searchParams.get('lat');
    const rawLngParam = searchParams.get('lng');
    let driverLat = rawLatParam !== null && rawLatParam.trim() !== '' ? Number(rawLatParam) : NaN;
    let driverLng = rawLngParam !== null && rawLngParam.trim() !== '' ? Number(rawLngParam) : NaN;

    if (!isValidGeoCoord(driverLat, driverLng) && !auth.isAdmin) {
      const { data: presenceRow } = await admin
        .from('gobee_driver_presence')
        .select('lat, lng')
        .eq('driver_id', auth.user.id)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (presenceRow && isValidGeoCoord(presenceRow.lat, presenceRow.lng)) {
        driverLat = Number(presenceRow.lat);
        driverLng = Number(presenceRow.lng);
      }
    }

    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const [{ data, error }, routingConfig, adjustmentsMap] = await Promise.all([
      admin
        .from('fletes_solicitudes')
        .select('*')
        .eq('status', 'pendiente')
        .gte('created_at', tenMinAgo)
        .order('created_at', { ascending: false })
        .limit(50),
      loadDispatchRoutingConfig(admin),
      loadTripAdjustmentsMap(admin),
    ]);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const driverVehicleCategory = String(
      auth.user.user_metadata?.vehicle_category || auth.user.user_metadata?.tipo_vehiculo || ''
    ).trim();
    const driverEnabledServices = Array.isArray(auth.user.user_metadata?.servicios_habilitados)
      ? (auth.user.user_metadata.servicios_habilitados as string[])
      : null;

    const compatibleRequests = auth.isAdmin
      ? data || []
      : (data || []).filter((reqRow: Record<string, unknown>) =>
          isRequestCompatibleWithDriver({
            driverVehicleCategory: driverVehicleCategory || null,
            driverEnabledServices,
            requestModalidad: (reqRow.vertical || reqRow.modalidad || null) as string | null,
            requestVehicleId: (reqRow.tipo_vehiculo || null) as string | null,
          })
        );

    const bypassGeoFenceForAdmin = auth.isAdmin && searchParams.get('all') === 'true';
    const driverCoordsUsed = !bypassGeoFenceForAdmin && isValidGeoCoord(driverLat, driverLng);

    type EnrichedPendingRequest = Record<string, unknown> & {
      driver_distance_km?: number | null;
      paradas: GobeeTripStop[];
      detourProposal: GobeeDetourProposal | null;
    };

    const geoFiltered: Array<{ row: Record<string, unknown>; distKm: number | null }> = [];
    for (const reqRow of compatibleRequests as Record<string, unknown>[]) {
      const origenLat = Number(reqRow.origen_lat);
      const origenLng = Number(reqRow.origen_lng);

      if (driverCoordsUsed && isValidGeoCoord(origenLat, origenLng)) {
        const distKm = haversineMeters(driverLat, driverLng, origenLat, origenLng) / 1000;
        const isHeavy = isHeavyFreightRequest(reqRow);
        const maxRadiusKm = isHeavy
          ? routingConfig.freightDispatchRadiusKm
          : routingConfig.urbanDispatchRadiusKm;
        if (distKm > maxRadiusKm) {
          continue;
        }
        geoFiltered.push({ row: reqRow, distKm: Number(distKm.toFixed(2)) });
      } else {
        geoFiltered.push({ row: reqRow, distKm: null });
      }
    }

    if (driverCoordsUsed) {
      geoFiltered.sort((a, b) => {
        const da = a.distKm === null ? Number.POSITIVE_INFINITY : a.distKm;
        const db = b.distKm === null ? Number.POSITIVE_INFINITY : b.distKm;
        if (da !== db) return da - db;
        return (
          new Date(String(b.row.created_at || 0)).getTime() -
          new Date(String(a.row.created_at || 0)).getTime()
        );
      });
    }

    const topFiltered = geoFiltered.slice(0, 20);

    // Enriquecer cliente_nombre real desde wallets cuando falte en la fila
    const missingClientIds = Array.from(
      new Set(
        topFiltered
          .map((item) => item.row)
          .filter((r) => (!r.cliente_nombre || r.cliente_nombre === 'Cliente SARA') && r.cliente_id)
          .map((r) => String(r.cliente_id))
      )
    );
    const walletNameById = new Map<string, string>();
    if (missingClientIds.length > 0) {
      const { data: walletRows } = await admin
        .from('wallets')
        .select('user_id, full_name')
        .in('user_id', missingClientIds);
      for (const w of walletRows || []) {
        if (w.user_id && w.full_name) {
          walletNameById.set(String(w.user_id), String(w.full_name));
        }
      }
    }

    const enrichedRequests: EnrichedPendingRequest[] = topFiltered.map(({ row: r, distKm }) => {
      const codeKey = String(r.codigo_acceso || '').trim();
      const adj = codeKey ? adjustmentsMap[codeKey] : undefined;
      return {
        ...r,
        cliente_nombre:
          (r.cliente_nombre && r.cliente_nombre !== 'Cliente SARA' ? r.cliente_nombre : null) ||
          (r.cliente_id ? walletNameById.get(String(r.cliente_id)) : null) ||
          r.cliente_nombre ||
          'Pasajero GoBee',
        ...(distKm !== null ? { driver_distance_km: distKm } : {}),
        paradas: adj?.paradas || [],
        detourProposal: adj?.detourProposal || null,
      };
    });

    return NextResponse.json({
      success: true,
      requests: enrichedRequests,
      routingConfig,
      dispatchRadiusApplied: {
        urbanKm: routingConfig.urbanDispatchRadiusKm,
        freightKm: routingConfig.freightDispatchRadiusKm,
        driverCoordsUsed,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando despacho en vivo';
    const status = msg.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: msg, requests: [] }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireServerAuth(req);
    const admin = createAdminClient();
    const body = await req.json().catch(() => null);
    if (!body || !body.origen || !body.destino) {
      return NextResponse.json(
        { success: false, error: 'Se requieren origen y destino reales para despachar la solicitud.' },
        { status: 400 }
      );
    }

    const tarifa = Number(body.tarifa);
    if (!Number.isFinite(tarifa) || tarifa <= 0) {
      return NextResponse.json({ success: false, error: 'Tarifa inválida.' }, { status: 400 });
    }

    const routingConfig = await loadDispatchRoutingConfig(admin);
    const codigoAcceso = String(body.codigoAcceso || Math.floor(1000 + Math.random() * 9000));
    const sanitizedParadas = sanitizeTripStops(body.paradas, routingConfig.maxIntermediateStops);

    const meta = (auth.user.user_metadata || {}) as Record<string, unknown>;
    const composedName = `${String(meta.nombre || '').trim()} ${String(meta.apellido || '').trim()}`.trim();
    const resolvedClientName =
      (typeof body.clienteNombre === 'string' && body.clienteNombre.trim() && body.clienteNombre.trim() !== 'Cliente SARA'
        ? body.clienteNombre.trim()
        : '') ||
      String(meta.full_name || '').trim() ||
      composedName ||
      (auth.user.email ? auth.user.email.split('@')[0] : 'Pasajero GoBee');

    const { data: existing } = await admin
      .from('fletes_solicitudes')
      .select('*')
      .eq('codigo_acceso', codigoAcceso)
      .eq('status', 'pendiente')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      const existingAdj = (await loadTripAdjustmentsMap(admin))[codigoAcceso];
      return NextResponse.json({
        success: true,
        request: existing,
        paradas: existingAdj?.paradas || sanitizedParadas,
        deduplicated: true,
      });
    }

    const basePayload = {
      origen: String(body.origen).trim(),
      destino: String(body.destino).trim(),
      tarifa: Number(tarifa.toFixed(2)),
      status: 'pendiente',
      codigo_acceso: codigoAcceso,
    };

    const coreExtendedPayload: Record<string, unknown> = {
      ...basePayload,
      cliente_id: auth.user.id,
      cliente_nombre: resolvedClientName,
      ...(Array.isArray(body.coordsOrigen) && body.coordsOrigen.length === 2
        ? { origen_lat: Number(body.coordsOrigen[0]), origen_lng: Number(body.coordsOrigen[1]) }
        : {}),
      ...(Array.isArray(body.coordsDestino) && body.coordsDestino.length === 2
        ? { destino_lat: Number(body.coordsDestino[0]), destino_lng: Number(body.coordsDestino[1]) }
        : {}),
      ...(typeof body.distanciaKm === 'number' ? { distancia_km: body.distanciaKm } : {}),
      ...(typeof body.duracionMinutos === 'number' ? { duracion_minutos: body.duracionMinutos } : {}),
      ...(typeof body.material === 'string' ? { material: body.material } : {}),
      ...(typeof body.tipoVehiculo === 'string' ? { tipo_vehiculo: body.tipoVehiculo } : {}),
    };

    const ciudad = typeof body.ciudad === 'string' && body.ciudad.trim() ? body.ciudad.trim().slice(0, 100) : null;
    const extendedPayload: Record<string, unknown> = ciudad
      ? { ...coreExtendedPayload, ciudad }
      : coreExtendedPayload;

    // Persistir paradas intermedias ANTES del insert para evitar condición de carrera con el radar del conductor
    if (sanitizedParadas.length > 0) {
      await saveTripAdjustment(admin, codigoAcceso, (curr) => ({
        ...curr,
        paradas: sanitizedParadas,
      })).catch(() => {});
    }

    let { data: inserted, error } = await admin
      .from('fletes_solicitudes')
      .insert(extendedPayload)
      .select()
      .single();

    if (error && error.message?.includes('column') && ciudad) {
      const retryWithoutCiudad = await admin
        .from('fletes_solicitudes')
        .insert(coreExtendedPayload)
        .select()
        .single();
      inserted = retryWithoutCiudad.data;
      error = retryWithoutCiudad.error;
    }

    if (error && error.message?.includes('column')) {
      const minimalWithClient = {
        ...basePayload,
        cliente_nombre: resolvedClientName,
      };
      const retryWithName = await admin
        .from('fletes_solicitudes')
        .insert(minimalWithClient)
        .select()
        .single();
      if (!retryWithName.error) {
        inserted = retryWithName.data;
        error = null;
      } else {
        const retry = await admin
          .from('fletes_solicitudes')
          .insert(basePayload)
          .select()
          .single();
        inserted = retry.data;
        error = retry.error;
      }
    }

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      request: inserted,
      paradas: sanitizedParadas,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error creando solicitud de despacho';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireServerAuth(req);
    const admin = createAdminClient();
    const body = await req.json().catch(() => null);
    const id = typeof body?.id === 'string' && body.id.length >= 8 ? body.id : null;
    const codigoAcceso = typeof body?.codigoAcceso === 'string' && body.codigoAcceso ? body.codigoAcceso.trim() : null;

    if (!id && !codigoAcceso) {
      return NextResponse.json({ success: false, error: 'Se requiere id o codigoAcceso.' }, { status: 400 });
    }

    const action = typeof body?.action === 'string' ? body.action.trim() : '';

    // 1. Pasajero solicita agregar una parada intermedia en curso
    if (action === 'add_stop') {
      const row = await resolveSolicitudRow(admin, id, codigoAcceso);
      if (!row) {
        return NextResponse.json({ success: false, error: 'Solicitud no encontrada.' }, { status: 404 });
      }
      const resolvedCode = String(row.codigo_acceso || codigoAcceso || id);
      const rawStop = body?.stop as Record<string, unknown> | undefined;
      const address = typeof rawStop?.address === 'string' ? rawStop.address.trim() : '';
      const stopLat = Number(rawStop?.lat);
      const stopLng = Number(rawStop?.lng);

      if (!address || !isValidGeoCoord(stopLat, stopLng)) {
        return NextResponse.json(
          { success: false, error: 'Se requiere dirección y coordenadas GPS válidas para la parada.' },
          { status: 400 }
        );
      }

      const [routingConfig, currentMap] = await Promise.all([
        loadDispatchRoutingConfig(admin),
        loadTripAdjustmentsMap(admin),
      ]);
      const existingStops = currentMap[resolvedCode]?.paradas || [];
      const activeStopsCount = existingStops.filter((s) => s.status !== 'rejected').length;
      if (activeStopsCount >= routingConfig.maxIntermediateStops) {
        return NextResponse.json(
          {
            success: false,
            error: `Máximo ${routingConfig.maxIntermediateStops} paradas intermedias permitidas por viaje.`,
          },
          { status: 400 }
        );
      }

      const extraKm = Math.max(0, Number(body?.extraKm) || 0);
      const extraFeeUSD = Number(
        (routingConfig.stopExtraFeeUSD + extraKm * routingConfig.detourExtraKmRateUSD).toFixed(2)
      );

      const stopAdded: GobeeTripStop = {
        id:
          typeof rawStop?.id === 'string' && rawStop.id.trim()
            ? rawStop.id.trim().slice(0, 64)
            : `stop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        address: address.slice(0, 220),
        lat: stopLat,
        lng: stopLng,
        note:
          typeof rawStop?.note === 'string' && rawStop.note.trim()
            ? rawStop.note.trim().slice(0, 200)
            : undefined,
        addedMidTrip: true,
        status: 'pending',
        extraFeeUSD,
        requestedAt: new Date().toISOString(),
      };

      const saved = await saveTripAdjustment(admin, resolvedCode, (curr) => ({
        ...curr,
        paradas: [...curr.paradas, stopAdded],
      }));

      return NextResponse.json({
        success: true,
        paradas: saved.paradas,
        stopAdded,
        routingConfig,
      });
    }

    // 2. Conductor acepta o rechaza una parada intermedia solicitada en ruta
    if (action === 'respond_stop') {
      const stopId = typeof body?.stopId === 'string' ? body.stopId.trim() : '';
      const decision = body?.decision === 'accepted' || body?.decision === 'rejected' ? body.decision : null;
      if (!stopId || !decision) {
        return NextResponse.json(
          { success: false, error: 'Se requiere stopId y decision (accepted | rejected).' },
          { status: 400 }
        );
      }

      const row = await resolveSolicitudRow(admin, id, codigoAcceso);
      if (!row) {
        return NextResponse.json({ success: false, error: 'Solicitud no encontrada.' }, { status: 404 });
      }
      const resolvedCode = String(row.codigo_acceso || codigoAcceso || id);
      const currentMap = await loadTripAdjustmentsMap(admin);
      const existingStops = currentMap[resolvedCode]?.paradas || [];
      const targetStop = existingStops.find((s) => s.id === stopId);

      if (!targetStop) {
        return NextResponse.json({ success: false, error: 'Parada intermedia no encontrada.' }, { status: 404 });
      }

      const wasAlreadyAccepted = targetStop.status === 'accepted';
      const saved = await saveTripAdjustment(admin, resolvedCode, (curr) => ({
        ...curr,
        paradas: curr.paradas.map((s) => (s.id === stopId ? { ...s, status: decision } : s)),
      }));

      const currentFare = Number(row.tarifa_acordada ?? row.tarifa ?? 0);
      const stopFee = Number(targetStop.extraFeeUSD || 0);
      let nextTarifaAcordada = Number(currentFare.toFixed(2));

      if (decision === 'accepted' && !wasAlreadyAccepted && stopFee > 0) {
        nextTarifaAcordada = Number((currentFare + stopFee).toFixed(2));
        await updateSolicitudTarifaAcordada(admin, id, resolvedCode, nextTarifaAcordada);
      }

      return NextResponse.json({
        success: true,
        paradas: saved.paradas,
        tarifa_acordada: nextTarifaAcordada,
        tarifaAcordada: nextTarifaAcordada,
      });
    }

    // 3. Conductor reporta accidente / vía cerrada / desvío en ruta
    if (action === 'report_detour') {
      const rawReason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (!(rawReason in DETOUR_REASON_LABELS)) {
        return NextResponse.json(
          { success: false, error: 'Motivo de desvío inválido.' },
          { status: 400 }
        );
      }
      const reason = rawReason as GobeeDetourReason;
      const extraKm = Number(body?.extraKm);
      if (!Number.isFinite(extraKm) || extraKm < 0 || extraKm > 300) {
        return NextResponse.json(
          { success: false, error: 'Se requiere extraKm válido (>= 0).' },
          { status: 400 }
        );
      }

      const row = await resolveSolicitudRow(admin, id, codigoAcceso);
      if (!row) {
        return NextResponse.json({ success: false, error: 'Solicitud no encontrada.' }, { status: 404 });
      }
      const resolvedCode = String(row.codigo_acceso || codigoAcceso || id);
      const routingConfig = await loadDispatchRoutingConfig(admin);

      const originalFareUSD = Number(row.tarifa_acordada ?? row.tarifa ?? 0);
      const parsedOriginalKm = Number(body?.originalKm ?? row.distancia_km ?? 3);
      const originalKm = Number.isFinite(parsedOriginalKm) && parsedOriginalKm > 0 ? parsedOriginalKm : 3;

      const calc = calculateDetourFairAdjustment({
        originalKm,
        extraKm,
        originalFareUSD,
        config: routingConfig,
      });

      const nowIso = new Date().toISOString();
      const detourProposal: GobeeDetourProposal = {
        id: `detour_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        reason,
        reasonLabel: DETOUR_REASON_LABELS[reason],
        notes:
          typeof body?.notes === 'string' && body.notes.trim()
            ? body.notes.trim().slice(0, 300)
            : undefined,
        originalKm: Number(originalKm.toFixed(2)),
        extraKm: Number(extraKm.toFixed(2)),
        billableExtraKm: calc.billableExtraKm,
        withinFreeTolerance: calc.withinFreeTolerance,
        extraFeeUSD: calc.extraFeeUSD,
        originalFareUSD: Number(originalFareUSD.toFixed(2)),
        proposedTotalUSD: calc.proposedTotalUSD,
        status: calc.withinFreeTolerance ? 'accepted' : 'pending',
        reportedByDriver: String(
          body?.conductorNombre ||
            row.conductor_nombre ||
            auth.user.user_metadata?.full_name ||
            auth.user.email ||
            'Conductor GoBee'
        ).trim(),
        driverLat:
          typeof body?.driverLat === 'number' && Number.isFinite(body.driverLat)
            ? body.driverLat
            : undefined,
        driverLng:
          typeof body?.driverLng === 'number' && Number.isFinite(body.driverLng)
            ? body.driverLng
            : undefined,
        reportedAt: nowIso,
        respondedAt: calc.withinFreeTolerance ? nowIso : undefined,
      };

      await saveTripAdjustment(admin, resolvedCode, (curr) => ({
        ...curr,
        detourProposal,
      }));

      try {
        await admin.from('gobee_security_audit_log').insert({
          actor_id: auth.user.id,
          actor_email: auth.user.email || null,
          actor_role: auth.role,
          action_type: 'GOBEE_DETOUR_REPORTED',
          target_table: 'fletes_solicitudes',
          target_id: String(row.id || resolvedCode),
          after_state: detourProposal,
        });
      } catch {
        // Registro de auditoría vial best-effort
      }

      return NextResponse.json({
        success: true,
        detourProposal,
        withinFreeTolerance: calc.withinFreeTolerance,
      });
    }

    // 4. Pasajero acepta o rechaza el ajuste por desvío mayor
    if (action === 'respond_detour') {
      const decision = body?.decision === 'accepted' || body?.decision === 'rejected' ? body.decision : null;
      if (!decision) {
        return NextResponse.json(
          { success: false, error: 'Se requiere decision (accepted | rejected).' },
          { status: 400 }
        );
      }

      const row = await resolveSolicitudRow(admin, id, codigoAcceso);
      if (!row) {
        return NextResponse.json({ success: false, error: 'Solicitud no encontrada.' }, { status: 404 });
      }
      const resolvedCode = String(row.codigo_acceso || codigoAcceso || id);
      const currentMap = await loadTripAdjustmentsMap(admin);
      const existingProposal = currentMap[resolvedCode]?.detourProposal;

      if (!existingProposal) {
        return NextResponse.json(
          { success: false, error: 'No existe una propuesta de desvío activa para este viaje.' },
          { status: 404 }
        );
      }

      const wasAlreadyAccepted = existingProposal.status === 'accepted';
      const nowIso = new Date().toISOString();
      const updatedProposal: GobeeDetourProposal = {
        ...existingProposal,
        status: decision,
        respondedAt: nowIso,
      };

      await saveTripAdjustment(admin, resolvedCode, (curr) => ({
        ...curr,
        detourProposal: updatedProposal,
      }));

      let tarifaAcordada = Number(row.tarifa_acordada ?? row.tarifa ?? 0);
      if (decision === 'accepted' && updatedProposal.extraFeeUSD > 0) {
        tarifaAcordada = Number(updatedProposal.proposedTotalUSD.toFixed(2));
        if (!wasAlreadyAccepted) {
          await updateSolicitudTarifaAcordada(admin, id, resolvedCode, tarifaAcordada);
        }
      }

      return NextResponse.json({
        success: true,
        detourProposal: updatedProposal,
        tarifaAcordada,
        tarifa_acordada: tarifaAcordada,
      });
    }

    // 5. Conductor notifica llegada exacta al punto de recogida (alerta inmediata al pasajero para solicitar su PIN)
    if (action === 'driver_arrived') {
      const row = await resolveSolicitudRow(admin, id, codigoAcceso);
      if (!row) {
        return NextResponse.json({ success: false, error: 'Solicitud no encontrada.' }, { status: 404 });
      }
      const { error: arrErr } = await admin
        .from('fletes_solicitudes')
        .update({ updated_at: new Date().toISOString() })
        .eq('codigo_acceso', String(row.codigo_acceso || codigoAcceso));
      if (arrErr) {
        return NextResponse.json({ success: false, error: arrErr.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, arrivedAt: new Date().toISOString() });
    }

    // Verificación estricta del PIN del pasajero antes de pasar el viaje a "en_curso"
    if (body?.status === 'en_curso') {
      const existingRow = await resolveSolicitudRow(admin, id, codigoAcceso);
      const expectedPin = String(existingRow?.codigo_acceso || codigoAcceso || '')
        .replace(/[^0-9]/g, '')
        .slice(-4);
      const suppliedPin = String(body?.pin ?? '')
        .replace(/[^0-9]/g, '')
        .slice(-4);
      if (!suppliedPin || (expectedPin && suppliedPin !== expectedPin)) {
        return NextResponse.json(
          {
            success: false,
            error: 'Código PIN de verificación del pasajero requerido o incorrecto para iniciar el viaje.',
          },
          { status: 400 }
        );
      }
    }

    // Persistencia de telemetría GPS del conductor en PostGIS con guardia anti-spoofing
    if (
      typeof body?.driverLat === 'number' &&
      typeof body?.driverLng === 'number' &&
      Number.isFinite(body.driverLat) &&
      Number.isFinite(body.driverLng)
    ) {
      const plate = String(body.conductorPlaca || auth.user.user_metadata?.placa || '').trim().toUpperCase();
      if (plate) {
        const { data: prevPresence } = await admin
          .from('gobee_driver_presence')
          .select('lat, lng, updated_at')
          .eq('plate', plate)
          .maybeSingle();

        let skipPresenceUpdate = false;
        if (prevPresence && typeof prevPresence.lat === 'number' && typeof prevPresence.lng === 'number' && prevPresence.updated_at) {
          const dtSec = Math.max(1, (Date.now() - new Date(prevPresence.updated_at).getTime()) / 1000);
          const distM = haversineMeters(prevPresence.lat, prevPresence.lng, body.driverLat, body.driverLng);
          const impliedKmh = (distM / dtSec) * 3.6;
          if (distM > 250 && impliedKmh > 180) {
            if (!body.status) {
              return NextResponse.json(
                { success: false, error: 'Telemetría GPS rechazada por salto físico imposible (anti-spoofing).' },
                { status: 422 }
              );
            }
            // Si viene una transición de estado (ej. aceptada/en_curso/completada), omitir solo la telemetría pero NO bloquear el estado del viaje
            skipPresenceUpdate = true;
          }
        }

        if (!skipPresenceUpdate) {
          await admin
            .rpc('upsert_gobee_driver_presence', {
              p_driver_id: auth.user.id,
              p_driver_name: String(body.conductorNombre || auth.user.user_metadata?.full_name || 'Conductor Gobee'),
              p_plate: plate,
              p_category: String(body.category || 'gobee_go'),
              p_is_online: true,
              p_lat: body.driverLat,
              p_lng: body.driverLng,
              p_heading: typeof body.heading === 'number' ? body.heading : 0,
              p_speed_kmh: typeof body.speedKmh === 'number' ? body.speedKmh : 0,
              p_accuracy_m: typeof body.accuracyM === 'number' ? body.accuracyM : 15,
              p_active_order_id: null,
            })
            .then(() => {}, () => {});
        }
      }

      if (!body.status) {
        return NextResponse.json({ success: true, telemetryUpdated: true, storage: 'postgis' });
      }
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body?.status === 'string') {
      updatePayload.status = body.status;
      if (body.status === 'en_curso') updatePayload.started_at = new Date().toISOString();
      if (body.status === 'completada') updatePayload.completed_at = new Date().toISOString();
    }
    if (typeof body?.conductorId === 'string' && body.conductorId) {
      updatePayload.conductor_id = body.conductorId;
    }
    if (typeof body?.conductorNombre === 'string') updatePayload.conductor_nombre = body.conductorNombre;
    if (typeof body?.conductorPlaca === 'string') updatePayload.conductor_placa = body.conductorPlaca;
    if (typeof body?.conductorTelefono === 'string') updatePayload.conductor_telefono = body.conductorTelefono;
    if (typeof body?.conductorAvatarUrl === 'string' && body.conductorAvatarUrl) {
      updatePayload.conductor_avatar_url = body.conductorAvatarUrl;
      if (typeof body?.conductorId === 'string' && body.conductorId) {
        await admin
          .from('driver_profiles')
          .update({ avatar_url: body.conductorAvatarUrl })
          .eq('user_id', body.conductorId)
          .then(() => {}, () => {});
      }
    }
    if (typeof body?.vehiculoNombre === 'string') updatePayload.vehiculo_nombre = body.vehiculoNombre;
    if (typeof body?.tarifaAcordada === 'number') updatePayload.tarifa_acordada = body.tarifaAcordada;

    const runUpdate = async (payload: Record<string, unknown>) => {
      const q = admin.from('fletes_solicitudes').update(payload);
      return codigoAcceso
        ? q.eq('codigo_acceso', codigoAcceso).select()
        : q.eq('id', id!).select();
    };

    let { data, error } = await runUpdate(updatePayload);
    if (error && (error.message?.includes('column') || error.code === '42703')) {
      const safeCore: Record<string, unknown> = {};
      if (typeof updatePayload.status === 'string') safeCore.status = updatePayload.status;
      if (typeof updatePayload.conductor_nombre === 'string') safeCore.conductor_nombre = updatePayload.conductor_nombre;
      if (typeof updatePayload.conductor_placa === 'string') safeCore.conductor_placa = updatePayload.conductor_placa;
      if (typeof updatePayload.tarifa_acordada === 'number') safeCore.tarifa_acordada = updatePayload.tarifa_acordada;
      const retry = await runUpdate(Object.keys(safeCore).length > 0 ? safeCore : updatePayload);
      data = retry.data;
      error = retry.error;
      if (error && (error.message?.includes('column') || error.code === '42703') && typeof body?.status === 'string') {
        const minRetry = await runUpdate({ status: body.status });
        data = minRetry.data;
        error = minRetry.error;
      }
    }

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const updatedRow = Array.isArray(data) ? data[0] || null : data;
    return NextResponse.json({ success: true, request: updatedRow });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error actualizando estado de despacho';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
