# Offline copy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nestead opens and shows what this device last saw with no connection, and opens every launch from that saved copy, online or not; edits made offline say they were not saved.

**Architecture:** The row cache (`src/data/cache.ts`) gains an optional device copy behind a `SavedCopy` interface (`src/data/offline/`), stored in IndexedDB. Each collection shows its saved rows while its first read is out and saves every read that lands and every write the backend confirms. The session (`src/auth/accountSession.tsx`) opens straight from the saved family and checks membership behind the open app. Recipe photos are kept the same way, behind `PhotoStore.url()`. The shell shows a banner while saved rows stand in for reads that failed, and a short message when a write is undone for want of a connection. The service worker keeps the whole build, so every page opens offline.

**Tech Stack:** React 18, TypeScript strict, Vite 5, Vitest 2 (jsdom and node environments), IndexedDB (`fake-indexeddb` in tests), i18next, a service worker built by Vite, headless Chrome over CDP for the browser check.

**Spec:** `docs/superpowers/specs/2026-12-16-offline-copy-design.md`. Read it before starting; this plan argues from it. Its section 8 questions are settled here: postgrest-js answers `status: 0` for a fetch that threw and auth-js throws `AuthRetryableFetchError` with status 0 (Task 6); Supabase Storage answers any origin (`Access-Control-Allow-Origin: *`), so a signed URL can be fetched directly (Task 7); the copy is its own database, `nestead-copy` (Task 2).

Where this plan differs from the spec's wording, on purpose:
- The spec's `openSavedCopy()` and `forgetSavedCopies()` are `SavedCopies.open()` and `forget()`, an object the session is given, so tests can hand it a copy in memory.
- A read that finds nothing new after saved rows were shown still emits once: `savedAt` goes to null, and the banner listens for that.
- `PhotoStore.remove()` does not delete the kept photo at once (a copy can only drop photos by the set to keep); it goes with the next recipes save, which drops every kept photo no recipe names.

## Global Constraints

- Work in the worktree `../.worktrees/offline-copy` on branch `app/offline-copy` (Task 0). The shared checkout at `Nestead/` must never switch branch: other sessions use it.
- Stage explicit paths only (`git add <path> ...`), never `git add -A` or `git add .`.
- Commit messages follow the repo's style (`Area: what is now true`) and end with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Screens read rows only through `useSession()`, `useCollection()`/`useCollectionState()` and `useKitchen()`. Nothing outside `src/data/supabase/` imports `@supabase/supabase-js` or that folder, bar `src/auth/session.tsx` (`src/data/boundary.test.ts`).
- Nothing outside `src/data/` knows IndexedDB holds the copy; `src/auth/session.tsx` names the concrete copy (`deviceCopies()`), as it names the backend.
- The copy never throws: every `SavedCopy` and `SavedCopies` method that fails logs with `console.warn` and behaves as "nothing kept".
- Only rows the backend confirmed are saved: never an edit still on its way, never anything from a failed read.
- Exact values: `SAVE_EVERY_MS = 1_000`, `SAVED_GRACE_MS = 4_000`, `BACKGROUND_SAVE_MS = 5_000`, `BACKGROUND_STALE_MS = 86_400_000` (a day), `TOAST_MS = 4_000`. Database `nestead-copy`, version 1, stores `rows` (key `<familyId>/<collection>`), `photos` (key photo id, value `{ type, bytes }`), `meta` (keys `user`, `shape`, `family`).
- UI text comes from `t()`. Every new key goes into both `src/i18n/locales/en.json` and `src/i18n/locales/he.json`. English uses the typographic apostrophe `’`.
- CSS modules for new components; colours are tokens from `src/styles/tokens.css` (`--warn-bg`, `--warn-ink`, `--warn-line`, `--ink`, `--card`, ...), never hex values.
- Working copies are CRLF (`core.autocrlf=true`). The Edit tool handles this; a script that splices text must normalise `\r\n` first.
- Run one test file with `npx vitest run <path>`; types with `npx tsc --noEmit`. Never copy `.env.test` into the worktree: the live suites write to the production project.
- Before the branch can merge into `main`, the READMEs of every folder touched are updated on the branch (`../.claude/hooks/docs-on-merge.mjs` blocks the merge otherwise). Task 11 does this.
- Merging into `main` and pushing (which deploys) happen only after the user has tried the build signed in and says so (Task 12).

---

### Task 0: Worktree

**Files:** none in the repo.

- [ ] **Step 1: Check the shared checkout**

```bash
git -C "C:/Users/Mercury/Claude Projects/Nestead/Nestead" status --short
git -C "C:/Users/Mercury/Claude Projects/Nestead/Nestead" log --oneline -1
```

Expected: `main` at or after `a6f7064`. The spec and this plan show as untracked (`?? docs/superpowers/specs/2026-12-16-offline-copy-design.md`, `?? docs/superpowers/plans/2026-12-16-offline-copy.md`). Other sessions' files may show too; leave them.

- [ ] **Step 2: Create the worktree in the parent folder**

```bash
git -C "C:/Users/Mercury/Claude Projects/Nestead/Nestead" worktree add -b app/offline-copy ../.worktrees/offline-copy main
```

Expected: `Preparing worktree (new branch 'app/offline-copy')`.

- [ ] **Step 3: Link `node_modules` (PowerShell; Git Bash mangles `mklink /J`)**

```powershell
New-Item -ItemType Junction -Path "C:\Users\Mercury\Claude Projects\Nestead\.worktrees\offline-copy\node_modules" -Target "C:\Users\Mercury\Claude Projects\Nestead\Nestead\node_modules"
```

When finished with the worktree, remove the junction with `cmd /c rmdir <worktree>\node_modules` **before** deleting the worktree: `rm -rf` through a junction deletes the real `node_modules`.

- [ ] **Step 4: Move the spec and the plan onto the branch**

```bash
cd "C:/Users/Mercury/Claude Projects/Nestead/.worktrees/offline-copy"
mv "../../Nestead/docs/superpowers/specs/2026-12-16-offline-copy-design.md" docs/superpowers/specs/
mv "../../Nestead/docs/superpowers/plans/2026-12-16-offline-copy.md" docs/superpowers/plans/
git add docs/superpowers/specs/2026-12-16-offline-copy-design.md docs/superpowers/plans/2026-12-16-offline-copy.md
git commit -m "Offline copy: design spec and plan

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 5: Check the suites pass before any change**

```bash
npx vitest run src/data src/auth src/app
```

Expected: PASS (the live Supabase suites skip: no `.env.test` in the worktree).

All later paths are relative to the worktree root.

---

### Task 1: The `SavedCopy` interface, in-memory copies, and the row-shape fingerprint

**Files:**
- Create: `src/data/offline/savedCopy.ts`
- Create: `src/data/offline/memoryCopy.ts`
- Create: `src/data/offline/savedCopy.cases.ts`
- Create: `src/data/offline/memoryCopy.test.ts`
- Create: `src/data/offline/savedCopy.test.ts`
- Modify: `vite.config.ts` (imports; a `rowShape()` plugin; the `plugins` list)
- Modify: `src/vite-env.d.ts` (declare `__ROW_SHAPE__`)

**Interfaces:**
- Produces (`src/data/offline/savedCopy.ts`):

```ts
export type CollectionName = Exclude<keyof DataStore, 'familyId' | 'photos'>;
export interface SavedRows<T> { rows: T[]; readAt: number; newest: string | null }
export interface SavedCopy {
  rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null>;
  saveRows<T extends Base>(familyId: string, name: CollectionName, saved: SavedRows<T>): Promise<void>;
  family(): Promise<Family | null>;
  saveFamily(family: Family): Promise<void>;
  photo(id: string): Promise<Blob | null>;
  savePhoto(id: string, blob: Blob): Promise<void>;
  dropPhotos(keep: ReadonlySet<string>): Promise<void>;
  clear(): Promise<void>;
}
export interface SavedCopies { open(userId: string): Promise<SavedCopy>; forget(): Promise<void> }
export function newestOf(rows: readonly Base[]): string | null;
export const noSavedCopy: SavedCopy;
export const noSavedCopies: SavedCopies;
export const ROW_SHAPE: string;
```

- Produces (`src/data/offline/memoryCopy.ts`): `interface MemoryShelf { user; shape; family; rows: Map<string, SavedRows<unknown>>; photos: Map<string, Blob> }`, `memoryShelf(): MemoryShelf`, `memoryCopies(shelf?: MemoryShelf, shape?: string): SavedCopies`.
- Produces (`src/data/offline/savedCopy.cases.ts`): `type Launch = (shape?: string) => SavedCopies`, `runSavedCopyCases(name: string, device: () => Launch): void`.
- Produces: the build-time constant `__ROW_SHAPE__` (12 hex characters), in builds, the dev server and tests.

- [ ] **Step 1: Write the shared cases**

Create `src/data/offline/savedCopy.cases.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { Task } from '../../domain/types';
import type { Family } from '../types';
import type { SavedCopies, SavedRows } from './savedCopy';

/** One device's storage: each call is a launch of a build with this row shape. */
export type Launch = (shape?: string) => SavedCopies;

const FAMILY: Family = { id: 'f1', name: 'The Levis', joinCode: 'CODE1' };

function task(id: string, title: string): Task {
  return {
    id,
    familyId: 'f1',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    title,
    columnId: 'c',
    position: 1000,
    done: false,
  };
}

const saved = (...titles: string[]): SavedRows<Task> => ({
  rows: titles.map((title, index) => task(`t${index}`, title)),
  readAt: 1_765_000_000_000,
  newest: titles.length === 0 ? null : '2026-12-01T10:00:00.000Z',
});

const photo = (text: string): Blob => new Blob([text], { type: 'image/jpeg' });

/**
 * What every SavedCopies owes (savedCopy.ts), run against each one: memory
 * (memoryCopy.test.ts) and IndexedDB (indexedDbCopy.test.ts). `device()`
 * gives fresh storage for each case; calling what it returns again is the
 * next launch on that device.
 */
export function runSavedCopyCases(name: string, device: () => Launch): void {
  describe(`saved copy: ${name}`, () => {
    it('gives back the rows saved, per family and collection', async () => {
      const copy = await device()().open('u1');
      await copy.saveRows('f1', 'tasks', saved('Bins'));
      expect(await copy.rows('f1', 'tasks')).toEqual(saved('Bins'));
      expect(await copy.rows('f1', 'columns')).toBeNull();
      expect(await copy.rows('f2', 'tasks')).toBeNull();
    });

    it('replaces the rows saved before, an empty table included', async () => {
      const copy = await device()().open('u1');
      await copy.saveRows('f1', 'tasks', saved('Bins', 'Dishes'));
      await copy.saveRows('f1', 'tasks', saved());
      expect(await copy.rows('f1', 'tasks')).toEqual(saved());
    });

    it('keeps the family and photos', async () => {
      const copy = await device()().open('u1');
      await copy.saveFamily(FAMILY);
      await copy.savePhoto('f1/a.jpg', photo('a'));
      expect(await copy.family()).toEqual(FAMILY);
      const kept = await copy.photo('f1/a.jpg');
      expect(await kept?.text()).toBe('a');
      expect(kept?.type).toBe('image/jpeg');
      expect(await copy.photo('f1/b.jpg')).toBeNull();
    });

    it('drops the photos it is not told to keep', async () => {
      const copy = await device()().open('u1');
      await copy.savePhoto('f1/a.jpg', photo('a'));
      await copy.savePhoto('f1/b.jpg', photo('b'));
      await copy.dropPhotos(new Set(['f1/a.jpg']));
      expect(await copy.photo('f1/a.jpg')).not.toBeNull();
      expect(await copy.photo('f1/b.jpg')).toBeNull();
    });

    it('is there again at the next launch of a build with the same row shape', async () => {
      const launch = device();
      const first = await launch('shape-1').open('u1');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      await first.saveFamily(FAMILY);
      const again = await launch('shape-1').open('u1');
      expect(await again.rows('f1', 'tasks')).toEqual(saved('Bins'));
      expect(await again.family()).toEqual(FAMILY);
    });

    it('is gone at the launch of a build with other row types', async () => {
      const launch = device();
      const first = await launch('shape-1').open('u1');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      await first.saveFamily(FAMILY);
      const later = await launch('shape-2').open('u1');
      expect(await later.rows('f1', 'tasks')).toBeNull();
      expect(await later.family()).toBeNull();
    });

    it("deletes the first user's copy when another opens one", async () => {
      const launch = device();
      const first = await launch().open('u1');
      await first.saveRows('f1', 'tasks', saved('Bins'));
      await first.saveFamily(FAMILY);
      await first.savePhoto('f1/a.jpg', photo('a'));
      const second = await launch().open('u2');
      expect(await second.rows('f1', 'tasks')).toBeNull();
      expect(await second.family()).toBeNull();
      expect(await second.photo('f1/a.jpg')).toBeNull();
      expect(await (await launch().open('u1')).family()).toBeNull();
    });

    it('empties on clear(), and everything goes on forget()', async () => {
      const launch = device();
      const copy = await launch().open('u1');
      await copy.saveRows('f1', 'tasks', saved('Bins'));
      await copy.saveFamily(FAMILY);
      await copy.clear();
      expect(await copy.rows('f1', 'tasks')).toBeNull();
      expect(await copy.family()).toBeNull();

      await copy.saveFamily(FAMILY);
      await launch().forget();
      expect(await (await launch().open('u1')).family()).toBeNull();
    });
  });
}
```

- [ ] **Step 2: Write the two test files**

Create `src/data/offline/memoryCopy.test.ts`:

```ts
// @vitest-environment node
import { memoryCopies, memoryShelf } from './memoryCopy';
import { runSavedCopyCases } from './savedCopy.cases';

runSavedCopyCases('memory', () => {
  const shelf = memoryShelf();
  return (shape = 'shape-1') => memoryCopies(shelf, shape);
});
```

Create `src/data/offline/savedCopy.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ROW_SHAPE, newestOf, noSavedCopies } from './savedCopy';

describe('savedCopy', () => {
  it('knows the row shape of this build', () => {
    expect(ROW_SHAPE).toMatch(/^[0-9a-f]{12}$/);
  });

  it('finds the newest version among rows, and none in an empty table', () => {
    const row = (updatedAt: string) => ({ id: updatedAt, familyId: 'f', createdAt: updatedAt, updatedAt });
    expect(newestOf([row('2026-12-01T10:00:00.000Z'), row('2026-12-03T10:00:00.000Z'), row('2026-12-02T10:00:00.000Z')])).toBe('2026-12-03T10:00:00.000Z');
    expect(newestOf([])).toBeNull();
  });

  it('has a copy that keeps nothing, for sessions that are not remembered', async () => {
    const copy = await noSavedCopies.open('u1');
    await copy.saveRows('f1', 'tasks', { rows: [], readAt: 1, newest: null });
    await copy.saveFamily({ id: 'f1', name: 'The Levis', joinCode: 'CODE1' });
    expect(await copy.rows('f1', 'tasks')).toBeNull();
    expect(await copy.family()).toBeNull();
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/data/offline`
Expected: FAIL, `Failed to load url ./memoryCopy` and `./savedCopy` (the modules do not exist yet).

- [ ] **Step 4: Add the row-shape fingerprint to the build**

In `vite.config.ts`, after `import type { IncomingMessage } from 'node:http';` add:

```ts
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
```

Before `function buildVersion(): Plugin {` and its doc comment, add:

```ts
/**
 * Defines __ROW_SHAPE__, a fingerprint of the row types in
 * src/domain/types.ts. The device copy (src/data/offline/) is stamped with it,
 * and a copy saved under another fingerprint is dropped rather than shown to
 * screens written for other rows. Builds, the dev server and tests alike.
 * Line endings are normalised, so a Windows checkout and CI agree.
 */
function rowShape(): Plugin {
  const types = readFileSync(fileURLToPath(new URL('./src/domain/types.ts', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
  const shape = createHash('sha256').update(types).digest('hex').slice(0, 12);
  return { name: 'nestead-row-shape', config: () => ({ define: { __ROW_SHAPE__: JSON.stringify(shape) } }) };
}

```

Change the plugins line:

```ts
    plugins: [react(), apiRoutes(env), rowShape(), buildVersion(), serviceWorker()],
```

At the end of `src/vite-env.d.ts` add:

```ts

/** A fingerprint of src/domain/types.ts, set by `rowShape()` in vite.config.ts; read it through `ROW_SHAPE` (src/data/offline/savedCopy.ts). */
declare const __ROW_SHAPE__: string;
```

- [ ] **Step 5: Write `savedCopy.ts`**

Create `src/data/offline/savedCopy.ts`:

```ts
import type { Base } from '../../domain/types';
import type { DataStore, Family } from '../types';

/**
 * What this device keeps of one signed-in user's family, so the app opens
 * with the last rows it saw instead of waiting on the network, and opens at
 * all without one (docs/superpowers/specs/2026-12-16-offline-copy-design.md).
 *
 * Every method that fails (storage full, private browsing, a database the
 * browser cannot open) behaves as if nothing were kept, and never throws: a
 * copy is a head start, never a reason the app cannot open.
 */

/** The collections a copy keeps rows for: every one in a DataStore. */
export type CollectionName = Exclude<keyof DataStore, 'familyId' | 'photos'>;

export interface SavedRows<T> {
  rows: T[];
  /** When the read these rows came from landed, in ms since the epoch. */
  readAt: number;
  /** The newest updatedAt among the rows, null when there are none. */
  newest: string | null;
}

export interface SavedCopy {
  rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null>;
  /** Replaces what was saved for this collection. */
  saveRows<T extends Base>(familyId: string, name: CollectionName, saved: SavedRows<T>): Promise<void>;
  family(): Promise<Family | null>;
  saveFamily(family: Family): Promise<void>;
  photo(id: string): Promise<Blob | null>;
  savePhoto(id: string, blob: Blob): Promise<void>;
  /** Drops every kept photo whose id is not in `keep`. */
  dropPhotos(keep: ReadonlySet<string>): Promise<void>;
  /** Removes everything this copy holds. */
  clear(): Promise<void>;
}

/** Where a device keeps its copy. It holds one user's at a time. */
export interface SavedCopies {
  /** The user's copy. Any other user's, or one saved under other row types, is deleted first. */
  open(userId: string): Promise<SavedCopy>;
  /** Deletes the copy, whoever's it is. */
  forget(): Promise<void>;
}

/** The newest updatedAt among rows, for SavedRows.newest. */
export function newestOf(rows: readonly Base[]): string | null {
  let newest: string | null = null;
  for (const row of rows) if (newest === null || row.updatedAt > newest) newest = row.updatedAt;
  return newest;
}

/** A copy that keeps nothing: a session that is not remembered, or no storage. */
export const noSavedCopy: SavedCopy = {
  rows: async () => null,
  saveRows: async () => undefined,
  family: async () => null,
  saveFamily: async () => undefined,
  photo: async () => null,
  savePhoto: async () => undefined,
  dropPhotos: async () => undefined,
  clear: async () => undefined,
};

/** Copies that keep nothing anywhere: the default for AccountSession. */
export const noSavedCopies: SavedCopies = {
  open: async () => noSavedCopy,
  forget: async () => undefined,
};

/**
 * A fingerprint of the row types (src/domain/types.ts), set by `rowShape()` in
 * vite.config.ts. A copy saved under another one is dropped: rows of an old
 * shape must never reach screens written for a new one.
 */
export const ROW_SHAPE: string = __ROW_SHAPE__;
```

- [ ] **Step 6: Write `memoryCopy.ts`**

Create `src/data/offline/memoryCopy.ts`:

```ts
import type { Base } from '../../domain/types';
import type { Family } from '../types';
import type { CollectionName, SavedCopies, SavedCopy, SavedRows } from './savedCopy';
import { ROW_SHAPE } from './savedCopy';

/**
 * A device's storage, in memory: what memoryCopies() reads and writes. Shared
 * between calls the way storage is between launches, so a test can save,
 * "launch" again and find the copy, or launch under other row types.
 */
export interface MemoryShelf {
  user: string | null;
  shape: string | null;
  family: Family | null;
  rows: Map<string, SavedRows<unknown>>;
  photos: Map<string, Blob>;
}

export function memoryShelf(): MemoryShelf {
  return { user: null, shape: null, family: null, rows: new Map(), photos: new Map() };
}

/** The device copy kept on a MemoryShelf, for tests: the same promises as indexedDbCopy.ts. */
export function memoryCopies(shelf: MemoryShelf = memoryShelf(), shape: string = ROW_SHAPE): SavedCopies {
  const key = (familyId: string, name: CollectionName): string => `${familyId}/${name}`;
  const empty = (): void => {
    shelf.family = null;
    shelf.rows.clear();
    shelf.photos.clear();
  };

  // Rows and the family are cloned in and out, as storage would: changing
  // what was saved or read must not change the copy.
  const copy: SavedCopy = {
    async rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null> {
      const saved = shelf.rows.get(key(familyId, name));
      return saved === undefined ? null : (structuredClone(saved) as SavedRows<T>);
    },
    async saveRows(familyId, name, saved) {
      shelf.rows.set(key(familyId, name), structuredClone(saved));
    },
    async family() {
      return shelf.family === null ? null : structuredClone(shelf.family);
    },
    async saveFamily(family) {
      shelf.family = structuredClone(family);
    },
    async photo(id) {
      return shelf.photos.get(id) ?? null;
    },
    async savePhoto(id, blob) {
      shelf.photos.set(id, blob);
    },
    async dropPhotos(keep) {
      for (const id of [...shelf.photos.keys()]) if (!keep.has(id)) shelf.photos.delete(id);
    },
    async clear() {
      empty();
    },
  };

  return {
    async open(userId) {
      if (shelf.user !== userId || shelf.shape !== shape) {
        empty();
        shelf.user = userId;
        shelf.shape = shape;
      }
      return copy;
    },
    async forget() {
      empty();
      shelf.user = null;
      shelf.shape = null;
    },
  };
}
```

- [ ] **Step 7: Run the tests and types**

Run: `npx vitest run src/data/offline && npx tsc --noEmit`
Expected: PASS (11 cases); no type errors.

- [ ] **Step 8: Commit**

```bash
git add vite.config.ts src/vite-env.d.ts src/data/offline/savedCopy.ts src/data/offline/memoryCopy.ts src/data/offline/savedCopy.cases.ts src/data/offline/memoryCopy.test.ts src/data/offline/savedCopy.test.ts
git commit -m "Data: a SavedCopy interface for the device copy, kept in memory for tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The copy in IndexedDB

**Files:**
- Modify: `package.json`, `package-lock.json` (dev dependency `fake-indexeddb`)
- Create: `src/data/offline/indexedDbCopy.ts`
- Create: `src/data/offline/indexedDbCopy.test.ts`

**Interfaces:**
- Consumes: `SavedCopy`, `SavedCopies`, `SavedRows`, `CollectionName`, `ROW_SHAPE`, `noSavedCopy` (Task 1); `runSavedCopyCases`, `Launch` (Task 1).
- Produces: `indexedDbCopies(factory?: IDBFactory, shape?: string): SavedCopies` and `deviceCopies(): SavedCopies` (the page's one, for `src/auth/session.tsx` in Task 8).

- [ ] **Step 1: Add the test dependency**

```bash
npm install --save-dev fake-indexeddb@^6.2.9
```

Expected: `package.json` gains `"fake-indexeddb": "^6.2.9"` under `devDependencies`. It runs in tests only; nothing ships. (`node_modules` is the shared checkout's, through the junction; the new package lands there, which harms no other session.)

- [ ] **Step 2: Write the failing test**

Create `src/data/offline/indexedDbCopy.test.ts`:

```ts
// @vitest-environment node
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { indexedDbCopies } from './indexedDbCopy';
import { runSavedCopyCases } from './savedCopy.cases';

runSavedCopyCases('IndexedDB', () => {
  const factory = new IDBFactory();
  return (shape = 'shape-1') => indexedDbCopies(factory, shape);
});

describe('the IndexedDB copy when storage fails', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps nothing, and never throws, without IndexedDB', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const copies = indexedDbCopies(undefined, 'shape-1');
    const copy = await copies.open('u1');
    await copy.saveRows('f1', 'tasks', { rows: [], readAt: 1, newest: null });
    expect(await copy.rows('f1', 'tasks')).toBeNull();
    expect(await copy.family()).toBeNull();
    await expect(copies.forget()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  it('keeps nothing when the browser refuses to open the database', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const refusing = {
      open: () => {
        throw new DOMException('The user denied permission to store data', 'SecurityError');
      },
    } as unknown as IDBFactory;
    const copy = await indexedDbCopies(refusing, 'shape-1').open('u1');
    await copy.saveFamily({ id: 'f1', name: 'The Levis', joinCode: 'CODE1' });
    expect(await copy.family()).toBeNull();
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/data/offline/indexedDbCopy.test.ts`
Expected: FAIL, `Failed to load url ./indexedDbCopy`.

- [ ] **Step 4: Write `indexedDbCopy.ts`**

Create `src/data/offline/indexedDbCopy.ts`:

```ts
import type { Base } from '../../domain/types';
import type { Family } from '../types';
import type { CollectionName, SavedCopies, SavedCopy, SavedRows } from './savedCopy';
import { ROW_SHAPE, noSavedCopy } from './savedCopy';

/**
 * The device copy in IndexedDB: database `nestead-copy`, apart from the demo
 * backend's `nestead-photos` (../local/localPhotos.ts).
 *
 *   * `rows`: SavedRows by `<familyId>/<collection>`.
 *   * `photos`: `{ type, bytes }` by photo id. Bytes rather than a Blob: an
 *     ArrayBuffer stores the same in every browser and in tests.
 *   * `meta`: `user` (whose copy it is), `shape` (ROW_SHAPE when it was
 *     saved) and `family`.
 *
 * It holds one user's copy at a time: opening it for another user, or under
 * other row types, empties every store first. A failure anywhere (no
 * IndexedDB, storage full, a database the browser cannot open) is logged and
 * read as "nothing kept", so the app opens as it would without a copy.
 */

const DB_NAME = 'nestead-copy';
const DB_VERSION = 1;
const STORES = ['rows', 'photos', 'meta'] as const;
type StoreName = (typeof STORES)[number];

interface KeptPhoto {
  type: string;
  bytes: ArrayBuffer;
}

export function indexedDbCopies(factory: IDBFactory | undefined = globalThis.indexedDB, shape: string = ROW_SHAPE): SavedCopies {
  let opening: Promise<IDBDatabase> | null = null;

  function database(): Promise<IDBDatabase> {
    if (opening === null) {
      opening = new Promise<IDBDatabase>((resolve, reject) => {
        if (factory === undefined) throw new Error('IndexedDB is not available');
        const request = factory.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          for (const name of STORES) {
            if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
          }
        };
        request.onsuccess = () => {
          // A later build that upgrades the database closes this one rather than wait on it.
          request.result.onversionchange = () => request.result.close();
          resolve(request.result);
        };
        request.onerror = () => reject(request.error ?? new Error('Could not open the device copy'));
      });
      // Tried again next time rather than failing for the life of the page.
      opening.catch(() => {
        opening = null;
      });
    }
    return opening;
  }

  /** Runs `work` in one transaction and resolves once it has committed. */
  async function transact(names: StoreName[], mode: IDBTransactionMode, work: (transaction: IDBTransaction) => void): Promise<void> {
    const db = await database();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(names, mode);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('The device copy failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('The device copy failed'));
      work(transaction);
    });
  }

  async function get<T>(name: StoreName, key: string): Promise<T | undefined> {
    let found: T | undefined;
    await transact([name], 'readonly', (transaction) => {
      const request = transaction.objectStore(name).get(key);
      request.onsuccess = () => {
        found = request.result as T | undefined;
      };
    });
    return found;
  }

  const put = (name: StoreName, key: string, value: unknown): Promise<void> =>
    transact([name], 'readwrite', (transaction) => {
      transaction.objectStore(name).put(value, key);
    });

  const emptyAll = (): Promise<void> =>
    transact([...STORES], 'readwrite', (transaction) => {
      for (const name of STORES) transaction.objectStore(name).clear();
    });

  /** `work`, or `fallback` once its failure is logged: the copy never throws. */
  async function quietly<T>(what: string, work: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await work();
    } catch (error) {
      console.warn(`Device copy: could not ${what}:`, error);
      return fallback;
    }
  }

  const rowsKey = (familyId: string, name: CollectionName): string => `${familyId}/${name}`;

  const copy: SavedCopy = {
    rows<T extends Base>(familyId: string, name: CollectionName): Promise<SavedRows<T> | null> {
      return quietly('read rows', async () => (await get<SavedRows<T>>('rows', rowsKey(familyId, name))) ?? null, null);
    },
    saveRows(familyId, name, saved) {
      return quietly('save rows', () => put('rows', rowsKey(familyId, name), saved), undefined);
    },
    family() {
      return quietly('read the family', async () => (await get<Family>('meta', 'family')) ?? null, null);
    },
    saveFamily(family) {
      return quietly('save the family', () => put('meta', 'family', family), undefined);
    },
    photo(id) {
      return quietly(
        'read a photo',
        async () => {
          const kept = await get<KeptPhoto>('photos', id);
          return kept === undefined ? null : new Blob([kept.bytes], { type: kept.type });
        },
        null,
      );
    },
    savePhoto(id, blob) {
      return quietly(
        'save a photo',
        async () => {
          // Read before the transaction opens: one left waiting on this would commit empty.
          const kept: KeptPhoto = { type: blob.type, bytes: await blob.arrayBuffer() };
          await put('photos', id, kept);
        },
        undefined,
      );
    },
    dropPhotos(keep) {
      return quietly(
        'drop photos',
        () =>
          transact(['photos'], 'readwrite', (transaction) => {
            const store = transaction.objectStore('photos');
            const keys = store.getAllKeys();
            keys.onsuccess = () => {
              for (const key of keys.result) if (!keep.has(String(key))) store.delete(key);
            };
          }),
        undefined,
      );
    },
    clear() {
      return quietly('clear', emptyAll, undefined);
    },
  };

  return {
    open(userId) {
      return quietly(
        'open',
        async () => {
          const [user, savedShape] = await Promise.all([get<string>('meta', 'user'), get<string>('meta', 'shape')]);
          if (user !== userId || savedShape !== shape) {
            await transact([...STORES], 'readwrite', (transaction) => {
              for (const name of STORES) transaction.objectStore(name).clear();
              transaction.objectStore('meta').put(userId, 'user');
              transaction.objectStore('meta').put(shape, 'shape');
            });
          }
          return copy;
        },
        noSavedCopy,
      );
    },
    forget() {
      return quietly('forget', emptyAll, undefined);
    },
  };
}

let device: SavedCopies | null = null;

/** The browser's device copy, one for the page (../../auth/session.tsx). The same object every call, so props built from it stay stable. */
export function deviceCopies(): SavedCopies {
  if (device === null) device = indexedDbCopies();
  return device;
}
```

- [ ] **Step 5: Run the tests and types**

Run: `npx vitest run src/data/offline && npx tsc --noEmit`
Expected: PASS (memory and IndexedDB both pass the eight shared cases; the two failure cases pass); no type errors.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/data/offline/indexedDbCopy.ts src/data/offline/indexedDbCopy.test.ts
git commit -m "Data: the device copy in IndexedDB, one user and one row shape at a time

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Batched saving (the keeper)

**Files:**
- Create: `src/data/offline/keeper.ts`
- Create: `src/data/offline/keeper.test.ts`

**Interfaces:**
- Consumes: `SavedCopy`, `SavedRows`, `CollectionName`, `newestOf` (Task 1); `memoryCopies` (Task 1, tests).
- Produces:

```ts
export const SAVE_EVERY_MS = 1_000;
export interface RowsKeeper<T extends Base> {
  load(): Promise<SavedRows<T> | null>;
  save(rows: T[], readAt: number): void;
}
export function rowsKeeper<T extends Base>(copy: SavedCopy, familyId: string, name: CollectionName, afterSave?: (rows: T[]) => void): RowsKeeper<T>;
```

- [ ] **Step 1: Write the failing test**

Create `src/data/offline/keeper.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../../domain/types';
import { SAVE_EVERY_MS, rowsKeeper } from './keeper';
import { memoryCopies } from './memoryCopy';

function task(id: string, updatedAt: string): Task {
  return { id, familyId: 'f1', createdAt: updatedAt, updatedAt, title: id, columnId: 'c', position: 1000, done: false };
}

const one = [task('1', '2026-12-01T10:00:00.000Z')];
const two = [...one, task('2', '2026-12-01T11:00:00.000Z')];

describe('rowsKeeper', () => {
  let state: DocumentVisibilityState = 'visible';

  beforeEach(() => {
    vi.useFakeTimers();
    state = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (document as { visibilityState?: unknown }).visibilityState;
  });

  it('saves the latest rows once, a second after the first change', async () => {
    const copy = await memoryCopies().open('u1');
    const saveRows = vi.spyOn(copy, 'saveRows');
    const keeper = rowsKeeper<Task>(copy, 'f1', 'tasks');

    keeper.save(one, 100);
    keeper.save(two, 200);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS - 1);
    expect(saveRows).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(saveRows).toHaveBeenCalledTimes(1);
    expect(await keeper.load()).toEqual({ rows: two, readAt: 200, newest: '2026-12-01T11:00:00.000Z' });
  });

  it('saves at once when the tab is hidden or the page goes away', async () => {
    const copy = await memoryCopies().open('u1');
    const saveRows = vi.spyOn(copy, 'saveRows');
    const keeper = rowsKeeper<Task>(copy, 'f1', 'tasks');

    keeper.save(one, 100);
    state = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(saveRows).toHaveBeenCalledTimes(1);

    keeper.save(two, 200);
    window.dispatchEvent(new Event('pagehide'));
    expect(saveRows).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);
    expect(saveRows).toHaveBeenCalledTimes(2);
  });

  it('tells afterSave which rows it saved', async () => {
    const copy = await memoryCopies().open('u1');
    const afterSave = vi.fn();
    rowsKeeper<Task>(copy, 'f1', 'recipes', afterSave).save(two, 200);
    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);
    expect(afterSave).toHaveBeenCalledWith(two);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/data/offline/keeper.test.ts`
Expected: FAIL, `Failed to load url ./keeper`.

- [ ] **Step 3: Write `keeper.ts`**

Create `src/data/offline/keeper.ts`:

```ts
import type { Base } from '../../domain/types';
import type { CollectionName, SavedCopy, SavedRows } from './savedCopy';
import { newestOf } from './savedCopy';

/** How often one collection's rows are written to the device copy, at most. */
export const SAVE_EVERY_MS = 1_000;

/** One collection's part of the device copy, as the row cache sees it (../cache.ts). */
export interface RowsKeeper<T extends Base> {
  /** The rows saved on an earlier visit, or null. Never rejects. */
  load(): Promise<SavedRows<T> | null>;
  /**
   * Saves `rows`, read at `readAt`. Batched: the latest call within
   * SAVE_EVERY_MS of the first wins, and a tab being hidden or closed saves
   * at once, so ticking through a list writes once a second, not per tick.
   */
  save(rows: T[], readAt: number): void;
}

/** Keepers holding rows not yet written, flushed when the tab is hidden or the page goes. */
const unsaved = new Set<() => void>();
let watchingHide = false;

function watchHide(): void {
  if (watchingHide || typeof window === 'undefined') return;
  watchingHide = true;
  const flushAll = (): void => {
    for (const flush of [...unsaved]) flush();
  };
  window.addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
}

/** `afterSave` hears each set of rows as it is written (the recipes prune kept photos with it, ../cache.ts). */
export function rowsKeeper<T extends Base>(copy: SavedCopy, familyId: string, name: CollectionName, afterSave?: (rows: T[]) => void): RowsKeeper<T> {
  let latest: SavedRows<T> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    unsaved.delete(flush);
    if (latest === null) return;
    const saved = latest;
    latest = null;
    void copy.saveRows(familyId, name, saved);
    afterSave?.(saved.rows);
  };

  return {
    load: () => copy.rows<T>(familyId, name),
    save(rows, readAt) {
      latest = { rows, readAt, newest: newestOf(rows) };
      watchHide();
      unsaved.add(flush);
      if (timer === null) timer = setTimeout(flush, SAVE_EVERY_MS);
    },
  };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/data/offline/keeper.test.ts && npx tsc --noEmit`
Expected: PASS (3 cases); no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/data/offline/keeper.ts src/data/offline/keeper.test.ts
git commit -m "Data: a collection's rows are saved to the device at most once a second, and at once on hide

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The row cache shows and saves the device copy

**Files:**
- Modify: `src/data/cache.ts`
- Modify: `src/data/cache.test.ts`

**Interfaces:**
- Consumes: `rowsKeeper`, `RowsKeeper`, `SAVE_EVERY_MS` (Task 3); `SavedCopy`, `CollectionName` (Task 1); `memoryCopies` (Task 1, tests).
- Produces:
  - `Rows<T>` gains `savedAt: number | null`.
  - `new CachedCollection(source, keeper?: RowsKeeper<T> | null)`.
  - `CachedCollection.keepSaved(maxAgeMs: number): Promise<void>`.
  - `withCache(store: DataStore, copy?: SavedCopy | null): DataStore`.
  - `BACKGROUND_SAVE_MS = 5_000`, `BACKGROUND_STALE_MS = 86_400_000`; `preloadStore()` saves Shows and Addresses in the background.

- [ ] **Step 1: Bring the existing snapshot assertions up to the new shape**

In `src/data/cache.test.ts`, every `toEqual({ rows: ..., loaded: ..., failed: ... })` on a snapshot gains `savedAt: null`. They are at the lines that read:

```ts
    expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false });
```

(three places: "reads once however many watch", "keeps rows for the next screen", and twice in "is not loaded, says so" / "keeps the rows it had" / "reads open collections again"), and

```ts
      expect(cache.getSnapshot()).toEqual({ rows: [], loaded: false, failed: true });
      expect(cache.getSnapshot()).toEqual({ rows: [], loaded: false, failed: false });
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: true });
```

Change each to end `..., savedAt: null }`. Find them all with:

```bash
grep -n "loaded: \(true\|false\), failed: \(true\|false\) })" src/data/cache.test.ts
```

Expected: 8 lines before the change, 0 after.

- [ ] **Step 2: Write the failing tests**

In `src/data/cache.test.ts`, replace the imports at the top with:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../domain/types';
import { BACKGROUND_SAVE_MS, CachedCollection, preloadStore, withCache } from './cache';
import { runDataStoreContract } from './collection.contract';
import { createLocalStore } from './local/localStore';
import { SAVE_EVERY_MS, rowsKeeper } from './offline/keeper';
import type { RowsKeeper } from './offline/keeper';
import { memoryCopies, memoryShelf } from './offline/memoryCopy';
import type { SavedCopy, SavedRows } from './offline/savedCopy';
import type { ChangeListener, Collection } from './types';
```

After the existing `runDataStoreContract('local, cached', ...)` call, add:

```ts
// With a device copy attached the cache is just as invisible.
const contractShelf = memoryShelf();
runDataStoreContract(
  'local, cached, with a device copy',
  async (familyId) => withCache(createLocalStore(familyId), await memoryCopies(contractShelf).open('u-contract')),
  () => {
    localStorage.clear();
    contractShelf.rows.clear();
    contractShelf.photos.clear();
  },
);
```

After the `titles` helper, add:

```ts
/** A device copy holding these tasks for family 'f', read at `readAt`. */
async function savedCopyWith(rows: Task[], readAt = 1_000): Promise<SavedCopy> {
  const copy = await memoryCopies().open('u1');
  await copy.saveRows('f', 'tasks', { rows, readAt, newest: null });
  return copy;
}

const keeperOf = (copy: SavedCopy): RowsKeeper<Task> => rowsKeeper<Task>(copy, 'f', 'tasks');

/** A keeper whose saved rows arrive when the test says, and whose saves are recorded. */
function controlledKeeper() {
  let arrive: (saved: SavedRows<Task> | null) => void = () => undefined;
  const keeper: RowsKeeper<Task> = {
    load: () => new Promise((resolve) => (arrive = resolve)),
    save: vi.fn(),
  };
  return {
    keeper,
    arrive: async (saved: SavedRows<Task> | null) => {
      arrive(saved);
      await flush();
      await flush();
    },
  };
}

/** Lets a memory copy's saved rows reach the cache. */
async function settleSaved(): Promise<void> {
  await flush();
  await flush();
}
```

At the end of the file (inside the outer `describe('CachedCollection', ...)` block's closing, as a sibling of `describe('when a read fails', ...)`), add:

```ts
  describe('with a device copy', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('shows the saved rows while the first read is out, then the fresh ones', async () => {
      const backend = controlledSource([task('1', 'Bins'), task('2', 'Dishes')]);
      const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
      cache.subscribe(() => undefined);
      await settleSaved();

      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: false, savedAt: 1_000 });

      await backend.finishRead();
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins'), task('2', 'Dishes')], loaded: true, failed: false, savedAt: null });
    });

    it('says the rows are fresh when the read finds nothing new', async () => {
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
      const heard = vi.fn();
      cache.subscribe(heard);
      await settleSaved();
      heard.mockClear();

      await backend.finishRead();
      expect(cache.getSnapshot().savedAt).toBeNull();
      expect(heard).toHaveBeenCalledTimes(1);
    });

    it('keeps the saved rows on show, loaded, when the read fails', async () => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const backend = controlledSource([]);
      const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
      cache.subscribe(() => undefined);
      await settleSaved();

      await backend.failRead();
      expect(cache.getSnapshot()).toEqual({ rows: [task('1', 'Bins')], loaded: true, failed: true, savedAt: 1_000 });
    });

    it('drops saved rows that arrive after the first read', async () => {
      const keeper = controlledKeeper();
      const backend = controlledSource([task('1', 'Recycling')]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      await backend.finishRead();
      await keeper.arrive({ rows: [task('1', 'Bins')], readAt: 1_000, newest: null });
      expect(titles(cache)).toEqual(['Recycling']);
      expect(cache.getSnapshot().savedAt).toBeNull();
    });

    it('lays a write confirmed before the saved rows arrive over them', async () => {
      const keeper = controlledKeeper();
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      const update = cache.update('1', { title: 'Recycling' });
      await backend.finishWrite();
      await update;
      await keeper.arrive({ rows: [task('1', 'Bins')], readAt: 1_000, newest: null });

      expect(titles(cache)).toEqual(['Recycling']);
      expect(cache.getSnapshot().savedAt).toBe(1_000);
    });

    it('saves what a read returns and what a write confirms, never an edit on its way', async () => {
      const keeper = controlledKeeper();
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      await backend.finishRead();
      expect(keeper.keeper.save).toHaveBeenLastCalledWith([task('1', 'Bins')], expect.any(Number));

      const update = cache.update('1', { title: 'Recycling' });
      expect(keeper.keeper.save).toHaveBeenCalledTimes(1);
      await backend.finishWrite();
      await update;
      expect(keeper.keeper.save).toHaveBeenLastCalledWith([{ ...task('1', 'Recycling'), updatedAt: '2026-09-27T11:00:00.000Z' }], expect.any(Number));
    });

    it('saves nothing from a failed read, and an empty table as empty', async () => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const keeper = controlledKeeper();
      const backend = controlledSource([]);
      const cache = new CachedCollection(backend.source, keeper.keeper);
      cache.subscribe(() => undefined);

      await backend.failRead();
      expect(keeper.keeper.save).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);
      await backend.finishRead();
      expect(keeper.keeper.save).toHaveBeenCalledWith([], expect.any(Number));
    });

    it('reads and saves a collection nobody opened when its copy is missing or old, once', async () => {
      vi.useFakeTimers();
      const copy = await memoryCopies().open('u1');
      const backend = controlledSource([task('1', 'Bins')]);
      const cache = new CachedCollection(backend.source, keeperOf(copy));

      const kept = cache.keepSaved(60_000);
      await settleSaved();
      await backend.finishRead();
      await kept;
      await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);
      expect((await copy.rows<Task>('f', 'tasks'))?.rows).toEqual([task('1', 'Bins')]);

      await cache.keepSaved(60_000);
      expect(backend.source.list).toHaveBeenCalledTimes(1);
      expect(cache.getSnapshot().loaded).toBe(false);
    });

    it('saves Shows and Addresses in the background after sign-in, not History', async () => {
      vi.useFakeTimers();
      const copy = await memoryCopies().open('u1');
      const store = withCache(createLocalStore('f-background'), copy);

      preloadStore(store);
      await vi.advanceTimersByTimeAsync(BACKGROUND_SAVE_MS + SAVE_EVERY_MS);

      expect(await copy.rows('f-background', 'shows')).toMatchObject({ rows: [] });
      expect(await copy.rows('f-background', 'addresses')).toMatchObject({ rows: [] });
      expect(await copy.rows('f-background', 'taskCompletions')).toBeNull();
    });
  });
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/data/cache.test.ts`
Expected: FAIL. The updated snapshot assertions fail on the missing `savedAt`, the new cases on `keepSaved is not a function`, `BACKGROUND_SAVE_MS` undefined, and rows never shown from the copy.

- [ ] **Step 4: Change `cache.ts`**

In `src/data/cache.ts`, replace the imports:

```ts
import type { Base, NewRow } from '../domain/types';
import { AWAY_MS, onComeBack, retryDelay } from './retry';
import type { ChangeListener, Collection, DataStore, Unsubscribe } from './types';
```

with:

```ts
import type { Base, NewRow } from '../domain/types';
import { rowsKeeper } from './offline/keeper';
import type { RowsKeeper } from './offline/keeper';
import type { CollectionName, SavedCopy } from './offline/savedCopy';
import { AWAY_MS, onComeBack, retryDelay } from './retry';
import type { ChangeListener, Collection, DataStore, Unsubscribe } from './types';
```

In the module doc comment, after the bullet that ends `again, for the changes realtime missed while the device slept.`, add:

```ts
 *   * With a device copy (offline/), a collection shows the rows this device
 *     saved on an earlier visit while its first read is out, and saves every
 *     read that lands and every write the backend confirms. Saved rows count
 *     as loaded: they came from a real read, just not this tab's.
```

In `interface Rows<T>`, replace the `loaded` field's comment:

```ts
  /** False until the first read lands, so "no rows" and "not read yet" differ. */
```

with:

```ts
  /**
   * False until the first read lands, or this device's saved rows are shown,
   * so "no rows" and "not read yet" differ.
   */
```

and after the `failed` field, add:

```ts
  /**
   * When the rows on show were read, if they are this device's copy of an
   * earlier visit (offline/), in ms since the epoch; null once a read has
   * landed in this tab.
   */
  savedAt: number | null;
```

Replace:

```ts
  private snapshot: Rows<T> = { rows: [], loaded: false, failed: false };
```

with:

```ts
  private snapshot: Rows<T> = { rows: [], loaded: false, failed: false, savedAt: null };
```

Replace:

```ts
  private landedDuringRead: Edit<T>[] = [];

  constructor(private readonly source: Collection<T>) {}
```

with:

```ts
  private landedDuringRead: Edit<T>[] = [];

  /** When base was read: the saved rows' readAt, or when the latest read landed. */
  private baseReadAt = 0;
  /** Set while base holds rows from the device copy that no read has replaced yet. */
  private savedAt: number | null = null;
  /** When those saved rows went on show (Date.now()). */
  private savedShownAt = 0;
  private loadingSaved = false;
  /** Writes confirmed before anything loaded, laid over saved rows that arrive after them. */
  private landedBeforeLoad: Edit<T>[] = [];
  /** A keepSaved() on its way, so two never overlap. */
  private keeping: Promise<void> | null = null;

  constructor(
    private readonly source: Collection<T>,
    /** This collection's part of the device copy (offline/keeper.ts), or null for none. */
    private readonly keeper: RowsKeeper<T> | null = null,
  ) {}
```

In `write()`, replace:

```ts
      const landed = settle(result);
      this.base = landed(this.base);
      if (this.reading) this.landedDuringRead.push(landed);
      return result;
```

with:

```ts
      const landed = settle(result);
      this.base = landed(this.base);
      if (this.reading) this.landedDuringRead.push(landed);
      // Before anything loaded, base is not the table: keep the write for the
      // saved rows to come, and save nothing.
      if (!this.loaded) this.landedBeforeLoad.push(landed);
      else this.keeper?.save(this.base, this.baseReadAt);
      return result;
```

In `open()`, replace:

```ts
      open.add(this);
      watchComeBack();
      this.read();
```

with:

```ts
      open.add(this);
      watchComeBack();
      this.loadSaved();
      this.read();
```

In `read()`, replace the success handler:

```ts
        (read) => {
          let rows = read;
          for (const landed of this.landedDuringRead) rows = landed(rows);
          const changed = !this.loaded || !sameRows(this.base, rows);
          const recovered = this.failed;
          this.loaded = true;
          this.failed = false;
          this.failures = 0;
          failing.delete(this);
          if (changed) this.base = rows;
          if (changed || recovered) this.emit();
        },
```

with:

```ts
        (read) => {
          let rows = read;
          for (const landed of this.landedDuringRead) rows = landed(rows);
          const changed = !this.loaded || !sameRows(this.base, rows);
          const recovered = this.failed;
          const wasSaved = this.savedAt !== null;
          this.loaded = true;
          this.failed = false;
          this.savedAt = null;
          this.landedBeforeLoad = [];
          this.failures = 0;
          failing.delete(this);
          if (changed) this.base = rows;
          this.baseReadAt = Date.now();
          this.keeper?.save(this.base, this.baseReadAt);
          if (changed || recovered || wasSaved) this.emit();
        },
```

After the `cancelRetry()` method, add:

```ts
  /** Shows this device's copy while the first read is out, if the copy gets there first. */
  private loadSaved(): void {
    if (this.keeper === null || this.loaded || this.loadingSaved) return;
    this.loadingSaved = true;
    void this.keeper
      .load()
      .catch(() => null)
      .then((saved) => {
        this.loadingSaved = false;
        // A read that landed first is newer: the copy has nothing to add.
        if (saved === null || this.loaded) return;
        let rows = saved.rows;
        for (const landed of this.landedBeforeLoad) rows = landed(rows);
        this.base = rows;
        this.baseReadAt = saved.readAt;
        this.loaded = true;
        this.savedAt = saved.readAt;
        this.savedShownAt = Date.now();
        this.emit();
      });
  }

  /**
   * Reads the backend once and saves what it returns, if this device's copy
   * is missing or older than `maxAgeMs`, without opening the collection: so a
   * page never opened on this device still opens offline. An open collection
   * saves on every read already. A failure is logged and left for the next
   * launch.
   */
  keepSaved(maxAgeMs: number): Promise<void> {
    if (this.keeping === null) {
      this.keeping = this.saveFresh(maxAgeMs).finally(() => {
        this.keeping = null;
      });
    }
    return this.keeping;
  }

  private async saveFresh(maxAgeMs: number): Promise<void> {
    const keeper = this.keeper;
    if (keeper === null || this.stopSource !== null) return;
    const saved = await keeper.load();
    if (saved !== null && Date.now() - saved.readAt < maxAgeMs) return;
    try {
      const rows = await this.source.list();
      // Opened meanwhile: its own read saves.
      if (this.stopSource === null) keeper.save(rows, Date.now());
    } catch (error) {
      console.warn('Could not save rows for later:', error);
    }
  }
```

In `emit()`, replace:

```ts
    this.snapshot = { rows, loaded: this.loaded, failed: this.failed };
```

with:

```ts
    this.snapshot = { rows, loaded: this.loaded, failed: this.failed, savedAt: this.savedAt };
```

Replace the whole of `withCache()` and `preloadStore()` (from `/** A store whose every collection is cached. Photos pass straight through. */` to the end of the file) with:

```ts
/**
 * A store whose every collection is cached. With `copy`, each collection
 * shows and saves this device's copy (offline/); without one (the demo
 * backend, which lives on the device already), nothing is saved.
 */
export function withCache(store: DataStore, copy: SavedCopy | null = null): DataStore {
  const cached = <T extends Base>(collection: Collection<T>, name: CollectionName): CachedCollection<T> =>
    new CachedCollection(collection, copy === null ? null : rowsKeeper<T>(copy, store.familyId, name));
  return {
    familyId: store.familyId,
    members: cached(store.members, 'members'),
    columns: cached(store.columns, 'columns'),
    tasks: cached(store.tasks, 'tasks'),
    taskCompletions: cached(store.taskCompletions, 'taskCompletions'),
    recipes: cached(store.recipes, 'recipes'),
    dietProfiles: cached(store.dietProfiles, 'dietProfiles'),
    listItems: cached(store.listItems, 'listItems'),
    listGroups: cached(store.listGroups, 'listGroups'),
    shows: cached(store.shows, 'shows'),
    addresses: cached(store.addresses, 'addresses'),
    photos: store.photos,
  };
}

/** How long after sign-in the pages sign-in does not read are saved for offline use. */
export const BACKGROUND_SAVE_MS = 5_000;
/** Their saved copy is renewed when older than this: a day. */
export const BACKGROUND_STALE_MS = 86_400_000;

/** Starts reading every collection at once, ahead of the screens that show them. */
export function preloadStore(store: DataStore): void {
  for (const collection of [
    store.members,
    store.columns,
    store.tasks,
    store.recipes,
    store.dietProfiles,
    store.listItems,
    store.listGroups,
  ]) {
    cacheOf<Base>(collection).preload();
  }
  // Shows and Addresses are read when their pages open. Their copy is kept
  // fresh behind the app, so they open offline even if never opened on this
  // device. History grows without end and is saved only once opened.
  setTimeout(() => {
    for (const collection of [store.shows, store.addresses]) void cacheOf<Base>(collection).keepSaved(BACKGROUND_STALE_MS);
  }, BACKGROUND_SAVE_MS);
}
```

- [ ] **Step 5: Run the tests and types**

Run: `npx vitest run src/data && npx tsc --noEmit`
Expected: PASS: the existing cases, the new nine, and the contract twice (cached, and cached with a copy). No type errors. If a screen or test elsewhere builds a `Rows` object by hand, `tsc` names it: add `savedAt: null` there.

- [ ] **Step 6: Commit**

```bash
git add src/data/cache.ts src/data/cache.test.ts
git commit -m "Data: the row cache shows this device's saved rows until a read lands, and saves what lands

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: When saved rows stand in for a read (the banner's summary)

**Files:**
- Modify: `src/data/cache.ts`
- Modify: `src/data/useCollection.ts`
- Modify: `src/data/cache.test.ts`

**Interfaces:**
- Consumes: `CachedCollection` with `savedAt` (Task 4).
- Produces: in `cache.ts`, `SAVED_GRACE_MS = 4_000`, `showingSavedSince(): number | null`, `onShowingSaved(listener: () => void): () => void`; in `useCollection.ts`, `useShowingSavedSince(): number | null`.

- [ ] **Step 1: Write the failing tests**

At the end of `src/data/cache.test.ts` (top level, after the outer `describe`), add:

```ts
describe('showingSavedSince', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** A fresh copy of the module: collections other cases left open would count. */
  async function freshCache() {
    vi.resetModules();
    return import('./cache');
  }

  it('stays null when fresh rows replace the saved ones quickly', async () => {
    const { CachedCollection, SAVED_GRACE_MS, showingSavedSince } = await freshCache();
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
    cache.subscribe(() => undefined);
    await settleSaved();

    await vi.advanceTimersByTimeAsync(1_000);
    await backend.finishRead();
    await vi.advanceTimersByTimeAsync(SAVED_GRACE_MS);
    expect(showingSavedSince()).toBeNull();
  });

  it('gives when the saved rows were read once their read has failed', async () => {
    const { CachedCollection, showingSavedSince } = await freshCache();
    const backend = controlledSource([]);
    const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
    cache.subscribe(() => undefined);
    await settleSaved();
    expect(showingSavedSince()).toBeNull();

    await backend.failRead();
    expect(showingSavedSince()).toBe(1_000);
  });

  it('gives it once a read has been out for SAVED_GRACE_MS, and clears when the read lands', async () => {
    const { CachedCollection, SAVED_GRACE_MS, showingSavedSince } = await freshCache();
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000)));
    cache.subscribe(() => undefined);
    await settleSaved();

    await vi.advanceTimersByTimeAsync(SAVED_GRACE_MS - 1);
    expect(showingSavedSince()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(showingSavedSince()).toBe(1_000);

    await backend.finishRead();
    expect(showingSavedSince()).toBeNull();
  });

  it('gives the oldest of several, and tells its listeners', async () => {
    const { CachedCollection, onShowingSaved, showingSavedSince } = await freshCache();
    const heard = vi.fn();
    onShowingSaved(heard);
    const older = controlledSource([]);
    const newer = controlledSource([]);
    new CachedCollection(older.source, keeperOf(await savedCopyWith([task('1', 'Bins')], 1_000))).subscribe(() => undefined);
    new CachedCollection(newer.source, keeperOf(await savedCopyWith([task('2', 'Dishes')], 2_000))).subscribe(() => undefined);
    await settleSaved();

    await newer.failRead();
    expect(showingSavedSince()).toBe(2_000);
    await older.failRead();
    expect(showingSavedSince()).toBe(1_000);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/data/cache.test.ts -t showingSavedSince`
Expected: FAIL, `showingSavedSince is not a function`.

- [ ] **Step 3: Add the summary to `cache.ts`**

In `src/data/cache.ts`, replace:

```ts
interface Rereadable {
  retry: () => void;
  refresh: () => void;
}
```

with:

```ts
interface Rereadable {
  retry: () => void;
  refresh: () => void;
  savedOnShow: (now: number) => number | null;
}

/** How long saved rows may stand in for a read before the offline banner says so. */
export const SAVED_GRACE_MS = 4_000;
```

After the `writesSettled()` function, add:

```ts
let savedSince: number | null = null;
const savedListeners = new Set<() => void>();

/** Works out showingSavedSince() again, and tells listeners if it changed. */
function updateSavedSince(): void {
  const now = Date.now();
  let oldest: number | null = null;
  for (const cache of open) {
    const since = cache.savedOnShow(now);
    if (since !== null && (oldest === null || since < oldest)) oldest = since;
  }
  if (oldest === savedSince) return;
  savedSince = oldest;
  for (const listener of [...savedListeners]) listener();
}

/**
 * When the oldest saved rows on show were read (ms since the epoch), while
 * any open collection shows this device's copy because its read failed or
 * has been out longer than SAVED_GRACE_MS; null otherwise. The offline banner
 * reads it (../app/OfflineBanner.tsx).
 */
export function showingSavedSince(): number | null {
  return savedSince;
}

/** Calls `listener` whenever showingSavedSince() changes. Returns the way to stop. */
export function onShowingSaved(listener: () => void): () => void {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}
```

In `closeSoon()`, replace:

```ts
        open.delete(this);
        failing.delete(this);
```

with:

```ts
        open.delete(this);
        failing.delete(this);
        updateSavedSince();
```

In `loadSaved()`, replace:

```ts
        this.savedShownAt = Date.now();
        this.emit();
```

with:

```ts
        this.savedShownAt = Date.now();
        this.emit();
        // The banner shows if no read has replaced them by then.
        setTimeout(updateSavedSince, SAVED_GRACE_MS);
```

After the `keepSaved()`/`saveFresh()` methods, add:

```ts
  /** savedAt while saved rows stand in for a read that failed or is past SAVED_GRACE_MS; else null. */
  savedOnShow(now: number): number | null {
    if (this.savedAt === null) return null;
    return this.failed || now - this.savedShownAt >= SAVED_GRACE_MS ? this.savedAt : null;
  }
```

In `emit()`, after the line `for (const listener of [...this.listeners]) listener();`, add:

```ts
    updateSavedSince();
```

- [ ] **Step 4: Add the hook**

In `src/data/useCollection.ts`, replace:

```ts
import { cacheOf, writesSettled } from './cache';
```

with:

```ts
import { cacheOf, onShowingSaved, showingSavedSince, writesSettled } from './cache';
```

At the end of the file, add:

```ts
/**
 * When the oldest of this device's saved rows on show were read, while a
 * collection shows them because its read failed or is slow; else null
 * (cache.ts showingSavedSince()). For the offline banner.
 */
export function useShowingSavedSince(): number | null {
  return useSyncExternalStore(onShowingSaved, showingSavedSince);
}
```

- [ ] **Step 5: Run the tests and types**

Run: `npx vitest run src/data && npx tsc --noEmit`
Expected: PASS; no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/data/cache.ts src/data/useCollection.ts src/data/cache.test.ts
git commit -m "Data: the cache says when saved rows stand in for a read that failed or is slow

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: A lost connection is its own error, and an undone write says so

**Files:**
- Modify: `src/data/types.ts` (a `ConnectionLost` class)
- Modify: `src/data/supabase/supabaseStore.ts` (`fail()` and its four row calls)
- Modify: `src/data/supabase/signedIn.ts` (`requireSession()`)
- Modify: `src/data/supabase/signedIn.test.ts`
- Modify: `src/data/cache.ts` (`onUnsaved()`)
- Modify: `src/data/useCollection.ts` (re-export `onUnsaved`)
- Modify: `src/data/cache.test.ts`

**Interfaces:**
- Produces: `class ConnectionLost extends Error` in `src/data/types.ts`; `onUnsaved(listener: () => void): () => void` in `cache.ts`, re-exported from `useCollection.ts`.

- [ ] **Step 1: Write the failing adapter tests**

In `src/data/supabase/signedIn.test.ts`, replace the imports:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { createSupabaseAccount } from './supabaseAccount';
import { createSupabaseStore } from './supabaseStore';
```

with:

```ts
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { ConnectionLost } from '../types';
import { createSupabaseAccount } from './supabaseAccount';
import { createSupabaseStore } from './supabaseStore';
```

In `fakeClient()`, replace the `state` declaration's first lines:

```ts
  const state = {
    session: { access_token: 'token' } as object | null,
    listError: null as { message: string } | null,
```

with:

```ts
  const state = {
    session: { access_token: 'token' } as object | null,
    /** What getSession() says went wrong, with no session. */
    sessionError: null as Error | null,
    listError: null as { message: string } | null,
    /** postgrest-js's status: 0 when the request never reached the server. */
    status: 200,
    deleteError: null as { message: string } | null,
```

Replace `answer`:

```ts
  const answer = (from: number, to: number) =>
    state.listError === null
      ? { data: state.rows.slice(from, Math.min(to + 1, from + MAX_ROWS)), error: null }
      : { data: null, error: state.listError };
```

with:

```ts
  const answer = (from: number, to: number) =>
    state.listError === null
      ? { data: state.rows.slice(from, Math.min(to + 1, from + MAX_ROWS)), error: null, status: state.status }
      : { data: null, error: state.listError, status: state.status };
```

Replace the auth line:

```ts
    auth: { getSession: async () => ({ data: { session: state.session }, error: null }), refreshSession },
```

with:

```ts
    auth: { getSession: async () => ({ data: { session: state.session }, error: state.sessionError }), refreshSession },
```

Replace the delete fake's answer:

```ts
          eq: async () => {
            state.requests.push(`delete ${table}`);
            return { error: null };
          },
```

with:

```ts
          eq: async () => {
            state.requests.push(`delete ${table}`);
            return { error: state.deleteError, status: state.status };
          },
```

At the end of the file, add:

```ts
describe('the Supabase adapter when the network fails', () => {
  const failure = async (promise: Promise<unknown>): Promise<unknown> => promise.then(() => null, (error: unknown) => error);

  it('says a read that never reached the server lost the connection', async () => {
    const { client, state } = fakeClient();
    state.listError = { message: 'TypeError: Failed to fetch' };
    state.status = 0;
    expect(await failure(createSupabaseStore('f', client).listItems.list())).toBeInstanceOf(ConnectionLost);
  });

  it('says so for a delete too', async () => {
    const { client, state } = fakeClient();
    state.deleteError = { message: 'TypeError: Failed to fetch' };
    state.status = 0;
    expect(await failure(createSupabaseStore('f', client).listItems.remove('item'))).toBeInstanceOf(ConnectionLost);
  });

  it('never blames the connection for a refusal', async () => {
    const { client, state } = fakeClient();
    state.listError = { message: 'permission denied for table list_items' };
    state.status = 403;
    const error = await failure(createSupabaseStore('f', client).listItems.list());
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ConnectionLost);
  });

  it('says a session refresh that could not reach the server lost the connection, and one the server failed did not', async () => {
    const { client, state } = fakeClient();
    state.session = null;
    state.sessionError = new AuthRetryableFetchError('Failed to fetch', 0);
    expect(await failure(createSupabaseStore('f', client).listItems.list())).toBeInstanceOf(ConnectionLost);

    state.sessionError = new AuthRetryableFetchError('Service Unavailable', 503);
    expect(await failure(createSupabaseStore('f', client).listItems.list())).not.toBeInstanceOf(ConnectionLost);
    expect(state.requests).toEqual([]);
  });
});
```

- [ ] **Step 2: Write the failing cache test**

In `src/data/cache.test.ts`, add `ConnectionLost` to the types import:

```ts
import { ConnectionLost } from './types';
import type { ChangeListener, Collection } from './types';
```

and `onUnsaved` to the cache import:

```ts
import { BACKGROUND_SAVE_MS, CachedCollection, onUnsaved, preloadStore, withCache } from './cache';
```

In `controlledSource()`, replace:

```ts
  const writes: Array<{ succeed: () => void; fail: () => void }> = [];
```

with:

```ts
  const writes: Array<{ succeed: () => void; fail: (error?: Error) => void }> = [];
```

replace:

```ts
      writes.push({ succeed: () => resolve(result()), fail: () => reject(new Error('refused')) });
```

with:

```ts
      writes.push({ succeed: () => resolve(result()), fail: (error) => reject(error ?? new Error('refused')) });
```

and replace:

```ts
    finishWrite: async (ok = true) => {
      const write = writes.shift();
      if (ok) write?.succeed();
      else write?.fail();
      await flush();
    },
```

with:

```ts
    /** Confirms the oldest write, or refuses it (with `error`, or a plain refusal). */
    finishWrite: async (ok = true, error?: Error) => {
      const write = writes.shift();
      if (ok) write?.succeed();
      else write?.fail(error);
      await flush();
    },
```

Inside `describe('CachedCollection', ...)`, after the case `'puts the rows back when the backend refuses a write, and still rejects'`, add:

```ts
  it('says a write was undone for want of a connection, and not when the backend refused it', async () => {
    const heard = vi.fn();
    const stop = onUnsaved(heard);
    const backend = controlledSource([task('1', 'Bins')]);
    const cache = new CachedCollection(backend.source);
    cache.subscribe(() => undefined);
    await backend.finishRead();

    const offline = cache.update('1', { title: 'Recycling' });
    await backend.finishWrite(false, new ConnectionLost('tasks.update: TypeError: Failed to fetch'));
    await expect(offline).rejects.toBeInstanceOf(ConnectionLost);
    expect(titles(cache)).toEqual(['Bins']);
    expect(heard).toHaveBeenCalledTimes(1);

    const refused = cache.update('1', { title: 'Recycling' });
    await backend.finishWrite(false);
    await expect(refused).rejects.toThrow('refused');
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/data/supabase/signedIn.test.ts src/data/cache.test.ts`
Expected: FAIL: `ConnectionLost` is not exported from `../types`, and `onUnsaved` is not a function.

- [ ] **Step 4: Add `ConnectionLost`**

At the end of `src/data/types.ts`, add:

```ts

/**
 * A request that failed because the network did, not because the backend
 * refused it. Adapters throw it for that case only, so the app can say "you're
 * offline" without blaming the connection for a refusal (cache.ts onUnsaved(),
 * ../app/UnsavedToast.tsx).
 */
export class ConnectionLost extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConnectionLost';
  }
}
```

- [ ] **Step 5: Classify failures in the Supabase adapter**

In `src/data/supabase/signedIn.ts`, replace:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
```

with:

```ts
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ConnectionLost } from '../types';
```

and replace `requireSession()`'s body:

```ts
  const { data, error } = await client.auth.getSession();
  if (data.session === null) throw new Error(error === null ? 'Not signed in' : `Not signed in: ${error.message}`);
```

with:

```ts
  const { data, error } = await client.auth.getSession();
  if (data.session !== null) return;
  const message = error === null ? 'Not signed in' : `Not signed in: ${error.message}`;
  // A refresh that never reached the server (auth-js's status 0): still signed in, just offline.
  throw isAuthRetryableFetchError(error) && error.status === 0 ? new ConnectionLost(message) : new Error(message);
```

In `src/data/supabase/supabaseStore.ts`, replace:

```ts
import type { ChangeListener, Collection, DataStore, PhotoStore, Unsubscribe } from '../types';
```

with:

```ts
import { ConnectionLost } from '../types';
import type { ChangeListener, Collection, DataStore, PhotoStore, Unsubscribe } from '../types';
```

Replace `fail()`:

```ts
function fail(table: TableName, action: string, message: string): never {
  throw new Error(`${table}.${action}: ${message}`);
}
```

with:

```ts
/**
 * Throws for a failed request: ConnectionLost when it never reached the
 * server (postgrest-js answers status 0 for a fetch that threw, the read time
 * limit's abort included), an Error for anything the server said.
 */
function fail(table: TableName, action: string, message: string, status?: number): never {
  const text = `${table}.${action}: ${message}`;
  throw status === 0 ? new ConnectionLost(text) : new Error(text);
}
```

In `list()`, replace:

```ts
        const { data, error } = await client
          .from(table)
          .select('*')
          .eq('family_id', familyId)
          .order('id')
          .range(from, from + LIST_PAGE - 1);
        if (error !== null) {
          refreshIfExpired(client, error.message);
          fail(table, 'list', error.message);
        }
```

with:

```ts
        const { data, error, status } = await client
          .from(table)
          .select('*')
          .eq('family_id', familyId)
          .order('id')
          .range(from, from + LIST_PAGE - 1);
        if (error !== null) {
          refreshIfExpired(client, error.message);
          fail(table, 'list', error.message, status);
        }
```

In `create()`, replace:

```ts
      const { data, error } = await client.from(table).insert(payload).select().single();
      if (error !== null) fail(table, 'create', error.message);
```

with:

```ts
      const { data, error, status } = await client.from(table).insert(payload).select().single();
      if (error !== null) fail(table, 'create', error.message, status);
```

In `update()`, replace:

```ts
      const { data, error } = await client
        .from(table)
        .update(toRow(patch as Record<string, unknown>))
        .eq('id', id)
        .eq('family_id', familyId)
        .select();

      if (error !== null) fail(table, 'update', error.message);
```

with:

```ts
      const { data, error, status } = await client
        .from(table)
        .update(toRow(patch as Record<string, unknown>))
        .eq('id', id)
        .eq('family_id', familyId)
        .select();

      if (error !== null) fail(table, 'update', error.message, status);
```

In `remove()`, replace:

```ts
      const { error } = await client
        .from(table)
        .delete()
        .eq('id', id)
        .eq('family_id', familyId);
      if (error !== null) fail(table, 'remove', error.message);
```

with:

```ts
      const { error, status } = await client
        .from(table)
        .delete()
        .eq('id', id)
        .eq('family_id', familyId);
      if (error !== null) fail(table, 'remove', error.message, status);
```

- [ ] **Step 6: Tell listeners about writes undone offline**

In `src/data/cache.ts`, replace:

```ts
import type { ChangeListener, Collection, DataStore, Unsubscribe } from './types';
```

with:

```ts
import { ConnectionLost } from './types';
import type { ChangeListener, Collection, DataStore, Unsubscribe } from './types';
```

After `onShowingSaved()`, add:

```ts
const unsavedListeners = new Set<() => void>();

/**
 * Calls `listener` whenever a write is undone because the connection was lost
 * (ConnectionLost), not refused: the shell says "Not saved" (../app/UnsavedToast.tsx).
 */
export function onUnsaved(listener: () => void): () => void {
  unsavedListeners.add(listener);
  return () => {
    unsavedListeners.delete(listener);
  };
}
```

In `write()`, replace:

```ts
      else this.keeper?.save(this.base, this.baseReadAt);
      return result;
    } finally {
```

with:

```ts
      else this.keeper?.save(this.base, this.baseReadAt);
      return result;
    } catch (error) {
      // The finally below undoes it on screen; say why when it was the network.
      if (error instanceof ConnectionLost) for (const listener of [...unsavedListeners]) listener();
      throw error;
    } finally {
```

In `src/data/useCollection.ts`, replace:

```ts
/** Resolves once no write is on its way to the backend, in any collection (cache.ts). */
export { writesSettled };
```

with:

```ts
/** Resolves once no write is on its way to the backend, in any collection (cache.ts). */
export { writesSettled };

/** Hears each write undone for want of a connection (cache.ts onUnsaved()). */
export { onUnsaved } from './cache';
```

- [ ] **Step 7: Run the tests and types**

Run: `npx vitest run src/data && npx tsc --noEmit`
Expected: PASS; no type errors.

- [ ] **Step 8: Commit**

```bash
git add src/data/types.ts src/data/supabase/supabaseStore.ts src/data/supabase/signedIn.ts src/data/supabase/signedIn.test.ts src/data/cache.ts src/data/useCollection.ts src/data/cache.test.ts
git commit -m "Data: a request that never reached Supabase is ConnectionLost, and the cache says when one undid a write

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Recipe photos kept on the device

**Files:**
- Create: `src/data/offline/keptPhotos.ts`
- Create: `src/data/offline/keptPhotos.test.ts`
- Modify: `src/data/cache.ts` (`withCache()` wraps photos and prunes them)
- Modify: `src/data/cache.test.ts`

**Interfaces:**
- Consumes: `SavedCopy` (Task 1); `rowsKeeper(..., afterSave)` (Task 3); `withCache(store, copy)` (Task 4).
- Produces: `interface KeptPhotoDeps { fetch(url: string): Promise<Response>; objectUrl(blob: Blob): string }`, `withKeptPhotos(photos: PhotoStore, copy: SavedCopy, deps?: KeptPhotoDeps): PhotoStore`.

- [ ] **Step 1: Write the failing test**

Create `src/data/offline/keptPhotos.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import type { PhotoStore } from '../types';
import { withKeptPhotos } from './keptPhotos';
import type { KeptPhotoDeps } from './keptPhotos';
import { memoryCopies } from './memoryCopy';

/**
 * The backend's photos: a signed link per id, or null. Records which ids each
 * synchronous turn asked for, as Supabase signs one turn's asks in one request.
 */
function backendPhotos(links: Record<string, string | null>) {
  const turns: string[][] = [];
  let turn: string[] | null = null;
  const photos: PhotoStore = {
    put: vi.fn(async () => 'f/new.jpg'),
    url: vi.fn((id: string) => {
      if (turn === null) {
        const asked: string[] = [];
        turn = asked;
        turns.push(asked);
        queueMicrotask(() => {
          turn = null;
        });
      }
      turn.push(id);
      return Promise.resolve(links[id] ?? null);
    }),
    remove: vi.fn(async () => undefined),
  };
  return { photos, turns };
}

function deps(fails = false): KeptPhotoDeps & { fetch: ReturnType<typeof vi.fn> } {
  let made = 0;
  return {
    fetch: vi.fn(async (url: string) => {
      if (fails) throw new TypeError('Failed to fetch');
      return new Response(`bytes of ${url}`, { status: 200, headers: { 'content-type': 'image/jpeg' } });
    }),
    objectUrl: () => `blob:kept-${(made += 1)}`,
  };
}

describe('withKeptPhotos', () => {
  it('shows a kept photo from the device without asking the backend', async () => {
    const copy = await memoryCopies().open('u1');
    await copy.savePhoto('f/a.jpg', new Blob(['a'], { type: 'image/jpeg' }));
    const backend = backendPhotos({});
    const through = deps();

    expect(await withKeptPhotos(backend.photos, copy, through).url('f/a.jpg')).toBe('blob:kept-1');
    expect(backend.photos.url).not.toHaveBeenCalled();
    expect(through.fetch).not.toHaveBeenCalled();
  });

  it('downloads a photo once, keeps it, and answers from the device after', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({ 'f/a.jpg': 'https://storage.example/a?token=1' });
    const through = deps();
    const photos = withKeptPhotos(backend.photos, copy, through);

    expect(await photos.url('f/a.jpg')).toBe('blob:kept-1');
    expect(await photos.url('f/a.jpg')).toBe('blob:kept-1');
    expect(backend.photos.url).toHaveBeenCalledTimes(1);
    expect(through.fetch).toHaveBeenCalledTimes(1);
    expect(await (await copy.photo('f/a.jpg'))?.text()).toBe('bytes of https://storage.example/a?token=1');
  });

  it('asks the backend for every missing photo of a screen in one go', async () => {
    const copy = await memoryCopies().open('u1');
    await copy.savePhoto('f/a.jpg', new Blob(['a']));
    const backend = backendPhotos({ 'f/b.jpg': 'https://storage.example/b', 'f/c.jpg': 'https://storage.example/c' });
    const photos = withKeptPhotos(backend.photos, copy, deps());

    await Promise.all([photos.url('f/a.jpg'), photos.url('f/b.jpg'), photos.url('f/c.jpg')]);
    expect(backend.turns).toEqual([['f/b.jpg', 'f/c.jpg']]);
  });

  it('falls back to the backend link when the download fails, and tries again next time', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({ 'f/a.jpg': 'https://storage.example/a' });
    const photos = withKeptPhotos(backend.photos, copy, deps(true));

    expect(await photos.url('f/a.jpg')).toBe('https://storage.example/a');
    expect(await photos.url('f/a.jpg')).toBe('https://storage.example/a');
    expect(backend.photos.url).toHaveBeenCalledTimes(2);
    expect(await copy.photo('f/a.jpg')).toBeNull();
  });

  it('answers null for a photo the backend has not got, and asks again next time', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({});
    const photos = withKeptPhotos(backend.photos, copy, deps());

    expect(await photos.url('f/gone.jpg')).toBeNull();
    expect(await photos.url('f/gone.jpg')).toBeNull();
    expect(backend.photos.url).toHaveBeenCalledTimes(2);
  });

  it('keeps a new photo as it is put, and removes through the backend', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({});
    const through = deps();
    const photos = withKeptPhotos(backend.photos, copy, through);

    const id = await photos.put(new Blob(['new'], { type: 'image/jpeg' }));
    expect(id).toBe('f/new.jpg');
    expect(await photos.url(id)).toBe('blob:kept-1');
    expect(through.fetch).not.toHaveBeenCalled();

    await photos.remove(id);
    expect(backend.photos.remove).toHaveBeenCalledWith('f/new.jpg');
  });
});
```

Then in `src/data/cache.test.ts`, inside `describe('with a device copy', ...)`, add:

```ts
    it('drops kept photos no recipe names once the recipes are saved', async () => {
      vi.useFakeTimers();
      const copy = await memoryCopies().open('u1');
      await copy.savePhoto('f/a.jpg', new Blob(['a']));
      await copy.savePhoto('f/b.jpg', new Blob(['b']));
      const recipes = [{ ...task('r1', 'Soup'), photoId: 'f/a.jpg' }] as unknown as Recipe[];
      const store = withCache(
        {
          ...createLocalStore('f'),
          recipes: { list: async () => recipes, create: vi.fn(), update: vi.fn(), remove: vi.fn(), subscribe: () => () => undefined },
        },
        copy,
      );

      store.recipes.subscribe(() => undefined);
      await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS);

      expect(await copy.photo('f/a.jpg')).not.toBeNull();
      expect(await copy.photo('f/b.jpg')).toBeNull();
    });
```

and change the domain import at the top of `cache.test.ts` to:

```ts
import type { Recipe, Task } from '../domain/types';
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/data/offline/keptPhotos.test.ts src/data/cache.test.ts`
Expected: FAIL: `Failed to load url ./keptPhotos`, and the pruning case keeps `f/b.jpg`.

- [ ] **Step 3: Write `keptPhotos.ts`**

Create `src/data/offline/keptPhotos.ts`:

```ts
import type { PhotoStore } from '../types';
import type { SavedCopy } from './savedCopy';

/** How a kept photo is fetched and shown; tests pass their own. */
export interface KeptPhotoDeps {
  fetch: (url: string) => Promise<Response>;
  objectUrl: (blob: Blob) => string;
}

const browser: KeptPhotoDeps = {
  fetch: (url) => fetch(url),
  objectUrl: (blob) => URL.createObjectURL(blob),
};

interface Found {
  url: string | null;
  /** From the device, so it can be reused for the life of the page. */
  kept: boolean;
}

/**
 * Recipe photos kept on the device (SavedCopy.photo), so they show offline
 * and come down once rather than at every launch. A photo's id is never
 * reused (a new photo gets a new id), so a kept photo never goes stale.
 *
 * A screen asks for its photos one url() call per card, all in one task. They
 * are looked up on the device together, and the ones missing asked of the
 * backend in one synchronous turn, which Supabase signs in a single request
 * (../supabase/supabaseStore.ts). A download that fails gives the backend's
 * link instead, as before; a photo the device does not have is asked for
 * again next time.
 */
export function withKeptPhotos(photos: PhotoStore, copy: SavedCopy, deps: KeptPhotoDeps = browser): PhotoStore {
  /** Kept photos' object URLs, and lookups on their way, by id. */
  const known = new Map<string, Promise<string | null>>();
  let waiting: Map<string, Array<(found: Found) => void>> | null = null;

  async function download(id: string, link: Promise<string | null>): Promise<Found> {
    const remote = await link;
    if (remote === null) return { url: null, kept: false };
    try {
      const response = await deps.fetch(remote);
      if (!response.ok) return { url: remote, kept: false };
      const blob = await response.blob();
      await copy.savePhoto(id, blob);
      return { url: deps.objectUrl(blob), kept: true };
    } catch {
      return { url: remote, kept: false };
    }
  }

  async function findAll(batch: Map<string, Array<(found: Found) => void>>): Promise<void> {
    const ids = [...batch.keys()];
    const kept = await Promise.all(ids.map((id) => copy.photo(id)));
    // Asked in one synchronous turn, so the backend can answer them together.
    const links = new Map<string, Promise<string | null>>();
    ids.forEach((id, index) => {
      if (kept[index] === null) links.set(id, photos.url(id));
    });
    await Promise.all(
      ids.map(async (id, index) => {
        const blob = kept[index] ?? null;
        const found = blob !== null ? { url: deps.objectUrl(blob), kept: true } : await download(id, links.get(id) as Promise<string | null>);
        for (const resolve of batch.get(id) ?? []) resolve(found);
      }),
    );
  }

  function find(id: string): Promise<Found> {
    return new Promise<Found>((resolve) => {
      if (waiting === null) {
        const batch = new Map<string, Array<(found: Found) => void>>();
        waiting = batch;
        queueMicrotask(() => {
          waiting = null;
          void findAll(batch);
        });
      }
      const resolvers = waiting.get(id);
      if (resolvers === undefined) waiting.set(id, [resolve]);
      else resolvers.push(resolve);
    });
  }

  return {
    async put(blob) {
      const id = await photos.put(blob);
      await copy.savePhoto(id, blob);
      return id;
    },

    url(id) {
      const already = known.get(id);
      if (already !== undefined) return already;
      const url = find(id).then((found) => {
        // Only a kept photo's URL lasts; a signed link expires, and null may change.
        if (!found.kept) known.delete(id);
        return found.url;
      });
      known.set(id, url);
      return url;
    },

    async remove(id) {
      known.delete(id);
      // The kept copy goes with the next recipes save (../cache.ts), once no recipe names it.
      await photos.remove(id);
    },
  };
}
```

- [ ] **Step 4: Wrap photos and prune them in `withCache()`**

In `src/data/cache.ts`, replace:

```ts
import type { Base, NewRow } from '../domain/types';
import { rowsKeeper } from './offline/keeper';
```

with:

```ts
import type { Base, NewRow, Recipe } from '../domain/types';
import { rowsKeeper } from './offline/keeper';
import { withKeptPhotos } from './offline/keptPhotos';
```

In `withCache()`, replace:

```ts
  const cached = <T extends Base>(collection: Collection<T>, name: CollectionName): CachedCollection<T> =>
    new CachedCollection(collection, copy === null ? null : rowsKeeper<T>(copy, store.familyId, name));
```

with:

```ts
  const cached = <T extends Base>(collection: Collection<T>, name: CollectionName, afterSave?: (rows: T[]) => void): CachedCollection<T> =>
    new CachedCollection(collection, copy === null ? null : rowsKeeper<T>(copy, store.familyId, name, afterSave));
```

replace:

```ts
    recipes: cached(store.recipes, 'recipes'),
```

with:

```ts
    // Kept photos no saved recipe names any more are dropped with each save.
    recipes: cached(store.recipes, 'recipes', (rows) => void copy?.dropPhotos(photoIdsOf(rows))),
```

replace:

```ts
    photos: store.photos,
  };
}
```

with:

```ts
    photos: copy === null ? store.photos : withKeptPhotos(store.photos, copy),
  };
}

function photoIdsOf(recipes: readonly Recipe[]): Set<string> {
  const ids = new Set<string>();
  for (const recipe of recipes) if (recipe.photoId !== undefined) ids.add(recipe.photoId);
  return ids;
}
```

- [ ] **Step 5: Run the tests and types**

Run: `npx vitest run src/data && npx tsc --noEmit`
Expected: PASS; no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/data/offline/keptPhotos.ts src/data/offline/keptPhotos.test.ts src/data/cache.ts src/data/cache.test.ts
git commit -m "Data: recipe photos are kept on the device, downloaded once, and dropped when no recipe names them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: The session opens from the saved family

**Files:**
- Modify: `src/data/retry.ts` (`retryUntil()`)
- Create: `src/data/retry.test.ts`
- Modify: `src/auth/openFamily.ts` (a `copy` for the store; `openSavedFamily()`)
- Replace: `src/auth/accountSession.tsx`
- Modify: `src/auth/accountSession.test.tsx`
- Modify: `src/auth/session.tsx` (pass `deviceCopies()`)

**Interfaces:**
- Consumes: `SavedCopies`, `SavedCopy`, `noSavedCopies`, `noSavedCopy` (Task 1); `deviceCopies()` (Task 2); `withCache(store, copy)` (Task 4); `memoryCopies`, `memoryShelf`, `MemoryShelf` (Task 1, tests).
- Produces: `retryUntil<T>(attempt: () => Promise<T>, stopped: () => boolean, onError?: (error: unknown) => void): Promise<T>`; `openFamily(account, userId, lastFamilyId, started?, copy?: SavedCopy | null)`; `openSavedFamily(account: Account, family: Family, started: Started, copy: SavedCopy): OpenedFamily`; `AccountSession` prop `copies?: SavedCopies`.

- [ ] **Step 1: Write the failing `retryUntil` test**

Create `src/data/retry.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retryUntil } from './retry';

describe('retryUntil', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tries again after the growing waits until it works', async () => {
    let calls = 0;
    const attempt = vi.fn(async () => {
      calls += 1;
      if (calls < 3) throw new Error('Failed to fetch');
      return 'in';
    });
    const onError = vi.fn();
    const result = retryUntil(attempt, () => false, onError);

    await vi.advanceTimersByTimeAsync(0);
    expect(attempt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(attempt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(attempt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe('in');
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it('tries at once when the connection comes back, and not again on the timer', async () => {
    const attempt = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue('in');
    const result = retryUntil(attempt, () => false);
    await vi.advanceTimersByTimeAsync(0);

    window.dispatchEvent(new Event('online'));
    await expect(result).resolves.toBe('in');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it('stops quietly once told to', async () => {
    let stopped = false;
    const attempt = vi.fn(async () => {
      throw new Error('Failed to fetch');
    });
    void retryUntil(attempt, () => stopped);
    await vi.advanceTimersByTimeAsync(0);

    stopped = true;
    await vi.advanceTimersByTimeAsync(60_000);
    window.dispatchEvent(new Event('online'));
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
```

Run: `npx vitest run src/data/retry.test.ts`
Expected: FAIL, `retryUntil is not a function`.

- [ ] **Step 2: Write `retryUntil()`**

At the end of `src/data/retry.ts`, add:

```ts

/**
 * Runs `attempt` until it resolves, waiting retryDelay() after each failure,
 * or less when the connection or the tab comes back. `stopped()` ends it
 * quietly, and the promise then never settles. `onError` hears each failure.
 * The session checks membership this way behind an app opened from the
 * device copy (../auth/accountSession.tsx).
 */
export function retryUntil<T>(attempt: () => Promise<T>, stopped: () => boolean, onError: (error: unknown) => void = () => undefined): Promise<T> {
  return new Promise<T>((resolve) => {
    let failures = 0;
    const go = (): void => {
      if (stopped()) return;
      attempt().then(resolve, (error: unknown) => {
        if (stopped()) return;
        onError(error);
        failures += 1;
        let stop = (): void => undefined;
        const again = (): void => {
          clearTimeout(timer);
          stop();
          go();
        };
        const timer = setTimeout(again, retryDelay(failures));
        stop = onComeBack(again);
      });
    };
    go();
  });
}
```

Run: `npx vitest run src/data/retry.test.ts`
Expected: PASS (3 cases).

- [ ] **Step 3: Give `openFamily` the copy, and open a saved family**

In `src/auth/openFamily.ts`, replace:

```ts
import { preloadStore, withCache } from '../data/cache';
import { readDevicePreference, writeDevicePreference } from '../data/local/localStore';
```

with:

```ts
import { preloadStore, withCache } from '../data/cache';
import { readDevicePreference, writeDevicePreference } from '../data/local/localStore';
import type { SavedCopy } from '../data/offline/savedCopy';
```

Replace the head of `start()`:

```ts
function start(account: Account, familyId: string, started: Started): Omit<OpenedFamily, 'family'> {
  const known = started.get(familyId);
  // Every table starts loading now, alongside the setup, so the board and the
  // kitchen have their rows by the time they mount. Again for a known store,
  // in case its collections closed while the tries went on (a no-op if not).
  const store = known?.store ?? withCache(account.openStore(familyId));
```

with:

```ts
function start(account: Account, familyId: string, started: Started, copy: SavedCopy | null): Omit<OpenedFamily, 'family'> {
  const known = started.get(familyId);
  // Every table starts loading now, alongside the setup, so the board and the
  // kitchen have their rows by the time they mount. Again for a known store,
  // in case its collections closed while the tries went on (a no-op if not).
  // With a copy, each shows what this device saved until its read lands.
  const store = known?.store ?? withCache(account.openStore(familyId), copy);
```

Replace `openFamily()`'s signature and the two `start(...)` calls in it:

```ts
export async function openFamily(
  account: Account,
  userId: string,
  lastFamilyId: string | null,
  started: Started = new Map(),
): Promise<OpenedFamily | null> {
  const early = lastFamilyId === null ? null : start(account, lastFamilyId, started);
```

with:

```ts
export async function openFamily(
  account: Account,
  userId: string,
  lastFamilyId: string | null,
  started: Started = new Map(),
  copy: SavedCopy | null = null,
): Promise<OpenedFamily | null> {
  const early = lastFamilyId === null ? null : start(account, lastFamilyId, started, copy);
```

and

```ts
  const opened = early !== null && lastFamilyId === family.id ? early : start(account, family.id, started);
```

with:

```ts
  const opened = early !== null && lastFamilyId === family.id ? early : start(account, family.id, started, copy);
```

After `openFamily()`, add:

```ts
/**
 * Opens the family this device saved for the user without asking the backend
 * first: its rows come from the device copy until fresh ones land, and
 * membership is checked behind the open app (../auth/accountSession.tsx).
 * Setup runs behind, not awaited: a family in a copy was set up long ago, and
 * offline it could not finish.
 */
export function openSavedFamily(account: Account, family: Family, started: Started, copy: SavedCopy): OpenedFamily {
  const opened = start(account, family.id, started, copy);
  opened.setup.catch(() => undefined);
  return { family, store: opened.store, setup: opened.setup };
}
```

- [ ] **Step 4: Write the failing session tests**

In `src/auth/accountSession.test.tsx`, replace the imports:

```ts
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocalStore } from '../data/local/localStore';
import type { Account, ChangeListener, Collection, Family } from '../data/types';
```

with:

```ts
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocalStore } from '../data/local/localStore';
import { memoryCopies, memoryShelf } from '../data/offline/memoryCopy';
import type { MemoryShelf } from '../data/offline/memoryCopy';
import type { SavedCopies } from '../data/offline/savedCopy';
import type { Account, ChangeListener, Collection, Family } from '../data/types';
```

Replace `memberCollection`'s signature and `list`:

```ts
function memberCollection(rows: Member[]): Collection<Member> {
  const listeners = new Set<ChangeListener>();
  const notify = (): void => listeners.forEach((listener) => listener());
  return {
    list: async () => [...rows],
```

with:

```ts
function memberCollection(rows: Member[], offline: () => boolean = () => false): Collection<Member> {
  const listeners = new Set<ChangeListener>();
  const notify = (): void => listeners.forEach((listener) => listener());
  return {
    list: async () => {
      if (offline()) throw new Error('Failed to fetch');
      return [...rows];
    },
```

Replace `fakeAccount`'s head:

```ts
function fakeAccount(options: { recovery?: boolean } = {}) {
  let userId: string | null = null;
  let watcher: ((userId: string | null, recovery: boolean) => void) | null = null;
  const families = new Map<string, Family>();
  const members: Member[] = [];
  let codes = 0;
  let membershipFailures = 0;
```

with:

```ts
function fakeAccount(options: { recovery?: boolean; remember?: boolean } = {}) {
  let userId: string | null = null;
  let watcher: ((userId: string | null, recovery: boolean) => void) | null = null;
  const families = new Map<string, Family>();
  const members: Member[] = [];
  let codes = 0;
  let membershipFailures = 0;
  let offline = false;
  let membershipGate: Promise<void> | null = null;
```

Replace:

```ts
    rememberMe: () => true,
```

with:

```ts
    rememberMe: () => options.remember !== false,
```

Replace the start of `readMembership`:

```ts
    async readMembership(id) {
      if (membershipFailures > 0) {
```

with:

```ts
    async readMembership(id) {
      if (membershipGate !== null) await membershipGate;
      if (offline) throw new Error('Failed to fetch');
      if (membershipFailures > 0) {
```

Replace `openStore`:

```ts
    openStore: (familyId) => ({ ...createLocalStore(familyId), members: memberCollection(members.filter((row) => row.familyId === familyId)) }),
```

with:

```ts
    openStore: (familyId) => {
      const local = createLocalStore(familyId);
      return {
        ...local,
        members: memberCollection(
          members.filter((row) => row.familyId === familyId),
          () => offline,
        ),
        // Offline, setup's read of the columns never answers, as on a dead connection:
        // a launch that waited on setup would never open.
        columns: { ...local.columns, list: () => (offline ? new Promise<never>(() => undefined) : local.columns.list()) },
      };
    },
```

After `failMembership(times: number) { ... },` in the returned object, add:

```ts
    /** Membership and member reads fail from now on, as with no connection. */
    goOffline() {
      offline = true;
    },
    /** Membership answers only once the returned function is called. */
    holdMembership(): () => void {
      let release = (): void => undefined;
      membershipGate = new Promise<void>((resolve) => {
        release = () => {
          membershipGate = null;
          resolve();
        };
      });
      return () => release();
    },
```

Replace `render`:

```ts
async function render(account: Account, screen: JSX.Element = <SignedIn />): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <AccountSession account={account}>{screen}</AccountSession>
      </LocaleProvider>,
    );
  });
```

with:

```ts
async function render(account: Account, screen: JSX.Element = <SignedIn />, copies?: SavedCopies): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <AccountSession account={account} copies={copies}>
          {screen}
        </AccountSession>
      </LocaleProvider>,
    );
  });
```

At the end of the file, add:

```ts
describe('AccountSession with a device copy', () => {
  const levis: Family = { id: 'f-1', name: 'The Levis', joinCode: 'CODE1' };
  const sam: Member = { id: 'u-sam', familyId: 'f-1', name: 'Sam', color: '#4f8ef7', createdAt: '', updatedAt: '' };

  /** A device that opened this family as Sam before. */
  async function savedDevice(family: Family = levis, member: Member = sam): Promise<MemoryShelf> {
    const shelf = memoryShelf();
    const copy = await memoryCopies(shelf).open('u-sam');
    await copy.saveFamily(family);
    await copy.saveRows(family.id, 'members', { rows: [member], readAt: 1_000, newest: null });
    return shelf;
  }

  it('opens the saved family before the backend answers', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const release = fake.holdMembership();
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice()));
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');

    release();
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
  });

  it('opens from what the device saved with no connection at all, without waiting on setup', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    fake.goOffline();
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice()));
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
    vi.restoreAllMocks();
  });

  it('goes to the join screen, and forgets the family, when the backend says the user left', async () => {
    const fake = fakeAccount();
    const shelf = await savedDevice();
    const page = await render(fake.account, <SignedIn />, memoryCopies(shelf));
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain(i18n.t('auth.join.subtitleCreate'));
    expect(shelf.family).toBeNull();
  });

  it('opens the family the backend names when the user has moved', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const okafors: Family = { id: 'f-old', name: 'The Okafors', joinCode: 'OLD' };
    const page = await render(fake.account, <SignedIn />, memoryCopies(await savedDevice(okafors, { ...sam, familyId: 'f-old' })));
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
  });

  it('keeps nothing for a session that is not remembered, and deletes what was kept', async () => {
    const fake = fakeAccount({ remember: false });
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const shelf = await savedDevice();
    const page = await render(fake.account, <SignedIn />, memoryCopies(shelf));
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(page.textContent).toContain('Sam in The Levis with CODE1');
    expect(shelf.family).toBeNull();
    expect(shelf.user).toBeNull();
  });

  it('keeps the family for the next launch, a rotated join code included, and deletes it all on signing out', async () => {
    const fake = fakeAccount();
    fake.inFamily('u-sam', 'Sam', 'The Levis');
    const shelf = memoryShelf();
    const page = await render(fake.account, <SignedIn />, memoryCopies(shelf));
    await act(async () => fake.signInAs('u-sam'));
    await settle();
    expect(shelf.family).toEqual(levis);

    await act(async () => page.querySelector<HTMLButtonElement>('button[type="button"]')!.click());
    await settle();
    expect(shelf.family?.joinCode).toBe('CODE2');

    await act(() => fake.account.signOut());
    await settle();
    expect(shelf.family).toBeNull();
    expect(shelf.user).toBeNull();
  });
});
```

Run: `npx vitest run src/auth/accountSession.test.tsx`
Expected: FAIL in the new `describe`: the held membership leaves Loading on screen, offline shows LoadFailed, and nothing is saved.

- [ ] **Step 5: Replace `accountSession.tsx`**

Replace the whole of `src/auth/accountSession.tsx` with:

```tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Trans } from 'react-i18next';
import { noSavedCopies, noSavedCopy } from '../data/offline/savedCopy';
import type { SavedCopies, SavedCopy } from '../data/offline/savedCopy';
import type { Account, DataStore, Family } from '../data/types';
import { LoadFailed } from '../components/LoadFailed';
import { onComeBack, retryDelay, retryUntil } from '../data/retry';
import { retryCollections, useCollectionState } from '../data/useCollection';
import { clearInvite, pendingInvite } from './invite';
import { lastFamilyOf, openFamily, openSavedFamily, rememberFamily } from './openFamily';
import type { Started } from './openFamily';
import { JoinOrCreate } from './screens/JoinOrCreate';
import { SessionContext } from './session';
import { SetNewPassword } from './screens/SetNewPassword';
import { SignIn } from './screens/SignIn';

/**
 * The real session, on whichever backend `account` belongs to.
 *
 * Being signed in and being in a family are different things. A new account
 * has no member row, so the backend shows it nothing. That in-between state is
 * a screen, not an error.
 *
 * Opening the family can fail (no connection yet on a phone that just woke):
 * then it shows LoadFailed and tries again by itself, after a growing wait and
 * whenever the connection or the tab comes back.
 *
 * With a device copy (`copies`, ../data/offline/), a launch that finds the
 * family this device saved goes straight into the app with the rows it saved,
 * and checks membership behind it (confirm()), so it opens offline too. Only
 * a remembered session keeps a copy, and any move to signed out deletes it.
 */

type Phase =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'recovering'; userId: string }
  | { kind: 'noFamily'; userId: string }
  | { kind: 'failed'; userId: string }
  | { kind: 'ready'; userId: string; store: DataStore; family: Family; copy: SavedCopy };

export function AccountSession({
  account,
  copies = noSavedCopies,
  children,
}: {
  account: Account;
  /** Where this device keeps its copy; none by default. Must be the same object every render. */
  copies?: SavedCopies;
  children: ReactNode;
}): JSX.Element {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });

  // A reset link signs you in, but that must not let you into the app until
  // you have chosen a new password. Every auth event while this is set lands
  // on SetNewPassword instead of resolving the family.
  const recovering = useRef<boolean | null>(null);
  if (recovering.current === null) recovering.current = account.takeRecoveryLink();

  // Which user the auth events last resolved. Startup can report the same
  // session twice and a token refresh reports it again every hour; none of
  // that changes the family, so the store is kept rather than rebuilt, which
  // would drop every cached row and realtime channel.
  const resolvedFor = useRef<string | null>(null);

  // Unmounted: nothing still running (confirm()'s tries) acts for this user.
  useEffect(
    () => () => {
      resolvedFor.current = null;
    },
    [],
  );

  // The stores begun for this user, so a try after a failure carries on with
  // the one already started (openFamily.ts).
  const started = useRef<{ userId: string; families: Started } | null>(null);
  const startedFor = (userId: string): Started => {
    if (started.current?.userId !== userId) started.current = { userId, families: new Map() };
    return started.current.families;
  };

  /** This user's device copy: none unless the session is remembered, and then any copy is deleted. */
  const copyFor = useCallback(
    async (userId: string): Promise<SavedCopy> => {
      if (account.rememberMe()) return copies.open(userId);
      await copies.forget();
      return noSavedCopy;
    },
    [account, copies],
  );

  // attempt() as of the latest render, for confirm(), which acts after resolve() has returned.
  const attemptRef = useRef<(userId: string) => void>(() => undefined);

  /**
   * Checks, behind an app opened from the device copy, that the user is still
   * in the family it saved, trying until the backend answers. Still in it:
   * the family is refreshed and saved (a rotated join code). Not: the copy is
   * deleted and the user resolved again, as on a launch without one.
   */
  const confirm = useCallback(
    (userId: string, saved: Family, copy: SavedCopy): void => {
      const stale = (): boolean => resolvedFor.current !== userId;
      void retryUntil(
        () => account.readMembership(userId),
        stale,
        (error) => console.warn('Could not check the family:', error),
      ).then(async (family) => {
        if (stale()) return;
        if (family !== null && family.id === saved.id) {
          void copy.saveFamily(family);
          setPhase((current) => (current.kind === 'ready' && current.userId === userId ? { ...current, family } : current));
          return;
        }
        await copy.clear();
        if (stale()) return;
        resolvedFor.current = null;
        attemptRef.current(userId);
      });
    },
    [account],
  );

  /** Works out which of the three states a signed-in user is actually in. */
  const resolve = useCallback(
    async (userId: string): Promise<void> => {
      const copy = await copyFor(userId);
      if (resolvedFor.current !== userId) return;
      const saved = await copy.family();
      if (resolvedFor.current !== userId) return;

      if (saved !== null) {
        const opened = openSavedFamily(account, saved, startedFor(userId), copy);
        clearInvite();
        rememberFamily(userId, saved.id);
        setPhase({ kind: 'ready', userId, store: opened.store, family: saved, copy });
        confirm(userId, saved, copy);
        return;
      }

      const opened = await openFamily(account, userId, lastFamilyOf(userId), startedFor(userId), copy);
      // Signed out, or someone else signed in, while this was out.
      if (resolvedFor.current !== userId) return;
      if (opened === null) {
        // Out of the family this device remembered: stop guessing it.
        rememberFamily(userId, null);
        setPhase({ kind: 'noFamily', userId });
        return;
      }

      // Already in a family (one per person), so an invite opened on this
      // device has nothing left to do.
      clearInvite();
      rememberFamily(userId, opened.family.id);
      void copy.saveFamily(opened.family);

      await opened.setup;
      if (resolvedFor.current !== userId) return;
      setPhase({ kind: 'ready', userId, store: opened.store, family: opened.family, copy });
    },
    [account, copyFor, confirm],
  );

  // Failed tries in a row, which set the wait before the next; and whose try is out now.
  const failures = useRef(0);
  const opening = useRef<string | null>(null);

  /** resolve(), and on failure the failed phase, which tries again (below). */
  const attempt = useCallback(
    (userId: string): void => {
      resolvedFor.current = userId;
      if (opening.current === userId) return;
      opening.current = userId;
      resolve(userId)
        .then(
          () => {
            failures.current = 0;
          },
          (error: unknown) => {
            if (resolvedFor.current !== userId) return;
            console.warn('Could not open the family:', error);
            failures.current += 1;
            setPhase({ kind: 'failed', userId });
          },
        )
        .finally(() => {
          if (opening.current === userId) opening.current = null;
        });
    },
    [resolve],
  );
  attemptRef.current = attempt;

  // Every failure sets a new phase, so each one waits a little longer.
  useEffect(() => {
    if (phase.kind !== 'failed') return;
    const again = (): void => attempt(phase.userId);
    const timer = setTimeout(again, retryDelay(failures.current));
    const stop = onComeBack(again);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [phase, attempt]);

  useEffect(
    () =>
      account.watchUser((userId, recovery) => {
        if (recovery) recovering.current = true;
        if (userId === null) {
          resolvedFor.current = null;
          started.current = null;
          recovering.current = false;
          // Signed out, or a session the backend refused: nothing of theirs stays on the device.
          void copies.forget();
          setPhase({ kind: 'signedOut' });
          return;
        }
        if (recovering.current === true) {
          resolvedFor.current = null;
          setPhase({ kind: 'recovering', userId });
          return;
        }
        if (resolvedFor.current === userId) return;
        attempt(userId);
      }),
    [account, attempt, copies],
  );

  const signOut = useCallback((): Promise<void> => account.signOut(), [account]);

  switch (phase.kind) {
    case 'loading':
      return (
        <p className="centred">
          <Trans i18nKey="common.loading" />
        </p>
      );
    case 'signedOut':
      return <SignIn account={account} inviteCode={pendingInvite()} />;
    case 'recovering':
      return (
        <SetNewPassword
          account={account}
          onDone={() => {
            recovering.current = false;
            attempt(phase.userId);
          }}
          onSignOut={signOut}
        />
      );
    case 'noFamily':
      return (
        <JoinOrCreate
          account={account}
          inviteCode={pendingInvite()}
          onJoined={() => attempt(phase.userId)}
          onSignOut={signOut}
        />
      );
    case 'failed':
      return (
        <LoadFailed
          onRetry={() => {
            failures.current = 0;
            setPhase({ kind: 'loading' });
            attempt(phase.userId);
          }}
        />
      );
    case 'ready':
      return (
        <Ready account={account} userId={phase.userId} store={phase.store} initialFamily={phase.family} copy={phase.copy} signOut={signOut}>
          {children}
        </Ready>
      );
  }
}

/**
 * Split out so useCollection is only called once a store exists: hooks cannot
 * be conditional, and the store does not exist in the earlier phases.
 *
 * The family is state here, not a prop, so a rotated join code shows up
 * without going back through resolve() and reseeding. A family the backend
 * confirms after a launch from the device copy arrives as a new
 * initialFamily.
 */
function Ready({
  account,
  userId,
  store,
  initialFamily,
  copy,
  signOut,
  children,
}: {
  account: Account;
  userId: string;
  store: DataStore;
  initialFamily: Family;
  copy: SavedCopy;
  signOut: () => Promise<void>;
  children: ReactNode;
}): JSX.Element | null {
  const { rows: members, loaded, failed } = useCollectionState(store.members);
  const me = members.find((member) => member.id === userId) ?? null;
  const [family, setFamily] = useState(initialFamily);

  useEffect(() => setFamily(initialFamily), [initialFamily]);

  // Each change made here is saved with it, so the next launch opens with it.
  const rotateJoinCode = useCallback(async (): Promise<void> => {
    const joinCode = await account.rotateJoinCode();
    const next = { ...family, joinCode };
    setFamily(next);
    void copy.saveFamily(next);
  }, [account, copy, family]);

  const refreshFamily = useCallback(async (): Promise<void> => {
    const next = await account.readFamily(initialFamily.id);
    setFamily(next);
    void copy.saveFamily(next);
  }, [account, copy, initialFamily.id]);

  const ai = useMemo(
    () => ({
      token: () => account.accessToken(),
      status: () => account.aiStatus(),
      clearKey: () => account.clearAiKey(),
      setModel: (model: string | null) => account.setAiModel(model),
    }),
    [account],
  );

  if (me === null) {
    if (failed && !loaded) return <LoadFailed onRetry={() => retryCollections(store.members)} />;
    return (
      <p className="centred">
        <Trans i18nKey="common.loading" />
      </p>
    );
  }

  return (
    <SessionContext.Provider value={{ store, me, members, family, rotateJoinCode, refreshFamily, ai, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}
```

- [ ] **Step 6: Give the real session the device copy**

In `src/auth/session.tsx`, replace:

```ts
import { supabaseAccount } from '../data/supabase/supabaseAccount';
```

with:

```ts
import { deviceCopies } from '../data/offline/indexedDbCopy';
import { supabaseAccount } from '../data/supabase/supabaseAccount';
```

and replace:

```tsx
    return <AccountSession account={supabaseAccount()}>{children}</AccountSession>;
```

with:

```tsx
    return (
      <AccountSession account={supabaseAccount()} copies={deviceCopies()}>
        {children}
      </AccountSession>
    );
```

- [ ] **Step 7: Run the tests and types**

Run: `npx vitest run src/auth src/data && npx tsc --noEmit`
Expected: PASS, the existing session cases included; no type errors.

- [ ] **Step 8: Commit**

```bash
git add src/data/retry.ts src/data/retry.test.ts src/auth/openFamily.ts src/auth/accountSession.tsx src/auth/accountSession.test.tsx src/auth/session.tsx
git commit -m "Session: a launch opens the family this device saved at once and checks membership behind it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The offline banner and "Not saved"

**Files:**
- Create: `src/components/ui/Toast.tsx`, `src/components/ui/Toast.module.css`, `src/components/ui/Toast.test.tsx`
- Modify: `src/components/ui/index.ts`
- Create: `src/app/OfflineBanner.tsx`, `src/app/OfflineBanner.module.css`, `src/app/OfflineBanner.test.tsx`
- Create: `src/app/UnsavedToast.tsx`
- Modify: `src/app/Shell.tsx`, `src/app/Shell.module.css`
- Modify: `src/i18n/locales/en.json`, `src/i18n/locales/he.json`

**Interfaces:**
- Consumes: `useShowingSavedSince()` (Task 5); `onUnsaved()` from `useCollection.ts` (Task 6).
- Produces: `TOAST_MS = 4_000`, `interface ToastNotice { id: number; text: string }`, `Toast({ notice, onGone, duration? })`; `savedWhen(t, savedAt: number, now?: Date): string`, `OfflineBanner()`; `UnsavedToast()`. Keys `offline.banner`, `offline.at`, `offline.yesterdayAt`, `offline.on`, `offline.unsaved`.

- [ ] **Step 1: Add the strings**

In `src/i18n/locales/en.json`, replace:

```json
  "loadFailed": {
    "title": "Couldn’t load this",
    "body": "Your family’s data didn’t arrive. Nestead keeps trying on its own, and nothing you saved is lost.",
    "retry": "Try again"
  },
```

with:

```json
  "loadFailed": {
    "title": "Couldn’t load this",
    "body": "Your family’s data didn’t arrive. Nestead keeps trying on its own, and nothing you saved is lost.",
    "retry": "Try again"
  },
  "offline": {
    "banner": "Offline · showing this device’s copy {{when}}",
    "at": "from {{time}}",
    "yesterdayAt": "from yesterday, {{time}}",
    "on": "from {{date}}",
    "unsaved": "Not saved: you’re offline"
  },
```

In `src/i18n/locales/he.json`, replace:

```json
  "loadFailed": {
    "title": "לא הצלחנו לטעון",
    "body": "הנתונים של המשפחה לא הגיעו. אנחנו ממשיכים לנסות ברקע, ושום דבר ששמרתם לא אבד.",
    "retry": "לנסות שוב"
  },
```

with:

```json
  "loadFailed": {
    "title": "לא הצלחנו לטעון",
    "body": "הנתונים של המשפחה לא הגיעו. אנחנו ממשיכים לנסות ברקע, ושום דבר ששמרתם לא אבד.",
    "retry": "לנסות שוב"
  },
  "offline": {
    "banner": "אין חיבור · מוצג העותק שנשמר במכשיר {{when}}",
    "at": "ב־{{time}}",
    "yesterdayAt": "אתמול ב־{{time}}",
    "on": "ב־{{date}}",
    "unsaved": "לא נשמר: אין חיבור"
  },
```

- [ ] **Step 2: Write the failing tests**

Create `src/components/ui/Toast.test.tsx`:

```tsx
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOAST_MS, Toast } from './Toast';
import type { ToastNotice } from './Toast';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const show = (notice: ToastNotice | null, onGone: () => void): void => {
  act(() => root.render(<Toast notice={notice} onGone={onGone} />));
};

describe('Toast', () => {
  it('shows a notice in a polite live region and asks for it to go after TOAST_MS', () => {
    const onGone = vi.fn();
    show({ id: 1, text: 'Not saved' }, onGone);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Not saved');

    act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(onGone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it('starts its time again for a new notice with the same text', () => {
    const onGone = vi.fn();
    show({ id: 1, text: 'Not saved' }, onGone);
    act(() => vi.advanceTimersByTime(TOAST_MS - 1_000));
    show({ id: 2, text: 'Not saved' }, onGone);
    act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(onGone).not.toHaveBeenCalled();
  });

  it('keeps the empty live region when there is nothing to say', () => {
    show(null, vi.fn());
    expect(host.querySelector('[role="status"]')?.textContent).toBe('');
  });
});
```

Create `src/app/OfflineBanner.test.tsx`:

```tsx
import { describe, expect, it } from 'vitest';
import { formatDate, i18n, loadLocale } from '../i18n';
import { savedWhen } from './OfflineBanner';

const now = new Date(2026, 11, 16, 15, 0);
const at = (day: number, hour: number, minute: number): Date => new Date(2026, 11, day, hour, minute);
const time = (date: Date): string => formatDate(date, { hour: 'numeric', minute: '2-digit' });

describe('savedWhen', () => {
  const en = i18n.getFixedT('en');

  it('gives the time for a copy from today', () => {
    expect(savedWhen(en, at(16, 14, 32).getTime(), now)).toBe(`from ${time(at(16, 14, 32))}`);
  });

  it('says yesterday, with the time', () => {
    expect(savedWhen(en, at(15, 21, 10).getTime(), now)).toBe(`from yesterday, ${time(at(15, 21, 10))}`);
  });

  it('gives the date for anything older', () => {
    expect(savedWhen(en, at(3, 9, 0).getTime(), now)).toBe(`from ${formatDate(at(3, 9, 0), { day: 'numeric', month: 'short' })}`);
  });

  it('reads in Hebrew', async () => {
    await loadLocale('he');
    const he = i18n.getFixedT('he');
    expect(savedWhen(he, at(15, 21, 10).getTime(), now)).toBe(`אתמול ב־${time(at(15, 21, 10))}`);
    expect(he('offline.banner', { when: 'ב־14:32' })).toBe('אין חיבור · מוצג העותק שנשמר במכשיר ב־14:32');
  });
});
```

Run: `npx vitest run src/components/ui/Toast.test.tsx src/app/OfflineBanner.test.tsx`
Expected: FAIL, `Failed to load url ./Toast` and `./OfflineBanner`.

- [ ] **Step 3: Write the toast**

Create `src/components/ui/Toast.tsx`:

```tsx
import { useEffect } from 'react';
import s from './Toast.module.css';

/** How long a notice stays. */
export const TOAST_MS = 4_000;

/** One notice. A new id restarts the time, even with the same text. */
export interface ToastNotice {
  id: number;
  text: string;
}

/**
 * A short message at the foot of the screen that goes by itself. One at a
 * time: the owner replaces `notice`, and is asked to clear it (`onGone`) after
 * `duration`. The live region stays in the page, so screen readers announce
 * each notice as it arrives. Sits above the tab bar where the page sets
 * `--toast-bottom` (../../app/Shell.module.css).
 */
export function Toast({ notice, onGone, duration = TOAST_MS }: { notice: ToastNotice | null; onGone: () => void; duration?: number }): JSX.Element {
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(onGone, duration);
    return () => clearTimeout(timer);
  }, [notice, onGone, duration]);

  return (
    <div className={s.layer} role="status" aria-live="polite">
      {notice !== null && <p className={s.toast}>{notice.text}</p>}
    </div>
  );
}
```

Create `src/components/ui/Toast.module.css`:

```css
.layer {
  position: fixed;
  inset-inline: 12px;
  bottom: var(--toast-bottom, calc(16px + env(safe-area-inset-bottom)));
  z-index: 90;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.toast {
  max-width: min(480px, 100%);
  margin: 0;
  padding: 12px 18px;
  border-radius: var(--radius-control);
  background: var(--ink);
  color: var(--card);
  font-size: 15px;
  font-weight: 600;
  box-shadow: var(--shadow-drop);
}
```

In `src/components/ui/index.ts`, after `export { Sheet } from './Sheet';` add:

```ts
export { TOAST_MS, Toast } from './Toast';
export type { ToastNotice } from './Toast';
```

- [ ] **Step 4: Write the banner and the unsaved toast**

Create `src/app/OfflineBanner.tsx`:

```tsx
import type { TFunction } from 'i18next';
import { CloudOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShowingSavedSince } from '../data/useCollection';
import { daysFromToday, formatDate } from '../i18n';
import s from './OfflineBanner.module.css';

/** "from 14:32", "from yesterday, 21:10", "from 3 Dec": when the copy on show was read. */
export function savedWhen(t: TFunction, savedAt: number, now: Date = new Date()): string {
  const saved = new Date(savedAt);
  const day = `${saved.getFullYear()}-${String(saved.getMonth() + 1).padStart(2, '0')}-${String(saved.getDate()).padStart(2, '0')}`;
  const days = daysFromToday(day, now);
  const time = formatDate(saved, { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return t('offline.at', { time });
  if (days === -1) return t('offline.yesterdayAt', { time });
  return t('offline.on', { date: formatDate(saved, { day: 'numeric', month: 'short' }) });
}

/**
 * A line at the top of the page while this device's saved rows stand in for
 * reads that failed or are slow (../data/cache.ts showingSavedSince()). It
 * goes by itself once fresh rows land; a quick launch never shows it.
 */
export function OfflineBanner(): JSX.Element | null {
  const { t } = useTranslation();
  const since = useShowingSavedSince();
  if (since === null) return null;
  return (
    <p className={s.banner} role="status">
      <CloudOff aria-hidden="true" size={16} />
      <span>{t('offline.banner', { when: savedWhen(t, since) })}</span>
    </p>
  );
}
```

Create `src/app/OfflineBanner.module.css`:

```css
.banner {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 0 0 16px;
  padding: 8px 14px;
  border: 1px solid var(--warn-line);
  border-radius: var(--radius-pill);
  background: var(--warn-bg);
  color: var(--warn-ink);
  font-size: 14px;
  font-weight: 600;
}

.banner svg {
  flex: none;
}
```

Create `src/app/UnsavedToast.tsx`:

```tsx
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Toast } from '../components/ui';
import type { ToastNotice } from '../components/ui';
import { onUnsaved } from '../data/useCollection';

/** "Not saved: you're offline", each time a write is undone for want of a connection (../data/cache.ts onUnsaved()). */
export function UnsavedToast(): JSX.Element {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  useEffect(() => onUnsaved(() => setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: t('offline.unsaved') }))), [t]);

  const gone = useCallback(() => setNotice(null), []);
  return <Toast notice={notice} onGone={gone} />;
}
```

- [ ] **Step 5: Put them in the shell**

In `src/app/Shell.tsx`, replace:

```ts
import { AppRoutes } from './AppRoutes';
import { PagePills, Sidebar, TabBar } from './Nav';
import s from './Shell.module.css';
```

with:

```ts
import { AppRoutes } from './AppRoutes';
import { PagePills, Sidebar, TabBar } from './Nav';
import { OfflineBanner } from './OfflineBanner';
import s from './Shell.module.css';
import { UnsavedToast } from './UnsavedToast';
```

Replace:

```tsx
      <main className={s.main} id="main">
        {/* Where the tab bar shows, so do the pills; CSS hides them on desktop. */}
        {!noTabBar && <PagePills />}
```

with:

```tsx
      <main className={s.main} id="main">
        <OfflineBanner />
        {/* Where the tab bar shows, so do the pills; CSS hides them on desktop. */}
        {!noTabBar && <PagePills />}
```

and replace:

```tsx
      {!noTabBar && <TabBar />}
      <TimerHost />
```

with:

```tsx
      {!noTabBar && <TabBar />}
      <UnsavedToast />
      <TimerHost />
```

In `src/app/Shell.module.css`, replace:

```css
.shell {
  min-height: 100vh;
  min-height: 100dvh;
}
```

with:

```css
.shell {
  min-height: 100vh;
  min-height: 100dvh;
  /* Where a toast sits (../components/ui/Toast.module.css): above the tab bar. */
  --toast-bottom: calc(var(--tabbar) + 12px);
}
```

replace:

```css
.noTabBar .main {
  padding-bottom: 32px;
}
```

with:

```css
.noTabBar {
  --toast-bottom: calc(16px + env(safe-area-inset-bottom));
}

.noTabBar .main {
  padding-bottom: 32px;
}
```

and inside `@media (min-width: 1024px)`, replace:

```css
  .shell {
    display: grid;
    grid-template-columns: var(--sidebar) minmax(0, 1fr);
  }
```

with:

```css
  .shell {
    display: grid;
    grid-template-columns: var(--sidebar) minmax(0, 1fr);
    --toast-bottom: 24px;
  }
```

- [ ] **Step 6: Run the tests and types**

Run: `npx vitest run src/components src/app src/i18n && npx tsc --noEmit`
Expected: PASS, the i18n suites included (every key the source uses exists; `literals.test.ts` finds no stray English); no type errors.

- [ ] **Step 7: Look at it**

Start the demo dev server (`dev-local` in `../.claude/launch.json`, per the project's preview setup) and open the board. The banner and the toast never show in the demo (no copy, no `ConnectionLost`), so check only that nothing moved: the page pills and the board sit where they did, and no empty bar sits above the pills. A real look at both comes in Task 12.

- [ ] **Step 8: Commit**

```bash
git add src/components/ui/Toast.tsx src/components/ui/Toast.module.css src/components/ui/Toast.test.tsx src/components/ui/index.ts src/app/OfflineBanner.tsx src/app/OfflineBanner.module.css src/app/OfflineBanner.test.tsx src/app/UnsavedToast.tsx src/app/Shell.tsx src/app/Shell.module.css src/i18n/locales/en.json src/i18n/locales/he.json
git commit -m "App: a banner while saved rows stand in for failed reads, and Not saved when a write is undone offline

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: The service worker keeps the whole build

**Files:**
- Modify: `vite.config.ts` (a `buildFileList()` plugin)
- Modify: `src/app/shellCache.ts`
- Modify: `src/app/shellCache.test.ts`
- Modify: `src/app/sw.ts` (the message handler)
- Modify: `src/app/offline.ts` (ask the browser to keep storage)

**Interfaces:**
- Produces: in `index.html` of a build, `<script type="application/json" id="nestead-build-files">[...]</script>` listing every `/assets/` file; `buildFiles(html: string): string[]`; `refreshShell(deps): Promise<{ rest: Promise<void> }>`.

- [ ] **Step 1: Write the failing tests**

In `src/app/shellCache.test.ts`, replace the import line:

```ts
import { SHELL_KEY, SHELL_WAIT_MS, buildFile, isAppPage, isBuildFile, openPage, refreshShell, startFiles } from './shellCache';
```

with:

```ts
import { SHELL_KEY, SHELL_WAIT_MS, buildFile, buildFiles, isAppPage, isBuildFile, openPage, refreshShell, startFiles } from './shellCache';
```

Replace `page()`:

```ts
/** The page a build starts with, as Vite writes it. */
function page(build: string): string {
  return [
    '<!doctype html><html><head>',
    `<script type="module" crossorigin src="/assets/index-${build}.js"></script>`,
    '<link rel="modulepreload" crossorigin href="/assets/react-same.js">',
    `<link rel="stylesheet" crossorigin href="/assets/index-${build}.css">`,
    '</head><body><div id="root"></div></body></html>',
  ].join('\n');
}
```

with:

```ts
/** The page a build starts with, as Vite writes it; `rest` are its other files, listed as buildFileList() lists them. */
function page(build: string, rest: string[] = []): string {
  const list = rest.length === 0 ? '' : `<script type="application/json" id="nestead-build-files">${JSON.stringify(rest)}</script>`;
  return [
    '<!doctype html><html><head>',
    `<script type="module" crossorigin src="/assets/index-${build}.js"></script>`,
    '<link rel="modulepreload" crossorigin href="/assets/react-same.js">',
    `<link rel="stylesheet" crossorigin href="/assets/index-${build}.css">`,
    `</head><body><div id="root"></div>${list}</body></html>`,
  ].join('\n');
}
```

Replace `serveBuild()` and `keepBuild()`:

```ts
/** Serves a build's page and every file it starts with. */
function serveBuild(build: string): void {
  serve('/', async () => html(page(build)));
  for (const path of startFiles(page(build))) serve(path, async () => file(path));
}

/** Keeps a build as an earlier launch would have. */
async function keepBuild(build: string): Promise<void> {
  serveBuild(build);
  await refreshShell(deps);
  fetched = [];
}
```

with:

```ts
/** Serves a build's page, every file it starts with, and its other files. */
function serveBuild(build: string, rest: string[] = []): void {
  serve('/', async () => html(page(build, rest)));
  for (const path of [...startFiles(page(build)), ...rest]) serve(path, async () => file(path));
}

/** Keeps a build, its other files included, as an earlier launch would have. */
async function keepBuild(build: string, rest: string[] = []): Promise<void> {
  serveBuild(build, rest);
  await (await refreshShell(deps)).rest;
  fetched = [];
}
```

After `describe('startFiles', ...)`, add:

```ts
describe('buildFiles', () => {
  it("reads the build's file list from the page, its own files only", () => {
    expect(buildFiles(page('v1', ['/assets/Shows-v1.js', '/assets/he-v1.js']))).toEqual(['/assets/Shows-v1.js', '/assets/he-v1.js']);
    expect(buildFiles(page('v1').replace('</body>', '<script type="application/json" id="nestead-build-files">["/sw.js","/assets/a.js",3]</script></body>'))).toEqual(['/assets/a.js']);
  });

  it('finds none in a page without the list, or with a broken one', () => {
    expect(buildFiles(page('v1'))).toEqual([]);
    expect(buildFiles('<script type="application/json" id="nestead-build-files">[oops</script>')).toEqual([]);
  });
});

describe('keeping the whole build', () => {
  it("keeps the build's other files after the page opens, without making it wait", async () => {
    serveBuild('v1', ['/assets/Shows-v1.js', '/assets/he-v1.js']);
    let arrive: (response: Response) => void = () => undefined;
    serve('/assets/Shows-v1.js', () => new Promise((resolve) => (arrive = resolve)));

    const opening = openPage(launch(), deps);
    expect(await (await opening.response).text()).toBe(page('v1', ['/assets/Shows-v1.js', '/assets/he-v1.js']));
    expect(await isSettled(opening.finished)).toBe(false);

    arrive(file('/assets/Shows-v1.js'));
    await opening.finished;
    expect(cache.kept()).toEqual(['/', '/assets/Shows-v1.js', '/assets/he-v1.js', '/assets/index-v1.css', '/assets/index-v1.js', '/assets/react-same.js']);
  });

  it("drops the old build's other files with it", async () => {
    await keepBuild('v1', ['/assets/Shows-v1.js']);
    serveBuild('v2', ['/assets/Shows-v2.js']);

    const opening = openPage(launch(), deps);
    await opening.response;
    await opening.finished;
    expect(cache.kept()).toContain('/assets/Shows-v2.js');
    expect(cache.kept()).not.toContain('/assets/Shows-v1.js');
  });

  it('leaves a file that fails for the next launch, which fetches it', async () => {
    serveBuild('v1', ['/assets/Shows-v1.js']);
    server.delete('/assets/Shows-v1.js');

    const first = openPage(launch(), deps);
    await first.response;
    await first.finished;
    expect(cache.kept()).not.toContain('/assets/Shows-v1.js');

    serve('/assets/Shows-v1.js', async () => file('/assets/Shows-v1.js'));
    const second = openPage(launch(), deps);
    await second.response;
    await second.finished;
    expect(cache.kept()).toContain('/assets/Shows-v1.js');
  });

  it('answers a refresh once the page and its start files are kept, with the rest still coming', async () => {
    serveBuild('v1', ['/assets/Shows-v1.js']);
    serve('/assets/Shows-v1.js', hang);

    const kept = await refreshShell(deps);
    expect(await cache.keptPage()).toBe(page('v1', ['/assets/Shows-v1.js']));
    expect(await isSettled(kept.rest)).toBe(false);
  });
});
```

Run: `npx vitest run src/app/shellCache.test.ts`
Expected: FAIL: `buildFiles is not a function`, and `(await refreshShell(deps)).rest` is undefined.

- [ ] **Step 2: Keep the rest of the build in `shellCache.ts`**

In `src/app/shellCache.ts`, in the module comment, replace:

```ts
 * The kept files also answer the page's own requests for them. Everything
 * else (other build files, /api/*, Supabase) reaches the network as if there
 * were no worker. No service-worker globals here, so it runs under Vitest.
```

with:

```ts
 * Once the page is kept, the rest of its build (lazy chunks, fonts, the
 * Hebrew strings: every file the page lists in `nestead-build-files`, see
 * buildFiles()) is fetched behind it, so every page opens offline. The kept
 * files answer the page's own requests for them. Everything else (/api/*,
 * Supabase) reaches the network as if there were no worker. No
 * service-worker globals here, so it runs under Vitest.
```

After `startFiles()`, add:

```ts
/**
 * The rest of the page's build, as `buildFileList()` in vite.config.ts lists
 * it in the page: kept after the page, so every page opens offline. Only
 * /assets/ paths; none for a page without the list.
 */
export function buildFiles(html: string): string[] {
  const match = /<script[^>]*\bid="nestead-build-files"[^>]*>([^<]*)<\/script>/.exec(html);
  if (match === null) return [];
  try {
    const list: unknown = JSON.parse(match[1] as string);
    return Array.isArray(list) ? list.filter((file): file is string => typeof file === 'string' && file.startsWith('/assets/')) : [];
  } catch {
    return [];
  }
}

interface Kept {
  /** The page to open. */
  response: Response;
  /** The rest of the build's files, fetched after the page was kept. Never rejects. */
  rest: Promise<void>;
}

/** Fetches files not kept yet, one at a time; one that fails is left for the next launch. */
async function keepRest(files: string[], cache: Cache, deps: ShellDeps): Promise<void> {
  for (const file of files) {
    try {
      if ((await cache.match(file)) !== undefined) continue;
      const fetched = await deps.fetch(file);
      if (fetched.ok) await cache.put(file, fetched);
    } catch {
      // Offline again, or storage full: the next launch tries the rest.
    }
  }
}
```

Replace `keep()`'s doc comment and signature:

```ts
/**
 * Keeps the server's page once every file it starts with is kept too, then
 * drops the files the copy before started with. Resolves to the page to open.
 * Rejects when the page or a file could not be fetched, or the server sent
 * something that is not the app (an error page), and then keeps nothing new.
 */
async function keep(response: Response, cache: Cache, deps: ShellDeps): Promise<Response> {
```

with:

```ts
/**
 * Keeps the server's page once every file it starts with is kept too, then
 * drops the files of the copy before. Resolves to the page to open, with the
 * rest of its build still coming (Kept.rest). Rejects when the page or a start
 * file could not be fetched, or the server sent something that is not the
 * app (an error page), and then keeps nothing new.
 */
async function keep(response: Response, cache: Cache, deps: ShellDeps): Promise<Kept> {
```

and its end:

```ts
  const wanted = new Set([SHELL_KEY, ...files]);
  for (const request of await cache.keys()) {
    if (!wanted.has(new URL(request.url).pathname)) await cache.delete(request);
  }
  return response;
}
```

with:

```ts
  const later = buildFiles(html).filter((file) => !files.includes(file));
  const wanted = new Set([SHELL_KEY, ...files, ...later]);
  for (const request of await cache.keys()) {
    if (!wanted.has(new URL(request.url).pathname)) await cache.delete(request);
  }
  return { response, rest: keepRest(later, cache, deps) };
}
```

In `openPage()`, replace:

```ts
  const arrived = cache.then((open) => fresh.then((response) => keep(response, open, deps)));

  const response = kept.then(async (copy) => {
    // Nothing to fall back on: the server's answer, as before there was a worker.
    if (copy === undefined) return arrived.catch(() => fresh);
    const late = deps.wait(SHELL_WAIT_MS).then(() => undefined);
    return (await Promise.race([arrived, late]).catch(() => undefined)) ?? copy;
  });

  return { response, finished: arrived.then(() => undefined, () => undefined) };
```

with:

```ts
  const arrived = cache.then((open) => fresh.then((response) => keep(response, open, deps)));
  const page = arrived.then((done) => done.response);

  const response = kept.then(async (copy) => {
    // Nothing to fall back on: the server's answer, as before there was a worker.
    if (copy === undefined) return page.catch(() => fresh);
    const late = deps.wait(SHELL_WAIT_MS).then(() => undefined);
    return (await Promise.race([page, late]).catch(() => undefined)) ?? copy;
  });

  return { response, finished: arrived.then((done) => done.rest, () => undefined) };
```

Replace `refreshShell()`:

```ts
/**
 * Fetches the server's page and its files and keeps them: when the worker
 * starts on a page that opened without it, and before a reload onto a new
 * build (update.ts), so the reload opens it straight from the copy.
 */
export async function refreshShell(deps: ShellDeps): Promise<void> {
  const cache = await deps.caches.open(SHELL_CACHE);
  await keep(await deps.fetch(SHELL_KEY), cache, deps);
}
```

with:

```ts
/**
 * Fetches the server's page and its files and keeps them: when the worker
 * starts on a page that opened without it, and before a reload onto a new
 * build (update.ts), so the reload opens it straight from the copy. Resolves
 * once the page and its start files are kept; `rest`, the build's other
 * files, is still on its way and never rejects.
 */
export async function refreshShell(deps: ShellDeps): Promise<{ rest: Promise<void> }> {
  const cache = await deps.caches.open(SHELL_CACHE);
  const { rest } = await keep(await deps.fetch(SHELL_KEY), cache, deps);
  return { rest };
}
```

- [ ] **Step 3: Keep the worker up for the rest, and the reload waiting only for the start**

In `src/app/sw.ts`, replace:

```ts
// The one message a page sends (offline.ts): keep the server's page and its
// files now. The reply, on the port sent with it, says that is done or failed.
self.addEventListener('message', (event) => {
  event.waitUntil(
    refreshShell(deps)
      .catch(() => undefined)
      .then(() => event.ports[0]?.postMessage(null)),
  );
});
```

with:

```ts
// The one message a page sends (offline.ts): keep the server's page and its
// files now. The reply, on the port sent with it, says the page and its start
// files are kept or could not be; the worker stays up for the rest of the build.
self.addEventListener('message', (event) => {
  const kept = refreshShell(deps);
  event.waitUntil(kept.then((done) => done.rest, () => undefined));
  void kept.then(
    () => event.ports[0]?.postMessage(null),
    () => event.ports[0]?.postMessage(null),
  );
});
```

- [ ] **Step 4: List the build's files in its page**

In `vite.config.ts`, before `function serviceWorker(): Plugin {` and its doc comment, add:

```ts
/**
 * Lists every file of the build under /assets/ in index.html, in a JSON
 * script tag the service worker reads (`buildFiles()` in
 * src/app/shellCache.ts). It keeps them all after the page, so every page
 * opens offline, and the kept page always names its own build's files.
 * Builds only.
 */
function buildFileList(): Plugin {
  return {
    name: 'nestead-build-files',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        const files = Object.keys(context.bundle ?? {})
          .filter((name) => name.startsWith('assets/'))
          .map((name) => `/${name}`)
          .sort();
        return [{ tag: 'script', attrs: { type: 'application/json', id: 'nestead-build-files' }, children: JSON.stringify(files), injectTo: 'body' }];
      },
    },
  };
}

```

Change the plugins line:

```ts
    plugins: [react(), apiRoutes(env), rowShape(), buildVersion(), buildFileList(), serviceWorker()],
```

- [ ] **Step 5: Ask the browser to keep the app's storage**

In `src/app/offline.ts`, replace:

```ts
    const opened = navigator.serviceWorker.controller !== null;
    navigator.serviceWorker
```

with:

```ts
    const opened = navigator.serviceWorker.controller !== null;
    // The device copy and the kept build are worth keeping under storage
    // pressure; Chrome usually agrees without asking an installed app.
    void navigator.storage?.persist?.().catch(() => undefined);
    navigator.serviceWorker
```

- [ ] **Step 6: Run the tests, types, and a build**

Run: `npx vitest run src/app && npx tsc --noEmit`
Expected: PASS; no type errors.

Then build (a demo build needs no Supabase settings) and check the list:

```bash
npx vite build --mode demo --outDir ../offline-check-dist
node -e "const h=require('fs').readFileSync('../offline-check-dist/index.html','utf8');const m=/id=\"nestead-build-files\">([^<]*)</.exec(h);const l=JSON.parse(m[1]);const a=require('fs').readdirSync('../offline-check-dist/assets').map(f=>'/assets/'+f).sort();console.log(l.length,a.length,JSON.stringify(l)===JSON.stringify(a)?'same':'DIFFERENT')"
```

Expected: two equal numbers and `same`. If CSS files are missing from the list (`DIFFERENT`), the HTML transform ran before the CSS was emitted: move the list into `generateBundle` of `buildFileList()` instead, rewriting `bundle['index.html'].source` with the tag inserted before `</body>`, and run this step again.

Then delete `../offline-check-dist`.

- [ ] **Step 7: Commit**

```bash
git add vite.config.ts src/app/shellCache.ts src/app/shellCache.test.ts src/app/sw.ts src/app/offline.ts
git commit -m "App: the service worker keeps the whole build behind the page, so every page opens offline

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Docs

**Files:**
- Modify: `src/data/README.md`, `src/app/README.md`, `src/auth/README.md`, `src/components/README.md`, `src/i18n/README.md` (read; change only if it lists key groups)
- Modify: `CLAUDE.md`, `docs/ARCHITECTURE.md`

Before editing each README, read its "Rules & gotchas" (a project rule). Keep each file's own style: short declarative sentences, file names in backticks.

- [ ] **Step 1: `src/data/README.md`**

In the Files table, after the `retry.ts` row, add:

```markdown
| `offline/savedCopy.ts` (+ `savedCopy.test.ts`, `savedCopy.cases.ts`) | `SavedCopy` and `SavedCopies`: this device's copy of one user's family (rows per collection with when they were read, the `Family`, recipe photos); `noSavedCopy`, `newestOf()`, `ROW_SHAPE` (a fingerprint of `../domain/types.ts` from `vite.config.ts`). The cases every copy passes. |
| `offline/indexedDbCopy.ts` (+ `indexedDbCopy.test.ts`) | The copy in IndexedDB, database `nestead-copy` (stores `rows`, `photos`, `meta`): one user and one row shape at a time; every failure logged and read as "nothing kept". `deviceCopies()`, the page's one. |
| `offline/memoryCopy.ts` (+ `memoryCopy.test.ts`) | The copy in memory, for tests; `memoryShelf()` is the device's storage between "launches". |
| `offline/keeper.ts` (+ `keeper.test.ts`) | `rowsKeeper()`: one collection's part of the copy for the cache; saves at most once a second (`SAVE_EVERY_MS`) and at once when the tab is hidden. |
| `offline/keptPhotos.ts` (+ `keptPhotos.test.ts`) | `withKeptPhotos()`: recipe photos kept on the device, downloaded once, one screen's missing ones asked for in one request. |
```

In the `cache.ts` row, append: `With a copy (\`withCache(store, copy)\`), shows saved rows until a read lands and saves what lands (\`savedAt\`); \`keepSaved()\`; \`showingSavedSince()\` for the offline banner; \`onUnsaved()\`, writes undone for want of a connection.`

In the `types.ts` row, append: `\`ConnectionLost\`, a request that never reached the backend.`

In "How it works", add:

```markdown
- The device copy (`offline/`, spec: `../../docs/superpowers/specs/2026-12-16-offline-copy-design.md`). The Supabase session passes `withCache(store, copy)`; the demo passes none. Each collection loads its saved rows alongside its first read and shows them if they arrive first, with `loaded` true and `savedAt` set to when they were read; the read replaces them and clears `savedAt`. It saves `base` after every read that lands and every confirmed write, never an edit on its way or a failed read. `preloadStore()` also reads Shows and Addresses once, 5 s after sign-in, when their copy is missing or a day old, so they open offline even if never opened on the device; History is saved only once opened.
- `showingSavedSince()` is the oldest `savedAt` among open collections whose saved rows stand in for a read that failed or has been out 4 s (`SAVED_GRACE_MS`); the offline banner shows while it is set (`../app/OfflineBanner.tsx`).
- A Supabase request that never reached the server throws `ConnectionLost` (postgrest-js's `status: 0`; auth-js's `AuthRetryableFetchError` with status 0 in `requireSession()`). A write undone for that tells `onUnsaved()` listeners: the shell shows "Not saved" (`../app/UnsavedToast.tsx`).
- Recipe photos (`offline/keptPhotos.ts`): `url()` answers a kept photo from the device; otherwise it downloads the signed URL once (Storage answers any origin) and keeps it. Kept photos no saved recipe names are dropped with each recipes save.
```

In "Rules & gotchas", add:

```markdown
- Saved rows count as `loaded`: a screen shows them, not Loading. `failed && !loaded` still means nothing to show. Never save from a failed read or an unconfirmed write: the copy is what this device last knew for certain (the 2026-10-10 empty list came from treating a failed read as rows).
- The copy follows the session: only a remembered one keeps it, and any move to signed out deletes it (`../auth/accountSession.tsx`). It holds one user at a time; opening for another empties it.
- A change to `../domain/types.ts` changes `ROW_SHAPE`, which empties every device's copy once at its next launch. That is the point: old rows must not reach new screens. A change to row *meaning* without a type change (say, a field read differently) does not, and needs `ROW_SHAPE` changed by hand (edit the comment in `types.ts`).
- Store a photo as bytes (`{ type, bytes }`), not a Blob, and read a Blob's bytes before a transaction opens: a transaction left waiting on a promise commits empty.
- A family the user left can have rows re-saved for a moment by its lingering collections after the copy is cleared; they are never shown, since only a family the backend or the saved `Family` names is opened.
```

Update "Tests" with one sentence per new suite, in the file's style: the eight shared copy cases run for memory and IndexedDB; the cache's eleven device-copy cases, four for `showingSavedSince`, the `onUnsaved` case and the photo prune; `retry.test.ts` for `retryUntil()`; the adapter's four network-failure cases.

- [ ] **Step 2: `src/app/README.md`**

In the Files table add rows for `OfflineBanner.tsx` (+ `OfflineBanner.module.css`, `OfflineBanner.test.tsx`): "The line above the page while saved rows stand in for failed or slow reads (`useShowingSavedSince()`); `savedWhen()`." and `UnsavedToast.tsx`: "'Not saved: you're offline' for each write undone for want of a connection (`onUnsaved()`)." In the `shellCache.ts` row, add `buildFiles()` and that the rest of the build is kept behind the page; in the `offline.ts` row, `navigator.storage.persist()`.

In "How it works", in the Opening bullet, replace the sentence "Lazy chunks, fonts, `/api/*`, `/version.json` and Supabase go to the network as before" and "So the page itself opens offline, but rows still come from the backend." with: "Once the page is kept, the rest of the build (every file `buildFileList()` in `../../vite.config.ts` lists in the page: lazy chunks, fonts, the Hebrew strings) is fetched behind it, one at a time, so every page opens offline; a file that fails is fetched at the next launch. `/api/*`, `/version.json` and Supabase go to the network as before. Rows come from the device copy (`../data/offline/`) until the backend answers." Add a bullet: "The shell shows `OfflineBanner` at the top of `<main>` and `UnsavedToast` above the tab bar (`--toast-bottom` in `Shell.module.css`)."

In "Rules & gotchas", add: "A kept page lists its build's files (`nestead-build-files`); `refreshShell()` resolves once the start files are kept and the reload onto a deploy waits only for those, while the worker stays up for the rest (`sw.ts`)."

- [ ] **Step 3: `src/auth/README.md`**

Read it. Where it describes `AccountSession`, add: "With a device copy (`copies`, from `session.tsx`: `deviceCopies()`), a launch that finds the family this device saved opens at once (`openSavedFamily()`, setup not awaited) and checks membership behind the app (`confirm()`, `retryUntil()`): the same family refreshes it, none or another clears the copy and resolves again. 'Remember me' off: no copy, and any is deleted. Signed out: the copy is deleted. The family is saved when membership answers and when the join code is rotated or the family re-read." Add a rule: "Pass `copies` as the same object every render (`deviceCopies()` is a singleton): a new one re-subscribes `watchUser`."

- [ ] **Step 4: `src/components/README.md` and `src/i18n/README.md`**

In `src/components/README.md`, add `Toast` to the UI kit's list: "a short message at the foot of the screen that goes after `TOAST_MS` (4 s); the page sets `--toast-bottom`." Read `src/i18n/README.md`; if it lists key groups, add `offline`, else leave it and use `# docs-ok` at merge for it after checking.

- [ ] **Step 5: `CLAUDE.md` and `docs/ARCHITECTURE.md`**

In `CLAUDE.md`, replace the Cache bullet:

```markdown
- Cache: `withCache()` wraps every backend, so writes show before the backend confirms (`src/data/cache.ts`). A failed read is retried and never counts as `loaded`; screens show `LoadFailed` for `failed && !loaded`, never an empty state (`src/components/LoadFailed.tsx`).
```

with:

```markdown
- Cache: `withCache()` wraps every backend, so writes show before the backend confirms (`src/data/cache.ts`). A failed read is retried and never makes rows up; screens show `LoadFailed` for `failed && !loaded`, never an empty state (`src/components/LoadFailed.tsx`).
- Device copy: on Supabase, `withCache(store, copy)` shows the rows this device saved (IndexedDB, `src/data/offline/`) until a read lands, and saves every read and confirmed write; saved rows count as `loaded`, with `savedAt` set. Every launch opens from the saved family and checks membership behind the app (`src/auth/accountSession.tsx`), so the app opens offline. The shell's banner shows while saved rows stand in for failed reads; a write undone for want of a connection (`ConnectionLost`) says "Not saved".
```

and in the Launch bullet, after "so a hung connection is never a white screen (`src/app/shellCache.ts`)", add: "; behind the page it keeps the rest of the build, so every page opens offline".

In `docs/ARCHITECTURE.md`, read the cache section and add a short subsection "The device copy" after it, with: what is kept (rows per collection, the family, recipe photos), when (confirmed rows only, batched once a second), the row-shape fingerprint, the one-user and remember-me rules, and that it is device storage behind `SavedCopy`, so a backend swap leaves it untouched.

- [ ] **Step 6: Check, and commit**

Run: `npx vitest run src/i18n src/data/boundary.test.ts`
Expected: PASS.

```bash
git add src/data/README.md src/app/README.md src/auth/README.md src/components/README.md CLAUDE.md docs/ARCHITECTURE.md
git commit -m "Docs: the device copy, the offline banner and the whole build kept by the worker

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Add `src/i18n/README.md` to the `git add` only if Step 4 changed it.)

---

### Task 12: Check it in a browser, measure, and hand over

**Files:**
- Modify: `scripts/perf/browser.mjs` (`launchChrome()` takes `profileRoot`)
- Create: `scripts/perf/offline.mjs`
- Modify: `scripts/perf/README.md`, `docs/PERFORMANCE.md`

The Browser pane cannot run service workers, so this check runs in headless Chrome over CDP. Chrome's profile must sit in a short folder: one deep in the scratchpad broke Cache Storage before.

Two changes from the spec's browser check (section 5), both because the stand-in Supabase has no rows to serve: the copy is written into IndexedDB as an earlier visit would have, rather than saved by an online launch; and "the banner goes when the connection comes back" is left to the unit tests (a read landing clears `savedAt`) and the user's own check in Step 6. Stopping the server, rather than emulating no network, also proves the page and every file come from the worker.

- [ ] **Step 1: Every suite, types, and the production build's own check**

```bash
npm test
npx tsc --noEmit
```

Expected: everything passes (the live suites skip without `.env.test`).

- [ ] **Step 2: Let `launchChrome()` take a short profile folder**

In `scripts/perf/browser.mjs`, replace:

```js
export async function launchChrome({ amazon } = {}) {
  const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const profile = mkdtempSync(join(tmpdir(), 'nestead-perf-chrome-'));
```

with:

```js
export async function launchChrome({ amazon, profileRoot = tmpdir() } = {}) {
  const chromePath = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  // A short profileRoot for service workers: a deep path breaks Cache Storage.
  const profile = mkdtempSync(join(profileRoot, 'nestead-perf-chrome-'));
```

- [ ] **Step 3: Write the check**

Create `scripts/perf/offline.mjs`:

```js
// Opens a production build with no connection, from the device copy, in
// headless Chrome: what docs/PERFORMANCE.md reports as the offline launch.
//
//   npx vite-node scripts/perf/demodata.ts <scratch>/demodata.json
//   VITE_BACKEND=supabase VITE_SUPABASE_URL=http://localhost:5191 VITE_SUPABASE_ANON_KEY=stand-in npx vite build --outDir <scratch>/offline-dist
//   node scripts/perf/offline.mjs <scratch>/offline-dist <scratch>/demodata.json [--port 4183] [--profile-root C:/nst] [--out <scratch>/offline.json]
//
// Nothing listens on localhost:5191, so every Supabase request fails at once,
// as with no connection. The script:
//   1. serves the build over http://127.0.0.1:<port> (a secure context, so the
//      service worker runs) and opens it signed out, until the worker has
//      kept the page and the whole build;
//   2. stores a stand-in session and launches with no copy: the time until
//      LoadFailed shows, which is what main does offline;
//   3. writes the typical demo family into the device copy, a recipe photo
//      included, as an earlier visit would have;
//   4. stops serving, so the page and its files can only come from the
//      worker, and launches: the time until the first task card shows, and
//      whether the banner does;
//   5. opens the shopping list, a recipe with its photo, cook mode and Shows,
//      each by a full launch with no server, then the board in Hebrew;
//   6. ticks a task: "Not saved" shows.
// Each check prints PASS or FAIL; the script exits 1 if any failed.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { launchChrome } from './browser.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};
const [distArg, dataArg] = args.filter((arg, index) => !arg.startsWith('--') && !args[index - 1]?.startsWith('--'));
if (distArg === undefined || dataArg === undefined) {
  throw new Error('usage: node scripts/perf/offline.mjs <dist> <demodata.json> [--port 4183] [--profile-root C:/nst] [--out <file>]');
}
const dist = resolve(distArg);
const port = Number(option('--port', '4183'));
const profileRoot = option('--profile-root', 'C:/nst');
const out = option('--out', null);
mkdirSync(profileRoot, { recursive: true });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/** Serves dist, index.html for any path without a file, as Cloudflare Pages does. `no-cache`, so only the worker can answer offline. */
function serve() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    let file = join(dist, path);
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(readFileSync(file));
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done(server)));
}

/** As rowShape() in vite.config.ts computes it. */
const shape = createHash('sha256')
  .update(readFileSync(new URL('../../src/domain/types.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n'))
  .digest('hex')
  .slice(0, 12);

// The demo backend's keys (nestead:<family>:<name>) as the copy's collection names.
const NAMES = { members: 'members', columns: 'columns', tasks: 'tasks', recipes: 'recipes', diet: 'dietProfiles', list: 'listItems', listGroups: 'listGroups', shows: 'shows' };
const FAMILY = 'demo-family';
const typical = JSON.parse(readFileSync(dataArg, 'utf8')).typical;
const rows = Object.fromEntries(Object.entries(typical).map(([key, list]) => [NAMES[key.split(':')[2]], list]));
const user = rows.members[0].id;
const recipe = rows.recipes[1];
recipe.photoId = `${FAMILY}/offline-check.jpg`;
const show = rows.shows[0];

const SESSION = `(() => {
  const now = Math.floor(Date.now() / 1000);
  localStorage.setItem('sb-localhost-auth-token', JSON.stringify({
    access_token: 'stand-in', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'stand-in',
    user: { id: ${JSON.stringify(user)}, aud: 'authenticated', role: 'authenticated', email: 'offline-check@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
  }));
  return true;
})()`;

const SEED = `(async () => {
  const data = ${JSON.stringify({ rows, user, shape, family: { id: FAMILY, name: 'The Checkers', joinCode: 'CHECK123' }, photoId: recipe.photoId })};
  const readAt = Date.now() - 3 * 3_600_000;
  const canvas = new OffscreenCanvas(64, 64);
  const context = canvas.getContext('2d');
  context.fillStyle = '#b04a2a';
  context.fillRect(0, 0, 64, 64);
  const bytes = await (await canvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer();
  const db = await new Promise((ok, fail) => {
    const request = indexedDB.open('nestead-copy', 1);
    request.onupgradeneeded = () => { for (const name of ['rows', 'photos', 'meta']) request.result.createObjectStore(name); };
    request.onsuccess = () => ok(request.result);
    request.onerror = () => fail(request.error);
  });
  const transaction = db.transaction(['rows', 'photos', 'meta'], 'readwrite');
  const meta = transaction.objectStore('meta');
  meta.put(data.user, 'user');
  meta.put(data.shape, 'shape');
  meta.put(data.family, 'family');
  for (const [name, list] of Object.entries(data.rows)) {
    const newest = list.reduce((max, row) => (max === null || row.updatedAt > max ? row.updatedAt : max), null);
    transaction.objectStore('rows').put({ rows: list, readAt, newest }, data.family.id + '/' + name);
  }
  transaction.objectStore('photos').put({ type: 'image/jpeg', bytes }, data.photoId);
  await new Promise((ok, fail) => { transaction.oncomplete = ok; transaction.onerror = () => fail(transaction.error); });
  db.close();
  return true;
})()`;

const results = {};
let failed = false;
function check(name, ok, detail = '') {
  results[name] = { ok, detail };
  if (!ok) failed = true;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
}

/** Polls `expression` in the page until it is truthy; the page's performance.now() then, or null after `ms`. */
async function when(cdp, expression, ms = 15_000) {
  const start = Date.now();
  for (;;) {
    const at = await cdp.evaluate(`(${expression}) ? performance.now() : 0`).catch(() => 0);
    if (at > 0) return Math.round(at);
    if (Date.now() - start > ms) return null;
    await new Promise((done) => setTimeout(done, 50));
  }
}

const text = (needle) => `document.body.innerText.includes(${JSON.stringify(needle)})`;

let server = await serve();
const origin = `http://127.0.0.1:${port}`;
const { cdp, close } = await launchChrome({ profileRoot });
try {
  // 1. Signed out, online: the worker keeps the page and the whole build.
  await cdp.navigate(`${origin}/`);
  await cdp.evaluate('navigator.serviceWorker.ready.then(() => true)');
  const files = readdirSync(join(dist, 'assets')).length + 1;
  const kept = await when(cdp, `(await caches.open('nestead-shell-v1').then((c) => c.keys())).length >= ${files}`, 60_000);
  check('the worker keeps the whole build', kept !== null, `${files} entries`);

  // 2. Signed in, no copy: what main shows offline.
  await cdp.evaluate(SESSION);
  await cdp.navigate(`${origin}/`);
  const loadFailed = await when(cdp, text('Couldn’t load this'));
  check('without a copy: LoadFailed, as before', loadFailed !== null, `${loadFailed} ms`);

  // 3. The copy an earlier online visit would have left.
  await cdp.evaluate(SEED);

  // 4. No server at all: page, files and rows from the device.
  await new Promise((done) => server.close(done));
  await cdp.navigate(`${origin}/`);
  const board = await when(cdp, `document.querySelector('[data-task-id]')`);
  check('offline launch draws the board from the copy', board !== null, `${board} ms`);
  const banner = await when(cdp, text('Offline · showing this device’s copy'), 6_000);
  check('the offline banner shows', banner !== null, `${banner} ms`);

  // 5. Other pages, each a full launch with no server.
  await cdp.navigate(`${origin}/lists`);
  check('the shopping list opens', (await when(cdp, text(rows.listItems[0].name))) !== null);
  await cdp.navigate(`${origin}/recipe/${recipe.id}`);
  check('a recipe opens with its kept photo', (await when(cdp, `document.querySelector('img[src^="blob:"]') && ${text(recipe.title)}`)) !== null);
  await cdp.navigate(`${origin}/recipe/${recipe.id}/cook`);
  check('cook mode opens', (await when(cdp, `!${text('Couldn’t load this')} && !${text('Something went wrong')} && document.querySelector('main').innerText.length > 40`)) !== null);
  await cdp.navigate(`${origin}/shows`);
  check('Shows opens', (await when(cdp, text(show.title))) !== null);
  await cdp.evaluate(`localStorage.setItem('nestead:device:pref:locale', JSON.stringify('he')), true`);
  await cdp.navigate(`${origin}/`);
  check('the board opens in Hebrew', (await when(cdp, `document.documentElement.lang === 'he' && document.querySelector('[data-task-id]') && ${text('אין חיבור')}`)) !== null);
  await cdp.evaluate(`localStorage.removeItem('nestead:device:pref:locale'), true`);

  // 6. A tick offline is undone, and says so.
  await cdp.navigate(`${origin}/`);
  await when(cdp, `document.querySelector('[data-task-id]')`);
  await cdp.evaluate(`document.querySelector('button[aria-label^="Done: "]').click(), true`);
  check('a tick offline says Not saved', (await when(cdp, text('Not saved: you’re offline'), 20_000)) !== null);

  // Back online: the server answers the page again (Supabase still does not).
  server = await serve();
} finally {
  await close();
  server.close();
}

if (out !== null) writeFileSync(out, `${JSON.stringify(results, null, 2)}\n`);
process.exit(failed ? 1 : 0);
```

- [ ] **Step 4: Run it**

```bash
npx vite-node scripts/perf/demodata.ts ../offline-check/demodata.json
VITE_BACKEND=supabase VITE_SUPABASE_URL=http://localhost:5191 VITE_SUPABASE_ANON_KEY=stand-in npx vite build --outDir ../offline-check/dist
node scripts/perf/offline.mjs ../offline-check/dist ../offline-check/demodata.json --out ../offline-check/offline.json
```

Expected: every line PASS, exit code 0. Run it three times and keep the board times (median, min–max) for Step 5. If a check fails, read the console with `Runtime.consoleAPICalled` or by evaluating `document.body.innerText`, fix the cause in the task it belongs to, and run again. Do not weaken a check to pass.

Then delete `../offline-check` and `C:/nst`.

- [ ] **Step 5: Record it**

In `scripts/perf/README.md`, add a Files row: "`offline.mjs` | A production build pointed at a Supabase that is not there, in headless Chrome: launches with and without the device copy, with no server at all, and checks every page, the photo, Hebrew, the banner and Not saved." and its three commands under "How to run".

In `docs/PERFORMANCE.md`, add a section "Offline launch (2026-12-16, branch app/offline-copy)" with: the method (Step 3's comment, condensed), and a table:

```markdown
| Launch with no connection | Before (main) | With the device copy |
| --- | --- | --- |
| What shows | LoadFailed at <ms> | The board at <median> ms (<min>–<max>), banner at <ms> |
```

filled with Step 4's numbers.

```bash
git add scripts/perf/browser.mjs scripts/perf/offline.mjs scripts/perf/README.md docs/PERFORMANCE.md
git commit -m "Perf: an offline launch opens the board from the device copy; offline.mjs checks every page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Hand over to the user**

The signed-in path against the real project is the user's to try (Claude does not sign in). Tell them:

1. Run `/preview` from the worktree, sign in, open the board, the shopping list and a recipe with a photo, then wait a few seconds so the copy is saved.
2. Close the tab, turn the connection off (airplane mode on a phone, or DevTools offline), and open it again: the board, list and recipe should show with the banner; ticking something says "Not saved".
3. Turn the connection back on: the banner goes within a second or two.

Ask whether to merge `app/offline-copy` into `main` and push (which deploys). Only on their yes: check `git status` in the shared checkout, fast-forward as the project's memory describes (`git merge --ff-only` from the shared checkout, never switching its branch), and push. After the deploy, each phone saves its copy on its next online launch; the copy then opens from the launch after.
```
