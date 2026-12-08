import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface QuoteRequestBody {
  origin_lat: number;
  origin_lng: number;
  dest_lat: number;
  dest_lng: number;
  vertical?: string;
  client_quoted_fare?: number;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchOsrmDistance(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number
): Promise<{ distanceKm: number; durationMin: number; source: 'osrm' | 'haversine_andean' }> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=false`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const route = json?.routes?.[0];
      if (route && Number(route.distance) > 0) {
        return {
          distanceKm: Number((route.distance / 1000).toFixed(2)),
          durationMin: Math.max(3, Math.ceil(route.duration / 60)),
          source: 'osrm',
        };
      }
    }
  } catch {
    // Fallback a Haversine con factor de curvatura andina 1.28
  }

  const straightKm = haversineKm(originLat, originLng, destLat, destLng);
  const roadKm = Number(Math.max(0.5, straightKm * 1.28).toFixed(2));
  const durationMin = Math.max(3, Math.ceil((roadKm / 28) * 60));
  return { distanceKm: roadKm, durationMin, source: 'haversine_andean' };
}

function signServerQuote(payload: Record<string, unknown>): string {
  const secret = process.env.GOBEE_QUOTE_SIGNING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'gobee-fallback-quote-secret';
  return crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(payload))
    .digest('hex');
}

export async function POST(req: NextRequest) {
  try {
    assertNoPublicSecretLeaks();

    const body = (await req.json()) as QuoteRequestBody;
    const originLat = Number(body.origin_lat);
    const originLng = Number(body.origin_lng);
    const destLat = Number(body.dest_lat);
    const destLng = Number(body.dest_lng);
    const vertical = String(body.vertical || 'GoBee Go Auto').trim();

    if (
      !Number.isFinite(originLat) ||
      !Number.isFinite(originLng) ||
      !Number.isFinite(destLat) ||
      !Number.isFinite(destLng)
    ) {
      return NextResponse.json(
        { success: false, error: 'Coordenadas de origen y destino inválidas.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const { data: rpcQuote, error: rpcError } = await supabaseAdmin.rpc(
      'rpc_calculate_geofenced_quote',
      {
        p_origin_lat: originLat,
        p_origin_lng: originLng,
        p_dest_lat: destLat,
        p_dest_lng: destLng,
        p_vertical: vertical,
      }
    );

    if (rpcError) {
      return NextResponse.json(
        { success: false, error: `Error calculando tarifa en geocerca: ${rpcError.message}` },
        { status: 500 }
      );
    }

    if (!rpcQuote || rpcQuote.in_coverage === false) {
      return NextResponse.json(
        {
          success: false,
          in_coverage: false,
          message:
            rpcQuote?.message ||
            'Por ahora GoBee opera en piloto activo en Cariamanga - Cantón Calvas (Loja). ¡Pronto llegaremos a tu zona!',
          active_zones: rpcQuote?.active_zones || 'Cariamanga - Cantón Calvas (Loja)',
        },
        { status: 422 }
      );
    }

    // Refinar distancia real con OSRM si responde; mantener tarifa mínima y recargo intercantonal desde servidor
    const osrm = await fetchOsrmDistance(originLat, originLng, destLat, destLng);
    const serverFare = Number(rpcQuote.quoted_fare_usd);

    // Zero-Trust: rechazar manipulación de monto si el cliente envía un monto distinto al oficial
    if (
      body.client_quoted_fare !== undefined &&
      Math.abs(Number(body.client_quoted_fare) - serverFare) > 0.05
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Tarifa manipulada rechazada por validación server-side Zero-Trust.',
          official_fare_usd: serverFare,
        },
        { status: 400 }
      );
    }

    const quotePayload = {
      geofence_id: rpcQuote.geofence_id,
      city_name: rpcQuote.city_name,
      province: rpcQuote.province,
      vertical: rpcQuote.vertical,
      distance_km: osrm.source === 'osrm' ? osrm.distanceKm : Number(rpcQuote.distance_km),
      duration_min: osrm.source === 'osrm' ? osrm.durationMin : Number(rpcQuote.duration_min),
      distance_source: osrm.source,
      is_intercantonal: Boolean(rpcQuote.is_intercantonal),
      quoted_fare_usd: serverFare,
      minimum_fare_usd: Number(rpcQuote.minimum_fare_usd),
      intercantonal_surcharge_usd: Number(rpcQuote.intercantonal_surcharge_usd || 0),
      platform_commission_pct: Number(rpcQuote.platform_commission_pct || 12),
      currency: 'USD',
      timezone: 'America/Guayaquil',
    };

    const server_hmac_signature = signServerQuote(quotePayload);

    return NextResponse.json({
      success: true,
      in_coverage: true,
      quote: {
        ...quotePayload,
        db_quote_signature: rpcQuote.quote_signature,
        server_hmac_signature,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Error interno en cotizador GoBee.',
      },
      { status: 500 }
    );
  }
}
