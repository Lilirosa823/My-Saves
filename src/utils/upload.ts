import type { MediaType } from '../types/vault';

export interface ParsedUploadResult {
  filename: string;
  url: string;
  mimeType: string;
  size: number;
  originalName: string;
  mediaType: MediaType;
}

export type ParseUploadOutcome =
  | { ok: true; data: ParsedUploadResult }
  | {
      ok: false;
      kind: 'client-validation' | 'retryable-server-error';
      message: string;
    };

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.ogv': 'video/ogg',
  '.3gp': 'video/3gpp',
};

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

export function inferMediaMimeFromFilename(filename: string): string | null {
  const lower = filename.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx < 0) return null;
  const ext = lower.slice(dotIdx);
  return MIME_BY_EXT[ext] ?? null;
}

export function detectMediaMimeFromHeader(bytes: Uint8Array): string | null {
  if (bytes.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: GIF8
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return 'image/gif';
  }
  // BMP: BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  // MP4 / MOV: ....ftyp
  if (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return 'video/mp4';
  }
  // WebM / MKV: 1A 45 DF A3
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return 'video/webm';
  }
  return null;
}

export function normalizeMediaFile(file: File, fallbackMime?: string): File {
  const rawMime = (file.type || '').toLowerCase().split(';')[0].trim();
  const normalizedMime = rawMime === 'image/x-png' ? 'image/png' : rawMime;
  if (normalizedMime.startsWith('image/') || normalizedMime.startsWith('video/')) {
    if (normalizedMime === file.type) return file;
    return new File([file], file.name, {
      type: normalizedMime,
      lastModified: file.lastModified,
    });
  }

  const fb = (fallbackMime || '').toLowerCase().split(';')[0].trim();
  const inferred =
    (fb.startsWith('image/') || fb.startsWith('video/') ? fb : null) ||
    inferMediaMimeFromFilename(file.name);
  if (!inferred) {
    return file;
  }
  const hasExt = /\.[a-z0-9]{1,8}$/i.test(file.name || '');
  const nextName = hasExt
    ? file.name
    : `${file.name || 'pasted-media'}.${EXT_BY_MIME[inferred] || 'png'}`;
  return new File([file], nextName, {
    type: inferred,
    lastModified: file.lastModified,
  });
}

export async function resolveMediaFileMimeAsync(file: File): Promise<File> {
  const normalized = normalizeMediaFile(file);
  if (
    normalized.type.startsWith('image/') ||
    normalized.type.startsWith('video/')
  ) {
    return normalized;
  }
  try {
    const slice = await file.slice(0, 16).arrayBuffer();
    const detected = detectMediaMimeFromHeader(new Uint8Array(slice));
    if (detected) {
      return normalizeMediaFile(file, detected);
    }
  } catch {
    // Ignore read error and return original
  }
  return normalized;
}

export function parseServerUploadResponse(
  status: number,
  bodyText: string
): ParseUploadOutcome {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return {
      ok: false,
      kind: 'retryable-server-error',
      message: 'Unexpected response from upload server.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      kind: 'retryable-server-error',
      message: 'Unexpected response from upload server.',
    };
  }

  const record = parsed as Record<string, unknown>;

  if (status >= 200 && status < 300 && typeof record.url === 'string') {
    return {
      ok: true,
      data: {
        filename: String(record.filename || 'media'),
        url: record.url,
        mimeType: String(record.mimeType || 'image/png'),
        size: Number(record.size || 0),
        originalName: String(record.originalName || record.filename || 'media'),
        mediaType: record.mediaType === 'video' ? 'video' : 'photo',
      },
    };
  }

  const errorMessage =
    typeof record.error === 'string' && record.error.trim()
      ? record.error.trim()
      : 'Upload failed.';

  // 404/405/5xx indicate routing/proxy/server availability issues that can fallback
  if (status === 404 || status === 405 || status >= 500 || status === 0) {
    return {
      ok: false,
      kind: 'retryable-server-error',
      message: errorMessage,
    };
  }

  return {
    ok: false,
    kind: 'client-validation',
    message: errorMessage,
  };
}

const NON_OPTIMIZABLE_IMAGE_MIMES = new Set(['image/gif', 'image/svg+xml']);
const OPTIMIZE_SIZE_THRESHOLD_BYTES = 400 * 1024;
const MAX_UPLOAD_IMAGE_DIMENSION = 2048;

export function computeTargetUploadDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_UPLOAD_IMAGE_DIMENSION
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const ratio = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export function shouldOptimizeImageFile(file: Pick<File, 'type' | 'size'>): boolean {
  const mime = (file.type || '').toLowerCase().split(';')[0].trim();
  if (!mime.startsWith('image/')) return false;
  if (NON_OPTIMIZABLE_IMAGE_MIMES.has(mime)) return false;
  return file.size > OPTIMIZE_SIZE_THRESHOLD_BYTES;
}

function replaceFileExtension(filename: string, nextExt: string): string {
  const trimmed = (filename || 'image').trim();
  const withoutExt = trimmed.replace(/\.[a-z0-9]{1,8}$/i, '');
  return `${withoutExt || 'image'}.${nextExt}`;
}

async function decodeImageBitmapOrElement(
  file: File
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close?.(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

const optimizedFilesCache = new WeakSet<File>();

export async function optimizeImageFileForUpload(file: File): Promise<File> {
  if (
    optimizedFilesCache.has(file) ||
    !shouldOptimizeImageFile(file) ||
    typeof document === 'undefined'
  ) {
    optimizedFilesCache.add(file);
    return file;
  }

  let decoded: Awaited<ReturnType<typeof decodeImageBitmapOrElement>> | null = null;
  try {
    decoded = await decodeImageBitmapOrElement(file);
    const target = computeTargetUploadDimensions(decoded.width, decoded.height);

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    decoded.draw(ctx, target.width, target.height);

    const tryEncode = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((blob) => resolve(blob), mime, quality);
      });

    let encoded = await tryEncode('image/webp', 0.88);
    if (!encoded || encoded.type !== 'image/webp') {
      encoded = await tryEncode('image/jpeg', 0.88);
    }

    if (!encoded || encoded.size === 0 || encoded.size >= file.size * 0.9) {
      optimizedFilesCache.add(file);
      return file;
    }

    const outMime = encoded.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const outExt = outMime === 'image/jpeg' ? 'jpg' : 'webp';
    const optimized = new File([encoded], replaceFileExtension(file.name, outExt), {
      type: outMime,
      lastModified: file.lastModified,
    });
    optimizedFilesCache.add(optimized);
    return optimized;
  } catch {
    return file;
  } finally {
    decoded?.cleanup();
  }
}

