/**
 * Configuración Nativa Capacitor 6+ — GoBee Ecuador (by Grupo SARA)
 * Empaqueta la aplicación Next.js sin duplicar código fuente para Android (APK/AAB) e iOS.
 */

export interface CapacitorConfigLike {
  appId: string;
  appName: string;
  webDir: string;
  server?: {
    url?: string;
    cleartext?: boolean;
    androidScheme?: string;
    allowNavigation?: string[];
  };
  android?: {
    backgroundColor?: string;
    allowMixedContent?: boolean;
    captureInput?: boolean;
    webContentsDebuggingEnabled?: boolean;
  };
  ios?: {
    backgroundColor?: string;
    contentInset?: string;
  };
  plugins?: Record<string, Record<string, unknown>>;
}

const config: CapacitorConfigLike = {
  appId: 'ec.gruposara.gobee',
  appName: 'GoBee Ecuador',
  webDir: 'out',
  server: {
    url: process.env.NEXT_PUBLIC_APP_URL || 'https://sara-constructora.vercel.app',
    androidScheme: 'https',
    cleartext: false,
    allowNavigation: [
      'sara-constructora.vercel.app',
      '*.supabase.co',
      '*.kushkipagos.com',
      '*.payphone.app',
    ],
  },
  android: {
    backgroundColor: '#000000',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    backgroundColor: '#000000',
    contentInset: 'automatic',
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#FDBE3B',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: true,
      backgroundColor: '#000000',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
