using Microsoft.AspNetCore.DataProtection;
using System.Threading.RateLimiting;
using Npgsql;

if (args is ["--issue-key"]) { Accounts.Issue(); return; }
var site = await ShortlistHost.Create(args);
await site.RunAsync();

public static class ShortlistHost
{
public static async Task<WebApplication> Create(string[] args, Dictionary<string,string?>? desktop = null)
{
var builder = WebApplication.CreateBuilder(new WebApplicationOptions {
    Args = args,
    ContentRootPath = desktop == null ? null : AppContext.BaseDirectory,
    EnvironmentName = desktop == null ? null : "Production"
});
if (desktop != null)
{
    builder.Configuration.Sources.Clear();
    builder.Configuration.AddInMemoryCollection(desktop);
    builder.Logging.ClearProviders();
    builder.WebHost.ConfigureKestrel(server => server.Listen(System.Net.IPAddress.Loopback, 0));
}
builder.Configuration["AllowedHosts"] = "localhost;127.0.0.1";
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = Limits.Current.Bytes);
builder.Services.AddProblemDetails();
var testing = builder.Environment.IsEnvironment("Testing");
var connectionString = builder.Configuration.GetConnectionString("Shortlist") ?? builder.Configuration["DATABASE_URL"]
    ?? throw new InvalidOperationException("Configure ConnectionStrings__Shortlist.");
if (testing && new NpgsqlConnectionStringBuilder(connectionString).Database != "shortlist_test")
    throw new InvalidOperationException("Testing requires the dedicated shortlist_test database.");
builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(connectionString));
builder.Services.AddSingleton<BoardStore>();
var members = builder.Configuration["SHORTLIST_MEMBERS"];
var keys = builder.Configuration["SHORTLIST_KEYRING"];
var protection = builder.Services.AddDataProtection().SetApplicationName("Shortlist");
if (members != null)
{
    if (string.IsNullOrWhiteSpace(keys) || !Path.IsPathFullyQualified(keys)) throw new InvalidOperationException("Specify a persistent SHORTLIST_KEYRING directory.");
    protection.PersistKeysToFileSystem(new DirectoryInfo(keys));
}
builder.Services.AddSingleton<Accounts>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped(services => members == null
    ? new Workspace("personal", services.GetRequiredService<NpgsqlDataSource>(), null)
    : services.GetRequiredService<IHttpContextAccessor>().HttpContext?.Items[typeof(Workspace)] as Workspace
        ?? throw new InvalidOperationException("Missing authorized workspace."));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = 429;
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
        !ctx.Request.Path.StartsWithSegments("/api") ? RateLimitPartition.GetNoLimiter("public") :
        RateLimitPartition.GetFixedWindowLimiter(ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1) }));
});

var rows = builder.Configuration["SHORTLIST_STORAGE"] == "relational";
if (rows)
{
    builder.Services.AddSingleton<Discovery>();
    builder.Services.AddHostedService(sp => sp.GetRequiredService<Discovery>());
}
var app = builder.Build();
if (members != null && !rows) throw new InvalidOperationException("Accounts require relational storage.");
var accounts = app.Services.GetRequiredService<Accounts>();
await accounts.Initialize(connectionString, members, app.Services.GetRequiredService<IDataProtectionProvider>(), app.Lifetime.ApplicationStopping);
await app.Services.GetRequiredService<BoardStore>().Initialize(app.Lifetime.ApplicationStopping);

await using (var marker = app.Services.GetRequiredService<NpgsqlDataSource>().CreateCommand(
    members == null ? "SELECT to_regclass('public.private_hub') IS NOT NULL OR to_regclass('public.member_state') IS NOT NULL"
        : "CREATE TABLE IF NOT EXISTS public.private_hub (id boolean PRIMARY KEY)"))
{
    if (await marker.ExecuteScalarAsync() is true) throw new InvalidOperationException("Private database requires account configuration.");
}
await RowSchema.Initialize(app.Services.GetRequiredService<NpgsqlDataSource>(), rows, app.Lifetime.ApplicationStopping);
if (rows)
{
    app.MapWatchlist();
    app.MapApplications();
    app.MapResumes();
    app.MapLetters();
    app.MapCareer();
    app.MapPost("/api/v1/public-search", PublicSearch.Run);
    app.MapGet("/api/v1/discovery", Discovery.List);
    if (desktop != null)
        app.MapPost("/api/v1/discovery/refresh", (Discovery worker) => {
            worker.RequestRefresh();
            return Results.Accepted();
        });
}
StageSettings.Map(app, rows);
// Only the configured loopback endpoints may receive browser-side model requests.
var llamaPort = builder.Configuration.GetValue<int?>("SHORTLIST_LLAMA_PORT") ?? 8080;
if (llamaPort is < 1024 or > 65535)
    throw new InvalidOperationException("SHORTLIST_LLAMA_PORT must be between 1024 and 65535.");
var connections = $"connect-src 'self' http://127.0.0.1:11434 http://127.0.0.1:{llamaPort}";
app.UseExceptionHandler();
app.UseStatusCodePages();
app.Use(async (context, next) =>
{
    var headers = context.Response.Headers;
    headers.ContentSecurityPolicy = $"default-src 'self'; {connections}; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
    headers.XContentTypeOptions = "nosniff";
    headers["Referrer-Policy"] = "no-referrer";
    if (context.Request.Path.StartsWithSegments("/api"))
    {
        headers.CacheControl = "no-store";
        var request = context.Request;
        var origin = request.Headers.Origin.ToString();
        if ((origin.Length > 0 && origin != $"{request.Scheme}://{request.Host}") ||
            (request.Headers.TryGetValue("Sec-Fetch-Site", out var site) && site != "same-origin" && site != "none"))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
    }
    await next();
});
if (accounts.Enabled)
{
    app.UseRateLimiter();
    app.Use(accounts.Authorize);
}
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapGet("/dashboard.html", () => Results.Redirect("/"));
app.MapGet("/health", async (BoardStore store, CancellationToken ct) =>
    await store.Ready(ct) ? Results.Ok() : Results.StatusCode(503));
app.MapGet("/api/board", async (HttpResponse response, BoardStore store, Workspace workspace, CancellationToken ct) =>
{
    if (testing) response.Headers["X-Shortlist-Disposable"] = "1";
    if (!rows) return await store.Read(ct);
    if (response.HttpContext.Request.Headers["X-Shortlist-View"] == "dashboard")
    {
        response.Headers["X-Shortlist-Storage"] = "dashboard";
        return (object)await Applications.List(workspace.Db, ct, new(Dashboard: true));
    }
    response.Headers["X-Shortlist-Storage"] = "relational";
    var snapshot = await Applications.List(workspace.Db, ct);
    return new Board(snapshot.Revision, snapshot.Items.Select(x => x.Job).ToArray());
});
app.MapPut("/api/board", async (Board board, BoardStore store, CancellationToken ct) =>
{
    if (rows) return Results.Problem(statusCode: 409, title: "Reload to use per-application writes.");
    if (BoardValidation.Check(board) is { } error)
        return Results.ValidationProblem(new Dictionary<string, string[]> { [error.Field] = [error.Message] });

    if (BoardBytes.Total(board.Jobs) > Limits.Current.Bytes) return Results.StatusCode(413);
    var next = board with { Revision = Guid.NewGuid() };
    return await store.Replace(board.Revision, next, ct)
        ? Results.Ok(next)
        : Results.Problem(statusCode: 409, title: "Another session updated this board.");
});
return app;
}
}
