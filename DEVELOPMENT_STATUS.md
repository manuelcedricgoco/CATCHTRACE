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
- Documents: user manual, installation and deployment, architecture, database diagram, data dictionary, API reference, testing.
  Tests fail when a column, route or error code is missing from them

## Test results, December 27, 2026

| Tests | Result |
|---|---|
| Backend (`php artisan test`) | 64 passed |
| App (`npm test`, without `tests/live`) | 34 passed |
| App against a live API (`tests/live`) | 4 passed |
| Type check and lint (`npm run typecheck`, `npm run lint`) | No problems |
| Risk model (`python -m pytest` in `ml`) | 13 passed |
| Fresh installation in an empty folder, on the same computer | API, database, demo records and app tests work |
| Android bundle (`expo export --platform android`) | Built before the latest small changes. Not run on a device |

## Not done

- **Android on a real phone or emulator:** never run. Camera scanning, GPS, airplane mode and app restarts need a device.
  The steps are in [docs/TESTING.md](docs/TESTING.md#checks-by-hand).
- **Camera scanning in a browser:** the camera was blocked in the test browser. Reading a code from a picture works.
- **Production server:** the deployment steps have not been tried on a real server, and only MariaDB was tested, not MySQL 8.

## Blocked by something outside the code

- **Trained risk model:** needs at least 200 batches with verified inspections, and 30 per risk level. No such data exists, so
  the app uses its rules and says so. Demo records are refused by the training export.
- **Android APK:** needs the Android SDK, or an Expo account. The commands are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#android-app).
- **Risk points:** the temperature and time limits are published figures. The points per finding are working values that a
  fisheries expert should review.

## Known limits

- Map pictures need a connection, except for areas opened in the last 30 days. Saved coordinates and records stay available offline.
- The web app can be open in one browser tab at a time, and needs https or localhost.
- Android accepts plain `http` only in the `preview` build. Production needs https.
- The lint uses ESLint 9, the version Expo 58 installs. Its makers no longer update it. It is a development tool and not part of the app.

## Next

1. Build the APK and test it on a phone, starting with airplane mode and QR scanning.
2. Have a fisheries expert review the temperature references and risk points.
3. Try the deployment steps on a test server.
