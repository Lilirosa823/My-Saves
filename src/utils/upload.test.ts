import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTargetUploadDimensions,
  detectMediaMimeFromHeader,
  inferMediaMimeFromFilename,
  parseServerUploadResponse,
  shouldOptimizeImageFile,
} from './upload';
import { extractLocalBlobKey, isLocalBlobUrl } from './localMediaStore';

test('parseServerUploadResponse accepts valid 201 JSON payload', () => {
  const outcome = parseServerUploadResponse(
    201,
    JSON.stringify({
      filename: '123-abc.png',
      url: '/api/files/123-abc.png',
      mimeType: 'image/png',
      size: 631600,
      originalName: 'image.png',
      mediaType: 'photo',
    })
  );
  assert.equal(outcome.ok, true);
  if (outcome.ok) {
    assert.equal(outcome.data.url, '/api/files/123-abc.png');
    assert.equal(outcome.data.mediaType, 'photo');
  }
});

test('parseServerUploadResponse treats HTML or 404/502 as retryable server fallback', () => {
  const htmlRes = parseServerUploadResponse(200, '<!doctype html><html></html>');
  assert.equal(htmlRes.ok, false);
  if (!htmlRes.ok) {
    assert.equal(htmlRes.kind, 'retryable-server-error');
  }

  const notFound = parseServerUploadResponse(404, '{"error":"Not found"}');
  assert.equal(notFound.ok, false);
  if (!notFound.ok) {
    assert.equal(notFound.kind, 'retryable-server-error');
  }
});

test('parseServerUploadResponse preserves explicit 400 validation errors', () => {
  const invalid = parseServerUploadResponse(
    400,
    '{"error":"Only photo and video files are supported."}'
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.kind, 'client-validation');
    assert.equal(invalid.message, 'Only photo and video files are supported.');
  }
});

test('inferMediaMimeFromFilename, magic-byte header detection, and local blob URL helpers behave cleanly', () => {
  assert.equal(inferMediaMimeFromFilename('screenshot.PNG'), 'image/png');
  assert.equal(inferMediaMimeFromFilename('clip.mp4'), 'video/mp4');
  assert.equal(inferMediaMimeFromFilename('notes.txt'), null);
  assert.equal(
    detectMediaMimeFromHeader(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])),
    'image/png'
  );
  assert.equal(
    detectMediaMimeFromHeader(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
    'image/jpeg'
  );
  assert.equal(isLocalBlobUrl('idb://123-abc.png'), true);
  assert.equal(isLocalBlobUrl('/api/files/123-abc.png'), false);
  assert.equal(extractLocalBlobKey('idb://123-abc.png'), '123-abc.png');
});

test('computeTargetUploadDimensions and shouldOptimizeImageFile handle large photos vs videos and GIFs', () => {
  assert.deepEqual(computeTargetUploadDimensions(4096, 2048, 2048), {
    width: 2048,
    height: 1024,
  });
  assert.deepEqual(computeTargetUploadDimensions(1200, 900, 2048), {
    width: 1200,
    height: 900,
  });
  assert.equal(
    shouldOptimizeImageFile({ type: 'image/png', size: 1_500_000 }),
    true
  );
  assert.equal(
    shouldOptimizeImageFile({ type: 'image/png', size: 120_000 }),
    false
  );
  assert.equal(
    shouldOptimizeImageFile({ type: 'image/gif', size: 2_000_000 }),
    false
  );
  assert.equal(
    shouldOptimizeImageFile({ type: 'video/mp4', size: 5_000_000 }),
    false
  );
});
