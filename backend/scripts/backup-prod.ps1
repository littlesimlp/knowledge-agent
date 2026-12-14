# Daily production backup for Windows Task Scheduler.
# Runs drill.py against docker-compose.prod.yml and keeps the 7 newest backups.

$ErrorActionPreference = "Continue"

$repo = "D:\personal-agent"
$backend = Join-Path $repo "backend"
$backupRoot = Join-Path $repo "backups\prod"
$logPath = Join-Path $backupRoot "last-run.log"

New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ===" |
    Set-Content -Path $logPath -Encoding UTF8

# Do not let an inherited mirror index rewrite uv.lock
Remove-Item Env:UV_DEFAULT_INDEX -ErrorAction SilentlyContinue
Remove-Item Env:PIP_INDEX_URL -ErrorAction SilentlyContinue

$uv = "C:\Users\jun\.local\bin\uv.exe"
if (-not (Test-Path $uv)) {
    $uv = "uv"
}

$code = 1
Push-Location $backend
try {
    & $uv run --frozen python scripts\drill.py `
        --compose-file ..\docker-compose.prod.yml `
        --uploads-dir ..\backend\data-prod\uploads `
        --label prod *>> $logPath
    $code = $LASTEXITCODE
} finally {
    Pop-Location
}

if ($code -eq 0) {
    $dirs = Get-ChildItem $backupRoot -Directory | Sort-Object Name -Descending
    if ($dirs.Count -gt 7) {
        $dirs | Select-Object -Skip 7 | Remove-Item -Recurse -Force
    }
}

exit $code