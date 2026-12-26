import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCustomColorToList,
  buildCssFilterString,
  buildImageGlowFilter,
  buildTextGlowShadow,
  clampBlurPoint,
  clampBlurSize,
  clampBlurStrength,
  clampBoxWidth,
  clampCropBox,
  clampFineRotation,
  clampFontSize,
  clampImageHeightPercent,
  clampImagePositionPercent,
  clampImageRotationDeg,
  clampImageWidthPercent,
  clampPositionPercent,
  computeCropBoxForAspect,
  computeCropRect,
  computeExportCropRect,
  computeExportImageOverlayRect,
  computeExportTextLayout,
  computeRotatedBoundingBox,
  containsUrduOrArabic,
  createInitialEditState,
  cycleFont,
  getBlurBrushRadiusPx,
  getEffectiveBlurPx,
  getTotalRotationDeg,
  hasPendingEdits,
  hexToRgba,
  isFullCropBox,
  isRtlOverlay,
  normalizeHexColor,
  resizeCropBox,
  resizeImageOverlay,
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

test('image overlay helpers clamp width/height past 100%, build drop-shadow glow, compute export rect, and flag pending edits', () => {
  assert.equal(clampImageWidthPercent(2), 6);
  assert.equal(clampImageWidthPercent(150), 150);
  assert.equal(clampImageWidthPercent(320), 250);
  assert.equal(clampImageWidthPercent(22.34), 22.3);
  assert.equal(clampImageHeightPercent(180), 180);
  assert.equal(clampImagePositionPercent(-50), -30);
  assert.equal(clampImagePositionPercent(180), 130);
  assert.equal(clampImageRotationDeg(200), -160);
  assert.equal(clampImageRotationDeg(-190), 170);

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
  assert.equal(rect.rotationDeg, 0);

  // Explicit freeform height and rotation
  const stretched = computeExportImageOverlayRect({
    xPercent: 50,
    yPercent: 50,
    widthPercent: 110,
    heightPercent: 125,
    rotationDeg: 15,
    naturalWidth: 400,
    naturalHeight: 200,
    outW: 1000,
    outH: 800,
  });
  assert.equal(stretched.width, 1100);
  assert.equal(stretched.height, 1000);
  assert.equal(stretched.rotationDeg, 15);

  // Dragging bottom edge down expands height while pinning top edge
  const stretchBottom = resizeImageOverlay({
    origX: 50,
    origY: 50,
    origWidthPct: 50,
    origHeightPct: 40,
    rotationDeg: 0,
    handle: 'b',
    dxPx: 0,
    dyPx: 100,
    previewW: 500,
    previewH: 500,
  });
  assert.equal(stretchBottom.widthPercent, 50);
  assert.equal(stretchBottom.heightPercent, 60);
  assert.equal(stretchBottom.yPercent, 60);

  // Dragging bottom-right corner past 100% grows both dimensions freely
  const stretchCorner = resizeImageOverlay({
    origX: 50,
    origY: 50,
    origWidthPct: 90,
    origHeightPct: 90,
    rotationDeg: 0,
    handle: 'br',
    dxPx: 150,
    dyPx: 200,
    previewW: 500,
    previewH: 500,
  });
  assert.equal(stretchCorner.widthPercent, 120);
  assert.equal(stretchCorner.heightPercent, 130);

  // Dragging a 90-degree rotated right edge downward grows width in local space
  const rotatedDrag = resizeImageOverlay({
    origX: 50,
    origY: 50,
    origWidthPct: 40,
    origHeightPct: 40,
    rotationDeg: 90,
    handle: 'r',
    dxPx: 0,
    dyPx: 50,
    previewW: 500,
    previewH: 500,
  });
  assert.equal(rotatedDrag.widthPercent, 50);
  assert.equal(rotatedDrag.heightPercent, 40);
  assert.equal(rotatedDrag.yPercent, 55);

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

test('freeform crop box helpers clamp, resize handles, compute aspect box, and export pixel rect', () => {
  const start = { x: 20, y: 20, width: 40, height: 40 };
  assert.equal(isFullCropBox(start), false);
  assert.equal(isFullCropBox({ x: 0, y: 0, width: 100, height: 100 }), true);

  assert.deepEqual(resizeCropBox(start, 'move', 60, -30), {
    x: 60,
    y: 0,
    width: 40,
    height: 40,
  });
  assert.deepEqual(resizeCropBox(start, 'se', 15, 10), {
    x: 20,
    y: 20,
    width: 55,
    height: 50,
  });
  assert.deepEqual(resizeCropBox(start, 'nw', -10, -5), {
    x: 10,
    y: 15,
    width: 50,
    height: 45,
  });

  // Enforces minimum size
  const tiny = resizeCropBox(start, 'e', -90, 0, 10);
  assert.equal(tiny.width, 10);

  assert.deepEqual(clampCropBox({ x: -10, y: 95, width: 40, height: 40 }), {
    x: 0,
    y: 60,
    width: 40,
    height: 40,
  });

  assert.deepEqual(computeCropBoxForAspect(1600, 800, '1:1'), {
    x: 25,
    y: 0,
    width: 50,
    height: 100,
  });

  assert.deepEqual(computeExportCropRect(1000, 500, { x: 25, y: 10, width: 50, height: 80 }), {
    sx: 250,
    sy: 50,
    sw: 500,
    sh: 400,
  });
});

test('fine rotation helpers clamp to [-180, 180], sum with 90-degree turns, and compute bounding box', () => {
  assert.equal(clampFineRotation(250), 180);
  assert.equal(clampFineRotation(-250), -180);
  assert.equal(clampFineRotation(14.4), 14);
  assert.equal(getTotalRotationDeg({ rotationDeg: 90, fineRotationDeg: -15 }), 75);

  assert.deepEqual(computeRotatedBoundingBox(1000, 600, 0), { width: 1000, height: 600 });
  assert.deepEqual(computeRotatedBoundingBox(1000, 600, 90), { width: 600, height: 1000 });
  const diag = computeRotatedBoundingBox(1000, 1000, 45);
  assert.ok(diag.width > 1400 && diag.width < 1420);

  const state = createInitialEditState();
  assert.equal(hasPendingEdits(state), false);
  state.fineRotationDeg = 7;
  assert.equal(hasPendingEdits(state), true);
});

test('blur brush helpers clamp size, strength, points, scale blur radius/quality, and flag pending edits', () => {
  assert.equal(clampBlurSize(0), 2);
  assert.equal(clampBlurSize(50), 30);
  assert.equal(clampBlurSize(12.4), 12);

  assert.equal(clampBlurStrength(1), 4);
  assert.equal(clampBlurStrength(90), 48);
  assert.equal(clampBlurStrength(28.6), 29);

  assert.deepEqual(clampBlurPoint({ x: -0.2, y: 1.4 }), { x: 0, y: 1 });
  assert.deepEqual(clampBlurPoint({ x: 0.35, y: 0.65 }), { x: 0.35, y: 0.65 });

  assert.equal(getBlurBrushRadiusPx(10, 800, 600), 30);
  assert.equal(getEffectiveBlurPx(20, 560, 560), 20);
  assert.equal(getEffectiveBlurPx(20, 1120, 1120), 40);

  const state = createInitialEditState();
  assert.equal(state.blurStrength, 20);
  assert.equal(state.blurStrokes.length, 0);
  assert.equal(hasPendingEdits(state), false);

  state.blurStrokes.push({
    id: 'b1',
    points: [{ x: 0.5, y: 0.5 }],
    sizePercent: 12,
    mode: 'blur',
  });
  assert.equal(hasPendingEdits(state), true);
});

