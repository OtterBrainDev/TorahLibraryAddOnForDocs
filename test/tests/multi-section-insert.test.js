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
  const asked = [];
  const answer = (ref, versions) => {
    fetched.push(ref);
    asked.push(versions ? plain(versions) : null);
    const text = texts[ref];
    return typeof text === 'function' ? plain(text(versions)) : text ? plain(text) : undefined;
  };
  env.ctx.findReference = (ref, versions) => answer(ref, versions);
  env.ctx.findReferenceForSidebar = (ref, versions, session) => { fetched.push('session:' + session); return answer(ref, versions); };
  env.ctx.plannedWholeSection_ = (ref) => planned[ref] || null;
  // The sidebar's session overrides: none stored.
  env.ctx.CacheService = { getUserCache: () => ({ get: () => null }) };
  return { ...env, fetched, asked };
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

test('each section is fetched in the translation chosen for it, and never in another under its credit', () => {
  const inEdition = (ref) => (versions) => source(ref, { versionTitle: versions && versions.en ? versions.en : 'Default' });
  const env = load({ [A]: inEdition(A), [C]: inEdition(C) });
  env.ctx.insertReferences([A, C], { singleLanguage: 'en', pasukPreference: false,
    translations: { [A]: 'Tosafot, Translated by Jan Buckler.', 'Elsewhere 1': 'Ignored', [C]: '' } });
  assert.deepEqual(env.asked, [{ en: 'Tosafot, Translated by Jan Buckler.' }, null], 'a chosen title, else Sefaria’s default');

  const wrong = load({ [A]: source(A, { versionTitle: 'Sefaria Community Translation' }), [C]: source(C) });
  wrong.ctx.resolveInsertionTarget_ = () => { throw new Error('the document must not be touched'); };
  assert.throws(() => wrong.ctx.insertReferences([A, C], { singleLanguage: 'en',
    translations: { [A]: 'Tosafot, Translated by Jan Buckler.' } }),
  /^Error: Tosafot on Berakhot 2a:1: Sefaria didn’t send the translation chosen for it \(Tosafot, Translated by Jan Buckler\.\)\. Nothing was inserted\./);
  assert.deepEqual(wrong.texts(), []);
});

// ---- which translations each section has (getSectionsTranslationCoverage) ----

const coverageReply = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/sefaria-v3-coverage-tosafot.json'), 'utf8'));
const AMUD = 'Tosafot on Berakhot 2a:1-13';

// Sefaria: the plans, the catalog and one text_only answer per ref.
function coverage({ plans, catalog, replies, failFetch = false }) {
  const env = load({});
  const urls = [];
  env.ctx.resolveSefariaRefPlansBatch_ = (refs) => refs.map((ref) => plans[ref] || { unavailable: true });
  env.ctx.resolveSefariaTextRef_ = (ref, browse) => {
    assert.equal(browse, false);
    return plans['whole:' + ref] || { unavailable: true };
  };
  env.ctx.getSefariaVersionCatalog_ = () => plain(catalog);
  env.ctx.makeRetryingFetchAll_ = () => (requests) => {
    if (failFetch) throw new Error('offline');
    return requests.map((request) => {
      urls.push(request.url);
      const ref = decodeURIComponent(request.url.split('/api/v3/texts/')[1].split('?')[0]);
      const reply = replies[ref];
      return { getResponseCode: () => (reply ? 200 : 500), getContentText: () => JSON.stringify(reply || {}) };
    });
  };
  return { env, urls };
}

const tosafotCatalog = [
  { versionTitle: 'Vilna Edition', language: 'he', actualLanguage: 'he', languageFamilyName: 'hebrew', isPrimary: true },
  { versionTitle: 'Tosafot, Translated by Jan Buckler.', language: 'en', actualLanguage: 'en', languageFamilyName: 'english' },
  { versionTitle: 'Sefaria Community Translation', language: 'en', actualLanguage: 'en', languageFamilyName: 'english' },
  { versionTitle: 'Traduction', language: 'en', actualLanguage: 'fr', languageFamilyName: 'french' },
];

test('coverage: a translation covers a section where it has text wherever the primary edition does', () => {
  const { env, urls } = coverage({
    plans: { [AMUD]: { indexTitle: 'Tosafot on Berakhot', textRef: AMUD } },
    catalog: tosafotCatalog,
    replies: { [AMUD]: coverageReply },
  });
  const answer = plain(env.ctx.getSectionsTranslationCoverage([AMUD, ' ' + AMUD], { language: 'en' }));
  assert.deepEqual(answer, {
    language: 'en',
    // Lines 1, 7, 10 (two comments) and 13: five places. The Community
    // Translation has no comment on line 1.
    sections: [{ ref: AMUD, checked: true, segments: 5,
      editions: { 'Tosafot, Translated by Jan Buckler.': 5, 'Sefaria Community Translation': 4 },
      // The work as Sefaria files it: a commentary, so a source of its own.
      indexTitle: 'Tosafot on Berakhot', categories: ['Talmud', 'Bavli', 'Rishonim on Talmud', 'Tosafot', 'Seder Zeraim'] }],
    priority: { 'Tosafot, Translated by Jan Buckler.': 2, 'Sefaria Community Translation': 0 },
    incomplete: false,
  });
  assert.deepEqual(urls, ['https://www.sefaria.org/api/v3/texts/' + encodeURIComponent(AMUD) +
    '?version=primary&version=english%7Call&fill_in_missing_segments=0&return_format=text_only'],
  'one request: the primary edition and the language’s family, as text only');
});

test('coverage: another language asks for its own family only, and English titles don’t count for it', () => {
  const french = plain(coverageReply);
  french.versions.push({ versionTitle: 'Traduction', language: 'en', actualLanguage: 'fr', languageFamilyName: 'french',
    priority: '', text: [['Depuis quand'], [], [], [], [], [], [], [], [], [[], []], [], [], []] });
  const { env, urls } = coverage({
    plans: { [AMUD]: { indexTitle: 'Tosafot on Berakhot', textRef: AMUD } },
    catalog: tosafotCatalog,
    replies: { [AMUD]: french },
  });
  const answer = plain(env.ctx.getSectionsTranslationCoverage([AMUD], { language: 'fr' }));
  assert.deepEqual(answer.sections[0].editions, { Traduction: 1 });
  assert.match(urls[0], /\?version=primary&version=french%7Call&/);
  assert.equal(plain(env.ctx.getSectionsTranslationCoverage([AMUD], { language: 'French!' })).language, 'en',
    'an unknown code is English');
});

test('coverage: a section Sefaria didn’t answer, or answered for another ref, is unknown, not untranslated', () => {
  const other = { ...plain(coverageReply), ref: 'Tosafot on Berakhot 2a:1-12' };
  const { env } = coverage({
    plans: {
      [AMUD]: { indexTitle: 'Tosafot on Berakhot', textRef: AMUD },
      [A]: { indexTitle: 'Tosafot on Berakhot', textRef: A },
      // A part above the section is checked as the whole part it inserts.
      'Tosafot on Berakhot 2a': { indexTitle: 'Tosafot on Berakhot', textRef: 'Tosafot on Berakhot 2a:1', wholeOf: 'Tosafot on Berakhot 2a' },
      'whole:Tosafot on Berakhot 2a': { textRef: AMUD, resolved: { indexTitle: 'Tosafot on Berakhot' } },
    },
    catalog: tosafotCatalog,
    replies: { [AMUD]: coverageReply, [A]: other },
  });
  const answer = plain(env.ctx.getSectionsTranslationCoverage(['Tosafot on Berakhot 2a', A, 'Nowhere 1'], {}));
  assert.deepEqual(answer.sections.map((s) => [s.ref, s.checked, s.segments]),
    [['Tosafot on Berakhot 2a', true, 5], [A, false, 0], ['Nowhere 1', false, 0]]);
  assert.equal(answer.incomplete, true);

  const offline = coverage({ plans: { [AMUD]: { indexTitle: 'Tosafot on Berakhot', textRef: AMUD } }, catalog: tosafotCatalog, replies: {}, failFetch: true });
  const none = plain(offline.env.ctx.getSectionsTranslationCoverage([AMUD], {}));
  assert.deepEqual([none.incomplete, none.sections[0].checked], [true, false]);
  assert.deepEqual(plain(offline.env.ctx.getSectionsTranslationCoverage([], {})).sections, []);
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

// ---- Most coverage and Let me choose (shared/contents/js) ----------------------

const BUCKLER = 'Tosafot, Translated by Jan Buckler.';
const COMMUNITY = 'Sefaria Community Translation';
const KOREN = 'The Koren Jerusalem Bible';

function rankedCoverage() {
  return {
    language: 'en',
    sections: [
      { ref: 'S1', checked: true, segments: 5, editions: { [BUCKLER]: 5, [COMMUNITY]: 4 } },
      { ref: 'S2', checked: true, segments: 2, editions: { [COMMUNITY]: 2, [KOREN]: 2 } },
      { ref: 'S3', checked: true, segments: 3, editions: { [COMMUNITY]: 3, [KOREN]: 3 } },
      { ref: 'S4', checked: true, segments: 4, editions: { [KOREN]: 1 } },
      { ref: 'S5', checked: true, segments: 2, editions: {} },
      { ref: 'S6', checked: false, segments: 0, editions: {} },
    ],
    priority: { [BUCKLER]: 2, [COMMUNITY]: 0, [KOREN]: 1 },
    incomplete: true,
  };
}

test('the totals count whole sections first, then sections in part, then Sefaria’s priority', () => {
  const ctx = helpers();
  assert.deepEqual(plain(ctx.contentsTranslationTotals(rankedCoverage())), [
    // A tie: Sefaria's priority (Koren 1, Community 0).
    { title: KOREN, full: 2, partial: 1 },
    { title: COMMUNITY, full: 2, partial: 1 },
    { title: BUCKLER, full: 1, partial: 0 },
  ]);
});

test('Most coverage ranks the translation with the most sections first, then the most of what is left', () => {
  const ctx = helpers();
  const ranking = plain(ctx.contentsRankByCoverage(rankedCoverage()));
  // Koren has S2 and S3 whole (ahead of Community on priority); of what is
  // left, Buckler has S1 whole. No one has the rest whole, so the ranking ends.
  assert.deepEqual(ranking, [KOREN, BUCKLER]);
  assert.deepEqual(plain(ctx.assignSectionTranslations(rankedCoverage(), ranking, 'most_coverage')), [
    { ref: 'S1', title: BUCKLER, covered: 5, segments: 5, state: 'full' },
    { ref: 'S2', title: KOREN, covered: 2, segments: 2, state: 'full' },
    { ref: 'S3', title: KOREN, covered: 3, segments: 3, state: 'full' },
    { ref: 'S4', title: KOREN, covered: 1, segments: 4, state: 'partial' },
    { ref: 'S5', title: '', covered: 0, segments: 2, state: 'none' },
    { ref: 'S6', title: '', covered: 0, segments: 0, state: 'unknown' },
  ]);
});

test('Let me choose: each section takes the first ranked translation that has all of it', () => {
  const ctx = helpers();
  const assigned = plain(ctx.assignSectionTranslations(rankedCoverage(), [COMMUNITY, BUCKLER, KOREN], 'ask'));
  assert.deepEqual(assigned.map((a) => [a.ref, a.title, a.state]), [
    ['S1', BUCKLER, 'full'],
    ['S2', COMMUNITY, 'full'],
    ['S3', COMMUNITY, 'full'],
    ['S4', KOREN, 'partial'],
    ['S5', '', 'none'],
    ['S6', '', 'unknown'],
  ]);
  // A section no ranked translation has whole takes the first ranked one that has some of it.
  const partOnly = plain(ctx.assignSectionTranslations(rankedCoverage(), [BUCKLER], 'ask'));
  assert.deepEqual(partOnly.slice(1, 4).map((a) => [a.ref, a.title, a.state]),
    [['S2', '', 'none'], ['S3', '', 'none'], ['S4', '', 'none']], 'nothing outside the ranking is taken');
  assert.deepEqual([partOnly[0].title, partOnly[0].state], [BUCKLER, 'full']);
});
