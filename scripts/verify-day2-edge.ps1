# Day 2 考试状态、超时交卷与多选部分错误验证
param([string]$Root = 'D:\vibe coding\EasyExam')

$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:8080'
$envMap = @{}
Get-Content (Join-Path $Root 'scripts\.env.local') -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') { $envMap[$matches[1].Trim()] = $matches[2].Trim() }
}

function Invoke-Api {
    param([string]$Method, [string]$Path, [string]$Token, [object]$Body)
    $headers = @{}
    if ($Token) { $headers['Authorization'] = "Bearer $Token" }
    $params = @{ Method = $Method; Uri = "$base$Path"; Headers = $headers; SkipHttpErrorCheck = $true; TimeoutSec = 20 }
    if ($null -ne $Body) { $params['ContentType'] = 'application/json'; $params['Body'] = ($Body | ConvertTo-Json -Depth 12) }
    $response = Invoke-WebRequest @params
    $json = $null
    try { $json = $response.Content | ConvertFrom-Json } catch { }
    return [pscustomobject]@{ Status = [int]$response.StatusCode; Json = $json; Body = $response.Content }
}

function Login($username, $password) {
    return Invoke-Api -Method 'POST' -Path '/api/auth/login' -Body @{ username = $username; password = $password }
}

function Create-Exam($token, $title, $start, $end) {
    $created = Invoke-Api -Method 'POST' -Path '/api/exams' -Token $token -Body @{
        paperId = 2; title = $title; description = 'Day 2 边界验收'; startTime = $start; endTime = $end; durationMinutes = 60
    }
    if ($created.Status -ne 200) { throw "创建考试失败: $($created.Body)" }
    $published = Invoke-Api -Method 'POST' -Path "/api/exams/$($created.Json.data.id)/publish" -Token $token
    if ($published.Status -ne 200) { throw "发布考试失败: $($published.Body)" }
    return $created.Json.data.id
}

$teacher = Login $envMap['DEMO_TEACHER_USERNAME'] $envMap['DEMO_TEACHER_PASSWORD']
$student = Login $envMap['DEMO_STUDENT_USERNAME'] $envMap['DEMO_STUDENT_PASSWORD']
$teacherToken = $teacher.Json.data.token
$studentToken = $student.Json.data.token
$now = Get-Date

$futureStart = $now.AddMinutes(30).ToString('yyyy-MM-dd HH:mm:ss')
$futureEnd = $now.AddHours(2).ToString('yyyy-MM-dd HH:mm:ss')
$openStart = $now.AddMinutes(-2).ToString('yyyy-MM-dd HH:mm:ss')
$lateStart = $now.AddHours(-2).ToString('yyyy-MM-dd HH:mm:ss')

$notStartedExam = Create-Exam $teacherToken "DAY2 未开始验收 $($now.ToString('HHmmss'))" $futureStart $futureEnd
$notStartedList = Invoke-Api -Method 'GET' -Path '/api/student/exams?page=1&size=20' -Token $studentToken
$notStarted = $notStartedList.Json.data.records | Where-Object { $_.examId -eq $notStartedExam } | Select-Object -First 1
$notStartedStart = Invoke-Api -Method 'POST' -Path "/api/student/exams/$notStartedExam/start" -Token $studentToken

$timeoutExam = Create-Exam $teacherToken "DAY2 超时验收 $($now.ToString('HHmmss'))" $openStart $futureEnd
$timeoutStart = Invoke-Api -Method 'POST' -Path "/api/student/exams/$timeoutExam/start" -Token $studentToken
$timeoutRecord = $timeoutStart.Json.data.recordId
$save = Invoke-Api -Method 'PUT' -Path "/api/student/exam-records/$timeoutRecord/answers" -Token $studentToken -Body @{
    answers = @(
        @{ questionId = 6; answer = 'B' },
        @{ questionId = 7; answer = 'A' },
        @{ questionId = 8; answer = 'F' }
    )
}

# Controlled timeout fixture: move only this test record's deadline into the past.
$oldPwd = $env:MYSQL_PWD
$env:MYSQL_PWD = $envMap['DB_PASSWORD']
try {
    $sql = "UPDATE exam_record SET deadline = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = $timeoutRecord;"
    & mysql --host=$($envMap['DB_HOST']) --port=$($envMap['DB_PORT']) --user=$($envMap['DB_USERNAME']) --database=$($envMap['DB_NAME']) --batch --raw --default-character-set=utf8mb4 -e $sql
    if ($LASTEXITCODE -ne 0) { throw '更新测试 deadline 失败' }
} finally {
    $env:MYSQL_PWD = $oldPwd
}

$expiredPaper = Invoke-Api -Method 'GET' -Path "/api/student/exam-records/$timeoutRecord" -Token $studentToken
$timeoutResult = Invoke-Api -Method 'GET' -Path "/api/student/exam-records/$timeoutRecord/result" -Token $studentToken
$timeoutStartAgain = Invoke-Api -Method 'POST' -Path "/api/student/exams/$timeoutExam/start" -Token $studentToken

$endedExam = Create-Exam $teacherToken "DAY2 已结束验收 $($now.ToString('HHmmss'))" $lateStart $futureEnd
$oldPwd = $env:MYSQL_PWD
$env:MYSQL_PWD = $envMap['DB_PASSWORD']
try {
    $sql = "UPDATE exam SET end_time = DATE_SUB(NOW(), INTERVAL 1 HOUR) WHERE id = $endedExam;"
    & mysql --host=$($envMap['DB_HOST']) --port=$($envMap['DB_PORT']) --user=$($envMap['DB_USERNAME']) --database=$($envMap['DB_NAME']) --batch --raw --default-character-set=utf8mb4 -e $sql
    if ($LASTEXITCODE -ne 0) { throw '更新测试 end_time 失败' }
} finally {
    $env:MYSQL_PWD = $oldPwd
}
$endedList = Invoke-Api -Method 'GET' -Path '/api/student/exams?page=1&size=20' -Token $studentToken
$ended = $endedList.Json.data.records | Where-Object { $_.examId -eq $endedExam } | Select-Object -First 1
$endedStart = Invoke-Api -Method 'POST' -Path "/api/student/exams/$endedExam/start" -Token $studentToken

$checks = @(
    [pscustomobject]@{ name = '未开始考试状态'; expected = 'NOT_STARTED'; actual = $notStarted.state },
    [pscustomobject]@{ name = '未开始考试不能开始'; expected = 409; actual = $notStartedStart.Status },
    [pscustomobject]@{ name = '考试进行中状态'; expected = 'IN_PROGRESS'; actual = ($timeoutStart.Json.data.status) },
    [pscustomobject]@{ name = '超时后读取答题页被拒绝'; expected = 409; actual = $expiredPaper.Status },
    [pscustomobject]@{ name = '超时后状态'; expected = 'TIMEOUT_SUBMITTED'; actual = $timeoutResult.Json.data.status },
    [pscustomobject]@{ name = '超时后总分'; expected = 12; actual = $timeoutResult.Json.data.totalScore },
    [pscustomobject]@{ name = '超时后正确数'; expected = 1; actual = $timeoutResult.Json.data.correctCount },
    [pscustomobject]@{ name = '超时后错误数'; expected = 2; actual = $timeoutResult.Json.data.wrongCount },
    [pscustomobject]@{ name = '超时后未答数'; expected = 1; actual = $timeoutResult.Json.data.unansweredCount },
    [pscustomobject]@{ name = '超时后不能重新开始'; expected = 409; actual = $timeoutStartAgain.Status },
    [pscustomobject]@{ name = '已结束考试状态'; expected = 'ENDED'; actual = $ended.state },
    [pscustomobject]@{ name = '已结束考试不能开始'; expected = 409; actual = $endedStart.Status }
)
$allPassed = ($checks | Where-Object { $_.expected -ne $_.actual }).Count -eq 0

$lines = @()
$lines += '# Day 2 考试状态与超时交卷证据'
$lines += ''
$lines += "采集时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
$lines += ''
$lines += '说明：未开始/已结束考试通过真实考试接口创建并发布；超时场景仅把测试记录的 `deadline` 调整到过去，随后通过真实学生接口读取与查询成绩，触发服务端自动交卷。'
$lines += ''
$lines += "| 检查项 | 预期 | 实际 | 结果 |"
$lines += '|---|---:|---:|---|'
foreach ($check in $checks) {
    $ok = if ($check.expected -eq $check.actual) { 'PASS' } else { 'FAIL' }
    $lines += "| $($check.name) | $($check.expected) | $($check.actual) | $ok |"
}
$lines += ''
$lines += "总体结论：$(if ($allPassed) { 'PASS' } else { 'FAIL' })"
$lines | Set-Content -Path (Join-Path $Root 'docs\evidence\day2-edge-evidence.md') -Encoding UTF8

$checks | Format-Table -AutoSize
if (-not $allPassed) { exit 1 }
Write-Output "EDGE VERIFICATION PASS timeoutRecord=$timeoutRecord score=$($timeoutResult.Json.data.totalScore)"
