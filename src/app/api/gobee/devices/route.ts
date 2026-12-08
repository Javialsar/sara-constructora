import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json({ success: false, error: 'No autenticado.' }, { status: 401 });
    }

    const body = await req.json();
    const fcmToken = String(body.fcm_token || '').trim();
    const role = body.role === 'driver' ? 'driver' : 'passenger';
    const platform = ['android', 'ios', 'web'].includes(String(body.platform))
      ? String(body.platform)
      : 'android';

    if (fcmToken.length < 16) {
      return NextResponse.json({ success: false, error: 'fcm_token inválido.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { error: upsertErr } = await admin.from('user_devices').upsert(
      {
        user_id: user.id,
        role,
        fcm_token: fcmToken,
        platform,
        is_active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'fcm_token' }
    );

    if (upsertErr) {
      return NextResponse.json({ success: false, error: upsertErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error registrando dispositivo.' },
      { status: 500 }
    );
  }
}
