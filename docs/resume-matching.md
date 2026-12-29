# Resume versions and job matching

Open **Details → Resume & job match**. Paste fictional text into the demo. **Compare locally** checks the first mention of each recognized skill and shows the first resume line mentioning it. Required and preferred labels follow simple heading rules. Review each quote for context, including negations. Missing evidence can mean missing vocabulary. Coverage cannot predict hiring outcomes. Editing the comparison posting leaves the saved job unchanged.

## Private library

Enable [relational storage](relational.md) on a trusted, loopback-only instance. Anyone with API access can read all versions. Upload only trusted PDF or DOCX files (3 MiB maximum, PDF up to 20 pages). Extraction runs on the personal server. The application discards the source file. There is no OCR. Check text order, formatting and sensitive details before saving. Paste the text manually if extraction fails.

**Save new version** immediately stores reviewed text in PostgreSQL (up to 50 versions, 50,000 characters each). Reuse the same name to group revisions. **Save details** separately links the selected version to the job. To delete a linked version, first unlink it from every job and save those changes. Protect database files and backups as sensitive plain text. Use a verified full database backup before migration or rollback. A flat board export cannot reconstruct this library.

![Comparison with synthetic documents](resume-match.png)

## Optional analysis (off by default)

Local comparison works independently. GitHub Pages has no upload, library, API credentials or remote analysis. The personal service requires relational storage. For free simulation set MATCH_PROVIDER=mock. Testing blocks all paid requests. Mock uses exact line matches and simulates 1,000 input and 500 output tokens on a separate ledger.

Paid analysis requires all of these settings at the same time, even for existing installations.

- ENABLE_AI_MATCHING=true
- MATCH_PROVIDER=openai
- OPENAI_MODEL=gpt-5.4-mini-2026-03-17
- SHORTLIST_OPENAI_API_KEY supplied to Compose through a protected environment (OPENAI_API_KEY for direct server execution).

Keep the flag false unless you explicitly choose paid use. Recreate the service after changing configuration. To turn it off again set ENABLE_AI_MATCHING=false, remove the key and recreate the service. This discards the memory cache. Avoid sharing Compose configuration dumps. Check current pricing and set independent provider spending controls before activation.

Review and redact both fields before consenting to each analysis. On a miss the server sends both texts (up to 20,000 characters each) using the [OpenAI .NET SDK](https://github.com/openai/openai-dotnet) with output storage disabled. Check provider data policies before transferring sensitive information. Consent assumes a trusted single user. It cannot authenticate callers.

The server verifies literal sources for up to 30 findings. Review required gaps first. Quote checks cannot establish relevance or completeness. On timeout or unverifiable evidence use local comparison.

## Cache and monthly budget

- Only validated results enter a per-process cache (64 entries, one hour absolute expiration). The key hashes the exact posting and resume, provider, model and prompt revision. Changing either text causes a miss. Restart or successful resume deletion clears the cache. Excerpts may remain in process memory. The budget table contains no text or hashes.
- Cache hits require consent but bypass reservation and external calls. A single process handles one new analysis at a time. Concurrent misses may return 429. Separate processes can miss independently and share the database budget.
- Each UTC calendar month has a $5 cap per database for paid matching. PostgreSQL reserves before dispatch. At the pinned [standard text rates](https://developers.openai.com/api/docs/models/gpt-5.4-mini) of $0.75 and $4.50 per million input and output tokens, the conservative reservation is $0.3135 (400,000 context tokens plus 3,000 output tokens). HTTP 402 means the remaining balance cannot cover this reservation. Cached and local comparisons still work.
- SDK retries are disabled. Usage settles against the original UTC month in whole microdollars rounded up, even for rejected output. We charge cached provider input at the full rate. Unknown usage, timeouts and crashes can leave the full hold until month end. Refresh the panel by reopening job details for the latest balance.
- This application limit excludes taxes, pricing changes and other services using the key. Restoring an older database or reverting to legacy storage can separate the application from its ledger. Disable paid matching before a restore or rollback and reconcile the current month before reenabling it. Back up the database before migration 004.
