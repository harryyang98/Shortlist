using Npgsql;
using NpgsqlTypes;
using System.Text.Json;

record Interview(string Kind, DateOnly Date, string Status, string Notes, string Outcome, string FollowUp, DateOnly? Due);
record TrackingPlan(DateOnly? Rejected, bool RoleOnly, DateOnly? Until, Interview[] Rounds, Guid? ResumeId);

static class Tracking
{
    static readonly string[] Types = ["Recruiter screen", "Online assessment", "Technical phone", "Coding", "System design", "Behavioral", "Hiring manager", "Final", "Other"];

    public static async Task<IResult> Save(Guid id, TrackingPlan plan, HttpContext context, Workspace workspace, CancellationToken ct)
    {
        if (plan.Until < plan.Rejected || plan.Rounds is not { Length: <= 30 } ||
           plan.Rounds.Any(r => r == null || !Types.Contains(r.Kind) || r.Date == default ||
           r.Status is not ("Scheduled" or "Completed" or "Cancelled") ||
           !Valid(r.Notes, 4000) || !Valid(r.Outcome, 500) || !Valid(r.FollowUp, 500)))
            return Results.ValidationProblem(new Dictionary<string, string[]> { { "tracking", ["Check interview fields and reapplication dates."] } });
        if (context.Request.Headers.IfMatch.Count == 0) return Results.StatusCode(428);
        await using var db = await workspace.Db.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(ct);
        var previous = (Guid)(await new NpgsqlCommand("SELECT revision FROM shortlist.state FOR UPDATE", db).ExecuteScalarAsync(ct))!;
        await using var lockState = new NpgsqlCommand("UPDATE shortlist.state SET revision=gen_random_uuid() RETURNING revision", db);
        var revision = (Guid)(await lockState.ExecuteScalarAsync(ct))!;
        if (plan.Until.HasValue)
        {
            var rows = await Applications.ValidationRows(db, ct);
            if (rows.Any(r => r.Id == id && r.Job.Until == "") &&
                BoardBytes.Total(rows.Select(r => r.Job).ToArray()) + rows.Sum(r => r.TextBytes) + 10 > Limits.Current.Bytes)
                return Results.StatusCode(413);
        }
        await using var save = new NpgsqlCommand("""
            UPDATE shortlist.applications SET version=version+1, updated_at=clock_timestamp(),
                rejected_on=$1, role_only=$2, reapply_on=$3, resume_id=$6
            WHERE id=$4 AND '"'||version::text||'"'=$5
            """, db);
        save.Parameters.AddWithValue(NpgsqlDbType.Date, (object?)plan.Rejected ?? DBNull.Value);
        save.Parameters.AddWithValue(plan.RoleOnly);
        save.Parameters.AddWithValue(NpgsqlDbType.Date, (object?)plan.Until ?? DBNull.Value);
        save.Parameters.AddWithValue(id);
        save.Parameters.AddWithValue(context.Request.Headers.IfMatch.ToString());
        save.Parameters.AddWithValue(NpgsqlDbType.Uuid, (object?)plan.ResumeId ?? DBNull.Value);
        try { if (await save.ExecuteNonQueryAsync(ct) != 1) return Results.StatusCode(412); }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation) { return Results.Conflict(); }
        await using var remove = new NpgsqlCommand("DELETE FROM shortlist.interviews WHERE application_id=$1", db);
        remove.Parameters.AddWithValue(id);
        await remove.ExecuteNonQueryAsync(ct);
        await using var replace = new NpgsqlCommand("""
            INSERT INTO shortlist.interviews(application_id,round,kind,scheduled_on,status,notes,outcome,follow_up,due_on)
            SELECT $1,pos,value->>'Kind',(value->>'Date')::date,value->>'Status',value->>'Notes',
                   value->>'Outcome',value->>'FollowUp',(value->>'Due')::date
            FROM jsonb_array_elements($2) WITH ORDINALITY AS rounds(value,pos)
            """, db);
        replace.Parameters.AddWithValue(id);
        replace.Parameters.AddWithValue(NpgsqlDbType.Jsonb, JsonSerializer.Serialize(plan.Rounds));
        await replace.ExecuteNonQueryAsync(ct);
        var dashboard = context.Request.Headers["X-Shortlist-View"] == "dashboard";
        var result = dashboard ? (await Applications.Read(db, ct, id, new(Dashboard: true))).Single() : null;
        await tx.CommitAsync(ct);
        Applications.Revisions(context.Response, previous, revision);
        if (result != null) return Results.Ok(result);
        return Results.NoContent();
    }

    static bool Valid(string? text, int limit) => text != null && text.Length <= limit && !text.Contains('\0');
}
