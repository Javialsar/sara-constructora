import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { isRequestCompatibleWithDriver } from '@/lib/fletes/vehicleTaxonomy';

export const dynamic = 'force-dynamic';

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

export async function GET(req: NextRequest) {
  try {
    await requireServerAuth(req);
    const admin = createAdminClient();
    const { searchParams } = new URL(req.url);
    const codigoAcceso = searchParams.get('codigoAcceso')?.trim();

    if (codigoAcceso) {
      const { data: rows, error } = await admin
        .from('fletes_solicitudes')
        .select('*')
        .eq('codigo_acceso', codigoAcceso)
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      const list = Array.isArray(rows) ? rows : [];
      const priorityOrder = ['pagada', 'completada', 'en_curso', 'aceptada', 'cancelada', 'pendiente'];
      const data =
        list.sort((a, b) => {
          const pa = priorityOrder.indexOf(String(a.status || 'pendiente'));
          const pb = priorityOrder.indexOf(String(b.status || 'pendiente'));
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

      return NextResponse.json({
        success: true,
        request: data ? { ...data, conductor_avatar_url: driverAvatarUrl || data.conductor_avatar_url || null } : null,
        driverTelemetry,
      });
    }

    const auth = await requireServerAuth(req);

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

    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data, error } = await admin
      .from('fletes_solicitudes')
      .select('*')
      .eq('status', 'pendiente')
      .gte('created_at', tenMinAgo)
      .order('created_at', { ascending: false })
      .limit(10);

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
      : (data || []).filter((reqRow) =>
          isRequestCompatibleWithDriver({
            driverVehicleCategory: driverVehicleCategory || null,
            driverEnabledServices,
            requestModalidad: reqRow.vertical || reqRow.modalidad || null,
            requestVehicleId: reqRow.tipo_vehiculo || null,
          })
        );

    // Enriquecer cliente_nombre real desde wallets cuando falte en la fila
    const missingClientIds = Array.from(
      new Set(
        compatibleRequests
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

    const enrichedRequests = compatibleRequests.map((r) => ({
      ...r,
      cliente_nombre:
        (r.cliente_nombre && r.cliente_nombre !== 'Cliente SARA' ? r.cliente_nombre : null) ||
        (r.cliente_id ? walletNameById.get(String(r.cliente_id)) : null) ||
        r.cliente_nombre ||
        'Pasajero GoBee',
    }));

    return NextResponse.json({
      success: true,
      requests: enrichedRequests,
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

    const codigoAcceso = String(body.codigoAcceso || Math.floor(1000 + Math.random() * 9000));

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
      return NextResponse.json({ success: true, request: existing, deduplicated: true });
    }

    const basePayload = {
      origen: String(body.origen).trim(),
      destino: String(body.destino).trim(),
      tarifa: Number(tarifa.toFixed(2)),
      status: 'pendiente',
      codigo_acceso: codigoAcceso,
    };

    const extendedPayload: Record<string, unknown> = {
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

    let { data: inserted, error } = await admin
      .from('fletes_solicitudes')
      .insert(extendedPayload)
      .select()
      .single();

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

    return NextResponse.json({ success: true, request: inserted });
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
    const codigoAcceso = typeof body?.codigoAcceso === 'string' && body.codigoAcceso ? body.codigoAcceso : null;

    if (!id && !codigoAcceso) {
      return NextResponse.json({ success: false, error: 'Se requiere id o codigoAcceso.' }, { status: 400 });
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
