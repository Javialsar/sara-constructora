'use client';

import { useEffect, useRef } from 'react';
import { speakGobeeText } from '@/components/gobee/WelcomeVoiceGreeting';

export interface ApproachVoiceAlertParams {
  rideStatus: string;
  driverName?: string;
  vehicleLabel?: string;
  vehicleColor?: string;
  plate?: string;
  remainingDistanceM: number | null;
  remainingDurationS: number | null;
  isMuted: boolean;
}

type MilestoneKey = 'ACCEPTED' | 'NEAR_400M' | 'ARRIVED_40M';

function formatDistanceLabel(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return 'pocos minutos';
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} kilómetros`;
  return `${Math.max(50, Math.round(meters))} metros`;
}

export function useApproachVoiceAlerts({
  rideStatus,
  driverName,
  vehicleLabel,
  vehicleColor,
  plate,
  remainingDistanceM,
  remainingDurationS,
  isMuted,
}: ApproachVoiceAlertParams) {
  const announcedMilestonesRef = useRef<Set<MilestoneKey>>(new Set());

  useEffect(() => {
    if (rideStatus === 'SEARCHING' || rideStatus === 'CANCELLED' || rideStatus === 'COMPLETED') {
      announcedMilestonesRef.current.clear();
      return;
    }

    const name = driverName || 'Tu conductor';

    // Hito 1: Al aceptar el viaje
    if (
      rideStatus === 'ACCEPTED' &&
      !announcedMilestonesRef.current.has('ACCEPTED') &&
      driverName
    ) {
      announcedMilestonesRef.current.add('ACCEPTED');
      const mins = remainingDurationS ? Math.max(1, Math.round(remainingDurationS / 60)) : 3;
      const distText = formatDistanceLabel(remainingDistanceM);
      const vehicleDesc = [vehicleLabel || 'vehículo verificado', vehicleColor]
        .filter(Boolean)
        .join(' ');
      const plateText = plate ? `, placa ${plate}` : '';
      speakGobeeText(
        `¡Listo! ${name} aceptó tu viaje en un ${vehicleDesc}${plateText}. Está a ${distText} y llegará en aproximadamente ${mins} minutos.`,
        isMuted
      );
    }

    // Hito 2: Aproximación cercana (<= 400 m o <= 60 s)
    if (
      rideStatus === 'ACCEPTED' &&
      !announcedMilestonesRef.current.has('NEAR_400M') &&
      ((remainingDistanceM !== null && remainingDistanceM <= 400) ||
        (remainingDurationS !== null && remainingDurationS <= 60))
    ) {
      announcedMilestonesRef.current.add('NEAR_400M');
      speakGobeeText(
        '¡Atención! Tu conductor GoBee está muy cerca, llegará en menos de un minuto.',
        isMuted
      );
    }

    // Hito 3: Llegada al punto (<= 40 m o estado ARRIVED)
    if (
      (rideStatus === 'ARRIVED' ||
        (rideStatus === 'ACCEPTED' &&
          remainingDistanceM !== null &&
          remainingDistanceM <= 40)) &&
      !announcedMilestonesRef.current.has('ARRIVED_40M')
    ) {
      announcedMilestonesRef.current.add('ARRIVED_40M');
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([200, 100, 200]);
        } catch {
          // Ignorar si vibración no está soportada
        }
      }
      speakGobeeText(
        `Tu conductor ${name} ha llegado al punto de encuentro. Verifica la placa y comparte tu PIN de seguridad.`,
        isMuted
      );
    }
  }, [
    rideStatus,
    driverName,
    vehicleLabel,
    vehicleColor,
    plate,
    remainingDistanceM,
    remainingDurationS,
    isMuted,
  ]);
}
