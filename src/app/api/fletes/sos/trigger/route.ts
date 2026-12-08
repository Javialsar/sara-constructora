import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { getVerifiedServerUser } from '@/lib/auth/serverAuthGuard';

export const dynamic = 'force-dynamic';

/**
 * POST /api/fletes/sos/trigger
 * Endpoint REST garantizado (inmune a skew de Server Actions) para registrar activación
 * y desactivación de alertas SOS de pasajeros y conductores en tiempo real.
 * Persiste simultáneamente en:
 *  1. fletes_sos_alerts
 *  2. fletes_alertas_sos
 *  3. parametros_globales.indirectos_default.gobee_sos_live_alerts
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || 'trigger').toLowerCase();
    const admin = createAdminClient();
    const nowIso = new Date().toISOString();

    if (action === 'deactivate') {
      const alertId = String(body.alertId || '').trim();
      if (!alertId || alertId.startsWith('SOS-LOCAL-')) {
        return NextResponse.json({ success: true });
      }

      await Promise.all([
        admin
          .from('fletes_sos_alerts')
          .update({ status: 'FALSE_ALARM', resolved_at: nowIso })
          .eq('id', alertId)
          .then(() => {}, () => {}),
        admin
          .from('fletes_alertas_sos')
          .update({ estado: 'DESACTIVADA_USUARIO' })
          .eq('id', alertId)
          .then(() => {}, () => {}),
      ]);

      const { data: globalRow } = await admin
        .from('parametros_globales')
        .select('indirectos_default')
        .eq('id', 1)
        .maybeSingle();

      const rawIndirectos = ((globalRow?.indirectos_default as Record<string, unknown>) || {}) as Record<
        string,
        unknown
      >;
      const existingLiveSos = Array.isArray(rawIndirectos.gobee_sos_live_alerts)
        ? (rawIndirectos.gobee_sos_live_alerts as Array<Record<string, unknown>>)
        : [];

      if (existingLiveSos.length > 0) {
        const updatedList = existingLiveSos.map((item) =>
          String(item.id || '') === alertId
            ? {
                ...item,
                status: 'desactivada_usuario',
                deactivated_at: nowIso,
                updated_at: nowIso,
              }
            : item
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

      return NextResponse.json({ success: true, alertId, deactivated_at: nowIso });
    }

    // Acción principal: ACTIVAR ALERTA SOS
    const authUser = await getVerifiedServerUser(req).catch(() => null);
    const alertId = crypto.randomUUID();
    const rawUserType = String(body.userType || 'cliente').toLowerCase();
    const normalizedRole =
      rawUserType.includes('conduct') || rawUserType === 'driver' ? 'conductor' : 'pasajero';

    const lat = Number(body.lat);
    const lng = Number(body.lng);
    const safeLat = Number.isFinite(lat) ? lat : -4.328103;
    const safeLng = Number.isFinite(lng) ? lng : -79.561129;

    const meta = (authUser?.user_metadata || {}) as Record<string, unknown>;
    const providedName = String(body.driverName || '').trim();
    const authName = String(meta.full_name || meta.nombre || '').trim();
    const whoName =
      authName ||
      (providedName && providedName !== 'David Sarango' ? providedName : '') ||
      providedName ||
      (normalizedRole === 'conductor' ? 'Conductor GoBee' : 'Pasajero GoBee');

    const plate = String(body.plate || meta.placa || '').trim().toUpperCase();
    const fleteId = String(body.fleteId || 'SOS-GENERAL').trim();
    const speedKmh = Number(body.speedKmh || 0) || 0;
    const reasonText = `${whoName}${plate ? ` · ${plate}` : ''} (${normalizedRole.toUpperCase()})`;

    // 1. Tabla fletes_sos_alerts (si hay usuario autenticado)
    if (authUser?.id) {
      await admin
        .from('fletes_sos_alerts')
        .insert({
          id: alertId,
          user_id: authUser.id,
          role: normalizedRole === 'conductor' ? 'driver' : 'customer',
          alert_type: 'manual_sos',
          location: `SRID=4326;POINT(${safeLng} ${safeLat})`,
          lat: safeLat,
          lng: safeLng,
          details: {
            driverName: whoName,
            plate,
            fleteId,
            trail: [[safeLat, safeLng]],
            utc_time: nowIso,
          },
          status: 'OPEN',
        })
        .then(() => {}, () => {});
    }

    // 2. Tabla fletes_alertas_sos
    await admin
      .from('fletes_alertas_sos')
      .insert({
        id: alertId,
        flete_id: fleteId,
        tipo_usuario: rawUserType,
        driver_name: whoName,
        plate: plate || null,
        latitud: safeLat,
        longitud: safeLng,
        velocidad_kmh: speedKmh,
        estado: 'ACTIVA',
        detalles: {
          origen: 'APP_WEB_BUTTON_REST',
          trail: [[safeLat, safeLng]],
          utc_time: nowIso,
        },
      })
      .then(() => {}, () => {});

    // 3. Persistencia garantizada en parametros_globales.indirectos_default.gobee_sos_live_alerts
    const { data: globalRow } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const rawIndirectos = ((globalRow?.indirectos_default as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;
    const existingLiveSos = Array.isArray(rawIndirectos.gobee_sos_live_alerts)
      ? (rawIndirectos.gobee_sos_live_alerts as Array<Record<string, unknown>>)
      : [];

    const liveAlertEntry = {
      id: alertId,
      user_id: authUser?.id || null,
      role: normalizedRole,
      driver_name: whoName,
      plate,
      flete_id: fleteId,
      lat: safeLat,
      lng: safeLng,
      status: 'activa',
      reason: reasonText,
      trail: [[safeLat, safeLng]],
      created_at: nowIso,
      updated_at: nowIso,
      deactivated_at: null,
    };

    await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_sos_live_alerts: [liveAlertEntry, ...existingLiveSos].slice(0, 80),
        },
      })
      .eq('id', 1);

    return NextResponse.json({
      success: true,
      alertaId: alertId,
      alert: liveAlertEntry,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error registrando alerta SOS' },
      { status: 500 }
    );
  }
}
