# Day 3-F 重复交卷幂等与交卷时间精度真实 HTTP/MySQL 验证
# 用法：pwsh -NoProfile -File .\scripts\verify-day3f-idempotency.ps1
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
        Uri = "$base$path"
        Method = $method
        Headers = $headers
        SkipHttpErrorCheck = $true
        UseBasicParsing = $true
        TimeoutSec = 20
    }
    if ($null -ne $body) {
        $params.ContentType = 'application/json; charset=utf-8'
        $params.Body = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 12 -Compress))
    }
    $response = Invoke-WebRequest @params
    return [pscustomobject]@{
        status = [int]$response.StatusCode
        raw = $response.Content
        json = if ($response.Content) { $response.Content | ConvertFrom-Json } else { $null }
    }
}

function Invoke-MySql([string]$sql) {
    $env:MYSQL_PWD = $env:DB_PASSWORD
    $output = & $mysql --host=$env:DB_HOST --port=$env:DB_PORT --user=$env:DB_USERNAME --database=$env:DB_NAME --default-character-set=utf8mb4 --batch --raw --skip-column-names -e $sql
    if ($LASTEXITCODE -ne 0) { throw "MySQL 查询失败: $sql" }
    return (($output -join "`n").Trim())
}

function New-Exam([string]$teacher, [string]$title, [int]$durationMinutes, [datetime]$now) {
    $created = Invoke-Api 'POST' '/api/exams' $teacher @{
        paperId = 2
        title = $title
        description = 'Day 3-F 幂等与时间精度验证'
        startTime = $now.AddMinutes(-1).ToString('yyyy-MM-dd HH:mm:ss')
        endTime = $now.AddHours(2).ToString('yyyy-MM-dd HH:mm:ss')
        durationMinutes = $durationMinutes
    }
    if ($created.status -ne 200) { throw "创建考试失败: $($created.raw)" }
    $id = $created.json.data.id
    $published = Invoke-Api 'POST' "/api/exams/$id/publish" $teacher $null
    if ($published.status -ne 200) { throw "发布考试失败: $($published.raw)" }
    return $id
}

function Start-Exam([string]$student, [long]$examId) {
    $started = Invoke-Api 'POST' "/api/student/exams/$examId/start" $student @{}
    if ($started.status -ne 200) { throw "开始考试失败: $($started.raw)" }
    return [long]$started.json.data.recordId
}

function Save-FourAnswers([string]$student, [long]$recordId) {
    return Invoke-Api 'PUT' "/api/student/exam-records/$recordId/answers" $student @{
        answers = @(
            @{ questionId = 6; answer = 'B' },
            @{ questionId = 7; answer = 'A,C' },
            @{ questionId = 8; answer = 'T' },
            @{ questionId = 10; answer = 'B' }
        )
    }
}

function Get-RecordSnapshot([long]$recordId) {
    $line = Invoke-MySql "SELECT CONCAT_WS('|', status, DATE_FORMAT(submit_time,'%Y-%m-%d %H:%i:%s'), total_score, correct_count, wrong_count, unanswered_count) FROM exam_record WHERE id = $recordId;"
    $answerCount = Invoke-MySql "SELECT COUNT(*) FROM answer_record WHERE exam_record_id = $recordId;"
    return "$line|$answerCount"
}

$runAt = Get-Date
$teacher = Login $env:DEMO_TEACHER_USERNAME $env:DEMO_TEACHER_PASSWORD
$student = Login $env:DEMO_STUDENT_USERNAME $env:DEMO_STUDENT_PASSWORD

# ---------- A. 正常交卷、立即/间隔/多次重复 ----------
$examA = New-Exam $teacher ("D3F-IDEMP-A-" + $runAt.ToString('HHmmss')) 30 $runAt
$recordA = Start-Exam $student $examA
$savedA = Save-FourAnswers $student $recordA
if ($savedA.status -ne 200) { throw "保存答案失败: $($savedA.raw)" }

$first = Invoke-Api 'POST' "/api/student/exam-records/$recordA/submit" $student @{}
$dbBefore = Get-RecordSnapshot $recordA
$immediate = Invoke-Api 'POST' "/api/student/exam-records/$recordA/submit" $student @{}
Start-Sleep -Seconds 2
$afterTwoSeconds = Invoke-Api 'POST' "/api/student/exam-records/$recordA/submit" $student @{}
$repeat2 = Invoke-Api 'POST' "/api/student/exam-records/$recordA/submit" $student @{}
$repeat3 = Invoke-Api 'POST' "/api/student/exam-records/$recordA/submit" $student @{}
$dbAfter = Get-RecordSnapshot $recordA
$reload = Invoke-Api 'GET' "/api/student/exam-records/$recordA/result" $student
$saveAfter = Save-FourAnswers $student $recordA

$firstTime = ([string]$first.json.data.submitTime).Trim()
$times = @(
    ([string]$immediate.json.data.submitTime).Trim(),
    ([string]$afterTwoSeconds.json.data.submitTime).Trim(),
    ([string]$repeat2.json.data.submitTime).Trim(),
    ([string]$repeat3.json.data.submitTime).Trim()
)
Add-Check 'A1 首次交卷成功并阅卷 45 分' ($first.status -eq 200 -and $first.json.data.status -eq 'SUBMITTED' -and [decimal]$first.json.data.totalScore -eq 45) "HTTP $($first.status) status=$($first.json.data.status) score=$($first.json.data.totalScore) time=$firstTime"
Add-Check 'A2 首次响应交卷时间为整秒' ($firstTime -match '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$') "time=$firstTime"
Add-Check 'A3 立即重复交卷 HTTP 200' ($immediate.status -eq 200) "HTTP $($immediate.status)"
Add-Check 'A4 立即重复交卷成绩和交卷时间不变' ([decimal]$immediate.json.data.totalScore -eq 45 -and ([string]$immediate.json.data.submitTime).Trim() -eq $firstTime) "score=$($immediate.json.data.totalScore) time=$($immediate.json.data.submitTime)"
Add-Check 'A5 间隔 2 秒重复交卷时间不变' ($afterTwoSeconds.status -eq 200 -and ([string]$afterTwoSeconds.json.data.submitTime).Trim() -eq $firstTime) "HTTP $($afterTwoSeconds.status) time=$($afterTwoSeconds.json.data.submitTime)"
Add-Check 'A6 连续多次重复交卷时间不变' (@($times | Where-Object { $_ -eq $firstTime }).Count -eq 4) "times=$($times -join ',')"
Add-Check 'A7 数据库 submit_time 与首次响应一致' ($dbBefore -like "SUBMITTED|$firstTime|45.00|4|0|0|4") "db=$dbBefore"
Add-Check 'A8 重复交卷前后数据库记录完全一致' ($dbAfter -eq $dbBefore) "before=$dbBefore after=$dbAfter"
Add-Check 'A9 重复交卷不新增答题记录' (($dbAfter -split '\|')[-1] -eq '4') "answer_rows=$(($dbAfter -split '\|')[-1])"
Add-Check 'A10 数据库重新读取与首次结果一致' ($reload.status -eq 200 -and ([string]$reload.json.data.submitTime).Trim() -eq $firstTime -and [decimal]$reload.json.data.totalScore -eq 45) "HTTP $($reload.status) time=$($reload.json.data.submitTime) score=$($reload.json.data.totalScore)"
Add-Check 'A11 交卷后修改答案被拒绝' ($saveAfter.status -eq 409) "HTTP $($saveAfter.status)"

# ---------- B. 超时自动交卷后重复提交 ----------
$examB = New-Exam $teacher ("D3F-IDEMP-B-" + $runAt.ToString('HHmmss')) 1 $runAt
$recordB = Start-Exam $student $examB
$savedB = Save-FourAnswers $student $recordB
if ($savedB.status -ne 200) { throw "超时夹具保存答案失败: $($savedB.raw)" }
Write-Output '等待 1 分钟考试超时（真实等待，不修改数据库截止时间）...'
Start-Sleep -Seconds 65
$timeoutFirst = Invoke-Api 'POST' "/api/student/exam-records/$recordB/submit" $student @{}
$timeoutDbBefore = Get-RecordSnapshot $recordB
Start-Sleep -Seconds 2
$timeoutRepeat = Invoke-Api 'POST' "/api/student/exam-records/$recordB/submit" $student @{}
$timeoutDbAfter = Get-RecordSnapshot $recordB
$timeoutTime = ([string]$timeoutFirst.json.data.submitTime).Trim()
Add-Check 'B1 超时交卷状态为 TIMEOUT_SUBMITTED' ($timeoutFirst.status -eq 200 -and $timeoutFirst.json.data.status -eq 'TIMEOUT_SUBMITTED') "HTTP $($timeoutFirst.status) status=$($timeoutFirst.json.data.status) time=$timeoutTime"
Add-Check 'B2 超时重复交卷状态、成绩、时间不变' ($timeoutRepeat.status -eq 200 -and $timeoutRepeat.json.data.status -eq 'TIMEOUT_SUBMITTED' -and [decimal]$timeoutRepeat.json.data.totalScore -eq 45 -and ([string]$timeoutRepeat.json.data.submitTime).Trim() -eq $timeoutTime) "status=$($timeoutRepeat.json.data.status) score=$($timeoutRepeat.json.data.totalScore) time=$($timeoutRepeat.json.data.submitTime)"
Add-Check 'B3 超时重复前后数据库记录一致' ($timeoutDbAfter -eq $timeoutDbBefore) "before=$timeoutDbBefore after=$timeoutDbAfter"

# ---------- C. 并发重复交卷 ----------
$examC = New-Exam $teacher ("D3F-IDEMP-C-" + $runAt.ToString('HHmmss')) 30 $runAt
$recordC = Start-Exam $student $examC
$savedC = Save-FourAnswers $student $recordC
if ($savedC.status -ne 200) { throw "并发夹具保存答案失败: $($savedC.raw)" }

$client = [System.Net.Http.HttpClient]::new()
$client.DefaultRequestHeaders.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $student)
$tasks = @()
1..5 | ForEach-Object {
    $content = [System.Net.Http.StringContent]::new('{}', [Text.Encoding]::UTF8, 'application/json')
    $tasks += $client.PostAsync("$base/api/student/exam-records/$recordC/submit", $content)
}
[System.Threading.Tasks.Task]::WaitAll([System.Threading.Tasks.Task[]]$tasks)
$concurrentResults = @()
foreach ($task in $tasks) {
    $response = $task.Result
    $raw = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    $json = $raw | ConvertFrom-Json
    $concurrentResults += [pscustomobject]@{
        status = [int]$response.StatusCode
        code = $json.code
        message = $json.message
        submitTime = [string]$json.data.submitTime
        totalScore = $json.data.totalScore
    }
}
$client.Dispose()
$concurrentDb = Get-RecordSnapshot $recordC
$concurrentTimes = @($concurrentResults | ForEach-Object { $_.submitTime } | Select-Object -Unique)
$concurrentHttpOk = @($concurrentResults | Where-Object { $_.status -eq 200 -and $_.code -eq 0 }).Count
Add-Check 'C1 5 个并发交卷请求全部 HTTP 200' ($concurrentHttpOk -eq 5) "http200=$concurrentHttpOk times=$($concurrentTimes -join ',')"
Add-Check 'C2 并发交卷返回唯一交卷时间' ($concurrentTimes.Count -eq 1) "unique=$($concurrentTimes.Count) values=$($concurrentTimes -join ',')"
Add-Check 'C3 并发交卷分数一致为 45' (@($concurrentResults | Where-Object { [decimal]$_.totalScore -eq 45 }).Count -eq 5) "scores=$((@($concurrentResults | ForEach-Object { $_.totalScore }) -join ','))"
Add-Check 'C4 并发只产生一份有效答卷和 4 条答题记录' ($concurrentDb -like "SUBMITTED|*|45.00|4|0|0|4") "db=$concurrentDb"

$passed = @($checks | Where-Object { $_.passed }).Count
$total = $checks.Count
$evidence = [ordered]@{
    runAt = $runAt.ToString('yyyy-MM-dd HH:mm:ss')
    finishedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    base = $base
    exams = [ordered]@{ normal = $examA; timeout = $examB; concurrent = $examC }
    records = [ordered]@{ normal = $recordA; timeout = $recordB; concurrent = $recordC }
    normal = [ordered]@{
        firstResponse = $first.json.data
        immediateResponse = $immediate.json.data
        afterTwoSecondsResponse = $afterTwoSeconds.json.data
        repeat2Response = $repeat2.json.data
        repeat3Response = $repeat3.json.data
        dbBefore = $dbBefore
        dbAfter = $dbAfter
        reloadResponse = $reload.json.data
        saveAfterStatus = $saveAfter.status
    }
    timeout = [ordered]@{
        firstResponse = $timeoutFirst.json.data
        repeatResponse = $timeoutRepeat.json.data
        dbBefore = $timeoutDbBefore
        dbAfter = $timeoutDbAfter
    }
    concurrent = [ordered]@{
        responses = $concurrentResults
        dbAfter = $concurrentDb
    }
    total = $total
    passed = $passed
    failed = ($total - $passed)
    checks = $checks
}
$outFile = Join-Path $root 'docs\evidence\day3f-idempotency.json'
$evidence | ConvertTo-Json -Depth 8 | Set-Content -Path $outFile -Encoding UTF8
Write-Output ''
Write-Output ("TOTAL {0} / PASS {1} / FAIL {2}" -f $total, $passed, ($total - $passed))
Write-Output "EVIDENCE: $outFile"
if ($passed -ne $total) { exit 1 }
