# Shared helpers, dot-sourced by the other scripts:  . (Join-Path $PSScriptRoot "common.ps1")
# ASCII only (Windows PowerShell 5.1 reads BOM-less scripts as ANSI).

function Get-RelayDeskDataDir {
    <#
    .SYNOPSIS
      Where the local database and the agent config live: -DataDir, then RELAYDESK_DATA_DIR, then
      %USERPROFILE%\.relaydesk. Deliberately outside OneDrive (database files must not sync) and outside
      %LOCALAPPDATA% (the Claude desktop app sandbox redirects writes there).
    #>
    param([string]$Override)
    if ($Override) { return $Override }
    if ($env:RELAYDESK_DATA_DIR) { return $env:RELAYDESK_DATA_DIR }
    return (Join-Path $env:USERPROFILE ".relaydesk")
}

function Test-NodeVersion {
    $node = Get-Command node -ErrorAction SilentlyContinue
    if (-not $node) { throw "Node.js was not found on PATH. Install Node.js 24 LTS or newer from https://nodejs.org first." }
    $nodeVersion = (& node -p "process.versions.node")
    $parts = $nodeVersion.Split('.')
    $major = [int]$parts[0]
    $minor = [int]$parts[1]
    if ($major -lt 22 -or ($major -eq 22 -and $minor -lt 13)) {
        throw "Node.js 22.13 or newer is required (found $nodeVersion)."
    }
    return $nodeVersion
}
