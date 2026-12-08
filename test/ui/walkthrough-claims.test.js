// The walkthroughs, the user guide, the README and Help describe what the code
// does, in the places where they had drifted from it.
//
// Pinned after the 2026-12-08 reconciliation of docs/walkthroughs/:
// - the developer walkthrough said the Session Library list never reached the
//   server, though its window hands it over through Apps Script's user cache
//   (PRIVACY.md §3);
// - Link Texts and Gematriya Count were said to cover "the whole document"
//   with nothing selected (the Gematriya dialog itself said "Entire
//   document"); both read the open tab's body only, and Unlink
//   Sources is the one command that visits every tab, header, footer and
//   footnote;
// - Notes was described as starting on Omit (the default is Separate);
// - the transliteration styles, the direction of a translation and the ways
//   to install a build before release were missing or incomplete.
//
// These are phrase checks on prose, so they pin the facts, not the wording.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, readAppScriptFile } = require('./test-utils');

// Whitespace-normalized, so a phrase may wrap across lines.
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8').replace(/\s+/g, ' ');

const WALKTHROUGHS = [
  'docs/walkthroughs/1-stress-test.md',
  'docs/walkthroughs/2-developer.md',
  'docs/walkthroughs/3-advanced-user.md',
  'docs/walkthroughs/4-returning-user.md',
  'docs/walkthroughs/5-new-user.md',
  'docs/walkthroughs/google-docs-walkthrough.md',
  'docs/walkthroughs/README.md',
];
const DOCUMENTS = [...WALKTHROUGHS, 'README.md'];
const help = readAppScriptFile('help-modal.html').replace(/\s+/g, ' ');

test('the developer walkthrough describes the Session Library hand-off as PRIVACY.md does', () => {
  const developer = read('docs/walkthroughs/2-developer.md');
  assert.doesNotMatch(developer, /never reach(es)? the server/i);
  for (const name of ['saveSessionLibraryAction', 'checkSessionLibraryAction', 'SL_DIALOG_ACTION', 'PRIVACY.md']) {
    assert.ok(developer.includes(name), '2-developer.md does not name ' + name);
  }
  // The privacy policy is the reference the walkthrough points to.
  assert.match(read('docs/PRIVACY.md'), /Session Library/);
});

test('no document says Link Texts or Gematriya Count covers the whole document without a selection', () => {
  const sources = [...DOCUMENTS.map((file) => [file, read(file)]), ['help-modal.html', help]];
  for (const [file, text] of sources) {
    assert.doesNotMatch(text, /(?:whole|entire) document body/i, file);
    assert.doesNotMatch(text, /document-body scope/i, file);
    assert.doesNotMatch(text, /in the document body if no text is selected/i, file);
    assert.doesNotMatch(text, /Gematriya[^.|]*?(?:of|for) the whole document/i, file);
  }
  // The guide and the README name the tab, and Unlink Sources as the command that reaches every tab.
  for (const file of ['docs/walkthroughs/google-docs-walkthrough.md', 'README.md', 'docs/walkthroughs/4-returning-user.md']) {
    const text = read(file);
    assert.match(text, /body of the tab you have open/, file);
    assert.match(text, /Unlink Sources[^|]{0,400}?every tab/, file);
  }
});

test('the Gematriya Count dialog names the scope the server counts', () => {
  // With no selection, getGematriyaStats_ counts doc.getBody(): the open tab's
  // body. The dialog said "Entire document" for it.
  const server = fs.readFileSync(path.join(ROOT, 'apps-script/server/menu.gs'), 'utf8');
  const stats = server.slice(server.indexOf('function getGematriyaStats_'));
  assert.match(stats.slice(0, stats.indexOf('\n}')), /doc\.getBody\(\)\.getText\(\)/);

  const dialog = readAppScriptFile('gematriya-count.html');
  assert.ok(dialog.includes(`'Selected text' : "This tab's body"`), 'the scope badge');
  assert.ok(dialog.includes(`'selection' : "body of this tab"`), 'the empty-state message');
  assert.doesNotMatch(dialog, /Entire document|'document'\)/);
  for (const file of [...DOCUMENTS, 'docs/live-test-checklist-2.0.0.md']) {
    assert.doesNotMatch(read(file), /Entire document/, file);
  }
});

test('Link Texts names the scope it scans in its messages, Preferences, Help and the release notes', () => {
  // Without a selection captureLinkerScope_ scans doc.getBody(): the open
  // tab's body. Its messages said "link the whole document", "scan the whole
  // document" and "No text in this document". "Whole document" is still the
  // name of a scan mode (Preferences → Linking), which is not a scope claim.
  const server = fs.readFileSync(path.join(ROOT, 'apps-script/server/document-actions.gs'), 'utf8');
  const dialog = readAppScriptFile('linker-results.html');
  const surfaces = {
    'document-actions.gs': server,
    'linker-results.html': dialog,
    'preferences.html': readAppScriptFile('preferences.html'),
    'help-modal.html': readAppScriptFile('help-modal.html'),
    'release-notes.html': readAppScriptFile('release-notes.html'),
  };
  for (const [file, text] of Object.entries(surfaces)) {
    const flat = text.replace(/\s+/g, ' ');
    assert.doesNotMatch(flat, /(?:link|scan|send) the whole document/, file);
    assert.doesNotMatch(flat, /whole document body|uploads the entire body/, file);
    assert.doesNotMatch(flat, /'this document'/, file);
  }
  const selectionMessage = 'No text is selected. Select text, or clear the selection to link the body of the tab you have open.';
  assert.ok(server.includes(selectionMessage), 'captureLinkerScope_ names the tab');
  for (const [file, text] of [['document-actions.gs', server], ['linker-results.html', dialog]]) {
    assert.ok(text.includes('No text in the body of this tab looks like a Sefaria reference. Other tabs, headers, footers and footnotes are not scanned.'), file);
    assert.ok(text.includes('No text in the selection looks like a Sefaria reference.'), file);
  }
  // The stress test (7.17h–7.17k) and the live test checklist (J21–J24) quote
  // each message as the code writes it.
  const stress = read('docs/walkthroughs/1-stress-test.md');
  const checklist = read('docs/live-test-checklist-2.0.0.md');
  for (const message of [
    selectionMessage,
    'No text in the selection looks like a Sefaria reference. Clear the selection to scan the body of the tab you have open. If you expected a match, try the Whole document scanning preference.',
    'No text in the body of this tab looks like a Sefaria reference. Other tabs, headers, footers and footnotes are not scanned. If you expected a match, try the Whole document scanning preference.',
    'No text in the selection looks like a Sefaria reference. To scan the body of the tab you have open, clear the selection first.',
    'No text in the body of this tab looks like a Sefaria reference. Other tabs, headers, footers and footnotes are not scanned.',
  ]) {
    assert.ok(stress.includes(message), '1-stress-test.md does not quote: ' + message);
    assert.ok(checklist.includes(message), 'live-test-checklist-2.0.0.md does not quote: ' + message);
  }
});

test('Notes is described with Separate as its default, never Omit', () => {
  for (const file of [...DOCUMENTS, 'apps-script/release-notes.html']) {
    const text = read(file);
    assert.doesNotMatch(text, /Omit[^.|]{0,40}\(?the default/i, file);
    assert.doesNotMatch(text, /Notes (?:starts|defaults) (?:on|to) Omit/i, file);
  }
  assert.match(read('docs/walkthroughs/google-docs-walkthrough.md'), /Notes from Separate \(the default\)/);
});

test('the guide and the power-user tour name every transliteration style the engine offers', () => {
  const engine = fs.readFileSync(path.join(ROOT, 'apps-script/transliteration.gs'), 'utf8');
  const labels = [...engine.matchAll(/\{ key: "[a-z_]+", label: "([^"]+)" \}/g)].map((match) => match[1]);
  assert.equal(labels.length, 9, 'expected the nine schemes in TRANSLITERATION_SCHEMES');

  const guide = read('docs/walkthroughs/google-docs-walkthrough.md');
  for (const label of labels) assert.ok(guide.includes(label), 'the guide does not list ' + label);

  const advanced = read('docs/walkthroughs/3-advanced-user.md');
  // The tour groups the styles; each one's distinguishing name is there.
  for (const name of ['Simple English', 'Traditional', 'Modern Israeli', 'Ashkenazi', 'Academic (full)',
    'ALA-LC', 'BGN/PCGN 2018', 'IPA', 'Tiberian-ish']) {
    assert.ok(advanced.includes(name), '3-advanced-user.md does not name ' + name);
  }
  for (const text of [guide, advanced]) {
    assert.match(text, /Double dagesh chazak/);
    assert.match(text, /Write the Name as/);
    assert.match(text, /Transliteration Mapping/);
  }
});

test('the developer, power-user and stress-test scripts cover a right-to-left translation', () => {
  for (const file of ['docs/walkthroughs/1-stress-test.md', 'docs/walkthroughs/2-developer.md',
    'docs/walkthroughs/3-advanced-user.md', 'docs/walkthroughs/google-docs-walkthrough.md', 'README.md']) {
    const text = read(file);
    assert.match(text, /Yiddish/, file);
    assert.match(text, /right[- ]to[- ]left/i, file);
  }
  assert.ok(read('docs/walkthroughs/2-developer.md').includes('sourceTranslationDirection_'));
});

test('the guide, the README and the walkthroughs tell a preview copy from a test deployment', () => {
  for (const file of ['README.md', 'docs/walkthroughs/google-docs-walkthrough.md', 'docs/walkthroughs/README.md',
    'docs/walkthroughs/1-stress-test.md', 'docs/walkthroughs/2-developer.md']) {
    const text = read(file);
    assert.match(text, /test deployment/i, file);
    assert.match(text, /preview (?:copy|document)/i, file);
  }
  // Neither the guide nor the README claims the Marketplace release exists.
  for (const file of ['README.md', 'docs/walkthroughs/google-docs-walkthrough.md']) {
    assert.match(read(file), /not on the (?:Google Workspace )?Marketplace yet/, file);
  }
});
