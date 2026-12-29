using Npgsql;

var builder = WebApplication.CreateBuilder(args);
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

var app = builder.Build();
await app.Services.GetRequiredService<BoardStore>().Initialize(app.Lifetime.ApplicationStopping);

app.UseExceptionHandler();
app.UseStatusCodePages();
app.Use(async (context, next) =>
{
    var headers = context.Response.Headers;
    headers.ContentSecurityPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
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
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapGet("/dashboard.html", () => Results.Redirect("/"));
app.MapGet("/health", async (BoardStore store, CancellationToken ct) =>
    await store.Ready(ct) ? Results.Ok() : Results.StatusCode(503));
app.MapGet("/api/board", (HttpResponse response, BoardStore store, CancellationToken ct) =>
{
    if (testing) response.Headers["X-Shortlist-Disposable"] = "1";
    return store.Read(ct);
});
app.MapPut("/api/board", async (Board board, BoardStore store, CancellationToken ct) =>
{
    if (BoardValidation.Check(board) is { } error)
        return Results.ValidationProblem(new Dictionary<string, string[]> { [error.Field] = [error.Message] });

    var next = board with { Revision = Guid.NewGuid() };
    return await store.Replace(board.Revision, next, ct)
        ? Results.Ok(next)
        : Results.Problem(statusCode: 409, title: "Another session updated this board.");
});
app.Run();
