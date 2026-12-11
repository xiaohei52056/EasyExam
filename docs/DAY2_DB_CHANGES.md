# 考易通 EasyExam - Day 2 数据库变更记录

## 1. 变更文件

`database/04_day2_migration.sql`

已实际执行到本机 `easyexam` 数据库（MySQL 8.0.39），使用专用账号 `easyexam_dev`。未修改 root 密码、端口、bind-address 或其他数据库。

## 2. 变更内容

```sql
ALTER TABLE exam_record
  ADD COLUMN wrong_count INT NOT NULL DEFAULT 0 AFTER correct_count,
  ADD COLUMN unanswered_count INT NOT NULL DEFAULT 0 AFTER wrong_count;
```

脚本使用 `information_schema.columns` 判断列是否已存在，可重复执行。对已有的 `SUBMITTED` / `TIMEOUT_SUBMITTED` 记录回填：

- `wrong_count`：已答题中 `is_correct=0` 的数量
- `unanswered_count`：`answer_record.answer` 为空或不存在记录的数量

`database/01_schema.sql` 已同步增加这两列，保证全新初始化与迁移后的结构一致。

## 3. 相关既有结构

| 表 | 关键约束/字段 | 用途 |
|---|---|---|
| `exam` | `paper_snapshot JSON` | 发布时冻结试卷，防止题库修改影响已发布考试 |
| `exam_record` | `uk_exam_record_student(exam_id, student_id)` | 同一学生同一考试只有一份有效答卷 |
| `exam_record` | `paper_snapshot JSON` | 开始考试时复制快照，阅卷依据 |
| `exam_record` | `deadline` | 服务端截止时间 |
| `exam_record` | `wrong_count` / `unanswered_count` | Day 2 新增统计 |
| `answer_record` | `uk_answer_record(exam_record_id, question_id)` | 一题一条答案，防止重复 |

## 4. 验证结果

`SHOW COLUMNS FROM exam_record` 已确认：

- `wrong_count` 存在
- `unanswered_count` 存在

数据库证据：`docs/evidence/day2-db-evidence.md`

当前真实记录：

| record | exam | student | status | total | correct | wrong | unanswered | question_count |
|---|---:|---:|---|---:|---:|---:|---:|---:|
| 1 | 1 | 2 | SUBMITTED | 80 | 4 | 1 | 0 | 5 |
| 2 | 2 | 2 | SUBMITTED | 45 | 4 | 0 | 0 | 4 |
| 3 | 4 | 3 | SUBMITTED | 12 | 1 | 1 | 2 | 4 |
| 4 | 6 | 2 | TIMEOUT_SUBMITTED | 12 | 1 | 2 | 1 | 4 |
| 5 | 8 | 3 | SUBMITTED | 12 | 1 | 1 | 2 | 4 |
| 6 | 10 | 2 | TIMEOUT_SUBMITTED | 12 | 1 | 2 | 1 | 4 |

## 5. 演示数据补充

`database/02_seed.sql` 增加 `student02`（id=3，王同学，STUDENT），密码哈希与 `student01` 相同，仅用于本地跨学生越权测试。真实密码仍只保存在 `scripts/.env.local`，不写入 Git。

## 6. 回滚说明

本项目为本地演示环境，未执行破坏性回滚。若需回退：

```sql
ALTER TABLE exam_record DROP COLUMN unanswered_count;
ALTER TABLE exam_record DROP COLUMN wrong_count;
```

回退会丢失 Day 2 统计字段；不建议在已有真实答卷上执行。`exam_record`、`answer_record` 不提供物理删除接口。
