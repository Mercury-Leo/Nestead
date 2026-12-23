# auth
Who is signed in and which family's `DataStore` they get: two interchangeable sessions behind one `useSession()`. Nothing here knows which backend is underneath, except `session.tsx`, which names it.

## Files
| File | Responsibility |
| --- | --- |
| `session.tsx` | `Session` type (with `ai`, and `Family` re-exported from `../data/types.ts`), `useSession()`, and `SessionProvider`: the swap point, which picks a session and backend by `VITE_BACKEND`. |
| `demoSession.tsx` | Local backend: family `demo-family`, members Alex and Sam, "I am" per tab in sessionStorage; seeds columns and the demo kitchen. |
| `accountSession.tsx` (+ `accountSession.test.tsx`) | `AccountSession`: real sign-in over any backend's `Account`. Phases: loading, signedOut, recovering, noFamily, failed, ready. |
| `memberHeaders.ts` | `memberHeaders(token)`: the `Authorization` header for Nestead's members-only routes (`/api/search`, `/api/shows`), or null when nobody is signed in. |
| `openFamily.ts` | `openFamily()`: membership plus a cached, preloading store and the new-family setup, reusing a store already `Started` for the family; `lastFamilyOf()` and `rememberFamily()`, the device's guess. |
| `invite.ts` (+ `invite.test.ts`) | `/join/<code>` links: `captureInvite()`, `pendingInvite()`, `clearInvite()`, `inviteLink()`. |
| `useInviteFamily.ts` | Names the family behind an invite code through `Account.inviteFamilyName()`. |
| `auth.css` | Global `.gate` styles for the screens below, imported last in `main.tsx`. |
| `screens/SignIn.tsx` | Email and password sign-in, sign-up, forgotten password, remember-me. |
| `screens/JoinOrCreate.tsx` | Signed in but in no family: `Account.joinFamily()` or `createFamily()`. |
| `screens/SetNewPassword.tsx` | After a recovery link: `Account.setPassword()`. |

## How it works
- `SessionProvider` compares `import.meta.env.VITE_BACKEND` directly, so a Supabase build leaves `DemoSession` and the demo seed out of the bundle; an unknown value throws (`session.tsx`). With `supabase` it renders `<AccountSession account={supabaseAccount()}>`.
- `AccountSession` and the screens it shows talk only to the `Account` they are given (`../data/types.ts`); the screens get it as a prop.
- `resolve()` calls `openFamily()`, which reads membership and returns `withCache(account.openStore(...))` with `preloadStore()` already running and `seedDefaultColumns()` and `ensureKitchen()` under way. With a family, `resolve()` clears the pending invite, remembers the family for this user on this device, and waits for that setup (`accountSession.tsx`, `openFamily.ts`).
- On a device that has opened the app before, `openFamily()` starts the remembered family's store while membership is being read, which saves a round trip on launch. If membership names another family, that store is dropped and a new one starts. A user belongs to one family at most, so the backend shows a stale guess no rows and refuses its setup writes (`openFamily.ts`).
- `Session.ai` is `Ready`'s view of the `Account`'s AI methods: `token()` is the access token for Nestead's own `/api/ai` routes, and `status()`, `clearKey()` and `setModel()` read and change the family's AI settings, never the key. It is memoised on the account and built before `Ready`'s `me === null` early return, since a hook cannot follow a conditional return (`accountSession.tsx`).
- `Session.token` is the same function on its own, for the other members-only routes: Search online and Shows pass it to their clients, which send it through `memberHeaders()`. The demo has none, and its dev server asks for none (`../../server/member/`).
- `Ready` shows Loading until the person's own member row arrives, or `LoadFailed` with Try again while the members read fails; before, a failed read left Loading up for good (`accountSession.tsx`).
- Opening the family can fail: membership unread, or setup refused. Then the phase is `failed`, which shows `LoadFailed` and tries again after `retryDelay()` (1, 2, 5, 10, then every 30 s) and whenever `onComeBack()` fires (`../data/retry.ts`); Try again shows Loading and tries at once. Until 2026-10-10 a failure left Loading up until the next auth event (`accountSession.tsx`).
- A try after a failure carries on with the store the first one started (the `Started` map, per user): a second store for the same family would ask realtime for channels the first still holds, and setup runs again only if it failed (`openFamily.ts`).
- With a device copy (`copies`, from `session.tsx`: `deviceCopies()`), a launch that finds the family this device saved opens at once (`openSavedFamily()`, setup not awaited) and checks membership behind the app (`confirm()`, `retryUntil()`): the same family refreshes it and clears a pending invite (only then: someone who has left needs it on the join screen), none or another clears the copy and resolves again. "Remember me" off: no copy, and any is deleted. Signed out: the copy is deleted. The family is saved when membership answers and when the join code is rotated or the family re-read (`accountSession.tsx`, `../data/offline/`).
- A launch that cannot renew the session for want of a connection is still signed in: `Account.watchUser()` names the stored session's user, so with no saved family `resolve()` fails on its reads and the phase is `failed` (LoadFailed, retrying), not `signedOut`; with one, the app has already opened from the copy and never reaches `failed`. Until 2026-10-27 that showed the sign-in screen after about 30 s offline, and Loading for good over a connection that hung (`../data/supabase/supabaseAccount.ts`, `../data/supabase/timeLimits.ts`).
- `resolvedFor` keeps the store across repeat auth events for the same user (startup, hourly refresh) instead of rebuilding it and its channels (`accountSession.tsx`).
- A recovery link is read once, before `watchUser()` (`Account.takeRecoveryLink()`), and holds the phase on `SetNewPassword`; so does a change `watchUser()` flags as recovery (`accountSession.tsx`).
- `main.tsx` calls `captureInvite()` before the router reads the address; the code waits in localStorage until the person is in a family (`invite.ts`).

## Connections
- Uses: `../data/` (`Account`, `withCache`, `preloadStore`, `useCollection`, `createLocalStore` for the demo), `../data/supabase/supabaseAccount.ts` (`session.tsx` only), `../features/board/defaultColumns.ts`, `../features/larder/setup.ts`, `../features/larder/seed/seedKitchen.ts`.
- Used by: `../main.tsx`, `../app/`, and every screen through `useSession()`.

## Rules & gotchas
- Screens depend on the `Session` shape: `setMe` exists only in demo mode; `family`, `rotateJoinCode`, `refreshFamily`, `token` and `ai` only with real accounts, so AI reading is off in the demo (`session.tsx`).
- `families` is not in the realtime publication, so a code rotated elsewhere appears only through `refreshFamily()` (`session.tsx`).
- The remembered family (`lastFamily`) is only a head start: it never opens by itself, nothing shows from it until membership confirms it, and it must never decide what a user may see; RLS does that (`openFamily.ts`). It lives in the device preference `lastFamily`, keyed by user id, and is cleared when membership finds no family. The saved family (the device copy) is another thing: it does open first, before membership answers, because the backend named it for this user on an earlier visit, and `confirm()` checks it behind the app (`accountSession.tsx`).
- Nothing in this folder but `session.tsx` may import a backend's adapter; `../data/boundary.test.ts` fails otherwise. Error messages the screens show come from the `Account` as is, so a new backend changes their wording.
- Pass `copies` as the same object every render (`deviceCopies()` is a singleton): a new one re-subscribes `watchUser`.
- `supabaseAccount()` throws without `VITE_SUPABASE_*`, so it is called only in the `supabase` branch of `SessionProvider`.

## Tests
`invite.test.ts` (jsdom): link format, capture, keeping query and hash, clearing. `accountSession.test.tsx` (jsdom): `AccountSession` over an in-memory `Account` and the local store: sign-in screen, creating a family through to the app, a rotated code, the AI calls reaching the account, a recovery link, signing out, a failed membership read that opens on Try again, and one that opens by itself when the connection comes back, with the store it started (`openStore` called once). With a device copy: the saved family opens before membership answers and with no connection, the join screen when the user has left, the family the backend names when they moved, nothing kept unless remembered, the family saved and deleted on signing out, and a pending invite kept until membership confirms the saved family (and kept for the join screen when it does not). The Supabase `Account` itself is tested live in `../data/supabase/`.
