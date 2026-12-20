import {
  ALargeSmall,
  Bold,
  Check,
  Copy,
  Crop,
  FlipHorizontal,
  Image as ImageIcon,
  MoreVertical,
  Plus,
  RotateCw,
  Sparkles,
  Type,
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
  createInitialEditState,
  CROP_ASPECTS,
  cycleFont,
  EDITOR_FONTS,
  EXTRA_COLOR_SUGGESTIONS,
  FILTER_PRESETS,
  getFontMeta,
  GLOW_COLORS,
  hexToRgba,
  isRtlOverlay,
  normalizeHexColor,
  rotateNext90,
  stepZoom,
  TEXT_COLORS,
  wrapTextLines,
  type EditorFontId,
  type EditorTab,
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

  const { sx, sy, sw, sh } = computeCropRect(
    img.naturalWidth,
    img.naturalHeight,
    edit.cropAspect
  );

  const isQuarterTurn = edit.rotationDeg === 90 || edit.rotationDeg === 270;
  const targetW = isQuarterTurn ? sh : sw;
  const targetH = isQuarterTurn ? sw : sh;

  // Cap max output dimension at 2400px to keep file size reasonable
  const maxDim = 2400;
  const scale = Math.min(1, maxDim / Math.max(targetW, targetH));
  const outW = Math.max(1, Math.round(targetW * scale));
  const outH = Math.max(1, Math.round(targetH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas rendering context unavailable.');
  }

  ctx.save();
  ctx.filter = buildCssFilterString(edit);
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((edit.rotationDeg * Math.PI) / 180);
  if (edit.flipX) {
    ctx.scale(-1, 1);
  }
  const drawW = sw * scale;
  const drawH = sh * scale;
  ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  // Render pasted transparent image overlay 1:1 with preview
  if (edit.imageOverlay?.dataUrl) {
    const overlayImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load pasted overlay image.'));
      el.src = edit.imageOverlay!.dataUrl;
    });

    const rect = computeExportImageOverlayRect({
      xPercent: edit.imageOverlay.xPercent,
      yPercent: edit.imageOverlay.yPercent,
      widthPercent: edit.imageOverlay.widthPercent,
      naturalWidth: overlayImg.naturalWidth || edit.imageOverlay.naturalWidth,
      naturalHeight: overlayImg.naturalHeight || edit.imageOverlay.naturalHeight,
      outW,
      outH,
    });

    ctx.save();
    if (edit.imageOverlay.hasGlow) {
      const glowHex = edit.imageOverlay.glowColor || '#22d3ee';
      const refW = previewSize?.width && previewSize.width > 0 ? previewSize.width : 560;
      const refH = previewSize?.height && previewSize.height > 0 ? previewSize.height : 560;
      const displayScale = Math.min(outW / refW, outH / refH);
      // Two soft shadow passes match CSS drop-shadow silhouette glow cleanly
      ctx.shadowColor = hexToRgba(glowHex, 0.78);
      ctx.shadowBlur = Math.max(8, Math.round(22 * displayScale));
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.drawImage(overlayImg, rect.x, rect.y, rect.width, rect.height);

      ctx.shadowColor = hexToRgba(glowHex, 0.95);
      ctx.shadowBlur = Math.max(4, Math.round(10 * displayScale));
      ctx.drawImage(overlayImg, rect.x, rect.y, rect.width, rect.height);
    } else {
      ctx.drawImage(overlayImg, rect.x, rect.y, rect.width, rect.height);
    }
    ctx.restore();
  }

  // Render Text Overlay 1:1 with the live editor preview box
  const overlayText = edit.textOverlay.text.trim();
  if (overlayText) {
    const fontMeta = getFontMeta(edit.textOverlay.fontId);
    const rtl = isRtlOverlay(edit.textOverlay.fontId, overlayText);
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
      outW,
      outH,
      previewWidth: previewSize?.width,
      previewHeight: previewSize?.height,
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
    const maxCx = Math.max(minCx, outW - boxW / 2 - 2 * displayScale);
    const cx = Math.min(maxCx, Math.max(minCx, rawCx));

    const minCy = boxH / 2 + 2 * displayScale;
    const maxCy = Math.max(minCy, outH - boxH / 2 - 2 * displayScale);
    const cy = Math.min(maxCy, Math.max(minCy, rawCy));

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
  const [editState, setEditState] = useState<MediaEditState>(() =>
    entry.mediaType === 'video' && initialVideoEdit
      ? initialVideoEdit
      : createInitialEditState()
  );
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
        kind: 'corner-image';
        corner: 'tl' | 'tr' | 'bl' | 'br';
        startX: number;
        startY: number;
        origWidthPercent: number;
      }
    | {
        kind: 'side-image';
        side: 'left' | 'right';
        startX: number;
        origWidthPercent: number;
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
  const previewRef = useRef<HTMLDivElement | null>(null);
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

  const activeCropRatio =
    CROP_ASPECTS.find((a) => a.id === editState.cropAspect)?.ratio ?? null;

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

      setEditState((prev) => ({
        ...prev,
        imageOverlay: {
          dataUrl,
          xPercent: 50,
          yPercent: 50,
          widthPercent: clampImageWidthPercent(20),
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
          xPercent: clampPositionPercent(dragSession.origX + dxPct),
          yPercent: clampPositionPercent(dragSession.origY + dyPct),
        });
      } else if (dragSession.kind === 'corner-image') {
        const dxPct = ((e.clientX - dragSession.startX) / previewW) * 100;
        const dyPct = ((e.clientY - dragSession.startY) / previewH) * 100;
        const sx =
          dragSession.corner === 'tr' || dragSession.corner === 'br' ? 1 : -1;
        const sy =
          dragSession.corner === 'bl' || dragSession.corner === 'br' ? 1 : -1;
        const deltaPct = (dxPct * sx + dyPct * sy) * 0.9;
        updateImageOverlay({
          widthPercent: clampImageWidthPercent(
            dragSession.origWidthPercent + deltaPct
          ),
        });
      } else if (dragSession.kind === 'side-image') {
        const dxPct = ((e.clientX - dragSession.startX) / previewW) * 100;
        const deltaW = (dragSession.side === 'right' ? 1 : -1) * dxPct * 2;
        updateImageOverlay({
          widthPercent: clampImageWidthPercent(
            dragSession.origWidthPercent + deltaW
          ),
        });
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
          style={
            activeCropRatio
              ? { aspectRatio: String(activeCropRatio) }
              : undefined
          }
          className={`relative flex items-center justify-center overflow-hidden ${
            activeCropRatio
              ? 'max-w-full max-h-[54vh] lg:max-h-[82vh] w-auto h-full border border-white/20 rounded-lg'
              : 'max-w-full max-h-[54vh] lg:max-h-[84vh]'
          }`}
        >
          <div
            style={{
              transform: `scale(${editState.zoom}) rotate(${editState.rotationDeg}deg) scaleX(${
                editState.flipX ? -1 : 1
              })`,
              filter: cssFilter,
            }}
            className="transition-transform duration-150 flex items-center justify-center w-full h-full"
          >
            {entry.mediaType === 'video' ? (
              <video
                src={resolvedMediaUrl || undefined}
                controls
                playsInline
                className={`max-h-[54vh] lg:max-h-[82vh] max-w-full ${
                  activeCropRatio ? 'w-full h-full object-cover' : 'object-contain'
                }`}
              />
            ) : (
              <img
                src={resolvedMediaUrl || undefined}
                alt={entry.title}
                referrerPolicy="no-referrer"
                className={`max-h-[54vh] lg:max-h-[82vh] max-w-full ${
                  activeCropRatio ? 'w-full h-full object-cover' : 'object-contain'
                }`}
              />
            )}
          </div>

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

          {/* Draggable & Resizable Transparent Pasted Image Overlay */}
          {editState.imageOverlay && (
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
                  origX: editState.imageOverlay!.xPercent,
                  origY: editState.imageOverlay!.yPercent,
                });
              }}
              style={{
                left: `${editState.imageOverlay.xPercent}%`,
                top: `${editState.imageOverlay.yPercent}%`,
                width: `${editState.imageOverlay.widthPercent}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className={`absolute cursor-move touch-none ${
                isImageSelected
                  ? 'z-[21] border-[1.5px] border-purple-500'
                  : 'z-20 border border-transparent hover:border-purple-400/50'
              }`}
            >
              <img
                src={editState.imageOverlay.dataUrl}
                alt="Pasted overlay image"
                draggable={false}
                style={{
                  filter: editState.imageOverlay.hasGlow
                    ? buildImageGlowFilter(
                        editState.imageOverlay.glowColor || '#22d3ee'
                      )
                    : 'none',
                }}
                className="w-full h-auto block pointer-events-none select-none"
              />

              {isImageSelected && (
                <>
                  <button
                    type="button"
                    aria-label="Resize image top left"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner-image',
                        corner: 'tl',
                        startX: e.clientX,
                        startY: e.clientY,
                        origWidthPercent: editState.imageOverlay!.widthPercent,
                      });
                    }}
                    className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nwse-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Resize image top right"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner-image',
                        corner: 'tr',
                        startX: e.clientX,
                        startY: e.clientY,
                        origWidthPercent: editState.imageOverlay!.widthPercent,
                      });
                    }}
                    className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nesw-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Resize image bottom left"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner-image',
                        corner: 'bl',
                        startX: e.clientX,
                        startY: e.clientY,
                        origWidthPercent: editState.imageOverlay!.widthPercent,
                      });
                    }}
                    className="absolute -bottom-2 -left-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nesw-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Resize image bottom right"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'corner-image',
                        corner: 'br',
                        startX: e.clientX,
                        startY: e.clientY,
                        origWidthPercent: editState.imageOverlay!.widthPercent,
                      });
                    }}
                    className="absolute -bottom-2 -right-2 w-4 h-4 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-nwse-resize hover:scale-110 transition-transform"
                  />

                  <button
                    type="button"
                    aria-label="Adjust image width left"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'side-image',
                        side: 'left',
                        startX: e.clientX,
                        origWidthPercent: editState.imageOverlay!.widthPercent,
                      });
                    }}
                    className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-2.5 h-6 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ew-resize hover:scale-110 transition-transform"
                  />
                  <button
                    type="button"
                    aria-label="Adjust image width right"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragSession({
                        kind: 'side-image',
                        side: 'right',
                        startX: e.clientX,
                        origWidthPercent: editState.imageOverlay!.widthPercent,
                      });
                    }}
                    className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-2.5 h-6 rounded-full bg-white border-[1.5px] border-purple-500/90 shadow-md cursor-ew-resize hover:scale-110 transition-transform"
                  />
                </>
              )}
            </div>
          )}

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
              className={`absolute cursor-move touch-none ${
                isTextSelected
                  ? 'z-[21] border-[1.5px] border-purple-500'
                  : 'z-20 border border-transparent hover:border-purple-400/50'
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
              {isTextSelected && (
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
            <h2 className="text-sm font-semibold text-purple-100/90">
              Crop & Rotate
            </h2>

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

            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <span className="block text-xs font-semibold text-purple-200/80">
                Aspect Ratio
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {CROP_ASPECTS.map((aspect) => {
                  const active = editState.cropAspect === aspect.id;
                  return (
                    <button
                      key={aspect.id}
                      type="button"
                      onClick={() =>
                        setEditState((prev) => ({
                          ...prev,
                          cropAspect: aspect.id,
                        }))
                      }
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
      </aside>
    </div>
  );
}
