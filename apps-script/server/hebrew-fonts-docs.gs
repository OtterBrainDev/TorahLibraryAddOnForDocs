// Hebrew fonts, the Docs side: setting the marks planHebrewMarkFallback_
// (server/hebrew-fonts.gs) planned on a Docs Text, and reading the document's
// own font and size for "Match the document". The planner, the coverage
// lookups and the Auto-Scale table are in hebrew-fonts.gs, which has no
// DocumentApp call and is shared with the Slides add-on
// (tools/core-manifest.json).

function applyHebrewMarkFallback_(text, plan) {
  for (var i = 0; i < plan.length; i++) {
    text.setFontFamily(plan[i].start, plan[i].end, plan[i].font);
  }
}

/**
 * The font of the document's Normal text style: what text with no font of its
 * own is drawn in. Docs' own default is Arial.
 */
function readDocumentBaseFont_() {
  try {
    var attributes = DocumentApp.getActiveDocument().getBody()
      .getHeadingAttributes(DocumentApp.ParagraphHeading.NORMAL);
    var font = attributes && attributes[DocumentApp.Attribute.FONT_FAMILY];
    return font ? String(font) : 'Arial';
  } catch (error) {
    return '';
  }
}

/**
 * For the sidebar's "Match the document" font preview: the font and size at
 * the cursor, or the Normal text style's when the text there has none of its
 * own. Nothing from the document but those two values leaves the server.
 * @returns {{font: string, size: ?number}}
 */
function getInsertionPointFont() {
  var surrounding = null;
  try {
    surrounding = readSurroundingTextStyle_();
  } catch (error) {
    surrounding = null;
  }
  var font = surrounding && surrounding.font ? String(surrounding.font) : readDocumentBaseFont_();
  var size = surrounding && Number(surrounding.size) > 0 ? Number(surrounding.size) : null;
  var result = { font: font, size: size };
  if (surrounding && surrounding.hebrewContext) result.hebrewContext = true;
  return result;
}

// Only called for a Hebrew role with both font and size set to match.
// Do not enlarge already-Hebrew context (including repeated insertions).
function applyMatchedHebrewScale_(role, surrounding) {
  if (surrounding && surrounding.hebrewContext) return;
  var font = role.font;
  var size = role.size;
  if (!font || !size) {
    try {
      var normal = DocumentApp.getActiveDocument().getBody().getHeadingAttributes(DocumentApp.ParagraphHeading.NORMAL);
      font = font || normal[DocumentApp.Attribute.FONT_FAMILY];
      size = size || Number(normal[DocumentApp.Attribute.FONT_SIZE]);
    } catch (error) { return; }
  }
  var factor = hebrewAutoScaleFactor_(font);
  if (factor <= 1 || !(size > 0) || size > 400) return;
  var scaled = Math.min(400, Math.max(size, Math.round(size * factor * 10) / 10));
  if (scaled > size) {
    role.font = font;
    role.size = scaled;
  }
}
