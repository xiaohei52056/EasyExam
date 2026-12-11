# Day 2 数据库验证证据

采集时间：2026-12-11 18:27:05

说明：使用项目专用账号 `easyexam_dev` 查询 `easyexam`，未输出密码。

```text
item	id	exam_id	student_id	paper_id	status	start_time	deadline	submit_time	total_score	correct_count	wrong_count	unanswered_count	question_count	snapshot_items
exam_record	1	1	2	1	SUBMITTED	2026-12-11 15:08:03	2026-12-11 16:08:03	2026-12-11 16:18:03	80.00	4	1	0	5	5
exam_record	2	2	2	2	SUBMITTED	2026-12-11 18:20:20	2026-12-11 19:20:20	2026-12-11 18:20:35	45.00	4	0	0	4	4
exam_record	3	4	3	2	SUBMITTED	2026-12-11 18:21:12	2026-12-11 19:21:12	2026-12-11 18:21:12	12.00	1	1	2	4	4
exam_record	4	6	2	2	TIMEOUT_SUBMITTED	2026-12-11 18:21:52	2026-12-11 18:20:52	2026-12-11 18:21:52	12.00	1	2	1	4	4
exam_record	5	8	3	2	SUBMITTED	2026-12-11 18:26:50	2026-12-11 19:26:50	2026-12-11 18:26:50	12.00	1	1	2	4	4
exam_record	6	10	2	2	TIMEOUT_SUBMITTED	2026-12-11 18:26:58	2026-12-11 18:25:58	2026-12-11 18:26:59	12.00	1	2	1	4	4
item	exam_record_id	question_id	question_type	answer	is_correct	score	question_score
answer_record	1	1	SINGLE	B	1	20.00	20.00
answer_record	1	2	SINGLE	A	1	20.00	20.00
answer_record	1	3	MULTIPLE	A,B,D	1	20.00	20.00
answer_record	1	4	JUDGE	T	0	0.00	20.00
answer_record	1	5	SINGLE	C	1	20.00	20.00
answer_record	2	6	SINGLE	B	1	12.00	12.00
answer_record	2	7	MULTIPLE	A,C	1	18.00	18.00
answer_record	2	8	JUDGE	T	1	5.00	5.00
answer_record	2	10	SINGLE	B	1	10.00	10.00
answer_record	3	6	SINGLE	B	1	12.00	12.00
answer_record	3	7	MULTIPLE		0	0.00	18.00
answer_record	3	8	JUDGE		0	0.00	5.00
answer_record	3	10	SINGLE	A	0	0.00	10.00
answer_record	4	6	SINGLE	B	1	12.00	12.00
answer_record	4	7	MULTIPLE	A	0	0.00	18.00
answer_record	4	8	JUDGE	F	0	0.00	5.00
answer_record	4	10	SINGLE		0	0.00	10.00
answer_record	5	6	SINGLE	B	1	12.00	12.00
answer_record	5	7	MULTIPLE		0	0.00	18.00
answer_record	5	8	JUDGE		0	0.00	5.00
answer_record	5	10	SINGLE	A	0	0.00	10.00
answer_record	6	6	SINGLE	B	1	12.00	12.00
answer_record	6	7	MULTIPLE	A	0	0.00	18.00
answer_record	6	8	JUDGE	F	0	0.00	5.00
answer_record	6	10	SINGLE		0	0.00	10.00
item	id	title	paper_id	status	snapshot_items
exam	2	DAY1-E 核心闭环考试	2	PUBLISHED	4
exam	4	DAY2 安全隔离验收考试 182111	2	PUBLISHED	4
exam	5	DAY2 未开始验收 182152	2	PUBLISHED	4
exam	6	DAY2 超时验收 182152	2	PUBLISHED	4
exam	7	DAY2 已结束验收 182152	2	PUBLISHED	4
```
