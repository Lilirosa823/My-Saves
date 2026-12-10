import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FolderColor, FolderItem } from '../types/vault';
import {
  FOLDER_COLOR_META,
  FOLDER_NAME_MAX_LENGTH,
  VALID_FOLDER_COLORS,
  validateFolderName,
} from '../utils/vault';

interface FolderModalProps {
  isOpen: boolean;
  editingFolder: FolderItem | null;
  onClose: () => void;
  onSave: (name: string, color: FolderColor, editingId?: string) => Promise<void>;
}

export function FolderModal({
  isOpen,
  editingFolder,
  onClose,
  onSave,
}: FolderModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<FolderColor>('violet');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(editingFolder?.name ?? '');
      setColor(editingFolder?.color ?? 'violet');
      setError(null);
    }
  }, [isOpen, editingFolder]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateFolderName(name);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSave(name.trim(), color, editingFolder?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save folder.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#1f1037] border border-white/12 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 id="folder-modal-title" className="text-lg font-bold text-white">
            {editingFolder ? 'Rename Folder' : 'Create New Folder'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close folder dialog"
            className="p-1.5 rounded-lg text-purple-200/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-1.5">
            <label
              htmlFor="folder-name-input"
              className="block text-xs font-semibold text-purple-100"
            >
              Folder name
            </label>
            <input
              id="folder-name-input"
              type="text"
              autoFocus
              maxLength={FOLDER_NAME_MAX_LENGTH}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Summer Trip, Family, Funny Clips"
              className="w-full h-10 px-3.5 rounded-xl bg-[#150a26] border border-white/15 text-sm text-white placeholder:text-purple-200/45 focus:outline-none focus:border-fuchsia-400"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold text-purple-100">
              Folder color
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {VALID_FOLDER_COLORS.map((c) => {
                const meta = FOLDER_COLOR_META[c];
                const selected = color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={`${meta.label} color`}
                    aria-pressed={selected}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-white/15 border-white text-white'
                        : 'bg-[#150a26] border-white/10 text-purple-200/75 hover:text-white'
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${meta.dotClass}`}
                      aria-hidden="true"
                    />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-white/8 hover:bg-white/14 text-xs font-semibold text-purple-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white text-xs font-semibold shadow-lg hover:brightness-110 disabled:opacity-60 transition-all"
            >
              {isSaving
                ? 'Saving...'
                : editingFolder
                ? 'Save Folder'
                : 'Create Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
