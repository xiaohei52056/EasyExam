# Day 2-F-R2 核心业务回归（HTTP 接口层）
# 用法：pwsh -NoProfile -File .\scripts\verify-day2f-r2.ps1
# 覆盖：认证与角色隔离、教师端课程/题库/试卷/考试、发布快照、学生考试闭环、
#       重复交卷幂等、交卷后锁定、越权隔离、答案字段泄漏扫描、成绩正确性、数据库落库。
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $PSScriptRoot '.env.local'
if (-not (Test-Path $envFile)) { throw "缺少 $envFile" }

Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

$base = 'http://127.0.0.1:8080'
$evidenceDir = Join-Path $root 'docs\evidence'
New-Item -ItemType Directory -Force -Path $evidenceDir | Out-Null

$mysql = (Get-Command mysql -ErrorAction SilentlyContinue).Source
if (-not $mysql) { $mysql = 'D:\mysql-8.0.39\bin\mysql.exe' }
if (-not (Test-Path $mysql)) { throw '未找到 mysql 客户端' }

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

function Test-ForbiddenAnswerKeys([string]$raw) {
    $keys = @('correctAnswer', 'standardAnswer', 'referenceAnswer', 'answerKey', 'paperSnapshot')
    $found = @()
    foreach ($key in $keys) {
        if ($raw -match ('"' + [regex]::Escape($key) + '"\s*:')) { $found += $key }
    }
    return $found
}

function Invoke-MySql([string]$sql) {
    $env:MYSQL_PWD = $env:DB_PASSWORD
    $output = & $mysql --host=$env:DB_HOST --port=$env:DB_PORT --user=$env:DB_USERNAME --database=$env:DB_NAME --default-character-set=utf8mb4 --batch --raw --skip-column-names -e $sql
    if ($LASTEXITCODE -ne 0) { throw "MySQL 查询失败: $sql" }
    return (($output -join "`n").Trim())
}

$checks = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$name, [bool]$passed, [string]$evidence) {
    $checks.Add([pscustomobject]@{ name = $name; passed = $passed; evidence = $evidence })
    $status = if ($passed) { 'PASS' } else { 'FAIL' }
    Write-Output ("[{0}] {1} | {2}" -f $status, $name, $evidence)
}

$runAt = Get-Date
$teacher = Login $env:DEMO_TEACHER_USERNAME $env:DEMO_TEACHER_PASSWORD
$student1 = Login $env:DEMO_STUDENT_USERNAME $env:DEMO_STUDENT_PASSWORD
$student2 = Login 'student02' $env:DEMO_STUDENT_PASSWORD

# 1. 认证与角色隔离
$health = Invoke-Api 'GET' '/api/health' $null
Add-Check '健康检查' ($health.status -eq 200 -and $health.json.data.status -eq 'UP') "HTTP $($health.status) version=$($health.json.data.version)"

$noToken = Invoke-Api 'GET' '/api/student/exams' $null
Add-Check '未登录访问学生接口被拒绝' ($noToken.status -eq 401) "HTTP $($noToken.status)"

$badToken = Invoke-Api 'GET' '/api/student/exams' 'not-a-valid-token'
Add-Check '非法 Token 被拒绝' ($badToken.status -eq 401) "HTTP $($badToken.status)"

$teacherToStudent = Invoke-Api 'GET' '/api/student/exams' $teacher
Add-Check '教师不能访问学生接口' ($teacherToStudent.status -eq 403) "HTTP $($teacherToStudent.status)"

$studentToTeacher = Invoke-Api 'GET' '/api/exams' $student1
Add-Check '学生不能访问教师接口' ($studentToTeacher.status -eq 403) "HTTP $($studentToTeacher.status)"

# 2. 教师端读取
$subjects = Invoke-Api 'GET' '/api/subjects?page=1&size=20' $teacher
Add-Check '教师课程列表' ($subjects.status -eq 200 -and $subjects.json.data.total -ge 1) "HTTP $($subjects.status) total=$($subjects.json.data.total)"

$questions = Invoke-Api 'GET' '/api/questions?page=1&size=50' $teacher
Add-Check '教师题库列表' ($questions.status -eq 200 -and $questions.json.data.total -ge 9) "HTTP $($questions.status) total=$($questions.json.data.total)"

$paper2 = Invoke-Api 'GET' '/api/papers/2' $teacher
Add-Check '试卷 2 结构（4 题 45 分）' ($paper2.status -eq 200 -and [decimal]$paper2.json.data.totalScore -eq 45 -and $paper2.json.data.questionCount -eq 4) "totalScore=$($paper2.json.data.totalScore) questionCount=$($paper2.json.data.questionCount)"

# 3. 教师创建并发布考试（快照冻结）
$title = "DAY2-F-R2 回归考试 $($runAt.ToString('HHmmss'))"
$created = Invoke-Api 'POST' '/api/exams' $teacher @{
    paperId = 2
    title = $title
    description = 'R2 HTTP 回归'
    startTime = $runAt.AddMinutes(-1).ToString('yyyy-MM-dd HH:mm:ss')
    endTime = $runAt.AddHours(2).ToString('yyyy-MM-dd HH:mm:ss')
    durationMinutes = 30
}
$examId = $created.json.data.id
Add-Check '教师创建考试' ($created.status -eq 200 -and $created.json.data.status -eq 'DRAFT') "HTTP $($created.status) examId=$examId status=$($created.json.data.status)"

$published = Invoke-Api 'POST' "/api/exams/$examId/publish" $teacher $null
Add-Check '教师发布考试' ($published.status -eq 200 -and $published.json.data.status -eq 'PUBLISHED') "HTTP $($published.status) status=$($published.json.data.status)"

$examDetail = Invoke-Api 'GET' "/api/exams/$examId" $teacher
Add-Check '发布后冻结试卷快照' ($examDetail.status -eq 200 -and $examDetail.json.data.hasSnapshot -eq $true) "hasSnapshot=$($examDetail.json.data.hasSnapshot) questionCount=$($examDetail.json.data.paperQuestionCount)"

# 4. 学生闭环
$hall = Invoke-Api 'GET' '/api/student/exams?page=1&size=50' $student1
$hallItem = @($hall.json.data.records | Where-Object { $_.examId -eq $examId })
Add-Check '学生大厅显示可参加考试' ($hall.status -eq 200 -and $hallItem.Count -eq 1 -and $hallItem[0].state -eq 'AVAILABLE') "state=$(if ($hallItem.Count) { $hallItem[0].state } else { 'missing' })"

$detail = Invoke-Api 'GET' "/api/student/exams/$examId" $student1
$detailLeak = Test-ForbiddenAnswerKeys $detail.raw
Add-Check '学生考试详情不含标准答案' ($detail.status -eq 200 -and $detailLeak.Count -eq 0) "HTTP $($detail.status) forbidden=$($detailLeak -join ',')"

$start = Invoke-Api 'POST' "/api/student/exams/$examId/start" $student1 @{}
$recordId = $start.json.data.recordId
$startLeak = Test-ForbiddenAnswerKeys $start.raw
Add-Check '开始考试生成答卷且不泄漏答案' ($start.status -eq 200 -and $recordId -gt 0 -and $startLeak.Count -eq 0) "recordId=$recordId remaining=$($start.json.data.remainingSeconds)s"

$repeatStart = Invoke-Api 'POST' "/api/student/exams/$examId/start" $student1 @{}
Add-Check '重复开始返回同一答卷' ($repeatStart.status -eq 200 -and $repeatStart.json.data.recordId -eq $recordId) "recordId=$($repeatStart.json.data.recordId)"

$save = Invoke-Api 'PUT' "/api/student/exam-records/$recordId/answers" $student1 @{
    answers = @(
        @{ questionId = 6; answer = 'B' },
        @{ questionId = 7; answer = 'A,C' },
        @{ questionId = 8; answer = 'T' },
        @{ questionId = 10; answer = 'B' }
    )
}
Add-Check '保存四道题答案' ($save.status -eq 200 -and $save.json.data.answeredCount -eq 4) "answered=$($save.json.data.answeredCount)"

$resume = Invoke-Api 'GET' "/api/student/exam-records/$recordId" $student1
$resumeLeak = Test-ForbiddenAnswerKeys $resume.raw
$restored = @($resume.json.data.questions | Where-Object { $_.answered }).Count
Add-Check '重新进入恢复答案且不泄漏答案' ($resume.status -eq 200 -and $restored -eq 4 -and $resumeLeak.Count -eq 0) "restored=$restored forbidden=$($resumeLeak -join ',')"

$crossRecord = Invoke-Api 'GET' "/api/student/exam-records/$recordId" $student2
Add-Check '学生 2 不能读取学生 1 的答卷' ($crossRecord.status -eq 404) "HTTP $($crossRecord.status)"

$crossSave = Invoke-Api 'PUT' "/api/student/exam-records/$recordId/answers" $student2 @{ answers = @(@{ questionId = 6; answer = 'A' }) }
Add-Check '学生 2 不能修改学生 1 的答案' ($crossSave.status -eq 404) "HTTP $($crossSave.status)"

$submit = Invoke-Api 'POST' "/api/student/exam-records/$recordId/submit" $student1 @{}
Add-Check '交卷并自动阅卷（45 分）' ($submit.status -eq 200 -and $submit.json.data.status -eq 'SUBMITTED' -and [decimal]$submit.json.data.totalScore -eq 45) "status=$($submit.json.data.status) score=$($submit.json.data.totalScore) correct=$($submit.json.data.correctCount)"

$submitAgain = Invoke-Api 'POST' "/api/student/exam-records/$recordId/submit" $student1 @{}
$firstSubmitTime = ([string]$submit.json.data.submitTime).Trim()
$secondSubmitTime = ([string]$submitAgain.json.data.submitTime).Trim()
Add-Check '重复交卷幂等（成绩与交卷时间不变）' ($submitAgain.status -eq 200 -and [decimal]$submitAgain.json.data.totalScore -eq 45 -and $secondSubmitTime -eq $firstSubmitTime) "score=$($submitAgain.json.data.totalScore) first=$firstSubmitTime second=$secondSubmitTime"

$saveAfter = Invoke-Api 'PUT' "/api/student/exam-records/$recordId/answers" $student1 @{ answers = @(@{ questionId = 6; answer = 'A' }) }
Add-Check '交卷后禁止修改答案' ($saveAfter.status -eq 409) "HTTP $($saveAfter.status)"

$reopen = Invoke-Api 'GET' "/api/student/exam-records/$recordId" $student1
Add-Check '交卷后禁止重新进入答题' ($reopen.status -eq 409) "HTTP $($reopen.status)"

$startAgain = Invoke-Api 'POST' "/api/student/exams/$examId/start" $student1 @{}
Add-Check '交卷后不能重新开始考试' ($startAgain.status -eq 409) "HTTP $($startAgain.status)"

$result = Invoke-Api 'GET' "/api/student/exam-records/$recordId/result" $student1
Add-Check '成绩查询与交卷结果一致' ($result.status -eq 200 -and [decimal]$result.json.data.totalScore -eq 45 -and $result.json.data.status -eq 'SUBMITTED') "score=$($result.json.data.totalScore)"

$history = Invoke-Api 'GET' '/api/student/history?page=1&size=20' $student1
$historyItem = @($history.json.data.records | Where-Object { $_.recordId -eq $recordId })
Add-Check '历史考试包含本次记录' ($history.status -eq 200 -and $historyItem.Count -eq 1 -and [decimal]$historyItem[0].totalScore -eq 45) "count=$(if ($historyItem.Count) { $historyItem[0].totalScore } else { 'missing' })"

$crossResult = Invoke-Api 'GET' "/api/student/exam-records/$recordId/result" $student2
Add-Check '学生 2 不能查看学生 1 成绩' ($crossResult.status -eq 404) "HTTP $($crossResult.status)"

# 5. 数据库落库与判分明细
$dbStatus = Invoke-MySql "SELECT CONCAT(status, '|', total_score, '|', correct_count) FROM exam_record WHERE id = $recordId;"
Add-Check '数据库考试记录与接口一致' ($dbStatus -eq 'SUBMITTED|45.00|4') "db=$dbStatus"

$dbAnswers = Invoke-MySql "SELECT COUNT(*) FROM answer_record WHERE exam_record_id = $recordId AND is_correct = 1;"
Add-Check '数据库答题明细 4 题正确' ($dbAnswers -eq '4') "correct_rows=$dbAnswers"

$dbSnapshot = Invoke-MySql "SELECT JSON_LENGTH(paper_snapshot) FROM exam WHERE id = $examId;"
Add-Check '考试表保存 4 题快照' ($dbSnapshot -eq '4') "snapshot_len=$dbSnapshot"

# 6. 汇总
$passed = @($checks | Where-Object { $_.passed }).Count
$total = $checks.Count
$evidence = [ordered]@{
    runAt = $runAt.ToString('yyyy-MM-dd HH:mm:ss')
    finishedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    base = $base
    examId = $examId
    recordId = $recordId
    total = $total
    passed = $passed
    failed = ($total - $passed)
    checks = $checks
}
$outFile = Join-Path $evidenceDir 'day2f-r2-regression.json'
$evidence | ConvertTo-Json -Depth 6 | Set-Content -Path $outFile -Encoding UTF8

Write-Output ''
Write-Output ("TOTAL {0} / PASS {1} / FAIL {2}" -f $total, $passed, ($total - $passed))
Write-Output ("EVIDENCE: " + $outFile)
if ($passed -ne $total) { exit 1 }
