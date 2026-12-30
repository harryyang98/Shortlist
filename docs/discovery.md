# Discovery and reminders

**Discover jobs** keeps leads separate from the board. Review for Saved opens the existing editor with source attribution. Check the original posting, edit the draft and save explicitly. This software never submits an application. The public demo uses fictional examples.

## Watch employers and import individual leads

Open My board → Discover jobs on the relational server. Under **Company watchlist**, enter the employer name, provider and public board identifier. For example, the identifier in jobs.lever.co/example or job-boards.greenhouse.io/example is example. Select Lever EU for jobs.eu.lever.co. Confirm permission before following. The limit is 30 boards per workspace. Unfollowing hides results immediately and leaves previously saved applications intact.

[Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html) permits unauthenticated job reads and warns that traffic may be limited. [Lever Postings API](https://github.com/lever/postings-api) exposes published positions on its global and EU endpoints. Follow [Lever terms](https://www.lever.co/legal/terms-of-service) and the employer’s usage conditions. Public visibility does not guarantee republication rights. No fixed read quota is assumed. Only public GET endpoints on fixed hosts are used. No redirects, cookies, login sessions, API keys or submissions.

The scheduler checks subscriptions every minute. The private hub fetches each board once per six-hour cycle, sharing public postings across members who follow it. Display names stay in the member database. Allow at least one second per board request. Fetch up to 1,000 openings per board with a 16 MB per-response limit. A completed board refresh retires missing entries. Failed fetches preserve the last snapshot and use the existing backoff. **Refresh results** reads cached data without forcing an external request. Board IDs and cached public postings may remain in the hub after unfollowing. The view balances the latest 500 feed entries across sources.

**Import from LinkedIn or Indeed** stores up to 100 private leads, in addition to the shared feeds. Enter a company and title plus a direct LinkedIn /jobs/view/ link, an Indeed .ca or .com link containing jk, or pasted text (up to 20,000 characters). The API validates links and removes tracking parameters. It never fetches either site. Remove an import to discard that lead. Text is stored as entered in the workspace database. Verify the original vacancy before applying.

## Daily recommendations

Use **Save ranking** to persist titles, skills, region, work arrangement, experience, annual CAD minimum, authorization phrase, alerts and the selected resume ID. Resume skills are compared in the browser. Deleting a resume clears its preference link. **Today's picks** recomputes at local midnight, on refresh and on preference changes. The view takes up to ten roles first seen in the past seven calendar days with a score of at least five. Today comes first, then match score and recency. Tracked roles, active cooldowns, expired listings and possible reposts are excluded. An exact target title contributes seven points and a target phrase contributes five. Location, work arrangement, level, skills and salary can each add two. A resume adds two points per explicitly required skill up to six, and one point per other shared skill up to five. Expand the point total for a breakdown. Sort all openings by recommendation, newest first seen or nearest deadline. When the same company and title have a matching description of at least 120 normalized characters under a different link, use **Compare with board** to check for a separate requisition. Possible reposts remain available in All openings. An eligibility phrase adds one point and still needs verification. Below-target pay subtracts three and previous company history subtracts one. No external AI calls.

Discovery groups normalized URLs and provider IDs. It can also group unambiguous copies across providers when company, title, location and at least 80 characters of normalized description match exactly. Distinct IDs on the same platform stay separate. Employer feeds take precedence over aggregators and imports. Alternate links remain visible. This is display grouping only. Different wording may leave duplicates. Posting dates are labeled as first seen when unavailable.

## API

Use GET /api/v1/discovery for visible feeds, jobs, watches and saved ranking. Under that prefix POST /watches takes company, provider, board and permitted. POST /leads takes platform, company, role, url, description and location. DELETE /watches/{id} or /leads/{manualId} removes a workspace entry. PUT /ranking takes preferences and an optional resumeId. Duplicate imports and capacity limits return 409. Invalid entries return 400. Migration 007 runs on relational startup. Back up the hub and each member database before updating.

## Setup

Use [relational storage](relational.md). Feeds default to off. Set JOBICY_ENABLED=true and recreate the private app to retrieve remote opportunities eligible for Canada. This server sends only fixed public GET requests, listing IDs and pagination cursors. No resume, preferences, key, commercial access, or scraping. The client ranks locally. It can read saved resume skills on demand. AI matching remains independent.

[Jobicy's API contract and fair use](https://github.com/jobicy/remote-jobs-api) allow attributed public results. Keep links and attribution intact. One sync per six hours per database, skipping minute zero. Requests run sequentially with at least half a second between pages, below the shared 30 requests/sec/IP limit. Use one deployment per outbound IP for scheduled pulls. The feed covers seven days, with publication delay. We cap each run at five 100-item pages and check up to 1,000 prior IDs in batches of 100. Missing or unknown listings stay until confirmed closed, expired or stale. Hide after 30 days unseen and prune after 45 on successful sync.

For employer-provided files, mount a trusted, authorized JSON file read-only into the server. Set EMPLOYER_FEED to its absolute container path in your Compose override. Replace the file atomically in a mounted directory. Maximum 500 listings and 8 MB. Use stable unique IDs, HTTPS links and ISO dates. Supply explicit expiry dates. Replace the example data with permitted records.

```json
[{"id":"example-1","company":"Example","role":"Backend Engineer","url":"https://example.org/job/1","location":"Ottawa, Canada","mode":"Hybrid","description":"PostgreSQL and React","published":"2026-12-01T12:00:00Z","expires":"2027-01-01T00:00:00Z","min":95000,"max":124000,"currency":"CAD","period":"yearly"}]
```

Modes are Remote, Hybrid and On-site. Periods are hourly, daily, weekly, monthly and yearly. Missing salary bounds stay unknown. Only annual CAD ranges affect the minimum preference. Text phrases are hints. Confirm eligibility with the employer. Reminders are opt-in browser preferences. Daily and weekly summaries show today's matches or a rolling seven days on the board. No email or push. Reset preferences clears selections. Save again to persist the reset. The panel polls the local API every 15 minutes while mounted.

## Operation

PostgreSQL stores source leases before fetching. A crashed process leaves the next attempt at least 65 minutes away. Each successful snapshot writes in one implicit Npgsql batch transaction keyed by source and ID. Failures preserve the previous snapshot and retry after 65 minutes, doubling up to 1,040 minutes and honoring longer Retry-After values. Inspect source status in the panel and exception classes in the logs. Disable a broken source and recreate the process to stop retries.

BackgroundService with database leases avoids another scheduler or broker for two periodic tasks. Hangfire or Quartz would add administration without a current need for job dashboards or complex calendars. Evaluate a durable outbox and SQS before external delivery, multiple worker pools or dead-letter handling. No external notifications are dispatched.

## Skill insights

Choose **Skills** in the main navigation. Choose 7, 14 or 30 calendar days including today. Enter comma-separated title fragments or a region to narrow the sample. Filters here are independent of ranking preferences.

- **Recently published** uses the earliest known publication day among grouped listings. An import date never stands in for a publication date.
- **Recently first seen** uses the first day the group was observed. This includes recent manual imports and feeds without reliable dates.
- **Board · all dates** uses saved descriptions across stages. Applications lack reliable publishing dates. The legacy board only offers this mode.

Counts reflect the available sample, including tracked roles, not the whole market. The denominator includes each nonempty description even if no supported keyword was found. Each skill counts once per opening. Explicit requirements take precedence over preferred wording, then other mentions. Expand a skill to inspect up to three posting excerpts. Feeds can shorten descriptions or flatten headings. English keyword and heading matches are approximate.

Enter **Skills I have** or load a saved resume on a relational board. Selections in this panel do not change ranking preferences. Manual input stays in memory. If your resume misses a self-reported skill, consider adding a truthful project example. The three practice suggestions prioritize skills without evidence by required count, posting count and preferred count. With no recognized profile, they show general sample priorities. No external AI or paid API is used.

## Ashby and hiring trends

Use a permitted employer board name in the Ashby watchlist option. The [Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api) adapter accepts listed roles only. A malformed listed role stops replacement of the previous snapshot. Hiring trends compare matching publication windows in the available feed, including dismissed listings, without estimating the whole labor market.
