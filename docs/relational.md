# Opt-in single-user application storage

The legacy JSONB board stays the default. The server reads SHORTLIST_STORAGE=relational only at startup. The client detects relational mode and uses the row API. Export JSON produces a portable jobs array. Export with history downloads a versioned archive for inspection, not a replacement for a database backup. Stop all writers, take a private database backup, verify it in isolation and rehearse on a copy first. Never point a test suite at that copy.

The first start takes an advisory lock and a table lock. It validates the existing snapshot, applies ordered embedded SQL and checks every projected job against its original position. Failures roll back the schema and leave legacy writes available. The original board remains frozen. The new API refuses full board PUT. Restart with the same setting. A missing flag after conversion fails closed.

Each exact company spelling has a local ID. Attempts have independent UUIDs and monotonic versions. Company and posting identity rules remain those of the bounded board. Writes briefly serialize on the state row to validate duplicate rules and size limits. They update only affected applications. Single-user scope only. No public access or user accounts.

## HTTP contract

- GET /api/v1/applications supports optional stage, search, offset and limit. The response contains revision and items. Filtering and pagination use the bounded in-memory snapshot.
- POST a Job to the collection. GET a resource by UUID to obtain its ETag. PUT a complete Job or DELETE the resource with If-Match. Missing preconditions return 428 and stale versions return 412. Deletion cascades to its stage history.
- POST /api/v1/applications/import accepts revision and jobs. This inserts a batch atomically and rejects stale previews with 409. Imported events have unknown occurrence dates. Newly recorded stage changes use server time.
- GET /api/board remains a projection for older readers. It omits history and IDs. Use a PostgreSQL backup to preserve the entire store.

Before any new writes, restore the verified pre-conversion backup into a separate database and point the legacy release at it to roll back. After new writes, freeze access and preserve both stores. Never revert to a stale snapshot. See the [cutover gates](adr-001-application-identity.md).

## Cutover and offline return

1. Rehearse on an isolated restored copy. Keep private backups out of this repository. Validate counts, content, order, versions and history. Stop the app and all other writers before changing modes.
2. For Compose set SHORTLIST_STORAGE=relational in the local environment and recreate the app. Native installs use the same variable. Check health and compare the personal board with the source. The original board remains frozen.
3. To return after new writes, stop all writers. Back up the entire database again and test the following procedure on a copy first. Review the exact revision from SELECT revision FROM shortlist.state. In a single psql session with ON_ERROR_STOP enabled, set shortlist.expected_revision to that quoted UUID and execute database/project-legacy.sql.
4. The transaction rejects changed revisions. It archives the original board and the entire relational schema as shortlist_archive and projects current applications under a fresh revision. History, IDs and relational-only data remain in the archive and are unavailable in legacy mode. Confirm this trade-off before proceeding. An existing archive blocks another projection. Preserve it for reconciliation.
5. Remove the flag and restart the legacy app only after verifying all projected fields. On discrepancies keep writes paused. Never resume both modes or overwrite newer records with an old snapshot.
