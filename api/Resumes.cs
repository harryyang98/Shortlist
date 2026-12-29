using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using Npgsql;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

record ResumeInput(string Name, string Body);
record ResumeVersion(Guid Id, string Name, int Version, string Body, DateTime CreatedAt);

static class Resumes
{
    const int MaxBytes = 3 * 1024 * 1024;
    static readonly SemaphoreSlim Extractor = new(1);

    public static void MapResumes(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/resumes");
        group.MapGet("/labels", async (Workspace workspace, CancellationToken ct) =>
        {
            var labels = new Dictionary<Guid,string>();
            await using var cmd = workspace.Db.CreateCommand("SELECT id,name,version FROM shortlist.resumes");
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
                labels.Add(reader.GetGuid(0), $"{reader.GetString(1)} · v{reader.GetInt32(2)}");
            return Results.Ok(labels);
        });
        group.MapGet("/", async (NpgsqlDataSource hub, Workspace workspace, CancellationToken ct) =>
        {
            var versions = new List<ResumeVersion>();
            await using var cmd = workspace.Db.CreateCommand("SELECT id,name,version,body,created_at FROM shortlist.resumes ORDER BY created_at DESC");
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct)) versions.Add(new(reader.GetGuid(0), reader.GetString(1), reader.GetInt32(2), workspace.Open(reader.GetString(3)), reader.GetDateTime(4)));
            await reader.CloseAsync();
            var provider = Matching.ProviderFor(app.Configuration, app.Environment);
            var budget = provider == "local" ? null : await MatchBudget.Read(hub, provider, ct);
            return Results.Ok(new { versions, provider, budget });
        });
        group.MapPost("/", async (ResumeInput input, Workspace workspace, CancellationToken ct) =>
        {
            if (!Valid(input.Name, 80) || !Valid(input.Body, 50000)) return Results.BadRequest();
            await using var db = await workspace.Db.OpenConnectionAsync(ct);
            await using var tx = await db.BeginTransactionAsync(ct);
            await new NpgsqlCommand("LOCK TABLE shortlist.resumes IN SHARE ROW EXCLUSIVE MODE", db).ExecuteNonQueryAsync(ct);
            await using var insert = new NpgsqlCommand("""
                INSERT INTO shortlist.resumes(name,version,body)
                SELECT $1,coalesce(max(version),0)+1,$2 FROM shortlist.resumes WHERE name=$1
                HAVING (SELECT count(*) FROM shortlist.resumes)<50
                RETURNING id
                """, db);
            insert.Parameters.AddWithValue(input.Name.Trim());
            insert.Parameters.AddWithValue(workspace.Seal(input.Body));
            var id = await insert.ExecuteScalarAsync(ct);
            if (id == null) return Results.Conflict();
            await tx.CommitAsync(ct);
            return Results.Ok(new { id });
        });
        group.MapDelete("/{id:guid}", async (Guid id, Workspace workspace, CancellationToken ct) =>
        {
            await using var cmd = workspace.Db.CreateCommand("DELETE FROM shortlist.resumes WHERE id=$1");
            cmd.Parameters.AddWithValue(id);
            try
            {
                if (await cmd.ExecuteNonQueryAsync(ct) != 1) return Results.NotFound();
                Matching.ClearCache();
                return Results.NoContent();
            }
            catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.ForeignKeyViolation) { return Results.Conflict(); }
        });
        group.MapPost("/extract/{kind}", Extract);
        group.MapPost("/match", Matching.Analyze);
    }

    internal static bool Valid(string? value, int max) => !string.IsNullOrWhiteSpace(value) && value.Length <= max && !value.Contains('\0');

    static async Task<IResult> Extract(string kind, HttpRequest request, CancellationToken ct)
    {
        if (kind is not ("pdf" or "docx") || request.ContentType != "application/octet-stream") return Results.BadRequest();
        if (request.ContentLength is null or < 1 or > MaxBytes) return Results.StatusCode(413);
        if (!await Extractor.WaitAsync(0, ct)) return Results.StatusCode(429);
        try
        {
            using var data = new MemoryStream();
            await request.Body.CopyToAsync(data, ct);
            data.Position = 0;
            var text = kind == "pdf" ? Pdf(data, ct) : Docx(data);
            if (!Valid(text, 50000)) return Results.UnprocessableEntity();
            return Results.Ok(new { text });
        }
        catch (Exception e) when (e is not OperationCanceledException and not OutOfMemoryException)
        {
            return Results.UnprocessableEntity();
        }
        finally { Extractor.Release(); }
    }

    static string Docx(Stream data)
    {
        using var zip = new ZipArchive(data, ZipArchiveMode.Read);
        var main = zip.GetEntry("word/document.xml");
        if (zip.Entries.Count > 500 || main == null || main.Length > MaxBytes) throw new InvalidDataException();
        using var xml = XmlReader.Create(main.Open(), new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaxBytes, CloseInput = true });
        var document = XDocument.Load(xml);
        XNamespace w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
        return string.Join("\n", document.Descendants(w + "p").Select(p => string.Concat(p.Descendants(w + "t").Select(t => t.Value))));
    }

    static string Pdf(Stream data, CancellationToken ct)
    {
        using var document = PdfDocument.Open(data);
        if (document.NumberOfPages > 20) throw new InvalidDataException();
        var text = new StringBuilder();
        foreach (var page in document.GetPages())
        {
            ct.ThrowIfCancellationRequested();
            text.AppendLine(ContentOrderTextExtractor.GetText(page));
            if (text.Length > 50000) throw new InvalidDataException();
        }
        return text.ToString();
    }
}
