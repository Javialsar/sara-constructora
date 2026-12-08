import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';
import { parseP2pFeeConfig } from '@/app/api/admin/gobee/p2p-config/route';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Enmascara nombre según privacidad LOPDP Ecuador: ej. "Carlos Mendoza" -> "Carlos M****"
 */
function maskNameLopdp(fullName: string | null | undefined): string {
  const clean = String(fullName || '').trim();
  if (!clean) return 'Pasajero GoBee';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) {
    return parts[0].length <= 2 ? `${parts[0]}****` : `${parts[0].slice(0, 3)}****`;
  }
  const first = parts[0];
  const secondInitial = parts[1].charAt(0).toUpperCase();
  return `${first} ${secondInitial}****`;
}

function normalizeEcuadorPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^\+593\d{9}$/.test(digits)) return digits;
  if (/^593\d{9}$/.test(digits)) return `+${digits}`;
  if (/^0\d{9}$/.test(digits)) return `+593${digits.slice(1)}`;
  return digits;
}

export async function GET(req: NextRequest) {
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

    const rawPhone = req.nextUrl.searchParams.get('phone') || '';
    const phone = normalizeEcuadorPhone(rawPhone);

    if (!/^\+593\d{9}$/.test(phone)) {
      return NextResponse.json(
        { success: false, error: 'Ingrese un teléfono ecuatoriano válido (09XXXXXXXX o +593XXXXXXXXX).' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: receiver, error } = await admin
      .from('wallets')
      .select('user_id, full_name, phone_e164')
      .eq('phone_e164', phone)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!receiver) {
      return NextResponse.json(
        { success: false, error: 'No se encontró un pasajero GoBee con ese número.' },
        { status: 404 }
      );
    }

    if (receiver.user_id === user.id) {
      return NextResponse.json(
        { success: false, error: 'No puedes transferirte saldo a tu propia cuenta.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      recipient: {
        masked_name: maskNameLopdp(receiver.full_name),
        phone_e164: receiver.phone_e164,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error buscando receptor.' },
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

    if (body.action === 'set_pin') {
      const pin = String(body.pin || '').trim();
      const { data, error } = await admin.rpc('rpc_set_transfer_pin', {
        p_user_id: user.id,
        p_pin: pin,
      });
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({ success: true, result: data });
    }

    const receiverPhone = normalizeEcuadorPhone(String(body.receiver_phone || ''));
    const amount = Number(Number(body.amount_usd || 0).toFixed(2));
    const pin = String(body.pin || '').trim();
    const idempotencyKey =
      String(body.idempotency_key || '').trim() ||
      `p2p:${user.id}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;

    if (!Number.isFinite(amount) || amount < 0.5) {
      return NextResponse.json(
        { success: false, error: 'El monto mínimo de transferencia P2P es $0.50 USD.' },
        { status: 400 }
      );
    }

    // Leer configuración de comisión P2P configurada en /admin/fletes
    const [{ data: globalRow }, { data: senderWallet }] = await Promise.all([
      admin.from('parametros_globales').select('indirectos_default').eq('id', 1).maybeSingle(),
      admin.from('wallets').select('passenger_recharge_balance').eq('user_id', user.id).maybeSingle(),
    ]);

    const rawIndirectos = ((globalRow?.indirectos_default as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;
    const p2pCfg = parseP2pFeeConfig(rawIndirectos);
    const appliedFeeUSD =
      p2pCfg.freeBelowUSD > 0 && amount < p2pCfg.freeBelowUSD ? 0 : p2pCfg.feeUSD;
    const totalRequiredUSD = Number((amount + appliedFeeUSD).toFixed(2));
    const currentRechargeBalance = Number(senderWallet?.passenger_recharge_balance || 0);

    if (currentRechargeBalance < totalRequiredUSD) {
      return NextResponse.json(
        {
          success: false,
          error: `Saldo Recargado insuficiente. Necesitas $${totalRequiredUSD.toFixed(2)} USD ($${amount.toFixed(2)} + $${appliedFeeUSD.toFixed(2)} de comisión GoBee) y dispones de $${currentRechargeBalance.toFixed(2)} USD.`,
        },
        { status: 400 }
      );
    }

    const { data, error } = await admin.rpc('rpc_transfer_p2p_balance', {
      p_sender_id: user.id,
      p_receiver_phone: receiverPhone,
      p_amount: amount,
      p_pin: pin,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    // Cobrar la comisión de servicio P2P configurada al emisor y acreditarla a la tesorería GoBee
    if (appliedFeeUSD > 0) {
      const { data: postWallet } = await admin
        .from('wallets')
        .select('passenger_recharge_balance')
        .eq('user_id', user.id)
        .maybeSingle();

      const afterTransferBal = Number(postWallet?.passenger_recharge_balance ?? Math.max(0, currentRechargeBalance - amount));
      const finalBal = Number(Math.max(0, afterTransferBal - appliedFeeUSD).toFixed(2));

      await admin
        .from('wallets')
        .update({ passenger_recharge_balance: finalBal })
        .eq('user_id', user.id);

      await admin
        .from('wallet_ledger')
        .insert({
          user_id: user.id,
          tx_type: 'P2P_OUT',
          pocket: 'PASSENGER_RECHARGE',
          amount: -appliedFeeUSD,
          balance_after: finalBal,
          description: `Comisión servicio GoBee P2P (envío a ${receiverPhone})`,
        })
        .then(() => {}, () => {});

      const existingLedger = (rawIndirectos.gobee_fintech_ledger as Record<string, unknown>) || {};
      const nextTotalCommissions = Number(
        (Number(existingLedger.totalEcosystemCommissionsUSD || 0) + appliedFeeUSD).toFixed(2)
      );

      await admin
        .from('parametros_globales')
        .update({
          indirectos_default: {
            ...rawIndirectos,
            gobee_fintech_ledger: {
              ...existingLedger,
              totalEcosystemCommissionsUSD: nextTotalCommissions,
            },
          },
        })
        .eq('id', 1)
        .then(() => {}, () => {});
    }

    return NextResponse.json({
      success: true,
      transfer: data,
      fee_usd: appliedFeeUSD,
      total_debited_usd: totalRequiredUSD,
      idempotency_key: idempotencyKey,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error en transferencia P2P.' },
      { status: 500 }
    );
  }
}
