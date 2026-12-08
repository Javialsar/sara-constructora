'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export interface WelcomeVoiceGreetingProps {
  role: 'PASSENGER' | 'DRIVER';
  userName?: string | null;
  isMuted?: boolean;
  onToggleMute?: (muted: boolean) => void;
  className?: string;
}

export function getSystemTimeSalutation(date: Date = new Date()): 'Buenos días' | 'Buenas tardes' | 'Buenas noches' {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Buenos días';
  if (hour >= 12 && hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

export function buildSystemTimeGreeting(role: 'PASSENGER' | 'DRIVER', userName?: string | null): string {
  const salutation = getSystemTimeSalutation();
  const firstName = String(userName || '').trim().split(/\s+/)[0] || '';
  const namePart = firstName ? `, ${firstName}` : '';
  if (role === 'DRIVER') {
    return `¡${salutation}${namePart}! Bienvenido a GoBee, hoy será nuestro mejor día, muchos éxitos en tu ruta.`;
  }
  return `¡${salutation}${namePart}! Bienvenido a GoBee, el mejor servicio de viajes. Siéntete seguro en todo momento.`;
}

function selectBestSpanishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const spanishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
  if (spanishVoices.length === 0) return null;

  const preferredPatterns = [
    /natural/i,
    /neural/i,
    /google.*espa[nñ]ol/i,
    /dalia|sabina|raul|paulina|monica|jorge|sofia|camila/i,
    /es-ec/i,
    /es-mx|es-co|es-419|es-us/i,
  ];

  for (const pattern of preferredPatterns) {
    const match = spanishVoices.find(
      (v) => pattern.test(v.name) || pattern.test(v.lang)
    );
    if (match) return match;
  }

  return spanishVoices[0];
}

let activeGobeeUtterance: SpeechSynthesisUtterance | null = null;

export function unlockGobeeSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const primer = new SpeechSynthesisUtterance(' ');
    primer.volume = 0;
    primer.rate = 10;
    synth.speak(primer);
    synth.resume();
  } catch {
    // Silencioso
  }
}

export function speakGobeeText(
  text: string,
  muted: boolean,
  onEnd?: () => void
): void {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-EC';
    utterance.rate = 0.96;
    utterance.pitch = 1.03;
    utterance.volume = 1.0;

    const bestVoice = selectBestSpanishVoice(synth.getVoices());
    if (bestVoice) {
      utterance.voice = bestVoice;
    }

    // Retener referencia global para evitar que Chrome Android haga GC del utterance a mitad de frase
    activeGobeeUtterance = utterance;

    let finished = false;
    const finishOnce = () => {
      if (finished) return;
      finished = true;
      activeGobeeUtterance = null;
      onEnd?.();
    };

    utterance.onend = finishOnce;
    utterance.onerror = finishOnce;

    // Ejecución SÍNCRONA sin setTimeout para preservar el token de gesto de usuario en Android/iOS
    synth.speak(utterance);
    synth.resume();
  } catch {
    onEnd?.();
  }
}

export function WelcomeVoiceGreeting({
  role,
  userName,
  isMuted: controlledMuted,
  onToggleMute,
  className = '',
}: WelcomeVoiceGreetingProps) {
  const [internalMuted, setInternalMuted] = useState(false);
  const muted = controlledMuted ?? internalMuted;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const storageKey = `gobee_welcome_spoken_${role}`;
    if (sessionStorage.getItem(storageKey) === '1') return;

    const greetingText = buildSystemTimeGreeting(role, userName);

    // Si acaba de registrarse o iniciar sesión (?welcome=1), intentar reproducir saludo inmediatamente
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1' && !muted) {
      sessionStorage.setItem(storageKey, '1');
      speakGobeeText(greetingText, false);
      return;
    }

    const handleFirstInteraction = () => {
      if (sessionStorage.getItem(storageKey) === '1') return;
      sessionStorage.setItem(storageKey, '1');
      if (!muted) {
        speakGobeeText(greetingText, false);
      }
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { once: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [role, userName, muted]);

  const handleToggle = useCallback(() => {
    const next = !muted;
    if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (onToggleMute) {
      onToggleMute(next);
    } else {
      setInternalMuted(next);
    }
  }, [muted, onToggleMute]);

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={muted ? 'Activar avisos de voz GoBee' : 'Silenciar avisos de voz GoBee'}
      title={muted ? 'Activar audio' : 'Silenciar audio'}
      className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-2xl px-3 border transition-colors ${
        muted
          ? 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'
          : 'bg-[#FDBE3B]/20 text-[#0F172A] border-[#F59E0B] hover:bg-[#FDBE3B]/35'
      } ${className}`}
    >
      {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5 text-[#D97706]" />}
      <span className="text-xs font-extrabold hidden sm:inline">
        {muted ? 'Silenciado' : 'Audio'}
      </span>
    </button>
  );
}
