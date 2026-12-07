import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireServerAuth(req);
    const admin = createAdminClient();

    const body = await req.json().catch(() => null);
    if (!body || typeof body.lat !== 'number' || typeof body.lng !== 'number') {
      return NextResponse.json(
        { success: false, error: 'Se requieren coordenadas GPS reales (lat, lng) para la alerta SOS.' },
        { status: 400 }
      );
    }

    const isRideSos = typeof body.rideId === 'string' && body.rideId.length > 0;
    const triggeredBy: 'PASSENGER' | 'DRIVER' =
      body.triggeredBy === 'DRIVER' || body.role === 'driver' ? 'DRIVER' : 'PASSENGER';
    const isSilent = Boolean(body.isSilent);
    const pointWkt = `SRID=4326;POINT(${body.lng} ${body.lat})`;

    if (isRideSos) {
      const { data: rideRow } = await admin
        .from('rides')
        .select('id, passenger_id, driver_id, tracking_token')
        .eq('id', body.rideId)
        .maybeSingle();

      if (rideRow) {
        if (rideRow.passenger_id !== user.id && rideRow.driver_id !== user.id) {
          return NextResponse.json({ success: false, error: 'No autorizado para emitir SOS en este viaje.' }, { status: 403 });
        }

        const { data: sosAlert, error: sosErr } = await admin
          .from('sos_alerts')
          .insert({
            ride_id: rideRow.id,
            triggered_by: triggeredBy,
            reporter_user_id: user.id,
            trigger_location: pointWkt,
            is_silent: isSilent,
            status: 'ACTIVE',
          })
          .select()
          .single();

        if (sosErr) {
          return NextResponse.json({ success: false, error: sosErr.message }, { status: 500 });
        }

        await admin
          .from('rides')
          .update({ status: 'ALERT_ACTIVE' })
          .eq('id', rideRow.id);

        let nearbyDrivers: unknown[] = [];
        if (triggeredBy === 'DRIVER') {
          const { data: supportDrivers } = await admin.rpc('find_nearby_drivers_for_sos', {
            p_location: pointWkt,
            p_radius_meters: 2000,
            p_limit: 3,
          });
          nearbyDrivers = Array.isArray(supportDrivers) ? supportDrivers : [];
        }

        return NextResponse.json({
          success: true,
          alert: sosAlert,
          trackingToken: rideRow.tracking_token,
          nearbyDrivers,
          emergencyPhone: '911',
        });
      }
      // Si el viaje está en fletes_solicitudes (no en rides), continuar hacia fletes_sos_alerts sin devolver 404
    }

    // Persistencia para fletes_solicitudes / órdenes GoBee / emergencia directa
    const alertType = ['manual_sos', 'harsh_braking', 'route_deviation', 'prolonged_stop'].includes(body.alertType)
      ? body.alertType
      : 'manual_sos';
    const role = triggeredBy === 'DRIVER' ? 'driver' : 'customer';

    const detailsPayload = {
      ...(typeof body.details === 'object' && body.details ? body.details : {}),
      ...(isRideSos ? { rideId: body.rideId } : {}),
      isSilent,
      userEmail: user.email || null,
    };

    const { data, error } = await admin
      .from('fletes_sos_alerts')
      .insert({
        order_id: typeof body.orderId === 'string' && body.orderId ? body.orderId : null,
        user_id: user.id,
        role,
        alert_type: alertType,
        location: pointWkt,
        lat: body.lat,
        lng: body.lng,
        details: detailsPayload,
        status: 'OPEN',
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      alert: data,
      emergencyPhone: '911',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error registrando alerta SOS';
    const status = message.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
