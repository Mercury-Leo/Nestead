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
