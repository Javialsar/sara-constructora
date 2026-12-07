import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const admin = createAdminClient();
    const { searchParams } = new URL(req.url);
    const alertId = searchParams.get('alertId')?.trim() || '';

    const { data: alerts, error } = await admin
      .from('fletes_alertas_sos')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      return NextResponse.json({ success: false, alerts: [], evidence: [], error: error.message }, { status: 500 });
    }

    const activeAlerts = (alerts || []).filter((a: Record<string, unknown>) =>
      ['activa', 'en_atencion', 'ecu911_notificado'].includes(String(a.status || 'activa').toLowerCase())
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
      alerts: alerts || [],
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

    if (!alertId || !['en_atencion', 'ecu911_notificado', 'resuelta'].includes(status)) {
      return NextResponse.json({ success: false, error: 'Parámetros SOS inválidos' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { error } = await admin
      .from('fletes_alertas_sos')
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', alertId);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await admin
      .from('gobee_security_audit_log')
      .insert({
        actor_id: auth.user.id,
        actor_email: auth.user.email || null,
        actor_role: auth.role,
        action_type: 'SOS_PROTOCOL_UPDATE',
        target_table: 'fletes_alertas_sos',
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
