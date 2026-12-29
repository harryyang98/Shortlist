using Npgsql;
using NpgsqlTypes;
using System.Text.Json;

record Meeting(Guid Id, string Time, string Zone, int Minutes, string Link, string Place, string Interviewer);
record Interview(string Kind, DateOnly Date, string Status, string Notes, string Outcome, string FollowUp, DateOnly? Due, bool Done = false, Meeting? Meeting = null);
record BoardTask(string Title, DateOnly Due, bool Done);
record Communication(DateOnly Day,string Kind,string Person,string Note);
record TrackingPlan(DateOnly? Rejected, bool RoleOnly, DateOnly? Until, Interview[] Rounds, Guid? ResumeId, int? CooldownMonths = null, BoardTask[]? Tasks = null, DateOnly? Submitted = null, bool SetSubmitted = false, DateOnly? Deadline = null, bool SetDeadline = false,string? Channel=null,string? ReferenceCode=null,string? Referral=null,bool Capture=false,Guid? LetterId=null,Communication[]? Communications=null);

static class Tracking
{
    static bool ValidMeeting(Meeting? m, DateOnly date)
    {
        if (m == null) return true;
        if (m.Id == Guid.Empty || m.Minutes is < 1 or > 1440 || !Valid(m.Link, 1500) ||
            !Valid(m.Interviewer, 120) || !Valid(m.Place, 250) || !Valid(m.Zone,100) || !Valid(m.Time,5)) return false;
        if (m.Link != "" && (!Uri.TryCreate(m.Link, UriKind.Absolute, out var uri) || uri.Scheme != "https" || uri.UserInfo != "")) return false;
        if (m.Time == "") return true;
        return TimeOnly.TryParseExact(m.Time, "HH:mm", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var t)
            && TimeZoneInfo.TryFindSystemTimeZoneById(m.Zone, out var zone) && !zone.IsInvalidTime(date.ToDateTime(t)) && !zone.IsAmbiguousTime(date.ToDateTime(t));
    }

    static readonly string[] Types = ["Recruiter screen", "Online assessment", "Technical phone", "Coding", "System design", "Behavioral", "Hiring manager", "Final", "Other"];

    public static async Task<IResult> Save(Guid id, TrackingPlan plan, HttpContext context, Workspace workspace, CancellationToken ct)
    {
        if (plan.Communications is { Length: > 100 } || plan.Communications?.Any(c=>c==null || c.Day==default || c.Day>Lifecycle.Today(context.Request) ||
            c.Kind is not ("Sent" or "Reply" or "Receipt" or "Call" or "Referral") || !Valid(c.Person,120) || !Valid(c.Note,1000))==true) return Results.BadRequest();
        if (!Valid(plan.Channel??"",120)||!Valid(plan.ReferenceCode??"",120)||!Valid(plan.Referral??"",120)) return Results.BadRequest();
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
           plan.Rounds.Any(r => r == null || (r.Status=="Completed" && r.Date>Lifecycle.Today(context.Request)) || !ValidMeeting(r.Meeting,r.Date) || !Types.Contains(r.Kind) || r.Date == default ||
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
        await using var prior=new NpgsqlCommand("""
            SELECT submitted_on, EXISTS(SELECT 1 FROM shortlist.history h WHERE h.application_id=a.id AND h.occurred_at IS NOT NULL
              AND split_part(h.stage,':',1)='Applied' AND h.version>coalesce((SELECT max(version) FROM shortlist.history WHERE application_id=a.id AND split_part(stage,':',1)='Saved'),0))
            FROM shortlist.applications a WHERE id=$1
            """,db);
        prior.Parameters.AddWithValue(id);
        await using var evidence=await prior.ExecuteReaderAsync(ct);
        await evidence.ReadAsync(ct);
        DateOnly? previousDate=evidence.IsDBNull(0)?null:evidence.GetFieldValue<DateOnly>(0);
        var recorded=evidence.GetBoolean(1);
        await evidence.CloseAsync();
        var submitted=plan.SetSubmitted?plan.Submitted:previousDate;
        if(plan.Capture && !submitted.HasValue && !recorded)return Results.BadRequest();
        var newDate=submitted.HasValue && submitted!=previousDate;
        var stage = old.Job.Stage;
        var kind = StageKey.Kind(stage);
        if (plan.Rejected.HasValue)
        {
            if (kind != "Rejected" && (kind != "Closed" || !old.Rejected.HasValue)) stage = "Rejected";
        }
        else if (old.Rejected.HasValue && (kind is "Rejected" or "Closed" || !Lifecycle.Confirmed(context.Request)))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["rejected"] = ["Reopen the application to remove its rejection date."] });
        if (stage == old.Job.Stage && kind == "Saved" && newDate) stage="Applied";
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
                communications=coalesce($17,communications),channel=coalesce($14,channel),reference_code=coalesce($15,reference_code),referral=coalesce($16,referral),deadline=CASE WHEN $12 THEN $13 ELSE deadline END, submitted_on=CASE WHEN $10 THEN $11 ELSE submitted_on END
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
        foreach(var s in new[]{plan.Channel,plan.ReferenceCode,plan.Referral}) save.Parameters.AddWithValue(NpgsqlDbType.Text,(object?)s??DBNull.Value);
        save.Parameters.AddWithValue(NpgsqlDbType.Jsonb,plan.Communications==null?DBNull.Value:JsonSerializer.Serialize(plan.Communications,JsonSerializerOptions.Web));
        try { if (await save.ExecuteNonQueryAsync(ct) != 1) return Results.StatusCode(412); }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.ForeignKeyViolation) { return Results.Conflict(); }
        if((plan.Capture || newDate) && !await Packets.Capture(db,workspace,id,plan.Capture,ct,plan.LetterId)) return Results.BadRequest();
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
            INSERT INTO shortlist.interviews(application_id,round,kind,scheduled_on,status,notes,outcome,follow_up,due_on,follow_up_done,meeting)
            SELECT $1,pos,value->>'Kind',(value->>'Date')::date,value->>'Status',value->>'Notes',
                   value->>'Outcome',value->>'FollowUp',(value->>'Due')::date,(value->>'Done')::boolean,value->'Meeting'
            FROM jsonb_array_elements($2) WITH ORDINALITY AS rounds(value,pos)
            """, db);
        replace.Parameters.AddWithValue(id);
        replace.Parameters.AddWithValue(NpgsqlDbType.Jsonb, JsonSerializer.Serialize(plan.Rounds.Select(r=>new {r.Kind,r.Date,r.Status,r.Notes,r.Outcome,r.FollowUp,r.Due,r.Done,Meeting=JsonSerializer.SerializeToElement(r.Meeting,JsonSerializerOptions.Web)})));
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
