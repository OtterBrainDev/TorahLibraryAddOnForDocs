// What an insert says, apart from where and how it is written: the title's
// text, the edition credits and the citation, the transliteration, the options
// the source-text processor reads, and which typography role a part takes.
//
// Pure helpers only: no DocumentApp, so the Node tests can load this file
// without a document, and the Slides add-on shares it (tools/core-manifest.json).
// server/insertion.gs is the Docs writer that uses them.

// Identity mapping, used when a caller preserves emphasis without supplying a
// typography bag (keeps old behaviour for any call site that predates the map).
const DEFAULT_EMPHASIS_MAP_ = {
  bold: { style: 'bold', color: null, background: null, font: '' },
  italic: { style: 'italic', color: null, background: null, font: '' }
};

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
 * Edition credits as one paragraph's text: a line per credit, its fields
 * joined with " · ", and the character range (end inclusive) of each field
 * that links somewhere.
 * @return {{text: string, links: Array<{start: number, end: number, url: string}>}}
 */
function attributionParagraphPlan_(attributionLines) {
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
  return { text: attributionText, links: links };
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

/**
 * The language an insert writes, checked against the words the processor will
 * actually insert, before anything in the document is touched: "he" or "en"
 * as asked, or for Both (no language asked) the one language that exists, or
 * undefined when both do. An explicitly requested language must never become
 * an empty block or silently switch languages instead: that throws, with the
 * message the reader sees.
 * @param {Object} data  the payload after prepareSourceCommentaryData_
 * @param {string} [singleLanguage]  "he" | "en" | undefined (Both)
 */
function resolveInsertLanguage_(data, singleLanguage, typography) {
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
  // Both uses the language that exists.
  if (!singleLanguage) {
    if (hasHebrew && !hasTranslation) return 'he';
    if (hasTranslation && !hasHebrew) return 'en';
  }
  return singleLanguage;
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
