import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export interface GobeeP2pFeeConfig {
  feeUSD: number;
  freeBelowUSD: number;
  dailyLimitUSD: number;
  updatedAt?: string;
}

export const DEFAULT_GOBEE_P2P_FEE_CONFIG: GobeeP2pFeeConfig = {
  feeUSD: 0.25,
  freeBelowUSD: 0,
  dailyLimitUSD: 50,
};

export function parseP2pFeeConfig(rawIndirectos: Record<string, unknown>): GobeeP2pFeeConfig {
  const cfg = rawIndirectos.gobee_p2p_fee_config as Partial<GobeeP2pFeeConfig> | undefined;
  if (!cfg || typeof cfg !== 'object') return DEFAULT_GOBEE_P2P_FEE_CONFIG;
  const feeUSD = Number(cfg.feeUSD);
  const freeBelowUSD = Number(cfg.freeBelowUSD);
  const dailyLimitUSD = Number(cfg.dailyLimitUSD);
  return {
    feeUSD: Number.isFinite(feeUSD) && feeUSD >= 0 ? Number(feeUSD.toFixed(2)) : DEFAULT_GOBEE_P2P_FEE_CONFIG.feeUSD,
    freeBelowUSD:
      Number.isFinite(freeBelowUSD) && freeBelowUSD >= 0
        ? Number(freeBelowUSD.toFixed(2))
        : DEFAULT_GOBEE_P2P_FEE_CONFIG.freeBelowUSD,
    dailyLimitUSD:
      Number.isFinite(dailyLimitUSD) && dailyLimitUSD >= 5
        ? Number(dailyLimitUSD.toFixed(2))
        : DEFAULT_GOBEE_P2P_FEE_CONFIG.dailyLimitUSD,
    updatedAt: typeof cfg.updatedAt === 'string' ? cfg.updatedAt : undefined,
  };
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
      config: parseP2pFeeConfig(rawIndirectos),
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        config: DEFAULT_GOBEE_P2P_FEE_CONFIG,
        error: err instanceof Error ? err.message : 'Error leyendo configuración P2P',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireMasterAdmin(req);
    const body = (await req.json().catch(() => ({}))) as Partial<GobeeP2pFeeConfig>;

    const feeUSD = Number(body.feeUSD);
    const freeBelowUSD = Number(body.freeBelowUSD ?? 0);
    const dailyLimitUSD = Number(body.dailyLimitUSD ?? 50);

    if (!Number.isFinite(feeUSD) || feeUSD < 0 || feeUSD > 10) {
      return NextResponse.json(
        { success: false, error: 'La comisión P2P debe estar entre $0.00 y $10.00 USD.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(freeBelowUSD) || freeBelowUSD < 0 || freeBelowUSD > 500) {
      return NextResponse.json(
        { success: false, error: 'El monto exento debe estar entre $0.00 y $500.00 USD.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(dailyLimitUSD) || dailyLimitUSD < 5 || dailyLimitUSD > 1000) {
      return NextResponse.json(
        { success: false, error: 'El límite diario P2P debe estar entre $5.00 y $1,000.00 USD.' },
        { status: 400 }
      );
    }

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
    const nextConfig: GobeeP2pFeeConfig = {
      feeUSD: Number(feeUSD.toFixed(2)),
      freeBelowUSD: Number(freeBelowUSD.toFixed(2)),
      dailyLimitUSD: Number(dailyLimitUSD.toFixed(2)),
      updatedAt: new Date().toISOString(),
    };

    const { error } = await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          gobee_p2p_fee_config: nextConfig,
        },
      })
      .eq('id', 1);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await admin
      .from('gobee_security_audit_log')
      .insert({
        actor_id: auth.user.id,
        actor_email: auth.user.email || null,
        actor_role: auth.role,
        action_type: 'UPDATE_P2P_FEE_CONFIG',
        target_table: 'parametros_globales',
        target_id: '1',
        after_state: nextConfig,
      })
      .then(() => {}, () => {});

    return NextResponse.json({
      success: true,
      config: nextConfig,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error guardando configuración P2P';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
