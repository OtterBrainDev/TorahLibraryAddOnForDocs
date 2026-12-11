# Plan: tables of contents below the book, tiers, and selecting several sections

Status: **steps 0, 1, 2 and 3 and the Library window built** (2026-12-10;
step 2's *All of …* entry came with step 3). Written 2026-12-10 for the owner's review. Nothing
here has been run in Google Docs. The Sefaria figures below were read live
from Sefaria's API on that date, most of them through the add-on's own fetch
code (`findReference`, `buildAlignedLinePairs_`).

## Summary: the problem, what was built, and the decisions

### The problem

The add-on was built around texts with two levels, a chapter and its verses.
For anything deeper it quietly showed less than the reader asked for:

- **Commentary texts.** A commentary such as Rashi or Tosafot is a text of its
  own, one level deeper than the text it comments on: chapter, verse, comment.
  *Rashi on Genesis 1* or *Tosafot on Berakhot 2a* opened only the first verse
  or line, and the sidebar didn't say so. Link Texts and Insert Source from
  Selection did the same.
- **Commentary ranges came out wrong.** Comments were numbered from the
  verse's number, not from 1. Range headings named the wrong level and were
  always in English. A range across chapters (*Rashi on Genesis 1:30-2:2*)
  ran comments together and showed empty numbered lines.
- **Books with named parts.** A siddur's contents were one flat list (456
  prayers in *Siddur Ashkenaz*). A heading such as *Preparatory Prayers*
  could not be opened.
- **Several passages at once.** Version 1.0 could insert several passages
  together. Version 2.0 had lost that.
- **Line by line** was offered for a passage of one line, where it pairs
  nothing.

### What was built

1. **Contents below the book.** A commentary's chapter or amud lists *Whole
   chapter* or *Whole amud* with its size, then each verse or line that has
   comments, with its count.
   - The whole part is fetched as one range, from its first part with text to
     its last.
   - Above 150 comments or 60,000 characters it is inserted only once the
     reader ticks *Insert all*.
   - Above 600 comments or 250,000 characters it is never fetched whole.
   - Link Texts and Insert from Selection follow the same rules.
   - Where Sefaria's contents can't be read, the first section opens and the
     reader is told.
2. **Commentary ranges.**
   - Headings fall where the range actually divides (*Verse 4*, or *Chapter
     2, Verse 2* across chapters) and are named in Hebrew on the Hebrew side.
   - Comments are numbered from 1 in each verse.
   - A range across chapters is flattened to its verses at the API boundary,
     each keeping its own address.
3. **Tiers for books with named parts.** These are read from the book's
   index schema, and used only when its leaves pair one for one with
   Sefaria's table of contents.
   - A path line goes back up the tiers.
   - A heading typed or searched opens at its tier.
4. **A way back from every list.** A passage opened from a book's contents, a
   part's or a tier has *‹ list* above its preview.
5. **Several sections at once.**
   - *Browse…* opens a list of contents in the Session Library window's new
     *Contents* tab. There, *Select multiple* (with Shift-click for a run)
     sends several entries to the sidebar.
   - A tier of 2–20 prayers also offers *All of …*.
   - Neighbours in the list are joined into one passage.
   - `insertReferences` fetches and checks every section, and sums their
     sizes, before writing anything. Then it inserts them in order at one
     place, each with its own title and credit. The limit is 20.
   - The Slides add-on does not show these controls yet.
6. **The translation each section takes** (Preferences → Insertion → Several
   sections at once; schema 37).
   - The default, *The one with the most sections first*, ranks the
     translations by how many sections each has whole.
   - *Let me choose, in order* lets the reader click their own order.
   - Each section takes the first translation that has all of it.
   - A new read-only RPC, `getSectionsTranslationCoverage`, does the check.
7. **Commentary texts vs. inline commentary.** These are now kept apart in the
   code and in the documentation:
   - A commentary text is never treated as a translation with inline
     commentary.
   - The William Davidson profile now matches only a Talmud tractate's own
     categories.
   - With several sections, the Commentary control shows only when one of
     their translations has a profile.

### Decisions

- **Show what is there, never narrow quietly.** Whenever the add-on opens
  less than the reader asked for, it says so.
- **Bounded fetches only** (hard rule 9). The size limits are provisional
  until they are measured in a live document.
- **Tiers only when proven.** The index schema must pair leaf by leaf with
  the table of contents; otherwise the flat list stays.
- **One edition per section, never mixed.** A translation never fills
  another's gaps; a partial one says how much it has.
  - If Sefaria doesn't answer the translation check, the section is
    *unknown*, not *untranslated*, and takes Sefaria's default, as the reader
    is told.
  - A reply in a different edition than the one chosen stops the insert
    before anything is written.
- **All or nothing.** Several sections are checked before any document write,
  so a failure leaves the document untouched.
- **Three things share the word "commentary":**
  - **Commentary texts** (Rashi, Tosafot, Steinsaltz on a tractate). Sefaria
    files them under *Rishonim on Talmud*, *Rishonim on Tanakh* and the like,
    never under the literal word *Commentary*. They are sources of their own,
    inserted as Sefaria has them.
  - **Inline commentary**: explanation woven into a translation of the text
    itself. The *Commentary* setting acts on it only through a verified
    edition profile that matches the base work's own categories (hard rule
    10).
  - **Notes**: an edition's marked footnotes, in any text, a commentary text
    included.
- **Docs add-on first.** Slides shares the contents lists and tiers, but not
  several sections at once.
- **No change for existing users' settings.** The one new preference
  defaults to the new behavior through a migration (schema 37), and a stored
  choice is kept.

## Why

Searching *Tosafot on Berakhot 2a* opens one comment, 2a:1. The amud has five
comments. The add-on narrows a reference that stops short of a text's
section level to its first section, without saying so, the rule that keeps
"Genesis" from downloading the whole book. For a commentary, Sefaria's
section is one line of Gemara or one verse, so *Rashi on Genesis 1* opens
only Rashi on 1:1. For a siddur the opposite problem applies: its table of
contents is one flat list of 456 entries such as *Weekday, Shacharit,
Preparatory Prayers, Modeh Ani*, and a heading such as *Preparatory
Prayers* can't be opened at all.

1.0 let a reader pick several passages at once. 2.0 lost that while other
features were built; this plan brings it back for tables of contents only.

## Decisions already taken

- Show what is there instead of narrowing quietly: a table of contents below
  the book, with the whole section as one choice.
- Tiers for books with named parts (liturgy) instead of one long list.
- A **Select multiple** checkbox. A selection stays within one tier: never
  a heading together with something inside it.
- With several sections selected, the preview is a summary, as with several
  translations: no full preview of each.
- Rewrite hard rule 9's bounding sentence to say what the code does and
  should do (below), in the commit that changes the behavior.
- **Long passages are allowed after a confirmation.** Above the size limit
  the reader is told how long the passage is and what to do instead, and
  inserts it only by ticking a confirmation. This applies in the sidebar,
  Link Texts and Insert from Selection alike.
- **Outside the sidebar**, a citation such as "Tosafot Berakhot 2a" inserts
  the whole amud, with that confirmation when it is long.
- **Labels follow the interface's language.** The interface is English
  today (there is no interface-language setting), so the labels are
  English; the Hebrew titles are kept with the contents, ready for a Hebrew
  interface.
- **A heading opened whole inserts one source per part.**
- **Browsing can move to a larger window** (proposed below, *Where contents
  are browsed*), because the sidebar is narrow.

## What Sefaria gives us

| Question | Answer | Source |
| --- | --- | --- |
| How Tosafot on Berakhot is filed | Daf → Line → Comment (`section_names`). 2a:1 is Tosafot on Gemara line 1. | `/api/ref/Tosafot_on_Berakhot_2a` |
| What 2a holds | Comments on lines 1, 7, 10 (two) and 13: `[1,0,0,0,0,0,1,0,0,2,0,0,1,0]` | `/api/shape/Tosafot on Berakhot`, the payload the book's table of contents already fetches |
| Whole amud as one fetch | `Tosafot on Berakhot 2a:1-13` is a spanning range: 5 comments, about 2,800 characters of Hebrew and 20,500 of English (HTML), 0.6 s | add-on `findReference` |
| A long commentary section | `Rashi on Genesis 1:1-31`: 55 comments on 24 verses, 79 Line by line rows with their headings, about 12,900 + 20,500 characters | add-on `findReference` |
| Two dapim of Gemara | `Berakhot 2a-3b`: 80 segments, about 14,200 + 42,900 characters | add-on `findReference` |
| The siddur's tiers | Up to 7 levels; at most 29 children under one heading; English and Hebrew titles for every heading (*Preparatory Prayers* / *הכנה לתפילה*) | `/api/v2/raw/index/Siddur_Ashkenaz` |
| Its fetchable parts | 456 leaves. Depth-first, they match the 456 entries of `/api/shape` exactly, in order. | both, compared |
| Titles with commas | *Amida for Maariv, Shacharit, Mincha* is one title. Splitting the comma string would break it, so tiers must come from the schema, never from splitting titles. | index schema |
| A heading of a book with named parts | `Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers` returns no text: it has none of its own. | add-on `findReference` |

### An existing bug this work depends on

With Line by line, a range of a three-level text gets wrong headings.
`Rashi on Genesis 1:1-31` is headed *Chapter 1, Chapter 2, Chapter 4…*: they
are verses. `Tosafot on Berakhot 2a:1-13` is headed *Daf 2a, Daf 5a, Daf 6b*:
they are lines 1, 7 and 10. `spanningSectionHeading_`
(`server/text-processing.gs`) picks the level from the number of addresses in
the request (`sections.length - 2`); for these ranges it should be the level
above the segments, the text's depth less two (Verse, Line). Anyone can hit
this today by typing a commentary range. It is step 0 below (done).

## Hard rule 9: the bounding sentence

Today: *"Ref metadata bounds a book to its first section before a text
request; replies must match that planned ref and index."*

The table of contents already does more than that sentence says: a
book-level hit in the sidebar shows the book's contents and opens a section
only when it is chosen; the first section is the fallback when Sefaria's
contents can't be read. What the sentence protects (no unbounded request
for a whole book, a reply checked against the planned ref) stays.

Proposed:

> **Never request text above a section without bounds.** In the sidebar, a
> reference above the text's section level (a book, an amud of a
> commentary, a heading of a book with named parts) shows its contents, read
> from Sefaria's shape and index data; a section, a whole sub-section or a
> range of neighbouring sections is fetched only when chosen. Elsewhere
> such a reference is fetched as its whole range. Above the size limit the
> reader confirms before the text is fetched for insertion, and nothing
> exceeds the hard ceiling. Where
> the contents can't be read, the first section is opened and the reader is
> told. Every reply must match its planned ref and index.

The rule changed in step 1's commit, with the regression-log row and the
API doc's *Reference bounds* section (`docs/sefaria-api-migration.md`). The
wording in CLAUDE.md/AGENTS.md describes what steps 1 and 2 built: parts (an
amud of a commentary) and, since step 2, headings of a book with named parts.

## Step 0: headings of a commentary range (done)

Fixed on 2026-12-10, ahead of the rest:

- `spanningSectionLevel_` (`server/text-processing.gs`) reads the level from
  the first address where the range's start and end differ, which is how
  Sefaria nests the reply (Rashi on Genesis 1:1-31 by verse, Tosafot on
  Berakhot 2a:1-13 by line, Rashi on Genesis 1:30-2:2 by chapter), else the
  level above the segments.
- Texts v3 sends no `heSectionNames`, so every Hebrew heading read *פרק*,
  a Talmud range's too. `HEBREW_SECTION_NAMES_` names them from Sefaria's
  terms (`/api/terms/<name>`); a name not in it is written in English.
- Checked live: *Verse 1, 2, 4* / *פסוק א, ב, ד* for Rashi; *Line 1, 7, 10,
  13* / *שורה א…* for Tosafot; Genesis 1:31-2:1 *Chapter 1, 2*; Berakhot
  2a-3b *Daf 2a…* / *דף ב ע״א…*.
- Then fixed as well: a commentary section's line numbers started at the
  verse's number (*Rashi on Genesis 1:4* numbered its comments (4), (5)…),
  and a commentary range across chapters, nested three deep, inserted out of
  shape. `flattenSpanningSections_` (`server/sefaria-fetch.gs`) makes it a
  list of verses at the API boundary, each headed *Chapter 2, Verse 1*.
  Step 1's whole-section fetches of a commentary's chapter rely on this.

## Step 1: contents below the book, and the whole section

**Built 2026-12-10**, as described below, with these differences:

- The long-part sentence and tickbox appear **above the preview**, not in
  place of it, so the reader sees what they would insert. *‹ Contents of …*
  under it goes back to the list.
- **Whole** is not `first_subref`–`last_subref`: for *Rashi on Exodus 12*
  Sefaria's `last_subref` is 12:430. It runs from the first to the last
  child with text in the shape data (`Tosafot on Berakhot 2a:1-13`,
  `Rashi on Exodus 12:1-49`), and the shape node must have as many children
  as the Ref reply implies, or the first section opens with a notice.
- **The ceiling is provisional**: 600 comments or 250,000 characters
  (`WHOLE_SECTION_LIMITS_`), not measured. Live checks F10c and J26 time the
  inserts it allows; question 2 below stays open until then.
- **Characters are known only from the text.** The sidebar checks them after
  its preview fetch; Link Texts asks `getLinkedSourceSizes`, which fetches
  each whole part to count them (*Or HaChaim on Genesis 1*: 121 comments,
  about 165,000 characters, long by characters alone). The insert checks the
  fetched text again.
- **Only parts are limited.** A long ordinary section (*Psalms 119*,
  *Mishnah Berurah 32* with 235 se'ifim) inserts as before, with no
  confirmation.
- A part of a book with named parts (a complex index) fell back to its
  first section with a notice; step 2 shows its tier instead, and keeps the
  fallback where the tiers can't be trusted.
- In Link Texts' *Just link and report a count* mode there is no dialog to
  tick, so a long part is linked, not inserted, and the report says so.
- Tests: `whole-section.test.js` (captured Ref, shape and v3 payloads), with
  additions to `linker-insert-replace` and `sidebar-edition-selection`.


**What the reader sees.** Searching *Tosafot on Berakhot 2a* (or opening 2a
from the book's contents) shows:

```
Tosafot on Berakhot 2a · Contents
  Whole amud · 5 comments
  Line 1 · 1 comment
  Line 7 · 1 comment
  Line 10 · 2 comments
  Line 13 · 1 comment
[Open]
```

Lines with nothing are left out. *Rashi on Genesis 1* shows *Whole chapter ·
55 comments*, then *Verse 1 · 3 comments* and so on. A text with only two
levels (Genesis, Berakhot) is unchanged: a chapter or amud opens as today.

**Server.**
- `interpretSefariaRefResponse_`, browse case: a Jagged reference with fewer
  addresses than `depth - 1` returns contents instead of
  `first_available_section_ref`. Built from the `/api/shape` payload the
  book's contents already use (one request, cached like them), at the
  requested address: its sub-sections with their segment counts.
- **Whole** is the range `first_subref`–`last_subref` that `/api/ref` already
  returns (`2a:1-14`), fetched as a spanning ref. It needs no new fetch
  path: ranges already pair by chapter and verse.
- Without browse (Link Texts' insert, Insert from Selection, Surprise Me),
  the same reference is fetched as its whole range.
- **Two numbers, both constants (not preferences):**
  - The **size limit**, where a confirmation starts: a first guess of 150
    segments or 60,000 characters, tuned in a live document. Its counts
    come from the shape data, so it is known before any text is fetched.
  - The **hard ceiling**, what one insert can finish within Apps Script's
    time limit. Unknown until measured live (a 79-row table is untested);
    above it the passage is not offered whole, and the message says to
    choose parts.
- **The resolution path is always on screen.** Above the limit, the entry
  reads *Whole chapter · 260 lines (long)*. Choosing it shows, in place of
  the preview: *Rashi on Genesis 1 is 260 lines, about 75,000 characters.
  Inserting it can take a minute and makes a long table. Choose verses
  below, or tick to insert it all.* with a **Insert all 260 lines** tickbox;
  Add Source stays off until it is ticked. Above the ceiling the tickbox
  is absent and the sentence ends *Choose verses below.*
- **Link Texts**: a long section's Insert row shows the same sentence and
  tickbox; unticked, it is linked but not inserted, and the summary says so.
  **Insert from Selection** shows the same in its review. Neither inserts a
  long passage without the tick.
- The fallback, when shape data is missing or does not match `/api/ref`'s
  bounds: open the first section, as today, **with a notice** naming what
  was opened.

**Sidebar.** `showBookContents` gains a second use: the list for a section,
with *Whole …* first and the label from Sefaria's section names (*amud*,
*chapter*). The book's contents open into it: choosing *2a* in *Tosafot on
Berakhot*'s contents shows 2a's contents, with a way back to the book.

**Line by line** on the whole amud: a row per comment, headed by line
(step 0).

## Step 2: tiers for books with named parts

**Built 2026-12-10**, as described below, with these differences:

- ***All of …* (*All of Blessings of the Shema · 5 parts*) came with step 3**, which it
  needed (`insertReferences`). It is offered only for a tier whose entries
  are all passages, two to twenty of them: *Preparatory Prayers* itself has
  a heading among its parts (*Korbanot · 8 parts*), so it has no such entry;
  its heading's own tier does.
- **Tiers come from the schema, not from `/api/ref`'s `children`.** The Ref
  reply lists a heading's children too, but one request per tier; the schema
  is one request per book (cached six hours with the shape data) and holds
  every tier's English and Hebrew titles.
- **Pairing is checked leaf by leaf**, not only by count: each schema leaf's
  joined path must equal its `/api/shape` title, and every shape entry must
  be used. Any difference, a missing index or a failed request, and the book
  keeps its flat list; a typed heading then opens its first section with the
  notice step 1 already gives.
- **Default nodes.** A heading whose default child has chapters (*Tanya,
  Part I; Likkutei Amarim*) lists its named parts (*Title Page, Approbation,
  Compiler's Foreword*) and then *Chapter 1 … 53* inline, each opening
  `Tanya, Part I; Likkutei Amarim 1`. A heading whose default child is a
  single run of segments opens as text, as before. A part with chapters of
  its own (*Approbation*, *Part III; Iggeret HaTeshuvah*) is a tier too, its
  chapters its entries.
- **Not tiered:** a book whose root is itself a default node (*Sefer
  HaChinukh*, *Likutei Moharan*): Sefaria's shape for it isn't the complex
  kind, so nothing pairs and its contents are as before.
- **A part opened from a tier leads back to it**: *‹ Preparatory Prayers*
  above Modeh Ani's preview. The path line replaces the *‹ book* button in a
  tier. Added after step 2 at the owner's request: every passage opened from
  a list of contents leads back the same way (*‹ Genesis* above Genesis 2,
  *‹ Tosafot on Berakhot 2a* above Line 7); a *Whole …* entry keeps its
  *‹ Contents of …*.
- **The cache key changed** (`sefaria_v3b_` for `sefaria_v3_`), so plans and
  contents cached by an earlier build (for six hours) aren't served after a
  deploy.
- Tests: `book-tiers.test.js` (captured Ref, index and shape payloads,
  Siddur Ashkenaz trimmed to Weekday, and Tanya) and two sidebar cases in
  `sidebar-edition-selection.test.js`. Live: `node tools/check-sefaria-v3.js
  tiers` (Siddur Ashkenaz, Preparatory Prayers, Tanya Part I, Pesach
  Haggadah).

**What the reader sees.** *Siddur Ashkenaz* shows its five parts. Choosing
*Weekday* shows *Shacharit, Mincha, Maariv*; *Shacharit*, its eight parts;
and so on down to *Modeh Ani*. A path line above the list (*Siddur Ashkenaz
› Weekday › Shacharit*) goes back up one tier or more. Each entry shows its
title in the interface's language (English).

**Opening a heading** (*Preparatory Prayers*) inserts its parts in order,
each as its own source with its own title and credit, through the same path
as step 3's several sections. It is the same choice as selecting all its
children, so it obeys step 3's limits; within them, and when every part is a
passage, it is offered as *All of Blessings of the Shema · 5 parts*.

**Server.**
- The tiers come from the index schema (`/api/v2/raw/index/{title}`), one
  request per book, cached like the shape data. Each leaf's ref is the
  matching `/api/shape` title, paired by position. If the two lists differ in
  length, the tiers are not trusted and today's flat list is shown.
- Default nodes (`default: true`) take no tier of their own.
- A typed or searched heading (`Siddur Ashkenaz, Weekday, Shacharit,
  Preparatory Prayers`) opens the contents at that tier, instead of the
  *no text of its own* notice.

## Where contents are browsed: the sidebar and the Library window

**Built 2026-12-10**, as proposed below (the owner said go ahead, which
answered question 1: Select multiple in the window only, no toggle), with
these differences:

- **The window's two tabs show only when it is opened from Browse…**
  (*Library*, *Contents*); opened from 📜 it is the Library as before.
  `sessionLibraryDialog_` takes the reference as an optional second
  argument, so the page and its hand-off are the same.
- **A click opens, as the sidebar's list does:** a tier opens its list in the
  window; an entry of a book's contents asks `getContents` first, opening its
  list if it has one (*Tosafot on Berakhot 2a*) and sending it to the sidebar
  if it is a passage (*Genesis 2*); a line or a prayer goes to the sidebar. A
  long *Whole …* is not sent from the window: its *Insert all* tick is in the
  sidebar, beside its preview, and the window says so.
- **`selectedRefs` is a list of `{ ref, label, count }`**, already merged
  into the sources the sidebar shows, with `contentsRef` and `contentsTitle`
  for the summary's way back. `selectedRef` is the first, for an older
  sidebar.
- **Slides:** `contentsLibraryPopup` and `insertReferences` answer *… is not
  available in Slides yet*; the overlay's `severalSectionsAllowed` hook keeps
  the sidebar from drawing *Browse…* or *All of …* at all (they are built in
  script, so a CSS rule could not be checked against the markup).
- Tests: `session-library-handoff.test.js` (the window's Contents tab, its
  real script on its markup in linkedom; Browse… and the hand-off).

The sidebar is about 300 pixels wide. A tier list, a path line, a Select
multiple checkbox, counts and size warnings would crowd it. The Session
Library window (680 × 640) is twice as wide, and it already hands a chosen
passage back to the sidebar: the window writes its answer to the user cache
as it closes, the sidebar checks every second for two minutes and opens
what it names (`saveSessionLibraryAction` / `checkSessionLibraryAction`,
`_handleSlDialogResult` → `openSessionEntry`). Contents can use the same
path.

Proposed, without a preference toggle:

- **The sidebar keeps a compact list:** one tier at a time, single choice,
  with the path line, as in steps 1 and 2. That is enough for an amud's few
  lines or a book's chapters.
- **A *Browse…* button** on every contents list opens the Library window on
  a new **Contents** tab, at the same tier. There: the tiers with room for
  counts and size notes, **Select multiple**, and **Send to sidebar**
  (*Send 3 to sidebar*). The window closes; the sidebar shows the summary
  preview and Add Source is ready.
- **Select multiple lives in the window only.** The sidebar's list stays a
  single choice, so it never needs the checkbox, the summary of picks or
  their warnings.
- **Slides** has no Library window yet, so its sidebar keeps the compact
  list and hides *Browse…*.

A toggle (*Open tables of contents in the Library window*) can come later if
readers want the window to open by itself. It would be a new preference:
default, migration and schema bump (hard rules 1 and 2). Proposed: wait and
see whether *Browse…* is enough.

**Server.** A new `contentsLibraryPopup(sessionDataJson, ref)` opens the
window on its Contents tab (a new function: `sessionLibraryPopup`'s arity
stays). The window reads tiers through a new `getContents(ref)`; the
hand-off gains `selectedRefs`, a list, beside today's `selectedRef`, which
an older sidebar still reads.

## Step 3: Select multiple

**Built 2026-12-10**, as described below, with these differences:

- **Editions: chosen per section, by coverage (2026-12-11).** The summary
  has no version list, so it doesn't offer one translation for all. Instead
  it asks Sefaria which translations, in the sidebar's translation language,
  each section has (`getSectionsTranslationCoverage`: one `text_only`
  request a section, `primary` plus `family|all` for the language's
  families, a part above the section checked as its whole range). A
  translation covers a section where it has text wherever the primary
  edition does. Preferences → Insertion → *Several sections at once*
  (`several_sections_translation`, schema 37, in a profile) decides the
  order: *The one with the most sections first* (`most_coverage`, the
  default: greedy, the most whole sections, then the most of the rest; ties
  by sections in part, then Sefaria's priority) or *Let me choose, in order*
  (`ask`: the reader clicks the translations, shown as *4 of 5 sections, 1
  in part*). Each section takes the first ranked translation that has all of
  it; with none, the one with the most of it (`most_coverage`) or the first
  ranked with any (`ask`), shown as *1 of 2 passages translated*. The
  original is always Sefaria's primary edition. `insertReferences` takes
  `translations: {ref: versionTitle}`, fetches each section with it, and
  refuses, before writing, a reply in another edition. A section Sefaria
  didn't answer is unknown and takes Sefaria's default, as before; no gap is
  filled from another edition (hard rule 9). Several translations for each
  section remain unoffered.
- **The size is checked at Add Source**, not in the summary: a part's size
  is known before its text (`plannedWholeSection_`), so too long is refused
  unfetched; then every section is fetched and counted. Long answers
  `needsConfirm`, and the summary shows the size with *Insert all 3
  sections*, Add Source disabled until it is ticked.
- **Unticking Select multiple clears the choice** in the window, where a
  click otherwise opens an entry; nothing stays selected to keep.
- **No pin to hide:** pins are on search results, and several sections are
  never a result row.
- **Neighbours** are neighbours in the list, merged by their last address
  (`contentsRangeRef`): a named part never merges. Lines 1 and 7 of an amud
  are neighbours when 2–6 have no comments.
- **One place for all**: the target is resolved once; if any section is a
  table (side by side, or Both falling back to one language elsewhere), the
  whole insert uses the table layout's target, so none goes into a cell.
  Sources are separated by an empty paragraph.
- Tests: `multi-section-insert.test.js` (server, `getContents`, the merging)
  and the summary in `sidebar-edition-selection.test.js`.

**What the reader sees.** In the Library window's Contents tab, a **Select
multiple** checkbox. Ticked, a click adds or removes an entry (the
translation list's pattern: Shift-click a run, the order is the list's), the
button reads **Send 3 to sidebar**, and the sidebar's preview becomes a
summary:

```
3 sections selected. They will be inserted in this order:
  1. Line 1
  2. Line 7 – Line 13 (as one passage)
  3. …
About 9,400 characters. Translation: Tosafot, Translated by Jan Buckler.
```

- Only one tier at a time: changing tier clears the selection. The *Whole
  …* entry is not selectable with others.
- **Neighbours become one passage**: lines 7, 10 and 13 of 2a (empty lines
  between them don't break the run) are fetched as `2a:7-13`, one source
  with Line by line rows. Dapim 2a–3b become `Berakhot 2a-3b`.
- **Gaps make separate sources**, in the list's order, each with its own
  title, citation and credit.
- Unticking the box keeps the first selected entry.

**Editions** (as proposed; built otherwise, see the differences above).
Several sections take one translation and one source edition.
If the reader picked a specific translation, the summary checks each
section with the existing availability request (`family|all`, one batch)
and names any section that lacks it; those sections use their own default
edition, credited as such, and the summary says which. No section's gap is
filled from another edition under one credit (hard rule 9). Several
translations together with several sections are not offered: choosing a
second translation unticks Select multiple, with a note.

**Insertion Options** apply to every section. Controls the preview hides for
one text (Notes, Vowels, Line by line…) are all shown, as with several
translations (`updateSidebarTextOptionsAvailability(null)`).

**Server.** A new RPC, `insertReferences(refs, opts)`, modelled on
`insertReferenceVersions`: it fetches every source first, checks each
against the requested languages (`required-output`), and writes nothing if
any fails, then inserts them one after another at the target. Limits: 20
sources, and the size limit summed. Added to `docs/rpc-surface.json`; in
Slides, listed in `docs/rpc-surface-slides.json` and answering *Inserting
several sections is not available in Slides yet* (Slides has no Library
window, so nothing there can send several).

**Session Library.** Each inserted source is recorded in Recent as itself.
A pin is for one section; with several selected, the pin button is hidden.

**No new preference** for the checkbox: it is per session and starts
unticked. The translation choice added one (schema 37, above).

## Order, and what each step touches

| Step | Server | Sidebar | Tests | Docs |
| --- | --- | --- | --- | --- |
| 0 | `text-processing.gs` | — | `aligned-rows`, `sefaria-v3` (captured payloads) | CHANGELOG |
| 1 | `sefaria-fetch.gs`, Link Texts and Insert from Selection callers | `search-controller` contents list | `sefaria-v3`, `non-insertable-results`, `linker-insert-replace`, `selection-workflows`, a new `section-contents` | hard rule 9 (CLAUDE.md/AGENTS.md), API doc, regression log, Help *Texts*, CHANGELOG, live checklist |
| 2 | `sefaria-fetch.gs` (schema tiers) | tiers and path line | new `book-tiers` with a captured Siddur Ashkenaz schema and shape | Help, CHANGELOG |
| Window | `menu.gs` (`contentsLibraryPopup`, `getContents`), RPC surfaces | *Browse…*, hand-off of `selectedRefs` | `session-library-handoff`, `rpc-surface`, `rpc-surface-slides`, `slides-sidebar`, template snapshots | Help *Session Library*, CHANGELOG |
| 3 | `insertion.gs` (`insertReferences`) | Contents tab's checkbox; sidebar summary preview | new `multi-section-insert`, `session-pins` | Help, CHANGELOG, Slides Help *Not in Slides yet*, `slides-user-guide.md` |

Every step: `npm test` green, `node tools/sync-core.js` (the fetch code and
sidebar are shared with Slides), both QC scripts, the affected
`tools/check-sefaria-v3.js` cases, and new live cases for a commentary
amud, a commentary chapter and a siddur heading.

## Questions for the owner

Answered 2026-12-10: go ahead with step 1; the limit with a clear path, whole sections outside
the sidebar with a confirmation, labels in the interface's language, one
source per part (see *Decisions already taken*); and, by going ahead with
step 3, the Library window as proposed (*Browse…*, Select multiple in the
window only, no toggle). Answered 2026-12-11: a translation per section,
chosen by coverage or in the reader's order, as a preference (step 3's
first difference); only full coverage counts, partial is shown as *3 of 5*;
one language, the sidebar's; the primary edition for the original; saved
per profile. Still open:

1. **The two numbers**: start at 150 segments / 60,000 characters for the
   confirmation, and measure the hard ceiling in a live document before
   step 1 ships?

## Live checks before release

None of this can be proven outside Google Docs: time to insert a 79-row
table, the hard ceiling, the 20-source insert within Apps Script's limits,
the sidebar's list height with 29 entries, the Library window's hand-off
time, the Slides sidebar without *Browse…*, the long-selection confirmation
(*Insert all N sections*), and that nothing is written when one section of a
selection fails, and the translation each section takes (Most coverage, Let
me choose, a section with none). They go into the live test checklist of the
build that ships each step: for 2.0.0, rows F10a–F10o.
