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
    } | null;

    if (!body?.packets || !Array.isArray(body.packets) || body.packets.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Se requiere un arreglo no vacío de paquetes forenses.' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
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
