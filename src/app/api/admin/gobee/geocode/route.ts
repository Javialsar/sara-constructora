import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    if (!q || q.length < 2) {
      return NextResponse.json({ success: false, error: 'Query demasiado corta' }, { status: 400 });
    }

    const mapboxToken =
      process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ||
      process.env.NEXT_PUBLIC_MAPBOX_TOKEN ||
      process.env.MAPBOX_ACCESS_TOKEN ||
      '';

    if (mapboxToken) {
      try {
        const mbRes = await fetch(
          `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
            q
          )}.json?country=EC&limit=1&language=es&access_token=${encodeURIComponent(mapboxToken)}`,
          { cache: 'no-store' }
        );
        if (mbRes.ok) {
          const mbJson = await mbRes.json();
          const feat = mbJson?.features?.[0];
          if (feat && Array.isArray(feat.center) && feat.center.length === 2) {
            return NextResponse.json({
              success: true,
              lat: Number(feat.center[1]),
              lng: Number(feat.center[0]),
              label: String(feat.place_name || q),
              source: 'mapbox',
            });
          }
        }
      } catch {
        // Fallback to Nominatim server-side
      }
    }

    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ec&q=${encodeURIComponent(
        q
      )}`,
      {
        headers: {
          'User-Agent': 'GoBee-CommandCenter/1.0 (https://sara-constructora.vercel.app)',
          'Accept-Language': 'es',
        },
        cache: 'no-store',
      }
    );

    if (nomRes.ok) {
      const nomJson = await nomRes.json();
      if (Array.isArray(nomJson) && nomJson[0]) {
        const lat = Number(nomJson[0].lat);
        const lng = Number(nomJson[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          return NextResponse.json({
            success: true,
            lat,
            lng,
            label: String(nomJson[0].display_name || q),
            source: 'nominatim',
          });
        }
      }
    }

    return NextResponse.json({ success: false, error: 'Ubicación no encontrada' }, { status: 404 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error geocodificando';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
