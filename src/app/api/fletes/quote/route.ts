import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { GOBEE_CATEGORY_MAP, type GobeeCategoryId, type GobeeServerQuote } from '@/lib/gobee/gobeeTypes';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set<GobeeCategoryId>(['gobee_go', 'gobee_xl', 'gobee_express', 'gobee_cargo']);

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Number((2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(3));
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ success: false, error: 'Payload inválido.' }, { status: 400 });
    }

    const category = String(body.category || 'gobee_go') as GobeeCategoryId;
    if (!VALID_CATEGORIES.has(category)) {
      return NextResponse.json({ success: false, error: 'Categoría Gobee inválida.' }, { status: 400 });
    }

    const originLat = Number(body.originLat);
    const originLng = Number(body.originLng);
    const destLat = Number(body.destLat);
    const destLng = Number(body.destLng);

    if (
      !Number.isFinite(originLat) ||
      !Number.isFinite(originLng) ||
      !Number.isFinite(destLat) ||
      !Number.isFinite(destLng)
    ) {
      return NextResponse.json({ success: false, error: 'Coordenadas origen/destino inválidas.' }, { status: 400 });
    }

    const rawDistanceKm = body.distanceKm !== undefined ? Number(body.distanceKm) : null;
    const distanceKm =
      rawDistanceKm !== null && Number.isFinite(rawDistanceKm)
        ? Math.min(2500, Math.max(0.1, rawDistanceKm))
        : null;
    const weightTon = Math.min(60, Math.max(0, Number(body.weightTon) || 0));
    const backhaul = Boolean(body.backhaul);

    // 1. Cálculo atómico en PostgreSQL / PostGIS vía RPC calculate_gobee_fare
    const admin = createAdminClient();

    // Evaluar ratio demanda/oferta en vivo para Surge acotado y bandas P2P adaptativas
    let surgeMultiplier = 1.0;
    try {
      const [{ count: pendingCount }, { count: onlineDrivers }] = await Promise.all([
        admin.from('fletes_solicitudes').select('id', { count: 'exact', head: true }).eq('status', 'pendiente'),
        admin.from('gobee_driver_presence').select('driver_id', { count: 'exact', head: true }).eq('is_online', true),
      ]);
      const demand = pendingCount ?? 0;
      const supply = Math.max(1, onlineDrivers ?? 1);
      if (demand > supply) {
        surgeMultiplier = Number(Math.min(1.45, 1 + (demand - supply) * 0.05).toFixed(2));
      }
    } catch {
      surgeMultiplier = 1.0;
    }

    const { data: rpcData, error: rpcError } = await admin.rpc('calculate_gobee_fare', {
      p_category: category,
      p_origin_lat: originLat,
      p_origin_lng: originLng,
      p_dest_lat: destLat,
      p_dest_lng: destLng,
      p_distance_km: distanceKm,
      p_weight_ton: weightTon,
      p_backhaul: backhaul,
    });

    if (!rpcError && rpcData) {
      const baseFixed = Number(rpcData.fixed_fare_usd);
      const surgedFixed = Number((baseFixed * surgeMultiplier).toFixed(2));
      const quote: GobeeServerQuote = {
        category,
        distanceKm: Number(rpcData.distance_km),
        durationMin: Number(rpcData.duration_min),
        fixedFareUSD: surgedFixed,
        minBidUSD: Number(Math.max(Number(rpcData.min_bid_usd), surgedFixed * 0.85).toFixed(2)),
        maxBidUSD: Number((surgedFixed * (surgeMultiplier > 1.1 ? 1.45 : 1.35)).toFixed(2)),
        commissionRate: Number(rpcData.commission_rate),
        driverNetUSD: Number((surgedFixed * (1 - Number(rpcData.commission_rate))).toFixed(2)),
        source: 'rpc_postgis',
      };
      return NextResponse.json({ success: true, quote, surgeMultiplier });
    }

    // 2. Respaldo determinístico en servidor (misma fórmula exacta que el RPC)
    const geodesicKm = haversineKm(originLat, originLng, destLat, destLng);
    const effectiveKm = Math.max(
      distanceKm !== null ? distanceKm : geodesicKm * 1.25,
      Number((geodesicKm * 1.15).toFixed(2)),
      0.5
    );
    const cfg = GOBEE_CATEGORY_MAP[category];
    const weightSurcharge = category === 'gobee_cargo' ? weightTon * 1.25 : 0;
    let rawFare = (cfg.baseFareUSD + effectiveKm * cfg.perKmUSD + weightSurcharge) * surgeMultiplier;
    if (backhaul) rawFare *= 0.8;

    const fixedFareUSD = Number(Math.max(cfg.minFareUSD, rawFare).toFixed(2));
    const quote: GobeeServerQuote = {
      category,
      distanceKm: Number(effectiveKm.toFixed(2)),
      durationMin: Math.max(4, Math.ceil(effectiveKm * 2.4)),
      fixedFareUSD,
      minBidUSD: Number(Math.max(cfg.minFareUSD, fixedFareUSD * 0.85).toFixed(2)),
      maxBidUSD: Number((fixedFareUSD * (surgeMultiplier > 1.1 ? 1.45 : 1.35)).toFixed(2)),
      commissionRate: cfg.commissionRate,
      driverNetUSD: Number((fixedFareUSD * (1 - cfg.commissionRate)).toFixed(2)),
      source: 'local_estimate',
    };

    return NextResponse.json({ success: true, quote, surgeMultiplier });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error calculando tarifa Gobee';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
