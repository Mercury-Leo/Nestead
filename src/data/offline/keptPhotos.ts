import type { PhotoStore } from '../types';
import type { SavedCopy } from './savedCopy';

/** How a kept photo is fetched and shown; tests pass their own. */
export interface KeptPhotoDeps {
  fetch: (url: string) => Promise<Response>;
  objectUrl: (blob: Blob) => string;
}

const browser: KeptPhotoDeps = {
  fetch: (url) => fetch(url),
  objectUrl: (blob) => URL.createObjectURL(blob),
};

interface Found {
  url: string | null;
  /** From the device, so it can be reused for the life of the page. */
  kept: boolean;
}

/**
 * Recipe photos kept on the device (SavedCopy.photo), so they show offline
 * and come down once rather than at every launch. A photo's id is never
 * reused (a new photo gets a new id), so a kept photo never goes stale.
 *
 * A screen asks for its photos one url() call per card, all in one task. They
 * are looked up on the device together, and the ones missing asked of the
 * backend in one synchronous turn, which Supabase signs in a single request
 * (../supabase/supabaseStore.ts). A download that fails gives the backend's
 * link instead, as before; a photo the device does not have is asked for
 * again next time.
 */
export function withKeptPhotos(photos: PhotoStore, copy: SavedCopy, deps: KeptPhotoDeps = browser): PhotoStore {
  /** Kept photos' object URLs, and lookups on their way, by id. */
  const known = new Map<string, Promise<string | null>>();
  let waiting: Map<string, Array<(found: Found) => void>> | null = null;

  async function download(id: string, link: Promise<string | null>): Promise<Found> {
    const remote = await link;
    if (remote === null) return { url: null, kept: false };
    try {
      const response = await deps.fetch(remote);
      if (!response.ok) return { url: remote, kept: false };
      const blob = await response.blob();
      await copy.savePhoto(id, blob);
      return { url: deps.objectUrl(blob), kept: true };
    } catch {
      return { url: remote, kept: false };
    }
  }

  async function findAll(batch: Map<string, Array<(found: Found) => void>>): Promise<void> {
    const ids = [...batch.keys()];
    const kept = await Promise.all(ids.map((id) => copy.photo(id)));
    // Asked in one synchronous turn, so the backend can answer them together.
    const links = new Map<string, Promise<string | null>>();
    ids.forEach((id, index) => {
      if (kept[index] === null) links.set(id, photos.url(id));
    });
    await Promise.all(
      ids.map(async (id, index) => {
        const blob = kept[index] ?? null;
        const found = blob !== null ? { url: deps.objectUrl(blob), kept: true } : await download(id, links.get(id) as Promise<string | null>);
        for (const resolve of batch.get(id) ?? []) resolve(found);
      }),
    );
  }

  function find(id: string): Promise<Found> {
    return new Promise<Found>((resolve) => {
      if (waiting === null) {
        const batch = new Map<string, Array<(found: Found) => void>>();
        waiting = batch;
        queueMicrotask(() => {
          waiting = null;
          void findAll(batch);
        });
      }
      const resolvers = waiting.get(id);
      if (resolvers === undefined) waiting.set(id, [resolve]);
      else resolvers.push(resolve);
    });
  }

  return {
    async put(blob) {
      const id = await photos.put(blob);
      await copy.savePhoto(id, blob);
      return id;
    },

    url(id) {
      const already = known.get(id);
      if (already !== undefined) return already;
      const url = find(id).then((found) => {
        // Only a kept photo's URL lasts; a signed link expires, and null may change.
        if (!found.kept) known.delete(id);
        return found.url;
      });
      known.set(id, url);
      return url;
    },

    async remove(id) {
      known.delete(id);
      // The kept copy goes with the next recipes save (../cache.ts), once no recipe names it.
      await photos.remove(id);
    },
  };
}
