import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCustomColorToList,
  buildCssFilterString,
  buildImageGlowFilter,
  buildTextGlowShadow,
  clampBoxWidth,
  clampFontSize,
  clampImageWidthPercent,
  clampPositionPercent,
  computeCropRect,
  computeExportImageOverlayRect,
  computeExportTextLayout,
  containsUrduOrArabic,
  createInitialEditState,
  cycleFont,
  hasPendingEdits,
  hexToRgba,
  isRtlOverlay,
  normalizeHexColor,
  rotateNext90,
  stepZoom,
  wrapTextLines,
} from './editor';

test('stepZoom clamps zoom between 0.5 and 2.5', () => {
  assert.equal(stepZoom(1, 0.25), 1.25);
  assert.equal(stepZoom(2.4, 0.25), 2.5);
  assert.equal(stepZoom(0.6, -0.25), 0.5);
});

test('rotateNext90 wraps cleanly at 360', () => {
  assert.equal(rotateNext90(0), 90);
  assert.equal(rotateNext90(270), 0);
});

test('cycleFont cycles through all editor fonts including Jameel Noori Urdu', () => {
  const first = cycleFont('sans');
  assert.equal(first, 'serif');
  assert.equal(cycleFont('display'), 'jameel-urdu');
  const wrapped = cycleFont('jameel-urdu');
  assert.equal(wrapped, 'sans');
});

test('buildCssFilterString combines brightness, contrast, and preset', () => {
  const state = createInitialEditState();
  assert.equal(buildCssFilterString(state), 'none');
  state.brightness = 120;
  state.filterPreset = 'vivid';
  const result = buildCssFilterString(state);
  assert.ok(result.includes('brightness(1.20)'));
  assert.ok(result.includes('saturate(1.38)'));
});

test('computeCropRect centers crop box for square and portrait aspects', () => {
  const sq = computeCropRect(1600, 1200, '1:1');
  assert.deepEqual(sq, { sx: 200, sy: 0, sw: 1200, sh: 1200 });

  const orig = computeCropRect(1600, 1200, 'original');
  assert.deepEqual(orig, { sx: 0, sy: 0, sw: 1600, sh: 1200 });
});

test('hasPendingEdits detects unedited vs modified state', () => {
  const state = createInitialEditState();
  assert.equal(hasPendingEdits(state), false);
  state.textOverlay.text = 'Hello';
  assert.equal(hasPendingEdits(state), true);
});

test('clampFontSize, clampBoxWidth, and clampPositionPercent enforce bounds', () => {
  assert.equal(clampFontSize(8), 14);
  assert.equal(clampFontSize(140), 96);
  assert.equal(clampBoxWidth(10), 24);
  assert.equal(clampBoxWidth(120), 95);
  assert.equal(clampPositionPercent(1), 6);
  assert.equal(clampPositionPercent(99), 94);
});

test('wrapTextLines wraps long paragraphs and respects explicit newlines', () => {
  const lines = wrapTextLines(
    'Your paragraph text\nSecond line here',
    120,
    (s) => s.length * 10
  );
  assert.deepEqual(lines, ['Your', 'paragraph', 'text', 'Second line', 'here']);
});

test('color helpers normalize hex, compute glow rgba, and deduplicate custom colors', () => {
  assert.equal(normalizeHexColor('#f0a'), '#ff00aa');
  assert.equal(normalizeHexColor('invalid'), null);
  assert.equal(hexToRgba('#22d3ee', 0.5), 'rgba(34, 211, 238, 0.5)');
  assert.ok(buildTextGlowShadow('#3b82f6').includes('rgba(59, 130, 246, 0.95)'));
  assert.deepEqual(addCustomColorToList(['#ffffff'], '#22c55e'), [
    '#ffffff',
    '#22c55e',
  ]);
  assert.deepEqual(addCustomColorToList(['#ffffff'], '#FFF'), ['#ffffff']);
});

test('Urdu and Arabic detection enables RTL layout appropriately', () => {
  assert.equal(containsUrduOrArabic('خوبصورت یادیں'), true);
  assert.equal(containsUrduOrArabic('Hello World'), false);
  assert.equal(isRtlOverlay('jameel-urdu', 'Hello'), true);
  assert.equal(isRtlOverlay('sans', 'سلام دنیا'), true);
  assert.equal(isRtlOverlay('sans', 'Hello'), false);
});

test('computeExportTextLayout preserves exact 1:1 preview-to-canvas font and box ratio', () => {
  const layout = computeExportTextLayout({
    fontSize: 48,
    boxWidthPercent: 68,
    xPercent: 50,
    yPercent: 25,
    rtl: true,
    outW: 1200,
    outH: 1200,
    previewWidth: 600,
    previewHeight: 600,
  });
  // Preview CSS font is round(48*0.85) = 41px on 600px wide => 82px on 1200px canvas
  assert.equal(layout.displayScale, 2);
  assert.equal(layout.scaledFontSize, 82);
  assert.equal(layout.boxW, 816);
  assert.equal(layout.lineHeight, 82 * 1.85);
});

test('image overlay helpers clamp width, build drop-shadow glow, compute export rect, and flag pending edits', () => {
  assert.equal(clampImageWidthPercent(2), 8);
  assert.equal(clampImageWidthPercent(150), 92);
  assert.equal(clampImageWidthPercent(22.34), 22.3);

  const glowFilter = buildImageGlowFilter('#fde047');
  assert.ok(glowFilter.includes('drop-shadow('));
  assert.ok(glowFilter.includes('rgba(253, 224, 71, 0.95)'));

  const rect = computeExportImageOverlayRect({
    xPercent: 50,
    yPercent: 50,
    widthPercent: 25,
    naturalWidth: 400,
    naturalHeight: 200,
    outW: 1000,
    outH: 800,
  });
  assert.equal(rect.width, 250);
  assert.equal(rect.height, 125);
  assert.equal(rect.x, 375);
  assert.equal(rect.y, 337.5);

  const state = createInitialEditState();
  assert.equal(hasPendingEdits(state), false);
  state.imageOverlay = {
    dataUrl: 'data:image/png;base64,abc',
    xPercent: 50,
    yPercent: 50,
    widthPercent: 20,
    naturalWidth: 200,
    naturalHeight: 200,
    hasGlow: false,
    glowColor: '#ffffff',
  };
  assert.equal(hasPendingEdits(state), true);
});
