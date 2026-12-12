# Day 3-F CSV 公式注入与 500+ 行分批导出验证
# 用法：pwsh -NoProfile -File .\scripts\verify-day3f-csv.ps1
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $PSScriptRoot '.env.local'
Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

$base = 'http://127.0.0.1:8080'
$mysql = 'D:\mysql-8.0.39\bin\mysql.exe'
$stamp = (Get-Date).ToString('HHmmss')
$prefix = "d3f${stamp}csv"
$examId = $null
$checks = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$name, [bool]$passed, [string]$evidence) {
    $checks.Add([pscustomobject]@{ name = $name; passed = $passed; evidence = $evidence })
    $status = if ($passed) { 'PASS' } else { 'FAIL' }
    Write-Output ("[{0}] {1} | {2}" -f $status, $name, $evidence)
}

function Login([string]$username, [string]$password) {
    $body = @{ username = $username; password = $password } | ConvertTo-Json -Compress
    $response = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
    if ($response.code -ne 0 -or -not $response.data.token) { throw "登录失败: $username" }
    return $response.data.token
}

function Invoke-Api([string]$method, [string]$path, [string]$token, $body = $null) {
    $headers = @{}
    if ($token) { $headers.Authorization = 'Bearer ' + $token }
    $params = @{
        Uri = "$base$path"; Method = $method; Headers = $headers
        SkipHttpErrorCheck = $true; UseBasicParsing = $true; TimeoutSec = 30
    }
    if ($null -ne $body) {
        $params.ContentType = 'application/json; charset=utf-8'
        $params.Body = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 8 -Compress))
    }
    $response = Invoke-WebRequest @params
    return [pscustomobject]@{ status = [int]$response.StatusCode; raw = $response.Content; json = if ($response.Content) { $response.Content | ConvertFrom-Json } else { $null } }
}

function Invoke-MySql([string]$sql) {
    $env:MYSQL_PWD = $env:DB_PASSWORD
    $output = & $mysql --host=$env:DB_HOST --port=$env:DB_PORT --user=$env:DB_USERNAME --database=$env:DB_NAME --default-character-set=utf8mb4 --batch --raw --skip-column-names -e $sql
    if ($LASTEXITCODE -ne 0) { throw "MySQL 失败: $sql" }
    return (($output -join "`n").Trim())
}

function Invoke-MySqlFile([string]$sqlFile) {
    $outFile = "$sqlFile.out"
    $errFile = "$sqlFile.err"
    $env:MYSQL_PWD = $env:DB_PASSWORD
    $args = @(
        "--host=$env:DB_HOST", "--port=$env:DB_PORT", "--user=$env:DB_USERNAME",
        "--database=$env:DB_NAME", "--default-character-set=utf8mb4", "--batch", "--raw", "--skip-column-names"
    )
    $process = Start-Process -FilePath $mysql -ArgumentList $args -RedirectStandardInput $sqlFile -RedirectStandardOutput $outFile -RedirectStandardError $errFile -PassThru -Wait -WindowStyle Hidden
    if ($process.ExitCode -ne 0) {
        $err = if (Test-Path $errFile) { Get-Content $errFile -Raw } else { '' }
        throw "MySQL 文件执行失败: $err"
    }
    if (Test-Path $outFile) {
        $content = Get-Content $outFile -Raw
        if ($null -eq $content) { return '' }
        return $content.Trim()
    }
    return ''
}

function SqlQuote([string]$value) {
    if ($null -eq $value) { return 'NULL' }
    return "'" + $value.Replace('\', '\\').Replace("'", "''") + "'"
}

try {
    $teacher = Login $env:DEMO_TEACHER_USERNAME $env:DEMO_TEACHER_PASSWORD
    $title = " =SUM(1,1) D3F CSV 批量 $stamp"
    $now = Get-Date
    $created = Invoke-Api 'POST' '/api/exams' $teacher @{
        paperId = 2; title = $title; description = 'D3-F CSV 安全与分批导出'
        startTime = $now.AddMinutes(-1).ToString('yyyy-MM-dd HH:mm:ss')
        endTime = $now.AddHours(2).ToString('yyyy-MM-dd HH:mm:ss')
        durationMinutes = 30
    }
    if ($created.status -ne 200) { throw "创建考试失败: $($created.raw)" }
    $examId = $created.json.data.id
    $storedTitle = [string]$created.json.data.title
    $published = Invoke-Api 'POST' "/api/exams/$examId/publish" $teacher $null
    if ($published.status -ne 200) { throw "发布考试失败: $($published.raw)" }

    $dangerNames = @(
        '=SUM(1,1)',
        '+SUM(1,1)',
        '-1+2',
        '@SUM(1,1)',
        ' =SUM(1,1)',
        "`t=SUM(1,1)",
        "`n=SUM(1,1)"
    )
    $totalStudents = 505
    $values = New-Object System.Collections.Generic.List[string]
    for ($i = 1; $i -le $totalStudents; $i++) {
        $name = if ($i -le $dangerNames.Count) { $dangerNames[$i - 1] } else { 'CSV批量同学{0:D3}' -f ($i - $dangerNames.Count) }
        $username = "${prefix}s{0:D3}" -f $i
        $values.Add("($(SqlQuote $username),@pwd,$(SqlQuote $name),'STUDENT',1,NOW(),NOW(),0)")
    }
    $seedUsersSql = "SET @pwd=(SELECT password FROM sys_user WHERE username='student01');`n" +
        "INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted) VALUES `n" +
        ($values -join ",`n") + ";"
    $seedUsersFile = Join-Path $root 'logs\day3f-csv-seed-users.sql'
    [IO.File]::WriteAllText($seedUsersFile, $seedUsersSql, (New-Object Text.UTF8Encoding($false)))
    Invoke-MySqlFile $seedUsersFile | Out-Null

    $seedRecordsSql = @"
INSERT INTO exam_record
(exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,
 objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $examId, u.id, e.paper_id, e.paper_snapshot, 'SUBMITTED',
       DATE_ADD('2026-12-12 10:00:00', INTERVAL rn SECOND),
       DATE_ADD('2026-12-12 10:30:00', INTERVAL rn SECOND),
       DATE_ADD('2026-12-12 10:00:00', INTERVAL rn SECOND),
       45.00,45.00,4,0,0,4,NOW(),NOW(),0
FROM (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM sys_user WHERE username LIKE '${prefix}%'
) u
JOIN exam e ON e.id=$examId;
"@
    $seedRecordsFile = Join-Path $root 'logs\day3f-csv-seed-records.sql'
    [IO.File]::WriteAllText($seedRecordsFile, $seedRecordsSql, (New-Object Text.UTF8Encoding($false)))
    Invoke-MySqlFile $seedRecordsFile | Out-Null

    $dbCount = Invoke-MySql "SELECT COUNT(*), COUNT(DISTINCT student_id) FROM exam_record WHERE exam_id=$examId;"
    Add-Check '数据夹具：505 条考试记录且学生唯一' ($dbCount -eq "505`t505") "db=$dbCount"

    $csvPath = Join-Path $root 'docs\evidence\day3f-csv-export.csv'
    New-Item -ItemType Directory -Force -Path (Split-Path $csvPath -Parent) | Out-Null
    if (Test-Path $csvPath) { Remove-Item $csvPath -Force }
    $export = Invoke-WebRequest -Uri "$base/api/exams/$examId/records/export?sortBy=submitTime&order=asc" -Headers @{ Authorization = 'Bearer ' + $teacher } -UseBasicParsing -OutFile $csvPath -PassThru -SkipHttpErrorCheck
    Add-Check '导出接口 HTTP 200' ($export.StatusCode -eq 200) "HTTP $($export.StatusCode)"
    $bytes = [IO.File]::ReadAllBytes($csvPath)
    $bomOk = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
    Add-Check 'CSV 保留 UTF-8 BOM' $bomOk "bytes=$($bytes.Length) bom=$bomOk"
    $text = [Text.Encoding]::UTF8.GetString($bytes, 3, $bytes.Length - 3)
    $rows = @($text | ConvertFrom-Csv)
    Add-Check 'CSV 共 505 行数据' ($rows.Count -eq 505) "rows=$($rows.Count)"
    Add-Check 'CSV 数据行无重复学生' ((@($rows.'学生姓名' | Select-Object -Unique)).Count -eq 505) "unique=$((@($rows.'学生姓名' | Select-Object -Unique)).Count)"
    Add-Check 'CSV 表头字段完整' ((@($rows[0].PSObject.Properties.Name) -join '|') -eq '考试名称|学生姓名|学生成绩|试卷总分|正确题数|错误题数|未答题数|考试状态|开始时间|交卷时间') "header=$((@($rows[0].PSObject.Properties.Name) -join '|'))"
    Add-Check 'CSV 可信成绩 45 未被转义' ($rows[0].'学生成绩' -eq '45') "score=$($rows[0].'学生成绩')"
    Add-Check 'CSV 可信试卷总分 45 未被转义' ($rows[0].'试卷总分' -eq '45') "paperTotal=$($rows[0].'试卷总分')"

    foreach ($name in $dangerNames) {
        $escaped = "'" + $name
        $hits = @($rows | Where-Object { $_.'学生姓名' -eq $escaped }).Count
        Add-Check ("公式注入防护：" + (($name -replace "`n", '\n') -replace "`t", '\t')) ($hits -eq 1) "escapedHits=$hits"
    }

    $titleCell = $rows[0].'考试名称'
    Add-Check '考试标题中的公式前缀已转义' ($titleCell -eq ("'" + $storedTitle)) "titleCell=$($titleCell -replace "`n", '\n') storedTitle=$($storedTitle -replace "`n", '\n')"

    $usernames = @((Invoke-MySql "SELECT username FROM (SELECT id,username,ROW_NUMBER() OVER (ORDER BY id) rn FROM sys_user WHERE username LIKE '${prefix}%') t ORDER BY rn;") -split "`n")
    $expectedEscaped = New-Object System.Collections.Generic.List[string]
    for ($i = 0; $i -lt $usernames.Count; $i++) {
        $name = if ($i -lt $dangerNames.Count) { $dangerNames[$i] } else { 'CSV批量同学{0:D3}' -f ($i + 1 - $dangerNames.Count) }
        if ($dangerNames -contains $name) { $expectedEscaped.Add("'" + $name) } else { $expectedEscaped.Add($name) }
    }
    $actual = @($rows | ForEach-Object { $_.'学生姓名' })
    Add-Check 'CSV 排序与 500+ 分批读取顺序一致' ((($actual -join "`n") -eq ($expectedEscaped -join "`n"))) "first=$($actual[0]) last=$($actual[-1])"

    $missing = @($expectedEscaped | Where-Object { $actual -notcontains $_ }).Count
    $extra = @($actual | Where-Object { $expectedEscaped -notcontains $_ }).Count
    Add-Check 'CSV 无遗漏行' ($missing -eq 0) "missing=$missing"
    Add-Check 'CSV 无多余行' ($extra -eq 0) "extra=$extra"

    $evidence = [ordered]@{
        runAt = $now.ToString('yyyy-MM-dd HH:mm:ss')
        finishedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
        examId = $examId
        title = $title
        prefix = $prefix
        exportStatus = $export.StatusCode
        csvBytes = $bytes.Length
        csvRows = $rows.Count
        uniqueStudents = (@($rows.'学生姓名' | Select-Object -Unique)).Count
        dangerousNames = $dangerNames
        titleCell = $titleCell
        firstRow = $rows[0]
        lastRow = $rows[-1]
        checks = $checks
        passed = (@($checks | Where-Object { $_.passed }).Count)
        total = $checks.Count
    }
    $evidence | ConvertTo-Json -Depth 8 | Set-Content (Join-Path $root 'docs\evidence\day3f-csv.json') -Encoding UTF8
}
finally {
    if ($examId) {
        try {
            Invoke-MySql "DELETE FROM answer_record WHERE exam_record_id IN (SELECT id FROM exam_record WHERE exam_id=$examId); DELETE FROM exam_record WHERE exam_id=$examId; DELETE FROM sys_user WHERE username LIKE '${prefix}%'; DELETE FROM exam WHERE id=$examId;" | Out-Null
            $clean = Invoke-MySql "SELECT (SELECT COUNT(*) FROM exam_record WHERE exam_id=$examId), (SELECT COUNT(*) FROM sys_user WHERE username LIKE '${prefix}%'), (SELECT COUNT(*) FROM exam WHERE id=$examId);"
            Write-Output "CLEANUP examId=$examId remaining=$clean"
        } catch { Write-Output "CLEANUP_FAILED: $($_.Exception.Message)" }
    }
}

$passed = @($checks | Where-Object { $_.passed }).Count
$total = $checks.Count
Write-Output ''
Write-Output ("TOTAL {0} / PASS {1} / FAIL {2}" -f $total, $passed, ($total - $passed))
if ($passed -ne $total) { exit 1 }
