import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  MoreVertical,
  Pencil,
  RotateCcw,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import { loadVideoEdits, saveVideoEdit } from '../services/vaultStore';
import type { FolderItem, MediaEntry } from '../types/vault';
import {
  buildCssFilterString,
  buildTextGlowShadow,
  getFontMeta,
  isRtlOverlay,
  type MediaEditState,
} from '../utils/editor';
import {
  ENTRY_NOTE_MAX_LENGTH,
  ENTRY_TITLE_MAX_LENGTH,
  formatDisplayDate,
  formatFileSize,
  validateEntryInput,
} from '../utils/vault';
import { MediaEditor } from './MediaEditor';

interface LightboxModalProps {
  entry: MediaEntry | null;
  folders: FolderItem[];
  hasPrev: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleFavorite: (entry: MediaEntry) => void;
  onMoveToTrash: (entry: MediaEntry) => void;
  onRestore: (entry: MediaEntry) => void;
  onDeleteForever: (entry: MediaEntry) => void;
  onUpdateDetails: (
    entryId: string,
    updates: {
      title: string;
      note: string;
      capturedDate: string;
      folderId: string;
    }
  ) => Promise<void>;
  onSaveEditedMedia: (
    entryId: string,
    blob: Blob,
    filename: string
  ) => Promise<void>;
}

const PURPLE_PILL_CLASS =
  'inline-flex items-center justify-center rounded-full bg-gradient-to-b from-violet-500 via-purple-600 to-purple-800 border border-white/25 text-white shadow-[0_6px_20px_rgba(109,40,217,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] hover:brightness-110 active:scale-95 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

const BLUE_PILL_CLASS =
  'inline-flex items-center justify-center rounded-full bg-gradient-to-b from-blue-400 via-blue-600 to-blue-800 border border-white/25 text-white shadow-[0_6px_18px_rgba(29,78,216,0.45),inset_0_1px_1px_rgba(255,255,255,0.45)] hover:brightness-110 active:scale-95 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

export function LightboxModal({
  entry,
  folders,
  hasPrev,
  hasNext,
  onClose,
  onPrev,
  onNext,
  onToggleFavorite,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
  onUpdateDetails,
  onSaveEditedMedia,
}: LightboxModalProps) {
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const resolvedMediaUrl = useResolvedMediaUrl(entry?.mediaUrl ?? '');
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [videoEdits, setVideoEdits] = useState<Record<string, MediaEditState>>(
    () => loadVideoEdits()
  );

  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [capturedDate, setCapturedDate] = useState('');
  const [folderId, setFolderId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (entry) {
      setTitle(entry.title);
      setNote(entry.note);
      setCapturedDate(entry.capturedDate);
      setFolderId(entry.folderId);
      setError(null);
      setSavedToast(false);
      setIsMoreOpen(false);
    } else {
      setIsEditorOpen(false);
      setIsDetailsOpen(false);
      setIsInfoOpen(false);
      setIsMoreOpen(false);
    }
  }, [entry]);

  useEffect(() => {
    if (!isMoreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMoreOpen]);

  useEffect(() => {
    if (!entry) return;
    const handleKey = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const isEditingText =
        targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT';

      if (e.key === 'Escape') {
        if (isEditorOpen) {
          setIsEditorOpen(false);
        } else if (isDetailsOpen) {
          setIsDetailsOpen(false);
        } else if (isMoreOpen) {
          setIsMoreOpen(false);
        } else if (isInfoOpen) {
          setIsInfoOpen(false);
        } else {
          onClose();
        }
      } else if (
        !isEditingText &&
        !isEditorOpen &&
        !isDetailsOpen &&
        e.key === 'ArrowLeft' &&
        hasPrev
      ) {
        onPrev();
      } else if (
        !isEditingText &&
        !isEditorOpen &&
        !isDetailsOpen &&
        e.key === 'ArrowRight' &&
        hasNext
      ) {
        onNext();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    entry,
    hasPrev,
    hasNext,
    isEditorOpen,
    isDetailsOpen,
    isMoreOpen,
    isInfoOpen,
    onClose,
    onPrev,
    onNext,
  ]);

  if (!entry) return null;

  if (isEditorOpen) {
    return (
      <MediaEditor
        entry={entry}
        initialVideoEdit={videoEdits[entry.id] ?? null}
        onCancel={() => setIsEditorOpen(false)}
        onOpenDetailsPanel={() => {
          setIsEditorOpen(false);
          setIsDetailsOpen(true);
        }}
        onSavePhotoBlob={async (blob, filename) => {
          await onSaveEditedMedia(entry.id, blob, filename);
          setIsEditorOpen(false);
        }}
        onSaveVideoEdit={(state) => {
          saveVideoEdit(entry.id, state);
          setVideoEdits(loadVideoEdits());
          setIsEditorOpen(false);
        }}
      />
    );
  }

  const folderName = folders.find((f) => f.id === entry.folderId)?.name;
  const activeVideoEdit =
    entry.mediaType === 'video' ? videoEdits[entry.id] : undefined;

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateEntryInput(title, note, capturedDate);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onUpdateDetails(entry.id, {
        title: title.trim(),
        note: note.trim(),
        capturedDate,
        folderId,
      });
      setSavedToast(true);
      setTimeout(() => {
        setSavedToast(false);
        setIsDetailsOpen(false);
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${entry.title}`}
      className="fixed inset-0 z-50 bg-black flex items-center justify-center overflow-hidden select-none"
    >
      {/* Centered Enlarged Photo or Video */}
      <div className="relative w-full h-full flex items-center justify-center p-0 sm:px-20 sm:py-14">
        {entry.mediaType === 'video' ? (
          <div
            style={
              activeVideoEdit
                ? {
                    transform: `rotate(${activeVideoEdit.rotationDeg}deg) scaleX(${
                      activeVideoEdit.flipX ? -1 : 1
                    })`,
                    filter: buildCssFilterString(activeVideoEdit),
                  }
                : undefined
            }
            className="relative max-w-full max-h-full flex items-center justify-center"
          >
            <video
              key={entry.id}
              src={resolvedMediaUrl || undefined}
              controls
              autoPlay
              playsInline
              className="max-w-full max-h-[84vh] w-auto h-auto object-contain"
            />
            {activeVideoEdit && activeVideoEdit.textOverlay.text.trim() && (
              <div
                dir={
                  isRtlOverlay(
                    activeVideoEdit.textOverlay.fontId,
                    activeVideoEdit.textOverlay.text
                  )
                    ? 'rtl'
                    : 'ltr'
                }
                style={{
                  left: `${activeVideoEdit.textOverlay.xPercent}%`,
                  top: `${activeVideoEdit.textOverlay.yPercent}%`,
                  width: `${activeVideoEdit.textOverlay.boxWidthPercent ?? 68}%`,
                  transform: 'translate(-50%, -50%)',
                  fontFamily: getFontMeta(activeVideoEdit.textOverlay.fontId)
                    .cssFamily,
                  fontWeight: activeVideoEdit.textOverlay.isBold ? 700 : 500,
                  color: activeVideoEdit.textOverlay.color,
                  textShadow: activeVideoEdit.textOverlay.hasGlow
                    ? buildTextGlowShadow(
                        activeVideoEdit.textOverlay.glowColor || '#22d3ee'
                      )
                    : activeVideoEdit.textOverlay.hasShadow
                    ? '0 3px 10px rgba(0,0,0,0.9)'
                    : 'none',
                  fontSize: `${Math.round(
                    activeVideoEdit.textOverlay.fontSize * 0.85
                  )}px`,
                  lineHeight: isRtlOverlay(
                    activeVideoEdit.textOverlay.fontId,
                    activeVideoEdit.textOverlay.text
                  )
                    ? 1.85
                    : 1.25,
                }}
                className={`pointer-events-none absolute px-3.5 py-1.5 rounded-xl whitespace-pre-wrap break-words text-center ${
                  activeVideoEdit.textOverlay.hasBackground
                    ? 'bg-[#0f0a1a]/75'
                    : ''
                }`}
              >
                {activeVideoEdit.textOverlay.text}
              </div>
            )}
          </div>
        ) : (
          <img
            src={resolvedMediaUrl || undefined}
            alt={entry.title}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-full w-auto h-auto object-contain"
          />
        )}
      </div>

      {/* Top-Left Purple Back Pill */}
      <div className="fixed top-4 left-4 z-20">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close viewer"
          className={`${PURPLE_PILL_CLASS} w-14 h-9`}
        >
          <ArrowLeft className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
        </button>
      </div>

      {/* Top-Right Glossy Blue Option Pills (Edit, Favorite Star, Trash, More) */}
      <div className="fixed top-4 right-4 z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setIsMoreOpen(false);
            setIsEditorOpen(true);
          }}
          aria-label={`Edit ${entry.title}`}
          className={`${BLUE_PILL_CLASS} w-12 sm:w-14 h-9`}
        >
          <Pencil className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
        </button>

        {!entry.isTrashed ? (
          <button
            type="button"
            onClick={() => onToggleFavorite(entry)}
            aria-label={
              entry.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'
            }
            aria-pressed={entry.isFavorite}
            className={`${BLUE_PILL_CLASS} w-12 sm:w-14 h-9`}
          >
            <Star
              className={`w-4 h-4 stroke-[2.2] ${
                entry.isFavorite ? 'fill-amber-300 text-amber-300' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onRestore(entry);
              onClose();
            }}
            aria-label={`Restore ${entry.title}`}
            className={`${BLUE_PILL_CLASS} w-12 sm:w-14 h-9`}
          >
            <RotateCcw className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
          </button>
        )}

        {!entry.isTrashed ? (
          <button
            type="button"
            onClick={() => {
              onMoveToTrash(entry);
              onClose();
            }}
            aria-label={`Move ${entry.title} to Trash`}
            className={`${BLUE_PILL_CLASS} w-12 sm:w-14 h-9`}
          >
            <Trash2 className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onDeleteForever(entry);
              onClose();
            }}
            aria-label={`Delete ${entry.title} forever`}
            className={`${BLUE_PILL_CLASS} w-12 sm:w-14 h-9`}
          >
            <Trash2 className="w-4 h-4 stroke-[2.2] text-rose-200" aria-hidden="true" />
          </button>
        )}

        <div ref={moreMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setIsMoreOpen((prev) => !prev)}
            aria-label="More options"
            aria-expanded={isMoreOpen}
            className={`${BLUE_PILL_CLASS} w-9 h-9`}
          >
            <MoreVertical className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
          </button>

          {isMoreOpen && (
            <div
              role="menu"
              aria-label="Memory actions"
              className="absolute right-0 mt-2 w-56 rounded-2xl bg-[#1c1033]/95 backdrop-blur-md border border-white/15 shadow-2xl py-1.5 text-sm text-white overflow-hidden"
            >
              <a
                role="menuitem"
                href={resolvedMediaUrl || entry.mediaUrl}
                download={entry.title}
                onClick={() => setIsMoreOpen(false)}
                className="flex items-center gap-2.5 px-4 py-2.5 hover:bg-white/10 transition-colors"
              >
                <Download className="w-4 h-4 text-blue-300" aria-hidden="true" />
                <span>Download original</span>
              </a>
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  setIsDetailsOpen(true);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 hover:bg-white/10 transition-colors text-left"
              >
                <Pencil className="w-4 h-4 text-purple-300" aria-hidden="true" />
                <span>Edit title & note</span>
              </button>
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setIsMoreOpen(false);
                  setIsInfoOpen((prev) => !prev);
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 hover:bg-white/10 transition-colors text-left"
              >
                <Info className="w-4 h-4 text-sky-300" aria-hidden="true" />
                <span>{isInfoOpen ? 'Hide details' : 'Show details'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Left / Right Purple Navigation Pills */}
      {hasPrev && (
        <button
          type="button"
          onClick={onPrev}
          aria-label="Previous memory"
          className={`${PURPLE_PILL_CLASS} fixed left-4 top-1/2 -translate-y-1/2 z-20 w-14 h-9`}
        >
          <ChevronLeft className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
        </button>
      )}
      {hasNext && (
        <button
          type="button"
          onClick={onNext}
          aria-label="Next memory"
          className={`${PURPLE_PILL_CLASS} fixed right-4 top-1/2 -translate-y-1/2 z-20 w-14 h-9`}
        >
          <ChevronRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
        </button>
      )}

      {/* Optional Info Overlay when toggled from More Menu */}
      {isInfoOpen && !isDetailsOpen && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-20 max-w-md w-[calc(100%-2rem)] rounded-2xl bg-[#190c2e]/92 backdrop-blur-md border border-white/15 px-5 py-3.5 text-center shadow-2xl">
          <div className="text-sm font-semibold text-white truncate">
            {entry.title}
          </div>
          {entry.note && (
            <p className="text-xs text-purple-200/80 mt-1 line-clamp-2">
              {entry.note}
            </p>
          )}
          <div className="text-[11px] text-purple-200/65 tabular-nums mt-1.5 flex items-center justify-center gap-1.5">
            <span>{entry.mediaType === 'video' ? 'Video' : 'Photo'}</span>
            <span aria-hidden="true">·</span>
            <span>{formatFileSize(entry.fileSize)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDisplayDate(entry.capturedDate)}</span>
            {folderName && (
              <>
                <span aria-hidden="true">·</span>
                <span>{folderName}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Metadata Details Slide-Over Panel */}
      {isDetailsOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-end bg-black/50 backdrop-blur-xs p-3 sm:p-5">
          <div className="w-full max-w-sm rounded-2xl bg-[#190c2e] border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <h2 className="text-base font-bold text-white">Memory Details</h2>
              <button
                type="button"
                onClick={() => setIsDetailsOpen(false)}
                aria-label="Close details panel"
                className="p-1.5 rounded-full text-purple-200/75 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveDetails}
              className="p-5 space-y-4 overflow-y-auto"
            >
              <div className="text-xs text-purple-200/65 tabular-nums flex items-center gap-1.5">
                <span>{entry.mediaType === 'video' ? 'Video' : 'Photo'}</span>
                <span aria-hidden="true">·</span>
                <span>{formatFileSize(entry.fileSize)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDisplayDate(entry.capturedDate)}</span>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="lightbox-title"
                  className="block text-xs font-semibold text-purple-100"
                >
                  Title
                </label>
                <input
                  id="lightbox-title"
                  type="text"
                  maxLength={ENTRY_TITLE_MAX_LENGTH}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#120822] border border-white/15 text-sm text-white focus:outline-none focus:border-fuchsia-400"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="lightbox-folder"
                  className="block text-xs font-semibold text-purple-100"
                >
                  Folder
                </label>
                <select
                  id="lightbox-folder"
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#120822] border border-white/15 text-sm text-white focus:outline-none focus:border-fuchsia-400"
                >
                  <option value="">Unsorted (Home only)</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="lightbox-date"
                  className="block text-xs font-semibold text-purple-100"
                >
                  Date
                </label>
                <input
                  id="lightbox-date"
                  type="date"
                  value={capturedDate}
                  onChange={(e) => setCapturedDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#120822] border border-white/15 text-sm text-white tabular-nums focus:outline-none focus:border-fuchsia-400"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="lightbox-note"
                  className="block text-xs font-semibold text-purple-100"
                >
                  Note
                </label>
                <textarea
                  id="lightbox-note"
                  rows={4}
                  maxLength={ENTRY_NOTE_MAX_LENGTH}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a memory note..."
                  className="w-full p-3 rounded-xl bg-[#120822] border border-white/15 text-sm text-white placeholder:text-purple-200/45 focus:outline-none focus:border-fuchsia-400 resize-none"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2"
                >
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                {savedToast ? (
                  <span className="text-xs font-medium text-emerald-300">
                    Changes saved
                  </span>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsDetailsOpen(false)}
                    className="px-4 py-2 rounded-full bg-white/8 hover:bg-white/14 text-xs font-semibold text-purple-100 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-violet-600 to-pink-500 text-white text-xs font-semibold disabled:opacity-45 hover:brightness-110 transition-all"
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isSaving ? 'Saving...' : 'Save changes'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
