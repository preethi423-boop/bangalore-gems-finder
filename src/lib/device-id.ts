// Persistent device identity utility for single-device payment binding.
// Combines a persisted random device token (stored in localStorage + IndexedDB)
// with stable browser/device signals so credentials shared on another device
// produce a distinct deviceId.

const STORAGE_KEY = 'namma_spot_device_id_v1';
const IDB_NAME = 'namma_spot_device_store';
const IDB_STORE = 'meta';
const IDB_KEY = 'device_id';

export const DEVICE_ID_HEADER = 'x-namma-device-id';

export interface DeviceInfo {
  deviceId: string;
  deviceLabel: string;
}

function readFromIndexedDB(): Promise<string | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, 'readonly');
        const getReq = tx.objectStore(IDB_STORE).get(IDB_KEY);
        getReq.onsuccess = () => resolve(typeof getReq.result === 'string' ? getReq.result : null);
        getReq.onerror = () => resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeToIndexedDB(value: string): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function sha256Short(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  }
  // Fallback deterministic hash if SubtleCrypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function getHardwareSignals(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'ssr';
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const parts = [
    navigator.platform || '',
    navigator.language || '',
    String(navigator.hardwareConcurrency || ''),
    String(window.screen?.width || ''),
    String(window.screen?.height || ''),
    String(window.screen?.colorDepth || ''),
    tz,
  ];
  return parts.join('|');
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown device';
  const ua = navigator.userAgent || '';

  let os = 'Desktop';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${browser} on ${os}`;
}

export async function getOrCreateDeviceId(): Promise<string> {
  if (typeof window === 'undefined') {
    return '';
  }

  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    stored = null;
  }

  if (!stored) {
    stored = await readFromIndexedDB();
  }

  if (!stored) {
    const token =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    const hwHash = await sha256Short(getHardwareSignals());
    stored = `dev_${hwHash}_${token}`;
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, stored);
  } catch {
    // Ignore storage quota errors in restricted modes
  }
  await writeToIndexedDB(stored);

  return stored;
}

export async function getDeviceInfo(): Promise<DeviceInfo> {
  const deviceId = await getOrCreateDeviceId();
  return {
    deviceId,
    deviceLabel: getDeviceLabel(),
  };
}
