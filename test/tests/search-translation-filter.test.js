const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { v3RefFixture } = require('./helpers/sefaria-v3-fixture');

test('search verifies translation text in the requested language and passage', () => {
  const sources = [
    { ref: 'Genesis 1:1', versions: [{ actualLanguage: 'he', isSource: true, text: 'א' }, { actualLanguage: 'fr', isSource: false, text: ' ' }] },
    { ref: 'Genesis 1:2', versions: [{ actualLanguage: 'fr', isSource: false, text: ['', 'Traduction'] }] },
    { ref: 'Genesis 1:3', versions: [{ actualLanguage: 'es', isSource: false, text: 'Traducción' }, { actualLanguage: 'he', isSource: false, text: 'תרגום' }] },
    { ref: 'Genesis 1:99', versions: [{ actualLanguage: 'fr', isSource: false, text: 'Wrong passage' }] },
    { ref: 'Genesis 1', indexTitle: 'Genesis', versions: [{ actualLanguage: 'fr', isSource: false, text: 'Book opening' }] },
    null
  ];
  const requests = [];
  const context = vm.createContext({
    UrlFetchApp: {
      fetchAll(batch) {
        requests.push(...batch);
        const isMetadata = new URL(batch[0].url).pathname.startsWith('/api/ref/');
        if (isMetadata) {
          return batch.map(({ url }) => {
            const ref = decodeURIComponent(new URL(url).pathname.split('/').at(-1));
            const meta = v3RefFixture({ ref, indexTitle: 'Genesis' });
            if (ref === 'Genesis') {
              meta.depth = 2;
              meta.start_labels = [];
              meta.end_labels = [];
              meta.navigation_refs = { first_available_section_ref: 'Genesis 1' };
            }
            return { getResponseCode: () => 200, getContentText: () => JSON.stringify(meta) };
          });
        }
        return sources.map((payload) => ({
          getResponseCode: () => payload ? 200 : 503,
          getContentText: () => JSON.stringify(payload && { indexTitle: 'Genesis', ...payload })
        }));
      }
    }
  });
  for (const name of ['search.gs', 'sefaria-fetch.gs']) {
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../apps-script/server', name), 'utf8'), context);
  }
  const result = context.getSearchTranslationMatches([
    'Genesis 1:1', 'Genesis 1:2', 'Genesis 1:3', 'Genesis 1:4', 'Genesis', 'Genesis 1:5', 'Genesis 1:2'
  ], ['French', 'he']);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    matches: [
      { ref: 'Genesis 1:2', languages: ['fr'] },
      { ref: 'Genesis 1:3', languages: ['he'] },
      { ref: 'Genesis', languages: ['fr'] }
    ],
    // Every ref that was answered, with or without a translation. 1:4 (a
    // wrong passage came back) and 1:5 (503) were not: unknown, not absent.
    checked: ['Genesis 1:1', 'Genesis 1:2', 'Genesis 1:3', 'Genesis'],
    incomplete: true
  });
  assert.equal(requests.length, 12);
  assert.match(decodeURIComponent(requests[10].url), /texts\/Genesis 1\?/);
  const url = new URL(requests[6].url);
  assert.deepEqual(url.searchParams.getAll('version'), ['french|all', 'hebrew|all']);
  assert.equal(url.searchParams.get('fill_in_missing_segments'), '0');
  assert.equal(url.searchParams.get('return_format'), 'text_only');
});

test('a later page of search hits is asked for with start, and the total comes back with it', () => {
  const sent = [];
  const context = vm.createContext({
    Logger: { log() {} },
    UrlFetchApp: {
      fetch(url, options) {
        sent.push(JSON.parse(options.payload));
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ hits: { total: { value: 284, relation: 'eq' }, hits: [{ _source: { ref: 'Genesis 1:3' } }, { _source: { ref: 'Genesis 1:4' } }] } }) };
      }
    }
  });
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../apps-script/server/search.gs'), 'utf8'), context);
  // As before: a list of hits, and no start in the request.
  const plain = context.findSearchAdvanced('light', { relevanceSort: true });
  assert.equal(Array.isArray(plain), true);
  assert.equal('start' in sent[0], false);
  const page = JSON.parse(JSON.stringify(context.findSearchAdvanced('light', { relevanceSort: true, start: 50, withTotal: true })));
  assert.equal(sent[1].start, 50);
  assert.equal(sent[1].size, 50);
  assert.deepEqual(page, { hits: { hits: [{ _source: { ref: 'Genesis 1:3' } }, { _source: { ref: 'Genesis 1:4' } }], total: 284, received: 2 } });
  // Junk is not sent on.
  context.findSearchAdvanced('light', { start: -5 });
  context.findSearchAdvanced('light', { start: 'x' });
  assert.equal('start' in sent[2], false);
  assert.equal('start' in sent[3], false);
});

test('requests Sefaria refuses (429) are sent once more after a pause; still refused is unknown', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../../apps-script/server/sefaria-fetch.gs'), 'utf8'), context);
  const reply = (status) => ({ getResponseCode: () => status });
  const sent = [];
  const pauses = [];
  const answers = [[reply(200), reply(429), reply(429)], [reply(200), reply(429)], [reply(429)]];
  const fetchAll = context.makeRetryingFetchAll_(1, (requests) => { sent.push(Array.from(requests, (r) => r.url)); return answers.shift(); }, (ms) => pauses.push(ms));
  const first = fetchAll([{ url: 'a' }, { url: 'b' }, { url: 'c' }]);
  assert.deepEqual(sent, [['a', 'b', 'c'], ['b', 'c']], 'only the refused requests are resent');
  assert.deepEqual(first.map((r) => r.getResponseCode()), [200, 200, 429]);
  assert.deepEqual(pauses, [2000]);
  // The budget is spent: a later refusal is returned as it is.
  assert.deepEqual(fetchAll([{ url: 'd' }]).map((r) => r.getResponseCode()), [429]);
  assert.equal(sent.length, 3);
  assert.equal(pauses.length, 1);
  // A retry that throws leaves the first answers standing.
  const throwing = context.makeRetryingFetchAll_(1, (() => { let n = 0; return () => { if (n++) throw new Error('down'); return [reply(429)]; }; })(), () => {});
  assert.deepEqual(throwing([{ url: 'e' }]).map((r) => r.getResponseCode()), [429]);
});
