# Plan: tables of contents below the book, tiers, and selecting several sections

Status: **proposed, not built.** Written 2026-12-10 for the owner's review. Nothing
here has been run in Google Docs. The Sefaria figures below were read live
from Sefaria's API on that date, most of them through the add-on's own fetch
code (`findReference`, `buildAlignedLinePairs_`).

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
this today by typing a commentary range. It is step 0 below.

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
> range of neighbouring sections is fetched only when chosen, and only
> within the size limit. Elsewhere such a reference is fetched as its whole
> range within the limit, or refused with a message naming the limit. Where
> the contents can't be read, the first section is opened and the reader is
> told. Every reply must match its planned ref and index.

The rule changes in step 1's commit, with the regression-log row and the
API doc's *Reference bounds* section (`docs/sefaria-api-migration.md`).

## Step 0: headings of a commentary range (a fix)

- `spanningSectionHeading_` takes the level above the segments from the
  text's section names (depth less two), not from the request's address
  count. Its Talmud amud arithmetic applies only when that level is a daf.
- Tests on the captured payloads above: *Verse 1, Verse 2, Verse 4* for
  Rashi; *Line 1, Line 7, Line 10, Line 13* for Tosafot; Genesis 1:31-2:1
  still *Chapter 1, Chapter 2*; Berakhot 2a-3b still *Daf 2a…*. Hebrew
  headings from `heSectionNames`.
- CHANGELOG under Fixes. Small; can ship on its own.

## Step 1: contents below the book, and the whole section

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
  the same reference is fetched as its whole range when within the limit.
  Over the limit, Link Texts lists it under Not inserted with the reason,
  and Insert from Selection hands it to the sidebar's contents, as it does
  an unresolved citation.
- The size limit: a count of segments and of fetched characters. A first
  guess of 150 segments and 60,000 characters, to be measured in a live
  document before release (a 79-row table is untested). An entry over the
  limit is listed, greyed, with *too long to insert at once*. The limit is a
  constant, not a preference.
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

**What the reader sees.** *Siddur Ashkenaz* shows its five parts. Choosing
*Weekday* shows *Shacharit, Mincha, Maariv*; *Shacharit*, its eight parts;
and so on down to *Modeh Ani*. A path line above the list (*Siddur Ashkenaz
› Weekday › Shacharit*) goes back up one tier or more. Each entry shows its
English and Hebrew titles.

**Opening a heading** (*Preparatory Prayers*) inserts its parts in order,
each as its own source with its own title and credit, through the same path
as step 3's several sections. It is the same choice as selecting all its
children, so it obeys step 3's limits; within them it is offered as
*All of Preparatory Prayers · 16 parts*.

**Server.**
- The tiers come from the index schema (`/api/v2/raw/index/{title}`), one
  request per book, cached like the shape data. Each leaf's ref is the
  matching `/api/shape` title, paired by position. If the two lists differ in
  length, the tiers are not trusted and today's flat list is shown.
- Default nodes (`default: true`) take no tier of their own.
- A typed or searched heading (`Siddur Ashkenaz, Weekday, Shacharit,
  Preparatory Prayers`) opens the contents at that tier, instead of the
  *no text of its own* notice.

## Step 3: Select multiple

**What the reader sees.** A **Select multiple** checkbox above any contents
list. Ticked, a click adds or removes an entry (the translation list's
pattern: Shift-click a run, the order is the list's), the button reads
**Open 3 sections**, and the preview becomes a summary:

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

**Editions.** Several sections take one translation and one source edition.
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
several sections is not available in Slides yet*, the checkbox hidden by
`slides/sidebar-overlay.html`.

**Session Library.** Each inserted source is recorded in Recent as itself.
A pin is for one section; with several selected, the pin button is hidden.

**No new preference.** The checkbox is per session and starts unticked, so
no schema bump.

## Order, and what each step touches

| Step | Server | Sidebar | Tests | Docs |
| --- | --- | --- | --- | --- |
| 0 | `text-processing.gs` | — | `aligned-rows`, `sefaria-v3` (captured payloads) | CHANGELOG |
| 1 | `sefaria-fetch.gs`, Link Texts and Insert from Selection callers | `search-controller` contents list | `sefaria-v3`, `non-insertable-results`, `linker-insert-replace`, `selection-workflows`, a new `section-contents` | hard rule 9 (CLAUDE.md/AGENTS.md), API doc, regression log, Help *Texts*, CHANGELOG, live checklist |
| 2 | `sefaria-fetch.gs` (schema tiers) | tiers and path line | new `book-tiers` with a captured Siddur Ashkenaz schema and shape | Help, CHANGELOG |
| 3 | `insertion.gs` (`insertReferences`), RPC surfaces | checkbox, summary preview | new `multi-section-insert`, `rpc-surface`, `rpc-surface-slides`, `slides-sidebar`, `session-pins` | Help, CHANGELOG, Slides Help *Not in Slides yet*, `slides-user-guide.md` |

Every step: `npm test` green, `node tools/sync-core.js` (the fetch code and
sidebar are shared with Slides), both QC scripts, the affected
`tools/check-sefaria-v3.js` cases, and new live cases for a commentary
amud, a commentary chapter and a siddur heading.

## Questions for the owner

1. **The limit.** 150 segments and 60,000 characters as a starting point,
   tuned in a live document? Rashi on a long chapter will exceed it and
   would need verses chosen.
2. **Outside the sidebar.** Should Link Texts and Insert from Selection
   insert the whole amud for "Tosafot Berakhot 2a" (proposed), or keep
   today's first comment, or always ask?
3. **Tier labels.** English with Hebrew beside it (proposed), or follow the
   interface's language only?
4. **A heading opened whole** (step 2), up to 20 parts: one source per part
   (proposed), or one source with a sub-heading per part?

## Live checks before release

None of this can be proven outside Google Docs: time to insert a 79-row
table, the 20-source insert within Apps Script's limits, the sidebar's list
height with 29 entries, and the Slides sidebar with the checkbox hidden.
They go into the live test checklist of the build that ships each step.
