// Inserting one source into the presentation: plan it (slides-plan.gs), find
// where it goes (slides-target.gs), estimate how much of that place it fills
// (slides-capacity.gs) and ask first when it is long, then write the text and
// style it.
//
// insertReference and insertReferenceVersions are the names the shared
// sidebar calls (core/sidebar/js/footer-actions.html); confirmSlidesInsert and
// cancelSlidesInsert are the length warning's (slides/overflow-warning.html);
// checkSlidesInsertOutcome is the sidebar overlay's
// (slides/sidebar-overlay.html). docs/rpc-surface-slides.json pins them.
//
// Not yet checked in a real presentation (docs/slides-addon.md).

var SLIDES_SEVERAL_TRANSLATIONS_MESSAGE_ =
  'Inserting several translations at once is not available in Slides yet. Select one translation and insert again.';
var SLIDES_INSERT_PENDING_NOTICE_ =
  'This source is long. Choose Insert anyway or Cancel in the dialog.';
var SLIDES_INSERT_EXPIRED_MESSAGE_ =
  'This insert is no longer waiting (it was answered, or ten minutes passed). Insert the source again from the sidebar.';

// ── The length warning ─────────────────────────────────────────────────────
// A dialog of the add-on's own, so its buttons can say what they do: Insert
// anyway, Cancel. A dialog cannot answer the call that opened it, so the
// insert is in two steps: insertReference keeps the plan it made (the user
// cache, ten minutes) and opens the dialog; Insert anyway calls
// confirmSlidesInsert with the plan's token. Nothing is written, and no box
// or slide is made, before that.

var SLIDES_PENDING_SECONDS_ = 600;
// CacheService holds 100 KB a value; pointed Hebrew is two to three bytes a
// character.
var SLIDES_PENDING_CHUNK_CHARS_ = 30000;

function slidesPendingKey_(token, part) {
  return 'slides_pending_insert_' + token + '_' + part;
}

/** Keep a plan until the dialog is answered. The borrowed-mark spans are left out: they are planned again at the target. */
function storePendingSlidesInsert_(plan) {
  var token = Utilities.getUuid();
  var json = JSON.stringify({
    ref: plan.ref,
    paragraphs: plan.paragraphs.map(function (paragraph) {
      return Object.assign({}, paragraph, { spans: paragraph.spans.filter(function (span) { return !span.lent; }) });
    })
  });
  var values = {};
  var parts = 0;
  for (var at = 0; at < json.length; at += SLIDES_PENDING_CHUNK_CHARS_) {
    values[slidesPendingKey_(token, parts++)] = json.slice(at, at + SLIDES_PENDING_CHUNK_CHARS_);
  }
  values[slidesPendingKey_(token, 'parts')] = String(parts);
  CacheService.getUserCache().putAll(values, SLIDES_PENDING_SECONDS_);
  return token;
}

/** The kept plan, whole, or null: a missing part is no plan at all. */
function readPendingSlidesInsert_(token) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(String(token || ''))) return null;
  var cache = CacheService.getUserCache();
  var parts = Number(cache.get(slidesPendingKey_(token, 'parts')));
  if (!(parts > 0) || parts > 200) return null;
  var keys = [];
  for (var i = 0; i < parts; i++) keys.push(slidesPendingKey_(token, i));
  var stored = cache.getAll(keys);
  var json = '';
  for (var k = 0; k < keys.length; k++) {
    if (typeof stored[keys[k]] !== 'string') return null;
    json += stored[keys[k]];
  }
  try {
    var plan = JSON.parse(json);
    return plan && Array.isArray(plan.paragraphs) ? plan : null;
  } catch (error) {
    return null;
  }
}

// ── What became of a long insert ───────────────────────────────────────────
// The sidebar is answered {pending: true} before the reader has chosen, so it
// asks afterwards (checkSlidesInsertOutcome) whether the source went in, to
// record it in the Session Library. Insert anyway marks the token "writing"
// before it takes the plan, then "inserted" once the text is written; so
// while the plan or the mark is there the answer is "not yet", and with
// neither the insert was cancelled, failed or ran out of time.

function slidesOutcomeKey_(token) {
  return 'slides_insert_outcome_' + token;
}

function isSlidesInsertToken_(token) {
  return /^[A-Za-z0-9-]{8,64}$/.test(String(token || ''));
}

/**
 * Whether a long insert's source went in, for the sidebar that sent it.
 * @param {string} token  the pending answer's pendingToken
 * @return {?string} null while it waits or is being written; "inserted" once
 *     (the mark is then removed); "gone" when it was cancelled, failed or
 *     expired, or for a token that never was.
 */
function checkSlidesInsertOutcome(token) {
  if (!isSlidesInsertToken_(token)) return 'gone';
  var cache = CacheService.getUserCache();
  var outcome = cache.get(slidesOutcomeKey_(token));
  if (outcome === 'inserted') {
    cache.remove(slidesOutcomeKey_(token));
    return 'inserted';
  }
  if (outcome === 'writing' || cache.get(slidesPendingKey_(token, 'parts')) !== null) return null;
  return 'gone';
}

function clearPendingSlidesInsert_(token) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(String(token || ''))) return;
  var cache = CacheService.getUserCache();
  var parts = Number(cache.get(slidesPendingKey_(token, 'parts')));
  var keys = [slidesPendingKey_(token, 'parts')];
  for (var i = 0; i < parts && i < 200; i++) keys.push(slidesPendingKey_(token, i));
  cache.removeAll(keys);
}

/**
 * The estimate as the dialog states it: the count, the lines, the share of
 * the place's height (null when the place reports no height), and the setting
 * it passed.
 */
function slidesOverflowSummary_(estimate, warningChars) {
  return {
    chars: Math.round(estimate.chars),
    lines: Math.round(estimate.lines),
    sharePercent: isFinite(estimate.fill) ? Math.round(estimate.fill * 100) : null,
    fits: isFinite(estimate.fill) && estimate.fill <= 1,
    settingChars: normalizeSlidesWarningChars_(warningChars),
    settingPercent: Math.round(estimate.limit * 100)
  };
}

function showSlidesOverflowDialog_(token, estimate, warningChars) {
  var template = HtmlService.createTemplateFromFile('slides/overflow-warning');
  template.appConfigJson = toEmbeddedJson_(getUiAppConfig_('slides-overflow-warning', 'dialog', {
    token: token,
    estimate: slidesOverflowSummary_(estimate, warningChars)
  }));
  SlidesApp.getUi().showModalDialog(template.evaluate().setWidth(440).setHeight(240), 'This source is long');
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
 * When the source is estimated to overfill its place, nothing is inserted:
 * the plan is kept, the length warning opens, and the answer is
 * {pending: true, pendingToken} with a notice. confirmSlidesInsert finishes
 * it; checkSlidesInsertOutcome(pendingToken) says whether it did.
 *
 * @param {Object} data    the resolved Sefaria payload (required)
 * @param {Object} [opts]  the sidebar's options; see buildSlidesInsertPlan_.
 *                         opts.sessionId reads the fonts from the sidebar's
 *                         session overrides.
 * @return {{notice: string, pending: (boolean|undefined), pendingToken: (string|undefined)}}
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
  if (estimate.exceeds) {
    var token = storePendingSlidesInsert_(plan);
    showSlidesOverflowDialog_(token, estimate, prefs.slides_insert_warning_chars);
    // The sidebar asks with this token whether the source went in.
    return { notice: SLIDES_INSERT_PENDING_NOTICE_, pending: true, pendingToken: token };
  }

  writeSlidesPlan_(target.open(), plan);
  return { notice: target.notice };
}

/**
 * Insert anyway: write the plan the length warning was shown for. The place
 * is found again (the dialog is modal, so the selection is the one the
 * estimate was made for), and the plan is used once.
 * @param {string} token  from the dialog
 */
function confirmSlidesInsert(token) {
  var plan = readPendingSlidesInsert_(token);
  if (!plan) throw new Error(SLIDES_INSERT_EXPIRED_MESSAGE_);
  var cache = CacheService.getUserCache();
  // "Not yet" for the sidebar from here until the text is written.
  cache.put(slidesOutcomeKey_(token), 'writing', SLIDES_PENDING_SECONDS_);
  clearPendingSlidesInsert_(token);
  var target;
  try {
    target = resolveSlidesInsertTarget_(SlidesApp.getActivePresentation(), getPreferences().slides_insert_target);
    plan.paragraphs.forEach(function (paragraph) { slidesAddMarkFallback_(paragraph, target.context.font); });
    writeSlidesPlan_(target.open(), plan);
  } catch (error) {
    cache.remove(slidesOutcomeKey_(token));
    throw error;
  }
  cache.put(slidesOutcomeKey_(token), 'inserted', SLIDES_PENDING_SECONDS_);
  return { notice: target.notice };
}

/** Cancel: forget the plan. Nothing was written. */
function cancelSlidesInsert(token) {
  clearPendingSlidesInsert_(token);
  return true;
}

/**
 * The sidebar's insert for several translations of one passage. Not built for
 * Slides yet: with one translation picked the sidebar calls insertReference.
 */
function insertReferenceVersions(ref, opts) {
  throw new Error(SLIDES_SEVERAL_TRANSLATIONS_MESSAGE_);
}
