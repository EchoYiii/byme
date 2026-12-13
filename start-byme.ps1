# ByMe Desktop Companion - Quick Launch Script
# Double-click this script to quickly start the desktop companion.
$scriptPath = $MyInvocation.MyCommand.Definition
$scriptDir = Split-Path $scriptPath -Parent

# Windows PowerShell 5.1 needs a UTF-8 BOM to read Chinese text correctly.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host "启动 ByMe 桌面精灵..." -ForegroundColor Cyan

# Check whether dependencies are installed.
if (-not (Test-Path "$scriptDir\node_modules")) {
    Write-Host "正在安装依赖..." -ForegroundColor Yellow
    Set-Location $scriptDir
    npm install
}

# Start the development server and Electron.
Set-Location $scriptDir
npm run electron:dev
