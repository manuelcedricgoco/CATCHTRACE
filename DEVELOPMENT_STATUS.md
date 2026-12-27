# Development status

Last updated: December 27, 2026.

## Working and checked

- Sign-in, sign-out, password change, roles, first-run setup, and the three-account limit enforced by the server
- Operators, vessels, species, temperature references, locations, storage facilities
- Catch batches, QR codes (create, print, download, read from a picture), movements, partial transfers, deliveries
- Temperatures, inspections with photos, verification, handling, map, rule-based risk, reports in PDF and Excel
- Offline entry, queue, retry, conflicts, sync history, and starting over safely after a server reset
- The production web build opens every tested screen with its web server off (tested in Microsoft Edge)
- Risk model pipeline: training, comparison with the rules, approval test, local prediction service, fallback to rules

## Test results, December 27, 2026

| Tests | Result |
|---|---|
| Backend (`php artisan test`) | 60 passed |
| App (`npx vitest run --exclude "tests/live/**"`) | 34 passed |
| App type check (`npm run typecheck`) | No errors |
| Risk model (`python -m pytest` in `ml`) | 13 passed |
| Android bundle (`expo export --platform android`) | Builds. Not run on a device |
| App against a live API (`tests/live`) | 4 passed earlier. **Not repeated after the latest changes** |

## Not done

- **Documentation:** API reference, ERD, data dictionary, architecture, deployment and backup guide, testing guide, user manual.
  `backend/README.md` is still Laravel's own text, and `ml/` has no README.
- **Android on a real phone or emulator:** never run. Camera scanning, GPS, airplane mode and app restarts need a device.
- **Camera scanning in a browser:** the camera was blocked in the test browser. Reading a code from a picture works.
- **Expo lint:** not run.
- **Fresh installation:** the README steps have not been repeated on another computer.

## Blocked by something outside the code

- **Trained risk model:** needs at least 200 batches with verified inspections, and 30 per risk level. No such data exists, so
  the app uses its rules and says so. Demo records are refused by the training export.
- **Android APK:** needs the Android SDK, or an Expo account for `npx eas-cli@latest build --platform android --profile preview`.
- **Risk points:** the temperature and time limits are published figures. The points per finding are working values that a
  fisheries expert should review.

## Known limits

- Map tiles need a connection. Saved coordinates and records stay available offline.
- The web app can be open in one browser tab at a time, and needs https or localhost.
- Android accepts plain `http` only in the `preview` build. Production needs https.

## Settings to change for production

In `backend/.env`: `APP_ENV=production`, `APP_DEBUG=false`, a MySQL user with a password, `FRONTEND_URLS` with the real web address,
`SESSION_COOKIE_SECURE=true`. Run `php artisan schedule:run` every minute, so risk is reassessed hourly.
After restoring a database backup, run `php artisan catchtrace:after-restore`.

## Next

1. Repeat the live API tests and run the Expo lint.
2. Write the documents listed above.
3. Build the APK and test it on a phone, starting with airplane mode and QR scanning.
