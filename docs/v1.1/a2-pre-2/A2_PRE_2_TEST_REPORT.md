# A2-PRE-2 测试报告

## 1. 测试环境

- 工程：`D:\vibe coding\EasyExam`，分支 `feature/v1.1-a2-student-exam`
- 后端：Spring Boot（Java 21 运行，JAR `easyexam-server-0.1.0-SNAPSHOT.jar`）运行于 `127.0.0.1:8080`
- 数据库：本机 MySQL 8.0.39，开发库 `easyexam`（已应用 07 迁移）
- 真实 HTTP 脚本：`scripts/verify-v11-a2-pre-2-http.js`（读取 `scripts/.env.local`，不输出敏感值）
- 最终证据目录：`docs/evidence/v11-a2-pre-2/`

## 2. 自动化单元测试

命令：`mvn test`（`easyexam-server`），最终日志 `docs/evidence/v11-a2-pre-2/mvn-test.log`。

结果：**Tests run: 235, Failures: 0, Errors: 0, Skipped: 0; BUILD SUCCESS**（2026-12-16 20:30:59）。

本次新增 35 个用例：

| 测试类 | 数量 | 覆盖 |
| --- | --- | --- |
| `GradingScoreCalculatorTest` | 5 | 客观/主观分累加、未评分人工题、HALF_UP 两位精度、状态派生、总分不越界 |
| `ManualGradingServiceTest` | 16 | 教师权限/归属、未交卷拒绝、评分上下限与精度、自动题拒绝、评语校验、首次评分/修改/幂等、审计、发布前置、重复发布、批量发布跳过与幂等、非本人 404 |
| `ReviewAttachmentAccessServiceTest` | 11 | 本教师允许、其他教师 404、学生 403、匿名 401、TEMP/PENDING_DELETE/DELETED 404、未绑定 404、跨考试/绑定不一致 404、进行中 404、非 MEDIA 404、自动题/无答案 404、发布后允许 |
| `StudentReleaseGuardTest` | 3 | 发布双保险（PUBLISHED 且人工题 COMPLETED）、READY 未发布仍脱敏、纯客观题可见性 |

既有回归测试类均在 235 内全部通过，包括 A1-2 文件安全（`FileStorageServiceTest`、`OwnerFileAccessPolicyTest`、`FileControllerTest`、`FileValidationServiceTest` 等）、A2-PRE-1 学生答案/成绩隔离（`StudentExamServiceV11Test`、`StudentDtoSecurityTest`、`StudentV11DtoSecurityTest`、`StudentReviewServiceTest`）、A2-3 七题型/FILL 自动判分（`FillAnswerGraderTest`、`StudentAnswerGraderTest`、`StudentExamTimeoutTest` 等）以及 V1.0 既有服务/安全/CSV/统计测试。

## 3. 真实 HTTP 集成验证

命令：`node scripts/verify-v11-a2-pre-2-http.js`

最终结果：**PASS 79/79**（`docs/evidence/v11-a2-pre-2/http-a2-pre-2.json`，2026-12-16 捕获）。

最终测试数据：考试 299（混合人工题，总分 80，人工 3 题 50 分）、考试 300（纯客观 20 分）；记录 700（学生1 全流程发布）、701（学生2 空白人工题+附件+并发发布）、702（学生3 并发评分+未完成）、703（学生4 满分+批量发布）、704（纯客观自动发布）。独立克隆账号：其他教师 1094、学生三 1095、学生四 1096。

### 3.1 覆盖分类

| 类别 | 关键检查（均已通过） |
| --- | --- |
| 身份与权限 | 未登录阅卷概览/评分/附件 401；学生阅卷概览/评分/单份发布/批量发布 403；其他教师列表/详情/评分/单份发布/批量发布 404；记录未交卷评分 409；错误记录/题目 ID 404；不存在记录 404 |
| 教师正常阅卷 | 开始考试/保存 6 题/交卷；教师列表按 `gradingStatus=PENDING_MANUAL`、`releaseStatus=NOT_READY`、`keyword=student01` 筛选；非法状态 400；详情使用快照历史题目（即使题库当前内容被更新仍返回快照内容）；不泄漏密码/Token |
| 评分参数 | 缺 score/score=null/负分/超过满分/超过两位小数/未知字段/HTML 评语/1001 字评语 400；混合考试自动题型（SINGLE）调用人工评分 400 |
| 评分与修改 | SHORT 12.50 首次评分 → GRADING/NOT_READY/总分 42.50；重复相同请求幂等（审计仍 1 条、时间不变）；修改为 11.50 → 总分 41.50、审计 2 条（NULL→12.50、12.50→11.50）；MEDIA 13.25 → 54.75；CODE 18.75 → COMPLETED/READY / 总分 73.50 |
| 发布控制 | 人工题未全部评分发布 409；READY 未发布学生 result 仍全 null、review 409；单份发布 200 写 `releasedBy/releasedAt`；重复发布幂等（releasedAt 不变）；发布后评分 409；发布后分数与状态保持 |
| 批量发布 | 记录 700/701 已发布 + 703 READY + 702 GRADING：`submitted=4, released=1([703]), already=2([700,701]), skipped=1([702])`；重复批量 `released=0, already=3, skipped=1`；被跳过记录 702 学生仍脱敏；概览最终统计 4/0/1/3/0/3/1 |
| 学生可见性/隔离 | 未阅卷、GRADING、READY 未发布三阶段：result 分数与统计全 null，history 总分 null，review 409，原始响应无 `SECRET_`/`referenceAnswer`/`rubric`/`graderComment`；发布后 result/history/review 可见总分、标准答案、评语、解析，各题 `earnedScore` 之和等于总分；跨学生 result/review 404 |
| MEDIA 附件授权 | 本教师查看本考试 PENDING_MANUAL/已发布附件 200 且字节一致、`nosniff`/`attachment`/`image/png`；其他教师 404；学生 403；未登录 401；TEMP 未绑定 404；已删除 404；非法 fileKey 404；通用 `/api/files` 本人 200、其他学生 404 |
| 纯客观题 | 考试 300 交卷直接 `AUTO_COMPLETED/PUBLISHED`，学生 result 20.00、review 200；调用人工评分 409；其他教师详情 404；阅卷概览不含纯客观考试 |
| 旧 V1.0 回归 | 记录 id=1 result/review 200；回滚/测试前后逐字段一致；id≤681 汇总行数/总分和/发布数一致 |
| 并发 | 并发发布同一记录（701）两请求均 200、`releasedAt` 一致、只发布一次；并发相同评分（702 SHORT）两请求均 200、仅 1 条审计；并发 SHORT 修改 + CODE 评分无覆盖，最终 `10.00/15.25`、MEDIA 仍 `PENDING_MANUAL`、总分 55.25、状态 `GRADING/NOT_READY` |

### 3.2 数据库一致性

证据：`docs/evidence/v11-a2-pre-2/db-consistency-check.txt`。

- 记录 700：`SUBMITTED | COMPLETED | PUBLISHED | 30.00 + 43.50 = 73.50 = 答案得分和`，3 自动题 30.00 + 3 人工题 43.50。
- 记录 701：`COMPLETED | PUBLISHED | 10.00 + 2.50 = 12.50`，3 人工题已评。
- 记录 702：`GRADING | NOT_READY | 30.00 + 25.25 = 55.25`，2 人工题已评 + 1 待评（MEDIA）。
- 记录 703：`COMPLETED | PUBLISHED | 30.00 + 50.00 = 80.00`，3 人工题已评。
- 记录 704：`AUTO_COMPLETED | PUBLISHED | 20.00 + 0 = 20.00`，2 自动题。
- 记录 700 自动题得分 `10/10/10` 人工阅卷前后完全一致。
- 审计：700=4 条、701=3 条、702=3 条、703=3 条、704=0 条；所有操作者均为教师 1；摘要长度 ≤200；空白评分记录 `old=NULL, new=0.00, comment_changed=0, summary=NULL`；修改记录保留原分数与评语摘要。

### 3.3 迁移与回滚

证据：`docs/evidence/v11-a2-pre-2/migration-rollback-test.log`。执行回滚 → 表消失且业务表/旧记录不变 → 重新应用 07 → 再次应用（幂等）→ 恢复 46 条既有测试审计 → 最终 HTTP 重跑后 59 条审计；01–06 文件零改动。

### 3.4 缺陷修复记录（真实测试驱动）

1. 初版详情接口对 `SUBMITTED` 记录中未评分人工题返回 `score=0`：修复为仅 `GRADED_MANUAL` 人工题返回得分/对错，其余 null（真实 HTTP 覆盖）。
2. 并发发布/评分在 MySQL 默认 REPEATABLE READ 下可能返回旧快照（并发发布 `releasedAt` 不一致、并发评分可能用旧答案重算）：修复为评分/单份发布/批量发布使用 `READ_COMMITTED` + 记录行锁，真实并发用例全部通过。
3. 测试脚本 Windows `mysql.exe` 输出 CRLF 与 SQL 对比分隔符问题修正后最终 79/79 稳定通过。

## 4. 回归结论

| 回归项 | 结果 |
| --- | --- |
| `mvn test` 全量 | PASS（235/235，含既有 V1.0/A1-2/A2-PRE-1/A2-3 单测） |
| 旧 V1.0 核心考试回归 | PASS（旧记录 id=1 result/review 200、逐字段未变、汇总未变） |
| A1-2 文件安全回归 | PASS（通用文件本人策略单测 + 真实 HTTP 跨用户 404、上传/删除/TEMP 检查） |
| A2-PRE-1 学生答案与成绩隔离回归 | PASS（未发布三阶段 result/history 脱敏、review 409、原始响应扫描、跨学生 404） |
| A2-3 七题型保存/恢复/交卷回归 | PASS（真实 HTTP 六题型含 FILL/MEDIA/CODE 保存、附件绑定、交卷自动评分待人工阅卷；既有单测 27 项通过） |
| 真实 HTTP A2-PRE-2 | PASS（79/79） |
| 数据库一致性 | PASS |
| 并发评分/并发发布 | PASS |
| 迁移重复执行/回滚/历史兼容 | PASS |

说明：A2-PRE-1 既有独立脚本默认要求另起连接隔离库 `easyexam_a2pre1_*` 的后端进程；本阶段不重建多后端环境，改以全量单元测试（原隔离/安全用例）+ 最终真实 HTTP 的未发布/已发布隔离场景覆盖，未影响 P0 验收结论。

## 5. 结论

自动化、真实 HTTP、数据库一致性、权限、并发、迁移回滚全部通过。本阶段测试结论：**PASS**。