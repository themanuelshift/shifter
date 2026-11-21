# SHIFTER launcher: serves the game folder on this PC only (127.0.0.1) and opens it in the browser.
# Plain Windows PowerShell, nothing to install, no admin needed. Close the window to stop.
param([switch]$NoOpen)
$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'game'))
if (-not $root.EndsWith('\')) { $root += '\' }

# a fixed port keeps your saves (the browser stores them per address); try a few in case it's taken
$listener = $null; $port = 0
foreach ($p in 8737..8747) {
  try { $l = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p); $l.Start(); $listener = $l; $port = $p; break } catch { }
}
if (-not $listener) { Write-Host 'Could not find a free port (8737-8747). Close other copies and try again.'; Read-Host 'Press Enter to close'; exit 1 }

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.glb' = 'model/gltf-binary'; '.gltf' = 'model/gltf+json'
  '.bin' = 'application/octet-stream'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.webp' = 'image/webp'
  '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.mp3' = 'audio/mpeg'; '.ogg' = 'audio/ogg'; '.wav' = 'audio/wav'
  '.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'; '.txt' = 'text/plain; charset=utf-8'
}
$url = "http://localhost:$port/"
$Host.UI.RawUI.WindowTitle = "SHIFTER - $url"
Write-Host ''
Write-Host "  SHIFTER is running at $url"
Write-Host '  Your browser should open by itself. Keep this window open while you play;'
Write-Host '  close it when you are done.'
Write-Host ''
if (-not $NoOpen) { Start-Process $url }

function Send($stream, [int]$code, [string]$status, [string]$type, [byte[]]$body) {
  $head = "HTTP/1.1 $code $status`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($head)
  $stream.Write($hb, 0, $hb.Length)
  if ($body.Length) { $stream.Write($body, 0, $body.Length) }
}

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream()
    $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 8192, $true)
    $line = $reader.ReadLine()
    while ($true) { $h = $reader.ReadLine(); if ($null -eq $h -or $h -eq '') { break } }
    if (-not $line) { continue }
    $parts = $line.Split(' ')
    $path = [Uri]::UnescapeDataString($parts[1].Split('?')[0])
    if ($path -eq '/' -or $path -eq '') { $path = '/index.html' }
    $file = [System.IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/').Replace('/', '\')))
    if (-not $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not [System.IO.File]::Exists($file)) {
      Send $stream 404 'Not Found' 'text/plain' ([System.Text.Encoding]::ASCII.GetBytes('not found'))
    } else {
      $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
      $type = $mime[$ext]; if (-not $type) { $type = 'application/octet-stream' }
      $body = if ($parts[0] -eq 'HEAD') { [byte[]]@() } else { [System.IO.File]::ReadAllBytes($file) }
      Send $stream 200 'OK' $type $body
    }
  } catch {
  } finally {
    $client.Close()
  }
}
