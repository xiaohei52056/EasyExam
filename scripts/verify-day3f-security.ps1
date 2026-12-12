# Day 3-F 安全边界最终复核（真实 HTTP + MySQL）
# 用法：pwsh -NoProfile -File .\scripts\verify-day3f-security.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $PSScriptRoot '.env.local'
Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') { [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process') }
}
$base = 'http://127.0.0.1:8080'
$mysql = 'D:\mysql-8.0.39\bin\mysql.exe'
$stamp = (Get-Date).ToString('HHmmss')
$teacher2 = "d3fsec${stamp}t2"
$newExamId = $null
$checks = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$name, [bool]$passed, [string]$evidence) {
    $checks.Add([pscustomobject]@{ name = $name; passed = $passed; evidence = $evidence })
    Write-Output ("[{0}] {1} | {2}" -f $(if ($passed) { 'PASS' } else { 'FAIL' }), $name, $evidence)
}
function Login([string]$u, [string]$p) {
    $b = @{ username = $u; password = $p } | ConvertTo-Json -Compress
    $r = Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($b))
    return $r.data.token
}
function Api([string]$method, [string]$path, [string]$token, $body = $null) {
    $headers = if ($token) { @{ Authorization = 'Bearer ' + $token } } else { @{} }
    $p = @{ Uri = "$base$path"; Method = $method; Headers = $headers; SkipHttpErrorCheck = $true; UseBasicParsing = $true; TimeoutSec = 20 }
    if ($null -ne $body) { $p.ContentType = 'application/json; charset=utf-8'; $p.Body = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 8 -Compress)) }
    $r = Invoke-WebRequest @p
    $clean = if ($r.Content) { $r.Content -replace "^\uFEFF", '' } else { '' }
    $json = if ($clean -match '^[\{\[]') { $clean | ConvertFrom-Json } else { $null }
    return [pscustomobject]@{ status = [int]$r.StatusCode; raw = $r.Content; json = $json }
}
function Sql([string]$sql) {
    $env:MYSQL_PWD = $env:DB_PASSWORD
    $out = & $mysql --host=$env:DB_HOST --port=$env:DB_PORT --user=$env:DB_USERNAME --database=$env:DB_NAME --default-character-set=utf8mb4 --batch --raw --skip-column-names -e $sql
    if ($LASTEXITCODE -ne 0) { throw "MySQL 失败: $sql" }
    return (($out -join "`n").Trim())
}
try {
    $teacher = Login $env:DEMO_TEACHER_USERNAME $env:DEMO_TEACHER_PASSWORD
    $student1 = Login $env:DEMO_STUDENT_USERNAME $env:DEMO_STUDENT_PASSWORD
    $student2 = Login 'student02' $env:DEMO_STUDENT_PASSWORD
    Sql "SET @pwd=(SELECT password FROM sys_user WHERE username='teacher01'); INSERT INTO sys_user (username,password,real_name,role,status,created_at,updated_at,deleted) VALUES ('$teacher2',@pwd,'越权教师','TEACHER',1,NOW(),NOW(),0);" | Out-Null
    $teacher2Token = Login $teacher2 $env:DEMO_TEACHER_PASSWORD

    $otherResult = Api 'GET' '/api/student/exam-records/27/result' $student1
    Add-Check '学生不能查看他人成绩' ($otherResult.status -eq 404) "HTTP $($otherResult.status)"
    $otherReview = Api 'GET' '/api/student/exam-records/27/review' $student1
    Add-Check '学生不能查看他人答题详情' ($otherReview.status -eq 404) "HTTP $($otherReview.status)"
    $otherReview2 = Api 'GET' '/api/student/exam-records/97/review' $student2
    Add-Check '修改 recordId 不能越权查看他人详情' ($otherReview2.status -eq 404) "HTTP $($otherReview2.status)"
    $injectResult = Api 'GET' '/api/student/exam-records/27/result?studentId=3' $student1
    Add-Check '学生成绩接口不信任前端 studentId' ($injectResult.status -eq 404) "HTTP $($injectResult.status)"
    $injectReview = Api 'GET' '/api/student/exam-records/124/review?studentId=3' $student1
    Add-Check '修改 studentId 仍不能读取他人未开放详情' ($injectReview.status -eq 404) "HTTP $($injectReview.status)"

    $history2 = Api 'GET' '/api/student/history?studentId=2' $student2
    $ids2 = @((Sql 'SELECT GROUP_CONCAT(id ORDER BY id) FROM exam_record WHERE student_id=3 AND deleted=0;') -split ',')
    $historyIds2 = @($history2.json.data.records | ForEach-Object { [string]$_.recordId })
    $allOwn2 = @($historyIds2 | Where-Object { $ids2 -notcontains $_ }).Count -eq 0
    Add-Check '学生历史接口不信任前端 studentId（student02）' ($history2.status -eq 200 -and $allOwn2 -and $historyIds2 -notcontains '97') "records=$($historyIds2.Count) foreign=$($historyIds2.Count - ($historyIds2 | Where-Object { $ids2 -contains $_ }).Count)"

    $history1 = Api 'GET' '/api/student/history?studentId=3' $student1
    $ids1 = @((Sql 'SELECT GROUP_CONCAT(id ORDER BY id) FROM exam_record WHERE student_id=2 AND deleted=0;') -split ',')
    $historyIds1 = @($history1.json.data.records | ForEach-Object { [string]$_.recordId })
    $allOwn1 = @($historyIds1 | Where-Object { $ids1 -notcontains $_ }).Count -eq 0
    Add-Check '学生历史接口不信任前端 studentId（student01）' ($history1.status -eq 200 -and $allOwn1 -and $historyIds1 -notcontains '27') "records=$($historyIds1.Count)"

    $created = Api 'POST' '/api/exams' $teacher @{ paperId = 2; title = "D3F 安全进行中 $stamp"; description = '安全边界'; startTime = (Get-Date).AddMinutes(-1).ToString('yyyy-MM-dd HH:mm:ss'); endTime = (Get-Date).AddHours(2).ToString('yyyy-MM-dd HH:mm:ss'); durationMinutes = 30 }
    $newExamId = $created.json.data.id
    Api 'POST' "/api/exams/$newExamId/publish" $teacher $null | Out-Null
    $start = Api 'POST' "/api/student/exams/$newExamId/start" $student2 @{}
    $inProgressId = $start.json.data.recordId
    $resume = Api 'GET' "/api/student/exam-records/$inProgressId" $student2
    Add-Check '进行中恢复答题不泄漏标准答案/解析' ($resume.status -eq 200 -and $resume.raw -notmatch 'correctAnswer|analysis|isCorrect|earnedScore') "HTTP $($resume.status)"
    $progressReview = Api 'GET' "/api/student/exam-records/$inProgressId/review" $student2
    Add-Check '进行中记录不能获取标准答案/详情' ($progressReview.status -eq 409 -and $progressReview.raw -notmatch 'correctAnswer|analysis|isCorrect|earnedScore') "HTTP $($progressReview.status) leak=$($progressReview.raw -match 'correctAnswer|analysis|isCorrect|earnedScore')"
    $progressResult = Api 'GET' "/api/student/exam-records/$inProgressId/result" $student2
    Add-Check '进行中成绩接口拒绝访问且不泄漏判题信息' ($progressResult.status -eq 409 -and $progressResult.raw -notmatch 'correctAnswer|analysis|isCorrect|earnedScore') "HTTP $($progressResult.status) leak=$($progressResult.raw -match 'correctAnswer|analysis|isCorrect|earnedScore')"
    $unreviewedReview = Api 'GET' '/api/student/exam-records/124/review' $student2
    Add-Check '已交卷未阅卷不能获取详情' ($unreviewedReview.status -eq 409 -and $unreviewedReview.raw -notmatch 'correctAnswer|analysis|isCorrect|earnedScore') "HTTP $($unreviewedReview.status)"

    $ownReview = Api 'GET' '/api/student/exam-records/27/review' $student2
    Add-Check '本人且成绩开放可查看详情' ($ownReview.status -eq 200 -and $ownReview.raw -match 'correctAnswer') "HTTP $($ownReview.status)"
    $anonymous = Api 'GET' '/api/student/exam-records/27/review' $null
    Add-Check '匿名访问详情 401' ($anonymous.status -eq 401) "HTTP $($anonymous.status)"
    $teacherReview = Api 'GET' '/api/student/exam-records/27/review' $teacher
    Add-Check '教师调用学生详情 403' ($teacherReview.status -eq 403) "HTTP $($teacherReview.status)"

    $teacherOtherRecords = Api 'GET' '/api/exams/25/records' $teacher2Token
    Add-Check '其他教师不能查看成绩列表' ($teacherOtherRecords.status -eq 404) "HTTP $($teacherOtherRecords.status)"
    $teacherOtherExport = Api 'GET' '/api/exams/25/records/export' $teacher2Token
    Add-Check '其他教师不能导出 CSV' ($teacherOtherExport.status -eq 404) "HTTP $($teacherOtherExport.status)"
    $teacherOtherStats = Api 'GET' '/api/exams/25/statistics' $teacher2Token
    Add-Check '其他教师不能查看统计' ($teacherOtherStats.status -eq 404) "HTTP $($teacherOtherStats.status)"
    $teacherOtherDetail = Api 'GET' '/api/exams/25/records/27' $teacher2Token
    Add-Check '其他教师不能查看单条成绩详情' ($teacherOtherDetail.status -eq 404) "HTTP $($teacherOtherDetail.status)"
    $ownRecords = Api 'GET' '/api/exams/25/records' $teacher
    Add-Check '考试所有者可查看成绩列表' ($ownRecords.status -eq 200 -and $ownRecords.raw -notmatch 'password|token|jwt|secret') "HTTP $($ownRecords.status)"
    $ownExport = Api 'GET' '/api/exams/25/records/export' $teacher
    Add-Check '考试所有者可导出 CSV' ($ownExport.status -eq 200) "HTTP $($ownExport.status)"
    $studentTeacher = Api 'GET' '/api/exams/25/records' $student1
    Add-Check '学生不能访问教师成绩接口' ($studentTeacher.status -eq 403) "HTTP $($studentTeacher.status)"

    $allRaw = @($ownReview.raw, $ownRecords.raw, $progressResult.raw, $history1.raw, $history2.raw) -join "`n"
    Add-Check '授权响应不泄漏密码/令牌/密钥' ($allRaw -notmatch 'password|token|jwt|secret|Authorization') '敏感字段扫描 0 命中'

    $passed = @($checks | Where-Object { $_.passed }).Count
    $evidence = [ordered]@{
        runAt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
        teacher2 = $teacher2
        newExamId = $newExamId
        checks = $checks
        passed = $passed
        total = $checks.Count
    }
    $evidence | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $root 'docs\evidence\day3f-security.json') -Encoding UTF8
}
finally {
    if ($newExamId) { Sql "DELETE FROM answer_record WHERE exam_record_id IN (SELECT id FROM exam_record WHERE exam_id=$newExamId); DELETE FROM exam_record WHERE exam_id=$newExamId; DELETE FROM exam WHERE id=$newExamId;" | Out-Null }
    Sql "DELETE FROM sys_user WHERE username='$teacher2';" | Out-Null
}
$passed = @($checks | Where-Object { $_.passed }).Count
Write-Output ''
Write-Output ("TOTAL {0} / PASS {1} / FAIL {2}" -f $checks.Count, $passed, ($checks.Count - $passed))
if ($passed -ne $checks.Count) { exit 1 }
