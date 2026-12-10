import { normalizeMediaFile } from './upload';

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

export function isSupportedMediaMime(mimeType: string): boolean {
  const lower = mimeType.toLowerCase();
  return lower.startsWith('image/') || lower.startsWith('video/');
}

export function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase().split(';')[0].trim();
  if (MIME_TO_EXTENSION[lower]) {
    return MIME_TO_EXTENSION[lower];
  }
  if (lower.startsWith('video/')) return 'mp4';
  return 'png';
}

export function buildPastedFilename(mimeType: string, timestamp = Date.now()): string {
  const isVideo = mimeType.toLowerCase().startsWith('video/');
  const ext = extensionFromMime(mimeType);
  return `${isVideo ? 'pasted-video' : 'pasted-photo'}-${timestamp}.${ext}`;
}

export function buildPastedFile(blob: Blob, timestamp = Date.now()): File | null {
  const mime = blob.type || 'image/png';
  if (!isSupportedMediaMime(mime)) {
    return null;
  }
  const filename = buildPastedFilename(mime, timestamp);
  return new File([blob], filename, { type: mime });
}

export function extractMediaFileFromClipboardData(
  data: Pick<DataTransfer, 'files' | 'items'> | null | undefined
): File | null {
  if (!data) return null;

  if (data.files && data.files.length > 0) {
    for (let i = 0; i < data.files.length; i += 1) {
      const f = data.files[i];
      if (f) {
        const normalized = normalizeMediaFile(f);
        if (isSupportedMediaMime(normalized.type)) {
          return normalized;
        }
      }
    }
  }

  if (data.items && data.items.length > 0) {
    for (let i = 0; i < data.items.length; i += 1) {
      const item = data.items[i];
      if (item && item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          const normalized = normalizeMediaFile(file, item.type);
          if (isSupportedMediaMime(normalized.type)) {
            return normalized;
          }
        }
      }
    }
  }

  return null;
}

export function extractMediaLink(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  if (/^data:(image|video)\/[a-z0-9.+-]+;base64,/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function extractImageSrcFromHtml(html: string): string | null {
  if (!html) return null;
  const match = /<img[^>]+src\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(
    html
  );
  const rawSrc = (match?.[1] || match?.[2] || match?.[3] || '').trim();
  if (!rawSrc) return null;
  const decoded = rawSrc.replace(/&amp;/gi, '&');
  return extractMediaLink(decoded);
}

export function dataUrlToFile(dataUrl: string, timestamp = Date.now()): File | null {
  const match = /^data:((image|video)\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  try {
    const cleanB64 = match[3].replace(/\s+/g, '');
    const bin = atob(cleanB64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    return buildPastedFile(blob, timestamp);
  } catch {
    return null;
  }
}

export function deriveMediaTitle(
  fileOrUrlName: string,
  mediaType: 'photo' | 'video',
  isPaste: boolean
): string {
  const rawBase = (
    fileOrUrlName
      .split('?')[0]
      .split('#')[0]
      .split('/')
      .pop() || ''
  )
    .replace(/\.[^.]+$/, '')
    .trim();

  if (rawBase && !/^pasted[-_]/i.test(rawBase)) {
    const cleaned = rawBase.replace(/[_-]+/g, ' ').trim();
    if (cleaned) {
      return cleaned.slice(0, 80);
    }
  }
  if (isPaste) {
    return mediaType === 'video' ? 'Pasted Video' : 'Pasted Photo';
  }
  return mediaType === 'video' ? 'Saved Video' : 'Saved Photo';
}

