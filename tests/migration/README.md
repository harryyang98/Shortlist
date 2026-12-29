# Durable migration rehearsal

This test extends the [single-transaction rehearsal](../relational-rehearsal.sql) and the [identity proposal](../../docs/adr-001-application-identity.md). It uses a separate executable and synthetic fixtures. It has no input for user files, no access path through the API and no queries against the live board table.

## Run

Follow the [disposable Compose instructions](../../README.md#disposable-integration-and-browser-tests). The migration service runs only when explicitly requested. It connects to the isolated PostgreSQL service over the Compose network. It needs no published database port.

    docker compose -p shortlist-tests -f compose.test.yaml run --rm --build migration

The container launches two independent .NET processes against one PostgreSQL instance. The rehearsal schema survives process exit. Stopping the disposable database destroys it.

1. **Seed** races two connections through the same numbered SQL migration and immutable snapshot. Both must return the same two distinct UUIDs in source order.
2. **Verify** reads the committed IDs before retrying. It checks all source values, versions and imported events, exercises changed SQL and conflicting source revisions, and rejects unknown fields, duplicate URLs, invalid dates and oversized Unicode notes.
3. A constraint failure during event insertion must roll back the snapshot and all linked rows. A subsequent import on that board must succeed, and the original fixture must remain intact.

## Restore a synthetic backup into another cluster

With the test stack running and the seed and verify steps complete, run the following from the repository root.

    COMPOSE_PROJECT_NAME=shortlist-tests node tests/migration/restore.mjs

The script targets the test Compose file only. It dumps the rehearsal schema into memory using PostgreSQL's custom archive format. It starts a second PostgreSQL 17 service with separate temporary storage, verifies that its cluster ID differs and refuses an existing rehearsal schema. Neither database publishes a host port.

- A deliberately truncated archive must fail in a single transaction and leave no rehearsal schema.
- The complete archive must restore successfully. Compare the ordered contents of every ledger entry, snapshot, application and stage event, including IDs, timestamps and original JSONB. Also compare constraint definitions.
- Replay the original import in a fresh .NET process on the restored cluster. Verify the complete manifest again on both clusters. No fixture rows should change.

Use the cleanup command in the [verification instructions](../../README.md#disposable-integration-and-browser-tests) even after failure. Recreate the test stack before another drill. Archives are never published as CI artifacts.

## Invariants and limits

- The transaction-scoped PostgreSQL advisory lock serializes schema bootstrap and import. This intentionally limits throughput during a bounded migration. Normal application writes never acquire this lock.
- Keep SQL files contiguous starting at 001. Append a new file for each change. The ledger compares the exact applied SQL after normalizing line endings. It cannot detect arbitrary out-of-band DDL.
- A frozen board has one revision. Retry verifies the stored projection and refuses changes. Source positions carry meaning only inside that immutable snapshot. The executable links the API validation and posting URL code to avoid another implementation of duplicate policy.
- These checks cover process restarts and logical restore of synthetic data. They do not test the personal board, roles, point-in-time recovery, production backup retention, owner isolation or rollback after live edits. The real JSONB store remains authoritative. A release cutover requires separate review and the remaining ADR gates.
