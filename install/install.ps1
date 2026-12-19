param(
  [string]$RepoUrl = 'https://github.com/qq939/dsh-airdive.git',
  [string]$InstallDir = "$env:USERPROFILE\.airdive\dsh-airdive"
)
$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$candidate = Split-Path -Parent $scriptDir
if (Test-Path (Join-Path $candidate 'bin\air-dive.mjs')) {
  $root = $candidate
} else {
  if (-not (Test-Path (Join-Path $InstallDir 'bin\air-dive.mjs'))) {
    Write-Output "[air-dive] cloning $RepoUrl -> $InstallDir"
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $InstallDir) | Out-Null
    git clone --depth 1 $RepoUrl $InstallDir
  }
  $root = $InstallDir
}
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) { throw '[air-dive] Node.js 18+ is required (node not found in PATH).' }
$node = $nodeCmd.Source
$nodeMajor = [int](& $node -e 'console.log(process.versions.node.split(".")[0])')
if ($nodeMajor -lt 18) { throw "[air-dive] Node.js 18+ required, have $(& $node -v)" }

# CLI wrapper
$binDir = Join-Path $env:USERPROFILE '.airdive\bin'
New-Item -ItemType Directory -Force -Path $binDir | Out-Null
$cmdPath = Join-Path $binDir 'air-dive.cmd'
$lines = @('@echo off', ('"' + $node + '" "' + (Join-Path $root 'bin\air-dive.mjs') + '" %*'))
[IO.File]::WriteAllText($cmdPath, ($lines -join "`r`n") + "`r`n")
Write-Output "[air-dive] CLI shim: $cmdPath  (add $binDir to PATH if needed)"

# WorkBuddy skill
$wb = Join-Path $env:USERPROFILE '.workbuddy'
if (Test-Path $wb) {
  $skillDir = Join-Path $wb 'skills\air-dive'
  New-Item -ItemType Directory -Force -Path $skillDir | Out-Null
  Copy-Item (Join-Path $root 'skill\SKILL.md') (Join-Path $skillDir 'SKILL.md') -Force
  Write-Output "[air-dive] installed WorkBuddy skill: $skillDir\SKILL.md"

  # Merge the MCP entry in ~/.workbuddy/mcp.json, preserving other servers.
  $mcpPath = Join-Path $wb 'mcp.json'
  $doc = $null
  if (Test-Path $mcpPath) {
    Copy-Item $mcpPath ($mcpPath + '.bak-' + (Get-Date -Format 'yyyyMMdd-HHmmss')) -Force
    try { $doc = Get-Content $mcpPath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $doc = $null }
  }
  if ($null -eq $doc) { $doc = [pscustomobject]@{} }
  if (-not ($doc.PSObject.Properties.Name -contains 'mcpServers')) { $doc | Add-Member -MemberType NoteProperty -Name mcpServers -Value ([pscustomobject]@{}) }
  $entry = [pscustomobject]@{ command = $node; args = @((Join-Path $root 'bin\air-dive.mjs'), 'serve') }
  if ($doc.mcpServers.PSObject.Properties.Name -contains 'air-dive') {
    $doc.mcpServers.'air-dive' = $entry
  } else {
    $doc.mcpServers | Add-Member -MemberType NoteProperty -Name 'air-dive' -Value $entry
  }
  [IO.File]::WriteAllText($mcpPath, ($doc | ConvertTo-Json -Depth 20), (New-Object System.Text.UTF8Encoding($false)))
  Write-Output "[air-dive] merged MCP server into $mcpPath"
  Write-Output '[air-dive] Restart WorkBuddy to load mcp.json and the skill.'
}

Write-Output ''
Write-Output "[air-dive] installed at: $root"
Write-Output "[air-dive] verify: & '$node' '$(Join-Path $root 'bin\air-dive.mjs')' doctor"
Write-Output "[air-dive] dashboard: & '$node' '$(Join-Path $root 'bin\air-dive.mjs')' dashboard  -> http://127.0.0.1:47321/"
