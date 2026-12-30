using Microsoft.Web.WebView2.Core;
using System.Net;
using System.Net.Http.Json;

namespace Shortlist.Windows;

static class SelfTest
{
    public static string SampleModel(string folder)
    {
        var file = Path.Combine(folder, "sample chat.gguf");
        var header = new byte[24];
        "GGUF"u8.CopyTo(header);
        File.WriteAllBytes(file, header);
        return file;
    }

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
                if (await core.ExecuteScriptAsync("Boolean(document.querySelector('.goal-plan > button:enabled'))") != "true")
                    continue;
                await core.ExecuteScriptAsync("document.querySelector('.goal-plan > button').click()");
                await Task.Delay(200);
                var visible = await core.ExecuteScriptAsync("""
                    (() => {
                        const save = document.querySelector('.goal-plan form button.primary');
                        if (!save || !save.offsetWidth || save.textContent !== 'Save weekly goals') return false;
                        const style = getComputedStyle(save);
                        return style.color !== style.backgroundColor;
                    })()
                    """);
                if (visible != "true") throw new Exception("Weekly goals save button is missing or unreadable.");
                await core.ExecuteScriptAsync("document.querySelector('.goal-plan form button[type=button]').click()");
                await CheckArchives(core, menu);
                await CheckModels(core);
                return;
            }
        }
        throw new Exception("Desktop board failed to open. " + state);
    }
    static async Task CheckModels(CoreWebView2 core)
    {
        async Task Expect(string condition, int attempts = 100)
        {
            for (int i = 0; i < attempts; i++)
            {
                await Task.Delay(100);
                if (await core.ExecuteScriptAsync("Boolean(" + condition + ")") == "true") return;
            }
            throw new Exception("Model setup failed: " + condition);
        }
        // No model or internet access is required on the clean Windows runner.
        // Local packaging can additionally exercise a real user-supplied server.
        bool live = Environment.GetEnvironmentVariable("SHORTLIST_TEST_LLAMA") == "1";
        if (!live)
            await core.AddScriptToExecuteOnDocumentCreatedAsync("""
                const originalFetch = window.fetch.bind(window)
                window.fetch = (url, options) => {
                    if (url === 'http://127.0.0.1:11434/api/tags')
                        return Promise.resolve(Response.json({models:[{name:'second-chat',details:{format:'gguf'}}]}))
                    if (url === 'http://127.0.0.1:8080/v1/models')
                        return Promise.resolve(Response.json({data: [{id: 'fixture-chat'}]}))
                    if (url === 'http://127.0.0.1:8080/v1/chat/completions') {
                        const body = JSON.parse(options.body)
                        if (body.model !== 'fixture-chat' || !body.messages[1].content.includes('reporting tool'))
                            throw Error('Unexpected test request')
                        return Promise.resolve(Response.json({choices: [{message: {content: '{"first":"E1"}'}}]}))
                    }
                    return originalFetch(url, options)
                }
                """);
        await core.ExecuteScriptAsync("location.hash = 'profile/ai'");
        core.Reload();
        await Expect("document.querySelector('#ai-engine')?.value === 'off'");
        await core.ExecuteScriptAsync("Array.from(document.querySelectorAll('.model-finder button')).find(b => b.textContent.includes('Find models')).click()");
        await Expect("document.querySelectorAll('.model-results section').length === 2 && document.querySelector('#ai-engine').value === 'off'");
        if (!live)
            await Expect("document.querySelector('.model-results').innerText.includes('second-chat')");
        await core.ExecuteScriptAsync("Array.from(document.querySelectorAll('.model-finder button')).find(b => b.textContent.includes('Browse for GGUF')).click()");
        await Expect("document.querySelector('.model-results code')?.textContent.includes('sample chat.gguf')");
        await core.ExecuteScriptAsync("document.querySelector('.model-results section:last-of-type button').click()");
        await Expect("document.querySelector('#ai-engine').value === 'llama' && document.querySelector('#ai-model')?.value");
        await Expect("document.querySelector('.ai-settings .ai-state.ready')");
        await core.ExecuteScriptAsync("Array.from(document.querySelectorAll('.ai-settings button')).find(b => b.textContent === 'Test connection').click()");
        await Expect("document.body.innerText.includes('Connection test passed')");
        await core.ExecuteScriptAsync("Array.from(document.querySelectorAll('.ai-settings button')).find(b => b.textContent === 'Test model').click()");
        await Expect("document.body.innerText.includes('Model test passed.')", live ? 650 : 100);
        await core.ExecuteScriptAsync("document.querySelector('.ai-settings .primary').click()");
        await Expect("document.body.innerText.includes('AI settings saved.')");
        await core.ExecuteScriptAsync("window.beforeReload = true");
        core.Reload();
        await Expect("!window.beforeReload && document.querySelector('#ai-engine')?.value === 'llama' && document.querySelector('#ai-model')?.value && document.querySelector('.ai-settings .ai-state.ready')");
        await core.ExecuteScriptAsync("location.hash = 'discover'");
        await Expect("document.querySelector('.discovery #refresh-jobs')?.disabled === false");
        await core.ExecuteScriptAsync("document.querySelector('#refresh-jobs').click()");
        await Expect("document.body.innerText.includes('No job sources configured')");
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
