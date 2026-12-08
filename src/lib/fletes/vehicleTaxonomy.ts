/**
 * Taxonomía Canónica de Vehículos GoBee / SARA-FLETES (Ecuador — Normativa ANT / MTOP)
 * Fuente única de verdad para:
 * - Registro del conductor (/modulos/fletes/auth + /api/auth/register-fletes)
 * - Compatibilidad de modalidades (Moto prohibida en Viajes; exclusiva para Mandaditos y Renta)
 * - Filtrado inteligente en el Radar (/api/fletes/dispatch)
 */

export type DriverVehicleCategory =
  | 'MOTO'
  | 'MOTO_TERMICA'
  | 'AUTO_SEDAN'
  | 'AUTO_PREMIUM'
  | 'MINIVAN_PASS'
  | 'PICKUP_1T'
  | 'FURGON_3T'
  | 'CAMION_5T'
  | 'CAMION_10T'
  | 'VOLQUETA_V3A'
  | 'TRACTO_3S3';

export type GobeeModalidadKey = 'viajes' | 'mandaditos' | 'fletes' | 'renta';

export interface DriverVehicleSpec {
  id: DriverVehicleCategory;
  label: string;
  licenciaAnt: string;
  verticalTariffName: string;
  allowedModalidades: GobeeModalidadKey[];
  compatibleRequestVehicleIds: string[];
}

export const DRIVER_VEHICLE_CATALOG: DriverVehicleSpec[] = [
  {
    id: 'AUTO_SEDAN',
    label: 'Auto Sedán (4 pasajeros)',
    licenciaAnt: 'Tipo B / C',
    verticalTariffName: 'GoBee Go Auto',
    allowedModalidades: ['viajes', 'mandaditos', 'renta'],
    compatibleRequestVehicleIds: ['AUTO_SEDAN', 'DELIVERY_AUTO', 'RENTA_AUTO'],
  },
  {
    id: 'AUTO_PREMIUM',
    label: 'Confort Plus / SUV (4 pasajeros)',
    licenciaAnt: 'Tipo B / C',
    verticalTariffName: 'GoBee XL',
    allowedModalidades: ['viajes', 'mandaditos', 'renta'],
    compatibleRequestVehicleIds: ['AUTO_PREMIUM', 'AUTO_SEDAN', 'DELIVERY_AUTO', 'RENTA_SUV'],
  },
  {
    id: 'MINIVAN_PASS',
    label: 'Minivan / Familiar (6 a 8 pasajeros)',
    licenciaAnt: 'Tipo B / C',
    verticalTariffName: 'GoBee XL',
    allowedModalidades: ['viajes', 'mandaditos', 'renta'],
    compatibleRequestVehicleIds: ['MINIVAN_PASS', 'AUTO_PREMIUM', 'DELIVERY_AUTO', 'RENTA_SUV'],
  },
  {
    id: 'MOTO',
    label: 'Motocicleta (Mandaditos y Envíos)',
    licenciaAnt: 'Tipo A',
    verticalTariffName: 'GoBee Express',
    allowedModalidades: ['mandaditos', 'renta'],
    compatibleRequestVehicleIds: ['DELIVERY_MOTO', 'MOTO', 'RENTA_MOTO'],
  },
  {
    id: 'MOTO_TERMICA',
    label: 'Moto con Cajón Térmico (Comida / Express)',
    licenciaAnt: 'Tipo A',
    verticalTariffName: 'GoBee Express',
    allowedModalidades: ['mandaditos'],
    compatibleRequestVehicleIds: ['DELIVERY_MOTO_TERMICA', 'DELIVERY_MOTO', 'MOTO'],
  },
  {
    id: 'PICKUP_1T',
    label: 'Camioneta Pickup 1.2 Ton',
    licenciaAnt: 'Tipo B / C',
    verticalTariffName: 'GoBee Cargo',
    allowedModalidades: ['mandaditos', 'fletes', 'renta'],
    compatibleRequestVehicleIds: ['PICKUP_1T', 'DELIVERY_PICKUP', 'RENTA_PICKUP'],
  },
  {
    id: 'FURGON_3T',
    label: 'Furgón / Camión 3.5 Ton',
    licenciaAnt: 'Tipo C',
    verticalTariffName: 'GoBee Cargo',
    allowedModalidades: ['fletes', 'renta'],
    compatibleRequestVehicleIds: ['FURGON_3T', 'PICKUP_1T'],
  },
  {
    id: 'CAMION_5T',
    label: 'Camión Pesado 5 - 8 Ton',
    licenciaAnt: 'Tipo C / E',
    verticalTariffName: 'Carga de Obra',
    allowedModalidades: ['fletes'],
    compatibleRequestVehicleIds: ['CAMION_5T', 'FURGON_3T'],
  },
  {
    id: 'CAMION_10T',
    label: 'Camión 10 - 15 Ton',
    licenciaAnt: 'Tipo E',
    verticalTariffName: 'Carga de Obra',
    allowedModalidades: ['fletes'],
    compatibleRequestVehicleIds: ['CAMION_10T', 'CAMION_5T'],
  },
  {
    id: 'VOLQUETA_V3A',
    label: 'Volqueta 14m³ (Obra Civil)',
    licenciaAnt: 'Tipo E',
    verticalTariffName: 'Carga de Obra',
    allowedModalidades: ['fletes'],
    compatibleRequestVehicleIds: ['VOLQUETA_V3A'],
  },
  {
    id: 'TRACTO_3S3',
    label: 'Tractocamión / Plataforma 3S3',
    licenciaAnt: 'Tipo E',
    verticalTariffName: 'Carga de Obra',
    allowedModalidades: ['fletes'],
    compatibleRequestVehicleIds: ['TRACTO_3S3'],
  },
];

export function getDriverVehicleSpec(category?: string | null): DriverVehicleSpec {
  const clean = String(category || '').trim().toUpperCase();
  return (
    DRIVER_VEHICLE_CATALOG.find((v) => v.id === clean) ||
    DRIVER_VEHICLE_CATALOG[0]
  );
}

export function getAllowedModalidadesForVehicle(category?: string | null): GobeeModalidadKey[] {
  return getDriverVehicleSpec(category).allowedModalidades;
}

export function isRequestCompatibleWithDriver(params: {
  driverVehicleCategory?: string | null;
  driverEnabledServices?: string[] | null;
  requestModalidad?: string | null;
  requestVehicleId?: string | null;
}): boolean {
  const { driverVehicleCategory, driverEnabledServices, requestModalidad, requestVehicleId } = params;

  // Si el conductor aún no tiene vehicle_category migrado (legacy), no bloquearlo por compatibilidad
  if (!driverVehicleCategory) return true;

  const spec = getDriverVehicleSpec(driverVehicleCategory);
  const reqMod = String(requestModalidad || '').trim().toLowerCase() as GobeeModalidadKey;
  const reqVeh = String(requestVehicleId || '').trim().toUpperCase();

  // Regla estricta: una Moto jamás puede recibir viajes de pasajeros
  if ((spec.id === 'MOTO' || spec.id === 'MOTO_TERMICA') && reqMod === 'viajes') {
    return false;
  }

  if (reqMod && ['viajes', 'mandaditos', 'fletes', 'renta'].includes(reqMod)) {
    if (!spec.allowedModalidades.includes(reqMod)) {
      return false;
    }
    if (Array.isArray(driverEnabledServices) && driverEnabledServices.length > 0) {
      const normalized = driverEnabledServices.map((s) => String(s).toLowerCase());
      if (!normalized.includes(reqMod)) {
        return false;
      }
    }
  }

  if (reqVeh && spec.compatibleRequestVehicleIds.length > 0) {
    return spec.compatibleRequestVehicleIds.includes(reqVeh);
  }

  return true;
}
