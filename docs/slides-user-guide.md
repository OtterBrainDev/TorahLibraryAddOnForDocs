# Using Sefaria for Google Slides

*Sefaria for Google Slides* puts texts from Sefaria's library on your slides:
a title linked to Sefaria, the text, and, if you want them, a translation, a
transliteration and the editions' credits.

**Version 0.1: an early version.** It inserts one source at a time, as
paragraphs in a text box. It has been built and tested against stand-ins for
Google Slides and has not yet been checked in a real presentation, so expect
rough edges; [`slides-addon.md`](slides-addon.md) lists what still has to be
looked at. It is not on the Google Workspace Marketplace: to try it, install
it as a test deployment ([README, *Try the Slides add-on*](../README.md#try-the-slides-add-on)).

The add-on's **Help** (in its menu, and the *Help* link at the foot of the
sidebar) says the same as this page, more briefly.

## Opening it

In a presentation, **Extensions → Sefaria for Google Slides**:

| Menu item | What it opens |
| --- | --- |
| **Texts** | The sidebar: search, preview and insert a source. |
| **Preferences** | Where a source goes when nothing is selected, and when to warn before a long insert. |
| **Help** | What the add-on does, in short. |

The first time, Google asks you to allow the add-on. It asks for four things:
this presentation only (not your other files), its sidebar and dialogs, a
connection to Sefaria, and a place to keep its settings. It does not ask for
your Google Docs or your email address.

## Insert a source

1. Open **Texts**.
2. Search for a reference (`Genesis 1:1-5`, `Berakhot 2a`, `שמות כ:א`), a book
   title or words from the text.
3. Click a result to preview it, and choose the edition and translation you
   want. Clicking a result only previews it. A book, or a commentary's
   chapter or amud (`Rashi on Genesis 1`), shows its contents first: choose a
   chapter, a verse, or the whole chapter, then **Open section**. A long whole
   chapter is added only once you tick **Insert all**. A book with named
   parts (`Siddur Ashkenaz`) shows one tier at a time; the path line above
   the list (*Siddur Ashkenaz › Weekday*) goes back up.
4. Click in the slide where the source should go, or select a text box, or
   select nothing (see [Where a source goes](#where-a-source-goes)).
5. Click **Add Source**.

The sidebar is the same one the Google Docs add-on has, showing only what
works in Slides: the Texts tab, **Add Source**, **Insertion Options**,
Preferences and Help.

## Where a source goes

| What is selected | Where the source goes |
| --- | --- |
| Your cursor is in text, or text is selected (in a text box, a shape or a table cell) | After the paragraph the selection ends in, in the same box. On an empty line the source takes that line. |
| A text box, a shape with text, a placeholder or a table cell | At the end of its text. |
| Nothing like that | A new text box that fills the current slide, less 0.1 inch on each side; or, if Preferences says so, a new blank slide after the current one, with that text box. |

A source can't be inserted while a layout or a master is open: go back to the
slides first.

## What a source looks like

One text box holds the whole source, as paragraphs:

1. the title, linked to the passage on Sefaria;
2. the Hebrew, set right to left;
3. its transliteration, if you turned one on;
4. the translation;
5. the editions' credits and the citation, if they are on.

With *Source* or *Translation* only, the other is left out. Text in a box the
add-on made for the source is 14 pt unless Insertion Options sets a size.
With **Match the document**, the font and size are those of the text where
the source goes.

Some fonts have no cantillation marks. Where a font lacks a mark, that mark
alone is set in Noto Serif Hebrew or Noto Sans Hebrew, so nothing goes
missing.

## Long sources

A slide holds much less than a page. Before inserting a source that is likely
to run past the bottom of the place it is going, the add-on asks first. The
dialog gives the number of characters, an estimate of the lines, and how much
of the height they would take:

- **Insert anyway** inserts it as it is.
- **Cancel** inserts nothing. The presentation is as it was: no slide or text
  box is made before you answer.

A long source is never split across slides. Text that does not fit runs past
the bottom of its box; make the box larger, the text smaller, or insert a
shorter passage.

**When it asks** is set in **Preferences → Warn before long inserts**, from
200 to 4,000 characters in steps of 50; it starts at 1,000. The number means
characters of running text in Noto Sans Hebrew 14 pt in a text box the size
of a whole slide; the add-on scales it to the font, size and box you are
actually using. At 1,000 it asks when a source would fill about 45% of its
box. Vowel points and cantillation marks are not counted. It is an estimate
from the fonts' measurements, so what really fits can differ a little.

Line numbers put each verse on a line of its own, so a few numbered verses can
reach the warning sooner than their length suggests.

## Insertion Options

**Insertion Options**, at the foot of the sidebar, chooses:

- what to insert: the source, its translation, or both;
- Hebrew vowels, cantillation and punctuation; the translation's punctuation;
- line numbers;
- transliteration and its style;
- whether each title links to Sefaria;
- the fonts of the titles and the text;
- the citation.

Changes there apply to this sidebar session. **Save as defaults** keeps them
for next time.

Side-by-side columns, *Line by line* and the transliteration's column are not
offered: in Slides, a source is stacked in one text box.

The Slides add-on keeps its settings apart from the Google Docs add-on's. A
font chosen in Docs is not chosen in Slides, and the other way round.

## Session Library

Every source you add is kept in the **Session Library**: the most recent
twelve, plus up to thirty you pin with 📌. Open it with 📜 at the foot of the
sidebar, or Ctrl/⌘ + Shift + L. In it you can:

- click a source to open it again in the sidebar, selected and ready to add;
- pin and unpin, search, filter by Pinned, Recent or a category, and sort;
- **Copy References** to copy every reference as plain text;
- **Clear Recent** (all but the pins) or **Reset Session** (everything). Both
  ask first, and removing a single source can be undone.

In Slides the Session Library lists texts only, as the sidebar has only Texts.
It is kept in this browser only, not on other computers or for collaborators.

## Preferences

Two settings:

- **Where a source goes**, when nothing is selected: a text box on the current
  slide (the default), or a new slide after it.
- **Warn before long inserts**: the slider described in
  [Long sources](#long-sources). The dialog says what the number means as you
  move it.

Everything else is set in the sidebar's Insertion Options.

## Not in Slides yet

- Voices (source sheets) and the Lexicon
- Several translations of one source at once
- Several sections at once (**Browse…** under a list of contents, and a
  siddur tier's *All of …*)
- Side-by-side tables and *Line by line*
- Link Texts, Transform Divine Names, Insert Source from Selection and
  Surprise Me
- Feedback from inside the add-on

## Privacy

The add-on can see only the presentation you use it in, and only while you
use it. Your searches and the references you choose are sent to Sefaria to
find and fetch the texts. Its settings are kept in your Google account.

The Session Library is kept in your browser. Its window can only be filled
through Google Apps Script, so opening it sends the list (each source's
reference, title, link and the search that found it) there to build the
window. When you close it, the list as you left it is put in Google's
per-user storage for this add-on until the sidebar collects it, normally
within seconds; it is then deleted, and if it is never collected it expires
within an hour.
Sefaria's [privacy policy](https://www.sefaria.org/privacy-policy) and
[terms](https://www.sefaria.org/terms) apply.

## If something goes wrong

- **Nothing happens on Add Source.** Check that a slide, not a layout or
  master, is open. The sidebar says why an insert was refused.
- **The source went somewhere unexpected.** The selection decides: click
  inside the text where it should go, or click an empty part of the slide to
  get a new text box.
- **The text runs off the slide.** See [Long sources](#long-sources). Lower the
  warning in Preferences to be asked sooner.
- **Hebrew looks wrong** (direction, verse numbers, marks): this is one of the
  things not yet checked in real Slides. Note the font, the reference and what
  you saw.

Report what you find to the people who gave you the add-on. In this
repository, add it to [*Live checks still pending*](slides-addon.md#live-checks-still-pending).
