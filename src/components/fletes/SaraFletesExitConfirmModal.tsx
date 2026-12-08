'use client';

import React, { useState } from 'react';
import { AlertCircle, LogOut, Power, Loader2, Volume2 } from 'lucide-react';

interface SaraFletesExitConfirmModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirmExit: () => void | Promise<void>;
  onConfirmSignOut?: () => void | Promise<void>;
  hasActiveTrip?: boolean;
  userName?: string | null;
  role?: 'passenger' | 'driver';
}

export function SaraFletesExitConfirmModal({
  isOpen,
  onCancel,
  onConfirmExit,
  onConfirmSignOut,
  hasActiveTrip = false,
  userName,
  role = 'passenger',
}: SaraFletesExitConfirmModalProps) {
  const [busyMode, setBusyMode] = useState<'exit' | 'signout' | null>(null);

  if (!isOpen) return null;

  const firstName = String(userName || '').trim().split(/\s+/)[0] || '';

  const handleExit = async () => {
    setBusyMode('exit');
    try {
      await onConfirmExit();
    } finally {
      setBusyMode(null);
    }
  };

  const handleSignOut = async () => {
    if (!onConfirmSignOut) return;
    setBusyMode('signout');
    try {
      await onConfirmSignOut();
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-2xl text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#FDBE3B]/15 border border-[#FDBE3B]/40 text-[#FDBE3B] flex items-center justify-center mx-auto">
          {busyMode ? <Volume2 className="w-6 h-6 animate-pulse" /> : <AlertCircle className="w-6 h-6" />}
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-black text-white">
            {busyMode
              ? `¡Hasta pronto${firstName ? `, ${firstName}` : ''}!`
              : hasActiveTrip
              ? '¿Seguro que deseas salir?'
              : role === 'driver'
              ? '¿Salir de GoBee Conductor?'
              : '¿Salir de GoBee?'}
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            {busyMode
              ? `Gracias${firstName ? `, ${firstName},` : ''} por utilizar GoBee. ¡Regresa pronto!`
              : hasActiveTrip
              ? 'Tienes un viaje en progreso. El seguimiento satelital continuará activo en segundo plano.'
              : 'Puedes salir manteniendo tu sesión recordada o cerrar sesión por completo para ingresar con otra cuenta.'}
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={busyMode !== null}
            onClick={handleExit}
            className="w-full min-h-[46px] bg-[#FDBE3B] hover:bg-[#F59E0B] disabled:opacity-60 text-[#111827] font-black py-2.5 px-4 rounded-xl text-xs transition-colors flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer"
          >
            {busyMode === 'exit' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Power className="w-4 h-4" />
            )}
            <span>Salir de GoBee</span>
          </button>

          {onConfirmSignOut && (
            <button
              type="button"
              disabled={busyMode !== null}
              onClick={handleSignOut}
              className="w-full min-h-[44px] bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 disabled:opacity-60 text-rose-200 font-bold py-2.5 px-4 rounded-xl text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {busyMode === 'signout' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
              <span>Cerrar sesión completamente</span>
            </button>
          )}

          <button
            type="button"
            disabled={busyMode !== null}
            onClick={onCancel}
            className="w-full min-h-[44px] bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-bold py-2.5 px-4 rounded-xl text-xs transition-colors cursor-pointer"
          >
            Continuar aquí
          </button>
        </div>
      </div>
    </div>
  );
}
