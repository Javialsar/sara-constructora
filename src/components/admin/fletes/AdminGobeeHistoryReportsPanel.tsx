'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  RefreshCw,
  Search,
  Truck,
  Users,
} from 'lucide-react';

interface HistoryDriverRow {
  id: string;
  name: string;
  phone: string;
  plate: string;
  vehicle: string;
  status: string;
  province: string;
  city: string;
  walletBalance: number;
  tripsInRange: number;
  completedInRange: number;
  revenueInRangeUsd: number;
  registeredAt: string | null;
  lastActiveAt: string | null;
}

interface HistoryClientRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  province: string;
  city: string;
  sector: string;
  totalTrips: number;
  completedTrips: number;
  totalSpentUsd: number;
  lastOrigin: string;
  lastDestination: string;
  lastTripAt: string | null;
  isTopVip: boolean;
}

interface HistoryTripRow {
  id: string;
  createdAt: string;
  vertical: string;
  origen: string;
  destino: string;
  status: string;
  tarifa: number;
  conductorNombre: string;
  conductorPlaca: string;
  distanciaKm: number;
}

type HistorySubTab = 'conductores' | 'clientes' | 'viajes';

export default function AdminGobeeHistoryReportsPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<HistorySubTab>('conductores');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState({
    totalTrips: 0,
    completedTrips: 0,
    grossVolumeUsd: 0,
    estimatedCommissionsUsd: 0,
    driversCount: 0,
    clientsCount: 0,
  });
  const [drivers, setDrivers] = useState<HistoryDriverRow[]>([]);
  const [clients, setClients] = useState<HistoryClientRow[]>([]);
  const [trips, setTrips] = useState<HistoryTripRow[]>([]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const res = await fetch(`/api/admin/gobee/history?${qs.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json?.success) {
        setSummary(json.summary);
        setDrivers(json.drivers || []);
        setClients(json.clients || []);
        setTrips(json.trips || []);
      } else {
        onToast?.(json?.error || 'Error cargando historial');
      }
    } catch {
      onToast?.('Error de red cargando historial');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, onToast]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const applyPreset = (preset: 'all' | 'today' | '7d' | '30d' | 'month') => {
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    const now = new Date();
    const toStr = now.toISOString().slice(0, 10);
    const from = new Date(now);
    if (preset === '7d') from.setDate(now.getDate() - 6);
    if (preset === '30d') from.setDate(now.getDate() - 29);
    if (preset === 'month') from.setDate(1);
    setFromDate(from.toISOString().slice(0, 10));
    setToDate(toStr);
  };

  const q = search.trim().toLowerCase();

  const filteredDrivers = useMemo(
    () =>
      drivers.filter(
        (d) =>
          !q ||
          d.name.toLowerCase().includes(q) ||
          d.plate.toLowerCase().includes(q) ||
          d.city.toLowerCase().includes(q) ||
          d.phone.toLowerCase().includes(q)
      ),
    [drivers, q]
  );

  const filteredClients = useMemo(
    () =>
      clients.filter(
        (c) =>
          !q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.city.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q)
      ),
    [clients, q]
  );

  const filteredTrips = useMemo(
    () =>
      trips.filter(
        (t) =>
          !q ||
          t.origen.toLowerCase().includes(q) ||
          t.destino.toLowerCase().includes(q) ||
          t.conductorNombre.toLowerCase().includes(q) ||
          t.conductorPlaca.toLowerCase().includes(q) ||
          t.status.toLowerCase().includes(q)
      ),
    [trips, q]
  );

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    const drvSheet = XLSX.utils.json_to_sheet(
      filteredDrivers.map((d) => ({
        Nombre: d.name,
        Teléfono: d.phone || 'N/D',
        Placa: d.plate,
        Vehículo: d.vehicle,
        Estado: d.status === 'approved' ? 'Activo' : d.status === 'blocked' ? 'Dado de Baja' : 'Suscrito / Revisión',
        Provincia: d.province,
        Ciudad: d.city,
        Viajes_Rango: d.tripsInRange,
        Completados: d.completedInRange,
        Facturado_USD: d.revenueInRangeUsd,
        Billetera_USD: d.walletBalance,
        Registro: d.registeredAt ? new Date(d.registeredAt).toLocaleString('es-EC') : 'N/D',
      }))
    );
    XLSX.utils.book_append_sheet(wb, drvSheet, 'Conductores');

    const cliSheet = XLSX.utils.json_to_sheet(
      filteredClients.map((c) => ({
        Nombre: c.name,
        Correo: c.email || 'N/D',
        Teléfono: c.phone || 'N/D',
        Provincia: c.province,
        Ciudad: c.city,
        Sector: c.sector,
        Nivel: c.isTopVip ? 'VIP' : 'Regular',
        Total_Viajes: c.totalTrips,
        Gasto_USD: c.totalSpentUsd,
        Último_Origen: c.lastOrigin || 'N/D',
        Último_Destino: c.lastDestination || 'N/D',
      }))
    );
    XLSX.utils.book_append_sheet(wb, cliSheet, 'Clientes_Pasajeros');

    const tripSheet = XLSX.utils.json_to_sheet(
      filteredTrips.map((t) => ({
        Fecha: t.createdAt ? new Date(t.createdAt).toLocaleString('es-EC') : 'N/D',
        Vertical: t.vertical,
        Estado: t.status,
        Origen: t.origen,
        Destino: t.destino,
        Conductor: t.conductorNombre,
        Placa: t.conductorPlaca,
        Tarifa_USD: t.tarifa,
      }))
    );
    XLSX.utils.book_append_sheet(wb, tripSheet, 'Viajes_Fletes');

    const suffix = fromDate || toDate ? `_${fromDate || 'inicio'}_a_${toDate || 'hoy'}` : '_completo';
    XLSX.writeFile(wb, `gobee_historial${suffix}.xlsx`);
    onToast?.('Archivo Excel multi-hoja exportado correctamente');
  };

  const handleExportPdf = async () => {
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF({ orientation: 'landscape' });

    doc.setFontSize(16);
    doc.text('GoBee · Grupo SARA — Historial y Auditoría Operativa', 14, 16);
    doc.setFontSize(10);
    doc.text(
      `Rango: ${fromDate || 'Todo el historial'} al ${toDate || 'Hoy'} | Viajes: ${summary.totalTrips} | Volumen Bruto: $${summary.grossVolumeUsd.toFixed(2)} | Conductores: ${filteredDrivers.length} | Clientes: ${filteredClients.length}`,
      14,
      23
    );

    if (subTab === 'conductores') {
      autoTable(doc, {
        startY: 28,
        head: [['Conductor', 'Teléfono', 'Placa', 'Estado', 'Ciudad', 'Viajes', 'Facturado', 'Billetera']],
        body: filteredDrivers.map((d) => [
          d.name,
          d.phone || 'N/D',
          d.plate,
          d.status === 'approved' ? 'Activo' : d.status === 'blocked' ? 'Dado de Baja' : 'Suscrito',
          `${d.city}, ${d.province}`,
          String(d.tripsInRange),
          `$${d.revenueInRangeUsd.toFixed(2)}`,
          `$${d.walletBalance.toFixed(2)}`,
        ]),
      });
    } else if (subTab === 'clientes') {
      autoTable(doc, {
        startY: 28,
        head: [['Cliente / Pasajero', 'Correo', 'Teléfono', 'Ciudad / Sector', 'Nivel', 'Viajes', 'Gasto USD']],
        body: filteredClients.map((c) => [
          c.name,
          c.email || 'N/D',
          c.phone || 'N/D',
          `${c.city} (${c.sector})`,
          c.isTopVip ? 'VIP' : 'Regular',
          String(c.totalTrips),
          `$${c.totalSpentUsd.toFixed(2)}`,
        ]),
      });
    } else {
      autoTable(doc, {
        startY: 28,
        head: [['Fecha', 'Vertical', 'Estado', 'Origen', 'Destino', 'Conductor', 'Tarifa']],
        body: filteredTrips.map((t) => [
          t.createdAt ? new Date(t.createdAt).toLocaleString('es-EC') : 'N/D',
          t.vertical,
          t.status,
          t.origen.slice(0, 35),
          t.destino.slice(0, 35),
          `${t.conductorNombre} (${t.conductorPlaca})`,
          `$${t.tarifa.toFixed(2)}`,
        ]),
      });
    }

    doc.save(`gobee_reporte_${subTab}.pdf`);
    onToast?.('Reporte PDF descargado correctamente');
  };

  return (
    <div className="space-y-5">
      {/* Header + Exportación */}
      <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <History className="w-5 h-5 text-amber-500" />
            Historial Completo de Usuarios, Viajes & Reportes
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Auditoría histórica detallada de conductores, pasajeros/clientes y viajes filtrada por rango de fechas, exportable en Excel y PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Exportar Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="min-h-[42px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Exportar PDF
          </button>
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {/* KPIs del rango */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500 font-semibold">Conductores</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1">{summary.driversCount}</p>
        </div>
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500 font-semibold">Clientes / Pasajeros</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1">{summary.clientsCount}</p>
        </div>
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500 font-semibold">Viajes en Rango</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1">
            {summary.totalTrips}{' '}
            <span className="text-xs font-normal text-emerald-600">({summary.completedTrips} válidos)</span>
          </p>
        </div>
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <p className="text-xs text-zinc-500 font-semibold">Facturación Bruta</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            ${summary.grossVolumeUsd.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Filtros de Fechas y Búsqueda */}
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-zinc-500 inline-flex items-center gap-1 mr-1">
            <Calendar className="w-3.5 h-3.5" /> Rango rápido:
          </span>
          {[
            { k: 'all' as const, label: 'Todo el Historial' },
            { k: 'today' as const, label: 'Hoy' },
            { k: '7d' as const, label: 'Últimos 7 días' },
            { k: '30d' as const, label: 'Últimos 30 días' },
            { k: 'month' as const, label: 'Este Mes' },
          ].map((p) => (
            <button
              key={p.k}
              type="button"
              onClick={() => applyPreset(p.k)}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-amber-500 hover:text-zinc-950 text-xs font-bold transition-colors cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">Desde</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">Hasta</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">
              Buscar usuario, placa o sector
            </label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Ej. Elkin, David, Cariamanga..."
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('conductores')}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer border ${
            subTab === 'conductores'
              ? 'bg-[#FDBE3B] text-[#09090B] border-[#F59E0B]'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          <Truck className="w-4 h-4" /> Conductores ({filteredDrivers.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('clientes')}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer border ${
            subTab === 'clientes'
              ? 'bg-[#FDBE3B] text-[#09090B] border-[#F59E0B]'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          <Users className="w-4 h-4" /> Pasajeros / Clientes ({filteredClients.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('viajes')}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer border ${
            subTab === 'viajes'
              ? 'bg-[#FDBE3B] text-[#09090B] border-[#F59E0B]'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          <FileText className="w-4 h-4" /> Bitácora de Viajes ({filteredTrips.length})
        </button>
      </div>

      {/* Tablas de Datos */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-x-auto">
        {subTab === 'conductores' && (
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 uppercase border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="p-3.5">Conductor</th>
                <th className="p-3.5">Placa / Vehículo</th>
                <th className="p-3.5">Estado</th>
                <th className="p-3.5">Ciudad</th>
                <th className="p-3.5">Viajes (Rango)</th>
                <th className="p-3.5">Facturado</th>
                <th className="p-3.5">Billetera</th>
                <th className="p-3.5">Registro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredDrivers.map((d) => (
                <tr key={d.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="p-3.5 font-bold">
                    {d.name}
                    <div className="text-[11px] font-normal text-zinc-500">{d.phone || 'Sin teléfono'}</div>
                  </td>
                  <td className="p-3.5">
                    <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
                      {d.plate}
                    </span>
                    <div className="text-[11px] text-zinc-500 mt-0.5">{d.vehicle}</div>
                  </td>
                  <td className="p-3.5 font-bold">
                    {d.status === 'approved' ? 'Activo' : d.status === 'blocked' ? 'Dado de Baja' : 'Suscrito / Revisión'}
                  </td>
                  <td className="p-3.5">
                    {d.city}, {d.province}
                  </td>
                  <td className="p-3.5 font-mono tabular-nums">
                    {d.tripsInRange} ({d.completedInRange} válidos)
                  </td>
                  <td className="p-3.5 font-mono tabular-nums font-bold text-emerald-600">
                    ${d.revenueInRangeUsd.toFixed(2)}
                  </td>
                  <td className="p-3.5 font-mono tabular-nums font-bold">${d.walletBalance.toFixed(2)}</td>
                  <td className="p-3.5 font-mono text-[11px] text-zinc-500">
                    {d.registeredAt ? new Date(d.registeredAt).toLocaleDateString('es-EC') : 'N/D'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {subTab === 'clientes' && (
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 uppercase border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="p-3.5">Cliente / Pasajero</th>
                <th className="p-3.5">Contacto</th>
                <th className="p-3.5">Zona</th>
                <th className="p-3.5">Nivel</th>
                <th className="p-3.5">Viajes</th>
                <th className="p-3.5">Gasto Total</th>
                <th className="p-3.5">Última Actividad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredClients.map((c) => (
                <tr key={c.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="p-3.5 font-bold">{c.name}</td>
                  <td className="p-3.5">
                    <div>{c.email || 'N/D'}</div>
                    <div className="text-[11px] text-zinc-500">{c.phone || 'Sin teléfono'}</div>
                  </td>
                  <td className="p-3.5">
                    {c.city}, {c.province}
                    <div className="text-[11px] text-zinc-500 truncate max-w-[180px]">{c.sector}</div>
                  </td>
                  <td className="p-3.5 font-bold">{c.isTopVip ? 'VIP' : 'Regular'}</td>
                  <td className="p-3.5 font-mono tabular-nums">{c.totalTrips}</td>
                  <td className="p-3.5 font-mono tabular-nums font-bold text-emerald-600">
                    ${c.totalSpentUsd.toFixed(2)}
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-zinc-500">
                    {c.lastTripAt ? new Date(c.lastTripAt).toLocaleString('es-EC') : 'N/D'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {subTab === 'viajes' && (
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 uppercase border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="p-3.5">Fecha</th>
                <th className="p-3.5">Vertical</th>
                <th className="p-3.5">Estado</th>
                <th className="p-3.5">Origen</th>
                <th className="p-3.5">Destino</th>
                <th className="p-3.5">Conductor</th>
                <th className="p-3.5">Tarifa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredTrips.map((t) => (
                <tr key={t.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="p-3.5 font-mono text-[11px]">
                    {t.createdAt ? new Date(t.createdAt).toLocaleString('es-EC') : 'N/D'}
                  </td>
                  <td className="p-3.5 font-bold uppercase">{t.vertical}</td>
                  <td className="p-3.5 font-bold">{t.status}</td>
                  <td className="p-3.5 max-w-[200px] truncate" title={t.origen}>
                    {t.origen}
                  </td>
                  <td className="p-3.5 max-w-[200px] truncate" title={t.destino}>
                    {t.destino}
                  </td>
                  <td className="p-3.5">
                    {t.conductorNombre} <span className="font-mono text-zinc-500">({t.conductorPlaca})</span>
                  </td>
                  <td className="p-3.5 font-mono tabular-nums font-bold text-emerald-600">
                    ${t.tarifa.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
