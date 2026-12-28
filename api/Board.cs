using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;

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
            if (!Max.Stages.Contains(job.Stage)) return new(path + ".stage", "Unknown stage.");
            if (!Text(job.Jd, Max.Jd)) return new(path + ".jd", "Invalid or oversized job description.");
            if (!Text(job.Notes, Max.Notes)) return new(path + ".notes", "Invalid or oversized notes.");
            if (job.Until != "" && !DateOnly.TryParseExact(job.Until, "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                return new(path + ".until", "Invalid reapplication date.");

            var key = (Normalize(job.Company), Normalize(job.Role));
            if (job.Url != "")
            {
                if (!ValidUrl(job.Url, out var uri)) return new(path + ".url", "Invalid posting URL.");
                if (!urls.Add(CanonicalUrl(uri!))) return new(path + ".url", "Duplicate posting URL.");
            }
            if (titles.TryGetValue(key, out var missingUrl) && (missingUrl || job.Url == ""))
                return new(path, "Matching applications need distinct posting URLs.");
            titles[key] = job.Url == "";
        }
        return null;
    }

    static bool Text(string value, int max) => value != null && value.Length <= max && !value.Contains('\0');

    static bool ValidName(string value, int max) =>
        Text(value, max) && value.EnumerateRunes().Any(Rune.IsLetter) &&
        !Regex.IsMatch(value, @"[\p{Cc}<>]|https?://|www\.", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    static string Normalize(string text) => Regex.Replace(text.Trim(), @"\s+", " ").ToLowerInvariant();

    static bool ValidUrl(string url, out Uri? uri)
    {
        uri = null;
        if (!Text(url, Max.Url) || !Regex.IsMatch(url, @"^https?://[^/\s]", RegexOptions.IgnoreCase) ||
            Regex.IsMatch(url, @"[\s\\\p{Cc}]|^https?://[^/?#]*@", RegexOptions.IgnoreCase) ||
            !Uri.TryCreate(url, UriKind.Absolute, out uri) ||
            uri.UserInfo != "" || uri.HostNameType is not (UriHostNameType.Dns or UriHostNameType.IPv4))
            return false;
        var host = uri.IdnHost;
        return host.Contains('.') && host.Length <= 253 && host.Split('.').All(label =>
            Regex.IsMatch(label, @"^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)$"));
    }

    static string CanonicalUrl(Uri uri)
    {
        var pairs = new List<KeyValuePair<string, string?>>();
        foreach (var p in new QueryStringEnumerable(uri.Query))
            pairs.Add(new(p.DecodeName().ToString(), p.DecodeValue().ToString()));
        var query = pairs
            .Where(p => !p.Key.StartsWith("utm_", StringComparison.OrdinalIgnoreCase))
            .OrderBy(p => p.Key, StringComparer.Ordinal);
        return uri.Scheme + "://" + uri.IdnHost + (uri.IsDefaultPort ? "" : ":" + uri.Port)
            + uri.AbsolutePath.TrimEnd('/') + QueryString.Create(query);
    }
}
