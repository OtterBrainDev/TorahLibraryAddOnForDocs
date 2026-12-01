const test = require('node:test');
const assert = require('node:assert/strict');
const {
  loadSlidesAddon, makePresentation, makeShape, makeImage, makeTable, describeText, describeSlide, insertAnswering,
} = require('../helpers/slides-app');

// Where a Slides insert goes (apps-script-slides/server/slides-target.gs):
//   1. text selected, or the cursor in text: after the paragraph holding it;
//   2. a text-capable element selected (text box, shape, placeholder, table
//      cell): at the end of its text;
//   3. otherwise slides_insert_target: a new box on the current slide (the
//      default), or on a new Blank slide after it. A new box fills the page
//      less 0.1 in on each side.
// Run against the SlidesApp fakes in test/helpers; not a check of Slides itself.

const SOURCE = () => ({ ref: 'Genesis 1:1', heRef: 'בראשית א׳:א׳', sections: [1, 1], he: ['בראשית'], text: ['In the beginning'] });
// Translation only, no title link, no numbers: two paragraphs, easy to find.
const PLAIN = { singleLanguage: 'en', pasukPreference: false };
const texts = (holder) => describeText(holder).map((p) => p.text);

test('nothing selected, the default: a new text box on the current slide, the page less 0.1 in on each side', () => {
  const { ctx, presentation } = loadSlidesAddon();
  const result = ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual({ ...result }, { notice: '' });
  assert.equal(presentation._slides.length, 1, 'no slide is added');
  const elements = describeSlide(presentation._slides[0]);
  assert.equal(elements.length, 1);
  assert.equal(elements[0].type, 'TEXT_BOX');
  // 720 x 405 pt page; 0.1 in is 7.2 pt.
  assert.deepEqual(elements[0].frame, { left: 7.2, top: 7.2, width: 705.6, height: 390.6 });
  assert.deepEqual(elements[0].paragraphs.map((p) => p.text), ['Genesis 1:1', 'In the beginning']);
});

test('the box follows the page size: a 4:3 presentation', () => {
  const presentation = makePresentation({ pageWidth: 720, pageHeight: 540 });
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(describeSlide(presentation._slides[0])[0].frame, { left: 7.2, top: 7.2, width: 705.6, height: 525.6 });
});

test('new_slide: a Blank slide right after the current one, with the box, shown as the current page', () => {
  const presentation = makePresentation();
  const first = presentation._slides[0];
  const second = presentation._addSlide();
  const third = presentation._addSlide();
  presentation._selectPage(second);
  const { ctx } = loadSlidesAddon({ presentation, preferences: { slides_insert_target: 'new_slide' } });
  ctx.insertReference(SOURCE(), PLAIN);

  assert.equal(presentation._slides.length, 4);
  assert.deepEqual(presentation._slides.map((s) => s === first || s === second || s === third), [true, true, false, true]);
  assert.deepEqual(presentation._log[0], { did: 'insertSlide', index: 2, layout: 'BLANK' });
  const added = presentation._slides[2];
  assert.deepEqual(describeSlide(added).map((e) => [e.type, e.frame]), [['TEXT_BOX', { left: 7.2, top: 7.2, width: 705.6, height: 390.6 }]]);
  assert.deepEqual(texts(added._elements[0]), ['Genesis 1:1', 'In the beginning']);
  assert.equal(presentation._selection.page, added);
  // The slides that were there are untouched.
  for (const slide of [first, second, third]) assert.equal(slide._elements.length, 0);
});

test('a stored value that is neither target is read as the current slide', () => {
  const { ctx, presentation } = loadSlidesAddon({ preferences: { slides_insert_target: 'every_slide' } });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.equal(presentation._slides.length, 1);
  assert.equal(presentation._slides[0]._elements.length, 1);
});

test('text selected: after the paragraph that holds it, before the paragraphs below', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'First point\nSecond point\nThird point' }));
  // "Second" selected: characters 12 to 18.
  presentation._selectText(slide, shape, 12, 18);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['First point', 'Second point', 'Genesis 1:1', 'In the beginning', 'Third point']);
  assert.equal(slide._elements.length, 1, 'no box is added');
});

test('the cursor alone counts: after the paragraph it is in', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'First point\nSecond point\nThird point' }));
  presentation._selectText(slide, shape, 3);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['First point', 'Genesis 1:1', 'In the beginning', 'Second point', 'Third point']);
});

test('a selection across paragraphs: after the last one it reaches', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'First point\nSecond point\nThird point' }));
  // From "point" in the first paragraph through "Second".
  presentation._selectText(slide, shape, 6, 18);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['First point', 'Second point', 'Genesis 1:1', 'In the beginning', 'Third point']);
});

test('a whole paragraph selected with its line break stays with that paragraph', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'First point\nSecond point' }));
  // "First point" and the break after it: 0 to 12.
  presentation._selectText(slide, shape, 0, 12);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['First point', 'Genesis 1:1', 'In the beginning', 'Second point']);
});

test('the cursor in the last paragraph, and at the very end of the text', () => {
  for (const at of [14, 24]) {
    const presentation = makePresentation();
    const slide = presentation._slides[0];
    const shape = slide._add(makeShape({ text: 'First point\nSecond point' }));
    presentation._selectText(slide, shape, at);
    const { ctx } = loadSlidesAddon({ presentation });
    ctx.insertReference(SOURCE(), PLAIN);
    assert.deepEqual(texts(shape), ['First point', 'Second point', 'Genesis 1:1', 'In the beginning'], 'cursor at ' + at);
  }
});

test('the cursor on an empty line: the source takes the line, leaving no blank one above', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'First point\n\nThird point' }));
  presentation._selectText(slide, shape, 12);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['First point', 'Genesis 1:1', 'In the beginning', 'Third point']);
});

test('a selected text box or shape: at the end of its text', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const other = slide._add(makeShape({ text: 'Untouched' }));
  const shape = slide._add(makeShape({ text: 'Title\nSubtitle', shapeType: 'RECTANGLE' }));
  presentation._selectElements(slide, [shape]);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['Title', 'Subtitle', 'Genesis 1:1', 'In the beginning']);
  assert.deepEqual(texts(other), ['Untouched']);
  assert.equal(slide._elements.length, 2);
});

test('a selected empty placeholder: the source is its text, with no blank line first', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: '' }));
  presentation._selectElements(slide, [shape]);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['Genesis 1:1', 'In the beginning']);
});

test('a selected table cell: at the end of that cell\'s text, and no other cell', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const table = slide._add(makeTable(2, 2, { texts: [['a', 'b'], ['c', 'd']] }));
  presentation._selectCells(slide, table, [table.getCell(1, 0)]);
  // A small cell: the length warning opens, and Insert anyway goes on.
  insertAnswering(loadSlidesAddon({ presentation }), SOURCE(), PLAIN, 'insert');
  assert.deepEqual(texts(table.getCell(1, 0)), ['c', 'Genesis 1:1', 'In the beginning']);
  assert.deepEqual([texts(table.getCell(0, 0)), texts(table.getCell(0, 1)), texts(table.getCell(1, 1))], [['a'], ['b'], ['d']]);
  assert.equal(slide._elements.length, 1);
});

test('the cursor in a table cell: after its paragraph, in that cell', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const table = slide._add(makeTable(1, 2, { texts: [['one\ntwo', 'b']] }));
  presentation._selectTextInCell(slide, table, table.getCell(0, 0), 1);
  insertAnswering(loadSlidesAddon({ presentation }), SOURCE(), PLAIN, 'insert');
  assert.deepEqual(texts(table.getCell(0, 0)), ['one', 'Genesis 1:1', 'In the beginning', 'two']);
  assert.deepEqual(texts(table.getCell(0, 1)), ['b']);
});

test('a selected element that takes no text (an image, a whole table): the preference decides', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const image = slide._add(makeImage());
  const table = slide._add(makeTable(1, 1, { texts: [['cell']] }));
  presentation._selectElements(slide, [image, table]);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.equal(slide._elements.length, 3, 'a new box on the current slide');
  assert.deepEqual(texts(slide._elements[2]), ['Genesis 1:1', 'In the beginning']);
  assert.deepEqual(texts(table.getCell(0, 0)), ['cell']);
});

test('an image and a text box selected together: the text box', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const image = slide._add(makeImage());
  const shape = slide._add(makeShape({ text: 'Caption' }));
  presentation._selectElements(slide, [image, shape]);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.deepEqual(texts(shape), ['Caption', 'Genesis 1:1', 'In the beginning']);
  assert.equal(slide._elements.length, 2);
});

test('a layout or master in view: refused with a sentence, and nothing is added', () => {
  const presentation = makePresentation();
  presentation._selectPage(presentation._layoutPage());
  const { ctx } = loadSlidesAddon({ presentation });
  assert.throws(() => ctx.insertReference(SOURCE(), PLAIN), /Open a slide to insert a source/);
  assert.deepEqual(presentation._log, []);
  assert.equal(presentation._slides[0]._elements.length, 0);
});

test('with no page reported, the first slide is the current one', () => {
  const presentation = makePresentation();
  presentation._selectNothing(null);
  const { ctx } = loadSlidesAddon({ presentation });
  ctx.insertReference(SOURCE(), PLAIN);
  assert.equal(presentation._slides[0]._elements.length, 1);
});

test('finding the place changes nothing: a slide and a box exist only after the insert goes ahead', () => {
  const { ctx, presentation } = loadSlidesAddon({ preferences: { slides_insert_target: 'new_slide' } });
  const target = ctx.resolveSlidesInsertTarget_(presentation, 'new_slide');
  assert.equal(target.kind, 'new_slide');
  // What the text of the box that will be made can use: its frame less its insets.
  assert.deepEqual({ ...target.usable }, { width: 705.6 - 14.4, height: 390.6 - 14.4 });
  assert.deepEqual(presentation._log, []);
  assert.equal(presentation._slides.length, 1);
  target.open();
  assert.deepEqual(presentation._log.map((entry) => entry.did), ['insertSlide', 'insertShape', 'selectAsCurrentPage']);
});

test('what an existing place can use: the shape less its insets; a cell\'s column and row less its padding', () => {
  const presentation = makePresentation();
  const slide = presentation._slides[0];
  const shape = slide._add(makeShape({ text: 'x', width: 300, height: 200 }));
  presentation._selectElements(slide, [shape]);
  const { ctx } = loadSlidesAddon({ presentation });
  const inShape = ctx.resolveSlidesInsertTarget_(presentation, 'current_slide');
  assert.equal(inShape.kind, 'element');
  assert.deepEqual({ ...inShape.usable }, { width: 300 - 14.4, height: 200 - 14.4 });

  const table = slide._add(makeTable(1, 2, { columnWidth: 240, rowHeight: 90 }));
  presentation._selectCells(slide, table, [table.getCell(0, 1)]);
  const inCell = ctx.resolveSlidesInsertTarget_(presentation, 'current_slide');
  assert.equal(inCell.kind, 'element');
  assert.deepEqual({ ...inCell.usable }, { width: 240 - 14.4, height: 90 - 14.4 });

  presentation._selectText(slide, shape, 0);
  assert.equal(ctx.resolveSlidesInsertTarget_(presentation, 'current_slide').kind, 'text');
});

test('slidesParagraphEnd_: the break that ends the paragraph holding an index', () => {
  const { ctx } = loadSlidesAddon();
  const end = (text, anchor) => ({ ...ctx.slidesParagraphEnd_(text, anchor) });
  assert.deepEqual(end('ab\ncd\n', 0), { offset: 2, needsBreak: true });
  assert.deepEqual(end('ab\ncd\n', 2), { offset: 2, needsBreak: true });
  assert.deepEqual(end('ab\ncd\n', 3), { offset: 5, needsBreak: true });
  assert.deepEqual(end('ab\ncd\n', 5), { offset: 5, needsBreak: true });
  // An empty element, and an empty line among others.
  assert.deepEqual(end('\n', 0), { offset: 0, needsBreak: false });
  assert.deepEqual(end('ab\n\ncd\n', 3), { offset: 3, needsBreak: false });
  // A line of spaces only is empty too.
  assert.deepEqual(end('ab\n  \n', 4), { offset: 5, needsBreak: false });
  // An index past the end, or text with no closing break, ends at the end.
  assert.deepEqual(end('ab', 9), { offset: 2, needsBreak: true });
});
