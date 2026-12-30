using System.Text.Json;
using Npgsql;

record ApplicationRow(Guid Id, long Version, Job Job, DateTime CreatedAt, DateTime UpdatedAt, JsonElement History, DateOnly? Rejected, bool RoleOnly, JsonElement Rounds, Guid? ResumeId, int? CooldownMonths, JsonElement Tasks, DateOnly? Submitted, DateOnly? Deadline,string Channel,string ReferenceCode,string Referral,JsonElement Packets,JsonElement Communications,Guid? PriorApplication,Readiness? Readiness);
record ApplicationList(Guid Revision, ApplicationRow[] Items);
record ImportRequest(Guid Revision, Job[] Jobs);

static class Applications
{
    public static async Task<ApplicationRow[]> Read(NpgsqlConnection db, CancellationToken ct, Guid? id = null, Query? query = null)
    {
        query ??= new();
        // Conversion depends on order, including repeated stages.
        var history = "(SELECT stage,occurred_at,version,rejection_date FROM shortlist.history WHERE application_id=a.id)";
        var details = query.Dashboard ? "" : "'notes',i.notes,'outcome',i.outcome,";
        await using var command = new NpgsqlCommand($"""
            WITH page AS MATERIALIZED (
                SELECT a.*, c.name FROM shortlist.applications a JOIN shortlist.companies c ON c.id=a.company_id
                WHERE ($1::uuid IS NULL OR a.id=$1) AND ($2::text IS NULL OR a.stage=$2)
                  AND ($3::text IS NULL OR strpos(lower(c.name || ' ' || a.role || ' ' || a.notes),lower($3))>0)
                ORDER BY a.position DESC LIMIT $4 OFFSET $5
            )
            SELECT a.id,a.version,a.name,a.role,a.url,a.stage,coalesce(to_char(a.reapply_on,'YYYY-MM-DD'),''),
                   a.jd,a.notes,a.created_at,a.updated_at,
                   (SELECT jsonb_agg(jsonb_build_object('stage',h.stage,'at',h.occurred_at,'rejectionDate',h.rejection_date) ORDER BY h.version)
                    FROM {history} h)::text,a.rejected_on,a.role_only,
                   coalesce((SELECT jsonb_agg(jsonb_build_object('kind',i.kind,'date',i.scheduled_on,'status',i.status,
                     {details}'followUp',i.follow_up,'due',i.due_on,'done',i.follow_up_done,'meeting',i.meeting) ORDER BY i.round)
                   FROM shortlist.interviews i WHERE i.application_id=a.id),'[]')::text,a.resume_id,a.cooldown_months,a.tasks::text,a.submitted_on,a.deadline,a.channel,a.reference_code,a.referral,
                   coalesce((SELECT jsonb_agg(p.metadata || jsonb_build_object('version',p.version,'recorded',p.recorded_at) ORDER BY p.version) FROM shortlist.packets p WHERE p.application_id=a.id),'[]')::text,a.communications::text,a.prior_application,a.readiness::text
            FROM page a ORDER BY a.position DESC
            """, db);
        command.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Uuid, (object?)id ?? DBNull.Value);
        command.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Text, (object?)query.Stage ?? DBNull.Value);
        command.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Text, (object?)query.Search ?? DBNull.Value);
        command.Parameters.AddWithValue(query.Limit ?? Limits.Current.Jobs);
        command.Parameters.AddWithValue(query.Offset ?? 0);
        await using var reader = await command.ExecuteReaderAsync(ct);
        var rows = new List<ApplicationRow>();
        while (await reader.ReadAsync(ct))
            rows.Add(new(reader.GetGuid(0), reader.GetInt64(1),
                new(reader.GetString(2), reader.GetString(3), reader.GetString(4), reader.GetString(5),
                    reader.GetString(6), reader.GetString(7), reader.GetString(8)),
                reader.GetDateTime(9), reader.GetDateTime(10), JsonSerializer.Deserialize<JsonElement>(reader.GetString(11)), reader.IsDBNull(12) ? null : reader.GetFieldValue<DateOnly>(12), reader.GetBoolean(13), JsonSerializer.Deserialize<JsonElement>(reader.GetString(14)), reader.IsDBNull(15) ? null : reader.GetGuid(15), reader.IsDBNull(16) ? null : reader.GetInt32(16), JsonSerializer.Deserialize<JsonElement>(reader.GetString(17)), reader.IsDBNull(18) ? null : reader.GetFieldValue<DateOnly>(18),reader.IsDBNull(19)?null:reader.GetFieldValue<DateOnly>(19),reader.GetString(20),reader.GetString(21),reader.GetString(22),JsonSerializer.Deserialize<JsonElement>(reader.GetString(23)),JsonSerializer.Deserialize<JsonElement>(reader.GetString(24)),reader.IsDBNull(25)?null:reader.GetGuid(25),
                reader.IsDBNull(26) ? null : JsonSerializer.Deserialize<Readiness>(reader.GetString(26), JsonSerializerOptions.Web)));
        return rows.ToArray();
    }

    public record Query(string? Stage = null, string? Search = null, int? Limit = null, int? Offset = null, bool Dashboard = false);

    public static async Task<ApplicationList> List(NpgsqlDataSource source, CancellationToken ct, Query? query = null)
    {
        await using var db = await source.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var revision = (Guid)(await new NpgsqlCommand("SELECT revision FROM shortlist.state", db).ExecuteScalarAsync(ct))!;
        return new(revision, await Read(db, ct, query: query));
    }

    static string Tag(long version) => $"\"{version}\"";
    public static void MapApplications(this WebApplication app)
    {
        app.MapPackets();
        var routes = app.MapGroup("/api/v1/applications");
        routes.MapGet("/", async (Workspace workspace, string? stage, string? search, int? offset, int? limit, CancellationToken ct) =>
        {
            if (offset < 0 || limit is < 1 or > 2000) return Results.BadRequest();
            return Results.Ok(await List(workspace.Db, ct, new(stage, search, limit, offset)));
        });
        routes.MapGet("/{id:guid}", async (Guid id, HttpResponse response, Workspace workspace, CancellationToken ct) =>
        {
            await using var db = await workspace.Db.OpenConnectionAsync(ct);
            var row = (await Read(db, ct, id)).SingleOrDefault();
            if (row == null) return Results.NotFound();
            response.Headers.ETag = Tag(row.Version);
            return Results.Ok(row);
        });
        routes.MapPut("/{id:guid}/readiness", Readiness.Save);
        routes.MapPut("/{id:guid}/tracking", Tracking.Save);
        routes.MapPost("/", (Job job, HttpContext ctx, Workspace workspace, CancellationToken ct) => Write(workspace, ctx, null, [job], null, ct));
        routes.MapPost("/import", (ImportRequest batch, HttpContext ctx, Workspace workspace, CancellationToken ct) =>
            batch.Jobs is not { Length: > 0 } ? Task.FromResult(Results.BadRequest()) : Write(workspace, ctx, null, batch.Jobs, batch.Revision, ct));
        routes.MapPut("/{id:guid}", (Guid id, Job job, HttpContext ctx, Workspace workspace, CancellationToken ct) => Write(workspace, ctx, id, [job], null, ct));
        routes.MapDelete("/{id:guid}", (Guid id, HttpContext ctx, Workspace workspace, CancellationToken ct) => Write(workspace, ctx, id, [], null, ct));
    }

    // Existing descriptions and notes are immutable on other rows. Only their escaped
    // byte counts participate in validation. PostgreSQL to_json includes two quotes per string.
    internal record ValidationRow(Guid Id, long Version, DateOnly? Rejected, Job Job, int TextBytes, int? CooldownMonths);

    internal static async Task<List<ValidationRow>> ValidationRows(NpgsqlConnection db, CancellationToken ct, Guid? onlyId = null)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT a.id,a.version,a.rejected_on,c.name,a.role,a.url,a.stage,coalesce(to_char(a.reapply_on,'YYYY-MM-DD'),''),
                octet_length(to_json(a.jd)::text)+octet_length(to_json(a.notes)::text)-4,a.cooldown_months
            FROM shortlist.applications a JOIN shortlist.companies c ON c.id=a.company_id
            WHERE $1::uuid IS NULL OR a.id=$1
            """, db);
        cmd.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Uuid, (object?)onlyId ?? DBNull.Value);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        var result = new List<ValidationRow>();
        while (await reader.ReadAsync(ct))
            result.Add(new(reader.GetGuid(0), reader.GetInt64(1), reader.IsDBNull(2) ? null : reader.GetFieldValue<DateOnly>(2),
                new(reader.GetString(3),reader.GetString(4),reader.GetString(5),reader.GetString(6),reader.GetString(7),"",""),reader.GetInt32(8), reader.IsDBNull(9) ? null : reader.GetInt32(9)));
        return result;
    }

    internal static void Revisions(HttpResponse response, Guid previous, Guid revision)
    {
        response.Headers["X-Shortlist-Previous"] = previous.ToString();
        response.Headers["X-Shortlist-Revision"] = revision.ToString();
    }

    // Serialize validation of the bounded local board, but compare versions only on the affected row.
    static async Task<IResult> Write(Workspace workspace, HttpContext ctx, Guid? id, Job[] incoming, Guid? importRevision, CancellationToken ct)
    {
        await using var db = await workspace.Db.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(ct);
        var revision = (Guid)(await new NpgsqlCommand("SELECT revision FROM shortlist.state FOR UPDATE", db).ExecuteScalarAsync(ct))!;
        if (importRevision.HasValue && importRevision != revision) return Results.Conflict();
        var rows = await ValidationRows(db, ct, incoming.Length == 0 ? id : null);
        var old = rows.SingleOrDefault(r => r.Id == id);
        if (id.HasValue)
        {
            if (old == null) return Results.NotFound();
            if (ctx.Request.Headers.IfMatch.Count == 0) return Results.Problem(statusCode: 428, title: "If-Match required.");
            if (ctx.Request.Headers.IfMatch.ToString() != Tag(old.Version)) return Results.StatusCode(412);
        }
        var today = Lifecycle.Today(ctx.Request);
        var rejected = old?.Rejected;
        var months = old?.CooldownMonths;
        if (!importRevision.HasValue && incoming.Length == 1 && incoming[0] is { } edit)
        {
            if (edit.Until != old?.Job.Until) months = null;
            if (edit.Stage != old?.Job.Stage)
            {
                if (edit.Stage != null && StageKey.Kind(edit.Stage) == "Rejected")
                {
                    rejected ??= today;
                    if (rejected > today)
                        return Results.ValidationProblem(new Dictionary<string, string[]> { ["jobs[0].stage"] = ["Correct the future rejection date in details first."] });
                }
                else if (edit.Stage != null && StageKey.Kind(edit.Stage) != "Closed" && (rejected.HasValue || (old != null && StageKey.Kind(old.Job.Stage) == "Rejected")))
                {
                    if (!Lifecycle.Confirmed(ctx.Request))
                        return Results.ValidationProblem(new Dictionary<string, string[]> { ["jobs[0].stage"] = ["Confirm reopening this application."] });
                    rejected = null;
                    if (months.HasValue) incoming[0] = edit with { Until = "" };
                    months = null;
                }
            }
            if (rejected.HasValue && incoming[0].Until != "" &&
                DateOnly.TryParseExact(incoming[0].Until, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.None, out var until) && until < rejected)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["jobs[0].until"] = ["Eligibility cannot precede rejection. Edit the reapply date first."] });
        }
        var next = new Board(Guid.NewGuid(), incoming.Concat(rows.Where(r => r.Id != id).Select(r => r.Job)).ToArray());
        if (BoardValidation.Check(next) is { } error)
            return Results.ValidationProblem(new Dictionary<string, string[]> { { error.Field, [error.Message] } });
        if (incoming.Length != 0 && BoardBytes.Total(next.Jobs) + rows.Where(r => r.Id != id).Sum(r => r.TextBytes) > Limits.Current.Bytes &&
            (old == null || BoardBytes.Size(incoming[0]) >= BoardBytes.Size(old.Job) + old.TextBytes))
            return Results.StatusCode(413);
        if (!await StageSettings.Known(db, incoming, ct))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["stage"] = ["Unknown stage. Reload My board."] });
        Guid? created = null;
        if (incoming.Length == 0)
        {
            await using var remove = new NpgsqlCommand("DELETE FROM shortlist.applications WHERE id=$1", db);
            remove.Parameters.AddWithValue(id!.Value);
            await remove.ExecuteNonQueryAsync(ct);
        }
        foreach (var job in incoming.Reverse())
        {
            var sql = old == null ? """
                INSERT INTO shortlist.applications(company_id,role,url,stage,reapply_on,jd,notes,rejected_on,cooldown_months,deadline,prior_application,resume_id)
                VALUES ((SELECT id FROM shortlist.companies WHERE name=$1),$2,$3,$4,nullif($5,'')::date,$6,$7,$8,$9,$10,$11,$12)
                """ : """
                UPDATE shortlist.applications SET company_id=(SELECT id FROM shortlist.companies WHERE name=$1),
                role=$2,url=$3,stage=$4,reapply_on=nullif($5,'')::date,jd=$6,notes=$7,rejected_on=$8,cooldown_months=$9,
                updated_at=clock_timestamp(),version=version+1 WHERE id=$10
                """;
            await using var company = new NpgsqlCommand("INSERT INTO shortlist.companies(name) VALUES($1) ON CONFLICT DO NOTHING", db);
            company.Parameters.AddWithValue(job.Company);
            await company.ExecuteNonQueryAsync(ct);
            await using var save = new NpgsqlCommand(sql + " RETURNING id", db);
            foreach (var value in new[] { job.Company, job.Role, job.Url, job.Stage, job.Until, job.Jd, job.Notes }) save.Parameters.AddWithValue(value);
            Lifecycle.BindDates(save, rejected, months);
            if (old != null) save.Parameters.AddWithValue(old.Id);
            else
            {
                DateOnly? deadline = null;
                if (!importRevision.HasValue && ctx.Request.Query.TryGetValue("deadline", out var raw))
                {
                    if (!DateOnly.TryParseExact(raw.ToString(),"yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.None,out var date)) return Results.BadRequest();
                    deadline = date;
                }
                save.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Date,(object?)deadline ?? DBNull.Value);
                Guid? prior=null;
                if(!importRevision.HasValue && ctx.Request.Query.TryGetValue("prior",out var previous)){
                    if(!Guid.TryParse(previous.ToString(),out var key))return Results.BadRequest();
                    var source=rows.SingleOrDefault(r=>r.Id==key);
                    if(source==null || StageKey.Kind(source.Job.Stage) is not ("Rejected" or "Closed")
                        || !job.Company.Trim().Equals(source.Job.Company.Trim(),StringComparison.OrdinalIgnoreCase))return Results.Conflict();
                    prior=key;
                }
                save.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Uuid,(object?)prior??DBNull.Value);
                Guid? resume = null;
                if (!importRevision.HasValue && ctx.Request.Query.TryGetValue("resume", out var version))
                {
                    if (StageKey.Kind(job.Stage) != "Saved" || !Guid.TryParse(version.ToString(), out var resumeId))
                        return Results.BadRequest();
                    await using var check = new NpgsqlCommand("SELECT id FROM shortlist.resumes WHERE id=$1 FOR KEY SHARE", db);
                    check.Parameters.AddWithValue(resumeId);
                    if (await check.ExecuteScalarAsync(ct) == null) return Results.Conflict();
                    resume = resumeId;
                }
                save.Parameters.AddWithValue(NpgsqlTypes.NpgsqlDbType.Uuid, (object?)resume ?? DBNull.Value);
            }
            created = (Guid)(await save.ExecuteScalarAsync(ct))!;
            if (!importRevision.HasValue && StageKey.Kind(job.Stage)=="Applied" && job.Stage!=old?.Job.Stage) await Packets.Capture(db,workspace,created.Value,false,ct);
            if (old != null && StageKey.Kind(old.Job.Stage)!="Saved" && StageKey.Kind(job.Stage)=="Saved")
            {
                await using var correct=new NpgsqlCommand("""
                    UPDATE shortlist.applications SET submitted_on=NULL WHERE id=$1;
                    UPDATE shortlist.packets SET metadata=metadata || '{"voided":true}'::jsonb WHERE application_id=$1
                    """,db);
                correct.Parameters.AddWithValue(old.Id);
                await correct.ExecuteNonQueryAsync(ct);
            }
            if (job.Stage != old?.Job.Stage) await Lifecycle.Record(db, created.Value, importRevision.HasValue, ct);
        }
        await using var bump = new NpgsqlCommand("UPDATE shortlist.state SET revision=$1", db);
        bump.Parameters.AddWithValue(next.Revision);
        await bump.ExecuteNonQueryAsync(ct);
        var dashboard = ctx.Request.Headers["X-Shortlist-View"] == "dashboard";
        ApplicationRow? result = created.HasValue && !importRevision.HasValue
            ? (await Read(db, ct, created, new(Dashboard: dashboard))).Single() : null;
        await tx.CommitAsync(ct);
        Revisions(ctx.Response, revision, next.Revision);
        if (result == null) return Results.NoContent();
        ctx.Response.Headers.ETag = Tag(result.Version);
        return old == null ? Results.Created("/api/v1/applications/" + result.Id, result) : Results.Ok(result);
    }
}
