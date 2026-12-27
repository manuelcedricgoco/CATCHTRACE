# System architecture

CATCHTRACE records fish from the moment it is caught until a buyer accepts it. People work at sea, on beaches and in cold rooms, so
every screen works without a connection. The server is where the records of all devices meet.

```mermaid
flowchart LR
    subgraph Device["Phone, tablet or browser"]
        UI["Screens<br/>React Native, Expo Router"]
        Rules["Rules and records<br/>TypeScript"]
        Local[("SQLite<br/>records and queue")]
        UI --> Rules --> Local
        Engine["Sync engine"] <--> Local
    end
    subgraph Server
        API["Laravel REST API<br/>sign-in, roles, rules"]
        DB[("MySQL")]
        Files["Private photo storage"]
        ML["Risk model service<br/>Python, optional"]
        API <--> DB
        API --> Files
        API -. "this computer only" .-> ML
    end
    Engine <-- "HTTPS" --> API
    UI -. "map pictures" .-> OSM["OpenStreetMap"]
```

## Parts

| Folder | Holds |
|---|---|
| `frontend/src/app` | One file per screen |
| `frontend/src/features` | Parts of screens: forms, map, scanner, charts |
| `frontend/src/ui` | Buttons, fields, tables, dialogs. The look of the app is defined here once |
| `frontend/src/core` | Records, rules, local database and sync. No screens, so it is tested without a device |
| `frontend/src/platform` | The few things that differ between Android and browsers |
| `backend/app/Records` | One class per record type: fields, validation, roles, links. The REST routes and the sync both use it |
| `backend/app/Services` | Rules across records: stock, movements, deliveries, accounts, sync, risk, reports |
| `ml/risk_model` | Training, evaluation and prediction |

## Decisions that shape the rest

- **The movement ledger is the only source for stock.** Each movement is a row that is never edited. Where a batch is, and how much of it, is
  added up from them (`batch_positions`). Quantities cannot drift apart, and a partial transfer is just another row.
- **UUIDs are made on the device.** A batch registered offline has its final identity, and its QR code, at once.
- **A record type is described once.** A rule added to a class in `app/Records` applies to direct requests and to synchronized changes.
- **Writes happen one at a time.** `WriteGate` locks one counter row for each change. That makes stock, capacity and the order of changes
  safe under simultaneous use. For three accounts the cost is not noticeable.

## Synchronization

```mermaid
sequenceDiagram
    participant S as Screen
    participant L as SQLite on the device
    participant E as Sync engine
    participant A as API
    S->>L: Save record and queue entry together
    S-->>S: Shown at once, "Waiting to sync"
    E->>A: push (changes, each with an op_id)
    A-->>E: applied, duplicate, conflict or rejected
    E->>L: Update state, remove from queue
    E->>A: Upload waiting photos
    E->>A: pull (cursor)
    A-->>E: Everything changed since then
    E->>L: Store, unless a local change is still waiting
```

**Nothing is entered twice.** Every change has an `op_id` made by the device. The server stores it in the same transaction as the change. If
the answer gets lost, the device sends the same `op_id` again and receives the first answer.

**Nothing is lost.** The record and its queue entry are saved in one local transaction. A change leaves the queue only after the server has
answered for it. Closing the app or losing the connection halfway puts it back in line.

**Being online is proven, not assumed.** The network state of the device only decides when to try. A sync counts as done when the server
answered every step. Failed attempts repeat after 5, 15, 30, 60, 120 and then every 300 seconds. While all is well it runs every minute.

**Everything that changed is found.** Each change on the server gets the next number of one counter (`sync_seq`). A device asks for
everything after the last number it has, so clocks do not matter.

### Conflicts

A change carries the version it was based on. If the server has a newer version, nothing is overwritten:

1. The server's version stays in force. Both versions are stored.
2. The device shows "Conflict", and the person compares them side by side.
3. They keep one version. The choice is written to the audit log.

Movements, temperatures, handling records and inspections cannot be edited, so they never collide. If a movement is refused, for example
because someone else already moved the fish, the device takes it out of its own stock and shows the reason. Later changes that depend on it wait.

### States shown to the user

| Shown | Meaning |
|---|---|
| Synchronized | Everything is on the server |
| Synchronizing | Exchange in progress |
| … waiting to sync | Saved on the device, not sent yet |
| Offline | No connection. Work continues |
| Server not reached | Connected, but the server does not answer |
| … not accepted | The server refused a change. The person decides |
| … conflict | Two versions exist. The person decides |
| Sign in to sync | The session ended. Entries are kept |

### Start over after a restore

The server has an `installation_id`. After a database backup is restored, the devices may know changes the server no longer has. The command
`catchtrace:after-restore` gives the server a new identity, and every device reloads its records after signing in again. If a device holds
unsent entries, it asks before discarding them.

## Offline in the browser

The web app stores its records in the same SQLite schema, inside the browser's private file storage. A service worker stores the app itself on
the first visit, so it opens and reloads without a connection. Only one tab can hold the database, and a second tab says so.

Map pictures come from OpenStreetMap and need a connection. Pictures that were seen before are kept for up to 30 days. The app does not
download maps in advance, because OpenStreetMap does not allow it. Markers, coordinates and distances do not depend on the pictures.

## Temperatures

Three things are stored and shown separately:

| | Example | Where it comes from |
|---|---|---|
| Recorded measurement | 5.2 °C | A person or a sensor. Never estimated |
| Configured reference | 4 °C or less | The Administrator, with a published source |
| System result | Warning | Comparing the two |

The reference is copied into each reading. Changing it later does not change past results.

## Risk assessment

The server assesses a batch after every related change, and every hour. By default it uses rules (`rules-1.0.0`) that add points:

| Finding | Points |
|---|---|
| Time and temperature equal to 50%, 75% or 100% of the shelf life on ice | 25, 45, 70 |
| Histamine-forming fish above 4.4 °C for half, or all, of the time limit | 30, 70 |
| Latest reading is a warning, or critical | 15, 30 |
| Latest inspection acceptable, poor or rejected | 10, 45, 80 |
| Handling records that need attention | 10 each, up to 20 |
| More than 6 hours since catch with readings for less than half of the time, or none at all | 15, 30 |

30 points or more is moderate and 60 or more is high. An Administrator can change these two limits.

- **Published figures:** spoilage of tropical fish speeds up by ln(rate) = 0.12 × °C (FAO Fisheries Technical Paper 348, equation 6.d). The
  histamine limit is 8 hours above 4.4 °C, or 4 hours if a reading is above 21.1 °C (US FDA Hazards and Controls Guidance, chapter 7).
  The general references are 4 °C for fresh and -18 °C for frozen fish (Codex CXC 52-2003).
- **Working values:** the points themselves are not published figures. A fisheries expert should review them before real use.
- **Missing readings are never filled in.** A reading counts for at most six hours. Time without readings counts as if the fish was on ice,
  the best case, and the gap itself adds points.

A trained model can replace the rules only if it passes the approval test described in [ml/README.md](../ml/README.md). If the model service
stops, the rules take over. Each result names the method and version that made it. No result is a food safety certification.

## Security

| Concern | What is done |
|---|---|
| Passwords | Bcrypt hashes. At least 10 characters with letters and numbers |
| Three accounts | A locked counter and a unique, checked column in the database. A test sends requests at the same moment |
| Roles | Checked by the server for every action. The app only hides what is not allowed |
| Sessions | Android Keystore on phones. HttpOnly, SameSite=Strict cookie in browsers. 14 days |
| Guessing passwords | 5 attempts per minute for each email and address. Unknown emails take as long to answer as known ones |
| QR codes | Hold only `catchtrace://trace/` and a random identifier. Without an account it reveals nothing |
| Photos | Type read from the content, 8 MB at most, stored under generated names outside the public folder. Only signed-in people can open them |
| Audit | Sign-ins, changes, exports and settings, with old and new values. No route can change or delete entries |
| Errors | With `APP_DEBUG=false` the answer never contains internal details |
| Personal data | Contact number and address of operators are optional, and are not sent to Field Inspectors |

Records on a device are not encrypted by the app. Use a screen lock on phones and a separate user on shared computers.
