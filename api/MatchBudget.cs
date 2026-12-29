using Npgsql;

record Budget(DateOnly Month, int UsedMicros)
{
    public int LimitMicros => 5_000_000;
    public int ReserveMicros => MatchBudget.Reserve;
}

// Standard text pricing in millionths of USD. Round once per request, upwards.
static class MatchBudget
{
    public const string Model = "gpt-5.4-mini-2026-03-17";
    public const int OutputLimit = 3000;
    // Bound input by the entire model context, independent of tokenization and schema overhead.
    public const int Reserve = 400_000 * 3 / 4 + OutputLimit * 9 / 2;
    public static int Cost(int input, int output) =>
        input is > 0 and <= 400_000 && output is >= 0 and <= OutputLimit
            ? (3 * input + 18 * output + 3) / 4 : Reserve;

    public static async Task<Budget> Read(NpgsqlDataSource db, string provider, CancellationToken ct)
    {
        await using var cmd = db.CreateCommand("""
            SELECT m, coalesce(used_micros,0)
            FROM (SELECT date_trunc('month', now() AT TIME ZONE 'UTC')::date AS m) clock
            LEFT JOIN shortlist.match_budget ON month_start=m AND provider=$1
            """);
        cmd.Parameters.AddWithValue(provider);
        await using var reader = await cmd.ExecuteReaderAsync(ct);
        await reader.ReadAsync(ct);
        return new(reader.GetFieldValue<DateOnly>(0), reader.GetInt32(1));
    }

    public static async Task<DateOnly?> TryReserve(NpgsqlDataSource db, string provider, CancellationToken ct)
    {
        // Commit before dispatch. Other processes must see the hold even if this process crashes.
        await using var cmd = db.CreateCommand("""
            INSERT INTO shortlist.match_budget AS b(month_start,provider,used_micros)
            VALUES (date_trunc('month', now() AT TIME ZONE 'UTC')::date,$1,$2)
            ON CONFLICT (month_start,provider) DO UPDATE SET used_micros=b.used_micros+$2
            WHERE b.used_micros+$2 <= 5000000
            RETURNING month_start
            """);
        cmd.Parameters.AddWithValue(provider);
        cmd.Parameters.AddWithValue(Reserve);
        return (DateOnly?)await cmd.ExecuteScalarAsync(ct);
    }

    public static async Task Settle(NpgsqlDataSource db, string provider, DateOnly month, int cost)
    {
        await using var cmd = db.CreateCommand("""
            UPDATE shortlist.match_budget SET used_micros=used_micros-$3
            WHERE month_start=$1 AND provider=$2
            """);
        cmd.Parameters.AddWithValue(month);
        cmd.Parameters.AddWithValue(provider);
        cmd.Parameters.AddWithValue(Reserve - cost);
        await cmd.ExecuteNonQueryAsync();
    }
}
