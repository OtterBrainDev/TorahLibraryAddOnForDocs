# Agent guide for the Sefaria for Google Docs add-on

You (human or AI) are working on a Google Docs add-on. This file tells
you what this codebase is, what rules are not-negotiable, which traps
to avoid, and where the canonical documents live. **Read this first;
re-read it before any large change.** Re-read it before proposing any
cross-cutting refactor. Each rule below guards against a bug that
would otherwise recur.

This guide exists twice, as `CLAUDE.md` and `AGENTS.md`, so that agents
reading either file get it. The two are identical: change one, then copy it
over the other (`cp CLAUDE.md AGENTS.md`) in the same commit.
`test/ui/agent-guides.test.js` fails if they differ.

## What this codebase is

- A **Google Docs add-on** written in Google Apps Script (V8 runtime).
- Deployed via [`clasp`](https://developers.google.com/apps-script/guides/clasp)
  from `apps-script/`. `.clasp.json` pins `rootDir` to that directory.
- Tests run in Node 22 from the repo root via `npm test`. They load
  `.gs` source with `vm.runInThisContext` (not `require`) because `.gs`
  is not a Node module format.
- **Not** a web app, not a Node.js project, not a generic JavaScript
  library. Web-app assumptions (NPM deps, `require('./file.gs')`,
  ES modules, bundlers) do not apply **to the add-on**: Apps Script has
  no module loader, and nothing under `apps-script/` may depend on a
  package.
- The one exception is the **test harness**. `linkedom` is a
  devDependency supplying the `DOMParser` that Node lacks, which the
  HTML-sanitizer tests need. It is test-only, never shipped (`clasp`
  pushes `rootDir: apps-script` and `node_modules/` is git-ignored), and
  the tests skip rather than fail when it is absent. Run `npm ci` before
  `npm test` on a fresh checkout. Adding a *second* dependency deserves
  the same scrutiny as the first.
- A second add-on, for **Google Slides**, is being started under
  `apps-script-slides/`: its own Apps Script project, sharing this one's
  Docs-free code as generated copies. See *The Slides add-on* below before
  touching it, or any file it shares.

## Hard rules (violating these has broken production)

1. **Never add a new top-level preference key without adding a default
   to the `getDefaultPreferences()` block in `apps-script/server/preferences.gs` _and_ a migration
   entry in `apps-script/migrations.gs`.** Existing users upgrade in
   place; a new opt-in flag defaulting to `false` silently disables
   behavior they had before. This was the root cause of the divine-name
   substitution regression — see the [regression log](docs/regression-log.md).
2. **Never ship a feature behind an "opt-in" flag that defaults to
   disabled for existing users.** If a flag must exist, either default
   it to `true` or write an `onOpen`/bootstrap migration that flips it
   to `true` for anyone who already had the previous behavior. The
   CHANGELOG must call out the migration loudly.
3. **Never `require('../apps-script/*.gs')` from a Node test.** It
   won't resolve, and even if it did, the `.gs` global-scope semantics
   differ from CommonJS. Use the `vm.runInThisContext` pattern shown
   in `test/tests/attribution.test.js` or the `vm.createContext` +
   `loadAppsScriptFiles` pattern in `test/tests/hebrew-preferences.test.js`.
4. **Never store a credential in `PropertiesService`.** If ephemeral
   is sufficient, use `CacheService.getUserCache()` — the existing
   session-state helpers at
   `apps-script/server/preferences.gs:getSidebarSessionState` show the
   pattern. If persistent storage is genuinely required, it belongs
   server-side (i.e. not in the add-on), bound to a real account.
5. **Never write `.innerHTML` without a one-line comment explaining
   why `textContent` won't do.** Every current `.innerHTML` assignment
   in `apps-script/**/*.html` has a justification comment on the line
   above; `pre_clasp_qc.sh` check 9 flags any new unannotated write,
   and check 9b does the same for jQuery `.html(...)`, which is the
   same sink.
   If you're adding one, either (a) refactor to `textContent` +
   `document.createElement`, or (b) add the justification comment
   next to the assignment explaining the static/escaped provenance
   of every interpolated value.
6. **Never add OAuth scopes without a PR-level justification** in
   the commit message. Scopes appear on the Marketplace consent screen
   and cannot be silently removed once users have approved them.
7. **Never pass `UserProperties` values, credentials, API keys, or
   raw user document text to `Logger.log`.** Existing call sites only
   log `error.message`, function names, and reference strings the
   user already entered — keep it that way. If you need to diagnose
   a bug, add a structured payload with known-safe fields, not a
   blanket dump.
8. **Never break an entry in `docs/rpc-surface.json`.** Every
   server-side function reachable from `google.script.run` is listed
   there with its arity. Renaming, removing, or changing arity without
   updating the snapshot is caught by `test/ui/rpc-surface.test.js`.
   If you really do need to change it, update the JSON in the same
   commit, add a row to `docs/regression-log.md`, and search the
   client HTML to update every caller.
9. **Keep text retrieval on Sefaria Texts v3 and normalize every response at
   the API boundary.** Never request text above a section without bounds. In
   the sidebar, a reference above a text's section level (a book; a part such
   as an amud of Tosafot; a heading of a book with named parts) shows its
   contents, read from Sefaria's Ref and shape data, and a book's tiers from
   its index schema, trusted only when its leaves pair with the shape; a
   section, a whole part or a range is fetched only when chosen.
   Elsewhere a part is fetched as its whole range (its parts with text) and a
   book as its first section. Above the size limit (`WHOLE_SECTION_LIMITS_`)
   a part is inserted only once the reader confirms, and none above its
   ceiling is fetched whole. Where contents can't be read, the first section
   opens and the reader is told. Replies must match the planned ref and
   index. The picker
   catalog and fetched editions are separate fields. Preserve exact edition
   titles, including whitespace, and never fill gaps from another edition
   under a single-edition credit. In `server/sefaria-fetch.gs`, preserve
   repeated `version` selectors (default `primary` and `translation`;
   explicit `languageFamilyName|versionTitle`), `fill_in_missing_segments=0`
   and `return_format=default` for display/insertion. Availability alone
   requests `family|all` per known family and `return_format=text_only`;
   bare `version=all` is not equivalent. Failed or omitted availability
   answers are unknown, not empty; keep passage-scoped catalogs scoped to
   their ref. Shared-title bilingual editions are distinct by role/language.
   Link Texts batch recovery must use the same planner and normalizer. Do not
   restore a v1 passage-content fallback. Search, sheets, dictionaries, Ref
   and Versions use their own current endpoints, not an invented `/v3/`
   prefix. See [`docs/sefaria-api-migration.md`](docs/sefaria-api-migration.md).
10. **Interpret inline commentary only through a verified edition profile.**
    Exact edition title, language and corpus must match. Unknown conventions
    and malformed bracket segments preserve words; marked notes follow their
    own preference. `server/source-text.gs` is canonical: regenerate
    `shared/source-text.html` with `node tools/sync-source-text.js` when it
    changes. Never infer removable commentary from arbitrary bold or brackets.
    A commentary text (Rashi, Tosafot, Steinsaltz on a tractate) is a source
    of its own, never inline commentary: a profile matches only its base
    work's own categories (the Bavli exactly `Talmud`, `Bavli`, `Seder …`),
    never the absence of a word such as `Commentary`, which Sefaria doesn't
    file commentaries under. Notes apply to any text's marked footnotes.

## Versions: keep them in sync

Every release is the next **2.0.X** build: 2.0.0 is the first Marketplace
release, then 2.0.1, 2.0.2 and so on, whatever a build contains. The line moves
to 2.1, and MAJOR moves at all, only when the owner asks for it in so many
words; never move it yourself (`docs/versioning.md` §1). `VERSION_LINE` in
`test/ui/version-manifest.test.js` pins it.

The number is decided in one place, `docs/VERSION.json`. Every other copy
follows it:

| Where | What it says | Kept in sync by |
| --- | --- | --- |
| `docs/VERSION.json` | `version`, `previous`, `status`, `released`, `prefsSchemaVersion` | — (the source) |
| Its `surfaces`: Help → About and the release notes | `Current line: 2.0` and `Version 2.0`: the line only, so a 2.0.X build leaves them as they are | `test/ui/version-manifest.test.js` |
| Its `docs`: the walkthroughs, the Google Docs walkthrough, the store listing's release steps | the version under demo or test (with the schema, where it is named), the live test checklist they point to, and `v2.0.0` in the release commands; a copy marked `line` shows `2.0` | `test/ui/version-manifest.test.js` |
| `docs/CHANGELOG.md` | `## v<version> — … (release pending)` until release, then its date; later work under `## Unreleased` until the next build | `test/ui/version-manifest.test.js` |
| `docs/live-test-checklist-<version>.md` | the build's live test checklist, named for it | by hand |
| Outside the repository | `clasp version "v<version>"` and the git tag `v<version>` | by hand |

- **Change them all in one commit, the release commit** (`docs/versioning.md`
  §4). Never move the version as a side effect of other work; if a change
  needs a release, say so in your summary instead.
- **A new place that shows the version goes into `surfaces` (user-facing,
  under `apps-script/`) or `docs` (anything else) in `VERSION.json`, in the
  same commit, or it isn't written.** The test can only protect the copies
  it is told about.
- **`prefsSchemaVersion` moves on its own clock:** with every migration, in
  that migration's commit (hard rule 1), and never resets. The version moves
  at release. A listed copy that names both (`2.0.0, schema 39`) is checked
  for both.
- **Dated records keep their number:** a CHANGELOG heading, a past build's
  live test checklist, a design doc's target. Don't list them, and don't
  rewrite them at the next release.
- **Before committing a version change, look for stragglers:**
  `git grep -nE "\bv?2\.[0-9]+\.[0-9]+\b" -- ':!*package-lock.json'`. Every
  hit is the new version, a dated record, or not the add-on's version at all.

## Known regression traps (anti-pattern catalog)

See [`docs/regression-log.md`](docs/regression-log.md) for the full
dated list. Short form of the worst offenders:

- **New opt-in flag without migration.** Causes silent upgrade
  regressions for every existing user. Always pair with a migration.
- **Dead global variable kept alive after a refactor.** The setter
  survives, every reader is gone (or vice versa). Always remove the
  producer and the consumer in the same commit.
- **Output-shape change without a snapshot test.** Line markers,
  newline handling, attribution block placement. The insertion path
  now has snapshot tests — don't "simplify" the formatting without
  updating them.
- **CSS-token drift.** Inline `<style>` blocks in entry templates
  (`sidebar.html`, `preferences.html`) duplicate values already in
  `apps-script/css/tokens.html`. The two copies drift. Always edit
  the token file, not the template's inline styles.
- **Leaning on Google's stylesheet.** `add-ons.css` styles bare form controls
  with selectors that out-rank one class, and Google can change it at any
  time. It loads into a low-priority cascade layer. Base control styles live in
  `apps-script/shared/css/native-controls.html` (tokens at its top).
- **Client-side selector contracts not pinned.** `#voices-insert-mode`,
  `.voices-insert-options`, and similar DOM ids the server RPC relies
  on must be listed in `test/ui/contracts/selector-contracts.json`.
- **Server refactor renames a function the client calls.** The client
  does not fail loudly — `google.script.run.foo()` on a missing `foo`
  silently no-ops. `test/ui/rpc-surface.test.js` pins this.
- **Flattened offsets treated as verse identity.** Pair a spanning range
  by chapter and verse before flattening. Every selected translation uses
  the same coordinates; a missing chapter fragment stays blank.
- **Session actions bypass pending writes.** Revert, Save as defaults and
  profile switching follow preceding setting saves and stay busy through
  their final mutation. Failed persistence must not enable insertion with
  older server filters; retain a recoverable snapshot and pause.
- **Any-language resolution treated as requested content.** Validate the
  processed output before numbering or resolving a document insertion
  target. Both may use an available language; an explicit missing language
  cannot become an empty block. Policy-filtered editions remain selectable;
  only genuinely missing editions update availability.

## How to run tests locally

```bash
npm ci      # once per checkout; installs the test-only devDependency
npm test
```

Expected: **1364 passing, 0 failing, 0 skipped**. A *skipped* count above
zero usually means `npm ci` has not been run and the sanitizer tests are
sitting out — treat that as red, not as a pass. If anything is red, stop
and fix it before touching the feature you came to change.

`npm test` runs, in `test/tests/`:

- `attribution.test.js` — attribution-line formatting.
- `hebrew-preferences.test.js` — Hebrew display filters, divine-name
  replacements, transliteration, search payload shape.
- `migrations.test.js` — the UserProperties schema migrations; every SETTINGS
  key has a defined canonical default. Schema 33 supplies the existing Voices
  and Lexicon workflow defaults and repairs only their old generated
  `undefined` sentinel, preserving valid saved choices. Schema 36 gives the
  Slides add-on's two settings their defaults and keeps a stored choice;
  schema 37 gives `search_typing_pause` its default (800) and schema 38
  `search_as_you_type` (true; schema 37's stored `enter` becomes false), each
  keeping a choice; schema 39 gives `several_sections_translation` its
  default, `most_coverage`, and keeps a stored choice (and runs 37 and 38's
  steps for a store a pre-release copy left at 37 or 38 without them).
- `menu-layout.test.js` — the customizable add-on menu: default layout
  matches the pre-customization menu, Preferences and Help are always last,
  dividers collapse, stored layouts are normalized; the Menu Bar's labelled
  *Move to Quick Actions ▸* / *◂ Move to main menu* move an item into the
  submenu (its end; a hidden or emptied submenu comes back) or out (just
  below Quick Actions).
- `settings-file.test.js` — Preferences → Import/Export settings file: an
  export holds settings only (with the dialog's unsaved values) and round
  trips; an import writes only `SETTINGS` keys with valid values, only the
  parts ticked and only what differs, refuses foreign, broken or newer files,
  and takes a file's interface mode through the Interface switch; Reset To
  Defaults leaves one menu, the one for the interface in use. The several
  sections translation choice is in *Text and layout* and in a profile.
- `extended-gemara.test.js`, `format-data-for-pesukim.test.js` — the
  regressions named in `docs/regression-log.md`, and a spanning range's
  headings: the level Sefaria nests the range by (the first address where
  its start and end differ: *Verse 4* for Rashi, *Line 7* for Tosafot), named
  in Hebrew from `HEBREW_SECTION_NAMES_` (Texts v3 sends no
  `heSectionNames`), an unknown name in English. Line numbers start at the
  first segment's address (`firstSegmentNumber_`: a Rashi verse's comments
  from 1, not from the verse's number).
- `search-input-normalization.test.js` — query normalization, punctuation-blind
  title matching, the close-match suggester, and that as-you-type search never
  rewrites the search box. Preferences → Sidebar → Searching (both
  interfaces): with "Search as you type" (`search_as_you_type`) on, it waits the chosen "Wait before
  searching" (`search_typing_pause`: 400, 800 (the default), 1200 or 1600 ms);
  off (only `"false"`), only Enter and the search button search. Runs the
  sidebar's real typing handler; the server's list, the Preferences menu and
  the sidebar's agree; the wait follows the switch and hides while it is off,
  keeping its value.
- `reference-normalization.test.js` — `normalizeReferenceInput` makes
  characters consistent and never loses meaning: gershayim (רמב״ם), the space
  after an English title's colon and ordinary references are kept, bidi
  controls removed, a numeric range tightened; stripping Hebrew numeral marks
  (`stripHebrewNumeralMarks_`) is an extra candidate, never the query.
- `non-insertable-results.test.js` — a book or section heading with no text
  of its own is never listed as a direct match; picking one anyway returns to
  the results (entry removed, nothing selected) after a short notice, unless the
  reader has already moved on.
- `citation-abbreviations.test.js` — traditional citation forms
  ("Hil. Shabbat 1:1"): the section is offered first under the title Sefaria
  files it by ("Mishneh Torah, Sabbath 1:1", from the generated
  `server/mishneh-torah-sections.gs`), then the word-for-word forms; a name
  that fits no section or more than one is not guessed at; "Hil. Avodah
  Zarah" is never the tractate.
- `search-result-merge.test.js` — Texts results are passages, not editions:
  hits are merged by passage (`mergeSearchHitsByPassage`, pure, in
  `results-render`) and every passage is listed under Search results, by
  corpus, never cut to a fixed length (Library matches holds the direct match
  and title matches; a passage in both is listed once); a line says how many
  passages are shown and "Show more results" fetches Sefaria's next page
  (`start`) and merges it in, rows keeping their places and what was learned
  about them; a row is titled with its passage, the path above the book its
  secondary text; its languages are those of the editions that matched (never
  "Single version"); the arrow-key target is dropped with the results it
  pointed into. Fixture: `fixtures/search-hits.json`, Sefaria's own answers.
- `search-corpus-order.test.js` — the Texts result groups: Library first
  (never excluded), close matches next, then the library's order, unknown
  corpora last; a stored `search_corpus_order` loses unknown and duplicate keys
  and gains missing ones; a group in `search_corpus_excluded` is left out and
  can be restored for one search; neither applies outside Texts; both keys are
  in SETTINGS, default to "[]" and have a migration.
- `search-translation-filter.test.js` — the server's translation check:
  `family|all` selectors and `text_only`, `checked` lists every ref that got
  an answer (a ref left out is unknown, not absent), and a batch Sefaria
  refuses with 429 is resent once after a pause (`makeRetryingFetchAll_`).
  The sidebar side is in `search-tabs.test.js`: a hit in a translation needs
  no request, only rows of unknown language are checked (twelve a request,
  each row once, more with "Show more results"), and they stay listed
  meanwhile. `findSearchAdvanced` takes `start` and, with `withTotal`,
  answers with the total as well.
- `titles-cache.test.js` — the title catalogue (3.3 MB) is cached in parts
  under CacheService's 100 KB value limit and read back whole or not at all;
  Link Texts reads only the titles' first words, cached on their own.
- `hebrew-filter-values.test.js` — Vowels and Cantillation Off store the
  filter as `never` (it was the string `false`); both are read as Off.
- `linker-prefilter.test.js` — what leaves the machine, and offset
  mapping back onto the document.
- `linker-classify.test.js` — which citation becomes a link, a
  question, or a counted failure; Apply re-finds each citation by occurrence,
  so an edit while the dialog is open can't move a link.
- `linker-retry.test.js` — a citation Sefaria's linker can't match is looked
  up again with exactly the sidebar search's spellings, in its order; a hit
  is linked like any single match (and says which spelling found it); the
  rest reach the review dialog's "Not matched" list with the spellings tried
  and why each failed (with what Sefaria answered to each); no network while
  retrying never fails the scan. A label Sefaria's linker took into the
  citation ("Duplicate A: Genesis 2:1") is left out and the reference linked
  at its own place; a made-up book after a label stays unmatched.
- `linker-insert-replace.test.js` — Link Texts' Insert follows "Insert from
  Selection replaces the selection": a citation on its own line is replaced
  by the source (titled with it, link kept); one inside a sentence is kept.
  The review dialog's "Customize this insertion" overrides reach the insert
  and the fetch (vowels are stripped at fetch time), filtered by key and
  value, and are never stored. A long whole part (`Rashi on Genesis 1`) is
  refused before any fetch unless `confirmLong`, too long always, also when
  only its characters make it long.
- `selection-workflows.test.js` — work on a selection: a whole selected
  paragraph is read, and of two identical citations the selected one is mapped
  by position; a selection scan uploads only the selected slice and maps its
  offsets back to the body; a decision never moves to another identical
  occurrence after an edit.
- `sanitize-source-html.test.js` — the Sefaria-HTML allowlist sanitizer.
  linkedom cannot reproduce browser mutation XSS; verify sanitizer
  changes in headless Chromium as well.
- `set-preferences.test.js` — only `SETTINGS` keys can be written
  through the client-reachable preference setters.
- `triggers.test.js` — `onInstall` seeds preferences and then builds the
  menu; `onOpen` falls back to the default menu instead of ending with none.
- `source-attribution.test.js` — source credit on by default; the Hebrew
  edition and its license are credited.
- `divine-name-rules.test.js` — יה only as a whole word, replacement text
  used literally, punctuation kept when niqqud is stripped; a substitute keeps
  the name's vowels and cantillation (יְהוָ֥ה → יְיָ֥, אֱלֹהִ֑ים → אֱלוֹקִ֑ים;
  another word such as השם keeps the cantillation only), on insert and in
  Transform Divine Names. English *God* matches JPS's small-caps
  `G<small>OD</small>` (Psalms 23) as it does GOD; LORD is untouched.
- `typography-defaults.test.js` — "Match the document" fonts, the title
  heading style, and reading the style at the insertion point.
- `source-emphasis-mode.test.js` — legacy mode normalization, low-level
  emphasis/typography behavior, and Default / Combine / Drop label mappings.
  The source-content pipeline uses verified edition profiles (below), not a
  universal inference from bold.
- `source-text.test.js` — one generated server/browser processor: semantic
  notes, ordinary superscripts, the registered editions' profiles
  (`SOURCE_COMMENTARY_EDITIONS_`: Davidson, Kehot, Silverstein…, each only
  in the works it was checked in; never a commentary text such as Tosafot,
  Rashi or Steinsaltz, nor a minor tractate),
  unknown editions, nested/malformed brackets per verse, safe generated HTML
  and real captured edition fixtures. Notes is independent of Commentary;
  image descriptions are escaped text, with no external image request.
  JPS 1985's note-span end mark (`sup.endFootnote`, "-a") goes with its note
  under Omit and Inline; Inline puts one space each side of the note.
- `source-notes-settings.test.js` — schema 32, Separate default, session overrides,
  settings/profile migration and import, shared Layout controls, Link Texts
  and immediate single/multi insertion RPC payloads.
- `source-notes-insertion.test.js` — real source processing and typography
  in single-language, stacked, table, aligned and multi-edition inserts;
  punctuation-off brackets, JPS supplied words, notes protected from a second
  commentary filter, and ordinary superscript/subscript output.
- `sidebar-edition-selection.test.js` — single/multi/source choices survive
  refreshes, exact titles and range anchors persist, pending display saves
  delay edition/reference fetches, stale callbacks cannot enable insertion,
  and Texts refreshes safely after switching tabs. A part's contents open its whole
  range or one line; a long whole part keeps Add Source off until *Insert
  all* is ticked, a too-long one is never fetched, and *‹ Contents* goes back.
  A tier shows the tiers above it as a path line whose names open them, and
  a passage opened from any list of contents (a book's, a part's, a tier) has
  *‹ list* above its preview; a *Whole …* entry only its own way back.
  A tier's *All of …* entry, or several sections sent from the Library
  window, shows a summary of the sections in order (neighbours as one
  passage), long ones held until *Insert all N sections* is ticked; Add
  Source sends them to `insertReferences`; a host that says no
  (`severalSectionsAllowed`, Slides) shows neither *All of …* nor *Browse…*.
  The summary checks each section's translations
  (`getSectionsTranslationCoverage`) and names the one each takes: the most
  sections first, or, with *Let me choose*, the reader's clicked order (Add
  Source off until one is clicked); Translation only with a section that
  has none keeps Add Source off; an unanswered check takes Sefaria's default
  and says so; Add Source sends `translations`. Commentary is hidden when no
  section's translation has an edition profile (Tosafot in Buckler's), shown
  for Davidson's Berakhot and while the check is unanswered.
- `preview-source-notes.test.js` — aligned note labels/placement match each
  inserted line; transliteration omits marked notes and rejects older replies
  for the same reference. Vowels and Cantillation are hidden when the fetched
  Hebrew (`heTransliterationSource`) has no such marks, Line numbers and Line
  by line for a single segment, Line by line for a list of one (one Tosafot
  comment); unknown or nothing previewed shows them. With
  Both, a reply with no translation (or no Hebrew) text sets
  `sidebarMissingRoles` with a message for the tray. A right-to-left translation edition previews
  right-to-left, its title not.
- `multi-version-insert.test.js` — multi-translation insert: one title per
  block, blank-line separation, empty translations skipped, every block
  formatted like the first; HTML-entity decoding (`&thinsp;` and friends). With
  the Hebrew on top and Citation on, the Hebrew edition is credited once.
  A refetch missing the explicitly chosen source edition stops before any
  document write; translation-only output can still use its translations.
- `translation-language-typography.test.js` — per-language translation
  formatting: stored entries cleaned, the translation's language read from
  Sefaria's payload, and only that language's blocks reformatted.
- `translation-direction.test.js` — a translation runs in its edition's
  `direction` as Sefaria states it (`sourceTranslationDirection_`, in
  `server/source-text.gs`), not its language's: Yiddish right-to-left (real
  captured payload), a Latin-script Ladino edition left-to-right; a payload
  without one is read from its first letter. Every layout (alone, Stacked,
  side by side, Line by line, several translations) sets the translation's
  paragraphs so; its title, the Latin reference, stays left-to-right.
- `sidebar-session-fetch.test.js` — the Layout tray's Vowels, Cantillation
  and Punctuation pills (sidebar session overrides) reach the fetched, and so
  the inserted, text; every sidebar fetch passes its session.
- `line-numbers-choice.test.js` — the Line numbers switch reaches Add Source
  as the reader left it: a preview never turns it on for a verse range (a
  Tanakh range was numbered with the switch off) or off for a single verse.
- `surprise-me-insert.test.js` — Surprise Me inserts each source with the
  saved Insertion defaults, the options Insert from Selection uses (Line
  numbers, output, arrangement, links, citation, transliteration), reading
  the preferences once; it once passed none, so every source was numbered
  and side by side.
- `insertion-target.test.js` — where an insert goes: after the cursor's
  block, inside a table cell for paragraph layouts, below the table (with a
  notice) for side-by-side layouts, never into a header, footer or footnote.
- `required-output.test.js` — missing explicit languages and policy-empty
  sources fail before target resolution or selection replacement; Both keeps
  its available-language fallback. Multi-insertion distinguishes policy
  omissions from missing editions and keeps the former selectable.
- `sheet-insert.test.js` — a Voices (source sheet) insert: Both is the
  sheet's text under a title linked to the sheet, never the citation block on
  top of it; Citation leaves out a summary that only repeats the title; the
  Voices transliteration follows each Hebrew passage in parentheses, and
  only Hebrew is transliterated.
- `insert-title.test.js` — a sidebar insert is titled with the text chosen
  (its ref), never with what was typed in the search box.
- `whole-section.test.js` — contents below the book (captured Ref and shape
  payloads): *Tosafot on Berakhot 2a* lists *Whole amud · 5 comments* and the
  lines with comments; *Rashi on Genesis 1* its verses with comments; a whole
  part is the range of its parts with text, fetched as one source with its
  size; above `WHOLE_SECTION_LIMITS_` it is long (inserted only when
  confirmed), above the ceiling too long (never requested whole); unreadable
  or mismatched shape data opens the first section with a notice; Link Texts'
  batch recovery and `getLinkedSourceSizes` (by comments and by characters)
  agree, and the sidebar's sentence is the server's. Live:
  `node tools/check-sefaria-v3.js "whole part"`.
- `book-tiers.test.js` — tiers of a book with named parts (captured Ref,
  index and shape payloads): *Siddur Ashkenaz* lists *Weekday · 3 parts*,
  *Weekday* its three services under a `path`, a typed heading (*Preparatory
  Prayers*) its prayers, a prayer opens as text; one index and one shape
  request a book, cached; *Tanya, Part I* lists its named parts, then its
  default's chapters inline. A missing index or a shape that doesn't pair
  leaf by leaf leaves the flat list, and a part then opens its first section
  with a notice; outside the sidebar no tier is read. Live:
  `node tools/check-sefaria-v3.js tiers`.
- `multi-section-insert.test.js` — several sections at once
  (`insertReferences`): at most 20; every one fetched and checked, and their
  sizes summed, before anything is written, so one that fails names itself
  and writes nothing; long together needs `confirmLong`, too long never
  fetches; inserted in order at one place, each with its own title and
  credit. `getContents` answers a book's or part's contents for the Library
  window; `mergeContentsSelection` joins list neighbours into a range and
  `contentsAllOfEntry` offers a tier of 2–20 openable parts. Which
  translation each section takes (captured `text_only` reply,
  `fixtures/sefaria-v3-coverage-tosafot.json`): `getSectionsTranslationCoverage`
  counts a translation's passages where the primary edition has text, asks
  for the language's own families only, and a section unanswered or answered
  for another ref is unknown; each answer carries its `indexTitle` and
  `categories`; `contentsRankByCoverage` puts the most whole
  sections first (ties: in part, Sefaria's priority), `assignSectionTranslations`
  gives each section the first ranked translation that has all of it; a
  section is fetched in its translation, and a reply in another is refused
  before any write. Live: `node tools/check-sefaria-v3.js coverage`.
- `sefaria-unavailable.test.js` — "couldn't reach Sefaria" and a find-refs
  timeout throw, instead of reading as "no match" / "no citations".
- `sefaria-v3.test.js` — real captured v3 and Ref payloads, exact editions and
  credit, French/Yiddish and source roles, bounded books/default nodes, ranges
  (a commentary range across chapters, nested chapter → verse → comment, is
  flattened to its verses at the boundary, `flattenSpanningSections_`, each
  keeping its address for a *Chapter 2, Verse 1* heading),
  metadata caching, nullable segments and unavailable/mismatched responses.
  Hebrew and English editions may share a title: exclude the selected edition
  itself from the other role, not every edition carrying that title.
  The opt-in `node tools/check-sefaria-v3.js` (Node 22+ and Python 3) checks
  live Sefaria through production server helpers; append `commentary` or
  another case-name substring to select cases. For a change to the reader or
  source processor, run the affected cases as well as `npm test`, record
  what ran, and leave actual Google Docs checks pending until performed.
  Live API success alone does not prove sidebar rendering, DocumentApp
  behavior, Apps Script latency or quotas.
- `preview-version-unavailable.test.js` — a v3 partial/missing edition reply
  keeps the version pickers, disables insertion and shows plain-text help;
  a later valid choice recovers, and stale replies cannot replace it. A missing
  unused role cannot block single-language output; switching to Both
  revalidates its required editions before enabling insertion.
- `punctuation.test.js` — the Hebrew and translation "Punctuation: Off"
  settings: what is stripped (sof pasuq, paseq, {פ}, maqaf → space) and kept
  (ר', רש"י, G-d, 3:16, tags, entities), the two toggles independent, refs
  untouched, and stripping before the divine-name substitutes.
- `transliteration-source.test.js` — the transliteration is read from the
  Hebrew as fetched (vowels kept, the Hebrew "Punctuation: Off" setting and
  divine names applied), never the vowel-stripped Hebrew;
  `aligned-rows.test.js` pins the insert side.
- `transliteration-style.test.js` — the Name and every substitute for it
  (יי, יקוק, ה', השם) read "HaShem", prefixes kept (laHaShem), IPA in IPA;
  each sentence (line, after sof pasuq or period) starts with a capital,
  except in IPA; no cantillation mark or meteg is left in the Latin text;
  names of people, places and peoples are capitalized (pointed spelling first,
  so עֵשָׂו but not עָשׂוּ; two-word names; Talmud sages with their titles and
  prefixes; a name that is also a word only after a title), and the generated
  pointed keys match `pointedKey_`; a maqaf is a plain hyphen.
- `transliteration-reading.test.js` — a pointed word is read before it is
  written: vowel letters (וּ *u*, וֹ *o*, a silent yod, he or aleph), spoken and
  silent sh'va (spoken after a kamatz before a yod, *hayetah*; after the
  conjunction וּ silent, *uvnei*, except in the Tiberian-based Academic and
  IPA (Tiberian-ish), *ûvənê*: `conjunctionShevaSpoken`, which every style
  must state), kamatz katan (Sefaria's U+05C7 trusted, and in the Tanakh;
  else a closed unstressed syllable, *kol*), a shin dot's holam, the furtive
  patach, dagesh chazak doubled only with "Double dagesh chazak"
  (`transliteration_biblical_dagesh_mode`, every text, read once a passage);
  Transliteration Mapping's letters change only without a dagesh and its
  vowel signs wherever pronounced; the style samples in Preferences and the
  composition card are the engine's output (the maqaf kept there as U+05BE),
  and every style menu lists exactly the engine's styles. The Name is
  written as `transliteration_divine_name` says (schema 31; "HaShem"), in
  every style, prefixes kept; IPA reads HaShem and Adonai as Hebrew. ALA-LC
  and BGN/PCGN 2018 are checked against the examples their standards print
  (prefix hyphens and the prime; doubling always, never sh/ts; no final he).
- `aligned-rows.test.js` — the "Line by line" setting: side by side, each
  verse paired with its translation in its own table row (numbering, spanning
  refs, missing segments, per-row transliteration); Stacked, the two titles
  then each verse, its transliteration and its translation down the page
  (with several translations, each one's line in the order picked); off keeps
  one row, or one block per language, and so does a passage of one line. And the side-by-side transliteration's
  `transliteration_position` (schema 30): below the Hebrew (the default, and
  anything unknown), or a column of its own left or right of it, per row with
  Line by line; Stacked keeps it under the Hebrew, with several translations
  too. The column's title is the Hebrew title in Latin letters, linked like
  it, numbers as in the Latin reference (`server/transliterated-title.gs`):
  Sefaria's Latin title for it, the one of `indexTitle` / `titleVariants`
  that spells the Hebrew consonants, read as the scheme reads them ("Bereshit",
  Ashkenazi "Bereishis"; a Tanakh book's variants before its English main
  title; "Shmuel Aleph" not "Samuel I"; no abbreviations or markup); else the
  Hebrew title transliterated from a pointed spelling (Sefaria's
  `heTitleVariants`, else the Tanakh's book names); else Sefaria's Latin
  reference, never bare consonants.
- `translation-availability.test.js` — a translation with no text for the
  passage is left out of the version list (greyed out with "Show unavailable
  translations"), languages hidden in Preferences → Search are left out, and a
  failed availability lookup hides nothing.
- `translation-language-names.test.js` — the version list's filter box finds a
  language by its name in English, in itself or in another catalog language
  ("French", "français", "צרפתית"; `names` in `TRANSLATION_LANGUAGE_CATALOG`),
  as typed (any name that starts with the text), case, accents, vowel points
  and apostrophes aside; a code typed exactly is that language alone ("es" is
  not Esperanto too); no name belongs to two languages; titles still match.
- `rich-text-markup.test.js` — Sefaria markup with any attributes (Shulchan
  Arukh's commentary anchors) inserts without throwing; a source with one
  language inserts that language alone, with its title's entities decoded.
- `first-run-setup.test.js` — first-run setup and the Simple / Full interface
  mode: clicking through with the preselected answers writes nothing, only
  values the dialog can produce are stored, switching to Simple and back
  returns the user's own menu, setup is shown once (never to an upgrader), and
  the dialog's preview transforms its sample exactly as an insert would.
  Screen 1 has "I've used Sefaria for Google Docs" (that add-on's look);
  "Keep my settings" is offered only to someone with settings of their own,
  never at install.
- `title-link-and-fonts.test.js` — the source (Hebrew) title and the
  translation title each have their own link switch and font, linked or not;
  the linked style applies only with that title's "Hyperlink formatting
  override" on (schema v24 turns both on); a caller that passes only the old
  `insertSefariaLink` links both alike, as before; schema v23 copies the old
  values (`migrations.test.js`). Each title's "Name the edition" switch
  decides whether its linked form adds `(Translation • Edition)`; off, it is
  the reference alone, still linked (multi-translation blocks still name
  their version); schema v26 turns both on.
- `sidebar-session-saves.test.js` — the sidebar's session saves go one at a
  time (a quick second click once overwrote the first: the lost Vowels
  choice), switches re-draw only when nothing is left to save, and a change
  the fetch applies re-fetches once, with Add Source disabled meanwhile. A
  change made before the bootstrap gives the sidebar its session is kept.
  Revert, Save as defaults and profile changes drain preceding writes;
  failures retry once, then pause insertion with retry/Revert recovery. Save
  defaults confirms the visible snapshot, including after cache expiry.
- `citation-style.test.js` — the citation under a source has its own style
  (Preferences → Insertion → Layout → Citation style); its defaults and schema v25 keep the old
  8 pt italic in the font of the text above.
- `storage-reads.test.js` — each preference reader reads UserProperties once
  (`snapshotProperties_`): a Link Texts rerun is ~4 reads, not ~310; a scan
  whose settings can't be read says nothing was scanned or changed.
- `session-library-handoff.test.js` — the Session Library dialog's changes
  reach the sidebar: Done stays open if they can't be saved, the sidebar backs
  off for an hour and says so when it can't read them, Library always reopens;
  opening it deletes a copy an earlier version left in UserProperties. The
  dialog is given only the entries the host shows (`sessionLibraryShowsEntry`),
  its answer is stored with the rest kept, and a broken answer changes nothing.
  *Browse…* opens it on a Contents tab (`contentsLibraryPopup`, `getContents`)
  whose *Select multiple* sends the ticked sections, Shift-click a run, back
  to the sidebar as `selectedRefs`, which shows them as one selection.
- `sidebar-recovery.test.js` — a failed sidebar bootstrap is retried once,
  then reported (the Insertion Options card is not wired up without it);
  Link Texts from the sidebar shows it is opening and says why it couldn't.
- `divine-name-mapping-label.test.js` — a saved divine-name replacement,
  custom or preset, reopens under its own label (all four rules, linkedom).
- `transform-scope.test.js` — Transform Divine Names asks first, naming its
  scope (the open tab's body, not the selection; not headers, footers,
  footnotes or other tabs) and the rules, and says how many it replaced.
- `unlink-sources.test.js` — Unlink Sources asks first (naming every tab,
  header, footer and footnote), changes nothing if declined, then removes
  Sefaria links from every tab and section and says how many.
- `preview-emphasis.test.js` — the shared source processor gives preview
  and insertion the same words, bold and italics; JPS notes cannot become a
  bold-only base text, unknown editions keep supplied words, and intentionally
  empty filtered output never falls back to the original HTML.
- `sidebar-controls.test.js` — Preferences → Sidebar on the server: Voices
  and Lexicon are on unless switched off (only `"false"` hides one); hidden
  Quick Actions and Insertion Options are known ids only (junk hides
  nothing); the sidebar is told all of it before it paints (data attributes,
  one storage read, Simple mode too); it never reopens on a switched-off tab
  by itself but a menu item that names one opens it; the sidebar's copy of
  the rules agrees; schema v29 shows everything (`migrations.test.js`).
- `settings-profiles.test.js` — settings profiles: a profile holds the Text
  and layout and Fonts parts only (never the menu, interface, sidebar
  controls, search or linking); with none, nothing is stored; the first new
  one turns the settings in use into "My settings"; a switch keeps the
  outgoing values and writes the incoming ones in one `setProperties`; a
  profile kept aside is migrated when it comes back (schema-23 "torah" →
  "tanakh") and an invalid value is the default; names are cleaned and
  unique, ten at most, the last stays; too large is refused; the index is not
  a setting; failures log the message only.
- `lexicon-stale-response.test.js` — a Lexicon or Voices answer to an earlier
  search is dropped (the stale "No lexicon entries found for 'Genesis 1:1'"),
  and switching to the Lexicon looks nothing up.
- `search-tabs.test.js` — the three tabs share one search workflow
  (`sidebar/js/search-tabs`): typing searches the shown tab; Enter also
  searches, in the background, each other tab the text suits (no Lexicon
  lookup for "Genesis 1:1", no link in Voices) and that has no results for it;
  the pause after Enter searches nothing again; an answer lands in its own tab
  and its badge counts it; switching never searches and brings back a tab's
  results and selection (a sheet, a word with its picked entries, a Texts
  preview without a fetch, or with one if its answer came while away), the box
  keeping its text; a tab with nothing for the text offers "Search Lexicon for
  “…”"; a hint stays with its tab; Enter never searches a tab switched off in
  Preferences → Sidebar. Until the shown search has finished (its translation
  check and "Show more results" included) its lists are covered by the
  "Searching Sefaria…" card and inert, the arrow keys wait, and the search box
  is never covered (`syncSearchBusyState`). Runs the real partials through
  `helpers/sidebar-search-harness.js`.
- `voices-topics.test.js` — Voices' topic categories are its corpora: a sheet
  is filed under the first of its topics that fits (the longest keyword wins:
  "Torah Study" is Values, "Laws of Shabbat" Halakhah; whole words only; no
  topics: its title; else Other); groups in the built-in or saved order, a ❌
  hides one, one left out in Preferences stays out unless its chip shows it, a
  hidden sheet is deselected; `voices_topic_order` / `_excluded` (schema 28):
  defaults "[]", in SETTINGS and the settings file's Search part, migrated
  without overwriting, edited in Preferences → Search → Voices Topics.
- `session-pins.test.js` — pins in every tab: a pinned sheet keeps its tab,
  the search that found it and what shows it again (its title whole); a word
  its headword; a text as before. Reopening (the Library window, its sidebar
  list, Recent) shows the entry's tab, runs that search and selects the entry
  when it answers, never after a delay; a sheet the search no longer lists is
  shown from the pin; older word entries open by headword or rid. Starred
  words become pins once, after the pins there; the sidebar and the Library
  window keep lists of the same length; Recent lists Texts' own entries.
- `lexicon-words.test.js` — a Lexicon search answers with words, not a flat
  list of entries: grouped by headword spelling (cantillation and mark order
  don't split one), the words spelled as typed first ("direct", by headword or
  alternate; with vowels typed, that exact spelling first), then related
  words; each entry's dictionary, part of speech, gloss, senses and credit. An
  English search is filtered to the path `Reference/Dictionary` (a title such
  as "Jastrow" is no path's start: it found nothing), falls back to Reference
  keeping only dictionary hits, keeps only the headwords it found, and says
  "unavailable" when Sefaria never answers. A headword's number is not part of
  the word ("שֵׁם ᴵ" Klein, "שֵׁם²" BDB, "שֵׁם I" Jastrow); glosses are read per
  dictionary (Jastrow's italics, BDB after its part of speech, Ben-Yehuda's
  first Hebrew sense without footnotes); BDB's number and stem wrappers take
  their only text. Fixtures: `fixtures/lexicon-shem.json`, `lexicon-shalom.json`,
  Sefaria's own answers, shortened (see their `_note`).
- `lexicon-insert.test.js` — Add Entry inserts one word's picked entries in
  the order picked: the word once, each entry's dictionary line, a paragraph
  per sense with the dictionary's numbers (sub-senses indented), notes in Full
  entry only; bold, italics and superscript kept; the translation's Commentary
  "Drop" never applies to a definition; an older sidebar's one-entry payload
  still inserts.
- `lexicon-entry-picker.test.js` — a word's entries are picked like
  translations (first selected, a click toggles, pick order kept, the last one
  stays, Select all appends); Matches / Related words / Closest words; Copy
  gives exactly the lines Add Entry writes, in every mode. Dictionaries are
  filtered like corpora, through the real results pipeline
  (`toggleCorpusVisibility`): a chip each with its count, a hidden one's
  entries leave every word, the selected word keeps the picks still shown.
- `lexicon-dictionary-preferences.test.js` — the saved dictionary order and
  hidden dictionaries (Preferences → Search → Lexicon Dictionaries;
  `lexicon_dictionary_order` / `_excluded`, schema 27): defaults "[]", in
  SETTINGS and the settings file's Search part, migrated without overwriting;
  a word's entries and the chips follow the saved order; a hidden dictionary
  is left out, its chip shows it for one search, a new search hides it again.
- `hebrew-fonts.test.js` — Hebrew marks a font has no glyph for (David Libre's
  cantillation) are set in Noto Serif / Sans Hebrew at insert, and only those:
  letters and the marks it has stay; "Match the document" judges the
  document's font; it is always on (`hebrew_mark_fallback` is retired, schema
  v22 deletes it, and a stale stored `false` changes nothing); the
  preview plans exactly what the insert does, from the same generated table.
- `font-metrics.test.js` — the font metrics table (`tools/font-metrics/`): the
  server table and its preview twin agree; every picker font is measured
  (Verdana has no file); Noto Sans / Serif Hebrew's line heights are 1.360 and
  1.186.
- `slides-capacity.test.js` — the Slides add-on's capacity arithmetic at the
  reference numbers in `docs/slides-addon.md`: visible characters leave out Mn, Me and Cf; the
  reference box holds about 2,200 (the measured Noto Sans Hebrew advance; the
  reference must equal the font metrics table); 1,000 is 45% of a box; a single box
  (the target's real size, the font and size in use); 2 columns about 430 and
  3 about 280 a column; Line by line rows as tall as their tallest cell.
- `slides-target.test.js` — where a Slides insert goes: after the paragraph
  holding selected text or the cursor (in a shape or a table cell), at the
  end of a selected element's text, else `slides_insert_target` (a box on the
  current slide, or on a new Blank slide after it); the box is the page less
  0.1 in a side; finding the place changes nothing.
- `slides-insert.test.js` — what a Slides insert writes, as snapshots of the
  elements and text runs (`test/tests/snapshots/slides/`; update with
  `UPDATE_SLIDES_SNAPSHOTS=1 npm test`, never by hand): titles, links,
  direction (a right-to-left translation edition included), emphasis,
  superscripts, credits, borrowed cantillation. The
  overflow warning: counted after processing, follows the slider and the
  place; the insert answers `pending`, keeps its plan (in parts, once, ten
  minutes) and opens the dialog; Insert anyway writes exactly what a short
  source gets, Cancel makes nothing; the shared sidebar does not record a
  pending source as inserted until `checkSlidesInsertOutcome` answers
  "inserted" (once; "not yet" while waiting or writing, "gone" after Cancel,
  a failed write or expiry). A requested language with no words is refused
  before anything is made.

and in `test/ui/`:

- `include-wiring.test.js` — every entry template pulls in the expected
  partials.
- `js-contracts.test.js` — each JS partial defines the functions it
  claims to own.
- `selector-contracts.test.js` — DOM ids the server RPC depends on
  still exist in the rendered HTML.
- `template-snapshots.test.js` — byte-for-byte snapshots of the entry
  templates (including `linker-results.html`). Update via `UPDATE_UI_SNAPSHOTS=1 npm test`, and **never**
  by hand-editing a `.snap` file.
- `rpc-surface.test.js` — the server/client contract described in
  §Hard rules above.
- `linker-dialog.test.js` — the Link Texts dialog shows one state at a
  time, has separate Link / Insert columns, and the Linking prefs tab; its
  "Customize this insertion" panel is the shared insertion options, sends
  its settings with each insert, and saves only on "Save as defaults". The
  panel shows only while a source is ticked for Insert, keeping its settings
  while hidden.
- `version-manifest.test.js` — `docs/VERSION.json` against the schema
  version, the migrations that must exist for it, the release line (a
  2.0.X build until the owner asks for 2.1), the CHANGELOG heading and its
  date, every surface that shows a version string, and every doc that names
  the version (with the current schema where it names one; see *Versions:
  keep them in sync*).
- `agent-guides.test.js` — `CLAUDE.md` and `AGENTS.md` are identical.
- `embedded-json.test.js` — server data force-printed into an inline
  `<script>` goes through `toEmbeddedJson_`.
- `csp-coverage.test.js` — every entry page carries the same
  Content-Security-Policy.
- `search-help.test.js` — Help's Texts topic explains the two result lists,
  what a row shows, the count line and "Show more results", and About lists
  it; no current document describes the search as it used to work; the
  changelog files the search work under *Search enhancements*, apart from
  *Fixes*. Find a text says in plain words how to make the search wait longer
  or stop searching while typing (Preferences → Sidebar → Searching), and What
  the sidebar shows lists Searching.
- `walkthrough-claims.test.js` — the walkthroughs, the user guide, the
  README and Help say what the code does where they had drifted: the Session
  Library hand-off through Apps Script (`PRIVACY.md` §3), Link Texts and
  Gematriya Count on the selection or the open tab's body (never "the whole
  document"; the Gematriya dialog says *This tab's body*, as the server
  counts, and Link Texts' messages name the tab it scans, quoted as written
  in the stress test's 7.17h–7.17k and the live checklist's J21–J24; Unlink Sources
  reaches every tab), Notes' default Separate, all
  nine transliteration styles, a right-to-left translation, and a preview copy
  versus a test deployment.
- `help-links.test.js` — every link inside Help lands on a topic
  that exists (a renamed topic's links did nothing), and About → New in 2.0
  tags each item New or Improved and says where to find it.
- `line-by-line-layout.test.js` — Line by line shows for every arrangement
  of both languages (Stacked too); the transliteration's Position (Below /
  Left / Right, in the card's Transliteration group) applies side by side only
  (Preferences shows it always); the Arrangement icons are told both and have
  the parts to sketch them; the card and the server read a stored position
  alike; every host reads, writes and sends it.
- `vowels-tanakh-only.test.js` — the composition card's three-way Vowels
  (Off / Tanakh / On) and Cantillation (Off / Tanakh / Torah) controls write
  the stored pairs the server reads, in every host.
- `insertion-options.test.js` — the Layout pickers exist once
  (`shared/insertion-options`): every host (sidebar, Preferences, Link Texts
  dialog) includes and initialises them, and no page has its own copy of the
  cards or their CSS.
- `insertion-options-grouping.test.js` — sidebar grouping moves the real
  shared controls without losing or duplicating them; Line by line and
  Transliteration stay outside details, roles and hidden settings retain
  their values, summaries expose consequential choices, and the tray contains
  focus while preserving background state. Other hosts retain their editors.
  Notes, Commentary, Vowels, Cantillation and Line numbers the previewed text
  gives nothing to do (`io-unavailable`, set in the sidebar only) are hidden
  and left out of the summary, their choices kept. A language the passage
  lacks (`getMissingRoles`, sidebar only) hides that language's controls,
  Arrangement and Line by line, and shows `.io-missing-note`; Display keeps
  Both.
- `composition-keyboard.test.js` — shared radio and transliteration-style
  keyboard behavior, selected state, Escape containment and focus restoration,
  without changing the separate Voices menu.
- `native-controls.test.js` — Google's `add-ons.css` loads only into the
  `google-addons` cascade layer, every page with `shared/ui/head` includes
  `shared/css/native-controls`, and every `<input type>` in use has a base rule
  there. Style a control in its component file or in that file, never by
  relying on Google's sheet.
- `simple-mode.test.js` — Simple mode hides with CSS only (never removes),
  hides only the search tools in the sidebar (no "More options"; the Texts /
  Voices / Lexicon tabs stay, only 🧪 goes), the footer
  is Add Source, Insertion Options, then Session Library / Quick Actions /
  Preferences in both modes, and the server tells each page its mode.
  Preferences has one Interface switch (no "Show advanced settings"):
  switching reloads no value, keeps unsaved Menu Bar edits and reaches an
  open sidebar without a refresh. Opening Preferences from the sidebar shows
  "Opening Preferences…" and ignores repeat clicks.
- `font-pickers.test.js` — every composition-card host has the font buttons
  and loads `shared/fonts` first; Preferences' font lists come from that one
  list; fonts Docs does not have (SBL Hebrew, Ezra SIL) are never offered;
  no font UI mentions borrowed marks (Help does).
- `preferences-font-editors.test.js` — Preferences has no Fonts tab: every
  font button (titles, Hebrew, transliteration, translation, Layout's Citation
  style) opens its one full editor in place, moved not copied; the sidebar
  and Link Texts keep the font panel; the transliteration scheme and Bold &
  italics have only the card's control.
- `insertion-options-refresh.test.js` — the Insertion Options tray scrolls
  (its end, the transliteration Style, was cut off in Translation and Both),
  a fetch-time change shows "Updating preview…" at once, every Preferences save
  reaches an open sidebar, and the card's transliteration sample drops the
  maqaf with Hebrew punctuation off.
- `translation-version-select.test.js` — the sidebar's version lists: the
  translation list is never reached by the class the Source editions list
  shares, a plain click replaces the selection, Ctrl/Cmd-click toggles, and
  Shift-click selects a range across preview rebuilds. A re-render of the same
  passage keeps the multi-selection, neither list can be left
  empty, the filter box never changes the selection, and a list that isn't
  focused still shows what is selected.
- `card-hebrew-samples.test.js` — the composition card's Hebrew sample has
  one state per Vowels × Cantillation combination (cantillation shows with
  vowels off), each what the insert's filter makes of the full text.
- `voices-transliteration.test.js` — the Voices transliteration menu selects
  (the composition card reaches only its own menu, so a Voices choice never
  changes the Texts transliteration), shows the choice with a sample in
  parentheses, and saves it without resetting *What to insert*. With Citation
  the picker is hidden (its choice kept) and the summary names no scheme.
- `edition-label-rows.test.js` — "Name the edition / translation in the
  title" are rows under each "Link title to Sefaria" in Preferences, shown
  while that title is linked, and nowhere else.
- `surprise-me-shared.test.js` — the sidebar's Surprise Me card and the
  Surprise Me dialog are one form (`shared/surprise-me`), which shows what
  the server inserted.
- `sidebar-controls-ui.test.js` — the tabs show in Simple mode as in
  Everything; a switched-off tab is hidden except while it is open, and the
  bar goes with Texts alone (unless 🧪 is beside it; never in Simple); a
  hidden Quick Actions button goes, and with none left 🏃 goes and the row
  closes up; a hidden Insertion Options control goes in the sidebar only
  (never in Preferences or Link Texts) — each checked by matching the real CSS
  against the real markup in linkedom; one list of ids in the server, the
  markup, the CSS and Preferences; the Sidebar tab is in both interfaces (its
  Insertion Options part in Everything), saved with Save, and takes the
  Insertion Defaults sub-tabs with it.
- `settings-profiles-ui.test.js` — the profiles column is beside the tabs in
  both interfaces (the dialog is wider in Everything); a name is drawn as text (linkedom); a
  switch or new profile asks about unsaved changes first, a rename doesn't;
  every change reloads and tells an open sidebar; the sidebar's picker shows
  with two or more and names the profile in use, and a switch there or in
  Preferences drops the session's Insertion Options changes.
- `preferences-layers.test.js` — the Preferences tab bar, pinned while the
  panel scrolls, paints over every open section (it went under them), and an
  open menu, the overlays and the dialogs still cover it.
- `results-busy-card.test.js` — the sidebar's *Searching Sefaria…* card
  enters in place: not with the insert overlay's centring animation, whose
  transform beat its `transform: none` and drew it up and to the left until
  the animation ended; reduced motion stops it.
- `slides-core-sync.test.js` — `apps-script-slides/core/` is the files in
  `tools/core-manifest.json`, each identical to its source in `apps-script/`
  under a "generated" header, and nothing else; no listed file calls
  `DocumentApp`; the two shared pages (the sidebar, the Session Library
  dialog) bring every partial they include.
- `rpc-surface-slides.test.js` — `docs/rpc-surface-slides.json`, as
  `rpc-surface.test.js` does for Docs: every call the Slides project's pages
  make, the shared sidebar's included, is a listed function at its arity, the
  same arity as in Docs.
- `slides-project.test.js` — the Slides manifest's four scopes (no documents
  scope) and the Docs manifest unchanged; `.clasp.json` holds a placeholder;
  the deploy job is keyed on `CLASP_SCRIPT_ID_SLIDES`; every Docs add-on
  function the Slides project names is defined in it or listed as not reached;
  the Slides version is `docs/VERSION-slides.json`'s wherever it is written.
- `slides-sidebar.test.js` — the shared sidebar as Slides opens it (Texts
  only, the overlay last on the page); every overlay selector still matches
  the shared markup, and what it hides and leaves (linkedom); features not in
  Slides yet answer with a sentence; the Session Library opens the shared
  dialog in Slides, hands back through the cache, and shows Texts' entries
  only while every other stored entry survives removals and resets (the Docs
  add-on shows all); a long source added with Insert anyway is recorded when
  the overlay's `watchPendingInsert` hears "inserted" (it asks every two, then
  five seconds, stops at "gone" or eleven minutes, and says so after three
  failures); the Preferences dialog's two settings,
  its arithmetic equal to the server's, and what Save may write. Help (menu
  and the sidebar's Help link) is Slides' own page: what it says of the menu,
  the targets, the warning's buttons and range and the missing features
  matches the code.
- `server-completeness.test.js`, `sidebar-bootstrap-shape.test.js`.

## How to deploy

```bash
bash pre_clasp_qc.sh apps-script
npm ci --prefix tools/clasp --ignore-scripts   # once; pinned clasp, see tools/clasp/README.md
npx --prefix tools/clasp clasp push   # from the repo root; .clasp.json pins rootDir=apps-script
```

`clasp push` (and the deploy workflow on `master`) only replaces the script
project's HEAD, which you test through Apps Script → Deploy → Test
deployments. **It does not reach Marketplace users.** They run the numbered
version set in Marketplace SDK → App Configuration. To release: run the live
test checklist against HEAD, `clasp version "v<version>"`, then set that
version number in the SDK and save; users get it on their next document open.

The deploy workflow pushes to the project named by the repository variable
`CLASP_SCRIPT_ID` (with the `CLASP_TOKEN` secret), not to the `scriptId` in
`.clasp.json`, and is skipped in any repository that has not set it. Don't
hard-code a repository or script ID into the workflow — the same code is
deployed from more than one repository.

The Slides add-on is a second root: `bash pre_clasp_qc.sh apps-script-slides`
must pass as well, and `node tools/sync-core.js --check`. The workflow's
`verify-slides` / `deploy-slides` jobs are keyed on `CLASP_SCRIPT_ID_SLIDES`
and skipped when it is unset.

The QC script must exit 0 before you push. It walks the nested tree
under the root it is given and checks basename collisions among `.gs` files
(they share one global scope at runtime), balanced `<style>/<script>`
tag counts, Node syntax of every extracted `<script>` body, duplicate
named-function definitions within one entry-template's include graph,
the presence of core search-wiring tokens, and orphan HTML files.

## The Slides add-on

`apps-script-slides/` is a second add-on, for Google Slides: its own Apps
Script project, manifest, scopes and stored preferences. **It has never been
run in Google Slides.** It is built and tested against `SlidesApp` stand-ins
(`test/helpers/slides-app.js`); [`docs/slides-addon.md`](docs/slides-addon.md)
has the design, the decisions taken and the live checks still pending. Never
write that any of it works in real Slides until someone has seen it there.

Rules:

1. **Never edit `apps-script-slides/core/`.** It is copied from `apps-script/`
   by `node tools/sync-core.js`, from the list in `tools/core-manifest.json`.
   Edit the file in `apps-script/`, run the tool, commit both.
   `test/ui/slides-core-sync.test.js` fails on any difference. So **a change
   to a shared file is a change to both add-ons**: run the tool after every
   one, including a migration.
2. **Only a file with no `DocumentApp` call goes in the manifest.** To share
   logic from a file that mixes it with Docs calls, first move the pure part
   into its own file in `apps-script/`, in its own commit, with all tests
   green (`insertion-content.gs` and `hebrew-fonts-docs.gs` were split this
   way). Do not copy the logic into `apps-script-slides/`.
3. **The Docs add-on does not change for Slides' sake:** not its behavior, its
   version, or its OAuth scopes. The Slides manifest has
   `presentations.currentonly` and no documents scope; the Docs manifest has
   no presentations scope. A Slides preference is declared in the shared
   `preferences.gs` with a default, a migration and a schema bump (hard rules
   1 and 2), because that file is shared; the Docs add-on must not read it.
4. **The Slides add-on's version is 0.1**, in `docs/VERSION-slides.json`; the
   owner moves it to 1.0 when they are happy with it. Never move it yourself,
   and list any new place that shows it in that file's `surfaces`.
   `docs/VERSION.json` is the Docs add-on's and does not follow it.
5. **Hard-code no script ID.** `apps-script-slides/.clasp.json` holds a
   placeholder; the deploy job reads `CLASP_SCRIPT_ID_SLIDES`.
6. **A function the shared code asks its host for** (`resolveIncludePath_`,
   `readSurroundingTextStyle_`, `applyMatchedHebrewScale_`, `getUiMode_`…) is
   answered in `server/slides-host.gs`. `test/ui/slides-project.test.js` fails
   when the shared code names a Docs-only function the Slides project lacks.
7. **Every call the shared sidebar can make exists in the Slides project**
   (`docs/rpc-surface-slides.json`). A feature not built for Slides is hidden
   by `slides/sidebar-overlay.html` (CSS only) and its function says "… is not
   available in Slides yet."
8. **The generated tables are never hand-edited:** `server/font-metrics.gs`
   and `slides/font-metrics.html` come from `tools/font-metrics/generate.py`.

What it does today: the Texts sidebar; inserting one source as paragraphs in a
text box (linked title, text, transliteration, credits; Hebrew right to left;
borrowed cantillation marks); placement by the selection, else
`slides_insert_target`; a warning before an insert estimated to fill more of
its place than `slides_insert_warning_chars` allows (a dialog with Insert
anyway and Cancel; the insert is in two steps, see `docs/slides-addon.md`);
its own Help (`slides/help-modal.html`); the Session Library, for Texts'
entries only (the overlay's `sessionLibraryShowsEntry`; any other entry is
kept in storage untouched), long sources added with Insert anyway included
(`watchPendingInsert`). A feature that arrives in Slides
updates Help's *Not in Slides yet* and `docs/slides-user-guide.md` in the same
commit. Not built: tables
(side-by-side, Line by line; the arithmetic is there), splitting across
slides, several translations at once, several sections at once (*Browse…*,
*All of …*), Voices, Lexicon, Link Texts, Transform Divine Names.

## What NOT to rewrite

These utilities are load-bearing, stable, and well-scoped. They have no
known bugs in the current branch. Rewriting them is explicitly
off-scope for any cleanup work:

- `apps-script/attribution.gs` — dual-mode (Apps Script + Node) pure
  helper; the Node test path depends on its exact shape.
- `apps-script/gematriya.gs` — pure helper; has callers in both
  transliteration and insertion paths.
- `apps-script/transliteration.gs` — self-contained transliteration
  engine: the schemes, the word reader (`readWord_`), the override map and
  the dagesh setting. Change a reading rule only with a case in
  `transliteration-reading.test.js` read aloud first.
- The `include()` template pattern (`<?!= include('path/to/partial'); ?>`)
  — this is how Apps Script composes HTML and is the right pattern;
  don't introduce a bundler or a different composition scheme.
- The `CacheService.getUserCache()`-backed sidebar session state
  (`getSidebarSessionState` / `setSidebarSessionState` /
  `clearSidebarSessionState`) — correct and tested.

## Scope fence

This project is a Google Docs add-on for inserting Sefaria sources.
It is **not**:

- a "Review Schema,"
- a "canonical knowledge contract,"
- a "Living Library,"
- a "Commentary Builder,"
- a "GOLEM flow,"
- a "TooltipPayload / ProvenanceRecord / TextAnchor" consumer.

Those concepts belong to unrelated repositories. If a proposed change
uses that vocabulary, reject it; it is almost certainly intended for a
different repo.

## Where everything lives

- `README.md` — user-facing project overview.
- `docs/CHANGELOG.md` — user-facing changes by release.
- `docs/PRIVACY.md` — the technical privacy policy; §2.2 lists every host the
  add-on's pages load from. The add-on and the listing link to Sefaria's own
  privacy policy and terms.
- `docs/archive/` — planning documents from earlier stages; historical only.
- `docs/for-sefaria/marketplace-listing.md` — the store console package: every console
  field, the listing copy, and the release procedure.
- `docs/for-sefaria/for-sefaria-review.md` — what is left for Sefaria to decide, change
  and check to publish this under its own name, and what an in-place upgrade
  of *Sefaria for Google Docs* 1.0 needs.
- `docs/architecture.md` — the server/client boundary, the include
  graph, the storage layers, the RPC surface.
- `docs/VERSION.json` — the single source of truth for the version and
  the preference-schema number. Enforced by
  `test/ui/version-manifest.test.js`.
- `docs/versioning.md` — every release is the next 2.0.X build until the
  owner asks for 2.1 (never move the line yourself), and the one coupling
  that matters: a new preference key needs a default, a migration, a schema
  bump and a manifest bump, all in one commit.
- `docs/regression-log.md` — every bug that has regressed more than
  once, with the pinning test that now holds it down.
- `docs/rpc-surface.json` — frozen server-function surface.
- `docs/slides-addon.md` — the Slides add-on: what is built, how it shares
  code, placement, the overflow warning's arithmetic, the Phase 3 table
  design, the proposed path to 1.0, and the live checks still pending.
- `docs/slides-user-guide.md` — the Slides add-on's end-user guide; its Help
  says the same, more briefly. README *Try the Slides add-on* installs it as
  a test deployment.
- `docs/contents-navigation-plan.md` — tables of contents below the book (a
  commentary's amud or chapter) and tiers for books with named parts
  (liturgy), Select multiple and the Library window's Contents tab, all
  built, each with what differs from the plan; the owner's open questions.
- `docs/rpc-surface-slides.json` — the Slides add-on's server-function surface.
- `docs/VERSION-slides.json` — the Slides add-on's version (0.1).
- `apps-script-slides/` — the Slides add-on's project. `core/` is generated.
- `tools/sync-core.js`, `tools/core-manifest.json` — copy the shared files
  into `apps-script-slides/core/`; `--check` reports drift.
- `tools/font-metrics/` — generates the font metrics table (advance and line
  height of every picker font) the Slides add-on estimates a box's capacity
  with. Never hand-edit its two outputs.
- `tools/hebrew-font-coverage/` — generates the table of which Hebrew marks
  each font lacks (`server/hebrew-font-coverage.gs`, `shared/fonts/coverage.html`)
  from the font files. Never hand-edit those two; re-run the generator.
- `tools/mishneh-torah-sections/` — generates
  `server/mishneh-torah-sections.gs`, the names each Mishneh Torah section is
  cited by and the title Sefaria files it under, from Sefaria's own title
  variants plus `corrections.txt`. Never hand-edit the `.gs`.
- `docs/edition-survey.md`, `docs/edition-survey/` — the survey of every
  edition of Sefaria's base texts for inline commentary and notes markup:
  method, totals, what Commentary and Notes cover and what they don't, and
  the per-edition CSV. `tools/edition-survey/` takes it again (`survey.py`,
  `summarize.py`); `reviewed.json` holds the hand verdicts on editions left
  out. Read it before registering a Commentary edition.
- `tools/proper-names/` — generates `server/proper-names.gs`, the names the
  transliteration capitalizes, from STEPBible's tagged Tanakh (CC BY 4.0) and
  `talmud-names.txt`. Never hand-edit the `.gs`; add a Talmud name to the
  `.txt` and re-run the generator.
- `apps-script/server/settings-file.gs` — the settings file (Preferences → Import/Export): what an export holds and what an import may write.
- `apps-script/server/settings-profiles.gs` — settings profiles (Preferences'
  Profiles column, the sidebar's Profile list): what a profile holds, and how
  a switch stores and restores it.
- `test/tests/` — Node unit tests.
- `test/helpers/` — the `SlidesApp` stand-ins and the loader for the Slides
  project.
- `test/ui/` — contract / snapshot / wiring tests.
- `pre_clasp_qc.sh` — the last line of defense before `clasp push`.
- `environment.yml` — micromamba / Miniconda environment for the
  development tools (Node 22, Python 3, Bash 4+, git, fontTools); the npm
  packages still come from `npm ci`. See README *Development tools*.

### Selection and setup contracts

- Selection-scoped linking captures body offsets and document/tab identity before opening review. Never upload outside the selected slices, substitute a same-text occurrence elsewhere, or fall back to whole-document scanning on selection failure. Insert Source from Selection always opens review (including quiet saved mode); unresolved/fuzzy queries can move to the prefilled Texts sidebar.
- The legacy setup preset resets active preferences to the documented compatible look/workflow with Voices/Lexicon off; do not downgrade v3, attribution, privacy or edition handling. Reset in rerun preserves named profile snapshots and upload consent. Keep starts from current preferences without purpose presets overwriting them. The Help submenu remains fixed at the bottom.

### Interface and settings-transfer contracts

- Simple/Everything changes visibility, not explicit search-tool preferences. Disabled Voices/Lexicon remain absent from the menu and Menu Bar editor. The UI updates only the saved menu baseline on a mode switch; never mark unrelated unsaved form edits as saved.
- The Import/Export modal is available in both modes. Simple targets the active preferences; Everything selects a profile, defaulting to its text/layout/appearance keys. Shared search/linking/menu/sidebar settings require explicit opt-in and checked import groups. Active export includes valid unsaved form values; inactive export uses the saved snapshot. Inactive-only imports never activate that profile or reload the active form. Target-aware RPCs verify the mode and active profile identity before writes; import does not change the interface. Preserve older RPC signatures for already-open clients. No new persistent schema key.

- Linker occurrence identity is the document span, not the canonical ref. Repeat recovery must stay inside scanned segments, require an independently verified fully addressed same ref, and never copy ambiguous/context-only citations or overwrite existing links. Do not log document text.

## Working rules

Where a rule elsewhere in this guide is more specific, that rule wins.

### Scope and regressions
- Change only what was asked. No redesigns, refactors, restyling or moved sections unless they were requested. If something else looks wrong, say so and ask; don't fix it in the same patch.
- Before finishing, check that features which worked before still work. This matters most for features near the change (multi-select of versions and translations, insert-from-selection, accordions, selectors). A fix that brings back an old bug is not done.
- Reuse existing components, styles and patterns. When a control already exists elsewhere in the UI, use the same one so screens stay consistent; don't build a new variant.
- Prefer a small, sturdy fix to a clever, brittle one. Remove dead or commented-out code that the change leaves behind.
- Split large tasks into smaller steps rather than attempting everything in one pass.

### Git and pull requests
- Before starting, and again before opening or updating a PR, fetch and sync with the default branch. Resolve merge conflicts yourself before handing back for review.
- Before creating a branch or PR, check whether one already exists for this work.
- Push only to this repository's `origin`. If a push is refused, stop and report it. Don't try other remotes or upstream repositories.

### Verify; don't assume
- Never say something is fixed, committed or pushed without checking (`git status`, `git log`, the actual output). Say plainly what was tested and what still needs a manual check, such as a live Google Doc or a WordPress site.
- Don't invent commands, flags, API fields or behavior. Check the docs, `--help`, or a real API response first, and say so when unsure.
- Read the details already given in the conversation and in the repo docs (secrets already configured, README sections, etc.) before asking for them again.

### Docs travel with the code
- In the same change, update everything the change affects: Help and tutorial pages, walkthroughs, CHANGELOG/release notes, tests, and this agent guide (if CLAUDE.md and AGENTS.md both exist, keep them in sync).
- Label changes accurately: an enhancement is not a bug fix.

### Honest, plain-language output for users
- No silent failures and no dead ends: tell the user what happened and what they can do next.
- Never quietly fill in, substitute or alter source text. Accuracy matters for academic and research use.
- UI and docs wording must match actual behavior (including PRIVACY.md and similar files).
- Keep the UI light: short labels and tooltips, with the explanation and design reasoning in the Help docs.
- No developer jargon or unexplained placeholders in user-facing text, or in replies to the person you are working with. If an instruction involves a tag, token or placeholder, say exactly what it is and where it goes.
- When upgrading, keep existing users' preferences and formatting by default.

### Versioning
- Follow the repository's version convention. Don't bump the minor or major version unless asked.

### Bold & Italics (B&I)
- Emphasis options act on the translation only, never on the Hebrew or other source text.
- Italics are not commentary. Bold and brackets are interpreted only through a verified edition profile (hard rule 10).
