'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Gift, Sparkles, X, ArrowRight, MapPin } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { DEFAULT_GOBEE_PROMOS } from '@/lib/gobee/gobeeWalletConstants';
import {
  formatZoneLabel,
  inferEcuadorZoneFromCoords,
} from '@/lib/gobee/ecuadorGeoCatalog';
import { getActiveZonedNotificationsForBellAction } from '@/app/actions/gobeeNotificationsActions';

export interface GobeeNotificationItem {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  zoneLabel?: string;
  isPromo?: boolean;
  minRechargeUSD?: number;
  bonusUSD?: number;
  read?: boolean;
}

export interface GobeeNotificationBellProps {
  role: 'cliente' | 'conductor';
  theme?: 'dark' | 'light';
  onOpenWalletWithPromo?: (suggestedAmountUSD: number) => void;
}

const READ_STORAGE_KEY = 'gobee_read_notifications_v1';

function detectStoredUserZone(): { pais: string; provincia?: string; ciudad?: string } {
  if (typeof window === 'undefined') return { pais: 'Ecuador' };
  try {
    // Leer última posición GPS persistida por el módulo GoBee si existe
    const rawPos =
      window.localStorage.getItem('sara_fletes_last_known_pos') ||
      window.localStorage.getItem('sara_fletes_last_pos');
    if (rawPos) {
      const parsed = JSON.parse(rawPos) as { lat?: number; lng?: number };
      if (typeof parsed?.lat === 'number' && typeof parsed?.lng === 'number') {
        return inferEcuadorZoneFromCoords(parsed.lat, parsed.lng);
      }
    }
  } catch {
    // ignore storage errors
  }
  return { pais: 'Ecuador' };
}

function buildFallbackItems(role: 'cliente' | 'conductor'): GobeeNotificationItem[] {
  if (role === 'cliente') {
    return [
      {
        id: 'promo-welcome-ride',
        title: '🎁 1er Viaje Gratis por Registrarte ($2.50 USD)',
        message:
          'Al crear tu cuenta de cliente tienes hasta $2.50 USD acreditados en tu Billetera GoBee para tu primer viaje.',
        createdAt: new Date().toISOString(),
        zoneLabel: 'País: Ecuador',
        isPromo: true,
      },
      ...DEFAULT_GOBEE_PROMOS.map((p) => ({
        id: p.id,
        title: p.title,
        message: p.description,
        createdAt: p.createdAt,
        zoneLabel: 'País: Ecuador',
        isPromo: true,
        minRechargeUSD: p.minRechargeUSD,
        bonusUSD: p.bonusUSD,
      })),
    ];
  }

  return [
    {
      id: 'driver-wallet-info',
      title: '💸 Nuevo Saldo de Retiro Activo',
      message:
        'Cuando un pasajero te pague con Billetera GoBee, el monto neto (descontada la comisión) sube directo a tu Saldo de Retiro bancario.',
      createdAt: new Date().toISOString(),
      zoneLabel: 'Todos (Global)',
    },
  ];
}

export function GobeeNotificationBell({
  role,
  theme = 'dark',
  onOpenWalletWithPromo,
}: GobeeNotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<GobeeNotificationItem[]>(() => buildFallbackItems(role));
  const [readIds, setReadIds] = useState<Record<string, boolean>>({});
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(READ_STORAGE_KEY);
      if (saved) setReadIds(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const loadNotifications = useCallback(async () => {
    const fallbackPromos = buildFallbackItems(role);
    try {
      const userZone = detectStoredUserZone();

      // 1. Obtener notificaciones programadas y zonificadas activas en la ventana fechaInicio..fechaFin
      const scheduledActive = await getActiveZonedNotificationsForBellAction({
        role,
        pais: userZone.pais,
        provincia: userZone.provincia,
        ciudad: userZone.ciudad,
      });

      const mappedScheduled: GobeeNotificationItem[] = scheduledActive.map((s) => ({
        id: s.id,
        title: s.titulo,
        message: s.mensaje,
        createdAt: s.createdAt,
        zoneLabel: formatZoneLabel(s),
        isPromo: Boolean(s.bonoRecargaMinUSD && s.bonoRegaloUSD),
        minRechargeUSD: s.bonoRecargaMinUSD,
        bonusUSD: s.bonoRegaloUSD,
      }));

      // 2. Obtener también notificaciones directas de notificaciones_globales (ej. bono de bienvenida personal)
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const targetType = role === 'conductor' ? 'conductor_gobee' : 'cliente_gobee';
      const { data } = await supabase
        .from('notificaciones_globales')
        .select('id, titulo, mensaje, created_at, destinatario_id, destinatario_tipo')
        .in('destinatario_tipo', [targetType, 'todos_gobee'])
        .order('created_at', { ascending: false })
        .limit(8);

      const filteredDb: GobeeNotificationItem[] = (data || [])
        .filter((row) => !row.destinatario_id || (user && row.destinatario_id === user.id))
        .map((row) => ({
          id: String(row.id),
          title: String(row.titulo || 'Notificación GoBee'),
          message: String(row.mensaje || ''),
          createdAt: String(row.created_at || new Date().toISOString()),
          isPromo:
            String(row.titulo || '').toLowerCase().includes('recarga') ||
            String(row.titulo || '').includes('🎁'),
        }));

      // Combinar sin duplicados priorizando las programadas/zonificadas vigentes
      const combined = [...mappedScheduled, ...filteredDb];
      if (combined.length === 0) {
        setItems(fallbackPromos);
      } else {
        // Mantener bono 1er viaje gratis visible para clientes nuevos
        const welcome =
          role === 'cliente' ? [fallbackPromos[0]] : [];
        setItems([...combined, ...welcome]);
      }
    } catch {
      setItems(fallbackPromos);
    }
  }, [role]);

  useEffect(() => {
    loadNotifications();

    if (typeof window === 'undefined') return;
    const onFocus = () => loadNotifications();
    // Re-evaluar automáticamente cada 60s por si inicia o termina una campaña programada
    const interval = setInterval(loadNotifications, 60000);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadNotifications]);

  const unreadCount = items.filter((i) => !readIds[i.id]).length;

  const markAllAsRead = () => {
    const next: Record<string, boolean> = { ...readIds };
    items.forEach((i) => {
      next[i.id] = true;
    });
    setReadIds(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  };

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      loadNotifications();
      if (unreadCount > 0) {
        markAllAsRead();
      }
    }
  };

  const isLight = theme === 'light';

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notificaciones y promociones GoBee"
        className={`relative min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
          isLight
            ? 'bg-zinc-100 hover:bg-zinc-200 border-black/10 text-[#09090B]'
            : 'bg-slate-900/90 hover:bg-slate-800 border-white/15 text-white'
        }`}
      >
        <Bell className="w-4 h-4 text-[#FDBE3B]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-white font-mono text-[10px] font-black flex items-center justify-center shadow">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[320px] sm:w-[360px] max-h-[75dvh] overflow-y-auto rounded-2xl bg-[#0B1120] border border-slate-700/90 text-white shadow-2xl z-[9000] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#FDBE3B]" />
              <span className="text-xs font-black uppercase tracking-wider text-white">
                Promociones & Avisos GoBee
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl p-3 border space-y-2 ${
                  item.isPromo
                    ? 'bg-gradient-to-br from-[#FDBE3B]/15 to-slate-900 border-[#FDBE3B]/40'
                    : 'bg-slate-900/90 border-slate-800'
                }`}
              >
                <div className="flex items-start gap-2">
                  <Gift className="w-4 h-4 text-[#FDBE3B] shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-extrabold text-white leading-snug">
                        {item.title}
                      </h4>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">{item.message}</p>
                    {item.zoneLabel && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-300/90 pt-0.5">
                        <MapPin className="w-2.5 h-2.5" />
                        {item.zoneLabel}
                      </span>
                    )}
                  </div>
                </div>

                {role === 'cliente' && item.minRechargeUSD && onOpenWalletWithPromo && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onOpenWalletWithPromo(item.minRechargeUSD || 10);
                    }}
                    className="w-full min-h-[36px] rounded-lg bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>
                      Recargar ${item.minRechargeUSD} y ganar +${item.bonusUSD || 3}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default GobeeNotificationBell;
