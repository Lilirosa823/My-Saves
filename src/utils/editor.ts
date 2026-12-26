export type EditorTab = 'text' | 'filters' | 'crop' | 'blur';

export type EditorFilterPreset =
  | 'none'
  | 'vivid'
  | 'warm'
  | 'noir'
  | 'mono'
  | 'fade';

export type CropAspectPreset = 'original' | '1:1' | '4:3' | '16:9' | '3:4';

export type EditorFontId =
  | 'sans'
  | 'serif'
  | 'mono'
  | 'classic'
  | 'display'
  | 'jameel-urdu';

export interface TextOverlayState {
  text: string;
  fontId: EditorFontId;
  isBold: boolean;
  hasShadow: boolean;
  hasGlow: boolean;
  glowColor: string;
  hasBackground: boolean;
  color: string;
  xPercent: number;
  yPercent: number;
  fontSize: number;
  boxWidthPercent: number;
}

export type ImageResizeHandle =
  | 'tl'
  | 'tr'
  | 'bl'
  | 'br'
  | 't'
  | 'b'
  | 'l'
  | 'r';

export interface ImageOverlayState {
  dataUrl: string;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent?: number;
  rotationDeg?: number;
  naturalWidth: number;
  naturalHeight: number;
  hasGlow: boolean;
  glowColor: string;
}

export interface CropBoxPercent {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropHandle =
  | 'move'
  | 'n'
  | 's'
  | 'e'
  | 'w'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se';

export const FULL_CROP_BOX: CropBoxPercent = {
  x: 0,
  y: 0,
  width: 100,
  height: 100,
};

export type BlurBrushMode = 'blur' | 'erase';

export interface BlurPoint {
  x: number; // normalized 0..1 across preview width
  y: number; // normalized 0..1 across preview height
}

export interface BlurStroke {
  id: string;
  points: BlurPoint[];
  sizePercent: number; // brush diameter % of shorter dimension (2..30)
  mode: BlurBrushMode;
}

export const BLUR_QUALITY_PRESETS: ReadonlyArray<{
  label: string;
  value: number;
}> = [
  { label: 'Soft', value: 10 },
  { label: 'Medium', value: 20 },
  { label: 'Strong', value: 34 },
  { label: 'Max', value: 48 },
] as const;

export interface MediaEditState {
  zoom: number;
  rotationDeg: number;
  fineRotationDeg: number; // -180..180 smooth arbitrary angle
  flipX: boolean;
  filterPreset: EditorFilterPreset;
  brightness: number; // 100 = normal
  contrast: number; // 100 = normal
  cropAspect: CropAspectPreset;
  cropBox: CropBoxPercent;
  blurStrength: number; // 4..48 blur quality/intensity
  blurStrokes: BlurStroke[];
  textOverlay: TextOverlayState;
  imageOverlay: ImageOverlayState | null;
}

export const EDITOR_FONTS: ReadonlyArray<{
  id: EditorFontId;
  label: string;
  cssFamily: string;
}> = [
  {
    id: 'sans',
    label: 'Plus Jakarta Sans',
    cssFamily: "'Plus Jakarta Sans', sans-serif",
  },
  {
    id: 'serif',
    label: 'Fraunces Serif',
    cssFamily: "'Fraunces', Georgia, serif",
  },
  {
    id: 'mono',
    label: 'JetBrains Mono',
    cssFamily: "'JetBrains Mono', monospace",
  },
  {
    id: 'classic',
    label: 'Georgia Classic',
    cssFamily: 'Georgia, serif',
  },
  {
    id: 'display',
    label: 'Impact Display',
    cssFamily: "Impact, 'Arial Black', sans-serif",
  },
  {
    id: 'jameel-urdu',
    label: 'Jameel Noori Urdu',
    cssFamily:
      "'Jameel Noori Nastaleeq', 'Jameel Noori Urdu', 'Noto Nastaliq Urdu', serif",
  },
] as const;

export const FILTER_PRESETS: ReadonlyArray<{
  id: EditorFilterPreset;
  label: string;
  cssFilter: string;
}> = [
  { id: 'none', label: 'Original', cssFilter: '' },
  { id: 'vivid', label: 'Vivid', cssFilter: 'saturate(1.38) contrast(1.08)' },
  {
    id: 'warm',
    label: 'Warm Sunset',
    cssFilter: 'sepia(0.24) saturate(1.25) brightness(1.04)',
  },
  {
    id: 'noir',
    label: 'Cool Noir',
    cssFilter: 'grayscale(0.85) contrast(1.25) brightness(0.95)',
  },
  { id: 'mono', label: 'B&W', cssFilter: 'grayscale(1) contrast(1.08)' },
  {
    id: 'fade',
    label: 'Soft Fade',
    cssFilter: 'contrast(0.88) brightness(1.08) saturate(0.85)',
  },
] as const;

export const CROP_ASPECTS: ReadonlyArray<{
  id: CropAspectPreset;
  label: string;
  ratio: number | null;
}> = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '3:4', label: '3:4 Portrait', ratio: 3 / 4 },
] as const;

export const TEXT_COLORS: readonly string[] = [
  '#ffffff',
  '#fde047',
  '#f472b6',
  '#22d3ee',
  '#3b82f6',
];

export const GLOW_COLORS: readonly string[] = [
  '#ffffff',
  '#fde047',
  '#f472b6',
  '#22d3ee',
  '#3b82f6',
];

export const EXTRA_COLOR_SUGGESTIONS: readonly string[] = [
  '#22c55e',
  '#f97316',
  '#a855f7',
  '#ef4444',
  '#14b8a6',
  '#111827',
];

export function createInitialEditState(): MediaEditState {
  return {
    zoom: 1,
    rotationDeg: 0,
    fineRotationDeg: 0,
    flipX: false,
    filterPreset: 'none',
    brightness: 100,
    contrast: 100,
    cropAspect: 'original',
    cropBox: { ...FULL_CROP_BOX },
    blurStrength: 20,
    blurStrokes: [],
    textOverlay: {
      text: '',
      fontId: 'sans',
      isBold: false,
      hasShadow: false,
      hasGlow: false,
      glowColor: '#22d3ee',
      hasBackground: false,
      color: '#ffffff',
      xPercent: 50,
      yPercent: 50,
      fontSize: 34,
      boxWidthPercent: 68,
    },
    imageOverlay: null,
  };
}

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) {
    return trimmed;
  }
  const short = /^#([0-9a-f]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

export function hexToRgba(hex: string, alpha: number): string {
  const normalized = normalizeHexColor(hex) ?? '#f472b6';
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  const clampedAlpha = Math.min(1, Math.max(0, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clampedAlpha})`;
}

export function buildTextGlowShadow(glowColor: string): string {
  return `0 0 12px ${hexToRgba(glowColor, 0.95)}, 0 0 26px ${hexToRgba(
    glowColor,
    0.78
  )}`;
}

export function buildImageGlowFilter(glowColor: string): string {
  const inner = hexToRgba(glowColor, 0.95);
  const outer = hexToRgba(glowColor, 0.78);
  return `drop-shadow(0 0 10px ${inner}) drop-shadow(0 0 22px ${outer})`;
}

export function addCustomColorToList(
  existing: readonly string[],
  rawColor: string
): string[] {
  const normalized = normalizeHexColor(rawColor);
  if (!normalized) return [...existing];
  const exists = existing.some((c) => c.toLowerCase() === normalized);
  return exists ? [...existing] : [...existing, normalized];
}

export function containsUrduOrArabic(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(
    text
  );
}

export function isRtlOverlay(fontId: EditorFontId, text: string): boolean {
  return fontId === 'jameel-urdu' || containsUrduOrArabic(text);
}

export function clampFontSize(size: number): number {
  return Math.min(96, Math.max(14, Math.round(size)));
}

export function clampBoxWidth(widthPercent: number): number {
  return Math.min(95, Math.max(24, Math.round(widthPercent)));
}

export function clampImageWidthPercent(widthPercent: number): number {
  if (!Number.isFinite(widthPercent)) return 20;
  return Math.min(250, Math.max(6, Math.round(widthPercent * 10) / 10));
}

export function clampImageHeightPercent(heightPercent: number): number {
  if (!Number.isFinite(heightPercent)) return 20;
  return Math.min(250, Math.max(6, Math.round(heightPercent * 10) / 10));
}

export function clampImagePositionPercent(val: number): number {
  if (!Number.isFinite(val)) return 50;
  return Math.min(130, Math.max(-30, Math.round(val * 10) / 10));
}

export function clampImageRotationDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let normalized = Math.round(deg) % 360;
  if (normalized > 180) normalized -= 360;
  if (normalized < -180) normalized += 360;
  return normalized;
}

export function clampBlurSize(size: number): number {
  if (!Number.isFinite(size)) return 10;
  return Math.min(30, Math.max(2, Math.round(size)));
}

export function clampBlurStrength(strength: number): number {
  if (!Number.isFinite(strength)) return 20;
  return Math.min(48, Math.max(4, Math.round(strength)));
}

export function clampBlurPoint(point: BlurPoint): BlurPoint {
  return {
    x: Math.min(1, Math.max(0, Number.isFinite(point.x) ? point.x : 0)),
    y: Math.min(1, Math.max(0, Number.isFinite(point.y) ? point.y : 0)),
  };
}

export function getBlurBrushRadiusPx(
  sizePercent: number,
  width: number,
  height: number
): number {
  const minDim = Math.max(1, Math.min(width, height));
  return Math.max(3, ((clampBlurSize(sizePercent) / 100) * minDim) / 2);
}

export function getEffectiveBlurPx(
  strength: number,
  width: number,
  height: number
): number {
  const minDim = Math.max(1, Math.min(width, height));
  return Math.max(2, (clampBlurStrength(strength) / 560) * minDim);
}

export function resizeImageOverlay(params: {
  origX: number;
  origY: number;
  origWidthPct: number;
  origHeightPct: number;
  rotationDeg: number;
  handle: ImageResizeHandle;
  dxPx: number;
  dyPx: number;
  previewW: number;
  previewH: number;
}): {
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
} {
  const {
    origX,
    origY,
    origWidthPct,
    origHeightPct,
    rotationDeg,
    handle,
    dxPx,
    dyPx,
    previewW,
    previewH,
  } = params;

  const safeW = Math.max(1, previewW);
  const safeH = Math.max(1, previewH);
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  // Project pointer delta into the overlay's local unrotated axes (in px)
  const localDxPx = dxPx * cos + dyPx * sin;
  const localDyPx = -dxPx * sin + dyPx * cos;

  const origWPx = (origWidthPct / 100) * safeW;
  const origHPx = (origHeightPct / 100) * safeH;
  const minWPx = (6 / 100) * safeW;
  const maxWPx = (250 / 100) * safeW;
  const minHPx = (6 / 100) * safeH;
  const maxHPx = (250 / 100) * safeH;

  let dirX = 0;
  let dirY = 0;
  if (handle.includes('l')) dirX = -1;
  if (handle.includes('r')) dirX = 1;
  if (handle.includes('t')) dirY = -1;
  if (handle.includes('b')) dirY = 1;

  const targetWPx = origWPx + dirX * localDxPx;
  const targetHPx = origHPx + dirY * localDyPx;
  const nextWPx = Math.min(maxWPx, Math.max(minWPx, targetWPx));
  const nextHPx = Math.min(maxHPx, Math.max(minHPx, targetHPx));

  const actualDeltaWPx = nextWPx - origWPx;
  const actualDeltaHPx = nextHPx - origHPx;

  // Shift center by half the actual growth along local axes so opposite edge stays pinned
  const localShiftX = (dirX * actualDeltaWPx) / 2;
  const localShiftY = (dirY * actualDeltaHPx) / 2;
  const worldShiftXPx = localShiftX * cos - localShiftY * sin;
  const worldShiftYPx = localShiftX * sin + localShiftY * cos;

  return {
    xPercent: clampImagePositionPercent(origX + (worldShiftXPx / safeW) * 100),
    yPercent: clampImagePositionPercent(origY + (worldShiftYPx / safeH) * 100),
    widthPercent: clampImageWidthPercent((nextWPx / safeW) * 100),
    heightPercent: clampImageHeightPercent((nextHPx / safeH) * 100),
  };
}

export function clampPositionPercent(val: number): number {
  return Math.min(94, Math.max(6, Math.round(val * 10) / 10));
}

export function wrapTextLines(
  text: string,
  maxWidthPx: number,
  measureWidth: (s: string) => number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (measureWidth(candidate) <= maxWidthPx) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

export function stepZoom(current: number, delta: number): number {
  const next = Math.round((current + delta) * 100) / 100;
  return Math.min(2.5, Math.max(0.5, next));
}

export function rotateNext90(currentDeg: number): number {
  return (currentDeg + 90) % 360;
}

export function clampFineRotation(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return Math.min(180, Math.max(-180, Math.round(deg)));
}

export function getTotalRotationDeg(
  state: Pick<MediaEditState, 'rotationDeg' | 'fineRotationDeg'>
): number {
  return state.rotationDeg + state.fineRotationDeg;
}

export function isFullCropBox(box: CropBoxPercent): boolean {
  return (
    Math.abs(box.x) < 0.25 &&
    Math.abs(box.y) < 0.25 &&
    Math.abs(box.width - 100) < 0.25 &&
    Math.abs(box.height - 100) < 0.25
  );
}

export function clampCropBox(
  box: CropBoxPercent,
  minSize: number = 10
): CropBoxPercent {
  const safeMin = Math.max(5, Math.min(50, minSize));
  const width = Math.min(100, Math.max(safeMin, box.width));
  const height = Math.min(100, Math.max(safeMin, box.height));
  const x = Math.min(100 - width, Math.max(0, box.x));
  const y = Math.min(100 - height, Math.max(0, box.y));
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    x: round1(x),
    y: round1(y),
    width: round1(width),
    height: round1(height),
  };
}

export function resizeCropBox(
  orig: CropBoxPercent,
  handle: CropHandle,
  dxPct: number,
  dyPct: number,
  minSize: number = 10
): CropBoxPercent {
  const safeMin = Math.max(5, Math.min(50, minSize));
  let left = orig.x;
  let top = orig.y;
  let right = orig.x + orig.width;
  let bottom = orig.y + orig.height;

  if (handle === 'move') {
    const nx = Math.min(100 - orig.width, Math.max(0, orig.x + dxPct));
    const ny = Math.min(100 - orig.height, Math.max(0, orig.y + dyPct));
    return clampCropBox({ x: nx, y: ny, width: orig.width, height: orig.height }, safeMin);
  }

  if (handle.includes('w')) {
    left = Math.min(right - safeMin, Math.max(0, orig.x + dxPct));
  }
  if (handle.includes('e')) {
    right = Math.max(left + safeMin, Math.min(100, orig.x + orig.width + dxPct));
  }
  if (handle.includes('n')) {
    top = Math.min(bottom - safeMin, Math.max(0, orig.y + dyPct));
  }
  if (handle.includes('s')) {
    bottom = Math.max(top + safeMin, Math.min(100, orig.y + orig.height + dyPct));
  }

  return clampCropBox(
    {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    },
    safeMin
  );
}

export function computeCropBoxForAspect(
  naturalWidth: number,
  naturalHeight: number,
  aspect: CropAspectPreset
): CropBoxPercent {
  const aspectMeta = CROP_ASPECTS.find((a) => a.id === aspect);
  if (!aspectMeta || aspectMeta.ratio === null || naturalWidth <= 0 || naturalHeight <= 0) {
    return { ...FULL_CROP_BOX };
  }
  const targetRatio = aspectMeta.ratio;
  const currentRatio = naturalWidth / naturalHeight;
  if (currentRatio > targetRatio) {
    const wPct = (targetRatio / currentRatio) * 100;
    return clampCropBox({
      x: (100 - wPct) / 2,
      y: 0,
      width: wPct,
      height: 100,
    });
  }
  const hPct = (currentRatio / targetRatio) * 100;
  return clampCropBox({
    x: 0,
    y: (100 - hPct) / 2,
    width: 100,
    height: hPct,
  });
}

export function computeExportCropRect(
  width: number,
  height: number,
  cropBox: CropBoxPercent
): { sx: number; sy: number; sw: number; sh: number } {
  const safe = clampCropBox(cropBox);
  const sx = Math.round((safe.x / 100) * width);
  const sy = Math.round((safe.y / 100) * height);
  const sw = Math.max(1, Math.min(width - sx, Math.round((safe.width / 100) * width)));
  const sh = Math.max(1, Math.min(height - sy, Math.round((safe.height / 100) * height)));
  return { sx, sy, sw, sh };
}

export function computeRotatedBoundingBox(
  width: number,
  height: number,
  angleDeg: number
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return {
    width: Math.max(1, Math.round(width * cos + height * sin)),
    height: Math.max(1, Math.round(width * sin + height * cos)),
  };
}

export function cycleFont(current: EditorFontId): EditorFontId {
  const idx = EDITOR_FONTS.findIndex((f) => f.id === current);
  if (idx === -1) return EDITOR_FONTS[0].id;
  return EDITOR_FONTS[(idx + 1) % EDITOR_FONTS.length].id;
}

export function getFontMeta(fontId: EditorFontId) {
  return EDITOR_FONTS.find((f) => f.id === fontId) ?? EDITOR_FONTS[0];
}

export function buildCssFilterString(state: MediaEditState): string {
  const parts: string[] = [];
  if (state.brightness !== 100) {
    parts.push(`brightness(${(state.brightness / 100).toFixed(2)})`);
  }
  if (state.contrast !== 100) {
    parts.push(`contrast(${(state.contrast / 100).toFixed(2)})`);
  }
  const preset = FILTER_PRESETS.find((p) => p.id === state.filterPreset);
  if (preset && preset.cssFilter) {
    parts.push(preset.cssFilter);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function computeCropRect(
  naturalWidth: number,
  naturalHeight: number,
  aspect: CropAspectPreset
): { sx: number; sy: number; sw: number; sh: number } {
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return { sx: 0, sy: 0, sw: 0, sh: 0 };
  }
  const aspectMeta = CROP_ASPECTS.find((a) => a.id === aspect);
  if (!aspectMeta || aspectMeta.ratio === null) {
    return { sx: 0, sy: 0, sw: naturalWidth, sh: naturalHeight };
  }
  const targetRatio = aspectMeta.ratio;
  const currentRatio = naturalWidth / naturalHeight;
  if (currentRatio > targetRatio) {
    const sw = Math.round(naturalHeight * targetRatio);
    const sx = Math.round((naturalWidth - sw) / 2);
    return { sx, sy: 0, sw, sh: naturalHeight };
  } else {
    const sh = Math.round(naturalWidth / targetRatio);
    const sy = Math.round((naturalHeight - sh) / 2);
    return { sx: 0, sy, sw: naturalWidth, sh };
  }
}

export function computeExportTextLayout(params: {
  fontSize: number;
  boxWidthPercent: number;
  xPercent: number;
  yPercent: number;
  rtl: boolean;
  outW: number;
  outH: number;
  previewWidth?: number;
  previewHeight?: number;
}) {
  const {
    fontSize,
    boxWidthPercent,
    xPercent,
    yPercent,
    rtl,
    outW,
    outH,
    previewWidth,
    previewHeight,
  } = params;

  const refW = previewWidth && previewWidth > 0 ? previewWidth : 560;
  const refH = previewHeight && previewHeight > 0 ? previewHeight : 560;
  const displayScale = Math.min(outW / refW, outH / refH);

  const previewCssFontSize = Math.round(fontSize * 0.85);
  const scaledFontSize = Math.max(12, previewCssFontSize * displayScale);
  const boxW = Math.round((boxWidthPercent / 100) * outW);
  const padX = 14 * displayScale;
  const padY = 8 * displayScale;
  const maxTextWidth = Math.max(scaledFontSize * 2, boxW - padX * 2);
  const lineHeight = scaledFontSize * (rtl ? 1.85 : 1.25);
  const borderRadius = 12 * displayScale;

  const rawCx = (xPercent / 100) * outW;
  const rawCy = (yPercent / 100) * outH;

  return {
    displayScale,
    scaledFontSize,
    boxW,
    padX,
    padY,
    maxTextWidth,
    lineHeight,
    borderRadius,
    rawCx,
    rawCy,
  };
}

export function computeExportImageOverlayRect(params: {
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent?: number;
  rotationDeg?: number;
  naturalWidth: number;
  naturalHeight: number;
  outW: number;
  outH: number;
}): {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  rotationDeg: number;
} {
  const {
    xPercent,
    yPercent,
    widthPercent,
    heightPercent,
    rotationDeg = 0,
    naturalWidth,
    naturalHeight,
    outW,
    outH,
  } = params;

  const width = Math.max(1, (clampImageWidthPercent(widthPercent) / 100) * outW);
  const aspect =
    naturalWidth > 0 && naturalHeight > 0 ? naturalHeight / naturalWidth : 1;
  const height =
    typeof heightPercent === 'number' && Number.isFinite(heightPercent)
      ? Math.max(1, (clampImageHeightPercent(heightPercent) / 100) * outH)
      : Math.max(1, width * aspect);
  const cx = (xPercent / 100) * outW;
  const cy = (yPercent / 100) * outH;
  return {
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
    cx,
    cy,
    rotationDeg: clampImageRotationDeg(rotationDeg),
  };
}

export function hasPendingEdits(state: MediaEditState): boolean {
  return (
    state.zoom !== 1 ||
    state.rotationDeg !== 0 ||
    state.fineRotationDeg !== 0 ||
    state.flipX ||
    state.filterPreset !== 'none' ||
    state.brightness !== 100 ||
    state.contrast !== 100 ||
    state.cropAspect !== 'original' ||
    !isFullCropBox(state.cropBox) ||
    state.blurStrokes.length > 0 ||
    state.textOverlay.text.trim().length > 0 ||
    Boolean(state.imageOverlay)
  );
}
