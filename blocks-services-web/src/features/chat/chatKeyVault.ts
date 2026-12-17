// Durable storage for the chat keyring's CryptoKey — ported from the
// SecureVault reference (src/lib/keyVault.js).
//
// WHY INDEXEDDB: the keyring key is generated non-extractable — the raw key
// bytes can never leave the key object — AND non-extractable CryptoKey
// objects survive structured clone, so IndexedDB can hold a USABLE key
// without ever holding the key MATERIAL. On disk there is nothing readable:
// no raw bytes, nothing to export. This is what keeps the chat API key
// decryptable across page refreshes in the SAME browser (and undecryptable
// everywhere else — the trade-off that replaces the second password).

const DB_NAME = "blocks-web-chatkey";
const STORE = "keys";

type KeyRecord = { key: CryptoKey; savedAt: number };

export function createKeyVault({ dbName = DB_NAME }: { dbName?: string } = {}) {
  function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    });
  }

  async function withStore<T>(
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T> | undefined,
  ): Promise<T | undefined> {
    const db = await openDb();
    try {
      return await new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
      });
    } finally {
      db.close();
    }
  }

  return {
    // CryptoKey objects are structured-cloneable, so they can be stored and
    // retrieved whole — never serialized to bytes.
    async put(id: string, cryptoKey: CryptoKey): Promise<void> {
      await withStore("readwrite", (store) => store.put({ key: cryptoKey, savedAt: Date.now() }, id));
    },

    async get(id: string): Promise<CryptoKey | null> {
      const record = (await withStore<KeyRecord>("readonly", (store) => store.get(id))) ?? undefined;
      return record?.key ?? null;
    },

    async remove(id: string): Promise<void> {
      await withStore("readwrite", (store) => store.delete(id));
    },
  };
}

// App singleton.
export const chatKeyVault = createKeyVault();
