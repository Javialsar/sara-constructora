'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Package,
  RefreshCw,
  Repeat,
  ShoppingBag,
  Truck,
  UserCheck,
} from 'lucide-react';
import {
  listLiveDispatchQueueAction,
  reassignDispatchDriverAction,
  type LiveDispatchItem,
} from '@/app/actions/gobeeAdminPhase23Actions';

interface SimpleDriver {
  id: string;
  name: string;
  plate: string;
  status: string;
}

export default function AdminGobeeDispatchPanel({
  drivers,
  onToast,
}: {
  drivers: SimpleDriver[];
  onToast?: (msg: string) => void;
}) {
  const [items, setItems] = useState<LiveDispatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [verticalFilter, setVerticalFilter] = useState<string>('todas');
  const [statusFilter, setStatusFilter] = useState<string>('todas');
  const [reassignTargetId, setReassignTargetId] = useState<string | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    const res = await listLiveDispatchQueueAction(verticalFilter, statusFilter);
    if (res.success) {
      setItems(res.items);
    } else if (onToast && res.error) {
      onToast(res.error);
    }
    setLoading(false);
  }, [verticalFilter, statusFilter, onToast]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const handleReassign = async (solicitudId: string) => {
    if (!selectedDriverId) return;
    const res = await reassignDispatchDriverAction(solicitudId, selectedDriverId);
    if (res.success) {
      onToast?.('Conductor reasignado y registrado en bitácora');
      setReassignTargetId(null);
      setSelectedDriverId('');
      loadQueue();
    } else {
      onToast?.(res.error || 'Error al reasignar');
    }
  };

  const approvedDrivers = drivers.filter((d) => d.status === 'approved');

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <Truck className="w-5 h-5 text-amber-500" />
            Torre de Despacho Multi-Vertical & Backhaul
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Monitoreo en vivo de Viajes, Mandaditos Express, Fletes MTOP y entregas de SARA Marketplace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={verticalFilter}
            onChange={(e) => setVerticalFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-bold"
          >
            <option value="todas">Todas las Verticales</option>
            <option value="viaje">Viajes (Pasajeros)</option>
            <option value="mandadito">Mandaditos Express</option>
            <option value="flete_mtop">Fletes MTOP</option>
            <option value="marketplace_delivery">Tienda / Marketplace</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-bold"
          >
            <option value="todas">Todos los Estados</option>
            <option value="pendiente">Pendiente</option>
            <option value="aceptada">Aceptada</option>
            <option value="en_curso">En Curso</option>
            <option value="completada">Completada</option>
            <option value="cancelada">Cancelada</option>
          </select>

          <button
            type="button"
            onClick={loadQueue}
            className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refrescar
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-zinc-500">Cargando cola de despacho...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            No hay solicitudes en esta vertical o estado.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {items.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                      {item.vertical === 'marketplace_delivery' ? (
                        <ShoppingBag className="w-3 h-3" />
                      ) : item.vertical === 'mandadito' ? (
                        <Package className="w-3 h-3" />
                      ) : (
                        <Truck className="w-3 h-3" />
                      )}
                      {item.vertical.toUpperCase()}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                      {item.status}
                    </span>
                    {item.es_backhaul && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                        <Repeat className="w-3 h-3" /> Backhaul (-20%)
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 flex-wrap">
                    <span className="truncate max-w-[260px]">{item.origen}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="truncate max-w-[260px]">{item.destino}</span>
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Conductor: {item.conductor_nombre ? `${item.conductor_nombre} (${item.conductor_placa})` : 'Sin asignar'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-xs text-zinc-500">Tarifa</p>
                    <p className="font-mono tabular-nums font-bold text-lg text-emerald-600 dark:text-emerald-400">
                      ${item.tarifa.toFixed(2)}
                    </p>
                  </div>

                  {reassignTargetId === item.id ? (
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedDriverId}
                        onChange={(e) => setSelectedDriverId(e.target.value)}
                        className="min-h-[44px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                      >
                        <option value="">Seleccionar conductor...</option>
                        {approvedDrivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.plate})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleReassign(item.id)}
                        className="min-h-[44px] px-3 rounded-xl bg-amber-500 text-zinc-950 text-xs font-bold cursor-pointer"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setReassignTargetId(null)}
                        className="min-h-[44px] px-3 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs font-bold cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReassignTargetId(item.id)}
                      className="min-h-[44px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-amber-500" />
                      Reasignar
                    </button>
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
