# Sefaria for Google Docs

A Google Docs add-on that brings Sefaria-powered source finding, previewing, insertion, linking, and formatting into Google Docs.

> This is version 2.0 of *Sefaria for Google Docs*, prepared for Sefaria to
> publish through its existing Marketplace listing. It is a release candidate:
> Sefaria has not yet approved or published it. The documents for Sefaria's
> review are in [`docs/for-sefaria/`](./docs/for-sefaria/README.md); start with
> [`for-sefaria-review.md`](./docs/for-sefaria/for-sefaria-review.md).

> This repository also holds an early add-on for **Google Slides**, under
> `apps-script-slides/`. It inserts one source at a time and has not yet been
> run in real Google Slides. To try it, see
> [Try the Slides add-on](#try-the-slides-add-on); to use it,
> [*Using Sefaria for Google Slides*](./docs/slides-user-guide.md).

## Try it before it is published

This build is not on the Marketplace yet. There are three ways to meet it,
and they install different things:

- **A script-enabled preview document**, for readers and reviewers: a Google
  Doc that carries a bound copy of the add-on's script. Make a copy (File →
  Make a copy) and use **Extensions → Sefaria for Google Docs** in the copy.
  Google asks for authorization the first time, and may warn that the app is
  unverified; some organizations' accounts don't allow unpublished scripts.
  `onInstall` never runs in a bound copy, so preferences are seeded and the
  setup shown when the sidebar first opens. Settings belong to your Google
  account, not to the copied document.
- **A test deployment**, for developers and testers: the steps below. It runs
  only for editors of your own Apps Script project, and is what the
  [live test checklist](./docs/live-test-checklist-2.0.0.md) is run against.
- **The Marketplace release**, once Sefaria approves and publishes it: an
  in-place update of the existing listing. Users of 1.0 get it the next time
  they open a document, after approving one new permission; anyone else
  installs it like any add-on (see
  [`docs/for-sefaria/`](./docs/for-sefaria/README.md)).

To run a test deployment, push the code to an Apps Script
project of your own and open it as a test deployment. It takes about ten
minutes and needs a Google account and the tools in
[Development tools](#development-tools) (Node.js 22 with npm and npx, Python
3, Bash 4 or later, git). Nothing here touches the published add-on or its
users. The commands are for a macOS or Linux terminal; on Windows, use WSL.

1. **Download the code.**

   ```bash
   git clone https://github.com/TheMerkazDev/SefariaForGoogleDocs2.0.git
   ```

   ```bash
   cd SefariaForGoogleDocs2.0
   ```

   Without git, download the ZIP instead and work in the folder it unpacks:

   ```bash
   curl -L -o SefariaForGoogleDocs2.0.zip https://github.com/TheMerkazDev/SefariaForGoogleDocs2.0/archive/refs/heads/master.zip
   ```

   ```bash
   unzip SefariaForGoogleDocs2.0.zip && cd SefariaForGoogleDocs2.0-master
   ```

   A ZIP can't be updated with `git pull`; download it again instead.

2. **Install the tools,** if you don't have them already: see
   [Development tools](#development-tools) for a ready-made micromamba or
   Miniconda environment. Activate it in every new terminal before the steps
   below.

3. **Install the test dependency and check the code.**

   ```bash
   npm ci
   ```

   ```bash
   npm test
   ```

   Expect 0 failing and 0 skipped.

4. **Allow clasp to push for your account.** Turn on the Apps Script API at
   <https://script.google.com/home/usersettings>.

5. **Create an empty Apps Script project.** Open <https://script.new>, name
   the project, then copy its ID from ⚙ **Project Settings → IDs → Script
   ID**.

6. **Point this checkout at your project.** In `.clasp.json`, replace the
   `scriptId` with yours. The ID committed there is the development project:
   you cannot push to it. Keep this change out of your commits.

7. **Push the code.** The first command installs the pinned clasp into
   `tools/clasp/node_modules`; `npx --prefix tools/clasp` runs that copy, so
   you don't need clasp installed globally.

   ```bash
   npm ci --prefix tools/clasp --ignore-scripts
   ```

   ```bash
   npx --prefix tools/clasp clasp login
   ```

   ```bash
   bash pre_clasp_qc.sh apps-script
   ```

   ```bash
   npx --prefix tools/clasp clasp push -f
   ```

   `-f` lets this repository's manifest (`apps-script/appsscript.json`, four
   OAuth scopes) replace the new project's empty one. The QC script must end
   with no failures; its warning *clasp not found; skipped clasp status check*
   only means clasp isn't installed globally, and is expected.

8. **Open it in a document.** Reload the Apps Script editor, then **Deploy →
   Test deployments**. Choose the **Editor Add-on** type and **Create new
   test**: version *Latest Code*, config *Installed and enabled*, and a Google
   Doc you don't mind testing in. Save it, select it and click **Execute**.

9. **Use it.** In the document that opens, go to **Extensions → Sefaria for
   Google Docs**. Google asks you to authorize the first time; on a personal
   account it may first say the app is unverified, which is expected for a
   project of your own (**Advanced → Go to …**).

Things to know:

- A test deployment runs only when started with **Execute**, and only for
  people who can edit the script project. To let a colleague try it, share
  the project with them as an editor, or have them repeat these steps.
- A test deployment asks for all four permissions at once, so it cannot show
  what a 1.0 user sees when 2.0 replaces 1.0 in place. That is the live test
  checklist's section U, which needs a copy of Sefaria's 1.0 project.
- If the account also has the published version 1.0, both appear under
  **Extensions** with the same name. The one with a **Texts** item (or **Add
  Sources with Sefaria** after the 1.0 setup preset) and a **Help** submenu
  is this build.
- To update, run `git pull` in the checkout, run `npm ci` and the push
  command again, and reload the document.
- `clasp push` uploads about a hundred files, so copying them into the
  editor by hand is not practical.

What to do next: [walkthrough 5](./docs/walkthroughs/5-new-user.md) is a
five-minute first run, the
[live test checklist](./docs/live-test-checklist-2.0.0.md) is the full
pre-release pass, and [`tools/clasp/README.md`](./tools/clasp/README.md)
covers the pinned clasp and the optional deploy workflow.

## Try the Slides add-on

*Sefaria for Google Slides* is a separate add-on in the same repository, under
`apps-script-slides/`: its own Apps Script project, manifest and permissions
(this presentation only; no access to your documents). It is not on the
Marketplace and **has never been run in Google Slides**: whoever installs it
first is the first to see it there. [*Live checks still
pending*](./docs/slides-addon.md#live-checks-still-pending) lists what to look
at, and [*Using Sefaria for Google Slides*](./docs/slides-user-guide.md) what
it does.

It installs the way the Docs add-on does, into a project of its own. First do
steps 1 to 4 of [Try it before it is published](#try-it-before-it-is-published)
and the first two commands of its step 7 (install the pinned clasp, and
`clasp login`), if you haven't already. You don't need to install the Docs
add-on.

1. **Create a second, empty Apps Script project** at <https://script.new>.
   Name it (for example *Sefaria for Google Slides (test)*) and copy its ID
   from ⚙ **Project Settings → IDs → Script ID**. It must not be the Docs
   add-on's project: pushing one add-on replaces the other.

2. **Point the Slides add-on at it.** In `apps-script-slides/.clasp.json`,
   replace the placeholder `scriptId` with yours and leave `rootDir` as `.`.
   Keep this change out of your commits (a test fails if the file holds a real
   ID). To have git ignore it in this checkout:

   ```bash
   git update-index --skip-worktree apps-script-slides/.clasp.json
   ```

3. **Check the code.** The first command confirms that `apps-script-slides/core/`,
   the files the Slides add-on shares with the Docs add-on, matches
   `apps-script/`; the second must end with no failures (the *clasp not found*
   warning is expected).

   ```bash
   node tools/sync-core.js --check
   ```

   ```bash
   bash pre_clasp_qc.sh apps-script-slides
   ```

4. **Push it,** from inside `apps-script-slides/`, where its `.clasp.json` is.
   `-f` lets its manifest (four OAuth scopes, `presentations.currentonly`
   among them) replace the new project's empty one.

   ```bash
   cd apps-script-slides
   ```

   ```bash
   npx --prefix ../tools/clasp clasp push -f
   ```

   ```bash
   cd ..
   ```

5. **Open it in a presentation.** Reload the Apps Script editor, then **Deploy
   → Test deployments**. Choose the **Editor Add-on** type and **Create new
   test**: version *Latest Code*, config *Installed and enabled*, and a Google
   Slides presentation you don't mind testing in. Save it, select it and click
   **Execute**.

6. **Use it.** In the presentation that opens, go to **Extensions → Sefaria
   for Google Slides → Texts**. Google asks you to authorize the first time
   (on a personal account, **Advanced → Go to …** past the unverified-app
   notice). **Help** in the same menu says what it does.

Things to know:

- To update, run `git pull`, then steps 3 and 4 again, and reload the
  presentation.
- The Slides add-on keeps its own settings. Nothing you set in the Docs add-on
  carries over.
- To have GitHub push it for you on every push to `master`, set the repository
  variable `CLASP_SCRIPT_ID_SLIDES`; see
  [`tools/clasp/README.md`](./tools/clasp/README.md).
- When something looks wrong, note the reference, the font and what you saw,
  and add it to the live checks in
  [`docs/slides-addon.md`](./docs/slides-addon.md#live-checks-still-pending).

## Development tools

Everything the commands in this README and in the repository's scripts call:

| Tool | Used by |
| --- | --- |
| Node.js 22, with npm and npx | `npm test`; clasp; `pre_clasp_qc.sh` (script syntax check); `tools/check-sefaria-v3.js`, `tools/sync-source-text.js` |
| Python 3 (standard library) | `pre_clasp_qc.sh` (most of its checks); `tools/check-sefaria-v3.js` (fetches through it); `tools/*/generate.py` |
| Bash 4 or later | `pre_clasp_qc.sh` (`mapfile`). macOS's own `/bin/bash` is 3.2 and fails |
| git | downloading the code; `tools/proper-names` and `tools/hebrew-font-coverage` clone their source data |
| fontTools (Python) | `tools/hebrew-font-coverage/generate.py` only |
| clasp 3.4.1 | pushing to Apps Script. An npm package pinned in `tools/clasp/`, installed by `npm ci --prefix tools/clasp --ignore-scripts` and run with `npx --prefix tools/clasp clasp …` |
| linkedom | the HTML-sanitizer tests only. The one devDependency, installed by `npm ci` |

[`environment.yml`](./environment.yml) provides all but the two npm packages,
from conda-forge, as an environment named `sefaria-gdocs`. It works with
either [micromamba](https://mamba.readthedocs.io/en/latest/installation/micromamba-installation.html)
or [Miniconda](https://www.anaconda.com/docs/getting-started/miniconda/install).
Run these from the repository root.

**micromamba**

```bash
micromamba create -f environment.yml
```

```bash
micromamba activate sefaria-gdocs
```

**Miniconda (conda)**

```bash
conda env create -f environment.yml
```

```bash
conda activate sefaria-gdocs
```

Then, in the activated environment, install the two npm packages:

```bash
npm ci
```

```bash
npm ci --prefix tools/clasp --ignore-scripts
```

When `environment.yml` changes, update the environment with
`micromamba install -n sefaria-gdocs -f environment.yml` or
`conda env update -n sefaria-gdocs -f environment.yml --prune`.

## Privacy

This add-on has no server of its own, no account, and no analytics. Google runs
it and lets it read and edit **only** the document you have it open in; Sefaria
is the only party that receives anything you search for or anything from your
document. Its sidebar and dialogs also load a script library, a stylesheet, a
font and a few images from Google and Sefaria, like any web page — none of
those requests carries your data.

Read the full policy: **[`docs/PRIVACY.md`](./docs/PRIVACY.md)**.

**Link Texts with Sefaria** sends text to Sefaria to detect citations. By
default it sends candidate passages. **Insert Source from Selection**
submits the selected text for reference detection. See *Preferences →
Linking → Privacy & Document Scanning* and §2.1 of the policy.

To report a security issue, see the [security policy](SECURITY.md).

## Contributing (human or AI)

Before editing anything beyond a typo, read **[`AGENTS.md`](./AGENTS.md)** (also duplicated as `CLAUDE.md`). It covers: what this codebase actually is, the non-negotiable rules, the anti-pattern catalog, and where the canonical documents live. Companion docs:

- [`docs/architecture.md`](./docs/architecture.md) — server/client boundary, storage layers, RPC surface, include graph.
- [`docs/regression-log.md`](./docs/regression-log.md) — every bug that has regressed silently, with the pinning test now holding it down.
- [`docs/rpc-surface.json`](./docs/rpc-surface.json) — the frozen list of server functions reachable from the client.

## Project overview

This repository contains the Google Apps Script code and add-on UI templates used to:

- find a Sefaria source by reference, title, nested path, or phrase,
- preview the selected source before insertion,
- insert Source, Translation, or Source with Translation into the active Google Doc,
- configure Hebrew/translation display and formatting preferences,
- link inserted or existing references to Sefaria,
- apply divine-name transformation preferences, and
- manage user preferences through persistent `PropertiesService` settings.

The codebase is intentionally lightweight and Apps Script-native, without trying to emulate Google Docs APIs locally.

## Main features

### Unified Find & Insert workflow

The add-on centers on a unified sidebar that combines direct lookup and search into a single workflow. Three tabs under the search box, **Texts** / **Voices** / **Lexicon**, search texts, source sheets or dictionary words; each keeps its own results and selection, typing searches the tab in view, and Enter searches the others too:

1. find a source by reference, title, nested path, phrase, or Sefaria URL,
2. select a result,
3. configure display/layout/options,
4. preview it,
5. insert it into the current Google Doc.

The sidebar groups results into:

- **Library matches** first: what the search text names, that is the
  reference itself and titles that match.
- **Search results** second: passages that contain the words, one row per
  passage however many editions matched, grouped by corpus. Each row shows
  the passage, its place in the library and the languages that matched.

Every passage found is listed and a line under the list says how many. When
Sefaria has more, **Show more results** fetches the next page. With a
translation language selected in **A א**, results stay listed while their
translations are checked and are removed only when Sefaria answers that the
passage has none in that language. Until a search has finished (its
translation check and **Show more results** included), a *Searching Sefaria…*
card covers the result lists and their rows can't be picked; the search box
stays usable, so typing starts a new search.

A traditional citation of the Mishneh Torah (`Hil. Shabbat 1:1`) is looked up
under the title Sefaria files the section by (`Mishneh Torah, Sabbath 1:1`).

### Display and layout controls

The sidebar's **📰 Insertion Options** panel (under **Add Source**) changes
this sidebar session. **Preferences → Insertion** sets saved defaults, and
Link Texts' **📰 Customize this insertion** applies to one linking pass.

The primary controls stay outside the folded groups:

- **Display:** **Translation**, **Both**, or **Original**, with text labels
  beside the A / A + א / א icons.
- **Arrangement**, with Both: **Stacked**, **Hebrew right**, or **Hebrew left**.
- **Line by line**, with Both: each verse beside its translation in its own
  table row, or in Stacked, each verse followed by its translations.
- **Transliteration**, when original text is included: turn it on to reveal
  **Style**, and with side-by-side bilingual layouts, **Position** (Below,
  Left, or Right of the Hebrew).

The Arrangement icons reflect the line and transliteration choices. Arrow
keys select choices; the Style menu supports keyboard navigation and returns
focus when dismissed.

### Hebrew and translation formatting controls

The sidebar starts with three folded groups. Their summaries show the current
choices, and closing a group does not change settings or reload the passage.

| Group | Controls |
| --- | --- |
| **Text and notes** | Vowels, Cantillation, Hebrew punctuation, Translation punctuation, Commentary and Notes. |
| **References and numbering** | Link source title, Link translation title, Citation and Line numbers. |
| **Fonts and appearance** | Fonts and sizes for the source and translation titles and text. |

**Commentary** offers Default / Combine / Drop: preserve the edition's
markings, combine translation and explanation, or leave out recognized
explanation. The William Davidson English Talmud and Mishnah, the Kehot
Chumash, Moshe Atlas's Malbim-based Ruth, Esther and Song of Songs, and The
Sefaria Sulam use bold base text; Silverstein's Rashi Chumash, Rashi Ketuvim
and Mishnah with Bartenura use bracketed additions.
Other editions retain their words and source emphasis; a verse with malformed
brackets stays whole.
This is inline commentary, explanation woven into a translation of the text
itself, and the setting acts on it only in those editions, each in the works
it was checked in. A commentary text such as Rashi, Tosafot or Steinsaltz on
a tractate is a source of its own: it is inserted as Sefaria has it and never
filtered by Commentary (Notes still applies to its marked footnotes).

**Notes** separately controls marked footnotes in Hebrew and translation:
**Separate** (the default), **Inline**, or **Omit**. Separate adds a labelled
Notes text section below the passage or each aligned line; it does not create
native Google Docs footnotes. Dropping commentary never removes a note
requested with Inline or Separate.

Preferences and Link Texts retain their detailed **Layout**, **Source** and
**Translation** sections using the same controls. Simple and Everything keep
the sidebar grouping. Controls hidden in **Preferences → Sidebar** remain
hidden; their current values, including session overrides, continue to apply.
In the sidebar, a control the previewed text can't use is hidden too, its
choice kept for the next text: Commentary for an edition with no recognized
convention, Notes for text with no marked footnotes, Vowels or Cantillation
for Hebrew without those marks, Line numbers and Line by line for a single
segment. With Both displayed and a passage that has no translation (or no
Hebrew), the missing language's controls are hidden and a note under Display
says only the available language will be inserted. Preferences and Link Texts
always show every control.
**Revert** restores saved defaults, and **Save as defaults** keeps the current
session choices for future sessions.

Hebrew marks a chosen font lacks (often the cantillation) are set in Noto
Serif / Sans Hebrew, so they never show as empty boxes.

Advanced source-edition/version controls remain available for cases where a specific source edition is needed.

### Translation/version handling

Choose one translation or, with Translation only or Stacked, several in
selection order. Changing Insertion Options keeps the selected translation,
Hebrew edition and order. The preview waits for the matching text before
insertion is enabled.

Passage content uses Sefaria Texts v3. The chosen edition supplies its own
text: missing verses are not filled from a different edition under the same
credit. A missing or mismatched edition needed for the chosen Display
requires another choice, and Add Source stays disabled until then. With
Both, a passage Sefaria has in one language only goes in in that language.
When several translations are inserted, one with no text for the passage is
skipped, named in a notice and marked unavailable; one emptied by the
Commentary or Notes choices is omitted with its own notice and stays
selectable. A translation runs in the direction Sefaria gives its edition
(Yiddish or Persian right to left, a Latin-script Ladino edition left to
right), in the preview and in every layout; its title stays left to right.
The edition list reflects Sefaria's catalog for the requested passage and
may differ between passages. A book name shows its table of contents, and a
commentary's chapter or amud (*Rashi on Genesis 1*, *Tosafot on Berakhot 2a*)
lists its verses or lines with *Whole …* first; a long whole part is
inserted only once you tick *Insert all*. A book with named parts (*Siddur
Ashkenaz*) shows one tier at a time, *Weekday*, then *Shacharit*, down to the
prayers, with a path line above to go back up. The preview title says which
passage will be inserted.

The preview uses the insertion rules for words, commentary and notes. It is
not a complete rendering of a Google Docs page: generated line numbers,
chapter headings, pagination and the final document font must be checked in
the document. With several translations selected, it lists their names
instead of rendering every translation. The
[Sefaria API notes](./docs/sefaria-api-migration.md) record API scope,
deliberate behavior changes and pending live checks.

### Linking features

The add-on supports:

- **Insert Sefaria link** for inserted content,
- **Open on Sefaria** for the currently selected result,
- **Link Texts with Sefaria** for turning recognizable references in the selection, or the body of the tab you have open, into Sefaria hyperlinks.

### Selection actions and setup

Insert Source from Selection reviews the highlighted citations independently of quiet linking preferences. Link Texts and Gematriya Count limit their work to highlighted text; clear the selection to use the body of the tab you have open (Unlink Sources alone covers every tab, header, footer and footnote). The one-step 1.0 preset uses the familiar bilingual layout, quiet linking and Add Sources with Sefaria (Voices and Lexicon off). Other setup paths expose both optional search tools. Help → Re-run Setup Wizard offers keeping or resetting active preferences; named profile snapshots remain.

### Simple or Everything

New users get a short first-run setup and can pick **Simple** (search, preview,
insert, with fewer tools in view and a shorter menu) or **Everything**.
Existing users keep Everything. Switch at the top of Preferences; Simple hides
with CSS only, so nothing is lost. In either one, **Preferences → Sidebar**
leaves out the Voices or Lexicon tab, Quick Actions buttons and (Everything)
Insertion Options controls. Explicitly disabled Voices and Lexicon stay off
when switching interfaces. Everything also keeps **profiles**, named sets of
how sources look (one per class). **Import/Export (⇅)** beside Interface is
available in both modes: Simple uses the active preferences; Everything lets
you choose a profile without switching to it. Shared account-wide settings
are an explicit opt-in for named-profile transfers.

### Preferences

Persistent user preferences include:

- orthography controls,
- divine-name transformation controls,
- Hebrew font and font size defaults,
- Translation font and font size defaults,
- optional English divine-name replacement,
- preference-gated experimental features such as Surprise Me.

### Structural-node handling

When a selected result is a non-leaf or structural node rather than directly insertable text, the sidebar explains why and keeps insertion disabled until a text-bearing node is selected.

## Coming from version 1.0

Most people arrive from version 1.0 of
[*Sefaria for Google Docs*](https://workspace.google.com/marketplace/app/sefaria_for_google_docs/849562338091)
([help](https://help.sefaria.org/hc/en-us/sections/20235182393244)): one
sidebar (**Add Sources with Sefaria**) and two commands (**Transform Divine
Names**, **Link Texts with Sefaria**), with format, edition and translation
picked for each source and nothing saved. Version 2.0 replaces it in place;
no settings carry over because 1.0 stored none. The same commands are under
**Extensions → Sefaria for Google Docs** (Texts, and Quick Actions); what's new is saved defaults, layout and formatting choices,
reviewed linking, and the Voices, Lexicon and Session Library tools. Two
things work differently out of the box: divine names are replaced as sources
are inserted (יהוה → יי), and each source gets a credit line. In-app Help has
a *Coming from version 1.0* topic, and
[walkthrough 4](./docs/walkthroughs/4-returning-user.md) is the demo script.

## What's new compared with the original add-on

Version 2.0 builds on the original Sefaria add-on for Google Docs by Shlomi
Helfgot (see [LICENSE.md](./LICENSE.md)), the code it grew from, and
substantially expands it, including:

- **Find and preview sources:** search by citation, phrase, title or Sefaria link in a unified sidebar; explore Texts, Voices (source sheets) and Lexicon (dictionary entries).
- **Familiar first steps, more control when needed:** choose Simple or Everything. Display, Arrangement, Line by line and Transliteration are immediately accessible when applicable; other insertion choices fold into Text and notes, References and numbering, and Fonts and appearance.
- **Your choices, remembered:** use saved defaults and profiles, or change insertion settings for the current sidebar session. Revert and Save as defaults wait for pending saves.
- **Choose exact editions:** selected editions survive formatting changes. With Translation only or bilingual Stacked output, Ctrl/Cmd-click to pick individual translations or Shift-click for a range; insertion follows selection order. The preview lists multiple selections by name.
- **Flexible source sheets:** insert original text, translation or both, side by side or stacked, with aligned verses, line numbers, transliteration and separate title links. Missing text keeps its place in aligned rows.
- **Commentary and Notes:** Default, Combine and Drop recognize verified conventions in the William Davidson English Talmud and Mishnah, the Kehot Chumash, Silverstein's Rashi Chumash, Rashi Ketuvim and Mishnah with Bartenura, and the other editions Help lists; unknown conventions preserve the words. Independently choose Separate (default), Inline or Omit for marked notes. Separate creates a Notes text section, not native Docs footnotes.
- **Faithful retrieval and credits:** current Sefaria Texts v3 preserves the selected edition's identity and credits; partial editions retain their gaps instead of borrowing text from another edition. A requested language with no text cannot create an empty inserted block.
- **Appearance and Hebrew text:** choose vowels, cantillation, punctuation, divine-name mappings, transliteration styles, typography and citation styling.
- **Document tools:** link existing citations, insert from a selected citation, revisit sources in the Session Library, transform divine names, unlink sources and count gematriya.

These are features of the **2.0.0 release candidate**. Live Google Docs
verification and Marketplace publication are separate steps; see the
[release checklist](./docs/live-test-checklist-2.0.0.md).

See [docs/CHANGELOG.md](./docs/CHANGELOG.md) for a fuller summary of changes and [LICENSE.md](./LICENSE.md) for the repository license.

## Source attribution

Each inserted source can carry a small credit block under it, and this is **on
by default** (the **Citation** switch in 📰 Insertion Options → References and numbering, or Preferences →
Insertion → Layout). Many
Sefaria texts are CC-BY or CC-BY-NC, so the credit is what lets a user reuse
them properly.

1. The translation is credited whenever it is inserted (Translation-only or
   bilingual): its version title, source site, digitizer and license
   (`apps-script/attribution.gs`).
2. The Hebrew edition is credited whenever it is inserted (Hebrew-only or
   bilingual): its version title and its own license (`heLicense`).
3. When no version title is available for an edition, that edition gets no
   credit line rather than an empty one.

## Menu actions

The add-on menu (**Extensions → Sefaria for Google Docs**) includes, by default:

- **Texts** — the unified search-and-insert sidebar.
- **Voices** — source-sheet search with insert controls.
- **Lexicon** — dictionary lookup.
- **Insert Source from Selection** — look up the selected reference and insert it.
- **Quick Actions** submenu — Quick Actions Sidebar, Transform Divine Names, Link Texts with Sefaria, Unlink Sources, Gematriya Count.
- **Surprise Me** — preference-gated experimental feature (random-reference discovery).
- **Preferences** and **Help** — always last.

Users can reorder, group and hide items in **Preferences → Menu Bar**.

## Demo and walkthrough

- [Using Sefaria for Google Docs](./docs/walkthroughs/google-docs-walkthrough.md) — the end-user guide: every feature, as in the add-on's Help.
- [Live walkthroughs](./docs/walkthroughs/README.md) — five scripts for live demos: a stress test, a developer tour, a power-user tour, a guide for people coming from version 1.0, and a five-minute first run.


## Troubleshooting shared Docs

If the sidebar or Preferences fails while several Google accounts are signed
in, reopen the Doc in a separate browser profile with only the Google account
authorized to run the add-on. Signing a Chrome profile into Chrome Sync is
optional. The relevant sign-in is the Google account used in Google Docs.
Google Apps Script does not support multiple Google accounts in the same
browser session. A public document link does not authorize an anonymous
visitor to run the add-on.

If Google opens the add-on but personal settings cannot be read, a read-only
preview shows the shared document preset or Factory values. The normal
**This Document** profile belongs to each editor. Its settings are never
published to visitors. To troubleshoot a failure in a single-account session,
include the failed Apps Script execution's function name and error message,
and say whether Texts search worked.

For maintainers of a bound test Doc, an optional document property named
`sefaria_shared_startup_preset` stores shared preview values as a JSON object.
For example, its value can be
`{"output_mode_default":"both","bilingual_layout_default":"he-top","source_notes_mode":"separate"}`.
Set it in that document's Apps Script project using
`PropertiesService.getDocumentProperties()`. Each omitted or invalid value
uses the Factory setting. This preview does not save settings or insert text.

- [Google Apps Script account troubleshooting](https://developers.google.com/apps-script/guides/support/troubleshooting#issues_with_multiple_google_accounts)
- [Authorization for Editor add-ons](https://developers.google.com/workspace/add-ons/concepts/editor-scopes)

## Repository structure

### Apps Script implementation

All Google Apps Script source files live under `apps-script/` (clasp rootDir):

- `apps-script/server/*.gs` — server logic, one file per domain: `menu.gs` / `menu-layout.gs` (menu and dialogs), `sefaria-fetch.gs` and `search.gs` (Sefaria API), `source-text.gs` (edition-aware processing of source HTML; generates `shared/source-text.html`), `insertion.gs` (writing sources into the document), `insertion-target.gs` (where an insert goes) and `transliterated-title.gs` (the transliteration column's title), `document-actions.gs` (linking, divine-name transforms, insert from selection), `linker-prefilter.gs` and `citation-abbreviations.gs` (linker support), `preferences.gs`, `document-preferences.gs`, `factory-preferences.gs`, `settings-file.gs` (Import/Export) and `settings-profiles.gs` (profiles), `first-run.gs` (first-run setup and the Simple / Everything interface), `hebrew-fonts.gs` (fallback fonts for Hebrew marks), `text-processing.gs`, `sheets.gs`, `lexicon.gs`, `utils.gs`. Generated, never hand-edited: `hebrew-font-coverage.gs`, `mishneh-torah-sections.gs`, `proper-names.gs` (see `tools/`).
- `apps-script/triggers.gs` — the `onInstall` / `onOpen` simple triggers (kept at the root on purpose; see the file header).
- `apps-script/appsscript.json` — Apps Script project manifest.
- `apps-script/attribution.gs` — dual-mode (Apps Script + Node test) helper for translation/source attribution.
- `apps-script/config.gs` — `DEV_FLAGS` object.
- `apps-script/gematriya.gs` — gematriya numerals.
- `apps-script/migrations.gs` — schema-versioned `UserProperties` migrations keyed by `prefs_schema_version`.
- `apps-script/surprise-me-feature.gs` — "surprise me" random-reference feature.
- `apps-script/transliteration.gs` — Hebrew→Latin transliteration engine with biblical-dagesh mode.
- `apps-script/ui_core.gs` — shared UI-side helpers.
- `apps-script/sidebar.html` — main sidebar entry template (composes `sidebar/js/*.html` partials).
- `apps-script/preferences.html` + `apps-script/preferences/` — preferences dialog entry template and its CSS/JS partials.
- `apps-script/surprise-me.html` + `apps-script/surprise-me/` — surprise-me dialog.
- `apps-script/first-run-setup.html` + `apps-script/first-run-setup/` — the first-run setup dialog.
- `apps-script/linker-results.html` — the Link Texts with Sefaria review dialog.
- `apps-script/startup-fallback.html` — the read-only settings preview shown when personal settings can't be read.
- `apps-script/help-modal.html`, `feedback-modal.html`, `session-library-modal.html`, `gematriya-count.html`, `release-notes.html` — standalone modal dialogs.
- `apps-script/css/` — tokens and component styles composed via `include()`.
- `apps-script/shared/` — partials shared by the entry templates: `ui/` (head and core client helpers), `css/` (including `native-controls`), `composition-card/`, `insertion-options/`, `fonts/`, `surprise-me/` and the generated `source-text.html`.

### The Slides add-on (started, not yet run in Google Slides)

`apps-script-slides/` is a second add-on, for Google Slides: its own Apps Script project, with its own manifest and scopes. It has the Texts sidebar, with the Session Library for texts, and inserts one source into a text box. It has been tested only against stand-ins for Google Slides, and has never been pushed or run there.

- `apps-script-slides/server/` and `slides/` — its own code: placement, the insert, the overflow warning, the menu, Preferences.
- `apps-script-slides/core/` — the Docs add-on's Docs-free files, **generated** by `node tools/sync-core.js` from `tools/core-manifest.json`. Edit the file under `apps-script/` and run the tool; never edit `core/`.
- `apps-script-slides/slides/` — its own pages: the sidebar overlay (what Slides hides), Preferences, the length warning, and Help.
- [`docs/slides-user-guide.md`](./docs/slides-user-guide.md) — how to use it.
- [`docs/slides-addon.md`](./docs/slides-addon.md) — what is built, the design, the path to 1.0, and the live checks still to be made.
- [Try the Slides add-on](#try-the-slides-add-on) — how to install it as a test deployment.

### Documentation

- [`docs/CHANGELOG.md`](./docs/CHANGELOG.md) - User-facing changes by release.
- [`docs/walkthroughs/`](./docs/walkthroughs/README.md) - The end-user guide ([`google-docs-walkthrough.md`](./docs/walkthroughs/google-docs-walkthrough.md)) and five scripts for live demos.
- [`docs/live-test-checklist-2.0.0.md`](./docs/live-test-checklist-2.0.0.md) - The manual pre-release pass in a real Google Doc.
- [`docs/PRIVACY.md`](./docs/PRIVACY.md) - Privacy policy. The add-on links to Sefaria's terms of service.
- [`docs/for-sefaria/`](./docs/for-sefaria/README.md) - For Sefaria: the review notes and what is left to publish it under Sefaria's name, the Marketplace console package and release procedure, the draft upgrade notice and the store assets.
- [`docs/sefaria-api-migration.md`](./docs/sefaria-api-migration.md) - How the add-on uses Sefaria's APIs, including the Texts v3 migration.
- [`docs/architecture.md`](./docs/architecture.md), [`docs/regression-log.md`](./docs/regression-log.md), [`docs/versioning.md`](./docs/versioning.md) - For contributors.
- [`docs/slides-user-guide.md`](./docs/slides-user-guide.md) - Using the Slides add-on: the end-user guide behind its Help.
- [`docs/slides-addon.md`](./docs/slides-addon.md) - The Slides add-on: design, state, the path to 1.0 and pending live checks.
- [`docs/archive/`](./docs/archive/README.md) - Earlier planning documents, historical only.

### Tooling

- [`environment.yml`](./environment.yml) - micromamba / Miniconda environment for the development tools (see [Development tools](#development-tools)).
- [`pre_clasp_qc.sh`](./pre_clasp_qc.sh) - Checks that must pass before `clasp push`.
- `tools/clasp/` - The pinned clasp and the optional deploy workflow ([README](./tools/clasp/README.md)).
- `tools/hebrew-font-coverage/`, `tools/mishneh-torah-sections/`, `tools/proper-names/`, `tools/font-metrics/` - Generators for the generated `.gs` files, each with its own README.
- `tools/sync-core.js`, `tools/core-manifest.json` - Copy the files the Slides add-on shares into `apps-script-slides/core/` (`--check` reports any difference).
- `tools/check-sefaria-v3.js` - Opt-in live checks against Sefaria (`node tools/check-sefaria-v3.js`).

### Tests
- `test/tests/*.test.js` - Unit tests for server logic (insertion, attribution, preferences and migrations, Hebrew display and divine names, linker, search normalization, the HTML sanitizer, triggers), loading the real `.gs` files via `vm`.
- `test/ui/*.test.js` - Template, contract and snapshot tests for the sidebar and dialog entry points.
- `test/helpers/` - Stand-ins for `SlidesApp`, for the Slides add-on's tests.
- Run everything with `npm ci && npm test` from the repo root. `CLAUDE.md` lists every test file and the expected count.

## Development workflow

### 1) Make a focused change

- Keep changes small and PR-friendly.
- Prefer pure helpers for logic that can be tested outside Google Docs APIs.
- Avoid adding local infrastructure that tries to emulate `DocumentApp`.

### 2) Run local unit tests

Prerequisite: Node.js 22 (what CI uses); see [Development tools](#development-tools).

```bash
npm ci    # once per checkout; installs the test-only devDependency
npm test
```

Local tests cover logic and templates; they do not emulate Google Docs.

### 3) Manual validation in Apps Script

Before opening a PR, validate in your own Apps Script test project and a test Google Doc (see [Try it before it is published](#try-it-before-it-is-published)).

Recommended manual validation includes:

- unified search/find flow works,
- result selection and collapse behavior works,
- Source / Translation / Source with Translation insertion works,
- bilingual layout options work,
- Vowels / Cantillation toggles work,
- translation details behavior works,
- linking features work,
- preferences persist and affect insertion correctly,
- divine-name transforms behave as expected.


### 4) Local testing details

Local tests cover logic that can run outside Google Docs — formatting,
preferences and migrations, text processing, the linker's pre-filter — plus
contract and snapshot tests of the HTML templates.

They do **not** attempt to emulate Google Docs `DocumentApp`, cursor behavior, selection behavior, or table insertion APIs.

This keeps local testing fast and maintainable while still guarding against regressions in isolated logic.

### 5) Contribution guidelines

Open small, reviewable PRs where possible.

Include:

- what changed,
- why,
- local test results,
- manual validation notes.

For formatting or insertion changes, include before/after examples or screenshots when possible.

## Licensing

The source code in this repository is licensed under the [MIT License](./LICENSE.md).

This repository is a release candidate offered to Sefaria; it is an official
Sefaria release only once Sefaria publishes it.
Texts and metadata retrieved from Sefaria may carry separate attribution,
copyright, or reuse terms depending on the source text.
