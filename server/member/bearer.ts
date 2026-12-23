/** A Supabase access token is a JWT: letters, digits and - _ . ~ + / = only, so nothing else can reach a request header. */
const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]+)$/i;

/** The access token a request carries, or null when it has none, or something that could not be one. */
export function bearer(request: Request): string | null {
  const match = BEARER.exec(request.headers.get('authorization') ?? '');
  return match === null ? null : (match[1] as string);
}
