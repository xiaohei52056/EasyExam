# Day 3-F 数据库一致性检查
# 用法：pwsh -NoProfile -File .\scripts\verify-day3f-db.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$envFile = Join-Path $PSScriptRoot '.env.local'
Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') { [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process') }
}
$mysql = 'D:\mysql-8.0.39\bin\mysql.exe'
$checks = New-Object System.Collections.Generic.List[object]
function Add-Check([string]$name, [bool]$passed, [string]$evidence) {
    $checks.Add([pscustomobject]@{ name = $name; passed = $passed; evidence = $evidence })
    Write-Output ("[{0}] {1} | {2}" -f $(if ($passed) { 'PASS' } else { 'FAIL' }), $name, $evidence)
}
function Sql([string]$sql) {
    $env:MYSQL_PWD = $env:DB_PASSWORD
    $out = & $mysql --host=$env:DB_HOST --port=$env:DB_PORT --user=$env:DB_USERNAME --database=$env:DB_NAME --default-character-set=utf8mb4 --batch --raw --skip-column-names -e $sql
    if ($LASTEXITCODE -ne 0) { throw "MySQL 失败: $sql" }
    return (($out -join "`n").Trim())
}

$totals = Sql "SELECT (SELECT COUNT(*) FROM exam WHERE deleted=0), (SELECT COUNT(*) FROM exam_record WHERE deleted=0), (SELECT COUNT(*) FROM answer_record), (SELECT COUNT(*) FROM sys_user WHERE deleted=0);"
$status = Sql "SELECT status,COUNT(*) FROM exam_record WHERE deleted=0 GROUP BY status ORDER BY status;"
Add-Check '基础表数量可读取' ($totals -match '^\d+\t\d+\t\d+\t\d+$') "totals=$totals"
Add-Check '考试记录状态分布' ($status -match 'SUBMITTED') "status=$($status -replace "`n",'|')"

$orphan = Sql "SELECT COUNT(*) FROM answer_record a LEFT JOIN exam_record r ON r.id=a.exam_record_id WHERE r.id IS NULL;"
Add-Check '答题记录不存在孤立外键' ($orphan -eq '0') "orphan=$orphan"
$duplicate = Sql "SELECT COUNT(*) FROM (SELECT exam_id,student_id FROM exam_record WHERE deleted=0 GROUP BY exam_id,student_id HAVING COUNT(*)>1) x;"
Add-Check '同一考试同一学生只有一份答卷' ($duplicate -eq '0') "duplicates=$duplicate"
$invalidSnapshot = Sql "SELECT COUNT(*) FROM exam_record WHERE deleted=0 AND (paper_snapshot IS NULL OR JSON_VALID(paper_snapshot)=0 OR JSON_LENGTH(paper_snapshot)<>question_count);"
Add-Check '考试记录快照有效且题数一致' ($invalidSnapshot -eq '0') "invalid=$invalidSnapshot"
$invalidStudent = Sql "SELECT COUNT(*) FROM exam_record r LEFT JOIN sys_user u ON u.id=r.student_id WHERE r.deleted=0 AND (u.id IS NULL OR u.role<>'STUDENT');"
Add-Check '考试记录学生归属有效' ($invalidStudent -eq '0') "invalid=$invalidStudent"
$invalidPublisher = Sql "SELECT COUNT(*) FROM exam e LEFT JOIN sys_user u ON u.id=e.publisher_id WHERE e.deleted=0 AND (u.id IS NULL OR u.role<>'TEACHER');"
Add-Check '考试发布教师归属有效' ($invalidPublisher -eq '0') "invalid=$invalidPublisher"
$publishedNoSnapshot = Sql "SELECT COUNT(*) FROM exam WHERE deleted=0 AND status='PUBLISHED' AND paper_snapshot IS NULL;"
Add-Check '已发布考试均有试卷快照' ($publishedNoSnapshot -eq '0') "missing=$publishedNoSnapshot"
$submittedNoTime = Sql "SELECT COUNT(*) FROM exam_record WHERE deleted=0 AND status IN ('SUBMITTED','TIMEOUT_SUBMITTED') AND submit_time IS NULL;"
Add-Check '已交卷记录均有交卷时间' ($submittedNoTime -eq '0') "missing=$submittedNoTime"
$duplicateAnswers = Sql "SELECT COUNT(*) FROM (SELECT exam_record_id,question_id FROM answer_record GROUP BY exam_record_id,question_id HAVING COUNT(*)>1) x;"
Add-Check '同一答卷同一题只有一条答题记录' ($duplicateAnswers -eq '0') "duplicates=$duplicateAnswers"

$scoreMismatch = Sql @"
SELECT COUNT(*) FROM exam_record r
LEFT JOIN (
  SELECT exam_record_id, COUNT(*) cnt, SUM(score) score_sum,
         SUM(is_correct=1) correct_sum,
         SUM(is_correct=0 AND answer IS NOT NULL AND TRIM(answer)<>'') wrong_sum
  FROM answer_record GROUP BY exam_record_id
) a ON a.exam_record_id=r.id
WHERE r.deleted=0 AND r.status IN ('SUBMITTED','TIMEOUT_SUBMITTED')
  AND (COALESCE(a.score_sum,0)<>r.total_score
       OR COALESCE(a.correct_sum,0)<>r.correct_count
       OR COALESCE(a.wrong_sum,0)<>r.wrong_count
       OR r.question_count<>r.correct_count+r.wrong_count+r.unanswered_count);
"@
Add-Check '已交卷记录逐题得分/题数汇总一致' ($scoreMismatch -eq '0') "mismatch=$scoreMismatch"

$answerScoreSum = Sql "SELECT COALESCE(SUM(score),0) FROM answer_record a JOIN exam_record r ON r.id=a.exam_record_id WHERE r.deleted=0 AND r.status IN ('SUBMITTED','TIMEOUT_SUBMITTED');"
$recordScoreSum = Sql "SELECT COALESCE(SUM(total_score),0) FROM exam_record WHERE deleted=0 AND status IN ('SUBMITTED','TIMEOUT_SUBMITTED');"
Add-Check '答题得分总和等于成绩总和' ($answerScoreSum -eq $recordScoreSum) "answers=$answerScoreSum records=$recordScoreSum"

$checks | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $root 'docs\evidence\day3f-db.json') -Encoding UTF8
$passed = @($checks | Where-Object { $_.passed }).Count
Write-Output ''
Write-Output ("TOTAL {0} / PASS {1} / FAIL {2}" -f $checks.Count, $passed, ($checks.Count - $passed))
if ($passed -ne $checks.Count) { exit 1 }
