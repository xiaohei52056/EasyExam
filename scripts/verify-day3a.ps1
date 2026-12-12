# Day 3-A 教师成绩管理 HTTP 验收脚本
# 用法：.\scripts\verify-day3a.ps1
# 前置：后端已启动在 127.0.0.1:8080，MySQL 可用，scripts/.env.local 存在。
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

Write-Output '=== Day 3-A HTTP 验收开始 ==='
$teacherToken = Login -Username 'teacher01' -Password $env:DEMO_TEACHER_PASSWORD
$student1Token = Login -Username 'student01' -Password $env:DEMO_STUDENT_PASSWORD
$student2Token = Login -Username 'student02' -Password $env:DEMO_STUDENT_PASSWORD
Assert-True -Name '登录：教师/学生账号可用' -Condition ($teacherToken.Length -gt 20 -and $student1Token.Length -gt 20 -and $student2Token.Length -gt 20) -Detail 'teacher01/student01/student02 均取得 JWT'

$now = Get-Date
$examTitleA = "DAY3-A 成绩验收考试A " + $now.ToString('HHmmss')
$examTitleB = "DAY3-A 成绩验收考试B " + $now.ToString('HHmmss')

$createA = Call-Api -Method 'POST' -Path '/api/exams' -Token $teacherToken -Body @{
    paperId         = 1
    title           = $examTitleA
    description     = 'Day 3-A 自动验收：两名学生完成考试，用于成绩列表/筛选/排序/详情。'
    startTime       = $now.AddMinutes(-5).ToString('yyyy-MM-dd HH:mm:ss')
    endTime         = $now.AddMinutes(120).ToString('yyyy-MM-dd HH:mm:ss')
    durationMinutes = 60
}
Assert-Equal -Name '创建考试A' -Expected 200 -Actual $createA.Status
$examA = $createA.Body.data.id

$publishA = Call-Api -Method 'POST' -Path "/api/exams/$examA/publish" -Token $teacherToken
Assert-Equal -Name '发布考试A' -Expected 200 -Actual $publishA.Status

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

$recordA1 = Start-Exam -Token $student1Token -ExamId $examA
$recordA2 = Start-Exam -Token $student2Token -ExamId $examA
Assert-True -Name '考试A：两名学生开局' -Condition ($recordA1 -gt 0 -and $recordA2 -gt 0) -Detail "record1=$recordA1, record2=$recordA2"

$answersStudent1 = @(
    @{ questionId = 1; answer = 'B' },
    @{ questionId = 2; answer = 'A' },
    @{ questionId = 3; answer = 'A,B,D' },
    @{ questionId = 4; answer = 'F' },
    @{ questionId = 5; answer = 'C' }
)
$answersStudent2 = @(
    @{ questionId = 1; answer = 'A' },
    @{ questionId = 2; answer = 'A' },
    @{ questionId = 3; answer = 'A,B,D' },
    @{ questionId = 4; answer = 'F' },
    @{ questionId = 5; answer = 'C' }
)
$submit1 = Save-And-Submit -Token $student1Token -RecordId $recordA1 -Answers $answersStudent1
$submit2 = Save-And-Submit -Token $student2Token -RecordId $recordA2 -Answers $answersStudent2
Assert-Equal -Name '考试A：student01 交卷得分 100' -Expected 100 -Actual ([double]$submit1.Body.data.totalScore)
Assert-Equal -Name '考试A：student02 交卷得分 80' -Expected 80 -Actual ([double]$submit2.Body.data.totalScore)

# 进行中记录：考试B 只有 student02 开始，不交卷
$createB = Call-Api -Method 'POST' -Path '/api/exams' -Token $teacherToken -Body @{
    paperId         = 1
    title           = $examTitleB
    description     = 'Day 3-A 自动验收：未交卷状态展示。'
    startTime       = $now.AddMinutes(-2).ToString('yyyy-MM-dd HH:mm:ss')
    endTime         = $now.AddMinutes(120).ToString('yyyy-MM-dd HH:mm:ss')
    durationMinutes = 60
}
Assert-Equal -Name '创建考试B' -Expected 200 -Actual $createB.Status
$examB = $createB.Body.data.id
$publishB = Call-Api -Method 'POST' -Path "/api/exams/$examB/publish" -Token $teacherToken
Assert-Equal -Name '发布考试B' -Expected 200 -Actual $publishB.Status
$recordB = Start-Exam -Token $student2Token -ExamId $examB
Assert-True -Name '考试B：student02 开局未交卷' -Condition ($recordB -gt 0) -Detail "record=$recordB"

# 1. 成绩列表
$list = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=1&size=10" -Token $teacherToken
Assert-Equal -Name '成绩列表：HTTP 200' -Expected 200 -Actual $list.Status
Assert-Equal -Name '成绩列表：考试A共2条' -Expected 2 -Actual $list.Body.data.total
Assert-Equal -Name '成绩列表：返回2行' -Expected 2 -Actual $list.Body.data.records.Count
$first = $list.Body.data.records[0]
Assert-True -Name '成绩列表：包含学生姓名与用户名' -Condition ($first.studentName -and $first.studentUsername) -Detail "studentName=$($first.studentName), username=$($first.studentUsername)"
Assert-True -Name '成绩列表：不返回题目/标准答案字段' -Condition ($list.Raw -notmatch 'correctAnswer' -and $list.Raw -notmatch '"analysis"') -Detail '列表响应无 correctAnswer/analysis'

# 2. 姓名筛选
$byName = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=1&size=10&keyword=%E6%9D%8E" -Token $teacherToken
Assert-Equal -Name '姓名筛选：李 -> 1条' -Expected 1 -Actual $byName.Body.data.total
Assert-Equal -Name '姓名筛选：命中 student01' -Expected 'student01' -Actual $byName.Body.data.records[0].studentUsername

# 3. 状态筛选
$byStatus = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=1&size=10&status=SUBMITTED" -Token $teacherToken
Assert-Equal -Name '状态筛选：SUBMITTED -> 2条' -Expected 2 -Actual $byStatus.Body.data.total

# 4. 分数筛选
$byScore = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=1&size=10&minScore=90&maxScore=100" -Token $teacherToken
Assert-Equal -Name '分数筛选：90-100 -> 1条' -Expected 1 -Actual $byScore.Body.data.total
Assert-Equal -Name '分数筛选：命中100分' -Expected 100 -Actual ([double]$byScore.Body.data.records[0].totalScore)

# 5. 成绩排序
$sortAsc = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=1&size=10&sortBy=score&order=asc" -Token $teacherToken
Assert-Equal -Name '成绩升序：首行80' -Expected 80 -Actual ([double]$sortAsc.Body.data.records[0].totalScore)
$sortDesc = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=1&size=10&sortBy=score&order=desc" -Token $teacherToken
Assert-Equal -Name '成绩降序：首行100' -Expected 100 -Actual ([double]$sortDesc.Body.data.records[0].totalScore)

# 6. 分页
$page1 = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=1&size=1" -Token $teacherToken
$page2 = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?page=2&size=1" -Token $teacherToken
Assert-Equal -Name '分页：size=1 第1页1行' -Expected 1 -Actual $page1.Body.data.records.Count
Assert-Equal -Name '分页：size=1 第2页1行' -Expected 1 -Actual $page2.Body.data.records.Count
Assert-True -Name '分页：两页记录不同' -Condition ($page1.Body.data.records[0].recordId -ne $page2.Body.data.records[0].recordId) -Detail "p1=$($page1.Body.data.records[0].recordId), p2=$($page2.Body.data.records[0].recordId)"

# 7. 成绩详情
$detail1 = Call-Api -Method 'GET' -Path "/api/exams/$examA/records/$recordA1" -Token $teacherToken
Assert-Equal -Name '成绩详情：HTTP 200' -Expected 200 -Actual $detail1.Status
Assert-Equal -Name '成绩详情：逐题数=5' -Expected 5 -Actual $detail1.Body.data.questions.Count
Assert-Equal -Name '成绩详情：总分100' -Expected 100 -Actual ([double]$detail1.Body.data.totalScore)
Assert-Equal -Name '成绩详情：满分100' -Expected 100 -Actual ([double]$detail1.Body.data.paperTotalScore)
Assert-True -Name '成绩详情：包含正确答案与解析字段' -Condition ($null -ne $detail1.Body.data.questions[0].correctAnswer) -Detail "correctAnswer=$($detail1.Body.data.questions[0].correctAnswer)"

$detail2 = Call-Api -Method 'GET' -Path "/api/exams/$examA/records/$recordA2" -Token $teacherToken
Assert-Equal -Name '成绩详情：student02 总分80' -Expected 80 -Actual ([double]$detail2.Body.data.totalScore)
Assert-Equal -Name '成绩详情：student02 答错1题' -Expected 1 -Actual $detail2.Body.data.wrongCount

# 8. 未交卷
$listB = Call-Api -Method 'GET' -Path "/api/exams/$examB/records?page=1&size=10" -Token $teacherToken
Assert-Equal -Name '未交卷：列表状态 IN_PROGRESS' -Expected 'IN_PROGRESS' -Actual $listB.Body.data.records[0].status
$detailB = Call-Api -Method 'GET' -Path "/api/exams/$examB/records/$recordB" -Token $teacherToken
Assert-True -Name '未交卷：详情 isCorrect 为 null' -Condition ($null -eq $detailB.Body.data.questions[0].isCorrect) -Detail "isCorrect=$($detailB.Body.data.questions[0].isCorrect)"
Assert-True -Name '未交卷：详情 score 为 null' -Condition ($null -eq $detailB.Body.data.questions[0].score) -Detail "score=$($detailB.Body.data.questions[0].score)"

# 9. 超时交卷（既有考试19）
$timeoutList = Call-Api -Method 'GET' -Path '/api/exams/19/records?page=1&size=10' -Token $teacherToken
Assert-Equal -Name '超时交卷：状态 TIMEOUT_SUBMITTED' -Expected 'TIMEOUT_SUBMITTED' -Actual $timeoutList.Body.data.records[0].status
Assert-Equal -Name '超时交卷：成绩45' -Expected 45 -Actual ([double]$timeoutList.Body.data.records[0].totalScore)
$timeoutDetail = Call-Api -Method 'GET' -Path "/api/exams/19/records/$($timeoutList.Body.data.records[0].recordId)" -Token $teacherToken
Assert-True -Name '超时交卷：详情有交卷时间' -Condition ($null -ne $timeoutDetail.Body.data.submitTime) -Detail "submitTime=$($timeoutDetail.Body.data.submitTime)"

# 10. 权限：未登录 / 学生 / 他人考试 / 不存在 / 记录不属于考试
$anonymous = Call-Api -Method 'GET' -Path "/api/exams/$examA/records"
Assert-Equal -Name '权限：未登录 401' -Expected 401 -Actual $anonymous.Status
$studentCall = Call-Api -Method 'GET' -Path "/api/exams/$examA/records" -Token $student1Token
Assert-Equal -Name '权限：学生访问 403' -Expected 403 -Actual $studentCall.Status

# 临时教师B：复制 teacher01 的密码哈希
$mysql = 'D:\mysql-8.0.39\bin\mysql.exe'
& $mysql -h 127.0.0.1 -u $env:DB_USERNAME "--password=$($env:DB_PASSWORD)" --default-character-set=utf8mb4 -D $env:DB_NAME -e "DELETE FROM sys_user WHERE username='teacher02'; INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted) SELECT 'teacher02', password, '测试教师B', 'TEACHER', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='teacher01';" 2>&1 | Where-Object { $_ -notmatch 'Using a password' } | Out-Null
$teacher2Token = Login -Username 'teacher02' -Password $env:DEMO_TEACHER_PASSWORD
$otherExam = Call-Api -Method 'GET' -Path "/api/exams/$examA/records" -Token $teacher2Token
Assert-Equal -Name '权限：其他教师访问 404' -Expected 404 -Actual $otherExam.Status
$notExist = Call-Api -Method 'GET' -Path '/api/exams/999999/records' -Token $teacherToken
Assert-Equal -Name '权限：不存在考试 404' -Expected 404 -Actual $notExist.Status
$wrongRecord = Call-Api -Method 'GET' -Path "/api/exams/$examA/records/15" -Token $teacherToken
Assert-Equal -Name '权限：记录不属于该考试 404' -Expected 404 -Actual $wrongRecord.Status
$wrongRecord2 = Call-Api -Method 'GET' -Path "/api/exams/$examA/records/$recordA1" -Token $teacher2Token
Assert-Equal -Name '权限：他人考试详情 404' -Expected 404 -Actual $wrongRecord2.Status

# 11. 参数校验
$badStatus = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?status=BAD" -Token $teacherToken
Assert-Equal -Name '参数：非法状态 400' -Expected 400 -Actual $badStatus.Status
$badRange = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?minScore=90&maxScore=10" -Token $teacherToken
Assert-Equal -Name '参数：分数区间倒置 400' -Expected 400 -Actual $badRange.Status
$badSort = Call-Api -Method 'GET' -Path "/api/exams/$examA/records?sortBy=name" -Token $teacherToken
Assert-Equal -Name '参数：非法排序字段 400' -Expected 400 -Actual $badSort.Status

# 清理临时教师
& $mysql -h 127.0.0.1 -u $env:DB_USERNAME "--password=$($env:DB_PASSWORD)" --default-character-set=utf8mb4 -D $env:DB_NAME -e "DELETE FROM sys_user WHERE username='teacher02';" 2>&1 | Where-Object { $_ -notmatch 'Using a password' } | Out-Null

$passed = ($script:results | Where-Object { $_.pass }).Count
$failed = ($script:results | Where-Object { -not $_.pass }).Count
Write-Output ("=== 结果：{0} PASS / {1} FAIL ===" -f $passed, $failed)

$evidence = [pscustomobject]@{
    generatedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    baseUrl     = $base
    fixtures    = [pscustomobject]@{
        examA        = $examA
        examTitleA   = $examTitleA
        examB        = $examB
        examTitleB   = $examTitleB
        recordA1     = $recordA1
        recordA2     = $recordA2
        recordB      = $recordB
        timeoutExam  = 19
    }
    summary     = [pscustomobject]@{ pass = $passed; fail = $failed; total = $script:results.Count }
    results     = $script:results
}
$evidencePath = Join-Path $evidenceDir 'day3a-http.json'
$evidence | ConvertTo-Json -Depth 10 | Set-Content -Path $evidencePath -Encoding UTF8
Write-Output "evidence=$evidencePath"

if ($failed -gt 0) {
    exit 1
}
