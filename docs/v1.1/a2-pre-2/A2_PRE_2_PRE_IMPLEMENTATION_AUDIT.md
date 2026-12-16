# 考易通 EasyExam V1.1 / A2-PRE-2 执行前审计报告

- 阶段：V1.1 / A2-PRE-2「教师人工阅卷与成绩发布后端」
- 审计日期：2026-12-16
- 分支：`feature/v1.1-a2-student-exam`
- 开工 HEAD：`07d53ee5461faee6854b06fed73c390e78239f51`
- 开工工作区：clean（`git status --short --branch` 仅分支行）
- 上游基线：A2-3 PASS（`docs/v1.1/a2-3/A2_3_ACCEPTANCE.md`）
- 审计方式：读取 A0/A1/A2 文档、后端全部相关源码、真实 `easyexam` 数据库结构与统计、既有测试与脚本；本审计未修改任何业务代码、数据库结构或既有迁移。

---

## 1. 已有设计与代码基线

### 1.1 已核对的设计文档

| 文档 | 关键结论 |
|---|---|
| `docs/v1.1/phase-a0/MIXED_GRADING_DESIGN.md` | 交卷状态 / 阅卷状态 / 发布状态三状态分离；纯客观交卷自动 `AUTO_COMPLETED + PUBLISHED`；含人工题交卷 `PENDING_MANUAL + NOT_READY`；教师逐题打分后按剩余待阅题切换 `GRADING` / `COMPLETED + READY`；发布后 `PUBLISHED`；发布后禁止改分；未发布学生 `result/history` 掩码、`review` 409 |
| `docs/v1.1/phase-a0/QUESTION_UPGRADE_IMPACT.md` | A1 迁移已规划 `exam_record` / `answer_record` 新字段；新增迁移必须使用递增编号，禁止改 01–06；旧 V1.0 已交卷记录保持 `AUTO_COMPLETED/PUBLISHED`；旧快照无 `gradingMode` 按题型推导 |
| `docs/v1.1/a2-pre-1/A2_PRE_1_RELEASE_STATE_SECURITY.md` | A2-PRE-1 已修复新建记录发布状态初始化；未发布 `StudentResult` 字段置 null；`review` 以 `releaseStatus==PUBLISHED` 为门禁；人工题交卷保持 `PENDING_MANUAL` |
| `docs/v1.1/a2-pre-1/A2_PRE_1_API_CONTRACT.md` | 学生 DTO 不返回标准答案 / 解析 / 教师备注 / 未发布成绩；MEDIA 附件通过 `fileKey` 绑定，下载需二次鉴权 |
| `docs/v1.1/a2-3/A2_3_ACCEPTANCE.md` | A2-3 完成七题型学生答题交互与 200 项后端单测回归；后端/数据库零修改；本阶段不重做教师 UI 或学生七题型交互 |

### 1.2 已核对的源码模块

- 实体：`Exam`、`ExamRecord`、`AnswerRecord`、`AnswerAttachment`、`FileObject`、`PaperSnapshotItem`。
- 学生链路：`StudentExamService`、`StudentExamController`、学生 DTO。
- 教师成绩只读链路：`GradeController`、`GradeService`、`GradeStatisticsCalculator`、`GradeCsvExportService`。
- 文件链路：`FileController`、`FileStorageService`、`FileAccessPolicy`、`OwnerFileAccessPolicy`、`FileObjectMapper`、`AnswerAttachmentMapper`。
- 安全链路：`SecurityConfig`、`SecurityUtils`、`JwtAuthenticationFilter`、`LoginUser`。
- 题型领域：`QuestionType`（`SHORT/MEDIA/CODE` 绑定 `GradingMode.MANUAL`；`SINGLE/MULTIPLE/JUDGE/FILL` 绑定 `AUTO`）。

---

## 2. 真实数据库现状审计

查询对象：本机 MySQL 8.0.39，数据库 `easyexam`。未输出任何账号密码或 Token。

### 2.1 真实表结构

| 表 | 已存在的关键字段 | 结论 |
|---|---|---|
| `exam_record` | `status`、`paper_snapshot`、`objective_score`、`subjective_score`、`total_score`、`correct_count`、`wrong_count`、`unanswered_count`、`question_count`、`grading_status VARCHAR(20) NULL`、`release_status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED'`、`released_at`、`released_by` | 满足阅卷状态与发布状态落库；已有索引 `idx_exam_record_grading(exam_id, grading_status)`、`idx_exam_record_release(exam_id, release_status)`、`uk_exam_record_student(exam_id, student_id)` |
| `answer_record` | `answer`、`answer_text MEDIUMTEXT`、`answer_json JSON`、`is_correct`、`score DECIMAL(5,2)`、`question_score`、`grading_status VARCHAR(20) NOT NULL DEFAULT 'AUTO_GRADED'`、`graded_by`、`graded_at`、`grader_comment VARCHAR(1000)` | 满足七题型作答与人工评分字段；已有 `uk_answer_record(exam_record_id, question_id)`、`idx_answer_record_grading(exam_record_id, grading_status)` |
| `exam` | `publisher_id`、`manual_question_count`、`manual_total_score`、`paper_snapshot`、`status` | 可做考试归属校验与阅卷中心统计；发布时已统计人工题数/总分 |
| `file_object` | `file_key`、`uploader_id`、`status`、`bound_record_id`、`bound_question_id`、`storage_provider` | 支持 `TEMP / BOUND / PENDING_DELETE / DELETED` 状态；已存在 `uk_file_key`、`idx_file_uploader_status`、`idx_file_bound` |
| `answer_attachment` | `answer_record_id`、`exam_record_id`、`question_id`、`file_id`、`sort_order`，含外键与唯一键 `uk_answer_attachment(answer_record_id, file_id)` | 可据此做教师阅卷附件归属与绑定校验 |
| `grading_audit`（或同类审计表） | **不存在** | 需要新增迁移 07 创建评分审计表 |

### 2.2 真实数据分布（审计时点）

- `exam_record` 共 67 条：`IN_PROGRESS` 11 条；已交卷/超时 56 条；`grading_status` 为 `AUTO_COMPLETED` 52 条、`PENDING_MANUAL` 13 条、`GRADING` 0 条、`COMPLETED` 0 条；`release_status` 为 `PUBLISHED` 52 条、`NOT_READY` 15 条、`READY` 0 条。
- 已交卷且非自动完成的人工题记录共 4 条（id 669、673、677、681），均为 `SUBMITTED / PENDING_MANUAL / NOT_READY`，每条含 3 条 `PENDING_MANUAL` 答题记录、0 条 `GRADED_MANUAL`。
- `answer_record` 共 329 条：`AUTO_GRADED` 290 条、`PENDING_MANUAL` 39 条、`GRADED_MANUAL` 0 条。
- 含人工题考试 23 场；`file_object` 为 `BOUND` 8 条、`TEMP` 9 条、`DELETED` 12 条、`PENDING_DELETE` 0 条。
- 已交卷记录中 `grading_status IS NULL` 为 0 条；`IN_PROGRESS` 中 `grading_status IS NOT NULL` 为 9 条（A2-PRE-1 起开始考试即显式写 `PENDING_MANUAL` 或 `AUTO_COMPLETED`）。

### 2.3 真实数据库审计结论

1. `05_v11_question_types_and_grading.sql` 已经把阅卷/发布所需字段落库，**无需重复加列**。
2. **缺少评分审计表**，需要新增 `07_v11_manual_grading_audit.sql`（只新建表与索引，不改 01–06，不重写历史记录），并提供 `07_v11_rollback.sql`。
3. 现有 4 条待阅卷历史记录与 39 条 `PENDING_MANUAL` 答题记录无需回填；迁移不修改它们，避免把 A2-PRE-1/A2-3 证据数据改写。
4. `IN_PROGRESS` 记录存在显式 `grading_status`（非 NULL），与 A0 文档“进行中为 NULL”的理想描述不同；本阶段保持 A2-PRE-1 已验收行为，不重写进行中记录，仅在已交卷记录上执行阅卷状态机。

---

## 3. 现有后端行为审计

### 3.1 自动题型分数存储与交卷自动评分

- `StudentExamService.gradeAndSubmit()` 在交卷事务内逐题判分：
  - `SINGLE/MULTIPLE/JUDGE`：通过 `StudentAnswerGrader` 完全匹配得分，写入 `answer_record.score`、`is_correct`、`grading_status=AUTO_GRADED`，累加 `objective_score`。
  - `FILL`：通过 `FillAnswerGrader` 按快照配置评分，支持 `ALL_OR_NOTHING` / `PER_BLANK`，写入实际 `score` 与 `is_correct`，计入 `objective_score`。
  - `SHORT/MEDIA/CODE`：当前全部写 `PENDING_MANUAL`、`score=0.00`、`is_correct=0`，**包括未作答的人工题**；不自动判 0 绕过教师。
- `gradeAndSubmit()` 对含人工题记录统一设置 `PENDING_MANUAL + NOT_READY`，内部仍把自动题得分累加到 `objective_score/total_score`，但未发布接口不对外暴露。
- 重复交卷在 `submit()` 中通过已提交判断直接返回 `toResult()`，不重复判分；记录行锁 `SELECT ... FOR UPDATE` 由 `getRecordForUpdate()` 提供。
- **结论**：人工题得分字段可直接由教师评分写入；自动题型得分不需要重算或修改；未作答人工题不会被自动计 0，符合本任务“空白人工题不能自动判 0 绕过阅卷”的要求，也覆盖了 A0 中“未作答自动 0”的旧设计（以本任务书为准）。

### 3.2 阅卷状态与发布状态

- 已有字段：`exam_record.grading_status`、`release_status`、`released_at`、`released_by`；`answer_record.grading_status`、`graded_by`、`graded_at`、`grader_comment`。
- 已有状态值使用：`AUTO_COMPLETED`、`PENDING_MANUAL`、`NOT_READY`、`PUBLISHED`；`GRADING`、`COMPLETED`、`READY` 尚未被任何业务代码写入。
- **尚无任何教师人工评分、发布、批量发布、审计写入代码或接口**。
- 任务建议的 `IN_PROGRESS`（阅卷进行中）在现有字段与 A0 设计中对应 `GRADING`；本阶段沿用 `GRADING`，不新增同义枚举。`REOPENED` 在本阶段无业务需要（未发布前可反复修改评分，完成状态保持 `COMPLETED`），不引入。

### 3.3 教师成绩与归属校验

- `GradeController` 仅提供 `GET /api/exams/{examId}/records`、`/records/{recordId}`、`/records/export`、`/statistics`，均为只读。
- `GradeService.requireOwnedExam(examId)` 使用 `examMapper.selectById` 与 `SecurityUtils.currentUserId()` 比较 `publisherId`，不一致返回 404；现有实现已正确不信任客户端 `publisherId`。
- `GradeService.detail` 逐题从 `exam_record.paper_snapshot` 解析，未使用题库最新题目内容；返回字段较旧，缺少新题型作答与人工评分字段。
- `ExamRecordView` / `ExamRecordDetail` / `ExamRecordQuestion` 均需增量扩展并保留旧构造器，避免破坏既有测试与 CSV 代码。

### 3.4 教师 JWT 权限

- `SecurityConfig` 当前规则：
  - `/api/exams/**`、`/api/subjects/**`、`/api/questions/**`、`/api/papers/**` 要求 `ROLE_TEACHER`；
  - `/api/student/**` 要求 `ROLE_STUDENT`；
  - `/api/files/**` 仅要求 `authenticated()`，具体归属由 `FileStorageService` 判断。
- **缺口**：新增 `/api/grading/**` 尚未配置，必须显式加入 `hasRole("TEACHER")`；未登录由认证入口返回 401，学生访问返回 403。
- 服务层仍需二次校验当前用户角色为 `TEACHER`，防止直接调用服务或未来过滤器变更绕过。

### 3.5 文件与 MEDIA 附件权限

- `OwnerFileAccessPolicy` 只允许 `uploader_id == 当前用户`；`FileStorageService.download()` 仅使用该策略；因此教师当前无法查看学生 MEDIA 附件。
- `FileController.download()` 已设置 `Content-Disposition: attachment`、`X-Content-Type-Options: nosniff`、`Cache-Control: no-store, private`，并按数据库记录类型解析响应 `Content-Type`。
- `FileStorageService` 可读取 `BOUND`/`TEMP` 文件，状态 `PENDING_DELETE`/`DELETED` 不可读；`answer_attachment` 保存 `answer_record_id / exam_record_id / question_id / file_id`。
- **缺口与方案**：不修改通用 `/api/files/{fileKey}` 的本人访问规则；新增独立 `ReviewAttachmentAccessService` 与教师专用 `GET /api/grading/attachments/{fileKey}`。授权必须同时满足：当前身份为教师 → 文件为 `BOUND` 且未删除 → 存在 `answer_attachment` 绑定且与答案/考试记录/题目一致 → 答案记录属于当前考试记录 → 学生已交卷 → 考试归属当前教师 → 题目属于该考试快照且为人工题 → 业务状态允许（已交卷的人工题记录）。任一不满足统一 404（未登录 401，非教师由 Spring Security 403）。响应继续复用安全响应头与受控错误。

### 3.6 学生成绩、历史、答题详情与潜在泄漏点

- `toResult()` 在 `statusInfo.published()` 为 false 时把 `objectiveScore/totalScore/subjectiveScore/correctCount/wrongCount/unansweredCount` 全部置 null，返回 200。
- `review()` 先校验本人记录（他人 404）、`isReviewReady`（未交卷 409「尚未开放」兼容），再校验 `statusInfo.published()`（未发布 409「成绩尚未开放」），不查询题目/答案；通过后使用 `record.paper_snapshot` 返回标准答案/解析/人工评语。
- `history()` 复用 `toResult()`；`listExams()` 摘要不返回分数；`detail()` 不返回分数；`paper()` 已交卷 409。
- **审计发现**：`statusInfo()` 当前只按 `release_status` 判断 `published`，没有在 `releaseStatus=PUBLISHED` 时二次核对人工题记录是否 `COMPLETED`。虽然本阶段发布会强制校验，仍建议将 `published` 判定加固为“`PUBLISHED` 且（无人工题 或 `gradingStatus=COMPLETED`）”，防止异常数据或误写导致未完成人工阅卷被学生看到；同时 `review` 对含人工题记录增加 `gradingStatus=COMPLETED` 门禁。
- 现有测试 `StudentReviewServiceTest`、`StudentExamServiceV11Test` 以及其他 200 项单测必须保持通过。

### 3.7 多次保存答案对阅卷数据的影响

- 保存答案仅在 `IN_PROGRESS` 且未超时时允许，已交卷/超时统一 409，因此交卷后阅卷数据不会被学生保存覆盖。
- 交卷前人工题保存写入 `PENDING_MANUAL`、`score=0.00`，清除作答删除 `answer_record`；交卷时 `gradeAndSubmit` 会为快照中缺少答题行的题目补建答题行。交卷后所有快照题目均有对应 `answer_record`，人工题均为 `PENDING_MANUAL`。
- `saveMediaAnswer` 可替换/解绑附件，但仅在进行中允许；已绑定附件不能删除（409）；交卷后 `file_object` 保持 `BOUND`，满足教师查看学生 MEDIA 附件的前提。

---

## 4. 实施范围与方案

### 4.1 阶段目标映射

| 任务要求 | 实施方案 |
|---|---|
| 教师查看待阅卷考试 | 新增 `GET /api/grading/exams`，只返回当前教师且有真实人工题任务的考试，统计从 `exam_record` 真实计算 |
| 待阅卷记录列表与筛选 | 扩展现有 `GET /api/exams/{examId}/records`：新增 `gradingStatus`、`releaseStatus` 筛选，行 DTO 增加人工得分与状态 |
| 阅卷详情 | 扩展现有 `GET /api/exams/{examId}/records/{recordId}`：基于记录快照返回七题型内容、学生答案、附件元数据、标准答案/配置、评分状态与教师评分 |
| 逐题人工评分 | 新增 `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`，仅 `SHORT/MEDIA/CODE`，校验范围/精度，评语可选且受控，事务 + `FOR UPDATE` 行锁 |
| 评分修改与幂等 | 发布前允许修改；相同分数与评语重复请求不改库、不新增审计；变化才写审计并重算 |
| 阅卷审计 | 新增 `grading_audit` 表记录 `exam_record_id/question_id/operator_id/old_score/new_score/comment_changed/comment_summary/created_at` |
| 教师查看 MEDIA 附件 | 新增独立阅卷附件授权服务与专用下载接口，通用文件访问策略不变 |
| 最终成绩与阅卷状态 | 统一计算器重算 `objective_score/subjective_score/total_score/correct_count/wrong_count/unanswered_count`，2 位小数 HALF_UP，幂等；按剩余 `PENDING_MANUAL` 切换 `GRADING/COMPLETED + READY` |
| 教师主动发布成绩 | 新增单份发布与批量发布接口；单份发布校验 `READY` 与全部人工题 `GRADED_MANUAL`；批量发布单事务逐条检查，明确返回已发布/已发布过/未就绪跳过 ID |
| 学生成绩隔离回归 | 加固 `statusInfo` 发布判定，保持未发布 `result/history` 掩码、`review` 409；回归覆盖未阅卷/部分阅卷/阅卷完成未发布/已发布/纯客观/旧 V1.0/越权 |
| 数据库迁移 | 新增 `07_v11_manual_grading_audit.sql` + `07_v11_rollback.sql`；不修改 01–06，不改历史记录 |
| 文档与证据 | `docs/v1.1/a2-pre-2/` 10 份文档；`docs/evidence/v11-a2-pre-2/` 自动化/HTTP/数据库/权限/并发/迁移/日志证据 |

### 4.2 状态机（以真实实现字段为准）

| 场景 | `exam_record.status` | `exam_record.grading_status` | `exam_record.release_status` | `answer_record.grading_status` |
|---|---|---|---|---|
| 纯客观交卷/超时交卷 | `SUBMITTED` / `TIMEOUT_SUBMITTED` | `AUTO_COMPLETED` | `PUBLISHED`（`released_at=submit_time`） | 全部 `AUTO_GRADED` |
| 含人工题首次交卷（含空白人工题） | 同上 | `PENDING_MANUAL` | `NOT_READY` | 自动题 `AUTO_GRADED`；人工题全部 `PENDING_MANUAL`（空白题不自动计分） |
| 教师首次评分，仍有其他待阅题 | 同上 | `GRADING` | `NOT_READY` | 被评题 `GRADED_MANUAL`，其余仍 `PENDING_MANUAL` |
| 教师完成全部人工题评分 | 同上 | `COMPLETED` | `READY` | 全部人工题 `GRADED_MANUAL` |
| 发布前修改评分 | 同上 | `COMPLETED`（无待阅题） | `READY` | 被修改题仍 `GRADED_MANUAL`，写审计 |
| 教师发布成绩 | 同上 | `COMPLETED` | `PUBLISHED`（写 `released_at/released_by`） | 不变 |
| 发布后评分 | 同上 | 拒绝 409「成绩已发布，不能修改」 | `PUBLISHED` | 不变 |
| 旧 V1.0 记录（无人工题） | 已交卷 | 兼容 `AUTO_COMPLETED` | 兼容 `PUBLISHED` | 兼容 `AUTO_GRADED` |
| 进行中记录 | `IN_PROGRESS` | 保持既有初始化值（`PENDING_MANUAL` 或 `AUTO_COMPLETED`） | 保持既有 `NOT_READY` / `PUBLISHED` | 初始化状态 |

### 4.3 权限矩阵

| 访问者 | 阅卷列表/详情/评分/发布 | 阅卷附件下载 |
|---|---|---|
| 未登录 | 401 | 401 |
| 学生 | 403 | 403 |
| 非本人考试教师 | 404（不泄露存在性） | 404 |
| 本考试发布教师 | 允许（按状态机） | 仅该考试已交卷学生的人工题 `BOUND` 附件允许 |
| 其他教师读取学生普通文件接口 | 不适用 | 通用 `/api/files/{fileKey}` 仍 404（本人策略不变） |

### 4.4 评分校验与评语安全

- 仅允许 `SHORT / MEDIA / CODE`；对 `SINGLE/MULTIPLE/JUDGE/FILL` 调用人工评分返回 400「该题不支持人工阅卷」。
- `score` 必填、`>= 0`、`<=` 快照题目分值、最多 2 位小数，统一 `setScale(2, HALF_UP)`；空评分 400；不把 null 当 0。
- `comment` 可为空；trim 后最多 1000 字符；拒绝 HTML/脚本标签与控制字符；允许普通标点、引号、换行与数学符号。
- 题目必须属于记录快照；记录必须属于考试且已交卷；不存在/非本人统一 404。
- 发布后评分返回 409，不写审计、不改分数。
- 评分/发布均对 `exam_record` 行 `SELECT ... FOR UPDATE` 串行化，防并发覆盖；同一题重复相同请求幂等。

### 4.5 成绩计算规则

- `objective_score = Σ 自动题（SINGLE/MULTIPLE/JUDGE/FILL）answer_record.score`；
- `subjective_score = Σ 人工题（SHORT/MEDIA/CODE）answer_record.score`；
- `total_score = objective_score + subjective_score`，统一 2 位小数 HALF_UP；
- 自动题分数只读、不重写；人工题只读当前 `GRADED_MANUAL` 分数（待阅题视为 0 仅用于内部汇总，未完成不可发布）；
- `correct_count`：已作答且 `score == question_score`；`wrong_count`：已作答且 `score < question_score`；`unanswered_count`：按题型语义判定未作答；三项之和等于快照题数；
- 校验 `total_score <= paperTotal`、每题 `score <= questionScore`，异常数据抛出受控 409，不生成可发布成绩；
- 重算幂等：每次由快照与答题记录全量重算，不做增量加减。

### 4.6 接口清单（待实现）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/grading/exams` | 当前教师人工阅卷考试概览 |
| GET | `/api/exams/{examId}/records` | 增加 `gradingStatus/releaseStatus` 筛选与人工得分/状态字段 |
| GET | `/api/exams/{examId}/records/{recordId}` | 扩展人工阅卷详情字段、附件元数据、评分状态 |
| PUT | `/api/exams/{examId}/records/{recordId}/answers/{questionId}/grade` | 人工评分/修改评分（`{score, comment}`） |
| POST | `/api/exams/{examId}/records/{recordId}/release` | 单份发布 |
| POST | `/api/exams/{examId}/release-results` | 批量发布（单事务、逐条检查、显式返回跳过 ID） |
| GET | `/api/grading/attachments/{fileKey}` | 教师阅卷附件安全下载 |
| GET | `/api/student/exam-records/{recordId}/result` | 既有接口：未发布掩码，发布后展示 |
| GET | `/api/student/exam-records/{recordId}/review` | 既有接口：未发布 409，发布后展示答案/解析/评语 |
| GET | `/api/student/history` | 既有接口：未发布掩码 |

### 4.7 数据库迁移方案（07）

- `database/07_v11_manual_grading_audit.sql`：`CREATE TABLE IF NOT EXISTS grading_audit`，字段与索引见 4.1；不改 01–06；不更新历史业务表；可重复执行。
- `database/07_v11_rollback.sql`：`DROP TABLE IF EXISTS grading_audit`（仅应急；回滚前必须备份）。
- 迁移验证：在独立隔离库 `easyexam_a2pre2` 或开发库备份后执行两次验证幂等；验证回滚后表消失且 01–06 表结构与数据不变；开发库执行迁移前用 `mysqldump` 备份到仓库外。

### 4.8 测试与回归矩阵

1. 单元测试：状态机转换、教师角色/归属、分数上下限/精度/空评分、拒绝自动题人工评分、评语安全、评分修改与幂等、审计记录、成绩计算与精度、发布条件、重复发布、并发评分/发布（行锁逻辑与计算器测试）。
2. 真实 HTTP（真实隔离库 + 真实 JWT）：教师正常阅卷、非本人考试 404、学生 403、未登录 401、其他教师附件 404、本教师附件 200、错误题目/记录 ID、重复评分、越界评分、未完成发布 409、全部完成发布、重复发布、发布后改分 409、发布前后学生 `result/history/review` 差异、纯客观与旧 V1.0 兼容。
3. 数据库一致性：自动题分数不变、人工题分数正确、总分=题目得分之和、状态与答题记录一致、审计记录完整、旧记录未改写。
4. 全量回归：`mvn test`、V1.0 核心回归、A1-2 文件安全回归、A2-PRE-1 学生成绩隔离回归、A2-3 七题型保存/恢复/交卷回归。

---

## 5. 风险与约束

| 风险 | 处理 |
|---|---|
| 修改 `ExamRecordDetail` 等 record 构造器破坏既有测试/CSV | 追加新字段并在末尾保留旧参数构造器；先跑全量测试 |
| 评分/发布并发导致旧数据覆盖 | 事务内对 `exam_record` 行 `FOR UPDATE` 锁，锁内重新读取答案并全量重算 |
| 未发布成绩通过学生接口泄漏 | 保持/加固 `statusInfo.published()`：`PUBLISHED` 且（无人工题或 `COMPLETED`）；`result/history` 掩码；`review` 409 且不查答案 |
| 教师附件越权 | 独立授权服务 + 专用 `/api/grading/attachments/{fileKey}`；通用文件接口保持 owner-only |
| 误改已验收 01–06 迁移 | 只新增 07/07 回滚；开发库迁移前备份并核对 01–06 哈希 |
| 旧 V1.0 记录被改写 | 07 不更新历史表；代码对旧记录 `releaseStatus` 空值/无人工题继续兼容 |
| 评分评语 XSS 风险 | 服务端拒绝 HTML/脚本标签与控制字符，长度 1000，JSON 输出由前端文本转义 |
| 开发库已有测试数据 | 测试使用可识别新考试/记录，不删除历史数据；证据记录 ID/标题 |

---

## 6. 审计结论

- 现有数据库字段**基本满足**人工阅卷与发布闭环，唯一必要迁移是新增评分审计表 `grading_audit`（07）。
- 现有代码缺少教师阅卷列表/详情扩展、人工评分、阅卷附件授权、成绩发布接口；学生端隔离已有基础，需小幅加固并做全量回归。
- 审计通过，可进入 A2-PRE-2 实施；实施中严格不改 01–06 迁移、不开发教师阅卷 UI、不修改学生端七题型交互、不进入 A2-4。