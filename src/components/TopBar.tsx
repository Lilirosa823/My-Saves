import {
  ClipboardPaste,
  LayoutGrid,
  List,
  Menu,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { ViewMode } from '../types/vault';

interface TopBarProps {
  searchQuery: string;
  viewMode: ViewMode;
  onSearchChange: (value: string) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onOpenUpload: () => void;
  onOpenPaste: () => void;
  onOpenMobileMenu: () => void;
}

export function TopBar({
  searchQuery,
  viewMode,
  onSearchChange,
  onViewModeChange,
  onOpenUpload,
  onOpenPaste,
  onOpenMobileMenu,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#160a29]/90 backdrop-blur-md border-b border-white/10 px-4 sm:px-7 py-2.5 sm:py-3.5">
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-5">
        {/* Mobile menu trigger + brand title on <sm */}
        <div className="flex items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-purple-100 transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <span className="sm:hidden text-sm font-bold text-white whitespace-nowrap">
            My Saves
          </span>
        </div>

        {/* Search bar: full width second row on mobile (<sm), inline on sm+ */}
        <div className="order-3 sm:order-1 w-full sm:w-auto sm:flex-1 sm:max-w-xl min-w-0">
          <div className="relative w-full">
            <label htmlFor="vault-search-input" className="sr-only">
              Search files and notes
            </label>
            <Search
              className="w-4 h-4 text-purple-200/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="vault-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search files and notes"
              className="w-full h-9 sm:h-10 pl-10 pr-9 rounded-full bg-[#241342]/90 border border-white/12 text-sm text-white placeholder:text-purple-200/55 focus:outline-none focus:border-fuchsia-400/70 focus:ring-2 focus:ring-fuchsia-500/20 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-purple-200/70 hover:text-white hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Upload + Paste CTAs & Grid/List segmented toggle */}
        <div className="order-2 flex items-center gap-1.5 sm:gap-2.5 shrink-0 ml-auto sm:ml-0">
          <button
            type="button"
            onClick={onOpenUpload}
            aria-label="Upload photo or video"
            className="inline-flex items-center gap-1.5 px-3 sm:px-4.5 h-9 sm:h-10 rounded-full bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-fuchsia-900/35 hover:brightness-110 active:scale-[0.99] transition-all whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
            <span>Upload</span>
          </button>

          <button
            type="button"
            onClick={onOpenPaste}
            aria-label="Paste photo or video"
            className="inline-flex items-center gap-1.5 px-3 sm:px-4.5 h-9 sm:h-10 rounded-full bg-gradient-to-r from-fuchsia-600 via-pink-500 to-rose-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-pink-900/35 hover:brightness-110 active:scale-[0.99] transition-all whitespace-nowrap shrink-0"
          >
            <ClipboardPaste
              className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
              aria-hidden="true"
            />
            <span>Paste</span>
          </button>

          <div
            role="group"
            aria-label="Gallery layout"
            className="flex items-center p-1 rounded-full bg-[#241342] border border-white/12 shrink-0"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              className={`p-1.5 sm:p-2 rounded-full transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white text-[#1a0d2e] shadow-sm'
                  : 'text-purple-200/75 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              className={`p-1.5 sm:p-2 rounded-full transition-colors ${
                viewMode === 'list'
                  ? 'bg-white text-[#1a0d2e] shadow-sm'
                  : 'text-purple-200/75 hover:text-white'
              }`}
            >
              <List className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
