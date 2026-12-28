# Shortlist

A personal job tracker for people who apply to the same companies across multiple hiring cycles. Catch repeat postings, check when you can reapply and see which skills appear in a job description.

[**Try the live demo**](https://harryyang98.github.io/Shortlist/) · [Build checks](https://github.com/harryyang98/Shortlist/actions)

The live demo runs entirely in memory with fictional postings. Click **Interview**, filter by **React**, then use **Reset demo** to start over. No sign-in or database connection is needed.

## React dashboard

The stage chart and skill bars are interactive. Select an interview stage and a skill to see matching roles, or select the centre of the chart to clear both filters. The charts describe the whole board. Each posting contributes at most once per skill. Stage counts are current snapshots, so they do not imply historical conversion rates.

The React and TypeScript client includes the application editor, search, JSON backup tools and separate sample and personal boards. It shares keyword and duplicate rules with the lightweight client.

## Try it locally

With Node.js 24 and the .NET 10 SDK, run from the repository root:

    npm install
    npm run build

    dotnet run --project api --urls http://127.0.0.1:5187

Open the [React dashboard](http://127.0.0.1:5187/dashboard.html). The sample board contains 12 fictional applications. Choose **My board** to use the file-backed store in api/data/board.json. Run one server process per data directory. The [lightweight client](http://127.0.0.1:5187/) also works without npm.

For PostgreSQL and the React + TypeScript stage dashboard, set POSTGRES_PASSWORD in a local .env file to a random alphanumeric value. Then run:

    docker compose up --build

Open [the Docker dashboard](http://127.0.0.1:5187/). Stop the other server first. Docker keeps records in a named volume. To move between stores, export JSON and import it on the other board. The original standalone Shortlist exports are supported too.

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

On a fresh disposable instance, set TEST_ORIGIN to http://127.0.0.1:5187 and run npm test. The integration suite writes test records, races two updates and clears its test board. CI builds both containers and runs the suite against an isolated database. It then runs smoke.mjs with Playwright against Chrome at desktop and mobile widths, checking filters, board isolation and persistence. Use a disposable database for this step as well.

## Roadmap

- Add accessible reminders for approaching cooldown dates.
- Persist stage history for time-to-interview analysis.
- Evaluate opt-in semantic matching against the keyword baseline.
