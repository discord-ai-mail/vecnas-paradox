/**
 * Lightweight IndexedDB persistence for a locally uploaded calm MP4 / MP3 event soundtrack.
 * Keeps large media blobs out of localStorage so the app stays fast and quota-safe.
 */
const DB_NAME = 'vecnas_paradox_media_v1';
const STORE_NAME = 'tracks';
const TRACK_KEY = 'custom_soundtrack';

export interface StoredLocalTrack {
  name: string;
  mimeType: string;
  blob: Blob;
  updatedAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open media DB'));
  });
}

export async function saveLocalAudioTrack(file: File): Promise<StoredLocalTrack> {
  const db = await openMediaDb();
  const record: StoredLocalTrack = {
    name: file.name,
    mimeType: file.type || 'audio/mp4',
    blob: file,
    updatedAt: Date.now(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record, TRACK_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save track'));
    };
  });
}

export async function loadLocalAudioTrack(): Promise<StoredLocalTrack | null> {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(TRACK_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredLocalTrack | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to read track'));
      };
    });
  } catch {
    return null;
  }
}

export async function clearLocalAudioTrack(): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(TRACK_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to clear track'));
      };
    });
  } catch {
    // Ignore cleanup errors
  }
}
