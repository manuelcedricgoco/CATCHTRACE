# API reference

Base address: `https://your-server/api/v1`, or `http://127.0.0.1:8000/api/v1` on a development computer. Every answer is JSON,
except photos and exported reports.

`backend/tests/Feature/DocumentationTest.php` fails if a route or error code is missing here.

## Signing in

| Client | How the session is kept |
|---|---|
| Android app | `POST auth/login` returns a `token`. Send it as `Authorization: Bearer <token>`. The app keeps it in the Android Keystore |
| Web app | Send the header `X-CatchTrace-Client: web` with every request. The token arrives only as an HttpOnly, SameSite=Strict cookie that scripts cannot read |

Sessions last 14 days (`SANCTUM_EXPIRATION`). They end early when the account is deactivated or its password changes.

### Common headers

| Header | Purpose |
|---|---|
| `Accept: application/json` | Recommended |
| `X-CatchTrace-Client: web` | Required for the browser cookie. Other websites cannot add it without permission from `FRONTEND_URLS` |
| `X-Device-Id` | Optional. Stored with the records and in the audit log |

### Limits

240 requests per minute for each account. Sign-in and setup allow 5 per minute for each email and address, and 20 per minute for each address.
Above that the answer is `429` with `Retry-After`.

## Roles

| Role | In short |
|---|---|
| `administrator` | Everything |
| `operator` | Operators, vessels, batches, movements, deliveries, temperatures, handling, locations and reports |
| `field_inspector` | Inspections, temperatures and handling. Can add a location. Reads the rest except reports |

The server checks the role for every action. Without permission the answer is `403`.

## Routes

"All" means any signed-in, active account. "Staff" means Administrator and Operator.

### Service and session

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `health` | Anyone | `{"status": "ok"}` |
| GET | `auth/status` | Anyone | `setup_required` and `installation_id`. A new `installation_id` tells devices to start over |
| POST | `auth/setup` | Anyone, once | Creates the first Administrator: `name`, `email`, `password`. Closed as soon as an account exists |
| POST | `auth/login` | Anyone | `email`, `password`, `device_name` (optional) |
| GET | `auth/me` | All | The signed-in account |
| POST | `auth/logout` | All | Ends this session |
| PUT | `auth/password` | All | `current_password`, `password`. Signs out the other devices |

Passwords need at least 10 characters, with letters and numbers.

### Accounts

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `accounts` | Administrator | `data` and `limit` (always 3) |
| POST | `accounts` | Administrator | `name`, `email`, `password`, `role`. A fourth account gives `409 account_limit_reached` |
| PATCH | `accounts/{account}` | Administrator | Any of the same fields. A new password signs out that person's devices |
| PUT | `accounts/{account}/active` | Administrator | `is_active`. Deactivating signs the person out and keeps their history. The place stays taken |

### Records

The same routes serve all 15 record types. `{entity}` is the table name.

| Method | Path | Purpose |
|---|---|---|
| GET | `{entity}` | List. `search`, `sort`, `direction` (`asc`, `desc`), `per_page` (1 to 100), `page`, and any reference such as `batch_uuid`. Also `status`, `type`, `is_active`, `evaluation`, `grade` or `risk_level` where the record has it |
| POST | `{entity}` | Create. Send your own `uuid` to make a repeated request detectable |
| GET | `{entity}/{uuid}` | One record |
| PUT, PATCH | `{entity}/{uuid}` | Change. Send `base_version` to be warned with `409 version_conflict` if someone else changed it |
| DELETE | `{entity}/{uuid}` | Mark as deleted. Refused with `in_use` when other records need it |

Everyone may read every type. A Field Inspector does not receive the contact number and address of operators. Who may write:

| `{entity}` | Create | Change | Delete |
|---|---|---|---|
| `operators`, `vessels`, `catch_batches` | Staff | Staff | Administrator |
| `fish_species`, `temperature_thresholds`, `storage_facilities` | Administrator | Administrator | Administrator |
| `locations` | All | Staff | Administrator |
| `batch_movements` | Staff | Never | Never |
| `deliveries` | Staff | Staff, while scheduled | Never, cancel it instead |
| `temperature_logs`, `handling_logs` | All | Never | Administrator |
| `inspections` | Administrator, Field Inspector | Never | Administrator |
| `delivery_items`, `attachments`, `risk_predictions` | Made by other routes | Never | Never |

Field names and their meaning are in [DATA_DICTIONARY.md](DATA_DICTIONARY.md). The API uses UUIDs where the database uses keys:
`operator_id` in the database is `operator_uuid` here. Send times with an offset, or in UTC. Answers are always in UTC.

Example, registering a batch:

```http
POST /api/v1/catch_batches
Authorization: Bearer <token>
Content-Type: application/json

{
  "species_uuid": "…", "operator_uuid": "…", "vessel_uuid": null,
  "caught_at": "2026-12-27T04:30:00+08:00", "quantity_kg": 85.5,
  "origin_location_uuid": "…", "landing_location_uuid": "…",
  "product_condition": "fresh_chilled"
}
```

The server adds the batch code and the opening movement. If the operator, species, time and weight match an existing batch, the answer is
`possible_duplicate`. Send `"confirm_duplicate": true` to register it anyway.

A movement to storage above capacity gives `capacity_exceeded`. An Administrator can send `"capacity_override": true` with an `override_reason`.

### Steps on a record

| Method | Path | Who | Body |
|---|---|---|---|
| POST | `deliveries/{uuid}/dispatch` | Staff | `dispatched_at` |
| POST | `deliveries/{uuid}/deliver` | Staff | `delivered_at`, `received_by`, and `items` with `uuid` and `delivered_quantity_kg`. What was not accepted returns to its source |
| POST | `deliveries/{uuid}/cancel` | Staff | `cancelled_at`, `reason`. On the road, everything returns and the status becomes `returned` |
| POST | `inspections/{uuid}/verify` | Administrator | `verified`, true or false. Batch inspections only |
| GET | `catch_batches/{batch}/trace` | All | The batch, where it is, and its movements, readings, handling, inspections and assessments |
| POST | `catch_batches/{batch}/risk` | All | Assesses the batch now and returns the result |

### Photos

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `attachments` | All | Form data: `uuid`, `subject_type` (`inspections` or `handling_logs`), `subject_uuid`, `captured_at`, `file`. JPG, PNG or WebP, up to 8 MB |
| GET | `attachments/{attachment}/file` | All | The picture |

Uploading the same photo with the same `uuid` again returns the stored one. The type is read from the file content, not its name.

### Synchronization

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `sync/push` | All | Sends up to 50 changes |
| GET | `sync/pull` | All | `cursor`, `device_id`, `limit` (up to 1000). Returns `records`, `cursor`, `has_more`, `server_time` |
| GET | `sync/logs` | All | Exchanges with the server. Only an Administrator sees those of other accounts |
| GET | `sync/conflicts` | All | Conflicts with both versions. Only an Administrator sees those of other accounts |
| POST | `sync/conflicts/{uuid}/resolve` | Owner or Administrator | `keep`: `server` or `client` |

```json
POST /api/v1/sync/push
{
  "device_id": "3f0c…",
  "operations": [{
    "op_id": "b7e2…", "entity": "operators", "action": "update",
    "uuid": "91aa…", "base_version": 3,
    "payload": { "name": "…" }, "created_at": "2026-12-27T01:10:00Z"
  }]
}
```

Each change gets its own answer in `results`:

| `status` | Meaning | What the device does |
|---|---|---|
| `applied` | Stored | Removes it from the queue |
| `duplicate` | Was already stored by an earlier request | Removes it from the queue |
| `conflict` | The record changed meanwhile. Both versions are kept | Asks the user |
| `rejected` | Not allowed or not valid. `code` and `message` say why | Shows it to the user |
| `error` | Unexpected problem. Nothing was stored | Tries again with the same `op_id` |

How this works end to end is in [ARCHITECTURE.md](ARCHITECTURE.md#synchronization).

### Risk, reports and administration

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `risk/status` | All | Method in use, and whether a trained model is available |
| GET | `reports` | All | Reports this role may open |
| GET | `reports/{report}` | Staff | `from` and `to` (required, `YYYY-MM-DD`), `search`, `species`, `operator`, `facility` |
| GET | `reports/{report}/export` | Staff | The same, plus `format`: `pdf` or `xlsx` |
| GET | `settings` | Administrator | All settings |
| PUT | `settings` | Administrator | Any of the settings below |
| GET | `audit-logs` | Administrator | `search`, `action`, `per_page`, `page` |

Reports: `catch-volume`, `species-distribution`, `operator-activity`, `batch-movements`, `storage-utilization`, `temperature-monitoring`,
`inspections`, `distribution`, `risk-monitoring`, and `synchronization` (Administrator only).

| Setting | Default | Allowed |
|---|---|---|
| `organization_name`, `organization_address` | CATCHTRACE, Mamburao | Text shown on reports |
| `risk_engine` | `rule_based` | `machine_learning` only while an approved model is running |
| `risk_moderate_from`, `risk_high_from` | 30, 60 | 5 to 90 and 10 to 100. High must start above moderate |
| `default_ice_shelf_life_days` | 6 | 1 to 40 |
| `reading_valid_hours` | 6 | 1 to 48 |

## Errors

```json
{ "message": "Only 40 kg of MBO-261227-7K3QF is available at CR-02.", "code": "insufficient_quantity",
  "details": { "available_kg": 40, "requested_kg": 55 } }
```

| HTTP | Meaning |
|---|---|
| 401 | Not signed in, or the session ended |
| 403 | Not allowed for this role, or the account is deactivated (`account_inactive`) |
| 404 | No such record or address |
| 409 | Collides with something that exists |
| 422 | Not valid. `errors` lists messages for each field, or `code` names the rule below |
| 429 | Too many requests |
| 500 | Unexpected problem. Details are only in the server log |

| `code` | Rule |
|---|---|
| `account_limit_reached` | Three accounts exist, deactivated ones included |
| `already_set_up` | The first Administrator exists |
| `own_account` | You cannot deactivate yourself |
| `last_administrator` | One active Administrator must remain |
| `possible_duplicate` | A batch with the same operator, species, time and weight exists |
| `batch_locked` | Catch time, weight and places cannot change after the batch moved |
| `in_use` | Other records need it. Set it to inactive instead |
| `invalid_transition` | This type of movement does not go between these places |
| `insufficient_quantity` | More than what is there and not reserved |
| `before_arrival` | Earlier than the batch arrived at that place |
| `before_dispatch` | Earlier than the delivery left |
| `facility_unavailable` | No active storage facility at that place |
| `capacity_exceeded` | Above the capacity of the facility |
| `capacity_below_load` | New capacity is below what is stored |
| `facility_not_empty` | Fish must be moved out first |
| `invalid_delivery_status` | The delivery is not at the right stage for this step |
| `invalid_delivered_quantity` | More accepted than was sent |
| `nothing_delivered` | Nothing accepted. Record a return instead |
| `not_a_batch_inspection` | Only batch inspections can be verified |
| `not_found` | The record is not on the server |
| `deleted_on_server` | The record was deleted meanwhile |
| `version_conflict` | Someone else changed the record |
| `already_resolved` | The conflict was already decided |
| `account_inactive` | The account is deactivated |
| `validation_failed`, `forbidden`, `server_error` | Used inside `sync/push` results instead of an HTTP status |
