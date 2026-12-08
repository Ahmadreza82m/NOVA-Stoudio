import type { NovaProject } from "@nova/project-core";

const DB_NAME = "nova-studio";
const STORE = "projects";
const DB_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("This browser does not support local project storage."));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open project storage."));
  });
}
async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Project storage operation failed."));
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
export const projectRepository = {
  list: () => withStore<NovaProject[]>("readonly", store => store.getAll()).then(items => items.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))),
  save: (project: NovaProject) => withStore<IDBValidKey>("readwrite", store => store.put(project)).then(() => project),
  remove: (id: string) => withStore<undefined>("readwrite", store => store.delete(id))
};
