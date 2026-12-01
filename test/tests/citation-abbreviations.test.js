// Pins the traditional-citation expansion (server/citation-abbreviations.gs).
//
// Readers cite Rambam as "Hil. Shabbat 1:1"; Sefaria indexes that section as
// "Mishneh Torah, Hilchot Shabbat" (with "Rambam, Hilchot Shabbat" registered
// as an alternate). Sefaria carries the `Hilchot X` form for 81 Mishneh Torah
// sections, so this one expansion covers a large, well-defined slice.
//
// The invariant these tests exist to protect: an expansion may only ADD words,
// never drop them. "Hil. Avodah Zarah" must never become "Avodah Zarah",
// because that IS a real Sefaria title — the Talmud tractate — so dropping the
// word would resolve confidently to the wrong work. A wrong answer delivered
// with confidence is worse than no answer.
//
// Loaded with vm.runInContext; .gs is not a Node module format.
// See AGENTS.md hard rule #3.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../../apps-script/server/citation-abbreviations.gs'),
  'utf8'
);

function load() {
  const context = { console };
  vm.createContext(context);
  vm.runInContext(SOURCE, context, { filename: 'citation-abbreviations.gs' });
  return context;
}

test('expands a bare Hilchot abbreviation into the forms Sefaria indexes', () => {
  const { expandCitationAbbreviations_ } = load();

  const out = Array.from(expandCitationAbbreviations_('Hil. Shabbat 1:1'));

  assert.deepEqual(out, [
    'Hilchot Shabbat 1:1',
    'Mishneh Torah, Hilchot Shabbat 1:1',
    'Rambam, Hilchot Shabbat 1:1',
  ]);
});

test('accepts the spelling variants people actually type', () => {
  const { expandCitationAbbreviations_ } = load();

  ['Hil. Shabbat 1:1', 'Hil Shabbat 1:1', 'Hilchos Shabbat 1:1', 'Hilkhot Shabbat 1:1']
    .forEach((input) => {
      const out = Array.from(expandCitationAbbreviations_(input));
      assert.ok(
        out.includes('Mishneh Torah, Hilchot Shabbat 1:1'),
        `${input} did not expand: ${JSON.stringify(out)}`
      );
    });
});

test('only canonicalizes when the reader already named the work', () => {
  const { expandCitationAbbreviations_ } = load();

  // No point offering "Mishneh Torah, ..." when they said "Rambam, ...".
  assert.deepEqual(
    Array.from(expandCitationAbbreviations_('Rambam, Hil. Teshuvah 3:4')),
    ['Rambam, Hilchot Teshuvah 3:4']
  );
  assert.deepEqual(
    Array.from(expandCitationAbbreviations_('Mishneh Torah, Hil. Shabbat 1:1')),
    ['Mishneh Torah, Hilchot Shabbat 1:1']
  );
});

test('never drops a word from the query', () => {
  const { expandCitationAbbreviations_ } = load();

  // The load-bearing case. "Avodah Zarah" alone is the Talmud tractate; Sefaria
  // files the Rambam section under "Hilchot Avodah Kochavim". Silently
  // rewriting the query to the tractate would be a confident wrong answer, so
  // every candidate must still contain every word the reader typed.
  const out = Array.from(expandCitationAbbreviations_('Hil. Avodah Zarah 12:11'));

  assert.ok(out.length > 0, 'expected candidates');
  out.forEach((candidate) => {
    assert.ok(/avodah/i.test(candidate), `dropped "Avodah": ${candidate}`);
    assert.ok(/zarah/i.test(candidate), `dropped "Zarah": ${candidate}`);
    assert.ok(/12:11/.test(candidate), `dropped the section: ${candidate}`);
  });
  assert.ok(
    !out.some((c) => c.toLowerCase() === 'avodah zarah 12:11'),
    'expanded to the Talmud tractate — that is the wrong work'
  );
});

test('leaves ordinary references untouched', () => {
  const { expandCitationAbbreviations_ } = load();

  assert.deepEqual(Array.from(expandCitationAbbreviations_('Genesis 1:1')), []);
  assert.deepEqual(Array.from(expandCitationAbbreviations_('Berakhot 2a')), []);
  assert.deepEqual(Array.from(expandCitationAbbreviations_('בראשית א׳:א׳')), []);
});

test('handles degenerate input without throwing', () => {
  const { expandCitationAbbreviations_ } = load();

  // An abbreviation with nothing after it has no expansion to offer.
  assert.deepEqual(Array.from(expandCitationAbbreviations_('Hil.')), []);
  assert.deepEqual(Array.from(expandCitationAbbreviations_('')), []);
  assert.deepEqual(Array.from(expandCitationAbbreviations_(null)), []);
  assert.deepEqual(Array.from(expandCitationAbbreviations_(undefined)), []);
});

test('canonicalizeCitationAbbreviations_ normalizes spelling without adding a work', () => {
  const { canonicalizeCitationAbbreviations_ } = load();

  assert.equal(canonicalizeCitationAbbreviations_('Hil. Avodah Zarah 12:11'), 'Hilchot Avodah Zarah 12:11');
  assert.equal(canonicalizeCitationAbbreviations_('Hilchos Shabbat 1:1'), 'Hilchot Shabbat 1:1');
  assert.equal(canonicalizeCitationAbbreviations_('Genesis 1:1'), 'Genesis 1:1');
  assert.equal(canonicalizeCitationAbbreviations_(''), '');
});

// ── With the section table (server/mishneh-torah-sections.gs) ──────────────
//
// Sefaria's Ref API accepts none of the word-for-word forms above for most
// sections: it files Hilchot Shabbat as "Mishneh Torah, Sabbath" (checked
// live 2026-12-01; tools/check-sefaria-v3.js "citation" covers it). The table
// is generated from Sefaria's own title variants, so the first candidate is a
// title Sefaria accepts. The tests above run without the table: the functions
// still work alone, offering the older forms only.

const SECTIONS = fs.readFileSync(
  path.resolve(__dirname, '../../apps-script/server/mishneh-torah-sections.gs'),
  'utf8'
);

function loadWithSections() {
  const context = { console };
  vm.createContext(context);
  vm.runInContext(SECTIONS, context, { filename: 'mishneh-torah-sections.gs' });
  vm.runInContext(SOURCE, context, { filename: 'citation-abbreviations.gs' });
  return context;
}

test('a cited section is offered first under the title Sefaria files it by', () => {
  const { expandCitationAbbreviations_ } = loadWithSections();
  assert.deepEqual(Array.from(expandCitationAbbreviations_('Hil. Shabbat 1:1')), [
    'Mishneh Torah, Sabbath 1:1',
    'Hilchot Shabbat 1:1',
    'Mishneh Torah, Hilchot Shabbat 1:1',
    'Rambam, Hilchot Shabbat 1:1',
  ]);
  const first = (input) => Array.from(expandCitationAbbreviations_(input))[0];
  assert.equal(first('Hilchos Shabbos 30:15'), 'Mishneh Torah, Sabbath 30:15');
  assert.equal(first('Rambam, Hil. Teshuva 3:4'), 'Mishneh Torah, Repentance 3:4');
  assert.equal(first('Mishneh Torah, Hilkhot Teshuvah 3:4'), 'Mishneh Torah, Repentance 3:4');
  assert.equal(first('Hil. Yesodei HaTorah 1:1'), 'Mishneh Torah, Foundations of the Torah 1:1');
  assert.equal(first('Hil. Talmud Torah 1:1-3'), 'Mishneh Torah, Torah Study 1:1-3');
  assert.equal(first('Hil. Melachim 11'), 'Mishneh Torah, Kings and Wars 11');
  assert.equal(first('Hil. Shabbat'), 'Mishneh Torah, Sabbath', 'no chapter: the section itself');
  // Transliteration habits: ts/tz, kh/ch, ei/e, a final h, the Ashkenazi s.
  assert.equal(first('Hil. Tzitzit 1:1'), 'Mishneh Torah, Fringes 1:1');
  assert.equal(first('Hil. Berachos 1:1'), 'Mishneh Torah, Blessings 1:1');
  assert.equal(first('Hil. Rotzeach 1:1'), 'Mishneh Torah, Murderer and the Preservation of Life 1:1');
  assert.equal(first('Hil. Gezeilah 1:1'), 'Mishneh Torah, Robbery and Lost Property 1:1');
  assert.equal(first('Hil. Mila 1:1'), 'Mishneh Torah, Circumcision 1:1');
  // The leading words of a longer name, when only one section starts so.
  assert.equal(first('Hil. Tefillin 1:1'), 'Mishneh Torah, Tefillin, Mezuzah and the Torah Scroll 1:1');
});

test('Hil. Avodah Zarah is the Mishneh Torah section, never the tractate', () => {
  const { expandCitationAbbreviations_ } = loadWithSections();
  const out = Array.from(expandCitationAbbreviations_('Hil. Avodah Zarah 12:11'));
  assert.equal(out[0], 'Mishneh Torah, Foreign Worship and Customs of the Nations 12:11');
  out.forEach((candidate) => {
    assert.match(candidate, /^(Mishneh Torah, |Rambam, |Hilchot )/, `left the work: ${candidate}`);
    assert.match(candidate, /12:11$/);
  });
});

test('a name that fits no section, or more than one, is not guessed at', () => {
  const { expandCitationAbbreviations_, findMishnehTorahSection_ } = loadWithSections();
  const wordForWord = (name) => ['Hilchot ' + name + ' 1:1', 'Mishneh Torah, Hilchot ' + name + ' 1:1', 'Rambam, Hilchot ' + name + ' 1:1'];
  // "Shevitat Asor" and "Shevitat Yom Tov"; "Tum'at Met", "Tum'at Okhalin", ...
  ['Shevitat', 'Tumat', 'Foo', 'Genesis'].forEach((name) => {
    assert.equal(findMishnehTorahSection_(name), '', name);
    assert.deepEqual(Array.from(expandCitationAbbreviations_('Hil. ' + name + ' 1:1')), wordForWord(name));
  });
  // By consonants alone "Shevitat" would be "Shvuot" (Oaths): vowels count.
  assert.equal(findMishnehTorahSection_('Shevuot'), 'Oaths');
  assert.equal(findMishnehTorahSection_('Milah'), 'Circumcision');
  assert.equal(findMishnehTorahSection_("Me'ilah"), 'Trespass');
  // Another work's "Hil." is canonicalized and nothing more.
  assert.deepEqual(Array.from(expandCitationAbbreviations_('Shulchan Arukh, Hil. Shabbat 1:1')), ['Shulchan Arukh, Hilchot Shabbat 1:1']);
});

test('the section table: every name means one section, and three Sefaria lists wrongly are corrected', () => {
  const { MISHNEH_TORAH_SECTIONS_, foldSectionName_, findMishnehTorahSection_ } = loadWithSections();
  assert.equal(MISHNEH_TORAH_SECTIONS_.length, 88);
  const owner = new Map();
  MISHNEH_TORAH_SECTIONS_.forEach((section) => Array.from(section).forEach((name) => {
    const folded = foldSectionName_(name);
    assert.ok(folded, name);
    assert.ok(!owner.has(folded) || owner.get(folded) === section[0], `"${name}" names ${owner.get(folded)} and ${section[0]}`);
    owner.set(folded, section[0]);
  }));
  // tools/mishneh-torah-sections/corrections.txt: each index's Hebrew title
  // (הלכות נחלות, מלווה ולווה, טוען ונטען) says which is which.
  assert.equal(findMishnehTorahSection_('Nehalot'), 'Inheritances');
  assert.equal(findMishnehTorahSection_('Malveh veLoveh'), 'Creditor and Debtor');
  assert.equal(findMishnehTorahSection_("To'en veNit'an"), 'Plaintiff and Defendant');
});
