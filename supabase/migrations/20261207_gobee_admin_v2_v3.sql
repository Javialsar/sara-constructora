-- ============================================================================
-- GOBEE ADMIN FASE 2 & 3: MULTI-VERTICAL, RENTA ESCROW, SOS, UAFE, IA & LEDGER
-- ============================================================================

-- 1. Extensión multi-vertical en fletes_solicitudes
ALTER TABLE IF EXISTS public.fletes_solicitudes
  ADD COLUMN IF NOT EXISTS vertical TEXT NOT NULL DEFAULT 'flete',
  ADD COLUMN IF NOT EXISTS marketplace_order_id UUID NULL,
  ADD COLUMN IF NOT EXISTS pod_foto_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS pod_otp_verificado BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS es_backhaul BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS viaje_origen_id UUID NULL,
  ADD COLUMN IF NOT EXISTS tarifa_acordada NUMERIC(12,2) NULL,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_fletes_solicitudes_vertical_status
  ON public.fletes_solicitudes (vertical, status, created_at DESC);

-- 2. Extensión KYC & servicios en fletes_conductores
ALTER TABLE IF EXISTS public.fletes_conductores
  ADD COLUMN IF NOT EXISTS servicios_habilitados TEXT[] DEFAULT ARRAY['viaje','flete'],
  ADD COLUMN IF NOT EXISTS documentos_json JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS kyc_selfie_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS kyc_selfie_verified_at TIMESTAMPTZ NULL;

-- 3. Escrow de garantías de Renta de Vehículos (estilo Turo)
CREATE TABLE IF NOT EXISTS public.fletes_renta_garantias_escrow (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reserva_id UUID NOT NULL,
  cliente_id UUID NULL,
  monto_deposito_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  abono_20_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  saldo_retiro_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'retenido', -- retenido | liberado_cliente | ejecutado_danos | parcial
  evidencia_entrega_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidencia_devolucion_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  notas_resolucion TEXT NULL,
  resuelto_por_admin_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Bitácora inmutable de seguridad y acciones admin
CREATE TABLE IF NOT EXISTS public.gobee_security_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL,
  actor_email TEXT NULL,
  actor_role TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_table TEXT NULL,
  target_id TEXT NULL,
  before_state JSONB NULL,
  after_state JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gobee_audit_created_at
  ON public.gobee_security_audit_log (created_at DESC);

-- 5. Mesa de Soporte y Disputas (Tickets por viaje)
CREATE TABLE IF NOT EXISTS public.gobee_support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NULL,
  user_id UUID NULL,
  user_email TEXT NULL,
  category TEXT NOT NULL DEFAULT 'tarifa', -- tarifa | objeto_perdido | seguridad | reembolso | otro
  subject TEXT NOT NULL,
  description TEXT NULL,
  status TEXT NOT NULL DEFAULT 'abierto', -- abierto | en_revision | resuelto | cerrado
  refund_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  resolved_by_admin_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Feature Flags por ciudad/vertical
CREATE TABLE IF NOT EXISTS public.gobee_feature_flags (
  flag_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NULL,
  scope_city TEXT NOT NULL DEFAULT 'Nacional',
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.gobee_feature_flags (flag_key, label, description, scope_city, enabled)
VALUES
  ('indrive_dynamic_bands', 'Bandas P2P Dinámicas (inDrive)', 'Ajusta bandas mín/máx según déficit oferta-demanda en tiempo real', 'Nacional', true),
  ('backhaul_auto_match', 'Emparejamiento Backhaul MTOP', 'Sugiere cargas de retorno con 20% descuento para eliminar viajes en vacío', 'Nacional', true),
  ('turo_instant_rent', 'Renta Instantánea GoBee', 'Habilita reservas de vehículos con/sin chofer y depósito Escrow', 'Nacional', true),
  ('cash_payments_enabled', 'Pagos en Efectivo', 'Permite a pasajeros pagar en efectivo en categorías Go/XL', 'Nacional', true),
  ('biometric_shift_check', 'Selfie Biométrica de Turno', 'Exige verificación facial al conductor antes de conectarse al radar', 'Nacional', true)
ON CONFLICT (flag_key) DO NOTHING;

-- 7. Celdas predictivas de demanda/escasez (IA / PostGIS)
CREATE TABLE IF NOT EXISTS public.gobee_demand_forecast_cells (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  city TEXT NOT NULL,
  zone_name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  predicted_demand_15m INT NOT NULL DEFAULT 0,
  active_drivers INT NOT NULL DEFAULT 0,
  scarcity_index NUMERIC(6,2) NOT NULL DEFAULT 1.0,
  recommended_surge NUMERIC(4,2) NOT NULL DEFAULT 1.0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Ledger Relacional Atómico (Fase 3)
CREATE TABLE IF NOT EXISTS public.gobee_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL,
  plate TEXT NULL,
  wallet_type TEXT NOT NULL DEFAULT 'client', -- client | driver
  saldo_recargas_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  saldo_bono_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  saldo_retiro_usd NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gobee_wallet_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.gobee_wallets(id) ON DELETE CASCADE,
  idempotency_key TEXT UNIQUE NOT NULL,
  tx_type TEXT NOT NULL,
  pocket TEXT NOT NULL, -- recargas | bono | retiro
  amount_usd NUMERIC(12,2) NOT NULL,
  reference TEXT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.gobee_apply_wallet_tx(
  p_wallet_id UUID,
  p_idempotency_key TEXT,
  p_tx_type TEXT,
  p_pocket TEXT,
  p_amount_usd NUMERIC,
  p_reference TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wallet public.gobee_wallets%ROWTYPE;
BEGIN
  IF EXISTS (SELECT 1 FROM public.gobee_wallet_ledger WHERE idempotency_key = p_idempotency_key) THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true);
  END IF;

  SELECT * INTO v_wallet FROM public.gobee_wallets WHERE id = p_wallet_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet no encontrada');
  END IF;

  IF p_pocket = 'recargas' THEN
    IF v_wallet.saldo_recargas_usd + p_amount_usd < 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Saldo de recargas insuficiente');
    END IF;
    UPDATE public.gobee_wallets SET saldo_recargas_usd = saldo_recargas_usd + p_amount_usd, updated_at = now() WHERE id = p_wallet_id;
  ELSIF p_pocket = 'bono' THEN
    IF v_wallet.saldo_bono_usd + p_amount_usd < 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Saldo de bono insuficiente');
    END IF;
    UPDATE public.gobee_wallets SET saldo_bono_usd = saldo_bono_usd + p_amount_usd, updated_at = now() WHERE id = p_wallet_id;
  ELSIF p_pocket = 'retiro' THEN
    IF v_wallet.saldo_retiro_usd + p_amount_usd < 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Saldo de retiro insuficiente');
    END IF;
    UPDATE public.gobee_wallets SET saldo_retiro_usd = saldo_retiro_usd + p_amount_usd, updated_at = now() WHERE id = p_wallet_id;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'Bolsillo inválido');
  END IF;

  INSERT INTO public.gobee_wallet_ledger (wallet_id, idempotency_key, tx_type, pocket, amount_usd, reference)
  VALUES (p_wallet_id, p_idempotency_key, p_tx_type, p_pocket, p_amount_usd, p_reference);

  RETURN jsonb_build_object('success', true, 'idempotent', false);
END;
$$;
