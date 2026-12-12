# Day 3-D 前置实现审计：学生历史答题详情

- 项目：考易通 EasyExam
- 日期：2026-12-12
- 基线：D3-C 代码 `6b525e3`，文档 `a7e6bab`
- 前置状态：Day 3-A PASS、Day 3-B PASS、Day 3-C PASS
- 审计方式：只读检查现有源码、数据库结构、真实数据与接口契约，不修改代码/库

## 1. 审计结论摘要

| 问题 | 结论 |
|---|---|
| 是否已有学生历史答题详情接口 | 没有 |
| 现有成绩接口能否直接扩展 | 不建议；会破坏汇总接口的安全边界与响应契约 |
| 是否需要新增接口 | 需要，新增 `GET /api/student/exam-records/{recordId}/review` |
| 是否需要数据库变更 | **不需要** |
| 现有数据能否支撑详情 | 能：`exam_record.paper_snapshot` + `answer_record` 已包含全部展示数据 |
| 是否需要重新阅卷 | 不需要；详情只读取已落库的 `answer_record.is_correct/score` |
| 是否存在“阅卷完成”字段 | 无独立字段；以记录状态 + 交卷时间 + 汇总字段完整性判断 |
| 学生端现有页面入口 | 历史考试 → 成绩页；成绩页无答题详情入口，需要新增 |

## 2. 现有接口与代码位置

### 2.1 学生接口

| 接口 | 代码位置 | 现有语义 |
|---|---|---|
| `GET /api/student/exams` | `StudentExamController.listExams` → `StudentExamService.listExams` | 考试大厅，返回已发布考试与当前学生状态 |
| `GET /api/student/exams/{examId}` | `StudentExamController.exam` → `StudentExamService.detail` | 考试详情，不含题目内容 |
| `POST /api/student/exams/{examId}/start` | `StudentExamController.start` → `StudentExamService.start` | 开始考试，生成 `exam_record` 与空 `answer_record`，返回不含答案的试卷 |
| `GET /api/student/exam-records/{recordId}` | `StudentExamController.paper` → `StudentExamService.paper` | 恢复进行中考试，返回题目内容但不含标准答案/解析 |
| `PUT /api/student/exam-records/{recordId}/answers` | `StudentExamController.saveAnswers` → `StudentExamService.saveAnswers` | 保存本人答案，不接收分值/正确答案 |
| `POST /api/student/exam-records/{recordId}/submit` | `StudentExamController.submit` → `StudentExamService.submit` | 手动交卷，自动阅卷 |
| `GET /api/student/exam-records/{recordId}/result` | `StudentExamController.result` → `StudentExamService.result` | 成绩汇总，不含逐题内容 |
| `GET /api/student/history` | `StudentExamController.history` → `StudentExamService.history` | 当前学生已交卷记录，分页汇总 |

### 2.2 相关 DTO

| DTO | 字段范围 | 是否含答案/解析 |
|---|---|---|
| `StudentExamSummary` | 考试时间、状态、记录 ID、剩余时间 | 否 |
| `StudentExamDetail` | 考试说明、试卷名、课程、时间、状态 | 否 |
| `StudentExamPaper` + `StudentPaperQuestion` | 题目内容、选项、分值、`selectedAnswer`、`answered` | 否 |
| `StudentAnswerSaveResult` + `StudentSavedAnswer` | 已保存题目 ID、`selectedAnswer`、`answered` | 否 |
| `StudentResult` | 总分、客观分、正确/错误/未答、时间 | 否 |

现有 DTO 的安全边界由 `StudentDtoSecurityTest` 覆盖：`StudentPaperQuestion` 序列化后没有 `answer`、`correctAnswer`、`analysis`、`paperSnapshot`；`StudentResult` 没有逐题字段。

## 3. 现有数据字段与来源

### 3.1 `exam_record`

| 字段 | 用途 |
|---|---|
| `id` | 记录 ID，详情接口路径参数 |
| `exam_id` / `student_id` | 关联考试与学生，归属校验核心 |
| `paper_id` / `paper_snapshot` | 开考时冻结的题目、选项、标准答案、解析、分值、顺序 |
| `status` | `IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED` |
| `start_time` / `deadline` / `submit_time` | 时间信息；`submit_time` 是已交卷标志之一 |
| `objective_score` / `total_score` | 已阅卷得分汇总 |
| `correct_count` / `wrong_count` / `unanswered_count` / `question_count` | 已阅卷题数汇总 |

### 3.2 `answer_record`

| 字段 | 用途 |
|---|---|
| `exam_record_id` + `question_id` | 唯一键，定位某场记录某道题 |
| `question_type` | 题型快照 |
| `answer` | 学生答案；空字符串表示未作答 |
| `is_correct` | 真实阅卷结果：1 正确，0 错误/未答 |
| `score` | 本题真实得分 |
| `question_score` | 本题分值快照 |

### 3.3 `paper_snapshot`

`PaperSnapshotItem` 已包含：

- `questionId`、`type`、`content`、`options`、`answer`、`analysis`、`difficulty`、`score`、`sortOrder`。

因此详情所需的题目内容、题型、选项、标准答案、解析、题目总分、顺序全部可从快照读取；学生答案、判题结果、本题得分从 `answer_record` 读取。

### 3.4 当前真实数据样例

`exam=25` 的两条记录：

| 记录 | 学生 | 状态 | 总分 | 对/错/未答 |
|---|---|---|---|---|
| 26 | 李同学 | SUBMITTED | 100 | 5/0/0 |
| 27 | 王同学 | SUBMITTED | 60 | 3/1/1 |

记录 27 的 `answer_record` 已包含：单选正确、多选错误（`A,B`，正确 `A,B,D`）、判断题正确、单选未答。可直接用于真实详情展示和正确/错误/未作答三种状态验证。

## 4. 交卷、阅卷完成与成绩开放判断

### 4.1 当前实现

`StudentExamService.gradeAndSubmit(record, now, timeout)` 在同一个 `@Transactional` 中：

1. 读取 `record.paper_snapshot`；
2. 逐题读取/补齐 `answer_record`；
3. 用 `StudentAnswerGrader.isCorrect` 计算 `is_correct`、`score`；
4. 写 `answer_record`；
5. 设置 `exam_record.status`、`submit_time`、`objective_score`、`total_score`、正确/错误/未答/题数；
6. 更新 `exam_record`。

`submit()` 与超时 `result()` 都走该方法。也就是说，正常业务中：

```text
SUBMITTED / TIMEOUT_SUBMITTED
  => 阅卷已在同一事务内完成
  => submit_time、total_score、correct_count 等已落库
```

### 4.2 没有独立 `review_status` 字段

数据库没有“阅卷完成/成绩开放”独立字段，也没有人工发布成绩工作流。本阶段沿用：

- `status IN (SUBMITTED, TIMEOUT_SUBMITTED)`；
- `submit_time IS NOT NULL`；
- `total_score`、`objective_score`、`correct_count`、`wrong_count`、`unanswered_count`、`question_count` 均非空。

全部满足才认为“已交卷且阅卷完成、成绩开放”。任一不满足返回 409，不返回任何题目/答案/解析。

这样既不修改数据库，也能对异常/半完成数据保持拒绝，而不是把不完整记录当成可查看详情。

### 4.3 进行中/超时边界

- `IN_PROGRESS`：详情接口直接 409“成绩尚未开放”，**不触发自动交卷**，避免查看详情产生副作用。
- 已过 `deadline` 但尚未交卷：仍按 `IN_PROGRESS` 拒绝；自动交卷仍由 `result`/`history`/`listExams` 原有逻辑处理。
- `TIMEOUT_SUBMITTED` 且汇总字段完整：允许查看，与正常交卷使用相同详情规则。

## 5. 身份与越权校验

现状：

- `SecurityConfig`：`/api/student/**` 仅 `STUDENT` 角色可访问；教师调用学生接口 403。
- `StudentExamService.requireStudent()` 从 `SecurityUtils.currentUser()` 取 JWT 用户，不读取前端 `studentId`。
- `getRecordForUpdate(recordId, studentId)` 同时按 `id` 和 `student_id` 查询；查不到统一 404“考试记录不存在”。
- `history()` 只查当前 `student_id`。

详情接口应复用同一套身份规则，但不使用 `FOR UPDATE`（只读）：

```text
WHERE id = :recordId AND student_id = :currentStudentId
```

其他学生记录与不存在记录统一 404，避免泄露记录是否存在。

## 6. 复用与新增决策

### 6.1 复用

- `requireStudent()`：JWT 身份与角色校验。
- `parseSnapshot()`：解析 `paper_snapshot`。
- `listAnswers(recordId)`：读取答题记录。
- `toResult` 的汇总字段口径。
- `StudentAnswerGrader` 的答案规范化只用于展示格式参考，**不重新判题**。
- 现有 `QuestionOption`、`PaperSnapshotItem` DTO。

### 6.2 新增

| 新增项 | 原因 |
|---|---|
| `StudentReviewDetail` DTO | 汇总 + 逐题详情；独立于 `StudentResult`，避免成绩接口泄露答案 |
| `StudentReviewQuestion` DTO | 题目内容、学生答案、标准答案、判题状态、得分、解析 |
| `StudentExamService.review(recordId)` | 归属 + 状态 + 阅卷完整性校验，组装详情 |
| `StudentExamController.review` | `GET /api/student/exam-records/{recordId}/review` |
| 小程序 `pages/review/review` | 详情展示页 |
| 成绩页“查看答题详情”按钮 | 历史考试 → 成绩 → 详情入口 |

### 6.3 不采用“扩展 result 接口”的原因

`StudentResult` 是成绩汇总 DTO，被提交、成绩查询、历史考试三处复用。若在其上加 `questions/correctAnswer/analysis`：

- 提交响应会立刻携带答案，违反“交卷前/成绩未开放禁止”的边界；
- 历史列表会变大，分页响应携带逐题内容；
- 现有 `StudentDtoSecurityTest` 与 D3-A/B/C 回归都会受影响。

因此新增独立只读接口，保持原接口完全不变。

## 7. 是否需要数据库变更

**不需要。**

理由：

1. 题目内容、选项、标准答案、解析、题目分值、顺序已在 `exam_record.paper_snapshot`。
2. 学生答案、是否正确、本题得分已在 `answer_record`。
3. 汇总分数、题数、交卷时间已在 `exam_record`。
4. 答题记录与考试记录已有唯一键和索引：`uk_answer_record (exam_record_id, question_id)`、`uk_exam_record_student (exam_id, student_id)`。
5. 增加 `review_status` 会引入新状态机和迁移，但没有人工阅卷/发布流程，属于无依据扩表。

本阶段不执行任何 DDL/DML 结构变更。测试数据只做临时夹具，验收后清理。

## 8. 前端审计

### 8.1 现有页面

| 页面 | 现状 |
|---|---|
| `pages/history/history` | 只显示已交卷记录，点击整卡进入成绩页 |
| `pages/result/result` | 显示总分、对/错/未答、交卷时间；**没有答题详情入口** |
| `pages/answer/answer` | 进行中答题；不能复用到详情，避免答案字段混入 |
| `pages/detail/detail` | 考试详情；无题目内容 |

### 8.2 新增方案

- 在 `pages/result/result` 增加“查看答题详情”按钮。
- 新增 `pages/review/review`：
  - 概览：考试名称、总分、实际得分、正确/错误/未答、交卷时间。
  - 逐题：序号、题型、题干、选项、我的答案、正确答案、判题状态、本题得分、解析。
  - 状态文字：`正确` / `错误` / `未作答`，不能只靠颜色。
  - 页面状态：加载中、加载失败、404 无权/不存在、409 成绩未开放、空题目、正常。
- 路由参数只传 `recordId`；所有权限由后端按 JWT 再校验，前端路由不能绕过。
- 不在前端静态配置、初始 data 或本地缓存写标准答案。

## 9. 测试策略

### 9.1 后端真实 HTTP

使用真实后端 + MySQL，新建临时考试与临时学生，覆盖：

- 本人已交卷：成功；
- 其他学生记录：404；
- 修改 `recordId`：404；
- 未登录：401；
- 不存在记录：404；
- 进行中：409；
- 已交卷但汇总字段不完整（模拟 `submit_time=NULL` 的异常记录）：409；
- 已阅卷且开放：成功；
- 超时自动交卷：成功；
- 教师调用学生接口：403。

### 9.2 数据正确性

- 单选正确、单选错误；
- 多选正确、多选错误；
- 判断正确；
- 未作答：`studentAnswer=""`、`answerStatus=UNANSWERED`、`isCorrect=null`、`earnedScore=0`；
- 超时交卷：与正常交卷同规则；
- 题目顺序与快照 `sortOrder` 一致；
- 逐题得分之和等于总分；
- 解析与快照一致；
- 不重新阅卷：核对提交前后 `answer_record` 不变。

### 9.3 答案泄漏

对真实 HTTP JSON 扫描：

- 考试大厅；
- 考试详情；
- 开始考试；
- 进行中答题；
- 恢复考试；
- 自动保存；
- 交卷前；
- 交卷后但未开放。

非 review 响应不得出现 `correctAnswer`、`analysis`、`paperSnapshot`、`standardAnswer`；`isCorrect`/`earnedScore` 只允许在 review 响应出现。

### 9.4 回归

- D3-A 46 项；
- D3-B 57 项；
- D3-C 43 项 HTTP/文件 + 21 项 UI/下载；
- Day 2 30 项，已知重复交卷时间 1 秒问题单独记录，不隐藏、不修改学生核心流程。

## 10. 实施边界

- 不修改自动阅卷算法、计时/超时规则、D3-A/B/C 语义。
- 不引入人工阅卷、人工发布成绩、WebSocket、Redis、新依赖。
- 不直接返回 `ExamRecord` / `AnswerRecord` / `paper_snapshot` 原始对象。
- 不新增数据库表/字段。
- 完成后停止在 D3-D 验收点，不进入 Day 3-F。
