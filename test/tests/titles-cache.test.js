// The title catalogue is cached, in parts (server/sefaria-fetch.gs).
//
// /api/index/titles was 67,472 titles and 3.3 MB on 2026-11-30. It used to be
// cached only if its JSON fit one CacheService value (100 KB), which it never
// did, so every sidebar open and every Link Texts run downloaded it again.
// Pinned: the list is stored in parts of at most 90,000 bytes with a manifest
// and read back whole; a missing part is a miss, never a short list; a cache
// that throws changes nothing; and Link Texts reads only the titles' first
// words, cached on their own, which give the pre-filter the same index.
//
// Loaded with vm.runInContext; see AGENTS.md hard rule #3.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SERVER = path.resolve(__dirname, '../../apps-script/server');

// A catalogue of the real one's size, Hebrew titles among the Latin.
const TITLES = Array.from({ length: 67000 }, (_, i) =>
  (i % 50 === 0 ? 'ספר ' : i % 3 ? 'Mishneh Torah, ' : 'Commentary on ') + 'Section ' + i + ' of the Catalogue');

function load(options = {}) {
  const store = new Map();
  const stats = { fetches: 0, puts: 0, largest: 0 };
  const cache = {
    get: (key) => (store.has(key) ? store.get(key) : null),
    getAll: (keys) => Object.fromEntries(keys.filter((key) => store.has(key)).map((key) => [key, store.get(key)])),
    putAll(values, ttl) {
      if (options.putThrows) throw new Error('Argument too large');
      stats.ttl = ttl;
      Object.entries(values).forEach(([key, value]) => {
        const bytes = Buffer.byteLength(value);
        assert.ok(bytes <= 100000, `${key} is ${bytes} bytes: over CacheService's limit`);
        stats.largest = Math.max(stats.largest, bytes);
        store.set(key, value);
        stats.puts++;
      });
    },
  };
  const context = vm.createContext({
    Logger: { log() {} },
    CacheService: { getUserCache() { if (options.cacheThrows) throw new Error('no cache'); return cache; } },
    UrlFetchApp: {
      fetch(url) {
        assert.equal(url, 'https://www.sefaria.org/api/index/titles/');
        stats.fetches++;
        if (options.offline) throw new Error('offline');
        return { getContentText: () => JSON.stringify({ books: TITLES }) };
      },
    },
  });
  for (const name of ['linker-prefilter.gs', 'sefaria-fetch.gs']) {
    vm.runInContext(fs.readFileSync(path.join(SERVER, name), 'utf8'), context, { filename: name });
  }
  return { context, store, stats };
}

test('the catalogue is fetched once, stored in parts, and read back whole', () => {
  const { context, store, stats } = load();
  assert.ok(JSON.stringify(TITLES).length > 2500000, 'the fixture is the size of the real list');
  const first = context.returnTitles();
  assert.equal(first.length, TITLES.length);
  assert.equal(stats.fetches, 1);
  assert.ok(stats.puts > 25, 'more than one value: ' + stats.puts);
  assert.ok(stats.largest <= 90000);
  assert.equal(stats.ttl, 21600);

  const second = context.returnTitles();
  assert.equal(stats.fetches, 1, 'the second call downloads nothing');
  assert.deepEqual(Array.from(second), TITLES);

  // One part evicted: a miss, never a shorter or broken list.
  store.delete('sefaria_titles_v2:3');
  assert.deepEqual(Array.from(context.returnTitles()), TITLES);
  assert.equal(stats.fetches, 2);
  assert.ok(store.has('sefaria_titles_v2:3'), 'and it is stored again');
});

test('a cache that cannot be read or written changes nothing but the download', () => {
  for (const options of [{ cacheThrows: true }, { putThrows: true }]) {
    const { context, stats } = load(options);
    assert.equal(context.returnTitles().length, TITLES.length);
    assert.equal(context.returnTitles().length, TITLES.length);
    assert.equal(stats.fetches, 2);
  }
  // The sidebar's failure handler still hears about an unreachable Sefaria.
  assert.throws(() => load({ offline: true }).context.returnTitles(), /offline/);
});

test('Link Texts reads the titles’ first words from one small value', () => {
  const { context, store, stats } = load();
  const tokens = Array.from(context.getLinkerTitleTokensCached_());
  assert.deepEqual(tokens.sort(), ['commentary', 'mishneh', 'ספר']);
  assert.equal(stats.fetches, 1);
  assert.ok(Buffer.byteLength(store.get('sefaria_title_tokens_v1:0')) < 100000);
  // The catalogue's parts gone, the words still answer: nothing is downloaded.
  Array.from(store.keys()).filter((key) => key.startsWith('sefaria_titles_v2')).forEach((key) => store.delete(key));
  assert.deepEqual(Array.from(context.getLinkerTitleTokensCached_()).sort(), tokens);
  assert.equal(stats.fetches, 1);
  // The pre-filter builds the same index from the words as from the titles.
  assert.deepEqual(Object.keys(context.buildLinkerTitleIndex_(tokens)).sort(), Object.keys(context.buildLinkerTitleIndex_(TITLES)).sort());
  const text = 'Notes.\nSee Mishneh Torah on this.\nNothing here.';
  assert.deepEqual(JSON.parse(JSON.stringify(context.buildLinkerScanPayload_(text, tokens))), JSON.parse(JSON.stringify(context.buildLinkerScanPayload_(text, TITLES))));
  // Sefaria unreachable and nothing cached: no titles, and no exception.
  assert.deepEqual(Array.from(load({ offline: true }).context.getLinkerTitleTokensCached_()), []);
});

test('parts never exceed the limit in bytes or split a surrogate pair', () => {
  const { context } = load();
  const text = 'א'.repeat(50000) + '😀'.repeat(40000) + 'a'.repeat(100001);
  const chunks = Array.from(context.splitForCache_(text));
  assert.equal(chunks.join(''), text);
  chunks.forEach((chunk) => {
    assert.ok(Buffer.byteLength(chunk) <= 90000 + 3);
    assert.ok(!/^[\uDC00-\uDFFF]/.test(chunk) && !/[\uD800-\uDBFF]$/.test(chunk));
  });
  assert.deepEqual(Array.from(context.splitForCache_('')), []);
});
