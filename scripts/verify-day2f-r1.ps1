# Day 2-F-R1 小程序真实运行后的服务端回归验证
# 用法：powershell -ExecutionPolicy Bypass -File .\scripts\verify-day2f-r1.ps1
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
if (-not $mysql) { $mysql = 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe' }
if (-not (Test-Path $mysql)) { throw '未找到 mysql 客户端' }

function Login([string]$username, [string]$password) {
    $body = @{ username = $username; password = $password } | ConvertTo-Json
    $response = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json' -Body $body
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
        $params.ContentType = 'application/json'
        $params.Body = ($body | ConvertTo-Json -Depth 12)
    }
    $response = Invoke-WebRequest @params
    return [pscustomobject]@{
        status = [int]$response.StatusCode
        raw = $response.Content
        json = if ($response.Content) { $response.Content | ConvertFrom-Json } else { $null }
    }
}

function Test-ForbiddenAnswerKeys([string]$raw) {
    $keys = @('correctAnswer', 'standardAnswer', 'referenceAnswer', 'analysis', 'paperSnapshot', 'correct_answer', 'answer_key')
    $found = @()
    foreach ($key in $keys) {
        if ($raw -match ('"' + [regex]::Escape($key) + '"\s*:')) { $found += $key }
    }
    return $found
}

function Invoke-MySql([string]$sql) {
    $env:MYSQL_PWD = $env:DB_PASSWORD
    $output = & $mysql --host=$env:DB_HOST --port=$env:DB_PORT --user=$env:DB_USERNAME --database=$env:DB_NAME --default-character-set=utf8mb4 --batch --raw -e $sql
    if ($LASTEXITCODE -ne 0) { throw "MySQL 查询失败: $sql" }
    return ($output -join "`n")
}

$checks = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$name, [bool]$passed, [string]$evidence) {
    $checks.Add([pscustomobject]@{ name = $name; passed = $passed; evidence = $evidence })
    $status = if ($passed) { 'PASS' } else { 'FAIL' }
    Write-Output ("[{0}] {1} | {2}" -f $status, $name, $evidence)
}

$student1 = Login $env:DEMO_STUDENT_USERNAME $env:DEMO_STUDENT_PASSWORD
$student2 = Login 'student02' $env:DEMO_STUDENT_PASSWORD
$teacher = Login $env:DEMO_TEACHER_USERNAME $env:DEMO_TEACHER_PASSWORD

$health = Invoke-Api 'GET' '/api/health' $null
Add-Check '后端健康检查' ($health.status -eq 200 -and $health.json.code -eq 0) ("HTTP " + $health.status + " version=" + $health.json.data.version)

# 1. 已交卷考试的真实结果与幂等
$result = Invoke-Api 'GET' '/api/student/exam-records/7/result' $student1
$resultData = $result.json.data
Add-Check '学生01查询本人成绩' ($result.status -eq 200 -and $resultData.recordId -eq 7) ("HTTP " + $result.status + " score=" + $resultData.totalScore + " correct=" + $resultData.correctCount + " wrong=" + $resultData.wrongCount + " unanswered=" + $resultData.unansweredCount)

$history = Invoke-Api 'GET' '/api/student/history?page=1&size=30' $student1
$historyHasRecord = @($history.json.data.records | Where-Object { $_.recordId -eq 7 }).Count -eq 1
Add-Check '历史考试包含本次记录' ($history.status -eq 200 -and $historyHasRecord) ("HTTP " + $history.status + " total=" + $history.json.data.total)

$duplicate = Invoke-Api 'POST' '/api/student/exam-records/7/submit' $student1 @{}
$duplicateData = $duplicate.json.data
Add-Check '重复交卷幂等且不改变成绩' ($duplicate.status -eq 200 -and $duplicateData.totalScore -eq $resultData.totalScore -and $duplicateData.submitTime -eq $resultData.submitTime) ("HTTP " + $duplicate.status + " score=" + $duplicateData.totalScore + " submitTime=" + $duplicateData.submitTime)

$modify = Invoke-Api 'PUT' '/api/student/exam-records/7/answers' $student1 @{ answers = @(@{ questionId = 6; answer = 'B' }) }
Add-Check '交卷后禁止修改答案' ($modify.status -eq 409) ("HTTP " + $modify.status + " message=" + $modify.json.message)

$startAgain = Invoke-Api 'POST' '/api/student/exams/8/start' $student1 @{}
Add-Check '已交卷考试不能重新开始' ($startAgain.status -eq 409) ("HTTP " + $startAgain.status + " message=" + $startAgain.json.message)

# 2. 越权与角色隔离
$crossResult = Invoke-Api 'GET' '/api/student/exam-records/7/result' $student2
Add-Check '学生02不能查看学生01成绩' ($crossResult.status -eq 404) ("HTTP " + $crossResult.status + " message=" + $crossResult.json.message)

$crossModify = Invoke-Api 'PUT' '/api/student/exam-records/7/answers' $student2 @{ answers = @(@{ questionId = 6; answer = 'A' }) }
Add-Check '学生02不能修改学生01答案' ($crossModify.status -eq 404) ("HTTP " + $crossModify.status + " message=" + $crossModify.json.message)

$anonymous = Invoke-Api 'GET' '/api/student/exams' $null
Add-Check '未登录不能访问学生接口' ($anonymous.status -eq 401) ("HTTP " + $anonymous.status + " message=" + $anonymous.json.message)

$teacherStudentApi = Invoke-Api 'GET' '/api/student/exams' $teacher
Add-Check '教师不能访问学生考试接口' ($teacherStudentApi.status -eq 403) ("HTTP " + $teacherStudentApi.status + " message=" + $teacherStudentApi.json.message)

$teacherStart = Invoke-Api 'POST' '/api/student/exams/8/start' $teacher @{}
Add-Check '教师不能冒充学生开始考试' ($teacherStart.status -eq 403) ("HTTP " + $teacherStart.status + " message=" + $teacherStart.json.message)

$notFound = Invoke-Api 'GET' '/api/student/exams/999999' $student1
Add-Check '不存在的考试不能被访问' ($notFound.status -eq 404) ("HTTP " + $notFound.status + " message=" + $notFound.json.message)

# 3. 用学生02的一场可参加考试做答题响应禁止字段扫描；结束后交卷清理
$probeList = Invoke-Api 'GET' '/api/student/exams?page=1&size=50' $student2
$probeExam = @($probeList.json.data.records | Where-Object { $_.state -eq 'AVAILABLE' } | Select-Object -First 1)
$probeSummary = [ordered]@{ examId = $null; recordId = $null; start = $null; get = $null; save = $null; getAfterSave = $null; forbiddenKeys = @(); submitted = $null }
if ($probeExam.Count -eq 0) {
    Add-Check '学生答题响应禁止字段扫描' $false '没有可参加考试可用于扫描'
} else {
    $probeExamId = [int]$probeExam[0].examId
    $probeSummary.examId = $probeExamId
    $start = Invoke-Api 'POST' "/api/student/exams/$probeExamId/start" $student2 @{}
    $startData = $start.json.data
    $probeSummary.start = [ordered]@{ status = $start.status; code = $start.json.code; recordId = $startData.recordId; questionCount = $startData.questionCount; forbidden = (Test-ForbiddenAnswerKeys $start.raw) }
    $probeRecordId = $startData.recordId
    $probeSummary.recordId = $probeRecordId

    $get = Invoke-Api 'GET' "/api/student/exam-records/$probeRecordId" $student2
    $getData = $get.json.data
    $probeSummary.get = [ordered]@{ status = $get.status; code = $get.json.code; questionCount = $getData.questionCount; forbidden = (Test-ForbiddenAnswerKeys $get.raw) }

    $firstQuestion = @($getData.questions)[0]
    $save = Invoke-Api 'PUT' "/api/student/exam-records/$probeRecordId/answers" $student2 @{ answers = @(@{ questionId = $firstQuestion.questionId; answer = 'A' }) }
    $probeSummary.save = [ordered]@{ status = $save.status; code = $save.json.code; answeredCount = $save.json.data.answeredCount; forbidden = (Test-ForbiddenAnswerKeys $save.raw) }

    $getAfterSave = Invoke-Api 'GET' "/api/student/exam-records/$probeRecordId" $student2
    $probeSummary.getAfterSave = [ordered]@{ status = $getAfterSave.status; code = $getAfterSave.json.code; answeredCount = $getAfterSave.json.data.answeredCount; forbidden = (Test-ForbiddenAnswerKeys $getAfterSave.raw) }

    $allForbidden = @()
    foreach ($part in @($probeSummary.start, $probeSummary.get, $probeSummary.save, $probeSummary.getAfterSave)) {
        $allForbidden += @($part.forbidden)
    }
    $allForbidden = @($allForbidden | Where-Object { $_ } | Select-Object -Unique)
    $probeSummary.forbiddenKeys = $allForbidden
    Add-Check '学生答题响应不包含正确答案/解析/快照' ($start.status -eq 200 -and $get.status -eq 200 -and $save.status -eq 200 -and $allForbidden.Count -eq 0) ("probeExam=" + $probeExamId + " record=" + $probeRecordId + " forbidden=" + $(if ($allForbidden.Count) { $allForbidden -join ',' } else { 'NONE' }))

    $submit = Invoke-Api 'POST' "/api/student/exam-records/$probeRecordId/submit" $student2 @{}
    $probeSummary.submitted = [ordered]@{ status = $submit.status; code = $submit.json.code; score = $submit.json.data.totalScore }
    Add-Check '答题响应扫描记录可正常交卷清理' ($submit.status -eq 200) ("HTTP " + $submit.status + " score=" + $submit.json.data.totalScore)
}

# 4. 数据库落库与唯一性
$dbRecord = Invoke-MySql "SELECT id, exam_id, student_id, status, total_score, objective_score, correct_count, wrong_count, unanswered_count, question_count, submit_time, (paper_snapshot IS NOT NULL) AS has_snapshot FROM exam_record WHERE id=7;"
$dbAnswers = Invoke-MySql "SELECT COUNT(*) AS answer_rows, GROUP_CONCAT(CONCAT(question_id, ':', answer) ORDER BY question_id SEPARATOR ' | ') AS saved_answers FROM answer_record WHERE exam_record_id=7;"
$dbUnique = Invoke-MySql "SELECT COUNT(*) AS records_for_student_exam FROM exam_record WHERE exam_id=8 AND student_id=2;"
Add-Check 'record 7 已落库且快照存在' ($dbRecord -match '\tSUBMITTED\t15\.00\t' -and $dbRecord -match '\t1\s*$') ($dbRecord -replace "`r?`n", ' / ')
Add-Check 'record 7 答题记录落库' ($dbAnswers -match '(?m)^4\t') ($dbAnswers -replace "`r?`n", ' / ')
Add-Check '同一学生同一考试只有一份记录' ($dbUnique -match '(?m)^1\s*$') ($dbUnique -replace "`r?`n", ' / ')

$passed = @($checks | Where-Object { $_.passed }).Count
$failed = @($checks | Where-Object { -not $_.passed }).Count
$summary = [ordered]@{
    timestamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    backend = "$base"
    total = $checks.Count
    passed = $passed
    failed = $failed
    checks = $checks
    probe = $probeSummary
    db = [ordered]@{ record = $dbRecord; answers = $dbAnswers; unique = $dbUnique }
}

$jsonPath = Join-Path $evidenceDir 'day2f-r1-api.json'
$mdPath = Join-Path $evidenceDir 'day2f-r1-api.md'
$summary | ConvertTo-Json -Depth 10 | Set-Content -Path $jsonPath -Encoding UTF8

$lines = New-Object System.Collections.Generic.List[string]
$lines.Add('# Day 2-F-R1 真实 HTTP 回归证据')
$lines.Add('')
$lines.Add('- 时间：' + $summary.timestamp)
$lines.Add('- 后端：' + $base)
$lines.Add('- 结果：' + $passed + ' PASS / ' + $failed + ' FAIL')
$lines.Add('')
$lines.Add('| 检查项 | 结果 | 证据 |')
$lines.Add('|---|---|---|')
foreach ($check in $checks) {
    $lines.Add('| ' + $check.name + ' | ' + $(if ($check.passed) { 'PASS' } else { 'FAIL' }) + ' | ' + (($check.evidence -replace '\|', '\|') -replace "`r?`n", ' ') + ' |')
}
$lines.Add('')
$lines.Add('## 禁止字段扫描')
$lines.Add('')
$lines.Add('- 扫描考试：' + $probeSummary.examId)
$lines.Add('- 扫描记录：' + $probeSummary.recordId)
$lines.Add('- 禁止字段：' + $(if ($probeSummary.forbiddenKeys.Count) { $probeSummary.forbiddenKeys -join ', ' } else { 'NONE' }))
$lines.Add('')
$lines.Add('## 数据库证据')
$lines.Add('')
$lines.Add('```text')
$lines.Add($dbRecord)
$lines.Add($dbAnswers)
$lines.Add($dbUnique)
$lines.Add('```')
$lines.Add('')
$lines.Add('> 说明：扫描用记录在验证后已提交清理，不删除任何历史数据。')
$lines | Set-Content -Path $mdPath -Encoding UTF8

Write-Output "EVIDENCE_JSON=$jsonPath"
Write-Output "EVIDENCE_MD=$mdPath"
Write-Output "RESULT=$passed PASS / $failed FAIL"
if ($failed -gt 0) { exit 1 }
