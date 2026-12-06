'use client';

import React from 'react';
import { BidirectionalSosSystem } from '@/components/gobee/BidirectionalSosSystem';

export interface DriverBidirectionalSosProps {
  rideId?: string | null;
  rideStatus?: string;
  trackingToken?: string;
  speedKmh?: number;
  currentLocation?: { lat: number; lng: number } | null;
}

export function DriverBidirectionalSos({
  rideId,
  rideStatus = 'IN_PROGRESS',
  trackingToken,
  speedKmh = 0,
  currentLocation = null,
}: DriverBidirectionalSosProps) {
  if (!rideId) return null;

  return (
    <div className="w-full rounded-2xl bg-[#0F172A]/95 border border-slate-800 px-3 py-2 shadow-xl flex items-center justify-between gap-2">
      <div className="text-xs text-slate-300 leading-tight hidden sm:block">
        <span className="font-bold text-white block">Respaldo GoBee 24/7</span>
        <span>Mantén 2.5s o toca 3x velocidad (silencioso)</span>
      </div>
      <BidirectionalSosSystem
        role="DRIVER"
        rideId={rideId}
        rideStatus={rideStatus}
        trackingToken={trackingToken}
        speedKmh={speedKmh}
        currentLocation={currentLocation}
      />
    </div>
  );
}
