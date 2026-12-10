import {
  Check,
  Film,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import type {
  ActiveView,
  FolderItem,
  MediaEntry,
  MediaFilter,
  ViewMode,
} from '../types/vault';
import { formatDisplayDate, formatFileSize } from '../utils/vault';

interface MediaGalleryProps {
  entries: MediaEntry[];
  folders?: FolderItem[];
  foldersById: Record<string, FolderItem>;
  tagsByEntryId?: Record<string, string>;
  activeView: ActiveView;
  viewMode: ViewMode;
  mediaFilter: MediaFilter;
  searchQuery: string;
  onMediaFilterChange: (filter: MediaFilter) => void;
  onOpenEntry: (entry: MediaEntry) => void;
  onToggleFavorite: (entry: MediaEntry) => void;
  onMoveToTrash: (entry: MediaEntry) => void;
  onRestoreEntry: (entry: MediaEntry) => void;
  onDeleteForever: (entry: MediaEntry) => void;
  onQuickUpdateFolderAndTag?: (
    entry: MediaEntry,
    folderId: string,
    tag: string
  ) => Promise<void>;
  onOpenUpload: () => void;
  onOpenCreateFolder: () => void;
}

function MediaThumbnail({
  entry,
  className,
}: {
  entry: MediaEntry;
  className?: string;
}) {
  const [hasError, setHasError] = useState(false);
  const resolvedUrl = useResolvedMediaUrl(entry.mediaUrl);

  useEffect(() => {
    setHasError(false);
  }, [resolvedUrl]);

  if (hasError || !resolvedUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#2b174d] to-[#1a0d30] text-purple-200/80 p-4 text-center ${className ?? ''}`}
      >
        {entry.mediaType === 'video' ? (
          <Film className="w-7 h-7 mb-1.5 text-fuchsia-300" aria-hidden="true" />
        ) : (
          <ImageIcon className="w-7 h-7 mb-1.5 text-violet-300" aria-hidden="true" />
        )}
        <span className="text-xs font-medium line-clamp-2">{entry.title}</span>
      </div>
    );
  }

  if (entry.mediaType === 'video') {
    return (
      <div className={`relative bg-[#130824] overflow-hidden ${className ?? ''}`}>
        <video
          src={resolvedUrl}
          preload="metadata"
          muted
          playsInline
          onError={() => setHasError(true)}
          className="w-full h-full object-cover"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-11 h-11 rounded-full bg-black/60 border border-white/25 backdrop-blur-xs flex items-center justify-center text-white shadow-lg">
            <Play className="w-4 h-4 fill-white ml-0.5" aria-hidden="true" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative bg-[#130824] overflow-hidden ${className ?? ''}`}>
      <img
        src={resolvedUrl}
        alt={entry.title}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setHasError(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-70" />
    </div>
  );
}

export function MediaGallery({
  entries,
  folders,
  foldersById,
  tagsByEntryId = {},
  activeView,
  viewMode,
  mediaFilter,
  searchQuery,
  onMediaFilterChange,
  onOpenEntry,
  onToggleFavorite,
  onMoveToTrash,
  onRestoreEntry,
  onDeleteForever,
  onQuickUpdateFolderAndTag,
  onOpenUpload,
  onOpenCreateFolder,
}: MediaGalleryProps) {
  const isTrash = activeView === 'trash';
  const availableFolders = folders ?? Object.values(foldersById);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [draftTag, setDraftTag] = useState('');
  const [draftFolderId, setDraftFolderId] = useState('');
  const [isSavingQuick, setIsSavingQuick] = useState(false);

  const openQuickEdit = (entry: MediaEntry) => {
    setEditingEntryId(entry.id);
    setDraftTag(tagsByEntryId[entry.id] ?? '');
    setDraftFolderId(entry.folderId);
  };

  const commitQuickEdit = async (entry: MediaEntry) => {
    if (!onQuickUpdateFolderAndTag) {
      setEditingEntryId(null);
      return;
    }
    setIsSavingQuick(true);
    try {
      await onQuickUpdateFolderAndTag(entry, draftFolderId, draftTag);
      setEditingEntryId(null);
    } finally {
      setIsSavingQuick(false);
    }
  };

  return (
    <section aria-labelledby="memories-heading" className="space-y-4">
      {/* Toolbar Header + Media Type Segmented Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="memories-heading"
          className="text-base font-semibold text-white"
        >
          {isTrash ? 'Items in Trash' : 'Saved Photos & Videos'}
        </h2>

        <div
          role="group"
          aria-label="Filter by media type"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#21113b] border border-white/10"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'photo', label: 'Photos' },
              { id: 'video', label: 'Videos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onMediaFilterChange(tab.id)}
              aria-pressed={mediaFilter === tab.id}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mediaFilter === tab.id
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-sm'
                  : 'text-purple-200/75 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {entries.length === 0 ? (
        <div className="rounded-2xl bg-[#21113b]/90 border border-white/10 px-6 py-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600 mx-auto flex items-center justify-center text-white shadow-xl shadow-fuchsia-950/50">
            <FolderOpen className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h3 className="text-base font-semibold text-white">
              {searchQuery.trim()
                ? 'No matching memories found'
                : isTrash
                ? 'Trash is empty'
                : 'Nothing here yet'}
            </h3>
            <p className="text-sm text-purple-200/70">
              {searchQuery.trim()
                ? 'Try clearing your search or switching media filters.'
                : isTrash
                ? 'Moved photos and videos stay here until you restore or permanently delete them.'
                : 'Upload photos or videos, or create a folder to organise your entries.'}
            </p>
          </div>
          {!isTrash && !searchQuery.trim() && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white text-sm font-semibold shadow-lg shadow-fuchsia-950/40 hover:brightness-110 transition-all whitespace-nowrap"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Upload Photos / Videos</span>
              </button>
              <button
                type="button"
                onClick={onOpenCreateFolder}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-white text-sm font-medium transition-colors whitespace-nowrap"
              >
                Create folder
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        /* Grid View */
        <div
          data-testid="media-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
        >
          {entries.map((entry) => {
            const folder = entry.folderId ? foldersById[entry.folderId] : undefined;
            const entryTag = tagsByEntryId[entry.id] ?? '';
            const isEditingQuick = editingEntryId === entry.id;
            return (
              <article
                key={entry.id}
                className="group rounded-2xl bg-[#21113b]/90 border border-white/10 hover:border-fuchsia-400/45 overflow-hidden transition-all duration-200 flex flex-col"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onOpenEntry(entry)}
                    aria-label={`Open ${entry.title}`}
                    className="w-full h-full block text-left focus-visible:outline-2 focus-visible:outline-fuchsia-400"
                  >
                    <MediaThumbnail entry={entry} className="w-full h-full" />
                  </button>

                  {/* Top-right Quick Actions */}
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
                    {!isTrash ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(entry)}
                          aria-label={
                            entry.isFavorite
                              ? `Remove ${entry.title} from Favorites`
                              : `Favorite ${entry.title}`
                          }
                          aria-pressed={entry.isFavorite}
                          className={`p-2 rounded-full backdrop-blur-md transition-colors ${
                            entry.isFavorite
                              ? 'bg-pink-500 text-white shadow-md'
                              : 'bg-black/50 text-white/85 hover:bg-black/75'
                          }`}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              entry.isFavorite ? 'fill-white' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveToTrash(entry)}
                          aria-label={`Move ${entry.title} to Trash`}
                          className="p-2 rounded-full bg-black/50 text-white/85 hover:bg-rose-600 hover:text-white backdrop-blur-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onRestoreEntry(entry)}
                          aria-label={`Restore ${entry.title}`}
                          className="p-2 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white backdrop-blur-md transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteForever(entry)}
                          aria-label={`Delete ${entry.title} forever`}
                          className="p-2 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white backdrop-blur-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Compact Folder Name + Glossy Blue Edit Box Footer */}
                {isEditingQuick ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void commitQuickEdit(entry);
                    }}
                    className="px-3 py-2 bg-[#17092b] border-t border-white/10 space-y-1.5"
                  >
                    <select
                      aria-label={`Folder for ${entry.title}`}
                      value={draftFolderId}
                      onChange={(e) => setDraftFolderId(e.target.value)}
                      className="w-full h-7 rounded-lg bg-[#251342] border border-white/15 px-2 text-xs text-white focus:outline-none focus:border-blue-400"
                    >
                      <option value="">No folder</option>
                      {availableFolders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        maxLength={60}
                        aria-label={`Tag for ${entry.title}`}
                        value={draftTag}
                        onChange={(e) => setDraftTag(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setEditingEntryId(null);
                          }
                        }}
                        placeholder="Add tag..."
                        className="flex-1 min-w-0 h-7 rounded-lg bg-[#251342] border border-blue-400/50 px-2.5 text-xs text-white placeholder:text-purple-200/45 focus:outline-none focus:border-blue-400"
                      />
                      <button
                        type="submit"
                        disabled={isSavingQuick}
                        aria-label={`Save tag for ${entry.title}`}
                        className="w-7 h-7 rounded-lg bg-gradient-to-b from-blue-400 via-blue-600 to-blue-800 border border-white/25 text-white flex items-center justify-center shrink-0 hover:brightness-110"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingEntryId(null)}
                        aria-label={`Cancel editing ${entry.title}`}
                        className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-purple-100 flex items-center justify-center shrink-0"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
                    <span
                      className={`text-xs sm:text-[13px] font-medium truncate min-w-0 max-w-[46%] ${
                        folder ? 'text-white/95' : 'text-purple-200/60'
                      }`}
                    >
                      {folder ? folder.name : 'No folder'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openQuickEdit(entry)}
                      aria-label={`Edit folder and tag for ${entry.title}`}
                      className="flex-1 min-w-[96px] max-w-[58%] h-8 rounded-lg bg-gradient-to-b from-blue-400 via-blue-600 to-blue-800 border border-white/25 px-2.5 flex items-center justify-between gap-2 shadow-[0_4px_14px_rgba(29,78,216,0.42),inset_0_1px_1px_rgba(255,255,255,0.4)] hover:brightness-110 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-fuchsia-400"
                    >
                      <span className="text-xs font-medium text-white truncate">
                        {entryTag}
                      </span>
                      <Pencil
                        className="w-3.5 h-3.5 text-white shrink-0 stroke-[2.2]"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        /* List View */
        <div
          data-testid="media-list"
          className="rounded-2xl bg-[#21113b]/90 border border-white/10 divide-y divide-white/8 overflow-hidden"
        >
          {entries.map((entry) => {
            const folder = entry.folderId ? foldersById[entry.folderId] : undefined;
            const entryTag = tagsByEntryId[entry.id] ?? '';
            return (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-white/5 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenEntry(entry)}
                  className="flex items-center gap-3.5 flex-1 min-w-0 text-left focus-visible:outline-2 focus-visible:outline-fuchsia-400 rounded-lg"
                >
                  <MediaThumbnail
                    entry={entry}
                    className="w-16 h-12 rounded-lg shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">
                      {entry.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-purple-200/65 tabular-nums mt-0.5">
                      <span>{entry.mediaType === 'video' ? 'Video' : 'Photo'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatFileSize(entry.fileSize)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDisplayDate(entry.capturedDate)}</span>
                      {folder && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-purple-100/85 truncate max-w-[140px]">
                            {folder.name}
                          </span>
                        </>
                      )}
                      {entryTag && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-300 truncate max-w-[140px]">
                            {entryTag}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isTrash ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(entry)}
                        aria-label={
                          entry.isFavorite
                            ? `Remove ${entry.title} from Favorites`
                            : `Favorite ${entry.title}`
                        }
                        aria-pressed={entry.isFavorite}
                        className={`p-2 rounded-lg transition-colors ${
                          entry.isFavorite
                            ? 'text-pink-400 bg-pink-500/15'
                            : 'text-purple-200/70 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            entry.isFavorite ? 'fill-pink-400' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveToTrash(entry)}
                        aria-label={`Move ${entry.title} to Trash`}
                        className="p-2 rounded-lg text-purple-200/70 hover:text-rose-300 hover:bg-rose-500/15 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onRestoreEntry(entry)}
                        aria-label={`Restore ${entry.title}`}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 text-xs font-medium transition-colors"
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteForever(entry)}
                        aria-label={`Delete ${entry.title} forever`}
                        className="px-3 py-1.5 rounded-lg bg-rose-600/25 hover:bg-rose-600/40 text-rose-200 text-xs font-medium transition-colors"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
