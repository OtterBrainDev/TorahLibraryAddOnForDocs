// How much text fits: the estimate behind the overflow warning.
//
// Pure arithmetic: no SlidesApp, no PropertiesService. Loaded in Node by
// test/tests/slides-capacity.test.js with font-metrics.gs (generated) and the
// shared preferences.gs (normalizeSlidesWarningChars_).
//
// The setting. "Warn before long inserts" (slides_insert_warning_chars) is a
// number of visible characters, 200 to 4000. It is defined at a reference:
// Noto Sans Hebrew 14 pt in a text box the size of a 16:9 slide (10 x 5.625 in)
// with 0.1 in insets, which holds about 2,200 visible characters. The value is
// turned into a share of that box, f = value / 2,200, and the warning asks
// whether the content's estimated height is more than f of the height its real
// target can use, in the font and size it will really be set in. So 1,000 (the
// default) warns at a little under half a box (45%), whatever the box and the
// font.
//
// The estimate. A character's width is the font's average advance (em) times
// the size; a line holds width / that, times 0.95 because lines break at
// spaces and so are never quite full; a line's height is the font's hhea line
// height (em) times the size. Advances and line heights come from the font
// files (FONT_METRICS_, tools/font-metrics). It is an estimate: Slides lays the
// text out itself, and nothing here has been compared with a real slide yet
// (docs/slides-addon.md lists the live checks).
//
// "Visible" characters are code points other than Unicode Mn, Me and Cf, so
// vowel points, cantillation marks and bidi controls do not count: they take
// no width.

var SLIDES_POINTS_PER_INCH_ = 72;
// 0.1 in: a text box's inset on each side (Slides' default), a new box's
// distance from each edge of the page, and a table cell's padding.
var SLIDES_INSET_PT_ = 7.2;
var SLIDES_WRAP_FACTOR_ = 0.95;
// A table's border lines, for the Phase 3 column widths.
var SLIDES_TABLE_BORDER_PT_ = 1;

// The reference the setting is defined at. The advance and the line height
// are the measured ones: what FONT_METRICS_ (generated from the font file)
// has for this font, so the reference and the estimate agree, and a value of
// N warns at N characters of running text in the reference box.
// test/tests/slides-capacity.test.js fails if the table and these numbers
// part. They are written out, not read from the table, because moving them
// changes what every stored setting means: that has to be a decision, not a
// side effect of regenerating the table.
var SLIDES_REFERENCE_ = {
  font: 'Noto Sans Hebrew',
  size: 14,
  advance: 0.4354,
  line: 1.36,
  pageWidth: 720,
  pageHeight: 405
};

// A font the table does not have (Verdana, a theme's own font): the
// reference's numbers for Hebrew, a middling Latin advance.
var SLIDES_DEFAULT_METRICS_ = { he: 0.4354, latin: 0.45, line: 1.36 };
// What text in a new box is taken to be when nothing says otherwise.
var SLIDES_DEFAULT_FONT_ = 'Arial';
var SLIDES_DEFAULT_FONT_SIZE_ = 14;

var SLIDES_INVISIBLE_RE_ = /[\p{Mn}\p{Me}\p{Cf}]/u;
var SLIDES_HEBREW_LETTER_RE_ = /[א-ת]/;

/** Visible characters: code points other than marks (Mn, Me) and format characters (Cf). */
function visibleCharCount_(text) {
  var count = 0;
  var source = String(text == null ? '' : text);
  for (var i = 0; i < source.length; i++) {
    var code = source.codePointAt(i);
    if (code > 0xFFFF) i++;
    if (!SLIDES_INVISIBLE_RE_.test(String.fromCodePoint(code))) count++;
  }
  return count;
}

/** Characters on one line `width` points wide. */
function slidesCharsPerLine_(width, advance, size) {
  if (!(width > 0) || !(advance > 0) || !(size > 0)) return 0;
  return width / (advance * size) * SLIDES_WRAP_FACTOR_;
}

/** Whole lines in `height` points. */
function slidesLinesThatFit_(height, line, size) {
  if (!(height > 0) || !(line > 0) || !(size > 0)) return 0;
  return Math.floor(height / (line * size) + 1e-9);
}

/** Visible characters a `width` x `height` text area holds. */
function slidesCapacity_(width, height, advance, line, size) {
  return slidesCharsPerLine_(width, advance, size) * slidesLinesThatFit_(height, line, size);
}

/** What a shape's text can use: its size less the inset on each side. */
function slidesUsableArea_(width, height) {
  return {
    width: Math.max(0, Number(width) - 2 * SLIDES_INSET_PT_),
    height: Math.max(0, Number(height) - 2 * SLIDES_INSET_PT_)
  };
}

/** The reference box's capacity: about 2,200 visible characters. */
function slidesReferenceCapacity_() {
  var area = slidesUsableArea_(SLIDES_REFERENCE_.pageWidth, SLIDES_REFERENCE_.pageHeight);
  return slidesCapacity_(area.width, area.height, SLIDES_REFERENCE_.advance, SLIDES_REFERENCE_.line, SLIDES_REFERENCE_.size);
}

/** The setting as a share of a box: f = value / reference capacity. */
function slidesFillFraction_(warningChars) {
  return normalizeSlidesWarningChars_(warningChars) / slidesReferenceCapacity_();
}

/**
 * A font's advance (for Hebrew or for Latin text) and line height, in em.
 * A font the table lacks, or one with no Hebrew measured, gets the defaults.
 */
function slidesFontMetrics_(font, hebrew) {
  var name = String(font || '').trim().toLowerCase();
  var entry = null;
  if (name && typeof FONT_METRICS_ !== 'undefined') {
    var names = Object.keys(FONT_METRICS_);
    for (var i = 0; i < names.length; i++) {
      if (names[i].toLowerCase() === name) { entry = FONT_METRICS_[names[i]]; break; }
    }
  }
  var key = hebrew ? 'he' : 'latin';
  return {
    advance: entry && entry[key] > 0 ? entry[key] : SLIDES_DEFAULT_METRICS_[key],
    line: entry && entry.line > 0 ? entry.line : SLIDES_DEFAULT_METRICS_.line
  };
}

/**
 * The height `paragraphs` take in a text area `width` points wide.
 *
 * @param {Array<{text: string, font: string, size: number}>} paragraphs  each
 *        in one font and size; a "\n" inside the text starts a new line
 * @return {{height: number, lines: number, chars: number}}
 */
function slidesEstimateHeight_(paragraphs, width) {
  var total = { height: 0, lines: 0, chars: 0 };
  (paragraphs || []).forEach(function (paragraph) {
    var size = Number(paragraph.size) > 0 ? Number(paragraph.size) : SLIDES_DEFAULT_FONT_SIZE_;
    var text = String(paragraph.text == null ? '' : paragraph.text);
    var metrics = slidesFontMetrics_(paragraph.font || SLIDES_DEFAULT_FONT_, SLIDES_HEBREW_LETTER_RE_.test(text));
    var perLine = slidesCharsPerLine_(width, metrics.advance, size);
    text.split(/[\n\r\u000b]/).forEach(function (part) {
      var chars = visibleCharCount_(part);
      var lines = perLine > 0 ? Math.max(1, Math.ceil(chars / perLine)) : 1;
      total.chars += chars;
      total.lines += lines;
      total.height += lines * metrics.line * size;
    });
  });
  return total;
}

/**
 * Whether `paragraphs` are estimated to take more of their target than the
 * setting allows.
 *
 * @param {{width: number, height: number}} usable  what the target's text can use
 * @param {*} warningChars  the stored slides_insert_warning_chars
 * @return {{chars: number, lines: number, height: number, usableHeight: number,
 *           fill: number, limit: number, exceeds: boolean}} fill and limit are
 *           shares of the usable height (fill may pass 1)
 */
function slidesOverflowEstimate_(paragraphs, usable, warningChars) {
  var content = slidesEstimateHeight_(paragraphs, usable.width);
  var limit = slidesFillFraction_(warningChars);
  var usableHeight = Math.max(0, Number(usable.height) || 0);
  return {
    chars: content.chars,
    lines: content.lines,
    height: content.height,
    usableHeight: usableHeight,
    fill: usableHeight > 0 ? content.height / usableHeight : Infinity,
    limit: limit,
    exceeds: content.height > limit * usableHeight
  };
}

// ── Tables (Phase 3: the arithmetic only; nothing inserts a table yet) ─────
//
// A source set side by side is a table: a title row, then the text, a column
// per language (and one for the transliteration when it has its own).

/** One column's text width: w = (W - (n + 1) * border) / n - 2 * cellPadH. */
function slidesTableColumnTextWidth_(tableWidth, columns, border, cellPadH) {
  var n = Math.max(1, Number(columns) || 1);
  var line = border === undefined ? SLIDES_TABLE_BORDER_PT_ : Number(border);
  var pad = cellPadH === undefined ? SLIDES_INSET_PT_ : Number(cellPadH);
  return Math.max(0, (Number(tableWidth) - (n + 1) * line) / n - 2 * pad);
}

/** A one-line title row's height: its line plus the cell's padding above and below. */
function slidesTableTitleRowHeight_(line, size, cellPadV) {
  var pad = cellPadV === undefined ? SLIDES_INSET_PT_ : Number(cellPadV);
  return line * size + 2 * pad;
}

/** What the text row can use: the table's height less the title row and the cell's padding. */
function slidesTableUsableHeight_(tableHeight, titleRowHeight, cellPadV) {
  var pad = cellPadV === undefined ? SLIDES_INSET_PT_ : Number(cellPadV);
  return Math.max(0, Number(tableHeight) - Number(titleRowHeight) - 2 * pad);
}

/**
 * The visible characters one column takes before the warning:
 * f * capacity(w, usable height).
 * @param {{tableWidth: number, tableHeight: number, columns: number,
 *          advance: number, line: number, size: number, warningChars: *}} options
 */
function slidesTableColumnLimit_(options) {
  var width = slidesTableColumnTextWidth_(options.tableWidth, options.columns, options.border, options.cellPadH);
  var height = slidesTableUsableHeight_(options.tableHeight,
    slidesTableTitleRowHeight_(options.line, options.size, options.cellPadV), options.cellPadV);
  return slidesFillFraction_(options.warningChars) *
    slidesCapacity_(width, height, options.advance, options.line, options.size);
}

/**
 * Line by line: a row per line of the source, each as tall as its tallest
 * cell. Row height = that cell's lines * line height + the cell's padding;
 * the warning asks whether the rows together pass f of the usable height.
 *
 * @param {Array<Array<{text: string, font: string, size: number}>>} rows  a
 *        row's cells, left to right
 * @param {{tableWidth: number, tableHeight: number, columns: number,
 *          titleLine: number, titleSize: number, warningChars: *}} options
 * @return {{rowHeights: Array<number>, height: number, usableHeight: number,
 *           limit: number, exceeds: boolean}}
 */
function slidesLineByLineEstimate_(rows, options) {
  var pad = options.cellPadV === undefined ? SLIDES_INSET_PT_ : Number(options.cellPadV);
  var width = slidesTableColumnTextWidth_(options.tableWidth, options.columns, options.border, options.cellPadH);
  var rowHeights = (rows || []).map(function (cells) {
    var tallest = 0;
    (cells || []).forEach(function (cell) {
      tallest = Math.max(tallest, slidesEstimateHeight_([cell], width).height);
    });
    return tallest + 2 * pad;
  });
  var height = rowHeights.reduce(function (sum, value) { return sum + value; }, 0);
  var titleRow = slidesTableTitleRowHeight_(
    options.titleLine > 0 ? options.titleLine : SLIDES_REFERENCE_.line,
    options.titleSize > 0 ? options.titleSize : SLIDES_REFERENCE_.size, pad);
  // The rows carry their own padding here, so only the title row comes off.
  var usableHeight = Math.max(0, Number(options.tableHeight) - titleRow);
  var limit = slidesFillFraction_(options.warningChars);
  return {
    rowHeights: rowHeights,
    height: height,
    usableHeight: usableHeight,
    limit: limit,
    exceeds: height > limit * usableHeight
  };
}
