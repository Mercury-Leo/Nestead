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

/** The accessible name of the Needs you card that links to `path`: its text, less what is hidden from screen readers. */
function card(host: HTMLElement, path: string): string | undefined {
  const link = host.querySelector(`section[aria-labelledby="needs-title"] a[href="${path}"]`);
  if (link === null) return undefined;
  expect(link.hasAttribute('aria-label')).toBe(false);
  const copy = link.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll('[aria-hidden]')) hidden.remove();
  return copy.textContent ?? '';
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

  it('does not save the defaults when a pin is refused', async () => {
    const host = await render();
    expect(readPreference('f-test', PAGE_PINS_PREFERENCE)).toBeUndefined();
    await click(button(host, i18n.t('nav.editBar')));
    await click(tile(host, i18n.t('nav.addresses')));
    expect(status(host)).toBe(i18n.t('nav.barFull'));
    expect(readPreference('f-test', PAGE_PINS_PREFERENCE)).toBeUndefined();
  });

  it('has no Edit bar on desktop, where there is no bar', async () => {
    desktop = true;
    const host = await render();
    expect(button(host, i18n.t('nav.editBar'))).toBeUndefined();
  });
});
