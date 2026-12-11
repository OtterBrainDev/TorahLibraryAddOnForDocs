# Edition survey: inline commentary and notes across Sefaria

Taken 2026-12-06 with `tools/edition-survey/`. The data is in
[`edition-survey/editions.csv`](edition-survey/editions.csv) (one row per
edition and language) and [`edition-survey/works.csv`](edition-survey/works.csv)
(one row per work: what was sampled, and what could not be). This page says
how it was taken, what the add-on covers because of it, and what it does not.

The question it answers: for which editions can the sidebar's **Commentary**
and **Notes** choices do something, and can that be told from the text alone?
For Notes, yes, almost everywhere: Sefaria marks a note the same way in every
edition. For Commentary, no: nothing marks inline commentary as such, and bold
and brackets mean different things in different editions. So Commentary works
only through a list of editions read by hand (hard rule 10 in `CLAUDE.md`).

## Method

- **Works.** Every work in Sefaria's table of contents (`/api/index`) that is
  not a commentary, plus those whose dependence is Midrash or Targum:
  1,148 works. A commentary's convention is its base text's, and commentaries
  outnumber base texts many times over; they were not surveyed.
- **Sections.** For each work, its first and last section, from `/api/ref`
  (`first_available_section_ref`, `last_subref`): two sections, or one for a
  one-section work.
- **Editions.** Every edition of each section in every language family,
  fetched as the add-on fetches for availability (`/api/v3/texts` with
  `version=<family>|all` per family, `fill_in_missing_segments=0`,
  `return_format=default`), the families taken from
  `/api/texts/versions/<title>`.
- **What is counted, per edition** (`survey.py`'s `passage`): marked notes
  read by the add-on's own rule (`<sup class="footnote-marker">` followed by
  `<i class="footnote">`, or a bare `<sup>` beside one), notes that never
  close, every other superscript by class and content, `[n]` / `(n)` marks in
  the text, letters in bold and in plain text, passages mixing the two,
  bracketed words, and unbalanced brackets.
- **Hand review.** An English edition whose passages mix bold and plain text
  in at least 3 passages and 15% of those sampled was read by hand, and so was
  any edition with many bracketed words. Each candidate was then read across
  its whole work before it was registered (the figures are in
  [`sefaria-api-migration.md`](sefaria-api-migration.md) §C, *The 2026-12-06
  corpus survey*). The verdicts are in `tools/edition-survey/reviewed.json`.

To take it again (about an hour, a few requests a second):

```bash
python3 -I tools/edition-survey/survey.py /tmp/survey.jsonl
python3 -I tools/edition-survey/summarize.py /tmp/survey.jsonl
```

`survey.py` resumes where it stopped. `summarize.py` rewrites the two CSV files
and prints the totals quoted below.

## Totals

| | |
| --- | --- |
| Works | 1,148: 1,144 sampled. Four had no section to fetch; five more lost one of their two sections to a 404 |
| Editions | 1,142, in 22 languages: 332 English, 689 Hebrew, 121 in other languages |
| Passages read | 111,807 (34,363 English) |
| Marked notes | 35,805, in 160 editions (21,314 in 81 English editions) |
| Work × edition pairs | 4,923 listed by Sefaria; 3,975 had text in a sampled section |

## Commentary: what is covered

**Registered** (`SOURCE_COMMENTARY_EDITIONS_` in `server/source-text.gs`; Help
→ *Which editions support Commentary?* lists the same):

| Convention | Editions |
| --- | --- |
| Bold text translated, plain explanation | William Davidson (Bavli and Mishnah), Kehot Chumash, Atlas's Malbim-based Ruth, Esther and Song of Songs, The Sefaria Sulam |
| Brackets hold commentary | Silverstein's Rashi chumash, Rashi Ketuvim, and Mishnah with Bartenura |

**Read and left out**, each for the reason in `reviewed.json`. Two kinds:

- *The same convention, not settled:* Atlas's Jonah and Carte's Lamentations
  are marked Unpublished, with no license, and are not locked. They may still
  change. Metsudah Chumash with Onkelos puts Onkelos's rendering in bold
  inside brackets: leaving out a parallel Targum is not leaving out
  commentary.
- *Bold or brackets that are not commentary:* headings, lemmas, labels
  ("MISHNAH:"), names in bold, words the translator supplied in brackets.
  This is most of what the thresholds catch, and the reason no general rule
  is possible: Silverstein's brackets are Rashi's words in his chumash and the
  translator's own in his Chofetz Chaim.

**Not covered:**

- **Editions in languages other than English** (483 editions with mixed
  bold or brackets, 436 of them Hebrew). Commentary profiles are English-only, and Commentary never filters the Hebrew. A
  French, German or other translation with a convention of its own would
  need the same hand reading; none was done.
- **Commentaries.** Only base texts, Midrash and Targum were surveyed. A
  commentary (Rashi, Tosafot, Steinsaltz on a tractate) is a text of its own,
  not inline commentary, and no profile can match one: each matches only its
  base work's own categories, which a commentary, filed under *Rishonim on
  Talmud* and the like, never has (see `docs/sefaria-api-migration.md`).
- **Sections between the first and the last.** An edition whose convention
  starts later, or that has text only in the middle of a work, was not seen:
  948 work × edition pairs listed by Sefaria had no text in either
  sampled section.
- **Editions under the thresholds.** An English edition that mixed bold
  and plain words in fewer than 3 of its sampled passages, or fewer than
  15% of them, was not read by hand.

## Notes: what is covered

Notes needs no list of editions. A note is Sefaria's own markup, the same in
every edition, and `processSourceText_` reads it wherever it appears. In the
survey, 151 editions have marked notes and nothing unusual about them.

What the survey found besides:

- **A note span's end mark.** *Tanakh: The Holy Scriptures, published by JPS*
  (JPS 1985) marks the passage a note explains: its letter before the first
  word, and `<sup class="endFootnote">-a</sup>` after the last (166 such
  marks). With Omit or Inline the "-a" was left behind. It now goes with its
  note; Separate keeps it beside the note's label, as JPS prints it. This is
  the only edition that uses it.
- **Footnote markers with no note.** 89 markers in 8
  editions are not followed by a note. Read in Guggenheimer's Yerushalmi and
  Goldschmidt's German Talmud, they are fractions (`<sup class="footnote-marker">1</sup>/<sub>192</sub>`)
  and ordinals ("14<sup>th</sup>") that carry the class by mistake. The add-on
  keeps them as superscripts in every Notes mode, which is right for these.
- **Notes that never close.** Two, in two editions. The
  words are kept, in italics, under every Notes choice.
- **Other superscripts.** Superscripts with another class, or with longer
  text, are ordinary superscripts and inserted as such.

**Not covered: notes Sefaria does not mark.** 31 editions (26 English)
have note-like marks the add-on cannot tell from text: a plain `<sup>1</sup>`, or `[1]` / `(1)` in the words. Many `(1)`
are numbered lists rather than notes; but where they are notes, there is
no note text to place or omit, so every Notes choice leaves them as they are. They are listed in
`editions.csv` as *possible unmarked notes (check)*.

## What this means in the sidebar

The sidebar shows **Commentary** only for an edition in the table (for
several sections at once, only when one of their translations is), and
**Notes** only when the text shown has marked notes (both hidden while their
choice is kept; Preferences always shows them). The survey is why those two
tests are enough: the first is a list read by hand, the second is markup
Sefaria uses consistently.

## Updating

After a new survey, `summarize.py` marks an English edition *unreviewed* when
it crosses the thresholds and is in neither the registered table nor
`reviewed.json`. Read it, and either add a verdict to `reviewed.json` or
register it as `sefaria-api-migration.md` §C describes.
