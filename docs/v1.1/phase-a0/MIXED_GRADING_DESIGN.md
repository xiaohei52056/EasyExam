# 考易通 EasyExam V1.1 混合阅卷与成绩发布设计

- 适用阶段：V1.1 Phase A0（设计定稿）；A3 实现
- 目标：在保留 V1.0“3 种客观题交卷即出分”行为的前提下，支持“自动判分 + 人工阅卷”混合考试，明确阅卷状态、成绩发布、学生可见性、统计导出与并发幂等规则
- 状态声明：本文件为设计规范，A1/A2 尚未实现人工阅卷；A3 完成后以真实 HTTP + MySQL 测试结果为准

---

## 1. 核心问题与设计选择

V1.0 的隐含前提是：**交卷 = 自动阅卷完成 = 成绩可立即查询**。引入 `SHORT/MEDIA/CODE` 后，这个前提被打破，必须拆成三个独立事实：

1. **答卷状态**：学生是否已交卷（`exam_record.status`，保持 V1.0 不变）。
2. **阅卷状态**：所有题目是否已有分数（`exam_record.grading_status` + `answer_record.grading_status`）。
3. **发布状态**：成绩是否允许学生查看（`exam_record.release_status`）。

设计选择：

| 决策点 | 方案 | 理由 |
|---|---|---|
| 是否修改 `exam_record.status` 枚举 | **不修改**，仍为 `IN_PROGRESS / SUBMITTED / TIMEOUT_SUBMITTED` | 保持 V1.0 幂等、历史、超时逻辑与测试不变 |
| 纯客观题试卷交卷后是否仍需教师发布 | **不需要**：自动 `AUTO_COMPLETED + PUBLISHED` | 完全兼容 V1.0“交卷即出分”，不增加教师操作 |
| 含主观题试卷交卷后学生能否立即看分 | **不能**：`PENDING_MANUAL/GRADING + NOT_READY/READY` 时成绩字段隐藏 | 避免学生看到“客观题分”被误认为最终成绩，避免部分答案泄露 |
| 阅卷完成后是否自动发布 | **不自动**：进入 `READY`（待发布），由教师确认发布 | 教师可复核、可批量发布，符合教学场景 |
| 成绩发布后能否改分 | **不允许**（V1.1） | 避免已发布成绩变动引起争议；如需改分走后续版本“撤回发布/重新发布”设计 |
| 未作答主观题是否让教师逐份打 0 | **交卷时系统自动计 0** | 减少无意义操作，规则透明可审计（`grader_comment` 写明系统原因） |

---

## 2. 状态模型

### 2.1 枚举定义

**`exam_record.grading_status`（交卷后有效；`IN_PROGRESS` 时为 NULL）**

| 值 | 含义 | 进入条件 |
|---|---|---|
| `AUTO_COMPLETED` | 全自动阅卷完成（无人工题） | 交卷时快照中不存在 `gradingMode=MANUAL` 的题 |
| `PENDING_MANUAL` | 待人工阅卷（尚无人打分） | 含人工题且至少 1 道人工题 `PENDING_MANUAL`，且尚无已打分人工题 |
| `GRADING` | 阅卷中（已打部分人工题） | 已至少完成 1 道人工题打分，但仍有 `PENDING_MANUAL` |
| `COMPLETED` | 全部阅卷完成 | 所有 `answer_record.grading_status` 均为 `AUTO_GRADED` 或 `GRADED_MANUAL` |

**`exam_record.release_status`**

| 值 | 含义 | 学生能否看成绩/答题详情 |
|---|---|---|
| `NOT_READY` | 阅卷未完成，不可发布 | 否 |
| `READY` | 阅卷完成，等待教师发布 | 否 |
| `PUBLISHED` | 成绩已发布 | 是（按发布后 DTO 返回） |

**`answer_record.grading_status`**

| 值 | 含义 |
|---|---|
| `AUTO_GRADED` | 自动判分（SINGLE/MULTIPLE/JUDGE/FILL），交卷时写入最终分数 |
| `PENDING_MANUAL` | 人工题型已作答，等待教师打分 |
| `GRADED_MANUAL` | 人工题型已完成给分（教师打分，或未作答系统自动计 0） |

### 2.2 迁移默认值与历史兼容（重要）

| 记录类型 | `grading_status` | `release_status` | `subjective_score` | `released_at` |
|---|---|---|---|---|
| V1.0 已交卷/超时交卷记录 | `AUTO_COMPLETED` | `PUBLISHED` | `0.00` | 回填为 `submit_time` |
| V1.0 进行中记录 | `NULL` | `NOT_READY` | `0.00` | `NULL` |
| V1.1 新记录（纯客观） | 交卷后 `AUTO_COMPLETED` | 交卷后 `PUBLISHED` | `0.00` | 交卷时间 |
| V1.1 新记录（含人工题） | 交卷后 `PENDING_MANUAL` 或 `COMPLETED`（人工题全未作答时） | `NOT_READY`（同左） | `0.00` | `NULL` |

代码兼容规则：历史快照/旧测试数据中若 `releaseStatus == null` 视为 `PUBLISHED`；若 `gradingStatus == null` 且已交卷且汇总字段非空，视为 `AUTO_COMPLETED`。新建记录必须显式写值，不依赖默认。

### 2.3 状态流转

```text
IN_PROGRESS (grading_status=NULL, release_status=NOT_READY)
   │ 手动交卷 / 超时自动交卷（沿用 V1.0 行锁 + 幂等）
   ▼
交卷判分：逐题自动判分 AUTO 题型；人工题型：有作答→PENDING_MANUAL，未作答→GRADED_MANUAL(0 分，系统)
   │
   ├─ 无 MANUAL 题目 ─────────────► grading_status=AUTO_COMPLETED, release_status=PUBLISHED（立即出分）
   │
   └─ 有 MANUAL 题目
        ├─ 仍有人工题 PENDING_MANUAL 且无人已打分 → PENDING_MANUAL, NOT_READY
        ├─ 仍有人工题 PENDING_MANUAL 且已有人工打分 → GRADING, NOT_READY
        └─ 无 PENDING_MANUAL（人工题全未作答自动 0）→ COMPLETED, READY
                 │
                 ▼ 教师逐题打分（每次事务内重算）
        仍有 PENDING_MANUAL → GRADING, NOT_READY（首次打分后）
        全部完成 → COMPLETED, READY
                 │
                 ▼ 教师发布（单份或批量，行锁 + 幂等）
        release_status=PUBLISHED, released_at=now, released_by=teacherId
```

> `AUTO_COMPLETED` 与 `COMPLETED` 均代表“阅卷完成”，区别仅在于是否包含人工题；不可逆（V1.1 已发布后不改分）。

---

## 3. 交卷与重算算法

### 3.1 提交答卷（扩展 `StudentExamService.submit`）

保持 V1.0 的结构：`SELECT ... FOR UPDATE` 锁 `exam_record` → 若已提交直接返回已有结果（幂等）→ 判断是否超时 → 事务内逐题判分 → 汇总更新 `exam_record`。

V1.1 变化点：

1. 逐题读取快照项 `gradingMode`（缺失按题型推导）：
   - `AUTO`：沿用 `StudentAnswerGrader` 并扩展 `FILL`；写 `score`、`is_correct`、`grading_status='AUTO_GRADED'`；
   - `MANUAL`：按是否作答写 `PENDING_MANUAL` 或 `GRADED_MANUAL`（0 分、系统评语），不依赖旧 `answer` 判分。
2. 汇总（与 3.2 共用 `recalculateRecord(recordId)`）：
   - `objectiveScore = Σ AUTO 题 score`
   - `subjectiveScore = Σ MANUAL 题 score`
   - `totalScore = objectiveScore + subjectiveScore`
   - `correctCount = Σ (已作答 && score == question_score)`（人工题满分计入；`FILL` 部分分不计入）
   - `wrongCount = Σ (已作答 && score < question_score)`
   - `unansweredCount = Σ 未作答`
   - `questionCount` 保持快照题数
3. 设置 `grading_status`：
   - 无人工题 → `AUTO_COMPLETED`，`release_status='PUBLISHED'`，`released_at=submitTime`，`released_by=NULL`；
   - 含人工题 → 统计 `PENDING_MANUAL` 数：`=0` → `COMPLETED + READY`；`>0` 且已打分数为 0 → `PENDING_MANUAL + NOT_READY`；否则 `GRADING + NOT_READY`。
4. 幂等：重复提交（含并发）直接返回首次结果，不重算、不改 `submit_time`、不重置人工打分；逻辑与 V1.0 Day 3-F 一致。

### 3.2 人工打分（新增 `ManualGradingService.grade`）

事务伪代码：

```text
@Transactional
GradeResult grade(examId, recordId, questionId, teacherId, score, comment):
    exam = requireExamOwnedBy(teacherId, examId)            // 不存在/非本人 → 404
    record = examRecordMapper.selectForUpdate(recordId)     // 行锁
    require(record.examId == examId)                        // 否则 404
    require(record.status in (SUBMITTED, TIMEOUT_SUBMITTED))// IN_PROGRESS → 409
    require(record.releaseStatus != PUBLISHED)               // 已发布 → 409「成绩已发布，不能修改」
    item = snapshotItem(record.paperSnapshot, questionId)   // 不存在 → 404
    require(gradingMode(item) == MANUAL)                     // 否则 400「该题不支持人工阅卷」
    require(0 <= score <= item.score, scale <= 2)            // 否则 400
    require(score == item.score || comment 非空 1..1000)     // 否则 400
    answer = answerRecordMapper.select(recordId, questionId)
    answer.score = score
    answer.isCorrect = (score == item.score) ? 1 : 0
    answer.gradingStatus = 'GRADED_MANUAL'
    answer.gradedBy = teacherId
    answer.gradedAt = now()
    answer.graderComment = comment (trim)
    answerRecordMapper.updateById(answer)
    recalculateRecord(record)                                // 同 3.1 汇总规则
    // 根据剩余 PENDING_MANUAL 数设置 GRADING / COMPLETED + READY
    return toDetail(record)
```

- **幂等/可修改**：发布前允许教师重复修改某题得分与评语（覆盖写入，重新汇总）；同一请求重复提交结果一致。
- **未作答自动 0 分的题**（`graded_by IS NULL`）教师仍可在发布前修改为实际得分（例如误判为未作答或学生补传场景不存在，但保留修正能力）；打分后 `graded_by=teacherId`。
- **评语必填规则**：未满分必须写评语；满分可空；评语清理首尾空白，最长 1000 字符。

### 3.3 单个答卷发布（`releaseRecord`）

```text
@Transactional
releaseRecord(examId, recordId, teacherId):
    exam = requireExamOwnedBy(teacherId, examId)
    record = selectForUpdate(recordId); require(record.examId == examId)
    require(record.status in (SUBMITTED, TIMEOUT_SUBMITTED))
    if record.releaseStatus == PUBLISHED: return existing（幂等 200）
    require(record.gradingStatus in (AUTO_COMPLETED, COMPLETED))  // 否则 409「仍有主观题未完成阅卷」
    record.releaseStatus = PUBLISHED
    record.releasedAt = now()
    record.releasedBy = teacherId
    update(record); return detail
```

### 3.4 批量发布（`releaseExamResults`）

`POST /api/exams/{examId}/release-results`：

- 校验考试归属；对每个 `status in (SUBMITTED, TIMEOUT_SUBMITTED)` 且 `gradingStatus in (AUTO_COMPLETED, COMPLETED)` 且 `releaseStatus IN (NOT_READY, READY)` 的记录执行发布；
- 单事务逐个 `SELECT ... FOR UPDATE` 更新，返回 `{examId, releasedCount, skippedPendingCount, alreadyPublishedCount}`；
- 重复调用幂等：已发布记录计入 `alreadyPublishedCount`，不修改 `released_at/released_by`；
- 存在未完成阅卷记录时**不阻塞**其他已完成记录的发布，但响应中明确 `skippedPendingCount`，前端需二次确认并展示提示。

---

## 4. 学生可见性矩阵

| 接口 | 记录状态 | `releaseStatus` | 返回行为 |
|---|---|---|---|
| `GET /api/student/exams`（大厅） | 任意 | 任意 | 状态仍按 V1.0 规则（NOT_STARTED/AVAILABLE/IN_PROGRESS/SUBMITTED/ENDED），不暴露分数 |
| `GET /api/student/exam-records/{id}`（答题恢复） | IN_PROGRESS | NOT_READY | 返回题目（含新题型字段）与学生已保存作答；不返回答案/评分要点 |
| | 已交卷 | 任意 | 409「考试已结束，不能继续答题」（保持 V1.0） |
| `PUT .../answers`（保存答案） | IN_PROGRESS 且未超时 | NOT_READY | 允许；绑定附件；超时/已交卷返回 409 |
| `POST .../submit` | 任意 | 任意 | 沿用 V1.0 幂等交卷；返回体新增 `gradingStatus`、`releaseStatus`、`subjectiveScore`；未发布时分数/统计字段按规则脱敏（见下） |
| `GET .../result`（成绩） | 已交卷 | `NOT_READY` / `READY` | **HTTP 200 但隐藏分数**：`gradingStatus`、`releaseStatus`、`hasManualQuestions=true`、`questionCount` 正常返回；`objectiveScore/subjectiveScore/totalScore/correctCount/wrongCount/unansweredCount` 返回 `null`；前端显示“阅卷中/待发布” |
| | 已交卷 | `PUBLISHED` | 返回完整成绩（`objectiveScore + subjectiveScore = totalScore`） |
| | IN_PROGRESS | — | 409（保持 V1.0：未交卷先查成绩返回 409；已超时则先自动交卷再走上述规则） |
| `GET .../review`（历史答题详情） | 已交卷 | `NOT_READY` / `READY` | 409「成绩尚未开放」（不返回任何答案/解析） |
| | 已交卷 | `PUBLISHED` | 200，返回逐题答案、参考答案/评分要点、得分、人工评语；V1.0 的字段非空校验继续保留 |
| `GET /api/student/history`（成绩中心） | 已交卷/超时 | 任意 | 返回记录列表，新增 `gradingStatus`、`releaseStatus`、`subjectiveScore`；未发布记录分数与对错统计为 `null`，前端显示“待阅卷/待发布” |
| `GET /api/student/exams/{examId}`（考试详情） | 任意 | 任意 | 保持 V1.0，不新增分数信息 |

> 脱敏实现要求：使用独立 DTO 或 `@JsonInclude` 不够——必须是 Service 层显式把未发布记录的分数/统计字段置 `null`，并补充 `StudentDtoSecurityTest` 断言。

---

## 5. 教师端可见性与阅卷工作台

| 接口 | 说明 |
|---|---|
| `GET /api/grading/exams` | 阅卷中心考试列表：仅返回当前教师且 `manual_question_count > 0` 或存在人工题记录的考试；字段：`examId, examTitle, subjectName, status, endTime, manualQuestionCount, manualTotalScore, recordCount, submittedCount, pendingManualCount, gradingCount, completedCount, readyToReleaseCount, publishedCount, unreleasedCount` |
| `GET /api/exams/{examId}/records` | 原有筛选参数不变，新增 `gradingStatus`、`releaseStatus` 查询参数；返回行新增 `subjectiveScore`、`gradingStatus`、`releaseStatus`；未发布记录的 `totalScore` 可展示给教师（教师可见真实得分） |
| `GET /api/exams/{examId}/records/{recordId}` | 答卷详情新增 `subjectiveScore`、`gradingStatus`、`releaseStatus`、`releasedAt`、`releasedBy`、`pendingManualCount`；逐题新增 `gradingMode`、`answerText`、`answerJson`、`attachments`、`gradingStatus`、`gradedBy`、`gradedAt`、`graderComment`、`answerConfig`（教师可见参考答案/评分要点） |
| `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade` | 人工打分（3.2），请求 `{score, comment}`，返回更新后的 `ExamRecordDetail` |
| `POST /api/exams/{examId}/records/{recordId}/release` | 单个答卷发布（3.3），返回 `ExamRecordDetail` |
| `POST /api/exams/{examId}/release-results` | 批量发布已完成阅卷的答卷（3.4） |

权限规则：全部要求 `ROLE_TEACHER` 且考试 `publisher_id == 当前教师`；不存在/非本人统一 404；学生调用 403；未登录 401。教师只能看到自己考试下学生的附件（下载接口同样校验）。

---

## 6. 统计与 CSV 导出规则

### 6.1 统计接口（`GET /api/exams/{examId}/statistics`）

- 原有字段全部保留：`examId, examTitle, paperTotalScore, recordCount, submittedCount, unsubmittedCount, timeoutCount, avgScore, maxScore, minScore, passScore, excellentScore, passRate, excellentRate, scoreBuckets, questions`。
- 新增字段：`publishedCount`（已发布成绩的已交卷人数）、`pendingGradingCount`（待人工阅卷/阅卷中人数）、`readyToReleaseCount`（阅卷完成待发布人数）、`manualQuestionCount`（快照中人工题数量）。
- 分母规则：
  - `recordCount` 仍为全部考试记录数；`submittedCount` 仍为已交卷（含超时）人数；
  - `avgScore/maxScore/minScore/passRate/excellentRate/scoreBuckets` 仅统计 `releaseStatus='PUBLISHED'` 的已交卷记录；`publishedCount=0` 时均值与比率为 `null`、分数段 count 全为 0（保持“无数据不用 0 冒充”）；
  - 纯客观考试（V1.0 及 V1.1 无人工题）所有已交卷记录均 `PUBLISHED`，`publishedCount == submittedCount`，结果与 V1.0 完全一致。
- 单题统计 `questions[]`：
  - 仅统计已发布记录中已交卷的 `answer_record`；
  - `answeredCount`：有作答（人工题有内容/附件/代码）的记录数；
  - `correctCount`：`is_correct=1`（满分）的记录数；`FILL` 部分分不计入 correct；人工题按教师打分后 `is_correct`（仅满分=1）；
  - `correctRate = correctCount / answeredCount × 100`，两位小数，`answeredCount=0` 返回 `null`；
  - `type` 支持 7 种题型；前端 ECharts 的题型颜色/图例按 7 类展示。

### 6.2 CSV 导出（`GET /api/exams/{examId}/records/export`）

- **纯客观考试（无人工题）**：完全保持 V1.0 固定 10 列表头与行规则，现有 `GradeCsvWriterTest` 不改。
- **含人工题考试**：在固定 10 列后追加 4 列，共 14 列：

```text
考试名称,学生姓名,学生成绩,试卷总分,正确题数,错误题数,未答题数,考试状态,开始时间,交卷时间,客观题得分,主观题得分,阅卷状态,成绩发布状态
```

| 列 | 规则 |
|---|---|
| 学生成绩 | 已发布：`total_score`；未发布：空 |
| 正确题数/错误题数/未答题数 | 已发布：真实值；未发布：空 |
| 考试状态 | 沿用 `已交卷 / 超时交卷 / 进行中` |
| 客观题得分 | 已出分（含未发布）可输出；`IN_PROGRESS` 为空 |
| 主观题得分 | 已发布或阅卷完成的记录输出；未完成阅卷为空 |
| 阅卷状态 | `IN_PROGRESS`→`进行中`；`AUTO_COMPLETED`→`已自动阅卷`；`PENDING_MANUAL`→`待阅卷`；`GRADING`→`阅卷中`；`COMPLETED`→`阅卷完成` |
| 成绩发布状态 | `NOT_READY`→`未就绪`；`READY`→`待发布`；`PUBLISHED`→`已发布` |

- 追加列同样套用文本字段清理与公式注入防护（以 `= + - @` 或前导空白后跟危险字符开头的文本加单引号前缀）。
- 实现方式：保留 `GradeCsvWriter` 既有 `HEADER` 与写行方法不动，新增带人工题表头的重载方法；`GradeCsvExportService` 根据考试 `manual_question_count > 0` 选择表头与列数。

---

## 7. 并发、幂等与一致性

| 场景 | 处理 |
|---|---|
| 学生并发重复交卷 | 沿用 V1.0：`SELECT ... FOR UPDATE` 行锁；第二次直接返回首次结果，不重复判分 |
| 教师并发打分同一题 | 对 `exam_record` 行加锁串行化；后到请求覆盖前到得分（发布前允许修改）；重算结果一致 |
| 打分与发布并发 | 发布同样锁 `exam_record`；若先发布，打分请求看到 `PUBLISHED` 返回 409；若先打分，发布看到最新得分 |
| 重复调用发布 | 幂等：已 `PUBLISHED` 直接返回 200 与既有结果，不修改 `released_at/released_by` |
| 重复调用打分 | 幂等：相同分数/评语重复提交结果一致 |
| 打分事务失败 | 事务回滚，`answer_record` 与 `exam_record` 汇总保持一致（汇总永远由 `recalculateRecord` 在事务内重算，不做增量加减） |
| 已发布后改分 | 409「成绩已发布，不能修改」；本版本不提供撤回发布 |
| 历史记录兼容 | 旧记录 `releaseStatus=PUBLISHED`、`gradingStatus=AUTO_COMPLETED`、`subjectiveScore=0`；旧 review 判定继续有效 |

---

## 8. 边界与验收测试矩阵（A3）

1. 纯客观卷：交卷后 `AUTO_COMPLETED + PUBLISHED`，学生 result/review 立即可用；统计、CSV、幂等与 V1.0 一致（回归）。
2. 含 `SHORT` 卷：
   - 正常作答 → 交卷 `PENDING_MANUAL + NOT_READY`；学生 result 分数为 null；review 409；统计不计入均分；CSV 对应列显示“待阅卷”。
   - 教师部分打分 → `GRADING`；全部打分 → `COMPLETED + READY`；发布 → `PUBLISHED`；学生 result 得分 = 客观 + 主观；review 200 显示评语。
   - 未作答 `SHORT` → 交卷自动 0 分，若这是唯一人工题则 `COMPLETED + READY`。
3. `FILL` 部分分：`PER_BLANK` 下得分和 `is_correct`、`correctCount/wrongCount` 统计口径正确。
4. 越权：非本人考试教师调用打分/发布/附件下载 404；学生调用打分/发布 403；其他学生下载附件 404。
5. 并发/幂等：重复发布、发布后打分 409、重复提交不重置人工打分。
6. 兼容：V1.0 旧快照（无 `gradingMode/answerConfig`）可正常统计、导出、review；既有 44 个单测通过。