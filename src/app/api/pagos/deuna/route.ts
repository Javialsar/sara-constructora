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

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireServerAuth(req);

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ success: false, error: 'Payload inválido.' }, { status: 400 });
    }

    const { orderId, rideId, amountUsd, intentType = 'charge', description } = body;
    let numAmount = Number(amountUsd);

    const apiKey = process.env.DEUNA_API_KEY;
    const apiSecret = process.env.DEUNA_API_SECRET;
    if (!apiKey || !apiSecret) {
      const admin = createAdminClient();
      const { data: globalParams } = await admin
        .from('parametros_globales')
        .select('indirectos_default')
        .eq('id', 1)
        .maybeSingle();
      const rawParams = (globalParams?.indirectos_default as Record<string, unknown>) || {};
      const bankAccounts =
        Array.isArray(rawParams.cuentas_bancarias) && rawParams.cuentas_bancarias.length > 0
          ? (rawParams.cuentas_bancarias as CuentaBancariaEmpresa[]).filter((c) => c.activa !== false)
          : DEFAULT_CUENTAS_BANCARIAS;

      const manualRef = `DEUNA-QR-${Date.now().toString().slice(-6)}`;
      return NextResponse.json({
        success: true,
        fallbackMode: 'INSTITUTIONAL_QR',
        transactionId: manualRef,
        amountUsd: Number.isFinite(numAmount) && numAmount > 0 ? Number(numAmount.toFixed(2)) : 10,
        treasury: TESORERIA_ECOSISTEMA_GRUPO_SARA,
        bankAccounts,
        status: 'PENDING_MANUAL_VOUCHER',
        message:
          'Escanea el Código QR Oficial configurado por administración o transfiere a la cuenta oficial e ingresa tu número de comprobante.',
      });
    }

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
      return NextResponse.json({ success: false, error: 'Monto inválido para cobro QR Deuna!.' }, { status: 400 });
    }

    const internalTxRef = `DEUNA-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const deunaBaseUrl =
      process.env.DEUNA_API_BASE_URL ||
      (process.env.NODE_ENV === 'production'
        ? 'https://merchants.deuna.app/merchant/v1'
        : 'https://merchants-sandbox.deuna.app/merchant/v1');

    const payload = {
      idTransaction: internalTxRef,
      amount: Number(numAmount.toFixed(2)),
      detail: String(description || `SARA FLETES ${orderId || ''}`).slice(0, 80),
      internalTransactionReference: internalTxRef,
      format: '2', // QR dinámico + string EMVCo
    };

    const deunaRes = await fetch(`${deunaBaseUrl}/payment/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'x-api-secret': apiSecret,
      },
      body: JSON.stringify(payload),
    });

    const data = await deunaRes.json().catch(() => null);
    if (!deunaRes.ok || !data) {
      return NextResponse.json(
        {
          success: false,
          error: data?.message || 'Error generando QR dinámico en Deuna! Empresas.',
        },
        { status: 502 }
      );
    }

    const gatewayRef = data.transactionId || internalTxRef;
    await admin.from('fletes_payment_intents').insert({
      order_id: typeof orderId === 'string' && orderId ? orderId : null,
      user_id: user.id,
      gateway: 'deuna',
      intent_type: intentType === 'topup' ? 'topup' : 'charge',
      amount_usd: Number(numAmount.toFixed(2)),
      deferred_months: 0,
      status: 'PENDING',
      gateway_ref: gatewayRef,
      raw_response: data,
    });

    return NextResponse.json({
      success: true,
      transactionId: gatewayRef,
      qrPayload: data.qr || data.qrString || data.deeplink || null,
      qrImageUrl: data.qrImage || null,
      status: 'PENDING_QR',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error interno en Deuna! Empresas';
    const status = message.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
