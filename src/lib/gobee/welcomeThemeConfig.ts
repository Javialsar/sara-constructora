export interface GobeeSeasonalThemeItem {
  id: string;
  name: string;
  tagline: string;
  section1ImageUrl?: string; // Fotografía Sección 1 (Cabecera Superior / Logo GoBee)
  heroImageUrl: string;      // Fotografía Sección 2 (Banner Dinámico de Temporada)
  startDate?: string;        // YYYY-MM-DD (opcional para programación automática)
  endDate?: string;          // YYYY-MM-DD
}

export interface GobeeDriverWelcomeCard {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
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
  driverCards: GobeeDriverWelcomeCard[];
  themes: GobeeSeasonalThemeItem[];
  updatedAt?: string;
}

export const DEFAULT_GOBEE_DRIVER_CARDS: GobeeDriverWelcomeCard[] = [
  {
    id: 'drv-ganancias',
    title: 'Gana 88% a 90% por Viaje',
    subtitle: 'Comisión justa y ganancias reales en cada ruta',
    imageUrl: '/gobee/welcome/driver-ganancias.jpg',
  },
  {
    id: 'drv-billetera',
    title: 'Cobro Directo y Billetera',
    subtitle: 'Efectivo al instante o retiro directo a tu banco',
    imageUrl: '/gobee/welcome/driver-billetera.jpg',
  },
  {
    id: 'drv-multiservicio',
    title: '4 Servicios en 1 App',
    subtitle: 'Viajes, Mandaditos, Fletes y Renta sin pausas',
    imageUrl: '/gobee/welcome/driver-multiservicio.jpg',
  },
  {
    id: 'drv-seguridad',
    title: 'Radar GPS y SOS 24/7',
    subtitle: 'Monitoreo en vivo conectado a Central y ECU-911',
    imageUrl: '/gobee/welcome/driver-seguridad.jpg',
  },
];

export const DEFAULT_GOBEE_WELCOME_THEME_CONFIG: GobeeWelcomeThemeConfig = {
  activeThemeId: 'andes-base',
  carouselIntervalMs: 2000,
  serviceImages: {
    viajes: '/gobee/welcome/card-viajes.jpg',
    mandaditos: '/gobee/welcome/card-mandaditos.jpg',
    fletes: '/gobee/welcome/card-fletes.jpg',
    renta: '/gobee/welcome/card-renta.jpg',
  },
  driverCards: DEFAULT_GOBEE_DRIVER_CARDS,
  themes: [
    {
      id: 'andes-base',
      name: 'Andes · Cariamanga Base',
      tagline: 'Tu viaje seguro y placentero',
      section1ImageUrl: '/gobee/welcome/gobee-key-header.jpg',
      heroImageUrl: '/gobee/welcome/hero-andes.jpg',
      startDate: '',
      endDate: '',
    },
  ],
};
