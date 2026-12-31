# SlideStudio local server for Windows. Uses only the PowerShell that ships with Windows.
$ErrorActionPreference = 'Stop'
$port = 8000 # Fixed: the browser keeps your saved work per address.
$url = "http://localhost:$port/"
$root = [IO.Path]::GetFullPath([IO.Path]::Combine($PSScriptRoot, '..', 'app'))
$types = @{
    '.html' = 'text/html; charset=utf-8'
    '.js'   = 'text/javascript; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
}

function Open-Browser {
    if (-not $env:SLIDESTUDIO_NO_BROWSER) { Start-Process $url }
}

function Send($response, $status, $type, [byte[]] $body, $head) {
    $response.StatusCode = $status
    $response.ContentType = $type
    $response.Headers['Cache-Control'] = 'no-cache'
    $response.ContentLength64 = $body.Length
    if (-not $head) { $response.OutputStream.Write($body, 0, $body.Length) }
    $response.Close()
}

$listener = New-Object System.Net.HttpListener
# "localhost" needs no administrator rights.
$listener.Prefixes.Add($url)
try {
    $listener.Start()
}
catch {
    try { $reply = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 "${url}__slidestudio").Content }
    catch { $reply = '' }
    if ("$reply" -eq 'slidestudio-server') {
        Write-Host "SlideStudio is already running. Opening $url"
        Open-Browser
        exit 0
    }
    Write-Host "Port $port is used by another program. Close it and start SlideStudio again."
    exit 1
}

Write-Host ''
Write-Host "SlideStudio is running at $url"
Write-Host 'Keep this window open. Close it to stop.'
Write-Host ''
Open-Browser

while ($listener.IsListening) {
    $task = $listener.GetContextAsync()
    # Waiting in short steps keeps Ctrl+C working.
    while (-not $task.Wait(500)) { }
    $context = $task.Result
    try {
        if (-not $context.Request.IsLocal) {
            $context.Response.Abort()
            continue
        }
        $head = $context.Request.HttpMethod -eq 'HEAD'
        $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)
        if ($path -eq '/__slidestudio') {
            Send $context.Response 200 'text/plain' ([Text.Encoding]::ASCII.GetBytes('slidestudio-server')) $head
            continue
        }
        if ($path.EndsWith('/')) { $path += 'index.html' }
        $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $path.TrimStart('/')))
        $inside = $file.StartsWith($root + [IO.Path]::DirectorySeparatorChar)
        if ($inside -and [IO.File]::Exists($file)) {
            $type = $types[[IO.Path]::GetExtension($file).ToLower()]
            if (-not $type) { $type = 'application/octet-stream' }
            Send $context.Response 200 $type ([IO.File]::ReadAllBytes($file)) $head
        }
        else {
            Send $context.Response 404 'text/plain' ([Text.Encoding]::ASCII.GetBytes('Not found')) $head
        }
    }
    catch {
        # The browser closed the connection early; keep serving.
        $context.Response.Abort()
    }
}
