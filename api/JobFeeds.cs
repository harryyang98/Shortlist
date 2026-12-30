using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;

record Opening(string Id, string Company, string Role, string Url, string Location, string Mode,
    string Description, DateTimeOffset Published, DateTimeOffset? Expires, decimal? Min, decimal? Max,
    string? Currency, string? Period, bool DateUnknown = false);
record FeedSnapshot(IEnumerable<Opening> Jobs, HashSet<string> Closed);
record JobicyPage(bool Success, JsonElement[] Jobs, string? NextCursor, bool HasMore);
class FeedThrottle(TimeSpan delay) : Exception { public TimeSpan Delay => delay; }

static class JobFeeds
{
    static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
    {
        BaseAddress = new Uri("https://jobicy.com/api/"),
        Timeout = TimeSpan.FromSeconds(20),
        MaxResponseContentBufferSize = 8_000_000
    };
    static string Plain(string? value) => Regex.Replace(WebUtility.HtmlDecode(
        Regex.Replace(value ?? "", "<[^>]*>", " ", RegexOptions.NonBacktracking)), @"\s+", " ").Trim();

    internal static Opening? Normalize(Opening j)
    {
        if (j.Id is not { Length: > 0 and <= 120 } || j.Id.Contains('\0') || j.Url == null ||
            !j.Url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
            j.Mode is not ("Remote" or "Hybrid" or "On-site" or "Unspecified") || j.Published == default) return null;
        // Keep list items and headings separate for requirement matching.
        var blocks = Regex.Replace(j.Description ?? "", @"</?(?:li|p|div|br|h[1-6]|tr)\b[^>]*>",
            "\n", RegexOptions.IgnoreCase | RegexOptions.NonBacktracking);
        var description = string.Join("\n", blocks.Split('\n').Select(Plain).Where(s => s.Length > 0));
        var job = new Job(Plain(j.Company), Plain(j.Role), j.Url, "Saved", "", description, "");
        if (BoardValidation.Check(new(Guid.Empty, [job])) != null) return null;
        var location = Plain(j.Location);
        if (description.Length > 6000)
        {
            var end = description.LastIndexOfAny(['.', '!', '?', '\n'], 5997);
            if (end < 4500) end = description.LastIndexOf(' ', 5997);
            if (end < 0) end = char.IsHighSurrogate(description[5997]) ? 5996 : 5997;
            description = description[..(end + 1)].TrimEnd() + "\n…";
        }
        if (location.Length > 240 || location.Contains('\0')) return null;
        var salary = j.Min >= 0 && j.Max >= j.Min && j.Currency?.Length == 3 &&
            j.Period is "yearly" or "monthly" or "hourly" or "weekly" or "daily";
        return j with
        {
            Company = job.Company,
            Role = job.Role,
            Location = location,
            Description = description,
            Min = salary ? j.Min : null,
            Max = salary ? j.Max : null,
            Currency = salary ? j.Currency!.ToUpperInvariant() : null,
            Period = salary ? j.Period : null
        };
    }

    static Opening? Parse(JsonElement j)
    {
        string? Field(string key) => j.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
        decimal? Pay(string key) => j.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var n) ? n : null;
        if (!j.GetProperty("id").TryGetInt64(out var id) || id <= 0 ||
            !Uri.TryCreate(Field("url"), UriKind.Absolute, out var url) || url.Host != "jobicy.com" || !url.IsDefaultPort ||
            !url.AbsolutePath.StartsWith("/jobs/", StringComparison.Ordinal) ||
            !DateTimeOffset.TryParse(Field("pubDate"), out var published)) return null;
        return Normalize(new(id.ToString(), Field("companyName") ?? "", Field("jobTitle") ?? "", url.OriginalString,
            Field("jobGeo") ?? "", "Remote", Field("jobDescription") ?? Field("jobExcerpt") ?? "", published,
            DateTimeOffset.TryParse(Field("expiryDate"), out var until) ? until : null,
            Pay("salaryMin"), Pay("salaryMax"), Field("salaryCurrency"), Field("salaryPeriod")));
    }

    static async Task<JobicyPage> Read(string path, CancellationToken ct)
    {
        using var response = await Http.GetAsync(path, ct);
        if (response.Headers.RetryAfter is { } retry && !response.IsSuccessStatusCode)
            throw new FeedThrottle(retry.Delta ?? (retry.Date ?? DateTimeOffset.UtcNow) - DateTimeOffset.UtcNow);
        response.EnsureSuccessStatusCode();
        if (response.Content.Headers.ContentType?.MediaType != "application/json") throw new InvalidDataException();
        var page = await response.Content.ReadFromJsonAsync<JobicyPage>(ct);
        return page is { Success: true, Jobs: not null } ? page : throw new InvalidDataException();
    }

    public static async Task<FeedSnapshot> Fetch(string source, string? file, string[] previous, CancellationToken ct)
    {
        if (file != null && new FileInfo(file).Length > 8_000_000) throw new InvalidDataException();
        if (source == "Employer")
        {
            var data = JsonSerializer.Deserialize<Opening[]>(await File.ReadAllTextAsync(file!, ct), JsonSerializerOptions.Web)!;
            if (data.Length > 500) throw new InvalidDataException();
            return new(data.Select(j => Normalize(j) ?? throw new InvalidDataException()).ToArray(), []);
        }
        var jobs = new Dictionary<string, Opening>();
        string path = "jobs?geo=canada&count=100";
        for (var i = 0; i < 5; i++)
        {
            var page = file == null ? await Read(path, ct) :
                JsonSerializer.Deserialize<JobicyPage>(await File.ReadAllTextAsync(file, ct), JsonSerializerOptions.Web)!;
            if (!page.Success) throw new InvalidDataException();
            foreach (var row in page.Jobs)
                if (Parse(row) is { } opening) jobs[opening.Id] = opening;
            if (!page.HasMore || string.IsNullOrEmpty(page.NextCursor) || file != null) break;
            path = "jobs?geo=canada&count=100&cursor=" + Uri.EscapeDataString(page.NextCursor);
            await Task.Delay(500, ct);
        }
        var closed = new HashSet<string>();
        if (file == null)
            foreach (var batch in previous.Where(id => !jobs.ContainsKey(id)).Chunk(100))
            {
                await Task.Delay(500, ct);
                var status = await Read("jobs/status?ids=" + string.Join(",", batch), ct);
                foreach (var row in status.Jobs)
                    if (row.GetProperty("status").GetString() == "closed") closed.Add(row.GetProperty("id").ToString());
            }
        return new(jobs.Values, closed);
    }
}
