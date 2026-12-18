# Offline copy: design

- **Date:** 2026-12-16
- **Status:** Design approved in conversation; not yet planned or built.
- **Scope:** With no connection, Nestead opens and shows what this device last saw: the board, the shopping list, recipes with their photos, Shows, Addresses and the family page. View only: edits are tried as usual and say so when they could not be saved. Every launch opens from the device's copy, online or not, and fresh rows replace it as they arrive.

## 1. Problem

Nestead is fully online. Since 144bf6a the service worker keeps the page and the files it starts with, so a launch with no connection draws the app, but then:

- **Rows exist only in memory.** `CachedCollection` (`src/data/cache.ts`) holds them for the life of the tab; a new launch has nothing until the network answers.
- **The launch stops at the membership read.** `watchUser()` still names the stored user offline (9a860df), but `openFamily()` waits on `account.readMembership()`, which fails, so the person sees LoadFailed and nothing else (`src/auth/accountSession.tsx`).
- **Most pages' code is not kept.** Shopping list, recipes, cook mode, Shows, History, Family and the Hebrew strings are `lazy()` chunks; the worker keeps only the start files, and the HTTP cache may or may not have the rest.
- **Edits fail silently.** A write that fails is undone on screen with no message, so a tick made offline un-ticks by itself (open follow-up from 2026-10-10).
- **Photos do not load.** Recipe photos are signed URLs valid for 55 minutes; show posters are on Amazon's servers.

## 2. Decisions

- **D1 View only.** Offline, the app shows the last state. Buttons stay as they are and edits are tried; one that fails for want of a connection is undone with a short message. Queuing edits to send later is a separate, later project.
- **D2 Every launch opens from the saved copy**, online or not, and fresh rows replace it as they land. Rejected: using the copy only when reads fail (online launches stay as slow as today, and a hung connection waits 4 s or more before showing anything).
- **D3 Recipe photos are kept; show posters are not.** Posters live on another site and load as plain `<img>`s; kept that way they are opaque responses, which Chrome counts as about 7 MB of quota each whatever their size. A poster that does not load already falls back to its no-poster look (`Poster.tsx` `onError`).
- **D4 The row cache saves to the device** behind a `SavedCopy` interface, in IndexedDB. Rejected: the service worker replaying Supabase's answers (it would name Supabase outside `src/data/supabase/`, key answers by URL rather than user so a second person on the device could see the first one's family, and make old answers look fresh); a synced on-device database such as PowerSync or RxDB (replaces the cache, adds a third-party service, sized for offline edits rather than viewing).
- **D5 Saved rows count as `loaded`.** They came from a real read, so a screen shows them rather than LoadFailed. A new snapshot field, `savedAt`, says they are from an earlier visit. `failed && !loaded` still means there is nothing to show.
- **D6 The copy belongs to one user and follows "remember me".** Kept per user; opening for one user deletes any other user's copy; sign-out, or a session the server refuses, wipes it all; with "remember me" off nothing is saved.
- **D7 A copy saved under another row shape is dropped.** The build stamps the copy with a fingerprint of `src/domain/types.ts`. Rejected: the build id, which would drop the copy on every deploy, and leaves nothing for an offline launch after the worker kept a newer build in the background (a hung launch opens the kept build N, finishes downloading N+1, and the next, offline, launch opens N+1 with N's copy).
- **D8 The service worker keeps the whole build**, not just the start files, so every page opens offline.
- **D9 Downloading only what changed is the next plan, not this one.** Measured today (`docs/PERFORMANCE.md`): every launch reads every table again (144 KB typical, 811 KB heavy), every edit re-reads its own table although the server returned the row, and another device's edit re-reads the whole table although realtime carried the row. Fixing that changes the `Collection` contract every backend must pass, so it ships and is checked on its own. This design saves what it needs: each saved collection records the newest `updatedAt` it holds.
- **D10 Edit buttons are never greyed out offline.** `navigator.onLine` says true on Wi-Fi with no internet, so the app cannot know in advance; trying costs nothing.

## 3. The pieces

### 3.1 `SavedCopy` (`src/data/offline/`)

The device's copy for one signed-in user. Nothing outside `src/data/` knows IndexedDB is behind it.

```ts
type CollectionName = Exclude<keyof DataStore, 'familyId' | 'photos'>;

interface SavedRows<T> {
  rows: T[];
  /** When the read these rows came from landed (ms since epoch). */
  readAt: number;
  /** The newest updatedAt among rows, for the "only what changed" plan. Null when empty. */
  newest: string | null;
}

interface SavedCopy {
  rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null>;
  saveRows<T extends Base>(familyId: string, name: CollectionName, saved: SavedRows<T>): Promise<void>;
  family(): Promise<Family | null>;
  saveFamily(family: Family): Promise<void>;
  photo(id: string): Promise<Blob | null>;
  savePhoto(id: string, blob: Blob): Promise<void>;
  /** Drops every kept photo whose id is not in `keep`. */
  dropPhotos(keep: ReadonlySet<string>): Promise<void>;
  clear(): Promise<void>;
}
```

- `openSavedCopy(userId)` returns the user's copy and deletes any other user's. `forgetSavedCopies()` deletes everything.
- `noSavedCopy`: the copy used when "remember me" is off. It holds nothing and saves nothing.
- Implementations: IndexedDB (`indexedDbCopy.ts`, database `nestead-copy`, stamped with the shape fingerprint) and in memory (`memoryCopy.ts`, for tests). Both pass one shared set of cases.
- Every method that fails (storage full, private browsing, a broken database) logs and behaves as empty. It never throws to the cache or the session.

### 3.2 The row cache (`src/data/cache.ts`)

`CachedCollection` takes an optional per-collection handle, `{ load(): Promise<SavedRows<T> | null>; save(rows: T[]): void }`, which `withCache(store, copy?)` builds for each collection. Only the Supabase path passes a copy; the demo session's local store already lives on the device.

- The snapshot gains `savedAt: number | null`: when the rows on screen were read, or null once a fresh read has landed in this tab.
- When a collection first opens, it loads the saved rows alongside the network read. If they arrive first they are shown: `loaded: true`, `savedAt` set. Writes the cache confirmed in between are laid over them, as for a read (`landedDuringRead`).
- A network read that has already landed wins: saved rows arriving after it are dropped.
- When a fresh read lands, `savedAt` becomes null, and the rows are saved. If nothing changed, nothing is emitted, as today.
- A read that fails keeps whatever is shown, saved rows included, and retries as today.
- After a confirmed write, `base` is saved. Edits still on their way are never saved, and neither is anything from a failed read. A truly empty table is saved as empty.
- Saving is batched: at most once a second per collection, and at once when the tab is hidden (`pagehide`, `visibilitychange`).
- After each fresh `recipes` read, `withCache()` drops kept photos that no recipe names.
- A summary for the banner: the oldest `savedAt` among open collections that are showing saved rows and either failed their latest read or have waited longer than `SAVED_GRACE_MS` (4 s) for it. Exposed through `useCollection.ts` as a hook; the cache's existing `open` and `failing` sets feed it.

### 3.3 Opening the family (`src/auth/openFamily.ts`, `accountSession.tsx`)

- After sign-in, the session saves the `Family` with the user's copy. A rotated join code updates it.
- A launch with a saved family (and "remember me" on) goes straight to `ready` with that family. The store opens with the copy, and `Ready` finds `me` among the saved members.
- Membership is then checked in the background:
  - the same family: the shown family is refreshed, which brings a rotated join code;
  - no family: the join screen, and the copy is wiped;
  - another family: that family opens, as a launch without a copy would;
  - a failure: it keeps trying (`retryDelay()`, `onComeBack()`), without leaving the app.
- Setup (`seedDefaultColumns()`, `ensureKitchen()`) runs in the background, not awaited, when opening from the copy: only a brand-new family needs it, and one opened from a copy has been set up already.
- Without a saved family, the launch is today's.
- `remember me` off: `noSavedCopy`, and the user's copy is deleted at sign-in.
- Any move to signed out calls `forgetSavedCopies()`.

### 3.4 Kept photos (`src/data/offline/keptPhotos.ts`)

`withKeptPhotos(photos, copy): PhotoStore`, applied by the session with the copy.

- `url(id)`: a kept photo returns an object URL at once, made once per id per tab. Otherwise the backend's URL is fetched, the blob kept, and its object URL returned. If that fetch fails, the backend's URL is returned as before.
- `put(blob)`: keeps the blob it was given, so a new photo is kept without a download.
- `remove(id)`: drops it.
- A photo id is never reused (`<familyId>/<uuid>.jpg`), so a kept photo never goes stale.

### 3.5 The banner and the "Not saved" message (`src/app/`, `src/components/ui/`)

- `OfflineBanner` in `Shell.tsx`, a thin line above the page: *Offline · showing this device's copy from 14:32* ("from yesterday 21:10", "from 3 Dec"), through `t()` and the i18n date formatting, in English and Hebrew. `role="status"`. Colours are tokens in `tokens.css`. It shows while the summary in 3.2 has a time, and goes when fresh rows land.
- A connection failure is one error type, `ConnectionLost` (`src/data/types.ts`). The Supabase adapter throws it when a request failed because the network did (supabase-js's fetch error, a session refresh that could not reach the server); a refusal from the server stays an ordinary error. The local store never throws it.
- When a write rejects with `ConnectionLost`, the cache undoes it as today and tells a listener; the shell shows *Not saved: you're offline* for a few seconds, in a new small `Toast` in the UI kit.
- Known overlap: New column already shows its own message in the box when refused; offline it shows both.
- Unchanged: a write on a hung connection has no time limit (`timeLimits.ts`), so it stays shown until the connection gives up. Import, search, AI reading, adding a show, address suggestions and invites call the app's own `/api/*` routes and already show their own errors.

### 3.6 The whole build in the service worker (`src/app/shellCache.ts`, `vite.config.ts`)

- The build writes the list of its `/assets/` files into `index.html` (a small JSON script tag), so the kept page names its own build's files.
- `keep()` keeps the page once its start files are in, as today, then fetches the rest of the list in the background, inside `finished`, so the open is never delayed. Files not on the kept page's list are dropped, as start files are today.
- `refreshShell()` before a reload onto a deploy waits only for the start files, as today.
- The full build is about 2 MB.

### 3.7 Shape fingerprint (`vite.config.ts`)

A short hash of `src/domain/types.ts`, defined as `__ROW_SHAPE__` in builds and tests. The IndexedDB copy stores it; a different one clears the database before use.

## 4. What happens when

- **Launch, saved copy, online:** the app opens from the copy within milliseconds; network reads replace the rows within about a second, with no banner; the membership check and setup run behind.
- **Launch offline:** the same; reads fail at once and retry; the banner shows; the `online` event reads everything again and the banner goes.
- **Launch on a hung connection:** the kept page opens after 4 s (`SHELL_WAIT_MS`), the copy at once, the banner after `SAVED_GRACE_MS`; reads give up at 15 s and retry.
- **First launch on a device, or "remember me" off:** today's launch.
- **Pages sign-in does not read:** after the board and kitchen rows land, Shows and Addresses are read once in the background if this device has no copy of them or one older than a day, so they open offline even if never opened on this device. History, which grows without end, is saved only once opened here.
- **Sign-out or a refused session:** the copy is wiped, every user's.
- **Another person signs in on the device:** the first person's copy is deleted.
- **A deploy that changes `src/domain/types.ts`:** the copy is dropped once; the next fresh reads save a new one.
- **Storage fails or is cleared** (private browsing, full disk, the browser reclaiming space): the copy is empty and the app works as today, the rule `shellCache.ts` already follows. The app calls `navigator.storage.persist()`, which Chrome usually grants without asking to an installed app. Safari can delete a site's storage after seven days without a visit; a home-screen app is exempt.

## 5. Testing

Unit (Vitest, jsdom):
- `SavedCopy`: memory and IndexedDB (`fake-indexeddb`, new dev dependency) pass one set of cases: rows, family and photos round-trip; copies are per user; `openSavedCopy()` deletes other users'; a different fingerprint clears; `clear()` and `forgetSavedCopies()`; a failing database behaves as empty.
- `cache.test.ts`: saved rows show before the network; a fresh read replaces them and clears `savedAt`; a failed read keeps them shown, `loaded` and `failed`; a network read that lands first wins; a write confirmed before the saved rows arrive survives; pending edits and failed reads are never saved; an empty table is saved; saving is batched and flushed on hide; recipes prune kept photos; the banner summary (failed, waiting past 4 s, not on a quick replace).
- The data store contract passes unchanged for the cached local store with a memory copy attached.
- `accountSession.test.tsx`: opens from the saved family before membership answers; no family → join screen and wipe; another family → opens it; membership failing stays in the app; sign-out wipes; "remember me" off saves nothing; another user's copy deleted; setup not awaited from a copy.
- `keptPhotos`: a kept photo skips the backend; the first `url()` downloads and keeps; `put()` keeps; `remove()` drops; a failed download falls back to the backend URL.
- Supabase adapter (`signedIn.test.ts`, stand-in client): a network failure rejects with `ConnectionLost`; a server refusal does not.
- Banner and toast: the time in English and Hebrew; *Not saved* on `ConnectionLost`, nothing on other errors.
- `shellCache.test.ts`: the rest of the build is fetched in the background without delaying the open; old builds' files are dropped; `refreshShell()` waits only for start files.

In a browser (headless Chrome over CDP; the Browser pane cannot run service workers):
- A production build against a stand-in Supabase, as in the 2026-10-27 check, with a fake stored session. Launch online, then cut the network (`Network.emulateNetworkConditions`) and launch again: the board, shopping list, a recipe with its photo, cook mode, Shows and Hebrew draw; the banner shows; a tick says *Not saved*; restoring the network removes the banner.
- Launch time to the board with and without a copy, added to `docs/PERFORMANCE.md`.

Signed in: Claude does not sign in. The user checks on their phone with `/preview` before merging, and in airplane mode after the deploy.

## 6. Docs

- `src/data/README.md`: the `offline/` folder, `savedAt`, the copy's rules (confirmed rows only, per user, remember me, wipe on sign-out), `ConnectionLost`.
- `src/app/README.md`: the banner, the toast, the whole build kept by the worker.
- `src/auth/README.md`: opening from the saved family.
- `CLAUDE.md`: the Cache and Launch lines. "A failed read ... never counts as loaded" becomes: saved rows count as loaded; a failed read never makes rows up.
- `docs/ARCHITECTURE.md`: the cache section.

## 7. Not in this project

- **Download only what changed** (next plan, D9): own writes stop re-reading their table; realtime events apply the row they carry; launches and returns ask only for rows newer than `newest` plus the list of ids, which also catches deletes realtime never delivers.
- Queued offline edits (D1).
- Show posters offline (D3).
- History saved before it is first opened on a device.

## 8. To settle in the plan

- The exact shape of supabase-js's errors when the network fails (PostgREST, auth refresh, storage), for `ConnectionLost`.
- Whether Supabase Storage signed URLs answer `fetch()` with CORS headers, which 3.4 relies on; if not, kept photos are fetched through the storage client's download instead.
- Where the IndexedDB database's version and stores are defined, and how `nestead-photos` (the demo backend's photos) stays apart from it.
