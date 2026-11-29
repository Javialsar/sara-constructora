'use server';

// ============================================================================
// MOTOR FINTECH DE CUSTODIA CENTRAL Y DOBLE BOLSILLO — GOBEE · GRUPO SARA
// 1. Las recargas de Clientes llegan a las cuentas del Dueño del Ecosistema.
// 2. Al pagar un viaje con Billetera, se descuenta automáticamente al Cliente,
//    se asigna el viaje al Conductor, se resta la comisión y el neto incrementa
//    el Saldo de Retiro (100% retirable al banco) del Conductor.
// 3. La Billetera del Conductor separa estrictamente:
//    - saldoRecargasUSD (No retirable, exclusivo para cubrir comisiones en efectivo)
//    - saldoRetiroUSD   (Retirable a su banco o traspasable en 1 clic a Recargas)
// ============================================================================

import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase-server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';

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

export interface ClientWalletLedgerEntry {
  id: string;
  type: 'BONO_BIENVENIDA' | 'RECARGA_SALDO' | 'BONO_PROMO' | 'PAGO_VIAJE';
  title: string;
  amountUSD: number;
  pocket: 'recargas' | 'bono' | 'mixto';
  reference?: string;
  createdAt: string;
}

export interface ClientWalletRecord {
  userId: string;
  email: string;
  fullName: string;
  saldoRecargasUSD: number;
  saldoBonoUSD: number;
  welcomeBonusClaimed: boolean;
  movimientos: ClientWalletLedgerEntry[];
  updatedAt: string;
}

export interface DriverDualLedgerEntry {
  id: string;
  type:
    | 'INGRESO_VIAJE_BILLETERA'
    | 'DESCUENTO_COMISION_VIAJE'
    | 'RECARGA_COMISIONES'
    | 'TRASPASO_A_RECARGAS'
    | 'SOLICITUD_RETIRO'
    | 'RETIRO_RECHAZADO_REVERSO';
  title: string;
  amountUSD: number; // positivo o negativo
  pocket: 'retiro' | 'recargas';
  fleteId?: string;
  createdAt: string;
}

export interface DriverWithdrawalRequest {
  id: string;
  plate: string;
  driverName: string;
  amountUSD: number;
  bankName: string;
  accountType: string;
  accountNumber: string;
  holderName: string;
  holderId: string;
  phone: string;
  status: 'pending' | 'approved' | 'rejected';
  adminReference?: string;
  createdAt: string;
  resolvedAt?: string;
}

interface DriverRetiroState {
  plate: string;
  driverName: string;
  saldoRetiroUSD: number;
  movimientos: DriverDualLedgerEntry[];
  updatedAt: string;
}

interface GobeeFintechLedgerStore {
  processedKeys: Record<string, boolean>;
  clientWallets: Record<string, ClientWalletRecord>;
  driverRetiroWallets: Record<string, DriverRetiroState>;
  withdrawals: DriverWithdrawalRequest[];
  promos: GobeePromoCampaign[];
  totalClientRechargesUSD: number;
  totalEcosystemCommissionsUSD: number;
  totalDriverPayoutsApprovedUSD: number;
}

function emptyStore(): GobeeFintechLedgerStore {
  return {
    processedKeys: {},
    clientWallets: {},
    driverRetiroWallets: {},
    withdrawals: [],
    promos: DEFAULT_GOBEE_PROMOS,
    totalClientRechargesUSD: 0,
    totalEcosystemCommissionsUSD: 0,
    totalDriverPayoutsApprovedUSD: 0,
  };
}

async function readLedgerStore(): Promise<{
  store: GobeeFintechLedgerStore;
  rawIndirectos: Record<string, unknown>;
}> {
  const admin = await createSupabaseAdminClient();
  const { data } = await admin
    .from('parametros_globales')
    .select('indirectos_default')
    .eq('id', 1)
    .maybeSingle();

  const rawIndirectos = ((data?.indirectos_default as Record<string, unknown>) || {}) as Record<
    string,
    unknown
  >;
  const existing = rawIndirectos.gobee_fintech_ledger as Partial<GobeeFintechLedgerStore> | undefined;

  const base = emptyStore();
  const store: GobeeFintechLedgerStore = {
    processedKeys: existing?.processedKeys || {},
    clientWallets: existing?.clientWallets || {},
    driverRetiroWallets: existing?.driverRetiroWallets || {},
    withdrawals: Array.isArray(existing?.withdrawals) ? existing!.withdrawals : [],
    promos:
      Array.isArray(existing?.promos) && existing!.promos.length > 0
        ? existing!.promos
        : DEFAULT_GOBEE_PROMOS,
    totalClientRechargesUSD: Number(existing?.totalClientRechargesUSD || 0),
    totalEcosystemCommissionsUSD: Number(existing?.totalEcosystemCommissionsUSD || 0),
    totalDriverPayoutsApprovedUSD: Number(existing?.totalDriverPayoutsApprovedUSD || 0),
  };

  return { store, rawIndirectos };
}

async function writeLedgerStore(
  store: GobeeFintechLedgerStore,
  rawIndirectos: Record<string, unknown>
): Promise<void> {
  const admin = await createSupabaseAdminClient();
  await admin
    .from('parametros_globales')
    .update({
      indirectos_default: {
        ...rawIndirectos,
        gobee_fintech_ledger: store,
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', 1);
}

/**
 * Acredita por única vez el Bono de 1er Viaje Gratis ($2.50 USD) al registrarse un cliente.
 */
export async function grantWelcomeFreeRideBonusServerOnly(params: {
  userId: string;
  email: string;
  fullName: string;
}): Promise<void> {
  try {
    if (!params.userId) return;
    const { store, rawIndirectos } = await readLedgerStore();

    // Candado anti-abuso: 1 solo bono por userId o por correo electrónico
    const cleanEmail = (params.email || '').trim().toLowerCase();
    const alreadyByEmail = Object.values(store.clientWallets).some(
      (w) => w.welcomeBonusClaimed && w.email.toLowerCase() === cleanEmail && cleanEmail.length > 0
    );

    const current = store.clientWallets[params.userId];
    if (current?.welcomeBonusClaimed || alreadyByEmail) {
      return;
    }

    const now = new Date().toISOString();
    const entry: ClientWalletLedgerEntry = {
      id: `bono_welcome_${Date.now()}`,
      type: 'BONO_BIENVENIDA',
      title: '🎁 Bono de Bienvenida · 1er Viaje Gratis',
      amountUSD: WELCOME_FREE_RIDE_USD,
      pocket: 'bono',
      createdAt: now,
    };

    store.clientWallets[params.userId] = {
      userId: params.userId,
      email: cleanEmail,
      fullName: params.fullName || 'Cliente GoBee',
      saldoRecargasUSD: Number(current?.saldoRecargasUSD || 0),
      saldoBonoUSD: +(Number(current?.saldoBonoUSD || 0) + WELCOME_FREE_RIDE_USD).toFixed(2),
      welcomeBonusClaimed: true,
      movimientos: [entry, ...(current?.movimientos || [])].slice(0, 40),
      updatedAt: now,
    };

    await writeLedgerStore(store, rawIndirectos);

    // Emitir notificación personal a la campanita del nuevo cliente
    const admin = await createSupabaseAdminClient();
    await admin.from('notificaciones_globales').insert({
      destinatario_tipo: 'cliente_gobee',
      destinatario_id: params.userId,
      modulo_origen: 'gobee',
      titulo: '🎁 ¡Bienvenido a GoBee! Tienes tu 1er Viaje Gratis ($2.50)',
      mensaje:
        'Ya acreditamos $2.50 USD en tu Billetera GoBee para tu primer viaje o mandadito. Elige "Pagar con Billetera GoBee" al llegar a tu destino.',
      link: '/modulos/fletes',
      leido: false,
    });
  } catch (err) {
    console.warn('[GoBee Welcome Bonus warn]:', err);
  }
}

/**
 * Obtiene el estado completo de la Billetera Digital del Cliente autenticado y promociones activas.
 */
export async function getClientGobeeWalletAction(): Promise<{
  authenticated: boolean;
  userId?: string;
  fullName?: string;
  saldoRecargasUSD: number;
  saldoBonoUSD: number;
  totalDisponibleUSD: number;
  welcomeBonusClaimed: boolean;
  movimientos: ClientWalletLedgerEntry[];
  promos: GobeePromoCampaign[];
  treasuryBank: EcosystemTreasuryBankInfo;
}> {
  try {
    const serverSupabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    const { store, rawIndirectos } = await readLedgerStore();
    const activePromos = store.promos.filter((p) => p.active);

    if (!user) {
      return {
        authenticated: false,
        saldoRecargasUSD: 0,
        saldoBonoUSD: 0,
        totalDisponibleUSD: 0,
        welcomeBonusClaimed: false,
        movimientos: [],
        promos: activePromos,
        treasuryBank: TESORERIA_ECOSISTEMA_GRUPO_SARA,
      };
    }

    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    const fullName =
      String(meta.full_name || meta.nombre || '').trim() ||
      (user.email ? user.email.split('@')[0] : 'Cliente GoBee');

    let wallet = store.clientWallets[user.id];

    // Si es un usuario autenticado que aún no tenía billetera inicializada, crearla
    if (!wallet) {
      const now = new Date().toISOString();
      wallet = {
        userId: user.id,
        email: (user.email || '').toLowerCase(),
        fullName,
        saldoRecargasUSD: 0,
        saldoBonoUSD: WELCOME_FREE_RIDE_USD,
        welcomeBonusClaimed: true,
        movimientos: [
          {
            id: `bono_init_${Date.now()}`,
            type: 'BONO_BIENVENIDA',
            title: '🎁 Bono de Bienvenida · 1er Viaje Gratis',
            amountUSD: WELCOME_FREE_RIDE_USD,
            pocket: 'bono',
            createdAt: now,
          },
        ],
        updatedAt: now,
      };
      store.clientWallets[user.id] = wallet;
      await writeLedgerStore(store, rawIndirectos);
    }

    const totalDisponibleUSD = +(wallet.saldoRecargasUSD + wallet.saldoBonoUSD).toFixed(2);

    return {
      authenticated: true,
      userId: user.id,
      fullName: wallet.fullName || fullName,
      saldoRecargasUSD: wallet.saldoRecargasUSD,
      saldoBonoUSD: wallet.saldoBonoUSD,
      totalDisponibleUSD,
      welcomeBonusClaimed: wallet.welcomeBonusClaimed,
      movimientos: wallet.movimientos || [],
      promos: activePromos,
      treasuryBank: TESORERIA_ECOSISTEMA_GRUPO_SARA,
    };
  } catch (err) {
    console.error('[getClientGobeeWalletAction error]:', err);
    return {
      authenticated: false,
      saldoRecargasUSD: 0,
      saldoBonoUSD: 0,
      totalDisponibleUSD: 0,
      welcomeBonusClaimed: false,
      movimientos: [],
      promos: DEFAULT_GOBEE_PROMOS,
      treasuryBank: TESORERIA_ECOSISTEMA_GRUPO_SARA,
    };
  }
}

/**
 * Recarga de la Billetera del Cliente: el dinero ingresa a las cuentas del Dueño del Ecosistema
 * y acredita Saldo de Recargas + Bono Promocional si cumple la campaña activa (ej. $10 -> +$3).
 */
export async function rechargeClientGobeeWalletAction(input: {
  amountUSD: number;
  methodName: string;
  reference: string;
  promoId?: string;
  idempotencyKey?: string;
}): Promise<{
  success: boolean;
  saldoRecargasUSD: number;
  saldoBonoUSD: number;
  bonusGrantedUSD: number;
  error?: string;
}> {
  try {
    const serverSupabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        saldoRecargasUSD: 0,
        saldoBonoUSD: 0,
        bonusGrantedUSD: 0,
        error: 'Debes iniciar sesión en GoBee para recargar tu billetera.',
      };
    }

    const amount = +(Number(input.amountUSD) || 0).toFixed(2);
    if (amount < 2) {
      return {
        success: false,
        saldoRecargasUSD: 0,
        saldoBonoUSD: 0,
        bonusGrantedUSD: 0,
        error: 'El monto mínimo de recarga es de $2.00 USD.',
      };
    }

    const idemKey = input.idempotencyKey || `cli_rec_${user.id}_${input.reference || Date.now()}`;
    const { store, rawIndirectos } = await readLedgerStore();

    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    const fullName =
      String(meta.full_name || meta.nombre || '').trim() ||
      (user.email ? user.email.split('@')[0] : 'Cliente GoBee');

    const existingWallet = store.clientWallets[user.id] || {
      userId: user.id,
      email: (user.email || '').toLowerCase(),
      fullName,
      saldoRecargasUSD: 0,
      saldoBonoUSD: 0,
      welcomeBonusClaimed: false,
      movimientos: [],
      updatedAt: new Date().toISOString(),
    };

    if (store.processedKeys[idemKey]) {
      return {
        success: true,
        saldoRecargasUSD: existingWallet.saldoRecargasUSD,
        saldoBonoUSD: existingWallet.saldoBonoUSD,
        bonusGrantedUSD: 0,
      };
    }

    // Evaluar promoción aplicable (ej. Recarga >= $10 USD -> +$3.00 Bono)
    const activePromos = store.promos.filter((p) => p.active);
    const matchedPromo =
      (input.promoId ? activePromos.find((p) => p.id === input.promoId && amount >= p.minRechargeUSD) : null) ||
      activePromos
        .filter((p) => amount >= p.minRechargeUSD)
        .sort((a, b) => b.bonusUSD - a.bonusUSD)[0] ||
      null;

    const bonusUSD = matchedPromo ? +Number(matchedPromo.bonusUSD).toFixed(2) : 0;
    const now = new Date().toISOString();

    const newMovimientos: ClientWalletLedgerEntry[] = [
      {
        id: `rec_${Date.now()}`,
        type: 'RECARGA_SALDO',
        title: `Recarga GoBee (${input.methodName || 'Digital'})`,
        amountUSD: amount,
        pocket: 'recargas',
        reference: input.reference,
        createdAt: now,
      },
    ];

    if (bonusUSD > 0 && matchedPromo) {
      newMovimientos.unshift({
        id: `promo_${Date.now() + 1}`,
        type: 'BONO_PROMO',
        title: `${matchedPromo.title}`,
        amountUSD: bonusUSD,
        pocket: 'bono',
        reference: matchedPromo.id,
        createdAt: now,
      });
    }

    const updatedWallet: ClientWalletRecord = {
      ...existingWallet,
      saldoRecargasUSD: +(existingWallet.saldoRecargasUSD + amount).toFixed(2),
      saldoBonoUSD: +(existingWallet.saldoBonoUSD + bonusUSD).toFixed(2),
      movimientos: [...newMovimientos, ...existingWallet.movimientos].slice(0, 50),
      updatedAt: now,
    };

    store.processedKeys[idemKey] = true;
    store.clientWallets[user.id] = updatedWallet;
    store.totalClientRechargesUSD = +(store.totalClientRechargesUSD + amount).toFixed(2);

    await writeLedgerStore(store, rawIndirectos);

    return {
      success: true,
      saldoRecargasUSD: updatedWallet.saldoRecargasUSD,
      saldoBonoUSD: updatedWallet.saldoBonoUSD,
      bonusGrantedUSD: bonusUSD,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error al recargar billetera GoBee';
    return {
      success: false,
      saldoRecargasUSD: 0,
      saldoBonoUSD: 0,
      bonusGrantedUSD: 0,
      error: message,
    };
  }
}

/**
 * LIQUIDACIÓN AUTOMÁTICA DE VIAJE CON BILLETERA:
 * 1. Resta automáticamente el valor del viaje de la Billetera del Cliente (usando Bono elegible + Saldo de Recargas).
 * 2. Incrementa el Saldo de Retiro del Conductor asignándole el viaje y restando automáticamente el % de comisión.
 */
export async function payTripWithGobeeWalletAction(input: {
  fleteId: string;
  amountUSD: number;
  driverPlate: string;
  driverName: string;
  idempotencyKey?: string;
}): Promise<{
  success: boolean;
  reference: string;
  bonoUsadoUSD: number;
  recargaUsadaUSD: number;
  nuevoSaldoClienteTotalUSD: number;
  netoAcreditadoConductorUSD: number;
  comisionDescontadaUSD: number;
  error?: string;
}> {
  try {
    const serverSupabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        reference: '',
        bonoUsadoUSD: 0,
        recargaUsadaUSD: 0,
        nuevoSaldoClienteTotalUSD: 0,
        netoAcreditadoConductorUSD: 0,
        comisionDescontadaUSD: 0,
        error: 'Inicia sesión para pagar con tu Billetera GoBee.',
      };
    }

    const tripPrice = Math.max(0.5, +(Number(input.amountUSD) || 0).toFixed(2));
    const idemKey = input.idempotencyKey || `pay_trip_${input.fleteId}_${user.id}`;
    const { store, rawIndirectos } = await readLedgerStore();

    const wallet = store.clientWallets[user.id];
    if (!wallet) {
      return {
        success: false,
        reference: '',
        bonoUsadoUSD: 0,
        recargaUsadaUSD: 0,
        nuevoSaldoClienteTotalUSD: 0,
        netoAcreditadoConductorUSD: 0,
        comisionDescontadaUSD: 0,
        error: 'Saldo insuficiente en tu Billetera GoBee. Realiza una recarga rápida.',
      };
    }

    if (store.processedKeys[idemKey]) {
      return {
        success: true,
        reference: `GBW-${input.fleteId.slice(-6).toUpperCase()}`,
        bonoUsadoUSD: 0,
        recargaUsadaUSD: 0,
        nuevoSaldoClienteTotalUSD: +(wallet.saldoRecargasUSD + wallet.saldoBonoUSD).toFixed(2),
        netoAcreditadoConductorUSD: 0,
        comisionDescontadaUSD: 0,
      };
    }

    // Regla financiera: el bolsillo promocional cubre hasta $3.00 por viaje, el resto sale de Saldo de Recargas
    const maxPromoPerTrip = 3.0;
    const bonoUsado = +Math.min(wallet.saldoBonoUSD, tripPrice, maxPromoPerTrip).toFixed(2);
    const recargaNecesaria = +(tripPrice - bonoUsado).toFixed(2);

    if (wallet.saldoRecargasUSD + 0.001 < recargaNecesaria) {
      const faltante = +(recargaNecesaria - wallet.saldoRecargasUSD).toFixed(2);
      return {
        success: false,
        reference: '',
        bonoUsadoUSD: 0,
        recargaUsadaUSD: 0,
        nuevoSaldoClienteTotalUSD: +(wallet.saldoRecargasUSD + wallet.saldoBonoUSD).toFixed(2),
        netoAcreditadoConductorUSD: 0,
        comisionDescontadaUSD: 0,
        error: `Te faltan $${faltante.toFixed(2)} USD en tu Billetera GoBee para cubrir este servicio. Recarga ahora y aprovecha los bonos activos.`,
      };
    }

    // Consultar porcentaje de comisión del conductor según su plan en fletes_conductores
    const admin = await createSupabaseAdminClient();
    const cleanPlate = (input.driverPlate || 'GOBEE-GEN').trim().toUpperCase();
    let comisionPct = 20.0;

    try {
      const { data: cond } = await admin
        .from('fletes_conductores')
        .select('id, plan_id, fletes_planes(comision)')
        .eq('placa', cleanPlate)
        .limit(1)
        .maybeSingle();

      const planObj = Array.isArray(cond?.fletes_planes)
        ? cond.fletes_planes[0]
        : (cond?.fletes_planes as { comision?: number } | undefined);

      if (planObj?.comision) {
        comisionPct = Number(planObj.comision);
      }
    } catch {
      comisionPct = 20.0;
    }

    const comisionUSD = +(tripPrice * (comisionPct / 100)).toFixed(2);
    const netoConductorUSD = +(tripPrice - comisionUSD).toFixed(2);
    const now = new Date().toISOString();
    const reference = `GBW-${Date.now().toString().slice(-6)}`;

    // 1. Disminuir automáticamente la Billetera del Cliente
    wallet.saldoBonoUSD = +Math.max(0, wallet.saldoBonoUSD - bonoUsado).toFixed(2);
    wallet.saldoRecargasUSD = +Math.max(0, wallet.saldoRecargasUSD - recargaNecesaria).toFixed(2);
    const clientPayEntry: ClientWalletLedgerEntry = {
      id: `pay_${Date.now()}`,
      type: 'PAGO_VIAJE',
      title: `Viaje GoBee · ${input.driverName} (${cleanPlate})`,
      amountUSD: -tripPrice,
      pocket: bonoUsado > 0 && recargaNecesaria > 0 ? 'mixto' : bonoUsado > 0 ? 'bono' : 'recargas',
      reference,
      createdAt: now,
    };
    wallet.movimientos = [clientPayEntry, ...wallet.movimientos].slice(0, 50);
    wallet.updatedAt = now;

    // 2. Incrementar el Saldo de Retiro del Conductor (registrando valor bruto + resta de comisión)
    const driverState = store.driverRetiroWallets[cleanPlate] || {
      plate: cleanPlate,
      driverName: input.driverName || 'Socio Conductor',
      saldoRetiroUSD: 0,
      movimientos: [],
      updatedAt: now,
    };

    driverState.driverName = input.driverName || driverState.driverName;
    driverState.saldoRetiroUSD = +(driverState.saldoRetiroUSD + netoConductorUSD).toFixed(2);
    const newDriverEntries: DriverDualLedgerEntry[] = [
      {
        id: `drv_com_${Date.now() + 1}`,
        type: 'DESCUENTO_COMISION_VIAJE',
        title: `Comisión GoBee (${comisionPct}%) · Viaje ${reference}`,
        amountUSD: -comisionUSD,
        pocket: 'retiro',
        fleteId: input.fleteId,
        createdAt: now,
      },
      {
        id: `drv_inc_${Date.now()}`,
        type: 'INGRESO_VIAJE_BILLETERA',
        title: `Pago con Billetera Cliente · Viaje ${reference}`,
        amountUSD: tripPrice,
        pocket: 'retiro',
        fleteId: input.fleteId,
        createdAt: now,
      },
    ];
    driverState.movimientos = [...newDriverEntries, ...driverState.movimientos].slice(0, 60);
    driverState.updatedAt = now;

    store.driverRetiroWallets[cleanPlate] = driverState;
    store.clientWallets[user.id] = wallet;
    store.processedKeys[idemKey] = true;
    store.totalEcosystemCommissionsUSD = +(store.totalEcosystemCommissionsUSD + comisionUSD).toFixed(2);

    await writeLedgerStore(store, rawIndirectos);

    return {
      success: true,
      reference,
      bonoUsadoUSD: bonoUsado,
      recargaUsadaUSD: recargaNecesaria,
      nuevoSaldoClienteTotalUSD: +(wallet.saldoRecargasUSD + wallet.saldoBonoUSD).toFixed(2),
      netoAcreditadoConductorUSD: netoConductorUSD,
      comisionDescontadaUSD: comisionUSD,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error al procesar pago con Billetera GoBee';
    return {
      success: false,
      reference: '',
      bonoUsadoUSD: 0,
      recargaUsadaUSD: 0,
      nuevoSaldoClienteTotalUSD: 0,
      netoAcreditadoConductorUSD: 0,
      comisionDescontadaUSD: 0,
      error: message,
    };
  }
}

/**
 * Consulta la Billetera de Doble Bolsillo del Conductor:
 * - saldoRecargasUSD (desde fletes_conductores.saldo_billetera)
 * - saldoRetiroUSD   (ganancias por viajes pagados con Billetera, 100% retirables)
 */
export async function getDriverDualWalletAction(plate: string): Promise<{
  plate: string;
  saldoRecargasUSD: number;
  saldoRetiroUSD: number;
  movimientosRetiro: DriverDualLedgerEntry[];
  solicitudesRetiro: DriverWithdrawalRequest[];
}> {
  try {
    const cleanPlate = (plate || '').trim().toUpperCase();
    const [{ store }, admin] = await Promise.all([readLedgerStore(), createSupabaseAdminClient()]);

    let saldoRecargasUSD = 0;
    if (cleanPlate) {
      const { data: cond } = await admin
        .from('fletes_conductores')
        .select('saldo_billetera')
        .eq('placa', cleanPlate)
        .limit(1)
        .maybeSingle();
      saldoRecargasUSD = cond ? Number(cond.saldo_billetera || 0) : 0;
    }

    const retiroState = store.driverRetiroWallets[cleanPlate];
    const driverWithdrawals = store.withdrawals.filter((w) => w.plate === cleanPlate);

    return {
      plate: cleanPlate,
      saldoRecargasUSD: +saldoRecargasUSD.toFixed(2),
      saldoRetiroUSD: +(retiroState?.saldoRetiroUSD || 0).toFixed(2),
      movimientosRetiro: retiroState?.movimientos || [],
      solicitudesRetiro: driverWithdrawals,
    };
  } catch {
    return {
      plate: plate || '',
      saldoRecargasUSD: 0,
      saldoRetiroUSD: 0,
      movimientosRetiro: [],
      solicitudesRetiro: [],
    };
  }
}

/**
 * Traspaso interno instantáneo (1 toque): el Conductor pasa dinero de su Saldo de Retiro
 * hacia su Saldo de Recargas para cubrir comisiones de viajes en efectivo sin esperar bancos.
 */
export async function transferDriverRetiroToRecargasAction(input: {
  plate: string;
  amountUSD: number;
}): Promise<{
  success: boolean;
  nuevoSaldoRetiroUSD: number;
  nuevoSaldoRecargasUSD: number;
  error?: string;
}> {
  try {
    const cleanPlate = (input.plate || '').trim().toUpperCase();
    const amount = +(Number(input.amountUSD) || 0).toFixed(2);
    if (!cleanPlate || amount <= 0) {
      return {
        success: false,
        nuevoSaldoRetiroUSD: 0,
        nuevoSaldoRecargasUSD: 0,
        error: 'Ingresa un monto válido para traspasar.',
      };
    }

    const { store, rawIndirectos } = await readLedgerStore();
    const retiroState = store.driverRetiroWallets[cleanPlate];
    if (!retiroState || retiroState.saldoRetiroUSD + 0.001 < amount) {
      return {
        success: false,
        nuevoSaldoRetiroUSD: retiroState?.saldoRetiroUSD || 0,
        nuevoSaldoRecargasUSD: 0,
        error: 'No tienes suficiente Saldo de Retiro disponible para este traspaso.',
      };
    }

    const admin = await createSupabaseAdminClient();
    const { data: cond } = await admin
      .from('fletes_conductores')
      .select('id, saldo_billetera')
      .eq('placa', cleanPlate)
      .limit(1)
      .maybeSingle();

    const prevRecargas = cond ? Number(cond.saldo_billetera || 0) : 0;
    const nextRecargas = +(prevRecargas + amount).toFixed(2);

    if (cond?.id) {
      await admin
        .from('fletes_conductores')
        .update({
          saldo_billetera: nextRecargas,
          updated_at: new Date().toISOString(),
        })
        .eq('id', cond.id);
    }

    const now = new Date().toISOString();
    retiroState.saldoRetiroUSD = +Math.max(0, retiroState.saldoRetiroUSD - amount).toFixed(2);
    const trfEntry: DriverDualLedgerEntry = {
      id: `trf_${Date.now()}`,
      type: 'TRASPASO_A_RECARGAS',
      title: 'Traspaso instantáneo hacia Saldo de Recargas',
      amountUSD: -amount,
      pocket: 'retiro',
      createdAt: now,
    };
    retiroState.movimientos = [trfEntry, ...retiroState.movimientos].slice(0, 60);
    retiroState.updatedAt = now;

    store.driverRetiroWallets[cleanPlate] = retiroState;
    await writeLedgerStore(store, rawIndirectos);

    return {
      success: true,
      nuevoSaldoRetiroUSD: retiroState.saldoRetiroUSD,
      nuevoSaldoRecargasUSD: nextRecargas,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error al traspasar saldo';
    return {
      success: false,
      nuevoSaldoRetiroUSD: 0,
      nuevoSaldoRecargasUSD: 0,
      error: msg,
    };
  }
}

/**
 * Solicitud de Retiro Bancario del Conductor desde su Saldo de Retiro.
 */
export async function requestDriverBankWithdrawalAction(input: {
  plate: string;
  driverName: string;
  amountUSD: number;
  bankName: string;
  accountType: string;
  accountNumber: string;
  holderName: string;
  holderId: string;
  phone: string;
}): Promise<{
  success: boolean;
  nuevoSaldoRetiroUSD: number;
  withdrawal?: DriverWithdrawalRequest;
  error?: string;
}> {
  try {
    const cleanPlate = (input.plate || '').trim().toUpperCase();
    const amount = +(Number(input.amountUSD) || 0).toFixed(2);

    if (amount < MIN_DRIVER_WITHDRAWAL_USD) {
      return {
        success: false,
        nuevoSaldoRetiroUSD: 0,
        error: `El monto mínimo para retiro bancario es de $${MIN_DRIVER_WITHDRAWAL_USD.toFixed(2)} USD.`,
      };
    }

    if (!input.accountNumber?.trim() || !input.bankName?.trim()) {
      return {
        success: false,
        nuevoSaldoRetiroUSD: 0,
        error: 'Configura tu número de cuenta y banco en "Cuentas de Cobro" antes de retirar.',
      };
    }

    const { store, rawIndirectos } = await readLedgerStore();
    const retiroState = store.driverRetiroWallets[cleanPlate];

    if (!retiroState || retiroState.saldoRetiroUSD + 0.001 < amount) {
      return {
        success: false,
        nuevoSaldoRetiroUSD: retiroState?.saldoRetiroUSD || 0,
        error: 'No dispones de ese monto en tu Saldo de Retiro.',
      };
    }

    const now = new Date().toISOString();
    const withdrawal: DriverWithdrawalRequest = {
      id: `WDR-${Date.now().toString().slice(-6)}`,
      plate: cleanPlate,
      driverName: input.driverName || retiroState.driverName,
      amountUSD: amount,
      bankName: input.bankName.trim(),
      accountType: input.accountType || 'Cuenta de Ahorros',
      accountNumber: input.accountNumber.trim(),
      holderName: input.holderName || input.driverName,
      holderId: input.holderId || '',
      phone: input.phone || '',
      status: 'pending',
      createdAt: now,
    };

    retiroState.saldoRetiroUSD = +Math.max(0, retiroState.saldoRetiroUSD - amount).toFixed(2);
    const wdrEntry: DriverDualLedgerEntry = {
      id: `wdr_req_${Date.now()}`,
      type: 'SOLICITUD_RETIRO',
      title: `Retiro solicitado a ${withdrawal.bankName} (${withdrawal.accountNumber})`,
      amountUSD: -amount,
      pocket: 'retiro',
      createdAt: now,
    };
    retiroState.movimientos = [wdrEntry, ...retiroState.movimientos].slice(0, 60);
    retiroState.updatedAt = now;

    store.driverRetiroWallets[cleanPlate] = retiroState;
    store.withdrawals = [withdrawal, ...store.withdrawals].slice(0, 200);

    await writeLedgerStore(store, rawIndirectos);

    return {
      success: true,
      nuevoSaldoRetiroUSD: retiroState.saldoRetiroUSD,
      withdrawal,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error al solicitar retiro bancario';
    return {
      success: false,
      nuevoSaldoRetiroUSD: 0,
      error: msg,
    };
  }
}

/**
 * Panel Maestro Admin (/admin/fletes): Consulta de Tesorería Custodiada y Solicitudes de Retiro.
 */
export async function getAdminGobeeTreasuryAction(): Promise<{
  totalClientRechargesUSD: number;
  totalEcosystemCommissionsUSD: number;
  totalDriverPayoutsApprovedUSD: number;
  totalPendingWithdrawalsUSD: number;
  withdrawals: DriverWithdrawalRequest[];
  promos: GobeePromoCampaign[];
}> {
  try {
    await requireMasterAdmin();
    const { store } = await readLedgerStore();
    const totalPending = store.withdrawals
      .filter((w) => w.status === 'pending')
      .reduce((acc, w) => acc + w.amountUSD, 0);

    return {
      totalClientRechargesUSD: store.totalClientRechargesUSD,
      totalEcosystemCommissionsUSD: store.totalEcosystemCommissionsUSD,
      totalDriverPayoutsApprovedUSD: store.totalDriverPayoutsApprovedUSD,
      totalPendingWithdrawalsUSD: +totalPending.toFixed(2),
      withdrawals: store.withdrawals,
      promos: store.promos,
    };
  } catch {
    return {
      totalClientRechargesUSD: 0,
      totalEcosystemCommissionsUSD: 0,
      totalDriverPayoutsApprovedUSD: 0,
      totalPendingWithdrawalsUSD: 0,
      withdrawals: [],
      promos: DEFAULT_GOBEE_PROMOS,
    };
  }
}

/**
 * Panel Maestro Admin (/admin/fletes): Aprobar (desembolsado desde cuenta del Ecosistema)
 * o Rechazar (reversa automática al Saldo de Retiro del Conductor) una solicitud de retiro.
 */
export async function resolveDriverWithdrawalAdminAction(input: {
  withdrawalId: string;
  decision: 'approved' | 'rejected';
  adminReference?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await requireMasterAdmin();
    const { store, rawIndirectos } = await readLedgerStore();
    const target = store.withdrawals.find((w) => w.id === input.withdrawalId);

    if (!target || target.status !== 'pending') {
      return { success: false, error: 'Solicitud no encontrada o ya procesada.' };
    }

    const now = new Date().toISOString();
    target.status = input.decision;
    target.resolvedAt = now;
    target.adminReference = input.adminReference || `LIQ-${Date.now().toString().slice(-6)}`;

    if (input.decision === 'approved') {
      store.totalDriverPayoutsApprovedUSD = +(
        store.totalDriverPayoutsApprovedUSD + target.amountUSD
      ).toFixed(2);
    } else {
      // Si se rechaza, reversar el dinero íntegro al Saldo de Retiro del conductor
      const drv = store.driverRetiroWallets[target.plate];
      if (drv) {
        drv.saldoRetiroUSD = +(drv.saldoRetiroUSD + target.amountUSD).toFixed(2);
        drv.movimientos = [
          {
            id: `wdr_rev_${Date.now()}`,
            type: 'RETIRO_RECHAZADO_REVERSO',
            title: `Reverso de solicitud de retiro (${target.id})`,
            amountUSD: target.amountUSD,
            pocket: 'retiro',
            createdAt: now,
          },
          ...drv.movimientos,
        ];
      }
    }

    await writeLedgerStore(store, rawIndirectos);

    // Notificar en la campanita de conductores
    const admin = await createSupabaseAdminClient();
    await admin.from('notificaciones_globales').insert({
      destinatario_tipo: 'conductor_gobee',
      destinatario_id: null,
      modulo_origen: 'gobee',
      titulo:
        input.decision === 'approved'
          ? `💸 Retiro transferido ($${target.amountUSD.toFixed(2)} · Placa ${target.plate})`
          : `⚠️ Solicitud de retiro reversada (${target.plate})`,
      mensaje:
        input.decision === 'approved'
          ? `Administración GoBee transfirió $${target.amountUSD.toFixed(2)} USD a tu cuenta ${target.bankName}. Comprobante: ${target.adminReference}.`
          : `Tu solicitud ${target.id} fue reversada y los $${target.amountUSD.toFixed(2)} USD están nuevamente disponibles en tu Saldo de Retiro.`,
      link: '/modulos/fletes/conductores',
      leido: false,
    });

    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al procesar retiro',
    };
  }
}

/**
 * Crear y difundir una nueva Promoción con Bono de Recarga desde /admin/centro-notificaciones
 */
export async function createGobeeRechargePromoAction(input: {
  title: string;
  description: string;
  minRechargeUSD: number;
  bonusUSD: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    await requireMasterAdmin();
    const { store, rawIndirectos } = await readLedgerStore();
    const minRec = Math.max(2, Number(input.minRechargeUSD) || 10);
    const bonus = Math.max(0.5, Number(input.bonusUSD) || 3);

    const promo: GobeePromoCampaign = {
      id: `PROMO_${Date.now()}`,
      title: input.title.trim(),
      description: input.description.trim(),
      minRechargeUSD: minRec,
      bonusUSD: bonus,
      badge: `Recarga $${minRec} → +$${bonus.toFixed(2)} gratis`,
      active: true,
      createdAt: new Date().toISOString(),
    };

    store.promos = [promo, ...store.promos].slice(0, 12);
    await writeLedgerStore(store, rawIndirectos);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo registrar la regla promocional',
    };
  }
}
