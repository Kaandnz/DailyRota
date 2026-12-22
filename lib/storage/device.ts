import type { State } from '../core/types';
import { validateStoredState } from '../core/validation';

export interface DeviceUser {
  id: string;
  name: string;
  email: string;
  anonymous: boolean;
}
/** Cihazdaki kopya: ekranda görünen durum + sunucudan son görülen durum. */
export interface DeviceRecord {
  user: DeviceUser;
  state: State;
  base: State | null;
  dirty: boolean;
  savedAt: string;
}
/** Bulut hesabı henüz açılmamış cihazın kayıt anahtarı. */
export const DEVICE_ID = 'cihaz';
const DB = 'rota';
const STORE = 'alanlar';
const LAST = 'son-alan';

const memory = new Map<string, unknown>();
let opening: Promise<IDBDatabase | null> | undefined;
function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
      // Gizli pencere veya dolu disk: oturum boyunca bellekte devam et.
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}
async function access<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(STORE, mode);
      const pending = request(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(pending.result);
      transaction.onerror = () => resolve(undefined);
      transaction.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}
async function get(key: string): Promise<unknown> {
  return (await access('readonly', (s) => s.get(key))) ?? memory.get(key);
}
async function put(key: string, value: unknown) {
  memory.set(key, value);
  await access('readwrite', (s) => s.put(value, key));
}

export async function readDevice(id: string): Promise<DeviceRecord | null> {
  const value = (await get(id)) as DeviceRecord | undefined;
  if (!value?.user || !value.state) return null;
  try {
    validateStoredState(value.state);
    if (value.base) validateStoredState(value.base);
    return value;
  } catch {
    return null;
  }
}
export async function writeDevice(record: DeviceRecord) {
  await put(record.user.id, record);
  await put(LAST, record.user.id);
}
export async function removeDevice(id: string) {
  memory.delete(id);
  await access('readwrite', (s) => s.delete(id));
}
export async function lastDeviceId(): Promise<string | null> {
  const id = await get(LAST);
  return typeof id === 'string' ? id : null;
}
