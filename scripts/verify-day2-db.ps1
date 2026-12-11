# Day 2 数据库证据
param([string]$Root = 'D:\vibe coding\EasyExam')

$ErrorActionPreference = 'Stop'
$envMap = @{}
Get-Content (Join-Path $Root 'scripts\.env.local') -Encoding UTF8 | ForEach-Object {
    if ($_ -match '^\s*([^#][^=]*)=(.*)$') { $envMap[$matches[1].Trim()] = $matches[2].Trim() }
}
$mysql = (Get-Command mysql -ErrorAction SilentlyContinue).Source
if (-not $mysql) { throw '未找到 mysql 客户端' }

$sql = @"
SELECT 'exam_record' AS item, id, exam_id, student_id, paper_id, status,
       start_time, deadline, submit_time, total_score, correct_count, wrong_count,
       unanswered_count, question_count, JSON_LENGTH(paper_snapshot) AS snapshot_items
FROM exam_record ORDER BY id;
SELECT 'answer_record' AS item, exam_record_id, question_id, question_type, answer,
       is_correct, score, question_score
FROM answer_record ORDER BY exam_record_id, question_id;
SELECT 'exam' AS item, id, title, paper_id, status, JSON_LENGTH(paper_snapshot) AS snapshot_items
FROM exam WHERE id IN (2, 4, 5, 6, 7) ORDER BY id;
"@

$oldPwd = $env:MYSQL_PWD
$env:MYSQL_PWD = $envMap['DB_PASSWORD']
try {
    $dbOut = & $mysql --host=$($envMap['DB_HOST']) --port=$($envMap['DB_PORT']) --user=$($envMap['DB_USERNAME']) --database=$($envMap['DB_NAME']) --batch --raw --default-character-set=utf8mb4 -e $sql 2>&1
    if ($LASTEXITCODE -ne 0) { throw ($dbOut -join "`n") }
} finally {
    $env:MYSQL_PWD = $oldPwd
}

$lines = @()
$lines += '# Day 2 数据库验证证据'
$lines += ''
$lines += "采集时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
$lines += ''
$lines += '说明：使用项目专用账号 `easyexam_dev` 查询 `easyexam`，未输出密码。'
$lines += ''
$lines += '```text'
$lines += $dbOut
$lines += '```'
$lines | Set-Content -Path (Join-Path $Root 'docs\evidence\day2-db-evidence.md') -Encoding UTF8
$dbOut
