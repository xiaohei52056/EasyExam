# 考易通 EasyExam V1.1 A2-PRE-1 发布状态安全与成绩脱敏规范

> 对应实现：`StudentExamService`（`start` / `paper` / `saveAnswers` / `gradeAndSubmit` / `submit` / `result` / `review` / `history` / `listExams` / `detail`）、`StudentResult`、`StudentExamSummary`、`StudentReviewDetail`
> 测试：`StudentExamServiceV11Test`、`StudentExamTimeoutTest`、`StudentReviewServiceTest`、真实 HTTP T02/T03/T08/T09/T10/T11/T12

---

## 1. 风险背景

A2-0 审计发现：

- `exam_record.release_status` 数据库默认值为 `PUBLISHED`；
- 新考试 `start()` 未显式写入 `releaseStatus`，含人工题的新考试在刚开始时即可能被数据库默认值标记为已发布；
- 学生 `result`/`history`/`review` 未检查发布状态，存在未阅卷提前泄露分数的风险。

本阶段**不新增迁移**，通过应用层在所有创建/恢复路径显式赋值，并在查询路径以 `releaseStatus` 为唯一发布门禁修复。

---

## 2. 状态初始化规则

依据试卷快照是否包含人工题（题型领域规则：`SHORT/MEDIA/CODE` 为人工题；`SINGLE/MULTIPLE/JUDGE/FILL` 为客观题）：

| 场景 | `grading_status` | `release_status` | `released_at` | `released_by` | `subjective_score` |
|---|---|---|---|---|---|
| 新纯客观考试 `start()` | `AUTO_COMPLETED` | `PUBLISHED` | `NULL` | `NULL` | `0.00` |
| 新含人工题考试 `start()` | `PENDING_MANUAL` | `NOT_READY` | `NULL` | `NULL` | `0.00` |
| 含人工题 `IN_PROGRESS` 记录读取/恢复（发现旧状态不安全时） | `PENDING_MANUAL` | `NOT_READY` | 不改 | 不改 | 不改 |
| 纯客观 `submit()` 首次交卷 | `AUTO_COMPLETED` | `PUBLISHED` | `submitTime` | `NULL` | `0.00` |
| 含人工题 `submit()` 首次交卷 | `PENDING_MANUAL` | `NOT_READY` | `NULL` | `NULL` | `0.00`（待人工打分） |
| 重复交卷 | 保持既有 | 保持既有 | 保持既有 | 保持既有 | 保持既有 |
| 超时自动交卷 | 同对应题型首次交卷规则 | 同左 | 纯客观=交卷时间；人工题=NULL | `NULL` | 同左 |
| 旧记录 `releaseStatus=null` 且快照无人工题 | 兼容为 `AUTO_COMPLETED` | 兼容为 `PUBLISHED` | 既有值 | 既有值 | 既有值 |
| 旧记录 `releaseStatus=null` 且含人工题 | 保守 `PENDING_MANUAL` | 保守 `NOT_READY` | 不公开 | — | — |

- `submitTime` 截断到秒，`released_at` 与纯客观 `submitTime` 同值（HTTP T09 DB 行实证两者一致）。
- 每道题 `answer_record.grading_status`：客观四类创建即 `AUTO_GRADED`；人工三类创建即 `PENDING_MANUAL`，交卷后人工题保持 `PENDING_MANUAL`、`score=0.00`、`is_correct=0`（计入已答，不自动判对错）。

---

## 3. 写入路径审计清单

| 路径 | 处理 |
|---|---|
| `start()` 新建记录 | 显式设置 5 个状态字段（见上表），不依赖 DB 默认值 |
| `start()` 已存在 `IN_PROGRESS` 记录 | `ensureInProgressStateSafe()` 纠正含人工题却为 `PUBLISHED` 的旧状态 |
| `paper()` 恢复答题 | 同上，读路径归一化后再构造 DTO |
| `saveAnswers()` 保存答案 | 不创建/不更新 `exam_record`（保持旧测试 `never().updateById` 约束），只维护 `answer_record`；已交卷/超时 409 |
| `submit()` 正常交卷 | `gradeAndSubmit()` 内幂等判断 + 记录状态统一落库 |
| 超时自动交卷（`history`/`detail`/`listExams` 触发） | 先 `FOR UPDATE` 锁记录并重查状态，再执行自动交卷，防并发重复 |
| 重复交卷 | 若已 `SUBMITTED`/`TIMEOUT_SUBMITTED` 直接 `toResult()` 返回，不重算、不写库 |
| 历史数据回填 | 本阶段未执行开发库回填；读取时按上表做空值兼容 |

---

## 4. 交卷与自动阅卷

- 纯客观考试（含 FILL）：客观三题型 + FILL 自动判分；全部完成即 `AUTO_COMPLETED + PUBLISHED + released_at=submitTime`，行为兼容 V1.0。
- 含人工题考试：客观分内部照常计算并落库，主观题统一 `PENDING_MANUAL` 且 `score=0.00`；整场保持 `PENDING_MANUAL + NOT_READY`，**不得**标记为 `AUTO_COMPLETED + PUBLISHED`。
- 含人工题交卷后内部 `exam_record` 仍落库 `objective_score/subjective_score/total_score` 供后续人工阅卷阶段使用；这些内部值不经未发布接口对外暴露。
- 幂等：重复提交直接返回既有结果；单测与真实 HTTP T10 验证两次提交 `submitTime`、DB 行各字段（含 `updated_at`）、`answer_record` 数量与分数完全不变。
- 并发：`history`/超时路径使用 `FOR UPDATE` 行锁；`StudentExamServiceV11Test` 覆盖重复提交幂等；未单独编写多线程 HTTP 压测脚本（见测试报告遗留项）。

---

## 5. 未发布成绩脱敏

### `result` / `history` / `submit`（`StudentResult`）

| 字段 | 已发布（PUBLISHED） | 未发布（NOT_READY） |
|---|---|---|
| `objectiveScore` | 实际值 | `null` |
| `totalScore` | 实际值 | `null` |
| `subjectiveScore` | 实际值 | `null` |
| `correctCount` | 实际值 | `null` |
| `wrongCount` | 实际值 | `null` |
| `unansweredCount` | 实际值 | `null` |
| `status` | 原状态 | 原状态（`SUBMITTED` 等） |
| `gradingStatus` | 实际值 | `PENDING_MANUAL` 等 |
| `releaseStatus` | `PUBLISHED` | `NOT_READY` |
| `questionCount` | 题目数 | 题目数 |
| `hasManualQuestions` | boolean | boolean |

- `result`/`history` 对未发布记录返回 **200 + 掩码**，保留列表/结果页渲染所需的状态与元信息；前端不得自行推断或展示分数。
- HTTP T08 实证：含人工题交卷后 `result` 中 `totalScore/objectiveScore/correctCount` 均为 `null`，`gradingStatus=PENDING_MANUAL`、`releaseStatus=NOT_READY`；DB 内部 `objective_score=20.00/subjective_score=0.00/total_score=20.00`，`released_at=NULL`。

### `review`

- 先校验记录属于本人（他人 404）→ 已交卷 → 阅卷汇总完整 → `releaseStatus == PUBLISHED`（含旧记录兼容规则）；任一不满足抛 409「成绩尚未开放」（未交卷 409「尚未交卷」），**不查询、不返回**标准答案、解析、逐空结果与人工评分详情。
- HTTP T08 实证：`reviewStatus=409`、`reviewMessage=成绩尚未开放`，响应体无题目/答案/解析字段。
- 已发布时正常返回七题型详情，旧记录（无 `releaseStatus`、无人工题）继续返回 V1.0 的 5 题详情（HTTP T02 `legacyReviewQuestions=5`）。

---

## 6. 安全验证证据汇总

| 验证点 | 证据 |
|---|---|
| 新含人工题开始状态 | 单测 + HTTP T03 DB `[PENDING_MANUAL, NOT_READY, NULL, 0.00]`；题目行：SINGLE/MULTIPLE/JUDGE/FILL `AUTO_GRADED`，SHORT/MEDIA/CODE `PENDING_MANUAL` |
| 新纯客观开始状态 | 单测 + HTTP T09 DB `[AUTO_COMPLETED, PUBLISHED, NULL]` |
| 人工题进行中/交卷后状态 | HTTP T08：交卷后 DB `[SUBMITTED, PENDING_MANUAL, NOT_READY, NULL, 20.00, 0.00, 20.00, 4, 3, 0]` |
| 未发布不泄露 | HTTP T08 result 掩码、review 409；单测覆盖 history/result/submit 掩码与 review 不查答案 |
| 纯客观正常交卷与 FILL 部分分 | HTTP T09：`AUTO_COMPLETED/PUBLISHED`，总分 30.00，correct=1/wrong=1/unanswered=0，`released_at == submit_time` |
| 重复交卷幂等 | HTTP T10：连续两次 40.00；DB 行前后完全一致（含 `updated_at`）；answer_record 仍 2 行 |
| 已交卷锁定 | HTTP T11：保存返回 409「本场考试已交卷，答案已锁定」 |
| 旧考试兼容 | HTTP T02：历史总分 80、`PUBLISHED`、review 5 题 |
| 配置异常不静默 | 单测：FILL 配置缺失/非法（含交卷路径）抛 409，不写 0 分 |
| 超时自动交卷 | 单测 `StudentExamServiceV11Test` / `StudentExamTimeoutTest`：含人工题超时保持 `PENDING_MANUAL/NOT_READY`，不加锁重查修复并发 |