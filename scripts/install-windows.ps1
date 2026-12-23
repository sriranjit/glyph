#Requires -Version 5.1
<#
.SYNOPSIS
  Installs or updates GlyphBook on Windows to a fixed path (%LOCALAPPDATA%\GlyphBook\GlyphBook.exe),
  registers 'glyphbook', 'glyph', and 'glyphbook-update' terminal commands in User PATH, and creates
  permanent Desktop & Start Menu shortcuts that NEVER break on updates.

.EXAMPLE
  irm https://raw.githubusercontent.com/sriranjit/glyph/main/scripts/install-windows.ps1 | iex
#>

$ErrorActionPreference = 'Stop'
$Owner = 'sriranjit'
$Repo  = 'glyph'
$InstallDir   = Join-Path $env:LOCALAPPDATA 'GlyphBook'
$ExePath      = Join-Path $InstallDir 'GlyphBook.exe'
$CliCmd       = Join-Path $InstallDir 'glyphbook.cmd'
$AliasCmd     = Join-Path $InstallDir 'glyph.cmd'
$UpdCmd       = Join-Path $InstallDir 'glyphbook-update.cmd'
$LegacyUpdCmd = Join-Path $InstallDir 'glyph-update.cmd'
$VerFile      = Join-Path $InstallDir 'version.txt'
$ScriptUrl    = "https://raw.githubusercontent.com/$Owner/$Repo/main/scripts/install-windows.ps1"

Write-Host ''
Write-Host '=== GlyphBook for Windows — Installer & Updater ===' -ForegroundColor Cyan

# Ensure TLS 1.2 for PowerShell 5.1
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# 1. Query GitHub Releases for latest version & portable .exe asset
$ApiUrl = "https://api.github.com/repos/$Owner/$Repo/releases/latest"
Write-Host "Checking latest release at $Owner/$Repo..." -ForegroundColor Gray
$Release = Invoke-RestMethod -Uri $ApiUrl -Headers @{ 'User-Agent' = 'GlyphBook-Windows-Installer' }
$Tag = [string]$Release.tag_name
$LatestVer = $Tag.TrimStart('v', 'V')
$Asset = $Release.assets | Where-Object { $_.name -match 'Portable.*\.exe$' } | Select-Object -First 1
if (-not $Asset) {
  $Asset = $Release.assets | Where-Object { $_.name -match '\.exe$' -and $_.name -notmatch 'Setup' } | Select-Object -First 1
}
if (-not $Asset) {
  $Asset = $Release.assets | Where-Object { $_.name -match '\.exe$' } | Select-Object -First 1
}

if (-not $Asset) {
  throw "No Windows .exe asset found in release $Tag."
}

$InstalledVer = if (Test-Path $VerFile) { (Get-Content -Path $VerFile -Raw).Trim() } else { '' }
if ($InstalledVer) {
  Write-Host "Installed version : v$InstalledVer" -ForegroundColor Gray
}
Write-Host "Latest release    : v$LatestVer ($($Asset.name))" -ForegroundColor Green

# 2. Download to temporary file first (atomic swap)
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
$TmpExe = Join-Path $env:TEMP "glyphbook-download-$LatestVer-$(Get-Random).exe"

Write-Host "Downloading $($Asset.name)..." -ForegroundColor Yellow
$ProgressPreference = 'SilentlyContinue'
Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $TmpExe -UseBasicParsing
$ProgressPreference = 'Continue'

if (-not (Test-Path $TmpExe) -or ((Get-Item $TmpExe).Length -lt 1000000)) {
  throw 'Downloaded executable appears incomplete or corrupted.'
}

# 3. Stop any running GlyphBook / GlyphDesk / Glyph instance before replacing
foreach ($procName in @('GlyphBook', 'GlyphDesk', 'Glyph')) {
  $Running = Get-Process -Name $procName -ErrorAction SilentlyContinue
  if ($Running) {
    Write-Host "Closing running $procName instance to apply update..." -ForegroundColor Yellow
    $Running | ForEach-Object { try { $_.CloseMainWindow() | Out-Null } catch {} }
    Start-Sleep -Milliseconds 1200
    $Still = Get-Process -Name $procName -ErrorAction SilentlyContinue
    if ($Still) {
      $Still | Stop-Process -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 800
    }
  }
}

# 4. Replace fixed GlyphBook.exe in place with NTFS retry
$Replaced = $false
for ($try = 1; $try -le 12; $try++) {
  try {
    Move-Item -Path $TmpExe -Destination $ExePath -Force
    $Replaced = $true
    break
  } catch {
    Start-Sleep -Milliseconds 500
  }
}
if (-not $Replaced) {
  Remove-Item -Path $TmpExe -Force -ErrorAction SilentlyContinue
  throw "Could not replace $ExePath (file is locked). Close GlyphBook and re-run."
}
Set-Content -Path $VerFile -Value $LatestVer -Encoding ASCII

# 5. Install CLI shims: 'glyphbook', 'glyph', and 'glyphbook-update'
$CliBody = @"
@echo off
setlocal
start "" "%~dp0GlyphBook.exe" %*
"@
Set-Content -Path $CliCmd -Value $CliBody -Encoding ASCII
Set-Content -Path $AliasCmd -Value $CliBody -Encoding ASCII

$UpdateCmdBody = @"
@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm '$ScriptUrl' | iex"
"@
Set-Content -Path $UpdCmd -Value $UpdateCmdBody -Encoding ASCII
Set-Content -Path $LegacyUpdCmd -Value $UpdateCmdBody -Encoding ASCII

# 6. Add %LOCALAPPDATA%\GlyphBook to User PATH (idempotent)
$UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$PathParts = @()
if ($UserPath) {
  $PathParts = $UserPath -split ';' | Where-Object { $_.Trim() -ne '' }
}
$AlreadyInPath = $PathParts | Where-Object { $_.TrimEnd('\') -ieq $InstallDir.TrimEnd('\') }
if (-not $AlreadyInPath) {
  $NewPath = if ($UserPath) { "$UserPath;$InstallDir" } else { $InstallDir }
  [Environment]::SetEnvironmentVariable('Path', $NewPath, 'User')
  Write-Host "Added $InstallDir to your User PATH." -ForegroundColor Green
}
if ($env:Path -notlike "*$InstallDir*") {
  $env:Path = "$env:Path;$InstallDir"
}

# 7. Remove legacy Glyph / GlyphDesk shortcuts and create/refresh permanent GlyphBook shortcuts
try {
  $WshShell = New-Object -ComObject WScript.Shell
  foreach ($oldName in @('Glyph.lnk', 'GlyphDesk.lnk')) {
    foreach ($dir in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))) {
      $oldLnk = Join-Path $dir $oldName
      if (Test-Path $oldLnk) { Remove-Item -Path $oldLnk -Force -ErrorAction SilentlyContinue }
    }
  }
  # Redirect legacy %LOCALAPPDATA%\Glyph\glyph.cmd shim if present so old PATH entries launch GlyphBook
  foreach ($oldDirName in @('Glyph', 'GlyphDesk')) {
    $oldDir = Join-Path $env:LOCALAPPDATA $oldDirName
    if (Test-Path $oldDir) {
      Set-Content -Path (Join-Path $oldDir 'glyph.cmd') -Value "@echo off`r`nstart `"`" `"$ExePath`" %*`r`n" -Encoding ASCII -ErrorAction SilentlyContinue
      Set-Content -Path (Join-Path $oldDir 'glyph-update.cmd') -Value $UpdateCmdBody -Encoding ASCII -ErrorAction SilentlyContinue
    }
  }
  $ShortcutTargets = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'GlyphBook.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'GlyphBook.lnk')
  )
  foreach ($LnkPath in $ShortcutTargets) {
    $Sc = $WshShell.CreateShortcut($LnkPath)
    $Sc.TargetPath = $ExePath
    $Sc.WorkingDirectory = $InstallDir
    $Sc.IconLocation = "$ExePath,0"
    $Sc.Description = 'GlyphBook - Modern Desktop Workspace for Text, Code, Excel & Draw'
    $Sc.Save()
  }
  Write-Host 'Desktop & Start Menu shortcuts updated (permanent path: GlyphBook.exe).' -ForegroundColor Green
} catch {
  Write-Warning "Could not update shortcuts automatically: $($_.Exception.Message)"
}

Write-Host ''
Write-Host "GlyphBook v$LatestVer is ready!" -ForegroundColor Green
Write-Host '  Launch from terminal : glyphbook   (or: glyph myfile.txt)' -ForegroundColor Cyan
Write-Host '  Update anytime       : glyphbook-update' -ForegroundColor Cyan
Write-Host "  Install location     : $ExePath" -ForegroundColor Gray
Write-Host ''
