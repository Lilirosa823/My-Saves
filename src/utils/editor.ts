export type EditorTab = 'text' | 'filters' | 'crop';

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

export interface ImageOverlayState {
  dataUrl: string;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  naturalWidth: number;
  naturalHeight: number;
  hasGlow: boolean;
  glowColor: string;
}

export interface MediaEditState {
  zoom: number;
  rotationDeg: number;
  flipX: boolean;
  filterPreset: EditorFilterPreset;
  brightness: number; // 100 = normal
  contrast: number; // 100 = normal
  cropAspect: CropAspectPreset;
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
    flipX: false,
    filterPreset: 'none',
    brightness: 100,
    contrast: 100,
    cropAspect: 'original',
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
  return Math.min(92, Math.max(8, Math.round(widthPercent * 10) / 10));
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
  naturalWidth: number;
  naturalHeight: number;
  outW: number;
  outH: number;
}): { x: number; y: number; width: number; height: number; cx: number; cy: number } {
  const {
    xPercent,
    yPercent,
    widthPercent,
    naturalWidth,
    naturalHeight,
    outW,
    outH,
  } = params;

  const width = Math.max(1, (clampImageWidthPercent(widthPercent) / 100) * outW);
  const aspect =
    naturalWidth > 0 && naturalHeight > 0 ? naturalHeight / naturalWidth : 1;
  const height = Math.max(1, width * aspect);
  const cx = (xPercent / 100) * outW;
  const cy = (yPercent / 100) * outH;
  return {
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
    cx,
    cy,
  };
}

export function hasPendingEdits(state: MediaEditState): boolean {
  return (
    state.zoom !== 1 ||
    state.rotationDeg !== 0 ||
    state.flipX ||
    state.filterPreset !== 'none' ||
    state.brightness !== 100 ||
    state.contrast !== 100 ||
    state.cropAspect !== 'original' ||
    state.textOverlay.text.trim().length > 0 ||
    Boolean(state.imageOverlay)
  );
}
