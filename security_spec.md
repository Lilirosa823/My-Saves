# Security Specification — My Saves

## 1. Data Invariants
1. Every `Folder` and `MediaEntry` document is strictly private to its `ownerId` (`request.auth.uid`), with verified email (`request.auth.token.email_verified == true`).
2. `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
3. Every `MediaEntry` assigned to a non-empty `folderId` must reference an existing `/folders/{folderId}` document owned by `request.auth.uid` on creation and folder reassignment.
4. All string fields enforce explicit `.size()` bounds matching `firebase-blueprint.json` (`name` <= 60, `title` <= 120, `note` <= 600, `mediaUrl` <= 500, `mimeType` <= 80, `capturedDate` YYYY-MM-DD).
5. All writes reject unknown/shadow fields via `keys().hasAll(...)` + `keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write to `/folders/{folderId}` or `/entries/{entryId}`.
2. Unverified email user attempting to create a folder or entry.
3. Identity spoofing: setting `ownerId` to another user's UID on create.
4. Ownership hijack: modifying `ownerId` or `createdAt` during an update.
5. Shadow field injection: adding `{ isAdmin: true }` or `{ sharedPublicly: true }` on create or update.
6. Junk ID poisoning: creating `/folders/` or `/entries/` with invalid characters (`../bad` or >128 chars).
7. Oversized payload poisoning: `note` > 600 chars or `name` > 60 chars or `title` > 120 chars.
8. Invalid enum injection: `mediaType: "executable"` or `color: "neon-hack"`.
9. Cross-user list scraping: querying `/entries` without `where('ownerId', '==', auth.uid)`.
10. Orphaned folder link: creating an entry with `folderId` pointing to a nonexistent or another user's folder.
11. Forged server timestamp: passing a past/future client timestamp instead of `request.time`.
12. Invalid `fileSize` type or negative/oversized `fileSize` (> 250MB).
