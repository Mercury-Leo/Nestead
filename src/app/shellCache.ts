/**
 * How the service worker (sw.ts) opens the app, so that once the app has
 * opened on a device, a launch never waits on the network for longer than
 * SHELL_WAIT_MS.
 *
 * Every page of the app is the same index.html (Cloudflare Pages sends it for
 * any path it has no file for, bar /assets/: public/assets/404.html), and the page only starts once its script,
 * stylesheet and preloaded chunks have arrived. Before the worker, every
 * launch fetched the page again, and a connection that hung rather than
 * failed (a phone just unlocked, Wi-Fi handing over to mobile data) left the
 * installed app on a white screen with no reload button (2026-10-27).
 *
 * So the worker keeps one copy of the page and the files it starts with. A
 * launch or reload:
 *
 *   * asks the server for the page, and for any file it starts with that is
 *     not kept yet, as before, so a deploy still opens on the next launch;
 *   * opens what the server sent once all of that has arrived, and keeps it
 *     in place of the copy before;
 *   * opens the kept copy instead when that takes longer than SHELL_WAIT_MS
 *     or fails, and lets the download finish for the next launch;
 *   * waits on the server, as before, when nothing is kept yet.
 *
 * Once the page is kept, the rest of its build (lazy chunks, fonts, the
 * Hebrew strings: every file the page lists in `nestead-build-files`, see
 * buildFiles()) is fetched behind it, so every page opens offline. The kept
 * files answer the page's own requests for them. Everything else (/api/*,
 * Supabase) reaches the network as if there were no worker. No
 * service-worker globals here, so it runs under Vitest.
 */

/** The worker's one cache: the kept page and its files. sw.ts drops caches by any other name. */
export const SHELL_CACHE = 'nestead-shell-v1';

/** What the kept page is stored under, whichever path brought it. */
export const SHELL_KEY = '/';

/** How long a launch waits for the server before it opens the kept copy. */
export const SHELL_WAIT_MS = 4_000;

export interface ShellDeps {
  caches: CacheStorage;
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  /** Resolves after `ms`. */
  wait: (ms: number) => Promise<void>;
}

/** A launch or reload of one of the app's pages: a navigation on this origin, not to a file or an /api/ route. */
export function isAppPage(request: Request, origin: string): boolean {
  if (request.mode !== 'navigate' || request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin !== origin || url.pathname.startsWith('/api/')) return false;
  // A dot in the last segment is a file: /version.json, /icons/icon.svg.
  return !/\.[^/]*$/.test(url.pathname);
}

/** One of the build's files. Vite names them after their contents, so a kept one never goes stale. */
export function isBuildFile(request: Request, origin: string): boolean {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  return url.origin === origin && url.pathname.startsWith('/assets/');
}

/** The build files a page starts with: its script, preloaded chunks and stylesheet. */
export function startFiles(html: string): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(/\s(?:src|href)="(\/assets\/[^"?#]+)"/g)) found.add(match[1] as string);
  return [...found];
}

/**
 * The rest of the page's build, as `buildFileList()` in vite.config.ts lists
 * it in the page: kept after the page, so every page opens offline. Only
 * /assets/ paths; none for a page without the list.
 */
export function buildFiles(html: string): string[] {
  const match = /<script[^>]*\bid="nestead-build-files"[^>]*>([^<]*)<\/script>/.exec(html);
  if (match === null) return [];
  try {
    const list: unknown = JSON.parse(match[1] as string);
    return Array.isArray(list) ? list.filter((file): file is string => typeof file === 'string' && file.startsWith('/assets/')) : [];
  } catch {
    return [];
  }
}

/**
 * Whether the server sent the build file asked for. No build file is HTML: a
 * page in its place means there is no such file (or no real connection, as on
 * Wi-Fi that wants a sign-in), and kept as a script it would break the app
 * for as long as it was kept.
 */
function isFile(response: Response): boolean {
  return response.ok && !(response.headers.get('content-type') ?? '').includes('text/html');
}

/** The kept copy of a build file, unless a worker from before isFile() kept a page in its place. */
async function keptFile(input: RequestInfo, cache: Cache, options?: CacheQueryOptions): Promise<Response | undefined> {
  const kept = await cache.match(input, options);
  return kept !== undefined && isFile(kept) ? kept : undefined;
}

/**
 * A build file from the network. A wrong answer may be the browser's own copy
 * rather than the server's: until 2026-12-23 Pages answered a missing file
 * with index.html, to be kept for a year. So that is asked for once more, past
 * the browser's cache, which the new answer replaces.
 */
async function fetchFile(input: Request | string, deps: ShellDeps): Promise<Response> {
  const response = await deps.fetch(input);
  if (isFile(response)) return response;
  return deps.fetch(typeof input === 'string' ? input : input.url, { cache: 'reload' });
}

interface Kept {
  /** The page to open. */
  response: Response;
  /** The rest of the build's files, fetched after the page was kept. Never rejects. */
  rest: Promise<void>;
}

/** How long one of the build's other files may take before it is left for the next launch. */
export const REST_FILE_MS = 30_000;

/** Drops what `wanted` does not name: the files of the copy before. Never rejects. */
async function sweep(wanted: Set<string>, cache: Cache): Promise<void> {
  try {
    const stale = (await cache.keys()).filter((request) => !wanted.has(new URL(request.url).pathname));
    await Promise.all(stale.map((request) => cache.delete(request)));
  } catch {
    // Storage that fails: the old files go on a later launch.
  }
}

/**
 * Fetches files not kept yet, one at a time; one that fails or takes longer
 * than REST_FILE_MS (a hung connection) is left for the next launch.
 */
async function keepRest(files: string[], cache: Cache, deps: ShellDeps): Promise<void> {
  for (const file of files) {
    try {
      if ((await keptFile(file, cache)) !== undefined) continue;
      const late = deps.wait(REST_FILE_MS).then(() => 'late' as const);
      const store = fetchFile(file, deps).then(async (fetched) => {
        if (isFile(fetched)) await cache.put(file, fetched);
        return 'done' as const;
      });
      store.catch(() => undefined);
      await Promise.race([store, late]);
    } catch {
      // Offline again, or storage full: the next launch tries the rest.
    }
  }
}

/**
 * Keeps the server's page once every file it starts with is kept too, then
 * drops the files of the copy before, behind it. Resolves to the page to open,
 * with the sweep and the rest of its build still coming (Kept.rest). Rejects when the page or a start
 * file could not be fetched, or the server sent something that is not the
 * app (an error page), and then keeps nothing new.
 */
async function keep(response: Response, cache: Cache, deps: ShellDeps): Promise<Kept> {
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || !type.includes('text/html')) throw new Error(`Not the app's page: ${response.status} ${type}`);
  const html = await response.clone().text();
  const files = startFiles(html);
  if (files.length === 0) throw new Error("Not the app's page: it starts with no build files");

  await Promise.all(
    files.map(async (file) => {
      if ((await keptFile(file, cache)) !== undefined) return;
      const fetched = await fetchFile(file, deps);
      if (!isFile(fetched)) throw new Error(`Could not fetch ${file}: ${fetched.status} ${fetched.headers.get('content-type') ?? ''}`);
      await cache.put(file, fetched);
    }),
  );
  // Only once its files are in: a copy whose files are missing would hang just the same.
  await cache.put(SHELL_KEY, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }));

  const later = buildFiles(html).filter((file) => !files.includes(file));
  const wanted = new Set([SHELL_KEY, ...files, ...later]);
  // The page opens without waiting on the old build's sweep: it runs ahead of the rest.
  return { response, rest: sweep(wanted, cache).then(() => keepRest(later, cache, deps)) };
}

export interface Opening {
  /** The page to open. */
  response: Promise<Response>;
  /** Settles once the server's page and files are kept, or could not be; the worker stays alive until then. */
  finished: Promise<void>;
}

/**
 * Answers a launch or reload (isAppPage). `fresh` is the server's answer,
 * asked for already (navigation preload) or just now.
 */
export function openPage(fresh: Promise<Response>, deps: ShellDeps): Opening {
  const cache = deps.caches.open(SHELL_CACHE);
  // Storage that fails (full, corrupt) is nothing kept: the app still opens from the server.
  const kept = cache.then((open) => open.match(SHELL_KEY)).catch(() => undefined);
  const arrived = cache.then((open) => fresh.then((response) => keep(response, open, deps)));
  const page = arrived.then((done) => done.response);

  const response = kept.then(async (copy) => {
    // Nothing to fall back on: the server's answer, as before there was a worker.
    if (copy === undefined) return page.catch(() => fresh);
    const late = deps.wait(SHELL_WAIT_MS).then(() => undefined);
    return (await Promise.race([page, late]).catch(() => undefined)) ?? copy;
  });

  return { response, finished: arrived.then((done) => done.rest, () => undefined) };
}

/**
 * Fetches the server's page and its files and keeps them: when the worker
 * starts on a page that opened without it, and before a reload onto a new
 * build (update.ts), so the reload opens it straight from the copy. Resolves
 * once the page and its start files are kept; `rest`, the build's other
 * files, is still on its way and never rejects.
 */
export async function refreshShell(deps: ShellDeps): Promise<{ rest: Promise<void> }> {
  const cache = await deps.caches.open(SHELL_CACHE);
  const { rest } = await keep(await deps.fetch(SHELL_KEY), cache, deps);
  return { rest };
}

/** A build file from the kept copy, else (or when storage fails) from the network as usual. */
export async function buildFile(request: Request, deps: ShellDeps): Promise<Response> {
  const kept = await deps.caches
    .open(SHELL_CACHE)
    .then((cache) => keptFile(request, cache, { ignoreVary: true }))
    .catch(() => undefined);
  return kept ?? fetchFile(request, deps);
}
