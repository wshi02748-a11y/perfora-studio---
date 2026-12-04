param([string] $SdkPackage)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $root '.build'
$release = Join-Path $root 'release'
$html = Join-Path $root 'dist\Perfora.html'
if (!(Test-Path -LiteralPath $html)) { throw 'Build the web app with npm ci and npm run build first.' }
$version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version
$sdkVersion = '1.0.2903.40'
$sha = 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'
New-Item -ItemType Directory -Force $cache,$release | Out-Null
if (!$SdkPackage) {
    $SdkPackage = Join-Path $cache "webview2-$sdkVersion.nupkg"
    if (!(Test-Path -LiteralPath $SdkPackage)) {
        $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdkVersion/microsoft.web.webview2.$sdkVersion.nupkg"
        Invoke-WebRequest -UseBasicParsing $url -OutFile $SdkPackage
    }
}
$SdkPackage = (Resolve-Path -LiteralPath $SdkPackage).Path
if ((Get-FileHash -LiteralPath $SdkPackage).Hash -ne $sha) { throw 'WebView2 SDK SHA-256 mismatch.' }
# Extract only the verified resources needed by this build.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($SdkPackage)
try {
    foreach ($entry in @('lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt')) {
        $out = Join-Path $cache ([IO.Path]::GetFileName($entry))
        [IO.Compression.ZipFileExtensions]::ExtractToFile($archive.GetEntry($entry),$out,$true)
    }
} finally { $archive.Dispose() }
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe = Join-Path $release "PerforaStudio-$version-win-x64.exe"
$options = @('/nologo','/codepage:65001','/target:winexe','/platform:x64','/optimize+',
    "/win32icon:$PSScriptRoot\app.ico","/out:$exe",'/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
    "/res:$html,editor","/res:$cache\WebView2Loader.dll,loader","/res:$cache\LICENSE.txt,license","/res:$cache\NOTICE.txt,notice")
foreach ($dll in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll')) {
    $options += "/r:$cache\$dll","/res:$cache\$dll,$dll"
}
& $csc @options "$PSScriptRoot\Program.cs"
if ($LASTEXITCODE -ne 0) { throw 'C# compilation failed.' }
$web = Join-Path $release 'Perfora.html'
Copy-Item -LiteralPath $html -Destination $web -Force
Get-FileHash -LiteralPath $exe,$web | ForEach-Object {
    '{0}  {1}' -f $_.Hash.ToLowerInvariant(),[IO.Path]::GetFileName($_.Path)
} | Set-Content -LiteralPath (Join-Path $release 'SHA256SUMS.txt') -Encoding ASCII
Write-Output "Release files: $release"
