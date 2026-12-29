# Private release and AWS decision

Status: planning and local rehearsal only. Keep the [public sample](https://harryyang98.github.io/Shortlist/) on GitHub Pages. No private deployments run from GitHub Actions. Do not provision resources, enable paid integrations or purchase a domain without approval.

For the self-hosted option, see [private installation and recovery](private-install.md).

## Topology and operating envelope

```mermaid
flowchart LR
  Visitor --> Pages[GitHub Pages / fictional data]
  Member -->|local port or private tunnel| Web
  subgraph Host [Trusted private host]
    Web[React and ASP.NET Core / loopback] --> Hub[(PostgreSQL hub)]
    Web --> Members[(Separate member databases)]
    Web --> Keys[Protected key directory]
    Worker[In-process scheduler] --> Hub
  end
  Worker -->|optional public GET| Jobicy
  Hub --> Backup[Encrypted off-host dumps]
  Members --> Backup
  Keys --> Escrow[Separate encrypted key backup]
```

Plan for 1–5 people, fewer than 2 simultaneous sessions on average, under 1,000 API reads and 100 writes per day, and one feed pass per six hours. These are planning assumptions. The per-account limit is 2,000 jobs. Budget for a single server outage. This service does not provide high availability.

### Hosting decision

Stay on the existing machine for now, with no incremental cloud bill. For a future private pilot, consider a prebuilt Docker image on a Linux Lightsail general-purpose instance with public IPv4. The [AWS price list](https://aws.amazon.com/lightsail/pricing/) lists 2 GB RAM and 60 GB SSD at USD 12/month. Assume another 20 GB of billable snapshot storage at USD 0.05/GB-month. The resulting **USD 13/month** baseline excludes encrypted off-host backup storage, taxes, region differences, overages and AI. Check prices for the chosen region before purchase. Use a separate cloud budget alert at USD 15. An alert cannot automatically cap the bill.

- Keep the instance firewall closed except for operator-restricted access. Tunnel to loopback. Never publish Postgres, the API port or a public SSH password. Use separate non-superuser PostgreSQL application roles, encrypted disks and protected secret injection before any production launch. The local Compose bootstrap user is unsuitable for public hosting.
- [Render web services](https://render.com/docs/web-services) and [managed PostgreSQL recovery](https://render.com/docs/postgresql-backups) reduce patching work. Verify private ingress, database creation privileges, persistent keys and restore costs. A managed identity provider and enforced TLS are prerequisites for public sign-in.
- Move to a larger machine if sustained memory usage exceeds 75% or the service begins swapping. Measure API latency, backup time and connection counts. Consider RDS for managed recovery and ECS Fargate for independent replicas once single-host recovery is insufficient. Keep one scheduled feed owner. Add SQS only for workloads needing independent retries or isolation. Avoid a separate CDN while Pages handles the public demo.

## Preflight and release

Use a separate project, credentials, data and key directory per environment. Development uses local Compose. CI uses disposable databases and simulated providers only. For a private release:

1. Start from a reviewed merge SHA with passing checks. Build an immutable image for that SHA off the small host. Record the image digest, configuration names, migration numbers and previous known-good digest. Keep AI disabled. Keep employer files read-only. Do not copy credentials or keys into the image.
2. Follow [private account setup](private-accounts.md). Set COMPOSE_PROJECT_NAME=shortlist-private and COMPOSE_FILE=compose.yaml:compose.private.yaml on Linux. Run `docker compose config --quiet`. Validate the restore procedure against a staging copy with synthetic data before any live migration.
3. Stop application writes and the scheduler with `docker compose stop app`. Leave the database up. Take a fresh backup as below. Start only one new instance. Startup applies numbered migrations under a transaction lock. Keep traffic closed on failure. Never edit an applied migration.
4. Run `node ops/check-private.mjs` against loopback. This checks hub health, assets, security headers and denial of anonymous board, application, discovery and resume access. It uses no credentials. Separately verify sign-in, read and export with a disposable canary account and check the feed status. Confirm the original release still exists for rollback.
5. Check health every minute. Investigate three consecutive failures, repeated 5xx or memory restarts, disk usage above 80%, source delay over 12 hours or backup age over 26 hours. Log status and timings only. Exclude headers, credentials, request bodies and resume data. Configure any outbound alarms only after operator approval.
6. Keep releases manual until an approved cloud environment exists. For future deployment automation, scope [GitHub OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws) to the protected production environment and least-privilege role. Require the tested SHA, environment review, read-only build permissions and an isolated deployment job. Add reviewed IaC before creating cloud resources.

## Backup and rollback

Target a 24-hour recovery point and four-hour recovery time. Measure both in drills. During the nightly maintenance window run `bash ops/backup-private.sh /encrypted/shortlist/NEW-DIRECTORY` with a new absolute directory for each run. The script requires Linux, Bash, Docker Compose and sha256sum. It verifies archive catalogs and creates checksums. Dumps contain sensitive data and are not encrypted by the script. Back up the key ring separately while writes remain paused. Keep encrypted copies off host with access controls and a 30-day expiration. Preserve the deletion register separately. Restart only after checking completion.

Rehearse restoration monthly. In a clean isolated cluster with a matching server version and roles, run `node ops/verify-backup.mjs /encrypted/SET shortlist shortlist_member_alpha shortlist_member_beta` with the full expected inventory from independent operator records, create an empty database per archive using its original name and run `pg_restore --exit-on-error --single-transaction -U shortlist -d NAME < NAME.dump` for each. Restore the matching key ring, apply all newer deletions, reconcile monthly spend and keep paid access disabled. Run preflight, verify a known export and confirm deleted credentials fail. CI restores synthetic hub and member archives to an independent cluster and reads protected resumes, career data and letters using a separate restored copy of the synthetic key ring. Checksums detect corruption, not malicious replacement of the manifest. CI does not test off-host key escrow. Keep the private release blocked until an operator has tested a separate encrypted off-site copy, recorded measured data loss and recovery duration, reviewed managed PostgreSQL and verified authentication and deletion records.

On deployment failure, stop the faulty service. If the schema is unchanged, restore the prior image. Otherwise restore the pre-release archives and matching keys to a fresh cluster before switching back. Preserve the failed state for investigation. Reconcile any post-backup writes before reopening. Never force a schema downgrade or route members to the personal database.
