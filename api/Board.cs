using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

record Board([property: JsonRequired] Guid Revision, Job[] Jobs);
record Job(string Company, string Role, string Url, string Stage, string Until, string Jd, string Notes);

record Limits(string[] Stages, int Company, int Role, int Url, int Jd, int Notes, int Jobs, int Bytes)
{
    public static readonly Limits Current = Load();

    static Limits Load()
    {
        using var stream = typeof(Limits).Assembly.GetManifestResourceStream("contract.json")!;
        return JsonSerializer.Deserialize<Limits>(stream, JsonSerializerOptions.Web)!;
    }
}

record Issue(string Field, string Message);

// Custom keys embed a permanent lifecycle kind and a board-local opaque identifier.
static class StageKey
{
    public static string Kind(string id) => id.Split(':', 2)[0];

    public static bool Valid(string? id)
    {
        if (id is not { Length: <= 42 }) return false;
        var kind = Kind(id);
        return Limits.Current.Stages.Contains(kind) && (id == kind ||
            Regex.IsMatch(id[kind.Length..], @"\A:[0-9a-f]{32}\z"));
    }
}

static class BoardValidation
{
    static readonly Limits Max = Limits.Current;

    public static Issue? Check(Board board)
    {
        if (board.Jobs is null || board.Jobs.Length > Max.Jobs)
            return new("jobs", $"Provide an array of at most {Max.Jobs} applications.");

        var urls = new HashSet<string>();
        var titles = new Dictionary<(string, string), bool>();
        for (var i = 0; i < board.Jobs.Length; i++)
        {
            var job = board.Jobs[i];
            var path = $"jobs[{i}]";
            if (job is null) return new(path, "Missing application.");
            if (!ValidName(job.Company, Max.Company)) return new(path + ".company", "Invalid company name.");
            if (!ValidName(job.Role, Max.Role)) return new(path + ".role", "Invalid job title.");
            if (!StageKey.Valid(job.Stage)) return new(path + ".stage", "Unknown stage.");
            if (!Text(job.Jd, Max.Jd)) return new(path + ".jd", "Invalid or oversized job description.");
            if (!Text(job.Notes, Max.Notes)) return new(path + ".notes", "Invalid or oversized notes.");
            if (job.Until != "" && !DateOnly.TryParseExact(job.Until, "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                return new(path + ".until", "Invalid reapplication date.");

            var key = (Normalize(job.Company), Normalize(job.Role));
            if (job.Url != "")
            {
                var urlKey = PostingUrl.ComparisonKey(job.Url);
                if (urlKey is null) return new(path + ".url", "Invalid posting URL.");
                if (!urls.Add(urlKey)) return new(path + ".url", "Duplicate posting URL.");
            }
            if (titles.TryGetValue(key, out var missingUrl) && (missingUrl || job.Url == ""))
                return new(path, "Matching applications need distinct posting URLs.");
            titles[key] = job.Url == "";
        }
        return null;
    }

    static bool Text(string value, int max) => value != null && value.Length <= max && !value.Contains('\0');

    internal static bool ValidName(string value, int max) =>
        Text(value, max) && value.EnumerateRunes().Any(Rune.IsLetter) &&
        !Regex.IsMatch(value, @"[\p{Cc}<>]|https?://|www\.", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    static string Normalize(string text) => Regex.Replace(text.Trim(), @"\s+", " ").ToLowerInvariant();
}

// Count the compact JSON.stringify wire shape. The default .NET output encoder
// escapes non-ASCII text and is intentionally independent of this quota.
static class BoardBytes
{
    static readonly int Envelope = JsonSerializer.SerializeToUtf8Bytes(new Board(Guid.Empty, []), JsonSerializerOptions.Web).Length;
    static readonly int EmptyJob = JsonSerializer.SerializeToUtf8Bytes(new Job("", "", "", "", "", "", ""), JsonSerializerOptions.Web).Length;

    static int Text(string value)
    {
        var bytes = Encoding.UTF8.GetByteCount(value);
        foreach (var c in value)
            bytes += c switch
            {
                '"' or '\\' or '\b' or '\f' or '\n' or '\r' or '\t' => 1,
                < ' ' => 5,
                _ => 0
            };
        return bytes;
    }

    public static int Size(Job j) => EmptyJob + Text(j.Company) + Text(j.Role) + Text(j.Url)
        + Text(j.Stage) + Text(j.Until) + Text(j.Jd) + Text(j.Notes);

    public static int Total(Job[] jobs) => Envelope + Math.Max(0, jobs.Length - 1) + jobs.Sum(Size);
}
