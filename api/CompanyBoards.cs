using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;

static class CompanyBoards
{
    public static bool Valid(string provider, string? board) =>
        provider is "Ashby" or "Greenhouse" or "Lever" or "Lever EU" && board != null &&
        Regex.IsMatch(board, @"\A[A-Za-z0-9][A-Za-z0-9_-]{0,79}\z");

    static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
    {
        Timeout = TimeSpan.FromSeconds(25),
        MaxResponseContentBufferSize = 16_000_000
    };

    static async Task<JsonDocument> Read(string url, string? fixture, CancellationToken ct)
    {
        if (fixture != null) return JsonDocument.Parse(await File.ReadAllBytesAsync(fixture, ct));
        await Task.Delay(1000, ct);
        using var response = await Client.GetAsync(url, ct);
        if (!response.IsSuccessStatusCode && response.Headers.RetryAfter is { } retry)
            throw new FeedThrottle(retry.Delta ?? (retry.Date ?? DateTimeOffset.UtcNow) - DateTimeOffset.UtcNow);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentType?.MediaType != "application/json") throw new InvalidDataException();
        return JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
    }

    public static async Task<FeedSnapshot> Fetch(string source, string? fixture, CancellationToken ct)
    {
        var parts = source.Split(':');
        if (parts.Length != 2 || !Valid(parts[0], parts[1])) throw new InvalidDataException();
        var greenhouse = parts[0] == "Greenhouse";
        var host = parts[0] == "Lever EU" ? "api.eu.lever.co" : "api.lever.co";
        var board = parts[1];
        var jobs = new Dictionary<string, Opening>();
        if (parts[0] == "Ashby")
        {
            using var doc = await Read($"https://api.ashbyhq.com/posting-api/job-board/{board}", fixture, ct);
            var rows = doc.RootElement.GetProperty("jobs");
            if (rows.GetArrayLength() > 1000) throw new InvalidDataException();
            foreach (var row in rows.EnumerateArray())
            {
                if (!row.GetProperty("isListed").GetBoolean()) continue;
                var url = Text(row, "jobUrl");
                var id = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(url)));
                var known = DateTimeOffset.TryParse(Text(row, "publishedAt"), out var published);
                var item = JobFeeds.Normalize(new(id, "Ashby", Text(row,"title"), url, Text(row,"location"),
                    Mode(Text(row, "workplaceType")), Text(row,"descriptionPlain"), known ? published : DateTimeOffset.UtcNow,
                    null, null, null, null, null, !known));
                jobs[id] = item ?? throw new InvalidDataException();
            }
            return new(jobs.Values, []);
        }
        for (var offset = 0; offset <= 1000; offset += 100)
        {
            var url = greenhouse ? $"https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true"
                : $"https://{host}/v0/postings/{board}?mode=json&limit=100&skip={offset}";
            using var doc = await Read(url, fixture, ct);
            var rows = greenhouse ? doc.RootElement.GetProperty("jobs") : doc.RootElement;
            if (greenhouse && doc.RootElement.TryGetProperty("meta", out var meta) &&
                meta.TryGetProperty("total", out var total) && total.GetInt32() != rows.GetArrayLength()) throw new InvalidDataException();
            if (offset + rows.GetArrayLength() > 1000) throw new InvalidDataException();
            foreach (var row in rows.EnumerateArray())
            {
                var item = greenhouse ? Greenhouse(row) : Lever(row);
                if (item != null) jobs[item.Id] = item;
            }
            if (rows.GetArrayLength() > 0 && jobs.Count == 0) throw new InvalidDataException();
            if (greenhouse || rows.GetArrayLength() < 100 || fixture != null)
                return new(jobs.Values, []);
        }
        // An incomplete board must not close previously seen positions.
        throw new InvalidDataException();
    }

    static string Text(JsonElement row, string name) =>
        row.ValueKind == JsonValueKind.Object && row.TryGetProperty(name, out var v) &&
        v.ValueKind == JsonValueKind.String ? v.GetString()! : "";

    static Opening? Greenhouse(JsonElement row)
    {
        if (!row.GetProperty("id").TryGetInt64(out var id) || id <= 0) return null;
        var location = Text(row.GetProperty("location"), "name");
        var mode = Regex.Match(location, @"\b(remote|hybrid|on-site)\b", RegexOptions.IgnoreCase).Value;
        return JobFeeds.Normalize(new(id.ToString(), "Greenhouse", Text(row, "title"), Text(row, "absolute_url"), location,
            Mode(mode), WebUtility.HtmlDecode(Text(row, "content")),
            DateTimeOffset.TryParse(Text(row, "first_published"), out var date) ? date : DateTimeOffset.UtcNow,
            null, null, null, null, null, date == default));
    }

    static string Mode(string value) => value.ToLowerInvariant() switch
    {
        "remote" => "Remote",
        "hybrid" => "Hybrid",
        "on-site" or "onsite" => "On-site",
        _ => "Unspecified"
    };

    static Opening? Lever(JsonElement row)
    {
        row.TryGetProperty("categories", out var types);
        row.TryGetProperty("salaryRange", out var range);
        decimal? Pay(string name) => range.ValueKind == JsonValueKind.Object && range.TryGetProperty(name, out var n)
            && n.ValueKind == JsonValueKind.Number && n.TryGetDecimal(out var amount) ? amount : null;
        var period = Text(range, "interval") switch { "per-year" => "yearly", "per-month" => "monthly", "per-hour" => "hourly", _ => null };
        var description = Text(row, "descriptionPlain");
        if (row.TryGetProperty("lists", out var lists) && lists.ValueKind == JsonValueKind.Array)
            description += " " + string.Join(" ", lists.EnumerateArray().Select(l => Text(l, "text") + " " + Text(l, "content")));
        return JobFeeds.Normalize(new(Text(row, "id"), "Lever", Text(row, "text"), Text(row, "hostedUrl"), Text(types, "location"),
            Mode(Text(row, "workplaceType")), description + " " + Text(row, "additionalPlain"), DateTimeOffset.UtcNow,
            null, Pay("min"), Pay("max"), Text(range, "currency"), period, true));
    }
}
