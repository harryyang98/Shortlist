using Npgsql;
using NpgsqlTypes;

static class Lifecycle
{
    // Browser dates are calendar days. Use the server clock with a bounded UTC offset.
    public static DateOnly Today(HttpRequest request)
    {
        var offset = int.TryParse(request.Headers["X-Local-Offset"], out var minutes)
            && minutes is >= -720 and <= 840 ? minutes : 0;
        return DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(offset));
    }

    public static bool Confirmed(HttpRequest request) => request.Headers["X-Confirm-Reopen"] == "yes";

    public static async Task Record(NpgsqlConnection db, Guid id, bool imported, CancellationToken ct)
    {
        await using var history = new NpgsqlCommand("""
            INSERT INTO shortlist.history(application_id,version,stage,occurred_at,rejection_date)
            SELECT id,version,stage,CASE WHEN $2 THEN NULL ELSE clock_timestamp() END,rejected_on
            FROM shortlist.applications WHERE id=$1
            """, db);
        history.Parameters.AddWithValue(id);
        history.Parameters.AddWithValue(imported);
        await history.ExecuteNonQueryAsync(ct);
    }

    public static void BindDates(NpgsqlCommand command, DateOnly? rejected, int? months)
    {
        command.Parameters.AddWithValue(NpgsqlDbType.Date, (object?)rejected ?? DBNull.Value);
        command.Parameters.AddWithValue(NpgsqlDbType.Integer, (object?)months ?? DBNull.Value);
    }
}
