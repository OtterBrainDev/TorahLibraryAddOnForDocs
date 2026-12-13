// Sefaria API fetching: reference normalization, resolution with fallbacks,
// and the raw text endpoint. Returns payloads that downstream code
// (text-processing.gs, insertion.gs) transforms before showing to the user.

/**
 * Canonicalize the punctuation of a reference WITHOUT discarding meaning.
 *
 * The rule this function follows, learned the hard way from the sheva-apostrophe
 * bug: a normalization applied to raw user input may only make characters
 * CONSISTENT. It may not remove a character that carries meaning — because when
 * that guess is wrong the lookup fails silently, and "no results" reads as
 * "Sefaria doesn't have it" rather than "we mangled your query".
 *
 * Anything genuinely lossy (stripping Hebrew numeral marks) is emitted as an
 * ADDITIONAL candidate by stripHebrewNumeralMarks_ instead, so the un-mangled
 * form is always tried too.
 */
function normalizeReferenceInput(reference) {
  let normalized = String(reference || '').trim();
  if (!normalized) {
    return '';
  }

  normalized = normalized
    // Unify the many dash and quote characters onto one spelling each. Lossless:
    // the character stays, only its codepoint changes.
    .replace(/[־‐-―]/g, '-')
    .replace(/[“”„‟″״]/g, '"')
    .replace(/[‘’‚‛′׳]/g, "'")
    // Invisible bidi controls carry no reference meaning and break exact match.
    .replace(/[‎‏‪-‮]/g, '')
    .replace(/׃/g, ':')
    .replace(/\s+/g, ' ')
    .trim();

  // Collapse spaces around ":" and "-" ONLY between numerals — "Genesis 1:1 - 1:5"
  // is a range and should tighten to "Genesis 1:1-1:5". An unconditional collapse
  // also rewrote titles: "The Torah: A Women's Commentary" became
  // "The Torah:A Women's Commentary", and "Sefer HaChinukh — Introduction" became
  // "Sefer HaChinukh-Introduction". Neither matches anything.
  normalized = normalized
    .replace(/([0-9\u05D0-\u05EA'"])\s*:\s*(?=[0-9\u05D0-\u05EA])/g, '$1:')
    .replace(/([0-9\u05D0-\u05EA'"])\s*-\s*(?=[0-9\u05D0-\u05EA])/g, '$1-');

  return normalized;
}

/**
 * Hebrew numerals are written with a geresh or gershayim — א׳ for 1, ל״ב for 32.
 * Sefaria will also accept them bare, so a stripped form is worth trying.
 *
 * This is NOT part of normalizeReferenceInput, because the same marks are what
 * make a Hebrew ABBREVIATION an abbreviation: רמב״ם (Rambam) and ב״מ (Bava
 * Metzia) become רמבם and במ, which are not words in any catalogue. Nothing
 * distinguishes the two cases by shape — ל״ב and ב״מ are identical in form — so
 * stripping is offered as an extra candidate rather than imposed on the query.
 *
 * @returns {string} the stripped form, or '' when nothing would change.
 */
function stripHebrewNumeralMarks_(reference) {
  const input = String(reference || '');
  if (!input) return '';

  const stripped = input
    .replace(/([֐-׿])['"׳״]+(?=[\s:.-]|$)/g, '$1')
    .replace(/([֐-׿])['"׳״]+(?=[֐-׿])/g, '$1');

  return stripped === input ? '' : stripped;
}


// Upper bound on what we will upload in one linker request. The endpoint is an
// async task with a bounded poll window below, so an oversized body does not
// fail loudly — it just times out and reports "0 references", which reads like
// a bug. Refuse it explicitly instead.
var FIND_REFS_MAX_CHARS_ = 100000;

function findRefsInDocumentText(documentText) {
  const body = String(documentText || '');
  if (!body.trim()) {
    return { results: [], refData: {} };
  }
  if (body.length > FIND_REFS_MAX_CHARS_) {
    throw new Error(
      'This document is too large to scan in one pass (' + body.length.toLocaleString() +
      ' characters; the limit is ' + FIND_REFS_MAX_CHARS_.toLocaleString() +
      '). Link a section at a time, or turn on candidate-only scanning in Preferences.'
    );
  }

  // Sefaria otherwise chooses one model for the whole body. Both models
  // need the same scoped text so each can still resolve contextual citations.
  const mixed = /[א-ת]/.test(body) && /\p{Script=Latin}/u.test(body);
  const languages = mixed ? ['he', 'en'] : [''];
  const tasks = languages.map(function (language) { return enqueueFindRefs_(body, language); });
  const reports = pollFindRefs_(tasks);
  if (!mixed) return reports[0];

  const bySpan = new Map();
  const refData = Object.assign({}, reports[0].refData, reports[1].refData);
  reports.forEach(function (report, i) {
    const ownScript = languages[i] === 'he' ? /[א-ת]/ : /\p{Script=Latin}/u;
    const otherScript = languages[i] === 'he' ? /\p{Script=Latin}/u : /[א-ת]/;
    report.results.forEach(function (row) {
      if (!row) return;
      const citation = body.slice(row.startChar, row.endChar);
      // Keep references containing the model's script and scriptless
      // citations (such as numeric continuations). The other model owns
      // its own single-script citations.
      if (!ownScript.test(citation) && otherScript.test(citation)) return;
      const refs = !row.linkFailed && Array.isArray(row.refs) ? row.refs : [];
      const key = row.startChar + ':' + row.endChar;
      const prior = bySpan.get(key);
      if (!prior) {
        bySpan.set(key, Object.assign({}, row, { refs: refs.slice(), linkFailed: !refs.length }));
      } else if (refs.length) {
        prior.refs = Array.from(new Set(prior.refs.concat(refs)));
        prior.linkFailed = false;
      }
    });
  });
  return { results: Array.from(bySpan.values()), refData: refData };
}

function enqueueFindRefs_(body, language) {
  const payload = { text: { title: '', body: body } };
  if (language) payload.lang = language;

  // with_text gives us `refData`: heRef, url and a short excerpt for every
  // candidate ref, in the SAME request. That is what makes it possible to show
  // the reader what a link points to before applying it, without a second
  // round-trip per candidate. max_segments keeps the payload small.
  //
  // Every failure below throws. This used to catch everything and return an
  // empty result, so a network error, or a long document Sefaria had not
  // finished within ~5 seconds of polling, was reported as "no citations
  // found". Both callers (the review dialog and the quiet pass) show the
  // message.
  let enqueueResponse;
  try {
    enqueueResponse = UrlFetchApp.fetch('https://www.sefaria.org/api/find-refs?with_text=1&max_segments=1', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  } catch (error) {
    throw sefariaUnavailableError_();
  }
  const enqueueStatus = enqueueResponse.getResponseCode ? enqueueResponse.getResponseCode() : 200;
  if (enqueueStatus >= 400) {
    throw sefariaUnavailableError_(enqueueStatus);
  }
  const enqueueData = parseJsonOrNull_(enqueueResponse.getContentText());
  const taskId = enqueueData && enqueueData.task_id;
  if (!taskId) {
    throw new Error('Sefaria did not accept the document for scanning. Please try again in a moment.');
  }

  return taskId;
}

function pollFindRefs_(taskIds) {
  const delays = FIND_REFS_POLL_DELAYS_MS_;
  const reports = taskIds.map(function () { return null; });
  for (let attempt = 0; attempt < delays.length; attempt++) {
    Utilities.sleep(delays[attempt]);
    taskIds.forEach(function (taskId, index) {
      if (reports[index]) return;
      let statusResponse;
      try {
        statusResponse = UrlFetchApp.fetch(`https://www.sefaria.org/api/async/${encodeURIComponent(taskId)}`, { muteHttpExceptions: true });
      } catch (error) {
        return; // one dropped poll is not a failure; the deadline below is
      }
      const statusData = parseJsonOrNull_(statusResponse.getContentText());
      if (!statusData || !statusData.ready) return;
      const body = (((statusData || {}).result || {}).body || {});
      reports[index] = {
        results: Array.isArray(body.results) ? body.results : [],
        refData: (body.refData && typeof body.refData === 'object') ? body.refData : {}
      };
    });
    if (reports.every(Boolean)) return reports;
  }

  const waitedSeconds = Math.round(delays.reduce(function (sum, d) { return sum + d; }, 0) / 1000);
  throw new Error(
    'Sefaria was still scanning this document after ' + waitedSeconds + ' seconds, so nothing was linked. ' +
    'Try again in a minute, or link a shorter section at a time.'
  );
}

// About 30 seconds in total: quick at first, for the common short document,
// then backing off. Well inside Apps Script's 6-minute execution limit.
var FIND_REFS_POLL_DELAYS_MS_ = [400, 400, 600, 800, 1000, 1000, 1500, 1500, 2000, 2000, 2500, 2500, 3000, 3000, 3000, 3000];

function parseJsonOrNull_(text) {
  try {
    return JSON.parse(text || '');
  } catch (error) {
    return null;
  }
}

/**
 * Every spelling of a reference worth trying, in the order to try them: the
 * normalized form, the text as written, the form without Hebrew numeral marks,
 * then traditional abbreviations expanded. The sidebar search and Link Texts
 * both try exactly this list (resolveReferenceWithFallbacks,
 * recoverUnmatchedCitations_), so a citation one of them finds, the other does
 * too.
 *
 * @returns {Array<string>} deduped, most faithful first
 */
function buildReferenceVariants_(reference) {
  const candidates = [];
  const normalized = normalizeReferenceInput(reference);
  if (normalized) {
    candidates.push(normalized);
  }
  const original = String(reference || '').trim();
  if (original && candidates.indexOf(original) < 0) {
    candidates.push(original);
  }

  // Hebrew numerals also resolve without their geresh/gershayim. Tried after the
  // faithful forms, never instead of them — see stripHebrewNumeralMarks_.
  const stripped = stripHebrewNumeralMarks_(normalized || original);
  if (stripped && candidates.indexOf(stripped) < 0) {
    candidates.push(stripped);
  }

  // Try traditional abbreviations last, after the literal forms. Sefaria files
  // "Hil. Shabbat 1:1" as "Mishneh Torah, Sabbath 1:1"; an expansion never
  // leaves the work the reader named, so it cannot silently retarget the
  // query at a different one. See citation-abbreviations.gs.
  const expansions = expandCitationAbbreviations_(normalized || original);
  for (let e = 0; e < expansions.length; e++) {
    if (candidates.indexOf(expansions[e]) < 0) {
      candidates.push(expansions[e]);
    }
  }

  return candidates;
}

/**
 * `properties` (optional) is what the Hebrew display and divine-name filters
 * read instead of the stored preferences; see preferenceOverlay_.
 */
function resolveReferenceWithFallbacks(reference, versions, properties) {
  const candidates = buildReferenceVariants_(reference);

  for (let i = 0; i < candidates.length; i++) {
    const resolved = fetchReference_(candidates[i], versions, properties);
    if (resolved && resolved.ref && !resolved.error) {
      return resolved;
    }
  }

  return;
}

function findReference(reference, versions=undefined, skipNormalization=false) {
  // Technical debt: this resolver still fails hard on incomplete/partial refs (e.g. "Shemo" before "Shemot").
  // We should return structured "incomplete reference" states instead of relying on exception flow.
  let safeReference = String(reference || '').trim();
  if (!safeReference) {
    return;
  }
  if (!skipNormalization) {
    return resolveReferenceWithFallbacks(safeReference, versions);
  }
  return fetchReference_(safeReference, versions);
}

/**
 * findReference with some display preferences overridden for this one fetch
 * (Link Texts' "Customize this insertion"). Vowels and cantillation are
 * stripped when the text is fetched, so an override has to be applied here,
 * not after: stripped marks cannot be put back.
 *
 * @param {string} reference
 * @param {Object} overrides  preference keys -> values; nothing is stored.
 */
function findReferenceWithPreferences_(reference, overrides) {
  const safeReference = String(reference || '').trim();
  if (!safeReference) {
    return;
  }
  return resolveReferenceWithFallbacks(safeReference, undefined, preferenceOverlay_(overrides));
}

/**
 * The sidebar's stored preferences with its Texts-tab session overrides on
 * top. The Layout tray's Vowels, Cantillation and Punctuation pills save to
 * the session (setSidebarSessionState), not to UserProperties, and those
 * marks are stripped when the text is fetched; a fetch that read only the
 * stored preferences inserted the text as if the pill had never been
 * toggled. Only SETTINGS keys are read from the session.
 */
function sidebarSessionPreferenceOverlay_(sessionId) {
  const session = sessionId ? getSidebarSessionState(sessionId) : {};
  const overrides = {};
  Object.keys(session || {}).forEach(function (key) {
    const value = session[key];
    if (SETTINGS.indexOf(key) < 0 || value === null || typeof value === 'object') return;
    overrides[key] = value;
  });
  return preferenceOverlay_(overrides);
}

/** findReference as the sidebar sees it: see sidebarSessionPreferenceOverlay_. */
function findReferenceForSidebar(reference, versions, sessionId) {
  const safeReference = String(reference || '').trim();
  if (!safeReference) {
    return;
  }
  return resolveReferenceWithFallbacks(safeReference, versions || undefined, sidebarSessionPreferenceOverlay_(sessionId));
}

/**
 * Texts v3 takes repeated full-language-family|title selectors. `en` and `he`
 * remain our translation/source roles, not API language names: a French
 * translation is stored under Sefaria's historical `language: "en"` too.
 * fetchReference_ supplies enLanguage/heLanguage from the version catalog.
 * No segment filling: an edition's gaps must not be credited to that edition
 * when their words actually came from another one. Keep the original markup;
 * footnote/commentary policy is a separate stage, shared with the preview.
 */
function sefariaTextsUrl_(safeReference, versions) {
  const choices = versions || {};
  const selectors = ['he', 'en'].map(function (role) {
    const title = String(choices[role] || '');
    if (!title.trim()) return role === 'he' ? 'primary' : 'translation';
    const family = String(choices[role + 'Language'] || '').trim().toLowerCase();
    if (!family || family.indexOf('|') >= 0 || title.indexOf('|') >= 0) throw sefariaUnavailableError_();
    return family + '|' + title;
  });
  return sefariaV3TextsUrl_(safeReference, selectors, 'default');
}

function sefariaV3TextsUrl_(reference, selectors, returnFormat) {
  return 'https://www.sefaria.org/api/v3/texts/' + encodeURIComponent(reference) + '?' +
    selectors.map(function (selector) { return 'version=' + encodeURIComponent(selector); }).join('&') +
    '&fill_in_missing_segments=0&return_format=' + encodeURIComponent(returnFormat);
}

function sefariaRefUrl_(reference) {
  return 'https://www.sefaria.org/api/ref/' + encodeURIComponent(reference);
}

/**
 * Small, public metadata only, in the user's ephemeral cache. The prefix
 * changes when what a cached plan means changes (v3b: contents below the
 * book, tiers), so an update never answers from an older version's plans.
 */
function sefariaMetadataCacheKey_(kind, reference) {
  return 'sefaria_v3b_' + kind + ':' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, reference, Utilities.Charset.UTF_8));
}

function readSefariaMetadataCache_(kind, reference) {
  try {
    const value = CacheService.getUserCache().get(sefariaMetadataCacheKey_(kind, reference));
    return value ? JSON.parse(value) : null;
  } catch (error) { return null; }
}

function writeSefariaMetadataCache_(kind, reference, value) {
  try {
    const serialized = JSON.stringify(value);
    if (serialized.length < 95000) {
      CacheService.getUserCache().put(sefariaMetadataCacheKey_(kind, reference), serialized, 21600);
    }
  } catch (error) { /* Cache misses and quota limits never change the answer. */ }
}

/** Shape data is optional. Keep ordinary text lookup when it is unavailable
 * or its addresses can't be verified against Ref metadata. */
function fetchBookContents_(book) {
  // A book with named parts lists its first tier (Siddur Ashkenaz: Weekday,
  // Shabbat…); its flat list of every part is the fallback.
  if (book.complex) {
    const tiers = fetchBookTiers_(book.ref);
    const tier = tiers && buildTierContents_(tiers, book.ref, book.ref);
    if (tier) return Object.assign(tier, { heRef: book.heRef });
  }
  const cached = readSefariaMetadataCache_('contents', book.ref);
  if (cached) return cached;
  const contents = buildBookContents_(book, fetchShapePayload_(book.ref));
  if (contents) writeSefariaMetadataCache_('contents', book.ref, contents);
  return contents;
}

/** Sefaria's /api/shape payload for a book, or null. Cached when small. */
function fetchShapePayload_(title) {
  const cached = readSefariaMetadataCache_('shape', title);
  if (cached) return cached;
  try {
    const response = UrlFetchApp.fetch('https://www.sefaria.org/api/shape/' + encodeURIComponent(title),
      { muteHttpExceptions: true });
    if (response.getResponseCode && response.getResponseCode() >= 400) return null;
    const payload = parseJsonOrNull_(response.getContentText());
    if (payload) writeSefariaMetadataCache_('shape', title, payload);
    return payload;
  } catch (error) {
    return null;
  }
}

/**
 * How much one "Whole …" choice may insert: a section of a commentary (Rashi
 * on Genesis 1, Tosafot on Berakhot 2a) fetched as the range of its parts.
 * Counted in segments, which Sefaria's shape data gives before any text is
 * fetched, and in characters, counted on the fetched text (both languages).
 * Above the limit the reader confirms first; above the ceiling the passage is
 * not offered whole and is never fetched whole. The limit is a first guess
 * and the ceiling a first estimate: neither has been measured in a live
 * document yet (docs/contents-navigation-plan.md).
 */
var WHOLE_SECTION_LIMITS_ = { segments: 150, characters: 60000, ceilingSegments: 600, ceilingCharacters: 250000 };

/** 'ok', 'long' (confirm first) or 'tooLong' (never whole). */
function wholeSectionSize_(segments, characters) {
  const limits = WHOLE_SECTION_LIMITS_;
  const count = Number(segments) || 0;
  const length = Number(characters) || 0;
  if (count > limits.ceilingSegments || length > limits.ceilingCharacters) return 'tooLong';
  if (count > limits.segments || length > limits.characters) return 'long';
  return 'ok';
}

/** The letters of a fetched text, both languages, without markup or spaces. */
function wholeSectionCharacters_(data) {
  function count(value) {
    if (typeof value === 'string') {
      return value.replace(/<[^>]*>/g, '').replace(/&[#\w]+;/g, 'x').replace(/\s+/g, '').length;
    }
    return Array.isArray(value) ? value.reduce(function (sum, item) { return sum + count(item); }, 0) : 0;
  }
  return count(data && data.he) + count(data && data.text);
}

/**
 * A part of a section above the segments (an amud of a commentary, a chapter
 * of Rashi), as /api/ref describes it, with the range of its parts:
 * Tosafot on Berakhot 2a -> 2a:1-14. Only for a book's own numbered text;
 * anything else (a named part of a complex book) returns null and opens its
 * first section as before.
 */
function describeSectionPart_(meta) {
  const prefix = meta.index_title + ' ';
  const nav = meta.navigation_refs || {};
  const path = meta.start_indexes;
  const depth = Number(meta.depth);
  if (meta.normalized.indexOf(prefix) !== 0 || !Array.isArray(path) ||
      path.length !== meta.start_labels.length || !path.every(function (n) { return Number(n) >= 1; })) {
    return null;
  }
  const first = nav.first_subref;
  const last = nav.last_subref;
  const own = meta.normalized + ':';
  if (typeof first !== 'string' || typeof last !== 'string' || first.indexOf(own) !== 0 || last.indexOf(own) !== 0) {
    return null;
  }
  const firstParts = first.slice(own.length).split(':');
  const lastParts = last.slice(own.length).split(':');
  if (firstParts.length !== lastParts.length) return null;
  let differ = 0;
  while (differ < firstParts.length - 1 && firstParts[differ] === lastParts[differ]) differ++;
  const range = first === last ? first : first + '-' + lastParts.slice(differ).join(':');
  const root = Array.isArray(nav.shortest_path_to_root) ? nav.shortest_path_to_root : [];
  return {
    ref: meta.normalized, heRef: meta.hebrew || '', indexTitle: meta.index_title,
    path: path.map(Number), range: range, depth: depth,
    // The parts' count, from the last part's address: checked against the shape.
    parts: Number(lastParts[0]),
    sectionNames: Array.isArray(meta.section_names) ? meta.section_names : [],
    addressTypes: Array.isArray(meta.address_types) ? meta.address_types : [],
    parentRef: typeof root[root.length - 1] === 'string' ? root[root.length - 1] : ''
  };
}

/** The shape node of a section part, verified against its /api/ref bounds. */
function sectionPartShape_(part) {
  const payload = fetchShapePayload_(part.indexTitle);
  const shapes = Array.isArray(payload) ? payload : [payload];
  const root = shapes.find(function (shape) {
    return shape && shape.title === part.indexTitle && shape.isComplex !== true && Array.isArray(shape.chapters);
  });
  if (!root) return null;
  let node = root.chapters;
  for (let i = 0; i < part.path.length; i++) {
    if (!Array.isArray(node)) return null;
    node = node[part.path[i] - 1];
  }
  return Array.isArray(node) && node.length === part.parts ? node : null;
}

/**
 * The whole part as a range of its parts with text: Rashi on Exodus 12 is
 * 12:1-49, though Sefaria's own bounds run to 12:430 (empty slots in its data),
 * and Tosafot on Berakhot 2a is 2a:1-13. Null when no part has text.
 */
function wholeSectionRange_(part, node) {
  let first = -1;
  let last = -1;
  node.forEach(function (child, i) {
    if (!countShapeSegments_(child)) return;
    if (first < 0) first = i;
    last = i;
  });
  if (first < 0) return null;
  return part.ref + ':' + (first + 1) + (last > first ? '-' + (last + 1) : '');
}

function countShapeSegments_(node) {
  if (Array.isArray(node)) return node.reduce(function (sum, child) { return sum + countShapeSegments_(child); }, 0);
  return Number(node) > 0 ? Number(node) : 0;
}

// English plurals of Sefaria's section names, for "5 comments".
var SECTION_NAME_PLURALS_ = {
  Halakhah: 'halakhot', Halacha: 'halakhot', Mishnah: 'mishnayot', Seif: 'seifim', 'Seif Katan': 'seifim katanim',
  Siman: 'simanim', Pasuk: 'pesukim', Daf: 'dapim', Teshuva: 'teshuvot', Teshuvah: 'teshuvot', Mitzvah: 'mitzvot',
  Parasha: 'parashot', Klal: 'klalim', Shoresh: 'shorashim', Perek: 'perakim', Piska: 'piskaot', Midrash: 'midrashim'
};

function sectionNameNoun_(name) {
  const singular = String(name || 'Segment');
  const plural = SECTION_NAME_PLURALS_[singular] ||
    (/(s|sh|ch|x)$/i.test(singular) ? singular + 'es' : /[^aeiou]y$/i.test(singular) ? singular.slice(0, -1) + 'ies' : singular + 's');
  return [singular.toLowerCase(), plural.toLowerCase()];
}

/**
 * The contents of a section part, from the shape data: "Whole amud · 5
 * comments" first, then each part with text ("Line 7 · 1 comment"). Choosing
 * a part opens it, or its own contents when it is still above the segments.
 */
function buildSectionContents_(part, node) {
  const level = part.path.length;
  if (part.addressTypes[level] === 'Talmud') return null;
  const childName = part.sectionNames[level] || 'Section';
  const entries = [];
  node.forEach(function (child, i) {
    const segments = countShapeSegments_(child);
    if (segments) entries.push({ ref: part.ref + ':' + (i + 1), label: childName + ' ' + (i + 1), segments: segments });
  });
  if (!entries.length) return null;
  const total = entries.reduce(function (sum, entry) { return sum + entry.segments; }, 0);
  const unit = part.addressTypes[level - 1] === 'Talmud' ? 'amud' : String(part.sectionNames[level - 1] || 'section').toLowerCase();
  return {
    ref: part.ref, heRef: part.heRef, indexTitle: part.indexTitle, contentsOf: 'section',
    parentRef: part.parentRef, segmentNoun: sectionNameNoun_(part.sectionNames[part.depth - 1]),
    wholeLimits: WHOLE_SECTION_LIMITS_,
    bookContents: [Object.assign(wholeSectionInfo_(part, total, null), { ref: wholeSectionRange_(part, node), label: 'Whole ' + unit, whole: true })]
      .concat(entries)
  };
}

/** 1234567 -> "1,234,567"; a character count is "about" the nearest thousand. */
function formatWholeSectionCount_(n, about) {
  const value = about && n >= 1000 ? Math.round(n / 1000) * 1000 : Math.round(Number(n) || 0);
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * What a long part is described with: `message` (its size), `action` (what
 * the reader can do) and the tickbox that confirms it. `info`: { of,
 * segments, characters (or null), noun: [one, many], childNoun: [one, many],
 * size }. The sidebar's action points below, to the part's contents; Link
 * Texts and Insert from Selection point to their tickbox or the sidebar. The
 * sidebar builds the same words (longSectionMessage in
 * sidebar/js/search-controller); test/tests/whole-section.test.js holds the
 * two together.
 */
function longSectionMessage_(info, inSidebar) {
  const count = Number(info.segments) || 0;
  const noun = count === 1 ? info.noun[0] : info.noun[1];
  const size = info.of + ' is ' + formatWholeSectionCount_(count) + ' ' + noun +
    (info.characters >= 1000 ? ', about ' + formatWholeSectionCount_(info.characters, true) + ' characters' : '');
  const parts = info.childNoun[1];
  if (info.size === 'tooLong') {
    return {
      message: size + ', too long to insert at once.',
      action: inSidebar ? 'Choose ' + parts + ' below.' : 'Open it in the sidebar to choose ' + parts + '.',
      confirmLabel: ''
    };
  }
  return {
    message: size + '. Inserting it all can take a minute and makes a long passage.',
    action: inSidebar ? 'Choose ' + parts + ' below, or tick to insert it all.' : 'Tick to insert it all.',
    confirmLabel: 'Insert all ' + formatWholeSectionCount_(count) + ' ' + noun
  };
}

/** What longSectionMessage_ needs, from a part and its counts. */
function wholeSectionInfo_(part, segments, characters) {
  return {
    of: part.ref, segments: segments, characters: characters,
    noun: sectionNameNoun_(part.sectionNames[part.depth - 1]),
    childNoun: sectionNameNoun_(part.sectionNames[part.path.length]),
    size: wholeSectionSize_(segments, characters)
  };
}

/**
 * A reference's whole-part size, from its metadata and shape data alone (no
 * text is fetched), or null when it is not a part above the section or its
 * contents can't be read (it then opens its first section, as before).
 */
function plannedWholeSection_(reference) {
  let plan;
  try { plan = resolveSefariaTextRef_(String(reference || '').trim(), false); } catch (error) { return null; }
  if (!plan || !plan.whole) return null;
  return wholeSectionInfo_(plan.whole, plan.wholeSegments, null);
}

/** Said when a part's contents can't be read and its first section opens instead. */
function contentsFallbackNotice_(ref, firstRef) {
  return 'Sefaria’s contents for ' + ref + ' couldn’t be read, so only its first part, ' + firstRef + ', was opened.';
}

function buildBookContents_(book, payload) {
  const shapes = Array.isArray(payload) ? payload : [payload];
  const root = shapes.find(function (shape) {
    return shape && shape.book === book.ref && (book.complex ? shape.isComplex === true : shape.title === book.ref);
  });
  if (!root || !Array.isArray(root.chapters)) return null;
  const sections = [];
  if (book.complex) {
    const prefix = book.ref + ', ';
    const seen = new Set();
    function addNamedSections(children) {
      children.forEach(function (child) {
        if (!child || child.book !== book.ref) return;
        if (child.isComplex && Array.isArray(child.chapters)) {
          addNamedSections(child.chapters);
        } else if (typeof child.title === 'string' && child.title.startsWith(prefix) && !seen.has(child.title) &&
            (Number(child.chapters) > 0 || Array.isArray(child.chapters) && child.chapters.some(Boolean))) {
          seen.add(child.title);
          sections.push({ ref: child.title, label: child.title.slice(prefix.length) });
        }
      });
    }
    addNamedSections(root.chapters);
  } else {
    const prefix = book.ref + ' ';
    const daf = book.addressType === 'Talmud';
    function indexOfAddress(ref) {
      if (!ref || !ref.startsWith(prefix)) return NaN;
      const address = ref.slice(prefix.length);
      if (!daf) return /^\d+$/.test(address) ? Number(address) : NaN;
      const match = /^(\d+)([ab])$/.exec(address);
      return match ? Number(match[1]) * 2 + (match[2] === 'b' ? 1 : 0) : NaN;
    }
    const first = indexOfAddress(book.first);
    const last = indexOfAddress(book.last);
    if (last - first + 1 !== root.chapters.length) return null;
    root.chapters.forEach(function (count, offset) {
      if (!(Number(count) > 0 || Array.isArray(count) && count.some(Boolean))) return;
      const index = first + offset;
      const address = daf ? Math.floor(index / 2) + (index % 2 ? 'b' : 'a') : String(index);
      sections.push({ ref: prefix + address, label: book.sectionName + ' ' + address });
    });
  }
  return sections.length ? { ref: book.ref, heRef: book.heRef, indexTitle: book.ref, bookContents: sections } : null;
}

/**
 * The tiers of a book with named parts (Siddur Ashkenaz → Weekday →
 * Shacharit → Preparatory Prayers → Modeh Ani), from its index schema, one
 * request per book. Titles are never split at commas ("Amida for Maariv,
 * Shacharit, Mincha" is one title): each tier is a schema node. Each part
 * with text is paired with Sefaria's shape data by position, and every one
 * must be the shape entry its path names, or the tiers aren't trusted (null)
 * and the book keeps its flat list. Compact, so it fits the cache:
 * a heading {t, h, c: [children]}; a part {t, h, d: depth, n: its segment
 * count (depth 1) or each chapter's, a: address type, s: section name,
 * df: true for a default node, which has no tier of its own}.
 */
function fetchBookTiers_(indexTitle) {
  const cached = readSefariaMetadataCache_('tiers', indexTitle);
  if (cached) return cached.tree || null;
  let index = null;
  try {
    const response = UrlFetchApp.fetch('https://www.sefaria.org/api/v2/raw/index/' + encodeURIComponent(indexTitle),
      { muteHttpExceptions: true });
    if (!(response.getResponseCode && response.getResponseCode() >= 400)) index = parseJsonOrNull_(response.getContentText());
  } catch (error) {
    index = null;
  }
  if (!index) return null;
  const shape = fetchShapePayload_(indexTitle);
  if (!shape) return null;
  const tree = buildBookTiers_(indexTitle, index, shape);
  writeSefariaMetadataCache_('tiers', indexTitle, { tree: tree });
  return tree;
}

function schemaNodeTitle_(node, lang) {
  const titles = node && Array.isArray(node.titles) ? node.titles : [];
  const primary = titles.filter(function (title) { return title && title.primary && title.lang === lang; })[0];
  return primary && typeof primary.text === 'string' ? primary.text : '';
}

function buildBookTiers_(indexTitle, index, shapePayload) {
  const schema = index && index.schema;
  if (!schema || !Array.isArray(schema.nodes) || !schema.nodes.length) return null;
  const shapes = Array.isArray(shapePayload) ? shapePayload : [shapePayload];
  const root = shapes.find(function (shape) {
    return shape && shape.book === indexTitle && shape.isComplex === true && Array.isArray(shape.chapters);
  });
  if (!root) return null;
  const leaves = [];
  (function flatten(children) {
    children.forEach(function (child) {
      if (child && child.isComplex === true && Array.isArray(child.chapters)) flatten(child.chapters);
      else leaves.push(child);
    });
  })(root.chapters);
  let next = 0;
  let trusted = true;
  function build(node, parentRef) {
    const title = schemaNodeTitle_(node, 'en');
    const isDefault = node.default === true;
    if (!isDefault && !title) { trusted = false; return null; }
    const ref = isDefault ? parentRef : parentRef + ', ' + title;
    const compact = { t: isDefault ? '' : title, h: isDefault ? '' : schemaNodeTitle_(node, 'he') };
    if (Array.isArray(node.nodes) && node.nodes.length) {
      if (isDefault) { trusted = false; return null; }
      compact.c = node.nodes.map(function (child) { return build(child, ref); });
      return compact;
    }
    const leaf = leaves[next++];
    const depth = Number(node.depth);
    if (!leaf || leaf.title !== ref || !(depth >= 1)) { trusted = false; return null; }
    compact.d = depth;
    compact.n = depth === 1 ? countShapeSegments_(leaf.chapters)
      : (Array.isArray(leaf.chapters) ? leaf.chapters.map(countShapeSegments_) : []);
    compact.a = Array.isArray(node.addressTypes) ? String(node.addressTypes[0] || '') : '';
    compact.s = Array.isArray(node.sectionNames) ? String(node.sectionNames[0] || '') : '';
    if (isDefault) compact.df = true;
    return compact;
  }
  const tree = { t: indexTitle, h: schemaNodeTitle_(schema, 'he'),
    c: schema.nodes.map(function (child) { return build(child, indexTitle); }) };
  return trusted && next === leaves.length ? tree : null;
}

/** A heading whose own text is a default part with one level: it opens as that text, not a tier. */
function tierOpensAsText_(node) {
  return Array.isArray(node.c) && node.c.some(function (child) { return child && child.df && child.d === 1; });
}

/** Segments under a tier node, counted from its parts. */
function tierSegments_(node) {
  if (Array.isArray(node.c)) return node.c.reduce(function (sum, child) { return sum + tierSegments_(child); }, 0);
  return Array.isArray(node.n) ? node.n.reduce(function (sum, n) { return sum + (Number(n) || 0); }, 0) : Number(node.n) || 0;
}

/** A chapter's address in a part (Chapter 3; a daf, 2a, for Talmud). */
function tierChapterAddress_(node, i) {
  return node.a === 'Talmud' ? Math.floor(i / 2) + 1 + (i % 2 ? 'b' : 'a') : String(i + 1);
}

/** The chapters with text of a part with more than one level. */
function tierChapterEntries_(node, ref) {
  if (!Array.isArray(node.n)) return [];
  const name = node.s || 'Chapter';
  const entries = [];
  node.n.forEach(function (count, i) {
    if (!(count > 0)) return;
    const address = tierChapterAddress_(node, i);
    entries.push({ ref: ref + ' ' + address, label: name + ' ' + address, segments: count });
  });
  return entries;
}

/** One tier's entries: its headings and parts, a default node's chapters in its parent's tier. */
function tierEntries_(node, ref) {
  if (!Array.isArray(node.c)) return node.d > 1 ? tierChapterEntries_(node, ref) : [];
  const entries = [];
  node.c.forEach(function (child) {
    if (!tierSegments_(child)) return;
    if (child.df) {
      // Its text is the heading's own: a chapter list, or the heading itself.
      if (child.d > 1) Array.prototype.push.apply(entries, tierChapterEntries_(child, ref));
      return;
    }
    const childRef = ref + ', ' + child.t;
    const entry = { ref: childRef, label: child.t, heLabel: child.h };
    if ((Array.isArray(child.c) || child.d > 1) && !tierOpensAsText_(child)) {
      entry.tier = true;
      entry.count = tierEntries_(child, childRef).length;
      entry.noun = Array.isArray(child.c) ? ['part', 'parts'] : sectionNameNoun_(child.s || 'Chapter');
    }
    entries.push(entry);
  });
  return entries;
}

/**
 * The contents of one tier of a book with named parts, or null when the ref
 * names no tier (a part with one level opens as text). path: the tiers above
 * it, for the sidebar's path line.
 */
function buildTierContents_(tree, indexTitle, targetRef) {
  function find(node, ref, path) {
    if (ref === targetRef) return { node: node, ref: ref, path: path };
    if (!Array.isArray(node.c) || targetRef.indexOf(ref + ', ') !== 0) return null;
    const here = path.concat([{ ref: ref, label: node.t }]);
    for (let i = 0; i < node.c.length; i++) {
      const child = node.c[i];
      if (!child || child.df) continue;
      const found = find(child, ref + ', ' + child.t, here);
      if (found) return found;
    }
    return null;
  }
  const found = find(tree, indexTitle, []);
  if (!found || !(Array.isArray(found.node.c) || found.node.d > 1) || tierOpensAsText_(found.node)) return null;
  const entries = tierEntries_(found.node, found.ref);
  if (!entries.length) return null;
  const parent = found.path[found.path.length - 1];
  return {
    ref: found.ref, heRef: '', indexTitle: indexTitle, contentsOf: 'tier',
    title: found.node.t, heTitle: found.node.h, path: found.path,
    parentRef: parent ? parent.ref : '', bookContents: entries
  };
}

/** A metadata response, without ever logging a URL or its body. */
function interpretSefariaRefResponse_(response, browseBook) {
  if (!response) return { unavailable: true };
  const status = response.getResponseCode ? response.getResponseCode() : 200;
  if (status >= 400 && status !== 400 && status !== 404) return { unavailable: true, status: status };
  const meta = parseJsonOrNull_(response.getContentText());
  if (status >= 400 || (meta && (meta.is_ref === false || typeof meta.error === 'string'))) {
    return { error: meta && typeof meta.error === 'string' ? meta.error : '' };
  }
  if (!meta || meta.is_ref !== true || typeof meta.normalized !== 'string' || !meta.normalized ||
      typeof meta.index_title !== 'string' || !meta.index_title ||
      ['SchemaNode', 'JaggedArrayNode', 'DictionaryEntryNode', 'DictionaryNode', 'SheetNode'].indexOf(meta.node_type) < 0) {
    return { unavailable: true };
  }
  const structural = {
    ref: meta.normalized, heRef: meta.hebrew || '', indexTitle: meta.index_title,
    sectionNames: meta.section_names || [], he: [], text: [], versions: []
  };
  const base = { indexTitle: meta.index_title };
  if (browseBook && meta.normalized === meta.index_title) {
    const complex = meta.node_type === 'SchemaNode';
    if (complex || meta.node_type === 'JaggedArrayNode' && Number(meta.depth) > 1 &&
        Array.isArray(meta.start_labels) && meta.start_labels.length === 0) {
      const nav = meta.navigation_refs || {};
      base.bookForContents = {
        ref: meta.normalized, heRef: meta.hebrew || '', complex: complex,
        first: nav.first_subref, last: nav.last_subref,
        addressType: (meta.address_types || [])[0], sectionName: (meta.section_names || [])[0] || 'Section'
      };
    }
  }
  // A heading of a book with named parts, or one of its parts with chapters:
  // the sidebar lists its tier; what follows is the fallback.
  if (browseBook && meta.normalized !== meta.index_title && (meta.node_type === 'SchemaNode' ||
      meta.node_type === 'JaggedArrayNode' && Number(meta.depth) > 1 && Array.isArray(meta.start_labels) &&
      meta.start_labels.length === 0)) {
    base.tierForContents = { ref: meta.normalized, heRef: meta.hebrew || '' };
  }
  if (meta.node_type === 'SchemaNode') {
    const child = meta.default_child_node;
    if (!child || child.node_type !== 'JaggedArrayNode') return Object.assign(base, { resolved: structural });
    if (child.depth === 1) return Object.assign(base, { textRef: meta.normalized });
    // The first available ref on a complex book may be its introduction, not
    // its implicit/default text. Enter the default child, then validate that
    // ref through the metadata API before fetching any text.
    if (Number(child.depth) > 1 && Array.isArray(child.address_types)) {
      const seed = child.address_types[0] === 'Talmud' ? '1a' : '1';
      return Object.assign(base, { nextRef: meta.normalized + ' ' + seed });
    }
    return { unavailable: true };
  }
  if (meta.node_type !== 'JaggedArrayNode' && meta.node_type !== 'DictionaryEntryNode') {
    return Object.assign(base, { resolved: structural });
  }
  const starts = meta.start_labels;
  const ends = meta.end_labels;
  const depth = Number(meta.depth);
  if (!Array.isArray(starts) || !Array.isArray(ends) || !(depth >= 1)) return { unavailable: true };
  const isRange = JSON.stringify(starts) !== JSON.stringify(ends);
  if (!isRange && starts.length < depth - 1) {
    const first = meta.navigation_refs && meta.navigation_refs.first_available_section_ref;
    const firstRef = typeof first === 'string' && first && first !== meta.normalized ? first : '';
    // A part above the section (an amud of Tosafot): the sidebar lists its
    // contents, anything else fetches it whole. A book opens its first section.
    const part = starts.length ? describeSectionPart_(meta) : null;
    if (part && browseBook) return Object.assign(base, { sectionForContents: part, fallbackRef: firstRef });
    if (part) return Object.assign(base, { textRef: part.range, whole: part, fallbackRef: firstRef });
    if (!firstRef) return Object.assign(base, { resolved: structural });
    return Object.assign(base, { textRef: firstRef });
  }
  return Object.assign(base, { textRef: meta.normalized });
}

/**
 * A part's plan once its size is known (resolveSefariaTextRef_): the whole
 * range with its segment count, or, when Sefaria's contents can't be read or
 * don't match the ref's bounds, its first section with a notice.
 */
function sizeWholeSectionPlan_(plan) {
  const node = sectionPartShape_(plan.whole);
  const range = node && wholeSectionRange_(plan.whole, node);
  if (range) return Object.assign({}, plan, { textRef: range, wholeSegments: countShapeSegments_(node) });
  if (!plan.fallbackRef) return { indexTitle: plan.indexTitle, unavailable: true };
  return { indexTitle: plan.indexTitle, textRef: plan.fallbackRef,
    contentsNotice: contentsFallbackNotice_(plan.whole.ref, plan.fallbackRef) };
}

/**
 * v3 does not implement v1's pad=1 despite the older v3 docs' description.
 * Resolve headings before asking for text, so "Genesis" never downloads or
 * inserts the whole book. Explicit sections/ranges keep their exact bounds.
 */
function resolveSefariaTextRef_(reference, browseBook) {
  const cacheKind = browseBook ? 'browse-ref' : 'ref';
  let current = reference;
  let expectedIndex = '';
  // A tier whose contents couldn't be read: the text opened instead says so.
  let unreadTier = '';
  function withTierNotice(plan) {
    if (!unreadTier || !plan.textRef || plan.contentsNotice || plan.textRef === unreadTier) return plan;
    return Object.assign({}, plan, { contentsNotice: contentsFallbackNotice_(unreadTier, plan.textRef) });
  }
  for (let hop = 0; hop < 4; hop++) {
    let plan = readSefariaMetadataCache_(cacheKind, current);
    if (!plan) {
      let response;
      try { response = UrlFetchApp.fetch(sefariaRefUrl_(current), { muteHttpExceptions: true }); }
      catch (error) { throw sefariaUnavailableError_(); }
      plan = interpretSefariaRefResponse_(response, browseBook);
      if (plan.textRef || plan.nextRef || plan.resolved || plan.sectionForContents) {
        writeSefariaMetadataCache_(cacheKind, current, plan);
      }
    }
    if (plan.unavailable) throw sefariaUnavailableError_(plan.status);
    const indexTitle = plan.indexTitle || (plan.resolved && plan.resolved.indexTitle);
    if (expectedIndex && indexTitle && indexTitle !== expectedIndex) throw sefariaUnavailableError_();
    if (plan.tierForContents) {
      const tiers = fetchBookTiers_(plan.indexTitle);
      const tier = tiers && buildTierContents_(tiers, plan.indexTitle, plan.tierForContents.ref);
      if (tier) return { resolved: Object.assign(tier, { heRef: plan.tierForContents.heRef }) };
      // A heading with no text of its own stays one; a part opens its first
      // chapter, and the reader is told.
      if (plan.textRef && plan.textRef !== plan.tierForContents.ref || plan.nextRef) {
        unreadTier = unreadTier || plan.tierForContents.ref;
      }
    }
    if (plan.bookForContents) {
      const contents = fetchBookContents_(plan.bookForContents);
      if (contents) return { resolved: contents };
      if (plan.textRef && plan.textRef !== plan.bookForContents.ref) {
        return Object.assign({}, plan, { contentsNotice: contentsFallbackNotice_(plan.bookForContents.ref, plan.textRef) });
      }
    }
    if (plan.sectionForContents) {
      const part = plan.sectionForContents;
      const node = sectionPartShape_(part);
      const contents = node && buildSectionContents_(part, node);
      if (contents) return { resolved: contents };
      if (!plan.fallbackRef) throw sefariaUnavailableError_();
      return { indexTitle: plan.indexTitle, textRef: plan.fallbackRef,
        contentsNotice: contentsFallbackNotice_(part.ref, plan.fallbackRef) };
    }
    if (plan.whole) return withTierNotice(sizeWholeSectionPlan_(plan));
    if (!plan.nextRef) return withTierNotice(plan);
    expectedIndex = plan.indexTitle;
    current = plan.nextRef;
  }
  throw sefariaUnavailableError_();
}

/**
 * A reference's contents, for the Library window's Contents tab: what the
 * sidebar lists for it (a book's sections, a part's lines with *Whole …*
 * first, a tier's parts), read from Sefaria's Ref, shape and index data. No
 * text is fetched. A reference with no contents answers `opensAsText` (it is
 * a passage: the window hands it to the sidebar) or neither (a heading with
 * no text of its own), with any notice its fallback gives.
 *
 * @param {string} ref
 * @returns {Object|null}  null for an empty or overlong ref.
 */
function getContents(ref) {
  const safe = typeof ref === 'string' && ref.length <= 240 ? ref.trim() : '';
  if (!safe) return null;
  const plan = resolveSefariaTextRef_(safe, true);
  if (plan.unavailable) throw sefariaUnavailableError_();
  const resolved = plan.resolved;
  if (resolved && Array.isArray(resolved.bookContents) && resolved.bookContents.length) return resolved;
  return {
    ref: plan.textRef || (resolved && resolved.ref) || safe,
    opensAsText: !!plan.textRef,
    contentsNotice: plan.contentsNotice || ''
  };
}

/**
 * Which translations have text for each of several sections, in one language
 * (the sidebar's Add Source for several sections: "Most coverage" or "Let me
 * choose", Preferences → Insertion). For each section Sefaria is asked once,
 * for its primary edition and every edition of the language's families, as
 * text only; a translation covers the section where it has text wherever the
 * primary edition does. Nothing is inserted or stored.
 *
 * A section Sefaria didn't answer, or answered for another ref, is
 * `checked: false`: unknown, never "no translation" (hard rule 9). A part
 * above its section level is checked as its whole range, as it is inserted.
 *
 * @param {string[]} refs  at most 20 (insertReferences' SEVERAL_SECTIONS_MAX_)
 * @param {{language: string}} opts  a language code ("en", "fr"); default "en"
 * @return {{language: string, sections: Object[], incomplete: boolean}}
 *   sections: { ref, checked, segments, editions: { versionTitle: segments
 *   with text }, indexTitle, categories }, in the order given; an edition
 *   with no text is left out. `indexTitle` and `categories` are the work's,
 *   as Sefaria filed it, so the sidebar can tell a base text whose edition
 *   weaves in commentary (Commentary, hard rule 10) from a text in Sefaria's
 *   commentary collection, which is a source of its own.
 *   Also `priority`: { versionTitle: Sefaria's priority }, for ties.
 */
function getSectionsTranslationCoverage(refs, opts) {
  const options = opts || {};
  const language = typeof options.language === 'string' && /^[a-z]{2,3}$/.test(options.language)
    ? options.language : 'en';
  const list = [];
  (Array.isArray(refs) ? refs : []).forEach(function (ref) {
    const safe = typeof ref === 'string' && ref.length <= 240 ? ref.trim() : '';
    if (safe && list.indexOf(safe) < 0 && list.length < 20) list.push(safe);
  });
  const result = { language: language, sections: [], priority: {}, incomplete: false };
  if (!list.length) return result;
  const sections = list.map(function (ref) { return { ref: ref, checked: false, segments: 0, editions: {} }; });
  result.sections = sections;

  const fetchAll = makeRetryingFetchAll_();
  const plans = resolveSefariaRefPlansBatch_(list, fetchAll).map(function (plan, i) {
    // The batch reads a part above the section from its first section; the
    // insert takes the whole part, so the check must too.
    if (!plan || !plan.wholeOf) return plan;
    try {
      const whole = resolveSefariaTextRef_(list[i], false);
      const indexTitle = whole && (whole.indexTitle || (whole.resolved && whole.resolved.indexTitle));
      return whole && whole.textRef && indexTitle && !whole.unavailable ? { indexTitle: indexTitle, textRef: whole.textRef } : { unavailable: true };
    } catch (error) {
      return { unavailable: true };
    }
  });

  const families = {};
  const targets = [];
  plans.forEach(function (plan, i) {
    if (!plan || !plan.textRef || !plan.indexTitle) { result.incomplete = true; return; }
    if (!families[plan.indexTitle]) {
      let catalog;
      try { catalog = getSefariaVersionCatalog_(plan.textRef, plan.indexTitle); } catch (error) { catalog = []; }
      const names = [];
      catalog.forEach(function (version) {
        if (sefariaVersionRole_(version) !== 'en' || !sectionCoverageLanguageMatches_(version, language)) return;
        const family = String(version.languageFamilyName || '').trim().toLowerCase();
        if (family && family.indexOf('|') < 0 && names.indexOf(family) < 0) names.push(family);
      });
      families[plan.indexTitle] = names;
    }
    targets.push({ index: i, plan: plan, selectors: ['primary'].concat(families[plan.indexTitle].map(function (family) {
      return family + '|all';
    })) });
  });
  if (!targets.length) return result;

  let responses;
  try {
    responses = fetchAll(targets.map(function (target) {
      return { url: sefariaV3TextsUrl_(target.plan.textRef, target.selectors, 'text_only'), muteHttpExceptions: true };
    }));
  } catch (error) {
    result.incomplete = true;
    return result;
  }

  targets.forEach(function (target, n) {
    const section = sections[target.index];
    const response = responses && responses[n];
    const status = response ? response.getResponseCode() : 0;
    const payload = status >= 200 && status < 300 ? parseJsonOrNull_(response.getContentText()) : null;
    if (!payload || payload.error || payload.ref !== target.plan.textRef || payload.indexTitle !== target.plan.indexTitle ||
        !Array.isArray(payload.versions)) {
      result.incomplete = true;
      return;
    }
    const source = payload.versions.filter(function (v) { return v && sefariaVersionRole_(v) === 'he'; })[0];
    const translations = payload.versions.filter(function (v) {
      return v && typeof v.versionTitle === 'string' && v.versionTitle &&
        sefariaVersionRole_(v) === 'en' && sectionCoverageLanguageMatches_(v, language);
    });
    // The places a translation must fill: where the primary edition has text,
    // or, with no primary text, where any of the language's editions has.
    const required = {};
    if (source) sectionCoverageTextPaths_(source.text, '', required);
    if (!Object.keys(required).length) {
      translations.forEach(function (v) { sectionCoverageTextPaths_(v.text, '', required); });
    }
    const places = Object.keys(required);
    section.checked = true;
    section.segments = places.length;
    section.indexTitle = String(payload.indexTitle);
    section.categories = (Array.isArray(payload.categories) ? payload.categories : []).filter(function (c) {
      return typeof c === 'string';
    });
    translations.forEach(function (v) {
      const has = {};
      sectionCoverageTextPaths_(v.text, '', has);
      const covered = places.filter(function (path) { return has[path]; }).length;
      if (!covered) return;
      section.editions[v.versionTitle] = Math.max(section.editions[v.versionTitle] || 0, covered);
      const priority = Number(v.priority) || 0;
      if (!(v.versionTitle in result.priority) || priority > result.priority[v.versionTitle]) {
        result.priority[v.versionTitle] = priority;
      }
    });
  });
  return result;
}

/** An edition in the language `code` ("en": English, also by family name). */
function sectionCoverageLanguageMatches_(version, code) {
  const actual = String(version.actualLanguage || '').toLowerCase();
  if (actual) return actual === code;
  return code === 'en' && String(version.languageFamilyName || '').toLowerCase() === 'english';
}

/** Every place in a text_only text (nested arrays) that has words, by its path. */
function sectionCoverageTextPaths_(value, path, out) {
  if (Array.isArray(value)) {
    value.forEach(function (item, i) { sectionCoverageTextPaths_(item, path + '.' + i, out); });
    return;
  }
  if (versionHasText_(value)) out[path || '.'] = true;
}

/** Resolve a batch's metadata, following complex default nodes at most 4 times. */
function resolveSefariaRefPlansBatch_(refs, fetchAll) {
  const outcomes = refs.map(function () { return { unavailable: true }; });
  let pending = refs.map(function (ref, index) {
    return { ref: ref, index: index, visited: [ref], indexTitle: '' };
  });
  for (let depth = 0; depth < 4 && pending.length; depth++) {
    let responses;
    try {
      responses = fetchAll(pending.map(function (item) {
        return { url: sefariaRefUrl_(item.ref), muteHttpExceptions: true };
      }));
    } catch (error) {
      responses = null;
    }
    if (!Array.isArray(responses)) break;
    const following = [];
    pending.forEach(function (item, i) {
      let plan;
      try {
        plan = interpretSefariaRefResponse_(responses[i]);
      } catch (error) {
        plan = null;
      }
      if (!plan) return;
      const indexTitle = plan.indexTitle || (plan.resolved && plan.resolved.indexTitle) || '';
      if (item.indexTitle && indexTitle && item.indexTitle !== indexTitle) return;
      // A batch reads a part above the section from its first section (a
      // preview, a translation check) and keeps the part as the ref found.
      if (plan.whole) {
        plan = plan.fallbackRef
          ? { indexTitle: plan.indexTitle, textRef: plan.fallbackRef, wholeOf: plan.whole.ref, wholeHeRef: plan.whole.heRef }
          : { indexTitle: plan.indexTitle, textRef: plan.textRef };
      }
      if (plan.nextRef) {
        if (item.visited.indexOf(plan.nextRef) >= 0) return;
        following.push({
          ref: plan.nextRef, index: item.index,
          visited: item.visited.concat([plan.nextRef]), indexTitle: item.indexTitle || indexTitle
        });
      } else {
        outcomes[item.index] = plan;
      }
    });
    pending = following;
  }
  return outcomes;
}

var SEFARIA_REFUSAL_RETRY_DELAY_MS_ = 2000;

/**
 * A fetchAll that sends the requests Sefaria refused (HTTP 429) once more
 * after a pause. Sefaria refuses bursts — about 18 requests in a few seconds
 * from one address were refused, one a second was not — and a batch here
 * (Link Texts' recovery, the search's translation check) can be that large.
 * Only the refused requests are resent, and at most `maxRetries` batches in
 * the returned function's lifetime, so a Sefaria that keeps refusing costs a
 * bounded wait. A request still refused keeps its 429, which every caller
 * already reads as "unavailable", never as "no such reference".
 *
 * @param {number} [maxRetries]  default 2
 * @param {function(Array): Array} [fetchAll]  UrlFetchApp.fetchAll, injected for tests
 * @param {function(number)} [sleep]  Utilities.sleep, injected for tests
 */
function makeRetryingFetchAll_(maxRetries, fetchAll, sleep) {
  let retriesLeft = maxRetries === undefined ? 2 : maxRetries;
  fetchAll = fetchAll || function (requests) { return UrlFetchApp.fetchAll(requests); };
  sleep = sleep || function (ms) { Utilities.sleep(ms); };
  return function (requests) {
    const responses = fetchAll(requests);
    if (!Array.isArray(responses) || retriesLeft <= 0) return responses;
    const refused = [];
    responses.forEach(function (response, i) {
      if (response && response.getResponseCode && response.getResponseCode() === 429) refused.push(i);
    });
    if (!refused.length) return responses;
    retriesLeft--;
    try {
      sleep(SEFARIA_REFUSAL_RETRY_DELAY_MS_);
      const again = fetchAll(refused.map(function (i) { return requests[i]; }));
      if (Array.isArray(again)) {
        refused.forEach(function (i, j) { if (again[j]) responses[i] = again[j]; });
      }
    } catch (error) {
      // The first answers stand: refused, so unavailable.
    }
    return responses;
  };
}

/** Cache only the catalog fields needed to select exact editions. */
function rememberSefariaVersionCatalog_(reference, list) {
  if (!Array.isArray(list)) return;
  const catalog = list.filter(function (v) { return v && typeof v.versionTitle === 'string'; }).map(function (v) {
    return { versionTitle: v.versionTitle, language: v.language, actualLanguage: v.actualLanguage,
      languageFamilyName: v.languageFamilyName, isPrimary: v.isPrimary, isSource: v.isSource };
  });
  writeSefariaMetadataCache_('versions', reference, catalog);
}

/** Versions is a separate current API, not the deprecated v1 Texts reader. */
function getSefariaVersionCatalog_(reference, indexTitle) {
  const cached = readSefariaMetadataCache_('versions', reference);
  if (Array.isArray(cached)) return cached;
  if (!indexTitle) {
    const plan = resolveSefariaTextRef_(reference);
    indexTitle = plan.indexTitle || (plan.resolved && plan.resolved.indexTitle);
    if (!indexTitle) return [];
  }
  let response;
  try {
    response = UrlFetchApp.fetch('https://www.sefaria.org/api/texts/versions/' + encodeURIComponent(indexTitle),
      { muteHttpExceptions: true });
  } catch (error) { throw sefariaUnavailableError_(); }
  const status = response.getResponseCode ? response.getResponseCode() : 200;
  if (status >= 400) throw sefariaUnavailableError_(status);
  const list = parseJsonOrNull_(response.getContentText());
  if (!Array.isArray(list) || !list.every(function (v) {
    return v && typeof v.versionTitle === 'string' && v.versionTitle.trim() &&
      typeof v.languageFamilyName === 'string' && v.languageFamilyName.trim();
  })) throw sefariaUnavailableError_();
  rememberSefariaVersionCatalog_(reference, list);
  return list;
}

function sefariaVersionRole_(version) {
  const v = version || {};
  const storedHebrew = String(v.language || '').toLowerCase() === 'he';
  const actual = String(v.actualLanguage || '').toLowerCase();
  const family = String(v.languageFamilyName || '').toLowerCase();
  if (actual === 'he' || family === 'hebrew') return 'he';
  // Aramaic/Judeo-Arabic primary texts still use the Hebrew source slot;
  // Yiddish/Persian translations can share that storage bucket but belong in
  // the translation picker. Original English works never become Hebrew.
  if (storedHebrew && (v.isPrimary === true || v.isSource === true)) return 'he';
  if (actual || family) return 'en';
  return storedHebrew ? 'he' : 'en';
}

function resolveSefariaVersionSelectors_(reference, versions, indexTitle) {
  const choices = Object.assign({}, versions || {});
  if (!choices.en && !choices.he) return choices;
  const catalog = getSefariaVersionCatalog_(reference, indexTitle);
  ['he', 'en'].forEach(function (role) {
    if (!choices[role]) return;
    const title = String(choices[role]);
    let matches = catalog.filter(function (v) { return v.versionTitle === title; });
    // Some real catalog titles end in a space. Preserve their exact spelling;
    // accept a trimmed external title only when it identifies one edition.
    if (!matches.length) {
      const aliases = catalog.filter(function (v) { return v.versionTitle.trim() === title.trim(); });
      if (aliases.length === 1) matches = aliases;
    }
    const entry = matches.filter(function (v) { return sefariaVersionRole_(v) === role; })[0] || matches[0];
    if (entry) choices[role] = entry.versionTitle;
    // Request a missing title in its historical role's language; the adapter
    // leaves that slot empty, never substituting a default edition for it.
    choices[role + 'Language'] = entry && entry.languageFamilyName
      ? String(entry.languageFamilyName).toLowerCase() : (role === 'he' ? 'hebrew' : 'english');
  });
  return choices;
}

/** v3's wire format -> the add-on's stable source/translation payload. */
function normalizeSefariaV3TextResponse_(payload, versions) {
  if (payload && typeof payload.error === 'string') return;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      typeof payload.ref !== 'string' || !payload.ref || typeof payload.indexTitle !== 'string' || !payload.indexTitle ||
      !Array.isArray(payload.versions) || !Array.isArray(payload.available_versions)) throw sefariaUnavailableError_();
  function normalizedText(value) {
    if (value === null) return '';
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(normalizedText);
    throw sefariaUnavailableError_();
  }
  payload.versions.forEach(function (v) {
    if (!v || typeof v.versionTitle !== 'string' || !v.versionTitle) throw sefariaUnavailableError_();
    normalizedText(v.text);
  });
  function metadata(v) { const copy = Object.assign({}, v); delete copy.text; return copy; }
  const catalog = payload.available_versions.map(function (v) {
    if (!v || typeof v.versionTitle !== 'string' || !v.versionTitle) throw sefariaUnavailableError_();
    return metadata(v);
  });
  payload.versions.forEach(function (v) {
    if (!catalog.some(function (entry) { return entry.versionTitle === v.versionTitle && entry.language === v.language; })) {
      catalog.push(metadata(v));
    }
  });
  function select(role) {
    const requested = String((versions && versions[role]) || '');
    if (requested.trim()) {
      const matches = payload.versions.filter(function (v) { return v.versionTitle === requested; });
      return matches.filter(function (v) { return sefariaVersionRole_(v) === role; })[0] || matches[0] || null;
    }
    let candidates = payload.versions.filter(function (v) { return sefariaVersionRole_(v) === role; });
    const otherRole = role === 'he' ? 'en' : 'he';
    const otherTitle = String((versions && versions[otherRole]) || '');
    if (otherTitle.trim()) {
      const otherMatches = payload.versions.filter(function (v) { return v.versionTitle === otherTitle; });
      const otherEdition = otherMatches.filter(function (v) { return sefariaVersionRole_(v) === otherRole; })[0] || otherMatches[0];
      // One bilingual publication can use the same title for its Hebrew and
      // English editions (Rosenbaum/Silbermann's Rashi does). Exclude only the
      // actual edition chosen for the other role, never every matching title.
      candidates = candidates.filter(function (v) { return v !== otherEdition; });
    }
    candidates = candidates.slice().sort(function (a, b) {
      function preferred(v) {
        return role === 'he' ? (v.isPrimary === true ? 1 : 0) :
          (v.actualLanguage === 'en' || v.languageFamilyName === 'english' ? 1 : 0);
      }
      return preferred(b) - preferred(a) || (Number(b.priority) || 0) - (Number(a.priority) || 0);
    });
    return candidates[0] || null;
  }
  const he = select('he');
  const en = select('en');
  const data = Object.assign({}, payload, {
    versions: catalog, he: he ? normalizedText(he.text) : [], text: en ? normalizedText(en.text) : [],
    heVersionTitle: he ? he.versionTitle : '', heVersionSource: he ? he.versionSource || '' : '', heLicense: he ? he.license || '' : '',
    versionTitle: en ? en.versionTitle : '', versionSource: en ? en.versionSource || '' : '', license: en ? en.license || '' : '',
    actualLanguage: en ? en.actualLanguage || '' : '', languageFamilyName: en ? en.languageFamilyName || '' : '',
    type: payload.type || payload.primary_category || (payload.categories || [])[0] || ''
  });
  // Keep selected edition metadata available for rendering and future
  // edition-aware commentary profiles, without copying its raw text again.
  data.sourceVersion = he ? metadata(he) : null;
  data.translationVersion = en ? metadata(en) : null;
  if (he && he.sources) data.heSources = he.sources;
  if (en && en.sources) data.sources = en.sources;
  return flattenSpanningSections_(data);
}

/**
 * A range Sefaria nests deeper than sections of segments, a commentary's
 * Rashi on Genesis 1:30-2:2 (chapters, then verses, then comments), becomes
 * a list of its sections (here verses) in order, so every reader of `he` and
 * `text` sees the shape a range of verses has. Each section keeps its
 * address in `spanningSections`, read as [start, offset] per level from
 * `spanningSectionLevel`, so its heading can name it whole ("Chapter 2,
 * Verse 1"). The languages are walked together: a section one of them lacks
 * stays, empty, in its place. A shape it cannot read is left as it came.
 */
function flattenSpanningSections_(data) {
  if (!data || data.isSpanning !== true) return data;
  const sections = Array.isArray(data.sections) ? data.sections : [];
  const to = Array.isArray(data.toSections) ? data.toSections : [];
  const depth = Number(data.textDepth) || (Array.isArray(data.sectionNames) ? data.sectionNames.length : 0);
  let top = 0;
  while (top < Math.min(sections.length, to.length) && String(sections[top]) === String(to[top])) top++;
  const parent = depth - 2;
  if (!(depth >= 3) || top >= parent) return data;
  const keys = ['he', 'text', 'heSources', 'sources'].filter(function (key) { return Array.isArray(data[key]); });
  const groups = {};
  keys.forEach(function (key) { groups[key] = []; });
  const addresses = [];
  let readable = true;
  function walk(nodes, level, address, first) {
    if (!readable) return;
    if (level === parent) {
      keys.forEach(function (key, k) {
        const node = nodes[k];
        if (node !== undefined && node !== '' && !Array.isArray(node)) readable = false;
        groups[key].push(Array.isArray(node) ? node : []);
      });
      addresses.push(address);
      return;
    }
    if (nodes.some(function (node) { return node !== undefined && node !== '' && !Array.isArray(node); })) {
      readable = false;
      return;
    }
    const count = nodes.reduce(function (most, node) { return Math.max(most, Array.isArray(node) ? node.length : 0); }, 0);
    const start = first && level + 1 < sections.length ? sections[level + 1] : null;
    for (let i = 0; i < count; i++) {
      walk(nodes.map(function (node) { return Array.isArray(node) ? node[i] : undefined; }),
        level + 1, address.concat([[start, i]]), first && i === 0);
    }
  }
  const count = keys.reduce(function (most, key) { return Math.max(most, data[key].length); }, 0);
  for (let c = 0; c < count; c++) {
    walk(keys.map(function (key) { return data[key][c]; }), top, [[sections[top], c]], c === 0);
  }
  if (!readable) return data;
  const flat = Object.assign({}, data, { spanningSections: addresses, spanningSectionLevel: top });
  keys.forEach(function (key) { flat[key] = groups[key]; });
  return flat;
}

/** Fetch one exact reference; `properties` defaults to the stored preferences. */
function fetchReference_(safeReference, versions, properties) {
  const plan = resolveSefariaTextRef_(safeReference, versions && versions.browseBook === true);
  if (plan.unavailable) throw sefariaUnavailableError_();
  if (plan.resolved) return plan.resolved;
  if (!plan.textRef) return;
  // A part too long to insert whole is never fetched whole: its callers say so.
  if (plan.whole && wholeSectionSize_(plan.wholeSegments, 0) === 'tooLong') {
    const info = wholeSectionInfo_(plan.whole, plan.wholeSegments, null);
    return { ref: plan.textRef, heRef: '', indexTitle: plan.indexTitle, he: [], text: [], versions: [],
      wholeSection: Object.assign(info, longSectionMessage_(info, false)) };
  }
  const selectedVersions = resolveSefariaVersionSelectors_(plan.textRef, versions, plan.indexTitle);
  const url = sefariaTextsUrl_(plan.textRef, selectedVersions);

  // A reference Sefaria doesn't know is an ordinary outcome ("no match"). Not
  // reaching Sefaria at all is not, and used to be reported the same way:
  // Insert Source from Selection said 'No Sefaria source matched "Genesis
  // 1:1"' when the network was down. That case now throws, so every caller's
  // failure path shows what actually happened.
  let response;
  try {
    response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  } catch (error) {
    throw sefariaUnavailableError_();
  }
  const status = response.getResponseCode ? response.getResponseCode() : 200;
  if (status === 400 || status === 404) return;
  if (status >= 400) throw sefariaUnavailableError_(status);

  try {
    const payload = parseJsonOrNull_(response.getContentText());
    let data = normalizeSefariaV3TextResponse_(payload, selectedVersions);
    if (!data) return;
    if (data.ref !== plan.textRef || (plan.indexTitle && data.indexTitle !== plan.indexTitle)) {
      throw sefariaUnavailableError_();
    }
    rememberSefariaVersionCatalog_(data.ref, payload.available_versions);
    writeSefariaMetadataCache_('ref', data.ref, { textRef: data.ref, indexTitle: data.indexTitle });

  /*although it might make more sense to put the filters (orthography, seamus) elsewhere, as it is text processing,
  all representations of this data need to have these applied to them such that the preview is נאמן to what the actual
  ref will look like when inserted*/

    const userProperties = snapshotProperties_(properties);
    // The transliteration reads the Hebrew as fetched, vowels included: with
    // Vowels off it read the bare consonants (שמע -> "shm'"). The Hebrew
    // punctuation setting and the divine-name substitutes still apply, as they
    // do to the Hebrew.
    data = attachTransliterationSource_(data, userProperties);
    data = applyHebrewDisplayPreferences(data, userProperties);
    // Before the divine-name replacements, so their substitutes (ה', G-d)
    // are never stripped.
    data = applyPunctuationPreferences(data, userProperties);
    data = applyHebrewDivineNamePreferences(data, userProperties);
    applyEnglishDivineNamePreference(data, userProperties);
    if (plan.whole) {
      const info = wholeSectionInfo_(plan.whole, plan.wholeSegments, wholeSectionCharacters_(data));
      data.wholeSection = Object.assign(info, longSectionMessage_(info, false));
    }
    if (plan.contentsNotice) data.contentsNotice = plan.contentsNotice;
    return data;

  } catch (error) {
    if (error && error.sefariaUnavailable) throw error;
    // Not the URL: the reference can be raw selected document text (Insert
    // Source from Selection), and hard rule 7 keeps that out of the logs.
    Logger.log(`Could not prepare the Sefaria response: ${error.message}`);
    throw new Error('Could not prepare the source text. Try again or choose a different edition.');
  }

}

/**
 * Which versions actually have text for this exact ref.
 *
 * A catalog lists candidates; only their returned text establishes passage
 * coverage. v3's available_versions can itself be filtered to a ref, while
 * the Versions API queried by index lists the whole book. Cache either only
 * under the requested ref, never promote a passage catalog to a book catalog.
 * Ask v3 for every known language's editions, with segment filling off.
 * The deployed API requires
 * languageFamilyName|all; a bare version=all returns an empty list/warning.
 *
 * Returns { ref, versions: { versionTitle: true|false } }, or null when the
 * answer is unknown (network, unexpected shape) — callers must then treat every
 * version as available, never hide one on a failed lookup. A version Sefaria
 * omits from the response is left out of the map, i.e. unknown.
 *
 * @param {string} ref  a ref Sefaria already resolved (findReference's `ref`).
 */
function getTranslationAvailability(ref) {
  const safeRef = String(ref || '').trim();
  if (!safeRef) return null;

  const CACHE_TTL_SECONDS = 21600;
  const cacheKey = 'version_availability_v3:' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, safeRef, Utilities.Charset.UTF_8));
  let cache = null;
  try {
    cache = CacheService.getUserCache();
    const cached = cache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (error) {
    cache = null;
  }

  let data;
  let resolvedRef = safeRef;
  try {
    const plan = resolveSefariaTextRef_(safeRef);
    if (!plan.textRef) return null;
    resolvedRef = plan.textRef;
    const catalog = getSefariaVersionCatalog_(resolvedRef, plan.indexTitle);
    const selectors = [];
    catalog.forEach(function (version) {
      const family = String(version.languageFamilyName || '').trim().toLowerCase();
      const selector = family + '|all';
      if (family && family.indexOf('|') < 0 && selectors.indexOf(selector) < 0) selectors.push(selector);
    });
    if (!selectors.length) return null;
    const url = sefariaV3TextsUrl_(resolvedRef, selectors, 'text_only');
    const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    const status = response.getResponseCode ? response.getResponseCode() : 200;
    if (status >= 400) return null;
    data = JSON.parse(response.getContentText());
    if (data.ref && data.ref !== resolvedRef) return null;
  } catch (error) {
    Logger.log('getTranslationAvailability could not obtain an availability response.');
    return null;
  }

  const result = summarizeVersionAvailability_(data);
  if (!result) return null;
  result.ref = safeRef;
  if (cache) {
    try { cache.put(cacheKey, JSON.stringify(result), CACHE_TTL_SECONDS); } catch (error) { /* optimization only */ }
  }
  return result;
}

/** v3 texts payload -> { versions: { versionTitle: hasText } }, or null if unusable. */
function summarizeVersionAvailability_(data) {
  const list = data && Array.isArray(data.versions) ? data.versions : null;
  if (!list || !list.length) return null;
  const versions = {};
  list.forEach(function (version) {
    const title = version && String(version.versionTitle || '');
    if (!title || !title.trim()) return;
    // The same title in two languages: available if either has text.
    versions[title] = versions[title] === true || versionHasText_(version.text);
  });
  return { versions: versions };
}

function versionHasText_(value) {
  if (Array.isArray(value)) return value.some(versionHasText_);
  if (value === null || value === undefined) return false;
  return String(value).replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim().length > 0;
}

/**
 * The error for "Sefaria could not be reached or is failing", as opposed to
 * "Sefaria has no such reference". The message never carries the request URL:
 * it can hold document text (hard rule 7).
 */
function sefariaUnavailableError_(status) {
  const detail = status ? ' (it responded with error ' + status + ')' : '';
  const error = new Error(
    'Couldn\u2019t reach Sefaria' + detail + '. Check your internet connection and try again in a moment.'
  );
  error.sefariaUnavailable = true;
  return error;
}

// CacheService refuses a value over 100 KB, so a larger one is stored in parts.
var SEFARIA_CACHE_CHUNK_BYTES_ = 90000;

/** `text` in parts of at most SEFARIA_CACHE_CHUNK_BYTES_ bytes of UTF-8. Pure. */
function splitForCache_(text) {
  const chunks = [];
  let start = 0;
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const size = code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
    // Never between the two halves of a surrogate pair.
    const pairTail = code >= 0xDC00 && code <= 0xDFFF;
    if (bytes + size > SEFARIA_CACHE_CHUNK_BYTES_ && !pairTail) {
      chunks.push(text.slice(start, i));
      start = i;
      bytes = 0;
    }
    bytes += size;
  }
  if (start < text.length) chunks.push(text.slice(start));
  return chunks;
}

/**
 * Stores `text` under `key` in as many parts as it needs, with a manifest
 * (the part count and the length) so a read can tell a whole value from one
 * with a part evicted. Throws what CacheService throws; callers treat the
 * cache as an optimization.
 */
function putChunkedCache_(cache, key, text, ttlSeconds) {
  const chunks = splitForCache_(text);
  const values = {};
  chunks.forEach(function (chunk, i) { values[key + ':' + i] = chunk; });
  values[key] = JSON.stringify({ chunks: chunks.length, length: text.length });
  cache.putAll(values, ttlSeconds);
}

/** The text putChunkedCache_ stored, or null unless every part is there. */
function getChunkedCache_(cache, key) {
  const manifest = parseJsonOrNull_(cache.get(key));
  const count = manifest && Number(manifest.chunks);
  if (!(count >= 1) || count > 200) return null;
  const keys = [];
  for (let i = 0; i < count; i++) keys.push(key + ':' + i);
  const parts = cache.getAll(keys) || {};
  let text = '';
  for (let i = 0; i < count; i++) {
    if (typeof parts[keys[i]] !== 'string') return null;
    text += parts[keys[i]];
  }
  return text.length === manifest.length ? text : null;
}

var SEFARIA_TITLES_CACHE_KEY_ = 'sefaria_titles_v2';
var SEFARIA_TITLE_TOKENS_CACHE_KEY_ = 'sefaria_title_tokens_v1';
var SEFARIA_TITLES_CACHE_TTL_SECONDS_ = 21600;

/**
 * Sefaria's title catalogue (/api/index/titles), for the sidebar's title
 * matching. It is large and near-static: 67,472 titles and 3.3 MB on
 * 2026-11-30. So it is cached per user for 6 hours, in parts
 * (putChunkedCache_): one CacheService value holds 100 KB, and the list used
 * to be cached only if it fit in one, which it never did, so every sidebar
 * open and every Link Texts run downloaded it again. The cache is an
 * optimization, never a correctness dependency: unreadable, incomplete or
 * unwritable, the list is fetched. Throws only when that fetch fails.
 */
function returnTitles() {
  let cache = null;
  try {
    cache = CacheService.getUserCache();
    const cached = parseJsonOrNull_(getChunkedCache_(cache, SEFARIA_TITLES_CACHE_KEY_));
    if (Array.isArray(cached) && cached.length) return cached;
  } catch (error) {
    // Fall through to a fresh fetch.
  }

  const response = UrlFetchApp.fetch('https://www.sefaria.org/api/index/titles/');
  const titles = JSON.parse(response.getContentText())['books'];

  if (cache && Array.isArray(titles) && titles.length) {
    try {
      putChunkedCache_(cache, SEFARIA_TITLES_CACHE_KEY_, JSON.stringify(titles), SEFARIA_TITLES_CACHE_TTL_SECONDS_);
    } catch (error) {
      // A cache write failure is not worth surfacing.
    }
  }
  return titles;
}

/**
 * What the Link Texts pre-filter needs of the title catalogue: the first word
 * of each title (linkerTitleTokens_), 1,436 words and 13 KB where the
 * catalogue is 3.3 MB. Cached on its own, so a scan reads one small value and
 * downloads nothing. On a miss it is derived from returnTitles(). Never
 * throws: with no titles the pre-filter still finds numeric and Hebrew
 * citations, so an unreachable Sefaria yields [].
 */
function getLinkerTitleTokensCached_() {
  let cache = null;
  try {
    cache = CacheService.getUserCache();
    const cached = parseJsonOrNull_(getChunkedCache_(cache, SEFARIA_TITLE_TOKENS_CACHE_KEY_));
    if (Array.isArray(cached) && cached.length) return cached;
  } catch (error) {
    // Fall through to the catalogue.
  }

  let tokens;
  try {
    tokens = linkerTitleTokens_(returnTitles());
  } catch (error) {
    Logger.log('Could not load Sefaria titles for the linker pre-filter: ' + error.message);
    return [];
  }

  if (cache && tokens.length) {
    try {
      putChunkedCache_(cache, SEFARIA_TITLE_TOKENS_CACHE_KEY_, JSON.stringify(tokens), SEFARIA_TITLES_CACHE_TTL_SECONDS_);
    } catch (error) {
      // A cache write failure is not worth surfacing.
    }
  }
  return tokens;
}
