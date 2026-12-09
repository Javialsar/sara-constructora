'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { 
  Zap, 
  Users, 
  Package, 
  ShieldCheck, 
  Sparkles,
  Phone,
  User,
} from 'lucide-react';
import { 
  MODALIDADES_SARA_FLETES, 
  PRESETS_MANDADITOS,
  VehicleOptionUI,
} from '@/lib/agents/fletes/saraFletesUXUIDesigner';
import type { GobeeConfiguredVehicleType } from '@/app/api/gobee/vehicle-types/route';

type LiveVehicleOption = VehicleOptionUI & {
  costoKmUSD?: number;
  costoMinUSD?: number;
};

interface SaraViajesMandaditosQuickOrderProps {
  modalidad: 'viajes' | 'mandaditos';
  distanciaKm: number;
  duracionEstimadaMin: number;
  origenNombre: string;
  destinoNombre: string;
  paradasCount?: number;
  stopExtraFeeUSD?: number;
  memoriaInsights?: string[];
  isRequesting: boolean;
  onRequestConfirm: (params: {
    vehiculoId: string;
    vehiculoNombre: string;
    tarifaUSD: number;
    pasajerosCount?: number;
    paqueteTipo?: string;
    destinatarioNombre?: string;
    destinatarioTelefono?: string;
    esUrgente?: boolean;
  }) => void;
}

export const SaraViajesMandaditosQuickOrder: React.FC<SaraViajesMandaditosQuickOrderProps> = ({
  modalidad,
  distanciaKm,
  duracionEstimadaMin,
  origenNombre,
  destinoNombre,
  paradasCount = 0,
  stopExtraFeeUSD = 0.40,
  memoriaInsights = [],
  isRequesting,
  onRequestConfirm
}) => {
  const config = MODALIDADES_SARA_FLETES[modalidad];
  const [liveAdminVehicles, setLiveAdminVehicles] = useState<GobeeConfiguredVehicleType[] | null>(
    null
  );

  // Cargar catálogo vivo de tipos de vehículos configurados en /admin/fletes -> Tipos de Vehículos
  useEffect(() => {
    let active = true;
    fetch('/api/gobee/vehicle-types', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { vehicleTypes?: GobeeConfiguredVehicleType[] } | null) => {
        if (!active || !data?.vehicleTypes || data.vehicleTypes.length === 0) return;
        setLiveAdminVehicles(data.vehicleTypes.filter((v) => v.active !== false));
      })
      .catch(() => {
        // Mantiene fallback local instantáneo
      });
    return () => {
      active = false;
    };
  }, []);

  const vehiculosDisponibles: LiveVehicleOption[] = useMemo(() => {
    if (liveAdminVehicles && liveAdminVehicles.length > 0) {
      const filtrados = liveAdminVehicles
        .filter((v) => v.allowedModalidades.includes(modalidad))
        .map((v, idx): LiveVehicleOption => ({
          id: v.id,
          nombre: v.label,
          subtitulo: v.capacidadTexto,
          icono: v.icono || '🚗',
          capacidadTexto: v.capacidadTexto,
          tarifaBaseMinUSD: v.tarifaBaseMinUSD,
          tiempoLlegadaMinutos: v.tiempoLlegadaMinutos || 4,
          popular: idx === 0,
          costoKmUSD: v.costoKmUSD,
          costoMinUSD: v.costoMinUSD,
        }));
      if (filtrados.length > 0) return filtrados;
    }
    return config.vehiculos;
  }, [liveAdminVehicles, modalidad, config.vehiculos]);

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    vehiculosDisponibles[0]?.id || ''
  );

  useEffect(() => {
    setSelectedVehicleId((prev) =>
      vehiculosDisponibles.some((v) => v.id === prev) ? prev : vehiculosDisponibles[0]?.id || ''
    );
    setCustomOffer(null);
  }, [modalidad, vehiculosDisponibles]);
  
  // Parámetros específicos de Viajes
  const [pasajerosCount, setPasajerosCount] = useState<number>(1);

  // Parámetros específicos de Mandaditos
  const [selectedPresetId, setSelectedPresetId] = useState<string>('doc');
  const [destinatarioNombre, setDestinatarioNombre] = useState<string>('Receptor en Obra / Oficina');
  const [destinatarioTelefono, setDestinatarioTelefono] = useState<string>('0991234567');
  const [esUrgente, setEsUrgente] = useState<boolean>(false);

  // Oferta editable inline (reemplaza acordeón Modo inDrive)
  const [customOffer, setCustomOffer] = useState<{
    contextKey: string;
    price: number;
  } | null>(null);
  const [offerDraft, setOfferDraft] = useState<string>('');

  // Vehículo seleccionado actualmente
  const selectedVehicle =
    vehiculosDisponibles.find((v) => v.id === selectedVehicleId) || vehiculosDisponibles[0];
  const offerContextKey = `${modalidad}:${selectedVehicle?.id ?? ''}:${paradasCount}:${distanciaKm.toFixed(1)}`;
  const stopsExtraFeeTotal = +(Math.max(0, paradasCount) * Math.max(0, stopExtraFeeUSD)).toFixed(2);

  // Cálculo de tarifa dinámica para la tarjeta seleccionada (incluye recargo por paradas intermedias)
  const calcularTarifaVehiculo = (v: LiveVehicleOption): number => {
    const d = Math.max(0.5, distanciaKm);
    let tarifa = v.tarifaBaseMinUSD;

    if (modalidad === 'viajes') {
      const costoKm =
        typeof v.costoKmUSD === 'number'
          ? v.costoKmUSD
          : v.id === 'AUTO_PREMIUM'
          ? 0.65
          : v.id === 'MINIVAN_PASS'
          ? 0.85
          : 0.48;
      const costoMin =
        typeof v.costoMinUSD === 'number' ? v.costoMinUSD : v.id === 'AUTO_SEDAN' ? 0.08 : 0.10;
      const subtotal = v.tarifaBaseMinUSD + (d * costoKm) + (duracionEstimadaMin * costoMin) + stopsExtraFeeTotal;
      tarifa = Math.max(v.tarifaBaseMinUSD + stopsExtraFeeTotal, subtotal);
    } else {
      // Mandaditos (Moto, Moto Térmica, Auto, Pickup o personalizados)
      const costoKm =
        typeof v.costoKmUSD === 'number'
          ? v.costoKmUSD
          : v.id === 'DELIVERY_MOTO'
          ? 0.40
          : v.id === 'DELIVERY_MOTO_TERMICA'
          ? 0.45
          : v.id === 'DELIVERY_PICKUP'
          ? 0.85
          : 0.55;
      const subtotal = v.tarifaBaseMinUSD + (d * costoKm) + (esUrgente ? 0.50 : 0) + stopsExtraFeeTotal;
      tarifa = Math.max(v.tarifaBaseMinUSD + stopsExtraFeeTotal, subtotal);
    }

    return +tarifa.toFixed(2);
  };

  const tarifaCalculada = selectedVehicle ? calcularTarifaVehiculo(selectedVehicle) : 2.50;
  const customOfferPrice =
    customOffer && customOffer.contextKey === offerContextKey ? customOffer.price : null;
  const tarifaFinal = customOfferPrice ?? tarifaCalculada;

  const handleSelectVehicle = (vehicleId: string) => {
    setSelectedVehicleId(vehicleId);
    setCustomOffer(null);
  };

  const handleConfirmar = () => {
    if (!selectedVehicle) return;

    onRequestConfirm({
      vehiculoId: selectedVehicle.id,
      vehiculoNombre: selectedVehicle.nombre,
      tarifaUSD: tarifaFinal,
      pasajerosCount: modalidad === 'viajes' ? pasajerosCount : undefined,
      paqueteTipo: modalidad === 'mandaditos' ? selectedPresetId : undefined,
      destinatarioNombre: modalidad === 'mandaditos' ? destinatarioNombre : undefined,
      destinatarioTelefono: modalidad === 'mandaditos' ? destinatarioTelefono : undefined,
      esUrgente: modalidad === 'mandaditos' ? esUrgente : undefined
    });
  };

  return (
    <div className="space-y-3.5">
      {/* INSIGHTS DE MEMORIA REFLECTIVA EN TIEMPO REAL */}
      {memoriaInsights.length > 0 && (
        <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-xl p-2.5 flex items-start gap-2 shadow-sm">
          <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-[11px] text-emerald-300 leading-snug">
            <span className="font-black text-emerald-200 uppercase tracking-wider block text-[9px]">
              Inteligencia Reflectiva SARA
            </span>
            {memoriaInsights[0]}
          </div>
        </div>
      )}

      {/* SELECTOR DE VEHÍCULOS ULTRA-TÁCTIL (ESTILO UBER / RAPPI) */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <span>Vehículos para {config.label}</span>
            <span className="text-[9px] font-semibold text-slate-500">
              ({distanciaKm > 0 ? `${distanciaKm} km · ~${duracionEstimadaMin} min` : 'Selecciona destino'})
            </span>
          </label>
        </div>

        <div
          className={`flex overflow-x-auto snap-x gap-2 pb-1 -mx-1 px-1 sm:grid ${
            vehiculosDisponibles.length <= 2
              ? 'sm:grid-cols-2'
              : vehiculosDisponibles.length === 3
              ? 'sm:grid-cols-3'
              : 'sm:grid-cols-4'
          } sm:overflow-visible sm:mx-0 sm:px-0 sm:pb-0`}
        >
          {vehiculosDisponibles.map((v) => {
            const isSelected = selectedVehicleId === v.id;
            const precio = calcularTarifaVehiculo(v);

            return (
              <button
                key={v.id}
                type="button"
                onClick={() => handleSelectVehicle(v.id)}
                className={`min-w-[104px] sm:min-w-0 shrink-0 snap-start px-2.5 py-2 rounded-xl border text-left transition-all relative flex flex-col justify-between active:scale-95 cursor-pointer ${
                  isSelected
                    ? modalidad === 'viajes'
                      ? 'bg-[#FDBE3B]/15 border-2 border-[#FDBE3B] text-white shadow-md shadow-amber-500/10'
                      : 'bg-emerald-500/20 border-2 border-emerald-400 text-white shadow-md shadow-emerald-500/10'
                    : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                {v.popular && (
                  <span className="absolute -top-2 right-1.5 text-[8px] font-black uppercase bg-[#FDBE3B] text-[#111827] px-1.5 py-0.5 rounded-full shadow-sm leading-none">
                    Top
                  </span>
                )}

                <div className="flex items-center justify-between w-full gap-1">
                  <span className="text-lg leading-none">{v.icono}</span>
                  <span className="text-[9px] font-bold text-slate-300 flex items-center gap-0.5 whitespace-nowrap">
                    <Zap className="w-2.5 h-2.5 text-[#FDBE3B]" />
                    {v.tiempoLlegadaMinutos}m
                  </span>
                </div>

                <div className="mt-1.5">
                  <p className="font-black text-[11px] text-white leading-tight truncate">{v.nombre}</p>
                  <p className="text-[9px] text-slate-400 truncate">{v.capacidadTexto}</p>
                </div>

                <div className="mt-1.5 pt-1 border-t border-slate-800/80 flex items-baseline justify-between">
                  <span
                    className={`text-xs font-black font-mono tabular-nums ${
                      modalidad === 'viajes' ? 'text-[#FDBE3B]' : 'text-emerald-400'
                    }`}
                  >
                    ${precio.toFixed(2)}
                  </span>
                  <span className="text-[8px] text-slate-400 font-bold">USD</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* FILA ÚNICA: OFERTA EDITABLE INLINE + BOTÓN SOLICITAR VIAJE (SIN FLECHA NI ACORDEÓN) */}
      {(() => {
        const minFloor = Math.max(selectedVehicle?.tarifaBaseMinUSD ?? 1.25, +(tarifaCalculada * 0.75).toFixed(2));
        const maxCeiling = +(Math.max(tarifaCalculada * 1.8, minFloor + 10)).toFixed(2);
        const ratio = tarifaCalculada > 0 ? tarifaFinal / tarifaCalculada : 1;
        const isEdited = customOfferPrice !== null && Math.abs(customOfferPrice - tarifaCalculada) >= 0.01;
        const applyOffer = (nextVal: number) => {
          const clamped = Math.min(maxCeiling, Math.max(minFloor, +nextVal.toFixed(2)));
          setCustomOffer({ contextKey: offerContextKey, price: clamped });
          setOfferDraft('');
        };

        return (
          <div className="space-y-1.5">
            <div className="flex items-stretch gap-2">
              {/* Oferta editable: [ - ] $ monto [ + ] */}
              <div className="flex items-center rounded-xl bg-slate-950 border border-slate-700/90 h-[48px] p-1 gap-0.5 shrink-0">
                <button
                  type="button"
                  aria-label="Reducir oferta"
                  disabled={tarifaFinal <= minFloor + 0.001}
                  onClick={() => applyOffer(tarifaFinal - 0.25)}
                  className="w-9 h-10 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-black text-base flex items-center justify-center cursor-pointer"
                >
                  −
                </button>
                <label className="flex items-center px-1 text-[#FDBE3B] font-mono font-black text-sm">
                  <span className="text-slate-400 mr-0.5 text-xs">$</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.25"
                    min={minFloor}
                    max={maxCeiling}
                    aria-label="Tu oferta en dólares USD"
                    value={offerDraft !== '' ? offerDraft : tarifaFinal.toFixed(2)}
                    onFocus={() => setOfferDraft(tarifaFinal.toFixed(2))}
                    onChange={(e) => {
                      const v = e.target.value;
                      setOfferDraft(v);
                      const parsed = Number(v);
                      if (Number.isFinite(parsed) && parsed >= minFloor && parsed <= maxCeiling) {
                        setCustomOffer({ contextKey: offerContextKey, price: +parsed.toFixed(2) });
                      }
                    }}
                    onBlur={() => {
                      const parsed = Number(offerDraft);
                      if (Number.isFinite(parsed) && parsed > 0) {
                        applyOffer(parsed);
                      } else {
                        setOfferDraft('');
                      }
                    }}
                    className="w-[56px] bg-transparent text-center font-mono tabular-nums font-black text-sm text-[#FDBE3B] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </label>
                <button
                  type="button"
                  aria-label="Aumentar oferta"
                  disabled={tarifaFinal >= maxCeiling - 0.001}
                  onClick={() => applyOffer(tarifaFinal + 0.25)}
                  className="w-9 h-10 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-black text-base flex items-center justify-center cursor-pointer"
                >
                  +
                </button>
              </div>

              {/* Botón CTA Principal SIN flecha */}
              <button
                type="button"
                disabled={isRequesting || !selectedVehicle}
                onClick={handleConfirmar}
                className={`flex-1 min-h-[48px] py-3 px-4 rounded-xl font-black text-sm transition-all flex items-center justify-center gap-1.5 shadow-lg active:scale-[0.99] ${
                  modalidad === 'viajes'
                    ? 'bg-[#FDBE3B] hover:bg-[#F5B024] text-[#111827] shadow-amber-500/20'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/20'
                } disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer`}
              >
                {isRequesting ? (
                  <>
                    <span className="animate-spin text-base">⏳</span>
                    <span>Buscando...</span>
                  </>
                ) : (
                  <span className="truncate">
                    {modalidad === 'viajes' ? 'Solicitar Viaje' : 'Pedir Mandadito'}
                  </span>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between text-[10px] text-slate-400 px-1 font-medium gap-2">
              <span className="flex items-center gap-1.5 truncate">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    ratio < 0.9 ? 'bg-rose-400' : ratio > 1.15 ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                />
                {ratio < 0.9
                  ? 'Oferta baja (~55% aceptación)'
                  : ratio > 1.15
                  ? 'Prioridad Express (~98%)'
                  : 'Tarifa justa (~92%) · Conductor recibe 88–90%'}
              </span>
              {isEdited ? (
                <button
                  type="button"
                  onClick={() => {
                    setCustomOffer(null);
                    setOfferDraft('');
                  }}
                  className="text-[#FDBE3B] hover:underline font-bold shrink-0 cursor-pointer"
                >
                  Restablecer (${tarifaCalculada.toFixed(2)})
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 shrink-0 text-emerald-400 font-bold">
                  <ShieldCheck className="w-3 h-3" /> Segura
                </span>
              )}
            </div>
          </div>
        );
      })()}

      {/* CONTROLES ESPECÍFICOS SEGÚN VERTICAL */}
      {modalidad === 'viajes' ? (
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <p className="text-xs font-bold text-white leading-none">Número de Pasajeros</p>
              <p className="text-[10px] text-slate-400 mt-0.5">Máximo según categoría de auto</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4].map(num => (
              <button
                key={num}
                type="button"
                onClick={() => setPasajerosCount(num)}
                className={`w-8 h-8 rounded-lg text-xs font-black transition-all ${
                  pasajerosCount === num
                    ? 'bg-amber-500 text-slate-950 shadow-md font-black ring-1 ring-amber-400'
                    : 'bg-slate-950 border border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                {num}
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* MANDADITOS / DELIVERY EXPRESS */
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-3">
          {/* Presets de Paquete */}
          <div>
            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1.5 block">
              ¿Qué deseas enviar? (Presiona 1 toque)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {PRESETS_MANDADITOS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPresetId(p.id)}
                  className={`px-2 py-1.5 rounded-lg text-left text-xs font-bold transition-all truncate border ${
                    selectedPresetId === p.id
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Datos del Receptor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                Destinatario (Nombre)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={destinatarioNombre}
                  onChange={(e) => setDestinatarioNombre(e.target.value)}
                  placeholder="Ej: Ing. Juan Pérez"
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
            <div>
              <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                Teléfono de Contacto
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={destinatarioTelefono}
                  onChange={(e) => setDestinatarioTelefono(e.target.value)}
                  placeholder="099..."
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Toggle de Urgencia Express */}
          <div className="pt-1 flex items-center justify-between border-t border-slate-800/80">
            <div className="flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-xs font-bold text-slate-300">Entrega Inmediata Directa (&lt; 30 min)</span>
            </div>
            <button
              type="button"
              onClick={() => setEsUrgente(!esUrgente)}
              className={`text-[10px] font-black px-2 py-0.5 rounded-full border transition-all ${
                esUrgente
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              {esUrgente ? '⚡ Prioridad Activa (+ $0.50)' : 'Estándar'}
            </button>
          </div>
        </div>
      )}

    </div>
  );
};

export default SaraViajesMandaditosQuickOrder;
