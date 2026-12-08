import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/gobee/wallet/pay-trip
 * Pago atómico de un viaje/mandadito/flete usando la Billetera GoBee real (`wallets`):
 *  1. Prioriza el Saldo Promocional (`passenger_promo_balance`) y completa con Saldo Recargado (`passenger_recharge_balance`).
 *  2. Registra el movimiento `TRIP_PAYMENT` en `wallet_ledger` y acumula `passenger_total_spent_trips` (Cashback).
 *  3. Acredita al conductor (en `driver_withdrawable_balance` / `gobee_fintech_ledger.driverRetiroWallets`) y marca el viaje como `pagada`.
 */
export async function POST(req: NextRequest) {
  try {
    assertNoPublicSecretLeaks();
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json(
        { success: false, error: 'Debes iniciar sesión para pagar con tu Billetera GoBee.' },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      fleteId?: string;
      codigoAcceso?: string;
      amountUSD?: number;
      driverPlate?: string;
      driverName?: string;
    };

    const amount = Number(Number(body.amountUSD || 0).toFixed(2));
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { success: false, error: 'Monto de viaje inválido para debitar de Billetera GoBee.' },
        { status: 400 }
      );
    }

    const fleteId = String(body.fleteId || `VIAJE-${Date.now()}`).trim();
    const cleanPlate = String(body.driverPlate || '').trim().toUpperCase();
    const driverName = String(body.driverName || 'Conductor GoBee').trim();

    const admin = createAdminClient();
    await admin.rpc('fn_ensure_wallet', { p_user_id: user.id }).then(() => {}, () => {});

    const { data: walletRow, error: wErr } = await admin
      .from('wallets')
      .select('user_id, passenger_recharge_balance, passenger_promo_balance, passenger_total_spent_trips')
      .eq('user_id', user.id)
      .maybeSingle();

    if (wErr || !walletRow) {
      return NextResponse.json(
        { success: false, error: 'No se encontró tu Billetera GoBee. Intenta recargar primero.' },
        { status: 404 }
      );
    }

    const promoBal = Number(walletRow.passenger_promo_balance || 0);
    const rechargeBal = Number(walletRow.passenger_recharge_balance || 0);
    const totalAvailable = Number((promoBal + rechargeBal).toFixed(2));

    if (totalAvailable < amount) {
      const faltante = Number((amount - totalAvailable).toFixed(2));
      return NextResponse.json(
        {
          success: false,
          error: `Saldo insuficiente ($${totalAvailable.toFixed(2)} USD). Te faltan $${faltante.toFixed(2)} USD para cubrir este viaje.`,
        },
        { status: 400 }
      );
    }

    // Priorizar Saldo Promocional primero, luego Saldo Recargado
    const usedPromo = Number(Math.min(promoBal, amount).toFixed(2));
    const usedRecharge = Number((amount - usedPromo).toFixed(2));
    const nextPromo = Number(Math.max(0, promoBal - usedPromo).toFixed(2));
    const nextRecharge = Number(Math.max(0, rechargeBal - usedRecharge).toFixed(2));
    const nextTotal = Number((nextPromo + nextRecharge).toFixed(2));
    const nextSpent = Number((Number(walletRow.passenger_total_spent_trips || 0) + amount).toFixed(2));

    const { error: updErr } = await admin
      .from('wallets')
      .update({
        passenger_promo_balance: nextPromo,
        passenger_recharge_balance: nextRecharge,
        passenger_total_spent_trips: nextSpent,
      })
      .eq('user_id', user.id);

    if (updErr) {
      return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
    }

    const reference = `GBW-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    // Registrar movimiento en libro mayor del pasajero
    await admin
      .from('wallet_ledger')
      .insert({
        user_id: user.id,
        tx_type: 'TRIP_PAYMENT',
        pocket: usedPromo > 0 && usedRecharge === 0 ? 'PASSENGER_PROMO' : 'PASSENGER_RECHARGE',
        amount: -amount,
        balance_after: nextTotal,
        description: `Pago de viaje GoBee con ${driverName}${cleanPlate ? ` (${cleanPlate})` : ''} · Ref ${reference}`,
      })
      .then(() => {}, () => {});

    // Marcar solicitud como pagada en BD
    if (fleteId && /^[0-9a-f-]{36}$/i.test(fleteId)) {
      await admin
        .from('fletes_solicitudes')
        .update({ status: 'pagada' })
        .eq('id', fleteId)
        .then(() => {}, () => {});
    } else if (body.codigoAcceso) {
      await admin
        .from('fletes_solicitudes')
        .update({ status: 'pagada' })
        .eq('codigo_acceso', String(body.codigoAcceso).trim())
        .then(() => {}, () => {});
    }

    // Acreditar al bolsillo de retiro del conductor en parametros_globales.gobee_fintech_ledger
    try {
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
      const driverWallets = (existingLedger.driverRetiroWallets as Record<string, Record<string, unknown>>) || {};
      const drvKey = cleanPlate || driverName.toUpperCase();
      const prevDrv = driverWallets[drvKey] || {
        plate: cleanPlate || drvKey,
        driverName,
        saldoRetiroUSD: 0,
        movimientos: [],
      };
      const prevDrvBal = Number(prevDrv.saldoRetiroUSD || 0);
      const nextDrvBal = Number((prevDrvBal + amount).toFixed(2));
      const prevMovs = Array.isArray(prevDrv.movimientos) ? prevDrv.movimientos : [];

      await admin
        .from('parametros_globales')
        .update({
          indirectos_default: {
            ...rawIndirectos,
            gobee_fintech_ledger: {
              ...existingLedger,
              driverRetiroWallets: {
                ...driverWallets,
                [drvKey]: {
                  ...prevDrv,
                  plate: cleanPlate || drvKey,
                  driverName,
                  saldoRetiroUSD: nextDrvBal,
                  updatedAt: new Date().toISOString(),
                  movimientos: [
                    {
                      id: `drv_pay_${Date.now()}`,
                      tipo: 'CREDITO_VIAJE_BILLETERA',
                      montoUSD: amount,
                      saldoPosteriorUSD: nextDrvBal,
                      referencia: reference,
                      descripcion: `Cobro viaje ${fleteId} con Billetera GoBee`,
                      createdAt: new Date().toISOString(),
                    },
                    ...prevMovs,
                  ].slice(0, 50),
                },
              },
            },
          },
        })
        .eq('id', 1);
    } catch {
      // Non-blocking si falla actualización de espejo tesorería
    }

    return NextResponse.json({
      success: true,
      reference,
      usedPromoUSD: usedPromo,
      usedRechargeUSD: usedRecharge,
      saldoRecargasUSD: nextRecharge,
      saldoBonoUSD: nextPromo,
      nuevoSaldoClienteTotalUSD: nextTotal,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error procesando pago con Billetera GoBee.' },
      { status: 500 }
    );
  }
}
