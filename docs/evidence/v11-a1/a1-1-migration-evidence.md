# V1.1 A1-1 数据库迁移与回滚验证证据

记录日期：2026-12-16（Asia/Shanghai）
执行环境：Windows `DESKTOP-BPSN2MR`，MySQL 8.0.39，库 `easyexam`
脚本：`database/05_v11_question_types_and_grading.sql`、`database/05_v11_rollback.sql`
原始证据目录（仓库外）：`D:\vibe coding\EasyExam-backups\a1-1-verify\`
迁移前完整备份（仓库外）：`D:\vibe coding\EasyExam-backups\easyexam-pre-v11-a1-1-20261216-105914.sql`

> 本文只记录真实执行结果与校验值；备份文件、账号密码、数据 dump 正文未提交到仓库。

## 1. 迁移前基线与备份

- 备份时间：2026-12-16 10:59:14
- 备份大小：231,582 字节
- 备份 SHA-256：`23A1143BB4A856AE48B98103EED2B9760D8685F1B4DD58075A05C648B2ECD857`
- 备份校验：包含 9 个 `CREATE TABLE`、9 个 `INSERT INTO`
- 基线行数：

| 表 | 迁移前 | 迁移后（开发库只读复核） |
|---|---:|---:|
| sys_user | 3 | 3 |
| subject | 4 | 4 |
| question | 10 | 10 |
| paper | 4 | 4 |
| paper_question | 9 | 9 |
| exam | 44 | 44 |
| exam_record | 48 | 48 |
| answer_record | 220 | 220 |
| announcement | 1 | 1 |
| file_object | —（新表） | 0 |
| answer_attachment | —（新表） | 0 |

详细只读复核输出见 `docs/evidence/v11-a1/a1-1-dev-db-state.txt`。

## 2. 隔离副本验证（不触碰开发库）

隔离库：`easyexam_v11_a1_verify`（验证结束后已 `DROP DATABASE`）

1. 从备份 SQL 恢复到隔离库，确认恢复后为 9 张表、基线行数与上表一致。
2. 连续执行 `05_v11_question_types_and_grading.sql` 两次：两次退出码均为 0（第二次幂等，无重复列/索引报错）。
3. 迁移后结构检查：
   - 表数量：11（新增 `file_object`、`answer_attachment`）
   - 新增列：15
   - 新增索引：3（`idx_exam_record_grading`、`idx_exam_record_release`、`idx_answer_record_grading`）
   - 9 张既有表行数与基线一致
4. 回填检查：
   - `exam_record`：`SUBMITTED=36`、`TIMEOUT_SUBMITTED=10`，共 46 条已交卷记录均为 `grading_status=AUTO_COMPLETED`、`release_status=PUBLISHED`、`subjective_score=0.00`，且 `released_at=submit_time`（46/46 相等）
   - `exam_record`：`IN_PROGRESS=2`，为 `grading_status=NULL`、`release_status=NOT_READY`
   - `question`：10 条全部 `grading_mode=AUTO`
   - `answer_record`：220 条全部 `grading_status=AUTO_GRADED`
5. 幂等不覆盖新数据检查：在隔离库插入 1 条 `SHORT/MANUAL` 临时题目并写入 `answer_config`，再次执行 05 后配置保留且 `JSON_VALID(answer_config)=1`。
6. 回滚验证：连续执行 `05_v11_rollback.sql` 两次，两次退出码均为 0；回滚后恢复为 9 张表、新增列 0、新增索引 0、原 9 表行数与基线一致。
7. 回滚一致性：
   - 迁移前数据 dump SHA-256：`CE7E0640E580A7A0D4F7F8AB175390236EFAA0392DCEEB38C08FFC542ADA21EE`
   - 回滚后数据 dump SHA-256：`CE7E0640E580A7A0D4F7F8AB175390236EFAA0392DCEEB38C08FFC542ADA21EE`（一致）
   - 列定义 TSV SHA-256 前后一致：`A609EB3A57AD35636BEF7D5709539E4BCD59628931AC7C8386A73B199D382EEA`
   - 索引定义 TSV SHA-256 前后一致：`4C78790990433FF4D1C9A2776410C120D5871FEC811C3AE026AF00BD56160B7D`
8. 回滚仅在隔离库执行，**未对开发库执行回滚**。

## 3. 开发库应用结果

- 对已备份的开发库 `easyexam` 连续执行 05 两次，退出码均为 0。
- 迁移后：11 张表、15 个新增列、3 个新增索引、`file_object` 与 `answer_attachment` 存在；9 张既有表行数与基线一致。
- 回填分布与隔离库一致：`AUTO_COMPLETED/PUBLISHED` 46 条（46/46 `released_at=submit_time`），`NOT_READY` 2 条；`question` 10 条均 `AUTO`；`answer_record` 220 条均 `AUTO_GRADED`。
- A1-1 未向开发库写入任何新题型样例或测试数据；`src/test/resources/fixtures/v1.1/` 仅用于本地单元测试，不写入正式演示库。

## 4. 证据文件校验（仓库外原始证据）

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| `01-before-cols.tsv` | 5096 | `A609EB3A57AD35636BEF7D5709539E4BCD59628931AC7C8386A73B199D382EEA` |
| `02-before-indexes.tsv` | 1688 | `4C78790990433FF4D1C9A2776410C120D5871FEC811C3AE026AF00BD56160B7D` |
| `03-before-data.sql` | 214650 | `CE7E0640E580A7A0D4F7F8AB175390236EFAA0392DCEEB38C08FFC542ADA21EE` |
| `04-after-rollback-data.sql` | 214650 | `CE7E0640E580A7A0D4F7F8AB175390236EFAA0392DCEEB38C08FFC542ADA21EE` |
| `05-after-rollback-cols.tsv` | 5096 | `A609EB3A57AD35636BEF7D5709539E4BCD59628931AC7C8386A73B199D382EEA` |
| `06-after-rollback-indexes.tsv` | 1688 | `4C78790990433FF4D1C9A2776410C120D5871FEC811C3AE026AF00BD56160B7D` |
| `migrate-1-out.txt` / `migrate-1-err.txt` | 0 | 空文件，退出码 0 |
| `migrate-2-out.txt` | 108 | 14 行 `1`（动态 DDL 执行结果）；`migrate-2-err.txt` 为空，退出码 0 |
| `rollback-1-out.txt` / `rollback-1-err.txt` | 0 | 空文件，退出码 0 |
| `rollback-2-out.txt` | 108 | 14 行 `1`（动态 DDL 执行结果）；`rollback-2-err.txt` 为空，退出码 0 |

复现脚本位置：`database/05_v11_question_types_and_grading.sql` 与 `database/05_v11_rollback.sql`；执行前请先备份，回滚脚本仅用于应急，不建议在开发库直接试验。