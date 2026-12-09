import React, { useState, useEffect } from 'react';
import {
  Settings,
  Shield,
  Zap,
  CheckCircle,
  Save,
  Star,
  Plus,
  Trash2,
  Check,
  Clock,
  BellRing,
  Sparkles,
  Send,
  Navigation,
  AlertTriangle,
} from 'lucide-react';
import { saveFletesPlanes } from '@/lib/fletes-data';
import { SaraFletesRealtimeService, PlanConfigItem } from '@/lib/services/saraFletesRealtimeService';
import {
  DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG,
  type GobeeDispatchRoutingConfig,
} from '@/lib/gobee/dispatchRoutingConfig';

interface PlanConfigUI extends PlanConfigItem {
  icon: React.ReactNode;
  color: string;
}

export default function PlanManager({ onToast }: { onToast?: (msg: string) => void }) {
  const [plans, setPlans] = useState<PlanConfigUI[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [p2pFeeUSD, setP2pFeeUSD] = useState<string>('0.25');
  const [p2pFreeBelowUSD, setP2pFreeBelowUSD] = useState<string>('0.00');
  const [p2pDailyLimitUSD, setP2pDailyLimitUSD] = useState<string>('50.00');
  const [savingP2p, setSavingP2p] = useState(false);

  const [urbanDispatchRadiusKm, setUrbanDispatchRadiusKm] = useState<string>(
    String(DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.urbanDispatchRadiusKm)
  );
  const [freightDispatchRadiusKm, setFreightDispatchRadiusKm] = useState<string>(
    String(DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.freightDispatchRadiusKm)
  );
  const [stopExtraFeeUSD, setStopExtraFeeUSD] = useState<string>(
    DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopExtraFeeUSD.toFixed(2)
  );
  const [stopFreeWaitMinutes, setStopFreeWaitMinutes] = useState<string>(
    String(DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopFreeWaitMinutes)
  );
  const [detourFreeTolerancePct, setDetourFreeTolerancePct] = useState<string>(
    String(DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourFreeTolerancePct)
  );
  const [detourFreeToleranceMeters, setDetourFreeToleranceMeters] = useState<string>(
    String(DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourFreeToleranceMeters)
  );
  const [detourExtraKmRateUSD, setDetourExtraKmRateUSD] = useState<string>(
    DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourExtraKmRateUSD.toFixed(2)
  );
  const [stopExtraMinuteUSD, setStopExtraMinuteUSD] = useState<number>(
    DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopExtraMinuteUSD
  );
  const [maxIntermediateStops, setMaxIntermediateStops] = useState<number>(
    DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.maxIntermediateStops
  );
  const [savingRouting, setSavingRouting] = useState(false);
  const [routingFeedback, setRoutingFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const getIconAndColor = (id: string) => {
    if (id === 'vip') return { icon: <Star className="w-6 h-6 text-amber-500 fill-amber-500" />, color: 'border-amber-500' };
    if (id === 'standard') return { icon: <Shield className="w-6 h-6 text-blue-500" />, color: 'border-blue-500' };
    return { icon: <Zap className="w-6 h-6 text-slate-500" />, color: 'border-slate-300' };
  };

  useEffect(() => {
    const loaded = SaraFletesRealtimeService.getPlanesConfig();
    setPlans(loaded.map(p => ({
      ...p,
      monthlyPrice: 0.00, // Modelo 100% por comisión sin costo mensual
      ...getIconAndColor(p.id)
    })));

    const unsub = SaraFletesRealtimeService.subscribe((evt) => {
      if (evt.type === 'PLANES_ACTUALIZADOS') {
        setPlans(evt.payload.map(p => ({
          ...p,
          monthlyPrice: 0.00,
          ...getIconAndColor(p.id)
        })));
      }
    });

    // Cargar configuración en vivo de comisión P2P entre pasajeros
    fetch('/api/admin/gobee/p2p-config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { config?: { feeUSD: number; freeBelowUSD: number; dailyLimitUSD: number } } | null) => {
        if (!data?.config) return;
        setP2pFeeUSD(Number(data.config.feeUSD).toFixed(2));
        setP2pFreeBelowUSD(Number(data.config.freeBelowUSD).toFixed(2));
        setP2pDailyLimitUSD(Number(data.config.dailyLimitUSD).toFixed(2));
      })
      .catch(() => {});

    // Cargar configuración en vivo de Despacho por Zona GPS, Paradas y Desvíos
    fetch('/api/admin/gobee/routing-config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { config?: Partial<GobeeDispatchRoutingConfig> } | null) => {
        const cfg = data?.config;
        if (!cfg) return;
        if (Number.isFinite(Number(cfg.urbanDispatchRadiusKm))) {
          setUrbanDispatchRadiusKm(String(Number(cfg.urbanDispatchRadiusKm)));
        }
        if (Number.isFinite(Number(cfg.freightDispatchRadiusKm))) {
          setFreightDispatchRadiusKm(String(Number(cfg.freightDispatchRadiusKm)));
        }
        if (Number.isFinite(Number(cfg.stopExtraFeeUSD))) {
          setStopExtraFeeUSD(Number(cfg.stopExtraFeeUSD).toFixed(2));
        }
        if (Number.isFinite(Number(cfg.stopFreeWaitMinutes))) {
          setStopFreeWaitMinutes(String(Number(cfg.stopFreeWaitMinutes)));
        }
        if (Number.isFinite(Number(cfg.detourFreeTolerancePct))) {
          setDetourFreeTolerancePct(String(Number(cfg.detourFreeTolerancePct)));
        }
        if (Number.isFinite(Number(cfg.detourFreeToleranceMeters))) {
          setDetourFreeToleranceMeters(String(Math.round(Number(cfg.detourFreeToleranceMeters))));
        }
        if (Number.isFinite(Number(cfg.detourExtraKmRateUSD))) {
          setDetourExtraKmRateUSD(Number(cfg.detourExtraKmRateUSD).toFixed(2));
        }
        if (Number.isFinite(Number(cfg.stopExtraMinuteUSD))) {
          setStopExtraMinuteUSD(Number(cfg.stopExtraMinuteUSD));
        }
        if (Number.isFinite(Number(cfg.maxIntermediateStops))) {
          setMaxIntermediateStops(Math.round(Number(cfg.maxIntermediateStops)));
        }
      })
      .catch(() => {});

    return () => unsub();
  }, []);

  const handleSaveRoutingConfig = async () => {
    setSavingRouting(true);
    setRoutingFeedback(null);
    try {
      const payload = {
        urbanDispatchRadiusKm:
          Number(urbanDispatchRadiusKm) || DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.urbanDispatchRadiusKm,
        freightDispatchRadiusKm:
          Number(freightDispatchRadiusKm) || DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.freightDispatchRadiusKm,
        stopExtraFeeUSD: Number.isFinite(Number(stopExtraFeeUSD))
          ? Number(stopExtraFeeUSD)
          : DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopExtraFeeUSD,
        stopFreeWaitMinutes:
          Number(stopFreeWaitMinutes) || DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.stopFreeWaitMinutes,
        stopExtraMinuteUSD,
        maxIntermediateStops,
        detourFreeTolerancePct: Number.isFinite(Number(detourFreeTolerancePct))
          ? Number(detourFreeTolerancePct)
          : DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourFreeTolerancePct,
        detourFreeToleranceMeters: Number.isFinite(Number(detourFreeToleranceMeters))
          ? Math.round(Number(detourFreeToleranceMeters))
          : DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourFreeToleranceMeters,
        detourExtraKmRateUSD:
          Number(detourExtraKmRateUSD) || DEFAULT_GOBEE_DISPATCH_ROUTING_CONFIG.detourExtraKmRateUSD,
      };

      const res = await fetch('/api/admin/gobee/routing-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        const saved: GobeeDispatchRoutingConfig = data.config || payload;
        setUrbanDispatchRadiusKm(String(saved.urbanDispatchRadiusKm));
        setFreightDispatchRadiusKm(String(saved.freightDispatchRadiusKm));
        setStopExtraFeeUSD(Number(saved.stopExtraFeeUSD).toFixed(2));
        setStopFreeWaitMinutes(String(saved.stopFreeWaitMinutes));
        setDetourFreeTolerancePct(String(saved.detourFreeTolerancePct));
        setDetourFreeToleranceMeters(String(Math.round(Number(saved.detourFreeToleranceMeters))));
        setDetourExtraKmRateUSD(Number(saved.detourExtraKmRateUSD).toFixed(2));
        const msg = `Reglas de zona GPS (${saved.urbanDispatchRadiusKm} km urbano / ${saved.freightDispatchRadiusKm} km carga), paradas y desvíos guardadas.`;
        setRoutingFeedback({ type: 'success', message: msg });
        setToastMessage(msg);
        onToast?.(msg);
        setTimeout(() => setToastMessage(null), 4000);
      } else {
        const errMsg = data?.error || 'No se pudieron guardar las reglas de ruteo y zona GPS.';
        setRoutingFeedback({ type: 'error', message: errMsg });
        onToast?.(errMsg);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error de red guardando reglas de ruteo.';
      setRoutingFeedback({ type: 'error', message: errMsg });
      onToast?.(errMsg);
    } finally {
      setSavingRouting(false);
    }
  };

  const handleSaveP2pConfig = async () => {
    setSavingP2p(true);
    try {
      const res = await fetch('/api/admin/gobee/p2p-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feeUSD: Number(p2pFeeUSD) || 0,
          freeBelowUSD: Number(p2pFreeBelowUSD) || 0,
          dailyLimitUSD: Number(p2pDailyLimitUSD) || 50,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        const msg = `✅ Comisión P2P guardada: $${Number(data.config.feeUSD).toFixed(2)} USD por transferencia.`;
        setToastMessage(msg);
        onToast?.(msg);
        setTimeout(() => setToastMessage(null), 3500);
      } else {
        const errMsg = `⚠️ ${data?.error || 'No se pudo guardar la comisión P2P.'}`;
        setToastMessage(errMsg);
        onToast?.(errMsg);
      }
    } finally {
      setSavingP2p(false);
    }
  };

  const handleCommissionChange = (id: string, value: string) => {
    setPlans(plans.map(p => p.id === id ? { ...p, commissionRate: parseFloat(value) || 0 } : p));
  };

  const handlePriorityChange = (id: string, priority: 'ALTA' | 'MEDIA' | 'BAJA') => {
    const delay = priority === 'ALTA' ? 0 : priority === 'MEDIA' ? 4 : 8;
    setPlans(plans.map(p => p.id === id ? { ...p, priority, dispatchDelaySeconds: delay } : p));
  };

  const handleBenefitChange = (planId: string, index: number, value: string) => {
    setPlans(plans.map(p => {
      if (p.id === planId) {
        const nextBenefits = [...p.benefits];
        nextBenefits[index] = value;
        return { ...p, benefits: nextBenefits };
      }
      return p;
    }));
  };

  const handleAddBenefit = (planId: string) => {
    setPlans(plans.map(p => {
      if (p.id === planId) {
        return { ...p, benefits: [...p.benefits, 'Nuevo beneficio de fletes'] };
      }
      return p;
    }));
  };

  const handleRemoveBenefit = (planId: string, index: number) => {
    setPlans(plans.map(p => {
      if (p.id === planId) {
        return { ...p, benefits: p.benefits.filter((_, i) => i !== index) };
      }
      return p;
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    const cleanPlans: PlanConfigItem[] = plans.map(p => ({
      id: p.id,
      name: p.name,
      monthlyPrice: 0.00, // Modelo sin costo mensual
      commissionRate: p.commissionRate,
      priority: p.priority || (p.id === 'vip' ? 'ALTA' : p.id === 'standard' ? 'MEDIA' : 'BAJA'),
      dispatchDelaySeconds: p.dispatchDelaySeconds !== undefined ? p.dispatchDelaySeconds : (p.id === 'vip' ? 0 : p.id === 'standard' ? 4 : 8),
      benefits: p.benefits
    }));

    await saveFletesPlanes(cleanPlans);
    setIsSaving(false);
    const msg = '¡Configuraciones guardadas y sincronizadas en tiempo real con SARA Fletes!';
    if (onToast) {
      onToast(msg);
    } else {
      setToastMessage(msg);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 relative">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 animate-fade-in border border-emerald-400">
          <Check className="w-5 h-5 text-white" />
          <span className="text-sm font-bold">{toastMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
            <Settings className="w-8 h-8 text-indigo-600" />
            Gestión de Planes de Fletes (Modelo por Comisión)
          </h1>
          <p className="text-gray-600 mt-2 text-sm">
            Configuración 100% basada en porcentaje de comisión por viaje ganado y jerarquía de notificación en radar (Alta, Media, Baja). Todos los planes cuentan con rutas ilimitadas y atención 24/7 sin costos fijos mensuales.
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={isSaving}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-6 py-3 rounded-lg font-medium transition-colors shadow-sm"
        >
          <Save className="w-5 h-5" />
          {isSaving ? 'Guardando...' : 'Guardar Configuraciones'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className={`bg-white rounded-2xl shadow-md overflow-hidden border-t-4 ${plan.color} hover:shadow-lg transition-shadow flex flex-col justify-between`}
          >
            <div className="p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xl font-bold text-gray-900">{plan.name}</h3>
                {plan.icon}
              </div>

              {/* Modalidad de Cobro: 100% Comisión (Sin costo mensual) */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 mb-4">
                <span className="text-[10px] font-black uppercase text-emerald-800 tracking-wider block">
                  Modalidad de Cobro
                </span>
                <p className="font-black text-emerald-700 text-sm mt-0.5 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  100% Prepago por Carrera Ganada
                </p>
                <p className="text-[11px] text-emerald-600 mt-0.5">
                  Costo mensual: <strong>$0.00 USD / mes (Gratis)</strong>
                </p>
              </div>

              <div className="space-y-4">
                {/* 1. Comisión por Flete */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                    Comisión por Flete Ganado (%)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="1"
                      max="50"
                      step="0.5"
                      value={plan.commissionRate}
                      onChange={(e) => handleCommissionChange(plan.id, e.target.value)}
                      className="pr-7 block w-full rounded-lg border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-base border p-2.5 font-black font-mono text-gray-900"
                    />
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                      <span className="text-gray-500 font-bold sm:text-sm">%</span>
                    </div>
                  </div>
                  <p className="text-[10px] text-gray-500 mt-1">
                    Ej: Si la carrera es de $10.00, se debitan ${(10 * plan.commissionRate / 100).toFixed(2)} de su recarga al aceptar.
                  </p>
                </div>

                {/* 2. Jerarquía de Notificación en Radar */}
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                    Nivel de Jerarquía de Notificación
                  </label>
                  <select
                    value={plan.priority || (plan.id === 'vip' ? 'ALTA' : plan.id === 'standard' ? 'MEDIA' : 'BAJA')}
                    onChange={(e) => handlePriorityChange(plan.id, e.target.value as any)}
                    className="w-full rounded-lg border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-xs font-bold border p-2 text-gray-900 bg-white"
                  >
                    <option value="ALTA">Prioridad Alta (Despacho Inmediato Nivel 1: 0s a 4s)</option>
                    <option value="MEDIA">Prioridad Media (Despacho Nivel 2 tras 4s)</option>
                    <option value="BAJA">Prioridad Baja (Despacho Nivel 3 tras 8s)</option>
                  </select>
                  <div className="mt-2 p-2 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>
                      Retardo de despacho en radar: <strong>{plan.dispatchDelaySeconds || (plan.id === 'vip' ? 0 : plan.id === 'standard' ? 4 : 8)} segundos</strong>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-gray-50 p-6 border-t border-gray-100 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                    Beneficios del Plan
                  </h4>
                  <button
                    type="button"
                    onClick={() => handleAddBenefit(plan.id)}
                    className="text-[11px] text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Agregar
                  </button>
                </div>

                <ul className="space-y-2">
                  {plan.benefits.map((benefit, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                      <input
                        type="text"
                        value={benefit}
                        onChange={(e) => handleBenefitChange(plan.id, idx, e.target.value)}
                        className="flex-1 text-xs text-gray-700 bg-white border border-gray-200 rounded px-2 py-1 focus:outline-none focus:border-indigo-400"
                      />
                      {plan.benefits.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBenefit(plan.id, idx)}
                          className="text-gray-400 hover:text-red-500 transition-colors p-0.5"
                          title="Eliminar beneficio"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 pt-3 border-t border-gray-200 text-[11px] text-gray-500 flex items-center justify-between">
                <span className="flex items-center gap-1 font-semibold text-emerald-700">
                  <BellRing className="w-3.5 h-3.5" />
                  Jerarquía: <strong>{plan.priority || (plan.id === 'vip' ? 'ALTA' : plan.id === 'standard' ? 'MEDIA' : 'BAJA')}</strong>
                </span>
                <span className="font-mono text-[10px] bg-gray-200 px-1.5 py-0.5 rounded font-bold">
                  {plan.commissionRate}% Comisión
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* COMISIÓN CONFIGURABLE DE TRANSFERENCIAS P2P ENTRE PASAJEROS */}
      <div className="mt-8 bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">
                Comisión por Transferencia de Saldo entre Pasajeros (P2P)
              </h3>
              <p className="text-xs text-gray-500">
                Se debita al emisor con desglose transparente antes del PIN y se acredita automáticamente a la tesorería GoBee.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={savingP2p}
            onClick={() => void handleSaveP2pConfig()}
            className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingP2p ? 'Guardando...' : 'Guardar Tarifa P2P'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Comisión por transferencia (USD)
            </label>
            <input
              type="number"
              min="0"
              max="10"
              step="0.05"
              value={p2pFeeUSD}
              onChange={(e) => setP2pFeeUSD(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono font-black text-base text-gray-900"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Ej: 0.25 cobra $0.25 USD por envío. Pon 0.00 para promociones sin costo.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Gratis en envíos menores a (USD)
            </label>
            <input
              type="number"
              min="0"
              max="500"
              step="0.50"
              value={p2pFreeBelowUSD}
              onChange={(e) => setP2pFreeBelowUSD(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono font-black text-base text-gray-900"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              0.00 = aplica siempre. Ej: 5.00 = envíos menores a $5.00 son gratis.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Límite diario P2P por pasajero (USD)
            </label>
            <input
              type="number"
              min="5"
              max="1000"
              step="5"
              value={p2pDailyLimitUSD}
              onChange={(e) => setP2pDailyLimitUSD(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono font-black text-base text-gray-900"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Tope diario preventivo contra fraude / UAFE.
            </p>
          </div>
        </div>
      </div>

      {/* DESPACHO POR ZONA GPS, PARADAS INTERMEDIAS Y DESVÍOS DE RUTA */}
      <div className="mt-6 bg-white rounded-2xl shadow-sm border border-gray-200 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <Navigation className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">
                Despacho por Zona GPS, Paradas Intermedias y Desvíos de Ruta
              </h3>
              <p className="text-xs text-gray-500">
                Controla el geo-fencing estricto por ciudad/radio, tarifas transparentes de paradas en ruta y banda gratuita ante desvíos viales.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={savingRouting}
            onClick={() => void handleSaveRoutingConfig()}
            className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors shrink-0"
          >
            <Save className="w-4 h-4" />
            {savingRouting ? 'Guardando...' : 'Guardar Reglas de Ruteo y Zona'}
          </button>
        </div>

        {routingFeedback && (
          <div
            className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2.5 border ${
              routingFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {routingFeedback.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{routingFeedback.message}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Radio Despacho Urbano (km)
            </label>
            <input
              type="number"
              min="2"
              max="100"
              step="1"
              value={urbanDispatchRadiusKm}
              onChange={(e) => setUrbanDispatchRadiusKm(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono tabular-nums font-black text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Viajes &amp; Mandaditos (default: 15 km). Bloquea solicitudes de otras ciudades.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Radio Carga Pesada (km)
            </label>
            <input
              type="number"
              min="5"
              max="300"
              step="1"
              value={freightDispatchRadiusKm}
              onChange={(e) => setFreightDispatchRadiusKm(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono tabular-nums font-black text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Fletes &amp; Renta de vehículos/camiones (default: 45 km).
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Recargo por Parada (USD)
            </label>
            <input
              type="number"
              min="0"
              max="10"
              step="0.05"
              value={stopExtraFeeUSD}
              onChange={(e) => setStopExtraFeeUSD(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono tabular-nums font-black text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Tarifa fija por parada intermedia (default: $0.40 USD).
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Espera Incluida por Parada (min)
            </label>
            <input
              type="number"
              min="1"
              max="15"
              step="1"
              value={stopFreeWaitMinutes}
              onChange={(e) => setStopFreeWaitMinutes(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono tabular-nums font-black text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Minutos gratuitos antes de cobrar espera adicional (default: 3 min).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-gray-100">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Tolerancia Gratuita Desvío (%)
            </label>
            <input
              type="number"
              min="0"
              max="50"
              step="1"
              value={detourFreeTolerancePct}
              onChange={(e) => setDetourFreeTolerancePct(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono tabular-nums font-black text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Desvíos menores dentro de este porcentaje son $0.00 (default: 20%).
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Tolerancia Gratuita Desvío (m)
            </label>
            <input
              type="number"
              min="0"
              max="3000"
              step="50"
              value={detourFreeToleranceMeters}
              onChange={(e) => setDetourFreeToleranceMeters(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono tabular-nums font-black text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Banda mínima gratuita en metros para rutas cortas (default: 700 m).
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Tarifa Excedente Desvío (USD/km)
            </label>
            <input
              type="number"
              min="0.10"
              max="3.00"
              step="0.02"
              value={detourExtraKmRateUSD}
              onChange={(e) => setDetourExtraKmRateUSD(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-gray-300 font-mono tabular-nums font-black text-base text-gray-900 focus:border-indigo-500 focus:ring-indigo-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Aplica solo sobre km excedentes en desvíos mayores aprobados (default: $0.48/km).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
