-- ============================================================================
-- GOBEE CONDUCTORES ("by Grupo Sara") — ONBOARDING ANT, ELIGIBILIDAD Y DESPACHO
-- Archivo: supabase/migrations/20261206_gobee_driver_ecosystem_ant.sql
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

-- 0. Garantizar helper Zero-Trust y tablas base si no se ejecutó la migración previa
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

CREATE TABLE IF NOT EXISTS public.fletes_wallet (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_earned_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total_commission_usd NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.driver_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Conductor GoBee',
  avatar_url TEXT,
  rating NUMERIC(3, 2) NOT NULL DEFAULT 5.00,
  total_trips INTEGER NOT NULL DEFAULT 0,
  vehicle_brand TEXT,
  vehicle_model TEXT,
  vehicle_color TEXT,
  vehicle_plate VARCHAR(20) UNIQUE,
  service_tiers TEXT[] NOT NULL DEFAULT ARRAY['GO']::TEXT[],
  is_online BOOLEAN NOT NULL DEFAULT false,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  current_location GEOGRAPHY(Point, 4326),
  last_ping_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 0.1 Limpiar cualquier avatar_url base64 residual en auth.users para evitar HTTP 494 por JWT gigante
UPDATE auth.users
SET raw_user_meta_data = raw_user_meta_data - 'avatar_url'
WHERE (raw_user_meta_data ->> 'avatar_url') LIKE 'data:%';

-- 1. Ampliar public.driver_profiles con cumplimiento ANT y filtro "Rumbo a Destino"
ALTER TABLE public.driver_profiles
  ADD COLUMN IF NOT EXISTS cedula VARCHAR(10) UNIQUE,
  ADD COLUMN IF NOT EXISTS phone VARCHAR(15),
  ADD COLUMN IF NOT EXISTS onboarding_status VARCHAR(20) NOT NULL DEFAULT 'PENDING_DOCS'
    CHECK (onboarding_status IN ('PENDING_DOCS', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED')),
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_year INTEGER,
  ADD COLUMN IF NOT EXISTS last_selfie_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS destination_filter_point GEOGRAPHY(Point, 4326),
  ADD COLUMN IF NOT EXISTS destination_filter_active BOOLEAN NOT NULL DEFAULT false;

-- 2. Tabla de documentos legales ANT: public.driver_documents
CREATE TABLE IF NOT EXISTS public.driver_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id UUID NOT NULL REFERENCES public.driver_profiles(user_id) ON DELETE CASCADE,
  doc_type VARCHAR(30) NOT NULL
    CHECK (doc_type IN (
      'LICENCIA_ANT',
      'MATRICULA_VEHICULAR',
      'RTV_VIGENTE',
      'ANTECEDENTES_PENALES',
      'FOTO_VEHICULO_EXTERIOR',
      'FOTO_VEHICULO_INTERIOR'
    )),
  license_category VARCHAR(5)
    CHECK (license_category IS NULL OR license_category IN ('C', 'C1', 'D', 'D1', 'E', 'E1', 'G')),
  file_path TEXT NOT NULL,
  expires_at DATE,
  verification_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (driver_id, doc_type)
);

-- 3. Ampliar public.rides con tiempos de espera y desglose de ganancias
ALTER TABLE public.rides
  ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS waiting_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS waiting_surcharge NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS driver_net_earnings NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS platform_fee NUMERIC(10, 2);

-- 4. Índices GIST y operativos
CREATE INDEX IF NOT EXISTS idx_driver_profiles_dest_filter_gist
  ON public.driver_profiles USING GIST (destination_filter_point);
CREATE INDEX IF NOT EXISTS idx_driver_documents_driver_expires
  ON public.driver_documents (driver_id, expires_at);

-- 5. RLS estricto para driver_documents
ALTER TABLE public.driver_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "driver_documents_select_own_or_admin" ON public.driver_documents;
CREATE POLICY "driver_documents_select_own_or_admin" ON public.driver_documents
  FOR SELECT TO authenticated
  USING (driver_id = auth.uid() OR public.fn_is_admin_grupo_sara());

DROP POLICY IF EXISTS "driver_documents_upsert_own_or_admin" ON public.driver_documents;
CREATE POLICY "driver_documents_upsert_own_or_admin" ON public.driver_documents
  FOR ALL TO authenticated
  USING (driver_id = auth.uid() OR public.fn_is_admin_grupo_sara())
  WITH CHECK (driver_id = auth.uid() OR public.fn_is_admin_grupo_sara());

-- 6. Bucket privado driver-docs/[user_id]/*
INSERT INTO storage.buckets (id, name, public)
VALUES ('driver-docs', 'driver-docs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "driver_docs_insert_own_folder" ON storage.objects;
CREATE POLICY "driver_docs_insert_own_folder" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'driver-docs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "driver_docs_select_own_folder_or_admin" ON storage.objects;
CREATE POLICY "driver_docs_select_own_folder_or_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'driver-docs'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.fn_is_admin_grupo_sara()
    )
  );

DROP POLICY IF EXISTS "driver_docs_update_own_folder" ON storage.objects;
CREATE POLICY "driver_docs_update_own_folder" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'driver-docs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 7. Trigger de seguridad y caducidad: enforce_driver_eligibility
CREATE OR REPLACE FUNCTION public.enforce_driver_eligibility()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expired_doc TEXT;
  v_wallet_balance NUMERIC(12, 2);
  v_min_balance CONSTANT NUMERIC(12, 2) := 1.00;
BEGIN
  -- Solo validar cuando el conductor intenta conectarse (is_online = true)
  IF NEW.is_online = true AND COALESCE(OLD.is_online, false) = false THEN
    IF NEW.onboarding_status <> 'APPROVED' THEN
      RAISE EXCEPTION 'ELIGIBILITY_ERROR: Tu perfil ANT aún no está aprobado (estado actual: %).', NEW.onboarding_status;
    END IF;

    SELECT doc_type
    INTO v_expired_doc
    FROM public.driver_documents
    WHERE driver_id = NEW.user_id
      AND expires_at IS NOT NULL
      AND expires_at < CURRENT_DATE
    LIMIT 1;

    IF v_expired_doc IS NOT NULL THEN
      RAISE EXCEPTION 'ELIGIBILITY_ERROR: Tienes un documento caducado (%). Actualízalo para conectarte.', v_expired_doc;
    END IF;

    SELECT COALESCE(balance_usd, 0.00)
    INTO v_wallet_balance
    FROM public.fletes_wallet
    WHERE user_id = NEW.user_id;

    IF COALESCE(v_wallet_balance, 0.00) < v_min_balance THEN
      RAISE EXCEPTION 'ELIGIBILITY_ERROR: Saldo insuficiente en billetera ($%). Recarga al menos $1.00 USD para recibir viajes.', COALESCE(v_wallet_balance, 0.00);
    END IF;

    IF NEW.last_selfie_verified_at IS NULL OR NEW.last_selfie_verified_at < now() - interval '24 hours' THEN
      RAISE EXCEPTION 'ELIGIBILITY_ERROR: Se requiere verificación facial (Selfie Check) de las últimas 24 horas antes de conectarte.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_driver_eligibility ON public.driver_profiles;
CREATE TRIGGER trg_enforce_driver_eligibility
  BEFORE UPDATE OF is_online ON public.driver_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_driver_eligibility();

-- 8. RPC: Viajes encadenados cerca del punto de descenso (<= 800m)
CREATE OR REPLACE FUNCTION public.find_chained_rides_near_dropoff(
  p_dropoff_lat DOUBLE PRECISION,
  p_dropoff_lng DOUBLE PRECISION,
  p_tier VARCHAR DEFAULT NULL,
  p_radius_meters INT DEFAULT 800
)
RETURNS TABLE (
  ride_id UUID,
  service_tier VARCHAR,
  origin_address TEXT,
  destination_address TEXT,
  quoted_fare NUMERIC,
  distance_km NUMERIC,
  duration_min INTEGER,
  route_preference VARCHAR,
  payment_method VARCHAR,
  pickup_distance_m DOUBLE PRECISION,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ref AS (
    SELECT ST_SetSRID(ST_MakePoint(p_dropoff_lng, p_dropoff_lat), 4326)::geography AS pt
  )
  SELECT
    r.id AS ride_id,
    r.service_tier,
    r.origin_address,
    r.destination_address,
    r.quoted_fare,
    r.distance_km,
    r.duration_min,
    r.route_preference,
    r.payment_method,
    ST_Distance(r.origin_point, ref.pt) AS pickup_distance_m,
    r.created_at
  FROM public.rides r, ref
  WHERE r.status = 'SEARCHING'
    AND r.driver_id IS NULL
    AND (p_tier IS NULL OR r.service_tier = p_tier)
    AND ST_DWithin(r.origin_point, ref.pt, p_radius_meters)
  ORDER BY r.origin_point <-> ref.pt, r.created_at ASC
  LIMIT 5;
$$;

-- 9. RPC: Filtro "Rumbo a Mi Destino" mediante ST_Azimuth (alineación <= 45°)
CREATE OR REPLACE FUNCTION public.find_rides_towards_destination(
  p_driver_lat DOUBLE PRECISION,
  p_driver_lng DOUBLE PRECISION,
  p_dest_lat DOUBLE PRECISION,
  p_dest_lng DOUBLE PRECISION,
  p_tier VARCHAR DEFAULT NULL,
  p_radius_meters INT DEFAULT 5000
)
RETURNS TABLE (
  ride_id UUID,
  service_tier VARCHAR,
  origin_address TEXT,
  destination_address TEXT,
  quoted_fare NUMERIC,
  distance_km NUMERIC,
  duration_min INTEGER,
  route_preference VARCHAR,
  payment_method VARCHAR,
  pickup_distance_m DOUBLE PRECISION,
  azimuth_diff_deg DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH params AS (
    SELECT
      ST_SetSRID(ST_MakePoint(p_driver_lng, p_driver_lat), 4326)::geometry AS drv_geom,
      ST_SetSRID(ST_MakePoint(p_driver_lng, p_driver_lat), 4326)::geography AS drv_geog,
      ST_SetSRID(ST_MakePoint(p_dest_lng, p_dest_lat), 4326)::geometry AS filter_geom
  ),
  scored AS (
    SELECT
      r.id AS ride_id,
      r.service_tier,
      r.origin_address,
      r.destination_address,
      r.quoted_fare,
      r.distance_km,
      r.duration_min,
      r.route_preference,
      r.payment_method,
      ST_Distance(r.origin_point, params.drv_geog) AS pickup_distance_m,
      ABS(
        DEGREES(ST_Azimuth(r.origin_point::geometry, r.destination_point::geometry))
        - DEGREES(ST_Azimuth(params.drv_geom, params.filter_geom))
      ) AS raw_diff
    FROM public.rides r, params
    WHERE r.status = 'SEARCHING'
      AND r.driver_id IS NULL
      AND (p_tier IS NULL OR r.service_tier = p_tier)
      AND ST_DWithin(r.origin_point, params.drv_geog, p_radius_meters)
  )
  SELECT
    ride_id,
    service_tier,
    origin_address,
    destination_address,
    quoted_fare,
    distance_km,
    duration_min,
    route_preference,
    payment_method,
    pickup_distance_m,
    LEAST(raw_diff, 360.0 - raw_diff) AS azimuth_diff_deg
  FROM scored
  WHERE LEAST(raw_diff, 360.0 - raw_diff) <= 45.0
  ORDER BY pickup_distance_m ASC
  LIMIT 10;
$$;

COMMIT;
