# Shortlist

Track job applications across hiring cycles, spot repeat postings, and check company reapplication dates.

[Try the public demo](https://harryyang98.github.io/Shortlist/) · [Build checks](https://github.com/harryyang98/Shortlist/actions)

Open [Discover](https://harryyang98.github.io/Shortlist/#discover) to compare simulated AI rankings with keyword matching. The demo uses fixed ratings for a fictional developer, applies the same score weights and eligibility checks as the desktop app, and requires no model or account. Select **Refresh jobs** to add a sample opening. **Reset demo** restores the original examples.

[Private installation and encrypted recovery](docs/private-install.md) covers a separate loopback-only PostgreSQL stack and an optional daily backup timer.

Select **Interview** and **React** to find matching roles. The chart centre clears both filters. Charts describe current stages across the whole board. Each description contributes at most once per skill. Keyword matching runs in the browser. The demo uses fictional records and resets on refresh.

Open a job’s details to [compare resume evidence with a posting](docs/resume-matching.md). Use fictional text in the public demo. Version storage and document extraction require the private relational service.

**Today** opens with the next seven days, overdue follow-ups, recent reapply dates and new matches. Use **Applications** for the board and charts, **Discover** for openings and preferences, and **Outcomes** for submission history. Open **Skills** to compare recent job requirements with your skills and an optional saved resume. Review the source excerpts and try the suggested exercises. Page links use URL fragments so bookmarks and browser history work on GitHub Pages. The legacy board offers Applications and Skills only. [How skill priorities are calculated](docs/discovery.md#skill-insights).

[Discover jobs and configure reminders](docs/discovery.md) with a company watchlist for Greenhouse and Lever, Canadian remote listings, employer files and manual LinkedIn or Indeed imports. Select **Today’s picks** for up to ten local recommendations. Discovery is opt-in on the private server.

[Private release checks, backup and hosting plan](docs/operations.md)

## Run locally

The default configuration is **single-user**. An optional [invite-only mode](docs/private-accounts.md) isolates member databases. In the default mode, any process or user with network access to the API can read or overwrite the board. Keep it on a trusted machine and bound to loopback. Host and browser origin checks are additional safeguards. Do not expose either configuration directly to the internet.

With Docker Compose, put `POSTGRES_PASSWORD=<random alphanumeric secret>` in an untracked `.env` at the repository root. Run the following command.

    docker compose up --build

Open [Shortlist](http://127.0.0.1:5187/) and select **My board**. Compose uses PostgreSQL 17 with a named volume. Use `docker compose down` to stop it without deleting data. The Compose database owner is a local bootstrap account. Use a dedicated, non-superuser database owner for native installs.

### Native development

Use Node.js 24, the .NET 10 SDK and a running PostgreSQL database. Set `ConnectionStrings__Shortlist` in your environment to an Npgsql connection string such as `Host=127.0.0.1;Database=shortlist;Username=shortlist;Password=...`. The existing `DATABASE_URL` setting also accepts Npgsql format. The role needs permission to create and use the board table.

    npm ci
    npm run build
    dotnet run --project api --urls http://127.0.0.1:5187

Build the client before running or publishing the API. It writes static files to `api/wwwroot`. The old dashboard address redirects to the root. The separate no-build client and compile-time file store have been retired.

### Customize application stages

Choose **Customize** on the Application stages chart to rename stages, change their colors or add up to 18 more. Pick the lifecycle type when creating a stage. For example, Technical screen and Onsite can have separate colors and counts while both contribute to Interview outcomes. Types are fixed on save. The six built-ins remain available. Reset defaults restores their names and colors and keeps added stages.

The demo resets when reloaded. My board stores settings in PostgreSQL, isolated per workspace. Remove an added stage only when no application or recorded history uses it. A portable jobs array retains stage keys, so import custom stages back into their original board. Other boards flag unknown keys for review. History and account exports include the stage definitions.

### Edit an application

Type in **Company** or **Role** to see up to five matches from the current board. Use the arrow keys and Enter to select, or click a suggestion. Escape dismisses the suggestions first. Tab keeps your own wording. Suggestions run locally and do not verify employers or titles.

Escape and Cancel close an unchanged editor immediately. With unsaved changes, [Keep editing](docs/editor-confirmation.png) is the default. Escape from either confirmation returns to the editor. Deleting requires a separate confirmation and returns focus to **+ Add job**.

A failed save keeps the draft open. Correct the highlighted field or follow the error message. After a conflict, copy your edits before discarding and reloading My board. Drafts live in memory only. Browsers may suppress the reload or close warning, particularly on mobile.

The list and editor show the latest saved **Reapply from** date for each company. The reminder clears at the start of that date in your browser’s local time, including when you return to a suspended tab. It never blocks an application. Changes to a date take effect when you save.

### Documents

Create reviewed text versions of resumes and cover letters. Reuse the same name to group revisions. Link letters to an application here and resumes from application details. Deleting an application keeps its letters unlinked. The demo library is temporary. Each private library holds 50 versions. Private account export includes both libraries. Flat job exports omit documents. Local templates require explicit consent for each preview. Review and edit before applying, then save separately. No paid API or external model is used.

### Calendar

Choose a date or filter by event type to review interviews, tasks, follow-ups, reapply dates and listing deadlines. Moving to another month selects its first matching date. Today returns to the current local date.

### Tasks

Open application details to add a dated task, complete or reopen it, or postpone it a day. Follow-ups have the same controls. Save details to commit changes. Today includes overdue work. Use Export with history to include tasks.

### Track interviews and outcomes

Use Actual submission date in Details to backfill a submission or correct its reporting date without changing stage history. Clear it to restore the first dated Applied event. Undated submissions are excluded.

On the sample board or a relational personal board, select a job title to open [application details](docs/interviews.png). Add up to 30 rounds with outcomes and follow-up dates. Due actions appear on the dashboard until you clear the date or cancel the round. Set an eligibility date directly or calculate it in calendar months from a rejection date. [Rejection and reopening](docs/relational.md#rejection-and-reopening) keep each attempt’s history separate. Same-role rules match normalized company and title. Company filters group spelling variants by case and whitespace. Reminders are advisory and stay in the app. The sample resets on refresh.

**Submission outcomes** groups the whole board by each application's first dated Applied event within the inclusive UTC date range. Each bar counts distinct applications later recorded at that stage through today, divided by the cohort size. Repeat rounds do not inflate the count. Closed and withdrawn attempts stay in the denominator. Missing submission dates are excluded and counted separately. A zero denominator displays no rate. Sample rows start with unknown dates. Stage changes are recorded from now on.

### Upgrade and backups

Existing PostgreSQL installations reuse the board table and JSONB format. Keep the same Compose project name, volume and database password. Back up first.

For the old file store, keep a private copy of `api/data/board.json`. Select **My board → Import JSON** and choose that copy or a browser export. Check the count and notes before retiring the old store. Review the preview before confirming. Exported JSON contains plaintext notes and descriptions. Keep it outside the repository.

### Preview an import

On the local app, select the intended board before choosing **Import JSON**. The [import preview](docs/import-preview.png) runs in the browser. Filter by category and expand a conflict to compare fields. Row numbers start at one and refer to the original board or the input file.

- **New** rows are candidates for a single save. **Exact repeats** match all seven application fields and are skipped.
- **Conflicts** match the posting URL or the company and role when a URL is missing, but differ in at least one field. The current board or first accepted file row wins. Acknowledge all conflicts to skip them, or cancel and revise the file. If two hiring cycles share a title, distinct posting URLs let you keep both.
- **Invalid** rows block the entire import. Correct them and select the file again. The file and merged request must each fit the size limit. Empty and duplicate-only previews cannot trigger a save.

**Download skipped rows** includes the affected input records, reasons and match references. Keep the report private. It is a review file, not a restorable backup. Only confirming an import writes to My board. If another tab saves first, cancel, reload My board and preview the file again.

### Recover a personal board

If a stored application fails current validation, **My board** opens [Board recovery](docs/board-recovery.png). Download the original JSON before editing. This private file contains the complete API response, including its revision and any invalid values. Keep it outside the checkout. It is a recovery copy for inspection, not an import file or a database backup.

Review the original applications, correct the highlighted fields and select **Save repairs**. All changes use the original revision in one request. A conflict leaves your changes in the tab. Copy them before reloading and compare with the latest records. Closing the tab loses unsaved edits.

If the response is malformed or contains unsupported fields, only download and reload are available. Check that the client and server versions match. Do not replace the board with an empty array. If the server cannot return data at all, check the connection and the database backup.

## Optional relational storage

See the [cutover and rollback guide](docs/relational.md) before enabling per-application edits and history. The default personal board stays on JSONB until explicitly converted. [Private accounts](docs/private-accounts.md) require a fresh relational installation. See [performance measurements and limitations](docs/reliability.md).

## Architecture and limits

The [proposed application identity and migration plan](docs/adr-001-application-identity.md) includes a synthetic PostgreSQL rehearsal. The [restart rehearsal](tests/migration/README.md) checks durable IDs and transactional rollback in a disposable database. Both leave the active JSONB store unchanged.

- React and strict TypeScript handle filtering, the editor, sample data and backup parsing. The static Pages build omits personal board controls. Only the private build uses the local API.
- `contract.json` supplies both runtimes with stages and limits. The server validates every write. Names need a Unicode letter and reject markup delimiters, links and controls. Posting URLs require HTTP(S) without credentials. Duplicate checks ignore fragments and UTM tags. When either URL is missing, normalized company and role determine a match.
- `GET /api/board` returns jobs and a revision. `PUT /api/board` accepts the same shape. A conditional PostgreSQL update atomically replaces the board. Invalid requests return 400, oversized bodies 413 and stale revisions 409. On conflict, copy any draft, cancel the editor and select **My board** to reload. `GET /health` checks database availability.
- A single JSONB document keeps imports atomic and compatible with existing volumes. Every change rewrites the document and unrelated edits can conflict. The limits are 2,000 records and 16 MiB per request or backup. For collaborative use, consider per-job rows and revisions.

### Posting URL matching

Links are optional. Store the original URL for navigation and backup. Compare a separate key in the client and API. Both accept HTTP(S) with a dotted domain or IPv4 address. They reject credentials, percent escapes in the host, invalid internationalized labels and numeric domain endings such as `jobs.123`. The client decodes Punycode before checking the browser's domain round trip.

- Compare ASCII and internationalized spellings of the same domain together. Ignore default ports, trailing slashes, fragments and case-insensitive `utm_` parameters.
- Decode unreserved ASCII path escapes once. For example, `/jobs/%41` matches `/jobs/A`. Preserve path case and keep `%2F` distinct from a slash.
- Sort query keys while preserving repeated-value order. Keep job identifiers and other parameters. Sites using fragments alone for job IDs remain a limitation.
- If two stored links now match, [Board recovery](docs/posting-collision.png) retains both rows for review. Download the originals and correct the affected links before saving. Import previews flag matching URLs before confirmation.

See [shared URL fixtures](tests/posting-urls.mjs) for examples exercised against both runtimes.

## Verification

After `npm ci`, run `npm test` for client tests. This command runs only the client suite even if `TEST_ORIGIN` is set. Run `npm run demo` and `node demo-smoke.mjs` for the static demo.

### Disposable integration and browser tests

Use Google Chrome and a separate test stack. These suites write and delete records. Set `POSTGRES_PASSWORD` as above and set `TEST_ORIGIN` to `http://127.0.0.1:5188` in your shell. Run the following from the repository root in a POSIX shell.

    docker compose -p shortlist-tests -f compose.test.yaml up -d --build --force-recreate
    curl --retry 15 --retry-all-errors --retry-delay 2 -fsS http://127.0.0.1:5188/health
    docker compose -p shortlist-tests -f compose.test.yaml exec -T db psql -X -v ON_ERROR_STOP=1 -U shortlist -d shortlist_test < tests/relational-rehearsal.sql
    docker compose -p shortlist-tests -f compose.test.yaml run --rm --build migration
    COMPOSE_PROJECT_NAME=shortlist-tests node tests/migration/restore.mjs
    npm run test:integration
    npm run browser
    docker compose -p shortlist-tests -f compose.test.yaml --profile rehearsal down

Run the final command even after failure. The test stack uses PostgreSQL temporary storage and never mounts the personal volume. CI uses a separate project per run. If a test leaves records behind, recreate the test stack. Do not empty a personal board to satisfy a test.

Each suite checks a loopback HTTP origin, refuses redirects, and requires an empty board with a test marker. The API emits that marker only under `Testing`, which requires the `shortlist_test` database. These checks prevent accidental targeting. They do not authenticate the server. Never share a test instance with another process or use it for personal data.

Both Node suites discover `*.test.mjs` files recursively under `tests/`. Put server tests under `tests/integration/`. All other matching files run in the client suite. Integration files run serially against the shared test board. Empty suites, skipped tests and pending tests fail verification. Browser scenarios use the separate smoke scripts.

## Career profile

Save a target role, location, experience and skills with proficiency in Profile. Skills uses saved skill keywords as self-reported evidence. Demo changes last until reset or refresh.

In Discover, favorite a role to prioritize it among equal scores or choose Not interested to hide it from recommendations, Today and reminders. Restore it from Hidden openings. Skill demand still reflects the full sample.

Outcomes compares currently linked resume versions for the chosen submission window. Missing links form their own group. Only version labels are requested.

In Skills, track planned, practicing and completed skills. Trends compare adjacent equal periods using the available feed only. A missing period produces no trend.

Outcomes includes interview-to-offer conversion, unresolved applications and comparisons by submission month, company, title or posting host. All use the same date window. Missing history can understate conversion.

## Interview preparation

In Details, expand Interview prep and debrief for a round. Add role and round questions or a structured reflection to notes. Save details to retain answers. Follow-up dates remain in the same round.

## Companies

Track up to 50 companies with ten contacts each. Referral status is a private note. No messages are sent. Application links match company names ignoring case and repeated spaces.

## Offers

Compare recurring and first-year gross estimates within each currency. Use whole annual amounts for bonus, equity and benefits. Only signing is one-time. Copying an offer-stage application creates an independent draft.

## Application safeguards

Discovered deadlines carry over into saved applications and can be corrected in Details. The agenda covers today plus six days. Closed and rejected interviews stop generating reminders. Adding an actual submission date moves a saved role to Applied. Interview totals include completed rounds. Review possible old employer references before using a letter preview. If a source document is removed, unsaved edits remain in memory as a new draft.

## Application records

In Details, choose materials and enter the channel before recording a submission. In relational mode, moving to Applied or recording an actual submission date captures the first copy (excluding bulk imports). A later edit leaves that copy intact. Use Record an additional copy for a correction. Copies include the posting, selected resume and explicitly selected linked letter at save time. They describe local records, not delivery receipts. Download each copy separately before deleting the application. Removing a library document does not remove the copy. The public demo has no private document contents.

For timed interviews select the meeting's time zone. Ambiguous or skipped local times are rejected. Calendar downloads are manual snapshots. Import updates or cancellations in your calendar and check its notification settings. Discover can copy saved profile targets into ranking preferences on demand.

## Follow-up workflow

Applications filters use the recorded submission date and interview or outcome history, without reading mail. Review the filtered list before marking due tasks and interview follow-ups complete or moving them to tomorrow. Changes are version-checked one application at a time. On conflict earlier successes stand. Undo applies only to unchanged records in the most recent batch during this session. Independent tasks remain actionable after rejection.

Today and Calendar include pending offer deadlines and next contact dates. Clear or reschedule a contact reminder when you make contact. Accepting an offer leaves applications untouched. Company directory matches use names and aliases, with optional explicit application links on contacts. Outcomes groups overlap and use dated applications as their denominator.

Returning to Saved corrects a mistaken submission, retires prior copies from reports and keeps history. Use Closed for a genuine withdrawal. Create a separate application for a new attempt. A correction copy supersedes earlier materials in reports. Private JSON exports include a SHA-256 integrity check and all retained submission contents. Verify the archive locally before deleting data. This detects accidental corruption and does not authenticate a file or replace PostgreSQL backups. Avoid editing other libraries during export.

Log communications manually in Details. Reply and Call indicate two-way contact. Sent and Receipt keep applications in the waiting list. Filters and weekly reports use these records, with no mailbox integration. Today can clear missed saved deadlines after review. Required constraints apply to picks and new-match alerts. Unknown eligibility always needs review. Full listings remain available.

Paste job descriptions in Add job and use Fill from pasted posting to copy labelled fields. Source details are kept in editable notes, separate from the submitted channel. Notes are included in new private submission copies. Documents can compare lines and print reviewed text to PDF using the browser. Review page breaks and turn off browser headers. Original uploads are not retained. Private packet previews use the archived document text.

Profile stores practice questions and STAR examples. Reuse an answer or create a practice task from an interview round. Outcomes separates seven-day board activity from results for submissions in the selected range. Skill suggestions distinguish mentions from self-recorded examples. Offers preserve up to twenty previous compensation quotes per record in their original currencies. Closing steps are manual and never send messages or close applications.

New application here links a later role to its closed or rejected predecessor at the same company. A new attempt has separate materials and history. Existing duplicate posting checks still apply. Deleting a predecessor removes the link and leaves the later application intact.
