# Builds the Windows download on a Windows machine with Node and the .NET 10 SDK (GitHub's windows-latest):
# the plugin package (the Mac's esbuild bundle, without the Mac panel), Node, the DSH host with DSH's own
# Windows border and pointer animator, the WPF panel, and one Velopack per-user installer. The optional
# office engine (about 74 MB) is left out. Users install nothing else and need no npm or .NET SDK.
#   pwsh packaging/build-windows.ps1 [-Out dist/windows] [-FeedUrl https://<update folder>]
# -FeedUrl is built into the panel for Velopack's update check; the source names no feed.
param([string]$Out = 'dist/windows', [string]$FeedUrl = '')
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Set-Location (Split-Path $PSScriptRoot)
if ($FeedUrl -and $FeedUrl -notmatch '^https://') { throw '-FeedUrl 必须是 https 地址。' }
$package = Get-Content package.json -Raw | ConvertFrom-Json
$version = $package.version
$node = '26.15.0'
# nodejs.org's SHASUMS256.txt for node-v26.15.0-win-x64.zip, the same version install.sh pins for the Mac.
$nodeSha = '879421a4c4fc4c77a55c8e12ac1e1dadb3c4d4a52292d89d86a853468ba97f53'
$stage = Join-Path $Out 'stage'
if (Test-Path $Out) { Remove-Item -Recurse -Force $Out }
New-Item -ItemType Directory -Force (Join-Path $stage 'plugin') | Out-Null

Write-Host '1. 插件包'
npm run build:win
npm pack --pack-destination (Join-Path $stage 'plugin')

Write-Host "2. Node $node"
$zip = Join-Path $Out 'node.zip'
Invoke-WebRequest "https://nodejs.org/dist/v$node/node-v$node-win-x64.zip" -OutFile $zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $nodeSha) { throw 'Node.js 校验失败。' }
Expand-Archive $zip $Out
Move-Item (Join-Path $Out "node-v$node-win-x64") (Join-Path $stage 'node')
Remove-Item $zip

Write-Host "3. DSH 宿主 $($package.engines.dsh)"
$host_ = Join-Path $stage 'host'
& (Join-Path $stage 'node/npm.cmd') install --prefix $host_ --no-fund --no-audit --no-update-notifier --loglevel=error "@deepseek-ai/dsh@$($package.engines.dsh)" pnpm@11.25.0
# The office engine is optional and not shipped in this first version.
Get-ChildItem (Join-Path $host_ 'node_modules/@deepseek-ai') -Directory -Filter 'libreoffice-kit-win32-*' | Remove-Item -Recurse -Force

Write-Host '4. 窗口边框与光标动画（DSH 自带脚本）'
& (Join-Path $stage 'node/node.exe') (Join-Path $host_ 'node_modules/@deepseek-ai/dsh-cua-animations/native/build.mjs') --arch x64

Write-Host '5. 悬浮窗'
dotnet publish native/windows/Deepfall.Windows.csproj -c Release -o $stage "-p:DeepfallFeed=$FeedUrl" "-p:Version=$version"

Write-Host '5b. 桌宠蓝铃：插件里的 WebP 动图转成 6 列 PNG 网格（构建机自带的 ImageMagick；Windows 不一定装了 WebP 解码）'
$skin = Join-Path $stage 'skins/bluebell'
New-Item -ItemType Directory -Force $skin | Out-Null
$source = Get-Content skins/bluebell/skin.json -Raw | ConvertFrom-Json
$states = [ordered]@{}
foreach ($state in $source.states.PSObject.Properties) {
  $webp = Join-Path skins/bluebell $state.Value.file
  # Each frame's own time in milliseconds, straight from its ANMF chunk (24 bits at offset 12 of the chunk's data): ImageMagick
  # reports it in a unit that differs between builds.
  $bytes = [IO.File]::ReadAllBytes((Resolve-Path $webp)); $ms = @(); $at = 12
  while ($at + 8 -le $bytes.Length) {
    $size = [BitConverter]::ToInt32($bytes, $at + 4)
    if ([Text.Encoding]::ASCII.GetString($bytes, $at, 4) -eq 'ANMF') { $ms += $bytes[$at + 20] + 256 * $bytes[$at + 21] + 65536 * $bytes[$at + 22] }
    $at += 8 + $size + $size % 2
  }
  if ($ms.Count -lt 1 -or $ms.Count -gt 240 -or ($ms | Where-Object { $_ -lt 20 })) { throw "$($state.Name)：帧时长读不对" }
  # Lossless at zlib's top level: a 256-colour palette (ImageMagick's or pngquant's) cost a quarter to a third of the
  # newer actions' soft edges in a test (#589), so every pixel and its alpha stay as decoded.
  magick montage -background none $webp -coalesce -tile 6x -geometry +0+0 -strip -define png:compression-level=9 "PNG32:$(Join-Path $skin "$($state.Name).png")"
  $states[$state.Name] = [ordered]@{ file = "$($state.Name).png"; columns = 6; count = $ms.Count; ms = $ms }
}
[ordered]@{ format = $source.format; name = $source.name; author = $source.author; license = $source.license; scale = $source.scale; states = $states } |
  ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8NoBOM (Join-Path $skin 'skin.json')
Copy-Item skins/bluebell/LICENSE-ARTWORK $skin

Write-Host '6. Velopack 安装包'
dotnet tool update --global vpk --version 1.2.161
vpk pack --packId DeepfallApp --packVersion $version --packDir $stage --mainExe Deepfall.exe --packTitle Deepfall `
  --packAuthors 'Deepfall contributors' --icon native/windows/Deepfall.ico --outputDir (Join-Path $Out 'release')
$setup = Get-ChildItem (Join-Path $Out 'release') -Filter '*-Setup.exe' | Select-Object -First 1
Copy-Item $setup.FullName (Join-Path $Out 'release/Deepfall-Setup-win-x64.exe')

Write-Host '7. 产物核对'
$need = 'Deepfall.exe', 'node/node.exe', 'host/node_modules/@deepseek-ai/dsh/lib/bin.js', 'host/node_modules/.bin/pnpm.cmd',
  'host/node_modules/@deepseek-ai/dsh-cua-animations/native/bin/win32-x64/dsh-cua-animator.exe', "plugin/dsh-flash-control-$version.tgz",
  'skins/bluebell/skin.json', 'skins/bluebell/LICENSE-ARTWORK'
$need += @($states.Keys | ForEach-Object { "skins/bluebell/$_.png" })
$missing = $need | Where-Object { -not (Test-Path (Join-Path $stage $_)) }
if ($missing) { throw "缺少：$($missing -join '、')" }
$grids = Get-ChildItem $skin -Filter '*.png'
'蓝铃网格 {0} 张，共 {1:N0} 字节' -f $grids.Count, ($grids | Measure-Object Length -Sum).Sum
if (Get-ChildItem (Join-Path $host_ 'node_modules/@deepseek-ai') -Directory -Filter 'libreoffice-kit-win32-*') { throw '办公引擎不该进包。' }
Get-ChildItem (Join-Path $Out 'release') | ForEach-Object { '{0,12:N0}  {1}  {2}' -f $_.Length, (Get-FileHash $_.FullName).Hash.Substring(0, 16), $_.Name }
