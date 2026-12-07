param(
    [switch]$NoBrowser,
    [int]$LauncherId,
    [string]$StopEventName
)

$ErrorActionPreference = 'Stop'

if (!$LauncherId) {
    # The worker has no console and can finish shutdown after the window closes.
    $stopEventName = 'Local\LiquorseumStop-' + [Guid]::NewGuid().ToString('N')
    $stop = [System.Threading.EventWaitHandle]::new($false, 'ManualReset', $stopEventName)
    $worker = [System.Diagnostics.Process]::new()
    $worker.StartInfo.FileName = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
    $worker.StartInfo.Arguments = "-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$PSCommandPath`" -LauncherId $PID -StopEventName $stopEventName"
    if ($NoBrowser) { $worker.StartInfo.Arguments += ' -NoBrowser' }
    $worker.StartInfo.UseShellExecute = $false
    $worker.StartInfo.CreateNoWindow = $true
    $worker.StartInfo.RedirectStandardInput = $true
    $worker.StartInfo.RedirectStandardOutput = $true
    $worker.StartInfo.RedirectStandardError = $true
    $worker.StartInfo.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $worker.StartInfo.StandardErrorEncoding = [System.Text.Encoding]::UTF8

    try {
        $null = $worker.Start()
        $worker.StandardInput.Dispose()
        $readers = @($worker.StandardOutput, $worker.StandardError)
        $reads = @($readers[0].ReadLineAsync(), $readers[1].ReadLineAsync())
        if ([Console]::IsInputRedirected) {
            $inputReader = [System.IO.StreamReader]::new([Console]::OpenStandardInput())
            $enter = $inputReader.ReadLineAsync()
        }

        while (!$worker.HasExited -or $reads[0] -or $reads[1]) {
            for ($i = 0; $i -lt $readers.Count; $i++) {
                while ($reads[$i] -and $reads[$i].IsCompleted) {
                    $line = $reads[$i].GetAwaiter().GetResult()
                    if ($null -eq $line) { $reads[$i] = $null; break }
                    Write-Host $line
                    $reads[$i] = $readers[$i].ReadLineAsync()
                }
            }
            if (!$stop.WaitOne(0)) {
                $stopRequested = if ([Console]::IsInputRedirected) {
                    $enter.IsCompleted
                } else {
                    [Console]::KeyAvailable -and [Console]::ReadKey($true).Key -eq 'Enter'
                }
                if ($stopRequested) { $null = $stop.Set() }
            }
            Start-Sleep -Milliseconds 100
        }
        exit $worker.ExitCode
    } finally {
        $null = $stop.Set()
        $stop.Dispose()
        $worker.Dispose()
    }
}

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$stop = [System.Threading.EventWaitHandle]::OpenExisting($StopEventName)
$launcher = [System.Diagnostics.Process]::GetProcessById($LauncherId)
# Open the handle now so HasExited can detect when this launcher instance exits.
$null = $launcher.Handle
function Test-StopRequested {
    return $stop.WaitOne(0) -or $launcher.HasExited
}
$appDirectory = Split-Path -Parent $PSScriptRoot
$dbScript = Join-Path $PSScriptRoot 'local-db.ps1'
$siteUrl = 'http://127.0.0.1:3000'
$launcherLock = [System.Threading.Mutex]::new($false, 'Local\LiquorseumLocalLauncher')
$locked = $false
$dbStarted = $false
$siteProcess = $null
$exitCode = 0

Push-Location -LiteralPath $appDirectory
try {
    try { $locked = $launcherLock.WaitOne(0) }
    catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Liquorseum 실행기가 이미 열려 있습니다.' }
    if (Test-StopRequested) { return }

    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (!$node -or !$npm -or ((& $node.Source --version) -notmatch '^v24\.')) {
        throw 'Node.js 24와 npm을 설치한 뒤 실행기를 다시 여세요.'
    }

    $socket = [System.Net.Sockets.TcpClient]::new()
    try {
        try { $socket.Connect('127.0.0.1', 3000) } catch [System.Net.Sockets.SocketException] {}
        if ($socket.Connected) { throw '3000번 포트가 사용 중입니다. 해당 프로그램을 종료한 뒤 다시 실행하세요.' }
    } finally { $socket.Dispose() }

    if (!(Test-Path -LiteralPath '.env.local')) {
        Copy-Item -LiteralPath '.env.example' -Destination '.env.local'
    }
    if (!(Test-Path -LiteralPath 'node_modules/.bin/next.cmd')) {
        Write-Host '앱 패키지를 설치합니다.'
        & $npm.Source ci
        if ($LASTEXITCODE -ne 0) { throw '패키지 설치 실패. 위 npm 오류를 확인하세요.' }
    }
    if (Test-StopRequested) { return }

    # A custom DATABASE_URL is managed separately by its owner.
    & $node.Source --env-file=.env.local -e "process.exit(process.env.DATABASE_URL === 'postgresql://liquorseum@127.0.0.1:55439/liquorseum_dev' ? 0 : 2)"
    if ($LASTEXITCODE -eq 0) {
        & $dbScript start -Initialize -StartedByLauncher ([ref]$dbStarted)
        if (Test-StopRequested) { return }
        & $npm.Source run db:init
        if ($LASTEXITCODE -ne 0) { throw '개발 DB 스키마 준비 실패' }
    } elseif ($LASTEXITCODE -ne 2) {
        throw '개발 환경 설정을 읽지 못했습니다.'
    }
    if (Test-StopRequested) { return }

    $logs = Join-Path $appDirectory '.data'
    New-Item -ItemType Directory -Path $logs -Force | Out-Null
    $siteProcess = Start-Process -FilePath $env:ComSpec -ArgumentList '/d /c npm.cmd run dev -- --port 3000' `
        -WorkingDirectory $appDirectory -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $logs 'launcher-site.log') `
        -RedirectStandardError (Join-Path $logs 'launcher-site-error.log')

    Write-Host '사이트가 준비되기를 기다립니다.'
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    do {
        if (Test-StopRequested) { return }
        if ($siteProcess.HasExited) { throw '사이트 서버가 종료되었습니다. .data/launcher-site-error.log를 확인하세요.' }
        try {
            $response = Invoke-WebRequest -Uri $siteUrl -UseBasicParsing -TimeoutSec 3
            if ($response.StatusCode -eq 200) { break }
        } catch {}
        if ([DateTime]::UtcNow -ge $deadline) { throw '사이트가 제시간에 응답하지 않았습니다. .data의 실행 로그를 확인하세요.' }
        $null = $stop.WaitOne(400)
    } while ($true)

    Write-Host "Liquorseum 실행 중 ($siteUrl)"
    if (!$NoBrowser) {
        try { Start-Process $siteUrl }
        catch { Write-Warning "브라우저에서 $siteUrl 을 직접 여세요." }
    }
    Write-Host '사이트를 종료하려면 이 창에서 Enter를 누르거나 X 버튼으로 닫으세요.'
    while (!(Test-StopRequested)) {
        if ($siteProcess.HasExited) { throw '사이트 서버가 종료되었습니다. .data/launcher-site-error.log를 확인하세요.' }
        $null = $stop.WaitOne(250)
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    $exitCode = 1
} finally {
    try {
        if ($siteProcess -and !$siteProcess.HasExited) {
            & taskkill.exe /PID $siteProcess.Id /T /F *> $null
            if ($LASTEXITCODE -ne 0 -and !$siteProcess.HasExited) { throw '사이트 프로세스를 종료하지 못했습니다.' }
        }
    } finally {
        try {
            if ($dbStarted) { & $dbScript stop }
        } finally {
            Pop-Location
            if ($locked) { $launcherLock.ReleaseMutex() }
            $launcherLock.Dispose()
            $stop.Dispose()
            $launcher.Dispose()
        }
    }
}
exit $exitCode
