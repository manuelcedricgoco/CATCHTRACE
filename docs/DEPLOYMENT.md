# Installation and deployment

- [Development computer](#development-computer)
- [Production server](#production-server)
- [Web app](#web-app)
- [Android app](#android-app)
- [Backups](#backups)
- [Updating](#updating)
- [Problems](#problems)

## Development computer

Tested on Windows 11. You need:

| Program | Tested version |
|---|---|
| XAMPP, with PHP and MySQL (MariaDB) | PHP 8.5, MariaDB 10.11 |
| Composer | 2 |
| Node.js | 26 |
| Python, only for the risk model | 3.15 |

1. Start MySQL in the XAMPP control panel.
2. Create the database:

   ```powershell
   C:\xampp\mysql\bin\mysql.exe -u root -e "CREATE DATABASE catchtrace CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
   ```

3. Prepare the API. Run these in `backend`. The first line turns on the PHP extensions this project needs, for this window only:

   ```powershell
   $env:PHP_INI_SCAN_DIR = "$PWD\..\tools\php-ini"
   ```

   ```powershell
   composer install
   ```

   ```powershell
   Copy-Item .env.example .env
   ```

   ```powershell
   C:\xampp\php\php.exe artisan key:generate
   ```

   ```powershell
   C:\xampp\php\php.exe artisan migrate --seed
   ```

   `--seed` adds the starting species and temperature references. For invented practice records, run this too. It works only on a database
   without accounts:

   ```powershell
   C:\xampp\php\php.exe artisan db:seed --class=DemoSeeder
   ```

4. Start the API and leave the window open:

   ```powershell
   C:\xampp\php\php.exe artisan serve --port=8000
   ```

5. Start the app in a second window, in `frontend`, and open http://localhost:8081:

   ```powershell
   npm install
   ```

   ```powershell
   npm run web
   ```

Without demo records, the first screen asks you to create the Administrator.

## Production server

You need a Linux or Windows server with PHP 8.3 or later (extensions `pdo_mysql`, `mbstring`, `gd`, `intl`, `zip`), MySQL 8.0.16 or MariaDB 10.6 or later, a
domain name and an https certificate. CATCHTRACE has been tested on a development computer only, so try the steps on a test server first.

1. Create a database, and a database user that may use only that database. Do not use `root`.
2. Copy `backend/` to the server and run `composer install --no-dev --optimize-autoloader`.
3. Copy `.env.example` to `.env`, run `php artisan key:generate`, and set:

   | Setting | Value |
   |---|---|
   | `APP_ENV` | `production` |
   | `APP_DEBUG` | `false` |
   | `APP_URL` | Address of the API, for example `https://api.example.ph` |
   | `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` | The new database and user |
   | `FRONTEND_URLS` | Address of the web app, for example `https://app.example.ph` |
   | `SESSION_COOKIE_SECURE` | `true` |

4. Run `php artisan migrate --seed --force`. Never run `DemoSeeder` here.
5. Point the web server to `backend/public`, never to `backend` itself. Give PHP write access to `storage` and `bootstrap/cache`.
6. Set `upload_max_filesize` and `post_max_size` to at least 10 MB for photos.
7. Run `php artisan config:cache` and `php artisan route:cache`.
8. Run the scheduler every minute. It reassesses risk hourly and removes expired sessions:

   ```
   * * * * * cd /var/www/catchtrace/backend && php artisan schedule:run >> /dev/null 2>&1
   ```

9. Open the web app and create the Administrator at once. Until then, anyone who finds the address can do it.

The API and the web app must share one main domain, such as `api.example.ph` and `app.example.ph`. Browsers do not send the sign-in cookie
between different domains.

If a proxy such as Cloudflare stands in front of the server, enter its addresses in `TRUSTED_PROXIES`. Otherwise all visitors share one address, and
one person's failed sign-ins block everyone.

### Risk model service

Only needed once a model has been approved. See [ml/README.md](../ml/README.md). Keep it on the same server and do not open its port.

## Web app

Build it in `frontend` with the address of the API:

```powershell
$env:EXPO_PUBLIC_API_URL = "https://api.example.ph/api/v1"; npm run build:web
```

Upload the folder `dist`. The web server has to:

- use https,
- return `index.html` for addresses that are not files, such as `/batches`,
- send the headers `Cross-Origin-Embedder-Policy: credentialless` and `Cross-Origin-Opener-Policy: same-origin`. Without them the
  local database does not open,
- send `Cache-Control: no-cache` for `index.html` and `sw.js`.

For Nginx:

```nginx
server {
    listen 443 ssl;
    server_name app.example.ph;
    root /var/www/catchtrace/web;

    add_header Cross-Origin-Embedder-Policy credentialless always;
    add_header Cross-Origin-Opener-Policy same-origin always;
    add_header X-Content-Type-Options nosniff always;
    add_header Cache-Control no-cache always;

    location / { try_files $uri /index.html; }
}
```

After an update, people get the new version when they close all CATCHTRACE tabs and open it again.

## Android app

The app is built by Expo's build service, which needs a free Expo account. Run these in `frontend`.

1. Sign in:

   ```powershell
   npx eas-cli@latest login
   ```

2. For testing, build an APK that can be installed directly. It also accepts a server on your own network without https:

   ```powershell
   npx eas-cli@latest build --platform android --profile preview
   ```

3. For real use, set the API address first, then build:

   ```powershell
   npx eas-cli@latest env:set --name EXPO_PUBLIC_API_URL --value https://api.example.ph/api/v1 --environment production --visibility plaintext
   ```

   ```powershell
   npx eas-cli@latest build --platform android --profile production
   ```

Keep the signing key that Expo creates. Without it, installed apps cannot be updated.

The app is linked to the Expo project `@manuelgoco/catchtrace`. To build with another account, remove `owner` and `extra` from `app.json` and
run `npx eas-cli@latest init`.

### Test a phone against your own computer

The phone and the computer must be on the same Wi-Fi.

1. Start MySQL in the XAMPP control panel.
2. Let other devices on your network reach port 8000. Windows asks for permission:

   ```powershell
   Start-Process powershell -Verb RunAs -ArgumentList '-Command','New-NetFirewallRule -DisplayName CATCHTRACE-test -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -RemoteAddress LocalSubnet'
   ```

3. Start the API in `backend`, open to the network. If Windows asks about PHP, choose to allow it, because a refusal blocks the phone:

   ```powershell
   $env:PHP_INI_SCAN_DIR = "$PWD\..\tools\php-ini"; C:\xampp\php\php.exe artisan serve --host=0.0.0.0 --port=8000
   ```

4. Find the computer's address. It is the IPv4 address of your Wi-Fi:

   ```powershell
   ipconfig
   ```

5. On the phone, open `http://192.168.1.10:8000/api/v1/auth/status` in the browser, with your own address. A short line of text means it works.
6. In the app, tap **Server address** and enter `192.168.1.10:8000`, again with your own address. Then sign in.

Do this only on a network you trust, because the connection is not encrypted. When you are done, stop the API and close the port:

```powershell
Start-Process powershell -Verb RunAs -ArgumentList '-Command','Remove-NetFirewallRule -DisplayName CATCHTRACE-test'
```

## Backups

Back up two things together, every day, and keep copies on another machine:

- the database, for example `mysqldump --single-transaction catchtrace > catchtrace.sql`,
- the photos in `backend/storage/app/private/attachments`.

Keep a copy of `.env` in a safe place too.

After restoring a backup, always run:

```
php artisan catchtrace:after-restore
```

Everyone has to sign in again, and their devices reload all records. Without this step, devices would miss changes.
Practice a restore before you need one.

## Updating

1. Back up.
2. Run `php artisan down`. Devices keep working offline.
3. Replace the files, run `composer install --no-dev --optimize-autoloader` and `php artisan migrate --force`.
4. Run `php artisan config:cache`, `php artisan route:cache` and `php artisan up`.
5. Upload the new web build. Update the server before the apps.

## Problems

| What you see | Reason |
|---|---|
| "This browser cannot keep offline data here" | The page is not on https or localhost, or it is a private window |
| The web app stays on "Server not reached" | The address of the web app is missing in `FRONTEND_URLS`, or the API is not running |
| Sign-in works, but the next request asks again | `SESSION_COOKIE_SECURE=true` without https, or two different main domains |
| "CATCHTRACE is already open in another tab" | Only one tab can use the local database |
| Excel export or photos fail | A PHP extension (`zip`, `gd`) is missing. In development, set `PHP_INI_SCAN_DIR` as shown above |
| Android cannot reach an `http://` address | Only the `preview` build allows that |
| Risk never changes over time | The scheduler is not running |
