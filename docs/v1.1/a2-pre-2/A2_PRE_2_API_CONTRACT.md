# A2-PRE-2 教师人工阅卷与成绩发布 API 契约

- 基础地址（本地）：`http://127.0.0.1:8080`
- 认证：`Authorization: Bearer <JWT>`；教师接口要求角色 `TEACHER`
- 统一响应：`{ "code": 0, "message": "success", "data": ... }`；业务异常返回非 0 `code` 与对应 HTTP 状态码
- 安全约定：所有权限基于 JWT 当前用户；**不读取客户端传入的 teacherId/publisherId/最终成绩/状态字段**
- 本阶段不开发教师阅卷页面；以下为后端契约

## 1. 教师阅卷概览

`GET /api/grading/exams`

- 权限：`TEACHER`；只返回当前教师 `publisher_id` 名下的考试
- 过滤：包含人工题的考试（`manual_question_count > 0` 或快照含 SHORT/MEDIA/CODE）；纯客观题考试不返回
- 返回：`data: GradingExamSummary[]`

```json
{
  "examId": 299,
  "examTitle": "A2-PRE-2 人工阅卷与发布验收考试 218973",
  "subjectName": "Vue 与微信小程序开发",
  "status": "PUBLISHED",
  "endTime": "2026-12-17T20:30:18",
  "manualQuestionCount": 3,
  "manualTotalScore": 50.00,
  "recordCount": 4,
  "submittedCount": 4,
  "pendingManualCount": 0,
  "gradingCount": 1,
  "completedCount": 3,
  "readyToReleaseCount": 0,
  "publishedCount": 3,
  "unreleasedCount": 1
}
```

统计口径：`recordCount` 为该考试全部记录（含进行中），其余统计只统计已交卷记录（`SUBMITTED` / `TIMEOUT_SUBMITTED`）；`readyToReleaseCount` 是未发布且 `READY` 的记录数；`unreleasedCount` 是已交卷但未发布记录数。所有数字实时从 `exam_record` / 快照计算。

## 2. 阅卷记录列表（扩展现有接口）

`GET /api/exams/{examId}/records`

新增 query 参数：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `gradingStatus` | string | 可选：`AUTO_COMPLETED` / `PENDING_MANUAL` / `GRADING` / `COMPLETED` / `ALL`；非法值 400 |
| `releaseStatus` | string | 可选：`NOT_READY` / `READY` / `PUBLISHED` / `ALL`；非法值 400 |

保留已有参数：`page`（默认1）、`size`（默认10，最大100）、`keyword`（学生姓名/账号）、`status`、`minScore`、`maxScore`、`sortBy`、`order`。

返回 `PageResult<ExamRecordView>`，每行新增字段：`subjectiveScore`、`gradingStatus`、`releaseStatus`、`releasedAt`、`releasedBy`。不包含密码、Token、答案、标准答案。

权限：考试不存在或不属于当前教师 → 404。

## 3. 教师阅卷详情（扩展现有接口）

`GET /api/exams/{examId}/records/{recordId}`

- 权限：考试归属当前教师且记录属于该考试；否则 404
- 题目/标准答案/解析全部来自该记录冻结的 `paper_snapshot`，不读取当前题库最新版本
- 新增返回字段（`ExamRecordDetail`）：
  - `subjectiveScore`、`gradingStatus`、`releaseStatus`、`releasedAt`、`releasedBy`
  - `pendingManualCount`、`manualQuestionCount`、`manualTotalScore`
- 每道题（`ExamRecordQuestion`）新增：`answerText`、`answerJson`、`attachments`（JSON 仅返回附件元数据 `fileKey/kind/originalName/contentType/sizeBytes`）、`gradingStatus`、`gradedBy`、`gradedAt`、`graderComment`、`answerConfig`、`answered`
- **未评分人工题**：`score` 与 `isCorrect` 返回 `null`（不返回 0，避免误判）；`gradingStatus` 为 `PENDING_MANUAL` 或 `GRADED_MANUAL`
- 自动题已评分：`score`、`isCorrect` 有值
- 进行中记录：`score/isCorrect` 为 `null`

## 4. 人工评分 / 修改评分

`PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`

请求体（未知字段拒绝，400）：

```json
{
  "score": 11.50,
  "comment": "调整：论述部分略弱。"
}
```

字段规则：

| 字段 | 规则 |
| --- | --- |
| `score` | 必填；0 ≤ score ≤ 该题快照满分；最多 2 位小数；统一 HALF_UP 保留 2 位；null/负数/越界/超过两位小数 → 400 |
| `comment` | 可选/null/空串允许；`trim` 后最长 1000 字符；拒绝 HTML/脚本标签（含 `<!--`）及除 `\n\r\t` 外的控制字符 → 400 |

业务校验与错误：

| 场景 | HTTP 状态 |
| --- | --- |
| 未登录 | 401 |
| 学生/非教师 | 403 |
| 考试不存在或不属于当前教师 | 404 |
| 记录不存在或不属于该考试 | 404 |
| 题目不在快照 / 答题记录不存在 | 404 |
| 记录未交卷 | 409 |
| 记录已发布 | 409 |
| 自动阅卷题型（SINGLE/MULTIPLE/JUDGE/FILL） | 400 |
| 参数不合法 | 400 |

行为：

- 仅允许 `SHORT` / `MEDIA` / `CODE`；首次评分写答案分数、评语、`graded_by/graded_at`、`GRADED_MANUAL`，写 `grading_audit`（`old_score=null`）
- 未发布前修改：更新分数/评语并写审计（`old_score=原分`、`new_score=新分`、`comment_changed`、`comment_summary`）
- 重复相同分数且规范化评语相同：幂等 200，不写审计、不改评分时间
- 事务内 `SELECT ... FOR UPDATE` 锁记录行，`READ_COMMITTED` 读取最新答案后全量重算总分与状态
- 返回更新后的 `ExamRecordDetail`

## 5. 单份发布成绩

`POST /api/exams/{examId}/records/{recordId}/release`

无请求体。

- 校验顺序：教师身份 → 考试归属（404）→ 记录存在且已交卷（404/409）→ 已发布则幂等返回详情 → 无人工题 409 → 人工题未全部 `GRADED_MANUAL` 409 → 阅卷状态非 `COMPLETED` 或发布状态非 `READY` 409
- 成功：`release_status=PUBLISHED`，写 `released_at`（服务端时间，秒级）与 `released_by=当前教师id`；返回 `ExamRecordDetail`
- 重复发布：200，`releasedAt` 不变
- 并发发布：记录行锁串行化，只发布一次

## 6. 批量发布成绩

`POST /api/exams/{examId}/release-results`

无请求体；单事务。

返回 `BatchReleaseResult`：

```json
{
  "examId": 299,
  "submittedCount": 4,
  "releasedCount": 1,
  "alreadyPublishedCount": 2,
  "skippedPendingCount": 1,
  "releasedRecordIds": [703],
  "alreadyPublishedRecordIds": [700, 701],
  "skippedRecordIds": [702]
}
```

规则：

- 仅处理已交卷记录（按 id 升序）；每条独立检查是否就绪
- 已发布记录计入 `alreadyPublishedRecordIds`（幂等，不改 `releasedAt`）
- 未满足全部人工题评分/`COMPLETED`/`READY` 的记录计入 `skippedRecordIds`，保持未发布，不中断其它就绪记录
- 任何写入失败整个事务回滚，不产生不可追溯的部分发布；非法考试/非本人 404

## 7. 教师阅卷附件下载

`GET /api/grading/attachments/{fileKey}`

- 权限：`TEACHER`；服务层同时校验：文件 `status=BOUND` 且未删除 → `answer_attachment` 绑定存在且与文件 `bound_record_id/bound_question_id` 一致 → 所属记录已交卷且 `grading_status ∈ {PENDING_MANUAL, GRADING, COMPLETED}` → 考试归属当前教师 → 题目在该记录快照中且类型为 `MEDIA` → 答案记录 `grading_status ∈ {PENDING_MANUAL, GRADED_MANUAL}`
- 成功：200 文件流，`Content-Type` 取文件元数据并重新安全校验，`Content-Disposition: attachment; filename*=UTF-8''...`，`X-Content-Type-Options: nosniff`
- 其他教师/非本考试/未绑定/已删除/非法 key：404；学生：403；未登录：401
- 通用 `GET /api/files/{fileKey}` **保持上传者本人访问策略不放宽**；本人 200，他人 404

## 8. 学生接口行为（不改变路径，只加固发布判断）

| 接口 | 未发布 | 已发布 |
| --- | --- | --- |
| `GET /api/student/exam-records/{id}/result` | 200，`releaseStatus` 反映 `NOT_READY/READY`，`totalScore/objectiveScore/subjectiveScore/correctCount/wrongCount/unansweredCount` 均为 null | 200，返回真实分数与统计 |
| `GET /api/student/history` | 该记录总分/统计 null，不含标准答案/评语/参考规则 | 返回真实总分 |
| `GET /api/student/exam-records/{id}/review` | 409（未发布或人工题未全部评分完成） | 200，返回题目、学生答案、标准答案/参考、解析、人工题得分、评语、附件元数据 |
| 其他学生访问他人记录 result/review | 404 | 404 |

纯客观题（无人工题）交卷后仍为 `AUTO_COMPLETED/PUBLISHED`，学生可直接查看成绩与答题详情；旧 V1.0 记录沿用原字段兼容逻辑。

## 9. 错误响应示例

```json
{
  "code": 409,
  "message": "仍有主观题未完成阅卷，不能发布",
  "data": null
}
```

常见提示：`仅教师可访问阅卷接口`、`考试不存在`、`考试记录不存在`、`该题不支持人工阅卷`、`评分不能为空`、`得分不能超过该题满分`、`评语不能包含 HTML 或脚本内容`、`成绩已发布，不能修改`、`成绩尚未就绪，不能发布`。