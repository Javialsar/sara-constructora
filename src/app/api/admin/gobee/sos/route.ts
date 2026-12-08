import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

function parseCoordsFromRow(row: Record<string, unknown>): { lat: number | null; lng: number | null } {
  const numLat = row.lat ?? row.latitud;
  const numLng = row.lng ?? row.longitud;
  if (numLat !== undefined && numLat !== null && numLng !== undefined && numLng !== null) {
    const pLat = Number(numLat);
    const pLng = Number(numLng);
    if (Number.isFinite(pLat) && Number.isFinite(pLng) && (pLat !== 0 || pLng !== 0)) {
      return { lat: pLat, lng: pLng };
    }
  }
  const geo = row.trigger_location ?? row.location;
  if (geo && typeof geo === 'object' && 'coordinates' in geo) {
    const coords = (geo as { coordinates?: unknown }).coordinates;
    if (Array.isArray(coords) && coords.length >= 2) {
      return { lat: Number(coords[1]), lng: Number(coords[0]) };
    }
  }
  if (typeof geo === 'string') {
    const match = geo.match(/POINT\(([-\d.]+)\s+([-\d.]+)\)/i);
    if (match) {
      return { lat: Number(match[2]), lng: Number(match[1]) };
    }
  }
  return { lat: null, lng: null };
}

function normalizeSosStatus(
  raw: unknown
): 'activa' | 'en_atencion' | 'ecu911_notificado' | 'resuelta' | 'desactivada_usuario' {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'DESACTIVADA_USUARIO' || s === 'FALSE_ALARM' || s === 'CANCELLED') return 'desactivada_usuario';
  if (s === 'RESOLVED' || s === 'RESUELTA' || s === 'CLOSED') return 'resuelta';
  if (s === 'ECU911_NOTIFICADO' || s === 'ECU911_NOTIFIED') return 'ecu911_notificado';
  if (s === 'EN_ATENCION' || s === 'IN_PROGRESS' || s === 'ACKNOWLEDGED') return 'en_atencion';
  return 'activa';
}

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const admin = createAdminClient();
    const { searchParams } = new URL(req.url);
    const alertId = searchParams.get('alertId')?.trim() || '';

    const [rideSosRes, legacySosRes, altSosRes, globalParamsRes] = await Promise.all([
      admin.from('sos_alerts').select('*').order('created_at', { ascending: false }).limit(30),
      admin.from('fletes_sos_alerts').select('*').order('created_at', { ascending: false }).limit(30),
      admin.from('fletes_alertas_sos').select('*').order('created_at', { ascending: false }).limit(30),
      admin.from('parametros_globales').select('indirectos_default').eq('id', 1).maybeSingle(),
    ]);

    const normalizedAlerts: Array<{
      id: string;
      sourceTable: 'sos_alerts' | 'fletes_sos_alerts' | 'fletes_alertas_sos';
      user_id: string | null;
      role: string;
      lat: number | null;
      lng: number | null;
      status: 'activa' | 'en_atencion' | 'ecu911_notificado' | 'resuelta' | 'desactivada_usuario';
      reason: string | null;
      driver_name?: string | null;
      plate?: string | null;
      flete_id?: string | null;
      deactivated_at?: string | null;
      trail?: [number, number][];
      created_at: string;
    }> = [];

    for (const r of rideSosRes.data || []) {
      const coords = parseCoordsFromRow(r as Record<string, unknown>);
      normalizedAlerts.push({
        id: String(r.id),
        sourceTable: 'sos_alerts',
        user_id: r.reporter_user_id ? String(r.reporter_user_id) : null,
        role: String(r.triggered_by || 'PASSENGER').toLowerCase() === 'driver' ? 'conductor' : 'pasajero',
        lat: coords.lat,
        lng: coords.lng,
        status: normalizeSosStatus(r.status),
        reason: r.is_silent ? 'SOS Silencioso (En Viaje)' : 'SOS En Viaje',
        created_at: String(r.created_at || ''),
      });
    }

    for (const r of legacySosRes.data || []) {
      const rowObj = r as Record<string, unknown>;
      const coords = parseCoordsFromRow(rowObj);
      const det = (rowObj.details as Record<string, unknown>) || {};
      const rawTrail = Array.isArray(det.trail)
        ? (det.trail as unknown[])
            .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
            .map((pt) => [Number(pt[0]), Number(pt[1])] as [number, number])
        : coords.lat !== null && coords.lng !== null
        ? ([[coords.lat, coords.lng]] as [number, number][])
        : [];
      const drvName = det.driverName ? String(det.driverName) : null;
      const drvPlate = det.plate ? String(det.plate) : null;
      const fleteIdVal = det.fleteId ? String(det.fleteId) : null;
      normalizedAlerts.push({
        id: String(r.id),
        sourceTable: 'fletes_sos_alerts',
        user_id: r.user_id ? String(r.user_id) : null,
        role: String(r.role || 'customer').toLowerCase() === 'driver' ? 'conductor' : 'pasajero',
        lat: coords.lat,
        lng: coords.lng,
        status: normalizeSosStatus(r.status),
        reason: drvName ? `${drvName}${drvPlate ? ` · ${drvPlate}` : ''}` : String(r.alert_type || 'manual_sos'),
        driver_name: drvName,
        plate: drvPlate,
        flete_id: fleteIdVal,
        deactivated_at: r.resolved_at ? String(r.resolved_at) : det.deactivated_at ? String(det.deactivated_at) : null,
        trail: rawTrail,
        created_at: String(r.created_at || ''),
      });
    }

    for (const r of altSosRes.data || []) {
      const rowObj = r as Record<string, unknown>;
      const coords = parseCoordsFromRow(rowObj);
      const rawRole = String(rowObj.tipo_usuario || rowObj.role || 'pasajero').toLowerCase();
      const normalizedRole = rawRole.includes('conduct') || rawRole === 'driver' ? 'conductor' : 'pasajero';
      const detalles = (rowObj.detalles as Record<string, unknown>) || {};
      const rawTrail = Array.isArray(detalles.trail)
        ? (detalles.trail as unknown[])
            .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
            .map((pt) => [Number(pt[0]), Number(pt[1])] as [number, number])
        : coords.lat !== null && coords.lng !== null
        ? ([[coords.lat, coords.lng]] as [number, number][])
        : [];
      const whoLabel = rowObj.driver_name
        ? `${String(rowObj.driver_name)}${rowObj.plate ? ` · ${String(rowObj.plate)}` : ''}`
        : null;

      normalizedAlerts.push({
        id: String(r.id),
        sourceTable: 'fletes_alertas_sos',
        user_id: r.user_id ? String(r.user_id) : null,
        role: normalizedRole,
        lat: coords.lat,
        lng: coords.lng,
        status: normalizeSosStatus(rowObj.estado ?? rowObj.status),
        reason: whoLabel || (r.reason ? String(r.reason) : 'Alerta SOS Activa'),
        trail: rawTrail,
        created_at: String(r.created_at || ''),
      });
    }

    // Leer también alertas garantizadas en parametros_globales.indirectos_default.gobee_sos_live_alerts
    const rawParams = (globalParamsRes.data?.indirectos_default as Record<string, unknown>) || {};
    const liveStoredSos = Array.isArray(rawParams.gobee_sos_live_alerts)
      ? (rawParams.gobee_sos_live_alerts as Array<Record<string, unknown>>)
      : [];
    const seenIds = new Set(normalizedAlerts.map((a) => a.id));
    for (const item of liveStoredSos) {
      const id = String(item.id || '');
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const lat = Number(item.lat);
      const lng = Number(item.lng);
      const rawTrail = Array.isArray(item.trail)
        ? (item.trail as unknown[])
            .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
            .map((pt) => [Number(pt[0]), Number(pt[1])] as [number, number])
        : Number.isFinite(lat) && Number.isFinite(lng)
        ? ([[lat, lng]] as [number, number][])
        : [];
      normalizedAlerts.push({
        id,
        sourceTable: 'fletes_sos_alerts',
        user_id: item.user_id ? String(item.user_id) : null,
        role: String(item.role || 'pasajero'),
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        status: normalizeSosStatus(item.status),
        reason: item.reason ? String(item.reason) : 'Alerta SOS Activa',
        driver_name: item.driver_name ? String(item.driver_name) : null,
        plate: item.plate ? String(item.plate) : null,
        flete_id: item.flete_id ? String(item.flete_id) : null,
        deactivated_at: item.deactivated_at ? String(item.deactivated_at) : null,
        trail: rawTrail,
        created_at: String(item.created_at || ''),
      });
    }

    normalizedAlerts.sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );

    const activeAlerts = normalizedAlerts.filter(
      (a) => a.status !== 'resuelta' && a.status !== 'desactivada_usuario'
    );
    const targetAlertId = alertId || (activeAlerts[0]?.id ? String(activeAlerts[0].id) : '');
    const evidence: Array<{
      name: string;
      path: string;
      signedUrl: string;
      createdAt: string | null;
      size: number | null;
      isVideo: boolean;
    }> = [];

    if (targetAlertId) {
      try {
        const { data: files } = await admin.storage
          .from('sos-evidence')
          .list(targetAlertId, { limit: 50, sortBy: { column: 'created_at', order: 'desc' } });

        if (Array.isArray(files) && files.length > 0) {
          const paths = files.map((f) => `${targetAlertId}/${f.name}`);
          const { data: signedList } = await admin.storage
            .from('sos-evidence')
            .createSignedUrls(paths, 600);

          const urlByPath = new Map<string, string>();
          for (const s of signedList || []) {
            if (s.path && s.signedUrl) urlByPath.set(s.path, s.signedUrl);
          }

          for (const f of files) {
            const path = `${targetAlertId}/${f.name}`;
            const signedUrl = urlByPath.get(path);
            if (!signedUrl) continue;
            const lower = f.name.toLowerCase();
            evidence.push({
              name: f.name,
              path,
              signedUrl,
              createdAt: f.created_at || null,
              size: (f.metadata as { size?: number } | null)?.size ?? null,
              isVideo: lower.endsWith('.mp4') || lower.includes('video'),
            });
          }
        }
      } catch {
        // Storage bucket optional if no chunks uploaded yet
      }
    }

    return NextResponse.json({
      success: true,
      alerts: normalizedAlerts,
      activeCount: activeAlerts.length,
      targetAlertId,
      evidence,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando alertas SOS';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, alerts: [], evidence: [], error: msg }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireMasterAdmin(req);
    const body = await req.json().catch(() => null);
    const alertId = String(body?.alertId || '').trim();
    const status = String(body?.status || '').trim();
    const notes = String(body?.notes || '').trim();
    const sourceTable = body?.sourceTable as
      | 'sos_alerts'
      | 'fletes_sos_alerts'
      | 'fletes_alertas_sos'
      | undefined;

    if (!alertId || !['en_atencion', 'ecu911_notificado', 'resuelta'].includes(status)) {
      return NextResponse.json({ success: false, error: 'Parámetros SOS inválidos' }, { status: 400 });
    }

    const admin = createAdminClient();
    const nowIso = new Date().toISOString();

    // Actualizar cada tabla respetando estrictamente su CHECK constraint y columnas reales
    // 1. sos_alerts ('ACTIVE', 'DISPATCHED_ECU911', 'RESOLVED', 'FALSE_ALARM')
    const sosAlertsStatus =
      status === 'resuelta' ? 'RESOLVED' : status === 'ecu911_notificado' ? 'DISPATCHED_ECU911' : 'ACTIVE';
    await admin
      .from('sos_alerts')
      .update({
        status: sosAlertsStatus,
        ...(status === 'resuelta' ? { resolved_at: nowIso } : {}),
      })
      .eq('id', alertId)
      .then(() => {}, () => {});

    // 2. fletes_sos_alerts ('OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'FALSE_ALARM') — sin columna updated_at
    const fletesSosStatus = status === 'resuelta' ? 'RESOLVED' : 'ACKNOWLEDGED';
    await admin
      .from('fletes_sos_alerts')
      .update({
        status: fletesSosStatus,
        ...(status === 'resuelta' ? { resolved_at: nowIso } : {}),
      })
      .eq('id', alertId)
      .then(() => {}, () => {});

    // 3. fletes_alertas_sos
    await admin
      .from('fletes_alertas_sos')
      .update({ estado: status.toUpperCase() })
      .eq('id', alertId)
      .then(() => {}, () => {});

    // 4. parametros_globales.indirectos_default.gobee_sos_live_alerts (garantizado)
    const { data: gpRow } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();
    const gpRaw = (gpRow?.indirectos_default as Record<string, unknown>) || {};
    if (Array.isArray(gpRaw.gobee_sos_live_alerts)) {
      const updatedSos = (gpRaw.gobee_sos_live_alerts as Array<Record<string, unknown>>).map((it) =>
        String(it.id) === alertId
          ? {
              ...it,
              status,
              updated_at: nowIso,
              ...(status === 'resuelta' ? { deactivated_at: nowIso } : {}),
            }
          : it
      );
      await admin
        .from('parametros_globales')
        .update({ indirectos_default: { ...gpRaw, gobee_sos_live_alerts: updatedSos } })
        .eq('id', 1);
    }

    await admin
      .from('gobee_security_audit_log')
      .insert({
        actor_id: auth.user.id,
        actor_email: auth.user.email || null,
        actor_role: auth.role,
        action_type: 'SOS_PROTOCOL_UPDATE',
        target_table: sourceTable || 'sos_alerts',
        target_id: alertId,
        after_state: { status, notes },
      })
      .then(() => {}, () => {});

    return NextResponse.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error actualizando protocolo SOS';
    const statusCode = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status: statusCode });
  }
}
