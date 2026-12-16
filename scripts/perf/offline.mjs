// Opens a production build with no connection, from the device copy, in
// headless Chrome: what docs/PERFORMANCE.md reports as the offline launch.
//
//   npx vite-node scripts/perf/demodata.ts <scratch>/demodata.json
//   VITE_BACKEND=supabase VITE_SUPABASE_URL=http://localhost:5191 VITE_SUPABASE_ANON_KEY=stand-in npx vite build --outDir <scratch>/offline-dist
//   node scripts/perf/offline.mjs <scratch>/offline-dist <scratch>/demodata.json [--token expired|fresh] [--port 4183] [--profile-root C:/nst] [--out <scratch>/offline.json] [--shots <folder>]
//
// Nothing listens on localhost:5191, so every Supabase request fails at once,
// as with no connection. The script:
//   1. serves the build over http://127.0.0.1:<port> (a secure context, so the
//      service worker runs) and opens it signed out, until the worker has
//      kept the page and the whole build;
//   2. stores a stand-in session and launches with no copy: the time until
//      LoadFailed shows, which is what main does offline;
//   3. writes the typical demo family into the device copy, a recipe photo
//      included, as an earlier visit would have;
//   4. stops serving, so the page and its files can only come from the
//      worker, and launches: the time until the first task card shows, and
//      whether the banner does;
//   5. opens the shopping list, a recipe with its photo, cook mode and Shows,
//      each by a full launch with no server, then the board in Hebrew;
//   6. ticks a task: "Not saved" shows;
//   7. launches again and signs out with no server: the sign-in screen shows,
//      the copy's rows are gone and so is the stored session.
// The stand-in session's access token is expired by default (--token expired),
// as on a phone left for over an hour: supabase-js then retries a refresh at
// start-up for about 25 s, and the copy must open without waiting on it.
// --token fresh stores one with an hour left.
// Each check prints PASS or FAIL; the script exits 1 if any failed. With
// --shots, a screenshot of each page is saved (a failure to save is logged).

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { launchChrome } from './browser.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at === -1 ? fallback : args[at + 1];
};
const [distArg, dataArg] = args.filter((arg, index) => !arg.startsWith('--') && !args[index - 1]?.startsWith('--'));
if (distArg === undefined || dataArg === undefined) {
  throw new Error('usage: node scripts/perf/offline.mjs <dist> <demodata.json> [--token expired|fresh] [--port 4183] [--profile-root C:/nst] [--out <file>] [--shots <folder>]');
}
const dist = resolve(distArg);
const port = Number(option('--port', '4183'));
const profileRoot = option('--profile-root', 'C:/nst');
const out = option('--out', null);
const shots = option('--shots', null);
const token = option('--token', 'expired');
if (token !== 'expired' && token !== 'fresh') throw new Error('--token is expired or fresh');
mkdirSync(profileRoot, { recursive: true });
if (shots !== null) mkdirSync(shots, { recursive: true });
console.log(`access token: ${token}`);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/** Serves dist, index.html for any path without a file, as Cloudflare Pages does. `no-cache`, so only the worker can answer offline. */
function serve() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    let file = join(dist, path);
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(readFileSync(file));
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done(server)));
}

/** As rowShape() in vite.config.ts computes it. */
const shape = createHash('sha256')
  .update(readFileSync(new URL('../../src/domain/types.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n'))
  .digest('hex')
  .slice(0, 12);

// The demo backend's keys (nestead:<family>:<name>) as the copy's collection names.
const NAMES = { members: 'members', columns: 'columns', tasks: 'tasks', recipes: 'recipes', diet: 'dietProfiles', list: 'listItems', listGroups: 'listGroups', shows: 'shows' };
const FAMILY = 'demo-family';
const typical = JSON.parse(readFileSync(dataArg, 'utf8')).typical;
const rows = Object.fromEntries(Object.entries(typical).map(([key, list]) => [NAMES[key.split(':')[2]], list]));
// Collections the demo data has no rows for: kept empty, as a family with none would.
rows.taskCompletions = [];
rows.addresses = [];
const user = rows.members[0].id;
const recipe = rows.recipes[1];
recipe.photoId = `${FAMILY}/offline-check.jpg`;

const SESSION = `(() => {
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = ${token === 'expired' ? 'now - 60' : 'now + 3600'};
  localStorage.setItem('sb-localhost-auth-token', JSON.stringify({
    access_token: 'stand-in', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, refresh_token: 'stand-in',
    user: { id: ${JSON.stringify(user)}, aud: 'authenticated', role: 'authenticated', email: 'offline-check@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' },
  }));
  return true;
})()`;

const SEED = `(async () => {
  const data = ${JSON.stringify({ rows, user, shape, family: { id: FAMILY, name: 'The Checkers', joinCode: 'CHECK123' }, photoId: recipe.photoId })};
  const readAt = Date.now() - 3 * 3_600_000;
  const canvas = new OffscreenCanvas(64, 64);
  const context = canvas.getContext('2d');
  context.fillStyle = '#b04a2a';
  context.fillRect(0, 0, 64, 64);
  const bytes = await (await canvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer();
  const db = await new Promise((ok, fail) => {
    const request = indexedDB.open('nestead-copy', 1);
    request.onupgradeneeded = () => { for (const name of ['rows', 'photos', 'meta']) request.result.createObjectStore(name); };
    request.onsuccess = () => ok(request.result);
    request.onerror = () => fail(request.error);
  });
  const transaction = db.transaction(['rows', 'photos', 'meta'], 'readwrite');
  const meta = transaction.objectStore('meta');
  meta.put(data.user, 'user');
  meta.put(data.shape, 'shape');
  // Each rows record and the family carry the row shape that saved them (indexedDbCopy.ts).
  meta.put({ shape: data.shape, value: data.family }, 'family');
  for (const [name, list] of Object.entries(data.rows)) {
    const newest = list.reduce((max, row) => (max === null || row.updatedAt > max ? row.updatedAt : max), null);
    transaction.objectStore('rows').put({ shape: data.shape, value: { rows: list, readAt, newest } }, data.family.id + '/' + name);
  }
  transaction.objectStore('photos').put({ type: 'image/jpeg', bytes }, data.photoId);
  await new Promise((ok, fail) => { transaction.oncomplete = ok; transaction.onerror = () => fail(transaction.error); });
  db.close();
  return true;
})()`;

const results = { token };
let failed = false;
function check(name, ok, detail = '') {
  results[name] = { ok, detail };
  if (!ok) failed = true;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  (${detail})`}`);
}

/** Polls `expression` in the page until it is truthy; the page's performance.now() then, or null after `ms`. */
async function when(cdp, expression, ms = 15_000) {
  const start = Date.now();
  for (;;) {
    const at = await cdp.evaluate(`(async () => (${expression}) ? performance.now() : 0)()`).catch(() => 0);
    if (at > 0) return Math.round(at);
    if (Date.now() - start > ms) return null;
    await new Promise((done) => setTimeout(done, 50));
  }
}

/** The page as it is, saved as <shots>/<name>.png; never fails the run. */
async function shoot(cdp, name) {
  if (shots === null) return;
  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
  } catch (error) {
    console.log(`(no screenshot ${name}: ${error.message})`);
  }
}

const text = (needle) => `document.body.innerText.includes(${JSON.stringify(needle)})`;

/** How many rows records the device copy holds, as an expression for when(). */
const SAVED_ROWS = `await new Promise((ok, fail) => {
  const request = indexedDB.open('nestead-copy');
  request.onerror = () => fail(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const count = db.transaction('rows', 'readonly').objectStore('rows').count();
    count.onsuccess = () => { db.close(); ok(count.result); };
    count.onerror = () => { db.close(); fail(count.error); };
  };
})`;

let server = await serve();
const origin = `http://127.0.0.1:${port}`;
const { cdp, close } = await launchChrome({ profileRoot });
try {
  // 1. Signed out, online: the worker keeps the page and the whole build.
  await cdp.navigate(`${origin}/`);
  await cdp.evaluate('navigator.serviceWorker.ready.then(() => true)');
  const files = readdirSync(join(dist, 'assets')).length + 1;
  const kept = await when(cdp, `(await caches.open('nestead-shell-v1').then((c) => c.keys())).length >= ${files}`, 60_000);
  check('the worker keeps the whole build', kept !== null, `${files} entries`);

  // 2. Signed in, no copy: what main shows offline. An expired token makes the
  // session wait out supabase-js's start-up refresh first.
  await cdp.evaluate(SESSION);
  await cdp.navigate(`${origin}/`);
  const loadFailed = await when(cdp, text('Couldn’t load this'), 60_000);
  check('without a copy: LoadFailed, as before', loadFailed !== null, `${loadFailed} ms`);

  // 3. The copy an earlier online visit would have left.
  await cdp.evaluate(SEED);

  // 4. No server at all: page, files and rows from the device.
  await new Promise((done) => server.close(done));
  await cdp.navigate(`${origin}/`);
  const board = await when(cdp, `document.querySelector('[data-task-id]')`);
  check('offline launch draws the board from the copy', board !== null, `${board} ms`);
  const banner = await when(cdp, text('Offline · showing this device’s copy'), 6_000);
  check('the offline banner shows', banner !== null, `${banner} ms`);
  if (banner !== null) await shoot(cdp, 'board-offline-en');

  // 5. Other pages, each a full launch with no server.
  await cdp.navigate(`${origin}/lists`);
  check('the shopping list opens', (await when(cdp, text(rows.listItems[0].name))) !== null);
  await cdp.navigate(`${origin}/recipe/${recipe.id}`);
  const recipeShown = await when(cdp, `document.querySelector('img[src^="blob:"]') && ${text(recipe.title)}`);
  check('a recipe opens with its kept photo', recipeShown !== null);
  if (recipeShown !== null) await shoot(cdp, 'recipe-offline');
  await cdp.navigate(`${origin}/recipe/${recipe.id}/cook`);
  const cook = await when(cdp, `!${text('Couldn’t load this')} && !${text('Something went wrong')} && document.querySelector('main').innerText.length > 40`);
  check('cook mode opens', cook !== null);
  if (cook !== null) await shoot(cdp, 'cook-offline');
  await cdp.navigate(`${origin}/shows`);
  // The list is paged and sorted, so the first row need not be on the first page: any show's title will do.
  const showsOpen = await when(cdp, `${JSON.stringify(rows.shows.map((row) => row.title))}.some((title) => document.body.innerText.includes(title))`);
  check('Shows opens', showsOpen !== null);
  if (showsOpen === null) console.log((await cdp.evaluate('document.body.innerText')).slice(0, 600));
  await cdp.evaluate(`localStorage.setItem('nestead:device:pref:locale', JSON.stringify('he')), true`);
  await cdp.navigate(`${origin}/`);
  const hebrew = await when(cdp, `document.documentElement.lang === 'he' && document.querySelector('[data-task-id]') && ${text('אין חיבור')}`);
  check('the board opens in Hebrew', hebrew !== null);
  if (hebrew !== null) await shoot(cdp, 'board-offline-he');
  await cdp.evaluate(`localStorage.removeItem('nestead:device:pref:locale'), true`);

  // 6. A tick offline is undone, and says so. The write's session check waits on the expired token's refresh.
  await cdp.navigate(`${origin}/`);
  await when(cdp, `document.querySelector('[data-task-id]')`);
  await cdp.evaluate(`document.querySelector('button[aria-label^="Done: "]').click(), true`);
  const tickedAt = Date.now();
  const unsaved = await when(cdp, text('Not saved: you’re offline'), 60_000);
  check('a tick offline says Not saved', unsaved !== null, `${Date.now() - tickedAt} ms after the tick`);
  if (unsaved !== null) await shoot(cdp, 'not-saved');

  // 7. Sign out offline. A fresh launch, so with an expired token supabase-js's
  // start-up refresh is still out and its own sign-out would wait on it, then
  // fail: the app ends the session on the device within TOKEN_TIMEOUT_MS (8 s).
  await cdp.navigate(`${origin}/`);
  await when(cdp, `document.querySelector('[data-task-id]')`);
  const before = await cdp.evaluate(`(async () => ${SAVED_ROWS})()`);
  await cdp.evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Sign out')?.click(), true`);
  const signOutAt = Date.now();
  const signedOut = await when(cdp, `document.querySelector('input[type="email"]')`, 30_000);
  const signInShown = Date.now() - signOutAt;
  const wiped = await when(cdp, `(${SAVED_ROWS}) === 0 && localStorage.getItem('sb-localhost-auth-token') === null`, 5_000);
  check(
    'Sign out offline: the sign-in screen, no rows kept, no stored session',
    signedOut !== null && wiped !== null,
    `sign-in ${signInShown} ms after the click; rows records ${before} before, ${wiped === null ? 'some' : 0} after`,
  );
  if (signedOut !== null) await shoot(cdp, 'signed-out');

  // Back online: the server answers the page again (Supabase still does not).
  server = await serve();
} finally {
  await close();
  server.close();
}

if (out !== null) writeFileSync(out, `${JSON.stringify(results, null, 2)}\n`);
process.exit(failed ? 1 : 0);
