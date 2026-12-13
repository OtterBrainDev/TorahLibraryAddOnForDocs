// Contents below the book, and the whole section (docs/contents-navigation-plan.md,
// step 1): a part above the section (Tosafot on Berakhot 2a, Rashi on Genesis 1)
// lists its parts in the sidebar, from Sefaria's shape data, and is fetched
// elsewhere as its whole range; above the size limit only with a tick, above
// the ceiling never. Fixtures are Sefaria's own answers (see their _note).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const plain = (value) => JSON.parse(JSON.stringify(value));
const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'sefaria-section-contents.json'), 'utf8'));
const AMUD = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'sefaria-v3-tosafot-amud.json'), 'utf8'));

function response(status, payload) {
  return { getResponseCode: () => status, getContentText: () => typeof payload === 'string' ? payload : JSON.stringify(payload) };
}

// Sefaria as captured; `shape` overrides a book's shape (null: not found).
function sefaria(shape = {}) {
  return (url) => {
    const { pathname } = new URL(url);
    const route = ['/api/ref/', '/api/shape/', '/api/v3/texts/', '/api/texts/versions/'].find((prefix) => pathname.startsWith(prefix));
    const name = route ? decodeURIComponent(pathname.slice(route.length)) : '';
    if (route === '/api/texts/versions/') return response(200, AMUD.available_versions);
    if (pathname.startsWith('/api/ref/')) return FIXTURE.ref[name] ? response(200, FIXTURE.ref[name]) : response(404, { error: 'unknown' });
    if (pathname.startsWith('/api/shape/')) {
      const value = Object.hasOwn(shape, name) ? shape[name] : FIXTURE.shape[name];
      return value ? response(200, value) : response(404, { error: 'unknown' });
    }
    if (pathname.startsWith('/api/v3/texts/')) return response(200, Object.assign(plain(AMUD), { ref: name }));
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
    'apps-script/server/linker-prefilter.gs', 'apps-script/server/document-actions.gs',
  ]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  }
  const texts = () => calls.filter((url) => url.includes('/api/v3/texts/')).map((url) => decodeURIComponent(new URL(url).pathname.slice(14)));
  return { ctx: context, calls, texts };
}

// Tosafot on Berakhot's shape with 2a's lines holding `perLine` comments each.
function inflatedTosafot(perLine) {
  const shape = plain(FIXTURE.shape['Tosafot on Berakhot']);
  const root = Array.isArray(shape) ? shape[0] : shape;
  root.chapters[2] = root.chapters[2].map(() => perLine);
  return { 'Tosafot on Berakhot': shape };
}

test('an amud of Tosafot lists its lines with comments, after the whole amud, without fetching text', () => {
  const { ctx, texts } = load();
  const toc = plain(ctx.findReferenceForSidebar('Tosafot on Berakhot 2a', { browseBook: true }, null));
  assert.equal(toc.ref, 'Tosafot on Berakhot 2a');
  assert.equal(toc.contentsOf, 'section');
  assert.equal(toc.parentRef, 'Tosafot on Berakhot');
  assert.deepEqual(toc.segmentNoun, ['comment', 'comments']);
  assert.deepEqual(toc.bookContents.map((entry) => [entry.label, entry.segments, entry.ref]), [
    ['Whole amud', 5, 'Tosafot on Berakhot 2a:1-13'],
    ['Line 1', 1, 'Tosafot on Berakhot 2a:1'],
    ['Line 7', 1, 'Tosafot on Berakhot 2a:7'],
    ['Line 10', 2, 'Tosafot on Berakhot 2a:10'],
    ['Line 13', 1, 'Tosafot on Berakhot 2a:13'],
  ]);
  const whole = toc.bookContents[0];
  assert.equal(whole.whole, true);
  assert.equal(whole.size, 'ok');
  assert.equal(whole.of, 'Tosafot on Berakhot 2a');
  assert.deepEqual(whole.childNoun, ['line', 'lines']);
  assert.deepEqual(texts(), []);
});

test('a chapter of Rashi lists its verses, the whole chapter first', () => {
  const { ctx } = load();
  const toc = plain(ctx.findReferenceForSidebar('Rashi on Genesis 1', { browseBook: true }, null));
  const shape = FIXTURE.shape['Rashi on Genesis'];
  const verses = (Array.isArray(shape) ? shape[0] : shape).chapters[0];
  assert.deepEqual(toc.bookContents[0].label, 'Whole chapter');
  assert.equal(toc.bookContents[0].ref, 'Rashi on Genesis 1:1-31');
  assert.equal(toc.bookContents[0].segments, 55);
  assert.equal(toc.bookContents.length, 1 + verses.filter(Boolean).length, 'a verse with no comment is left out');
  assert.deepEqual(toc.bookContents.slice(1, 3).map((entry) => entry.label), ['Verse 1', 'Verse 2']);
  assert.ok(!toc.bookContents.some((entry) => entry.label === 'Verse 3'));
});

test('elsewhere the part is fetched as its whole range, with its size', () => {
  const { ctx, texts } = load();
  const data = plain(ctx.findReference('Tosafot on Berakhot 2a'));
  assert.deepEqual(texts(), ['Tosafot on Berakhot 2a:1-13'], 'the lines with text: line 14 has none');
  assert.equal(data.ref, 'Tosafot on Berakhot 2a:1-13');
  assert.equal(data.wholeSection.of, 'Tosafot on Berakhot 2a');
  assert.equal(data.wholeSection.segments, 5);
  assert.ok(data.wholeSection.characters > 1000);
  assert.equal(data.wholeSection.size, 'ok');
  // A book is still its first section, and a section is fetched as asked.
  assert.equal(load().ctx.findReference('Tosafot on Berakhot').ref, 'Tosafot on Berakhot 2a:1');
});

test('above the limit the whole entry is long; above the ceiling it is never fetched whole', () => {
  const long = load(sefaria(inflatedTosafot(20)));
  const toc = plain(long.ctx.findReferenceForSidebar('Tosafot on Berakhot 2a', { browseBook: true }, null));
  assert.equal(toc.bookContents[0].segments, 280);
  assert.equal(toc.bookContents[0].size, 'long');
  assert.equal(long.ctx.findReference('Tosafot on Berakhot 2a').wholeSection.size, 'long');

  const tooLong = load(sefaria(inflatedTosafot(50)));
  assert.equal(tooLong.ctx.findReferenceForSidebar('Tosafot on Berakhot 2a', { browseBook: true }, null).bookContents[0].size, 'tooLong');
  const data = plain(tooLong.ctx.findReference('Tosafot on Berakhot 2a'));
  assert.deepEqual(tooLong.texts(), [], 'nothing above the ceiling is requested');
  assert.equal(data.wholeSection.size, 'tooLong');
  assert.deepEqual(data.he, []);
  assert.match(data.wholeSection.message, /^Tosafot on Berakhot 2a is 700 comments, too long to insert at once\.$/);
  assert.equal(data.wholeSection.action, 'Open it in the sidebar to choose lines.');
});

test('a shape that is missing or does not match the ref opens the first part, and says so', () => {
  const short = inflatedTosafot(1);
  const root = Array.isArray(short['Tosafot on Berakhot']) ? short['Tosafot on Berakhot'][0] : short['Tosafot on Berakhot'];
  root.chapters[2] = root.chapters[2].slice(0, 13);
  const notice = 'Sefaria’s contents for Tosafot on Berakhot 2a couldn’t be read, so only its first part, Tosafot on Berakhot 2a:1, was opened.';
  for (const shape of [short, { 'Tosafot on Berakhot': null }]) {
    const browse = load(sefaria(shape));
    const opened = browse.ctx.findReferenceForSidebar('Tosafot on Berakhot 2a', { browseBook: true }, null);
    assert.equal(opened.ref, 'Tosafot on Berakhot 2a:1');
    assert.equal(opened.contentsNotice, notice);
    const fetched = load(sefaria(shape)).ctx.findReference('Tosafot on Berakhot 2a');
    assert.equal(fetched.ref, 'Tosafot on Berakhot 2a:1');
    assert.equal(fetched.contentsNotice, notice);
    assert.equal(fetched.wholeSection, undefined);
  }
});

test('a batch reads a part from its first section and keeps the part as the ref found', () => {
  const { ctx } = load();
  const [plan] = plain(ctx.resolveSefariaRefPlansBatch_(['Rashi on Genesis 1'], (requests) => ctx.UrlFetchApp.fetchAll(requests)));
  assert.equal(plan.textRef, 'Rashi on Genesis 1:1');
  assert.equal(plan.wholeOf, 'Rashi on Genesis 1');
});

test('Link Texts is told which sources are too long to insert without asking, by comments and by characters', () => {
  const shapes = inflatedTosafot(20);
  const base = sefaria(shapes);
  // Rashi on Genesis 1 has 55 comments, here with 70,000 letters of text.
  const fetchImpl = (url) => {
    if (!decodeURIComponent(url).includes('/api/v3/texts/Rashi on Genesis 1:1-31')) return base(url);
    const payload = Object.assign(plain(AMUD), { ref: 'Rashi on Genesis 1:1-31', indexTitle: 'Rashi on Genesis' });
    payload.versions[0].text = [['א'.repeat(70000)]];
    payload.versions[1].text = [['']];
    return response(200, payload);
  };
  const { ctx, texts } = load(fetchImpl);
  const sizes = plain(ctx.getLinkedSourceSizes(['Tosafot on Berakhot 2a', 'Rashi on Genesis 1', 'Rashi on Genesis 1:1', 'Unknown 1']));
  assert.deepEqual(Object.keys(sizes).sort(), ['Rashi on Genesis 1', 'Tosafot on Berakhot 2a']);
  assert.deepEqual(sizes['Tosafot on Berakhot 2a'], {
    size: 'long', segments: 280,
    message: 'Tosafot on Berakhot 2a is 280 comments, about 18,000 characters. Inserting it all can take a minute and makes a long passage.',
    action: 'Tick to insert it all.',
    confirmLabel: 'Insert all 280 comments',
  });
  assert.equal(sizes['Rashi on Genesis 1'].message,
    'Rashi on Genesis 1 is 55 comments, about 70,000 characters. Inserting it all can take a minute and makes a long passage.');
  // Only the parts are fetched, to count them; a section never is.
  assert.deepEqual(texts().sort(), ['Rashi on Genesis 1:1-31', 'Tosafot on Berakhot 2a:1-14'], 'every line has comments here');

  // A part over the ceiling is not fetched to count it.
  const ceiling = load(sefaria(inflatedTosafot(50)));
  assert.equal(ceiling.ctx.getLinkedSourceSizes(['Tosafot on Berakhot 2a'])['Tosafot on Berakhot 2a'].size, 'tooLong');
  assert.deepEqual(ceiling.texts(), []);
});

test('the sidebar describes a long part in the server’s words, with its own way to act', () => {
  // formatWholeSectionCount is shared with the Library window (shared/contents/js).
  const html = fs.readFileSync(path.join(ROOT, 'apps-script/sidebar/js/search-controller.html'), 'utf8') +
    fs.readFileSync(path.join(ROOT, 'apps-script/shared/contents/js.html'), 'utf8');
  const sidebar = {};
  vm.createContext(sidebar);
  for (const name of ['formatWholeSectionCount', 'longSectionMessage', 'wholeSectionSize', 'countWholeSectionCharacters']) {
    vm.runInContext(html.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n}\\n'))[0], sidebar);
  }
  const { ctx } = load();
  const base = { of: 'Rashi on Genesis 1', noun: ['comment', 'comments'], childNoun: ['verse', 'verses'] };
  for (const info of [
    { ...base, segments: 260, characters: 74612, size: 'long' },
    { ...base, segments: 1, characters: null, size: 'long' },
    { ...base, segments: 1234, characters: 300000, size: 'tooLong' },
  ]) {
    const server = ctx.longSectionMessage_(info);
    const own = sidebar.longSectionMessage(info);
    assert.equal(own.message, server.message);
    assert.equal(own.confirmLabel, server.confirmLabel);
  }
  assert.equal(sidebar.longSectionMessage({ ...base, segments: 260, characters: 74612, size: 'long' }).message,
    'Rashi on Genesis 1 is 260 comments, about 75,000 characters. Inserting it all can take a minute and makes a long passage.');
  assert.equal(sidebar.longSectionMessage({ ...base, segments: 260, size: 'long' }).action, 'Choose verses from its contents, or tick to insert it all.');
  assert.equal(sidebar.longSectionMessage({ ...base, segments: 900, size: 'tooLong' }).action, 'Choose verses below.');
  assert.equal(sidebar.longSectionMessage({ ...base, segments: 1, size: 'long' }).confirmLabel, 'Insert all 1 comment');
  const limits = plain(ctx.WHOLE_SECTION_LIMITS_);
  for (const [segments, characters] of [[150, 60000], [151, 0], [10, 60001], [601, 0], [10, 250001]]) {
    assert.equal(sidebar.wholeSectionSize(segments, characters, limits), ctx.wholeSectionSize_(segments, characters));
  }
  const fetched = plain(ctx.findReference('Tosafot on Berakhot 2a'));
  assert.equal(sidebar.countWholeSectionCharacters(fetched), fetched.wholeSection.characters);
});
