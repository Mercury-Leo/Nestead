# i18n
Translation and locale: the i18next instance, the provider that owns language and reading direction, and Intl formatting helpers.

## Files
| File | Responsibility |
| --- | --- |
| `index.ts` | The public surface: screens import from `../i18n`, never the files below. |
| `i18n.ts` (+ `i18n.test.ts`) | i18next with English bundled; `LOCALES`, `loadLocale()`, `localeReady` (at most `LOCALE_WAIT_MS`), `readLocale()`. |
| `LocaleProvider.tsx` (+ `LocaleProvider.test.tsx`) | `LocaleProvider` and `useLocale()`: owns `lang` and `dir` on `<html>`; `setLocale()` loads, then switches; switches to the stored language when its late strings arrive. |
| `format.ts` | `formatNumber`, `formatDate`, `formatRelative`, `daysFromToday`, `formatList`, `formatListParts`, `localizeDigits`, `isolateNumber`. |
| `i18next.d.ts` | Types `t()` keys from `locales/en.json`, so an unknown key fails to compile. |
| `literals.test.ts` | Fails on English interface text written straight into code. |
| `locales/en.json` | English strings, bundled. |
| `locales/he.json` | Hebrew strings, a separate chunk fetched on first use. |

## How it works
- Other locales load through `LOADERS` (`i18n.ts`); `main.tsx` waits for `localeReady`, so a Hebrew page never shows English first. It waits `LOCALE_WAIT_MS` (3 s) at most: over a connection that hung the page stayed blank for good (2026-10-27). Past that it draws in English, left to right, and `LocaleProvider` switches to the stored language once its strings arrive, unless a language was chosen meanwhile.
- The locale is the person's choice per device, under the device preference `locale`; there is no language detector (`i18n.ts`).
- `index.html` sets `lang` and `dir` from the same key before first paint; `LocaleProvider` then takes over (`LocaleProvider.tsx`).
- In right-to-left locales `formatList()` and `isolateNumber()` add Unicode isolates, so English names and "1½" keep their order (`format.ts`).
- Each `Intl` formatter is built once per kind, locale and options and then reused; date formatters are also keyed by the UTC offset, so a device that changes time zone gets a fresh one (`format.ts`).
- The language picker is on the Settings page (`../features/settings/SettingsPage.tsx`).
- The board's strings sit in `board.*`: `board.done` (the Done fold, Clear and its confirm; `clearQuestion` has the plural forms, Hebrew's with `_two`), `board.history` (the History page: title, filter, today and yesterday, Restore, the empty state), `board.restored` (the note after a restore, with `{{title}}` and `{{column}}`), `board.newColumn` (the New column box, and `failed` under it when the column was refused), `board.icons` (the icon picker: Recently used, More and Fewer icons, and `groups.<key>`, one heading per `TASK_ICON_GROUPS` key, typed by the compiler) and the `nav.history` page label. `offline` holds the banner's lines (`banner`, with `at`, `yesterdayAt` and `on` for when the saved rows were read) and `unsaved`, the toast (`../app/OfflineBanner.tsx`, `../app/UnsavedToast.tsx`).

## Connections
- Uses: `../data/local/localStore.ts` (device preferences).
- Used by: `../main.tsx`, `../app/`, and every feature.

## Rules & gotchas
- A new language needs `locales/<code>.json`, an entry in `LOCALES` and one in `LOADERS` (`i18n.ts`); `i18n.test.ts` fails if any is missing.
- `literals.test.ts` scans `src/` except `domain/`, `data/`, `i18n/`, any `/seed/` path, `defaultColumns.ts`, `larder/labels.ts` and `*.test.ts(x)` files, all matched by path. Mark deliberate English with an `i18n:` comment.
- Only `en.json` types the keys: other locales use their own plural categories (Hebrew adds `_two`) (`i18n.ts`).
- Nothing flags a key the source no longer uses: when a string goes, delete its key (every plural form) from both locale files yourself. `i18n.test.ts` only fails when `he.json` keeps a key `en.json` dropped.
- English copy is British, and Intl formats English as `en-GB` (`LOCALES` in `i18n.ts`).
- Values are not escaped (`escapeValue: false`), and `<Trans>` parses an interpolated value for `<0>`-style tags. Text from outside the app (a page, a model, a person) goes into `<Trans>` as a child of a named slot, `<item/>` in the string with `components={{ item: <bdi>{text}</bdi> }}`, never as a value (`import.preview.cantRead`, `../features/larder/import/PreviewCard.tsx`).
- A link in a string is `<a>…</a>`, with `components={{ a: <Link to=… /> }}` or `a: <a href=… />`, never `<link>`: `<Trans>` parses strings with html-parse-stringify, which treats `link`, like `br` or `img`, as an HTML void element, so the words land after an empty anchor (`board.invite`, `import.writeYourself`).

## Tests
`i18n.test.ts`: every key the source uses exists, plural forms, no string wraps words in an HTML void element such as `<link>`, each locale file matches `en.json` (keys, placeholders, tags), `index.html` agrees with the provider, right-to-left formatting. `literals.test.ts`: the untranslated-text net and a check that it still catches strays. `LocaleProvider.test.tsx`: late Hebrew strings switch the page to Hebrew and right to left, unless English was chosen first.
