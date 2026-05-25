<#
.SYNOPSIS
    Configures Windows Firewall for SunContractor ERP production.

.DESCRIPTION
    ALLOWS:
      TCP 80   — Caddy HTTP (required for Let's Encrypt ACME challenge)
      TCP 443  — Caddy HTTPS

    BLOCKS (external internet only; localhost is unaffected):
      TCP 4000 — Node.js app   (only Caddy should talk to it)
      TCP 5432 — PostgreSQL    (local connections only — never expose to internet)

.NOTES
    Run as Administrator.
    Also forward ONLY ports 80 and 443 in your router / NAT.
    Do NOT forward 4000 or 5432.
#>

#Requires -RunAsAdministrator
Set-StrictMode -Version Latest

function Add-Rule {
    param($Name, $Port, $Action, $Remote = 'Any')

    # Remove existing rule with the same name to avoid duplicates
    Remove-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue

    $params = @{
        DisplayName   = $Name
        Direction     = 'Inbound'
        Protocol      = 'TCP'
        LocalPort     = $Port
        Action        = $Action
        Profile       = 'Any'
        Enabled       = 'True'
    }
    if ($Remote -ne 'Any') {
        $params['RemoteAddress'] = $Remote
    }

    New-NetFirewallRule @params | Out-Null
    $icon = if ($Action -eq 'Allow') { '  ALLOW' } else { '  BLOCK' }
    Write-Host "$icon  TCP $Port  ($Name)" -ForegroundColor $(if ($Action -eq 'Allow') { 'Green' } else { 'Red' })
}

Write-Host ''
Write-Host 'Configuring Windows Firewall for SunContractor ERP...'
Write-Host ''

# Allow HTTP (80) — required for Let's Encrypt ACME challenge
Add-Rule 'SunContractor HTTP (Caddy ACME)'  80   'Allow'

# Allow HTTPS (443)
Add-Rule 'SunContractor HTTPS (Caddy)'      443  'Allow'

# Block direct internet access to Node.js (4000)
# RemoteAddress 'Internet' = any address that is not localhost / private ranges
Add-Rule 'Block SunContractor Node direct'  4000 'Block' 'Internet'

# Block PostgreSQL from internet (5432)
Add-Rule 'Block PostgreSQL external'        5432 'Block' 'Internet'

Write-Host ''
Write-Host 'Firewall rules applied.' -ForegroundColor Green
Write-Host ''
Write-Host '  IMPORTANT - also configure your router / NAT:' -ForegroundColor Yellow
Write-Host '    Forward  TCP 80  -> this machine (for ACME challenge)' -ForegroundColor Yellow
Write-Host '    Forward  TCP 443 -> this machine (HTTPS traffic)'      -ForegroundColor Yellow
Write-Host '    Do NOT forward 4000 or 5432.'                          -ForegroundColor Yellow
Write-Host ''
