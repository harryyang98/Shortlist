using Npgsql;
using NpgsqlTypes;
using System.Text.Json;

record Interview(string Kind, DateOnly Date, string Status, string Notes, string Outcome, string FollowUp, DateOnly? Due, bool Done = false);
record BoardTask(string Title, DateOnly Due, bool Done);
record TrackingPlan(DateOnly? Rejected, bool RoleOnly, DateOnly? Until, Interview[] Rounds, Guid? ResumeId, int? CooldownMonths = null, BoardTask[]? Tasks = null, DateOnly? Submitted = null, bool SetSubmitted = false, DateOnly? Deadline = null, bool SetDeadline = false);

static class Tracking
{
    static readonly string[] Types = ["Recruiter screen", "Online assessment", "Technical phone", "Coding", "System design", "Behavioral", "Hiring manager", "Final", "Other"];

    public static async Task<IResult> Save(Guid id, TrackingPlan plan, HttpContext context, Workspace workspace, CancellationToken ct)
    {
        if (plan.Submitted > Lifecycle.Today(context.Request) || plan.Submitted > plan.Rejected || plan.Submitted == DateOnly.MinValue)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["submitted"] = ["Check submission date."] });
        if (plan.Tasks is { Length: > 30 } || plan.Tasks?.Any(t => t == null || !Valid(t.Title, 200) ||
            string.IsNullOrWhiteSpace(t.Title) || t.Due == default) == true)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tasks"] = ["Check task titles and due dates."] });
        if (plan.Rejected > Lifecycle.Today(context.Request) || plan.CooldownMonths is < 1 or > 120 ||
            (plan.CooldownMonths.HasValue && (plan.Rejected is null ||
                plan.Rejected.Value.AddMonths(plan.CooldownMonths.Value) != plan.Until)))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["rejected"] = ["Check rejection date and calculated eligibility."] });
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
        var old = (await Applications.ValidationRows(db, ct, id)).SingleOrDefault();
        if (old == null || context.Request.Headers.IfMatch.ToString() != $"\"{old.Version}\"") return Results.StatusCode(412);
        var stage = old.Job.Stage;
        var kind = StageKey.Kind(stage);
        if (plan.Rejected.HasValue)
        {
            if (kind != "Rejected" && (kind != "Closed" || !old.Rejected.HasValue)) stage = "Rejected";
        }
        else if (old.Rejected.HasValue && (kind is "Rejected" or "Closed" || !Lifecycle.Confirmed(context.Request)))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["rejected"] = ["Reopen the application to remove its rejection date."] });
        if (stage == old.Job.Stage && kind == "Saved" && plan.Submitted.HasValue) stage="Applied";
        var next = old.Job with { Stage = stage, Until = plan.Until?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) ?? "" };
        if (BoardBytes.Size(next) > BoardBytes.Size(old.Job))
        {
            var rows = await Applications.ValidationRows(db, ct);
            if (BoardBytes.Total(rows.Select(r => r.Id == id ? next : r.Job).ToArray()) + rows.Sum(r => r.TextBytes) > Limits.Current.Bytes)
                return Results.StatusCode(413);
        }
        await using var save = new NpgsqlCommand("""
            UPDATE shortlist.applications SET version=version+1, updated_at=clock_timestamp(),
                rejected_on=$1, role_only=$2, reapply_on=$3, resume_id=$6, stage=$7, cooldown_months=$8, tasks=coalesce($9,tasks),
                deadline=CASE WHEN $12 THEN $13 ELSE deadline END, submitted_on=CASE WHEN $10 THEN $11 ELSE submitted_on END
            WHERE id=$4 AND '"'||version::text||'"'=$5
            """, db);
        save.Parameters.AddWithValue(NpgsqlDbType.Date, (object?)plan.Rejected ?? DBNull.Value);
        save.Parameters.AddWithValue(plan.RoleOnly);
        save.Parameters.AddWithValue(NpgsqlDbType.Date, (object?)plan.Until ?? DBNull.Value);
        save.Parameters.AddWithValue(id);
        save.Parameters.AddWithValue(context.Request.Headers.IfMatch.ToString());
        save.Parameters.AddWithValue(NpgsqlDbType.Uuid, (object?)plan.ResumeId ?? DBNull.Value);
        save.Parameters.AddWithValue(stage);
        save.Parameters.AddWithValue(NpgsqlDbType.Integer, (object?)plan.CooldownMonths ?? DBNull.Value);
        save.Parameters.AddWithValue(NpgsqlDbType.Jsonb, plan.Tasks == null ? DBNull.Value : JsonSerializer.Serialize(plan.Tasks, JsonSerializerOptions.Web));
        save.Parameters.AddWithValue(plan.SetSubmitted);
        save.Parameters.AddWithValue(NpgsqlDbType.Date, (object?)plan.Submitted ?? DBNull.Value);
        save.Parameters.AddWithValue(plan.SetDeadline);
        save.Parameters.AddWithValue(NpgsqlDbType.Date,(object?)plan.Deadline ?? DBNull.Value);
        try { if (await save.ExecuteNonQueryAsync(ct) != 1) return Results.StatusCode(412); }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation) { return Results.Conflict(); }
        if (stage != old.Job.Stage) await Lifecycle.Record(db, id, false, ct);
        else if (plan.Rejected != old.Rejected && plan.Rejected.HasValue)
        {
            await using var correction = new NpgsqlCommand("""
                UPDATE shortlist.history SET rejection_date=$2 WHERE application_id=$1 AND version=(
                    SELECT max(version) FROM shortlist.history WHERE application_id=$1 AND split_part(stage,':',1)='Rejected')
                """, db);
            correction.Parameters.AddWithValue(id);
            correction.Parameters.AddWithValue(plan.Rejected.Value);
            await correction.ExecuteNonQueryAsync(ct);
        }
        await using var remove = new NpgsqlCommand("DELETE FROM shortlist.interviews WHERE application_id=$1", db);
        remove.Parameters.AddWithValue(id);
        await remove.ExecuteNonQueryAsync(ct);
        await using var replace = new NpgsqlCommand("""
            INSERT INTO shortlist.interviews(application_id,round,kind,scheduled_on,status,notes,outcome,follow_up,due_on,follow_up_done)
            SELECT $1,pos,value->>'Kind',(value->>'Date')::date,value->>'Status',value->>'Notes',
                   value->>'Outcome',value->>'FollowUp',(value->>'Due')::date,(value->>'Done')::boolean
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
