# Shortlist for Windows

Run the x64 installer and open **Shortlist** from the desktop or Start menu. Windows may warn that this preview is unsigned. Only use a trusted build. No administrator rights, Docker, .NET SDK, access key or database setup are required. Windows 11 x64 is recommended. If Microsoft Edge WebView2 is missing, the first launch uses Microsoft's signed Evergreen bootstrapper and needs internet access.

## Personal board

**Profile → Reset profile** clears the five career fields after confirmation. It keeps documents, saved answers, questions, applications, ranking preferences and AI settings. **Discover → Refresh jobs** checks due feeds immediately and reloads available listings. It respects the six-hour sync interval and retry delays. The result shows new listings across sources before ranking and filtering.

The desktop app uses the current Windows account. Lock Windows before leaving the PC. A new Windows user gets an empty board. Open **Profile** and **Documents** to add targets and a résumé, then use **Discover** to save ranking preferences. Saved data is available offline. The Canadian remote feed and employer watches refresh when due while the app runs. External job links open in your default browser. Applying and messaging stay manual.

On the first run, a compatible existing installation in `%LOCALAPPDATA%\Shortlist\personal` is copied once. Shut down its local server and PostgreSQL first. The app refuses to copy a running database. The original is kept intact. Later edits are independent. Use the **Shortlist** icon for the new board. Opening it starts a private PostgreSQL 17 cluster, an in-process API on a dynamic loopback port and a WebView2 window. Only local API requests in that window get the owner credential. Closing the window stops the services.

## Optional local AI

With a saved model, **Discover → Rank jobs with local AI** runs automatically unless you turn it off. Add skills or experience to your career profile or select a saved résumé under Ranking preferences. Shortlist sends excerpts to the configured local server one opening at a time. It uses your target, preferences and up to eight current dismissal examples. Select **Not interested** on a listing to explain a mismatch. Required checks, holds and expired or tracked jobs stay out of picks.

**Strong matches** requires 75/100 and at least 6/10 in seniority and career direction. **Today** shows up to three of these from the past week. Review the explanation, gap and score breakdown in Discover. AI judgments can be wrong. Unreviewed jobs stay in All openings. Retry if the model becomes unavailable, or turn off AI ranking for keyword ordering. Up to 600 results are cached on this PC using Windows account protection. Changing model selection, profile, selected résumé content, matching criteria or posting invalidates the corresponding scores.

Shortlist starts with AI off. Tracking, resume autofill, skill matching and templates work without a model. To use AI, [run your own local chat model](../local-ai/README.md) and open **Profile → AI settings**. Select **Find models** to check Ollama (port 11434) and llama.cpp (port 8080). Choose **Use model**, **Test model**, then **Save AI settings**. **Browse for GGUF** checks one file and shows how to serve it if its path is missing from llama.cpp. Windows remembers the server type and model name. Writing instructions last for this window.

## Backups and recovery

Save your edits, then choose **Shortlist → Back up and exit**. The app closes the database and snapshots its files, key ring and Windows-protected credentials. Use **Restore Shortlist** in the Start menu while the app is closed and select a dated folder. Restoring retains a copy of the previous board. Test recovery before relying on it.

The board and snapshots stay under `%LOCALAPPDATA%\Shortlist\desktop`. They are separate from program files and survive upgrades and uninstall. These local snapshots are tied to this Windows user and machine through DPAPI. They do not protect against disk loss. Application data is not fully encrypted at rest. Use **Shortlist → Export data** to save readable JSON. Store it securely. **Shortlist → Verify archive** checks its checksum and submission copies locally without changing the board. An export is not a full database restore.

## Building and distribution

From a clean checkout of the desktop branch on x64 Windows, use PowerShell 7.4+, .NET 10 SDK and Node 24.

```powershell
./desktop/build.ps1
./desktop/test-install.ps1
```

The build downloads pinned PostgreSQL and Inno Setup versions and verifies the Microsoft bootstrapper signature. The compiler is installed in the ignored build directory. The test installs the real package on a clean user account, creates only temporary board data, verifies anonymous rejection, saves encrypted résumé versions, restores a snapshot, then checks the embedded My board view, model setup, a sample response and saved model selection after reload. The installer test uses a simulated model by default. Set `SHORTLIST_TEST_LLAMA=1` with a trusted local llama.cpp chat server on port 8080 to run the same test against its first model with synthetic data. To repeat on an installed machine run the installed executable with `--self-test`.

Windows CI uploads a versioned setup executable and SHA-256 file as **Shortlist-Windows-x64**. To prepare a release, bump Version in Shortlist.Windows.csproj, merge into **desktop** after checks pass and use the Windows artifacts from that merged commit. Run the following in the downloaded artifact folder with the merged commit SHA. Review the draft before publishing. Only distribute the installer and checksum. Never include a personal data folder.

```powershell
gh release create windows-v0.1.5 ./Shortlist-0.1.5-win-x64.exe ./Shortlist-0.1.5-win-x64.exe.sha256 --repo harryyang98/Shortlist --target <merged-desktop-sha> --draft --title "Shortlist for Windows 0.1.5" --generate-notes
```

**Shortlist → Check for updates** opens GitHub Releases. Close the app and run a newer installer to update it in place. Updates are manual. The Pages deployment stays on main.
