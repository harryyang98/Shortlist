using System.Text.Json;
using Npgsql;

record ApplicationRow(Guid Id, long Version, Job Job, DateTime CreatedAt, DateTime UpdatedAt, JsonElement History, DateOnly? Rejected, bool RoleOnly, JsonElement Rounds, Guid? ResumeId);
record ApplicationList(Guid Revision, ApplicationRow[] Items);
record ImportRequest(Guid Revision, Job[] Jobs);

static class Applications
{
    public static async Task<ApplicationRow[]> Read(NpgsqlConnection db, CancellationToken ct, Guid? id = null)
    {
        await using var command = new NpgsqlCommand("""
            SELECT a.id,a.version,c.name,a.role,a.url,a.stage,coalesce(to_char(a.reapply_on,'YYYY-MM-DD'),''),
                   a.jd,a.notes,a.created_at,a.updated_at,
                   (SELECT jsonb_agg(jsonb_build_object('stage',h.stage,'at',h.occurred_at) ORDER BY h.version)
                    FROM shortlist.history h WHERE h.application_id=a.id)::text,a.rejected_on,a.role_only,
                   coalesce((SELECT jsonb_agg(jsonb_build_object('kind',i.kind,'date',i.scheduled_on,'status',i.status,
                     'notes',i.notes,'outcome',i.outcome,'followUp',i.follow_up,'due',i.due_on) ORDER BY i.round)
                   FROM shortlist.interviews i WHERE i.application_id=a.id),'[]')::text,a.resume_id
            FROM shortlist.applications a JOIN shortlist.companies c ON c.id=a.company_id
            """ + (id.HasValue ? " WHERE a.id=$1" : "") + " ORDER BY a.position DESC", db);
        if (id.HasValue) command.Parameters.AddWithValue(id.Value);
        await using var reader = await command.ExecuteReaderAsync(ct);
        var rows = new List<ApplicationRow>();
        while (await reader.ReadAsync(ct))
            rows.Add(new(reader.GetGuid(0), reader.GetInt64(1),
                new(reader.GetString(2), reader.GetString(3), reader.GetString(4), reader.GetString(5),
                    reader.GetString(6), reader.GetString(7), reader.GetString(8)),
                reader.GetDateTime(9), reader.GetDateTime(10), JsonSerializer.Deserialize<JsonElement>(reader.GetString(11)), reader.IsDBNull(12) ? null : reader.GetFieldValue<DateOnly>(12), reader.GetBoolean(13), JsonSerializer.Deserialize<JsonElement>(reader.GetString(14)), reader.IsDBNull(15) ? null : reader.GetGuid(15)));
        return rows.ToArray();
    }

    public static async Task<ApplicationList> List(NpgsqlDataSource source, CancellationToken ct)
    {
        await using var db = await source.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(System.Data.IsolationLevel.RepeatableRead, ct);
        var revision = (Guid)(await new NpgsqlCommand("SELECT revision FROM shortlist.state", db).ExecuteScalarAsync(ct))!;
        return new(revision, await Read(db, ct));
    }

    static string Tag(long version) => $"\"{version}\"";
    public static void MapApplications(this WebApplication app)
    {
        var routes = app.MapGroup("/api/v1/applications");
        routes.MapGet("/", async (Workspace workspace, string? stage, string? search, int? offset, int? limit, CancellationToken ct) =>
        {
            if (offset < 0 || limit is < 1 or > 2000) return Results.BadRequest();
            var list = await List(workspace.Db, ct);
            var filtered = list.Items.Where(r => (stage == null || r.Job.Stage == stage) &&
                (search == null || (r.Job.Company + " " + r.Job.Role + " " + r.Job.Notes).Contains(search, StringComparison.OrdinalIgnoreCase)));
            return Results.Ok(list with { Items = filtered.Skip(offset ?? 0).Take(limit ?? Limits.Current.Jobs).ToArray() });
        });
        routes.MapGet("/{id:guid}", async (Guid id, HttpResponse response, Workspace workspace, CancellationToken ct) =>
        {
            await using var db = await workspace.Db.OpenConnectionAsync(ct);
            var row = (await Read(db, ct, id)).SingleOrDefault();
            if (row == null) return Results.NotFound();
            response.Headers.ETag = Tag(row.Version);
            return Results.Ok(row);
        });
        routes.MapPut("/{id:guid}/tracking", Tracking.Save);
        routes.MapPost("/", (Job job, HttpContext ctx, Workspace workspace, CancellationToken ct) => Write(workspace.Db, ctx, null, [job], null, ct));
        routes.MapPost("/import", (ImportRequest batch, HttpContext ctx, Workspace workspace, CancellationToken ct) =>
            batch.Jobs is not { Length: > 0 } ? Task.FromResult(Results.BadRequest()) : Write(workspace.Db, ctx, null, batch.Jobs, batch.Revision, ct));
        routes.MapPut("/{id:guid}", (Guid id, Job job, HttpContext ctx, Workspace workspace, CancellationToken ct) => Write(workspace.Db, ctx, id, [job], null, ct));
        routes.MapDelete("/{id:guid}", (Guid id, HttpContext ctx, Workspace workspace, CancellationToken ct) => Write(workspace.Db, ctx, id, [], null, ct));
    }

    // Serialize validation of the bounded local board, but compare versions only on the affected row.
    static async Task<IResult> Write(NpgsqlDataSource source, HttpContext ctx, Guid? id, Job[] incoming, Guid? importRevision, CancellationToken ct)
    {
        await using var db = await source.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(ct);
        var revision = (Guid)(await new NpgsqlCommand("SELECT revision FROM shortlist.state FOR UPDATE", db).ExecuteScalarAsync(ct))!;
        if (importRevision.HasValue && importRevision != revision) return Results.Conflict();
        var rows = await Read(db, ct);
        var old = rows.SingleOrDefault(r => r.Id == id);
        if (id.HasValue)
        {
            if (old == null) return Results.NotFound();
            if (ctx.Request.Headers.IfMatch.Count == 0) return Results.Problem(statusCode: 428, title: "If-Match required.");
            if (ctx.Request.Headers.IfMatch.ToString() != Tag(old.Version)) return Results.StatusCode(412);
        }
        if (old?.Rejected is DateOnly rejection && incoming.Length == 1 &&
            DateOnly.TryParseExact(incoming[0].Until, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var until) && until < rejection)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["jobs[0].until"] = ["Eligibility cannot precede rejection."] });
        var next = new Board(Guid.NewGuid(), incoming.Concat(rows.Where(r => r.Id != id).Select(r => r.Job)).ToArray());
        if (BoardValidation.Check(next) is { } error)
            return Results.ValidationProblem(new Dictionary<string, string[]> { { error.Field, [error.Message] } });
        if (incoming.Length != 0 && BoardBytes.Total(next.Jobs) > Limits.Current.Bytes &&
            (old == null || BoardBytes.Size(incoming[0]) >= BoardBytes.Size(old.Job)))
            return Results.StatusCode(413);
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
                INSERT INTO shortlist.applications(company_id,role,url,stage,reapply_on,jd,notes)
                VALUES ((SELECT id FROM shortlist.companies WHERE name=$1),$2,$3,$4,nullif($5,'')::date,$6,$7)
                """ : """
                UPDATE shortlist.applications SET company_id=(SELECT id FROM shortlist.companies WHERE name=$1),
                role=$2,url=$3,stage=$4,reapply_on=nullif($5,'')::date,jd=$6,notes=$7,
                updated_at=clock_timestamp(),version=version+1 WHERE id=$8
                """;
            await using var company = new NpgsqlCommand("INSERT INTO shortlist.companies(name) VALUES($1) ON CONFLICT DO NOTHING", db);
            company.Parameters.AddWithValue(job.Company);
            await company.ExecuteNonQueryAsync(ct);
            await using var save = new NpgsqlCommand(sql + " RETURNING id", db);
            foreach (var value in new[] { job.Company, job.Role, job.Url, job.Stage, job.Until, job.Jd, job.Notes }) save.Parameters.AddWithValue(value);
            if (old != null) save.Parameters.AddWithValue(old.Id);
            created = (Guid)(await save.ExecuteScalarAsync(ct))!;
            if (job.Stage != old?.Job.Stage)
            {
                await using var history = new NpgsqlCommand("""
                    INSERT INTO shortlist.history(application_id,version,stage,occurred_at)
                    SELECT id,version,stage,CASE WHEN $2 THEN NULL ELSE clock_timestamp() END FROM shortlist.applications WHERE id=$1
                    """, db);
                history.Parameters.AddWithValue(created.Value);
                history.Parameters.AddWithValue(importRevision.HasValue);
                await history.ExecuteNonQueryAsync(ct);
            }
        }
        await using var bump = new NpgsqlCommand("UPDATE shortlist.state SET revision=$1", db);
        bump.Parameters.AddWithValue(next.Revision);
        await bump.ExecuteNonQueryAsync(ct);
        ApplicationRow? result = created.HasValue && !importRevision.HasValue ? (await Read(db, ct, created)).Single() : null;
        await tx.CommitAsync(ct);
        if (result == null) return Results.NoContent();
        ctx.Response.Headers.ETag = Tag(result.Version);
        return old == null ? Results.Created("/api/v1/applications/" + result.Id, result) : Results.Ok(result);
    }
}
