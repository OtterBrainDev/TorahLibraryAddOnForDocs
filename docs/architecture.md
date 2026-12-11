# Architecture

This is a short map of the server/client boundary, the include graph,
the storage layers, and the RPC surface. It is deliberately under
1,000 words. If you need more detail, the source is small; read it.

## System shape

```
                                   Google Docs
                                        │
                                        ▼
              ┌─────────────────────────────────────────────┐
              │         Google Apps Script runtime          │
              │  apps-script/*.gs     (server; V8 runtime)  │
              │  ────────────────                           │
              │   onOpen, menu triggers, google.script.run  │
              │   targets, Sefaria API calls, document      │
              │   mutation, UserProperties / CacheService   │
              │   IO, HtmlService.createTemplateFromFile()  │
              └──────────────┬─────────────┬────────────────┘
                             │             │
                HtmlService  │             │  google.script.run
                (server-side │             │  (client → server RPC)
                 templating) │             │
                             ▼             │
              ┌──────────────────────────┐ │
              │     Browser document     │ │
              │  (sidebar / dialog DOM)  │ │
              │                          │ │
              │ apps-script/*.html       │◄┘
              │ composed via `include()` │
              │ templates into one of:   │
              │  sidebar.html            │
              │  preferences.html        │
              │  surprise-me.html        │
              │  help-modal.html         │
              │  feedback-modal.html     │
              │  session-library-modal.html
              │  gematriya-count.html    │
              │  release-notes.html      │
              └──────────────────────────┘
```

## Entry templates (top-level `HtmlService` outputs)

Each of these is its own `HtmlService.createTemplateFromFile(...)` call
and produces an independent DOM. Script bodies in the HTML partials
that one entry includes are co-resident in that entry's window scope,
but not with another entry's. This matters for the duplicate-function
QC check (see `pre_clasp_qc.sh` step 6).

- **`sidebar.html`** — the main sidebar; most functionality lives here.
  Composes most of `sidebar/js/*.html`, the `shared/ui/*` partials,
  and the `css/` tokens and components. Its three search tabs share one
  workflow, `sidebar/js/search-tabs` (see *The search tabs* below); each tab's
  own code is in `search-controller` (Texts), `voices` and `lexicon`.
- **`preferences.html`** — preferences dialog. Composes `preferences/css`,
  `preferences/js` and `preferences/settings-file-js` (the ⇅ Import/Export
  modal in either interface, which reaches the dialog through
  `window.PreferencesDialog`).
- **`surprise-me.html`** — "surprise me" random-text dialog: the shared
  `shared/surprise-me` form, the same as the sidebar's Experimental card.
- **`linker-results.html`** — the Link Texts review dialog. A template
  (`createTemplateFromFile`, not a plain file) so its "Customize this
  insertion" panel can include the shared insertion options below.
- **`first-run-setup.html`** — first-run setup, shown once to a new user
  (`server/first-run.gs`). Composes `first-run-setup/css` and
  `first-run-setup/js`. See `docs/first-run-setup-design.md`.
- **`help-modal.html`**, **`feedback-modal.html`**,
  **`session-library-modal.html`**, **`gematriya-count.html`**,
  **`release-notes.html`** — standalone modal dialogs, each its own scope.

### Native form controls and Google's stylesheet

`shared/ui/head` loads Google's add-on stylesheet (`add-ons.css`) into the
cascade layer `google-addons`, and declares the layer order
`google-addons, native-controls`. `shared/css/native-controls` (included
right after the head by every templated page) is layer `native-controls`:
the base look of `select`, `option`, text-like `input`s, `textarea`,
checkboxes, radios, colour pickers and `button`, from the `--control-*`
tokens at its top. Component CSS is unlayered, so it beats both layers
whatever its specificity. A component sets only what it wants to differ.
`test/ui/native-controls.test.js` pins the layering, the include and a base
rule for every `<input type>` the add-on uses. `release-notes.html` imports
the sheet the same way. `help-modal.html`, `feedback-modal.html` and
`gematriya-count.html` don't load Google's sheet and style their few
controls inline.

## Server files

- `apps-script/server/*.gs` — server logic, one file per domain.
  All `.gs` files share one global scope at runtime, so the split is
  organizational; `pre_clasp_qc.sh` rejects basename collisions.
  - `menu.gs`, `menu-layout.gs` — the add-on menu (customizable from
    Preferences → Menu Bar), sidebar bootstrap, and dialog launchers.
  - `session-library.gs` — the Session Library dialog's page and its
    hand-off back to the sidebar (`saveSessionLibraryAction` /
    `checkSessionLibraryAction`, in the user cache). No `DocumentApp` call:
    `menu.gs` shows the page in a Docs dialog. Opened from *Browse…*
    (`contentsLibraryPopup`) it is also given a reference and opens on its
    Contents tab (`getContents`, in `sefaria-fetch.gs`); *Send to sidebar*
    adds `selectedRefs`, `contentsRef` and `contentsTitle` to the hand-off,
    and the sidebar inserts them with `insertReferences` (`insertion.gs`),
    which fetches and checks every section before writing any. Before that
    the sidebar asks `getSectionsTranslationCoverage` (`sefaria-fetch.gs`,
    one `text_only` request a section) which translations each has, ranks
    them (`contentsRankByCoverage` / `assignSectionTranslations` in
    `shared/contents/js.html`, by `several_sections_translation`) and sends
    `translations: {ref: versionTitle}`; a reply in another edition stops the
    insert before any write. Each section's answer also carries its
    `indexTitle` and `categories`, so the sidebar can ask
    `sourceCommentaryProfile_` whether the translation it takes is an edition
    with an inline-commentary profile, and hide Commentary when none is (a
    commentary text such as Tosafot never is).
  - `first-run.gs` — first-run setup and the Simple / Full interface mode
    (`ui_mode`), including the Simple menu and switching between modes.
  - `factory-preferences.gs` — the 1.0-style Factory preset, reusable profile
    resets, and account preference saves.
  - `settings-file.gs` — Preferences → Details → ⇅ Import/Export: export JSON, preview
    and apply checked groups of valid `SETTINGS` keys. Target-aware RPCs
    validate interface and active-profile identity and can update inactive
    snapshots without switching profiles. Simple targets current preferences;
    Everything defaults to profile keys, with shared settings opt-in. The new
    modal preserves interface mode; older RPCs retain their compatibility
    behavior and signatures.
  - `settings-profiles.gs` — settings profiles: named sets of the Text and
    layout / Fonts settings, switched from the Preferences rail in either
    interface or from the sidebar (see Storage layers).
  - `preferences.gs` — the `SETTINGS` list, `getDefaultPreferences()`,
    account preferences (`UserProperties`) and sidebar session state
    (`CacheService`).
  - `sefaria-fetch.gs`, `search.gs`, `lexicon.gs`, `sheets.gs` — calls
    to Sefaria's API (texts, search, dictionary, source sheets).
  - `insertion.gs` — writing sources into the document, including
    typography, attribution and multi-translation inserts.
    `insertion-content.gs` holds what an insert says (title text, credits,
    citation, transliteration, source-text options) with no `DocumentApp`
    call; likewise `hebrew-fonts.gs` plans the borrowed Hebrew marks and
    `hebrew-fonts-docs.gs` sets them. The pure halves are shared with the
    Slides add-on (`tools/core-manifest.json`).
  - `transliterated-title.gs` — the title of the transliteration's own
    column: Sefaria's Latin title for the Hebrew one (picked from its
    unmarked list by matching the Hebrew consonants), else the Hebrew title
    transliterated from a pointed spelling, else the Latin reference.
  - `document-actions.gs` — Link Texts with Sefaria, Transform Divine
    Names, Insert Source from Selection, Unlink.
  - `linker-prefilter.gs`, `citation-abbreviations.gs` — the local
    citation scan that limits what the linker uploads, and traditional
    citation forms.
  - `text-processing.gs` — Hebrew display filters and divine-name
    replacement.
  - `utils.gs` — small shared helpers.
- `apps-script/triggers.gs` — the `onInstall` / `onOpen` simple
  triggers. Kept at the project root deliberately (see its header).
- `apps-script/attribution.gs` — dual-mode (server + Node test) pure
  helper for English translation attribution lines.
- `apps-script/gematriya.gs` — gematriya numerals.
- `apps-script/transliteration.gs` — Hebrew-to-Latin transliteration.
- `apps-script/surprise-me-feature.gs` — "surprise me" handler.
- `apps-script/config.gs` — `DEV_FLAGS` object.
- `apps-script/ui_core.gs` — shared UI-side helpers.
- `apps-script/migrations.gs` — (added Stage 2) preferences schema
  migration on `onOpen`.

## Sefaria text boundary

`server/sefaria-fetch.gs` reads passage content through Texts v3, resolves
reference bounds through `/api/ref/`, and uses the Versions catalog for exact
edition/language-family requests. Its adapter retains the internal `he` /
`text` and edition metadata contract before display filters run. A bilingual
publication may give both roles the same title; identity includes the edition's
language/role, not the title alone. Link Texts'
batch recovery uses the same metadata planner and response normalizer, with
bounded traversal and response-identity checks. A reference above a text's
section level that is not a book (*Tosafot on Berakhot 2a*, *Rashi on Genesis
1*) is a part: the sidebar lists its contents from the Ref and shape data,
and elsewhere it is fetched as its whole range, within
`WHOLE_SECTION_LIMITS_` (a confirmation above the limit, never whole above
the ceiling; `getLinkedSourceSizes` tells the Link Texts dialog which parts
need one). A book with named parts (*Siddur Ashkenaz*, *Tanya*) is listed
in tiers in the sidebar, read from its index schema
(`/api/v2/raw/index/<title>`) paired leaf by leaf with its shape; when they
don't pair, its flat list stays. Other Sefaria operations
keep their current routes. Do not reintroduce a v1 passage-reader fallback:
the supported Versions metadata endpoint is distinct from the deprecated
v1 content endpoint.

| Request purpose | Selector and format contract |
| --- | --- |
| Default passage | Repeated `version=primary` and `version=translation` |
| Exact edition | Catalog language family plus exact version title, including whitespace |
| Display and insertion | `return_format=default`, retaining source HTML for the shared processor |
| Passage availability | Repeated `version=family\|all` for known families, `return_format=text_only` |

All text requests disable segment filling. Cache public reference plans and
compact catalog metadata, not text; passage catalogs must not be reused as
whole-book catalogs. An omitted or failed availability answer remains unknown.
Some available editions have incomplete coverage: align by chapter/verse,
preserve gaps and do not substitute another edition's words. Validate the
requested output before modifying the document.

See [the Sefaria API notes](sefaria-api-migration.md) for the full endpoint
inventory, observed service behavior and validation boundary. Run
`npm test` and, for relevant changes, the opt-in read-only
`node tools/check-sefaria-v3.js` (Node 22+ and Python 3). This exercises
production helpers against Sefaria, not Google Docs. The
[live checklist](live-test-checklist-2.0.0.md) covers actual document insertion,
sidebar behavior and latency.

## Source commentary and notes

`server/source-text.gs` owns semantic note extraction and exact-edition
commentary profiles. `tools/sync-source-text.js` generates the identical
client implementation at `shared/source-text.html`. Both preview and
insertion use it. It emits escaped text and a fixed set of formatting tags;
the existing allowlist sanitizer for other rich-content surfaces is unchanged.
Image descriptions are plain text in both outputs; images and their URLs are
never emitted or fetched by this processor.
Notes are recognized by Sefaria's classes before commentary filtering, so a
bold footnote lemma cannot erase unbold translation words. `source_notes_mode`
(schema 32) controls a labelled Notes section (Separate, the default), Inline or Omit. It applies to
both source and translation; Separate creates text, not native Docs footnotes.

Commentary profiles are bounded by exact edition, language and corpus:
bold base text (William Davidson English Bavli and Mishnah, Kehot Chumash,
Atlas's Malbim-based Ruth, Esther and Song of Songs, The Sefaria Sulam) or
bracketed additions (Silverstein's Rashi Chumash, Rashi Ketuvim and Mishnah
with Bartenura), listed in `SOURCE_COMMENTARY_EDITIONS_`. Unknown conventions
preserve text and source emphasis. Brackets are processed per original segment,
with nested brackets supported and malformed segments preserved whole.
The [Sefaria API notes](sefaria-api-migration.md) record the primary-source evidence.

Sidebar option refreshes carry the selected translation and source edition,
including ordered multiple translations. A callback rechecks its request
ownership after rebuilding the preview; a newer edition request must not be
overwritten by an older response. The missing-edition guard keeps insertion
disabled until the editions required by Display have matching text. An unused
role cannot block single-language output; switching to Both revalidates its
required editions before making a previous partial reply insertable.

## The search tabs

Texts, Voices and Lexicon declare themselves in `SEARCH_TABS`
(`sidebar/js/search-tabs`): how the tab searches, which text it suits, how
many results a search found, what its selection holds, what a pin of one of
its results keeps (the Session Library entry, with its `mode`) and how that
result is found again. The shared part:

- A search is a **run** (`createSearchRun`) with its own results
  (`queryState`), corpus filter state (`resultPostProcessState`), hint and
  loading flag. A Texts run also has `more`, the paging of its search
  results: Sefaria answers 50 hits a page, one per edition, which
  `mergeSearchHitsByPassage` (pure, `results-render`) turns into one row per
  passage; "Show more results" (`loadMoreTextResults`) asks for the next page
  with `start` and merges it into the rows listed. Library matches are the
  direct match and title matches; hits are the search results. A tab has one current run; an answer for a run its tab has
  replaced is dropped (`isCurrentSearchRun`, BUG-005).
- Only the **shown** tab's run is drawn: its two objects *are* the globals
  `queryState` and `resultPostProcessState`. A run in a hidden tab is processed
  by the same `computeResultPostProcessing(mode, …)` (no DOM), with that tab's
  preferences, so its badge count is right.
- **Switching tabs never searches.** `setSidebarMode` calls `stashSearchTab`
  (keeps the selection with the run) and `showSearchTab` (draws the tab's run
  if it is for the text in the box, else offers to search it). The Texts
  preview, versions and source card are left in the DOM while another tab is
  shown (`resetSelectedResultView` clears them only in Texts), and fetched
  again on return only if something changed meanwhile (`textsPreviewStale`).
- **Enter** searches the shown tab and, in the background, every other tab
  that suits the text and has no run for it (`prefetchOtherSearchTabs`);
  typing searches the shown tab only.
- A tab's "corpora" are Texts' corpora, Voices' topic categories
  (`VOICES_TOPIC_CATALOG`) and the Lexicon's dictionaries
  (`LEXICON_DICTIONARY_CATALOG`), each with a saved order and exclusions;
  `getPreferenceCorpusOrder` / `getPreferenceExcludedCorpora` take the tab.
- A Session Library entry reopens in its own tab (`openSessionEntry`): the
  search that finds it runs there, and the entry is selected when that run
  answers (`run.openEntry`), never after a delay.

`test/tests/search-tabs.test.js`, `voices-topics.test.js` and
`session-pins.test.js` run the real partials through
`test/tests/helpers/sidebar-search-harness.js`.

## Storage layers

1. **`UserProperties`** (account-scoped, persistent). Holds every
   user preference listed in the `SETTINGS` array in
   `server/preferences.gs` — fonts,
   filters, divine-name replacement choices, display mode defaults.
   Migrations live in `apps-script/migrations.gs` and run on `onOpen`
   and first sidebar load, keyed by `prefs_schema_version`.
   Settings profiles (`server/settings-profiles.gs`) live here too, outside
   `SETTINGS`: `settings_profiles` is the index (names, and which is in
   use), and `settings_profile_<id>` a snapshot of each profile *not* in use.
   The profile in use is the ordinary stored preferences, which every reader
   reads as before; a switch keeps the outgoing values and writes the incoming
   ones in one `setProperties`. A snapshot records its schema and is brought
   forward through `applyMigrationsFrom_` when it comes back, so a migration
   must work on any getProperty / setProperty / deleteProperty store.
   Document overrides (`server/document-preferences.gs`) use a private
   `document_preferences_<hash>` property for each Google Doc, independent of
   the active Docs tab. They hold explicitly saved keys with a schema stamp
   and overlay reusable defaults before sidebar session settings are applied.
   Clone Account Settings writes a copy of the built-in User Profile and shared
   account settings. The preview arrow only writes to the open sidebar session.
   Preferences uses the same unsaved-edit prompt for profile switches and
   in-dialog dismissal. The host title bar is managed by Google Docs.
2. **`CacheService.getUserCache()`** (ephemeral, 6h max TTL). Holds
   per-session sidebar state — the in-progress selected result,
   temporary preference overrides, session-library entries. Accessed
   via `getSidebarSessionState` / `setSidebarSessionState` /
   `clearSidebarSessionState` (`server/preferences.gs`). This is the primitive a
   future AI-key Route-3 flow would reuse.
3. **`Script Properties`** — not used. (They held the AI gateway's
   shared secret before that feature was detached.) The add-on stores no
   credential anywhere; see hard rule #4 in `CLAUDE.md`.

## RPC surface (client → server)

Every server function reachable via `google.script.run` is listed in
`docs/rpc-surface.json` with its arity and defining file.
`test/ui/rpc-surface.test.js` fails if:

- a listed function is renamed, removed, or has its arity changed
  without updating the snapshot;
- the client calls a server function that is neither listed nor on the
  `_knownBrokenCalls` allowlist.

Changing the RPC surface requires updating the JSON in the same commit,
adding a row to `docs/regression-log.md`, and walking every caller.

## Include graph

An HTML partial is pulled into an entry template by a scriptlet of the
form `<?!= include('path/to/partial'); ?>`. The `include()` function
is a thin wrapper over `HtmlService.createHtmlOutputFromFile`. Paths
are relative to the clasp root (`apps-script/`), minus the `.html`
suffix.

Where paths join: `shared/ui/*` partials are included by every entry
template (head, api, feedback, state, dom, core-shared). The insertion
options are shared by more than one entry, so they live under `shared/`
too and know nothing about their host:

- `shared/composition-card/*` — shared Notes choice (both languages), then a Source section
  (vowels, cantillation, Hebrew punctuation, font, transliteration) and a
  Translation section (punctuation, Commentary, font), each a `<details>` that folds
  to a summary line; `openSections` in `data-cc-features` opens them
  (Preferences). `initCompositionCard` also drives the Line #s and Citation
  pills, which sit in the insertion options' row by id. Sidebar, Preferences
  and the Link Texts dialog.
- `shared/insertion-options/*` — the Display and Layout pickers, and the row
  under them with Line by line, Line #s and Citation
  (`initInsertionOptions`). Notes is in the composition card, not Layout. It also hides the card's transliteration Position
  where it doesn't apply, and its Arrangement icons sketch the
  transliteration's place and Line by line (`getState().transliterationOn` /
  `transliterationPosition`; the card calls `updateInsertionOptions` after
  each update). The sidebar's Layout tray, the Link Texts
  dialog's "Customize this insertion" panel, and Preferences. Each host
  passes its own state (`getState`) and decides what a choice does
  (`onSelectDisplay`, `onSelectLayout`): the sidebar saves it, the dialog
  keeps it for one pass, Preferences writes it into the form. Preferences
  sets `expanded: true` (both pickers open and labelled, no dropdowns) and
  `hideInapplicable: false` (every default stays editable).
  `test/ui/insertion-options.test.js` fails if a page grows its own copy of
  the cards, their CSS, or their wiring.
- `shared/surprise-me/*` — the Surprise Me form (`initSurpriseMeForm`), in
  the sidebar's Experimental section and the Surprise Me dialog, which adds
  Cancel. `test/ui/surprise-me-shared.test.js` fails if either grows fields
  of its own.
- `shared/contents/js` — what the sidebar and the Session Library window's
  Contents tab both need from a list of contents: an entry's text
  (`bookContentsEntryText`), which entries can be selected, a selection merged
  into ranges where neighbours meet (`mergeContentsSelection`), and a tier's
  *All of …* entry (`contentsAllOfEntry`). Shared with Slides.
- `shared/ui/busy-overlay` — `modalBusyShow` / `modalBusyHide`: the dialogs'
  spinner overlay while a save runs (Preferences, Link Texts, first-run
  setup), in the sidebar busy overlay's colours.
- `.cc-card--stacked` (composition card CSS) — the card's single centred
  column for narrow hosts (sidebar tray, Link Texts dialog).
- `shared/fonts/*` — every font list (`populateFontSelect`) and the
  composition card's font buttons (its `fonts` feature). `coverage.html` is
  generated by `tools/hebrew-font-coverage/` from the font files: which Hebrew
  marks each Google Font lacks. `js.html` plans the preview with the same rule
  the insert uses (`server/hebrew-fonts.gs`: only the marks a font lacks are set
  in Noto Serif / Sans Hebrew), so the preview shows what the document will.
  `test/tests/hebrew-fonts.test.js` holds the two planners together.

Because `include()` returns a partial's raw content, a partial cannot include
another: a host includes `shared/insertion-options/markup` and
`shared/composition-card/markup` side by side, in the container it passes as
`root`. Everything else is specific to one entry — `sidebar/js/*` is only reachable from
`sidebar.html`, `preferences/*` only from `preferences.html`, etc.
`pre_clasp_qc.sh` step 6 uses this graph to distinguish real
function-name collisions from false positives (same name in two
entries that never co-exist).

## The "don't silently diverge" guardrails

- `docs/rpc-surface.json` + `test/ui/rpc-surface.test.js` — server
  side of the client/server contract.
- `test/ui/contracts/sidebar-bootstrap.schema.json` +
  `test/ui/sidebar-bootstrap-shape.test.js` — shape contract for the
  object `getSidebarBootstrapData` returns. The sidebar also validates
  the shape at load time and logs a structured `console.warn` on
  mismatch (`apps-script/sidebar/js/bootstrap.html`).
- `test/ui/contracts/selector-contracts.json` +
  `test/ui/selector-contracts.test.js` — the DOM ids and classes the
  server RPC depends on.
- `test/ui/contracts/js-contracts.json` +
  `test/ui/js-contracts.test.js` — each JS partial defines the
  functions it claims to own.
- `test/ui/contracts/include-wiring.contract.json` +
  `test/ui/include-wiring.test.js` — each entry template pulls in its
  expected partials.
- `test/ui/snapshots/*.snap` + `test/ui/template-snapshots.test.js` —
  byte-for-byte snapshots of the four active entry templates.
- `pre_clasp_qc.sh` — basename collisions among `.gs` files, balanced
  tag counts, Node syntax check of extracted `<script>` bodies,
  duplicate named functions within one entry's include closure, core
  search-wiring tokens, orphan HTML files.

If you're about to change something that one of these guardrails
covers, update the guardrail in the same commit. If a guardrail is
in the way, ask whether the change is really correct before disabling
the guardrail. These exist because the same bugs have landed more
than once.

## The Slides add-on

`apps-script-slides/` is a second Apps Script project, for Google Slides. It
shares this add-on's Docs-free server code and its sidebar as generated copies
under `apps-script-slides/core/` (`tools/sync-core.js`,
`tools/core-manifest.json`), and answers for itself the few functions that
code asks a host for. It has its own `UserProperties`, so the two add-ons do
not share stored preferences. See [`slides-addon.md`](slides-addon.md).
