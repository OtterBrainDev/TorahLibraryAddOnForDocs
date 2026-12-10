// Document actions module: Quick Actions menu handlers for in-document text
// transformation (divine names) and reference linking to Sefaria.

/**
 * The divine-name rules switched on, as the confirmation lists them. Defaults
 * match the replacements transformDivineNames falls back to.
 */
function enabledDivineNameRules_(prefs) {
  const p = prefs || {};
  return [
    { on: p.meforash_replace, name: 'יהוה', replacement: p.meforash_replacement || 'יי' },
    { on: p.yaw_replace, name: 'יה', replacement: p.yaw_replacement || 'קה' },
    { on: p.elodim_replace, name: 'אלהים / אלוהים', replacement: p.elodim_replacement || 'אלוקים' },
    { on: p.god_replace, name: 'God', ltr: true, replacement: p.god_replacement || 'G-d' }
  ].filter(function (rule) { return rule.on == 'true'; })
    .map(function (rule) { return { name: rule.name, replacement: String(rule.replacement), ltr: !!rule.ltr }; });
}

/** Name the same scope in confirmation and in the result. */
function divineNameTransformPrompt_(rules, scope) {
  return 'This replaces matching divine names in ' + scope + '. ' +
    'Headers, footers, footnotes and other tabs stay unchanged.' +
    '\n\nRules turned on (Preferences \u2192 Divine Name Mappings):\n' +
    rules.map(function (rule) {
      // Docs alerts are plain text. Pin the visual order with a left-to-right
      // isolate, then isolate each name so its own characters read naturally.
      const replacement = '\u2068' + rule.replacement + '\u2069';
      const line = rule.ltr
        ? rule.name + '  \u2192  ' + replacement
        : replacement + '  \u2190  \u2067' + rule.name + '\u2069';
      return '    \u2066' + line + '\u2069';
    }).join('\n') +
    '\n\nEdit \u2192 Undo reverses it. Continue?';
}

function divineNameTransformSummary_(count, scope) {
  if (!count) return 'No divine names matching your rules were found in ' + scope + '. Nothing was changed.';
  return 'Replaced ' + count + ' divine name' + (count === 1 ? '' : 's') + ' in ' + scope + '.';
}

function transformDivineNames() {
  const prefs = getPreferences();
  const ui = DocumentApp.getUi();
  const rules = enabledDivineNameRules_(prefs);
  if (!rules.length) {
    ui.alert('No divine-name transforms are enabled. Open Preferences and enable at least one transform before running this action.');
    return;
  }

  const doc = DocumentApp.getActiveDocument();
  const identity = selectionDocumentIdentity_(doc);
  let selection;
  let selectedBodyText;
  const selectedTargets = new Map();
  try {
    selection = doc.getSelection ? doc.getSelection() : null;
    if (selection) {
      const pieces = selectedTextPieces_(selection);
      if (!pieces.length) throw new Error('Select text in the body of this tab, or clear the selection to transform the whole body.');
      pieces.forEach(function (piece) {
        const path = selectionBodyPath_(piece.element);
        if (path === null) throw new Error('Select text in the body of this tab. Headers, footers and footnotes are outside this command’s scope.');
        if (!selectedTargets.has(path)) selectedTargets.set(path, { source: piece.text, spans: [] });
        selectedTargets.get(path).spans.push({ start: piece.start, end: piece.end });
      });
      selectedBodyText = doc.getBody().getText();
    }
  } catch (error) {
    ui.alert('Could not use the selection. ' + error.message + ' Nothing was changed.');
    return;
  }

  const scope = selection ? 'the selected text in this tab' : 'the whole body of this tab';
  if (ui.alert('Transform Divine Names', divineNameTransformPrompt_(rules, scope), ui.ButtonSet.YES_NO) !== ui.Button.YES) {
    return;
  }

  // An Apps Script alert suspends execution. Reopen the active body and
  // resolve captured paths before editing so a changed selection cannot widen
  // the scope or send an offset into a different paragraph.
  const targets = [];
  try {
    const active = DocumentApp.getActiveDocument();
    const current = selectionDocumentIdentity_(active);
    const body = active.getBody();
    if (identity.documentId !== current.documentId || identity.tabId !== current.tabId ||
        (selection && selectedBodyText !== body.getText())) {
      throw new Error('The document, tab or text changed.');
    }
    if (selection) {
      selectedTargets.forEach(function (target, path) {
        const leaf = path.split('/').reduce(function (node, index) { return node.getChild(Number(index)); }, body);
        if (leaf.getType() !== DocumentApp.ElementType.TEXT || leaf.asText().getText() !== target.source) {
          throw new Error('The selected text changed.');
        }
        const spans = [];
        target.spans.sort(function (a, b) { return a.start - b.start; }).forEach(function (span) {
          const last = spans[spans.length - 1];
          if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
          else spans.push(span);
        });
        targets.push({ textElement: leaf.asText(), spans });
      });
    } else {
      walkSelectionTextLeaves_(body, function (leaf) { targets.push({ textElement: leaf.asText() }); });
    }
  } catch (error) {
    ui.alert('Could not verify the confirmed scope. Run the command again. Nothing was changed.');
    return;
  }

  let replacedCount = 0;
  // A name's letters and their marks (HEBREW_LETTER_MARKS_). Maqaf, paseq and
  // sof pasuq end a word: a name before one is matched and the mark kept.
  const hebrewMarks = HEBREW_LETTER_MARKS_;
  const hebrewChars = hebrewMarks + "\\u05D0-\\u05EA";
  const replaceRangesInTextElement = (target, ranges) => {
    const { textElement, spans } = target;

    for (let i = ranges.length - 1; i >= 0; i--) {
      const range = ranges[i];
      const start = range.start;
      const end = range.end;
      const replacement = range.replacement;
      if (spans && !spans.some(span => start >= span.start && end < span.end)) continue;
      const originalAttributes = textElement.getAttributes(start);
      const originalLink = textElement.getLinkUrl(start);

      textElement.deleteText(start, end);
      textElement.insertText(start, replacement);

      replacedCount++;
      // Later rules read the edited text. Keep all selection offsets aligned
      // when a replacement changes the length of this text element.
      if (spans) {
        const delta = replacement.length - (end - start + 1);
        spans.forEach(function (span) {
          if (span.start > end) span.start += delta;
          if (span.end > end) span.end += delta;
        });
      }

      if (replacement.length > 0) {
        const replacementEnd = start + replacement.length - 1;
        textElement.setAttributes(start, replacementEnd, originalAttributes);
        textElement.setLinkUrl(start, replacementEnd, originalLink);
      }
    }
  };

  const replaceHebrewWordInTextElement = (target, tokenPattern, replacement) => {
    const source = target.textElement.getText();
    if (!source) {
      return;
    }
    const wrappedPattern = new RegExp(`(^|[^${hebrewChars}])(${tokenPattern})(?=$|[^${hebrewChars}])`, 'g');
    const ranges = [];
    let match;

    while ((match = wrappedPattern.exec(source)) !== null) {
      const prefix = match[1] || "";
      const token = match[2] || "";
      const tokenStart = match.index + prefix.length;
      const tokenEnd = tokenStart + token.length - 1;
      if (token.length > 0) {
        // The occurrence's vowels and cantillation stay on the substitute.
        ranges.push({ start: tokenStart, end: tokenEnd, replacement: markDivineNameSubstitute_(token, replacement) });
      }
    }

    replaceRangesInTextElement(target, ranges);
  };

  const replaceRegexInTextElement = (target, regex, replacement) => {
    const source = target.textElement.getText();
    if (!source) {
      return;
    }
    const ranges = [];
    let match;

    while ((match = regex.exec(source)) !== null) {
      ranges.push({
        start: match.index,
        end: match.index + match[0].length - 1,
        replacement
      });
    }

    replaceRangesInTextElement(target, ranges);
  };

  targets.forEach((target) => {
    if (prefs.meforash_replace == "true") {
      replaceHebrewWordInTextElement(target, `י[${hebrewMarks}]*ה[${hebrewMarks}]*ו[${hebrewMarks}]*ה[${hebrewMarks}]*`, prefs.meforash_replacement || "יי");
    }
    if (prefs.yaw_replace == "true") {
      replaceHebrewWordInTextElement(target, `י[${hebrewMarks}]*ה[${hebrewMarks}]*`, prefs.yaw_replacement || "קה");
    }
    if (prefs.elodim_replace == "true") {
      replaceHebrewWordInTextElement(target, `א[${hebrewMarks}]*ל[${hebrewMarks}]*(?:ו[${hebrewMarks}]*)?ה[${hebrewMarks}]*י[${hebrewMarks}]*ם[${hebrewMarks}]*`, prefs.elodim_replacement || "אלוקים");
    }
    if (prefs.god_replace == "true") {
      // "God" and "GOD" only; lowercase "god"/"gods" are untouched.
      const godReplacement = prefs.god_replacement || "G-d";
      replaceRegexInTextElement(target, /\bGod\b/g, godReplacement);
      replaceRegexInTextElement(target, /\bGOD\b/g, godReplacement.toUpperCase());
    }
  });

  ui.alert(divineNameTransformSummary_(replacedCount, scope));
}

// Selection ranges can name a paragraph, table cell or other container, not
// just a Text element. Expand containers without treating unselected text as
// selected. Link Texts additionally maps every selected leaf to the active body.
function walkSelectionTextLeaves_(element, visit) {
  if (element.getType() === DocumentApp.ElementType.TEXT) {
    visit(element);
    return;
  }
  if (element.getNumChildren && element.getChild) {
    for (let i = 0; i < element.getNumChildren(); i++) {
      walkSelectionTextLeaves_(element.getChild(i), visit);
    }
  }
}

function selectedTextPieces_(selection) {
  const pieces = [];
  if (!selection) return pieces;
  selection.getRangeElements().forEach(function (range) {
    const element = range.getElement();
    if (range.isPartial() && element.getType() !== DocumentApp.ElementType.TEXT) {
      throw new Error('This selected range cannot be read safely. Select text rather than a document object.');
    }
    walkSelectionTextLeaves_(element, function (leaf) {
      const value = String(leaf.asText().getText() || '');
      const start = range.isPartial() ? range.getStartOffset() : 0;
      const end = range.isPartial() ? range.getEndOffsetInclusive() + 1 : value.length;
      if (start < 0 || end > value.length || end < start) throw new Error('The selection changed. Select the text again.');
      if (end > start) pieces.push({ element: leaf, start: start, end: end, text: value });
    });
  });
  return pieces;
}

function selectedPlainText_(selection) {
  return selectedTextPieces_(selection).map(function (piece) {
    return piece.text.slice(piece.start, piece.end);
  }).join('\n');
}

// Structural paths distinguish identical paragraphs. Do not use indexOf on
// the selected words, which could pick an occurrence outside the selection.
function selectionBodyPath_(element) {
  const path = [];
  let node = element;
  while (node && node.getType() !== DocumentApp.ElementType.BODY_SECTION) {
    const parent = node.getParent && node.getParent();
    if (!parent || !parent.getChildIndex) return null;
    const index = parent.getChildIndex(node);
    if (index < 0) return null;
    path.unshift(index);
    node = parent;
  }
  return node ? path.join('/') : null;
}

function selectionTextHash_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8));
}

function selectionDocumentIdentity_(doc) {
  return {
    documentId: doc.getId ? doc.getId() : '',
    tabId: doc.getActiveTab ? doc.getActiveTab().getId() : ''
  };
}

// Match the body editAsText coordinate system against its ordered text leaves.
// The only allowed non-leaf content is a structural newline. Fail closed on
// unsupported structures instead of scanning or editing a different range.
function selectionBodyRanges_(body, docText, pieces) {
  const wanted = {};
  pieces.forEach(function (piece) {
    const path = selectionBodyPath_(piece.element);
    if (path === null) throw new Error('Only selections in the document body can be linked or inserted.');
    if (!wanted[path]) wanted[path] = [];
    wanted[path].push(piece);
  });
  const ranges = [];
  let at = 0;
  walkSelectionTextLeaves_(body, function (leaf) {
    const value = String(leaf.asText().getText() || '');
    if (!value) return;
    // A literal newline belonging to the next leaf is not a structural gap.
    while (docText.slice(at, at + value.length) !== value && docText.charAt(at) === '\n') at++;
    if (docText.slice(at, at + value.length) !== value) throw new Error('Could not locate the selected text safely. Try selecting one paragraph at a time.');
    const path = selectionBodyPath_(leaf);
    (wanted[path] || []).forEach(function (piece) {
      if (piece.text !== value) throw new Error('The selection changed. Select the text again.');
      ranges.push({ start: at + piece.start, end: at + piece.end });
    });
    delete wanted[path];
    at += value.length;
  });
  if (Object.keys(wanted).length || /[^\n]/.test(docText.slice(at))) {
    throw new Error('Could not locate the selected text safely. Try selecting one paragraph at a time.');
  }
  const sorted = ranges.sort(function (a, b) { return a.start - b.start; });
  return sorted.reduce(function (out, range) {
    const last = out[out.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else out.push(range);
    return out;
  }, []);
}

function captureLinkerScope_(doc, insertIntent) {
  const selection = doc.getSelection ? doc.getSelection() : null;
  if (!selection) {
    if (insertIntent) throw new Error('Select a reference or references first.');
    return { selected: false, insertIntent: false };
  }
  const pieces = selectedTextPieces_(selection);
  const body = doc.getBody();
  const text = body.editAsText().getText();
  const ranges = selectionBodyRanges_(body, text, pieces);
  const query = ranges.map(function (range) { return text.slice(range.start, range.end); }).join('\n').trim();
  if (!query) throw new Error('No text is selected. Select text, or clear the selection to link the body of the tab you have open.');
  return Object.assign({ selected: true, insertIntent: !!insertIntent, ranges: ranges,
    bodyHash: selectionTextHash_(text) }, selectionDocumentIdentity_(doc));
}

function verifyLinkerScope_(scope, doc, text) {
  if (!scope || !scope.selected) return;
  const identity = selectionDocumentIdentity_(doc);
  if (scope.documentId !== identity.documentId || scope.tabId !== identity.tabId ||
      scope.bodyHash !== selectionTextHash_(text) || !Array.isArray(scope.ranges) ||
      !scope.ranges.length || scope.ranges.some(function (range) {
        return !Number.isInteger(range.start) || !Number.isInteger(range.end) ||
          range.start < 0 || range.end <= range.start || range.end > text.length;
      })) throw new Error('The selected document or text changed. Select it again and reopen this command.');
}

// Prefilter each selected slice separately. Never upload a window extending
// beyond the selection; retain the original body offsets for link placement.
function buildScopedLinkerScan_(docText, prefs, scope) {
  if (!scope.selected) return buildLinkerScanRequest_(docText, prefs);
  const segments = [];
  const parts = [];
  let cursor = 0;
  let totalChars = 0;
  scope.ranges.forEach(function (range) {
    const text = docText.slice(range.start, range.end);
    totalChars += text.length;
    const scan = buildLinkerScanRequest_(text, scope.insertIntent ? { linker_scan_mode: 'full' } : prefs);
    if (!scan) return;
    if (parts.length) { parts.push('\n\n'); cursor += 2; }
    const local = scan.segments || [{ docStart: 0, payloadStart: 0, length: scan.payload.length }];
    local.forEach(function (segment) {
      segments.push({ docStart: range.start + segment.docStart,
        payloadStart: cursor + segment.payloadStart, length: segment.length });
    });
    parts.push(scan.payload);
    cursor += scan.payload.length;
  });
  return parts.length ? { payload: parts.join(''), segments: segments, scannedChars: cursor, totalChars: totalChars } : null;
}

function scopedLinkerPlacement_(match, docText, scope) {
  if (!scope.selected) return match;
  // A review must never relocate to an identical citation elsewhere. Earlier
  // edits invalidate this decision; later edits (including end-to-start
  // insertion of other reviewed rows) do not.
  return Object.assign(match, { selectionPrefixHash: selectionTextHash_(docText.slice(0, match.endChar)),
    selectionDocumentId: scope.documentId, selectionTabId: scope.tabId });
}

function openLinkerReview_(scope) {
  const template = HtmlService.createTemplateFromFile('linker-results');
  template.scopeJson = toEmbeddedJson_(scope);
  const html = template.evaluate().setWidth(760).setHeight(680);
  DocumentApp.getUi().showModalDialog(html, scope.insertIntent ? 'Insert Source from Selection' : 'Link Texts with Sefaria');
}

/**
 * Resolve the document text that will actually be uploaded to Sefaria, and the
 * mapping needed to place the results back in the document.
 *
 * In `candidates` mode (the default) only windows that could plausibly hold a
 * reference leave the user's machine — see linker-prefilter.gs. In `full` mode
 * the whole body is sent, which is what this feature always used to do.
 *
 * Returns null when the pre-filter found nothing worth sending.
 */
function buildLinkerScanRequest_(docText, prefs) {
  const scanMode = String((prefs && prefs.linker_scan_mode) || 'candidates');

  if (scanMode === 'full') {
    return { payload: docText, segments: null, scannedChars: docText.length, totalChars: docText.length };
  }

  const scan = buildLinkerScanPayload_(docText, getLinkerTitleTokensCached_());
  if (!scan.payload) {
    return null;
  }
  return scan;
}

/**
 * One-time, up-front disclosure that this command uploads document text.
 *
 * Every other feature sends only what the user typed into the search box. This
 * one reads their document, so they are told before it happens rather than
 * after — and told which mode is active, because the answer to "how much of my
 * document?" differs between them. Returns false if the user declines.
 */
function confirmLinkerUploadOnce_(scanMode, scope) {
  const ACK_KEY = 'linker_upload_acknowledged';
  const userProperties = PropertiesService.getUserProperties();

  if (userProperties.getProperty(ACK_KEY) === 'true') {
    return true;
  }

  const scopeSentence = scope && scope.selected
    ? 'Only the selected text (or citation-like passages inside it) will be sent. Without a selection, Link Texts scans the current tab’s body according to your Linking preferences.'
    : (scanMode === 'full')
      ? 'Right now it is set to send all body text in the current tab.'
      : 'Right now it is set to send only the passages that look like they contain a citation — the rest of your writing stays in the document.';

  const ui = DocumentApp.getUi();
  const response = ui.alert(
    'Send text to Sefaria?',
    'To find citations, this command sends text from your document to sefaria.org.\n\n' +
    scopeSentence + '\n\n' +
    'You can change this any time in Preferences \u2192 Linking. ' +
    'Nothing is stored by this add-on, and this message will not be shown again.\n\n' +
    'Continue?',
    ui.ButtonSet.YES_NO
  );

  if (response !== ui.Button.YES) {
    return false;
  }

  userProperties.setProperty(ACK_KEY, 'true');
  return true;
}

/**
 * Turn Sefaria's raw find-refs results into the rows the review dialog shows.
 *
 * Pure apart from the injected `isAlreadyLinked` probe, so the classification —
 * which is the heart of this feature — is unit-testable without DocumentApp.
 * See test/tests/linker-classify.test.js.
 *
 * Sefaria's classification is binary: `refs` holds exactly one entry when the
 * resolver is confident, and several UNRANKED entries when the citation is
 * genuinely ambiguous. There is no partial-confidence signal to threshold on,
 * which is why "auto-link the confident ones, ask about the ties" is a faithful
 * reading of the API rather than a heuristic of ours.
 *
 * Everything that cannot become a link is counted rather than dropped. The
 * published add-on returned "Linked N references" with no hint that anything
 * else had happened, which is the silence this replaces. A citation Sefaria
 * could not match is kept with its words and context (`unmatched`), so the
 * review dialog can show the reader which ones they were, not just how many.
 *
 * @param {Object} input {rawMatches, refData, segments, docText, isAlreadyLinked}
 * @returns {{matches: Array, unmatched: Array, unresolvedCount: number, unplaceableCount: number}}
 */
function classifyLinkerMatches_(input) {
  const rawMatches = (input && input.rawMatches) || [];
  const refData = (input && input.refData) || {};
  const segments = input && input.segments;
  const docText = String((input && input.docText) || '');
  const isAlreadyLinked = (input && input.isAlreadyLinked) || function () { return false; };

  const matches = [];
  const unmatched = [];
  let unplaceableCount = 0;

  for (let i = 0; i < rawMatches.length; i++) {
    const raw = rawMatches[i];
    if (!raw) continue;

    // Sefaria recognised a citation but could not resolve it.
    const linkFailed = !!raw.linkFailed || !Array.isArray(raw.refs) || !raw.refs.length;

    const range = segments
      ? mapPayloadRangeToDocRange_(segments, Number(raw.startChar), Number(raw.endChar))
      : { startChar: Number(raw.startChar), endChar: Number(raw.endChar) };
    if (!range) {
      // Stitched together across two pre-filter windows, so no contiguous span
      // of the document holds it. Distinct from "unresolved": our upload shape
      // lost it, and the reader has a remedy — the Whole document scan mode. Nothing
      // to put in the review table, because there is no document text to link
      // (or, for a failed one, to show).
      unplaceableCount++;
      continue;
    }

    const start = range.startChar;
    const endExclusive = range.endChar;
    if (!isFinite(start) || !isFinite(endExclusive) || start < 0 ||
        endExclusive <= start || endExclusive > docText.length) {
      unplaceableCount++;
      continue;
    }

    // Already hyperlinked: leave it alone, and do not report it as a problem —
    // matched or not, the reader has already linked it.
    if (isAlreadyLinked(start, endExclusive - 1)) {
      continue;
    }

    const candidates = [];
    if (!linkFailed) {
      for (let c = 0; c < raw.refs.length; c++) {
        const candidate = buildLinkerCandidate_(raw.refs[c], refData);
        if (candidate) candidates.push(candidate);
      }
    }

    const documentText = docText.substring(start, endExclusive);
    const placement = {
      documentText: documentText,
      // Which occurrence of this exact text the citation is. Apply re-finds it
      // by this, not by raw offset, so an edit made while the review dialog
      // is open cannot shift a link onto the wrong words.
      occurrence: countOccurrencesBefore_(docText, documentText, start),
      snippet: buildLinkerSnippet_(docText, start, endExclusive),
      startChar: start,
      endChar: endExclusive
    };

    if (!candidates.length) {
      unmatched.push(placement);
      continue;
    }

    matches.push(Object.assign({
      key: 'match-' + i + '-' + start,
      ambiguous: candidates.length > 1,
      candidates: candidates
    }, placement));
  }

  return {
    matches: matches,
    unmatched: unmatched,
    unresolvedCount: unmatched.length,
    unplaceableCount: unplaceableCount
  };
}

// How many unmatched citations one scan looks up again. Each costs up to one
// request per spelling (buildReferenceVariants_), sent in parallel rounds; past
// this a scan of a long, citation-heavy document would spend its time here.
var LINKER_RETRY_MAX_CITATIONS_ = 30;

/**
 * Give each citation Sefaria's linker could not match the lookups the sidebar
 * search would: every spelling buildReferenceVariants_ offers (the normalized
 * form, the text as written, Hebrew numerals without their marks, traditional
 * abbreviations expanded), each tried against the same texts API, in the same
 * order, stopping at the first that resolves. A citation found this way becomes
 * an ordinary single-source match; one that is not keeps the spellings tried
 * and why it failed, for the review dialog's "Not matched" list.
 *
 * The close-match suggester ("did you mean…") is deliberately not used: it
 * proposes a different work, which is a question for the reader, not a link.
 *
 * Sefaria's linker sometimes takes a label before a colon as part of the
 * citation: "Duplicate A: Genesis 2:1" came back as one unmatched citation, and
 * every spelling of it failed (BUG-010). When the words after the label carry a
 * reference of their own, their spellings are tried too, after the citation's
 * own; one that resolves is linked on those words alone, at their position.
 *
 * Never throws: when Sefaria cannot be reached, the citations still unchecked
 * are reported as such and the scan's other results stand.
 *
 * @param {Array} unmatched  classifyLinkerMatches_'s `unmatched`
 * @param {function(Array): Array} fetchAll  UrlFetchApp.fetchAll, injected for tests
 * @param {string} [docText]  the scanned document text; without it no label is
 *        split off (a narrowed citation needs its own occurrence and context)
 * @returns {{recovered: Array, unmatched: Array}}
 */
function recoverUnmatchedCitations_(unmatched, fetchAll, docText) {
  const items = (unmatched || []).map(function (entry, index) {
    const variants = buildReferenceVariants_(entry.documentText).map(function (spelling) {
      return { spelling: spelling, placement: null };
    });
    const narrowed = docText ? narrowLabelledCitation_(entry, docText) : null;
    if (narrowed) {
      buildReferenceVariants_(narrowed.documentText).forEach(function (spelling) {
        if (!variants.some(function (v) { return v.spelling === spelling; })) {
          variants.push({ spelling: spelling, placement: narrowed });
        }
      });
    }
    return {
      entry: entry,
      variants: variants,
      checked: index < LINKER_RETRY_MAX_CITATIONS_,
      tried: [],
      attempts: [],
      errors: [],
      resolved: null,
      variant: '',
      placement: null,
      unavailable: false
    };
  });

  const longest = items.reduce(function (max, item) { return Math.max(max, item.variants.length); }, 0);
  // One round per spelling, all citations at once, so spelling 1 is always
  // tried before spelling 2 — the order the sidebar tries them in.
  for (let round = 0; round < longest; round++) {
    const batch = items.filter(function (item) {
      return item.checked && !item.resolved && !item.unavailable && round < item.variants.length;
    });
    if (!batch.length) break;

    // Ref metadata canonicalizes each spelling and bounds broad refs to one
    // section before v3 fetches text. Structural headings need no text call.
    // Keep the original indices: some citations fail metadata or are headings
    // while their peers in the same round need a second, content-only batch.
    const outcomes = resolveSefariaRefPlansBatch_(batch.map(function (item) {
      return item.variants[round].spelling;
    }), fetchAll);
    const textPlans = [];
    outcomes.forEach(function (plan, b) {
      if (plan.textRef) {
        textPlans.push({ index: b, ref: plan.textRef, indexTitle: plan.indexTitle, wholeOf: plan.wholeOf, wholeHeRef: plan.wholeHeRef });
      }
    });
    if (textPlans.length) {
      let textResponses;
      try {
        textResponses = fetchAll(textPlans.map(function (plan) {
          return { url: sefariaTextsUrl_(plan.ref), muteHttpExceptions: true };
        }));
      } catch (error) {
        textResponses = null;
      }
      textPlans.forEach(function (plan, t) {
        const outcome = interpretTextsResponse_(
          Array.isArray(textResponses) ? textResponses[t] : null, plan.ref, plan.indexTitle);
        // A part above the section (Rashi on Genesis 1) is previewed from its
        // first section but found, linked and inserted as the part itself.
        if (plan.wholeOf && outcome.resolved) {
          outcome.resolved = Object.assign({}, outcome.resolved, { ref: plan.wholeOf, heRef: plan.wholeHeRef || '' });
        }
        outcomes[plan.index] = outcome;
      });
    }

    batch.forEach(function (item, b) {
      const outcome = outcomes[b];
      if (outcome.unavailable) {
        item.unavailable = true;
        return;
      }
      const variant = item.variants[round];
      item.tried.push(variant.spelling);
      if (outcome.resolved) {
        item.resolved = outcome.resolved;
        item.variant = variant.spelling;
        item.placement = variant.placement;
      } else {
        // Each spelling's own answer: the row's one reason can only be the
        // most telling of them (BUG-011: "book-name error" was shown for a
        // citation whose expansions may have failed some other way).
        item.attempts.push({ spelling: variant.spelling, error: outcome.error || '' });
        if (outcome.error) item.errors.push(outcome.error);
      }
    });
  }

  const recovered = [];
  const stillUnmatched = [];
  items.forEach(function (item) {
    const entry = item.entry;
    if (item.resolved) {
      // Found on the words after a label: those words are the citation.
      const placement = item.placement ? Object.assign({}, entry, item.placement) : entry;
      recovered.push(Object.assign({
        key: 'recovered-' + placement.startChar,
        ambiguous: false,
        candidates: [buildLinkerCandidateFromText_(item.resolved)],
        // The spelling that found it, shown under the source.
        recoveredFrom: item.variant
      }, placement));
      return;
    }
    const reason = classifyUnmatchedCitation_(entry.documentText, item);
    stillUnmatched.push(Object.assign({}, entry, {
      variants: item.tried,
      attempts: item.attempts,
      reason: reason.code,
      reasonText: reason.text,
      detail: reason.detail
    }));
  });

  return { recovered: recovered, unmatched: stillUnmatched };
}

// "Duplicate A: Genesis 2:1", "Source 1: בראשית ב:א": up to 40 characters of
// label, a colon, a space, then a letter.
var LINKER_CITATION_LABEL_RE_ = /^([^:\n]{1,40}?):\s+(?=[A-Za-z\u05D0-\u05EA])/;

/**
 * The citation inside an unmatched span that starts with a label, as a
 * placement of its own ({documentText, startChar, endChar, occurrence,
 * snippet}), or null. Only when the words after the label carry a reference's
 * numbers themselves (lineLooksLikeReference_ without titles), so
 * "Genesis 2: In the beginning" is never split into prose.
 */
function narrowLabelledCitation_(entry, docText) {
  const text = String((entry && entry.documentText) || '');
  const match = LINKER_CITATION_LABEL_RE_.exec(text);
  if (!match) return null;
  const rest = text.slice(match[0].length).replace(/\s+$/, '');
  if (!rest || !lineLooksLikeReference_(rest, null)) return null;
  const startChar = Number(entry.startChar) + match[0].length;
  const endChar = startChar + rest.length;
  if (docText.substring(startChar, endChar) !== rest) return null;
  return {
    documentText: rest,
    startChar: startChar,
    endChar: endChar,
    occurrence: countOccurrencesBefore_(docText, rest, startChar),
    snippet: buildLinkerSnippet_(docText, startChar, endChar)
  };
}

/** One texts-API response as {resolved}, {error}, or {unavailable}. */
function interpretTextsResponse_(response, expectedRef, expectedIndexTitle) {
  if (!response) return { unavailable: true };
  try {
    const status = response.getResponseCode ? response.getResponseCode() : 200;
    if (status === 429 || status >= 500) return { unavailable: true };
    const data = parseJsonOrNull_(response.getContentText());
    const apiError = (data && typeof data.error === 'string') ? data.error : '';
    if (status >= 400 || apiError) return { error: apiError };
    // Batch recovery bypasses fetchReference_, so it must normalize the v3
    // payload too. A malformed successful response is an unavailable service,
    // never evidence that the citation does not exist.
    const resolved = normalizeSefariaV3TextResponse_(data);
    if (!resolved || !resolved.ref ||
        (expectedRef && resolved.ref !== expectedRef) ||
        (expectedIndexTitle && resolved.indexTitle !== expectedIndexTitle)) {
      return { unavailable: true };
    }
    return { resolved: resolved };
  } catch (error) {
    return { unavailable: true };
  }
}

/**
 * A review-table candidate from a texts-API payload, like buildLinkerCandidate_.
 * A part fetched whole (Rashi on Genesis 1, as its range 1:1-31) is the part:
 * linked as cited, and sized again when it is inserted.
 */
function buildLinkerCandidateFromText_(data) {
  const english = htmlToPlainText_(firstTextSegment_(data.text), null);
  const hebrew = htmlToPlainText_(firstTextSegment_(data.he), null);
  const whole = data.wholeSection && data.wholeSection.of;
  return {
    ref: String(whole || data.ref || ''),
    heRef: whole ? '' : String(data.heRef || ''),
    preview: truncateLinkerPreview_(english || hebrew, 220),
    category: String(data.primary_category || '')
  };
}

/** The first non-empty string in a (possibly nested) texts-API text array. */
function firstTextSegment_(value) {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  for (let i = 0; i < value.length; i++) {
    const found = firstTextSegment_(value[i]);
    if (found) return found;
  }
  return '';
}

// "Ibid.", "ad loc.", "Rashi there", "שם": a citation that points back at an
// earlier one, which neither Sefaria's linker nor a lookup can follow.
var LINKER_REFERS_BACK_RE_ = /(?:^|[\s(\[])(?:ibid|ib|id|op\.?\s*cit|loc\.?\s*cit|ad\s+loc|there)(?![A-Za-z])|(?:^|[\s(\[])שם(?![\u05D0-\u05EA])/i;

/**
 * Why a citation stayed unmatched, in words the reader can act on. `detail` is
 * Sefaria's own message, when it gave one.
 */
function classifyUnmatchedCitation_(documentText, item) {
  if (!item.checked) {
    return {
      code: 'not-checked',
      text: 'Not looked up again: this scan had more than ' + LINKER_RETRY_MAX_CITATIONS_ + ' unmatched citations.',
      detail: ''
    };
  }
  if (item.unavailable) {
    return {
      code: 'unavailable',
      text: 'Sefaria didn\u2019t answer while other spellings were being tried. Run Link Texts again.',
      detail: ''
    };
  }
  if (LINKER_REFERS_BACK_RE_.test(String(documentText || ''))) {
    return {
      code: 'refers-back',
      text: 'Points back to an earlier citation (ibid., there, \u05E9\u05DD), which Sefaria can\u2019t follow. Write the source out in full.',
      detail: ''
    };
  }
  const errors = item.errors || [];
  // A spelling that found the book but not the place says more than one that
  // found nothing: "Hil. Shabbat 40:1" fails as written, but its expansion
  // reaches Mishneh Torah and is told where it ends.
  const outOfRange = errors.filter(function (e) { return /ends at|only has|out of range|exceed/i.test(e); })[0];
  if (outOfRange) {
    return {
      code: 'out-of-range',
      text: 'Sefaria knows the book, but not this chapter, verse or page.',
      detail: outOfRange
    };
  }
  const unknownTitle = errors.filter(function (e) { return /could not find title|unrecognized|not a valid|no index/i.test(e); })[0];
  if (unknownTitle) {
    return {
      code: 'unknown-title',
      text: 'Sefaria doesn\u2019t recognise the book name. Check the spelling, or write the title out in full.',
      detail: unknownTitle
    };
  }
  return {
    code: 'not-found',
    text: 'Sefaria couldn\u2019t match this to a source.',
    detail: errors[0] || ''
  };
}

/**
 * Scan the document and report what CAN be linked, without changing anything.
 *
 * Split out from the apply step so the dialog can open immediately and show
 * progress while this runs. Previously the whole thing happened inside the menu
 * handler, so the only feedback during a multi-second scan was Google's generic
 * "running script" toast.
 *
 * Sefaria's resolver classifies each citation for us, and the classification is
 * binary — `refs` holds one ref when it is confident and several when it is
 * genuinely ambiguous, with no ranking between them. So "auto-link the
 * confident ones and ask about the rest" is a faithful reading of its output
 * rather than a threshold we invented.
 *
 * @returns {Object} scan report; see linker-results.html for the consumer.
 */

// Sefaria normally returns one row per occurrence, but a model can omit a
// repeated citation. Recover only literal repetitions of a fully specified,
// unambiguous citation independently verified by the context-free Ref API.
// Never copy a resolution of "ibid.", a bare section number, or a spelling
// which the model resolved differently elsewhere. Scan only the uploaded
// segments (including selection scopes), never their omitted surroundings.
var LINKER_REPEAT_MAX_SPELLINGS_ = 50;

function linkerRepeatBoundary_(text, start, end) {
  var before = text.slice(0, start);
  var after = text.slice(end);
  // Avoid substrings in larger words, numbers, ranges and commentary refs.
  if (/[\p{L}\p{N}\p{M}_]$/u.test(before) || /^[\p{L}\p{N}\p{M}_]/u.test(after)) return false;
  if (/[\p{L}\p{N}\p{M}][:.\/\-\u05BE\u2013\u2014]\s*$/u.test(before) ||
      /^\s*[:.\/\-\u05BE\u2013\u2014]\s*[\p{N}\u05D0-\u05EA]/u.test(after)) return false;
  // A bare base citation inside an otherwise unrecognized commentary title
  // is not necessarily the same reference as the standalone spelling.
  if (/(?:\bon|על|ל)\s+$/iu.test(before)) return false;
  return true;
}

function recoverRepeatedLinkerMatches_(input, fetchAll) {
  var docText = String(input.docText || '');
  var scan = input.scan;
  var raw = input.rawMatches || [];
  var refData = input.refData || {};
  var existing = input.existingMatches || [];
  var occupied = [];
  var seeds = new Map();

  function remember(start, end, refs) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 ||
        end <= start || end > docText.length) return;
    occupied.push({ start: start, end: end });
    var spelling = docText.slice(start, end).trim();
    if (!spelling || spelling.length > 300 || /[\r\n]/.test(spelling)) return;
    // Require a title and address, not only a number or context marker.
    // The metadata check below also requires an actual nonempty address.
    if (!/[\p{L}]/u.test(spelling) || !/\s/u.test(spelling)) return;
    var unique = Array.from(new Set((refs || []).filter(Boolean)));
    var seed = seeds.get(spelling);
    if (!seed) {
      seed = { spelling: spelling, ref: unique.length === 1 ? unique[0] : '', blocked: unique.length !== 1 };
      seeds.set(spelling, seed);
    } else if (unique.length !== 1 || unique[0] !== seed.ref) seed.blocked = true;
  }
  raw.forEach(function (item) {
    if (!item) return;
    var range = scan.segments ? mapPayloadRangeToDocRange_(scan.segments, Number(item.startChar), Number(item.endChar)) :
      { startChar: Number(item.startChar), endChar: Number(item.endChar) };
    if (range) remember(range.startChar, range.endChar,
      !item.linkFailed && Array.isArray(item.refs) ? item.refs : []);
  });
  existing.forEach(function (item) {
    // Existing recovered results also protect their actual span; the raw
    // unresolved spelling above is deliberately not used as a repeat seed.
    remember(item.startChar, item.endChar, (item.candidates || []).map(function (c) { return c.ref; }));
  });

  var segments = scan.segments || [{ docStart: 0, length: scan.payload.length }];
  var pending = [];
  seeds.forEach(function (seed) {
    if (seed.blocked || pending.length >= LINKER_REPEAT_MAX_SPELLINGS_) return;
    var spans = [];
    segments.forEach(function (segment) {
      var endOfSegment = segment.docStart + segment.length;
      var at = segment.docStart;
      while (at < endOfSegment) {
        var start = docText.indexOf(seed.spelling, at);
        if (start < 0 || start + seed.spelling.length > endOfSegment) break;
        var end = start + seed.spelling.length;
        at = end;
        if (!linkerRepeatBoundary_(docText, start, end) ||
            occupied.some(function (r) { return start < r.end && end > r.start; }) ||
            (input.isAlreadyLinked && input.isAlreadyLinked(start, end - 1))) continue;
        spans.push({ start: start, end: end });
      }
    });
    if (spans.length) pending.push({ seed: seed, spans: spans });
  });
  if (!pending.length) return [];

  // One metadata lookup per distinct spelling, not per occurrence. No
  // fuzzy matching, variant expansion, context borrowing or whole-book
  // padding. The verified canonical ref must agree with the original model.
  var responses;
  try {
    responses = fetchAll(pending.map(function (item) {
      return { url: sefariaRefUrl_(item.seed.spelling), muteHttpExceptions: true };
    }));
  } catch (error) { return []; }
  if (!Array.isArray(responses)) return [];

  var recovered = [];
  pending.forEach(function (item, i) {
    var response = responses[i], meta;
    try {
      if (!response || (response.getResponseCode && response.getResponseCode() >= 400)) return;
      meta = parseJsonOrNull_(response.getContentText());
    } catch (error) { return; }
    if (!meta || meta.is_ref !== true || meta.normalized !== item.seed.ref ||
        !Array.isArray(meta.start_labels) || !meta.start_labels.length) return;
    var candidate = buildLinkerCandidate_(item.seed.ref, refData);
    if (!candidate) return;
    item.spans.forEach(function (span) {
      if (occupied.some(function (r) { return span.start < r.end && span.end > r.start; })) return;
      occupied.push(span);
      recovered.push({
        key: 'repeat-' + span.start + '-' + span.end,
        documentText: item.seed.spelling,
        startChar: span.start,
        endChar: span.end,
        occurrence: countOccurrencesBefore_(docText, item.seed.spelling, span.start),
        snippet: buildLinkerSnippet_(docText, span.start, span.end),
        ambiguous: false,
        candidates: [candidate]
      });
    });
  });
  return recovered;
}

function scanDocumentForReferences(requestedScope) {
  const doc = DocumentApp.getActiveDocument();
  const bodyText = doc.getBody().editAsText();
  const docText = bodyText.getText();
  const scope = requestedScope || captureLinkerScope_(doc, false);
  verifyLinkerScope_(scope, doc, docText);
  let prefs;
  try {
    prefs = getPreferences();
  } catch (error) {
    throw linkerSettingsUnreadableError_(error);
  }

  const scan = buildScopedLinkerScan_(docText, prefs, scope);
  const query = scope.selected && scope.insertIntent ? scope.ranges.map(function (range) { return docText.slice(range.start, range.end); }).join('\n').trim() : '';
  if (!scan) {
    return {
      matches: [],
      unmatched: [],
      unresolvedCount: 0,
      unplaceableCount: 0,
      reviewMode: scope.insertIntent ? 'full' : getLinkerReviewMode_(prefs),
      selected: scope.selected, insertIntent: scope.insertIntent, query: query,
      nothingToScan: true,
      scannedChars: 0,
      totalChars: docText.length
    };
  }

  const response = findRefsInDocumentText(scan.payload);

  const rawMatches = Array.isArray(response.results) ? response.results : [];
  const isAlreadyLinked = function (start, endInclusive) {
    return !scope.insertIntent && !!(bodyText.getLinkUrl(start) || bodyText.getLinkUrl(endInclusive));
  };
  const classified = classifyLinkerMatches_({
    rawMatches: rawMatches,
    refData: response.refData || {},
    segments: scan.segments,
    docText: docText,
    isAlreadyLinked: isAlreadyLinked
  });
  // Look the unmatched ones up the way the sidebar search would.
  // One retrying fetchAll for the whole scan: a batch Sefaria refuses (429)
  // is sent once more after a pause, twice a scan at most.
  const fetchAll = makeRetryingFetchAll_();
  const recovery = recoverUnmatchedCitations_(classified.unmatched, fetchAll, docText);
  const existingMatches = classified.matches.concat(recovery.recovered);
  const repeated = recoverRepeatedLinkerMatches_({
    docText: docText, scan: scan, rawMatches: rawMatches, refData: response.refData || {},
    existingMatches: existingMatches, isAlreadyLinked: isAlreadyLinked
  }, fetchAll);
  // Keep each physical occurrence. A duplicate API row for the identical
  // span is not another citation; preserve distinct offsets regardless of ref.
  const bySpan = new Map();
  existingMatches.concat(repeated).forEach(function (match) {
    const key = match.startChar + ':' + match.endChar;
    const prior = bySpan.get(key);
    if (!prior) { bySpan.set(key, match); return; }
    match.candidates.forEach(function (candidate) {
      if (!prior.candidates.some(function (c) { return c.ref === candidate.ref; })) prior.candidates.push(candidate);
    });
    prior.ambiguous = prior.candidates.length > 1;
  });
  const matches = Array.from(bySpan.values())
    .filter(function (match) { return !scope.selected || scope.ranges.some(function (range) { return match.startChar >= range.start && match.endChar <= range.end; }); })
    .sort(function (a, b) { return a.startChar - b.startChar; });
  // If the linker missed one whole selected reference, try the ordinary
  // direct resolver as well. Close/fuzzy matches remain a user's choice in
  // the prefilled Texts sidebar, never an automatic link.
  if (scope.insertIntent && !matches.length && scope.ranges.length === 1 && query) {
    try {
      const resolved = findReference(query);
      if (resolved && resolved.ref) {
        const range = scope.ranges[0];
        const start = range.start + docText.slice(range.start, range.end).indexOf(query);
        matches.push({ key: 'selection-direct', ambiguous: false, candidates: [buildLinkerCandidateFromText_(resolved)],
          documentText: query, startChar: start, endChar: start + query.length,
          occurrence: countOccurrencesBefore_(docText, query, start), snippet: query });
      }
    } catch (error) { /* The reader can retry from the prefilled sidebar. */ }
  }
  matches.forEach(function (match) { scopedLinkerPlacement_(match, docText, scope); });
  const unplaceableCount = classified.unplaceableCount;

  return {
    matches: matches,
    unmatched: recovery.unmatched,
    unresolvedCount: recovery.unmatched.length,
    unplaceableCount: unplaceableCount,
    reviewMode: scope.insertIntent ? 'full' : getLinkerReviewMode_(prefs),
    selected: scope.selected, insertIntent: scope.insertIntent, query: query,
    nothingToScan: false,
    scannedChars: scan.scannedChars,
    totalChars: scan.totalChars
  };
}

/**
 * The scan's error when Google's storage would not return the saved settings
 * (BUG-012: "a server error occurred while reading from storage. Error code
 * RESOURCE_EXHAUSTED"). The scan changes nothing, so that can be said; Google's
 * own message is kept at the end for a support report. Not retried here: a
 * storage service that is refusing reads is not helped by more of them.
 */
function linkerSettingsUnreadableError_(cause) {
  const detail = String((cause && cause.message) || cause || '').trim();
  return new Error(
    'Google couldn’t read this add-on’s saved settings just now, so the document was not scanned and nothing in it was changed. ' +
    'Wait a minute, then run Link Texts again.' +
    (detail ? '\n\nGoogle’s message: ' + detail : '')
  );
}

function getLinkerReviewMode_(prefs) {
  const mode = String((prefs && prefs.linker_review_mode) || 'summary');
  return (mode === 'full' || mode === 'quiet') ? mode : 'summary';
}

/**
 * Whether the quiet pass should also insert each linked source. Only the
 * "quiet" review mode reads this: the review dialog has its own Insert column,
 * so the choice there is made per row rather than by a preference.
 */
function linkerInsertsAfterLinking_(prefs) {
  return prefs.link_sources_insert_after_linking == 'true' || prefs.link_sources_insert_after_linking === true;
}

/**
 * One selectable destination for an ambiguous citation, with enough text for
 * the reader to tell the candidates apart.
 */
function buildLinkerCandidate_(ref, refData) {
  const safeRef = String(ref || '').trim();
  if (!safeRef) return null;

  const data = (refData && refData[safeRef]) || {};
  // Excerpts arrive as Sefaria markup. Flatten to plain text here rather than
  // in the dialog: linker-results.html builds its DOM with textContent only,
  // and keeping it that way means the dialog has no HTML sink at all.
  const english = htmlToPlainText_(data.en || '', null);
  const hebrew = htmlToPlainText_(data.he || '', null);
  const preview = truncateLinkerPreview_(english || hebrew, 220);

  return {
    ref: safeRef,
    heRef: String(data.heRef || ''),
    preview: preview,
    category: String(data.primaryCategory || '')
  };
}

function truncateLinkerPreview_(text, maxLength) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  if (flat.length <= maxLength) return flat;
  return flat.substring(0, maxLength).replace(/\s\S*$/, '') + '…';
}

function buildLinkerSnippet_(docText, start, endExclusive) {
  const from = Math.max(0, start - 40);
  const to = Math.min(docText.length, endExclusive + 40);
  return docText.substring(from, to).replace(/\s+/g, ' ').trim();
}

/**
 * Apply the reader's decisions. Each decision names a match position and the
 * ref chosen for it.
 *
 * Applied end-to-start so that setLinkUrl on a later position cannot be
 * invalidated by an earlier edit.
 *
 * @param {string} decisionsJson JSON array of {startChar, endChar, ref}
 * @returns {Object} {linked, skipped}
 */
function applyLinkerDecisions(decisionsJson) {
  let decisions;
  try {
    decisions = JSON.parse(decisionsJson || '[]');
  } catch (error) {
    throw new Error('Could not read the link selections.');
  }
  if (!Array.isArray(decisions) || !decisions.length) {
    return { linked: 0, skipped: 0, missing: 0 };
  }

  const doc = DocumentApp.getActiveDocument();
  const bodyText = doc.getBody().editAsText();
  const currentText = bodyText.getText();

  // Re-find every citation in the document as it is NOW. The offsets came
  // from the scan, and the document may have been edited while the review
  // dialog was open; applying them as-is put links on the wrong words.
  const placed = [];
  let skipped = 0;
  let missing = 0;
  decisions.forEach(function (decision) {
    const ref = String((decision && decision.ref) || '').trim();
    if (!ref) {
      skipped++;
      return;
    }
    if (!linkerDecisionDocumentMatches_(doc, decision)) { missing++; return; }
    const range = relocateLinkerDecision_(currentText, decision);
    if (!range) {
      missing++;
      return;
    }
    placed.push({ ref: ref, start: range.start, end: range.end });
  });

  placed.sort(function (a, b) { return b.start - a.start; });

  let linked = 0;
  placed.forEach(function (item) {
    try {
      const url = 'https://www.sefaria.org/' + encodeURIComponent(item.ref).replace(/%20/g, '_');
      bodyText.setLinkUrl(item.start, item.end - 1, url);
      linked++;
    } catch (error) {
      Logger.log('Could not link ' + item.ref + ': ' + error.message);
      skipped++;
    }
  });

  return { linked: linked, skipped: skipped, missing: missing };
}

/** Non-overlapping occurrences of `needle` that start before `end`. */
function countOccurrencesBefore_(haystack, needle, end) {
  if (!needle) return 0;
  let count = 0;
  let from = 0;
  while (true) {
    const at = haystack.indexOf(needle, from);
    if (at < 0 || at >= end) return count;
    count++;
    from = at + needle.length;
  }
}

/** Start of the n-th (0-based) non-overlapping occurrence, or -1. */
function nthOccurrence_(haystack, needle, n) {
  if (!needle) return -1;
  let from = 0;
  for (let i = 0; ; i++) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return -1;
    if (i === n) return at;
    from = at + needle.length;
  }
}

/**
 * Where a linker decision's citation is in `currentText`: {start, end}
 * (end exclusive), or null when it can no longer be found.
 *
 * With `documentText` and `occurrence` (every decision from this version's
 * dialog), the citation is re-found as the same occurrence of the same text,
 * which survives edits anywhere else in the document. Without them (an older
 * caller), the raw offsets are used only if they are in bounds.
 */
function linkerDecisionDocumentMatches_(doc, decision) {
  if (!decision || !decision.selectionPrefixHash) return true;
  const identity = selectionDocumentIdentity_(doc);
  return decision.selectionDocumentId === identity.documentId && decision.selectionTabId === identity.tabId;
}

function relocateLinkerDecision_(currentText, decision) {
  const text = String(currentText || '');
  if (decision && decision.selectionPrefixHash) {
    const start = Number(decision.startChar), end = Number(decision.endChar);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length ||
        text.slice(start, end) !== decision.documentText || selectionTextHash_(text.slice(0, end)) !== decision.selectionPrefixHash) return null;
    return { start: start, end: end };
  }
  const needle = decision && typeof decision.documentText === 'string' ? decision.documentText : '';
  const occurrence = Number(decision && decision.occurrence);
  if (needle && isFinite(occurrence) && occurrence >= 0) {
    const at = nthOccurrence_(text, needle, occurrence);
    return at < 0 ? null : { start: at, end: at + needle.length };
  }
  const start = Number(decision && decision.startChar);
  const end = Number(decision && decision.endChar);
  if (!isFinite(start) || !isFinite(end) || start < 0 || end <= start || end > text.length) {
    return null;
  }
  return { start: start, end: end };
}

function linkTextsWithSefaria() {
  const prefs = getPreferences();
  let scope;
  try { scope = captureLinkerScope_(DocumentApp.getActiveDocument(), false); }
  catch (error) { DocumentApp.getUi().alert(error.message); return; }
  if (!confirmLinkerUploadOnce_(String(prefs.linker_scan_mode || 'candidates'), scope)) return;
  if (getLinkerReviewMode_(prefs) === 'quiet') { runQuietLinkPass_(scope); return; }
  openLinkerReview_(scope);
}

function runQuietLinkPass_(scope) {
  const ui = DocumentApp.getUi();
  let report;
  try {
    report = scanDocumentForReferences(scope);
  } catch (error) {
    ui.alert(error.message);
    return;
  }

  if (report.nothingToScan) {
    // Without a selection the scan reads doc.getBody(): the open tab's body only.
    ui.alert(report.selected
      ? 'No text in the selection looks like a Sefaria reference. To scan the body of the tab you have open, clear the selection first.'
      : 'No text in the body of this tab looks like a Sefaria reference. Other tabs, headers, footers and footnotes are not scanned.');
    return;
  }

  const decisions = [];
  let ambiguousCount = 0;
  report.matches.forEach(function (match) {
    if (match.ambiguous) {
      ambiguousCount++;
      return;
    }
    decisions.push({
      startChar: match.startChar,
      endChar: match.endChar,
      documentText: match.documentText,
      occurrence: match.occurrence,
      selectionPrefixHash: match.selectionPrefixHash,
      selectionDocumentId: match.selectionDocumentId,
      selectionTabId: match.selectionTabId,
      ref: match.candidates[0].ref
    });
  });

  const result = applyLinkerDecisions(JSON.stringify(decisions));

  // "Insert text after linking" (Preferences -> Linking, shown only for this
  // mode). End-to-start, like the dialog, so an insertion never shifts the
  // position of one still to come. Linking changes no text, so the offsets the
  // scan reported are still valid here.
  let inserted = 0;
  let insertFailed = 0;
  const notices = [];
  if (linkerInsertsAfterLinking_(getPreferences())) {
    decisions.sort(function (a, b) { return b.startChar - a.startChar; });
    decisions.forEach(function (decision) {
      try {
        const outcome = insertLinkedSourceAtPosition(decision.ref, decision);
        // A long part is linked, not inserted: no dialog here to confirm it.
        if (outcome && outcome.reason === 'long') {
          notices.push('Linked but not inserted: ' + outcome.message + ' To insert it, open it in the sidebar.');
          return;
        }
        if (outcome && outcome.success) inserted++; else insertFailed++;
        if (outcome && outcome.notice && notices.indexOf(outcome.notice) < 0) notices.push(outcome.notice);
      } catch (error) {
        Logger.log('Could not insert ' + decision.ref + ': ' + error.message);
        insertFailed++;
      }
    });
  }

  const parts = ['Linked ' + result.linked + ' reference' + (result.linked === 1 ? '' : 's') + ' to Sefaria.'];
  if (inserted) {
    parts.push('Inserted ' + inserted + ' source' + (inserted === 1 ? '' : 's') + '.');
  }
  if (insertFailed) {
    parts.push(insertFailed + ' source' + (insertFailed === 1 ? '' : 's') + ' could not be inserted.');
  }
  if (result.missing) {
    parts.push(result.missing + ' citation' + (result.missing === 1 ? ' was' : 's were') + ' no longer in the document and ' + (result.missing === 1 ? 'was' : 'were') + ' not linked.');
  }
  notices.forEach(function (notice) { parts.push('\n' + notice); });
  if (ambiguousCount) {
    parts.push(ambiguousCount + ' citation' + (ambiguousCount === 1 ? ' matched more than one source and was' : 's matched more than one source and were') + ' skipped.');
  }
  if (report.unresolvedCount) {
    parts.push(report.unresolvedCount + ' could not be matched to a Sefaria source.');
  }
  if (report.unplaceableCount) {
    parts.push('\n' + report.unplaceableCount + ' citation' + (report.unplaceableCount === 1 ? ' was' : 's were') +
      ' recognised but fell across a gap in the partial scan. Set "Document scanning" to "Whole document" in Preferences \u2192 Linking to catch these.');
  }
  if (ambiguousCount || report.unresolvedCount) {
    parts.push('\nTo review these instead of skipping them, change "After linking" in Preferences \u2192 Linking.');
  }
  ui.alert(parts.join(' '));
}

/**
 * Insert `ref` below the paragraph holding a linked citation.
 *
 * `position` is the linker decision ({startChar, endChar, documentText,
 * occurrence}); a bare startChar number is still accepted. The citation is
 * re-found in the current document (see relocateLinkerDecision_), and its
 * paragraph is passed to insertReference as the anchor, so the user's cursor
 * and selection are never touched. A citation in a table cell gets the source
 * inside that cell, or, for a side-by-side layout, below the table with a
 * notice. Headers, footers and footnotes are never scanned, so never anchors.
 *
 * With Preferences -> Insertion -> "Insert from Selection replaces the
 * selection" on (the default), a citation that is its paragraph's only text is
 * replaced by the source, titled with that citation, as Insert from Selection
 * does; otherwise the citation and the new source title said the same thing
 * one line apart. A citation inside a sentence stays where it is: deleting it
 * would break the sentence. The title keeps the citation's link.
 *
 * `overrides` (optional) is the review dialog's "Customize this insertion"
 * panel: preference keys from LINKER_INSERT_OVERRIDE_KEYS_ that apply to this
 * insert only. Nothing is saved.
 *
 * A part above the section (Rashi on Genesis 1) is inserted whole. Above the
 * size limit it is inserted only with `confirmLong` (the dialog's "Insert all"
 * tickbox), and above the ceiling never: the answer is then reason 'long'
 * with the sentence that says why (getLinkedSourceSizes).
 *
 * @returns {{success: boolean, ref: string, notice?: string, reason?: string, message?: string}}
 */
function insertLinkedSourceAtPosition(ref, position, overrides, confirmLong) {
  const doc = DocumentApp.getActiveDocument();
  const body = doc.getBody();
  const decision = (position && typeof position === 'object') ? position : { startChar: Number(position) };

  if (!linkerDecisionDocumentMatches_(doc, decision)) return { success: false, ref: ref, reason: 'moved' };
  const found = findLinkerCitation_(body, decision);
  if (!found) {
    return { success: false, ref: ref, reason: 'moved' };
  }
  const anchor = found.block;

  const overrideValues = sanitizeInsertOverrides_(overrides);
  // Sized before any text is fetched, then again by its characters.
  const refused = function (whole) {
    return whole && (whole.size === 'tooLong' || (whole.size === 'long' && confirmLong !== true));
  };
  const planned = plannedWholeSection_(ref);
  if (refused(planned)) return Object.assign({ success: false, ref: ref, reason: 'long', size: planned.size }, longSectionMessage_(planned, false));
  const resolved = findReferenceWithPreferences_(ref, overrideValues);
  if (!resolved || !resolved.ref) {
    return { success: false, ref: ref, reason: 'unresolved' };
  }
  if (refused(resolved.wholeSection)) {
    const whole = resolved.wholeSection;
    return { success: false, ref: ref, reason: 'long', size: whole.size, message: whole.message, action: whole.action, confirmLabel: whole.confirmLabel };
  }

  const prefs = Object.assign({}, getPreferences(), overrideValues);
  const insertOptions = buildLinkSourcesInsertOptions_(prefs);
  const replaceCitation = insertReplacesSelection_(prefs) && linkerCitationFillsBlock_(anchor, found.citation);
  const options = Object.assign({ preferredTitle: ref, insertAfterElement: anchor, preferenceOverrides: overrideValues }, insertOptions);
  if (replaceCitation) {
    options.preferredTitle = found.citation;
    if (found.linked) {
      options.insertSefariaLink = true;
      options.insertHebrewSefariaLink = true;
    }
  }
  const outcome = insertReference(resolved, options);
  if (replaceCitation) removeLinkerCitationBlock_(anchor);
  const notice = [(outcome && outcome.notice) || '', resolved.contentsNotice || ''].filter(Boolean).join(' ');
  return { success: true, ref: ref, notice: notice };
}

/**
 * The review dialog's sizes for its Insert column: each ref that is a part
 * above the section (Rashi on Genesis 1) and too long to insert without
 * asking, with the sentence and the tickbox label to show. Counted from
 * Sefaria's metadata and shape data, then by the characters of the part's
 * text as Sefaria sends it, before any display setting removes marks: the
 * insert counts after them, so it never finds long a part found short here.
 * A ref left out needs no confirmation, or its size could not be read:
 * Insert then works as before, and insertLinkedSourceAtPosition still checks.
 *
 * @param {string[]} refs
 * @returns {Object<string, {size: string, segments: number, message: string, action: string, confirmLabel: string}>}
 */
function getLinkedSourceSizes(refs) {
  const list = Array.from(new Set((Array.isArray(refs) ? refs : []).map(function (ref) {
    return typeof ref === 'string' && ref.length <= 240 ? ref.trim() : '';
  }).filter(Boolean))).slice(0, 60);
  const sizes = {};
  if (!list.length) return sizes;
  const fetchAll = makeRetryingFetchAll_();
  let responses;
  try {
    responses = fetchAll(list.map(function (ref) {
      return { url: sefariaRefUrl_(ref), muteHttpExceptions: true };
    }));
  } catch (error) {
    return sizes;
  }
  const parts = [];
  list.forEach(function (ref, i) {
    let plan;
    try { plan = interpretSefariaRefResponse_(responses && responses[i]); } catch (error) { return; }
    if (!plan || !plan.whole) return;
    const sized = sizeWholeSectionPlan_(plan);
    if (sized.whole) parts.push({ ref: ref, plan: sized });
  });
  // Only what may be fetched whole is fetched, to count its characters.
  const counted = parts.filter(function (part) { return wholeSectionSize_(part.plan.wholeSegments, 0) !== 'tooLong'; });
  let texts = [];
  try {
    texts = counted.length ? fetchAll(counted.map(function (part) {
      return { url: sefariaTextsUrl_(part.plan.textRef), muteHttpExceptions: true };
    })) : [];
  } catch (error) {
    texts = [];
  }
  parts.forEach(function (part) {
    let characters = null;
    const index = counted.indexOf(part);
    const response = index >= 0 && Array.isArray(texts) ? texts[index] : null;
    try {
      const data = response && response.getResponseCode() === 200
        ? normalizeSefariaV3TextResponse_(parseJsonOrNull_(response.getContentText())) : null;
      if (data && data.ref === part.plan.textRef) characters = wholeSectionCharacters_(data);
    } catch (error) { /* Counted by its segments alone. */ }
    const info = wholeSectionInfo_(part.plan.whole, part.plan.wholeSegments, characters);
    if (info.size === 'ok') return;
    sizes[part.ref] = Object.assign({ size: info.size, segments: info.segments }, longSectionMessage_(info, false));
  });
  return sizes;
}

/**
 * The preferences the review dialog's "Customize this insertion" panel can
 * override for one pass, and the values each accepts. The argument comes from
 * the client, so anything else is dropped.
 */
var LINKER_INSERT_OVERRIDE_KEYS_ = {
  output_mode_default: ['en', 'he', 'both'],
  bilingual_layout_default: ['he-top', 'he-right', 'he-left'],
  bilingual_aligned_rows: 'boolean',
  source_emphasis_mode: ['keep', 'discard', 'only'],
  source_notes_mode: ['omit', 'inline', 'separate'],
  transliteration_scheme: 'scheme',
  transliteration_position: ['below', 'left', 'right'],
  nekudot: 'boolean',
  // "false": what Off stored before it stored "never"; an open dialog may still send it.
  nekudot_filter: ['always', 'tanakh', 'never', 'false'],
  teamim: 'boolean',
  teamim_filter: ['available', 'tanakh', 'torah', 'never', 'false'],
  hebrew_punctuation: 'boolean',
  translation_punctuation: 'boolean',
  include_transliteration_default: 'boolean',
  show_line_markers_default: 'boolean',
  include_translation_source_info: 'boolean',
  insert_sefaria_link_default: 'boolean',
  insert_hebrew_sefaria_link_default: 'boolean',
  insert_from_selection_replace: 'boolean',
  hebrew_font: 'font',
  hebrew_font_size: 'size',
  translation_font: 'font',
  translation_font_size: 'size'
};

/** Only known keys with allowed values, as the strings UserProperties holds. */
function sanitizeInsertOverrides_(overrides) {
  const clean = {};
  if (!overrides || typeof overrides !== 'object') return clean;
  Object.keys(LINKER_INSERT_OVERRIDE_KEYS_).forEach(function (key) {
    if (!Object.prototype.hasOwnProperty.call(overrides, key)) return;
    const allowed = LINKER_INSERT_OVERRIDE_KEYS_[key];
    const value = String(overrides[key]);
    if (allowed === 'boolean') {
      if (value === 'true' || value === 'false') clean[key] = value;
    } else if (allowed === 'font') {
      // A font family name ("" = match the document). Docs ignores a name it
      // does not know, so only the shape is checked.
      if (value.length <= 100 && !/[\u0000-\u001f<>]/.test(value)) clean[key] = value.trim();
    } else if (allowed === 'size') {
      // Points, or "" for the size of the text where it is inserted.
      if (value === '' || (Number(value) > 0 && Number(value) <= 400)) clean[key] = value === '' ? '' : String(Number(value));
    } else if (allowed === 'scheme') {
      // The transliteration engine's own table (transliteration.gs).
      if (Object.prototype.hasOwnProperty.call(TRANSLITERATION_SCHEMES, value)) clean[key] = value;
    } else if (allowed.indexOf(value) >= 0) {
      clean[key] = value;
    }
  });
  return clean;
}

/**
 * Preferences -> Insertion -> "Insert from Selection replaces the selection".
 * On unless switched off; Link Texts' insert follows it too.
 */
function insertReplacesSelection_(prefs) {
  const value = prefs && prefs.insert_from_selection_replace;
  return value !== 'false' && value !== false;
}

/**
 * Whether `citation` is all the text in `block`, apart from whitespace and the
 * brackets or punctuation around it ("(Genesis 1:1)", "Genesis 1:1.").
 */
function linkerCitationFillsBlock_(block, citation) {
  if (!block || !citation) return false;
  const types = DocumentApp.ElementType;
  const type = block.getType ? block.getType() : null;
  if (type !== types.PARAGRAPH && type !== types.LIST_ITEM) return false;
  let blockText = '';
  try { blockText = block.getText(); } catch (e) { return false; }
  const trim = function (text) {
    return String(text || '').replace(/^[\s()\[\]{}.,;:\u2013\u2014-]+|[\s()\[\]{}.,;:\u2013\u2014-]+$/g, '');
  };
  const core = trim(citation);
  return !!core && trim(blockText) === core;
}

/**
 * Remove the paragraph the source replaced. It is only cleared when it is the
 * last child of its body or cell (a side-by-side source went below the table),
 * which Docs won't let go.
 */
function removeLinkerCitationBlock_(block) {
  try {
    const parent = block.getParent();
    if (parent && parent.getNumChildren() > 1 && parent.getChildIndex(block) < parent.getNumChildren() - 1) {
      block.removeFromParent();
    } else {
      block.clear();
    }
  } catch (error) {
    Logger.log('Could not remove a replaced citation: ' + error.message);
  }
}

/**
 * Where a linker citation is now: {block, citation, linked}. `block` is the
 * paragraph (or list item) holding it, `citation` its text, `linked` whether
 * that text carries a link. Null when the citation text is gone.
 */
function findLinkerCitation_(body, decision) {
  const currentText = body.editAsText().getText();
  const range = relocateLinkerDecision_(currentText, decision);
  if (!range) return null;

  const needle = currentText.substring(range.start, range.end);
  const occurrence = countOccurrencesBefore_(currentText, needle, range.start);

  // Body.findText walks the same text, in the same order, as editAsText();
  // the n-th hit is the element holding the n-th occurrence.
  const pattern = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let hit = null;
  for (let i = 0; i <= occurrence; i++) {
    hit = hit ? body.findText(pattern, hit) : body.findText(pattern);
    if (!hit) break;
  }
  let linked = false;
  if (hit) {
    try { linked = !!hit.getElement().asText().getLinkUrl(hit.getStartOffset()); } catch (e) {}
  }
  let element = hit ? hit.getElement() : null;
  while (element && element.getType && element.getType() !== DocumentApp.ElementType.PARAGRAPH &&
         element.getType() !== DocumentApp.ElementType.LIST_ITEM) {
    element = element.getParent ? element.getParent() : null;
  }
  if (element) return { block: element, citation: needle, linked: linked };
  if (decision.selectionPrefixHash) return null; // no guessing an anchor for a scoped decision

  // Fallback: the body child whose text span holds the offset (the previous
  // approach; a table here means "below the table").
  let charCount = 0;
  const numChildren = body.getNumChildren();
  for (let i = 0; i < numChildren; i++) {
    const child = body.getChild(i);
    let childText = '';
    try { childText = child.getText(); } catch (e) {}
    charCount += childText.length + 1;
    if (range.start < charCount) return { block: child, citation: needle, linked: linked };
  }
  return numChildren ? { block: body.getChild(numChildren - 1), citation: needle, linked: linked } : null;
}

function buildLinkSourcesInsertOptions_(prefs) {
  const outputMode = prefs.output_mode_default || 'both';
  const singleLanguage = (outputMode === 'both') ? undefined : outputMode;
  const bilingualLayout = prefs.bilingual_layout_default || 'he-right';
  const pasukPreference = prefs.show_line_markers_default == 'true' || prefs.show_line_markers_default === true;
  const includeTranslationSourceInfo = prefs.include_translation_source_info == 'true' || prefs.include_translation_source_info === true;
  const insertSefariaLink = prefs.insert_sefaria_link_default == 'true' || prefs.insert_sefaria_link_default === true;
  // Unset (a caller's partial prefs) follows the translation title, as before.
  const hebrewLinkPref = prefs.insert_hebrew_sefaria_link_default;
  const insertHebrewSefariaLink = (hebrewLinkPref == null || hebrewLinkPref === '')
    ? insertSefariaLink
    : (hebrewLinkPref == 'true' || hebrewLinkPref === true);
  const includeTransliteration = prefs.include_transliteration_default == 'true' || prefs.include_transliteration_default === true;
  const insertCitationOnly = prefs.insert_citation_default == 'true' || prefs.insert_citation_default === true;
  return {
    sourceEmphasisMode: prefs.source_emphasis_mode || undefined,
    sourceNotesMode: normalizeSourceNotesMode_(prefs.source_notes_mode),
    transliterationScheme: prefs.transliteration_scheme || undefined,
    transliterationPosition: prefs.transliteration_position || undefined,
    singleLanguage: singleLanguage,
    pasukPreference: pasukPreference,
    bilingualLayout: bilingualLayout,
    alignedRows: prefs.bilingual_aligned_rows == 'true' || prefs.bilingual_aligned_rows === true,
    includeTranslationSourceInfo: includeTranslationSourceInfo,
    insertSefariaLink: insertSefariaLink,
    insertHebrewSefariaLink: insertHebrewSefariaLink,
    includeTransliteration: includeTransliteration,
    insertCitationOnly: insertCitationOnly
  };
}

function unlinkSefariaSources() {
  const ui = DocumentApp.getUi();
  if (ui.alert('Unlink Sources',
    'Remove Sefaria hyperlinks throughout this document, including every tab, header, footer, and footnote? Text and other hyperlinks will stay in place.',
    ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  const doc = DocumentApp.getActiveDocument();
  const sefariaHostRe = /^https?:\/\/(?:[a-z0-9-]+\.)*sefaria\.org(?::[0-9]+)?(?:[/?#]|$)/i;
  let unlinkedCount = 0;

  function visitUnlinkElement(element) {
    if (!element) return;
    if (element.getType && element.getType() === DocumentApp.ElementType.TEXT) {
      const text = element.asText();
      const length = text.getText().length;
      if (!length) return;
      const boundaries = text.getTextAttributeIndices();
      const starts = boundaries[0] === 0 ? boundaries : [0].concat(boundaries);
      const ranges = [];
      starts.forEach(function (start, i) {
        const url = text.getLinkUrl(start);
        if (!url || !sefariaHostRe.test(url)) return;
        const end = (i + 1 < starts.length ? starts[i + 1] : length) - 1;
        const last = ranges[ranges.length - 1];
        if (last && last.url === url && last.end + 1 === start) last.end = end;
        else ranges.push({ start: start, end: end, url: url });
      });
      ranges.forEach(function (range) {
        text.setLinkUrl(range.start, range.end, null);
        unlinkedCount++;
      });
      return;
    }
    if (!element.getNumChildren) return;
    const count = element.getNumChildren();
    for (let i = 0; i < count; i++) visitUnlinkElement(element.getChild(i));
  }

  function visitUnlinkSections(tab) {
    visitUnlinkElement(tab.getBody());
    visitUnlinkElement(tab.getHeader());
    visitUnlinkElement(tab.getFooter());
    (tab.getFootnotes() || []).forEach(function (note) { visitUnlinkElement(note.getFootnoteContents()); });
  }

  function visitUnlinkTab(tab) {
    visitUnlinkSections(tab.asDocumentTab());
    tab.getChildTabs().forEach(visitUnlinkTab);
  }

  doc.getTabs().forEach(visitUnlinkTab);
  ui.alert(unlinkedCount
    ? `Removed ${unlinkedCount} Sefaria hyperlink${unlinkedCount === 1 ? '' : 's'}.`
    : 'No Sefaria hyperlinks found in this document.');
}

function insertSourceFromSelection() {
  let scope;
  try { scope = captureLinkerScope_(DocumentApp.getActiveDocument(), true); }
  catch (error) { DocumentApp.getUi().alert(error.message); return; }
  if (!confirmLinkerUploadOnce_('full', scope)) return;
  // Explicit insertion always reviews, even when Link Texts is set to quiet.
  openLinkerReview_(scope);
}

// A fuzzy or non-citation query belongs in the normal Texts search, where
// the reader can choose from suggestions. Never auto-link a fuzzy result.
function searchSelectedSources(query) {
  const text = String(query || '').trim();
  if (!text) return false;
  openSharedSidebar_('texts', { initialQuery: text });
  return true;
}
