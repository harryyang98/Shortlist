using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;

static class PostingUrl
{
    // The key is only for comparison. Keep the user's URL in the job and in exports.
    public static string? ComparisonKey(string? url)
    {
        if (string.IsNullOrEmpty(url) || url.Length > Limits.Current.Url ||
            !Regex.IsMatch(url, @"^https?://[^/\s]", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant) ||
            Regex.IsMatch(url, @"[\s\\\p{Cc}\uFEFF]|^[^:]+://[^/?#]*[@%]") ||
            !Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.UserInfo != "" || uri.HostNameType is not (UriHostNameType.Dns or UriHostNameType.IPv4))
            return null;

        string host;
        try
        {
            var idn = new IdnMapping();
            host = idn.GetAscii(uri.Host).ToLowerInvariant();
            // Validate input already supplied as punycode as well as Unicode domains.
            if (host.Contains("xn--", StringComparison.Ordinal)) idn.GetUnicode(host);
        }
        catch (ArgumentException) { return null; }

        if (host.Length > 253 || !host.Contains('.') || host.Split('.').Any(label =>
            !Regex.IsMatch(label, @"^(?!-)[a-z0-9-]{1,63}(?<!-)$")))
            return null;

        // Browsers parse a numeric final label as an IPv4 address, even in jobs.123.
        if (uri.HostNameType != UriHostNameType.IPv4 &&
            Regex.IsMatch(host, @"\.(?:[0-9]+|0x[0-9a-f]*)$"))
            return null;

        var pairs = new List<KeyValuePair<string, string?>>();
        foreach (var p in new QueryStringEnumerable(uri.Query))
            pairs.Add(new(p.DecodeName().ToString(), p.DecodeValue().ToString()));
        var query = pairs
            .Where(p => !p.Key.StartsWith("utm_", StringComparison.OrdinalIgnoreCase))
            .OrderBy(p => p.Key, StringComparer.Ordinal);

        // System.Uri decodes unreserved ASCII. Keep escaped delimiters such as %2F encoded.
        var path = Regex.Replace(uri.AbsolutePath.TrimEnd('/'), @"%[0-9a-fA-F]{2}", m => m.Value.ToUpperInvariant());
        var port = uri.IsDefaultPort ? "" : ":" + uri.Port;
        return uri.Scheme + "://" + host + port + path + QueryString.Create(query);
    }
}
