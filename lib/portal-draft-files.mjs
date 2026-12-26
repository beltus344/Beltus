// Pending directory photos and salary attachments can exceed sessionStorage's limit.
// IndexedDB receives ciphertext only. The key lives in the open form and travels
// with that tab's reload snapshot, never with the encrypted bytes.
let database;
function openStore() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('beltus-pending-attachments', 1);
      request.onupgradeneeded = () => {
        const files = request.result.createObjectStore('files');
        files.createIndex('created', 'created');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return database;
}

async function access(mode, operation) {
  const db = await openStore();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('files', mode);
    const request = operation(transaction.objectStore('files'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function keepAttachment(file) {
  const id = crypto.randomUUID();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await file.arrayBuffer());
  const raw = await crypto.subtle.exportKey('raw', key);
  await access('readwrite', (store) => store.put({ bytes, iv, created: Date.now() }, id));
  return { id, key: Array.from(new Uint8Array(raw)), name: file.name, type: file.type, lastModified: file.lastModified };
}

export async function readAttachment({ id, key, name, type, lastModified }) {
  const { bytes, iv } = await access('readonly', (store) => store.get(id));
  const secret = await crypto.subtle.importKey('raw', new Uint8Array(key), 'AES-GCM', false, ['decrypt']);
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, secret, bytes);
  return new File([data], name, { type, lastModified });
}

export function forgetAttachment(id) {
  if (id) void access('readwrite', (store) => store.delete(id)).catch(() => {});
}

// A closed tab can disappear without running React cleanup.
export function purgeOldAttachments() {
  void access('readwrite', (store) => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const request = store.index('created').openCursor(IDBKeyRange.upperBound(cutoff));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) { cursor.delete(); cursor.continue(); }
    };
    return request;
  }).catch(() => {});
}
