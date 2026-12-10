import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPastedFile,
  buildPastedFilename,
  dataUrlToFile,
  deriveMediaTitle,
  extensionFromMime,
  extractImageSrcFromHtml,
  extractMediaLink,
  isSupportedMediaMime,
} from './clipboard';

test('isSupportedMediaMime accepts image and video types and rejects others', () => {
  assert.equal(isSupportedMediaMime('image/png'), true);
  assert.equal(isSupportedMediaMime('video/mp4'), true);
  assert.equal(isSupportedMediaMime('text/plain'), false);
  assert.equal(isSupportedMediaMime('application/pdf'), false);
});

test('extensionFromMime and buildPastedFilename produce expected filenames', () => {
  assert.equal(extensionFromMime('image/jpeg'), 'jpg');
  assert.equal(extensionFromMime('video/quicktime'), 'mov');
  assert.equal(
    buildPastedFilename('image/png', 12345),
    'pasted-photo-12345.png'
  );
  assert.equal(
    buildPastedFilename('video/webm', 67890),
    'pasted-video-67890.webm'
  );
});

test('buildPastedFile wraps media blobs into File and ignores non-media blobs', () => {
  const imgBlob = new Blob(['fake-image'], { type: 'image/png' });
  const imgFile = buildPastedFile(imgBlob, 999);
  assert.ok(imgFile);
  assert.equal(imgFile.name, 'pasted-photo-999.png');
  assert.equal(imgFile.type, 'image/png');

  const textBlob = new Blob(['hello'], { type: 'text/plain' });
  assert.equal(buildPastedFile(textBlob, 999), null);
});

test('extractMediaLink, extractImageSrcFromHtml, and dataUrlToFile handle remote URLs, HTML imgs, and base64 data URLs', () => {
  assert.equal(
    extractMediaLink('  https://example.com/photo.jpg '),
    'https://example.com/photo.jpg'
  );
  assert.equal(extractMediaLink('not a url'), null);

  assert.equal(
    extractImageSrcFromHtml(
      '<html><body><!--StartFragment--><img alt="pic" src="https://cdn.example.com/a.png?w=400&amp;q=80"><!--EndFragment--></body></html>'
    ),
    'https://cdn.example.com/a.png?w=400&q=80'
  );
  assert.equal(extractImageSrcFromHtml('<p>hello</p>'), null);

  const tinyPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ\nAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal(extractMediaLink(tinyPngDataUrl), tinyPngDataUrl);
  const file = dataUrlToFile(tinyPngDataUrl, 555);
  assert.ok(file);
  assert.equal(file.name, 'pasted-photo-555.png');
  assert.equal(file.type, 'image/png');
});

test('deriveMediaTitle produces readable names from filenames and pasted defaults', () => {
  assert.equal(
    deriveMediaTitle('sunset_beach-2026.jpg', 'photo', false),
    'sunset beach 2026'
  );
  assert.equal(deriveMediaTitle('pasted-photo-123.png', 'photo', true), 'Pasted Photo');
  assert.equal(deriveMediaTitle('', 'video', true), 'Pasted Video');
});
