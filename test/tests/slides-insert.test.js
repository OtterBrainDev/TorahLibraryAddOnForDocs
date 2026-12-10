const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  loadSlidesAddon, makePresentation, makeShape, describeText, describeSlide, lengthWarnings, insertAnswering,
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
  const loaded = loadSlidesAddon();
  insertAnswering(loaded, GENESIS(), SIDEBAR_OPTIONS, 'insert');
  matchSnapshot('both-new-box', describeSlide(loaded.presentation._slides[0]));
  // Thirteen lines: a line per verse three times over, two titles, two
  // credits. That is over half the box's height, so the default setting asks
  // first, though it is only some 340 characters: the warning measures
  // height, and short lines cost a whole line each.
  const warnings = lengthWarnings(loaded);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].estimate.lines, 13);
  assert.ok(warnings[0].estimate.sharePercent >= 50 && warnings[0].estimate.sharePercent < 60);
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
  // 24 pt text in a small box: the warning opens; Insert anyway.
  insertAnswering(loadSlidesAddon({ presentation }), GENESIS(), { singleLanguage: 'en', pasukPreference: false, insertSefariaLink: false }, 'insert');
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
  const loaded = loadSlidesAddon();
  insertAnswering(loaded, GENESIS(), SIDEBAR_OPTIONS, 'insert');
  const paragraphs = describeText(loaded.presentation._slides[0]._elements[0]);
  const hebrew = paragraphs.filter((p) => /[א-ת]/.test(p.text.replace(/^\([^)]*\) /, '')));
  assert.equal(hebrew.length, 4, 'the Hebrew title and three verses');
  for (const p of hebrew) assert.equal(p.direction, 'RIGHT_TO_LEFT', p.text);
  // A numbered Hebrew verse starts with its number, still right to left.
  assert.ok(hebrew[1].text.startsWith('(א) '));
  for (const p of paragraphs.filter((q) => !hebrew.includes(q))) assert.equal(p.direction, 'LEFT_TO_RIGHT', p.text);
});

test('a right-to-left translation edition is written right to left; its title, the Latin reference, is not', () => {
  // As in the Docs add-on (sourceTranslationDirection_, shared): the edition's
  // own `direction`, else the script of its first letter.
  const yiddish = GENESIS();
  yiddish.text = ['אין אנהייב האט גאט באשאפן', 'און די ערד איז געווען וויסט', 'און גאט האט געזאגט'];
  yiddish.versionTitle = 'Yehoash Yiddish';
  yiddish.translationVersion = { versionTitle: 'Yehoash Yiddish', direction: 'rtl', actualLanguage: 'yi' };
  const loaded = loadSlidesAddon();
  insertAnswering(loaded, yiddish, { singleLanguage: 'en', pasukPreference: true }, 'insert');
  const paragraphs = describeText(loaded.presentation._slides[0]._elements[0]);
  assert.deepEqual(paragraphs.map((p) => p.direction), ['LEFT_TO_RIGHT', 'RIGHT_TO_LEFT', 'RIGHT_TO_LEFT', 'RIGHT_TO_LEFT']);
  assert.equal(paragraphs[0].text, 'Genesis 1:1-3');
  // An edition that says left to right is, whatever its letters.
  yiddish.translationVersion.direction = 'ltr';
  const stated = loadSlidesAddon();
  yiddish.text = ['אין אנהייב'];
  yiddish.he = [GENESIS().he[0]];
  insertAnswering(stated, yiddish, { singleLanguage: 'en', pasukPreference: false }, 'insert');
  assert.deepEqual(describeText(stated.presentation._slides[0]._elements[0]).map((p) => p.direction), ['LEFT_TO_RIGHT', 'LEFT_TO_RIGHT']);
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

test('a long source asks first: nothing is inserted, the plan waits, and the dialog is told the estimate', () => {
  const loaded = loadSlidesAddon();
  const { ctx, presentation } = loaded;
  const result = ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false });
  // What the sidebar is answered: not inserted yet, a notice saying where to
  // look, and the token it asks with whether the source went in.
  const warnings = lengthWarnings(loaded);
  assert.equal(warnings.length, 1);
  assert.deepEqual({ ...result }, { notice: 'This source is long. Choose Insert anyway or Cancel in the dialog.', pending: true,
    pendingToken: warnings[0].token });
  assert.deepEqual(presentation._log, [], 'no box and no slide yet');
  assert.equal(warnings[0].title, 'This source is long');
  assert.match(warnings[0].token, /^[A-Za-z0-9-]{8,64}$/);
  const estimate = warnings[0].estimate;
  assert.deepEqual(Object.keys(estimate).sort(), ['chars', 'fits', 'lines', 'settingChars', 'settingPercent', 'sharePercent']);
  assert.equal(estimate.settingChars, 1000);
  assert.equal(estimate.settingPercent, 45);
  assert.ok(estimate.lines >= 15 && estimate.sharePercent > 45, JSON.stringify(estimate));

  // Insert anyway writes exactly what was measured.
  ctx.confirmSlidesInsert(warnings[0].token);
  assert.equal(presentation._slides[0]._elements.length, 1);
  const written = describeText(presentation._slides[0]._elements[0]);
  // Visible characters of what was written, counted after processing.
  const chars = written.reduce((sum, p) => sum + ctx.visibleCharCount_(p.text), 0);
  assert.ok(chars > 1500 && chars < 2500, String(chars));
  assert.equal(estimate.chars, chars);
});

test('Insert anyway writes the same slide a short source gets: the kept plan loses nothing', () => {
  // The same source and options, once under a high setting (no warning) and
  // once through the dialog: the box must be identical, borrowed marks included.
  const options = { singleLanguage: 'he', pasukPreference: true, includeTransliteration: true, includeTranslationSourceInfo: true, insertHebrewSefariaLink: true };
  const preferences = { hebrew_font: 'David Libre', hebrew_font_size: '18', emphasis_bold_color: '#aa0000' };
  // Twelve verses: over the box at the default, under it at the slider's top.
  const twelve = () => {
    const data = LONG();
    data.he = data.he.slice(0, 12);
    data.text = data.text.slice(0, 12);
    return data;
  };
  const direct = loadSlidesAddon({ preferences: { ...preferences, slides_insert_warning_chars: '4000' } });
  direct.ctx.insertReference(twelve(), options);
  assert.equal(lengthWarnings(direct).length, 0);
  const asked = loadSlidesAddon({ preferences });
  insertAnswering(asked, twelve(), options, 'insert');
  assert.equal(lengthWarnings(asked).length, 1);
  assert.deepEqual(describeSlide(asked.presentation._slides[0]), describeSlide(direct.presentation._slides[0]));
  // And it holds lent cantillation, so that part of the plan was rebuilt.
  const fonts = new Set(describeText(asked.presentation._slides[0]._elements[0]).flatMap((p) => p.runs.map((run) => run.font)));
  assert.ok(fonts.has('Noto Serif Hebrew') && fonts.has('David Libre'));
});

test('Cancel at the warning inserts nothing: no box, no slide, no text, and the plan is forgotten', () => {
  const loaded = loadSlidesAddon({ preferences: { slides_insert_target: 'new_slide' } });
  const { ctx, presentation, cache } = loaded;
  const result = insertAnswering(loaded, LONG(), { singleLanguage: 'he', pasukPreference: false }, 'cancel');
  assert.equal(result.pending, true);
  assert.deepEqual(presentation._log, []);
  assert.equal(presentation._slides.length, 1);
  assert.equal(presentation._slides[0]._elements.length, 0);
  assert.deepEqual(cache.store, {});
  // The dialog's token is spent: it cannot insert afterwards.
  assert.throws(() => ctx.confirmSlidesInsert(lengthWarnings(loaded)[0].token), /no longer waiting/);
  assert.deepEqual(presentation._log, []);
});

test('Cancel leaves selected text as it was', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'First point\nSecond point' }));
  presentation._selectText(slide, shape, 2);
  const before = describeSlide(slide);
  const loaded = loadSlidesAddon({ presentation });
  insertAnswering(loaded, LONG(), { singleLanguage: 'he', pasukPreference: false }, 'cancel');
  assert.equal(lengthWarnings(loaded).length, 1);
  assert.deepEqual(describeSlide(slide), before);
});

test('a plan is inserted once: a second Insert anyway, an expired plan and a made-up token are refused', () => {
  const loaded = loadSlidesAddon();
  const { ctx, presentation, cache } = loaded;
  ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false });
  const token = lengthWarnings(loaded)[0].token;
  ctx.confirmSlidesInsert(token);
  assert.equal(presentation._slides[0]._elements.length, 1);
  assert.deepEqual(Object.keys(cache.store).filter((key) => key.startsWith('slides_pending_insert_')), [], 'the plan is cleared once used');
  assert.throws(() => ctx.confirmSlidesInsert(token), /no longer waiting.*Insert the source again from the sidebar/);
  assert.equal(presentation._slides[0]._elements.length, 1);

  // Ten minutes pass before the answer.
  ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false });
  cache._expire();
  assert.throws(() => ctx.confirmSlidesInsert(lengthWarnings(loaded)[1].token), /no longer waiting/);
  // Part of a plan is no plan.
  ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false });
  const third = lengthWarnings(loaded)[2].token;
  delete cache.store['slides_pending_insert_' + third + '_0'];
  assert.throws(() => ctx.confirmSlidesInsert(third), /no longer waiting/);
  for (const junk of ['', null, undefined, 'x', '../../etc', 'a'.repeat(80), {}]) {
    assert.throws(() => ctx.confirmSlidesInsert(junk), /no longer waiting/, String(junk));
    assert.equal(ctx.cancelSlidesInsert(junk), true);
  }
  assert.equal(presentation._slides[0]._elements.length, 1);
});

test('a kept plan is stored in parts under the cache\'s value limit, and holds the text only', () => {
  const loaded = loadSlidesAddon();
  const { ctx, cache } = loaded;
  const data = LONG();
  // A very long passage: over 40,000 UTF-16 units of pointed Hebrew.
  data.he = Array.from({ length: 16 }, () => LONG().he).flat();
  data.versions = Array.from({ length: 200 }, (_, i) => ({ versionTitle: 'Edition ' + i, language: 'en', versionNotes: 'x'.repeat(500) }));
  const passage = data.he.join(' ');
  assert.ok(passage.length > 40000);
  ctx.insertReference(data, { singleLanguage: 'he', pasukPreference: false });
  const token = lengthWarnings(loaded)[0].token;
  const keys = Object.keys(cache.store);
  assert.ok(keys.length >= 3, 'several parts and their count');
  for (const key of keys) {
    assert.ok(key.startsWith('slides_pending_insert_' + token + '_'));
    assert.ok(cache.store[key].length <= 30000, key + ' is ' + cache.store[key].length + ' characters');
  }
  // The payload's edition list (the bulk of what the sidebar sent) is not kept.
  assert.ok(!keys.some((key) => cache.store[key].includes('Edition 1')));
  ctx.confirmSlidesInsert(token);
  const written = describeText(loaded.presentation._slides[0]._elements[0]);
  assert.equal(written[1].text, passage);
});

test('the warning follows the slider and the place: the same source, different answers', () => {
  const asked = (preferences, prepare, data, options) => {
    const presentation = makePresentation();
    if (prepare) prepare(presentation);
    const loaded = loadSlidesAddon({ presentation, preferences });
    insertAnswering(loaded, data, options, 'insert');
    return lengthWarnings(loaded).length;
  };
  // About 1,900 characters in a full-slide box.
  const long = (preferences) => asked(preferences, null, LONG(), { singleLanguage: 'he', pasukPreference: false });
  assert.equal(long({ slides_insert_warning_chars: '1000' }), 1);
  assert.equal(long({ slides_insert_warning_chars: '4000' }), 0);
  // Three verses, both languages as prose (two titles and three lines of
  // text): not at the default, but they pass a low setting...
  const short = (preferences, prepare) => asked(preferences, prepare, GENESIS(), { pasukPreference: false });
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
    const loaded = loadSlidesAddon({ presentation });
    insertAnswering(loaded, GENESIS(), { singleLanguage: 'he', pasukPreference: false }, 'insert');
    return lengthWarnings(loaded).length;
  };
  assert.equal(asked(14), 0);
  assert.equal(asked(48), 1);
});

test('the warning page: the estimate in words, two buttons that say what they do, nothing written as HTML', () => {
  const page = fs.readFileSync(path.join(__dirname, '../../apps-script-slides/slides/overflow-warning.html'), 'utf8');
  assert.match(page, /<button type="button" class="action" id="ow-insert">Insert anyway<\/button>/);
  assert.match(page, /<button type="button" id="ow-cancel">Cancel<\/button>/);
  assert.match(page, /It is not split across slides\./);
  assert.doesNotMatch(page, /innerHTML|\.html\(/);
  assert.match(page, /<script type="application\/json" id="app-config"><\?!= appConfigJson \?><\/script>/);
  for (const partial of ['shared/ui/head', 'shared/css/native-controls', 'css/tokens']) assert.ok(page.includes("include('" + partial + "')"), partial);

  // Run its script against a small stand-in for the page.
  const run = (estimate, server) => {
    const elements = {};
    const element = (id) => (elements[id] = elements[id] || { id, textContent: '', disabled: false, listeners: {},
      classList: { toggle() {} }, addEventListener(type, fn) { this.listeners[type] = fn; } });
    element('app-config').textContent = JSON.stringify({ token: 'token-12345', estimate });
    const calls = [];
    const runner = {
      withSuccessHandler(fn) { this.ok = fn; return this; },
      withFailureHandler(fn) { this.fail = fn; return this; },
      confirmSlidesInsert(token) { calls.push(['confirm', token]); server === 'fails' ? this.fail(new Error('This insert is no longer waiting.')) : this.ok(); },
      cancelSlidesInsert(token) { calls.push(['cancel', token]); this.ok(true); },
    };
    const context = require('node:vm').createContext({
      document: { getElementById: element },
      google: { script: { host: { close() { calls.push(['close']); } }, run: runner } },
    });
    const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    require('node:vm').runInContext(scripts[scripts.length - 1], context);
    return { elements, calls };
  };
  const estimate = { chars: 1912, lines: 19, sharePercent: 86, fits: true, settingChars: 1000, settingPercent: 45 };
  const shown = run(estimate);
  assert.equal(shown.elements['ow-estimate'].textContent, 'About 1,912 characters: an estimated 19 lines, about 86% of the height of the place it is going.');
  assert.equal(shown.elements['ow-setting'].textContent, 'Your warning is set at 1,000 characters, about 45% of a text box. Change it in Preferences.');
  assert.deepEqual(shown.calls, [], 'opening the dialog inserts nothing');
  shown.elements['ow-insert'].listeners.click();
  assert.deepEqual(shown.calls, [['confirm', 'token-12345'], ['close']]);
  const cancelled = run(estimate);
  cancelled.elements['ow-cancel'].listeners.click();
  assert.deepEqual(cancelled.calls, [['cancel', 'token-12345'], ['close']]);
  // More than the place holds, and a place with no height reported.
  assert.match(run({ ...estimate, sharePercent: 140, fits: false }).elements['ow-estimate'].textContent, /about 140% of the height of the place it is going\. It will not fit\.$/);
  assert.equal(run({ ...estimate, lines: 1, sharePercent: null, fits: false }).elements['ow-estimate'].textContent, 'About 1,912 characters: an estimated 1 line.');
  // A failed insert stays open and says why; it does not close as if it had worked.
  const failed = run(estimate, 'fails');
  failed.elements['ow-insert'].listeners.click();
  assert.deepEqual(failed.calls, [['confirm', 'token-12345']]);
  assert.equal(failed.elements['ow-status'].textContent, 'This insert is no longer waiting.');
  assert.equal(failed.elements['ow-cancel'].textContent, 'Close');
});

test('the shared sidebar does not record a source as inserted while the warning is open', () => {
  const footer = fs.readFileSync(path.join(__dirname, '../../apps-script/sidebar/js/footer-actions.html'), 'utf8');
  const handler = footer.slice(footer.lastIndexOf('google.script.run.withSuccessHandler(function (result) {', footer.indexOf('.insertReference(data, {')), footer.indexOf('.insertReference(data, {'));
  const pending = handler.indexOf("if (result && result.pending === true) { showInsertNotice(result); watchPendingInsert(result, insertedEntry); return; }");
  assert.ok(pending > 0, 'the pending answer is not handled');
  assert.ok(pending < handler.indexOf("upsertSessionEntry('inserted'"), 'it must return before the source is recorded');
  // It hands the entry it would have recorded to the host, which records it if the source goes in.
  assert.ok(handler.indexOf('var insertedEntry = buildSessionEntry(') < pending);
  assert.match(footer, /^function watchPendingInsert\(result, entry\) \{\}$/m, 'the Docs add-on watches nothing');
  // The Docs add-on never answers "pending".
  const docsInsert = fs.readFileSync(path.join(__dirname, '../../apps-script/server/insertion.gs'), 'utf8');
  assert.doesNotMatch(docsInsert, /pending:/);
});

test('the sidebar can ask what became of a long insert: not yet, inserted once, or gone', () => {
  const loaded = loadSlidesAddon();
  const { ctx, presentation, cache } = loaded;
  const ask = () => ctx.insertReference(LONG(), { singleLanguage: 'he', pasukPreference: false }).pendingToken;

  // Waiting for the dialog: not yet. Insert anyway: inserted, once.
  const first = ask();
  assert.equal(ctx.checkSlidesInsertOutcome(first), null);
  assert.equal(ctx.checkSlidesInsertOutcome(first), null, 'asking changes nothing');
  ctx.confirmSlidesInsert(first);
  assert.equal(ctx.checkSlidesInsertOutcome(first), 'inserted');
  assert.equal(ctx.checkSlidesInsertOutcome(first), 'gone', 'told once');
  assert.deepEqual(cache.store, {});

  // Cancel: gone, and nothing is left behind.
  const second = ask();
  ctx.cancelSlidesInsert(second);
  assert.equal(ctx.checkSlidesInsertOutcome(second), 'gone');
  assert.deepEqual(cache.store, {});

  // The ten minutes pass with no answer: gone.
  const third = ask();
  cache._expire();
  assert.equal(ctx.checkSlidesInsertOutcome(third), 'gone');

  // While Insert anyway is writing, the plan is taken but the answer is not yet in.
  const fourth = ask();
  const write = ctx.writeSlidesPlan_;
  let during = 'unasked';
  ctx.writeSlidesPlan_ = (...args) => { during = ctx.checkSlidesInsertOutcome(fourth); return write(...args); };
  ctx.confirmSlidesInsert(fourth);
  assert.equal(during, null);
  assert.equal(ctx.checkSlidesInsertOutcome(fourth), 'inserted');
  assert.equal(presentation._slides[0]._elements.length, 2, 'the two sources inserted');

  // A write that fails is not an insert.
  const fifth = ask();
  ctx.writeSlidesPlan_ = () => { throw new Error('Slides refused'); };
  assert.throws(() => ctx.confirmSlidesInsert(fifth), /Slides refused/);
  ctx.writeSlidesPlan_ = write;
  assert.equal(ctx.checkSlidesInsertOutcome(fifth), 'gone');
  assert.deepEqual(cache.store, {});

  for (const junk of ['', null, undefined, 'x', '../../etc', 'a'.repeat(80), {}]) {
    assert.equal(ctx.checkSlidesInsertOutcome(junk), 'gone', String(junk));
  }
});

test('a requested language with no words is refused before anything is made or asked', () => {
  const data = GENESIS();
  data.text = ['', '', ''];
  const { ctx, presentation, ui } = loadSlidesAddon({ preferences: { slides_insert_target: 'new_slide' } });
  assert.throws(() => ctx.insertReference(data, { singleLanguage: 'en' }), /No translation text is available for this passage/);
  assert.deepEqual(presentation._log, []);
  assert.equal(ui.dialogs.length, 0);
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
