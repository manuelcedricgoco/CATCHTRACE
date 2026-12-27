# CATCHTRACE

Offline-first fisheries catch traceability and cold-chain risk monitoring for Mamburao, Occidental Mindoro.

| Folder | What it is |
|---|---|
| `backend/` | Laravel REST API and MySQL migrations |
| `frontend/` | Expo app for Android and the web, with a local SQLite database |
| `ml/` | Python training and prediction service for the Random Forest candidate |
| `tools/php-ini/` | Extra PHP extensions for this project. The XAMPP `php.ini` is not changed |

![Dashboard with practice records](docs/images/dashboard.png)

## Documents

| For | Read |
|---|---|
| People who use the app | [User manual](docs/USER_MANUAL.md) |
| Installing it on a computer, server or phone | [Installation and deployment](docs/DEPLOYMENT.md) |
| How it works, and why | [System architecture](docs/ARCHITECTURE.md) |
| Database | [Diagram](docs/ERD.md), [data dictionary](docs/DATA_DICTIONARY.md) |
| Programs that talk to the server | [API reference](docs/API.md) |
| Checking that it works | [Testing](docs/TESTING.md) |
| Prediction model | [ml/README.md](ml/README.md) |
| What works, what is missing and what is next | [Development status](DEVELOPMENT_STATUS.md) |

## Run it on this computer

The first time, follow [Development computer](docs/DEPLOYMENT.md#development-computer). After that:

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
