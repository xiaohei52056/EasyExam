# Day 3-B 教师成绩统计 HTTP 验收脚本
# 用法：.\scripts\verify-day3b.ps1
# 前置：后端 127.0.0.1:8080、MySQL、scripts/.env.local 可用。
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$base = 'http://127.0.0.1:8080'
$evidenceDir = Join-Path $root 'docs\evidence'
if (-not (Test-Path $evidenceDir)) {
    New-Item -ItemType Directory $evidenceDir | Out-Null
}

Get-Content (Join-Path $PSScriptRoot '.env.local') -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

$script:results = New-Object System.Collections.Generic.List[object]

function Add-Result {
    param([string]$Name, [bool]$Pass, [string]$Detail)
    $script:results.Add([pscustomobject]@{ name = $Name; pass = $Pass; detail = $Detail })
    $flag = if ($Pass) { 'PASS' } else { 'FAIL' }
    Write-Output ("[{0}] {1} :: {2}" -f $flag, $Name, $Detail)
}

function Assert-True {
    param([string]$Name, [bool]$Condition, [string]$Detail)
    Add-Result -Name $Name -Pass $Condition -Detail $Detail
}

function Assert-Equal {
    param([string]$Name, $Expected, $Actual)
    $pass = "$Expected" -eq "$Actual"
    Add-Result -Name $Name -Pass $pass -Detail ("expected={0}, actual={1}" -f $Expected, $Actual)
}

function Assert-Number {
    param([string]$Name, [double]$Expected, $Actual)
    $value = if ($null -eq $Actual) { [double]::NaN } else { [double]$Actual }
    $pass = -not [double]::IsNaN($value) -and [math]::Abs($value - $Expected) -lt 0.001
    Add-Result -Name $Name -Pass $pass -Detail ("expected={0}, actual={1}" -f $Expected, $Actual)
}

function Call-Api {
    param(
        [string]$Method,
        [string]$Path,
        [string]$Token = $null,
        $Body = $null
    )
    $headers = @{}
    if ($Token) {
        $headers['Authorization'] = "Bearer $Token"
    }
    $requestArgs = @{
        Uri                = "$base$Path"
        Method             = $Method
        Headers            = $headers
        SkipHttpErrorCheck = $true
        TimeoutSec         = 30
    }
    if ($null -ne $Body) {
        $requestArgs['ContentType'] = 'application/json; charset=utf-8'
        $requestArgs['Body'] = ($Body | ConvertTo-Json -Depth 10)
    }
    $response = Invoke-WebRequest @requestArgs
    $parsed = $null
    if ($response.Content) {
        try {
            $parsed = $response.Content | ConvertFrom-Json
        } catch {
            $parsed = $null
        }
    }
    return [pscustomobject]@{
        Status = [int]$response.StatusCode
        Body   = $parsed
        Raw    = $response.Content
    }
}

function Login {
    param([string]$Username, [string]$Password)
    $response = Call-Api -Method 'POST' -Path '/api/auth/login' -Body @{ username = $Username; password = $Password }
    if ($response.Status -ne 200 -or -not $response.Body.data.token) {
        throw "登录失败：$Username status=$($response.Status) body=$($response.Raw)"
    }
    return $response.Body.data.token
}

function Start-Exam {
    param([string]$Token, [long]$ExamId)
    $response = Call-Api -Method 'POST' -Path "/api/student/exams/$ExamId/start" -Token $Token
    if ($response.Status -ne 200) {
        throw "开始考试失败 exam=$ExamId status=$($response.Status) body=$($response.Raw)"
    }
    return [long]$response.Body.data.recordId
}

function Save-And-Submit {
    param([string]$Token, [long]$RecordId, [array]$Answers)
    $save = Call-Api -Method 'PUT' -Path "/api/student/exam-records/$RecordId/answers" -Token $Token -Body @{ answers = $Answers }
    if ($save.Status -ne 200) {
        throw "保存答案失败 record=$RecordId status=$($save.Status) body=$($save.Raw)"
    }
    $submit = Call-Api -Method 'POST' -Path "/api/student/exam-records/$RecordId/submit" -Token $Token
    if ($submit.Status -ne 200) {
        throw "交卷失败 record=$RecordId status=$($submit.Status) body=$($submit.Raw)"
    }
    return $submit
}

function New-Exam {
    param([string]$Token, [string]$Title, [string]$Description)
    $now = Get-Date
    $response = Call-Api -Method 'POST' -Path '/api/exams' -Token $Token -Body @{
        paperId         = 1
        title           = $Title
        description     = $Description
        startTime       = $now.AddMinutes(-5).ToString('yyyy-MM-dd HH:mm:ss')
        endTime         = $now.AddMinutes(120).ToString('yyyy-MM-dd HH:mm:ss')
        durationMinutes = 60
    }
    if ($response.Status -ne 200) {
        throw "创建考试失败 status=$($response.Status) body=$($response.Raw)"
    }
    $examId = [long]$response.Body.data.id
    $publish = Call-Api -Method 'POST' -Path "/api/exams/$examId/publish" -Token $Token
    if ($publish.Status -ne 200) {
        throw "发布考试失败 exam=$examId status=$($publish.Status) body=$($publish.Raw)"
    }
    return $examId
}

function Test-EmptyStatistics {
    param([string]$Prefix, $Stats)
    Assert-Equal -Name "$Prefix：记录数 0" -Expected 0 -Actual $Stats.data.recordCount
    Assert-True -Name "$Prefix：平均分 null" -Condition ($null -eq $Stats.data.avgScore) -Detail "avgScore=$($Stats.data.avgScore)"
    Assert-True -Name "$Prefix：最高/最低分 null" -Condition ($null -eq $Stats.data.maxScore -and $null -eq $Stats.data.minScore) -Detail "max=$($Stats.data.maxScore), min=$($Stats.data.minScore)"
    Assert-True -Name "$Prefix：及格率/优秀率 null" -Condition ($null -eq $Stats.data.passRate -and $null -eq $Stats.data.excellentRate) -Detail "passRate=$($Stats.data.passRate), excellentRate=$($Stats.data.excellentRate)"
    Assert-Equal -Name "$Prefix：五个分数段全 0" -Expected '0,0,0,0,0' -Actual (($Stats.data.scoreBuckets | ForEach-Object { [int]$_.count }) -join ',')
    $rates = @($Stats.data.questions | ForEach-Object { $_.correctRate })
    Assert-True -Name "$Prefix：题目正确率均为 null" -Condition (($rates | Where-Object { $null -ne $_ }).Count -eq 0) -Detail "questionCount=$($Stats.data.questions.Count)"
}

Write-Output '=== Day 3-B 统计 HTTP 验收开始 ==='
$teacherToken = Login -Username 'teacher01' -Password $env:DEMO_TEACHER_PASSWORD
$student1Token = Login -Username 'student01' -Password $env:DEMO_STUDENT_PASSWORD
$student2Token = Login -Username 'student02' -Password $env:DEMO_STUDENT_PASSWORD
Assert-True -Name '登录：教师/学生账号可用' -Condition ($teacherToken.Length -gt 20 -and $student1Token.Length -gt 20 -and $student2Token.Length -gt 20) -Detail 'teacher01/student01/student02 均取得 JWT'

$stamp = (Get-Date).ToString('HHmmss')
$examA = New-Exam -Token $teacherToken -Title "DAY3-B 统计验收考试A $stamp" -Description 'Day 3-B：100 分与 60 分两份已交卷答卷，用于统计口径。'
$examB = New-Exam -Token $teacherToken -Title "DAY3-B 统计验收考试B $stamp" -Description 'Day 3-B：只有进行中答卷。'
$examC = New-Exam -Token $teacherToken -Title "DAY3-B 统计验收考试C $stamp" -Description 'Day 3-B：空考试。'
Assert-True -Name '创建并发布 A/B/C 三场考试' -Condition ($examA -gt 0 -and $examB -gt 0 -and $examC -gt 0) -Detail "A=$examA, B=$examB, C=$examC"

$recordA1 = Start-Exam -Token $student1Token -ExamId $examA
$recordA2 = Start-Exam -Token $student2Token -ExamId $examA
Assert-True -Name '考试A：两名学生开局' -Condition ($recordA1 -gt 0 -and $recordA2 -gt 0) -Detail "record1=$recordA1, record2=$recordA2"

$submit1 = Save-And-Submit -Token $student1Token -RecordId $recordA1 -Answers @(
    @{ questionId = 1; answer = 'B' },
    @{ questionId = 2; answer = 'A' },
    @{ questionId = 3; answer = 'A,B,D' },
    @{ questionId = 4; answer = 'F' },
    @{ questionId = 5; answer = 'C' }
)
# 学生2：多选题答错、第5题不答，得分 60（恰好达到 60% 及格线）
$submit2 = Save-And-Submit -Token $student2Token -RecordId $recordA2 -Answers @(
    @{ questionId = 1; answer = 'B' },
    @{ questionId = 2; answer = 'A' },
    @{ questionId = 3; answer = 'A,B' },
    @{ questionId = 4; answer = 'F' }
)
Assert-Number -Name '考试A：student01 得分 100' -Expected 100 -Actual $submit1.Body.data.totalScore
Assert-Number -Name '考试A：student02 得分 60' -Expected 60 -Actual $submit2.Body.data.totalScore
Assert-Equal -Name '考试A：student02 未答 1 题' -Expected 1 -Actual $submit2.Body.data.unansweredCount

$recordB = Start-Exam -Token $student2Token -ExamId $examB
Assert-True -Name '考试B：student02 开局未交卷' -Condition ($recordB -gt 0) -Detail "record=$recordB"

# 1. 正常统计
$statsA = Call-Api -Method 'GET' -Path "/api/exams/$examA/statistics" -Token $teacherToken
Assert-Equal -Name '统计A：HTTP 200' -Expected 200 -Actual $statsA.Status
Assert-Number -Name '统计A：试卷总分 100' -Expected 100 -Actual $statsA.Body.data.paperTotalScore
Assert-Equal -Name '统计A：参考人数 2' -Expected 2 -Actual $statsA.Body.data.recordCount
Assert-Equal -Name '统计A：已交卷 2' -Expected 2 -Actual $statsA.Body.data.submittedCount
Assert-Equal -Name '统计A：未交卷 0' -Expected 0 -Actual $statsA.Body.data.unsubmittedCount
Assert-Number -Name '统计A：平均分 80' -Expected 80 -Actual $statsA.Body.data.avgScore
Assert-Number -Name '统计A：最高分 100' -Expected 100 -Actual $statsA.Body.data.maxScore
Assert-Number -Name '统计A：最低分 60' -Expected 60 -Actual $statsA.Body.data.minScore
Assert-Number -Name '统计A：及格线 60' -Expected 60 -Actual $statsA.Body.data.passScore
Assert-Number -Name '统计A：优秀线 85' -Expected 85 -Actual $statsA.Body.data.excellentScore
Assert-Number -Name '统计A：及格率 100%（60 分恰好及格）' -Expected 100 -Actual $statsA.Body.data.passRate
Assert-Number -Name '统计A：优秀率 50%' -Expected 50 -Actual $statsA.Body.data.excellentRate
Assert-Equal -Name '统计A：五个分数段' -Expected '0-59%,60-69%,70-79%,80-89%,90-100%' -Actual (($statsA.Body.data.scoreBuckets | ForEach-Object { $_.label }) -join ',')
Assert-Equal -Name '统计A：分数段人数 0,1,0,0,1' -Expected '0,1,0,0,1' -Actual (($statsA.Body.data.scoreBuckets | ForEach-Object { [int]$_.count }) -join ',')
Assert-Equal -Name '统计A：题目数 5' -Expected 5 -Actual $statsA.Body.data.questions.Count

$questions = @($statsA.Body.data.questions)
$q1 = $questions | Where-Object { $_.questionNo -eq 1 } | Select-Object -First 1
$q3 = $questions | Where-Object { $_.questionNo -eq 3 } | Select-Object -First 1
$q5 = $questions | Where-Object { $_.questionNo -eq 5 } | Select-Object -First 1
Assert-Equal -Name '统计A：第1题答题2人正确2人' -Expected '2/2' -Actual "$($q1.answeredCount)/$($q1.correctCount)"
Assert-Number -Name '统计A：第1题正确率 100%' -Expected 100 -Actual $q1.correctRate
Assert-Equal -Name '统计A：第3题多选答题2人正确1人' -Expected '2/1' -Actual "$($q3.answeredCount)/$($q3.correctCount)"
Assert-Number -Name '统计A：第3题多选正确率 50%' -Expected 50 -Actual $q3.correctRate
Assert-Equal -Name '统计A：第5题未答不计入分母' -Expected '1/1' -Actual "$($q5.answeredCount)/$($q5.correctCount)"
Assert-Number -Name '统计A：第5题正确率 100%' -Expected 100 -Actual $q5.correctRate
Assert-True -Name '统计A：不含标准答案/解析/学生答案字段' -Condition ($statsA.Raw -notmatch 'correctAnswer' -and $statsA.Raw -notmatch '"analysis"' -and $statsA.Raw -notmatch 'studentAnswer' -and $statsA.Raw -notmatch 'paperSnapshot') -Detail '字段扫描 0 命中'
Assert-True -Name '统计A：无 NaN/Infinity' -Condition ($statsA.Raw -notmatch 'NaN' -and $statsA.Raw -notmatch 'Infinity') -Detail '数值序列化正常'

# 2. 进行中考试
$statsB = Call-Api -Method 'GET' -Path "/api/exams/$examB/statistics" -Token $teacherToken
Assert-Equal -Name '统计B：HTTP 200' -Expected 200 -Actual $statsB.Status
Assert-Equal -Name '统计B：参考人数 1' -Expected 1 -Actual $statsB.Body.data.recordCount
Assert-Equal -Name '统计B：已交卷 0' -Expected 0 -Actual $statsB.Body.data.submittedCount
Assert-Equal -Name '统计B：未交卷 1' -Expected 1 -Actual $statsB.Body.data.unsubmittedCount
Assert-True -Name '统计B：平均分 null' -Condition ($null -eq $statsB.Body.data.avgScore) -Detail "avgScore=$($statsB.Body.data.avgScore)"
Assert-True -Name '统计B：及格率 null' -Condition ($null -eq $statsB.Body.data.passRate) -Detail "passRate=$($statsB.Body.data.passRate)"
Assert-Equal -Name '统计B：五个分数段全 0' -Expected '0,0,0,0,0' -Actual (($statsB.Body.data.scoreBuckets | ForEach-Object { [int]$_.count }) -join ',')
Assert-True -Name '统计B：无 NaN/Infinity' -Condition ($statsB.Raw -notmatch 'NaN' -and $statsB.Raw -notmatch 'Infinity') -Detail '数值序列化正常'

# 3. 空考试
$statsC = Call-Api -Method 'GET' -Path "/api/exams/$examC/statistics" -Token $teacherToken
Assert-Equal -Name '统计C：HTTP 200' -Expected 200 -Actual $statsC.Status
Test-EmptyStatistics -Prefix '统计C' -Stats $statsC.Body
Assert-True -Name '统计C：无 NaN/Infinity' -Condition ($statsC.Raw -notmatch 'NaN' -and $statsC.Raw -notmatch 'Infinity') -Detail '数值序列化正常'

# 4. 权限
$anonymous = Call-Api -Method 'GET' -Path "/api/exams/$examA/statistics"
Assert-Equal -Name '权限：未登录 401' -Expected 401 -Actual $anonymous.Status
$studentCall = Call-Api -Method 'GET' -Path "/api/exams/$examA/statistics" -Token $student1Token
Assert-Equal -Name '权限：学生访问 403' -Expected 403 -Actual $studentCall.Status
$notExist = Call-Api -Method 'GET' -Path '/api/exams/999999/statistics' -Token $teacherToken
Assert-Equal -Name '权限：不存在考试 404' -Expected 404 -Actual $notExist.Status

$mysql = 'D:\mysql-8.0.39\bin\mysql.exe'
$teacher2Created = $false
try {
    & $mysql -h 127.0.0.1 -u $env:DB_USERNAME "--password=$($env:DB_PASSWORD)" --default-character-set=utf8mb4 -D $env:DB_NAME -e "DELETE FROM sys_user WHERE username='teacher02'; INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted) SELECT 'teacher02', password, '测试教师B', 'TEACHER', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='teacher01';" 2>&1 | Where-Object { $_ -notmatch 'Using a password' } | Out-Null
    $teacher2Created = $true
    $teacher2Token = Login -Username 'teacher02' -Password $env:DEMO_TEACHER_PASSWORD
    $otherExam = Call-Api -Method 'GET' -Path "/api/exams/$examA/statistics" -Token $teacher2Token
    Assert-Equal -Name '权限：其他教师 404（修改 examId 无法越权）' -Expected 404 -Actual $otherExam.Status
} finally {
    if ($teacher2Created) {
        & $mysql -h 127.0.0.1 -u $env:DB_USERNAME "--password=$($env:DB_PASSWORD)" --default-character-set=utf8mb4 -D $env:DB_NAME -e "DELETE FROM sys_user WHERE username='teacher02';" 2>&1 | Where-Object { $_ -notmatch 'Using a password' } | Out-Null
    }
}

# 5. 数据库核对（考试A）
$dbRow = & $mysql -h 127.0.0.1 -u $env:DB_USERNAME "--password=$($env:DB_PASSWORD)" --default-character-set=utf8mb4 -N -B -D $env:DB_NAME -e "SELECT COUNT(*), SUM(status IN ('SUBMITTED','TIMEOUT_SUBMITTED')), ROUND(AVG(CASE WHEN status IN ('SUBMITTED','TIMEOUT_SUBMITTED') THEN total_score END),2), MAX(CASE WHEN status IN ('SUBMITTED','TIMEOUT_SUBMITTED') THEN total_score END), MIN(CASE WHEN status IN ('SUBMITTED','TIMEOUT_SUBMITTED') THEN total_score END) FROM exam_record WHERE exam_id=$examA AND deleted=0;" 2>&1 | Where-Object { $_ -notmatch 'Using a password' }
$dbParts = ($dbRow -join "`t").Split("`t")
Assert-Equal -Name '数据库：考试A记录数 2' -Expected 2 -Actual $dbParts[0]
Assert-Equal -Name '数据库：考试A已交卷 2' -Expected 2 -Actual $dbParts[1]
Assert-Number -Name '数据库：考试A平均分 80' -Expected 80 -Actual $dbParts[2]
Assert-Number -Name '数据库：考试A最高分 100' -Expected 100 -Actual $dbParts[3]
Assert-Number -Name '数据库：考试A最低分 60' -Expected 60 -Actual $dbParts[4]

$dbQ3 = & $mysql -h 127.0.0.1 -u $env:DB_USERNAME "--password=$($env:DB_PASSWORD)" --default-character-set=utf8mb4 -N -B -D $env:DB_NAME -e "SELECT COUNT(*), SUM(ar.is_correct=1) FROM answer_record ar JOIN exam_record er ON er.id=ar.exam_record_id WHERE er.exam_id=$examA AND er.status IN ('SUBMITTED','TIMEOUT_SUBMITTED') AND ar.question_id=3 AND ar.answer<>'';" 2>&1 | Where-Object { $_ -notmatch 'Using a password' }
$dbQ3Parts = ($dbQ3 -join "`t").Split("`t")
Assert-Equal -Name '数据库：第3题答题2人' -Expected 2 -Actual $dbQ3Parts[0]
Assert-Equal -Name '数据库：第3题正确1人' -Expected 1 -Actual $dbQ3Parts[1]

$passed = ($script:results | Where-Object { $_.pass }).Count
$failed = ($script:results | Where-Object { -not $_.pass }).Count
Write-Output ("=== 结果：{0} PASS / {1} FAIL ===" -f $passed, $failed)

$evidence = [pscustomobject]@{
    generatedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    baseUrl     = $base
    fixtures    = [pscustomobject]@{
        examA       = $examA
        examB       = $examB
        examC       = $examC
        recordA1    = $recordA1
        recordA2    = $recordA2
        recordB     = $recordB
        examTitleA  = "DAY3-B 统计验收考试A $stamp"
    }
    summary     = [pscustomobject]@{ pass = $passed; fail = $failed; total = $script:results.Count }
    results     = $script:results
}
$evidencePath = Join-Path $evidenceDir 'day3b-http.json'
$evidence | ConvertTo-Json -Depth 10 | Set-Content -Path $evidencePath -Encoding UTF8
Write-Output "evidence=$evidencePath"

if ($failed -gt 0) {
    exit 1
}
