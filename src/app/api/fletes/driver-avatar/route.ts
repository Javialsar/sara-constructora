import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireServerAuth(req);
    const admin = createAdminClient();

    const { data: profile } = await admin
      .from('driver_profiles')
      .select('avatar_url')
      .eq('user_id', user.id)
      .maybeSingle();

    return NextResponse.json({
      success: true,
      avatarUrl: profile?.avatar_url || null,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando foto del conductor';
    const status = msg.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireServerAuth(req);
    const body = (await req.json().catch(() => null)) as {
      avatarUrl?: string;
      fullName?: string;
      plate?: string;
      phone?: string;
    } | null;

    const avatarUrl = typeof body?.avatarUrl === 'string' ? body.avatarUrl.trim() : '';
    if (!avatarUrl) {
      return NextResponse.json(
        { success: false, error: 'Se requiere avatarUrl válido.' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: existing } = await admin
      .from('driver_profiles')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      const { error } = await admin
        .from('driver_profiles')
        .update({
          avatar_url: avatarUrl,
          ...(body?.fullName ? { full_name: body.fullName.trim() } : {}),
          ...(body?.phone ? { phone: body.phone.trim() } : {}),
          ...(body?.plate ? { vehicle_plate: body.plate.trim().toUpperCase() } : {}),
        })
        .eq('user_id', user.id);

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
    } else {
      const cleanPlate =
        (body?.plate || String(user.user_metadata?.placa || '')).trim().toUpperCase() ||
        `GB-${user.id.slice(0, 6).toUpperCase()}`;
      const cleanName =
        (body?.fullName || String(user.user_metadata?.full_name || '')).trim() ||
        'Conductor GoBee';

      const { error } = await admin.from('driver_profiles').insert({
        user_id: user.id,
        full_name: cleanName,
        avatar_url: avatarUrl,
        vehicle_brand: 'Vehículo Verificado',
        vehicle_model: 'GoBee',
        vehicle_color: 'Estándar',
        vehicle_plate: cleanPlate,
        phone: (body?.phone || String(user.user_metadata?.telefono || '')).trim() || null,
      });

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true, avatarUrl });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error guardando foto del conductor';
    const status = msg.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
