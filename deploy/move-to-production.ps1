<#
.SYNOPSIS
    Copies SunContractor ERP out of OneDrive into D:\Projects\suncontracter.

.DESCRIPTION
    OneDrive can lock files during sync, corrupt binary files, and cause
    EBUSY errors for a production server. This script copies the project
    (excluding node_modules) to D:\Projects\suncontracter, then reinstalls
    npm dependencies in the new location.

.NOTES
    Run as Administrator (or at least as the same user who owns the files).
    Run this ONCE when setting up production.
    After this, work from D:\Projects\suncontracter — not the OneDrive copy.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Source      = "$env:USERPROFILE\OneDrive\Documents\suncontracter"
$Destination = 'D:\Projects\suncontracter'

Write-Host ''
Write-Host 'SunContractor ERP — Move to production location'
Write-Host '================================================'
Write-Host "  From: $Source"
Write-Host "  To  : $Destination"
Write-Host ''

if (-not (Test-Path $Source)) {
    Write-Host "  ERROR: Source not found: $Source" -ForegroundColor Red
    exit 1
}

# Create destination
New-Item -ItemType Directory -Force -Path $Destination | Out-Null

# Robocopy (built-in Windows; handles long paths, retries locked files)
# /E = include subdirs (empty too), /XD = exclude node_modules and storage backups
# /MT:8 = 8 threads, /R:2 = 2 retries, /W:3 = 3 s wait between retries
Write-Host 'Copying files (excluding node_modules and storage/backups)...'
robocopy $Source $Destination /E /XD node_modules storage\backups .git /MT:8 /R:2 /W:3

# robocopy exit codes 0-7 are success / partial-success (not errors)
if ($LASTEXITCODE -ge 8) {
    Write-Host "  ERROR: robocopy failed with exit code $LASTEXITCODE" -ForegroundColor Red
    exit 1
}

# Install npm dependencies in new location
Write-Host ''
Write-Host 'Installing npm dependencies in production location...'
Push-Location $Destination
npm install --omit=dev
Pop-Location

Write-Host ''
Write-Host '  Files copied successfully.' -ForegroundColor Green
Write-Host ''
Write-Host '  NEXT STEPS (run from D:\Projects\suncontracter):' -ForegroundColor Cyan
Write-Host '    1. As Admin: powershell -File deploy\firewall-rules.ps1'
Write-Host '    2. Download NSSM to C:\tools\nssm\nssm.exe'
Write-Host '    3. As Admin: powershell -File deploy\install-service.ps1'
Write-Host '    4. Download Caddy to C:\caddy\caddy.exe'
Write-Host '    5. Edit deploy\Caddyfile — replace YOUR_DOMAIN with your real domain'
Write-Host '    6. As Admin: C:\caddy\caddy.exe service install --config D:\Projects\suncontracter\deploy\Caddyfile'
Write-Host '    7. As Admin: C:\caddy\caddy.exe service start'
Write-Host '    8. Update .env: PUBLIC_BASE_URL=https://YOUR_DOMAIN  and  TRUST_PROXY=true'
Write-Host '    9. Restart service: nssm restart SunContractorERP'
Write-Host '   10. Register backup task:'
Write-Host '         Register-ScheduledTask -Xml (Get-Content deploy\backup-task.xml -Raw) -TaskName "SunContractor ERP Nightly Backup" -Force'
Write-Host '   11. Test backup: npm run backup'
Write-Host '   12. Clear BOOTSTRAP_ADMIN_PASSWORD from .env, restart service.'
Write-Host ''
