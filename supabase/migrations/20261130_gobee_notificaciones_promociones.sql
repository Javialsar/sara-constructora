-- ============================================================================
-- GOBEE (SARA-VIAJES): TABLAS DEDICADAS PARA NOTIFICACIONES Y PROMOCIONES
-- Reemplaza el almacenamiento en parametros_globales.indirectos_default (JSON
-- compartido de 2.3 MB) por tablas normalizadas, indexadas y con RLS.
-- Acceso exclusivo vía service_role desde Server Actions protegidas con
-- requireMasterAdmin() (Zero-Trust). Sin políticas públicas.
-- Fechas en timestamptz (hora de Ecuador = UTC-05:00).
-- ============================================================================

-- 1. NOTIFICACIONES PROGRAMADAS Y ZONIFICADAS --------------------------------
create table if not exists public.gobee_notificaciones (
  id                    text primary key,
  titulo                text not null check (char_length(titulo) between 1 and 200),
  mensaje               text not null check (char_length(mensaje) between 1 and 2000),
  audiencia             text not null check (audiencia in ('pasajero', 'conductor', 'ambos')),
  fecha_inicio          timestamptz not null,
  fecha_fin             timestamptz not null,
  alcance_zona          text not null default 'todos' check (alcance_zona in ('todos', 'pais', 'provincia', 'ciudad')),
  pais                  text not null default 'Ecuador',
  provincia             text not null default '',
  ciudad                text not null default '',
  bono_recarga_min_usd  numeric(10, 2),
  bono_regalo_usd       numeric(10, 2),
  pausada               boolean not null default false,
  linked_promo_id       text,
  created_by            uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint gobee_notificaciones_rango_fechas check (fecha_fin > fecha_inicio)
);

create index if not exists idx_gobee_notif_ventana
  on public.gobee_notificaciones (fecha_inicio, fecha_fin) where pausada = false;
create index if not exists idx_gobee_notif_audiencia on public.gobee_notificaciones (audiencia);
create index if not exists idx_gobee_notif_linked_promo on public.gobee_notificaciones (linked_promo_id);

-- 2. CAMPAÑAS PROMOCIONALES PROGRAMADAS POR FECHAS ---------------------------
create table if not exists public.gobee_promociones (
  id                      text primary key,
  codigo                  text not null,
  titulo                  text not null check (char_length(titulo) between 1 and 200),
  descripcion             text not null check (char_length(descripcion) between 1 and 2000),
  tipo                    text not null check (tipo in ('PORCENTAJE_PRIMERA_RECARGA', 'BONO_RECARGA_GENERAL', 'PRIMER_VIAJE_REGISTRO')),
  reward_mode             text not null check (reward_mode in ('PORCENTAJE', 'MONTO_FIJO_USD')),
  valor_porcentaje        numeric(6, 2) check (valor_porcentaje is null or (valor_porcentaje > 0 and valor_porcentaje <= 100)),
  valor_fijo_usd          numeric(10, 2) check (valor_fijo_usd is null or valor_fijo_usd >= 0),
  recarga_minima_usd      numeric(10, 2) not null default 0,
  tope_maximo_bono_usd    numeric(10, 2),
  override_montos_usd     numeric(10, 2)[],
  fecha_inicio            timestamptz not null,
  fecha_fin               timestamptz not null,
  prioridad               integer not null default 15 check (prioridad between 1 and 100),
  alcance_zona            text not null default 'todos' check (alcance_zona in ('todos', 'pais', 'provincia', 'ciudad')),
  pais                    text not null default 'Ecuador',
  provincia               text not null default '',
  ciudad                  text not null default '',
  auto_notify_pasajeros   boolean not null default false,
  linked_notification_id  text,
  pausada                 boolean not null default false,
  created_by              uuid,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint gobee_promociones_rango_fechas check (fecha_fin > fecha_inicio)
);

create index if not exists idx_gobee_promo_ventana
  on public.gobee_promociones (fecha_inicio, fecha_fin) where pausada = false;
create index if not exists idx_gobee_promo_tipo on public.gobee_promociones (tipo);

-- 3. CONFIGURACIÓN BASE PERMANENTE (FILA ÚNICA) -------------------------------
create table if not exists public.gobee_promociones_config (
  id                            integer primary key default 1 check (id = 1),
  welcome_free_ride_enabled     boolean not null default true,
  welcome_free_ride_usd         numeric(10, 2) not null default 2.50,
  first_recharge_enabled        boolean not null default true,
  first_recharge_pct            numeric(6, 2) not null default 20,
  first_recharge_min_usd        numeric(10, 2) not null default 5,
  first_recharge_max_bonus_usd  numeric(10, 2) not null default 20,
  montos_recarga_usd            numeric(10, 2)[] not null default array[5, 10, 20, 30, 50]::numeric(10, 2)[],
  max_promo_per_trip_usd        numeric(10, 2) not null default 3,
  updated_by                    uuid,
  updated_at                    timestamptz not null default now()
);

-- 4. updated_at automático ----------------------------------------------------
create or replace function public.gobee_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_gobee_notif_updated on public.gobee_notificaciones;
create trigger trg_gobee_notif_updated before update on public.gobee_notificaciones
  for each row execute function public.gobee_touch_updated_at();

drop trigger if exists trg_gobee_promo_updated on public.gobee_promociones;
create trigger trg_gobee_promo_updated before update on public.gobee_promociones
  for each row execute function public.gobee_touch_updated_at();

drop trigger if exists trg_gobee_promo_cfg_updated on public.gobee_promociones_config;
create trigger trg_gobee_promo_cfg_updated before update on public.gobee_promociones_config
  for each row execute function public.gobee_touch_updated_at();

-- 5. RLS: sin políticas públicas (solo service_role desde el servidor) ---------
alter table public.gobee_notificaciones     enable row level security;
alter table public.gobee_promociones        enable row level security;
alter table public.gobee_promociones_config enable row level security;

revoke all on public.gobee_notificaciones     from anon, authenticated;
revoke all on public.gobee_promociones        from anon, authenticated;
revoke all on public.gobee_promociones_config from anon, authenticated;

-- 6. MIGRACIÓN DE DATOS EXISTENTES DESDE EL JSON ------------------------------
-- Fechas 'YYYY-MM-DDTHH:mm' sin zona se interpretan como hora de Ecuador (-05:00).
create or replace function public.gobee_parse_ec_datetime(val text)
returns timestamptz language sql immutable as $$
  select case
    when val is null or val = '' then now()
    when val ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then (val || ':00-05:00')::timestamptz
    when val ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$' then (val || '-05:00')::timestamptz
    else val::timestamptz
  end;
$$;

insert into public.gobee_notificaciones (
  id, titulo, mensaje, audiencia, fecha_inicio, fecha_fin, alcance_zona, pais, provincia, ciudad,
  bono_recarga_min_usd, bono_regalo_usd, pausada, created_at
)
select
  n->>'id',
  n->>'titulo',
  n->>'mensaje',
  coalesce(n->>'audiencia', 'ambos'),
  public.gobee_parse_ec_datetime(n->>'fechaInicio'),
  greatest(public.gobee_parse_ec_datetime(n->>'fechaFin'), public.gobee_parse_ec_datetime(n->>'fechaInicio') + interval '1 minute'),
  coalesce(n->>'alcanceZona', 'todos'),
  coalesce(n->>'pais', 'Ecuador'),
  coalesce(n->>'provincia', ''),
  coalesce(n->>'ciudad', ''),
  nullif(n->>'bonoRecargaMinUSD', '')::numeric,
  nullif(n->>'bonoRegaloUSD', '')::numeric,
  coalesce((n->>'pausada')::boolean, false),
  coalesce(nullif(n->>'createdAt', '')::timestamptz, now())
from public.parametros_globales p,
     jsonb_array_elements(coalesce(p.indirectos_default->'gobee_scheduled_notifications', '[]'::jsonb)) n
where p.id = 1 and n->>'id' is not null
on conflict (id) do nothing;

insert into public.gobee_promociones (
  id, codigo, titulo, descripcion, tipo, reward_mode, valor_porcentaje, valor_fijo_usd,
  recarga_minima_usd, tope_maximo_bono_usd, override_montos_usd, fecha_inicio, fecha_fin, prioridad,
  alcance_zona, pais, provincia, ciudad, auto_notify_pasajeros, linked_notification_id, pausada, created_at
)
select
  pr->>'id',
  coalesce(pr->>'codigo', pr->>'id'),
  pr->>'titulo',
  pr->>'descripcion',
  pr->>'tipo',
  coalesce(pr->>'rewardMode', 'PORCENTAJE'),
  nullif(pr->>'valorPorcentaje', '')::numeric,
  nullif(pr->>'valorFijoUSD', '')::numeric,
  coalesce(nullif(pr->>'recargaMinimaUSD', '')::numeric, 0),
  nullif(pr->>'topeMaximoBonoUSD', '')::numeric,
  case when jsonb_typeof(pr->'overrideRechargeAmountsUSD') = 'array'
       then array(select jsonb_array_elements_text(pr->'overrideRechargeAmountsUSD')::numeric)
       else null end,
  public.gobee_parse_ec_datetime(pr->>'fechaInicio'),
  greatest(public.gobee_parse_ec_datetime(pr->>'fechaFin'), public.gobee_parse_ec_datetime(pr->>'fechaInicio') + interval '1 minute'),
  coalesce(nullif(pr->>'prioridad', '')::integer, 15),
  coalesce(pr->>'alcanceZona', 'todos'),
  coalesce(pr->>'pais', 'Ecuador'),
  coalesce(pr->>'provincia', ''),
  coalesce(pr->>'ciudad', ''),
  coalesce((pr->>'autoNotifyPassengers')::boolean, false),
  pr->>'linkedNotificationId',
  coalesce((pr->>'pausada')::boolean, false),
  coalesce(nullif(pr->>'createdAt', '')::timestamptz, now())
from public.parametros_globales p,
     jsonb_array_elements(coalesce(p.indirectos_default->'gobee_scheduled_promotions', '[]'::jsonb)) pr
where p.id = 1 and pr->>'id' is not null and pr->>'tipo' is not null
on conflict (id) do nothing;

insert into public.gobee_promociones_config (
  id, welcome_free_ride_enabled, welcome_free_ride_usd, first_recharge_enabled, first_recharge_pct,
  first_recharge_min_usd, first_recharge_max_bonus_usd, montos_recarga_usd, max_promo_per_trip_usd
)
select
  1,
  coalesce((c->>'welcomeFreeRideEnabled')::boolean, true),
  coalesce(nullif(c->>'welcomeFreeRideUSD', '')::numeric, 2.50),
  coalesce((c->>'firstRechargeBonusEnabled')::boolean, true),
  coalesce(nullif(c->>'firstRechargeBonusPct', '')::numeric, 20),
  coalesce(nullif(c->>'firstRechargeMinUSD', '')::numeric, 5),
  coalesce(nullif(c->>'firstRechargeMaxBonusUSD', '')::numeric, 20),
  case when jsonb_typeof(c->'rechargeAmountsUSD') = 'array'
       then array(select jsonb_array_elements_text(c->'rechargeAmountsUSD')::numeric)
       else array[5, 10, 20, 30, 50]::numeric[] end,
  coalesce(nullif(c->>'maxPromoPerTripUSD', '')::numeric, 3)
from public.parametros_globales p
left join lateral (select p.indirectos_default->'gobee_promotions_config' as c) x on true
where p.id = 1
on conflict (id) do nothing;

-- Garantizar la fila de configuración aunque no existiera JSON previo
insert into public.gobee_promociones_config (id) values (1) on conflict (id) do nothing;

-- 7. Liberar las claves migradas del JSON compartido (opcional, ejecutar luego
--    de verificar que el panel /admin/fletes lee correctamente las tablas):
-- update public.parametros_globales
--   set indirectos_default = indirectos_default
--       - 'gobee_scheduled_notifications' - 'gobee_scheduled_promotions' - 'gobee_promotions_config'
--   where id = 1;
