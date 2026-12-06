-- ============================================================================
-- GOBEE ("by Grupo Sara") — MIGRACIÓN INTEGRAL POSTGIS, SOS FORENSE Y RLS
-- Archivo: supabase/migrations/20261206_gobee_complete_postgis_sos_rls.sql
-- ============================================================================

BEGIN;

-- 1. Extensiones requeridas
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

-- 2. Tabla core de viajes: public.rides
CREATE TABLE IF NOT EXISTS public.rides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  service_tier VARCHAR(20) NOT NULL DEFAULT 'GO'
    CHECK (service_tier IN ('GO', 'XL', 'EXPRESS', 'CARGO')),
  status VARCHAR(25) NOT NULL DEFAULT 'SEARCHING'
    CHECK (status IN ('SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'ALERT_ACTIVE')),
  origin_point GEOGRAPHY(Point, 4326) NOT NULL,
  origin_address TEXT NOT NULL,
  destination_point GEOGRAPHY(Point, 4326) NOT NULL,
  destination_address TEXT NOT NULL,
  route_preference VARCHAR(15) NOT NULL DEFAULT 'FASTEST'
    CHECK (route_preference IN ('FASTEST', 'SHORTEST')),
  selected_polyline TEXT NOT NULL,
  alternative_polyline TEXT,
  distance_km NUMERIC(8, 2) NOT NULL CHECK (distance_km >= 0),
  duration_min INTEGER NOT NULL CHECK (duration_min >= 0),
  quoted_fare NUMERIC(10, 2) NOT NULL CHECK (quoted_fare >= 0),
  final_fare NUMERIC(10, 2) CHECK (final_fare IS NULL OR final_fare >= 0),
  payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  security_pin VARCHAR(4) NOT NULL,
  tracking_token VARCHAR(64) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Tabla de perfiles verificados de conductores ANT: public.driver_profiles
CREATE TABLE IF NOT EXISTS public.driver_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  rating NUMERIC(3, 2) NOT NULL DEFAULT 4.90,
  total_trips INTEGER NOT NULL DEFAULT 0,
  vehicle_brand TEXT NOT NULL,
  vehicle_model TEXT NOT NULL,
  vehicle_color TEXT NOT NULL,
  vehicle_plate VARCHAR(20) UNIQUE NOT NULL,
  service_tiers TEXT[] NOT NULL DEFAULT ARRAY['GO']::TEXT[],
  is_online BOOLEAN NOT NULL DEFAULT false,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  current_location GEOGRAPHY(Point, 4326),
  last_ping_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Tabla de alertas SOS bidireccionales: public.sos_alerts
CREATE TABLE IF NOT EXISTS public.sos_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
  triggered_by VARCHAR(15) NOT NULL CHECK (triggered_by IN ('PASSENGER', 'DRIVER')),
  reporter_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  trigger_location GEOGRAPHY(Point, 4326) NOT NULL,
  is_silent BOOLEAN NOT NULL DEFAULT false,
  audio_chunks TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  status VARCHAR(25) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'DISPATCHED_ECU911', 'RESOLVED', 'FALSE_ALARM')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

-- 5. Tabla de telemetría forense cada 3 segundos: public.sos_telemetry_logs
CREATE TABLE IF NOT EXISTS public.sos_telemetry_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sos_alert_id UUID NOT NULL REFERENCES public.sos_alerts(id) ON DELETE CASCADE,
  location GEOGRAPHY(Point, 4326) NOT NULL,
  speed_kmh NUMERIC(5, 1),
  heading NUMERIC(5, 1),
  battery_level INTEGER,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Índices espaciales GIST y operativos
CREATE INDEX IF NOT EXISTS idx_rides_origin_point_gist
  ON public.rides USING GIST (origin_point);
CREATE INDEX IF NOT EXISTS idx_rides_destination_point_gist
  ON public.rides USING GIST (destination_point);
CREATE INDEX IF NOT EXISTS idx_rides_status_created
  ON public.rides (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rides_tracking_token
  ON public.rides (tracking_token);

CREATE INDEX IF NOT EXISTS idx_driver_profiles_current_location_gist
  ON public.driver_profiles USING GIST (current_location);
CREATE INDEX IF NOT EXISTS idx_driver_profiles_online_verified
  ON public.driver_profiles (is_online, is_verified);

CREATE INDEX IF NOT EXISTS idx_sos_alerts_trigger_location_gist
  ON public.sos_alerts USING GIST (trigger_location);
CREATE INDEX IF NOT EXISTS idx_sos_alerts_ride_status
  ON public.sos_alerts (ride_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sos_telemetry_logs_location_gist
  ON public.sos_telemetry_logs USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_sos_telemetry_logs_alert_recorded
  ON public.sos_telemetry_logs (sos_alert_id, recorded_at DESC);

-- 7. Trigger de updated_at automático
CREATE OR REPLACE FUNCTION public.fn_gobee_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rides_updated_at ON public.rides;
CREATE TRIGGER trg_rides_updated_at
  BEFORE UPDATE ON public.rides
  FOR EACH ROW EXECUTE FUNCTION public.fn_gobee_set_updated_at();

DROP TRIGGER IF EXISTS trg_driver_profiles_updated_at ON public.driver_profiles;
CREATE TRIGGER trg_driver_profiles_updated_at
  BEFORE UPDATE ON public.driver_profiles
  FOR EACH ROW EXECUTE FUNCTION public.fn_gobee_set_updated_at();

-- 8. Helper de autorización Zero-Trust (solo app_metadata del JWT)
CREATE OR REPLACE FUNCTION public.fn_is_admin_grupo_sara()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (auth.jwt() -> 'app_metadata' ->> 'role') IN ('ADMIN_GRUPO_SARA', 'admin', 'superadmin')
    OR COALESCE((auth.jwt() -> 'app_metadata' ->> 'es_admin')::boolean, false)
    OR COALESCE((auth.jwt() -> 'app_metadata' ->> 'sara_master')::boolean, false),
    false
  );
$$;

-- 9. Habilitar Row Level Security (RLS)
ALTER TABLE public.rides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sos_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sos_telemetry_logs ENABLE ROW LEVEL SECURITY;

-- Políticas RLS para public.rides
DROP POLICY IF EXISTS "rides_select_participants_or_admin" ON public.rides;
CREATE POLICY "rides_select_participants_or_admin" ON public.rides
  FOR SELECT TO authenticated
  USING (
    passenger_id = auth.uid()
    OR driver_id = auth.uid()
    OR public.fn_is_admin_grupo_sara()
  );

DROP POLICY IF EXISTS "rides_insert_passenger_self" ON public.rides;
CREATE POLICY "rides_insert_passenger_self" ON public.rides
  FOR INSERT TO authenticated
  WITH CHECK (
    passenger_id = auth.uid()
    OR public.fn_is_admin_grupo_sara()
  );

DROP POLICY IF EXISTS "rides_update_participants_or_admin" ON public.rides;
CREATE POLICY "rides_update_participants_or_admin" ON public.rides
  FOR UPDATE TO authenticated
  USING (
    passenger_id = auth.uid()
    OR driver_id = auth.uid()
    OR public.fn_is_admin_grupo_sara()
  )
  WITH CHECK (
    passenger_id = auth.uid()
    OR driver_id = auth.uid()
    OR public.fn_is_admin_grupo_sara()
  );

-- Políticas RLS para public.driver_profiles
DROP POLICY IF EXISTS "driver_profiles_select_authenticated" ON public.driver_profiles;
CREATE POLICY "driver_profiles_select_authenticated" ON public.driver_profiles
  FOR SELECT TO authenticated
  USING (
    (is_online = true AND is_verified = true)
    OR user_id = auth.uid()
    OR public.fn_is_admin_grupo_sara()
  );

DROP POLICY IF EXISTS "driver_profiles_upsert_self" ON public.driver_profiles;
CREATE POLICY "driver_profiles_upsert_self" ON public.driver_profiles
  FOR ALL TO authenticated
  USING (user_id = auth.uid() OR public.fn_is_admin_grupo_sara())
  WITH CHECK (user_id = auth.uid() OR public.fn_is_admin_grupo_sara());

-- Políticas RLS para public.sos_alerts
DROP POLICY IF EXISTS "sos_alerts_select_participants_or_admin" ON public.sos_alerts;
CREATE POLICY "sos_alerts_select_participants_or_admin" ON public.sos_alerts
  FOR SELECT TO authenticated
  USING (
    public.fn_is_admin_grupo_sara()
    OR EXISTS (
      SELECT 1 FROM public.rides r
      WHERE r.id = sos_alerts.ride_id
        AND (r.passenger_id = auth.uid() OR r.driver_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "sos_alerts_insert_participant" ON public.sos_alerts;
CREATE POLICY "sos_alerts_insert_participant" ON public.sos_alerts
  FOR INSERT TO authenticated
  WITH CHECK (
    reporter_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.rides r
      WHERE r.id = sos_alerts.ride_id
        AND (r.passenger_id = auth.uid() OR r.driver_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "sos_alerts_update_admin_or_reporter" ON public.sos_alerts;
CREATE POLICY "sos_alerts_update_admin_or_reporter" ON public.sos_alerts
  FOR UPDATE TO authenticated
  USING (
    reporter_user_id = auth.uid()
    OR public.fn_is_admin_grupo_sara()
  )
  WITH CHECK (
    reporter_user_id = auth.uid()
    OR public.fn_is_admin_grupo_sara()
  );

-- Políticas RLS para public.sos_telemetry_logs
DROP POLICY IF EXISTS "sos_telemetry_select_participants_or_admin" ON public.sos_telemetry_logs;
CREATE POLICY "sos_telemetry_select_participants_or_admin" ON public.sos_telemetry_logs
  FOR SELECT TO authenticated
  USING (
    public.fn_is_admin_grupo_sara()
    OR EXISTS (
      SELECT 1
      FROM public.sos_alerts sa
      JOIN public.rides r ON r.id = sa.ride_id
      WHERE sa.id = sos_telemetry_logs.sos_alert_id
        AND (r.passenger_id = auth.uid() OR r.driver_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "sos_telemetry_insert_reporter" ON public.sos_telemetry_logs;
CREATE POLICY "sos_telemetry_insert_reporter" ON public.sos_telemetry_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.sos_alerts sa
      JOIN public.rides r ON r.id = sa.ride_id
      WHERE sa.id = sos_telemetry_logs.sos_alert_id
        AND (sa.reporter_user_id = auth.uid() OR r.passenger_id = auth.uid() OR r.driver_id = auth.uid())
    )
  );

-- 10. Funciones RPC Espaciales y Transaccionales

-- 10.1 find_nearby_drivers: Conductores verificados y en línea ordenados por distancia PostGIS
CREATE OR REPLACE FUNCTION public.find_nearby_drivers(
  p_origin GEOGRAPHY,
  p_tier VARCHAR,
  p_radius_meters INT DEFAULT 5000
)
RETURNS TABLE (
  user_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  rating NUMERIC,
  total_trips INTEGER,
  vehicle_brand TEXT,
  vehicle_model TEXT,
  vehicle_color TEXT,
  vehicle_plate VARCHAR,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  distance_meters DOUBLE PRECISION,
  last_ping_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    dp.user_id,
    dp.full_name,
    dp.avatar_url,
    dp.rating,
    dp.total_trips,
    dp.vehicle_brand,
    dp.vehicle_model,
    dp.vehicle_color,
    dp.vehicle_plate,
    ST_Y(dp.current_location::geometry) AS lat,
    ST_X(dp.current_location::geometry) AS lng,
    ST_Distance(dp.current_location, p_origin) AS distance_meters,
    dp.last_ping_at
  FROM public.driver_profiles dp
  WHERE dp.is_verified = true
    AND dp.is_online = true
    AND dp.current_location IS NOT NULL
    AND p_tier = ANY(dp.service_tiers)
    AND ST_DWithin(dp.current_location, p_origin, p_radius_meters)
    AND (dp.last_ping_at IS NULL OR dp.last_ping_at >= now() - interval '15 minutes')
  ORDER BY dp.current_location <-> p_origin
  LIMIT 20;
$$;

-- 10.2 find_nearby_drivers_for_sos: 3 conductores activos más cercanos para respaldo comunitario
CREATE OR REPLACE FUNCTION public.find_nearby_drivers_for_sos(
  p_location GEOGRAPHY,
  p_radius_meters INT DEFAULT 2000,
  p_limit INT DEFAULT 3
)
RETURNS TABLE (
  user_id UUID,
  full_name TEXT,
  vehicle_plate VARCHAR,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  distance_meters DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    dp.user_id,
    dp.full_name,
    dp.vehicle_plate,
    ST_Y(dp.current_location::geometry) AS lat,
    ST_X(dp.current_location::geometry) AS lng,
    ST_Distance(dp.current_location, p_location) AS distance_meters
  FROM public.driver_profiles dp
  WHERE dp.is_verified = true
    AND dp.is_online = true
    AND dp.current_location IS NOT NULL
    AND ST_DWithin(dp.current_location, p_location, p_radius_meters)
  ORDER BY dp.current_location <-> p_location
  LIMIT GREATEST(1, LEAST(p_limit, 10));
$$;

-- 10.3 settle_ride_wallet_atomic: Liquidación atómica con SELECT ... FOR UPDATE
CREATE TABLE IF NOT EXISTS public.fletes_wallet (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_earned_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_commission_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.fletes_wallet ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fletes_wallet_select_self_or_admin" ON public.fletes_wallet;
CREATE POLICY "fletes_wallet_select_self_or_admin" ON public.fletes_wallet
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.fn_is_admin_grupo_sara());

CREATE OR REPLACE FUNCTION public.settle_ride_wallet_atomic(p_ride_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ride RECORD;
  v_commission_rate NUMERIC(5, 4);
  v_fare NUMERIC(10, 2);
  v_commission NUMERIC(10, 2);
  v_driver_net NUMERIC(10, 2);
  v_wallet RECORD;
BEGIN
  SELECT *
  INTO v_ride
  FROM public.rides
  WHERE id = p_ride_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RIDE_NOT_FOUND';
  END IF;

  IF v_ride.driver_id IS NULL THEN
    RAISE EXCEPTION 'RIDE_WITHOUT_DRIVER';
  END IF;

  IF v_ride.payment_status = 'SETTLED' THEN
    RETURN jsonb_build_object(
      'success', true,
      'idempotent', true,
      'ride_id', v_ride.id,
      'final_fare', COALESCE(v_ride.final_fare, v_ride.quoted_fare)
    );
  END IF;

  v_fare := ROUND(COALESCE(v_ride.final_fare, v_ride.quoted_fare), 2);

  v_commission_rate := CASE v_ride.service_tier
    WHEN 'GO' THEN 0.1500
    WHEN 'XL' THEN 0.1500
    WHEN 'EXPRESS' THEN 0.1200
    WHEN 'CARGO' THEN 0.1000
    ELSE 0.1500
  END;

  v_commission := ROUND(v_fare * v_commission_rate, 2);
  v_driver_net := ROUND(v_fare - v_commission, 2);

  -- Asegurar fila en fletes_wallet y bloquear con SELECT ... FOR UPDATE
  INSERT INTO public.fletes_wallet (user_id, balance_usd, total_earned_usd, total_commission_usd)
  VALUES (v_ride.driver_id, 0.00, 0.00, 0.00)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT *
  INTO v_wallet
  FROM public.fletes_wallet
  WHERE user_id = v_ride.driver_id
  FOR UPDATE;

  IF UPPER(COALESCE(v_ride.payment_method, 'CASH')) = 'CASH' THEN
    -- En efectivo el conductor cobra el 100% físico y se debita la comisión de su billetera prepaga
    UPDATE public.fletes_wallet
    SET balance_usd = ROUND(balance_usd - v_commission, 2),
        total_earned_usd = ROUND(total_earned_usd + v_driver_net, 2),
        total_commission_usd = ROUND(total_commission_usd + v_commission, 2),
        updated_at = now()
    WHERE user_id = v_ride.driver_id;
  ELSE
    -- En pagos digitales (Kushki, PayPhone, Deuna!), se acredita el neto del conductor
    UPDATE public.fletes_wallet
    SET balance_usd = ROUND(balance_usd + v_driver_net, 2),
        total_earned_usd = ROUND(total_earned_usd + v_driver_net, 2),
        total_commission_usd = ROUND(total_commission_usd + v_commission, 2),
        updated_at = now()
    WHERE user_id = v_ride.driver_id;
  END IF;

  UPDATE public.rides
  SET final_fare = v_fare,
      payment_status = 'SETTLED',
      updated_at = now()
  WHERE id = v_ride.id;

  UPDATE public.driver_profiles
  SET total_trips = total_trips + 1,
      updated_at = now()
  WHERE user_id = v_ride.driver_id;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', false,
    'ride_id', v_ride.id,
    'final_fare', v_fare,
    'commission_rate', v_commission_rate,
    'commission_usd', v_commission,
    'driver_net_usd', v_driver_net
  );
END;
$$;

-- 10.4 get_public_tracking_status: Enlace efímero público que caduca al completar o cancelar
CREATE OR REPLACE FUNCTION public.get_public_tracking_status(p_token VARCHAR)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
BEGIN
  SELECT
    r.id,
    r.status,
    r.service_tier,
    r.origin_address,
    r.destination_address,
    ST_Y(r.origin_point::geometry) AS origin_lat,
    ST_X(r.origin_point::geometry) AS origin_lng,
    ST_Y(r.destination_point::geometry) AS dest_lat,
    ST_X(r.destination_point::geometry) AS dest_lng,
    r.selected_polyline,
    r.distance_km,
    r.duration_min,
    dp.full_name AS driver_name,
    dp.avatar_url AS driver_avatar,
    dp.rating AS driver_rating,
    dp.vehicle_brand,
    dp.vehicle_model,
    dp.vehicle_color,
    dp.vehicle_plate,
    ST_Y(dp.current_location::geometry) AS driver_lat,
    ST_X(dp.current_location::geometry) AS driver_lng,
    dp.last_ping_at
  INTO v_row
  FROM public.rides r
  LEFT JOIN public.driver_profiles dp ON dp.user_id = r.driver_id
  WHERE r.tracking_token = p_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('active', false, 'reason', 'NOT_FOUND');
  END IF;

  IF v_row.status NOT IN ('ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'ALERT_ACTIVE') THEN
    RETURN jsonb_build_object('active', false, 'reason', 'EXPIRED', 'status', v_row.status);
  END IF;

  RETURN jsonb_build_object(
    'active', true,
    'ride_id', v_row.id,
    'status', v_row.status,
    'service_tier', v_row.service_tier,
    'origin_address', v_row.origin_address,
    'destination_address', v_row.destination_address,
    'origin', jsonb_build_object('lat', v_row.origin_lat, 'lng', v_row.origin_lng),
    'destination', jsonb_build_object('lat', v_row.dest_lat, 'lng', v_row.dest_lng),
    'selected_polyline', v_row.selected_polyline,
    'distance_km', v_row.distance_km,
    'duration_min', v_row.duration_min,
    'driver', CASE
      WHEN v_row.driver_name IS NULL THEN NULL
      ELSE jsonb_build_object(
        'name', v_row.driver_name,
        'avatar_url', v_row.driver_avatar,
        'rating', v_row.driver_rating,
        'vehicle_brand', v_row.vehicle_brand,
        'vehicle_model', v_row.vehicle_model,
        'vehicle_color', v_row.vehicle_color,
        'vehicle_plate', v_row.vehicle_plate,
        'lat', v_row.driver_lat,
        'lng', v_row.driver_lng,
        'last_ping_at', v_row.last_ping_at
      )
    END
  );
END;
$$;

-- 11. Bucket privado para evidencia de audio SOS
INSERT INTO storage.buckets (id, name, public)
VALUES ('sos-evidence', 'sos-evidence', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "sos_evidence_upload_authenticated" ON storage.objects;
CREATE POLICY "sos_evidence_upload_authenticated" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'sos-evidence' AND auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "sos_evidence_select_admin_or_owner" ON storage.objects;
CREATE POLICY "sos_evidence_select_admin_or_owner" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'sos-evidence'
    AND (owner = auth.uid() OR public.fn_is_admin_grupo_sara())
  );

COMMIT;
