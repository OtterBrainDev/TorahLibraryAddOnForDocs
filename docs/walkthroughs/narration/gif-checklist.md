# GIF checklist (for Claude)

A recording plan for short silent GIFs, one or more per tab of the walkthrough
Google Doc *Sefaria for Google Docs 2.0 interactive preview*
(`1C09Lf7RqP4IvbDe3S3l7MJP34Zg0gVo8UEHQRPOJ64Y`). It is written for a Claude
session that drives Chrome through the Claude in Chrome extension and has not
seen the conversation that produced it. Read all of it before the first
recording.

The person's narrated video is separate: see `README.md` and the scripts
`01`–`08` in this folder. These GIFs go into the walkthrough itself, beside
the steps they show.

## 0. Ground rules

- **Never touch Google account screens.** Do not click through an
  authorization prompt, an "unverified app" warning, a permissions list, the
  account menu, Share, or Drive sharing settings. If one appears, stop and ask
  the person: they authorize the script themselves.
- **Record in the recording copy, never in the master walkthrough.** The
  person makes a copy (File → Make a copy) whose attached script has the
  current features, and gives you its URL. GIFs are recorded there and placed
  in the master afterwards (section 3).
- **Inserts go into the copy's Scratch tab** (a blank tab the person adds at
  the end). Never insert into a walkthrough tab, even in the copy.
- **Two actions reach beyond the Scratch tab.** *Unlink Sources* removes
  Sefaria links from every tab of a document: run it only in a separate,
  disposable document (G32). *Transform Divine Names* and *Link Texts* act on
  the open tab's body when nothing is selected: always select the sample text
  in the Scratch tab first.
- **Type only the sample text given here.** Linking and Insert from Selection
  send the text to Sefaria.
- **Stop and ask** if the person's settings must change in a way this file
  doesn't describe, if a reset or import is needed, or if anything looks
  different from the **Check** line (log it in section 5 and carry on with
  the next GIF unless the difference blocks this one).
- **Leave settings as you found them.** Every GIF that changes a preference
  has a **Restore** line. Do them before the next GIF.

## 1. Setup (once per session)

1. Load the chrome-browser skill, then the Claude in Chrome tools.
2. Open the recording copy in a new tab. Window about 1440 × 900, browser zoom
   100%, Docs zoom *Fit*. Close other Chrome notifications and bubbles.
3. Check that the copy's script is current: open the sidebar (Extensions →
   Sefaria for Google Docs → Texts), search *Tosafot on Berakhot 2a*. A list
   starting *Whole amud · 5 comments* means current; a single comment means
   stop and tell the person.
4. Check the baseline in Preferences (⚙ in the sidebar):
   - Interface Everything; translation language English.
   - Display Both, Arrangement Hebrew right, Line numbers on, Line by line
     off, Transliteration off.
   - Voices and Lexicon on (Preferences → Sidebar).
   - Linking: *Show a summary, and ask about ambiguous citations*.
   - Divine Name Mappings: יהוה → יי, on insertion.
   - Several sections at once: *The one with the most sections first*.
   - Sidebar → Searching: *Search as you type* on, *Wait before searching*
     *0.8 seconds (recommended)*. With the switch off, press Enter after
     every search typed below.
   If any differs, ask the person before changing it.
5. Dry run: search each reference used below once without recording, so
   Sefaria's answers are cached and the GIFs don't show long waits.

**Start state S0**, used by most GIFs:
- the Scratch tab is open, with the cursor on an empty line at its end;
- the Texts sidebar is open with an empty search box;
- Insertion Options and Preferences are closed.

## 2. Recording each GIF

- One GIF per entry. Set up its **Start** state before you start recording.
- Record only the **Record** steps, at a steady pace: one screenshot after
  each step that changes the screen. Wait for *Searching Sefaria…*,
  *Updating preview…* and *Inserting into your document…* to finish before
  the next step, but don't record the wait.
- End on the **End frame** and hold it for two extra frames.
- Keep each GIF to about 15 seconds and at most about 10 steps. If it runs
  longer, split it and give the parts letters (G08a, G08b).
- Don't open the account menu, and keep the mouse off the profile picture.
- Export with the file name given. Exports land in the person's Downloads
  folder.
- After exporting, tick the row in section 4, then do the **Restore** line
  and the **Check** line.

## 3. Placing the GIFs in the master walkthrough

Each entry names its **Place**: the walkthrough tab and the paragraph the GIF
goes after. Add alt text "GIF: <entry title>" and a width of about 6 in.

The Google Docs connector can insert an image only from a public URL, so pick
one of these with the person (don't decide alone):
- **They drag each file in** at the place listed. This is the fastest and
  keeps the files private. Give them the list from section 4.
- **You use Insert → Image → Upload from computer in the browser.** This works
  only if you can operate the file picker. Try one; if the picker can't be
  driven, fall back to the first option.
- **They upload to Drive and share the files by link, and you insert them
  through the connector.** This makes the files public while it runs: only
  with their explicit OK, and they unshare afterwards.

Re-read the master tab before placing anything (the person may have edited
it). Confirm that each anchor paragraph still exists; if it doesn't, ask.

## 4. The GIFs

Priority **P1** = record first (the core of each tab). **P2** = when there is
time. Tabs with no GIF are listed so none is missed.

### 🧭 How to use (t.3n7njwdgmb9j)

**G01 · The add-on menu** · P1 · `G01-addon-menu.gif`
- Start: the recording copy, sidebar closed.
- Record: open **Extensions** → **Sefaria for Google Docs**; hover the submenu
  so its items show; close the menu with Esc.
- End frame: the submenu open.
- Place: after the bullet "Use the remaining tabs in this document as an
  interactive walkthrough…" list, at the end of section 3.
- Check: the menu's first item is *Texts* (or *Add Sources with Sefaria* when
  Voices and Lexicon are off), Preferences and Help are at the bottom.
- Don't record: File → Make a copy or the authorization dialogs (section 0).

### ❓ Need Help? (t.pje15nlc8a7v)

**G02 · Searching Help** · P1 · `G02-help-search.gif`
- Start: S0.
- Record: click **Help** at the bottom of the sidebar; type *notes* in the Help
  dialog's search box; open the first matching topic; close.
- End frame: the topic open.
- Place: after the bullets under "Open the built-in Help".

### 🕰️ Sefaria for GDocs 1.0 (t.149g20w1piby)

**G03 · The same passage in 2.0** · P2 · `G03-genesis-both-2-0.gif`
- Start: S0.
- Record: search *Genesis 1:1-2*; select the passage; open **📰 Insertion
  Options**, show Display **Both**, Arrangement **Hebrew right**, Line by line
  off; **Add Source**; scroll to the inserted table.
- End frame: the inserted table with its linked title and credit.
- Place: after the paragraph starting "Preview Genesis 1:1–2, choose Both…".
- Don't record: Re-run Setup Wizard's 1.0 option. It applies settings at once.

### 💡 Areas for Improvement (t.4pd1yt1pozop)

No GIF. The tab holds historical 1.0 examples.

### 🛠️ Bug Fixes in 2.0 (t.q1ucqxgm4k2i)

**G04 · Cursor inside a table** · P1 · `G04-cursor-in-table.gif`
- Start: S0, with a 1 × 2 table (Insert → Table) in the Scratch tab and the
  cursor in its first cell.
- Record: search *Genesis 1:1-2*; select it; **Add Source** (Hebrew right);
  scroll so both tables show.
- End frame: the new bilingual table directly below the first table, with a
  notice in the sidebar if one shows.
- Place: after the paragraph starting "Table targeting:".
- Check: the source is not nested inside the cell.

**G05 · Replacing selected text** · P2 · `G05-replace-selection.gif`
- Start: S0, with the line *replace this line* in the Scratch tab, selected.
- Record: search *Genesis 1:1*; select it; **Add Source**.
- End frame: the line replaced by the source.
- Place: after the paragraph starting "Selection: use a disposable line…".

### 🚀 2.0 Updated Use (t.0)

No GIF. The tab is an introduction.

### 📥 Basic Insertion (t.axspb7iwic5t)

**G06 · Search, preview, insert** · P1 · `G06-basic-insert.gif`
- Start: S0.
- Record: type *Genesis 1:1-2*; select the result; pause on the Preview;
  **Add Source**.
- End frame: the inserted passage.
- Place: after the paragraph starting "Expected result: The selected passage
  appears at the cursor…".

**G07 · Other ways to search** · P2 · `G07-search-paths.gif`
- Start: S0.
- Record: type *Genisis 1:1* and show **Close matches**; clear it; type *let
  there be light* and show the grouped results; clear it; type *Hil. Shabbat
  1:1* and show *Mishneh Torah, Sabbath 1:1* offered first.
- End frame: the Mishneh Torah result.
- Place: after the paragraph starting "Repeat the lookup using בראשית…".

**G08 · Table of contents, Prev and Next** · P2 · `G08-toc-prev-next.gif`
- Start: S0.
- Record: search *Genesis*; select **Table of contents**; choose **Chapter
  2**; **Open section**; click **Next**, then **Prev**.
- End frame: the Chapter 2 preview.
- Place: after the paragraph starting "Search Genesis, select its Table of
  contents result…".

### 🔗 Linking Sources (t.1stxxvmp3oyv)

**G09 · Link Texts with Sefaria** · P1 · `G09-link-texts.gif`
- Start: S0, with the line *Compare Genesis 1:1 with Berakhot 2a.* in the
  Scratch tab, selected.
- Record: in the sidebar, **🏃** → **🔗 → ס**; read the scope prompt and
  continue; in the review, keep both rows on **Link**, **Insert** off; Apply.
- End frame: both citations linked in the sentence.
- Place: after the paragraph starting "Expected result: Recognized references
  become hyperlinks…".
- Restore: Edit → Undo, or delete the line.

**G10 · Linking a title to the chosen translation** · P1 · `G10-title-link-translation.gif`
- Start: S0.
- Record: search *Genesis 1:1-2*; select it; in **Versions** choose a
  translation other than the default; **📰 Insertion Options** →
  **References and numbering** → **Link translation title** on; **Add
  Source**; hover the translation title's link.
- End frame: the link's URL shown, naming the edition.
- Place: after the second "Expected result:" paragraph ("the inserted title(s)
  link to the selected passage and edition…").
- Restore: Insertion Options → **Revert**.

**G11 · Review: Link, Insert and unmatched** · P2 · `G11-review-insert-unmatched.gif`
- Start: S0; Preferences → Linking → **Show every match for review**, saved.
  Sample, on four lines, selected: *Genesis 1:1* / *Compare Genesis 1:1 with
  Berakhot 2a.* / *Duplicate A: Genesis 2:1* / *Genesis 99:1*.
- Record: run Link Texts; tick **Insert** for the first row; open **📰
  Customize this insertion** and show it; open the unmatched-citations
  disclosure for *Genesis 99:1*; Apply.
- End frame: the first line replaced by its source; the others linked;
  *Genesis 99:1* plain.
- Place: after the paragraph starting "Compare Link only, Insert only…".
- Check: *Duplicate A:* stays plain text.
- Restore: Linking back to *Show a summary, and ask about ambiguous
  citations*; delete the sample.

### 🙏 Divine Name Transformation (t.fljx5a4culc3)

**G12 · Transform Divine Names** · P1 · `G12-transform-divine-names.gif`
- Start: S0. In the Scratch tab, insert Deuteronomy 6:4 in Hebrew with
  Preferences → Insertion → Divine Name Mappings → *Apply Divine-Name
  Replacements On Insertion* **off** (so יהוה stays), then select the
  inserted Hebrew.
- Record: **🏃** → **ה → ש**; pause on the confirmation (rules and scope);
  **Yes**; pause on the count.
- End frame: יי in place of יהוה, formatting kept.
- Place: after the paragraph starting "Expected result: Only complete matching
  names in the chosen scope change…".
- Restore: switch automatic replacement back on.

**G13 · Replacement on insertion** · P2 · `G13-divine-name-on-insert.gif`
- Start: S0, automatic replacement on.
- Record: search *Deuteronomy 6:4*; select it; zoom to the Hebrew in the
  Preview; **Add Source**.
- End frame: the inserted Hebrew with יי.
- Place: after the paragraph starting "In Preferences → Insertion → Divine
  Name Mappings, enable one rule…".

### ✨ New Features (t.injbnjybe2bx)

**G14 · Session Library** · P1 · `G14-session-library.gif`
- Start: S0, after inserting Genesis 1:1 once (so Recent has an entry).
- Record: search *Genesis 1:1*; **📌** beside the result; press Ctrl/⌘ +
  Shift + L; show **Pinned**, then **Recent**; click the pinned entry.
- End frame: the sidebar showing Genesis 1:1 again.
- Place: after the paragraph starting "Insert a Texts source (Genesis 1:1)…".
- Restore: unpin the entry (don't use Clear Recent or Reset Session).

**G15 · Keyboard** · P2 · `G15-keyboard.gif`
- Start: S0, focus in the document.
- Record: press **/**; type *Genesis 1:3*; ↓ to the result; Enter; Ctrl/⌘ +
  Enter.
- End frame: the inserted verse.
- Place: after the paragraph starting "Press / to focus search…".

### 👋 First Time Launch (t.9ag2zmhbh196)

**G16 · The Setup Wizard, without saving** · P1 · `G16-setup-wizard.gif`
- Start: S0.
- Record: Extensions → Sefaria for Google Docs → Help → **Re-run Setup
  Wizard**; **Keep Current Preferences**; show Step 1's choices; choose
  *Quoting sources in my writing*, Continue; show Step 2's live sample; close
  the wizard (**Skip for now** or ✕). Never choose *Reset to Add-on Defaults*
  or *I've used Sefaria for Google Docs 1.0*, and never click Finish.
- End frame: Step 2's sample.
- Place: after the paragraph starting "Expected result: the sidebar opens with
  the chosen interface…".
- Check: closing saved nothing (Preferences unchanged).

### ⚙️ Preferences (t.luaat2yj7x45)

**G17 · Preferences tour** · P1 · `G17-preferences-tour.gif`
- Start: S0.
- Record: **⚙**; switch **Interface** to Simple, then back to Everything;
  click through **Insertion**, **Sidebar**, **Menu Bar**, **Search**,
  **Linking**; close with **Close**.
- End frame: the Everything tab bar.
- Place: after the paragraph starting "Expected result: The selected document
  or reusable profile retains…".

**G18 · Trying a change before saving** · P2 · `G18-update-sidebar-preview.gif`
- Start: S0, with Genesis 1:1-3 previewed in the sidebar.
- Record: ⚙ → Insertion; change Notes or Vowels; **Update Sidebar Preview**;
  show the sidebar preview; Close without saving (discard).
- End frame: the updated sidebar preview.
- Place: after the paragraph starting "Open Texts and preview Genesis 1:1–3.".

### 👥 Profiles (t.nl19jmvlrgas)

**G19 · A new profile and a switch** · P1 · `G19-profiles.gif`
- Start: S0.
- Record: ⚙; **+ New profile**; name it *Beginner source sheets*; in
  Insertion set Vowels On, Stacked; save; switch back to the original profile
  in the list; then open the sidebar's **📰 Insertion Options** → **Profile**
  list.
- End frame: the sidebar's Profile list showing both profiles.
- Place: after the paragraph starting "Expected result: Each reusable profile
  keeps its own insertion settings…".
- Restore: switch to the original profile; delete *Beginner source sheets*
  (Details → trash) after any other GIF that needs it.

### ℹ️ Details (t.v9n7qnaaksom)

**G20 · Details, resets and Import/Export (looking only)** · P2 · `G20-details-import-export.gif`
- Start: ⚙ open.
- Record: **Details**; open **Reset options** and pause (don't apply any);
  close it; **⇅ Import/Export**; show the export view and the import view;
  close.
- End frame: the Import/Export dialog.
- Place: after the paragraph starting "Expected result: Settings can be saved
  or transferred…".
- Don't: export a file, import or reset.

### 📝 Insertion (t.11v6bf6ngd10)

**G21 · Title style and Notes** · P2 · `G21-insertion-prefs.gif`
- Start: S0, with Genesis 1:1 in THE JPS TANAKH: Gender-Sensitive Edition
  previewed (skip if not offered).
- Record: ⚙ → Insertion → Layout → Title style **Heading 2**; Notes
  **Inline**; **Update Sidebar Preview**; show the preview; Close without
  saving.
- End frame: the preview with the note inline.
- Place: after the paragraph starting "Select a test profile. In Layout set
  Title style to Heading 2…".

### 🔍 Searching (t.pfg8su4ls8sc)

**G62 · Search as you type** · P2 · `G62-search-as-you-type.gif`
- Start: S0, Preferences open on **Sidebar** (either interface).
- Record: scroll to **Searching**; open the **Wait before searching** menu so
  its four choices show; close it with *0.8 seconds (recommended)* still
  selected; switch **Search as you type** off (the wait disappears) and on
  again; close Preferences without saving; in **Texts**, type *Genesis 1:3*
  and stop typing.
- End frame: the results for Genesis 1:3, which appeared without Enter.
- Place: after the step starting "Under Translation Languages, untick a
  language…" (it ends "…only when you press Enter or click the search
  button.").
- Check: the menu lists 0.4, 0.8, 1.2 and 1.6 seconds. If Search as you type
  is off or the 0.8-second wait isn't selected at the start, the baseline
  differs: stop and ask.
- Numbered G62 because it was added after G01–G61; it is recorded and placed
  with the Searching GIFs.

**G22 · Hiding a corpus** · P2 · `G22-hide-corpus.gif`
- Start: S0.
- Record: search *let there be light*; ❌ on one corpus group; **⤦ Restore
  Corpus**.
- End frame: the group back in the list.
- Place: after the paragraph starting "In Everything, choose A א and a
  translation language…".

**G23 · Each tab keeps its results** · P2 · `G23-tabs-keep-results.gif`
- Start: S0.
- Record: type *shalom*; Enter; switch to **Voices**, then **Lexicon**, then
  back to **Texts**.
- End frame: Texts with its own results.
- Place: after the paragraph starting "Type shalom in Texts, press Enter…".

### 🧷 Linking (t.e7270r4fwb4)

**G24 · The Linking choices** · P2 · `G24-linking-prefs.gif`
- Start: ⚙ open.
- Record: **Linking**; pause on **After linking**'s three choices; pause on
  **Document scanning**; close without changes.
- End frame: Document scanning.
- Place: after the paragraph starting "Expected result: Unambiguous matches
  are linked or reviewed…".

### 🪟 Sidebar (t.kjr5vcyvsppq)

**G25 · Turning a tool off** · P2 · `G25-sidebar-voices-off.gif`
- Start: S0.
- Record: ⚙ → **Sidebar**; untick **Voices**; save; show the sidebar's tabs;
  ⚙ → Sidebar; tick **Voices**; save.
- End frame: the tabs with Voices back.
- Place: after the paragraph starting "Expected result: The sidebar exposes
  only the enabled tools…".
- Check: Voices is on again at the end.

### 📋 Menu Bar (t.i899kamycr4e)

**G26 · Reordering the menu** · P2 · `G26-menu-bar.gif`
- Start: ⚙ open.
- Record: **Menu Bar**; ↑ on one command; **Move to Quick Actions ▸** on
  another; save; open Extensions → Sefaria for Google Docs (reload the
  document first if the menu hasn't changed); show the result.
- End frame: the reordered menu.
- Place: after the paragraph starting "Expected result: The Extensions menu
  follows the chosen order…".
- Restore: Menu Bar → **Restore default menu**, save.

### 🧪 Experimental (t.r6e8hz21gcac)

**G27 · Surprise Me** · P2, only if the build shows 🧪 Experimental · `G27-surprise-me.gif`
- Start: S0. Ask the person before turning on Enable Experimental Features.
- Record: the sidebar's **🧪** tab; theme *shabbat*; one corpus; a small
  number; run.
- End frame: the inserted sources.
- Place: after the paragraph starting "Expected result: A random set of
  sources on the chosen theme…".
- Restore: turn Experimental off again.

### 🎯 Insert from Selection (t.ki3dcuhr0xq8)

**G28 · Insert from a selection** · P1 · `G28-insert-from-selection.gif`
- Start: S0, with *Genesis 1:1-2* and *Berakhot 2a* on two lines, both
  selected.
- Record: **🏃** → **Sel → ס**; pause on the review; Insert on for both
  rows; Apply.
- End frame: both lines replaced by their sources.
- Place: after the paragraph starting "Expected result: The selected
  references produce inserted source passages…".

**G29 · Nothing found: search the selection** · P2 · `G29-search-selected-text.gif`
- Start: S0, with *Genesis 99:1* on its own line, selected.
- Record: **Sel → ס**; **Search selected text in Texts**.
- End frame: the sidebar with the query in the search box.
- Place: after the paragraph starting "If no exact citation resolves…".

### ⚡ Quick Actions (t.vvnfzp9vcr73)

**G30 · The Quick Actions panel** · P2 · `G30-quick-actions.gif`
- Start: S0.
- Record: click **🏃**; hover each of **Sel → ס**, **ה → ש**, **🔗 → ס** so
  its tooltip shows; close the panel.
- End frame: the open panel.
- Place: after the paragraph starting "Expected result: Frequently used
  document actions are accessible…".

**G31 · Gematriya Count** · P2 · `G31-gematriya.gif`
- Start: S0, with *שלום* typed and selected.
- Record: Extensions → Sefaria for Google Docs → Quick Actions → **Gematriya
  Count** (ask before enabling it in Menu Bar if hidden).
- End frame: the total.
- Place: after the paragraph starting "Type שלום and select just that word.".
- Check: 376.

**G32 · Unlink Sources** · P2 · `G32-unlink-sources.gif`
- Start: **a separate, disposable document** the person names, with the
  add-on attached, one Sefaria link and one other link. Never the recording
  copy.
- Record: Unlink Sources; **decline**; show both links still there; Unlink
  Sources again; confirm.
- End frame: the Sefaria link gone, the other link kept.
- Place: after the paragraph starting "Create one Sefaria hyperlink and one
  unrelated hyperlink…".

### 🎨 Custom Insertions (t.acahkjhktioz)

**G33 · Insertion Options** · P1 · `G33-insertion-options.gif`
- Start: S0, with Genesis 1:1-2 previewed.
- Record: **📰 Insertion Options**; change **Arrangement** to Stacked; open
  and close **Text and notes**, **References and numbering**, **Fonts and
  appearance**, pausing on each summary; **Revert**.
- End frame: the summaries after Revert.
- Place: after the paragraph starting "Expected result: The passage is
  inserted with the chosen formatting.".

### 📜 Torah/Tanakh (t.bhz7sc6zyyxo)

**G34 · Vowels and cantillation** · P1 · `G34-vowels-cantillation.gif`
- Start: S0, with Genesis 1:1-3 previewed.
- Record: Insertion Options → **Text and notes**; Vowels **Off**, then
  **On**; Cantillation **Off**, then **Torah**, pausing on the Preview each
  time; **Add Source**.
- End frame: the inserted passage with vowels and cantillation.
- Place: after the paragraph starting "Expected result: A bilingual Torah
  passage appears…".

**G35 · Notes: Separate, Inline, Omit** · P2 · `G35-notes-modes.gif`
- Start: S0, with Genesis 1:1 in THE JPS TANAKH: Gender-Sensitive Edition
  previewed (skip if not offered).
- Record: Notes **Separate**, **Inline**, **Omit**, pausing on the Preview
  each time.
- End frame: Omit.
- Place: after the paragraph starting "For a notes comparison…".
- Restore: Notes back to Separate (or Revert).

### 📚 Talmud (t.4zam2lqsfp07)

**G36 · Commentary: Default and Drop** · P1 · `G36-talmud-commentary.gif`
- Start: S0.
- Record: search *Berakhot 2a*; select it; **Versions** → William Davidson
  Edition - English; Insertion Options → **Text and notes** → Commentary
  **Default**, then **Drop**, pausing on the Preview.
- End frame: Drop.
- Place: after the paragraph starting "Search Berakhot 2a and select William
  Davidson Edition - English…".
- Restore: Revert.

**G37 · Commentary text vs inline commentary** · P1 · `G37-commentary-text-vs-inline.gif`
- Start: S0.
- Record: Berakhot 2a, Davidson, **Text and notes** open (Commentary shown);
  search *Tosafot on Berakhot 2a*; choose **Line 1**; **Open section**; open
  **Text and notes** (Commentary gone).
- End frame: Text and notes without Commentary.
- Place: after the paragraph starting "Three different things are called
  commentary…" (above the table).

### 📏 Line by Line (t.3scbhdp7znsa)

**G38 · One row per verse** · P1 · `G38-line-by-line.gif`
- Start: S0, with Genesis 1:1-3 previewed.
- Record: Insertion Options → **Line by line** on; **Add Source**; scroll
  through the table.
- End frame: the three rows.
- Place: after the paragraph starting "Expected result: The side-by-side
  insertion has one row per verse/line…".
- Restore: Line by line off.

**G39 · Across a chapter** · P2 · `G39-chapter-boundary.gif`
- Start: S0, with Line by line on.
- Record: search *Genesis 1:31-2:3*; **Add Source**; scroll to the chapter
  label.
- End frame: the *Chapter 2* label with verses from 1 again.
- Place: after the paragraph starting "Search Genesis 1:31–2:3…".
- Restore: Line by line off.

### 🏷️ With References (t.qr2f6dbie3z6)

**G40 · Linked titles and the credit** · P1 · `G40-with-references.gif`
- Start: S0, with Genesis 1:1-3 previewed.
- Record: Insertion Options → **References and numbering**: **Link source
  title** and **Link translation title** on, **Citation** on; **Add
  Source**; hover each title's link; zoom to the credit.
- End frame: the credit naming the editions.
- Place: after the paragraph starting "Expected result: The inserted source
  includes the selected linked titles…".
- Restore: Revert.

### 🗂️ Multiple Translations (t.tzx10kg212rl)

**G41 · Several translations** · P1 · `G41-multiple-translations.gif`
- Start: S0, with Genesis 1:1-2 previewed and Arrangement Stacked.
- Record: **Versions** → **Translation versions**; click one; Ctrl/⌘-click a
  second; pause on the Preview's order; **Add Source**.
- End frame: both translations inserted in order.
- Place: after the paragraph starting "Expected result: Each selected
  translation is inserted in the chosen order…".
- Restore: Revert.

### 🔤 Transliteration (t.7xj4zqp29m4)

**G42 · Original with transliteration** · P1 · `G42-translit-original.gif`
- Start: S0, with Genesis 1:1-3 previewed.
- Record: Display **Original**; **Transliteration** on; Style **Simple
  English**; **Add Source**.
- End frame: Hebrew with its reading underneath.
- Place: after section 1's Expected result.
- Restore: Revert (after G45).

**G43 · Stacked, line by line** · P2 · `G43-translit-stacked.gif`
- Start: as G42, Display **Both**, Arrangement **Stacked**.
- Record: **Line by line** on; **Add Source**; scroll.
- End frame: verse, reading, translation, then the next verse.
- Place: after section 2's Expected result.

**G44 · Position: Below, Left, Right** · P1 · `G44-translit-position.gif`
- Start: as G42, Display **Both**, Hebrew right, Line by line off.
- Record: **Position** **Below**, **Left**, **Right**, pausing on the
  Preview each time; **Add Source** with Right.
- End frame: the three-column table.
- Place: after section 3's Expected result.

**G45 · Styles** · P1 · `G45-translit-styles.gif`
- Start: S0, with Deuteronomy 6:4 previewed and Transliteration on.
- Record: open **Style**; pick *Simple English*, *Ashkenazi*, *ALA-LC*, *IPA
  (Modern Israeli)*, pausing on the sample each time.
- End frame: IPA.
- Place: after section 5's Expected result.
- Restore: Revert.

**G46 · Double dagesh chazak** · P2 · `G46-dagesh-chazak.gif`
- Start: ⚙ → Insertion → Transliteration Mapping.
- Record: toggle **Double dagesh chazak** on and off, pausing on the sample;
  Close without saving.
- End frame: the setting as it was.
- Place: after the paragraph starting "In Preferences → Insertion →
  Transliteration Mapping, test Double dagesh chazak…".

### 🗃️ Tables of Contents (t.mzbpiut8t7ms)

**G47 · A way back** · P1 · `G47-toc-back.gif`
- Start: S0.
- Record: search *Genesis*; **Table of contents**; **Chapter 2**; **Open
  section**; **‹ Genesis**.
- End frame: Genesis's contents again.
- Place: after the paragraph starting "Expected result: The sidebar goes back
  to Genesis's table of contents.".

### 🖋️ Commentaries (t.vxsfvx9gfn0)

**G48 · A commentary's contents** · P1 · `G48-tosafot-contents.gif`
- Start: S0.
- Record: search *Tosafot on Berakhot 2a*; select it; pause on the list;
  **Line 10**; **Open section**; **‹ Tosafot on Berakhot 2a**; **Whole
  amud**; **Open section**; **Add Source**; scroll the insert.
- End frame: the Line 1 / Line 7 / Line 10 / Line 13 headings.
- Place: after the paragraph starting "Expected result: The whole amud is
  inserted as one source…".
- Check: *Whole amud · 5 comments*, *Line 10 · 2 comments*.

**G49 · A long chapter** · P2 · `G49-long-chapter.gif`
- Start: S0.
- Record: search *Or HaChaim on Genesis 1*; **Whole chapter**; **Open
  section**; pause on the size sentence; tick **Insert all 121 comments**;
  untick it. Don't insert.
- End frame: Add Source disabled again.
- Place: after the paragraph starting "Expected result: The preview starts
  with “Or HaChaim on Genesis 1 is 121 comments…".

**G50 · Headings in a range** · P2 · `G50-rashi-range.gif`
- Start: S0.
- Record: search *Rashi on Genesis 1:1-4*; select it; **Add Source**; scroll
  through the headings.
- End frame: *Verse 4* and *פסוק ד*.
- Place: after the paragraph starting "Expected result: The comments are
  grouped under Verse 1, Verse 2 and Verse 4…".

### 🕍 Prayer Books (t.stgnlz783tk)

**G51 · One tier at a time** · P1 · `G51-siddur-tiers.gif`
- Start: S0.
- Record: search *Siddur Ashkenaz*; **Weekday · 3 parts**; **Open section**;
  **Shacharit**; **Preparatory Prayers**; click **Weekday** in the path line;
  back down to Preparatory Prayers; **Modeh Ani**; **Open section**.
- End frame: Modeh Ani's preview with *‹ Preparatory Prayers* above it.
- Place: after the paragraph starting "Expected result: Modeh Ani is inserted
  on its own.".

### 🧩 Several Sections (t.az9l93njl0ki)

**G52 · Browse and Select multiple** · P1 · `G52-several-sections.gif`
- Start: S0, with *Tosafot on Berakhot 2a*'s list shown.
- Record: **Browse…**; **Select multiple**; **Line 1**; **Line 10**; **Send 2
  to sidebar**; wait for the translation names; **Add Source**.
- End frame: the two sources, each with its own title.
- Place: after the paragraph starting "Expected result: Each line is inserted
  as its own source, in order…".
- Check: Vilna Edition for the Hebrew, Tosafot, Translated by Jan Buckler for
  the translation.

**G53 · Let me choose** · P2 · `G53-let-me-choose.gif`
- Start: Preferences → Insertion → Several sections at once → **Let me
  choose, in order**, saved; Line 1 and Line 10 sent to the sidebar.
- Record: pause on the counts; click **Sefaria Community Translation**, then
  **Tosafot, Translated by Jan Buckler**; pause on which section takes which.
- End frame: Line 10 → Community, Line 1 → Buckler.
- Place: after the paragraph starting "Expected result: Each translation is
  listed with how many sections it has…".
- Check: Buckler 2 of 2, Community 1 of 2.
- Restore: the setting back to *The one with the most sections first*.

**G54 · All of a tier** · P2 · `G54-all-of-tier.gif`
- Start: S0.
- Record: Siddur Ashkenaz → Weekday → Shacharit → **Blessings of the
  Shema**; **All of Blessings of the Shema · 5 parts**; pause on the summary.
  Don't insert.
- End frame: the summary of five prayers.
- Place: after the paragraph starting "In Siddur Ashkenaz, go to Weekday ›
  Shacharit and open Blessings of the Shema.".

### 💬 Voices (t.6vv3j8lncn86)

In the dry run, choose one public sheet with Hebrew and English from a
*creation* search, and use it in G55–G58. Note its title in section 5.

**G55 · Finding a sheet** · P1 · `G55-voices-search.gif`
- Start: S0.
- Record: **Voices** tab; search *creation*; hide one topic with its chip;
  select the chosen sheet; pause on **What to insert**.
- End frame: the sheet selected with its sample.
- Place: after the paragraph starting "Expected result: The chosen sheet
  material appears in the document.".

### 🔖 References (t.cxthsnrkx7ht)

**G56 · Citation** · P2 · `G56-voices-citation.gif`
- Start: the chosen sheet selected in Voices.
- Record: What to insert **Citation**; **Add Sheet**.
- End frame: the inserted reference.
- Place: after the paragraph starting "Expected result: Only the reference to
  the source sheet is inserted…".

### 📄 Source Sheets (t.lu6j27cldu45)

**G57 · Text with transliteration** · P2 · `G57-voices-text.gif`
- Start: the chosen sheet selected in Voices.
- Record: What to insert **Text**; transliteration **Modern Israeli**; **Add
  Sheet**; scroll to a Hebrew passage.
- End frame: a Hebrew passage with its reading in parentheses.
- Place: after the paragraph starting "Expected result: The sheet’s content is
  inserted rather than just a reference.".
- Restore: the Voices transliteration back to what it was.

### 📑 Both (t.xhkeojvh1ex5)

**G58 · Both, with the linked title** · P1 · `G58-voices-both.gif`
- Start: the chosen sheet selected in Voices.
- Record: What to insert **Both**; **Add Sheet**; hover the title's link.
- End frame: the link to the sheet on Sefaria.
- Place: after the paragraph starting "Expected result: The sheet’s text is
  inserted with a title linked to the original sheet…".

### 📖 Lexicon (t.4kdvzffx29dh)

**G59 · Looking up a word** · P1 · `G59-lexicon-search.gif`
- Start: S0.
- Record: **Lexicon** tab; type *שלום* with the on-screen Hebrew keyboard;
  choose the word under **Matches**; click a second entry; pause on the
  preview.
- End frame: two entries picked.
- Place: after the paragraph starting "Expected result: The chosen lexical
  information is inserted in the order selected.".

### 🗒️ Reference (t.yxlen4z0iw8r)

**G60 · Word + ref** · P2 · `G60-lexicon-word-ref.gif`
- Start: as G59's end.
- Record: What to insert **Word + ref**; **Add Entry**.
- End frame: the headword and dictionary names, no definitions.
- Place: after the paragraph starting "Expected result: The headword and the
  selected dictionary names/references appear…".

### 📕 Entries (t.qe06ww9z0clg)

**G61 · Full entry and Definition** · P2 · `G61-lexicon-full-entry.gif`
- Start: as G59's end.
- Record: What to insert **Full entry**; **Show the whole entry**; **Add
  Entry**; then **Definition**; **Add Entry**.
- End frame: the two inserts one above the other.
- Place: after the paragraph starting "Expected result: Full entry includes the
  headword, dictionary names, numbered meanings…".

## 5. Progress and differences

Fill this in as you go, and give it to the person at the end of the session.

| GIF | Recorded | Placed | Notes |
| --- | --- | --- | --- |
| G01 | | | |
| G02 | | | |
| G03 | | | |
| G04 | | | |
| G05 | | | |
| G06 | | | |
| G07 | | | |
| G08 | | | |
| G09 | | | |
| G10 | | | |
| G11 | | | |
| G12 | | | |
| G13 | | | |
| G14 | | | |
| G15 | | | |
| G16 | | | |
| G17 | | | |
| G18 | | | |
| G19 | | | |
| G20 | | | |
| G21 | | | |
| G22 | | | |
| G23 | | | |
| G24 | | | |
| G25 | | | |
| G26 | | | |
| G27 | | | |
| G28 | | | |
| G29 | | | |
| G30 | | | |
| G31 | | | |
| G32 | | | |
| G33 | | | |
| G34 | | | |
| G35 | | | |
| G36 | | | |
| G37 | | | |
| G38 | | | |
| G39 | | | |
| G40 | | | |
| G41 | | | |
| G42 | | | |
| G43 | | | |
| G44 | | | |
| G45 | | | |
| G46 | | | |
| G47 | | | |
| G48 | | | |
| G49 | | | |
| G50 | | | |
| G51 | | | |
| G52 | | | |
| G53 | | | |
| G54 | | | |
| G55 | | | |
| G56 | | | |
| G57 | | | |
| G58 | | | |
| G59 | | | |
| G60 | | | |
| G61 | | | |
| G62 | | | |

**Differences from the walkthrough.** For each: the GIF, the tab, what the
tab says, what the screen showed. The person decides whether the tab or the
add-on is wrong.

**Voices sheet used:** (title)

**Settings restored at the end:** (tick each Restore line that ran)
