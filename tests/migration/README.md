# Durable migration rehearsal

This test extends the [single-transaction rehearsal](../relational-rehearsal.sql) and the [identity proposal](../../docs/adr-001-application-identity.md). It uses a separate executable and synthetic fixtures. It has no input for user files, no access path through the API and no queries against the live board table.

## Run

Follow the [disposable Compose instructions](../../README.md#disposable-integration-and-browser-tests). The migration service runs only when explicitly requested. It connects to the isolated PostgreSQL service over the Compose network. It needs no published database port.

    docker compose -p shortlist-tests -f compose.test.yaml run --rm --build migration

The container launches two independent .NET processes against one PostgreSQL instance. The rehearsal schema survives process exit. Stopping the disposable database destroys it.

1. **Seed** races two connections through the same numbered SQL migration and immutable snapshot. Both must return the same two distinct UUIDs in source order.
2. **Verify** reads the committed IDs before retrying. It checks all source values, versions and imported events, exercises changed SQL and conflicting source revisions, and rejects unknown fields, duplicate URLs, invalid dates and oversized Unicode notes.
3. A constraint failure during event insertion must roll back the snapshot and all linked rows. A subsequent import on that board must succeed, and the original fixture must remain intact.

## Invariants and limits

- The transaction-scoped PostgreSQL advisory lock serializes schema bootstrap and import. This intentionally limits throughput during a bounded migration. Normal application writes never acquire this lock.
- Keep SQL files contiguous starting at 001. Append a new file for each change. The ledger compares the exact applied SQL after normalizing line endings. It cannot detect arbitrary out-of-band DDL.
- A frozen board has one revision. Retry verifies the stored projection and refuses changes. Source positions carry meaning only inside that immutable snapshot. The executable links the API validation and posting URL code to avoid another implementation of duplicate policy.
- These checks cover process restarts while PostgreSQL remains available. They do not establish crash recovery after database loss, owner isolation, a production backup restore or rollback after live edits. The real JSONB store remains authoritative. A release cutover requires separate review and the remaining ADR gates.
