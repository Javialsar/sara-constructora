import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { assertNoPublicSecretLeaks } from '@/lib/env-check';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function getAuthenticatedUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

export async function GET() {
  try {
    assertNoPublicSecretLeaks();
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Sesión no autenticada.' }, { status: 401 });
    }

    const supabaseAdmin = createAdminClient();
    const { data: trips, error } = await supabaseAdmin
      .from('trips')
      .select(
        'id, vertical, status, origin_address, dest_address, distance_km, duration_min, quoted_fare, final_fare, payment_method, payment_status, sri_status, pin_code, driver_plate, driver_name, epod_url, ride_pdf_url, sri_xml_url, created_at'
      )
      .or(`passenger_id.eq.${user.id},driver_id.eq.${user.id}`)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      timezone: 'America/Guayaquil',
      trips: trips || [],
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error listando viajes.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    assertNoPublicSecretLeaks();
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Sesión no autenticada.' }, { status: 401 });
    }

    const body = await req.json();
    const supabaseAdmin = createAdminClient();

    // Acción 1: Liquidar viaje con Billetera GoBee (Atómico + Cola SRI desacoplada)
    if (body.action === 'settle') {
      const tripId = String(body.trip_id || '').trim();
      const idempotencyKey =
        String(body.idempotency_key || '').trim() || `settle:${tripId}:${user.id}`;

      if (!tripId) {
        return NextResponse.json({ success: false, error: 'trip_id es obligatorio.' }, { status: 400 });
      }

      // Verificar propiedad del viaje (pasajero o conductor)
      const { data: tripRow, error: tripErr } = await supabaseAdmin
        .from('trips')
        .select('id, passenger_id, driver_id, payment_method')
        .eq('id', tripId)
        .single();

      if (tripErr || !tripRow) {
        return NextResponse.json({ success: false, error: 'Viaje no encontrado.' }, { status: 404 });
      }

      if (tripRow.passenger_id !== user.id && tripRow.driver_id !== user.id) {
        return NextResponse.json(
          { success: false, error: 'No autorizado para liquidar este viaje.' },
          { status: 403 }
        );
      }

      const method = String(body.payment_method || tripRow.payment_method || 'WALLET').toUpperCase();
      const isDirectDriverPayment = ['CASH', 'TRANSFER', 'PAYPHONE', 'QR', 'DEUNA'].includes(method);

      // Si pagó con Billetera GoBee: descuenta total al pasajero y acredita neto (viaje - comisión) en Saldo Retirable del conductor.
      // Si pagó directo al conductor (Efectivo, Transferencia, PayPhone o QR): el valor queda en cuenta del conductor y se resta la comisión de su Saldo de Recargas.
      const { data: settlement, error: settleErr } = isDirectDriverPayment
        ? await supabaseAdmin.rpc('rpc_settle_direct_payment_trip', {
            p_trip_id: tripId,
            p_payment_method: method,
            p_idempotency_key: idempotencyKey,
          })
        : await supabaseAdmin.rpc('rpc_settle_wallet_trip', {
            p_trip_id: tripId,
            p_idempotency_key: idempotencyKey,
          });

      if (settleErr) {
        return NextResponse.json(
          { success: false, error: settleErr.message },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        settlement,
      });
    }

    // Acción 2: Crear nuevo viaje con recálculo estricto Server-Side (Zero-Trust)
    const originLat = Number(body.origin_lat);
    const originLng = Number(body.origin_lng);
    const destLat = Number(body.dest_lat);
    const destLng = Number(body.dest_lng);
    const vertical = String(body.vertical || 'GoBee Go Auto').trim();
    const paymentMethod = String(body.payment_method || 'WALLET').toUpperCase();

    if (
      !Number.isFinite(originLat) ||
      !Number.isFinite(originLng) ||
      !Number.isFinite(destLat) ||
      !Number.isFinite(destLng)
    ) {
      return NextResponse.json(
        { success: false, error: 'Coordenadas de origen/destino inválidas.' },
        { status: 400 }
      );
    }

    const { data: quote, error: quoteErr } = await supabaseAdmin.rpc(
      'rpc_calculate_geofenced_quote',
      {
        p_origin_lat: originLat,
        p_origin_lng: originLng,
        p_dest_lat: destLat,
        p_dest_lng: destLng,
        p_vertical: vertical,
      }
    );

    if (quoteErr) {
      return NextResponse.json({ success: false, error: quoteErr.message }, { status: 500 });
    }

    if (!quote || quote.in_coverage === false) {
      return NextResponse.json(
        {
          success: false,
          in_coverage: false,
          error: quote?.message || 'Origen fuera de la geocerca operativa actual.',
        },
        { status: 422 }
      );
    }

    const serverFare = Number(quote.quoted_fare_usd);
    if (
      body.client_fare !== undefined &&
      Math.abs(Number(body.client_fare) - serverFare) > 0.05
    ) {
      return NextResponse.json(
        {
          success: false,
          error: 'Intento de manipulación de tarifa rechazado por el servidor.',
          official_fare_usd: serverFare,
        },
        { status: 400 }
      );
    }

    const pinCode = String(Math.floor(1000 + Math.random() * 9000));
    const trackingToken = crypto.randomBytes(24).toString('hex');

    const { data: createdTrip, error: insertErr } = await supabaseAdmin
      .from('trips')
      .insert({
        passenger_id: user.id,
        vertical: quote.vertical,
        status: 'SEARCHING',
        origin_lat: originLat,
        origin_lng: originLng,
        origin_address: String(body.origin_address || 'Cariamanga, Loja'),
        dest_lat: destLat,
        dest_lng: destLng,
        dest_address: String(body.dest_address || 'Destino confirmado'),
        distance_km: Number(quote.distance_km),
        duration_min: Number(quote.duration_min),
        quoted_fare: serverFare,
        commission_rate: Number(quote.platform_commission_pct || 12) / 100,
        payment_method: ['WALLET', 'CASH', 'CARD', 'DEUNA'].includes(paymentMethod)
          ? paymentMethod
          : 'WALLET',
        pin_code: pinCode,
        tracking_token: trackingToken,
      })
      .select()
      .single();

    if (insertErr) {
      return NextResponse.json({ success: false, error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        success: true,
        trip: createdTrip,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error en /api/gobee/trips.' },
      { status: 500 }
    );
  }
}
