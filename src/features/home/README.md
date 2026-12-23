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
- Each card's link is named by its own text, "Board: 5 open, 2 due today, 1 late", with the punctuation visually hidden. No `aria-label`: it would have to repeat the words on screen to match them.
- Recently reads `navRecent` once, when Home mounts (`useRecentPages()`). `../../app/Shell.tsx` records each page visited (`useRememberPage()`, `../../app/navPrefs.ts`): a recipe counts as Library, Home never, three at most.
- Edit bar shows on phones only (`useIsDesktop()`; from 1024px there is no bar). The tiles become toggles (`aria-pressed`, a pin mark), each saving at once through `usePins()`, so the bar under the page changes with them. The status line (`aria-live`) says how many are pinned, or that the bar is full: a fifth pin is refused, never swapped. Edit mode is local state, so leaving Home ends it.

## Connections
- Uses: `../../app/sections.ts` (`homeGroups()`, `togglePin()`, `pageAt()`, `MAX_PINS`), `../../app/navPrefs.ts` (`usePins()`, `useRecentPages()`), `../../app/Nav.tsx` (`useWarm()`), `../../auth/session.tsx`, `../../data/useCollection.ts`, `../larder/KitchenContext.tsx`, `../board/recurrence.ts`, `../../components/`, `../../hooks/useMediaQuery.ts`, `../../i18n/`.
- Used by: `../../app/AppRoutes.tsx`.

## Rules & gotchas
- Never show a count for rows that have not arrived, 0 included: a failed first read is the failed line, not an empty card (`../../components/LoadFailed.tsx` states the same rule for pages).
- Pins go through `usePins()`, never component state: the bar is on screen with Home and must change with each toggle (`../../app/navPrefs.ts`). A refused pin is not saved, or a device on the defaults would freeze them (`Everything.tsx`).
- A new page needs nothing here: it appears in Everything from `SECTIONS`. A new card needs its collection's `loaded` and `failed`, like the two here.

## Tests
`counts.test.ts`: open, due today and late, a done task counting for none, an empty board, what is left to buy. `HomePage.test.tsx` (local store, with the phone's bar): the cards' names with their counts; no number while the tasks' first read is on its way; the failed line, never 0, then Try again reading the count; Recently from the preference, hidden without one; Everything's groups and links; Edit bar refusing a fifth pin (and saving nothing when it does, so a device on the defaults keeps following them), unpinning and pinning with the bar following, the saved pins, and Done; no Edit bar on desktop.
