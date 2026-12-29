# Resume versions and job matching

Open **Details → Resume & job match**. Paste fictional text into the demo. **Compare locally** checks the first mention of each recognized skill and shows the first resume line mentioning it. Required and preferred labels follow simple heading rules. Review each quote for context, including negations. Missing evidence can mean missing vocabulary. Coverage cannot predict hiring outcomes. Editing the comparison posting leaves the saved job unchanged.

## Private library

Enable [relational storage](relational.md) on a trusted, loopback-only instance. Anyone with API access can read all versions. Upload only trusted PDF or DOCX files (3 MiB maximum, PDF up to 20 pages). Extraction runs on the personal server. The application discards the source file. There is no OCR. Check text order, formatting and sensitive details before saving. Paste the text manually if extraction fails.

**Save new version** immediately stores reviewed text in PostgreSQL (up to 50 versions, 50,000 characters each). Reuse the same name to group revisions. **Save details** separately links the selected version to the job. To delete a linked version, first unlink it from every job and save those changes. Protect database files and backups as sensitive plain text. Use a verified full database backup before migration or rollback. A flat board export cannot reconstruct this library.

![Comparison with synthetic documents](resume-match.png)

## Optional analysis

The default is local. GitHub Pages has no upload, library or remote analysis. Set MATCH_PROVIDER to mock on the private server to exercise the request flow using exact line matches. Testing always selects mock.

For optional paid analysis, configure MATCH_PROVIDER=openai and OPENAI_MODEL with an approved model supporting [Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs). Supply SHORTLIST_OPENAI_API_KEY to Compose through a protected environment (OPENAI_API_KEY for direct server execution). Recreate the service. Keep secrets out of source control, frontend builds, diagnostic output and shared Compose configuration dumps. Set provider spending limits before use.

Review and redact both inputs before consenting. Each remote request sends the two displayed texts (up to 20,000 characters each) through the server using the [OpenAI .NET SDK](https://github.com/openai/openai-dotnet). The server requests disabled output storage. Check provider data policies before transferring sensitive information. The consent control assumes a trusted single user and does not authenticate callers.

The server accepts one analysis at a time and checks up to 30 findings against literal source excerpts. These checks cannot establish relevance or completeness. Results are transient. On timeout, unavailable service or unverifiable evidence, use local comparison. CI exercises mock mode without paid calls.
