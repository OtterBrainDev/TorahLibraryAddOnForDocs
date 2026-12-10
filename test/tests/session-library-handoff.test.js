// Pins how the Session Library dialog hands its changes back to the sidebar
// (BUG-009): server/session-library.gs (the dialog's page,
// saveSessionLibraryAction, checkSessionLibraryAction), server/menu.gs
// (sessionLibraryPopup), the sidebar's poll in sidebar/js/event-bindings.html,
// and Done in session-library-modal.html.
//
// Observed: a pin made in the dialog was gone after Done, and Library would
// not reopen until Refresh Sidebar. The dialog's changes reach the sidebar only
// through one stored hand-off that the sidebar polls for. A failed write was
// swallowed, so Done closed as if it had saved; a failed read looked like "not
// closed yet", so the sidebar kept waiting, and while it waited Library refused
// to reopen; and the wait gave up after ten minutes, dropping a later Done.
// Why the hand-off failed that day is not established; these are the ways it
// could fail without anyone being told.
//
// Loaded with vm.runInContext; see AGENTS.md hard rule #3.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

function between(source, start, end) {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `marker not found: ${start}`);
  const to = source.indexOf(end, from);
  assert.ok(to > from, `marker not found: ${end}`);
  return source.slice(from, to);
}

// A google.script.run whose calls wait until the test answers them.
function scriptRun() {
  const calls = [];
  const run = new Proxy({}, {
    get(_, first) {
      const handlers = {};
      const builder = new Proxy({}, {
        get(__, name) {
          if (name === 'withSuccessHandler') return (fn) => { handlers.ok = fn; return builder; };
          if (name === 'withFailureHandler') return (fn) => { handlers.fail = fn; return builder; };
          return (...args) => {
            calls.push({
              name, args,
              ok: (v) => handlers.ok && handlers.ok(v),
              fail: (e) => handlers.fail && handlers.fail(e || new Error('x')),
            });
          };
        },
      });
      return builder[first];
    },
  });
  return { calls, run };
}

// ---- server -------------------------------------------------------------

function loadServer({ cacheFails = false } = {}) {
  const cache = {};
  const legacyDeleted = [];
  const context = {
    console,
    Logger: { log() {} },
    // The hand-off never reads or writes UserProperties; opening the dialog
    // only deletes the copy versions before 30 October 2026 left there.
    PropertiesService: {
      getUserProperties: () => new Proxy({}, {
        get(_, name) {
          if (name === 'deleteProperty') return (key) => legacyDeleted.push(key);
          throw new Error(`UserProperties.${String(name)} used`);
        },
      }),
    },
    CacheService: {
      getUserCache: () => ({
        get: (k) => (k in cache ? cache[k] : null),
        put: (k, v) => { if (cacheFails) throw new Error('storage refused'); cache[k] = v; },
        remove: (k) => { delete cache[k]; },
      }),
    },
    HtmlService: { createTemplateFromFile: () => ({ evaluate: () => ({ setWidth() { return this; }, setHeight() { return this; } }) }) },
    DocumentApp: { getUi: () => ({ showModalDialog() {} }) },
    toEmbeddedJson_: (v) => JSON.stringify(v),
  };
  vm.createContext(context);
  vm.runInContext(read('apps-script/server/session-library.gs'), context, { filename: 'session-library.gs' });
  vm.runInContext(read('apps-script/server/menu.gs'), context, { filename: 'menu.gs' });
  return { context, cache, legacyDeleted };
}

function bigLibrary() {
  const entry = (i) => ({
    ref: `Sheet ${i}`,
    label: `שיעור ${i}: a long source-sheet title with several words in it, and Hebrew תורה`,
    corpusLabel: 'Sheets',
    mode: 'voices',
    url: `https://www.sefaria.org/sheets/${100000 + i}?lang=bi&with=all&lang2=en`,
    query: `Sheet ${i}`,
  });
  return { pinned: Array.from({ length: 12 }, (_, i) => entry(i)), inserted: Array.from({ length: 12 }, (_, i) => entry(i + 12)) };
}

test('a full library (12 pinned, 12 recent) hands back intact, through the cache', () => {
  const { context } = loadServer();
  const action = JSON.stringify({ sessionData: JSON.stringify(bigLibrary()), closed: true });
  context.saveSessionLibraryAction(action);
  const received = context.checkSessionLibraryAction();
  assert.deepEqual(JSON.parse(received.sessionData), bigLibrary());
  assert.equal(context.checkSessionLibraryAction(), null, 'taken once');
});

test('a hand-off that cannot be written fails loudly, so Done can say so', () => {
  const { context } = loadServer({ cacheFails: true });
  assert.throws(() => context.saveSessionLibraryAction('{"closed":true}'), /storage refused/);
});

test('opening the dialog clears an old hand-off; an unfinished one is left, a corrupt one dropped', () => {
  const { context, cache } = loadServer();
  context.saveSessionLibraryAction('{"closed":true,"sessionData":"{}"}');
  context.sessionLibraryPopup('{"pinned":[],"inserted":[]}');
  assert.equal(context.checkSessionLibraryAction(), null);

  context.saveSessionLibraryAction('{"closed":false}');
  assert.equal(context.checkSessionLibraryAction(), null);
  assert.ok(Object.keys(cache).length, 'an unfinished hand-off stays');
  context.saveSessionLibraryAction('not json');
  assert.equal(context.checkSessionLibraryAction(), null);
  assert.deepEqual(cache, {});
});

// ---- sidebar ------------------------------------------------------------

function loadSidebar() {
  const source = between(read('apps-script/sidebar/js/event-bindings.html'),
    'var _slDialogPollTimer', 'function closeSessionLibraryModal');
  // How the sidebar reads and writes its library (sidebar/js/session-library).
  const storageSource = between(read('apps-script/sidebar/js/session-library.html'),
    'function loadSessionLibrary', '// ENTRY BUILDERS');
  const { calls, run } = scriptRun();
  const timers = [];
  let now = 0;
  const toasts = [];
  const storage = {};
  const $stub = () => {
    const chain = new Proxy(function () {}, { get: () => () => chain, apply: () => chain });
    return chain;
  };
  const context = {
    console,
    google: { script: { run } },
    setTimeout: (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
    Date: { now: () => now },
    showSidebarToast: (message) => toasts.push(message),
    localStorage: { getItem: (k) => storage[k] || null, setItem: (k, v) => { storage[k] = v; } },
    $: $stub,
    sessionLibrary: { pinned: [], inserted: [] },
    renderSessionLibrary() {}, updateSlFooterBadge() {}, setFooterButtonStates() {}, hideSlConfirmation() {},
    sessionLibrarySearch: '', sessionLibrarySortMode: 'category',
  };
  vm.createContext(context);
  vm.runInContext(storageSource, context, { filename: 'session-library.html' });
  vm.runInContext(source, context, { filename: 'event-bindings.html' });
  // Run every timer due by `until`, in order.
  const advance = (until) => {
    for (;;) {
      const next = timers.filter((t) => !t.cleared && !t.done && t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      next.done = true;
      now = next.at;
      next.fn();
    }
    now = until;
  };
  const pending = (name) => calls.filter((c) => c.name === name && !c.answered);
  const answer = (call, how, value) => { call.answered = true; call[how](value); };
  return { context, calls, advance, pending, answer, toasts, storage, at: () => now };
}

test('Library reopens while the sidebar is still waiting on the dialog it opened before', () => {
  const env = loadSidebar();
  env.context.openSessionLibraryModal();
  env.answer(env.pending('sessionLibraryPopup')[0], 'ok');
  env.advance(3000);
  env.context.openSessionLibraryModal();
  assert.equal(env.calls.filter((c) => c.name === 'sessionLibraryPopup').length, 2);
});

test('a second click while the dialog is still opening is ignored', () => {
  const env = loadSidebar();
  env.context.openSessionLibraryModal();
  env.context.openSessionLibraryModal();
  assert.equal(env.calls.filter((c) => c.name === 'sessionLibraryPopup').length, 1);
});

test('the sidebar keeps waiting past ten minutes, backing off, and stops after an hour', () => {
  const env = loadSidebar();
  env.context.openSessionLibraryModal();
  env.answer(env.pending('sessionLibraryPopup')[0], 'ok');
  // Answer every poll "not closed yet".
  const drain = (until) => {
    while (env.at() < until) {
      env.advance(Math.min(until, env.at() + 1000));
      env.pending('checkSessionLibraryAction').forEach((c) => env.answer(c, 'ok', null));
    }
  };
  drain(2 * 60 * 1000);
  const fast = env.calls.filter((c) => c.name === 'checkSessionLibraryAction').length;
  assert.ok(fast >= 100 && fast <= 125, `about one poll a second for two minutes (got ${fast})`);
  drain(12 * 60 * 1000);
  const slow = env.calls.filter((c) => c.name === 'checkSessionLibraryAction').length - fast;
  assert.ok(slow >= 110 && slow <= 125, `one every five seconds after that (got ${slow})`);
  drain(61 * 60 * 1000);
  const total = env.calls.filter((c) => c.name === 'checkSessionLibraryAction').length;
  drain(70 * 60 * 1000);
  assert.equal(env.calls.filter((c) => c.name === 'checkSessionLibraryAction').length, total, 'stopped after an hour');
});

test('a closed dialog\'s changes reach the sidebar and its stored library', () => {
  const env = loadSidebar();
  env.context.openSessionLibraryModal();
  env.answer(env.pending('sessionLibraryPopup')[0], 'ok');
  env.advance(1000);
  const library = { pinned: [{ ref: 'Isaiah 40:1-5' }], inserted: [] };
  env.answer(env.pending('checkSessionLibraryAction')[0], 'ok', { closed: true, sessionData: JSON.stringify(library) });
  assert.deepEqual(JSON.parse(env.storage.sefariaSidebarSessionLibrary), library);
  env.advance(10000);
  assert.equal(env.pending('checkSessionLibraryAction').length, 0, 'polling stops once the changes arrive');
});

test('polls that keep failing stop, say so, and leave Library openable', () => {
  const env = loadSidebar();
  env.context.openSessionLibraryModal();
  env.answer(env.pending('sessionLibraryPopup')[0], 'ok');
  for (let i = 0; i < 3; i++) {
    env.advance(env.at() + 1000);
    env.answer(env.pending('checkSessionLibraryAction')[0], 'fail');
  }
  assert.equal(env.toasts.length, 1);
  assert.match(env.toasts[0], /Open it again/);
  env.advance(env.at() + 60000);
  assert.equal(env.pending('checkSessionLibraryAction').length, 0);
  env.context.openSessionLibraryModal();
  assert.equal(env.calls.filter((c) => c.name === 'sessionLibraryPopup').length, 2);
});

// ---- dialog -------------------------------------------------------------

function loadDialog() {
  const source = between(read('apps-script/session-library-modal.html'),
    'var _slHandedBack', '// ============================================================\n// EVENT HANDLERS');
  const { calls, run } = scriptRun();
  const elements = {};
  const el = (selector) => {
    const state = elements[selector] || (elements[selector] = { props: {}, attrs: {}, text: '' });
    const api = {
      prop(name, value) { state.props[name] = value; return api; },
      attr(name, value) { state.attrs[name] = value; return api; },
      removeAttr(name) { delete state.attrs[name]; return api; },
      text(value) { state.text = value; return api; },
    };
    return api;
  };
  const closed = [];
  let unload = null;
  const context = {
    console,
    sessionLibrary: { pinned: [{ ref: 'Isaiah 40:1-5' }], inserted: [] },
    google: { script: { run, host: { close: () => closed.push(true) } } },
    $: el,
    window: { addEventListener: (name, fn) => { if (name === 'beforeunload') unload = fn; } },
  };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'session-library-modal.html' });
  return { context, calls, elements, closed, unload: () => unload() };
}

test('Done whose changes could not be saved stays open, says so, and can be tried again', () => {
  const env = loadDialog();
  env.context._slSaveAndClose(null);
  assert.equal(env.elements['#sl-modal-done'].props.disabled, true);
  env.calls[0].fail();
  assert.equal(env.closed.length, 0, 'not closed on unsaved changes');
  assert.equal(env.elements['#sl-modal-done'].props.disabled, false);
  assert.match(env.elements['#sl-save-error'].text, /couldn.t be passed back/);
  assert.equal('hidden' in env.elements['#sl-save-error'].attrs, false);

  env.context._slSaveAndClose(null);
  assert.equal(JSON.parse(JSON.parse(env.calls[1].args[0]).sessionData).pinned[0].ref, 'Isaiah 40:1-5');
  env.calls[1].ok();
  assert.equal(env.closed.length, 1);
});

test('after Done has saved, closing does not write a second copy; closing without Done still tries', () => {
  const done = loadDialog();
  done.context._slSaveAndClose(null);
  done.calls[0].ok();
  done.unload();
  assert.equal(done.calls.length, 1);

  const cross = loadDialog();
  cross.unload();
  assert.equal(cross.calls.length, 1);
  assert.equal(cross.calls[0].name, 'saveSessionLibraryAction');
});

test('opening the dialog deletes a hand-off an earlier version left in UserProperties', () => {
  const { context, legacyDeleted } = loadServer();
  context.sessionLibraryPopup('{"pinned":[],"inserted":[]}');
  assert.deepEqual(legacyDeleted, ['SL_DIALOG_ACTION']);
  context.saveSessionLibraryAction('{"closed":true}');
  context.checkSessionLibraryAction();
  assert.deepEqual(legacyDeleted, ['SL_DIALOG_ACTION'], 'saving and reading never touch UserProperties');
});

test('a host that shows some entries only: the dialog is given those, and its answer keeps the rest', () => {
  const env = loadSidebar();
  // The Slides add-on's overlay answers this way (Texts only).
  env.context.sessionLibraryShowsEntry = (item) => !!item && (!item.mode || item.mode === 'text');
  const text = { ref: 'Isaiah 40:1-5', mode: 'text' };
  const sheet = { ref: 'Sheet 1', mode: 'voices' };
  const word = { ref: 'lexicon:שלום', mode: 'lexicon' };
  env.storage.sefariaSidebarSessionLibrary = JSON.stringify({ pinned: [text, sheet], inserted: [word] });
  env.context.openSessionLibraryModal();
  const popup = env.pending('sessionLibraryPopup')[0];
  assert.deepEqual(JSON.parse(popup.args[0]), { pinned: [text], inserted: [] });
  env.answer(popup, 'ok');
  env.advance(1000);
  // Unpinned in the dialog; a new recent text.
  const recent = { ref: 'Psalms 23', mode: 'text' };
  env.answer(env.pending('checkSessionLibraryAction')[0], 'ok',
    { closed: true, sessionData: JSON.stringify({ pinned: [], inserted: [recent] }) });
  assert.deepEqual(JSON.parse(env.storage.sefariaSidebarSessionLibrary), { pinned: [sheet], inserted: [recent, word] });
});

test('a broken answer from the dialog changes nothing stored', () => {
  const env = loadSidebar();
  const stored = JSON.stringify({ pinned: [{ ref: 'Isaiah 40:1-5', mode: 'text' }], inserted: [] });
  env.storage.sefariaSidebarSessionLibrary = stored;
  for (const sessionData of ['not json', 'null', '42']) {
    env.context.openSessionLibraryModal();
    env.answer(env.pending('sessionLibraryPopup')[0], 'ok');
    env.advance(env.at() + 1000);
    env.answer(env.pending('checkSessionLibraryAction')[0], 'ok', { closed: true, sessionData });
    assert.equal(env.storage.sefariaSidebarSessionLibrary, stored, sessionData);
  }
});

// ---- contents (the sidebar's Browse…; docs/contents-navigation-plan.md) ----

test('Browse… opens the window on its Contents tab, at the list it came from, and clears an old hand-off', () => {
  const { context } = loadServer();
  const templates = [];
  context.HtmlService = { createTemplateFromFile: (name) => {
    const template = { name, evaluate: () => ({ setWidth() { return this; }, setHeight() { return this; } }) };
    templates.push(template);
    return template;
  } };
  const shown = [];
  context.DocumentApp = { getUi: () => ({ showModalDialog: (_, title) => shown.push(title) }) };
  context.saveSessionLibraryAction('{"closed":true,"sessionData":"{}"}');
  context.contentsLibraryPopup('{"pinned":[],"inserted":[]}', ' Tosafot on Berakhot 2a ');
  assert.equal(context.checkSessionLibraryAction(), null);
  assert.equal(templates[0].name, 'session-library-modal');
  assert.equal(templates[0].contentsRefJson, '"Tosafot on Berakhot 2a"');
  assert.deepEqual(shown, ['Session Library']);
  context.sessionLibraryPopup('{"pinned":[],"inserted":[]}');
  assert.equal(templates[1].contentsRefJson, '""', 'Library alone has no Contents tab');
});

test('the sidebar’s Browse… opens the window and waits for its answer; several sections come back as the summary', () => {
  const env = loadSidebar();
  const shown = [], opened = [];
  Object.assign(env.context, {
    appMode: 'texts', setSidebarMode() {},
    showSeveralSections: (sources, title, ref) => shown.push({ sources, title, ref }),
    openSessionEntry: (entry) => opened.push(entry.ref),
    findSessionEntry: () => null, buildSessionEntry: (ref) => ({ ref }),
  });
  env.context.openContentsInLibraryWindow('Tosafot on Berakhot 2a');
  const popup = env.pending('contentsLibraryPopup')[0];
  assert.equal(popup.args[1], 'Tosafot on Berakhot 2a');
  env.answer(popup, 'ok');
  env.advance(1000);
  const sources = [{ ref: 'Tosafot on Berakhot 2a:1', label: 'Line 1', count: 1 },
    { ref: 'Tosafot on Berakhot 2a:7-13', label: 'Line 7 – Line 13', count: 3 }];
  env.answer(env.pending('checkSessionLibraryAction')[0], 'ok', { closed: true, sessionData: '{"pinned":[],"inserted":[]}',
    selectedRef: sources[0].ref, selectedRefs: sources, contentsRef: 'Tosafot on Berakhot 2a', contentsTitle: 'Tosafot on Berakhot 2a' });
  assert.deepEqual(JSON.parse(JSON.stringify(shown)), [{ sources, title: 'Tosafot on Berakhot 2a', ref: 'Tosafot on Berakhot 2a' }]);
  assert.deepEqual(opened, [], 'not opened as one passage');

  // One passage chosen in the window opens as any Library choice does.
  env.context.openContentsInLibraryWindow('Genesis');
  env.answer(env.pending('contentsLibraryPopup')[0], 'ok');
  env.advance(env.at() + 1000);
  env.answer(env.pending('checkSessionLibraryAction')[0], 'ok', { closed: true, selectedRef: 'Genesis 2' });
  assert.deepEqual(opened, ['Genesis 2']);

  // A window that can't be opened says so.
  env.context.openContentsInLibraryWindow('Genesis');
  env.answer(env.pending('contentsLibraryPopup')[0], 'fail');
  assert.match(env.toasts.at(-1), /Couldn.t open the Library window/);
});

// The window's Contents tab, its real script on its real markup (linkedom).
function loadContentsTab() {
  const { parseHTML } = require('linkedom');
  const page = read('apps-script/session-library-modal.html');
  const markup = between(page, '<div class="sl-dialog-root"', '    <script>var _slInitData');
  const { document } = parseHTML('<html><body>' + markup + '</body></html>');
  const handlers = [];
  const wrap = (nodes) => {
    const list = nodes.filter(Boolean);
    const api = {
      length: list.length,
      text(value) { if (value === undefined) return list[0] ? list[0].textContent : ''; list.forEach((n) => { n.textContent = value; }); return api; },
      prop(key, value) { if (value === undefined) return list[0] && list[0][key]; list.forEach((n) => { n[key] = value; }); return api; },
      attr(key, value) { list.forEach((n) => n.setAttribute(key, value)); return api; },
      removeAttr(key) { list.forEach((n) => n.removeAttribute(key)); return api; },
      toggleClass(name, on) { list.forEach((n) => n.classList.toggle(name, on)); return api; },
      empty() { list.forEach((n) => { n.textContent = ''; }); return api; },
      each(fn) { list.forEach((n, i) => fn.call(n, i, n)); return api; },
      on(event, selector, fn) { handlers.push({ event, selector, fn }); return api; },
      focus() { return api; },
    };
    return api;
  };
  const $ = (selector) => (typeof selector === 'string' ? wrap(Array.from(document.querySelectorAll(selector))) : wrap([]));
  const { calls, run } = scriptRun();
  const closed = [];
  const context = { console, document, $, google: { script: { run, host: { close: () => closed.push(true) } } },
    window: { addEventListener() {} }, sessionLibrary: { pinned: [], inserted: [] } };
  vm.createContext(context);
  const contents = read('apps-script/shared/contents/js.html').replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, '');
  vm.runInContext(contents, context);
  vm.runInContext(between(page, 'var _slHandedBack', '// Closed some other way'), context);
  vm.runInContext(between(page, 'var slContents', '// ============================================================\n// INIT'), context);
  // A click as jQuery's delegated handler would deliver it.
  const fire = (event, node, extra = {}) => {
    const handler = handlers.find((h) => h.event === event && node.matches(h.selector));
    assert.ok(handler, 'a handler for ' + event + ' on ' + node.outerHTML.slice(0, 60));
    handler.fn.call(node, { preventDefault() {}, shiftKey: false, ...extra });
  };
  return { context, document, calls, closed, fire };
}

test('the Contents tab: Select multiple chooses runs, Send hands them to the sidebar in the list’s order', () => {
  const env = loadContentsTab();
  env.context.slShowTab('contents');
  assert.equal(env.document.getElementById('slc-panel').hidden, false);
  assert.equal(env.document.getElementById('sl-library-panel').hidden, true);
  env.context.slcLoad('Tosafot on Berakhot 2a');
  const load = env.calls.find((c) => c.name === 'getContents');
  assert.deepEqual(load.args, ['Tosafot on Berakhot 2a']);
  load.ok({ ref: 'Tosafot on Berakhot 2a', contentsOf: 'section', parentRef: 'Tosafot on Berakhot', segmentNoun: ['comment', 'comments'],
    bookContents: [{ ref: 'Tosafot on Berakhot 2a:1-14', label: 'Whole amud', whole: true, segments: 9, size: 'ok' }]
      .concat([1, 7, 10, 13].map((n) => ({ ref: 'Tosafot on Berakhot 2a:' + n, label: 'Line ' + n, segments: 2 }))) });
  assert.equal(env.document.getElementById('slc-title').textContent, 'Tosafot on Berakhot 2a');
  assert.equal(env.document.querySelector('#slc-path .slc-path-link').textContent, '‹ Tosafot on Berakhot');
  assert.deepEqual([...env.document.querySelectorAll('.slc-open .slc-label')].map((n) => n.textContent),
    ['Whole amud · 9 comments', 'Line 1 · 2 comments', 'Line 7 · 2 comments', 'Line 10 · 2 comments', 'Line 13 · 2 comments']);
  assert.equal(env.document.getElementById('slc-send').hidden, true, 'Send only with Select multiple');

  const multiple = env.document.getElementById('slc-multiple');
  multiple.checked = true;
  env.fire('change', multiple);
  const rows = () => [...env.document.querySelectorAll('#slc-list label.slc-row')];
  assert.equal(rows()[0].querySelector('.slc-check').disabled, true, 'Whole is not chosen with others');
  env.fire('click', rows()[1]);
  env.fire('click', rows()[2]);
  env.fire('click', rows()[4], { shiftKey: true });
  assert.deepEqual([...env.document.querySelectorAll('.slc-check')].map((n) => n.checked), [false, true, true, true, true]);
  const send = env.document.getElementById('slc-send');
  assert.equal(send.textContent, 'Send 1 to sidebar');
  assert.match(env.document.getElementById('slc-status').textContent, /4 chosen, 1 passage: neighbours go as one passage\./);
  env.fire('click', rows()[2]);
  assert.equal(send.textContent, 'Send 2 to sidebar');
  assert.equal(send.disabled, false);
  env.fire('click', send);
  const action = JSON.parse(env.calls.find((c) => c.name === 'saveSessionLibraryAction').args[0]);
  assert.deepEqual(action.selectedRefs, [{ ref: 'Tosafot on Berakhot 2a:1', label: 'Line 1', count: 1 },
    { ref: 'Tosafot on Berakhot 2a:10-13', label: 'Line 10 – Line 13', count: 2 }]);
  assert.equal(action.selectedRef, 'Tosafot on Berakhot 2a:1', 'an older sidebar opens the first');
  assert.equal(action.contentsRef, 'Tosafot on Berakhot 2a');
});

test('the Contents tab: a click opens a tier here, a passage in the sidebar; a long Whole stays for the sidebar', () => {
  const env = loadContentsTab();
  env.context.slcLoad('Siddur Ashkenaz, Weekday');
  env.calls.at(-1).ok({ ref: 'Siddur Ashkenaz, Weekday', contentsOf: 'tier', title: 'Weekday',
    path: [{ ref: 'Siddur Ashkenaz', label: 'Siddur Ashkenaz' }],
    bookContents: [{ ref: 'Siddur Ashkenaz, Weekday, Shacharit', label: 'Shacharit', tier: true, count: 8, noun: ['part', 'parts'] }] });
  assert.equal(env.document.querySelector('.slc-path-here').textContent, 'Weekday');
  env.fire('click', env.document.querySelector('.slc-open'));
  assert.deepEqual(env.calls.at(-1).args, ['Siddur Ashkenaz, Weekday, Shacharit']);
  // A book's section may have contents of its own: asked first, sent if it is a passage.
  env.context.slcLoad('Genesis');
  env.calls.at(-1).ok({ ref: 'Genesis', bookContents: [{ ref: 'Genesis 2', label: 'Chapter 2' }] });
  env.fire('click', env.document.querySelector('.slc-open'));
  assert.equal(env.calls.at(-1).name, 'getContents');
  env.calls.at(-1).ok({ ref: 'Genesis 2', opensAsText: true });
  assert.equal(JSON.parse(env.calls.at(-1).args[0]).selectedRef, 'Genesis 2');
  const long = loadContentsTab();
  long.context.slcLoad('Rashi on Genesis 1');
  long.calls.at(-1).ok({ ref: 'Rashi on Genesis 1', contentsOf: 'section',
    bookContents: [{ ref: 'Rashi on Genesis 1:1-31', label: 'Whole chapter', whole: true, segments: 260, size: 'long' }] });
  long.fire('click', long.document.querySelector('.slc-open'));
  assert.match(long.document.getElementById('slc-status').textContent, /Whole chapter is long\. Choose its parts/);
  assert.equal(long.calls.filter((c) => c.name === 'saveSessionLibraryAction').length, 0);
});
