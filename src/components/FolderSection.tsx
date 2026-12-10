import { ChevronRight, Folder, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import type { FolderItem } from '../types/vault';
import { FOLDER_COLOR_META } from '../utils/vault';

interface FolderSectionProps {
  folders: FolderItem[];
  folderCounts: Record<string, number>;
  onOpenFolder: (folderId: string) => void;
  onCreateFolder: () => void;
  onEditFolder: (folder: FolderItem) => void;
  onDeleteFolder: (folder: FolderItem) => void;
}

export function FolderSection({
  folders,
  folderCounts,
  onOpenFolder,
  onCreateFolder,
  onEditFolder,
  onDeleteFolder,
}: FolderSectionProps) {
  return (
    <section aria-labelledby="folders-section-heading" className="space-y-3.5">
      <div className="flex items-center justify-between gap-4">
        <h2
          id="folders-section-heading"
          className="text-base font-semibold text-white"
        >
          Folders
        </h2>
        <button
          type="button"
          onClick={onCreateFolder}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-medium text-purple-100 transition-colors whitespace-nowrap"
        >
          <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>New folder</span>
        </button>
      </div>

      {folders.length === 0 ? (
        <div className="rounded-2xl bg-[#21113b]/85 border border-white/10 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600 mx-auto flex items-center justify-center text-white shadow-lg shadow-fuchsia-950/50">
            <Folder className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">No folders yet</p>
            <p className="text-xs text-purple-200/70">
              Create a folder to organise your photos and videos.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateFolder}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-gradient-to-r from-violet-600 to-pink-500 text-white text-xs font-semibold hover:brightness-110 transition-all"
          >
            Create folder
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {folders.map((folder) => {
            const colorMeta =
              FOLDER_COLOR_META[folder.color] ?? FOLDER_COLOR_META.violet;
            const count = folderCounts[folder.id] ?? 0;

            return (
              <div
                key={folder.id}
                className="group relative flex items-center justify-between gap-2 rounded-2xl bg-[#21113b]/90 border border-white/10 hover:border-fuchsia-400/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenFolder(folder.id)}
                  className="flex-1 flex items-center gap-3 p-4 text-left min-w-0 focus-visible:outline-2 focus-visible:outline-fuchsia-400 rounded-2xl"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/8 flex items-center justify-center shrink-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-full ${colorMeta.dotClass}`}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">
                      {folder.name}
                    </div>
                    <div className="text-xs text-purple-200/70 tabular-nums mt-0.5">
                      {count} {count === 1 ? 'entry' : 'entries'}
                    </div>
                  </div>
                  <ChevronRight
                    className="w-4 h-4 text-purple-300/60 group-hover:text-white transition-colors shrink-0"
                    aria-hidden="true"
                  />
                </button>

                <div className="flex items-center gap-1 pr-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditFolder(folder)}
                    aria-label={`Rename folder ${folder.name}`}
                    className="p-2 rounded-lg text-purple-200/60 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteFolder(folder)}
                    aria-label={`Delete folder ${folder.name}`}
                    className="p-2 rounded-lg text-purple-200/60 hover:text-rose-300 hover:bg-rose-500/15 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
