# Entity relationship diagram

The central MySQL database. Every column is described in [DATA_DICTIONARY.md](DATA_DICTIONARY.md).

## Records and traceability

```mermaid
erDiagram
    OPERATORS ||--o{ VESSELS : operates
    OPERATORS ||--o{ CATCH_BATCHES : catches
    VESSELS |o--o{ CATCH_BATCHES : "used for"
    FISH_SPECIES ||--o{ CATCH_BATCHES : "is species of"
    LOCATIONS ||--o{ CATCH_BATCHES : "caught at, landed at"
    LOCATIONS ||--o| STORAGE_FACILITIES : "is place of"
    CATCH_BATCHES ||--|{ BATCH_MOVEMENTS : "moves through"
    LOCATIONS ||--o{ BATCH_MOVEMENTS : "from, to"
    LOCATIONS ||--o{ DELIVERIES : "is destination of"
    DELIVERIES ||--|{ DELIVERY_ITEMS : contains
    CATCH_BATCHES ||--o{ DELIVERY_ITEMS : "is sent in"
    LOCATIONS ||--o{ DELIVERY_ITEMS : "leaves from"
    DELIVERY_ITEMS |o--o{ BATCH_MOVEMENTS : causes

    OPERATORS {
        bigint id PK
        char uuid UK
        varchar name
        varchar operator_type
        varchar registration_number UK
    }
    VESSELS {
        bigint id PK
        char uuid UK
        bigint operator_id FK
        varchar name
        varchar vessel_type
    }
    FISH_SPECIES {
        bigint id PK
        char uuid UK
        varchar common_name
        varchar scientific_name UK
        boolean histamine_forming
        decimal ice_shelf_life_days
    }
    LOCATIONS {
        bigint id PK
        char uuid UK
        varchar name
        varchar type
        decimal latitude
        decimal longitude
    }
    STORAGE_FACILITIES {
        bigint id PK
        char uuid UK
        bigint location_id FK, UK
        varchar code UK
        varchar storage_type
        decimal capacity_kg
    }
    CATCH_BATCHES {
        bigint id PK
        char uuid UK "in the QR code"
        varchar batch_code UK
        bigint species_id FK
        bigint operator_id FK
        bigint vessel_id FK
        bigint origin_location_id FK
        bigint landing_location_id FK
        datetime caught_at
        decimal quantity_kg
        varchar status
    }
    BATCH_MOVEMENTS {
        bigint id PK
        char uuid UK
        bigint batch_id FK
        varchar type
        bigint source_location_id FK
        bigint destination_location_id FK
        bigint delivery_item_id FK
        decimal quantity_kg
        datetime moved_at
    }
    DELIVERIES {
        bigint id PK
        char uuid UK
        varchar delivery_code UK
        bigint destination_location_id FK
        varchar recipient_name
        varchar status
    }
    DELIVERY_ITEMS {
        bigint id PK
        char uuid UK
        bigint delivery_id FK
        bigint batch_id FK
        bigint source_location_id FK
        decimal quantity_kg
        decimal delivered_quantity_kg
    }
```

## Monitoring

```mermaid
erDiagram
    CATCH_BATCHES |o--o{ TEMPERATURE_LOGS : "is measured in"
    STORAGE_FACILITIES |o--o{ TEMPERATURE_LOGS : "is measured in"
    TEMPERATURE_THRESHOLDS |o--o{ TEMPERATURE_LOGS : "is compared in"
    FISH_SPECIES |o--o{ TEMPERATURE_THRESHOLDS : "has reference"
    CATCH_BATCHES ||--o{ HANDLING_LOGS : "is handled in"
    LOCATIONS |o--o{ HANDLING_LOGS : "is place of"
    CATCH_BATCHES |o--o{ INSPECTIONS : "is inspected in"
    STORAGE_FACILITIES |o--o{ INSPECTIONS : "is inspected in"
    INSPECTIONS |o--o{ ATTACHMENTS : "has photos"
    HANDLING_LOGS |o--o{ ATTACHMENTS : "has photos"
    CATCH_BATCHES ||--o{ RISK_PREDICTIONS : "is assessed in"

    TEMPERATURE_THRESHOLDS {
        bigint id PK
        char uuid UK
        bigint species_id FK "empty = general"
        varchar product_condition
        decimal max_celsius
        decimal critical_celsius
        varchar source_reference
    }
    TEMPERATURE_LOGS {
        bigint id PK
        char uuid UK
        bigint batch_id FK
        bigint facility_id FK
        bigint threshold_id FK
        decimal celsius
        varchar method
        varchar evaluation
        datetime measured_at
    }
    HANDLING_LOGS {
        bigint id PK
        char uuid UK
        bigint batch_id FK
        bigint location_id FK
        varchar activity
        varchar condition
    }
    INSPECTIONS {
        bigint id PK
        char uuid UK
        bigint batch_id FK
        bigint facility_id FK
        varchar grade
        bigint verified_by FK
        datetime verified_at
    }
    ATTACHMENTS {
        bigint id PK
        char uuid UK
        varchar subject_type
        bigint subject_id
        varchar path
        char sha256
    }
    RISK_PREDICTIONS {
        bigint id PK
        char uuid UK
        bigint batch_id FK
        varchar engine
        varchar model_version
        varchar risk_level
        json factors
    }
```

`ATTACHMENTS` points to an inspection or a handling record through `subject_type` and `subject_id`. That link has no foreign key,
because it can lead to two tables. The API checks that the record exists.

## Accounts, audit and synchronization

```mermaid
erDiagram
    USERS |o--o{ AUDIT_LOGS : "is recorded in"
    USERS ||--o{ SYNC_OPERATIONS : sends
    USERS ||--o{ SYNC_CONFLICTS : "has"
    USERS ||--o{ SYNC_LOGS : "has"
    USERS |o--o{ SETTINGS : changes
    SYNC_OPERATIONS ||--o| SYNC_CONFLICTS : "may cause"

    USERS {
        bigint id PK
        char uuid UK
        varchar email UK
        varchar password "bcrypt hash"
        varchar role
        tinyint account_slot UK "1 to 3"
        boolean is_active
    }
    AUDIT_LOGS {
        bigint id PK
        bigint user_id FK
        varchar action
        varchar entity
        char record_uuid
        json old_values
        json new_values
    }
    SYNC_OPERATIONS {
        bigint id PK
        char op_id UK
        bigint user_id FK
        varchar entity
        varchar action
        varchar status
        json result
    }
    SYNC_CONFLICTS {
        bigint id PK
        char uuid UK
        char op_id UK
        bigint user_id FK
        json client_payload
        json server_snapshot
        varchar status
    }
    SYNC_LOGS {
        bigint id PK
        bigint user_id FK
        varchar device_id
        varchar direction
    }
    SETTINGS {
        varchar key PK
        json value
        bigint updated_by FK
    }
```

`SYNC_CONFLICTS.op_id` holds the same value as `SYNC_OPERATIONS.op_id`, without a foreign key.

Not drawn: every record table also has `created_by`, which points to `USERS`. The view `batch_positions` and the counter table
`sync_sequences` have no relations of their own.
