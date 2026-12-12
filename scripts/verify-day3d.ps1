# Day 3-D 学生历史答题详情 HTTP / 权限 / 泄漏 / 只读 / 回归验收
# 用法：.\scripts\verify-day3d.ps1
# 前置：后端 127.0.0.1:8080、MySQL、scripts/.env.local 可用。
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$base = 'http://127.0.0.1:8080'
$evidenceDir = Join-Path $root 'docs\evidence'
$mysql = 'D:\mysql-8.0.39\bin\mysql.exe'
New-Item -ItemType Directory -Force -Path $evidenceDir | Out-Null

Get-Content (Join-Path $PSScriptRoot '.env.local') -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

$script:results = New-Object System.Collections.Generic.List[object]
$script:examId = $null
$script:prefix = "d3d$((Get-Date).ToString('HHmmss'))"
$script:records = @{}
$script:questionIds = @(1, 2, 3, 4, 5)
$script:cleanupDone = $false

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

function Get-LeakFields {
    param([string]$Raw)
    if (-not $Raw) { return @() }
    $fields = @('correctAnswer', 'analysis', 'paperSnapshot', 'standardAnswer', 'referenceAnswer', 'answerKey', 'isCorrect', 'earnedScore')
    return @($fields | Where-Object { $Raw -match ('"' + [regex]::Escape($_) + '"\s*:') })
}

function Assert-NoReviewLeak {
    param([string]$Name, $Response)
    $hits = @(Get-LeakFields -Raw $Response.Raw)
    $detail = if ($hits.Count -eq 0) { "HTTP $($Response.Status)，泄漏字段 0 命中" } else { "HTTP $($Response.Status)，命中=$($hits -join ',')" }
    Assert-True -Name $Name -Condition ($Response.Status -eq 200 -and $hits.Count -eq 0) -Detail $detail
}

function Invoke-MySql {
    param([string]$Sql)
    $output = & $mysql -h 127.0.0.1 -u $env:DB_USERNAME "--password=$($env:DB_PASSWORD)" --default-character-set=utf8mb4 -D $env:DB_NAME -N -B -e $Sql 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "MySQL 执行失败：$output"
    }
    return @($output | Where-Object { $_ -notmatch 'Using a password' })
}

function Call-Api {
    param([string]$Method, [string]$Path, [string]$Token = $null, $Body = $null)
    $headers = @{}
    if ($Token) {
        $headers['Authorization'] = "Bearer $Token"
    }
    $requestArgs = @{
        Uri                = "$base$Path"
        Method             = $Method
        Headers            = $headers
        SkipHttpErrorCheck = $true
        TimeoutSec         = 60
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

function Start-Exam {
    param([string]$Token, [long]$ExamId)
    $response = Call-Api -Method 'POST' -Path "/api/student/exams/$ExamId/start" -Token $Token
    if ($response.Status -ne 200) {
        throw "开始考试失败 exam=$ExamId status=$($response.Status) body=$($response.Raw)"
    }
    return [long]$response.Body.data.recordId
}

function Save-Answers {
    param([string]$Token, [long]$RecordId, [array]$Answers)
    $response = Call-Api -Method 'PUT' -Path "/api/student/exam-records/$RecordId/answers" -Token $Token -Body @{ answers = $Answers }
    if ($response.Status -ne 200) {
        throw "保存答案失败 record=$RecordId status=$($response.Status) body=$($response.Raw)"
    }
    return $response
}

function Submit-Exam {
    param([string]$Token, [long]$RecordId)
    $response = Call-Api -Method 'POST' -Path "/api/student/exam-records/$RecordId/submit" -Token $Token
    if ($response.Status -ne 200) {
        throw "交卷失败 record=$RecordId status=$($response.Status) body=$($response.Raw)"
    }
    return $response
}

function Review-Exam {
    param([string]$Token, [long]$RecordId)
    return Call-Api -Method 'GET' -Path "/api/student/exam-records/$RecordId/review" -Token $Token
}

function Assert-Question {
    param([string]$Prefix, $Question, [string]$Type, [string]$StudentAnswer, [string]$CorrectAnswer,
        $ExpectedCorrect, [double]$ExpectedEarned, [string]$ExpectedStatus)
    Assert-Equal -Name "$Prefix：题型" -Expected $Type -Actual $Question.questionType
    Assert-Equal -Name "$Prefix：学生答案" -Expected $StudentAnswer -Actual $Question.studentAnswer
    Assert-Equal -Name "$Prefix：标准答案" -Expected $CorrectAnswer -Actual $Question.correctAnswer
    if ($null -eq $ExpectedCorrect) {
        Assert-True -Name "$Prefix：isCorrect 为 null" -Condition ($null -eq $Question.isCorrect) -Detail "actual=$($Question.isCorrect)"
    } else {
        Assert-True -Name "$Prefix：isCorrect=$ExpectedCorrect" -Condition ($Question.isCorrect -eq $ExpectedCorrect) -Detail "actual=$($Question.isCorrect)"
    }
    Assert-Number -Name "$Prefix：本题得分" -Expected $ExpectedEarned -Actual $Question.earnedScore
    Assert-Equal -Name "$Prefix：answerStatus" -Expected $ExpectedStatus -Actual $Question.answerStatus
    Assert-Number -Name "$Prefix：题目总分 20" -Expected 20 -Actual $Question.totalScore
    Assert-True -Name "$Prefix：题干非空" -Condition ([bool]$Question.questionContent) -Detail "length=$($Question.questionContent.Length)"
    Assert-True -Name "$Prefix：解析非空" -Condition ([bool]$Question.analysis) -Detail "length=$($Question.analysis.Length)"
}

try {
    Write-Output '=== Day 3-D 学生历史答题详情验收开始 ==='
    $teacherToken = Login -Username 'teacher01' -Password $env:DEMO_TEACHER_PASSWORD
    $student1Token = Login -Username 'student01' -Password $env:DEMO_STUDENT_PASSWORD
    $student2Token = Login -Username 'student02' -Password $env:DEMO_STUDENT_PASSWORD
    Assert-True -Name '登录：教师/学生账号可用' -Condition ($teacherToken.Length -gt 20 -and $student1Token.Length -gt 20 -and $student2Token.Length -gt 20) -Detail 'teacher01/student01/student02 均取得 JWT'

    $stamp = (Get-Date).ToString('HHmmss')
    $examTitle = "DAY3-D 历史答题详情验收 $stamp"
    $script:examId = New-Exam -Token $teacherToken -Title $examTitle -Description 'Day 3-D：覆盖正常交卷、单选错题、多选错题、未作答、超时交卷、进行中、已交卷未阅卷。'
    Assert-True -Name '创建并发布详情验收考试' -Condition ($script:examId -gt 0) -Detail "exam=$script:examId, paper=1"

    $hall = Call-Api -Method 'GET' -Path '/api/student/exams' -Token $student1Token
    Assert-NoReviewLeak -Name '泄漏扫描：考试大厅无答案/解析/判题/逐题得分字段' -Response $hall
    $examDetail = Call-Api -Method 'GET' -Path "/api/student/exams/$script:examId" -Token $student1Token
    Assert-NoReviewLeak -Name '泄漏扫描：考试详情无答案/解析/判题/逐题得分字段' -Response $examDetail

    $seedUsersSql = @"
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','timeout'), password, '详情超时同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','progress'), password, '详情进行同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','unreviewed'), password, '详情未阅同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
"@
    Invoke-MySql -Sql $seedUsersSql | Out-Null
    $timeoutToken = Login -Username ($script:prefix + 'timeout') -Password $env:DEMO_STUDENT_PASSWORD
    $progressToken = Login -Username ($script:prefix + 'progress') -Password $env:DEMO_STUDENT_PASSWORD
    $unreviewedToken = Login -Username ($script:prefix + 'unreviewed') -Password $env:DEMO_STUDENT_PASSWORD
    Assert-True -Name '临时学生账号：超时/进行中/未阅卷账号可登录' -Condition ($timeoutToken.Length -gt 20 -and $progressToken.Length -gt 20 -and $unreviewedToken.Length -gt 20) -Detail "prefix=$script:prefix"

    $record1 = Start-Exam -Token $student1Token -ExamId $script:examId
    $record2 = Start-Exam -Token $student2Token -ExamId $script:examId
    $recordTimeout = Start-Exam -Token $timeoutToken -ExamId $script:examId
    $recordProgress = Start-Exam -Token $progressToken -ExamId $script:examId
    $recordUnreviewed = Start-Exam -Token $unreviewedToken -ExamId $script:examId
    $script:records = @{ student1 = $record1; student2 = $record2; timeout = $recordTimeout; progress = $recordProgress; unreviewed = $recordUnreviewed }
    Assert-Equal -Name '开始考试：5 名学生各自生成一条记录' -Expected 5 -Actual (@($script:records.Values | Select-Object -Unique).Count)

    $startProbe = Call-Api -Method 'POST' -Path "/api/student/exams/$script:examId/start" -Token $student1Token
    Assert-Equal -Name '开始考试：重复开始返回同一答卷' -Expected $record1 -Actual $startProbe.Body.data.recordId
    Assert-NoReviewLeak -Name '泄漏扫描：开始考试响应' -Response $startProbe
    $paperInProgress = Call-Api -Method 'GET' -Path "/api/student/exam-records/$record1" -Token $student1Token
    Assert-NoReviewLeak -Name '泄漏扫描：进行中答题/恢复考试响应' -Response $paperInProgress

    $save1 = Save-Answers -Token $student1Token -RecordId $record1 -Answers @(
        @{ questionId = 1; answer = 'A' },
        @{ questionId = 2; answer = 'A' },
        @{ questionId = 3; answer = 'A,B,D' },
        @{ questionId = 4; answer = 'F' },
        @{ questionId = 5; answer = 'C' }
    )
    Assert-NoReviewLeak -Name '泄漏扫描：自动保存答案响应' -Response $save1
    $paperBeforeSubmit = Call-Api -Method 'GET' -Path "/api/student/exam-records/$record1" -Token $student1Token
    Assert-NoReviewLeak -Name '泄漏扫描：交卷前进行中答题响应' -Response $paperBeforeSubmit
    $submit1 = Submit-Exam -Token $student1Token -RecordId $record1
    Assert-Number -Name '真实交卷：student01 单选错一题得 80' -Expected 80 -Actual $submit1.Body.data.totalScore
    Assert-NoReviewLeak -Name '泄漏扫描：交卷响应仅含成绩汇总' -Response $submit1

    Save-Answers -Token $student2Token -RecordId $record2 -Answers @(
        @{ questionId = 1; answer = 'B' },
        @{ questionId = 2; answer = 'A' },
        @{ questionId = 3; answer = 'A,B' },
        @{ questionId = 4; answer = 'F' }
    ) | Out-Null
    $submit2 = Submit-Exam -Token $student2Token -RecordId $record2
    Assert-Number -Name '真实交卷：student02 多选错 + 未答得 60' -Expected 60 -Actual $submit2.Body.data.totalScore

    Save-Answers -Token $timeoutToken -RecordId $recordTimeout -Answers @(
        @{ questionId = 1; answer = 'B' },
        @{ questionId = 2; answer = 'A' },
        @{ questionId = 3; answer = 'A,B,D' },
        @{ questionId = 4; answer = 'F' },
        @{ questionId = 5; answer = 'C' }
    ) | Out-Null
    Invoke-MySql -Sql "UPDATE exam_record SET deadline = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = $recordTimeout;" | Out-Null
    $submitTimeout = Submit-Exam -Token $timeoutToken -RecordId $recordTimeout
    Assert-Equal -Name '超时交卷：服务端标记 TIMEOUT_SUBMITTED' -Expected 'TIMEOUT_SUBMITTED' -Actual $submitTimeout.Body.data.status

    Invoke-MySql -Sql "UPDATE exam_record SET status='SUBMITTED', submit_time=NULL WHERE id = $recordUnreviewed;" | Out-Null
    $dbCount = Invoke-MySql -Sql "SELECT COUNT(*), SUM(status='SUBMITTED'), SUM(status='TIMEOUT_SUBMITTED'), SUM(status='IN_PROGRESS') FROM exam_record WHERE exam_id=$script:examId;"
    $dbCountText = (($dbCount -join ' ') -replace '\s+', '|')
    Assert-Equal -Name '数据库：记录 5 条，已交卷 3 条，超时 1 条，进行中 1 条' -Expected '5|3|1|1' -Actual $dbCountText

    $review1 = Review-Exam -Token $student1Token -RecordId $record1
    Assert-Equal -Name 'student01 详情：HTTP 200' -Expected 200 -Actual $review1.Status
    $detail1 = $review1.Body.data
    Assert-Equal -Name 'student01 详情：recordId' -Expected $record1 -Actual $detail1.recordId
    Assert-Equal -Name 'student01 详情：examTitle' -Expected $examTitle -Actual $detail1.examTitle
    Assert-Equal -Name 'student01 详情：学生姓名' -Expected '李同学' -Actual $detail1.studentName
    Assert-Number -Name 'student01 详情：试卷总分 100' -Expected 100 -Actual $detail1.totalScore
    Assert-Number -Name 'student01 详情：成绩 80' -Expected 80 -Actual $detail1.earnedScore
    Assert-Equal -Name 'student01 详情：答对 4' -Expected 4 -Actual $detail1.correctCount
    Assert-Equal -Name 'student01 详情：答错 1' -Expected 1 -Actual $detail1.wrongCount
    Assert-Equal -Name 'student01 详情：未答 0' -Expected 0 -Actual $detail1.unansweredCount
    Assert-Equal -Name 'student01 详情：题目数量 5' -Expected 5 -Actual $detail1.questionCount
    Assert-Equal -Name 'student01 详情：reviewStatus' -Expected 'COMPLETED' -Actual $detail1.reviewStatus
    Assert-Equal -Name 'student01 详情：题目数量 5（数组）' -Expected 5 -Actual @($detail1.questions).Count
    Assert-True -Name 'student01 详情：交卷时间非空' -Condition ([bool]$detail1.submitTime) -Detail $detail1.submitTime
    Assert-Question -Prefix 'student01 Q1 单选错题' -Question $detail1.questions[0] -Type 'SINGLE' -StudentAnswer 'A' -CorrectAnswer 'B' -ExpectedCorrect $false -ExpectedEarned 0 -ExpectedStatus 'WRONG'
    Assert-Question -Prefix 'student01 Q3 多选正确' -Question $detail1.questions[2] -Type 'MULTIPLE' -StudentAnswer 'A,B,D' -CorrectAnswer 'A,B,D' -ExpectedCorrect $true -ExpectedEarned 20 -ExpectedStatus 'CORRECT'
    Assert-Equal -Name 'student01 详情：Q1 有 4 个选项' -Expected 4 -Actual @($detail1.questions[0].options).Count
    Assert-Equal -Name 'student01 详情：Q1 选项顺序 A/B/C/D' -Expected 'A|B|C|D' -Actual (@($detail1.questions[0].options | ForEach-Object { $_.key }) -join '|')
    Assert-True -Name 'student01 详情：Q1 选项文本非空' -Condition ([bool]$detail1.questions[0].options[0].text) -Detail $detail1.questions[0].options[0].text
    Assert-True -Name 'student01 详情：包含标准答案字段' -Condition ($review1.Raw -match '"correctAnswer"') -Detail '响应含 correctAnswer'
    Assert-True -Name 'student01 详情：不泄漏 paperSnapshot / answerRecord / studentId / password' -Condition ($review1.Raw -notmatch 'paperSnapshot|answerRecord|studentId|password') -Detail '泄漏字段扫描 0 命中'
    Assert-True -Name 'student01 详情：不包含其他学生姓名' -Condition ($review1.Raw -notmatch '王同学|详情超时同学|详情进行同学|详情未阅同学') -Detail '跨学生姓名扫描 0 命中'
    $sum1 = (@($detail1.questions) | Measure-Object -Property earnedScore -Sum).Sum
    Assert-Number -Name 'student01 详情：逐题得分之和等于成绩 80' -Expected 80 -Actual $sum1
    $history1 = Call-Api -Method 'GET' -Path '/api/student/history' -Token $student1Token
    Assert-NoReviewLeak -Name '泄漏扫描：学生历史考试列表' -Response $history1

    $review2 = Review-Exam -Token $student2Token -RecordId $record2
    Assert-Equal -Name 'student02 详情：HTTP 200' -Expected 200 -Actual $review2.Status
    $detail2 = $review2.Body.data
    Assert-Number -Name 'student02 详情：成绩 60' -Expected 60 -Actual $detail2.earnedScore
    Assert-Equal -Name 'student02 详情：答对 3' -Expected 3 -Actual $detail2.correctCount
    Assert-Equal -Name 'student02 详情：答错 1' -Expected 1 -Actual $detail2.wrongCount
    Assert-Equal -Name 'student02 详情：未答 1' -Expected 1 -Actual $detail2.unansweredCount
    Assert-Question -Prefix 'student02 Q3 多选错题' -Question $detail2.questions[2] -Type 'MULTIPLE' -StudentAnswer 'A,B' -CorrectAnswer 'A,B,D' -ExpectedCorrect $false -ExpectedEarned 0 -ExpectedStatus 'WRONG'
    Assert-Question -Prefix 'student02 Q5 未作答' -Question $detail2.questions[4] -Type 'SINGLE' -StudentAnswer '' -CorrectAnswer 'C' -ExpectedCorrect $null -ExpectedEarned 0 -ExpectedStatus 'UNANSWERED'
    Assert-True -Name 'student02 详情：未作答 isCorrect 为 null 而非伪造错误' -Condition ($review2.Raw -match '"isCorrect"\s*:\s*null') -Detail '响应含 isCorrect:null'
    Assert-True -Name 'student02 详情：不包含其他学生姓名' -Condition ($review2.Raw -notmatch '李同学|详情超时同学|详情进行同学|详情未阅同学') -Detail '跨学生姓名扫描 0 命中'
    $sum2 = (@($detail2.questions) | Measure-Object -Property earnedScore -Sum).Sum
    Assert-Number -Name 'student02 详情：逐题得分之和等于成绩 60' -Expected 60 -Actual $sum2

    $reviewTimeout = Review-Exam -Token $timeoutToken -RecordId $recordTimeout
    Assert-Equal -Name '超时记录详情：HTTP 200' -Expected 200 -Actual $reviewTimeout.Status
    Assert-Equal -Name '超时记录详情：reviewStatus' -Expected 'COMPLETED' -Actual $reviewTimeout.Body.data.reviewStatus
    Assert-Number -Name '超时记录详情：100 分可查看' -Expected 100 -Actual $reviewTimeout.Body.data.earnedScore

    $other1 = Review-Exam -Token $student1Token -RecordId $record2
    Assert-Equal -Name '越权：student01 读取 student02 记录 404' -Expected 404 -Actual $other1.Status
    $other2 = Review-Exam -Token $student2Token -RecordId $record1
    Assert-Equal -Name '越权：student02 读取 student01 记录 404' -Expected 404 -Actual $other2.Status
    $missing = Review-Exam -Token $student1Token -RecordId 999999999
    Assert-Equal -Name '越权：不存在的记录 404' -Expected 404 -Actual $missing.Status
    $teacherReview = Review-Exam -Token $teacherToken -RecordId $record1
    Assert-Equal -Name '权限：教师调用学生详情 403' -Expected 403 -Actual $teacherReview.Status
    $anonymous = Call-Api -Method 'GET' -Path "/api/student/exam-records/$record1/review"
    Assert-Equal -Name '权限：未登录 401' -Expected 401 -Actual $anonymous.Status
    $progressReview = Review-Exam -Token $progressToken -RecordId $recordProgress
    Assert-Equal -Name '状态：进行中记录 409' -Expected 409 -Actual $progressReview.Status
    $unreviewedResult = Call-Api -Method 'GET' -Path "/api/student/exam-records/$recordUnreviewed/result" -Token $unreviewedToken
    Assert-NoReviewLeak -Name '泄漏扫描：已交卷未阅卷的成绩响应' -Response $unreviewedResult
    $unreviewedReview = Review-Exam -Token $unreviewedToken -RecordId $recordUnreviewed
    Assert-Equal -Name '状态：SUBMITTED 但阅卷未完成 409' -Expected 409 -Actual $unreviewedReview.Status
    $unreviewedLeaks = @(Get-LeakFields -Raw $unreviewedReview.Raw)
    Assert-True -Name '泄漏扫描：已交卷未阅卷 409 响应无答案/解析/判题字段' -Condition ($unreviewedLeaks.Count -eq 0) -Detail ("命中=" + $(if ($unreviewedLeaks.Count -eq 0) { '0' } else { $unreviewedLeaks -join ',' }))
    $progressOther = Review-Exam -Token $student1Token -RecordId $recordProgress
    Assert-Equal -Name '越权：他人进行中记录仍返回 404' -Expected 404 -Actual $progressOther.Status

    $before = Invoke-MySql -Sql "SELECT COUNT(*), COALESCE(SUM(score),0) FROM answer_record WHERE exam_record_id IN ($record1,$record2,$recordTimeout,$recordProgress,$recordUnreviewed); SELECT id,status,total_score,submit_time FROM exam_record WHERE id IN ($record1,$record2,$recordTimeout,$recordProgress,$recordUnreviewed) ORDER BY id;"
    $review1Again = Review-Exam -Token $student1Token -RecordId $record1
    $after = Invoke-MySql -Sql "SELECT COUNT(*), COALESCE(SUM(score),0) FROM answer_record WHERE exam_record_id IN ($record1,$record2,$recordTimeout,$recordProgress,$recordUnreviewed); SELECT id,status,total_score,submit_time FROM exam_record WHERE id IN ($record1,$record2,$recordTimeout,$recordProgress,$recordUnreviewed) ORDER BY id;"
    Assert-Equal -Name '只读：重复查询前后答题记录与成绩不变' -Expected (($before -join "`n")) -Actual (($after -join "`n"))
    $questionsBefore = $detail1.questions | ConvertTo-Json -Depth 12
    $questionsAfter = $review1Again.Body.data.questions | ConvertTo-Json -Depth 12
    Assert-Equal -Name '幂等：同一记录两次详情题目内容一致' -Expected $questionsBefore -Actual $questionsAfter
    Assert-Number -Name '幂等：同一记录两次详情成绩一致' -Expected $detail1.earnedScore -Actual $review1Again.Body.data.earnedScore

    $detail1 | ConvertTo-Json -Depth 12 | Set-Content -Path (Join-Path $evidenceDir 'day3d-review-student01.json') -Encoding UTF8
    $detail2 | ConvertTo-Json -Depth 12 | Set-Content -Path (Join-Path $evidenceDir 'day3d-review-student02.json') -Encoding UTF8
} catch {
    Add-Result -Name '验收脚本异常' -Pass $false -Detail $_.Exception.Message
} finally {
    if ($script:examId) {
        $cleanupSql = @"
DELETE ar FROM answer_record ar JOIN exam_record er ON ar.exam_record_id=er.id WHERE er.exam_id=$script:examId;
DELETE FROM exam_record WHERE exam_id=$script:examId;
DELETE FROM exam WHERE id=$script:examId;
DELETE FROM sys_user WHERE username LIKE '$script:prefix%';
"@
        try {
            Invoke-MySql -Sql $cleanupSql | Out-Null
            $script:cleanupDone = $true
            Add-Result -Name '数据清理：测试考试、记录与临时账号已删除' -Pass $true -Detail "exam=$script:examId, prefix=$script:prefix"
        } catch {
            Add-Result -Name '数据清理：测试考试、记录与临时账号已删除' -Pass $false -Detail $_.Exception.Message
        }
    }
}

$passedCount = 0
$failedCount = 0
foreach ($result in $script:results) {
    if ($result.pass) { $passedCount++ } else { $failedCount++ }
}

$evidence = [pscustomobject]@{
    generatedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    fixtures    = [pscustomobject]@{
        examId           = $script:examId
        examTitle        = $examTitle
        recordStudent1   = $script:records.student1
        recordStudent2   = $script:records.student2
        recordTimeout    = $script:records.timeout
        recordProgress   = $script:records.progress
        recordUnreviewed = $script:records.unreviewed
        testUserPrefix   = $script:prefix
    }
    assertions  = $script:results
    passed      = $passedCount
    total       = $script:results.Count
}
$evidencePath = Join-Path $evidenceDir 'day3d-http.json'
$evidence | ConvertTo-Json -Depth 8 | Set-Content -Path $evidencePath -Encoding UTF8
Write-Output ("=== Day 3-D 验收完成：{0}/{1} PASS ===" -f $evidence.passed, $evidence.total)
Write-Output "证据：$evidencePath"

if ($failedCount -gt 0) {
    exit 1
}
