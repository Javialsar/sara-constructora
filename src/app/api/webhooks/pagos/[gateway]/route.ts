import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SUPPORTED_GATEWAYS = new Set(['kushki', 'payphone', 'deuna']);

function getGatewayWebhookSecret(gateway: string): string | null {
  switch (gateway) {
    case 'kushki':
      return process.env.KUSHKI_WEBHOOK_SECRET || process.env.KUSHKI_PRIVATE_KEY || null;
    case 'payphone':
      return process.env.PAYPHONE_WEBHOOK_SECRET || process.env.PAYPHONE_SECRET || null;
    case 'deuna':
      return process.env.DEUNA_WEBHOOK_SECRET || process.env.PAYMENT_GATEWAY_SECRET || null;
    default:
      return null;
  }
}

function verifyHmacSha256(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader || !secret) return false;
  const provided = signatureHeader.replace(/^sha256=/i, '').trim();
  const expected = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  if (provided.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
  } catch {
    return false;
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ gateway: string }> }
) {
  try {
    assertNoPublicSecretLeaks();

    const { gateway: rawGateway } = await context.params;
    const gateway = String(rawGateway || '').toLowerCase().trim();

    if (!SUPPORTED_GATEWAYS.has(gateway)) {
      return NextResponse.json(
        { success: false, error: `Pasarela no soportada: ${gateway}` },
        { status: 400 }
      );
    }

    const secret = getGatewayWebhookSecret(gateway);
    const signatureHeader =
      req.headers.get(`x-${gateway}-signature`) ||
      req.headers.get('x-gobee-signature') ||
      req.headers.get('x-webhook-signature');

    const rawBody = await req.text();

    if (!secret || !signatureHeader || !verifyHmacSha256(rawBody, signatureHeader, secret)) {
      return NextResponse.json(
        { success: false, error: 'Firma HMAC-SHA256 ausente o inválida.' },
        { status: 401 }
      );
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { success: false, error: 'Payload JSON inválido.' },
        { status: 400 }
      );
    }

    const userId = String(payload.user_id || payload.userId || '').trim();
    const amount = Number(payload.amount_usd ?? payload.amount ?? 0);
    const gatewayTxId = String(
      payload.gateway_tx_id || payload.transactionId || payload.reference || payload.id || ''
    ).trim();
    const status = String(payload.status || 'APPROVED').toUpperCase();

    if (!userId || !Number.isFinite(amount) || amount <= 0 || !gatewayTxId) {
      return NextResponse.json(
        { success: false, error: 'Faltan campos obligatorios (user_id, amount_usd, gateway_tx_id).' },
        { status: 400 }
      );
    }

    if (!['APPROVED', 'COMPLETED', 'PAID', 'SUCCESS'].includes(status)) {
      return NextResponse.json({
        success: true,
        ignored: true,
        reason: `Estado ${status} no acreditable`,
      });
    }

    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin.rpc('rpc_process_recharge_and_rewards', {
      p_user_id: userId,
      p_amount: amount,
      p_gateway: gateway,
      p_gateway_tx_id: gatewayTxId,
    });

    if (error) {
      return NextResponse.json(
        { success: false, error: `Error procesando recarga atómica: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      gateway,
      gateway_tx_id: gatewayTxId,
      result: data,
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Error interno procesando webhook de pagos.',
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { success: false, error: 'Método no permitido. Use POST con firma HMAC-SHA256.' },
    { status: 405 }
  );
}
