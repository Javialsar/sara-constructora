'use client';

/**
 * Almacenamiento Offline-First en IndexedDB + Screen Wake Lock API — GoBee Ecuador
 * Permite operar sin señal celular en carreteras de Loja y sincronizar automáticamente al recuperar internet.
 */

export interface OfflineActiveTrip {
  trip_id: string;
  pin_code: string;
  driver_plate: string;
  driver_name: string;
  agreed_fare: number;
  status: 'SEARCHING' | 'ACCEPTED' | 'ARRIVED' | 'IN_PROGRESS' | 'COMPLETED' | 'ALERT_ACTIVE';
  origin_address?: string;
  dest_address?: string;
  updated_at: string;
}

export interface OfflineSyncAction {
  idempotency_key: string;
  trip_id: string;
  action: 'ARRIVED' | 'COMPLETE' | 'SETTLE';
  payload: Record<string, unknown>;
  created_at: string;
  synced: boolean;
}

const DB_NAME = 'gobee_offline_v1';
const DB_VERSION = 1;
const STORE_ACTIVE_TRIP = 'active_trip';
const STORE_SYNC_QUEUE = 'sync_queue';

function openGobeeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB no disponible en este entorno.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ACTIVE_TRIP)) {
        db.createObjectStore(STORE_ACTIVE_TRIP, { keyPath: 'trip_id' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'idempotency_key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB GoBee.'));
  });
}

export async function saveActiveTripOffline(trip: OfflineActiveTrip): Promise<void> {
  const db = await openGobeeDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ACTIVE_TRIP, 'readwrite');
    tx.objectStore(STORE_ACTIVE_TRIP).put({
      ...trip,
      updated_at: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getActiveTripOffline(): Promise<OfflineActiveTrip | null> {
  try {
    const db = await openGobeeDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ACTIVE_TRIP, 'readonly');
      const req = tx.objectStore(STORE_ACTIVE_TRIP).getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as OfflineActiveTrip[];
        if (items.length === 0) return resolve(null);
        items.sort((a, b) => (b.updated_at > a.updated_at ? 1 : -1));
        resolve(items[0]);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearActiveTripOffline(tripId: string): Promise<void> {
  const db = await openGobeeDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ACTIVE_TRIP, 'readwrite');
    tx.objectStore(STORE_ACTIVE_TRIP).delete(tripId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueOfflineTripAction(
  tripId: string,
  action: 'ARRIVED' | 'COMPLETE' | 'SETTLE',
  payload: Record<string, unknown> = {}
): Promise<OfflineSyncAction> {
  const record: OfflineSyncAction = {
    idempotency_key: `offline:${action.toLowerCase()}:${tripId}:${Date.now()}`,
    trip_id: tripId,
    action,
    payload,
    created_at: new Date().toISOString(),
    synced: false,
  };

  const db = await openGobeeDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    tx.objectStore(STORE_SYNC_QUEUE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void flushOfflineTripQueue();
  }

  return record;
}

export async function flushOfflineTripQueue(): Promise<{ syncedCount: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { syncedCount: 0 };
  }

  let syncedCount = 0;
  try {
    const db = await openGobeeDb();
    const pending = await new Promise<OfflineSyncAction[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_SYNC_QUEUE).getAll();
      req.onsuccess = () =>
        resolve(((req.result || []) as OfflineSyncAction[]).filter((item) => !item.synced));
      req.onerror = () => reject(req.error);
    });

    for (const item of pending) {
      try {
        const res = await fetch('/api/gobee/trips', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: item.action === 'SETTLE' || item.action === 'COMPLETE' ? 'settle' : item.action,
            trip_id: item.trip_id,
            idempotency_key: item.idempotency_key,
            ...item.payload,
          }),
        });

        if (res.ok) {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
            tx.objectStore(STORE_SYNC_QUEUE).put({ ...item, synced: true });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          syncedCount += 1;
        }
      } catch {
        // Mantener en cola para el próximo reconectado
      }
    }
  } catch {
    return { syncedCount };
  }

  return { syncedCount };
}

export function registerOfflineTripSyncListener(): () => void {
  if (typeof window === 'undefined') return () => {};
  const onOnline = () => {
    void flushOfflineTripQueue();
  };
  window.addEventListener('online', onOnline);
  return () => window.removeEventListener('online', onOnline);
}

// ============================================================================
// SCREEN WAKE LOCK API (Mantiene la pantalla activa en /gobee/conductor)
// ============================================================================

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

let activeWakeLock: WakeLockSentinelLike | null = null;
let wakeLockShouldStayActive = false;

export async function acquireDriverWakeLock(): Promise<boolean> {
  wakeLockShouldStayActive = true;
  if (typeof navigator === 'undefined') return false;

  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
  };

  if (!nav.wakeLock?.request) return false;

  try {
    if (activeWakeLock && !activeWakeLock.released) {
      return true;
    }
    activeWakeLock = await nav.wakeLock.request('screen');
    return true;
  } catch {
    return false;
  }
}

export async function releaseDriverWakeLock(): Promise<void> {
  wakeLockShouldStayActive = false;
  try {
    if (activeWakeLock && !activeWakeLock.released) {
      await activeWakeLock.release();
    }
  } finally {
    activeWakeLock = null;
  }
}

export function attachDriverWakeLockVisibilityGuard(): () => void {
  if (typeof document === 'undefined') return () => {};
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && wakeLockShouldStayActive) {
      void acquireDriverWakeLock();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => document.removeEventListener('visibilitychange', onVisibilityChange);
}
