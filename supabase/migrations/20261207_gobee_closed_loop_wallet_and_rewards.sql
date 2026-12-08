-- ============================================================================
-- GOBEE ("by Grupo Sara") — FASE 1: BILLETERA DOBLE BOLSILLO (CLOSED-LOOP),
-- LIBRO MAYOR INMUTABLE, MOTOR DE RECOMPENSAS, REFERIDOS, LOPDP Y COLA SRI
-- Archivo: supabase/migrations/20261207_gobee_closed_loop_wallet_and_rewards.sql
-- ============================================================================

BEGIN;

-- Extensiones requeridas
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helper de autorización Zero-Trust (solo app_metadata del JWT)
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

-- ============================================================================
-- 1.1 TABLAS PRINCIPALES
-- ============================================================================

-- A) Tabla de viajes unificada `trips` (asegura compatibilidad con RLS y liquidación)
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  vertical TEXT NOT NULL DEFAULT 'GoBee Go Auto',
  status TEXT NOT NULL DEFAULT 'SEARCHING'
    CHECK (status IN ('SEARCHING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'ALERT_ACTIVE')),
  origin_lat DOUBLE PRECISION NOT NULL,
  origin_lng DOUBLE PRECISION NOT NULL,
  origin_address TEXT NOT NULL DEFAULT '',
  dest_lat DOUBLE PRECISION NOT NULL,
  dest_lng DOUBLE PRECISION NOT NULL,
  dest_address TEXT NOT NULL DEFAULT '',
  distance_km NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (distance_km >= 0),
  duration_min INTEGER NOT NULL DEFAULT 0 CHECK (duration_min >= 0),
  quoted_fare NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (quoted_fare >= 0),
  final_fare NUMERIC(12, 2) CHECK (final_fare IS NULL OR final_fare >= 0),
  commission_rate NUMERIC(5, 4) NOT NULL DEFAULT 0.1200 CHECK (commission_rate >= 0 AND commission_rate <= 0.5000),
  payment_method TEXT NOT NULL DEFAULT 'WALLET' CHECK (payment_method IN ('WALLET', 'CASH', 'CARD', 'DEUNA')),
  payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'SETTLED', 'FAILED', 'REFUNDED')),
  sri_status TEXT NOT NULL DEFAULT 'not_requested' CHECK (sri_status IN ('not_requested', 'pending_sri', 'authorized', 'failed')),
  pin_code VARCHAR(4) NOT NULL DEFAULT lpad((floor(random() * 10000))::int::text, 4, '0'),
  tracking_token VARCHAR(64) UNIQUE DEFAULT encode(gen_random_bytes(24), 'hex'),
  driver_plate TEXT,
  driver_name TEXT,
  epod_url TEXT,
  ride_pdf_url TEXT,
  sri_xml_url TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trips_passenger_created ON public.trips (passenger_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trips_driver_status ON public.trips (driver_id, status);
CREATE INDEX IF NOT EXISTS idx_trips_tracking_token ON public.trips (tracking_token);

-- B) Tabla `wallets` (Circuito Cerrado Doble Bolsillo Pasajero + Doble Saldo Conductor)
CREATE TABLE IF NOT EXISTS public.wallets (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  passenger_recharge_balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (passenger_recharge_balance >= 0),
  passenger_promo_balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (passenger_promo_balance >= 0),
  passenger_total_spent_trips NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (passenger_total_spent_trips >= 0),
  cashback_milestones_awarded INTEGER NOT NULL DEFAULT 0 CHECK (cashback_milestones_awarded >= 0),
  driver_recharge_balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (driver_recharge_balance >= 0),
  driver_withdrawable_balance NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (driver_withdrawable_balance >= 0),
  transfer_pin_hash TEXT,
  referral_code TEXT UNIQUE,
  phone_e164 TEXT,
  full_name TEXT,
  welcome_bonus_claimed BOOLEAN NOT NULL DEFAULT false,
  welcome_device_fingerprint TEXT,
  first_recharge_completed BOOLEAN NOT NULL DEFAULT false,
  is_anonymized BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallets_phone_e164 ON public.wallets (phone_e164);
CREATE INDEX IF NOT EXISTS idx_wallets_referral_code ON public.wallets (referral_code);

-- Registro antifraude de bonos de bienvenida (impide granjas de cuentas por teléfono o dispositivo)
CREATE TABLE IF NOT EXISTS public.welcome_bonus_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  phone_hash TEXT NOT NULL UNIQUE,
  device_fingerprint_hash TEXT NOT NULL UNIQUE,
  amount_usd NUMERIC(12, 2) NOT NULL DEFAULT 2.50,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- C) Tabla `wallet_ledger` (Libro Mayor Inmutable)
CREATE TABLE IF NOT EXISTS public.wallet_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  related_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL CHECK (
    tx_type IN (
      'RECHARGE',
      'TRIP_PAYMENT',
      'P2P_OUT',
      'P2P_IN',
      'PROMO_WELCOME',
      'PROMO_FIRST_RECHARGE',
      'PROMO_CASHBACK_MILESTONE',
      'PROMO_REFERRAL_REWARD',
      'DRIVER_NET_EARNING',
      'DRIVER_COMMISSION_FEE',
      'DRIVER_WITHDRAWAL'
    )
  ),
  pocket TEXT NOT NULL CHECK (
    pocket IN (
      'PASSENGER_RECHARGE',
      'PASSENGER_PROMO',
      'DRIVER_OPERATIVE',
      'DRIVER_WITHDRAWABLE'
    )
  ),
  amount NUMERIC(12, 2) NOT NULL,
  balance_after NUMERIC(12, 2) NOT NULL CHECK (balance_after >= 0),
  description TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_user_created ON public.wallet_ledger (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_tx_type ON public.wallet_ledger (user_id, tx_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_trip_id ON public.wallet_ledger (trip_id);

-- D) Tabla `referrals` (Programa de Referidos)
CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  referred_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  referral_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_recharge'
    CHECK (status IN ('pending_recharge', 'rewarded', 'rejected_fraud')),
  qualifying_recharge_amount NUMERIC(12, 2),
  reward_amount NUMERIC(12, 2) NOT NULL DEFAULT 1.00 CHECK (reward_amount >= 0),
  rewarded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_referrals_not_self CHECK (referrer_id <> referred_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer_status ON public.referrals (referrer_id, status);

-- E) Tabla `promo_rules_config` (Parametrización Dinámica desde Admin)
CREATE TABLE IF NOT EXISTS public.promo_rules_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  welcome_bonus_amount NUMERIC(10, 2) NOT NULL DEFAULT 2.50 CHECK (welcome_bonus_amount >= 0),
  first_recharge_bonus_pct NUMERIC(5, 2) NOT NULL DEFAULT 20.00 CHECK (first_recharge_bonus_pct >= 0 AND first_recharge_bonus_pct <= 100),
  referral_reward_amount NUMERIC(10, 2) NOT NULL DEFAULT 1.00 CHECK (referral_reward_amount >= 0),
  referral_min_recharge NUMERIC(10, 2) NOT NULL DEFAULT 5.00 CHECK (referral_min_recharge >= 1),
  cashback_spend_milestone NUMERIC(10, 2) NOT NULL DEFAULT 50.00 CHECK (cashback_spend_milestone >= 5),
  cashback_reward_pct NUMERIC(5, 2) NOT NULL DEFAULT 5.00 CHECK (cashback_reward_pct >= 0 AND cashback_reward_pct <= 50),
  p2p_daily_limit NUMERIC(10, 2) NOT NULL DEFAULT 50.00 CHECK (p2p_daily_limit >= 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.promo_rules_config (
  id,
  welcome_bonus_amount,
  first_recharge_bonus_pct,
  referral_reward_amount,
  referral_min_recharge,
  cashback_spend_milestone,
  cashback_reward_pct,
  p2p_daily_limit
)
VALUES (1, 2.50, 20.00, 1.00, 5.00, 50.00, 5.00, 50.00)
ON CONFLICT (id) DO NOTHING;

-- F) Tabla `admin_audit_logs` (Registro Inmutable de Acciones Administrativas)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  target_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs (created_at DESC);

-- G) Tabla `user_devices` (Tokens FCM para Push Notifications Android/iOS)
CREATE TABLE IF NOT EXISTS public.user_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'driver')),
  fcm_token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL DEFAULT 'android' CHECK (platform IN ('android', 'ios', 'web')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_devices_user_role ON public.user_devices (user_id, role);

-- H) Tabla `sri_invoice_queue` (Cola Resiliente de Facturación Electrónica SRI)
CREATE TABLE IF NOT EXISTS public.sri_invoice_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL UNIQUE REFERENCES public.trips(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_usd NUMERIC(12, 2) NOT NULL CHECK (amount_usd >= 0),
  sri_status TEXT NOT NULL DEFAULT 'pending_sri'
    CHECK (sri_status IN ('pending_sri', 'processing', 'authorized', 'failed')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  access_key VARCHAR(49),
  ride_url TEXT,
  xml_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sri_invoice_queue_status ON public.sri_invoice_queue (sri_status, created_at ASC);

-- I) Tabla `bank_transfer_recharges` (Comprobantes de Transferencia Bancaria)
CREATE TABLE IF NOT EXISTS public.bank_transfer_recharges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_usd NUMERIC(12, 2) NOT NULL CHECK (amount_usd IN (5.00, 10.00, 20.00, 30.00, 50.00) OR amount_usd >= 5.00),
  bank_name TEXT NOT NULL,
  reference_number TEXT NOT NULL,
  receipt_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  review_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bank_transfer_recharges_status ON public.bank_transfer_recharges (status, created_at DESC);

-- Helper para garantizar creación perezosa de billetera
CREATE OR REPLACE FUNCTION public.fn_ensure_wallet(p_user_id UUID)
RETURNS public.wallets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.wallets;
  v_code TEXT;
BEGIN
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = p_user_id;
  IF FOUND THEN
    RETURN v_wallet;
  END IF;

  v_code := 'GB-' || upper(substr(replace(p_user_id::text, '-', ''), 1, 6));

  INSERT INTO public.wallets (user_id, referral_code)
  VALUES (p_user_id, v_code)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = p_user_id;
  RETURN v_wallet;
END;
$$;

-- ============================================================================
-- 1.2 FUNCIONES RPC ATÓMICAS (SECURITY DEFINER + FOR UPDATE)
-- ============================================================================

-- RPC 1: Reclamo de Bono de Bienvenida ($2.50) con Antifraude (+593 + Fingerprint)
CREATE OR REPLACE FUNCTION public.rpc_claim_welcome_bonus(
  p_user_id UUID,
  p_phone TEXT,
  p_device_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rules public.promo_rules_config;
  v_wallet public.wallets;
  v_clean_phone TEXT;
  v_phone_hash TEXT;
  v_fp_hash TEXT;
  v_idempotency TEXT;
  v_new_promo NUMERIC(12, 2);
BEGIN
  v_clean_phone := regexp_replace(COALESCE(p_phone, ''), '\s+', '', 'g');
  IF v_clean_phone !~ '^\+593[0-9]{9}$' THEN
    RAISE EXCEPTION 'Teléfono ecuatoriano inválido. Debe tener formato +593XXXXXXXXX confirmado por OTP.';
  END IF;

  IF length(trim(COALESCE(p_device_fingerprint, ''))) < 8 THEN
    RAISE EXCEPTION 'Huella de dispositivo inválida para validación antifraude.';
  END IF;

  v_phone_hash := encode(digest(v_clean_phone, 'sha256'), 'hex');
  v_fp_hash := encode(digest(trim(p_device_fingerprint), 'sha256'), 'hex');

  PERFORM public.fn_ensure_wallet(p_user_id);

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet.welcome_bonus_claimed THEN
    RETURN jsonb_build_object(
      'success', false,
      'already_claimed', true,
      'message', 'El bono de bienvenida ya fue acreditado previamente en esta cuenta.'
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.welcome_bonus_claims
    WHERE phone_hash = v_phone_hash OR device_fingerprint_hash = v_fp_hash
  ) THEN
    RAISE EXCEPTION 'Antifraude: este número telefónico o dispositivo ya reclamó un bono de bienvenida.';
  END IF;

  SELECT * INTO v_rules FROM public.promo_rules_config WHERE id = 1;
  v_idempotency := 'welcome_bonus:' || p_user_id::text;

  INSERT INTO public.welcome_bonus_claims (user_id, phone_hash, device_fingerprint_hash, amount_usd)
  VALUES (p_user_id, v_phone_hash, v_fp_hash, v_rules.welcome_bonus_amount);

  v_new_promo := v_wallet.passenger_promo_balance + v_rules.welcome_bonus_amount;

  UPDATE public.wallets
  SET
    passenger_promo_balance = v_new_promo,
    phone_e164 = COALESCE(phone_e164, v_clean_phone),
    welcome_bonus_claimed = true,
    welcome_device_fingerprint = v_fp_hash,
    updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.wallet_ledger (
    user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
  )
  VALUES (
    p_user_id,
    'PROMO_WELCOME',
    'PASSENGER_PROMO',
    v_rules.welcome_bonus_amount,
    v_new_promo,
    'Bono de bienvenida GoBee (1er viaje gratis)',
    v_idempotency,
    jsonb_build_object('phone_verified', true)
  );

  RETURN jsonb_build_object(
    'success', true,
    'credited_usd', v_rules.welcome_bonus_amount,
    'passenger_promo_balance', v_new_promo
  );
END;
$$;

-- RPC 2: Procesar Recarga + Bono Primera Recarga (+20%) + Disparador Referido ($1.00)
CREATE OR REPLACE FUNCTION public.rpc_process_recharge_and_rewards(
  p_user_id UUID,
  p_amount NUMERIC,
  p_gateway TEXT,
  p_gateway_tx_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rules public.promo_rules_config;
  v_wallet public.wallets;
  v_ref public.referrals;
  v_referrer_wallet public.wallets;
  v_idem_recharge TEXT;
  v_new_recharge NUMERIC(12, 2);
  v_new_promo NUMERIC(12, 2);
  v_first_bonus NUMERIC(12, 2) := 0.00;
  v_referral_credited BOOLEAN := false;
  v_referrer_new_promo NUMERIC(12, 2);
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'El monto de recarga debe ser mayor a 0 USD.';
  END IF;

  IF length(trim(COALESCE(p_gateway_tx_id, ''))) < 3 THEN
    RAISE EXCEPTION 'p_gateway_tx_id es obligatorio para idempotencia.';
  END IF;

  v_idem_recharge := 'recharge:' || lower(trim(COALESCE(p_gateway, 'unknown'))) || ':' || trim(p_gateway_tx_id);

  -- Idempotencia: si ya fue procesado, devolver 200 OK sin duplicar
  IF EXISTS (SELECT 1 FROM public.wallet_ledger WHERE idempotency_key = v_idem_recharge) THEN
    SELECT * INTO v_wallet FROM public.wallets WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'success', true,
      'idempotent_replay', true,
      'passenger_recharge_balance', COALESCE(v_wallet.passenger_recharge_balance, 0),
      'passenger_promo_balance', COALESCE(v_wallet.passenger_promo_balance, 0)
    );
  END IF;

  PERFORM public.fn_ensure_wallet(p_user_id);

  SELECT * INTO v_wallet
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  SELECT * INTO v_rules FROM public.promo_rules_config WHERE id = 1;

  v_new_recharge := v_wallet.passenger_recharge_balance + round(p_amount, 2);
  v_new_promo := v_wallet.passenger_promo_balance;

  -- Acreditar recarga principal
  INSERT INTO public.wallet_ledger (
    user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
  )
  VALUES (
    p_user_id,
    'RECHARGE',
    'PASSENGER_RECHARGE',
    round(p_amount, 2),
    v_new_recharge,
    'Recarga Billetera GoBee vía ' || upper(COALESCE(p_gateway, 'PASARELA')),
    v_idem_recharge,
    jsonb_build_object('gateway', p_gateway, 'gateway_tx_id', p_gateway_tx_id)
  );

  -- Primera recarga con bono promocional (+20% en montos oficiales $5, $10, $20, $30, $50)
  IF NOT v_wallet.first_recharge_completed AND round(p_amount, 2) IN (5.00, 10.00, 20.00, 30.00, 50.00) THEN
    v_first_bonus := round(round(p_amount, 2) * (v_rules.first_recharge_bonus_pct / 100.0), 2);
    IF v_first_bonus > 0 THEN
      v_new_promo := v_new_promo + v_first_bonus;
      INSERT INTO public.wallet_ledger (
        user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
      )
      VALUES (
        p_user_id,
        'PROMO_FIRST_RECHARGE',
        'PASSENGER_PROMO',
        v_first_bonus,
        v_new_promo,
        'Bono +' || v_rules.first_recharge_bonus_pct || '% en tu primera recarga GoBee',
        v_idem_recharge || ':first_bonus',
        jsonb_build_object('base_amount', p_amount, 'bonus_pct', v_rules.first_recharge_bonus_pct)
      );
    END IF;
  END IF;

  UPDATE public.wallets
  SET
    passenger_recharge_balance = v_new_recharge,
    passenger_promo_balance = v_new_promo,
    first_recharge_completed = true,
    updated_at = now()
  WHERE user_id = p_user_id;

  -- Disparador de Referido: si existe en referrals con status = 'pending_recharge' y monto >= referral_min_recharge ($5.00)
  SELECT * INTO v_ref
  FROM public.referrals
  WHERE referred_id = p_user_id
    AND status = 'pending_recharge'
  FOR UPDATE;

  IF FOUND AND round(p_amount, 2) >= v_rules.referral_min_recharge THEN
    PERFORM public.fn_ensure_wallet(v_ref.referrer_id);

    SELECT * INTO v_referrer_wallet
    FROM public.wallets
    WHERE user_id = v_ref.referrer_id
    FOR UPDATE;

    v_referrer_new_promo := v_referrer_wallet.passenger_promo_balance + v_rules.referral_reward_amount;

    UPDATE public.wallets
    SET
      passenger_promo_balance = v_referrer_new_promo,
      updated_at = now()
    WHERE user_id = v_ref.referrer_id;

    INSERT INTO public.wallet_ledger (
      user_id, related_user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
    )
    VALUES (
      v_ref.referrer_id,
      p_user_id,
      'PROMO_REFERRAL_REWARD',
      'PASSENGER_PROMO',
      v_rules.referral_reward_amount,
      v_referrer_new_promo,
      'Recompensa por referido calificado (+$' || v_rules.referral_reward_amount || ' USD)',
      'referral_reward:' || v_ref.id::text,
      jsonb_build_object('referral_id', v_ref.id, 'qualifying_recharge', p_amount)
    );

    UPDATE public.referrals
    SET
      status = 'rewarded',
      qualifying_recharge_amount = round(p_amount, 2),
      reward_amount = v_rules.referral_reward_amount,
      rewarded_at = now()
    WHERE id = v_ref.id;

    v_referral_credited := true;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent_replay', false,
    'recharged_usd', round(p_amount, 2),
    'first_recharge_bonus_usd', v_first_bonus,
    'referral_reward_triggered', v_referral_credited,
    'passenger_recharge_balance', v_new_recharge,
    'passenger_promo_balance', v_new_promo
  );
END;
$$;

-- Helper RPC: Establecer PIN transaccional P2P (bcrypt)
CREATE OR REPLACE FUNCTION public.rpc_set_transfer_pin(
  p_user_id UUID,
  p_pin TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'El PIN transaccional debe tener exactamente 4 dígitos numéricos.';
  END IF;

  PERFORM public.fn_ensure_wallet(p_user_id);

  UPDATE public.wallets
  SET
    transfer_pin_hash = crypt(p_pin, gen_salt('bf', 10)),
    updated_at = now()
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

-- RPC 3: Transferencia P2P entre Pasajeros (SOLO desde passenger_recharge_balance)
CREATE OR REPLACE FUNCTION public.rpc_transfer_p2p_balance(
  p_sender_id UUID,
  p_receiver_phone TEXT,
  p_amount NUMERIC,
  p_pin TEXT,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rules public.promo_rules_config;
  v_sender public.wallets;
  v_receiver public.wallets;
  v_clean_phone TEXT;
  v_today_sent NUMERIC(12, 2);
  v_amount NUMERIC(12, 2);
  v_sender_after NUMERIC(12, 2);
  v_receiver_after NUMERIC(12, 2);
BEGIN
  v_amount := round(COALESCE(p_amount, 0), 2);
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'El monto a transferir debe ser mayor a $0.00 USD.';
  END IF;

  IF length(trim(COALESCE(p_idempotency_key, ''))) < 6 THEN
    RAISE EXCEPTION 'Llave de idempotencia inválida.';
  END IF;

  -- Idempotencia
  IF EXISTS (SELECT 1 FROM public.wallet_ledger WHERE idempotency_key = p_idempotency_key || ':out') THEN
    SELECT * INTO v_sender FROM public.wallets WHERE user_id = p_sender_id;
    RETURN jsonb_build_object(
      'success', true,
      'idempotent_replay', true,
      'sender_recharge_balance', v_sender.passenger_recharge_balance
    );
  END IF;

  v_clean_phone := regexp_replace(COALESCE(p_receiver_phone, ''), '\s+', '', 'g');
  IF v_clean_phone !~ '^\+593[0-9]{9}$' THEN
    RAISE EXCEPTION 'Teléfono del receptor inválido. Use formato +593XXXXXXXXX.';
  END IF;

  SELECT * INTO v_rules FROM public.promo_rules_config WHERE id = 1;

  -- Bloquear remitente y receptor en orden determinístico por UUID para evitar deadlocks
  SELECT user_id INTO v_receiver.user_id
  FROM public.wallets
  WHERE phone_e164 = v_clean_phone
  LIMIT 1;

  IF v_receiver.user_id IS NULL THEN
    RAISE EXCEPTION 'No existe un pasajero GoBee registrado con ese número celular.';
  END IF;

  IF v_receiver.user_id = p_sender_id THEN
    RAISE EXCEPTION 'No puedes transferirte saldo a ti mismo.';
  END IF;

  IF p_sender_id < v_receiver.user_id THEN
    SELECT * INTO v_sender FROM public.wallets WHERE user_id = p_sender_id FOR UPDATE;
    SELECT * INTO v_receiver FROM public.wallets WHERE user_id = v_receiver.user_id FOR UPDATE;
  ELSE
    SELECT * INTO v_receiver FROM public.wallets WHERE user_id = v_receiver.user_id FOR UPDATE;
    SELECT * INTO v_sender FROM public.wallets WHERE user_id = p_sender_id FOR UPDATE;
  END IF;

  IF v_sender.transfer_pin_hash IS NULL THEN
    RAISE EXCEPTION 'Debes configurar tu PIN transaccional de 4 dígitos antes de enviar saldo.';
  END IF;

  IF v_sender.transfer_pin_hash <> crypt(COALESCE(p_pin, ''), v_sender.transfer_pin_hash) THEN
    RAISE EXCEPTION 'PIN transaccional incorrecto.';
  END IF;

  -- Verificar límite diario P2P en zona horaria America/Guayaquil
  SELECT COALESCE(SUM(ABS(amount)), 0.00) INTO v_today_sent
  FROM public.wallet_ledger
  WHERE user_id = p_sender_id
    AND tx_type = 'P2P_OUT'
    AND (created_at AT TIME ZONE 'America/Guayaquil')::date = (now() AT TIME ZONE 'America/Guayaquil')::date;

  IF (v_today_sent + v_amount) > v_rules.p2p_daily_limit THEN
    RAISE EXCEPTION 'Excedes el límite diario P2P de $% USD (hoy enviaste $% USD).', v_rules.p2p_daily_limit, v_today_sent;
  END IF;

  -- REGLA DE ORO: Jamás permitir transferir saldo promocional
  IF v_sender.passenger_recharge_balance < v_amount THEN
    RAISE EXCEPTION 'Saldo recargado insuficiente ($% USD). El saldo promocional no es transferible.', v_sender.passenger_recharge_balance;
  END IF;

  v_sender_after := v_sender.passenger_recharge_balance - v_amount;
  v_receiver_after := v_receiver.passenger_recharge_balance + v_amount;

  UPDATE public.wallets
  SET passenger_recharge_balance = v_sender_after, updated_at = now()
  WHERE user_id = p_sender_id;

  UPDATE public.wallets
  SET passenger_recharge_balance = v_receiver_after, updated_at = now()
  WHERE user_id = v_receiver.user_id;

  INSERT INTO public.wallet_ledger (
    user_id, related_user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
  )
  VALUES (
    p_sender_id,
    v_receiver.user_id,
    'P2P_OUT',
    'PASSENGER_RECHARGE',
    -v_amount,
    v_sender_after,
    'Envío P2P a ' || v_clean_phone,
    p_idempotency_key || ':out',
    jsonb_build_object('receiver_phone', v_clean_phone)
  );

  INSERT INTO public.wallet_ledger (
    user_id, related_user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
  )
  VALUES (
    v_receiver.user_id,
    p_sender_id,
    'P2P_IN',
    'PASSENGER_RECHARGE',
    v_amount,
    v_receiver_after,
    'Saldo P2P recibido en Billetera GoBee',
    p_idempotency_key || ':in',
    jsonb_build_object('sender_id', p_sender_id)
  );

  RETURN jsonb_build_object(
    'success', true,
    'idempotent_replay', false,
    'amount_usd', v_amount,
    'sender_recharge_balance', v_sender_after,
    'receiver_id', v_receiver.user_id
  );
END;
$$;

-- RPC 4: Liquidación Atómica de Viaje con Billetera + Cashback por Hito ($50) + Cola SRI
CREATE OR REPLACE FUNCTION public.rpc_settle_wallet_trip(
  p_trip_id UUID,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trip public.trips;
  v_rules public.promo_rules_config;
  v_pax public.wallets;
  v_drv public.wallets;
  v_trip_total NUMERIC(12, 2);
  v_promo_used NUMERIC(12, 2) := 0.00;
  v_recharge_used NUMERIC(12, 2) := 0.00;
  v_platform_commission NUMERIC(12, 2);
  v_driver_net NUMERIC(12, 2);
  v_pax_promo_after NUMERIC(12, 2);
  v_pax_recharge_after NUMERIC(12, 2);
  v_drv_withdrawable_after NUMERIC(12, 2);
  v_new_spent NUMERIC(12, 2);
  v_prev_milestones INTEGER;
  v_new_milestones INTEGER;
  v_milestones_delta INTEGER;
  v_cashback_amount NUMERIC(12, 2) := 0.00;
BEGIN
  IF length(trim(COALESCE(p_idempotency_key, ''))) < 6 THEN
    RAISE EXCEPTION 'Llave de idempotencia requerida.';
  END IF;

  -- Idempotencia
  IF EXISTS (SELECT 1 FROM public.wallet_ledger WHERE idempotency_key = p_idempotency_key || ':driver_net') THEN
    RETURN jsonb_build_object('success', true, 'idempotent_replay', true, 'trip_id', p_trip_id);
  END IF;

  SELECT * INTO v_trip
  FROM public.trips
  WHERE id = p_trip_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado.';
  END IF;

  IF v_trip.driver_id IS NULL THEN
    RAISE EXCEPTION 'El viaje no tiene conductor asignado para liquidar.';
  END IF;

  IF v_trip.payment_status = 'SETTLED' THEN
    RETURN jsonb_build_object('success', true, 'already_settled', true, 'trip_id', p_trip_id);
  END IF;

  v_trip_total := round(COALESCE(v_trip.final_fare, v_trip.quoted_fare), 2);
  IF v_trip_total <= 0 THEN
    RAISE EXCEPTION 'Tarifa del viaje inválida para liquidación.';
  END IF;

  PERFORM public.fn_ensure_wallet(v_trip.passenger_id);
  PERFORM public.fn_ensure_wallet(v_trip.driver_id);

  -- Bloqueo ordenado para prevenir deadlocks
  IF v_trip.passenger_id < v_trip.driver_id THEN
    SELECT * INTO v_pax FROM public.wallets WHERE user_id = v_trip.passenger_id FOR UPDATE;
    SELECT * INTO v_drv FROM public.wallets WHERE user_id = v_trip.driver_id FOR UPDATE;
  ELSE
    SELECT * INTO v_drv FROM public.wallets WHERE user_id = v_trip.driver_id FOR UPDATE;
    SELECT * INTO v_pax FROM public.wallets WHERE user_id = v_trip.passenger_id FOR UPDATE;
  END IF;

  SELECT * INTO v_rules FROM public.promo_rules_config WHERE id = 1;

  -- Consumir primero saldo promocional y luego saldo recargado
  IF (v_pax.passenger_promo_balance + v_pax.passenger_recharge_balance) < v_trip_total THEN
    RAISE EXCEPTION 'Saldo insuficiente en Billetera GoBee para liquidar $% USD.', v_trip_total;
  END IF;

  v_promo_used := LEAST(v_pax.passenger_promo_balance, v_trip_total);
  v_recharge_used := round(v_trip_total - v_promo_used, 2);

  v_pax_promo_after := v_pax.passenger_promo_balance - v_promo_used;
  v_pax_recharge_after := v_pax.passenger_recharge_balance - v_recharge_used;

  -- Comisión de plataforma y neto retirable del conductor
  v_platform_commission := round(v_trip_total * v_trip.commission_rate, 2);
  v_driver_net := round(v_trip_total - v_platform_commission, 2);
  v_drv_withdrawable_after := v_drv.driver_withdrawable_balance + v_driver_net;

  -- Asientos del pasajero
  IF v_promo_used > 0 THEN
    INSERT INTO public.wallet_ledger (
      user_id, trip_id, related_user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
    )
    VALUES (
      v_trip.passenger_id,
      p_trip_id,
      v_trip.driver_id,
      'TRIP_PAYMENT',
      'PASSENGER_PROMO',
      -v_promo_used,
      v_pax_promo_after,
      'Pago viaje GoBee (Saldo Promocional)',
      p_idempotency_key || ':pax_promo',
      jsonb_build_object('trip_total', v_trip_total, 'vertical', v_trip.vertical)
    );
  END IF;

  IF v_recharge_used > 0 THEN
    INSERT INTO public.wallet_ledger (
      user_id, trip_id, related_user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
    )
    VALUES (
      v_trip.passenger_id,
      p_trip_id,
      v_trip.driver_id,
      'TRIP_PAYMENT',
      'PASSENGER_RECHARGE',
      -v_recharge_used,
      v_pax_recharge_after,
      'Pago viaje GoBee (Saldo Recargado)',
      p_idempotency_key || ':pax_recharge',
      jsonb_build_object('trip_total', v_trip_total, 'vertical', v_trip.vertical)
    );
  END IF;

  -- Acumulador de gasto real y Cashback por múltiplos de cashback_spend_milestone ($50)
  v_new_spent := v_pax.passenger_total_spent_trips + v_trip_total;
  v_prev_milestones := v_pax.cashback_milestones_awarded;
  v_new_milestones := floor(v_new_spent / v_rules.cashback_spend_milestone)::integer;
  v_milestones_delta := GREATEST(0, v_new_milestones - v_prev_milestones);

  IF v_milestones_delta > 0 THEN
    v_cashback_amount := round(
      v_milestones_delta * v_rules.cashback_spend_milestone * (v_rules.cashback_reward_pct / 100.0),
      2
    );
    v_pax_promo_after := v_pax_promo_after + v_cashback_amount;

    INSERT INTO public.wallet_ledger (
      user_id, trip_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
    )
    VALUES (
      v_trip.passenger_id,
      p_trip_id,
      'PROMO_CASHBACK_MILESTONE',
      'PASSENGER_PROMO',
      v_cashback_amount,
      v_pax_promo_after,
      'Cashback por superar hito de $' || (v_new_milestones * v_rules.cashback_spend_milestone) || ' USD en viajes',
      p_idempotency_key || ':cashback',
      jsonb_build_object('milestones_delta', v_milestones_delta, 'cashback_pct', v_rules.cashback_reward_pct)
    );
  END IF;

  -- Actualizar billetera pasajero
  UPDATE public.wallets
  SET
    passenger_promo_balance = v_pax_promo_after,
    passenger_recharge_balance = v_pax_recharge_after,
    passenger_total_spent_trips = v_new_spent,
    cashback_milestones_awarded = GREATEST(v_prev_milestones, v_new_milestones),
    updated_at = now()
  WHERE user_id = v_trip.passenger_id;

  -- Actualizar billetera conductor (100% retirable)
  UPDATE public.wallets
  SET
    driver_withdrawable_balance = v_drv_withdrawable_after,
    updated_at = now()
  WHERE user_id = v_trip.driver_id;

  INSERT INTO public.wallet_ledger (
    user_id, trip_id, related_user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
  )
  VALUES (
    v_trip.driver_id,
    p_trip_id,
    v_trip.passenger_id,
    'DRIVER_NET_EARNING',
    'DRIVER_WITHDRAWABLE',
    v_driver_net,
    v_drv_withdrawable_after,
    'Ganancia neta viaje GoBee (descontada comisión ' || round(v_trip.commission_rate * 100, 2) || '%)',
    p_idempotency_key || ':driver_net',
    jsonb_build_object('trip_total', v_trip_total, 'commission_usd', v_platform_commission)
  );

  -- Marcar viaje completado/liquidado y encolar factura electrónica SRI (desacoplado)
  UPDATE public.trips
  SET
    status = 'COMPLETED',
    final_fare = v_trip_total,
    payment_status = 'SETTLED',
    sri_status = 'pending_sri',
    updated_at = now()
  WHERE id = p_trip_id;

  INSERT INTO public.sri_invoice_queue (trip_id, user_id, amount_usd, sri_status)
  VALUES (p_trip_id, v_trip.passenger_id, v_trip_total, 'pending_sri')
  ON CONFLICT (trip_id) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true,
    'trip_id', p_trip_id,
    'trip_total_usd', v_trip_total,
    'promo_used_usd', v_promo_used,
    'recharge_used_usd', v_recharge_used,
    'platform_commission_usd', v_platform_commission,
    'driver_net_usd', v_driver_net,
    'cashback_credited_usd', v_cashback_amount,
    'sri_status', 'pending_sri'
  );
END;
$$;

-- RPC 5: Anonimización LOPDP Ecuador (preserva registros tributarios SRI y libro mayor)
CREATE OR REPLACE FUNCTION public.rpc_anonymize_user_lopdp(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.wallets
  SET
    full_name = 'Usuario Anonimizado LOPDP',
    phone_e164 = NULL,
    transfer_pin_hash = NULL,
    welcome_device_fingerprint = NULL,
    is_anonymized = true,
    updated_at = now()
  WHERE user_id = p_user_id;

  DELETE FROM public.user_devices WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'anonymized', true,
    'sri_tax_records_preserved', true,
    'timestamp', now()
  );
END;
$$;

-- ============================================================================
-- 1.3 POLÍTICAS ROW LEVEL SECURITY (RLS) Y STORAGE PRIVADO
-- ============================================================================

ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.welcome_bonus_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_rules_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sri_invoice_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_transfer_recharges ENABLE ROW LEVEL SECURITY;

-- Policies: wallets (solo SELECT propio o admin; ZERO INSERT/UPDATE/DELETE directo desde cliente)
DROP POLICY IF EXISTS "wallets_select_own_or_admin" ON public.wallets;
CREATE POLICY "wallets_select_own_or_admin"
  ON public.wallets FOR SELECT
  USING (auth.uid() = user_id OR public.fn_is_admin_grupo_sara());

-- Policies: wallet_ledger (solo SELECT propio o admin; inmutable)
DROP POLICY IF EXISTS "wallet_ledger_select_own_or_admin" ON public.wallet_ledger;
CREATE POLICY "wallet_ledger_select_own_or_admin"
  ON public.wallet_ledger FOR SELECT
  USING (auth.uid() = user_id OR public.fn_is_admin_grupo_sara());

-- Policies: referrals (solo SELECT donde es referrer o referred, o admin)
DROP POLICY IF EXISTS "referrals_select_own_or_admin" ON public.referrals;
CREATE POLICY "referrals_select_own_or_admin"
  ON public.referrals FOR SELECT
  USING (auth.uid() = referrer_id OR auth.uid() = referred_id OR public.fn_is_admin_grupo_sara());

-- Policies: trips (pasajero o conductor asignado o admin)
DROP POLICY IF EXISTS "trips_select_participant_or_admin" ON public.trips;
CREATE POLICY "trips_select_participant_or_admin"
  ON public.trips FOR SELECT
  USING (auth.uid() = passenger_id OR auth.uid() = driver_id OR public.fn_is_admin_grupo_sara());

-- Policies: promo_rules_config (lectura pública para mostrar bonos; escritura solo admin)
DROP POLICY IF EXISTS "promo_rules_public_select" ON public.promo_rules_config;
CREATE POLICY "promo_rules_public_select"
  ON public.promo_rules_config FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "promo_rules_admin_update" ON public.promo_rules_config;
CREATE POLICY "promo_rules_admin_update"
  ON public.promo_rules_config FOR UPDATE
  USING (public.fn_is_admin_grupo_sara())
  WITH CHECK (public.fn_is_admin_grupo_sara());

-- Policies: admin_audit_logs (solo admin SELECT/INSERT)
DROP POLICY IF EXISTS "admin_audit_logs_admin_select" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_admin_select"
  ON public.admin_audit_logs FOR SELECT
  USING (public.fn_is_admin_grupo_sara());

DROP POLICY IF EXISTS "admin_audit_logs_admin_insert" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_admin_insert"
  ON public.admin_audit_logs FOR INSERT
  WITH CHECK (public.fn_is_admin_grupo_sara());

-- Policies: user_devices (usuario gestiona sus propios tokens FCM)
DROP POLICY IF EXISTS "user_devices_own_all" ON public.user_devices;
CREATE POLICY "user_devices_own_all"
  ON public.user_devices FOR ALL
  USING (auth.uid() = user_id OR public.fn_is_admin_grupo_sara())
  WITH CHECK (auth.uid() = user_id OR public.fn_is_admin_grupo_sara());

-- Policies: sri_invoice_queue (SELECT propio o admin)
DROP POLICY IF EXISTS "sri_invoice_queue_select_own_or_admin" ON public.sri_invoice_queue;
CREATE POLICY "sri_invoice_queue_select_own_or_admin"
  ON public.sri_invoice_queue FOR SELECT
  USING (auth.uid() = user_id OR public.fn_is_admin_grupo_sara());

-- Policies: bank_transfer_recharges (SELECT propio o admin; INSERT propio; UPDATE solo admin)
DROP POLICY IF EXISTS "bank_recharges_select_own_or_admin" ON public.bank_transfer_recharges;
CREATE POLICY "bank_recharges_select_own_or_admin"
  ON public.bank_transfer_recharges FOR SELECT
  USING (auth.uid() = user_id OR public.fn_is_admin_grupo_sara());

DROP POLICY IF EXISTS "bank_recharges_insert_own" ON public.bank_transfer_recharges;
CREATE POLICY "bank_recharges_insert_own"
  ON public.bank_transfer_recharges FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bank_recharges_admin_update" ON public.bank_transfer_recharges;
CREATE POLICY "bank_recharges_admin_update"
  ON public.bank_transfer_recharges FOR UPDATE
  USING (public.fn_is_admin_grupo_sara())
  WITH CHECK (public.fn_is_admin_grupo_sara());

-- Policies: welcome_bonus_claims (solo admin lectura)
DROP POLICY IF EXISTS "welcome_bonus_claims_admin_select" ON public.welcome_bonus_claims;
CREATE POLICY "welcome_bonus_claims_admin_select"
  ON public.welcome_bonus_claims FOR SELECT
  USING (public.fn_is_admin_grupo_sara());

-- Buckets privados en Supabase Storage (Cédulas, Licencias ANT, Matrículas y Comprobantes Bancarios)
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('gobee-kyc-docs', 'gobee-kyc-docs', false),
  ('gobee-bank-receipts', 'gobee-bank-receipts', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "gobee_kyc_private_read" ON storage.objects;
CREATE POLICY "gobee_kyc_private_read"
  ON storage.objects FOR SELECT
  USING (
    bucket_id IN ('gobee-kyc-docs', 'gobee-bank-receipts')
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.fn_is_admin_grupo_sara()
    )
  );

DROP POLICY IF EXISTS "gobee_kyc_private_upload" ON storage.objects;
CREATE POLICY "gobee_kyc_private_upload"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id IN ('gobee-kyc-docs', 'gobee-bank-receipts')
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Revocar ejecución pública no controlada de RPCs financieras sensibles (solo authenticated / service_role)
REVOKE ALL ON FUNCTION public.rpc_claim_welcome_bonus(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_claim_welcome_bonus(UUID, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_process_recharge_and_rewards(UUID, NUMERIC, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_process_recharge_and_rewards(UUID, NUMERIC, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_transfer_p2p_balance(UUID, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_transfer_p2p_balance(UUID, TEXT, NUMERIC, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_settle_wallet_trip(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_settle_wallet_trip(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_set_transfer_pin(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_set_transfer_pin(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_anonymize_user_lopdp(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_anonymize_user_lopdp(UUID) TO authenticated, service_role;

COMMIT;
