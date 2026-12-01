// What one source looks like in a slide, as data: the paragraphs in order,
// each with its text, direction, base style and the styled stretches inside
// it. Pure: no SlidesApp. server/slides-insert.gs writes a plan into a text
// range, and the overflow estimate reads the same plan, so what is measured is
// what is inserted.
//
// The words, the title, the credits and the transliteration come from the
// code shared with the Docs add-on (core/: insertion-content.gs,
// text-processing.gs, source-text.gs, hebrew-fonts.gs). What is the Slides
// add-on's own is the shape: a source is paragraphs in one text box, so Both
// is always stacked (the Hebrew, then the translation). Side-by-side columns
// and Line by line need a table, which is Phase 3.
//
// A paragraph of a plan:
//   role   the typography role it was styled from (hebrew, translation,
//          transliteration, a title role, citation)
//   text   may hold "\n" (one line per verse): Slides makes each a paragraph,
//          and all of them take this entry's direction and style
//   rtl    true for Hebrew
//   base   {font, size, bold, italic, underline, color, background} for the
//          whole text; font "" and size null mean "as the text there is"
//   link   a URL for the whole text (a linked title), or ""
//   spans  [{start, end, ...}] within the text, end inclusive, applied in
//          order over the base: bold / italic / underline (only ever turned
//          on), color, background, font, baseline ("SUPERSCRIPT" /
//          "SUBSCRIPT"), link

/** A typography role as a plan's base style; the role's style flags decide bold, italic and underline. */
function slidesRoleStyle_(role, fallback) {
  var r = role || fallback || {};
  var style = String(r.style || 'normal');
  var flags = style === 'normal' ? [] : style.split(',').map(function (flag) { return flag.trim().toLowerCase(); });
  return {
    font: r.font || '',
    size: Number(r.size) > 0 ? Number(r.size) : null,
    bold: flags.indexOf('bold') >= 0,
    italic: flags.indexOf('italic') >= 0,
    underline: flags.indexOf('underline') >= 0,
    color: r.color || '',
    background: r.background || ''
  };
}

/** One emphasis mapping (the user's "bold becomes...") as a span over [start, end]. */
function slidesEmphasisSpan_(start, end, mapping) {
  if (!mapping || end < start) return null;
  var flags = String(mapping.style || '').split(',')
    .map(function (flag) { return flag.trim().toLowerCase(); }).filter(Boolean);
  var span = { start: start, end: end };
  if (flags.indexOf('bold') >= 0) span.bold = true;
  if (flags.indexOf('italic') >= 0) span.italic = true;
  if (flags.indexOf('underline') >= 0) span.underline = true;
  if (mapping.color) span.color = mapping.color;
  if (mapping.background) span.background = mapping.background;
  if (mapping.font) span.font = mapping.font;
  return Object.keys(span).length > 2 ? span : null;
}

/**
 * Add the spans that set the Hebrew marks a font lacks in a Noto Hebrew
 * (planHebrewMarkFallback_), last, so they see the final fonts.
 * @param {string} inheritedFont  the font the text is in when the paragraph
 *        names none ("" = not known: those marks are left alone)
 */
function slidesAddMarkFallback_(paragraph, inheritedFont) {
  var fontRuns = paragraph.spans.filter(function (span) { return span.font; })
    .map(function (span) { return { start: span.start, end: span.end, font: span.font }; });
  planHebrewMarkFallback_(paragraph.text, paragraph.base.font || inheritedFont || '', fontRuns)
    .forEach(function (lend) {
      paragraph.spans.push({ start: lend.start, end: lend.end, font: lend.font, lent: true });
    });
  return paragraph;
}

function slidesTitleParagraph_(text, typography, linked, language, url, rtl) {
  var roleName = titleRoleName_(linked, language, typography);
  return {
    role: roleName,
    text: String(text == null ? '' : text).replace(/[\n\r\u000b]+/g, ' ').trim(),
    rtl: rtl === true,
    base: slidesRoleStyle_(typography.roles[roleName]),
    link: linked ? url : '',
    spans: []
  };
}

/**
 * A Hebrew or translation paragraph: the words and emphasis the shared
 * source-text processor gives for these options, through the user's emphasis
 * mapping, with superscripts and subscripts kept.
 */
function slidesBodyParagraph_(html, sourceOptions, typography, roleName, rtl) {
  var rendered = processSourceText_(Array.isArray(html) ? html.join('') : html, sourceOptions);
  var text = String(rendered.text || '').replace(/[\s\u000b]+$/, '');
  var emphasisMap = typography.emphasisMap || DEFAULT_EMPHASIS_MAP_;
  var spans = [];
  (rendered.runs || []).forEach(function (run) {
    var end = Math.min(run.end, text.length - 1);
    if (end < run.start) return;
    if (run.bold) { var bold = slidesEmphasisSpan_(run.start, end, emphasisMap.bold); if (bold) spans.push(bold); }
    if (run.italic) { var italic = slidesEmphasisSpan_(run.start, end, emphasisMap.italic); if (italic) spans.push(italic); }
    if (run.script === 'sup' || run.script === 'sub') {
      spans.push({ start: run.start, end: end, baseline: run.script === 'sup' ? 'SUPERSCRIPT' : 'SUBSCRIPT' });
    }
  });
  return { role: roleName, text: text, rtl: rtl === true, base: slidesRoleStyle_(typography.roles[roleName]), link: '', spans: spans };
}

function slidesPlainParagraph_(text, typography, roleName) {
  return {
    role: roleName,
    text: String(text == null ? '' : text).replace(/[\s\u000b]+$/, ''),
    rtl: false,
    base: slidesRoleStyle_(typography.roles[roleName]),
    link: '',
    spans: []
  };
}

/** Edition credits or the citation: compact lines in the citation style, each linked field its own span. */
function slidesCreditParagraph_(lines, typography) {
  var credit = attributionParagraphPlan_(lines);
  if (!credit.text) return null;
  return {
    role: 'citation',
    text: credit.text,
    rtl: false,
    // The fixed look credits have always had (8 pt italic), unless the
    // Citation style says otherwise.
    base: slidesRoleStyle_(typography.roles.citation, { size: 8, style: 'italic' }),
    link: '',
    spans: credit.links.map(function (link) { return { start: link.start, end: link.end, link: link.url }; })
  };
}

/**
 * The plan for one source.
 *
 * `opts` are the options the sidebar sends to insertReference, the same the
 * Docs add-on reads (apps-script/server/insertion.gs): singleLanguage,
 * pasukPreference, preferredTitle, includeTranslationSourceInfo,
 * insertSefariaLink, insertHebrewSefariaLink, includeTransliteration,
 * transliterationScheme, insertCitationOnly, sourceEmphasisMode,
 * sourceNotesMode. bilingualLayout, alignedRows and transliterationPosition
 * are not read: there are no columns here.
 *
 * Throws, before anything is written, when an explicitly requested language
 * has no words to insert (resolveInsertLanguage_).
 *
 * @param {Object} data        the resolved Sefaria payload, as the sidebar holds it
 * @param {Object} typography  getTypographySettings(...)
 * @param {Object} prefs       getPreferences()
 * @param {{font: string}} [context]  the font of the text at the target ("" = not known)
 * @return {{ref: string, language: (string|undefined), paragraphs: Array<Object>}}
 */
function buildSlidesInsertPlan_(data, opts, typography, prefs, context) {
  var options = opts || {};
  if (!data || !data.ref) {
    throw new Error('Unable to insert source: no resolved reference.');
  }
  if (options.sourceEmphasisMode) {
    typography.sourceEmphasisMode = normalizeSourceEmphasisMode_(options.sourceEmphasisMode);
  }
  if (options.sourceNotesMode !== undefined) {
    typography.sourceNotesMode = normalizeSourceNotesMode_(options.sourceNotesMode);
  }
  data = prepareSourceCommentaryData_(data, typography.sourceEmphasisMode);
  var singleLanguage = resolveInsertLanguage_(data, options.singleLanguage, typography);

  var pasukPreference = options.pasukPreference !== undefined ? options.pasukPreference : true;
  var includeLineMarkers = pasukPreference === true || pasukPreference === 'true';
  var includeTranslationSourceInfo = options.includeTranslationSourceInfo === true;
  var insertSefariaLink = options.insertSefariaLink === true;
  var insertHebrewSefariaLink = hebrewTitleLinked_(options);
  var title = options.preferredTitle ? options.preferredTitle : data.ref;

  // The segments as fetched: formatDataForPesukim joins them into one string.
  var segmentedData = Object.assign({}, data);
  data = formatDataForPesukim(data, includeLineMarkers);
  if (typeof data.heRef === 'string') {
    data = Object.assign({}, data, { heRef: decodeHTMLEntities(data.heRef) });
  }
  typography.sectionHeadingLines = data.sectionHeadingLines || [];

  var transliterator = transliteratorFor_(options.transliterationScheme, prefs || {}, data);
  var transliterationText = (options.includeTransliteration === true && data.he && singleLanguage !== 'en')
    ? transliterator.whole(segmentedData, data, includeLineMarkers)
    : '';
  var sefariaUrl = 'https://www.sefaria.org/' + encodeURIComponent(data.ref || '').replace(/%20/g, '_');

  var paragraphs = [];
  var add = function (paragraph) { if (paragraph && paragraph.text) paragraphs.push(paragraph); };

  if (singleLanguage !== 'en') {
    add(slidesTitleParagraph_(
      insertHebrewSefariaLink ? linkedTitleText_(data.heRef, data, 'he', typography) : data.heRef,
      typography, insertHebrewSefariaLink, 'he', sefariaUrl, true));
    add(slidesBodyParagraph_(data.he, sourceTextOptions_(data, typography, 'hebrew'), typography, 'hebrew', true));
    if (transliterationText) add(slidesPlainParagraph_(transliterationText, typography, 'transliteration'));
  }
  if (singleLanguage !== 'he') {
    add(slidesTitleParagraph_(
      insertSefariaLink ? linkedTitleText_(title, data, 'en', typography) : title,
      typography, insertSefariaLink, 'en', sefariaUrl, false));
    // The translation's text runs as its edition does (Sefaria's `direction`:
    // Yiddish, Arabic and Persian right to left), as in the Docs add-on. Its
    // title is the Latin reference and stays left to right.
    add(slidesBodyParagraph_(data.text, sourceTextOptions_(data, typography, 'translation'),
      typographyForTranslation_(typography, data), 'translation',
      sourceTranslationDirection_(segmentedData) === 'rtl'));
  }

  // Credit every edition that is actually inserted.
  var credits = [].concat(
    (includeTranslationSourceInfo && singleLanguage !== 'he') ? getEnglishAttributionLines(data, translationAttributionLine_) : [],
    (includeTranslationSourceInfo && singleLanguage !== 'en') ? getHebrewAttributionLines_(data) : []
  );
  add(slidesCreditParagraph_(credits, typography));
  if (options.insertCitationOnly === true || options.insertCitationOnly === 'true') {
    add(slidesCreditParagraph_(buildCitationLines(data, title, includeTranslationSourceInfo), typography));
  }

  var inheritedFont = (context && context.font) || '';
  paragraphs.forEach(function (paragraph) { slidesAddMarkFallback_(paragraph, inheritedFont); });
  return { ref: data.ref, language: singleLanguage, paragraphs: paragraphs };
}

/**
 * A plan's paragraphs as the estimate reads them: each in the font and size it
 * will be drawn in. A paragraph that names none takes the target's
 * (`context`), else the default a new box is given.
 */
function slidesPlanMeasure_(plan, context) {
  var fallbackFont = (context && context.font) || SLIDES_DEFAULT_FONT_;
  var fallbackSize = (context && Number(context.size) > 0) ? Number(context.size) : SLIDES_DEFAULT_FONT_SIZE_;
  return plan.paragraphs.map(function (paragraph) {
    return { text: paragraph.text, font: paragraph.base.font || fallbackFont, size: paragraph.base.size || fallbackSize };
  });
}
