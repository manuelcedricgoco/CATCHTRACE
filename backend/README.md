# CATCHTRACE API

Laravel REST API with a MySQL database.

- Install and deploy: [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md)
- Routes and errors: [docs/API.md](../docs/API.md)
- Tables: [docs/DATA_DICTIONARY.md](../docs/DATA_DICTIONARY.md)
- How it works: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md)
- Tests: [docs/TESTING.md](../docs/TESTING.md)

## Commands

| Command | Purpose |
|---|---|
| `php artisan catchtrace:assess-risk` | Reassesses open batches. The scheduler runs it every hour |
| `php artisan catchtrace:export-training-data` | Writes verified inspections for the risk model |
| `php artisan catchtrace:after-restore` | Run once after restoring a backup |

## Add a field to a record type

1. Add a migration.
2. Add it to the class in `app/Records`: `rules()` and `fields()`.
3. Add it to `frontend/src/core/schema.ts`: `COLUMNS`, and a new entry in `MIGRATIONS`. Never change an old entry.
4. Describe it in `docs/DATA_DICTIONARY.md`. A test checks this.
