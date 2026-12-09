// Persistencia local: todo el estado en una sola clave de IndexedDB.
// 5.000 movimientos ocupan ~2 MB; leer y escribir el bloque entero es rápido y simple.

import type { FinanceState } from '../lib/types';

const DB = 'finanzas-personales';
const STORE = 'kv';
const KEY = 'state-v1';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    t.onerror = () => reject(t.error);
  });
}

export const loadState = () => tx<FinanceState | undefined>('readonly', (s) => s.get(KEY));
export const saveState = (state: FinanceState) => tx('readwrite', (s) => s.put(state, KEY));
export const clearState = () => tx('readwrite', (s) => s.delete(KEY));
