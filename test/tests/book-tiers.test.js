// Tiers for books with named parts (docs/contents-navigation-plan.md, step 2):
// Siddur Ashkenaz shows its parts, Weekday shows Shacharit, Minchah and
// Maariv, and so on down to Modeh Ani, with the tiers above as a path. The
// tiers come from the book's index schema, paired by position with its shape
// data; when they don't pair, the flat list stays. Fixtures are Sefaria's own
// answers, trimmed (see their _note).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const plain = (value) => JSON.parse(JSON.stringify(value));
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'sefaria-book-tiers.json'), 'utf8'));
const AMUD = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'sefaria-v3-tosafot-amud.json'), 'utf8'));
const SIDDUR = 'Siddur Ashkenaz';
const PREP = 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers';

function response(status, payload) {
  return { getResponseCode: () => status, getContentText: () => typeof payload === 'string' ? payload : JSON.stringify(payload) };
}

const ROUTES = { '/api/ref/': 'ref', '/api/v2/raw/index/': 'index', '/api/shape/': 'shape' };

// Sefaria as captured; `override` replaces an index or shape answer (null: not found).
function sefaria(override = {}) {
  return (url) => {
    const { pathname } = new URL(url);
    const prefix = Object.keys(ROUTES).find((route) => pathname.startsWith(route));
    if (prefix) {
      const kind = ROUTES[prefix];
      const name = decodeURIComponent(pathname.slice(prefix.length));
      const value = override[kind] && Object.hasOwn(override[kind], name) ? override[kind][name] : FIXTURE[kind][name];
      return value ? response(200, value) : response(404, { error: 'unknown' });
    }
    if (pathname.startsWith('/api/v3/texts/')) {
      // Any edition's text will do: these tests are about which ref is fetched.
      const ref = decodeURIComponent(pathname.slice(14));
      const book = ref.split(',')[0];
      return response(200, Object.assign(plain(AMUD), { ref, sectionRef: ref, indexTitle: book, book, isComplex: true }));
    }
    if (pathname.startsWith('/api/texts/versions/')) return response(200, AMUD.available_versions);
    throw new Error('Unexpected Sefaria route ' + pathname);
  };
}

function load(fetchImpl = sefaria()) {
  const calls = [];
  const cache = {};
  const context = {
    console,
    Logger: { log() {} },
    Utilities: {
      DigestAlgorithm: { MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (algorithm, value) => Array.from(crypto.createHash(algorithm).update(value).digest()),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url'),
      sleep() {},
    },
    UrlFetchApp: {
      fetch(url) { calls.push(url); return fetchImpl(url); },
      fetchAll(requests) { return requests.map((request) => { calls.push(request.url); return fetchImpl(request.url); }); },
    },
    PropertiesService: { getUserProperties: () => ({ getProperties: () => ({}), getProperty: () => null }) },
    CacheService: { getUserCache: () => ({ get: (key) => cache[key] || null, put: (key, value) => { cache[key] = value; } }) },
    expandCitationAbbreviations_: () => [],
  };
  vm.createContext(context);
  for (const file of [
    'apps-script/server/preferences.gs', 'apps-script/server/source-text.gs', 'apps-script/server/text-processing.gs',
    'apps-script/gematriya.gs', 'apps-script/server/sefaria-fetch.gs', 'apps-script/transliteration.gs',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  }
  const requests = (prefix) => calls.map((url) => new URL(url).pathname).filter((p) => p.startsWith(prefix))
    .map((p) => decodeURIComponent(p.slice(prefix.length)));
  return { ctx: context, calls, requests };
}

const browse = (ctx, ref) => plain(ctx.findReferenceForSidebar(ref, { browseBook: true }, null));
const rows = (toc) => toc.bookContents.map((entry) => [entry.label, entry.ref, entry.tier ? entry.count : null]);

test('Siddur Ashkenaz shows its parts: one request each for its Ref, index and shape, and no text', () => {
  const { ctx, requests } = load();
  const toc = browse(ctx, SIDDUR);
  assert.equal(toc.contentsOf, 'tier');
  assert.equal(toc.ref, SIDDUR);
  assert.equal(toc.title, SIDDUR);
  assert.deepEqual(toc.path, []);
  assert.deepEqual(rows(toc), [['Weekday', 'Siddur Ashkenaz, Weekday', 3]]);
  assert.deepEqual(toc.bookContents[0].noun, ['part', 'parts']);
  assert.ok(toc.bookContents[0].heLabel, 'the Hebrew name travels with the entry');
  assert.deepEqual(requests('/api/v2/raw/index/'), [SIDDUR]);
  assert.deepEqual(requests('/api/shape/'), [SIDDUR]);
  assert.deepEqual(requests('/api/v3/texts/'), []);
});

test('Weekday shows Shacharit, Minchah and Maariv, with the book above it as a path', () => {
  const { ctx } = load();
  const toc = browse(ctx, 'Siddur Ashkenaz, Weekday');
  assert.equal(toc.contentsOf, 'tier');
  assert.equal(toc.title, 'Weekday');
  assert.equal(toc.parentRef, SIDDUR);
  assert.deepEqual(toc.path, [{ ref: SIDDUR, label: SIDDUR }]);
  assert.deepEqual(rows(toc), [
    ['Shacharit', 'Siddur Ashkenaz, Weekday, Shacharit', 8],
    ['Minchah', 'Siddur Ashkenaz, Weekday, Minchah', 4],
    ['Maariv', 'Siddur Ashkenaz, Weekday, Maariv', 12],
  ]);
});

test('a heading typed or searched opens at its tier, its prayers as entries that open as text', () => {
  const { ctx, requests } = load();
  const toc = browse(ctx, PREP);
  assert.equal(toc.contentsOf, 'tier');
  assert.equal(toc.title, 'Preparatory Prayers');
  assert.deepEqual(toc.path.map((tier) => tier.label), [SIDDUR, 'Weekday', 'Shacharit']);
  assert.deepEqual(toc.path.map((tier) => tier.ref), [SIDDUR, 'Siddur Ashkenaz, Weekday', 'Siddur Ashkenaz, Weekday, Shacharit']);
  assert.equal(toc.bookContents.length, 16);
  assert.deepEqual(toc.bookContents[0], {
    ref: PREP + ', Modeh Ani', label: 'Modeh Ani', heLabel: toc.bookContents[0].heLabel,
  });
  assert.deepEqual(toc.bookContents.filter((entry) => entry.tier).map((entry) => [entry.label, entry.count]), [['Korbanot', 8]],
    'a prayer is text; only Korbanot, a heading of its own, is another tier');
  assert.deepEqual(requests('/api/v3/texts/'), []);

  // The tiers are cached with the book: the next tier asks Sefaria for its Ref only.
  const before = requests('/api/v2/raw/index/').length;
  browse(ctx, 'Siddur Ashkenaz, Weekday');
  assert.equal(requests('/api/v2/raw/index/').length, before);
  assert.equal(requests('/api/shape/').length, 1);
});

test('a prayer opens as text, not as contents', () => {
  const { ctx, requests } = load();
  const data = browse(ctx, PREP + ', Modeh Ani');
  assert.notEqual(data.contentsOf, 'tier');
  assert.ok(!data.bookContents);
  assert.equal(requests('/api/v3/texts/').length, 1);
});

test('Tanya: a part whose chapters are its default lists them inline, after its named parts', () => {
  const { ctx } = load();
  const book = browse(ctx, 'Tanya');
  assert.equal(book.contentsOf, 'tier');
  assert.deepEqual(book.bookContents.map((entry) => entry.label).slice(0, 2), ['Part I; Likkutei Amarim', 'Part II; Shaar HaYichud VehaEmunah']);
  assert.equal(book.bookContents[0].tier, true);
  assert.deepEqual(book.bookContents[2].noun, ['chapter', 'chapters']);

  const partOne = browse(ctx, 'Tanya, Part I; Likkutei Amarim');
  assert.equal(partOne.contentsOf, 'tier');
  const labels = partOne.bookContents.map((entry) => entry.label);
  assert.deepEqual(labels.slice(0, 4), ['Title Page', 'Approbation', "Compiler's Foreword", 'Chapter 1']);
  assert.equal(partOne.bookContents.find((entry) => entry.label === 'Chapter 1').ref, 'Tanya, Part I; Likkutei Amarim 1');
  assert.equal(partOne.bookContents.find((entry) => entry.label === 'Approbation').tier, true, 'a part with chapters is a tier of its own');

  const partThree = browse(ctx, 'Tanya, Part III; Iggeret HaTeshuvah');
  assert.equal(partThree.contentsOf, 'tier');
  assert.deepEqual(partThree.bookContents.slice(0, 2).map((entry) => [entry.label, entry.ref]), [
    ['Chapter 1', 'Tanya, Part III; Iggeret HaTeshuvah 1'],
    ['Chapter 2', 'Tanya, Part III; Iggeret HaTeshuvah 2'],
  ]);
});

for (const [name, override] of [
  ['an index Sefaria does not have', { index: { [SIDDUR]: null, Tanya: null } }],
  ['a shape that does not pair with the schema', {
    shape: {
      [SIDDUR]: (() => { const s = plain(FIXTURE.shape[SIDDUR]); (Array.isArray(s) ? s[0] : s).chapters[0].title = 'Other'; return s; })(),
      Tanya: (() => { const s = plain(FIXTURE.shape.Tanya); (Array.isArray(s) ? s[0] : s).chapters.pop(); return s; })(),
    },
  }],
]) {
  test(`with ${name}, the tiers are not trusted: the flat list stays and a part opens its first section, saying so`, () => {
    const { ctx, requests } = load(sefaria(override));
    const book = browse(ctx, SIDDUR);
    assert.notEqual(book.contentsOf, 'tier');
    assert.ok(book.bookContents.length > 16, 'the flat list of every prayer');
    assert.ok(book.bookContents.some((entry) => entry.ref === PREP + ', Netilat Yadayim'), 'each prayer by its full name');

    const part = browse(ctx, 'Tanya, Part III; Iggeret HaTeshuvah');
    assert.equal(part.ref, 'Tanya, Part III; Iggeret HaTeshuvah 1');
    assert.match(part.contentsNotice, /Tanya, Part III; Iggeret HaTeshuvah.*first part, Tanya, Part III; Iggeret HaTeshuvah 1/);
    assert.deepEqual(requests('/api/v3/texts/'), ['Tanya, Part III; Iggeret HaTeshuvah 1']);
  });
}

test('outside the sidebar a heading is never fetched as a tier', () => {
  const { ctx, requests } = load();
  const data = plain(ctx.findReference('Tanya, Part III; Iggeret HaTeshuvah'));
  assert.ok(!data.bookContents);
  assert.notEqual(data.contentsOf, 'tier');
  assert.deepEqual(requests('/api/v2/raw/index/'), []);
});
