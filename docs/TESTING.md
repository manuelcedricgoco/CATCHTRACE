# Testing

Results and dates are in [DEVELOPMENT_STATUS.md](../DEVELOPMENT_STATUS.md).

## Run the tests

| Tests | Folder | Command |
|---|---|---|
| Backend | `backend` | `php artisan test --parallel` |
| App | `frontend` | `npm test -- --exclude "tests/live/**"` |
| App against a real API | `frontend` | see below |
| Types and code style | `frontend` | `npm run typecheck` and `npm run lint` |
| Risk model | `ml` | `.venv\Scripts\python.exe -m pytest` |

On Windows with XAMPP, set `PHP_INI_SCAN_DIR` first, as shown in [DEPLOYMENT.md](DEPLOYMENT.md#development-computer).

The backend tests need MySQL and use their own databases, `catchtrace_test` and `catchtrace_test_test_1` and so on. Your records in `catchtrace` are
not touched. Create the first one once:

```powershell
C:\xampp\mysql\bin\mysql.exe -u root -e "CREATE DATABASE catchtrace_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
```

### App against a real API

These tests run the real sync engine and local database against a running server. **They add records, so never use your own database.** Create a separate
one, fill it with `DemoSeeder`, start the API with `DB_DATABASE` set to it on port 8001, then run in `frontend`:

```powershell
$env:CATCHTRACE_API = "http://127.0.0.1:8001/api/v1"; npx vitest run tests/live
```

## What is covered

| Requirement | Test |
|---|---|
| Never more than three accounts, also with requests at the same moment | `AccountLimitTest`, `ConcurrentAccountTest` |
| Sign-in, rate limit, browser cookie, deactivation, roles | `AuthenticationTest` |
| Batches: codes, duplicates, locked after moving, deletion | `CatchBatchTest` |
| Movements: allowed routes, partial transfers, stock, capacity | `MovementTest` |
| Deliveries: reservation, partial acceptance, return, cancellation | `DeliveryTest` |
| Temperatures, references, inspections, photos | `MonitoringTest` |
| Sync: repeated requests, lost answers, conflicts, permissions | `SyncTest` |
| Risk rules, fallback, demo records never exported for training | `RiskTest` |
| Reports, PDF, Excel, access | `ReportTest` |
| Documentation matches the code | `DocumentationTest` |
| App closed during a sync, offline work, refused changes, photo retry | `offline.test.ts` |
| Same quantities on device and server, real conflict, second device | `api.test.ts` |
| QR codes readable by another decoder, no personal data on labels | `core.test.ts`, `labels.test.ts` |
| Model approval, no batch in both training and test data | `test_train.py` |

## Checks by hand

Do these after larger changes. Steps marked **phone** have not been done yet, because no Android device was available.

| Check | Expected |
|---|---|
| Register a batch, stop the API, move the batch, start the API | "1 waiting to sync", then "Synchronized" |
| Production web build: open once, stop its web server, reload | Every screen still opens |
| Change one operator on two devices, one of them offline | A conflict with both versions |
| Sign in with a second browser tab open | The second tab explains that it has to wait |
| Turn on reduced motion in the system | No movement on screen |
| Use only the keyboard | Everything can be reached, Escape closes dialogs |
| **phone:** airplane mode, register, take a photo, close the app, reopen, turn the connection on | Nothing is missing, the photo is uploaded once |
| **phone:** scan a printed label, also wet and in weak light | The batch opens |
| **phone:** Add my location, with and without permission | Coordinates, or a clear explanation |
| **phone:** turn off the connection during a photo upload | It continues later, without a second copy |
