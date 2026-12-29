# Discovery and reminders

**Discover jobs** keeps leads separate from the board. Review for Saved opens the existing editor with source attribution. Check the original posting, edit the draft and save explicitly. This software never submits an application. The public demo uses fictional examples.

## Setup

Use [relational storage](relational.md). Feeds default to off. Set JOBICY_ENABLED=true and recreate the private app to retrieve remote opportunities eligible for Canada. This server sends only fixed public GET requests, listing IDs and pagination cursors. No resume, preferences, key, commercial access, or scraping. The client ranks locally. It can read saved resume skills on demand. AI matching remains independent.

[Jobicy's API contract and fair use](https://github.com/jobicy/remote-jobs-api) allow attributed public results. Keep links and attribution intact. One sync per six hours per database, skipping minute zero. Requests run sequentially with at least half a second between pages, below the shared 30 requests/sec/IP limit. Use one deployment per outbound IP for scheduled pulls. The feed covers seven days, with publication delay. We cap each run at five 100-item pages and check up to 1,000 prior IDs in batches of 100. Missing or unknown listings stay until confirmed closed, expired or stale. The view shows up to 500 recent listings. Hide after 30 days unseen and prune after 45 on successful sync.

For employer-provided files, mount a trusted, authorized JSON file read-only into the server. Set EMPLOYER_FEED to its absolute container path in your Compose override. Replace the file atomically in a mounted directory. Maximum 500 listings and 8 MB. Use stable unique IDs, HTTPS links and ISO dates. Supply explicit expiry dates. Replace the example data with permitted records.

```json
[{"id":"example-1","company":"Example","role":"Backend Engineer","url":"https://example.org/job/1","location":"Ottawa, Canada","mode":"Hybrid","description":"PostgreSQL and React","published":"2026-12-01T12:00:00Z","expires":"2027-01-01T00:00:00Z","min":95000,"max":124000,"currency":"CAD","period":"yearly"}]
```

Modes are Remote, Hybrid and On-site. Periods are hourly, daily, weekly, monthly and yearly. Missing salary bounds stay unknown. Only annual CAD ranges affect the minimum preference. Text phrases are hints. Confirm eligibility with the employer. Reminders are opt-in browser preferences. Daily and weekly summaries show today's matches or a rolling seven days on the board. No email or push. Reset preferences clears selections. The panel polls the local API every 15 minutes while mounted.

## Operation

PostgreSQL stores source leases before fetching. A crashed process leaves the next attempt at least 65 minutes away. Each successful snapshot writes in one implicit Npgsql batch transaction keyed by source and ID. Failures preserve the previous snapshot and retry after 65 minutes, doubling up to 1,040 minutes and honoring longer Retry-After values. Inspect source status in the panel and exception classes in the logs. Disable a broken source and recreate the process to stop retries.

BackgroundService with database leases avoids another scheduler or broker for two periodic tasks. Hangfire or Quartz would add administration without a current need for job dashboards or complex calendars. Evaluate a durable outbox and SQS before external delivery, multiple worker pools or dead-letter handling. No external notifications are dispatched.
