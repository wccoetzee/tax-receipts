// Tiny IndexedDB helper. Keeps an unsaved receipt (photos + answers) safe if the
// app has to leave the page to renew your Google sign-in, or the app is closed.

const DB = "tax-receipts", STORE = "drafts";

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}

export const saveDraft = (draft) => tx("readwrite", (s) => s.put(draft, "current")).catch(() => {});
export const loadDraft = () => tx("readonly", (s) => s.get("current")).catch(() => null);
export const clearDraft = () => tx("readwrite", (s) => s.delete("current")).catch(() => {});
