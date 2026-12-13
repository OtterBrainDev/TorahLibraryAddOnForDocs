# Walkthrough narration and GIFs

Narration scripts for a narrated screen recording of every tab of the
walkthrough Google Doc, *Sefaria for Google Docs 2.0 interactive preview*.
There is also a GIF checklist that Claude follows to record short silent
GIFs for the walkthrough itself.

The scripts are yours: you record your voice over the screen. The checklist
is Claude's: it records GIFs in Chrome and places them beside the steps they
show.

## What's here

| File | Walkthrough tabs | About |
| --- | --- | --- |
| `01-start-here.md` | How to use, Need Help? | 2 min |
| `02-from-1.0-to-2.0.md` | Sefaria for GDocs 1.0, Areas for Improvement, Bug Fixes in 2.0 | 6 min |
| `03-core-workflow.md` | 2.0 Updated Use, Basic Insertion, Linking Sources, Divine Name Transformation | 9 min |
| `04-new-features-and-preferences.md` | New Features (Session Library, keyboard), First Time Launch, Preferences and its eight tabs | 22 min |
| `05-document-workflows.md` | Insert from Selection, Quick Actions | 5 min |
| `06-custom-insertions.md` | Custom Insertions and its six tabs | 20 min |
| `07-tables-of-contents.md` | Tables of Contents, Commentaries, Prayer Books, Several Sections (and Talmud's comparison table) | 9 min |
| `08-voices-and-lexicon.md` | Voices and its three tabs, Lexicon and its two | 13 min |
| `gif-checklist.md` | Every tab: 61 GIFs, the plan Claude follows | — |

That's about 85 minutes of narration in all. Each tab is its own clip, and
most clips are split into scenes of a minute or less, so you can record in
short sittings and redo a single scene.

## How a script reads

- **Do** is what happens on screen. A **bold** word is a label exactly as the
  add-on shows it; an *italic* word is what you type.
- **Say** is the voice-over, written to be spoken: short sentences, no
  jargon. Change the wording to suit your voice, but not the facts.
- **Before** and **After** set up and undo what a tab needs beyond the
  baseline. Every file ends with **After recording**.
- If the screen differs from the script (a count, a label, a list), say what
  is on screen, and note the difference along with the tab. The walkthrough
  tab and the script both need the same fix.

## Before your first recording

1. **Make a recording copy.** In the walkthrough, File → Make a copy. Check
   that its script has the current features: in the sidebar, search *Tosafot
   on Berakhot 2a*. A list starting *Whole amud · 5 comments* means it does.
   A single comment means it doesn't: ask for a current copy.
2. **Add a blank tab named Scratch** at the end of the copy. Every insert goes
   there, so the walkthrough tabs stay clean.
3. **Export your settings** (Preferences → Details → ⇅ Import/Export, with
   the shared search, linking, menu and sidebar settings ticked). Several
   clips change settings. With this file you can put everything back.
4. **Set the baseline** every clip starts from, in Preferences, and save:
   - Interface **Everything**; translation language **English**.
   - Display **Both**, Arrangement **Hebrew right**, **Line numbers** on,
     **Line by line** off, **Transliteration** off.
   - **Voices** and **Lexicon** on (Preferences → Sidebar).
   - Sidebar → Searching: **Search as you type** on, **Wait before
     searching** **0.8 seconds (recommended)**. With a longer wait, or the
     switch off, the typed searches in the scripts wait or don't run.
   - Linking: **Show a summary, and ask about ambiguous citations**.
   - Divine Name Mappings: **יהוה → יי**, applied on insertion.
   - Several sections at once: **The one with the most sections first**.
5. **Do a dry run** of the scripts you're about to record, without
   recording. Sefaria's answers are remembered after the first look, so the
   recorded take runs faster. Note the source sheet you'll use for Voices
   (one with Hebrew and English, from a *creation* search), and which "if
   available" editions are offered.
6. **Set up the screen:** browser zoom about 125% so the sidebar is readable,
   notifications off, other browser tabs closed.

## While recording

- Blur or crop the account email and picture wherever they show, and in
  particular the authorization screens in `01-start-here.md`.
- Use only the sample text the scripts give for linking and Insert from
  Selection. That text is sent to Sefaria.
- Never run **Unlink Sources** in the recording copy. It reaches every tab of
  a document. `05-document-workflows.md` uses a separate document for it.
- Do a clip's **After** before starting the next clip.

## Suggested order

Record 01 to 08 in order. That's also the walkthrough's order, so a viewer
can follow along. If time is short, these clips cover the core: Basic
Insertion, Linking Sources and Divine Name Transformation (03), Insert from
Selection (05), Custom Insertions and Line by Line (06), Commentaries (07),
and Voices and Lexicon (08).

## The GIFs

`gif-checklist.md` is written for Claude in a session that can drive Chrome
(Claude in Chrome, from the Claude desktop app). To start one, open that
session and ask it to follow the checklist, giving it your recording copy's
URL. You authorize the script yourself. Claude never clicks through Google's
account or permission screens.

Getting the GIFs into the walkthrough needs one choice from you. You can drag
each file in at the place the checklist names. Or Claude can try the
browser's image upload. Or you can share the files by link for the time it
takes Claude to insert them. The checklist explains each option.
