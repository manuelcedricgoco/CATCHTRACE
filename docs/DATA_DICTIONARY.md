# Data dictionary

Every table of the central MySQL database. The diagram is in [ERD.md](ERD.md).

`backend/tests/Feature/DocumentationTest.php` fails if a table or column is missing here.

- **Times** are stored in UTC. The app shows Philippine time.
- **Weights** are kilograms with three decimals. **Temperatures** are degrees Celsius.
- **Empty** says whether the column may be empty.

## Shared columns

Every table under Records, Traceability and Monitoring has these columns. They are not repeated below.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `id` | bigint |  | Primary | Server ID. Used inside the database only |
| `uuid` | char(36) |  | Unique | Identifier made by the device that created the record. Used everywhere else |
| `version` | int |  |  | Goes up by one with every change a person makes. Used to detect conflicts |
| `sync_seq` | bigint |  |  | Position in the order of all changes. Devices ask for everything after the last one they have |
| `device_id` | varchar(64) | Yes |  | Device that created the record |
| `created_by` | bigint | Yes | → `users` | Account that created the record |
| `created_at` | timestamp | Yes |  | When the server stored it |
| `updated_at` | timestamp | Yes |  | Latest change |
| `deleted_at` | timestamp | Yes |  | Deletion marker. The row stays, so other devices learn about the deletion |

## Accounts

### `users`

People who can sign in. The database refuses a fourth row.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `id` | bigint |  | Primary | Primary key |
| `uuid` | char(36) |  | Unique | Public identifier |
| `name` | varchar(120) |  |  | Full name |
| `email` | varchar(190) |  | Unique | Sign-in address |
| `password` | varchar(255) |  |  | Bcrypt hash. The password itself is never stored |
| `role` | varchar(30) |  |  | One of: `administrator`, `operator`, `field_inspector` |
| `account_slot` | tinyint |  | Unique | 1, 2 or 3. Unique, and limited by a CHECK, so three rows is the maximum |
| `is_active` | boolean |  |  | A deactivated account cannot sign in but still counts toward the three |
| `last_login_at` | timestamp | Yes |  | Latest sign-in |
| `sync_seq` | bigint |  |  | Position in the order of changes to accounts |
| `created_at` | timestamp | Yes |  | When the account was made |
| `updated_at` | timestamp | Yes |  | Latest change |

## Records

### `operators`

Fishers, cooperatives and companies that land catch.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `name` | varchar(150) |  |  | Name of the person or group |
| `operator_type` | varchar(30) |  |  | One of: `individual`, `cooperative`, `company` |
| `registration_number` | varchar(60) | Yes | Unique | Official registration, if any |
| `contact_number` | varchar(30) | Yes |  | Telephone number, optional |
| `address` | varchar(255) | Yes |  | Barangay and municipality are enough |
| `is_active` | boolean |  |  | Inactive records keep their history but cannot be chosen for new entries |
| `remarks` | text | Yes |  | Free notes |

### `vessels`

Fishing boats. Each belongs to one operator.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `operator_id` | bigint |  | → `operators` | Who operates the boat |
| `name` | varchar(150) |  |  | Boat name |
| `registration_number` | varchar(60) | Yes | Unique | Official registration, if any |
| `vessel_type` | varchar(30) |  |  | One of: `non_motorized`, `motorized`, `commercial` |
| `fishing_gear` | varchar(80) | Yes |  | For example, hook and line |
| `gross_tonnage` | decimal(8,2) | Yes |  | Size in gross tons |
| `is_active` | boolean |  |  | Inactive records keep their history but cannot be chosen for new entries |
| `remarks` | text | Yes |  | Free notes |

### `fish_species`

Species that can be registered.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `common_name` | varchar(120) |  |  | English name |
| `local_name` | varchar(120) | Yes |  | Local name, shown first in the app |
| `scientific_name` | varchar(160) |  | Unique | Identifies the species |
| `description` | text | Yes |  | Free notes |
| `histamine_forming` | boolean |  |  | Whether the species can form histamine, such as tuna and mackerel |
| `ice_shelf_life_days` | decimal(5,1) | Yes |  | Published shelf life on ice. Empty means the system default applies |
| `is_active` | boolean |  |  | Inactive records keep their history but cannot be chosen for new entries |

### `temperature_thresholds`

Reference temperatures that readings are compared with. Set by an Administrator, never by the app.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `species_id` | bigint | Yes | → `fish_species` | Empty for the general reference. A reference for one species is used first |
| `product_condition` | varchar(30) |  |  | One of: `fresh_chilled`, `frozen` |
| `min_celsius` | decimal(5,2) | Yes |  | Lowest accepted temperature, optional |
| `max_celsius` | decimal(5,2) |  |  | Highest accepted temperature. Above it a reading is a warning |
| `critical_celsius` | decimal(5,2) | Yes |  | Above it a reading is critical, optional |
| `source_reference` | varchar(255) |  |  | Published source of the values. Required |
| `is_active` | boolean |  |  | Only active references are used |

### `locations`

Every place on the map.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `name` | varchar(150) |  |  | Name of the place |
| `type` | varchar(30) |  |  | One of: `catch_area`, `landing_site`, `storage`, `delivery_destination` |
| `latitude` | decimal(10,7) |  |  | Degrees, -90 to 90 |
| `longitude` | decimal(10,7) |  |  | Degrees, -180 to 180 |
| `accuracy_m` | decimal(8,2) | Yes |  | GPS accuracy in meters when the place was captured |
| `address` | varchar(255) | Yes |  | Address |
| `is_active` | boolean |  |  | Inactive records keep their history but cannot be chosen for new entries |
| `remarks` | text | Yes |  | Free notes |

### `storage_facilities`

Ice boxes, chillers, cold rooms and freezers. Each has its own location.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `code` | varchar(30) |  | Unique | Short code, such as CR-02 |
| `name` | varchar(150) |  |  | Name |
| `location_id` | bigint |  | Unique, → `locations` | Where it is. One facility per location |
| `storage_type` | varchar(30) |  |  | One of: `ice_box`, `chiller`, `cold_room`, `freezer` |
| `capacity_kg` | decimal(12,3) |  |  | Most it should hold. Storing more needs an Administrator and a reason |
| `is_active` | boolean |  |  | Fish cannot be moved into an inactive facility |
| `remarks` | text | Yes |  | Free notes |

## Traceability

### `catch_batches`

One catch of one species. The QR code holds its `uuid`, which never changes.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `batch_code` | varchar(30) |  | Unique | Readable code, MBO-yymmdd-XXXXX |
| `species_id` | bigint |  | → `fish_species` | Species caught |
| `operator_id` | bigint |  | → `operators` | Who caught it |
| `vessel_id` | bigint | Yes | → `vessels` | Boat used, optional. Must belong to the operator |
| `caught_at` | datetime |  |  | Date and time of the catch |
| `quantity_kg` | decimal(12,3) |  |  | Weight at registration. Current stock comes from `batch_movements` |
| `origin_location_id` | bigint |  | → `locations` | Catch area |
| `landing_location_id` | bigint |  | → `locations` | Planned landing site |
| `product_condition` | varchar(30) |  |  | One of: `fresh_chilled`, `frozen` |
| `status` | varchar(30) |  |  | Worked out from the movements. One of: `registered`, `landed`, `in_storage`, `in_transit`, `partially_delivered`, `delivered` |
| `remarks` | text | Yes |  | Free notes |

### `batch_movements`

The ledger. Every kilogram that enters, moves or leaves is one row. Rows cannot be edited.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `batch_id` | bigint |  | → `catch_batches` | Batch that moved |
| `type` | varchar(30) |  |  | One of: `registration`, `landing`, `storage`, `transfer`, `dispatch`, `delivery`, `return` |
| `source_location_id` | bigint | Yes | → `locations` | Where it left. Empty for registration |
| `destination_location_id` | bigint |  | → `locations` | Where it went |
| `delivery_item_id` | bigint | Yes | → `delivery_items` | Delivery line that caused it, if any |
| `quantity_kg` | decimal(12,3) |  |  | Weight moved |
| `moved_at` | datetime |  |  | When it moved |
| `capacity_override` | boolean |  |  | Whether an Administrator allowed storing above capacity |
| `override_reason` | varchar(255) | Yes |  | Reason given for that |
| `remarks` | text | Yes |  | Free notes |

### `deliveries`

A shipment to one recipient.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `delivery_code` | varchar(30) |  | Unique | Readable code, DLV-yymmdd-XXXXX |
| `recipient_name` | varchar(150) |  |  | Buyer or receiver |
| `recipient_contact` | varchar(30) | Yes |  | Telephone number, optional |
| `destination_location_id` | bigint |  | → `locations` | Where it goes |
| `vehicle` | varchar(80) | Yes |  | Vehicle or plate number |
| `status` | varchar(30) |  |  | One of: `scheduled`, `in_transit`, `delivered`, `returned`, `cancelled` |
| `scheduled_at` | datetime |  |  | Planned departure |
| `dispatched_at` | datetime | Yes |  | Actual departure |
| `delivered_at` | datetime | Yes |  | Arrival |
| `received_by` | varchar(150) | Yes |  | Who accepted it |
| `remarks` | text | Yes |  | Free notes, and the reason if it was cancelled |

### `delivery_items`

The batches inside a delivery.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `delivery_id` | bigint |  | → `deliveries` | Delivery |
| `batch_id` | bigint |  | → `catch_batches` | Batch sent |
| `source_location_id` | bigint |  | → `locations` | Storage facility or landing site it leaves from |
| `quantity_kg` | decimal(12,3) |  |  | Weight sent |
| `delivered_quantity_kg` | decimal(12,3) | Yes |  | Weight accepted. The rest goes back to the source |

### `batch_positions`

**View.** Where each batch is now, added up from `batch_movements`.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `batch_id` | bigint |  |  | Batch |
| `location_id` | bigint | Yes |  | Place |
| `state` | varchar(10) |  |  | One of: `on_hand`, `in_transit`, `delivered` |
| `quantity_kg` | decimal(34,3) | Yes |  | Weight there |

## Monitoring

### `temperature_logs`

Measured temperatures. The reference that applied is copied into the row, so later changes to a reference do not rewrite history.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `batch_id` | bigint | Yes | → `catch_batches` | Batch measured. Required if no facility is given |
| `facility_id` | bigint | Yes | → `storage_facilities` | Facility measured. Required if no batch is given |
| `celsius` | decimal(5,2) |  |  | **Recorded measurement**, exactly as entered |
| `measurement_point` | varchar(30) |  |  | One of: `product_core`, `storage_air`, `transport_air` |
| `method` | varchar(20) |  |  | One of: `manual`, `sensor` |
| `instrument` | varchar(120) | Yes |  | Instrument used. Required for a sensor |
| `measured_at` | datetime |  |  | When it was measured |
| `threshold_id` | bigint | Yes | → `temperature_thresholds` | **Configured reference** that applied |
| `threshold_min` | decimal(5,2) | Yes |  | Copy of its minimum |
| `threshold_max` | decimal(5,2) | Yes |  | Copy of its maximum |
| `threshold_critical` | decimal(5,2) | Yes |  | Copy of its critical limit |
| `evaluation` | varchar(20) |  |  | **System result**. One of: `within`, `warning`, `critical`, `no_reference` |
| `remarks` | text | Yes |  | Free notes |

### `handling_logs`

Work done on a batch.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `batch_id` | bigint |  | → `catch_batches` | Batch handled |
| `activity` | varchar(40) |  |  | One of: `icing`, `re_icing`, `washing`, `sorting`, `gutting`, `packing`, `freezing`, `thawing`, `loading`, `unloading`, `other` |
| `condition` | varchar(30) |  |  | One of: `satisfactory`, `needs_attention` |
| `handled_at` | datetime |  |  | When it was done |
| `location_id` | bigint | Yes | → `locations` | Where, optional |
| `remarks` | text | Yes |  | Required when the condition needs attention |

### `inspections`

Quality checks by a Field Inspector or Administrator.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `batch_id` | bigint | Yes | → `catch_batches` | Batch inspected. Required if no facility is given |
| `facility_id` | bigint | Yes | → `storage_facilities` | Facility inspected. Required if no batch is given |
| `inspected_at` | datetime |  |  | When |
| `grade` | varchar(20) |  |  | One of: `good`, `acceptable`, `poor`, `rejected` |
| `odor` | varchar(20) | Yes |  | One of: `fresh`, `slightly_changed`, `deteriorated`, or empty |
| `eyes` | varchar(20) | Yes |  | Same choices as odor |
| `gills` | varchar(20) | Yes |  | Same choices as odor |
| `texture` | varchar(20) | Yes |  | Same choices as odor |
| `latitude` | decimal(10,7) | Yes |  | Where the inspection was made, optional |
| `longitude` | decimal(10,7) | Yes |  | Where the inspection was made, optional |
| `remarks` | text | Yes |  | Required for poor and rejected |
| `verified_by` | bigint | Yes | → `users` | Administrator who confirmed it |
| `verified_at` | datetime | Yes |  | When it was confirmed. Only verified batch inspections may train a model |

### `attachments`

Photos of inspections and handling. Files are on a private disk, not in the database.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `subject_type` | varchar(30) |  |  | `inspections` or `handling_logs` |
| `subject_id` | bigint |  |  | Row in that table |
| `path` | varchar(255) |  |  | Generated file name on the private disk |
| `mime_type` | varchar(60) |  |  | Type read from the file content |
| `size_bytes` | int |  |  | File size |
| `sha256` | char(64) |  |  | Fingerprint. Makes a repeated upload harmless |
| `captured_at` | datetime |  |  | When the photo was taken |

### `risk_predictions`

Every risk assessment ever made. New ones are added, old ones are kept.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `batch_id` | bigint |  | → `catch_batches` | Batch assessed |
| `engine` | varchar(30) |  |  | One of: `rule_based`, `machine_learning` |
| `model_version` | varchar(60) |  |  | Version of the rules or model |
| `risk_level` | varchar(20) |  |  | One of: `low`, `moderate`, `high` |
| `score` | decimal(5,2) |  |  | 0 to 100 |
| `probability` | decimal(5,4) | Yes |  | Share of the model that agrees. Always empty for rules |
| `data_completeness` | decimal(5,4) |  |  | Share of the time since catch covered by readings, 0 to 1 |
| `factors` | JSON |  |  | JSON list of reasons, with points for rules |
| `inputs` | JSON |  |  | JSON of every value that was used |
| `predicted_at` | datetime |  |  | When it was assessed |

## System

### `settings`

Settings an Administrator can change, and the identifiers of this installation.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `key` | varchar(80) |  | Primary | Name of the setting |
| `value` | JSON |  |  | JSON value |
| `updated_by` | bigint | Yes | → `users` | Who changed it last |
| `created_at` | timestamp | Yes |  | First saved |
| `updated_at` | timestamp | Yes |  | Latest change |

### `audit_logs`

Who did what. The API can read it but has no way to change it.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `id` | bigint |  | Primary | Primary key |
| `user_id` | bigint | Yes | → `users` | Account that did it. Empty for unknown sign-ins |
| `action` | varchar(40) |  |  | For example `created`, `login`, `account_deactivated` |
| `entity` | varchar(40) | Yes |  | Table concerned |
| `record_uuid` | char(36) | Yes |  | Record concerned |
| `summary` | varchar(255) |  |  | Sentence shown in the app |
| `old_values` | JSON | Yes |  | JSON of the changed fields before |
| `new_values` | JSON | Yes |  | JSON of the changed fields after |
| `ip_address` | varchar(45) | Yes |  | Address of the request |
| `device_id` | varchar(64) | Yes |  | Device that sent it |
| `created_at` | timestamp |  |  | When |

### `sync_operations`

Every change received from a device, with the answer given. Makes sending twice harmless.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `id` | bigint |  | Primary | Primary key |
| `op_id` | char(36) |  | Unique | Identifier made by the device. Unique |
| `user_id` | bigint |  | → `users` | Account that made the change |
| `device_id` | varchar(64) |  |  | Device |
| `entity` | varchar(40) |  |  | Record type |
| `action` | varchar(30) |  |  | `create`, `update`, `delete`, `dispatch`, `deliver` or `cancel` |
| `record_uuid` | char(36) |  |  | Record concerned |
| `status` | varchar(20) |  |  | One of: `applied`, `conflict`, `rejected` |
| `result` | JSON |  |  | JSON answer, returned again if the device repeats the request |
| `client_created_at` | timestamp | Yes |  | When it was entered on the device |
| `created_at` | timestamp | Yes |  | When it arrived |
| `updated_at` | timestamp | Yes |  | Latest change |

### `sync_conflicts`

Changes that collided, with both versions kept.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `id` | bigint |  | Primary | Primary key |
| `uuid` | char(36) |  | Unique | Public identifier |
| `op_id` | char(36) |  | Unique | Change that collided |
| `user_id` | bigint |  | → `users` | Whose change it was |
| `device_id` | varchar(64) |  |  | Device |
| `entity` | varchar(40) |  |  | Record type |
| `action` | varchar(30) |  |  | What the device wanted to do |
| `record_uuid` | char(36) |  |  | Record concerned |
| `base_version` | int | Yes |  | Version the device had seen |
| `server_version` | int |  |  | Version the server had |
| `client_payload` | JSON |  |  | JSON of the device's version |
| `server_snapshot` | JSON |  |  | JSON of the server's version |
| `status` | varchar(20) |  |  | One of: `open`, `kept_server`, `kept_client` |
| `resolved_by` | bigint | Yes | → `users` | Who decided |
| `resolved_at` | timestamp | Yes |  | When |
| `created_at` | timestamp | Yes |  | When it was found |
| `updated_at` | timestamp | Yes |  | Latest change |

### `sync_logs`

One row per exchange with a device.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `id` | bigint |  | Primary | Primary key |
| `user_id` | bigint |  | → `users` | Account |
| `device_id` | varchar(64) |  |  | Device |
| `direction` | varchar(10) |  |  | `push` or `pull` |
| `received` | int |  |  | Changes received |
| `applied` | int |  |  | Changes applied |
| `duplicates` | int |  |  | Changes that were already applied |
| `conflicts` | int |  |  | Changes that collided |
| `rejected` | int |  |  | Changes refused |
| `sent` | int |  |  | Records sent to the device |
| `created_at` | timestamp |  |  | When |

### `sync_sequences`

Counters that give every change a place in one order. Locking a row makes writers wait for each other.

| Column | Type | Empty | Key | Meaning |
|---|---|---|---|---|
| `name` | varchar(40) |  | Primary | `records` or `accounts` |
| `value` | bigint |  |  | Last number given out |

## Rules the database enforces itself

These hold even if a program other than the API writes to the database.

| Table | Rule |
|---|---|
| `users` | `account_slot` is 1, 2 or 3 and unique, so there are never more than three accounts |
| `catch_batches`, `batch_movements`, `delivery_items` | Quantities are above zero |
| `delivery_items` | The accepted quantity is between zero and the quantity sent |
| `locations` | Latitude and longitude are in range |
| `storage_facilities` | Capacity is above zero |
| `temperature_logs`, `inspections` | A batch or a facility is given |

## Laravel's own tables

`personal_access_tokens` holds signed-in devices, as hashes. `migrations`, `cache`, `cache_locks`, `jobs`, `job_batches` and `failed_jobs` belong to the framework.

## Local database on each device

The app keeps the same record tables in SQLite. The schema is in `frontend/src/core/schema.ts`. It differs on purpose:

- Records point to each other by `uuid`, because server IDs do not exist yet offline. `local_id` is the local key and `server_id` is filled in after the first sync.
- Times are ISO 8601 text in UTC, booleans are 0 or 1, and JSON is text.
- Every record has `sync_status` (`synced`, `pending`, `failed` or `conflict`) and `sync_error`.
- `accounts` holds only the name, role and state of each account, never an email or password.

| Table | Purpose |
|---|---|
| `outbox` | Changes waiting to be sent, oldest first. Each has its own `op_id`, the version it was based on, and how to undo it |
| `sync_history` | The last 200 synchronizations, with their results |
| `meta` | Device ID, server address, who is signed in, and position of the last download. Never a password or token |
