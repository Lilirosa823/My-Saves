export type FolderColor = 'violet' | 'pink' | 'amber' | 'emerald' | 'sky' | 'rose';

export type MediaType = 'photo' | 'video';

export type ActiveView =
  | 'home'
  | 'favorites'
  | 'trash'
  | 'on-this-day'
  | 'recent'
  | 'folder';

export type MediaFilter = 'all' | 'photo' | 'video';

export type ViewMode = 'grid' | 'list';

export interface FolderItem {
  id: string;
  name: string;
  color: FolderColor;
  createdAt: string;
  updatedAt: string;
}

export interface MediaEntry {
  id: string;
  title: string;
  note: string;
  mediaType: MediaType;
  mediaUrl: string;
  mimeType: string;
  fileSize: number;
  folderId: string;
  isFavorite: boolean;
  isTrashed: boolean;
  capturedDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}
