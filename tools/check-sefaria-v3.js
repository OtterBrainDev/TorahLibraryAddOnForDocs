#!/usr/bin/env node
// Opt-in, read-only live contract check. No Google account or document is used.
// Run: node tools/check-sefaria-v3.js [case-name-substring]
// Node 22+ and Python 3 (standard library only). Kept out of npm test so the
// deterministic suite does not depend on network access or Sefaria uptime.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const cache = {};
const requests = [];
const results = [];
const pythonFetch = [
  'import json,sys,urllib.request,urllib.error',
  'try:',
  ' r=urllib.request.urlopen(sys.argv[1],timeout=35)',
  ' print(json.dumps({"status":r.status,"body":r.read().decode("utf-8")}))',
  'except urllib.error.HTTPError as e:',
  ' print(json.dumps({"status":e.code,"body":e.read().decode("utf-8")}))',
].join('\n');

function fetchResponse(url) {
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://www.sefaria.org');
  assert.match(parsed.pathname, /^\/api\/(ref\/|v3\/texts\/|texts\/versions\/|shape\/|v2\/raw\/index\/)/);
  const started = Date.now();
  const response = JSON.parse(execFileSync('python3', ['-c', pythonFetch, url], {
    encoding: 'utf8', timeout: 45000, maxBuffer: 8 * 1024 * 1024,
  }));
  requests.push({ path: parsed.pathname, status: response.status, ms: Date.now() - started });
  return { getResponseCode: () => response.status, getContentText: () => response.body };
}

const ctx = {
  console, Logger: { log() {} },
  Utilities: {
    DigestAlgorithm: { MD5: 'md5', SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (algorithm, value) => Array.from(crypto.createHash(algorithm).update(value).digest()),
    base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url'),
  },
  UrlFetchApp: { fetch: fetchResponse, fetchAll: (requests) => requests.map((request) => fetchResponse(request.url)) },
  PropertiesService: { getUserProperties: () => ({ getProperties: () => ({}), getProperty: () => null }) },
  CacheService: { getUserCache: () => ({ get: (key) => cache[key] || null, put: (key, value) => { cache[key] = value; } }) },
};
vm.createContext(ctx);
for (const file of ['preferences', 'source-text', 'text-processing', 'mishneh-torah-sections', 'citation-abbreviations', 'sefaria-fetch']) {
  const name = 'apps-script/server/' + file + '.gs';
  vm.runInContext(fs.readFileSync(path.join(root, name), 'utf8'), ctx, { filename: name });
}
vm.runInContext(fs.readFileSync(path.join(root, 'apps-script/gematriya.gs'), 'utf8'), ctx);

function check(name, run) {
  if (process.argv[2] && !name.includes(process.argv[2])) return;
  const before = requests.length;
  try {
    const detail = run();
    const result = { name, status: 'PASS', requests: requests.length - before, ...detail };
    results.push(result);
    console.log(JSON.stringify(result));
  } catch (error) {
    results.push({ name, status: 'FAIL', requests: requests.length - before, message: error.message });
    console.error(JSON.stringify(results[results.length - 1]));
    process.exitCode = 1;
  }
}

const sourceTitle = 'Miqra according to the Masorah';
check('bilingual segment and complete catalog', () => {
  const d = ctx.findReference('Genesis 1:1');
  assert.equal(d.ref, 'Genesis 1:1');
  assert.ok(ctx.versionHasText_(d.he) && ctx.versionHasText_(d.text));
  assert.ok(d.versions.length > 2);
  return { ref: d.ref, translation: d.versionTitle, source: d.heVersionTitle, catalog: d.versions.length };
});
for (const [language, title] of [
  ['French', 'Bible du Rabbinat 1899 [fr]'],
  ['Yiddish', "Yehoyesh's Yiddish Tanakh Translation [yi]"],
]) {
  check('exact ' + language + ' edition', () => {
    const d = ctx.findReference('Genesis 1:1', { en: title, he: sourceTitle });
    assert.equal(d.versionTitle, title);
    assert.equal(d.heVersionTitle, sourceTitle);
    assert.ok(ctx.versionHasText_(d.text));
    return { ref: d.ref, language: d.actualLanguage, translation: d.versionTitle };
  });
}
check('exact alternate source edition', () => {
  const d = ctx.findReference('Genesis 1:1', { he: 'Tanach with Text Only' });
  assert.equal(d.heVersionTitle, 'Tanach with Text Only');
  assert.ok(ctx.versionHasText_(d.he) && ctx.versionHasText_(d.text));
  return { ref: d.ref, source: d.heVersionTitle };
});
for (const role of ['en', 'he']) {
  check('bilingual shared title with only ' + role + ' selected', () => {
    const title = "Pentateuch with Rashi's commentary by M. Rosenbaum and A.M. Silbermann, 1929-1934";
    const d = ctx.findReference('Rashi on Genesis 1:2:1', { [role]: title });
    assert.equal(d.versionTitle, title);
    assert.equal(d.heVersionTitle, title);
    assert.ok(ctx.versionHasText_(d.he) && ctx.versionHasText_(d.text));
    assert.equal(d.sourceVersion.actualLanguage, 'he');
    assert.equal(d.translationVersion.actualLanguage, 'en');
    return { ref: d.ref, selectedRole: role, sharedTitle: title };
  });
}
check('literal edition-title whitespace', () => {
  const title = 'The Philosophical Tanakh ';
  const d = ctx.findReference('Genesis 1:1', { en: title, he: sourceTitle });
  assert.equal(d.versionTitle, title);
  assert.ok(ctx.versionHasText_(d.text));
  return { ref: d.ref, translation: d.versionTitle };
});
check('spanning range and formatted chapter boundaries', () => {
  const d = ctx.findReference('Genesis 1:31-2:1');
  assert.equal(d.ref, 'Genesis 1:31-2:1');
  assert.equal(d.isSpanning, true);
  assert.ok(Array.isArray(d.he[0]) && Array.isArray(d.text[0]));
  const formatted = ctx.formatDataForPesukim(d, true);
  assert.match(formatted.text, /\(31\)/);
  assert.match(formatted.text, /Chapter 2\n\(1\)/);
  return { ref: d.ref, headings: Array.from(d.sectionHeadingLines) };
});
for (const [requested, expected] of [
  ['Obadiah', 'Obadiah 1'],
  ['Sefer HaChinukh', 'Sefer HaChinukh 1'],
  ['Berakhot 2a:1', 'Berakhot 2a:1'],
]) {
  check('bounded reference: ' + requested, () => {
    const d = ctx.findReference(requested);
    assert.equal(d.ref, expected);
    assert.ok(ctx.versionHasText_(d.he) || ctx.versionHasText_(d.text));
    return { requested, ref: d.ref };
  });
}
// A part between the book and its section level: contents in the sidebar
// (browse), its whole range elsewhere, read from /api/ref and /api/shape.
check('whole part: contents of Tosafot on Berakhot 2a', () => {
  const plan = ctx.resolveSefariaTextRef_('Tosafot on Berakhot 2a', true);
  const contents = plan.resolved && plan.resolved.bookContents;
  assert.ok(contents, 'no contents');
  const entries = Array.from(contents, (e) => e.label + ' · ' + e.segments);
  assert.deepEqual(entries.slice(0, 2), ['Whole amud · 5', 'Line 1 · 1']);
  assert.equal(contents[0].ref, 'Tosafot on Berakhot 2a:1-13');
  return { ref: plan.resolved.ref, entries };
});
for (const [requested, expected, segments] of [
  ['Tosafot on Berakhot 2a', 'Tosafot on Berakhot 2a:1-13', 5],
  ['Rashi on Genesis 1', 'Rashi on Genesis 1:1-31', 55],
  ['Rashi on Exodus 12', 'Rashi on Exodus 12:1-49', 126],
]) {
  check('whole part: ' + requested + ' fetched whole', () => {
    const d = ctx.findReference(requested);
    assert.equal(d.ref, expected);
    assert.equal(d.contentsNotice, undefined);
    assert.equal(d.wholeSection.segments, segments);
    assert.equal(d.wholeSection.size, 'ok');
    return { requested, ref: d.ref, segments, characters: d.wholeSection.characters };
  });
}
check('whole part: Or HaChaim on Genesis 1 is long by its characters', () => {
  const d = ctx.findReference('Or HaChaim on Genesis 1');
  assert.equal(d.wholeSection.size, 'long');
  assert.ok(d.wholeSection.segments < ctx.WHOLE_SECTION_LIMITS_.segments);
  assert.ok(d.wholeSection.characters > ctx.WHOLE_SECTION_LIMITS_.characters);
  return { ref: d.ref, segments: d.wholeSection.segments, characters: d.wholeSection.characters, message: d.wholeSection.message };
});
// Tiers of a book with named parts: its index schema paired with its shape.
check('tiers: Siddur Ashkenaz opens at its parts', () => {
  const plan = ctx.resolveSefariaTextRef_('Siddur Ashkenaz', true);
  const tier = plan.resolved;
  assert.equal(tier && tier.contentsOf, 'tier');
  const labels = Array.from(tier.bookContents, (e) => e.label);
  assert.ok(labels.includes('Weekday'), labels.join(', '));
  assert.equal(requests.filter((r) => r.path.includes('/v3/texts/')).length, 0);
  return { ref: tier.ref, labels };
});
check('tiers: Preparatory Prayers lists Modeh Ani, under three tiers', () => {
  const tier = ctx.resolveSefariaTextRef_('Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers', true).resolved;
  assert.equal(tier && tier.contentsOf, 'tier');
  assert.equal(tier.bookContents[0].ref, 'Siddur Ashkenaz, Weekday, Shacharit, Preparatory Prayers, Modeh Ani');
  assert.deepEqual(Array.from(tier.path, (p) => p.label), ['Siddur Ashkenaz', 'Weekday', 'Shacharit']);
  return { ref: tier.ref, entries: tier.bookContents.length };
});
check('tiers: Tanya Part I lists its chapters inline', () => {
  const tier = ctx.resolveSefariaTextRef_('Tanya, Part I; Likkutei Amarim', true).resolved;
  assert.equal(tier && tier.contentsOf, 'tier');
  const chapter = Array.from(tier.bookContents).find((e) => e.label === 'Chapter 1');
  assert.equal(chapter && chapter.ref, 'Tanya, Part I; Likkutei Amarim 1');
  return { ref: tier.ref, entries: tier.bookContents.length };
});
check('tiers: Pesach Haggadah pairs its parts', () => {
  const tier = ctx.resolveSefariaTextRef_('Pesach Haggadah', true).resolved;
  assert.equal(tier && tier.contentsOf, 'tier');
  return { ref: tier.ref, labels: Array.from(tier.bookContents, (e) => e.label) };
});
// Which translation each of several sections takes (getSectionsTranslationCoverage).
check('coverage: Tosafot on Berakhot 2a, lines 1 and 10, in English', () => {
  const answer = ctx.getSectionsTranslationCoverage(['Tosafot on Berakhot 2a:1', 'Tosafot on Berakhot 2a:10', 'Tosafot on Berakhot 2a'], { language: 'en' });
  assert.equal(answer.incomplete, false);
  const [one, ten, whole] = answer.sections;
  const buckler = 'Tosafot, Translated by Jan Buckler.';
  const community = 'Sefaria Community Translation';
  assert.deepEqual([one.checked, one.segments, one.editions[buckler], one.editions[community]], [true, 1, 1, undefined]);
  assert.deepEqual([ten.segments, ten.editions[buckler], ten.editions[community]], [2, 2, 2]);
  assert.deepEqual([whole.segments, whole.editions[buckler], whole.editions[community]], [5, 5, 4], 'the whole amud, as inserted');
  // A commentary, filed as such, so Commentary (inline commentary) never applies.
  assert.deepEqual(Array.from(one.categories).slice(0, 3), ['Talmud', 'Bavli', 'Rishonim on Talmud']);
  assert.equal(ctx.sourceCommentaryProfile_({ versionTitle: buckler, actualLanguage: 'en', categories: one.categories, indexTitle: one.indexTitle }), 'none');
  return { sections: Array.from(answer.sections, (s) => ({ ref: s.ref, segments: s.segments, editions: s.editions })) };
});
check('coverage: a section fetched in its chosen translation answers under that exact title', () => {
  for (const [ref, title] of [
    ['Tosafot on Berakhot 2a:1', 'Tosafot, Translated by Jan Buckler.'],
    ['Tosafot on Berakhot 2a:10', 'Sefaria Community Translation'],
    ['Tosafot on Berakhot 2a', 'Sefaria Community Translation'],
  ]) {
    const d = ctx.findReference(ref, { en: title });
    assert.equal(d.versionTitle, title, ref);
  }
  return { ok: true };
});
check('coverage: Genesis 2 and 4 in French', () => {
  const answer = ctx.getSectionsTranslationCoverage(['Genesis 2', 'Genesis 4'], { language: 'fr' });
  assert.equal(answer.incomplete, false);
  for (const section of answer.sections) {
    assert.ok(section.checked && section.segments > 0, section.ref);
    assert.ok(Object.keys(section.editions).length > 0, section.ref + ': no French edition');
  }
  return { sections: Array.from(answer.sections, (s) => ({ ref: s.ref, segments: s.segments, editions: s.editions })) };
});
check('structural heading without arbitrary chapter', () => {
  const before = requests.length;
  const d = ctx.findReference('Pesach Haggadah');
  assert.equal(d.ref, 'Pesach Haggadah');
  assert.equal(ctx.versionHasText_(d.he) || ctx.versionHasText_(d.text), false);
  assert.equal(requests.slice(before).some((r) => r.path.includes('/v3/texts/')), false);
  return { ref: d.ref };
});
check('missing exact edition does not substitute', () => {
  const d = ctx.findReference('Genesis 1:1', { en: 'No such edition migration test', he: sourceTitle });
  assert.equal(d.versionTitle, '');
  assert.equal(ctx.versionHasText_(d.text), false);
  assert.equal(d.heVersionTitle, sourceTitle);
  return { ref: d.ref, warnings: d.warnings.length };
});
check('per-passage availability for every language family', () => {
  const available = ctx.getTranslationAvailability('Genesis 1:1');
  assert.ok(available && Object.keys(available.versions).length > 2);
  assert.equal(available.versions['Bible du Rabbinat 1899 [fr]'], true);
  const before = requests.length;
  assert.ok(ctx.getTranslationAvailability('Genesis 1:1'));
  assert.equal(requests.length, before);
  return { ref: available.ref, editions: Object.keys(available.versions).length };
});
check('display preferences retain pointed transliteration source', () => {
  const d = ctx.findReferenceWithPreferences_('Genesis 1:1', { nekudot: 'false', teamim: 'false' });
  assert.doesNotMatch(d.he, /[\u0591-\u05BD]/);
  assert.match(d.heTransliterationSource, /[\u0591-\u05BD]/);
  return { ref: d.ref };
});

// A–D: verify edition metadata and annotation policy through the live reader.
function sourceOutput(data, mode, notesMode) {
  const prepared = ctx.prepareSourceCommentaryData_(data, mode);
  const formatted = ctx.formatDataForPesukim(Object.assign({}, prepared), false);
  return ctx.processSourceText_(formatted.text, {
    commentaryMode: mode,
    commentaryProfile: prepared.commentaryPrepared ? 'none' : ctx.sourceCommentaryProfile_(prepared),
    notesMode: notesMode || 'omit',
    stripBracketDelimiters: !!prepared.commentaryPunctuationStripped,
  });
}
const silverstein = 'The Rashi chumash by Rabbi Shraga Silverstein';
const jps = 'THE JPS TANAKH: Gender-Sensitive Edition';
check('commentary: Silverstein Torah brackets and punctuation', () => {
  const d = ctx.findReference('Genesis 1:1', { en: silverstein });
  assert.equal(ctx.sourceCommentaryProfile_(d), 'bracketed');
  const dropped = sourceOutput(d, 'only');
  assert.match(dropped.text, /of the heavens and the earth/);
  assert.doesNotMatch(dropped.text, /attribute of justice/);
  const combined = sourceOutput(d, 'discard');
  assert.match(combined.text, /attribute of justice/);
  assert.doesNotMatch(combined.text, /[\[\]]/);
  const stripped = ctx.applyPunctuationPreferences(d, { getProperty: (key) => key === 'translation_punctuation' ? 'false' : null });
  const noPunctuation = sourceOutput(stripped, 'only');
  assert.doesNotMatch(noPunctuation.text, /attribute of justice|[\[\]]/);
  return { ref: d.ref, profile: ctx.sourceCommentaryProfile_(d) };
});
check('commentary: Silverstein malformed verse stays whole', () => {
  const d = ctx.findReference('Genesis 49:17', { en: silverstein });
  const prepared = ctx.prepareSourceCommentaryData_(d, 'only');
  assert.equal(prepared.commentaryMalformed, true);
  assert.equal(sourceOutput(d, 'only').text, sourceOutput(d, 'keep').text);
  return { ref: d.ref, preservedMalformedSegment: true };
});
check('commentary: Silverstein Ketuvim brackets', () => {
  const d = ctx.findReference('Psalms 1:1', { en: 'The Rashi Ketuvim by Rabbi Shraga Silverstein' });
  assert.equal(ctx.sourceCommentaryProfile_(d), 'bracketed');
  assert.ok(sourceOutput(d, 'keep').text.length > sourceOutput(d, 'only').text.length);
  return { ref: d.ref, profile: ctx.sourceCommentaryProfile_(d) };
});
check('commentary: JPS semantic notes independent of Drop', () => {
  const d = ctx.findReference('Genesis 1:1', { en: jps });
  assert.equal(ctx.sourceCommentaryProfile_(d), 'none');
  const omit = sourceOutput(d, 'only', 'omit');
  const inline = sourceOutput(d, 'only', 'inline');
  const separate = sourceOutput(d, 'only', 'separate');
  assert.equal(omit.hasNotes, true);
  assert.match(omit.text, /When God began to create/);
  assert.equal(omit.text, sourceOutput(d, 'keep', 'omit').text);
  assert.ok(inline.text.length > omit.text.length);
  assert.match(separate.text, /Notes/);
  return { ref: d.ref, notes: omit.notes.length, unknownProfilePreservesWords: true };
});
check('commentary: JPS supplied bracket words are translation', () => {
  const d = ctx.findReference('Genesis 1:30', { en: jps });
  assert.match(sourceOutput(d, 'only').text, /\[I give\]/);
  return { ref: d.ref, suppliedWordsPreserved: true };
});
check('commentary: Davidson bold base and explanation', () => {
  const d = ctx.findReference('Berakhot 2a:1', { en: 'William Davidson Edition - English' });
  assert.equal(ctx.sourceCommentaryProfile_(d), 'bold-base');
  assert.ok(sourceOutput(d, 'keep').text.length > sourceOutput(d, 'only').text.length);
  assert.equal(sourceOutput(d, 'keep').text, sourceOutput(d, 'discard').text);
  return { ref: d.ref, profile: ctx.sourceCommentaryProfile_(d) };
});
check('commentary: Davidson Mishnah bold base and explanation', () => {
  const d = ctx.findReference('Mishnah Sanhedrin 10:1', { en: 'William Davidson Edition - English' });
  assert.equal(ctx.sourceCommentaryProfile_(d), 'bold-base');
  assert.ok(sourceOutput(d, 'keep').text.length > sourceOutput(d, 'only').text.length);
  assert.equal(sourceOutput(d, 'keep').text, sourceOutput(d, 'discard').text);
  return { ref: d.ref, profile: ctx.sourceCommentaryProfile_(d) };
});
// The editions registered from the 2026-12-06 survey (sefaria-api-migration.md §C).
for (const [ref, title, profile] of [
  ['Numbers 19:17', 'The Kehot Chumash; Chabad House Publications, Los Angeles', 'bold-base'],
  ['Ruth 2:2', 'Rut; Based on Malbim. Trans. M Atlas, 2026', 'bold-base'],
  ['Esther 2:13', 'Esther; Based on Malbim. Trans. Moshe Atlas, 2026', 'bold-base'],
  ['Song of Songs 5:15', 'Song of Songs; Based on Malbim. Trans. M Atlas, 2026', 'bold-base'],
  ['Introduction to Sulam Commentary 17', 'The Sefaria Sulam, 2023', 'bold-base'],
  ['Mishnah Berakhot 1:2', 'The Mishna with Obadiah Bartenura by Rabbi Shraga Silverstein', 'bracketed'],
]) {
  check('commentary: ' + title.split(/[;,.]/)[0] + ' (' + ref + ')', () => {
    const d = ctx.findReference(ref, { en: title });
    assert.equal(ctx.sourceCommentaryProfile_(d), profile);
    assert.ok(sourceOutput(d, 'keep').text.length > sourceOutput(d, 'only').text.length);
    if (profile === 'bold-base') assert.equal(sourceOutput(d, 'keep').text, sourceOutput(d, 'discard').text);
    return { ref: d.ref, profile };
  });
}

// Traditional citation forms (citation-abbreviations.gs). Sefaria's Ref API
// accepts none of the word-for-word forms for most sections; the lookup must
// land on the title the section is filed under.
for (const [cited, ref] of [
  ['Hil. Shabbat 1:1', 'Mishneh Torah, Sabbath 1:1'],
  ['Rambam, Hilchos Teshuva 3:4', 'Mishneh Torah, Repentance 3:4'],
  ['Hil. Avodah Zarah 2:3', 'Mishneh Torah, Foreign Worship and Customs of the Nations 2:3'],
  ['Hil. Nachalot 1:1', 'Mishneh Torah, Inheritances 1:1'],
]) {
  check('citation: ' + cited, () => {
    const tried = ctx.buildReferenceVariants_(cited);
    const d = ctx.findReference(cited);
    assert.ok(d, 'nothing resolved; tried ' + JSON.stringify(tried));
    assert.equal(d.ref, ref);
    assert.equal(d.indexTitle, ref.replace(/ [0-9:]+$/, ''));
    assert.ok(ctx.versionHasText_(d.he));
    return { ref: d.ref, heRef: d.heRef, tried: tried.indexOf(ref) + 1 };
  });
}
check('citation: every Mishneh Torah section title is one Sefaria accepts', () => {
  // The Ref API, one request a second: Sefaria refuses bursts.
  const refused = [];
  ctx.MISHNEH_TORAH_SECTIONS_.forEach((section) => {
    execFileSync('sleep', ['1']);
    const title = 'Mishneh Torah, ' + section[0];
    const meta = JSON.parse(fetchResponse('https://www.sefaria.org/api/ref/' + encodeURIComponent(title)).getContentText());
    if (meta.is_ref !== true || meta.index_title !== title) refused.push(title);
  });
  assert.deepEqual(refused, []);
  return { sections: ctx.MISHNEH_TORAH_SECTIONS_.length };
});

console.log(JSON.stringify({
  observedAt: new Date().toISOString(), passed: results.filter((r) => r.status === 'PASS').length,
  failed: results.filter((r) => r.status === 'FAIL').length, httpRequests: requests.length,
  environment: 'Local production .gs functions + live Sefaria; no Google Docs deployment',
}));
