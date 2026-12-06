'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

export interface WelcomeVoiceGreetingProps {
  role: 'PASSENGER' | 'DRIVER';
  isMuted?: boolean;
  onToggleMute?: (muted: boolean) => void;
  className?: string;
}

const GREETINGS: Record<'PASSENGER' | 'DRIVER', string> = {
  PASSENGER: '¡Hola! Bienvenido a GoBee, tu viaje seguro comienza aquí. ¿A dónde vamos hoy?',
  DRIVER: '¡Bienvenido a GoBee Conductor! Tu red GPS está activa. Te deseamos una excelente jornada.',
};

export function speakGobeeText(text: string, muted: boolean): void {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-EC';
    utterance.rate = 1.02;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const spanishVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('es-ec')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('es-419')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('es'));
    if (spanishVoice) {
      utterance.voice = spanishVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Silencioso si speechSynthesis está bloqueado
  }
}

export function WelcomeVoiceGreeting({
  role,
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

    const handleFirstInteraction = () => {
      if (sessionStorage.getItem(storageKey) === '1') return;
      sessionStorage.setItem(storageKey, '1');
      if (!muted) {
        speakGobeeText(GREETINGS[role], false);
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
  }, [role, muted]);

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
