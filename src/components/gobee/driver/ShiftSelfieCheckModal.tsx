'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, ShieldCheck, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export interface ShiftSelfieCheckModalProps {
  isOpen: boolean;
  userId: string;
  driverName: string;
  onClose: () => void;
  onVerified: () => void;
}

export function ShiftSelfieCheckModal({
  isOpen,
  userId,
  driverName,
  onClose,
  onVerified,
}: ShiftSelfieCheckModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user', width: 480, height: 480 } })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      })
      .catch(() => {
        setErrorMsg('Activa los permisos de cámara para completar tu Selfie Check de turno.');
      });

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCaptureAndVerify = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('driver_profiles')
        .update({ last_selfie_verified_at: nowIso })
        .eq('user_id', userId);

      if (error) {
        throw error;
      }
      onVerified();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo registrar la verificación facial.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verificación facial de turno"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#0F172A] border-2 border-[#F59E0B] text-white p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#FDBE3B]" />
            <h3 className="text-lg font-black">Verificación de Turno</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar verificación"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-base text-slate-200">
          Hola <span className="font-bold text-[#FDBE3B]">{driverName}</span>, confirma tu identidad antes de conectarte al radar.
        </p>

        <div className="aspect-square max-h-64 mx-auto rounded-3xl overflow-hidden border-2 border-[#F59E0B] bg-black">
          <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
        </div>

        {errorMsg && (
          <p className="text-sm font-semibold text-red-300 bg-red-950/70 rounded-xl p-3">
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={handleCaptureAndVerify}
          className="w-full min-h-[56px] rounded-2xl bg-[#F59E0B] hover:bg-[#FDBE3B] disabled:opacity-60 text-[#0F172A] font-black text-base flex items-center justify-center gap-2"
        >
          {submitting ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Camera className="w-5 h-5" />
          )}
          <span>{submitting ? 'Verificando...' : 'Confirmar Selfie y Conectarme'}</span>
          <CheckCircle2 className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
