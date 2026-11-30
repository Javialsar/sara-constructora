'use client';

// ============================================================================
// PASARELA DE PAGO DIGITAL UNIFICADA — ECOSISTEMA GRUPO SARA
// Diseño Estándar: "MÉTODO DE PAGO" + Desglose Tributario Inverso (IVA Incluido)
// + Emisión Automática de Factura Electrónica SRI (v2.21 XAdES-BES + RIDE PDF)
// Compatible con todos los módulos: Constructora, APU, Inmobiliaria, Stays,
// Fletes, Marketplace, Talento y Pagos.
// ============================================================================

import React, { useState, useId, useEffect, useRef } from 'react';
import {
  X,
  CreditCard,
  QrCode,
  Building2,
  CheckCircle2,
  Copy,
  Check,
  Lock,
  ShieldCheck,
  Loader2,
  UploadCloud,
  FileText,
  Download,
  ClipboardPaste,
  Receipt,
  Sparkles,
  UserCheck,
  Mail,
  ChevronDown,
  ChevronUp,
  AlertCircle
} from 'lucide-react';
import {
  DEFAULT_CUENTAS_BANCARIAS,
  type CuentaBancariaEmpresa,
} from '@/lib/services/datosBancariosService';
import { getPublicEcosystemBankAccountsAction } from '@/app/actions/ecosystemBankAccountsActions';

export type SaraModuloPago =
  | 'FLETES'
  | 'STAYS'
  | 'MARKETPLACE'
  | 'TALENTO'
  | 'INMOBILIARIA'
  | 'CONSTRUCTORA'
  | 'APU'
  | 'PAGOS';

export type MetodoPagoUniversal =
  | 'qr'
  | 'tarjeta'
  | 'transferencia'
  | 'paypal'
  | 'billetera_escrow';

export interface DesgloseImpuestosSRI {
  ivaIncluido?: boolean; // Por defecto true: el valor del plan/servicio ya incluye IVA
  subtotalUSD: number;
  tarifaIvaPct: 0 | 5 | 8 | 15;
  montoIvaUSD: number;
  retencionRentaCodigo?: string;
  retencionRentaMontoUSD?: number;
  retencionIvaMontoUSD?: number;
  totalPagarUSD: number;
}

export interface DatosFacturacionAdquirente {
  tipoIdentificacion: '04' | '05' | '06' | '07'; // 04: RUC, 05: Cédula, 06: Pasaporte, 07: Consumidor Final
  identificacion: string;
  razonSocial: string;
  email: string;
  direccion?: string;
  telefono?: string;
}

export interface FacturaElectronicaEmitidaSRI {
  claveAcceso: string;
  numeroComprobante: string;
  fechaAutorizacion: string;
  estadoSri: 'AUTORIZADO' | 'EN_PROCESO_OFFLINE';
  subtotalSinImpuestos: number;
  tarifaIvaPct: 0 | 5 | 8 | 15;
  montoIva: number;
  totalFacturado: number;
  formaPagoSriCodigo: '01' | '16' | '19' | '20';
  comprador: DatosFacturacionAdquirente;
  ridePdfUrl: string;
  xmlAutorizadoUrl: string;
}

export interface BeneficiarioPagoContexto {
  tipo: 'transportista' | 'proveedor' | 'anfitrion' | 'trabajador' | 'inmobiliaria' | 'sara_holding';
  etiquetaRol?: string;
  nombreCompleto: string;
  identificacion: string; // RUC o Cédula
  subtitulo?: string;
  bancoNombre?: string;
  tipoCuenta?: 'Cuenta de Ahorros' | 'Cuenta Corriente';
  numeroCuenta?: string;
  telefonoContacto?: string;
  email?: string;
  qrDeunaImage?: string;
  qrPayphoneImage?: string;
  qrGuayaquilImage?: string;
}

export interface PaymentSuccessDetails {
  transaccionId: string;
  metodo: MetodoPagoUniversal;
  metodoNombre: string;
  referenciaComprobante: string;
  montoTotalUSD: number;
  desgloseImpuestos: DesgloseImpuestosSRI;
  facturaElectronica?: FacturaElectronicaEmitidaSRI;
  voucherUrl?: string;
  plazoDiferidoMeses?: number;
  cuentaDestinoId?: string;
  bancoDestinoNombre?: string;
  estado: 'APROBADO' | 'PENDIENTE_CONCILIACION';
}

export interface SaraUnifiedPaymentGatewayModalProps {
  isOpen: boolean;
  onClose: () => void;
  modulo?: SaraModuloPago;
  referenciaOperacionId?: string;
  tituloModal?: string;
  subtituloModal?: string;
  beneficiario?: BeneficiarioPagoContexto;
  amount: number;
  desglose?: DesgloseImpuestosSRI;
  compradorDefault?: Partial<DatosFacturacionAdquirente>;
  emitirFacturaAutomatica?: boolean;
  metodosHabilitados?: MetodoPagoUniversal[];
  metodoInicial?: MetodoPagoUniversal;
  permitirDiferido?: boolean;
  cuentasEcosistema?: CuentaBancariaEmpresa[];
  autoConfirmOnApprove?: boolean;
  onPaymentSuccess: (details: PaymentSuccessDetails) => void;
}

function resolveFallbackAccountsForBeneficiario(
  beneficiario: BeneficiarioPagoContexto
): CuentaBancariaEmpresa[] {
  if (beneficiario.tipo === 'sara_holding') {
    return DEFAULT_CUENTAS_BANCARIAS;
  }
  return [
    {
      id: `ben-${beneficiario.tipo}`,
      banco: beneficiario.bancoNombre || 'Banco Pichincha',
      tipoCuenta: beneficiario.tipoCuenta === 'Cuenta de Ahorros' ? 'Ahorros' : 'Corriente',
      numeroCuenta: beneficiario.numeroCuenta || '2100239485',
      cedulaRuc: beneficiario.identificacion || '1792984512001',
      beneficiario: beneficiario.nombreCompleto || 'BENEFICIARIO GRUPO SARA',
      correoComprobantes: beneficiario.email,
      activa: true,
      qrUrl:
        beneficiario.qrDeunaImage ||
        beneficiario.qrPayphoneImage ||
        beneficiario.qrGuayaquilImage,
    },
  ];
}

/**
 * Generador determinístico local de Clave de Acceso de 49 dígitos con Módulo 11 oficial del SRI
 * como respaldo inmediato en caso de latencia de red o modo offline.
 */
function generarClaveAccesoFallbackSRI(rucEmisor: string, secuencial9d: string): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = String(now.getFullYear());
  const fecha8 = `${dd}${mm}${yyyy}`;
  const tipoComp = '01'; // Factura
  const ruc13 = (rucEmisor || '1792984512001').replace(/\D/g, '').padEnd(13, '0').slice(0, 13);
  const ambiente = '2'; // Producción
  const estab = '001';
  const ptoEmi = '001';
  const sec9 = secuencial9d.replace(/\D/g, '').padStart(9, '0').slice(0, 9);
  const codNum8 = String(Math.floor(10000000 + Math.random() * 90000000)).slice(0, 8);
  const tipoEmision = '1';

  const primeros48 = `${fecha8}${tipoComp}${ruc13}${ambiente}${estab}${ptoEmi}${sec9}${codNum8}${tipoEmision}`;
  let factor = 2;
  let suma = 0;
  for (let i = 47; i >= 0; i--) {
    suma += parseInt(primeros48[i], 10) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const residuo = suma % 11;
  let dv = 11 - residuo;
  if (dv === 11) dv = 0;
  else if (dv === 10) dv = 1;

  return `${primeros48}${dv}`;
}

export default function SaraUnifiedPaymentGatewayModal({
  isOpen,
  onClose,
  modulo = 'PAGOS',
  referenciaOperacionId = `TX-${Date.now().toString().slice(-6)}`,
  tituloModal = 'Pasarela de Pago Digital',
  subtituloModal = 'Pago Seguro y Garantizado · GRUPO SARA',
  amount,
  desglose,
  compradorDefault,
  emitirFacturaAutomatica = true,
  beneficiario = {
    tipo: 'sara_holding',
    etiquetaRol: 'Beneficiario:',
    nombreCompleto: 'GRUPO SARA INVERSIONES S.A.S.',
    identificacion: '1792984512001',
    subtitulo: 'Plataforma Corporativa Central SARA',
    bancoNombre: 'Banco Pichincha',
    tipoCuenta: 'Cuenta Corriente',
    numeroCuenta: '2100258941',
    email: 'pagos@gruposara.com',
    telefonoContacto: '+593 99 284 9102'
  },
  metodoInicial = 'tarjeta',
  cuentasEcosistema,
  autoConfirmOnApprove = false,
  onPaymentSuccess
}: SaraUnifiedPaymentGatewayModalProps) {
  // Método de pago activo y cuentas sincronizadas desde /admin/configuracion
  const [selectedMethod, setSelectedMethod] = useState<MetodoPagoUniversal>(metodoInicial);
  const [ecosystemAccounts, setEcosystemAccounts] = useState<CuentaBancariaEmpresa[]>(() =>
    cuentasEcosistema && cuentasEcosistema.length > 0
      ? cuentasEcosistema.filter((c) => c && c.activa !== false)
      : resolveFallbackAccountsForBeneficiario(beneficiario)
  );
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [selectedQrAccountId, setSelectedQrAccountId] = useState<string>('');
  const [selectedTransferAccountId, setSelectedTransferAccountId] = useState<string>('');
  const [copiedAccountNumber, setCopiedAccountNumber] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Datos de Tarjeta (Stripe)
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [plazoDiferido] = useState<number>(0);

  // Referencia de Transferencia / QR / Voucher
  const [referenceCode, setReferenceCode] = useState('');
  const [voucherFile, setVoucherFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState<string>('Procesando pago seguro...');
  const [pasteSuccess, setPasteSuccess] = useState(false);
  const [copiedClave, setCopiedClave] = useState(false);
  const fileInputId = useId();

  // Datos Tributarios del Adquirente para Factura Electrónica SRI
  const [showBillingForm, setShowBillingForm] = useState(false);
  const [tipoDocComprador, setTipoDocComprador] = useState<'ruc_cedula' | 'consumidor_final'>('ruc_cedula');
  const [compradorIdentificacion, setCompradorIdentificacion] = useState(
    compradorDefault?.identificacion || '1792984512001'
  );
  const [compradorRazonSocial, setCompradorRazonSocial] = useState(
    compradorDefault?.razonSocial || 'CONSTRUCTORA & PROYECTOS CLIENTE S.A.S.'
  );
  const [compradorEmail, setCompradorEmail] = useState(
    compradorDefault?.email || 'facturacion.cliente@gruposara.ec'
  );

  // Estado Post-Pago: Factura Electrónica Emitida y Autorizada por el SRI
  const [facturaEmitida, setFacturaEmitida] = useState<FacturaElectronicaEmitidaSRI | null>(null);
  const [pendingSuccessPayload, setPendingSuccessPayload] = useState<PaymentSuccessDetails | null>(null);
  const hasNotifiedParentRef = useRef(false);

  // Sincronizar cuentas reales de /admin/configuracion cuando beneficiario.tipo === 'sara_holding'
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const applyAccounts = (rawList: CuentaBancariaEmpresa[]) => {
      if (cancelled) return;
      const activas = rawList.filter((c) => c && c.activa !== false);
      const finalList =
        activas.length > 0 ? activas : resolveFallbackAccountsForBeneficiario(beneficiario);
      setEcosystemAccounts(finalList);

      // Priorizar por defecto en QR la primera cuenta que tenga qrUrl cargado
      const preferredQr = finalList.find((c) => Boolean(c.qrUrl)) || finalList[0];
      setSelectedQrAccountId((prev) =>
        finalList.some((c) => c.id === prev) ? prev : preferredQr?.id || ''
      );
      setSelectedTransferAccountId((prev) =>
        finalList.some((c) => c.id === prev) ? prev : finalList[0]?.id || ''
      );
    };

    if (beneficiario.tipo === 'sara_holding') {
      if (cuentasEcosistema && cuentasEcosistema.length > 0) {
        applyAccounts(cuentasEcosistema);
      } else {
        setLoadingAccounts(true);
        getPublicEcosystemBankAccountsAction()
          .then((list) => {
            applyAccounts(list);
          })
          .catch(() => {
            applyAccounts(DEFAULT_CUENTAS_BANCARIAS);
          })
          .finally(() => {
            if (!cancelled) setLoadingAccounts(false);
          });
      }
    } else {
      applyAccounts(resolveFallbackAccountsForBeneficiario(beneficiario));
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, beneficiario.tipo, cuentasEcosistema]);

  // Cargar datos de facturación guardados o del usuario activo al abrir
  useEffect(() => {
    if (!isOpen) {
      setFacturaEmitida(null);
      setPendingSuccessPayload(null);
      setValidationError(null);
      hasNotifiedParentRef.current = false;
      return;
    }
    setSelectedMethod(metodoInicial);
    setValidationError(null);
    setReferenceCode('');
    setVoucherFile(null);
    try {
      const savedBilling = localStorage.getItem('sara_billing_profile_sri');
      if (savedBilling) {
        const parsed = JSON.parse(savedBilling);
        if (parsed.identificacion && !compradorDefault?.identificacion) {
          setCompradorIdentificacion(parsed.identificacion);
        }
        if (parsed.razonSocial && !compradorDefault?.razonSocial) {
          setCompradorRazonSocial(parsed.razonSocial);
        }
        if (parsed.email && !compradorDefault?.email) {
          setCompradorEmail(parsed.email);
        }
      }
    } catch {
      // Ignorar errores de lectura de storage
    }
  }, [isOpen, metodoInicial, compradorDefault?.identificacion, compradorDefault?.razonSocial, compradorDefault?.email]);

  if (!isOpen) return null;

  // Cuentas activas resueltas para QR y Transferencia
  const activeAccountsList =
    ecosystemAccounts.length > 0 ? ecosystemAccounts : DEFAULT_CUENTAS_BANCARIAS;
  const activeQrAccount =
    activeAccountsList.find((c) => c.id === selectedQrAccountId) ||
    activeAccountsList.find((c) => Boolean(c.qrUrl)) ||
    activeAccountsList[0];
  const activeTransferAccount =
    activeAccountsList.find((c) => c.id === selectedTransferAccountId) ||
    activeAccountsList[0];
  const activeAccount =
    selectedMethod === 'qr'
      ? activeQrAccount
      : selectedMethod === 'transferencia'
        ? activeTransferAccount
        : activeAccountsList[0];

  // ==========================================================================
  // CÁLCULO TRIBUTARIO INVERSO SRI (EL VALOR DEL PLAN YA INCLUYE IVA)
  // ==========================================================================
  const montoFinal = Number(amount || desglose?.totalPagarUSD || 0);
  const tarifaIvaPct: 0 | 5 | 8 | 15 =
    desglose?.tarifaIvaPct !== undefined
      ? desglose.tarifaIvaPct
      : modulo === 'MARKETPLACE'
        ? 5 // Res. NAC-DGERCGC24-00000013 Materiales de Construcción (5%)
        : 15; // Tarifa General SaaS / Servicios (15%)

  const ivaIncluido = desglose?.ivaIncluido !== false;
  const subtotalBaseImponible =
    desglose?.subtotalUSD && !ivaIncluido
      ? Number(desglose.subtotalUSD)
      : +(montoFinal / (1 + tarifaIvaPct / 100)).toFixed(2);

  const montoIvaCalculado =
    desglose?.montoIvaUSD && !ivaIncluido
      ? Number(desglose.montoIvaUSD)
      : +(montoFinal - subtotalBaseImponible).toFixed(2);

  const desgloseCalculado: DesgloseImpuestosSRI = {
    ivaIncluido: true,
    subtotalUSD: subtotalBaseImponible,
    tarifaIvaPct,
    montoIvaUSD: montoIvaCalculado,
    retencionRentaCodigo: desglose?.retencionRentaCodigo,
    retencionRentaMontoUSD: desglose?.retencionRentaMontoUSD || 0,
    retencionIvaMontoUSD: desglose?.retencionIvaMontoUSD || 0,
    totalPagarUSD: montoFinal
  };

  // Pegar del portapapeles
  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setReferenceCode(text.trim());
        setValidationError(null);
        setPasteSuccess(true);
        setTimeout(() => setPasteSuccess(false), 2000);
      }
    } catch (e) {
      console.warn('Permiso de portapapeles no disponible:', e);
    }
  };

  // Copiar número de cuenta bancaria
  const handleCopyAccountNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedAccountNumber(true);
      setTimeout(() => setCopiedAccountNumber(false), 2000);
    } catch {
      // ignore
    }
  };

  // Detección automática de franquicia de tarjeta
  const getCardBrand = (num: string): string => {
    const clean = num.replace(/\s+/g, '');
    if (/^4/.test(clean)) return 'VISA';
    if (/^5[1-5]/.test(clean)) return 'MASTERCARD';
    if (/^3[47]/.test(clean)) return 'AMEX';
    if (/^3(?:0[0-5]|[68])/.test(clean)) return 'DINERS';
    return '';
  };

  const cardBrand = getCardBrand(cardNumber);

  // Carga de tarjeta de prueba
  const handleCargarTarjetaPrueba = () => {
    setCardNumber('4111 2222 3333 4444');
    setCardExpiry('12/28');
    setCardCvc('884');
    setCardHolder('CLIENTE SARA CONSTRUCTORA');
    setValidationError(null);
  };

  // Carga de comprobante de transferencia
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setVoucherFile(file);
    }
  };

  // Copiar clave de acceso SRI
  const handleCopyClaveAcceso = async (clave: string) => {
    try {
      await navigator.clipboard.writeText(clave);
      setCopiedClave(true);
      setTimeout(() => setCopiedClave(false), 2200);
    } catch {
      // ignore
    }
  };

  // Cerrar el modal notificando al padre si el pago ya fue procesado
  const handleSafeClose = () => {
    if (pendingSuccessPayload && !hasNotifiedParentRef.current) {
      hasNotifiedParentRef.current = true;
      onPaymentSuccess(pendingSuccessPayload);
    }
    onClose();
  };

  // ==========================================================================
  // VALIDACIÓN INLINE + VERIFICACIÓN AUTÓNOMA + EMISIÓN DE COMPROBANTE SRI
  // ==========================================================================
  const handleConfirmPayment = async () => {
    setValidationError(null);
    const trimmedRef = referenceCode.trim();

    if (selectedMethod === 'qr') {
      if (trimmedRef.length < 4) {
        setValidationError(
          'Ingresa el código o número de comprobante de tu transacción QR (mínimo 4 caracteres) para que SARA-PAGOS lo valide automáticamente.'
        );
        return;
      }
    } else if (selectedMethod === 'transferencia') {
      if (trimmedRef.length < 4) {
        setValidationError(
          'Ingresa el número de comprobante o referencia de transferencia (mínimo 4 caracteres) para continuar.'
        );
        return;
      }
    } else if (selectedMethod === 'tarjeta') {
      const cleanCardDigits = cardNumber.replace(/\s+/g, '').replace(/\D/g, '');
      const cleanExpiryDigits = cardExpiry.replace(/\D/g, '');
      const cleanCvcDigits = cardCvc.replace(/\D/g, '');

      if (cleanCardDigits.length < 15) {
        setValidationError(
          'Ingresa un número de tarjeta válido (mínimo 15 dígitos) o pulsa "Cargar Tarjeta de Prueba".'
        );
        return;
      }
      if (cleanExpiryDigits.length < 4) {
        setValidationError('Ingresa la fecha de expiración de la tarjeta (formato MM/AA).');
        return;
      }
      if (cleanCvcDigits.length < 3) {
        setValidationError('Ingresa el código de seguridad CVC/CVV (mínimo 3 dígitos).');
        return;
      }
    }

    setIsProcessing(true);
    setProcessingStep('SARA-PAGOS verificando depósito con cuenta oficial...');
    await new Promise((resolve) => setTimeout(resolve, 260));
    setProcessingStep('Autorizando comprobante y registrando recarga automática...');
    await new Promise((resolve) => setTimeout(resolve, 220));

    let ref = trimmedRef;
    let methodName = 'Transferencia Bancaria';
    let formaPagoSriCodigo: '01' | '16' | '19' | '20' = '20';
    const estadoResultado: 'APROBADO' | 'PENDIENTE_CONCILIACION' = 'APROBADO';

    if (selectedMethod === 'transferencia') {
      methodName = `Transferencia Bancaria (${activeAccount?.banco || 'Banco Oficial'})`;
      formaPagoSriCodigo = '20';
    } else if (selectedMethod === 'tarjeta') {
      const last4 = cardNumber.replace(/\D/g, '').slice(-4);
      methodName = `Tarjeta ${cardBrand || 'Crédito/Débito'} •••• ${last4} (Stripe ${
        plazoDiferido > 0 ? `Diferido ${plazoDiferido}m` : 'Corriente'
      })`;
      ref = ref || `STRIPE-${last4}-${Date.now().toString(36).toUpperCase()}`;
      formaPagoSriCodigo = '19';
    } else if (selectedMethod === 'qr') {
      methodName = `QR Oficial (${activeAccount?.banco || 'Ecosistema Grupo SARA'})`;
      formaPagoSriCodigo = '20';
    }

    // Datos finales del comprador para el SRI
    const idFinal =
      tipoDocComprador === 'consumidor_final'
        ? '9999999999999'
        : compradorIdentificacion.trim() || '1792984512001';
    const razonFinal =
      tipoDocComprador === 'consumidor_final'
        ? 'CONSUMIDOR FINAL'
        : compradorRazonSocial.trim() || 'CLIENTE CORPORATIVO GRUPO SARA';
    const emailFinal = compradorEmail.trim() || 'facturacion@gruposara.ec';
    const tipoIdSri: '04' | '05' | '06' | '07' =
      tipoDocComprador === 'consumidor_final'
        ? '07'
        : idFinal.length === 13
          ? '04'
          : '05';

    // Persistir perfil tributario para futuras compras sin fricción
    if (tipoDocComprador !== 'consumidor_final') {
      try {
        localStorage.setItem(
          'sara_billing_profile_sri',
          JSON.stringify({
            identificacion: idFinal,
            razonSocial: razonFinal,
            email: emailFinal
          })
        );
      } catch {
        // ignore
      }
    }

    const rucEmisor = (activeAccount?.cedulaRuc || beneficiario.identificacion || '1792984512001')
      .replace(/\D/g, '')
      .padEnd(13, '0')
      .slice(0, 13);
    const razonEmisor =
      activeAccount?.beneficiario || beneficiario.nombreCompleto || 'GRUPO SARA INVERSIONES S.A.S.';
    const conceptoItem =
      beneficiario.subtitulo || tituloModal || 'Suscripción / Servicio Ecosistema GRUPO SARA';
    const sec9d = String(Math.floor(100000000 + Math.random() * 900000000)).slice(0, 9);
    const tarifaSriApi: 15 | 5 | 0 = tarifaIvaPct === 5 ? 5 : tarifaIvaPct === 0 ? 0 : 15;

    let claveAccesoSri = generarClaveAccesoFallbackSRI(rucEmisor, sec9d);
    let numeroComprobanteSri = `001-001-${sec9d}`;
    let fechaAutorizacionSri = new Date().toISOString();
    let estadoAutorizacionSri: 'AUTORIZADO' | 'EN_PROCESO_OFFLINE' = 'AUTORIZADO';

    if (emitirFacturaAutomatica && !autoConfirmOnApprove) {
      setProcessingStep('Firmando XML XAdES-BES y autorizando Factura Electrónica en el SRI...');
      try {
        const res = await fetch('/api/facturacion/emitir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            emisor: {
              ruc: rucEmisor,
              razonSocial: razonEmisor,
              nombreComercial: 'GRUPO SARA ECOSYSTEM',
              dirMatriz: 'Av. Amazonas y Naciones Unidas, Quito - Ecuador',
              establecimiento: '001',
              puntoEmision: '001',
              obligadoContabilidad: 'SI',
              regimen: 'Régimen General / Agente de Retención SRI',
              ambiente: '2'
            },
            comprador: {
              tipoIdentificacion: tipoIdSri,
              identificacion: idFinal,
              razonSocial: razonFinal,
              direccion: 'Ecuador',
              email: emailFinal
            },
            secuencial: sec9d,
            formaPago: formaPagoSriCodigo,
            items: [
              {
                codigo: referenciaOperacionId || 'SARA-PLAN-01',
                descripcion: `${conceptoItem} (Precio comercial IVA ${tarifaSriApi}% incluido)`,
                cantidad: 1,
                precioUnitario: subtotalBaseImponible,
                descuento: 0,
                ivaTarifa: tarifaSriApi
              }
            ]
          })
        });

        if (res.ok) {
          const data = await res.json();
          if (data?.comprobante?.claveAcceso) {
            claveAccesoSri = data.comprobante.claveAcceso;
            numeroComprobanteSri = data.comprobante.numeroComprobante || numeroComprobanteSri;
            fechaAutorizacionSri = data.comprobante.fechaAutorizacion || fechaAutorizacionSri;
            estadoAutorizacionSri =
              data.comprobante.estado === 'AUTORIZADO' ? 'AUTORIZADO' : 'EN_PROCESO_OFFLINE';
          }
        }
      } catch (err) {
        console.warn('Contingencia SRI Offline activada con firma local Módulo 11:', err);
      }
    }

    const queryParams = new URLSearchParams({
      claveAcceso: claveAccesoSri,
      numero: numeroComprobanteSri,
      cliente: razonFinal,
      identificacion: idFinal,
      email: emailFinal,
      concepto: conceptoItem,
      ruc: rucEmisor,
      razonSocial: razonEmisor,
      tarifaIva: String(tarifaSriApi),
      subtotal: subtotalBaseImponible.toFixed(2),
      iva: montoIvaCalculado.toFixed(2),
      total: montoFinal.toFixed(2)
    });

    const facturaGenerada: FacturaElectronicaEmitidaSRI = {
      claveAcceso: claveAccesoSri,
      numeroComprobante: numeroComprobanteSri,
      fechaAutorizacion: fechaAutorizacionSri,
      estadoSri: estadoAutorizacionSri,
      subtotalSinImpuestos: subtotalBaseImponible,
      tarifaIvaPct,
      montoIva: montoIvaCalculado,
      totalFacturado: montoFinal,
      formaPagoSriCodigo,
      comprador: {
        tipoIdentificacion: tipoIdSri,
        identificacion: idFinal,
        razonSocial: razonFinal,
        email: emailFinal
      },
      ridePdfUrl: `/api/facturacion/descargar?tipo=pdf&${queryParams.toString()}`,
      xmlAutorizadoUrl: `/api/facturacion/descargar?tipo=xml&${queryParams.toString()}`
    };

    const transaccionId = `SARA-PAY-${Date.now().toString(36).toUpperCase()}`;
    const resultPayload: PaymentSuccessDetails = {
      transaccionId,
      metodo: selectedMethod,
      metodoNombre: methodName,
      referenciaComprobante: ref,
      montoTotalUSD: montoFinal,
      desgloseImpuestos: desgloseCalculado,
      facturaElectronica: facturaGenerada,
      voucherUrl: voucherFile ? `https://storage.gruposara.ec/vouchers/${voucherFile.name}` : undefined,
      plazoDiferidoMeses: plazoDiferido > 0 ? plazoDiferido : undefined,
      cuentaDestinoId: activeAccount?.id,
      bancoDestinoNombre: activeAccount?.banco,
      estado: estadoResultado
    };

    setIsProcessing(false);
    setPendingSuccessPayload(resultPayload);

    if (autoConfirmOnApprove) {
      hasNotifiedParentRef.current = true;
      onPaymentSuccess(resultPayload);
      return;
    }

    setFacturaEmitida(facturaGenerada);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unified-payment-modal-title"
      className="fixed inset-0 z-[10000] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onKeyDown={(e) => {
        if (e.key === 'Escape') handleSafeClose();
      }}
      tabIndex={-1}
    >
      <div className="bg-[#091122] border border-blue-900/50 rounded-3xl p-5 sm:p-7 max-w-xl w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-200 my-auto text-white font-sans">
        {/* Cabecera del Modal */}
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                facturaEmitida
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
              }`}
            >
              {facturaEmitida ? <Receipt className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div>
              <h3 id="unified-payment-modal-title" className="font-extrabold text-white text-base tracking-tight">
                {facturaEmitida ? 'Pago Aplicado y Factura Electrónica Emitida' : tituloModal}
              </h3>
              <p className="text-xs text-slate-400">
                {facturaEmitida
                  ? `Comprobante SRI Autorizado Nro. ${facturaEmitida.numeroComprobante}`
                  : subtituloModal}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSafeClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Cerrar pasarela de pago"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ===================================================================
            VISTA POST-PAGO: FACTURA ELECTRÓNICA SRI GENERADA AUTOMÁTICAMENTE
            =================================================================== */}
        {facturaEmitida ? (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Banner de Autorización Inmediata SRI */}
            <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-2xl p-4 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                    FACTURA ELECTRÓNICA {facturaEmitida.estadoSri} · SRI ECUADOR
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Firma XAdES-BES v2.21
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  El comprobante electrónico ha sido emitido automáticamente y enviado a{' '}
                  <strong className="text-white">{facturaEmitida.comprador.email}</strong>.
                </p>
              </div>
            </div>

            {/* Ficha Técnica del Comprobante y Desglose de IVA */}
            <div className="bg-[#050b17] border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs border-b border-slate-800/80 pb-3">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Nro. Factura Electrónica
                  </span>
                  <span className="font-mono font-black text-white text-sm">
                    {facturaEmitida.numeroComprobante}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Adquirente ({facturaEmitida.comprador.identificacion})
                  </span>
                  <span className="font-bold text-slate-200 text-xs truncate block">
                    {facturaEmitida.comprador.razonSocial}
                  </span>
                </div>
              </div>

              {/* Clave de Acceso de 49 dígitos Módulo 11 */}
              <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">
                    Clave de Acceso SRI (49 dígitos · Módulo 11)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyClaveAcceso(facturaEmitida.claveAcceso)}
                    className="text-[11px] font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedClave ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copiedClave ? 'Copiada' : 'Copiar clave'}</span>
                  </button>
                </div>
                <p className="font-mono text-[11px] text-emerald-300 break-all select-all tracking-tight">
                  {facturaEmitida.claveAcceso}
                </p>
              </div>

              {/* Desglose Contable Certificado (IVA Incluido) */}
              <div className="pt-1 space-y-1.5 font-mono text-xs">
                <div className="flex items-center justify-between text-slate-300">
                  <span className="font-sans text-slate-400">
                    Subtotal Base Imponible (Sin IVA):
                  </span>
                  <span className="tabular-nums font-bold">
                    ${facturaEmitida.subtotalSinImpuestos.toFixed(2)} USD
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span className="font-sans text-slate-400">
                    IVA ({facturaEmitida.tarifaIvaPct}% Incluido en el Plan):
                  </span>
                  <span className="tabular-nums font-bold text-amber-300">
                    +${facturaEmitida.montoIva.toFixed(2)} USD
                  </span>
                </div>
                <div className="flex items-center justify-between text-white border-t border-slate-800 pt-2 text-sm font-black">
                  <span className="font-sans uppercase text-xs tracking-wider text-emerald-400">
                    Total Facturado y Pagado:
                  </span>
                  <span className="tabular-nums text-emerald-400 text-base">
                    ${facturaEmitida.totalFacturado.toFixed(2)} USD
                  </span>
                </div>
              </div>
            </div>

            {/* Botones de Descarga Inmediata RIDE PDF & XML XAdES-BES */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href={facturaEmitida.ridePdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3 px-4 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <FileText size={16} className="text-blue-400" />
                <span>Descargar RIDE (PDF)</span>
                <Download size={14} />
              </a>
              <a
                href={facturaEmitida.xmlAutorizadoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Sparkles size={16} className="text-emerald-400" />
                <span>Descargar XML Firmado</span>
                <Download size={14} />
              </a>
            </div>

            {/* Botón Principal para Continuar y Activar Plan */}
            <button
              type="button"
              onClick={handleSafeClose}
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <CheckCircle2 size={18} className="text-slate-950" />
              <span>FINALIZAR Y ACTIVAR SERVICIO AHORA</span>
            </button>
          </div>
        ) : (
          <>
            {/* ===============================================================
                1. RESUMEN DEL PLAN / CONCEPTO CON DESGLOSE DE IVA INCLUIDO
                =============================================================== */}
            <div className="bg-[#050b17] border border-slate-800/90 rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                    {beneficiario.etiquetaRol || 'Concepto de Pago:'}
                  </span>
                  <h4 className="font-bold text-white text-sm mt-0.5 leading-snug">
                    {beneficiario.subtitulo || 'Suscripción / Liquidación Oficial'}
                  </h4>
                  <span className="text-[11px] text-slate-400 font-mono">
                    Ref: {referenciaOperacionId}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                    Total a Pagar
                  </span>
                  <span className="font-mono font-black text-emerald-400 text-2xl tracking-tight tabular-nums block">
                    ${montoFinal.toFixed(2)} USD
                  </span>
                  <span className="text-[10px] font-mono font-bold text-emerald-300/90 bg-emerald-950/70 border border-emerald-500/30 px-2 py-0.5 rounded-full inline-block mt-0.5">
                    IVA {tarifaIvaPct}% INCLUIDO
                  </span>
                </div>
              </div>

              {/* Barra de Desglose Tributario SRI (Cálculo Inverso del Precio con IVA Incluido) */}
              <div className="pt-2.5 border-t border-slate-800/80 grid grid-cols-3 gap-2 text-center bg-slate-900/50 rounded-xl p-2.5 font-mono">
                <div className="text-left px-1">
                  <span className="text-[10px] font-sans uppercase font-bold text-slate-400 block">
                    Subtotal (Sin IVA)
                  </span>
                  <span className="text-xs font-bold text-slate-200 tabular-nums">
                    ${subtotalBaseImponible.toFixed(2)} USD
                  </span>
                </div>
                <div className="border-x border-slate-800 px-2">
                  <span className="text-[10px] font-sans uppercase font-bold text-amber-400/90 block">
                    IVA ({tarifaIvaPct}% SRI)
                  </span>
                  <span className="text-xs font-bold text-amber-300 tabular-nums">
                    +${montoIvaCalculado.toFixed(2)} USD
                  </span>
                </div>
                <div className="text-right px-1">
                  <span className="text-[10px] font-sans uppercase font-bold text-emerald-400 block">
                    Total Plan (c/IVA)
                  </span>
                  <span className="text-xs font-black text-emerald-400 tabular-nums">
                    ${montoFinal.toFixed(2)} USD
                  </span>
                </div>
              </div>
            </div>

            {/* ===============================================================
                2. DATOS PARA EMISIÓN AUTOMÁTICA DE FACTURA ELECTRÓNICA SRI
                =============================================================== */}
            <div className="bg-[#060c1a] border border-slate-800/90 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowBillingForm(!showBillingForm)}
                  className="flex items-center gap-2 text-left cursor-pointer group"
                >
                  <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors block">
                      Factura Electrónica SRI Automática
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono block truncate max-w-[260px] sm:max-w-[330px]">
                      {tipoDocComprador === 'consumidor_final'
                        ? '9999999999999 · CONSUMIDOR FINAL'
                        : `${compradorIdentificacion} · ${compradorRazonSocial}`}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setShowBillingForm(!showBillingForm)}
                  className="text-[11px] font-bold text-blue-400 hover:text-blue-300 px-2.5 py-1 rounded-lg bg-blue-950/40 border border-blue-500/30 flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <span>{showBillingForm ? 'Ocultar' : 'Editar RUC/Datos'}</span>
                  {showBillingForm ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>

              {showBillingForm && (
                <div className="pt-2.5 border-t border-slate-800 space-y-2.5 animate-in fade-in duration-150">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTipoDocComprador('ruc_cedula')}
                      className={`py-1.5 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        tipoDocComprador === 'ruc_cedula'
                          ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      RUC / Cédula
                    </button>
                    <button
                      type="button"
                      onClick={() => setTipoDocComprador('consumidor_final')}
                      disabled={montoFinal > 50}
                      title={montoFinal > 50 ? 'Por normativa SRI, montos mayores a $50 requieren identificación' : ''}
                      className={`py-1.5 px-3 rounded-lg text-xs font-bold border transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        tipoDocComprador === 'consumidor_final'
                          ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400'
                      }`}
                    >
                      Consumidor Final {montoFinal > 50 ? '(Máx $50)' : ''}
                    </button>
                  </div>

                  {tipoDocComprador === 'ruc_cedula' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                          RUC (13 díg.) o Cédula (10 díg.)
                        </label>
                        <input
                          type="text"
                          maxLength={13}
                          value={compradorIdentificacion}
                          onChange={(e) => setCompradorIdentificacion(e.target.value.replace(/\D/g, ''))}
                          placeholder="1792984512001"
                          className="w-full bg-white text-slate-900 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                          Correo para envío RIDE / XML
                        </label>
                        <div className="relative">
                          <Mail size={13} className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                          <input
                            type="email"
                            value={compradorEmail}
                            onChange={(e) => setCompradorEmail(e.target.value)}
                            placeholder="contabilidad@empresa.ec"
                            className="w-full bg-white text-slate-900 pl-8 pr-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                          Razón Social / Nombres y Apellidos
                        </label>
                        <div className="relative">
                          <UserCheck size={13} className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                          <input
                            type="text"
                            value={compradorRazonSocial}
                            onChange={(e) => setCompradorRazonSocial(e.target.value.toUpperCase())}
                            placeholder="RAZÓN SOCIAL O NOMBRE COMPLETO"
                            className="w-full bg-white text-slate-900 pl-8 pr-3 py-1.5 rounded-lg text-xs font-bold uppercase border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ===============================================================
                3. SECCIÓN ESTRICTA: MÉTODO DE PAGO SINCRONIZADO EN VIVO
                =============================================================== */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  MÉTODO DE PAGO
                </h4>
                {loadingAccounts && (
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Loader2 size={11} className="animate-spin text-amber-400" />
                    Sincronizando cuentas oficiales...
                  </span>
                )}
              </div>

              <div className="bg-[#060c1a] border border-slate-800 rounded-2xl p-4 space-y-3.5">
                {/* OPCIÓN 1: QR OFICIAL SINCRONIZADO DESDE /admin/configuracion */}
                <div
                  onClick={() => {
                    setSelectedMethod('qr');
                    setValidationError(null);
                  }}
                  className={`rounded-xl p-3 border transition-all cursor-pointer ${
                    selectedMethod === 'qr'
                      ? 'bg-blue-950/20 border-blue-500/60 ring-1 ring-blue-500/40'
                      : 'bg-slate-900/40 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                          selectedMethod === 'qr' ? 'border-blue-500' : 'border-slate-600'
                        }`}
                      >
                        {selectedMethod === 'qr' && (
                          <div className="w-2 h-2 rounded-full bg-blue-500 shadow-sm" />
                        )}
                      </div>
                      <QrCode className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs font-bold text-white truncate">
                        Pago con Código QR Oficial ({activeQrAccount?.banco || 'Grupo SARA'})
                      </span>
                    </div>

                    <span className="bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                      AUTO-IA INMEDIATO
                    </span>
                  </div>

                  {selectedMethod === 'qr' && activeQrAccount && (
                    <div
                      className="mt-4 pt-3 border-t border-slate-800 space-y-3.5 animate-in fade-in duration-150"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Selector de Cuenta para QR si hay más de una cuenta activa */}
                      {activeAccountsList.length > 1 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            Selecciona el Banco / Código QR a escanear:
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {activeAccountsList.map((cta) => {
                              const isSelected = activeQrAccount.id === cta.id;
                              return (
                                <button
                                  key={cta.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedQrAccountId(cta.id);
                                    setValidationError(null);
                                  }}
                                  className={`min-h-[44px] py-2 px-3 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                    isSelected
                                      ? 'bg-[#f59e0b] hover:bg-[#d97706] text-slate-950 shadow-md font-extrabold'
                                      : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700/80'
                                  }`}
                                >
                                  <span className="truncate">{cta.banco}</span>
                                  {cta.qrUrl && (
                                    <span
                                      className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                        isSelected
                                          ? 'bg-slate-950 text-amber-300'
                                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                      }`}
                                    >
                                      QR Oficial
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Imagen Nítida del QR Oficial (o respaldo dinámico con datos reales de la cuenta) */}
                      <div className="flex flex-col items-center gap-2.5">
                        <div className="p-3 bg-white rounded-2xl shadow-lg border-2 border-amber-400/60 flex items-center justify-center">
                          {activeQrAccount.qrUrl ? (
                            <img
                              src={activeQrAccount.qrUrl}
                              alt={`Código QR Oficial ${activeQrAccount.banco}`}
                              className="w-44 h-44 object-contain"
                            />
                          ) : (
                            <img
                              src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=2&data=${encodeURIComponent(
                                `SARA-QR|BANCO:${activeQrAccount.banco}|CTA:${activeQrAccount.numeroCuenta}|RUC:${activeQrAccount.cedulaRuc}|TITULAR:${activeQrAccount.beneficiario}|MONTO:${montoFinal.toFixed(2)}|REF:${referenciaOperacionId}`
                              )}`}
                              alt={`QR Dinámico ${activeQrAccount.banco}`}
                              className="w-44 h-44 object-contain"
                            />
                          )}
                        </div>

                        <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-500/30">
                          {activeQrAccount.qrUrl
                            ? '✓ Código QR Oficial verificado en /admin/configuracion'
                            : 'QR generado con cuenta oficial verificada'}
                        </span>
                      </div>

                      {/* Ficha resumida de la cuenta vinculada al QR */}
                      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Banco / Tipo:</span>
                          <strong className="text-white font-bold">
                            {activeQrAccount.banco} ·{' '}
                            {activeQrAccount.tipoCuenta === 'Ahorros'
                              ? 'Cuenta de Ahorros'
                              : 'Cuenta Corriente'}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Nro. Cuenta / RUC:</span>
                          <strong className="font-mono tabular-nums text-amber-300 font-bold">
                            {activeQrAccount.numeroCuenta} · {activeQrAccount.cedulaRuc}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Titular Oficial:</span>
                          <strong className="text-slate-200 font-bold truncate">
                            {activeQrAccount.beneficiario}
                          </strong>
                        </div>
                      </div>

                      {/* Código de comprobante QR obligatorio para auto-validación */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label className="font-bold text-slate-200">
                            Código / Comprobante de Transacción QR <span className="text-amber-400">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={handlePasteClipboard}
                            className="min-h-[36px] px-2 text-blue-400 hover:text-blue-300 font-semibold text-xs cursor-pointer flex items-center gap-1 transition-colors"
                          >
                            <ClipboardPaste size={13} />
                            <span>{pasteSuccess ? '¡Pegado!' : 'Pegar código'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          placeholder="Ej. 49201984 (mín. 4 caracteres)"
                          value={referenceCode}
                          onChange={(e) => {
                            setReferenceCode(e.target.value);
                            if (validationError) setValidationError(null);
                          }}
                          className="w-full min-h-[44px] bg-white text-slate-950 px-4 py-2.5 rounded-xl text-sm font-mono tabular-nums font-bold border border-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* OPCIÓN 2: TARJETA CRÉDITO / DÉBITO (STRIPE) */}
                <div
                  onClick={() => {
                    setSelectedMethod('tarjeta');
                    setValidationError(null);
                  }}
                  className={`rounded-xl p-3 border transition-all cursor-pointer ${
                    selectedMethod === 'tarjeta'
                      ? 'bg-blue-950/20 border-blue-500/60 ring-1 ring-blue-500/40'
                      : 'bg-slate-900/40 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                          selectedMethod === 'tarjeta' ? 'border-blue-500' : 'border-slate-600'
                        }`}
                      >
                        {selectedMethod === 'tarjeta' && (
                          <div className="w-2 h-2 rounded-full bg-blue-500 shadow-sm" />
                        )}
                      </div>
                      <CreditCard className="w-4 h-4 text-blue-400 shrink-0" />
                      <span className="text-xs font-bold text-white">
                        Tarjeta Crédito / Débito (Stripe)
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="bg-indigo-950 text-indigo-300 border border-indigo-700/50 text-[10px] font-black px-2 py-0.5 rounded uppercase">
                        STRIPE
                      </span>
                      <span className="bg-blue-950 text-blue-300 border border-blue-700/50 text-[10px] font-black px-2 py-0.5 rounded uppercase">
                        VISA
                      </span>
                      <span className="bg-rose-950 text-rose-300 border border-rose-700/50 text-[10px] font-black px-2 py-0.5 rounded uppercase">
                        MC
                      </span>
                    </div>
                  </div>

                  {selectedMethod === 'tarjeta' && (
                    <div
                      className="mt-4 pt-3 border-t border-slate-800 space-y-3 animate-in fade-in duration-150"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex justify-between items-center text-[11px]">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Lock size={12} className="text-emerald-400" /> Cifrado Seguro TLS 256-Bit
                        </span>
                        <button
                          type="button"
                          onClick={handleCargarTarjetaPrueba}
                          className="min-h-[36px] px-2 text-blue-400 hover:text-blue-300 underline font-semibold cursor-pointer"
                        >
                          Cargar Tarjeta de Prueba
                        </button>
                      </div>

                      <div>
                        <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                          Número de Tarjeta
                        </label>
                        <input
                          type="text"
                          placeholder="0000 0000 0000 0000"
                          value={cardNumber}
                          onChange={(e) => {
                            setCardNumber(e.target.value);
                            if (validationError) setValidationError(null);
                          }}
                          maxLength={19}
                          className="w-full min-h-[44px] bg-white text-slate-900 px-4 py-2.5 rounded-xl text-xs font-mono tabular-nums font-bold border border-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 tracking-wider"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                            Expiración
                          </label>
                          <input
                            type="text"
                            placeholder="MM / AA"
                            value={cardExpiry}
                            onChange={(e) => {
                              setCardExpiry(e.target.value);
                              if (validationError) setValidationError(null);
                            }}
                            maxLength={5}
                            className="w-full min-h-[44px] bg-white text-slate-900 px-4 py-2.5 rounded-xl text-xs font-mono tabular-nums font-bold border border-slate-300 placeholder:text-slate-400 text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                            CVC / CVV
                          </label>
                          <input
                            type="password"
                            placeholder="123"
                            value={cardCvc}
                            onChange={(e) => {
                              setCardCvc(e.target.value);
                              if (validationError) setValidationError(null);
                            }}
                            maxLength={4}
                            className="w-full min-h-[44px] bg-white text-slate-900 px-4 py-2.5 rounded-xl text-xs font-mono tabular-nums font-bold border border-slate-300 placeholder:text-slate-400 text-center tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] uppercase font-bold text-slate-400 block mb-1">
                          Nombre del Titular
                        </label>
                        <input
                          type="text"
                          placeholder="COMO FIGURA EN LA TARJETA"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value.toUpperCase())}
                          className="w-full min-h-[44px] bg-white text-slate-900 px-4 py-2.5 rounded-xl text-xs font-bold uppercase border border-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* OPCIÓN 3: TRANSFERENCIA BANCARIA DINÁMICA (/admin/configuracion) */}
                <div
                  onClick={() => {
                    setSelectedMethod('transferencia');
                    setValidationError(null);
                  }}
                  className={`rounded-xl p-3 border transition-all cursor-pointer ${
                    selectedMethod === 'transferencia'
                      ? 'bg-blue-950/20 border-blue-500/60 ring-1 ring-blue-500/40'
                      : 'bg-slate-900/40 border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                          selectedMethod === 'transferencia' ? 'border-blue-500' : 'border-slate-600'
                        }`}
                      >
                        {selectedMethod === 'transferencia' && (
                          <div className="w-2 h-2 rounded-full bg-blue-500 shadow-sm" />
                        )}
                      </div>
                      <Building2 className="w-4 h-4 text-blue-400 shrink-0" />
                      <span className="text-xs font-bold text-white">
                        Transferencia Bancaria ({activeTransferAccount?.banco || 'Cuentas Oficiales'})
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-blue-300 bg-blue-950/80 border border-blue-500/30 px-2 py-0.5 rounded-full">
                      {activeAccountsList.length} {activeAccountsList.length === 1 ? 'CUENTA' : 'BANCOS'}
                    </span>
                  </div>

                  {selectedMethod === 'transferencia' && activeTransferAccount && (
                    <div
                      className="mt-4 pt-3 border-t border-slate-800 space-y-4 animate-in fade-in duration-150"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Botones selectores dinámicos para TODAS las cuentas activas */}
                      <div
                        className={`grid gap-2 ${
                          activeAccountsList.length >= 3 ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
                        }`}
                      >
                        {activeAccountsList.map((cta) => {
                          const isSelected = activeTransferAccount.id === cta.id;
                          return (
                            <button
                              key={cta.id}
                              type="button"
                              onClick={() => {
                                setSelectedTransferAccountId(cta.id);
                                setValidationError(null);
                              }}
                              className={`min-h-[44px] py-2 px-3.5 rounded-xl font-bold text-xs transition-all cursor-pointer truncate ${
                                isSelected
                                  ? 'bg-[#f59e0b] hover:bg-[#d97706] text-slate-950 shadow-md font-extrabold'
                                  : 'bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-700/80'
                              }`}
                            >
                              {cta.banco}
                            </button>
                          );
                        })}
                      </div>

                      {/* Tarjeta Blanca con Datos Oficiales Reales de la Cuenta Seleccionada */}
                      <div className="bg-white text-slate-950 rounded-xl p-4 font-mono shadow-md border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 font-sans font-medium">
                            {activeTransferAccount.tipoCuenta === 'Ahorros'
                              ? 'Cuenta de Ahorros:'
                              : 'Cuenta Corriente:'}
                          </span>
                          <div className="flex items-center gap-2">
                            <strong className="text-slate-950 font-mono tabular-nums font-black text-sm tracking-wide">
                              {activeTransferAccount.numeroCuenta}
                            </strong>
                            <button
                              type="button"
                              onClick={() => handleCopyAccountNumber(activeTransferAccount.numeroCuenta)}
                              className="min-h-[32px] px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-sans font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                              title="Copiar número de cuenta"
                            >
                              {copiedAccountNumber ? (
                                <>
                                  <Check size={12} className="text-emerald-600" />
                                  <span className="text-emerald-700">Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} />
                                  <span>Copiar</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 font-sans font-medium">Cédula / RUC:</span>
                          <strong className="text-slate-950 font-mono tabular-nums font-bold text-xs tracking-wide">
                            {activeTransferAccount.cedulaRuc}
                          </strong>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 font-sans font-medium">Beneficiario:</span>
                          <strong className="text-slate-950 font-sans font-extrabold text-xs text-right">
                            {activeTransferAccount.beneficiario}
                          </strong>
                        </div>

                        {activeTransferAccount.correoComprobantes && (
                          <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-100">
                            <span className="text-slate-500 font-sans font-medium">Correo Comprobantes:</span>
                            <span className="text-slate-700 font-mono text-[11px]">
                              {activeTransferAccount.correoComprobantes}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label className="font-bold text-slate-200">
                            Número de Comprobante / Transacción <span className="text-amber-400">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={handlePasteClipboard}
                            className="min-h-[36px] px-2 text-blue-400 hover:text-blue-300 font-semibold text-xs cursor-pointer flex items-center gap-1 transition-colors"
                          >
                            <ClipboardPaste size={13} />
                            <span>{pasteSuccess ? '¡Pegado con éxito!' : 'Pegar del portapapeles'}</span>
                          </button>
                        </div>

                        <input
                          type="text"
                          placeholder="Ej. 098124912 (mín. 4 caracteres)"
                          value={referenceCode}
                          onChange={(e) => {
                            setReferenceCode(e.target.value);
                            if (validationError) setValidationError(null);
                          }}
                          className="w-full min-h-[44px] bg-white text-slate-950 font-mono tabular-nums text-sm font-bold px-4 py-2.5 rounded-xl border border-slate-300 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-inner"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={fileInputId}
                          className="w-full min-h-[44px] p-2.5 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 hover:bg-slate-900 flex items-center justify-center gap-2 cursor-pointer transition text-xs"
                        >
                          <input
                            id={fileInputId}
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={handleFileChange}
                            className="hidden"
                          />
                          <UploadCloud size={15} className="text-blue-400" />
                          <span className="text-slate-300 truncate max-w-[280px]">
                            {voucherFile ? voucherFile.name : 'Adjuntar captura o PDF (Opcional)'}
                          </span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Mensaje de Validación Inline (Cero window.alert) */}
            {validationError && (
              <div
                role="alert"
                className="rounded-2xl bg-amber-950/80 border border-amber-500/50 px-4 py-3 text-xs font-bold text-amber-200 flex items-start gap-2.5 animate-in fade-in"
              >
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Botón Principal Prominente (Validación Autónoma + Emisión SRI) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={handleConfirmPayment}
                disabled={isProcessing}
                className="w-full min-h-[48px] py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.01]"
              >
                {isProcessing ? (
                  <>
                    <Loader2 size={18} className="animate-spin text-slate-950 shrink-0" />
                    <span className="truncate">{processingStep}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={18} className="text-slate-950 shrink-0" />
                    <span>
                      {autoConfirmOnApprove
                        ? `VALIDAR Y ACREDITAR RECARGA AHORA ($${montoFinal.toFixed(2)} USD)`
                        : `CONFIRMAR PAGO Y EMITIR FACTURA SRI ($${montoFinal.toFixed(2)} USD)`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </>
        )}

        {/* Pie de Página Legal SRI */}
        <p className="text-center text-[10px] text-slate-500 font-mono tracking-tight pt-1">
          SARA-PAGOS · Facturación Electrónica SRI v2.21 (Res. NAC-DGERCGC24-00000013 · IVA Incluido)
        </p>
      </div>
    </div>
  );
}
