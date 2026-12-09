import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  type GobeeDispatchRoutingConfig,
  DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG,
  sanitizeGobeeDispatchRoutingConfig,
} from '@/lib/gobee/dispatchRoutingConfig';

export const dynamic = 'force-dynamic';

const CONFIG_KEY = 'gobee_dispatch_routing_config';

function parseRoutingConfig(
  rawIndirectos: Record<string, unknown>
): GobeeDispatchRoutingConfig {
  const raw = rawIndirectos[CONFIG_KEY] as Partial<GobeeDispatchRoutingConfig> | undefined;
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG;
  }
  return sanitizeGobeeDispatchRoutingConfig(raw);
}

export async function GET() {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const rawIndirectos = ((data?.indirectos_default as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;

    return NextResponse.json({
      success: true,
      config: parseRoutingConfig(rawIndirectos),
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        config: DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG,
        error:
          err instanceof Error
            ? err.message
            : 'Error leyendo configuración de despacho y ruteo GoBee',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireMasterAdmin(req);
    const body = (await req.json().catch(() => ({}))) as Partial<GobeeDispatchRoutingConfig>;

    const nextConfig: GobeeDispatchRoutingConfig = {
      ...sanitizeGobeeDispatchRoutingConfig(body),
      updatedAt: new Date().toISOString(),
    };

    const admin = createAdminClient();
    const { data: current } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const rawIndirectos = ((current?.indirectos_default as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;

    const { error } = await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          [CONFIG_KEY]: nextConfig,
        },
      })
      .eq('id', 1);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    try {
      await admin.from('gobee_security_audit_log').insert({
        actor_id: auth.user.id,
        actor_email: auth.user.email || null,
        actor_role: auth.role,
        action_type: 'UPDATE_DISPATCH_ROUTING_CONFIG',
        target_table: 'parametros_globales',
        target_id: '1',
        after_state: nextConfig,
      });
    } catch {
      // Auditoría best-effort: no fallar si la tabla no existe aún
    }

    return NextResponse.json({
      success: true,
      config: nextConfig,
    });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Error guardando configuración de despacho y ruteo GoBee';
    const status = msg.includes('No autenticado')
      ? 401
      : msg.includes('Acceso denegado')
        ? 403
        : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
