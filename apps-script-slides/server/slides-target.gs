// Where an insert goes in a presentation.
//
// 1. Text is selected, or the cursor is in text: after the paragraph that
//    holds the end of the selection, in that shape or table cell.
// 2. A text-capable element is selected (a text box, a shape or placeholder
//    that takes text, a table cell): at the end of its text.
// 3. Otherwise the `slides_insert_target` preference: "current_slide" adds a
//    text box to the slide in view; "new_slide" adds a Blank-layout slide
//    after it, with a text box. A new box fills the page less 0.1 in on each
//    side.
//
// Resolving reads the selection and changes nothing: the overflow warning
// comes between resolving and writing, and Cancel must leave the presentation
// as it was. `open()` makes the slide and the box when there is one to make.
//
// Not yet checked in a real presentation (docs/slides-addon.md).

var SLIDES_NOT_ON_A_SLIDE_MESSAGE_ =
  'Open a slide to insert a source. A source cannot be inserted into a layout, a master or the speaker notes.';

/**
 * Where to put new paragraphs in `text`, given the index the reader is at:
 * just before the line break that ends the paragraph holding that index (the
 * end of the text when it is the last one). `needsBreak` is false when that
 * paragraph is empty: the new text takes the empty line instead of leaving it
 * above.
 *
 * @param {string} text    the element's whole text, as Slides gives it (it
 *                         ends with a line break)
 * @param {number} anchor  an index inside the paragraph to insert after
 * @return {{offset: number, needsBreak: boolean}}
 */
function slidesParagraphEnd_(text, anchor) {
  var source = String(text == null ? '' : text);
  var at = Math.max(0, Math.min(Number(anchor) || 0, source.length));
  var end = source.indexOf('\n', at);
  if (end < 0) end = source.length;
  var start = source.lastIndexOf('\n', end - 1) + 1;
  return { offset: end, needsBreak: source.slice(start, end).replace(/[\s\u000b]/g, '') !== '' };
}

/** The index of the last character of the text, before its closing line break. */
function slidesTextEnd_(text) {
  var source = String(text == null ? '' : text);
  return source.charAt(source.length - 1) === '\n' ? source.length - 1 : source.length;
}

function slidesIsShape_(element) {
  try {
    return element.getPageElementType() === SlidesApp.PageElementType.SHAPE;
  } catch (error) {
    return false;
  }
}

/** The font and size of the text just before `offset`, for "Match the document" and the estimate. */
function slidesTextContextAt_(textRange, offset) {
  var context = { font: '', size: null };
  try {
    var source = textRange.asString();
    var end = Math.max(0, Math.min(offset, slidesTextEnd_(source)));
    if (end <= 0) {
      // An empty box: the style its first character would take.
      var empty = textRange.getTextStyle();
      context.font = empty.getFontFamily() || '';
      context.size = Number(empty.getFontSize()) > 0 ? Number(empty.getFontSize()) : null;
      return context;
    }
    var style = textRange.getRange(end - 1, end).getTextStyle();
    context.font = style.getFontFamily() || '';
    context.size = Number(style.getFontSize()) > 0 ? Number(style.getFontSize()) : null;
    // The script of the last letter before the insertion point.
    var before = source.slice(0, end).match(/\p{L}(?![\s\S]*\p{L})/u);
    if (before && /[א-תװ-ײיִ-ﭏ]/.test(before[0])) context.hebrewContext = true;
  } catch (error) {
    // A mixed or unreadable style: leave it unknown.
  }
  return context;
}

function slidesShapeUsableArea_(shape, presentation) {
  var width = null;
  var height = null;
  try { width = shape.getWidth(); height = shape.getHeight(); } catch (error) { /* some placeholders report none */ }
  if (!(width > 0)) width = presentation.getPageWidth();
  if (!(height > 0)) height = presentation.getPageHeight();
  return slidesUsableArea_(width, height);
}

function slidesCellUsableArea_(cell, presentation) {
  var width = null;
  var height = null;
  try { width = cell.getParentColumn().getWidth(); } catch (error) { width = null; }
  try { height = cell.getParentRow().getMinimumHeight(); } catch (error) { height = null; }
  if (!(width > 0)) width = presentation.getPageWidth();
  if (!(height > 0)) height = presentation.getPageHeight();
  return slidesUsableArea_(width, height);
}

function slidesExistingTextTarget_(kind, readText, place, usable) {
  return {
    kind: kind,
    usable: usable,
    context: slidesTextContextAt_(readText(), place.offset),
    notice: '',
    open: function () {
      return { readText: readText, offset: place.offset, needsBreak: place.needsBreak, created: false };
    }
  };
}

/** The first selected element that takes text, or null. */
function slidesSelectedTextHolder_(selection) {
  var cells = null;
  try {
    var cellRange = selection.getTableCellRange();
    cells = cellRange ? cellRange.getTableCells() : null;
  } catch (error) {
    cells = null;
  }
  if (cells && cells.length) return { kind: 'cell', cell: cells[0] };
  var elements = null;
  try {
    var elementRange = selection.getPageElementRange();
    elements = elementRange ? elementRange.getPageElements() : null;
  } catch (error) {
    elements = null;
  }
  for (var i = 0; elements && i < elements.length; i++) {
    if (slidesIsShape_(elements[i])) return { kind: 'shape', shape: elements[i].asShape() };
  }
  return null;
}

/** The slide in view, or null when the page in view is not a slide. */
function slidesCurrentSlide_(presentation, selection) {
  var page = null;
  try { page = selection ? selection.getCurrentPage() : null; } catch (error) { page = null; }
  if (page) {
    return page.getPageType() === SlidesApp.PageType.SLIDE ? page.asSlide() : null;
  }
  var slides = presentation.getSlides();
  return slides.length ? slides[0] : null;
}

function slidesIndexOfSlide_(presentation, slide) {
  var slides = presentation.getSlides();
  var id = slide.getObjectId();
  for (var i = 0; i < slides.length; i++) {
    if (slides[i].getObjectId() === id) return i;
  }
  return slides.length - 1;
}

/** A new box's place on the page: the page less 0.1 in on each side. */
function slidesNewBoxFrame_(pageWidth, pageHeight) {
  return {
    left: SLIDES_INSET_PT_,
    top: SLIDES_INSET_PT_,
    width: pageWidth - 2 * SLIDES_INSET_PT_,
    height: pageHeight - 2 * SLIDES_INSET_PT_
  };
}

/**
 * Where this insert goes. Reads only.
 *
 * @param {Presentation} presentation
 * @param {*} preference  the stored slides_insert_target
 * @return {{kind: string, usable: {width: number, height: number},
 *           context: {font: string, size: ?number, hebrewContext: (boolean|undefined)},
 *           notice: string, open: function(): {readText: function(): TextRange,
 *           offset: number, needsBreak: boolean, created: boolean}}}
 *         kind is "text" (rule 1), "element" (rule 2), "current_slide" or
 *         "new_slide" (rule 3)
 */
function resolveSlidesInsertTarget_(presentation, preference) {
  var selection = null;
  try { selection = presentation.getSelection(); } catch (error) { selection = null; }
  var type = null;
  try { type = selection ? selection.getSelectionType() : null; } catch (error) { type = null; }

  if (selection && (type === SlidesApp.SelectionType.TEXT || type === SlidesApp.SelectionType.TABLE_CELL ||
      type === SlidesApp.SelectionType.PAGE_ELEMENT)) {
    var holder = slidesSelectedTextHolder_(selection);
    if (holder) {
      // Read afresh each time: a TextRange describes the text as it was
      // when it was read, and the writer reads again after inserting.
      var readText = holder.kind === 'cell'
        ? function () { return holder.cell.getText(); }
        : function () { return holder.shape.getText(); };
      var usable = holder.kind === 'cell'
        ? slidesCellUsableArea_(holder.cell, presentation)
        : slidesShapeUsableArea_(holder.shape, presentation);
      var source = readText().asString();
      var selected = null;
      if (type === SlidesApp.SelectionType.TEXT) {
        try { selected = selection.getTextRange(); } catch (error) { selected = null; }
      }
      if (selected) {
        // After the paragraph holding the last selected character (the
        // cursor's own, when nothing is selected).
        var startIndex = selected.getStartIndex();
        var endIndex = selected.getEndIndex();
        var anchor = endIndex > startIndex ? endIndex - 1 : startIndex;
        return slidesExistingTextTarget_('text', readText, slidesParagraphEnd_(source, anchor), usable);
      }
      return slidesExistingTextTarget_('element', readText, slidesParagraphEnd_(source, slidesTextEnd_(source)), usable);
    }
  }

  var slide = slidesCurrentSlide_(presentation, selection);
  if (!slide) throw new Error(SLIDES_NOT_ON_A_SLIDE_MESSAGE_);
  var target = normalizeSlidesInsertTarget_(preference);
  var frame = slidesNewBoxFrame_(presentation.getPageWidth(), presentation.getPageHeight());
  return {
    kind: target,
    usable: slidesUsableArea_(frame.width, frame.height),
    // Nothing to match in a box that does not exist yet.
    context: { font: '', size: null },
    notice: '',
    open: function () {
      var page = slide;
      if (target === 'new_slide') {
        page = presentation.insertSlide(slidesIndexOfSlide_(presentation, slide) + 1, SlidesApp.PredefinedLayout.BLANK);
      }
      var box = page.insertShape(SlidesApp.ShapeType.TEXT_BOX, frame.left, frame.top, frame.width, frame.height);
      if (target === 'new_slide') {
        try { page.selectAsCurrentPage(); } catch (error) { /* the insert stands; the view just stays put */ }
      }
      return { readText: function () { return box.getText(); }, offset: 0, needsBreak: false, created: true };
    }
  };
}
