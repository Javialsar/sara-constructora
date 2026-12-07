'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Car, CheckCircle2, KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  listRentaFleetAndBookingsAction,
  resolveRentaEscrowDepositAction,
  type AdminRentaBooking,
  type AdminRentaVehicle,
} from '@/app/actions/gobeeAdminPhase23Actions';

export default function AdminGobeeRentaPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [vehicles, setVehicles] = useState<AdminRentaVehicle[]>([]);
  const [bookings, setBookings] = useState<AdminRentaBooking[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await listRentaFleetAndBookingsAction();
    if (res.success) {
      setVehicles(res.vehicles);
      setBookings(res.bookings);
    } else if (res.error) {
      onToast?.(res.error);
    }
    setLoading(false);
  }, [onToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleResolveEscrow = async (
    reservaId: string,
    decision: 'liberado_cliente' | 'ejecutado_danos'
  ) => {
    const note =
      decision === 'liberado_cliente'
        ? 'Devolución sin novedades (Escrow liberado al cliente)'
        : 'Retención ejecutada por daños / retraso';
    const res = await resolveRentaEscrowDepositAction(reservaId, decision, note);
    if (res.success) {
      onToast?.(
        decision === 'liberado_cliente'
          ? 'Garantía liberada al cliente'
          : 'Garantía retenida por daños y auditada'
      );
      loadData();
    } else {
      onToast?.(res.error || 'Error resolviendo garantía');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
            <Car className="w-5 h-5 text-amber-500" />
            Renta de Vehículos (Estilo Turo) & Escrow de Garantías
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Control de unidades disponibles, PIN de desbloqueo (`GB-XXXX`) y liberación/retención de depósitos.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Reservas y Garantías */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
        <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 font-bold text-sm flex items-center justify-between">
          <span>Reservas de Renta ({bookings.length})</span>
          <span className="text-xs text-zinc-500 font-mono">
            Flota registrada: {vehicles.length} unidades
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-zinc-500">Cargando reservas de renta...</div>
        ) : bookings.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500">
            Aún no hay reservas registradas en `fletes_reservas_renta`.
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {bookings.map((b) => (
              <div
                key={b.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800">
                      #{b.id.slice(0, 8)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                      {b.estado}
                    </span>
                    <span className="text-xs font-semibold text-zinc-500">{b.modalidad_chofer}</span>
                    {b.pin_desbloqueo && (
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        <KeyRound className="w-3.5 h-3.5" /> PIN: {b.pin_desbloqueo}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                    Total: ${b.total_usd.toFixed(2)} · Abono 20%: ${b.abono_usd.toFixed(2)} · Garantía Escrow: ${b.deposito_garantia_usd.toFixed(2)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleResolveEscrow(b.id, 'liberado_cliente')}
                    className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Liberar Garantía
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveEscrow(b.id, 'ejecutado_danos')}
                    className="min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-4 h-4" /> Retener Daños
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
