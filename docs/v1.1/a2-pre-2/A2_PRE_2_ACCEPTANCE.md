# A2-PRE-2 验收报告（申请 PASS）

## 1. 交付结论

**申请结论：PASS（人工阅卷、最终成绩计算、MEDIA 附件授权、成绩发布与学生成绩隔离全部通过验证，等待负责人验收）**

本阶段完成后立即停止：未进入 A2-4，未开发教师阅卷页面，未修改学生端七题型答题交互，未引入发布后改分功能。

## 2. Git 基线

- 当前分支：`feature/v1.1-a2-student-exam`
- 开工基线 HEAD：`07d53ee5461faee6854b06fed73c390e78239f51`（上游 A2-3 PASS，工作区 clean）
- 本次功能提交：`1fd45cb` — `feat: implement teacher manual grading and score release backend`
- 本次测试提交：`d0f851a` — `test: add v1.1 manual grading security coverage`
- 验收文档提交：`docs: complete v1.1 a2 pre 2 acceptance`（本文件所在提交，即最终 HEAD；实际完整哈希以 `git rev-parse HEAD` 与交付回复为准）
- 工作区：提交后 clean

## 3. 完成内容清单

| 能力 | 实现与证据 |
| --- | --- |
| 教师待阅卷考试概览 | `GET /api/grading/exams`，真实统计已交卷/待阅/阅卷中/完成/可发布/已发布/未发布；仅当前教师考试、含人工题考试 |
| 待阅卷记录列表 | 扩展现有 `GET /api/exams/{examId}/records`，支持 `gradingStatus`、`releaseStatus`、学生姓名/账号、分页；不返回密码/Token/答案 |
| 阅卷详情 | 使用记录冻结 `paper_snapshot`；返回题目、题型、满分、学生答案、MEDIA 附件元数据、标准答案/参考、解析、评分状态/得分/评语；未评分人工题 `score=null/isCorrect=null` |
| 人工评分（SHORT/MEDIA/CODE） | `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`；0..满分、最多 2 位小数、HALF_UP 两位；空评语允许、HTML/脚本/控制字符拒绝、最长 1000；自动题型拒绝 400；未知字段拒绝 400 |
| 修改评分与幂等 | 未发布前可修改；相同分数/评语重复请求幂等不写审计、不改时间；修改写 `grading_audit`（原分/新分/评语变化/摘要/操作者/时间） |
| 状态机 | 纯客观 `AUTO_COMPLETED/PUBLISHED`；混合交卷 `PENDING_MANUAL/NOT_READY`；部分评分 `GRADING/NOT_READY`；全部人工题完成 `COMPLETED/READY`；发布 `PUBLISHED`；发布后评分 409 |
| 最终成绩计算 | `GradingScoreCalculator` 从快照+全部答案记录全量重算：`total = objective + subjective`，BigDecimal 两位 HALF_UP，自动题不重复累加、人工题不漏算、空白人工题不自动 0 分、总分不超试卷满分 |
| 教师查看 MEDIA 附件 | 独立 `GET /api/grading/attachments/{fileKey}` + `ReviewAttachmentAccessService` 全链路授权；仅本教师考试、已交卷记录、快照 MEDIA 题、有效 BOUND 绑定附件；其他教师 404、学生 403、未登录 401、TEMP/已删除/非法 key 404；通用 `/api/files/{fileKey}` 仍为上传者本人策略 |
| 单份/批量发布 | `POST /api/exams/{examId}/records/{recordId}/release`、`POST /api/exams/{examId}/release-results`；发布前逐项校验；重复发布幂等；批量单事务逐条检查并返回 released/already/skipped ID |
| 学生成绩隔离 | 未阅卷、部分评分、READY 未发布三阶段 result/history 分数字段 null、review 409、原始响应无标准答案/评语/评分规则泄漏；发布后 result/history/review 可见；跨学生 404；纯客观题与旧 V1.0 记录兼容 |
| 并发安全 | 评分/单份发布/批量发布使用 `exam_record` 行锁 `SELECT ... FOR UPDATE` + `READ_COMMITTED`；并发重复评分仅 1 条审计；并发不同题评分无覆盖；并发重复发布只一次且响应一致 |
| 数据库迁移 | 新增 `database/07_v11_manual_grading_audit.sql` 与 `07_v11_rollback.sql`；不改 01–06；开发库重复执行/回滚/重放/数据恢复验证通过；历史记录未改写 |

## 4. 交付文档

目录 `docs/v1.1/a2-pre-2/`：

1. `A2_PRE_2_PRE_IMPLEMENTATION_AUDIT.md`（编码前审计）
2. `A2_PRE_2_GRADING_STATE_MACHINE.md`
3. `A2_PRE_2_API_CONTRACT.md`
4. `A2_PRE_2_GRADING_IMPLEMENTATION_REPORT.md`
5. `A2_PRE_2_ATTACHMENT_AUTHORIZATION_REPORT.md`
6. `A2_PRE_2_SCORE_CALCULATION_REPORT.md`
7. `A2_PRE_2_RELEASE_SECURITY_REPORT.md`
8. `A2_PRE_2_DATABASE_MIGRATION_REPORT.md`
9. `A2_PRE_2_TEST_REPORT.md`
10. `A2_PRE_2_ACCEPTANCE.md`（本文件）

证据目录 `docs/evidence/v11-a2-pre-2/`：

- `mvn-test.log`（最终 235 tests / 0 failures / 0 errors）
- `mvn-test-initial.log`（早期失败日志，保留排查轨迹）
- `http-a2-pre-2.json`（最终真实 HTTP 79/79 PASS，已脱敏）
- `permission-and-isolation-evidence.json`（权限/隔离检查摘录，16 项）
- `concurrency-consistency-score-evidence.json`（并发/一致性/评分/发布检查摘录，10 项）
- `db-consistency-check.txt`（最终 5 条测试记录的数据库一致性核对）
- `migration-rollback-test.log`（07 回滚/重放/历史数据不变验证）
- `runtime-health.txt`（最终运行后端实例与 `/api/health` 记录）
- `a2-pre-2-seed.sql`（最终真实 HTTP 种子 SQL，不含密码明文/JWT）

## 5. 验证汇总

| 验证项 | 结果 |
| --- | --- |
| `mvn test` 全量单元测试 | **PASS** 235 / 0 failures / 0 errors / 0 skipped（既有 200 + 新增 35） |
| 真实 HTTP 后端 + 真实 MySQL | **PASS** 79 / 79（最终运行考试 299/300，记录 700–704） |
| 教师正常阅卷（初评/修改/幂等/评语） | PASS |
| 教师权限/跨教师/学生/未登录/错误 ID | PASS（401/403/404/409 符合契约） |
| 评分上下限/精度/自动题拒绝/空评分 | PASS |
| MEDIA 附件授权矩阵与安全响应头 | PASS |
| 未完成阅卷发布拒绝、全部完成发布、重复发布幂等 | PASS |
| 发布后禁止改分、学生发布前后差异、跨学生隔离 | PASS |
| 纯客观题不阻塞、旧 V1.0 记录只读回归 | PASS |
| 并发相同评分、并发不同题评分、并发发布 | PASS |
| 数据库一致性（分数、状态、审计、自动题未变、历史未变） | PASS |
| 07 迁移重复执行、回滚、再应用、历史兼容 | PASS |
| 01–06 迁移未修改 | PASS（git diff 为空） |

## 6. 验收指标对照（任务书第十六节）

- 人工阅卷：PASS；评分修改/幂等/审计/并发覆盖防护均通过真实 HTTP 与单测。
- 评分计算：PASS；客观+主观=总分，精度 2 位 HALF_UP，空白人工题不绕过，未完成阅卷不可发布。
- 附件授权：PASS；独立授权服务，本教师本考试允许，其他教师 404，学生 403，未登录 401，非本考试/未绑定/已删除 404；通用文件访问未放宽。
- 成绩发布：PASS；单份/批量发布、重复发布幂等、未就绪跳过可追溯、发布后冻结。
- 学生成绩隔离：PASS；未发布 result/history 分数 null、review 409、无标准答案/评语泄漏；发布后可见。
- 无安全漏洞、无成绩泄漏、无并发覆盖、无错误发布。

## 7. 遗留限制（不阻塞本阶段 PASS）

1. 教师阅卷中心页面未开发（本阶段明确不做，后续阶段处理）。
2. 未提供发布后成绩更正/`REOPENED` 流程（本阶段明确不引入）。
3. 评分仅支持 `SHORT`、`MEDIA`、`CODE`，与七题型约定一致；填空保持自动判分。
4. 批量发布一次性加载该考试全部已交卷记录并在单事务处理，适合当前课程规模；超大规模考试可后续优化分批，但本阶段以强一致和可追溯优先。
5. 开发库 `easyexam` 已应用 07 迁移并保留 A2-PRE-2 测试数据（最终运行考试 299/300 及相关用户/题目/审计）；历史 V1.0 数据完整未改写。
6. A2-PRE-1 既有独立 HTTP 脚本需另起连接隔离库的后端进程，本阶段未重建多后端环境，使用全量单测与最终真实 HTTP 覆盖对应能力。
7. 最终运行的本机后端进程仍在 8080 端口（JAR 为最新打包版本）；接收验收后可停止，不自动进入下一阶段。

## 8. 停止声明

A2-PRE-2 后端交付完成，立即停止，等待负责人验收；不自动进入 A2-4，不擅自开发教师阅卷页面或修改学生端交互。