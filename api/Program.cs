using Microsoft.Extensions.FileProviders;
using Microsoft.AspNetCore.WebUtilities;
using System.Text.RegularExpressions;
using System.Globalization;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration["AllowedHosts"] = "localhost;127.0.0.1";
var app = builder.Build();
var web = new PhysicalFileProvider(Path.GetFullPath("../web", app.Environment.ContentRootPath));
app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = web });
app.UseStaticFiles(new StaticFileOptions { FileProvider = web });
#if POSTGRES
IStore store = new Database(Environment.GetEnvironmentVariable("DATABASE_URL")
    ?? throw new InvalidOperationException("Missing DATABASE_URL"));
#else
IStore store = new FileStore();
#endif
app.MapGet("/health", () => Results.Ok());
app.MapGet("/api/board", async (HttpResponse response) =>
{
    response.Headers.CacheControl = "no-store";
    return await store.Read();
});
app.MapPut("/api/board", async (Board board) =>
{
    if (board.Jobs is null || board.Jobs.Length > 2000 || board.Jobs.Any(j => j is null || !j.Valid()))
        return Results.BadRequest("Invalid job data");
    var urls = new HashSet<string>();
    var titles = new Dictionary<string, bool>();
    foreach (var job in board.Jobs)
    {
        var key = Job.Normalize(job.Company) + "\n" + Job.Normalize(job.Role);
        if ((job.Url != "" && !urls.Add(job.CanonicalUrl())) ||
            (titles.TryGetValue(key, out var missingUrl) && (missingUrl || job.Url == "")))
            return Results.BadRequest("Duplicate posting");
        titles[key] = job.Url == "";
    }
    var next = board with { Revision = Guid.NewGuid() };
    return await store.Replace(board.Revision, next) ? Results.Ok(next) : Results.Conflict();
});
app.Run();

record Board(Guid Revision, Job[] Jobs);
record Job(string Company, string Role, string Url, string Stage, string Until, string Jd, string Notes)
{
    public static string Normalize(string text) => Regex.Replace(text.Trim(), @"\s+", " ").ToLowerInvariant();
    public bool Valid() =>
        !string.IsNullOrWhiteSpace(Company) && Company.Length <= 120 &&
        !string.IsNullOrWhiteSpace(Role) && Role.Length <= 160 &&
        Stage is "Saved" or "Applied" or "Interview" or "Offer" or "Rejected" or "Closed" &&
        Jd is { Length: <= 100000 } && Notes is { Length: <= 20000 } &&
        (Until == "" || DateOnly.TryParseExact(Until, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)) &&
        (Url == "" || (Url is { Length: <= 4096 } && Uri.TryCreate(Url, UriKind.Absolute, out var u)
            && u.Scheme is "http" or "https" && u.UserInfo == ""));

    public string CanonicalUrl()
    {
        var uri = new Uri(Url);
        var query = QueryHelpers.ParseQuery(uri.Query)
            .Where(p => !p.Key.StartsWith("utm_", StringComparison.OrdinalIgnoreCase))
            .OrderBy(p => p.Key, StringComparer.Ordinal);
        return uri.GetLeftPart(UriPartial.Path).TrimEnd('/') + QueryString.Create(query);
    }
}
