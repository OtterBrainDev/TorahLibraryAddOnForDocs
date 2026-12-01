// Pins a translation's writing direction: it is the edition's, as Sefaria
// states it (`direction` on each v3 version), not every translation
// left-to-right. Sefaria's Yiddish, Persian and Judeo-Italian editions are
// right-to-left and its Latin-script Ladino edition left-to-right, so the
// language alone cannot decide. A payload that doesn't say is read from its
// first letter. The translation's title (the Latin reference) stays
// left-to-right; the Hebrew stays right-to-left.
//
// Loaded with vm.createContext; .gs is not a Node module format.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const fixture = (name) => JSON.parse(read('test/tests/fixtures/sefaria-v3-' + name + '.json'));
const HE_TITLE = 'Miqra according to the Masorah';

function loadPure() {
  const context = { console, Logger: { log() {} } };
  vm.createContext(context);
  for (const file of ['apps-script/server/source-text.gs', 'apps-script/server/sefaria-fetch.gs']) {
    vm.runInContext(read(file), context, { filename: file });
  }
  return context;
}

function normalized(name, role) {
  const ctx = loadPure();
  const raw = fixture(name);
  const edition = raw.versions.find(role);
  return { ctx, data: ctx.normalizeSefariaV3TextResponse_(raw, { en: edition.versionTitle, he: HE_TITLE }) };
}

test('Sefaria\'s own direction decides: its Yiddish edition is right-to-left, French left-to-right', () => {
  const yiddish = normalized('yiddish', (v) => v.actualLanguage === 'yi');
  assert.equal(yiddish.data.translationVersion.direction, 'rtl', 'the captured payload states it');
  assert.equal(yiddish.ctx.sourceTranslationDirection_(yiddish.data), 'rtl');

  const french = normalized('french', (v) => v.actualLanguage === 'fr');
  assert.equal(french.ctx.sourceTranslationDirection_(french.data), 'ltr');

  const english = normalized('genesis', (v) => v.actualLanguage === 'en');
  assert.equal(english.ctx.sourceTranslationDirection_(english.data), 'ltr');
});

test('the stated direction wins over the script: a Latin-script Ladino edition stays left-to-right', () => {
  const ctx = loadPure();
  const ladino = { versionTitle: 'Ladino', text: ['En el prinsipio'],
    translationVersion: { versionTitle: 'Ladino', actualLanguage: 'lad', direction: 'ltr' } };
  assert.equal(ctx.sourceTranslationDirection_(ladino), 'ltr');
  const stated = { versionTitle: 'X', text: ['In the beginning'],
    translationVersion: { versionTitle: 'X', direction: 'rtl' } };
  assert.equal(ctx.sourceTranslationDirection_(stated), 'rtl', 'Sefaria\'s word, not the letters');
});

test('the catalog entry is read when the selected edition\'s metadata is missing, never the Hebrew one sharing its title', () => {
  const ctx = loadPure();
  const shared = 'Rashi on Genesis, trans. Rosenbaum';
  const data = { versionTitle: shared, text: ['In the beginning'], versions: [
    { versionTitle: shared, language: 'he', actualLanguage: 'he', direction: 'rtl' },
    { versionTitle: shared, language: 'en', actualLanguage: 'en', direction: 'ltr' },
  ] };
  assert.equal(ctx.sourceTranslationDirection_(data), 'ltr');
  // Yiddish is stored under "he" but its actualLanguage is "yi".
  const yiddish = { versionTitle: 'Yehoyesh', text: ['x'], versions: [
    { versionTitle: 'Yehoyesh', language: 'he', actualLanguage: 'yi', direction: 'rtl' },
  ] };
  assert.equal(ctx.sourceTranslationDirection_(yiddish), 'rtl');
});

test('without a stated direction, the first letter decides (markup and entities skipped)', () => {
  const ctx = loadPure();
  const dir = (text) => ctx.sourceTranslationDirection_({ versionTitle: 'Unknown', text });
  assert.equal(dir(['<b>(1)</b> &nbsp;אין דער אנהייב']), 'rtl', 'Yiddish');
  assert.equal(dir([['', 'في البدء خلق الله']]), 'rtl', 'Arabic, nested');
  assert.equal(dir(['<i>1.</i> In the beginning']), 'ltr');
  assert.equal(dir([]), 'ltr', 'nothing to read');
  assert.equal(ctx.sourceTranslationDirection_(null), 'ltr');
});

// ---- insertion ----------------------------------------------------------

function fakeParagraph(initial) {
  const p = { text: initial || '', ltr: undefined };
  const textApi = {
    editAsText() { return textApi; },
    getText() { return p.text; },
    insertText(offset, t) { p.text = p.text.slice(0, offset) + t + p.text.slice(offset); return textApi; },
    setBold() { return textApi; },
    setItalic() { return textApi; },
    setLinkUrl() { return textApi; },
  };
  const para = {
    editAsText() { return textApi; },
    asParagraph() { return para; },
    setText(t) { p.text = t; return para; },
    setAttributes() { return para; },
    setLeftToRight(value) { p.ltr = value; return para; },
    _state: p,
  };
  return para;
}

// Enough of a Docs table for the side-by-side layouts.
function fakeTable(cells) {
  const rows = cells.map((row) => row.map(() => {
    const cell = { paragraphs: [fakeParagraph()] };
    cell.setText = () => { cell.paragraphs = [fakeParagraph()]; return cell; };
    cell.insertParagraph = (i, t) => { const p = fakeParagraph(t); cell.paragraphs.splice(i, 0, p); return p; };
    cell.getNumChildren = () => cell.paragraphs.length;
    cell.getChild = (i) => Object.assign(cell.paragraphs[i], {
      removeFromParent: () => cell.paragraphs.splice(i, 1),
    });
    return cell;
  }));
  return {
    rows,
    setAttributes() {},
    getCell: (r, c) => rows[r][c],
    getNumRows: () => rows.length,
    getRow: (r) => ({ getNumCells: () => rows[r].length, getCell: (c) => rows[r][c] }),
  };
}

function loadInsertion(resolved) {
  const children = [];
  const body = {
    getNumChildren() { return children.length; },
    getChild(i) { return children[i]; },
    insertParagraph(i, text) { const p = fakeParagraph(text); children.splice(i, 0, p); return p; },
    insertTable(i, cells) { table = fakeTable(cells); return table; },
  };
  let table = null;
  const context = {
    console,
    Logger: { log() {} },
    DocumentApp: {
      Attribute: new Proxy({}, { get: (_, k) => String(k) }),
      getActiveDocument() { return { getBody: () => body, getCursor: () => null, getSelection: () => null }; },
    },
    PropertiesService: { getUserProperties() { return { getProperty() { return null; } }; } },
    findReference(ref, versions) { return resolved && resolved[versions.en] ? JSON.parse(JSON.stringify(resolved[versions.en])) : null; },
    getPreferences() { return {}; },
    getTypographySettings() { return { roles: {} }; },
    formatDataForPesukim(d) { return d; },
    getEnglishAttributionLines() { return []; },
    getHebrewAttributionLines_() { return []; },
    applyTitleTypography() {},
    applyRoleTypography_() {},
  };
  vm.createContext(context);
  // text-processing.gs for the "Line by line" pairing (buildAlignedLinePairs_).
  for (const file of ['apps-script/gematriya.gs', 'apps-script/server/source-text.gs', 'apps-script/server/text-processing.gs',
    'apps-script/server/utils.gs', 'apps-script/server/insertion-target.gs', 'apps-script/server/insertion-content.gs', 'apps-script/server/insertion.gs']) {
    vm.runInContext(read(file), context, { filename: file });
  }
  context.formatDataForPesukim = (d) => d;
  // [text, ltr] for every paragraph, in document order.
  // Line numbers ("(א) ", "(1) ") are left out: only the direction is at issue.
  const unnumbered = (text) => text.replace(/^\(\S+\) /, '');
  return {
    ctx: context,
    paragraphs: () => children.map((c) => [unnumbered(c._state.text), c._state.ltr]),
    // Each cell's paragraphs as [text, ltr], row by row.
    cells: () => JSON.parse(JSON.stringify(
      table.rows.map((row) => row.map((cell) => cell.paragraphs.map((p) => [unnumbered(p._state.text), p._state.ltr]))))),
  };
}

const yiddishData = () => ({
  ref: 'Genesis 1:1', heRef: 'בראשית א:א', versionTitle: 'Yehoyesh', he: ['בְּרֵאשִׁית'], text: ['אין אנהייב'],
  translationVersion: { versionTitle: 'Yehoyesh', actualLanguage: 'yi', direction: 'rtl' },
});

test('a Yiddish translation is written right-to-left under a left-to-right title', () => {
  const { ctx, paragraphs } = loadInsertion();
  ctx.insertReference(yiddishData(), { singleLanguage: 'en' });
  assert.deepEqual(paragraphs(), [['Genesis 1:1', true], ['אין אנהייב', false]]);
});

test('Stacked: the Hebrew and the Yiddish both right-to-left, the titles as before', () => {
  const { ctx, paragraphs } = loadInsertion();
  ctx.insertReference(yiddishData(), { bilingualLayout: 'he-top' });
  assert.deepEqual(paragraphs(), [
    ['בראשית א:א', false], ['בְּרֵאשִׁית', false], ['Genesis 1:1', true], ['אין אנהייב', false],
  ]);
  const english = loadInsertion();
  english.ctx.insertReference(Object.assign(yiddishData(), { text: ['In the beginning'], versionTitle: 'JPS',
    translationVersion: { versionTitle: 'JPS', direction: 'ltr' } }), { bilingualLayout: 'he-top' });
  assert.deepEqual(english.paragraphs()[3], ['In the beginning', true], 'English stays left-to-right');
});

test('Stacked "Line by line": each Yiddish line right-to-left', () => {
  const { ctx, paragraphs } = loadInsertion();
  const data = Object.assign(yiddishData(), { he: ['א', 'ב'], text: ['אַ', 'בּ'] });
  ctx.insertReference(data, { bilingualLayout: 'he-top', alignedRows: true });
  assert.deepEqual(paragraphs().slice(2), [['א', false], ['אַ', false], ['ב', false], ['בּ', false]]);
});

test('several translations: each block, and each line, runs as its own edition does', () => {
  const resolved = {
    Yehoyesh: yiddishData(),
    JPS: Object.assign(yiddishData(), { versionTitle: 'JPS', text: ['In the beginning'],
      translationVersion: { versionTitle: 'JPS', direction: 'ltr' } }),
  };
  const blocks = loadInsertion(resolved);
  blocks.ctx.insertReferenceVersions('Genesis 1:1', { versionTitles: ['Yehoyesh', 'JPS'], singleLanguage: 'en' });
  assert.deepEqual(blocks.paragraphs(), [
    ['Genesis 1:1 (Yehoyesh)', true], ['אין אנהייב', false], ['', true],
    ['Genesis 1:1 (JPS)', true], ['In the beginning', true], ['', true],
  ]);

  const lines = loadInsertion(resolved);
  lines.ctx.insertReferenceVersions('Genesis 1:1', {
    versionTitles: ['Yehoyesh', 'JPS'], bilingualLayout: 'he-top', alignedRows: true,
  });
  const body = lines.paragraphs().filter(([text]) => ['בְּרֵאשִׁית', 'אין אנהייב', 'In the beginning'].includes(text));
  assert.deepEqual(body, [['בְּרֵאשִׁית', false], ['אין אנהייב', false], ['In the beginning', true]]);
});

test('side by side, with and without "Line by line": the Yiddish cells right-to-left, its title cell not', () => {
  for (const alignedRows of [false, true]) {
    const { ctx, cells } = loadInsertion();
    const data = Object.assign(yiddishData(), { he: ['א', 'ב'], text: ['אַ', 'בּ'] });
    ctx.insertReference(data, { bilingualLayout: 'he-right', alignedRows });
    // he-right: the translation column on the left, the Hebrew on the right.
    const [titles, ...rows] = cells();
    assert.deepEqual(titles, [[['Genesis 1:1', true]], [['בראשית א:א', false]]], 'alignedRows ' + alignedRows);
    assert.ok(rows.length, 'alignedRows ' + alignedRows);
    rows.forEach(([translation, hebrew]) => {
      assert.ok(translation.length && translation.every(([, ltr]) => ltr === false), JSON.stringify(translation));
      assert.ok(hebrew.every(([, ltr]) => ltr === false), JSON.stringify(hebrew));
    });
  }
});
