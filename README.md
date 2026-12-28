# Shortlist

A personal job tracker for people who apply to the same companies across multiple hiring cycles. Catch repeat postings, check when you can reapply and see which skills appear in a job description.

[Build checks](https://github.com/harryyang98/Shortlist/actions)

## Try it locally

With the .NET 10 SDK, run from the repository root:

    dotnet run --project api --urls http://127.0.0.1:5187

Open [localhost:5187](http://127.0.0.1:5187). The sample board contains three fictional applications. Switch to **My applications** to use the file-backed board. This mode uses native JavaScript controls and stores records in api/data/board.json. Run one server process per data directory.

For PostgreSQL and the React + TypeScript stage dashboard, set POSTGRES_PASSWORD in a local .env file to a random alphanumeric value. Then run:

    docker compose up --build

Use the same local address. Stop the other server first. Docker keeps records in a named volume. To move between stores, export JSON and import it on the other board. The original standalone Shortlist exports are supported too.

## What to try

1. Open a sample posting and add a future reapplication date. Start another application at the same company to see the warning.
2. Paste a posting URL twice with different UTM parameters. The second copy is flagged. Distinct posting URLs let you track separate openings with the same title.
3. Paste a job description and review matched terms. The dictionary in web/rules.js uses explicit keyword patterns. No external model receives the text.
4. Filter by stage, search notes or export a backup. Imports merge records and skip duplicates.

## Design decisions

The browser owns filtering, keyword matching and the ephemeral sample board. ASP.NET Core validates writes to a single personal board. GET /api/board returns jobs and a revision. PUT /api/board requires that revision and returns a new one on success.

PostgreSQL stores the board as one JSONB document. An update checks the revision in the same SQL statement that replaces the document. Two writers using the same revision cannot both succeed. A stale tab gets HTTP 409 and can export its changes before reloading.

This keeps imports atomic and preserves the original backup format. The cost is rewriting the entire board on each change and conflicting even on unrelated edits. The API limits a board to 2,000 postings. Per-job versions and indexed rows would be a better fit for larger, shared workspaces.

**Privacy:** This is a single-user local application without account authentication. Keep the API on loopback. Backups contain plaintext notes and job descriptions. Keep them outside your checkout. The public source contains fictional examples only.

## Tests

Run the client rules with Node.js 24:

    node --test tests/rules.test.mjs

On a fresh disposable instance, set TEST_ORIGIN to http://127.0.0.1:5187 and run npm test. The integration suite writes test records, races two updates and clears its test board. CI builds both containers and runs the suite against an isolated database.

## Roadmap

- Add accessible reminders for approaching cooldown dates.
- Persist stage history for time-to-interview analysis.
- Evaluate opt-in semantic matching against the keyword baseline.

