# 在当前 PowerShell 会话中固定使用 Node 22.23.2
# 用法：. .\scripts\env.ps1
$ErrorActionPreference = 'Stop'

$candidates = @()
$base = Join-Path $env:LOCALAPPDATA 'Doubao\User Data\sandbox_runtime\bases'
if (Test-Path $base) {
    Get-ChildItem $base -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $node = Join-Path $_.FullName 'node\node.exe'
        if (Test-Path $node) {
            $candidates += $node
        }
    }
}

$pathNode = Get-Command node -ErrorAction SilentlyContinue
if ($pathNode -and $pathNode.Source) {
    $candidates += $pathNode.Source
}

$node22 = $null
foreach ($candidate in ($candidates | Select-Object -Unique)) {
    $version = & $candidate -v 2>$null
    if ($version -match '^v22\.') {
        $node22 = $candidate
        break
    }
}

if (-not $node22) {
    throw '未找到 Node 22.x。请确认 Agent 沙箱 Node 22.23.2 仍存在，或安装 Node 22 LTS。'
}

$nodeDir = Split-Path $node22
$env:Path = $nodeDir + ';' + $env:Path
$env:NODE_HOME = $nodeDir

Write-Output ("Node " + (& $node22 -v) + " -> " + $node22)
Write-Output ("npm  " + (& npm -v))
