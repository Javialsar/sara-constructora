-- ============================================================================
-- GOBEE ("by Grupo Sara") — REGLAS DE BILLETERA CONDUCTOR, LIQUIDACIÓN DIRECTA
-- (EFECTIVO / TRANSFERENCIA / PAYPHONE / QR), TRASPASO INTERNO Y FILTRO DESPACHO
-- Archivo: supabase/migrations/20261207_gobee_driver_settlement_and_dispatch_gate.sql
-- ============================================================================

BEGIN;

-- Ampliar métodos de pago válidos en `public.trips`
ALTER TABLE public.trips DROP CONSTRAINT IF EXISTS trips_payment_method_check;
ALTER TABLE public.trips
  ADD CONSTRAINT trips_payment_method_check
  CHECK (payment_method IN ('WALLET', 'CASH', 'CARD', 'DEUNA', 'TRANSFER', 'PAYPHONE', 'QR'));

-- 1. RPC: Verificar si el conductor tiene saldo de recarga operativo para recibir notificaciones de viajes
CREATE OR REPLACE FUNCTION public.rpc_driver_can_receive_rides(
  p_driver_id UUID,
  p_min_balance NUMERIC DEFAULT 0.01
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recharge_balance NUMERIC(12, 2) := 0.00;
BEGIN
  SELECT COALESCE(driver_recharge_balance, 0.00)
  INTO v_recharge_balance
  FROM public.wallets
  WHERE user_id = p_driver_id;

  RETURN COALESCE(v_recharge_balance, 0.00) >= GREATEST(0.01, COALESCE(p_min_balance, 0.01));
END;
$$;

-- 2. RPC: Liquidación Atómica cuando el cliente paga DIRECTO al conductor
-- (Efectivo, Transferencia, PayPhone o QR directo a la cuenta del conductor)
-- El valor total queda en la cuenta/mano del conductor y se RESTA únicamente la comisión de `driver_recharge_balance`.
CREATE OR REPLACE FUNCTION public.rpc_settle_direct_payment_trip(
  p_trip_id UUID,
  p_payment_method TEXT,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trip public.trips;
  v_drv public.wallets;
  v_trip_total NUMERIC(12, 2);
  v_platform_commission NUMERIC(12, 2);
  v_drv_recharge_after NUMERIC(12, 2);
  v_method TEXT;
BEGIN
  IF length(trim(COALESCE(p_idempotency_key, ''))) < 6 THEN
    RAISE EXCEPTION 'Llave de idempotencia requerida.';
  END IF;

  v_method := upper(trim(COALESCE(p_payment_method, 'CASH')));
  IF v_method NOT IN ('CASH', 'TRANSFER', 'PAYPHONE', 'QR', 'DEUNA') THEN
    RAISE EXCEPTION 'Método de pago directo inválido (%). Use CASH, TRANSFER, PAYPHONE, QR o DEUNA.', v_method;
  END IF;

  -- Idempotencia
  IF EXISTS (SELECT 1 FROM public.wallet_ledger WHERE idempotency_key = p_idempotency_key || ':driver_commission') THEN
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
    RAISE EXCEPTION 'El viaje no tiene conductor asignado.';
  END IF;

  IF v_trip.payment_status = 'SETTLED' THEN
    RETURN jsonb_build_object('success', true, 'already_settled', true, 'trip_id', p_trip_id);
  END IF;

  v_trip_total := round(COALESCE(v_trip.final_fare, v_trip.quoted_fare), 2);
  IF v_trip_total <= 0 THEN
    RAISE EXCEPTION 'Tarifa del viaje inválida.';
  END IF;

  PERFORM public.fn_ensure_wallet(v_trip.driver_id);

  SELECT * INTO v_drv
  FROM public.wallets
  WHERE user_id = v_trip.driver_id
  FOR UPDATE;

  v_platform_commission := round(v_trip_total * v_trip.commission_rate, 2);

  IF v_drv.driver_recharge_balance < v_platform_commission THEN
    RAISE EXCEPTION 'Saldo de recarga operativo insuficiente ($% USD) para descontar comisión de $% USD.',
      v_drv.driver_recharge_balance, v_platform_commission;
  END IF;

  v_drv_recharge_after := v_drv.driver_recharge_balance - v_platform_commission;

  UPDATE public.wallets
  SET
    driver_recharge_balance = v_drv_recharge_after,
    updated_at = now()
  WHERE user_id = v_trip.driver_id;

  INSERT INTO public.wallet_ledger (
    user_id, trip_id, related_user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
  )
  VALUES (
    v_trip.driver_id,
    p_trip_id,
    v_trip.passenger_id,
    'DRIVER_COMMISSION_FEE',
    'DRIVER_OPERATIVE',
    -v_platform_commission,
    v_drv_recharge_after,
    'Comisión plataforma GoBee (' || round(v_trip.commission_rate * 100, 2) || '%) por cobro directo vía ' || v_method,
    p_idempotency_key || ':driver_commission',
    jsonb_build_object('trip_total', v_trip_total, 'payment_method', v_method, 'commission_usd', v_platform_commission)
  );

  -- Marcar viaje completado y encolar comprobante SRI sin bloquear liquidación
  UPDATE public.trips
  SET
    status = 'COMPLETED',
    final_fare = v_trip_total,
    payment_method = v_method,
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
    'payment_method', v_method,
    'trip_total_usd', v_trip_total,
    'commission_deducted_usd', v_platform_commission,
    'driver_recharge_balance_after', v_drv_recharge_after,
    'sri_status', 'pending_sri'
  );
END;
$$;

-- 3. RPC: Traspaso interno atómico del Conductor (Saldo de Retiro -> Saldo de Recargas)
CREATE OR REPLACE FUNCTION public.rpc_driver_transfer_withdrawable_to_recharge(
  p_driver_id UUID,
  p_amount NUMERIC,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_drv public.wallets;
  v_amount NUMERIC(12, 2);
  v_withdrawable_after NUMERIC(12, 2);
  v_recharge_after NUMERIC(12, 2);
BEGIN
  v_amount := round(COALESCE(p_amount, 0), 2);
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'El monto a traspasar debe ser mayor a $0.00 USD.';
  END IF;

  IF length(trim(COALESCE(p_idempotency_key, ''))) < 6 THEN
    RAISE EXCEPTION 'Llave de idempotencia requerida.';
  END IF;

  -- Idempotencia
  IF EXISTS (SELECT 1 FROM public.wallet_ledger WHERE idempotency_key = p_idempotency_key || ':to_recharge') THEN
    SELECT * INTO v_drv FROM public.wallets WHERE user_id = p_driver_id;
    RETURN jsonb_build_object(
      'success', true,
      'idempotent_replay', true,
      'driver_withdrawable_balance', COALESCE(v_drv.driver_withdrawable_balance, 0),
      'driver_recharge_balance', COALESCE(v_drv.driver_recharge_balance, 0)
    );
  END IF;

  PERFORM public.fn_ensure_wallet(p_driver_id);

  SELECT * INTO v_drv
  FROM public.wallets
  WHERE user_id = p_driver_id
  FOR UPDATE;

  IF v_drv.driver_withdrawable_balance < v_amount THEN
    RAISE EXCEPTION 'Saldo de Retiro insuficiente ($% USD disponibles).', v_drv.driver_withdrawable_balance;
  END IF;

  v_withdrawable_after := v_drv.driver_withdrawable_balance - v_amount;
  v_recharge_after := v_drv.driver_recharge_balance + v_amount;

  UPDATE public.wallets
  SET
    driver_withdrawable_balance = v_withdrawable_after,
    driver_recharge_balance = v_recharge_after,
    updated_at = now()
  WHERE user_id = p_driver_id;

  INSERT INTO public.wallet_ledger (
    user_id, tx_type, pocket, amount, balance_after, description, idempotency_key, metadata
  )
  VALUES
    (
      p_driver_id,
      'DRIVER_WITHDRAWAL',
      'DRIVER_WITHDRAWABLE',
      -v_amount,
      v_withdrawable_after,
      'Traspaso interno desde Saldo de Retiro hacia Saldo de Recargas',
      p_idempotency_key || ':from_withdrawable',
      jsonb_build_object('internal_transfer', true)
    ),
    (
      p_driver_id,
      'RECHARGE',
      'DRIVER_OPERATIVE',
      v_amount,
      v_recharge_after,
      'Recarga operativa acreditada desde Saldo de Retiro',
      p_idempotency_key || ':to_recharge',
      jsonb_build_object('internal_transfer', true)
    );

  RETURN jsonb_build_object(
    'success', true,
    'idempotent_replay', false,
    'transferred_usd', v_amount,
    'driver_withdrawable_balance', v_withdrawable_after,
    'driver_recharge_balance', v_recharge_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_driver_can_receive_rides(UUID, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_driver_can_receive_rides(UUID, NUMERIC) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_settle_direct_payment_trip(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_settle_direct_payment_trip(UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_driver_transfer_withdrawable_to_recharge(UUID, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_driver_transfer_withdrawable_to_recharge(UUID, NUMERIC, TEXT) TO authenticated, service_role;

COMMIT;
