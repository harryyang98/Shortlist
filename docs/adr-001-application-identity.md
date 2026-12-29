# ADR 001 — Application identity and a reversible PostgreSQL migration

**Historical proposal.** The default remains a JSONB board. See [relational storage](relational.md) for the implemented API and supported installation modes. This decision record and the [synthetic rehearsal](../tests/relational-rehearsal.sql) introduce no persistent schema or data changes.

## Problem and evidence

Each PUT replaces the full board under one revision. In the [legacy concurrency test](../tests/integration/api.test.mjs), two edits to different applications from the same revision produce one success and one conflict. This protects against lost updates but prevents independent edits. The existing model also has no stable reference for a stage event. These are reasons to consider a change. They do not establish a latency or throughput benefit.

## Proposed decisions

- Give each tracked hiring attempt an opaque UUID, an owner assigned by the server and a positive version starting at 1. Keep the ID when company, title, stage, or URL changes. Never derive it from a mutable field or a list position.
- During a one-time import, map each (source board, frozen revision, ordinal) to one UUID under a unique constraint. Preserve original order and spelling. Only reuse this mapping for that exact snapshot. Never infer correspondence between revisions by ordinal.
- Preserve separate applications for distinct posting URLs. Keep the existing URL comparison and missing-link fallback for new writes. Block ambiguous source groups for review. Avoid automatic company merges and defer the policy for new attempts at a reused posting URL. A normalized display name alone cannot prove company identity.
- Record one imported event with sequence 1, the observed stage, a recording time and unknown occurrence time. Leave prior stages and application dates unknown. Future stage changes and version increments must commit together. Editing notes alone adds no stage event.
- Keep direct Npgsql for the first slice. Explicit SQL makes the revision guard, mapping and verification inspectable. EF Core offers tracked relationships and migration tooling but would introduce a second mapping strategy now. Reconsider it if handwritten mappings become the dominant maintenance cost.
- Use one store at a time with a short, announced write pause. Dual writes introduce partial failure and reconciliation paths. Moving immediately to independently editable rows also requires owner-scoped duplicate checks and a versioned export that preserves history.

## What CI proves

Run the [disposable verification commands](../README.md#disposable-integration-and-browser-tests). The SQL script runs only in shortlist_test and uses session-local fixtures and tables inside a rolled-back transaction. It does not read the application's board. CI stops on SQL errors.

| Exercise | Required result |
| --- | --- |
| 0, 1, 10, 100, 1,000 and 2,000 rows | Exact JSONB value and array-order equality after conversion. The largest fixture is between 16,000,000 and 16,777,216 bytes in PostgreSQL JSONB text format. |
| Unicode, multiline notes, original URLs, all six stages and leap day | Preserve the seven existing fields. An empty date maps to SQL NULL and back to an empty string. |
| Repeat conversion within the same transaction | Identical ordered UUIDs, one imported event per row and no invented occurrence time. |
| Wrong expected revision, invalid stage event or unknown JSON field | Reject the attempt. Failed subtransactions leave no partial rows. |
| Final rollback | The three temporary tables no longer exist. |

The size check measures serialized database values, not network traffic. The prototype covers mapping and transaction behavior for a single local owner. It does not benchmark a replacement API, validate every legacy field against the current domain rules, or prove restart recovery from a durable ledger.

## Gates before any real cutover

1. Review identity, company ownership, reused links, deletion and history retention. Establish performance baselines on disposable data. Confirm an approved backup can be restored in isolation.
2. Add numbered migrations, an exclusive migration lock and a persistent ledger. Preserve source revision and raw JSONB. Validate every row with the application contract, including UTF-16 limits and duplicate rules. Stop on unresolved data.
3. Pause writes and recheck the frozen revision under lock. Copy, compare every field and ordinal, reconcile stage totals and verify owner-scoped references. Prove retry after restart, backup round trips and failure recovery on an isolated copy.
4. Test version conflicts on the same row, independent updates on distinct rows and both insertion orders of missing-link conflicts. Serialize identity changes per owner. Require a versioned history export before enabling new writes.
5. Test relational reads while writes remain paused. Before the first new write, revert to the untouched JSONB store if verification fails. Disable incompatible legacy writes before enabling the new API.
6. After relational writes, freeze writes and preserve both stores. Reconstruct a fresh legacy projection under a new revision and separately preserve events and IDs. Verify all post-cutover edits and explicitly resolve any representation gaps. If reconciliation fails, keep writes paused and repair forward. Never overwrite newer data with the original snapshot.
