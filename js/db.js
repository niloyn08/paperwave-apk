const stores = ['documents', 'settings', 'notes', 'chunks', 'exports', 'positions'];
let dbPromise;
function openDb() {
  return (dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('paperwave', 1);
    req.onupgradeneeded = () => stores.forEach((s) => req.result.createObjectStore(s));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

async function run(store, method, ...args) {
  const tx = (await openDb()).transaction(store, method.startsWith('get') ? 'readonly' : 'readwrite');
  const req = tx.objectStore(store)[method](...args);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error || req.error);
  });
}
export const get = (store, k) => run(store, 'get', k);
export const all = (store) => run(store, 'getAll');
export const put = (store, k, value) => run(store, 'put', value, k);
export const remove = (store, k) => run(store, 'delete', k);
export const clear = (store) => run(store, 'clear');

export async function eraseDocument(id) {
  const tx = (await openDb()).transaction(['documents', 'positions', 'notes', 'chunks', 'exports'], 'readwrite');
  for (const s of ['documents', 'positions']) tx.objectStore(s).delete(id);
  for (const s of ['notes', 'chunks', 'exports'])
    tx.objectStore(s).delete(IDBKeyRange.bound(id + '|', id + '|\uffff'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}
