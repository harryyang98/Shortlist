using Npgsql;
using System.Text.Json;

class Discovery(Accounts accounts, NpgsqlDataSource db, IConfiguration config, IWebHostEnvironment env, ILogger<Discovery> log) : BackgroundService
{
    readonly Dictionary<string, string?> feeds = Sources(config, env);
    readonly SemaphoreSlim refresh = new(0, 1);

    // Wake the single worker. Sync still claims only due feeds and respects retry delays.
    public void RequestRefresh()
    {
        lock (refresh)
            if (refresh.CurrentCount == 0) refresh.Release();
    }
    static Dictionary<string, string?> Sources(IConfiguration config, IWebHostEnvironment env)
    {
        var sources = new Dictionary<string, string?>();
        if (config["EMPLOYER_FEED"] is { Length: > 0 } file) sources["Employer"] = file;
        if (env.IsEnvironment("Testing"))
        {
            if (config["JOBICY_FIXTURE"] is { Length: > 0 } fixture) sources["Jobicy"] = fixture;
        }
        else if (config["JOBICY_ENABLED"] == "true") sources["Jobicy"] = null;
        return sources;
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            foreach (var (source, file) in feeds)
            {
                if (file == null && DateTime.UtcNow.Minute == 0) continue;
                try { await Sync(source, file, ct); }
                catch (Exception ex) when (!ct.IsCancellationRequested)
                { log.LogWarning("Discovery unavailable for {Source}: {Kind}", source, ex.GetType().Name); }
            }
            var sources = new HashSet<string>();
            foreach (var database in accounts.Enabled ? accounts.Databases : new[] { db })
            {
                try
                {
                    foreach (var watch in await Watchlist.Read(database, ct)) sources.Add(watch.Source);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested) { log.LogWarning("Watchlist unavailable: {Kind}", ex.GetType().Name); }
            }
            foreach (var source in sources)
            {
                try
                {
                    var fixture = env.IsEnvironment("Testing") ? Path.Combine(config["BOARD_FIXTURES"] ?? "fixtures",
                        source.StartsWith("Ashby:") ? "ashby.json" : source.StartsWith("Greenhouse:") ? "greenhouse.json" : "lever.json") : null;
                    await Sync(source, fixture, ct);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested) { log.LogWarning("Company sync failed: {Kind}", ex.GetType().Name); }
            }
            await refresh.WaitAsync(env.IsEnvironment("Testing") ? TimeSpan.FromSeconds(1) : TimeSpan.FromMinutes(1), ct);
        }
    }

    async Task Sync(string source, string? file, CancellationToken ct)
    {
        await using var claim = db.CreateCommand("""
            INSERT INTO shortlist.feed_runs AS f(source,next_run,state)
            VALUES ($1,now()+interval '65 minutes','Refreshing')
            ON CONFLICT(source) DO UPDATE SET next_run=excluded.next_run,state=excluded.state
            WHERE f.next_run <= now() RETURNING failures
            """);
        claim.Parameters.AddWithValue(source);
        if (await claim.ExecuteScalarAsync(ct) is not int failures) return;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromMinutes(3));
            await using var ids = db.CreateCommand("""
                SELECT ARRAY(SELECT external_id FROM shortlist.openings
                WHERE source=$1 AND NOT closed AND (expires IS NULL OR expires>now())
                ORDER BY last_seen DESC LIMIT 1000)
                """);
            ids.Parameters.AddWithValue(source);
            var company = source.Contains(':');
            var snapshot = company ? await CompanyBoards.Fetch(source, file, timeout.Token) : await JobFeeds.Fetch(source, file, (string[])(await ids.ExecuteScalarAsync(ct))!, timeout.Token);
            await using var batch = db.CreateBatch();
            if (company)
            {
                var expire = new NpgsqlBatchCommand("UPDATE shortlist.openings SET closed=true WHERE source=$1 AND NOT closed");
                expire.Parameters.AddWithValue(source);
                batch.BatchCommands.Add(expire);
            }
            foreach (var j in snapshot.Jobs)
            {
                var insert = new NpgsqlBatchCommand("""
                    INSERT INTO shortlist.openings(source,external_id,listing,published,expires)
                    VALUES ($1,$2,$3::jsonb,$4,$5::timestamptz)
                    ON CONFLICT(source,external_id) DO UPDATE SET listing=excluded.listing,
                    published=CASE WHEN $6 THEN shortlist.openings.published ELSE excluded.published END,expires=excluded.expires,last_seen=now(),closed=false
                    """);
                insert.Parameters.AddWithValue(source);
                insert.Parameters.AddWithValue(j.Id);
                insert.Parameters.AddWithValue(JsonSerializer.Serialize(j, JsonSerializerOptions.Web));
                insert.Parameters.AddWithValue(j.Published.UtcDateTime);
                insert.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.TimestampTz, (object?)j.Expires?.UtcDateTime ?? DBNull.Value);
                insert.Parameters.AddWithValue(j.DateUnknown);
                batch.BatchCommands.Add(insert);
            }
            var close = new NpgsqlBatchCommand("UPDATE shortlist.openings SET closed=true WHERE source=$1 AND external_id=ANY($2)");
            close.Parameters.AddWithValue(source);
            close.Parameters.AddWithValue(snapshot.Closed.ToArray());
            batch.BatchCommands.Add(close);
            batch.BatchCommands.Add(new("DELETE FROM shortlist.openings WHERE last_seen < now()-interval '45 days'"));
            var done = new NpgsqlBatchCommand("""
                UPDATE shortlist.feed_runs SET state='Ready', failures=0,last_success=now(),
                next_run=now()+interval '6 hours' WHERE source=$1
                """);
            done.Parameters.AddWithValue(source);
            batch.BatchCommands.Add(done);
            await batch.ExecuteNonQueryAsync(timeout.Token);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            var wait = TimeSpan.FromMinutes(65 * (1 << Math.Min(failures, 4)));
            if (ex is FeedThrottle throttle && throttle.Delay > wait) wait = throttle.Delay;
            await using var retry = db.CreateCommand("""
                UPDATE shortlist.feed_runs SET state='Retry scheduled', failures=failures+1,
                next_run=now()+$2 WHERE source=$1
                """);
            retry.Parameters.AddWithValue(source);
            retry.Parameters.AddWithValue(wait);
            await retry.ExecuteNonQueryAsync(ct);
            throw;
        }
    }

    public static async Task<IResult> List(Workspace workspace, NpgsqlDataSource db, IConfiguration config, IWebHostEnvironment env, CancellationToken ct)
    {
        var watches = await Watchlist.Read(workspace.Db, ct);
        var watched = watches.ToDictionary(w => w.Source);
        var sources = Sources(config, env).Keys.Concat(watched.Keys).ToArray();
        await using var batch = db.CreateBatch();
        var runs = new NpgsqlBatchCommand("SELECT source,state,last_success,next_run FROM shortlist.feed_runs WHERE source=ANY($1)");
        runs.Parameters.AddWithValue(sources);
        batch.BatchCommands.Add(runs);
        var cmd = new NpgsqlBatchCommand("""
            SELECT source,listing::text,first_seen,last_seen FROM (
                SELECT source,listing,first_seen,last_seen,published,external_id,
                    row_number() OVER(PARTITION BY source ORDER BY published DESC,external_id) AS position
                FROM shortlist.openings
                WHERE source=ANY($1) AND NOT closed AND (expires IS NULL OR expires>now())
                AND last_seen>now()-interval '30 days'
            ) recent ORDER BY position,published DESC,source LIMIT 500
            """);
        cmd.Parameters.AddWithValue(sources);
        batch.BatchCommands.Add(cmd);
        await using var reader = await batch.ExecuteReaderAsync(ct);
        var feeds = new List<object>();
        var jobs = new List<object>();
        while (await reader.ReadAsync(ct))
            feeds.Add(new { source = reader.GetString(0), state = reader.GetString(1), last = reader.IsDBNull(2) ? (DateTime?)null : reader.GetDateTime(2), next = reader.GetDateTime(3) });
        await reader.NextResultAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var source = reader.GetString(0);
            var opening = JsonSerializer.Deserialize<Opening>(reader.GetString(1), JsonSerializerOptions.Web)!;
            var first = reader.GetDateTime(2);
            if (watched.TryGetValue(source, out var watch))
            {
                opening = opening with { Company = watch.Company };
                if (first < watch.Added) first = watch.Added;
            }
            jobs.Add(new { source, opening, first, seen = reader.GetDateTime(3) });
        }
        await reader.CloseAsync();
        var ranking = await Watchlist.Personal(workspace, jobs, ct);
        return Results.Ok(new { sources, feeds, jobs, watches, ranking });
    }
}
