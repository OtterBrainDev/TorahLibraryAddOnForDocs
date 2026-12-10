// Several sections at once (docs/contents-navigation-plan.md, step 3): the
// server's insertReferences, the Library window's contents (getContents), and
// what the window's Select multiple sends (shared/contents/js). The sidebar's
// summary is in sidebar-edition-selection.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadSourceInsertion } = require('./helpers/source-insertion-harness');

const app = path.resolve(__dirname, '../../apps-script');
const plain = (value) => JSON.parse(JSON.stringify(value));

function source(ref, extra = {}) {
  return { ref, heRef: 'רש״י ' + ref.slice(-4), indexTitle: 'Tosafot on Berakhot', sections: [2, 7],
    versionTitle: 'Translation', heVersionTitle: 'Source', he: ['תוספות ' + ref.slice(-4)], text: ['Tosafot ' + ref.slice(-4)], ...extra };
}

// The real insertion code with sefaria-fetch.gs's sizing; Sefaria is a table of refs.
function load(texts, { planned = {} } = {}) {
  const env = loadSourceInsertion();
  vm.runInContext(fs.readFileSync(path.join(app, 'server/sefaria-fetch.gs'), 'utf8'), env.ctx, { filename: 'server/sefaria-fetch.gs' });
  const fetched = [];
  const answer = (ref) => { fetched.push(ref); return texts[ref] ? plain(texts[ref]) : undefined; };
  env.ctx.findReference = (ref) => answer(ref);
  env.ctx.findReferenceForSidebar = (ref, versions, session) => { fetched.push('session:' + session); return answer(ref); };
  env.ctx.plannedWholeSection_ = (ref) => planned[ref] || null;
  // The sidebar's session overrides: none stored.
  env.ctx.CacheService = { getUserCache: () => ({ get: () => null }) };
  return { ...env, fetched };
}

const A = 'Tosafot on Berakhot 2a:1';
const B = 'Tosafot on Berakhot 2a:7-13';
const C = 'Tosafot on Berakhot 2b:3';

test('several sections are inserted in order, each as its own source, an empty line between', () => {
  const env = load({ [A]: source(A), [B]: source(B), [C]: source(C) });
  const result = env.ctx.insertReferences([A, B, C], { singleLanguage: 'en', pasukPreference: false });
  assert.deepEqual(plain(result), { inserted: [A, B, C], notice: '' });
  assert.deepEqual(env.texts(), [A, 'Tosafot 2a:1', '', B, 'Tosafot 7-13', '', C, 'Tosafot 2b:3']);
});

test('the sidebar’s fetch-time session reaches every section’s fetch', () => {
  const env = load({ [A]: source(A), [C]: source(C) });
  env.ctx.insertReferences([A, C], { singleLanguage: 'en', pasukPreference: false, sessionId: 'session-one' });
  assert.deepEqual(env.fetched, ['session:session-one', A, 'session:session-one', C]);
});

test('nothing is written when any section fails: no text, or no text in the language asked for', () => {
  for (const [texts, pattern] of [
    [{ [A]: source(A) }, /Sefaria has no text to insert for Tosafot on Berakhot 2b:3\. Nothing was inserted\./],
    [{ [A]: source(A), [C]: source(C, { text: [], versionTitle: '' }) }, /Tosafot on Berakhot 2b:3: No translation text is available.*Nothing was inserted\.$/],
  ]) {
    const env = load(texts);
    let touched = false;
    env.ctx.resolveInsertionTarget_ = () => { touched = true; throw new Error('the document must not be touched'); };
    assert.throws(() => env.ctx.insertReferences([A, C], { singleLanguage: 'en' }), pattern);
    assert.equal(touched, false);
    assert.deepEqual(env.texts(), []);
  }
});

test('Both keeps a section’s one language, as one source does', () => {
  const env = load({ [A]: source(A), [C]: source(C, { text: [], versionTitle: '' }) });
  env.ctx.insertReferences([A, C], { bilingualLayout: 'he-top', pasukPreference: false });
  assert.deepEqual(env.texts().slice(-2), ['רש״י 2b:3', 'תוספות 2b:3']);
});

test('at most twenty sections, none empty or repeated', () => {
  const env = load({});
  const many = Array.from({ length: 21 }, (_, i) => 'Genesis ' + (i + 1));
  assert.throws(() => env.ctx.insertReferences(many, {}), /At most 20 sections can be inserted at once; these are 21/);
  assert.throws(() => env.ctx.insertReferences(['', '  '], {}), /No sections were chosen/);
  assert.throws(() => env.ctx.insertReferences('Genesis 1', {}), /No sections were chosen/);
  const twice = load({ [A]: source(A) });
  twice.ctx.insertReferences([A, A + ' '], { singleLanguage: 'en', pasukPreference: false });
  assert.deepEqual(twice.fetched, [A]);
});

test('the size limit is summed: long asks first and writes nothing, too long is never fetched', () => {
  const words = (n) => Array.from({ length: n }, (_, i) => 'line ' + i);
  const texts = { [A]: source(A, { text: words(80), he: words(80) }), [C]: source(C, { text: words(80), he: words(80) }) };
  const env = load(texts);
  const answer = plain(env.ctx.insertReferences([A, C], { singleLanguage: 'en', pasukPreference: false }));
  assert.equal(answer.needsConfirm, true);
  assert.equal(answer.size, 'long');
  assert.equal(answer.message, 'These 2 sections come to 160 lines, about 2,000 characters. Inserting them all can take a minute and makes a long passage.');
  assert.equal(answer.confirmLabel, 'Insert all 2 sections');
  assert.deepEqual(env.texts(), []);
  env.ctx.insertReferences([A, C], { singleLanguage: 'en', pasukPreference: false, confirmLong: true });
  assert.deepEqual(env.texts().map((text) => text.slice(0, 12)), [A.slice(0, 12), 'line 0 line ', '', C.slice(0, 12), 'line 0 line '],
    'each source: its title, then its lines');

  const planned = { [A]: { segments: 400 }, [C]: { segments: 300 } };
  const tooLong = load(texts, { planned });
  assert.throws(() => tooLong.ctx.insertReferences([A, C], { confirmLong: true }),
    /These 2 sections come to 700 lines, too long to insert at once\. Choose fewer sections\./);
  assert.deepEqual(tooLong.fetched, [], 'nothing fetched');
});

test('side by side, every section goes below a table rather than into its cell', () => {
  const env = load({ [A]: source(A), [C]: source(C) });
  let asked = null;
  const real = env.ctx.resolveInsertionTarget_;
  env.ctx.resolveInsertionTarget_ = (opts) => { asked = opts; return real(opts); };
  env.ctx.insertReferences([A, C], { bilingualLayout: 'he-right', pasukPreference: false });
  assert.equal(asked.layout, 'table');
  assert.equal(asked.replaceSelection, true, 'a selection is replaced, as one source replaces it');
  assert.equal(env.tables.length, 2);
  const stacked = load({ [A]: source(A), [C]: source(C) });
  stacked.ctx.resolveInsertionTarget_ = (opts) => { asked = opts; return { container: stacked.ctx.DocumentApp.getActiveDocument().getBody(), index: 0, notice: '' }; };
  stacked.ctx.insertReferences([A, C], { bilingualLayout: 'he-top', pasukPreference: false });
  assert.equal(asked.layout, 'paragraphs');
});

test('getContents answers a list, a passage, or neither, and fetches no text', () => {
  const env = load({});
  const contents = { ref: 'Tosafot on Berakhot 2a', contentsOf: 'section', bookContents: [{ ref: A, label: 'Line 1' }] };
  env.ctx.resolveSefariaTextRef_ = (ref, browse) => {
    assert.equal(browse, true);
    if (ref === 'Tosafot on Berakhot 2a') return { resolved: contents };
    if (ref === 'Genesis 2') return { textRef: 'Genesis 2' };
    if (ref === 'Siddur Ashkenaz, Weekday') return { resolved: { ref, he: [], text: [] } };
    return { unavailable: true };
  };
  assert.deepEqual(plain(env.ctx.getContents('Tosafot on Berakhot 2a')), contents);
  assert.deepEqual(plain(env.ctx.getContents(' Genesis 2 ')), { ref: 'Genesis 2', opensAsText: true, contentsNotice: '' });
  assert.equal(env.ctx.getContents('Siddur Ashkenaz, Weekday').opensAsText, false);
  assert.throws(() => env.ctx.getContents('Nowhere'), /reach Sefaria/);
  assert.equal(env.ctx.getContents(''), null);
  assert.equal(env.ctx.getContents('x'.repeat(241)), null);
  assert.deepEqual(env.fetched, []);
});

// ---- what Select multiple sends (shared/contents/js) -----------------------

function helpers() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(app, 'shared/contents/js.html'), 'utf8')
    .replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, ''), ctx);
  return ctx;
}

test('neighbours in the list become one range; gaps, named parts and headings stay apart', () => {
  const ctx = helpers();
  const amud = [{ ref: 'Tosafot on Berakhot 2a:1-14', label: 'Whole amud', whole: true }]
    .concat([1, 7, 10, 13, 14].map((n) => ({ ref: 'Tosafot on Berakhot 2a:' + n, label: 'Line ' + n })));
  // Lines 7, 10 and 13 are neighbours in the list: the lines between have no
  // comments. The Whole entry is never chosen with others.
  assert.deepEqual(plain(ctx.mergeContentsSelection(amud, [4, 2, 3, 0, 5, 5])), [
    { ref: 'Tosafot on Berakhot 2a:7-14', label: 'Line 7 – Line 14', count: 4 },
  ]);
  assert.deepEqual(plain(ctx.mergeContentsSelection(amud, [1, 3, 4])), [
    { ref: 'Tosafot on Berakhot 2a:1', label: 'Line 1', count: 1 },
    { ref: 'Tosafot on Berakhot 2a:10-13', label: 'Line 10 – Line 13', count: 2 },
  ]);
  assert.deepEqual(plain(ctx.mergeContentsSelection(amud, [1, 5])).map((s) => s.ref),
    ['Tosafot on Berakhot 2a:1', 'Tosafot on Berakhot 2a:14']);
  const dapim = ['2a', '2b', '3a', '3b', '5a'].map((d) => ({ ref: 'Berakhot ' + d, label: 'Daf ' + d }));
  assert.deepEqual(plain(ctx.mergeContentsSelection(dapim, [0, 1, 2, 3, 4])).map((s) => s.ref), ['Berakhot 2a-5a']);
  assert.equal(ctx.contentsRangeRef('Genesis 2', 'Genesis 5'), 'Genesis 2-5');
  assert.equal(ctx.contentsRangeRef('Genesis 2', 'Exodus 5'), null);
  const prayers = ['Modeh Ani', 'Netilat Yadayim'].map((t) => ({ ref: 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers, ' + t, label: t }));
  prayers.push({ ref: 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers, Korbanot', label: 'Korbanot', tier: true });
  assert.deepEqual(plain(ctx.mergeContentsSelection(prayers, [0, 1, 2])).map((s) => s.label), ['Modeh Ani', 'Netilat Yadayim']);
});

test('“All of …” is offered for a tier of two to twenty passages only', () => {
  const ctx = helpers();
  const prep = 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers';
  const parts = (n) => Array.from({ length: n }, (_, i) => ({ ref: prep + ', Part ' + (i + 1), label: 'Part ' + (i + 1) }));
  const tier = (entries) => ({ ref: prep, title: 'Preparatory Prayers', contentsOf: 'tier', bookContents: entries });
  const all = ctx.contentsAllOfEntry(tier(parts(16)));
  assert.equal(all.label, 'All of Preparatory Prayers · 16 parts');
  assert.deepEqual(plain(all.sources).map((s) => s.ref), parts(16).map((p) => p.ref));
  assert.equal(ctx.contentsAllOfEntry(tier(parts(1))), null);
  assert.equal(ctx.contentsAllOfEntry(tier(parts(21))), null);
  assert.equal(ctx.contentsAllOfEntry(tier(parts(3).concat([{ ref: prep + ', Korbanot', label: 'Korbanot', tier: true }]))), null);
  assert.equal(ctx.contentsAllOfEntry({ ...tier(parts(3)), contentsOf: 'section' }), null);
});
