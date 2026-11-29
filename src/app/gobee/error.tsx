'use client';

import React from 'react';
import Link from 'next/link';
import { RefreshCw, ArrowLeft } from 'lucide-react';
import { GobeeHexLogo } from '@/components/gobee/GobeeHexLogo';

export default function GobeeError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#070B14] text-white flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-3xl bg-slate-900 border border-slate-800 p-7 text-center space-y-5 shadow-2xl">
        <div className="flex justify-center">
          <GobeeHexLogo size="md" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-black">Actualizando versión de GoBee</h1>
          <p className="text-sm text-slate-300">
            Se publicó una nueva versión de la plataforma. Recarga la pantalla para cargar los recursos actualizados.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.location.reload();
              } else {
                reset();
              }
            }}
            className="min-h-[46px] px-5 rounded-xl bg-[#FDBE3B] hover:bg-[#F59E0B] text-[#111827] font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Recargar GoBee</span>
          </button>
          <Link
            href="/"
            className="min-h-[46px] px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Inicio</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
