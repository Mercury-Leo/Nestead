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
