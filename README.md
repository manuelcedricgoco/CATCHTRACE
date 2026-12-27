# CATCHTRACE

Offline-first fisheries catch traceability and cold-chain risk monitoring for Mamburao, Occidental Mindoro.

| Folder | What it is |
|---|---|
| `backend/` | Laravel REST API and MySQL migrations |
| `frontend/` | Expo app for Android and the web, with a local SQLite database |
| `ml/` | Python training and prediction service for the Random Forest candidate |
| `tools/php-ini/` | Extra PHP extensions for this project. The XAMPP `php.ini` is not changed |

What works, what is missing and what to do next: [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).

## Run it on this computer

1. Start MySQL in the XAMPP control panel. The database is named `catchtrace`.
2. Start the API, in `backend`:

   ```powershell
   $env:PHP_INI_SCAN_DIR = "$PWD\..\tools\php-ini"; C:\xampp\php\php.exe artisan serve --port=8000
   ```

3. Start the app, in `frontend`, then open http://localhost:8081:

   ```powershell
   npm run web
   ```

The demo sign-ins are in `backend/database/seeders/DemoSeeder.php`. All demo records are invented.

## Start with an empty system

This deletes every record in the `catchtrace` database. The app then asks for the first Administrator.

```powershell
$env:PHP_INI_SCAN_DIR = "$PWD\..\tools\php-ini"; C:\xampp\php\php.exe artisan migrate:fresh --seed
```

## Production web build

`npm run build:web` in `frontend` writes `dist` and the service worker that keeps the app usable offline.
`npm run serve:web` shows that build at http://localhost:8080. A real server must use https, return `index.html`
for screen addresses, and send `Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Opener-Policy: same-origin`.
