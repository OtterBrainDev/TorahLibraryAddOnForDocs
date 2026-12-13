const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadSlidesAddon } = require('../helpers/slides-app');

// The Slides add-on's pages: the shared sidebar as Slides opens it, the
// overlay that hides what is not built for Slides yet, and the Preferences
// dialog with its two settings. None of this is a check in a real
// presentation (docs/slides-addon.md).

const ROOT = path.resolve(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const OVERLAY = read('apps-script-slides/slides/sidebar-overlay.html');
const PREFERENCES = read('apps-script-slides/slides/preferences.html');
const HELP = read('apps-script-slides/slides/help-modal.html');

let linkedom = null;
try { linkedom = require('linkedom'); } catch (error) { linkedom = null; }
const needsDom = linkedom ? {} : { skip: 'linkedom is not installed (run npm ci)' };

/** The shared sidebar's markup with every partial it includes in place. */
function renderedSidebar() {
  const core = path.join(ROOT, 'apps-script-slides/core');
  return fs.readFileSync(path.join(core, 'sidebar.html'), 'utf8')
    .replace(/<\?!?=\s*include\('([^']+)'\);?\s*\?>/g, (_, name) => fs.readFileSync(path.join(core, name + '.html'), 'utf8'))
    .replace(/<\?!?=[\s\S]*?\?>/g, '');
}

// ── Opening the sidebar ────────────────────────────────────────────────────

test('the menu: Texts, then Preferences and Help', () => {
  const { ctx, ui } = loadSlidesAddon();
  ctx.onOpen({ authMode: 'NONE' });
  assert.deepEqual(ui.menus, [[{ label: 'Texts', fn: 'textsHTML' }, '-', { label: 'Preferences', fn: 'preferencesPopup' },
    { label: 'Help', fn: 'openHelpModal' }]]);
  for (const item of ui.menus[0]) if (item !== '-') assert.equal(typeof ctx[item.fn], 'function', item.fn);
});

test('onInstall seeds the preferences, stamps the schema and builds the menu', () => {
  const { ctx, ui, props } = loadSlidesAddon();
  ctx.onInstall({});
  assert.equal(props.store.prefs_schema_version, JSON.parse(read('docs/VERSION.json')).prefsSchemaVersion);
  assert.equal(props.store.slides_insert_target, 'current_slide');
  assert.equal(props.store.slides_insert_warning_chars, '1000');
  assert.equal(ui.menus.length, 1);
});

test('Texts opens the shared sidebar from core/, in Texts, with the overlay last on the page', () => {
  const { ctx, ui, html } = loadSlidesAddon();
  ctx.textsHTML();
  assert.equal(ui.sidebars.length, 1);
  assert.deepEqual(html.filter((entry) => entry.did === 'template').map((entry) => entry.name), ['core/sidebar']);
  const page = ui.sidebars[0].getContent();
  assert.equal(ui.sidebars[0]._title, 'Sefaria');
  // The overlay is the last thing in the body: after every shared style and script.
  const at = page.indexOf(OVERLAY);
  assert.ok(at > 0, 'the overlay is not on the page');
  assert.equal(page.slice(at + OVERLAY.length).trim(), '</body>\n</html>'.trim());
  assert.ok(at > page.lastIndexOf("include('sidebar/js/bootstrap')"));
});

test('the page is told: Texts only, no Quick Actions, no Arrangement or Line by line, and its bootstrap', () => {
  const { ctx, html } = loadSlidesAddon();
  let template = null;
  const create = ctx.HtmlService.createTemplateFromFile;
  ctx.HtmlService.createTemplateFromFile = (name) => { template = create(name); return template; };
  ctx.textsHTML();
  assert.equal(template.initialMode, 'texts');
  assert.equal(template.uiMode, 'full');
  assert.equal(template.sidebarTabs, 'texts');
  assert.equal(template.quickActionsHidden, 'insert_from_selection transform_divine_names link_texts');
  assert.equal(template.optionsHidden, 'arrangement line_by_line');
  // Every variable the shared template prints is given.
  const printed = [...read('apps-script/sidebar.html').matchAll(/<\?!?=\s*([A-Za-z_]\w*)\s*\?>/g)].map((m) => m[1]);
  assert.ok(printed.length >= 6);
  for (const name of new Set(printed)) assert.notEqual(template[name], undefined, 'sidebar.html prints ' + name);
  const config = JSON.parse(template.appConfigJson);
  assert.equal(config.pageId, 'sidebar');
  assert.equal(config.mode, 'texts');
  assert.equal(config.host, 'slides');
  assert.ok(Array.isArray(config.sidebarPreferenceKeys) && config.sidebarPreferenceKeys.length > 50);
  assert.deepEqual(Object.keys(config.sidebarBootstrap).sort(),
    ['accountPreferences', 'effectivePreferences', 'mode', 'preferences', 'sessionId', 'sessionState']);
  assert.ok(html.length > 0);
});

test('the bootstrap has the Docs add-on\'s shape, and Arrangement is stored as Stacked', () => {
  const { ctx, props } = loadSlidesAddon({ preferences: { bilingual_layout_default: 'he-right', bilingual_aligned_rows: 'true' } });
  const bootstrap = ctx.getSidebarBootstrapData('voices');
  assert.equal(bootstrap.mode, 'texts', 'Texts whatever is asked for');
  assert.match(bootstrap.sessionId, /\S/);
  assert.equal(bootstrap.preferences.bilingual_layout_default, 'he-top');
  assert.equal(String(bootstrap.preferences.bilingual_aligned_rows), 'false');
  assert.equal(props.store.bilingual_layout_default, 'he-top');
  // The same keys as the Docs add-on's getSidebarBootstrapData (server/menu.gs).
  const docs = read('apps-script/server/menu.gs');
  const returned = docs.slice(docs.indexOf('function getSidebarBootstrapData'));
  const object = returned.slice(returned.indexOf('return {') + 'return {'.length, returned.indexOf('\n  };'));
  const keys = [...object.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
  assert.equal(keys.length, 6);
  assert.deepEqual(Object.keys(bootstrap).sort(), keys.sort());
  // A session id that is passed in is kept.
  assert.equal(ctx.getSidebarBootstrapData('texts', 'abc').sessionId, 'abc');
});

test('include() finds a shared partial under core/ and a Slides page under slides/', () => {
  const { ctx, html } = loadSlidesAddon();
  assert.equal(ctx.resolveIncludePath_('shared/ui/head'), 'core/shared/ui/head');
  assert.equal(ctx.resolveIncludePath_('sidebar/js/bootstrap'), 'core/sidebar/js/bootstrap');
  assert.equal(ctx.resolveIncludePath_('slides/font-metrics'), 'slides/font-metrics');
  ctx.include('css/tokens');
  ctx.include('slides/sidebar-overlay');
  assert.deepEqual(html.map((entry) => entry.name), ['core/css/tokens', 'slides/sidebar-overlay']);
  // The Docs add-on defines no resolver: there, the name is the path.
  const docsGs = fs.readdirSync(path.join(ROOT, 'apps-script'), { recursive: true }).filter((name) => String(name).endsWith('.gs'));
  for (const name of docsGs) assert.doesNotMatch(read(path.join('apps-script', String(name))), /function resolveIncludePath_/, String(name));
  assert.match(read('apps-script/server/utils.gs'), /typeof resolveIncludePath_ === 'function' \? resolveIncludePath_\(filename\) : filename/);
});

test('injectSlidesOverlay_: before the closing body tag, the last one; at the end when there is none', () => {
  const { ctx } = loadSlidesAddon();
  assert.equal(ctx.injectSlidesOverlay_('<body>a</body>', '<x>'), '<body>a<x></body>');
  assert.equal(ctx.injectSlidesOverlay_('<body>"</body>"<p></body></html>', '<x>'), '<body>"</body>"<p><x></body></html>');
  assert.equal(ctx.injectSlidesOverlay_('fragment', '<x>'), 'fragment<x>');
  assert.equal(ctx.injectSlidesOverlay_(null, '<x>'), '<x>');
});

// ── The overlay ────────────────────────────────────────────────────────────

function overlaySelectors() {
  const css = /<style>([\s\S]*?)<\/style>/.exec(OVERLAY)[1].replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]+)\{[^}]*\}/g)].flatMap((m) => m[1].split(',').map((selector) => selector.trim()).filter(Boolean));
}

test('the overlay hides with CSS only, and changes four things in script', () => {
  const css = /<style>([\s\S]*?)<\/style>/.exec(OVERLAY)[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const declarations = [...css.matchAll(/\{([^}]*)\}/g)].map((m) => m[1].trim().replace(/\s+/g, ' '));
  assert.deepEqual(declarations, ['display: none !important;', 'grid-template-columns: repeat(2, minmax(0, 1fr));']);
  const script = /<script>([\s\S]*?)<\/script>/.exec(OVERLAY)[1].replace(/\/\/.*$/gm, '').trim().split(/\n\s*\n/);
  assert.equal(script.length, 4);
  assert.equal(script[0], 'window.translationMultiSelectAllowed = function () { return false; };');
  // No Browse… and no "All of …": several sections aren't built for Slides.
  assert.equal(script[1], 'window.severalSectionsAllowed = function () { return false; };');
  assert.equal(script[2], "window.sessionLibraryShowsEntry = function (item) { return !!item && (!item.mode || item.mode === 'text'); };");
  assert.match(script[3], /^var SLIDES_OUTCOME_[\s\S]*\nwindow\.watchPendingInsert = function \(result, entry\) \{[\s\S]*\};$/);
  // One server call, the length warning's outcome; nothing written into the page.
  assert.equal((OVERLAY.match(/google\.script\.run/g) || []).length, 1);
  assert.match(OVERLAY, /\.checkSlidesInsertOutcome\(token\);/);
  assert.doesNotMatch(OVERLAY, /innerHTML|\.html\(|\.remove\(|removeChild/);
});

test('every overlay selector still matches something in the shared sidebar', needsDom, () => {
  const { document } = linkedom.parseHTML(renderedSidebar());
  for (const selector of overlaySelectors()) {
    assert.ok(document.querySelectorAll(selector).length > 0,
      'slides/sidebar-overlay.html hides "' + selector + '", which is no longer in the shared sidebar');
  }
});

test('what the overlay hides, and what it leaves', needsDom, () => {
  const { document } = linkedom.parseHTML(renderedSidebar());
  const hidden = new Set(overlaySelectors().slice(0, -1).flatMap((selector) => Array.from(document.querySelectorAll(selector))));
  const isHidden = (selector) => Array.from(document.querySelectorAll(selector)).every((node) => {
    for (let at = node; at; at = at.parentElement) if (hidden.has(at)) return true;
    return false;
  });
  // Not built for Slides yet.
  for (const selector of ['.mode-switch-button[data-sidebar-mode="voices"]', '.mode-switch-button[data-sidebar-mode="lexicon"]',
    '.open-actions-panel', '.insert-from-selection-tool', '.open-divine-names-tool', '.open-linker-tool',
    '.open-surprise-tool', '#open-feedback-modal',
    '.layout-option[data-layout="he-right"]', '#layout-rows-toggle', '#cc-translit-position-toggle']) {
    assert.ok(document.querySelector(selector), selector + ' is not in the sidebar');
    assert.ok(isHidden(selector), selector + ' should be hidden in Slides');
  }
  // The insert, the search, the insertion options that apply, the Session Library and Preferences stay.
  for (const selector of ['#insert-source', '#run-sefaria', '#open-layout-settings', '#open-session-library', '.open-preferences-tool',
    '#open-help-modal', '.recent-sources-section',
    '[data-sidebar-control~="display"]', '#cc-details-toggle', '#cc-lines-toggle',
    '[data-sidebar-control~="vowels"]', '[data-sidebar-control~="cantillation"]', '[data-sidebar-control~="transliteration"]',
    '[data-sidebar-control~="source_link"]', '[data-sidebar-control~="translation_link"]', '[data-sidebar-control~="text_fonts"]']) {
    assert.ok(document.querySelector(selector), selector + ' is not in the sidebar');
    assert.ok(!isHidden(selector), selector + ' should stay in Slides');
  }
});

test('a long source added with Insert anyway is recorded once the server says it went in', () => {
  const run = (answers) => {
    const calls = [];
    const timers = [];
    const recorded = [];
    const toasts = [];
    let now = 0;
    const context = vm.createContext({
      Date: { now: () => now },
      setTimeout: (fn, ms) => { timers.push({ fn, at: now + ms }); },
      upsertSessionEntry: (list, entry) => recorded.push([list, entry]),
      showSidebarToast: (message) => toasts.push(message),
      google: { script: { run: {
        withSuccessHandler(ok) { this.ok = ok; return this; },
        withFailureHandler(fail) { this.fail = fail; return this; },
        checkSlidesInsertOutcome(token) {
          const answer = answers.shift();
          calls.push({ token, at: now });
          if (answer instanceof Error) this.fail(answer); else this.ok(answer === undefined ? null : answer);
        },
      } } },
    });
    context.window = context;
    vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(OVERLAY)[1], context);
    const entry = { ref: 'Genesis 1', label: 'Genesis 1', corpusLabel: 'Tanakh', mode: 'text' };
    context.watchPendingInsert({ pending: true, pendingToken: 'token-12345' }, entry);
    for (let i = 0; i < 1000 && timers.length; i++) {
      const timer = timers.shift();
      now = timer.at;
      timer.fn();
    }
    return { calls, recorded, toasts, entry, now };
  };

  // Not yet, not yet, inserted: recorded as any insert, and no more asking.
  const inserted = run([null, null, 'inserted']);
  assert.deepEqual(inserted.calls.map((call) => call.token), ['token-12345', 'token-12345', 'token-12345']);
  assert.deepEqual(inserted.calls.map((call) => call.at), [2000, 4000, 6000]);
  assert.deepEqual(inserted.recorded, [['inserted', inserted.entry]]);
  // Cancelled (or failed, or expired): nothing recorded, nothing said.
  const cancelled = run([null, 'gone']);
  assert.deepEqual(cancelled.recorded, []);
  assert.equal(cancelled.calls.length, 2);
  assert.deepEqual(cancelled.toasts, []);
  // Never answered: every two seconds for two minutes, then every five, and it stops after eleven minutes.
  const waiting = run([]);
  assert.deepEqual(waiting.recorded, []);
  assert.ok(waiting.calls.length > 160 && waiting.calls.length < 175, String(waiting.calls.length));
  assert.ok(waiting.now <= 11 * 60 * 1000 + 5000);
  // A failure is retried; three in a row stop and say so.
  const flaky = run([new Error('x'), null, 'inserted']);
  assert.equal(flaky.recorded.length, 1);
  const broken = run([new Error('x'), new Error('x'), new Error('x')]);
  assert.deepEqual(broken.recorded, []);
  assert.equal(broken.calls.length, 3);
  assert.equal(broken.toasts.length, 1);
  assert.match(broken.toasts[0], /isn\u2019t in the Session Library/);
});

test('the one function the overlay replaces is still the one the shared sidebar asks', () => {
  const preview = read('apps-script/sidebar/js/preview-core.html');
  assert.match(preview, /^function translationMultiSelectAllowed\(\) \{/m);
  assert.ok((preview.match(/translationMultiSelectAllowed\(\)/g) || []).length >= 3);
  // The insert only sends several translations when the list is a multiple select.
  assert.match(read('apps-script/sidebar/js/footer-actions.html'), /\$translationSelect\.prop\('multiple'\)\s*\?/);
});

test('a feature that is not in Slides yet answers with a sentence, not a missing function', () => {
  const { ctx } = loadSlidesAddon();
  // insertReferenceVersions aside, which has its own sentence.
  const calls = {
    insertSheet: [{}, {}], insertLexiconEntry: [{}], searchLexicon: ['שם'], insertSourceFromSelection: [],
    transformDivineNames: [], linkerHTML: [], surpriseMeHTML: [], insertSurpriseMe: [{}],
    openFeedbackModal: [],
  };
  for (const [name, args] of Object.entries(calls)) {
    assert.throws(() => ctx[name](...args), /is not available in Slides yet\.$/, name);
  }
});

// ── Session Library ────────────────────────────────────────────────────────

test('the Session Library opens the shared page from core/ in a Slides dialog, told the library it is given', () => {
  const { ctx, ui, html, cache } = loadSlidesAddon();
  let template = null;
  const create = ctx.HtmlService.createTemplateFromFile;
  ctx.HtmlService.createTemplateFromFile = (name) => { template = create(name); return template; };
  cache.put('SL_DIALOG_ACTION', '{"closed":true}');
  const library = { pinned: [{ ref: 'Isaiah 40:1-5', label: 'Isaiah 40:1-5', corpusLabel: 'Tanakh', mode: 'text' }], inserted: [] };
  ctx.sessionLibraryPopup(JSON.stringify(library));
  assert.equal(ui.dialogs.length, 1);
  assert.equal(ui.dialogs[0].title, 'Session Library');
  assert.deepEqual(html.filter((entry) => entry.did === 'template').map((entry) => entry.name), ['core/session-library-modal']);
  assert.deepEqual(JSON.parse(template.sessionDataJson), library);
  assert.equal(cache.get('SL_DIALOG_ACTION'), null, 'an earlier hand-off is cleared, as in Docs');
  // Something that is not a library opens an empty one.
  ctx.sessionLibraryPopup('not json');
  assert.deepEqual(JSON.parse(template.sessionDataJson), { pinned: [], inserted: [] });
});

test('the dialog hands its changes back to the sidebar through the user cache, as in Docs', () => {
  const { ctx } = loadSlidesAddon();
  assert.equal(ctx.checkSessionLibraryAction(), null);
  ctx.saveSessionLibraryAction(JSON.stringify({ closed: false }));
  assert.equal(ctx.checkSessionLibraryAction(), null, 'not closed yet');
  const sessionData = JSON.stringify({ pinned: [], inserted: [{ ref: 'Genesis 1:1', mode: 'text' }] });
  ctx.saveSessionLibraryAction(JSON.stringify({ closed: true, sessionData }));
  assert.equal(ctx.checkSessionLibraryAction().sessionData, sessionData);
  assert.equal(ctx.checkSessionLibraryAction(), null, 'taken once');
});

/** The shared sidebar's library storage (core/), with the overlay's script or without it (as Docs runs it). */
function sidebarLibrary(stored, { withOverlay }) {
  const source = read('apps-script-slides/core/sidebar/js/session-library.html');
  const storage = { sefariaSidebarSessionLibrary: JSON.stringify(stored) };
  const context = vm.createContext({
    localStorage: { getItem: (key) => (key in storage ? storage[key] : null), setItem: (key, value) => { storage[key] = value; } },
    setFooterButtonStates() {},
  });
  context.window = context;
  vm.runInContext('var sessionLibrary = { pinned: [], inserted: [] }; var SESSION_LIBRARY_MAX = { pinned: 30, inserted: 12 };\n' +
    source.slice(source.indexOf('function loadSessionLibrary'), source.indexOf('// ENTRY BUILDERS')), context);
  if (withOverlay) vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(OVERLAY)[1], context);
  context.loadSessionLibrary();
  const stored_ = () => JSON.parse(storage.sefariaSidebarSessionLibrary);
  return { context, stored: stored_ };
}

test('the Library shows Texts\' entries only, and keeps any other as it was stored', () => {
  const text = { ref: 'Isaiah 40:1-5', label: 'Isaiah 40:1-5', corpusLabel: 'Tanakh', mode: 'text' };
  const older = { ref: 'Genesis 1:1', label: 'Genesis 1:1', corpusLabel: 'Tanakh' }; // before entries named a tab
  const sheet = { ref: 'Sheet 12', label: 'Shabbat', corpusLabel: 'Source Sheets', mode: 'voices' };
  const word = { ref: 'lexicon:שלום', label: 'שָׁלוֹם', corpusLabel: 'Dictionary', mode: 'lexicon', headWord: 'שָׁלוֹם' };
  const recent = { ref: 'Psalms 23', label: 'Psalms 23', corpusLabel: 'Tanakh', mode: 'text' };
  const recentSheet = { ref: 'Sheet 7', label: 'Pesach', corpusLabel: 'Source Sheets', mode: 'voices' };
  const stored = { pinned: [text, sheet, older, word], inserted: [recentSheet, recent] };

  // Docs: every entry.
  const docs = sidebarLibrary(stored, { withOverlay: false });
  assert.deepEqual(JSON.parse(JSON.stringify(docs.context.sessionLibrary)), stored);

  // Slides: Texts' entries, in their order; the dialog is given the same.
  const slides = sidebarLibrary(stored, { withOverlay: true });
  const shown = { pinned: [text, older], inserted: [recent] };
  assert.deepEqual(JSON.parse(JSON.stringify(slides.context.sessionLibrary)), shown);
  assert.deepEqual(JSON.parse(slides.context.sessionLibraryForDialog_()), shown);
  assert.deepEqual(slides.stored(), stored, 'loading changes nothing stored');

  // A removal, then Clear Recent, then a cleared library: the others stay stored.
  slides.context.sessionLibrary.pinned = [older];
  slides.context.saveSessionLibrary();
  assert.deepEqual(slides.stored(), { pinned: [older, sheet, word], inserted: [recent, recentSheet] });
  slides.context.sessionLibrary = { pinned: [], inserted: [] };
  slides.context.saveSessionLibrary();
  assert.deepEqual(slides.stored(), { pinned: [sheet, word], inserted: [recentSheet] });
});

// ── Preferences ────────────────────────────────────────────────────────────

test('Preferences opens a dialog told the two settings, the slider\'s range and the reference', () => {
  const { ctx, ui } = loadSlidesAddon({ preferences: { slides_insert_target: 'new_slide', slides_insert_warning_chars: '2500' } });
  let template = null;
  const create = ctx.HtmlService.createTemplateFromFile;
  ctx.HtmlService.createTemplateFromFile = (name) => { template = create(name); return template; };
  ctx.preferencesPopup();
  assert.equal(ui.dialogs.length, 1);
  assert.equal(ui.dialogs[0].title, 'Preferences');
  const config = JSON.parse(template.appConfigJson);
  assert.deepEqual(config.values, { slides_insert_target: 'new_slide', slides_insert_warning_chars: '2500' });
  assert.deepEqual(config.slider, { min: 200, max: 4000, step: 50, fallback: 1000 });
  assert.equal(config.reference.font, 'Noto Sans Hebrew');
  assert.equal(config.reference.size, 14);
  assert.ok(Math.abs(config.referenceCapacity - 2200) < 5);
  assert.equal(config.version, '0.1');
  // A stored value the slider cannot hold is shown as the default, not as itself.
  const junk = loadSlidesAddon({ preferences: { slides_insert_target: 'x', slides_insert_warning_chars: '77' } });
  assert.deepEqual({ ...junk.ctx.slidesPreferenceValues_(junk.ctx.getPreferences()) },
    { slides_insert_target: 'current_slide', slides_insert_warning_chars: '1000' });
});

test('saving writes the two settings and only them, and refuses a value the dialog cannot produce', () => {
  const { ctx, props } = loadSlidesAddon();
  const saved = ctx.saveSlidesPreferences({ slides_insert_target: 'new_slide', slides_insert_warning_chars: '3050',
    hebrew_font: 'Comic Sans', prefs_schema_version: '1', settings_profiles: 'x' });
  assert.deepEqual({ ...saved }, { slides_insert_target: 'new_slide', slides_insert_warning_chars: '3050' });
  assert.deepEqual(props.store, { slides_insert_target: 'new_slide', slides_insert_warning_chars: '3050' });
  for (const bad of [
    { slides_insert_target: 'every_slide', slides_insert_warning_chars: '1000' },
    { slides_insert_target: 'new_slide', slides_insert_warning_chars: '1025' },
    { slides_insert_target: 'new_slide', slides_insert_warning_chars: '150' },
    { slides_insert_target: 'new_slide', slides_insert_warning_chars: '4050' },
    { slides_insert_target: 'new_slide' },
    null,
  ]) {
    assert.throws(() => ctx.saveSlidesPreferences(bad), /could not be saved/, JSON.stringify(bad));
  }
  assert.deepEqual(props.store, { slides_insert_target: 'new_slide', slides_insert_warning_chars: '3050' });
});

test('the Preferences page: a slider and two targets, the shared head and controls, and no HTML written from script', () => {
  assert.match(PREFERENCES, /<input type="range" id="slides-insert-warning-chars"/);
  assert.deepEqual([...PREFERENCES.matchAll(/<input type="radio" name="slides_insert_target" value="(\w+)">/g)].map((m) => m[1]),
    ['current_slide', 'new_slide']);
  for (const partial of ['shared/ui/head', 'shared/css/native-controls', 'css/tokens', 'slides/font-metrics']) {
    assert.ok(PREFERENCES.includes("include('" + partial + "')"), partial);
  }
  assert.doesNotMatch(PREFERENCES, /innerHTML|\.html\(/);
  assert.match(PREFERENCES, /\.saveSlidesPreferences\(\{/);
  // The slider's range is the server's, not typed into the page.
  assert.doesNotMatch(PREFERENCES, /min="\d|max="\d|step="\d/);
  // The server data is embedded safely.
  assert.match(PREFERENCES, /<script type="application\/json" id="app-config"><\?!= appConfigJson \?><\/script>/);
  assert.match(read('apps-script-slides/server/slides-host.gs'), /template\.appConfigJson = toEmbeddedJson_\(/);
});

/** Run the Preferences page's script against a small DOM stand-in. */
function runPreferencesPage(values) {
  const { ctx } = loadSlidesAddon({ preferences: values });
  let template = null;
  const create = ctx.HtmlService.createTemplateFromFile;
  ctx.HtmlService.createTemplateFromFile = (name) => { template = create(name); return template; };
  ctx.preferencesPopup();
  const elements = {};
  const element = (id) => (elements[id] = elements[id] || {
    id, textContent: '', value: '', disabled: false, listeners: {},
    classList: { toggle() {} },
    addEventListener(type, fn) { this.listeners[type] = fn; },
  });
  element('app-config').textContent = template.appConfigJson;
  const radios = ['current_slide', 'new_slide'].map((value) => ({ value, checked: false }));
  const saved = [];
  const page = vm.createContext({
    document: {
      getElementById: element,
      querySelectorAll: () => radios,
      querySelector: () => radios.find((radio) => radio.checked) || null,
    },
    google: { script: { host: { close() { saved.push('closed'); } }, run: {
      withSuccessHandler(fn) { this.ok = fn; return this; },
      withFailureHandler() { return this; },
      saveSlidesPreferences(payload) { saved.push(payload); this.ok(ctx.saveSlidesPreferences(payload)); },
    } } },
  });
  const twin = /<script>([\s\S]*?)<\/script>/.exec(read('apps-script-slides/slides/font-metrics.html'))[1];
  vm.runInContext(twin, page);
  const scripts = [...PREFERENCES.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  vm.runInContext(scripts[scripts.length - 1], page);
  return { ctx, page, elements, radios, saved };
}

test('the dialog shows the stored settings and says what the slider means', () => {
  const { elements, radios, page } = runPreferencesPage({ slides_insert_target: 'new_slide', slides_insert_warning_chars: '1000' });
  const slider = elements['slides-insert-warning-chars'];
  assert.deepEqual([slider.min, slider.max, slider.step, slider.value], [200, 4000, 50, '1000']);
  assert.deepEqual(radios.map((radio) => radio.checked), [false, true]);
  assert.equal(elements['sp-slider-value'].textContent, '1,000 characters');
  assert.equal(elements['sp-version'].textContent, 'Sefaria for Google Slides, version 0.1');
  assert.match(elements['sp-meaning-share'].textContent, /more than about 45% of the height of the place it is going\.$/);
  assert.match(elements['sp-meaning-fonts'].textContent, /^In a new full-slide box at 14 pt, that is: Noto Sans Hebrew about [\d,]+; Noto Serif Hebrew about [\d,]+ characters\./);
  assert.match(elements['sp-meaning-fonts'].textContent, /An estimate from the fonts' measurements, not from a real slide\./);
  // Moving the slider re-states it.
  slider.value = '4000';
  slider.listeners.input();
  assert.equal(elements['sp-slider-value'].textContent, '4,000 characters');
  assert.match(elements['sp-meaning-share'].textContent, /about 182% .*more than a box holds/);
  assert.equal(typeof page.spCapacity, 'function');
});

test('the dialog\'s arithmetic is the server\'s', () => {
  const { ctx, page } = runPreferencesPage({});
  // spCapacity mirrors slidesCapacity_.
  for (const [width, height, advance, line, size] of [[705.6, 390.6, 0.4354, 1.36, 14], [336.9, 342.76, 0.4354, 1.36, 14], [691.2, 376.2, 0.4354, 1.36, 14], [300, 200, 0.45, 1.15, 28]]) {
    assert.equal(page.spCapacity(width, height, advance, line, size), ctx.slidesCapacity_(width, height, advance, line, size));
  }
  // The "new full-slide box" line: the box a new insert makes, in the measured font.
  const frame = ctx.slidesNewBoxFrame_(720, 405);
  const usable = ctx.slidesUsableArea_(frame.width, frame.height);
  for (const font of ['Noto Sans Hebrew', 'Noto Serif Hebrew']) {
    const metrics = ctx.slidesFontMetrics_(font, true);
    const expected = ctx.slidesFillFraction_('1500') * ctx.slidesCapacity_(usable.width, usable.height, metrics.advance, metrics.line, 14);
    assert.ok(Math.abs(page.spNewBoxLimit(1500, font) - expected) < 1e-6, font);
  }
  assert.equal(page.spNewBoxLimit(1000, 'Verdana'), null, 'a font with no measurement is not quoted');
});

test('Save sends the two settings as chosen, and they are what the insert then reads', () => {
  const { ctx, elements, radios, saved } = runPreferencesPage({});
  radios[0].checked = false;
  radios[1].checked = true;
  elements['slides-insert-warning-chars'].value = '650';
  elements['sp-save'].listeners.click();
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), [{ slides_insert_target: 'new_slide', slides_insert_warning_chars: '650' }, 'closed']);
  const prefs = ctx.getPreferences();
  assert.equal(prefs.slides_insert_target, 'new_slide');
  assert.equal(prefs.slides_insert_warning_chars, '650');
});

test('every Slides page carries the shared Content-Security-Policy', () => {
  // The sidebar is the Docs add-on's template; Preferences includes the same head.
  for (const page of [read('apps-script-slides/core/sidebar.html'), PREFERENCES, HELP]) {
    assert.ok(page.includes("include('shared/ui/head')"));
  }
  assert.match(read('apps-script-slides/core/shared/ui/head.html'), /<meta http-equiv="Content-Security-Policy" content="img-src 'self' data: /);
});

// ── Help ───────────────────────────────────────────────────────────────────

test('Help opens the Slides add-on\'s own page, from the menu and the sidebar\'s Help button', () => {
  const { ctx, ui, html } = loadSlidesAddon();
  let template = null;
  const create = ctx.HtmlService.createTemplateFromFile;
  ctx.HtmlService.createTemplateFromFile = (name) => { template = create(name); return template; };
  ctx.openHelpModal();
  assert.equal(ui.dialogs.length, 1);
  assert.equal(ui.dialogs[0].title, 'Help');
  assert.deepEqual(html.filter((entry) => entry.did === 'template').map((entry) => entry.name), ['slides/help-modal']);
  const config = JSON.parse(template.appConfigJson);
  assert.equal(config.version, JSON.parse(read('docs/VERSION-slides.json')).version);
  assert.deepEqual(config.slider, { min: 200, max: 4000, step: 50, fallback: 1000 });
  // The sidebar's Help button asks the same function.
  assert.match(read('apps-script/sidebar/js/footer-actions.html'), /\$\('#open-help-modal'\)\.on\('click'[\s\S]*?\.openHelpModal\(\);/);
});

test('the Help page: the shared head, no HTML written from script, links that leave the dialog', () => {
  for (const partial of ['shared/ui/head', 'shared/css/native-controls', 'css/tokens']) {
    assert.ok(HELP.includes("include('" + partial + "')"), partial);
  }
  assert.doesNotMatch(HELP, /innerHTML|\.html\(|google\.script\.run/);
  assert.match(HELP, /<script type="application\/json" id="app-config"><\?!= appConfigJson \?><\/script>/);
  for (const [, attrs] of HELP.matchAll(/<a ([^>]*)>/g)) {
    assert.match(attrs, /target="_blank"/, attrs);
    assert.match(attrs, /rel="noopener noreferrer"/, attrs);
    assert.match(attrs, /href="https:\/\/(www|help)\.sefaria\.org\//, attrs);
  }
});

test('Help says what the add-on does: its menu, placement, the warning and what is not built', () => {
  const text = HELP.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // The menu it names is the menu there is.
  const { ctx, ui } = loadSlidesAddon();
  ctx.onOpen({});
  const manifest = JSON.parse(read('apps-script-slides/appsscript.json'));
  assert.match(text, new RegExp('Extensions → ' + manifest.addOns.common.name + ' → ' + ui.menus[0][0].label));
  for (const item of ui.menus[0]) if (item !== '-' && item.label !== 'Help') assert.ok(text.includes(item.label), item.label);
  // Every target Preferences offers, and the two buttons of the length warning.
  assert.match(text, /a new text box that fills the current slide, or a new blank slide after the current one/);
  const warning = read('apps-script-slides/slides/overflow-warning.html');
  for (const label of ['Insert anyway', 'Cancel']) {
    assert.ok(warning.includes('>' + label + '<'), label);
    assert.ok(text.includes(label), label);
  }
  // The range is the server's; the page's fallback text says the same.
  assert.match(text, /200 to 4,000 characters, 1,000 to start with/);
  // Every feature the overlay hides that has a name is listed as not built.
  for (const feature of ['Voices', 'Lexicon', 'Several translations', 'Line by line', 'Link Texts', 'Transform Divine Names',
    'Insert Source from Selection', 'Surprise Me']) {
    assert.ok(text.includes(feature), feature);
  }
  // The Session Library is built, for Texts' entries; it is no longer listed as missing.
  const missing = text.slice(text.lastIndexOf('Not in Slides yet'), text.lastIndexOf(' Privacy '));
  assert.match(missing, /^Not in Slides yet .*Surprise Me/);
  assert.doesNotMatch(missing, /Session Library/);
  assert.match(text, /Session Library/);
});

test('the Help page shows the version and range it is sent', () => {
  const { ctx } = loadSlidesAddon();
  let template = null;
  const create = ctx.HtmlService.createTemplateFromFile;
  ctx.HtmlService.createTemplateFromFile = (name) => { template = create(name); return template; };
  ctx.openHelpModal();
  const elements = {};
  const element = (id) => (elements[id] = elements[id] || { id, textContent: '' });
  element('app-config').textContent = template.appConfigJson.replace('"min":200', '"min":250');
  const page = vm.createContext({ document: { getElementById: element } });
  vm.runInContext(/<script>([\s\S]*?)<\/script>/.exec(HELP)[1], page);
  assert.equal(elements['sh-version'].textContent, 'Sefaria for Google Slides, version 0.1');
  assert.equal(elements['sh-slider-range'].textContent, '250 to 4,000 characters, 1,000 to start with');
});
