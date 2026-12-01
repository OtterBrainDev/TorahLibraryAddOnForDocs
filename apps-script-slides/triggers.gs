// Simple triggers, at the project root as in the Docs add-on
// (apps-script/triggers.gs): Apps Script finds onInstall and onOpen reliably
// only there. The work is in server/slides-host.gs.

function onInstall(e) {
  // Save every default the user does not already have, then bring the schema
  // up to date (core/migrations.gs, shared with the Docs add-on). The Slides
  // add-on is its own script project: its stored preferences are its own.
  try {
    seedDefaultPreferences_(PropertiesService.getUserProperties());
    runUserPreferenceMigrationsIfNeeded_();
  } catch (error) {
    Logger.log('Could not seed preferences on install: ' + error.message);
  }
  // onOpen does not fire for the presentation the user installed from.
  onOpen(e);
}

function onOpen(e) {
  // The menu is the same for everyone and reads no stored preference, so it
  // is safe to build in AuthMode.NONE and LIMITED.
  installSlidesMenu_();
}
