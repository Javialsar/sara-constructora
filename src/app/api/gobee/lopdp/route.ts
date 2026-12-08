import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/gobee/lopdp — Derecho de Portabilidad LOPDP Ecuador (Descarga de datos personales en JSON)
 */
export async function GET() {
  try {
    assertNoPublicSecretLeaks();
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ success: false, error: 'No autenticado.' }, { status: 401 });
    }

    const admin = createAdminClient();
    const [walletRes, ledgerRes, tripsRes, referralsRes] = await Promise.all([
      admin
        .from('wallets')
        .select(
          'user_id, passenger_recharge_balance, passenger_promo_balance, passenger_total_spent_trips, driver_recharge_balance, driver_withdrawable_balance, referral_code, phone_e164, full_name, updated_at'
        )
        .eq('user_id', user.id)
        .maybeSingle(),
      admin
        .from('wallet_ledger')
        .select('id, tx_type, pocket, amount, balance_after, description, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      admin
        .from('trips')
        .select(
          'id, vertical, status, origin_address, dest_address, final_fare, quoted_fare, payment_method, sri_status, created_at'
        )
        .or(`passenger_id.eq.${user.id},driver_id.eq.${user.id}`)
        .order('created_at', { ascending: false }),
      admin
        .from('referrals')
        .select('id, referral_code, status, reward_amount, created_at, rewarded_at')
        .eq('referrer_id', user.id),
    ]);

    const exportBundle = {
      law_reference: 'Ley Orgánica de Protección de Datos Personales (LOPDP Ecuador)',
      exported_at: new Date().toISOString(),
      timezone: 'America/Guayaquil',
      account: {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
      },
      wallet: walletRes.data || null,
      wallet_ledger: ledgerRes.data || [],
      trips: tripsRes.data || [],
      referrals: referralsRes.data || [],
    };

    return new NextResponse(JSON.stringify(exportBundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="gobee-lopdp-datos-${user.id.slice(0, 8)}.json"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error exportando datos LOPDP.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/gobee/lopdp — Derecho de Eliminación / Anonimización LOPDP Ecuador
 * Anonimiza PII en Supabase preservando registros contables y tributarios obligatorios del SRI (7 años).
 */
export async function POST() {
  try {
    assertNoPublicSecretLeaks();
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ success: false, error: 'No autenticado.' }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data, error: rpcErr } = await admin.rpc('rpc_anonymize_user_lopdp', {
      p_user_id: user.id,
    });

    if (rpcErr) {
      return NextResponse.json({ success: false, error: rpcErr.message }, { status: 500 });
    }

    // Anonimizar metadatos no tributarios en auth.users
    await admin.auth.admin.updateUserById(user.id, {
      user_metadata: {
        full_name: 'Usuario Anonimizado LOPDP',
        phone: null,
        lopdp_anonymized_at: new Date().toISOString(),
      },
    });

    return NextResponse.json({
      success: true,
      result: data,
      message:
        'Tus datos personales (PII) fueron anonimizados conforme a la LOPDP. Los comprobantes tributarios del SRI se conservan bloqueados según la ley ecuatoriana.',
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error anonimizando cuenta LOPDP.' },
      { status: 500 }
    );
  }
}
