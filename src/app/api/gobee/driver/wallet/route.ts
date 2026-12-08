import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import { TESORERIA_ECOSISTEMA_GRUPO_SARA } from '@/lib/gobee/gobeeWalletConstants';
import {
  DEFAULT_CUENTAS_BANCARIAS,
  type CuentaBancariaEmpresa,
} from '@/lib/services/datosBancariosService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/gobee/driver/wallet
 * Fuente única de verdad para la Billetera del Conductor (unifica wallets, fletes_conductores y fletes_wallet).
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireServerAuth(req);
    const admin = createAdminClient();
    const plateParam = (
      req.nextUrl.searchParams.get('plate') ||
      String(auth.user.user_metadata?.placa || '')
    )
      .trim()
      .toUpperCase();

    const [walletRes, legacyWalletRes, conductorRes, globalParamsRes] = await Promise.all([
      admin
        .from('wallets')
        .select('driver_recharge_balance, driver_withdrawable_balance')
        .eq('user_id', auth.user.id)
        .maybeSingle(),
      admin
        .from('fletes_wallet')
        .select('balance_usd, total_earned_usd, total_commission_usd')
        .eq('user_id', auth.user.id)
        .maybeSingle(),
      plateParam
        ? admin
            .from('fletes_conductores')
            .select('saldo_billetera, placa')
            .eq('placa', plateParam)
            .limit(1)
            .maybeSingle()
        : admin
            .from('fletes_conductores')
            .select('saldo_billetera, placa')
            .eq('user_id', auth.user.id)
            .limit(1)
            .maybeSingle(),
      admin
        .from('parametros_globales')
        .select('indirectos_default')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const rawParams = (globalParamsRes.data?.indirectos_default as Record<string, unknown>) || {};
    const configuredAccounts =
      Array.isArray(rawParams.cuentas_bancarias) && rawParams.cuentas_bancarias.length > 0
        ? (rawParams.cuentas_bancarias as CuentaBancariaEmpresa[]).filter((c) => c.activa !== false)
        : DEFAULT_CUENTAS_BANCARIAS;

    const atomicRecharge = Number(walletRes.data?.driver_recharge_balance ?? 0);
    const conductorSaldo = Number(conductorRes.data?.saldo_billetera ?? 0);
    const legacySaldo = Number(legacyWalletRes.data?.balance_usd ?? 0);

    // Unificación segura: tomar el saldo real operativo mayor si aún conviven registros legacy
    const unifiedRechargeBalance = Number(
      Math.max(atomicRecharge, conductorSaldo, legacySaldo).toFixed(2)
    );
    const withdrawableBalance = Number(walletRes.data?.driver_withdrawable_balance ?? 0);
    const totalEarnedUsd = Number(legacyWalletRes.data?.total_earned_usd ?? withdrawableBalance);
    const totalCommissionUsd = Number(legacyWalletRes.data?.total_commission_usd ?? 0);

    return NextResponse.json({
      success: true,
      driver_id: auth.user.id,
      plate: conductorRes.data?.placa || plateParam || null,
      driver_recharge_balance: unifiedRechargeBalance,
      driver_withdrawable_balance: withdrawableBalance,
      total_earned_usd: totalEarnedUsd,
      total_commission_usd: totalCommissionUsd,
      can_receive_rides: unifiedRechargeBalance > 0,
      treasury: TESORERIA_ECOSISTEMA_GRUPO_SARA,
      bank_accounts: configuredAccounts,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando billetera del conductor.';
    return NextResponse.json(
      { success: false, error: msg },
      { status: msg.includes('No autenticado') ? 401 : 500 }
    );
  }
}

/**
 * POST /api/gobee/driver/wallet
 * 1) submit_driver_recharge: Registra recarga de conductor (Deuna!, PayPhone o Comprobante Bancario)
 * 2) transfer_withdrawable_to_recharge: Traspaso atómico desde Saldo de Retiro -> Saldo de Recargas
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireServerAuth(req);
    const admin = createAdminClient();
    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ success: false, error: 'Payload inválido.' }, { status: 400 });
    }

    if (body.action === 'transfer_withdrawable_to_recharge') {
      const amountUsd = Number(body.amount_usd || 0);
      const idempotencyKey =
        String(body.idempotency_key || '').trim() ||
        `drv_xfr:${auth.user.id}:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`;

      const { data, error } = await admin.rpc('rpc_driver_transfer_withdrawable_to_recharge', {
        p_driver_id: auth.user.id,
        p_amount: amountUsd,
        p_idempotency_key: idempotencyKey,
      });

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }

      // Sincronizar también fletes_conductores.saldo_billetera si tiene placa asociada
      const plate = String(body.plate || auth.user.user_metadata?.placa || '')
        .trim()
        .toUpperCase();
      if (plate && data?.driver_recharge_balance !== undefined) {
        await admin
          .from('fletes_conductores')
          .update({ saldo_billetera: Number(data.driver_recharge_balance) })
          .eq('placa', plate);
      }

      return NextResponse.json({ success: true, transfer: data });
    }

    if (body.action === 'submit_driver_recharge') {
      const amountUsd = Number(body.amount_usd || 0);
      const method = String(body.method || 'deuna').toUpperCase();
      const referenceNumber = String(body.reference_number || '').trim();
      const bankName = String(body.bank_name || (method === 'DEUNA' ? 'Deuna! Banco Pichincha' : method)).trim();
      const receiptPath =
        String(body.receipt_path || '').trim() ||
        `${auth.user.id}/${Date.now()}-${method.toLowerCase()}-${referenceNumber || 'ref'}.txt`;

      if (!Number.isFinite(amountUsd) || amountUsd < 5) {
        return NextResponse.json(
          { success: false, error: 'El monto mínimo de recarga operativa es $5.00 USD.' },
          { status: 400 }
        );
      }

      if (referenceNumber.length < 4) {
        return NextResponse.json(
          { success: false, error: 'Ingresa el número de comprobante o referencia (mínimo 4 caracteres).' },
          { status: 400 }
        );
      }

      const { data: inserted, error: insertErr } = await admin
        .from('bank_transfer_recharges')
        .insert({
          user_id: auth.user.id,
          amount_usd: Number(amountUsd.toFixed(2)),
          bank_name: bankName,
          reference_number: referenceNumber,
          receipt_path: receiptPath,
          status: 'pending',
        })
        .select()
        .maybeSingle();

      if (insertErr) {
        // Fallback resiliente si la tabla bank_transfer_recharges aún no fue migrada en el entorno
        await admin.from('fletes_payment_intents').insert({
          user_id: auth.user.id,
          gateway: method.toLowerCase(),
          intent_type: 'topup',
          amount_usd: Number(amountUsd.toFixed(2)),
          deferred_months: 0,
          status: 'PENDING',
          gateway_ref: referenceNumber,
          raw_response: { bankName, receiptPath, role: 'driver' },
        });
      }

      return NextResponse.json({
        success: true,
        recharge: inserted || { amount_usd: amountUsd, reference_number: referenceNumber, status: 'pending' },
        message: `Comprobante ${referenceNumber} por $${amountUsd.toFixed(
          2
        )} USD registrado correctamente. Tesorería GoBee (/admin/fletes) acreditará tu Saldo Operativo en minutos.`,
      });
    }

    return NextResponse.json({ success: false, error: 'Acción no reconocida.' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error procesando billetera del conductor.';
    return NextResponse.json(
      { success: false, error: msg },
      { status: msg.includes('No autenticado') ? 401 : 500 }
    );
  }
}
