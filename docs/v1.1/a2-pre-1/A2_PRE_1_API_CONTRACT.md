# 考易通 EasyExam V1.1 A2-PRE-1 API 合约

> 适用：学生端七题型后端基础能力（学生试卷、保存答案、交卷、成绩、历史详情、附件）
> 基础路径：`/api/student`、`/api/files`
> 统一响应：成功 `{ "code": 200, "message": "OK", "data": ... }`；失败 `{ "code": <HTTP 状态码>, "message": "...", "data": null }`。
> 认证：`Authorization: Bearer <JWT>`；学生接口仅 `STUDENT` 可访问，教师访问返回 403。

---

## 1. 本阶段接口变动总览

**未新增端点**。在既有端点上扩展 DTO / 协议 / 行为：

| 方法与路径 | 变动 |
|---|---|
| `GET /api/student/exams` | 摘要新增 `gradingStatus/releaseStatus`（仅已交卷记录返回） |
| `GET /api/student/exams/{examId}` | 无字段变化；沿用 V1.0 |
| `POST /api/student/exams/{examId}/start` | 显式初始化安全发布状态；返回扩展后的 `StudentPaper` |
| `GET /api/student/exam-records/{recordId}` | 返回扩展后的 `StudentPaper`；进行中记录纠正不安全状态 |
| `PUT /api/student/exam-records/{recordId}/answers` | 支持七题型统一保存协议、未知字段拒绝、MEDIA 附件绑定 |
| `POST /api/student/exam-records/{recordId}/submit` | FILL 自动判分、人工题待阅卷、安全发布、幂等 |
| `GET /api/student/exam-records/{recordId}/result` | 未发布时分数/计数为 `null`，返回 200 |
| `GET /api/student/exam-records/{recordId}/review` | 未发布明确 409「成绩尚未开放」；已发布扩展七题型详情 |
| `GET /api/student/history` | 未发布记录分数/计数为 `null`，返回 200 |
| `POST/GET/DELETE /api/files...` | 无接口签名变化；MEDIA 绑定调用内部文件服务，教师读学生附件仍 404 |

---

## 2. 学生试卷题目 DTO：`StudentPaperQuestion`

答题页（`start` 与 `GET /exam-records/{id}`）中的每道题：

| 字段 | 类型 | 说明 |
|---|---|---|
| `questionId` | number | 题目 ID |
| `type` | string | `SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE` |
| `content` | string | 题干 |
| `options` | array | `[{key, text}]`；仅选择题/判断题有值 |
| `score` | number | 本题分值（快照） |
| `sortOrder` | number | 排序 |
| `selectedAnswer` | string \| null | 旧三题型兼容：学生已选答案（FILL/主观题为 null） |
| `answered` | boolean | 是否已作答（服务端按题型语义判定） |
| `gradingMode` | string | `AUTO` 或 `MANUAL` |
| `answerConfig` | object \| null | 白名单投影配置（见下表）；旧三题型为 null；配置非法时 null |
| `answerText` | string \| null | 学生已保存的文本（SHORT/MEDIA/CODE） |
| `answerJson` | object \| null | 学生已保存的结构化答案（FILL `{blanks:[...]}`；MEDIA `{attachmentKeys:[...]}`；CODE `{language:"..."}`） |
| `attachments` | array | 已绑定附件元数据 `[{fileKey,kind,originalName,contentType,sizeBytes}]`，不含存储路径/上传者 |
| `gradingStatus` | string \| null | 题目阅卷状态：`AUTO_GRADED` / `PENDING_MANUAL` |

### 2.1 `answerConfig` 安全白名单

| 题型 | 允许字段 |
|---|---|
| SINGLE / MULTIPLE / JUDGE | `answerConfig` 为 `null`（选项仍由 `options` 字段返回） |
| FILL | `version`、`blankCount`、`blanks: [{no, ignoreCase}]`、`scoring`、`whitespaceMode` |
| SHORT | `version`、`minWords`、`maxWords`、`maxLength: 5000` |
| MEDIA | `version`、`instruction`、`allowedKinds`、`maxCount`、`maxFileSizeMb`、`textRequired`、`maxTextLength` |
| CODE | `version`、`languages`、`starterCode`、`ioExamples`、`maxLength: 20000` |

**绝对不返回**：`acceptAnswers`、`referenceAnswer`、`rubric`、`storedPath`、标准答案、解析、教师备注、未发布成绩。

---

## 3. 保存答案请求与响应

### 3.1 请求：`PUT /api/student/exam-records/{recordId}/answers`

```json
{
  "answers": [
    { "questionId": 101, "answer": "B" },
    { "questionId": 102, "answer": "A,C" },
    { "questionId": 103, "answer": "true" },
    { "questionId": 104, "answerJson": { "blanks": [ { "no": 1, "value": " Spring Boot " }, { "no": 2, "value": "自动阅卷" } ] } },
    { "questionId": 105, "answerText": "简答题作答文本" },
    { "questionId": 106, "answerText": "说明文字", "attachmentKeys": ["f_xxx"] },
    { "questionId": 107, "answerJson": { "language": "java" }, "answerText": "public class Main {}" }
  ]
}
```

顶层与条目字段限制：

| 字段 | 类型 | 约束 |
|---|---|---|
| `answers` | array | 必填、非空、≤100 条；同一 `questionId` 不得重复 |
| `questionId` | number | 必填；必须属于当前考试快照 |
| `answer` | string | ≤255；仅 SINGLE/MULTIPLE/JUDGE 使用 |
| `answerText` | string | ≤20000；SHORT/MEDIA/CODE 使用（SHORT 另限 ≤5000 且遵守 minWords/maxWords） |
| `answerJson` | object | FILL/MEDIA/CODE 的严格结构 |
| `attachmentKeys` | array<string> | ≤10；仅 MEDIA；key 不得重复，不得跨题复用 |

**未知字段拒绝**：顶层、`answers[]` 条目、FILL `blanks[]`、CODE `answerJson` 中任何未声明字段（包括 `score/gradingStatus/correctAnswer/gradedBy/isCorrect/totalScore` 等）反序列化即失败 → 400「请求体格式错误」/ 具体业务消息。

### 3.2 各题型请求示例与规则

#### SINGLE / MULTIPLE / JUDGE
```json
{ "answers": [ { "questionId": 101, "answer": "B" } ] }
```
- SINGLE：合法选项 key，必须属于该题选项。
- MULTIPLE：仅接受合法选项集合（逗号分隔），不允许重复选项，选项必须属于该题。
- JUDGE：合法判断值（`true` / `false`）。
- 不允许同时提交 `answerText/answerJson/attachmentKeys`；传空 `answer` 视为清除作答。

#### FILL
```json
{ "answers": [ { "questionId": 104, "answerJson": { "blanks": [
  { "no": 1, "value": " Spring Boot " },
  { "no": 2, "value": "自动阅卷" }
] } } ] }
```
- 只接受 `answerJson.blanks`；`answer`/`answerText`/`attachmentKeys` 必须为空。
- `blanks` 必须是数组，每项仅 `no`（整数）与 `value`（字符串）；`no` 范围 1..`blankCount` 且不重复；单空值 ≤200 字符；不 trim（保留原始空白供判分规则处理）。
- 保存时按快照配置补齐完整空列表；全部空值视为清除作答（删除答题记录）。
- 部分空也可提交；越界/重复/非整数/非字符串均 400。

#### SHORT
```json
{ "answers": [ { "questionId": 105, "answerText": "我的简答内容" } ] }
```
- 只接受 `answerText`；拒绝 `answer`/`answerJson`/`attachmentKeys`。
- Unicode strip 后保存到 `answer_text`；空串清除作答。
- 长度 ≤5000 且 ≤`maxWords`（>0 时生效）、≥`minWords`（>0 时生效）。
- 保存后题目状态 `PENDING_MANUAL`，不自动判分、不返回参考答案。

#### MEDIA
```json
{ "answers": [ { "questionId": 106, "answerText": "说明文字", "attachmentKeys": ["f_abc123"] } ] }
```
- 只接受 `answerText + attachmentKeys`；`answer` 非空 400；`answerJson` 400；`attachmentKeys` 只能使用已上传 `fileKey`（禁止本地路径/URL/存储路径）。
- `textRequired=true` 时文字必填；文字长度 ≤`maxTextLength`；`answerText` 为空或纯空白按未填写处理。
- 附件数量 1..min(`maxCount`,3)（若存在文字可 0 附件）；无附件且无文字（空附件+空文字）视为清除作答；有文字但 0 附件 400「多媒体作答题至少需要上传 1 个附件」。
- 附件校验：本人上传、状态 `TEMP` 或已绑定本题的 `BOUND`（幂等复用）；kind ∈ `allowedKinds`；单文件 ≤ `maxFileSizeMb` 且 ≤FileKind 上限（IMAGE 5MB / AUDIO 10MB / VIDEO 20MB / DOC 10MB）；本题合计 ≤60MB；本场考试其他题+本题 ≤200MB；同请求跨题重复 key 400。
- 成功写入：`answer_json={"attachmentKeys":[...]}`、`answer_text=trimmed|null`、题目与记录维持 `PENDING_MANUAL`；旧附件若不再使用则解绑回 `TEMP` 并清空 `bound_record_id/bound_question_id`，不删物理文件。

#### CODE
```json
{ "answers": [ { "questionId": 107, "answerJson": { "language": "java" }, "answerText": "public class Main {}" } ] }
```
- 只接受 `answerJson={"language":"..."}` + `answerText`；拒绝 `answer`/`attachmentKeys`；`answerJson` 严格仅 `language` 字段。
- `language` 必须属于配置 `languages`（大小写按配置精确匹配）；`answerText` strip 后 1–20000 字符；同时空/清空视为清除作答。
- 只保存文本，不编译、不执行；保存后 `PENDING_MANUAL`。

### 3.3 保存响应：`StudentAnswerSaveResult`

```json
{
  "recordId": 2,
  "status": "IN_PROGRESS",
  "savedCount": 7,
  "answeredCount": 7,
  "answers": [
    { "questionId": 101, "selectedAnswer": "B", "answered": true, "type": "SINGLE", "answerText": null, "answerJson": null, "attachmentKeys": [] },
    { "questionId": 104, "selectedAnswer": null, "answered": true, "type": "FILL", "answerText": null, "answerJson": { "blanks": [ { "no": 1, "value": " Spring Boot " }, { "no": 2, "value": "自动阅卷" } ] }, "attachmentKeys": [] }
  ]
}
```
- 仅回显学生自己的作答；重复保存同一答案幂等；保存失败不修改既有答案与附件绑定。

---

## 4. 开始/恢复与交卷/成绩响应

### 4.1 `start` / `paper`
`data` 为 `StudentExamPaper`：`recordId/examId/examTitle/status/startTime/deadline/remainingSeconds/durationMinutes/totalScore/questions[]`（`questions` 使用 `StudentPaperQuestion`）。
- 新纯客观记录内部初始：`gradingStatus=AUTO_COMPLETED, releaseStatus=PUBLISHED`。
- 新含人工题记录初始：`gradingStatus=PENDING_MANUAL, releaseStatus=NOT_READY`。

### 4.2 `submit` / `result` / `history` 的 `StudentResult`

| 字段 | 类型 | 说明 |
|---|---|---|
| `recordId/examId/examTitle/status/startTime/deadline/submitTime/questionCount` | - | 基础信息 |
| `gradingStatus` | string | `PENDING_MANUAL` / `AUTO_COMPLETED` 等 |
| `releaseStatus` | string | `PUBLISHED` / `NOT_READY` |
| `hasManualQuestions` | boolean | 快照是否含 SHORT/MEDIA/CODE |
| `subjectiveScore` | number \| null | 未发布为 `null` |
| `objectiveScore` | number \| null | 未发布为 `null` |
| `totalScore` | number \| null | 未发布为 `null` |
| `correctCount/wrongCount/unansweredCount` | number \| null | 未发布为 `null` |

- 纯客观交卷：`status=SUBMITTED, gradingStatus=AUTO_COMPLETED, releaseStatus=PUBLISHED`，`submitTime` 与 `releasedAt` 同值（截断到秒）。
- 含人工题交卷：`status=SUBMITTED, gradingStatus=PENDING_MANUAL, releaseStatus=NOT_READY`，`result`/`history`/`submit` 返回 200 但分数与计数为 `null`；内部 `objective_score/subjective_score/total_score` 已落库但不公开。
- `history` 为 `PageResult<StudentResult>`。

### 4.3 `review`：`StudentReviewDetail`
- 未交卷：409「尚未交卷」；未阅卷/未发布：409「成绩尚未开放」，不返回题目/答案/解析。
- 已发布返回：
```json
{
  "recordId": 4, "examId": 102, "examTitle": "...", "studentName": "...",
  "totalScore": 40, "earnedScore": 40, "correctCount": 2, "wrongCount": 0, "unansweredCount": 0, "questionCount": 2,
  "submitTime": "...", "reviewStatus": "PUBLISHED",
  "subjectiveScore": 0.00, "gradingStatus": "AUTO_COMPLETED", "releaseStatus": "PUBLISHED",
  "questions": [
    {
      "questionId": 104, "questionNo": 2, "questionType": "FILL", "questionContent": "...",
      "options": [], "studentAnswer": null, "correctAnswer": "...", "isCorrect": false,
      "earnedScore": 10.00, "totalScore": 20.00, "analysis": "...", "answerStatus": "ANSWERED",
      "gradingMode": "AUTO", "answerText": null,
      "answerJson": { "blanks": [ { "no": 1, "value": " spring   boot " }, { "no": 2, "value": "错答" } ] },
      "attachments": [],
      "blankResults": [
        { "no": 1, "studentValue": " spring   boot ", "correct": true, "acceptedAnswers": ["Spring Boot"] },
        { "no": 2, "studentValue": "错答", "correct": false, "acceptedAnswers": ["自动阅卷"] }
      ],
      "gradingStatus": "AUTO_GRADED", "graderComment": null, "gradedAt": null
    }
  ]
}
```

---

## 5. 错误码与权限规则

| HTTP | 场景示例 |
|---|---|
| 400 | 请求体未知字段（`请求体格式错误`）；题号重复/外题；字段混用；FILL 格式/范围/重复/超 200；SHORT 超长/字数不足/附带附件；CODE 语言不允许/超 20000；MEDIA 重复 key/类型不符/大小超限/本题超 60MB/本场超 200MB/无附件仅文字；多选重复选项 |
| 401 | 未登录或 JWT 失效 |
| 403 | 非学生访问 `/api/student/**`（`仅学生可访问`）；教师读学生附件 404（不泄露存在性） |
| 404 | 考试不存在；非本人考试记录（读取/保存/交卷/结果/详情统一 404）；文件不存在、非本人上传或已删除；跨学生绑定 key |
| 409 | 未到/已过考试时间；已交卷后保存（`本场考试已交卷，答案已锁定`）；超时已自动交卷；未发布/未阅卷查 review（`成绩尚未开放`）；FILL/题目配置异常；附件已绑定他人/已引用/删除保护；已发布记录交卷幂等（返回既有结果，不报错） |
| 500 | 试卷快照数据异常/序列化失败等内部异常 |

权限矩阵（学生接口）：

| 资源 | 本人 | 其他学生 | 教师 |
|---|---|---|---|
| 考试记录（paper/save/submit/result/review） | 允许（按状态机） | 404 | 403 |
| 本人 TEMP/BOUND 附件读取 | 200 | 404 | 404 |
| 绑定 TEMP 附件到本人 MEDIA 答案 | 允许（校验归属） | 404 | 403 |
| 删除已绑定附件 | 409 | 404 | 404 |

---

## 6. 旧客户端兼容规则

1. 旧三题型请求 `{questionId, answer}` 保持可用；旧 DTO 构造器保留，新增字段在旧场景为 `null`/空数组/默认兼容值。
2. 旧记录（`releaseStatus` 为空）若快照无人工题，按 `PUBLISHED/AUTO_COMPLETED` 展示成绩与 review；含人工题但状态为空则保守 `NOT_READY`。
3. 旧 `review` 响应字段不变，仅追加新字段；旧记录不返回 `blankResults`/新附件列表时为 null/空数组。
4. 旧快照无 `answerConfig` 的旧题型继续使用 V1.0 判分，不映射为 FILL；FILL 缺配置时 409 受控异常而非静默 0 分。
5. 纯客观新考试行为与 V1.0 一致（交卷即出分并可查 review），仅多了 `gradingStatus/releaseStatus` 显式字段。