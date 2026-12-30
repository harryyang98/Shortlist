using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Shortlist.Windows;

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        bool test = args is ["--self-test"];
        using var mutex = new Mutex(true, test ? Guid.NewGuid().ToString() : @"Local\Shortlist.Windows", out bool first);
        if (!first)
        {
            MessageBox.Show("Shortlist is already open. Close it before starting recovery.", "Shortlist");
            return 0;
        }

        string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Shortlist");
        string home = test ? Path.Combine(Path.GetTempPath(),"shortlist-test-" + Guid.NewGuid().ToString("N"))
                           : Path.Combine(root, "desktop");
        using var window = new BoardWindow(new LocalBoard(home), test ? null : Path.Combine(root,"personal"),
            test, args is ["--restore"]);
        Application.Run(window);
        if (test && window.ExitCode == 0)
        {
            // WebView2 can keep its cache open briefly after window disposal.
            for (var i = 0; i < 20; i++)
            {
                try { Directory.Delete(home, true); break; }
                catch (IOException) { Thread.Sleep(250); }
                catch (UnauthorizedAccessException) { Thread.Sleep(250); }
            }
        }
        return window.ExitCode;
    }
}

sealed class BoardWindow : Form
{
    readonly LocalBoard board;
    readonly WebView2 view = new() { Dock = DockStyle.Fill };
    readonly Label loading = new() {
        Text = "Opening your board…", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
        Font = new Font("Segoe UI", 15), ForeColor = Color.FromArgb(49,43,124)
    };
    readonly bool test;
    bool busy = true, closing, done, backup;
    public int ExitCode { get; private set; } = 1;

    public BoardWindow(LocalBoard board, string? legacy, bool test, bool restore)
    {
        this.board = board;
        this.test = test;
        board.PickModel = () => InvokeAsync<string?>(() => {
            if (test) return SelfTest.SampleModel(board.Profile);
            using var picker = new OpenFileDialog {
                Title = "Choose a local GGUF model", Filter = "GGUF models (*.gguf)|*.gguf",
                RestoreDirectory = true, CheckFileExists = true
            };
            return picker.ShowDialog(this) == DialogResult.OK ? picker.FileName : null;
        });
        Text = "Shortlist";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Size = new Size(1280, 860);
        MinimumSize = new Size(640, 520);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(247,247,254);
        if (test) { ShowInTaskbar = false; Opacity = 0; }
        Controls.Add(loading);
        Shown += async (_,_) =>
        {
            try
            {
                await Task.Run(() => board.Prepare(legacy));
                if (restore && !Restore()) { ExitCode = 0; busy = false; Close(); return; }
                if (test) await SelfTest.RoundTrip(board);
                await Task.Run(() => board.Start(test));
                await OpenView();
                if (test) await SelfTest.CheckWindow(view.CoreWebView2, (ToolStripMenuItem)MainMenuStrip!.Items[0]);
                ExitCode = 0;
                if (!test) { busy = false; return; }
            }
            catch (Exception ex) { Fail(ex); }
            busy = false;
            Close();
        };
        FormClosing += Shutdown;
    }

    bool Restore()
    {
        using var dialog = new FolderBrowserDialog { InitialDirectory = board.Backups,
            Description = "Select a Shortlist backup folder", UseDescriptionForTitle = true,
            ShowNewFolderButton = false };
        if (dialog.ShowDialog(this) != DialogResult.OK ||
            MessageBox.Show(this, "Restore this snapshot? The current board will be kept in Backups.",
                "Restore Shortlist", MessageBoxButtons.OKCancel) != DialogResult.OK)
        return false;
        board.Restore(dialog.SelectedPath);
        return true;
    }

    async Task OpenView()
    {
        try { CoreWebView2Environment.GetAvailableBrowserVersionString(); }
        catch (WebView2RuntimeNotFoundException)
        {
            loading.Text = "Installing Microsoft Edge WebView2…";
            using var installer = Process.Start(new ProcessStartInfo(
                Path.Combine(AppContext.BaseDirectory,"MicrosoftEdgeWebview2Setup.exe"), "/silent /install")
                { UseShellExecute = false, CreateNoWindow = true })!;
            await installer.WaitForExitAsync();
        }
        Controls.Add(view);
        var env = await CoreWebView2Environment.CreateAsync(null,board.Profile);
        await view.EnsureCoreWebView2Async(env);
        var core = view.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsWebMessageEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        var origin = board.Origin;
        bool Local(string value) => Uri.TryCreate(value, UriKind.Absolute, out var url)
            && url.GetLeftPart(UriPartial.Authority) == origin && url.UserInfo.Length == 0;
        void External(string value)
        {
            if (Uri.TryCreate(value, UriKind.Absolute, out var url) && url.Scheme == "https" && url.UserInfo == "")
                Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true });
        }
        core.NavigationStarting += (_,e) =>
        {
            if (Local(e.Uri)) return;
            e.Cancel = true;
            if (e.IsUserInitiated) External(e.Uri);
        };
        core.NewWindowRequested += (_, e) => { e.Handled = true; if (e.IsUserInitiated) External(e.Uri); };
        core.PermissionRequested += (_,e) => e.State = CoreWebView2PermissionState.Deny;
        core.AddWebResourceRequestedFilter(origin + "/api/*", CoreWebView2WebResourceContext.All,
            CoreWebView2WebResourceRequestSourceKinds.Document);
        core.WebResourceRequested += (_,e) =>
        {
            if (Local(core.Source) && Local(e.Request.Uri) &&
                new Uri(e.Request.Uri).AbsolutePath.StartsWith("/api/", StringComparison.Ordinal))
                e.Request.Headers.SetHeader("Authorization", "Bearer " + board.Token);
        };
        await core.AddScriptToExecuteOnDocumentCreatedAsync(
            "if (location.origin === '" + origin + "') Object.defineProperty(window,'shortlistDesktop',{value:true})");
        var menu = new MenuStrip();
        var file = new ToolStripMenuItem("&Shortlist");
        async Task Archive(string command)
        {
            if (!Local(core.Source) || closing) return;
            try
            {
                var ignored = await core.ExecuteScriptAsync(
                    "window.dispatchEvent(new CustomEvent('shortlist:archive',{cancelable:true,detail:'" + command + "'}))");
                if (ignored != "false" && !test && !closing)
                    MessageBox.Show(this, "Finish the current task and close any open dialog first.", "Shortlist");
            }
            catch (InvalidOperationException) when (closing) { }
        }
        file.DropDownItems.Add("Export data…", null, async (_,_) => await Archive("export"));
        file.DropDownItems.Add("Verify archive…", null, async (_,_) => await Archive("verify"));
        file.DropDownItems.Add(new ToolStripSeparator());
        file.DropDownItems.Add("Back up and exit…", null, (_,_) =>
        {
            if (MessageBox.Show(this, "Save edits first. Close Shortlist and create a local snapshot?",
                "Back up board", MessageBoxButtons.OKCancel) == DialogResult.OK)
            { backup = true; Close(); }
        });
        file.DropDownItems.Add("Open backup folder", null, (_,_) =>
            Process.Start(new ProcessStartInfo(board.Backups) { UseShellExecute = true }));
        file.DropDownItems.Add("Check for updates", null, (_,_) =>
            External("https://github.com/harryyang98/Shortlist/releases"));
        file.DropDownItems.Add("Exit", null, (_,_) => Close());
        menu.Items.Add(file);
        Controls.Add(menu);
        MainMenuStrip = menu;
        loading.Visible = false;
        core.Navigate(origin + "/");
    }

    void Fail(Exception error)
    {
        ExitCode = 1;
        if (test) File.WriteAllText(Path.Combine(Path.GetTempPath(),"Shortlist-self-test.log"),error.ToString());
        else MessageBox.Show(this, error is IOException ? error.Message :
            "Shortlist could not open or save the board (" + error.GetType().Name +
            "). Check your Windows account and WebView2 installation. Your board has not been reset.",
            "Shortlist", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    async void Shutdown(object? sender, FormClosingEventArgs e)
    {
        if (done) return;
        e.Cancel = true;
        if (busy || closing) return;
        closing = true;
        view.Dispose();
        loading.Visible = true;
        loading.Text = backup ? "Backing up your board…" : "Closing Shortlist…";
        try
        {
            await Task.Run(board.Stop);
            if (backup)
            {
                var path = await Task.Run(board.Backup);
                MessageBox.Show(this, "Saved to " + path, "Shortlist backup");
            }
        }
        catch (Exception ex) { Fail(ex); }
        done = true;
        BeginInvoke(Close);
    }
}
