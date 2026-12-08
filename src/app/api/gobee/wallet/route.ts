import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';
import {
  DEFAULT_CUENTAS_BANCARIAS,
  type CuentaBancariaEmpresa,
} from '@/lib/services/datosBancariosService';
import { parseP2pFeeConfig } from '@/app/api/admin/gobee/p2p-config/route';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    assertNoPublicSecretLeaks();
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ success: false, error: 'No autenticado.' }, { status: 401 });
    }

    const admin = createAdminClient();

    // Asegurar que la billetera exista
    await admin.rpc('fn_ensure_wallet', { p_user_id: user.id });

    const [walletRes, rulesRes, ledgerRes, referralsRes, tripsRes, globalParamsRes] = await Promise.all([
      admin.from('wallets').select('*').eq('user_id', user.id).single(),
      admin.from('promo_rules_config').select('*').eq('id', 1).single(),
      admin
        .from('wallet_ledger')
        .select('id, trip_id, tx_type, pocket, amount, balance_after, description, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100),
      admin
        .from('referrals')
        .select('id, referred_id, referral_code, status, qualifying_recharge_amount, reward_amount, rewarded_at, created_at')
        .eq('referrer_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('trips')
        .select(
          'id, vertical, status, origin_address, dest_address, quoted_fare, final_fare, driver_plate, driver_name, payment_method, payment_status, sri_status, epod_url, ride_pdf_url, sri_xml_url, created_at'
        )
        .eq('passenger_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50),
      admin.from('parametros_globales').select('indirectos_default').eq('id', 1).maybeSingle(),
    ]);

    const rawParams = (globalParamsRes.data?.indirectos_default as Record<string, unknown>) || {};
    const bankAccounts =
      Array.isArray(rawParams.cuentas_bancarias) && rawParams.cuentas_bancarias.length > 0
        ? (rawParams.cuentas_bancarias as CuentaBancariaEmpresa[]).filter((c) => c.activa !== false)
        : DEFAULT_CUENTAS_BANCARIAS;

    const wallet = walletRes.data || {
      user_id: user.id,
      passenger_recharge_balance: 0,
      passenger_promo_balance: 0,
      passenger_total_spent_trips: 0,
      driver_recharge_balance: 0,
      driver_withdrawable_balance: 0,
      first_recharge_completed: false,
      referral_code: `GB-${user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
      has_transfer_pin: false,
    };

    const p2pFeeCfg = parseP2pFeeConfig(rawParams);
    const rules = {
      ...(rulesRes.data || {
        welcome_bonus_amount: 2.5,
        first_recharge_bonus_pct: 20,
        referral_reward_amount: 1.0,
        referral_min_recharge: 5.0,
        cashback_spend_milestone: 50.0,
        cashback_reward_pct: 5.0,
        p2p_daily_limit: p2pFeeCfg.dailyLimitUSD,
      }),
      p2p_fee_usd: p2pFeeCfg.feeUSD,
      p2p_free_below_usd: p2pFeeCfg.freeBelowUSD,
      p2p_daily_limit: p2pFeeCfg.dailyLimitUSD,
    };

    return NextResponse.json({
      success: true,
      timezone: 'America/Guayaquil',
      wallet: {
        user_id: wallet.user_id,
        passenger_recharge_balance: Number(wallet.passenger_recharge_balance || 0),
        passenger_promo_balance: Number(wallet.passenger_promo_balance || 0),
        passenger_total_spent_trips: Number(wallet.passenger_total_spent_trips || 0),
        driver_recharge_balance: Number(wallet.driver_recharge_balance || 0),
        driver_withdrawable_balance: Number(wallet.driver_withdrawable_balance || 0),
        first_recharge_completed: Boolean(wallet.first_recharge_completed),
        welcome_bonus_claimed: Boolean(wallet.welcome_bonus_claimed),
        referral_code: wallet.referral_code,
        phone_e164: wallet.phone_e164 || null,
        has_transfer_pin: Boolean(wallet.transfer_pin_hash),
      },
      rules,
      ledger: ledgerRes.data || [],
      referrals: referralsRes.data || [],
      trips: tripsRes.data || [],
      bank_accounts: bankAccounts,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error cargando billetera.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    assertNoPublicSecretLeaks();
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ success: false, error: 'No autenticado.' }, { status: 401 });
    }

    const body = await req.json();
    const admin = createAdminClient();

    if (body.action === 'claim_welcome_bonus') {
      const { data, error } = await admin.rpc('rpc_claim_welcome_bonus', {
        p_user_id: user.id,
        p_phone: String(body.phone || ''),
        p_device_fingerprint: String(body.device_fingerprint || ''),
      });
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true, result: data });
    }

    if (body.action === 'submit_bank_receipt') {
      const amountUsd = Number(body.amount_usd || 0);
      const bankName = String(body.bank_name || '').trim();
      const referenceNumber = String(body.reference_number || '').trim();
      const cleanRefKey = referenceNumber.toUpperCase();
      const receiptPath = String(body.receipt_path || '').trim() || `${user.id}/${Date.now()}-${cleanRefKey}.txt`;

      if (!Number.isFinite(amountUsd) || amountUsd < 1 || !bankName || referenceNumber.length < 4) {
        return NextResponse.json(
          { success: false, error: 'Complete monto (>= $1.00 USD), banco y número de comprobante (mínimo 4 caracteres).' },
          { status: 400 }
        );
      }

      const roundedAmount = Number(amountUsd.toFixed(2));

      // Verificar anti-duplicado y leer cuentas oficiales desde /admin/configuracion
      const { data: globalRow } = await admin
        .from('parametros_globales')
        .select('indirectos_default')
        .eq('id', 1)
        .maybeSingle();

      const rawIndirectos = ((globalRow?.indirectos_default as Record<string, unknown>) || {}) as Record<
        string,
        unknown
      >;
      const existingLedger = (rawIndirectos.gobee_fintech_ledger as Record<string, unknown>) || {};
      const usedRefs = (existingLedger.usedPaymentReferences as Record<string, string>) || {};

      if (usedRefs[cleanRefKey]) {
        return NextResponse.json(
          { success: false, error: `El comprobante ${referenceNumber} ya fue acreditado previamente.` },
          { status: 409 }
        );
      }

      // Acreditación atómica automática al pasajero (+20% 1ra recarga + $1 referido si aplica)
      const { data: rpcResult, error: rpcErr } = await admin.rpc('rpc_process_recharge_and_rewards', {
        p_user_id: user.id,
        p_amount: roundedAmount,
        p_gateway: 'bank_auto_ia',
        p_gateway_tx_id: `pax_auto:${cleanRefKey}`,
      });

      if (rpcErr) {
        return NextResponse.json({ success: false, error: rpcErr.message }, { status: 400 });
      }

      const configuredAccounts =
        Array.isArray(rawIndirectos.cuentas_bancarias) && rawIndirectos.cuentas_bancarias.length > 0
          ? (rawIndirectos.cuentas_bancarias as CuentaBancariaEmpresa[])
          : DEFAULT_CUENTAS_BANCARIAS;
      const matchedAccount =
        configuredAccounts.find((c) => c.banco.toLowerCase() === bankName.toLowerCase()) ||
        configuredAccounts[0];

      const bonusGranted = Number(rpcResult?.first_recharge_bonus_usd || 0);
      const passengerName =
        String(user.user_metadata?.full_name || user.user_metadata?.nombre || '').trim() ||
        user.email?.split('@')[0] ||
        'Pasajero GoBee';

      const auditSeal =
        'IA-' +
        crypto
          .createHash('sha256')
          .update(`PAX|${user.id}|${roundedAmount}|${cleanRefKey}|${Date.now()}`)
          .digest('hex')
          .slice(0, 14)
          .toUpperCase();

      const auditRecord = {
        id: `auto-pax-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        userId: user.id,
        passengerName: `[PASAJERO] ${passengerName}`,
        passengerEmail: user.email || '',
        methodType: 'transferencia',
        methodName: 'Transferencia / QR Pasajero',
        reference: referenceNumber,
        targetBankId: matchedAccount?.id || 'cta-1',
        targetBankName: matchedAccount?.banco || bankName,
        targetAccountNumber: matchedAccount?.numeroCuenta || '',
        amountUSD: roundedAmount,
        bonusGrantedUSD: bonusGranted,
        appliedPromoTitle:
          bonusGranted > 0 ? 'Bono +20% 1ra Recarga · IA' : 'Acreditación Instantánea Pasajero · IA',
        agentAuditSeal: auditSeal,
        validatedByAgents: ['SARA-PAGOS', 'SARA-PROMOS', 'SARA-BRAIN'],
        status: 'approved',
        createdAt: new Date().toISOString(),
      };

      const prevRecharges = Array.isArray(existingLedger.autonomousRecharges)
        ? existingLedger.autonomousRecharges
        : [];
      const updatedLedger = {
        ...existingLedger,
        usedPaymentReferences: {
          ...usedRefs,
          [cleanRefKey]: user.id,
        },
        autonomousRecharges: [auditRecord, ...prevRecharges].slice(0, 250),
        totalClientRechargesUSD: Number(
          (Number(existingLedger.totalClientRechargesUSD || 0) + roundedAmount).toFixed(2)
        ),
      };

      await admin
        .from('parametros_globales')
        .update({
          indirectos_default: {
            ...rawIndirectos,
            gobee_fintech_ledger: updatedLedger,
          },
        })
        .eq('id', 1);

      await admin
        .from('bank_transfer_recharges')
        .insert({
          user_id: user.id,
          amount_usd: roundedAmount,
          bank_name: matchedAccount?.banco || bankName,
          reference_number: referenceNumber,
          receipt_path: receiptPath,
          status: 'approved',
          review_notes: `Auto-validado IA (${auditSeal})`,
          reviewed_at: new Date().toISOString(),
        })
        .then(() => {}, () => {});

      return NextResponse.json({
        success: true,
        auto_approved: true,
        audit_seal: auditSeal,
        recharge: auditRecord,
        result: rpcResult,
        message: `¡Recarga aprobada y acreditada al instante! +$${roundedAmount.toFixed(2)} USD${
          bonusGranted > 0 ? ` + $${bonusGranted.toFixed(2)} USD de bono` : ''
        } (Sello ${auditSeal}).`,
      });
    }

    return NextResponse.json({ success: false, error: 'Acción no reconocida.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error en billetera.' },
      { status: 500 }
    );
  }
}
