// Texts search results are passages, not editions.
//
// Sefaria's search answers with one hit per edition: "let there be light"
// begins with twelve hits for Genesis 1:3, one per English edition. Pinned:
// hits are merged by passage across everything the server sent and only then
// capped, so the list holds up to the cap in distinct passages; a row is
// titled with its passage ("Genesis 1:3", not the book), with the path above
// the book as secondary text; its languages are those of the editions that
// matched (a hit carries `lang`, `languageFamilyName`, `version`, `isPrimary`,
// never availableLangs or versions), so no row says "Single version"; and the
// arrow-key target does not outlive the results it pointed into.
//
// fixtures/search-hits.json holds Sefaria's own answers (see its _note).
// Loaded with vm.runInContext; see AGENTS.md hard rule #3.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadSidebarSearch } = require('./helpers/sidebar-search-harness');
const hits = require('./fixtures/search-hits.json');

const plain = (value) => JSON.parse(JSON.stringify(value));

test('hits are merged by passage, in the order the passages first appear', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  assert.equal(hits.english.length, 50);
  assert.deepEqual(hits.english.slice(0, 12).map((hit) => hit._source.ref), Array(12).fill('Genesis 1:3'),
    'the fixture is the case reported: the first twelve hits are one verse');
  const rows = plain(env.ctx.mergeSearchHitsByPassage(hits.english));
  const refs = rows.map((row) => row.ref);
  assert.equal(new Set(refs).size, refs.length, 'one row per passage');
  assert.equal(rows.length, new Set(hits.english.map((hit) => hit._source.ref)).size);
  assert.deepEqual(refs.slice(0, 4), ['Genesis 1:3', 'Rashi on Genesis 1:1:2', 'Ramban on Genesis 1:1:3', 'Bereshit Rabbah 2:5']);
  assert.equal(rows[0].editions.length, 12);
  assert.equal(rows[0].editions[2].versionTitle, 'Tanakh: The Holy Scriptures, published by JPS');
  assert.match(rows[0].snippet, /<b>Let<\/b>/, 'the best-ranked hit’s highlight');
  assert.deepEqual(plain(env.ctx.mergeSearchHitsByPassage(null)), []);
  assert.deepEqual(plain(env.ctx.mergeSearchHitsByPassage([{}, { _source: {} }, null])), []);
});

test('a row is titled with its passage; the path above the book is secondary', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  const rows = plain(env.ctx.mergeSearchHitsByPassage(hits.english));
  assert.equal(rows[0].label, 'Genesis 1:3');
  assert.equal(rows[0].pathLabel, 'Tanakh › Torah');
  assert.equal(rows[0].subtitle, 'Tanakh › Torah');
  assert.equal(rows[0].clusterLabel, 'Tanakh');
  assert.equal(rows[0].key, 'library-search-0-Genesis 1:3');
  const zohar = rows.find((row) => row.ref === 'Zohar, Introduction 1:2');
  assert.equal(zohar.label, 'Zohar, Introduction 1:2', 'a comma in the ref does not cut the title');
  // A hit with no path keeps its ref as the title and is not a library path.
  const bare = plain(env.ctx.mergeSearchHitsByPassage([{ _source: { ref: 'Genesis 1:2' } }]))[0];
  assert.equal(bare.label, 'Genesis 1:2');
  assert.equal(bare.pathLabel, '');
  assert.equal(bare.typeLabel, 'Content hit');
  // The row draws the title from the label and the path in its meta line.
  const render = String(env.ctx.renderResultGroup);
  assert.match(render, /item\.pathLabel \|\| cluster/);
  assert.match(render, /class='result-title'>" \+ escapeHTML\(item\.label \|\| item\.ref\)/);
});

test('a row’s languages are those of the editions that matched', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  const english = plain(env.ctx.mergeSearchHitsByPassage(hits.english));
  assert.deepEqual(english[0].availableLangs, ['en']);
  assert.deepEqual(english[0].translationLanguages, ['en']);
  assert.equal(env.ctx.describeResultLanguages(english[0]), 'EN');

  // Sefaria files every non-Hebrew edition under lang "en": French is read
  // from the edition's own "[fr]" and its language family.
  const french = plain(env.ctx.mergeSearchHitsByPassage(hits.french));
  assert.equal(hits.french[0]._source.lang, 'en');
  assert.deepEqual(french[0].availableLangs, ['fr']);
  assert.deepEqual(french[0].translationLanguages, ['fr']);
  assert.equal(env.ctx.describeResultLanguages(french[0]), 'FR');

  // The Hebrew source text is a language of the row, not a translation.
  const hebrew = plain(env.ctx.mergeSearchHitsByPassage(hits.hebrew));
  assert.deepEqual(hebrew[0].availableLangs, ['he']);
  assert.deepEqual(hebrew[0].translationLanguages, []);
  const zohar = hebrew.find((row) => row.ref === 'Zohar, Mishpatim 3:183');
  assert.deepEqual(zohar.translationLanguages, ['he'], 'a Hebrew translation of an Aramaic text is one');

  // Editions in two languages merge into one row that names both.
  const mixed = plain(env.ctx.mergeSearchHitsByPassage([hits.hebrew[0], hits.english[0], hits.french[0]]));
  assert.equal(mixed.length, 1);
  assert.deepEqual(mixed[0].availableLangs, ['he', 'en', 'fr']);
  assert.deepEqual(mixed[0].translationLanguages, ['en', 'fr']);
  assert.equal(env.ctx.describeResultLanguages(mixed[0]), 'HE, EN, FR');

  assert.equal(env.ctx.searchHitLanguageCode({ lang: 'en', languageFamilyName: 'german' }), 'de');
  assert.equal(env.ctx.searchHitLanguageCode({ lang: 'en', languageFamilyName: 'persian' }), 'fa');
  assert.equal(env.ctx.searchHitLanguageCode({ lang: 'en', languageFamilyName: '' }), '', 'lang "en" alone is not English');
  assert.equal(env.ctx.searchHitLanguageCode({ lang: 'he' }), 'he');
  // Nothing known is nothing shown, never "Single version".
  assert.equal(env.ctx.describeResultLanguages({ availableLangs: [] }), '');
  assert.equal(env.ctx.describeResultLanguages({ availableLangs: [], verifiedTranslationLanguages: ['fr'] }), 'FR');
});

function searchTexts(env, query, answer) {
  env.ctx.getSearchParameters = () => ({ sortMode: 'relevance', translationOnly: false, translationLanguages: [] });
  env.type(query);
  const run = env.ctx.startSearchRun('texts', query);
  env.last('findReferenceForSidebar').ok(undefined);
  env.last('findSearchAdvanced').ok(answer);
  const names = env.last('getNameCandidates');
  if (names) names.ok([]);
  return run;
}

test('the list holds up to the cap in distinct passages, not one verse', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  const run = searchTexts(env, 'let there be light', hits.english);
  const shown = Array.from(run.queryState.libraryMatches, (item) => item.ref);
  assert.equal(shown.length, 10);
  assert.equal(new Set(shown).size, 10);
  assert.deepEqual(shown.slice(0, 3), ['Genesis 1:3', 'Rashi on Genesis 1:1:2', 'Ramban on Genesis 1:1:3']);
  assert.equal(shown[9], 'Zohar, Toldot 19:182', 'a passage first seen at hit 27 is listed: nothing is cut at 24');
  assert.equal(run.done, true);
  // The whole Elasticsearch reply is accepted as well as its hits.
  const wrapped = searchTexts(loadSidebarSearch({ mode: 'texts' }), 'let there be light', { hits: { hits: hits.english } });
  assert.equal(wrapped.queryState.libraryMatches.length, 10);
});

test('the arrow-key target does not outlive the results it pointed into', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  searchTexts(env, 'let there be light', hits.english);
  env.get('keyboardResultIndex = 2');
  env.type('que la lumière soit');
  env.ctx.startSearchRun('texts', 'que la lumière soit');
  assert.equal(env.get('keyboardResultIndex'), -1, 'a new search: Enter searches, it does not open row 3');
  env.last('findSearchAdvanced').ok(hits.french);
  env.get('keyboardResultIndex = 1');
  env.ctx.renderResults();
  assert.equal(env.get('keyboardResultIndex'), -1, 'redrawn rows have no highlighted target');
});
