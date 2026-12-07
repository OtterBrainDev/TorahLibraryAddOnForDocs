# Data handling — Sefaria for Google Docs

> **The policy users see is Sefaria's**, at <https://www.sefaria.org/privacy-policy>,
> which is what the add-on and its listing link to. This file is the technical
> account of what the add-on touches, sends and stores, kept for reviewers and
> for checking that policy against the code.

**Last updated: 2026-12-07**

This add-on inserts texts from [Sefaria](https://www.sefaria.org) into your
Google Doc. This policy describes exactly what data it touches, what leaves
your computer, and what is stored.

Short version: the add-on has no server of its own, no account, and no
analytics. The only party that receives anything from your document is
Sefaria, and only the text you ask for (§2). Its windows also load their
page resources — a script library, a stylesheet, fonts, and a few images —
from Google and Sefaria, like any web page does (§2.2). It stores only your
own preference settings, in Google's per-user storage for this add-on, and
your sidebar history, in your own browser — except that the Session Library's
list passes briefly through Google when you open and close its window (§3).

---

## 1. What the add-on can access

The add-on requests four OAuth scopes. Each is the narrowest scope that does
its job:

| Scope | What it allows | Why it is needed |
| --- | --- | --- |
| `.../auth/documents.currentonly` | Read and edit **only the single document the add-on is currently open in** | To read your selection and insert sources. This scope does **not** grant access to your Google Drive, to your other documents, or to any document you are not actively using the add-on in. |
| `.../auth/script.container.ui` | Show the menu, sidebar, and dialogs | The add-on's entire interface. |
| `.../auth/script.external_request` | Make outbound network requests | To fetch texts from `sefaria.org`. The add-on's server code contacts no other host. |
| `.../auth/script.storage` | Store per-user settings | To remember your font, layout, and insertion preferences. |

The add-on does **not** request access to your email address, your Google
profile, your Drive, your contacts, or any other Google service.

## 2. What is sent to Sefaria

Sefaria is a third party. When you use the add-on, the following — and only
the following — is sent to `https://www.sefaria.org`:

| When | What is sent |
| --- | --- |
| You search for a text | Your search terms. With a translation-language filter selected, the add-on also checks candidate Sefaria references for translation text. |
| You select or insert a source | The reference you selected (e.g. `Genesis 1:1`). |
| You look up a word in the Lexicon | The word you looked up. |
| You search Voices (source sheets) | Your search terms. |
| You run **Link Texts with Sefaria** or **Insert Source from Selection** | Text from your document or its selection — see §2.1 below. |

You enter your search terms or select a source. The citation-detection
commands that send document text are described below.

### 2.1 The "Link Texts with Sefaria" feature

These commands use Sefaria’s reference linker to identify citations. Link
Texts can turn those citations into hyperlinks. Insert Source from Selection
sends the selected text to resolve a source and opens a review before insertion.

You control how much text is sent, in **Preferences → Linking → Privacy &
Document Scanning** (the Linking tab shows in the Everything interface):

- **Candidate passages only (the default).** Before anything is sent, the
  add-on scans your document *on your own machine* and identifies only the
  passages that could contain a citation — a known Sefaria book title, a
  chapter-and-verse number, a Talmudic page reference, or a Hebrew
  abbreviation. Only those passages, plus a small amount of surrounding
  context needed to resolve them, are uploaded. Paragraphs of your own
  writing that contain no citation are never transmitted.
- **Whole document.** The entire highlighted selection, or the body text of the current document tab if nothing is highlighted, is uploaded. This
  can catch unusual citation forms the local scan misses. This was the
  add-on's original behavior.

If Sefaria's linker can't match a citation it found, the add-on looks that
citation up again in other spellings, as the search box does. Those lookups
send only the citation's own words (for example `Hil. Shabbat 1:1`), which
were already part of what was uploaded.

In either mode, nothing is uploaded until you explicitly run the command.
Sefaria receives the text; it does not receive your name, your email address,
your document's title, or its Google Drive location: the add-on never reads or
sends them. It uses the document's ID only to keep *This Document* settings,
stored under a one-way hash of it (§3).

Sefaria's handling of what it receives is governed by
[Sefaria's own privacy policy](https://www.sefaria.org/privacy-policy).

### 2.2 What your browser loads when the add-on's windows open

The sidebar and dialogs are small web pages that Google displays inside
Docs. Like any web page, they load a few resources when they open. Your
browser makes these requests directly, so the host sees your IP address and
browser details — but **none of these requests contains anything from your
document, your searches, or your settings.**

| Host | What is loaded | When |
| --- | --- | --- |
| `ajax.googleapis.com` (Google) | The jQuery script library, pinned to one version and checked with a Subresource Integrity hash | Every sidebar and dialog |
| `ssl.gstatic.com` (Google) | Google's standard add-on stylesheet | Every sidebar and dialog |
| `fonts.googleapis.com`, `fonts.gstatic.com` (Google) | The page's display fonts, and the fonts its previews are drawn in: the font you pick from the add-on's list, or the font your document uses when it is one of the Google Fonts the add-on knows (Hebrew fonts, Crimson Text, EB Garamond, Roboto). The request names the font, and nothing else from your document. | Windows that use them |
| `www.sefaria.org` | The Sefaria logo in the sidebar footer | Sidebar |
| `sefaria.formstack.com` | Sefaria's feedback form, embedded in the dialog | Only when you open **Feedback** (at the foot of the sidebar); anything you type into that form goes to Sefaria under their policy |

Links in Help and Release Notes (GitHub, Wikipedia, Sefaria's Help
Center) open only if you click them.

The add-on's own icons are bundled into the add-on and load from nowhere.
The add-on's icon in the Docs **Extensions** menu is fetched by Google, not
by your browser from us.

## 3. What is stored, and where

**Your preferences** — fonts, sizes, layout, divine-name replacement
settings, default insertion options — are stored using Google's
`PropertiesService` user storage. This is per-user, per-add-on storage
managed by Google. It is not readable by other add-ons, by other users, or by
the add-on's authors. Settings saved for This Document use a hashed
document identifier in the same private storage.

**Settings files.** Preferences → Details → ⇅ Import/Export → *Export settings file* saves
your preference settings (no searches, document text or account details) to
a file on your own computer, built from your preferences by Google's Apps
Script service and downloaded by your browser. Who receives the file is up
to you. *Import* reads a file you choose in your browser and sends its text
to Google's Apps Script service, which writes only recognised preference
settings to your `PropertiesService` storage; the file is not kept. In Everything, the selected profile is the target; shared settings are included only by choice. A transfer never changes the interface mode.

**Sidebar session state** — the temporary choices you make in a single
sidebar session — is stored in Google's `CacheService` and expires
automatically within 6 hours. Public Sefaria data the add-on looks up
(reference details, which translations a passage has, the title catalogue)
is cached there too, for up to 6 hours, to make later lookups faster; none of
it comes from your document.

**Your sidebar history** — the Session Library (sources, source sheets and
dictionary words you inserted or pinned), recent searches, and recent Lexicon
searches — is kept in your own browser's local storage, on the computer you
used, and is not synced to other computers. Recent searches never leave that
browser. (Lexicon words starred in earlier versions are moved into the Session
Library's pins, in the same storage, the next time the sidebar opens.)

The Session Library is the one exception: it opens in a separate window,
which the add-on can only fill, and read back, through Google Apps Script. When you open that window, the list — each source's reference,
title and link, and the search text that found it; for a source sheet also its
author, topics and Sefaria's summary of it — is sent to Google's Apps
Script service to build the window. When you close it, the list as you left
it is put in Google's per-user `CacheService` storage for this add-on, where
the sidebar collects it, normally within a few seconds, and then deletes it;
if it is never collected it expires within an hour. (Versions before
30 October 2026 kept that copy in `PropertiesService` until you next opened
the window; opening it still deletes any such copy.) The list is not stored
anywhere else, and the add-on's authors cannot read it. If the window can't
open, the sidebar shows the list itself, and then nothing leaves the browser.

**Reset Session** in the Session Library clears the Session Library; clearing
your browser's site data removes all of the sidebar history.

**Nothing else is stored.** Specifically:

- There is **no server** operated by this add-on's authors. There is nowhere
  for your data to be sent to or retained by us, because there is no "us"
  in the data path at all.
- There are **no analytics**, no telemetry, no usage tracking, no crash
  reporting.
- There are **no cookies** and no advertising identifiers.
- **No credentials or API keys** are stored. The add-on requires no login of
  any kind.
- Your **document content is never stored** anywhere by the add-on — not on
  disk, not in a cache, not in a log.

## 4. Logging

The add-on writes diagnostic messages to Google Apps Script's own execution
log, visible only to the script's owner. These log entries are limited to
error messages, function names, and reference strings you entered (e.g. a
reference that failed to resolve). Document text, preference values, and
credentials are never logged.

## 5. Data sharing

The add-on shares no data with anyone. It has no advertising partners, no
data brokers, no third-party SDKs, and no subprocessors. The only party that
receives text from your document, or anything you type into the add-on, is
`sefaria.org`, as described in §2. The page resources in §2.2 are loaded
without any of that data.

## 6. Data retention and deletion

Apart from the browser-side sidebar history described in §3, the add-on
retains only your preference settings. **Preferences → Details → Reset
options** replaces saved settings in the selected scope. Uninstalling the
add-on stops it from running; Google may keep its per-user
`PropertiesService` settings, which a reinstall picks up. Use Reset options
first to clear them.

Cached sidebar session state expires on its own within 6 hours, and the
Session Library window's hand-off (§3) is deleted when the sidebar collects it
or expires within an hour; neither requires any action.

## 7. Children

The add-on is a study tool with no account system and collects no personal
information, so it does not knowingly collect data from anyone, including
children under 13.

## 8. Changes to this policy

Material changes will be recorded in `docs/CHANGELOG.md` and reflected in the
"Last updated" date above. The policy users see is Sefaria's, linked from
the add-on's Preferences, its Help and its Marketplace listing; this technical
account is kept at `docs/PRIVACY.md` in the source repository.

## 9. Contact

Questions about this policy, or about the add-on's data handling:
[Sefaria's Help Center](https://help.sefaria.org/hc/en-us/sections/20235182393244). The add-on's source code is public at
<https://github.com/TheMerkazDev/SefariaForGoogleDocs2.0>.

---

### A note on verifying these claims

Every statement above is checkable against the source, which is public:

- The OAuth scopes are declared in `apps-script/appsscript.json`.
- Every outbound request is a `UrlFetchApp` call; `grep -rn "UrlFetchApp"
  apps-script/` shows all of them, and every one targets `sefaria.org`.
- The linker pre-filter is `apps-script/server/linker-prefilter.gs`, with
  tests in `test/tests/linker-prefilter.test.js` that assert prose without a
  citation is not uploaded.
- The absence of user-identity access is checkable:
  `grep -rn "getActiveUser\|getEffectiveUser\|getEmail" apps-script/`
  returns nothing.

### Selection scope

Link Texts limits scanning to a highlighted selection when present, subject to the selected scanning preference. Without a selection it scans the body of the current document tab. Insert Source from Selection sends the selected text to Sefaria for citation resolution, with the same up-front disclosure. Selection placement identifiers are local to the review workflow and are not included in the Sefaria request. Clear the selection before running Link Texts to scan the whole body.
