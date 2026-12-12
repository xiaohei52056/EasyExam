# Day 3-C 教师成绩 CSV 导出 HTTP / 文件 / 权限 / 回归验收
# 用法：.\scripts\verify-day3c.ps1
# 前置：后端 127.0.0.1:8080、MySQL、scripts/.env.local 可用。
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
$base = 'http://127.0.0.1:8080'
$evidenceDir = Join-Path $root 'docs\evidence'
$tempDir = Join-Path $root 'logs\day3c-tmp'
$mysql = 'D:\mysql-8.0.39\bin\mysql.exe'
New-Item -ItemType Directory -Force -Path $evidenceDir, $tempDir | Out-Null

Get-Content (Join-Path $PSScriptRoot '.env.local') -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process')
    }
}

$script:results = New-Object System.Collections.Generic.List[object]
$script:examId = $null
$script:emptyExamId = $null
$script:prefix = "d3c$((Get-Date).ToString('HHmmss'))"
$script:teacher2 = "${script:prefix}t2"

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

function Download-Csv {
    param([string]$Token, [string]$Path, [string]$OutputFile)
    $response = Invoke-WebRequest -Uri "$base$Path" -Headers @{ Authorization = "Bearer $Token" } `
        -Method GET -OutFile $OutputFile -PassThru -SkipHttpErrorCheck -TimeoutSec 120
    return $response
}

function Read-CsvEvidence {
    param([string]$Path)
    $bytes = [IO.File]::ReadAllBytes($Path)
    $text = [Text.Encoding]::UTF8.GetString($bytes)
    if ($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF) {
        $text = $text.Substring(1)
    }
    $rows = @()
    if ($text.Trim()) {
        $rows = @(ConvertFrom-Csv -InputObject $text)
    }
    return [pscustomobject]@{ Bytes = $bytes; Text = $text; Rows = $rows }
}

function Get-DownloadName {
    param($Response)
    $header = [string]($Response.Headers['Content-Disposition'] | Select-Object -First 1)
    $match = [regex]::Match($header, "filename\*=UTF-8''([^;]+)")
    if (-not $match.Success) {
        return ''
    }
    return [uri]::UnescapeDataString($match.Groups[1].Value.Trim())
}

function Test-ExportRows {
    param([string]$Prefix, [string]$Token, [string]$Query, [int]$ExpectedRows)
    $file = Join-Path $tempDir ("filter-{0}.csv" -f [guid]::NewGuid().ToString('N'))
    $response = Download-Csv -Token $Token -Path "/api/exams/$script:examId/records/export$Query" -OutputFile $file
    $parsed = Read-CsvEvidence -Path $file
    Assert-Equal -Name "$Prefix：HTTP 200" -Expected 200 -Actual ([int]$response.StatusCode)
    Assert-Equal -Name "$Prefix：数据行数 $ExpectedRows" -Expected $ExpectedRows -Actual @($parsed.Rows).Count
    Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
    return $parsed
}

Write-Output '=== Day 3-C CSV 导出验收开始 ==='
$teacherToken = Login -Username 'teacher01' -Password $env:DEMO_TEACHER_PASSWORD
$student1Token = Login -Username 'student01' -Password $env:DEMO_STUDENT_PASSWORD
$student2Token = Login -Username 'student02' -Password $env:DEMO_STUDENT_PASSWORD
Assert-True -Name '登录：教师/学生账号可用' -Condition ($teacherToken.Length -gt 20 -and $student1Token.Length -gt 20 -and $student2Token.Length -gt 20) -Detail 'teacher01/student01/student02 均取得 JWT'

$stamp = (Get-Date).ToString('HHmmss')
$examTitle = "DAY3-C 导出验收,""特殊""考试 $stamp"
$script:examId = New-Exam -Token $teacherToken -Title $examTitle -Description 'Day 3-C：12 条记录，含正常交卷、超时交卷、进行中、特殊姓名与超一页导出。'
$script:emptyExamId = New-Exam -Token $teacherToken -Title "DAY3-C 空考试 $stamp" -Description 'Day 3-C：无考试记录，验证合法空 CSV。'
Assert-True -Name '创建并发布导出验收考试与空考试' -Condition ($script:examId -gt 0 -and $script:emptyExamId -gt 0) -Detail "exam=$script:examId, empty=$script:emptyExamId"

$record1 = Start-Exam -Token $student1Token -ExamId $script:examId
$record2 = Start-Exam -Token $student2Token -ExamId $script:examId
$submit1 = Save-And-Submit -Token $student1Token -RecordId $record1 -Answers @(
    @{ questionId = 1; answer = 'B' },
    @{ questionId = 2; answer = 'A' },
    @{ questionId = 3; answer = 'A,B,D' },
    @{ questionId = 4; answer = 'F' },
    @{ questionId = 5; answer = 'C' }
)
$submit2 = Save-And-Submit -Token $student2Token -RecordId $record2 -Answers @(
    @{ questionId = 1; answer = 'B' },
    @{ questionId = 2; answer = 'A' },
    @{ questionId = 3; answer = 'A,B' },
    @{ questionId = 4; answer = 'F' }
)
Assert-Number -Name '真实交卷：student01 得分 100' -Expected 100 -Actual $submit1.Body.data.totalScore
Assert-Number -Name '真实交卷：student02 得分 60' -Expected 60 -Actual $submit2.Body.data.totalScore

$seedSql = @"
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','01'), password, '导出甲', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','02'), password, '导出乙', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','03'), password, '导出丙', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','04'), password, '导出丁', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','05'), password, '=SUM(1,1)同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','06'), password, '李"同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','07'), password, '王,同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','08'), password, '赵 同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','09'), password, '钱同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT CONCAT('$script:prefix','10'), password, '孙同学', 'STUDENT', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='student01';
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 10 MINUTE),95,95,5,0,0,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','01');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 11 MINUTE),85,85,4,1,0,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','02');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 12 MINUTE),75,75,3,2,0,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','03');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 13 MINUTE),65,65,3,1,1,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','04');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 14 MINUTE),55,55,2,3,0,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','05');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 15 MINUTE),90,90,4,0,1,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','06');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 16 MINUTE),80,80,4,1,0,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','07');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'TIMEOUT_SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 17 MINUTE),70,70,3,2,0,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','08');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'IN_PROGRESS',DATE_SUB(NOW(),INTERVAL 20 MINUTE),DATE_ADD(NOW(),INTERVAL 40 MINUTE),NULL,0,0,0,0,5,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','09');
INSERT INTO exam_record (exam_id,student_id,paper_id,paper_snapshot,status,start_time,deadline,submit_time,objective_score,total_score,correct_count,wrong_count,unanswered_count,question_count,created_at,updated_at,deleted)
SELECT $script:examId,u.id,e.paper_id,e.paper_snapshot,'SUBMITTED',DATE_SUB(NOW(),INTERVAL 55 MINUTE),DATE_ADD(NOW(),INTERVAL 5 MINUTE),DATE_SUB(NOW(),INTERVAL 18 MINUTE),60,60,3,2,0,5,NOW(),NOW(),0 FROM sys_user u JOIN exam e ON e.id=$script:examId WHERE u.username=CONCAT('$script:prefix','10');
INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted)
SELECT '$script:teacher2', password, '导出测试教师B', 'TEACHER', 1, NOW(), NOW(), 0 FROM sys_user WHERE username='teacher01';
"@
Invoke-MySql -Sql $seedSql | Out-Null

$dbCount = Invoke-MySql -Sql "SELECT COUNT(*), SUM(status='IN_PROGRESS'), SUM(status='TIMEOUT_SUBMITTED') FROM exam_record WHERE exam_id=$script:examId;"
$dbCountText = (($dbCount -join ' ') -replace '\s+', '|')
Assert-Equal -Name '数据库：考试记录 12 条，进行中 1 条，超时 1 条' -Expected '12|1|1' -Actual $dbCountText

$exportFile = Join-Path $evidenceDir 'day3c-export.csv'
$exportResponse = Download-Csv -Token $teacherToken -Path "/api/exams/$script:examId/records/export" -OutputFile $exportFile
$export = Read-CsvEvidence -Path $exportFile
$contentType = [string]($exportResponse.Headers['Content-Type'] | Select-Object -First 1)
$downloadName = Get-DownloadName -Response $exportResponse
Assert-Equal -Name '导出：HTTP 200' -Expected 200 -Actual ([int]$exportResponse.StatusCode)
Assert-True -Name '导出：Content-Type 为 text/csv' -Condition ($contentType -like 'text/csv*') -Detail $contentType
Assert-True -Name '导出：UTF-8 BOM 存在' -Condition ($export.Bytes.Length -ge 3 -and $export.Bytes[0] -eq 0xEF -and $export.Bytes[1] -eq 0xBB -and $export.Bytes[2] -eq 0xBF) -Detail "bytes=$($export.Bytes[0]),$($export.Bytes[1]),$($export.Bytes[2])"
Assert-Equal -Name '导出：数据行 12 条（超过默认单页 10 条）' -Expected 12 -Actual @($export.Rows).Count
Assert-Equal -Name '导出：表头字段顺序' -Expected '考试名称,学生姓名,学生成绩,试卷总分,正确题数,错误题数,未答题数,考试状态,开始时间,交卷时间' -Actual (@($export.Rows[0].PSObject.Properties.Name) -join ',')
Assert-True -Name '导出：中文文件名存在' -Condition ($downloadName -like '考试成绩_*DAY3-C*.csv') -Detail $downloadName
Assert-True -Name '导出：文件名无非法字符' -Condition ($downloadName -notmatch '[<>:"/\\|?*]') -Detail $downloadName
Assert-True -Name '导出：CRLF 行尾' -Condition (($export.Text -split "`r`n").Count -ge 13) -Detail "crlfLines=$((($export.Text -split "`r`n").Count))"
Assert-True -Name '导出：不包含答案/解析/逐题作答字段' -Condition ($export.Text -notmatch '标准答案|解析|学生答案|correctAnswer|analysis|paperSnapshot|studentAnswer') -Detail '字段扫描 0 命中'

$byName = @{}
foreach ($row in @($export.Rows)) { $byName[$row.学生姓名] = $row }
Assert-Equal -Name 'CSV：student01 正常交卷 100 分' -Expected '100|已交卷' -Actual "$($byName['李同学'].学生成绩)|$($byName['李同学'].考试状态)"
Assert-Equal -Name 'CSV：student02 正常交卷 60 分' -Expected '60|已交卷' -Actual "$($byName['王同学'].学生成绩)|$($byName['王同学'].考试状态)"
Assert-Equal -Name 'CSV：超时交卷 70 分状态正确' -Expected '70|超时交卷' -Actual "$($byName['赵 同学'].学生成绩)|$($byName['赵 同学'].考试状态)"
Assert-Equal -Name 'CSV：进行中成绩为空，状态正确' -Expected '|进行中' -Actual "$($byName['钱同学'].学生成绩)|$($byName['钱同学'].考试状态)"
$formulaRow = @($export.Rows | Where-Object { $_.学生姓名 -like "*SUM(1,1)*" }) | Select-Object -First 1
Assert-Equal -Name 'CSV：公式注入姓名被前置单引号' -Expected "'=SUM(1,1)同学" -Actual $formulaRow.学生姓名
Assert-Equal -Name 'CSV：逗号姓名正确回读' -Expected '王,同学' -Actual $byName['王,同学'].学生姓名
Assert-Equal -Name 'CSV：引号姓名正确回读' -Expected '李"同学' -Actual $byName['李"同学'].学生姓名
Assert-Equal -Name 'CSV：考试名称特殊字符正确回读' -Expected $examTitle -Actual $byName['李同学'].考试名称
Assert-Equal -Name 'CSV：试卷总分 100' -Expected '100' -Actual $byName['李同学'].试卷总分

$list = Call-Api -Method 'GET' -Path "/api/exams/$script:examId/records?page=1&size=100&sortBy=score&order=desc" -Token $teacherToken
$sortedFile = Join-Path $tempDir 'sorted.csv'
Download-Csv -Token $teacherToken -Path "/api/exams/$script:examId/records/export?sortBy=score&order=desc" -OutputFile $sortedFile | Out-Null
$sorted = Read-CsvEvidence -Path $sortedFile
$listNames = @($list.Body.data.records | ForEach-Object { $_.studentName }) -join '|'
$csvNames = @($sorted.Rows | ForEach-Object { ([string]$_.学生姓名).TrimStart("'") }) -join '|'
Assert-Equal -Name '筛选/排序：CSV 顺序与成绩列表（score desc）一致' -Expected $listNames -Actual $csvNames
Remove-Item -LiteralPath $sortedFile -Force -ErrorAction SilentlyContinue

$filtered = Test-ExportRows -Prefix '筛选：姓名' -Token $teacherToken -Query "?keyword=$([uri]::EscapeDataString('导出甲'))" -ExpectedRows 1
Assert-Equal -Name '筛选：姓名命中导出甲' -Expected '导出甲' -Actual $filtered.Rows[0].学生姓名
$filtered = Test-ExportRows -Prefix '筛选：状态' -Token $teacherToken -Query '?status=TIMEOUT_SUBMITTED' -ExpectedRows 1
Assert-Equal -Name '筛选：超时交卷命中赵同学' -Expected '赵 同学' -Actual $filtered.Rows[0].学生姓名
$filtered = Test-ExportRows -Prefix '筛选：分数区间' -Token $teacherToken -Query '?minScore=80&maxScore=100' -ExpectedRows 5
Assert-Equal -Name '筛选：80-100 分数段人数' -Expected 5 -Actual @($filtered.Rows).Count

$emptyFile = Join-Path $tempDir 'empty.csv'
$emptyResponse = Download-Csv -Token $teacherToken -Path "/api/exams/$script:emptyExamId/records/export" -OutputFile $emptyFile
$empty = Read-CsvEvidence -Path $emptyFile
Assert-Equal -Name '空考试：HTTP 200' -Expected 200 -Actual ([int]$emptyResponse.StatusCode)
Assert-Equal -Name '空考试：仅表头 0 数据行' -Expected 0 -Actual @($empty.Rows).Count
Assert-True -Name '空考试：仍有 BOM 与表头' -Condition ($empty.Bytes.Length -gt 3 -and $empty.Text.StartsWith('考试名称,')) -Detail "bytes=$($empty.Bytes.Length)"

$noToken = Call-Api -Method 'GET' -Path "/api/exams/$script:examId/records/export"
Assert-Equal -Name '权限：未登录 401' -Expected 401 -Actual $noToken.Status
$studentAccess = Call-Api -Method 'GET' -Path "/api/exams/$script:examId/records/export" -Token $student1Token
Assert-Equal -Name '权限：学生角色 403' -Expected 403 -Actual $studentAccess.Status
$teacher2Token = Login -Username $script:teacher2 -Password $env:DEMO_TEACHER_PASSWORD
$otherExam = Call-Api -Method 'GET' -Path "/api/exams/$script:examId/records/export" -Token $teacher2Token
Assert-Equal -Name '权限：其他教师访问 404（修改 examId 无法越权）' -Expected 404 -Actual $otherExam.Status
$missingExam = Call-Api -Method 'GET' -Path '/api/exams/999999999/records/export' -Token $teacherToken
Assert-Equal -Name '权限：不存在的考试 404' -Expected 404 -Actual $missingExam.Status
$badMin = Call-Api -Method 'GET' -Path "/api/exams/$script:examId/records/export?minScore=-1" -Token $teacherToken
Assert-Equal -Name '校验：负分区间 400' -Expected 400 -Actual $badMin.Status
$badSort = Call-Api -Method 'GET' -Path "/api/exams/$script:examId/records/export?sortBy=evil" -Token $teacherToken
Assert-Equal -Name '校验：非法排序 400' -Expected 400 -Actual $badSort.Status

$cleanupSql = @"
DELETE ar FROM answer_record ar JOIN exam_record er ON ar.exam_record_id=er.id WHERE er.exam_id IN ($script:examId,$script:emptyExamId);
DELETE FROM exam_record WHERE exam_id IN ($script:examId,$script:emptyExamId);
DELETE FROM exam WHERE id IN ($script:examId,$script:emptyExamId);
DELETE FROM sys_user WHERE username LIKE '$script:prefix%';
"@
try {
    Invoke-MySql -Sql $cleanupSql | Out-Null
    Add-Result -Name '数据清理：测试考试、记录与临时账号已删除' -Pass $true -Detail "exam=$script:examId,$script:emptyExamId"
} catch {
    Add-Result -Name '数据清理：测试考试、记录与临时账号已删除' -Pass $false -Detail $_.Exception.Message
}

$passedCount = 0
$failedCount = 0
foreach ($result in $script:results) {
    if ($result.pass) { $passedCount++ } else { $failedCount++ }
}

$evidence = [pscustomobject]@{
    generatedAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    fixtures = [pscustomobject]@{
        examId = $script:examId
        emptyExamId = $script:emptyExamId
        uiExamId = 25
        examTitle = $examTitle
        testUserPrefix = $script:prefix
    }
    http = [pscustomobject]@{
        status = [int]$exportResponse.StatusCode
        contentType = $contentType
        contentDisposition = [string]($exportResponse.Headers['Content-Disposition'] | Select-Object -First 1)
        downloadName = $downloadName
        csvBytes = $export.Bytes.Length
        csvRows = @($export.Rows).Count
        csvPath = 'docs/evidence/day3c-export.csv'
    }
    database = [pscustomobject]@{ records = 12; inProgress = 1; timeout = 1 }
    results = $script:results
    passed = $passedCount
    total = $script:results.Count
}
$evidencePath = Join-Path $evidenceDir 'day3c-http.json'
$evidence | ConvertTo-Json -Depth 6 | Set-Content -Path $evidencePath -Encoding UTF8
Write-Output ("=== Day 3-C 验收完成：{0}/{1} PASS ===" -f $evidence.passed, $evidence.total)
Write-Output "证据：$evidencePath"

if ($failedCount -gt 0) {
    exit 1
}
