'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Edit3,
  FileSpreadsheet,
  Filter,
  Gift,
  Globe2,
  Loader2,
  MapPin,
  PauseCircle,
  Percent,
  PlayCircle,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_GOBEE_BASE_PROMOS_CONFIG,
  DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD,
  computeMarginSustainabilitySemaphore,
  computePromotionExecutionStatus,
  sanitizeRechargeAmountsList,
  type EffectiveGobeePromotionsSnapshot,
  type GobeeBasePromotionsConfig,
  type GobeePromotionType,
  type GobeeRewardMode,
  type GobeeScheduledPromotion,
} from '@/lib/gobee/gobeePromotionsCatalog';
import {
  deleteScheduledGobeePromotionAction,
  getAdminGobeePromotionsBundleAction,
  saveGobeeBasePromotionsConfigAction,
  togglePauseScheduledGobeePromotionAction,
  upsertScheduledGobeePromotionAction,
} from '@/app/actions/gobeePromotionsActions';
import {
  ECUADOR_PROVINCIAS_CIUDADES,
  LISTA_PROVINCIAS_ECUADOR,
  normalizeText,
  type GobeeExecutionStatus,
  type GobeeZoneScope,
} from '@/lib/gobee/ecuadorGeoCatalog';

function toLocalDatetimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function formatReadableDateTime(val: string): string {
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString('es-EC', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPromoZoneLabel(p: Pick<GobeeScheduledPromotion, 'alcanceZona' | 'pais' | 'provincia' | 'ciudad'>): string {
  if (p.alcanceZona === 'todos') return 'Todos (Global)';
  if (p.alcanceZona === 'pais') return `País: ${p.pais || 'Ecuador'}`;
  if (p.alcanceZona === 'provincia') return `Prov. ${p.provincia || 'Ecuador'}`;
  if (p.alcanceZona === 'ciudad') {
    return `${p.ciudad || 'Ciudad'}${p.provincia ? ` (${p.provincia})` : ''}`;
  }
  return 'Todos';
}

function formatPromotionTypeLabel(tipo: GobeePromotionType): string {
  if (tipo === 'PORCENTAJE_PRIMERA_RECARGA') return '% Primera Recarga por Fechas';
  if (tipo === 'BONO_RECARGA_GENERAL') return 'Bono / % Recarga General';
  return '1er Viaje Gratis por Fechas';
}

function formatPromotionBenefitSummary(p: GobeeScheduledPromotion): string {
  if (p.tipo === 'PRIMER_VIAJE_REGISTRO') {
    return `$${Number(p.valorFijoUSD || 2.5).toFixed(2)} USD Gratis (1er Viaje)`;
  }
  if (p.rewardMode === 'PORCENTAJE') {
    const minStr = p.recargaMinimaUSD > 0 ? ` · Mín. $${p.recargaMinimaUSD.toFixed(2)}` : '';
    const capStr = p.topeMaximoBonoUSD ? ` · Tope $${p.topeMaximoBonoUSD.toFixed(2)}` : '';
    return `+${Number(p.valorPorcentaje || 0)}% extra${minStr}${capStr}`;
  }
  const minStr = p.recargaMinimaUSD > 0 ? ` (desde $${p.recargaMinimaUSD.toFixed(2)})` : '';
  return `+$${Number(p.valorFijoUSD || 0).toFixed(2)} USD fijo${minStr}`;
}

function statusBadgeMeta(status: GobeeExecutionStatus): { label: string; classes: string } {
  switch (status) {
    case 'en_ejecucion':
      return {
        label: 'En Ejecución Ahora',
        classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'programada':
      return {
        label: 'Programada',
        classes: 'bg-blue-100 text-blue-800 border-blue-200',
      };
    case 'pausada':
      return {
        label: 'Pausada',
        classes: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    default:
      return {
        label: 'Finalizada',
        classes: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

export default function AdminGobeePromotionsPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const campaignFormRef = useRef<HTMLDivElement | null>(null);
  const defaultStart = useMemo(() => toLocalDatetimeInput(new Date()), []);
  const defaultEnd = useMemo(
    () => toLocalDatetimeInput(new Date(Date.now() + 14 * 86400000)),
    []
  );

  const [loading, setLoading] = useState(true);
  const [savingBase, setSavingBase] = useState(false);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [effectiveNow, setEffectiveNow] = useState<EffectiveGobeePromotionsSnapshot>({
    rechargeAmountsUSD: [...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD],
    amountsSourceLabel: 'Configuración Base Permanente',
    welcomeFreeRideEnabled: DEFAULT_GOBEE_BASE_PROMOS_CONFIG.welcomeFreeRideEnabled,
    welcomeFreeRideUSD: DEFAULT_GOBEE_BASE_PROMOS_CONFIG.welcomeFreeRideUSD,
    welcomeCampaignTitle: 'Bono de Bienvenida · 1er Viaje Gratis',
    firstRechargeEnabled: DEFAULT_GOBEE_BASE_PROMOS_CONFIG.firstRechargeBonusEnabled,
    firstRechargePct: DEFAULT_GOBEE_BASE_PROMOS_CONFIG.firstRechargeBonusPct,
    firstRechargeMinUSD: DEFAULT_GOBEE_BASE_PROMOS_CONFIG.firstRechargeMinUSD,
    firstRechargeMaxBonusUSD: DEFAULT_GOBEE_BASE_PROMOS_CONFIG.firstRechargeMaxBonusUSD,
    firstRechargeCampaignTitle: `Bono Primera Recarga (+${DEFAULT_GOBEE_BASE_PROMOS_CONFIG.firstRechargeBonusPct}%)`,
    activeGeneralReloadPromo: null,
    maxPromoPerTripUSD: DEFAULT_GOBEE_BASE_PROMOS_CONFIG.maxPromoPerTripUSD,
  });

  const [scheduledPromotions, setScheduledPromotions] = useState<GobeeScheduledPromotion[]>([]);

  // =========================================================================
  // ESTADO SECCIÓN 1: CONFIGURACIÓN BASE PERMANENTE
  // =========================================================================
  const [baseAmounts, setBaseAmounts] = useState<number[]>([
    ...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD,
  ]);
  const [newBaseAmountInput, setNewBaseAmountInput] = useState<string>('');
  const [welcomeEnabled, setWelcomeEnabled] = useState<boolean>(true);
  const [welcomeUSD, setWelcomeUSD] = useState<number>(2.5);
  const [firstRechargeEnabled, setFirstRechargeEnabled] = useState<boolean>(true);
  const [firstRechargePct, setFirstRechargePct] = useState<number>(20);
  const [firstRechargeMinUSD, setFirstRechargeMinUSD] = useState<number>(5);
  const [firstRechargeMaxBonusUSD, setFirstRechargeMaxBonusUSD] = useState<number>(20);
  const [maxPromoPerTripUSD, setMaxPromoPerTripUSD] = useState<number>(3.0);

  // =========================================================================
  // ESTADO SECCIÓN 2: FORMULARIO CAMPAÑA TEMPORAL POR FECHAS
  // =========================================================================
  const [editingId, setEditingId] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<string>('');
  const [titulo, setTitulo] = useState<string>('');
  const [descripcion, setDescripcion] = useState<string>('');
  const [tipo, setTipo] = useState<GobeePromotionType>('PORCENTAJE_PRIMERA_RECARGA');
  const [rewardMode, setRewardMode] = useState<GobeeRewardMode>('PORCENTAJE');
  const [valorPorcentaje, setValorPorcentaje] = useState<number>(25);
  const [valorFijoUSD, setValorFijoUSD] = useState<number>(3.0);
  const [recargaMinimaUSD, setRecargaMinimaUSD] = useState<number>(5);
  const [topeMaximoBonoUSD, setTopeMaximoBonoUSD] = useState<number>(20);
  const [useOverrideAmounts, setUseOverrideAmounts] = useState<boolean>(false);
  const [overrideAmounts, setOverrideAmounts] = useState<number[]>([
    ...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD,
  ]);
  const [newOverrideAmountInput, setNewOverrideAmountInput] = useState<string>('');
  const [fechaInicio, setFechaInicio] = useState<string>(defaultStart);
  const [fechaFin, setFechaFin] = useState<string>(defaultEnd);
  const [prioridad, setPrioridad] = useState<number>(20);
  const [alcanceZona, setAlcanceZona] = useState<GobeeZoneScope>('todos');
  const [pais, setPais] = useState<string>('Ecuador');
  const [provincia, setProvincia] = useState<string>('Loja');
  const [ciudad, setCiudad] = useState<string>('Loja');
  const [autoNotifyPassengers, setAutoNotifyPassengers] = useState<boolean>(true);

  // =========================================================================
  // ESTADO SECCIÓN 3: FILTROS AVANZADOS Y EXPORTACIÓN
  // =========================================================================
  const [filterText, setFilterText] = useState<string>('');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [filterTipo, setFilterTipo] = useState<'todos' | GobeePromotionType>('todos');
  const [filterProvincia, setFilterProvincia] = useState<string>('');
  const [filterCiudad, setFilterCiudad] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'todos' | GobeeExecutionStatus>('todos');

  const applyBaseConfigToState = (cfg: GobeeBasePromotionsConfig) => {
    setBaseAmounts(sanitizeRechargeAmountsList(cfg.rechargeAmountsUSD));
    setWelcomeEnabled(cfg.welcomeFreeRideEnabled);
    setWelcomeUSD(cfg.welcomeFreeRideUSD);
    setFirstRechargeEnabled(cfg.firstRechargeBonusEnabled);
    setFirstRechargePct(cfg.firstRechargeBonusPct);
    setFirstRechargeMinUSD(cfg.firstRechargeMinUSD);
    setFirstRechargeMaxBonusUSD(cfg.firstRechargeMaxBonusUSD);
    setMaxPromoPerTripUSD(cfg.maxPromoPerTripUSD || 3.0);
  };

  const loadBundle = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdminGobeePromotionsBundleAction();
      if (res.success) {
        applyBaseConfigToState(res.baseConfig);
        setScheduledPromotions(res.scheduledPromotions);
        setEffectiveNow(res.effectiveNow);
      } else if (res.error) {
        onToast?.(res.error);
      }
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadBundle();
  }, [loadBundle]);

  const citiesForSelectedProvince = useMemo(() => {
    return ECUADOR_PROVINCIAS_CIUDADES[provincia] || [];
  }, [provincia]);

  const baseSustainability = useMemo(
    () => computeMarginSustainabilitySemaphore(firstRechargeEnabled ? firstRechargePct : 0),
    [firstRechargeEnabled, firstRechargePct]
  );

  const campaignSustainability = useMemo(
    () =>
      rewardMode === 'PORCENTAJE' && tipo !== 'PRIMER_VIAJE_REGISTRO'
        ? computeMarginSustainabilitySemaphore(valorPorcentaje)
        : null,
    [rewardMode, tipo, valorPorcentaje]
  );

  // =========================================================================
  // MANEJADORES DE CHIPS DE RECARGA BASE Y TEMPORAL
  // =========================================================================
  const handleAddBaseAmount = () => {
    const val = +(Number(newBaseAmountInput) || 0).toFixed(2);
    if (!Number.isFinite(val) || val < 2 || val > 500) {
      onToast?.('Ingresa un monto de recarga válido entre $2.00 y $500.00 USD.');
      return;
    }
    if (baseAmounts.length >= 8 && !baseAmounts.includes(val)) {
      onToast?.('Puedes configurar hasta un máximo de 8 botones de recarga simultáneos.');
      return;
    }
    setBaseAmounts(sanitizeRechargeAmountsList([...baseAmounts, val]));
    setNewBaseAmountInput('');
  };

  const handleRemoveBaseAmount = (target: number) => {
    if (baseAmounts.length <= 1) {
      onToast?.('Debe existir al menos un valor oficial de recarga.');
      return;
    }
    setBaseAmounts(baseAmounts.filter((a) => a !== target));
  };

  const handleRestoreDefaultAmounts = () => {
    setBaseAmounts([...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD]);
    onToast?.('Valores oficiales restaurados a $5, $10, $20, $30 y $50.');
  };

  const handleAddOverrideAmount = () => {
    const val = +(Number(newOverrideAmountInput) || 0).toFixed(2);
    if (!Number.isFinite(val) || val < 2 || val > 500) {
      onToast?.('Ingresa un monto temporal válido entre $2.00 y $500.00 USD.');
      return;
    }
    setOverrideAmounts(sanitizeRechargeAmountsList([...overrideAmounts, val]));
    setNewOverrideAmountInput('');
  };

  const handleRemoveOverrideAmount = (target: number) => {
    if (overrideAmounts.length <= 1) {
      onToast?.('Mantén al menos un monto personalizado o desactiva la opción temporal.');
      return;
    }
    setOverrideAmounts(overrideAmounts.filter((a) => a !== target));
  };

  // =========================================================================
  // GUARDAR CONFIGURACIÓN BASE PERMANENTE
  // =========================================================================
  const handleSaveBaseConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBase(true);
    try {
      const res = await saveGobeeBasePromotionsConfigAction({
        welcomeFreeRideEnabled: welcomeEnabled,
        welcomeFreeRideUSD: welcomeUSD,
        firstRechargeBonusEnabled: firstRechargeEnabled,
        firstRechargeBonusPct: firstRechargePct,
        firstRechargeMinUSD,
        firstRechargeMaxBonusUSD,
        rechargeAmountsUSD: baseAmounts,
        maxPromoPerTripUSD,
      });

      if (res.success) {
        onToast?.('Configuración Base Permanente de Promociones actualizada en vivo.');
        await loadBundle();
      } else if (res.error) {
        onToast?.(res.error);
      }
    } catch (err: unknown) {
      onToast?.(err instanceof Error ? err.message : 'Error inesperado al guardar la configuración.');
    } finally {
      setSavingBase(false);
    }
  };

  // =========================================================================
  // CREAR / EDITAR / PAUSAR / ELIMINAR CAMPAÑAS POR FECHAS
  // =========================================================================
  const resetCampaignForm = () => {
    setEditingId(null);
    setCodigo('');
    setTitulo('');
    setDescripcion('');
    setTipo('PORCENTAJE_PRIMERA_RECARGA');
    setRewardMode('PORCENTAJE');
    setValorPorcentaje(25);
    setValorFijoUSD(3.0);
    setRecargaMinimaUSD(5);
    setTopeMaximoBonoUSD(20);
    setUseOverrideAmounts(false);
    setOverrideAmounts([...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD]);
    setNewOverrideAmountInput('');
    setFechaInicio(defaultStart);
    setFechaFin(defaultEnd);
    setPrioridad(20);
    setAlcanceZona('todos');
    setPais('Ecuador');
    setProvincia('Loja');
    setCiudad('Loja');
    setAutoNotifyPassengers(true);
  };

  const handleSelectType = (nextType: GobeePromotionType) => {
    setTipo(nextType);
    if (nextType === 'PRIMER_VIAJE_REGISTRO') {
      setRewardMode('MONTO_FIJO_USD');
    } else if (nextType === 'PORCENTAJE_PRIMERA_RECARGA') {
      setRewardMode('PORCENTAJE');
    }
  };

  const handleEditCampaign = (item: GobeeScheduledPromotion) => {
    setEditingId(item.id);
    setCodigo(item.codigo || '');
    setTitulo(item.titulo);
    setDescripcion(item.descripcion);
    setTipo(item.tipo);
    setRewardMode(item.tipo === 'PRIMER_VIAJE_REGISTRO' ? 'MONTO_FIJO_USD' : item.rewardMode);
    setValorPorcentaje(item.valorPorcentaje ?? 25);
    setValorFijoUSD(item.valorFijoUSD ?? 3.0);
    setRecargaMinimaUSD(item.recargaMinimaUSD || 5);
    setTopeMaximoBonoUSD(item.topeMaximoBonoUSD ?? 20);
    if (Array.isArray(item.overrideRechargeAmountsUSD) && item.overrideRechargeAmountsUSD.length > 0) {
      setUseOverrideAmounts(true);
      setOverrideAmounts(sanitizeRechargeAmountsList(item.overrideRechargeAmountsUSD));
    } else {
      setUseOverrideAmounts(false);
      setOverrideAmounts([...DEFAULT_GOBEE_RECHARGE_AMOUNTS_USD]);
    }
    setFechaInicio(item.fechaInicio.slice(0, 16));
    setFechaFin(item.fechaFin.slice(0, 16));
    setPrioridad(item.prioridad || 20);
    setAlcanceZona(item.alcanceZona);
    setPais(item.pais || 'Ecuador');
    setProvincia(item.provincia || 'Loja');
    setCiudad(item.ciudad || 'Loja');
    setAutoNotifyPassengers(Boolean(item.autoNotifyPassengers));
    campaignFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCampaign(true);
    try {
      const effectiveMode: GobeeRewardMode =
        tipo === 'PRIMER_VIAJE_REGISTRO'
          ? 'MONTO_FIJO_USD'
          : tipo === 'PORCENTAJE_PRIMERA_RECARGA'
            ? 'PORCENTAJE'
            : rewardMode;

      const res = await upsertScheduledGobeePromotionAction({
        id: editingId || undefined,
        codigo: codigo || undefined,
        titulo,
        descripcion,
        tipo,
        rewardMode: effectiveMode,
        valorPorcentaje: effectiveMode === 'PORCENTAJE' ? valorPorcentaje : undefined,
        valorFijoUSD: effectiveMode === 'MONTO_FIJO_USD' ? valorFijoUSD : undefined,
        recargaMinimaUSD: tipo === 'PRIMER_VIAJE_REGISTRO' ? 0 : recargaMinimaUSD,
        topeMaximoBonoUSD,
        overrideRechargeAmountsUSD: useOverrideAmounts ? overrideAmounts : undefined,
        fechaInicio,
        fechaFin,
        prioridad,
        alcanceZona,
        pais,
        provincia,
        ciudad,
        autoNotifyPassengers,
      });

      if (res.success) {
        onToast?.(
          editingId
            ? 'Campaña promocional actualizada correctamente.'
            : 'Nueva campaña promocional programada con éxito.'
        );
        resetCampaignForm();
        await loadBundle();
      } else if (res.error) {
        onToast?.(res.error);
      }
    } catch (err: unknown) {
      onToast?.(err instanceof Error ? err.message : 'Error inesperado al guardar la campaña.');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleTogglePause = async (id: string) => {
    const res = await togglePauseScheduledGobeePromotionAction(id);
    if (res.success) {
      onToast?.('Estado de campaña promocional actualizado.');
      await loadBundle();
    } else if (res.error) {
      onToast?.(res.error);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    const res = await deleteScheduledGobeePromotionAction(id);
    setConfirmDeleteId(null);
    if (res.success) {
      if (editingId === id) {
        resetCampaignForm();
      }
      onToast?.('Campaña promocional eliminada.');
      await loadBundle();
    } else if (res.error) {
      onToast?.(res.error);
    }
  };

  // =========================================================================
  // ENRIQUECIMIENTO, FILTRADO Y EXPORTACIÓN EXCEL / PDF
  // =========================================================================
  const now = new Date();
  const enrichedPromos = useMemo(() => {
    return scheduledPromotions.map((p) => ({
      ...p,
      computedStatus: computePromotionExecutionStatus(p, now),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduledPromotions]);

  const countActive = enrichedPromos.filter((p) => p.computedStatus === 'en_ejecucion').length;
  const countScheduled = enrichedPromos.filter((p) => p.computedStatus === 'programada').length;

  const filteredPromos = useMemo(() => {
    return enrichedPromos.filter((item) => {
      if (filterText.trim()) {
        const needle = normalizeText(filterText);
        const hay = `${normalizeText(item.codigo)} ${normalizeText(item.titulo)} ${normalizeText(
          item.descripcion
        )}`;
        if (!hay.includes(needle)) return false;
      }

      if (filterTipo !== 'todos' && item.tipo !== filterTipo) {
        return false;
      }

      if (
        filterProvincia.trim() &&
        normalizeText(item.provincia) !== normalizeText(filterProvincia)
      ) {
        return false;
      }

      if (
        filterCiudad.trim() &&
        !normalizeText(item.ciudad).includes(normalizeText(filterCiudad))
      ) {
        return false;
      }

      if (filterStatus !== 'todos' && item.computedStatus !== filterStatus) {
        return false;
      }

      if (filterDateFrom) {
        const fromMs = new Date(`${filterDateFrom}T00:00:00`).getTime();
        const itemEndMs = new Date(item.fechaFin).getTime();
        if (!Number.isNaN(fromMs) && !Number.isNaN(itemEndMs) && itemEndMs < fromMs) {
          return false;
        }
      }

      if (filterDateTo) {
        const toMs = new Date(`${filterDateTo}T23:59:59`).getTime();
        const itemStartMs = new Date(item.fechaInicio).getTime();
        if (!Number.isNaN(toMs) && !Number.isNaN(itemStartMs) && itemStartMs > toMs) {
          return false;
        }
      }

      return true;
    });
  }, [
    enrichedPromos,
    filterText,
    filterTipo,
    filterProvincia,
    filterCiudad,
    filterStatus,
    filterDateFrom,
    filterDateTo,
  ]);

  const resetFilters = () => {
    setFilterText('');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterTipo('todos');
    setFilterProvincia('');
    setFilterCiudad('');
    setFilterStatus('todos');
  };

  const exportPromotionsToExcel = useCallback(async () => {
    const XLSX = await import('xlsx');
    const rows = filteredPromos.map((p) => ({
      ID: p.id,
      Código: p.codigo,
      Título: p.titulo,
      'Tipo de Promoción': formatPromotionTypeLabel(p.tipo),
      Beneficio: formatPromotionBenefitSummary(p),
      'Montos Personalizados':
        p.overrideRechargeAmountsUSD && p.overrideRechargeAmountsUSD.length > 0
          ? p.overrideRechargeAmountsUSD.map((n) => `$${n}`).join(', ')
          : 'Usa Base Oficial',
      Zonificación: formatPromoZoneLabel(p),
      País: p.pais || 'Ecuador',
      Provincia: p.provincia || 'Todas',
      Ciudad: p.ciudad || 'Todas',
      'Fecha Inicio': formatReadableDateTime(p.fechaInicio),
      'Fecha Fin': formatReadableDateTime(p.fechaFin),
      'Aviso Campanita': p.autoNotifyPassengers ? 'Sí (Automático)' : 'No',
      'Estado Automático': statusBadgeMeta(p.computedStatus).label,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Promociones_GoBee');
    XLSX.writeFile(
      wb,
      `Promociones_Sara_Viajes_GoBee_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    onToast?.(`Reporte Excel exportado (${rows.length} promociones).`);
  }, [filteredPromos, onToast]);

  const exportPromotionsToPDF = useCallback(async () => {
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');

    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(15);
    doc.text('GRUPO SARA · Reporte Maestro de Promociones Sara-Viajes (GoBee)', 14, 15);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Generado: ${new Date().toLocaleString('es-EC')} · Base 1er Viaje: $${welcomeUSD.toFixed(
        2
      )} · Base 1ra Recarga: +${firstRechargePct}% · Campañas filtradas: ${filteredPromos.length}`,
      14,
      21
    );

    const head = [
      [
        'Código',
        'Campaña',
        'Tipo',
        'Beneficio',
        'Zonificación',
        'Fecha Inicio',
        'Fecha Fin',
        'Estado',
      ],
    ];

    const body = filteredPromos.map((p) => [
      p.codigo || p.id,
      p.titulo,
      formatPromotionTypeLabel(p.tipo),
      formatPromotionBenefitSummary(p),
      formatPromoZoneLabel(p),
      formatReadableDateTime(p.fechaInicio),
      formatReadableDateTime(p.fechaFin),
      statusBadgeMeta(p.computedStatus).label,
    ]);

    autoTable(doc, {
      head,
      body,
      startY: 26,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save(`Promociones_Sara_Viajes_GoBee_${new Date().toISOString().slice(0, 10)}.pdf`);
    onToast?.(`Reporte PDF exportado (${filteredPromos.length} promociones).`);
  }, [filteredPromos, welcomeUSD, firstRechargePct, onToast]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onExcel = () => exportPromotionsToExcel();
    const onPdf = () => exportPromotionsToPDF();
    window.addEventListener('gobee-export-promotions-excel', onExcel);
    window.addEventListener('gobee-export-promotions-pdf', onPdf);
    return () => {
      window.removeEventListener('gobee-export-promotions-excel', onExcel);
      window.removeEventListener('gobee-export-promotions-pdf', onPdf);
    };
  }, [exportPromotionsToExcel, exportPromotionsToPDF]);

  return (
    <div className="space-y-6 pb-12">
      {/* ===================================================================== */}
      {/* KPIs EN TIEMPO REAL (4 TARJETAS)                                      */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-slate-950 text-white p-5 border border-slate-800">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-400">
            <span>1er Viaje Gratis Vigente Hoy</span>
            <Gift className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-mono tabular-nums text-3xl font-black text-amber-400 mt-2">
            {effectiveNow.welcomeFreeRideEnabled
              ? `$${effectiveNow.welcomeFreeRideUSD.toFixed(2)}`
              : 'Pausado'}
          </div>
          <p className="text-[11px] text-slate-400 mt-1 truncate" title={effectiveNow.welcomeCampaignTitle}>
            {effectiveNow.welcomeCampaignTitle}
          </p>
        </div>

        <div className="rounded-2xl bg-emerald-950 text-white p-5 border border-emerald-700/50">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-emerald-300">
            <span>% Primera Recarga Vigente Hoy</span>
            <Percent className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-mono tabular-nums text-3xl font-black text-emerald-300 mt-2">
            {effectiveNow.firstRechargeEnabled ? `+${effectiveNow.firstRechargePct}%` : '0%'}
          </div>
          <p
            className="text-[11px] text-emerald-200/80 mt-1 truncate"
            title={effectiveNow.firstRechargeCampaignTitle}
          >
            {effectiveNow.firstRechargeCampaignTitle} · Mín. $
            {effectiveNow.firstRechargeMinUSD.toFixed(0)}
          </p>
        </div>

        <div className="rounded-2xl bg-blue-950 text-white p-5 border border-blue-700/50">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-blue-300">
            <span>Valores Oficiales de Recarga Hoy</span>
            <DollarSign className="w-4 h-4 text-blue-400" />
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {effectiveNow.rechargeAmountsUSD.map((amt) => (
              <span
                key={amt}
                className="px-2 py-0.5 rounded-lg bg-blue-900/80 border border-blue-700 font-mono tabular-nums text-xs font-black text-white"
              >
                ${amt}
              </span>
            ))}
          </div>
          <p className="text-[11px] text-blue-200/80 mt-2 truncate">
            {effectiveNow.amountsSourceLabel}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-5 border border-slate-200">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
            <span>Campañas Activas / Programadas</span>
            <Calendar className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-mono tabular-nums text-3xl font-black text-slate-900 mt-2">
            {countActive} <span className="text-slate-400 text-lg font-bold">/ {countScheduled}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {countActive} en ejecución · {countScheduled} en espera ({enrichedPromos.length} total)
          </p>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SECCIÓN 1: CONFIGURACIÓN BASE PERMANENTE                              */}
      {/* ===================================================================== */}
      <form
        onSubmit={handleSaveBaseConfig}
        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
      >
        <div className="bg-slate-950 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-bold text-base">
                1. Configuración Base Permanente de Promociones y Recargas
              </h2>
              <p className="text-xs text-slate-400">
                Reglas estándar que aplican los 365 días del año cuando no hay una campaña temporal superpuesta.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRestoreDefaultAmounts}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar ($5, $10, $20, $30, $50)</span>
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Editor Visual de Chips de Montos Oficiales de Recarga */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-black uppercase text-slate-800">
                  Botonera Oficial de Valores de Recarga ($ USD)
                </label>
                <p className="text-xs text-slate-500">
                  Estos montos aparecen en vivo en la Billetera GoBee del Pasajero para recargar con 1 toque.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-bold text-slate-500">
                {baseAmounts.length} / 8 botones activos
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {baseAmounts.map((amt) => (
                <div
                  key={amt}
                  className="inline-flex items-center gap-2 pl-3.5 pr-2 min-h-[44px] rounded-xl bg-white border-2 border-slate-900 shadow-2xs"
                >
                  <span className="font-mono tabular-nums text-sm font-black text-slate-950">
                    ${amt % 1 === 0 ? amt : amt.toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveBaseAmount(amt)}
                    title={`Quitar monto $${amt}`}
                    className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-red-100 text-slate-600 hover:text-red-700 inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <div className="inline-flex items-center gap-2">
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400">
                    $
                  </span>
                  <input
                    type="number"
                    min={2}
                    max={500}
                    step="1"
                    value={newBaseAmountInput}
                    onChange={(e) => setNewBaseAmountInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddBaseAmount();
                      }
                    }}
                    placeholder="Ej: 100"
                    className="w-28 min-h-[44px] pl-7 pr-3 rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-sm font-bold focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddBaseAmount}
                  className="min-h-[44px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar Monto</span>
                </button>
              </div>
            </div>
          </div>

          {/* Dos columnas: 1er Viaje Gratis + % Primera Recarga Base con Semáforo */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Tarjeta Izquierda: 1er Viaje Gratis Nuevos Pasajeros */}
            <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 bg-white space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    Bono 1er Viaje Gratis (Nuevos Pasajeros)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Se acredita por única vez al crear cuenta de Pasajero en GoBee.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={welcomeEnabled}
                  onClick={() => setWelcomeEnabled(!welcomeEnabled)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-black border transition-colors cursor-pointer ${
                    welcomeEnabled
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 text-slate-600 border-slate-300'
                  }`}
                >
                  {welcomeEnabled ? 'ACTIVO' : 'INACTIVO'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Monto Regalo Registro ($ USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    step="0.25"
                    disabled={!welcomeEnabled}
                    value={welcomeUSD}
                    onChange={(e) => setWelcomeUSD(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-black text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Máx. Bono Usable por Viaje ($ USD)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    step="0.5"
                    value={maxPromoPerTripUSD}
                    onChange={(e) => setMaxPromoPerTripUSD(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-black text-slate-900"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                <span className="font-black">Candado Antifraude Activo:</span> solo aplica a cuentas
                de Pasajero nuevas (verifica email y teléfono únicos, excluyendo cuentas de conductores).
              </div>
            </div>

            {/* Tarjeta Derecha: Promoción Primera Recarga Base + Semáforo Matemático */}
            <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-200 bg-white space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    Promoción Primera Recarga Base (% Saldo Extra)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Porcentaje adicional acreditado automáticamente en la primera recarga histórica del cliente.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={firstRechargeEnabled}
                  onClick={() => setFirstRechargeEnabled(!firstRechargeEnabled)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-black border transition-colors cursor-pointer ${
                    firstRechargeEnabled
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 text-slate-600 border-slate-300'
                  }`}
                >
                  {firstRechargeEnabled ? 'ACTIVO' : 'INACTIVO'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Bono 1ra Recarga (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="1"
                    disabled={!firstRechargeEnabled}
                    value={firstRechargePct}
                    onChange={(e) => setFirstRechargePct(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-black text-emerald-700 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Recarga Mínima ($ USD)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={200}
                    step="1"
                    disabled={!firstRechargeEnabled}
                    value={firstRechargeMinUSD}
                    onChange={(e) => setFirstRechargeMinUSD(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-black text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Tope Máx. Bono ($ USD)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step="1"
                    disabled={!firstRechargeEnabled}
                    value={firstRechargeMaxBonusUSD}
                    onChange={(e) => setFirstRechargeMaxBonusUSD(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 font-mono tabular-nums text-sm font-black text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              {/* Semáforo Matemático de Auto-Sustentabilidad */}
              <div
                className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                  baseSustainability.selfFunded
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                {baseSustainability.selfFunded ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-black">
                    Semáforo Matemático de Auto-Sustentabilidad:{' '}
                    <span className="font-mono tabular-nums">
                      {baseSustainability.netCashMarginPct >= 0
                        ? `+${baseSustainability.netCashMarginPct.toFixed(1)}%`
                        : `${baseSustainability.netCashMarginPct.toFixed(1)}%`}
                    </span>
                  </div>
                  <p className="mt-0.5 leading-relaxed">{baseSustainability.message}</p>
                </div>
              </div>

              {/* Vista Previa Instantánea de Montos de Recarga */}
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-500 mb-2">
                  Vista Previa Instantánea en Billetera del Pasajero (1ra Recarga con{' '}
                  {firstRechargeEnabled ? `+${firstRechargePct}%` : '0%'}):
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {baseAmounts.map((amt) => {
                    const eligible =
                      firstRechargeEnabled && firstRechargePct > 0 && amt >= firstRechargeMinUSD;
                    const rawBonus = eligible ? +(amt * (firstRechargePct / 100)).toFixed(2) : 0;
                    const bonus = +Math.min(rawBonus, firstRechargeMaxBonusUSD || 50).toFixed(2);
                    const totalReceive = +(amt + bonus).toFixed(2);
                    return (
                      <div
                        key={amt}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center"
                      >
                        <div className="text-[11px] font-bold text-slate-500">
                          Paga <span className="font-mono tabular-nums text-slate-900">${amt}</span>
                        </div>
                        <div className="font-mono tabular-nums text-xs font-black text-emerald-700 mt-0.5">
                          +${bonus.toFixed(2)} bono
                        </div>
                        <div className="font-mono tabular-nums text-sm font-black text-slate-950 mt-0.5">
                          =${totalReceive.toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={savingBase}
              className="min-h-[46px] px-6 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {savingBase ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4 text-amber-400" />
              )}
              <span>Guardar Configuración Base Permanente</span>
            </button>
          </div>
        </div>
      </form>

      {/* ===================================================================== */}
      {/* SECCIÓN 2: PROGRAMAR CAMPAÑA TEMPORAL POR FECHAS                      */}
      {/* ===================================================================== */}
      <div
        ref={campaignFormRef}
        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
      >
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PlusCircle className="w-5 h-5 text-amber-500" />
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                {editingId
                  ? `Editando Campaña Temporal (${codigo || editingId})`
                  : '2. Programar Campaña Temporal por Fechas (Activación y Reversión Automática)'}
              </h2>
              <p className="text-xs text-slate-500">
                Durante el rango configurado reemplaza o potencia las reglas base, y al finalizar la fecha vuelve sola a la regla estándar.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetCampaignForm}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar Edición</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setCodigo('FERIADO-LOJA-30');
                setTitulo('🎉 Feriado en Loja: +30% en tu Primera Recarga GoBee');
                setDescripcion(
                  'Recarga desde $5 USD durante este feriado y recibe automáticamente +30% de saldo promocional acreditado al instante.'
                );
                setTipo('PORCENTAJE_PRIMERA_RECARGA');
                setRewardMode('PORCENTAJE');
                setValorPorcentaje(30);
                setRecargaMinimaUSD(5);
                setTopeMaximoBonoUSD(20);
                setAlcanceZona('provincia');
                setPais('Ecuador');
                setProvincia('Loja');
                setCiudad('Loja');
                setAutoNotifyPassengers(true);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Cargar ejemplo por fechas</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveCampaign} className="p-6 space-y-5">
          {/* Selector de Tipo de Campaña */}
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
              Tipo de Promoción Programada
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'PORCENTAJE_PRIMERA_RECARGA',
                    label: '% Primera Recarga por Fechas',
                    desc: 'Ej: subir de 20% a 25% o 30% en temporada especial',
                  },
                  {
                    id: 'BONO_RECARGA_GENERAL',
                    label: 'Bono / % Recarga General',
                    desc: 'Aplica también a pasajeros frecuentes que vuelven a recargar',
                  },
                  {
                    id: 'PRIMER_VIAJE_REGISTRO',
                    label: '1er Viaje Gratis por Fechas',
                    desc: 'Ej: subir bono de registro de $2.50 a $3.50 en lanzamiento',
                  },
                ] as { id: GobeePromotionType; label: string; desc: string }[]
              ).map((opt) => {
                const active = tipo === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectType(opt.id)}
                    className={`min-h-[56px] p-3 rounded-xl text-left border transition-all cursor-pointer ${
                      active
                        ? 'bg-slate-950 text-white border-slate-950 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className={`text-xs font-black ${active ? 'text-amber-400' : 'text-slate-900'}`}>
                      {opt.label}
                    </div>
                    <div className={`text-[11px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Columna Izquierda: Identidad, Modo y Valores Matemáticos */}
            <div className="lg:col-span-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                    Código Promo
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                    placeholder="Ej: NAVIDAD-25"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 font-mono text-xs font-bold uppercase focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                    Título Comercial de la Campaña
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={110}
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    placeholder="Ej: 🎄 Especial Fin de Año: +25% en tu Primera Recarga"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Descripción / Condiciones para el Pasajero
                </label>
                <textarea
                  required
                  rows={2}
                  maxLength={400}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Describe el beneficio claro que verá el pasajero en su billetera y campanita..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none resize-none"
                />
              </div>

              {/* Modo de Recompensa y Parámetros Financieros */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-slate-700">
                    Modalidad del Beneficio
                  </span>
                  {tipo === 'BONO_RECARGA_GENERAL' ? (
                    <div className="inline-flex rounded-xl border border-slate-300 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => setRewardMode('PORCENTAJE')}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-extrabold cursor-pointer ${
                          rewardMode === 'PORCENTAJE'
                            ? 'bg-slate-900 text-amber-400'
                            : 'text-slate-600'
                        }`}
                      >
                        Porcentaje (%)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRewardMode('MONTO_FIJO_USD')}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-extrabold cursor-pointer ${
                          rewardMode === 'MONTO_FIJO_USD'
                            ? 'bg-slate-900 text-amber-400'
                            : 'text-slate-600'
                        }`}
                      >
                        Monto Fijo ($ USD)
                      </button>
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-800 text-[11px] font-black">
                      {tipo === 'PRIMER_VIAJE_REGISTRO' ? 'MONTO FIJO ($ USD)' : 'PORCENTAJE (%)'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {tipo !== 'PRIMER_VIAJE_REGISTRO' &&
                  (tipo === 'PORCENTAJE_PRIMERA_RECARGA' || rewardMode === 'PORCENTAJE') ? (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Porcentaje Bono (%)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step="1"
                        value={valorPorcentaje}
                        onChange={(e) => setValorPorcentaje(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-sm font-black text-emerald-700"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Monto Bono ($ USD)
                      </label>
                      <input
                        type="number"
                        min={0.5}
                        max={100}
                        step="0.5"
                        value={valorFijoUSD}
                        onChange={(e) => setValorFijoUSD(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-sm font-black text-emerald-700"
                      />
                    </div>
                  )}

                  {tipo !== 'PRIMER_VIAJE_REGISTRO' && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Recarga Mín. ($ USD)
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={200}
                        step="1"
                        value={recargaMinimaUSD}
                        onChange={(e) => setRecargaMinimaUSD(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-sm font-bold"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {tipo === 'PRIMER_VIAJE_REGISTRO' ? 'Prioridad (1-100)' : 'Tope Bono ($ USD)'}
                    </label>
                    {tipo === 'PRIMER_VIAJE_REGISTRO' ? (
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={prioridad}
                        onChange={(e) => setPrioridad(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-sm font-bold"
                      />
                    ) : (
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step="1"
                        value={topeMaximoBonoUSD}
                        onChange={(e) => setTopeMaximoBonoUSD(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-sm font-bold"
                      />
                    )}
                  </div>
                </div>

                {campaignSustainability && (
                  <div
                    className={`p-2.5 rounded-xl border text-[11px] font-semibold ${
                      campaignSustainability.selfFunded
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    {campaignSustainability.message}
                  </div>
                )}
              </div>

              {/* Opción de personalizar temporalmente los montos de recarga */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="text-xs font-extrabold text-slate-800">
                    Personalizar temporalmente los montos de recarga durante estas fechas
                  </span>
                  <input
                    type="checkbox"
                    checked={useOverrideAmounts}
                    onChange={(e) => setUseOverrideAmounts(e.target.checked)}
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                </label>

                {useOverrideAmounts && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap gap-2">
                      {overrideAmounts.map((amt) => (
                        <span
                          key={amt}
                          className="inline-flex items-center gap-1.5 pl-3 pr-1.5 min-h-[38px] rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-xs font-black"
                        >
                          ${amt}
                          <button
                            type="button"
                            onClick={() => handleRemoveOverrideAmount(amt)}
                            className="p-1 rounded hover:bg-red-100 text-slate-500 hover:text-red-700 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={2}
                        max={500}
                        value={newOverrideAmountInput}
                        onChange={(e) => setNewOverrideAmountInput(e.target.value)}
                        placeholder="Monto USD"
                        className="w-32 min-h-[44px] px-3 rounded-xl bg-white border border-slate-300 font-mono tabular-nums text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={handleAddOverrideAmount}
                        className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                      >
                        + Agregar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Columna Derecha: Fechas, Zonificación y Notificación Automática */}
            <div className="lg:col-span-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                    Fecha y Hora Inicio (Auto-Activa)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={fechaInicio}
                    onChange={(e) => setFechaInicio(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-800 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                    Fecha y Hora Final (Auto-Revierte)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={fechaFin}
                    onChange={(e) => setFechaFin(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-800 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Zonificación Geográfica */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="block text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                  <Globe2 className="w-4 h-4 text-amber-600" />
                  <span>Zonificación Geográfica de la Campaña</span>
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'todos', label: 'Todos' },
                      { id: 'pais', label: 'Por País' },
                      { id: 'provincia', label: 'Provincia' },
                      { id: 'ciudad', label: 'Ciudad' },
                    ] as { id: GobeeZoneScope; label: string }[]
                  ).map((z) => {
                    const active = alcanceZona === z.id;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => setAlcanceZona(z.id)}
                        className={`min-h-[44px] rounded-xl text-xs font-bold border cursor-pointer ${
                          active
                            ? 'bg-amber-500 text-slate-950 border-amber-500 font-black'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {z.label}
                      </button>
                    );
                  })}
                </div>

                {alcanceZona !== 'todos' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">País</label>
                      <input
                        type="text"
                        value={pais}
                        onChange={(e) => setPais(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-slate-300 text-xs font-bold"
                      />
                    </div>

                    {(alcanceZona === 'provincia' || alcanceZona === 'ciudad') && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Provincia
                        </label>
                        <select
                          value={provincia}
                          onChange={(e) => {
                            const nextProv = e.target.value;
                            setProvincia(nextProv);
                            const firstCity = ECUADOR_PROVINCIAS_CIUDADES[nextProv]?.[0] || '';
                            setCiudad(firstCity);
                          }}
                          className="w-full min-h-[44px] px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold"
                        >
                          {LISTA_PROVINCIAS_ECUADOR.map((prov) => (
                            <option key={prov} value={prov}>
                              {prov}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {alcanceZona === 'ciudad' && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">
                          Ciudad / Cantón
                        </label>
                        <input
                          type="text"
                          list="gobee-promo-ciudades-ecuador"
                          value={ciudad}
                          onChange={(e) => setCiudad(e.target.value)}
                          placeholder="Ej: Loja o Cariamanga"
                          className="w-full min-h-[44px] px-3 rounded-lg bg-white border border-slate-300 text-xs font-bold"
                        />
                        <datalist id="gobee-promo-ciudades-ecuador">
                          {citiesForSelectedProvince.map((c) => (
                            <option key={c} value={c} />
                          ))}
                        </datalist>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Switch Sincronización con Campanita de Pasajeros */}
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoNotifyPassengers}
                    onChange={(e) => setAutoNotifyPassengers(e.target.checked)}
                    className="mt-1 w-4 h-4 rounded accent-amber-600"
                  />
                  <div>
                    <div className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                      <BellRing className="w-4 h-4 text-amber-700" />
                      <span>
                        Enviar notificación automática a la campanita de Pasajeros durante esta campaña
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-900/80 mt-0.5">
                      Sincroniza automáticamente el aviso promocional en la campanita de los pasajeros de la zona elegida y lo cierra al expirar la fecha fin.
                    </p>
                  </div>
                </label>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={savingCampaign}
              className="min-h-[46px] px-7 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {savingCampaign ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Clock className="w-4 h-4" />
              )}
              <span>
                {editingId
                  ? 'Guardar Cambios de Campaña'
                  : 'Programar Campaña Promocional por Fechas'}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* ===================================================================== */}
      {/* SECCIÓN 3: FILTROS AVANZADOS, LISTADO Y EXPORTACIÓN EXCEL / PDF       */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-amber-600" />
            <h3 className="font-bold text-slate-900 text-sm">
              3. Historial, Filtros y Exportación de Campañas ({filteredPromos.length} resultados)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar Filtros</span>
            </button>

            <button
              type="button"
              onClick={loadBundle}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refrescar</span>
            </button>

            <button
              type="button"
              onClick={exportPromotionsToExcel}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Descargar Excel</span>
            </button>

            <button
              type="button"
              onClick={exportPromotionsToPDF}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Descargar PDF</span>
            </button>
          </div>
        </div>

        {/* Controles de Filtro (7 dimensiones) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Buscar Texto
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Código o título..."
                className="w-full min-h-[44px] pl-8 pr-3 rounded-lg border border-slate-300 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Desde Fecha
            </label>
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Hasta Fecha
            </label>
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Tipo de Promoción
            </label>
            <select
              value={filterTipo}
              onChange={(e) => setFilterTipo(e.target.value as 'todos' | GobeePromotionType)}
              className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 text-xs font-bold"
            >
              <option value="todos">Todos los Tipos</option>
              <option value="PORCENTAJE_PRIMERA_RECARGA">% Primera Recarga</option>
              <option value="BONO_RECARGA_GENERAL">Bono / % General</option>
              <option value="PRIMER_VIAJE_REGISTRO">1er Viaje Gratis</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Provincia
            </label>
            <select
              value={filterProvincia}
              onChange={(e) => setFilterProvincia(e.target.value)}
              className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 text-xs font-bold"
            >
              <option value="">Todas las Provincias</option>
              {LISTA_PROVINCIAS_ECUADOR.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Ciudad / Cantón
            </label>
            <input
              type="text"
              value={filterCiudad}
              onChange={(e) => setFilterCiudad(e.target.value)}
              placeholder="Ej: Loja, Quito..."
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Estado Automático
            </label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'todos' | GobeeExecutionStatus)}
              className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 text-xs font-bold"
            >
              <option value="todos">Todos los Estados</option>
              <option value="en_ejecucion">En Ejecución Ahora</option>
              <option value="programada">Programada</option>
              <option value="finalizada">Finalizada</option>
              <option value="pausada">Pausada</option>
            </select>
          </div>
        </div>

        {/* Tabla de Campañas Programadas */}
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            <span>Cargando campañas promocionales...</span>
          </div>
        ) : filteredPromos.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No se encontraron campañas promocionales con los filtros seleccionados.
          </div>
        ) : (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-bold">
                <tr>
                  <th className="px-4 py-3">Campaña / Código</th>
                  <th className="px-4 py-3">Tipo & Beneficio</th>
                  <th className="px-4 py-3">Zonificación</th>
                  <th className="px-4 py-3">Vigencia (Inicio → Fin)</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPromos.map((item) => {
                  const badge = statusBadgeMeta(item.computedStatus);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5 max-w-xs">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-400 font-mono text-[10px] font-black">
                            {item.codigo || item.id}
                          </span>
                          {item.autoNotifyPassengers && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                              🔔 Campanita
                            </span>
                          )}
                        </div>
                        <div className="font-bold text-slate-900 mt-1">{item.titulo}</div>
                        <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                          {item.descripcion}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="text-xs font-bold text-slate-700">
                          {formatPromotionTypeLabel(item.tipo)}
                        </div>
                        <div className="font-mono tabular-nums text-xs font-black text-emerald-700 mt-0.5">
                          {formatPromotionBenefitSummary(item)}
                        </div>
                        {item.overrideRechargeAmountsUSD &&
                          item.overrideRechargeAmountsUSD.length > 0 && (
                            <div className="text-[11px] font-mono text-blue-700 mt-1">
                              Botonera: {item.overrideRechargeAmountsUSD.map((a) => `$${a}`).join(', ')}
                            </div>
                          )}
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700">
                          <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          {formatPromoZoneLabel(item)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        <div>Inicio: {formatReadableDateTime(item.fechaInicio)}</div>
                        <div>Final: {formatReadableDateTime(item.fechaFin)}</div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(item.id)}
                              className="min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black cursor-pointer"
                            >
                              ¿Confirmar eliminar?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEditCampaign(item)}
                              title="Editar campaña"
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleTogglePause(item.id)}
                              title={item.pausada ? 'Reanudar campaña' : 'Pausar campaña'}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            >
                              {item.pausada ? (
                                <PlayCircle className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <PauseCircle className="w-4 h-4 text-amber-600" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              title="Eliminar campaña"
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-red-50 hover:bg-red-100 text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
