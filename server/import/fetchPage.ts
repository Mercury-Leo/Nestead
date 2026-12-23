import { checkUrl } from './guard';
import type { ImportError, ImportOptions } from './types';

const MAX_REDIRECTS = 5;

type Message = Pick<Response, 'headers' | 'body'>;

/**
 * A body's bytes, or 'too-large' past `maxBytes`: refused unread when its Content-Length says so,
 * otherwise read a chunk at a time and the stream cancelled as soon as it passes the cap, so a
 * body with no Content-Length is never held whole.
 */
async function readBytes(message: Message, maxBytes: number): Promise<Uint8Array | 'too-large'> {
  const declared = Number(message.headers.get('content-length') ?? '0');
  if (declared > maxBytes) return 'too-large';
  if (message.body === null) return new Uint8Array();
  const reader = message.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return 'too-large';
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all;
}

/** A request's body as UTF-8 text, within the same cap. Reads the request bodies of `../ai/`. */
export async function readCapped(message: Message, maxBytes: number): Promise<string | 'too-large'> {
  const bytes = await readBytes(message, maxBytes);
  return bytes === 'too-large' ? bytes : new TextDecoder('utf-8').decode(bytes);
}

/** How far into a page its charset is looked for. */
const CHARSET_WITHIN = 4096;

/**
 * A page as text. Older Hebrew sites still send windows-1255, which read as UTF-8 is all
 * replacement characters. Bytes that are valid UTF-8 are UTF-8, whatever the page says: text in
 * an older charset practically never is by chance. Anything else is read in the charset the
 * Content-Type header names, or else a `<meta>` tag near the top, and as UTF-8 when neither
 * names one the runtime knows.
 */
function decodePage(bytes: Uint8Array, contentType: string | null): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Not UTF-8, or not all of it.
  }
  const top = new TextDecoder('windows-1252').decode(bytes.subarray(0, CHARSET_WITHIN));
  const named = /charset\s*=\s*["']?([^\s"';]+)/i.exec(contentType ?? '') ?? /<meta\s[^<>]*charset\s*=\s*["']?([^\s"';/>]+)/i.exec(top);
  try {
    return new TextDecoder(named?.[1] ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** Fetches a page, re-checking every redirect against the guard, within the time and size limits. */
export async function fetchPage(start: string, options: Required<Pick<ImportOptions, 'timeoutMs' | 'maxBytes'>> & ImportOptions): Promise<{ html: string; url: string } | ImportError> {
  const doFetch = options.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    let url = start;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const problem = await checkUrl(url, options.resolveHost);
      if (problem !== null) return problem;
      const response = await doFetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'text/html,application/xhtml+xml',
          'user-agent': 'Mozilla/5.0 (compatible; NesteadRecipeImport/1.0)',
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (location === null) return 'fetch-failed';
        url = new URL(location, url).toString();
        continue;
      }
      if (!response.ok) return 'fetch-failed';
      const bytes = await readBytes(response, options.maxBytes);
      if (bytes === 'too-large') return 'too-large';
      return { html: decodePage(bytes, response.headers.get('content-type')), url };
    }
    return 'fetch-failed';
  } catch (error) {
    return controller.signal.aborted ? 'timeout' : error instanceof Error && error.name === 'AbortError' ? 'timeout' : 'fetch-failed';
  } finally {
    clearTimeout(timer);
  }
}
