// User preferences: defaults, account-level preferences (PropertiesService),
// and per-session overrides (CacheService). Session state has a 6-hour TTL.
// The `SETTINGS` array is the authoritative list of user-facing preference
// keys; every new key must be paired with a migration entry in migrations.gs.
// See AGENTS.md hard rule #1.

const SETTINGS = [
  "apply_sheimot_on_insertion",
  "elodim_replace",
  "elodim_replacement",
  "extended_gemara",
  "god_replace",
  "god_replacement",
  "hebrew_font",
  "hebrew_font_size",
  "auto_scale_hebrew",
  "hebrew_font_style",
  "include_translation_source_info",
  "include_transliteration_default",
  "insert_citation_default",
  "insert_sefaria_link_default",
  "link_texts_default",
  "link_sources_insert_after_linking",
  "linker_scan_mode",
  "linker_review_mode",
  "show_line_markers_default",
  "source_emphasis_mode",
  "source_notes_mode",
  "hebrew_font_color",
  "hebrew_font_background",
  "translation_font_color",
  "translation_font_background",
  "transliteration_font_color",
  "transliteration_font_background",
  "source_title_font_color",
  "source_title_font_background",
  "sefaria_link_font_color",
  "sefaria_link_font_background",
  "emphasis_bold_style",
  "emphasis_bold_color",
  "emphasis_bold_background",
  "emphasis_bold_font",
  "emphasis_italic_style",
  "emphasis_italic_color",
  "emphasis_italic_background",
  "emphasis_italic_font",
  "output_mode_default",
  "bilingual_layout_default",
  "bilingual_aligned_rows",
  "last_translation_languages",
  "last_translation_only_filter",
  "last_search_sort_mode",
  "last_search_relevance_sort",
  "search_corpus_order",
  "search_corpus_excluded",
  "lexicon_dictionary_order",
  "lexicon_dictionary_excluded",
  "voices_topic_order",
  "voices_topic_excluded",
  "hidden_translation_languages",
  "show_unavailable_translations",
  "search_as_you_type",
  "search_typing_pause",
  "meforash_replace",
  "meforash_replacement",
  "nekudot",
  "nekudot_filter",
  "experimental_features_enabled",
  "surprise_me_enabled",
  "teamim",
  "teamim_filter",
  "hebrew_punctuation",
  "translation_punctuation",
  "translation_font",
  "translation_font_size",
  "translation_font_style",
  "preferred_translation_language",
  "translation_language_typography",
  "transliteration_font",
  "transliteration_font_size",
  "transliteration_font_style",
  "transliteration_scheme",
  "transliteration_position",
  "transliteration_overrides",
  "transliteration_is_biblical_hebrew",
  "transliteration_biblical_dagesh_mode",
  "transliteration_divine_name",
  "versioning",
  "voices_insert_mode_default",
  "voices_translit_default",
  "lexicon_insert_mode_default",
  "yaw_replace",
  "yaw_replacement",
  "source_title_font",
  "source_title_font_size",
  "source_title_font_style",
  "source_title_heading",
  "sefaria_link_font",
  "sefaria_link_font_size",
  "sefaria_link_font_style",
  "insert_hebrew_sefaria_link_default",
  "hebrew_title_font",
  "hebrew_title_font_size",
  "hebrew_title_font_style",
  "hebrew_title_font_color",
  "hebrew_title_font_background",
  "hebrew_link_font",
  "hebrew_link_font_size",
  "hebrew_link_font_style",
  "hebrew_link_font_color",
  "hebrew_link_font_background",
  "sefaria_link_format_override",
  "hebrew_link_format_override",
  "sefaria_link_edition_label",
  "hebrew_link_edition_label",
  "citation_font",
  "citation_font_size",
  "citation_font_style",
  "citation_font_color",
  "citation_font_background",
  "search_mode",
  "show_voices_tab",
  "show_lexicon_tab",
  "sidebar_quick_actions_hidden",
  "sidebar_options_hidden",
  "menu_layout",
  "insert_from_selection_replace",
  "slides_insert_target",
  "slides_insert_warning_chars",
  "several_sections_translation"
];

//returns the user preference w.r.t. displaying the versioning dropdowns in the insertion module
function getVersioningPreference() {
  try {
    return snapshotProperties_().getProperty("versioning");
  } catch (error) {
    Logger.log(`The system has made a mach'ah: ${error.message}`);
    return true;
  }
}

function getDefaultPreferences() {
  return {
    // Divine-name substitution is on for every new user, יהוה only. (This used
    // to be an install-only override, so "Reset to defaults" turned it off.)
    apply_sheimot_on_insertion: true,
    elodim_replace: false,
    elodim_replacement: "אלוקים",
    extended_gemara: false,
    god_replace: false,
    god_replacement: "G-d",
    preferred_translation_language: "en",
    // Font and size default to EMPTY for every role: "match the document" —
    // take the font and size of the text at the insertion point (for a title
    // with a heading style, the heading's own).
    hebrew_font: "",
    hebrew_font_size: "",
    // New opt-in enlargement; existing documents retain their exact formatting.
    auto_scale_hebrew: false,
    hebrew_font_style: "normal",
    // Credit line (edition and license) under every inserted source. On by
    // default: many Sefaria texts are CC-BY / CC-BY-NC and require attribution.
    include_translation_source_info: true,
    include_transliteration_default: false,
    insert_citation_default: false,
    insert_sefaria_link_default: true,
    link_texts_default: false,
    // "candidates": only windows that look like they could hold a reference
    // are uploaded to /api/find-refs. "full": the entire document body is
    // uploaded, which is what this feature originally did.
    linker_scan_mode: "candidates",
    // What happens after the scan finds citations.
    //   "summary" (default): a count of what will be linked, plus a panel to
    //                        resolve any citation that matched more than one
    //                        source. Nothing is silently skipped.
    //   "full":              every match listed for review before anything is
    //                        applied.
    //   "quiet":             link the unambiguous ones, report counts, skip the
    //                        rest without asking — closest to the published
    //                        add-on's behaviour.
    linker_review_mode: "summary",
    link_sources_insert_after_linking: false,
    show_line_markers_default: true,
    // Edition-specific inline commentary: keep as marked, combine, or drop.
    // Verified profiles live in source-text.gs. Unknown editions keep all
    // words and formatting. Values retain their schema-v14 names.
    source_emphasis_mode: "keep",
    // Marked Sefaria footnotes: Separate (the default since 2026-11-25) keeps
    // markers and adds a labelled Notes section; Inline / Omit are the
    // alternatives. Preview and insertion share this policy.
    source_notes_mode: "separate",
    // Workflow defaults previously existed only in the controls' fallbacks.
    // Keep them here too so Reset, settings files and profiles agree.
    voices_insert_mode_default: "reference",
    voices_translit_default: "none",
    lexicon_insert_mode_default: "entry",
    // Colour and background are intentionally EMPTY by default: an empty
    // value means "leave the document's own formatting alone". Defaulting to
    // "#000000" would force black text on every user, including those with a
    // dark or themed document.
    hebrew_font_color: "",
    hebrew_font_background: "",
    translation_font_color: "",
    translation_font_background: "",
    transliteration_font_color: "",
    transliteration_font_background: "",
    source_title_font_color: "",
    source_title_font_background: "",
    sefaria_link_font_color: "",
    sefaria_link_font_background: "",
    // How the source's own emphasis is rendered. Identity by default: bold
    // stays bold, italic stays italic. Changing these lets a user map, say,
    // Steinsaltz's bolding to a colour instead, so the inserted passage
    // matches their own document conventions.
    emphasis_bold_style: "bold",
    emphasis_bold_color: "",
    emphasis_bold_background: "",
    emphasis_bold_font: "",
    emphasis_italic_style: "italic",
    emphasis_italic_color: "",
    emphasis_italic_background: "",
    emphasis_italic_font: "",
    output_mode_default: "both",
    bilingual_layout_default: "he-right",
    // "Line by line". Right–Left / Left–Right: true gives each line (verse)
    // its own table row, beside its translation. Stacked (schema 30): each
    // line, then its translation, going down the page. False keeps the whole
    // passage in one row, or one block per language, as inserts always were.
    bilingual_aligned_rows: false,
    last_translation_languages: JSON.stringify(["en"]),
    last_translation_only_filter: false,
    last_search_sort_mode: "relevance",
    last_search_relevance_sort: true,
    // Text-search corpus order / exclusions (JSON arrays of corpus keys).
    // "[]" order means the built-in order (direct match, near matches,
    // then Sefaria's library order); "[]" exclusions hides nothing.
    search_corpus_order: "[]",
    search_corpus_excluded: "[]",
    // Lexicon dictionaries, ordered and hidden like corpora (JSON arrays of
    // dictionary keys, LEXICON_DICTIONARY_CATALOG in shared/ui/state). "[]"
    // order is the built-in one; "[]" exclusions hides nothing.
    lexicon_dictionary_order: "[]",
    lexicon_dictionary_excluded: "[]",
    // Voices topic categories, ordered and hidden like corpora (JSON arrays
    // of topic keys, VOICES_TOPIC_CATALOG in shared/ui/state). "[]" order is
    // the built-in one; "[]" exclusions hides nothing.
    voices_topic_order: "[]",
    voices_topic_excluded: "[]",
    // Translation languages left out of the search language filter and the
    // translation version list (JSON array of codes). "[]" shows them all.
    hidden_translation_languages: "[]",
    // Translations with no text for the passage are left out of the version
    // list; true lists them greyed out instead (for diagnosing Sefaria data).
    show_unavailable_translations: false,
    // Preferences → Sidebar → Searching. Whether the sidebar searches by itself
    // when the reader pauses while typing (false: only Enter or the search
    // button searches), and how long it waits after the last keystroke, in
    // milliseconds (SEARCH_TYPING_PAUSES_ below).
    search_as_you_type: true,
    search_typing_pause: SEARCH_TYPING_PAUSE_DEFAULT_,
    meforash_replace: true,
    meforash_replacement: "יי",
    nekudot: true,
    nekudot_filter: "always",
    experimental_features_enabled: false,
    surprise_me_enabled: false,
    teamim: true,
    teamim_filter: "available",
    // Punctuation in the inserted Hebrew and in the translation. On (shown)
    // unless switched off; text-processing.gs strips it when "false".
    hebrew_punctuation: true,
    translation_punctuation: true,
    translation_font: "",
    translation_font_size: "",
    translation_font_style: "normal",
    // Translation formatting for particular languages (Preferences → Insertion,
    // the translation's Text font → Advanced), as JSON: {"fr": {font, size, style}, ...}.
    // "{}" means every language uses the Translation settings above. An empty
    // font or size in an entry also falls back to them.
    translation_language_typography: "{}",
    transliteration_font: "",
    transliteration_font_size: "",
    transliteration_font_style: "italic",
    transliteration_scheme: "traditional",
    // Where the transliteration goes in the side-by-side layouts: "below"
    // the Hebrew, in its column (what it has always done), or a column of
    // its own "left" or "right" of the Hebrew's. Stacked and Hebrew-only
    // inserts always put it below the Hebrew. normalizeTransliterationPosition_
    // in insertion-content.gs reads anything else as "below".
    transliteration_position: "below",
    transliteration_overrides: "{}",
    transliteration_is_biblical_hebrew: true,
    transliteration_biblical_dagesh_mode: "none",
    // How the transliteration writes the Name (יהוה and its substitutes), in
    // every style (schema 31): "HaShem", as it always has, or the reader's
    // own ("Adonai", "Adonoy", "Hashem", "G-d"...).
    transliteration_divine_name: "HaShem",
    versioning: true,
    yaw_replace: false,
    yaw_replacement: "קה",
    source_title_font: "",
    source_title_font_size: "",
    source_title_font_style: "normal",
    // Paragraph style for inserted titles: "normal" or "heading1".."heading6".
    // "normal" is what titles have always been.
    source_title_heading: "normal",
    sefaria_link_font: "",
    sefaria_link_font_size: "",
    sefaria_link_font_style: "underline",
    // The source (Hebrew) title has its own link switch and its own fonts, so
    // it can be set apart from the translation title. The keys above
    // (insert_sefaria_link_default, source_title_*, sefaria_link_*) are the
    // translation title's; schema v23 copies them here for upgraders, so
    // nothing changes until the user sets the two apart.
    insert_hebrew_sefaria_link_default: true,
    hebrew_title_font: "",
    hebrew_title_font_size: "",
    hebrew_title_font_style: "normal",
    hebrew_title_font_color: "",
    hebrew_title_font_background: "",
    hebrew_link_font: "",
    hebrew_link_font_size: "",
    hebrew_link_font_style: "underline",
    hebrew_link_font_color: "",
    hebrew_link_font_background: "",
    // Each title has its own font whether or not it is linked. "Hyperlink
    // formatting override" (true) formats a linked title with its linked
    // style (sefaria_link_* / hebrew_link_*) instead; false keeps the title's
    // own. True is how linked titles have always looked.
    sefaria_link_format_override: true,
    hebrew_link_format_override: true,
    // A linked title names the edition it links to: "Genesis 1:1
    // (Translation • The Koren Jerusalem Bible)". On, as linked titles always
    // were; off, a linked title is the reference alone. Schema v26.
    sefaria_link_edition_label: true,
    hebrew_link_edition_label: true,
    // The citation under an inserted source (edition and license). The
    // defaults are its look from before it could be set: 8 pt italic, in the
    // font of the text above it (an empty font or size keeps that text's,
    // rather than matching the text at the cursor).
    citation_font: "",
    citation_font_size: "8",
    citation_font_style: "italic",
    citation_font_color: "",
    citation_font_background: "",
    search_mode: "texts",
    // Preferences → Sidebar (schema v29). The sidebar's Voices and Lexicon
    // tabs, beside Texts under the search box: on, since every user has had
    // them (Simple mode hid them until v29). Off hides the tab with CSS only;
    // a menu item can still open that search, and its tab shows while it is
    // open. Texts has no switch.
    show_voices_tab: true,
    show_lexicon_tab: true,
    // The sidebar's Quick Actions buttons and Insertion Options controls the
    // user has hidden, as JSON arrays of ids (SIDEBAR_QUICK_ACTIONS_,
    // SIDEBAR_OPTION_CONTROLS_). "[]": every one shows, as it always has. A
    // hidden Insertion Options control keeps its effective value, including
    // an existing sidebar session override; visibility never resets a value.
    sidebar_quick_actions_hidden: "[]",
    sidebar_options_hidden: "[]",
    // Order and nesting of the add-on menu, edited from the Menu Bar tab. See
    // server/menu-layout.gs for the shape. Replaced `insert_from_selection_at_top`
    // in schema v10; the migration carries a pinned item over.
    menu_layout: getDefaultMenuLayoutJson_(),
    // Insert Source from Selection: true replaces the selected citation with
    // the inserted source (whose title is that same citation text); false
    // keeps the selection and inserts the source below it.
    insert_from_selection_replace: true,
    // Interface mode: "full" (every tool and setting) or "simple" (search,
    // preview, insert; the rest one click away). "full" is the default because
    // a user of the original published add-on has no stored schema and looks
    // exactly like a new user: nobody is put into Simple without choosing it
    // (AGENTS.md hard rule 2). Not in SETTINGS: written only by setUiMode and
    // completeFirstRunSetup, which keep the menu in step. See server/first-run.gs.
    ui_mode: "full",
    // "pending" until the user finishes or dismisses first-run setup. Seeded
    // only for users with no stored schema; migrateToV20_ marks every upgrader
    // "done". Not in SETTINGS, so "Reset to defaults" never re-runs setup.
    first_run_setup: "pending",
    // The menu_layout a user had before switching to Simple, restored when they
    // switch back ("" = they had none, i.e. the code default).
    menu_layout_before_simple: "",
    // Settings profiles (server/settings-profiles.gs): the index of the user's
    // named profiles and which one is in use, as JSON. "" = none made yet: the
    // settings in use are the only set. Not in SETTINGS: written only by the
    // profile functions, never by setPreferences or a settings file.
    settings_profiles: "",
    // The Slides add-on (apps-script-slides/; this file is shared with it).
    // Nothing in the Docs add-on reads either.
    // Where an insert goes when no text or text-capable element is selected:
    // "current_slide" (a new text box on the slide in view) or "new_slide"
    // (a blank slide after it, with a new text box).
    slides_insert_target: SLIDES_INSERT_TARGETS_[0],
    // Warn before an insert estimated to fill more of its box than this many
    // visible characters fill a full slide at the reference font
    // (apps-script-slides/server/slides-capacity.gs). Preferences' slider.
    slides_insert_warning_chars: String(SLIDES_WARNING_CHARS_.fallback),
    // Several sections inserted at once (schema 39): which translation each
    // gets. "most_coverage": the translation with the most sections first,
    // then the one with the most of the rest, and so on; "ask": the reader
    // ranks the translations in the sidebar's summary. One language, the
    // sidebar's; Sefaria's primary edition for the original either way.
    several_sections_translation: SEVERAL_SECTIONS_TRANSLATION_MODES_[0]
  };
}

// Preferences → Insertion → Several sections at once (schema 39).
var SEVERAL_SECTIONS_TRANSLATION_MODES_ = ['most_coverage', 'ask'];

// ── Search: searching as you type (schema 37) ─────────────────────────────
// The choices of Preferences → Sidebar → Searching → "Wait before searching",
// shown while "Search as you type" is on: milliseconds after the last
// keystroke. The sidebar's copy is searchTypingPauseMs in
// sidebar/js/event-bindings.
var SEARCH_TYPING_PAUSES_ = ['400', '800', '1200', '1600'];
var SEARCH_TYPING_PAUSE_DEFAULT_ = '800';

// ── Slides add-on settings (schema 36) ────────────────────────────────────
var SLIDES_INSERT_TARGETS_ = ['current_slide', 'new_slide'];
var SLIDES_WARNING_CHARS_ = { min: 200, max: 4000, step: 50, fallback: 1000 };

/** "current_slide" or "new_slide"; anything else is "current_slide". */
function normalizeSlidesInsertTarget_(value) {
  var target = String(value == null ? '' : value).trim();
  return SLIDES_INSERT_TARGETS_.indexOf(target) >= 0 ? target : SLIDES_INSERT_TARGETS_[0];
}

/** Whether `value` is a position of the warning slider: 200 to 4000 in steps of 50. */
function isSlidesWarningChars_(value) {
  var text = String(value == null ? '' : value).trim();
  if (!/^\d{3,4}$/.test(text)) return false;
  var chars = Number(text);
  return chars >= SLIDES_WARNING_CHARS_.min && chars <= SLIDES_WARNING_CHARS_.max &&
    chars % SLIDES_WARNING_CHARS_.step === 0;
}

/** The stored warning length as a number; anything the slider cannot hold is 1000. */
function normalizeSlidesWarningChars_(value) {
  return isSlidesWarningChars_(value) ? Number(String(value).trim()) : SLIDES_WARNING_CHARS_.fallback;
}

// ── Sidebar controls (Preferences → Sidebar) ──────────────────────────────
// What the sidebar shows, apart from what Simple mode hides:
//   - its result tabs: "texts", always, then "voices" and "lexicon" unless
//     switched off (show_voices_tab, show_lexicon_tab). A missing value counts
//     as on, since every user has had both tabs (migrateToV29_);
//   - the Quick Actions (🏃) buttons and the Insertion Options controls the
//     user hid (sidebar_quick_actions_hidden, sidebar_options_hidden: JSON
//     arrays of the ids below; unknown ids are dropped).
// The sidebar prints these into its root's data-sidebar-tabs,
// data-quick-actions-hidden and data-options-hidden attributes
// (openSharedSidebar_), and its CSS hides by them, never removing anything
// (css/components/sidebar-controls). sidebar/js/mode-controller keeps a copy
// of these rules (sidebarControlsFromPreferences) for a save made while it is
// open, and Preferences' Sidebar tab lists the same ids; tests keep the three
// in step.
var SIDEBAR_TAB_SWITCHES_ = { voices: 'show_voices_tab', lexicon: 'show_lexicon_tab' };
var SIDEBAR_QUICK_ACTIONS_ = ['insert_from_selection', 'transform_divine_names', 'link_texts'];
var SIDEBAR_OPTION_CONTROLS_ = [
  'display', 'arrangement', 'citation', 'line_by_line', 'line_numbers',
  'source_link', 'vowels', 'cantillation', 'hebrew_punctuation', 'transliteration',
  'translation_link', 'translation_punctuation', 'commentary',
  'title_fonts', 'text_fonts'
];

function sidebarTabsFromPreferences_(prefs) {
  var p = prefs || {};
  var tabs = ['texts'];
  Object.keys(SIDEBAR_TAB_SWITCHES_).forEach(function (tab) {
    if (String(p[SIDEBAR_TAB_SWITCHES_[tab]]) !== 'false') tabs.push(tab);
  });
  return tabs;
}

/** The known ids in a stored JSON list, in catalog order; junk hides nothing. */
function sidebarHiddenIds_(raw, known) {
  var list = [];
  try { list = JSON.parse(String(raw == null || raw === '' ? '[]' : raw)); } catch (error) { list = []; }
  if (!Array.isArray(list)) list = [];
  return known.filter(function (id) { return list.indexOf(id) >= 0; });
}

function sidebarControlsFromPreferences_(prefs) {
  var p = prefs || {};
  return {
    tabs: sidebarTabsFromPreferences_(p),
    quickActionsHidden: sidebarHiddenIds_(p.sidebar_quick_actions_hidden, SIDEBAR_QUICK_ACTIONS_),
    optionsHidden: sidebarHiddenIds_(p.sidebar_options_hidden, SIDEBAR_OPTION_CONTROLS_)
  };
}

/**
 * The mode the sidebar opens in. A mode asked for by name (the Voices or
 * Lexicon menu item) is honoured even with its tab switched off: the menu is
 * the user's own (Menu Bar), and the tab shows while its search is open.
 * Otherwise the last mode used comes back only while its tab is on, so
 * switching a tab off never reopens the sidebar on it.
 *
 * @param {?string} requested  the mode a menu item named, or null
 * @param {string} last        the stored search_mode
 * @param {string[]} tabs      sidebarTabsFromPreferences_()
 */
function resolveSidebarOpenMode_(requested, last, tabs) {
  if (requested) return requested;
  var switchable = Object.prototype.hasOwnProperty.call(SIDEBAR_TAB_SWITCHES_, last);
  return switchable && (tabs || []).indexOf(last) < 0 ? 'texts' : last;
}

var SIDEBAR_CONTROL_KEYS_ = ['show_voices_tab', 'show_lexicon_tab', 'sidebar_quick_actions_hidden', 'sidebar_options_hidden'];

/** The sidebar's controls from storage, read once; everything shows if it can't be read. */
function getSidebarControls_() {
  try {
    var stored = snapshotProperties_();
    var prefs = {};
    SIDEBAR_CONTROL_KEYS_.forEach(function (key) { prefs[key] = stored.getProperty(key); });
    return sidebarControlsFromPreferences_(prefs);
  } catch (error) {
    return sidebarControlsFromPreferences_({});
  }
}

/**
 * The stored preferences as a read-only getProperty source, read from storage
 * once. Every reader here asks for dozens of keys; asking UserProperties for
 * each one made a Link Texts rerun ~310 separate storage reads in three
 * executions, two of them in parallel, and that rerun failed with "a server
 * error occurred while reading from storage ... RESOURCE_EXHAUSTED" (BUG-012).
 * One getProperties() call per reader is the same data. A `source` without
 * getProperties (preferenceOverlay_, which reads through this itself) is
 * returned as it is.
 */
function snapshotProperties_(source) {
  const properties = source || PropertiesService.getUserProperties();
  if (typeof properties.getProperties !== 'function') return properties;
  const all = properties.getProperties() || {};
  if (!source && typeof documentPreferencesKey_ === 'function') {
    const key = documentPreferencesKey_();
    if (key && all[key]) Object.assign(all, readDocumentPreferenceValues_(all[key]));
  }
  return {
    getProperty: function (key) {
      return Object.prototype.hasOwnProperty.call(all, key) ? all[key] : null;
    }
  };
}

function readUserPreferenceObject_(source) {
  const defaults = getDefaultPreferences();
  const preferences = snapshotProperties_(source);
  const out = {};
  for (let i = 0; i < SETTINGS.length; i++) {
    const key = SETTINGS[i];
    const storedValue = preferences.getProperty(key);
    out[key] = (storedValue !== null && storedValue !== undefined) ? storedValue : defaults[key];
  }
  return out;
}

function generateSidebarSessionId_() {
  return Utilities.getUuid();
}

function getSidebarSessionCacheKey_(sessionId) {
  return 'sidebar_session_' + String(sessionId || 'default');
}

function getSidebarSessionState(sessionId) {
  if (!sessionId) return {};
  const raw = CacheService.getUserCache().get(getSidebarSessionCacheKey_(sessionId));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (error) {
    return {};
  }
}

function setSidebarSessionState(sessionId, payload) {
  if (!sessionId) throw new Error('Missing sidebar session id.');
  const current = getSidebarSessionState(sessionId);
  const merged = Object.assign({}, current, payload || {});
  CacheService.getUserCache().put(getSidebarSessionCacheKey_(sessionId), JSON.stringify(merged), 21600);
  return merged;
}

function clearSidebarSessionState(sessionId) {
  if (sessionId) {
    CacheService.getUserCache().remove(getSidebarSessionCacheKey_(sessionId));
  }
  return true;
}

function getAccountPreferences() {
  return readUserPreferenceObject_(PropertiesService.getUserProperties());
}

function setAccountPreferences(preferenceObject) {
  setPreferences(preferenceObject || {});
  return getPreferences();
}

function saveSidebarSessionAsAccountDefaults(sessionId) {
  const sessionState = getSidebarSessionState(sessionId);
  setPreferences(sessionState || {});
  clearSidebarSessionState(sessionId);
  return getPreferences();
}

function getPreferences() {
  return readUserPreferenceObject_();
}

/**
 * A read-only stand-in for UserProperties: `overrides` first, the stored
 * preferences for every other key. For code that reads preferences with
 * getProperty (the Hebrew display filters) during a one-off insert whose
 * settings differ from the saved ones. Nothing is written.
 */
function preferenceOverlay_(overrides) {
  const values = overrides || {};
  let stored = null;
  return {
    getProperty: function (key) {
      if (Object.prototype.hasOwnProperty.call(values, key)) return String(values[key]);
      if (!stored) stored = snapshotProperties_();
      return stored.getProperty(key);
    }
  };
}

// Apps Script caps a single property value at 9 KB. Anything longer would fail
// inside setProperty anyway; rejecting it up front keeps the failure explicit.
const PREFERENCE_VALUE_MAX_CHARS_ = 9000;

// setPreferences is reachable from google.script.run, so its argument is
// untrusted: only keys in SETTINGS are stored (nothing else is ever read back
// through this path), and only primitive values of bounded size. Without this
// a caller could write internal state that lives in the same UserProperties —
// `linker_upload_acknowledged` (skips the privacy confirmation before the
// first upload), `prefs_schema_version` (skips or re-runs migrations) — or
// fill the store with junk keys.
function setPreferences(preferenceObject) {
  const userProperties = PropertiesService.getUserProperties();
  const input = (preferenceObject && typeof preferenceObject === 'object') ? preferenceObject : {};
  Object.keys(input).forEach(function (property) {
    if (SETTINGS.indexOf(property) < 0) return;
    const value = input[property];
    const type = typeof value;
    if (value === null || (type !== 'string' && type !== 'boolean' && type !== 'number')) return;
    const stored = String(value);
    if (stored.length > PREFERENCE_VALUE_MAX_CHARS_) {
      Logger.log(`setPreferences: value for ${property} exceeds ${PREFERENCE_VALUE_MAX_CHARS_} chars; not saved.`);
      return;
    }
    try {
      userProperties.setProperty(property, stored);
    } catch (error) {
      Logger.log(`The system has made a mach'ah: ${error.message}`);
    }
  });
  return getAccountPreferences();
}

/**
 * Normalize a stored colour preference into something Docs will accept.
 * Empty / malformed values return null, which every caller treats as
 * "don't touch the existing colour".
 */
function normalizeDocsColor_(value) {
  var raw = String(value == null ? '' : value).trim();
  if (!raw) return null;
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return ('#' + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3]).toLowerCase();
  }
  return null;
}

/**
 * An unset font/size falls back to the role default; a stored EMPTY value
 * means "match the document" and comes back as font "" / size null, which
 * getTypographySettings then fills from the text at the insertion point.
 */
function readTypographyRole_(userProperties, prefix, fallbackFont, fallbackSize, fallbackStyle) {
  const storedFont = userProperties.getProperty(prefix + "_font");
  const storedSize = userProperties.getProperty(prefix + "_font_size");
  const rawSize = storedSize == null ? fallbackSize : storedSize;
  const size = (rawSize == null || String(rawSize).trim() === "") ? NaN : Number(rawSize);
  return {
    font: String(storedFont == null ? fallbackFont : storedFont).trim(),
    size: size > 0 ? size : null,
    style: userProperties.getProperty(prefix + "_font_style") || fallbackStyle,
    color: normalizeDocsColor_(userProperties.getProperty(prefix + "_font_color")),
    background: normalizeDocsColor_(userProperties.getProperty(prefix + "_font_background"))
  };
}

/**
 * How one channel of the source's own emphasis should be rendered.
 * `style` reuses the comma-separated flag idiom of the other style prefs;
 * "none" means "drop this emphasis entirely".
 */
function readEmphasisMapping_(userProperties, prefix, fallbackStyle) {
  var style = userProperties.getProperty(prefix + "_style");
  return {
    style: (style === null || style === undefined) ? fallbackStyle : style,
    color: normalizeDocsColor_(userProperties.getProperty(prefix + "_color")),
    background: normalizeDocsColor_(userProperties.getProperty(prefix + "_background")),
    font: String(userProperties.getProperty(prefix + "_font") || '').trim()
  };
}

/**
 * Default / Combine / Drop keep their historical stored values. The shared
 * source reader applies the verified edition's convention: bold base text
 * or brackets (SOURCE_COMMENTARY_EDITIONS_). Unknown editions are preserved.
 * Legacy preserve_source_emphasis booleans still normalize as before.
 */
var SOURCE_EMPHASIS_MODES_ = ["keep", "discard", "only"];

function normalizeSourceNotesMode_(value) {
  return value === "inline" || value === "omit" ? value : "separate";
}

function normalizeSourceEmphasisMode_(value) {
  const v = String(value == null ? "" : value).trim().toLowerCase();
  if (SOURCE_EMPHASIS_MODES_.indexOf(v) >= 0) return v;
  if (v === "false") return "discard";
  return "keep";
}

var TITLE_HEADINGS_ = ["normal", "heading1", "heading2", "heading3", "heading4", "heading5", "heading6"];

function normalizeTitleHeading_(value) {
  const v = String(value == null ? "" : value).trim().toLowerCase();
  return TITLE_HEADINGS_.indexOf(v) >= 0 ? v : "normal";
}

var TITLE_ROLES_ = ["sourceTitle", "sefariaLink", "hebrewTitle", "hebrewLink"];

function isTitleRole_(roleName) {
  return TITLE_ROLES_.indexOf(roleName) >= 0;
}

/**
 * Roles that "match the document". A title with a heading style is left out:
 * there, an empty font/size means the heading's own look, which the paragraph
 * gets by not having one set at all.
 */
function rolesMatchingDocument_(roles, titleHeading) {
  return Object.keys(roles).filter(function (name) {
    const role = roles[name];
    // The citation's empty font or size keeps the text above it (the
    // paragraph inherits it), as it always has.
    if (name === "citation") return false;
    if (!role || (role.font !== "" && role.size != null)) return false;
    return !(isTitleRole_(name) && titleHeading !== "normal");
  });
}

function typographyNeedsSurroundingText_(roles, titleHeading) {
  return rolesMatchingDocument_(roles, titleHeading).length > 0;
}

/**
 * Fill "match the document" font/size from the text at the insertion point.
 * Pure: `surrounding` is {font, size} (either may be empty/null — Docs reports
 * null when the text just follows the Normal text style). Whatever stays
 * empty is simply not applied, so the paragraph follows the document's
 * Normal text style.
 */
function fillTypographyFromSurroundingText_(roles, surrounding, titleHeading) {
  const font = surrounding && surrounding.font ? String(surrounding.font) : "";
  const size = surrounding && Number(surrounding.size) > 0 ? Number(surrounding.size) : null;
  rolesMatchingDocument_(roles, titleHeading).forEach(function (name) {
    const role = roles[name];
    if (role.font === "" && font) role.font = font;
    if (role.size == null && size) role.size = size;
  });
  return roles;
}

/**
 * @param {Object} [properties]  what to read the settings from, with
 *        getProperty: the stored preferences unless given (the sidebar's
 *        session overrides, Link Texts' "Customize this insertion"; see
 *        typographyPropertiesFor_).
 */
function getTypographySettings(properties) {
  const userProperties = snapshotProperties_(properties);

  const roles = {
    hebrew:          readTypographyRole_(userProperties, "hebrew", "", null, "normal"),
    translation:     readTypographyRole_(userProperties, "translation", "", null, "normal"),
    transliteration: readTypographyRole_(userProperties, "transliteration", "", null, "italic"),
    sourceTitle:     readTypographyRole_(userProperties, "source_title", "", null, "normal"),
    sefariaLink:     readTypographyRole_(userProperties, "sefaria_link", "", null, "underline"),
    hebrewTitle:     readTypographyRole_(userProperties, "hebrew_title", "", null, "normal"),
    hebrewLink:      readTypographyRole_(userProperties, "hebrew_link", "", null, "underline"),
    citation:        readTypographyRole_(userProperties, "citation", "", 8, "italic")
  };
  const titleHeading = normalizeTitleHeading_(userProperties.getProperty("source_title_heading"));
  // A linked title takes its linked style only with the override on (an
  // unset value is on: the linked style is what linked titles always had).
  const linkFormatOverride = {
    en: userProperties.getProperty("sefaria_link_format_override") !== "false",
    he: userProperties.getProperty("hebrew_link_format_override") !== "false"
  };
  // Whether a linked title names its edition (unset is on: linked titles
  // always did). See linkedTitleText_ in insertion-content.gs.
  const linkEditionLabel = {
    en: userProperties.getProperty("sefaria_link_edition_label") !== "false",
    he: userProperties.getProperty("hebrew_link_edition_label") !== "false"
  };

  if (typographyNeedsSurroundingText_(roles, titleHeading)) {
    let surrounding = null;
    try {
      surrounding = readSurroundingTextStyle_();
    } catch (error) {
      surrounding = null;
    }
    const scaleHebrew = String(userProperties.getProperty("auto_scale_hebrew")) === "true" &&
      roles.hebrew.font === "" && roles.hebrew.size == null;
    fillTypographyFromSurroundingText_(roles, surrounding, titleHeading);
    if (scaleHebrew) applyMatchedHebrewScale_(roles.hebrew, surrounding);
  }

  return {
    roles: roles,
    titleHeading: titleHeading,
    linkFormatOverride: linkFormatOverride,
    linkEditionLabel: linkEditionLabel,
    translationLanguages: normalizeTranslationLanguageTypography_(
      userProperties.getProperty("translation_language_typography")
    ),

    // Flat aliases kept for the existing call sites. `roles` is the shape new
    // code should read; these mirror it so nothing had to change at once.
    hebrewFont: roles.hebrew.font,
    hebrewFontSize: roles.hebrew.size,
    hebrewFontStyle: roles.hebrew.style,
    translationFont: roles.translation.font,
    translationFontSize: roles.translation.size,
    translationFontStyle: roles.translation.style,
    transliterationFont: roles.transliteration.font,
    transliterationFontSize: roles.transliteration.size,
    transliterationFontStyle: roles.transliteration.style,
    sourceTitleFont: roles.sourceTitle.font,
    sourceTitleFontSize: roles.sourceTitle.size,
    sourceTitleFontStyle: roles.sourceTitle.style,
    sefariaLinkFont: roles.sefariaLink.font,
    sefariaLinkFontSize: roles.sefariaLink.size,
    sefariaLinkFontStyle: roles.sefariaLink.style,

    sourceEmphasisMode: normalizeSourceEmphasisMode_(userProperties.getProperty("source_emphasis_mode")),
    sourceNotesMode: normalizeSourceNotesMode_(userProperties.getProperty("source_notes_mode")),
    extendedGemara: userProperties.getProperty("extended_gemara") === "true",
    emphasisMap: {
      bold: readEmphasisMapping_(userProperties, "emphasis_bold", "bold"),
      italic: readEmphasisMapping_(userProperties, "emphasis_italic", "italic")
    }
  };
}


var TRANSLATION_STYLE_FLAGS_ = ["bold", "italic", "underline"];

/**
 * The stored `translation_language_typography` JSON, cleaned: language codes
 * ("fr", "lad") to {font, size, style}. font "" and size null mean "as the
 * Translation settings"; style is "normal" or comma-separated flags. Anything
 * malformed is dropped, so a bad value only ever means "no override".
 */
function normalizeTranslationLanguageTypography_(raw) {
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw || "{}");
    } catch (error) {
      return {};
    }
  }
  const out = {};
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return out;
  Object.keys(parsed).forEach(function (key) {
    const lang = String(key).trim().toLowerCase();
    const entry = parsed[key];
    if (!/^[a-z]{2,3}$/.test(lang) || lang === "he" || !entry || typeof entry !== "object") return;
    const size = Number(entry.size);
    const flags = String(entry.style || "").split(",")
      .map(function (flag) { return flag.trim().toLowerCase(); })
      .filter(function (flag, i, all) { return TRANSLATION_STYLE_FLAGS_.indexOf(flag) >= 0 && all.indexOf(flag) === i; })
      .sort();
    out[lang] = {
      font: String(entry.font == null ? "" : entry.font).trim().slice(0, 100),
      size: entry.size !== "" && entry.size != null && size > 0 && size <= 400 ? size : null,
      style: flags.length ? flags.join(",") : "normal"
    };
  });
  return out;
}
