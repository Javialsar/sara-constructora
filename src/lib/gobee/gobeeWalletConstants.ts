// ============================================================================
// CONSTANTES Y TIPOS COMPARTIDOS — BILLETERA Y TESORERÍA GOBEE · GRUPO SARA
// Separado del módulo 'use server' para cumplimiento estricto de Next.js 16 Turbopack
// ============================================================================

export const WELCOME_FREE_RIDE_USD = 2.5;
export const MIN_DRIVER_WITHDRAWAL_USD = 5.0;

export interface EcosystemTreasuryBankInfo {
  holderName: string;
  ruc: string;
  bankName: string;
  accountType: string;
  accountNumber: string;
  email: string;
  phone: string;
}

export const TESORERIA_ECOSISTEMA_GRUPO_SARA: EcosystemTreasuryBankInfo = {
  holderName: 'GRUPO SARA HOLDING · TESORERÍA GOBEE',
  ruc: '1191784529001',
  bankName: 'Banco Pichincha',
  accountType: 'Cuenta Corriente Corporativa',
  accountNumber: '2100258941',
  email: 'tesoreria@gruposara.com.ec',
  phone: '+593 99 554 4332',
};

export interface GobeePromoCampaign {
  id: string;
  title: string;
  description: string;
  minRechargeUSD: number;
  bonusUSD: number;
  badge: string;
  active: boolean;
  createdAt: string;
}

export const DEFAULT_GOBEE_PROMOS: GobeePromoCampaign[] = [
  {
    id: 'PROMO_RECARGA_10_3',
    title: '🎁 Bono Recarga GoBee: +$3.00 Gratis',
    description:
      'Recarga $10.00 USD o más en tu Billetera GoBee y recibe automáticamente un viaje de regalo de hasta $3.00 USD.',
    minRechargeUSD: 10,
    bonusUSD: 3.0,
    badge: 'Recarga $10 → Recibe $13',
    active: true,
    createdAt: '2026-11-28T00:00:00.000Z',
  },
];
