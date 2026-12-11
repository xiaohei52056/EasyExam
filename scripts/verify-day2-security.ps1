# Day 2 学生接口答案隔离与越权验证
# 只读取本地 .env.local，不输出密码或 Token。
param(
    [string]$Root = 'D:\vibe coding\EasyExam'
)

$ErrorActionPreference = 'Stop'
$envFile = Join-Path $Root 'scripts\.env.local'
$outDir = Join-Path $Root 'docs\evidence'
$base = 'http://127.0.0.1:8080'

if (-not (Test-Path $envFile)) { throw "缺少 $envFile" }
$envMap = @{}
Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        $envMap[$matches[1].Trim()] = $matches[2].Trim()
    }
}

function Invoke-Api {
    param([string]$Method, [string]$Path, [string]$Token, [object]$Body)
    $headers = @{}
    if ($Token) { $headers['Authorization'] = "Bearer $Token" }
    $params = @{
        Method = $Method
        Uri = "$base$Path"
        Headers = $headers
        SkipHttpErrorCheck = $true
        TimeoutSec = 20
    }
    if ($null -ne $Body) {
        $params['ContentType'] = 'application/json'
        $params['Body'] = ($Body | ConvertTo-Json -Depth 12)
    }
    $response = Invoke-WebRequest @params
    $json = $null
    try { $json = $response.Content | ConvertFrom-Json } catch { }
    return [pscustomobject]@{
        Status = [int]$response.StatusCode
        Json = $json
        Body = $response.Content
    }
}

function Login {
    param([string]$Username, [string]$Password)
    return Invoke-Api -Method 'POST' -Path '/api/auth/login' -Body @{ username = $Username; password = $Password }
}

function Find-ForbiddenKeys {
    param($Node, [string]$Path = '$')
    $forbidden = @('answer', 'correctAnswer', 'analysis', 'paperSnapshot', 'standardAnswer', 'referenceAnswer')
    $found = @()
    if ($null -eq $Node) { return $found }
    if ($Node -is [string]) { return $found }
    if ($Node -is [System.Collections.IDictionary]) {
        foreach ($key in $Node.Keys) {
            if ($forbidden -contains $key) { $found += "$Path.$key" }
            $found += Find-ForbiddenKeys -Node $Node[$key] -Path "$Path.$key"
        }
        return $found
    }
    if ($Node -is [System.Collections.IEnumerable]) {
        $index = 0
        foreach ($item in $Node) {
            $found += Find-ForbiddenKeys -Node $item -Path "$Path[$index]"
            $index++
        }
        return $found
    }
    foreach ($property in $Node.PSObject.Properties) {
        if ($forbidden -contains $property.Name) { $found += "$Path.$($property.Name)" }
        $found += Find-ForbiddenKeys -Node $property.Value -Path "$Path.$($property.Name)"
    }
    return $found
}

function Assert-NoAnswer {
    param([string]$Name, $Response)
    if ($Response.Status -ge 200 -and $Response.Status -lt 300) {
        $keys = Find-ForbiddenKeys -Node $Response.Json.data
        return [pscustomobject]@{ name = $Name; status = $Response.Status; forbidden = @($keys); passed = ($keys.Count -eq 0) }
    }
    return [pscustomobject]@{ name = $Name; status = $Response.Status; forbidden = @(); passed = $false }
}

function New-ExpiredToken {
    $headerJson = '{"alg":"HS512"}'
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $payload = @{
        sub = '2'
        username = $envMap['DEMO_STUDENT_USERNAME']
        role = 'STUDENT'
        iat = $now - 7200
        exp = $now - 3600
    } | ConvertTo-Json -Compress
    $header = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($headerJson)).TrimEnd('=').Replace('+', '-').Replace('/', '_')
    $body = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($payload)).TrimEnd('=').Replace('+', '-').Replace('/', '_')
    $unsigned = "$header.$body"
    $hmac = [System.Security.Cryptography.HMACSHA512]::new([Text.Encoding]::UTF8.GetBytes($envMap['JWT_SECRET']))
    $signature = [Convert]::ToBase64String($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($unsigned))).TrimEnd('=').Replace('+', '-').Replace('/', '_')
    return "$unsigned.$signature"
}

$teacherLogin = Login -Username $envMap['DEMO_TEACHER_USERNAME'] -Password $envMap['DEMO_TEACHER_PASSWORD']
$studentLogin = Login -Username $envMap['DEMO_STUDENT_USERNAME'] -Password $envMap['DEMO_STUDENT_PASSWORD']
$student2Login = Login -Username 'student02' -Password $envMap['DEMO_STUDENT_PASSWORD']
$teacherToken = $teacherLogin.Json.data.token
$studentToken = $studentLogin.Json.data.token
$student2Token = $student2Login.Json.data.token

$now = Get-Date
$start = $now.AddMinutes(-2).ToString('yyyy-MM-dd HH:mm:ss')
$end = $now.AddHours(2).ToString('yyyy-MM-dd HH:mm:ss')
$createExam = Invoke-Api -Method 'POST' -Path '/api/exams' -Token $teacherToken -Body @{
    paperId = 2
    title = "DAY2 安全隔离验收考试 $($now.ToString('HHmmss'))"
    description = 'Day 2 学生答案隔离与越权验收'
    startTime = $start
    endTime = $end
    durationMinutes = 60
}
$examId = $createExam.Json.data.id
$publish = Invoke-Api -Method 'POST' -Path "/api/exams/$examId/publish" -Token $teacherToken

$detail = Invoke-Api -Method 'GET' -Path "/api/student/exams/$examId" -Token $student2Token
$startExam = Invoke-Api -Method 'POST' -Path "/api/student/exams/$examId/start" -Token $student2Token
$recordId = $startExam.Json.data.recordId
$repeatStart = Invoke-Api -Method 'POST' -Path "/api/student/exams/$examId/start" -Token $student2Token
$save = Invoke-Api -Method 'PUT' -Path "/api/student/exam-records/$recordId/answers" -Token $student2Token -Body @{
    answers = @(
        @{ questionId = 6; answer = 'B' },
        @{ questionId = 10; answer = 'A' }
    )
}
$resume = Invoke-Api -Method 'GET' -Path "/api/student/exam-records/$recordId" -Token $student2Token
$submit = Invoke-Api -Method 'POST' -Path "/api/student/exam-records/$recordId/submit" -Token $student2Token
$submitAgain = Invoke-Api -Method 'POST' -Path "/api/student/exam-records/$recordId/submit" -Token $student2Token
$saveAfterSubmit = Invoke-Api -Method 'PUT' -Path "/api/student/exam-records/$recordId/answers" -Token $student2Token -Body @{
    answers = @(@{ questionId = 6; answer = 'A' })
}
$result = Invoke-Api -Method 'GET' -Path "/api/student/exam-records/$recordId/result" -Token $student2Token
$history1 = Invoke-Api -Method 'GET' -Path '/api/student/history?page=1&size=10' -Token $studentToken
$history2 = Invoke-Api -Method 'GET' -Path '/api/student/history?page=1&size=10' -Token $student2Token

$crossRead = Invoke-Api -Method 'GET' -Path "/api/student/exam-records/$recordId" -Token $studentToken
$crossResult = Invoke-Api -Method 'GET' -Path "/api/student/exam-records/$recordId/result" -Token $studentToken
$crossWrite = Invoke-Api -Method 'PUT' -Path "/api/student/exam-records/$recordId/answers" -Token $studentToken -Body @{
    answers = @(@{ questionId = 6; answer = 'A' })
}
$reverseRead = Invoke-Api -Method 'GET' -Path '/api/student/exam-records/2' -Token $student2Token
$reverseWrite = Invoke-Api -Method 'PUT' -Path '/api/student/exam-records/2/answers' -Token $student2Token -Body @{
    answers = @(@{ questionId = 6; answer = 'A' })
}
$teacherStart = Invoke-Api -Method 'POST' -Path "/api/student/exams/$examId/start" -Token $teacherToken
$noToken = Invoke-Api -Method 'GET' -Path '/api/student/exams'
$expiredToken = Invoke-Api -Method 'GET' -Path '/api/student/exams' -Token (New-ExpiredToken)

$leakChecks = @(
    (Assert-NoAnswer -Name '考试详情' -Response $detail),
    (Assert-NoAnswer -Name '开始考试' -Response $startExam),
    (Assert-NoAnswer -Name '恢复答题' -Response $resume),
    (Assert-NoAnswer -Name '保存答案' -Response $save),
    (Assert-NoAnswer -Name '成绩查询' -Response $result),
    (Assert-NoAnswer -Name '历史考试' -Response $history2)
)

$checks = @(
    [pscustomobject]@{ name = '学生考试大厅'; expected = 200; actual = (Invoke-Api -Method 'GET' -Path '/api/student/exams' -Token $student2Token).Status },
    [pscustomobject]@{ name = '学生查看考试详情'; expected = 200; actual = $detail.Status },
    [pscustomobject]@{ name = '学生开始考试'; expected = 200; actual = $startExam.Status },
    [pscustomobject]@{ name = '重复开始返回同一记录'; expected = $recordId; actual = $repeatStart.Json.data.recordId },
    [pscustomobject]@{ name = '保存答案'; expected = 200; actual = $save.Status },
    [pscustomobject]@{ name = '恢复答题'; expected = 200; actual = $resume.Status },
    [pscustomobject]@{ name = '提交考试'; expected = 200; actual = $submit.Status },
    [pscustomobject]@{ name = '重复提交幂等'; expected = $submit.Json.data.submitTime; actual = $submitAgain.Json.data.submitTime },
    [pscustomobject]@{ name = '交卷后修改答案被拒绝'; expected = 409; actual = $saveAfterSubmit.Status },
    [pscustomobject]@{ name = '学生1读取学生2记录被拒绝'; expected = 404; actual = $crossRead.Status },
    [pscustomobject]@{ name = '学生1读取学生2成绩被拒绝'; expected = 404; actual = $crossResult.Status },
    [pscustomobject]@{ name = '学生1修改学生2答案被拒绝'; expected = 404; actual = $crossWrite.Status },
    [pscustomobject]@{ name = '学生2读取学生1记录被拒绝'; expected = 404; actual = $reverseRead.Status },
    [pscustomobject]@{ name = '学生2修改学生1答案被拒绝'; expected = 404; actual = $reverseWrite.Status },
    [pscustomobject]@{ name = '教师冒充学生开始考试被拒绝'; expected = 403; actual = $teacherStart.Status },
    [pscustomobject]@{ name = '未登录访问学生接口被拒绝'; expected = 401; actual = $noToken.Status },
    [pscustomobject]@{ name = '过期 Token 访问学生接口被拒绝'; expected = 401; actual = $expiredToken.Status }
)

$allLeakPassed = ($leakChecks | Where-Object { -not $_.passed }).Count -eq 0
$allChecksPassed = ($checks | Where-Object { $_.expected -ne $_.actual }).Count -eq 0
$score = $submit.Json.data
$lines = @()
$lines += '# Day 2 学生接口答案隔离与越权验证'
$lines += ''
$lines += "采集时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
$lines += ''
$lines += '说明：使用真实 Spring Boot + MySQL；测试考试由教师接口创建并发布；响应中的 `answer`、`correctAnswer`、`analysis`、`paperSnapshot` 等字段由脚本递归检查，不依赖前端隐藏。'
$lines += ''
$lines += "测试考试：id=$examId，recordId=$recordId"
$lines += ''
$lines += '| 检查项 | 预期 | 实际 | 结果 |'
$lines += '|---|---:|---:|---|'
foreach ($check in $checks) {
    $ok = if ($check.expected -eq $check.actual) { 'PASS' } else { 'FAIL' }
    $lines += "| $($check.name) | $($check.expected) | $($check.actual) | $ok |"
}
$lines += ''
$lines += '## 答案字段隔离'
$lines += ''
$lines += '| 响应 | HTTP | 禁止字段 | 结果 |'
$lines += '|---|---:|---|---|'
foreach ($check in $leakChecks) {
    $forbidden = if ($check.forbidden.Count -eq 0) { '无' } else { $check.forbidden -join ', ' }
    $ok = if ($check.passed) { 'PASS' } else { 'FAIL' }
    $lines += "| $($check.name) | $($check.status) | $forbidden | $ok |"
}
$lines += ''
$lines += '## 成绩结果'
$lines += ''
$lines += "- 状态：$($score.status)"
$lines += "- 总分：$($score.totalScore)"
$lines += "- 正确：$($score.correctCount)，错误：$($score.wrongCount)，未答：$($score.unansweredCount)，题目：$($score.questionCount)"
$lines += "- 学生1历史记录数：$($history1.Json.data.total)；学生2历史记录数：$($history2.Json.data.total)"
$lines += ''
$lines += '## 复现方式'
$lines += ''
$lines += '```powershell'
$lines += '.\scripts\verify-day2-security.ps1'
$lines += '```'
$lines += ''
$lines += "总体结论：$(if ($allLeakPassed -and $allChecksPassed) { 'PASS' } else { 'FAIL' })"
$lines | Set-Content -Path (Join-Path $outDir 'day2-security-evidence.md') -Encoding UTF8

[pscustomobject]@{
    examId = $examId
    recordId = $recordId
    score = $score.totalScore
    correct = $score.correctCount
    wrong = $score.wrongCount
    unanswered = $score.unansweredCount
    leakChecks = $leakChecks
    checks = $checks
    allLeakPassed = $allLeakPassed
    allChecksPassed = $allChecksPassed
} | ConvertTo-Json -Depth 8 | Set-Content -Path (Join-Path $outDir 'day2-security-evidence.json') -Encoding UTF8

if (-not ($allLeakPassed -and $allChecksPassed)) {
    Write-Output 'SECURITY VERIFICATION FAILED'
    $leakChecks | Format-Table -AutoSize
    $checks | Format-Table -AutoSize
    exit 1
}
Write-Output "SECURITY VERIFICATION PASS examId=$examId recordId=$recordId score=$($score.totalScore) leakChecks=$($leakChecks.Count)"
