#ifndef ProductVersion
#error Missing ProductVersion
#endif
[Setup]
AppId=Shortlist.Windows
AppName=Shortlist
AppVersion={#ProductVersion}
DefaultDirName={localappdata}\Programs\Shortlist
DefaultGroupName=Shortlist
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
SetupIconFile=Shortlist.ico
UninstallDisplayIcon={app}\Shortlist.Windows.exe
AppMutex=Local\Shortlist.Windows
DisableProgramGroupPage=yes
DisableDirPage=yes
WizardStyle=modern
OutputDir=dist
OutputBaseFilename=Shortlist-{#ProductVersion}-win-x64
Compression=lzma2/fast
SolidCompression=yes
CloseApplications=no
[Files]
Source: "dist\app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "*.pdb,Shortlist.exe"
[Icons]
Name: "{group}\Shortlist"; Filename: "{app}\Shortlist.Windows.exe"
Name: "{group}\Restore Shortlist"; Filename: "{app}\Shortlist.Windows.exe"; Parameters: "--restore"
Name: "{userdesktop}\Shortlist"; Filename: "{app}\Shortlist.Windows.exe"
[Run]
Filename: "{app}\Shortlist.Windows.exe"; Description: "Open Shortlist"; Flags: nowait postinstall skipifsilent
