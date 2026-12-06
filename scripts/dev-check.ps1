$ErrorActionPreference = 'SilentlyContinue'

$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root 'node_modules\electron\dist\electron.exe'

$proc = Start-Process -FilePath $exe -ArgumentList $root -PassThru
Start-Sleep -Seconds 10

$alive = -not $proc.HasExited
if ($alive) { Stop-Process -Id $proc.Id -Force }

"process alive after 10s: $alive"

$ud = Join-Path $env:APPDATA 'leazy-ide'
"userData exists: $(Test-Path $ud)"
Get-ChildItem $ud | Select-Object Name, Length | Format-Table -AutoSize

Get-Process electron | Stop-Process -Force