'use client';

/**
 * Servicio de Notificaciones Push FCM de Alta Prioridad — GoBee Ecuador
 * Canal sonoro Android: `gobee_new_ride_alert`
 * Registra el `fcm_token` en `public.user_devices` vía `/api/gobee/devices`.
 */

import { isNativeCapacitorPlatform } from './native-gps';

interface PushPluginLike {
  requestPermissions: () => Promise<{ receive: string }>;
  register: () => Promise<void>;
  createChannel?: (channel: Record<string, unknown>) => Promise<void>;
  addListener: (event: string, cb: (payload: Record<string, unknown>) => void) => Promise<{ remove: () => void }>;
}

export async function initializeGobeePushNotifications(
  role: 'passenger' | 'driver',
  onIncomingNotification?: (payload: Record<string, unknown>) => void
): Promise<{ enabled: boolean; reason?: string }> {
  if (typeof window === 'undefined' || !isNativeCapacitorPlatform()) {
    return { enabled: false, reason: 'web_platform' };
  }

  const cap = (window as unknown as { Capacitor?: { Plugins?: { PushNotifications?: PushPluginLike } } }).Capacitor;
  const push = cap?.Plugins?.PushNotifications;
  if (!push) {
    return { enabled: false, reason: 'plugin_unavailable' };
  }

  try {
    const perm = await push.requestPermissions();
    if (perm.receive !== 'granted') {
      return { enabled: false, reason: 'permission_denied' };
    }

    // Crear canal Android de alta prioridad con alerta sonora para conductores
    if (push.createChannel) {
      await push.createChannel({
        id: 'gobee_new_ride_alert',
        name: 'Alertas de Viajes GoBee',
        description: 'Notificaciones sonoras prioritarias para solicitudes de viaje y alertas SOS.',
        importance: 5,
        visibility: 1,
        sound: 'gobee_ride_alert.wav',
        vibration: true,
      });
    }

    await push.addListener('registration', async (tokenObj) => {
      const token = String(tokenObj?.value || '').trim();
      if (!token) return;
      try {
        await fetch('/api/gobee/devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fcm_token: token,
            role,
            platform: 'android',
          }),
        });
      } catch {
        // Reintentar en próximo inicio de app
      }
    });

    await push.addListener('pushNotificationReceived', (notification) => {
      onIncomingNotification?.(notification);
    });

    await push.register();
    return { enabled: true };
  } catch {
    return { enabled: false, reason: 'init_error' };
  }
}
