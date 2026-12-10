// Pins the entrance of the search's busy card (.results-busy, sidebar.html).
//
// That card shares .busy-card with the centred insert overlay, whose entrance
// animation (busy-card-in) animates transform: translate(-50%, -50%). An
// animation's value beats every ordinary declaration, so the results card's
// `transform: none` lost for the animation's length: the card appeared up
// and to the left of the list, then jumped into place. The results card has
// an entrance of its own, with no translate, and reduced motion still stops it.

const test = require('node:test');
const assert = require('node:assert/strict');

const { readAppScriptFile } = require('./test-utils');

const CSS = readAppScriptFile('css/utilities.html').replace(/\/\*[\s\S]*?\*\//g, '');

function ruleBody(css, selector) {
  for (const block of css.split('}')) {
    const [head, body] = block.split('{');
    if (body && head.split(',').map((s) => s.trim()).includes(selector)) return body;
  }
  throw new Error(`no rule for ${selector}`);
}

function keyframes(name) {
  const m = CSS.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`));
  assert.ok(m, `@keyframes ${name} exists`);
  return m[1];
}

test('the results busy card does not run the centring entrance animation', () => {
  const body = ruleBody(CSS, '.results-busy .busy-card');
  assert.match(body, /transform:\s*none/);
  const name = (body.match(/animation-name:\s*([\w-]+)/) || [])[1];
  assert.ok(name && name !== 'busy-card-in', 'the results card names its own entrance');
  assert.doesNotMatch(keyframes(name), /translate\(-50%/, 'its keyframes keep it in place');
  assert.match(keyframes('busy-card-in'), /translate\(-50%, -50%\)/, 'the centred overlay keeps its own');
});

test('reduced motion stops the results card as it does the overlay', () => {
  const reduced = CSS.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/)[1];
  assert.match(ruleBody(reduced, '.results-busy .busy-card'), /animation:\s*none/);
});
