import { describe, expect, it, vi } from 'vitest';
import type { PhotoStore } from '../types';
import { withKeptPhotos } from './keptPhotos';
import type { KeptPhotoDeps } from './keptPhotos';
import { memoryCopies } from './memoryCopy';

/**
 * The backend's photos: a signed link per id, or null. Records which ids each
 * synchronous turn asked for, as Supabase signs one turn's asks in one request.
 */
function backendPhotos(links: Record<string, string | null>) {
  const turns: string[][] = [];
  let turn: string[] | null = null;
  const photos: PhotoStore = {
    put: vi.fn(async () => 'f/new.jpg'),
    url: vi.fn((id: string) => {
      if (turn === null) {
        const asked: string[] = [];
        turn = asked;
        turns.push(asked);
        queueMicrotask(() => {
          turn = null;
        });
      }
      turn.push(id);
      return Promise.resolve(links[id] ?? null);
    }),
    remove: vi.fn(async () => undefined),
  };
  return { photos, turns };
}

function deps(fails = false): KeptPhotoDeps & { fetch: ReturnType<typeof vi.fn> } {
  let made = 0;
  return {
    fetch: vi.fn(async (url: string) => {
      if (fails) throw new TypeError('Failed to fetch');
      return new Response(`bytes of ${url}`, { status: 200, headers: { 'content-type': 'image/jpeg' } });
    }),
    objectUrl: () => `blob:kept-${(made += 1)}`,
  };
}

describe('withKeptPhotos', () => {
  it('shows a kept photo from the device without asking the backend', async () => {
    const copy = await memoryCopies().open('u1');
    await copy.savePhoto('f/a.jpg', new Blob(['a'], { type: 'image/jpeg' }));
    const backend = backendPhotos({});
    const through = deps();

    expect(await withKeptPhotos(backend.photos, copy, through).url('f/a.jpg')).toBe('blob:kept-1');
    expect(backend.photos.url).not.toHaveBeenCalled();
    expect(through.fetch).not.toHaveBeenCalled();
  });

  it('downloads a photo once, keeps it, and answers from the device after', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({ 'f/a.jpg': 'https://storage.example/a?token=1' });
    const through = deps();
    const photos = withKeptPhotos(backend.photos, copy, through);

    expect(await photos.url('f/a.jpg')).toBe('blob:kept-1');
    expect(await photos.url('f/a.jpg')).toBe('blob:kept-1');
    expect(backend.photos.url).toHaveBeenCalledTimes(1);
    expect(through.fetch).toHaveBeenCalledTimes(1);
    expect(await (await copy.photo('f/a.jpg'))?.text()).toBe('bytes of https://storage.example/a?token=1');
  });

  it('asks the backend for every missing photo of a screen in one go', async () => {
    const copy = await memoryCopies().open('u1');
    await copy.savePhoto('f/a.jpg', new Blob(['a']));
    const backend = backendPhotos({ 'f/b.jpg': 'https://storage.example/b', 'f/c.jpg': 'https://storage.example/c' });
    const photos = withKeptPhotos(backend.photos, copy, deps());

    await Promise.all([photos.url('f/a.jpg'), photos.url('f/b.jpg'), photos.url('f/c.jpg')]);
    expect(backend.turns).toEqual([['f/b.jpg', 'f/c.jpg']]);
  });

  it('falls back to the backend link when the download fails, and tries again next time', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({ 'f/a.jpg': 'https://storage.example/a' });
    const photos = withKeptPhotos(backend.photos, copy, deps(true));

    expect(await photos.url('f/a.jpg')).toBe('https://storage.example/a');
    expect(await photos.url('f/a.jpg')).toBe('https://storage.example/a');
    expect(backend.photos.url).toHaveBeenCalledTimes(2);
    expect(await copy.photo('f/a.jpg')).toBeNull();
  });

  it('answers null for a photo the backend has not got, and asks again next time', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({});
    const photos = withKeptPhotos(backend.photos, copy, deps());

    expect(await photos.url('f/gone.jpg')).toBeNull();
    expect(await photos.url('f/gone.jpg')).toBeNull();
    expect(backend.photos.url).toHaveBeenCalledTimes(2);
  });

  it('keeps a new photo as it is put, and removes through the backend', async () => {
    const copy = await memoryCopies().open('u1');
    const backend = backendPhotos({});
    const through = deps();
    const photos = withKeptPhotos(backend.photos, copy, through);

    const id = await photos.put(new Blob(['new'], { type: 'image/jpeg' }));
    expect(id).toBe('f/new.jpg');
    expect(await photos.url(id)).toBe('blob:kept-1');
    expect(through.fetch).not.toHaveBeenCalled();

    await photos.remove(id);
    expect(backend.photos.remove).toHaveBeenCalledWith('f/new.jpg');
  });
});
