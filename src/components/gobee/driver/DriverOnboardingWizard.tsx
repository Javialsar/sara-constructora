'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  ShieldCheck,
  Upload,
  UserCheck,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export type OnboardingStatus =
  | 'PENDING_DOCS'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED';

export type LicenseCategory = 'C' | 'C1' | 'D' | 'D1' | 'E' | 'E1' | 'G';
export type DriverServiceTier = 'GO' | 'XL' | 'EXPRESS' | 'CARGO';

export function validateEcuadorCedula(cedula: string): boolean {
  const clean = cedula.trim();
  if (!/^\d{10}$/.test(clean)) return false;
  const prov = parseInt(clean.slice(0, 2), 10);
  if ((prov < 1 || prov > 24) && prov !== 30) return false;
  const third = parseInt(clean[2], 10);
  if (third >= 6) return false;

  const coeffs = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let prod = parseInt(clean[i], 10) * coeffs[i];
    if (prod >= 10) prod -= 9;
    sum += prod;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === parseInt(clean[9], 10);
}

export interface DriverOnboardingWizardProps {
  userId: string;
  initialFullName?: string;
  initialPhone?: string;
  initialPlate?: string;
  onStatusUpdated?: (status: OnboardingStatus) => void;
}

export function DriverOnboardingWizard({
  userId,
  initialFullName = '',
  initialPhone = '',
  initialPlate = '',
  onStatusUpdated,
}: DriverOnboardingWizardProps) {
  const supabase = createClient();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Paso 1: Datos personales + selfie
  const [fullName, setFullName] = useState(initialFullName);
  const [cedula, setCedula] = useState('');
  const [phone, setPhone] = useState(initialPhone);
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Paso 2: Documentación ANT
  const [licenseCategory, setLicenseCategory] = useState<LicenseCategory>('C');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [criminalRecordExpiry, setCriminalRecordExpiry] = useState('');
  const [uploadedDocs, setUploadedDocs] = useState<Record<string, string>>({});

  // Paso 3: Vehículo + modalidades
  const [vehicleBrand, setVehicleBrand] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState<number>(2022);
  const [vehicleColor, setVehicleColor] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState(initialPlate);
  const [serviceTiers, setServiceTiers] = useState<DriverServiceTier[]>(['GO']);
  const [matriculaExpiry, setMatriculaExpiry] = useState('');
  const [rtvExpiry, setRtvExpiry] = useState('');

  // Paso 4: Estado de revisión
  const [onboardingStatus, setOnboardingStatus] =
    useState<OnboardingStatus>('PENDING_DOCS');
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data: profile } = await supabase
          .from('driver_profiles')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle();

        if (!active || !profile) return;
        if (profile.full_name) setFullName(profile.full_name);
        if (profile.cedula) setCedula(profile.cedula);
        if (profile.phone) setPhone(profile.phone);
        if (profile.avatar_url) setAvatarUrl(profile.avatar_url);
        if (profile.vehicle_brand) setVehicleBrand(profile.vehicle_brand);
        if (profile.vehicle_model) setVehicleModel(profile.vehicle_model);
        if (profile.vehicle_year) setVehicleYear(profile.vehicle_year);
        if (profile.vehicle_color) setVehicleColor(profile.vehicle_color);
        if (profile.vehicle_plate) setVehiclePlate(profile.vehicle_plate);
        if (Array.isArray(profile.service_tiers) && profile.service_tiers.length > 0) {
          setServiceTiers(profile.service_tiers as DriverServiceTier[]);
        }
        if (profile.onboarding_status) {
          setOnboardingStatus(profile.onboarding_status as OnboardingStatus);
          if (profile.onboarding_status !== 'PENDING_DOCS') {
            setStep(4);
          }
        }
        if (profile.rejection_reason) setRejectionReason(profile.rejection_reason);

        const { data: docs } = await supabase
          .from('driver_documents')
          .select('doc_type, file_path')
          .eq('driver_id', userId);
        if (active && Array.isArray(docs)) {
          const map: Record<string, string> = {};
          for (const d of docs) {
            map[d.doc_type] = d.file_path;
          }
          setUploadedDocs(map);
        }
      } catch {
        // Silencioso si el perfil aún no existe
      }
    })();
    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [supabase, userId]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startSelfieCamera = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setErrorMsg('No se pudo acceder a la cámara. Puedes subir una foto nítida desde tu galería.');
    }
  };

  const captureSelfie = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, 480, 480);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setAvatarUrl(dataUrl);
    stopCamera();
  };

  const uploadPrivateDoc = async (
    docType:
      | 'LICENCIA_ANT'
      | 'MATRICULA_VEHICULAR'
      | 'RTV_VIGENTE'
      | 'ANTECEDENTES_PENALES'
      | 'FOTO_VEHICULO_EXTERIOR'
      | 'FOTO_VEHICULO_INTERIOR',
    file: File,
    expiresAt?: string
  ) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `${userId}/${docType}_${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('driver-docs')
        .upload(path, file, { upsert: true });
      if (upErr) throw upErr;

      const { error: dbErr } = await supabase.from('driver_documents').upsert(
        {
          driver_id: userId,
          doc_type: docType,
          license_category: docType === 'LICENCIA_ANT' ? licenseCategory : null,
          file_path: path,
          expires_at: expiresAt || null,
          verification_status: 'PENDING',
        },
        { onConflict: 'driver_id,doc_type' }
      );
      if (dbErr) throw dbErr;

      setUploadedDocs((prev) => ({ ...prev, [docType]: path }));
      setSuccessMsg(`${docType.replace(/_/g, ' ')} cargado correctamente.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error subiendo documento ANT.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveStep1 = async () => {
    setErrorMsg(null);
    if (!fullName.trim()) {
      setErrorMsg('Ingresa tus nombres y apellidos completos.');
      return;
    }
    if (!validateEcuadorCedula(cedula)) {
      setErrorMsg('La cédula ecuatoriana ingresada no es válida (Módulo 10).');
      return;
    }
    if (!phone.trim() || phone.trim().length < 9) {
      setErrorMsg('Ingresa un número celular válido.');
      return;
    }
    if (!avatarUrl) {
      setErrorMsg('Captura o sube tu selfie de identidad para continuar.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.from('driver_profiles').upsert(
        {
          user_id: userId,
          full_name: fullName.trim(),
          cedula: cedula.trim(),
          phone: phone.trim(),
          avatar_url: avatarUrl,
          last_selfie_verified_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (error) throw error;
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando datos personales.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveStep2 = () => {
    setErrorMsg(null);
    if (!uploadedDocs.LICENCIA_ANT || !licenseExpiry) {
      setErrorMsg('Sube tu Licencia Profesional ANT y su fecha de caducidad.');
      return;
    }
    if (!uploadedDocs.ANTECEDENTES_PENALES || !criminalRecordExpiry) {
      setErrorMsg('Sube tu Certificado de Antecedentes Penales y su fecha de vigencia.');
      return;
    }
    setStep(3);
  };

  const handleSubmitOnboarding = async () => {
    setErrorMsg(null);
    const cleanPlate = vehiclePlate.trim().toUpperCase();
    if (!vehicleBrand.trim() || !vehicleModel.trim() || !vehicleColor.trim()) {
      setErrorMsg('Completa marca, modelo y color del vehículo.');
      return;
    }
    if (!/^[A-Z]{2,3}-\d{3,4}$/.test(cleanPlate)) {
      setErrorMsg('Ingresa una placa ecuatoriana válida (ejemplo: LBA-4821).');
      return;
    }
    if (!uploadedDocs.MATRICULA_VEHICULAR || !uploadedDocs.RTV_VIGENTE) {
      setErrorMsg('Debes subir la Matrícula Vehicular y el certificado RTV vigente.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase
        .from('driver_profiles')
        .update({
          vehicle_brand: vehicleBrand.trim(),
          vehicle_model: vehicleModel.trim(),
          vehicle_year: Number(vehicleYear),
          vehicle_color: vehicleColor.trim(),
          vehicle_plate: cleanPlate,
          service_tiers: serviceTiers,
          onboarding_status: 'IN_REVIEW',
          rejection_reason: null,
        })
        .eq('user_id', userId);
      if (error) throw error;

      setOnboardingStatus('IN_REVIEW');
      onStatusUpdated?.('IN_REVIEW');
      setStep(4);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error enviando solicitud a revisión.');
    } finally {
      setLoading(false);
    }
  };

  const toggleTier = (tier: DriverServiceTier) => {
    setServiceTiers((prev) => {
      if (prev.includes(tier)) {
        return prev.length > 1 ? prev.filter((t) => t !== tier) : prev;
      }
      return [...prev, tier];
    });
  };

  return (
    <section
      aria-label="Onboarding ANT GoBee Conductores"
      className="w-full max-w-2xl mx-auto rounded-3xl bg-[#0F172A] border border-[#F59E0B]/40 text-white p-5 sm:p-6 shadow-2xl space-y-5"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <span className="text-xs font-black uppercase tracking-widest text-[#FDBE3B]">
            Paso {step} de 4 · Registro ANT Ecuador
          </span>
          <h2 className="text-xl font-black text-white mt-0.5">
            {step === 1 && 'Datos Personales y Selfie'}
            {step === 2 && 'Documentación Legal ANT'}
            {step === 3 && 'Vehículo y Fotos de Inspección'}
            {step === 4 && 'Estado de Verificación Grupo Sara'}
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          {[1, 2, 3, 4].map((s) => (
            <span
              key={s}
              className={`h-2.5 w-7 rounded-full transition-colors ${
                s <= step ? 'bg-[#F59E0B]' : 'bg-slate-800'
              }`}
            />
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-red-950/80 border border-red-500/50 p-3.5 text-sm font-semibold text-red-200 flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-2xl bg-emerald-950/70 border border-emerald-500/40 p-3 text-sm font-semibold text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* PASO 1 */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-4 bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
            <div className="w-24 h-24 rounded-2xl bg-slate-800 border-2 border-[#F59E0B] overflow-hidden flex items-center justify-center shrink-0">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Selfie conductor" className="w-full h-full object-cover" />
              ) : (
                <UserCheck className="w-9 h-9 text-[#FDBE3B]" />
              )}
            </div>
            <div className="flex-1 space-y-2 text-center sm:text-left">
              <p className="text-base font-bold text-white">Selfie de Identidad en Vivo</p>
              <p className="text-sm text-slate-300">
                Usamos tu foto verificada para proteger a tus pasajeros.
              </p>
              <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                <button
                  type="button"
                  onClick={cameraActive ? captureSelfie : startSelfieCamera}
                  className="min-h-[52px] px-4 rounded-2xl bg-[#F59E0B] hover:bg-[#FDBE3B] text-[#0F172A] font-black text-sm inline-flex items-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  <span>{cameraActive ? 'Capturar Foto' : 'Abrir Cámara'}</span>
                </button>
              </div>
            </div>
          </div>

          {cameraActive && (
            <div className="rounded-2xl overflow-hidden border-2 border-[#F59E0B] bg-black">
              <video ref={videoRef} playsInline muted className="w-full max-h-64 object-cover" />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold text-slate-200 mb-1">
                Nombres Completos
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. David Sarango Malacatus"
                className="w-full min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white focus:border-[#F59E0B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-200 mb-1">
                Cédula Ecuatoriana (10 dígitos)
              </label>
              <input
                type="text"
                maxLength={10}
                value={cedula}
                onChange={(e) => setCedula(e.target.value.replace(/\D/g, ''))}
                placeholder="1104567890"
                className="w-full min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base font-mono text-white focus:border-[#F59E0B] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-bold text-slate-200 mb-1">
                Teléfono Celular
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0991234567"
                className="w-full min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base font-mono text-white focus:border-[#F59E0B] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleSaveStep1}
            className="w-full min-h-[56px] rounded-2xl bg-[#F59E0B] hover:bg-[#FDBE3B] disabled:opacity-60 text-[#0F172A] font-black text-base flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
            <span>Continuar a Documentos ANT</span>
          </button>
        </div>
      )}

      {/* PASO 2 */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold text-slate-200 mb-1">
                Categoría Licencia Profesional
              </label>
              <select
                value={licenseCategory}
                onChange={(e) => setLicenseCategory(e.target.value as LicenseCategory)}
                className="w-full min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white"
              >
                {(['C', 'C1', 'D', 'D1', 'E', 'E1', 'G'] as LicenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    Tipo {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-200 mb-1">
                Caducidad Licencia
              </label>
              <input
                type="date"
                value={licenseExpiry}
                onChange={(e) => setLicenseExpiry(e.target.value)}
                className="w-full min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white"
              />
            </div>
          </div>

          <label className="min-h-[56px] rounded-2xl border-2 border-dashed border-[#F59E0B]/60 bg-slate-900/70 px-4 py-3 flex items-center justify-between cursor-pointer">
            <span className="text-sm font-bold flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[#FDBE3B]" />
              {uploadedDocs.LICENCIA_ANT
                ? 'Licencia ANT cargada ✓'
                : 'Subir foto Licencia Profesional ANT'}
            </span>
            <Upload className="w-5 h-5 text-[#FDBE3B]" />
            <input
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadPrivateDoc('LICENCIA_ANT', file, licenseExpiry);
              }}
            />
          </label>

          <div>
            <label className="block text-sm font-bold text-slate-200 mb-1">
              Vigencia Antecedentes Penales
            </label>
            <input
              type="date"
              value={criminalRecordExpiry}
              onChange={(e) => setCriminalRecordExpiry(e.target.value)}
              className="w-full min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white"
            />
          </div>

          <label className="min-h-[56px] rounded-2xl border-2 border-dashed border-slate-600 bg-slate-900/70 px-4 py-3 flex items-center justify-between cursor-pointer">
            <span className="text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              {uploadedDocs.ANTECEDENTES_PENALES
                ? 'Antecedentes Penales cargados ✓'
                : 'Subir Certificado Antecedentes Penales'}
            </span>
            <Upload className="w-5 h-5 text-slate-300" />
            <input
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadPrivateDoc('ANTECEDENTES_PENALES', file, criminalRecordExpiry);
              }}
            />
          </label>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[52px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-base"
            >
              Atrás
            </button>
            <button
              type="button"
              onClick={handleSaveStep2}
              className="min-h-[52px] rounded-2xl bg-[#F59E0B] hover:bg-[#FDBE3B] text-[#0F172A] font-black text-base"
            >
              Continuar a Vehículo
            </button>
          </div>
        </div>
      )}

      {/* PASO 3 */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={vehicleBrand}
              onChange={(e) => setVehicleBrand(e.target.value)}
              placeholder="Marca (Ej. Toyota)"
              className="min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white"
            />
            <input
              type="text"
              value={vehicleModel}
              onChange={(e) => setVehicleModel(e.target.value)}
              placeholder="Modelo (Ej. Hilux)"
              className="min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white"
            />
            <input
              type="number"
              value={vehicleYear}
              onChange={(e) => setVehicleYear(Number(e.target.value))}
              placeholder="Año"
              className="min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white"
            />
            <input
              type="text"
              value={vehicleColor}
              onChange={(e) => setVehicleColor(e.target.value)}
              placeholder="Color (Ej. Blanco)"
              className="min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base text-white"
            />
            <input
              type="text"
              value={vehiclePlate}
              onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
              placeholder="Placa (Ej. LBA-4821)"
              className="col-span-2 min-h-[52px] rounded-2xl bg-slate-950 border border-slate-700 px-4 text-base font-mono uppercase text-white"
            />
          </div>

          <div className="space-y-2">
            <p className="text-sm font-bold text-slate-200">Modalidades Habilitadas</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['GO', 'XL', 'EXPRESS', 'CARGO'] as DriverServiceTier[]).map((t) => {
                const active = serviceTiers.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleTier(t)}
                    className={`min-h-[52px] rounded-2xl font-black text-sm border transition-all ${
                      active
                        ? 'bg-[#F59E0B] text-[#0F172A] border-[#FDBE3B]'
                        : 'bg-slate-900 text-slate-300 border-slate-700'
                    }`}
                  >
                    GoBee {t}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Caducidad Matrícula
              </label>
              <input
                type="date"
                value={matriculaExpiry}
                onChange={(e) => setMatriculaExpiry(e.target.value)}
                className="w-full min-h-[48px] rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Caducidad RTV
              </label>
              <input
                type="date"
                value={rtvExpiry}
                onChange={(e) => setRtvExpiry(e.target.value)}
                className="w-full min-h-[48px] rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                ['MATRICULA_VEHICULAR', 'Matrícula Vehicular', matriculaExpiry],
                ['RTV_VIGENTE', 'Certificado RTV Vigente', rtvExpiry],
                ['FOTO_VEHICULO_EXTERIOR', 'Foto Exterior Vehículo', undefined],
                ['FOTO_VEHICULO_INTERIOR', 'Foto Interior Vehículo', undefined],
              ] as const
            ).map(([docType, label, exp]) => (
              <label
                key={docType}
                className="min-h-[52px] rounded-2xl border border-slate-700 bg-slate-900 px-3.5 py-2 flex items-center justify-between cursor-pointer"
              >
                <span className="text-xs font-bold truncate">
                  {uploadedDocs[docType] ? `${label} ✓` : label}
                </span>
                <Car className="w-4 h-4 text-[#FDBE3B] shrink-0" />
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadPrivateDoc(docType, file, exp);
                  }}
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[52px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-base"
            >
              Atrás
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleSubmitOnboarding}
              className="min-h-[52px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-[#0F172A] font-black text-base flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
              <span>Enviar a Revisión ANT</span>
            </button>
          </div>
        </div>
      )}

      {/* PASO 4 */}
      {step === 4 && (
        <div className="rounded-2xl bg-slate-900/90 border border-slate-700 p-5 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-[#F59E0B]/20 text-[#FDBE3B]">
            {onboardingStatus === 'APPROVED' ? (
              <CheckCircle2 className="w-9 h-9 text-emerald-400" />
            ) : onboardingStatus === 'REJECTED' ? (
              <AlertCircle className="w-9 h-9 text-red-400" />
            ) : (
              <Clock className="w-9 h-9 text-[#FDBE3B]" />
            )}
          </div>

          <h3 className="text-xl font-black text-white">
            {onboardingStatus === 'APPROVED' && '¡Perfil Aprobado!'}
            {onboardingStatus === 'IN_REVIEW' && 'En revisión por Grupo Sara'}
            {onboardingStatus === 'REJECTED' && 'Requiere corrección'}
            {onboardingStatus === 'PENDING_DOCS' && 'Documentación pendiente'}
            {onboardingStatus === 'SUSPENDED' && 'Cuenta suspendida'}
          </h3>

          <p className="text-base text-slate-300">
            {onboardingStatus === 'APPROVED'
              ? 'Tus documentos ANT y vehículo están verificados. Ya puedes conectarte al radar.'
              : onboardingStatus === 'REJECTED'
                ? rejectionReason || 'Verifica la legibilidad o vigencia de tus documentos y vuelve a enviar.'
                : 'Nuestro equipo de cumplimiento ANT está validando tu licencia, matrícula y antecedentes.'}
          </p>

          {onboardingStatus === 'REJECTED' && (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[52px] px-6 rounded-2xl bg-[#F59E0B] text-[#0F172A] font-black text-base"
            >
              Corregir Documentación
            </button>
          )}
        </div>
      )}
    </section>
  );
}
