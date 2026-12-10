import type { User } from 'firebase/auth';
import {
  ChevronRight,
  Cloud,
  FolderPlus,
  Heart,
  Home,
  Images,
  LogIn,
  LogOut,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveView, FolderItem } from '../types/vault';
import { FOLDER_COLOR_META, type VaultStats } from '../utils/vault';

interface SidebarProps {
  activeView: ActiveView;
  activeFolderId: string | null;
  folders: FolderItem[];
  stats: VaultStats;
  user: User | null;
  authLoading: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: ActiveView, folderId?: string | null) => void;
  onOpenCreateFolder: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  activeView,
  activeFolderId,
  folders,
  stats,
  user,
  authLoading,
  isMobileOpen,
  onCloseMobile,
  onSelectView,
  onOpenCreateFolder,
  onSignIn,
  onSignOut,
}: SidebarProps) {
  const navContent = (
    <div className="flex flex-col h-full bg-[#190d2e] border-r border-white/10 text-slate-100 select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-3 px-5 pt-6 pb-5">
        <button
          type="button"
          onClick={() => {
            onSelectView('home', null);
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left group focus-visible:outline-2 focus-visible:outline-fuchsia-400 rounded-xl"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 via-pink-500 to-violet-600 flex items-center justify-center shadow-lg shadow-fuchsia-950/50 shrink-0">
            <Images className="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-white whitespace-nowrap">
              My Saves
            </div>
            <p className="text-xs text-purple-200/70 truncate">
              Your safe, sorted memories
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 rounded-lg text-purple-200 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Main navigation" className="px-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            onSelectView('home', null);
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
            activeView === 'home' || activeView === 'on-this-day' || activeView === 'recent'
              ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white shadow-md shadow-fuchsia-950/40'
              : 'text-purple-100/80 hover:text-white hover:bg-white/5'
          }`}
        >
          <span className="flex items-center gap-3">
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Home</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectView('favorites', null);
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
            activeView === 'favorites'
              ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white shadow-md shadow-fuchsia-950/40'
              : 'text-purple-100/80 hover:text-white hover:bg-white/5'
          }`}
        >
          <span className="flex items-center gap-3">
            <Heart className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Favorites</span>
          </span>
          <span className="text-xs font-medium tabular-nums text-purple-200/80 px-2 py-0.5 rounded-md bg-white/10">
            {stats.favoritesCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectView('trash', null);
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
            activeView === 'trash'
              ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white shadow-md shadow-fuchsia-950/40'
              : 'text-purple-100/80 hover:text-white hover:bg-white/5'
          }`}
        >
          <span className="flex items-center gap-3">
            <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Trash</span>
          </span>
          <span className="text-xs font-medium tabular-nums text-purple-200/80 px-2 py-0.5 rounded-md bg-white/10">
            {stats.trashCount}
          </span>
        </button>
      </nav>

      {/* Folders Section */}
      <div className="mt-7 px-3 flex-1 overflow-y-auto">
        <div className="flex items-center justify-between px-2 mb-2">
          <span className="text-xs font-semibold tracking-wider text-purple-300/70">
            Folders
          </span>
          <button
            type="button"
            onClick={onOpenCreateFolder}
            aria-label="Create new folder"
            className="p-1.5 rounded-lg text-purple-200/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <FolderPlus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-1">
          {folders.length === 0 ? (
            <p className="px-2 py-2 text-xs text-purple-200/50">
              No folders yet
            </p>
          ) : (
            folders.map((folder) => {
              const colorMeta = FOLDER_COLOR_META[folder.color] ?? FOLDER_COLOR_META.violet;
              const isSelected = activeView === 'folder' && activeFolderId === folder.id;
              const count = stats.folderCounts[folder.id] ?? 0;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    onSelectView('folder', folder.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-colors ${
                    isSelected
                      ? 'bg-white/12 text-white font-medium'
                      : 'text-purple-100/80 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0 text-xs text-purple-200/60 tabular-nums">
                    <span>{count}</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Cloud Sync Footer */}
      <div className="p-4 border-t border-white/10">
        {authLoading ? (
          <div className="h-12 rounded-xl bg-white/5 animate-pulse" />
        ) : user ? (
          <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white/5 border border-white/10">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-violet-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {user.displayName || 'My Account'}
                </div>
                <div className="flex items-center gap-1 text-[11px] text-emerald-300/90 truncate">
                  <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Cloud synced</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-purple-200/70 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-semibold text-white transition-colors whitespace-nowrap"
          >
            <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Sign in to sync vault</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
