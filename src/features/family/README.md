# family
The Family page (`/family`): who is in the family, and the invite link and join code that let somebody else in.

## Files
| File | Responsibility |
| --- | --- |
| `FamilyPage.tsx` (+ `FamilyPage.module.css`) | Invite link (share sheet or copy), join code, rotating the code, and the members. |
| `FamilyPage.test.tsx` | Renders this page and `../board/BoardPage.tsx` with a signed-in session's shape, since the invite copy never shows in demo mode. |

## How it works
- On mount it calls `refreshFamily()`, since `families` is not in the realtime publication and another member may have rotated the code (`FamilyPage.tsx`, `../../auth/session.tsx`).
- "New code" confirms in a `Sheet`, then calls `rotateJoinCode()`; old codes and links stop working, which only the `Sheet` explains (`FamilyPage.tsx`, `../../auth/invite.ts`).
- Share uses `navigator.share` where it exists; closing the share sheet is not treated as a failure, anything else falls back to copying (`FamilyPage.tsx`).
- This device's theme and language and the family's AI assistant are on the Settings page ([`../settings/`](../settings/README.md)); the address book is a section of its own ([`../addresses/`](../addresses/README.md)).

## Connections
- Uses: `../../auth/session.tsx`, `../../auth/invite.ts`, `../../components/` (PageHeader, ui), `../../i18n/`.
- Used by: `../../app/AppRoutes.tsx` (lazy, and not waiting for the kitchen); `../board/BoardPage.tsx` links here (its Family button, and the invite line while you are alone).

## Rules & gotchas
- In demo mode there is no `family`, `rotateJoinCode` or `refreshFamily`; the page shows a note instead of a code (`FamilyPage.tsx`).
- The invite text must keep saying the code is not a password (`family.invite.howTo`); `FamilyPage.test.tsx` checks it.

## Tests
`FamilyPage.test.tsx` (jsdom): with a family, the page shows the link, the code, the not-a-password note and New code; it is titled Family and has no theme, language or AI card; the board shows the code and a link to this page, its words inside the anchor, only while you are the only member.
