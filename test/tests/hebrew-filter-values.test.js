// Vowels and Cantillation "Off" store a filter value the server names.
//
// Off is the pair { nekudot: "false", nekudot_filter } (and teamim likewise).
// The filter used to be stored as the string "false", which is not one of
// normalizeHebrewDisplayFilters_'s values (always / tanakh / never;
// available / tanakh / torah / never): it worked only because the switch
// beside it was off, and it went into exported settings files. Pinned: every
// writer (the shared card, Preferences, first-run setup) stores "never"; the
// server reads the new pair and the old one alike; Link Texts' per-insertion
// overrides accept both, since a dialog opened before an update may still
// send the old one.
//
// Loaded with vm.runInContext; see AGENTS.md hard rule #3.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const properties = (values) => ({ getProperty: (key) => (key in values ? values[key] : null) });

test('every writer stores "never" for Off', () => {
  const card = vm.createContext({});
  vm.runInContext(read('apps-script/shared/composition-card/shared.html').replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, ''), card);
  assert.equal(card.ccVowelsPrefs('never').nekudot_filter, 'never');
  assert.equal(card.ccCantillationPrefs('never').teamim_filter, 'never');
  assert.match(read('apps-script/preferences/js.html'), /byId\('nekudot_filter'\)\.value = value === 'tanakh' \? 'tanakh' : \(value === 'never' \? 'never' : 'always'\)/);
  assert.match(read('apps-script/server/first-run.gs'), /set\('nekudot_filter', 'never'\)/);
  for (const file of ['apps-script/shared/composition-card/shared.html', 'apps-script/preferences/js.html', 'apps-script/server/first-run.gs']) {
    assert.doesNotMatch(read(file), /_filter['"]?\)?(\.value)?\s*[:=,]\s*'false'/, file + ' writes the filter as "false"');
  }
});

test('the server reads the new pair and the old one alike, and names "never"', () => {
  const server = vm.createContext({});
  vm.runInContext(read('apps-script/server/text-processing.gs'), server);
  const filters = (values) => ({ ...server.normalizeHebrewDisplayFilters_(properties(values)) });
  assert.deepEqual(filters({ nekudot: 'false', nekudot_filter: 'never', teamim: 'false', teamim_filter: 'never' }),
    { nekudotEnabled: false, nekudotFilter: 'never', teamimEnabled: false, teamimFilter: 'never' });
  const old = filters({ nekudot: 'false', nekudot_filter: 'false', teamim: 'false', teamim_filter: 'false' });
  assert.equal(old.nekudotEnabled, false);
  assert.equal(old.teamimEnabled, false);
});

test('Link Texts overrides accept the stored value and the older one', () => {
  const source = read('apps-script/server/document-actions.gs');
  const allow = (key) => source.match(new RegExp(key + ": \\[([^\\]]*)\\]"))[1];
  assert.match(allow('nekudot_filter'), /'never'/);
  assert.match(allow('nekudot_filter'), /'false'/);
  assert.match(allow('teamim_filter'), /'never'/);
  assert.match(allow('teamim_filter'), /'false'/);
});
