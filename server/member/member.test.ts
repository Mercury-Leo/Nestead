// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { bearer, membersOnly, supabaseMembers } from '.';

const TOKEN = 'eyJmember.token.sig';
const FAMILY = '11111111-1111-4111-8111-111111111111';

const ask = (authorization?: string): Request =>
  new Request('http://localhost/api/search?q=soup', { headers: authorization === undefined ? {} : { authorization } });

const route = () => vi.fn(async (_request: Request) => new Response(JSON.stringify({ results: [] }), { status: 200 }));

/** Supabase answering current_family_id() with this body and status. */
const supabase = (body: unknown, status = 200) => vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));

const members = (fetch: ReturnType<typeof supabase>) => supabaseMembers({ url: 'https://proj.supabase.co', key: 'sb_publishable_x', fetch });

describe('bearer', () => {
  it('reads the token, with the scheme in any case', () => {
    expect(bearer(ask(`Bearer ${TOKEN}`))).toBe(TOKEN);
    expect(bearer(ask(`bearer ${TOKEN}`))).toBe(TOKEN);
  });

  it('is null for no header, another scheme, or anything a token cannot hold', () => {
    for (const header of [undefined, '', 'Bearer', 'Basic abc', TOKEN, `Bearer ${TOKEN} extra`, 'Bearer a"b']) expect(bearer(ask(header)), header).toBeNull();
  });
});

describe('membersOnly', () => {
  it('lets a member through, asked with their own token and the publishable key', async () => {
    const handler = route();
    const fetch = supabase(FAMILY);
    const response = await membersOnly(handler, members(fetch))(ask(`Bearer ${TOKEN}`));
    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://proj.supabase.co/rest/v1/rpc/current_family_id');
    expect(init?.headers).toMatchObject({ apikey: 'sb_publishable_x', authorization: `Bearer ${TOKEN}` });
  });

  it('refuses a request with no token, and asks nobody', async () => {
    const handler = route();
    const fetch = supabase(FAMILY);
    const response = await membersOnly(handler, members(fetch))(ask());
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'unauthorized' });
    expect(fetch).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it('refuses a token Supabase refuses, and someone signed in but in no family', async () => {
    for (const fetch of [supabase({ message: 'JWT expired' }, 401), supabase(null)]) {
      const handler = route();
      const response = await membersOnly(handler, members(fetch))(ask(`Bearer ${TOKEN}`));
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'unauthorized' });
      expect(handler).not.toHaveBeenCalled();
    }
  });

  it('is unavailable when Supabase cannot be asked, with no detail', async () => {
    const down = vi.fn(async () => {
      throw new TypeError(`boom ${TOKEN}`);
    });
    for (const fetch of [supabase({}, 500), down as unknown as ReturnType<typeof supabase>]) {
      const handler = route();
      const response = await membersOnly(handler, members(fetch))(ask(`Bearer ${TOKEN}`));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: 'unavailable' });
      expect(handler).not.toHaveBeenCalled();
    }
  });

  it('keeps everybody out when the Supabase project is not set', async () => {
    expect(supabaseMembers({})).toBeUndefined();
    expect(supabaseMembers({ url: 'https://proj.supabase.co', key: ' ' })).toBeUndefined();
    const handler = route();
    const response = await membersOnly(handler, undefined)(ask(`Bearer ${TOKEN}`));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'not-configured' });
    expect(handler).not.toHaveBeenCalled();
  });
});
