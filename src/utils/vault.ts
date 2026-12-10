import type {
  ActiveView,
  FolderColor,
  FolderItem,
  MediaEntry,
  MediaFilter,
} from '../types/vault';

export const FOLDER_NAME_MAX_LENGTH = 60;
export const ENTRY_TITLE_MAX_LENGTH = 120;
export const ENTRY_NOTE_MAX_LENGTH = 600;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const VALID_FOLDER_COLORS: readonly FolderColor[] = [
  'violet',
  'pink',
  'amber',
  'emerald',
  'sky',
  'rose',
] as const;

export const FOLDER_COLOR_META: Record<
  FolderColor,
  { label: string; dotClass: string; badgeBg: string; borderClass: string }
> = {
  violet: {
    label: 'Violet',
    dotClass: 'bg-violet-400',
    badgeBg: 'bg-violet-500/15 text-violet-200',
    borderClass: 'border-violet-500/30',
  },
  pink: {
    label: 'Pink',
    dotClass: 'bg-pink-400',
    badgeBg: 'bg-pink-500/15 text-pink-200',
    borderClass: 'border-pink-500/30',
  },
  amber: {
    label: 'Amber',
    dotClass: 'bg-amber-400',
    badgeBg: 'bg-amber-500/15 text-amber-200',
    borderClass: 'border-amber-500/30',
  },
  emerald: {
    label: 'Emerald',
    dotClass: 'bg-emerald-400',
    badgeBg: 'bg-emerald-500/15 text-emerald-200',
    borderClass: 'border-emerald-500/30',
  },
  sky: {
    label: 'Sky',
    dotClass: 'bg-sky-400',
    badgeBg: 'bg-sky-500/15 text-sky-200',
    borderClass: 'border-sky-500/30',
  },
  rose: {
    label: 'Rose',
    dotClass: 'bg-rose-400',
    badgeBg: 'bg-rose-500/15 text-rose-200',
    borderClass: 'border-rose-500/30',
  },
};

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function validateFolderName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'Please enter a folder name.';
  }
  if (trimmed.length > FOLDER_NAME_MAX_LENGTH) {
    return `Folder name must be ${FOLDER_NAME_MAX_LENGTH} characters or less.`;
  }
  return null;
}

export function validateEntryInput(
  title: string,
  note: string,
  capturedDate: string
): string | null {
  const trimmedTitle = title.trim();
  if (!trimmedTitle) {
    return 'Please provide a title for this memory.';
  }
  if (trimmedTitle.length > ENTRY_TITLE_MAX_LENGTH) {
    return `Title must be ${ENTRY_TITLE_MAX_LENGTH} characters or less.`;
  }
  if (note.trim().length > ENTRY_NOTE_MAX_LENGTH) {
    return `Note must be ${ENTRY_NOTE_MAX_LENGTH} characters or less.`;
  }
  if (!DATE_PATTERN.test(capturedDate)) {
    return 'Please select a valid date.';
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!DATE_PATTERN.test(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isOnThisDay(capturedDate: string, todayIso: string): boolean {
  if (!DATE_PATTERN.test(capturedDate) || !DATE_PATTERN.test(todayIso)) {
    return false;
  }
  return capturedDate.slice(5) === todayIso.slice(5);
}

export interface FilterEntriesOptions {
  view: ActiveView;
  folderId: string | null;
  mediaFilter: MediaFilter;
  searchQuery: string;
  todayIso: string;
  foldersById?: Record<string, FolderItem>;
  tagsByEntryId?: Record<string, string>;
}

export function filterEntries(
  entries: MediaEntry[],
  options: FilterEntriesOptions
): MediaEntry[] {
  const {
    view,
    folderId,
    mediaFilter,
    searchQuery,
    todayIso,
    foldersById = {},
    tagsByEntryId = {},
  } = options;
  const q = searchQuery.trim().toLowerCase();

  const filtered = entries.filter((entry) => {
    if (view === 'trash') {
      if (!entry.isTrashed) return false;
    } else {
      if (entry.isTrashed) return false;
    }

    if (view === 'favorites' && !entry.isFavorite) return false;
    if (view === 'on-this-day' && !isOnThisDay(entry.capturedDate, todayIso)) return false;
    if (view === 'folder' && entry.folderId !== (folderId ?? '')) return false;

    if (mediaFilter !== 'all' && entry.mediaType !== mediaFilter) {
      return false;
    }

    if (q) {
      const folderName = foldersById[entry.folderId]?.name?.toLowerCase() ?? '';
      const entryTag = tagsByEntryId[entry.id]?.toLowerCase() ?? '';
      const matchesTitle = entry.title.toLowerCase().includes(q);
      const matchesNote = entry.note.toLowerCase().includes(q);
      const matchesFolder = folderName.includes(q);
      const matchesTag = entryTag.includes(q);
      const matchesType = entry.mediaType.toLowerCase().includes(q);
      if (
        !matchesTitle &&
        !matchesNote &&
        !matchesFolder &&
        !matchesTag &&
        !matchesType
      ) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  if (view === 'recent') {
    return sorted.slice(0, 12);
  }
  return sorted;
}

export interface VaultStats {
  totalActive: number;
  totalPhotos: number;
  totalVideos: number;
  totalFolders: number;
  favoritesCount: number;
  trashCount: number;
  onThisDayCount: number;
  recentCount: number;
  folderCounts: Record<string, number>;
}

export function computeVaultStats(
  entries: MediaEntry[],
  folders: FolderItem[],
  todayIso: string
): VaultStats {
  const folderCounts: Record<string, number> = {};
  for (const folder of folders) {
    folderCounts[folder.id] = 0;
  }

  let totalActive = 0;
  let totalPhotos = 0;
  let totalVideos = 0;
  let favoritesCount = 0;
  let trashCount = 0;
  let onThisDayCount = 0;

  for (const entry of entries) {
    if (entry.isTrashed) {
      trashCount += 1;
      continue;
    }
    totalActive += 1;
    if (entry.mediaType === 'photo') totalPhotos += 1;
    if (entry.mediaType === 'video') totalVideos += 1;
    if (entry.isFavorite) favoritesCount += 1;
    if (isOnThisDay(entry.capturedDate, todayIso)) onThisDayCount += 1;
    if (entry.folderId && folderCounts[entry.folderId] !== undefined) {
      folderCounts[entry.folderId] += 1;
    }
  }

  return {
    totalActive,
    totalPhotos,
    totalVideos,
    totalFolders: folders.length,
    favoritesCount,
    trashCount,
    onThisDayCount,
    recentCount: Math.min(totalActive, 12),
    folderCounts,
  };
}

export function getDefaultSeedData(todayIso: string): {
  folders: FolderItem[];
  entries: MediaEntry[];
} {
  const nowIso = new Date().toISOString();
  const folderFunny: FolderItem = {
    id: 'folder-funny-haha',
    name: 'Funny haha',
    color: 'violet',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const folderTravel: FolderItem = {
    id: 'folder-travel-moments',
    name: 'Travel & Moments',
    color: 'pink',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const entries: MediaEntry[] = [
    {
      id: 'seed-coastal-sunset',
      title: 'Pacific Coast Golden Hour',
      note: 'Pulled over along the cliffs right as the sun dipped over the waves.',
      mediaType: 'photo',
      mediaUrl: '/src/assets/images/memory_coastal_sunset_1796891224048.jpg',
      mimeType: 'image/jpeg',
      fileSize: 428600,
      folderId: folderTravel.id,
      isFavorite: true,
      isTrashed: false,
      capturedDate: todayIso,
      createdAt: '2026-12-09T18:30:00.000Z',
      updatedAt: '2026-12-09T18:30:00.000Z',
    },
    {
      id: 'seed-mountain-hike',
      title: 'Sunrise Ridge Above the Clouds',
      note: 'Early morning trail climb with mist drifting through the pine valley.',
      mediaType: 'photo',
      mediaUrl: '/src/assets/images/memory_mountain_hike_1796891223411.jpg',
      mimeType: 'image/jpeg',
      fileSize: 512400,
      folderId: folderTravel.id,
      isFavorite: false,
      isTrashed: false,
      capturedDate: '2026-10-14',
      createdAt: '2026-12-08T09:15:00.000Z',
      updatedAt: '2026-12-08T09:15:00.000Z',
    },
    {
      id: 'seed-cozy-cafe',
      title: 'Rainy Evening Window Seat',
      note: 'Warm latte and city lights through rain-streaked glass.',
      mediaType: 'photo',
      mediaUrl: '/src/assets/images/memory_cozy_cafe_1796891223988.jpg',
      mimeType: 'image/jpeg',
      fileSize: 389200,
      folderId: folderTravel.id,
      isFavorite: true,
      isTrashed: false,
      capturedDate: '2026-11-21',
      createdAt: '2026-12-07T20:10:00.000Z',
      updatedAt: '2026-12-07T20:10:00.000Z',
    },
    {
      id: 'seed-funny-cat',
      title: 'Box Inspector General',
      note: 'Zero interest in the new bed, 100% committed to the delivery box.',
      mediaType: 'photo',
      mediaUrl: '/src/assets/images/memory_funny_cat_1796891223949.jpg',
      mimeType: 'image/jpeg',
      fileSize: 344800,
      folderId: folderFunny.id,
      isFavorite: false,
      isTrashed: false,
      capturedDate: todayIso,
      createdAt: '2026-12-06T14:45:00.000Z',
      updatedAt: '2026-12-06T14:45:00.000Z',
    },
  ];

  return {
    folders: [folderFunny, folderTravel],
    entries,
  };
}
