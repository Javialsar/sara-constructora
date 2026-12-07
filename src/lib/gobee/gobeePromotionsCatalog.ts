// ============================================================================
// MOTOR PURO DE PROMOCIONES DINÁMICAS POR FECHAS — SARA-VIAJES (GOBEE)
// Regla Next.js 16 Turbopack: archivo libre de 'use server' para exportar
// constantes, tipos y funciones determinísticas síncronas.
// ============================================================================

import {
  computeNotificationExecutionStatus,
  doesNotificationMatchUserZone,
  type GobeeExecutionStatus,
  type GobeeZoneScope,
} from './ecuadorGeoCatalog';

export type GobeePromotionType =
  | 'PORCENTAJE_PRIMERA_RECARGA' // Ej. 20% base o 30% campaña fechas en la 1ra recarga histórica
  | 'BONO_RECARGA_GENERAL'       // Ej. % adicional o +$ USD fijo en recargas subsiguientes
  | 'PRIMER_VIAJE_REGISTRO';     // Ej. $2.50 base o $3.50 campaña lanzamiento al crear cuenta

export type GobeeRewardMode = 'PORCENTAJE' | 'MONTO_FIJO_USD';

export const DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD = [5, 10, 20, 30, 50] as const;

export interface GobeeBasePromotionsConfig {
  welcomeFreeRideEnabled: boolean;
  welcomeFreeRideUSD: number;
  firstRechargeBonusEnabled: boolean;
  firstRechargeBonusPct: number;
  firstRechargeMinUSD: number;
  firstRechargeMaxBonusUSD: number;
  rechargeAmountsUSD: number[];
  maxPromoPerTripUSD: number;
  updatedAt: string;
}

export interface GobeeScheduledPromotion {
  id: string;
  codigo: string;
  titulo: string;
  descripcion: string;
  tipo: GobeePromotionType;
  rewardMode: GobeeRewardMode;
  valorPorcentaje?: number;
  valorFijoUSD?: number;
  recargaMinimaUSD: number;
  topeMaximoBonoUSD?: number;
  overrideRechargeAmountsUSD?: number[];
  fechaInicio: string; // YYYY-MM-DDTHH:mm
  fechaFin: string;    // YYYY-MM-DDTHH:mm
  prioridad: number;
  alcanceZona: GobeeZoneScope;
  pais: string;
  provincia: string;
  ciudad: string;
  autoNotifyPassengers: boolean;
  linkedNotificationId?: string;
  pausada: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EffectiveGobeePromotionsSnapshot {
  rechargeAmountsUSD: number[];
  amountsSourceLabel: string;
  welcomeFreeRideEnabled: boolean;
  welcomeFreeRideUSD: number;
  welcomeCampaignTitle: string;
  firstRechargeEnabled: boolean;
  firstRechargePct: number;
  firstRechargeMinUSD: number;
  firstRechargeMaxBonusUSD: number;
  firstRechargeCampaignTitle: string;
  firstRechargeEndsAt?: string;
  activeGeneralReloadPromo: GobeeScheduledPromotion | null;
  maxPromoPerTripUSD: number;
}

export const DEFAULT_GOBEE_BASE_PROMOS_CONFIG: GobeeBasePromotionsConfig = {
  welcomeFreeRideEnabled: true,
  welcomeFreeRideUSD: 2.5,
  firstRechargeBonusEnabled: true,
  firstRechargeBonusPct: 20,
  firstRechargeMinUSD: 5,
  firstRechargeMaxBonusUSD: 20,
  rechargeAmountsUSD: [5, 10, 20, 30, 50],
  maxPromoPerTripUSD: 3.0,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export function sanitizeRechargeAmountsList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD];
  const valid = Array.from(
    new Set(
      raw
        .map((n) => +(Number(n) || 0).toFixed(2))
        .filter((n) => Number.isFinite(n) && n >= 2 && n <= 500)
    )
  ).sort((a, b) => a - b);

  return valid.length > 0 ? valid.slice(0, 8) : [...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD];
}

export function computePromotionExecutionStatus(
  promo: Pick<GobeeScheduledPromotion, 'fechaInicio' | 'fechaFin' | 'pausada'>,
  now: Date = new Date()
): GobeeExecutionStatus {
  return computeNotificationExecutionStatus(promo, now);
}

function zoneRank(scope: GobeeZoneScope): number {
  if (scope === 'ciudad') return 4;
  if (scope === 'provincia') return 3;
  if (scope === 'pais') return 2;
  return 1;
}

function benefitRank(p: GobeeScheduledPromotion): number {
  return p.rewardMode === 'PORCENTAJE' ? Number(p.valorPorcentaje || 0) : Number(p.valorFijoUSD || 0);
}

function sortCompetingPromos(list: GobeeScheduledPromotion[]): GobeeScheduledPromotion[] {
  return [...list].sort((a, b) => {
    const zDiff = zoneRank(b.alcanceZona) - zoneRank(a.alcanceZona);
    if (zDiff !== 0) return zDiff;
    const prioDiff = (b.prioridad || 10) - (a.prioridad || 10);
    if (prioDiff !== 0) return prioDiff;
    const benDiff = benefitRank(b) - benefitRank(a);
    if (benDiff !== 0) return benDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

/**
 * Resuelve de forma determinística los beneficios vigentes en este instante exacto,
 * aplicando campañas programadas cuando `fechaInicio <= ahora <= fechaFin` y revirtiendo
 * automáticamente a la Regla Base cuando expiran.
 */
export function resolveEffectiveGobeePromotions(
  baseConfig: GobeeBasePromotionsConfig | null | undefined,
  scheduledPromos: GobeeScheduledPromotion[] | null | undefined,
  context?: {
    now?: Date;
    pais?: string;
    provincia?: string;
    ciudad?: string;
  }
): EffectiveGobeePromotionsSnapshot {
  const base: GobeeBasePromotionsConfig = {
    ...DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
    ...(baseConfig || {}),
    rechargeAmountsUSD: sanitizeRechargeAmountsList(baseConfig?.rechargeAmountsUSD),
  };

  const now = context?.now || new Date();
  const activePromos = (Array.isArray(scheduledPromos) ? scheduledPromos : []).filter((p) => {
    if (computePromotionExecutionStatus(p, now) !== 'en_ejecucion') return false;
    return doesNotificationMatchUserZone(p, {
      pais: context?.pais || 'Ecuador',
      provincia: context?.provincia,
      ciudad: context?.ciudad,
    });
  });

  const welcomeMatches = sortCompetingPromos(
    activePromos.filter((p) => p.tipo === 'PRIMER_VIAJE_REGISTRO')
  );
  const firstRechargeMatches = sortCompetingPromos(
    activePromos.filter((p) => p.tipo === 'PORCENTAJE_PRIMERA_RECARGA')
  );
  const generalMatches = sortCompetingPromos(
    activePromos.filter((p) => p.tipo === 'BONO_RECARGA_GENERAL')
  );

  // Botonera de montos: si alguna campaña activa define overrideRechargeAmountsUSD, gana la de mayor prioridad
  const amountOverridePromo = sortCompetingPromos(
    activePromos.filter(
      (p) => Array.isArray(p.overrideRechargeAmountsUSD) && p.overrideRechargeAmountsUSD.length > 0
    )
  )[0];

  const rechargeAmountsUSD = amountOverridePromo?.overrideRechargeAmountsUSD
    ? sanitizeRechargeAmountsList(amountOverridePromo.overrideRechargeAmountsUSD)
    : base.rechargeAmountsUSD;

  const topWelcome = welcomeMatches[0];
  const topFirstRecharge = firstRechargeMatches[0];
  const topGeneral = generalMatches[0] || null;

  return {
    rechargeAmountsUSD,
    amountsSourceLabel: amountOverridePromo
      ? `Campaña activa: ${amountOverridePromo.titulo}`
      : 'Configuración Base Permanente',
    welcomeFreeRideEnabled: topWelcome ? true : base.welcomeFreeRideEnabled,
    welcomeFreeRideUSD: topWelcome
      ? Math.max(0, +(Number(topWelcome.valorFijoUSD ?? base.welcomeFreeRideUSD) || 0).toFixed(2))
      : base.welcomeFreeRideEnabled
        ? base.welcomeFreeRideUSD
        : 0,
    welcomeCampaignTitle: topWelcome
      ? topWelcome.titulo
      : 'Bono de Bienvenida · 1er Viaje Gratis',
    firstRechargeEnabled: topFirstRecharge ? true : base.firstRechargeBonusEnabled,
    firstRechargePct: topFirstRecharge
      ? Math.max(0, +(Number(topFirstRecharge.valorPorcentaje ?? base.firstRechargeBonusPct) || 0).toFixed(2))
      : base.firstRechargeBonusEnabled
        ? base.firstRechargeBonusPct
        : 0,
    firstRechargeMinUSD: topFirstRecharge
      ? Math.max(2, Number(topFirstRecharge.recargaMinimaUSD || base.firstRechargeMinUSD))
      : base.firstRechargeMinUSD,
    firstRechargeMaxBonusUSD: topFirstRecharge?.topeMaximoBonoUSD
      ? Number(topFirstRecharge.topeMaximoBonoUSD)
      : base.firstRechargeMaxBonusUSD,
    firstRechargeCampaignTitle: topFirstRecharge
      ? topFirstRecharge.titulo
      : `Bono Primera Recarga (+${base.firstRechargeBonusPct}%)`,
    firstRechargeEndsAt: topFirstRecharge?.fechaFin,
    activeGeneralReloadPromo: topGeneral,
    maxPromoPerTripUSD: base.maxPromoPerTripUSD || 3.0,
  };
}

/**
 * Calcula el bono exacto en USD para un monto seleccionado dado si el pasajero
 * está en su primera recarga o en recargas subsiguientes.
 */
export function calculateBonusForRechargeAmount(params: {
  amountUSD: number;
  isFirstRecharge: boolean;
  effective: EffectiveGobeePromotionsSnapshot;
}): {
  bonusUSD: number;
  label: string;
  appliedRuleTitle: string;
  isFirstRechargeRule: boolean;
} {
  const amt = +(Number(params.amountUSD) || 0).toFixed(2);
  const { effective, isFirstRecharge } = params;

  if (
    isFirstRecharge &&
    effective.firstRechargeEnabled &&
    effective.firstRechargePct > 0 &&
    amt >= effective.firstRechargeMinUSD
  ) {
    const rawBonus = +(amt * (effective.firstRechargePct / 100)).toFixed(2);
    const capped = +Math.min(rawBonus, effective.firstRechargeMaxBonusUSD || 50).toFixed(2);
    return {
      bonusUSD: capped,
      label: `+$${capped.toFixed(2)} (${effective.firstRechargePct}%)`,
      appliedRuleTitle: effective.firstRechargeCampaignTitle,
      isFirstRechargeRule: true,
    };
  }

  const gen = effective.activeGeneralReloadPromo;
  if (gen && amt >= (gen.recargaMinimaUSD || 0)) {
    if (gen.rewardMode === 'PORCENTAJE' && (gen.valorPorcentaje || 0) > 0) {
      const rawBonus = +(amt * ((gen.valorPorcentaje || 0) / 100)).toFixed(2);
      const capped = +Math.min(rawBonus, gen.topeMaximoBonoUSD || 50).toFixed(2);
      return {
        bonusUSD: capped,
        label: `+$${capped.toFixed(2)} (${gen.valorPorcentaje}%)`,
        appliedRuleTitle: gen.titulo,
        isFirstRechargeRule: false,
      };
    }
    if (gen.rewardMode === 'MONTO_FIJO_USD' && (gen.valorFijoUSD || 0) > 0) {
      const fixed = +(gen.valorFijoUSD || 0).toFixed(2);
      return {
        bonusUSD: fixed,
        label: `+$${fixed.toFixed(2)} gratis`,
        appliedRuleTitle: gen.titulo,
        isFirstRechargeRule: false,
      };
    }
  }

  return {
    bonusUSD: 0,
    label: '',
    appliedRuleTitle: '',
    isFirstRechargeRule: false,
  };
}

/**
 * Semáforo matemático de auto-sustentabilidad financiera frente a la comisión promedio de conductores.
 */
export function computeMarginSustainabilitySemaphore(
  bonusPct: number,
  avgDriverCommissionPct = 13.5
): {
  selfFunded: boolean;
  netCashMarginPct: number;
  maxSelfFundedPct: number;
  message: string;
} {
  const c = Math.min(0.9, Math.max(0.05, avgDriverCommissionPct / 100));
  const beta = Math.max(0, bonusPct / 100);
  const maxSelfFundedPct = +((c / (1 - c)) * 100).toFixed(1);
  const driverPayoutRatio = (1 - c) * (1 + beta);
  const netCashMarginPct = +((1 - driverPayoutRatio) * 100).toFixed(2);
  const selfFunded = netCashMarginPct >= -0.001;

  return {
    selfFunded,
    netCashMarginPct,
    maxSelfFundedPct,
    message: selfFunded
      ? `Auto-sustentable: deja +${netCashMarginPct.toFixed(1)}% de margen neto positivo en custodia bancaria (umbral máx. auto-financiado: ${maxSelfFundedPct}%).`
      : `Inversión CAC: supera el umbral auto-financiado (${maxSelfFundedPct}%) y requiere ${Math.abs(netCashMarginPct).toFixed(1)}% de subsidio promocional.`,
  };
}
