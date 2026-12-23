import { postgrestStore } from '../ai/store';
import { bearer } from './bearer';

const TIMEOUT_MS = 10_000;

/** Whether a token belongs to someone in a family. It throws when nobody could be asked. */
export type MemberCheck = (token: string) => Promise<boolean>;

/** What the gate answers instead of the route: `{ error: MemberError }`. */
export type MemberError = 'unauthorized' | 'unavailable' | 'not-configured';

const STATUS: Record<MemberError, number> = { unauthorized: 401, unavailable: 503, 'not-configured': 503 };

function refuse(error: MemberError): Response {
  return new Response(JSON.stringify({ error }), {
    status: STATUS[error],
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * The check against Supabase, or undefined when the project is not set, which
 * membersOnly() turns into a closed door. It asks through the AI routes' store
 * (../ai/store.ts), the one file here that names the database's functions.
 */
export function supabaseMembers(options: { url?: string; key?: string; fetch?: typeof fetch; timeoutMs?: number }): MemberCheck | undefined {
  const url = options.url?.trim() ?? '';
  const key = options.key?.trim() ?? '';
  if (url === '' || key === '') return undefined;
  return async (token) => {
    const family = await postgrestStore({ url, key, token, fetch: options.fetch ?? fetch, timeoutMs: options.timeoutMs ?? TIMEOUT_MS }).familyId();
    return family !== null && family !== 'unauthorized';
  };
}

/** `handler`, for people signed in and in a family only. Without a check nobody gets through. */
export function membersOnly(handler: (request: Request) => Promise<Response>, check: MemberCheck | undefined): (request: Request) => Promise<Response> {
  return async (request) => {
    if (check === undefined) return refuse('not-configured');
    const token = bearer(request);
    if (token === null) return refuse('unauthorized');
    try {
      if (!(await check(token))) return refuse('unauthorized');
    } catch {
      // The message is not logged: it could carry a request detail.
      return refuse('unavailable');
    }
    return handler(request);
  };
}
