# Walkthrough 2 — Under the hood

**Audience:** developers, including Sefaria engineers reviewing the add-on.
**Time:** 45–60 minutes. **Format:** two windows side by side: a Google Doc
with the add-on on the left, this repository and the Apps Script
**Executions** page on the right. Each section is one user action, followed
by what runs on the client and the server.

For the short map, see [`docs/architecture.md`](../architecture.md). This walkthrough follows a
request through that map. File references are to `apps-script/` unless noted.

---

## 0. The shape of the thing (5 min)

Say this first, because it explains most of the design decisions:

- **It's a Google Docs editor add-on in Apps Script (V8).** No server of its
  own, no database, no account. Google runs the code, under the user's
  identity, with four OAuth scopes (`appsscript.json`):
  `documents.currentonly`, `script.container.ui`, `script.external_request`,
  `script.storage`. The add-on can touch **only the open document**.
- **Two runtimes.** `.gs` files run on Google's servers. `.html` files are
  rendered by `HtmlService` into a sandboxed iframe in the user's browser. The
  only bridge is `google.script.run.fn(args)`: asynchronous, JSON-serialisable
  arguments, and **silent if `fn` doesn't exist**. That last point is why
  `docs/rpc-surface.json` exists.
- **One global scope.** Every `.gs` file, including those under `server/`,
  shares a single global namespace at runtime. The directory split is only for
  organisation. `pre_clasp_qc.sh` rejects duplicate basenames because of this.
- **No module loader, no bundler.** HTML is composed server-side with
  `<?!= include('path/to/partial'); ?>` (`server/utils.gs:include`). Nothing
  under `apps-script/` depends on an npm package. `linkedom` is a test-only
  devDependency.
- **Sefaria is the only data source.** Every network call goes to
  `www.sefaria.org` through `UrlFetchApp` on the **server**. The browser side
  loads only jQuery (with SRI), a Google font and stylesheet, and Sefaria
  images. See `docs/PRIVACY.md` §2.2.

Show `apps-script/` in the file tree:

```
triggers.gs            onInstall / onOpen: must stay at the root (regression log)
migrations.gs          schema-versioned UserProperties migrations
server/                one file per domain; menu, search, fetch, insertion, linker…
sidebar.html           the main entry template → sidebar/js/*, shared/ui/*, css/*
preferences.html       second entry template
first-run-setup.html   the one-time setup dialog (first-run-setup/*)
shared/                partials more than one entry includes: ui/* everywhere
                       (ui/busy-overlay is the dialogs' spinner);
                       insertion-options/*, composition-card/* and fonts/*
                       (the Insertion Options controls) in the sidebar,
                       Preferences and Link Texts
*.html (root)          standalone dialogs, each its own window scope
attribution.gs, gematriya.gs, transliteration.gs   pure, Node-testable helpers
```

---

## 1. Install and open (5 min)

**Do:** install the test deployment in a Doc (README *Try it before it is
published*). Open **Extensions**.

Three ways to run this code behave differently at this step. A **test
deployment** (Apps Script → Deploy → Test deployments → Execute) runs HEAD as
an editor add-on, but only for editors of the script project. A copy of the
**script-enabled preview document** carries its own bound copy of the script:
`onInstall` never fires there, `onOpen` runs as a bound script's simple
trigger, Google asks for authorization the first time a menu item runs, and
opening the sidebar seeds, migrates and shows first-run setup instead
(`openSharedSidebar_` → `maybeShowFirstRunSetup_()`).
The **Marketplace release** runs the numbered version set in the SDK (section
9) and is not published yet.

**What runs:**

1. `onInstall(e)` (`triggers.gs`) calls `seedDefaultPreferences_()`
   (`migrations.gs`). It writes every key from `getDefaultPreferences()`
   (`server/preferences.gs`) that the user has **no stored value for**, and
   never overwrites one. `menu_layout` is deliberately left unset, so the user
   keeps tracking the code's default menu.
2. `runUserPreferenceMigrationsIfNeeded_()` reads `prefs_schema_version` and
   runs every `migrateToV<N>_` with `from < N`, then stamps `36`
   (`PREFS_SCHEMA_CURRENT_`). Each migration only fills keys that are absent,
   or rewrites a value whose meaning changed (v24's old `teamim_filter =
   "torah"`, which meant Tanakh only, becomes `"tanakh"`).
3. `onInstall` then calls `onOpen(e)` itself, because `onOpen` doesn't fire
   for the document you install from. Before this fix, the menu only appeared
   after a reload.
4. `onOpen` never ends without a menu. In `AuthMode.NONE`, before the user
   has authorised, reading `PropertiesService` isn't allowed, so it builds the
   starter menu with `installStarterMenu_()` (`triggers.gs`, from
   `FACTORY_PREFERENCE_VALUES_`). In `AuthMode.LIMITED` (a shared document
   whose editor hasn't granted the add-on's scopes) it checks authorisation
   and builds the same starter menu if it isn't granted. If a migration
   throws, it logs the error and carries on; if building the user's own menu
   throws, it logs that and installs the starter menu.
5. Back in `onInstall`, `maybeShowFirstRunSetup_()` (`server/first-run.gs`)
   opens `first-run-setup.html` if `first_run_setup` is `"pending"`, and
   otherwise the release notes. Seeding writes `pending` only for a user with
   no stored value; `migrateToV20_` writes `done` (and `ui_mode = full`) for
   everyone who already had settings, so an upgrader never sees setup. The
   dialog's answers go through the pure `planFirstRunPreferences_()`, which
   stores only values that differ from the current ones: clicking straight
   through writes nothing but `first_run_setup = done`.
6. `buildAndInstallMenu()` (`server/menu.gs`) takes the stored `menu_layout`
   (or the default), plans it with the pure `planMenuFromLayout_()`
   (`server/menu-layout.gs`: each item at most once, Preferences and Help
   always last), and adds it with `installMenuPlan_()`.

**Why it looks like this:** the hard rules in `CLAUDE.md` 1–2 and the first
row of `docs/regression-log.md`. A preference added with a `false` default and
no migration once turned divine-name substitution off for every upgrading user.
Now every new key comes with a default, a migration, a schema bump, a
`VERSION.json` bump and a changelog entry, all in the same commit
(`docs/versioning.md`). `test/ui/version-manifest.test.js` enforces this.

**Show:** `test/tests/migrations.test.js`, `test/tests/triggers.test.js` and
`test/tests/first-run-setup.test.js`.
Both load the real `.gs` into a `vm` context with fake `PropertiesService` and
`DocumentApp` objects.

---

## 2. Open the sidebar (5 min)

**Do:** Extensions → Sefaria for Google Docs → **Texts**.

**What runs:**

1. `textsHTML()` → `openSharedSidebar_('texts')` (`server/menu.gs`).
2. `HtmlService.createTemplateFromFile('sidebar')` evaluates `sidebar.html`,
   which composes its partials with `include()`: `shared/ui/head` (CSP, jQuery with
   SRI), `css/tokens`, `sidebar/js/*`. `template.uiMode = getUiMode_()` lands
   on `<main data-ui-mode="simple|full">`. Server data is embedded as
   `appConfigJson = toEmbeddedJson_(getUiAppConfig_(…))` (`ui_core.gs`). Any
   force-printed template variable must go through `toEmbeddedJson_`, which
   escapes `</script>` and the like. `test/ui/embedded-json.test.js` enforces
   this after a source-sheet title managed to close the Session Library's
   inline `<script>`.
3. In the browser, `sidebar/js/bootstrap.html` calls
   `google.script.run.getSidebarBootstrapData(mode)`. The server runs the
   migrations again (they're idempotent, and this covers admin installs where
   `onInstall` never fires), then returns
   `{accountPreferences, sessionState, effectivePreferences, sessionId}`.
4. **Three storage layers** meet here:
   - **Account preferences:** `UserProperties`, persistent, and they follow the
     Google account into every Doc.
   - **This Document's preferences:** a per-Doc overlay stored in
     `UserProperties` under `document_preferences_<hash of the Doc ID>`
     (`server/document-preferences.gs`), folded over the account values by
     `snapshotProperties_` (`server/preferences.gs`). Preferences saves here
     by default.
   - **Sidebar session overrides:** `CacheService.getUserCache()`, keyed by
     `sessionId`, with a 6-hour TTL (`setSidebarSessionState`). The
     Insertion Options tray (`#layout-tray`, opened by `#open-layout-settings`)
     writes here. Its sidebar-only grouping moves the existing controls once
     (`initGroupedInsertionOptions` in `shared/insertion-options/js.html`),
     without cloning controls or changing values. Primary Line by line and
     Transliteration stay outside the three details groups; closing a group
     makes no RPC. Preferences and Link Texts keep the detailed Source and
     Translation sections. **💾 Save as defaults** copies session into account
     (`saveSidebarSessionAsAccountDefaults`).
   - Session saves go **one at a time** (`saveSessionPreference` →
     `flushSessionSaves_`, `sidebar/js/preferences-state.html`).
     `setSidebarSessionState` reads, merges and writes the whole session, so
     two in flight once lost the first: a Vowels click followed by any other
     click. Changes made while a save is out wait in `sessionSaveQueue.pending`
     and go together in the next one; the switches are re-drawn from the
     server's answer only when nothing is left to send
     (`test/tests/sidebar-session-saves.test.js`).
   - A save in the Preferences dialog sets a `localStorage` key; the
     sidebar's `storage` listener (`sidebar/js/mode-controller.html`) calls
     `reloadAccountPreferences()`, which re-reads `getPreferences()` and
     refreshes the switches and the preview.
   - A third, client-side one: the Session Library and search history live in
     the iframe's `localStorage`. Recent searches never leave the browser.
     The Session Library mostly doesn't either, but its window is a separate
     dialog the sidebar can only fill through Apps Script:
     `sessionLibraryPopup(json)` (`server/menu.gs`) receives the list (each
     entry's reference, title, link and the search that found it; for a
     sheet, its author, topics and summary) and embeds it in the dialog with
     `toEmbeddedJson_`. On close, `saveSessionLibraryAction` puts the edited
     list in `CacheService.getUserCache()` under `SL_DIALOG_ACTION` (one-hour
     TTL); the sidebar polls `checkSessionLibraryAction`, which returns it and
     deletes it. Opening the window also deletes any copy an older version
     left in `UserProperties`. `PRIVACY.md` §3 describes this hand-off; keep
     the two in step (`session-library-handoff.test.js`).
   - Not a layer, but worth knowing: Link Texts' *Customize this insertion*
     keeps its choices in the dialog's memory and sends them with each insert
     (section 6). They are never stored unless the user clicks **💾 Save as
     defaults**, which calls `setPreferences`.
5. **Controls the previewed text can't use** are hidden in the sidebar only.
   After each preview, `updateSidebarTextOptionsAvailability`
   (`sidebar/js/preview-core.html`) sets `io-unavailable` on Commentary (no
   verified edition profile), Notes (no marked notes), Vowels and
   Cantillation (no such marks in the fetched Hebrew,
   `heTransliterationSource`), and Line numbers and Line by line (a single
   segment). The choice is kept and the control is left out of its group's
   summary. With Display **Both** and a reply missing one language,
   `describeSidebarMissingRoles_` fills `sidebarMissingRoles`, which the
   shared Insertion Options read through the `getMissingRoles` adapter: that
   language's controls, Arrangement and Line by line hide and
   `.io-missing-note` says what will be inserted. Preferences and Link Texts
   supply no adapter and show everything
   (`test/ui/insertion-options-grouping.test.js`,
   `test/tests/preview-source-notes.test.js`).
6. **Simple mode is CSS only.** `css/components/simple-mode.html` hides the
   result sort, Restore Corpus and the 🧪 tab under `[data-ui-mode="simple"]`;
   the Texts / Voices / Lexicon tabs stay. Nothing leaves the DOM, so selector
   contracts and event bindings are the same in both modes.
   **Preferences → Sidebar** works the same way, in either mode: the server
   prints what is switched off onto `<main>` before it paints
   (`data-sidebar-tabs`, `data-quick-actions-hidden`, `data-options-hidden`,
   from `show_voices_tab` / `show_lexicon_tab` and the two `*_hidden` lists,
   schema 29), and CSS hides it. Junk in a stored list hides nothing; a
   hidden Insertion Options control keeps its effective value, including an
   existing session override; visibility does not rewrite preferences
   (`test/tests/sidebar-controls.test.js`, `test/ui/sidebar-controls-ui.test.js`). The menu side is
   `getSimpleMenuLayout_()` (the default layout with `SIMPLE_MENU_HIDDEN_`
   hidden); `planUiModeSwitch_()` keeps the user's own layout in
   `menu_layout_before_simple` and puts it back on the way to Everything.
   Preferences' **Interface** switch calls `setUiMode(mode)`
   (`test/ui/simple-mode.test.js`).
7. The client checks the bootstrap object against
   `test/ui/contracts/sidebar-bootstrap.schema.json` at load time and logs a
   structured `console.warn` if it doesn't match.
8. `returnTitles()` fetches `/api/index/titles` for the sidebar's title
   matching and caches it for six hours in parts (`putChunkedCache_`), since
   the list is 3.3 MB and a CacheService value holds 100 KB. The linker
   pre-filter reads only each title's first word, cached on its own
   (`getLinkerTitleTokensCached_()`, 13 KB).

**Show:** the browser console on sidebar open (no warnings) and the
Executions page (`getSidebarBootstrapData`, `returnTitles`).

---

## 3. Search (10 min)

**Do:** type `hil. shabbat 1:1` slowly. Then `in the beginning`. Then
`the torah a womens commentary deuteronomy 29 9-14`.

**What runs** (`sidebar/js/search-controller.html:runUnifiedQuery`, debounced):

1. **Client normalisation** (`sidebar/js/search-utils.html`). It works on a
   *copy* of the input and never writes back to the box while the user types:
   the "fighting the cursor" regression. It turns transliterated sheva
   apostrophes into vowels only word-initially (`P'sukei` → `Pesukei`, while
   `Woman's` is left alone), makes Hebrew punctuation consistent, and matches
   titles by their **words**, ignoring punctuation and case, then rewrites the
   title to Sefaria's spelling.
2. Up to three RPCs run in parallel:
   - `getNameCandidates(q)`: `GET /api/name/{q}?limit=6` (autocomplete).
   - `findReference(q)`: direct resolution. On the server,
     `resolveReferenceWithFallbacks` (`server/sefaria-fetch.gs`) tries, in
     order: the normalised form, the original, the form with Hebrew numeral
     marks stripped, then **citation-abbreviation expansions**
     (`server/citation-abbreviations.gs`: `Hil. Shabbat` → `Mishneh Torah, Sabbath`).
     The section name is looked up in the generated
     `server/mishneh-torah-sections.gs` and rewritten only to a Mishneh Torah
     section, only when it names exactly one. An expansion never leaves the
     work the reader named: dropping "Hilchot" could quietly point the query
     at a different work that really exists. Ref metadata from
     `GET /api/ref/{ref}` first validates and bounds a candidate; content
     comes from `GET /api/v3/texts/{ref}`. A bare book is resolved to a
     bounded first section before text is requested; a part between the book
     and the section (`Tosafot on Berakhot 2a`) lists its contents, built
     from `/api/shape/{book}`, and its *Whole …* entry is the range of its
     lines or verses with text, confirmed above `WHOLE_SECTION_LIMITS_`
     (`whole-section.test.js`). A book with named parts lists one tier at a
     time, from its index schema (`GET /api/v2/raw/index/{title}`) paired
     with the shape, and a heading opens at its tier (`book-tiers.test.js`).
     Display requests use
     repeated `version` selectors, `fill_in_missing_segments=0` and
     `return_format=default`.
   - `findSearchAdvanced(q, …)`: full text,
     `POST /api/search-wrapper/es8` (`server/search.gs`), 50 hits a page.
     Sefaria answers once per edition, so the client merges the hits into
     one row per passage (`mergeSearchHitsByPassage`, pure, in
     `sidebar/js/results-render.html`). **Show more results** asks again with
     `start` and merges the page into the rows already listed.
3. Results are grouped: library matches (the direct match and title matches),
   then search results (every passage found, by corpus, with a line saying
   how many are shown), then **Close matches** (a token-overlap and
   edit-distance pass over the title list, keeping the chapter and verse
   typed: `Genisis 1:1` offers Genesis 1:1). Close matches are never opened
   automatically. A book or section heading with no text of its own
   (`Genesis`, `Mishneh Torah`) is never listed as a direct match; picking one
   shows its table of contents where Sefaria gives section data, and **Open
   section** previews the chosen chapter (`non-insertable-results.test.js`).
   A commentary's chapter or amud lists its verses or lines in the same way,
   with *Whole …* first and **‹** back to the book's contents. A book with
   named parts (*Siddur Ashkenaz*) shows one tier at a time with a path line
   above it (*Siddur Ashkenaz › Weekday › Shacharit*); a prayer opened from a
   tier has **‹ Preparatory Prayers** above its preview. A tier of 2–20
   prayers also offers *All of …*, and **Browse…** opens the list in the
   Session Library window, where **Select multiple** sends several sections
   back; either shows a summary, and Add Source inserts them in order through
   `insertReferences`, which writes nothing if one fails
   (`multi-section-insert.test.js`). The summary names each section's
   translation, from `getSectionsTranslationCoverage` and the
   `several_sections_translation` preference (schema 37): the one with the
   most sections first, or the reader's order.
   With a language selected in **A א**, a hit in a translation proves its
   language; rows of unknown language stay listed while
   `getSearchTranslationMatches` checks them, twelve a request, and only a
   row the server answered for (`checked`) with no match is hidden.
4. Texts preview uses the shared source processor (`server/source-text.gs`,
   generated into `shared/source-text.html`). It escapes all text and emits
   only its own inline formatting tags. Other rich-content surfaces use
   `sanitizeSourceHtml` (`shared/ui/dom.html`), an **allowlist** whose output
   is re-parsed and checked. It replaced a blocklist that mutation XSS got
   past (`<math><mi><table><mglyph><xmp>…`). Node's linkedom cannot reproduce
   browser parser mutations; sanitizer changes require a real browser check.

V3 returns fetched content in `versions[]` and the picker catalog in
`available_versions`. The adapter keeps those distinct, preserves nested
segment positions, validates the returned reference and work, and carries
exact edition metadata into credit and commentary processing. The Versions
metadata route remains `/api/texts/versions/{indexTitle}`; it is not a v1
passage request. Search, sheets, dictionaries and citation detection keep
their own current endpoints. See the [Sefaria API notes](../sefaria-api-migration.md).

**Show the contract check:** after `npm ci` and `npm test`, run
`node tools/check-sefaria-v3.js` with Node 22+ and Python 3. It is an opt-in,
read-only check of the production helpers against live Sefaria; append
`commentary` to focus on source annotations, or another case-name substring
to select cases. Record the observed result and date. A green API run is not
a Google Docs test; use the live checklist for sidebar and document behavior.

**Show:** `test/tests/search-input-normalization.test.js`,
`citation-abbreviations.test.js`, `sanitize-source-html.test.js`, and the
regression log rows for the apostrophe, gershayim and `Pesalms` bugs. They're
three versions of one lesson: **a lossy normalisation should be tried as an
extra candidate, never swapped in for what the user typed.**

---

## 4. Preview (3 min)

**Do:** click a result.

**What runs:** `findReferenceForSidebar(ref, versions, sessionId)`
(`server/sefaria-fetch.gs`), with the chosen versions. It lays the sidebar's
session overrides over the stored preferences
(`sidebarSessionPreferenceOverlay_`, `SETTINGS` keys only), because vowels,
cantillation and punctuation are stripped at fetch time and can't be put back
later. The **server** then applies, in order, `attachTransliterationSource_`
(the transliteration reads the Hebrew as fetched, vowels kept),
`applyHebrewDisplayPreferences` (`nekudot` / `nekudot_filter` for Vowels
Off / Tanakh / On, `teamim` / `teamim_filter` for Cantillation Off / Tanakh /
Torah), `applyPunctuationPreferences`, `applyHebrewDivineNamePreferences` and
`applyEnglishDivineNamePreference` (`server/text-processing.gs`) before
returning. Preview and insertion then use the same commentary and note rules;
Google Docs handles the final font, generated numbers and page layout.

A change in the tray that the fetch applies (Vowels, Cantillation, either
Punctuation, Transliteration) calls `scheduleSelectedResultRefresh()`
(`sidebar/js/composition-controls.html`): Add Source is disabled and the
preview says *Updating preview…* at once, and the one re-fetch waits until
the clicks stop and the session saves have landed
(`test/tests/sidebar-session-fetch.test.js`). The selected translation, source
edition and multi-selection order are captured from the current picker state.
Request generations reject late replies, including a reply for the same
reference with older transliteration settings. A missing edition preserves
the pickers and disables insertion; a transport failure gets its own message.

Divine-name rules are a config table (`allRules` in `text-processing.gs`).
Each rule has an `enabledBy` key, a Unicode-aware pattern that treats
niqqud and teamim as transparent, and a replacement used **literally**
(`$&` is not expanded). יה only matches as a whole word; יהוה and אלהים
still match with a prefix. See `test/tests/divine-name-rules.test.js`.

---

## 5. Insert (10 min)

**Do:** in **📰 Insertion Options**, Display **A + א**, Arrangement
**Hebrew right**. In **References and numbering**, turn **Line numbers**,
**Link source title** (`insert_hebrew_sefaria_link_default`) and
**Link translation title** (`insert_sefaria_link_default`) on. Click
**Add Source**.
Then select three translations with the Stacked arrangement and insert again.

**Single insert:** `google.script.run.insertReference(data, opts)`
(`server/insertion.gs`). The arity is 2, pinned by the RPC contract. It used
to be nine positional booleans, and swapping two of them silently changed what
got inserted. While it runs the sidebar shows its busy overlay
(`showBusyOverlay('insert')`, `aside.busy-overlay`); the dialogs use
`modalBusyShow()` from `shared/ui/busy-overlay.html` the same way.

1. `formatDataForPesukim(data, lineMarkers)` flattens the verse arrays into
   numbered lines (gematria for Hebrew, `gematriya.gs`) or space-joined prose.
2. **Where to insert:** `resolveInsertionTarget_` (`server/insertion-target.gs`),
   shared by every insert path: texts, several translations, sheets, lexicon,
   the linker. It walks from the cursor or selection up to the body and returns
   a **container** (the body, or a table cell) and an index in it. Paragraph
   layouts go inside a cell. A side-by-side layout (itself a table) goes below
   the table, with a `notice` the sidebar shows as a toast. Headers, footers
   and footnotes throw a message. The walk compares `getType()` rather than
   objects, because Apps Script proxies aren't `===`-comparable. Every path
   used to insert into the body at an index that belonged to the cursor's own
   parent, which is how a table insert ended up somewhere unrelated
   (regression log).
3. **Layout:** Stacked is paragraphs. Hebrew right and Hebrew left are a 2-column
   table with the Hebrew paragraphs set RTL, which is how the original add-on
   did it. A translation's paragraphs run in the direction Sefaria gives its
   edition (`sourceTranslationDirection_`, `server/source-text.gs`, shared
   with the preview): Sefaria's Yiddish, Persian and Judeo-Italian editions
   are right-to-left, its Latin-script Ladino left-to-right, and a payload
   without a `direction` is judged by its first letter. Every layout applies
   it; the translation's title, a Latin reference, stays left-to-right
   (`translation-direction.test.js`). A third column appears when the
   transliteration has one of its own (`transliteration_position` "left" /
   "right", schema 30). **Line by line**
   (`bilingual_aligned_rows`) gives each verse its own row instead, and in
   Stacked puts each verse, its transliteration and its translation one
   after another (`insertInterleavedLines_`, inserted last first so every
   line follows the titles' formatting; `aligned-rows.test.js`).
4. **Typography:** `getTypographySettings()` (`server/preferences.gs`)
   resolves each role: `sourceTitle` and `sefariaLink` (the translation
   title, plain and linked), `hebrewTitle` and `hebrewLink` (the source
   title), `hebrew`, `transliteration`, `translation`, and `citation`
   (`citation_font*`, schema 25, defaulting to 8 pt italic). A linked title
   takes its linked style only while `sefaria_link_format_override` /
   `hebrew_link_format_override` is on (schema 24 turned both on). An empty
   font or size means **match the document**: `readSurroundingTextStyle_()`
   reads the paragraph at the insertion point, or the nearest body-text
   paragraph above it. All styling goes through `applyRoleTypography_(paragraph,
   typography, role, overrides)`.
5. **Rich text, commentary and notes:** `insertRichTextFromHTML` consumes
   `processSourceText_`, the same processor used by preview. It emits text
   and UTF-16 formatting runs for bold, italics, superscript and subscript.
   `source_emphasis_mode` maps Default / Combine / Drop to **keep**,
   **discard**, or **only**, but filtering requires a verified exact edition,
   language and corpus, listed in `SOURCE_COMMENTARY_EDITIONS_`: Davidson
   English Bavli and Mishnah, Kehot and others use bold base text;
   Silverstein's Rashi Chumash, Ketuvim and Mishnah use brackets. Bracket filtering
   happens per original verse before joining; malformed segments and unknown
   editions keep their words. Source/Hebrew text is never commentary-filtered.
   Semantic `sup.footnote-marker` / `i.footnote` notes are extracted before
   filtering and rendered afterwards according to `source_notes_mode`
   (Separate / Inline / Omit, default Separate; added in schema 32). Bold inside a
   note cannot become the surviving main text. Typography preserves the
   processed runs and does not apply Drop a second time. Transliteration
   reads the main Hebrew without marked notes. Regenerate the client copy
   with `node tools/sync-source-text.js` after a processor change.
6. **Hebrew marks the font lacks:** last of all, `applyRoleTypography_` asks
   `planHebrewMarkFallback_` (`server/hebrew-fonts.gs`) which marks the
   font (or, on *Match the document*, the document's font) has no glyph for,
   and `applyHebrewMarkFallback_` sets just those in Noto Serif / Sans Hebrew.
   David Libre's cantillation used to show as empty boxes. It is always on;
   the coverage table is generated (`tools/hebrew-font-coverage/`), never
   hand-edited (`hebrew-fonts.test.js`).
7. **Credit block:** `attribution.gs`, a dual-mode helper that runs both in
   Apps Script and in Node. It credits the translation version and license and
   the Hebrew edition and its `heLicense`, and prints no empty lines.

**Multi-translation:** `insertReferenceVersions(ref, opts)` still fetches each
chosen translation separately through the v3 adapter; moving endpoints did
not batch those requests into one. Each result is checked with
`selectInsertableVersions_`. Three outcomes are kept apart, because they mean
different things to the reader:

- **skipped:** the edition has no text for this reference. The sidebar warns
  and marks it unavailable for the passage (`markTranslationsUnavailable`).
- **filtered:** the edition has text, but the current Commentary and Notes
  choices left none. It is omitted with its own warning and stays
  selectable, since other choices bring its words back
  (`required-output.test.js`).
- **The required source edition is missing:** the whole insert stops before
  any document write. If every translation is skipped or filtered, nothing
  is written either.

Separately, an edition can be *partial*: availability means it has some text
for the passage, not every verse. Its gaps stay gaps (blank rows with Line by
line), never filled from another edition under its credit. Exact titles,
including significant whitespace, survive. A single-edition preview whose
edition has no text keeps the pickers and disables Add Source
(`preview-version-unavailable.test.js`); an explicit Original or Translation
with no text fails before the insertion target is resolved, while Both falls
back to the language that has text.

**Request cost:** Ref planning adds requests on a cold reference; an exact
edition may also need the Versions catalog. Compact metadata is cached for
up to six hours, while text remains fresh. Availability can fetch all catalog
families' versions for the passage. Test long ranges, cold loads and several
translations in Apps Script; a local API test does not establish production
latency or quota headroom.

**Show:** `test/tests/multi-version-insert.test.js`,
`typography-defaults.test.js`, `format-data-for-pesukim.test.js`. **Be
upfront:** nothing here can test `DocumentApp` itself. The Node suite covers
the pure parts, and `docs/live-test-checklist-2.0.0.md` covers the rest by
hand.

---

## 6. Link Texts with Sefaria (10 min)

This is the only feature that sends text the user didn't type, so it gets the
most time.

**Do:** run it on the shared demo document (`README.md` in this folder).

**What runs** (`server/document-actions.gs`):

1. `linkTextsWithSefaria()` → `confirmLinkerUploadOnce_(scanMode)`. A one-time
   `YES_NO` alert that names the scan mode. The acknowledgement is stored as
   `linker_upload_acknowledged`, which is **not** in `SETTINGS`, so a client
   can't set it through `setPreferences`.
2. It opens `linker-results.html` straight away, as a template
   (`createTemplateFromFile`) because it `include()`s the shared Layout
   controls. That dialog calls `scanDocumentForReferences()`, so the user sees
   progress instead of a frozen menu, and `getPreferences()` to seed its
   *Customize this insertion* panel.
3. The scope is captured first (`captureLinkerScope_`): the selected
   body slices when text is highlighted, otherwise the open tab's body.
   `buildLinkerScanRequest_`: in **candidates** mode (the default),
   `buildLinkerScanPayload_` (`server/linker-prefilter.gs`) walks that
   text line by line. It keeps lines that contain a known title, a
   `chapter:verse`, a daf (`2a`) or a Hebrew abbreviation, pads them, merges
   overlapping windows, and joins them with a separator, keeping a
   `segments` table that maps payload offsets back to document offsets. Prose
   with no citation never leaves the document. In **full** mode the whole
   scope is sent. The limit is 100,000 characters, with an explicit error
   above it. Text mixing Hebrew and Latin letters is sent once per linker
   model (`he`, `en`) and the answers merged by span (`server/sefaria-fetch.gs`).
4. `findRefsInDocumentText`:
   `POST /api/find-refs?with_text=1&max_segments=1`, then it polls
   `GET /api/async/{task_id}` (backing off, about 30 s in total). `with_text` returns `refData`
   (heRef, URL, excerpt) for every candidate in the same response. That's what
   lets the review table show excerpts without a request per row.
5. `classifyLinkerMatches_` is pure and unit-tested. Each raw match becomes
   exactly one of: **linked** (one ref), **ambiguous** (several refs, kept in
   Sefaria's order and never re-ranked), **unmatched** (`linkFailed` or no
   refs; kept with its text and snippet), **unplaceable** (it spans two
   pre-filter windows, so no single run of document text holds it; the fix is
   Whole document mode), or **skipped** (already hyperlinked, matched or not,
   and not counted as a failure). The original add-on linked `refs[0]` of
   ambiguous matches and reported only successes.
   `recoverUnmatchedCitations_` then looks each unmatched citation up again
   with `buildReferenceVariants_` (`server/sefaria-fetch.gs`), the spellings
   the sidebar search tries, in the same order, one `UrlFetchApp.fetchAll`
   round per spelling, at most 30 citations. A hit becomes a single-source
   match with `recoveredFrom`; the rest go to the report's `unmatched` with
   the spellings tried and a `reason` (`out-of-range`, `unknown-title`,
   `refers-back`, `not-found`, `unavailable`, `not-checked`), which the
   dialog's collapsed "Not matched" list shows. Pinned by
   `test/tests/linker-retry.test.js`.
6. **Apply:** each match carries `occurrence` (which occurrence of its exact
   text it is). `applyLinkerDecisions(json)` re-finds that occurrence in the
   document as it is now (`relocateLinkerDecision_`), so an edit made while
   the dialog was open can't move a link. Citations that are gone are counted
   as `missing`. It then links end to start. Per-row **Insert** calls
   `insertLinkedSourceAtPosition(ref, position, overrides)`, which finds the citation's
   paragraph with `body.findText` and passes it to `insertReference` as an
   explicit anchor. The user's cursor is never moved. With
   `insert_from_selection_replace` on, a citation that is its paragraph's
   only text (`linkerCitationFillsBlock_`) is replaced: the source is titled
   with the citation, keeps its link, and the paragraph is removed after the
   insert. A citation inside a sentence is always kept. The dialog's
   "Customize this insertion" panel (the sidebar's Insertion Options
   controls, from `shared/insertion-options` and `shared/composition-card`)
   sends the keys
   that differ from the stored preferences as a third argument; the server
   filters them (`sanitizeInsertOverrides_`) and applies them to that insert
   only, including at fetch time for vowels and cantillation.
7. **Quiet** mode (`runQuietLinkPass_`) skips the dialog: it links the
   unambiguous matches and alerts with every count.

**Be upfront about the limits:** only the open tab's body, or the selection
in it, is scanned (not headers, footers, footnotes or other tabs). Polling lasts about 30 s; past that, the dialog says
Sefaria was still scanning, rather than reporting no citations. Any network
failure says Sefaria couldn't be reached (`sefaria-unavailable.test.js`).

**Show:** `test/tests/linker-prefilter.test.js` (what leaves the machine,
and the offset mapping) and `linker-classify.test.js`.

---

## 7. Preferences, and what a client is allowed to write (3 min)

**Do:** open ⚙︎ Preferences and change a font.

- `setPreferences(obj)` only stores keys listed in `SETTINGS`, as strings of
  at most 9,000 characters (`test/tests/set-preferences.test.js`). Any iframe
  can call any server function, so the server can't trust the client.
- `getAccountPreferences()` reads reusable defaults. `getPreferences()`
  adds the current Google Doc’s private overrides. The sidebar adds its own
  temporary session choices on top.
- **💾 Save** sends edited fields and writes them to the selected scope.
  The busy overlay stays up until the server answers. Save & Close waits
  for success, and the add-on’s ✕ or Escape uses the profile-switch prompt
  for unsaved edits.
- **Settings files** (`server/settings-file.gs`, Preferences → Details →
  Import/Export ⇅) can target a reusable profile. Imports validate settings
  and write only the changes in checked groups (`settings-file.test.js`).
- **Profiles** (`server/settings-profiles.gs`, both interfaces) store the
  reusable profile in use in ordinary user preferences. Inactive snapshots
  use `settings_profile_<id>` and a separate index, preserving existing
  profiles and snapshots when the built-in User Profile label changes.
- **This Document** (`server/document-preferences.gs`) keys overrides to the
  hashed Doc ID. The writer checks the Doc and locks updates. The Clone
  action copies the fixed User Profile and shared preferences, even with
  a different reusable profile in use (`settings-profiles.test.js`).

---

## 8. Voices, Lexicon, Sheets (3 min)

| Feature | Endpoint | Note |
| --- | --- | --- |
| Voices search | `POST /api/search/sheet/_search` | Raw Elasticsearch DSL through an nginx allowlist. **Not a documented API**, and the most fragile dependency (`docs/archive/pre-upstream-review.md` §1.4). A good question to raise with Sefaria. Each sheet is filed client-side under the first of its topics that fits a category (`voices-topics.test.js`). |
| Sheet contents | `GET /api/sheets/{id}` | Sheets are user-generated. Every URL written into the Doc goes through `safeLinkUrl_` (http, https and mailto only). |
| Lexicon | `GET /api/words/{word}`, plus the search wrapper filtered to `Reference/Dictionary` for English reverse lookup | `server/lexicon.gs` groups Sefaria's flat entry list into words by headword spelling and reads each dictionary's gloss its own way (`lexicon-words.test.js`, fixtures from Sefaria's real answers). |

The three tabs share one search workflow (`sidebar/js/search-tabs.html`): a
`SEARCH_TABS` entry per tab (`suits`, `search`, `count`, selection capture and
restore), one search run per tab and text, and an answer to an earlier run is
dropped. Typing searches the shown tab; Enter also searches each other tab
that is switched on and whose `suits(query)` accepts the text; switching tabs
never searches (`search-tabs.test.js`, which runs the real partials through
`test/tests/helpers/sidebar-search-harness.js`).

---

## 9. Guardrails and shipping (5 min)

```bash
npm ci && npm test                 # 0 failing, 0 skipped; CLAUDE.md has the passing count (skipped > 0 = linkedom missing = red)
bash pre_clasp_qc.sh apps-script   # must exit 0
npx --prefix tools/clasp clasp push  # HEAD only: test deployments, not users
```

What guards what:

| Guardrail | Catches |
| --- | --- |
| `docs/rpc-surface.json` + `test/ui/rpc-surface.test.js` | A server function renamed, removed or re-aritied while the client still calls it. The call would fail silently in production. |
| `selector-contracts.json` | DOM ids the server relies on, removed during UI work. |
| `template-snapshots.test.js` | Any byte change to an entry template. Regenerate with `UPDATE_UI_SNAPSHOTS=1`; never edit by hand. |
| `csp-coverage.test.js`, `embedded-json.test.js` | A dialog without the CSP; unescaped server data in an inline script. |
| `version-manifest.test.js` | `VERSION.json`, the schema number, the migrations and every user-visible version string agreeing with each other. |
| `pre_clasp_qc.sh` 9 / 9b | Any new `.innerHTML` or dynamic `.html()` without a justification comment. |

**Releasing:** `clasp push` updates HEAD, which only test deployments run.
Users run the numbered version selected in Marketplace SDK → App
Configuration. So a release means: live-test HEAD, `clasp version "v2.0.0"`,
then set that number in the SDK.

---

## 10. Debugging in a live session

- **Blank or dead sidebar:** check the console first. An SRI hash mismatch
  means jQuery didn't load and nothing works. A CSP violation names the
  blocked host.
- **Something did nothing:** find the call on the Executions page. No entry
  means the client never called it; look for a missing `withFailureHandler`
  or a renamed function.
- **Logs are deliberately thin.** `Logger.log` records error messages and
  function names, never preferences, document text or references typed by the
  user (hard rule 7). To diagnose, add a structured payload with known-safe
  fields; don't dump raw data.

## Questions Sefaria reviewers are likely to ask

- *Why do some routes still have no `/v3/`?* Passage content is entirely on
  Texts v3; API versions belong to individual operations. Ref, the Versions
  catalog, search, sheets, dictionaries and the linker retain their current
  endpoints. There is no v1 content fallback. The
  [Sefaria API notes](../sefaria-api-migration.md) record the endpoint audit
  and the API behavior the adapter protects against.
- *Why the raw sheet search proxy?* No documented sheet-search API exists. A
  supported one would be welcome.
- *What do you send?* To Sefaria: what the user typed or selected; plus, for
  Link Texts only, the candidate passages (or the whole scoped body, if they
  choose that). To Google, as with any Apps Script add-on: RPC arguments,
  including the Session Library's list when its window opens and closes.
  `PRIVACY.md` §2–3.
- *What's stored?* Preferences and This Document overrides in
  `UserProperties`; sidebar session state in the user cache for 6 hours; the
  Session Library window's hand-off in the user cache until the sidebar
  collects it (at most an hour); the Session Library and recent searches in
  the browser's `localStorage`. No credentials, no analytics.

**Settings transfer contract:** the new target-aware RPCs validate current mode and active profile identity. They export or update the chosen profile without activating it; inactive profile snapshots are built and size-checked before writes. Shared menu/search/linking settings remain global and are optional for Everything transfers. Import never changes the current interface mode. The older settings-file RPCs retain their compatibility signatures. Run the settings-file, settings-profiles and first-run regression tests, then the live Preferences transfer checklist.
