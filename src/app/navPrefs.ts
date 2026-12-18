import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSession } from '../auth/session';
import { readPreference, writePreference } from '../data/local/localStore';
import { PAGE_PINS_PREFERENCE, PINS_PREFERENCE, RECENT_PREFERENCE, recentPages, rememberPage, resolvePins } from './sections';

/**
 * This device's navigation preferences, per family: the pinned pages and the
 * recent ones. The bar and Home's Edit bar are on screen together, so a pin
 * saved in one must show in the other at once: every usePins() re-reads the
 * preference after any save, rather than keeping its own copy in state.
 */

let saves = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The pinned pages, in list order, and a way to save new ones. */
export function usePins(): [string[], (pins: string[]) => void] {
  const { store } = useSession();
  // Re-renders after any save; the pins themselves are read below.
  useSyncExternalStore(subscribe, () => saves);
  const pins = resolvePins(readPreference(store.familyId, PAGE_PINS_PREFERENCE), readPreference(store.familyId, PINS_PREFERENCE));
  const save = (next: string[]): void => {
    writePreference(store.familyId, PAGE_PINS_PREFERENCE, next);
    saves += 1;
    for (const listener of listeners) listener();
  };
  return [pins, save];
}

/** This device's recent pages, as they were when the caller mounted. */
export function useRecentPages(): string[] {
  const { store } = useSession();
  const [recent] = useState(() => recentPages(readPreference(store.familyId, RECENT_PREFERENCE)));
  return recent;
}

/** Records each page visited, for Home's Recently. */
export function useRememberPage(pathname: string): void {
  const { store } = useSession();
  useEffect(() => {
    writePreference(store.familyId, RECENT_PREFERENCE, rememberPage(readPreference(store.familyId, RECENT_PREFERENCE), pathname));
  }, [store.familyId, pathname]);
}
