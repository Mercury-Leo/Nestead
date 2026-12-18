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
