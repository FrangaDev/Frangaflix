param(
    [string]$MpvPath,
    [ValidateRange(207, 600)][int]$VideoSeconds = 300
)

$ErrorActionPreference = 'Stop'
$expectedSize = 10348486808L
$firstByte = 201588736L
$lastByte = 203685887L
$report = [ordered]@{
    archivoEsperadoBytes = $expectedSize
    objetivoVideoSegundos = $VideoSeconds
    rango = [ordered]@{ inicio = $firstByte; fin = $lastByte; http = $null; archivoBytes = $null; bytes = 0; ms = $null }
    reproduccion = $null
}

if (!$MpvPath) {
    $bundled = Join-Path $PSScriptRoot 'mpv\mpv.exe'
    if (Test-Path -LiteralPath $bundled -PathType Leaf) { $MpvPath = $bundled }
    else { $MpvPath = (Read-Host 'Ruta a mpv.exe de la portable').Trim('"') }
}
if (!(Test-Path -LiteralPath $MpvPath -PathType Leaf)) { throw 'No se encontró mpv.exe.' }
$MpvPath = (Resolve-Path -LiteralPath $MpvPath).Path

$protected = Read-Host 'Pegá acá el enlace temporal directo del CDN de TorBox' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($protected)
try { $direct = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $protected.Dispose()
}
$address = $null
if (![Uri]::TryCreate($direct, [UriKind]::Absolute, [ref]$address) -or
    $address.Scheme -ne 'https' -or $address.UserInfo -or !$address.IsDefaultPort -or
    $address.Host -eq 'api.torbox.app' -or
    $address.Host -notmatch '\.(tb-cdn\.(cx|earth|io|pw|sh|st|to)|torbox\.app)$') {
    throw 'Usá una URL HTTPS directa del CDN de TorBox obtenida desde tu cuenta.'
}

Add-Type -AssemblyName System.Net.Http
$handler = New-Object System.Net.Http.HttpClientHandler
$handler.AllowAutoRedirect = $false
$http = [Net.Http.HttpClient]::new($handler)
$request = [Net.Http.HttpRequestMessage]::new([Net.Http.HttpMethod]::Get, $address)
$request.Headers.Range = [Net.Http.Headers.RangeHeaderValue]::new($firstByte, $lastByte)
$request.Headers.AcceptEncoding.ParseAdd('identity')
$deadline = [Threading.CancellationTokenSource]::new(20000)
$clock = [Diagnostics.Stopwatch]::StartNew()
$response = $null
try {
    $response = $http.SendAsync($request, [Net.Http.HttpCompletionOption]::ResponseHeadersRead, $deadline.Token).GetAwaiter().GetResult()
    $report.rango.http = [int]$response.StatusCode
    $contentRange = $response.Content.Headers.ContentRange
    if ($contentRange) { $report.rango.archivoBytes = $contentRange.Length }
    if ($report.rango.http -eq 206 -and $contentRange.From -eq $firstByte -and
        $contentRange.To -eq $lastByte -and $contentRange.Length -eq $expectedSize) {
        $body = $response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
        $buffer = [byte[]]::new(65536)
        $expected = $lastByte - $firstByte + 1
        while ($report.rango.bytes -lt $expected) {
            $length = [Math]::Min($buffer.Length, $expected - $report.rango.bytes)
            $read = $body.ReadAsync($buffer, 0, [int]$length, $deadline.Token).GetAwaiter().GetResult()
            if (!$read) { break }
            $report.rango.bytes += $read
        }
    }
} catch {
    $report.rango.fallo = if ($deadline.IsCancellationRequested) { 'tiempo_agotado' } else { 'conexion' }
} finally {
    $report.rango.ms = $clock.ElapsedMilliseconds
    if ($response) { $response.Dispose() }
    $request.Dispose()
    $http.Dispose()
    $deadline.Dispose()
}

$reportPath = Join-Path $PSScriptRoot 'diagnostico-torbox-directo.json'
if ($report.rango.bytes -ne ($lastByte - $firstByte + 1)) {
    $report | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $reportPath -Encoding UTF8
    Write-Host 'La lectura directa no entregó el rango completo del archivo esperado.'
    Write-Host "Informe guardado en $reportPath"
    return
}

function Send-MpvCommand($command) {
    $writer.WriteLine((ConvertTo-Json -InputObject @{ command = $command } -Depth 4 -Compress))
    $pending = $reader.ReadLineAsync()
    while ($pending.Wait(5000)) {
        if (!$pending.Result) { throw 'mpv cerró la conexión.' }
        $reply = ConvertFrom-Json -InputObject $pending.Result
        if ($reply.PSObject.Properties['error']) {
            if ($reply.error -eq 'success') { return $reply.data }
            return $null
        }
        $pending = $reader.ReadLineAsync()
    }
    throw 'mpv no respondió.'
}

$report.reproduccion = [ordered]@{ motor = 'mpv'; llegadaVideoSegundos = 0; pausasCarga = 0; msHastaReproducir = $null; resultado = 'interrumpida' }
$pipeName = 'frangaflix-torbox-' + [Guid]::NewGuid().ToString('N')
$process = $null
$pipe = $null
$writer = $null
$reader = $null
try {
    $process = Start-Process -FilePath $MpvPath -ArgumentList @(
        '--no-config', '--load-scripts=no', '--terminal=no', '--force-window=yes', '--idle=yes',
        '--save-position-on-quit=no', '--cache-secs=15', '--title=TorBox-directo-Frangaflix',
        "--input-ipc-server=\\.\pipe\$pipeName"
    ) -PassThru
    $pipe = [IO.Pipes.NamedPipeClientStream]::new('.', $pipeName, [IO.Pipes.PipeDirection]::InOut)
    $pipe.Connect(7000)
    $writer = [IO.StreamWriter]::new($pipe, [Text.UTF8Encoding]::new($false), 1024, $true)
    $writer.AutoFlush = $true
    $reader = [IO.StreamReader]::new($pipe, [Text.Encoding]::UTF8, $false, 1024, $true)
    [void](Send-MpvCommand @('loadfile', $direct, 'replace'))
    $direct = $null
    $clock.Restart()
    $lastProgress = 0L
    $loading = $false
    while (!$process.HasExited -and $clock.Elapsed.TotalSeconds -lt ($VideoSeconds + 75)) {
        $position = Send-MpvCommand @('get_property', 'time-pos')
        $isLoading = Send-MpvCommand @('get_property', 'paused-for-cache')
        if ($position -gt $report.reproduccion.llegadaVideoSegundos) {
            $report.reproduccion.llegadaVideoSegundos = $position
            $lastProgress = $clock.ElapsedMilliseconds
            if ($null -eq $report.reproduccion.msHastaReproducir) {
                $report.reproduccion.msHastaReproducir = $lastProgress
            }
        }
        if ($isLoading -and !$loading -and $null -ne $report.reproduccion.msHastaReproducir) {
            $report.reproduccion.pausasCarga++
        }
        $loading = $isLoading
        if ($position -ge $VideoSeconds) {
            $report.reproduccion.resultado = 'completa'
            break
        }
        if ($clock.ElapsedMilliseconds - $lastProgress -gt 25000) {
            $report.reproduccion.resultado = 'sin_avance'
            break
        }
        Start-Sleep -Milliseconds 500
    }
} catch {
    $report.reproduccion.resultado = 'conexion_mpv'
} finally {
    if ($writer) { $writer.Dispose() }
    if ($reader) { $reader.Dispose() }
    if ($pipe) { $pipe.Dispose() }
    if ($process -and !$process.HasExited) { $process.Kill() }
    $report | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $reportPath -Encoding UTF8
    Write-Host "Informe guardado en $reportPath"
}
