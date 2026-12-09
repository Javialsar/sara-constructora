'use client';

import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  User,
} from 'lucide-react';
import {
  DEFAULT_GOBEE_DRIVER_CARDS,
  DEFAULT_GOBEE_WELCOME_THEME_CONFIG,
  type GobeeDriverWelcomeCard,
  type GobeeSeasonalThemeItem,
  type GobeeWelcomeThemeConfig,
} from '@/lib/gobee/welcomeThemeConfig';

async function compressImageToDataUrl(file: File, maxWidth = 1000, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Error leyendo archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

export function AdminGobeeWelcomeThemePanel({
  onToast,
}: {
  onToast?: (msg: string) => void;
}) {
  const [config, setConfig] = useState<GobeeWelcomeThemeConfig>(DEFAULT_GOBEE_WELCOME_THEME_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewRole, setPreviewRole] = useState<'passenger' | 'driver'>('passenger');

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/gobee/welcome-theme', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        config?: GobeeWelcomeThemeConfig;
      } | null;
      if (res.ok && data?.config) {
        setConfig({
          ...DEFAULT_GOBEE_WELCOME_THEME_CONFIG,
          ...data.config,
          driverCards:
            Array.isArray(data.config.driverCards) && data.config.driverCards.length > 0
              ? data.config.driverCards
              : DEFAULT_GOBEE_DRIVER_CARDS,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const handleSave = async (nextCfg?: GobeeWelcomeThemeConfig) => {
    const payload = nextCfg || config;
    setSaving(true);
    try {
      const res = await fetch('/api/gobee/welcome-theme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setConfig(data.config);
        onToast?.('✅ Portada (Sección 1 y 2) y tarjetas de Pasajeros y Conductores guardadas en vivo.');
      } else {
        onToast?.(`⚠️ ${data?.error || 'No se pudo guardar la configuración de portada.'}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddTheme = () => {
    const newId = `temp-${Date.now()}`;
    const nextItem: GobeeSeasonalThemeItem = {
      id: newId,
      name: 'Nueva Temporada (ej. Navidad / Fiestas)',
      tagline: 'Tu viaje seguro y placentero',
      section1ImageUrl: '/gobee/welcome/gobee-key-header.jpg',
      heroImageUrl: '/gobee/welcome/hero-andes.jpg',
      startDate: '',
      endDate: '',
    };
    setConfig((prev) => ({
      ...prev,
      themes: [...prev.themes, nextItem],
    }));
  };

  const handleUpdateTheme = (id: string, patch: Partial<GobeeSeasonalThemeItem>) => {
    setConfig((prev) => ({
      ...prev,
      themes: prev.themes.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  const handleDeleteTheme = (id: string) => {
    setConfig((prev) => {
      if (prev.themes.length <= 1) return prev;
      const remaining = prev.themes.filter((t) => t.id !== id);
      return {
        ...prev,
        activeThemeId: prev.activeThemeId === id ? remaining[0].id : prev.activeThemeId,
        themes: remaining,
      };
    });
  };

  const handleThemeSectionImageUpload = async (
    themeId: string,
    field: 'section1ImageUrl' | 'heroImageUrl',
    file?: File
  ) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 1000, 0.8);
      handleUpdateTheme(themeId, { [field]: dataUrl });
      onToast?.(
        `🖼️ Fotografía de ${field === 'section1ImageUrl' ? 'Sección 1 (Logo/Cabecera)' : 'Sección 2 (Temporada)'} cargada. Presiona "Guardar Cambios".`
      );
    } catch (err) {
      onToast?.(`⚠️ ${err instanceof Error ? err.message : 'Error subiendo imagen'}`);
    }
  };

  const handleServiceImageUpload = async (
    key: 'viajes' | 'mandaditos' | 'fletes' | 'renta',
    file?: File
  ) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.8);
      setConfig((prev) => ({
        ...prev,
        serviceImages: {
          ...prev.serviceImages,
          [key]: dataUrl,
        },
      }));
      onToast?.(`🚗 Tarjeta Pasajero (${key.toUpperCase()}) cargada. Guarda para publicar.`);
    } catch (err) {
      onToast?.(`⚠️ ${err instanceof Error ? err.message : 'Error subiendo imagen'}`);
    }
  };

  const handleUpdateDriverCard = (id: string, patch: Partial<GobeeDriverWelcomeCard>) => {
    setConfig((prev) => ({
      ...prev,
      driverCards: prev.driverCards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const handleDriverCardImageUpload = async (id: string, file?: File) => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.8);
      handleUpdateDriverCard(id, { imageUrl: dataUrl });
      onToast?.('🚕 Imagen de tarjeta Conductor cargada. Presiona "Guardar Cambios".');
    } catch (err) {
      onToast?.(`⚠️ ${err instanceof Error ? err.message : 'Error subiendo imagen'}`);
    }
  };

  const handleAddDriverCard = () => {
    const nextCard: GobeeDriverWelcomeCard = {
      id: `drv-${Date.now()}`,
      title: 'Nuevo Beneficio Conductor',
      subtitle: 'Genera ingresos todos los días con GoBee',
      imageUrl: '/gobee/welcome/driver-ganancias.jpg',
    };
    setConfig((prev) => ({
      ...prev,
      driverCards: [...prev.driverCards, nextCard],
    }));
  };

  const handleDeleteDriverCard = (id: string) => {
    setConfig((prev) => {
      if (prev.driverCards.length <= 1) return prev;
      return {
        ...prev,
        driverCards: prev.driverCards.filter((c) => c.id !== id),
      };
    });
  };

  const activePreviewTheme =
    config.themes.find((t) => t.id === config.activeThemeId) || config.themes[0];
  const firstDriverCard = config.driverCards[0] || DEFAULT_GOBEE_DRIVER_CARDS[0];

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#FDBE3B]/20 border border-[#FDBE3B]/40 flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-[#FDBE3B]" />
          </div>
          <div>
            <h2 className="font-display text-lg font-black">
              Portada Móvil &amp; Temporadas (Pasajeros y Conductores)
            </h2>
            <p className="text-xs text-slate-400">
              Sube las fotografías de la Sección 1 (Cabecera GoBee) y Sección 2 (Temporada), y personaliza por separado las tarjetas del carrusel para Pasajeros y Conductores.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadConfig()}
            className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Recargar
          </button>
          <button
            type="button"
            onClick={handleAddTheme}
            className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nueva Temporada
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="min-h-[42px] px-5 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Columna izquierda (2/3): Temporadas (Sec 1 y Sec 2) + Tarjetas Pasajeros + Tarjetas Conductores */}
        <div className="lg:col-span-2 space-y-6">
          {/* Temporadas: Subida de Fotografía Sección 1 y Fotografía Sección 2 */}
          <div className="space-y-4">
            {config.themes.map((theme) => {
              const isSelected = config.activeThemeId === theme.id;
              const sec1Url = theme.section1ImageUrl || '/gobee/welcome/gobee-key-header.jpg';
              return (
                <div
                  key={theme.id}
                  className={`bg-white dark:bg-zinc-900 rounded-2xl border-2 p-5 space-y-4 transition-all ${
                    isSelected
                      ? 'border-[#FDBE3B] shadow-md shadow-amber-500/10'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-[10px] font-black uppercase">
                          <CheckCircle2 className="w-3 h-3" /> Activa ahora
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, activeThemeId: theme.id }))
                          }
                          className="min-h-[34px] px-3 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-amber-100 text-zinc-700 dark:text-zinc-200 text-[11px] font-bold cursor-pointer"
                        >
                          Activar esta portada
                        </button>
                      )}
                    </div>
                    {config.themes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTheme(theme.id)}
                        className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Eliminar temporada"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-zinc-500 mb-1">
                        Nombre de Temporada
                      </label>
                      <input
                        type="text"
                        value={theme.name}
                        onChange={(e) => handleUpdateTheme(theme.id, { name: e.target.value })}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-zinc-500 mb-1">
                        Cinta de Temporada (opcional sobre Sección 2)
                      </label>
                      <input
                        type="text"
                        value={theme.tagline}
                        onChange={(e) => handleUpdateTheme(theme.id, { tagline: e.target.value })}
                        placeholder="Ej. ¡Felices Fiestas de Cariamanga!"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-medium"
                      />
                    </div>
                  </div>

                  {/* SECCIÓN 1: SUBIDA DE FOTOGRAFÍA SUPERIOR (CABECERA / LOGO GOBEE) */}
                  <div className="rounded-xl bg-amber-50/50 dark:bg-zinc-950 border border-amber-200/70 dark:border-zinc-800 p-3.5 space-y-2">
                    <label className="block text-[11px] font-black uppercase text-amber-800 dark:text-amber-400">
                      1. Fotografía Sección 1 — Cabecera Superior / Logotipo GoBee
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                      <div className="h-14 rounded-lg overflow-hidden border border-amber-200 bg-white">
                        <img src={sec1Url} alt="Sección 1" className="w-full h-full object-fill" />
                      </div>
                      <input
                        type="text"
                        value={sec1Url.startsWith('data:') ? '(Imagen Sección 1 subida localmente)' : sec1Url}
                        onChange={(e) =>
                          handleUpdateTheme(theme.id, { section1ImageUrl: e.target.value })
                        }
                        placeholder="/gobee/welcome/gobee-key-header.jpg"
                        className="sm:col-span-2 w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                      <label className="min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#FDBE3B]" />
                        <span>Subir Sección 1</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            void handleThemeSectionImageUpload(
                              theme.id,
                              'section1ImageUrl',
                              e.target.files?.[0]
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>

                  {/* SECCIÓN 2: SUBIDA DE FOTOGRAFÍA DE TEMPORADA */}
                  <div className="rounded-xl bg-sky-50/50 dark:bg-zinc-950 border border-sky-200/70 dark:border-zinc-800 p-3.5 space-y-2">
                    <label className="block text-[11px] font-black uppercase text-sky-800 dark:text-sky-400">
                      2. Fotografía Sección 2 — Banner Dinámico de Temporada (Navidad, Paisaje, Carnaval)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                      <div className="h-14 rounded-lg overflow-hidden border border-sky-200 bg-white">
                        <img
                          src={theme.heroImageUrl}
                          alt="Sección 2"
                          className="w-full h-full object-fill"
                        />
                      </div>
                      <input
                        type="text"
                        value={
                          theme.heroImageUrl.startsWith('data:')
                            ? '(Imagen Sección 2 subida localmente)'
                            : theme.heroImageUrl
                        }
                        onChange={(e) =>
                          handleUpdateTheme(theme.id, { heroImageUrl: e.target.value })
                        }
                        placeholder="/gobee/welcome/hero-andes.jpg"
                        className="sm:col-span-2 w-full min-h-[42px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                      <label className="min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#FDBE3B]" />
                        <span>Subir Sección 2</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            void handleThemeSectionImageUpload(
                              theme.id,
                              'heroImageUrl',
                              e.target.files?.[0]
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="flex items-center gap-1 text-[11px] font-bold uppercase text-zinc-500 mb-1">
                        <Calendar className="w-3 h-3" /> Programar Desde (opcional)
                      </label>
                      <input
                        type="date"
                        value={theme.startDate || ''}
                        onChange={(e) =>
                          handleUpdateTheme(theme.id, { startDate: e.target.value })
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                      />
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-[11px] font-bold uppercase text-zinc-500 mb-1">
                        <Calendar className="w-3 h-3" /> Programar Hasta (opcional)
                      </label>
                      <input
                        type="date"
                        value={theme.endDate || ''}
                        onChange={(e) =>
                          handleUpdateTheme(theme.id, { endDate: e.target.value })
                        }
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* TARJETAS DEL CARRUSEL — PASAJEROS */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <User className="w-4 h-4 text-amber-500" />
                  Tarjetas del Carrusel — PASAJEROS
                </h3>
                <p className="text-xs text-zinc-500">
                  Velocidad del carrusel persiana y gráficas de los 4 servicios para pasajeros.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {[1500, 2000, 2500, 3000].map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, carouselIntervalMs: ms }))}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-black cursor-pointer ${
                      config.carouselIntervalMs === ms
                        ? 'bg-[#FDBE3B] text-[#111827]'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {(ms / 1000).toFixed(1)}s
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  { key: 'viajes', label: 'Viajes' },
                  { key: 'mandaditos', label: 'Mandaditos' },
                  { key: 'fletes', label: 'Fletes' },
                  { key: 'renta', label: 'Renta' },
                ] as const
              ).map((srv) => (
                <div
                  key={srv.key}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 flex flex-col items-center gap-2 bg-[#FFF8E1]/50 dark:bg-zinc-950"
                >
                  <div className="w-full h-20 rounded-lg bg-[#FFF8E1] flex items-center justify-center overflow-hidden">
                    <img
                      src={config.serviceImages[srv.key]}
                      alt={srv.label}
                      className="max-h-full max-w-full object-contain mix-blend-multiply"
                    />
                  </div>
                  <span className="text-xs font-black">{srv.label}</span>
                  <label className="w-full min-h-[34px] px-2 rounded-lg bg-slate-900 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
                    <ImageIcon className="w-3 h-3 text-[#FDBE3B]" /> Cambiar
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        void handleServiceImageUpload(srv.key, e.target.files?.[0])
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>

          {/* TARJETAS DEL CARRUSEL — CONDUCTORES (INDEPENDIENTES DE PASAJEROS) */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-amber-500" />
                  Tarjetas del Carrusel — CONDUCTORES
                </h3>
                <p className="text-xs text-zinc-500">
                  Tarjetas exclusivas que aparecen en la pantalla de inicio de los conductores (independientes de las de pasajeros).
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddDriverCard}
                className="min-h-[36px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-[#FDBE3B] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar Tarjeta Conductor
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {config.driverCards.map((card) => (
                <div
                  key={card.id}
                  className="rounded-2xl border border-amber-200/80 dark:border-zinc-800 p-3.5 space-y-2.5 bg-[#FFF8E1]/45 dark:bg-zinc-950"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-20 h-16 rounded-xl bg-[#FFF8E1] border border-amber-200 flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        src={card.imageUrl}
                        alt={card.title}
                        className="max-h-full max-w-full object-contain mix-blend-multiply"
                      />
                    </div>
                    <div className="flex-1 flex flex-col gap-1.5">
                      <label className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer">
                        <ImageIcon className="w-3 h-3 text-[#FDBE3B]" /> Subir Gráfica Conductor
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            void handleDriverCardImageUpload(card.id, e.target.files?.[0])
                          }
                        />
                      </label>
                      {config.driverCards.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteDriverCard(card.id)}
                          className="min-h-[28px] px-2 rounded-lg text-[11px] font-bold text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Quitar
                        </button>
                      )}
                    </div>
                  </div>

                  <input
                    type="text"
                    value={card.title}
                    onChange={(e) => handleUpdateDriverCard(card.id, { title: e.target.value })}
                    placeholder="Título tarjeta conductor"
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-black"
                  />
                  <input
                    type="text"
                    value={card.subtitle}
                    onChange={(e) => handleUpdateDriverCard(card.id, { subtitle: e.target.value })}
                    placeholder="Subtítulo beneficio conductor"
                    className="w-full min-h-[36px] px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Columna derecha (1/3): Vista Previa Móvil en Vivo (Pasajero / Conductor) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-black uppercase tracking-wider text-zinc-500">
              Vista Previa Móvil
            </p>
            <div className="inline-flex rounded-xl bg-zinc-200 dark:bg-zinc-800 p-0.5 text-[11px] font-black">
              <button
                type="button"
                onClick={() => setPreviewRole('passenger')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  previewRole === 'passenger'
                    ? 'bg-[#FDBE3B] text-[#111827]'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                Pasajero
              </button>
              <button
                type="button"
                onClick={() => setPreviewRole('driver')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                  previewRole === 'driver'
                    ? 'bg-[#FDBE3B] text-[#111827]'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                Conductor
              </button>
            </div>
          </div>

          <div className="rounded-[32px] border-4 border-zinc-900 bg-[#FFFDF7] overflow-hidden shadow-xl max-w-[320px] mx-auto">
            <div className="bg-[#FFFDF7]">
              {/* Sección 1 (+40%) */}
              <div className="relative w-full h-36 overflow-hidden">
                <img
                  src={activePreviewTheme?.section1ImageUrl || '/gobee/welcome/gobee-key-header.jpg'}
                  alt="Sección 1 GoBee"
                  className="w-full h-full block object-fill"
                />
                {previewRole === 'driver' && (
                  <span className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded-full bg-[#111827]/90 border border-[#FDBE3B] text-[8.5px] font-black text-[#FDBE3B]">
                    PORTAL CONDUCTOR
                  </span>
                )}
              </div>
              {/* Sección 2 (+20%) */}
              <div className="relative h-32 overflow-hidden border-b border-amber-200/70">
                <img
                  src={activePreviewTheme?.heroImageUrl || '/gobee/welcome/hero-andes.jpg'}
                  alt="Sección 2 Temporada"
                  className="w-full h-full block object-fill"
                />
              </div>
            </div>
            <div className="p-3.5 space-y-2.5">
              <div className="mx-auto w-fit px-3 py-1 rounded-full bg-[#FDBE3B] text-[#111827] text-[10px] font-black">
                {previewRole === 'driver' ? 'Socio Conductor GoBee' : 'Nuestros Servicios'}
              </div>
              <div
                className="rounded-2xl border-2 border-[#FDBE3B]/50 p-2.5 text-center"
                style={{
                  backgroundColor: '#FFF8E1',
                  backgroundImage:
                    'radial-gradient(circle at center, rgba(255,248,225,0.85) 35%, rgba(253,190,59,0.22) 100%)',
                }}
              >
                <img
                  src={
                    previewRole === 'driver'
                      ? firstDriverCard.imageUrl
                      : config.serviceImages.viajes
                  }
                  alt="Preview tarjeta"
                  className="h-16 mx-auto object-contain mix-blend-multiply"
                />
                <p className="font-display font-black text-xs text-[#111827] mt-1 truncate">
                  {previewRole === 'driver' ? firstDriverCard.title : 'Viajes'}
                </p>
              </div>
              <div className="h-9 rounded-full bg-[#111827] border-2 border-[#FDBE3B] text-white text-[11px] font-black flex items-center justify-center">
                {previewRole === 'driver' ? 'Iniciar Sesión Conductor ›' : 'Iniciar Sesión ›'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
