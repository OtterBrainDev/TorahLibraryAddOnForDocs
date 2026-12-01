// Insertion module: inserting resolved references into Google Docs.
// Handles layout modes (bilingual, single-language), typography application,
// transliteration rendering, and rich-text HTML-to-Docs conversion.
// All functions called from menu.gs or client-side insertReference handlers.

/**
 * Read the emphasis (bold / italic) runs already present in a text element.
 *
 * Uses getTextAttributeIndices() rather than probing every character: it
 * returns only the offsets where formatting changes, so a passage with three
 * bolded phrases costs a handful of Apps Script calls instead of one per
 * character. Only runs that actually carry emphasis are returned — the absence
 * of emphasis is not something we need to restore.
 */
function captureEmphasisRuns_(text, length) {
  const runs = [];
  if (!text || !(length > 0)) {
    return runs;
  }

  let boundaries;
  try {
    boundaries = text.getTextAttributeIndices() || [];
  } catch (error) {
    return runs;
  }

  if (boundaries.indexOf(0) < 0) {
    boundaries = [0].concat(boundaries);
  }

  for (let i = 0; i < boundaries.length; i++) {
    const start = boundaries[i];
    const end = (i + 1 < boundaries.length ? boundaries[i + 1] : length) - 1;
    if (!(start >= 0) || end < start || end >= length) {
      continue;
    }
    let bold = false;
    let italic = false;
    try {
      bold = text.isBold(start) === true;
      italic = text.isItalic(start) === true;
    } catch (error) {
      continue;
    }
    if (bold || italic) {
      runs.push({ start: start, end: end, bold: bold, italic: italic });
    }
  }

  return runs;
}

// Line separators inside one inserted paragraph: insertRichTextFromHTML writes
// "\n" for <br> and formatDataForPesukim for each verse; Docs may report a
// soft break as \r or \u000b.
const EMPHASIS_ONLY_LINE_BREAK_ = /[\n\r\u000b]/;
// The "(3) " / "(ג) " marker formatDataForPesukim puts at the start of a line.
// It is ours, not the source's, so it is kept on any line that keeps words.
const EMPHASIS_ONLY_LINE_MARKER_ = /^[ \t]*\([^)\n\r\u000b]*\)[ \t]*/;
const EMPHASIS_ONLY_WORD_CHAR_ = /[\p{L}\p{N}]/u;
const EMPHASIS_ONLY_SPACE_ = /[ \t\u00a0]/;

/**
 * Plan the edits for Commentary → Drop (`only`; "Bold only" until 2026-11):
 * delete the commentary, keep the direct translation. Only bold decides:
 * Sefaria sets its direct translation in bold and the commentary around it
 * in plain text. Italics plays no part in the choice: it marks foreign and
 * transliterated words (Shema, teruma) in either, and stays on whatever text
 * is kept. The caller passes the bold runs (applyTypographyToParagraph). Pure,
 * so the rules are tested in Node (test/tests/source-emphasis-mode.test.js);
 * applyTextEdits_ carries the plan out on a Docs Text element.
 *
 * Per line of the paragraph:
 *   - a line with no bold at all is removed, with one line break;
 *     blank lines are left alone;
 *   - otherwise the line marker is kept, and every run of text that is not
 *     bold and contains a letter or digit is removed. Between two kept runs
 *     it becomes a single space, so the words don't join; before the first or
 *     after the last kept run it simply goes. Runs of only spaces and
 *     punctuation (", ", " — ") are kept.
 * A paragraph with no bold anywhere is left whole: there is nothing to
 * choose by, and removing it (the Hebrew Gemara has no bold) would lose the
 * text rather than filter it.
 * A line in `keepLines` (a spanning range's chapter headings, which are ours,
 * like the line markers) is kept whole.
 *
 * @param {string} fullText
 * @param {Array<{start: number, end: number}>} runs  The bold ranges, end
 *        inclusive (captureEmphasisRuns_).
 * @param {Array<string>} [keepLines]
 * @return {Array<{start: number, end: number, insert: string}>} Edits in
 *         descending order, so applying each leaves earlier offsets valid.
 *         `end < start` means insert only.
 */
function planEmphasisOnlyEdits_(fullText, runs, keepLines) {
  const text = String(fullText || '');
  const n = text.length;
  if (!n || !Array.isArray(runs) || !runs.length) return [];

  // A bolded bare space is markup noise, not emphasis: it must not make a
  // line count as emphasized.
  const keep = new Array(n).fill(false);
  let kept = 0;
  runs.forEach(function (run) {
    const from = Math.max(0, run.start);
    const to = Math.min(n - 1, run.end);
    if (!text.slice(from, to + 1).trim()) return;
    for (let i = from; i <= to; i++) keep[i] = true;
    kept++;
  });
  if (!kept) return [];

  const edits = [];
  const hasWordChar = function (from, to) {
    return EMPHASIS_ONLY_WORD_CHAR_.test(text.slice(from, to + 1));
  };

  // Split into lines; a line with words but no bold is removed.
  const lines = [];
  let lineStart = 0;
  while (lineStart <= n) {
    let lineEnd = lineStart; // exclusive
    while (lineEnd < n && !EMPHASIS_ONLY_LINE_BREAK_.test(text[lineEnd])) lineEnd++;
    let emphasized = false;
    for (let i = lineStart; i < lineEnd; i++) {
      if (keep[i]) { emphasized = true; break; }
    }
    const whole = Array.isArray(keepLines) && keepLines.indexOf(text.slice(lineStart, lineEnd).trim()) >= 0;
    lines.push({
      start: lineStart,
      end: lineEnd,
      emphasized: emphasized && !whole,
      removed: !emphasized && !whole && text.slice(lineStart, lineEnd).trim() !== ''
    });
    lineStart = lineEnd + 1;
  }

  // Each run of removed lines goes with one line break: the one after it, or
  // at the end of the paragraph the one before it.
  for (let l = 0; l < lines.length; l++) {
    if (!lines[l].removed) continue;
    const first = l;
    while (l + 1 < lines.length && lines[l + 1].removed) l++;
    if (l + 1 < lines.length) {
      edits.push({ start: lines[first].start, end: lines[l + 1].start - 1, insert: '' });
    } else {
      edits.push({ start: Math.max(0, lines[first].start - 1), end: lines[l].end - 1, insert: '' });
    }
  }

  lines.forEach(function (line) {
    if (!line.emphasized) return;
    const lineEnd = line.end;
    const marker = EMPHASIS_ONLY_LINE_MARKER_.exec(text.slice(line.start, lineEnd));
    const contentStart = line.start + (marker ? marker[0].length : 0);
    let i = contentStart;
    while (i < lineEnd) {
      if (keep[i]) { i++; continue; }
      const gapStart = i;
      while (i < lineEnd && !keep[i]) i++;
      const gapEnd = i - 1;
      if (!hasWordChar(gapStart, gapEnd)) continue;

      const interior = gapStart > contentStart && gapEnd < lineEnd - 1;
      const spacedAlready = interior &&
        (EMPHASIS_ONLY_SPACE_.test(text[gapStart - 1]) || EMPHASIS_ONLY_SPACE_.test(text[gapEnd + 1]));
      if (!interior || spacedAlready) {
        edits.push({ start: gapStart, end: gapEnd, insert: '' });
        continue;
      }
      // Keep one of the gap's own spaces rather than inserting one, so the
      // separator doesn't inherit the emphasis of the run before it.
      let space = -1;
      for (let k = gapStart; k <= gapEnd; k++) {
        if (EMPHASIS_ONLY_SPACE_.test(text[k])) { space = k; break; }
      }
      if (space < 0) {
        edits.push({ start: gapStart, end: gapEnd, insert: ' ' });
      } else {
        if (space < gapEnd) edits.push({ start: space + 1, end: gapEnd, insert: '' });
        if (space > gapStart) edits.push({ start: gapStart, end: space - 1, insert: '' });
      }
    }
  });

  // Ranges never overlap: removed lines and gaps inside kept lines are
  // disjoint, and the blocks above are maximal.
  return edits.sort(function (a, b) { return b.start - a.start; });
}

/** Carry out planEmphasisOnlyEdits_ on a Docs Text element. */
function applyTextEdits_(text, edits) {
  for (let i = 0; i < edits.length; i++) {
    const edit = edits[i];
    if (edit.end >= edit.start) text.deleteText(edit.start, edit.end);
    if (edit.insert) text.insertText(edit.start, edit.insert);
  }
}

/**
 * Apply one emphasis mapping to a range. Only ever turns formatting ON, so the
 * baseline style applied across the paragraph still governs everywhere the
 * source said nothing.
 */
function applyEmphasisMapping_(text, start, end, mapping) {
  if (!mapping || end < start) {
    return;
  }

  const flags = String(mapping.style || '')
    .split(',')
    .map(function (flag) { return flag.trim().toLowerCase(); })
    .filter(Boolean);

  if (flags.indexOf('bold') >= 0) text.setBold(start, end, true);
  if (flags.indexOf('italic') >= 0) text.setItalic(start, end, true);
  if (flags.indexOf('underline') >= 0) text.setUnderline(start, end, true);

  if (mapping.color) text.setForegroundColor(start, end, mapping.color);
  if (mapping.background) text.setBackgroundColor(start, end, mapping.background);
  if (mapping.font) text.setFontFamily(start, end, mapping.font);
}

/**
 * Apply the user's font family / size / style / colour to a whole paragraph.
 *
 * @param {Paragraph} paragraph
 * @param {string} font
 * @param {number} size
 * @param {string} style               Comma-separated flags, or "normal".
 * @param {Object} [opts]
 * @param {string} [opts.color]        Foreground colour, "#rrggbb". Omitted or
 *                                     null leaves the existing colour alone.
 * @param {string} [opts.background]   Background colour, same convention.
 * @param {boolean} [opts.preserveSourceEmphasis=false]
 *        Opt in for paragraphs whose text came from Sefaria markup. The style
 *        flags are applied as the BASELINE across the paragraph, then the
 *        bold/italic runs the source specified are re-rendered on top via
 *        `opts.emphasisMap` — unless `opts.sourceEmphasisMode` says otherwise. Without this, `setBold(0, len - 1, false)`
 *        flattened every run that `insertRichTextFromHTML` had just set —
 *        which is why the Steinsaltz Talmud lost the bolding that
 *        distinguishes the Talmud's own words from Steinsaltz's interpolated
 *        explanation. Titles and metadata lines deliberately do NOT opt in:
 *        their emphasis is ours, not the source's, and the user's style
 *        preference must stay authoritative there.
 * @param {string} [opts.sourceEmphasisMode="keep"]  The user's Commentary
 *        choice for an opted-in paragraph (normalizeSourceEmphasisMode_):
 *        "keep" (Default) as above; "discard" (Combine) drops the source's
 *        bold, so the translation and its commentary look the same, and keeps
 *        its italics; "only" (Drop) first removes the text the source did not
 *        set in bold (planEmphasisOnlyEdits_), then keeps the bold and italics
 *        on what is left. Italics is never dropped from text that stays.
 * @param {Object} [opts.emphasisMap]  {bold: mapping, italic: mapping}. When
 *        absent, source emphasis is re-asserted as itself.
 * @param {Array<string>} [opts.keepLines]  Lines "only" keeps whole
 *        (planEmphasisOnlyEdits_).
 * @param {boolean} [opts.markFallback]  Set the Hebrew marks the font lacks
 *        in a Noto Hebrew (planHebrewMarkFallback_). Every role paragraph
 *        does (applyRoleTypography_); it is not a setting.
 * @param {string} [opts.inheritedFont]  The font the text is in when `font`
 *        is empty (the document's Normal text font).
 */
function applyTypographyToParagraph(paragraph, font, size, style, opts) {
  if (!paragraph) {
    return;
  }

  const text = paragraph.editAsText();
  let len = text.getText().length;
  if (len <= 0) {
    return;
  }

  const options = opts || {};
  // Read from the typography bag at call time, never a module-scope cache —
  // see the `extendedGemaraPreference` row in docs/regression-log.md.
  // A paragraph that did not opt in (a title, a metadata line) gets none of
  // the source's bold or italics back: its emphasis is ours.
  const emphasisMode = options.preserveSourceEmphasis
    ? normalizeSourceEmphasisMode_(options.sourceEmphasisMode)
    : null;
  let emphasisRuns = emphasisMode ? captureEmphasisRuns_(text, len) : [];

  // Bold is what separates the two: Sefaria's translations (Steinsaltz's
  // Talmud) set the translation itself in bold and the commentary around it
  // in plain text. Italics marks a foreign or transliterated word (Shema,
  // teruma) in either; it is kept wherever its text is kept, in every mode,
  // and never decides what is commentary.
  if (emphasisMode === "only" && emphasisRuns.length) {
    // Drop: the text that is not bold goes.
    const boldRuns = emphasisRuns.filter(function (run) { return run.bold; });
    applyTextEdits_(text, planEmphasisOnlyEdits_(text.getText(), boldRuns, options.keepLines));
    len = text.getText().length;
    if (len <= 0) {
      return;
    }
    emphasisRuns = captureEmphasisRuns_(text, len);
  } else if (emphasisMode === "discard") {
    // Combine: the bold goes, so the translation and its commentary look the
    // same; the italics stays.
    emphasisRuns = emphasisRuns
      .filter(function (run) { return run.italic; })
      .map(function (run) { return { start: run.start, end: run.end, bold: false, italic: true }; });
  }

  if (font) {
    text.setFontFamily(0, len - 1, font);
  }
  if (!isNaN(size) && size > 0) {
    text.setFontSize(0, len - 1, size);
  }

  const fontStyle = String(style || "normal");
  const flags = fontStyle === "normal" ? [] : fontStyle.split(",");
  text.setBold(0, len - 1, flags.indexOf("bold") >= 0);
  text.setItalic(0, len - 1, flags.indexOf("italic") >= 0);
  text.setUnderline(0, len - 1, flags.indexOf("underline") >= 0);

  if (options.color) {
    text.setForegroundColor(0, len - 1, options.color);
  }
  if (options.background) {
    text.setBackgroundColor(0, len - 1, options.background);
  }

  // Re-render what the source emphasized, through the user's mapping. The
  // default mapping is the identity (bold renders as bold), but a user can map
  // Sefaria's bold to a colour, a different font, or nothing at all.
  const emphasisMap = options.emphasisMap || DEFAULT_EMPHASIS_MAP_;
  for (let i = 0; i < emphasisRuns.length; i++) {
    const run = emphasisRuns[i];
    if (run.bold) {
      applyEmphasisMapping_(text, run.start, run.end, emphasisMap.bold);
    }
    if (run.italic) {
      applyEmphasisMapping_(text, run.start, run.end, emphasisMap.italic);
    }
  }

  // Last, so it sees the final fonts: the Hebrew marks this font has no glyph
  // for (cantillation, in most) are set in a Noto Hebrew. See hebrew-fonts.gs.
  if (options.markFallback) {
    const baseFont = font || options.inheritedFont || "";
    const fontRuns = [];
    for (let i = 0; i < emphasisRuns.length; i++) {
      const run = emphasisRuns[i];
      if (run.bold && emphasisMap.bold && emphasisMap.bold.font) fontRuns.push({ start: run.start, end: run.end, font: emphasisMap.bold.font });
      if (run.italic && emphasisMap.italic && emphasisMap.italic.font) fontRuns.push({ start: run.start, end: run.end, font: emphasisMap.italic.font });
    }
    applyHebrewMarkFallback_(text, planHebrewMarkFallback_(text.getText(), baseFont, fontRuns));
  }
}

// Identity mapping, used when a caller preserves emphasis without supplying a
// typography bag (keeps old behaviour for any call site that predates the map).
const DEFAULT_EMPHASIS_MAP_ = {
  bold: { style: 'bold', color: null, background: null, font: '' },
  italic: { style: 'italic', color: null, background: null, font: '' }
};

/**
 * The document's Normal text font (readDocumentBaseFont_), read once per
 * typography bag: what a paragraph with no font of its own is drawn in.
 */
function documentFontOf_(typography) {
  if (typography.documentFont === undefined) typography.documentFont = readDocumentBaseFont_();
  return typography.documentFont;
}

/**
 * Apply a named typography role (hebrew / translation / transliteration /
 * sourceTitle / sefariaLink) to a paragraph.
 *
 * This is the shape new code should use: it carries colour and background,
 * which the positional form cannot, and it keeps role lookup in one place.
 *
 * @param {Object} [overrides] {size, style, preserveSourceEmphasis}
 */
/**
 * The source-emphasis mode for one role's paragraph. The Commentary setting
 * is the translation's: Drop (`only`) picks its bold words (the Talmud's own
 * words in Steinsaltz) and Combine (`discard`) drops its bold, keeping its
 * italics.
 * The Hebrew's bold is a different thing (the Mishnah's opening word, the
 * Gemara's "גמ׳"), so every other role always keeps its own: `only` applied
 * there deleted nearly all of the Hebrew.
 */
function sourceEmphasisModeForRole_(typography, roleName) {
  // Already normalized (getTypographySettings, insertReference).
  if (roleName !== 'translation') return 'keep';
  return typography ? typography.sourceEmphasisMode : undefined;
}

function applyRoleTypography_(paragraph, typography, roleName, overrides) {
  const role = (typography && typography.roles && typography.roles[roleName]) || null;
  if (!role) {
    return;
  }
  const extra = overrides || {};
  applyTypographyToParagraph(
    paragraph,
    role.font,
    extra.size !== undefined ? extra.size : role.size,
    extra.style !== undefined ? extra.style : role.style,
    {
      color: role.color,
      background: role.background,
      preserveSourceEmphasis: extra.preserveSourceEmphasis === true,
      sourceEmphasisMode: extra.sourceTextProcessed ? "keep" : sourceEmphasisModeForRole_(typography, roleName),
      emphasisMap: typography ? typography.emphasisMap : null,
      keepLines: typography ? typography.sectionHeadingLines : null,
      // The Hebrew marks the font lacks are always borrowed from Noto
      // (hebrew-fonts.gs): the alternative is empty boxes.
      markFallback: true,
      // A title with a heading style and no font of its own is in the
      // heading's font, which is not looked up: its marks are left alone.
      inheritedFont: (!role.font &&
          !(isTitleRole_(roleName) && typography.titleHeading && typography.titleHeading !== "normal"))
        ? documentFontOf_(typography)
        : ""
    }
  );
}


/**
 * Language code of the translation in a Sefaria text payload. Sefaria files
 * many translations under "en" and marks the real language with a title
 * suffix ("... [fr]") or `actualLanguage`; the sidebar's normalizeLanguage
 * reads them the same way.
 */
function translationLanguageOf_(data) {
  if (!data) return "en";
  const title = String(data.versionTitle || "").trim();
  const versions = Array.isArray(data.versions) ? data.versions : [];
  const version = versions.filter(function (v) {
    return v && String(v.versionTitle || "").trim() === title && String(v.language || "").toLowerCase() !== "he";
  })[0] || null;
  const actual = String((version && version.actualLanguage) || data.actualLanguage || "").trim().toLowerCase();
  if (/^[a-z]{2,3}$/.test(actual) && actual !== "he") return actual;
  const suffix = /\[([a-z]{2,3})\]\s*$/i.exec(title);
  if (suffix && suffix[1].toLowerCase() !== "he") return suffix[1].toLowerCase();
  const declared = String((version && version.language) || "").trim().toLowerCase();
  return /^[a-z]{2,3}$/.test(declared) && declared !== "he" ? declared : "en";
}

/**
 * The typography bag to format one translation paragraph with: `typography`
 * itself, unless the translation's language has its own formatting, in which
 * case a copy whose translation role takes that language's font, size and
 * style (an empty font or size keeps the Translation one). Colours stay the
 * Translation role's.
 */
function typographyForTranslation_(typography, data) {
  const overrides = typography && typography.translationLanguages;
  const base = typography && typography.roles && typography.roles.translation;
  if (!overrides || !base) return typography;
  const entry = overrides[translationLanguageOf_(data)];
  if (!entry) return typography;
  const role = Object.assign({}, base, {
    font: entry.font || base.font,
    size: entry.size != null ? entry.size : base.size,
    style: entry.style || base.style
  });
  const roles = Object.assign({}, typography.roles, { translation: role });
  return Object.assign({}, typography, { roles: roles });
}

/**
 * Font family and size of the text where the user is inserting, for the
 * "match the document" typography default. Reads the paragraph holding the
 * cursor (or the start of the selection); if that is a heading or empty, the
 * nearest preceding body-text paragraph. Returns {font, size}, either of which
 * may be null — Docs reports null when the text just follows the Normal text
 * style, and leaving it unset gives the same result.
 */
function readSurroundingTextStyle_() {
  const doc = DocumentApp.getActiveDocument();
  let element = null;
  let offset = 0;
  const cursor = doc.getCursor();
  if (cursor) {
    element = cursor.getElement();
    offset = cursor.getOffset();
  } else {
    const selection = doc.getSelection();
    const ranges = selection ? selection.getRangeElements() : [];
    if (ranges.length) {
      element = ranges[0].getElement();
      offset = ranges[0].isPartial() ? ranges[0].getStartOffset() : 0;
    }
  }
  if (!element) return null;

  const isTextElement = element.getType() === DocumentApp.ElementType.TEXT;
  let paragraph = element;
  while (paragraph && !isBodyTextBlock_(paragraph)) {
    paragraph = paragraph.getParent ? paragraph.getParent() : null;
  }

  // Up to a screenful back; past that the "surrounding" text is not really
  // surrounding any more, and the Normal text style is the better answer.
  let charIndex = isTextElement ? offset - 1 : 0;
  for (let steps = 0; paragraph && steps < 20; steps++) {
    const text = paragraph.editAsText();
    const length = text.getText().length;
    if (length > 0 && isNormalTextParagraph_(paragraph)) {
      const at = Math.max(0, Math.min(length - 1, charIndex));
      const result = { font: text.getFontFamily(at), size: text.getFontSize(at) };
      // Ignore punctuation/marks when identifying the script at the insertion point.
      const source = text.getText();
      const before = source.slice(0, at + 1).match(/\p{L}(?![\s\S]*\p{L})/u);
      const after = source.slice(at + 1).match(/\p{L}/u);
      const letter = (before || after || [''])[0];
      if (/[\u05D0-\u05EA\u05F0-\u05F2\uFB1D-\uFB4F]/.test(letter)) result.hebrewContext = true;
      return result;
    }
    charIndex = Infinity; // earlier paragraphs: sample their last character
    do {
      paragraph = paragraph.getPreviousSibling();
    } while (paragraph && !isBodyTextBlock_(paragraph));
  }
  return null;
}

function isBodyTextBlock_(element) {
  const type = element.getType();
  return type === DocumentApp.ElementType.PARAGRAPH || type === DocumentApp.ElementType.LIST_ITEM;
}

function isNormalTextParagraph_(block) {
  try {
    return block.getHeading() === DocumentApp.ParagraphHeading.NORMAL;
  } catch (error) {
    return true;
  }
}

/** "heading1".."heading6" → DocumentApp.ParagraphHeading; anything else → null. */
function titleParagraphHeading_(titleHeading) {
  const match = /^heading([1-6])$/.exec(String(titleHeading || ''));
  return match ? DocumentApp.ParagraphHeading['HEADING' + match[1]] : null;
}

/**
 * The typography role of a title (getTypographySettings): the source
 * (Hebrew) title and the translation title each have their own style, and a
 * linked style used instead when the title is linked and its "Hyperlink
 * formatting override" is on (typography.linkFormatOverride; unset is on).
 */
function titleRoleName_(linked, language, typography) {
  const he = language === "he";
  const overrides = typography && typography.linkFormatOverride;
  const override = !overrides || overrides[he ? "he" : "en"] !== false;
  if (linked && override) return he ? "hebrewLink" : "sefariaLink";
  return he ? "hebrewTitle" : "sourceTitle";
}

/**
 * @param {boolean} linked    the title is linked to Sefaria
 * @param {string} [language] "he" for the source (Hebrew) title, which has
 *        fonts of its own; anything else is the translation title.
 */
function applyTitleTypography(paragraph, typography, linked, language) {
  // The heading goes on first, so any font/size the user set explicitly still
  // overrides the heading's look, and an empty one leaves it showing.
  const heading = titleParagraphHeading_(typography && typography.titleHeading);
  if (heading && paragraph && paragraph.setHeading) {
    paragraph.setHeading(heading);
  }
  // Titles deliberately do NOT preserve source emphasis: the bold/underline on
  // a title is applied by this add-on, so the user's title style stays
  // authoritative there.
  applyRoleTypography_(paragraph, typography, titleRoleName_(linked, language, typography));
}

function insertTransliterationParagraphAfter(doc, index, transliterationText, typography, ltr) {
  if (!transliterationText) {
    return;
  }
  let paragraph = doc.insertParagraph(index, transliterationText);
  paragraph.setLeftToRight(ltr !== false);
  paragraph.setAttributes({});
  applyRoleTypography_(paragraph, typography, 'transliteration');
}

function insertTransliterationIntoCell(cell, transliterationText, typography) {
  if (!cell || !transliterationText) {
    return;
  }
  let paragraph = cell.insertParagraph(cell.getNumChildren(), transliterationText);
  paragraph.setLeftToRight(true);
  paragraph.setAttributes({});
  applyRoleTypography_(paragraph, typography, 'transliteration');
}

// License destinations used by Sefaria's version panel. An edition's own
// license URL takes precedence when present.
const ATTRIBUTION_LICENSE_URLS_ = Object.freeze({
  'Public Domain': 'https://en.wikipedia.org/wiki/Public_domain',
  'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY': 'https://creativecommons.org/licenses/by/3.0/',
  'CC-BY-SA': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC-BY-NC': 'https://creativecommons.org/licenses/by-nc/4.0/',
  'CC-BY-NC-ND': 'https://creativecommons.org/licenses/by-nc-nd/4.0/'
});

function attributionUrl_(value) {
  const url = String(value || '').trim();
  return /^https?:\/\/[^\s/?#]+/i.test(url) && !/[\s\u0000-\u001f\u007f-\u009f]/.test(url) ? url : '';
}

function attributionLicensePart_(label, license, url) {
  const name = String(license || '').trim();
  const directUrl = attributionUrl_(name);
  const mapped = Object.prototype.hasOwnProperty.call(ATTRIBUTION_LICENSE_URLS_, name)
    ? ATTRIBUTION_LICENSE_URLS_[name] : '';
  return { text: name && !directUrl ? label + ': ' + name : label, url: attributionUrl_(url) || directUrl || mapped };
}

function translationAttributionLine_(edition) {
  const parts = [edition.versionTitle];
  if (edition.sourceDisplay) parts.push({ text: 'Source: ' + edition.sourceDisplay, url: attributionUrl_(edition.source) });
  if (edition.digitization) parts.push('Digitization: ' + edition.digitization);
  if (edition.license || attributionUrl_(edition.licenseUrl)) {
    parts.push(attributionLicensePart_('License', edition.license, edition.licenseUrl));
  }
  return parts;
}

/**
 * Write edition credits as compact lines, with optional links on individual
 * fields. Citation typography still applies to the paragraph.
 */
function insertAttributionParagraph(paragraph, attributionLines, typography) {
  let attributionText = '';
  const links = [];
  (attributionLines || []).forEach(function (line) {
    if (attributionText) attributionText += '\n';
    const parts = Array.isArray(line) ? line : [line];
    parts.forEach(function (part, i) {
      if (i) attributionText += ' · ';
      const text = String(typeof part === 'string' ? part : part.text).replace(/\s+/g, ' ').trim();
      const start = attributionText.length;
      attributionText += text;
      if (part.url && text) links.push({ start: start, end: attributionText.length - 1, url: part.url });
    });
  });
  if (!attributionText) return;

  paragraph.setText(attributionText);
  const attributionStyle = {};
  attributionStyle[DocumentApp.Attribute.ITALIC] = true;
  attributionStyle[DocumentApp.Attribute.FONT_SIZE] = 8;
  attributionStyle[DocumentApp.Attribute.BOLD] = false;
  attributionStyle[DocumentApp.Attribute.UNDERLINE] = false;
  paragraph.setAttributes(attributionStyle);
  paragraph.setLeftToRight(true);
  if (typography) applyRoleTypography_(paragraph, typography, 'citation');
  if (links.length) {
    const text = paragraph.editAsText();
    links.forEach(function (link) { text.setLinkUrl(link.start, link.end, link.url); });
  }
}

function getHebrewAttributionLines_(data) {
  const title = String((data && data.heVersionTitle) || '').trim();
  if (!title) return [];
  const parts = ['Hebrew: ' + title];
  const license = data.heLicense || data.heVersionLicense;
  const licenseUrl = data.heLicenseUrl || (data.sourceVersion && data.sourceVersion.licenseUrl);
  if (license || attributionUrl_(licenseUrl)) parts.push(attributionLicensePart_('License', license, licenseUrl));
  return [parts];
}

function buildCitationLines(data, preferredTitle, includeTranslationSourceInfo) {
  const citation = data || {};
  const title = String(preferredTitle || citation.ref || '').trim();
  const author = String(citation.author || citation.collectiveTitle || citation.authors || '').trim();
  const heading = [title, author && 'Author: ' + author].filter(Boolean);
  const editions = [];
  if (includeTranslationSourceInfo && citation.versionTitle) editions.push('Translation: ' + citation.versionTitle);
  if (includeTranslationSourceInfo && citation.versionSource) editions.push('Translation source: ' + citation.versionSource);
  if (citation.heVersionTitle) editions.push('Source edition: ' + citation.heVersionTitle);
  if (citation.heVersionSource) editions.push('Source edition URL: ' + citation.heVersionSource);
  const license = String(citation.license || citation.licenseName || citation.licenseString || '').trim();
  const heLicense = String(citation.heLicense || citation.heVersionLicense || '').trim();
  const licenseUrl = attributionUrl_(citation.licenseUrl || (citation.translationVersion && citation.translationVersion.licenseUrl));
  const heLicenseUrl = attributionUrl_(citation.heLicenseUrl || (citation.sourceVersion && citation.sourceVersion.licenseUrl));
  if ((license || licenseUrl) && (heLicense || heLicenseUrl) && (license !== heLicense || licenseUrl !== heLicenseUrl)) {
    editions.push(attributionLicensePart_('Translation license', license, licenseUrl));
    editions.push(attributionLicensePart_('Source edition license', heLicense, heLicenseUrl));
  } else if (license || heLicense || licenseUrl || heLicenseUrl) {
    editions.push(attributionLicensePart_('License', license || heLicense, licenseUrl || heLicenseUrl));
  }
  return [heading, editions].filter(function (parts) { return parts.length > 0; });
}

function insertCitationParagraph(doc, insertAtIndex, citationLines, typography) {
  if (!citationLines || !citationLines.length) return;
  const paragraph = doc.insertParagraph(insertAtIndex, '');
  insertAttributionParagraph(paragraph, citationLines, typography);
}

function buildLinkedTitleText(baseTitle, data, singleLanguage) {
  let safeTitle = String(baseTitle || '').trim();
  let modeLabel = singleLanguage === 'he' ? 'Hebrew' : (singleLanguage === 'en' ? 'Translation' : 'Bilingual');
  let versionLabel = '';

  if (singleLanguage === 'he') {
    versionLabel = String((data && data.heVersionTitle) || '').trim();
  } else if (singleLanguage === 'en') {
    versionLabel = String((data && data.versionTitle) || '').trim();
  } else {
    const enVersion = String((data && data.versionTitle) || '').trim();
    const heVersion = String((data && data.heVersionTitle) || '').trim();
    if (enVersion && heVersion) {
      versionLabel = `EN: ${enVersion}; HE: ${heVersion}`;
    } else {
      versionLabel = enVersion || heVersion;
    }
  }

  if (!versionLabel) {
    return `${safeTitle} (${modeLabel})`;
  }
  return `${safeTitle} (${modeLabel} • ${versionLabel})`;
}

/**
 * A linked title's text: with the label on ("Name the edition", per title,
 * in Preferences under that title's Title font button; unset is on), the
 * reference and the edition it links
 * to, as buildLinkedTitleText writes it; off, the reference alone, exactly as
 * the unlinked title reads. Only the text changes: the link and the linked
 * style are applied as before.
 */
function linkedTitleText_(baseTitle, data, language, typography) {
  const labels = typography && typography.linkEditionLabel;
  if (labels && labels[language] === false) return baseTitle;
  return buildLinkedTitleText(baseTitle, data, language);
}

/**
 * Insert a resolved Sefaria source into the active Google Doc.
 *
 * Signature is an options bag so callers don't have to remember the order of
 * nine positional booleans. The internal body still uses the same local
 * variable names that the pre-refactor positional signature used, which is
 * why the destructure is so explicit — it keeps the 350-line body stable
 * while fixing the ergonomics at the call site.
 *
 * @param {Object} data          Resolved Sefaria payload (required).
 * @param {Object} [opts]        Per-call display/layout overrides.
 * @param {string} [opts.singleLanguage]                "he" | "en" | undefined (bilingual).
 * @param {boolean|string} [opts.pasukPreference=true]  Include line markers.
 * @param {string|null} [opts.preferredTitle]           Override the title shown (e.g. "Bereishit").
 * @param {boolean} [opts.includeTranslationSourceInfo] Append translation attribution.
 * @param {string} [opts.bilingualLayout="he-right"]    Bilingual layout mode.
 * @param {boolean} [opts.alignedRows]                  "Line by line". Side-by-side layouts: one
 *                                                      table row per line (verse) instead of one
 *                                                      for the whole passage. Stacked: each line,
 *                                                      then its translation, down the page.
 *                                                      Omitted means the stored
 *                                                      `bilingual_aligned_rows`.
 * @param {boolean} [opts.insertSefariaLink]            Hyperlink the (translation) title to sefaria.org.
 * @param {boolean} [opts.insertHebrewSefariaLink]      Hyperlink the source (Hebrew) title; defaults to insertSefariaLink.
 * @param {boolean} [opts.includeTransliteration]       Include transliteration of the Hebrew.
 * @param {boolean} [opts.insertCitationOnly]           Insert just the citation title, no body.
 * @param {string} [opts.sourceEmphasisMode]            "keep" | "discard" | "only"; omitted
 *                                                      means the stored `source_emphasis_mode`.
 * @param {string} [opts.transliterationScheme]         Omitted means the stored `transliteration_scheme`.
 * @param {string} [opts.transliterationPosition]       Side-by-side layouts: "below" the Hebrew, or a
 *                                                      column of its own "left" or "right" of it;
 *                                                      omitted means the stored `transliteration_position`.
 * @param {boolean} [opts.preserveSelection]            Keep a selection and insert after it (default: replace it).
 * @param {Object}  [opts.insertAfterElement]           Insert after this element instead of at the cursor (server-side callers only).
 * @returns {{notice: string}} notice is non-empty when the insert went somewhere other than the cursor.
 */
/**
 * Where an insert reads its fonts from: the sidebar's session overrides
 * (opts.sessionId: the Layout tray's font pickers save there in the Texts
 * tab), Link Texts' "Customize this insertion" (opts.preferenceOverrides,
 * already sanitized), else the stored preferences (undefined).
 */
function typographyPropertiesFor_(options) {
  if (options && options.sessionId) return sidebarSessionPreferenceOverlay_(options.sessionId);
  if (options && options.preferenceOverrides) return preferenceOverlay_(options.preferenceOverrides);
  return undefined;
}

/**
 * Whether the source (Hebrew) title is linked: `insertHebrewSefariaLink`
 * when the caller sets it, else the same as the translation title, as both
 * titles were before they could be set apart.
 */
function hebrewTitleLinked_(options) {
  if (options && options.insertHebrewSefariaLink !== undefined) return options.insertHebrewSefariaLink === true;
  return !!(options && options.insertSefariaLink === true);
}

/**
 * Where the transliteration goes in the side-by-side layouts
 * (`transliteration_position`): "below" the Hebrew, in its cell, or a column
 * of its own "left" or "right" of the Hebrew's. Anything else is "below",
 * where it has always gone.
 */
function normalizeTransliterationPosition_(value) {
  const position = String(value == null ? "" : value).trim().toLowerCase();
  return (position === "left" || position === "right") ? position : "below";
}

/**
 * The transliteration as an insert writes it, for one payload: `scheme`
 * (the caller's), else the stored `transliteration_scheme`; the stored
 * "Double dagesh chazak" setting and letter overrides; a Tanakh text read
 * as Sefaria's Tanakh is pointed, every kamatz katan marked (U+05C7), unless
 * `transliteration_is_biblical_hebrew` is off.
 *   read(html)  - any Hebrew.
 *   whole(segmentedData, formattedData, includeLineMarkers) - the passage,
 *               read from the Hebrew as fetched (vowels kept, the Hebrew
 *               punctuation setting applied), with the Hebrew's line markers.
 *               `segmentedData` is the payload before formatDataForPesukim,
 *               `formattedData` after.
 *   line(pair)  - one line of buildAlignedLinePairs_ ("Line by line"), read
 *               from its own voweled Hebrew, with its line marker; empty for
 *               a chapter heading.
 *   title(data) - the transliteration column's title (transliterated-title.gs):
 *               Sefaria's Latin title for the Hebrew one where it has one,
 *               else the Hebrew title read with this scheme.
 */
function transliteratorFor_(scheme, prefs, data) {
  const settings = prefs || {};
  const schemeKey = scheme || settings.transliteration_scheme || "traditional";
  const isBiblicalHebrewText = settings.transliteration_is_biblical_hebrew !== "false" && !!data && data.type == "Tanakh";
  let overrideMap = {};
  try {
    overrideMap = JSON.parse(settings.transliteration_overrides || '{}') || {};
  } catch (error) {
    overrideMap = {};
  }
  const read = function (html) {
    // An annotation is not part of the text being read aloud. Remove marked
    // notes before the transliterator's tag stripping can turn them into
    // ordinary Hebrew words, independently of where printed Notes appear.
    const mainHtml = processSourceText_(html, { commentaryProfile: 'none', notesMode: 'omit' }).html;
    return transliterateHebrewHtmlPreservingBasicBreaks(mainHtml, schemeKey, {
      keepNiqqud: true,
      isBiblicalHebrew: isBiblicalHebrewText,
      // "Double dagesh chazak" (Preferences -> Transliteration Mapping), in every text.
      dageshMode: settings.transliteration_biblical_dagesh_mode === "none" || !settings.transliteration_biblical_dagesh_mode ? "none" : "forte",
      // The Name's spelling (Transliteration Mapping), in every style.
      divineName: settings.transliteration_divine_name || "",
      overrideMap: overrideMap
    });
  };
  return {
    read: read,
    whole: function (segmentedData, formattedData, includeLineMarkers) {
      const hebrew = segmentedData.pesukimFormatted === true ? formattedData.he
        : formatDataForPesukim(Object.assign({}, segmentedData, { he: transliterationSourceOf_(segmentedData) }), includeLineMarkers).he;
      const raw = hebrew ? read(hebrew) : "";
      if (!formattedData.lineMarkersApplied || !raw) return raw;
      return normalizeTransliterationLineMarkersToGematria(raw,
        (Array.isArray(formattedData.lineMarkerNumbers) && formattedData.lineMarkerNumbers.length)
          ? formattedData.lineMarkerNumbers
          : ((formattedData.sections && formattedData.sections[1]) ? formattedData.sections[1] : 1));
    },
    line: function (pair) {
      if (!pair || !pair.heRaw) return "";
      let lineTransliteration = read(pair.heRaw);
      if (pair.number != null) {
        lineTransliteration = "(" + gematriya(pair.number, { punctuate: false }) + ") " + lineTransliteration;
      }
      return lineTransliteration;
    },
    title: function (titleData) {
      return transliteratedTitle_(titleData, read, schemeKey);
    }
  };
}

/**
 * Stacked "Line by line" (`bilingual_aligned_rows`): each line of the source,
 * its transliteration, then its translation (each translation's, in order,
 * for a multi-translation insert), going down the page. A part a line lacks
 * (a segment one language doesn't have) is left out.
 *
 * Inserted last paragraph first, every one at `start`: a new Docs paragraph
 * takes its font and size from the paragraph before it, so in document order
 * each Hebrew line would take the font of the translation line above it (and
 * the reverse) wherever a font is left on "Match the document". This way
 * every line follows the same paragraph (the last title), as the text of a
 * one-block Stacked insert follows its title.
 *
 * @param {Array<{he: string, transliteration: string,
 *         translations: Array<{html: string, typography: Object, rtl: boolean}>}>} lines
 *        `rtl`: the translation's edition is right-to-left (Yiddish, Arabic).
 * @return {number} The index after the last paragraph inserted.
 */
function insertInterleavedLines_(doc, start, lines, typography) {
  const nullStyle = {};
  nullStyle[DocumentApp.Attribute.BOLD] = false;
  nullStyle[DocumentApp.Attribute.UNDERLINE] = false;
  const noUnderline = {};
  noUnderline[DocumentApp.Attribute.UNDERLINE] = false;

  const paragraphs = [];
  lines.forEach(function (line) {
    if (hasInsertableText_(line.he)) paragraphs.push({ role: 'hebrew', html: line.he, typography: typography, sourceOptions: line.sourceOptions });
    if (line.transliteration) paragraphs.push({ role: 'transliteration', text: line.transliteration });
    (line.translations || []).forEach(function (translation) {
      if (hasInsertableText_(translation.html)) {
        paragraphs.push({ role: 'translation', html: translation.html, typography: translation.typography || typography, sourceOptions: translation.sourceOptions, rtl: translation.rtl === true });
      }
    });
  });

  for (let i = paragraphs.length - 1; i >= 0; i--) {
    const part = paragraphs[i];
    if (part.role === 'transliteration') {
      insertTransliterationParagraphAfter(doc, start, part.text, typography, true);
      continue;
    }
    const paragraph = doc.insertParagraph(start, "");
    paragraph.setLeftToRight(part.role !== 'hebrew' && !part.rtl);
    paragraph.setAttributes(nullStyle);
    insertRichTextFromHTML(paragraph, part.html, part.sourceOptions);
    paragraph.setAttributes(noUnderline);
    applyRoleTypography_(paragraph, part.typography, part.role, { preserveSourceEmphasis: true, sourceTextProcessed: true });
  }
  return start + paragraphs.length;
}

/** Shared source-content options; only verified translation editions can drop words. */
function sourceTextOptions_(data, typography, role) {
  const settings = typography || {};
  const translation = role === 'translation';
  return {
    commentaryMode: translation ? settings.sourceEmphasisMode : 'keep',
    commentaryProfile: translation && !(data && data.commentaryPrepared)
      ? sourceCommentaryProfile_(data) : 'none',
    notesMode: settings.sourceNotesMode || 'separate',
    extendedGemara: settings.extendedGemara,
    keepLines: settings.sectionHeadingLines || [],
    stripBracketDelimiters: translation && !!(data && data.commentaryPunctuationStripped)
  };
}

// Check the words that the shared processor will actually insert, before
// numbering can make empty segments look nonempty or a target replaces text.
function hasSourceTextForInsertion_(value, sourceOptions) {
  if (Array.isArray(value)) return value.some(function (part) { return hasSourceTextForInsertion_(part, sourceOptions); });
  if (value === null || value === undefined) return false;
  return processSourceText_(value, sourceOptions).text.trim().length > 0;
}

function insertReference(data, opts) {
  const options = opts || {};
  let singleLanguage = options.singleLanguage;
  const pasukPreference = options.pasukPreference !== undefined ? options.pasukPreference : true;
  const preferredTitle = options.preferredTitle !== undefined ? options.preferredTitle : null;
  const includeTranslationSourceInfo = options.includeTranslationSourceInfo === true;
  const bilingualLayout = options.bilingualLayout || "he-right";
  const insertSefariaLink = options.insertSefariaLink === true;
  const insertHebrewSefariaLink = hebrewTitleLinked_(options);
  const includeTransliteration = options.includeTransliteration === true;
  const insertCitationOnly = options.insertCitationOnly === true;

  if (!data || !data.ref) {
    throw new Error("Unable to insert source: no resolved reference.");
  }

  const typography = getTypographySettings(typographyPropertiesFor_(options));
  // The sidebar's Commentary choice can override the stored one for this insert.
  if (options.sourceEmphasisMode) {
    typography.sourceEmphasisMode = normalizeSourceEmphasisMode_(options.sourceEmphasisMode);
  }
  if (options.sourceNotesMode !== undefined) {
    typography.sourceNotesMode = normalizeSourceNotesMode_(options.sourceNotesMode);
  }
  // Brackets are interpreted independently in each original verse. A bad
  // bracket in one verse cannot consume a neighbouring verse after joining.
  data = prepareSourceCommentaryData_(data, typography.sourceEmphasisMode);
  const hasHebrew = hasSourceTextForInsertion_(data.he, sourceTextOptions_(data, typography, 'hebrew'));
  const hasTranslation = hasSourceTextForInsertion_(data.text, sourceTextOptions_(data, typography, 'translation'));
  if (singleLanguage === 'he' && !hasHebrew) {
    throw new Error('No original text is available for this passage with these options. Choose Translation or Both in Display, or choose another source.');
  }
  if (singleLanguage === 'en' && !hasTranslation) {
    throw new Error('No translation text is available for this passage with these options. Choose Original or Both in Display, or choose another translation.');
  }
  if (!hasHebrew && !hasTranslation) {
    throw new Error('No text is available for this passage with these options. Choose another passage or change the insertion options.');
  }
  // Both uses the language that exists; an explicitly requested language
  // must never become an empty block or silently switch languages instead.
  if (!singleLanguage) {
    if (hasHebrew && !hasTranslation) singleLanguage = 'he';
    else if (hasTranslation && !hasHebrew) singleLanguage = 'en';
  }

  let title = (preferredTitle) ? preferredTitle : data.ref;
  const includeLineMarkers = pasukPreference === true || pasukPreference === 'true';
  // The segments as fetched: formatDataForPesukim joins them into one string,
  // and "one row per line" needs them apart.
  // A shallow copy keeps the fetched arrays (and the section names the
  // chapter headings use) after formatDataForPesukim replaces them on `data`.
  const segmentedData = Object.assign({}, data);
  data = formatDataForPesukim(data, includeLineMarkers);
  // heRef is inserted as plain text in most layouts, and Sefaria escapes
  // some titles (סידור רש&quot;י).
  if (typeof data.heRef === 'string') {
    data = Object.assign({}, data, { heRef: decodeHTMLEntities(data.heRef) });
  }
  // Side-by-side layouts are a table of their own; everything else is
  // paragraphs, which can also go inside a table cell. See insertion-target.gs.
  const createsTable = !singleLanguage && bilingualLayout !== "he-top";
  const target = resolveInsertionTarget_({
    layout: createsTable ? 'table' : 'paragraphs',
    // Unchanged from before: a selection is replaced unless the caller asks
    // to keep it (the linker's per-row insert, Insert from Selection's
    // keep-selection setting).
    replaceSelection: options.preserveSelection !== true && !options.insertAfterElement,
    anchor: options.insertAfterElement || null
  });
  let doc = target.container;
  let index = target.index;

  let headerStyle = {};
        headerStyle[DocumentApp.Attribute.BOLD] = true;
        headerStyle[DocumentApp.Attribute.UNDERLINE] = true;
  let nullStyle = {};
        nullStyle[DocumentApp.Attribute.BOLD] = false;
        nullStyle[DocumentApp.Attribute.UNDERLINE] = false;
  let noUnderline = {};
    noUnderline[DocumentApp.Attribute.UNDERLINE] = false;

  // Credit every edition that is actually inserted: the translation unless
  // this is a Hebrew-only insert, the Hebrew edition unless it is
  // translation-only.
  const shouldIncludeEnglishAttribution = includeTranslationSourceInfo && singleLanguage != "he";
  const shouldIncludeHebrewAttribution = includeTranslationSourceInfo && singleLanguage != "en";
  let attributionLines = [].concat(
    shouldIncludeEnglishAttribution ? getEnglishAttributionLines(data, translationAttributionLine_) : [],
    shouldIncludeHebrewAttribution ? getHebrewAttributionLines_(data) : []
  );
  typography.sectionHeadingLines = data.sectionHeadingLines || [];
  const currentPrefs = getPreferences();
  const alignedRowsSetting = (options.alignedRows !== undefined) ? options.alignedRows : currentPrefs.bilingual_aligned_rows;
  const alignedRows = alignedRowsSetting === true || alignedRowsSetting === 'true';
  const transliterationPosition = normalizeTransliterationPosition_(
    (options.transliterationPosition !== undefined) ? options.transliterationPosition : currentPrefs.transliteration_position);
  const transliterator = transliteratorFor_(options.transliterationScheme, currentPrefs, data);
  const transliterationText = (includeTransliteration && data.he)
    ? transliterator.whole(segmentedData, data, includeLineMarkers)
    : "";
  // "Line by line": one line's transliteration (transliteratorFor_).
  const transliterateLine = transliterator.line;
  const sefariaUrl = `https://www.sefaria.org/${encodeURIComponent(data.ref || '').replace(/%20/g, '_')}`;

  const shouldAppendCitation = (insertCitationOnly === true || insertCitationOnly === "true");
  const citationLines = shouldAppendCitation ? buildCitationLines(data, title, includeTranslationSourceInfo) : [];

  const appendCitationParagraph = (insertAtIndex) => {
    if (!shouldAppendCitation) return;
    insertCitationParagraph(doc, insertAtIndex, citationLines, typography);
  };

  let resolvedBilingualLayout = (singleLanguage) ? null : (bilingualLayout || "he-right");
  if (resolvedBilingualLayout !== "he-left" && resolvedBilingualLayout !== "he-top" && resolvedBilingualLayout !== "he-right") {
    resolvedBilingualLayout = "he-right";
  }

  // The translation's text runs as its edition does (Sefaria's `direction`):
  // Yiddish, Arabic and Persian right to left. Its title is the Latin
  // reference, so it stays left to right.
  const translationLtr = sourceTranslationDirection_(segmentedData) !== 'rtl';

  if (singleLanguage) {
    let ltr = (singleLanguage == "he") ? false : true;
    let titleText = (singleLanguage == "he") ? data.heRef : title;
    const titleLinked = (singleLanguage == "he") ? insertHebrewSefariaLink : insertSefariaLink;
    if (titleLinked) {
      titleText = linkedTitleText_(titleText, data, singleLanguage, typography);
    }
    let mainText = (singleLanguage == "he") ? data.he : data.text;

    doc.insertParagraph(index, titleText)
      .setAttributes(headerStyle)
      .setLeftToRight(ltr);
    let insertedTitle = doc.getChild(index).asParagraph();
    applyTitleTypography(insertedTitle, typography, titleLinked, singleLanguage);
    if (titleLinked) {
      insertedTitle.editAsText().setLinkUrl(sefariaUrl);
    }

    let mainTextParagraph = doc.insertParagraph(index+1, "");
    // nullStyle carries BOLD=false, so it has to land on the still-empty
    // paragraph. Applying it after insertRichTextFromHTML flattened the
    // source's own bold runs before they could be preserved.
    if (singleLanguage == "he") {
      mainTextParagraph.setAttributes(nullStyle);
    }
    insertRichTextFromHTML(mainTextParagraph, mainText, sourceTextOptions_(data, typography, singleLanguage === 'he' ? 'hebrew' : 'translation'));
    mainTextParagraph.setAttributes(noUnderline);
    mainTextParagraph.setLeftToRight(singleLanguage == "he" ? false : translationLtr);
    applyRoleTypography_(
      mainTextParagraph,
      singleLanguage == "he" ? typography : typographyForTranslation_(typography, data),
      singleLanguage == "he" ? 'hebrew' : 'translation',
      { preserveSourceEmphasis: true, sourceTextProcessed: true }
    );

    if (singleLanguage == "he" && transliterationText) {
      insertTransliterationParagraphAfter(doc, index + 2, transliterationText, typography, true);
    }

    let singleLanguageNextIndex = index + 2;

    if (singleLanguage == "he" && transliterationText) {
      singleLanguageNextIndex += 1;
    }

    if (attributionLines.length > 0) {
      let attributionParagraph = doc.insertParagraph(singleLanguageNextIndex, "");
      insertAttributionParagraph(attributionParagraph, attributionLines, typography);
      singleLanguageNextIndex += 1;
    }

    appendCitationParagraph(singleLanguageNextIndex);
  }
  else {
    const insertHebrewTitleAt = (at) => {
      doc.insertParagraph(at, insertHebrewSefariaLink ? linkedTitleText_(data.heRef, data, 'he', typography) : data.heRef)
        .setAttributes(headerStyle)
        .setLeftToRight(false);
      let hebTitleParagraph = doc.getChild(at).asParagraph();
      applyTitleTypography(hebTitleParagraph, typography, insertHebrewSefariaLink, 'he');
      if (insertHebrewSefariaLink) {
        hebTitleParagraph.editAsText().setLinkUrl(sefariaUrl);
      }
    };
    const insertTranslationTitleAt = (at) => {
      doc.insertParagraph(at, insertSefariaLink ? linkedTitleText_(title, data, 'en', typography) : title)
        .setAttributes(headerStyle)
        .setLeftToRight(true);
      let enTitleParagraph = doc.getChild(at).asParagraph();
      applyTitleTypography(enTitleParagraph, typography, insertSefariaLink, 'en');
      if (insertSefariaLink) {
        enTitleParagraph.editAsText().setLinkUrl(sefariaUrl);
      }
    };
    // Stacked "Line by line": the two titles, then each line, its
    // transliteration and its translation, going down the page. One block
    // per language when the source has no segments to pair.
    const stackedLinePairs = (resolvedBilingualLayout == "he-top" && alignedRows)
      ? buildAlignedLinePairs_(segmentedData, includeLineMarkers)
      : null;

    if (stackedLinePairs) {
      insertHebrewTitleAt(index);
      insertTranslationTitleAt(index + 1);
      const translationTypography = typographyForTranslation_(typography, data);
      let stackedNextIndex = insertInterleavedLines_(doc, index + 2, stackedLinePairs.map((pair) => ({
        he: pair.he,
        sourceOptions: sourceTextOptions_(data, typography, 'hebrew'),
        transliteration: transliterationText ? transliterateLine(pair) : "",
        translations: [{ html: pair.en, typography: translationTypography, sourceOptions: sourceTextOptions_(data, typography, 'translation'), rtl: !translationLtr }]
      })), typography);

      if (attributionLines.length > 0) {
        let attributionParagraph = doc.insertParagraph(stackedNextIndex, "");
        insertAttributionParagraph(attributionParagraph, attributionLines, typography);
        stackedNextIndex += 1;
      }

      appendCitationParagraph(stackedNextIndex);
    } else if (resolvedBilingualLayout == "he-top") {
      insertHebrewTitleAt(index);

      let hebTextParagraph = doc.insertParagraph(index + 1, "");
      hebTextParagraph.setLeftToRight(false);
      hebTextParagraph.setAttributes(nullStyle);
      insertRichTextFromHTML(hebTextParagraph, data.he, sourceTextOptions_(data, typography, 'hebrew'));
      hebTextParagraph.setAttributes(noUnderline);
      applyRoleTypography_(hebTextParagraph, typography, 'hebrew', { preserveSourceEmphasis: true, sourceTextProcessed: true });

      if (transliterationText) {
        insertTransliterationParagraphAfter(doc, index + 2, transliterationText, typography, true);
      }

      insertTranslationTitleAt(index + (transliterationText ? 3 : 2));

      let engTextParagraph = doc.insertParagraph(index + (transliterationText ? 4 : 3), "");
      engTextParagraph.setLeftToRight(translationLtr);
      engTextParagraph.setAttributes(nullStyle);
      insertRichTextFromHTML(engTextParagraph, data.text, sourceTextOptions_(data, typography, 'translation'));
      engTextParagraph.setAttributes(noUnderline);
      applyRoleTypography_(engTextParagraph, typographyForTranslation_(typography, data), 'translation', { preserveSourceEmphasis: true, sourceTextProcessed: true });

      let heTopNextIndex = index + (transliterationText ? 5 : 4);

      if (attributionLines.length > 0) {
        let attributionParagraph = doc.insertParagraph(heTopNextIndex, "");
        insertAttributionParagraph(attributionParagraph, attributionLines, typography);
        heTopNextIndex += 1;
      }

      appendCitationParagraph(heTopNextIndex);
    } else {
      // "One row per line": a row for each verse, so each line sits beside its
      // translation. Falls back to one row for the whole passage when the
      // source has no segments to pair.
      const linePairs = alignedRows ? buildAlignedLinePairs_(segmentedData, includeLineMarkers) : null;
      // The columns, left to right: the translation and the Hebrew, and the
      // transliteration's own column beside the Hebrew when it is set "left"
      // or "right" of it ("below" keeps it under the Hebrew, in its cell).
      const columns = (resolvedBilingualLayout == "he-left") ? ["he", "en"] : ["en", "he"];
      const transliterationColumned = !!transliterationText && transliterationPosition !== "below";
      if (transliterationColumned) {
        columns.splice(columns.indexOf("he") + (transliterationPosition === "right" ? 1 : 0), 0, "tr");
      }
      const blankRow = () => columns.map(() => "");
      let cells = [blankRow()].concat(linePairs ? linePairs.map(blankRow) : [blankRow()]);
      let tableStyle = {};
          tableStyle[DocumentApp.Attribute.BOLD] = false;
      let table = doc.insertTable(index, cells)

      table.setAttributes(tableStyle);

      let englishColumn = columns.indexOf("en");
      let hebrewColumn = columns.indexOf("he");
      let transliterationColumn = columns.indexOf("tr");

      let engTitle = table.getCell(0, englishColumn)
        .setText("")
        .insertParagraph(0, "");
      engTitle.setLeftToRight(true);
      insertRichTextFromHTML(engTitle, insertSefariaLink ? linkedTitleText_(title, data, 'en', typography) : title);
      engTitle.setAttributes(headerStyle);
      applyTitleTypography(engTitle, typography, insertSefariaLink, 'en');
      if (insertSefariaLink) {
        engTitle.editAsText().setLinkUrl(sefariaUrl);
      }

      let hebTitle = table.getCell(0, hebrewColumn)
        .setText("")
        .insertParagraph(0, "");
      hebTitle.setLeftToRight(false);
      insertRichTextFromHTML(hebTitle, insertHebrewSefariaLink ? linkedTitleText_(data.heRef, data, 'he', typography) : data.heRef);
      hebTitle.setAttributes(headerStyle);
      applyTitleTypography(hebTitle, typography, insertHebrewSefariaLink, 'he');
      if (insertHebrewSefariaLink) {
        hebTitle.editAsText().setLinkUrl(sefariaUrl);
      }

      // The transliteration column's title: the Hebrew title transliterated
      // (transliterated-title.gs), formatted and linked like the Hebrew title.
      if (transliterationColumn >= 0) {
        // Plain text, not HTML: a Latin reference is never markup.
        let transliterationTitle = table.getCell(0, transliterationColumn)
          .setText("")
          .insertParagraph(0, transliterator.title(data));
        transliterationTitle.setLeftToRight(true);
        transliterationTitle.setAttributes(headerStyle);
        applyTitleTypography(transliterationTitle, typography, insertHebrewSefariaLink, 'he');
        if (insertHebrewSefariaLink) {
          transliterationTitle.editAsText().setLinkUrl(sefariaUrl);
        }
      }

      const fillBodyRow = (row, englishHtml, hebrewHtml, transliteration) => {
        let engText = table.getCell(row, englishColumn)
          .setText("")
          .insertParagraph(0, "")
          .setLeftToRight(translationLtr);
        engText.setAttributes(nullStyle);
        insertRichTextFromHTML(engText, englishHtml, sourceTextOptions_(data, typography, 'translation'));
        engText.setAttributes(noUnderline);
        applyRoleTypography_(engText, typographyForTranslation_(typography, data), 'translation', { preserveSourceEmphasis: true, sourceTextProcessed: true });

        let hebText = table.getCell(row, hebrewColumn)
          .setText("")
          .insertParagraph(0, "");
        hebText.setLeftToRight(false);
        hebText.setAttributes(nullStyle);
        insertRichTextFromHTML(hebText, hebrewHtml, sourceTextOptions_(data, typography, 'hebrew'));
        hebText.setAttributes(noUnderline);
        applyRoleTypography_(hebText, typography, 'hebrew', { preserveSourceEmphasis: true, sourceTextProcessed: true });

        if (transliterationColumn >= 0) {
          let transliterationParagraph = table.getCell(row, transliterationColumn)
            .setText("")
            .insertParagraph(0, transliteration || "");
          transliterationParagraph.setLeftToRight(true);
          applyRoleTypography_(transliterationParagraph, typography, 'transliteration');
        }
      };

      if (linePairs) {
        linePairs.forEach((pair, i) => fillBodyRow(i + 1, pair.en, pair.he, transliterationColumned ? transliterateLine(pair) : ""));
      } else {
        fillBodyRow(1, data.text, data.he, transliterationColumned ? transliterationText : "");
      }

      let sideBySideNextIndex = index + 1;

      if (attributionLines.length > 0) {
        let attributionParagraph = doc.insertParagraph(index + 1, "");
        insertAttributionParagraph(attributionParagraph, attributionLines, typography);
        sideBySideNextIndex += 1;
      }

      appendCitationParagraph(sideBySideNextIndex);

      for (let r = 0; r < table.getNumRows(); r++) {
        const row = table.getRow(r);
        for (let c = 0; c < row.getNumCells(); c++) {
          const cell = row.getCell(c);
          const n = cell.getNumChildren();
          cell.getChild(n - 1).removeFromParent();
        }
      }

      if (transliterationColumned) {
        // Already in its own column (fillBodyRow).
      } else if (transliterationText && linePairs) {
        // Each row's own transliteration, under its Hebrew.
        linePairs.forEach((pair, i) => {
          insertTransliterationIntoCell(table.getCell(i + 1, hebrewColumn), transliterateLine(pair), typography);
        });
      } else if (transliterationText) {
        insertTransliterationIntoCell(table.getCell(1, hebrewColumn), transliterationText, typography);
      }
    }
  }

  // Non-empty when the insert went somewhere other than the cursor (below a
  // table); the caller shows it, so the move is never silent.
  return { notice: target.notice };
}

/**
 * True when a Sefaria text field (string, or nested array of segments) has
 * something to show once markup and whitespace entities are removed.
 */
function hasInsertableText_(value) {
  if (Array.isArray(value)) {
    return value.some(function (part) { return hasInsertableText_(part); });
  }
  if (value === null || value === undefined) return false;
  const stripped = String(value)
    .replace(/<[^>]*>/g, '')
    .replace(/&(nbsp|thinsp|ensp|emsp|hairsp|zwnj|zwj|lrm|rlm|#160|#8201);/gi, ' ')
    .trim();
  return stripped.length > 0;
}

/**
 * Pair each requested translation with its resolved payload, dropping the ones
 * that must not be inserted:
 *   - duplicates in the request (the same version selected twice);
 *   - payloads that failed to resolve;
 *   - payloads where Sefaria silently substituted a different version (it
 *     falls back to its default when the requested one has no text for the
 *     ref, which inserted the default translation twice);
 *   - versions whose English text is empty for this ref.
 *
 * @param {string[]} versionTitles  Requested titles, in insertion order.
 * @param {Array<Object>} dataList  Resolved payloads, index-aligned with versionTitles.
 * @return {{kept: Array<{versionTitle: string, data: Object}>, skipped: string[]}}
 */
function selectInsertableVersions_(versionTitles, dataList) {
  const kept = [];
  const skipped = [];
  const seen = {};
  for (let i = 0; i < versionTitles.length; i++) {
    const requested = String(versionTitles[i] || '');
    if (!requested.trim() || seen[requested]) continue;
    seen[requested] = true;
    const data = dataList[i];
    const resolvedTitle = String((data && data.versionTitle) || '');
    if (!data || resolvedTitle !== requested || !hasInsertableText_(data.text)) {
      skipped.push(requested);
      continue;
    }
    kept.push({ versionTitle: requested, data: data });
  }
  return { kept: kept, skipped: skipped };
}

/**
 * Title for one translation block of a multi-version insert. The linked form
 * already names the version ("Title (Translation • Version)"), so the plain
 * "(Version)" suffix is only added when there is no link — adding both printed
 * the version twice. A linked title with "Name the edition" off reads like an
 * unlinked one, so blocks of two or more still say which translation each is.
 */
function buildVersionBlockTitle_(baseTitle, versionTitle, data, insertSefariaLink, blockCount, typography) {
  const labels = typography && typography.linkEditionLabel;
  if (insertSefariaLink && !(labels && labels.en === false)) {
    return buildLinkedTitleText(baseTitle, data, 'en');
  }
  let title = String(baseTitle || '').trim();
  const shortVt = String(versionTitle || '').trim().substring(0, 50);
  if (blockCount > 1 && shortVt) title = title + ' (' + shortVt + ')';
  return title;
}

/**
 * sefaria.org link for a ref, pinned to specific versions when given so each
 * block of a multi-version insert opens the translation it shows.
 */
function buildSefariaVersionUrl_(ref, enVersionTitle, heVersionTitle) {
  const encode = function (value) {
    return encodeURIComponent(String(value || '')).replace(/%20/g, '_');
  };
  const params = [];
  if (enVersionTitle) params.push('ven=' + encode(enVersionTitle));
  if (heVersionTitle) params.push('vhe=' + encode(heVersionTitle));
  return 'https://www.sefaria.org/' + encode(ref) + (params.length ? '?' + params.join('&') : '');
}

/**
 * Insert the same reference in multiple translation versions into the active document.
 * Only valid for "translation only" (singleLanguage="en") and "Hebrew on top" (bilingualLayout="he-top") modes.
 * For he-top: inserts the Hebrew block once, then each translation in sequence;
 * with "Line by line", the titles, then each Hebrew line followed by that line
 * of each translation, in the order picked.
 * For en: inserts each translation as its own title + body block in sequence.
 * Consecutive translation blocks are separated by an empty paragraph.
 *
 * @param {string} ref           Resolved Sefaria reference string.
 * @param {Object} opts
 * @param {string[]} opts.versionTitles        Array of English version titles to insert.
 * @param {string}  [opts.heVersionTitle]      Hebrew version title.
 * @param {string}  [opts.singleLanguage]      "en" for translation-only mode; omit for he-top.
 * @param {string}  [opts.bilingualLayout]     Expected "he-top" when not singleLanguage.
 * @param {boolean} [opts.pasukPreference]     Include line markers.
 * @param {boolean} [opts.alignedRows]         he-top: "Line by line" (see insertReference);
 *        omitted means the stored `bilingual_aligned_rows`.
 * @param {boolean} [opts.includeTransliteration] he-top: the transliteration under the Hebrew
 *        (with Line by line, under each Hebrew line), as insertReference writes it.
 * @param {string}  [opts.transliterationScheme] Omitted means the stored `transliteration_scheme`.
 * @param {string}  [opts.preferredTitle]      Override displayed title (e.g. "Bereishit 1:1").
 * @param {boolean} [opts.includeTranslationSourceInfo] Append attribution.
 * @param {boolean} [opts.insertSefariaLink]   Hyperlink the translation titles to sefaria.org.
 * @param {boolean} [opts.insertHebrewSefariaLink] Hyperlink the Hebrew title; defaults to insertSefariaLink.
 * @param {string}  [opts.sourceEmphasisMode]  "keep" / "discard" / "only";
 *        omitted means the stored `source_emphasis_mode` preference.
 * @param {string}  [opts.sessionId]           The sidebar session whose overrides
 *        (vowels, cantillation, punctuation) apply to the fetch.
 * @return {{inserted: string[], skipped: string[], filtered: string[]}} Version
 *         titles inserted, unavailable for this ref, or omitted by the current
 *         Commentary/Notes policy. Filtered editions remain available to choose.
 */
function insertReferenceVersions(ref, opts) {
  const options = opts || {};
  const versionTitles = Array.isArray(options.versionTitles) ? options.versionTitles.filter(Boolean) : [];
  const heVersionTitle = options.heVersionTitle || '';
  let singleLanguage = options.singleLanguage;
  const pasukPreference = options.pasukPreference !== undefined ? options.pasukPreference : true;
  const preferredTitle = options.preferredTitle || null;
  const includeTranslationSourceInfo = options.includeTranslationSourceInfo === true;
  const insertSefariaLink = options.insertSefariaLink === true;
  const insertHebrewSefariaLink = hebrewTitleLinked_(options);

  if (!ref) throw new Error('insertReferenceVersions: no reference provided.');
  if (!versionTitles.length) throw new Error('insertReferenceVersions: no version titles provided.');
  if (singleLanguage === 'he') {
    throw new Error('Multiple translations require Translation or Both in Display. Choose one edition to insert Original only.');
  }

  // The sidebar's session overrides (Vowels, Cantillation, Punctuation) apply
  // at fetch time, so they have to reach this re-fetch too.
  const resolved = versionTitles.map(function (vt) {
    return options.sessionId
      ? findReferenceForSidebar(ref, { en: vt, he: heVersionTitle }, options.sessionId)
      : findReference(ref, { en: vt, he: heVersionTitle });
  });
  const selection = selectInsertableVersions_(versionTitles, resolved);
  let kept = selection.kept;

  if (!kept.length) {
    throw new Error('None of the selected translations has text for this reference.');
  }

  // v3 can return translations even when the explicitly selected source
  // edition is missing. This path refetches after the preview; stop before
  // any document writes rather than insert a blank or substituted source.
  if (singleLanguage !== 'en' && heVersionTitle &&
      (kept[0].data.heVersionTitle !== heVersionTitle || !hasInsertableText_(kept[0].data.he))) {
    throw new Error('The selected source edition has no text for this passage. Choose another source edition and try again.');
  }

  const includeLineMarkers = pasukPreference === true || pasukPreference === 'true';
  const typography = getTypographySettings(typographyPropertiesFor_(options));
  if (options.sourceEmphasisMode) {
    typography.sourceEmphasisMode = normalizeSourceEmphasisMode_(options.sourceEmphasisMode);
  }

  if (options.sourceNotesMode !== undefined) {
    typography.sourceNotesMode = normalizeSourceNotesMode_(options.sourceNotesMode);
  }
  kept.forEach(function (entry) {
    entry.data = prepareSourceCommentaryData_(entry.data, typography.sourceEmphasisMode);
  });
  // Policy-empty editions are different from missing editions: changing
  // Commentary or Notes can make their words available again.
  const filtered = [];
  kept = kept.filter(function (entry) {
    if (hasSourceTextForInsertion_(entry.data.text, sourceTextOptions_(entry.data, typography, 'translation'))) return true;
    filtered.push(entry.versionTitle);
    return false;
  });
  if (!kept.length) {
    throw new Error('None of the selected translations has text for this passage with these options. Choose another translation or change the insertion options.');
  }
  if (singleLanguage !== 'en' && !hasSourceTextForInsertion_(kept[0].data.he,
      sourceTextOptions_(kept[0].data, typography, 'hebrew'))) {
    if (heVersionTitle) {
      throw new Error('The selected source edition has no text for this passage with these options. Choose another source edition or choose Translation in Display.');
    }
    // Both with no source edition available follows the single insert's
    // established fallback: translations alone, without an empty source block.
    singleLanguage = 'en';
  }

  // "Line by line" (Hebrew on top only): each translation's lines, paired
  // with the Hebrew's before formatDataForPesukim joins them (it rewrites
  // the payload it is given). Null for any translation with no segments to
  // pair, which keeps the blocks.
  let storedPrefs = null;
  const prefs = function () { return storedPrefs || (storedPrefs = getPreferences() || {}); };
  let linePairLists = null;
  if (singleLanguage !== 'en') {
    const alignedRowsSetting = (options.alignedRows !== undefined) ? options.alignedRows : prefs().bilingual_aligned_rows;
    if (alignedRowsSetting === true || alignedRowsSetting === 'true') {
      const peerData = kept.map(function (entry) { return entry.data; });
      linePairLists = kept.map(function (entry) { return buildAlignedLinePairs_(entry.data, includeLineMarkers, peerData); });
      if (!linePairLists.every(Boolean)) linePairLists = null;
    }
  }
  // The transliteration (Hebrew on top only), read from the first
  // translation's payload as fetched, as insertReference reads it: the
  // Hebrew is the same in every one.
  const transliterator = (singleLanguage !== 'en' && options.includeTransliteration === true)
    ? transliteratorFor_(options.transliterationScheme, prefs(), kept[0].data)
    : null;
  const firstSegmented = Object.assign({}, kept[0].data);

  // Always paragraphs (translation-only or Hebrew on top), so this can go
  // inside a table cell. A selection is kept, as it always was on this path.
  const target = resolveInsertionTarget_({ layout: 'paragraphs', replaceSelection: false });
  let doc = target.container;
  let index = target.index;

  let headerStyle = {};
  headerStyle[DocumentApp.Attribute.BOLD] = true;
  headerStyle[DocumentApp.Attribute.UNDERLINE] = true;
  let nullStyle = {};
  nullStyle[DocumentApp.Attribute.BOLD] = false;
  let noUnderline = {};
  noUnderline[DocumentApp.Attribute.UNDERLINE] = false;
  let separatorStyle = {};
  separatorStyle[DocumentApp.Attribute.BOLD] = false;
  separatorStyle[DocumentApp.Attribute.ITALIC] = false;
  separatorStyle[DocumentApp.Attribute.UNDERLINE] = false;

  const insertSeparator = () => {
    doc.insertParagraph(index, '').setAttributes(separatorStyle).setLeftToRight(true);
    index += 1;
  };

  if (linePairLists) {
    return insertReferenceVersionLines_(doc, index, kept, linePairLists, {
      ref: ref,
      heVersionTitle: heVersionTitle,
      preferredTitle: preferredTitle,
      includeLineMarkers: includeLineMarkers,
      includeTranslationSourceInfo: includeTranslationSourceInfo,
      insertSefariaLink: insertSefariaLink,
      insertHebrewSefariaLink: insertHebrewSefariaLink,
      transliterator: transliterator,
      typography: typography,
      skipped: selection.skipped,
      filtered: filtered,
      notice: target.notice
    });
  }

  // The Hebrew edition's credit, once, under the Hebrew; the translations each
  // credit their own edition below. Only the single-translation insert used to
  // credit the Hebrew, so two translations left out its license (BUG-004).
  let hebrewCreditLines = [];

  if (singleLanguage !== 'en') {
    // Hebrew on top: insert Hebrew once from the first version, then each translation.
    let firstData = formatDataForPesukim(kept[0].data, includeLineMarkers);
    if (includeTranslationSourceInfo) hebrewCreditLines = getHebrewAttributionLines_(firstData);
    typography.sectionHeadingLines = firstData.sectionHeadingLines || [];
    let heTitle = insertHebrewSefariaLink ? linkedTitleText_(firstData.heRef, firstData, 'he', typography) : firstData.heRef;
    doc.insertParagraph(index, heTitle).setAttributes(headerStyle).setLeftToRight(false);
    let heTitlePara = doc.getChild(index).asParagraph();
    applyTitleTypography(heTitlePara, typography, insertHebrewSefariaLink, 'he');
    if (insertHebrewSefariaLink) {
      heTitlePara.editAsText().setLinkUrl(buildSefariaVersionUrl_(ref, '', firstData.heVersionTitle || heVersionTitle));
    }

    let heTextPara = doc.insertParagraph(index + 1, '');
    heTextPara.setLeftToRight(false).setAttributes(nullStyle);
    insertRichTextFromHTML(heTextPara, firstData.he, sourceTextOptions_(firstData, typography, 'hebrew'));
    heTextPara.setAttributes(noUnderline);
    applyRoleTypography_(heTextPara, typography, 'hebrew', { preserveSourceEmphasis: true, sourceTextProcessed: true });
    index += 2;

    // Under the Hebrew, before the translations, as in a one-translation insert.
    const transliterationText = (transliterator && firstData.he)
      ? transliterator.whole(firstSegmented, firstData, includeLineMarkers)
      : '';
    if (transliterationText) {
      insertTransliterationParagraphAfter(doc, index, transliterationText, typography, true);
      index += 1;
    }
  }

  // Each block is inserted at the same position, last block first. A new Docs
  // paragraph takes its text formatting from the one before it, so inserting
  // first-to-last gave block 1's title the formatting of the text at the
  // cursor and every later title that of the previous block's 8pt attribution
  // line: with fonts left on "Match the document", only the first translation
  // looked right. Inserted backwards, every title follows the same paragraph
  // the first one does. The document order is unchanged.
  const blockStart = index;
  for (let i = kept.length - 1; i >= 0; i--) {
    index = blockStart;

    let d = formatDataForPesukim(kept[i].data, includeLineMarkers);
    typography.sectionHeadingLines = d.sectionHeadingLines || [];
    let displayTitle = buildVersionBlockTitle_(preferredTitle || d.ref, kept[i].versionTitle, d, insertSefariaLink, kept.length, typography);
    doc.insertParagraph(index, displayTitle).setAttributes(headerStyle).setLeftToRight(true);
    let titlePara = doc.getChild(index).asParagraph();
    applyTitleTypography(titlePara, typography, insertSefariaLink, 'en');
    if (insertSefariaLink) {
      titlePara.editAsText().setLinkUrl(buildSefariaVersionUrl_(ref, kept[i].versionTitle, ''));
    }

    let textPara = doc.insertParagraph(index + 1, '');
    textPara.setLeftToRight(sourceTranslationDirection_(kept[i].data) !== 'rtl').setAttributes(nullStyle);
    insertRichTextFromHTML(textPara, d.text, sourceTextOptions_(d, typography, 'translation'));
    textPara.setAttributes(noUnderline);
    applyRoleTypography_(textPara, typographyForTranslation_(typography, d), 'translation', { preserveSourceEmphasis: true, sourceTextProcessed: true });
    index += 2;

    if (includeTranslationSourceInfo) {
      let attrLines = getEnglishAttributionLines(d, translationAttributionLine_);
      if (attrLines.length) {
        let attrPara = doc.insertParagraph(index, '');
        insertAttributionParagraph(attrPara, attrLines, typography);
        index += 1;
      }
    }

    // A blank paragraph after every block, the last one included, so whatever
    // follows the insert point (typically the next source) doesn't butt
    // against the last citation.
    insertSeparator();
  }

  // After the blocks, so no translation title follows an 8 pt credit line and
  // takes its formatting (see above).
  if (hebrewCreditLines.length) {
    insertAttributionParagraph(doc.insertParagraph(blockStart, ''), hebrewCreditLines, typography);
  }

  return {
    inserted: kept.map(function (entry) { return entry.versionTitle; }),
    skipped: selection.skipped,
    filtered: filtered,
    notice: target.notice
  };
}

/**
 * insertReferenceVersions with "Line by line" (Hebrew on top): the Hebrew
 * title, each translation's title, then each Hebrew line (and its
 * transliteration, with `settings.transliterator`) followed by that line of
 * every translation, in the order picked (insertInterleavedLines_),
 * then the credits (the Hebrew edition's, then each translation's) and a
 * blank paragraph, as after the blocks.
 *
 * @param {Array<{versionTitle: string, data: Object}>} kept
 * @param {Array<Array<Object>>} linePairLists  buildAlignedLinePairs_ of each kept payload.
 */
function insertReferenceVersionLines_(doc, index, kept, linePairLists, settings) {
  const typography = settings.typography;
  let headerStyle = {};
  headerStyle[DocumentApp.Attribute.BOLD] = true;
  headerStyle[DocumentApp.Attribute.UNDERLINE] = true;
  let separatorStyle = {};
  separatorStyle[DocumentApp.Attribute.BOLD] = false;
  separatorStyle[DocumentApp.Attribute.ITALIC] = false;
  separatorStyle[DocumentApp.Attribute.UNDERLINE] = false;

  const formatted = kept.map(function (entry) { return formatDataForPesukim(entry.data, settings.includeLineMarkers); });
  // Ours, not the source's: Commentary → Drop keeps every chapter heading.
  typography.sectionHeadingLines = formatted.reduce(function (all, d) { return all.concat(d.sectionHeadingLines || []); }, []);
  const firstData = formatted[0];

  let heTitle = settings.insertHebrewSefariaLink ? linkedTitleText_(firstData.heRef, firstData, 'he', typography) : firstData.heRef;
  doc.insertParagraph(index, heTitle).setAttributes(headerStyle).setLeftToRight(false);
  let heTitlePara = doc.getChild(index).asParagraph();
  applyTitleTypography(heTitlePara, typography, settings.insertHebrewSefariaLink, 'he');
  if (settings.insertHebrewSefariaLink) {
    heTitlePara.editAsText().setLinkUrl(buildSefariaVersionUrl_(settings.ref, '', firstData.heVersionTitle || settings.heVersionTitle));
  }
  index += 1;

  formatted.forEach(function (d, i) {
    let displayTitle = buildVersionBlockTitle_(settings.preferredTitle || d.ref, kept[i].versionTitle, d, settings.insertSefariaLink, kept.length, typography);
    doc.insertParagraph(index, displayTitle).setAttributes(headerStyle).setLeftToRight(true);
    let titlePara = doc.getChild(index).asParagraph();
    applyTitleTypography(titlePara, typography, settings.insertSefariaLink, 'en');
    if (settings.insertSefariaLink) {
      titlePara.editAsText().setLinkUrl(buildSefariaVersionUrl_(settings.ref, kept[i].versionTitle, ''));
    }
    index += 1;
  });

  const translationTypographies = formatted.map(function (d) { return typographyForTranslation_(typography, d); });
  const lineCount = linePairLists.reduce(function (most, pairs) { return Math.max(most, pairs.length); }, 0);
  const lines = [];
  for (let r = 0; r < lineCount; r++) {
    const hebrewPair = linePairLists[0][r];
    lines.push({
      he: hebrewPair ? hebrewPair.he : '',
      sourceOptions: sourceTextOptions_(firstData, typography, 'hebrew'),
      transliteration: (settings.transliterator && hebrewPair) ? settings.transliterator.line(hebrewPair) : '',
      translations: linePairLists.map(function (pairs, v) {
        return { html: pairs[r] ? pairs[r].en : '', typography: translationTypographies[v], sourceOptions: sourceTextOptions_(formatted[v], typography, 'translation'),
          rtl: sourceTranslationDirection_(formatted[v]) === 'rtl' };
      })
    });
  }
  index = insertInterleavedLines_(doc, index, lines, typography);

  if (settings.includeTranslationSourceInfo) {
    const creditLines = [].concat(
      getHebrewAttributionLines_(firstData),
      formatted.reduce(function (all, d) { return all.concat(getEnglishAttributionLines(d, translationAttributionLine_)); }, [])
    );
    if (creditLines.length) {
      insertAttributionParagraph(doc.insertParagraph(index, ''), creditLines, typography);
      index += 1;
    }
  }

  doc.insertParagraph(index, '').setAttributes(separatorStyle).setLeftToRight(true);

  return {
    inserted: kept.map(function (entry) { return entry.versionTitle; }),
    skipped: settings.skipped,
    filtered: settings.filtered,
    notice: settings.notice
  };
}

// Preview and insertion use the same semantic source reader. The source's
// note-container italics are not text emphasis; ordinary superscripts survive.
function insertRichTextFromHTML(element, htmlString, sourceOptions) {
  const options = Object.assign({}, sourceOptions || {});
  if (options.extendedGemara === undefined) {
    options.extendedGemara = PropertiesService.getUserProperties().getProperty("extended_gemara") === "true";
  }
  const rendered = processSourceText_(Array.isArray(htmlString) ? htmlString.join("") : htmlString, options);
  const text = element.editAsText();
  const offset = text.getText().length;
  if (!rendered.text) return;
  text.insertText(offset, rendered.text);
  rendered.runs.forEach(function (run) {
    const start = offset + run.start;
    const end = offset + run.end;
    text.setBold(start, end, run.bold);
    text.setItalic(start, end, run.italic);
    if (typeof text.setTextAlignment === 'function' && typeof DocumentApp !== 'undefined' && DocumentApp.TextAlignment) {
      const alignment = run.script === 'sup' ? DocumentApp.TextAlignment.SUPERSCRIPT
        : run.script === 'sub' ? DocumentApp.TextAlignment.SUBSCRIPT : DocumentApp.TextAlignment.NORMAL;
      text.setTextAlignment(start, end, alignment);
    }
  });
}
