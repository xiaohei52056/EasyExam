# 启动 EasyExam 后端（Spring Boot 3.5.16 / Java 17 编译目标）
# 用法：.\scripts\run-server.ps1
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $PSScriptRoot '.env.local'

if (-not (Test-Path $envFile)) {
    throw "缺少 $envFile。请复制 .env.example 为 .env.local 并填写数据库密码。"
}

Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

$mvn = Get-Command mvn -ErrorAction SilentlyContinue
if (-not $mvn) {
    $fallback = 'D:\maven\apache-maven-3.9.16\bin\mvn.cmd'
    if (-not (Test-Path $fallback)) {
        throw '未找到 Maven。请把 Maven 加入 PATH 或修改本脚本中的 fallback 路径。'
    }
    $mvnCommand = $fallback
} else {
    $mvnCommand = $mvn.Source
}

Write-Output 'Starting EasyExam backend on http://localhost:8080'
Write-Output "Using Maven: $mvnCommand"
Set-Location (Join-Path $root 'easyexam-server')
& $mvnCommand spring-boot:run
