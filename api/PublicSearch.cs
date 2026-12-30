using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;

static class PublicSearch
{
    public record Query(string Company, string Role, string Team, string Topic, bool Consent);
    record Hit(string Title, string Url, string Text);
    static readonly HttpClient Client = new(new HttpClientHandler { AllowAutoRedirect=false, UseCookies=false })
    {
        Timeout=TimeSpan.FromSeconds(12), MaxResponseContentBufferSize=2_000_000
    };
    static string Plain(JsonElement item,string key)
    {
        if (!item.TryGetProperty(key,out var prop) || prop.ValueKind!=JsonValueKind.String) return "";
        var clean=WebUtility.HtmlDecode(Regex.Replace(prop.GetString()!,@"</?[^>]{1,100}>"," "));
        return clean[..Math.Min(clean.Length,1200)];
    }

    public static async Task<IResult> Run(Query input, IConfiguration config, IWebHostEnvironment env, CancellationToken ct)
    {
        if (!input.Consent || input.Topic is not ("people" or "growth") ||
            string.IsNullOrWhiteSpace(input.Company) || input.Company.Length>120 ||
            input.Role is not {Length:<=160} || input.Team is not {Length:<=120} ||
            (input.Company+input.Role+input.Team).Any(char.IsControl)) return Results.BadRequest();
        var key=config["BRAVE_SEARCH_API_KEY"];
        if (string.IsNullOrWhiteSpace(key)||env.IsEnvironment("Testing"))
            return Results.Ok(new {state="disabled",results=Array.Empty<Hit>()});
        var terms=input.Topic=="people" ? "(\"hiring manager\" OR \"recruiter\" OR \"team lead\")" : "(hiring OR expansion OR funding)";
        var query=$"\"{input.Company}\" {input.Role} {input.Team} {terms}";
        using var request=new HttpRequestMessage(HttpMethod.Get,
            "https://api.search.brave.com/res/v1/web/search?count=10&text_decorations=false&q="+Uri.EscapeDataString(query)+
            (input.Topic=="growth"?"&freshness=pm":""));
        request.Headers.Add("X-Subscription-Token",key);
        request.Headers.Accept.ParseAdd("application/json");
        try
        {
            using var response=await Client.SendAsync(request,ct);
            response.EnsureSuccessStatusCode();
            using var doc=JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
            var results=new List<Hit>();
            if (doc.RootElement.TryGetProperty("web",out var web)&&web.TryGetProperty("results",out var pages))
            foreach (var page in pages.EnumerateArray().Take(10))
            {
                if (!page.TryGetProperty("url",out var u)||!Uri.TryCreate(u.GetString(),UriKind.Absolute,out var url)||
                    url.Scheme!="https"||url.UserInfo.Length>0||url.AbsoluteUri.Length>1200) continue;
                results.Add(new(Plain(page,"title"),url.AbsoluteUri,Plain(page,"description")));
            }
            return Results.Ok(new {state="ready",results});
        }
        catch(Exception e) when(e is HttpRequestException or JsonException or InvalidOperationException or OperationCanceledException)
        { return Results.StatusCode(502); }
    }
}
