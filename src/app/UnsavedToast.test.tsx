import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withCache } from '../data/cache';
import { createLocalStore } from '../data/local/localStore';
import { ConnectionLost } from '../data/types';
import type { DataStore } from '../data/types';
import { LocaleProvider, i18n, loadLocale } from '../i18n';
import { UnsavedToast } from './UnsavedToast';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(async () => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <LocaleProvider>
        <UnsavedToast />
      </LocaleProvider>,
    );
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** A store whose backend answers every new shopping list item with `error`. */
function failingStore(error: Error): DataStore {
  const backend = createLocalStore('f-test');
  return withCache({ ...backend, listItems: { ...backend.listItems, update: vi.fn().mockRejectedValue(error) } });
}

const tryToSave = (error: Error): Promise<void> =>
  act(async () => {
    await failingStore(error)
      .listItems.update('milk', { checked: true })
      .catch(() => undefined);
  });

describe('UnsavedToast', () => {
  it('blames the connection only when it was the connection', async () => {
    expect(host.querySelector('[role="status"]')?.textContent).toBe('');

    await tryToSave(new ConnectionLost('Failed to fetch'));
    expect(host.querySelector('[role="status"]')?.textContent).toBe(i18n.t('offline.unsaved'));

    await tryToSave(new Error('permission denied'));
    expect(host.querySelector('[role="status"]')?.textContent).toBe(i18n.t('offline.refused'));
    expect(i18n.t('offline.refused')).not.toBe(i18n.t('offline.unsaved'));
  });

  it('has the words in Hebrew', async () => {
    await loadLocale('he');
    expect(i18n.getFixedT('he')('offline.refused')).toBe('לא נשמר: משהו השתבש. נסו שוב.');
  });
});
