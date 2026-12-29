using System.Text.Json;
using Npgsql;

// This executable accepts only built-in synthetic fixtures on the isolated test stack.
if (args is not (["seed"] or ["verify"] or ["replay"])) throw new ArgumentException("Expected seed, verify or replay.");
var connection = new NpgsqlConnectionStringBuilder(
    Environment.GetEnvironmentVariable("REHEARSAL_DATABASE") ?? throw new InvalidOperationException("Missing test database."));
if (connection.Host is not ("db" or "127.0.0.1") || connection.Database != "shortlist_test")
    throw new InvalidOperationException("Use the dedicated test stack.");

if (args[0] == "replay") connection.Host = "restore-db";

await using var db = new NpgsqlConnection(connection.ConnectionString);
await db.OpenAsync();
var board = Guid.Parse("b333db25-2757-406f-b709-5db018538dc5");
var revision = Guid.Parse("3ebcea41-b357-4379-a091-f3686ff08822");
var job = new Job("示例 Labs", "C++ Developer", "https://example.org/jobs/%41?utm_source=test",
    "Applied", "2028-02-29", "TypeScript", "  first\n🧪 café  ");
var second = job with { Url = "https://example.org/jobs/B", Stage = "Interview", Until = "" };
var original = JsonSerializer.Serialize(new[] { job, second });

if (args[0] == "seed")
{
    await using var other = new NpgsqlConnection(connection.ConnectionString);
    await other.OpenAsync();
    var race = await Task.WhenAll(Snapshot.Import(db, board, revision, original),
        Snapshot.Import(other, board, revision, original));
    if (!race[0].SequenceEqual(race[1]) || race[0].Distinct().Count() != 2)
        throw new Exception("Concurrent imports did not converge.");
    Console.WriteLine("Concurrent bootstrap and import passed.");
    return;
}

await using var before = new NpgsqlCommand(
    "SELECT id FROM rehearsal.applications WHERE board_id = $1 ORDER BY ordinal", db);
before.Parameters.AddWithValue(board);
var saved = new List<Guid>();
await using (var reader = await before.ExecuteReaderAsync())
    while (await reader.ReadAsync()) saved.Add(reader.GetGuid(0));
if (saved.Count != 2 || !saved.SequenceEqual(await Snapshot.Import(db, board, revision, original)))
    throw new Exception("Identity changed across process restart.");

if (args[0] == "replay")
{
    Console.WriteLine("Restored snapshot replay preserved application identities.");
    return;
}

// Deliberate ledger drift stays in an uncommitted transaction.
await using (var tx = await db.BeginTransactionAsync())
{
    await using var edit = new NpgsqlCommand(
        "UPDATE rehearsal.migrations SET script = 'changed' WHERE version = 1", db, tx);
    await edit.ExecuteNonQueryAsync();
    await Reject<InvalidOperationException>(() => Schema.Ensure(db, tx),
        error => error.Message.Contains("Applied migration differs"));
    await tx.RollbackAsync();
}

await Reject<InvalidDataException>(() => Snapshot.Import(db, board, Guid.NewGuid(), original));
await Reject<InvalidDataException>(() => Snapshot.Import(db, board, revision, JsonSerializer.Serialize(new[] { second, job })));
await Reject<JsonException>(() => Snapshot.Import(db, board, revision, """[{"Unknown":true}]"""));
foreach (var invalid in new[] {
    new[] { job, job with { Url = "https://example.org/jobs/A" } },
    new[] { job with { Until = "2027-02-29" } },
    new[] { job with { Notes = new string('x', Limits.Current.Notes - 1) + "🧪" } }
})
    await Reject<InvalidDataException>(() => Snapshot.Import(db, Guid.NewGuid(), revision, JsonSerializer.Serialize(invalid)));

// Force a database error after recording a new snapshot. A fresh attempt must see no partial commit.
var failedBoard = Guid.NewGuid();
await Execute("ALTER TABLE rehearsal.stage_events ADD CONSTRAINT fail_fixture CHECK (stage <> 'Offer') NOT VALID");
var offer = JsonSerializer.Serialize(new[] { job with { Stage = "Offer" } });
try
{
    await Reject<PostgresException>(() => Snapshot.Import(db, failedBoard, revision, offer),
        error => error.ConstraintName == "fail_fixture");
}
finally
{
    await Execute("ALTER TABLE rehearsal.stage_events DROP CONSTRAINT fail_fixture");
}
await using var remaining = new NpgsqlCommand("SELECT count(*) FROM rehearsal.snapshots WHERE board_id = $1", db);
remaining.Parameters.AddWithValue(failedBoard);
if ((long)(await remaining.ExecuteScalarAsync())! != 0) throw new Exception("Partial snapshot survived failure.");
var retry = await Snapshot.Import(db, failedBoard, revision, offer);
if (retry.Length != 1) throw new Exception("Retry after rollback failed.");
var empty = await Snapshot.Import(db, Guid.NewGuid(), revision, "[]");
if (empty.Length != 0) throw new Exception("Empty snapshot produced applications.");
if (!saved.SequenceEqual(await Snapshot.Import(db, board, revision, original)))
    throw new Exception("A rejected import affected existing rows.");
Console.WriteLine("Restart, ledger drift, snapshot checks, contract validation and rollback passed.");

async Task Execute(string sql)
{
    await using var command = new NpgsqlCommand(sql, db);
    await command.ExecuteNonQueryAsync();
}

static async Task Reject<T>(Func<Task> action, Func<T, bool>? expected = null) where T : Exception
{
    try { await action(); }
    catch (T error) when (expected == null || expected(error)) { return; }
    throw new Exception($"Expected {typeof(T).Name}.");
}
