'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Gift,
  Globe2,
  Loader2,
  MapPin,
  PauseCircle,
  PlayCircle,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ECUADOR_PROVINCIAS_CIUDADES,
  LISTA_PROVINCIAS_ECUADOR,
  computeNotificationExecutionStatus,
  formatAudienceLabel,
  formatZoneLabel,
  normalizeText,
  type GobeeAudienceTarget,
  type GobeeExecutionStatus,
  type GobeeScheduledNotification,
  type GobeeZoneScope,
} from '@/lib/gobee/ecuadorGeoCatalog';
import {
  createScheduledGobeeNotificationAction,
  deleteGobeeNotificationAction,
  listAdminGobeeNotificationsAction,
  togglePauseGobeeNotificationAction,
} from '@/app/actions/gobeeNotificationsActions';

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

function statusBadgeMeta(status: GobeeExecutionStatus): { label: string; classes: string } {
  switch (status) {
    case 'en_ejecucion':
      return {
        label: 'En Ejecución Automática',
        classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'programada':
      return {
        label: 'Programada (En Espera)',
        classes: 'bg-blue-100 text-blue-800 border-blue-200',
      };
    case 'pausada':
      return {
        label: 'Pausada Manualmente',
        classes: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    default:
      return {
        label: 'Finalizada (Histórico)',
        classes: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

export default function AdminGobeeNotificationsPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const defaultStart = useMemo(() => toLocalDatetimeInput(new Date()), []);
  const defaultEnd = useMemo(
    () => toLocalDatetimeInput(new Date(Date.now() + 7 * 86400000)),
    []
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notifications, setNotifications] = useState<GobeeScheduledNotification[]>([]);

  // Campos del formulario de nueva notificación programada y zonificada
  const [titulo, setTitulo] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [audiencia, setAudiencia] = useState<GobeeAudienceTarget>('ambos');
  const [fechaInicio, setFechaInicio] = useState(defaultStart);
  const [fechaFin, setFechaFin] = useState(defaultEnd);
  const [alcanceZona, setAlcanceZona] = useState<GobeeZoneScope>('todos');
  const [pais, setPais] = useState('Ecuador');
  const [provincia, setProvincia] = useState('Loja');
  const [ciudad, setCiudad] = useState('Loja');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Estados de Filtros Avanzados
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterAudience, setFilterAudience] = useState<'todos' | GobeeAudienceTarget>('todos');
  const [filterZoneScope, setFilterZoneScope] = useState<'todas' | GobeeZoneScope>('todas');
  const [filterProvincia, setFilterProvincia] = useState('');
  const [filterCiudad, setFilterCiudad] = useState('');
  const [filterStatus, setFilterStatus] = useState<'todos' | GobeeExecutionStatus>('todos');

  const citiesForSelectedProvince = useMemo(() => {
    return ECUADOR_PROVINCIAS_CIUDADES[provincia] || [];
  }, [provincia]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listAdminGobeeNotificationsAction();
      if (res.success) {
        setNotifications(res.notifications);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // Enriquecer con estado calculado en tiempo real y aplicar filtros
  const now = new Date();
  const enrichedList = useMemo(() => {
    return notifications.map((n) => ({
      ...n,
      computedStatus: computeNotificationExecutionStatus(n, now),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications]);

  const filteredList = useMemo(() => {
    return enrichedList.filter((item) => {
      // 1. Filtro por audiencia (Pasajero, Conductor o Ambos)
      if (filterAudience !== 'todos' && item.audiencia !== filterAudience) {
        return false;
      }

      // 2. Filtro por tipo de zonificación
      if (filterZoneScope !== 'todas' && item.alcanceZona !== filterZoneScope) {
        return false;
      }

      // 3. Filtro por Provincia específica
      if (
        filterProvincia.trim() &&
        normalizeText(item.provincia) !== normalizeText(filterProvincia)
      ) {
        return false;
      }

      // 4. Filtro por Ciudad específica (búsqueda parcial o exacta)
      if (
        filterCiudad.trim() &&
        !normalizeText(item.ciudad).includes(normalizeText(filterCiudad))
      ) {
        return false;
      }

      // 5. Filtro por Estado de ejecución automática
      if (filterStatus !== 'todos' && item.computedStatus !== filterStatus) {
        return false;
      }

      // 6. Filtro por Rango de Fechas (intersección con fechaInicio / fechaFin)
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
    enrichedList,
    filterAudience,
    filterZoneScope,
    filterProvincia,
    filterCiudad,
    filterStatus,
    filterDateFrom,
    filterDateTo,
  ]);

  // Exportación a Excel (.xlsx) respetando los filtros aplicados
  const exportFilteredToExcel = useCallback(async () => {
    const XLSX = await import('xlsx');
    const rows = filteredList.map((n) => ({
      Código: n.id,
      Título: n.titulo,
      Mensaje: n.mensaje,
      'Dirigido A': formatAudienceLabel(n.audiencia),
      'Nivel Zonificación': n.alcanceZona.toUpperCase(),
      'Zona / Ubicación': formatZoneLabel(n),
      País: n.pais || 'Ecuador',
      Provincia: n.provincia || 'Todas',
      Ciudad: n.ciudad || 'Todas',
      'Fecha Inicio': formatReadableDateTime(n.fechaInicio),
      'Fecha Final': formatReadableDateTime(n.fechaFin),
      'Bono Billetera':
        n.bonoRecargaMinUSD && n.bonoRegaloUSD
          ? `Recarga $${n.bonoRecargaMinUSD} -> +$${n.bonoRegaloUSD}`
          : 'Informativa',
      'Estado Automático': statusBadgeMeta(n.computedStatus).label,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Notificaciones_GoBee');
    XLSX.writeFile(wb, `Notificaciones_Sara_Viajes_GoBee_${new Date().toISOString().slice(0, 10)}.xlsx`);
    onToast?.(`Reporte Excel generado (${rows.length} notificaciones).`);
  }, [filteredList, onToast]);

  // Exportación a PDF (.pdf) respetando los filtros aplicados
  const exportFilteredToPDF = useCallback(async () => {
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');

    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(15);
    doc.text('GRUPO SARA · Reporte de Notificaciones Sara-Viajes (GoBee)', 14, 15);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Generado: ${new Date().toLocaleString('es-EC')} · Registros exportados: ${filteredList.length}`,
      14,
      21
    );

    const head = [
      [
        'Código',
        'Título',
        'Dirigido a',
        'Zonificación',
        'Fecha Inicio',
        'Fecha Final',
        'Bono Promo',
        'Estado',
      ],
    ];

    const body = filteredList.map((n) => [
      n.id,
      n.titulo,
      formatAudienceLabel(n.audiencia),
      formatZoneLabel(n),
      formatReadableDateTime(n.fechaInicio),
      formatReadableDateTime(n.fechaFin),
      n.bonoRecargaMinUSD && n.bonoRegaloUSD
        ? `$${n.bonoRecargaMinUSD} -> +$${n.bonoRegaloUSD}`
        : '—',
      statusBadgeMeta(n.computedStatus).label,
    ]);

    autoTable(doc, {
      head,
      body,
      startY: 26,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [15, 23, 42] },
    });

    doc.save(`Notificaciones_Sara_Viajes_GoBee_${new Date().toISOString().slice(0, 10)}.pdf`);
    onToast?.(`Reporte PDF generado (${filteredList.length} notificaciones).`);
  }, [filteredList, onToast]);

  // Conectar también los botones superiores Excel / PDF de la cabecera de /admin/fletes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHeaderExcel = () => exportFilteredToExcel();
    const onHeaderPdf = () => exportFilteredToPDF();
    window.addEventListener('gobee-export-notifications-excel', onHeaderExcel);
    window.addEventListener('gobee-export-notifications-pdf', onHeaderPdf);
    return () => {
      window.removeEventListener('gobee-export-notifications-excel', onHeaderExcel);
      window.removeEventListener('gobee-export-notifications-pdf', onHeaderPdf);
    };
  }, [exportFilteredToExcel, exportFilteredToPDF]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await createScheduledGobeeNotificationAction({
        titulo,
        mensaje,
        audiencia,
        fechaInicio,
        fechaFin,
        alcanceZona,
        pais,
        provincia,
        ciudad,
      });

      if (res.success) {
        setTitulo('');
        setMensaje('');
        onToast?.('Notificación almacenada y configurada para ejecución automática.');
        loadList();
      } else if (res.error) {
        onToast?.(res.error);
      }
    } catch (err: unknown) {
      onToast?.(
        err instanceof Error
          ? err.message
          : 'Error inesperado al guardar la notificación. Intenta nuevamente.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePause = async (id: string) => {
    const res = await togglePauseGobeeNotificationAction(id);
    if (res.success) {
      onToast?.('Estado de ejecución actualizado.');
      loadList();
    }
  };

  const handleDelete = async (id: string) => {
    const res = await deleteGobeeNotificationAction(id);
    setConfirmDeleteId(null);
    if (res.success) {
      onToast?.('Notificación eliminada del registro.');
      loadList();
    }
  };

  const resetFilters = () => {
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterAudience('todos');
    setFilterZoneScope('todas');
    setFilterProvincia('');
    setFilterCiudad('');
    setFilterStatus('todos');
  };

  const countActive = enrichedList.filter((i) => i.computedStatus === 'en_ejecucion').length;
  const countScheduled = enrichedList.filter((i) => i.computedStatus === 'programada').length;
  const countFinished = enrichedList.filter((i) => i.computedStatus === 'finalizada').length;

  return (
    <div className="space-y-6 pb-10">
      {/* ===================================================================== */}
      {/* 1. TARJETAS KPI DE EJECUCIÓN AUTOMÁTICA                               */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-slate-950 text-white p-5 border border-slate-800">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-400">
            <span>Total Almacenadas</span>
            <Bell className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-mono tabular-nums text-3xl font-black mt-2">
            {enrichedList.length}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Historial completo en base de datos</p>
        </div>

        <div className="rounded-2xl bg-emerald-950 text-white p-5 border border-emerald-700/50">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-emerald-300">
            <span>En Ejecución Ahora</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-mono tabular-nums text-3xl font-black text-emerald-300 mt-2">
            {countActive}
          </div>
          <p className="text-[11px] text-emerald-200/80 mt-1">Visibles hoy en las campanitas</p>
        </div>

        <div className="rounded-2xl bg-blue-950 text-white p-5 border border-blue-700/50">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-blue-300">
            <span>Programadas</span>
            <Clock className="w-4 h-4 text-blue-400" />
          </div>
          <div className="font-mono tabular-nums text-3xl font-black text-blue-200 mt-2">
            {countScheduled}
          </div>
          <p className="text-[11px] text-blue-200/80 mt-1">Se activarán solas en su fecha inicio</p>
        </div>

        <div className="rounded-2xl bg-white p-5 border border-slate-200">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
            <span>Finalizadas</span>
            <Calendar className="w-4 h-4 text-slate-400" />
          </div>
          <div className="font-mono tabular-nums text-3xl font-black text-slate-900 mt-2">
            {countFinished}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Cerradas automáticamente en fecha fin</p>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2. FORMULARIO DE PROGRAMACIÓN AUTOMÁTICA Y ZONIFICACIÓN               */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PlusCircle className="w-5 h-5 text-amber-500" />
            <div>
              <h2 className="font-bold text-slate-900 text-base">
                Programar Nueva Notificación Automática y Zonificada
              </h2>
              <p className="text-xs text-slate-500">
                El sistema activará y desactivará el mensaje automáticamente según la ventana de fechas y la ubicación configurada.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setTitulo('🔔 Aviso Operativo Loja: Cobertura 24/7 y Alta Demanda');
              setMensaje(
                'Flota GoBee reforzada en todos los sectores urbanos e intercantonales de Loja. Solicita tu viaje seguro o conéctate en horas pico.'
              );
              setAudiencia('ambos');
              setAlcanceZona('provincia');
              setPais('Ecuador');
              setProvincia('Loja');
              setCiudad('Loja');
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Cargar ejemplo zonificado</span>
          </button>
        </div>

        <form onSubmit={handleCreate} className="p-6 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Columna izquierda: Contenido y Destinatario */}
            <div className="lg:col-span-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  ¿A quién va dirigida? (Audiencia)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'pasajero', label: 'Pasajeros' },
                      { id: 'conductor', label: 'Conductores' },
                      { id: 'ambos', label: 'Ambos' },
                    ] as { id: GobeeAudienceTarget; label: string }[]
                  ).map((opt) => {
                    const active = audiencia === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAudiencia(opt.id)}
                        className={`min-h-[42px] rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-amber-400 border-slate-900 shadow-xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Título de la Notificación
                </label>
                <input
                  type="text"
                  required
                  maxLength={110}
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej: 🎁 Bono Fin de Semana en Cuenca o Alerta de Alta Demanda"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                  Mensaje Completo
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={500}
                  value={mensaje}
                  onChange={(e) => setMensaje(e.target.value)}
                  placeholder="Escribe el detalle claro que verán en su campanita..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-amber-500 focus:outline-none resize-none"
                />
              </div>
            </div>

            {/* Columna derecha: Fechas Automáticas + Zonificación Geográfica */}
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
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-800 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-600 mb-1.5">
                    Fecha y Hora Final (Auto-Cierra)
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={fechaFin}
                    onChange={(e) => setFechaFin(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-800 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Selector de Nivel de Zonificación */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="block text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                  <Globe2 className="w-4 h-4 text-amber-600" />
                  <span>Zonificación Geográfica</span>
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
                        className={`min-h-[38px] rounded-xl text-xs font-bold border cursor-pointer ${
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
                        className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold"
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
                          className="w-full px-2.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold"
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
                          list="gobee-ciudades-ecuador"
                          value={ciudad}
                          onChange={(e) => setCiudad(e.target.value)}
                          placeholder="Ej: Loja o Cariamanga"
                          className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold"
                        />
                        <datalist id="gobee-ciudades-ecuador">
                          {citiesForSelectedProvince.map((c) => (
                            <option key={c} value={c} />
                          ))}
                        </datalist>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Nota informativa de separación limpia con la viñeta Promociones */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-600">
                <Gift className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Los porcentajes de primera recarga, montos oficiales ($5, $10, $20, $30, $50) y bonos financieros se administran de forma exclusiva en la viñeta{' '}
                  <strong className="text-slate-900">Promociones</strong>.
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[46px] px-7 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs sm:text-sm inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 text-amber-400" />}
              <span>Guardar y Programar Ejecución Automática</span>
            </button>
          </div>
        </form>
      </div>

      {/* ===================================================================== */}
      {/* 3. BARRA DE FILTROS (FECHAS, DESTINATARIO, ZONAS) + EXCEL / PDF       */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-amber-600" />
            <h3 className="font-bold text-slate-900 text-sm">
              Filtros de Auditoría, Zonificación y Exportación ({filteredList.length} resultados)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpiar Filtros</span>
            </button>

            <button
              type="button"
              onClick={loadList}
              className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refrescar</span>
            </button>

            <button
              type="button"
              onClick={exportFilteredToExcel}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Descargar Excel</span>
            </button>

            <button
              type="button"
              onClick={exportFilteredToPDF}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Descargar PDF</span>
            </button>
          </div>
        </div>

        {/* Controles de Filtro */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Desde Fecha
            </label>
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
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
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Dirigido a
            </label>
            <select
              value={filterAudience}
              onChange={(e) => setFilterAudience(e.target.value as 'todos' | GobeeAudienceTarget)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-bold"
            >
              <option value="todos">Todos (Pasajero/Conductor)</option>
              <option value="pasajero">Solo Pasajeros</option>
              <option value="conductor">Solo Conductores</option>
              <option value="ambos">Ambos Simultáneamente</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Provincia
            </label>
            <select
              value={filterProvincia}
              onChange={(e) => setFilterProvincia(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-bold"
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
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Estado Automático
            </label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'todos' | GobeeExecutionStatus)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-bold"
            >
              <option value="todos">Todos los Estados</option>
              <option value="en_ejecucion">En Ejecución Ahora</option>
              <option value="programada">Programadas</option>
              <option value="finalizada">Finalizadas</option>
              <option value="pausada">Pausadas</option>
            </select>
          </div>
        </div>

        {/* Tabla de Notificaciones Almacenadas */}
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            <span>Cargando notificaciones programadas...</span>
          </div>
        ) : filteredList.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No se encontraron notificaciones con los filtros seleccionados.
          </div>
        ) : (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-bold">
                <tr>
                  <th className="px-4 py-3">Campaña / Mensaje</th>
                  <th className="px-4 py-3">Dirigido a</th>
                  <th className="px-4 py-3">Zonificación</th>
                  <th className="px-4 py-3">Vigencia (Inicio → Fin)</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredList.map((item) => {
                  const badge = statusBadgeMeta(item.computedStatus);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5 max-w-xs">
                        <div className="font-bold text-slate-900">{item.titulo}</div>
                        <div className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                          {item.mensaje}
                        </div>
                        {Boolean(item.bonoRegaloUSD) && (
                          <span className="inline-block mt-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-extrabold font-mono tabular-nums">
                            🎁 {item.bonoRecargaMinUSD ? `Recarga $${item.bonoRecargaMinUSD} → ` : ''}+${Number(item.bonoRegaloUSD).toFixed(2)} Bono
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold">
                          <Users className="w-3.5 h-3.5 text-slate-500" />
                          {item.audiencia === 'pasajero'
                            ? 'Pasajero'
                            : item.audiencia === 'conductor'
                            ? 'Conductor'
                            : 'Ambos'}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700">
                          <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          {formatZoneLabel(item)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap">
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
                              onClick={() => handleDelete(item.id)}
                              className="min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black cursor-pointer"
                            >
                              ¿Confirmar?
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
                              onClick={() => handleTogglePause(item.id)}
                              title={item.pausada ? 'Reanudar ejecución' : 'Pausar notificación'}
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
                              title="Eliminar notificación"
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
