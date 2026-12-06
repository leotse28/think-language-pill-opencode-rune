# Install script for think-language-pill v3.1 (Windows).
# Installs both halves:
#   1. The server plugin (this package) into ~/.config/opencode/plugins/ -
#      applies the mode's temperature and reasoning-language directive to
#      every model request.
#   2. The Rune desktop plugin (rune-plugin/) into
#      %APPDATA%\rune-opencode\plugins\think-lang\ - the composer pill that
#      sets the mode and writes the shared preference file.
# Existing installations are backed up first.
# Usage:  powershell -ExecutionPolicy Bypass -File install.ps1

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"

# --- 1. server plugin ---
$configHome = Join-Path $env:USERPROFILE ".config\opencode"
$targetPluginDir = Join-Path $configHome "plugins\think-language-temperature"

# Backups go OUTSIDE the plugins directory: OpenCode loads every directory
# under plugins/, so a .bak sibling would be loaded as a second, stale copy.
$backupHome = Join-Path $configHome "plugin-backups"
New-Item -ItemType Directory -Force -Path $backupHome | Out-Null
if (Test-Path $targetPluginDir) {
  $backup = Join-Path $backupHome "think-language-temperature.bak-$stamp"
  Copy-Item $targetPluginDir $backup -Recurse -Force
  Write-Host "backed up existing server plugin -> $backup"
}

New-Item -ItemType Directory -Force -Path (Join-Path $targetPluginDir "src") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $targetPluginDir "lib") | Out-Null

Copy-Item (Join-Path $repoRoot "package.json") $targetPluginDir -Force
Copy-Item (Join-Path $repoRoot "src\index.js") (Join-Path $targetPluginDir "src") -Force
Copy-Item (Join-Path $repoRoot "lib\think-language-temperature-core.js") (Join-Path $targetPluginDir "lib") -Force
Copy-Item (Join-Path $repoRoot "lib\think-language-temperature-pref.js") (Join-Path $targetPluginDir "lib") -Force
Copy-Item (Join-Path $repoRoot "lib\think-language-temperature-sessions.js") (Join-Path $targetPluginDir "lib") -Force

Write-Host "installed server plugin -> $targetPluginDir"

# --- 2. Rune desktop plugin (composer pill) ---
$runePlugins = Join-Path $env:APPDATA "rune-opencode\plugins\think-lang"

$runeBackupHome = Join-Path $env:APPDATA "rune-opencode\plugin-backups"
New-Item -ItemType Directory -Force -Path $runeBackupHome | Out-Null
if (Test-Path $runePlugins) {
  $backup = Join-Path $runeBackupHome "think-lang.bak-$stamp"
  Copy-Item $runePlugins $backup -Recurse -Force
  Write-Host "backed up existing Rune plugin -> $backup"
}

New-Item -ItemType Directory -Force -Path (Join-Path $runePlugins "locales") | Out-Null

Copy-Item (Join-Path $repoRoot "rune-plugin\plugin.toml") $runePlugins -Force
Copy-Item (Join-Path $repoRoot "rune-plugin\init.js") $runePlugins -Force
Copy-Item (Join-Path $repoRoot "rune-plugin\locales\en.json") (Join-Path $runePlugins "locales") -Force
Copy-Item (Join-Path $repoRoot "rune-plugin\locales\zh.json") (Join-Path $runePlugins "locales") -Force

Write-Host "installed Rune plugin  -> $runePlugins"
Write-Host ""
Write-Host "Done. Restart OpenCode (Rune), approve the think-lang plugin if asked,"
Write-Host "then use the 'Think: ...' pill above the composer (or /think-lang)."
