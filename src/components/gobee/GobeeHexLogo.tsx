'use client';

import React from 'react';

export interface GobeeHexLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'hero';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<GobeeHexLogoProps['size']>, string> = {
  xs: 'w-7 h-7',
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  hero: 'w-28 h-28 sm:w-32 sm:h-32',
};

/**
 * Emblema Oficial GoBee · Grupo SARA:
 * Escudo hexagonal biselado en oro miel con racimo geométrico de panal de 3 celdas
 * fusionado con vector aerodinámico de navegación GPS / alas de abeja.
 */
export function GobeeHexLogo({ size = 'sm', className = '' }: GobeeHexLogoProps) {
  const gradId = React.useId();

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${SIZE_MAP[size]} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full drop-shadow-[0_8px_22px_rgba(253,190,59,0.38)]"
      >
        <defs>
          <linearGradient id={`${gradId}-goldOuter`} x1="16" y1="8" x2="104" y2="112" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFE380" />
            <stop offset="48%" stopColor="#FDBE3B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
          <linearGradient id={`${gradId}-darkCore`} x1="25" y1="18" x2="95" y2="102" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#090D16" />
          </linearGradient>
          <linearGradient id={`${gradId}-wingGold`} x1="60" y1="24" x2="60" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF0A8" />
            <stop offset="55%" stopColor="#FDBE3B" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>

        {/* 1. Escudo Hexagonal Exterior en Oro Miel */}
        <path
          d="M60 5L106 31.5V88.5L60 115L14 88.5V31.5L60 5Z"
          fill={`url(#${gradId}-goldOuter)`}
        />

        {/* 2. Núcleo Hexagonal Oscuro de Alto Contraste */}
        <path
          d="M60 13.5L98.5 35.8V84.2L60 106.5L21.5 84.2V35.8L60 13.5Z"
          fill={`url(#${gradId}-darkCore)`}
        />

        {/* 3. Anillo Interior Sutil de Colmena */}
        <path
          d="M60 19L93.5 38.5V81.5L60 101L26.5 81.5V38.5L60 19Z"
          stroke="#FDBE3B"
          strokeOpacity="0.28"
          strokeWidth="1.6"
        />

        {/* 4. Racimo Inferior de 3 Celdas Hexagonales de Panal */}
        {/* Celda izquierda */}
        <path
          d="M44 63L53.5 68.5V79.5L44 85L34.5 79.5V68.5L44 63Z"
          fill="#FDBE3B"
          fillOpacity="0.18"
          stroke="#FDBE3B"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {/* Celda derecha */}
        <path
          d="M76 63L85.5 68.5V79.5L76 85L66.5 79.5V68.5L76 63Z"
          fill="#FDBE3B"
          fillOpacity="0.18"
          stroke="#FDBE3B"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {/* Celda central inferior (núcleo de miel sólida) */}
        <path
          d="M60 72L69.5 77.5V88.5L60 94L50.5 88.5V77.5L60 72Z"
          fill={`url(#${gradId}-wingGold)`}
        />

        {/* 5. Vector Aerodinámico GPS + Alas de Abeja en Ascenso */}
        <path
          d="M60 24L84 61L68.5 56.5L60 43.5L51.5 56.5L36 61L60 24Z"
          fill={`url(#${gradId}-wingGold)`}
        />
        {/* Destello central de precisión */}
        <path
          d="M60 24L60 51L51.5 56.5L36 61L60 24Z"
          fill="#FFF7CC"
          fillOpacity="0.35"
        />
      </svg>
    </div>
  );
}

export default GobeeHexLogo;
