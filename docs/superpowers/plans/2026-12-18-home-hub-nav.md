# Home hub and pinned pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home opens first at `/` and lists every page. The phone's bar becomes Home plus up to four pinned *pages*. Settings and Addresses split out of Family into sections of their own.

**Architecture:** `src/app/sections.ts` stays the one list: it gains Home, Addresses and Settings sections and pure functions for page pins, the lit tab, recent pages and Home's groups. A small `src/app/navPrefs.ts` holds this device's pins (shared live between the bar and Home's Edit bar) and recent pages. Home is a new eager screen in `src/features/home/`; Settings is a new lazy screen in `src/features/settings/` that takes the AI card and the device card from Family; Addresses moves to `src/features/addresses/` unchanged.

**Tech Stack:** React 18, TypeScript strict, Vite 5, Vitest 2 + jsdom, react-router 6, i18next, lucide-react 1.47, a localStorage demo backend.

**Spec:** `docs/superpowers/specs/2026-12-18-home-hub-nav-design.md`. Read it before starting; this plan argues from it.

## Global Constraints

- Work only in the worktree `C:/Users/Mercury/Claude Projects/Nestead/.worktrees/home-hub` on branch `nav/home-hub`. The shared checkout at `C:/Users/Mercury/Claude Projects/Nestead/Nestead` must never switch branch, and nothing is committed there: other sessions use it.
- Stage explicit paths only (`git add <path> ...`), never `git add -A` or `git add .`. Never push, never merge into `main`: the user decides after trying the branch.
- Every commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never copy `.env.test` into the worktree: with it, `npm test` runs live suites that delete rows in the production Supabase project. Without it, `npm test` runs every unit suite.
- Run one test file with `npx vitest run <path>`; types with `npx tsc --noEmit` (it checks test files too, with `noUnusedLocals`).
- Screens read rows only through `useSession()`, `useCollectionState()`/`useCollection()` (`src/data/useCollection.ts`) and `useKitchen()`. A count is shown only once its rows have `loaded`; a failed first read shows a failed line with Try again, never an empty state or a 0.
- Device-only state (pins, recent pages) uses `readPreference(familyId, name)` / `writePreference(familyId, name, value)` from `src/data/local/localStore.ts`, never the `DataStore`. In localStorage these are `nestead:<familyId>:pref:<name>`.
- UI text comes from `t()`. Every new key goes into both `src/i18n/locales/en.json` and `src/i18n/locales/he.json`, with the same `{{placeholders}}`. English plurals use `_one` and `_other`; Hebrew uses `_one`, `_two` and `_other`. English kept in code on purpose needs an `i18n:` comment, or `src/i18n/literals.test.ts` fails. Hebrew addresses the family in the plural, as the rest of `he.json` does.
- CSS modules for every new style; colours come from tokens in `src/styles/tokens.css` (`--ink`, `--ink-2`, `--line`, `--card`, `--accent`, `--accent-tint`, `--warn-ink`…), never hex values. Fonts: `var(--serif)` for display numbers.
- Working copies are CRLF (`core.autocrlf=true`). The Edit and Write tools handle this; a script that splices text normalises `\r\n` first and writes CRLF back.
- Scripts this plan asks you to write go in `C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/`, never in the repo.
- Before editing a folder, read its README's "Rules & gotchas". Each task updates the READMEs of the folders it changes (the merge hook `../.claude/hooks/docs-on-merge.mjs` checks this); Task 5 updates the docs that span folders.
- The Board keeps its own header: the "Family" button to `/family` and its "Sign out" button (`src/features/board/BoardPage.tsx`). Do not remove either.
- The unmerged branch `app/offline-copy` touches some of the same files. Do not look at it, merge it or rebase onto it here.

## File structure

| File | Change | Responsibility |
| --- | --- | --- |
| `src/app/sections.ts` | Rewrite | `SECTIONS` (8 sections), `locate()`, page pins (`resolvePins`, `togglePin`, `litTab`), recent pages (`recentPages`, `rememberPage`), Home's groups (`homeGroups`), `pageAt()`. No React. |
| `src/app/sections.test.ts` | Rewrite | The pure rules above. |
| `src/app/navPrefs.ts` (+ `navPrefs.test.tsx`) | Create | `usePins()` (live across components), `useRecentPages()`, `useRememberPage()`. |
| `src/app/Nav.tsx` (+ `Nav.test.tsx`) | Rewrite | Sidebar (Home first, Family and Settings at the foot), TabBar (Home + pins, no More), PagePills; exports `useWarm()`. |
| `src/app/Shell.tsx`, `Shell.module.css` | Modify | Record each page visited; drop the More styles. |
| `src/app/AppRoutes.tsx` (+ new `AppRoutes.test.tsx`) | Modify | Home at `/`, Board at `/board`, `/settings`, the Addresses import. |
| `src/features/addresses/` | Move from `src/features/family/addresses/` | The address book, unchanged. |
| `src/features/settings/SettingsPage.tsx`, `SettingsPage.module.css`, `SettingsPage.test.tsx`, `README.md` | Create | Device card, AI card, Sign out. |
| `src/features/settings/AiCard.tsx` | Move from `src/features/family/` | Its keys become `settings.ai.*`. |
| `src/features/family/FamilyPage.tsx`, `.module.css`, `.test.tsx`, `README.md` | Modify | Invite and members only; titled Family. |
| `src/features/home/HomePage.tsx`, `NeedsYou.tsx`, `Everything.tsx`, `counts.ts`, `Home.module.css`, tests, `README.md` | Create | The Home screen. |
| `src/features/board/history/HistoryPage.tsx` (+ test), `src/features/board/README.md` | Modify | Restore goes to `/board`. |
| `src/i18n/locales/en.json`, `he.json` | Modify | `nav.homePage`; `home.*`; `settings.*`; `family.title`; drop `nav.more`, `nav.keepOne`, `nav.notPinnable`. |
| `scripts/perf/*.mjs`, `scripts/perf/README.md` | Modify | Open the board at `/board`. |
| Docs | Modify | `src/app/README.md`, root `README.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/LARDER.md`, `src/ai/README.md`, `src/i18n/README.md`, `src/domain/README.md`, `server/places/README.md`, the spec's status line. |

---

### Task 0: Dependencies and a baseline

**Files:** none in the repo.

- [ ] **Step 1: Check where you are**

```bash
cd "C:/Users/Mercury/Claude Projects/Nestead/.worktrees/home-hub"
git branch --show-current
git log --oneline -3
```

Expected: branch `nav/home-hub`; the top commits are this plan's commit, then `b30d102 Docs: Home hub and pinned pages design`, on top of `main`.

- [ ] **Step 2: Install dependencies in the worktree**

The worktree has no `node_modules` of its own.

```bash
cd "C:/Users/Mercury/Claude Projects/Nestead/.worktrees/home-hub"
npm ci
```

Expected: finishes without errors. Check `ls .env.test` reports no such file; if one exists, stop and tell the user.

- [ ] **Step 3: Run the baseline**

```bash
npx tsc --noEmit
npx vitest run
```

Expected: tsc prints nothing; every suite passes (the live Supabase suites are skipped without `.env.test`). If anything fails here, stop and report it: it is not caused by this plan.

- [ ] **Step 4: Measure the demo bundle before any change**

```bash
mkdir -p "C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub"
VITE_BACKEND=local node scripts/perf/bundle.mjs demo "C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/demo-before" "C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/bundle-before.json"
```

Expected: a table of chunks with raw, gzip and brotli sizes. Note the entry chunk's (`index-*.js`) gzip size for Task 6.

---

### Task 1: Sections, page pins, the bar and the sidebar

**Files:**
- Rewrite: `src/app/sections.ts`, `src/app/sections.test.ts`, `src/app/Nav.tsx`, `src/app/Nav.test.tsx`
- Create: `src/app/navPrefs.ts`, `src/app/navPrefs.test.tsx`
- Modify: `src/app/Shell.tsx`, `src/app/Shell.module.css`, `src/i18n/locales/en.json`, `src/i18n/locales/he.json`

**Interfaces:**
- Consumes: `readPreference`, `writePreference` (`src/data/local/localStore.ts`); `useSession()` (`src/auth/session.tsx`).
- Produces (later tasks rely on these exact names):
  - `sections.ts`: `type SectionId = 'home' | 'board' | 'lists' | 'larder' | 'activities' | 'addresses' | 'family' | 'settings'`; `interface SectionPage { path; labelKey: NavKey; icon: LucideIcon; end?; also? }`; `interface Section { id; labelKey; icon; pages; place?: 'foot' }`; `SECTIONS`; `HOME_PATH = '/'`; `isHome(section): boolean`; `isPinnablePage(page): boolean`; `pageAt(path): SectionPage | undefined`; `locate(pathname)`; `MAX_PINS = 4`; `DEFAULT_PINS: readonly string[]`; `PAGE_PINS_PREFERENCE = 'navPagePins'`; `PINS_PREFERENCE = 'navPins'`; `RECENT_PREFERENCE = 'navRecent'`; `MAX_RECENT = 3`; `resolvePins(stored: unknown, legacy?: unknown): string[]`; `type PinRefusal = 'barFull'`; `togglePin(pins: readonly string[], path: string): { pins: string[]; refused?: PinRefusal }`; `litTab(pins: readonly string[], pathname: string): string`; `recentPages(stored: unknown): string[]`; `rememberPage(stored: unknown, pathname: string): string[]`; `interface PageGroup { titleKey?: NavKey; pages: SectionPage[] }`; `homeGroups(): PageGroup[]`.
  - `navPrefs.ts`: `usePins(): [string[], (pins: string[]) => void]`; `useRecentPages(): string[]`; `useRememberPage(pathname: string): void`.
  - `Nav.tsx`: `useWarm(): (path: string) => WarmProps` (exported), `Sidebar`, `TabBar`, `PagePills`.
  - Locale key `nav.homePage` ("Home" / "בית").

- [ ] **Step 1: Write the failing tests for the section list**

Replace the whole of `src/app/sections.test.ts` with:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import he from '../i18n/locales/he.json';
import { DEFAULT_PINS, MAX_PINS, SECTIONS, homeGroups, litTab, locate, pageAt, recentPages, rememberPage, resolvePins, togglePin } from './sections';

/** "section/page path" for a pathname, or undefined: short to compare. */
function where(pathname: string): string | undefined {
  const hit = locate(pathname);
  return hit === undefined ? undefined : `${hit.section.id}${hit.page.path}`;
}

describe('locate', () => {
  it('lights Home on / only, and the board on /board', () => {
    expect(where('/')).toBe('home/');
    expect(where('/board')).toBe('board/board');
    expect(where('/history')).toBe('board/history');
    expect(where('/board-thing')).toBeUndefined();
  });

  it('counts recipe pages, adding and importing as Library', () => {
    for (const path of ['/library', '/recipe/abc', '/recipe/abc/cook', '/add', '/import']) {
      expect(where(path), path).toBe('larder/library');
    }
  });

  it("finds Larder's other pages", () => {
    expect(where('/search')).toBe('larder/search');
    expect(where('/profile')).toBe('larder/profile');
  });

  it('finds Lists, Shows, Addresses, Family and Settings', () => {
    expect(where('/lists')).toBe('lists/lists');
    expect(where('/shows')).toBe('activities/shows');
    expect(where('/addresses')).toBe('addresses/addresses');
    expect(where('/family')).toBe('family/family');
    expect(where('/settings')).toBe('settings/settings');
  });

  it('matches whole path segments, not prefixes of words', () => {
    expect(where('/nope')).toBeUndefined();
    expect(where('/listsx')).toBeUndefined();
    expect(where('/recipes')).toBeUndefined();
  });

  it('gives every route in AppRoutes a section', () => {
    const source = readFileSync(join(__dirname, 'AppRoutes.tsx'), 'utf8');
    const paths = [...source.matchAll(/<Route path="([^"]+)"/g)].map((match) => match[1] as string).filter((path) => path !== '*');
    // Guards the pattern: if it stops matching, the next line would pass vacuously.
    expect(paths.length).toBeGreaterThan(5);
    expect(paths.filter((path) => locate(path.replace(/:\w+/g, 'x')) === undefined)).toEqual([]);
  });
});

describe('the section list', () => {
  it('has unique section ids and page paths', () => {
    const ids = SECTIONS.map((section) => section.id);
    const paths = SECTIONS.flatMap((section) => section.pages.map((page) => page.path));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('has a label for every section and page in every locale', () => {
    const names = SECTIONS.flatMap((section) => [section.labelKey, ...section.pages.map((page) => page.labelKey)]).map((key) => key.slice('nav.'.length));
    for (const name of names) {
      expect(en.nav, name).toHaveProperty(name);
      expect(he.nav, name).toHaveProperty(name);
    }
  });

  it('runs Home, the board, Lists, the Larder, Activities, Addresses, then Family and Settings at the foot', () => {
    expect(SECTIONS.map((section) => section.id)).toEqual(['home', 'board', 'lists', 'larder', 'activities', 'addresses', 'family', 'settings']);
    expect(SECTIONS.filter((section) => section.place === 'foot').map((section) => section.id)).toEqual(['family', 'settings']);
  });

  it('finds a page by its exact path', () => {
    expect(pageAt('/search')?.labelKey).toBe('nav.search');
    expect(pageAt('/recipe')).toBeUndefined();
  });
});

describe('resolvePins', () => {
  it('starts from Board, Lists, Library and Shows', () => {
    expect(DEFAULT_PINS).toEqual(['/board', '/lists', '/library', '/shows']);
    expect(resolvePins(undefined)).toEqual(DEFAULT_PINS);
  });

  it('keeps saved pins in list order, without unknown paths, repeats or Home', () => {
    expect(resolvePins(['/addresses', '/board', '/nope', '/board', '/', 3])).toEqual(['/board', '/addresses']);
  });

  it('keeps an empty saved list empty: the bar is just Home', () => {
    expect(resolvePins([])).toEqual([]);
  });

  it('keeps at most four', () => {
    expect(resolvePins(['/board', '/history', '/lists', '/library', '/search', '/shows'])).toEqual(['/board', '/history', '/lists', '/library']);
    expect(MAX_PINS).toBe(4);
  });

  it('turns the sections a device pinned before into their first pages', () => {
    expect(resolvePins(undefined, ['larder', 'board'])).toEqual(['/board', '/library']);
    expect(resolvePins(undefined, ['activities', 'lists', 'nope'])).toEqual(['/lists', '/shows']);
  });

  it('prefers saved pins to the old sections', () => {
    expect(resolvePins(['/addresses'], ['board'])).toEqual(['/addresses']);
  });

  it('falls back to the defaults for junk, or old sections it no longer knows', () => {
    expect(resolvePins('board')).toEqual(DEFAULT_PINS);
    expect(resolvePins(undefined, [])).toEqual(DEFAULT_PINS);
    expect(resolvePins(undefined, ['nope'])).toEqual(DEFAULT_PINS);
    expect(resolvePins({ pins: ['/board'] }, 'board')).toEqual(DEFAULT_PINS);
  });
});

describe('togglePin', () => {
  it('unpins a pinned page, the last one too', () => {
    expect(togglePin(['/board', '/lists'], '/lists')).toEqual({ pins: ['/board'] });
    expect(togglePin(['/board'], '/board')).toEqual({ pins: [] });
  });

  it('pins a page in list order', () => {
    expect(togglePin(['/lists'], '/addresses')).toEqual({ pins: ['/lists', '/addresses'] });
    expect(togglePin(['/addresses'], '/board')).toEqual({ pins: ['/board', '/addresses'] });
  });

  it('refuses a fifth pin, without swapping one out', () => {
    const full = ['/board', '/lists', '/library', '/shows'];
    expect(togglePin(full, '/addresses')).toEqual({ pins: full, refused: 'barFull' });
  });

  it('never pins Home', () => {
    expect(togglePin(['/board'], '/')).toEqual({ pins: ['/board'] });
  });
});

describe('litTab', () => {
  const pins = ['/board', '/lists', '/library', '/shows'];

  it('lights the page when it is pinned', () => {
    expect(litTab(pins, '/lists')).toBe('/lists');
    expect(litTab(pins, '/recipe/abc')).toBe('/library');
  });

  it("lights a pinned page of the same section when this one isn't pinned", () => {
    expect(litTab(pins, '/search')).toBe('/library');
    expect(litTab(pins, '/history')).toBe('/board');
    expect(litTab(['/search', '/profile'], '/library')).toBe('/search');
  });

  it('lights Home on Home, and on a page with nothing of its section pinned', () => {
    expect(litTab(pins, '/')).toBe('/');
    expect(litTab(pins, '/addresses')).toBe('/');
    expect(litTab([], '/board')).toBe('/');
    expect(litTab(pins, '/nope')).toBe('/');
  });
});

describe('recent pages', () => {
  it('puts the page visited first, without repeats', () => {
    expect(rememberPage(['/lists', '/board'], '/board')).toEqual(['/board', '/lists']);
  });

  it('keeps three', () => {
    expect(rememberPage(['/lists', '/board', '/shows'], '/addresses')).toEqual(['/addresses', '/lists', '/board']);
  });

  it('records a recipe as Library, and never Home or an unknown path', () => {
    expect(rememberPage([], '/recipe/abc/cook')).toEqual(['/library']);
    expect(rememberPage(['/lists'], '/')).toEqual(['/lists']);
    expect(rememberPage(['/lists'], '/nope')).toEqual(['/lists']);
  });

  it('reads junk as nothing, and drops paths it no longer knows', () => {
    expect(recentPages('x')).toEqual([]);
    expect(recentPages(['/old', '/', '/lists', '/lists', 7])).toEqual(['/lists']);
  });
});

describe('homeGroups', () => {
  it('groups every page but Home by section, untitled where the one page says the same', () => {
    const groups = homeGroups().map((group) => [group.titleKey ?? null, group.pages.map((page) => page.path)]);
    expect(groups).toEqual([
      ['nav.board', ['/board', '/history']],
      [null, ['/lists']],
      ['nav.larder', ['/library', '/search', '/profile']],
      ['nav.activities', ['/shows']],
      [null, ['/addresses', '/family', '/settings']],
    ]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/app/sections.test.ts`
Expected: FAIL. The imports `homeGroups`, `litTab`, `pageAt`, `recentPages`, `rememberPage` are not exported, and `where('/')` is `board/`.

- [ ] **Step 3: Add the Home label to both locales**

In `src/i18n/locales/en.json`, with the Edit tool:
- replace `    "home": "Nestead home",` with:
```json
    "home": "Nestead home",
    "homePage": "Home",
```
- delete the line `    "more": "More",`
- delete the line `    "keepOne": "Keep at least one in the bar.",`
- delete the line `    "notPinnable": "{{section}}, always under More",`

In `src/i18n/locales/he.json`, with the Edit tool:
- replace `    "home": "Nestead – דף הבית",` with:
```json
    "home": "Nestead – דף הבית",
    "homePage": "בית",
```
- delete the line `    "more": "עוד",`
- delete the line `    "keepOne": "צריך להשאיר לפחות אחד בסרגל.",`
- delete the line `    "notPinnable": "{{section}}, תמיד תחת עוד",`

`nav.home` stays: it is the brand link's name ("Nestead home").

- [ ] **Step 4: Rewrite `src/app/sections.ts`**

Replace the whole file with:

```ts
import { BookOpen, Clapperboard, CookingPot, History, House, LayoutGrid, Leaf, ListChecks, MapPin, Search, Settings, Ticket, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type en from '../i18n/locales/en.json';

/**
 * Every section of the app and its pages, in order. The sidebar, the phone's
 * bar, Home and the page pills all render from this list, so a new section is
 * one entry here plus its routes in AppRoutes.tsx (sections.test.ts fails for
 * a route no page claims).
 */

export type NavKey = `nav.${keyof (typeof en)['nav']}`;

export type SectionId = 'home' | 'board' | 'lists' | 'larder' | 'activities' | 'addresses' | 'family' | 'settings';

export interface SectionPage {
  path: string;
  labelKey: NavKey;
  icon: LucideIcon;
  /** Lit on this exact path only (Home's "/"). */
  end?: boolean;
  /** Other paths whose pages count as this one: recipe pages are Library. */
  also?: readonly string[];
}

export interface Section {
  id: SectionId;
  labelKey: NavKey;
  icon: LucideIcon;
  /** The first page is where the section opens. */
  pages: readonly [SectionPage, ...SectionPage[]];
  /** At the foot of the sidebar, below the rest. */
  place?: 'foot';
}

export const HOME_PATH = '/';

export const SECTIONS: readonly Section[] = [
  // Home opens first, and is always the first tab in the bar.
  { id: 'home', labelKey: 'nav.homePage', icon: House, pages: [{ path: HOME_PATH, labelKey: 'nav.homePage', icon: House, end: true }] },
  {
    id: 'board',
    labelKey: 'nav.board',
    icon: LayoutGrid,
    pages: [
      { path: '/board', labelKey: 'nav.board', icon: LayoutGrid },
      { path: '/history', labelKey: 'nav.history', icon: History },
    ],
  },
  // The shopping list is for everything, not only food, so it is not part of the Larder.
  { id: 'lists', labelKey: 'nav.lists', icon: ListChecks, pages: [{ path: '/lists', labelKey: 'nav.lists', icon: ListChecks }] },
  {
    id: 'larder',
    labelKey: 'nav.larder',
    icon: CookingPot,
    pages: [
      { path: '/library', labelKey: 'nav.library', icon: BookOpen, also: ['/recipe', '/add', '/import'] },
      { path: '/search', labelKey: 'nav.search', icon: Search },
      { path: '/profile', labelKey: 'nav.diet', icon: Leaf },
    ],
  },
  // Things the family does together; Shows is its first page.
  { id: 'activities', labelKey: 'nav.activities', icon: Ticket, pages: [{ path: '/shows', labelKey: 'nav.shows', icon: Clapperboard }] },
  { id: 'addresses', labelKey: 'nav.addresses', icon: MapPin, pages: [{ path: '/addresses', labelKey: 'nav.addresses', icon: MapPin }] },
  { id: 'family', labelKey: 'nav.family', icon: Users, pages: [{ path: '/family', labelKey: 'nav.family', icon: Users }], place: 'foot' },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings, pages: [{ path: '/settings', labelKey: 'nav.settings', icon: Settings }], place: 'foot' },
];

const PAGES: readonly SectionPage[] = SECTIONS.flatMap((section) => [...section.pages]);

export function isHome(section: Section): boolean {
  return section.id === 'home';
}

/** Every page but Home's can be pinned to the phone's bar. */
export function isPinnablePage(page: SectionPage): boolean {
  return page.path !== HOME_PATH;
}

/** The page at exactly this path, if there is one. */
export function pageAt(path: string): SectionPage | undefined {
  return PAGES.find((page) => page.path === path);
}

/** Pages in the phone's bar, besides Home. */
export const MAX_PINS = 4;

/** The device preference holding the pinned page paths, per family. */
export const PAGE_PINS_PREFERENCE = 'navPagePins';

/** Before pages could be pinned, the pinned section ids. Read, never written. */
export const PINS_PREFERENCE = 'navPins';

export const DEFAULT_PINS: readonly string[] = ['/board', '/lists', '/library', '/shows'];

/** This device's last pages, most recent first, per family. */
export const RECENT_PREFERENCE = 'navRecent';

export const MAX_RECENT = 3;

/** How long a prefix of `pathname` this page claims, or -1 if none. */
function claim(page: SectionPage, pathname: string): number {
  if (page.end === true) return pathname === page.path ? page.path.length : -1;
  let best = -1;
  for (const prefix of [page.path, ...(page.also ?? [])]) {
    const hit = pathname === prefix || pathname.startsWith(`${prefix}/`);
    if (hit && prefix.length > best) best = prefix.length;
  }
  return best;
}

/** The section and page lit for a path: the longest claim wins. */
export function locate(pathname: string): { section: Section; page: SectionPage } | undefined {
  let found: { section: Section; page: SectionPage } | undefined;
  let best = -1;
  for (const section of SECTIONS) {
    for (const page of section.pages) {
      const length = claim(page, pathname);
      if (length > best) {
        best = length;
        found = { section, page };
      }
    }
  }
  return found;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

/** The known pinnable paths among `wanted`, in list order, at most MAX_PINS. */
function pinsFrom(wanted: readonly string[]): string[] {
  const set = new Set(wanted);
  return PAGES.filter((page) => isPinnablePage(page) && set.has(page.path))
    .slice(0, MAX_PINS)
    .map((page) => page.path);
}

/**
 * The pages in the bar, from the saved pins (page paths) or, on a device that
 * has never saved them, the section ids it pinned before: each becomes its
 * section's first page, so nobody's bar changed when pages became pinnable.
 * An empty saved list stays empty (everything unpinned: the bar is just Home);
 * junk or nothing gives the defaults. A page removed from the code drops out
 * of the bar on its own.
 */
export function resolvePins(stored: unknown, legacy?: unknown): string[] {
  if (Array.isArray(stored)) return pinsFrom(strings(stored));
  if (Array.isArray(legacy)) {
    const ids = new Set(strings(legacy));
    const pins = pinsFrom(SECTIONS.filter((section) => !isHome(section) && ids.has(section.id)).map((section) => section.pages[0].path));
    if (pins.length > 0) return pins;
  }
  return [...DEFAULT_PINS];
}

export type PinRefusal = 'barFull';

/** Pins or unpins one page. A full bar is refused, never swapped. Home is always there, so the last pin can go. */
export function togglePin(pins: readonly string[], path: string): { pins: string[]; refused?: PinRefusal } {
  if (pins.includes(path)) return { pins: pins.filter((pin) => pin !== path) };
  if (pins.length >= MAX_PINS) return { pins: [...pins], refused: 'barFull' };
  return { pins: pinsFrom([...pins, path]) };
}

/**
 * The tab lit in the bar: this page if it is pinned, else the first pinned
 * page of its section (Library on Search), else Home.
 */
export function litTab(pins: readonly string[], pathname: string): string {
  const here = locate(pathname);
  if (here === undefined || isHome(here.section)) return HOME_PATH;
  if (pins.includes(here.page.path)) return here.page.path;
  return here.section.pages.find((page) => pins.includes(page.path))?.path ?? HOME_PATH;
}

/** The recent pages from a stored value: known pages but Home, no repeats, at most MAX_RECENT. */
export function recentPages(stored: unknown): string[] {
  const known = strings(stored).filter((path) => {
    const page = pageAt(path);
    return page !== undefined && isPinnablePage(page);
  });
  return [...new Set(known)].slice(0, MAX_RECENT);
}

/** The recent pages after a visit to `pathname`: its page first (a recipe is Library), Home never. */
export function rememberPage(stored: unknown, pathname: string): string[] {
  const previous = recentPages(stored);
  const here = locate(pathname);
  if (here === undefined || isHome(here.section)) return previous;
  return [here.page.path, ...previous.filter((path) => path !== here.page.path)].slice(0, MAX_RECENT);
}

export interface PageGroup {
  /** The section's label, unless its one page says the same. */
  titleKey?: NavKey;
  pages: SectionPage[];
}

/**
 * Every page but Home's, grouped by section, for Home's Everything. A section
 * whose one page has the section's own label needs no heading, and such
 * sections share a group with the untitled ones beside them.
 */
export function homeGroups(): PageGroup[] {
  const groups: PageGroup[] = [];
  for (const section of SECTIONS) {
    if (isHome(section)) continue;
    const titled = !(section.pages.length === 1 && section.pages[0].labelKey === section.labelKey);
    const last = groups.at(-1);
    if (!titled && last !== undefined && last.titleKey === undefined) last.pages.push(...section.pages);
    else groups.push(titled ? { titleKey: section.labelKey, pages: [...section.pages] } : { pages: [...section.pages] });
  }
  return groups;
}
```

- [ ] **Step 5: Run the section tests**

Run: `npx vitest run src/app/sections.test.ts`
Expected: PASS (every test). `Nav.tsx` does not compile yet; the next steps fix that.

- [ ] **Step 6: Write the failing tests for the preferences**

Create `src/app/navPrefs.test.tsx`:

```tsx
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { SessionContext } from '../auth/session';
import type { Session } from '../auth/session';
import { createLocalStore, readPreference } from '../data/local/localStore';
import type { Member } from '../domain/types';
import { usePins, useRememberPage } from './navPrefs';
import { PAGE_PINS_PREFERENCE, RECENT_PREFERENCE } from './sections';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alex: Member = { id: 'm-alex', familyId: 'f-test', name: 'Alex', color: '#4f8ef7', createdAt: '', updatedAt: '' };
const session: Session = { store: createLocalStore('f-test'), me: alex, members: [alex], signOut: async () => {} };

let unmount: (() => void) | null = null;

async function render(node: JSX.Element, path = '/'): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <SessionContext.Provider value={session}>
        <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          {node}
        </MemoryRouter>
      </SessionContext.Provider>,
    );
  });
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}

async function click(element: Element | null | undefined): Promise<void> {
  if (element === null || element === undefined) throw new Error('nothing to click');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

afterEach(() => {
  unmount?.();
  unmount = null;
  localStorage.clear();
});

/** Records the router's path as the shell does, with links to move around. */
function Recorder(): JSX.Element {
  const { pathname } = useLocation();
  useRememberPage(pathname);
  return (
    <>
      <Link to="/lists">lists</Link>
      <Link to="/recipe/abc/cook">recipe</Link>
      <Link to="/">home</Link>
    </>
  );
}

describe('useRememberPage', () => {
  it('records each page visited, a recipe as Library, and never Home', async () => {
    const host = await render(<Recorder />, '/board');
    expect(readPreference('f-test', RECENT_PREFERENCE)).toEqual(['/board']);
    await click(host.querySelector('a[href="/lists"]'));
    await click(host.querySelector('a[href="/recipe/abc/cook"]'));
    await click(host.querySelector('a[href="/"]'));
    expect(readPreference('f-test', RECENT_PREFERENCE)).toEqual(['/library', '/lists', '/board']);
  });
});

/** Shows the pins; a press unpins Lists. */
function Pins({ name }: { name: string }): JSX.Element {
  const [pins, save] = usePins();
  return (
    <button type="button" data-testid={name} onClick={() => save(pins.filter((pin) => pin !== '/lists'))}>
      {pins.join(' ')}
    </button>
  );
}

describe('usePins', () => {
  it('shows a pin saved in one place everywhere at once, and keeps it', async () => {
    const host = await render(
      <>
        <Pins name="bar" />
        <Pins name="home" />
      </>,
    );
    expect(host.querySelector('[data-testid="bar"]')?.textContent).toBe('/board /lists /library /shows');
    await click(host.querySelector('[data-testid="home"]'));
    expect(host.querySelector('[data-testid="bar"]')?.textContent).toBe('/board /library /shows');
    expect(readPreference('f-test', PAGE_PINS_PREFERENCE)).toEqual(['/board', '/library', '/shows']);
  });
});
```

- [ ] **Step 7: Run it to see it fail**

Run: `npx vitest run src/app/navPrefs.test.tsx`
Expected: FAIL: `./navPrefs` cannot be resolved.

- [ ] **Step 8: Create `src/app/navPrefs.ts`**

```ts
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSession } from '../auth/session';
import { readPreference, writePreference } from '../data/local/localStore';
import { PAGE_PINS_PREFERENCE, PINS_PREFERENCE, RECENT_PREFERENCE, recentPages, rememberPage, resolvePins } from './sections';

/**
 * This device's navigation preferences, per family: the pinned pages and the
 * recent ones. The bar and Home's Edit bar are on screen together, so a pin
 * saved in one must show in the other at once: every usePins() re-reads the
 * preference after any save, rather than keeping its own copy in state.
 */

let saves = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The pinned pages, in list order, and a way to save new ones. */
export function usePins(): [string[], (pins: string[]) => void] {
  const { store } = useSession();
  // Re-renders after any save; the pins themselves are read below.
  useSyncExternalStore(subscribe, () => saves);
  const pins = resolvePins(readPreference(store.familyId, PAGE_PINS_PREFERENCE), readPreference(store.familyId, PINS_PREFERENCE));
  const save = (next: string[]): void => {
    writePreference(store.familyId, PAGE_PINS_PREFERENCE, next);
    saves += 1;
    for (const listener of listeners) listener();
  };
  return [pins, save];
}

/** This device's recent pages, as they were when the caller mounted. */
export function useRecentPages(): string[] {
  const { store } = useSession();
  const [recent] = useState(() => recentPages(readPreference(store.familyId, RECENT_PREFERENCE)));
  return recent;
}

/** Records each page visited, for Home's Recently. */
export function useRememberPage(pathname: string): void {
  const { store } = useSession();
  useEffect(() => {
    writePreference(store.familyId, RECENT_PREFERENCE, rememberPage(readPreference(store.familyId, RECENT_PREFERENCE), pathname));
  }, [store.familyId, pathname]);
}
```

- [ ] **Step 9: Run the preference tests**

Run: `npx vitest run src/app/navPrefs.test.tsx`
Expected: PASS.

- [ ] **Step 10: Write the failing tests for the nav**

Replace the whole of `src/app/Nav.test.tsx` with:

```tsx
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../auth/session';
import type { Session } from '../auth/session';
import { ThemeProvider } from '../components/theme/theme';
import { createLocalStore, writePreference } from '../data/local/localStore';
import type { Member } from '../domain/types';
import { KitchenProvider } from '../features/larder/KitchenContext';
import { LocaleProvider, i18n } from '../i18n';
import { PagePills, Sidebar, TabBar } from './Nav';
import { PAGE_PINS_PREFERENCE, PINS_PREFERENCE } from './sections';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The pages warmed, in order: what warm.ts would have started loading. */
const warmed = vi.hoisted((): string[] => []);
vi.mock('./warm', () => ({ warmPage: (path: string) => warmed.push(path) }));

const alex: Member = { id: 'm-alex', familyId: 'f-test', name: 'Alex', color: '#4f8ef7', createdAt: '', updatedAt: '' };

function session(): Session {
  return { store: createLocalStore('f-test'), me: alex, members: [alex], signOut: async () => {} };
}

/** Shows the router's path, so a test can see where a click went. */
function Where(): JSX.Element {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

let unmount: (() => void) | null = null;

async function render(node: ReactNode, path: string): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <ThemeProvider>
          <SessionContext.Provider value={session()}>
            <KitchenProvider>
              <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                {node}
                <Where />
              </MemoryRouter>
            </KitchenProvider>
          </SessionContext.Provider>
        </ThemeProvider>
      </LocaleProvider>,
    );
  });
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}

/** The link whose visible text is `label`. */
function link(host: HTMLElement, label: string): HTMLAnchorElement | undefined {
  return [...host.querySelectorAll('a')].find((a) => a.textContent?.trim().startsWith(label));
}

function bar(host: HTMLElement): HTMLElement {
  return host.querySelector(`nav[aria-label="${i18n.t('nav.main')}"]`) as HTMLElement;
}

/** The bar's tabs, by their visible label. */
function tabs(host: HTMLElement): (string | null)[] {
  return [...bar(host).querySelectorAll('a')].map((a) => a.textContent);
}

/** The label of the tab marked current. */
function lit(host: HTMLElement): string | null | undefined {
  return [...bar(host).querySelectorAll('a')].find((a) => a.getAttribute('aria-current') === 'true')?.textContent;
}

beforeAll(() => {
  window.matchMedia ??= (query: string) =>
    ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
});

afterEach(() => {
  unmount?.();
  unmount = null;
  localStorage.clear();
  warmed.length = 0;
});

describe('the sidebar', () => {
  it("lists every section, and the current section's pages", async () => {
    const host = await render(<Sidebar />, '/profile');
    for (const key of ['nav.homePage', 'nav.board', 'nav.lists', 'nav.larder', 'nav.library', 'nav.search', 'nav.diet', 'nav.activities', 'nav.addresses', 'nav.family', 'nav.settings'] as const) {
      expect(link(host, i18n.t(key)), key).toBeDefined();
    }
    expect(link(host, i18n.t('nav.diet'))?.getAttribute('aria-current')).toBe('page');
    // The section header is not the page.
    expect(link(host, i18n.t('nav.larder'))?.getAttribute('aria-current')).toBeNull();
  });

  it('puts Home first, and Family and Settings at the foot', async () => {
    const host = await render(<Sidebar />, '/lists');
    const [main, foot] = [...host.querySelectorAll('nav > ul')];
    expect(main?.querySelector('a')?.textContent).toBe(i18n.t('nav.homePage'));
    expect(main?.querySelector('a')?.getAttribute('href')).toBe('/');
    expect([...(foot?.querySelectorAll('a') ?? [])].map((a) => a.textContent)).toEqual([i18n.t('nav.family'), i18n.t('nav.settings')]);
  });

  it('lights Home on /', async () => {
    const host = await render(<Sidebar />, '/');
    expect(link(host, i18n.t('nav.homePage'))?.getAttribute('aria-current')).toBe('page');
  });

  it("folds sections you're not in", async () => {
    const host = await render(<Sidebar />, '/board');
    // The board has two pages, so it opens like the Larder: its header (not the page), then Board and History.
    const board = [...host.querySelectorAll('a')].filter((a) => a.textContent?.trim().startsWith(i18n.t('nav.board')));
    expect(board.map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page']);
    expect(board.map((a) => a.getAttribute('href'))).toEqual(['/board', '/board']);
    expect(link(host, i18n.t('nav.history'))?.getAttribute('href')).toBe('/history');
    expect(link(host, i18n.t('nav.history'))?.getAttribute('aria-current')).toBeNull();
    expect(link(host, i18n.t('nav.larder'))?.getAttribute('href')).toBe('/library');
    expect(link(host, i18n.t('nav.diet'))).toBeUndefined();
  });

  it('counts recipe pages as Library', async () => {
    const host = await render(<Sidebar />, '/recipe/abc');
    expect(link(host, i18n.t('nav.library'))?.getAttribute('aria-current')).toBe('page');
  });

  it('shows the diet rules only in the Larder', async () => {
    const inLarder = await render(<Sidebar />, '/library');
    expect(inLarder.textContent).toContain(i18n.t('nav.editDiet'));
    unmount?.();
    const onBoard = await render(<Sidebar />, '/board');
    expect(onBoard.textContent).not.toContain(i18n.t('nav.editDiet'));
  });
});

describe('the tab bar', () => {
  it('shows Home and the default pins, with no More', async () => {
    const host = await render(<TabBar />, '/');
    expect(tabs(host)).toEqual([i18n.t('nav.homePage'), i18n.t('nav.board'), i18n.t('nav.lists'), i18n.t('nav.library'), i18n.t('nav.shows')]);
    expect(bar(host).querySelector('button')).toBeNull();
    expect(lit(host)).toBe(i18n.t('nav.homePage'));
    expect(link(bar(host), i18n.t('nav.board'))?.getAttribute('href')).toBe('/board');
  });

  it('lights the pinned page, or a pinned page of its section', async () => {
    let host = await render(<TabBar />, '/recipe/abc');
    expect(lit(host)).toBe(i18n.t('nav.library'));
    unmount?.();
    host = await render(<TabBar />, '/search');
    expect(lit(host)).toBe(i18n.t('nav.library'));
    unmount?.();
    host = await render(<TabBar />, '/history');
    expect(lit(host)).toBe(i18n.t('nav.board'));
  });

  it('lights Home on a page with nothing of its section in the bar', async () => {
    const host = await render(<TabBar />, '/addresses');
    expect(lit(host)).toBe(i18n.t('nav.homePage'));
  });

  it('shows the pages saved for this device, in list order', async () => {
    writePreference('f-test', PAGE_PINS_PREFERENCE, ['/addresses', '/lists']);
    const host = await render(<TabBar />, '/addresses');
    expect(tabs(host)).toEqual([i18n.t('nav.homePage'), i18n.t('nav.lists'), i18n.t('nav.addresses')]);
    expect(lit(host)).toBe(i18n.t('nav.addresses'));
  });

  it('keeps the sections a device pinned before pages could be', async () => {
    writePreference('f-test', PINS_PREFERENCE, ['board', 'larder']);
    const host = await render(<TabBar />, '/');
    expect(tabs(host)).toEqual([i18n.t('nav.homePage'), i18n.t('nav.board'), i18n.t('nav.library')]);
  });

  it('is just Home when everything is unpinned', async () => {
    writePreference('f-test', PAGE_PINS_PREFERENCE, []);
    const host = await render(<TabBar />, '/board');
    expect(tabs(host)).toEqual([i18n.t('nav.homePage')]);
    expect(lit(host)).toBe(i18n.t('nav.homePage'));
  });
});

describe('the page pills', () => {
  it("show a section's pages, with the current one marked", async () => {
    const host = await render(<PagePills />, '/search');
    const pills = host.querySelector(`nav[aria-label="${i18n.t('nav.sectionPages', { section: i18n.t('nav.larder') })}"]`);
    expect([...(pills?.querySelectorAll('a') ?? [])].map((a) => a.textContent)).toEqual([
      i18n.t('nav.library'),
      i18n.t('nav.search'),
      i18n.t('nav.diet'),
    ]);
    expect(link(pills as HTMLElement, i18n.t('nav.search'))?.getAttribute('aria-current')).toBe('page');
  });

  it("lists the board's pages, with History lit on /history", async () => {
    const host = await render(<PagePills />, '/history');
    const pills = host.querySelector(`nav[aria-label="${i18n.t('nav.sectionPages', { section: i18n.t('nav.board') })}"]`);
    expect([...(pills?.querySelectorAll('a') ?? [])].map((a) => a.textContent)).toEqual([i18n.t('nav.board'), i18n.t('nav.history')]);
    expect(link(pills as HTMLElement, i18n.t('nav.history'))?.getAttribute('aria-current')).toBe('page');
  });

  it('stay away from sections with one page', async () => {
    let host = await render(<PagePills />, '/lists');
    expect(host.querySelector('nav')).toBeNull();
    unmount?.();
    host = await render(<PagePills />, '/addresses');
    expect(host.querySelector('nav')).toBeNull();
  });
});

describe('warming a page', () => {
  /** Dispatches a DOM event on `element` inside act(), as the browser would. */
  async function fire(element: Element | undefined, event: Event): Promise<void> {
    if (element === undefined) throw new Error('no element');
    await act(async () => {
      element.dispatchEvent(event);
    });
  }

  it('starts on a pointer over a sidebar link, a press on it, or focus', async () => {
    const host = await render(<Sidebar />, '/');
    const activities = link(host, i18n.t('nav.activities'));
    await fire(activities, new PointerEvent('pointerover', { bubbles: true }));
    expect(warmed).toEqual(['/shows']);
    await fire(activities, new PointerEvent('pointerdown', { bubbles: true }));
    await act(async () => activities?.focus());
    expect(warmed).toEqual(['/shows', '/shows', '/shows']);
    // A section's own pages warm too, by their own path.
    await fire(link(host, i18n.t('nav.larder')), new PointerEvent('pointerover', { bubbles: true }));
    expect(warmed.at(-1)).toBe('/library');
  });

  it('starts on a press in the tab bar', async () => {
    const host = await render(<TabBar />, '/');
    await fire(link(bar(host), i18n.t('nav.shows')), new PointerEvent('pointerdown', { bubbles: true }));
    expect(warmed).toEqual(['/shows']);
  });

  it('does not start on its own', async () => {
    await render(<Sidebar />, '/');
    await render(<TabBar />, '/shows');
    expect(warmed).toEqual([]);
  });
});
```

- [ ] **Step 11: Run it to see it fail**

Run: `npx vitest run src/app/Nav.test.tsx`
Expected: FAIL. `Nav.tsx` still imports `isPinnable` and `PINS_PREFERENCE`-era code; tabs still show sections and More.

- [ ] **Step 12: Rewrite `src/app/Nav.tsx`**

Replace the whole file with:

```tsx
import { Link, useLocation } from 'react-router-dom';
import { Leaf } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../auth/session';
import { Brand } from '../components/Brand';
import { ThemeToggle } from '../components/theme/ThemeToggle';
import { ForwardChevron, Tag, cx } from '../components/ui';
import { useCollection } from '../data/useCollection';
import { useKitchen } from '../features/larder/KitchenContext';
import { ruleLabels } from '../features/larder/labels';
import { formatNumber } from '../i18n';
import { usePins } from './navPrefs';
import { HOME_PATH, SECTIONS, litTab, locate, pageAt } from './sections';
import type { Section, SectionPage } from './sections';
import s from './Shell.module.css';
import { warmPage } from './warm';

/**
 * The sidebar on desktop and the phone's bar, both drawn from SECTIONS
 * (sections.ts). Links are plain <Link>s with aria-current set here: NavLink
 * would also mark a section header as the current page.
 *
 * Every link warms its page (warm.ts) when a pointer comes over it, presses
 * it, or focus reaches it: on a phone the press comes a moment before the
 * click, and with a mouse the hover longer still.
 */

type Here = ReturnType<typeof locate>;

type WarmProps = Pick<JSX.IntrinsicElements['a'], 'onPointerEnter' | 'onPointerDown' | 'onFocus'>;

/** Handlers for a link that start loading its page as someone heads for it. Home's links use them too. */
export function useWarm(): (path: string) => WarmProps {
  const { store } = useSession();
  return (path) => {
    const warm = (): void => warmPage(path, store);
    return { onPointerEnter: warm, onPointerDown: warm, onFocus: warm };
  };
}

/** Live counts by page path, beside pages in the sidebar. */
function useSectionCounts(): Record<string, number> {
  const { store } = useSession();
  const tasks = useCollection(store.tasks);
  const kitchen = useKitchen();
  return {
    '/board': tasks.filter((task) => !task.done).length,
    '/lists': kitchen.listItems.filter((item) => !item.checked).length,
    '/library': kitchen.recipes.length,
  };
}

function Count({ value }: { value: number | undefined }): JSX.Element | null {
  if (value === undefined || value === 0) return null;
  return <span className={cx(s.navCount, 'tabular')}>{formatNumber(value)}</span>;
}

/** The rules that filter every search, as one link to the profile. */
function DietCard(): JSX.Element {
  const { t } = useTranslation();
  const { profile } = useKitchen();
  const rules = ruleLabels(t, profile);
  return (
    // The words that name the block and the link stay for screen readers.
    <Link to="/profile" className={s.dietCard}>
      <Leaf size={18} strokeWidth={2} aria-hidden className={s.dietIcon} />
      <span className="visually-hidden">{t('nav.filtering')}</span>
      {rules.length === 0 ? (
        <span className={s.dietNone}>{t('nav.noRules')}</span>
      ) : (
        <span className={s.dietChips}>
          {rules.map((rule) => (
            <Tag key={rule}>
              <bdi>{rule}</bdi>
            </Tag>
          ))}
        </span>
      )}
      <span className="visually-hidden">{t('nav.editDiet')}</span>
      <ForwardChevron size={18} strokeWidth={2} aria-hidden className={s.dietChevron} />
    </Link>
  );
}

/** One section: a single line, or a header that opens to its pages while you're in it. */
function SidebarSection({ section, here, counts }: { section: Section; here: Here; counts: Record<string, number> }): JSX.Element {
  const { t } = useTranslation();
  const warm = useWarm();
  const open = here?.section === section;
  const single = section.pages.length === 1;
  const first = section.pages[0];
  const current = open && single;
  return (
    <li>
      <Link to={first.path} className={cx(s.navItem, current && s.navActive, open && !single && s.navOpen)} aria-current={current ? 'page' : undefined} {...warm(first.path)}>
        <section.icon size={20} strokeWidth={2} aria-hidden />
        <span className={s.navLabel}>{t(section.labelKey)}</span>
        {single && <Count value={counts[first.path]} />}
      </Link>
      {open && !single && (
        <ul className={s.subNav}>
          {section.pages.map((page: SectionPage) => {
            const active = here?.page === page;
            return (
              <li key={page.path}>
                <Link to={page.path} className={cx(s.navItem, s.subItem, active && s.navActive)} aria-current={active ? 'page' : undefined} {...warm(page.path)}>
                  <page.icon size={18} strokeWidth={2} aria-hidden />
                  <span className={s.navLabel}>{t(page.labelKey)}</span>
                  <Count value={counts[page.path]} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {open && section.id === 'larder' && <DietCard />}
    </li>
  );
}

export function Sidebar(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const here = locate(pathname);
  const counts = useSectionCounts();
  return (
    <aside className={s.sidebar}>
      <Brand />
      <nav aria-label={t('nav.main')} className={s.sideNav}>
        <ul className={s.nav}>
          {SECTIONS.filter((section) => section.place !== 'foot').map((section) => (
            <SidebarSection key={section.id} section={section} here={here} counts={counts} />
          ))}
        </ul>
        {/* Family and Settings sit at the foot, above the theme. */}
        <ul className={cx(s.nav, s.navFoot)}>
          {SECTIONS.filter((section) => section.place === 'foot').map((section) => (
            <SidebarSection key={section.id} section={section} here={here} counts={counts} />
          ))}
        </ul>
      </nav>
      <ThemeToggle compact className={s.theme} />
    </aside>
  );
}

/** The phone's bar: Home, then this person's pinned pages in list order. Home's Everything edits the pins. */
export function TabBar(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const warm = useWarm();
  const [pins] = usePins();
  const lit = litTab(pins, pathname);
  const tabs = [HOME_PATH, ...pins].map((path) => pageAt(path)).filter((page): page is SectionPage => page !== undefined);

  return (
    <nav className={s.tabbar} aria-label={t('nav.main')}>
      {tabs.map((page) => {
        const active = page.path === lit;
        return (
          <Link key={page.path} to={page.path} className={cx(s.tab, active && s.tabActive)} aria-current={active ? 'true' : undefined} {...warm(page.path)}>
            <span className={s.tabIcon}>
              <page.icon size={22} strokeWidth={2} aria-hidden />
            </span>
            <span className={s.tabLabel}>{t(page.labelKey)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** On phones, a section's pages as pills at the top of the page. The sidebar lists them on desktop. */
export function PagePills(): JSX.Element | null {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const here = locate(pathname);
  if (here === undefined || here.section.pages.length < 2) return null;
  return (
    <nav className={s.pills} aria-label={t('nav.sectionPages', { section: t(here.section.labelKey) })}>
      {here.section.pages.map((page) => {
        const active = here.page === page;
        return (
          <Link key={page.path} to={page.path} className={cx(s.pill, active && s.pillOn)} aria-current={active ? 'page' : undefined}>
            {t(page.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 13: Record pages in the shell, and drop the More styles**

In `src/app/Shell.tsx`:
- after `import { PagePills, Sidebar, TabBar } from './Nav';` add `import { useRememberPage } from './navPrefs';`
- replace

```tsx
  const { pathname } = useLocation();
  const cooking = /^\/recipe\/[^/]+\/cook/.test(pathname);
```

with

```tsx
  const { pathname } = useLocation();
  // Home lists the pages visited last.
  useRememberPage(pathname);
  const cooking = /^\/recipe\/[^/]+\/cook/.test(pathname);
```

In `src/app/Shell.module.css`, delete:
- the comment `/* The More tab is a <button>; it looks like the links beside it. */` and the `.tabButton { ... }` rule under it;
- the whole block from `/* ---------------------------------------------------------- more sheet -- */` down to, but not including, `/* ------------------------------------------------------------ desktop -- */` (the rules `.moreHead`, `.moreStatus`, `.moreGrid`, `.moreTile`, `.moreTile svg`, `.moreTileOn`, `.moreTileOn svg`, `.moreTileFixed`, `.morePin`).

Then check nothing else used them:

```bash
grep -rn "tabButton\|moreHead\|moreStatus\|moreGrid\|moreTile\|morePin\|isPinnable(\|nav\.more\|nav\.keepOne\|nav\.notPinnable" src scripts
```

Expected: no output.

- [ ] **Step 14: Run the app's tests, the locale tests and the types**

```bash
npx vitest run src/app src/i18n
npx tsc --noEmit
```

Expected: all PASS; tsc prints nothing.

- [ ] **Step 15: Commit**

```bash
git add src/app/sections.ts src/app/sections.test.ts src/app/navPrefs.ts src/app/navPrefs.test.tsx src/app/Nav.tsx src/app/Nav.test.tsx src/app/Shell.tsx src/app/Shell.module.css src/i18n/locales/en.json src/i18n/locales/he.json
git commit -m "$(cat <<'EOF'
Nav: Home and pinned pages in the bar

The bar is Home plus up to four pinned pages, with no More. The sidebar
lists Home first and Family and Settings at the foot. sections.ts gains
the Home, Addresses and Settings sections, page pins (read from the old
section pins on devices that never saved page pins), the lit tab, recent
pages and Home's groups.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Addresses becomes a folder of its own

**Files:**
- Move: `src/features/family/addresses/` → `src/features/addresses/` (every file, README and tests included)
- Modify: `src/app/AppRoutes.tsx`, `src/features/family/README.md`, `src/domain/README.md`, `server/places/README.md`

**Interfaces:**
- Consumes: nothing new.
- Produces: `src/features/addresses/AddressesPage.tsx` exporting `AddressesPage`, as before.

- [ ] **Step 1: Move the folder**

```bash
cd "C:/Users/Mercury/Claude Projects/Nestead/.worktrees/home-hub"
git mv src/features/family/addresses src/features/addresses
ls src/features/addresses
```

Expected: the same files as before (`AddressesPage.tsx`, `AddressForm.tsx`, `StreetSuggestions.tsx`, `addressSearch.ts`, `NavigateButton.tsx`, `actions.ts`, `Addresses.module.css`, `AddressesPage.test.tsx`, `README.md`).

- [ ] **Step 2: Run its tests to see them fail**

Run: `npx vitest run src/features/addresses`
Expected: FAIL: imports such as `'../../../auth/session'` no longer resolve from one folder higher up.

- [ ] **Step 3: Shorten every relative path in the folder by one level**

The folder is one level less deep, so each path that starts `../../../` loses one `../` (`../../../../server/places` becomes `../../../server/places`). The pattern only matches a `../../../` not preceded by a dot, so each path changes once:

```bash
sed -i 's#\(^\|[^.]\)\.\./\.\./\.\./#\1../../#g' src/features/addresses/*.ts src/features/addresses/*.tsx src/features/addresses/README.md
grep -rn "\.\./\.\./\.\./" src/features/addresses
grep -n "vi.mock(" src/features/addresses/*.tsx
```

Expected: the first grep shows only `../../../server/...` paths (the server folder is three levels up now); the second shows only `./` mocks, if any.

- [ ] **Step 4: Point the route and the docs at the new folder**

In `src/app/AppRoutes.tsx` replace `import('../features/family/addresses/AddressesPage')` with `import('../features/addresses/AddressesPage')`.

In `src/domain/README.md` replace `../features/family/addresses/` with `../features/addresses/`.

In `server/places/README.md` replace each of the three `src/features/family/addresses/` with `src/features/addresses/`.

In `src/features/addresses/README.md` (after the sed above):
- replace `The family's address book (`/addresses`), the Family section's second page:` with `The family's address book (`/addresses`), a section of its own:`;
- replace `` `../../app/sections.ts` (Family's second page) `` with `` `../../app/sections.ts` (a section of its own) ``.

```bash
grep -n "Family" src/features/addresses/README.md
```

Expected: no output.

In `src/features/family/README.md`:
- in the first paragraph, delete `; and the family's address book (`/addresses`, in [`addresses/`](addresses/README.md))`;
- delete the Files row `| `addresses/` | The Addresses page: see [its README](addresses/README.md). |`;
- in Connections, replace `for both pages.` with `for this page. The address book is its own section now ([`../addresses/`](../addresses/README.md)).`

(Task 3 rewrites the rest of this README.)

- [ ] **Step 5: Check nothing still names the old folder**

```bash
grep -rn "family/addresses" src server functions docs/*.md README.md CLAUDE.md
```

Expected: no output.

- [ ] **Step 6: Run the tests and the types**

```bash
npx vitest run src/features/addresses src/app src/i18n
npx tsc --noEmit
```

Expected: all PASS (`literals.test.ts` skips no `addresses/` path, so its checks are unchanged); tsc prints nothing.

- [ ] **Step 7: Commit**

```bash
git add src/features/addresses src/features/family src/app/AppRoutes.tsx src/domain/README.md server/places/README.md
git status --short
git commit -m "$(cat <<'EOF'
Addresses: a folder of its own

The address book moves out of Family to src/features/addresses/, unchanged
apart from its relative paths.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

`git status --short` before the commit should show the renames as `R` and nothing unexpected staged.

---

### Task 3: Settings page, and Family keeps the invite and the members

**Files:**
- Create: `src/features/settings/SettingsPage.tsx`, `src/features/settings/SettingsPage.module.css`, `src/features/settings/SettingsPage.test.tsx`, `src/features/settings/README.md`
- Move: `src/features/family/AiCard.tsx` → `src/features/settings/AiCard.tsx`
- Modify: `src/features/family/FamilyPage.tsx`, `FamilyPage.module.css`, `FamilyPage.test.tsx`, `README.md`; `src/app/AppRoutes.tsx`; `src/i18n/locales/en.json`, `he.json`; `src/ai/README.md`; `src/i18n/README.md`

**Interfaces:**
- Consumes: `useSession()` (`signOut`, `ai`), `useLocale()`, `LOCALES`, `ThemeToggle`, `SelectButton`, `Button`, `SignOutIcon` (`src/components/ui`), `PageHeader`.
- Produces: `SettingsPage` (named export) at `/settings`; locale keys `settings.title`, `settings.device`, `settings.ai.*` (every former `family.ai.*` key, unchanged below `ai`); `family.title` = "Family".

- [ ] **Step 1: Move the strings**

Write this script to `C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/move-settings-strings.cjs` with the Write tool (it holds Hebrew, which the Write tool keeps intact and a shell argument may not):

```js
// Moves family.device and family.ai into a new top-level settings block, after family,
// and renames the Family page. Run from anywhere: node move-settings-strings.cjs <worktree>.
const fs = require('fs');
const path = require('path');

const root = process.argv[2];
const titles = {
  en: { family: 'Family', settings: 'Settings' },
  he: { family: 'משפחה', settings: 'הגדרות' },
};

for (const code of ['en', 'he']) {
  const file = path.join(root, 'src/i18n/locales', `${code}.json`);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (json.settings !== undefined) throw new Error(`${code}: a settings block already exists`);
  const { device, ai, ...family } = json.family;
  if (device === undefined || ai === undefined) throw new Error(`${code}: family.device or family.ai is missing`);
  family.title = titles[code].family;
  const out = {};
  for (const [key, value] of Object.entries(json)) {
    out[key] = key === 'family' ? family : value;
    if (key === 'family') out.settings = { title: titles[code].settings, device, ai };
  }
  fs.writeFileSync(file, JSON.stringify(out, null, 2).replace(/\n/g, '\r\n') + '\r\n');
}
```

Run it and look at the result:

```bash
node "C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/move-settings-strings.cjs" "C:/Users/Mercury/Claude Projects/Nestead/.worktrees/home-hub"
git diff --stat src/i18n/locales
grep -n "\"settings\": {" -A 3 src/i18n/locales/en.json src/i18n/locales/he.json
```

Expected: both files changed; each has a `"settings": {` block with `"title"` and `"device"` first. The diff only moves lines (the JSON round trip leaves every other line as it was).

- [ ] **Step 2: Write the Settings tests (header), then carry the AI card's tests over**

Create `src/features/settings/SettingsPage.test.tsx` with this content:

```tsx
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../auth/session';
import type { Session } from '../../auth/session';
import { ThemeProvider } from '../../components/theme/theme';
import { createLocalStore } from '../../data/local/localStore';
import type { AiStatus, Member } from '../../domain/types';
import { LocaleProvider, formatDate, i18n } from '../../i18n';
import { SettingsPage } from './SettingsPage';

/*
 * The AI card's family key and status come from a signed-in session, which
 * the demo backend never has, so the page is rendered here with that shape.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alex: Member = { id: 'm-alex', familyId: 'f-test', name: 'Alex', color: '#4f8ef7', createdAt: '', updatedAt: '' };
const sam: Member = { id: 'm-sam', familyId: 'f-test', name: 'Sam', color: '#e8734a', createdAt: '', updatedAt: '' };

function signedIn(members: Member[]): Session {
  return {
    store: createLocalStore('f-test'),
    me: alex,
    members,
    signOut: async () => {},
    family: { id: 'f-test', name: 'The Okafors', joinCode: 'K7Q2MX' },
    rotateJoinCode: async () => {},
    refreshFamily: async () => {},
  };
}

type FamilyAi = NonNullable<Session['ai']>;

/** A signed-in session whose AI settings answer with `status` and record what changes in `calls`. */
function withAi(status: AiStatus, calls: string[] = [], ai: Partial<FamilyAi> = {}): Session {
  return {
    ...signedIn([alex, sam]),
    ai: {
      token: async () => 'tok',
      status: async () => status,
      clearKey: async () => {
        calls.push('clear');
      },
      setModel: async (model) => {
        calls.push(`model:${model}`);
      },
      ...ai,
    },
  };
}

/** The demo backend's shape: no family, no rotating a code, no AI. */
function demo(): Session {
  return { store: createLocalStore('f-test'), me: alex, members: [alex, sam], signOut: async () => {} };
}

let unmount: (() => void) | null = null;

async function render(node: ReactNode, session: Session): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <ThemeProvider>
          <SessionContext.Provider value={session}>
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{node}</MemoryRouter>
          </SessionContext.Provider>
        </ThemeProvider>
      </LocaleProvider>,
    );
  });
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}

beforeAll(() => {
  window.matchMedia ??= (query: string) =>
    ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  // jsdom has no modal dialogs; the Sheet opens and closes its <dialog> with these.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  unmount?.();
  unmount = null;
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('the settings page', () => {
  it('is titled Settings, with theme and language together under this device', async () => {
    const page = await render(<SettingsPage />, signedIn([alex, sam]));
    expect(page.querySelector('h1')?.textContent).toBe(i18n.t('settings.title'));
    const device = page.querySelector('[aria-labelledby="device-title"]');
    expect(device?.querySelector('h2')?.textContent).toBe(i18n.t('settings.device'));
    expect(device?.querySelector(`[aria-label="${i18n.t('theme.label')}"]`)).not.toBeNull();
    expect(device?.textContent).toContain(i18n.t('locale.title'));
  });

  it('has the AI assistant card', async () => {
    const page = await render(<SettingsPage />, demo());
    expect(page.querySelector('[aria-labelledby="ai-title"]')).not.toBeNull();
  });

  it('signs out with one press, without asking first', async () => {
    const signOut = vi.fn(async () => {});
    const page = await render(<SettingsPage />, { ...signedIn([alex, sam]), signOut });
    const button = [...page.querySelectorAll('button')].find((b) => b.textContent === i18n.t('common.signOut'));
    await act(async () => button?.click());
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(document.querySelector('dialog[open]')).toBeNull();
  });
});
```

Then append the AI card's tests from the current `FamilyPage.test.tsx`, everything from the comment `/* The AI assistant card: the free reads…` to the end of the file, with `<FamilyPage />` changed to `<SettingsPage />` and `family.ai.` changed to `settings.ai.`. Write this script to `C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/carry-ai-tests.cjs`:

```js
// Appends the AI card's tests from FamilyPage.test.tsx to SettingsPage.test.tsx.
const fs = require('fs');
const path = require('path');

const root = process.argv[2];
const from = path.join(root, 'src/features/family/FamilyPage.test.tsx');
const to = path.join(root, 'src/features/settings/SettingsPage.test.tsx');
const old = fs.readFileSync(from, 'utf8').replace(/\r\n/g, '\n');
const start = old.indexOf('/* The AI assistant card: the free reads');
if (start < 0) throw new Error('the AI section was not found in FamilyPage.test.tsx');
const ai = old.slice(start).replace(/<FamilyPage \/>/g, '<SettingsPage />').replace(/family\.ai\./g, 'settings.ai.');
const head = fs.readFileSync(to, 'utf8').replace(/\r\n/g, '\n');
fs.writeFileSync(to, `${head.trimEnd()}\n\n${ai}`.replace(/\n/g, '\r\n'));
```

```bash
node "C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/carry-ai-tests.cjs" "C:/Users/Mercury/Claude Projects/Nestead/.worktrees/home-hub"
grep -c "FamilyPage\|family\.ai\|family\.device" src/features/settings/SettingsPage.test.tsx
grep -c "^describe(" src/features/settings/SettingsPage.test.tsx
```

Expected: `0`, then `6`: the new `the settings page`, plus the five carried over (`the AI assistant card`, `saving the family key`, `removing the family key`, `choosing the model`, `when the status is not known`).

- [ ] **Step 3: Rewrite the Family tests**

Replace the whole of `src/features/family/FamilyPage.test.tsx` with:

```tsx
import { act } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SessionContext } from '../../auth/session';
import type { Session } from '../../auth/session';
import { ThemeProvider } from '../../components/theme/theme';
import { createLocalStore } from '../../data/local/localStore';
import type { Member } from '../../domain/types';
import { LocaleProvider, i18n } from '../../i18n';
import { BoardPage } from '../board/BoardPage';
import { FamilyPage } from './FamilyPage';

/*
 * The invite copy renders only for a real family, which the demo backend never
 * has, so these pages are rendered here with a signed-in session's shape.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alex: Member = { id: 'm-alex', familyId: 'f-test', name: 'Alex', color: '#4f8ef7', createdAt: '', updatedAt: '' };
const sam: Member = { id: 'm-sam', familyId: 'f-test', name: 'Sam', color: '#e8734a', createdAt: '', updatedAt: '' };

function signedIn(members: Member[]): Session {
  return {
    store: createLocalStore('f-test'),
    me: alex,
    members,
    signOut: async () => {},
    family: { id: 'f-test', name: 'The Okafors', joinCode: 'K7Q2MX' },
    rotateJoinCode: async () => {},
    refreshFamily: async () => {},
  };
}

let unmount: (() => void) | null = null;

async function render(node: ReactNode, session: Session): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <ThemeProvider>
          <SessionContext.Provider value={session}>
            <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{node}</MemoryRouter>
          </SessionContext.Provider>
        </ThemeProvider>
      </LocaleProvider>,
    );
  });
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}

beforeAll(() => {
  window.matchMedia ??= (query: string) =>
    ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  // jsdom has no modal dialogs; the Sheet opens and closes its <dialog> with these.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  unmount?.();
  unmount = null;
  localStorage.clear();
  sessionStorage.clear();
});

describe('the family page with a real family', () => {
  it('shows the link, the code and that the code is not a password', async () => {
    const page = await render(<FamilyPage />, signedIn([alex, sam]));
    const text = page.textContent ?? '';
    expect(text).toContain('The Okafors');
    expect(text).toContain('K7Q2MX');
    expect(text).toContain('/join/K7Q2MX');
    expect(text).toContain(i18n.t('family.invite.howTo'));
    expect(i18n.t('family.invite.howTo')).toMatch(/password/);
    expect(text).toContain(i18n.t('family.invite.orCode'));
    expect([...page.querySelectorAll('button')].map((button) => button.textContent)).toContain(i18n.t('family.invite.newCode'));
  });

  it('is titled Family, with no theme, language or AI card', async () => {
    const page = await render(<FamilyPage />, signedIn([alex, sam]));
    expect(i18n.t('family.title')).toBe('Family');
    expect(page.querySelector('h1')?.textContent).toBe(i18n.t('family.title'));
    expect(page.querySelector('[aria-labelledby="device-title"]')).toBeNull();
    expect(page.querySelector('[aria-labelledby="ai-title"]')).toBeNull();
    expect(page.querySelector(`[aria-label="${i18n.t('theme.label')}"]`)).toBeNull();
  });
});

describe('the board while you are the only member', () => {
  it('offers the code and a way to the invite link', async () => {
    const page = await render(<BoardPage />, signedIn([alex]));
    const invite = page.querySelector('.invite');
    expect(invite?.querySelector('code')?.textContent).toBe('K7Q2MX');
    expect(invite?.querySelector('a')?.getAttribute('href')).toBe('/family');
    // The words are the link itself, not an empty link beside them.
    expect(invite?.querySelector('a')?.textContent).toBe('invite link');
  });

  it('says nothing about inviting once someone has joined', async () => {
    const page = await render(<BoardPage />, signedIn([alex, sam]));
    expect(page.querySelector('.invite')).toBeNull();
  });
});
```

- [ ] **Step 4: Run both to see them fail**

Run: `npx vitest run src/features/settings src/features/family`
Expected: FAIL. `./SettingsPage` does not exist; the Family page still has the device and AI cards and the old title key value.

- [ ] **Step 5: Move the AI card**

```bash
git mv src/features/family/AiCard.tsx src/features/settings/AiCard.tsx
sed -i 's/family\.ai\./settings.ai./g; s#\./FamilyPage\.module\.css#./SettingsPage.module.css#' src/features/settings/AiCard.tsx
grep -n "family\.\|FamilyPage" src/features/settings/AiCard.tsx
```

Expected: no output from the grep.

- [ ] **Step 6: Create `src/features/settings/SettingsPage.module.css`**

```css
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  align-items: start;
  max-width: 960px;
}

.card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--card);
  box-shadow: var(--shadow-card);
}

.cardTitle {
  display: flex;
  justify-content: space-between;
  margin: 0;
  font-size: 19px;
  font-weight: 700;
}

/* Label above its control on phones, beside it where both fit. */
.setting {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}

.settingLabel {
  color: var(--ink-2);
  font-size: 14.5px;
  font-weight: 600;
}

.muted {
  margin: 0;
  color: var(--ink-2);
  font-size: 14.5px;
}

.linkActions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.aiModel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sheetText {
  margin: 0;
  color: var(--ink-2);
}

.error {
  margin: 12px 0 0;
  padding: 10px 14px;
  border: 1px solid var(--warn-line);
  border-radius: 10px;
  background: var(--warn-bg);
  color: var(--warn-ink);
  font-size: 14.5px;
}

.signOut {
  display: flex;
  max-width: 960px;
  margin-top: 24px;
}

@media (min-width: 768px) {
  .setting {
    flex-direction: row;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
  }
}

@media (min-width: 1024px) {
  .layout {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px;
  }
}
```

- [ ] **Step 7: Create `src/features/settings/SettingsPage.tsx`**

```tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { ThemeToggle } from '../../components/theme/ThemeToggle';
import { Button, SelectButton, SignOutIcon } from '../../components/ui';
import { LOCALES, useLocale } from '../../i18n';
import { AiCard } from './AiCard';
import s from './SettingsPage.module.css';

/**
 * This device's theme and language, the family's AI assistant, and signing
 * out. Below 1024px this is the only place to change the theme (the sidebar
 * has the other toggle), and at every width the only place to change the
 * language.
 */
export function SettingsPage(): JSX.Element {
  const { t } = useTranslation();
  const { locale, setLocale } = useLocale();
  const { signOut } = useSession();
  const [leaving, setLeaving] = useState(false);

  // No confirmation: signing in again undoes it. Once it works this page is gone.
  const leave = async (): Promise<void> => {
    setLeaving(true);
    try {
      await signOut();
    } catch {
      // Still signed in: the button comes back to try again.
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div>
      <PageHeader title={t('settings.title')} />

      <div className={s.layout}>
        {/* Theme and language belong to this device, which the heading says for both. */}
        <section className={s.card} aria-labelledby="device-title">
          <h2 id="device-title" className={s.cardTitle}>
            {t('settings.device')}
          </h2>
          <div className={s.setting}>
            <span className={s.settingLabel}>{t('theme.label')}</span>
            <ThemeToggle />
          </div>
          {/* A build with a single language has nothing to choose. */}
          {LOCALES.length > 1 && (
            <div className={s.setting}>
              <span className={s.settingLabel}>{t('locale.title')}</span>
              <SelectButton
                label={t('locale.label')}
                value={locale}
                onChange={setLocale}
                options={LOCALES.map((option) => ({ value: option.code, label: option.name }))}
              />
            </div>
          )}
        </section>

        <AiCard />
      </div>

      <div className={s.signOut}>
        <Button icon={SignOutIcon} disabled={leaving} onClick={() => void leave()}>
          {t('common.signOut')}
        </Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 8: Slim the Family page**

In `src/features/family/FamilyPage.tsx`:
- replace the imports block

```tsx
import { PageHeader } from '../../components/PageHeader';
import { ThemeToggle } from '../../components/theme/ThemeToggle';
import { Button, SelectButton, Sheet } from '../../components/ui';
import { LOCALES, formatNumber, useLocale } from '../../i18n';
import { AiCard } from './AiCard';
import s from './FamilyPage.module.css';
```

with

```tsx
import { PageHeader } from '../../components/PageHeader';
import { Button, Sheet } from '../../components/ui';
import { formatNumber } from '../../i18n';
import s from './FamilyPage.module.css';
```

- replace the doc comment

```tsx
/**
 * Who is in the family, and the link and code that let somebody else in. They
 * are always here, unlike the board's banner, which only shows while you are
 * alone.
 */
```

with

```tsx
/**
 * Who is in the family, and the link and code that let somebody else in. They
 * are always here, unlike the board's banner, which only shows while you are
 * alone. This device's settings and the AI assistant are on the Settings page.
 */
```

- delete the line `  const { locale, setLocale } = useLocale();`
- delete `        <AiCard />` and the blank line after it, and the whole device section that follows it: from `        {/* Theme and language belong to this device, which the heading says for both. */}` down to and including its closing `        </section>` (the one just before `      </div>`).

In `src/features/family/FamilyPage.module.css` delete:
- the comment `/* Label above its control on phones, beside it where both fit. */` with the `.setting` and `.settingLabel` rules;
- the `.aiModel` rule;
- the whole `@media (min-width: 768px) { .setting { ... } }` block.

Then check what is left is used:

```bash
for c in $(grep -o "^\.[a-zA-Z]*" src/features/family/FamilyPage.module.css | tr -d . | sort -u); do grep -q "s\.$c\b" src/features/family/FamilyPage.tsx || echo "unused: $c"; done
```

Expected: no output.

- [ ] **Step 9: Add the Settings route**

In `src/app/AppRoutes.tsx`:
- after the line `const FamilyPage = lazy(() => import('../features/family/FamilyPage').then((m) => ({ default: m.FamilyPage })));` add

```tsx
const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
```

- after the line `      <Route path="/family" element={<Suspense fallback={<Loading />}><FamilyPage /></Suspense>} />` add

```tsx
      <Route path="/settings" element={<Suspense fallback={<Loading />}><SettingsPage /></Suspense>} />
```

- [ ] **Step 10: Run the tests and the types**

```bash
npx vitest run src/features/settings src/features/family src/app src/i18n
npx tsc --noEmit
```

Expected: all PASS; tsc prints nothing. If tsc reports an unused import in `SettingsPage.test.tsx`, a helper the carried tests no longer need was in the header: delete only what tsc names.

- [ ] **Step 11: Update the READMEs**

Replace the whole of `src/features/family/README.md` with:

```markdown
# family
The Family page (`/family`): who is in the family, and the invite link and join code that let somebody else in.

## Files
| File | Responsibility |
| --- | --- |
| `FamilyPage.tsx` (+ `FamilyPage.module.css`) | Invite link (share sheet or copy), join code, rotating the code, and the members. |
| `FamilyPage.test.tsx` | Renders this page and `../board/BoardPage.tsx` with a signed-in session's shape, since the invite copy never shows in demo mode. |

## How it works
- On mount it calls `refreshFamily()`, since `families` is not in the realtime publication and another member may have rotated the code (`FamilyPage.tsx`, `../../auth/session.tsx`).
- "New code" confirms in a `Sheet`, then calls `rotateJoinCode()`; old codes and links stop working, which only the `Sheet` explains (`FamilyPage.tsx`, `../../auth/invite.ts`).
- Share uses `navigator.share` where it exists; closing the share sheet is not treated as a failure, anything else falls back to copying (`FamilyPage.tsx`).
- This device's theme and language and the family's AI assistant are on the Settings page ([`../settings/`](../settings/README.md)); the address book is a section of its own ([`../addresses/`](../addresses/README.md)).

## Connections
- Uses: `../../auth/session.tsx`, `../../auth/invite.ts`, `../../components/` (PageHeader, ui), `../../i18n/`.
- Used by: `../../app/AppRoutes.tsx` (lazy, and not waiting for the kitchen); `../board/BoardPage.tsx` links here (its Family button, and the invite line while you are alone).

## Rules & gotchas
- In demo mode there is no `family`, `rotateJoinCode` or `refreshFamily`; the page shows a note instead of a code (`FamilyPage.tsx`).
- The invite text must keep saying the code is not a password (`family.invite.howTo`); `FamilyPage.test.tsx` checks it.

## Tests
`FamilyPage.test.tsx` (jsdom): with a family, the page shows the link, the code, the not-a-password note and New code; it is titled Family and has no theme, language or AI card; the board shows the code and a link to this page, its words inside the anchor, only while you are the only member.
```

Create `src/features/settings/README.md`. Its AI bullets are the ones the Family README had, with `family.ai.failed` now `settings.ai.failed`:

```markdown
# settings
The Settings page (`/settings`): this device's theme and language, the family's AI assistant, and Sign out.

## Files
| File | Responsibility |
| --- | --- |
| `SettingsPage.tsx` (+ `SettingsPage.module.css`) | The page: an "On this device" card with the theme toggle and the language picker, the AI card, and Sign out. |
| `AiCard.tsx` | The "AI assistant" card: the free reads left, or the family's own OpenRouter key (its last four characters, who added it and when), a write-only key `Sheet`, a Remove confirmation `Sheet`, and the model choice. Styles live in `SettingsPage.module.css`. |
| `SettingsPage.test.tsx` | Renders this page with a signed-in session's shape, and the AI card with stubbed `fetch` and a stubbed `Session.ai`. |

## How it works
- The language picker shows only when `LOCALES` has more than one entry (`SettingsPage.tsx`, `../../i18n/i18n.ts`).
- Sign out calls `useSession().signOut()` with no confirmation: signing in again undoes it. In demo mode it returns to the member picker. While it is under way the button is disabled; a failed one brings it back. The Board's header has a Sign out of its own (`../board/BoardPage.tsx`).
- The AI card has three layouts: no `Session.ai` (demo) shows a note; no family key shows the free reads left and "Add family OpenRouter key"; a key shows its last four characters, who added it ("a former member" once they have left) and when, the model choice, Replace and Remove (`AiCard.tsx`, `../../auth/session.tsx`).
- The card knows its status as `loading`, `failed` or `ready`, and only `ready` picks a layout. While loading it shows only the title and "Loading…"; when `status()` fails, on mount or in the refresh after a save, Remove or model change, it says `settings.ai.failed` with a Retry button. Add shows only once the status is known to have no key, since an unknown status must not offer to add a key to a family that has one (`AiCard.tsx`).
- The status is read when the card mounts, not through realtime, since the AI tables are not in the publication: another member's change shows on the next visit (`AiCard.tsx`).
- The key field is write-only. It is a password field with autocomplete off, cleared before `saveFamilyKey()` is awaited, disabled while the key is checked (so nothing typed meanwhile stays in state), cleared again on success without waiting for the dialog's close event, and never put in storage, router state, a log or an error message; nothing shows the key again, only its last four characters. A refused key shows `aiErrorMessage()` and an empty field (`AiCard.tsx`, `../../ai/client.ts`).
- Remove asks in a `Sheet` before calling `clearKey()`; the free models are used again afterwards. A failed Remove or model save says `settings.ai.failed`, never the server's own words (`AiCard.tsx`).
- The model is "Free models" (saved as `null`) or a typed OpenRouter id, checked in the field against the pattern the server and database check: `vendor/model`, lower case, at most 100 characters, optional `:free`, not starting with `openrouter/` (`AiCard.tsx`, `../../../server/ai/openrouter.ts`, `../../../supabase/schema.sql`).

## Connections
- Uses: `../../auth/session.tsx`, `../../ai/client.ts` (`saveFamilyKey`, `aiErrorMessage`), `../../components/` (PageHeader, ui, theme/ThemeToggle), `../../i18n/`.
- Used by: `../../app/AppRoutes.tsx` (lazy, and not waiting for the kitchen).

## Rules & gotchas
- This page is the only place to change language, and below 1024px the only place to change theme: the sidebar with its toggle shows from 1024px (`../../app/Shell.module.css`).
- In demo mode there is no `ai`; the AI card shows a note (`AiCard.tsx`).
- Links inside translations use `<a>…</a>` with `components={{ a: <a href=… /> }}`, not `<link>`: `link` is an HTML void element, so `<Trans>` drops the words out of the anchor and leaves an empty link (`AiCard.tsx`, `SettingsPage.test.tsx`).
- Never show a raw error from `clearKey()` or `setModel()`: a database check-constraint error can carry the stored row in its details (`AiCard.tsx`).

## Tests
`SettingsPage.test.tsx` (jsdom): the page is titled Settings, with theme and language under "On this device" and the AI card; Sign out calls `signOut()` once, with no dialog.

The AI card, with a stubbed `fetch` and `Session.ai`: the free reads left and Add; the key line, Replace, Remove and the model choice, or "a former member"; the demo note. While `status()` is pending the card has no button, and when it rejects the card shows the failed line and Retry, never Add, also when the refresh after a save, Remove or model change fails; Retry then shows the right layout. Saving a key sends it, empties the field before the answer, disables it while the request is pending, and leaves the key in no input, no page text or attribute and no storage, also after a refusal or a failed token (which asks the member to sign in again, as `src/ai/client.ts` answers it `unauthorized`); a success empties the key itself; Cancel forgets a typed key. Remove asks first, records `clear`, and says `settings.ai.failed` when it fails. Model ids the server would refuse show the error and record nothing; a valid one records `model:<id>`, and Free models records `model:null`. jsdom has no modal `<dialog>`, so the test file stubs `showModal()` and `close()`.
```

In `src/ai/README.md` replace `` `../features/family/` (saving the family key) `` with `` `../features/settings/` (saving the family key, `AiCard.tsx`) ``.

In `src/i18n/README.md` replace `The language picker is on the Family page (`../features/family/FamilyPage.tsx`).` with `The language picker is on the Settings page (`../features/settings/SettingsPage.tsx`).`

Check nothing else still sends people to Family for these:

```bash
grep -rn "AiCard\|family\.ai\|family\.device\|Family page" src server docs/*.md README.md CLAUDE.md | grep -v "src/features/settings/"
```

Expected: only lines Task 5 handles (`README.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/LARDER.md`).

- [ ] **Step 12: Run everything touched once more, then commit**

```bash
npx vitest run src/features/settings src/features/family src/app src/i18n
git add src/features/settings src/features/family src/app/AppRoutes.tsx src/i18n/locales/en.json src/i18n/locales/he.json src/ai/README.md src/i18n/README.md
git status --short
git commit -m "$(cat <<'EOF'
Settings: its own page; Family keeps the invite and the members

/settings holds this device's theme and language, the AI assistant card
(moved from Family with its tests) and Sign out. The Family page is
titled Family and keeps the invite link, the join code and the members.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Home at `/`, the Board at `/board`

**Files:**
- Create: `src/features/home/counts.ts`, `counts.test.ts`, `NeedsYou.tsx`, `Everything.tsx`, `HomePage.tsx`, `Home.module.css`, `HomePage.test.tsx`, `README.md`
- Create: `src/app/AppRoutes.test.tsx`
- Modify: `src/app/AppRoutes.tsx`, `src/features/board/history/HistoryPage.tsx`, `src/features/board/history/HistoryPage.test.tsx`, `src/features/board/README.md`, `src/i18n/locales/en.json`, `he.json`

**Interfaces:**
- Consumes: from Task 1, `homeGroups()`, `togglePin()`, `pageAt()`, `MAX_PINS`, `PinRefusal`, `PAGE_PINS_PREFERENCE`, `RECENT_PREFERENCE` (`sections.ts`), `usePins()`, `useRecentPages()` (`navPrefs.ts`), `useWarm()`, `TabBar` (`Nav.tsx`); `isOverdue(task, now)`, `toIsoDate(date)` (`src/features/board/recurrence.ts`); `useCollectionState()`, `retryCollections()` (`src/data/useCollection.ts`); `useKitchen()` (`loaded`, `failed`, `retry`, `listItems`); `useIsDesktop()` (`src/hooks/useMediaQuery.ts`); `formatDate()` (`src/i18n`).
- Produces: `HomePage` (named export) at `/`; `boardCounts(tasks, now): { open: number; dueToday: number; late: number }`; `itemsToBuy(items): number`; locale keys `home.*`.

- [ ] **Step 1: Write the failing tests for the counts**

Create `src/features/home/counts.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { ListItem, Task } from '../../domain/types';
import { boardCounts, itemsToBuy } from './counts';

/** 18 December 2026, mid-morning, local time. */
const NOW = new Date(2026, 11, 18, 9, 30);

function task(title: string, row: Partial<Task> = {}): Task {
  return { id: title, familyId: 'f', createdAt: '', updatedAt: '', title, columnId: 'c', position: 1, done: false, ...row };
}

function item(name: string, checked: boolean): ListItem {
  return { id: name, familyId: 'f', createdAt: '', updatedAt: '', name, section: 'Produce', parts: [], checked };
}

describe('boardCounts', () => {
  it('counts open tasks, those due today and the late ones; a done task counts for none', () => {
    const tasks = [
      task('today', { dueDate: '2026-12-18' }),
      task('yesterday', { dueDate: '2026-12-17' }),
      task('tomorrow', { dueDate: '2026-12-19' }),
      task('undated'),
      task('done', { done: true, dueDate: '2026-12-10' }),
    ];
    expect(boardCounts(tasks, NOW)).toEqual({ open: 4, dueToday: 1, late: 1 });
  });

  it('counts nothing on an empty board', () => {
    expect(boardCounts([], NOW)).toEqual({ open: 0, dueToday: 0, late: 0 });
  });
});

describe('itemsToBuy', () => {
  it('counts what is not ticked off', () => {
    expect(itemsToBuy([item('Milk', false), item('Eggs', true), item('Tape', false)])).toBe(2);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/features/home/counts.test.ts`
Expected: FAIL: `./counts` cannot be resolved.

- [ ] **Step 3: Create `src/features/home/counts.ts`**

```ts
import type { ListItem, Task } from '../../domain/types';
import { isOverdue, toIsoDate } from '../board/recurrence';

/** Home's Board card: open tasks (what the sidebar counts), those due today, and the late ones. */
export interface BoardCounts {
  open: number;
  dueToday: number;
  late: number;
}

export function boardCounts(tasks: readonly Task[], now: Date): BoardCounts {
  const today = toIsoDate(now);
  const counts: BoardCounts = { open: 0, dueToday: 0, late: 0 };
  for (const task of tasks) {
    if (task.done) continue;
    counts.open += 1;
    if (task.dueDate === today) counts.dueToday += 1;
    else if (isOverdue(task, now)) counts.late += 1;
  }
  return counts;
}

/** Home's Lists card: what is still to buy. */
export function itemsToBuy(items: readonly ListItem[]): number {
  return items.filter((item) => !item.checked).length;
}
```

Run: `npx vitest run src/features/home/counts.test.ts`
Expected: PASS.

- [ ] **Step 4: Add Home's strings**

In `src/i18n/locales/en.json`, with the Edit tool, replace the line `  "board": {` (two spaces of indent: the top-level block, not `nav.board`) with:

```json
  "home": {
    "needsYou": "Needs you",
    "open_one": "{{count, number}} open",
    "open_other": "{{count, number}} open",
    "dueToday_one": "{{count, number}} due today",
    "dueToday_other": "{{count, number}} due today",
    "late_one": "{{count, number}} late",
    "late_other": "{{count, number}} late",
    "toBuy_one": "{{count, number}} to buy",
    "toBuy_other": "{{count, number}} to buy",
    "failed": "Couldn’t read this.",
    "recent": "Recently",
    "everything": "Everything"
  },
  "board": {
```

In `src/i18n/locales/he.json`, the same way:

```json
  "home": {
    "needsYou": "מחכה לכם",
    "open_one": "{{count, number}} פתוחה",
    "open_two": "{{count, number}} פתוחות",
    "open_other": "{{count, number}} פתוחות",
    "dueToday_one": "{{count, number}} להיום",
    "dueToday_two": "{{count, number}} להיום",
    "dueToday_other": "{{count, number}} להיום",
    "late_one": "{{count, number}} באיחור",
    "late_two": "{{count, number}} באיחור",
    "late_other": "{{count, number}} באיחור",
    "toBuy_one": "{{count, number}} לקנייה",
    "toBuy_two": "{{count, number}} לקנייה",
    "toBuy_other": "{{count, number}} לקנייה",
    "failed": "לא הצלחנו לקרוא את זה.",
    "recent": "לאחרונה",
    "everything": "הכול"
  },
  "board": {
```

Run: `npx vitest run src/i18n`
Expected: PASS (both locales have every key, the same placeholders, and Hebrew has each plural category).

- [ ] **Step 5: Write the failing Home tests**

Create `src/features/home/HomePage.test.tsx`:

```tsx
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TabBar } from '../../app/Nav';
import { PAGE_PINS_PREFERENCE, RECENT_PREFERENCE } from '../../app/sections';
import { SessionContext } from '../../auth/session';
import type { Session } from '../../auth/session';
import { ThemeProvider } from '../../components/theme/theme';
import { createLocalStore, readPreference, writePreference } from '../../data/local/localStore';
import type { DataStore } from '../../data/types';
import type { Member, Task } from '../../domain/types';
import { LocaleProvider, i18n } from '../../i18n';
import { toIsoDate } from '../board/recurrence';
import { KitchenProvider } from '../larder/KitchenContext';
import { HomePage } from './HomePage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alex: Member = { id: 'm-alex', familyId: 'f-test', name: 'Alex', color: '#4f8ef7', createdAt: '', updatedAt: '' };

let store: DataStore;
/** Whether the desktop breakpoint matches. */
let desktop = false;
let unmount: (() => void) | null = null;

/** Home with the phone's bar under it, as the shell shows them. */
async function render(): Promise<HTMLElement> {
  const session: Session = { store, me: alex, members: [alex], signOut: async () => {} };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <ThemeProvider>
          <SessionContext.Provider value={session}>
            <KitchenProvider>
              <MemoryRouter initialEntries={['/']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <HomePage />
                <TabBar />
              </MemoryRouter>
            </KitchenProvider>
          </SessionContext.Provider>
        </ThemeProvider>
      </LocaleProvider>,
    );
  });
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}

async function click(element: Element | null | undefined): Promise<void> {
  if (element === null || element === undefined) throw new Error('nothing to click');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

/** Lets reads finish, until `done` holds. */
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !done(); i += 1) await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
  expect(done()).toBe(true);
}

/** The accessible name of the Needs you card that links to `path`. */
function card(host: HTMLElement, path: string): string | null | undefined {
  return host.querySelector(`section[aria-labelledby="needs-title"] a[href="${path}"]`)?.getAttribute('aria-label');
}

function button(host: HTMLElement, label: string): HTMLButtonElement | undefined {
  return [...host.querySelectorAll('button')].find((b) => b.textContent === label);
}

/** An Edit bar toggle, by its page's label. */
function tile(host: HTMLElement, label: string): HTMLButtonElement | undefined {
  return [...host.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
}

function status(host: HTMLElement): string | null | undefined {
  return host.querySelector('section[aria-labelledby="everything-title"] [aria-live="polite"]')?.textContent;
}

/** The bar's tabs, by label. */
function tabs(host: HTMLElement): (string | null)[] {
  const bar = host.querySelector(`nav[aria-label="${i18n.t('nav.main')}"]`);
  return [...(bar?.querySelectorAll('a') ?? [])].map((a) => a.textContent);
}

beforeAll(() => {
  window.matchMedia = (query: string) =>
    ({ matches: desktop && query === '(min-width: 1024px)', media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
});

beforeEach(() => {
  store = createLocalStore('f-test');
  desktop = false;
});

afterEach(() => {
  unmount?.();
  unmount = null;
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Needs you', () => {
  it('counts open tasks, those due today and the late ones, and what is left to buy', async () => {
    const now = new Date();
    const today = toIsoDate(now);
    const yesterday = toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const rows: Partial<Task>[] = [{ title: 'Bins', dueDate: today }, { title: 'Tax', dueDate: yesterday }, { title: 'Mop' }, { title: 'Parcel', done: true, dueDate: yesterday }];
    for (const row of rows) await store.tasks.create({ title: 'T', columnId: 'c-house', position: 1000, done: false, ...row });
    for (const [name, checked] of [['Milk', false], ['Tape', false], ['Eggs', true]] as const) {
      await store.listItems.create({ name, section: 'Dairy & eggs', parts: [], checked });
    }

    const host = await render();
    await until(() => card(host, '/board') !== i18n.t('nav.board') && card(host, '/lists') !== i18n.t('nav.lists'));
    expect(card(host, '/board')).toBe(
      `${i18n.t('nav.board')}: ${i18n.t('home.open', { count: 3 })}, ${i18n.t('home.dueToday', { count: 1 })}, ${i18n.t('home.late', { count: 1 })}`,
    );
    expect(card(host, '/lists')).toBe(`${i18n.t('nav.lists')}: ${i18n.t('home.toBuy', { count: 2 })}`);
  });

  it('shows no number while the first read is on its way', async () => {
    vi.spyOn(store.tasks, 'list').mockReturnValue(new Promise<Task[]>(() => undefined));
    const host = await render();
    await until(() => card(host, '/lists') !== i18n.t('nav.lists'));
    expect(card(host, '/board')).toBe(i18n.t('nav.board'));
    expect(host.querySelector('section[aria-labelledby="needs-title"] a[href="/board"]')?.textContent).not.toMatch(/\d/);
    expect(host.textContent).not.toContain(i18n.t('home.failed'));
  });

  it('says the count could not be read, never 0, and Try again reads it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const list = vi.spyOn(store.tasks, 'list').mockRejectedValue(new Error('offline'));
    const host = await render();
    await until(() => host.textContent?.includes(i18n.t('home.failed')) === true);
    expect(card(host, '/board')).toBe(i18n.t('nav.board'));

    list.mockRestore();
    await click(button(host, i18n.t('loadFailed.retry')));
    await until(() => card(host, '/board') === `${i18n.t('nav.board')}: ${i18n.t('home.open', { count: 0 })}`);
    expect(host.textContent).not.toContain(i18n.t('home.failed'));
  });
});

describe('Recently', () => {
  it('lists the pages this device visited last, and is hidden when there are none', async () => {
    let host = await render();
    expect(host.querySelector('section[aria-labelledby="recent-title"]')).toBeNull();
    unmount?.();

    writePreference('f-test', RECENT_PREFERENCE, ['/addresses', '/lists']);
    host = await render();
    const recent = host.querySelector('section[aria-labelledby="recent-title"]');
    expect([...(recent?.querySelectorAll('a') ?? [])].map((a) => a.textContent)).toEqual([i18n.t('nav.addresses'), i18n.t('nav.lists')]);
  });
});

describe('Everything', () => {
  it('lists every page but Home, grouped by section', async () => {
    const host = await render();
    const everything = host.querySelector('section[aria-labelledby="everything-title"]') as HTMLElement;
    expect([...everything.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([i18n.t('nav.board'), i18n.t('nav.larder'), i18n.t('nav.activities')]);
    expect([...everything.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/board',
      '/history',
      '/lists',
      '/library',
      '/search',
      '/profile',
      '/shows',
      '/addresses',
      '/family',
      '/settings',
    ]);
  });

  it('pins and unpins pages for the bar, refuses a fifth, and the bar follows', async () => {
    const host = await render();
    await click(button(host, i18n.t('nav.editBar')));
    expect(status(host)).toBe(i18n.t('nav.pinnedCount', { pinned: 4, max: 4 }));
    expect(tile(host, i18n.t('nav.lists'))?.getAttribute('aria-pressed')).toBe('true');

    await click(tile(host, i18n.t('nav.addresses')));
    expect(status(host)).toBe(i18n.t('nav.barFull'));
    expect(tile(host, i18n.t('nav.addresses'))?.getAttribute('aria-pressed')).toBe('false');

    await click(tile(host, i18n.t('nav.lists')));
    expect(tabs(host)).toEqual([i18n.t('nav.homePage'), i18n.t('nav.board'), i18n.t('nav.library'), i18n.t('nav.shows')]);
    await click(tile(host, i18n.t('nav.addresses')));
    expect(tabs(host)).toEqual([i18n.t('nav.homePage'), i18n.t('nav.board'), i18n.t('nav.library'), i18n.t('nav.shows'), i18n.t('nav.addresses')]);
    expect(status(host)).toBe(i18n.t('nav.pinnedCount', { pinned: 4, max: 4 }));
    expect(readPreference('f-test', PAGE_PINS_PREFERENCE)).toEqual(['/board', '/library', '/shows', '/addresses']);

    await click(button(host, i18n.t('nav.done')));
    expect(host.querySelector('button[aria-pressed]')).toBeNull();
    expect(status(host)).toBe('');
  });

  it('has no Edit bar on desktop, where there is no bar', async () => {
    desktop = true;
    const host = await render();
    expect(button(host, i18n.t('nav.editBar'))).toBeUndefined();
  });
});
```

- [ ] **Step 6: Run it to see it fail**

Run: `npx vitest run src/features/home/HomePage.test.tsx`
Expected: FAIL: `./HomePage` cannot be resolved.

- [ ] **Step 7: Create `src/features/home/Home.module.css`**

```css
.home {
  max-width: 960px;
}

.date {
  margin: 0 0 2px;
  color: var(--ink-2);
  font-size: 14.5px;
  font-weight: 600;
}

.block {
  margin-top: 24px;
}

.blockHead {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.blockTitle {
  margin: 0 0 12px;
  font-size: 17px;
  font-weight: 700;
}

.blockHead .blockTitle {
  margin: 0;
}

/* ------------------------------------------------------------ cards -- */

.cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cardLink {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 104px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--card);
  box-shadow: var(--shadow-card);
  color: var(--ink);
  text-decoration: none;
}

.cardLink:hover {
  border-color: var(--line-2);
}

.cardTitle {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--ink-2);
  font-size: 14px;
  font-weight: 600;
}

.cardCount {
  font-family: var(--serif);
  font-size: 24px;
  font-weight: 600;
}

.cardNotes {
  color: var(--ink-2);
  font-size: 13.5px;
}

.cardFailed {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: center;
  color: var(--warn-ink);
  font-size: 13.5px;
}

.cardFailed p {
  margin: 0;
}

/* ----------------------------------------------------------- recent -- */

.recent {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.recentLink {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--card);
  color: var(--ink);
  font-size: 14.5px;
  font-weight: 600;
  text-decoration: none;
}

.recentLink svg {
  color: var(--ink-2);
}

/* ------------------------------------------------------- everything -- */

.status {
  margin: 0;
  color: var(--ink-2);
  font-size: 14px;
}

.status:not(:empty) {
  margin-bottom: 12px;
}

.group + .group {
  margin-top: 16px;
}

.groupTitle {
  margin: 0 0 8px;
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 700;
}

.tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 84px;
  padding: 12px 6px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--card);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}

.tile svg {
  color: var(--ink-2);
}

.tileOn {
  border-color: var(--accent-soft);
  background: var(--accent-tint);
  color: var(--accent-ink);
}

.tileOn svg {
  color: var(--accent);
}

.pin {
  position: absolute;
  top: 8px;
  inset-inline-end: 8px;
}

@media (min-width: 640px) {
  .tiles {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .tiles {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
```

- [ ] **Step 8: Create `src/features/home/NeedsYou.tsx`**

```tsx
import { Link } from 'react-router-dom';
import { LayoutGrid, ListChecks } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../auth/session';
import { Button } from '../../components/ui';
import { retryCollections, useCollectionState } from '../../data/useCollection';
import { useKitchen } from '../larder/KitchenContext';
import { boardCounts, itemsToBuy } from './counts';
import s from './Home.module.css';

interface CardProps {
  to: string;
  icon: LucideIcon;
  title: string;
  /** The count, then any notes; undefined until the rows have been read. */
  lines: readonly string[] | undefined;
  failed: boolean;
  onRetry: () => void;
}

/**
 * One card: a link whose name is one sentence ("Board: 5 open, 2 due today"),
 * made of the words it shows, and Try again beside it while the first read
 * fails. It never shows a number for rows it has not read.
 */
function Card({ to, icon: Icon, title, lines, failed, onRetry }: CardProps): JSX.Element {
  const { t } = useTranslation();
  const [count, ...notes] = lines ?? [];
  return (
    <li className={s.card}>
      <Link to={to} className={s.cardLink} aria-label={lines === undefined ? title : `${title}: ${lines.join(', ')}`}>
        <span className={s.cardTitle}>
          <Icon size={18} strokeWidth={2} aria-hidden />
          {title}
        </span>
        {count !== undefined && <span className={s.cardCount}>{count}</span>}
        {notes.length > 0 && <span className={s.cardNotes}>{notes.join(' · ')}</span>}
      </Link>
      {failed && lines === undefined && (
        <div className={s.cardFailed} role="alert">
          <p>{t('home.failed')}</p>
          <Button variant="ghost" onClick={onRetry}>
            {t('loadFailed.retry')}
          </Button>
        </div>
      )}
    </li>
  );
}

/** What needs doing: the Board's open, due and late tasks, and what is left to buy. */
export function NeedsYou(): JSX.Element {
  const { t } = useTranslation();
  const { store } = useSession();
  const tasks = useCollectionState(store.tasks);
  const kitchen = useKitchen();

  let board: string[] | undefined;
  if (tasks.loaded) {
    const { open, dueToday, late } = boardCounts(tasks.rows, new Date());
    board = [t('home.open', { count: open })];
    if (dueToday > 0) board.push(t('home.dueToday', { count: dueToday }));
    if (late > 0) board.push(t('home.late', { count: late }));
  }
  const lists = kitchen.loaded ? [t('home.toBuy', { count: itemsToBuy(kitchen.listItems) })] : undefined;

  return (
    <section aria-labelledby="needs-title" className={s.block}>
      <h2 id="needs-title" className={s.blockTitle}>
        {t('home.needsYou')}
      </h2>
      <ul className={s.cards}>
        <Card to="/board" icon={LayoutGrid} title={t('nav.board')} lines={board} failed={tasks.failed} onRetry={() => retryCollections(store.tasks)} />
        <Card to="/lists" icon={ListChecks} title={t('nav.lists')} lines={lists} failed={kitchen.failed} onRetry={kitchen.retry} />
      </ul>
    </section>
  );
}
```

- [ ] **Step 9: Create `src/features/home/Everything.tsx`**

```tsx
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useWarm } from '../../app/Nav';
import { usePins } from '../../app/navPrefs';
import { MAX_PINS, homeGroups, togglePin } from '../../app/sections';
import type { PinRefusal } from '../../app/sections';
import { Button, cx } from '../../components/ui';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import s from './Home.module.css';

const GROUPS = homeGroups();

/**
 * Every page but Home's, by section. On phones, Edit bar turns the tiles into
 * pin toggles for the bar; each saves at once through usePins(), so the bar
 * under the page changes with it.
 */
export function Everything(): JSX.Element {
  const { t } = useTranslation();
  const warm = useWarm();
  const desktop = useIsDesktop();
  const [pins, setPins] = usePins();
  const [editingWanted, setEditing] = useState(false);
  const [refused, setRefused] = useState<PinRefusal | undefined>(undefined);
  // Desktop has no bar to edit.
  const editing = editingWanted && !desktop;

  const toggle = (path: string): void => {
    const result = togglePin(pins, path);
    setPins(result.pins);
    setRefused(result.refused);
  };

  let status = '';
  if (editing) status = refused === undefined ? t('nav.pinnedCount', { pinned: pins.length, max: MAX_PINS }) : t(`nav.${refused}`);

  return (
    <section aria-labelledby="everything-title" className={s.block}>
      <div className={s.blockHead}>
        <h2 id="everything-title" className={s.blockTitle}>
          {t('home.everything')}
        </h2>
        {!desktop && (
          <Button
            variant="ghost"
            onClick={() => {
              setEditing(!editing);
              setRefused(undefined);
            }}
          >
            {editing ? t('nav.done') : t('nav.editBar')}
          </Button>
        )}
      </div>
      <p className={s.status} aria-live="polite">
        {status}
      </p>
      {GROUPS.map((group) => (
        <div key={group.pages[0]?.path} className={s.group}>
          {group.titleKey !== undefined && <h3 className={s.groupTitle}>{t(group.titleKey)}</h3>}
          <ul className={s.tiles}>
            {group.pages.map((page) => {
              const pinned = pins.includes(page.path);
              const face = (
                <>
                  <page.icon size={22} strokeWidth={2} aria-hidden />
                  <span>{t(page.labelKey)}</span>
                  {editing && pinned && <Pin size={14} strokeWidth={2} aria-hidden className={s.pin} />}
                </>
              );
              return (
                <li key={page.path}>
                  {editing ? (
                    <button type="button" className={cx(s.tile, pinned && s.tileOn)} aria-pressed={pinned} onClick={() => toggle(page.path)}>
                      {face}
                    </button>
                  ) : (
                    <Link to={page.path} className={s.tile} {...warm(page.path)}>
                      {face}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
```

- [ ] **Step 10: Create `src/features/home/HomePage.tsx`**

```tsx
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useWarm } from '../../app/Nav';
import { useRecentPages } from '../../app/navPrefs';
import { pageAt } from '../../app/sections';
import type { SectionPage } from '../../app/sections';
import { PageHeader } from '../../components/PageHeader';
import { formatDate } from '../../i18n';
import { Everything } from './Everything';
import { NeedsYou } from './NeedsYou';
import s from './Home.module.css';

/**
 * The first screen: what needs doing, the pages this device visited last, and
 * every page in the app, where the phone's bar is edited. It does not wait for
 * the kitchen: each card waits for its own rows.
 */
export function HomePage(): JSX.Element {
  const { t } = useTranslation();
  const warm = useWarm();
  const recent = useRecentPages()
    .map((path) => pageAt(path))
    .filter((page): page is SectionPage => page !== undefined);

  return (
    <div className={s.home}>
      <p className={s.date}>{formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <PageHeader title={t('nav.homePage')} />

      <NeedsYou />

      {recent.length > 0 && (
        <section aria-labelledby="recent-title" className={s.block}>
          <h2 id="recent-title" className={s.blockTitle}>
            {t('home.recent')}
          </h2>
          <ul className={s.recent}>
            {recent.map((page) => (
              <li key={page.path}>
                <Link to={page.path} className={s.recentLink} {...warm(page.path)}>
                  <page.icon size={18} strokeWidth={2} aria-hidden />
                  {t(page.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Everything />
    </div>
  );
}
```

- [ ] **Step 11: Run the Home tests**

Run: `npx vitest run src/features/home`
Expected: PASS (both files).

- [ ] **Step 12: Write the failing route tests**

Create `src/app/AppRoutes.test.tsx`:

```tsx
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SessionContext } from '../auth/session';
import type { Session } from '../auth/session';
import { ThemeProvider } from '../components/theme/theme';
import { createLocalStore } from '../data/local/localStore';
import type { Member } from '../domain/types';
import { KitchenProvider } from '../features/larder/KitchenContext';
import { LocaleProvider, i18n } from '../i18n';
import { AppRoutes } from './AppRoutes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const alex: Member = { id: 'm-alex', familyId: 'f-test', name: 'Alex', color: '#4f8ef7', createdAt: '', updatedAt: '' };

function Where(): JSX.Element {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

let unmount: (() => void) | null = null;

async function render(path: string): Promise<HTMLElement> {
  const session: Session = { store: createLocalStore('f-test'), me: alex, members: [alex], signOut: async () => {} };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <ThemeProvider>
          <SessionContext.Provider value={session}>
            <KitchenProvider>
              <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                <AppRoutes />
                <Where />
              </MemoryRouter>
            </KitchenProvider>
          </SessionContext.Provider>
        </ThemeProvider>
      </LocaleProvider>,
    );
  });
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  return host;
}

/** Lets lazy pages arrive, until `done` holds. */
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 150 && !done(); i += 1) await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(done()).toBe(true);
}

const title = (host: HTMLElement): string | null | undefined => host.querySelector('h1')?.textContent;
const where = (host: HTMLElement): string | null | undefined => host.querySelector('[data-testid="where"]')?.textContent;

beforeAll(() => {
  window.matchMedia ??= (query: string) =>
    ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
});

afterEach(() => {
  unmount?.();
  unmount = null;
  localStorage.clear();
});

describe('the routes', () => {
  it('open Home on /', async () => {
    const host = await render('/');
    expect(title(host)).toBe(i18n.t('nav.homePage'));
  });

  it('open the board on /board', async () => {
    const host = await render('/board');
    expect(title(host)).toBe(i18n.t('board.title'));
  });

  it('open Settings on /settings', async () => {
    const host = await render('/settings');
    await until(() => title(host) === i18n.t('settings.title'));
  });

  it('send a path no page has to Home', async () => {
    const host = await render('/nope');
    expect(where(host)).toBe('/');
    expect(title(host)).toBe(i18n.t('nav.homePage'));
  });
});
```

Run: `npx vitest run src/app/AppRoutes.test.tsx`
Expected: FAIL: `/` still renders the board, `/board` redirects to `/`.

- [ ] **Step 13: Route Home and the Board**

In `src/app/AppRoutes.tsx`:
- replace `import { BoardPage } from '../features/board/BoardPage';` with

```tsx
import { BoardPage } from '../features/board/BoardPage';
import { HomePage } from '../features/home/HomePage';
```

- replace `// The board is home, so kitchen screens load when first visited, not up front.` with `// Home and the board load up front; kitchen screens and the rest when first visited.`
- replace `  // that failed to arrive. The board does not wait.` with `  // that failed to arrive. Home and the board do not wait.`
- replace `      <Route path="/" element={<BoardPage />} />` with

```tsx
      <Route path="/" element={<HomePage />} />
      <Route path="/board" element={<BoardPage />} />
```

The catch-all `<Route path="*" element={<Navigate to="/" replace />} />` stays: an unknown path now lands on Home.

- [ ] **Step 14: Restore lands on `/board`**

In `src/features/board/history/HistoryPage.tsx` replace `navigate('/', { state: { restored:` with `navigate('/board', { state: { restored:`.

In `src/features/board/history/HistoryPage.test.tsx`:
- replace `              <Route path="/" element={<Spy />} />` with `              <Route path="/board" element={<Spy />} />`
- replace each of the three `expect(landed?.pathname).toBe('/');` with `expect(landed?.pathname).toBe('/board');`

```bash
grep -n "toBe('/')\|path=\"/\"\|navigate('/'" src/features/board/history/HistoryPage.tsx src/features/board/history/HistoryPage.test.tsx
```

Expected: no output.

- [ ] **Step 15: Run the tests and the types**

```bash
npx vitest run src/app src/features/home src/features/board src/i18n
npx tsc --noEmit
```

Expected: all PASS; tsc prints nothing.

- [ ] **Step 16: Write the READMEs**

Create `src/features/home/README.md`:

```markdown
# home
Home (`/`), the first screen: what needs doing, the pages this device visited last, and every page in the app, where the phone's bar is edited.

## Files
| File | Responsibility |
| --- | --- |
| `HomePage.tsx` | The page: today's date, the title, `NeedsYou`, Recently (hidden when there are none) and `Everything`. |
| `NeedsYou.tsx` | Two cards, each one link: the Board (open tasks, due today, late) and Lists (left to buy). |
| `Everything.tsx` | Every page but Home, grouped by section (`homeGroups()`), as tiles; on phones, Edit bar turns them into pin toggles for the bar. |
| `counts.ts` (+ `counts.test.ts`) | `boardCounts()` and `itemsToBuy()`: the cards' numbers. No React. |
| `Home.module.css` | The cards, Recently's pills, the groups and the tiles. |
| `HomePage.test.tsx` | The page in jsdom with a local store, the phone's bar beside it. |

## How it works
- The route renders Home at once, without waiting for the kitchen (`../../app/AppRoutes.tsx`); each card waits for its own rows instead. Home is imported up front, being the first screen.
- A card shows its numbers only once its rows have `loaded`: the Board's from `useCollectionState(store.tasks)`, Lists' from `useKitchen()`. Before that it shows the page's name alone. While a first read has `failed` it says so, with Try again (`retryCollections(store.tasks)`, or the kitchen's `retry`), and never a 0 for rows it has not read.
- Open tasks are `!task.done`, the count the sidebar shows. Due today is an open task whose `dueDate` is today; late is `isOverdue()` (`../board/recurrence.ts`). Due today and late show only when above zero.
- Each card's link has one accessible name, "Board: 5 open, 2 due today, 1 late", made of the words it shows.
- Recently reads `navRecent` once, when Home mounts (`useRecentPages()`). `../../app/Shell.tsx` records each page visited (`useRememberPage()`, `../../app/navPrefs.ts`): a recipe counts as Library, Home never, three at most.
- Edit bar shows on phones only (`useIsDesktop()`; from 1024px there is no bar). The tiles become toggles (`aria-pressed`, a pin mark), each saving at once through `usePins()`, so the bar under the page changes with them. The status line (`aria-live`) says how many are pinned, or that the bar is full: a fifth pin is refused, never swapped. Edit mode is local state, so leaving Home ends it.

## Connections
- Uses: `../../app/sections.ts` (`homeGroups()`, `togglePin()`, `pageAt()`, `MAX_PINS`), `../../app/navPrefs.ts` (`usePins()`, `useRecentPages()`), `../../app/Nav.tsx` (`useWarm()`), `../../auth/session.tsx`, `../../data/useCollection.ts`, `../larder/KitchenContext.tsx`, `../board/recurrence.ts`, `../../components/`, `../../hooks/useMediaQuery.ts`, `../../i18n/`.
- Used by: `../../app/AppRoutes.tsx`.

## Rules & gotchas
- Never show a count for rows that have not arrived, 0 included: a failed first read is the failed line, not an empty card (`../../components/LoadFailed.tsx` states the same rule for pages).
- Pins go through `usePins()`, never component state: the bar is on screen with Home and must change with each toggle (`../../app/navPrefs.ts`).
- A new page needs nothing here: it appears in Everything from `SECTIONS`. A new card needs its collection's `loaded` and `failed`, like the two here.

## Tests
`counts.test.ts`: open, due today and late, a done task counting for none, an empty board, what is left to buy. `HomePage.test.tsx` (local store, with the phone's bar): the cards' names with their counts; no number while the tasks' first read is on its way; the failed line, never 0, then Try again reading the count; Recently from the preference, hidden without one; Everything's groups and links; Edit bar refusing a fifth pin, unpinning and pinning with the bar following, the saved pins, and Done; no Edit bar on desktop.
```

In `src/features/board/README.md`:
- replace `The kanban board and home page:` with `The kanban board (`/board`):`
- replace `It then goes to the board with `location.state.restored`` with `It then goes to the board (`/board`) with `location.state.restored``

- [ ] **Step 17: Commit**

```bash
git add src/features/home src/app/AppRoutes.tsx src/app/AppRoutes.test.tsx src/features/board/history/HistoryPage.tsx src/features/board/history/HistoryPage.test.tsx src/features/board/README.md src/i18n/locales/en.json src/i18n/locales/he.json
git status --short
git commit -m "$(cat <<'EOF'
Home: the first screen, at /; the board moves to /board

Home shows the Board's open, due-today and late counts and what is left
to buy (no number before the rows arrive, Try again when a read fails),
this device's three last pages, and every page by section, where Edit
bar pins pages to the phone's bar. History's Restore returns to /board.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Docs and the perf scripts

**Files:**
- Modify: `src/app/README.md`, `README.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/LARDER.md`, `scripts/perf/pageload.mjs`, `scripts/perf/interact.mjs`, `scripts/perf/warm.mjs`, `scripts/perf/shows.mjs`, `scripts/perf/README.md`, `docs/superpowers/specs/2026-12-18-home-hub-nav-design.md`

**Interfaces:** none; text only, plus four scripts that must open the board at its new path.

- [ ] **Step 1: The app README**

In `src/app/README.md`, make these replacements (each old text appears once):

1. Files row for `Shell.tsx`: replace `| Sidebar or tab bar, `PagePills` above the page wherever the tab bar shows, the routed page inside `ErrorBoundary`, and `TimerHost`. |` with `| Sidebar or tab bar, `PagePills` above the page wherever the tab bar shows, the routed page inside `ErrorBoundary`, and `TimerHost`. Records each page visited for Home's Recently (`useRememberPage()`). |`
2. Files row for `sections.ts`: replace `| Every section and its pages (`SECTIONS`), `locate()` for which is lit, and the pin rules (`resolvePins()`, `togglePin()`). No React. |` with `| Every section and its pages (`SECTIONS`), `locate()` for which page is lit, the pin rules (`resolvePins()`, `togglePin()`, `litTab()`), the recent pages (`rememberPage()`) and Home's groups (`homeGroups()`). No React. |`
3. Files row for `Nav.tsx`: replace `| `Sidebar`, `TabBar` with its More sheet, and `PagePills`, all drawn from `SECTIONS`; counts and the diet-rules link; every link warms its page (`useWarm()`). |` with:

```markdown
| `Nav.tsx` | `Sidebar`, `TabBar` (Home and the pinned pages) and `PagePills`, all drawn from `SECTIONS`; counts and the diet-rules link; every link warms its page (`useWarm()`, which Home's links use too). |
| `navPrefs.ts` (+ `navPrefs.test.tsx`) | This device's pins (`usePins()`, shared by the bar and Home's Edit bar, so a pin shows in both at once) and recent pages (`useRememberPage()` for `Shell.tsx`, `useRecentPages()` for Home). |
```

4. Files row for `AppRoutes.tsx`: replace `| Every route; kitchen screens, Shows, `HistoryPage`, `FamilyPage` and `AddressesPage` load as `lazy()` chunks.` with `| Every route; Home and the Board load up front; kitchen screens, Shows, `HistoryPage`, `FamilyPage`, `SettingsPage` and `AddressesPage` load as `lazy()` chunks.`
5. In How it works, replace `; `/` (the board), `/history`, `/shows`, `/family` and `/addresses` do not wait (Shows, History and Addresses wait for their own collections instead). Unknown paths redirect to `/`.` with `; `/` (Home), `/board`, `/history`, `/shows`, `/addresses`, `/family` and `/settings` do not wait (Home's cards, Shows, History and Addresses wait for their own collections instead). Unknown paths redirect to `/`, Home.`
6. Replace the whole Sections bullet, from `- Sections (`sections.ts`): Board (Board, History:` to `URLs don't name sections.`, with:

```markdown
- Sections (`sections.ts`): Home (`/`, `../features/home/`), Board (Board at `/board`; History: `/history` lists every tick, `../features/board/history/`), Lists, Larder (Library, Search, Diet), Activities (Shows, `../features/activities/`), Addresses, then Family and Settings, which sit at the sidebar's foot (`place: 'foot'`). `locate()` lights a page by its path or an `also` prefix (`/recipe`, `/add` and `/import` are Library); URLs don't name sections.
```

7. Replace the whole Phone bullet, from `- Phone: the bar shows the pinned sections in list order, then More.` to `More is lit in a section that isn't pinned.`, with:

```markdown
- Phone: the bar shows Home, then up to `MAX_PINS` (4) pinned pages in list order; any page but Home can be pinned. Pins are page paths in a per-family device preference, `navPagePins`, edited from Home's Everything (Edit bar, `../features/home/`): a fifth is refused, never swapped, and unpinning everything leaves Home alone. A device that never saved `navPagePins` reads the sections it pinned before (`navPins`, read and never written) as their first pages, so nobody's bar changed when pages became pinnable. The lit tab is the page if it is pinned, else a pinned page of its section (Library on Search), else Home (`litTab()`).
- Recently: `Shell.tsx` records each page visited (`useRememberPage()`) in the per-family device preference `navRecent`: the page `locate()` finds (a recipe is Library), first, without repeats or Home, three at most. Home lists them.
```

8. Replace the whole Desktop bullet, from `- Desktop: the sidebar lists every section;` to `while you're in the Larder.`, with:

```markdown
- Desktop: the sidebar lists Home first, then every section; the one you're in opens to its pages, with counts. Family and Settings sit at the foot. The diet-rules link shows under Larder's pages while you're in the Larder. Pins change only the phone's bar.
```

9. In the Warming bullet replace `every nav link (sidebar, tab bar, More tiles) calls` with `every nav link (sidebar, tab bar, Home's tiles and Recently) calls`.
10. In Connections replace `(preference helpers, for `navPins`)` with `(preference helpers, for `navPagePins`, `navPins` and `navRecent`)`, and replace `- Used by: `../main.tsx`` with `- Used by: `../features/home/` (`SECTIONS` helpers, `usePins()`, `useRecentPages()`, `useWarm()`, `TabBar` in its test); `../main.tsx``.
11. Replace the whole "Adding a section" list with:

```markdown
1. Add its routes in `AppRoutes.tsx` (kitchen data? wrap in `page()`).
2. Add an entry to `SECTIONS` in `sections.ts` and its id to `SectionId`; the first page is where it opens; `place: 'foot'` puts it at the sidebar's foot. Its pages appear in Home's Everything and can be pinned at once.
3. Add its `nav.*` labels to `en.json` and `he.json`.
4. For a count in the sidebar, add its page path to `useSectionCounts()` in `Nav.tsx`.
5. Update the section order and `homeGroups()` tests in `sections.test.ts`, and Everything's list in `../features/home/HomePage.test.tsx`.
```

12. In Rules & gotchas, replace the bullet that starts `- The bar holds `MAX_PINS` (4), and Activities made the pinnable sections four` (the whole bullet) with:

```markdown
- The bar holds Home and `MAX_PINS` (4) pages. A new page reaches nobody's bar until someone pins it: `DEFAULT_PINS` applies only to a device with neither `navPagePins` nor `navPins`. An empty `navPagePins` is a choice (just Home), not a missing value (`resolvePins()`).
- The bar and Home's Edit bar are on screen together: pins go through `usePins()`, which re-reads after every save, never through component state, or the bar would lag behind (`navPrefs.ts`).
```

13. Replace `Pages get `"page"`; a phone tab or More gets `"true"`.` with `Pages get `"page"`; a phone tab gets `"true"`.`
14. Replace `- The Board page is `end: true`, so it is lit on `/` only and `/history` lights History (`sections.ts`).` with `- Home's page is `end: true`, so it is lit on `/` only; every other page claims its path and what lies under it (`claim()` in `sections.ts`).`

Then check the README no longer describes More:

```bash
grep -n "More\b\|navPins\b" src/app/README.md
```

Expected: only the `navPins` mentions written above (read, never written), and no "More".

- [ ] **Step 2: The root README**

In `README.md`:
1. Replace

```markdown
The board is the home page; the kitchen and the other sections sit beside it in the same sidebar (or
tab bar on a phone).
```

with

```markdown
Home opens first: what needs doing, the pages used last, and every page in the app. The board, the
kitchen and the other sections sit beside it in the same sidebar (or, on a phone, a bar of Home and
four pages each person picks).
```

2. Replace `(`/history`, beside the Board in the same section)` with `(`/history`, beside the Board, `/board`, in the same section)`.
3. Just before the line `## Stack`, add:

```markdown
### Home, Addresses, Family and Settings

| Screen    | Route        | What it does                                                                 |
| --------- | ------------ | ---------------------------------------------------------------------------- |
| Home      | `/`          | Open tasks, due today and late; what's left to buy; this device's recent pages; every page, and Edit bar for the phone's bar |
| Addresses | `/addresses` | The family's address book, with directions                                   |
| Family    | `/family`    | The invite link, the join code and the members                               |
| Settings  | `/settings`  | This device's theme and language, the family's AI assistant, Sign out        |

```

4. In the Layout block replace `  app/                       Shell, sections and navigation (sidebar, tab bar, More), routes.` with `  app/                       Shell, sections and navigation (sidebar, the phone's bar, page pills), routes.`
5. Replace `  features/family/           The Family page: invite link, join code, members, theme, language.` with:

```
  features/home/             Home: what needs doing, recent pages, every page, Edit bar.
  features/family/           The Family page: invite link, join code, members.
  features/settings/         Settings: theme, language, the AI assistant, Sign out.
  features/addresses/        The family's address book.
```

- [ ] **Step 3: `CLAUDE.md`**

In the "Where things live" table:
1. Replace `| `src/app/` | Shell, sections (sidebar, tab bar with More, page pills), routes,` with `| `src/app/` | Shell, sections (sidebar, the phone's bar of Home and pinned pages, page pills), routes,`
2. Replace the row ``| `src/features/family/` | Family page: invites, members, the AI assistant card, theme, language; `addresses/`, the address book | [README](src/features/family/README.md) |`` with:

```markdown
| `src/features/home/` | Home, the first screen: what needs doing, recent pages, every page, Edit bar | [README](src/features/home/README.md) |
| `src/features/family/` | Family page: invites, members | [README](src/features/family/README.md) |
| `src/features/settings/` | Settings: theme, language, the AI assistant card, Sign out | [README](src/features/settings/README.md) |
| `src/features/addresses/` | The address book | [README](src/features/addresses/README.md) |
```

3. In the first line, replace `Shared family app: a kanban board,` with `Shared family app: Home (what needs doing, every page), a kanban board,`.

- [ ] **Step 4: `docs/ARCHITECTURE.md` and `docs/LARDER.md`**

In `docs/ARCHITECTURE.md`:
1. Replace

```
    family/                  The Family page: invite link, join code, members,
                             theme and language.
```

with

```
    home/                    Home: what needs doing, recent pages, every page,
                             and Edit bar for the phone's bar.
    family/                  The Family page: invite link, join code, members.
    settings/                Settings: theme, language, the AI assistant, Sign out.
    addresses/               The family's address book.
```

2. Replace `[features/family](../src/features/family/README.md) · [features/lists](../src/features/lists/README.md) ·` with `[features/home](../src/features/home/README.md) · [features/family](../src/features/family/README.md) · [features/settings](../src/features/settings/README.md) · [features/addresses](../src/features/addresses/README.md) · [features/lists](../src/features/lists/README.md) ·`.
3. Replace `    Nav.tsx                  Sidebar, TabBar, More and page pills, from sections.ts.` with:

```
    Nav.tsx                  Sidebar, TabBar (Home and pinned pages) and page
                             pills, from sections.ts.
    navPrefs.ts              This device's pins and recent pages.
```

Then check nothing there still describes More or the old Family page:

```bash
grep -n "More\b\|Family page" docs/ARCHITECTURE.md
```

Expected: only the `family/` line written in item 1.

In `docs/LARDER.md` replace `(sidebar, or the Family page on a phone)` with `(sidebar, or the Settings page on a phone)`.

- [ ] **Step 5: The perf scripts open the board at `/board`**

Each of these waited for a task card on `/`, which is now Home.

In `scripts/perf/pageload.mjs`:
- replace `/** The page opened, as a link from outside the app would: "/" is the board. */` with `/** The page opened, as a link from outside the app would: "/board" is the board ("/" is Home). */`
- replace `const PATH = option('path', '/');` with `const PATH = option('path', '/board');`

```bash
sed -i "s#go('/', #go('/board', #g; /const LAP = /s#'/'#'/board'#g" scripts/perf/interact.mjs
sed -i "s#go('/', BOARD)#go('/board', BOARD)#g" scripts/perf/shows.mjs
```

In `scripts/perf/warm.mjs` and `scripts/perf/shows.mjs`, with the Edit tool, replace ``await cdp.navigate(`${server.origin}/`);`` with ``await cdp.navigate(`${server.origin}/board`);``.

```bash
grep -n "go('/'\|'/'\|origin}/\`" scripts/perf/*.mjs
node --check scripts/perf/pageload.mjs && node --check scripts/perf/interact.mjs && node --check scripts/perf/warm.mjs && node --check scripts/perf/shows.mjs
```

Expected: the grep prints nothing; each `node --check` prints nothing.

In `scripts/perf/README.md`, add to the end of its "## Rules & gotchas" list:

```markdown
- The board is at `/board` since Home took `/` (2026-12-18); the scripts open `/board`. Results in `../../docs/PERFORMANCE.md` from before that date opened `/`, which was the same page.
```

- [ ] **Step 6: The spec's status**

In `docs/superpowers/specs/2026-12-18-home-hub-nav-design.md` replace `- **Status:** Design approved in chat (2026-12-18). Nothing here is implemented yet.` with `- **Status:** Design approved in chat (2026-12-18). Implemented on `nav/home-hub` from `docs/superpowers/plans/2026-12-18-home-hub-nav.md`; not merged.`

- [ ] **Step 7: Check every folder this branch touched has its README updated, then commit**

```bash
git diff --name-only main...HEAD | sed 's#/[^/]*$##' | sort -u
git diff --name-only main...HEAD -- '*README.md' CLAUDE.md
```

Every source folder in the first list (`src/app`, `src/features/home`, `src/features/settings`, `src/features/family`, `src/features/addresses`, `src/features/board`, `src/features/board/history`, `src/i18n/locales`, `scripts/perf`) should have its README (or its parent's, for `history/` and `locales/`) in the second list, or in this task's changes. Add any missing one before committing.

```bash
git add src/app/README.md README.md CLAUDE.md docs/ARCHITECTURE.md docs/LARDER.md scripts/perf/pageload.mjs scripts/perf/interact.mjs scripts/perf/warm.mjs scripts/perf/shows.mjs scripts/perf/README.md docs/superpowers/specs/2026-12-18-home-hub-nav-design.md
git status --short
git commit -m "$(cat <<'EOF'
Docs: Home, pinned pages, Settings and Addresses

The app guide, root README, CLAUDE.md, ARCHITECTURE and LARDER describe
Home at /, the board at /board, the phone's bar of pinned pages, and the
new Settings and Addresses sections. The perf scripts open the board at
/board.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Verify

**Files:** none changed, unless a check fails (then fix in the task the failure belongs to, with a new commit).

- [ ] **Step 1: Every suite, the types and a demo build**

```bash
cd "C:/Users/Mercury/Claude Projects/Nestead/.worktrees/home-hub"
npx vitest run
npx tsc --noEmit
npx vite build --mode demo
```

Expected: every suite passes; tsc prints nothing; the build finishes. Report the numbers of test files and tests.

- [ ] **Step 2: The bundle after**

```bash
VITE_BACKEND=local node scripts/perf/bundle.mjs demo "C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/demo-after" "C:/Users/Mercury/AppData/Local/Temp/claude/s/996694790320/scratchpad/home-hub/bundle-after.json"
```

Compare the entry chunk's gzip size with Task 0's. Home joins the start bundle and the Family chunk splits into Family and Settings, so expect the entry chunk to grow by a few kB gzip. Report before, after and the difference. More than 10 kB gzip is worth a look at what came in with Home (`bundle-after.json` lists each chunk's modules).

- [ ] **Step 3: By hand, in the demo build**

Add this configuration to `C:/Users/Mercury/Claude Projects/Nestead/.claude/launch.json` if no configuration there already runs this worktree:

```json
    {
      "name": "home-hub-local",
      "runtimeExecutable": "powershell",
      "runtimeArgs": [
        "-NoProfile",
        "-Command",
        "Set-Location .worktrees/home-hub; $env:VITE_BACKEND='local'; npx.cmd vite --port 5176 --strictPort"
      ],
      "port": 5176
    }
```

Start it with the Browser pane's `preview_start` (`{name: "home-hub-local"}`), never with Bash. In the demo, pick a member. Then, at phone size (`resize_window` preset `mobile`) and checking `read_console_messages` for errors after each:
1. `/` shows the date, Home, Needs you with numbers (the demo seeds the board and the shopping list), and Everything in five groups. The bar is Home, Board, Lists, Library, Shows, with Home lit.
2. Edit bar: unpin Lists, pin Addresses. The bar changes as you tap. Tap Done, then the Addresses tab: one tap from anywhere. Visit Lists and a recipe, go back to Home: Recently shows Library and Lists.
3. Old pins: in the console, find the demo family's key (`Object.keys(localStorage).filter((k) => k.includes(':pref:'))`), remove its `navPagePins`, set its `navPins` to `["board","larder"]`, and reload. The bar is Home, Board, Library.
4. Settings → Language → עברית: the bar and Home run right to left, Hebrew labels throughout, counts in Hebrew ("3 פתוחות").
5. Theme → Dark: Home's cards, tiles and the pinned tiles' tint read clearly.
6. Settings → Sign out returns to the member picker.
7. Desktop (`resize_window` preset `desktop`): the sidebar has Home first and Family and Settings at the foot; Home has no Edit bar and a wider grid; `/board` shows the board.

Take a screenshot of Home at phone size (English and Hebrew) and at desktop size, and send them to the user with `SendUserFile`. Reset the viewport to `desktop` when done, and stop the server with `preview_stop`.

- [ ] **Step 4: Hand over**

Tell the user, without merging or pushing:
- what was built, the test counts, the bundle difference, and the screenshots;
- that `app/offline-copy` is still unmerged and overlaps (`Shell.tsx`, `Shell.module.css`, the locale files, the READMEs, how `signOut()` clears kept copies): whichever merges second rebases;
- that the board's own header still has Sign out and Family, as before;
- that merging to `main` deploys to nestead.pages.dev within about a minute, and open tabs reload onto it on their next page change (a tab on `/` lands on Home).
