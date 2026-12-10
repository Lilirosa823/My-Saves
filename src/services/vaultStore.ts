import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { FolderColor, FolderItem, MediaEntry, MediaType } from '../types/vault';
import {
  deleteLocalMediaBlob,
  fileToDataUrl,
  isLocalBlobUrl,
  saveLocalMediaBlob,
} from '../utils/localMediaStore';
import {
  optimizeImageFileForUpload,
  parseServerUploadResponse,
  resolveMediaFileMimeAsync,
} from '../utils/upload';
import { getDefaultSeedData, getTodayIsoDate } from '../utils/vault';

const LOCAL_FOLDERS_KEY = 'mysaves_folders_v1';
const LOCAL_ENTRIES_KEY = 'mysaves_entries_v1';
const UPLOAD_TIMEOUT_MS = 12000;

export interface UploadedMediaResult {
  filename: string;
  url: string;
  mimeType: string;
  size: number;
  originalName: string;
  mediaType: MediaType;
}

function makeRetryableError(message: string, retryable: boolean): Error {
  const err = new Error(message) as Error & { retryable?: boolean };
  err.retryable = retryable;
  return err;
}

function uploadViaRawStreamXhr(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload-raw');
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader(
      'X-File-Name',
      encodeURIComponent(file.name || 'media.png')
    );

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      const outcome = parseServerUploadResponse(xhr.status, xhr.responseText);
      if (outcome.ok) {
        resolve(outcome.data);
      } else {
        reject(
          makeRetryableError(
            outcome.message,
            outcome.kind === 'retryable-server-error'
          )
        );
      }
    };

    xhr.onerror = () =>
      reject(makeRetryableError('Network error while uploading file.', true));
    xhr.ontimeout = () =>
      reject(makeRetryableError('Upload timed out.', true));

    xhr.send(file);
  });
}

function uploadViaMultipartXhr(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.timeout = UPLOAD_TIMEOUT_MS;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      const outcome = parseServerUploadResponse(xhr.status, xhr.responseText);
      if (outcome.ok) {
        resolve(outcome.data);
      } else {
        reject(
          makeRetryableError(
            outcome.message,
            outcome.kind === 'retryable-server-error'
          )
        );
      }
    };

    xhr.onerror = () =>
      reject(makeRetryableError('Network error while uploading file.', true));
    xhr.ontimeout = () =>
      reject(makeRetryableError('Upload timed out.', true));

    const formData = new FormData();
    formData.append('file', file, file.name || 'media.png');
    xhr.send(formData);
  });
}

async function uploadViaBase64Json(file: File): Promise<UploadedMediaResult> {
  const dataUrl = await fileToDataUrl(file);
  const response = await fetch('/api/upload-base64', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    body: JSON.stringify({
      dataUrl,
      filename: file.name || 'pasted.png',
      mimeType: file.type || 'image/png',
    }),
  });
  const bodyText = await response.text();
  const outcome = parseServerUploadResponse(response.status, bodyText);
  if (outcome.ok) {
    return outcome.data;
  }
  throw makeRetryableError(
    outcome.message,
    outcome.kind === 'retryable-server-error'
  );
}

export async function uploadPreparedMediaFileToServer(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult | null> {
  try {
    return await uploadViaRawStreamXhr(file, onProgress);
  } catch (err) {
    if (!(err as { retryable?: boolean })?.retryable) {
      throw err;
    }
  }

  try {
    return await uploadViaMultipartXhr(file, onProgress);
  } catch (err) {
    if (!(err as { retryable?: boolean })?.retryable) {
      throw err;
    }
  }

  if (file.size <= 25 * 1024 * 1024) {
    try {
      const jsonResult = await uploadViaBase64Json(file);
      onProgress?.(100);
      return jsonResult;
    } catch (err) {
      if (!(err as { retryable?: boolean })?.retryable) {
        throw err;
      }
    }
  }

  return null;
}

export async function uploadMediaFile(
  rawFile: File,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult> {
  const resolved = await resolveMediaFileMimeAsync(rawFile);
  const file = await optimizeImageFileForUpload(resolved);

  const remoteResult = await uploadPreparedMediaFileToServer(file, onProgress);
  if (remoteResult) {
    return remoteResult;
  }

  // Fallback: Browser-local IndexedDB persistence (works even in static/offline previews)
  const localResult = await saveLocalMediaBlob(file);
  onProgress?.(100);
  return localResult;
}

export async function uploadMediaFromUrl(url: string): Promise<UploadedMediaResult> {
  try {
    const response = await fetch('/api/fetch-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const bodyText = await response.text();
    const outcome = parseServerUploadResponse(response.status, bodyText);
    if (outcome.ok) {
      return outcome.data;
    }
    if (outcome.kind === 'client-validation') {
      throw new Error(outcome.message);
    }
  } catch (err) {
    if (
      err instanceof Error &&
      err.message !== 'Unexpected response from upload server.' &&
      !err.message.toLowerCase().includes('failed to fetch')
    ) {
      throw err;
    }
  }

  // Fallback when /api/fetch-url is unavailable: fetch directly if CORS permits
  const direct = await fetch(url);
  if (!direct.ok) {
    throw new Error('Could not import media from that link.');
  }
  const blob = await direct.blob();
  const mime = (blob.type || 'image/jpeg').split(';')[0].trim().toLowerCase();
  if (!mime.startsWith('image/') && !mime.startsWith('video/')) {
    throw new Error('That link does not point directly to a photo or video.');
  }
  const file = new File([blob], 'pasted-link.jpg', { type: mime });
  return saveLocalMediaBlob(file);
}

export async function deleteUploadedFile(mediaUrl: string): Promise<void> {
  if (isLocalBlobUrl(mediaUrl)) {
    await deleteLocalMediaBlob(mediaUrl);
    return;
  }
  if (!mediaUrl.startsWith('/api/files/')) return;
  const filename = decodeURIComponent(mediaUrl.replace('/api/files/', ''));
  try {
    await fetch(`/api/files/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
    });
  } catch (err) {
    console.warn('Could not delete remote media file:', err);
  }
}

export function loadLocalVault(): {
  folders: FolderItem[];
  entries: MediaEntry[];
} {
  try {
    const rawFolders = localStorage.getItem(LOCAL_FOLDERS_KEY);
    const rawEntries = localStorage.getItem(LOCAL_ENTRIES_KEY);
    if (rawFolders && rawEntries) {
      return {
        folders: JSON.parse(rawFolders) as FolderItem[],
        entries: JSON.parse(rawEntries) as MediaEntry[],
      };
    }
  } catch (err) {
    console.warn('Failed to parse local vault storage:', err);
  }

  const seed = getDefaultSeedData(getTodayIsoDate());
  saveLocalVault(seed.folders, seed.entries);
  return seed;
}

export function saveLocalVault(folders: FolderItem[], entries: MediaEntry[]): void {
  try {
    localStorage.setItem(LOCAL_FOLDERS_KEY, JSON.stringify(folders));
    localStorage.setItem(LOCAL_ENTRIES_KEY, JSON.stringify(entries));
  } catch (err) {
    console.warn('Failed to write local vault storage:', err);
  }
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

export async function fetchCloudVault(uid: string): Promise<{
  folders: FolderItem[];
  entries: MediaEntry[];
}> {
  const foldersPath = 'folders';
  const entriesPath = 'entries';

  let folders: FolderItem[] = [];
  let entries: MediaEntry[] = [];

  try {
    const fq = query(
      collection(db, foldersPath),
      where('ownerId', '==', uid),
      limit(100)
    );
    const fSnap = await getDocs(fq);
    folders = fSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        color: (data.color as FolderColor) || 'violet',
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, foldersPath);
  }

  try {
    const eq = query(
      collection(db, entriesPath),
      where('ownerId', '==', uid),
      limit(200)
    );
    const eSnap = await getDocs(eq);
    entries = eSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        note: String(data.note ?? ''),
        mediaType: data.mediaType === 'video' ? 'video' : 'photo',
        mediaUrl: String(data.mediaUrl ?? ''),
        mimeType: String(data.mimeType ?? 'image/jpeg'),
        fileSize: Number(data.fileSize ?? 0),
        folderId: String(data.folderId ?? ''),
        isFavorite: Boolean(data.isFavorite),
        isTrashed: Boolean(data.isTrashed),
        capturedDate: String(data.capturedDate ?? getTodayIsoDate()),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, entriesPath);
  }

  return { folders, entries };
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export async function createCloudFolder(
  uid: string,
  folderId: string,
  name: string,
  color: FolderColor
): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    await setDoc(doc(db, 'folders', folderId), {
      ownerId: uid,
      name: name.trim().slice(0, 60),
      color,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudFolder(
  folderId: string,
  name: string,
  color: FolderColor
): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    await updateDoc(doc(db, 'folders', folderId), {
      name: name.trim().slice(0, 60),
      color,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudFolder(
  folderId: string,
  entriesInFolder: MediaEntry[]
): Promise<void> {
  const path = `folders/${folderId}`;
  try {
    const batch = writeBatch(db);
    for (const entry of entriesInFolder) {
      batch.update(doc(db, 'entries', entry.id), {
        folderId: '',
        updatedAt: serverTimestamp(),
      });
    }
    batch.delete(doc(db, 'folders', folderId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCloudEntry(
  uid: string,
  entry: MediaEntry
): Promise<void> {
  const path = `entries/${entry.id}`;
  try {
    await setDoc(doc(db, 'entries', entry.id), {
      ownerId: uid,
      title: entry.title.trim().slice(0, 120),
      note: entry.note.trim().slice(0, 600),
      mediaType: entry.mediaType,
      mediaUrl: entry.mediaUrl.slice(0, 500),
      mimeType: entry.mimeType.slice(0, 80),
      fileSize: Math.max(0, Math.round(entry.fileSize)),
      folderId: entry.folderId,
      isFavorite: entry.isFavorite,
      isTrashed: entry.isTrashed,
      capturedDate: entry.capturedDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudEntryFavorite(
  entryId: string,
  isFavorite: boolean
): Promise<void> {
  const path = `entries/${entryId}`;
  try {
    await updateDoc(doc(db, 'entries', entryId), {
      isFavorite,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudEntryTrashed(
  entryId: string,
  isTrashed: boolean
): Promise<void> {
  const path = `entries/${entryId}`;
  try {
    await updateDoc(doc(db, 'entries', entryId), {
      isTrashed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudEntryDetails(
  entryId: string,
  updates: {
    title: string;
    note: string;
    capturedDate: string;
    folderId: string;
  }
): Promise<void> {
  const path = `entries/${entryId}`;
  try {
    await updateDoc(doc(db, 'entries', entryId), {
      title: updates.title.trim().slice(0, 120),
      note: updates.note.trim().slice(0, 600),
      capturedDate: updates.capturedDate,
      folderId: updates.folderId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudEntryMedia(
  entryId: string,
  updates: {
    mediaUrl: string;
    mimeType: string;
    fileSize: number;
  }
): Promise<void> {
  const path = `entries/${entryId}`;
  try {
    await updateDoc(doc(db, 'entries', entryId), {
      mediaUrl: updates.mediaUrl.slice(0, 500),
      mimeType: updates.mimeType.slice(0, 80),
      fileSize: Math.max(0, Math.round(updates.fileSize)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudEntry(entryId: string): Promise<void> {
  const path = `entries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'entries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VIDEO_EDITS_KEY = 'mysaves_video_edits_v1';

export function loadVideoEdits(): Record<string, import('../utils/editor').MediaEditState> {
  try {
    const raw = localStorage.getItem(VIDEO_EDITS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveVideoEdit(
  entryId: string,
  state: import('../utils/editor').MediaEditState
): void {
  try {
    const all = loadVideoEdits();
    all[entryId] = state;
    localStorage.setItem(VIDEO_EDITS_KEY, JSON.stringify(all));
  } catch (err) {
    console.warn('Could not save video edit state:', err);
  }
}

const ENTRY_TAGS_KEY = 'mysaves_entry_tags_v1';

export function loadEntryTags(): Record<string, string> {
  try {
    const raw = localStorage.getItem(ENTRY_TAGS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveEntryTag(entryId: string, tag: string): Record<string, string> {
  const all = loadEntryTags();
  const trimmed = tag.trim().slice(0, 60);
  if (trimmed) {
    all[entryId] = trimmed;
  } else {
    delete all[entryId];
  }
  try {
    localStorage.setItem(ENTRY_TAGS_KEY, JSON.stringify(all));
  } catch (err) {
    console.warn('Could not save entry tag:', err);
  }
  return all;
}

