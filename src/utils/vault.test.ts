import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVaultStats,
  ENTRY_NOTE_MAX_LENGTH,
  ENTRY_TITLE_MAX_LENGTH,
  filterEntries,
  FOLDER_NAME_MAX_LENGTH,
  formatFileSize,
  getDefaultSeedData,
  isOnThisDay,
  validateEntryInput,
  validateFolderName,
} from './vault';
import type { FolderItem, MediaEntry } from '../types/vault';

test('validateFolderName enforces empty and max length bounds', () => {
  assert.ok(validateFolderName('   ') !== null);
  assert.ok(validateFolderName('a'.repeat(FOLDER_NAME_MAX_LENGTH + 1)) !== null);
  assert.equal(validateFolderName('Family Trip'), null);
});

test('validateEntryInput enforces title, note, and YYYY-MM-DD date rules', () => {
  assert.ok(validateEntryInput('', 'hello', '2026-12-10') !== null);
  assert.ok(validateEntryInput('a'.repeat(ENTRY_TITLE_MAX_LENGTH + 1), '', '2026-12-10') !== null);
  assert.ok(validateEntryInput('Valid', 'b'.repeat(ENTRY_NOTE_MAX_LENGTH + 1), '2026-12-10') !== null);
  assert.ok(validateEntryInput('Valid', 'Note', '12/10/2026') !== null);
  assert.equal(validateEntryInput('Sunset Clip', 'From the balcony', '2026-12-10'), null);
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(5 * 1024 * 1024), '5.0 MB');
});

test('isOnThisDay matches month and day across years', () => {
  assert.equal(isOnThisDay('2023-12-10', '2026-12-10'), true);
  assert.equal(isOnThisDay('2026-12-11', '2026-12-10'), false);
  assert.equal(isOnThisDay('bad-date', '2026-12-10'), false);
});

test('filterEntries and computeVaultStats handle views, folders, trash, and search', () => {
  const today = '2026-12-10';
  const seed = getDefaultSeedData(today);
  const videoEntry: MediaEntry = {
    id: 'vid-1',
    title: 'Birthday Cake Sparklers',
    note: 'Everyone singing together',
    mediaType: 'video',
    mediaUrl: '/api/files/sample.mp4',
    mimeType: 'video/mp4',
    fileSize: 4500000,
    folderId: seed.folders[0].id,
    isFavorite: true,
    isTrashed: false,
    capturedDate: '2025-12-10',
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  };
  const trashedEntry: MediaEntry = {
    id: 'trash-1',
    title: 'Blurry Outtake',
    note: 'Accidental pocket shot',
    mediaType: 'photo',
    mediaUrl: '/api/files/blurry.jpg',
    mimeType: 'image/jpeg',
    fileSize: 120000,
    folderId: '',
    isFavorite: true,
    isTrashed: true,
    capturedDate: '2026-01-01',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  const allEntries = [...seed.entries, videoEntry, trashedEntry];
  const foldersById: Record<string, FolderItem> = Object.fromEntries(
    seed.folders.map((f) => [f.id, f])
  );

  const stats = computeVaultStats(allEntries, seed.folders, today);
  assert.equal(stats.totalActive, 5);
  assert.equal(stats.totalPhotos, 4);
  assert.equal(stats.totalVideos, 1);
  assert.equal(stats.favoritesCount, 3); // trashed item excluded
  assert.equal(stats.trashCount, 1);
  assert.equal(stats.onThisDayCount, 3);
  assert.equal(stats.folderCounts[seed.folders[0].id], 2);

  const videosOnly = filterEntries(allEntries, {
    view: 'home',
    folderId: null,
    mediaFilter: 'video',
    searchQuery: '',
    todayIso: today,
    foldersById,
  });
  assert.equal(videosOnly.length, 1);
  assert.equal(videosOnly[0].id, 'vid-1');

  const searchByFolder = filterEntries(allEntries, {
    view: 'home',
    folderId: null,
    mediaFilter: 'all',
    searchQuery: 'funny haha',
    todayIso: today,
    foldersById,
  });
  assert.equal(searchByFolder.length, 2);

  const searchByTag = filterEntries(allEntries, {
    view: 'home',
    folderId: null,
    mediaFilter: 'all',
    searchQuery: 'urdu poetry',
    todayIso: today,
    foldersById,
    tagsByEntryId: { 'vid-1': 'Urdu Poetry' },
  });
  assert.equal(searchByTag.length, 1);
  assert.equal(searchByTag[0].id, 'vid-1');

  const trashItems = filterEntries(allEntries, {
    view: 'trash',
    folderId: null,
    mediaFilter: 'all',
    searchQuery: '',
    todayIso: today,
    foldersById,
  });
  assert.equal(trashItems.length, 1);
  assert.equal(trashItems[0].id, 'trash-1');
});
