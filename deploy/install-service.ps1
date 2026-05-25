<#
.SYNOPSIS
    Installs SunContractor ERP Node.js app as a Windows service using NSSM.

.DESCRIPTION
    - Stops and removes any existing SunContractorERP service
    - Installs a new service that auto-starts on boot
    - Auto-restarts after a crash (5 s delay, throttled to max once per 30 s)
    - Rotates stdout/stderr log files at 10 MB

.NOTES
    Run as Administrator.

    NSSM (Non-Sucking Service Manager) download:
      https://nssm.cc/download
    Extract nssm.exe to  C:\tools\nssm\nssm.exe  before running this script.

    Default install path:  D:\Projects\suncontracter
    Change $AppDir below if you install elsewhere.
#>

#Requires -RunAsAdministrator
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# ---- Configuration ----------------------------------------------------------
$ServiceName = 'SunContractorERP'
$AppDir      = 'D:\Projects\suncontracter'      # <-- change if needed
$NssmExe     = 'C:\tools\nssm\nssm.exe'
$LogDir      = "$AppDir\logs"
# ---- End configuration ------------------------------------------------------

# 1. Verify NSSM is present
if (-not (Test-Path $NssmExe)) {
    Write-Host ''
    Write-Host '  ERROR: NSSM not found.' -ForegroundColor Red
    Write-Host "         Expected: $NssmExe" -ForegroundColor Red
    Write-Host ''
    Write-Host '  Steps to fix:'
    Write-Host '    1. Download NSSM from  https://nssm.cc/download'
    Write-Host '    2. Extract nssm.exe (64-bit) to  C:\tools\nssm\'
    Write-Host '    3. Re-run this script as Administrator.'
    Write-Host ''
    exit 1
}

# 2. Find node.exe
try {
    $NodeExe = (Get-Command node -ErrorAction Stop).Source
} catch {
    Write-Host '  ERROR: node.exe not found on PATH.' -ForegroundColor Red
    Write-Host '  Install Node.js 18+ from https://nodejs.org/' -ForegroundColor Red
    exit 1
}
Write-Host "  node.exe : $NodeExe" -ForegroundColor Gray

# 3. Verify app directory
if (-not (Test-Path "$AppDir\src\backend\server.js")) {
    Write-Host ''
    Write-Host "  ERROR: App not found at $AppDir" -ForegroundColor Red
    Write-Host '  Move the project there first:' -ForegroundColor Red
    Write-Host "    xcopy /E /I /H /Y `"$env:USERPROFILE\OneDrive\Documents\suncontracter`" `"$AppDir`"" -ForegroundColor Yellow
    Write-Host ''
    exit 1
}

# 4. Create log directory
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# 5. Remove existing service if present
$existing = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Removing existing service '$ServiceName'..."
    & $NssmExe stop   $ServiceName confirm 2>$null
    & $NssmExe remove $ServiceName confirm
    Start-Sleep -Seconds 2
}

# 6. Install service
Write-Host "Installing service '$ServiceName'..."
$AppScript = 'src\backend\server.js'
& $NssmExe install $ServiceName $NodeExe $AppScript

# 7. Configure service parameters
& $NssmExe set $ServiceName AppDirectory       $AppDir
& $NssmExe set $ServiceName AppStdout          "$LogDir\service.log"
& $NssmExe set $ServiceName AppStderr          "$LogDir\service-error.log"
& $NssmExe set $ServiceName AppRotateFiles     1
& $NssmExe set $ServiceName AppRotateBytes     10485760   # 10 MB per file
& $NssmExe set $ServiceName AppRotateOnline    1           # rotate while running
& $NssmExe set $ServiceName Start              SERVICE_AUTO_START
& $NssmExe set $ServiceName ObjectName         LocalSystem
& $NssmExe set $ServiceName AppRestartDelay    5000        # restart 5 s after crash
& $NssmExe set $ServiceName AppThrottle        30000       # but no faster than once/30 s
& $NssmExe set $ServiceName AppNoConsole       1
& $NssmExe set $ServiceName Description        'SunContractor ERP — subcontractor billing API (Node.js)'

Write-Host ''
Write-Host '  Service installed successfully.' -ForegroundColor Green
Write-Host ''
Write-Host '  Useful commands:'
Write-Host "    Start :  nssm start $ServiceName"
Write-Host "    Stop  :  nssm stop  $ServiceName"
Write-Host "    Status:  Get-Service $ServiceName"
Write-Host "    Logs  :  Get-Content $LogDir\service.log -Tail 50 -Wait"
Write-Host ''

# 8. Start the service now
Write-Host "Starting '$ServiceName'..."
& $NssmExe start $ServiceName
Start-Sleep -Seconds 3

$svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($svc) {
    $colour = if ($svc.Status -eq 'Running') { 'Green' } else { 'Yellow' }
    Write-Host "  Service status: $($svc.Status)" -ForegroundColor $colour
} else {
    Write-Host '  Could not read service status.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host '  NEXT STEPS:' -ForegroundColor Cyan
Write-Host '    1. Verify the app is running: curl http://localhost:4000/api/v1/health'
Write-Host '    2. Install and start Caddy (see deploy\Caddyfile)'
Write-Host '    3. Update .env: PUBLIC_BASE_URL=https://YOUR_DOMAIN  and  TRUST_PROXY=true'
Write-Host '    4. Restart this service after updating .env:'
Write-Host "         nssm restart $ServiceName"
Write-Host ''
