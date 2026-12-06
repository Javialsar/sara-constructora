import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireServerAuth(req);

    const token = process.env.PAYPHONE_TOKEN;
    const storeId = process.env.PAYPHONE_STORE_ID;
    if (!token || !storeId) {
      return NextResponse.json(
        {
          success: false,
          error:
            'PayPhone no está configurado en el servidor (faltan PAYPHONE_TOKEN y/o PAYPHONE_STORE_ID).',
        },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ success: false, error: 'Payload inválido.' }, { status: 400 });
    }

    const { orderId, rideId, amountUsd, intentType = 'charge', email, phoneNumber, description } = body;
    let numAmount = Number(amountUsd);

    const admin = createAdminClient();
    if (typeof rideId === 'string' && rideId && intentType !== 'topup') {
      const { data: rideRow } = await admin
        .from('rides')
        .select('id, passenger_id, final_fare, quoted_fare, payment_status')
        .eq('id', rideId)
        .maybeSingle();

      if (!rideRow) {
        return NextResponse.json({ success: false, error: 'Viaje no encontrado.' }, { status: 404 });
      }
      if (rideRow.passenger_id !== user.id) {
        return NextResponse.json({ success: false, error: 'Acceso denegado: Viaje ajeno.' }, { status: 403 });
      }
      if (rideRow.payment_status === 'SETTLED') {
        return NextResponse.json({ success: false, error: 'Este viaje ya fue liquidado.' }, { status: 409 });
      }
      numAmount = Number(rideRow.final_fare ?? rideRow.quoted_fare ?? 0);
    }

    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return NextResponse.json({ success: false, error: 'Monto inválido para PayPhone.' }, { status: 400 });
    }

    const amountCents = Math.round(numAmount * 100);
    const clientTransactionId = `SARA-PP-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const appOrigin = req.nextUrl.origin;

    // API oficial PayPhone Button Prepare (Ecuador, monto en centavos USD)
    const payphoneRes = await fetch('https://pay.payphonetodoesposible.com/api/button/Prepare', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        amount: amountCents,
        amountWithoutTax: amountCents,
        amountWithTax: 0,
        tax: 0,
        service: 0,
        tip: 0,
        currency: 'USD',
        storeId,
        clientTransactionId,
        reference: String(description || `SARA FLETES ${orderId || ''}`).slice(0, 100),
        responseUrl: `${appOrigin}/api/pagos/payphone/webhook`,
        cancellationUrl: `${appOrigin}/fletes?payment=cancelled`,
        email: email || user.email || undefined,
        phoneNumber: phoneNumber || undefined,
      }),
    });

    const data = await payphoneRes.json().catch(() => null);
    if (!payphoneRes.ok || !data?.paymentId) {
      return NextResponse.json(
        {
          success: false,
          error: data?.message || 'Error preparando cajita de pagos PayPhone.',
        },
        { status: 502 }
      );
    }

    await admin.from('fletes_payment_intents').insert({
      order_id: typeof orderId === 'string' && orderId ? orderId : null,
      user_id: user.id,
      gateway: 'payphone',
      intent_type: intentType === 'topup' ? 'topup' : 'charge',
      amount_usd: Number(numAmount.toFixed(2)),
      deferred_months: 0,
      status: 'PENDING',
      gateway_ref: clientTransactionId,
      raw_response: data,
    });

    return NextResponse.json({
      success: true,
      paymentId: data.paymentId,
      clientTransactionId,
      payWithCard: data.payWithCard,
      payWithPayPhone: data.payWithPayPhone,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error interno en PayPhone';
    const status = message.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
