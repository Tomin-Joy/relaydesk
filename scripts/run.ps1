<#
.SYNOPSIS
  Start RelayDesk locally at http://localhost:3000 and open the browser.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\run.ps1            # build when needed, then start
  powershell -ExecutionPolicy Bypass -File scripts\run.ps1 -Dev       # development server with hot reload
  powershell -ExecutionPolicy Bypass -File scripts\run.ps1 -Rebuild   # force a fresh production build
  powershell -ExecutionPolicy Bypass -File scripts\run.ps1 -Lan       # also listen on the Wi-Fi (phone on the same network)
  powershell -ExecutionPolicy Bypass -File scripts\run.ps1 -NoBrowser
#>
param(
    [string]$DataDir = "",
    [int]$Port = 3000,
    [switch]$Dev,
    [switch]$Rebuild,
    [switch]$Lan,
    [switch]$NoBrowser
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "common.ps1")
$DataDir = Get-RelayDeskDataDir $DataDir
$env:NEXT_TELEMETRY_DISABLED = "1"
$env:RELAYDESK_DATA_DIR = $DataDir
if (-not (Test-Path (Join-Path $root "node_modules"))) {
    throw "Packages are not installed yet - run scripts\setup.ps1 first."
}
New-Item -ItemType Directory -Force (Join-Path $DataDir "data") | Out-Null

$bindHost = "127.0.0.1"
if ($Lan) { $bindHost = "0.0.0.0" }
$url = "http://localhost:$Port"

Push-Location $root
try {
    if (-not $NoBrowser) {
        Start-Job -ScriptBlock { param($u) Start-Sleep -Seconds 6; Start-Process $u } -ArgumentList $url | Out-Null
    }

    if ($Dev) {
        Write-Host "Development server at $url  (Ctrl+C to stop)" -ForegroundColor Green
        & npx next dev -p $Port -H $bindHost
    } else {
        if ($Rebuild -or -not (Test-Path (Join-Path $root ".next\BUILD_ID"))) {
            Write-Host "Building the app (the first build takes about a minute)..."
            & npx next build
            if ($LASTEXITCODE -ne 0) { throw "build failed" }
        }
        Write-Host "RelayDesk running at $url  (Ctrl+C to stop)" -ForegroundColor Green
        if ($Lan) { Write-Host "On the phone (same Wi-Fi) use http://<this PC's IP>:$Port - note that push notifications need HTTPS; use ntfy locally." }
        & npx next start -p $Port -H $bindHost
    }
} finally {
    Pop-Location
}
