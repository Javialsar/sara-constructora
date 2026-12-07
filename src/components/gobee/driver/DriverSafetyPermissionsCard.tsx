'use client';

import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Mic, ShieldAlert, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export interface DriverSafetyPermissionsCardProps {
  userId?: string;
  initialMicConsent?: boolean;
  initialCameraConsent?: boolean;
  onNotify?: (msg: string) => void;
}

type BrowserPermState = 'granted' | 'denied' | 'prompt' | 'unknown';

export function DriverSafetyPermissionsCard({
  userId,
  initialMicConsent = false,
  initialCameraConsent = false,
  onNotify,
}: DriverSafetyPermissionsCardProps) {
  const [micConsent, setMicConsent] = useState(initialMicConsent);
  const [cameraConsent, setCameraConsent] = useState(initialCameraConsent);
  const [micBrowserState, setMicBrowserState] = useState<BrowserPermState>('unknown');
  const [camBrowserState, setCamBrowserState] = useState<BrowserPermState>('unknown');
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    setMicConsent(initialMicConsent);
  }, [initialMicConsent]);

  useEffect(() => {
    setCameraConsent(initialCameraConsent);
  }, [initialCameraConsent]);

  const refreshBrowserPermissions = async () => {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    try {
      const micRes = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      setMicBrowserState(micRes.state);
      micRes.onchange = () => setMicBrowserState(micRes.state);
    } catch {}
    try {
      const camRes = await navigator.permissions.query({
        name: 'camera' as PermissionName,
      });
      setCamBrowserState(camRes.state);
      camRes.onchange = () => setCamBrowserState(camRes.state);
    } catch {}
  };

  useEffect(() => {
    void refreshBrowserPermissions();
  }, []);

  const persistConsent = async (nextMic: boolean, nextCam: boolean) => {
    if (typeof window !== 'undefined' && userId) {
      try {
        window.localStorage.setItem(
          `gobee_safety_perms_${userId}`,
          JSON.stringify({
            mic: nextMic,
            camera: nextCam,
            updatedAt: new Date().toISOString(),
          })
        );
      } catch {}
    }

    try {
      const supabase = createClient();
      await supabase.auth.updateUser({
        data: {
          safety_mic_consent: nextMic,
          safety_camera_consent: nextCam,
          safety_consent_at: new Date().toISOString(),
        },
      });
    } catch {
      // Mantiene preferencia local si falla la red
    }
  };

  const handleRequestDevicePermissions = async (
    wantMic: boolean,
    wantCam: boolean
  ) => {
    if (!wantMic && !wantCam) {
      await persistConsent(false, false);
      onNotify?.('Permisos de seguridad desactivados en tu perfil.');
      return;
    }

    setRequesting(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: wantMic,
          video: wantCam ? { facingMode: 'user' } : false,
        });
        // Liberar hardware inmediatamente después de obtener/verificar el permiso
        stream.getTracks().forEach((t) => t.stop());
      }
      await refreshBrowserPermissions();
      await persistConsent(wantMic, wantCam);
      onNotify?.('✅ Permisos de micrófono y cámara habilitados para tu seguridad en ruta.');
    } catch {
      await refreshBrowserPermissions();
      onNotify?.(
        '⚠️ El navegador bloqueó el acceso. Habilita Micrófono/Cámara en el candado de la barra de direcciones.'
      );
    } finally {
      setRequesting(false);
    }
  };

  const renderBadge = (state: BrowserPermState) => {
    if (state === 'granted') {
      return (
        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
          Permitido
        </span>
      );
    }
    if (state === 'denied') {
      return (
        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">
          Bloqueado
        </span>
      );
    }
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
        Por confirmar
      </span>
    );
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-base font-black text-white">
              Permisos de Seguridad (Micrófono y Cámara)
            </h3>
            <p className="text-xs text-slate-400">
              Se activan únicamente durante alertas SOS, verificación facial de turno, e-POD o traductor en vivo.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Micrófono */}
        <label className="min-h-[64px] rounded-xl bg-slate-950 border border-slate-800 p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:border-amber-500/40 transition-colors">
          <div className="flex items-center gap-3 min-w-0">
            <Mic className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Micrófono de Seguridad</span>
                {renderBadge(micBrowserState)}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Evidencia ambiental SOS e Intérprete por voz
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={micConsent}
            onChange={(e) => {
              const next = e.target.checked;
              setMicConsent(next);
              void persistConsent(next, cameraConsent);
            }}
            className="w-5 h-5 accent-amber-500 shrink-0 cursor-pointer"
          />
        </label>

        {/* Cámara */}
        <label className="min-h-[64px] rounded-xl bg-slate-950 border border-slate-800 p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:border-amber-500/40 transition-colors">
          <div className="flex items-center gap-3 min-w-0">
            <Camera className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Cámara de Respaldo</span>
                {renderBadge(camBrowserState)}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Selfie Check de turno y acta digital e-POD
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={cameraConsent}
            onChange={(e) => {
              const next = e.target.checked;
              setCameraConsent(next);
              void persistConsent(micConsent, next);
            }}
            className="w-5 h-5 accent-amber-500 shrink-0 cursor-pointer"
          />
        </label>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Privacidad LOPDP: Los archivos SOS se cifran en bucket privado de Grupo SARA.
          </span>
        </p>

        <button
          type="button"
          disabled={requesting}
          onClick={() => void handleRequestDevicePermissions(micConsent, cameraConsent)}
          className="min-h-[46px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {requesting ? 'Verificando permisos...' : 'Habilitar y Probar Permisos'}
          </span>
        </button>
      </div>
    </div>
  );
}
