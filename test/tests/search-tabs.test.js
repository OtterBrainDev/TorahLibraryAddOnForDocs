// The sidebar's one search workflow (sidebar/js/search-tabs): each tab keeps
// its own search, switching tabs never searches, Enter also searches the
// other tabs that suit the text, and a tab's badge counts its results.
//
// Pinned: typing searches the shown tab only; Enter (or the search button)
// searches the others in the background, skipping a tab the text doesn't
// suit ("Genesis 1:1" is no dictionary word) or one that has results for it
// already; an answer lands in its own tab, never the one shown; switching
// back shows a tab's results and its selection as they were, without a
// search, the search box keeping its text; a tab with nothing for the text
// offers "Search Lexicon for “…”"; a hint stays with its tab.
//
// Loaded with vm.runInContext; see AGENTS.md hard rule #3.

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadSidebarSearch } = require('./helpers/sidebar-search-harness');

const sheets = (n) => Array.from({ length: n }, (_, i) => ({
  key: `sheet-${i + 1}`, ref: `sheet:${i + 1}`, label: `Sheet ${i + 1}`, url: `https://www.sefaria.org/sheets/${i + 1}`,
  topics: i % 2 ? ['Shabbat'] : ['Kindness'], typeLabel: 'Voices', clusterLabel: 'Source Sheets',
}));
const words = (...heads) => heads.map((headWord, i) => ({
  key: `lexicon-word-${i}`, ref: `lexicon-word:${headWord}`, kind: 'lexicon-word', label: headWord, headWord,
  match: i ? 'related' : 'direct', typeLabel: 'Lexicon', clusterLabel: 'Dictionary',
  entries: [{ id: `${headWord}-klein`, dictionary: 'Klein', gloss: 'a gloss' }, { id: `${headWord}-bdb`, dictionary: 'BDB', gloss: 'another' }],
}));

function inVoices() {
  const env = loadSidebarSearch({ mode: 'voices' });
  env.ctx.setSidebarMode('voices', true);
  return env;
}

test('typing searches the shown tab only', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.deepEqual(env.calls.map((c) => c.name), ['searchVoices']);
});

test('the pause after Enter does not search the same text again', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery();
  env.last('searchVoices').ok([]);
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.equal(env.pending('searchVoices').length, 1);
  env.type('shalom aleichem');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.equal(env.pending('searchVoices').length, 2, 'new text is searched');
  // A failed search is tried again.
  env.last('searchVoices').fail(new Error('Voices search is temporarily unavailable.'));
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.equal(env.pending('searchVoices').length, 3);
});

test('Enter searches the shown tab, then in the background every other tab the text suits', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery();
  assert.equal(env.last('searchVoices').args[0], 'shalom');
  assert.equal(env.last('searchLexicon').args[0], 'shalom');
  assert.equal(env.last('findSearchAdvanced').args[0], 'shalom');

  // A reference is no dictionary word; a link is for Texts alone.
  const ref = inVoices();
  ref.type('Genesis 1:1');
  ref.ctx.runUnifiedQuery();
  assert.equal(ref.pending('searchLexicon').length, 0);
  assert.equal(ref.pending('findSearchAdvanced').length, 1);
  assert.equal(ref.ctx.lexiconSuitsQuery('https://www.sefaria.org/Genesis.1'), false);
  assert.equal(ref.ctx.voicesSuitsQuery('https://www.sefaria.org/Genesis.1'), false);
  assert.equal(ref.ctx.lexiconSuitsQuery('שלום'), true);
  assert.equal(ref.ctx.lexiconSuitsQuery('loving kindness'), true);
  assert.equal(ref.ctx.lexiconSuitsQuery('the laws of shabbat candles'), false);
});

// Preferences → Sidebar: a switched-off tab is never searched in the
// background. Its search would be a Sefaria request nobody can see.
test('Enter leaves out a tab switched off in Preferences → Sidebar', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  env.ctx.setSidebarMode('texts', true);
  env.dom.attr['.unified-sidebar'] = { 'data-sidebar-tabs': 'texts lexicon' };
  env.type('shalom');
  env.ctx.runUnifiedQuery();
  assert.equal(env.pending('searchVoices').length, 0, 'Voices is off');
  assert.equal(env.last('searchLexicon').args[0], 'shalom');

  const none = loadSidebarSearch({ mode: 'texts' });
  none.ctx.setSidebarMode('texts', true);
  none.dom.attr['.unified-sidebar'] = { 'data-sidebar-tabs': 'texts' };
  none.type('shalom');
  none.ctx.runUnifiedQuery();
  assert.equal(none.pending('searchVoices').length + none.pending('searchLexicon').length, 0);
  assert.equal(none.ctx.sidebarTabIsOn('texts'), true, 'Texts has no switch');

  // Opened from the Voices menu item with Voices off: Enter there searches
  // Voices (the tab shows while it is open) and leaves Lexicon out if it's off too.
  const opened = loadSidebarSearch({ mode: 'voices' });
  opened.ctx.setSidebarMode('voices', true);
  opened.dom.attr['.unified-sidebar'] = { 'data-sidebar-tabs': 'texts' };
  opened.type('shalom');
  opened.ctx.runUnifiedQuery();
  assert.equal(opened.last('searchVoices').args[0], 'shalom');
  assert.equal(opened.pending('searchLexicon').length, 0);
});

test('an answer lands in its own tab, never the one shown, and its badge counts it', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery();
  env.last('searchLexicon').ok(words('שָׁלוֹם', 'שָׁלֵם'));
  assert.deepEqual(env.raw(), [], 'Voices shows none of the Lexicon’s words');
  assert.equal(env.badge('lexicon'), '2');
  assert.equal(env.badge('voices'), '', 'no badge until Voices answers');

  env.last('searchVoices').ok(sheets(3));
  assert.deepEqual(env.shown().length, 3);
  assert.equal(env.badge('voices'), '3');
});

test('switching tabs never searches: the tab’s results come back, and the box keeps its text', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery();
  env.last('searchVoices').ok(sheets(3));
  env.last('searchLexicon').ok(words('שָׁלוֹם', 'שָׁלֵם'));
  const before = env.calls.length;

  env.ctx.setSidebarMode('lexicon');
  assert.equal(env.mode(), 'lexicon');
  assert.deepEqual(env.raw(), ['lexicon-word:שָׁלוֹם', 'lexicon-word:שָׁלֵם']);
  assert.equal(env.box(), 'shalom');

  env.ctx.setSidebarMode('voices');
  assert.equal(env.shown().length, 3);
  assert.equal(env.calls.slice(before).filter((c) => /^(search|find)/.test(c.name)).length, 0, 'no search on a switch');
});

test('what was selected in a tab is selected again when it is shown', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery();
  env.last('searchVoices').ok(sheets(3));
  env.last('searchLexicon').ok(words('שָׁלוֹם', 'שָׁלֵם'));
  env.ctx.selectResultItem(env.get("findShownResult('sheet:2')"));
  assert.equal(env.get('selectedVoiceItem && selectedVoiceItem.ref'), 'sheet:2');

  env.ctx.setSidebarMode('lexicon');
  assert.equal(env.get('selectedResultKey'), null, 'the Lexicon has its own selection');
  env.ctx.selectResultItem(env.get("findLexiconWord('lexicon-word:שָׁלוֹם')"));
  env.ctx.toggleLexiconEntry('שָׁלוֹם-bdb');
  assert.deepEqual(Array.from(env.get('lexiconSelectedEntryIds')), ['שָׁלוֹם-klein', 'שָׁלוֹם-bdb']);

  env.ctx.setSidebarMode('voices');
  assert.equal(env.get('selectedResultKey'), 'sheet-2');
  assert.equal(env.get('selectedVoiceItem && selectedVoiceItem.ref'), 'sheet:2');

  env.ctx.setSidebarMode('lexicon');
  assert.equal(env.get('selectedLexiconItem && selectedLexiconItem.ref'), 'lexicon-word:שָׁלוֹם');
  assert.deepEqual(Array.from(env.get('lexiconSelectedEntryIds')), ['שָׁלוֹם-klein', 'שָׁלוֹם-bdb'], 'the entries picked, in order');
});

test('a tab with nothing for the text in the box offers to search it, and the offer searches', () => {
  const env = inVoices();
  env.type('shabbat');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  env.last('searchVoices').ok(sheets(2));

  env.ctx.setSidebarMode('lexicon');
  assert.equal(env.pending('searchLexicon').length, 0);
  assert.match(env.dom.html['.search-tab-prompt'], /search-tab-prompt-button'>Search Lexicon for “shabbat”</);
  assert.equal((env.dom.attr['.search-tab-prompt'] || {}).hidden, undefined, 'shown');
  assert.equal(env.badge('lexicon'), '');

  env.ctx.runUnifiedQuery();   // the offer's click
  assert.equal(env.last('searchLexicon').args[0], 'shabbat');
  assert.equal(env.pending('searchVoices').length, 1, 'Voices has results for it already');
});

test('results for other text are not shown: a tab shows its search only while the box says it', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery();
  env.last('searchVoices').ok(sheets(3));
  env.last('searchLexicon').ok(words('שָׁלוֹם'));
  env.type('shabbat');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.equal(env.badge('lexicon'), '', 'the Lexicon’s count was for “shalom”');
  env.ctx.setSidebarMode('lexicon');
  assert.deepEqual(env.raw(), []);
  assert.match(env.dom.html['.search-tab-prompt'], /Search Lexicon for “shabbat”/);
});

test('a hint stays with its tab', () => {
  const env = inVoices();
  env.type('qqqq');
  env.ctx.runUnifiedQuery();
  env.last('searchVoices').ok(sheets(1));
  env.last('searchLexicon').ok([]);
  assert.equal(env.hint(), '', 'Voices found a sheet');
  env.ctx.setSidebarMode('lexicon');
  assert.match(env.hint(), /No dictionary definition matched “qqqq”/);
  env.ctx.setSidebarMode('voices');
  assert.equal(env.hint(), '');
});

test('a Texts preview answer that lands while another tab is shown is fetched again on return', () => {
  const env = loadSidebarSearch({ mode: 'texts', stubs: { updateSuggestion() {}, updateActionabilityUI() {}, clearVersionSelectors() {} } });
  env.type('Genesis 1:1');
  env.ctx.runUnifiedQuery();
  env.last('findReferenceForSidebar').ok({ ref: 'Genesis 1:1', text: ['In the beginning'], he: ['בְּרֵאשִׁית'], sections: [1], indexTitle: 'Genesis' });
  env.last('findSearchAdvanced').ok([]);
  (env.last('getNameCandidates') || { ok() {} }).ok([]);
  const resolve = env.last('findReferenceForSidebar');   // the auto-selected single result's preview
  assert.equal(env.get('selectedResultKey'), 'library-ref-Genesis 1:1');

  env.ctx.setSidebarMode('voices');
  resolve.ok({ ref: 'Genesis 1:1', text: ['In the beginning'], he: ['x'], sections: [1], indexTitle: 'Genesis' });
  assert.equal(env.get('hasResolvedReference'), false, 'Add Source in Voices is not enabled by a Texts preview');

  const fetches = env.pending('findReferenceForSidebar').length;
  env.ctx.setSidebarMode('texts');
  assert.equal(env.get('selectedResultKey'), 'library-ref-Genesis 1:1');
  assert.equal(env.pending('findReferenceForSidebar').length, fetches + 1, 'the preview is fetched again');
});

test('a Texts selection whose preview had loaded comes back without a fetch', () => {
  const env = loadSidebarSearch({ mode: 'texts', stubs: { updateSuggestion() {}, updateActionabilityUI() {}, clearVersionSelectors() {} } });
  env.type('Genesis 1:1');
  env.ctx.runUnifiedQuery();
  env.last('findReferenceForSidebar').ok({ ref: 'Genesis 1:1', text: ['x'], he: ['x'], sections: [1], indexTitle: 'Genesis' });
  env.last('findSearchAdvanced').ok([]);
  (env.last('getNameCandidates') || { ok() {} }).ok([]);
  env.last('findReferenceForSidebar').ok({ ref: 'Genesis 1:1', text: ['x'], he: ['x'], sections: [1], indexTitle: 'Genesis' });
  assert.equal(env.get('hasResolvedReference'), true);

  env.ctx.setSidebarMode('voices');
  const before = env.calls.length;
  env.ctx.setSidebarMode('texts');
  assert.deepEqual(env.calls.slice(before).map((c) => c.name), ['setAccountPreferences'], 'the tab is remembered; nothing fetched');
  assert.equal(env.get('hasResolvedReference'), true);
  assert.equal(env.get('data.ref'), 'Genesis 1:1', 'Add Source inserts what was previewed');
});

// The language filter (English is on by default). See search-controller's
// finishTextsSearchWithLanguages_.
function filteredTextsSearch(languages, query, hits, direct) {
  const env = loadSidebarSearch({ mode: 'texts' });
  env.languages = languages;
  env.ctx.getSearchParameters = () => ({ sortMode: 'relevance', translationOnly: !!env.languages.length, translationLanguages: env.languages });
  env.type(query);
  const run = env.ctx.startSearchRun('texts', query);
  env.last('findReferenceForSidebar').ok(direct);
  env.last('findSearchAdvanced').ok(hits);
  const titles = env.last('getNameCandidates');
  if (titles) titles.ok([]);
  const listed = () => Array.from(run.queryState.libraryMatches.concat(run.queryState.searchResults), (item) => item.ref);
  return { env, run, listed };
}
const englishHit = (ref) => ({ _source: { ref, lang: 'en', languageFamilyName: 'english', isPrimary: false, path: 'Tanakh/Torah/Genesis' } });
const hebrewHit = (ref) => ({ _source: { ref, lang: 'he', languageFamilyName: 'hebrew', isPrimary: true, path: 'Tanakh/Torah/Genesis' } });

test('a hit in a translation proves its language: the filter needs no request', () => {
  const { env, run, listed } = filteredTextsSearch(['en'], 'let there be light', [englishHit('Genesis 1:3'), englishHit('Genesis 1:4')]);
  assert.deepEqual(listed(), ['Genesis 1:3', 'Genesis 1:4']);
  assert.equal(env.pending('getSearchTranslationMatches').length, 0);
  assert.equal(run.done, true);
  assert.equal(env.hint(), '');
});

test('the language filter never blanks the list: unverified rows stay while they are checked', () => {
  const { env, run, listed } = filteredTextsSearch(['fr'], 'Genesis 1:1',
    [englishHit('Genesis 1:2'), hebrewHit('Genesis 1:3'), englishHit('Genesis 1:4')],
    { ref: 'Genesis 1:1', text: ['English'], he: ['א'], sections: [1], indexTitle: 'Genesis', actualLanguage: 'en' });
  // Nothing says whether these have French: unknown, so listed.
  assert.deepEqual(listed(), ['Genesis 1:1', 'Genesis 1:2', 'Genesis 1:3', 'Genesis 1:4']);
  assert.equal(run.done, false);
  assert.equal(env.hint(), 'Checking translation availability…');
  const check = env.last('getSearchTranslationMatches');
  assert.deepEqual(Array.from(check.args[0]), ['Genesis 1:1', 'Genesis 1:2', 'Genesis 1:3', 'Genesis 1:4']);
  assert.deepEqual(Array.from(check.args[1]), ['fr']);
  // 1:2 has French; 1:3 was checked and has none; 1:4 could not be answered.
  check.ok({ matches: [{ ref: 'Genesis 1:2', languages: ['fr'] }], checked: ['Genesis 1:1', 'Genesis 1:2', 'Genesis 1:3'], incomplete: true });
  assert.deepEqual(listed(), ['Genesis 1:2', 'Genesis 1:4'], 'only what is known to be absent is hidden');
  assert.equal(env.hint(), 'Some results could not be checked for translations.');
  assert.equal(run.done, true);
  const row = run.queryState.searchResults.find((item) => item.ref === 'Genesis 1:2');
  assert.equal(env.ctx.describeResultLanguages(row), 'EN, FR', 'the confirmed language shows on the row');

  env.languages = [];
  env.ctx.refreshTextSearchForLanguageFilter_();
  assert.equal(env.pending('findSearchAdvanced').length, 2, 'changing the filter searches again');
});

test('only rows whose languages are unknown are checked', () => {
  const { env, listed } = filteredTextsSearch(['en'], 'Genesis 1:1',
    [englishHit('Genesis 1:2'), hebrewHit('Genesis 1:3')],
    { ref: 'Genesis 1:1', text: ['In the beginning'], he: ['א'], sections: [1], indexTitle: 'Genesis', actualLanguage: 'en' });
  // The direct match came back with English text, and 1:2 was hit in English.
  const check = env.last('getSearchTranslationMatches');
  assert.deepEqual(Array.from(check.args[0]), ['Genesis 1:3']);
  check.ok({ matches: [], checked: ['Genesis 1:3'], incomplete: false });
  assert.deepEqual(listed(), ['Genesis 1:1', 'Genesis 1:2']);
  assert.equal(env.hint(), '');
});

test('a check that fails or finds nothing says so and hides nothing it did not check', () => {
  const failed = filteredTextsSearch(['en'], 'יהי אור', [hebrewHit('Genesis 1:3'), hebrewHit('Genesis 1:4')]);
  failed.env.last('getSearchTranslationMatches').fail(new Error('down'));
  assert.deepEqual(failed.listed(), ['Genesis 1:3', 'Genesis 1:4']);
  assert.match(failed.env.hint(), /Couldn’t verify translation availability/);
  assert.equal(failed.run.done, true);

  const none = filteredTextsSearch(['en'], 'יהי אור', [hebrewHit('Genesis 1:3')]);
  none.env.last('getSearchTranslationMatches').ok({ matches: [], checked: ['Genesis 1:3'], incomplete: false });
  assert.deepEqual(none.listed(), []);
  assert.equal(none.env.hint(), 'No results have a confirmed translation in the selected languages.');

  // A burst Sefaria would refuse is never sent: twelve rows a check, the rest unknown.
  const many = filteredTextsSearch(['en'], 'יהי אור', Array.from({ length: 30 }, (_, i) => hebrewHit('Genesis 2:' + (i + 1))));
  const sent = Array.from(many.env.last('getSearchTranslationMatches').args[0]);
  assert.equal(sent.length, 12);
  assert.equal(sent.length, many.env.get('SEARCH_TRANSLATION_CHECK_LIMIT'));
  assert.equal(many.listed().length, 30, 'the other eighteen are listed all the same');
});

// A search answers in parts. Texts lists its own title matches at once
// (often none), and that empty first part ended "Searching Sefaria…" and
// read "No library matches." while the reference lookup and Sefaria's search
// were still out. Nothing to list while a search is out is still searching.
test('a search still waiting for Sefaria says it is searching, not that nothing was found', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  env.ctx.setSidebarMode('texts', true);
  const searching = () => env.get('resultsLoading') && /Searching Sefaria/.test(env.dom.html['.library-results'] || '');
  env.type('zzqx unfindable phrase');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.ok(searching(), 'searching once the search starts');

  env.last('findReferenceForSidebar').ok({ error: 'not found' });
  assert.ok(searching(), 'still searching after an empty first answer');
  assert.equal(env.hint(), '', 'no dead end said yet');

  env.last('findSearchAdvanced').ok({ hits: { hits: [], received: 0, total: 0 } });
  (env.last('getNameCandidates') || { ok() {} }).ok([]);
  (env.last('getNameCandidates') || { ok() {} }).ok([]);
  assert.equal(env.get('resultsLoading'), false, 'done once every part has answered');
  assert.match(env.hint(), /No results for/);
});

test('results that arrive while the rest of the search is out are listed at once', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  env.ctx.setSidebarMode('texts', true);
  env.type('zzqx unfindable phrase');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  env.last('findSearchAdvanced').ok(require('./fixtures/search-hits.json').english.slice(0, 1));
  assert.equal(env.pending('findReferenceForSidebar').length, 1, 'the reference lookup is still out');
  assert.equal(env.get('resultsLoading'), false);
  assert.deepEqual(env.shown(), ['Genesis 1:3']);
});

// A Texts search lists its parts as they answer, and the translation check
// can still drop rows. Until the search has finished, the lists are covered by
// "Searching Sefaria…" (or what it is waiting for) and no row can be picked;
// the search box is never covered. The skeleton rows need no cover.
function busyState(env) {
  return {
    covered: (env.dom.prop['.results-busy'] || {}).hidden === false,
    inert: (env.dom.prop['.library-results, .search-results, .search-tab-prompt'] || {}).inert === true,
    label: env.dom.text['.results-busy-label'] || '',
    busy: env.ctx.searchResultsBusy(),
  };
}

test('rows that arrive before the search has finished are covered and cannot be picked', () => {
  const env = loadSidebarSearch({ mode: 'texts' });
  env.ctx.setSidebarMode('texts', true);
  env.type('zzqx unfindable phrase');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.equal(busyState(env).covered, false, 'the skeleton rows say it is searching: nothing to cover');
  assert.equal(busyState(env).busy, true);

  env.last('findSearchAdvanced').ok(require('./fixtures/search-hits.json').english.slice(0, 1));
  assert.deepEqual(env.shown(), ['Genesis 1:3'], 'listed at once');
  assert.deepEqual(busyState(env), { covered: true, inert: true, label: 'Searching Sefaria…', busy: true });

  // The arrow keys in the search box don't reach a covered row, so Enter
  // searches again rather than opening one.
  const key = (name) => (env.dom.handlers['.input keydown'] || []).forEach((fn) => fn({ key: name, preventDefault() {} }));
  key('ArrowDown');
  assert.equal(env.get('keyboardResultIndex'), -1);
  const searches = env.pending('findSearchAdvanced').length;
  key('Enter');
  assert.equal(env.pending('findSearchAdvanced').length, searches + 1, 'Enter searches');
  assert.equal(busyState(env).busy, true);
  env.last('findSearchAdvanced').ok(require('./fixtures/search-hits.json').english.slice(0, 1));

  env.last('findReferenceForSidebar').ok({ error: 'not found' });
  (env.last('getNameCandidates') || { ok() {} }).ok([]);
  (env.last('getNameCandidates') || { ok() {} }).ok([]);
  assert.deepEqual(busyState(env), { covered: false, inert: false, label: 'Searching Sefaria…', busy: false }, 'uncovered once every part has answered');
});

test('the translation check and "Show more results" keep the lists covered until they answer', () => {
  const { env, run } = filteredTextsSearch(['fr'], 'Genesis 1:1',
    [englishHit('Genesis 1:2')],
    { ref: 'Genesis 1:1', text: ['English'], he: ['א'], sections: [1], indexTitle: 'Genesis', actualLanguage: 'en' });
  assert.equal(run.done, false);
  assert.deepEqual(busyState(env), { covered: true, inert: true, label: 'Checking translations…', busy: true });
  env.last('getSearchTranslationMatches').ok({ matches: [{ ref: 'Genesis 1:2', languages: ['fr'] }], checked: ['Genesis 1:1', 'Genesis 1:2'], incomplete: false });
  assert.equal(run.done, true);
  assert.equal(busyState(env).covered, false);

  // The next page, then its own translation check.
  run.more.hasMore = true;
  env.ctx.loadMoreTextResults();
  assert.deepEqual(busyState(env), { covered: true, inert: true, label: 'Loading more results…', busy: true });
  env.last('findSearchAdvanced').ok({ hits: { hits: [hebrewHit('Genesis 1:5')], total: 2, received: 1 } });
  assert.deepEqual(busyState(env), { covered: true, inert: true, label: 'Checking translations…', busy: true });
  env.last('getSearchTranslationMatches').fail(new Error('down'));
  assert.equal(busyState(env).covered, false, 'a failed check uncovers the rows it could not check');

  // A search that no longer shows is not waited on: a new one replaces it.
  env.languages = [];
  env.ctx.refreshTextSearchForLanguageFilter_();
  assert.equal(busyState(env).busy, true);
});

test('Voices keeps searching until its answer, then says what it found', () => {
  const env = inVoices();
  env.type('shalom');
  env.ctx.runUnifiedQuery({ fromTyping: true });
  assert.equal(env.get('resultsLoading'), true);
  env.last('searchVoices').ok([]);
  assert.equal(env.get('resultsLoading'), false);
  assert.match(env.hint(), /No source sheets matched/);
});
