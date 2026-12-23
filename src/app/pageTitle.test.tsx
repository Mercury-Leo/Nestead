import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18n, loadLocale } from '../i18n';
import { usePageTitle } from './pageTitle';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../features/larder/KitchenContext', () => ({
  useKitchen: () => ({ findRecipe: (id: string) => (id === 'r1' ? { title: 'Lentil soup' } : undefined) }),
}));

let go: NavigateFunction;
function Page(): null {
  go = useNavigate();
  usePageTitle();
  return null;
}

let unmount: (() => void) | null = null;

function open(path: string): void {
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Page />
      </MemoryRouter>,
    ),
  );
  unmount = () => act(() => root.unmount());
}

afterEach(async () => {
  unmount?.();
  unmount = null;
  await act(async () => void (await i18n.changeLanguage('en')));
});

describe('usePageTitle', () => {
  it('names each page, and follows from one to the next', () => {
    open('/board');
    expect(document.title).toBe(`${i18n.t('nav.board')} · Nestead`);
    for (const [path, title] of [
      ['/lists', i18n.t('nav.lists')],
      ['/history', i18n.t('nav.history')],
      ['/import', i18n.t('import.title')],
      ['/add', i18n.t('add.headingNew')],
      ['/add?edit=r1', i18n.t('add.headingEdit')],
      ['/recipe/r1', 'Lentil soup'],
      ['/recipe/r1/cook?step=2', 'Lentil soup'],
    ] as const) {
      act(() => go(path));
      expect(document.title, path).toBe(`${title} · Nestead`);
    }
  });

  it('is the app alone on Home, and once signed out', () => {
    open('/');
    expect(document.title).toBe('Nestead');
    act(() => go('/shows'));
    expect(document.title).not.toBe('Nestead');
    unmount?.();
    unmount = null;
    expect(document.title).toBe('Nestead');
  });

  it('falls back to Library for a recipe that is not there', () => {
    open('/recipe/gone');
    expect(document.title).toBe(`${i18n.t('nav.library')} · Nestead`);
  });

  it('changes with the language', async () => {
    await loadLocale('he');
    open('/board');
    const english = document.title;
    await act(async () => void (await i18n.changeLanguage('he')));
    expect(document.title).toBe(`${i18n.t('nav.board')} · Nestead`);
    expect(document.title).not.toBe(english);
  });
});
