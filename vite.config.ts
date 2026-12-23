/// <reference types="vitest" />
import { lookup } from 'node:dns/promises';
import type { IncomingMessage } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import type { Connect, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createAiHandler } from './server/ai';
import { createImportHandler } from './server/import';
import { membersOnly, supabaseMembers } from './server/member';
import { createPlacesHandler, defaultAddressProvider } from './server/places';
import { createSearchHandler } from './server/search';
import { createShowsHandler, defaultShowsProvider } from './server/shows';

/**
 * /api/import, /api/search, /api/shows, /api/places and /api/ai under
 * `npm run dev` and `vite preview`: the same handlers the Pages Functions run
 * in production. Import and AI are given Node's DNS, so they can also refuse
 * names that resolve to private addresses. Search is given the Tavily key from
 * .env.local, Shows its service's key (chosen in server/shows/provider.ts), and
 * AI its own keys and secret; without a VITE_ prefix they stay out of the
 * bundle. AI reaches Supabase through the project the app itself uses, and so
 * do Search and Shows, which are for members only (server/member/); the demo
 * has no accounts, so there they are open. Places needs no key: its service is
 * chosen in server/places/provider.ts.
 */
function apiRoutes(env: Record<string, string>): Plugin {
  const resolveHost = async (host: string): Promise<string[]> => (await lookup(host, { all: true })).map((entry) => entry.address);
  const members = supabaseMembers({ url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_ANON_KEY });
  const gated = (handler: (request: Request) => Promise<Response>) => (env.VITE_BACKEND === 'supabase' ? membersOnly(handler, members) : handler);
  const routes = [
    { path: '/api/import', failed: 'fetch-failed', handler: createImportHandler({ resolveHost }) },
    { path: '/api/search', failed: 'search-failed', handler: gated(createSearchHandler({ apiKey: env.TAVILY_API_KEY })) },
    { path: '/api/shows', failed: 'failed', handler: gated(createShowsHandler({ provider: defaultShowsProvider(env) })) },
    { path: '/api/places', failed: 'places-failed', handler: createPlacesHandler({ provider: defaultAddressProvider() }) },
    {
      path: '/api/ai',
      failed: 'unavailable',
      // Locally the function reaches Supabase through the same project the app uses.
      handler: createAiHandler({
        resolveHost,
        openRouterKey: env.OPENROUTER_API_KEY,
        freeModels: env.OPENROUTER_FREE_MODELS,
        keySecret: env.AI_KEY_SECRET,
        supabaseUrl: env.VITE_SUPABASE_URL,
        supabaseKey: env.VITE_SUPABASE_ANON_KEY,
      }),
    },
  ];

  const readBody = (req: IncomingMessage): Promise<Buffer> =>
    new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });

  const mount = (middlewares: Connect.Server): void => {
    for (const { path, failed, handler } of routes) {
      middlewares.use(path, (req, res) => {
        void (async () => {
          const body = req.method === 'POST' ? new Uint8Array(await readBody(req)) : undefined;
          const authorization = req.headers.authorization;
          const request = new Request(`http://localhost${req.originalUrl ?? req.url ?? path}`, {
            method: req.method,
            headers: {
              'content-type': req.headers['content-type'] ?? 'application/json',
              ...(typeof authorization === 'string' ? { authorization } : {}),
            },
            body,
          });
          const response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        })().catch(() => {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: failed }));
        });
      });
    }
  };

  return {
    name: 'nestead-api',
    configureServer(server) {
      mount(server.middlewares);
    },
    configurePreviewServer(server) {
      mount(server.middlewares);
    },
  };
}

/**
 * Defines __ROW_SHAPE__, a fingerprint of the row types in
 * src/domain/types.ts. The device copy (src/data/offline/) is stamped with it,
 * and a copy saved under another fingerprint is dropped rather than shown to
 * screens written for other rows. Builds, the dev server and tests alike.
 * Line endings are normalised, so a Windows checkout and CI agree.
 */
function rowShape(): Plugin {
  const types = readFileSync(fileURLToPath(new URL('./src/domain/types.ts', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
  const shape = createHash('sha256').update(types).digest('hex').slice(0, 12);
  return { name: 'nestead-row-shape', config: () => ({ define: { __ROW_SHAPE__: JSON.stringify(shape) } }) };
}

/**
 * Gives every build an id: in the bundle as __APP_VERSION__, and beside it as
 * version.json, which a tab left open across a deploy reads to learn that it
 * runs an old build and should reload (src/app/update.ts). Builds only: the
 * dev server and tests have neither, and the check stays off there. The id is
 * when the build ran, so a rebuild of the same commit also counts as new.
 */
function buildVersion(): Plugin {
  const version = new Date().toISOString();
  return {
    name: 'nestead-build-version',
    apply: 'build',
    config: () => ({ define: { __APP_VERSION__: JSON.stringify(version) } }),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ version })}\n` });
    },
  };
}

/** Fonts the app can open without: old .woff copies no browser with a service worker asks for, and scripts it is not offered in. */
const FONTS_ON_DEMAND = /\.woff$|-(?:arabic|vietnamese)-[^/]*\.woff2$/;

/**
 * Lists the build's files under /assets/ in index.html, in a JSON
 * script tag the service worker reads (`buildFiles()` in
 * src/app/shellCache.ts). It keeps them all after the page, so every page
 * opens offline, and the kept page always names its own build's files. The
 * fonts above are left out: one is fetched when text on screen needs it, and
 * the browser's own cache keeps it from then on. Builds only.
 */
function buildFileList(): Plugin {
  return {
    name: 'nestead-build-files',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        const files = Object.keys(context.bundle ?? {})
          .filter((name) => name.startsWith('assets/') && !FONTS_ON_DEMAND.test(name))
          .map((name) => `/${name}`)
          .sort();
        return [{ tag: 'script', attrs: { type: 'application/json', id: 'nestead-build-files' }, children: JSON.stringify(files), injectTo: 'body' }];
      },
    },
  };
}

/**
 * Tells the browser what the app's page may load, in a Content-Security-Policy
 * tag at the top of index.html, so a script that got into the page some other
 * way neither runs nor sends anything out. Scripts: the build's own files, and
 * the inline ones in index.html, each named by its hash. Requests: this site
 * and the Supabase project (https and realtime). Pictures: from anywhere, since
 * recipes and posters link to other sites. Styles may be inline, as React
 * writes some. A new service called from the browser needs its host here, and
 * only a build shows that it is missing: the dev server has no policy.
 * Who may frame the page is a header (public/_headers): a tag cannot say it.
 */
function contentPolicy(supabaseUrl: string | undefined): Plugin {
  const backend = (supabaseUrl ?? '').trim() === '' ? [] : [new URL(supabaseUrl as string).origin];
  return {
    name: 'nestead-content-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // The browser hashes a script with its line endings normalised, whatever the checkout has.
        const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => {
          const digest = createHash('sha256').update((code as string).replace(/\r\n/g, '\n')).digest('base64');
          return `'sha256-${digest}'`;
        });
        const content = [
          `default-src 'self'`,
          `script-src 'self' ${hashes.join(' ')}`,
          `style-src 'self' 'unsafe-inline'`,
          `img-src 'self' data: blob: https: http:`,
          `font-src 'self' data:`,
          ['connect-src', `'self'`, ...backend, ...backend.map((origin) => origin.replace(/^http/, 'ws'))].join(' '),
          `object-src 'none'`,
          `frame-src 'none'`,
          `base-uri 'none'`,
          `form-action 'self'`,
        ].join('; ');
        return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }];
      },
    },
  };
}

/**
 * Builds src/app/sw.ts to /sw.js, the service worker that opens the app from a
 * kept copy when the network hangs (src/app/shellCache.ts). The browser fetches a
 * worker by a fixed name and runs it as one classic script, so the build fails
 * if it would import another file. Builds only, like the worker's registration.
 */
function serviceWorker(): Plugin {
  return {
    name: 'nestead-service-worker',
    apply: 'build',
    buildStart() {
      this.emitFile({ type: 'chunk', id: fileURLToPath(new URL('./src/app/sw.ts', import.meta.url)), fileName: 'sw.js' });
    },
    generateBundle(_options, bundle) {
      const worker = bundle['sw.js'];
      if (worker?.type !== 'chunk' || worker.imports.length > 0 || worker.dynamicImports.length > 0) {
        this.error('sw.js must be one file that imports nothing: src/app/sw.ts may import only src/app/shellCache.ts, which nothing else imports.');
      }
    },
  };
}

/**
 * Refuses a production build that would ship demo mode.
 *
 * VITE_BACKEND is inlined at build time and falls back to "local" when unset,
 * so a build from anywhere without .env.local (a fresh clone, CI) would quietly
 * deploy the no-accounts demo: pick-who-you-are, data in the browser only. For
 * a deliberate demo build, use another mode: `npx vite build --mode demo`.
 */
function requireRealBackend(mode: string): void {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const problems: string[] = [];

  if (env.VITE_BACKEND !== 'supabase') {
    problems.push(`VITE_BACKEND is ${env.VITE_BACKEND === undefined ? 'unset' : `"${env.VITE_BACKEND}"`}, not "supabase"`);
  }
  for (const name of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
    if ((env[name] ?? '').trim() === '') problems.push(`${name} is empty`);
  }

  if (problems.length > 0) {
    throw new Error(
      `Refusing a production build that would ship demo mode:\n  - ${problems.join('\n  - ')}\n` +
        'Set them in .env.local or the build environment. For a deliberate demo build, run `npx vite build --mode demo`.',
    );
  }
}

export default defineConfig(({ command, mode }) => {
  if (command === 'build' && mode === 'production') requireRealBackend(mode);
  // Every variable, for the server side only: envPrefix below still decides
  // what reaches the bundle.
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react(), apiRoutes(env), rowShape(), buildVersion(), buildFileList(), contentPolicy(env.VITE_BACKEND === 'supabase' ? env.VITE_SUPABASE_URL : undefined), serviceWorker()],
    build: {
      rollupOptions: {
        output: {
          // Libraries change far less often than the app. In chunks of their
          // own they stay cached on every device through a deploy that only
          // touched app code, instead of coming down again inside the entry.
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (/node_modules[\\/](@supabase|iceberg-js)[\\/]/.test(id)) return 'supabase';
            if (/node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) return 'react';
            if (/node_modules[\\/](i18next|react-i18next|html-parse-stringify|void-elements)[\\/]/.test(id)) return 'i18n';
            return undefined;
          },
        },
      },
    },
    // SUPABASE_TEST_* live in .env.test, which Vite only loads in test mode, so
    // they never reach a production build. Do not put them in .env.local, which
    // IS loaded for builds and would inline them into the public bundle.
    envPrefix: ['VITE_', 'SUPABASE_TEST_'],
    test: {
      environment: 'jsdom',
    },
  };
});
