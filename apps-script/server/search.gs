// Search module: text search, voices (source sheets), lexicon queries, and
// name completion. All requests route through Sefaria API endpoints.

function buildSearchWrapperPayload_(input, searchConfig) {
  let normalizedConfig = {};
  if (Array.isArray(searchConfig)) {
    normalizedConfig.filters = searchConfig;
  } else if (typeof searchConfig === 'boolean') {
    normalizedConfig.relevanceSort = searchConfig;
  } else if (searchConfig && typeof searchConfig === 'object') {
    normalizedConfig = searchConfig;
  }

  let safeFilters = Array.isArray(normalizedConfig.filters) ? normalizedConfig.filters.filter(Boolean) : [];
  let usePageRank = normalizedConfig.relevanceSort !== false;
  let searchOptions = {
    'aggs': [],
    'field': 'naive_lemmatizer',
    'filters': safeFilters,
    'filter_fields': Array(safeFilters.length).fill('path'),
    'query': String(input || '').trim(),
    'size': 50,
    'slop': 10,
    'type': 'text',
    'source_proj': true
  };
  // A later page: Sefaria's search takes `start`, the number of hits to skip.
  const start = Math.floor(Number(normalizedConfig.start));
  if (start > 0 && start <= 5000) searchOptions.start = start;

  if (usePageRank) {
    searchOptions.sort_fields = ['pagesheetrank'];
    searchOptions.sort_method = 'score';
    searchOptions.sort_reverse = false;
    searchOptions.sort_score_missing = 0.04;
  }

  return searchOptions;
}

function searchWrapperRequest_(payload) {
  // /es8 is Sefaria's current route. The bare /api/search-wrapper is the
  // Elasticsearch 6 compatibility alias (same handler, es6_compat=True), which
  // only reshapes hits.total — nothing here reads that — and is the one most
  // likely to be retired.
  let url = 'https://www.sefaria.org/api/search-wrapper/es8';
  let postOptions = {
    method: 'post',
    payload: JSON.stringify(payload),
    contentType: 'application/json',
    muteHttpExceptions: true
  };

  let rawResponse = UrlFetchApp.fetch(url, postOptions);
  let statusCode = rawResponse.getResponseCode ? rawResponse.getResponseCode() : 200;
  let responseText = rawResponse.getContentText() || '{}';

  if (statusCode >= 400) {
    throw new Error('Search request failed with status ' + statusCode + '.');
  }

  return JSON.parse(responseText || '{}');
}

function normalizeSearchTranslationLanguages_(languages) {
  const languageLUT = {
    english: 'en', en: 'en', eng: 'en',
    spanish: 'es', es: 'es', spa: 'es',
    french: 'fr', fr: 'fr', fre: 'fr', fra: 'fr',
    german: 'de', de: 'de', ger: 'de', deu: 'de',
    russian: 'ru', ru: 'ru', rus: 'ru',
    arabic: 'ar', ar: 'ar', ara: 'ar',
    hebrew: 'he', he: 'he', heb: 'he'
  };
  return (Array.isArray(languages) ? languages : []).map(function(language) {
    const raw = String(language || '').trim().toLowerCase();
    return languageLUT[raw] || raw;
  }).filter(Boolean);
}

function searchHitHasTranslation_(hit, desiredLanguages) {
  let source = hit && hit._source ? hit._source : {};
  let selectedLanguages = normalizeSearchTranslationLanguages_(desiredLanguages);
  let availableLangs = [];
  if (source && Array.isArray(source.availableLangs)) {
    availableLangs = normalizeSearchTranslationLanguages_(source.availableLangs);
  } else if (source && Array.isArray(source.versions)) {
    availableLangs = normalizeSearchTranslationLanguages_(source.versions.map(function(version) {
      return version && version.language;
    }));
  }
  if (!selectedLanguages.length) {
    if (availableLangs.length) {
      return availableLangs.length > 0;
    }
    if (Object.prototype.hasOwnProperty.call(source, 'hasEn')) {
      return source.hasEn !== false;
    }
    return true;
  }
  if (!availableLangs.length) {
    return selectedLanguages.indexOf('en') >= 0 && source.hasEn !== false;
  }
  return selectedLanguages.some(function(language) {
    return availableLangs.indexOf(language) >= 0;
  });
}

// Sefaria's language selectors use family names. Dialects can share a
// family, so check the returned edition's actual language independently.
const SEARCH_TRANSLATION_FAMILIES_ = {
  en: ['english'], he: ['hebrew'], fr: ['french'], de: ['german'], pt: ['portuguese'], es: ['spanish'],
  ar: ['arabic'], cs: ['czech'], eo: ['esperanto'], fa: ['persian'], fi: ['finnish'], hu: ['hungarian'],
  it: ['italian'], ko: ['korean'], ru: ['russian'], pl: ['polish'], yi: ['yiddish'],
  itk: ['italian', 'judeo-italian'], jrb: ['arabic', 'judeo-arabic'], lad: ['spanish', 'ladino']
};

/**
 * Which of `references` have translation text in one of `selectedLanguages`.
 *
 * Returns { matches: [{ ref, languages }], checked: [ref], incomplete }.
 * `checked` lists every ref that got an answer, present or not; a ref left
 * out of it (Sefaria unreachable or refusing, an unexpected reply, past the
 * 36-ref limit) is unknown, never "no translation" (hard rule 9). Requests
 * Sefaria refused with 429 are sent once more after a pause.
 */
function getSearchTranslationMatches(references, selectedLanguages) {
  const languages = normalizeSearchTranslationLanguages_(selectedLanguages).filter(function (code) {
    return Object.prototype.hasOwnProperty.call(SEARCH_TRANSLATION_FAMILIES_, code);
  });
  const selectors = Array.from(new Set(languages.flatMap(function (code) {
    return SEARCH_TRANSLATION_FAMILIES_[code];
  }))).map(function (family) { return family + '|all'; });
  const refs = Array.from(new Set((Array.isArray(references) ? references : []).slice(0, 36).map(function (ref) {
    return typeof ref === 'string' && ref.length <= 240 ? ref.trim() : '';
  }).filter(Boolean)));
  const result = { matches: [], checked: [], incomplete: false };
  if (!refs.length || !selectors.length) return result;
  const fetchAll = makeRetryingFetchAll_();
  const plans = resolveSefariaRefPlansBatch_(refs, fetchAll);
  const targets = [];
  plans.forEach(function (plan, i) {
    if (plan.unavailable) result.incomplete = true;
    else if (!plan.textRef) result.checked.push(refs[i]);
    if (plan.textRef) targets.push({ ref: refs[i], plan: plan });
  });
  if (!targets.length) return result;

  let responses;
  try {
    responses = fetchAll(targets.map(function (target) {
      return { url: sefariaV3TextsUrl_(target.plan.textRef, selectors, 'text_only'), muteHttpExceptions: true };
    }));
  } catch (error) {
    result.incomplete = true;
    return result;
  }

  targets.forEach(function (target, i) {
    const response = responses[i];
    const status = response ? response.getResponseCode() : 0;
    if (status < 200 || status >= 300) {
      if (status === 404) result.checked.push(target.ref);
      else result.incomplete = true;
      return;
    }
    const payload = parseJsonOrNull_(response.getContentText());
    if (payload && payload.error) {
      result.checked.push(target.ref);
      return;
    }
    if (!payload || payload.ref !== target.plan.textRef || payload.indexTitle !== target.plan.indexTitle ||
        !Array.isArray(payload.versions)) {
      result.incomplete = true;
      return;
    }
    result.checked.push(target.ref);
    const present = languages.filter(function (code) {
      return payload.versions.some(function (version) {
        if (!version || version.isSource !== false || !versionHasText_(version.text)) return false;
        return normalizeSearchTranslationLanguages_([version.actualLanguage || version.language])[0] === code;
      });
    });
    if (present.length) result.matches.push({ ref: target.ref, languages: present });
  });
  return result;
}

/**
 * Sefaria's text search. `filters` may be the configuration object
 * ({ filters, relevanceSort, translationOnly, translationLanguages, start,
 * withTotal }). Returns the hits; with `withTotal`, { hits: { hits, total,
 * received } } instead, the shape of Elasticsearch's own reply, which every
 * caller already accepts.
 */
function findSearchAdvanced(input, filters, relevanceSort, translationOnly) {
  let searchConfig = (filters && typeof filters === 'object' && !Array.isArray(filters))
    ? filters
    : { filters: filters, relevanceSort: relevanceSort, translationOnly: translationOnly === true };

  let attempts = [];
  attempts.push(buildSearchWrapperPayload_(input, searchConfig));

  if (Array.isArray(searchConfig.filters) && searchConfig.filters.length > 0) {
    attempts.push(buildSearchWrapperPayload_(input, Object.assign({}, searchConfig, { filters: [] })));
  }

  if (searchConfig.relevanceSort !== false) {
    attempts.push(buildSearchWrapperPayload_(input, Object.assign({}, searchConfig, { relevanceSort: false })));
  }

  const plain = {
    aggs: [],
    field: 'naive_lemmatizer',
    query: String(input || '').trim(),
    size: 50,
    slop: 10,
    type: 'text',
    source_proj: true
  };
  if (attempts[0].start) plain.start = attempts[0].start;
  attempts.push(plain);

  let lastError = null;
  for (let i = 0; i < attempts.length; i++) {
    try {
      let responseJSON = searchWrapperRequest_(attempts[i]);
      let hits = (((responseJSON || {}).hits || {}).hits || []);
      const received = hits.length;
      if (searchConfig.translationOnly) {
        hits = hits.filter(function(hit) {
          return searchHitHasTranslation_(hit, searchConfig.translationLanguages);
        });
      }
      if (searchConfig.withTotal !== true) return hits;
      // For "Show more results": how many hits Sefaria has in all (one per
      // edition, so more than the passages), and how many this page held.
      const total = ((responseJSON || {}).hits || {}).total;
      return { hits: { hits: hits, total: Number(total && typeof total === 'object' ? total.value : total) || 0, received: received } };
    } catch (error) {
      lastError = error;
      Logger.log('Search attempt ' + (i + 1) + ' failed: ' + error.message);
    }
  }

  throw new Error(lastError && lastError.message ? lastError.message : 'Search is temporarily unavailable. Please try again.');
}

function findSearch(input, filters, pageRank) {
  return findSearchAdvanced(input, filters, pageRank, false);
}

function getNameCandidates(query) {
  var safeQuery = String(query || '').trim();
  if (!safeQuery) return [];
  try {
    var url = 'https://www.sefaria.org/api/name/' + encodeURIComponent(safeQuery) + '?limit=6';
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    var statusCode = response.getResponseCode ? response.getResponseCode() : 200;
    if (statusCode >= 400) return [];
    var data = JSON.parse(response.getContentText() || '{}');
    var completions = Array.isArray(data.completions) ? data.completions : [];
    return completions.filter(function(c) { return typeof c === 'string' && c.trim(); }).slice(0, 6);
  } catch (e) {
    Logger.log('getNameCandidates failed: ' + e.message);
    return [];
  }
}

function searchVoices(query, options) {
  const safeQuery = String(query || '').trim();
  if (!safeQuery) {
    return [];
  }

  const payload = {
    from: 0,
    size: 24,
    highlight: {
      pre_tags: ['<b>'],
      post_tags: ['</b>'],
      fields: {
        content: { fragment_size: 180 },
        title: { fragment_size: 120 }
      }
    },
    query: {
      bool: {
        should: [
          { match_phrase: { title: { query: safeQuery, slop: 3 } } },
          { match_phrase: { content: { query: safeQuery, slop: 8 } } }
        ],
        minimum_should_match: 1
      }
    }
  };

  const response = UrlFetchApp.fetch('https://www.sefaria.org/api/search/sheet/_search', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode ? response.getResponseCode() : 200;
  if (status >= 400) {
    throw new Error('Voices search is temporarily unavailable.');
  }

  const json = JSON.parse(response.getContentText() || '{}');
  const hits = (((json || {}).hits || {}).hits || []);
  return hits.map(function(hit, index) {
    const source = (hit && hit._source) || {};
    const highlight = (hit && hit.highlight) || {};
    const snippet = (highlight.content && highlight.content[0]) || source.summary || '';
    const title = source.title || ('Sheet ' + (source.sheetId || index + 1));
    const url = source.sheetId ? ('https://www.sefaria.org/sheets/' + encodeURIComponent(source.sheetId)) : '';
    return {
      key: 'sheet-' + String(source.sheetId || hit._id || index),
      ref: 'sheet:' + String(source.sheetId || hit._id || index),
      label: title,
      subtitle: source.owner_name ? ('By ' + source.owner_name) : 'Source Sheet',
      snippet: snippet,
      summary: source.summary || '',
      owner: source.owner_name || '',
      ownerProfile: source.profile_url || '',
      url: url,
      sheetId: source.sheetId || null,
      topics: source.topics_en || [],
      typeLabel: 'Voices',
      clusterLabel: 'Source Sheets',
      kind: 'sheet',
      hasTranslation: true,
      availableLangs: ['en', 'he'],

      insertMode: 'reference',
      includeReference: true,
      includeContents: false,

      showMediaLabel: true,
      preserveSheetSpacing: true,
      debugUnknownNodes: false
    };
  });
}

// Backward-compatible entry point. Delegates to insertSheet with reference mode.
function insertSheetReference(sheetPayload) {
  return insertSheet(sheetPayload, { insertMode: 'reference' });
}
