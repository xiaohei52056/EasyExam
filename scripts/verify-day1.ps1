# Day 1 API / 数据库证据采集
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
    param(
        [string]$Method,
        [string]$Path,
        [string]$Token,
        [object]$Body
    )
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
        $params['Body'] = ($Body | ConvertTo-Json -Depth 10)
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

function ConvertTo-Base64Url {
    param([byte[]]$Bytes)
    return [Convert]::ToBase64String($Bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function New-ExpiredToken {
    $headerJson = '{"alg":"HS512"}'
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $payload = @{
        sub = '1'
        username = $envMap['DEMO_TEACHER_USERNAME']
        role = 'TEACHER'
        iat = $now - 7200
        exp = $now - 3600
    } | ConvertTo-Json -Compress
    $header = ConvertTo-Base64Url ([Text.Encoding]::UTF8.GetBytes($headerJson))
    $body = ConvertTo-Base64Url ([Text.Encoding]::UTF8.GetBytes($payload))
    $unsigned = "$header.$body"
    $hmac = [System.Security.Cryptography.HMACSHA512]::new([Text.Encoding]::UTF8.GetBytes($envMap['JWT_SECRET']))
    $signature = ConvertTo-Base64Url ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($unsigned)))
    return "$unsigned.$signature"
}

$teacherLogin = Login -Username $envMap['DEMO_TEACHER_USERNAME'] -Password $envMap['DEMO_TEACHER_PASSWORD']
$teacherToken = $teacherLogin.Json.data.token
$studentLogin = Login -Username $envMap['DEMO_STUDENT_USERNAME'] -Password $envMap['DEMO_STUDENT_PASSWORD']
$studentToken = $studentLogin.Json.data.token
$wrongLogin = Login -Username $envMap['DEMO_TEACHER_USERNAME'] -Password 'not-the-password'

$results = [ordered]@{}
$results['teacher_login'] = [pscustomobject]@{ status = $teacherLogin.Status; role = $teacherLogin.Json.data.user.role; expiresIn = $teacherLogin.Json.data.expiresIn }
$results['wrong_password'] = [pscustomobject]@{ status = $wrongLogin.Status }
$results['me'] = [pscustomobject]@{ status = (Invoke-Api -Method 'GET' -Path '/api/auth/me' -Token $teacherToken).Status }
$results['no_token_subjects'] = [pscustomobject]@{ status = (Invoke-Api -Method 'GET' -Path '/api/subjects').Status }
$results['expired_token_subjects'] = [pscustomobject]@{ status = (Invoke-Api -Method 'GET' -Path '/api/subjects' -Token (New-ExpiredToken)).Status }
$results['student_to_teacher_subjects'] = [pscustomobject]@{ status = (Invoke-Api -Method 'GET' -Path '/api/subjects' -Token $studentToken).Status }
$results['teacher_to_student_area'] = [pscustomobject]@{ status = (Invoke-Api -Method 'GET' -Path '/api/student/exams' -Token $teacherToken).Status }

$subjects = Invoke-Api -Method 'GET' -Path '/api/subjects?page=1&size=20' -Token $teacherToken
$results['teacher_subjects'] = [pscustomobject]@{ status = $subjects.Status; total = $subjects.Json.data.total; records = @($subjects.Json.data.records | ForEach-Object { "$($_.id):$($_.code)" }) }

$questions = Invoke-Api -Method 'GET' -Path '/api/questions?page=1&size=50&subjectId=3' -Token $teacherToken
$results['teacher_questions_subject3'] = [pscustomobject]@{ status = $questions.Status; total = $questions.Json.data.total; ids = @($questions.Json.data.records | ForEach-Object { $_.id }) }

$papers = Invoke-Api -Method 'GET' -Path '/api/papers?page=1&size=20' -Token $teacherToken
$results['teacher_papers'] = [pscustomobject]@{ status = $papers.Status; total = $papers.Json.data.total }
$paper2 = Invoke-Api -Method 'GET' -Path '/api/papers/2' -Token $teacherToken
$results['paper2'] = [pscustomobject]@{ status = $paper2.Status; title = $paper2.Json.data.title; totalScore = $paper2.Json.data.totalScore; questionCount = $paper2.Json.data.questionCount; statusValue = $paper2.Json.data.status; questionIds = @($paper2.Json.data.questions | ForEach-Object { $_.questionId }) }

$exams = Invoke-Api -Method 'GET' -Path '/api/exams?page=1&size=20' -Token $teacherToken
$results['teacher_exams'] = [pscustomobject]@{ status = $exams.Status; total = $exams.Json.data.total; published = @($exams.Json.data.records | Where-Object { $_.status -eq 'PUBLISHED' } | ForEach-Object { $_.id }) }
$exam2 = Invoke-Api -Method 'GET' -Path '/api/exams/2' -Token $teacherToken
$results['exam2'] = [pscustomobject]@{ status = $exam2.Status; title = $exam2.Json.data.title; statusValue = $exam2.Json.data.status; hasSnapshot = $exam2.Json.data.hasSnapshot; totalScore = $exam2.Json.data.paperTotalScore; questionCount = $exam2.Json.data.paperQuestionCount }
$results['student_to_teacher_exams'] = [pscustomobject]@{ status = (Invoke-Api -Method 'GET' -Path '/api/exams' -Token $studentToken).Status }

$lines = @()
$lines += '# Day 1 API 验证证据'
$lines += ''
$lines += "采集时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
$lines += ''
$lines += '说明：所有请求均发往本地真实 Spring Boot（8080）与 MySQL；未记录密码、Token 或 JWT 密钥。'
$lines += ''
$lines += '| 检查项 | HTTP | 结果摘要 |'
$lines += '|---|---:|---|'
$lines += "| 教师登录 | $($results.teacher_login.status) | role=$($results.teacher_login.role), expiresIn=$($results.teacher_login.expiresIn) |"
$lines += "| 错误密码登录 | $($results.wrong_password.status) | 应拒绝 |"
$lines += "| 携带 Token 查询 me | $($results.me.status) | 当前教师身份 |"
$lines += "| 无 Token 查询课程 | $($results.no_token_subjects.status) | 应拒绝 |"
$lines += "| 过期 Token 查询课程 | $($results.expired_token_subjects.status) | 应拒绝 |"
$lines += "| 学生 Token 查询教师课程 | $($results.student_to_teacher_subjects.status) | 应拒绝 |"
$lines += "| 教师 Token 查询学生区域 | $($results.teacher_to_student_area.status) | 应拒绝 |"
$lines += "| 教师课程列表 | $($results.teacher_subjects.status) | total=$($results.teacher_subjects.total), records=$($results.teacher_subjects.records -join ', ') |"
$lines += "| 教师题库（课程 3） | $($results.teacher_questions_subject3.status) | total=$($results.teacher_questions_subject3.total), ids=$($results.teacher_questions_subject3.ids -join ', ') |"
$lines += "| 教师试卷列表 | $($results.teacher_papers.status) | total=$($results.teacher_papers.total) |"
$lines += "| 试卷 2 详情 | $($results.paper2.status) | $($results.paper2.title), totalScore=$($results.paper2.totalScore), questionCount=$($results.paper2.questionCount), status=$($results.paper2.statusValue) |"
$lines += "| 教师考试列表 | $($results.teacher_exams.status) | total=$($results.teacher_exams.total), publishedIds=$($results.teacher_exams.published -join ', ') |"
$lines += "| 考试 2 详情 | $($results.exam2.status) | $($results.exam2.title), status=$($results.exam2.statusValue), hasSnapshot=$($results.exam2.hasSnapshot), totalScore=$($results.exam2.totalScore), questionCount=$($results.exam2.questionCount) |"
$lines += "| 学生 Token 查询教师考试 | $($results.student_to_teacher_exams.status) | 应拒绝 |"
$lines += ''
$lines += '## 复现方式'
$lines += ''
$lines += '```powershell'
$lines += '.\scripts\verify-day1.ps1'
$lines += '```'
$lines | Set-Content -Path (Join-Path $outDir 'day1-api-evidence.md') -Encoding UTF8

# 数据库证据：密码只通过进程环境变量传给 mysql，不打印。
$mysql = (Get-Command mysql -ErrorAction SilentlyContinue).Source
if (-not $mysql) { throw '未找到 mysql 客户端' }
$oldPwd = $env:MYSQL_PWD
$env:MYSQL_PWD = $envMap['DB_PASSWORD']
try {
    $sql = @"
SELECT 'subject' AS item, id, code, name, status, teacher_id FROM subject WHERE deleted = 0 ORDER BY id;
SELECT 'question' AS item, id, subject_id, type, difficulty, default_score, status, deleted FROM question WHERE subject_id = 3 ORDER BY id;
SELECT 'paper' AS item, id, title, total_score, question_count, duration_minutes, status, deleted FROM paper ORDER BY id;
SELECT 'paper_question' AS item, paper_id, question_id, score, sort_order FROM paper_question WHERE paper_id = 2 ORDER BY sort_order;
SELECT 'exam' AS item, id, title, paper_id, status, JSON_LENGTH(paper_snapshot) AS snapshot_items, published_at FROM exam ORDER BY id;
SELECT 'exam2_snapshot' AS item, id,
       JSON_EXTRACT(paper_snapshot, '$[*].questionId') AS question_ids,
       JSON_EXTRACT(paper_snapshot, '$[*].answer') AS answers,
       JSON_EXTRACT(paper_snapshot, '$[*].score') AS scores
FROM exam WHERE id = 2;
SELECT 'user' AS item, id, username, role, status FROM sys_user ORDER BY id;
"@
    $dbOut = & $mysql --host=$($envMap['DB_HOST']) --port=$($envMap['DB_PORT']) --user=$($envMap['DB_USERNAME']) --database=$($envMap['DB_NAME']) --batch --raw --default-character-set=utf8mb4 -e $sql 2>&1
    $dbText = @()
    $dbText += '# Day 1 数据库验证证据'
    $dbText += ''
    $dbText += "采集时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
    $dbText += ''
    $dbText += '说明：使用项目专用账号 `easyexam_dev` 查询 `easyexam`，未输出密码。'
    $dbText += ''
    $dbText += '```text'
    $dbText += $dbOut
    $dbText += '```'
    $dbText | Set-Content -Path (Join-Path $outDir 'day1-db-evidence.md') -Encoding UTF8
    $dbOut
} finally {
    $env:MYSQL_PWD = $oldPwd
}

$results | ConvertTo-Json -Depth 6 | Set-Content -Path (Join-Path $outDir 'day1-api-evidence.json') -Encoding UTF8
