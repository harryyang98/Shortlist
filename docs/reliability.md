# Reliability review and performance baseline

## Regression coverage

| Risk | Automated check |
|---|---|
| Private session crossover | `tests/accounts.mjs` simulates a transient board failure, retries, expires the discovery request and unlocks a different account. |
| Inconsistent quota | `tests/rows.mjs` migrates an exact 16 MiB board containing Chinese text, emoji and control escapes. It rejects growth by a single byte and by a tracking date, then verifies edits and deletion. |
| Excess reads or stale writes | Row tests cover literal search, pagination and successive revision headers. Chrome counts dashboard requests, fetches details, checks full export and exercises concurrent edits on the same and different rows. |
| Conflicting reminders | `tests/openings.test.mjs` checks overlapping holds, repeated expiries and role exceptions. |
| Order-dependent grouping | `tests/company-matching.test.mjs` checks all six orders of an ambiguous three-posting set. |
| Deleted ranking text | `tests/resume-browser.mjs` creates versions, selects an unused version for ranking, deletes it through details and verifies the selection clears. |
| Installation guidance | Review the [storage matrix](relational.md) against [member provisioning](private-accounts.md) whenever deployment flags change. |

## Local comparison

Windows loopback, .NET 10 Release and a fresh PostgreSQL test cluster per run. The same synthetic fixture has 2,000 applications, 20,000 history events and 6,000 interviews. The baseline used the API before the dashboard changes (dc7f187). Each measurement excludes two warm-ups and reports the median of ten sequential HTTP operations including response decoding. Bytes are uncompressed response bodies for the final iteration. The old open and save paths include the full list refresh.

| Operation | Before ms | After ms | Before bytes | After bytes |
|---|---:|---:|---:|---:|
| Search and return 20 rows | 156.8 | 4.8 | 60,421 | 60,421 |
| Open dashboard | 338.7 | 146.8 | 7,359,907 | 2,514,954 |
| Save one row | 341.0 | 18.8 | 6,037,971 | 1,257 |

These are local observations. Rendering, contention and remote network latency are outside this measurement. Timing varies by host. CI asserts response content, request counts and consistency instead of timing thresholds.

## Reproduce on a disposable stack

In a POSIX shell with Node 24, Docker Compose and dependencies installed, choose an unused project name and a temporary test password. Only use an empty test installation. The fixture writes directly to the test database. The driver saves the same synthetic job repeatedly and advances its version.

```sh
set -e
export COMPOSE_FILE=compose.test.yaml COMPOSE_PROJECT_NAME=shortlist-bench-$$
export TEST_ORIGIN=http://127.0.0.1:5189
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
docker compose up -d --build rows
curl --retry 15 --retry-all-errors --retry-delay 2 -fsS "$TEST_ORIGIN/health"
node tests/benchmark.mjs --guard
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U shortlist -d shortlist_test < tests/benchmark.sql
node tests/benchmark.mjs
docker compose --profile rehearsal down
```

For the baseline use the same benchmark files with the older server. It ignores the dashboard header and the driver follows its legacy two-request path.

## Remaining limits

The dashboard still loads job descriptions for local skill matching. Duplicate and byte validation on creation and edits scan bounded metadata and calculate text sizes in PostgreSQL. The board revision lock serializes these checks. Details and explicit archives preserve full history, which can grow over time. A retention policy would change what users can recover. No records are truncated by this change.

Use the [private installation guide](private-accounts.md) for the invite-only pilot. This review covers synthetic data and mock analysis. It does not certify public deployment or live provider behavior.
