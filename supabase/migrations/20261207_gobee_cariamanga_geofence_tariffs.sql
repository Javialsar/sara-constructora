-- ============================================================================
-- GOBEE ("by Grupo Sara") — GEOCERCA PILOTO CARIAMANGA (CANTÓN CALVAS, LOJA)
-- Y TARIFARIO OFICIAL POR VERTICAL CON POSTGIS + COTIZADOR FIRMADO SERVER-SIDE
-- Archivo: supabase/migrations/20261207_gobee_cariamanga_geofence_tariffs.sql
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tabla `service_geofences`
CREATE TABLE IF NOT EXISTS public.service_geofences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  city_name TEXT NOT NULL UNIQUE,
  province TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  boundary GEOMETRY(Polygon, 4326) NOT NULL,
  center_lat NUMERIC(10, 6) NOT NULL,
  center_lng NUMERIC(10, 6) NOT NULL,
  max_urban_radius_km NUMERIC(6, 2) NOT NULL DEFAULT 6.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_geofences_boundary_gist
  ON public.service_geofences USING GIST (boundary);

-- Polígono urbano y periurbano de Cariamanga (Cantón Calvas, Loja)
-- Cubre: Barrio Chile, Sector La Nube, Centro, El Dorado, Chile Nuevo, Las Cochas
-- y corredores hacia Gonzanamá (Norte/NE), Quilanga (Este) y Macará (Oeste/SO).
INSERT INTO public.service_geofences (
  city_name,
  province,
  is_active,
  boundary,
  center_lat,
  center_lng,
  max_urban_radius_km
)
VALUES (
  'Cariamanga - Cantón Calvas',
  'Loja',
  true,
  ST_GeomFromText(
    'POLYGON((
      -79.6250 -4.2750,
      -79.5600 -4.2650,
      -79.4950 -4.2800,
      -79.4800 -4.3300,
      -79.4950 -4.3850,
      -79.5550 -4.3950,
      -79.6200 -4.3800,
      -79.6350 -4.3300,
      -79.6250 -4.2750
    ))',
    4326
  ),
  -4.327500,
  -79.555800,
  6.00
)
ON CONFLICT (city_name) DO UPDATE SET
  province = EXCLUDED.province,
  is_active = EXCLUDED.is_active,
  boundary = EXCLUDED.boundary,
  center_lat = EXCLUDED.center_lat,
  center_lng = EXCLUDED.center_lng,
  max_urban_radius_km = EXCLUDED.max_urban_radius_km,
  updated_at = now();

-- 2. Tabla `vertical_tariffs`
CREATE TABLE IF NOT EXISTS public.vertical_tariffs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  geofence_id UUID NOT NULL REFERENCES public.service_geofences(id) ON DELETE CASCADE,
  vertical TEXT NOT NULL,
  base_fare_usd NUMERIC(10, 2) NOT NULL CHECK (base_fare_usd >= 0),
  per_km_usd NUMERIC(10, 2) NOT NULL CHECK (per_km_usd >= 0),
  per_min_usd NUMERIC(10, 2) NOT NULL CHECK (per_min_usd >= 0),
  minimum_fare_usd NUMERIC(10, 2) NOT NULL CHECK (minimum_fare_usd >= 0),
  platform_commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 12.00 CHECK (platform_commission_pct >= 0 AND platform_commission_pct <= 40),
  intercantonal_surcharge_pct NUMERIC(5, 2) NOT NULL DEFAULT 15.00 CHECK (intercantonal_surcharge_pct >= 0 AND intercantonal_surcharge_pct <= 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (geofence_id, vertical)
);

-- Insertar tarifas piloto iniciales para Cariamanga (Comisión fundadores 12.00%)
WITH gf AS (
  SELECT id FROM public.service_geofences WHERE city_name = 'Cariamanga - Cantón Calvas' LIMIT 1
)
INSERT INTO public.vertical_tariffs (
  geofence_id,
  vertical,
  base_fare_usd,
  per_km_usd,
  per_min_usd,
  minimum_fare_usd,
  platform_commission_pct,
  intercantonal_surcharge_pct
)
SELECT
  gf.id,
  t.vertical,
  t.base_fare_usd,
  t.per_km_usd,
  t.per_min_usd,
  t.minimum_fare_usd,
  t.platform_commission_pct,
  t.intercantonal_surcharge_pct
FROM gf
CROSS JOIN (
  VALUES
    ('GoBee Go Moto',  0.75, 0.35, 0.05, 1.25, 12.00, 12.00),
    ('GoBee Go Auto',  1.00, 0.48, 0.08, 1.50, 12.00, 15.00),
    ('GoBee XL',       1.50, 0.65, 0.10, 2.50, 12.00, 18.00),
    ('GoBee Express',  0.85, 0.40, 0.05, 1.35, 12.00, 15.00),
    ('GoBee Cargo',    4.50, 1.10, 0.12, 6.00, 12.00, 20.00),
    ('GoBee Renta',   18.00, 0.45, 0.00, 25.00, 12.00, 15.00),
    ('Carga de Obra', 15.00, 2.35, 0.25, 25.00, 10.00, 22.00)
) AS t(vertical, base_fare_usd, per_km_usd, per_min_usd, minimum_fare_usd, platform_commission_pct, intercantonal_surcharge_pct)
ON CONFLICT (geofence_id, vertical) DO UPDATE SET
  base_fare_usd = EXCLUDED.base_fare_usd,
  per_km_usd = EXCLUDED.per_km_usd,
  per_min_usd = EXCLUDED.per_min_usd,
  minimum_fare_usd = EXCLUDED.minimum_fare_usd,
  platform_commission_pct = EXCLUDED.platform_commission_pct,
  intercantonal_surcharge_pct = EXCLUDED.intercantonal_surcharge_pct,
  updated_at = now();

-- 3. Función RPC `rpc_calculate_geofenced_quote`
CREATE OR REPLACE FUNCTION public.rpc_calculate_geofenced_quote(
  p_origin_lat DOUBLE PRECISION,
  p_origin_lng DOUBLE PRECISION,
  p_dest_lat DOUBLE PRECISION,
  p_dest_lng DOUBLE PRECISION,
  p_vertical TEXT DEFAULT 'GoBee Go Auto'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_origin_geom GEOMETRY(Point, 4326);
  v_dest_geom GEOMETRY(Point, 4326);
  v_geofence public.service_geofences;
  v_tariff public.vertical_tariffs;
  v_active_cities TEXT;
  v_haversine_km DOUBLE PRECISION;
  v_road_distance_km NUMERIC(10, 2);
  v_duration_min INTEGER;
  v_dist_from_center_km DOUBLE PRECISION;
  v_is_intercantonal BOOLEAN := false;
  v_raw_fare NUMERIC(12, 2);
  v_surcharge_usd NUMERIC(12, 2) := 0.00;
  v_final_fare NUMERIC(12, 2);
  v_quote_signature TEXT;
BEGIN
  v_origin_geom := ST_SetSRID(ST_MakePoint(p_origin_lng, p_origin_lat), 4326);
  v_dest_geom := ST_SetSRID(ST_MakePoint(p_dest_lng, p_dest_lat), 4326);

  -- Verificar cobertura con ST_Contains
  SELECT * INTO v_geofence
  FROM public.service_geofences
  WHERE is_active = true
    AND ST_Contains(boundary, v_origin_geom)
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT string_agg(city_name || ' (' || province || ')', ', ')
    INTO v_active_cities
    FROM public.service_geofences
    WHERE is_active = true;

    RETURN jsonb_build_object(
      'in_coverage', false,
      'message', 'Por ahora GoBee opera en piloto activo en: ' || COALESCE(v_active_cities, 'Cariamanga - Cantón Calvas (Loja)') || '. ¡Pronto llegaremos a tu ubicación!',
      'active_zones', COALESCE(v_active_cities, 'Cariamanga - Cantón Calvas (Loja)')
    );
  END IF;

  -- Obtener tarifa de la vertical
  SELECT * INTO v_tariff
  FROM public.vertical_tariffs
  WHERE geofence_id = v_geofence.id
    AND lower(vertical) = lower(trim(COALESCE(p_vertical, 'GoBee Go Auto')))
    AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT * INTO v_tariff
    FROM public.vertical_tariffs
    WHERE geofence_id = v_geofence.id AND is_active = true
    ORDER BY minimum_fare_usd ASC
    LIMIT 1;
  END IF;

  -- Distancia geodésica Haversine (metros -> km) con factor de curvatura andina 1.28
  v_haversine_km := ST_Distance(v_origin_geom::geography, v_dest_geom::geography) / 1000.0;
  v_road_distance_km := round(GREATEST(0.50, v_haversine_km * 1.28)::numeric, 2);
  v_duration_min := GREATEST(3, ceil((v_road_distance_km / 28.0) * 60.0)::integer);

  -- Detectar trayecto intercantonal (destino fuera del radio urbano o fuera del polígono)
  v_dist_from_center_km := ST_Distance(
    ST_SetSRID(ST_MakePoint(v_geofence.center_lng::double precision, v_geofence.center_lat::double precision), 4326)::geography,
    v_dest_geom::geography
  ) / 1000.0;

  IF (NOT ST_Contains(v_geofence.boundary, v_dest_geom)) OR (v_dist_from_center_km > v_geofence.max_urban_radius_km) THEN
    v_is_intercantonal := true;
  END IF;

  v_raw_fare := round(
    v_tariff.base_fare_usd
    + (v_road_distance_km * v_tariff.per_km_usd)
    + (v_duration_min * v_tariff.per_min_usd),
    2
  );

  v_raw_fare := GREATEST(v_tariff.minimum_fare_usd, v_raw_fare);

  IF v_is_intercantonal THEN
    v_surcharge_usd := round(v_raw_fare * (v_tariff.intercantonal_surcharge_pct / 100.0), 2);
  END IF;

  v_final_fare := round(v_raw_fare + v_surcharge_usd, 2);

  -- Firma server-side determinística para detectar manipulación en frontend
  v_quote_signature := encode(
    digest(
      v_geofence.id::text || '|' || v_tariff.vertical || '|' ||
      round(p_origin_lat::numeric, 4)::text || ',' || round(p_origin_lng::numeric, 4)::text || '|' ||
      round(p_dest_lat::numeric, 4)::text || ',' || round(p_dest_lng::numeric, 4)::text || '|' ||
      v_final_fare::text,
      'sha256'
    ),
    'hex'
  );

  RETURN jsonb_build_object(
    'in_coverage', true,
    'geofence_id', v_geofence.id,
    'city_name', v_geofence.city_name,
    'province', v_geofence.province,
    'vertical', v_tariff.vertical,
    'distance_km', v_road_distance_km,
    'duration_min', v_duration_min,
    'is_intercantonal', v_is_intercantonal,
    'base_fare_usd', v_tariff.base_fare_usd,
    'minimum_fare_usd', v_tariff.minimum_fare_usd,
    'intercantonal_surcharge_usd', v_surcharge_usd,
    'quoted_fare_usd', v_final_fare,
    'platform_commission_pct', v_tariff.platform_commission_pct,
    'quote_signature', v_quote_signature,
    'currency', 'USD',
    'timezone', 'America/Guayaquil'
  );
END;
$$;

-- RLS en tablas de geocercas y tarifas (lectura pública, edición solo admin)
ALTER TABLE public.service_geofences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vertical_tariffs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_geofences_public_read" ON public.service_geofences;
CREATE POLICY "service_geofences_public_read"
  ON public.service_geofences FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "service_geofences_admin_write" ON public.service_geofences;
CREATE POLICY "service_geofences_admin_write"
  ON public.service_geofences FOR ALL
  USING (public.fn_is_admin_grupo_sara())
  WITH CHECK (public.fn_is_admin_grupo_sara());

DROP POLICY IF EXISTS "vertical_tariffs_public_read" ON public.vertical_tariffs;
CREATE POLICY "vertical_tariffs_public_read"
  ON public.vertical_tariffs FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "vertical_tariffs_admin_write" ON public.vertical_tariffs;
CREATE POLICY "vertical_tariffs_admin_write"
  ON public.vertical_tariffs FOR ALL
  USING (public.fn_is_admin_grupo_sara())
  WITH CHECK (public.fn_is_admin_grupo_sara());

GRANT EXECUTE ON FUNCTION public.rpc_calculate_geofenced_quote(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO anon, authenticated, service_role;

COMMIT;
