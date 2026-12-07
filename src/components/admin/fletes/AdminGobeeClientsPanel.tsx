'use client';

import React, { useMemo, useState } from 'react';
import {
  Award,
  Crown,
  MapPin,
  Phone,
  Search,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';

export interface GobeeAdminClientItem {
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

export interface AdminGobeeClientsPanelProps {
  clients: GobeeAdminClientItem[];
  loading?: boolean;
}

export function AdminGobeeClientsPanel({
  clients,
  loading = false,
}: AdminGobeeClientsPanelProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('TODAS');
  const [cityFilter, setCityFilter] = useState('TODAS');
  const [sectorFilter, setSectorFilter] = useState('');
  const [onlyTopVip, setOnlyTopVip] = useState(false);
  const [sortBy, setSortBy] = useState<'spent' | 'trips' | 'recent'>('spent');

  const provinces = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => {
      if (c.province && c.province !== 'Sin registro') set.add(c.province);
    });
    return ['TODAS', ...Array.from(set).sort()];
  }, [clients]);

  const cities = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => {
      if (
        (provinceFilter === 'TODAS' || c.province === provinceFilter) &&
        c.city &&
        c.city !== 'Sin registro'
      ) {
        set.add(c.city);
      }
    });
    return ['TODAS', ...Array.from(set).sort()];
  }, [clients, provinceFilter]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const sec = sectorFilter.trim().toLowerCase();

    return clients
      .filter((c) => {
        if (onlyTopVip && !c.isTopVip) return false;
        if (provinceFilter !== 'TODAS' && c.province !== provinceFilter) return false;
        if (cityFilter !== 'TODAS' && c.city !== cityFilter) return false;
        if (sec && !c.sector.toLowerCase().includes(sec)) return false;
        if (q) {
          const hay = `${c.name} ${c.email} ${c.phone} ${c.sector} ${c.city} ${c.province}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'trips') return b.totalTrips - a.totalTrips;
        if (sortBy === 'recent') {
          return (
            new Date(b.lastTripAt || 0).getTime() -
            new Date(a.lastTripAt || 0).getTime()
          );
        }
        if (b.totalSpentUsd !== a.totalSpentUsd) return b.totalSpentUsd - a.totalSpentUsd;
        return b.totalTrips - a.totalTrips;
      });
  }, [clients, searchTerm, provinceFilter, cityFilter, sectorFilter, onlyTopVip, sortBy]);

  const totalSpentAll = useMemo(
    () => filtered.reduce((acc, c) => acc + c.totalSpentUsd, 0),
    [filtered]
  );
  const vipCount = useMemo(
    () => filtered.filter((c) => c.isTopVip).length,
    [filtered]
  );

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Clientes GoBee</span>
            <Users className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
            {filtered.length}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Mejores Clientes (VIP)</span>
            <Crown className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black font-mono tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {vipCount}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Facturación Acumulada</span>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-black font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            ${totalSpentAll.toFixed(2)}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Ciudades Activas</span>
            <MapPin className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-black font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
            {Math.max(0, cities.length - 1)}
          </p>
        </div>
      </div>

      {/* Filtros Geográficos y VIP */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
              Buscar Cliente
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Nombre, correo o celular..."
                className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
              Provincia
            </label>
            <select
              value={provinceFilter}
              onChange={(e) => {
                setProvinceFilter(e.target.value);
                setCityFilter('TODAS');
              }}
              className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-white"
            >
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p === 'TODAS' ? 'Todas las provincias' : p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
              Ciudad / Cantón
            </label>
            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-white"
            >
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c === 'TODAS' ? 'Todas las ciudades' : c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
              Sector / Barrio
            </label>
            <input
              type="text"
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              placeholder="Ej. Centro, La Nube, Parque..."
              className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => setOnlyTopVip((v) => !v)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              onlyTopVip
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>Mejores Clientes (Top VIP)</span>
          </button>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold text-slate-500">Ordenar por:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'spent' | 'trips' | 'recent')}
              className="h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value="spent">Mayor Gasto ($USD)</option>
              <option value="trips">Más Viajes</option>
              <option value="recent">Actividad Reciente</option>
            </select>
          </div>
        </div>
      </div>

      {/* Listado de Clientes */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" />
            Directorio de Clientes y Ranking VIP GoBee
          </h3>
          <span className="text-xs font-mono font-bold text-slate-500">
            {filtered.length} clientes
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">
            Cargando clientes GoBee...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs font-semibold text-slate-500">
            No se encontraron clientes con los filtros seleccionados.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((client, idx) => (
              <div
                key={client.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center font-mono font-black text-xs shrink-0 ${
                      idx === 0
                        ? 'bg-amber-500 text-slate-950'
                        : idx === 1
                          ? 'bg-slate-300 text-slate-900'
                          : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    #{idx + 1}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-900 dark:text-white">
                        {client.name}
                      </span>
                      {client.isTopVip && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300 text-[10px] font-black">
                          <Sparkles className="w-3 h-3" /> TOP VIP
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {client.email || 'Sin correo'} {client.phone ? `· ${client.phone}` : ''}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>
                        {client.province} · {client.city} · {client.sector}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">
                      Viajes
                    </span>
                    <span className="font-mono font-black text-sm text-slate-900 dark:text-white tabular-nums">
                      {client.totalTrips}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">
                      Consumo
                    </span>
                    <span className="font-mono font-black text-sm text-emerald-600 dark:text-emerald-400 tabular-nums">
                      ${client.totalSpentUsd.toFixed(2)}
                    </span>
                  </div>

                  {client.phone && (
                    <a
                      href={`https://wa.me/${client.phone.replace(/\D/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Contactar</span>
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
