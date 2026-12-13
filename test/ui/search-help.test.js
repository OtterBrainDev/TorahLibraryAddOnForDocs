// Help and the documents describe the Texts search as it works.
//
// Pinned after the search was enhanced (2026-12): Help's Texts topic explains
// the two lists, what a result row shows, the line that says how many
// passages are listed and "Show more results"; About → New in 2.0 lists it;
// no current document still says a traditional citation resolves to a
// "Mishneh Torah, Hilchot ..." title (Sefaria files the section as "Mishneh
// Torah, Sabbath"), and none says a root title opens at its first chapter
// where the sidebar offers its table of contents; the changelog files the
// search work under enhancements, apart from the fixes.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, readAppScriptFile } = require('./test-utils');

const doc = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const help = readAppScriptFile('help-modal.html');
const topic = (id) => {
  const start = help.indexOf('id="' + id + '"');
  assert.ok(start >= 0, 'Help has no topic ' + id);
  return help.slice(start, help.indexOf('</section>', start));
};

test('Help → Find a text explains the two lists, a result row, the count and Show more results', () => {
  const texts = topic('texts');
  for (const phrase of ['Library matches', 'Search results', 'Show more results', 'how many passages are shown',
    'Tanakh › Torah', 'Mishneh Torah, Sabbath 1:1', 'table of contents']) {
    assert.ok(texts.includes(phrase), 'Help → Find a text does not mention: ' + phrase);
  }
  // The filter is described as it behaves: results stay while they are checked.
  assert.match(texts, /stay listed while they are checked/);
  // The topic is found by the words a reader would search Help for.
  assert.match(texts, /data-search-terms="[^"]*show more results[^"]*"/);
});

test('About → New in 2.0 lists the search results by passage, and the citation as it resolves', () => {
  const about = help.slice(help.indexOf('Finding a text <span class="teaser">'));
  assert.match(about, /<span class="tag tag-improved">Improved<\/span><strong>Search results by passage\.<\/strong>[^]*?<span class="where">Texts tab → Search results<\/span>/);
  assert.match(about, /<em>Hil\. Shabbat 1:1<\/em> finds <em>Mishneh Torah, Sabbath 1:1<\/em>/);
});

test('no current document describes the search as it used to work', () => {
  const current = ['README.md', 'docs/walkthroughs/google-docs-walkthrough.md', 'docs/live-test-checklist-2.0.0.md',
    'docs/walkthroughs/1-stress-test.md', 'docs/walkthroughs/2-developer.md', 'docs/walkthroughs/3-advanced-user.md',
    'docs/walkthroughs/4-returning-user.md', 'docs/walkthroughs/5-new-user.md'];
  current.forEach((file) => {
    const text = doc(file);
    assert.doesNotMatch(text, /Mishneh Torah, Hilchot/, file + ' names a title Sefaria does not accept');
    // The checklist names the label only to say no row may carry it.
    if (!/live-test-checklist/.test(file)) assert.doesNotMatch(text, /Single version/, file);
    assert.doesNotMatch(text, /Genesis`?[^|\n]{0,40}opens at (its first chapter|chapter 1)\b/i, file + ': a root title offers its table of contents');
  });
  assert.doesNotMatch(help, /Mishneh Torah, Hilchot/);
  for (const file of ['README.md', 'docs/walkthroughs/google-docs-walkthrough.md', 'docs/walkthroughs/3-advanced-user.md', 'docs/live-test-checklist-2.0.0.md']) {
    assert.match(doc(file), /Show more results/, file + ' does not mention Show more results');
  }
});

test('the changelog files the search work as enhancements, apart from the fixes', () => {
  const changelog = doc('docs/CHANGELOG.md');
  const unreleased = changelog.slice(changelog.indexOf('## Unreleased'), changelog.indexOf('\n## v'));
  const enhancements = unreleased.indexOf('### Search enhancements');
  const fixes = unreleased.indexOf('### Fixes');
  assert.ok(enhancements >= 0 && fixes > enhancements);
  const enhanced = unreleased.slice(enhancements, fixes);
  for (const phrase of ['Show more results', 'Library matches', 'one row per\n  passage', 'Mishneh Torah, Sabbath 1:1']) {
    assert.ok(enhanced.includes(phrase), 'Search enhancements does not mention: ' + phrase);
  }
  enhanced.split('\n- ').slice(1).forEach((item) => assert.match(item, /^\*\*(Enhanced|New): /, item.slice(0, 60)));
});

test('Help → Find a text says, in plain words, how to make the search wait longer or stop searching while typing', () => {
  const texts = topic('texts');
  assert.match(texts, /If it starts searching before you've finished typing/);
  assert.match(texts, /Preferences → Sidebar → Searching/);
  assert.doesNotMatch(texts, /Preferences → Search → Advanced/);
  assert.match(texts, /Wait before searching/);
  assert.match(texts, /If you'd rather it didn't search while you type at all/);
  assert.match(texts, /turn off <span class="ui-label">Search as you type<\/span>/);
  assert.match(texts, /press <kbd>Enter<\/kbd> or click the search button/);
  // Preferences → Sidebar is in Simple too, so there is no detour to explain.
  assert.doesNotMatch(texts, /Don't see the <span class="ui-label">Search<\/span> tab/);
  // What the sidebar shows lists Searching with the rest of the Sidebar tab.
  assert.match(topic('sidebar-controls'), /<span class="ui-label">Searching<\/span><\/td><td><em>Search as you type<\/em>[\s\S]*?<em>Wait before searching<\/em>/);
  // And Help's search finds the topic by the words a reader would use.
  assert.match(texts, /data-search-terms="[^"]*wait longer[^"]*"/);
});
