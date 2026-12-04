param(
    [string] $Version = '2.12.0'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'outputs'
$work = Join-Path $root 'work'
New-Item -ItemType Directory -Force -Path $out, $work | Out-Null

$stage = Join-Path $work ("github-package-$Version-" + [Guid]::NewGuid().ToString('N'))
$stageFull = [IO.Path]::GetFullPath($stage)
$workFull = [IO.Path]::GetFullPath($work).TrimEnd([IO.Path]::DirectorySeparatorChar) +
    [IO.Path]::DirectorySeparatorChar
if (!$stageFull.StartsWith($workFull, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Packaging stage escaped the workspace work directory.'
}

$sourceName = "PerforaStudio-$Version-sharwe-source"
$sourceStage = Join-Path $stageFull $sourceName
$releaseStage = Join-Path $stageFull 'release-build'
$uploadName = "PerforaStudio-$Version-github-upload"
$uploadStage = Join-Path $stageFull $uploadName
$repoStage = Join-Path $uploadStage 'repository'
$assetStage = Join-Path $uploadStage 'release-assets'
New-Item -ItemType Directory -Force -Path $sourceStage, $releaseStage, $repoStage, $assetStage | Out-Null

$rootFiles = @(
    '.gitignore',
    'CHANGELOG.md',
    'CONTRIBUTING.md',
    'index.html',
    'LICENSE',
    'pack.mjs',
    'package-lock.json',
    'package.json',
    'README.md',
    'SECURITY.md',
    'THIRD_PARTY_NOTICES.md',
    'tsconfig.json'
)
$sourceDirs = @('.github', 'desktop', 'docs', 'licenses', 'src', 'tests', 'tools')

foreach ($file in $rootFiles) {
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination $sourceStage
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination $repoStage
}
foreach ($dir in $sourceDirs) {
    Copy-Item -LiteralPath (Join-Path $root $dir) -Destination $sourceStage -Recurse
    Copy-Item -LiteralPath (Join-Path $root $dir) -Destination $repoStage -Recurse
}

$exe = Join-Path $root "release\PerforaStudio-$Version-win-x64.exe"
$html = Join-Path $root 'dist\Perfora.html'
$shot = Join-Path $root 'docs\media\circular-rosette-pattern.png'
foreach ($required in @($exe, $html, $shot)) {
    if (!(Test-Path -LiteralPath $required)) {
        throw "Required release file is missing: $required"
    }
}

foreach ($file in @(
    'README.md',
    'CHANGELOG.md',
    'CONTRIBUTING.md',
    'LICENSE',
    'SECURITY.md',
    'THIRD_PARTY_NOTICES.md'
)) {
    Copy-Item -LiteralPath (Join-Path $root $file) -Destination $releaseStage
}
Copy-Item -LiteralPath (Join-Path $root 'docs') -Destination $releaseStage -Recurse
Copy-Item -LiteralPath $exe -Destination (Join-Path $releaseStage "PerforaStudio-$Version-win-x64.exe")
Copy-Item -LiteralPath $html -Destination (Join-Path $releaseStage "Perfora-$Version.html")

$sourceZip = Join-Path $out "PerforaStudio-$Version-sharwe-source.zip"
$releaseZip = Join-Path $out "PerforaStudio-$Version-release.zip"
Compress-Archive -Path $sourceStage -DestinationPath $sourceZip -CompressionLevel Optimal -Force
Compress-Archive -Path (Join-Path $releaseStage '*') -DestinationPath $releaseZip -CompressionLevel Optimal -Force

$assetFiles = @(
    @{ Source = $exe; Name = "PerforaStudio-$Version-win-x64.exe" },
    @{ Source = $html; Name = "Perfora-$Version.html" },
    @{ Source = $releaseZip; Name = "PerforaStudio-$Version-release.zip" },
    @{ Source = $sourceZip; Name = "PerforaStudio-$Version-sharwe-source.zip" },
    @{ Source = $shot; Name = 'Perfora-circular-rosette-pattern.png' }
)
foreach ($item in $assetFiles) {
    Copy-Item -LiteralPath $item.Source -Destination (Join-Path $assetStage $item.Name)
}

$releaseChecks = Join-Path $assetStage "SHA256SUMS-$Version.txt"
$releaseLines = $assetFiles | ForEach-Object {
    $target = Join-Path $assetStage $_.Name
    '{0}  {1}' -f (Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash.ToLowerInvariant(), $_.Name
}
[IO.File]::WriteAllLines(
    $releaseChecks,
    $releaseLines,
    (New-Object Text.UTF8Encoding($false))
)

Copy-Item -LiteralPath (Join-Path $root "docs\GITHUB-UPLOAD-$Version.md") `
    -Destination (Join-Path $uploadStage 'README-START-HERE.md')
Copy-Item -LiteralPath (Join-Path $root "docs\GITHUB-RELEASE-$Version.md") `
    -Destination (Join-Path $uploadStage 'GITHUB-RELEASE-BODY.md')
Copy-Item -LiteralPath (Join-Path $root "docs\DEMO-$Version.md") `
    -Destination (Join-Path $uploadStage 'DEMO-INTRO.md')

$manifest = @"
孔序 Perfora Studio $Version · GitHub 上传包

repository/       上传到 GitHub 仓库根目录的源码
release-assets/   创建 v$Version Release 时上传的附件
GITHUB-RELEASE-BODY.md  可复制到 Release 描述的中文文案
DEMO-INTRO.md     产品演示简介、旁白和视频文案
README-START-HERE.md    上传顺序与检查清单

生成日期：2026-12-04（北京时间）
许可证：ISC
哈希算法：SHA-256
"@
[IO.File]::WriteAllText(
    (Join-Path $uploadStage 'CONTENTS.txt'),
    $manifest,
    (New-Object Text.UTF8Encoding($false))
)

$githubZip = Join-Path $out "$uploadName.zip"
Compress-Archive -Path $uploadStage -DestinationPath $githubZip -CompressionLevel Optimal -Force

$checksumNames = @(
    "孔序-$Version.exe",
    "PerforaStudio-$Version-win-x64.exe",
    "Perfora-$Version.html",
    "PerforaStudio-$Version-sharwe-source.zip",
    "PerforaStudio-$Version-release.zip",
    "$uploadName.zip",
    'Perfora-circular-rosette-pattern.png'
)
$checksumPath = Join-Path $out "SHA256SUMS-$Version.txt"
$checksumLines = $checksumNames | ForEach-Object {
    $path = Join-Path $out $_
    if (!(Test-Path -LiteralPath $path)) {
        throw "Missing output: $_"
    }
    '{0}  {1}' -f (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToLowerInvariant(), $_
}
[IO.File]::WriteAllLines(
    $checksumPath,
    $checksumLines,
    (New-Object Text.UTF8Encoding($false))
)
Copy-Item -LiteralPath $checksumPath -Destination (Join-Path $out 'SHA256SUMS.txt') -Force

$mirror = 'D:\codex\2026-11-25\https-solidvents-com-app-https-solidvents-2\outputs'
New-Item -ItemType Directory -Force -Path $mirror | Out-Null
foreach ($name in @(
    "PerforaStudio-$Version-sharwe-source.zip",
    "PerforaStudio-$Version-release.zip",
    "$uploadName.zip",
    "SHA256SUMS-$Version.txt",
    'SHA256SUMS.txt'
)) {
    Copy-Item -LiteralPath (Join-Path $out $name) -Destination (Join-Path $mirror $name) -Force
}

Write-Output "GitHub upload package: $githubZip"
Write-Output "Staging directory retained under: $stageFull"
Get-ChildItem -LiteralPath $out |
    Where-Object Name -Match ([regex]::Escape($Version)) |
    Sort-Object Name |
    Select-Object Name, Length, LastWriteTime
