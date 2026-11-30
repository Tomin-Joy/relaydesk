<#
.SYNOPSIS
  One-time setup for RelayDesk: checks Node.js, installs the pinned packages, creates the local data folder,
  installs the Claude Code skill that teaches Claude how to talk to RelayDesk, and runs diagnostics.

.DESCRIPTION
  Local runs use an embedded Postgres (PGlite) in %USERPROFILE%\.relaydesk\data, so nothing is needed besides
  Node.js. Production runs on Vercel or Render with a hosted Postgres (see README). Re-running is safe.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -NoSkill
#>
param(
    [string]$DataDir = "",
    [switch]$NoSkill
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "common.ps1")
$DataDir = Get-RelayDeskDataDir $DataDir
$env:NEXT_TELEMETRY_DISABLED = "1"
$env:RELAYDESK_DATA_DIR = $DataDir

Write-Host "== RelayDesk setup ==" -ForegroundColor Cyan
$nodeVersion = Test-NodeVersion
Write-Host "Node.js $nodeVersion"

New-Item -ItemType Directory -Force (Join-Path $DataDir "data") | Out-Null

Push-Location $root
try {
    if (Test-Path (Join-Path $root "package-lock.json")) {
        Write-Host "Installing pinned packages (npm ci)..."
        & npm ci --no-audit --no-fund
    } else {
        Write-Host "Installing packages (npm install)..."
        & npm install --no-audit --no-fund
    }
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }

    if (-not $NoSkill) {
        # The skill is what makes Claude Code sessions (in any project) know how to reach you through RelayDesk.
        $skillDir = Join-Path $env:USERPROFILE ".claude\skills\relaydesk"
        Write-Host "Installing the Claude Code skill to $skillDir ..."
        New-Item -ItemType Directory -Force (Join-Path $skillDir "scripts") | Out-Null
        Copy-Item (Join-Path $root "skill\SKILL.md") (Join-Path $skillDir "SKILL.md") -Force
        Copy-Item (Join-Path $root "skill\scripts\relay.mjs") (Join-Path $skillDir "scripts\relay.mjs") -Force
    }

    Write-Host ""
    Write-Host "== Diagnostics ==" -ForegroundColor Cyan
    & npm run --silent diagnose
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "Done. Start RelayDesk locally by double-clicking 'Start RelayDesk.cmd' or with:" -ForegroundColor Green
Write-Host "  powershell -ExecutionPolicy Bypass -File `"$root\scripts\run.ps1`""
Write-Host "Then open http://localhost:3000/setup to choose your password."
Write-Host "Data folder: $DataDir"
