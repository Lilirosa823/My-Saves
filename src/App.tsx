import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderModal } from './components/FolderModal';
import { FolderSection } from './components/FolderSection';
import { LightboxModal } from './components/LightboxModal';
import { MediaGallery } from './components/MediaGallery';
import { Sidebar } from './components/Sidebar';
import { SuggestionsRow } from './components/SuggestionsRow';
import { TopBar } from './components/TopBar';
import { UploadModal } from './components/UploadModal';
import { auth, googleProvider } from './firebase';
import {
  createCloudEntry,
  createCloudFolder,
  deleteCloudEntry,
  deleteCloudFolder,
  deleteUploadedFile,
  fetchCloudVault,
  generateSafeId,
  loadEntryTags,
  loadLocalVault,
  saveEntryTag,
  saveLocalVault,
  updateCloudEntryDetails,
  updateCloudEntryFavorite,
  updateCloudEntryMedia,
  updateCloudEntryTrashed,
  updateCloudFolder,
  uploadMediaFromUrl,
  uploadPreparedMediaFileToServer,
  type UploadedMediaResult,
} from './services/vaultStore';
import type {
  ActiveView,
  FolderColor,
  FolderItem,
  MediaEntry,
  MediaFilter,
  ViewMode,
} from './types/vault';
import {
  buildPastedFile,
  dataUrlToFile,
  deriveMediaTitle,
  extractImageSrcFromHtml,
  extractMediaFileFromClipboardData,
} from './utils/clipboard';
import {
  aliasRemoteMediaUrl,
  deleteLocalMediaBlob,
  deleteLocalMediaBlobStorageOnly,
  saveLocalMediaBlobFast,
} from './utils/localMediaStore';
import {
  optimizeImageFileForUpload,
  resolveMediaFileMimeAsync,
} from './utils/upload';
import {
  computeVaultStats,
  filterEntries,
  FOLDER_COLOR_META,
  getTodayIsoDate,
} from './utils/vault';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [folders, setFolders] = useState<FolderItem[]>(() => loadLocalVault().folders);
  const [entries, setEntries] = useState<MediaEntry[]>(() => loadLocalVault().entries);
  const [tagsByEntryId, setTagsByEntryId] = useState<Record<string, string>>(() =>
    loadEntryTags()
  );
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'upload' | 'paste'>('upload');
  const [pastedDraftFile, setPastedDraftFile] = useState<File | null>(null);
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderItem | null>(null);
  const [lightboxEntryId, setLightboxEntryId] = useState<string | null>(null);

  const entriesRef = useRef<MediaEntry[]>(entries);
  entriesRef.current = entries;
  const deletedEntryIdsRef = useRef<Set<string>>(new Set());
  const pendingCloudCreatesRef = useRef<Map<string, Promise<void>>>(new Map());

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Load cloud vault when signed in, or local vault when signed out
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      const local = loadLocalVault();
      setFolders(local.folders);
      setEntries(local.entries);
      return;
    }

    let cancelled = false;
    setIsLoadingCloud(true);
    setBannerError(null);

    fetchCloudVault(user.uid)
      .then((cloud) => {
        if (cancelled) return;
        setFolders(cloud.folders);
        setEntries(cloud.entries);
      })
      .catch((err) => {
        if (cancelled) return;
        setBannerError(
          err instanceof Error ? err.message : 'Unable to load cloud vault.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCloud(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Persist local vault changes when in local mode
  useEffect(() => {
    if (authReady && !user) {
      saveLocalVault(folders, entries);
    }
  }, [authReady, user, folders, entries]);

  const foldersById = useMemo(() => {
    const map: Record<string, FolderItem> = {};
    for (const f of folders) {
      map[f.id] = f;
    }
    return map;
  }, [folders]);

  const stats = useMemo(
    () => computeVaultStats(entries, folders, todayIso),
    [entries, folders, todayIso]
  );

  const visibleEntries = useMemo(
    () =>
      filterEntries(entries, {
        view: activeView,
        folderId: activeFolderId,
        mediaFilter,
        searchQuery,
        todayIso,
        foldersById,
        tagsByEntryId,
      }),
    [
      entries,
      activeView,
      activeFolderId,
      mediaFilter,
      searchQuery,
      todayIso,
      foldersById,
      tagsByEntryId,
    ]
  );

  const lightboxIndex = useMemo(
    () => visibleEntries.findIndex((e) => e.id === lightboxEntryId),
    [visibleEntries, lightboxEntryId]
  );
  const lightboxEntry =
    lightboxIndex >= 0 ? visibleEntries[lightboxIndex] : null;

  const activeFolder =
    activeView === 'folder' && activeFolderId
      ? foldersById[activeFolderId] ?? null
      : null;

  const handleSelectView = (view: ActiveView, folderId: string | null = null) => {
    setActiveView(view);
    setActiveFolderId(folderId);
  };

  const handleOpenUpload = () => {
    setUploadMode('upload');
    setPastedDraftFile(null);
    setIsUploadOpen(true);
  };

  const handleOpenPaste = async () => {
    let foundFile: File | null = null;
    if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const mediaType = item.types.find(
            (t) => t.startsWith('image/') || t.startsWith('video/')
          );
          if (mediaType) {
            const blob = await item.getType(mediaType);
            foundFile = buildPastedFile(blob);
            if (foundFile) break;
          }
          if (item.types.includes('text/html')) {
            const htmlBlob = await item.getType('text/html');
            const htmlText = await htmlBlob.text();
            const imgSrc = extractImageSrcFromHtml(htmlText);
            if (imgSrc) {
              foundFile = dataUrlToFile(imgSrc);
              if (foundFile) break;
            }
          }
        }
      } catch {
        // Fallback cleanly to paste prompt dialog when browser blocks clipboard.read
      }
    }
    setUploadMode('paste');
    setPastedDraftFile(foundFile);
    setIsUploadOpen(true);
  };

  useEffect(() => {
    const onGlobalPaste = async (e: ClipboardEvent) => {
      if (isUploadOpen || isFolderModalOpen || lightboxEntryId) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const directFile = extractMediaFileFromClipboardData(e.clipboardData);
      if (directFile) {
        e.preventDefault();
        setUploadMode('paste');
        setPastedDraftFile(directFile);
        setIsUploadOpen(true);
        return;
      }
      const rawFirst = e.clipboardData?.files?.[0];
      if (rawFirst) {
        const resolved = await resolveMediaFileMimeAsync(rawFirst);
        if (
          resolved.type.startsWith('image/') ||
          resolved.type.startsWith('video/')
        ) {
          e.preventDefault();
          setUploadMode('paste');
          setPastedDraftFile(resolved);
          setIsUploadOpen(true);
          return;
        }
      }
      const html = e.clipboardData?.getData('text/html') || '';
      const htmlSrc = extractImageSrcFromHtml(html);
      if (htmlSrc) {
        const decoded = dataUrlToFile(htmlSrc);
        if (decoded) {
          e.preventDefault();
          setUploadMode('paste');
          setPastedDraftFile(decoded);
          setIsUploadOpen(true);
        }
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [isUploadOpen, isFolderModalOpen, lightboxEntryId]);

  const handleSignIn = async () => {
    setBannerError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Google sign-in failed.'
      );
    }
  };

  const handleSignOut = async () => {
    setBannerError(null);
    try {
      await signOut(auth);
      setActiveView('home');
      setActiveFolderId(null);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Could not sign out.'
      );
    }
  };

  const handleSaveFolder = async (
    name: string,
    color: FolderColor,
    editingId?: string
  ) => {
    const nowIso = new Date().toISOString();
    if (editingId) {
      if (user) {
        await updateCloudFolder(editingId, name, color);
      }
      setFolders((prev) =>
        prev.map((f) =>
          f.id === editingId ? { ...f, name, color, updatedAt: nowIso } : f
        )
      );
      return;
    }

    const newId = generateSafeId('folder');
    const newFolder: FolderItem = {
      id: newId,
      name,
      color,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (user) {
      await createCloudFolder(user.uid, newId, name, color);
    }
    setFolders((prev) => [...prev, newFolder]);
  };

  const handleDeleteFolder = async (folder: FolderItem) => {
    const entriesInFolder = entries.filter((e) => e.folderId === folder.id);
    if (user) {
      await deleteCloudFolder(folder.id, entriesInFolder);
    }
    setFolders((prev) => prev.filter((f) => f.id !== folder.id));
    setEntries((prev) =>
      prev.map((e) =>
        e.folderId === folder.id ? { ...e, folderId: '' } : e
      )
    );
    if (activeView === 'folder' && activeFolderId === folder.id) {
      setActiveView('home');
      setActiveFolderId(null);
    }
  };

  const saveUploadedResultAsEntry = async (
    uploaded: UploadedMediaResult,
    isPaste: boolean
  ): Promise<MediaEntry> => {
    const nowIso = new Date().toISOString();
    const targetFolderId =
      activeView === 'folder' && activeFolderId ? activeFolderId : '';
    const newEntry: MediaEntry = {
      id: generateSafeId('entry'),
      title: deriveMediaTitle(uploaded.originalName, uploaded.mediaType, isPaste),
      note: '',
      mediaType: uploaded.mediaType,
      mediaUrl: uploaded.url,
      mimeType: uploaded.mimeType,
      fileSize: uploaded.size,
      folderId: targetFolderId,
      isFavorite: false,
      isTrashed: false,
      capturedDate: getTodayIsoDate(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (user) {
      await createCloudEntry(user.uid, newEntry);
    }
    setEntries((prev) => [newEntry, ...prev]);
    return newEntry;
  };

  const syncUploadedEntryInBackground = (
    initialEntry: MediaEntry,
    localUrl: string,
    preparedFile: File,
    ownerUid: string | null
  ) => {
    const syncTask = (async () => {
      const remote = await uploadPreparedMediaFileToServer(preparedFile).catch(
        () => null
      );

      if (deletedEntryIdsRef.current.has(initialEntry.id)) {
        if (remote) {
          void deleteUploadedFile(remote.url);
        }
        void deleteLocalMediaBlob(localUrl);
        return;
      }

      let resolvedMedia = {
        mediaUrl: localUrl,
        mimeType: initialEntry.mimeType,
        fileSize: initialEntry.fileSize,
      };

      if (remote) {
        aliasRemoteMediaUrl(remote.url, localUrl);
        resolvedMedia = {
          mediaUrl: remote.url,
          mimeType: remote.mimeType,
          fileSize: remote.size,
        };
        setEntries((prev) =>
          prev.map((e) =>
            e.id === initialEntry.id ? { ...e, ...resolvedMedia } : e
          )
        );
        void deleteLocalMediaBlobStorageOnly(localUrl);
      }

      if (ownerUid) {
        const latest =
          entriesRef.current.find((e) => e.id === initialEntry.id) ??
          initialEntry;
        await createCloudEntry(ownerUid, { ...latest, ...resolvedMedia });
      }
    })().finally(() => {
      pendingCloudCreatesRef.current.delete(initialEntry.id);
    });

    pendingCloudCreatesRef.current.set(initialEntry.id, syncTask);
  };

  const handleInstantSaveFile = async (
    rawFile: File,
    isPaste: boolean,
    onProgress: (percent: number) => void
  ): Promise<MediaEntry> => {
    const resolved = await resolveMediaFileMimeAsync(rawFile);
    if (!resolved.type.startsWith('image/') && !resolved.type.startsWith('video/')) {
      throw new Error('Only photo and video files are supported.');
    }

    const prepared = await optimizeImageFileForUpload(resolved);
    const localResult = saveLocalMediaBlobFast(prepared);
    const nowIso = new Date().toISOString();
    const targetFolderId =
      activeView === 'folder' && activeFolderId ? activeFolderId : '';

    const newEntry: MediaEntry = {
      id: generateSafeId('entry'),
      title: deriveMediaTitle(localResult.originalName, localResult.mediaType, isPaste),
      note: '',
      mediaType: localResult.mediaType,
      mediaUrl: localResult.url,
      mimeType: localResult.mimeType,
      fileSize: localResult.size,
      folderId: targetFolderId,
      isFavorite: false,
      isTrashed: false,
      capturedDate: getTodayIsoDate(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setEntries((prev) => [newEntry, ...prev]);
    onProgress(100);

    syncUploadedEntryInBackground(
      newEntry,
      localResult.url,
      prepared,
      user?.uid ?? null
    );
    return newEntry;
  };

  const handleInstantSaveUrl = async (url: string): Promise<MediaEntry> => {
    const uploaded = await uploadMediaFromUrl(url);
    return saveUploadedResultAsEntry(uploaded, true);
  };

  const awaitPendingCreate = async (entryId: string) => {
    const pending = pendingCloudCreatesRef.current.get(entryId);
    if (pending) {
      await pending.catch(() => {});
    }
  };

  const handleToggleFavorite = async (entry: MediaEntry) => {
    const nextVal = !entry.isFavorite;
    setEntries((prev) =>
      prev.map((e) => (e.id === entry.id ? { ...e, isFavorite: nextVal } : e))
    );
    if (user) {
      await awaitPendingCreate(entry.id);
      await updateCloudEntryFavorite(entry.id, nextVal);
    }
  };

  const handleMoveToTrash = async (entry: MediaEntry) => {
    setEntries((prev) =>
      prev.map((e) => (e.id === entry.id ? { ...e, isTrashed: true } : e))
    );
    if (user) {
      await awaitPendingCreate(entry.id);
      await updateCloudEntryTrashed(entry.id, true);
    }
  };

  const handleRestoreEntry = async (entry: MediaEntry) => {
    setEntries((prev) =>
      prev.map((e) => (e.id === entry.id ? { ...e, isTrashed: false } : e))
    );
    if (user) {
      await awaitPendingCreate(entry.id);
      await updateCloudEntryTrashed(entry.id, false);
    }
  };

  const handleDeleteForever = async (entry: MediaEntry) => {
    deletedEntryIdsRef.current.add(entry.id);
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    await awaitPendingCreate(entry.id);
    if (user) {
      await deleteCloudEntry(entry.id);
    }
    await deleteUploadedFile(entry.mediaUrl);
  };

  const handleEmptyTrash = async () => {
    const trashed = entries.filter((e) => e.isTrashed);
    for (const item of trashed) {
      deletedEntryIdsRef.current.add(item.id);
    }
    setEntries((prev) => prev.filter((e) => !e.isTrashed));
    for (const item of trashed) {
      await awaitPendingCreate(item.id);
      if (user) {
        await deleteCloudEntry(item.id);
      }
      await deleteUploadedFile(item.mediaUrl);
    }
  };

  const handleUpdateDetails = async (
    entryId: string,
    updates: {
      title: string;
      note: string;
      capturedDate: string;
      folderId: string;
    }
  ) => {
    const nowIso = new Date().toISOString();
    setEntries((prev) =>
      prev.map((e) =>
        e.id === entryId ? { ...e, ...updates, updatedAt: nowIso } : e
      )
    );
    if (user) {
      await awaitPendingCreate(entryId);
      await updateCloudEntryDetails(entryId, updates);
    }
  };

  const handleQuickUpdateFolderAndTag = async (
    entry: MediaEntry,
    nextFolderId: string,
    nextTag: string
  ) => {
    const updatedTags = saveEntryTag(entry.id, nextTag);
    setTagsByEntryId(updatedTags);
    if (nextFolderId !== entry.folderId) {
      await handleUpdateDetails(entry.id, {
        title: entry.title,
        note: entry.note,
        capturedDate: entry.capturedDate,
        folderId: nextFolderId,
      });
    }
  };

  const handleSaveEditedMedia = async (
    entryId: string,
    blob: Blob,
    filename: string
  ) => {
    const rawFile = new File([blob], filename, {
      type: blob.type || 'image/jpeg',
    });
    const prepared = await optimizeImageFileForUpload(rawFile);
    const localResult = saveLocalMediaBlobFast(prepared);
    const nowIso = new Date().toISOString();

    setEntries((prev) =>
      prev.map((e) =>
        e.id === entryId
          ? {
              ...e,
              mediaUrl: localResult.url,
              mimeType: localResult.mimeType,
              fileSize: localResult.size,
              updatedAt: nowIso,
            }
          : e
      )
    );

    const ownerUid = user?.uid ?? null;
    void (async () => {
      const remote = await uploadPreparedMediaFileToServer(prepared).catch(
        () => null
      );
      if (deletedEntryIdsRef.current.has(entryId)) {
        if (remote) void deleteUploadedFile(remote.url);
        void deleteLocalMediaBlob(localResult.url);
        return;
      }

      const finalUpdates = remote
        ? {
            mediaUrl: remote.url,
            mimeType: remote.mimeType,
            fileSize: remote.size,
          }
        : {
            mediaUrl: localResult.url,
            mimeType: localResult.mimeType,
            fileSize: localResult.size,
          };

      if (remote) {
        aliasRemoteMediaUrl(remote.url, localResult.url);
        setEntries((prev) =>
          prev.map((e) =>
            e.id === entryId ? { ...e, ...finalUpdates } : e
          )
        );
        void deleteLocalMediaBlobStorageOnly(localResult.url);
      }

      if (ownerUid) {
        await awaitPendingCreate(entryId);
        await updateCloudEntryMedia(entryId, finalUpdates);
      }
    })();
  };

  const pageHeading = (() => {
    if (activeView === 'favorites') return 'Favorites';
    if (activeView === 'trash') return 'Trash';
    if (activeView === 'on-this-day') return 'On this day';
    if (activeView === 'recent') return 'Recent uploads';
    if (activeView === 'folder') return activeFolder?.name || 'Folder';
    return 'Home';
  })();

  const pageSubtitle = (() => {
    if (activeView === 'home') {
      return `${stats.totalActive} ${
        stats.totalActive === 1 ? 'entry' : 'entries'
      } · ${stats.totalFolders} ${
        stats.totalFolders === 1 ? 'folder' : 'folders'
      }`;
    }
    const count = visibleEntries.length;
    return `${count} ${count === 1 ? 'entry' : 'entries'}`;
  })();

  return (
    <div className="min-h-screen flex bg-[radial-gradient(ellipse_at_top_right,_#2f1557_0%,_#180b2d_48%,_#110720_100%)] text-slate-100">
      <Sidebar
        activeView={activeView}
        activeFolderId={activeFolderId}
        folders={folders}
        stats={stats}
        user={user}
        authLoading={!authReady}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onSelectView={handleSelectView}
        onOpenCreateFolder={() => {
          setEditingFolder(null);
          setIsFolderModalOpen(true);
        }}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          searchQuery={searchQuery}
          viewMode={viewMode}
          onSearchChange={setSearchQuery}
          onViewModeChange={setViewMode}
          onOpenUpload={handleOpenUpload}
          onOpenPaste={handleOpenPaste}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-7 py-6 sm:py-8 max-w-[1320px] w-full mx-auto space-y-8">
          {bannerError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-xl bg-rose-500/15 border border-rose-500/35 px-4 py-3 text-sm text-rose-200"
            >
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="text-xs font-semibold underline underline-offset-2 shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Page Title Bar */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              {activeView !== 'home' && (
                <button
                  type="button"
                  onClick={() => handleSelectView('home', null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-purple-200/75 hover:text-white transition-colors mb-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back to Home</span>
                </button>
              )}
              <div className="flex items-center gap-3">
                {activeFolder && (
                  <span
                    className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                      (
                        FOLDER_COLOR_META[activeFolder.color] ??
                        FOLDER_COLOR_META.violet
                      ).dotClass
                    }`}
                    aria-hidden="true"
                  />
                )}
                <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  {pageHeading}
                </h1>
              </div>
              <p className="text-sm text-purple-200/70 tabular-nums">
                {pageSubtitle}
              </p>
            </div>

            {activeView === 'folder' && activeFolder && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingFolder(activeFolder);
                    setIsFolderModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-semibold text-white transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Rename</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteFolder(activeFolder)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-200 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete folder</span>
                </button>
              </div>
            )}

            {activeView === 'trash' && stats.trashCount > 0 && (
              <button
                type="button"
                onClick={handleEmptyTrash}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/35 text-xs font-semibold text-rose-100 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Empty Trash</span>
              </button>
            )}
          </div>

          {/* Suggestions Section (visible on Home, On This Day, and Recent) */}
          {(activeView === 'home' ||
            activeView === 'on-this-day' ||
            activeView === 'recent') && (
            <SuggestionsRow
              activeView={activeView}
              stats={stats}
              onSelectView={(v) => handleSelectView(v, null)}
            />
          )}

          {isLoadingCloud ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-56 rounded-2xl bg-white/5 border border-white/10 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {/* Media Gallery */}
              <MediaGallery
                entries={visibleEntries}
                folders={folders}
                foldersById={foldersById}
                tagsByEntryId={tagsByEntryId}
                activeView={activeView}
                viewMode={viewMode}
                mediaFilter={mediaFilter}
                searchQuery={searchQuery}
                onMediaFilterChange={setMediaFilter}
                onOpenEntry={(entry) => setLightboxEntryId(entry.id)}
                onToggleFavorite={handleToggleFavorite}
                onMoveToTrash={handleMoveToTrash}
                onRestoreEntry={handleRestoreEntry}
                onDeleteForever={handleDeleteForever}
                onQuickUpdateFolderAndTag={handleQuickUpdateFolderAndTag}
                onOpenUpload={handleOpenUpload}
                onOpenCreateFolder={() => {
                  setEditingFolder(null);
                  setIsFolderModalOpen(true);
                }}
              />

              {/* Folders Section on Home */}
              {activeView === 'home' && (
                <FolderSection
                  folders={folders}
                  folderCounts={stats.folderCounts}
                  onOpenFolder={(fid) => handleSelectView('folder', fid)}
                  onCreateFolder={() => {
                    setEditingFolder(null);
                    setIsFolderModalOpen(true);
                  }}
                  onEditFolder={(folder) => {
                    setEditingFolder(folder);
                    setIsFolderModalOpen(true);
                  }}
                  onDeleteFolder={handleDeleteFolder}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <UploadModal
        isOpen={isUploadOpen}
        mode={uploadMode}
        initialFile={pastedDraftFile}
        onClose={() => {
          setIsUploadOpen(false);
          setPastedDraftFile(null);
        }}
        onSubmitFile={handleInstantSaveFile}
        onSubmitUrl={handleInstantSaveUrl}
      />

      <FolderModal
        isOpen={isFolderModalOpen}
        editingFolder={editingFolder}
        onClose={() => {
          setIsFolderModalOpen(false);
          setEditingFolder(null);
        }}
        onSave={handleSaveFolder}
      />

      <LightboxModal
        entry={lightboxEntry}
        folders={folders}
        hasPrev={lightboxIndex > 0}
        hasNext={
          lightboxIndex >= 0 && lightboxIndex < visibleEntries.length - 1
        }
        onClose={() => setLightboxEntryId(null)}
        onPrev={() => {
          if (lightboxIndex > 0) {
            setLightboxEntryId(visibleEntries[lightboxIndex - 1].id);
          }
        }}
        onNext={() => {
          if (lightboxIndex < visibleEntries.length - 1) {
            setLightboxEntryId(visibleEntries[lightboxIndex + 1].id);
          }
        }}
        onToggleFavorite={handleToggleFavorite}
        onMoveToTrash={handleMoveToTrash}
        onRestore={handleRestoreEntry}
        onDeleteForever={handleDeleteForever}
        onUpdateDetails={handleUpdateDetails}
        onSaveEditedMedia={handleSaveEditedMedia}
      />
    </div>
  );
}
