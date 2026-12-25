/* Uploaded files (customer proofs). Kept in the browser's IndexedDB – localStorage is far too
   small for images. When the backend arrives these four functions become upload / download /
   delete calls to the file API; the stored `fileId` stays the same. */

const DB_NAME = "emi-files";
const STORE = "files";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export const newFileId = () => "F-" + (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));
export const putFile = (id: string, blob: Blob) => run("readwrite", (s) => s.put(blob, id)).then(() => id);
export const getFile = (id: string) => run<Blob | undefined>("readonly", (s) => s.get(id));
export const deleteFiles = (ids: string[]) => Promise.all(ids.map((id) => run("readwrite", (s) => s.delete(id)))).then(() => undefined);
export const clearFiles = () => run("readwrite", (s) => s.clear()).then(() => undefined);
