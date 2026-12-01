// Traditional citation abbreviations -> the title forms Sefaria actually indexes.
//
// Why this exists: people cite Rambam as "Hil. Shabbat 1:1", but Sefaria files
// that section as "Mishneh Torah, Sabbath". The literal string a reader types
// resolves to nothing, and the failure looks like "Sefaria doesn't have it"
// rather than "we didn't recognise the abbreviation".
//
// What Sefaria accepts (its Ref API, checked 2026-12-01): only the spellings it
// has registered for each section, always with the work's name. "Mishneh
// Torah, Hilchot Shabbos" is one; "Hilchot Shabbat", "Mishneh Torah, Hilchot
// Shabbat" and "Rambam, Hilchot Shabbat" are not, and never were on the older
// Texts API either. So the reader's section name is looked up in
// MISHNEH_TORAH_SECTIONS_ (mishneh-torah-sections.gs, generated from Sefaria's
// own records) and the citation rewritten to the section's filed title:
// "Mishneh Torah, Sabbath 1:1". The older word-for-word expansions follow it.
//
// THE RULE THAT KEEPS THIS HONEST: an expansion never leaves the work the
// reader named. "Hil. Avodah Zarah" must not become "Avodah Zarah", because
// that IS a real Sefaria title — the Talmud tractate — so dropping the word
// would resolve confidently to the wrong work. A section name is rewritten
// only to a Mishneh Torah section, only when it names exactly one, and the
// word-for-word expansions only ADD words. Guessing wrong is worse than
// finding nothing; queries we cannot expand safely fall through to the
// suggestion path instead.
//
// Pure functions, no Apps Script services, so they are unit-testable in Node.
// See test/tests/citation-abbreviations.test.js.

// Spellings of "Hilchot" seen in the wild, collapsed to one.
var HILCHOT_ABBREVIATIONS_ = [
  'hil', 'hil.', 'hilc', 'hilch', 'hilch.', 'hilchos', 'hilchot',
  'hilkhot', 'hilkhos', 'hilchoth', 'hilchote'
];

// Works whose sections Sefaria registers under a "<work>, Hilchot X" title.
var HILCHOT_PARENT_WORKS_ = ['Mishneh Torah', 'Rambam'];

// A work prefix that means the Mishneh Torah ("Rambam, Hil. Shabbat 1:1").
var MISHNEH_TORAH_WORK_NAMES_ = ['mishneh torah', 'mishne torah', 'rambam', 'maimonides'];

/**
 * A section name as compared: case, accents, apostrophes, hyphens and doubled
 * letters aside, and the transliteration habits that spell one Hebrew word
 * several ways: ch / kh / ḥ, tz / ts, ei / ey / e, q / k, a final h, and the
 * Ashkenazi final s ("Tzitzis" / "Tzitzit", "Berachos" / "Berakhot"). Vowels
 * are otherwise kept: by consonants alone "Shevitat" is "Shvuot", and a wrong
 * section found confidently is worse than none.
 */
function foldSectionName_(name) {
  var words = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’‘`ʼ.\-]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
  return words.map(function (word) {
    return word.replace(/kh|ch/g, 'h').replace(/tz|ts/g, 'z').replace(/q/g, 'k')
      .replace(/e[iy]/g, 'e').replace(/(.)\1+/g, '$1')
      .replace(/([aeiou])h$/, '$1').replace(/([oiu])s$/, '$1t');
  }).filter(Boolean).join(' ');
}

/**
 * The Mishneh Torah section a reader's name for it means, as Sefaria files it
 * ("Shabbat" -> "Sabbath"), or '' when the name fits none or more than one:
 * the whole name first, then the name as the leading words of a longer one
 * ("Tefillin" for "Tefillin, Mezuzah, v'Sefer Torah"). Needs
 * MISHNEH_TORAH_SECTIONS_; without it nothing is found and only the
 * word-for-word expansions are offered.
 */
function findMishnehTorahSection_(name) {
  if (typeof MISHNEH_TORAH_SECTIONS_ === 'undefined') return '';
  var wanted = foldSectionName_(name);
  if (!wanted) return '';
  function sectionsWith(leading) {
    return MISHNEH_TORAH_SECTIONS_.filter(function (section) {
      return section.some(function (alias) {
        var folded = foldSectionName_(alias);
        return leading ? folded.indexOf(wanted + ' ') === 0 : folded === wanted;
      });
    });
  }
  var whole = sectionsWith(false);
  if (whole.length) return whole.length === 1 ? whole[0][0] : '';
  var leading = sectionsWith(true);
  return leading.length === 1 ? leading[0][0] : '';
}

/**
 * Additional reference strings worth trying for a citation the user typed.
 * Never includes the input itself, and never returns a candidate with fewer
 * meaningful words than the input.
 *
 * @param {string} reference
 * @returns {Array<string>} candidates, most specific first, deduped
 */
function expandCitationAbbreviations_(reference) {
  var input = String(reference || '').trim();
  if (!input) {
    return [];
  }

  var candidates = [];
  var seen = Object.create(null);
  seen[input.toLowerCase()] = true;

  function offer(candidate) {
    var value = String(candidate || '').replace(/\s+/g, ' ').trim();
    if (!value) return;
    var key = value.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    candidates.push(value);
  }

  // Split off a leading "<work>, " so "Rambam, Hil. Shabbat 1:1" is handled the
  // same way as "Hil. Shabbat 1:1".
  var prefix = '';
  var body = input;
  var commaIndex = input.indexOf(',');
  if (commaIndex > 0) {
    prefix = input.slice(0, commaIndex).trim();
    body = input.slice(commaIndex + 1).trim();
  }

  var firstSpace = body.search(/\s/);
  if (firstSpace < 0) {
    return candidates;
  }

  var firstWord = body.slice(0, firstSpace);
  var remainder = body.slice(firstSpace + 1).trim();
  if (!remainder) {
    return candidates;
  }

  if (HILCHOT_ABBREVIATIONS_.indexOf(firstWord.toLowerCase()) < 0) {
    return candidates;
  }

  var canonical = 'Hilchot ' + remainder;

  // The section as Sefaria files it, first: it is the one form known to
  // resolve. Only when no work is named, or the work is the Mishneh Torah.
  if (!prefix || MISHNEH_TORAH_WORK_NAMES_.indexOf(prefix.toLowerCase().replace(/\s+/g, ' ')) >= 0) {
    var address = remainder.search(/(^|\s)\d/);
    var sectionName = address < 0 ? remainder : remainder.slice(0, address);
    var section = findMishnehTorahSection_(sectionName);
    if (section) {
      offer('Mishneh Torah, ' + section + (address < 0 ? '' : ' ' + remainder.slice(address).trim()));
    }
  }

  if (prefix) {
    // The user already named a work; just canonicalize the abbreviation.
    offer(prefix + ', ' + canonical);
    return candidates;
  }

  // No work named. Offer the bare form first (it may itself be a registered
  // alternate title), then each parent work that indexes "Hilchot X" sections.
  offer(canonical);
  for (var i = 0; i < HILCHOT_PARENT_WORKS_.length; i++) {
    offer(HILCHOT_PARENT_WORKS_[i] + ', ' + canonical);
  }

  return candidates;
}

/**
 * Client-facing counterpart used for suggestion matching: collapse a leading
 * Hilchot abbreviation to the canonical spelling, in place, without adding a
 * work prefix. Used where we want to COMPARE against title tokens rather than
 * resolve a reference.
 */
function canonicalizeCitationAbbreviations_(reference) {
  var input = String(reference || '').trim();
  if (!input) return '';

  return input.replace(/(^|,\s*)([A-Za-z.]+)(\s+)/, function (match, boundary, word, space) {
    if (HILCHOT_ABBREVIATIONS_.indexOf(word.toLowerCase()) < 0) {
      return match;
    }
    return boundary + 'Hilchot' + space;
  });
}
