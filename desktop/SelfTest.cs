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

    public static async Task CheckWindow(CoreWebView2 core, ToolStripMenuItem menu)
    {
        string state = "";
        for (int i = 0; i < 100; i++)
        {
            await Task.Delay(200);
            state = await core.ExecuteScriptAsync("document.body?.innerText?.slice(0,500) || ''");
            if (state.Contains("My board") && state.Contains("Today") && !state.Contains("Sample board"))
            {
                await CheckArchives(core, menu);
                return;
            }
        }
        throw new Exception("Desktop board failed to open. " + state);
    }
    static async Task CheckArchives(CoreWebView2 core, ToolStripMenuItem menu)
    {
        async Task Expect(string condition)
        {
            for (int i = 0; i < 80; i++)
            {
                if (await core.ExecuteScriptAsync("Boolean(" + condition + ")") == "true") return;
                await Task.Delay(100);
            }
            throw new Exception("Desktop archive check failed: " + condition);
        }
        void Select(string title) => menu.DropDownItems.Cast<ToolStripItem>().Single(i => i.Text == title).PerformClick();
        await Expect("!document.body.textContent.includes('Private account') && !document.querySelector('input[type=password]')");
        Select("Export data…");
        await Expect("document.querySelector('dialog[open] #archive-heading')?.textContent === 'Export data'");
        // Capture the exact export blob without writing even synthetic data to Downloads.
        await core.ExecuteScriptAsync("""
            const create = URL.createObjectURL.bind(URL);
            URL.createObjectURL = blob => { window.exportFile = blob; return create(blob) };
            HTMLAnchorElement.prototype.click = function() { window.fileName = this.download };
            document.querySelector('dialog[open] button.primary').click()
            """);
        await Expect("window.fileName === 'shortlist-private.json' && window.exportFile?.size > 0");
        await core.ExecuteScriptAsync("document.querySelector('dialog[open]').close()");
        await Expect("!document.querySelector('#archive-heading')");
        Select("Verify archive…");
        await Expect("document.querySelector('dialog[open] input[type=file]')");
        await core.ExecuteScriptAsync("""
            window.verifyFile = content => {
                const input = document.querySelector('dialog[open] input[type=file]');
                const files = new DataTransfer();
                files.items.add(new File([content], 'archive.json', {type:'application/json'}));
                input.files = files.files;
                input.dispatchEvent(new Event('change', {bubbles:true}));
            };
            window.exportFile.text().then(text => {
                if(JSON.parse(text).versions[0].body === "Synthetic test only") {
                    window.altered = text.replace("Synthetic test only", "Changed");
                    window.verifyFile(text);
                }
            });
            """);
        await Expect("document.querySelector('dialog[open] [role=status]')?.textContent.includes('Verified ')");
        await core.ExecuteScriptAsync("window.verifyFile(window.altered)");
        await Expect("document.querySelector('dialog[open] [role=status]')?.textContent.includes('Invalid or incomplete')");
    }
}
