# Builds SHIFTER and packages it as a zip a Windows friend can unzip and double-click.
# usage: powershell -ExecutionPolicy Bypass -File tools/package-win.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
npm run build | Out-Host
$stamp = Get-Date -Format 'yyyy-MM-dd'
$out = Join-Path (Get-Location) 'release'
$dir = Join-Path $out 'SHIFTER'
if (Test-Path $dir) { Remove-Item -Recurse -Force $dir }
New-Item -ItemType Directory -Force (Join-Path $dir 'game') | Out-Null
Copy-Item -Recurse -Force 'dist\*' (Join-Path $dir 'game')
Copy-Item 'tools\win\serve.ps1', 'tools\win\Play SHIFTER.bat', 'tools\win\README.txt' $dir
$zip = Join-Path $out "SHIFTER-windows-$stamp.zip"
if (Test-Path $zip) { Remove-Item -Force $zip }
Compress-Archive -Path $dir -DestinationPath $zip
Write-Host "packaged $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"
