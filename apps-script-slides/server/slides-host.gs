// The Slides add-on's own entry points, and what the shared code asks its
// host for.
//
// core/ (written by tools/sync-core.js from apps-script/) is the Docs
// add-on's Docs-free code: Sefaria fetches, source-text processing,
// transliteration, preferences and migrations, and the sidebar. It calls a few
// functions that only a host can answer: where a partial is, what font the
// text at the insertion point is in, what menu to rebuild. This file answers
// them for Slides, opens the sidebar and Preferences, and names the sidebar
// features that are not built for Slides yet.
//
// Not yet checked in a real presentation (docs/slides-addon.md).

// The Slides add-on's version: docs/VERSION-slides.json decides it, and
// test/ui/slides-project.test.js holds this copy to it. The owner moves it.
var SLIDES_ADDON_VERSION_ = '0.1';

// ── Includes ───────────────────────────────────────────────────────────────

/**
 * Where include('...') finds a partial (core/server/utils.gs): this project's
 * own pages are under slides/, everything else is a shared partial in core/.
 */
function resolveIncludePath_(filename) {
  var name = String(filename || '');
  return name.indexOf('slides/') === 0 ? name : 'core/' + name;
}

// ── What the shared code asks the host ─────────────────────────────────────

/**
 * Font and size of the text where the insert will go, for "Match the
 * document" (getTypographySettings, core/server/preferences.gs): the text at
 * the cursor or at the end of the selected element. Null when the insert will
 * make a new box: there is nothing there to match.
 */
function readSurroundingTextStyle_() {
  var context = resolveSlidesInsertTarget_(SlidesApp.getActivePresentation(), null).context;
  if (!context.font && !context.size) return null;
  var result = { font: context.font || null, size: context.size || null };
  if (context.hebrewContext) result.hebrewContext = true;
  return result;
}

/**
 * Auto-Scale Hebrew for a matched Hebrew role. A presentation has no
 * document-wide text style to fall back on, so a role with no font or size
 * of its own is left alone; and Hebrew is not enlarged beside Hebrew.
 */
function applyMatchedHebrewScale_(role, surrounding) {
  if (surrounding && surrounding.hebrewContext) return;
  if (!role.font || !role.size) return;
  var scaled = hebrewAutoScaledSize_(role.font, role.size);
  if (scaled > role.size) role.size = scaled;
}

/**
 * For the sidebar's "Match the document" font preview: the font and size at
 * the insertion point. Nothing from the presentation but those two values
 * leaves the server.
 * @returns {{font: string, size: ?number}}
 */
function getInsertionPointFont() {
  var surrounding = null;
  try {
    surrounding = readSurroundingTextStyle_();
  } catch (error) {
    surrounding = null;
  }
  var result = {
    font: surrounding && surrounding.font ? String(surrounding.font) : SLIDES_DEFAULT_FONT_,
    size: surrounding && Number(surrounding.size) > 0 ? Number(surrounding.size) : SLIDES_DEFAULT_FONT_SIZE_
  };
  if (surrounding && surrounding.hebrewContext) result.hebrewContext = true;
  return result;
}

// One interface for now: everything the Slides sidebar has is shown.
function normalizeUiMode_(value) {
  return 'full';
}

function getUiMode_() {
  return 'full';
}

function rebuildMenuQuietly_() {
  try {
    installSlidesMenu_();
  } catch (error) {
    Logger.log('Could not rebuild the menu: ' + error.message);
  }
}

// ── Menu ───────────────────────────────────────────────────────────────────

function installSlidesMenu_() {
  SlidesApp.getUi().createAddonMenu()
    .addItem('Texts', 'textsHTML')
    .addSeparator()
    .addItem('Preferences', 'preferencesPopup')
    .addItem('Help', 'openHelpModal')
    .addToUi();
}

// ── Sidebar ────────────────────────────────────────────────────────────────

// Arrangement is always Stacked here: a source is paragraphs in one text box.
// Side-by-side columns and Line by line need a table (Phase 3). The values
// are stored, in this project's own preferences, so the sidebar's preview
// shows what an insert writes.
var SLIDES_FIXED_PREFERENCES_ = { bilingual_layout_default: 'he-top', bilingual_aligned_rows: 'false' };

function ensureSlidesFixedPreferences_() {
  var userProperties = PropertiesService.getUserProperties();
  Object.keys(SLIDES_FIXED_PREFERENCES_).forEach(function (key) {
    if (userProperties.getProperty(key) !== SLIDES_FIXED_PREFERENCES_[key]) {
      userProperties.setProperty(key, SLIDES_FIXED_PREFERENCES_[key]);
    }
  });
}

/**
 * What the sidebar starts from. The same shape the Docs add-on's gives
 * (test/ui/slides-sidebar.test.js); the mode is always Texts.
 */
function getSidebarBootstrapData(mode, sessionId) {
  runUserPreferenceMigrationsIfNeeded_();
  ensureSlidesFixedPreferences_();
  var accountPreferences = getPreferences();
  var resolvedSessionId = sessionId || generateSidebarSessionId_();
  var sessionState = getSidebarSessionState(resolvedSessionId);
  var effectivePreferences = Object.assign({}, accountPreferences, sessionState);
  return {
    mode: 'texts',
    sessionId: resolvedSessionId,
    accountPreferences: accountPreferences,
    sessionState: sessionState,
    effectivePreferences: effectivePreferences,
    preferences: effectivePreferences
  };
}

/**
 * Put this project's overlay (slides/sidebar-overlay: what the shared sidebar
 * hides in Slides) at the end of the page, after every shared style and
 * script, so its rules and its one override come last. Pure.
 */
function injectSlidesOverlay_(html, overlay) {
  var page = String(html == null ? '' : html);
  var at = page.lastIndexOf('</body>');
  return at < 0 ? page + overlay : page.slice(0, at) + overlay + page.slice(at);
}

function openSlidesSidebar_() {
  var bootstrap = getSidebarBootstrapData('texts');
  var template = HtmlService.createTemplateFromFile('core/sidebar');
  template.initialMode = 'texts';
  template.uiMode = getUiMode_();
  // Texts only; the Quick Actions are Docs tools; no columns to arrange.
  template.sidebarTabs = 'texts';
  template.quickActionsHidden = SIDEBAR_QUICK_ACTIONS_.join(' ');
  template.optionsHidden = ['arrangement', 'line_by_line'].join(' ');
  template.appConfigJson = toEmbeddedJson_(getUiAppConfig_('sidebar', 'texts', {
    host: 'slides',
    sidebarPreferenceScope: '',
    sidebarPreferenceKeys: settingsProfileKeys_(),
    sidebarBootstrap: bootstrap
  }));
  var page = injectSlidesOverlay_(template.evaluate().getContent(), include('slides/sidebar-overlay'));
  SlidesApp.getUi().showSidebar(HtmlService.createHtmlOutput(page).setTitle('Sefaria'));
}

function textsHTML() {
  openSlidesSidebar_();
}

// ── Preferences ────────────────────────────────────────────────────────────

/** The two Slides settings, as the dialog shows them. */
function slidesPreferenceValues_(prefs) {
  var p = prefs || {};
  return {
    slides_insert_target: normalizeSlidesInsertTarget_(p.slides_insert_target),
    slides_insert_warning_chars: String(normalizeSlidesWarningChars_(p.slides_insert_warning_chars))
  };
}

function preferencesPopup() {
  runUserPreferenceMigrationsIfNeeded_();
  var template = HtmlService.createTemplateFromFile('slides/preferences');
  template.appConfigJson = toEmbeddedJson_(getUiAppConfig_('slides-preferences', 'preferences', {
    version: SLIDES_ADDON_VERSION_,
    values: slidesPreferenceValues_(getPreferences()),
    slider: SLIDES_WARNING_CHARS_,
    reference: SLIDES_REFERENCE_,
    referenceCapacity: slidesReferenceCapacity_(),
    geometry: {
      inset: SLIDES_INSET_PT_,
      wrap: SLIDES_WRAP_FACTOR_,
      pageWidth: SLIDES_REFERENCE_.pageWidth,
      pageHeight: SLIDES_REFERENCE_.pageHeight
    }
  }));
  SlidesApp.getUi().showModalDialog(template.evaluate().setWidth(460).setHeight(540), 'Preferences');
}

/**
 * Save the dialog's two settings. Only these two keys, and only values they
 * can hold: anything else in `values` is ignored, and a value the slider or
 * the two targets cannot produce is refused rather than repaired.
 */
function saveSlidesPreferences(values) {
  var input = (values && typeof values === 'object') ? values : {};
  var target = String(input.slides_insert_target == null ? '' : input.slides_insert_target);
  var chars = String(input.slides_insert_warning_chars == null ? '' : input.slides_insert_warning_chars);
  if (SLIDES_INSERT_TARGETS_.indexOf(target) < 0 || !isSlidesWarningChars_(chars)) {
    throw new Error('These settings could not be saved. Reopen Preferences and try again.');
  }
  setPreferences({ slides_insert_target: target, slides_insert_warning_chars: chars.trim() });
  return slidesPreferenceValues_(getPreferences());
}

// ── Help ───────────────────────────────────────────────────────────────────

/**
 * The Slides add-on's own Help (slides/help-modal): what it does, where a
 * source goes, the length warning, and what is not built yet. The Docs
 * add-on's Help describes Docs and is not shared. Opened from the menu and
 * from the sidebar's Help button.
 */
function openHelpModal() {
  var template = HtmlService.createTemplateFromFile('slides/help-modal');
  template.appConfigJson = toEmbeddedJson_(getUiAppConfig_('slides-help', 'dialog', {
    version: SLIDES_ADDON_VERSION_,
    slider: SLIDES_WARNING_CHARS_
  }));
  SlidesApp.getUi().showModalDialog(template.evaluate().setWidth(520).setHeight(560), 'Help');
}

// ── Session Library ────────────────────────────────────────────────────────

/**
 * The Session Library window, as the Docs add-on shows it: the shared page
 * and hand-off (core/server/session-library.gs), in a Slides dialog. The
 * sidebar gives it Texts' entries only (slides/sidebar-overlay).
 */
function sessionLibraryPopup(sessionDataJson) {
  SlidesApp.getUi().showModalDialog(sessionLibraryDialog_(sessionDataJson), 'Session Library');
}

// ── Not in Slides yet ──────────────────────────────────────────────────────
// The shared sidebar can call these (docs/rpc-surface-slides.json). Their
// buttons and tabs are hidden in Slides (slides/sidebar-overlay); each still
// exists, so a call that gets through fails with a sentence, not with
// "google.script.run.x is not a function". Voices and Lexicon are a later
// phase; Link Texts and Transform Divine Names are Phase 4.

function slidesNotYet_(what) {
  throw new Error(what + ' is not available in Slides yet.');
}

function insertSheet(payload, options) { slidesNotYet_('Inserting a source sheet'); }
function insertLexiconEntry(payload) { slidesNotYet_('Inserting a dictionary entry'); }
// Contents in the Library window and Select multiple (docs/contents-navigation-plan.md).
function contentsLibraryPopup(sessionDataJson, ref) { slidesNotYet_('Browsing contents in the Library window'); }
function insertReferences(refs, opts) { slidesNotYet_('Inserting several sections'); }
function searchLexicon(query) { slidesNotYet_('The Lexicon'); }
function insertSourceFromSelection() { slidesNotYet_('Insert Source from Selection'); }
function transformDivineNames() { slidesNotYet_('Transform Divine Names'); }
function linkerHTML() { slidesNotYet_('Link Texts'); }
function surpriseMeHTML() { slidesNotYet_('Surprise Me'); }
function insertSurpriseMe(options) { slidesNotYet_('Surprise Me'); }
function openFeedbackModal() { slidesNotYet_('Feedback'); }
