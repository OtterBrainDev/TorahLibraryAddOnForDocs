# Sefaria API usage and text handling

This document describes how *Sefaria for Google Docs* 2.0 uses Sefaria's
APIs: which endpoints it calls, the request shapes, how responses are
normalized, how edition identity and gaps are handled, how inline commentary
and notes are interpreted, and what has been verified against live Sefaria.
The [regression log](regression-log.md) and the
[live test checklist](live-test-checklist-2.0.0.md) remain the records for
bugs and release verification.

**Status:** all passage-content requests use Texts v3, with no v1 retry or
fallback. Release **2.0.0** is pending; `docs/VERSION.json` holds the version
and the current preference schema. Nothing in this document establishes an
Apps Script deployment, completed Google Docs testing, or a Marketplace
release.

## Endpoints

Sefaria marks [Texts v1](https://developers.sefaria.org/reference/get-v1-texts)
deprecated and identifies [Texts v3](https://developers.sefaria.org/reference/get-v3-texts)
as the current reader. The sources reviewed establish no removal date.

API versions apply to individual operations. The current
[Ref](https://developers.sefaria.org/reference/get-ref) and
[Versions](https://developers.sefaria.org/reference/get-versions) APIs are
separate metadata operations; `/api/texts/versions/` is not the deprecated
`/api/texts/{tref}` reader. Other operations keep their supported routes;
none uses an invented `/v3/` prefix.

| Operation | Route |
| --- | --- |
| Passage text, selected editions, translation availability | `/api/v3/texts/{tref}` |
| Reference validation and bounded section selection | `/api/ref/{tref}` |
| Edition catalog and language-family metadata | `/api/texts/versions/{indexTitle}` |
| Full-text search, including dictionary search | `/api/search-wrapper/es8` |
| Name completion | `/api/name/{query}` |
| Source-sheet search and content | `/api/search/sheet/_search`, `/api/sheets/{id}` |
| Dictionary entries | `/api/words/{word}` |
| Document citation detection and task polling | `/api/find-refs`, `/api/async/{taskId}` |
| Titles for the citation prefilter | `/api/index/titles/` |

The inventory covers the shipped `apps-script` call sites. Reference code
excluded from `clasp push` is outside it.

## Texts v3 requests and normalization

`server/sefaria-fetch.gs` owns URL construction and normalization. The sidebar,
selection insertion, Link Texts insertion, multi-translation insertion and
Surprise Me all receive the add-on's internal `he` / `text` payload.

- Default requests explicitly ask for `primary` and `translation`. An edition
  choice uses its catalog `languageFamilyName` and exact `versionTitle` as a
  repeated `version=family|title` parameter. Storage language alone cannot
  identify the request family: real Yiddish editions can be filed under `he`.
  Exact titles, including significant trailing spaces, are preserved.
- `fill_in_missing_segments=0` is deliberate. The v1 default reader could
  merge editions; this request returns one edition's own text and gaps.
  This keeps the named edition and its credit truthful. A missing selected
  edition does not silently become another edition. See Sefaria's
  [legacy reader](https://github.com/Sefaria/Sefaria-Project/blob/master/sefaria/model/legacy_text.py)
  and [v3 adapter](https://github.com/Sefaria/Sefaria-Project/blob/master/sefaria/model/text_request_adapter.py).
- `return_format=default` keeps the original source HTML, including semantic
  footnote markup, which the Commentary and Notes handling below relies on.
- V3's fetched `versions` become the selected `he` / `text` roles, with their
  titles, sources, licenses and language metadata. `available_versions`
  becomes the internal `versions` picker catalog. This catalog can be filtered
  to the requested passage; it is not necessarily every edition of the book.
  Reference/category metadata and nested segment arrays survive; null segment
  gaps become empty strings. A range Sefaria nests deeper than sections of
  segments (a commentary across chapters: chapter, verse, comment) becomes
  its sections in order, each keeping its address in `spanningSections`
  (`flattenSpanningSections_`), so every reader sees the shape of a verse
  range. Selected edition metadata is also retained as
  `sourceVersion` and `translationVersion` for the edition-specific commentary
  rules below.

### Reference bounds

Live checks found that a bare v3 `Genesis` request can return the entire book,
despite the current documentation's first-section description. A Ref
preflight bounds the request: `Genesis` opens `Genesis 1`, while an explicit
segment, chapter or cross-chapter range retains its bounds.

A reference between the book and its section level, such as *Tosafot on
Berakhot 2a* (Daf → Line → Comment) or *Rashi on Genesis 1* (Chapter → Verse
→ Comment), is a part. The Ref reply gives its address (`start_indexes`,
1-based; Talmud 2a is 3) and its section names and address types;
`/api/shape/<book>` gives the comment count of every line or verse, nested
by level. The part's node in the shape must have as many children as the
Ref reply's address implies, under a shape whose title is the book's;
otherwise the shape is not trusted. From it:

- the sidebar lists the part's contents: *Whole amud · 5 comments*, then each
  line or verse with comments (`buildSectionContents_`);
- the whole part is the range from its first to its last child with text,
  `Tosafot on Berakhot 2a:1-13` (`wholeSectionRange_`). Ref's own
  `last_subref` is not used: for *Rashi on Exodus 12* it is 12:430;
- outside the sidebar (Link Texts, Insert from Selection, Surprise Me) the
  part is fetched as that range, and v3 answers it under the same ref.

`WHOLE_SECTION_LIMITS_` sets two sizes. Above 150 comments or 60,000
characters (Hebrew and translation, tags left out) a whole part is *long*:
it is inserted only once the reader ticks *Insert all N comments*. Above 600
comments or 250,000 characters it is *too long* and never requested whole.
The comment count comes from the shape before any text is fetched; the
characters only from the text, so Link Texts' `getLinkedSourceSizes` reads
each part to count them (*Or HaChaim on Genesis 1*: 121 comments, about
165,000 characters). The ceiling is provisional until it is measured in a
live document. When the shape is missing or doesn't match, the first section
opens, as for a book, with a notice that says so (`contentsFallbackNotice_`).

A book with named parts (a complex index such as *Siddur Ashkenaz* or
*Tanya*) is shown in tiers in the sidebar: the book, then *Weekday*, then
*Shacharit*, down to the prayers. The tiers come from the index schema,
`/api/v2/raw/index/<title>` (the `schema` tree with each node's `titles`,
`depth`, `addressTypes`, `sectionNames` and `default`), one request per book,
cached with the shape (`fetchBookTiers_`). They are trusted only when the
schema's leaves, depth first, pair one for one with `/api/shape/<book>`'s
entries, each leaf's joined path equal to its shape title, every entry used
(`buildBookTiers_`). A default node takes no tier: its chapters are listed in
its parent (*Tanya, Part I; Likkutei Amarim* lists *Title Page …* then
*Chapter 1 … 53*), and a heading whose default is a single run of segments
opens as text. A heading typed or searched opens at its tier
(`buildTierContents_`, with a `path` of the tiers above it), not as a heading
with no text of its own. When the schema is missing or doesn't pair, the book
keeps its flat list and a heading opens its first section with the notice. A
book whose root is a default node (*Sefer HaChinukh*) has a shape of the
simple kind, so nothing pairs and its contents are as before. Outside the
sidebar a heading is bounded as before; no tier is read.

Plans and contents are cached for six hours under `sefaria_v3b_…` keys; the
prefix changed with the tiers so a deploy doesn't serve an earlier build's
plans.

Complex books enter their default text before choosing a section; an
introduction must not displace the main text. Metadata traversal is limited
to four requests and rejects a change of work. A heading without default
content remains structural. Text replies must match the planned canonical
reference and index title before they can reach insertion or linker results.
These rules follow inspected metadata and
[Sefaria's API implementation](https://github.com/Sefaria/Sefaria-Project/blob/master/api/views.py),
with real responses pinned in `test/tests/fixtures/sefaria-v3-*.json`.

### Availability, cache and failures

The deployed v3 API rejects bare `version=all` as a language selector.
Availability requests each catalog family's editions explicitly, such as
`version=english|all&version=hebrew|all`, with filling disabled and
`return_format=text_only`. This is an availability-only request; display
fetches retain HTML. Empty editions are unavailable; omitted or failed
answers remain unknown and never hide translations.

Public reference plans and compact edition metadata are cached per user for
up to six hours. Text is fetched fresh. Cache failure changes performance
only. Edition metadata is always cached under the requested reference. A
passage's narrower `available_versions` is never promoted to an index-wide
cache. On a cold exact-edition lookup, the Versions request uses the index
title established by Ref metadata. The availability cache has its own
namespace, so answers cached under an earlier selector format are never read.

Observed examples of the passage/index distinction: the Genesis index catalog
had 56 editions, the `Genesis 1:1` catalog 52, and `Genesis 1:2` 50. These are
observations of the live API on 2026-11-24, not fixed library totals.

Missing-edition warnings remain attached to the normalized result; exact
selection prevents substitution. A sidebar edition fetch with a missing,
empty or mismatched requested edition leaves the pickers visible, disables
insertion and asks the reader to choose another edition. Unknown references
remain ordinary misses. Network failures, rate limits, server errors,
malformed successful responses and mismatched response identities are
unavailable outcomes, with no raw document text logged. Link Texts' batch
recovery performs the same metadata planning and normalization, preserves
batch positions and reports an unavailable citation without losing correctly
resolved peers.

### Edition identity

- **Shared-title bilingual editions.** A bilingual publication can give its
  Hebrew and English editions the same title. The normalizer excludes only the
  selected edition object from the other role, not every candidate carrying
  that title, so the opposite language is preserved. The real regression
  fixture is `Rashi on Genesis 1:2:1`, **Pentateuch with Rashi's commentary
  by M. Rosenbaum and A.M. Silbermann, 1929-1934** (both editions Public
  Domain).
- **Significant whitespace.** Multi-translation insertion compares and returns
  exact titles and preserves whitespace in the version URL, so a
  whitespace-distinct title cannot be accepted as a different edition or
  change its pinned link. `multi-version-insert.test.js` covers
  whitespace-distinct editions and the captured catalog convention.
- **Missing edition in an unused language.** A missing selected edition in a
  language the output does not use does not block single-language output.
  The Display handler refetches when recovering from a failed preview, and
  revalidates newly required roles when changing back to Both. Already valid
  bilingual data is reused.
- **Multi-translation refetch.** Multi-translation insertion independently
  checks the explicitly selected source edition after its refetch. Missing,
  empty or substituted source text stops the operation before any document
  write; translation-only output can use the valid translations without that
  unused source.

### Default editions

Sefaria chooses default editions by its current priorities, so an unpinned
default is not a permanent edition guarantee; select an explicit edition when
wording must be reproducible. Six direct v1/v3 default-edition comparisons,
read-only requests made on 2026-11-24, returned matching source and
translation titles for `Kuzari 1:1`, `Guide for the Perplexed, Part 1 1`,
`Mishneh Torah, Human Dispositions 1:1`, `Mishnah Berakhot 1:1`,
`Rashi on Genesis 1:1`, and `Berakhot 2a:1`. Shipped code has no v1 path.
This sample does not establish identical defaults or coverage throughout the
library, and no default selector was changed on its basis.

## Edition handling and source text

Selected edition metadata and the original HTML from the requests above
support four behaviors, A–D.

### A. Preserve editions during Insertion Options refreshes

A refresh of the current reference retains its chosen translation, Hebrew
edition, ordered multiple translations and selection anchor. A new reference
starts its own edition selection. Fetches use the retained editions instead
of requesting defaults. Request ownership is checked again after a preview
rebuild, because that rebuild can start a newer edition fetch; the older
callback must not install stale text or re-enable insertion. Missing-edition
responses keep the v3 guard above and ask for another edition.

### B. One processor for semantic source notes

`apps-script/server/source-text.gs` is the canonical pure JavaScript
processor. `tools/sync-source-text.js` generates the client copy at
`apps-script/shared/source-text.html`; preview and insertion run the same
rules rather than maintaining separate parsers. The processor emits escaped
text and only its own `b`, `i`, `sup`, `sub` and `br` tags. The allowlist
sanitizer for other rich-content surfaces is separate.

[Sefaria's formatting documentation](https://developers.sefaria.org/docs/text-formatting-beyond-the-segment-level)
defines a note marker as `sup.footnote-marker` and the body as `i.footnote`.
The processor recognizes semantic class tokens, nested formatting and
attribute variations. It handles marker and body together, preserves ordinary
superscript/subscript text, and keeps malformed annotation markup rather
than deleting the remainder of a passage. Notes are identified before
Commentary is applied, so bold inside a note cannot decide which translation
words survive. The same note choice applies to Hebrew and translation;
Commentary is a translation-only option. Transliteration always reads
the main Hebrew without marked notes. Aligned preview processes each verse
separately, matching insertion note labels and placement; a generation guard
rejects older same-reference transliteration replies.

Image descriptions are preserved as escaped text in preview and insertion,
without loading the image; descriptions inside notes follow the Notes choice.

### C. Validated edition conventions

Profiles require the exact edition title, English language metadata and the
appropriate source category/work. Neither a bold tag nor square brackets
alone prove that words are commentary.

| Edition and scope | Default | Combine | Drop |
| --- | --- | --- | --- |
| `William Davidson Edition - English`, Babylonian Talmud (categories exactly `Talmud`, `Bavli`, `Seder …`) and Mishnah (categories exactly `Mishnah`, `Seder …`) | Keep bold base text and plain explanation | Keep all words; remove source bold, retain italics | Keep the bold base text, with its retained italics |
| `The Rashi chumash by Rabbi Shraga Silverstein`, the five Torah books | Keep bracketed Rashi additions | Keep the additions, removing their square brackets | Remove the bracketed additions |
| `The Rashi Ketuvim by Rabbi Shraga Silverstein`, Tanakh / Writings | Keep bracketed Rashi additions | Keep the additions, removing their square brackets | Remove the bracketed additions |
| `The Kehot Chumash; Chabad House Publications, Los Angeles`, the five Torah books | Keep bold verse and plain interpolated commentary | Keep all words; remove source bold, retain italics | Keep the bold verse |
| `Rut; Based on Malbim. Trans. M Atlas, 2026`, `Esther; Based on Malbim. Trans. Moshe Atlas, 2026`, `Song of Songs; Based on Malbim. Trans. M Atlas, 2026`, each its own book | Keep bold verse and Malbim's plain reading | Keep all words; remove source bold, retain italics | Keep the bold verse |
| `The Sefaria Sulam, 2023`, Kabbalah / Baal HaSulam: Preface to Zohar, Introduction to Sulam Commentary, Petichah LeChokhmat HaKabbalah, Talmud Eser HaSefirot | Keep Ashlag's bold words and plain elucidation | Keep all words; remove source bold, retain italics | Keep Ashlag's bold words |
| `The Mishna with Obadiah Bartenura by Rabbi Shraga Silverstein`, a Mishnah tractate (categories exactly `Mishnah`, `Seder …`) | Keep bracketed Bartenura | Keep Bartenura's words, removing the square brackets | Remove the bracketed Bartenura |
| Other editions or unmatched metadata | Keep text and source emphasis | Keep text and source emphasis | Keep text and source emphasis |

Sefaria's [publication introducing the Silverstein library](https://sefariaproject.wordpress.com/2015/10/12/the-shraga-silverstein-library/)
explicitly documents brackets for both the Chumash and Ketuvim. Current v3
responses confirm those conventions and the exact edition titles. The
compact live examples in `test/tests/fixtures/commentary-editions.json`
record their URLs, licenses, metadata and any excerpting.

The Davidson Mishnah profile rests on observations of 2026-12-06: Sefaria
serves the Mishnah of each Bavli tractate (Berakhot 1:1, Shabbat 7:2, Bava
Metzia 2:1, Sanhedrin 10:1) under the same exact title and the same Koren
`versionSource`, with bold Mishnah words and plain explanation. Tractates
without a Bavli (Peah, Avot, Kelim, Middot, Yadayim) default to Mishnah Yomit,
which uses no bold. Only a tractate's own categories (`Mishnah`, `Seder …`)
qualify, so a commentary such as Bartenura, filed deeper, stays unregistered.

**A commentary text is never inline commentary.** Rashi, Tosafot, Steinsaltz
on a tractate and every other work in Sefaria's commentary collection are
sources of their own. Sefaria files them under categories such as `Rishonim
on Talmud`, `Rishonim on Tanakh` or `Modern Commentary on Talmud` — never the
literal word `Commentary` — and titles them `Rashi on Genesis`, `Tosafot on
Berakhot`. Each profile therefore matches only its base work's own
categories: the Torah and Writings profiles their second category and book
title, the Mishnah profiles exactly `Mishnah`, `Seder …`, and the Bavli
profile exactly `Talmud`, `Bavli`, `Seder …` (all 37 tractates; checked
against the live index on 2026-12-11, with 1,202 other works under `Bavli`,
commentaries and the minor tractates, filed otherwise). The Bavli rule once
excluded only categories containing `Commentary`, which no commentary has;
no commentary or minor tractate carries a Davidson edition today, so nothing
was ever filtered wrongly, but the rule now holds if one ever does. Notes,
by contrast, applies to a commentary text's marked footnotes as to any
other text's.

Several sections at once (`getSectionsTranslationCoverage`) report each
section's `indexTitle` and `categories` with the translation it takes, so the
sidebar can show Commentary only when one of those translations has a profile
(Tosafot in Buckler's translation: hidden; Berakhot in Davidson: shown).

#### The 2026-12-06 corpus survey

The full survey, with every language and Notes as well, is in
[`edition-survey.md`](edition-survey.md); this section keeps the Commentary
figures.

No metadata marks an edition as carrying inline commentary, and bold or
brackets mean different things in different editions, so there is no general
detector. Instead every English edition of every base text was read: the
1,148 works in Sefaria's table of contents that are not commentaries (plus
Midrash and Targum), each at its first and last section, every English
edition of each (347 editions, 1,788 passages; 5 fetch errors). Editions
whose passages mix bold and plain words, or carry many bracketed words, were
read by hand, and each candidate then across its whole work:

- **Registered, bold base text.** Kehot Chumash (every sixth chapter of the
  Torah: 1,124 verses, every one with bold, 1,007 mixed; its version notes say
  "With an interpolated translation and commentary"); Atlas's Malbim-based
  Ruth, Esther and Song of Songs (every chapter: 369 verses, none without
  bold); The Sefaria Sulam (every fourth to fifteenth section of the four works
  Sefaria has translated: no passage without bold).
- **Registered, brackets.** Silverstein's Mishnah with Bartenura (all 233
  chapters of its 29 tractates: 1,904 passages with brackets, 214 of them
  unbalanced by slips in the data, which the processor keeps whole).
- **Same look, not registered:** `Jonah; Based on Malbim. Trans. M Atlas,
  2026` and `Lamentation; Trans. by M. Carte, 2026`, marked "Unpublished",
  with no license and not locked: drafts that may still change.
- **A different convention, not registered:** `Metsudah Chumash … [with
  Onkelos translation]` puts Onkelos's rendering in bold inside brackets
  (`[<b>was spread</b>]`), beside plain supplied words (`[When]`) and
  parenthesized glosses. Leaving out a parallel Targum is a different choice
  from leaving out commentary.
- **Bold or brackets that are not commentary:** C. M. M. Brady's Targum to
  Lamentations (bold marks the verse inside the Targum's own expansion);
  Silverstein's Chofetz Chaim and Shmirath Halashon, Mishnah Yomit, Touger's
  Mishneh Torah, Soncino and Sola–Raphall (brackets supply words); Midrash
  Rabbah, Guggenheimer's Yerushalmi and others (bold headings, lemmas or
  "MISHNAH:" labels).

Davidson was also checked for `<span class="gemarra-regular">`, which
Sefaria's stylesheet draws in bold: in every Mishnah chapter and every tenth
Bavli folio (606 passages) it occurs once, Mishnah Berakhot 9:1, inside
`<strong>`. Non-English editions were not surveyed: Commentary profiles are
English-only.

To add an edition, repeat its whole-work read, add an entry to
`SOURCE_COMMENTARY_EDITIONS_` in `server/source-text.gs`, a captured case to
`test/tests/fixtures/commentary-editions.json`, a live case to
`tools/check-sefaria-v3.js`, and a row here and in Help.

Bracket handling respects nesting and each original source segment. A
segment with an unmatched opening or closing bracket stays whole, even in
Combine or Drop. This protects real malformed data such as Genesis 49:17 and
Genesis 24:7 in Silverstein. Unknown editions also remain whole: the JPS2023
`[I give]` in Genesis 1:30 is translated text, while its bold quotation in
Genesis 1:1 belongs inside a footnote. Separate Steinsaltz Tanakh commentary
works are not registered from their author or appearance; each additional
convention needs evidence and tests.

### D. Notes preference and consistent controls

**Notes** appears with the shared insertion controls, with
`source_notes_mode`:

- `separate` (**Separate**, the default): keep a marker and collect notes
  under a labelled Notes section below the passage, or below that line with
  Line by line.
- `inline` (**Inline**): include the note where it occurs in the text.
- `omit` (**Omit**): leave out semantic notes and their markers.

Separate produces ordinary document text, not native Google Docs footnotes.
The choice is independent of Commentary: notes requested with Inline or
Separate remain available even when the translation's commentary is dropped.
Preview and insertion use the same choice, including Default Commentary.

Schema **32** seeds `source_notes_mode` to `separate` when absent, the value
`getDefaultPreferences()` and the Factory preset carry and the one an unset
or unknown stored value is read as. Before it, the insertion path omitted
notes; no released build seeded `omit`. The setting participates in saved
defaults, sidebar session overrides, profiles, settings-file Text and layout,
and Link Texts' per-insertion overrides. Existing saved values are not
overwritten by the migration. Help and tooltips explain the supported
editions, preservation fallback, and distinction between Commentary and Notes.

In Preferences, the Notes row leads the shared composition markup, outside the
Source and Translation sections, matching the sidebar's Text and notes group;
the sidebar's regrouping moves the same node.

## Differences from the v1 reader and known limits

| Behavior | Consequence for a reader | Rationale |
| --- | --- | --- |
| Exact editions keep their own gaps | A partial translation can contain fewer words than the v1 merged default. An available edition may cover only part of a range. | Keep `fill_in_missing_segments=0` and accurate edition credit. Help and tutorials explain this; an unavailable edition is different from an incomplete one. There is no per-verse completeness indicator. |
| Catalogs can be limited to the passage | “Show unavailable translations” cannot reveal an edition that Sefaria omitted from the response. | Help promises known unavailable entries, not the whole-book catalog. Availability means some text exists, not complete coverage. |
| Ref metadata precedes a cold passage lookup; exact edition selection may need the Versions catalog | A first lookup has additional HTTP work and another service dependency. | Metadata is cached; text remains fresh. Actual Apps Script latency and quota use require the live checks. Local API timing is not a Docs benchmark. |
| Sefaria chooses default editions by its current priorities | An unpinned default is not a permanent edition guarantee. | See *Default editions* above. Select an explicit edition when wording must be reproducible. |
| Missing selected editions do not silently fall back | The reader can be asked to choose another edition instead of receiving substitute words under the selected title. | Preserve exact edition identity. Single-language output depends only on its required role, and switching back to Both revalidates. |
| Commentary acts only on verified edition conventions | Combine or Drop leaves an unsupported edition's words and source emphasis unchanged. | An add-on policy, not a v3 API limitation. Help lists the supported editions and preserves malformed bracket segments. |
| Marked Notes are Separate by default | An insert of a footnoted edition gains markers and a labelled Notes section below the passage; the earlier insertion path omitted notes. | Preview and insertion agree. Omit and Inline are explicit alternatives; Separate makes ordinary Notes text, not native Docs footnotes. |
| Preview is a content preview | Pagination, exact document typography and all inserted translations still need document inspection. Source images and arbitrary HTML styling are not reproduced. | Preview is not an exact image of insertion. An image's supplied description is kept as plain text, without loading the image. |

Further limits:

- If a Commentary or Notes policy removes all otherwise available content,
  the server refuses the empty insertion with guidance; the sidebar does not
  pre-disable every such policy combination.
- There is no full multi-translation preview.

## Insertion safeguards

| Case | Behavior | Tests |
| --- | --- | --- |
| A bilingual range crosses chapters and an edition lacks the first chapter fragment. Flattening each language separately would pair chapter 2's translation with chapter 1's Hebrew and could assign the wrong verse number. | Pair by chapter and verse before advancing; preserve gaps. Multiple translations reserve the same chapter shape, and pointed Hebrew must match those coordinates. | Server/preview and single/multiple/aligned insertion cases in `aligned-rows`, `preview-source-notes` and `source-notes-insertion` tests. |
| A setting is still saving when the reader chooses Revert, Save as defaults or another profile. A late write could resurrect reverted values or save the previous settings as defaults. | Session actions drain preceding writes, reject duplicate actions and hold controls through the full mutation. Save as defaults first confirms the visible snapshot, including when the session cache expired. | `sidebar-session-saves` covers ordering, failures, profile clearing and recovery. |
| A preference save fails while the controls optimistically show the new value. A later fetch could use the server's older filters and re-enable insertion. | Retry once; repeated failure retains the complete snapshot and pauses insertion/new reference fetches with a recovery message. A new choice retries the snapshot; Revert discards it. The refresh timer stops instead of polling indefinitely. | `sidebar-session-saves` |
| An explicit Original-only or Translation-only request has no content in that language. Insertion could create an empty titled block and reach selection replacement. | Validate processed content before numbering and before resolving the document target. The sidebar explains a missing default language and recovers on Display changes. Selection and Link Texts entry points delete no citation and change no target. Both keeps its single-language fallback. | `required-output.test.js` |
| One selected translation becomes empty under Commentary/Notes while another has content. | Omit the empty block and return `filtered` separately from genuinely unavailable `skipped` editions. Warn without changing its availability or selection; all-empty output fails before a document edit. | `required-output.test.js` covers the server and sidebar result handler. |
| An exact edition title has significant trailing whitespace. | Compare and return exact titles; preserve whitespace in the version URL (see *Edition identity*). | `multi-version-insert.test.js` |
| Keyboard use of radios, the transliteration menu or the modal tray. | One tab stop per radio group; arrow/Home/End choices through existing handlers. The style menu has option/selected semantics, explicit selection, Escape containment and focus restoration (to the switch after None). The tray contains Tab navigation and makes background controls inert while preserving progress announcements. | `composition-keyboard`, `insertion-options-grouping` |

Other entry points: Selection and Link Texts apply the output guard before a
document can be changed; Surprise Me uses the shared insertion path. Voices
and Lexicon keep their independent controls and workflow defaults.

## Preference defaults

Text defaults: Both languages, Hebrew on the right, line numbers on,
line-by-line off, title links and edition credits on, fonts that match the
document, Commentary Default, Notes Separate and transliteration off. Vowels
and cantillation remain on where supplied. The divine-name choice is kept as
stored. Interface defaults are separate: skipping setup keeps Everything; the
returning-user purpose preselects Simple without changing these content
rules.

Three settings in `SETTINGS` had no entry in `getDefaultPreferences()`; their
controls had fallbacks, while Reset and profile snapshots did not. Schema
**33** supplies the same existing behavior:

| Setting | Canonical default | User-facing result |
| --- | --- | --- |
| `voices_insert_mode_default` | `reference` | Voices: Citation |
| `voices_translit_default` | `none` | Voices transliteration: None |
| `lexicon_insert_mode_default` | `entry` | Lexicon: Full entry |

The migration fills absent values and repairs only the literal invalid
`undefined` value generated by old profiles. Valid stored choices remain
untouched. Inactive profiles receive the same repair through the profile
migration path. Settings import rejects that invalid value so an old file
cannot restore it. A regression test requires a defined canonical default
for every `SETTINGS` key. The first settings-file exporter shipped at schema
26, so no older file format needs a migration path.

The untouched cantillation default uses `available` (keep marks where
supplied), while explicitly selecting the Tanakh button writes the narrower
`tanakh` filter. The control maps the former to Tanakh because that is where
marks normally occur. The default is documented as it is and not changed for
other corpora.

## Sidebar Insertion Options grouping

**Line by line** and **Transliteration** remain beside the primary controls,
outside every collapsed group:

| Placement | Controls / information |
| --- | --- |
| Primary controls, outside all groups | Display; Arrangement and Line by line with Both; Transliteration when original text is included. Display/Arrangement have visible text labels. Style appears with transliteration enabled; Position applies to side-by-side arrangements. |
| Collapsed “Text and notes” group | Vowels, cantillation, Hebrew and translation punctuation, Commentary and Notes, with their applicability rules. Notes remains available for either language and independent of Commentary. |
| Collapsed “References and numbering” group | Source and translation title links, edition labels where the host offers them, Citation (source credits) and Line numbers. |
| Collapsed “Fonts and appearance” group | Font controls, with the shared editors and “Match the document” behavior. The summary names custom fonts/sizes. |
| Persistent session context | The session explanation, Revert and Save as defaults sit above the scrolling body. Actions are enabled when relevant and held while a session mutation is in progress. |

Closed summaries wrap so consequential settings such as Notes Separate,
Commentary Drop, disabled credits and custom fonts/sizes remain readable.
The shared insertion-options module moves existing controls once; it never
clones them or changes their values. Preferences and Link Texts keep their
detailed Source/Translation editors. Grouping adds no preference, interface
tier, schema migration or fetch. Simple and Everything receive the same
grouping. Empty groups disappear when all their controls are inapplicable or
explicitly hidden, without changing their expansion state or settings.
Expansion changes neither settings nor requests, and explicitly hidden
controls do not return after a redraw.

**Preferences → Sidebar → Insertion Options** controls visibility for a
particular class. Hiding a control preserves its effective value, including
an existing session override; Revert is the explicit way to restore saved
defaults. Help, Preferences text and tutorials describe this.

## Link Texts: find-refs and repeated citations

- **Repeated citations.** Sefaria's linker
  (`sefaria/helper/linker/linker.py`, `_make_find_refs_response_inner`)
  deduplicates metadata, not result rows, so with no selection a repeated
  citation could be linked only at its first occurrence. Repeat recovery is
  scoped to the scanned segments, makes one standalone Ref lookup per missing
  distinct spelling (at most 50 a scan), requires the same canonical, fully
  addressed, unambiguous source, and leaves existing spans and existing links
  alone.
- **Bilingual citations.** Repeat recovery needs a detected spelling. A
  synthetic fixture with a Hebrew citation and three English
  `Genesis 1:1-2` headings showed that the live Find Refs API can select only
  the Hebrew model for a mixed body; with an explicit `lang: "en"` it returned
  all three. Mixed Hebrew/Latin payloads enqueue both language models before
  polling. Both receive only the already scoped payload and their results keep
  the original offsets; same-span results deduplicate and conflicting
  resolved targets remain reviewable.

## Selection, setup and settings transfer

These do not change any Sefaria request; they are listed because they share
the insertion and linking paths above.

- **Selection and setup.** Selection-scoped linking, an explicit review for
  Insert Source from Selection, Gematriya Count on the selection, the 1.0
  setup preset, optional tools, Help and the setup wizard's restart choices.
  The fuzzy fallback and selection placement still need confirming in Docs.
- **Preferences transfer.** Disabled optional tools stay consistent with menu
  visibility; unrelated unsaved form edits survive a mode switch; Rename is a
  labelled pencil above Profiles; the Import/Export modal is available in both
  interfaces. Everything can target a named profile without activating it,
  and shared settings are opt-in. The original RPCs remain for already-open
  clients. The 1.0 preset keeps attribution and turns off automatic
  divine-name substitution.

None of these changed a preference key.

## Verification

### Automated tests

`npm test` is deterministic. Regression coverage
for the behavior above is in `sefaria-v3.test.js`,
`preview-version-unavailable.test.js`, `sidebar-edition-selection.test.js`,
`source-text.test.js`, `source-notes-settings.test.js`,
`source-notes-insertion.test.js`, `preview-source-notes.test.js`,
`multi-version-insert.test.js`, `required-output.test.js`,
`aligned-rows.test.js`, `sidebar-session-saves.test.js`,
`composition-keyboard.test.js`, `insertion-options-grouping.test.js`, the
preview/insertion parity tests, and the preference/profile/settings-file
suites. Real captured responses are in `test/tests/fixtures/sefaria-v3-*.json`
and `test/tests/fixtures/commentary-editions.json`. `pre_clasp_qc.sh` passes.

### Live Sefaria API checks

`node tools/check-sefaria-v3.js` (Node 22+ and Python 3) is an opt-in,
read-only check. It runs the production fetch/normalization code against
Sefaria and is intentionally separate from `npm test`. Append a case-name
substring to select cases.

- **Contract run, 2026-11-24 (21:06 Mountain time): 14 passed, 0 failed**,
  21 HTTP requests. Coverage includes default bilingual text, exact French
  and Yiddish, an alternate Hebrew edition, significant title whitespace,
  cross-chapter numbering, Obadiah, Sefer HaChinukh's default main text, Rashi's
  nested section, Berakhot, a structural heading, a missing edition,
  availability/cache reuse, and display filters with pointed transliteration.
  Mesillat Yesharim's default main text was also checked.
- **Annotation checks, 2026-11-24 (22:10 Mountain time): 6 passed, 0 failed**,
  16 requests. The production v3 reader and processor verified Silverstein
  Torah/Punctuation Off, a malformed Silverstein verse, Silverstein Ketuvim,
  JPS footnotes and supplied words, and Davidson base text. Reproduce with
  `node tools/check-sefaria-v3.js commentary`.
- **Shared-title check, 2026-11-24 (23:14 Mountain time): 2 passed**, 4 HTTP
  requests. Both explicit en-only and he-only choices for the Rashi
  shared-title edition retain both languages. Reproduce with
  `node tools/check-sefaria-v3.js 'bilingual shared title'`.

A live API pass does not verify Apps Script authorization, quotas,
`DocumentApp`, browser rendering or actual insertion.

### Pending in Google Docs

None of the following has been run in Google Docs; each is in the
[live test checklist](live-test-checklist-2.0.0.md):

- [N1–N9](live-test-checklist-2.0.0.md#n-sefaria-v3-migration-pending): Texts
  v3 retrieval.
- O1–O14: edition persistence, commentary and notes, including note
  placement, formatting, selection persistence and asynchronous refresh.
- P1–P7: compatibility and defaults, partial coverage, actual latency and the
  tutorials.
- Q: sidebar grouping, hidden settings, keyboard/modal behavior, session
  actions and failures, gaps, exact titles and empty-language handling.
- R: Preferences transfer. S: insertion control parity. T1–T6: repeated and
  bilingual citations. V: selection and onboarding.

Browser rendering has not been checked: narrow sidebar layout, actual Tab
traversal and assistive-technology announcements need a real browser. Real
Apps Script latency, quotas and document layout are release gates. Help,
About, release notes, README, upgrade guidance and the tutorials describe the
behavior in this document; the tutorials are source-checked scripts, and no
recording is implied. Planning records in `docs/archive/` keep their original
observations, with a superseded notice where they pointed to future v3 work.
Test the exact HEAD in Google Docs before creating a numbered release.
