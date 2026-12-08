# For Sefaria's review — and what is left if Sefaria publishes this

The engineering review below identifies what can be verified in source and
which checks require the release candidate running in Google Docs.

This add-on grew out of *Torah Library Add On for Google Docs* 1.0 (Shlomi Helfgot's code,
MIT) which appeared to be the framework for the Sefaria.org Sefaria for Google Docs Addon in
the Google Marketplace. **As of 2026-11-20 it is named Sefaria for Google Docs
and links to Sefaria's Help Center, privacy policy and terms**, ready for adoption by
Sefaria which may take the code and publishes it under its own name.
This file lists what Sefaria would still need to decide, change and check.

**Until Sefaria approves it, this build will not be published from any other
account** as it provisionally carries Sefaria's name and links.

Section 3 says what the rename covered and what is left; section 4 is the
publishing work; the rest is context for whoever reviews it. To run this
build in a Google Doc without publishing anything, follow
[Try it before it is published](../../README.md#try-it-before-it-is-published)
in the README. Or simply make a copy of https://docs.google.com/document/d/1C09Lf7RqP4IvbDe3S3l7MJP34Zg0gVo8UEHQRPOJ64Y/edit?tab=t.3n7njwdgmb9j#heading=h.wj9ctdsu2lzn and follow the instructions on the "How to use" tab.

---

## 1. The two ways to publish

### Path A: as the next version of *Sefaria for Google Docs*

Push this code into the Apps Script project behind the existing listing, save
it as a numbered version, and point the listing's Marketplace SDK → App
Configuration at that version.

**Pros**

- Every current user gets 2.0 the next time they open a document. There is
  nothing to find or install.
- One add-on under **Extensions**, not two with the same name.
- The listing keeps its installs, ratings and reviews.
- Rollback is one field: set App Configuration back to the previous version
  number.
- The two permissions the listing asks for today that 2.0 does not use (email
  address and profile) can be dropped, so the consent screen asks for less.

**Cons**

- Every user is asked once to approve one new permission, and the add-on does
  not run for them until they do. There is no way to stay on 1.0. Where an
  administrator installed it for a domain, the administrator may need to
  approve the permission first.
- Changing the permissions means updating the OAuth consent screen and the
  Marketplace SDK's scope list, and Google may review the change.
- Every user gets 2.0's defaults at once, including the ones that differ from
  1.0 (section 2, decisions 2–4).
- Only Sefaria can do it: it needs the existing listing's script project.
- The in-place upgrade has not yet been rehearsed live (see *How to do path
  A* below).

### Path B: as a new listing

A new Apps Script project, a new Cloud project and a new listing, through
Google's full review.

**Pros**

- Nothing changes for current users until they choose to install it; 1.0
  stays as it is.
- 2.0 can reach early adopters before anything changes for everyone.
- Rollback is unpublishing the new listing.

**Cons**

- Current users have to find and install the new add-on themselves. Those who
  do have both under **Extensions** with the same name.
- Google's full review, including OAuth verification if Google asks for it.
- The new listing starts with no installs or reviews, and there are two
  listings to maintain and support.

### How to do path A

1. **Use the same script project,** not a copy: the listing is tied to the
   project's script ID, and each user's saved settings are stored per user,
   per script project, so later updates must go to the same project. The
   listing today:

   | | |
   | --- | --- |
   | Listing | *Sefaria for Google Docs*, app ID `849562338091`, a Docs editor add-on |
   | Script project | `1gPEx6tjQrXtEkXkPDplyGINPRlVwLMPj74SHR0_jcnsWe5cfXF_ZnYbU` |
   | Developer | Sefaria (`hello@sefaria.org`) |
   | Users | 53,000+; individual and administrator install both offered |
   | Privacy, terms, support | `sefaria.org/privacy-policy`, `sefaria.org/terms`, Sefaria's Help Center |

2. **Change the permissions.** The public listing declares five scopes; this
   code asks for four:

   | Scope | Listing today | This code |
   | --- | --- | --- |
   | `documents.currentonly` | yes | yes |
   | `script.container.ui` | yes | yes |
   | `script.external_request` | yes | yes |
   | `script.storage` | **no** | **yes** |
   | `userinfo.email` | yes | no |
   | `userinfo.profile` | yes | no |

   - **`script.storage` is new.** It lets the add-on keep each user's
     settings. It cannot be added without the one-time request to users; the
     only way to avoid it is to ship without saved settings, which removes
     most of what 2.0 adds.
   - **`userinfo.email` and `userinfo.profile` can go.** This code never reads
     the user's address or profile.
   - Update the OAuth consent screen and the Marketplace SDK scope list before
     setting the new version ([`marketplace-listing.md`](marketplace-listing.md)
     §1, §2 and §6, step 0).
   - **To confirm first:** the listing shows what the Marketplace SDK
     declares, which can differ from the published script's `appsscript.json`.
     Check that manifest before relying on the table.
   - Sefaria's privacy policy needs to cover saved settings and the document
     text *Link Texts with Sefaria* sends.

3. **Decide what an upgraded user sees first** (section 2).

4. **Add Sefaria as a maintainer.** Help → About → Credits reads
   "Originally created by Shlomi Helfgot; this edition is maintained by Zev
   Swafford" (`apps-script/help-modal.html`). Add Sefaria there, in whatever
   form section 2's decision 9 (who maintains it) settles on.

5. **Rehearse it.** Section U of the
   [live test checklist](../live-test-checklist-2.0.0.md) upgrades a copy of
   the 1.0 project in place and checks what an existing user sees. It needs
   access to the 1.0 project, so only Sefaria can run it, and it has not been
   run yet. Its last part is run on the real listing right after release.

6. **Tell users beforehand.** [`upgrade-notice-2.0.0.md`](upgrade-notice-2.0.0.md)
   is a draft. The Help Center's section for the add-on describes 1.0;
   [`help-center/`](help-center/README.md) has it rewritten for 2.0, ready to
   publish on release day.

7. **Release** as [`marketplace-listing.md`](marketplace-listing.md) §6 sets
   out, with the checklist in section 4 below.

### What an upgraded 1.0 user sees (read from the code; section U confirms it)

- Until they approve the new permission, the add-on's menu shows its starter
  items (`onOpen` in `apps-script/triggers.gs`). Choosing one brings up
  Google's request.
- 1.0 stored no settings, so once approved the add-on saves its defaults for
  that user and runs its migrations (`runUserPreferenceMigrationsIfNeeded_`
  in `apps-script/migrations.gs`).
- **The first-run setup opens the first time they open the sidebar**
  (`apps-script/server/first-run.gs`, called from `server/menu.gs`). Its first
  screen offers *"I've used Sefaria for Google Docs 1.0"*, a one-step preset
  with both languages, Hebrew on the right, Simple, Voices/Lexicon off, quiet
  linking and no automatic divine-name substitution. The menu reads Add
  Sources with Sefaria. Other paths customize the optional tools.
- The ordinary defaults include automatic divine-name substitution on insert
  (יהוה → יי); the 1.0 preset turns it off. **Each source gets a credit line**
  naming the edition and license unless the user turns attribution off.
- Documents written with 1.0 are untouched. Transform Divine Names, Link Texts
  and Unlink Sources work on text 1.0 inserted.

---

## 2. Decisions that are Sefaria's to make

| # | Decision | Where it lives now |
| --- | --- | --- |
| 1 | **Name.** The code says "Sefaria for Google Docs"; confirm it | Section 3 lists every place |
| 2 | **Divine-name substitution on insert, on by default.** 1.0 only changed names when asked | `getDefaultPreferences()` in `apps-script/server/preferences.gs`; the first-run dialog also asks |
| 3 | **Credit line under each source, on by default** | Same; pinned by `test/tests/source-attribution.test.js` |
| 4 | **First-run setup for upgraded users** — show it (as the code does now), or mark it done for anyone coming from 1.0 so they are not interrupted | `first_run_setup` in `server/first-run.gs`; a change needs a migration and a test |
| 5 | **Simple or Everything interface as the starting point** | `ui_mode`; setup's last screen |
| 6 | **Feedback.** The form is Sefaria's Formstack form. Decide whether support email should also be Sefaria's | `apps-script/feedback-modal.html`, Help → Support |
| 7 | **Experimental features** (Surprise Me, off by default, behind Preferences → 🧪) — ship, or remove before publishing | `server/` Surprise Me code, `shared/surprise-me` |
| 8 | **Terms of service.** The add-on and the listing copy link to Sefaria's own terms, `https://www.sefaria.org/terms`; confirm they cover it | `help-modal.html`, `docs/for-sefaria/marketplace-listing.md` |
| 9 | **Who maintains it**, and where issues go | — |

With the name confirmed, the sidebar title (`'Sefaria'`) and the footer's
Sefaria logo need no change.

---

## 3. Sefaria's name in the add-on: in place, and what is left

All of it is text and configuration; none of it touches how the add-on works.

### In place

| What | Where |
| --- | --- |
| Add-on name `Sefaria for Google Docs` | `appsscript.json` (`addOns.common.name`); must match the listing and the OAuth consent screen exactly |
| The name in the interface | `help-modal.html`, `first-run-setup.html`, `release-notes.html`, `first-run-setup/js.html`, the dialog title in `server/first-run.gs`, one error message in `server/settings-file.gs` |
| Support: Sefaria's Help Center, `https://help.sefaria.org/hc/en-us/sections/20235182393244` | `help-modal.html`, `release-notes.html` |
| Privacy policy `https://www.sefaria.org/privacy-policy`; terms `https://www.sefaria.org/terms` | `help-modal.html`, `preferences.html`, `release-notes.html` |
| Help's *Coming from version 1.0* topic and the Release Notes are written for users upgrading from 1.0 | `help-modal.html`, `release-notes.html` |
| Settings file: the suggested file name is `sefaria-google-docs-settings.json`; files carry the marker `torah-library-settings`, which must stay so that exported files keep importing | `server/settings-file.gs` |
| README, walkthroughs, live test checklist, listing package | `README.md`, `docs/walkthroughs/`, `docs/live-test-checklist-2.0.0.md`, `docs/for-sefaria/marketplace-listing.md` |

### Left

| What | Where |
| --- | --- |
| Manifest logo, still hosted on `the-merkaz.org` | `appsscript.json` (`logoUrl`) — point it at a stable Sefaria URL |
| GitHub links, to this repository (`TheMerkazDev/SefariaForGoogleDocs2.0`) | `help-modal.html` (About), `release-notes.html`, `docs/PRIVACY.md` §9 — point them at the repository Sefaria publishes from |
| Sefaria's privacy policy must cover saved settings and the text *Link Texts with Sefaria* sends | Sefaria's site. `docs/PRIVACY.md` is the technical account to check it against; §2 is accurate as written |
| Store icons and banner (a ס with an arrow over "Torah Library") | `docs/for-sefaria/store-assets/` — replace with Sefaria's |
| The repository's own name and location | GitHub |

The MIT copyright headers and `LICENSE.md` stay as they are; the license
requires the notice.

### Tests that hold the name

Four test files hold the name or addresses; update them with any change to either: the snapshots
`test/ui/snapshots/preferences.html.snap` and `first-run-setup.html.snap`
(regenerate with `UPDATE_UI_SNAPSHOTS=1 npm test`, never by hand),
`test/tests/settings-file.test.js` and `test/tests/first-run-setup.test.js`.
`test/ui/help-links.test.js` will catch a Help topic renamed without its
links. Finish with `npm ci && npm test` (0 failing, **0 skipped**) and
`bash pre_clasp_qc.sh apps-script` (exit 0).

---

## 4. Publishing checklist for Sefaria

- [ ] Decisions in section 2 made; section 3 applied; tests and QC green
- [ ] 1.0's `appsscript.json` checked against the scope table in section 1;
      users told in advance that they will be asked to authorize once
- [ ] Deploy target set. `.clasp.json` holds a development project's
      script ID and must not be used. Either run `clasp` by hand
      against Sefaria's project, or set the repository variable
      `CLASP_SCRIPT_ID` and the secret `CLASP_TOKEN`
      (`.github/workflows/deploy.yml`, `tools/clasp/README.md`). The workflow
      does nothing until both exist
- [ ] `clasp push` to the project's HEAD, then **Deploy → Test deployments**
- [ ] `docs/live-test-checklist-2.0.0.md` run against that test deployment,
      including section U, the in-place upgrade from a copy of the 1.0
      project (section 1)
- [ ] In particular, checklist N (v3 and edition identity), O (selection,
      Commentary and Notes), and P (launch compatibility and defaults)
      verified against the reviewed HEAD. The updated
      tutorial scripts are source-supported; new screenshots or recordings
      are not established by the code or local API checks
- [ ] Privacy policy and terms published at URLs Sefaria controls; the in-app
      links, the OAuth consent screen and the listing all point to the same
      ones
- [ ] OAuth consent screen and Marketplace SDK scope list match the manifest
- [ ] Listing text and screenshots updated (a listing change goes through
      Google's review; a version change alone normally does not)
- [ ] `docs/VERSION.json` set to `released` with the date, the same date in the
      `docs/CHANGELOG.md` heading, commit tagged `v2.0.0`
- [ ] `clasp version "v2.0.0"`, then that version number in Marketplace SDK →
      App Configuration → **Save**. This is the moment users get it
- [ ] The previous version number written down, for rollback
- [ ] Right after **Save**: the checklist's *After release* checks in
      section U, with an account that has 1.0 from the Marketplace

`docs/for-sefaria/marketplace-listing.md` has every console field and the release
procedure in full.

---

## 5. For the code and security review

**What the add-on can reach.** Only the open document, through
`documents.currentonly`. No Drive, no other documents, no email address or
profile (`grep -rn "getActiveUser\|getEffectiveUser\|getEmail" apps-script/`
is empty).

**Where data goes.** Add-on API requests go to `www.sefaria.org`. User input is
URL-encoded. Passage retrieval uses Texts v3, while Ref, Versions, search,
sheets, dictionaries and citation detection retain their own supported
endpoints. The [Sefaria API notes](../sefaria-api-migration.md) record exact
routes, edition-gap policy and pending live validation. There is no
server of the publisher's, no account and no analytics. *Link Texts with Sefaria* sends candidate passages by default, and
*Insert Source from Selection* submits the selection for reference detection.
The first such upload requires confirmation. Details:
`docs/PRIVACY.md` §2.

**What the pages load.** jQuery 3.7.1 from Google's CDN with a Subresource
Integrity hash, Google's add-on stylesheet, Google Fonts, Sefaria's logo, and
Sefaria's Formstack form when *Send Feedback* is opened. Every page carries
the same Content-Security-Policy (`test/ui/csp-coverage.test.js`). Nothing
under `apps-script/` depends on a package.

**Untrusted markup.** Text from Sefaria, including search highlights and
source-sheet excerpts that members of the public write, is treated as
untrusted. Markup that is rendered goes through an allowlist sanitizer
(`sanitizeSourceHtml`, `apps-script/shared/ui/dom.html`: inline typography
only, `class`/`dir`/`lang` only, re-parsed to detect mutation); everything
else is escaped. On 2026-11-17 it was run against 18 mutation-XSS payloads in
headless Chromium: no script ran, no request was made, nothing outside the
allowlist survived. Every `.innerHTML` and jQuery `.html()` write carries a
justification comment, enforced by `pre_clasp_qc.sh` checks 9 and 9b.

**Links written into the document** are Sefaria URLs the add-on builds, or
pass `safeLinkUrl_` (`apps-script/server/sheets.gs`).

**Storage.** `UserProperties` holds display and insertion settings only; no
credential and no document text. Session state is in `CacheService`.
Preference writes from the client are limited to known keys
(`test/tests/set-preferences.test.js`); a settings-file import writes only
known keys with valid values.

**Logging.** Error messages and function names only, to Apps Script's
execution log, visible to the script's owner (`docs/PRIVACY.md` §4).

**Install and open.** `onOpen` builds a default menu without reading
preferences in `AuthMode.NONE`; `onInstall` builds the menu at once, so it
appears without a reload (`apps-script/triggers.gs`,
`test/tests/triggers.test.js`).

**The Sefaria API surface in use**: `/api/v3/texts/`, `/api/name/`,
`/api/index/titles/`, `/api/search-wrapper/es8`, `/api/search/sheet/_search`,
`/api/sheets/`, `/api/words/`, `/api/ref/`, `/api/shape/`,
`/api/texts/versions/`, and `/api/find-refs` with `/api/async/`. Sefaria is
best placed to say whether any of these should be called differently;
[`sefaria-api-migration.md`](../sefaria-api-migration.md) lists each one
and what it is used for.

### Before release: checks still open

The deploy workflow pins clasp 3.4.1 (and its `gaxios` and `cross-spawn`
dependencies), gives its
token read access only, does not keep checkout credentials, and deploys only
from `master`. The deploy credential is available only in the push step and
its temporary file is removed when the step ends. See [Security](../../SECURITY.md)
for private reporting.

| Area | Checked | Still to check |
| --- | --- | --- |
| Regression testing | `npm test` and `pre_clasp_qc.sh` pass; the tests cover original and translated text, exact editions, settings migrations and sidebar behavior. | Record results on the exact Apps Script test deployment: fresh install, the in-place upgrade from 1.0 (live checklist section U), existing preferences, insertion, linking, and real keyboard and screen-reader use. |
| Dependencies | `npm audit` finds nothing in the test dependencies. In the deploy tooling (`tools/clasp`, never shipped to users), it reports one advisory, through clasp: Zod, [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), a memory-exhaustion issue in a library only clasp's optional MCP server uses, which the deploy does not run. `cross-spawn`, which only that server uses too, is pinned to 7.1.2, past three Windows-only advisories (checked 2026-12-08). | Recheck before release; drop the pins and take Zod 4.6.6 or later when clasp updates them. Check branch rules, deployment approvals and vulnerability reporting in the publishing repository. |
| Attribution and rights | [MIT notice](../../LICENSE.md), [STEPBible credit and CC BY 4.0](../../tools/proper-names/README.md), and [edition-level text and license handling](../sefaria-api-migration.md). | Confirm Sefaria's name, logo and hosted assets (the manifest logo is not yet on a Sefaria URL; section 3), the linked privacy policy and terms, and the edition reuse policy. |
| Release traceability | Code, version manifest, live checklist and a separate numbered Marketplace version. | Record the commit, CI run, Apps Script project and test deployment, accounts tested, release version, reviewer, and the previous version for rollback. |

Not yet verified: an authenticated push to Sefaria's project, the add-on
running from that project in Google Docs, the in-place Marketplace upgrade,
and an independent security review.

**Where to read more**: `docs/architecture.md` (server/client boundary,
storage, the RPC surface), `docs/rpc-surface.json` (every function the pages
can call), `docs/regression-log.md`.
