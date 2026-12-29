# Opt-in single-user application storage

The legacy JSONB board stays the default. The server reads SHORTLIST_STORAGE=relational only at startup. Keep this setting off until the matching UI is installed. Stop all writers, take a private database backup, verify it in isolation and rehearse on a copy first. Never point a test suite at that copy.

The first start takes an advisory lock and a table lock. It validates the existing snapshot, applies ordered embedded SQL and checks every projected job against its original position. Failures roll back the schema and leave legacy writes available. The original board remains frozen. The new API refuses full board PUT. Restart with the same setting. A missing flag after conversion fails closed.

Each exact company spelling has a local ID. Attempts have independent UUIDs and monotonic versions. Company and posting identity rules remain those of the bounded board. Writes briefly serialize on the state row to validate duplicate rules and size limits. They update only affected applications. Single-user scope only. No public access or user accounts.

## HTTP contract

- GET /api/v1/applications supports optional stage, search, offset and limit. The response contains revision and items. Filtering and pagination use the bounded in-memory snapshot.
- POST a Job to the collection. GET a resource by UUID to obtain its ETag. PUT a complete Job or DELETE the resource with If-Match. Missing preconditions return 428 and stale versions return 412. Deletion cascades to its stage history.
- POST /api/v1/applications/import accepts revision and jobs. This inserts a batch atomically and rejects stale previews with 409. Imported events have unknown occurrence dates. Newly recorded stage changes use server time.
- GET /api/board remains a projection for older readers. It omits history and IDs. Use a PostgreSQL backup to preserve the entire store.

Before any new writes, restore the verified pre-conversion backup into a separate database and point the legacy release at it to roll back. After new writes, freeze access and preserve both stores. Never revert to a stale snapshot. See the [cutover gates](adr-001-application-identity.md).
