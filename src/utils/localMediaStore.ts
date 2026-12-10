import type { MediaType } from '../types/vault';

export const IDB_MEDIA_PREFIX = 'idb://';
const DB_NAME = 'mysaves_media_blobs_v1';
const STORE_NAME = 'blobs';

const objectUrlCache = new Map<string, string>();
const memoryBlobCache = new Map<string, Blob>();
const remoteAliasUrlCache = new Map<string, string>();

export function isLocalBlobUrl(url: string): boolean {
  return url.startsWith(IDB_MEDIA_PREFIX);
}

export function extractLocalBlobKey(url: string): string | null {
  if (!isLocalBlobUrl(url)) return null;
  const key = url.slice(IDB_MEDIA_PREFIX.length).trim();
  return key || null;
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
    req.onerror = () => reject(req.error ?? new Error('Failed to open media DB'));
  });
}

export function fileToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode media file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read media file.'));
    reader.readAsDataURL(blob);
  });
}

async function persistBlobToIndexedDb(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
  } catch {
    // Keep memory cache active even if IndexedDB is restricted in private mode
  }
}

export function saveLocalMediaBlobFast(file: File): {
  filename: string;
  url: string;
  mimeType: string;
  size: number;
  originalName: string;
  mediaType: MediaType;
} {
  const mimeType = file.type || 'image/png';
  const ext = mimeType.includes('/')
    ? mimeType.split('/')[1].split('+')[0].replace(/[^a-z0-9]/gi, '') || 'png'
    : 'png';
  const rand = Math.random().toString(36).slice(2, 10);
  const key = `${Date.now()}-${rand}.${ext}`;
  const mediaType: MediaType = mimeType.startsWith('video/') ? 'video' : 'photo';

  memoryBlobCache.set(key, file);
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    objectUrlCache.set(key, URL.createObjectURL(file));
  }

  // Persist to IndexedDB asynchronously without blocking UI updates
  void persistBlobToIndexedDb(key, file);

  return {
    filename: key,
    url: `${IDB_MEDIA_PREFIX}${key}`,
    mimeType,
    size: file.size,
    originalName: file.name || `pasted.${ext}`,
    mediaType,
  };
}

export async function saveLocalMediaBlob(file: File): Promise<{
  filename: string;
  url: string;
  mimeType: string;
  size: number;
  originalName: string;
  mediaType: MediaType;
}> {
  return saveLocalMediaBlobFast(file);
}

export function aliasRemoteMediaUrl(remoteUrl: string, localUrl: string): void {
  const key = extractLocalBlobKey(localUrl);
  if (!key) return;
  const cached = objectUrlCache.get(key);
  if (cached) {
    remoteAliasUrlCache.set(remoteUrl, cached);
  }
}

export function getCachedMediaUrl(mediaUrl: string): string {
  const aliased = remoteAliasUrlCache.get(mediaUrl);
  if (aliased) return aliased;

  const key = extractLocalBlobKey(mediaUrl);
  if (!key) return mediaUrl;
  return objectUrlCache.get(key) ?? '';
}

export async function resolveMediaUrlAsync(mediaUrl: string): Promise<string> {
  const aliased = remoteAliasUrlCache.get(mediaUrl);
  if (aliased) return aliased;

  const key = extractLocalBlobKey(mediaUrl);
  if (!key) return mediaUrl;

  const existing = objectUrlCache.get(key);
  if (existing) return existing;

  const memBlob = memoryBlobCache.get(key);
  if (memBlob) {
    const url = URL.createObjectURL(memBlob);
    objectUrlCache.set(key, url);
    return url;
  }

  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (blob) {
      memoryBlobCache.set(key, blob);
      const url = URL.createObjectURL(blob);
      objectUrlCache.set(key, url);
      return url;
    }
  } catch {
    // Ignore storage read failure
  }
  return '';
}

export async function deleteLocalMediaBlobStorageOnly(
  mediaUrl: string
): Promise<void> {
  const key = extractLocalBlobKey(mediaUrl);
  if (!key) return;

  memoryBlobCache.delete(key);
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function deleteLocalMediaBlob(mediaUrl: string): Promise<void> {
  const aliasedUrl = remoteAliasUrlCache.get(mediaUrl);
  if (aliasedUrl) {
    remoteAliasUrlCache.delete(mediaUrl);
    if (aliasedUrl.startsWith('blob:')) {
      URL.revokeObjectURL(aliasedUrl);
    }
  }

  const key = extractLocalBlobKey(mediaUrl);
  if (!key) return;

  const existingUrl = objectUrlCache.get(key);
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl);
    objectUrlCache.delete(key);
  }
  await deleteLocalMediaBlobStorageOnly(mediaUrl);
}

