'use client';

/**
 * Despedida por Voz + Salida Inteligente (App Nativa Capacitor vs. Web) — GoBee Ecuador
 * - Reproduce: "Gracias, [Nombre], por utilizar GoBee. ¡Regresa pronto!"
 * - En App Nativa Android/iOS (Capacitor): cierra la app limpiamente (`App.exitApp()`).
 * - En Web (PC o navegador móvil): redirige a `/gobee` (o a `/modulos/fletes/auth` si cerró sesión).
 */

import { isNativeCapacitorPlatform } from '@/lib/native-gps';

interface CapacitorAppPluginLike {
  exitApp?: () => Promise<void> | void;
}

function getFirstName(fullName?: string | null): string {
  const clean = String(fullName || '').trim();
  if (!clean) return '';
  return clean.split(/\s+/)[0] || '';
}

let activeFarewellUtterance: SpeechSynthesisUtterance | null = null;

export function playGobeeFarewellVoice(userName?: string | null): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }

    const firstName = getFirstName(userName);
    const phrase = firstName
      ? `Gracias, ${firstName}, por utilizar GoBee. ¡Regresa pronto!`
      : 'Gracias por utilizar GoBee. ¡Regresa pronto!';

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      activeFarewellUtterance = null;
      resolve();
    };

    // Timeout de seguridad para nunca bloquear la salida si el motor TTS no dispara onend
    const safetyTimer = setTimeout(done, 3000);

    try {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }
      const utterance = new SpeechSynthesisUtterance(phrase);
      utterance.lang = 'es-EC';
      utterance.rate = 0.98;
      utterance.pitch = 1.02;
      utterance.volume = 1.0;

      const voices = synth.getVoices();
      const spanishVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith('es-ec')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('es-419')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('es'));
      if (spanishVoice) {
        utterance.voice = spanishVoice;
      }

      activeFarewellUtterance = utterance;

      utterance.onend = () => {
        clearTimeout(safetyTimer);
        done();
      };
      utterance.onerror = () => {
        clearTimeout(safetyTimer);
        done();
      };

      // Llamada síncrona dentro del clic del usuario para garantizar reproducción en Android/iOS
      synth.speak(utterance);
      synth.resume();
    } catch {
      clearTimeout(safetyTimer);
      done();
    }
  });
}

export async function executeGobeeExit(options: {
  mode: 'exit_app' | 'sign_out';
  role: 'passenger' | 'driver';
  userName?: string | null;
  signOutFn?: () => Promise<unknown>;
}): Promise<void> {
  const { mode, role, userName, signOutFn } = options;

  // 1. Reproducir despedida de voz personalizada
  await playGobeeFarewellVoice(userName);

  // 2. Si el usuario eligió "Cerrar sesión", invalidar sesión Supabase real
  if (mode === 'sign_out' && signOutFn) {
    try {
      await signOutFn();
    } catch {
      // Continuar con redirección aunque falle el endpoint
    }
    if (typeof window !== 'undefined') {
      const authRol = role === 'driver' ? 'conductor' : 'cliente';
      window.location.href = `/modulos/fletes/auth?rol=${authRol}`;
    }
    return;
  }

  // 3. Si eligió "Salir de GoBee" (mantiene sesión recordada):
  //    - En App Nativa Capacitor (Android): cerrar la aplicación
  //    - En Web / navegador: regresar al portal oficial de GoBee (/gobee)
  if (typeof window !== 'undefined') {
    if (isNativeCapacitorPlatform()) {
      const cap = (window as unknown as { Capacitor?: { Plugins?: { App?: CapacitorAppPluginLike } } })
        .Capacitor;
      if (cap?.Plugins?.App?.exitApp) {
        await cap.Plugins.App.exitApp();
        return;
      }
    }
    window.location.href = '/gobee?landing=1';
  }
}
