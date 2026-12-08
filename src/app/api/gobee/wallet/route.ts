import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';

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

    const [walletRes, rulesRes, ledgerRes, referralsRes, tripsRes] = await Promise.all([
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
    ]);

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

    const rules = rulesRes.data || {
      welcome_bonus_amount: 2.5,
      first_recharge_bonus_pct: 20,
      referral_reward_amount: 1.0,
      referral_min_recharge: 5.0,
      cashback_spend_milestone: 50.0,
      cashback_reward_pct: 5.0,
      p2p_daily_limit: 50.0,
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
      const receiptPath = String(body.receipt_path || '').trim();

      if (amountUsd < 5 || !bankName || !referenceNumber || !receiptPath) {
        return NextResponse.json(
          { success: false, error: 'Complete monto (>= $5), banco, número de comprobante y archivo.' },
          { status: 400 }
        );
      }

      const { data, error } = await admin
        .from('bank_transfer_recharges')
        .insert({
          user_id: user.id,
          amount_usd: amountUsd,
          bank_name: bankName,
          reference_number: referenceNumber,
          receipt_path: receiptPath,
          status: 'pending',
        })
        .select()
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        recharge: data,
        message: 'Comprobante enviado a revisión en /admin/fletes. Se acreditará en minutos.',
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
