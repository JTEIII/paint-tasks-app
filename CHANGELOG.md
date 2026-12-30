# Changelog

All notable changes to this project are listed here. Versions follow Semver.

## [0.1.1] - 2026-12-30

### Fixed

- Lock failed sign-in by person, plus a global cap, instead of by device id.
- Take the sheet lock while recording failed PINs and new sessions.
- Expire idle sessions after 30 days and let the owner revoke one person's sessions.
- Build session tokens from Apps Script UUIDs.
- Leave a blank percent blank, and clear a leftover done date whenever percent is below 100.
- Skip reading ignored tabs, and show the pull-to-refresh label only while pulling.
- Store per-person lockout only for known names, cap name length, prune expired lockouts, and refuse login if storage fails.

## [0.1.0] - 2026-12-30

### Added

- Phone page to list houses, show tasks, set percent done, and append notes.
- Apps Script web app bound to the Paint Tasks sheet, with PIN sign-in.
- History rows for percent, done date, and note changes.
- Unit tests against a fictional sheet, plus phone-size browser tests.
