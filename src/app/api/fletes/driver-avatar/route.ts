import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const AVATAR_BUCKET = 'gobee-avatars';

async function ensureAvatarBucket(admin: ReturnType<typeof createAdminClient>) {
  const { data: buckets } = await admin.storage.listBuckets();
  const exists = Array.isArray(buckets) && buckets.some((b) => b.id === AVATAR_BUCKET);
  if (!exists) {
    await admin.storage.createBucket(AVATAR_BUCKET, {
      public: true,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      fileSizeLimit: 1024 * 1024,
    });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireServerAuth(req);
    const admin = createAdminClient();

    const metaUrl =
      typeof user.user_metadata?.avatar_url === 'string' &&
      user.user_metadata.avatar_url.startsWith('http')
        ? user.user_metadata.avatar_url
        : null;

    if (metaUrl) {
      return NextResponse.json({ success: true, avatarUrl: metaUrl });
    }

    const { data: profile } = await admin
      .from('driver_profiles')
      .select('avatar_url')
      .eq('user_id', user.id)
      .maybeSingle();

    if (profile?.avatar_url) {
      return NextResponse.json({ success: true, avatarUrl: profile.avatar_url });
    }

    const { data: files } = await admin.storage.from(AVATAR_BUCKET).list('', {
      search: `${user.id}.jpg`,
      limit: 1,
    });
    if (Array.isArray(files) && files.some((f) => f.name === `${user.id}.jpg`)) {
      const { data: pub } = admin.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(`${user.id}.jpg`);
      return NextResponse.json({ success: true, avatarUrl: pub.publicUrl });
    }

    return NextResponse.json({ success: true, avatarUrl: null });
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

    const rawInput = typeof body?.avatarUrl === 'string' ? body.avatarUrl.trim() : '';
    if (!rawInput) {
      return NextResponse.json(
        { success: false, error: 'Se requiere avatarUrl válido.' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    let finalPublicUrl = rawInput;

    // Si viene en base64 data:image/*, subir al bucket público gobee-avatars para obtener URL corta HTTPS
    if (rawInput.startsWith('data:image/')) {
      const match = rawInput.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return NextResponse.json({ success: false, error: 'Formato de imagen inválido.' }, { status: 400 });
      }
      const contentType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      await ensureAvatarBucket(admin);
      const filePath = `${user.id}.jpg`;

      const { error: uploadErr } = await admin.storage
        .from(AVATAR_BUCKET)
        .upload(filePath, buffer, { contentType, upsert: true });

      if (uploadErr) {
        return NextResponse.json({ success: false, error: uploadErr.message }, { status: 500 });
      }

      const { data: pub } = admin.storage.from(AVATAR_BUCKET).getPublicUrl(filePath);
      finalPublicUrl = `${pub.publicUrl}?v=${Date.now()}`;
    }

    // Guardar URL corta HTTPS (~95 bytes) en user_metadata (seguro, cero riesgo 494)
    await admin.auth.admin
      .updateUserById(user.id, {
        user_metadata: {
          ...user.user_metadata,
          avatar_url: finalPublicUrl,
        },
      })
      .catch(() => {});

    // Intentar persistir también en driver_profiles si la tabla existe
    const { data: existing } = await admin
      .from('driver_profiles')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      await admin
        .from('driver_profiles')
        .update({
          avatar_url: finalPublicUrl,
          ...(body?.fullName ? { full_name: body.fullName.trim() } : {}),
          ...(body?.phone ? { phone: body.phone.trim() } : {}),
          ...(body?.plate ? { vehicle_plate: body.plate.trim().toUpperCase() } : {}),
        })
        .eq('user_id', user.id);
    } else {
      const cleanPlate =
        (body?.plate || String(user.user_metadata?.placa || '')).trim().toUpperCase() ||
        `GB-${user.id.slice(0, 6).toUpperCase()}`;
      const cleanName =
        (body?.fullName || String(user.user_metadata?.full_name || '')).trim() ||
        'Conductor GoBee';

      await admin
        .from('driver_profiles')
        .insert({
          user_id: user.id,
          full_name: cleanName,
          avatar_url: finalPublicUrl,
          vehicle_brand: 'Vehículo Verificado',
          vehicle_model: 'GoBee',
          vehicle_color: 'Estándar',
          vehicle_plate: cleanPlate,
          phone: (body?.phone || String(user.user_metadata?.telefono || '')).trim() || null,
        })
        .then(() => {}, () => {});
    }

    return NextResponse.json({ success: true, avatarUrl: finalPublicUrl });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error guardando foto del conductor';
    const status = msg.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
