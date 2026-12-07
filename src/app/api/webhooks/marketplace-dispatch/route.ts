import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

/**
 * Puente SARA Marketplace (/modulos/compras) -> GoBee Despacho Última Milla.
 * Crea automáticamente una solicitud en `fletes_solicitudes` con `vertical = 'marketplace_delivery'`.
 */
export async function POST(req: NextRequest) {
  try {
    await requireServerAuth(req);
    const body = await req.json().catch(() => null);

    if (!body?.origen || !body?.destino) {
      return NextResponse.json(
        { success: false, error: 'Se requieren origen y destino del pedido.' },
        { status: 400 }
      );
    }

    const tarifa = Number(body.tarifa || 0);
    if (!Number.isFinite(tarifa) || tarifa <= 0) {
      return NextResponse.json({ success: false, error: 'Tarifa de envío inválida.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const codigoAcceso = String(Math.floor(1000 + Math.random() * 9000));

    const payload: Record<string, unknown> = {
      origen: String(body.origen).trim(),
      destino: String(body.destino).trim(),
      tarifa: Number(tarifa.toFixed(2)),
      status: 'pendiente',
      codigo_acceso: codigoAcceso,
      vertical: 'marketplace_delivery',
      ...(body.marketplaceOrderId ? { marketplace_order_id: String(body.marketplaceOrderId) } : {}),
      ...(body.material ? { material: String(body.material) } : { material: 'Pedido SARA Marketplace' }),
      ...(typeof body.pesoTon === 'number' ? { peso_ton: body.pesoTon } : {}),
    };

    const { data, error } = await admin
      .from('fletes_solicitudes')
      .insert(payload)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, dispatch: data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error creando despacho Marketplace';
    const status = msg.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
