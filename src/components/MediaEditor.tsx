import {
  ALargeSmall,
  Bold,
  Check,
  Copy,
  Crop,
  Eraser,
  FlipHorizontal,
  Image as ImageIcon,
  MoreVertical,
  Paintbrush,
  Plus,
  RotateCw,
  Sparkles,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import type { MediaEntry } from '../types/vault';
import {
  buildPastedFile,
  dataUrlToFile,
  extractImageSrcFromHtml,
  extractMediaFileFromClipboardData,
} from '../utils/clipboard';
import {
  addCustomColorToList,
  BLUR_QUALITY_PRESETS,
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
  computeExportCropRect,
  computeExportImageOverlayRect,
  computeExportTextLayout,
  computeRotatedBoundingBox,
  createInitialEditState,
  CROP_ASPECTS,
  cycleFont,
  EDITOR_FONTS,
  EXTRA_COLOR_SUGGESTIONS,
  FILTER_PRESETS,
  FULL_CROP_BOX,
  getBlurBrushRadiusPx,
  getEffectiveBlurPx,
  getFontMeta,
  getTotalRotationDeg,
  GLOW_COLORS,
  hexToRgba,
  isFullCropBox,
  isRtlOverlay,
  normalizeHexColor,
  resizeCropBox,
  resizeImageOverlay,
  rotateNext90,
  stepZoom,
  TEXT_COLORS,
  wrapTextLines,
  type BlurBrushMode,
  type BlurStroke,
  type CropBoxPercent,
  type CropHandle,
  type EditorFontId,
  type EditorTab,
  type ImageResizeHandle,
  type MediaEditState,
} from '../utils/editor';
import { fileToDataUrl } from '../utils/localMediaStore';
import { resolveMediaFileMimeAsync } from '../utils/upload';

interface MediaEditorProps {
  entry: MediaEntry;
  initialVideoEdit?: MediaEditState | null;
  onCancel: () => void;
  onOpenDetailsPanel: () => void;
  onSavePhotoBlob: (blob: Blob, filename: string) => Promise<void>;
  onSaveVideoEdit: (state: MediaEditState) => void;
}

const PURPLE_PILL_CLASS =
  'inline-flex items-center justify-center rounded-full bg-gradient-to-b from-violet-500 via-purple-600 to-purple-800 border border-white/25 text-white shadow-[0_6px_20px_rgba(109,40,217,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] hover:brightness-110 active:scale-95 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

const BLUE_PILL_BASE =
  'inline-flex items-center justify-center rounded-full bg-gradient-to-b from-blue-400 via-blue-600 to-blue-800 border text-white shadow-[0_6px_18px_rgba(29,78,216,0.45),inset_0_1px_1px_rgba(255,255,255,0.45)] hover:brightness-110 active:scale-95 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

function drawBlurMask(
  maskCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strokes: readonly BlurStroke[]
) {
  maskCtx.clearRect(0, 0, width, height);
  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    const radius = getBlurBrushRadiusPx(stroke.sizePercent, width, height);
    const featherPx = Math.max(3, radius * 0.42);
    const coreRadius = Math.max(2, radius * 0.78);
    maskCtx.save();
    maskCtx.globalCompositeOperation =
      stroke.mode === 'erase' ? 'destination-out' : 'source-over';
    maskCtx.filter = `blur(${featherPx.toFixed(1)}px)`;
    maskCtx.fillStyle = '#ffffff';
    maskCtx.strokeStyle = '#ffffff';
    maskCtx.lineCap = 'round';
    maskCtx.lineJoin = 'round';
    maskCtx.lineWidth = coreRadius * 2;

    if (stroke.points.length === 1) {
      const p = stroke.points[0];
      maskCtx.beginPath();
      maskCtx.arc(p.x * width, p.y * height, coreRadius, 0, Math.PI * 2);
      maskCtx.fill();
    } else {
      maskCtx.beginPath();
      maskCtx.moveTo(stroke.points[0].x * width, stroke.points[0].y * height);
      for (let i = 1; i < stroke.points.length; i += 1) {
        maskCtx.lineTo(stroke.points[i].x * width, stroke.points[i].y * height);
      }
      maskCtx.stroke();
    }
    maskCtx.restore();
  }
}

function buildBlurredPhotoCanvas(
  baseCanvas: HTMLCanvasElement,
  blurStrength: number
): HTMLCanvasElement {
  const w = Math.max(1, baseCanvas.width);
  const h = Math.max(1, baseCanvas.height);
  const blurPx = getEffectiveBlurPx(blurStrength, w, h);
  const pad = Math.ceil(blurPx * 2);

  const blurredCanvas = document.createElement('canvas');
  blurredCanvas.width = w;
  blurredCanvas.height = h;
  const bCtx = blurredCanvas.getContext('2d');
  if (!bCtx) return blurredCanvas;

  bCtx.save();
  bCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
  // Slightly overscaled background draw prevents transparent dark halos at photo edges
  bCtx.drawImage(baseCanvas, -pad, -pad, w + pad * 2, h + pad * 2);
  bCtx.drawImage(baseCanvas, 0, 0, w, h);
  bCtx.restore();
  return blurredCanvas;
}

function applyBlurStrokesToCanvas(
  targetCtx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  strokes: readonly BlurStroke[],
  blurStrength: number
) {
  if (strokes.length === 0) return;
  const w = baseCanvas.width;
  const h = baseCanvas.height;
  if (w <= 0 || h <= 0) return;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) return;

  drawBlurMask(maskCtx, w, h, strokes);
  const blurredCanvas = buildBlurredPhotoCanvas(baseCanvas, blurStrength);

  maskCtx.save();
  maskCtx.globalCompositeOperation = 'source-in';
  maskCtx.drawImage(blurredCanvas, 0, 0);
  maskCtx.restore();

  targetCtx.drawImage(maskCanvas, 0, 0);
}

async function renderEditedImageToBlob(
  imageUrl: string,
  edit: MediaEditState,
  previewSize?: { width: number; height: number }
): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load image for editing.'));
    el.src = imageUrl;
  });

  const natW = img.naturalWidth || 1;
  const natH = img.naturalHeight || 1;
  const totalRotationDeg = getTotalRotationDeg(edit);
  const fullCrop = isFullCropBox(edit.cropBox);
  const filterStr = buildCssFilterString(edit);
  const maxDim = 2400;

  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D;
  let outW: number;
  let outH: number;
  let overlayRefW = previewSize?.width && previewSize.width > 0 ? previewSize.width : natW;
  let overlayRefH = previewSize?.height && previewSize.height > 0 ? previewSize.height : natH;
  let overlayOffsetX = 0;
  let overlayOffsetY = 0;
  let overlayStageScaleX = 1;
  let overlayStageScaleY = 1;

  const hasBlurStrokes = edit.blurStrokes.length > 0;
  const useStageExport = !fullCrop || (hasBlurStrokes && totalRotationDeg % 90 !== 0);

  if (!useStageExport) {
    // Preserve every corner when rotating without a custom crop box or angled blur stage
    const bbox = computeRotatedBoundingBox(natW, natH, totalRotationDeg);
    const scale = Math.min(1, maxDim / Math.max(bbox.width, bbox.height));
    outW = Math.max(1, Math.round(bbox.width * scale));
    outH = Math.max(1, Math.round(bbox.height * scale));

    canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas rendering context unavailable.');
    }
    ctx = context;

    ctx.save();
    if (totalRotationDeg % 90 !== 0) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, outW, outH);
    }
    ctx.filter = filterStr;
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((totalRotationDeg * Math.PI) / 180);
    if (edit.flipX) {
      ctx.scale(-1, 1);
    }
    const drawW = natW * scale;
    const drawH = natH * scale;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    if (hasBlurStrokes) {
      applyBlurStrokesToCanvas(ctx, canvas, edit.blurStrokes, edit.blurStrength);
    }
  } else {
    // WYSIWYG stage matching previewRef aspect, apply blur, then slice exact cropBox
    const refW = previewSize?.width && previewSize.width > 0 ? previewSize.width : natW;
    const refH = previewSize?.height && previewSize.height > 0 ? previewSize.height : natH;
    const stageBaseW = natW;
    const stageBaseH = Math.max(1, Math.round(natW * (refH / refW)));
    const cropRect = fullCrop
      ? { sx: 0, sy: 0, sw: stageBaseW, sh: stageBaseH }
      : computeExportCropRect(stageBaseW, stageBaseH, edit.cropBox);
    const cropScale = Math.min(1, maxDim / Math.max(cropRect.sw, cropRect.sh));

    const stageW = Math.max(1, Math.round(stageBaseW * cropScale));
    const stageH = Math.max(1, Math.round(stageBaseH * cropScale));
    const stageCanvas = document.createElement('canvas');
    stageCanvas.width = stageW;
    stageCanvas.height = stageH;
    const stageCtx = stageCanvas.getContext('2d');
    if (!stageCtx) {
      throw new Error('Canvas rendering context unavailable.');
    }

    // Fit natural photo inside stageCanvas just like object-contain in previewRef
    const fitScale = Math.min(stageW / natW, stageH / natH);
    const drawW = natW * fitScale * edit.zoom;
    const drawH = natH * fitScale * edit.zoom;

    stageCtx.save();
    stageCtx.fillStyle = '#000000';
    stageCtx.fillRect(0, 0, stageW, stageH);
    stageCtx.filter = filterStr;
    stageCtx.translate(stageW / 2, stageH / 2);
    stageCtx.rotate((totalRotationDeg * Math.PI) / 180);
    if (edit.flipX) {
      stageCtx.scale(-1, 1);
    }
    stageCtx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    stageCtx.restore();

    if (hasBlurStrokes) {
      applyBlurStrokesToCanvas(stageCtx, stageCanvas, edit.blurStrokes, edit.blurStrength);
    }

    const scaledCrop = fullCrop
      ? { sx: 0, sy: 0, sw: stageW, sh: stageH }
      : computeExportCropRect(stageW, stageH, edit.cropBox);
    outW = scaledCrop.sw;
    outH = scaledCrop.sh;

    canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas rendering context unavailable.');
    }
    ctx = context;
    ctx.drawImage(
      stageCanvas,
      scaledCrop.sx,
      scaledCrop.sy,
      scaledCrop.sw,
      scaledCrop.sh,
      0,
      0,
      outW,
      outH
    );

    overlayRefW = refW;
    overlayRefH = refH;
    overlayOffsetX = scaledCrop.sx;
    overlayOffsetY = scaledCrop.sy;
    overlayStageScaleX = stageW;
    overlayStageScaleY = stageH;
  }

  // Render pasted transparent image overlay 1:1 with preview
  if (edit.imageOverlay?.dataUrl) {
    const overlayImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load pasted overlay image.'));
      el.src = edit.imageOverlay!.dataUrl;
    });

    const stageOutW = fullCrop ? outW : overlayStageScaleX;
    const stageOutH = fullCrop ? outH : overlayStageScaleY;
    const rect = computeExportImageOverlayRect({
      xPercent: edit.imageOverlay.xPercent,
      yPercent: edit.imageOverlay.yPercent,
      widthPercent: edit.imageOverlay.widthPercent,
      heightPercent: edit.imageOverlay.heightPercent,
      rotationDeg: edit.imageOverlay.rotationDeg ?? 0,
      naturalWidth: overlayImg.naturalWidth || edit.imageOverlay.naturalWidth,
      naturalHeight: overlayImg.naturalHeight || edit.imageOverlay.naturalHeight,
      outW: stageOutW,
      outH: stageOutH,
    });
    const centerDrawX = rect.cx - overlayOffsetX;
    const centerDrawY = rect.cy - overlayOffsetY;
    const halfW = rect.width / 2;
    const halfH = rect.height / 2;

    ctx.save();
    ctx.translate(centerDrawX, centerDrawY);
    if (rect.rotationDeg !== 0) {
      ctx.rotate((rect.rotationDeg * Math.PI) / 180);
    }
    if (edit.imageOverlay.hasGlow) {
      const glowHex = edit.imageOverlay.glowColor || '#22d3ee';
      const displayScale = Math.min(stageOutW / overlayRefW, stageOutH / overlayRefH);
      // Two soft shadow passes match CSS drop-shadow silhouette glow cleanly
      ctx.shadowColor = hexToRgba(glowHex, 0.78);
      ctx.shadowBlur = Math.max(8, Math.round(22 * displayScale));
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.drawImage(overlayImg, -halfW, -halfH, rect.width, rect.height);

      ctx.shadowColor = hexToRgba(glowHex, 0.95);
      ctx.shadowBlur = Math.max(4, Math.round(10 * displayScale));
      ctx.drawImage(overlayImg, -halfW, -halfH, rect.width, rect.height);
    } else {
      ctx.drawImage(overlayImg, -halfW, -halfH, rect.width, rect.height);
    }
    ctx.restore();
  }

  // Render Text Overlay 1:1 with the live editor preview box
  const overlayText = edit.textOverlay.text.trim();
  if (overlayText) {
    const fontMeta = getFontMeta(edit.textOverlay.fontId);
    const rtl = isRtlOverlay(edit.textOverlay.fontId, overlayText);
    const stageOutW = fullCrop ? outW : overlayStageScaleX;
    const stageOutH = fullCrop ? outH : overlayStageScaleY;
    const {
      displayScale,
      scaledFontSize,
      boxW,
      padY,
      maxTextWidth,
      lineHeight,
      borderRadius,
      rawCx,
      rawCy,
    } = computeExportTextLayout({
      fontSize: edit.textOverlay.fontSize,
      boxWidthPercent: edit.textOverlay.boxWidthPercent,
      xPercent: edit.textOverlay.xPercent,
      yPercent: edit.textOverlay.yPercent,
      rtl,
      outW: stageOutW,
      outH: stageOutH,
      previewWidth: overlayRefW,
      previewHeight: overlayRefH,
    });

    const weight = edit.textOverlay.isBold ? '700' : '500';
    const fontPx = Math.round(scaledFontSize);

    if (typeof document !== 'undefined' && 'fonts' in document) {
      try {
        await document.fonts.ready;
        if (edit.textOverlay.fontId === 'jameel-urdu') {
          await document.fonts.load(
            `${weight} ${fontPx}px 'Noto Nastaliq Urdu'`,
            overlayText
          );
        }
        await document.fonts.load(
          `${weight} ${fontPx}px ${fontMeta.cssFamily}`,
          overlayText
        );
      } catch {
        // Proceed with loaded fonts if browser rejects custom family probe
      }
    }

    ctx.save();
    ctx.font = `${weight} ${fontPx}px ${fontMeta.cssFamily}`;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = wrapTextLines(
      overlayText,
      maxTextWidth * 1.03,
      (s) => ctx.measureText(s).width
    );

    const boxH = lines.length * lineHeight + padY * 2;
    const minCx = boxW / 2 + 2 * displayScale;
    const maxCx = Math.max(minCx, stageOutW - boxW / 2 - 2 * displayScale);
    const stageCx = Math.min(maxCx, Math.max(minCx, rawCx));

    const minCy = boxH / 2 + 2 * displayScale;
    const maxCy = Math.max(minCy, stageOutH - boxH / 2 - 2 * displayScale);
    const stageCy = Math.min(maxCy, Math.max(minCy, rawCy));

    const cx = stageCx - overlayOffsetX;
    const cy = stageCy - overlayOffsetY;

    if (edit.textOverlay.hasBackground) {
      ctx.fillStyle = 'rgba(15, 10, 26, 0.75)';
      const r = Math.min(boxH / 2, borderRadius);
      ctx.beginPath();
      ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, r);
      ctx.fill();
    }

    if (edit.textOverlay.hasGlow) {
      ctx.shadowColor = hexToRgba(edit.textOverlay.glowColor || '#22d3ee', 0.95);
      ctx.shadowBlur = Math.round(scaledFontSize * 0.48);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    } else if (edit.textOverlay.hasShadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = Math.round(scaledFontSize * 0.18);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.round(scaledFontSize * 0.08);
    }

    ctx.fillStyle = edit.textOverlay.color;
    const firstLineY = cy - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, cx, firstLineY + idx * lineHeight);
    });
    ctx.restore();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to export edited image.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      0.92
    );
  });
}

export function MediaEditor({
  entry,
  initialVideoEdit,
  onCancel,
  onOpenDetailsPanel,
  onSavePhotoBlob,
  onSaveVideoEdit,
}: MediaEditorProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>('text');
  const resolvedMediaUrl = useResolvedMediaUrl(entry.mediaUrl);
  const [editState, setEditState] = useState<MediaEditState>(() => {
    const defaults = createInitialEditState();
    if (entry.mediaType === 'video' && initialVideoEdit) {
      return {
        ...defaults,
        ...initialVideoEdit,
        fineRotationDeg: clampFineRotation(initialVideoEdit.fineRotationDeg ?? 0),
        cropBox: initialVideoEdit.cropBox
          ? clampCropBox(initialVideoEdit.cropBox)
          : { ...FULL_CROP_BOX },
        blurStrength: clampBlurStrength(initialVideoEdit.blurStrength ?? 20),
        blurStrokes: Array.isArray(initialVideoEdit.blurStrokes)
          ? initialVideoEdit.blurStrokes
          : [],
      };
    }
    return defaults;
  });
  type DragSession =
    | {
        kind: 'move';
        startX: number;
        startY: number;
        origX: number;
        origY: number;
      }
    | {
        kind: 'corner';
        corner: 'tl' | 'tr' | 'bl' | 'br';
        startX: number;
        startY: number;
        origFontSize: number;
      }
    | {
        kind: 'side';
        side: 'left' | 'right';
        startX: number;
        origWidthPercent: number;
      }
    | {
        kind: 'move-image';
        startX: number;
        startY: number;
        origX: number;
        origY: number;
      }
    | {
        kind: 'resize-image';
        handle: ImageResizeHandle;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origWidthPercent: number;
        origHeightPercent: number;
        origRotationDeg: number;
      }
    | {
        kind: 'rotate-image';
        centerX: number;
        centerY: number;
        startAngleDeg: number;
        origRotationDeg: number;
      }
    | {
        kind: 'crop';
        handle: CropHandle;
        startX: number;
        startY: number;
        origCropBox: CropBoxPercent;
      };

  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeOverlay, setActiveOverlay] = useState<'text' | 'image' | null>('text');
  const [dragSession, setDragSession] = useState<DragSession | null>(null);
  const [glowColors, setGlowColors] = useState<string[]>(() => [...GLOW_COLORS]);
  const [textColors, setTextColors] = useState<string[]>(() => [...TEXT_COLORS]);
  const [colorPickerTarget, setColorPickerTarget] = useState<
    'glow' | 'image-glow' | 'text' | null
  >(null);
  const [pickerHex, setPickerHex] = useState('#22c55e');
  const [naturalMediaSize, setNaturalMediaSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [blurBrushMode, setBlurBrushMode] = useState<BlurBrushMode>('blur');
  const [blurBrushSize, setBlurBrushSize] = useState<number>(10);
  const [isPaintingBlur, setIsPaintingBlur] = useState(false);
  const [brushCursor, setBrushCursor] = useState<{
    x: number;
    y: number;
    diameterPx: number;
  } | null>(null);
  const [loadedBaseImg, setLoadedBaseImg] = useState<HTMLImageElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const blurOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const blurMaskCacheRef = useRef<HTMLCanvasElement | null>(null);
  const blurStageBaseRef = useRef<HTMLCanvasElement | null>(null);
  const blurStageBlurredRef = useRef<HTMLCanvasElement | null>(null);
  const blurStageKeyRef = useRef<string>('');
  const blurBlurredKeyRef = useRef<string>('');
  const activeBlurStrokeIdRef = useRef<string | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const isTextSelected = activeOverlay === 'text';
  const isImageSelected = activeOverlay === 'image';

  useEffect(() => {
    if (!isMoreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMoreOpen]);

  const fontMeta = getFontMeta(editState.textOverlay.fontId);
  const rtlOverlay = isRtlOverlay(
    editState.textOverlay.fontId,
    editState.textOverlay.text
  );
  const cssFilter = buildCssFilterString(editState);

  const totalRotationDeg = getTotalRotationDeg(editState);
  const hasCustomCrop = !isFullCropBox(editState.cropBox);

  // Sync live Gaussian blur overlay canvas with cached base & blurred stage canvases
  useEffect(() => {
    const outCanvas = blurOverlayCanvasRef.current;
    if (!outCanvas) return;
    if (entry.mediaType === 'video' || editState.blurStrokes.length === 0 || !loadedBaseImg) {
      const ctx = outCanvas.getContext('2d');
      ctx?.clearRect(0, 0, outCanvas.width, outCanvas.height);
      return;
    }

    const rect = previewRef.current?.getBoundingClientRect();
    const dispW = rect?.width || loadedBaseImg.naturalWidth || 500;
    const dispH = rect?.height || loadedBaseImg.naturalHeight || 500;
    const scale = Math.min(1, 900 / Math.max(dispW, dispH));
    const stageW = Math.max(1, Math.round(dispW * scale));
    const stageH = Math.max(1, Math.round(dispH * scale));

    if (outCanvas.width !== stageW || outCanvas.height !== stageH) {
      outCanvas.width = stageW;
      outCanvas.height = stageH;
    }

    const stageKey = [
      loadedBaseImg.src,
      stageW,
      stageH,
      editState.zoom,
      totalRotationDeg,
      editState.flipX ? 1 : 0,
      cssFilter,
    ].join('|');

    if (blurStageKeyRef.current !== stageKey || !blurStageBaseRef.current) {
      const base = document.createElement('canvas');
      base.width = stageW;
      base.height = stageH;
      const bCtx = base.getContext('2d');
      if (bCtx) {
        const natW = loadedBaseImg.naturalWidth || 1;
        const natH = loadedBaseImg.naturalHeight || 1;
        const fitScale = Math.min(stageW / natW, stageH / natH);
        const drawW = natW * fitScale * editState.zoom;
        const drawH = natH * fitScale * editState.zoom;
        bCtx.save();
        bCtx.fillStyle = '#000000';
        bCtx.fillRect(0, 0, stageW, stageH);
        bCtx.filter = cssFilter;
        bCtx.translate(stageW / 2, stageH / 2);
        bCtx.rotate((totalRotationDeg * Math.PI) / 180);
        if (editState.flipX) {
          bCtx.scale(-1, 1);
        }
        bCtx.drawImage(loadedBaseImg, -drawW / 2, -drawH / 2, drawW, drawH);
        bCtx.restore();
      }
      blurStageBaseRef.current = base;
      blurStageKeyRef.current = stageKey;
      blurBlurredKeyRef.current = '';
    }

    const blurKey = `${stageKey}|${editState.blurStrength}`;
    if (blurBlurredKeyRef.current !== blurKey || !blurStageBlurredRef.current) {
      blurStageBlurredRef.current = buildBlurredPhotoCanvas(
        blurStageBaseRef.current,
        editState.blurStrength
      );
      blurBlurredKeyRef.current = blurKey;
    }

    let maskCanvas = blurMaskCacheRef.current;
    if (!maskCanvas) {
      maskCanvas = document.createElement('canvas');
      blurMaskCacheRef.current = maskCanvas;
    }
    if (maskCanvas.width !== stageW || maskCanvas.height !== stageH) {
      maskCanvas.width = stageW;
      maskCanvas.height = stageH;
    }
    const maskCtx = maskCanvas.getContext('2d');
    const outCtx = outCanvas.getContext('2d');
    if (!maskCtx || !outCtx) return;

    drawBlurMask(maskCtx, stageW, stageH, editState.blurStrokes);
    maskCtx.save();
    maskCtx.globalCompositeOperation = 'source-in';
    maskCtx.drawImage(blurStageBlurredRef.current, 0, 0);
    maskCtx.restore();

    outCtx.clearRect(0, 0, stageW, stageH);
    outCtx.drawImage(maskCanvas, 0, 0);
  }, [
    entry.mediaType,
    editState.blurStrokes,
    editState.blurStrength,
    editState.zoom,
    editState.flipX,
    totalRotationDeg,
    cssFilter,
    loadedBaseImg,
  ]);

  const getNormalizedBlurPoint = (clientX: number, clientY: number) => {
    const rect = previewRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { point: { x: 0.5, y: 0.5 }, localX: 0, localY: 0, diameterPx: 40 };
    }
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const point = clampBlurPoint({
      x: localX / rect.width,
      y: localY / rect.height,
    });
    const diameterPx =
      getBlurBrushRadiusPx(blurBrushSize, rect.width, rect.height) * 2;
    return { point, localX, localY, diameterPx };
  };

  const handleBlurPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (entry.mediaType === 'video') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const { point, localX, localY, diameterPx } = getNormalizedBlurPoint(
      e.clientX,
      e.clientY
    );
    setBrushCursor({ x: localX, y: localY, diameterPx });
    const id = `blur-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeBlurStrokeIdRef.current = id;
    setIsPaintingBlur(true);
    setEditState((prev) => ({
      ...prev,
      blurStrokes: [
        ...prev.blurStrokes,
        {
          id,
          points: [point],
          sizePercent: clampBlurSize(blurBrushSize),
          mode: blurBrushMode,
        },
      ],
    }));
  };

  const handleBlurPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { point, localX, localY, diameterPx } = getNormalizedBlurPoint(
      e.clientX,
      e.clientY
    );
    setBrushCursor({ x: localX, y: localY, diameterPx });
    if (!isPaintingBlur || !activeBlurStrokeIdRef.current) return;
    const targetId = activeBlurStrokeIdRef.current;
    setEditState((prev) => {
      const last = prev.blurStrokes[prev.blurStrokes.length - 1];
      if (!last || last.id !== targetId) return prev;
      const lastPt = last.points[last.points.length - 1];
      if (lastPt && Math.hypot(point.x - lastPt.x, point.y - lastPt.y) < 0.004) {
        return prev;
      }
      const nextLast: BlurStroke = {
        ...last,
        points: [...last.points, point],
      };
      return {
        ...prev,
        blurStrokes: [...prev.blurStrokes.slice(0, -1), nextLast],
      };
    });
  };

  const handleBlurPointerUp = () => {
    setIsPaintingBlur(false);
    activeBlurStrokeIdRef.current = null;
  };

  const updateTextOverlay = (
    patch: Partial<MediaEditState['textOverlay']>
  ) => {
    setEditState((prev) => ({
      ...prev,
      textOverlay: { ...prev.textOverlay, ...patch },
    }));
  };

  const updateImageOverlay = (
    patch: Partial<NonNullable<MediaEditState['imageOverlay']>>
  ) => {
    setEditState((prev) =>
      prev.imageOverlay
        ? { ...prev, imageOverlay: { ...prev.imageOverlay, ...patch } }
        : prev
    );
  };

  const clearImageOverlay = useCallback(() => {
    setEditState((prev) => ({ ...prev, imageOverlay: null }));
    setColorPickerTarget((prev) => (prev === 'image-glow' ? null : prev));
    setActiveOverlay((prev) => (prev === 'image' ? 'text' : prev));
  }, []);

  const attachOverlayImageFromDataUrl = useCallback(async (dataUrl: string) => {
    try {
      const dims = await new Promise<{ width: number; height: number }>(
        (resolve, reject) => {
          const el = new Image();
          el.onload = () =>
            resolve({
              width: el.naturalWidth || 200,
              height: el.naturalHeight || 200,
            });
          el.onerror = () => reject(new Error('Could not decode pasted image.'));
          el.src = dataUrl;
        }
      );

      const rect = previewRef.current?.getBoundingClientRect();
      const previewAspect =
        rect && rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1;
      const initialWidthPct = clampImageWidthPercent(28);
      const naturalAspect =
        dims.width > 0 && dims.height > 0 ? dims.height / dims.width : 1;
      const initialHeightPct = clampImageHeightPercent(
        initialWidthPct * naturalAspect * previewAspect
      );

      setEditState((prev) => ({
        ...prev,
        imageOverlay: {
          dataUrl,
          xPercent: 50,
          yPercent: 50,
          widthPercent: initialWidthPct,
          heightPercent: initialHeightPct,
          rotationDeg: 0,
          naturalWidth: dims.width,
          naturalHeight: dims.height,
          hasGlow: false,
          glowColor: prev.textOverlay.glowColor || '#ffffff',
        },
      }));
      setActiveTab('text');
      setActiveOverlay('image');
      setError(null);
    } catch {
      setError('Could not load the pasted image. Try copying a PNG image again.');
    }
  }, []);

  const attachOverlayImageFile = useCallback(
    async (rawFile: File) => {
      const resolved = await resolveMediaFileMimeAsync(rawFile);
      if (!resolved.type.startsWith('image/')) {
        return false;
      }
      const dataUrl = await fileToDataUrl(resolved);
      await attachOverlayImageFromDataUrl(dataUrl);
      return true;
    },
    [attachOverlayImageFromDataUrl]
  );

  useEffect(() => {
    const onEditorPaste = async (e: ClipboardEvent) => {
      const cd = e.clipboardData;
      if (!cd) return;

      // 1) Direct clipboard image file (e.g. transparent PNG, screenshot, copied image)
      const directFile = extractMediaFileFromClipboardData(cd);
      if (directFile && directFile.type.startsWith('image/')) {
        e.preventDefault();
        e.stopPropagation();
        await attachOverlayImageFile(directFile);
        return;
      }

      // 2) Extensionless raw clipboard file blob detected via magic bytes
      if (cd.files && cd.files.length > 0) {
        const resolved = await resolveMediaFileMimeAsync(cd.files[0]);
        if (resolved.type.startsWith('image/')) {
          e.preventDefault();
          e.stopPropagation();
          await attachOverlayImageFile(resolved);
          return;
        }
      }

      // 3) Browser "Copy image" HTML (<img src="...">) or data URL text
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      const html = cd.getData('text/html') || '';
      const htmlImgSrc = extractImageSrcFromHtml(html);
      if (htmlImgSrc) {
        const decoded = dataUrlToFile(htmlImgSrc);
        if (decoded && decoded.type.startsWith('image/')) {
          e.preventDefault();
          e.stopPropagation();
          await attachOverlayImageFile(decoded);
          return;
        }
        if (/^https?:\/\//i.test(htmlImgSrc) && !isTextInput) {
          e.preventDefault();
          e.stopPropagation();
          try {
            const resp = await fetch(htmlImgSrc);
            if (!resp.ok) throw new Error('fetch failed');
            const blob = await resp.blob();
            if (blob.type.startsWith('image/')) {
              const file = new File([blob], 'pasted-overlay.png', {
                type: blob.type,
              });
              await attachOverlayImageFile(file);
            }
          } catch {
            setError(
              'Could not load copied web image directly. Save or copy the image itself and paste again.'
            );
          }
          return;
        }
      }

      if (!isTextInput) {
        const plainText = (cd.getData('text/plain') || '').trim();
        if (plainText.startsWith('data:image/')) {
          const decoded = dataUrlToFile(plainText);
          if (decoded) {
            e.preventDefault();
            e.stopPropagation();
            await attachOverlayImageFile(decoded);
          }
        }
      }
    };

    window.addEventListener('paste', onEditorPaste, true);
    return () => window.removeEventListener('paste', onEditorPaste, true);
  }, [attachOverlayImageFile]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeOverlay !== 'image' || !editState.imageOverlay) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        clearImageOverlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeOverlay, editState.imageOverlay, clearImageOverlay]);

  const handlePasteOverlayFromClipboardButton = async () => {
    setIsMoreOpen(false);
    if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            const file = buildPastedFile(blob);
            if (file) {
              await attachOverlayImageFile(file);
              return;
            }
          }
          if (item.types.includes('text/html')) {
            const htmlBlob = await item.getType('text/html');
            const htmlText = await htmlBlob.text();
            const imgSrc = extractImageSrcFromHtml(htmlText);
            if (imgSrc) {
              const decoded = dataUrlToFile(imgSrc);
              if (decoded) {
                await attachOverlayImageFile(decoded);
                return;
              }
            }
          }
        }
      } catch {
        // Fall through to helpful hint
      }
    }
    setError('Copy a transparent PNG image first, then press Ctrl+V (or ⌘+V) to paste it onto the photo.');
  };

  useEffect(() => {
    if (!dragSession) return;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = previewRef.current?.getBoundingClientRect();
      const previewW = rect?.width || 500;
      const previewH = rect?.height || 400;

      if (dragSession.kind === 'move') {
        const dxPct = ((e.clientX - dragSession.startX) / previewW) * 100;
        const dyPct = ((e.clientY - dragSession.startY) / previewH) * 100;
        updateTextOverlay({
          xPercent: clampPositionPercent(dragSession.origX + dxPct),
          yPercent: clampPositionPercent(dragSession.origY + dyPct),
        });
      } else if (dragSession.kind === 'corner') {
        const dx = e.clientX - dragSession.startX;
        const dy = e.clientY - dragSession.startY;
        const sx =
          dragSession.corner === 'tr' || dragSession.corner === 'br' ? 1 : -1;
        const sy =
          dragSession.corner === 'bl' || dragSession.corner === 'br' ? 1 : -1;
        const deltaPx = (dx * sx + dy * sy) * 0.25;
        updateTextOverlay({
          fontSize: clampFontSize(dragSession.origFontSize + deltaPx),
        });
      } else if (dragSession.kind === 'side') {
        const dxPct = ((e.clientX - dragSession.startX) / previewW) * 100;
        const deltaW = (dragSession.side === 'right' ? 1 : -1) * dxPct * 2;
        updateTextOverlay({
          boxWidthPercent: clampBoxWidth(dragSession.origWidthPercent + deltaW),
        });
      } else if (dragSession.kind === 'move-image') {
        const dxPct = ((e.clientX - dragSession.startX) / previewW) * 100;
        const dyPct = ((e.clientY - dragSession.startY) / previewH) * 100;
        updateImageOverlay({
          xPercent: clampImagePositionPercent(dragSession.origX + dxPct),
          yPercent: clampImagePositionPercent(dragSession.origY + dyPct),
        });
      } else if (dragSession.kind === 'resize-image') {
        const next = resizeImageOverlay({
          origX: dragSession.origX,
          origY: dragSession.origY,
          origWidthPct: dragSession.origWidthPercent,
          origHeightPct: dragSession.origHeightPercent,
          rotationDeg: dragSession.origRotationDeg,
          handle: dragSession.handle,
          dxPx: e.clientX - dragSession.startX,
          dyPx: e.clientY - dragSession.startY,
          previewW,
          previewH,
        });
        updateImageOverlay(next);
      } else if (dragSession.kind === 'rotate-image') {
        const currentAngleDeg =
          (Math.atan2(
            e.clientY - dragSession.centerY,
            e.clientX - dragSession.centerX
          ) *
            180) /
          Math.PI;
        updateImageOverlay({
          rotationDeg: clampImageRotationDeg(
            dragSession.origRotationDeg +
              (currentAngleDeg - dragSession.startAngleDeg)
          ),
        });
      } else if (dragSession.kind === 'crop') {
        const dxPct = ((e.clientX - dragSession.startX) / previewW) * 100;
        const dyPct = ((e.clientY - dragSession.startY) / previewH) * 100;
        const nextBox = resizeCropBox(
          dragSession.origCropBox,
          dragSession.handle,
          dxPct,
          dyPct
        );
        setEditState((prev) => ({
          ...prev,
          cropBox: nextBox,
          cropAspect: isFullCropBox(nextBox) ? 'original' : prev.cropAspect,
        }));
      }
    };

    const handlePointerUp = () => {
      setDragSession(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [dragSession]);

  const handleActivateTextTool = () => {
    setActiveTab('text');
    setActiveOverlay('text');
    if (!editState.textOverlay.text.trim()) {
      updateTextOverlay({ text: 'Your paragraph\ntext' });
    }
    setTimeout(() => {
      textInputRef.current?.focus();
      textInputRef.current?.select();
    }, 30);
  };

  const handleSave = async () => {
    setError(null);
    if (entry.mediaType === 'video') {
      onSaveVideoEdit(editState);
      return;
    }

    setIsSaving(true);
    try {
      const rect = previewRef.current?.getBoundingClientRect();
      const blob = await renderEditedImageToBlob(
        resolvedMediaUrl || entry.mediaUrl,
        editState,
        rect ? { width: rect.width, height: rect.height } : undefined
      );
      const safeSlug = entry.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'edited-memory';
      await onSavePhotoBlob(blob, `${safeSlug}-edited.jpg`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save edited memory.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const applyCustomColor = (
    target: 'glow' | 'image-glow' | 'text',
    rawColor: string
  ) => {
    const normalized = normalizeHexColor(rawColor);
    if (!normalized) return;
    if (target === 'glow') {
      setGlowColors((prev) => addCustomColorToList(prev, normalized));
      updateTextOverlay({ hasGlow: true, glowColor: normalized });
    } else if (target === 'image-glow') {
      setGlowColors((prev) => addCustomColorToList(prev, normalized));
      updateImageOverlay({ hasGlow: true, glowColor: normalized });
    } else {
      setTextColors((prev) => addCustomColorToList(prev, normalized));
      updateTextOverlay({ color: normalized });
    }
    setColorPickerTarget(null);
  };

  const textShadowStyle = (() => {
    if (editState.textOverlay.hasGlow) {
      return buildTextGlowShadow(editState.textOverlay.glowColor || '#22d3ee');
    }
    if (editState.textOverlay.hasShadow) {
      return '0 3px 10px rgba(0, 0, 0, 0.9)';
    }
    return 'none';
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Editing ${entry.title}`}
      className="fixed inset-0 z-50 bg-black flex flex-col lg:flex-row overflow-hidden select-none"
    >
      {/* Top-Left Purple Close (X) Pill */}
      <div className="fixed top-4 left-4 z-30">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Exit edit mode"
          className={`${PURPLE_PILL_CLASS} w-14 h-9`}
        >
          <X className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
        </button>
      </div>

      {/* Top-Right Glossy Blue Editor Toolbar */}
      <div className="fixed top-4 right-4 z-30 flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 max-w-[calc(100vw-5.5rem)]">
        <button
          type="button"
          onClick={() =>
            setEditState((prev) => ({ ...prev, zoom: stepZoom(prev.zoom, 0.25) }))
          }
          aria-label="Zoom in"
          className={`${BLUE_PILL_BASE} border-white/25 w-11 sm:w-12 h-9`}
        >
          <ZoomIn className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() =>
            setEditState((prev) => ({
              ...prev,
              zoom: stepZoom(prev.zoom, -0.25),
            }))
          }
          aria-label="Zoom out"
          className={`${BLUE_PILL_BASE} border-white/25 w-11 sm:w-12 h-9`}
        >
          <ZoomOut className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          aria-label="Save edited memory"
          className={`${BLUE_PILL_BASE} border-white/30 px-4 sm:px-5 h-9 text-xs sm:text-sm font-semibold disabled:opacity-60`}
        >
          {isSaving ? 'Saving...' : 'Save'}
        </button>

        <div ref={moreRef} className="relative">
          <button
            type="button"
            onClick={() => setIsMoreOpen((prev) => !prev)}
            aria-label="More edit options"
            aria-expanded={isMoreOpen}
            className={`${BLUE_PILL_BASE} border-white/25 w-9 h-9`}
          >
            <MoreVertical className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
          </button>

          {isMoreOpen && (
            <div
              role="menu"
              aria-label="Editor extra actions"
              className="absolute right-0 mt-2 w-48 rounded-2xl bg-[#181226]/95 backdrop-blur-md border border-white/15 shadow-2xl py-1.5 text-xs sm:text-sm text-white overflow-hidden"
            >
              <button
                role="menuitem"
                type="button"
                onClick={() => void handlePasteOverlayFromClipboardButton()}
                className="w-full text-left px-4 py-2.5 hover:bg-white/10 transition-colors"
              >
                Paste overlay image
              </button>
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setEditState(createInitialEditState());
                  setIsMoreOpen(false);
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-white/10 transition-colors"
              >
                Reset all edits
              </button>
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  onOpenDetailsPanel();
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-white/10 transition-colors"
              >
                Edit title & note
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('filters')}
          aria-label="Filters and light"
          aria-pressed={activeTab === 'filters'}
          className={`${BLUE_PILL_BASE} w-11 sm:w-12 h-9 ${
            activeTab === 'filters'
              ? 'border-white ring-2 ring-sky-300/60'
              : 'border-white/25'
          }`}
        >
          <Sparkles className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('blur')}
          aria-label="Blur brush"
          aria-pressed={activeTab === 'blur'}
          className={`${BLUE_PILL_BASE} w-11 sm:w-12 h-9 ${
            activeTab === 'blur'
              ? 'border-white ring-2 ring-sky-300/60'
              : 'border-white/25'
          }`}
        >
          <Paintbrush className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('crop')}
          aria-label="Crop and rotate"
          aria-pressed={activeTab === 'crop'}
          className={`${BLUE_PILL_BASE} w-11 sm:w-12 h-9 ${
            activeTab === 'crop'
              ? 'border-white ring-2 ring-sky-300/60'
              : 'border-white/25'
          }`}
        >
          <Crop className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('text')}
          aria-label="Text edit tools"
          aria-pressed={activeTab === 'text'}
          className={`${BLUE_PILL_BASE} w-11 sm:w-12 h-9 ${
            activeTab === 'text'
              ? 'border-white ring-2 ring-sky-300/60'
              : 'border-white/25'
          }`}
        >
          <Type className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
        </button>
      </div>

      {/* Left/Center Live Media Canvas Preview */}
      <div
        onPointerDown={() => setActiveOverlay(null)}
        className="flex-1 flex items-center justify-center px-4 pt-28 pb-4 sm:pt-16 lg:p-12 overflow-hidden"
      >
        <div
          ref={previewRef}
          className="relative flex items-center justify-center max-w-full max-h-[54vh] lg:max-h-[84vh]"
        >
          <div className="overflow-hidden flex items-center justify-center w-full h-full">
            <div
              style={{
                transform: `scale(${editState.zoom}) rotate(${totalRotationDeg}deg) scaleX(${
                  editState.flipX ? -1 : 1
                })`,
                filter: cssFilter,
              }}
              className={`${
                activeTab === 'crop' || dragSession?.kind === 'crop'
                  ? 'transition-none'
                  : 'transition-transform duration-150'
              } flex items-center justify-center w-full h-full`}
            >
              {entry.mediaType === 'video' ? (
                <video
                  src={resolvedMediaUrl || undefined}
                  controls={activeTab !== 'crop'}
                  playsInline
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      setNaturalMediaSize({
                        width: v.videoWidth,
                        height: v.videoHeight,
                      });
                    }
                  }}
                  className="max-h-[54vh] lg:max-h-[82vh] max-w-full object-contain"
                />
              ) : (
                <img
                  src={resolvedMediaUrl || undefined}
                  alt={entry.title}
                  draggable={false}
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  onLoad={(e) => {
                    const el = e.currentTarget;
                    if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                      setNaturalMediaSize({
                        width: el.naturalWidth,
                        height: el.naturalHeight,
                      });
                    }
                    setLoadedBaseImg(el);
                  }}
                  className="max-h-[54vh] lg:max-h-[82vh] max-w-full object-contain select-none"
                />
              )}
            </div>
          </div>

          {/* Live Gaussian blur overlay canvas */}
          {entry.mediaType !== 'video' && (
            <canvas
              ref={blurOverlayCanvasRef}
              data-testid="blur-overlay-canvas"
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 w-full h-full z-[14] ${
                editState.blurStrokes.length > 0 ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}

          {/* Interactive Blur Brush Drawing Layer + Cursor Ring */}
          {activeTab === 'blur' && entry.mediaType !== 'video' && (
            <div
              data-testid="blur-draw-layer"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={handleBlurPointerDown}
              onPointerMove={handleBlurPointerMove}
              onPointerUp={handleBlurPointerUp}
              onPointerCancel={handleBlurPointerUp}
              onPointerLeave={() => {
                setBrushCursor(null);
                handleBlurPointerUp();
              }}
              className="absolute inset-0 z-[29] touch-none cursor-none"
            >
              {brushCursor && (
                <div
                  aria-hidden="true"
                  style={{
                    left: `${brushCursor.x}px`,
                    top: `${brushCursor.y}px`,
                    width: `${brushCursor.diameterPx}px`,
                    height: `${brushCursor.diameterPx}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`pointer-events-none absolute rounded-full border-2 shadow-[0_0_0_1px_rgba(168,85,247,0.9)] ${
                    blurBrushMode === 'erase'
                      ? 'border-amber-200 bg-amber-200/15'
                      : 'border-white bg-white/10'
                  }`}
                />
              )}
            </div>
          )}

          {/* Crop dimmed outer mask (visible on crop tab always, or on other tabs when a custom crop is set) */}
          {(activeTab === 'crop' || hasCustomCrop) && (
            <>
              <div
                aria-hidden="true"
                style={{
                  left: 0,
                  right: 0,
                  top: 0,
                  height: `${editState.cropBox.y}%`,
                }}
                className="pointer-events-none absolute bg-black/60 z-[25]"
              />
              <div
                aria-hidden="true"
                style={{
                  left: 0,
                  right: 0,
                  top: `${editState.cropBox.y + editState.cropBox.height}%`,
                  bottom: 0,
                }}
                className="pointer-events-none absolute bg-black/60 z-[25]"
              />
              <div
                aria-hidden="true"
                style={{
                  left: 0,
                  width: `${editState.cropBox.x}%`,
                  top: `${editState.cropBox.y}%`,
                  height: `${editState.cropBox.height}%`,
                }}
                className="pointer-events-none absolute bg-black/60 z-[25]"
              />
              <div
                aria-hidden="true"
                style={{
                  left: `${editState.cropBox.x + editState.cropBox.width}%`,
                  right: 0,
                  top: `${editState.cropBox.y}%`,
                  height: `${editState.cropBox.height}%`,
                }}
                className="pointer-events-none absolute bg-black/60 z-[25]"
              />
            </>
          )}

          {/* Subtle active crop border when outside the Crop tab */}
          {activeTab !== 'crop' && hasCustomCrop && (
            <div
              aria-hidden="true"
              style={{
                left: `${editState.cropBox.x}%`,
                top: `${editState.cropBox.y}%`,
                width: `${editState.cropBox.width}%`,
                height: `${editState.cropBox.height}%`,
              }}
              className="pointer-events-none absolute z-[26] border border-purple-300/70"
            />
          )}

          {/* Interactive Freeform Crop Boundary with 4 Corners + 4 Edges */}
          {activeTab === 'crop' && (
            <div
              data-testid="crop-guide-box"
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragSession({
                  kind: 'crop',
                  handle: 'move',
                  startX: e.clientX,
                  startY: e.clientY,
                  origCropBox: editState.cropBox,
                });
              }}
              style={{
                left: `${editState.cropBox.x}%`,
                top: `${editState.cropBox.y}%`,
                width: `${editState.cropBox.width}%`,
                height: `${editState.cropBox.height}%`,
              }}
              className="absolute z-[30] cursor-move touch-none border-2 border-white shadow-[0_0_0_1px_rgba(168,85,247,0.95)]"
            >
              {/* Rule-of-thirds grid */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/30"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/30"
              />

              {/* 4 Corner Handles */}
              {(
                [
                  {
                    handle: 'nw' as CropHandle,
                    label: 'Crop corner top left',
                    cls: '-top-2 -left-2 cursor-nwse-resize',
                  },
                  {
                    handle: 'ne' as CropHandle,
                    label: 'Crop corner top right',
                    cls: '-top-2 -right-2 cursor-nesw-resize',
                  },
                  {
                    handle: 'sw' as CropHandle,
                    label: 'Crop corner bottom left',
                    cls: '-bottom-2 -left-2 cursor-nesw-resize',
                  },
                  {
                    handle: 'se' as CropHandle,
                    label: 'Crop corner bottom right',
                    cls: '-bottom-2 -right-2 cursor-nwse-resize',
                  },
                ] as const
              ).map(({ handle, label, cls }) => (
                <button
                  key={handle}
                  type="button"
                  aria-label={label}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragSession({
                      kind: 'crop',
                      handle,
                      startX: e.clientX,
                      startY: e.clientY,
                      origCropBox: editState.cropBox,
                    });
                  }}
                  className={`absolute ${cls} w-4 h-4 rounded-full bg-white border-2 border-purple-600 shadow-md hover:scale-110 transition-transform touch-none`}
                />
              ))}

              {/* 4 Edge Handles */}
              {(
                [
                  {
                    handle: 'n' as CropHandle,
                    label: 'Crop edge top',
                    cls: '-top-1.5 left-1/2 -translate-x-1/2 w-8 h-2.5 cursor-ns-resize',
                  },
                  {
                    handle: 's' as CropHandle,
                    label: 'Crop edge bottom',
                    cls: '-bottom-1.5 left-1/2 -translate-x-1/2 w-8 h-2.5 cursor-ns-resize',
                  },
                  {
                    handle: 'w' as CropHandle,
                    label: 'Crop edge left',
                    cls: '-left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-8 cursor-ew-resize',
                  },
                  {
                    handle: 'e' as CropHandle,
                    label: 'Crop edge right',
                    cls: '-right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-8 cursor-ew-resize',
                  },
                ] as const
              ).map(({ handle, label, cls }) => (
                <button
                  key={handle}
                  type="button"
                  aria-label={label}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDragSession({
                      kind: 'crop',
                      handle,
                      startX: e.clientX,
                      startY: e.clientY,
                      origCropBox: editState.cropBox,
                    });
                  }}
                  className={`absolute ${cls} rounded-full bg-white border-[1.5px] border-purple-600 shadow-md hover:scale-110 transition-transform touch-none`}
                />
              ))}
            </div>
          )}

          {/* Center alignment hairlines while moving text or image overlay */}
          {((dragSession?.kind === 'move' &&
            Math.abs(editState.textOverlay.xPercent - 50) < 2.5) ||
            (dragSession?.kind === 'move-image' &&
              editState.imageOverlay &&
              Math.abs(editState.imageOverlay.xPercent - 50) < 2.5)) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-purple-400/75 z-10"
            />
          )}
          {((dragSession?.kind === 'move' &&
            Math.abs(editState.textOverlay.yPercent - 50) < 2.5) ||
            (dragSession?.kind === 'move-image' &&
              editState.imageOverlay &&
              Math.abs(editState.imageOverlay.yPercent - 50) < 2.5)) && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-purple-400/75 z-10"
            />
          )}

          {/* Draggable, Free-Resizable & Rotatable Transparent Pasted Image Overlay */}
          {editState.imageOverlay && (() => {
            const ov = editState.imageOverlay;
            const ovRotation = ov.rotationDeg ?? 0;
            const getRenderedHeightPct = () => {
              if (typeof ov.heightPercent === 'number' && Number.isFinite(ov.heightPercent)) {
                return ov.heightPercent;
              }
              const rect = previewRef.current?.getBoundingClientRect();
              const previewAspect =
                rect && rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1;
              const natAspect =
                ov.naturalWidth > 0 && ov.naturalHeight > 0
                  ? ov.naturalHeight / ov.naturalWidth
                  : 1;
              return clampImageHeightPercent(ov.widthPercent * natAspect * previewAspect);
            };

            const startImageResize = (
              e: React.PointerEvent,
              handle: ImageResizeHandle
            ) => {
              e.stopPropagation();
              setActiveOverlay('image');
              setDragSession({
                kind: 'resize-image',
                handle,
                startX: e.clientX,
                startY: e.clientY,
                origX: ov.xPercent,
                origY: ov.yPercent,
                origWidthPercent: ov.widthPercent,
                origHeightPercent: getRenderedHeightPct(),
                origRotationDeg: ovRotation,
              });
            };

            const startImageRotate = (e: React.PointerEvent) => {
              e.stopPropagation();
              setActiveOverlay('image');
              const rect = previewRef.current?.getBoundingClientRect();
              if (!rect) return;
              const centerX = rect.left + (ov.xPercent / 100) * rect.width;
              const centerY = rect.top + (ov.yPercent / 100) * rect.height;
              const startAngleDeg =
                (Math.atan2(e.clientY - centerY, e.clientX - centerX) * 180) /
                Math.PI;
              setDragSession({
                kind: 'rotate-image',
                centerX,
                centerY,
                startAngleDeg,
                origRotationDeg: ovRotation,
              });
            };

            return (
              <div
                data-testid="image-guide-box"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveOverlay('image');
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setActiveOverlay('image');
                  setDragSession({
                    kind: 'move-image',
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: ov.xPercent,
                    origY: ov.yPercent,
                  });
                }}
                style={{
                  left: `${ov.xPercent}%`,
                  top: `${ov.yPercent}%`,
                  width: `${ov.widthPercent}%`,
                  height:
                    typeof ov.heightPercent === 'number' && Number.isFinite(ov.heightPercent)
                      ? `${ov.heightPercent}%`
                      : undefined,
                  transform: `translate(-50%, -50%) rotate(${ovRotation}deg)`,
                }}
                className={`absolute touch-none ${
                  activeTab === 'crop' || activeTab === 'blur'
                    ? 'pointer-events-none z-[15] border border-transparent'
                    : isImageSelected
                      ? 'cursor-move z-[21] border-[1.5px] border-purple-500'
                      : 'cursor-move z-20 border border-transparent hover:border-purple-400/50'
                }`}
              >
                <img
                  src={ov.dataUrl}
                  alt="Pasted overlay image"
                  draggable={false}
                  style={{
                    filter: ov.hasGlow
                      ? buildImageGlowFilter(ov.glowColor || '#22d3ee')
                      : 'none',
                  }}
                  className={`w-full block pointer-events-none select-none ${
                    typeof ov.heightPercent === 'number' && Number.isFinite(ov.heightPercent)
                      ? 'h-full object-fill'
                      : 'h-auto'
                  }`}
                />

                {isImageSelected && activeTab !== 'crop' && activeTab !== 'blur' && (
                  <>
                    {/* Top rotation stem + circular rotate handle */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 w-[1.5px] h-6 bg-purple-500/90"
                    />
                    <button
                      type="button"
                      aria-label="Rotate overlay image"
                      onPointerDown={startImageRotate}
                      className="absolute -top-11 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-white border-[1.5px] border-purple-500 shadow-md flex items-center justify-center text-purple-700 cursor-grab active:cursor-grabbing hover:scale-110 transition-transform"
                    >
                      <RotateCw className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                    </button>

                    {/* 4 Corner Handles (free width + height from every corner) */}
                    <button
                      type="button"
                      aria-label="Resize image top left"
                      onPointerDown={(e) => startImageResize(e, 'tl')}
                      className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nwse-resize hover:scale-110 transition-transform"
                    />
                    <button
                      type="button"
                      aria-label="Resize image top right"
                      onPointerDown={(e) => startImageResize(e, 'tr')}
                      className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nesw-resize hover:scale-110 transition-transform"
                    />
                    <button
                      type="button"
                      aria-label="Resize image bottom left"
                      onPointerDown={(e) => startImageResize(e, 'bl')}
                      className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nesw-resize hover:scale-110 transition-transform"
                    />
                    <button
                      type="button"
                      aria-label="Resize image bottom right"
                      onPointerDown={(e) => startImageResize(e, 'br')}
                      className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nwse-resize hover:scale-110 transition-transform"
                    />

                    {/* 4 Edge Handles (Top / Bottom / Left / Right independent stretching) */}
                    <button
                      type="button"
                      aria-label="Adjust image height top"
                      onPointerDown={(e) => startImageResize(e, 't')}
                      className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-7 h-2.5 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ns-resize hover:scale-110 transition-transform"
                    />
                    <button
                      type="button"
                      aria-label="Adjust image height bottom"
                      onPointerDown={(e) => startImageResize(e, 'b')}
                      className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-7 h-2.5 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ns-resize hover:scale-110 transition-transform"
                    />
                    <button
                      type="button"
                      aria-label="Adjust image width left"
                      onPointerDown={(e) => startImageResize(e, 'l')}
                      className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-7 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ew-resize hover:scale-110 transition-transform"
                    />
                    <button
                      type="button"
                      aria-label="Adjust image width right"
                      onPointerDown={(e) => startImageResize(e, 'r')}
                      className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-7 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ew-resize hover:scale-110 transition-transform"
                    />
                  </>
                )}
              </div>
            );
          })()}

          {/* Draggable & Resizable Text Overlay with Purple Bounding Guide Box */}
          {editState.textOverlay.text.trim() && (
            <div
              data-testid="text-guide-box"
              onClick={(e) => {
                e.stopPropagation();
                setActiveOverlay('text');
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                setActiveOverlay('text');
                setDragSession({
                  kind: 'move',
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: editState.textOverlay.xPercent,
                  origY: editState.textOverlay.yPercent,
                });
              }}
              style={{
                left: `${editState.textOverlay.xPercent}%`,
                top: `${editState.textOverlay.yPercent}%`,
                width: `${editState.textOverlay.boxWidthPercent}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className={`absolute touch-none ${
                activeTab === 'crop' || activeTab === 'blur'
                  ? 'pointer-events-none z-[15] border border-transparent'
                  : isTextSelected
                    ? 'cursor-move z-[21] border-[1.5px] border-purple-500'
                    : 'cursor-move z-20 border border-transparent hover:border-purple-400/50'
              }`}
            >
              {/* Text content */}
              <div
                dir={rtlOverlay ? 'rtl' : 'ltr'}
                style={{
                  fontFamily: fontMeta.cssFamily,
                  fontWeight: editState.textOverlay.isBold ? 700 : 500,
                  color: editState.textOverlay.color,
                  textShadow: textShadowStyle,
                  fontSize: `${Math.round(editState.textOverlay.fontSize * 0.85)}px`,
                  lineHeight: rtlOverlay ? 1.85 : 1.25,
                  letterSpacing: rtlOverlay ? 'normal' : undefined,
                }}
                className={`px-3.5 py-2 text-center whitespace-pre-wrap break-words rounded-xl ${
                  editState.textOverlay.hasBackground
                    ? 'bg-[#0f0a1a]/75 backdrop-blur-xs'
                    : ''
                }`}
              >
                {editState.textOverlay.text}
              </div>

              {/* 4 Corner Circle Resize Handles + 2 Side Vertical Pill Handles */}
              {isTextSelected && activeTab !== 'crop' && activeTab !== 'blur' && (
                <>
                  <button
                    type="button"
                    aria-label="Resize text top left"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner',
                        corner: 'tl',
                        startX: e.clientX,
                        startY: e.clientY,
                        origFontSize: editState.textOverlay.fontSize,
                      });
                    }}
                    className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nwse-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Resize text top right"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner',
                        corner: 'tr',
                        startX: e.clientX,
                        startY: e.clientY,
                        origFontSize: editState.textOverlay.fontSize,
                      });
                    }}
                    className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nesw-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Resize text bottom left"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner',
                        corner: 'bl',
                        startX: e.clientX,
                        startY: e.clientY,
                        origFontSize: editState.textOverlay.fontSize,
                      });
                    }}
                    className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nesw-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Resize text bottom right"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner',
                        corner: 'br',
                        startX: e.clientX,
                        startY: e.clientY,
                        origFontSize: editState.textOverlay.fontSize,
                      });
                    }}
                    className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nwse-resize hover:scale-110 transition-transform"
                  />

                  <button
                    type="button"
                    aria-label="Adjust text width left"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'side',
                        side: 'left',
                        startX: e.clientX,
                        origWidthPercent: editState.textOverlay.boxWidthPercent,
                      });
                    }}
                    className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-6 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ew-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Adjust text width right"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'side',
                        side: 'right',
                        startX: e.clientX,
                        origWidthPercent: editState.textOverlay.boxWidthPercent,
                      });
                    }}
                    className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-6 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ew-resize hover:scale-110 transition-transform"
                  />
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Glossy Tool Panel */}
      <aside className="w-full lg:w-[350px] xl:w-[390px] shrink-0 bg-[#100e17] border-t lg:border-t-0 lg:border-l border-white/10 px-5 pt-5 lg:pt-20 pb-6 overflow-y-auto max-h-[45vh] lg:max-h-screen">
        {error && (
          <p
            role="alert"
            className="mb-4 text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2"
          >
            {error}
          </p>
        )}

        {activeTab === 'text' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-purple-100/90">
                Text Edit
              </h2>
              <span className="text-[11px] text-purple-200/60 tabular-nums">
                {Math.round(editState.zoom * 100)}% zoom
              </span>
            </div>

            <div className="flex flex-col items-start gap-2.5">
              <button
                type="button"
                onClick={handleActivateTextTool}
                className={`${BLUE_PILL_BASE} border-white/25 px-5 h-10 gap-2.5 text-sm font-medium min-w-[140px] justify-start`}
              >
                <Type className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Text</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateTextOverlay({
                    fontId: cycleFont(editState.textOverlay.fontId),
                  })
                }
                className={`${BLUE_PILL_BASE} border-white/25 px-5 h-10 gap-2.5 text-sm font-medium min-w-[175px] justify-start`}
              >
                <ALargeSmall className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Font Change</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateTextOverlay({
                    hasShadow: !editState.textOverlay.hasShadow,
                  })
                }
                aria-pressed={editState.textOverlay.hasShadow}
                className={`${BLUE_PILL_BASE} px-5 h-10 gap-2.5 text-sm font-medium min-w-[175px] justify-start ${
                  editState.textOverlay.hasShadow
                    ? 'border-white ring-2 ring-sky-300/60'
                    : 'border-white/25'
                }`}
              >
                <Type className="w-4 h-4 shrink-0 drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)]" aria-hidden="true" />
                <span>Shadow Text</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateTextOverlay({ isBold: !editState.textOverlay.isBold })
                }
                aria-pressed={editState.textOverlay.isBold}
                className={`${BLUE_PILL_BASE} px-5 h-10 gap-2.5 text-sm font-medium min-w-[155px] justify-start ${
                  editState.textOverlay.isBold
                    ? 'border-white ring-2 ring-sky-300/60'
                    : 'border-white/25'
                }`}
              >
                <Bold className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Bold Text</span>
              </button>

              {/* Glow Text Pill + Inline Glow Color Swatches + Plus (+) Button */}
              <div className="w-full space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateTextOverlay({ hasGlow: !editState.textOverlay.hasGlow })
                    }
                    aria-pressed={editState.textOverlay.hasGlow}
                    className={`${BLUE_PILL_BASE} px-4 h-10 gap-2 text-sm font-medium shrink-0 justify-start ${
                      editState.textOverlay.hasGlow
                        ? 'border-white ring-2 ring-sky-300/60'
                        : 'border-white/25'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Glow Text</span>
                  </button>

                  <div
                    role="group"
                    aria-label="Glow color swatches"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {glowColors.map((hex) => {
                      const isActiveGlow =
                        editState.textOverlay.hasGlow &&
                        editState.textOverlay.glowColor.toLowerCase() ===
                          hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            updateTextOverlay({ hasGlow: true, glowColor: hex })
                          }
                          aria-label={`Glow color ${hex}`}
                          aria-pressed={isActiveGlow}
                          style={{ backgroundColor: hex }}
                          className={`w-5 h-5 rounded-full border flex items-center justify-center transition-transform hover:scale-110 ${
                            isActiveGlow
                              ? 'border-white ring-2 ring-sky-300 scale-110'
                              : 'border-white/30'
                          }`}
                        >
                          {isActiveGlow && (
                            <Check
                              className={`w-3 h-3 ${
                                hex === '#ffffff' || hex === '#fde047' || hex === '#22d3ee'
                                  ? 'text-slate-900'
                                  : 'text-white'
                              }`}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        setPickerHex(editState.textOverlay.glowColor || '#22c55e');
                        setColorPickerTarget((prev) =>
                          prev === 'glow' ? null : 'glow'
                        );
                      }}
                      aria-label="Add custom glow color"
                      aria-expanded={colorPickerTarget === 'glow'}
                      className={`${BLUE_PILL_BASE} border-white/30 w-7 h-7`}
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {colorPickerTarget === 'glow' && (
                  <div
                    role="region"
                    aria-label="Custom glow color picker"
                    className="rounded-xl bg-[#191426] border border-white/15 p-3 space-y-2.5 shadow-xl"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-purple-100/90">
                        Pick glow color
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="Custom glow color input"
                          value={pickerHex}
                          onChange={(e) => setPickerHex(e.target.value)}
                          className="w-8 h-7 rounded cursor-pointer bg-transparent border-0"
                        />
                        <button
                          type="button"
                          onClick={() => applyCustomColor('glow', pickerHex)}
                          className="px-3 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                        >
                          Add Glow
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {EXTRA_COLOR_SUGGESTIONS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => applyCustomColor('glow', hex)}
                          aria-label={`Quick add glow color ${hex}`}
                          style={{ backgroundColor: hex }}
                          className="w-5 h-5 rounded-full border border-white/30 hover:scale-110 transition-transform"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="w-full space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateTextOverlay({
                        hasBackground: !editState.textOverlay.hasBackground,
                      })
                    }
                    aria-pressed={editState.textOverlay.hasBackground}
                    className={`${BLUE_PILL_BASE} px-4 h-10 gap-2 text-xs sm:text-sm font-medium whitespace-nowrap justify-start ${
                      editState.imageOverlay ? '' : 'min-w-[195px]'
                    } ${
                      editState.textOverlay.hasBackground
                        ? 'border-white ring-2 ring-sky-300/60'
                        : 'border-white/25'
                    }`}
                  >
                    <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Text Background</span>
                  </button>

                  {editState.imageOverlay && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveOverlay('image');
                        updateImageOverlay({
                          hasGlow: !editState.imageOverlay!.hasGlow,
                        });
                      }}
                      aria-pressed={editState.imageOverlay.hasGlow}
                      className={`${BLUE_PILL_BASE} px-4 h-10 gap-2 text-xs sm:text-sm font-medium whitespace-nowrap justify-start ${
                        editState.imageOverlay.hasGlow
                          ? 'border-white ring-2 ring-sky-300/60'
                          : 'border-white/25'
                      }`}
                    >
                      <span className="relative inline-flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4" aria-hidden="true" />
                        <Sparkles
                          className="w-2.5 h-2.5 absolute -top-1 -right-1 text-white"
                          aria-hidden="true"
                        />
                      </span>
                      <span>Glow Image</span>
                    </button>
                  )}
                </div>

                {editState.imageOverlay && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-purple-200/75">
                    <span className="tabular-nums">
                      PNG: {Math.round(editState.imageOverlay.widthPercent)}% ×{' '}
                      {Math.round(
                        editState.imageOverlay.heightPercent ??
                          editState.imageOverlay.widthPercent
                      )}
                      %
                      {(editState.imageOverlay.rotationDeg ?? 0) !== 0
                        ? ` · ${editState.imageOverlay.rotationDeg}°`
                        : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {(editState.imageOverlay.rotationDeg ?? 0) !== 0 && (
                        <button
                          type="button"
                          onClick={() => updateImageOverlay({ rotationDeg: 0 })}
                          className="text-purple-200/85 hover:text-white underline underline-offset-2"
                        >
                          Reset angle
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveOverlay('image');
                          updateImageOverlay({
                            xPercent: 50,
                            yPercent: 50,
                            widthPercent: 100,
                            heightPercent: 100,
                            rotationDeg: 0,
                          });
                        }}
                        className="text-sky-300 hover:text-sky-200 underline underline-offset-2"
                      >
                        Fit photo
                      </button>
                    </div>
                  </div>
                )}

                {editState.imageOverlay && editState.imageOverlay.hasGlow && (
                  <div className="space-y-2 pt-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-purple-200/75">
                        Image glow color
                      </span>
                      <div
                        role="group"
                        aria-label="Image glow color swatches"
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        {glowColors.map((hex) => {
                          const isActiveImgGlow =
                            editState.imageOverlay!.glowColor.toLowerCase() ===
                            hex.toLowerCase();
                          return (
                            <button
                              key={hex}
                              type="button"
                              onClick={() =>
                                updateImageOverlay({
                                  hasGlow: true,
                                  glowColor: hex,
                                })
                              }
                              aria-label={`Image glow color ${hex}`}
                              aria-pressed={isActiveImgGlow}
                              style={{ backgroundColor: hex }}
                              className={`w-5 h-5 rounded-full border flex items-center justify-center transition-transform hover:scale-110 ${
                                isActiveImgGlow
                                  ? 'border-white ring-2 ring-sky-300 scale-110'
                                  : 'border-white/30'
                              }`}
                            >
                              {isActiveImgGlow && (
                                <Check
                                  className={`w-3 h-3 ${
                                    hex === '#ffffff' ||
                                    hex === '#fde047' ||
                                    hex === '#22d3ee'
                                      ? 'text-slate-900'
                                      : 'text-white'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => {
                            setPickerHex(
                              editState.imageOverlay!.glowColor || '#22c55e'
                            );
                            setColorPickerTarget((prev) =>
                              prev === 'image-glow' ? null : 'image-glow'
                            );
                          }}
                          aria-label="Add custom image glow color"
                          aria-expanded={colorPickerTarget === 'image-glow'}
                          className={`${BLUE_PILL_BASE} border-white/30 w-6 h-6`}
                        >
                          <Plus className="w-3 h-3 stroke-[2.5]" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {colorPickerTarget === 'image-glow' && (
                      <div
                        role="region"
                        aria-label="Custom image glow color picker"
                        className="rounded-xl bg-[#191426] border border-white/15 p-3 space-y-2.5 shadow-xl"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-purple-100/90">
                            Pick image glow
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              aria-label="Custom image glow color input"
                              value={pickerHex}
                              onChange={(e) => setPickerHex(e.target.value)}
                              className="w-8 h-7 rounded cursor-pointer bg-transparent border-0"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                applyCustomColor('image-glow', pickerHex)
                              }
                              className="px-3 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                            >
                              Add Glow
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {EXTRA_COLOR_SUGGESTIONS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => applyCustomColor('image-glow', hex)}
                              aria-label={`Quick add image glow color ${hex}`}
                              style={{ backgroundColor: hex }}
                              className="w-5 h-5 rounded-full border border-white/30 hover:scale-110 transition-transform"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Live Overlay Input, Font Picker & Color Controls */}
            <div className="pt-3 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-purple-200/70">
                <div className="flex items-center gap-1.5 min-w-0">
                  <label htmlFor="editor-font-select" className="shrink-0">
                    Font:
                  </label>
                  <select
                    id="editor-font-select"
                    aria-label="Select text font"
                    value={editState.textOverlay.fontId}
                    onChange={(e) =>
                      updateTextOverlay({
                        fontId: e.target.value as EditorFontId,
                      })
                    }
                    className="bg-transparent text-purple-100 font-medium focus:outline-none focus:ring-1 focus:ring-blue-400 rounded px-1 py-0.5 cursor-pointer truncate max-w-[160px]"
                  >
                    {EDITOR_FONTS.map((font) => (
                      <option
                        key={font.id}
                        value={font.id}
                        className="bg-[#181226] text-white"
                      >
                        {font.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {editState.imageOverlay && (
                    <button
                      type="button"
                      onClick={clearImageOverlay}
                      className="text-sky-300 hover:text-sky-200 underline underline-offset-2 shrink-0"
                    >
                      Clear image
                    </button>
                  )}
                  {editState.textOverlay.text.trim() && (
                    <button
                      type="button"
                      onClick={() => updateTextOverlay({ text: '' })}
                      className="text-rose-300 hover:text-rose-200 underline underline-offset-2 shrink-0"
                    >
                      Clear text
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="editor-overlay-text" className="sr-only">
                  Overlay text
                </label>
                <textarea
                  ref={textInputRef}
                  id="editor-overlay-text"
                  rows={2}
                  maxLength={140}
                  dir={rtlOverlay ? 'rtl' : 'ltr'}
                  style={{
                    fontFamily:
                      editState.textOverlay.fontId === 'jameel-urdu'
                        ? fontMeta.cssFamily
                        : undefined,
                  }}
                  value={editState.textOverlay.text}
                  onChange={(e) => {
                    setActiveOverlay('text');
                    updateTextOverlay({ text: e.target.value });
                  }}
                  placeholder={
                    editState.textOverlay.fontId === 'jameel-urdu'
                      ? 'یہاں اردو متن لکھیں...'
                      : 'Type text to place on media...'
                  }
                  className="w-full p-3 rounded-xl bg-[#1a1528] border border-white/15 text-sm text-white placeholder:text-purple-200/45 focus:outline-none focus:border-blue-400 resize-none"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs text-purple-200/70 tabular-nums">
                  <label htmlFor="editor-text-size">Text size</label>
                  <span>{editState.textOverlay.fontSize}px</span>
                </div>
                <input
                  id="editor-text-size"
                  type="range"
                  min={14}
                  max={96}
                  value={editState.textOverlay.fontSize}
                  onChange={(e) => {
                    setActiveOverlay('text');
                    updateTextOverlay({
                      fontSize: clampFontSize(Number(e.target.value)),
                    });
                  }}
                  className="w-full accent-purple-500"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-purple-200/70 shrink-0">
                    Color
                  </span>
                  <div
                    role="group"
                    aria-label="Text color swatches"
                    className="flex flex-wrap items-center justify-end gap-2"
                  >
                    {textColors.map((hex) => {
                      const active =
                        editState.textOverlay.color.toLowerCase() ===
                        hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateTextOverlay({ color: hex })}
                          aria-label={`Text color ${hex}`}
                          aria-pressed={active}
                          style={{ backgroundColor: hex }}
                          className={`w-6 h-6 rounded-full border flex items-center justify-center transition-transform hover:scale-110 ${
                            active
                              ? 'border-white ring-2 ring-blue-400'
                              : 'border-white/30'
                          }`}
                        >
                          {active && (
                            <Check
                              className={`w-3.5 h-3.5 ${
                                hex === '#ffffff' || hex === '#fde047' || hex === '#22d3ee'
                                  ? 'text-slate-900'
                                  : 'text-white'
                              }`}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        setPickerHex(editState.textOverlay.color || '#f97316');
                        setColorPickerTarget((prev) =>
                          prev === 'text' ? null : 'text'
                        );
                      }}
                      aria-label="Add custom text color"
                      aria-expanded={colorPickerTarget === 'text'}
                      className={`${BLUE_PILL_BASE} border-white/30 w-7 h-7`}
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {colorPickerTarget === 'text' && (
                  <div
                    role="region"
                    aria-label="Custom text color picker"
                    className="rounded-xl bg-[#191426] border border-white/15 p-3 space-y-2.5 shadow-xl"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-purple-100/90">
                        Pick text color
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label="Custom text color input"
                          value={pickerHex}
                          onChange={(e) => setPickerHex(e.target.value)}
                          className="w-8 h-7 rounded cursor-pointer bg-transparent border-0"
                        />
                        <button
                          type="button"
                          onClick={() => applyCustomColor('text', pickerHex)}
                          className="px-3 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                        >
                          Add Color
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {EXTRA_COLOR_SUGGESTIONS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => applyCustomColor('text', hex)}
                          aria-label={`Quick add text color ${hex}`}
                          style={{ backgroundColor: hex }}
                          className="w-5 h-5 rounded-full border border-white/30 hover:scale-110 transition-transform"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'filters' && (
          <div className="space-y-5">
            <h2 className="text-sm font-semibold text-purple-100/90">
              Filters & Light
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              {FILTER_PRESETS.map((preset) => {
                const active = editState.filterPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setEditState((prev) => ({
                        ...prev,
                        filterPreset: preset.id,
                      }))
                    }
                    aria-pressed={active}
                    className={`${BLUE_PILL_BASE} h-10 px-3 text-xs font-semibold ${
                      active
                        ? 'border-white ring-2 ring-sky-300/60'
                        : 'border-white/25 opacity-85'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-purple-100/80 tabular-nums">
                  <label htmlFor="editor-brightness">Brightness</label>
                  <span>{editState.brightness}%</span>
                </div>
                <input
                  id="editor-brightness"
                  type="range"
                  min={50}
                  max={150}
                  value={editState.brightness}
                  onChange={(e) =>
                    setEditState((prev) => ({
                      ...prev,
                      brightness: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-blue-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs text-purple-100/80 tabular-nums">
                  <label htmlFor="editor-contrast">Contrast</label>
                  <span>{editState.contrast}%</span>
                </div>
                <input
                  id="editor-contrast"
                  type="range"
                  min={50}
                  max={150}
                  value={editState.contrast}
                  onChange={(e) =>
                    setEditState((prev) => ({
                      ...prev,
                      contrast: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-blue-500"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'crop' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-purple-100/90">
                Crop & Rotate
              </h2>
              <span className="text-[11px] text-purple-200/60 tabular-nums">
                {Math.round(editState.cropBox.width)}% × {Math.round(editState.cropBox.height)}%
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setEditState((prev) => ({
                    ...prev,
                    rotationDeg: rotateNext90(prev.rotationDeg),
                  }))
                }
                className={`${BLUE_PILL_BASE} border-white/25 px-4 h-10 gap-2 text-xs font-semibold`}
              >
                <RotateCw className="w-4 h-4" aria-hidden="true" />
                <span>Rotate 90°</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setEditState((prev) => ({ ...prev, flipX: !prev.flipX }))
                }
                aria-pressed={editState.flipX}
                className={`${BLUE_PILL_BASE} px-4 h-10 gap-2 text-xs font-semibold ${
                  editState.flipX
                    ? 'border-white ring-2 ring-sky-300/60'
                    : 'border-white/25'
                }`}
              >
                <FlipHorizontal className="w-4 h-4" aria-hidden="true" />
                <span>Flip</span>
              </button>
            </div>

            {/* Smooth Custom Rotation Angle Control */}
            <div className="space-y-2.5 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label
                  htmlFor="editor-fine-rotation"
                  className="font-semibold text-purple-200/85"
                >
                  Rotate angle
                </label>
                <div className="flex items-center gap-2 tabular-nums">
                  {editState.fineRotationDeg !== 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditState((prev) => ({
                          ...prev,
                          fineRotationDeg: 0,
                        }))
                      }
                      className="text-sky-300 hover:text-sky-200 underline underline-offset-2 text-[11px]"
                    >
                      Reset
                    </button>
                  )}
                  <span
                    data-testid="fine-rotation-value"
                    className="min-w-[44px] text-right font-semibold text-white"
                  >
                    {editState.fineRotationDeg > 0
                      ? `+${editState.fineRotationDeg}°`
                      : `${editState.fineRotationDeg}°`}
                  </span>
                </div>
              </div>

              <input
                id="editor-fine-rotation"
                type="range"
                min={-180}
                max={180}
                step={1}
                aria-label="Rotate angle"
                value={editState.fineRotationDeg}
                onChange={(e) =>
                  setEditState((prev) => ({
                    ...prev,
                    fineRotationDeg: clampFineRotation(Number(e.target.value)),
                  }))
                }
                className="w-full accent-blue-500 cursor-pointer"
              />

              <div className="grid grid-cols-5 gap-1.5">
                {[-15, -1, 0, 1, 15].map((nudge) => {
                  const isReset = nudge === 0;
                  return (
                    <button
                      key={nudge}
                      type="button"
                      onClick={() =>
                        setEditState((prev) => ({
                          ...prev,
                          fineRotationDeg: isReset
                            ? 0
                            : clampFineRotation(prev.fineRotationDeg + nudge),
                        }))
                      }
                      aria-label={
                        isReset
                          ? 'Reset angle to 0 degrees'
                          : `Rotate angle by ${nudge > 0 ? `+${nudge}` : nudge} degrees`
                      }
                      className="h-8 rounded-full bg-white/10 hover:bg-blue-600/80 border border-white/15 text-[11px] font-semibold text-purple-50 transition-colors tabular-nums"
                    >
                      {isReset ? '0°' : nudge > 0 ? `+${nudge}°` : `${nudge}°`}
                    </button>
                  );
                })}
              </div>

              {editState.rotationDeg !== 0 && (
                <p className="text-[11px] text-purple-200/55 tabular-nums">
                  Total rotation: {totalRotationDeg}°
                </p>
              )}
            </div>

            {/* Freeform Crop Controls */}
            <div className="space-y-2.5 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-purple-200/85">
                  Aspect Ratio
                </span>
                {hasCustomCrop && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditState((prev) => ({
                        ...prev,
                        cropAspect: 'original',
                        cropBox: { ...FULL_CROP_BOX },
                      }))
                    }
                    className="text-[11px] text-sky-300 hover:text-sky-200 underline underline-offset-2"
                  >
                    Reset crop
                  </button>
                )}
              </div>

              <p className="text-[11px] text-purple-200/60 leading-snug">
                Drag corners, edges, or the box on the image to crop freely.
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                {CROP_ASPECTS.map((aspect) => {
                  const active = editState.cropAspect === aspect.id;
                  return (
                    <button
                      key={aspect.id}
                      type="button"
                      onClick={() => {
                        const rect = previewRef.current?.getBoundingClientRect();
                        const refW =
                          naturalMediaSize?.width || rect?.width || 4;
                        const refH =
                          naturalMediaSize?.height || rect?.height || 3;
                        const nextBox = computeCropBoxForAspect(
                          refW,
                          refH,
                          aspect.id
                        );
                        setEditState((prev) => ({
                          ...prev,
                          cropAspect: aspect.id,
                          cropBox: nextBox,
                        }));
                      }}
                      aria-pressed={active}
                      className={`${BLUE_PILL_BASE} h-10 px-3 text-xs font-semibold ${
                        active
                          ? 'border-white ring-2 ring-sky-300/60'
                          : 'border-white/25 opacity-85'
                      }`}
                    >
                      {aspect.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'blur' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-purple-100/90">
                Blur Brush
              </h2>
              <span
                data-testid="blur-stroke-count"
                className="text-[11px] text-purple-200/60 tabular-nums"
              >
                {editState.blurStrokes.length}{' '}
                {editState.blurStrokes.length === 1 ? 'stroke' : 'strokes'}
              </span>
            </div>

            {entry.mediaType === 'video' ? (
              <p className="text-xs text-purple-200/70 bg-white/5 border border-white/10 rounded-xl px-3 py-2.5">
                Blur brush works on photos. Open a photo to paint blur areas.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBlurBrushMode('blur')}
                    aria-pressed={blurBrushMode === 'blur'}
                    className={`${BLUE_PILL_BASE} px-4 h-10 gap-2 text-xs font-semibold ${
                      blurBrushMode === 'blur'
                        ? 'border-white ring-2 ring-sky-300/60'
                        : 'border-white/25 opacity-85'
                    }`}
                  >
                    <Paintbrush className="w-4 h-4" aria-hidden="true" />
                    <span>Brush</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBlurBrushMode('erase')}
                    aria-pressed={blurBrushMode === 'erase'}
                    className={`${BLUE_PILL_BASE} px-4 h-10 gap-2 text-xs font-semibold ${
                      blurBrushMode === 'erase'
                        ? 'border-white ring-2 ring-sky-300/60'
                        : 'border-white/25 opacity-85'
                    }`}
                  >
                    <Eraser className="w-4 h-4" aria-hidden="true" />
                    <span>Erase</span>
                  </button>
                </div>

                <div className="space-y-4 pt-3 border-t border-white/10">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-purple-100/85 tabular-nums">
                      <label htmlFor="editor-blur-size">Brush size</label>
                      <span>{blurBrushSize}%</span>
                    </div>
                    <input
                      id="editor-blur-size"
                      type="range"
                      min={2}
                      max={30}
                      step={1}
                      value={blurBrushSize}
                      onChange={(e) =>
                        setBlurBrushSize(clampBlurSize(Number(e.target.value)))
                      }
                      className="w-full accent-blue-500 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-purple-100/85 tabular-nums">
                      <label htmlFor="editor-blur-quality">Blur quality</label>
                      <span
                        data-testid="blur-quality-value"
                        className="font-semibold text-white"
                      >
                        {editState.blurStrength}px
                      </span>
                    </div>
                    <input
                      id="editor-blur-quality"
                      type="range"
                      min={4}
                      max={48}
                      step={1}
                      aria-label="Blur quality"
                      value={editState.blurStrength}
                      onChange={(e) =>
                        setEditState((prev) => ({
                          ...prev,
                          blurStrength: clampBlurStrength(Number(e.target.value)),
                        }))
                      }
                      className="w-full accent-purple-500 cursor-pointer"
                    />

                    <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                      {BLUR_QUALITY_PRESETS.map((preset) => {
                        const active = editState.blurStrength === preset.value;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              setEditState((prev) => ({
                                ...prev,
                                blurStrength: preset.value,
                              }))
                            }
                            aria-pressed={active}
                            className={`h-8 rounded-full border text-[11px] font-semibold transition-colors ${
                              active
                                ? 'bg-blue-600 border-white text-white shadow'
                                : 'bg-white/10 hover:bg-blue-600/70 border-white/15 text-purple-50'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    disabled={editState.blurStrokes.length === 0}
                    onClick={() =>
                      setEditState((prev) => ({
                        ...prev,
                        blurStrokes: prev.blurStrokes.slice(0, -1),
                      }))
                    }
                    className={`${BLUE_PILL_BASE} border-white/25 px-4 h-9 gap-1.5 text-xs font-semibold disabled:opacity-40 disabled:pointer-events-none`}
                  >
                    <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Undo</span>
                  </button>

                  <button
                    type="button"
                    disabled={editState.blurStrokes.length === 0}
                    onClick={() =>
                      setEditState((prev) => ({ ...prev, blurStrokes: [] }))
                    }
                    className="h-9 px-4 rounded-full border border-rose-400/35 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200 transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  >
                    Clear blur
                  </button>
                </div>

                <p className="text-[11px] text-purple-200/60 leading-snug">
                  Paint over any area on the photo to blur it. Adjust Blur quality to make it stronger or softer anytime.
                </p>
              </>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
