import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import {
  DRIVER_VEHICLE_CATALOG,
  type GobeeModalidadKey,
} from '@/lib/fletes/vehicleTaxonomy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export interface GobeeConfiguredVehicleType {
  id: string;
  label: string;
  subtitulo: string;
  icono: string;
  capacidadTexto: string;
  licenciaAnt: string;
  tarifaBaseMinUSD: number;
  costoKmUSD: number;
  costoMinUSD: number;
  tiempoLlegadaMinutos: number;
  allowedModalidades: GobeeModalidadKey[];
  popular?: boolean;
  active: boolean;
}

export const DEFAULT_GOBEE_VEHICLE_TYPES: GobeeConfiguredVehicleType[] = DRIVER_VEHICLE_CATALOG.map(
  (spec, idx) => {
    const defaultsById: Record<
      string,
      {
        icono: string;
        subtitulo: string;
        capacidadTexto: string;
        tarifaBaseMinUSD: number;
        costoKmUSD: number;
        costoMinUSD: number;
        tiempoLlegadaMinutos: number;
        popular?: boolean;
      }
    > = {
      AUTO_SEDAN: {
        icono: '🚗',
        subtitulo: 'Cómodo, con A/C y maletero',
        capacidadTexto: 'Hasta 4 pasajeros',
        tarifaBaseMinUSD: 1.5,
        costoKmUSD: 0.48,
        costoMinUSD: 0.08,
        tiempoLlegadaMinutos: 4,
        popular: true,
      },
      AUTO_PREMIUM: {
        icono: '✨',
        subtitulo: 'SUV espaciosa y conductores VIP',
        capacidadTexto: 'Hasta 4 pasajeros · Alta gama',
        tarifaBaseMinUSD: 2.5,
        costoKmUSD: 0.65,
        costoMinUSD: 0.1,
        tiempoLlegadaMinutos: 6,
      },
      MINIVAN_PASS: {
        icono: '🚐',
        subtitulo: 'Ideal familias o cuadrillas',
        capacidadTexto: '6 a 8 pasajeros',
        tarifaBaseMinUSD: 3.25,
        costoKmUSD: 0.85,
        costoMinUSD: 0.1,
        tiempoLlegadaMinutos: 8,
      },
      MOTO: {
        icono: '🏍️',
        subtitulo: 'Rápida para documentos y paquetes',
        capacidadTexto: 'Hasta 15 kg',
        tarifaBaseMinUSD: 1.25,
        costoKmUSD: 0.4,
        costoMinUSD: 0.05,
        tiempoLlegadaMinutos: 3,
        popular: true,
      },
      MOTO_TERMICA: {
        icono: '🎒',
        subtitulo: 'Cajón térmico comida y farmacia',
        capacidadTexto: 'Hasta 15 kg · Térmico',
        tarifaBaseMinUSD: 1.5,
        costoKmUSD: 0.45,
        costoMinUSD: 0.05,
        tiempoLlegadaMinutos: 4,
      },
      PICKUP_1T: {
        icono: '🛻',
        subtitulo: 'Hasta 1.2 Ton · Balde abierto',
        capacidadTexto: 'Hasta 1.2 Ton',
        tarifaBaseMinUSD: 5.0,
        costoKmUSD: 0.9,
        costoMinUSD: 0.12,
        tiempoLlegadaMinutos: 7,
      },
      FURGON_3T: {
        icono: '🚚',
        subtitulo: 'Mudanzas y carga cerrada 3.5T',
        capacidadTexto: 'Hasta 3.5 Ton',
        tarifaBaseMinUSD: 12.0,
        costoKmUSD: 1.25,
        costoMinUSD: 0.15,
        tiempoLlegadaMinutos: 12,
      },
      CAMION_5T: {
        icono: '🚛',
        subtitulo: 'Carga pesada 5 a 8 Ton',
        capacidadTexto: 'Hasta 8 Ton',
        tarifaBaseMinUSD: 20.0,
        costoKmUSD: 1.8,
        costoMinUSD: 0.2,
        tiempoLlegadaMinutos: 15,
      },
      CAMION_10T: {
        icono: '🚛',
        subtitulo: 'Transporte interprovincial 10-15T',
        capacidadTexto: 'Hasta 15 Ton',
        tarifaBaseMinUSD: 35.0,
        costoKmUSD: 2.2,
        costoMinUSD: 0.25,
        tiempoLlegadaMinutos: 20,
      },
      VOLQUETA_V3A: {
        icono: '🏗️',
        subtitulo: 'Volqueta 14m³ áridos y obra civil',
        capacidadTexto: '14 m³ · Obra Civil',
        tarifaBaseMinUSD: 25.0,
        costoKmUSD: 2.35,
        costoMinUSD: 0.25,
        tiempoLlegadaMinutos: 18,
      },
      TRACTO_3S3: {
        icono: '🚜',
        subtitulo: 'Plataforma / Cama baja MTOP',
        capacidadTexto: 'Hasta 30 Ton',
        tarifaBaseMinUSD: 60.0,
        costoKmUSD: 3.2,
        costoMinUSD: 0.35,
        tiempoLlegadaMinutos: 25,
      },
    };

    const meta = defaultsById[spec.id] || {
      icono: '🚗',
      subtitulo: spec.label,
      capacidadTexto: spec.licenciaAnt,
      tarifaBaseMinUSD: 2.0,
      costoKmUSD: 0.5,
      costoMinUSD: 0.1,
      tiempoLlegadaMinutos: 5 + idx,
    };

    return {
      id: spec.id,
      label: spec.label,
      subtitulo: meta.subtitulo,
      icono: meta.icono,
      capacidadTexto: meta.capacidadTexto,
      licenciaAnt: spec.licenciaAnt,
      tarifaBaseMinUSD: meta.tarifaBaseMinUSD,
      costoKmUSD: meta.costoKmUSD,
      costoMinUSD: meta.costoMinUSD,
      tiempoLlegadaMinutos: meta.tiempoLlegadaMinutos,
      allowedModalidades: spec.allowedModalidades,
      popular: meta.popular,
      active: true,
    };
  }
);

export async function GET(req: NextRequest) {
  try {
    const includeInactive = req.nextUrl.searchParams.get('all') === '1';
    const admin = createAdminClient();
    const { data } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const raw = (data?.indirectos_default as Record<string, unknown>) || {};
    const stored = Array.isArray(raw.gobee_vehicle_types) && raw.gobee_vehicle_types.length > 0
      ? (raw.gobee_vehicle_types as GobeeConfiguredVehicleType[])
      : DEFAULT_GOBEE_VEHICLE_TYPES;

    const vehicles = includeInactive ? stored : stored.filter((v) => v.active !== false);
    return NextResponse.json({ success: true, vehicles });
  } catch (err) {
    return NextResponse.json(
      {
        success: true,
        vehicles: DEFAULT_GOBEE_VEHICLE_TYPES,
        fallback: true,
        error: err instanceof Error ? err.message : undefined,
      },
      { status: 200 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireMasterAdmin(req);
    const body = await req.json().catch(() => null);
    if (!body || !Array.isArray(body.vehicles) || body.vehicles.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Se requiere una lista válida de tipos de vehículos.' },
        { status: 400 }
      );
    }

    const sanitized: GobeeConfiguredVehicleType[] = (body.vehicles as GobeeConfiguredVehicleType[]).map((v) => ({
      id: String(v.id || `VEH_${Date.now()}`)
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, '_'),
      label: String(v.label || 'Vehículo GoBee').trim(),
      subtitulo: String(v.subtitulo || '').trim(),
      icono: String(v.icono || '🚗').trim() || '🚗',
      capacidadTexto: String(v.capacidadTexto || 'Estándar').trim(),
      licenciaAnt: String(v.licenciaAnt || 'Tipo B').trim(),
      tarifaBaseMinUSD: Math.max(0.5, Number(v.tarifaBaseMinUSD || 1.5)),
      costoKmUSD: Math.max(0.1, Number(v.costoKmUSD || 0.45)),
      costoMinUSD: Math.max(0, Number(v.costoMinUSD || 0.08)),
      tiempoLlegadaMinutos: Math.max(1, Math.round(Number(v.tiempoLlegadaMinutos || 5))),
      allowedModalidades: Array.isArray(v.allowedModalidades)
        ? (v.allowedModalidades.filter((m) =>
            ['viajes', 'mandaditos', 'fletes', 'renta'].includes(String(m))
          ) as GobeeModalidadKey[])
        : ['viajes'],
      popular: Boolean(v.popular),
      active: v.active !== false,
    }));

    const admin = createAdminClient();
    const { data: current } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const raw = (current?.indirectos_default as Record<string, unknown>) || {};
    const { error: updateErr } = await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...raw,
          gobee_vehicle_types: sanitized,
        },
      })
      .eq('id', 1);

    if (updateErr) {
      return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
    }

    await admin
      .from('admin_audit_logs')
      .insert({
        admin_id: auth.user.id,
        action: 'UPDATE_GOBEE_VEHICLE_TYPES',
        target_id: 'parametros_globales:1',
        payload: { count: sanitized.length },
      })
      .then(() => {}, () => {});

    return NextResponse.json({ success: true, vehicles: sanitized });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'No autorizado.';
    const status = msg.toLowerCase().includes('no autenticado') ? 401 : 403;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
