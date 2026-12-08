'use client';

import React, { useEffect, useState } from 'react';
import {
  Landmark,
  Loader2,
  Plus,
  QrCode,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  getCuentasBancarias,
  saveCuentasBancarias,
  type CuentaBancariaEmpresa,
} from '@/lib/services/datosBancariosService';

export function AdminGobeeBankAccountsPanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [cuentas, setCuentas] = useState<CuentaBancariaEmpresa[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getCuentasBancarias()
      .then((list) => setCuentas(list))
      .finally(() => setLoading(false));
  }, []);

  const handleAddAccount = () => {
    setCuentas((prev) => [
      ...prev,
      {
        id: `cta-${Date.now()}`,
        banco: 'Banco Pichincha',
        tipoCuenta: 'Ahorros',
        numeroCuenta: '',
        cedulaRuc: '',
        beneficiario: 'SARA CONSTRUCTORA CIA. LTDA.',
        correoComprobantes: 'pagos@saraconstructora.com',
        activa: true,
      },
    ]);
  };

  const updateCuenta = (idx: number, patch: Partial<CuentaBancariaEmpresa>) => {
    setCuentas((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const handleQrFile = (idx: number, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateCuenta(idx, { qrUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const ok = await saveCuentasBancarias(cuentas);
      onToast?.(
        ok
          ? 'Cuentas bancarias y QRs sincronizados en vivo con GoBee Pasajeros, Conductores y todo Grupo SARA.'
          : 'Error guardando cuentas bancarias.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
        <span className="text-sm font-bold">Cargando cuentas bancarias y QRs oficiales...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div>
          <h2 className="font-display text-lg font-black text-slate-900 flex items-center gap-2">
            <Landmark className="w-5 h-5 text-amber-500" />
            Cuentas Bancarias y QRs Oficiales (Sincronizado con Ecosistema)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Comparte la misma fuente oficial que <code>/admin/configuracion</code>. Los QRs y cuentas guardados aquí aparecen al instante en recargas de Pasajeros y Conductores.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleAddAccount}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#FDBE3B]" /> Agregar Cuenta
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="min-h-[42px] px-5 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Guardando...' : 'Guardar Cuentas y QRs'}</span>
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {cuentas.map((cta, idx) => (
          <div key={cta.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-black uppercase text-amber-700">
                Cuenta #{idx + 1} · {cta.banco}
              </span>
              <button
                type="button"
                onClick={() => setCuentas((prev) => prev.filter((_, i) => i !== idx))}
                className="text-xs font-bold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Eliminar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Banco</span>
                <input
                  type="text"
                  value={cta.banco}
                  onChange={(e) => updateCuenta(idx, { banco: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Tipo de Cuenta</span>
                <select
                  value={cta.tipoCuenta}
                  onChange={(e) => updateCuenta(idx, { tipoCuenta: e.target.value as 'Corriente' | 'Ahorros' })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                >
                  <option value="Ahorros">Cta. de Ahorros</option>
                  <option value="Corriente">Cta. Corriente</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Número de Cuenta</span>
                <input
                  type="text"
                  value={cta.numeroCuenta}
                  onChange={(e) => updateCuenta(idx, { numeroCuenta: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Cédula / RUC</span>
                <input
                  type="text"
                  value={cta.cedulaRuc}
                  onChange={(e) => updateCuenta(idx, { cedulaRuc: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Beneficiario / Titular</span>
                <input
                  type="text"
                  value={cta.beneficiario}
                  onChange={(e) => updateCuenta(idx, { beneficiario: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Correo Comprobantes</span>
                <input
                  type="email"
                  value={cta.correoComprobantes || ''}
                  onChange={(e) => updateCuenta(idx, { correoComprobantes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </label>
            </div>

            <div className="rounded-xl bg-amber-50/50 border border-amber-200 p-4 flex flex-wrap items-center gap-4">
              {cta.qrUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={cta.qrUrl}
                  alt={`QR ${cta.banco}`}
                  className="w-24 h-24 rounded-xl bg-white p-1.5 border border-slate-200 object-contain"
                />
              ) : (
                <div className="w-24 h-24 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400">
                  <QrCode className="w-8 h-8" />
                </div>
              )}

              <div className="space-y-2 text-xs">
                <div className="font-black text-slate-800">
                  Código QR Oficial ({cta.banco})
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="min-h-[38px] px-3.5 rounded-xl bg-white border border-amber-300 hover:bg-amber-50 text-amber-900 font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{cta.qrUrl ? 'Cambiar imagen QR' : 'Subir imagen QR'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleQrFile(idx, e.target.files?.[0])}
                    />
                  </label>
                  {cta.qrUrl && (
                    <button
                      type="button"
                      onClick={() => updateCuenta(idx, { qrUrl: undefined })}
                      className="min-h-[38px] px-3 rounded-xl bg-rose-50 text-rose-700 font-bold cursor-pointer"
                    >
                      Quitar QR
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
