const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The Slides add-on as a project (apps-script-slides/): its own manifest and
// scopes, a .clasp.json that names no real script, a deploy job that is
// skipped until a repository opts in, and no call into the Docs add-on's
// Docs-only code. And the other side of the fence: adding it changed neither
// the Docs add-on's scopes nor its project.

const ROOT = path.resolve(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const json = (file) => JSON.parse(read(file));

function walk(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full, ext);
    return full.endsWith(ext) ? [full] : [];
  });
}

test('the Slides manifest asks for the current presentation, the UI, external requests and storage, and nothing else', () => {
  const manifest = json('apps-script-slides/appsscript.json');
  assert.deepEqual(manifest.oauthScopes, [
    'https://www.googleapis.com/auth/presentations.currentonly',
    'https://www.googleapis.com/auth/script.container.ui',
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.storage',
  ]);
  assert.ok(!manifest.oauthScopes.some((scope) => /documents|drive|presentations$/.test(scope)), 'no documents, Drive or all-presentations scope');
  assert.deepEqual(Object.keys(manifest.addOns).sort(), ['common', 'slides']);
  assert.equal(manifest.runtimeVersion, 'V8');
  assert.deepEqual(manifest.dependencies, {}, 'no advanced service or library');
});

test('the Docs manifest is as it was: its four scopes, no presentations scope, a Docs add-on only', () => {
  const manifest = json('apps-script/appsscript.json');
  assert.deepEqual(manifest.oauthScopes, [
    'https://www.googleapis.com/auth/documents.currentonly',
    'https://www.googleapis.com/auth/script.container.ui',
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.storage',
  ]);
  assert.deepEqual(Object.keys(manifest.addOns).sort(), ['common', 'docs']);
  assert.equal(manifest.addOns.common.name, 'Sefaria for Google Docs');
});

test('apps-script-slides/.clasp.json names no script: a placeholder, marked as one', () => {
  const clasp = json('apps-script-slides/.clasp.json');
  assert.match(clasp.scriptId, /^PLACEHOLDER/);
  assert.match(clasp.scriptId, /not-a-script-id/i);
  assert.equal(clasp.rootDir, '.');
  // It is not the Docs project's ID, in whole or in part.
  const docs = json('.clasp.json');
  assert.notEqual(clasp.scriptId, docs.scriptId);
  assert.equal(docs.rootDir, 'apps-script', 'the Docs project still pushes apps-script/ only');
  // Nothing under the Slides project names the Docs script either.
  for (const file of walk(path.join(ROOT, 'apps-script-slides'), '')) {
    assert.ok(!fs.readFileSync(file, 'utf8').includes(docs.scriptId), path.relative(ROOT, file));
  }
});

test('the deploy workflow has a Slides job keyed on CLASP_SCRIPT_ID_SLIDES, skipped when unset, naming no ID', () => {
  const workflow = read('.github/workflows/deploy.yml');
  const jobs = workflow.slice(workflow.indexOf('\njobs:'));
  const job = (name) => {
    const start = jobs.indexOf('\n  ' + name + ':\n');
    assert.ok(start >= 0, 'no job ' + name);
    const rest = jobs.slice(start + 1);
    const next = rest.slice(1).search(/\n  [a-z][a-z-]*:\n/);
    // Comment lines between jobs describe the next one.
    return (next < 0 ? rest : rest.slice(0, next + 1)).split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
  };
  for (const name of ['verify-slides', 'deploy-slides']) {
    assert.match(job(name), /if: github\.ref == 'refs\/heads\/master' && vars\.CLASP_SCRIPT_ID_SLIDES != ''/, name);
  }
  const deploy = job('deploy-slides');
  assert.match(deploy, /needs: verify-slides/);
  assert.match(deploy, /working-directory: apps-script-slides/);
  assert.match(deploy, /apps-script-slides\/\.clasp\.json/);
  assert.match(deploy, /startswith\('PLACEHOLDER'\)/, 'the placeholder is never pushed to');
  const verify = job('verify-slides');
  assert.match(verify, /npm test/);
  assert.match(verify, /node tools\/sync-core\.js --check/);
  assert.match(verify, /bash pre_clasp_qc\.sh apps-script-slides/);
  // The Docs jobs are still keyed on their own variable.
  for (const name of ['verify', 'deploy']) {
    assert.match(job(name), /vars\.CLASP_SCRIPT_ID != ''/, name);
    assert.doesNotMatch(job(name), /CLASP_SCRIPT_ID_SLIDES/, name);
  }
  // No script ID anywhere in the workflow: the Docs project's, or anything shaped like one.
  assert.ok(!workflow.includes(json('.clasp.json').scriptId));
  assert.doesNotMatch(workflow, /['"][A-Za-z0-9_-]{40,}['"]/);
});

test('the test workflow checks the Slides project on every branch', () => {
  const workflow = read('.github/workflows/test.yml');
  assert.match(workflow, /bash pre_clasp_qc\.sh apps-script\n/);
  assert.match(workflow, /bash pre_clasp_qc\.sh apps-script-slides\n/);
  assert.match(workflow, /node tools\/sync-core\.js --check/);
});

// ── No call into Docs-only code ────────────────────────────────────────────
// The shared files were written inside the Docs add-on and name functions
// that live in its Docs-only files. In Apps Script a missing function fails
// only when the line runs. Every such name the Slides project uses and does
// not define is listed here with why that line is not reached; a new one
// fails this test until it is defined in the Slides project or explained.
const NOT_REACHED_IN_SLIDES = {
  documentPreferencesKey_: 'preferences.gs asks `typeof documentPreferencesKey_ === "function"` first: a presentation has no per-document settings.',
  readDocumentPreferenceValues_: 'Called only after documentPreferencesKey_ exists (see above).',
  applyUiModeSwitch_: 'settings-file.gs, on importing a settings file with an interface mode. The Slides add-on has no settings-file import yet.',
};

function topLevelNames(files) {
  const names = new Map();
  for (const file of files) {
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/^(?:function\s+([A-Za-z_$][\w$]*)|(?:const|var|let)\s+([A-Za-z_$][\w$]*))/gm)) {
      names.set(m[1] || m[2], path.relative(ROOT, file));
    }
  }
  return names;
}

test('every Docs add-on function the Slides project names is defined in it, or listed as not reached', () => {
  const docsNames = topLevelNames(walk(path.join(ROOT, 'apps-script'), '.gs'));
  const slidesFiles = walk(path.join(ROOT, 'apps-script-slides'), '.gs');
  const slidesNames = topLevelNames(slidesFiles);
  const missing = {};
  for (const file of slidesFiles) {
    const code = fs.readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const name of docsNames.keys()) {
      if (slidesNames.has(name)) continue;
      const used = new RegExp('(?<![\\w$.\'"])' + name.replace(/\$/g, '\\$') + '(?![\\w$\'"])').test(code);
      if (used) (missing[name] = missing[name] || []).push(path.relative(ROOT, file));
    }
  }
  const unexplained = Object.keys(missing).filter((name) => !NOT_REACHED_IN_SLIDES[name]);
  assert.deepEqual(unexplained.map((name) => name + ' (defined in ' + docsNames.get(name) + ', used by ' + missing[name].join(', ') + ')'), [],
    'The Slides project uses Docs add-on functions it does not have. Add the file to tools/core-manifest.json if it has no Docs call, define a Slides version in server/slides-host.gs, or list it in NOT_REACHED_IN_SLIDES with the reason.');
  // And the list holds nothing stale.
  for (const name of Object.keys(NOT_REACHED_IN_SLIDES)) {
    assert.ok(missing[name], name + ' is no longer missing from the Slides project: remove it from NOT_REACHED_IN_SLIDES');
  }
});

test('the Slides project\'s own code makes no Docs call, and its insert code goes through SlidesApp', () => {
  for (const file of walk(path.join(ROOT, 'apps-script-slides'), '.gs')) {
    const code = fs.readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /\bDocumentApp\s*\./, path.relative(ROOT, file));
  }
  assert.match(read('apps-script-slides/server/slides-insert.gs'), /SlidesApp\.getActivePresentation\(\)/);
});

test('the simple triggers are at the project root and build the menu without reading a stored preference', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'apps-script-slides/triggers.gs')));
  const triggers = read('apps-script-slides/triggers.gs');
  assert.match(triggers, /^function onInstall\(e\)/m);
  assert.match(triggers, /^function onOpen\(e\)/m);
  const onOpen = triggers.slice(triggers.indexOf('function onOpen'));
  assert.doesNotMatch(onOpen, /PropertiesService|getPreferences/, 'onOpen runs before authorization in AuthMode.NONE');
});

test('the Slides add-on\'s version is docs/VERSION-slides.json\'s, wherever it is written, and is not the Docs add-on\'s', () => {
  const manifest = json('docs/VERSION-slides.json');
  assert.equal(manifest.version, '0.1', 'the owner set 0.1, to become 1.0 when they say so: do not move it');
  assert.equal(manifest.status, 'in-development');
  assert.equal(manifest.released, null);
  assert.ok(manifest.surfaces.length >= 2);
  for (const surface of manifest.surfaces) {
    assert.ok(read(surface.file).includes(surface.shows), surface.file + ' does not show: ' + surface.shows);
    assert.ok(surface.shows.includes(manifest.version), surface.file);
  }
  // The Docs add-on's manifest is its own: it does not list the Slides project.
  const docs = json('docs/VERSION.json');
  for (const entry of docs.surfaces.concat(docs.docs)) assert.doesNotMatch(entry.file, /slides/i, entry.file);
  assert.notEqual(docs.version, manifest.version);
});

test('the QC script takes either root, and knows the Slides project keeps shared partials under core/', () => {
  const qc = read('pre_clasp_qc.sh');
  assert.match(qc, /ROOT="\$\{1:-\.\}"/);
  assert.match(qc, /"core\/sidebar\.html", "slides\/preferences\.html", "slides\/overflow-warning\.html",\s*"slides\/help-modal\.html"/);
  assert.match(qc, /def resolve_include\(ref, keys\)/);
});
