# Day 1 数据库验证证据

采集时间：2026-12-11 18:06:25

说明：使用项目专用账号 `easyexam_dev` 查询 `easyexam`，未输出密码。

```text
item	id	code	name	status	teacher_id
subject	1	VUE-MP-001	Vue 与微信小程序开发	1	1
subject	3	DAY1-CORE-001	Day1 核心闭环课程（已编辑）	1	1
item	id	subject_id	type	difficulty	default_score	status	deleted
question	6	3	SINGLE	2	6.00	1	0
question	7	3	MULTIPLE	3	8.00	1	0
question	8	3	JUDGE	1	4.00	0	0
question	9	3	SINGLE	1	1.00	1	1
question	10	3	SINGLE	3	7.00	1	0
item	id	title	total_score	question_count	duration_minutes	status	deleted
paper	1	Vue 与小程序期末考试卷（演示）	100.00	5	60	PUBLISHED	0
paper	2	DAY1-D 核心闭环试卷（已更新）	45.00	4	90	PUBLISHED	0
paper	3	DAY1-D 临时删除试卷	10.00	1	30	DRAFT	1
paper	4	DAY1-D UI 组卷验收	24.00	3	60	DRAFT	1
item	paper_id	question_id	score	sort_order
paper_question	2	6	12.00	1
paper_question	2	7	18.00	2
paper_question	2	8	5.00	3
paper_question	2	10	10.00	4
item	id	title	paper_id	status	snapshot_items	published_at
exam	1	2026 秋季期末考试（演示）	1	PUBLISHED	5	2026-12-09 17:08:03
exam	2	DAY1-E 核心闭环考试	2	PUBLISHED	4	2026-12-11 18:00:56
exam	3	DAY1-E UI 发布验收	2	CLOSED	4	2026-12-11 18:02:11
item	id	question_ids	answers	scores
exam2_snapshot	2	[6, 7, 8, 10]	["B", "A,C", "T", "B"]	[12.0, 18.0, 5.0, 10.0]
item	id	username	role	status
user	1	teacher01	TEACHER	1
user	2	student01	STUDENT	1
```
