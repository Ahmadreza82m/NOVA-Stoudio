import type { NovaProject } from "@nova/project-core";

const DB_NAME = "nova-studio";
const STORE = "projects";
const DB_VERSION = 2;
const ASSET_STORE = "assets";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("This browser does not support local project storage."));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(ASSET_STORE)) db.createObjectStore(ASSET_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => {
      const db = request.result;
      if (settled) { db.close(); return; }
      db.onversionchange = () => db.close();
      settled = true;
      resolve(db);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Could not open project storage."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("Project storage is busy in another tab. Close other NOVA Studio tabs and try again."));
    };
  });
}
async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      db.close();
      reject(error);
    };
    try {
      tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      let result: T | undefined;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => {
        fail(request.error ?? new Error("Project storage operation failed."));
      };
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        db.close();
        resolve(result as T);
      };
      tx.onerror = () => fail(tx.error ?? new Error("Project storage transaction failed."));
      tx.onabort = () => fail(tx.error ?? new Error("Project storage transaction was aborted."));
    } catch (error) {
      fail(error instanceof Error ? error : new Error("Could not start project storage operation."));
    }
  });
}
export const projectRepository = {
  get: (id: string) => withStore<NovaProject | undefined>("readonly", store => store.get(id)),
  list: () => withStore<NovaProject[]>("readonly", store => store.getAll()).then(items => items.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))),
  save: (project: NovaProject) => withStore<IDBValidKey>("readwrite", store => store.put(project)).then(() => project),
  remove: (id: string) => withStore<undefined>("readwrite", store => store.delete(id))
};

async function withAssetStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      db.close();
      reject(error);
    };
    try {
      tx = db.transaction(ASSET_STORE, mode);
      const request = action(tx.objectStore(ASSET_STORE));
      let result: T | undefined;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => {
        fail(request.error ?? new Error("Asset storage operation failed."));
      };
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        db.close();
        resolve(result as T);
      };
      tx.onerror = () => fail(tx.error ?? new Error("Asset storage transaction failed."));
      tx.onabort = () => fail(tx.error ?? new Error("Asset storage transaction was aborted."));
    } catch (error) {
      fail(error instanceof Error ? error : new Error("Could not start asset storage operation."));
    }
  });
}
export const assetRepository = {
  save: (id: string, blob: Blob) => withAssetStore<IDBValidKey>("readwrite", store => store.put({ id, blob, updatedAt: new Date().toISOString() })),
  get: async (id: string): Promise<Blob | null> => {
    const record = await withAssetStore<{ id: string; blob: Blob } | undefined>("readonly", store => store.get(id));
    return record?.blob ?? null;
  },
  list: () => withAssetStore<Array<{ id: string; blob: Blob; updatedAt: string }>>("readonly", store => store.getAll()),
  remove: (id: string) => withAssetStore<undefined>("readwrite", store => store.delete(id))
};
