# 检查 Stage 0 依赖端口
$ports = @(
    @{ Port = 8080; Name = 'Spring Boot' },
    @{ Port = 5173; Name = 'Vue Vite' },
    @{ Port = 3306; Name = 'MySQL' }
)

foreach ($item in $ports) {
    $conn = Get-NetTCPConnection -LocalPort $item.Port -State Listen -ErrorAction SilentlyContinue
    if ($conn) {
        $process = Get-Process -Id $conn[0].OwningProcess -ErrorAction SilentlyContinue
        Write-Output ("{0} ({1}): LISTEN pid={2} process={3}" -f $item.Name, $item.Port, $conn[0].OwningProcess, $process.ProcessName)
    } else {
        Write-Output ("{0} ({1}): FREE" -f $item.Name, $item.Port)
    }
}
