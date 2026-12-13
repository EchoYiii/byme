$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$cacheRoot = Join-Path $projectRoot 'electron-builder-cache'
$packageJson = Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json
$installerName = '{0} Setup {1}.exe' -f $packageJson.build.productName, $packageJson.version

Set-Location -LiteralPath $projectRoot

$env:ELECTRON_BUILDER_CACHE = $cacheRoot
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://mirrors.huaweicloud.com/electron-builder-binaries/'

Write-Host "Project root: $projectRoot"
Write-Host "Builder cache: $cacheRoot"
Write-Host 'Patching electron-builder NSIS flow...'
& node .\patch-electron-builder-nsis.js

if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Write-Host 'Starting release build...'

& npm.cmd run build

if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Write-Host 'Release build completed.'
Write-Host ("Installer: {0}" -f (Join-Path $projectRoot "release\$installerName"))
