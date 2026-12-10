import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_DIR = path.resolve(process.cwd(), 'data', 'uploads');

function ensureUploadDir(): void {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

ensureUploadDir();

const ALLOWED_MIME_PREFIXES = ['image/', 'video/'];
const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/x-png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'video/ogg': '.ogv',
  'video/3gpp': '.3gp',
};

const MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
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

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    try {
      ensureUploadDir();
      cb(null, UPLOAD_DIR);
    } catch (err) {
      cb(err instanceof Error ? err : new Error('Storage directory unavailable'), UPLOAD_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const safeExt =
      /^\.[a-z0-9]{1,8}$/.test(rawExt)
        ? rawExt
        : EXTENSION_BY_MIME[file.mimetype] || '.bin';
    const randomPart = Math.random().toString(36).slice(2, 10);
    cb(null, `${Date.now()}-${randomPart}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB max
  },
  fileFilter: (_req, file, cb) => {
    const rawMime = (file.mimetype || '').toLowerCase();
    const extMime = MIME_BY_EXTENSION[path.extname(file.originalname || '').toLowerCase()] || '';
    const effectiveMime = rawMime.startsWith('image/') || rawMime.startsWith('video/') ? rawMime : extMime;
    const isAllowed = ALLOWED_MIME_PREFIXES.some((prefix) =>
      effectiveMime.startsWith(prefix)
    );
    if (!isAllowed) {
      cb(new Error('Only photo and video files are supported.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/upload', (req, res) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message =
          err instanceof Error ? err.message : 'Upload failed.';
        res.status(400).json({ error: message });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No media file provided.' });
        return;
      }

      const rawMime = (req.file.mimetype || '').toLowerCase();
      const extMime =
        MIME_BY_EXTENSION[path.extname(req.file.originalname || '').toLowerCase()] ||
        'image/png';
      const effectiveMime =
        rawMime.startsWith('image/') || rawMime.startsWith('video/')
          ? req.file.mimetype
          : extMime;

      const mediaType = effectiveMime.toLowerCase().startsWith('video/')
        ? 'video'
        : 'photo';

      res.status(201).json({
        filename: req.file.filename,
        url: `/api/files/${encodeURIComponent(req.file.filename)}`,
        mimeType: effectiveMime,
        size: req.file.size,
        originalName: req.file.originalname || req.file.filename,
        mediaType,
      });
    });
  });

  function detectHeaderMime(bytes: Buffer): string | null {
    if (bytes.length < 4) return null;
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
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
    if (
      bytes.length >= 8 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    ) {
      return 'video/mp4';
    }
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return 'video/webm';
    }
    return null;
  }

  // Fast streaming binary upload endpoint (avoids multipart/base64 overhead)
  app.post('/api/upload-raw', (req, res) => {
    const rawHeaderMime = String(req.headers['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const rawNameHeader = String(req.headers['x-file-name'] || '');
    let decodedName = 'media';
    try {
      decodedName = rawNameHeader ? path.basename(decodeURIComponent(rawNameHeader)) : 'media';
    } catch {
      decodedName = 'media';
    }

    const rawExt = path.extname(decodedName).toLowerCase();
    const extMime = MIME_BY_EXTENSION[rawExt] || '';
    const maxBytes = 250 * 1024 * 1024;
    const contentLen = Number(req.headers['content-length'] || 0);
    if (contentLen > maxBytes) {
      res.status(400).json({ error: 'Media file exceeds 250 MB limit.' });
      req.resume();
      return;
    }

    ensureUploadDir();
    const randomPart = Math.random().toString(36).slice(2, 10);
    const tempName = `.tmp-${Date.now()}-${randomPart}`;
    const tempPath = path.join(UPLOAD_DIR, tempName);
    const writeStream = fs.createWriteStream(tempPath);

    let totalBytes = 0;
    let firstChunk: Buffer | null = null;
    let aborted = false;

    const cleanupTemp = () => {
      writeStream.destroy();
      fs.promises.unlink(tempPath).catch(() => {});
    };

    req.on('aborted', () => {
      aborted = true;
      cleanupTemp();
    });

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      if (!firstChunk) {
        firstChunk = chunk.subarray(0, 16);
      }
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        aborted = true;
        cleanupTemp();
        if (!res.headersSent) {
          res.status(400).json({ error: 'Media file exceeds 250 MB limit.' });
        }
        req.destroy();
        return;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => {
          if (!aborted) req.resume();
        });
      }
    });

    req.on('end', async () => {
      if (aborted) return;
      await new Promise<void>((resolve) => writeStream.end(resolve));

      if (totalBytes === 0) {
        await fs.promises.unlink(tempPath).catch(() => {});
        res.status(400).json({ error: 'No media file provided.' });
        return;
      }

      const headerMime = firstChunk ? detectHeaderMime(firstChunk) : null;
      const effectiveMime =
        ALLOWED_MIME_PREFIXES.some((p) => rawHeaderMime.startsWith(p))
          ? rawHeaderMime
          : extMime || headerMime || '';

      if (!ALLOWED_MIME_PREFIXES.some((p) => effectiveMime.startsWith(p))) {
        await fs.promises.unlink(tempPath).catch(() => {});
        res.status(400).json({ error: 'Only photo and video files are supported.' });
        return;
      }

      const safeExt =
        /^\.[a-z0-9]{1,8}$/.test(rawExt)
          ? rawExt
          : EXTENSION_BY_MIME[effectiveMime] || '.png';
      const filename = `${Date.now()}-${randomPart}${safeExt}`;
      const finalPath = path.join(UPLOAD_DIR, filename);

      try {
        await fs.promises.rename(tempPath, finalPath);
        const mediaType = effectiveMime.startsWith('video/') ? 'video' : 'photo';
        res.status(201).json({
          filename,
          url: `/api/files/${encodeURIComponent(filename)}`,
          mimeType: effectiveMime,
          size: totalBytes,
          originalName: decodedName || filename,
          mediaType,
        });
      } catch (err) {
        await fs.promises.unlink(tempPath).catch(() => {});
        const msg = err instanceof Error ? err.message : 'Failed to save uploaded file.';
        res.status(500).json({ error: msg });
      }
    });

    req.on('error', () => {
      aborted = true;
      cleanupTemp();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Upload stream interrupted.' });
      }
    });
  });

  app.post(
    '/api/upload-base64',
    express.json({ limit: '50mb' }),
    async (req, res) => {
      try {
        const dataUrl =
          typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
        const match = /^data:((image|video)\/[a-z0-9.+-]+);base64,(.+)$/i.exec(
          dataUrl
        );
        if (!match) {
          res.status(400).json({ error: 'Invalid base64 media payload.' });
          return;
        }

        const mimeType = match[1].toLowerCase();
        const buffer = Buffer.from(match[3], 'base64');
        if (buffer.length === 0 || buffer.length > 50 * 1024 * 1024) {
          res.status(400).json({ error: 'Media file exceeds size limits.' });
          return;
        }

        ensureUploadDir();
        const rawName =
          typeof req.body?.filename === 'string'
            ? path.basename(req.body.filename.trim())
            : '';
        const rawExt = path.extname(rawName).toLowerCase();
        const safeExt =
          /^\.[a-z0-9]{1,8}$/.test(rawExt)
            ? rawExt
            : EXTENSION_BY_MIME[mimeType] || '.png';
        const randomPart = Math.random().toString(36).slice(2, 10);
        const filename = `${Date.now()}-${randomPart}${safeExt}`;
        await fs.promises.writeFile(path.join(UPLOAD_DIR, filename), buffer);

        const mediaType = mimeType.startsWith('video/') ? 'video' : 'photo';
        res.status(201).json({
          filename,
          url: `/api/files/${encodeURIComponent(filename)}`,
          mimeType,
          size: buffer.length,
          originalName: rawName || `pasted${safeExt}`,
          mediaType,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to save pasted media.';
        res.status(500).json({ error: message });
      }
    }
  );

  app.post('/api/fetch-url', express.json({ limit: '1mb' }), async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Please provide a valid image or video URL.' });
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      res.status(400).json({ error: 'Only HTTP and HTTPS links are supported.' });
      return;
    }

    const host = parsed.hostname.toLowerCase();
    const isBlockedHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith('.local');

    if (isBlockedHost) {
      res.status(400).json({ error: 'Local or private network URLs are not allowed.' });
      return;
    }

    try {
      const upstream = await fetch(parsed.toString(), {
        redirect: 'follow',
        signal: AbortSignal.timeout(10000),
      });

      if (!upstream.ok) {
        res.status(400).json({ error: 'Could not download media from that link.' });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();

      if (!ALLOWED_MIME_PREFIXES.some((prefix) => contentType.startsWith(prefix))) {
        res.status(400).json({ error: 'That link does not point directly to a photo or video.' });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const maxBytes = 50 * 1024 * 1024;
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > maxBytes) {
        res.status(400).json({ error: 'Linked media must be between 1 byte and 50 MB.' });
        return;
      }

      ensureUploadDir();
      const ext = EXTENSION_BY_MIME[contentType] || '.jpg';
      const randomPart = Math.random().toString(36).slice(2, 10);
      const filename = `${Date.now()}-${randomPart}${ext}`;
      await fs.promises.writeFile(
        path.join(UPLOAD_DIR, filename),
        Buffer.from(arrayBuf)
      );

      const mediaType = contentType.startsWith('video/') ? 'video' : 'photo';
      const originalName = path.basename(parsed.pathname) || `pasted${ext}`;

      res.status(201).json({
        filename,
        url: `/api/files/${encodeURIComponent(filename)}`,
        mimeType: contentType,
        size: arrayBuf.byteLength,
        originalName,
        mediaType,
      });
    } catch {
      res.status(400).json({ error: 'Failed to fetch media from the pasted link.' });
    }
  });

  app.get('/api/files/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename || '');
    if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    const filePath = path.join(UPLOAD_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const ext = path.extname(safeName).toLowerCase();
    const contentType = MIME_BY_EXTENSION[ext] || 'application/octet-stream';
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;

      if (Number.isNaN(start) || start >= stat.size || end >= stat.size || start > end) {
        res.status(416).set('Content-Range', `bytes */${stat.size}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  app.delete('/api/files/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename || '');
    if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    const filePath = path.join(UPLOAD_DIR, safeName);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    res.json({ ok: true });
  });

  // Always return JSON for /api/* misses or body-parser/express errors
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message =
        err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(status).json({ error: message });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`My Saves server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
