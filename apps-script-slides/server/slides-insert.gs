// Inserting one source into the presentation: plan it (slides-plan.gs), find
// where it goes (slides-target.gs), estimate how much of that place it fills
// (slides-capacity.gs) and ask first when it is long, then write the text and
// style it.
//
// insertReference and insertReferenceVersions are the names the shared
// sidebar calls (core/sidebar/js/footer-actions.html); docs/rpc-surface-slides.json
// pins them.
//
// Not yet checked in a real presentation (docs/slides-addon.md).

var SLIDES_INSERT_CANCELLED_MESSAGE_ = 'You chose Cancel at the length warning, so nothing was inserted.';
var SLIDES_SEVERAL_TRANSLATIONS_MESSAGE_ =
  'Inserting several translations at once is not available in Slides yet. Select one translation and insert again.';

function slidesFormatCount_(value) {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** The length warning's words: the estimate, the setting it passed, and what inserting anyway does. */
function slidesOverflowMessage_(estimate, warningChars) {
  var fill = estimate.fill;
  var share = isFinite(fill) ? Math.round(fill * 100) : null;
  var lines = [
    'This source is about ' + slidesFormatCount_(estimate.chars) + ' characters (vowel points and cantillation marks not counted): an estimated ' +
      slidesFormatCount_(estimate.lines) + ' line' + (estimate.lines === 1 ? '' : 's') +
      (share == null ? '.'
        : share > 100 ? ', about ' + slidesFormatCount_(share) + '% of the height of the place it is going. It will not fit.'
          : ', about ' + slidesFormatCount_(share) + '% of the height of the place it is going.'),
    'Your warning is set at ' + slidesFormatCount_(normalizeSlidesWarningChars_(warningChars)) + ' characters, about ' +
      Math.round(estimate.limit * 100) + '% of a text box (Preferences).',
    'Text that does not fit runs past the bottom of the box. It is not split across slides.',
    'OK inserts it anyway. Cancel inserts nothing.'
  ];
  return lines.join('\n\n');
}

/** Ask before a long insert. True = insert anyway. */
function confirmSlidesOverflow_(estimate, warningChars) {
  var ui = SlidesApp.getUi();
  var answer = ui.alert('This source is long', slidesOverflowMessage_(estimate, warningChars), ui.ButtonSet.OK_CANCEL);
  return answer === ui.Button.OK;
}

/** Style one stretch of text from a base style or a span. */
function slidesApplyTextStyle_(textStyle, look, whole) {
  if (look.link) textStyle.setLinkUrl(look.link);
  if (look.font) textStyle.setFontFamily(look.font);
  if (look.size) textStyle.setFontSize(look.size);
  if (whole) {
    // The base decides all three, on or off: text typed after a bold word
    // would otherwise carry its bold into the source.
    textStyle.setBold(look.bold === true);
    textStyle.setItalic(look.italic === true);
    textStyle.setUnderline(look.underline === true);
    textStyle.setBaselineOffset(SlidesApp.TextBaselineOffset.NONE);
  } else {
    // A span only ever turns emphasis on.
    if (look.bold) textStyle.setBold(true);
    if (look.italic) textStyle.setItalic(true);
    if (look.underline) textStyle.setUnderline(true);
    if (look.baseline) textStyle.setBaselineOffset(SlidesApp.TextBaselineOffset[look.baseline]);
  }
  if (look.color) textStyle.setForegroundColor(look.color);
  if (look.background) textStyle.setBackgroundColor(look.background);
}

/**
 * Write a plan at an opened target and style it.
 *
 * The text goes in with one insert, a line break between the plan's
 * paragraphs (and one before the first, after existing text). Then each
 * paragraph gets its link, its base style and its direction, and each span its
 * own. In a box made for this insert, text with no size of its own is set at
 * SLIDES_DEFAULT_FONT_SIZE_, the size the estimate assumed.
 *
 * @param {{readText: function(): TextRange, offset: number, needsBreak: boolean, created: boolean}} opened
 * @param {{paragraphs: Array<Object>}} plan
 */
function writeSlidesPlan_(opened, plan) {
  var paragraphs = plan.paragraphs;
  if (!paragraphs.length) return;
  var lead = opened.needsBreak ? '\n' : '';
  opened.readText().insertText(opened.offset, lead + paragraphs.map(function (paragraph) { return paragraph.text; }).join('\n'));

  var full = opened.readText();
  var start = opened.offset + lead.length;
  paragraphs.forEach(function (paragraph) {
    var end = start + paragraph.text.length; // exclusive
    var range = full.getRange(start, end);
    var base = Object.assign({}, paragraph.base, { link: paragraph.link });
    if (!base.size && opened.created) base.size = SLIDES_DEFAULT_FONT_SIZE_;
    slidesApplyTextStyle_(range.getTextStyle(), base, true);
    range.getParagraphStyle().setTextDirection(paragraph.rtl
      ? SlidesApp.TextDirection.RIGHT_TO_LEFT
      : SlidesApp.TextDirection.LEFT_TO_RIGHT);
    paragraph.spans.forEach(function (span) {
      slidesApplyTextStyle_(full.getRange(start + span.start, start + span.end + 1).getTextStyle(), span, false);
    });
    start = end + 1;
  });
}

/**
 * Insert a resolved Sefaria source into the active presentation.
 *
 * @param {Object} data    the resolved Sefaria payload (required)
 * @param {Object} [opts]  the sidebar's options; see buildSlidesInsertPlan_.
 *                         opts.sessionId reads the fonts from the sidebar's
 *                         session overrides.
 * @return {{notice: string}}
 */
function insertReference(data, opts) {
  var options = opts || {};
  if (!data || !data.ref) {
    throw new Error('Unable to insert source: no resolved reference.');
  }
  var presentation = SlidesApp.getActivePresentation();
  var prefs = getPreferences();
  var typography = getTypographySettings(typographyPropertiesFor_(options));
  // Reads the selection; changes nothing.
  var target = resolveSlidesInsertTarget_(presentation, prefs.slides_insert_target);
  // Throws here, before anything is written, when a requested language has no words.
  var plan = buildSlidesInsertPlan_(data, options, typography, prefs, target.context);

  var estimate = slidesOverflowEstimate_(slidesPlanMeasure_(plan, target.context), target.usable, prefs.slides_insert_warning_chars);
  if (estimate.exceeds && !confirmSlidesOverflow_(estimate, prefs.slides_insert_warning_chars)) {
    throw new Error(SLIDES_INSERT_CANCELLED_MESSAGE_);
  }

  writeSlidesPlan_(target.open(), plan);
  return { notice: target.notice };
}

/**
 * The sidebar's insert for several translations of one passage. Not built for
 * Slides yet: with one translation picked the sidebar calls insertReference.
 */
function insertReferenceVersions(ref, opts) {
  throw new Error(SLIDES_SEVERAL_TRANSLATIONS_MESSAGE_);
}
