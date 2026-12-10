import {
  Clipboard,
  Film,
  Image as ImageIcon,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaEntry } from '../types/vault';
import {
  buildPastedFile,
  dataUrlToFile,
  extractImageSrcFromHtml,
  extractMediaFileFromClipboardData,
  extractMediaLink,
} from '../utils/clipboard';
import {
  optimizeImageFileForUpload,
  resolveMediaFileMimeAsync,
} from '../utils/upload';
import { formatFileSize } from '../utils/vault';

interface UploadModalProps {
  isOpen: boolean;
  mode?: 'upload' | 'paste';
  initialFile?: File | null;
  onClose: () => void;
  onSubmitFile: (
    file: File,
    isPaste: boolean,
    onProgress: (percent: number) => void
  ) => Promise<MediaEntry>;
  onSubmitUrl: (url: string) => Promise<MediaEntry>;
}

const handledPasteEvents = new WeakSet<Event>();

export function UploadModal({
  isOpen,
  mode = 'upload',
  initialFile = null,
  onClose,
  onSubmitFile,
  onSubmitUrl,
}: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const preOptimizedMapRef = useRef<WeakMap<File, Promise<File>>>(new WeakMap());

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [linkInput, setLinkInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const selectedFile = selectedFiles[0] ?? null;
  const totalSelectedSize = selectedFiles.reduce((sum, f) => sum + f.size, 0);

  const prewarmOptimization = useCallback((files: File[]) => {
    for (const file of files) {
      if (!preOptimizedMapRef.current.has(file)) {
        preOptimizedMapRef.current.set(
          file,
          optimizeImageFileForUpload(file).catch(() => file)
        );
      }
    }
  }, []);

  const stageFiles = useCallback(
    async (rawList: File[] | FileList | undefined) => {
      if (!rawList || rawList.length === 0) return;
      const rawArray = Array.from(rawList);
      const resolvedList = await Promise.all(
        rawArray.map((f) => resolveMediaFileMimeAsync(f))
      );
      const validFiles = resolvedList.filter(
        (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
      );
      if (validFiles.length === 0) {
        setError('Only photo and video files are supported.');
        return;
      }
      setError(
        validFiles.length < resolvedList.length
          ? 'Some unsupported files were skipped.'
          : null
      );
      setLinkInput('');
      setSelectedFiles(validFiles);
      prewarmOptimization(validFiles);
    },
    [prewarmOptimization]
  );

  const stageFile = useCallback(
    async (rawFile: File | undefined) => {
      if (!rawFile) return;
      await stageFiles([rawFile]);
    },
    [stageFiles]
  );

  const handleClipboardData = useCallback(
    async (
      clipboardData: DataTransfer | null | undefined,
      preventDefault?: () => void
    ) => {
      if (!clipboardData) return false;

      const file = extractMediaFileFromClipboardData(clipboardData);
      if (file) {
        preventDefault?.();
        await stageFile(file);
        return true;
      }

      // Check clipboard items for any raw file without MIME type (magic-byte probe)
      if (clipboardData.files && clipboardData.files.length > 0) {
        const candidates = await Promise.all(
          Array.from(clipboardData.files).map((f) => resolveMediaFileMimeAsync(f))
        );
        const mediaFiles = candidates.filter(
          (c) => c.type.startsWith('image/') || c.type.startsWith('video/')
        );
        if (mediaFiles.length > 0) {
          preventDefault?.();
          await stageFiles(mediaFiles);
          return true;
        }
      }

      const html = clipboardData.getData('text/html') || '';
      const htmlImgSrc = extractImageSrcFromHtml(html);
      const plainText = clipboardData.getData('text/plain') || '';
      const validLink = htmlImgSrc || extractMediaLink(plainText);

      if (validLink) {
        preventDefault?.();
        const decodedFile = dataUrlToFile(validLink);
        if (decodedFile) {
          await stageFile(decodedFile);
        } else {
          setSelectedFiles([]);
          setLinkInput(validLink);
          setError(null);
        }
        return true;
      }

      return false;
    },
    [stageFile, stageFiles]
  );

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setProgress(0);
    setIsSaving(false);
    setLinkInput('');
    if (initialFile) {
      setSelectedFiles([initialFile]);
      prewarmOptimization([initialFile]);
    } else {
      setSelectedFiles([]);
    }

    if (mode === 'paste' && !initialFile) {
      setTimeout(() => linkInputRef.current?.focus(), 40);
    }
  }, [isOpen, mode, initialFile, prewarmOptimization]);

  useEffect(() => {
    if (!isOpen) return;
    const onWindowPaste = (e: ClipboardEvent) => {
      if (handledPasteEvents.has(e)) return;
      handledPasteEvents.add(e);
      void handleClipboardData(e.clipboardData, () => e.preventDefault());
    };

    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [isOpen, handleClipboardData]);

  useEffect(() => {
    if (!selectedFile || selectedFiles.length !== 1) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile, selectedFiles.length]);

  if (!isOpen) return null;

  const isPasteMode = mode === 'paste';
  const isVideo = selectedFile?.type.startsWith('video/');

  const saveStagedOrUrl = async (filesToSave: File[], urlToSave: string) => {
    setError(null);
    setIsSaving(true);
    try {
      if (filesToSave.length > 0) {
        const preparedFiles = await Promise.all(
          filesToSave.map((f) => preOptimizedMapRef.current.get(f) ?? Promise.resolve(f))
        );
        const total = preparedFiles.length;
        let completed = 0;

        // Run in parallel batches of 4 so bulk uploads complete almost instantly
        const batchSize = 4;
        for (let i = 0; i < preparedFiles.length; i += batchSize) {
          const batch = preparedFiles.slice(i, i + batchSize);
          await Promise.all(
            batch.map(async (f) => {
              await onSubmitFile(f, isPasteMode, (pct) => {
                if (total === 1) {
                  setProgress(pct);
                }
              });
              completed += 1;
              if (total > 1) {
                setProgress(Math.round((completed / total) * 100));
              }
            })
          );
        }
        onClose();
        return;
      }

      const validLink = extractMediaLink(urlToSave);
      if (validLink) {
        const decodedFile = dataUrlToFile(validLink);
        if (decodedFile) {
          await onSubmitFile(decodedFile, true, setProgress);
        } else {
          await onSubmitUrl(validLink);
        }
        onClose();
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save media.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrimaryAction = async () => {
    setError(null);

    if (selectedFiles.length > 0 || extractMediaLink(linkInput)) {
      await saveStagedOrUrl(selectedFiles, linkInput);
      return;
    }

    if (!isPasteMode) {
      fileInputRef.current?.click();
      return;
    }

    // Paste mode with nothing staged yet: try reading OS clipboard directly
    if (navigator.clipboard) {
      try {
        if (typeof navigator.clipboard.read === 'function') {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const mediaType = item.types.find(
              (t) => t.startsWith('image/') || t.startsWith('video/')
            );
            if (mediaType) {
              const blob = await item.getType(mediaType);
              const file = buildPastedFile(blob);
              if (file) {
                await saveStagedOrUrl([file], '');
                return;
              }
            }

            if (item.types.includes('text/html')) {
              const htmlBlob = await item.getType('text/html');
              const htmlText = await htmlBlob.text();
              const imgSrc = extractImageSrcFromHtml(htmlText);
              if (imgSrc) {
                await saveStagedOrUrl([], imgSrc);
                return;
              }
            }
          }
        }

        if (typeof navigator.clipboard.readText === 'function') {
          const clipText = await navigator.clipboard.readText();
          const validLink = extractMediaLink(clipText);
          if (validLink) {
            await saveStagedOrUrl([], validLink);
            return;
          }
        }

        setError(
          'No copied image or link found in clipboard. Press Ctrl+V (or ⌘+V) in the box above.'
        );
      } catch {
        setError(
          'Click inside the dashed box and press Ctrl+V (or ⌘+V) to paste your copied image or link.'
        );
        linkInputRef.current?.focus();
      }
      return;
    }

    setError(
      'Click inside the dashed box and press Ctrl+V (or ⌘+V) to paste your copied image or link.'
    );
    linkInputRef.current?.focus();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onPaste={(e) => {
        if (handledPasteEvents.has(e.nativeEvent)) return;
        handledPasteEvents.add(e.nativeEvent);
        void handleClipboardData(e.clipboardData, () => e.preventDefault());
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
    >
      <div className="w-full max-w-[440px] rounded-2xl bg-white text-slate-900 shadow-2xl p-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2
            id="upload-modal-title"
            className="text-xl font-bold tracking-tight text-slate-900"
          >
            {isPasteMode ? 'Paste' : 'Upload'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label={isPasteMode ? 'Close paste dialog' : 'Close upload dialog'}
            className="p-1.5 -mr-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Dashed Drop / Paste Box */}
        <div
          onClick={() => {
            if (isSaving || selectedFiles.length > 0) return;
            if (isPasteMode) {
              linkInputRef.current?.focus();
            } else {
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void stageFiles(e.dataTransfer.files);
          }}
          className={`mt-4 rounded-xl border border-dashed px-5 py-8 flex flex-col items-center justify-center text-center transition-colors ${
            selectedFiles.length > 0 ? 'cursor-default' : 'cursor-pointer'
          } ${
            isDragging
              ? 'border-fuchsia-500 bg-fuchsia-50'
              : 'border-slate-300 bg-slate-50/75 hover:bg-slate-100/70'
          }`}
        >
          <input
            ref={fileInputRef}
            id="media-file-input"
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,.svg,.heic,.mp4,.webm,.mov,image/*,video/*"
            onChange={(e) => {
              const chosen = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              void stageFiles(chosen);
            }}
            className="sr-only"
          />

          {selectedFiles.length > 1 ? (
            <div className="w-full space-y-2.5 text-left">
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {selectedFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <span className="truncate flex items-center gap-1.5 min-w-0">
                      {f.type.startsWith('video/') ? (
                        <Film className="w-3.5 h-3.5 shrink-0 text-fuchsia-600" aria-hidden="true" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 shrink-0 text-violet-600" aria-hidden="true" />
                      )}
                      <span className="truncate">{f.name}</span>
                    </span>
                    <span className="tabular-nums text-slate-500 shrink-0">
                      {formatFileSize(f.size)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                <span className="font-semibold">
                  {selectedFiles.length} items ready ({formatFileSize(totalSelectedSize)})
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFiles([]);
                    setError(null);
                    fileInputRef.current?.click();
                  }}
                  className="font-semibold text-fuchsia-600 hover:text-fuchsia-700 underline underline-offset-2"
                >
                  Choose different files
                </button>
              </div>
            </div>
          ) : previewUrl && selectedFile ? (
            <div className="w-full space-y-2.5">
              <div className="mx-auto max-h-44 rounded-lg overflow-hidden bg-slate-200/70 flex items-center justify-center">
                {isVideo ? (
                  <video
                    src={previewUrl}
                    controls
                    className="max-h-44 w-full object-contain"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Selected preview"
                    className="max-h-44 w-full object-contain"
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 gap-2">
                <span className="truncate flex items-center gap-1.5">
                  {isVideo ? (
                    <Film className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{selectedFile.name}</span>
                </span>
                <span className="tabular-nums shrink-0">
                  {formatFileSize(selectedFile.size)}
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFiles([]);
                  setError(null);
                  if (!isPasteMode) {
                    fileInputRef.current?.click();
                  } else {
                    setTimeout(() => linkInputRef.current?.focus(), 20);
                  }
                }}
                className="text-xs font-semibold text-fuchsia-600 hover:text-fuchsia-700 underline underline-offset-2"
              >
                {isPasteMode ? 'Paste another' : 'Choose another file'}
              </button>
            </div>
          ) : isPasteMode ? (
            <div className="w-full flex flex-col items-center gap-2.5 py-2">
              <Clipboard
                className="w-7 h-7 text-slate-400 stroke-[1.75]"
                aria-hidden="true"
              />
              <label htmlFor="paste-image-or-link" className="sr-only">
                Paste image or link here
              </label>
              <input
                ref={linkInputRef}
                id="paste-image-or-link"
                type="text"
                value={linkInput}
                onChange={(e) => {
                  setLinkInput(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Paste image or link here"
                className="w-full text-center text-sm text-slate-700 placeholder:text-slate-500 bg-transparent focus:outline-none"
              />
            </div>
          ) : (
            <div className="w-full flex flex-col items-center gap-2.5 py-2">
              <Upload
                className="w-7 h-7 text-slate-400 stroke-[1.75]"
                aria-hidden="true"
              />
              <p className="text-sm text-slate-600">
                Choose photos/videos or drop here
              </p>
            </div>
          )}
        </div>

        {isSaving && (
          <div className="mt-3 space-y-1">
            <div className="flex justify-between text-xs text-slate-500 tabular-nums">
              <span>Saving to vault...</span>
              <span>{progress > 0 ? `${progress}%` : '...'}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-pink-500 transition-all duration-150"
                style={{ width: `${Math.max(progress, 25)}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
          >
            {error}
          </p>
        )}

        {/* Footer Buttons */}
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handlePrimaryAction}
            disabled={isSaving}
            className="px-5 h-9 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-500 to-pink-500 hover:brightness-110 text-xs font-semibold text-white shadow-md shadow-fuchsia-500/25 disabled:opacity-60 transition-all"
          >
            {isSaving
              ? isPasteMode
                ? 'Pasting...'
                : 'Uploading...'
              : isPasteMode
              ? 'Paste'
              : selectedFiles.length > 1
              ? `Upload (${selectedFiles.length})`
              : 'Upload'}
          </button>
        </div>
      </div>
    </div>
  );
}
