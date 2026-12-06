'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { GpsKalmanFilter } from '@/lib/telemetry/kalmanFilter';

export interface ForensicTelemetryPacket {
  id?: number;
  sosAlertId: string;
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  batteryLevel: number | null;
  recordedAt: string;
}

const DB_NAME = 'gobee_sos_forensic_v1';
const DB_VERSION = 1;
const STORE_NAME = 'sos_packets';
const TELEMETRY_INTERVAL_MS = 3000;
const AUDIO_CHUNK_MS = 15000;

function openForensicDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error IndexedDB'));
  });
}

async function enqueueForensicPacket(
  packet: Omit<ForensicTelemetryPacket, 'id'>
): Promise<void> {
  const db = await openForensicDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).add(packet);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Error encolando paquete forense'));
    };
  });
}

async function readPendingForensicPackets(
  limit = 50
): Promise<ForensicTelemetryPacket[]> {
  const db = await openForensicDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const items: ForensicTelemetryPacket[] = [];
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor && items.length < limit) {
        items.push(cursor.value as ForensicTelemetryPacket);
        cursor.continue();
      } else {
        db.close();
        resolve(items);
      }
    };
    cursorReq.onerror = () => {
      db.close();
      reject(cursorReq.error ?? new Error('Error leyendo cola forense'));
    };
  });
}

async function deleteForensicPackets(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openForensicDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Error limpiando cola forense'));
    };
  });
}

async function readBatteryLevel(): Promise<number | null> {
  try {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number }>;
    };
    if (!nav.getBattery) return null;
    const battery = await nav.getBattery();
    return Math.round(battery.level * 100);
  } catch {
    return null;
  }
}

export interface UseForensicTelemetryOptions {
  sosAlertId: string | null;
  isActive: boolean;
  recordAudio?: boolean;
  fallbackLocation?: { lat: number; lng: number } | null;
}

export function useForensicTelemetry({
  sosAlertId,
  isActive,
  recordAudio = true,
  fallbackLocation = null,
}: UseForensicTelemetryOptions) {
  const [queuedCount, setQueuedCount] = useState(0);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [audioChunksUploaded, setAudioChunksUploaded] = useState(0);

  const kalmanRef = useRef<GpsKalmanFilter | null>(null);
  if (!kalmanRef.current) {
    kalmanRef.current = new GpsKalmanFilter(3.0);
  }
  const latestFixRef = useRef<{
    lat: number;
    lng: number;
    speedKmh: number;
    heading: number;
  } | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const flushOfflineQueue = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      const pending = await readPendingForensicPackets(50);
      setQueuedCount(pending.length);
      if (pending.length === 0) return;

      const res = await fetch('/api/fletes/sos/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packets: pending }),
      });
      if (res.ok) {
        const ids = pending
          .map((p) => p.id)
          .filter((id): id is number => typeof id === 'number');
        await deleteForensicPackets(ids);
        setQueuedCount((prev) => Math.max(0, prev - ids.length));
        setLastSentAt(new Date().toISOString());
      }
    } catch {
      // Mantiene paquetes en IndexedDB hasta que vuelva la red
    }
  }, []);

  useEffect(() => {
    if (!isActive || !sosAlertId || typeof window === 'undefined') {
      return;
    }

    let cancelled = false;

    // 1. Screen Wake Lock API
    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (navWithWakeLock.wakeLock) {
      navWithWakeLock.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (!cancelled) {
            wakeLockRef.current = sentinel;
          } else {
            void sentinel.release();
          }
        })
        .catch(() => {});
    }

    // 2. Geolocation Watch + Filtro Kalman
    let watchId: number | null = null;
    if ('geolocation' in navigator) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const filtered = kalmanRef.current?.process({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? 15,
            speedMps: pos.coords.speed,
            heading: pos.coords.heading,
            timestamp: pos.timestamp || Date.now(),
          });
          if (filtered && filtered.accepted) {
            latestFixRef.current = {
              lat: filtered.lat,
              lng: filtered.lng,
              speedKmh: filtered.speedKmh,
              heading: filtered.heading,
            };
          } else {
            latestFixRef.current = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              speedKmh: pos.coords.speed ? Number((pos.coords.speed * 3.6).toFixed(1)) : 0,
              heading: pos.coords.heading ?? 0,
            };
          }
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 1500, timeout: 5000 }
      );
    }

    // 3. Envío forense cada 3.000 ms con cola offline IndexedDB
    const sendTick = async () => {
      const fix =
        latestFixRef.current ||
        (fallbackLocation
          ? { lat: fallbackLocation.lat, lng: fallbackLocation.lng, speedKmh: 0, heading: 0 }
          : null);
      if (!fix) return;

      const batteryLevel = await readBatteryLevel();
      const packet: Omit<ForensicTelemetryPacket, 'id'> = {
        sosAlertId,
        lat: fix.lat,
        lng: fix.lng,
        speedKmh: fix.speedKmh,
        heading: fix.heading,
        batteryLevel,
        recordedAt: new Date().toISOString(),
      };

      if (!navigator.onLine) {
        await enqueueForensicPacket(packet).catch(() => {});
        setQueuedCount((c) => c + 1);
        return;
      }

      try {
        const res = await fetch('/api/fletes/sos/telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ packets: [packet] }),
        });
        if (!res.ok) {
          await enqueueForensicPacket(packet).catch(() => {});
          setQueuedCount((c) => c + 1);
        } else {
          setLastSentAt(packet.recordedAt);
          void flushOfflineQueue();
        }
      } catch {
        await enqueueForensicPacket(packet).catch(() => {});
        setQueuedCount((c) => c + 1);
      }
    };

    void sendTick();
    const intervalId = setInterval(() => {
      void sendTick();
    }, TELEMETRY_INTERVAL_MS);

    const onOnline = () => {
      void flushOfflineQueue();
    };
    window.addEventListener('online', onOnline);

    // 4. Grabación de audio ambiental en fragmentos de 15 s -> bucket privado sos-evidence
    if (recordAudio && 'mediaDevices' in navigator && typeof MediaRecorder !== 'undefined') {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          mediaStreamRef.current = stream;
          const recorder = new MediaRecorder(stream);
          mediaRecorderRef.current = recorder;
          const supabase = createClient();

          recorder.ondataavailable = async (evt) => {
            if (!evt.data || evt.data.size === 0 || cancelled) return;
            const path = `${sosAlertId}/${Date.now()}.webm`;
            try {
              const { error } = await supabase.storage
                .from('sos-evidence')
                .upload(path, evt.data, { contentType: 'audio/webm', upsert: false });
              if (!error) {
                setAudioChunksUploaded((n) => n + 1);
                await fetch('/api/fletes/sos/telemetry', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ sosAlertId, audioChunkPath: path }),
                }).catch(() => {});
              }
            } catch {
              // Silencioso en caso de falla de red
            }
          };

          recorder.start(AUDIO_CHUNK_MS);
        })
        .catch(() => {
          // Permiso de micrófono denegado o no disponible
        });
    }

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
      if (watchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
    };
  }, [isActive, sosAlertId, recordAudio, fallbackLocation, flushOfflineQueue]);

  return {
    queuedCount,
    lastSentAt,
    audioChunksUploaded,
    flushOfflineQueue,
  };
}
