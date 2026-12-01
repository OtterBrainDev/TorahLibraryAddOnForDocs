// SlidesApp stand-ins for the Slides add-on's tests (apps-script-slides/), and
// a loader that runs the project's own .gs files, shared core included, the
// way Apps Script does: every file in one global scope.
//
// The fakes model what the add-on uses and nothing else: a presentation of
// slides, shapes and table cells holding text; a selection; text ranges with
// character styles and paragraph direction; the Ui's alert. They follow the
// Apps Script reference for SlidesApp as the add-on's code reads it. They are
// not a check of how Google Slides itself behaves: docs/slides-addon.md lists
// what still has to be seen in a real presentation.
//
// Two rules the fakes enforce on purpose, because breaking either is a bug
// the real service would show only at run time:
//   - a TextRange describes the text as it was when it was read. After an
//     insert, a range read earlier throws ("stale"); read the text again.
//   - an element's text always ends with a line break, as in Slides, and
//     nothing may be inserted after it.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const SLIDES_ROOT = path.join(ROOT, 'apps-script-slides');

const STYLE_KEYS = ['bold', 'italic', 'underline', 'font', 'size', 'color', 'background', 'link', 'baseline'];

function enumOf(names) {
  return Object.freeze(Object.fromEntries(names.map((name) => [name, name])));
}

const ENUMS = {
  SelectionType: enumOf(['UNSUPPORTED', 'NONE', 'TEXT', 'TABLE_CELL', 'PAGE', 'PAGE_ELEMENT', 'CURRENT_PAGE']),
  PageElementType: enumOf(['UNSUPPORTED', 'SHAPE', 'IMAGE', 'VIDEO', 'TABLE', 'GROUP', 'LINE', 'WORD_ART', 'SHEETS_CHART']),
  PageType: enumOf(['UNSUPPORTED', 'SLIDE', 'LAYOUT', 'MASTER']),
  ShapeType: enumOf(['TEXT_BOX', 'RECTANGLE']),
  PredefinedLayout: enumOf(['BLANK', 'TITLE', 'TITLE_AND_BODY']),
  TextDirection: enumOf(['UNSUPPORTED', 'LEFT_TO_RIGHT', 'RIGHT_TO_LEFT']),
  TextBaselineOffset: enumOf(['UNSUPPORTED', 'NONE', 'SUPERSCRIPT', 'SUBSCRIPT']),
};

let nextId = 1;

/** The text of one shape or table cell: characters with styles, ending in "\n". */
function makeTextModel(initial, style) {
  const base = Object.assign({ bold: false, italic: false, underline: false, font: 'Arial', size: 18,
    color: '', background: '', link: '', baseline: 'NONE', direction: 'LEFT_TO_RIGHT' }, style || {});
  const model = { chars: [], version: 0, base };
  const text = String(initial || '').replace(/\n$/, '') + '\n';
  // One entry per UTF-16 unit, as Slides (and JavaScript) index text.
  for (let i = 0; i < text.length; i++) model.chars.push(Object.assign({ ch: text[i] }, base));
  return model;
}

function textRange(model, start, end) {
  const version = model.version;
  const live = () => {
    if (model.version !== version) {
      throw new Error('Fake SlidesApp: stale TextRange (the text changed after this range was read; read it again).');
    }
  };
  const slice = () => model.chars.slice(start, end);
  const common = (key) => {
    // An empty range (the cursor) reports the style new text there would take.
    const chars = start === end ? [model.chars[Math.max(0, start - 1)] || model.chars[0]] : slice();
    const first = chars[0][key];
    return chars.every((c) => c[key] === first) ? first : null;
  };
  const set = (key, value) => { live(); slice().forEach((c) => { c[key] = value; }); };
  const textStyle = {
    setBold(v) { set('bold', v === true); return textStyle; },
    setItalic(v) { set('italic', v === true); return textStyle; },
    setUnderline(v) { set('underline', v === true); return textStyle; },
    setFontFamily(v) { set('font', String(v)); return textStyle; },
    setFontSize(v) { set('size', Number(v)); return textStyle; },
    setForegroundColor(v) { set('color', String(v)); return textStyle; },
    setBackgroundColor(v) { set('background', String(v)); return textStyle; },
    setLinkUrl(v) { set('link', String(v)); return textStyle; },
    setBaselineOffset(v) {
      if (!ENUMS.TextBaselineOffset[v]) throw new Error('Fake SlidesApp: unknown baseline offset ' + v);
      set('baseline', v); return textStyle;
    },
    getFontFamily() { live(); return common('font'); },
    getFontSize() { live(); return common('size'); },
    isBold() { live(); return common('bold'); },
  };
  const paragraphBounds = () => {
    // Every paragraph the range touches, whole.
    let from = start;
    while (from > 0 && model.chars[from - 1].ch !== '\n') from--;
    let to = Math.max(end, start + 1);
    while (to < model.chars.length && model.chars[to - 1].ch !== '\n') to++;
    return [from, Math.min(to, model.chars.length)];
  };
  const paragraphStyle = {
    setTextDirection(direction) {
      live();
      if (!ENUMS.TextDirection[direction]) throw new Error('Fake SlidesApp: unknown text direction ' + direction);
      const [from, to] = paragraphBounds();
      for (let i = from; i < to; i++) model.chars[i].direction = direction;
      return paragraphStyle;
    },
    getTextDirection() { live(); return model.chars[paragraphBounds()[0]].direction; },
  };
  return {
    asString() { live(); return slice().map((c) => c.ch).join(''); },
    getStartIndex() { live(); return start; },
    getEndIndex() { live(); return end; },
    getLength() { live(); return end - start; },
    isEmpty() { live(); return end === start; },
    getRange(from, to) {
      live();
      if (!(from >= 0) || to < from || start + to > end) {
        throw new Error('Fake SlidesApp: getRange(' + from + ', ' + to + ') is outside a range of length ' + (end - start));
      }
      return textRange(model, start + from, start + to);
    },
    insertText(offset, value) {
      live();
      const at = start + offset;
      if (!(offset >= 0) || at > model.chars.length - 1) {
        throw new Error('Fake SlidesApp: insertText at ' + at + ' is after the closing line break (text length ' + model.chars.length + ')');
      }
      // New text takes the style of the character before it (of the first
      // character, at the very start), as typed text does.
      const like = model.chars[at > 0 ? at - 1 : 0];
      const inserted = [];
      const text = String(value);
      for (let i = 0; i < text.length; i++) inserted.push(Object.assign({}, like, { ch: text[i] }));
      model.chars.splice(at, 0, ...inserted);
      model.version++;
      return textRange(model, at, at + inserted.length);
    },
    getTextStyle() { live(); return textStyle; },
    getParagraphStyle() { live(); return paragraphStyle; },
  };
}

function makeShape(options) {
  const o = options || {};
  const model = makeTextModel(o.text, o.style);
  const shape = {
    _model: model,
    _frame: { left: o.left ?? 0, top: o.top ?? 0, width: o.width ?? 300, height: o.height ?? 200 },
    _id: 'shape' + (nextId++),
    _shapeType: o.shapeType || 'TEXT_BOX',
    getObjectId: () => shape._id,
    getPageElementType: () => ENUMS.PageElementType.SHAPE,
    asShape: () => shape,
    getShapeType: () => shape._shapeType,
    getText: () => textRange(model, 0, model.chars.length),
    getWidth: () => shape._frame.width,
    getHeight: () => shape._frame.height,
    getLeft: () => shape._frame.left,
    getTop: () => shape._frame.top,
  };
  return shape;
}

/** An element that takes no text (an image, a line). */
function makeImage() {
  const image = {
    _id: 'image' + (nextId++),
    getObjectId: () => image._id,
    getPageElementType: () => ENUMS.PageElementType.IMAGE,
    asShape() { throw new Error('Fake SlidesApp: this element is not a shape.'); },
  };
  return image;
}

function makeTable(rows, columns, options) {
  const o = options || {};
  const table = { _id: 'table' + (nextId++), _cells: [] };
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < columns; c++) {
      const model = makeTextModel((o.texts && o.texts[r] && o.texts[r][c]) || '', o.style);
      const cell = {
        _model: model, _row: r, _column: c,
        getText: () => textRange(model, 0, model.chars.length),
        getRowIndex: () => r,
        getColumnIndex: () => c,
        getParentTable: () => table,
        getParentColumn: () => ({ getWidth: () => o.columnWidth ?? 200 }),
        getParentRow: () => ({ getMinimumHeight: () => o.rowHeight ?? 60 }),
      };
      row.push(cell);
    }
    table._cells.push(row);
  }
  Object.assign(table, {
    getObjectId: () => table._id,
    getPageElementType: () => ENUMS.PageElementType.TABLE,
    asShape() { throw new Error('Fake SlidesApp: a table is not a shape.'); },
    getCell: (r, c) => table._cells[r][c],
  });
  return table;
}

function makePage(presentation, pageType) {
  const page = {
    _id: 'page' + (nextId++),
    _elements: [],
    getObjectId: () => page._id,
    getPageType: () => pageType,
    asSlide() {
      if (pageType !== ENUMS.PageType.SLIDE) throw new Error('Fake SlidesApp: this page is not a slide.');
      return page;
    },
    getPageElements: () => page._elements.slice(),
    insertShape(shapeType, left, top, width, height) {
      if (!ENUMS.ShapeType[shapeType]) throw new Error('Fake SlidesApp: unknown shape type ' + shapeType);
      const shape = makeShape({ shapeType, left, top, width, height, style: presentation._newBoxStyle });
      page._elements.push(shape);
      presentation._log.push({ did: 'insertShape', page: page._id, shapeType, left, top, width, height });
      return shape;
    },
    selectAsCurrentPage() {
      presentation._selection = { type: ENUMS.SelectionType.CURRENT_PAGE, page };
      presentation._log.push({ did: 'selectAsCurrentPage', page: page._id });
    },
    /** Test helpers: add an existing element. */
    _add(element) { page._elements.push(element); return element; },
  };
  return page;
}

/**
 * A presentation with one blank slide, 16:9 (720 x 405 pt) unless told
 * otherwise.
 */
function makePresentation(options) {
  const o = options || {};
  const presentation = {
    _slides: [],
    _log: [],
    _selection: { type: ENUMS.SelectionType.NONE, page: null },
    _newBoxStyle: o.newBoxStyle || {},
    getPageWidth: () => o.pageWidth ?? 720,
    getPageHeight: () => o.pageHeight ?? 405,
    getSlides: () => presentation._slides.slice(),
    insertSlide(index, layout) {
      if (!ENUMS.PredefinedLayout[layout]) throw new Error('Fake SlidesApp: unknown layout ' + layout);
      if (!(index >= 0) || index > presentation._slides.length) throw new Error('Fake SlidesApp: slide index ' + index + ' out of range');
      const slide = makePage(presentation, ENUMS.PageType.SLIDE);
      presentation._slides.splice(index, 0, slide);
      presentation._log.push({ did: 'insertSlide', index, layout });
      return slide;
    },
    getSelection() {
      const s = presentation._selection;
      return {
        getSelectionType: () => s.type,
        getCurrentPage: () => s.page || null,
        getTextRange: () => (s.type === ENUMS.SelectionType.TEXT ? textRange(s.model, s.start, s.end) : null),
        getPageElementRange: () => (s.elements && s.elements.length ? { getPageElements: () => s.elements.slice() } : null),
        getTableCellRange: () => (s.cells && s.cells.length ? { getTableCells: () => s.cells.slice() } : null),
      };
    },
    /** Test helpers: put the selection somewhere. */
    _addSlide() { const slide = makePage(presentation, ENUMS.PageType.SLIDE); presentation._slides.push(slide); return slide; },
    _layoutPage() { return makePage(presentation, ENUMS.PageType.LAYOUT); },
    _selectNothing(page) { presentation._selection = { type: ENUMS.SelectionType.NONE, page: page || null }; },
    _selectPage(page) { presentation._selection = { type: ENUMS.SelectionType.CURRENT_PAGE, page }; },
    _selectElements(page, elements) { presentation._selection = { type: ENUMS.SelectionType.PAGE_ELEMENT, page, elements }; },
    /** The cursor at `start`, or the text from `start` up to `end`, in a shape. */
    _selectText(page, shape, start, end) {
      presentation._selection = { type: ENUMS.SelectionType.TEXT, page, elements: [shape], model: shape._model, start, end: end ?? start };
    },
    _selectCells(page, table, cells) {
      presentation._selection = { type: ENUMS.SelectionType.TABLE_CELL, page, elements: [table], cells };
    },
    _selectTextInCell(page, table, cell, start, end) {
      presentation._selection = { type: ENUMS.SelectionType.TEXT, page, elements: [table], cells: [cell], model: cell._model, start, end: end ?? start };
    },
  };
  const first = presentation._addSlide();
  presentation._selectPage(first);
  return presentation;
}

/**
 * A shape's or cell's text as paragraphs of runs, for snapshots: each
 * paragraph's text and direction, and its runs, a new run wherever a style
 * changes. A run lists only what is set (bold: true, a font, a link...).
 */
function describeText(holder) {
  const model = holder._model;
  const paragraphs = [];
  let current = null;
  model.chars.forEach((c, index) => {
    if (!current) current = { text: '', direction: c.direction, runs: [] };
    if (c.ch === '\n') {
      // The closing line break of the element ends the last paragraph.
      if (index === model.chars.length - 1 && current.text === '' && paragraphs.length) { current = null; return; }
      paragraphs.push(current);
      current = null;
      return;
    }
    const look = {};
    STYLE_KEYS.forEach((key) => {
      const value = c[key];
      if (value === true || (typeof value === 'number') || (typeof value === 'string' && value !== '' && value !== 'NONE')) look[key] = value;
    });
    const last = current.runs[current.runs.length - 1];
    if (last && JSON.stringify(last.look) === JSON.stringify(look)) last.text += c.ch;
    else current.runs.push({ text: c.ch, look });
    current.text += c.ch;
  });
  return paragraphs.map((p) => ({
    text: p.text,
    direction: p.direction,
    runs: p.runs.map((run) => Object.assign({ text: run.text }, run.look)),
  }));
}

/** A slide's elements for snapshots: each shape's frame and text. */
function describeSlide(slide) {
  return slide._elements.map((element) => {
    if (element.getPageElementType() !== ENUMS.PageElementType.SHAPE) return { type: element.getPageElementType() };
    return { type: element._shapeType, frame: Object.assign({}, element._frame), paragraphs: describeText(element) };
  });
}

function makeSlidesApp(presentation) {
  const ui = {
    alerts: [],
    sidebars: [],
    dialogs: [],
    menus: [],
    /** What the next alert answers: "OK" or "CANCEL". */
    answer: 'OK',
    ButtonSet: enumOf(['OK', 'OK_CANCEL', 'YES_NO', 'YES_NO_CANCEL']),
    Button: enumOf(['OK', 'CANCEL', 'YES', 'NO', 'CLOSE']),
    alert(title, prompt, buttons) {
      ui.alerts.push({ title, prompt, buttons });
      return ui.Button[ui.answer];
    },
    showSidebar(output) { ui.sidebars.push(output); },
    showModalDialog(output, title) { ui.dialogs.push({ output, title }); },
    createAddonMenu() {
      const menu = { items: [] };
      const api = {
        addItem(label, fn) { menu.items.push({ label, fn }); return api; },
        addSeparator() { menu.items.push('-'); return api; },
        addToUi() { ui.menus.push(menu.items); },
      };
      return api;
    },
  };
  return Object.assign({ getActivePresentation: () => presentation, getUi: () => ui, _ui: ui }, ENUMS);
}

function makeProperties(initial) {
  const store = Object.assign({}, initial || {});
  return {
    store,
    getProperty: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    getProperties: () => Object.assign({}, store),
    setProperty(key, value) { store[key] = String(value); return this; },
    setProperties(values) { Object.keys(values).forEach((key) => { store[key] = String(values[key]); }); return this; },
    deleteProperty(key) { delete store[key]; return this; },
  };
}

function makeCache() {
  const store = {};
  return {
    store,
    get: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    put(key, value) { store[key] = String(value); },
    /** Test helper: everything expires. */
    _expire() { Object.keys(store).forEach((key) => { delete store[key]; }); },
    remove(key) { delete store[key]; },
    getAll: (keys) => Object.fromEntries(keys.filter((key) => key in store).map((key) => [key, store[key]])),
    putAll(values) { Object.assign(store, values); },
    removeAll(keys) { keys.forEach((key) => { delete store[key]; }); },
  };
}

/**
 * HtmlService: a page's content is its file as written (scriptlets are not
 * run), with the template's variables left on the object for a test to read.
 */
function makeHtmlService(log) {
  const read = (name) => fs.readFileSync(path.join(SLIDES_ROOT, name + '.html'), 'utf8');
  const output = (content, name) => {
    const out = {
      _name: name, _content: content, _title: '', _width: null, _height: null,
      getContent: () => out._content,
      setTitle(title) { out._title = title; return out; },
      setWidth(width) { out._width = width; return out; },
      setHeight(height) { out._height = height; return out; },
    };
    return out;
  };
  return {
    createHtmlOutputFromFile(name) { log.push({ did: 'file', name }); return output(read(name), name); },
    createHtmlOutput(content) { return output(String(content), '(string)'); },
    createTemplateFromFile(name) {
      log.push({ did: 'template', name });
      const template = {
        evaluate() {
          const out = output(read(name), name);
          out._template = template;
          return out;
        },
      };
      return template;
    },
  };
}

function walkGs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkGs(full);
    return full.endsWith('.gs') ? [full] : [];
  }).sort();
}

/**
 * Load the whole Slides project (apps-script-slides/**.gs) against the fakes.
 *
 * @param {Object} [options]
 * @param {Object} [options.preferences]  stored UserProperties
 * @param {Object} [options.presentation] from makePresentation (one is made otherwise)
 * @return {{ctx: Object, presentation: Object, ui: Object, props: Object, cache: Object, html: Array}}
 */
function loadSlidesAddon(options) {
  const o = options || {};
  const presentation = o.presentation || makePresentation(o.presentationOptions);
  const SlidesApp = makeSlidesApp(presentation);
  const props = makeProperties(o.preferences);
  const cache = makeCache();
  const html = [];
  const ctx = {
    console,
    Logger: { log() {} },
    SlidesApp,
    PropertiesService: { getUserProperties: () => props },
    CacheService: { getUserCache: () => cache },
    HtmlService: makeHtmlService(html),
    UrlFetchApp: { fetch() { throw new Error('No network in tests.'); }, fetchAll() { throw new Error('No network in tests.'); } },
    Utilities: { getUuid: () => 'test-session-' + (nextId++), sleep() {} },
    ScriptApp: { AuthMode: enumOf(['NONE', 'LIMITED', 'FULL']) },
  };
  vm.createContext(ctx);
  for (const file of walkGs(SLIDES_ROOT)) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: path.relative(ROOT, file) });
  }
  return { ctx, presentation, ui: SlidesApp._ui, props, cache, html };
}

/** The length warnings shown so far: each dialog's token and estimate, as its page is told them. */
function lengthWarnings(loaded) {
  return loaded.ui.dialogs
    .filter((dialog) => dialog.output._name === 'slides/overflow-warning')
    .map((dialog) => {
      const config = JSON.parse(dialog.output._template.appConfigJson);
      return { title: dialog.title, token: config.token, estimate: config.estimate };
    });
}

/**
 * Insert as a reader would: call insertReference and, when the length warning
 * opens, answer it with the dialog's own button ("insert" = Insert anyway,
 * "cancel" = Cancel). Returns the first call's result.
 */
function insertAnswering(loaded, data, opts, answer) {
  const before = lengthWarnings(loaded).length;
  const result = loaded.ctx.insertReference(data, opts);
  if (result && result.pending) {
    const warning = lengthWarnings(loaded)[before];
    if ((answer || 'insert') === 'insert') loaded.ctx.confirmSlidesInsert(warning.token);
    else loaded.ctx.cancelSlidesInsert(warning.token);
  }
  return result;
}

module.exports = {
  lengthWarnings, insertAnswering,
  ROOT, SLIDES_ROOT, ENUMS,
  makePresentation, makeShape, makeImage, makeTable, makeSlidesApp, makeProperties, makeCache,
  describeText, describeSlide, loadSlidesAddon, walkGs,
};
