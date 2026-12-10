// The Session Library dialog (session-library-modal.html): the page it opens
// with, and how it hands its changes back to the sidebar. Shared with the
// Slides add-on (tools/core-manifest.json), so nothing here calls DocumentApp:
// each add-on shows the page in its own editor's dialog (sessionLibraryPopup,
// in server/menu.gs for Docs and server/slides-host.gs for Slides).
//
// The dialog writes its changes as it closes; the sidebar polls for them. A
// failed write used to be swallowed, so the dialog closed as if it had saved;
// a failed read looked like "not closed yet", so the sidebar kept waiting and
// Library would not reopen (BUG-009). The hand-off lives for seconds, so it is
// kept in the user cache rather than UserProperties, which every preference
// read shares.
var SL_DIALOG_ACTION_KEY_ = 'SL_DIALOG_ACTION';
var SL_DIALOG_ACTION_TTL_SECONDS_ = 3600;

/**
 * The dialog's page, told the sidebar's library. Clears any earlier hand-off
 * first, so the sidebar's poll only sees this dialog's answer.
 * @param {string} sessionDataJson  the sidebar's library, { pinned, inserted }
 * @param {string} [contentsRef]  open on the Contents tab, at this reference's
 *        contents (the sidebar's *Browse…*); without it, there is no such tab.
 * @returns {GoogleAppsScript.HTML.HtmlOutput}
 */
function sessionLibraryDialog_(sessionDataJson, contentsRef) {
  CacheService.getUserCache().remove(SL_DIALOG_ACTION_KEY_);
  // Before 30 October 2026 the hand-off lived in UserProperties and was
  // deleted here; keep deleting any left there (PRIVACY.md §3 says so).
  try { PropertiesService.getUserProperties().deleteProperty(SL_DIALOG_ACTION_KEY_); } catch (e) { /* nothing to clear */ }
  let parsed;
  try { parsed = JSON.parse(sessionDataJson); } catch (e) { parsed = { pinned: [], inserted: [] }; }
  if (!parsed || typeof parsed !== 'object') parsed = { pinned: [], inserted: [] };
  if (!Array.isArray(parsed.pinned)) parsed.pinned = [];
  if (!Array.isArray(parsed.inserted)) parsed.inserted = [];
  // A project that keeps the shared pages in a subfolder (the Slides add-on's
  // core/) says where this one is; in the Docs add-on the name is the path.
  const name = 'session-library-modal';
  const template = HtmlService.createTemplateFromFile(
    typeof resolveIncludePath_ === 'function' ? resolveIncludePath_(name) : name);
  template.sessionDataJson = toEmbeddedJson_(parsed);
  const browse = typeof contentsRef === 'string' && contentsRef.length <= 240 ? contentsRef.trim() : '';
  template.contentsRefJson = toEmbeddedJson_(browse);
  return template.evaluate().setWidth(680).setHeight(640);
}

// Throws when the write fails: the dialog then stays open and says so, instead
// of closing on changes the sidebar will never receive.
function saveSessionLibraryAction(actionJson) {
  CacheService.getUserCache().put(SL_DIALOG_ACTION_KEY_, String(actionJson || ''), SL_DIALOG_ACTION_TTL_SECONDS_);
}

// Throws when the cache can't be read, so the sidebar can tell "not closed
// yet" (null) from "can't tell" and stop asking.
function checkSessionLibraryAction() {
  const cache = CacheService.getUserCache();
  const val = cache.get(SL_DIALOG_ACTION_KEY_);
  if (!val) return null;
  let action = null;
  try { action = JSON.parse(val); } catch (e) { action = null; }
  if (!action) {
    cache.remove(SL_DIALOG_ACTION_KEY_);
    return null;
  }
  if (action.closed) {
    cache.remove(SL_DIALOG_ACTION_KEY_);
    return action;
  }
  return null;
}
