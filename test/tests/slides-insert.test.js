const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  loadSlidesAddon, makePresentation, makeShape, describeText, describeSlide,
} = require('../helpers/slides-app');

// What the Slides add-on inserts for one source (apps-script-slides/server/
// slides-plan.gs and slides-insert.gs): the elements made and the text runs
// written, as snapshots, and the overflow warning in front of it.
//
// The snapshots are in test/tests/snapshots/slides/. Each is the slide's
// elements: a box's frame, then its paragraphs (text, direction) and their
// runs (a new run wherever a style changes; a run lists what is set).
// Update them with UPDATE_SLIDES_SNAPSHOTS=1 npm test, never by hand, and
// read the diff: it is what a reader's slide will hold.
//
// Run against the SlidesApp fakes in test/helpers; the words, titles, credits
// and transliteration are the production code shared with the Docs add-on.

const SNAPSHOTS = path.join(__dirname, 'snapshots', 'slides');

function matchSnapshot(name, value) {
  const file = path.join(SNAPSHOTS, name + '.json');
  const actual = JSON.stringify(value, null, 2) + '\n';
  if (process.env.UPDATE_SLIDES_SNAPSHOTS === '1') {
    fs.writeFileSync(file, actual);
    return;
  }
  assert.ok(fs.existsSync(file), 'No snapshot ' + name + '.json. Run UPDATE_SLIDES_SNAPSHOTS=1 npm test and review it.');
  assert.equal(actual, fs.readFileSync(file, 'utf8'),
    'The insert no longer matches snapshots/slides/' + name + '.json. If the change is intended, run UPDATE_SLIDES_SNAPSHOTS=1 npm test and review the diff.');
}

// Genesis 1:1-3 as the sidebar holds it after a fetch: pointed Hebrew with
// cantillation, a translation with the source's own bold, italics and a
// superscript, and both editions' credits.
const GENESIS = () => ({
  ref: 'Genesis 1:1-3',
  heRef: 'בראשית א׳:א׳-ג׳',
  type: 'Tanakh',
  categories: ['Tanakh', 'Torah'],
  book: 'Genesis',
  indexTitle: 'Genesis',
  sections: [1, 1],
  toSections: [1, 3],
  he: [
    'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם וְאֵ֥ת הָאָֽרֶץ׃',
    'וְהָאָ֗רֶץ הָיְתָ֥ה תֹ֙הוּ֙ וָבֹ֔הוּ',
    'וַיֹּ֥אמֶר אֱלֹהִ֖ים יְהִ֣י א֑וֹר',
  ],
  text: [
    'In the <b>beginning</b> God created the heaven and the earth.',
    'Now the earth was <i>unformed</i> and void<sup>a</sup>',
    'And God said: &ldquo;Let there be light.&rdquo;',
  ],
  versionTitle: 'The Holy Scriptures: A New Translation (JPS 1917)',
  versionSource: 'https://opensiddur.org/',
  license: 'Public Domain',
  heVersionTitle: 'Miqra according to the Masorah',
  heLicense: 'CC-BY-SA',
});

const SIDEBAR_OPTIONS = {
  pasukPreference: true,
  includeTranslationSourceInfo: true,
  insertSefariaLink: true,
  insertHebrewSefariaLink: true,
  includeTransliteration: true,
  transliterationScheme: 'simple_english',
  insertCitationOnly: false,
  // What the shared sidebar also sends; there are no columns in Slides.
  bilingualLayout: 'he-right',
  alignedRows: true,
  transliterationPosition: 'left',
};

test('snapshot: Both, in a new box: linked titles, numbered lines, transliteration, both credits', () => {
  const { ctx, presentation, ui } = loadSlidesAddon();
  ctx.insertReference(GENESIS(), SIDEBAR_OPTIONS);
  matchSnapshot('both-new-box', describeSlide(presentation._slides[0]));
  // Thirteen lines: a line per verse three times over, two titles, two
  // credits. That is over half the box's height, so the default setting asks
  // first, though it is only some 340 characters: the warning measures
  // height, and short lines cost a whole line each.
  assert.equal(ui.alerts.length, 1);
  assert.match(ui.alerts[0].prompt, /an estimated 13 lines, about 5\d% of the height/);
});

test('snapshot: Hebrew only in David Libre: the cantillation is lent by Noto Serif Hebrew, the letters and vowels are not', () => {
  const { ctx, presentation } = loadSlidesAddon({ preferences: { hebrew_font: 'David Libre', hebrew_font_size: '20' } });
  ctx.insertReference(GENESIS(), { singleLanguage: 'he', pasukPreference: false, insertHebrewSefariaLink: false });
  matchSnapshot('hebrew-david-libre', describeSlide(presentation._slides[0]));
});

test('snapshot: translation only, after selected text: it joins that box and takes the font and size of the text there', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'Opening question\nClosing thought', style: { font: 'EB Garamond', size: 24 } }));
  presentation._selectText(slide, shape, 3);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(GENESIS(), { singleLanguage: 'en', pasukPreference: false, insertSefariaLink: false });
  matchSnapshot('translation-into-text', describeSlide(slide));
});

test('snapshot: the citation, and the reader\'s own emphasis mapping and colours', () => {
  const { ctx, presentation } = loadSlidesAddon({ preferences: {
    emphasis_bold_style: 'normal', emphasis_bold_color: '#aa0000',
    translation_font: 'Roboto', translation_font_size: '16', translation_font_color: '#333333',
    source_title_font_style: 'bold', citation_font_size: '9',
  } });
  ctx.insertReference(GENESIS(), { singleLanguage: 'en', pasukPreference: true, insertSefariaLink: false, insertCitationOnly: true, includeTranslationSourceInfo: true });
  matchSnapshot('translation-citation-mapping', describeSlide(presentation._slides[0]));
});

test('direction: every Hebrew paragraph is right to left, verse lines included; everything else left to right', () => {
  const { ctx, presentation } = loadSlidesAddon();
  ctx.insertReference(GENESIS(), SIDEBAR_OPTIONS);
  const paragraphs = describeText(presentation._slides[0]._elements[0]);
  const hebrew = paragraphs.filter((p) => /[א-ת]/.test(p.text.replace(/^\([^)]*\) /, '')));
  assert.equal(hebrew.length, 4, 'the Hebrew title and three verses');
  for (const p of hebrew) assert.equal(p.direction, 'RIGHT_TO_LEFT', p.text);
  // A numbered Hebrew verse starts with its number, still right to left.
  assert.ok(hebrew[1].text.startsWith('(א) '));
  for (const p of paragraphs.filter((q) => !hebrew.includes(q))) assert.equal(p.direction, 'LEFT_TO_RIGHT', p.text);
});

test('the text is the processed text: filters, notes and options change what is written and what is counted', () => {
  // The sidebar's fetch applies the Hebrew filters; the insert applies what is
  // left to it: line numbers, transliteration, credits, notes.
  const insertChars = (data, options) => {
    const { ctx, presentation } = loadSlidesAddon();
    ctx.insertReference(data, options);
    const paragraphs = describeText(presentation._slides[0]._elements[0]);
    return { paragraphs: paragraphs.map((p) => p.text), chars: paragraphs.reduce((sum, p) => sum + ctx.visibleCharCount_(p.text), 0) };
  };
  const bare = insertChars(GENESIS(), { singleLanguage: 'he', pasukPreference: false });
  const numbered = insertChars(GENESIS(), { singleLanguage: 'he', pasukPreference: true });
  const transliterated = insertChars(GENESIS(), { singleLanguage: 'he', pasukPreference: false, includeTransliteration: true });
  assert.equal(bare.paragraphs.length, 2, 'title and the passage as prose');
  assert.equal(numbered.paragraphs.length, 4, 'title and a line per verse');
  assert.ok(numbered.chars > bare.chars);
  assert.ok(transliterated.chars > bare.chars * 1.5);
  // Vowel points and cantillation are in the text and not in the count.
  const stripped = GENESIS();
  stripped.he = stripped.he.map((verse) => verse.replace(/[֑-ׇ]/g, (m) => (m === '־' || m === '׃' || m === '׀' ? m : '')));
  assert.equal(insertChars(stripped, { singleLanguage: 'he', pasukPreference: false }).chars, bare.chars);
  // A marked note: kept apart by default, left out when Notes is Omit.
  const noted = GENESIS();
  noted.text[0] += '<sup class="footnote-marker">*</sup><i class="footnote">Or, when God began to create</i>';
  const separate = insertChars(noted, { singleLanguage: 'en', pasukPreference: false, sourceNotesMode: 'separate' });
  const omitted = insertChars(noted, { singleLanguage: 'en', pasukPreference: false, sourceNotesMode: 'omit' });
  assert.ok(separate.paragraphs.some((text) => /when God began to create/.test(text)));
  assert.ok(!omitted.paragraphs.some((text) => /when God began to create/.test(text)));
  assert.ok(separate.chars > omitted.chars);
});

// A long passage: the three verses, twenty times over.
const LONG = () => {
  const data = GENESIS();
  data.ref = 'Genesis 1';
  data.heRef = 'בראשית א׳';
  data.toSections = [1, 60];
  data.he = Array.from({ length: 20 }, () => GENESIS().he).flat();
  data.text = Array.from({ length: 20 }, () => GENESIS().text).flat();
  return data;
};

test('a long source asks first: the dialog gives the estimate, and OK inserts it', () => {
  const { ctx, presentation, ui } = loadSlidesAddon();
  ui.answer = 'OK';
  ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false });
  assert.equal(ui.alerts.length, 1);
  const alert = ui.alerts[0];
  assert.equal(alert.title, 'This source is long');
  assert.equal(alert.buttons, 'OK_CANCEL');
  // Visible characters of what will be written, counted after processing.
  const written = describeText(presentation._slides[0]._elements[0]);
  const chars = written.reduce((sum, p) => sum + ctx.visibleCharCount_(p.text), 0);
  assert.ok(chars > 1500 && chars < 2500, String(chars));
  assert.ok(alert.prompt.includes('about ' + chars.toLocaleString('en-US') + ' characters'), alert.prompt);
  assert.match(alert.prompt, /vowel points and cantillation marks not counted/);
  assert.match(alert.prompt, /an estimated \d+ lines, about \d+% of the height of the place it is going/);
  assert.match(alert.prompt, /Your warning is set at 1,000 characters, about 49% of a text box/);
  assert.match(alert.prompt, /It is not split across slides/);
  assert.match(alert.prompt, /OK inserts it anyway\. Cancel inserts nothing\./);
  assert.equal(presentation._slides[0]._elements.length, 1);
});

test('Cancel at the warning inserts nothing: no box, no slide, no text', () => {
  const { ctx, presentation, ui } = loadSlidesAddon({ preferences: { slides_insert_target: 'new_slide' } });
  ui.answer = 'CANCEL';
  assert.throws(() => ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false }),
    /You chose Cancel at the length warning, so nothing was inserted\./);
  assert.equal(ui.alerts.length, 1);
  assert.deepEqual(presentation._log, []);
  assert.equal(presentation._slides.length, 1);
  assert.equal(presentation._slides[0]._elements.length, 0);
});

test('Cancel leaves selected text as it was', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'First point\nSecond point' }));
  presentation._selectText(slide, shape, 2);
  const before = describeSlide(slide);
  const { ctx, ui } = loadSlidesAddon({ presentation });
  ui.answer = 'CANCEL';
  assert.throws(() => ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false }));
  assert.deepEqual(describeSlide(slide), before);
});

test('the warning follows the slider and the place: the same source, different answers', () => {
  const asked = (preferences, prepare) => {
    const presentation = makePresentation();
    if (prepare) prepare(presentation);
    const { ctx, ui } = loadSlidesAddon({ presentation, preferences });
    ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false });
    return ui.alerts.length;
  };
  // About 1,900 characters in a full-slide box.
  assert.equal(asked({ slides_insert_warning_chars: '1000' }), 1);
  assert.equal(asked({ slides_insert_warning_chars: '4000' }), 0);
  // Three verses: not at the default, but they pass a low setting...
  const short = (preferences, prepare) => {
    const presentation = makePresentation();
    if (prepare) prepare(presentation);
    const { ctx, ui } = loadSlidesAddon({ presentation, preferences });
    // Both languages as prose: two titles and three lines of text.
    ctx.insertReference(GENESIS(), { pasukPreference: false });
    return ui.alerts.length;
  };
  assert.equal(short({}), 0);
  assert.equal(short({ slides_insert_warning_chars: '200' }), 1);
  // ...and the default in a small text box: the estimate is of the place it goes.
  assert.equal(short({}, (presentation) => {
    const slide = presentation._slides[0];
    const shape = slide._add(makeShape({ text: 'Notes', width: 240, height: 120, style: { size: 14 } }));
    presentation._selectElements(slide, [shape]);
  }), 1);
});

test('the estimate reads the size the text will have: large text in the place it joins warns sooner', () => {
  const asked = (size) => {
    const presentation = makePresentation();
    const slide = presentation._slides[0];
    const shape = slide._add(makeShape({ text: 'Notes', width: 705.6, height: 390.6, style: { font: 'Noto Sans Hebrew', size } }));
    presentation._selectElements(slide, [shape]);
    const { ctx, ui } = loadSlidesAddon({ presentation });
    ctx.insertReference(GENESIS(), { singleLanguage: 'he', pasukPreference: false });
    return ui.alerts.length;
  };
  assert.equal(asked(14), 0);
  assert.equal(asked(48), 1);
});

test('a requested language with no words is refused before anything is made or asked', () => {
  const data = GENESIS();
  data.text = ['', '', ''];
  const { ctx, presentation, ui } = loadSlidesAddon({ preferences: { slides_insert_target: 'new_slide' } });
  assert.throws(() => ctx.insertReference(data, { singleLanguage: 'en' }), /No translation text is available for this passage/);
  assert.deepEqual(presentation._log, []);
  assert.equal(ui.alerts.length, 0);
  // Both falls back to the language that exists.
  ctx.insertReference(data, { pasukPreference: false });
  const added = presentation._slides[1]._elements[0];
  assert.deepEqual(describeText(added).map((p) => p.direction), ['RIGHT_TO_LEFT', 'RIGHT_TO_LEFT']);
});

test('no resolved reference: refused', () => {
  const { ctx, presentation } = loadSlidesAddon();
  assert.throws(() => ctx.insertReference(null, {}), /no resolved reference/);
  assert.throws(() => ctx.insertReference({ he: ['x'] }, {}), /no resolved reference/);
  assert.deepEqual(presentation._log, []);
});

test('several translations at once are not built yet: refused with a sentence', () => {
  const { ctx, presentation } = loadSlidesAddon();
  assert.throws(() => ctx.insertReferenceVersions('Genesis 1:1', { versionTitles: ['A', 'B'] }),
    /several translations at once is not available in Slides yet\. Select one translation/);
  assert.deepEqual(presentation._log, []);
});

test('a plan is data: the estimate measures the paragraphs the writer writes', () => {
  const { ctx, presentation } = loadSlidesAddon();
  const typography = ctx.getTypographySettings();
  const plan = ctx.buildSlidesInsertPlan_(GENESIS(), SIDEBAR_OPTIONS, typography, ctx.getPreferences(), { font: '' });
  assert.deepEqual(Array.from(plan.paragraphs, (p) => p.role),
    ['hebrewLink', 'hebrew', 'transliteration', 'sefariaLink', 'translation', 'citation']);
  const measured = ctx.slidesPlanMeasure_(plan, { font: '', size: null });
  assert.deepEqual(Array.from(measured, (p) => p.text), Array.from(plan.paragraphs, (p) => p.text));
  // A paragraph with no font or size of its own is measured as a new box sets it.
  assert.deepEqual(Array.from(measured, (p) => [p.font, p.size]).slice(0, 2), [['Arial', 14], ['Arial', 14]]);
  ctx.writeSlidesPlan_(ctx.resolveSlidesInsertTarget_(presentation, 'current_slide').open(), plan);
  const written = describeText(presentation._slides[0]._elements[0]).map((p) => p.text);
  assert.deepEqual(written, Array.from(plan.paragraphs).flatMap((p) => p.text.split('\n')));
});
