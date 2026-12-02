// Tiny IndexedDB helper. Everything here stays on this device until it reaches Google.
// - "drafts": the receipt you are working on, kept safe if the app has to leave the page
//   to renew your Google sign-in, or the app is closed.
// - "outbox": receipts saved while offline (or "Save for later"). They upload by themselves
//   when the device is back online and signed in.

const DB = "tax-receipts", DRAFTS = "drafts", OUTBOX = "outbox";

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(DRAFTS)) db.createObjectStore(DRAFTS);
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error("Could not save on this device"));
  });
}

export const saveDraft = (draft) => tx(DRAFTS, "readwrite", (s) => s.put(draft, "current")).catch(() => {});
export const loadDraft = () => tx(DRAFTS, "readonly", (s) => s.get("current")).catch(() => null);
export const clearDraft = () => tx(DRAFTS, "readwrite", (s) => s.delete("current")).catch(() => {});

// Outbox. queuePut is allowed to fail loudly: the caller must know if a receipt was NOT kept.
export const queuePut = (entry) => tx(OUTBOX, "readwrite", (s) => s.put(entry, entry.id));
export const queueAll = () => tx(OUTBOX, "readonly", (s) => s.getAll()).then((r) => (r || []).sort((a, b) => a.created - b.created)).catch(() => []);
export const queueDelete = (id) => tx(OUTBOX, "readwrite", (s) => s.delete(id));

// Ask the browser not to clear this app's storage when the device is low on space.
export const keepStorage = () => navigator.storage?.persist?.().catch(() => false);
