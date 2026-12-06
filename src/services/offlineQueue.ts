import type {
  CreateFamilyLinkCaseInput,
  CreateRescueRequestInput,
  FamilyLinkCase,
  NetworkHealthMode,
  RescueRequest,
} from '../types/suraksha';
import { createRescueRequest, submitSafeCheckIn } from './surakshaApi';

const DB_NAME = 'suraksha_offline_db';
const RESCUE_STORE = 'queued_rescue_requests';
const SAFE_STORE = 'queued_safe_checkins';
const DB_VERSION = 2;

export interface QueuedOfflineRescueItem {
  clientTempId: string;
  payload: CreateRescueRequestInput;
  savedAt: string;
  syncState: 'waiting_for_internet' | 'syncing' | 'synced' | 'error';
  syncedReferenceCode?: string;
  syncedClaimCode?: string;
  errorMessage?: string;
}

export interface QueuedOfflineSafeCheckInItem {
  clientTempId: string;
  payload: CreateFamilyLinkCaseInput;
  savedAt: string;
  syncState: 'waiting_for_internet' | 'syncing' | 'synced' | 'error';
  syncedTrackingCode?: string;
  syncedClaimCode?: string;
  errorMessage?: string;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RESCUE_STORE)) {
        db.createObjectStore(RESCUE_STORE, { keyPath: 'clientTempId' });
      }
      if (!db.objectStoreNames.contains(SAFE_STORE)) {
        db.createObjectStore(SAFE_STORE, { keyPath: 'clientTempId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function detectNetworkHealth(pendingCount: number, recentlySyncedCount = 0): NetworkHealthMode {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Offline';
  }
  if (pendingCount > 0) {
    return 'Sync Pending';
  }
  const conn = (navigator as Navigator & { connection?: { effectiveType?: string; rtt?: number } }).connection;
  if (conn && (conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g' || (conn.rtt ?? 0) > 650)) {
    return 'Weak Connection';
  }
  if (recentlySyncedCount > 0) {
    return 'Synced';
  }
  return 'Online';
}

export async function enqueueOfflineRescueRequest(payload: CreateRescueRequestInput): Promise<QueuedOfflineRescueItem> {
  const createdAtClient = payload.createdAtClient || new Date().toISOString();
  const clientTempId =
    payload.clientTempId || `OFF-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const item: QueuedOfflineRescueItem = {
    clientTempId,
    payload: { ...payload, clientTempId, createdAtClient },
    savedAt: createdAtClient,
    syncState: 'waiting_for_internet',
  };
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RESCUE_STORE, 'readwrite');
    tx.objectStore(RESCUE_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  window.dispatchEvent(new CustomEvent('suraksha-offline-queue-changed'));
  return item;
}

export async function enqueueOfflineSafeCheckIn(
  payload: CreateFamilyLinkCaseInput
): Promise<QueuedOfflineSafeCheckInItem> {
  const createdAtClient = payload.createdAtClient || new Date().toISOString();
  const clientTempId =
    payload.clientTempId || `SAFE-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const item: QueuedOfflineSafeCheckInItem = {
    clientTempId,
    payload: { ...payload, caseType: 'i_am_safe', clientTempId, createdAtClient },
    savedAt: createdAtClient,
    syncState: 'waiting_for_internet',
  };
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SAFE_STORE, 'readwrite');
    tx.objectStore(SAFE_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  window.dispatchEvent(new CustomEvent('suraksha-offline-queue-changed'));
  return item;
}

export async function listQueuedOfflineRequests(): Promise<QueuedOfflineRescueItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RESCUE_STORE, 'readonly');
    const req = tx.objectStore(RESCUE_STORE).getAll();
    req.onsuccess = () => {
      const all = (req.result as QueuedOfflineRescueItem[]) || [];
      resolve(all.sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function listQueuedSafeCheckIns(): Promise<QueuedOfflineSafeCheckInItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SAFE_STORE, 'readonly');
    const req = tx.objectStore(SAFE_STORE).getAll();
    req.onsuccess = () => {
      const all = (req.result as QueuedOfflineSafeCheckInItem[]) || [];
      resolve(all.sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removeQueuedOfflineRequest(clientTempId: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RESCUE_STORE, 'readwrite');
    tx.objectStore(RESCUE_STORE).delete(clientTempId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  window.dispatchEvent(new CustomEvent('suraksha-offline-queue-changed'));
}

export async function removeQueuedSafeCheckIn(clientTempId: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SAFE_STORE, 'readwrite');
    tx.objectStore(SAFE_STORE).delete(clientTempId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  window.dispatchEvent(new CustomEvent('suraksha-offline-queue-changed'));
}

export async function syncPendingOfflineRequests(): Promise<
  Array<{ kind: 'rescue' | 'safe_checkin'; clientTempId: string; code: string; claimCode: string; request?: RescueRequest; familyCase?: FamilyLinkCase }>
> {
  if (!navigator.onLine) return [];
  const pendingRescue = (await listQueuedOfflineRequests()).filter((i) => i.syncState !== 'synced');
  const pendingSafe = (await listQueuedSafeCheckIns()).filter((i) => i.syncState !== 'synced');
  const syncedResults: Array<{
    kind: 'rescue' | 'safe_checkin';
    clientTempId: string;
    code: string;
    claimCode: string;
    request?: RescueRequest;
    familyCase?: FamilyLinkCase;
  }> = [];

  for (const item of pendingRescue) {
    try {
      const db = await openOfflineDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(RESCUE_STORE, 'readwrite');
        tx.objectStore(RESCUE_STORE).put({ ...item, syncState: 'syncing' });
        tx.oncomplete = () => resolve();
      });

      const res = await createRescueRequest({
        ...item.payload,
        clientTempId: item.clientTempId,
        createdAtClient: item.payload.createdAtClient || item.savedAt,
      });

      const db2 = await openOfflineDb();
      await new Promise<void>((resolve) => {
        const tx = db2.transaction(RESCUE_STORE, 'readwrite');
        tx.objectStore(RESCUE_STORE).put({
          ...item,
          syncState: 'synced',
          syncedReferenceCode: res.request.referenceCode,
          syncedClaimCode: res.claimCode,
        });
        tx.oncomplete = () => resolve();
      });
      syncedResults.push({
        kind: 'rescue',
        clientTempId: item.clientTempId,
        code: res.request.referenceCode,
        claimCode: res.claimCode,
        request: res.request,
      });
    } catch (err) {
      const dbErr = await openOfflineDb();
      await new Promise<void>((resolve) => {
        const tx = dbErr.transaction(RESCUE_STORE, 'readwrite');
        tx.objectStore(RESCUE_STORE).put({
          ...item,
          syncState: 'waiting_for_internet',
          errorMessage: err instanceof Error ? err.message : 'Sync deferred',
        });
        tx.oncomplete = () => resolve();
      });
    }
  }

  for (const item of pendingSafe) {
    try {
      const db = await openOfflineDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(SAFE_STORE, 'readwrite');
        tx.objectStore(SAFE_STORE).put({ ...item, syncState: 'syncing' });
        tx.oncomplete = () => resolve();
      });

      const res = await submitSafeCheckIn({
        ...item.payload,
        caseType: 'i_am_safe',
        clientTempId: item.clientTempId,
        createdAtClient: item.payload.createdAtClient || item.savedAt,
      });

      const db2 = await openOfflineDb();
      await new Promise<void>((resolve) => {
        const tx = db2.transaction(SAFE_STORE, 'readwrite');
        tx.objectStore(SAFE_STORE).put({
          ...item,
          syncState: 'synced',
          syncedTrackingCode: res.familyCase.trackingCode,
          syncedClaimCode: res.claimCode,
        });
        tx.oncomplete = () => resolve();
      });
      syncedResults.push({
        kind: 'safe_checkin',
        clientTempId: item.clientTempId,
        code: res.familyCase.trackingCode,
        claimCode: res.claimCode,
        familyCase: res.familyCase,
      });
    } catch (err) {
      const dbErr = await openOfflineDb();
      await new Promise<void>((resolve) => {
        const tx = dbErr.transaction(SAFE_STORE, 'readwrite');
        tx.objectStore(SAFE_STORE).put({
          ...item,
          syncState: 'waiting_for_internet',
          errorMessage: err instanceof Error ? err.message : 'Sync deferred',
        });
        tx.oncomplete = () => resolve();
      });
    }
  }

  window.dispatchEvent(new CustomEvent('suraksha-offline-queue-changed'));
  return syncedResults;
}
