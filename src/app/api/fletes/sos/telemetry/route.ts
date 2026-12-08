import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

interface TelemetryPacketInput {
  sosAlertId: string;
  lat: number;
  lng: number;
  speedKmh?: number;
  heading?: number;
  batteryLevel?: number | null;
  recordedAt?: string;
}

export async function POST(req: NextRequest) {
  try {
    const { user, isAdmin } = await requireServerAuth(req);
    const body = (await req.json().catch(() => null)) as {
      packets?: TelemetryPacketInput[];
      alert_id?: string | null;
      ride_id?: string | null;
      lat?: number;
      lng?: number;
      speed_kmh?: number;
      recorded_at?: string;
    } | null;

    const admin = createAdminClient();

    // Soporte para ping GPS en vivo cada 3s desde SaraFloatingSosButton (Pasajero y Conductor)
    if (body && !Array.isArray(body.packets) && Number.isFinite(Number(body.lat)) && Number.isFinite(Number(body.lng))) {
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      const alertId = String(body.alert_id || '').trim();

      if (alertId && !alertId.startsWith('SOS-LOCAL-')) {
        // 1. Actualizar fletes_sos_alerts (tabla real v2)
        const { data: v2Alert } = await admin
          .from('fletes_sos_alerts')
          .select('id, details')
          .eq('id', alertId)
          .maybeSingle();

        if (v2Alert) {
          const prevDetails = ((v2Alert.details as Record<string, unknown>) || {});
          const prevTrail = Array.isArray(prevDetails.trail)
            ? (prevDetails.trail as [number, number][])
            : [];
          const nextTrail = [...prevTrail, [lat, lng] as [number, number]].slice(-120);
          await admin
            .from('fletes_sos_alerts')
            .update({
              lat,
              lng,
              location: `SRID=4326;POINT(${lng} ${lat})`,
              details: { ...prevDetails, trail: nextTrail, last_ping_at: body.recorded_at || new Date().toISOString() },
            })
            .eq('id', alertId);
        }

        // 2. Actualizar parametros_globales.indirectos_default.gobee_sos_live_alerts (garantizado)
        const { data: globalRow } = await admin
          .from('parametros_globales')
          .select('indirectos_default')
          .eq('id', 1)
          .maybeSingle();

        const rawIndirectos = ((globalRow?.indirectos_default as Record<string, unknown>) || {}) as Record<
          string,
          unknown
        >;
        if (Array.isArray(rawIndirectos.gobee_sos_live_alerts)) {
          const updatedList = (rawIndirectos.gobee_sos_live_alerts as Array<Record<string, unknown>>).map(
            (item) => {
              if (String(item.id) !== alertId) return item;
              const prevTrail = Array.isArray(item.trail) ? (item.trail as [number, number][]) : [];
              return {
                ...item,
                lat,
                lng,
                trail: [...prevTrail, [lat, lng] as [number, number]].slice(-120),
                updated_at: body.recorded_at || new Date().toISOString(),
              };
            }
          );
          await admin
            .from('parametros_globales')
            .update({
              indirectos_default: {
                ...rawIndirectos,
                gobee_sos_live_alerts: updatedList,
              },
            })
            .eq('id', 1);
        }
      }

      return NextResponse.json({ success: true, updated: true, lat, lng });
    }

    if (!body?.packets || !Array.isArray(body.packets) || body.packets.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Se requiere un arreglo no vacío de paquetes forenses.' },
        { status: 400 }
      );
    }

    const firstAlertId = body.packets[0]?.sosAlertId;
    if (!firstAlertId) {
      return NextResponse.json({ success: false, error: 'sosAlertId requerido.' }, { status: 400 });
    }

    if (!isAdmin) {
      const { data: alertRow } = await admin
        .from('sos_alerts')
        .select('id, reporter_user_id, ride_id')
        .eq('id', firstAlertId)
        .maybeSingle();

      if (!alertRow) {
        return NextResponse.json({ success: false, error: 'Alerta SOS no encontrada.' }, { status: 404 });
      }

      if (alertRow.reporter_user_id !== user.id) {
        const { data: rideRow } = await admin
          .from('rides')
          .select('passenger_id, driver_id')
          .eq('id', alertRow.ride_id)
          .maybeSingle();

        if (!rideRow || (rideRow.passenger_id !== user.id && rideRow.driver_id !== user.id)) {
          return NextResponse.json({ success: false, error: 'Acceso denegado a telemetría SOS.' }, { status: 403 });
        }
      }
    }

    const rows = body.packets
      .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Boolean(p.sosAlertId))
      .map((p) => ({
        sos_alert_id: p.sosAlertId,
        location: `SRID=4326;POINT(${p.lng} ${p.lat})`,
        speed_kmh: typeof p.speedKmh === 'number' ? Number(p.speedKmh.toFixed(1)) : 0,
        heading: typeof p.heading === 'number' ? Number(p.heading.toFixed(1)) : 0,
        battery_level: typeof p.batteryLevel === 'number' ? Math.round(p.batteryLevel) : null,
        recorded_at: p.recordedAt || new Date().toISOString(),
      }));

    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: 'Paquetes sin coordenadas válidas.' }, { status: 400 });
    }

    const { error } = await admin.from('sos_telemetry_logs').insert(rows);
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, inserted: rows.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error guardando telemetría SOS';
    const status = message.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, isAdmin } = await requireServerAuth(req);
    const body = (await req.json().catch(() => null)) as {
      sosAlertId?: string;
      audioChunkPath?: string;
    } | null;

    if (!body?.sosAlertId || !body?.audioChunkPath) {
      return NextResponse.json({ success: false, error: 'sosAlertId y audioChunkPath son requeridos.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: alertRow, error: fetchErr } = await admin
      .from('sos_alerts')
      .select('id, reporter_user_id, audio_chunks')
      .eq('id', body.sosAlertId)
      .maybeSingle();

    if (fetchErr || !alertRow) {
      return NextResponse.json({ success: false, error: 'Alerta SOS no encontrada.' }, { status: 404 });
    }

    if (!isAdmin && alertRow.reporter_user_id !== user.id) {
      return NextResponse.json({ success: false, error: 'No autorizado para adjuntar evidencia.' }, { status: 403 });
    }

    const existing = Array.isArray(alertRow.audio_chunks) ? alertRow.audio_chunks : [];
    const updated = [...existing, body.audioChunkPath];

    const { error: updateErr } = await admin
      .from('sos_alerts')
      .update({ audio_chunks: updated })
      .eq('id', body.sosAlertId);

    if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, totalChunks: updated.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error adjuntando evidencia de audio';
    const status = message.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
