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
