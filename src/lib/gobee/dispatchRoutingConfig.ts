export interface GobeeDispatchRoutingConfig {
  urbanDispatchRadiusKm: number;
  freightDispatchRadiusKm: number;
  maxIntermediateStops: number;
  stopExtraFeeUSD: number;
  stopFreeWaitMinutes: number;
  stopExtraMinuteUSD: number;
  detourFreeTolerancePct: number;
  detourFreeToleranceMeters: number;
  detourExtraKmRateUSD: number;
  updatedAt?: string;
}

export const DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG: GobeeDispatchRoutingConfig = {
  urbanDispatchRadiusKm: 15,
  freightDispatchRadiusKm: 45,
  maxIntermediateStops: 2,
  stopExtraFeeUSD: 0.40,
  stopFreeWaitMinutes: 3,
  stopExtraMinuteUSD: 0.15,
  detourFreeTolerancePct: 20,
  detourFreeToleranceMeters: 700,
  detourExtraKmRateUSD: 0.45,
};

function clampNum(val: unknown, fallback: number, min: number, max: number, decimals = 2): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(max, Math.max(min, n));
  return Number(clamped.toFixed(decimals));
}

export function sanitizeGobeeDispatchRoutingConfig(
  raw?: Partial<GobeeDispatchRoutingConfig> | null
): GobeeDispatchRoutingConfig {
  const src = raw || {};
  return {
    urbanDispatchRadiusKm: clampNum(
      src.urbanDispatchRadiusKm,
      DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.urbanDispatchRadiusKm,
      1,
      120,
      1
    ),
    freightDispatchRadiusKm: clampNum(
      src.freightDispatchRadiusKm,
      DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.freightDispatchRadiusKm,
      5,
      300,
      1
    ),
    maxIntermediateStops: Math.round(
      clampNum(
        src.maxIntermediateStops,
        DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.maxIntermediateStops,
        0,
        5,
        0
      )
    ),
    stopExtraFeeUSD: clampNum(
      src.stopExtraFeeUSD,
      DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopExtraFeeUSD,
      0,
      20,
      2
    ),
    stopFreeWaitMinutes: Math.round(
      clampNum(
        src.stopFreeWaitMinutes,
        DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopFreeWaitMinutes,
        0,
        15,
        0
      )
    ),
    stopExtraMinuteUSD: clampNum(
      src.stopExtraMinuteUSD,
      DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopExtraMinuteUSD,
      0,
      5,
      2
    ),
    detourFreeTolerancePct: clampNum(
      src.detourFreeTolerancePct,
      DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourFreeTolerancePct,
      0,
      100,
      1
    ),
    detourFreeToleranceMeters: Math.round(
      clampNum(
        src.detourFreeToleranceMeters,
        DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourFreeToleranceMeters,
        0,
        5000,
        0
      )
    ),
    detourExtraKmRateUSD: clampNum(
      src.detourExtraKmRateUSD,
      DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourExtraKmRateUSD,
      0,
      10,
      2
    ),
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
  };
}

export type GobeeTripStopStatus = 'pending' | 'accepted' | 'rejected' | 'completed';

export interface GobeeTripStop {
  id: string;
  address: string;
  lat: number;
  lng: number;
  note?: string;
  addedMidTrip?: boolean;
  status?: GobeeTripStopStatus;
  extraFeeUSD?: number;
  requestedAt?: string;
}

export type GobeeDetourReason =
  | 'accidente_vial'
  | 'via_cerrada'
  | 'desvio_policial'
  | 'derrumbe_clima'
  | 'trafico_extremo'
  | 'solicitud_pasajero';

export const DETOUR_REASON_LABELS: Record<GobeeDetourReason, string> = {
  accidente_vial: 'Accidente vial en ruta',
  via_cerrada: 'Vía cerrada / trabajos',
  desvio_policial: 'Desvío policial / tránsito',
  derrumbe_clima: 'Derrumbe o clima severo',
  trafico_extremo: 'Congestión / bloqueo total',
  solicitud_pasajero: 'Cambio solicitado por pasajero',
};

export interface GobeeDetourProposal {
  id: string;
  reason: GobeeDetourReason;
  reasonLabel: string;
  notes?: string;
  originalKm: number;
  extraKm: number;
  billableExtraKm: number;
  withinFreeTolerance: boolean;
  extraFeeUSD: number;
  originalFareUSD: number;
  proposedTotalUSD: number;
  status: 'pending' | 'accepted' | 'rejected';
  reportedByDriver?: string;
  driverLat?: number;
  driverLng?: number;
  reportedAt: string;
  respondedAt?: string;
}

export interface GobeeTripAdjustmentsRecord {
  codigoAcceso: string;
  paradas: GobeeTripStop[];
  detourProposal: GobeeDetourProposal | null;
  updatedAt: string;
}

export function calculateDetourFairAdjustment(params: {
  originalKm: number;
  extraKm: number;
  originalFareUSD: number;
  config?: GobeeDispatchRoutingConfig;
}): {
  freeAllowanceKm: number;
  billableExtraKm: number;
  withinFreeTolerance: boolean;
  extraFeeUSD: number;
  proposedTotalUSD: number;
} {
  const cfg = params.config || DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG;
  const origKm = Math.max(0.2, Number(params.originalKm) || 0.2);
  const extraKm = Math.max(0, Number(params.extraKm) || 0);
  const origFare = Math.max(0, Number(params.originalFareUSD) || 0);

  const freeByPctKm = origKm * (cfg.detourFreeTolerancePct / 100);
  const freeByMetersKm = cfg.detourFreeToleranceMeters / 1000;
  const freeThresholdKm = Math.max(freeByPctKm, freeByMetersKm);
  const freeAllowanceKm = Number(freeThresholdKm.toFixed(2));

  const withinFreeTolerance = extraKm <= freeThresholdKm;
  if (withinFreeTolerance) {
    return {
      freeAllowanceKm,
      billableExtraKm: 0,
      withinFreeTolerance: true,
      extraFeeUSD: 0,
      proposedTotalUSD: Number(origFare.toFixed(2)),
    };
  }

  const billableExtraKm = Number(Math.max(0, extraKm - freeThresholdKm).toFixed(2));
  const extraFeeUSD = Number((billableExtraKm * cfg.detourExtraKmRateUSD).toFixed(2));
  const proposedTotalUSD = Number((origFare + extraFeeUSD).toFixed(2));

  return {
    freeAllowanceKm,
    billableExtraKm,
    withinFreeTolerance: false,
    extraFeeUSD,
    proposedTotalUSD,
  };
}
