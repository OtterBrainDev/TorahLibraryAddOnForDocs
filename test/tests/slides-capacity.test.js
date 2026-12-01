const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// The Slides add-on's capacity arithmetic (apps-script-slides/server/slides-capacity.gs):
// how many visible characters a text area holds, and when an insert is long
// enough to ask first. The numbers here are the owner's reference numbers:
//
//   Noto Sans Hebrew 14 pt, a full-slide 16:9 box with 0.1 in insets
//   (705.6 x 390.6 pt of text): average advance 0.4354 em (measured from the
//   font file; first assumed 0.47), line height 1.36, wrap factor 0.95
//   ->  about 2,200 visible characters.
//   The setting is a share of that: f = value / 2,200. 1,000 (the default) is
//   45% of a box.
//   Tables (Phase 3, arithmetic only): about 430 characters a column with 2
//   columns, about 280 with 3.
//
// It is arithmetic about fonts, not a measurement of Google Slides: the live
// checks are listed in docs/slides-addon.md.

function load() {
  const ctx = vm.createContext({});
  for (const file of ['apps-script/server/menu-layout.gs', 'apps-script/server/preferences.gs',
    'apps-script-slides/server/font-metrics.gs', 'apps-script-slides/server/slides-capacity.gs']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  }
  return ctx;
}

const ctx = load();
const near = (actual, expected, tolerance, message) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, (message || '') + ' expected about ' + expected + ', got ' + actual);

// The reference box: the page (720 x 405 pt) less a 0.1 in inset on each side.
const REF = { width: 705.6, height: 390.6, advance: 0.4354, line: 1.36, size: 14 };
// A new box: the page less 0.1 in on each side, and the box's own insets.
const NEW_BOX = { width: 691.2, height: 376.2 };
const he = (n) => 'א'.repeat(n);

test('visible characters: marks (Mn, Me) and format characters (Cf) are not counted', () => {
  // 6 letters, 5 vowel points and a cantillation mark.
  assert.equal(ctx.visibleCharCount_('בְּרֵאשִׁ֖ית'), 6);
  // The same word bare.
  assert.equal(ctx.visibleCharCount_('בראשית'), 6);
  // Spaces, digits, punctuation, maqaf and sof pasuq take room.
  assert.equal(ctx.visibleCharCount_('עַל־פְּנֵי 3:16׃'), 12);
  // Bidi marks and the zero-width joiner are Cf.
  assert.equal(ctx.visibleCharCount_('a‏b‎‍c⁧'), 3);
  // A combining enclosing mark (Me).
  assert.equal(ctx.visibleCharCount_('a⃝'), 1);
  // One code point outside the BMP is one character, not two.
  assert.equal(ctx.visibleCharCount_('𝄞a'), 2);
  assert.equal(ctx.visibleCharCount_(''), 0);
  assert.equal(ctx.visibleCharCount_(null), 0);
});

test('the reference box holds about 2,200 visible characters', () => {
  near(ctx.slidesReferenceCapacity_(), 2200, 5);
  // The same number from its parts: about 110 characters a line, 20 lines.
  near(ctx.slidesCharsPerLine_(REF.width, REF.advance, REF.size), 110.0, 0.1);
  assert.equal(ctx.slidesLinesThatFit_(REF.height, REF.line, REF.size), 20);
  near(ctx.slidesCapacity_(REF.width, REF.height, REF.advance, REF.line, REF.size), ctx.slidesReferenceCapacity_(), 1e-9);
});

test('the reference is the measured font: its numbers are the font metrics table\'s', () => {
  const reference = vm.runInContext('SLIDES_REFERENCE_', ctx);
  const measured = vm.runInContext('FONT_METRICS_', ctx)[reference.font];
  assert.equal(reference.advance, measured.he,
    'The table\'s advance for ' + reference.font + ' moved. Changing SLIDES_REFERENCE_ to match changes what every stored warning setting means: decide it, do not just copy it.');
  assert.equal(reference.line, measured.line);
  // So in the reference box, in the reference font, a value of N is N characters.
  const usable = ctx.slidesUsableArea_(reference.pageWidth, reference.pageHeight);
  const running = (chars) => ctx.slidesOverflowEstimate_([{ text: he(chars), font: reference.font, size: reference.size }], usable, '1000');
  // 1,000 characters are 10 lines; the limit (45% of 20 lines) is 9.09 lines.
  assert.equal(running(1000).exceeds, true);
  assert.equal(running(980).exceeds, false, '9 lines');
  // A font the table lacks is taken to be the reference.
  assert.deepEqual({ ...ctx.slidesFontMetrics_('Some Theme Font', true) }, { advance: reference.advance, line: reference.line });
});

test('the setting is a share of the reference box: 1,000 is 45%', () => {
  near(ctx.slidesFillFraction_('1000'), 0.455, 0.005);
  near(ctx.slidesFillFraction_('200'), 0.091, 0.002);
  near(ctx.slidesFillFraction_('4000'), 1.819, 0.005);
  // Anything the slider cannot hold is read as the default.
  for (const junk of ['', null, undefined, '150', '1025', 'lots']) {
    assert.equal(ctx.slidesFillFraction_(junk), ctx.slidesFillFraction_('1000'), String(junk));
  }
});

test('a single box: a 1,000-character passage fills about half a new box and is the point the default warns at', () => {
  const at = (chars, warning) => ctx.slidesOverflowEstimate_(
    [{ text: he(chars), font: 'Noto Sans Hebrew', size: 14 }], NEW_BOX, warning);
  const thousand = at(1000, '1000');
  assert.equal(thousand.chars, 1000);
  near(thousand.fill, 0.5, 0.06, 'share of the box');
  // Measured Noto Sans Hebrew (0.435 em): 108 characters a line, 10 lines of 19.04 pt.
  assert.equal(thousand.lines, 10);
  near(thousand.height, 190.4, 0.01);
  assert.equal(thousand.exceeds, true);
  // Comfortably shorter does not warn; the limit is a share of the height.
  assert.equal(at(800, '1000').exceeds, false);
  near(at(800, '1000').limit, 0.455, 0.005);
  // The slider moves it: 2,000 lets the same passage through, 500 stops a shorter one.
  assert.equal(at(1000, '2000').exceeds, false);
  assert.equal(at(600, '500').exceeds, true);
  // Text that fills the whole box and more.
  const full = at(2500, '1000');
  assert.ok(full.fill > 1 && full.exceeds);
});

test('a single box: the estimate uses the target\'s real size', () => {
  const paragraph = [{ text: he(600), font: 'Noto Sans Hebrew', size: 14 }];
  const wide = ctx.slidesOverflowEstimate_(paragraph, NEW_BOX, '1000');
  const narrow = ctx.slidesOverflowEstimate_(paragraph, { width: NEW_BOX.width / 2, height: NEW_BOX.height }, '1000');
  const short = ctx.slidesOverflowEstimate_(paragraph, { width: NEW_BOX.width, height: NEW_BOX.height / 2 }, '1000');
  assert.equal(wide.exceeds, false);
  // Half the width: about twice the lines.
  near(narrow.lines, wide.lines * 2, 1);
  assert.equal(narrow.exceeds, true);
  // Half the height: the same lines are twice the share.
  near(short.fill, wide.fill * 2, 1e-9);
  assert.equal(short.exceeds, true);
});

test('a single box: the estimate uses the font and size in use', () => {
  const fill = (font, size) => ctx.slidesOverflowEstimate_([{ text: he(700), font, size }], NEW_BOX, '1000');
  // Twice the size: half the characters a line and lines twice as tall.
  assert.equal(fill('Noto Sans Hebrew', 14).exceeds, false);
  assert.equal(fill('Noto Sans Hebrew', 28).exceeds, true);
  near(fill('Noto Sans Hebrew', 28).fill, fill('Noto Sans Hebrew', 14).fill * 4, 0.35);
  // Noto Serif Hebrew's lines are shorter (1.186 against 1.36 em).
  assert.ok(fill('Noto Serif Hebrew', 14).fill < fill('Noto Sans Hebrew', 14).fill);
  // The table's numbers, by name in any case; a stand-in's for a font Google
  // Fonts does not serve; the defaults for a font it does not have.
  assert.deepEqual({ ...ctx.slidesFontMetrics_('noto sans hebrew', true) }, { advance: 0.4354, line: 1.36 });
  assert.deepEqual({ ...ctx.slidesFontMetrics_('Arial', false) }, { ...ctx.slidesFontMetrics_('Arimo', false) });
  assert.deepEqual({ ...ctx.slidesFontMetrics_('Verdana', true) }, { advance: 0.4354, line: 1.36 });
  assert.deepEqual({ ...ctx.slidesFontMetrics_('', false) }, { advance: 0.45, line: 1.36 });
  // A Latin-only font asked about Hebrew: the default advance, its own line height.
  assert.deepEqual({ ...ctx.slidesFontMetrics_('Roboto', true) }, { advance: 0.4354, line: 1.172 });
});

test('a single box: each paragraph and each line inside it rounds up to whole lines; marks add nothing', () => {
  const width = NEW_BOX.width;
  const one = ctx.slidesEstimateHeight_([{ text: 'Genesis 1:1', font: 'Noto Sans Hebrew', size: 14 }], width);
  assert.equal(one.lines, 1);
  near(one.height, 19.04, 0.001);
  // Three verses, a line break between them: three lines, not one.
  const verses = ctx.slidesEstimateHeight_([{ text: 'אב\nגד\nהו', font: 'Noto Sans Hebrew', size: 14 }], width);
  assert.equal(verses.lines, 3);
  assert.equal(verses.chars, 6);
  // Paragraphs in their own sizes add up: a title at 14, a credit at 8.
  const mixed = ctx.slidesEstimateHeight_([
    { text: 'Genesis 1:1', font: 'Noto Sans Hebrew', size: 14 },
    { text: 'JPS 1917', font: 'Noto Sans Hebrew', size: 8 },
  ], width);
  near(mixed.height, 1.36 * 14 + 1.36 * 8, 0.001);
  // Pointed and bare Hebrew take the same room.
  const pointed = ctx.slidesEstimateHeight_([{ text: 'בְּרֵאשִׁ֖ית '.repeat(120), font: 'Noto Sans Hebrew', size: 14 }], width);
  const bare = ctx.slidesEstimateHeight_([{ text: 'בראשית '.repeat(120), font: 'Noto Sans Hebrew', size: 14 }], width);
  assert.deepEqual({ ...pointed }, { ...bare });
  // No size given: the default a new box is set at.
  assert.equal(ctx.slidesEstimateHeight_([{ text: 'x' }], width).height, ctx.slidesFontMetrics_('Arial', false).line * 14);
});

test('two columns: about 430 characters a column at the reference', () => {
  const options = { tableWidth: REF.width, tableHeight: REF.height, columns: 2, advance: REF.advance, line: REF.line, size: REF.size, warningChars: '1000' };
  // w = (W - (n + 1) * border) / n - 2 * cellPadH
  near(ctx.slidesTableColumnTextWidth_(REF.width, 2), (705.6 - 3) / 2 - 14.4, 1e-9);
  // The title row is one line and its padding; the text gets the rest, less padding.
  near(ctx.slidesTableTitleRowHeight_(REF.line, REF.size), 19.04 + 14.4, 1e-9);
  near(ctx.slidesTableUsableHeight_(REF.height, 33.44), 390.6 - 33.44 - 14.4, 1e-9);
  near(ctx.slidesTableColumnLimit_(options), 430, 5);
});

test('three columns: about 280 characters a column at the reference', () => {
  const options = { tableWidth: REF.width, tableHeight: REF.height, columns: 3, advance: REF.advance, line: REF.line, size: REF.size, warningChars: '1000' };
  near(ctx.slidesTableColumnTextWidth_(REF.width, 3), (705.6 - 4) / 3 - 14.4, 1e-9);
  near(ctx.slidesTableColumnLimit_(options), 280, 5);
  // The limit follows the setting: twice the value, twice the characters.
  near(ctx.slidesTableColumnLimit_({ ...options, warningChars: '2000' }), 560, 10);
  // A column is never wider than one box: one column is under the single-box share.
  assert.ok(ctx.slidesTableColumnLimit_({ ...options, columns: 1 }) < 1000);
});

test('Line by line: a row is as tall as its tallest cell, and the rows are summed against the share', () => {
  // The reference font is not in the table under this name, so the defaults
  // (the reference's 0.4354 em and 1.36) apply: 52.5 characters a line in a
  // 2-column table.
  const font = 'Reference';
  const cell = (chars) => ({ text: he(chars), font, size: 14 });
  const options = { tableWidth: REF.width, tableHeight: REF.height, columns: 2, titleLine: REF.line, titleSize: REF.size, warningChars: '1000' };
  near(ctx.slidesCharsPerLine_(ctx.slidesTableColumnTextWidth_(REF.width, 2), 0.4354, 14), 52.5, 0.1);

  // One row: 40 characters beside 120. The tallest cell (3 lines) decides:
  // 3 * 19.04 + 14.4 of padding.
  const one = ctx.slidesLineByLineEstimate_([[cell(40), cell(120)]], options);
  near(one.rowHeights[0], 3 * 19.04 + 14.4, 1e-9);
  // The rows share the table's height less the title row.
  near(one.usableHeight, 390.6 - 33.44, 1e-9);
  near(one.limit, 0.455, 0.005);
  assert.equal(one.exceeds, false);

  // Two such rows fit under the share (143 pt of 162); three do not.
  const two = ctx.slidesLineByLineEstimate_([[cell(40), cell(120)], [cell(120), cell(40)]], options);
  near(two.height, 2 * (3 * 19.04 + 14.4), 1e-9);
  assert.equal(two.exceeds, false);
  const three = ctx.slidesLineByLineEstimate_([[cell(40), cell(120)], [cell(120), cell(40)], [cell(110), cell(110)]], options);
  assert.equal(three.exceeds, true);

  // Many short verses cost their padding: ten one-line rows are 334 pt.
  const short = ctx.slidesLineByLineEstimate_(Array.from({ length: 10 }, () => [cell(20), cell(20)]), options);
  near(short.height, 10 * (19.04 + 14.4), 1e-9);
  assert.equal(short.exceeds, true);
  // Three columns: narrower cells, more lines for the same verse.
  const narrow = ctx.slidesLineByLineEstimate_([[cell(120), cell(120), cell(120)]], { ...options, columns: 3 });
  assert.ok(narrow.rowHeights[0] > one.rowHeights[0]);
});

test('nothing here touches a service: the file names no SlidesApp, PropertiesService or UrlFetchApp call', () => {
  const source = fs.readFileSync('apps-script-slides/server/slides-capacity.gs', 'utf8')
    .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(source, /\b(SlidesApp|DocumentApp|PropertiesService|UrlFetchApp|HtmlService)\b/);
});
