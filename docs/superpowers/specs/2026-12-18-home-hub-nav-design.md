# Home hub and pinned pages: design

- **Date:** 2026-12-18
- **Status:** Design approved in chat (2026-12-18). Implemented on `nav/home-hub` from `docs/superpowers/plans/2026-12-18-home-hub-nav.md`; not merged.
- **Branch:** `nav/home-hub`, in the worktree `../.worktrees/home-hub`.
- **Mockups:** the "Chosen: Home + pinned pages" page of the design canvas *Nestead navigation: five options* (claude.ai artifact `T8c6ZpVs5nwDEfK4nsZLQp`). Its first page has the five options this was chosen from.
- **Scope:** A Home page that opens first and lists every page. A phone bar of Home plus pinned *pages*, not sections. Settings and Addresses split out of Family into sections of their own. Out of scope: searching across the family's things (option 3, "Find anything"), a per-person start page, and Home cards beyond the two below.

## 1. Problem

The phone bar holds four pinned *sections* plus More (`src/app/sections.ts`, `src/app/Nav.tsx`, [2026-10-04 sections spec](2026-10-04-sections-nav-design.md)). A page inside a section that isn't pinned sits three taps deep, behind pills that are easy to miss: Addresses is More → Family → the Addresses pill. Every new section starts under More, so the more the app grows, the more of it ends up two or three taps away. Family is also a catch-all: it holds the family (invite, members), this device's settings (theme, language), a family-wide setting (the AI key) and a second page (Addresses). Sign out sits only in the Board's header.

## 2. Decisions

- **D1 Home opens first.** Home takes `/`; the Board moves to `/board`. The installed app's `start_url` (`/`), the brand link, the router's catch-all and old bookmarks to `/` all land on Home, one tap from the Board.
- **D2 The bar is Home plus up to four pinned pages.** Home is always the first tab and can't be unpinned. Any other page can be pinned: Addresses, Diet, History. More and its sheet go away; Home is where every page lives.
- **D3 Pins stay per family and per device** (device preferences are keyed by family id, as Recently is), as a preference with no database change. Each section pinned today becomes that section's first page, so nobody's bar changes when this ships.
- **D4 Home's top shows live counts the app already has:** the Board (open tasks, how many due today and how many late) and Lists (items left to buy). Then this device's three most recent pages, then every page grouped by section.
- **D5 Settings is its own section** (`/settings`): this device's theme and language, the AI assistant, and Sign out. **Family** (`/family`) keeps the invite link, the join code and the members. **Addresses** (`/addresses`) is a section of its own.
- **D6 `sections.ts` stays the one list.** The bar, Home, the sidebar and the page pills all render from `SECTIONS`. Home is a section with one page. Rejected: flattening `SECTIONS` into a list of pages with a `section` field. The sidebar, the pills and Home's groups all want sections, so each of them would have to rebuild the grouping.

## 3. Sections and pages

`SECTIONS`, in order:

| id | Pages (first page is where it opens) | Sidebar |
| --- | --- | --- |
| `home` | `/` (`end`), label Home | top |
| `board` | `/board` (Board), `/history` (History) | main |
| `lists` | `/lists` | main |
| `larder` | `/library` (+ `/recipe`, `/add`, `/import`), `/search`, `/profile` (Diet) | main |
| `activities` | `/shows` | main |
| `addresses` | `/addresses` | main |
| `family` | `/family`, label Family | foot |
| `settings` | `/settings`, label Settings | foot |

- `Section.pinnable` goes. In its place, `Section.place?: 'foot'` puts Family and Settings at the foot of the sidebar. Home is told apart by its id (`isHome(section)`), not by a flag.
- `locate()` is unchanged. `/board` is a plain prefix page (not `end`): `/` is now Home's `end` page.
- The Board's own page keeps its "Family" button to `/family` (`BoardPage.tsx`). `HistoryPage.tsx`'s Restore navigates to `/board` instead of `/`.
- A route no page claims still fails `sections.test.ts`, so `/settings` and `/board` must be added to both lists.

## 4. Pins

Pure functions in `sections.ts`, no React:

- A pin is a page path. Every page but Home's can be pinned: `isPinnablePage(page)`.
- `MAX_PINS = 4`. `DEFAULT_PINS = ['/board', '/lists', '/library', '/shows']`.
- `PAGE_PINS_PREFERENCE = 'navPagePins'` holds the pins. The old `PINS_PREFERENCE = 'navPins'` (section ids) is only read, never written, and only when `navPagePins` has never been saved.
- `resolvePins(stored, legacy)`:
  1. `stored` is an array: keep the strings that name a pinnable page, in `SECTIONS` order, at most `MAX_PINS`. An empty array stays empty: someone unpinned everything, and the bar is just Home.
  2. Otherwise `legacy` is an array: each known section id becomes its first page (`board` → `/board`, `lists` → `/lists`, `larder` → `/library`, `activities` → `/shows`), then as in 1. An empty result falls back to the defaults.
  3. Otherwise the defaults.
- `togglePin(pins, path)`: a pinned page is unpinned. An unpinned page is pinned unless four are pinned, which is refused (`'barFull'`), never swapped. `'keepOne'` goes, since Home is always there.
- The bar shows Home, then the pinned pages in `SECTIONS` order. That is the order pages appear in, not the order they were pinned.

**Which tab is lit**, `litTab(pins, pathname)`: the current page's path if it is pinned. Otherwise the first pinned page in the current page's section (on `/search` with Library pinned, Library). Otherwise Home, as More is lit today when the section isn't pinned. Home itself is lit on `/`.

**Page pills** stay as they are: on phones, a section with more than one page (Board, Larder) shows its pages as pills at the top of the page, pinned or not.

## 5. Home (`/`)

A new screen in `src/features/home/HomePage.tsx`, imported eagerly like the Board, since it is the first screen. The Board stays eager too, as the default first pin. Home does not wait for the kitchen's first read (it is not wrapped in `page()`).

- **Header:** today's date (`formatDate`, weekday and day) above the title "Home".
- **Needs you:** two cards, each a link to its page.
  - **Board** (`/board`): the open-task count (`!task.done`, the same count the sidebar shows) and, when they're above zero, "N due today" (open, `dueDate` equal to today) and "N late" (`isOverdue()` from `src/features/board/recurrence.ts`).
  - **Lists** (`/lists`): unchecked items on the shopping list.
  - A card shows its numbers only once its collection has `loaded`. Until then it shows no number. While a first read has `failed`, it says the count couldn't be read and offers Try again, which calls `retryCollections(store.tasks)` for the Board and `useKitchen().retry` for Lists. It never shows a 0 for rows it hasn't read (the `LoadFailed` rule in `CLAUDE.md`).
  - Each card's link reads as one sentence to a screen reader: "Board: 5 open, 2 due today, 1 late".
- **Recently:** up to three pages this device visited last, most recent first, as pill links with the page's icon. Hidden when there are none.
  - Kept as a per-family device preference, `RECENT_PREFERENCE = 'navRecent'`, written through the preference helpers in `src/data/local/localStore.ts`.
  - `rememberPage(stored, path)` (pure, in `sections.ts`) puts the page first, drops repeats, drops Home and caps the list at three. The path recorded is the page `locate()` finds, so a recipe counts as Library.
  - `Shell.tsx` calls it on each change of `pathname`.
- **Everything:** every page except Home, in `SECTIONS` order, as tiles (icon and label) in a grid: 3 columns on phones, more as the screen widens.
  - `homeGroups()` (pure, in `sections.ts`) groups them by section. A section titles its group unless it has exactly one page with the section's own label (Lists, Addresses, Family, Settings). Untitled sections that come one after another share one group.
  - Today that gives: Board [Board, History] · [Lists] · Larder [Library, Search, Diet] · Activities [Shows] · [Addresses, Family, Settings].
- **Edit bar** (phones only; hidden from 1024px, where there is no bar):
  - A text button beside "Everything" switches its tiles into pin toggles (`aria-pressed`, a pin mark on pinned ones) and becomes Done.
  - A status line (`aria-live="polite"`) reads "3 of 4 in the bar", or "The bar is full. Unpin one first." after a refusal.
  - Every toggle saves at once. Edit mode is local state, so leaving Home ends it.

## 6. Settings, Family, Addresses

- **`src/features/settings/`** (new):
  - `SettingsPage.tsx`, titled Settings, with an "On this device" card (the theme toggle and the language picker, moved from `FamilyPage.tsx`) and the AI assistant card (`AiCard.tsx`, moved with its styles and tests).
  - A Sign out button calls `useSession().signOut()`, with no confirmation: signing in again undoes it. In demo mode that clears the chosen member and the demo carries on as its first member, as `demoSession.tsx` does today. The Board's header keeps its own Sign out.
  - Below 1024px this page is the only place to change the theme, and at every width the only place to change the language. That rule moves here from the Family README.
- **`src/features/family/FamilyPage.tsx`** keeps the invite card (link, share, code, New code) and Members. Its title becomes Family; the subtitle stays the family's name.
- **`src/features/addresses/`**: `src/features/family/addresses/` moves here unchanged, README and tests included. `src/i18n/literals.test.ts` skips files by path, but none of its patterns names `family/` or `addresses/`, so the move changes nothing it checks.
- **Strings:**
  - `family.title` becomes "Family".
  - `family.device` and `family.ai.*` move to `settings.device` and `settings.ai.*`.
  - New keys: `settings.title`, `nav.homePage` ("Home"; `nav.home` stays the brand link's "Nestead home"), and `home.*` for the page.
  - `nav.more`, `nav.keepOne` and `nav.notPinnable` go.
  - Every key gets its Hebrew in `he.json`.

## 7. Desktop

- The sidebar lists Home first. Then the main sections (the section you're in open to its pages, with counts, as today), then Family and Settings at the foot, above the theme toggle.
- The counts' keys follow the Board to `/board`. The diet-rules link under the Larder stays.
- Home is the same page at desktop width, with a wider grid and no Edit bar.
- Pins only affect the phone bar.

## 8. Testing

- `sections.test.ts`:
  - every route is claimed; `locate()` for `/`, `/board`, `/history`, `/settings`;
  - `resolvePins()`: stored pins, the legacy section ids, an empty array, junk, unknown paths, order;
  - `togglePin()`: refusal when full, no last-pin refusal;
  - `litTab()`: pinned page, same-section page, elsewhere, Home;
  - `rememberPage()`: order, repeats, Home dropped, cap of three;
  - `homeGroups()`: titles and merged groups.
- `Nav.test.tsx`:
  - the default bar is Home + Board, Lists, Library, Shows, with no More;
  - a legacy `navPins` keeps its choice;
  - lit tab cases;
  - the sidebar has Home first and Family and Settings at the foot.
- `HomePage.test.tsx`:
  - the cards' counts, due-today and late;
  - no number before `loaded`; the failed line and Try again;
  - Recently from the preference, hidden when empty;
  - Everything's groups;
  - Edit bar pins, unpins and refuses a fifth with the message;
  - Edit bar hidden on desktop.
- `SettingsPage.test.tsx`: theme and language under "On this device"; the AI card tests moved from `FamilyPage.test.tsx`; Sign out calls `signOut`.
- `FamilyPage.test.tsx`: the invite and members as before, and no theme, language or AI card.
- Routes: `/` renders Home, `/board` the Board, an unknown path redirects to Home, and History's Restore lands on `/board` with its toast state.
- By hand, on a phone-width preview and a desktop one:
  - a device with old `navPins` keeps its bar;
  - pinning Addresses makes it one tap;
  - Hebrew (RTL) bar and Home;
  - dark theme.
- Measure the main bundle before and after (`scripts/perf/`), since Home joins the start bundle.

## 9. Rollout and merging

- No schema change. Open tabs reload onto the new build on their next page change (`src/app/update.ts`). A tab that was on `/` reloads onto Home.
- `app/offline-copy` is unmerged and touches the same files: `src/app/Shell.tsx`, `Shell.module.css`, `src/app/README.md`, `CLAUDE.md`, `README.md`, both locale files, and how `signOut()` clears this device's kept copies. Whichever branch merges second rebases onto the other. If offline-copy lands first, Sign out here gets its clearing for free through `useSession().signOut()`.
- Docs on the same branch (the merge hook checks):
  - `src/app/README.md` (sections, pins, Home, Recently);
  - `src/features/family/README.md`;
  - new `src/features/settings/README.md` and `src/features/home/README.md`;
  - the moved `src/features/addresses/README.md`;
  - the root `README.md` route list;
  - `CLAUDE.md`'s "Where things live" table.
