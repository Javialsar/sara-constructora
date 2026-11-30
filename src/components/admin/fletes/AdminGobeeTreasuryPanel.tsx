'use client';

import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  CreditCard,
  Gift,
  Landmark,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  getAdminGobeeTreasuryAction,
  resolveDriverWithdrawalAdminAction,
  type DriverWithdrawalRequest,
  type GobeeAutonomousRechargeAudit,
} from '@/app/actions/gobeeEcosystemWalletActions';

function formatMethodBadge(methodType: GobeeAutonomousRechargeAudit['methodType']): {
  label: string;
  classes: string;
} {
  if (methodType === 'qr') {
    return {
      label: 'QR Bancario',
      classes: 'bg-purple-100 text-purple-800 border-purple-200',
    };
  }
  if (methodType === 'tarjeta') {
    return {
      label: 'Tarjeta',
      classes: 'bg-blue-100 text-blue-800 border-blue-200',
    };
  }
  return {
    label: 'Transferencia',
    classes: 'bg-amber-100 text-amber-900 border-amber-200',
  };
}

export default function AdminGobeeTreasuryPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [totalRecharges, setTotalRecharges] = useState(0);
  const [totalCommissions, setTotalCommissions] = useState(0);
  const [totalApprovedPayouts, setTotalApprovedPayouts] = useState(0);
  const [totalPending, setTotalPending] = useState(0);
  const [totalPromosGranted, setTotalPromosGranted] = useState(0);
  const [totalPromosRedeemed, setTotalPromosRedeemed] = useState(0);
  const [withdrawals, setWithdrawals] = useState<DriverWithdrawalRequest[]>([]);
  const [autonomousRecharges, setAutonomousRecharges] = useState<GobeeAutonomousRechargeAudit[]>(
    []
  );

  const loadTreasury = async () => {
    setLoading(true);
    try {
      const data = await getAdminGobeeTreasuryAction();
      setTotalRecharges(data.totalClientRechargesUSD);
      setTotalCommissions(data.totalEcosystemCommissionsUSD);
      setTotalApprovedPayouts(data.totalDriverPayoutsApprovedUSD);
      setTotalPending(data.totalPendingWithdrawalsUSD);
      setTotalPromosGranted(data.totalPromosGrantedUSD);
      setTotalPromosRedeemed(data.totalPromosRedeemedUSD);
      setWithdrawals(data.withdrawals);
      setAutonomousRecharges(data.autonomousRecharges);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTreasury();
  }, []);

  const handleResolve = async (id: string, decision: 'approved' | 'rejected') => {
    setProcessingId(id);
    const res = await resolveDriverWithdrawalAdminAction({
      withdrawalId: id,
      decision,
    });
    setProcessingId(null);

    if (res.success) {
      onToast?.(
        decision === 'approved'
          ? 'Retiro marcado como transferido y conductor notificado.'
          : 'Retiro reversado al Saldo de Retiro del conductor.'
      );
      loadTreasury();
    } else if (res.error) {
      onToast?.(res.error);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900">
            Tesorería Custodiada GoBee, Bonos Canjeados & Retiros de Conductores
          </h2>
          <p className="text-xs text-slate-500">
            Control de fondos ingresados a cuentas oficiales de /admin/configuracion, auditoría IA de recargas, bonos promocionales y desembolsos.
          </p>
        </div>
        <button
          type="button"
          onClick={loadTreasury}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar Saldos</span>
        </button>
      </div>

      {/* 5 KPIs Financieros + Resumen de Bonos Promocionales Canjeados */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl bg-slate-950 text-white p-5 border border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-400 font-bold uppercase">
            <span>Recargas Clientes (Custodia)</span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-black text-white mt-2">
            ${totalRecharges.toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-400 mt-1">Ingresado a cuentas Grupo SARA</p>
        </div>

        <div className="rounded-2xl bg-emerald-950 text-white p-5 border border-emerald-700/50">
          <div className="flex items-center justify-between text-xs text-emerald-300 font-bold uppercase">
            <span>Comisiones Retenidas</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-black text-emerald-300 mt-2">
            ${totalCommissions.toFixed(2)}
          </div>
          <p className="text-[11px] text-emerald-200/80 mt-1">Ganancia directa del ecosistema</p>
        </div>

        <div className="rounded-2xl bg-purple-950 text-white p-5 border border-purple-700/50">
          <div className="flex items-center justify-between text-xs text-purple-200 font-bold uppercase">
            <span>Bonos Promocionales Canjeados</span>
            <Gift className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-black text-amber-300 mt-2">
            ${totalPromosRedeemed.toFixed(2)}
          </div>
          <p className="text-[11px] text-purple-200/80 mt-1 font-mono tabular-nums">
            Otorgados acumulados: ${totalPromosGranted.toFixed(2)}
          </p>
        </div>

        <div className="rounded-2xl bg-amber-50 p-5 border border-amber-200">
          <div className="flex items-center justify-between text-xs text-amber-900 font-bold uppercase">
            <span>Retiros por Transferir</span>
            <Landmark className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-black text-amber-900 mt-2">
            ${totalPending.toFixed(2)}
          </div>
          <p className="text-[11px] text-amber-800 mt-1">Solicitudes pendientes de socios</p>
        </div>

        <div className="rounded-2xl bg-white p-5 border border-slate-200">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold uppercase">
            <span>Total Liquidado a Socios</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-mono tabular-nums text-2xl font-black text-slate-900 mt-2">
            ${totalApprovedPayouts.toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Transferencias aprobadas</p>
        </div>
      </div>

      {/* Tabla de Depósitos y Recargas Validadas Automáticamente por la Cuadrilla IA */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-slate-950 text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Bot className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="font-bold text-sm">
                Depósitos y Recargas Validadas Automáticamente por la Cuadrilla IA
              </h3>
              <p className="text-[11px] text-slate-400">
                Conciliación instantánea contra bancos de /admin/configuracion (SARA-PAGOS + SARA-PROMOS + SARA-BRAIN).
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-mono tabular-nums font-bold">
            {autonomousRecharges.length} auto-validadas
          </span>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            <span>Consultando auditoría autónoma de recargas...</span>
          </div>
        ) : autonomousRecharges.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Aún no se registran recargas de pasajeros auto-validadas en el libro mayor.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-bold">
                <tr>
                  <th className="px-5 py-3">Pasajero / Fecha</th>
                  <th className="px-5 py-3">Método</th>
                  <th className="px-5 py-3">Banco Destino (/admin/configuracion)</th>
                  <th className="px-5 py-3">Monto Recarga</th>
                  <th className="px-5 py-3">Bono Otorgado</th>
                  <th className="px-5 py-3">Sello Auditoría IA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {autonomousRecharges.slice(0, 15).map((rec) => {
                  const methodMeta = formatMethodBadge(rec.methodType);
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-slate-900">{rec.passengerName}</div>
                        <div className="text-xs text-slate-500">{rec.passengerEmail}</div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                          {new Date(rec.createdAt).toLocaleString('es-EC')}
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-bold ${methodMeta.classes}`}
                        >
                          {rec.methodType === 'qr' ? (
                            <QrCode className="w-3 h-3" />
                          ) : rec.methodType === 'tarjeta' ? (
                            <CreditCard className="w-3 h-3" />
                          ) : (
                            <Landmark className="w-3 h-3" />
                          )}
                          {methodMeta.label}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-1">{rec.methodName}</div>
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="font-bold text-slate-800">{rec.targetBankName}</div>
                        <div className="text-xs font-mono tabular-nums text-slate-500">
                          Cta. {rec.targetAccountNumber} · Ref. {rec.reference}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 font-mono tabular-nums font-black text-slate-900">
                        ${rec.amountUSD.toFixed(2)} USD
                      </td>

                      <td className="px-5 py-3.5">
                        {rec.bonusGrantedUSD > 0 ? (
                          <div>
                            <span className="font-mono tabular-nums font-black text-emerald-700">
                              +${rec.bonusGrantedUSD.toFixed(2)} USD
                            </span>
                            {rec.appliedPromoTitle && (
                              <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                {rec.appliedPromoTitle}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="font-mono tabular-nums text-xs text-slate-400">
                            $0.00
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-mono text-[11px] font-black text-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          {rec.agentAuditSeal}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {(rec.validatedByAgents || []).join(' · ')}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Tabla de Solicitudes de Retiro de Conductores */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 text-sm">
            Solicitudes de Retiro Bancario (Saldo de Retiro de Conductores)
          </h3>
          <span className="text-xs font-mono tabular-nums font-bold text-slate-500">
            {withdrawals.length} registros
          </span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
            <span>Cargando solicitudes de retiro...</span>
          </div>
        ) : withdrawals.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Aún no hay solicitudes de retiro pendientes de conductores.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-bold">
                <tr>
                  <th className="px-5 py-3">Conductor / Placa</th>
                  <th className="px-5 py-3">Banco Destino</th>
                  <th className="px-5 py-3">Monto Retiro</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="px-5 py-3 text-right">Acción Tesorería</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {withdrawals.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-900">{w.driverName}</div>
                      <div className="text-xs font-mono text-slate-500">
                        Placa {w.plate} · {w.phone}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-800">{w.bankName}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {w.accountType}: {w.accountNumber} · CI/RUC {w.holderId || 'S/N'}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono tabular-nums font-black text-emerald-700">
                      ${w.amountUSD.toFixed(2)} USD
                    </td>
                    <td className="px-5 py-3.5">
                      {w.status === 'pending' && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                          Pendiente
                        </span>
                      )}
                      {w.status === 'approved' && (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                          Transferido
                        </span>
                      )}
                      {w.status === 'rejected' && (
                        <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-800 text-xs font-bold">
                          Reversado
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {w.status === 'pending' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={processingId === w.id}
                            onClick={() => handleResolve(w.id, 'approved')}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmar Transferencia</span>
                          </button>
                          <button
                            type="button"
                            disabled={processingId === w.id}
                            onClick={() => handleResolve(w.id, 'rejected')}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reversar</span>
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-mono text-slate-400">
                          {w.adminReference || 'Procesado'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
