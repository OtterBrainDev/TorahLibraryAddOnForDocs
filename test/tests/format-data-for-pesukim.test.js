const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadContext() {
  const context = {
    console,
    Logger: { log() {} },
    HtmlService: {},
    DocumentApp: {},
    UrlFetchApp: {},
    Utilities: {},
    PropertiesService: {
      getUserProperties() {
        return { getProperty() { return null; }, setProperty() {} };
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('apps-script/gematriya.gs', 'utf8'), context, { filename: 'gematriya.gs' });
  vm.runInContext(fs.readFileSync('apps-script/server/source-text.gs', 'utf8'), context);
  vm.runInContext(fs.readFileSync('apps-script/server/text-processing.gs', 'utf8'), context, { filename: 'text-processing.gs' });
  return context;
}

// `formatDataForPesukim` shapes `data.he` / `data.text` before they're passed
// into `insertRichTextFromHTML`. The rewrite branch appended `"\n"` between
// verses in BOTH the pesukim and non-pesukim branches, which turned
// non-line-marker mode into paragraph-break-per-verse display. The pre-rewrite
// behavior joined verses as prose when line markers were off.

test('pesukim=true: verses get numbered and newline-separated', () => {
  const ctx = loadContext();
  const input = {
    isSpanning: false,
    sections: [1, 1],
    he: ['verse-A', 'verse-B'],
    text: ['english-A', 'english-B'],
  };
  const out = ctx.formatDataForPesukim(input, true);
  assert.match(out.he, /^\(א\) verse-A\n\(ב\) verse-B\n$/);
  assert.match(out.text, /^\(1\) english-A\n\(2\) english-B\n$/);
  assert.equal(out.lineMarkersApplied, true);
});

test('pesukim=false: verses are joined as prose with a single space (no trailing newlines)', () => {
  const ctx = loadContext();
  const input = {
    isSpanning: false,
    sections: [1, 1],
    he: ['verse-A', 'verse-B', 'verse-C'],
    text: ['english-A', 'english-B', 'english-C'],
  };
  const out = ctx.formatDataForPesukim(input, false);
  assert.equal(out.he, 'verse-A verse-B verse-C');
  assert.equal(out.text, 'english-A english-B english-C');
  assert.equal(out.lineMarkersApplied, false);
  // Most important: no trailing newline. The rewrite had this wrong and
  // turned non-line-marker output into paragraph-break-per-verse in Google
  // Docs, because insertRichTextFromHTML converts `\n` to a paragraph break.
  assert.equal(/\n/.test(out.he), false, 'Hebrew output must not contain `\\n` when pesukim=false');
  assert.equal(/\n/.test(out.text), false, 'English output must not contain `\\n` when pesukim=false');
});

test('non-array `data.he` (single verse) passes through untouched in both modes', () => {
  const ctx = loadContext();
  const both = [true, false];
  for (const pesukim of both) {
    const out = ctx.formatDataForPesukim({
      isSpanning: false,
      sections: [1, 1],
      he: 'single-verse-he',
      text: 'single-verse-en',
    }, pesukim);
    assert.equal(out.he, 'single-verse-he', `pesukim=${pesukim} single-verse Hebrew passthrough`);
    assert.equal(out.text, 'single-verse-en', `pesukim=${pesukim} single-verse English passthrough`);
  }
});

// A range across a chapter boundary (Genesis 1:31-2:3) numbers from the first
// requested verse in BOTH languages, then restarts at 1. The two passes shared
// one counter that the Hebrew pass reset, so the English read (1), (1), (2), (3).
test('spanning range: each language numbers from the requested verse, then restarts per chapter', () => {
  const ctx = loadContext();
  const out = ctx.formatDataForPesukim({
    isSpanning: true,
    sections: [1, 31],
    sectionNames: ['Chapter', 'Verse'],
    heSectionNames: ['פרק', 'פסוק'],
    he: [['he-1-31'], ['he-2-1', 'he-2-2', 'he-2-3']],
    text: [['en-1-31'], ['en-2-1', 'en-2-2', 'en-2-3']],
  }, true);
  assert.equal(out.text, 'Chapter 1\n(31) en-1-31\nChapter 2\n(1) en-2-1\n(2) en-2-2\n(3) en-2-3\n');
  assert.equal(out.he, 'פרק א\n(לא) he-1-31\nפרק ב\n(א) he-2-1\n(ב) he-2-2\n(ג) he-2-3\n');
  assert.deepEqual(Array.from(out.lineMarkerNumbers), [31, 1, 2, 3]);
  assert.deepEqual(Array.from(out.sectionHeadingLines), ['פרק א', 'פרק ב', 'Chapter 1', 'Chapter 2']);
});

// With line numbers on, a range across chapters says where each chapter
// starts; the numbers alone restart at 1 with nothing to mark the break.
test('spanning range with line markers: a heading named by the text\'s own section names', () => {
  const ctx = loadContext();
  const out = ctx.formatDataForPesukim({
    isSpanning: true,
    sections: [5, 3],
    sectionNames: ['Mishnah', 'Halakhah'],
    heSectionNames: ['משנה', 'הלכה'],
    he: [['a'], [], ['c']],
    text: [['A'], [], ['C']],
  }, true);
  // An empty section gets no heading; the next one is still numbered by position.
  assert.equal(out.text, 'Mishnah 5\n(3) A\nMishnah 7\n(1) C\n');
  assert.equal(out.he, 'משנה ה\n(ג) a\nמשנה ז\n(א) c\n');
});

test('spanning Talmud range: headings name the daf and amud', () => {
  const ctx = loadContext();
  for (const start of [3, '2a']) {
    const out = ctx.formatDataForPesukim({
      isSpanning: true,
      sections: [start, 5],
      addressTypes: ['Talmud', 'Integer'],
      sectionNames: ['Daf', 'Line'],
      heSectionNames: ['דף', 'שורה'],
      he: [['a'], ['b'], ['c']],
      text: [['A'], ['B'], ['C']],
    }, true);
    assert.equal(out.text, 'Daf 2a\n(5) A\nDaf 2b\n(1) B\nDaf 3a\n(1) C\n', `start ${start}`);
    assert.equal(out.he, 'דף ב ע״א\n(ה) a\nדף ב ע״ב\n(א) b\nדף ג ע״א\n(א) c\n', `start ${start}`);
  }
});

test('depth-3 spanning range: the heading is the level above the last', () => {
  const ctx = loadContext();
  const out = ctx.formatDataForPesukim({
    isSpanning: true,
    sections: [1, 4, 2],
    sectionNames: ['Chapter', 'Verse', 'Comment'],
    heSectionNames: ['פרק', 'פסוק', 'דיבור המתחיל'],
    he: [['x'], ['y']],
    text: [['X'], ['Y']],
  }, true);
  assert.match(out.text, /^Verse 4\n.*\nVerse 5\n/);
});

// Texts v3 sends both ends of a range and the English section names only
// (heSectionNames is null). The metadata below is Sefaria's, from the live
// replies for these references; the texts are shortened.
test('commentary range: headed by the level Sefaria nests it by, not the chapter', () => {
  const ctx = loadContext();
  const rashi = ctx.formatDataForPesukim({
    isSpanning: true, textDepth: 3,
    sections: ['1', '1'], toSections: ['1', '31'],
    sectionNames: ['Chapter', 'Verse', 'Comment'], heSectionNames: null,
    addressTypes: ['Perek', 'Pasuk', 'Integer'],
    he: [['a', 'b'], ['c'], [], ['d']],
    text: [['A', 'B'], ['C'], [], ['D']],
  }, true);
  // It was "Chapter 1, Chapter 2, Chapter 4": they are verses.
  assert.equal(rashi.text, 'Verse 1\n(1) A\n(2) B\nVerse 2\n(1) C\nVerse 4\n(1) D\n');
  assert.equal(rashi.he, 'פסוק א\n(א) a\n(ב) b\nפסוק ב\n(א) c\nפסוק ד\n(א) d\n');

  const tosafot = ctx.formatDataForPesukim({
    isSpanning: true, textDepth: 3,
    sections: ['2a', '1'], toSections: ['2a', '13'],
    sectionNames: ['Daf', 'Line', 'Comment'], heSectionNames: null,
    addressTypes: ['Talmud', 'Integer', 'Integer'],
    he: [['a'], [], [], [], [], [], ['b'], [], [], ['c', 'd']],
    text: [['A'], [], [], [], [], [], ['B'], [], [], ['C', 'D']],
  }, true);
  // It was "Daf 2a, Daf 5a, Daf 6b": they are lines 1, 7 and 10 of 2a.
  assert.deepEqual(Array.from(tosafot.sectionHeadingLines),
    ['שורה א', 'שורה ז', 'שורה י', 'Line 1', 'Line 7', 'Line 10']);
});

test('a range across chapters of a commentary is headed by chapter', () => {
  const ctx = loadContext();
  const out = ctx.formatDataForPesukim({
    isSpanning: true, textDepth: 3,
    sections: ['1', '31'], toSections: ['2', '1'],
    sectionNames: ['Chapter', 'Verse', 'Comment'],
    he: [], text: [['A'], ['B']],
  }, true);
  assert.deepEqual(Array.from(out.sectionHeadingLines), ['Chapter 1', 'Chapter 2']);
});

test('Hebrew headings name the section in Hebrew without heSectionNames', () => {
  const ctx = loadContext();
  const out = ctx.formatDataForPesukim({
    isSpanning: true, textDepth: 2,
    sections: ['2a'], toSections: ['3b'],
    sectionNames: ['Daf', 'Line'], heSectionNames: null,
    addressTypes: ['Talmud', 'Integer'],
    he: [['a'], ['b']], text: [['A'], ['B']],
  }, true);
  // It was "פרק ב ע״א": every Hebrew heading said פרק.
  assert.equal(out.he, 'דף ב ע״א\n(א) a\nדף ב ע״ב\n(א) b\n');
  assert.equal(out.text, 'Daf 2a\n(1) A\nDaf 2b\n(1) B\n');
});

test('a section name with no known Hebrew is written in English, not as another name', () => {
  const ctx = loadContext();
  const out = ctx.formatDataForPesukim({
    isSpanning: true, sections: [4, 1], toSections: [5, 2],
    sectionNames: ['Responsum', 'Paragraph'],
    he: [['a'], ['b']], text: [['A'], ['B']],
  }, true);
  assert.equal(out.he, 'Responsum 4\n(א) a\nResponsum 5\n(א) b\n');
  // Sefaria's own Hebrew wins over the table.
  const given = ctx.formatDataForPesukim({
    isSpanning: true, sections: [4, 1], toSections: [5, 2],
    sectionNames: ['Responsum', 'Paragraph'], heSectionNames: ['תשובה', 'פסקה'],
    he: [['a'], ['b']], text: [['A'], ['B']],
  }, true);
  assert.equal(given.he, 'תשובה ד\n(א) a\nתשובה ה\n(א) b\n');
});

test('every Hebrew section name is Hebrew', () => {
  const ctx = loadContext();
  const table = ctx.HEBREW_SECTION_NAMES_ || vm.runInContext('HEBREW_SECTION_NAMES_', ctx);
  for (const [en, he] of Object.entries(table)) {
    assert.match(he, /^[\u05D0-\u05EA ]+$/, en);
  }
});

// A commentary's section is a verse; its comments are numbered from 1, or
// from the comment the passage starts at, never from the verse's number.
test('line numbers start at the first segment, not at the section', () => {
  const ctx = loadContext();
  const meta = { textDepth: 3, sectionNames: ['Chapter', 'Verse', 'Comment'] };
  // Rashi on Genesis 1:4 was numbered (4), (5).
  const verse = ctx.formatDataForPesukim(Object.assign({ sections: ['1', '4'], he: ['a', 'b'], text: ['A', 'B'] }, meta), true);
  assert.equal(verse.text, '(1) A\n(2) B\n');
  assert.deepEqual(Array.from(verse.lineMarkerNumbers), [1, 2]);
  // Rashi on Genesis 1:4:2-3 starts at its second comment.
  const comments = ctx.formatDataForPesukim(Object.assign({ sections: ['1', '4', '2'], he: ['b', 'c'], text: ['B', 'C'] }, meta), true);
  assert.equal(comments.he, '(ב) b\n(ג) c\n');
  // A Tanakh range is numbered from its first verse, as before.
  const tanakh = ctx.formatDataForPesukim({ textDepth: 2, sections: ['1', '3'], he: ['a'], text: ['A'] }, true);
  assert.equal(tanakh.text, '(3) A\n');
  // Line by line numbers the same way.
  const rows = ctx.buildAlignedLinePairs_(Object.assign({ sections: ['1', '4'], he: ['a', 'b'], text: ['A', 'B'] }, meta), true);
  assert.deepEqual(Array.from(rows, (row) => row.number), [1, 2]);
});

test('formatting the same payload twice is a no-op (multi-version insert)', () => {
  const ctx = loadContext();
  const data = {
    isSpanning: true,
    sections: [1, 31],
    sectionNames: ['Chapter', 'Verse'],
    heSectionNames: ['פרק', 'פסוק'],
    he: [['a'], ['b']],
    text: [['A'], ['B']],
  };
  const first = ctx.formatDataForPesukim(data, true);
  const text = first.text;
  const again = ctx.formatDataForPesukim(first, true);
  assert.equal(again.text, text);
  assert.equal(again.sectionHeadingLines.length, 4);
});

test('transliteration markers follow the restart at each chapter', () => {
  const ctx = loadContext();
  const out = ctx.normalizeTransliterationLineMarkersToGematria(
    'pereq a\n(x) one\npereq b\n(x) two\n(x) three', [31, 1, 2]);
  assert.equal(out, 'pereq a\n(לא) one\npereq b\n(א) two\n(ב) three');
  // A starting number still counts up, as before.
  assert.equal(ctx.normalizeTransliterationLineMarkersToGematria('(x) a\n(x) b', 4), '(ד) a\n(ה) b');
});

test('spanning range without line markers: prose, with a space at the chapter break', () => {
  const ctx = loadContext();
  const out = ctx.formatDataForPesukim({
    isSpanning: true,
    sections: [1, 31],
    he: [['a'], ['b', 'c']],
    text: [['A.'], ['B.', 'C.']],
  }, false);
  assert.equal(out.text, 'A. B. C.');
  assert.equal(out.he, 'a b c');
});
