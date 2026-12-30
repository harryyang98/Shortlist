# Build from a clean checkout with PowerShell 7. The installer includes no user profile files.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location $PSScriptRoot
$dist = (New-Item -Force -ItemType Directory dist).FullName
$app = Join-Path $dist app
if (Test-Path -LiteralPath $app) {
    throw 'Use a clean desktop/dist/app directory. Move the previous build out before packaging.'
}
$version = ([xml](Get-Content Shortlist.Windows.csproj -Raw)).Project.PropertyGroup.Version
npm.cmd ci --prefix .. --no-audit --no-fund
npm.cmd run build --prefix ..
npm.cmd ci --ignore-scripts --no-audit --no-fund
dotnet publish Shortlist.Windows.csproj -c Release -r win-x64 --self-contained true -o $app
foreach ($file in 'wwwroot\dashboard.js','pgsql\bin\postgres.exe','WebView2Loader.dll','Shortlist.Windows.exe') {
    if (!(Test-Path "$app\$file")) { throw "Missing $file" }
}
$runtime = "$app\MicrosoftEdgeWebview2Setup.exe"
Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $runtime
$signature = Get-AuthenticodeSignature $runtime
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*') {
    throw 'Unexpected WebView2 signature'
}
$notices = (New-Item -ItemType Directory "$app\notices").FullName
Copy-Item node_modules\@embedded-postgres\windows-x64\LICENSE.md "$notices\embedded-postgres.md"
Invoke-WebRequest 'https://raw.githubusercontent.com/postgres/postgres/REL_17_STABLE/COPYRIGHT' -OutFile "$notices\PostgreSQL.txt"
$packages = (Get-Content obj\project.assets.json -Raw | ConvertFrom-Json -AsHashtable).packageFolders.Keys | Select-Object -First 1
foreach ($lib in 'microsoft.web.webview2','microsoft.netcore.app.runtime.win-x64','microsoft.windowsdesktop.app.runtime.win-x64','microsoft.aspnetcore.app.runtime.win-x64') {
    $folder = Get-ChildItem "$packages\$lib" -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    Get-ChildItem $folder.FullName -File | Where-Object Name -match '^(LICENSE|NOTICE|ThirdPartyNotices)' | ForEach-Object {
        Copy-Item $_.FullName "$notices\$lib-$($_.Name)"
    }
}
$compiler = "$dist\compiler\ISCC.exe"
if (!(Test-Path $compiler)) {
    $setup = "$dist\inno.exe"
    Invoke-WebRequest 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe' -OutFile $setup
    if ((Get-FileHash $setup).Hash -ne 'a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c') {
        throw 'Unexpected compiler hash'
    }
    $proc = Start-Process $setup -ArgumentList "/CURRENTUSER /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOICONS /TASKS= /DIR=""$dist\compiler""" -WindowStyle Hidden -Wait -PassThru
    if ($proc.ExitCode) { throw 'Installer compiler unavailable' }
}
& $compiler /Qp "/DProductVersion=$version" Shortlist.iss
$installer = Get-Item "dist\Shortlist-$version-win-x64.exe"
((Get-FileHash $installer).Hash.ToLowerInvariant() + '  ' + $installer.Name) | Set-Content ($installer.FullName + '.sha256') -Encoding ascii
Write-Output $installer.FullName
