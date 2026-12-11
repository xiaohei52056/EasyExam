# Day 2-F-R1 真实 HTTP 回归证据

- 时间：2026-12-11 19:02:01
- 后端：http://127.0.0.1:8080
- 结果：17 PASS / 0 FAIL

| 检查项 | 结果 | 证据 |
|---|---|---|
| 后端健康检查 | PASS | HTTP 200 version=0.3.0-day2 |
| 学生01查询本人成绩 | PASS | HTTP 200 score=15 correct=2 wrong=2 unanswered=0 |
| 历史考试包含本次记录 | PASS | HTTP 200 total=5 |
| 重复交卷幂等且不改变成绩 | PASS | HTTP 200 score=15 submitTime=2026-12-11 18:59:43 |
| 交卷后禁止修改答案 | PASS | HTTP 409 message=本场考试已交卷，答案已锁定 |
| 已交卷考试不能重新开始 | PASS | HTTP 409 message=本场考试已交卷 |
| 学生02不能查看学生01成绩 | PASS | HTTP 404 message=考试记录不存在 |
| 学生02不能修改学生01答案 | PASS | HTTP 404 message=考试记录不存在 |
| 未登录不能访问学生接口 | PASS | HTTP 401 message=未登录或登录已过期 |
| 教师不能访问学生考试接口 | PASS | HTTP 403 message=无权限访问该资源 |
| 教师不能冒充学生开始考试 | PASS | HTTP 403 message=无权限访问该资源 |
| 不存在的考试不能被访问 | PASS | HTTP 404 message=考试不存在 |
| 学生答题响应不包含正确答案/解析/快照 | PASS | probeExam=6 record=10 forbidden=NONE |
| 答题响应扫描记录可正常交卷清理 | PASS | HTTP 200 score=0 |
| record 7 已落库且快照存在 | PASS | id	exam_id	student_id	status	total_score	objective_score	correct_count	wrong_count	unanswered_count	question_count	submit_time	has_snapshot / 7	8	2	SUBMITTED	15.00	15.00	2	2	0	4	2026-12-11 18:59:43	1 |
| record 7 答题记录落库 | PASS | answer_rows	saved_answers / 4	6:A \| 7:A,B,C \| 8:T \| 10:B |
| 同一学生同一考试只有一份记录 | PASS | records_for_student_exam / 1 |

## 禁止字段扫描

- 扫描考试：6
- 扫描记录：10
- 禁止字段：NONE

## 数据库证据

```text
id	exam_id	student_id	status	total_score	objective_score	correct_count	wrong_count	unanswered_count	question_count	submit_time	has_snapshot
7	8	2	SUBMITTED	15.00	15.00	2	2	0	4	2026-12-11 18:59:43	1
answer_rows	saved_answers
4	6:A | 7:A,B,C | 8:T | 10:B
records_for_student_exam
1
```

> 说明：扫描用记录在验证后已提交清理，不删除任何历史数据。
