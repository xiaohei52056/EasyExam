# A2-PRE-2 数据库迁移报告（07 人工阅卷审计表）

## 1. 迁移决策（来自审计）

- 审计结论：05 迁移已包含 `exam_record.grading_status/release_status/released_at/released_by/subjective_score` 与 `answer_record.grading_status/graded_by/graded_at/grader_comment`；06 迁移已包含 `file_object` / `answer_attachment`。**唯一缺少的是评分审计表**。
- 因此仅新增第 07 号迁移，不修改 01–06 已验收迁移，不改写任何历史考试/答题数据；不增加冗余状态字段。
- 审计报告：`docs/v1.1/a2-pre-2/A2_PRE_2_PRE_IMPLEMENTATION_AUDIT.md`。

## 2. 新增脚本

### 2.1 正向迁移：`database/07_v11_manual_grading_audit.sql`

- 仅 `CREATE TABLE IF NOT EXISTS grading_audit`，自带 `USE easyexam;`。
- 字段：

| 字段 | 类型 | 约束/说明 |
| --- | --- | --- |
| `id` | BIGINT AUTO_INCREMENT | 主键 |
| `exam_record_id` | BIGINT NOT NULL | 考试记录 ID，外键 → `exam_record.id` |
| `question_id` | BIGINT NOT NULL | 快照题目 ID，外键 → `question.id` |
| `operator_id` | BIGINT NOT NULL | 评分教师 ID，外键 → `sys_user.id` |
| `old_score` | DECIMAL(6,2) NULL | 修改前分数；首次评分为 NULL |
| `new_score` | DECIMAL(6,2) NOT NULL | 本次评分后分数 |
| `comment_changed` | TINYINT(1) NOT NULL DEFAULT 0 | 评语是否变化 |
| `comment_summary` | VARCHAR(200) NULL | 评语单行摘要（最长 200 字符） |
| `created_at` | DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP | 操作时间 |

- 索引与外键：
  - 主键 `id`
  - `idx_grading_audit_record (exam_record_id, question_id, id)`
  - `idx_grading_audit_operator (operator_id, created_at)`
  - `fk_grading_audit_record`、`fk_grading_audit_question`、`fk_grading_audit_operator`（MySQL 为外键列自动建立必要索引）
- 可重复执行：`IF NOT EXISTS`。

### 2.2 回滚脚本：`database/07_v11_rollback.sql`

- 仅执行 `DROP TABLE IF EXISTS grading_audit`，不改动 01–06 建立的表或任何既有业务表。
- 文档明确：回滚会删除评分审计记录，执行前必须先备份。

## 3. 01–06 迁移未改动证明

- `git diff --name-only 07d53ee5461faee6854b06fed73c390e78239f51 -- database/01_schema.sql database/02_seed.sql database/03_day1_migration.sql database/04_day2_migration.sql database/05_v11_question_types_and_grading.sql database/06_v11_file_storage.sql database/05_v11_rollback.sql database/06_v11_rollback.sql` 输出为空。
- 基线 SHA-256（最终仍一致）：

| 文件 | SHA-256 |
| --- | --- |
| `01_schema.sql` | `0F34B207ED64DA7C9888A977F10AB2A664E3E6AC8FADA7C2A3FDE840DA7A2E4D` |
| `02_seed.sql` | `6BB3A16D44818ED12A55416DEBBAE627C94BDEB08EC02986F114558DD6872950` |
| `03_day1_migration.sql` | `36C33625B7918193D793211F01AEE53295215CA3D712C57B57176702EF61CA32` |
| `04_day2_migration.sql` | `AFD45794B13D13FBCFF7E921FE6506762EC8D307202547983C64843F9CB96617` |
| `05_v11_question_types_and_grading.sql` | `582564619FDD6D3347BF3F2097919F280BCC58E345C1DBE28394F71400A4C36C` |
| `06_v11_file_storage.sql` | `0F89017B9A0DA1C9E4B85ADA1DA99C30410C787B3DBE078486E2E18AE5D0C4B6` |

## 4. 备份

- 迁移前开发库备份：`D:\EasyExamBackups\easyexam-before-a2pre2-07.sql`（487,412 bytes，仓库外）。
- 回滚验证前完整备份：`D:\EasyExamBackups\easyexam-before-07-rollback-test.sql`（624,830 bytes，仓库外）。
- 回滚验证前评分审计数据备份：`D:\EasyExamBackups\grading_audit-data.sql`（4,990 bytes，仓库外）。

## 5. 开发库迁移与重复执行

1. 备份后执行 `07_v11_manual_grading_audit.sql` 两次，均成功；表存在、索引/外键正确，无数据改写。
2. 回滚与再应用验证（证据：`docs/evidence/v11-a2-pre-2/migration-rollback-test.log`）：

| 步骤 | 结果 |
| --- | --- |
| 回滚前 | `exam_record=85`、`answer_record=425`、`grading_audit=46`；旧记录 id=1：`SUBMITTED / AUTO_COMPLETED / PUBLISHED / 80.00 / released_at=2026-12-11 16:18:03` |
| 执行 `07_v11_rollback.sql` | `grading_audit` 表不存在（0）；`exam_record=85`、`answer_record=425` 不变；旧记录 id=1 逐字段一致 |
| 重新执行 `07_v11_manual_grading_audit.sql` | 表存在，审计 0 行，业务表 85/425 不变；外键 3 个、索引 4 个 |
| 再次执行 07 | 幂等成功，表仍存在、审计 0 行、业务表不变 |
| 恢复回滚前审计数据（仅 `grading_audit` INSERT） | 审计行 46、max_id=46、业务表 85/425 不变、旧记录逐字段一致 |
| 回滚恢复后再次跑最终真实 HTTP | 79/79 PASS，新增 13 条审计（id 47–59），最终 `grading_audit=59`、`exam_record=90`、`answer_record=451` |

## 6. 旧 V1.0 数据兼容

- 迁移不改写任何既有行；回滚/重放期间 `exam_record=85`、`answer_record=425` 及 id=1 记录逐字段（状态/阅卷/发布/分数/发布时间）前后完全一致。
- 最终真实 HTTP 脚本再次验证 `id<=681` 的 V1.0 汇总（行数/总分和/已发布数）与测试前完全一致，且学生读取 id=1 的 result/review 仍成功。
- 新测试数据均使用新分配的高位主键（题 257–262、卷 195–196、考试 299–300、记录 700–704、克隆账号）与独立克隆账号，不删除、不重写历史数据。

## 7. 最终状态

- 开发库 `easyexam` 已应用 07，`grading_audit` 表存在，最终 59 条测试审计记录（全部来自本轮 A2-PRE-2 测试运行）。
- `database/07_v11_manual_grading_audit.sql`、`database/07_v11_rollback.sql` 已随仓库交付。
- 迁移/回滚/重复执行/历史数据兼容：**PASS**。