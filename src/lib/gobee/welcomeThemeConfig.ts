export interface GobeeSeasonalThemeItem {
  id: string;
  name: string;
  tagline: string;
  heroImageUrl: string;
  startDate?: string; // YYYY-MM-DD (opcional para programación automática)
  endDate?: string;   // YYYY-MM-DD
}

export interface GobeeWelcomeThemeConfig {
  activeThemeId: string;
  carouselIntervalMs: number;
  serviceImages: {
    viajes: string;
    mandaditos: string;
    fletes: string;
    renta: string;
  };
  themes: GobeeSeasonalThemeItem[];
  updatedAt?: string;
}

export const DEFAULT_GOBEE_WELCOME_THEME_CONFIG: GobeeWelcomeThemeConfig = {
  activeThemeId: 'andes-base',
  carouselIntervalMs: 2000,
  serviceImages: {
    viajes: '/gobee/welcome/card-viajes.jpg',
    mandaditos: '/gobee/welcome/card-mandaditos.jpg',
    fletes: '/gobee/welcome/card-fletes.jpg',
    renta: '/gobee/welcome/card-renta.jpg',
  },
  themes: [
    {
      id: 'andes-base',
      name: 'Andes · Cariamanga Base',
      tagline: 'Tu viaje seguro y placentero',
      heroImageUrl: '/gobee/welcome/hero-andes.jpg',
      startDate: '',
      endDate: '',
    },
  ],
};
