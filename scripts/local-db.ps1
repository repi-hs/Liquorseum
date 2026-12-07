param(
    [ValidateSet('start', 'stop')][string]$Action = 'start',
    [switch]$Initialize,
    [ref]$StartedByLauncher
)
$ErrorActionPreference = 'Stop'
$appDirectory = Split-Path -Parent $PSScriptRoot
$pgBin = $env:LIQUORSEUM_PG_BIN
if (!$pgBin) {
    $bundledBin = Join-Path $appDirectory '.data/pgsql/bin'
    $installedBin = Join-Path $env:ProgramFiles 'PostgreSQL/18/bin'
    if (Test-Path -LiteralPath (Join-Path $bundledBin 'pg_ctl.exe')) {
        $pgBin = $bundledBin
    } elseif (Test-Path -LiteralPath (Join-Path $installedBin 'pg_ctl.exe')) {
        $pgBin = $installedBin
    } else {
        $command = Get-Command pg_ctl.exe -ErrorAction SilentlyContinue
        if ($command) { $pgBin = Split-Path -Parent $command.Source }
    }
}
if (!$pgBin -or !(Test-Path -LiteralPath (Join-Path $pgBin 'pg_ctl.exe'))) {
    throw 'PostgreSQL 18을 설치하거나 LIQUORSEUM_PG_BIN에 PostgreSQL의 bin 폴더를 지정하세요.'
}
$pgControl = Join-Path $pgBin 'pg_ctl.exe'
$clusterDirectory = Join-Path $appDirectory '.data/pg-local'
$clusterVersion = Join-Path $clusterDirectory 'PG_VERSION'
if (!(Test-Path -LiteralPath $clusterVersion)) {
    if ($Action -eq 'stop') { return }
    if (!$Initialize) { throw '프로젝트 DB를 준비하려면 Start Liquorseum.cmd를 실행하세요.' }
    if ((& $pgControl --version) -notmatch '\b18\.') { throw '새 개발 DB에는 PostgreSQL 18이 필요합니다.' }
    New-Item -ItemType Directory -Path (Split-Path -Parent $clusterDirectory) -Force | Out-Null
    & (Join-Path $pgBin 'initdb.exe') -D $clusterDirectory -U liquorseum -A trust --encoding=UTF8 --locale=C | Out-Host
    if ($LASTEXITCODE -ne 0) { throw '프로젝트 전용 PostgreSQL 클러스터를 초기화하지 못했습니다.' }
}
& $pgControl -D $clusterDirectory status *> $null
$running = $LASTEXITCODE -eq 0
$started = $false
if ($Action -eq 'start' -and !$running) {
    & $pgControl -D $clusterDirectory -l (Join-Path $appDirectory '.data/postgres.log') -o '-p 55439 -h 127.0.0.1' start
    if ($LASTEXITCODE -ne 0) { throw '로컬 DB 시작 실패' }
    $started = $true
} elseif ($Action -eq 'stop' -and $running) {
    & $pgControl -D $clusterDirectory -m fast stop
    if ($LASTEXITCODE -ne 0) { throw '로컬 DB 종료 실패' }
}
if ($Action -eq 'start' -and $Initialize) {
    try {
        $exists = & (Join-Path $pgBin 'psql.exe') -X -h 127.0.0.1 -p 55439 -U liquorseum -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = 'liquorseum_dev'"
        if ($LASTEXITCODE -ne 0) { throw '개발 DB 확인 실패' }
        if ($exists -ne '1') {
            & (Join-Path $pgBin 'createdb.exe') -h 127.0.0.1 -p 55439 -U liquorseum liquorseum_dev | Out-Host
            if ($LASTEXITCODE -ne 0) { throw '개발 DB 생성 실패' }
        }
    } catch {
        if ($started) { & $PSCommandPath stop }
        throw
    }
}
if ($null -ne $StartedByLauncher) { $StartedByLauncher.Value = $started }
