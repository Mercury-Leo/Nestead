import { membersOnly, supabaseMembers } from '../../server/member';
import { createSearchHandler } from '../../server/search';

/**
 * Cloudflare Pages Function at /api/search, deployed alongside import.ts. The
 * Tavily key is a secret on the Pages project, TAVILY_API_KEY, and reaches the
 * function through its environment. All the work is in server/search/. Members
 * only (server/member/), since the month's searches are shared by every family.
 */
interface Env {
  TAVILY_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

export const onRequest = ({ request, env }: { request: Request; env: Env }): Promise<Response> =>
  membersOnly(createSearchHandler({ apiKey: env.TAVILY_API_KEY }), supabaseMembers({ url: env.SUPABASE_URL, key: env.SUPABASE_ANON_KEY }))(request);
