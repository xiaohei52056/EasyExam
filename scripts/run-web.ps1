# 启动 EasyExam Vue 管理端（固定 Node 22.23.2）
# 用法：.\scripts\run-web.ps1
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'env.ps1')

$root = Split-Path $PSScriptRoot -Parent
Set-Location (Join-Path $root 'easyexam-web')

if (-not (Test-Path 'node_modules')) {
    Write-Output 'node_modules 不存在，先执行 npm install'
    npm install
}

Write-Output 'Starting EasyExam web on http://localhost:5173'
npm run dev
