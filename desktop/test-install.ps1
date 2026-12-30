# For a clean Windows runner. Do not replace a user's existing installation.
$ErrorActionPreference = 'Stop'
$app = Join-Path $env:LOCALAPPDATA 'Programs\Shortlist'
if (Test-Path $app) { throw 'Shortlist is already installed' }
$setup = Get-Item "$PSScriptRoot\dist\Shortlist-*-win-x64.exe"
if (@($setup).Count -ne 1) { throw 'Expected one installer' }
$install = Start-Process $setup.FullName -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -WindowStyle Hidden -Wait -PassThru
if ($install.ExitCode) { throw "Setup failed $($install.ExitCode)" }
$exe = "$app\Shortlist.Windows.exe"
$process = Start-Process $exe -ArgumentList '--self-test' -WindowStyle Hidden -PassThru
if (!$process.WaitForExit(180000)) { throw 'Desktop startup timed out' }
if ($process.ExitCode) {
    Get-Content "$env:TEMP\Shortlist-self-test.log" -ErrorAction SilentlyContinue
    throw 'The desktop test failed.'
}
Write-Output 'Installer, private API, encrypted resume, snapshot restore WebView2 login and local model setup passed.'
