# server/member
The door in front of the routes that spend a shared allowance: only someone signed in and in a family gets through. Search and Shows use it.

## Files
| File | Responsibility |
| --- | --- |
| `index.ts` | The public surface: `membersOnly()`, `supabaseMembers()` and the types. |
| `gate.ts` | `membersOnly(handler, check)`: the handler, for members only. `supabaseMembers({ url, key })`: the check against Supabase, or `undefined` when either is not set. |
| `bearer.ts` | `bearer(request)`: the token in `Authorization: Bearer …`, or null when there is none or it holds anything but JWT characters. Also used by `../ai/handler.ts`. |
| `member.test.ts` | Who gets through, every refusal, and what is sent to Supabase. |

## How it works
- The browser sends the member's Supabase access token (`../../src/auth/memberHeaders.ts`). The gate asks Supabase for that member's family with the token itself (`current_family_id()`, through `postgrestStore().familyId()` in `../ai/store.ts`), so the database decides and nothing here decodes the token.
- Refusals are `{ error }` with `no-store`: `unauthorized` 401 (no token, one Supabase refuses, or a person in no family), `unavailable` 503 (Supabase could not be asked within 10 s), `not-configured` 503 (no Supabase URL or key, so nobody gets through).
- A refused request never reaches the route, so it spends nothing. One let through costs one extra call to Supabase.

## Connections
- Uses: `../ai/store.ts` (the one file in `server/` that names the database's functions).
- Used by: `../../functions/api/search.ts`, `../../functions/api/shows.ts`, `../../vite.config.ts`, and `../ai/handler.ts` (`bearer()` only).
- Variables: `SUPABASE_URL` and `SUPABASE_ANON_KEY` on the Pages project, the same two the AI routes use. The dev server passes the app's `VITE_SUPABASE_*`.

## Rules & gotchas
- Missing settings close the door, never open it: without the two variables Search and Shows answer `not-configured` to everyone.
- The demo has no accounts, so `../../vite.config.ts` gates only when `VITE_BACKEND` is `supabase`.
- Never log the token or an error's message.
- `/api/import` and `/api/places` stay open: neither spends an allowance of ours. Put a new route that does behind `membersOnly()`, in its Pages Function and in `vite.config.ts` alike.

## Tests
`member.test.ts`: a member let through, with their own token sent to Supabase; no token, a malformed one, a refused one and a person in no family turned away with the route never called; Supabase failing or not set up.
