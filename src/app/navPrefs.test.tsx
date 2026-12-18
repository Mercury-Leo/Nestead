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
