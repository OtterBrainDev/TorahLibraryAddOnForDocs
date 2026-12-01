# First-Run Setup and Simple Mode: Design

> **Status:** Implemented (steps 1–4 of §13). Release (step 5) pending.
> **Target release:** 2.0.0, the first Marketplace release
>
> Where the implementation differs from the first draft, the text below says
> what was built and why; §14 lists the differences in one place.
> **Preference schema:** 19 → 20

---

## 1. Summary

New users answer a few questions the first time they use the add-on. The answers
do two different things, and the design keeps them apart:

1. **Content defaults:** how an inserted source looks. Hebrew and/or translation,
   layout, vowels, divine-name practice, translation language. Every user needs
   these, beginner or expert.
2. **Interface mode:** how much of the add-on you see. **Simple** or **Full**.
   It controls the menu, the sidebar's secondary controls, and which Preferences
   tabs are shown.

There is no "Beginner / Intermediate / Pro / Custom" tier stored anywhere. The
setup writes ordinary preference values once. After that, the user's settings
are just their settings. "Custom" is what you have the moment you change one.

### Goals

- A rabbi or teacher who is not comfortable with software can insert a correctly
  formatted source within a minute of installing, without seeing the linker,
  corpus ordering, emphasis mapping or per-language typography.
- The divine-name choice, a halachic and communal decision, is asked explicitly
  instead of being buried in a settings tab.
- Nobody who already uses the add-on loses a feature, a menu item or a control
  they did not choose to give up (CLAUDE.md hard rules 1 and 2).

### Non-goals

- No feature gating, licensing or paid tiers.
- No change to what Full mode looks like: Full mode is exactly today's add-on.
- No change to insertion output for anyone who clicks through setup without
  changing an answer.

---

## 2. Why two modes, not four tiers

- **Expertise in the texts and comfort with software are different skills.**
  The core audience includes rabbis who are expert in the texts and uneasy with
  software. "Beginner" insults them; "Pro" scares them off features they'd use.
  So setup asks *what you will do*, not *how good you are*.
- **"Intermediate" has no stable definition.** Each boundary between tiers
  becomes a support question ("where did X go?").
- **Every UI variant multiplies the test surface.** The entry templates have
  byte-for-byte snapshots and selector contracts. Two modes doubles them; four
  would quadruple them.

---

## 3. Who sees setup, and when

`onInstall` is **not** a reliable trigger. It only fires when a user installs
from inside a document. Installs from the Marketplace website, and installs an
admin pushes to a whole organization, never run it. So setup is driven by a
stored flag, checked on first use.

| User | How we can tell | Setup shown? | Interface mode |
| --- | --- | --- | --- |
| New, installed from inside a document | `onInstall` fires; no schema stored | Yes, straight after install (replaces the Release Notes dialog) | Chosen in setup |
| New, installed from the Marketplace website or by an admin | No schema stored at first open | Yes, the first time they open the sidebar | Chosen in setup |
| Upgrader from the current add-on (schema 1–19) | Schema stored | **No** | Full, set by migration |
| Someone coming from Sefaria for Google Docs | A separate add-on with separate storage, which stores no preferences anyway: no schema stored, so a new user here | Yes; screen 1 has "I've used Sefaria for Google Docs" | Chosen in setup; dismissing keeps Full |
| Legacy user of the original published add-on | No schema stored (that add-on stored no preferences), so indistinguishable from a new user | Yes; as a new user (no settings to keep, so no "Keep my settings") | Chosen in setup; dismissing keeps Full |

Help's *Coming from Sefaria for Google Docs* topic and walkthrough 4 are for
the first of those two rows: where that add-on's three commands went, and what
works differently (divine names replaced on insert, the credit line, reviewed
linking).

The last row is why **the code default for the interface mode is Full, not
Simple.** Legacy users look exactly like new ones, so nobody can be put into
Simple mode without choosing it. (Hard rule 2: a default that turns off what an
existing user had is the regression this project has already paid for.)

### Trigger points

- **`onInstall`**: after seeding preferences and building the menu, open the
  setup dialog instead of Release Notes when setup is pending. Today
  `releaseNotesPopup` has no other entry point (no menu item, no Help link), so
  this change adds a "What's new" link to the Help dialog to keep it reachable.
- **Sidebar open** (`openSharedSidebar_`): if setup is pending, show the sidebar
  and then the setup dialog over it. Dialogs and sidebars can be open together.
- **Insert Source from Selection** and the other quick actions **never** wait on
  setup. Someone who highlights a citation and runs the menu item gets the
  insert, with today's defaults.
- **Dismissing** the dialog (close button, Escape or "Skip for now") keeps
  Full mode and changes nothing. It never reappears by itself. Google's dialog
  close button gives the page no callback, so setup is marked done **as soon as
  it is shown** (`maybeShowFirstRunSetup_`) rather than when it is dismissed.
- **Help → Re-run Setup Wizard** reopens it with Keep Current Preferences or
  Reset to Add-on Defaults. Reset changes active settings only, retaining named
  profile snapshots and the upload acknowledgement.

---

## 4. The setup screens

The dialog is a new modal entry template, about 640 × 600. Three short screens
and a done screen. A progress indicator ("1 of 3") and a **Back** button on
every screen.

**Principle: every screen's preselected answer is the user's current value.**
For a new user that is the code default. Clicking **Continue** through every
screen without touching anything changes no content preference. Only the
interface-mode choice on screen 3 writes something new.

### Screen 1: "What will you mostly use Torah Library for?"

One choice, large cards with an icon and one line each:

| Card | Line under it |
| --- | --- |
| **Quoting sources in my writing** | Divrei Torah, sermons, newsletters, emails |
| **Preparing source sheets** | Classes, shiurim, study partners |
| **Academic writing** | Papers, articles, books with citations |
| **I've used Sefaria for Google Docs 1.0** | Continue applies the familiar preset immediately; no further customization screens |
| **Keep my settings** *(only with settings to keep)* | I've set up Torah Library before; change nothing |

**Keep my settings** skips to the done screen with no changes. It is hidden
unless the person has settings of their own (`hasSavedSettings`, from
`firstRunHasSavedSettings_` in `server/first-run.gs`): setup was finished or
dismissed before (Help → Run setup again), or a stored setting differs from
its default. At install nobody has any (onInstall seeds the defaults, and
Sefaria for Google Docs stores none), so a first run never offers it. It
replaced "I've used Torah Library before" on screen 1 (2026-11), which no one
installing could truthfully pick. A future upgrade that wants to show setup
to existing users again sets `first_run_setup` back to `pending` in a
migration; their own settings make the card appear.

The other answers only change which answers are **preselected** on screens 2
and 3 (see §5). They write nothing on their own.

### Screen 2: "How should sources look?"

A live preview of **Deuteronomy 6:4** sits at the top and updates as the user
answers. The verse has both יהוה and אלהינו, so the divine-name answers are
visible in the preview. The sample text is bundled in the template: the
preview needs no network request and no RPC.

1. **Show:** Hebrew and translation · Hebrew only · Translation only
   → `output_mode_default` (`both` / `he` / `en`)
2. **Arrangement** (only when "Hebrew and translation" is chosen):
   Side by side, Hebrew on the right · Hebrew above the translation
   → `bilingual_layout_default` (`he-right` / `he-top`). `he-left` stays
   available in Preferences; it is not offered here.
3. **Vowels:** Always · Only in Tanakh · Never
   → `nekudot` + `nekudot_filter` (`always` / `tanakh` / `never`)
4. **Cantillation marks (trope):** On · Off → `teamim`
5. **God's name:** each row with an on/off switch and the substitute,
   exactly as in Preferences:
   - יהוה → `meforash_replace`, `meforash_replacement` (default on, יי)
   - אלהים → `elodim_replace`, `elodim_replacement` (default off, אלוקים)
   - יה → `yaw_replace`, `yaw_replacement` (default off, קה)
   - God (in translations) → `god_replace`, `god_replacement` (default off, G-d)

   One line of help text: "Many communities avoid writing God's name in full on
   paper that may be thrown away. Choose what your community does."
6. **Translation language:** a short dropdown of the languages Sefaria
   translates into, English first → `preferred_translation_language`.

### Screen 3: "How much do you want to see?"

Two cards, each with a small screenshot of the sidebar in that mode:

- **Simple:** "Search, preview, insert. Everything else is one click away."
- **Everything:** "Every tool and setting, including Link Texts, Voices and
  Lexicon."

→ `ui_mode` (`simple` / `full`). Preselected from screen 1 (§5). Independent Voices and Lexicon checkboxes are available on ordinary paths; neither is forced on by Everything.

### Done screen

"You're set." Then three lines:

- "Open the sidebar from Extensions → Torah Library → Texts."
- "Highlight a reference like *Genesis 1:1* and choose **Insert Source from
  Selection**."
- "Change any of this in Preferences. Run setup again from Help."

And one button: **Start** (closes the dialog and focuses the sidebar's search).

---

## 5. What each answer preselects

For ordinary paths, screen 1 proposes answers on screens 2 and 3. The legacy
1.0 choice is the exception: Continue applies the preset and closes setup.
Keep Current Preferences on rerun prevents purpose-based overrides.

| Screen 1 answer | Screen 2 preselection | Screen 3 preselection |
| --- | --- | --- |
| Quoting sources in my writing | Current defaults, except **Arrangement: Hebrew above** (`he-top`), which pastes more cleanly into prose and email | Simple |
| Preparing source sheets | Current defaults (side by side, Hebrew on the right) | Simple |
| Academic writing | Current defaults | Everything |
| I've used Sefaria for Google Docs 1.0 | Skipped: applies familiar active defaults immediately, including bilingual Hebrew-right, automatic divine-name substitution off and quiet linking | Simple; Voices/Lexicon off |
| Keep my settings (only with settings to keep) | (screens skipped) | No changes |

The "quoting" preset's move to `he-top` is the only place a preset differs
from today's defaults. A preset never overrides a field the user already
changed by hand on screen 2 or 3.

A deliberate omission: the presets do **not** touch `insert_citation_default`,
`link_texts_default`, `source_title_heading`, fonts, colours or emphasis.
Those stay at the code defaults until the user changes them in Preferences.
That keeps the preset table short enough to reason about and test.

---

## 6. What Simple mode changes

Simple mode **hides**; it never removes. In Preferences, "Show advanced
settings" shows what it hides; in the sidebar, the **Interface** switch in
Preferences (§7) does, and turns Simple mode off at any time.

### Menu

Simple mode writes a `menu_layout`: the default layout with
`"hidden": ["voices", "lexicon", "quick_actions_sidebar", "gematriya_count",
"surprise_me"]` (`getSimpleMenuLayout_`). What remains is
Texts, Insert Source from Selection, and Quick Actions ▸ Transform Divine Names,
Link Texts with Sefaria, and Unlink Sources. Preferences and Help are appended by the menu
builder as always. Because the items are `hidden`, not removed, turning them
back on in the Menu Bar tab puts each one back in its usual place.

**Switching modes and a customized menu:**

- Switching **to** Simple saves the user's existing `menu_layout` (if any) in
  `menu_layout_before_simple` and writes the Simple layout.
- Switching **back** to Full restores that saved layout. If none was saved,
  `menu_layout` is deleted, which falls back to the code default (an unset
  layout tracks new menu items; see `migrateToV10_`).
- If the user edits the menu while in Simple mode, their edit wins: switching
  to Full keeps it, and Preferences says so ("Your menu was kept as you arranged
  it"). **Restore default menu** in the Menu Bar tab is one click from there. A
  question at switch time was dropped: the switch takes effect at once, and a
  second dialog for a rare case was not worth its weight.

**Known limitation:** in a document where the add-on has not been used yet,
`onOpen` runs in `AuthMode.NONE` and cannot read preferences. Apps Script shows
the default (full) menu there until the user uses the add-on in that document.
The customizable menu already has this limitation; Simple mode inherits it.

### Sidebar

| Element | Simple | Full |
| --- | --- | --- |
| Search box, Hebrew keyboard, recent sources, results, source card | Shown | Shown |
| **Insert** button | Shown | Shown |
| Translation language filter (`#translation-language-dropdown`) | Shown | Shown |
| Texts / Voices / Lexicon tabs (under the search box) | Shown (Voices and Lexicon each switchable in Preferences → Sidebar; see below) | Shown (same switches) |
| Sort (`#search-sort-mode`), Restore corpus menu | Hidden | Shown |
| **Insertion Options** button (under Add Source) and its panel | Shown | Shown |
| Footer: Session Library, Quick Actions panel, Preferences | Shown | Shown |
| Footer: Help, Feedback | Shown | Shown |
| Experimental (🧪) | Hidden | As today (off unless enabled) |

There is no "More options" disclosure (removed in 2026-10 at the owner's
request): what Simple mode hides (the result sort and Restore Corpus) comes
back with Preferences → Interface → Everything.

**Preferences → Sidebar (schema v29, 2026-11).** Simple mode first hid the
Texts / Voices / Lexicon tabs while in Texts (decision 3 in §12). At the
owner's request they now show in both interfaces, and a *Sidebar* tab in
Preferences (both interfaces, saved with Save) chooses what the sidebar
shows: the Voices and Lexicon tabs (`show_voices_tab`, `show_lexicon_tab`;
Texts has none), the Quick Actions buttons (`sidebar_quick_actions_hidden`)
and, in Everything, the Insertion Options controls (`sidebar_options_hidden`;
a hidden one uses the saved default). Everything defaults to shown, and
`migrateToV29_` stores that for every upgrader (hard rule 2). The sidebar
hides by CSS only (`css/components/sidebar-controls`), from attributes on its
root that `openSharedSidebar_` prints, so nothing switched off is painted,
and `syncSidebarControls` updates after a save. A switched-off tab still
shows while it is the open one (its menu item can open it); the sidebar
never reopens on one by itself (`resolveSidebarOpenMode_`). With both tabs
off the bar goes, unless 🧪 sits beside Texts (Everything only); with all
three Quick Actions off, 🏃 goes and its row closes up. A switched-off tab
also takes its *Insertion Defaults* sub-tab in Preferences with it. The
menu is separate: Menu Bar arranges it.

Everything also has **settings profiles** beside the Preferences tabs
(`server/settings-profiles.gs`; see `docs/architecture.md`, Storage layers).

Implementation: a `data-ui-mode="simple"` attribute on the sidebar root, with CSS
in the sidebar's own stylesheet. **Hidden by CSS only**, never removed from the
DOM, so selector contracts, RPC wiring and event bindings are unchanged in both
modes.

### Preferences dialog

| Tab | Simple | Full |
| --- | --- | --- |
| Insertion | Shown | Shown |
| Search | Hidden | Shown |
| Linking | Hidden | Shown |
| Menu Bar | Shown | Shown |
| ⇅ Import/Export (modal beside Interface) | Current preferences | Select a profile; optional shared settings |
| Experimental | Hidden | As today |

Inside the Insertion tab's card, the per-language translation typography and
the emphasis-mapping sections are hidden too. (There was a Fonts tab when this
was written; its settings now sit beside what they style.)

The Interface switch is the only control for this. A "Show advanced settings"
switch used to reveal the hidden tabs for one dialog session without changing
`ui_mode`; it did what switching to Everything does, so it was removed
(2026-11). A link straight to a hidden tab (`PREF_NAVIGATE_TAB`) still shows
the hidden tabs for that dialog only. Switching keeps unsaved values and
unsaved Menu Bar edits, and reaches an open sidebar through `localStorage`
(`sefariaUiMode`) instead of asking for a refresh, which cleared the sidebar's
session settings.

---

## 7. Data model

### New preference keys

| Key | Values | Code default | In `SETTINGS` (client-writable)? |
| --- | --- | --- | --- |
| `ui_mode` | `simple` / `full` | `full` | **No.** Written only by `setUiMode` and `completeFirstRunSetup`, which move the menu with it |
| `first_run_setup` | `pending` / `done` | `pending` | **No.** Written only by the setup RPCs and the migration |
| `menu_layout_before_simple` | JSON layout or empty | `""` | **No.** Written only when the mode switches |

Why `first_run_setup` defaults to `pending` and still upgrades safely:
`seedDefaultPreferences_` writes it only for users with **no** schema stored
(new users and legacy published-add-on users). Upgraders already have a schema,
and the v20 migration marks them `done` before they ever see the flag.

None of the three is in `SETTINGS`. "Reset to defaults" in Preferences
cannot send an existing user back through setup or flip their interface, and
the `setPreferences` filter (pinned by `set-preferences.test.js`) keeps the
client from writing them. `ui_mode` was first planned as a `SETTINGS` key, but a
write through `setPreferences` would change the mode without moving the menu;
`setUiMode` is the one way to change it. The sidebar and Preferences read it from
their template (`template.uiMode`), not from the preferences payload.

### Migration v20

```js
/**
 * V20: introduces `ui_mode`, `first_run_setup` and `menu_layout_before_simple`.
 * Everyone with a schema already uses the add-on: they get Full mode (exactly
 * what they have now) and are never shown first-run setup. A stored value is
 * never overwritten. Users with no schema were seeded by
 * seedDefaultPreferences_ before this runs, so they keep `pending`.
 */
function migrateToV20_(userProperties) {
  if (userProperties.getProperty('ui_mode') == null) {
    userProperties.setProperty('ui_mode', 'full');
  }
  if (userProperties.getProperty('first_run_setup') == null) {
    userProperties.setProperty('first_run_setup', 'done');
  }
  if (userProperties.getProperty('menu_layout_before_simple') == null) {
    userProperties.setProperty('menu_layout_before_simple', '');
  }
  return true;
}
```

The ordering matters and must be pinned by a test: for a no-schema user, the
driver seeds defaults (`first_run_setup = pending`) **before** running
migrations, so v20's `done` never overwrites it.

`menu_layout_before_simple` is seeded and migrated as `""` ("no layout of your
own"), which is what it means until the user first switches to Simple.

### The one commit that ships the keys

Per `docs/versioning.md` §2, in a single commit:

- defaults in `getDefaultPreferences()`;
- `migrateToV20_` and its call in `runUserPreferenceMigrationsIfNeeded_`;
- `PREFS_SCHEMA_CURRENT_ = '20'`;
- `prefsSchemaVersion: 20` in `docs/VERSION.json`;
- a CHANGELOG entry under **Unreleased** that says, first sentence: existing
  users keep the full interface and never see setup.

The add-on version itself (2.0.0, and the surfaces `VERSION.json` lists) moves
at release, as for schemas 17–19: `versioning.md` §5 keeps version bumps out of
feature commits.

---

## 8. Server side

A new file, `apps-script/server/first-run.gs`. The preset logic is a pure
function, so Node tests can load the file on its own, like `menu-layout.gs`.

| Function | Reachable from `google.script.run`? | Arity | Purpose |
| --- | --- | --- | --- |
| `openFirstRunSetup` | Yes (Help → "Run setup again") | 0 | Shows the setup dialog |
| `completeFirstRunSetup` | Yes | 1 | Takes the answers as JSON, writes the ones that change something, sets `first_run_setup = done`, rebuilds the menu |
| `setUiMode` | Yes (Preferences Interface switch) | 1 | Switches mode, handles the menu save and restore in §6, rebuilds the menu |
| `releaseNotesPopup` | Yes (Help → About → "What's new") | 0 | Existed already; newly reachable from the client |
| `firstRunAnswersFromPreferences_` | No (pure) | 1 | Stored values → the answers setup preselects |
| `planFirstRunPreferences_` | No (pure) | 2 | Answers + stored values → only the writes that change something. Drops unknown keys and invalid values |
| `planUiModeSwitch_` | No (pure) | 2 | The writes a mode switch implies, including the menu save and restore |
| `maybeShowFirstRunSetup_` | No | 0 | Called by `onInstall` and `openSharedSidebar_`: runs migrations, shows setup if pending, marks it done |
| `getUiMode_` | No | 0 | Read into the sidebar and Preferences templates |

The current answers are embedded in the dialog's template config, so the
planned `getFirstRunSetupData` round trip is not needed. `dismissFirstRunSetup`
is not needed either, since setup is marked done when shown (§3).

Every new public function goes into `docs/rpc-surface.json` in the same commit
(hard rule 8).

`completeFirstRunSetup` validates against an allowlist: only the keys listed in
§4 can be written, and each value must be one the matching Preferences control
can produce. Anything else is dropped, never stored. Logging follows hard rule
7: log `error.message` only, never the answers.

The sidebar and Preferences get the mode as a template variable
(`template.uiMode`), printed into a `data-ui-mode` attribute, so it applies
before the first paint and `getSidebarBootstrapData` keeps its shape.

---

## 9. Client side

- **New entry template** `apps-script/first-run-setup.html`. It includes
  `shared/ui/head` and `shared/css/native-controls`, carries the shared
  Content-Security-Policy, and takes colours and spacing from
  `apps-script/css/tokens.html`, with no inline token copies.
- **Preview:** the Deuteronomy 6:4 sample (Hebrew with vowels and trope,
  English) is embedded in the template. The preview applies the vowel, trope and
  divine-name choices client side. It must apply them the same way
  `text-processing.gs` does, so a test feeds the same input through both and
  compares (§10).
- **No `.innerHTML`:** the preview is built with `textContent` and
  `createElement`. If that turns out to be impractical, each assignment needs
  the justification comment of hard rule 5.
- **Accessibility:** each screen is a `fieldset` with a `legend`. Answer cards
  are native radio inputs styled as cards. Focus moves to the screen heading on
  Continue and Back. The preview is `aria-hidden`, since the answers already
  describe it.

---

## 10. Tests

New tests in `test/tests/`:

- `first-run-setup.test.js`
  - `planFirstRunPreferences_` maps each answer to the keys in §4 and drops
    unknown keys and invalid values.
  - Clicking through with the preselected answers writes no content key whose
    value differs from what is stored.
  - "Keep my settings" writes only `first_run_setup = done`, and is offered
    only to someone with settings to keep (`firstRunHasSavedSettings_`);
    "I've used Sefaria for Google Docs" presets both languages, Hebrew on
    the right, and Simple.
  - Showing setup marks it done; it is never shown to an upgrader.
  - The preview's client-side vowel, trope and divine-name rules give the same
    text as `text-processing.gs` for the Deuteronomy 6:4 sample.
- `migrations.test.js` additions
  - Schema 19 → 20: `ui_mode = full`, `first_run_setup = done`; existing values
    are kept.
  - No schema: seeding runs first, so `first_run_setup` ends `pending` and
    `ui_mode` ends `full`.
- `menu-layout.test.js` additions
  - The Simple layout normalizes cleanly and keeps Preferences and Help last.
  - Simple → Full restores a saved custom layout; with none saved, it falls back
    to the code default.
- `triggers.test.js` additions
  - `onInstall` opens setup, not Release Notes, when setup is pending; it opens
    Release Notes when setup is done (a reinstall).

New and updated UI tests in `test/ui/`:

- Template snapshots for `first-run-setup.html`, and for the sidebar and
  Preferences in Simple mode.
- `rpc-surface.json` entries for the new public functions.
- Selector contracts for the setup screens' answer inputs.
- `csp-coverage`, `native-controls` and `include-wiring` cover the new entry
  template automatically once it exists; confirm they do.

`docs/regression-log.md` gets a row only if one of these pins a bug that has
already happened. The upgrade rule in §3 is the divine-name regression's
pattern, so its migration test cites that row.

---

## 11. Marketing alignment

- **Marketplace listing:** the first screenshot shows the Simple flow:
  highlight *Genesis 1:1*, choose Insert Source from Selection, and the
  formatted source appears. Advanced features (Link Texts, side-by-side tables,
  Voices) come in later screenshots.
- **Copy by audience, not by tier:** the listing description and any landing
  page speak to the screen 1 audiences in their own words: day-school teachers,
  shul rabbis writing divrei Torah, students, academics. What the listing
  promises then matches the first thing each user sees.
- **Graduating users:** after a Simple-mode user's 25th insert, one tip in the
  sidebar: "Did you know Torah Library can link every citation in a document to
  Sefaria?" with **Show me** (opens Link Texts) and **Don't show tips**. Shown
  once. Counting inserts across sessions needs a stored counter, which means
  another preference key, migration and schema bump. So the tip is out of scope
  for 2.0.0 and listed in §12.

`docs/for-sefaria/marketplace-listing.md` and the store screenshots are updated in the
release that ships this, not before.

---

## 12. Decisions

The draft's open questions, settled as recommended when the design was
approved:

1. **The `he-top` preset for the "quoting" answer** (§5): kept.
2. **A new user who dismisses setup** keeps Full: a legacy user of the original
   add-on cannot be told apart from a new one. Revisit with feedback.
3. **Voices and Lexicon in Simple mode:** the tabs were hidden in Texts for
   every Simple user. Superseded in schema v29: they show in both interfaces,
   each with its own switch (§6, *Sidebar tabs*).
4. **The graduation tip** (§11): deferred to a later release.

---

## 13. Delivery plan

Each step is a separate commit that leaves `npm test` and `pre_clasp_qc.sh`
green.

1. **Keys and migration:** the single commit described in §7, with its tests.
   No UI reads the keys yet, so behaviour is unchanged for everyone.
2. **Server:** `first-run.gs`, the RPC surface entries, and the `onInstall` and
   sidebar triggers, behind `first_run_setup` (only new users are affected).
3. **Setup dialog:** the entry template, preview and tests.
4. **Simple mode:** sidebar and Preferences CSS, the Interface switch, menu
   save and restore, snapshots.
5. **Release:** CHANGELOG, `docs/live-test-checklist-2.0.0.md` (fresh install
   from inside a document, from the Marketplace website, an upgrade from a
   development build,
   and a no-schema legacy user), listing and screenshots.

---

## 14. Differences from the first draft

- `ui_mode` is not a `SETTINGS` key (§7); `setUiMode` is the only writer.
- Setup is marked done when shown, not when dismissed (§3), because the dialog
  cannot see its own close button. `getFirstRunSetupData` and
  `dismissFirstRunSetup` were dropped (§8).
- The mode reaches the sidebar and Preferences as a template variable, not a
  bootstrap field (§8).
- A menu rearranged in Simple mode is kept on switching back, with a note,
  instead of a question (§6).
- The version number (2.0.0) is set at the release (§7).

## Launch follow-up: legacy preset and explicit rerun

The version 1.0 choice now applies the documented familiar layout/menu and quiet linking in one step. Automatic divine-name substitution is off; current attribution and privacy safeguards are retained. Both optional tools are disabled and the Texts menu is Add Sources with Sefaria. Other paths expose Voices and Lexicon checkboxes independently. The rerun entry opens a keep/reset choice first. Keep preselects the current values without purpose-based overrides; Reset writes canonical active defaults, preserving named profile snapshots and the upload acknowledgement. No preference changes occur until the restart choice is confirmed. The former three-screen legacy description above is historical.

### Preferences follow-up

The mode switch is not Reset: explicitly disabled Voices/Lexicon are unavailable in the menu and its editor in either mode. The client updates the menu baseline separately so mode-driven menu changes do not mark unrelated unsaved edits as saved. Import/Export is a modal in both modes; named-profile transfers address snapshots without activating them. Shared settings are opt-in in Everything, and an import does not switch interface mode.
