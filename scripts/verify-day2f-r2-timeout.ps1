# Day 2-F-R2 任务 B：真实等待 1 分钟的考试超时边界验证
# 用法：.\scripts\verify-day2f-r2-timeout.ps1
# 说明：这是一次真实挂钟等待（约 70 秒），不是逻辑单测；单测见 StudentExamTimeoutTest。
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $PSScriptRoot '.env.local'
$envMap = @{}
Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') { $envMap[$matches[1].Trim()] = $matches[2].Trim() }
}
$base = 'http://127.0.0.1:8080'
$evidence = [ordered]@{
    startedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    kind = 'real-wall-clock'
    steps = @()
}

function Login([string]$username, [string]$password) {
    $body = @{ username = $username; password = $password } | ConvertTo-Json -Compress
    $response = Invoke-RestMethod -Uri "$base/api/auth/login" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
    if ($response.code -ne 0) { throw "登录失败: $($response.message)" }
    return $response.data.token
}

function Api([string]$method, [string]$path, [string]$token, $body) {
    $headers = @{ Authorization = "Bearer $token" }
    try {
        $params = @{ Uri = "$base$path"; Method = $method; Headers = $headers; UseBasicParsing = $true }
        if ($null -ne $body) {
            $json = $body | ConvertTo-Json -Compress -Depth 6
            $params['ContentType'] = 'application/json; charset=utf-8'
            $params['Body'] = [Text.Encoding]::UTF8.GetBytes($json)
        }
        $response = Invoke-WebRequest @params
        return [pscustomobject]@{ status = [int]$response.StatusCode; json = ($response.Content | ConvertFrom-Json) }
    } catch {
        $web = $_.Exception.Response
        $status = if ($null -ne $web) { [int]$web.StatusCode } else { 0 }
        $text = $_.ErrorDetails.Message
        if (-not $text -and $null -ne $web) {
            $reader = New-Object System.IO.StreamReader($web.GetResponseStream())
            $text = $reader.ReadToEnd()
        }
        return [pscustomobject]@{ status = $status; json = ($text | ConvertFrom-Json) }
    }
}

$teacher = Login $envMap['DEMO_TEACHER_USERNAME'] $envMap['DEMO_TEACHER_PASSWORD']
$student = Login $envMap['DEMO_STUDENT_USERNAME'] $envMap['DEMO_STUDENT_PASSWORD']

$now = Get-Date
$title = "DAY2-F-R2 真实超时等待考试 $($now.ToString('HHmmss'))"
$created = Api 'POST' '/api/exams' $teacher @{
    paperId = 2
    title = $title
    description = 'R2 真实挂钟超时验证：时长 1 分钟'
    startTime = $now.AddSeconds(-20).ToString('yyyy-MM-dd HH:mm:ss')
    endTime = $now.AddHours(2).ToString('yyyy-MM-dd HH:mm:ss')
    durationMinutes = 1
}
if ($created.status -ne 200) { throw "创建考试失败: $($created.json.message)" }
$examId = $created.json.data.id
$published = Api 'POST' "/api/exams/$examId/publish" $teacher $null
if ($published.status -ne 200) { throw "发布考试失败: $($published.json.message)" }
$evidence.examId = $examId
$evidence.steps += [ordered]@{ step = 'create-and-publish'; examId = $examId; durationMinutes = 1; status = $published.json.data.status }

$started = Api 'POST' "/api/student/exams/$examId/start" $student @{}
if ($started.status -ne 200) { throw "开始考试失败: $($started.json.message)" }
$recordId = $started.json.data.recordId
$deadline = $started.json.data.deadline
$evidence.recordId = $recordId
$evidence.steps += [ordered]@{
    step = 'start'
    recordId = $recordId
    startTime = $started.json.data.startTime
    deadline = $deadline
    remainingSeconds = $started.json.data.remainingSeconds
}

$saved = Api 'PUT' "/api/student/exam-records/$recordId/answers" $student @{
    answers = @(
        @{ questionId = 6; answer = 'B' },
        @{ questionId = 7; answer = 'A,C' },
        @{ questionId = 8; answer = 'T' },
        @{ questionId = 10; answer = 'B' }
    )
}
$evidence.steps += [ordered]@{ step = 'save-before-deadline'; status = $saved.status; answeredCount = $saved.json.data.answeredCount }

# 真实等待：等到 deadline 之后 5 秒再保存
$deadlineTime = [datetime]::ParseExact($deadline, 'yyyy-MM-dd HH:mm:ss', $null)
$waitMs = [int][Math]::Max(0, ($deadlineTime.AddSeconds(5) - (Get-Date)).TotalMilliseconds)
$evidence.waitMs = $waitMs
Start-Sleep -Milliseconds $waitMs

$after = Api 'PUT' "/api/student/exam-records/$recordId/answers" $student @{
    answers = @(@{ questionId = 6; answer = 'A' })
}
$evidence.steps += [ordered]@{
    step = 'save-after-deadline'
    at = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    deadline = $deadline
    status = $after.status
    code = $after.json.code
    message = $after.json.message
}

$result = Api 'GET' "/api/student/exam-records/$recordId/result" $student $null
$evidence.steps += [ordered]@{ step = 'result'; status = $result.status }
$evidence.result = $result.json.data

# 再次读取答题页应同样被拒绝
$paperAgain = Api 'GET' "/api/student/exam-records/$recordId" $student $null
$evidence.steps += [ordered]@{ step = 'reopen-after-timeout'; status = $paperAgain.status; message = $paperAgain.json.message }

$evidence.finishedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
$checks = @(
    [pscustomobject]@{ name = '超时后保存被拒绝(409)'; pass = ($after.status -eq 409); actual = "HTTP $($after.status) $($after.json.message)" },
    [pscustomobject]@{ name = '超时后状态为 TIMEOUT_SUBMITTED'; pass = ($result.json.data.status -eq 'TIMEOUT_SUBMITTED'); actual = $result.json.data.status },
    [pscustomobject]@{ name = '超时后成绩由后端计算(45)'; pass = ([decimal]$result.json.data.totalScore -eq 45); actual = $result.json.data.totalScore },
    [pscustomobject]@{ name = '超时后不能重新进入答题'; pass = ($paperAgain.status -eq 409); actual = "HTTP $($paperAgain.status)" }
)
$evidence.checks = $checks

$outDir = Join-Path $root 'docs\evidence'
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$outFile = Join-Path $outDir 'day2f-r2-timeout.json'
$evidence | ConvertTo-Json -Depth 8 | Set-Content -Path $outFile -Encoding UTF8

$checks | Format-Table -AutoSize | Out-String -Width 200 | Write-Output
Write-Output ("EVIDENCE: " + $outFile)
if (@($checks | Where-Object { -not $_.pass }).Count -gt 0) { exit 1 }
