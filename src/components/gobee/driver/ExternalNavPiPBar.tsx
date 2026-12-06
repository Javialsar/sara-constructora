'use client';

import React from 'react';
import { ExternalLink, Navigation } from 'lucide-react';

export interface ExternalNavPiPBarProps {
  lat: number;
  lng: number;
  label?: string;
}

export function ExternalNavPiPBar({ lat, lng, label }: ExternalNavPiPBarProps) {
  const wazeUrl = `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
  const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <a
        href={wazeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="min-h-[52px] flex-1 px-4 rounded-2xl bg-sky-500 hover:bg-sky-400 text-[#0F172A] font-black text-sm flex items-center justify-center gap-2 shadow-md transition-colors"
      >
        <Navigation className="w-4 h-4" />
        <span>Waze {label ? `· ${label}` : ''}</span>
        <ExternalLink className="w-4 h-4" />
      </a>
      <a
        href={gmapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="min-h-[52px] flex-1 px-4 rounded-2xl bg-white hover:bg-slate-100 text-[#0F172A] border border-slate-300 font-black text-sm flex items-center justify-center gap-2 shadow-md transition-colors"
      >
        <Navigation className="w-4 h-4 text-[#D97706]" />
        <span>Google Maps</span>
        <ExternalLink className="w-4 h-4" />
      </a>
    </div>
  );
}
