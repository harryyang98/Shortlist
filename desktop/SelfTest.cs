using Microsoft.Web.WebView2.Core;
using System.Net;
using System.Net.Http.Json;

namespace Shortlist.Windows;

static class SelfTest
{
    public static async Task RoundTrip(LocalBoard board)
    {
        async Task Visit(string? name, int expected)
        {
            try
            {
                await Task.Run(() => board.Start(true));
                using var http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false })
                    { BaseAddress = new Uri(board.Origin) };
                const string path = "/api/v1/resumes";
                if ((await http.GetAsync(path)).StatusCode != HttpStatusCode.Unauthorized)
                    throw new Exception("Expected anonymous rejection.");
                http.DefaultRequestHeaders.Authorization = new("Bearer", board.Token);
                if (name != null)
                    (await http.PostAsJsonAsync(path, new { name, body = "Synthetic test only" })).EnsureSuccessStatusCode();
                using var response = System.Text.Json.JsonDocument.Parse(await http.GetStringAsync(path));
                var items = response.RootElement.GetProperty("versions");
                if (items.GetArrayLength() != expected || items[0].GetProperty("body").GetString() != "Synthetic test only")
                    throw new Exception("Incorrect snapshot contents.");
            }
            finally { await Task.Run(board.Stop); }
        }
        await Visit("First",1);
        var backup = await Task.Run(board.Backup);
        await Visit("Second",2);
        await Task.Run(() => board.Restore(backup));
        await Visit(null,1);
    }

    public static async Task CheckWindow(CoreWebView2 core)
    {
        string state = "";
        for (int i = 0; i < 100; i++)
        {
            await Task.Delay(200);
            state = await core.ExecuteScriptAsync("document.body?.innerText?.slice(0,500) || ''");
            if (state.Contains("My board") && state.Contains("Today") && !state.Contains("Sample board"))
                return;
        }
        throw new Exception("Desktop board failed to open. " + state);
    }
}
