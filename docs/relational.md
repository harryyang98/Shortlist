# Relational application storage

| Installation | Access | Data |
|---|---|---|
| GitHub Pages | Public, fictional examples | In-memory sample, reset on reload |
| Default local | One trusted operator, no login | One JSONB board with whole-board revision checks |
| Relational personal | One trusted operator, no login | One database with application versions, history, interviews and resume versions |
| [Private accounts](private-accounts.md) | 1–20 invited members with bearer keys | Separate relational database per member, shared server operator |

Keep both local services and private installations on loopback. Use a fresh installation for private accounts. The personal conversion and rollback steps below apply to one database at a time. They do not provision or combine member accounts.

The legacy JSONB board stays the default. The server reads SHORTLIST_STORAGE=relational only at startup. The client detects relational mode and uses the row API. Export JSON produces a portable jobs array. Export with history downloads a versioned archive for inspection, not a replacement for a database backup. Stop all writers, take a private database backup, verify it in isolation and rehearse on a copy first. Never point a test suite at that copy.

The first start takes an advisory lock and a table lock. It validates the existing snapshot, applies ordered embedded SQL and checks every projected job against its original position. Failures roll back the schema and leave legacy writes available. The original board remains frozen. The new API refuses full board PUT. Restart with the same setting. A missing flag after conversion fails closed.

Each exact company spelling has a local ID. Attempts have independent UUIDs and monotonic versions. Company and posting identity rules remain those of the bounded board. Writes briefly serialize on the state row to validate duplicate rules and size limits. They update only affected applications. Board limits use compact UTF-8 JSON with a revision and jobs array, including escaped characters. The cap is 16 MiB and 2,000 jobs per board. A previously oversized relational board permits deletion or a size-reducing edit.

## HTTP contract

- GET /api/v1/applications supports optional stage, search, offset and limit. The response contains revision and items. PostgreSQL applies literal case-insensitive substring search across company, title and notes, then pages newest position first. Case folding follows the database locale.
- POST a Job to the collection. GET a resource by UUID to obtain its ETag. PUT a complete Job or DELETE the resource with If-Match. Missing preconditions return 428 and stale versions return 412. Deletion cascades to its stage history.
- POST /api/v1/applications/import accepts revision and jobs. This inserts a batch atomically and rejects stale previews with 409. Imported events have unknown occurrence dates. Newly recorded stage changes use server time.
- GET /api/board remains a projection for older readers. It omits history and IDs. Use a PostgreSQL backup to preserve the entire store.

The browser requests GET /api/board with X-Shortlist-View set to dashboard. In relational mode this returns a revision and items in one response. The summary keeps the first dated Applied event and last dated event per other stage for cohort calculations. It includes reminder fields and omits interview notes and outcomes. Details fetch one full resource. Export with history fetches a fresh full list. Legacy clients can omit the header.

Individual writes return X-Shortlist-Previous and X-Shortlist-Revision. With the dashboard header, tracking saves return the updated summary instead of an empty response. When the previous revision matches, the client patches the affected row. Imports and concurrent changes trigger a fresh snapshot. See [benchmark and verification](reliability.md).

Before any new writes, restore the verified pre-conversion backup into a separate database and point the legacy release at it to roll back. After new writes, freeze access and preserve both stores. Never revert to a stale snapshot. See the [cutover gates](adr-001-application-identity.md).

## Cutover and offline return

1. Rehearse on an isolated restored copy. Keep private backups out of this repository. Validate counts, content, order, versions and history. Stop the app and all other writers before changing modes.
2. For Compose set SHORTLIST_STORAGE=relational in the local environment and recreate the app. Native installs use the same variable. Check health and compare the personal board with the source. The original board remains frozen.
3. To return after new writes, stop all writers. Back up the entire database again and test the following procedure on a copy first. Review the exact revision from SELECT revision FROM shortlist.state. In a single psql session with ON_ERROR_STOP enabled, set shortlist.expected_revision to that quoted UUID and execute database/project-legacy.sql.
4. The transaction rejects changed revisions. It archives the original board and the entire relational schema as shortlist_archive and projects current applications under a fresh revision. History, IDs and relational-only data remain in the archive and are unavailable in legacy mode. Confirm this trade-off before proceeding. An existing archive blocks another projection. Preserve it for reconciliation.
5. Remove the flag and restart the legacy app only after verifying all projected fields. On discrepancies keep writes paused. Never resume both modes or overwrite newer records with an old snapshot.
