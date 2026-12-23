import { membersOnly, supabaseMembers } from '../../server/member';
import { createShowsHandler, defaultShowsProvider } from '../../server/shows';
import type { ShowsEnv } from '../../server/shows';

/**
 * Cloudflare Pages Function at /api/shows, deployed alongside search.ts. The
 * service is chosen in server/shows/provider.ts; its key is a secret on the
 * Pages project (OMDB_API_KEY today) and reaches the function through its
 * environment. All the work is in server/shows/. Members only
 * (server/member/), since the day's lookups are shared by every family.
 */
interface Env extends ShowsEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

export const onRequest = ({ request, env }: { request: Request; env: Env }): Promise<Response> =>
  membersOnly(createShowsHandler({ provider: defaultShowsProvider(env) }), supabaseMembers({ url: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY }))(request);
