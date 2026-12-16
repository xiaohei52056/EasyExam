# A2-PRE-2 阅卷与成绩发布状态机

- 阶段：V1.1 / A2-PRE-2
- 分支：`feature/v1.1-a2-student-exam`
- 上游基线：`07d53ee5461faee6854b06fed73c390e78239f51`（A2-3 PASS）
- 状态机实现：`ManualGradingService`、`GradingScoreCalculator`、`StudentExamService`
- 依据：`docs/v1.1/a2-pre-2/A2_PRE_2_PRE_IMPLEMENTATION_AUDIT.md`

## 1. 状态字段与真实取值

数据库沿用 05 迁移已存在的字段，不新增冗余状态字段：

| 字段 | 所在表 | 取值 | 含义 |
| --- | --- | --- | --- |
| `status` | `exam_record` | `IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED` | 答卷生命周期；只有后两者可阅卷/发布 |
| `grading_status` | `exam_record` | `AUTO_COMPLETED` / `PENDING_MANUAL` / `GRADING` / `COMPLETED` | 整份记录的阅卷状态 |
| `release_status` | `exam_record` | `NOT_READY` / `READY` / `PUBLISHED` | 整份记录的成绩发布状态 |
| `grading_status` | `answer_record` | `AUTO_GRADED` / `PENDING_MANUAL` / `GRADED_MANUAL` | 单题评分状态 |
| `release_status` | `file_object` | `TEMP` / `BOUND` / `PENDING_DELETE` / `DELETED` | 附件生命周期，阅卷附件只允许 `BOUND` |

任务书中的建议命名与现有真实字段映射如下，**不引入 `REOPENED`**（本阶段无合法业务入口，避免无入口状态）：

| 任务书建议 | 现有真实取值 |
| --- | --- |
| `NOT_REQUIRED`（无需人工阅卷） | `AUTO_COMPLETED`（且 `release_status=PUBLISHED`） |
| `PENDING`（等待人工阅卷） | `PENDING_MANUAL` |
| `IN_PROGRESS`（阅卷进行中） | `GRADING` |
| `COMPLETED`（人工阅卷完成） | `COMPLETED` |
| `REOPENED` | 本阶段不启用 |
| 发布 `NOT_READY` / `READY` / `PUBLISHED` | 同名字段原值沿用 |

## 2. 状态转换矩阵

| 场景 | 触发动作 | `exam_record.grading_status` | `exam_record.release_status` | 答案记录变化 |
| --- | --- | --- | --- | --- |
| 纯客观题交卷（无人工题） | 学生 `/submit`（含超时交卷） | `AUTO_COMPLETED` | `PUBLISHED` | 全部自动题型 `AUTO_GRADED` |
| 含人工题交卷（含空白人工题） | 学生 `/submit`（含超时交卷） | `PENDING_MANUAL` | `NOT_READY` | 自动题 `AUTO_GRADED`；全部人工题（含空白）`PENDING_MANUAL`，得分 NULL |
| 教师首次评分某道人工题，仍有其它人工题待评 | `PUT .../grade` | `GRADING` | `NOT_READY` | 该题 `GRADED_MANUAL`，其余仍 `PENDING_MANUAL` |
| 教师修改已评人工题，仍有待评题 | `PUT .../grade` | `GRADING` | `NOT_READY` | 该题保持 `GRADED_MANUAL` |
| 最后一道人工题评分完成（全部人工题 `GRADED_MANUAL`） | `PUT .../grade` | `COMPLETED` | `READY` | 全部人工题 `GRADED_MANUAL` |
| 发布前修改任一已评人工题 | `PUT .../grade` | `COMPLETED` → 若仍全评则仍 `COMPLETED` | `READY` | 允许，写审计 |
| 教师单份发布 | `POST .../records/{recordId}/release` | `COMPLETED` | `PUBLISHED` | 不变；写 `released_at/released_by` |
| 教师批量发布 | `POST .../release-results` | 就绪记录 `COMPLETED` | 就绪记录 `PUBLISHED`；未就绪保持 | 不变；逐条返回 released/already/skipped |
| 重复发布同一记录 | 单份/批量 | `COMPLETED` | `PUBLISHED`（幂等） | 不改 `released_at`，不写评分/审计 |
| 发布后普通评分接口改分 | `PUT .../grade` | 拒绝 409 | 保持 `PUBLISHED` | 不变 |

## 3. 转换约束（服务层强制）

1. **交卷前置**：`grade()`、`release()` 先校验 `record.status ∈ {SUBMITTED, TIMEOUT_SUBMITTED}`，进行中记录返回 409。
2. **归属前置**：所有阅卷接口从 JWT 取当前教师，要求角色 `TEACHER` 且 `exam.publisher_id == 当前教师 id`；不存在、非本人统一 404（防止探测）。
3. **发布后冻结**：`grade()` 在锁内按 `release_status == PUBLISHED` 直接返回 409“成绩已发布，不能修改”。
4. **状态由答案记录重算**：每次评分成功后在同一事务内读取该记录全部 `answer_record`，由 `GradingScoreCalculator` 重算状态与成绩，不信任客户端状态/分数。
5. **人工题不得绕过**：交卷时所有人工题（包括空白作答）一律 `PENDING_MANUAL`；只有教师显式评分（允许 0 分）后才变为 `GRADED_MANUAL`。
6. **发布前双重校验**：`release()` 同时校验 `pendingManualCount == 0`、`gradedManualCount == manualQuestionCount`、派生 `grading_status == COMPLETED`、存储 `release_status == READY`，缺一返回 409。
7. **批量发布单事务**：`releaseAll()` 对全部已交卷记录 `ORDER BY id FOR UPDATE` 后逐条判断；就绪才发布，未就绪记录进入 `skippedRecordIds`，不因其它记录跳过而中断，也不留下事务外部分发布。
8. **并发串行化**：评分/单份发布/批量发布均对 `exam_record` 加行锁 `SELECT ... FOR UPDATE`，并使用 `READ_COMMITTED` 隔离级别，保证锁内读取到其它事务已提交的最新评分/发布结果。
9. **学生可见性由发布状态决定**：`StudentExamService.statusInfo()` 的 `published` 需满足 `release_status=PUBLISHED` 且（无人工题或 `grading_status=COMPLETED`）；未发布时 result/history 分数字段强制 null，review 返回 409。

## 4. 不变量

- 任意含人工题记录：`release_status=PUBLISHED` ⇒ `grading_status=COMPLETED` 且全部人工题 `GRADED_MANUAL`。
- 任意已交卷记录：`total_score = objective_score + subjective_score`（两位小数），且等于全部 `answer_record.score` 之和（或为空的未发布中间态由自动交卷流程决定）。
- 发布后的 `exam_record` 分类字段、答案记录分数、评语不再被普通阅卷接口修改。
- `grading_audit` 仅在从 `PENDING_MANUAL → GRADED_MANUAL` 或评分/评语发生实际变化时新增；相同评分与评语的重复请求不新增审计。
- 纯客观题记录不出现在阅卷中心概览中，不被批量发布阻塞，也不允许人工评分接口修改（已自动发布，返回 409）。