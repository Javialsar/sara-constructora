import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    assertNoPublicSecretLeaks();
    await requireMasterAdmin();

    const admin = createAdminClient();
    const action = req.nextUrl.searchParams.get('action') || 'overview';

    // Generar URL firmada de 15 minutos para documentos privados KYC o comprobantes bancarios
    if (action === 'signed_url') {
      const bucket = req.nextUrl.searchParams.get('bucket') || 'gobee-bank-receipts';
      const path = req.nextUrl.searchParams.get('path') || '';
      if (!['gobee-kyc-docs', 'gobee-bank-receipts'].includes(bucket) || !path) {
        return NextResponse.json({ success: false, error: 'Bucket o ruta inválida.' }, { status: 400 });
      }

      const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, 900);
      if (error || !data?.signedUrl) {
        return NextResponse.json(
          { success: false, error: error?.message || 'No se pudo firmar URL.' },
          { status: 500 }
        );
      }

      return NextResponse.json({ success: true, signed_url: data.signedUrl, expires_in_sec: 900 });
    }

    const [rulesRes, bankRechargesRes, auditLogsRes, sriQueueRes] = await Promise.all([
      admin.from('promo_rules_config').select('*').eq('id', 1).single(),
      admin
        .from('bank_transfer_recharges')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('sri_invoice_queue')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    return NextResponse.json({
      success: true,
      rules: rulesRes.data || null,
      bank_recharges: bankRechargesRes.data || [],
      audit_logs: auditLogsRes.data || [],
      sri_queue: sriQueueRes.data || [],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No autorizado.';
    const status = msg.toLowerCase().includes('no autenticado') ? 401 : 403;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    assertNoPublicSecretLeaks();
    const adminUser = await requireMasterAdmin();
    const admin = createAdminClient();
    const body = await req.json();
    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown';

    // 1. Actualizar reglas promocionales (promo_rules_config)
    if (body.action === 'update_promo_rules') {
      const patch = {
        welcome_bonus_amount: Number(body.welcome_bonus_amount),
        first_recharge_bonus_pct: Number(body.first_recharge_bonus_pct),
        referral_reward_amount: Number(body.referral_reward_amount),
        referral_min_recharge: Number(body.referral_min_recharge),
        cashback_spend_milestone: Number(body.cashback_spend_milestone),
        cashback_reward_pct: Number(body.cashback_reward_pct),
        p2p_daily_limit: Number(body.p2p_daily_limit),
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await admin
        .from('promo_rules_config')
        .update(patch)
        .eq('id', 1)
        .select()
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      await admin.from('admin_audit_logs').insert({
        admin_id: adminUser.user.id,
        action: 'UPDATE_PROMO_RULES_CONFIG',
        target_id: 'promo_rules_config:1',
        payload: patch,
        ip_address: ip,
      });

      return NextResponse.json({ success: true, rules: data });
    }

    // 2. Aprobar o rechazar recarga por transferencia bancaria
    if (body.action === 'review_bank_recharge') {
      const rechargeId = String(body.recharge_id || '').trim();
      const decision = body.decision === 'approved' ? 'approved' : 'rejected';
      const notes = String(body.notes || '').trim();

      const { data: rec, error: recErr } = await admin
        .from('bank_transfer_recharges')
        .select('*')
        .eq('id', rechargeId)
        .single();

      if (recErr || !rec) {
        return NextResponse.json({ success: false, error: 'Comprobante no encontrado.' }, { status: 404 });
      }

      if (rec.status !== 'pending') {
        return NextResponse.json(
          { success: false, error: `El comprobante ya fue procesado (${rec.status}).` },
          { status: 400 }
        );
      }

      let rpcResult = null;
      if (decision === 'approved') {
        const { data: credited, error: rpcErr } = await admin.rpc(
          'rpc_process_recharge_and_rewards',
          {
            p_user_id: rec.user_id,
            p_amount: Number(rec.amount_usd),
            p_gateway: 'bank_transfer',
            p_gateway_tx_id: `bank:${rec.id}:${rec.reference_number}`,
          }
        );

        if (rpcErr) {
          return NextResponse.json({ success: false, error: rpcErr.message }, { status: 500 });
        }
        rpcResult = credited;
      }

      await admin
        .from('bank_transfer_recharges')
        .update({
          status: decision,
          reviewed_by: adminUser.user.id,
          review_notes: notes,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', rechargeId);

      await admin.from('admin_audit_logs').insert({
        admin_id: adminUser.user.id,
        action: decision === 'approved' ? 'APPROVE_BANK_RECHARGE' : 'REJECT_BANK_RECHARGE',
        target_id: rechargeId,
        payload: { user_id: rec.user_id, amount_usd: rec.amount_usd, notes, rpcResult },
        ip_address: ip,
      });

      return NextResponse.json({ success: true, decision, rpcResult });
    }

    return NextResponse.json({ success: false, error: 'Acción administrativa inválida.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No autorizado.';
    const status = msg.toLowerCase().includes('no autenticado') ? 401 : 403;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
