const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');

const app = path.resolve(__dirname, '../../apps-script');
const body = (file) => fs.readFileSync(path.join(app, file), 'utf8')
  .replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, '');

// A small jQuery adapter over real option nodes. The production partials build
// the lists, bind handlers and own request ordering; tests answer each RPC.
// linkedom does not implement a browser's multiple select, so option selection
// is represented explicitly while DOM queries and markup parsing stay real.
function page() {
  const { document } = parseHTML('<html><body>' +
    '<input class="output-mode-selection" value="both"><input class="bilingual-layout-selection" value="he-top">' +
    '<div class="translation-version-control"></div><div class="hebrew-version-control"></div>' +
    '<div class="suggestions"></div><button id="open-on-sefaria"></button></body></html>');
  const handlers = new WeakMap();
  function prepare() {
    document.querySelectorAll('option').forEach((option) => {
      if (option.__testOption) return;
      const selected = option.hasAttribute('selected');
      Object.defineProperty(option, 'selected', { value: selected, writable: true, configurable: true });
      option.__testOption = true;
    });
  }
  function wrap(nodes) {
    const list = Array.from(nodes || []);
    const api = {
      length: list.length, ...list,
      not(selector) { return wrap(list.filter((node) => !node.matches(selector))); },
      find(selector) { return wrap(list.flatMap((node) => Array.from(node.querySelectorAll(selector)))); },
      first() { return wrap(list.slice(0, 1)); },
      get(index) { return index === undefined ? list : list[index]; },
      each(fn) { list.forEach((node, i) => fn.call(node, i, node)); return api; },
      map(fn) { return { get: () => list.map((node, i) => fn.call(node, i, node)) }; },
      val(value) {
        if (value !== undefined) {
          list.forEach((node) => {
            if (node.tagName === 'SELECT') {
              const values = Array.isArray(value) ? value : [value];
              node.querySelectorAll('option').forEach((o) => { o.selected = values.includes(o.value); });
            } else node.value = value;
          });
          return api;
        }
        const node = list[0];
        if (!node) return '';
        if (node.tagName !== 'SELECT') return node.value || '';
        const options = Array.from(node.querySelectorAll('option'));
        const selected = options.filter((o) => o.selected && !o.disabled).map((o) => o.value);
        return node.hasAttribute('multiple') ? selected : selected[0] || '';
      },
      prop(key, value) {
        if (value === undefined) return list[0] && (key === 'multiple' ? list[0].hasAttribute('multiple') : list[0][key]);
        list.forEach((node) => { if (key === 'multiple') node.toggleAttribute('multiple', !!value); else node[key] = value; });
        return api;
      },
      html(value) {
        if (value === undefined) return list[0] ? list[0].innerHTML : '';
        list.forEach((node) => { node.innerHTML = value; }); prepare(); return api;
      },
      text(value) {
        if (value === undefined) return list[0] ? list[0].textContent : '';
        list.forEach((node) => { node.textContent = value; }); return api;
      },
      attr(key, value) { if (value === undefined) return list[0] && list[0].getAttribute(key); list.forEach((node) => node.setAttribute(key, value)); return api; },
      empty() { return api.html(''); },
      append(...others) { list.forEach((node) => others.forEach((other) => other.get().forEach((child) => node.appendChild(child)))); return api; },
      after(other) { if (list[0]) other.get().forEach((node) => list[0].after(node)); return api; },
      before(other) { if (list[0]) other.get().forEach((node) => list[0].before(node)); return api; },
      prepend(other) { list.forEach((node) => other.get().slice().reverse().forEach((child) => node.prepend(child))); return api; },
      off(events) { list.forEach((node) => { const h = handlers.get(node) || {}; delete h[events]; handlers.set(node, h); }); return api; },
      on(events, selector, fn) { const handler = typeof selector === 'function' ? selector : fn; list.forEach((node) => { const h = handlers.get(node) || {}; h[events] = handler; handlers.set(node, h); }); return api; },
      is(selector) { return selector === ':checked' ? !!(list[0] && list[0].checked) : list.some((node) => node.matches(selector)); },
      addClass() { return api; }, removeClass() { return api; }, toggleClass() { return api; }, show() { return api; }, hide() { return api; },
    };
    return api;
  }
  const $ = (selector) => {
    if (typeof selector !== 'string') return wrap([selector]);
    if (selector.startsWith('<')) { const el = document.createElement('div'); el.innerHTML = selector; return wrap(el.children); }
    return wrap(document.querySelectorAll(selector));
  };
  return { document, $, click(selector) {
    const node = document.querySelector(selector);
    handlers.get(node).click.call(node);
  }, change(selector, value, pointerSelection) {
    const node = document.querySelector(selector);
    $(node).val(value);
    const h = handlers.get(node) || {};
    const key = Object.keys(h).find((event) => event === 'change' || event.startsWith('change.'));
    assert.ok(key, selector + ' has its production change handler');
    h[key].call(node, {}, pointerSelection);
  } };
}

function load() {
  const dom = page(), calls = [], insertStates = [], timers = new Map();
  let nextTimer = 1;
  const ctx = {
    console, document: dom.document, $: dom.$, appMode: 'texts', textsPreviewStale: false,
    setTimeout(fn) { const id = nextTimer++; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
    TRANSLATION_LANGUAGE_CATALOG: [{ code: 'en', label: 'English' }, { code: 'he', label: 'Hebrew' }],
    normalizeLanguage: (v) => ({ key: v.language, label: v.language === 'he' ? 'Hebrew' : 'English' }),
    extractYear: () => null, normalizeOptionText: (value) => String(value || ''),
    normalizeHiddenTranslationLanguages: () => [], translationLanguageCodesMatching: () => [],
    escapeHTML: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    buildPreviewLoadingHTML: (s) => '<p>' + s + '</p>',
    setInsertButtonState: (enabled) => insertStates.push(enabled),
    updateResultsVisibility() {}, updateVersionControlsVisibility() {}, updateModeDependentSections() {},
    updateBilingualLayoutVisibility() {}, updateTranslationDetailsVisibility() {},
    updateHebrewOptionsVisibility() {}, updateTransliterationVisibility() {}, syncDisplayModeCards() {},
    showSidebarToast() {},
    google: { script: { run: {
      withSuccessHandler(ok) { return { withFailureHandler(fail) { return {
        findReferenceForSidebar(ref, versions, session) { calls.push({ name: 'fetch', ref, versions, session, ok, fail }); },
        setSidebarSessionState(session, payload) { calls.push({ name: 'save', session, payload, ok, fail }); },
        getSectionsTranslationCoverage(refs, opts) { calls.push({ name: 'coverage', refs, opts, ok, fail }); },
      }; } }; },
    } } },
  };
  vm.createContext(ctx);
  ['shared/ui/core-shared.html', 'sidebar/js/preferences-state.html', 'sidebar/js/preview-core.html', 'shared/contents/js.html', 'sidebar/js/search-controller.html']
    .forEach((file) => vm.runInContext(body(file), ctx, { filename: file }));
  Object.assign(ctx, {
    renderPreviewHTML: (data) => data.versionTitle + ' / ' + data.heVersionTitle,
    requestTranslationAvailability() {}, updateActionabilityUI() {},
    clearVersionSelectors() { ctx.activeTranslationOptions = null; },
    applyEffectivePreferencesToUI() { if (ctx.activeTranslationOptions) ctx.activeTranslationOptions.refresh(); },
    refreshSidebarLivePreview() { if (ctx.hasResolvedReference) ctx.updateSuggestion(ctx.data, ctx.data.ref); },
    sidebarSessionId: 'session-one', selectedRefValue: 'Genesis 1:1',
    selectedResultSummary: { label: 'Genesis 1:1' }, setFooterButtonStates() {},
  });
  const schedule = body('sidebar/js/composition-controls.html').match(/var SELECTED_RESULT_REFRESH_DELAY_MS[\s\S]*?\n}\n/)[0];
  vm.runInContext(schedule, ctx);
  const bindings = body('sidebar/js/event-bindings.html');
  const outputStart = bindings.indexOf("$('.output-mode-selection').on('change', function () {");
  const outputEnd = bindings.indexOf('\n});', outputStart) + '\n});'.length;
  vm.runInContext(bindings.slice(outputStart, outputEnd), ctx);
  const fetches = () => calls.filter((c) => c.name === 'fetch');
  const coverage = () => calls.filter((c) => c.name === 'coverage');
  return { ctx, ...dom, calls, insertStates, fetches, coverage, tick() {
    const entry = timers.entries().next().value;
    assert.ok(entry, 'a refresh timer is pending');
    timers.delete(entry[0]); entry[1]();
  },
    start(data = payload()) { ctx.resolveSelectedResult(data.ref, data.ref); fetches().at(-1).ok(data); },
    answer(data) { fetches().at(-1).ok(data); },
    picks: () => Array.from(ctx.orderedTranslationVersions),
  };
}

function payload(en = 'Default', he = 'Source default', ref = 'Genesis 1:1') {
  return { ref, indexTitle: ref.startsWith('Genesis') ? 'Genesis' : 'Exodus', text: en + ' text', he: 'בראשית',
    versionTitle: en, heVersionTitle: he,
    versions: ['Default', 'Chosen ', 'Third'].map((versionTitle) => ({ language: 'en', versionTitle }))
      .concat(['Source default', 'Source chosen'].map((versionTitle) => ({ language: 'he', versionTitle }))),
  };
}

function choose(env, en = 'Chosen ', he = 'Source chosen') {
  env.change('#translation-version-selection', [en]); env.answer(payload(en, 'Source default'));
  env.change('#he-version-selection', he); env.answer(payload(en, he));
}

test('Source editions keeps the full Tanach.us edition and preserves an already selected variant', () => {
  const full = "Tanach with Ta'amei Hamikra";
  const nikkud = 'Tanach with Nikkud';
  const plain = 'Tanach with Text Only';
  const editions = [full, nikkud, plain].map((versionTitle) => ({ versionTitle, language: 'he' }));
  const values = (env) => [...env.document.querySelectorAll('.he-version-selection option')].map((option) => option.value);

  const normal = load();
  const starting = payload();
  starting.versions.push(...editions);
  normal.start(starting);
  assert.ok(values(normal).includes('Source chosen'));
  assert.ok(values(normal).includes(full));
  assert.ok(!values(normal).includes(nikkud) && !values(normal).includes(plain));
  assert.equal(normal.document.querySelector('.he-version-selection option[value="' + full + '"]').textContent, 'Tanach.us (full edition)');
  normal.change('#he-version-selection', full);
  assert.equal(normal.fetches().at(-1).versions.he, full, 'fetch uses the exact Sefaria title');

  const selected = load();
  selected.start({ ...starting, heVersionTitle: nikkud });
  assert.ok(values(selected).includes(nikkud));
  assert.ok(!values(selected).includes(plain));
  assert.equal(selected.$('#he-version-selection').val(), nikkud);
  selected.ctx.refreshSidebarLivePreview();
  assert.equal(selected.$('#he-version-selection').val(), nikkud);

  const noFull = load();
  noFull.start({ ...starting, versions: starting.versions.filter((entry) => entry.versionTitle !== full) });
  assert.ok(values(noFull).includes(nikkud) && values(noFull).includes(plain));
});

test('Insertion Options wait for saves and refetch the exact chosen translation and source', () => {
  const env = load(); env.start(); choose(env);
  env.ctx.saveSessionPreference({ nekudot: 'false' }); env.ctx.scheduleSelectedResultRefresh();
  env.ctx.saveSessionPreference({ teamim: 'false' }); env.ctx.scheduleSelectedResultRefresh();
  const before = env.fetches().length;
  env.tick(); assert.equal(env.fetches().length, before, 'no fetch before the queued saves finish');
  env.calls.find((c) => c.name === 'save').ok({ nekudot: 'false' });
  env.calls.filter((c) => c.name === 'save').at(-1).ok({ nekudot: 'false', teamim: 'false' });
  env.tick();
  const request = env.fetches().at(-1);
  assert.deepEqual({ ...request.versions }, { en: 'Chosen ', he: 'Source chosen' });
  assert.equal(request.session, 'session-one');
  assert.equal(env.insertStates.at(-1), false);
  request.ok(payload('Chosen ', 'Source chosen'));
  assert.deepEqual(env.picks(), ['Chosen ']);
  assert.equal(env.$('#he-version-selection').val(), 'Source chosen');
  assert.equal(env.$('.suggestions').text(), 'Chosen  / Source chosen');
  assert.equal(env.ctx.data.versionTitle, 'Chosen ');
  assert.equal(env.insertStates.at(-1), true);
});

test('a version change and same-passage rebuild keep the translation list viewport', () => {
  const env = load();
  env.start();
  const list = () => env.document.querySelector('#translation-version-selection');
  const filter = () => env.document.querySelector('#translation-version-filter');
  list().scrollTop = 120;
  env.change('#translation-version-selection', ['Third']);
  env.answer(payload('Third'));
  assert.equal(list().scrollTop, 120);

  env.change('#translation-version-selection', ['Third', 'Default'], ['Third', 'Default']);
  filter().value = 'Third';
  list().scrollTop = 65;
  env.ctx.refreshSidebarLivePreview();
  assert.equal(list().scrollTop, 65);
  assert.equal(filter().value, 'Third');
  assert.deepEqual(env.picks(), ['Third', 'Default']);
  assert.deepEqual([...list().querySelectorAll('option')].map((option) => option.value), ['Third']);

  env.start(payload('Default', 'Source default', 'Exodus 1:1'));
  assert.equal(filter().value, '');
  assert.notEqual(list().scrollTop, 65);
});

test('local rebuilds and fetch refreshes keep ordered multiple choices and the range anchor', () => {
  const env = load(); env.start(); choose(env);
  env.change('#translation-version-selection', ['Chosen ', 'Default', 'Third'], ['Chosen ', 'Third', 'Default']);
  env.ctx.translationSelectionAnchor = 'Third';
  env.ctx.refreshSidebarLivePreview();
  assert.deepEqual(env.picks(), ['Chosen ', 'Third', 'Default']);
  assert.equal(env.ctx.translationSelectionAnchor, 'Third');
  env.ctx.refreshSelectedResult();
  assert.deepEqual({ ...env.fetches().at(-1).versions }, { en: 'Chosen ', he: 'Source chosen' });
  env.answer(payload('Chosen ', 'Source chosen'));
  assert.deepEqual(env.picks(), ['Chosen ', 'Third', 'Default']);
  assert.equal(env.ctx.translationSelectionAnchor, 'Third');
  env.$('.bilingual-layout-selection').val('he-right');
  env.ctx.refreshSidebarLivePreview();
  assert.deepEqual(env.picks(), ['Chosen '], 'a one-translation layout keeps the first pick');
  assert.equal(env.$('#he-version-selection').val(), 'Source chosen');
});

test('an options refresh of a newly selected reference cannot revive the previous passage or editions', () => {
  const env = load(); env.start(); choose(env);
  env.ctx.resolveSelectedResult('Exodus 1:1', 'Exodus 1:1');
  const older = env.fetches().at(-1);
  env.ctx.refreshSelectedResult();
  const latest = env.fetches().at(-1);
  assert.equal(latest.ref, 'Exodus 1:1'); assert.deepEqual({ ...latest.versions }, { browseBook: true });
  latest.ok(payload('Default', 'Source default', 'Exodus 1:1'));
  older.ok(payload('Chosen ', 'Source chosen', 'Exodus 1:1'));
  assert.equal(env.ctx.data.ref, 'Exodus 1:1');
  assert.equal(env.ctx.data.versionTitle, 'Default');
  assert.deepEqual(env.picks(), ['Default']);
  assert.equal(env.$('#he-version-selection').val(), 'Source default');
});

test('a refresh missing the exact chosen edition retains both pickers and disables insertion', () => {
  const env = load(); env.start(); choose(env);
  env.ctx.refreshSelectedResult();
  env.answer(payload('Default', 'Source chosen'));
  assert.deepEqual(env.picks(), ['Chosen ']);
  assert.equal(env.$('#translation-version-selection').val()[0], 'Chosen ');
  assert.equal(env.$('#he-version-selection').val(), 'Source chosen');
  assert.equal(env.ctx.hasResolvedReference, false);
  assert.equal(env.insertStates.at(-1), false);
  assert.match(env.$('.suggestions').text(), /no text for this passage/);
});

test('a newer edition fetch started by rebuilding the preview owns the disabled insertion state', () => {
  const env = load();
  env.ctx.pendingPreferredVersions = { en: 'Chosen ', he: 'Source chosen' };
  env.start();
  const pending = env.fetches().at(-1);
  assert.deepEqual({ ...pending.versions }, { en: 'Chosen ', he: 'Source chosen' });
  assert.equal(env.ctx.hasResolvedReference, false);
  assert.equal(env.insertStates.at(-1), false);
  assert.equal(env.ctx.data.ref, undefined, 'the outer default reply did not become insertable');
  pending.ok(payload('Chosen ', 'Source chosen'));
  assert.equal(env.ctx.data.versionTitle, 'Chosen ');
  assert.equal(env.ctx.hasResolvedReference, true);
});

test('out-of-order edition and options replies cannot overwrite a later selection', () => {
  const env = load(); env.start();
  env.change('#translation-version-selection', ['Chosen ']);
  const first = env.fetches().at(-1);
  env.ctx.refreshSelectedResult();
  const refresh = env.fetches().at(-1);
  assert.equal(refresh.versions.en, 'Chosen ', 'a pending choice outranks the last loaded edition');
  env.change('#translation-version-selection', ['Third']);
  const latest = env.fetches().at(-1);
  latest.ok(payload('Third'));
  refresh.ok(payload('Chosen ')); first.ok(payload('Chosen '));
  assert.deepEqual(env.picks(), ['Third']);
  assert.equal(env.ctx.data.versionTitle, 'Third');
  assert.equal(env.$('.suggestions').text(), 'Third / Source default');
  assert.equal(env.insertStates.at(-1), true);
});

test('an edition reply while another tab is shown leaves that tab alone and refreshes on return', () => {
  const env = load(); env.start();
  env.change('#translation-version-selection', ['Chosen ']);
  const request = env.fetches().at(-1);
  env.ctx.appMode = 'voices'; env.$('.suggestions').text('Voices preview');
  request.ok(payload('Chosen '));
  assert.equal(env.$('.suggestions').text(), 'Voices preview');
  assert.equal(env.ctx.textsPreviewStale, true);
  env.ctx.appMode = 'texts'; env.ctx.refreshSelectedResult();
  assert.equal(env.fetches().at(-1).versions.en, 'Chosen ');
  env.answer(payload('Chosen '));
  assert.equal(env.ctx.data.versionTitle, 'Chosen ');
});

test('changing fetch-time options invalidates an older edition reply before the saves finish', () => {
  const env = load(); env.start();
  env.change('#translation-version-selection', ['Chosen ']);
  const older = env.fetches().at(-1);
  env.ctx.saveSessionPreference({ nekudot: 'false' }); env.ctx.scheduleSelectedResultRefresh();
  older.ok(payload('Chosen '));
  assert.equal(env.ctx.hasResolvedReference, false);
  assert.equal(env.insertStates.at(-1), false);
  assert.match(env.$('.suggestions').text(), /Updating preview/);
  env.calls.find((c) => c.name === 'save').ok({ nekudot: 'false' }); env.tick();
  const latest = env.fetches().at(-1);
  assert.equal(latest.versions.en, 'Chosen ');
  latest.ok(payload('Chosen '));
  assert.equal(env.ctx.hasResolvedReference, true);
});

test('a transient edition or options-fetch error keeps the exact choices available to retry', () => {
  for (const fromOptions of [false, true]) {
    const env = load(); env.start(); choose(env);
    if (fromOptions) env.ctx.refreshSelectedResult();
    else env.change('#translation-version-selection', ['Chosen ']);
    env.fetches().at(-1).fail(new Error('Sefaria is temporarily unavailable.'));
    assert.equal(env.ctx.hasResolvedReference, false);
    assert.equal(env.insertStates.at(-1), false);
    assert.deepEqual(env.picks(), ['Chosen ']);
    assert.equal(env.$('#he-version-selection').val(), 'Source chosen');
    assert.equal(env.ctx.translationAvailabilityByRef['Genesis 1:1::Chosen '], true,
      'a transport error must not declare the edition empty');
    env.ctx.refreshSelectedResult();
    assert.deepEqual({ ...env.fetches().at(-1).versions }, { en: 'Chosen ', he: 'Source chosen' });
    env.answer(payload('Chosen ', 'Source chosen'));
    assert.equal(env.ctx.hasResolvedReference, true);
  }
});

test('edition picks during a pending options save wait and fetch only the final choices', () => {
  const env = load(); env.start();
  env.ctx.saveSessionPreference({ nekudot: 'false' }); env.ctx.scheduleSelectedResultRefresh();
  const before = env.fetches().length;
  env.change('#translation-version-selection', ['Chosen ']);
  env.change('#he-version-selection', 'Source chosen');
  env.change('#translation-version-selection', ['Third']);
  assert.deepEqual(env.picks(), ['Third'], 'the latest click is selected immediately');
  assert.equal(env.$('#he-version-selection').val(), 'Source chosen');
  assert.equal(env.fetches().length, before, 'no edition request can read the old saved filters');
  assert.equal(env.ctx.hasResolvedReference, false);
  assert.equal(env.insertStates.at(-1), false);
  env.tick();
  assert.equal(env.fetches().length, before, 'the timer still waits for the save');
  env.calls.find((c) => c.name === 'save').ok({ nekudot: 'false' });
  env.tick();
  const request = env.fetches().at(-1);
  assert.deepEqual({ ...request.versions }, { en: 'Third', he: 'Source chosen' });
  assert.equal(env.fetches().length, before + 1);
  assert.equal(env.ctx.hasResolvedReference, false, 'the saved filters still need a matching text response');
  request.ok(payload('Third', 'Source chosen'));
  assert.equal(env.ctx.hasResolvedReference, true);
  assert.equal(env.insertStates.at(-1), true);
});

test('a new reference picked while options are saving cannot bypass the pending refresh', () => {
  const env = load(); env.start(); choose(env);
  env.ctx.resolveSelectedResult('Exodus 1:1', 'Exodus 1:1');
  const older = env.fetches().at(-1);
  env.ctx.saveSessionPreference({ teamim: 'false' }); env.ctx.scheduleSelectedResultRefresh();
  const before = env.fetches().length;
  env.ctx.resolveSelectedResult('Exodus 1:2', 'Exodus 1:2');
  older.ok(payload('Default', 'Source default', 'Exodus 1:1'));
  assert.equal(env.fetches().length, before);
  assert.equal(env.ctx.selectedRefValue, 'Exodus 1:2');
  assert.equal(env.ctx.hasResolvedReference, false);
  assert.equal(env.insertStates.at(-1), false);
  env.calls.find((c) => c.name === 'save').ok({ teamim: 'false' }); env.tick();
  const request = env.fetches().at(-1);
  assert.equal(request.ref, 'Exodus 1:2');
  assert.deepEqual({ ...request.versions }, { browseBook: true }, 'a new reference does not inherit the previous editions');
  request.ok(payload('Default', 'Source default', 'Exodus 1:2'));
  assert.equal(env.ctx.data.ref, 'Exodus 1:2');
  assert.equal(env.ctx.hasResolvedReference, true);
});

test('fetch-time options changed before the first result still delay that result until saved', () => {
  const env = load(); env.ctx.selectedRefValue = null;
  env.ctx.saveSessionPreference({ translation_punctuation: 'false' }); env.ctx.scheduleSelectedResultRefresh();
  env.ctx.resolveSelectedResult('Genesis 1:1', 'Genesis 1:1');
  assert.equal(env.fetches().length, 0);
  assert.equal(env.ctx.hasResolvedReference, false);
  env.calls.find((c) => c.name === 'save').ok({ translation_punctuation: 'false' }); env.tick();
  assert.equal(env.fetches().length, 1);
  env.answer(payload());
  assert.equal(env.ctx.hasResolvedReference, true);
});

test('an unrelated font save does not delay an edition fetch', () => {
  const env = load(); env.start();
  env.ctx.saveSessionPreference({ translation_font: 'Arial' });
  const before = env.fetches().length;
  env.change('#translation-version-selection', ['Chosen ']);
  assert.equal(env.fetches().length, before + 1);
  assert.equal(env.ctx.sessionSaveQueue.inFlight, true);
  env.answer(payload('Chosen '));
  assert.equal(env.ctx.hasResolvedReference, true);
});

test('a queued options refresh that finishes in another tab is fetched when Texts returns', () => {
  const env = load(); env.start(); choose(env);
  env.ctx.saveSessionPreference({ nekudot: 'false' }); env.ctx.scheduleSelectedResultRefresh();
  env.ctx.appMode = 'voices'; env.$('.suggestions').text('Voices preview');
  const before = env.fetches().length;
  env.calls.find((c) => c.name === 'save').ok({ nekudot: 'false' }); env.tick();
  assert.equal(env.fetches().length, before);
  assert.equal(env.$('.suggestions').text(), 'Voices preview');
  assert.equal(env.ctx.textsPreviewStale, true, 'the restored unresolved Texts selection knows to fetch');
  env.ctx.appMode = 'texts'; env.ctx.refreshSelectedResult();
  assert.deepEqual({ ...env.fetches().at(-1).versions }, { en: 'Chosen ', he: 'Source chosen' });
  env.answer(payload('Chosen ', 'Source chosen'));
  assert.equal(env.ctx.hasResolvedReference, true);
});

for (const mode of ['en', 'he']) {
  test('switching to ' + mode + ' recovers from a missing unused edition and switching back to Both revalidates it', () => {
    const env = load(); env.start(); choose(env);
    const partial = payload('Chosen ', 'Source chosen');
    if (mode === 'en') { partial.heVersionTitle = ''; partial.he = []; }
    else { partial.versionTitle = ''; partial.text = []; }
    env.ctx.refreshSelectedResult();
    env.answer(partial);
    assert.equal(env.ctx.hasResolvedReference, false);
    assert.equal(env.insertStates.at(-1), false);
    const previous = env.ctx.data;
    const before = env.fetches().length;

    env.change('.output-mode-selection', mode);
    assert.equal(env.fetches().length, before + 1);
    assert.equal(env.ctx.data, previous, 'a display switch cannot make stale text insertable');
    assert.equal(env.insertStates.at(-1), false);
    env.answer(partial);
    assert.equal(env.ctx.hasResolvedReference, true);
    assert.equal(env.ctx.data, partial);
    assert.equal(env.insertStates.at(-1), true);

    env.change('.output-mode-selection', 'both');
    assert.equal(env.fetches().length, before + 2);
    assert.equal(env.ctx.hasResolvedReference, false);
    assert.equal(env.insertStates.at(-1), false);
    env.answer(partial);
    assert.equal(env.ctx.hasResolvedReference, false);
    assert.equal(env.insertStates.at(-1), false);
    assert.match(env.$('.suggestions').text(), /Choose another edition/);
  });
}

test('switching display with both selected editions already loaded reuses the valid preview', () => {
  const env = load(); env.start(); choose(env);
  const before = env.fetches().length;
  env.change('.output-mode-selection', 'en');
  env.change('.output-mode-selection', 'both');
  assert.equal(env.fetches().length, before);
  assert.equal(env.ctx.hasResolvedReference, true);
  assert.equal(env.ctx.data.versionTitle, 'Chosen ');
  assert.deepEqual(env.picks(), ['Chosen ']);
});


for (const missingMode of ['en', 'he']) {
  test('a missing default ' + missingMode + ' output blocks Insert and Display can recover to its available language or Both', () => {
    const env = load();
    env.$('.output-mode-selection').val(missingMode);
    const partial = payload(missingMode === 'en' ? '' : 'Default', missingMode === 'he' ? '' : 'Source default');
    if (missingMode === 'en') partial.text = [];
    else partial.he = [];
    partial.versions = partial.versions.filter((version) => version.language !== missingMode);
    env.start(partial);
    assert.equal(env.ctx.hasResolvedReference, false);
    assert.equal(env.insertStates.at(-1), false);
    assert.match(env.$('.suggestions').text(), /No (translation|original) text is available.*or Both in Display/);
    assert.equal(env.ctx.selectedResultSummary.status, 'Choose another Display option');

    const availableMode = missingMode === 'en' ? 'he' : 'en';
    env.change('.output-mode-selection', availableMode);
    env.answer(partial);
    assert.equal(env.ctx.hasResolvedReference, true);
    assert.equal(env.insertStates.at(-1), true);
    assert.equal(env.ctx.data, partial);
    const before = env.fetches().length;
    env.change('.output-mode-selection', 'both');
    assert.equal(env.fetches().length, before, 'Both reuses the available language; no explicit missing edition was chosen');
    assert.equal(env.ctx.hasResolvedReference, true);
    env.change('.output-mode-selection', missingMode);
    env.answer(partial);
    assert.equal(env.ctx.hasResolvedReference, false);
    assert.equal(env.insertStates.at(-1), false);
    assert.match(env.$('.suggestions').text(), /or Both in Display/);
  });
}


test('a root book opens its table of contents and clicking a chapter then enables insertion', () => {
  const env = load();
  env.ctx.resolveSelectedResult('Genesis', 'Genesis');
  assert.equal(env.fetches().at(-1).versions.browseBook, true);
  env.answer({
    ref: 'Genesis', indexTitle: 'Genesis',
    bookContents: [{ ref: 'Genesis 1', label: 'Chapter 1' }, { ref: 'Genesis 2', label: 'Chapter 2' }],
  });
  assert.equal(env.ctx.hasResolvedReference, false);
  assert.equal(env.insertStates.at(-1), false);
  assert.match(env.$('.suggestions').text(), /Genesis · Table of contents/);
  env.$('#book-contents-section').val('Genesis 2');
  env.click('.book-contents button');
  assert.equal(env.fetches().at(-1).ref, 'Genesis 2');
  env.answer(payload('Default', 'Source default', 'Genesis 2'));
  assert.equal(env.insertStates.at(-1), true);
  assert.equal(env.ctx.data.ref, 'Genesis 2');
  // The chapter leads back to the book's contents; a refresh keeps the way back.
  assert.equal(env.$('.contents-back').text(), '‹ Genesis');
  env.ctx.refreshSelectedResult();
  env.answer(payload('Default', 'Source default', 'Genesis 2'));
  assert.equal(env.$('.contents-back').length, 1);
  env.click('.contents-back');
  assert.equal(env.fetches().at(-1).ref, 'Genesis');
  assert.equal(env.fetches().at(-1).versions.browseBook, true);
});

test('a part’s contents open its whole range, which a long one inserts only once "Insert all" is ticked', () => {
  const env = load();
  const gates = [];
  env.ctx.setFooterButtonStates = () => gates.push(env.ctx.wholeSectionAwaitsConfirmation());
  const limits = { segments: 150, characters: 60000, ceilingSegments: 600, ceilingCharacters: 250000 };
  const whole = { ref: 'Rashi on Genesis 1:1-31', label: 'Whole chapter', whole: true, of: 'Rashi on Genesis 1',
    noun: ['comment', 'comments'], childNoun: ['verse', 'verses'] };
  const contents = (size, segments) => ({
    ref: 'Rashi on Genesis 1', indexTitle: 'Rashi on Genesis', contentsOf: 'section', parentRef: 'Rashi on Genesis',
    segmentNoun: ['comment', 'comments'], wholeLimits: limits,
    bookContents: [{ ...whole, segments, size }, { ref: 'Rashi on Genesis 1:1', label: 'Verse 1', segments: 3 }],
  });

  env.ctx.resolveSelectedResult('Rashi on Genesis 1', 'Rashi on Genesis 1');
  assert.equal(env.fetches().at(-1).versions.browseBook, true);
  env.answer(contents('long', 260));
  const listed = env.$('.suggestions').text();
  assert.match(listed, /Rashi on Genesis 1 · Contents/);
  assert.match(listed, /Whole chapter · 260 comments \(long\)/);
  assert.match(listed, /Verse 1 · 3 comments/);

  // The first option, set directly: linkedom's option.selected = false on a
  // later option clears an earlier one, so the adapter's val() can't pick it.
  env.document.querySelector('#book-contents-section option').selected = true;
  env.click('.book-contents-open');
  assert.equal(env.fetches().at(-1).ref, 'Rashi on Genesis 1:1-31');
  env.answer(payload('Default', 'Source default', 'Rashi on Genesis 1:1-31'));
  assert.match(env.$('.whole-section-note').text(),
    /Rashi on Genesis 1 is 260 comments\. Inserting it all can take a minute and makes a long passage\. Choose verses from its contents, or tick to insert it all\./);
  assert.match(env.$('.whole-section-confirm').text(), /Insert all 260 comments/);
  // Add Source is enabled through setFooterButtonStates, which asks this.
  assert.equal(env.ctx.wholeSectionAwaitsConfirmation(), true, 'Add Source waits for the tick');
  assert.equal(env.document.querySelectorAll('.contents-back').length, 1, 'one way back: the note’s own');

  env.document.querySelector('#whole-section-confirm').checked = true;
  env.change('#whole-section-confirm', 'on');
  assert.equal(gates.at(-1), false);
  // A refresh of the same range keeps the tick.
  env.ctx.refreshSelectedResult();
  env.answer(payload('Default', 'Source default', 'Rashi on Genesis 1:1-31'));
  assert.equal(env.document.querySelector('#whole-section-confirm').checked, true);
  assert.equal(env.ctx.wholeSectionAwaitsConfirmation(), false);

  // Back to the contents; another passage needs no tick.
  env.click('.whole-section-note .contents-back');
  assert.equal(env.fetches().at(-1).ref, 'Rashi on Genesis 1');
  assert.equal(env.fetches().at(-1).versions.browseBook, true);
  env.answer(contents('long', 260));
  env.click('.book-contents .contents-back');
  assert.equal(env.fetches().at(-1).ref, 'Rashi on Genesis');
  env.ctx.resolveSelectedResult('Genesis 1:1', 'Genesis 1:1');
  env.answer(payload());
  assert.equal(env.ctx.wholeSectionAwaitsConfirmation(), false);
});

test('a part too long to insert whole is not fetched; its contents say to choose parts', () => {
  const env = load();
  env.ctx.resolveSelectedResult('Rashi on Genesis 1', 'Rashi on Genesis 1');
  env.answer({
    ref: 'Rashi on Genesis 1', indexTitle: 'Rashi on Genesis', contentsOf: 'section', segmentNoun: ['comment', 'comments'],
    wholeLimits: { segments: 150, characters: 60000, ceilingSegments: 600, ceilingCharacters: 250000 },
    bookContents: [{ ref: 'Rashi on Genesis 1:1-31', label: 'Whole chapter', whole: true, of: 'Rashi on Genesis 1', segments: 900,
      size: 'tooLong', noun: ['comment', 'comments'], childNoun: ['verse', 'verses'] }, { ref: 'Rashi on Genesis 1:1', label: 'Verse 1', segments: 3 }],
  });
  assert.match(env.$('.suggestions').text(), /Whole chapter · 900 comments \(too long to insert whole\)/);
  const before = env.fetches().length;
  // The first option, set directly: linkedom's option.selected = false on a
  // later option clears an earlier one, so the adapter's val() can't pick it.
  env.document.querySelector('#book-contents-section option').selected = true;
  env.click('.book-contents-open');
  assert.equal(env.fetches().length, before);
  assert.match(env.$('.book-contents').text(), /Rashi on Genesis 1 is 900 comments, too long to insert at once\. Choose verses below\./);
});

test('a first part opened because the contents could not be read says so above the preview', () => {
  const env = load();
  env.ctx.resolveSelectedResult('Rashi on Genesis 1', 'Rashi on Genesis 1');
  env.answer({ ...payload('Default', 'Source default', 'Rashi on Genesis 1:1'),
    contentsNotice: 'Sefaria’s contents for Rashi on Genesis 1 couldn’t be read, so only its first part, Rashi on Genesis 1:1, was opened.' });
  assert.match(env.$('.contents-notice').text(), /only its first part, Rashi on Genesis 1:1, was opened/);
});

test('a tier of a book with named parts shows the tiers above it as a path, and a part opened from it leads back', () => {
  const env = load();
  const prep = 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers';
  const tier = {
    ref: prep, indexTitle: 'Siddur Ashkenaz', contentsOf: 'tier', title: 'Preparatory Prayers', parentRef: 'Siddur Ashkenaz, Weekday, Shacharit',
    path: [{ ref: 'Siddur Ashkenaz', label: 'Siddur Ashkenaz' }, { ref: 'Siddur Ashkenaz, Weekday', label: 'Weekday' },
      { ref: 'Siddur Ashkenaz, Weekday, Shacharit', label: 'Shacharit' }],
    bookContents: [{ ref: prep + ', Modeh Ani', label: 'Modeh Ani' },
      { ref: prep + ', Korbanot', label: 'Korbanot', tier: true, count: 8, noun: ['part', 'parts'] }],
  };
  env.ctx.resolveSelectedResult(prep, prep);
  assert.equal(env.fetches().at(-1).versions.browseBook, true);
  env.answer(tier);
  assert.equal(env.ctx.hasResolvedReference, false);
  const contents = env.$('.book-contents');
  assert.match(contents.find('label').text(), /^Preparatory Prayers · Contents$/);
  assert.deepEqual(contents.find('.contents-path-link').map(function () { return this.textContent; }).get(),
    ['Siddur Ashkenaz', 'Weekday', 'Shacharit']);
  assert.equal(contents.find('.contents-path-here').text(), 'Preparatory Prayers');
  assert.equal(contents.find('.contents-back').length, 0, 'the path replaces the back button');
  assert.match(contents.text(), /Korbanot · 8 parts/);

  // A tier above opens its own list.
  env.click('.contents-path-link');
  assert.equal(env.fetches().at(-1).ref, 'Siddur Ashkenaz');
  assert.equal(env.fetches().at(-1).versions.browseBook, true);

  // A prayer opened from the tier leads back to it; another passage doesn't.
  env.ctx.resolveSelectedResult(prep, prep);
  env.answer(tier);
  env.document.querySelector('#book-contents-section option').selected = true;
  env.click('.book-contents-open');
  assert.equal(env.fetches().at(-1).ref, prep + ', Modeh Ani');
  env.answer(payload('Default', 'Source default', prep + ', Modeh Ani'));
  assert.equal(env.$('.contents-back').text(), '‹ Preparatory Prayers');
  env.click('.contents-back');
  assert.equal(env.fetches().at(-1).ref, prep);
  env.answer(tier);
  env.ctx.resolveSelectedResult('Genesis 1:1', 'Genesis 1:1');
  env.answer(payload());
  assert.equal(env.$('.contents-back').length, 0);
});

test('a book with named parts opens at its top tier, with no path above it', () => {
  const env = load();
  env.ctx.resolveSelectedResult('Siddur Ashkenaz', 'Siddur Ashkenaz');
  env.answer({
    ref: 'Siddur Ashkenaz', indexTitle: 'Siddur Ashkenaz', contentsOf: 'tier', title: 'Siddur Ashkenaz', path: [],
    bookContents: [{ ref: 'Siddur Ashkenaz, Weekday', label: 'Weekday', tier: true, count: 3, noun: ['part', 'parts'] }],
  });
  assert.match(env.$('.book-contents label').text(), /^Siddur Ashkenaz · Table of contents$/);
  assert.equal(env.$('.contents-path').length, 0);
  assert.match(env.$('.book-contents').text(), /Weekday · 3 parts/);
  env.document.querySelector('#book-contents-section option').selected = true;
  env.click('.book-contents-open');
  assert.equal(env.fetches().at(-1).ref, 'Siddur Ashkenaz, Weekday');
  assert.equal(env.fetches().at(-1).versions.browseBook, true);
});

// ---- several sections (docs/contents-navigation-plan.md, step 3) ----------

const PREP = 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers';
const prepTier = (names = ['Modeh Ani', 'Netilat Yadayim', 'Asher Yatzar']) => ({
  ref: PREP, indexTitle: 'Siddur Ashkenaz', contentsOf: 'tier', title: 'Preparatory Prayers',
  path: [{ ref: 'Siddur Ashkenaz', label: 'Siddur Ashkenaz' }],
  bookContents: names.map((name) => ({ ref: PREP + ', ' + name, label: name })),
});

// What getSectionsTranslationCoverage answers for the three prayers.
const prepCoverage = () => ({ language: 'en', incomplete: false, priority: { 'Metsudah Siddur': 0, Community: 0 }, sections: [
  { ref: PREP + ', Modeh Ani', checked: true, segments: 1, editions: { 'Metsudah Siddur': 1, Community: 1 } },
  { ref: PREP + ', Netilat Yadayim', checked: true, segments: 1, editions: { 'Metsudah Siddur': 1 } },
  { ref: PREP + ', Asher Yatzar', checked: true, segments: 2, editions: { Community: 1 } },
] });

test('a tier of passages offers “All of …”, a summary of its parts that Add Source inserts', () => {
  const env = load();
  env.ctx.resolveSelectedResult(PREP, PREP);
  env.answer(prepTier());
  const options = [...env.document.querySelectorAll('#book-contents-section option')];
  assert.equal(options[0].textContent, 'All of Preparatory Prayers · 3 parts');
  options[0].selected = true;
  assert.equal(env.$('.contents-browse').text(), 'Browse…');

  const before = env.fetches().length;
  env.click('.book-contents-open');
  assert.equal(env.fetches().length, before, 'nothing is fetched for the summary');
  const summary = env.$('.several-sections');
  assert.equal(summary.find('.several-sections-heading').text(), '3 sections selected. They will be inserted in this order:');
  assert.deepEqual(summary.find('li').map(function () { return this.textContent; }).get(), ['Modeh Ani', 'Netilat Yadayim', 'Asher Yatzar']);
  // Which English translations Sefaria has for each: Add Source waits for it.
  assert.equal(env.$('.several-sections-editions').text(), 'Checking which English translations Sefaria has for each…');
  assert.deepEqual(env.coverage()[0].refs, prepTier().bookContents.map((e) => e.ref));
  assert.deepEqual(JSON.parse(JSON.stringify(env.coverage()[0].opts)), { language: 'en' });
  assert.equal(env.ctx.severalSectionsCanInsert(), false);
  env.coverage()[0].ok(prepCoverage());
  // Most coverage first: Metsudah has two in full; Asher Yatzar, in neither in
  // full, takes the one with most of it, and says how much.
  assert.deepEqual(env.$('.several-sections-list li').map(function () { return this.textContent; }).get(),
    ['Modeh AniMetsudah Siddur', 'Netilat YadayimMetsudah Siddur', 'Asher YatzarCommunity (1 of 2 passages translated)']);
  assert.match(env.$('.several-sections').text(), /Each with its own title and credit; a translation never fills another’s gaps\./);
  assert.equal(env.ctx.severalSectionsCanInsert(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(env.ctx.severalSectionsTranslations(env.ctx.data.severalSections))), {
    [PREP + ', Modeh Ani']: 'Metsudah Siddur', [PREP + ', Netilat Yadayim']: 'Metsudah Siddur', [PREP + ', Asher Yatzar']: 'Community' });
  assert.deepEqual(env.ctx.data.severalSections.sources.map((s) => s.ref), prepTier().bookContents.map((e) => e.ref));
  assert.equal(env.ctx.hasResolvedReference, false, 'not one passage');
  assert.equal(env.ctx.selectedRefValue, null, 'an options refresh fetches nothing');
  env.ctx.refreshSelectedResult();
  assert.equal(env.fetches().length, before);

  // ‹ Preparatory Prayers goes back to the list; another passage drops the summary.
  assert.equal(summary.find('.contents-back').text(), '‹ Preparatory Prayers');
  env.click('.several-sections .contents-back');
  assert.equal(env.fetches().at(-1).ref, PREP);
  assert.equal(env.ctx.data.severalSections, undefined);
});

test('a run of neighbours is one passage; a long answer waits for its tickbox', () => {
  const env = load();
  env.ctx.showSeveralSections([{ ref: 'Tosafot on Berakhot 2a:1', label: 'Line 1', count: 1 },
    { ref: 'Tosafot on Berakhot 2a:7-13', label: 'Line 7 – Line 13', count: 3 }], 'Tosafot on Berakhot 2a', 'Tosafot on Berakhot 2a');
  assert.deepEqual(env.$('.several-sections-list li').map(function () { return this.textContent; }).get(),
    ['Line 1', 'Line 7 – Line 13 (as one passage)']);
  const several = env.ctx.data.severalSections;
  assert.equal(env.ctx.severalSectionsAwaitConfirmation(), false);
  env.ctx.setFooterButtonStates = () => {};
  env.ctx.showSeveralSectionsConfirm(several, { needsConfirm: true, message: 'These 2 sections come to 210 lines.',
    action: 'Tick to insert them all.', confirmLabel: 'Insert all 2 sections' });
  assert.equal(env.$('.several-sections-long label').text(), 'Insert all 2 sections');
  assert.equal(env.ctx.severalSectionsAwaitConfirmation(), true);
  const tick = env.document.querySelector('.several-sections-confirm-input');
  tick.checked = true;
  env.change('.several-sections-confirm-input', 'on');
  assert.equal(several.confirmed, true);
  assert.equal(env.ctx.severalSectionsAwaitConfirmation(), false);
  // One passage alone opens as itself.
  env.ctx.showSeveralSections([{ ref: 'Genesis 2', label: 'Chapter 2', count: 1 }], 'Genesis', 'Genesis');
  assert.equal(env.fetches().at(-1).ref, 'Genesis 2');
});

test('a host that can’t insert several sections offers neither “All of …” nor Browse…', () => {
  const env = load();
  env.ctx.window = { severalSectionsAllowed: () => false };
  env.ctx.resolveSelectedResult(PREP, PREP);
  env.answer(prepTier());
  assert.equal(env.document.querySelector('#book-contents-section option').textContent, 'Modeh Ani');
  assert.equal(env.$('.contents-browse').length, 0);
});

test('“Let me choose”: the translations with their counts, picked in order; each section takes the first with all of it', () => {
  const env = load();
  env.ctx.effectivePreferences = { several_sections_translation: 'ask' };
  env.ctx.showSeveralSections(prepTier().bookContents.map((e) => ({ ref: e.ref, label: e.label, count: 1 })), 'Preparatory Prayers', PREP);
  env.coverage()[0].ok(prepCoverage());
  const options = () => env.$('.several-translation-option').map(function () {
    return [this.getAttribute('data-title'), this.querySelector('.lexicon-entry-check').textContent, this.querySelector('.lexicon-entry-gloss').textContent];
  }).get();
  assert.deepEqual(options(), [['Metsudah Siddur', '', '2 of 3 sections'], ['Community', '', '1 of 3 sections, 1 in part']]);
  assert.equal(env.$('.several-sections-ranking-needed').text(), 'Choose at least one to insert.');
  assert.equal(env.ctx.severalSectionsCanInsert(), false, 'nothing picked yet');

  env.ctx.toggleSeveralSectionsTranslation('Community');
  env.ctx.toggleSeveralSectionsTranslation('Metsudah Siddur');
  assert.deepEqual(options().map((o) => o[1]), ['2', '1']);
  assert.equal(env.ctx.severalSectionsCanInsert(), true);
  assert.deepEqual(env.$('.several-sections-list li').map(function () { return this.textContent; }).get(),
    ['Modeh AniCommunity', 'Netilat YadayimMetsudah Siddur', 'Asher YatzarCommunity (1 of 2 passages translated)']);

  // Only Metsudah picked: Asher Yatzar has none of it, so the original alone.
  env.ctx.toggleSeveralSectionsTranslation('Community');
  assert.deepEqual(options().map((o) => o[1]), ['1', '']);
  assert.equal(env.$('.several-sections-list li').get(2).textContent, 'Asher Yatzarno English translation: original only');
});

test('several sections and Display: Original needs no translation; Translation stops at a section without one', () => {
  const env = load();
  env.ctx.showSeveralSections(prepTier().bookContents.map((e) => ({ ref: e.ref, label: e.label, count: 1 })), 'Preparatory Prayers', PREP);
  const coverage = prepCoverage();
  coverage.sections[2].editions = {};
  env.coverage()[0].ok(coverage);
  assert.equal(env.$('.several-sections-list li').get(2).textContent, 'Asher Yatzarno English translation: original only');
  assert.equal(env.ctx.severalSectionsCanInsert(), true);

  env.change('.output-mode-selection', 'en');
  assert.equal(env.$('.several-sections-list li').get(2).textContent, 'Asher Yatzarno English translation');
  assert.match(env.$('.several-sections-missing').text(), /^One section has no English translation to insert\./);
  assert.equal(env.ctx.severalSectionsCanInsert(), false);

  env.change('.output-mode-selection', 'he');
  assert.deepEqual(env.$('.several-sections-list li').map(function () { return this.textContent; }).get(), ['Modeh Ani', 'Netilat Yadayim', 'Asher Yatzar']);
  assert.equal(env.$('.several-sections-editions').text(), 'Each in Sefaria’s primary edition, with its own title and credit.');
  assert.deepEqual(JSON.parse(JSON.stringify(env.ctx.severalSectionsTranslations(env.ctx.data.severalSections))), {});
  assert.equal(env.ctx.severalSectionsCanInsert(), true);
});

test('several sections when Sefaria can’t say which translations it has: each takes Sefaria’s default', () => {
  for (const reply of ['fail', 'unchecked']) {
    const env = load();
    env.ctx.showSeveralSections(prepTier().bookContents.slice(0, 2).map((e) => ({ ref: e.ref, label: e.label, count: 1 })), 'Preparatory Prayers', PREP);
    if (reply === 'fail') {
      env.coverage()[0].fail(new Error('Sefaria is unavailable'));
      assert.equal(env.$('.several-sections-editions').text(), 'Couldn’t check which translations Sefaria has, so each takes Sefaria’s default translation.');
    } else {
      env.coverage()[0].ok({ language: 'en', incomplete: true, priority: {}, sections: [
        { ref: PREP + ', Modeh Ani', checked: false, segments: 0, editions: {} },
        { ref: PREP + ', Netilat Yadayim', checked: true, segments: 1, editions: { 'Metsudah Siddur': 1 } }] });
      assert.deepEqual(env.$('.several-sections-list li').map(function () { return this.textContent; }).get(),
        ['Modeh Anicouldn’t be checked: Sefaria’s default translation', 'Netilat YadayimMetsudah Siddur']);
    }
    assert.equal(env.ctx.severalSectionsCanInsert(), true, reply);
    assert.deepEqual(JSON.parse(JSON.stringify(env.ctx.severalSectionsTranslations(env.ctx.data.severalSections))),
      reply === 'fail' ? {} : { [PREP + ', Netilat Yadayim']: 'Metsudah Siddur' });
  }
});

// Commentary (inline commentary woven into a translation, hard rule 10) is
// not a text from Sefaria's commentary collection: several Tosafot lines give
// it nothing to act on, so it goes, as it does for one Tosafot line.
test('several sections hide Commentary when no section’s translation weaves commentary in', () => {
  const tosafot = ['Talmud', 'Bavli', 'Rishonim on Talmud', 'Tosafot', 'Seder Zeraim'];
  const tractate = ['Talmud', 'Bavli', 'Seder Zeraim'];
  const cases = [
    ['Tosafot lines in Buckler', 'Tosafot on Berakhot', tosafot, 'Tosafot, Translated by Jan Buckler.', true],
    ['Berakhot pages in Davidson', 'Berakhot', tractate, 'William Davidson Edition - English', false],
    ['Sefaria couldn’t answer', 'Tosafot on Berakhot', tosafot, null, false],
  ];
  for (const [name, indexTitle, categories, title, hidden] of cases) {
    const env = load();
    vm.runInContext(body('shared/source-text.html'), env.ctx, { filename: 'shared/source-text.html' });
    env.document.body.insertAdjacentHTML('beforeend',
      '<div class="cc-row" id="commentary-row"><div id="cc-emphasis-toggle"><button>Drop</button></div><span id="io-commentary-tip"></span></div>');
    const refs = [indexTitle + ' 2a:1', indexTitle + ' 2a:10'];
    env.ctx.showSeveralSections(refs.map((ref, i) => ({ ref, label: 'Line ' + (i * 9 + 1), count: 1 })), indexTitle + ' 2a', indexTitle + ' 2a');
    const row = () => env.document.querySelector('#commentary-row').classList.contains('io-unavailable');
    assert.equal(row(), false, name + ': unknown while Sefaria is asked');
    if (title) {
      env.coverage()[0].ok({ language: 'en', incomplete: false, priority: {}, sections: refs.map((ref) => (
        { ref, checked: true, segments: 1, editions: { [title]: 1 }, indexTitle, categories })) });
    } else {
      env.coverage()[0].fail(new Error('Sefaria is unavailable'));
    }
    assert.equal(row(), hidden, name);
  }
});

test('Add Source sends the summary’s sections with the sidebar’s options, records each, and confirms a long one', () => {
  const env = load();
  const sent = [], recorded = [], notices = [], checks = [];
  Object.assign(env.ctx, {
    clearInsertWarning() {}, showBusyOverlay() {}, hideBusyOverlay() {}, showInsertFailure() {},
    showInsertNotice: (result) => notices.push(result),
    upsertSessionEntry: (list, entry) => recorded.push([list, entry.ref]),
    buildSessionEntry: (ref) => ({ ref }), getCurrentCorpusForRef: () => 'Other',
    getSidebarTransliterationScheme: () => 'sefaria', ccNormalizeTranslitPosition: (v) => v || 'below',
    ccNormalizeEmphasisMode: (v) => v || 'keep', ccNormalizeNotesMode: (v) => v || 'separate', effectivePreferences: {},
  });
  vm.runInContext(body('sidebar/js/footer-actions.html').match(/function textsInsertOptions\(\) \{[\s\S]*?\n}\n/)[0], env.ctx);
  vm.runInContext(body('sidebar/js/footer-actions.html').match(/function insertSeveralSections\(several\) \{[\s\S]*?\n}\n/)[0], env.ctx);
  env.ctx.setFooterButtonStates = () => {};
  env.ctx.google = { script: { run: { withSuccessHandler(ok) { return { withFailureHandler() { return {
    insertReferences(refs, options) { sent.push({ refs, options, ok }); },
    getSectionsTranslationCoverage(refs, opts) { checks.push({ refs, opts, ok }); },
  }; } }; } } } };
  env.ctx.showSeveralSections([{ ref: 'Genesis 2', label: 'Chapter 2', count: 1 }, { ref: 'Genesis 4-5', label: 'Chapter 4 – Chapter 5', count: 2 }],
    'Genesis', 'Genesis');
  const several = env.ctx.data.severalSections;
  env.ctx.insertSeveralSections(several);
  assert.equal(sent.length, 0, 'waits for Sefaria to say which translations it has');
  checks[0].ok({ language: 'en', incomplete: false, priority: { JPS: 2, Koren: 1 }, sections: [
    { ref: 'Genesis 2', checked: true, segments: 25, editions: { JPS: 25, Koren: 25 } },
    { ref: 'Genesis 4-5', checked: true, segments: 58, editions: { Koren: 58, JPS: 40 } }] });
  env.ctx.insertSeveralSections(several);
  assert.deepEqual(sent[0].refs, ['Genesis 2', 'Genesis 4-5']);
  // Koren has both in full: one translation for the two.
  assert.deepEqual(JSON.parse(JSON.stringify(sent[0].options.translations)), { 'Genesis 2': 'Koren', 'Genesis 4-5': 'Koren' });
  assert.equal(sent[0].options.sessionId, 'session-one');
  assert.equal(sent[0].options.confirmLong, false);
  assert.equal(sent[0].options.bilingualLayout, 'he-top');
  sent[0].ok({ needsConfirm: true, message: 'Long.', action: 'Tick.', confirmLabel: 'Insert all 2 sections' });
  assert.deepEqual(recorded, [], 'nothing inserted yet');
  env.ctx.insertSeveralSections(several);
  assert.equal(sent.length, 1, 'waits for the tickbox');
  several.confirmed = true;
  env.ctx.insertSeveralSections(several);
  assert.equal(sent[1].options.confirmLong, true);
  sent[1].ok({ inserted: ['Genesis 2', 'Genesis 4:1-5:32'], notice: '' });
  assert.deepEqual(recorded, [['inserted', 'Genesis 2'], ['inserted', 'Genesis 4:1-5:32']]);
  assert.equal(notices.length, 1);
});
