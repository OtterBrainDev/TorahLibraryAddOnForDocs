# The Slides add-on

A second add-on in this repository, for Google Slides, under
`apps-script-slides/`. It is a separate Apps Script project with its own
manifest, scopes and stored preferences. It shares the Docs add-on's Docs-free
code as generated copies.

**State: started, never run in Google Slides.** Everything below is built and
tested against stand-ins for `SlidesApp` (`test/helpers/slides-app.js`). Nothing
has been pushed to Apps Script and nothing has been seen in a real
presentation. [Live checks still pending](#live-checks-still-pending) lists what
has to be looked at before any of it is called working.

**Version: 0.1.** It moves to 1.0 when the owner decides the add-on is
ready. [The path to 1.0](#the-path-to-10) proposes an order
for getting there.

**For users:** [*Using Sefaria for Google Slides*](slides-user-guide.md), and
the add-on's own Help (`slides/help-modal.html`). **To install it** as a test
deployment: [README, *Try the Slides add-on*](../README.md#try-the-slides-add-on). [`docs/VERSION-slides.json`](VERSION-slides.json) holds
it; `docs/VERSION.json` is the Docs add-on's and does not describe this one.

## What is built

| Phase | What | State |
| --- | --- | --- |
| 0 | `tools/font-metrics/`: advance and line height of every picker font | Built |
| 1 | The project, the shared core, QC on both roots, the deploy job, the RPC surface | Built |
| 2 | Texts sidebar; insert one source; the overflow warning; two preferences; Help | Built against the fakes |
| 3 | Tables: side-by-side columns and Line by line | Arithmetic only (below) |
| 4 | Link Texts and Transform Divine Names | Not started (below) |
| 6 (early) | The Session Library, for Texts' entries | Built against the fakes ([below](#the-session-library)) |
| later | Voices, Lexicon, several translations at once, Feedback | Not started |

## How the two add-ons share code

Apps Script has no module loader, and a script project is one flat set of
files. So the shared files exist twice, and a tool and a test keep the copies
identical.

- `tools/core-manifest.json` lists the shared files: server code with no
  `DocumentApp` call, and the sidebar with every partial it includes.
- `node tools/sync-core.js` copies each one from `apps-script/` to the same
  path under `apps-script-slides/core/`, under a one-line header that says
  "generated: edit `apps-script/...` instead". `--check` writes nothing and
  exits 1 on any difference.
- `test/ui/slides-core-sync.test.js` fails when a copy differs, when a listed
  file was never copied, or when `core/` holds a file the manifest does not
  list.

**Edit a shared file in `apps-script/`, then run `node tools/sync-core.js`.
Never edit `core/`.**

A file that mixes Docs calls with pure logic is split in `apps-script/` first,
in its own commit, with the Docs tests green. That has been done three times:
`server/insertion-content.gs` (what an insert says) out of `insertion.gs`,
`server/hebrew-fonts-docs.gs` (the calls that touch the document) out of
`hebrew-fonts.gs`, the small `resolveInsertLanguage_` and
`hebrewAutoScaledSize_`, and `server/session-library.gs` (the Session Library
dialog's page and hand-off) out of `menu.gs`.

### What the shared code asks its host

The shared files name a few functions only a host can answer.
`apps-script-slides/server/slides-host.gs` answers them for Slides:

| Function | What Slides answers |
| --- | --- |
| `resolveIncludePath_(name)` | `core/<name>` for a shared partial, `slides/<name>` for its own pages. `include()` in `server/utils.gs` asks it; the Docs add-on defines none. |
| `readSurroundingTextStyle_()` | The font and size at the cursor or at the end of the selected element; null when the insert will make a new box. |
| `applyMatchedHebrewScale_(role, surrounding)` | Auto-Scale Hebrew, without the Docs fallback to the document's Normal style. |
| `getInsertionPointFont()` | The same font and size, for the sidebar's preview. |
| `getUiMode_()`, `normalizeUiMode_()` | `full`: one interface for now. |
| `rebuildMenuQuietly_()` | Rebuilds the Slides menu. |
| `getSidebarBootstrapData(mode, sessionId)` | The Docs add-on's shape; the mode is always Texts. |

`test/ui/slides-project.test.js` finds every Docs add-on function the Slides
project names and does not define. Each must be defined, or listed there with
the reason its line is not reached. Three are listed today, all guarded or
behind a feature Slides does not have.

### The sidebar

The sidebar is the Docs add-on's `sidebar.html`, unchanged, opened from
`core/`. `openSlidesSidebar_` adds `slides/sidebar-overlay.html` at the end of
the page. The overlay hides, with CSS only, what is not built for Slides: the
Voices and Lexicon tabs, the Quick Actions button,
Feedback (it opens the Docs add-on's form), and three insertion options that
need a table (Arrangement, Line by line, the transliteration's Position). It
also keeps the translation list to one choice, and the Session Library to
Texts' entries ([below](#the-session-library)).

The sidebar's Help link stays: in Slides, `openHelpModal` opens Slides' own
Help (`slides/help-modal.html`), as the menu's **Help** does. The Docs add-on's
Help describes Docs and is not shared. The Slides Help is static text; the
version and the slider's range come from the server, and
`test/ui/slides-sidebar.test.js` holds what it says about the menu, the
targets, the warning and the missing features to the code.

Every server call the sidebar can make exists in the Slides project
(`docs/rpc-surface-slides.json`). A feature that is not built answers "… is
not available in Slides yet." instead of failing as a missing function.

Arrangement is stored as Stacked in the Slides project's own preferences, so
the preview shows what an insert writes.

### The Session Library

The Docs add-on's Session Library, shared whole: the sidebar's list and its
📜 button (`sidebar/js/session-library`), the dialog
(`session-library-modal.html`) and the dialog's page and hand-off back to the
sidebar (`server/session-library.gs`), all in `core/`. Only
`sessionLibraryPopup` is Slides' own (`server/slides-host.gs`): it shows the
shared page in a Slides dialog.

It lists Texts' entries only, as Texts is the one tab. The shared library asks
`sessionLibraryShowsEntry(item)` which entries to show; the Docs add-on's
answers yes to every one, the overlay's yes to an entry whose `mode` is
`text` or missing (entries from before modes were stored are texts). An entry
it does not show is set aside as it was stored: never shown, counted, sent to
the dialog, changed or removed, and written back after the shown ones on every
save, so Clear Recent or Reset Session in Slides cannot remove a source sheet
or word. Whether the Slides sidebar's browser storage can hold any such entry
is not known (check 17); if it is separate from the Docs add-on's, there are
none.

A source added after the length warning's **Insert anyway** is recorded
too, once the server says it went in ([the overflow
warning](#the-overflow-warning), step 3).

## Placement

`server/slides-target.gs`.

1. **Text is selected, or the cursor is in text:** after the paragraph that
   holds the end of the selection, in that shape or table cell. On an empty
   line the source takes the line.
2. **A text-capable element is selected** (text box, shape with text,
   placeholder, table cell): at the end of its text.
3. **Otherwise** the preference `slides_insert_target`:
   - `current_slide` (default): a new text box on the current slide.
   - `new_slide`: a Blank-layout slide after the current one, with a new box.

   A new box fills the page less 0.1 in on each side.

Finding the place reads the selection and changes nothing. The slide and the
box are made only after the overflow warning is answered, so Cancel leaves the
presentation as it was. With a layout or master in view the insert is refused.

A source is paragraphs in one text box: a linked title, the text, the
transliteration under the Hebrew, the edition credits and the citation. Both
languages are always stacked, the Hebrew first. Hebrew paragraphs are set
right to left. The Hebrew marks a font lacks are set in Noto Serif or Sans
Hebrew, as in Docs. In a box made for the insert, text with no size of its
own is set at 14 pt.

## The overflow warning

`server/slides-capacity.gs`.

The preference `slides_insert_warning_chars` is a Preferences slider, 200 to
4000 in steps of 50, default 1000.

**Counting.** Visible characters are code points other than Unicode Mn, Me and
Cf, so vowel points, cantillation marks and bidi controls are not counted.
The count is of the text after processing: filters, notes, transliteration,
translations, credits.

**The reference.** The value is defined at Noto Sans Hebrew 14 pt in a
full-slide 16:9 box with 0.1 in insets (705.6 × 390.6 pt of text). The
advance and line height are the ones measured from the font file:

| | |
| --- | --- |
| Average advance | 0.4354 em |
| Line height (hhea) | 1.36 |
| Wrap factor | 0.95 |
| Characters a line | 705.6 / (0.4354 × 14) × 0.95 = 110.0 |
| Lines | floor(390.6 / (1.36 × 14)) = 20 |
| **Capacity** | **about 2,200** |

The advance is the measured one: the font file gives 0.4354 over Genesis
1:1–5 as Sefaria serves it (0.482 over the letters alone; the spaces bring it
down). A test fails if the font metrics table and
the reference part. They are written out separately on purpose: moving the
reference changes what every stored setting means.

**The rule.** The value becomes a share of a box, f = value / 2,200. The
insert warns when the content's estimated height is more than f times the
usable height of its target, using the target's real size and the font and
size in use. So 1,000 warns at 45% of a box (f = 0.455): in the reference box,
in the reference font, at 1,000 characters of running text.

**The estimate.** For each paragraph: characters a line = usable width /
(advance × size) × 0.95; lines = visible characters / that, rounded up, at
least one; height = lines × line height × size. Advances and line heights come
from the font files (`tools/font-metrics/`). A line break inside a paragraph (a
line per verse) starts a new line.

**The dialog.** `slides/overflow-warning.html`: the character count, the
estimated lines and the share of the height, the setting, and two buttons,
**Insert anyway** and **Cancel**. Nothing is split across slides.

A dialog cannot answer the call that opened it, so a long insert is in two
steps:

1. `insertReference` plans the source, sees it is long, keeps the plan in the
   user cache for ten minutes under a random token, opens the dialog, and
   answers the sidebar `{pending: true, pendingToken}` with a notice. Nothing
   is written and no box or slide is made. The sidebar shows the notice and
   does not record the source as inserted yet (`sidebar/js/footer-actions.html`;
   the Docs add-on never answers this way).
2. **Insert anyway** calls `confirmSlidesInsert(token)`, which finds the place
   again and writes the kept plan. **Cancel** calls `cancelSlidesInsert(token)`.
3. Meanwhile the sidebar asks `checkSlidesInsertOutcome(pendingToken)`
   (`watchPendingInsert`, in `slides/sidebar-overlay.html`): every two seconds
   for two minutes, then every five, for eleven minutes at most. The answer
   is "not yet" while the plan waits or is being written; "inserted", once,
   after Insert anyway has written it (the sidebar then records it in the
   Session Library, as any insert); "gone" after Cancel, a failed write or
   ten minutes. Insert anyway marks the token "writing" before it takes the
   plan, so there is no moment when a source on its way reads as gone. Three
   failed asks in a row stop it, and the sidebar says the source may not be
   in the Session Library.

The plan is used once: a second Insert anyway, an expired plan or an unknown
token is refused with a sentence. What is kept is the planned text and its
styles, not the payload the sidebar sent, in parts under the cache's 100 KB
value limit.

Two things follow from the rule and are worth knowing:

- **The warning measures height, not characters.** With Line numbers on, each
  verse is a line of its own. Three verses with transliteration, both titles
  and both credits are thirteen lines, over half a full-slide box at 14 pt, so
  the default asks first at about 340 characters.
  `test/tests/slides-insert.test.js` pins it.
- **A new box is a little smaller than the reference box.** It has its own
  insets inside its 0.1 in margins, and whole lines are what is counted: nine
  lines pass 45% of its height, so there the default asks from about 860
  characters of running text in Noto Sans Hebrew 14 pt.

## Tables (Phase 3: design only)

Nothing inserts a table yet. The arithmetic is in `slides-capacity.gs` and
tested, so Phase 3 starts from agreed numbers.

A source set side by side is a table: a title row, then the text, one column
per language, and one for the transliteration when it has its own.

- **Column text width:** w = (W − (n + 1) × border) / n − 2 × cellPadH
- **Usable height:** the table's height less the title row and the cell's
  padding.
- **Column limit:** f × capacity(w, usable height)
- **Line by line:** a row per line of the source. Row height = the tallest
  cell's lines × line height + padding. Warn when the rows' sum is more than
  f × usable height.

At the reference, with a 1 pt border and 0.1 in padding:

| Columns | Text width | Characters a line | Lines | Limit at 1,000 |
| --- | --- | --- | --- | --- |
| 2 | 336.9 pt | 52.5 | 18 | about 430 a column |
| 3 | 219.5 pt | 34.2 | 18 | about 280 a column |

The limits are the same under either reference advance: a wider line holds
more characters and f is smaller by the same factor.

Still to decide for Phase 3: what a table's width is when it goes into an
existing slide beside other elements, and whether a selected table cell that
is too small for a table gets paragraphs or a refusal.

## Link Texts and Transform Divine Names (Phase 4: not started)

Both walk every text-capable element on every slide,
with the same matching logic as in Docs. The matching code is already in the
shared core or can be moved there the same way: `server/linker-prefilter.gs`
is shared; the classification in `server/document-actions.gs` is mixed with
Docs calls and has to be split first, in its own commit.

## Preferences

Both keys are declared in the shared `server/preferences.gs`, with a default
in `getDefaultPreferences()`, the migration `migrateToV36_` and schema 36
(hard rules 1 and 2). The Docs add-on reads neither and shows neither.

The two add-ons do not share stored preferences. Each script project has its
own `UserProperties`, so a font chosen in Docs is not chosen in Slides.

The Slides Preferences dialog (`slides/preferences.html`) holds only these two
settings. Everything else is set in the sidebar's Insertion Options, where
**Save as defaults** stores it. The Docs add-on's full Preferences dialog is
not ported.

## Project files

| Path | What |
| --- | --- |
| `apps-script-slides/appsscript.json` | Scopes: `presentations.currentonly`, `script.container.ui`, `script.external_request`, `script.storage`. No documents scope. |
| `apps-script-slides/.clasp.json` | A placeholder `scriptId`. Not a project. |
| `apps-script-slides/triggers.gs` | `onInstall`, `onOpen` |
| `apps-script-slides/server/slides-host.gs` | Menu, sidebar, Preferences, Help, host functions, "not yet" answers |
| `apps-script-slides/server/slides-target.gs` | Placement |
| `apps-script-slides/server/slides-plan.gs` | One source as paragraphs and styled stretches (pure) |
| `apps-script-slides/server/slides-insert.gs` | The warning and its kept plan, the writer, `insertReference`, `confirmSlidesInsert` |
| `apps-script-slides/server/slides-capacity.gs` | The capacity arithmetic (pure) |
| `apps-script-slides/server/font-metrics.gs`, `slides/font-metrics.html` | Generated by `tools/font-metrics/` |
| `apps-script-slides/slides/` | The sidebar overlay, the Preferences dialog, the length warning, Help |
| `docs/slides-user-guide.md` | The end-user guide; Help says the same, more briefly |
| `docs/VERSION-slides.json` | The Slides add-on's version |
| `apps-script-slides/core/` | Generated by `tools/sync-core.js`. Never edit. |

## Deploying

Nothing is deployed. The full steps, from a fresh checkout to the add-on's
menu in a presentation, are in the
[README, *Try the Slides add-on*](../README.md#try-the-slides-add-on). In
short:

1. Create an Apps Script project for it (not the Docs add-on's) and put its
   script ID in `apps-script-slides/.clasp.json` locally. Do not commit the ID.
2. `node tools/sync-core.js --check`
3. `bash pre_clasp_qc.sh apps-script-slides`
4. From `apps-script-slides/`: `npx --prefix ../tools/clasp clasp push -f`
5. Apps Script → Deploy → Test deployments → Editor Add-on, *Latest Code*,
   *Installed and enabled*, a presentation → Execute.

The deploy workflow has a job for it, keyed on the repository variable
`CLASP_SCRIPT_ID_SLIDES` and skipped until a repository sets it
([`tools/clasp/README.md`](../tools/clasp/README.md)).

## Live checks still pending

None of these has been done. Each is something the tests cannot show.

**Reading and listing checks:**

1. **Mixed Hebrew and English in one box.** A Both insert puts right-to-left
   and left-to-right paragraphs in one text box. Check each paragraph's
   direction and alignment, and that a linked Hebrew title with a Latin
   edition name in parentheses reads in the right order.
2. **Real line height against the estimate.** A 1,000-character passage
   should fill about half a slide in Noto Sans Hebrew 14 pt. Compare the lines
   Slides draws with the estimate for two or three fonts and sizes, with and
   without cantillation. Slides' line spacing may not be the font's hhea line
   height.
3. **Right-to-left paragraphs that start with a verse number.** A numbered
   Hebrew verse begins "(א) ". Check that the number sits at the right-hand
   start of the line and the parentheses face the right way.
4. **The Marketplace listing.** One listing for both hosts or two; whose name
   it is under; what the Slides manifest's `addOns.common.name` and logo
   should be. The manifest says "Sefaria for Google Slides" as a working name.

**What the code assumes about Slides and has not seen:**

5. A text box's inset is 0.1 in on each side. `SlidesApp` does not report it.
6. A new text box's default font, and whether 14 pt set by the insert is what
   is wanted. The estimate takes Arial for a box with no font of its own.
7. `insertText` at the index just before a paragraph's line break adds
   paragraphs after it, and a range read before an insert must be read again
   afterwards. The fakes enforce the second; the first is as documented.
8. `getSelection()` for a cursor in a text box, in a table cell, and with a
   placeholder selected: the selection types and ranges the code expects.
9. `setTextDirection` on a range covering several paragraphs sets them all.
10. `setLinkUrl` before the title's style: whether Slides' own link colour
    and underline survive a role with no colour of its own.
11. The borrowed cantillation marks: how a mark in Noto Hebrew sits on a
    letter in another font, in Slides' renderer.
12. A shape's `getWidth()` / `getHeight()` for a placeholder that inherits its
    size, and a table row's `getMinimumHeight()` as the height a cell can use.
13. The length warning: that a modal dialog opened from a sidebar call shows
    over the sidebar; that the selection (a cursor in a text box above all) is
    still the same when **Insert anyway** finds the place again; and how the
    sidebar's notice reads while the dialog is open.
14. The sidebar itself: that the shared page opens from `core/` with the
    overlay, at Slides' sidebar width, and that search, preview and the
    insertion options work.
15. `onOpen` and the add-on menu in a presentation, installed and as a test
    deployment.
16. Help: that it opens from the menu and from the sidebar's Help link, that
    520 × 560 shows it without a horizontal scroll bar, and that its links
    open in a new tab.
17. The Session Library: that 📜 and Ctrl/⌘ + Shift + L open the dialog over
    the sidebar, that Done brings its changes back and a clicked source opens
    in the sidebar, and that its list survives closing and reopening the
    sidebar. And whether the Slides sidebar's browser storage is its own or
    the Docs add-on's: pin a source in Docs, then open the Library in Slides
    (with Voices or Lexicon pins in Docs, they must not appear). And that a
    long source added with Insert anyway reaches Recent within a few seconds,
    and one cancelled does not.

## The path to 1.0

The owner decides when the add-on is 1.0 and what it must hold. A proposed
order: each stage removes the largest remaining unknown before more is built
on top of it.

**Stage 1: the first real run.** Push to a test project (the README's
[*Try the Slides add-on*](../README.md#try-the-slides-add-on)), install it as
a test deployment and work through checks 14, 15, 13, 16 and 17, then 5 to 12.
Write each result into [Live checks still pending](#live-checks-still-pending)
with the commit it was seen at, and fix what fails before anything else.
Everything built so far rests on assumptions about `SlidesApp` that only this
stage can confirm.

**Stage 2: the three reading checks.** Checks 1 to 3: mixed Hebrew
and English in one box, the real line height against the estimate, and
numbered right-to-left verses. If Slides' line spacing differs from the
fonts' hhea line height (check 2), the warning's arithmetic is corrected
here, before tables are built on it.

**Stage 3: what a listing needs.** A decision on check 4 (one
listing or two, whose name, the manifest's name and logo). Then the documents
a Marketplace review asks for, which today describe the Docs add-on only:
`docs/PRIVACY.md` (its scope table has no `presentations.currentonly`),
`docs/for-sefaria/marketplace-listing.md`, the store assets, and a live test
checklist for Slides. And a way to send feedback: the sidebar's Feedback link
is hidden because it opens the Docs add-on's form.

**Stage 4: tables** ([Phase 3](#tables-phase-3-design-only)). Side-by-side
columns and Line by line, from the agreed arithmetic, after the two open
questions there are answered.

**Stage 5: Link Texts and Transform Divine Names** ([Phase
4](#link-texts-and-transform-divine-names-phase-4-not-started)), starting with
the split of `server/document-actions.gs`.

**Stage 6: the rest of the sidebar.** Several translations at once, Voices
and the Lexicon, each removing its rule from `slides/sidebar-overlay.html`,
its line from Help's *Not in Slides yet* and from the user guide, and its
"not available in Slides yet" function. The Session Library came early, at
the owner's request, for Texts' entries; when Voices or the Lexicon arrives,
widen the overlay's `sessionLibraryShowsEntry` to its entries too.

Each stage updates Help and [the user guide](slides-user-guide.md) in the same
commit as the feature, and the stages before Stage 4 add no feature at all:
they make what is built trustworthy.

## Open questions for the owner

- **What 1.0 must hold.** Which stages of [the path](#the-path-to-10) come
  before it.
- **The Marketplace listing** (check 4).
- **Verdana** has no font file in Google Fonts and no metric-compatible
  stand-in; the estimate uses the defaults for it.
