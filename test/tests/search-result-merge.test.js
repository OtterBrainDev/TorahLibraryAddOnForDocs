// Texts search results are passages, not editions.
//
// Sefaria's search answers with one hit per edition: "let there be light"
// begins with twelve hits for Genesis 1:3, one per English edition. Pinned:
// hits are merged by passage and every passage is listed, under Search
// results; nothing is cut to a fixed length, a line says how many passages
// are shown, and "Show more results" fetches Sefaria's next page and merges
// it in; a row is titled with its passage ("Genesis 1:3", not the book), with the path above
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

test('every passage the server sent is listed, under Search results, grouped for sorting by corpus', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  const run = searchTexts(env, 'let there be light', hits.english);
  const shown = Array.from(run.queryState.searchResults, (item) => item.ref);
  assert.equal(shown.length, 24, 'all 24 passages in the 50 hits: nothing is cut to ten');
  assert.equal(new Set(shown).size, 24);
  assert.deepEqual(shown.slice(0, 3), ['Genesis 1:3', 'Rashi on Genesis 1:1:2', 'Ramban on Genesis 1:1:3']);
  // A phrase names no title or reference: the library matches stay for those.
  assert.equal(run.queryState.libraryMatches.length, 0);
  assert.equal(env.ctx.getResultCorpusLabel(run.queryState.searchResults[0], 'Search results'), 'Tanakh');
  assert.equal(run.done, true);
  // The whole Elasticsearch reply is accepted as well as its hits.
  const wrapped = searchTexts(loadSidebarSearch({ mode: 'texts' }), 'let there be light', { hits: { hits: hits.english } });
  assert.equal(wrapped.queryState.searchResults.length, 24);
});

test('a passage listed as the direct match is not listed again below', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  env.ctx.getSearchParameters = () => ({ sortMode: 'relevance', translationOnly: false, translationLanguages: [] });
  env.type('Genesis 1:3');
  const run = env.ctx.startSearchRun('texts', 'Genesis 1:3');
  env.last('findReferenceForSidebar').ok({ ref: 'Genesis 1:3', text: ['x'], he: ['x'], sections: [1, 3], indexTitle: 'Genesis' });
  env.last('findSearchAdvanced').ok(hits.english.slice(0, 14));
  (env.last('getNameCandidates') || { ok() {} }).ok([]);
  assert.deepEqual(Array.from(run.queryState.libraryMatches, (item) => item.ref), ['Genesis 1:3']);
  assert.deepEqual(Array.from(run.queryState.searchResults, (item) => item.ref), ['Rashi on Genesis 1:1:2']);
});

test('"Show more results" fetches the next page and merges it into the passages listed', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  const first = hits.english.slice(0, 30);
  const second = hits.english.slice(30);
  const run = searchTexts(env, 'let there be light', { hits: { hits: first, total: 284, received: 30 } });
  assert.equal(env.last('findSearchAdvanced').args[1].withTotal, true);
  assert.equal(env.last('findSearchAdvanced').args[1].start, undefined);
  const before = Array.from(run.queryState.searchResults, (item) => item.ref);
  assert.equal(run.more.hasMore, true);
  assert.equal(env.ctx.describeSearchResultsExtent(before.length, run.more), before.length + ' passages shown. Sefaria has more.');

  // A row carries what was learned about it across the merge.
  const kept = run.queryState.rawSearchResults.find((row) => row.ref === second[0]._source.ref) || run.queryState.rawSearchResults[0];
  kept.verifiedTranslationLanguages = ['fr'];
  const keptEditions = kept.editions.length;

  env.ctx.loadMoreTextResults();
  assert.equal(run.more.loading, true);
  env.ctx.loadMoreTextResults();
  assert.equal(env.pending('findSearchAdvanced').length, 2, 'a second click while loading asks for nothing');
  const request = env.last('findSearchAdvanced');
  assert.equal(request.args[0], 'let there be light');
  assert.equal(request.args[1].start, 30);
  request.ok({ hits: { hits: second, total: 50, received: 20 } });

  const after = Array.from(run.queryState.searchResults, (item) => item.ref);
  assert.deepEqual(after.slice(0, before.length), before, 'the rows already listed keep their places');
  assert.equal(after.length, 24, 'as many passages as the 50 hits hold, however they were paged');
  assert.equal(new Set(after).size, 24);
  assert.deepEqual(after, Array.from(env.ctx.mergeSearchHitsByPassage(hits.english), (row) => row.ref));
  const again = run.queryState.rawSearchResults.find((row) => row.ref === kept.ref);
  assert.deepEqual(Array.from(again.verifiedTranslationLanguages), ['fr']);
  assert.ok(again.editions.length >= keptEditions);
  assert.equal(new Set(Array.from(run.queryState.rawSearchResults, (row) => row.key)).size, 24, 'row keys stay distinct across pages');
  assert.equal(run.more.hasMore, false);
  assert.equal(run.more.loading, false);
  assert.equal(env.ctx.describeSearchResultsExtent(after.length, run.more), 'All 24 passages shown.');
  env.ctx.loadMoreTextResults();
  assert.equal(env.pending('findSearchAdvanced').length, 2, 'nothing more to ask for');
});

test('a page that fails to load says so and can be asked for again', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  const run = searchTexts(env, 'let there be light', hits.english);
  assert.equal(run.more.hasMore, true, 'a full page from a server that sends no total: assume more');
  const listed = run.queryState.searchResults.length;
  env.ctx.loadMoreTextResults();
  env.last('findSearchAdvanced').fail(new Error('Search request failed with status 503.'));
  assert.equal(env.hint(), 'Search request failed with status 503.');
  assert.equal(run.queryState.searchResults.length, listed);
  assert.equal(run.more.loading, false);
  env.ctx.loadMoreTextResults();
  assert.equal(env.last('findSearchAdvanced').args[1].start, 50);
  // An empty page ends it.
  env.last('findSearchAdvanced').ok([]);
  assert.equal(run.more.hasMore, false);
});

test('the reader is told how much of the results is listed', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  const say = env.ctx.describeSearchResultsExtent;
  assert.equal(say(24, { hasMore: true }), '24 passages shown. Sefaria has more.');
  assert.equal(say(1, { hasMore: true }), '1 passage shown. Sefaria has more.');
  assert.equal(say(7, { hasMore: false }), 'All 7 passages shown.');
  assert.equal(say(0, { hasMore: true }), 'None of the results so far can be shown.');
  assert.equal(say(0, { hasMore: false }), '');
  assert.equal(say(3, null), '');
  const footer = String(env.ctx.renderSearchResultsFooter);
  assert.match(footer, /result-more-button/);
  assert.match(footer, /escapeHTML\(text\)/);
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
