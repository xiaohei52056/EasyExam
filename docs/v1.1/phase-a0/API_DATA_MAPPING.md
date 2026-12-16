# 考易通 EasyExam V1.1 API 与数据映射（API_DATA_MAPPING）

- 适用阶段：V1.1 Phase A0（契约设计）；A1~A4 按阶段实现
- 基线：V1.0 `docs/API_CONTRACT.md` v0.8 与真实代码（`easyexam-server`、`easyexam-web/src/api`、`easyexam-miniprogram/utils/api.js`）
- 原则：**只做增量扩展，不改变既有接口语义**；新增字段对旧客户端/旧测试可忽略；旧 3 题型的请求/响应保持原字段与取值

---

## 1. 通用约定（沿用 V1.0）

| 项 | 约定 |
|---|---|
| 基址 | 后端 `http://localhost:8080`，统一前缀 `/api` |
| 响应体 | `ApiResponse<T>`：`{ "code": int, "message": string, "data": T }`；`code=0` 成功，失败时 `code` 取 HTTP 状态码语义（400/401/403/404/409/413/500） |
| 认证 | `Authorization: Bearer <JWT>`；教师接口要求 `ROLE_TEACHER`，学生接口要求 `ROLE_STUDENT` |
| 分页 | 请求 `page`（≥1，默认 1）、`size`（1–100，默认 10）；响应 `PageResult`：`{page,size,total,records}` |
| 时间 | `yyyy-MM-dd HH:mm:ss`，`Asia/Shanghai`；业务只使用服务端时间 |
| JSON | 字段 `camelCase`；数据库列 `snake_case`；`answerConfig`/`answerJson` 在接口中为 JSON 对象（非转义字符串） |
| 幂等 | 交卷、发布成绩、人工打分重复调用幂等；交卷后保存答案 409 |
| 安全 | 学生接口除成绩发布后的 `review` 外不返回标准答案/参考答案/评分要点/`analysis`；跨学生/跨教师统一 404 |

### 1.1 V1.1 新增错误码/提示约定

| HTTP / code | 场景 |
|---|---|
| 400 | 题型不支持、`gradingMode` 与题型不匹配、`answerConfig` 校验失败、作答字段与题型不匹配、人工打分越界/缺评语/非人工题打分、非法筛选参数、附件类型不支持 |
| 401 | 未登录或 Token 过期/无效 |
| 403 | 角色不符（学生调教师接口、教师调学生接口） |
| 404 | 资源不存在、不属于当前教师/学生、附件不可见或非本人考试 |
| 409 | 状态冲突：交卷后修改答案、未交卷查成绩、成绩未发布查 review、对已发布记录打分/改分、发布时仍有未完成阅卷的答卷（单份发布时） |
| 413 | 上传文件超过大小上限 |
| 500 | 磁盘写入失败等服务器内部错误 |

---

## 2. V1.0 已实现接口与页面使用（现状基线）

### 2.1 认证与健康检查

| 方法 | 路径 | 角色 | 前端使用 |
|---|---|---|---|
| GET | `/api/health`、`/api/health/db` | 公开 | DashboardView（Stage 0 占位页） |
| POST | `/api/auth/login` | 公开 | Web LoginView、小程序 login |
| GET | `/api/auth/me` | 登录 | Web 路由守卫/顶部信息 |
| POST | `/api/auth/logout` | 登录 | Web 退出登录 |

### 2.2 教师端

| 方法 | 路径 | 说明 | Web 使用页面 |
|---|---|---|---|
| GET/POST | `/api/subjects` | 课程分页/新建 | SubjectView |
| GET/PUT/DELETE | `/api/subjects/{id}` | 课程详情/修改/逻辑删除 | SubjectView |
| GET/POST | `/api/questions` | 题库分页（`page,size,subjectId,type,keyword,status,difficulty`）/新建 | QuestionView、PaperView（选题） |
| GET/PUT/DELETE | `/api/questions/{id}` | 题目详情/修改/删除 | QuestionView |
| PATCH | `/api/questions/{id}/status?status=0|1` | 启停题目 | QuestionView |
| GET/POST | `/api/papers` | 试卷分页（`page,size,subjectId,status,title`）/新建 | PaperView |
| GET/PUT/DELETE | `/api/papers/{id}` | 试卷详情（含题目与答案，教师可见）/修改/删除 | PaperView |
| GET/POST | `/api/exams` | 考试分页（`page,size,subjectId,status,title`）/新建草稿 | ExamView、GradesView |
| GET/PUT | `/api/exams/{id}` | 考试详情/修改草稿 | ExamView |
| POST | `/api/exams/{id}/publish` | 发布并冻结快照 | ExamView |
| POST | `/api/exams/{id}/close` | 关闭考试 | ExamView |
| GET | `/api/exams/{examId}/records` | 成绩分页（`page,size,keyword,status,minScore,maxScore,sortBy,order`） | ExamView 抽屉、GradesView |
| GET | `/api/exams/{examId}/records/{recordId}` | 答卷逐题详情 | ExamView、GradesView |
| GET | `/api/exams/{examId}/records/export` | CSV 导出（同筛选参数，无分页） | ExamView、GradesView |
| GET | `/api/exams/{examId}/statistics` | 成绩统计 | GradeStatisticsPanel（ExamView/GradesView） |

### 2.3 学生端（小程序）

| 方法 | 路径 | 说明 | 小程序使用页面 |
|---|---|---|---|
| GET | `/api/student/exams` | 考试大厅（`StudentExamSummary[]`） | hall |
| GET | `/api/student/exams/{examId}` | 考试详情（不含题目/答案） | detail |
| POST | `/api/student/exams/{examId}/start` | 开始/继续考试，返回 `recordId` | detail |
| GET | `/api/student/exam-records/{recordId}` | 恢复答题（`StudentExamPaper`） | answer |
| PUT | `/api/student/exam-records/{recordId}/answers` | 批量保存答案（≤100 题/次） | answer |
| POST | `/api/student/exam-records/{recordId}/submit` | 提交答卷（行锁 + 幂等） | answer |
| GET | `/api/student/exam-records/{recordId}/result` | 成绩汇总（`StudentResult`） | result |
| GET | `/api/student/history` | 历史考试分页（`page,size`） | history |
| GET | `/api/student/exam-records/{recordId}/review` | 历史答题详情（`StudentReviewDetail`） | review |

---

## 3. V1.1 新增与扩展接口总表

| 阶段 | 方法 | 路径 | 角色 | 用途 | 主要页面 | 涉及表 |
|---|---|---|---|---|---|---|
| A1 | POST | `/api/files` | STUDENT | 上传附件（multipart：`file`、可选 `kind`） | media-answer（A2 起） | `file_object` |
| A1 | GET | `/api/files/{fileKey}` | STUDENT 本人 / 考试所属 TEACHER | 鉴权下载/预览附件 | media-answer、review、教师答卷详情 | `file_object`、`answer_attachment`、`exam_record` |
| A1 | DELETE | `/api/files/{fileKey}` | STUDENT 本人 | 取消未绑定临时附件 | media-answer | `file_object` |
| A1 | 扩展 | `/api/questions`、`/api/questions/{id}` | TEACHER | 7 种题型的创建/编辑/查询/启停/删除；`type` 筛选支持 7 种 | QuestionView、PaperView | `question` |
| A1 | 扩展 | `/api/papers`、`/api/exams/{id}/publish` | TEACHER | 试卷可选 7 种题；发布快照写入 `gradingMode`、`answerConfig`；`exam.manual_question_count/manual_total_score` 落库 | PaperView、ExamView | `paper_question`、`exam` |
| A2 | 扩展 | `PUT /api/student/exam-records/{recordId}/answers` | STUDENT | 支持 `answerText/answerJson/attachmentKeys` 保存与附件绑定 | answer、media-answer、code-answer | `answer_record`、`answer_attachment`、`file_object` |
| A2 | 扩展 | `GET /api/student/exam-records/{recordId}` | STUDENT | 题目增加 `gradingMode/answerText/answerJson/attachments`，支持恢复 7 种题型作答 | answer、media-answer、code-answer | `exam_record`、`answer_record`、`file_object` |
| A2 | 扩展 | `POST /api/student/exam-records/{recordId}/submit` | STUDENT | 7 题型自动/待人工分流；返回 `gradingStatus/releaseStatus/subjectiveScore`（未发布时掩码） | answer | `exam_record`、`answer_record` |
| A3 | GET | `/api/grading/exams` | TEACHER | 主观题阅卷中心考试列表与进度统计 | GradingCenterView、工作台待办 | `exam`、`exam_record`、`answer_record` |
| A3 | 扩展 | `GET /api/exams/{examId}/records` | TEACHER | 新增筛选 `gradingStatus/releaseStatus`；返回 `subjectiveScore/gradingStatus/releaseStatus` | GradingCenterView、ExamDetailView、GradesView | `exam_record` |
| A3 | 扩展 | `GET /api/exams/{examId}/records/{recordId}` | TEACHER | 返回长文本/代码/附件/人工评分/状态 | GradingCenterView、ExamDetailView、GradesView | `answer_record`、`answer_attachment`、`file_object` |
| A3 | PUT | `/api/exams/{examId}/records/{recordId}/answers/{questionId}/grade` | TEACHER | 人工打分 `{score, comment}` | GradingCenterView | `answer_record`、`exam_record` |
| A3 | POST | `/api/exams/{examId}/records/{recordId}/release` | TEACHER | 发布单份成绩 | GradingCenterView、ExamDetailView | `exam_record` |
| A3 | POST | `/api/exams/{examId}/release-results` | TEACHER | 批量发布已完成阅卷的成绩 | GradingCenterView、ExamDetailView | `exam_record` |
| A3 | 扩展 | `GET /api/exams/{examId}/statistics` | TEACHER | 新增发布/阅卷进度字段；指标仅统计已发布记录 | GradeStatisticsPanel | `exam_record`、`answer_record` |
| A3 | 扩展 | `GET /api/exams/{examId}/records/export` | TEACHER | 含人工题考试追加 4 列；纯客观卷保持 10 列 | ExamDetailView、GradesView | `exam_record`、`answer_record` |
| A3 | 扩展 | `GET /api/student/exam-records/{recordId}/result` | STUDENT | 未发布返回状态并掩码分数；发布后返回完整成绩含 `subjectiveScore` | result | `exam_record` |
| A3 | 扩展 | `GET /api/student/history` | STUDENT | 行增加 `gradingStatus/releaseStatus/subjectiveScore`（未发布掩码） | history | `exam_record` |
| A3 | 扩展 | `GET /api/student/exam-records/{recordId}/review` | STUDENT | 仅 `PUBLISHED` 可看；7 题型逐题详情、逐空结果、附件、代码、评语 | review | `exam_record`、`answer_record`、`answer_attachment`、`file_object` |
| A4 | GET | `/api/teacher/dashboard` | TEACHER | 教师工作台聚合数据 | DashboardView | `subject`、`question`、`paper`、`exam`、`exam_record` |
| A4 | GET | `/api/student/overview` | STUDENT | 小程序首页聚合（进行中/可参加/最近成绩） | home | `exam`、`exam_record` |
| A4 | POST | `/api/auth/change-password` | 登录用户 | 修改密码（旧密码校验 + BCrypt 重新哈希） | 顶部账户下拉 | `sys_user` |
| B1 | GET | `/api/student/wrong-book` | STUDENT | 错题本（已发布成绩中的错题） | wrong-book | `exam_record`、`answer_record`、`paper_snapshot` |

---

## 4. 核心 DTO 与字段映射

### 4.1 题目：`QuestionRequest` / `QuestionView` 扩展（A1）

| 字段 | 类型 | QuestionRequest | QuestionView | 说明 |
|---|---|---|---|---|
| `type` | string | 必填 | 返回 | 7 种之一 |
| `gradingMode` | string | 可选；不传由题型推导；传了必须匹配 | 返回 | `AUTO` / `MANUAL` |
| `answerConfig` | object/null | 按题型必填/可选 | 返回 | 结构见 `QUESTION_TYPE_SPEC.md` |
| `answer` | string | 旧 3 题型必填；新题型可空（服务端生成摘要） | 返回兼容摘要 | 见题型规范 3.1 |
| 其他既有字段 | — | 不变 | 不变 | subjectId、content、options、analysis、difficulty、defaultScore、status 等 |

请求示例（FILL）：

```json
{
  "subjectId": 1,
  "type": "FILL",
  "content": "Vue 3 中创建对象响应式数据的 API 是 ____，组合式函数从 ____ 中按需导入。",
  "options": null,
  "answer": "",
  "answerConfig": {
    "blanks": [
      { "no": 1, "acceptAnswers": ["reactive"], "ignoreCase": true },
      { "no": 2, "acceptAnswers": ["vue"], "ignoreCase": true }
    ],
    "scoring": "ALL_OR_NOTHING"
  },
  "analysis": "reactive 用于对象；组合式 API 从 vue 导入。",
  "difficulty": 2,
  "defaultScore": 4,
  "status": 1
}
```

### 4.2 快照：`PaperSnapshotItem` 扩展（A1）

| 字段 | 类型 | 变化 |
|---|---|---|
| `questionId, type, content, options, answer, analysis, difficulty, score, sortOrder` | — | 不变 |
| `gradingMode` | string | 新增；旧快照缺失按题型推导为 `AUTO` |
| `answerConfig` | object/null | 新增；旧快照缺失视为 null |

兼容实现建议：Java record 增加重载构造器（旧 9 参 → 新 11 参默认值），使现有测试 `new PaperSnapshotItem(...)` 无需修改即可编译；Jackson 反序列化缺失字段自然为 null。

### 4.3 学生答题恢复：`StudentPaperQuestion` 扩展（A2）

| 字段 | 类型 | 说明 |
|---|---|---|
| 既有 8 字段 | — | `questionId, type, content, options, score, sortOrder, selectedAnswer, answered` 不变 |
| `gradingMode` | string | `AUTO` / `MANUAL` |
| `answerText` | string/null | SHORT 正文 / CODE 源代码 / MEDIA 说明 |
| `answerJson` | object/null | FILL：`{blanks:[{no,value}]}`；CODE：`{language}`；MEDIA：`{"attachmentKeys":[...]}` |
| `attachments` | array | 已绑定附件元数据：`[{fileKey, kind, originalName, contentType, sizeBytes}]` |

`StudentExamPaper` 既有字段不变；`answeredCount/unansweredCount` 按 7 题型统一计算。

### 4.4 学生保存答案：`StudentAnswerSaveRequest` 扩展（A2）

请求体：

```json
{
  "answers": [
    { "questionId": 21, "answer": "B" },
    { "questionId": 22, "answer": "A,C" },
    { "questionId": 23, "answerJson": { "blanks": [{ "no": 1, "value": "reactive" }, { "no": 2, "value": "vue" }] } },
    { "questionId": 24, "answerText": "论述正文……" },
    { "questionId": 25, "answerText": "作品说明", "attachmentKeys": ["f_ab12", "f_cd34"] },
    { "questionId": 26, "answerJson": { "language": "JAVA" }, "answerText": "public class Main { ... }" }
  ]
}
```

逐题型字段映射：

| 题型 | 请求字段 | 数据库落点 | 校验 |
|---|---|---|---|
| SINGLE | `answer` | `answer_record.answer` | 必须是选项键之一 |
| MULTIPLE | `answer` | `answer_record.answer` | 规范化去重排序 |
| JUDGE | `answer` | `answer_record.answer` | 规范化 T/F |
| FILL | `answerJson.blanks[]` | `answer_json` | 空号合法、单值 ≤200 字符、空值规范化 |
| SHORT | `answerText` | `answer_text` | trim 后 ≤5000 字符；空串=清除作答 |
| MEDIA | `answerText`（可空）+ `attachmentKeys[]` | `answer_text` + `answer_json` + `answer_attachment` | 1–maxCount 个附件、kind 允许、归属 TEMP 且未绑定他处、总大小 ≤60MB；`answerText` ≤1000 |
| CODE | `answerJson.language` + `answerText` | `answer_json={"language":...}` + `answer_text` | 语言在允许集合；代码 trim 后 1–20000 字符（空串=清除作答） |

规则：
- 每次最多 100 项，`questionId` 不可重复，必须属于当前 `exam_record.paper_snapshot`；
- 题目题型与提交字段不匹配 → 400；
- 仅 `IN_PROGRESS` 且未过服务端 `deadline` 可保存；超时触发自动交卷并返回 409；
- 保存响应 `StudentAnswerSaveResult` 既有字段 `recordId, answeredCount, unansweredCount, answers, serverTime` 保留；`StudentSavedAnswer` 扩展为 `{questionId, type, answer, answerText, answerJson, attachmentKeys}`。

### 4.5 学生成绩：`StudentResult` 扩展（A3）

新增字段：`gradingStatus`、`releaseStatus`、`subjectiveScore`、`hasManualQuestions`。

| `releaseStatus` | `objectiveScore` | `subjectiveScore` | `totalScore` | `correctCount/wrongCount/unansweredCount` | 页面表现 |
|---|---|---|---|---|---|
| `NOT_READY` / `READY` | null | null | null | null | “阅卷中 / 待发布”，不展示分数，不展示“查看答题详情”入口（或点击提示成绩尚未开放） |
| `PUBLISHED` | 数值 | 数值 | 数值 = 客观 + 主观 | 数值 | 正常成绩页；`totalScore` 为最终成绩 |

- `hasManualQuestions`：快照中是否存在 `MANUAL` 题型。
- `status` 仍为 `SUBMITTED` / `TIMEOUT_SUBMITTED`；`startTime/deadline/submitTime/questionCount` 始终返回。
- 大厅 `StudentExamSummary` 增加可空的 `gradingStatus`、`releaseStatus`（仅 `SUBMITTED` 状态有意义），用于卡片文案“待阅卷/待发布/已出分”。

### 4.6 学生历史答题详情：`StudentReviewDetail/Question` 扩展（A3）

`StudentReviewDetail` 新增：`subjectiveScore`、`gradingStatus`、`releaseStatus`（成功时恒为 `PUBLISHED`；`reviewStatus` 继续为 `COMPLETED` 兼容旧客户端）。

`StudentReviewQuestion` 新增：

| 字段 | 类型 | 说明 |
|---|---|---|
| `gradingMode` | string | AUTO / MANUAL |
| `answerText` | string/null | SHORT 正文 / CODE 源码 / MEDIA 说明 |
| `answerJson` | object/null | FILL 学生各空 / CODE 语言 / MEDIA 附件键 |
| `attachments` | array | `[{fileKey, kind, originalName, contentType, sizeBytes}]`（仅本人可下载） |
| `blankResults` | array/null | 仅 FILL：`[{no, studentValue, correct, acceptedAnswers}]` |
| `gradingStatus` | string | `AUTO_GRADED` / `GRADED_MANUAL` |
| `earnedScore` / `totalScore` | number | 保持既有字段；人工题取 `answer_record.score` |
| `graderComment` | string/null | 教师评语（含“未作答，系统自动计 0 分”） |
| `gradedAt` | datetime/null | 人工打分/系统计 0 时间 |
| `correctAnswer` | string | 既有字段：旧 3 题型为规范答案；FILL 为“空1：a / b；空2：c”；SHORT/CODE 为参考答案摘要（`answerConfig.referenceAnswer`）；MEDIA 为 referenceAnswer 或说明 |
| `analysis` | string | 既有字段，题解 |
| `answerStatus` | string | `CORRECT` / `WRONG` / `UNANSWERED`；部分分 `FILL` 记 `WRONG`（`isCorrect=false`） |

### 4.7 教师成绩列表/详情：`ExamRecordView/Detail/Question` 扩展（A3）

- `ExamRecordView` 新增：`subjectiveScore`、`gradingStatus`、`releaseStatus`。
- `ExamRecordDetail` 新增：`subjectiveScore`、`gradingStatus`、`releaseStatus`、`releasedAt`、`releasedBy`、`pendingManualCount`；既有 `objectiveScore/totalScore` 对教师始终返回真实值（含未发布）。
- `ExamRecordQuestion` 新增：`gradingMode`、`answerText`、`answerJson`、`attachments`、`gradingStatus`、`gradedBy`、`gradedByUsername`、`gradedAt`、`graderComment`、`answerConfig`（含参考答案/评分要点，教师可见）。
- `GET /api/exams/{examId}/records` 新增查询参数：`gradingStatus`（`AUTO_COMPLETED/PENDING_MANUAL/GRADING/COMPLETED`）、`releaseStatus`（`NOT_READY/READY/PUBLISHED`）；与既有 `keyword/status/minScore/maxScore/sortBy/order` 可组合。`minScore/maxScore` 对未发布记录如何过滤：未发布记录分数为空，不参与分数区间命中（仅当未传分数条件时出现）。

### 4.8 人工打分与发布接口（A3）

**`PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`**

```json
{ "score": 8.5, "comment": "思路正确，缺少边界情况说明，扣 1.5 分。" }
```

响应：`ApiResponse<ExamRecordDetail>`（最新答卷详情与汇总）。错误：400（越界/缺评语/非人工题/小数位>2）、404（考试/记录/题目不属于本人或不存在）、409（进行中/已发布）。

**`POST /api/exams/{examId}/records/{recordId}/release`**

无请求体；响应 `ApiResponse<ExamRecordDetail>`；幂等：已发布返回 200 与既有结果；未完成阅卷 409。

**`POST /api/exams/{examId}/release-results`**

无请求体；响应：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "examId": 12,
    "releasedCount": 8,
    "skippedPendingCount": 2,
    "alreadyPublishedCount": 0
  }
}
```

**`GET /api/grading/exams`**

返回当前教师含人工题的考试摘要列表（分页可选：`page,size,keyword,status`）：

```json
{
  "examId": 12,
  "examTitle": "Vue 期末主观题综合考试",
  "subjectName": "Vue 3 前端开发",
  "status": "PUBLISHED",
  "endTime": "2026-12-20 12:00:00",
  "manualQuestionCount": 3,
  "manualTotalScore": 30.0,
  "recordCount": 10,
  "submittedCount": 10,
  "pendingManualCount": 4,
  "gradingCount": 2,
  "completedCount": 4,
  "readyToReleaseCount": 1,
  "unreleasedCount": 7,
  "publishedCount": 3
}
```

字段口径：`pendingManualCount` = 待阅卷（无任何已打分人工题）的答卷数；`gradingCount` = 阅卷中答卷数；`completedCount` = 阅卷完成答卷数（含已发布和待发布）；`readyToReleaseCount` = `COMPLETED + READY`；`unreleasedCount` = 已交卷但 `releaseStatus != PUBLISHED`；`publishedCount` = 已发布答卷数。

### 4.9 文件接口（A1/A2）

**`POST /api/files`**（`multipart/form-data`）

- 表单字段：`file`（文件）、`kind`（可选：`IMAGE/AUDIO/VIDEO/DOC`，服务端以实际文件类型为准）；
- 成功响应：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "fileKey": "f_3f2c1a9b8d7e4f60a1b2c3d4e5f60718",
    "kind": "IMAGE",
    "originalName": "实验截图.png",
    "contentType": "image/png",
    "sizeBytes": 183456,
    "url": "/api/files/f_3f2c1a9b8d7e4f60a1b2c3d4e5f60718"
  }
}
```

**`GET /api/files/{fileKey}?download=1`**

- 成功：二进制流（`Content-Type` 为服务端识别类型，`Content-Disposition` 默认 inline/附件按 kind，`download=1` 强制附件，`X-Content-Type-Options: nosniff`）；
- 错误：401/403（角色）/404（不存在或无权，统一 404 不泄露存在性）/410 可选（已清理）。

### 4.10 工作台与首页聚合（A4）

**`GET /api/teacher/dashboard`**

```json
{
  "teacherName": "张老师",
  "subjectCount": 2,
  "questionCount": 9,
  "questionTypeCounts": { "SINGLE": 5, "MULTIPLE": 2, "JUDGE": 2, "FILL": 0, "SHORT": 0, "MEDIA": 0, "CODE": 0 },
  "paperCount": 3,
  "examCount": 5,
  "publishedExamCount": 4,
  "ongoingExamCount": 1,
  "pendingGradingCount": 3,
  "readyToReleaseCount": 1,
  "recentExams": [
    {
      "examId": 12, "title": "Vue 期末主观题综合考试", "subjectName": "Vue 3 前端开发",
      "status": "PUBLISHED", "startTime": "2026-12-16 09:00:00", "endTime": "2026-12-20 12:00:00",
      "recordCount": 10, "submittedCount": 8, "pendingGradingCount": 3, "unreleasedCount": 5
    }
  ],
  "todoItems": [
    { "type": "GRADING", "count": 3, "link": "/grading?examId=12", "text": "有 3 份答卷待人工阅卷" },
    { "type": "RELEASE", "count": 1, "link": "/exams/12", "text": "有 1 份答卷已完成阅卷待发布" }
  ]
}
```

**`GET /api/student/overview`**

```json
{
  "studentName": "李同学",
  "ongoingExam": { "examId": 12, "recordId": 31, "examTitle": "Vue 期末主观题综合考试", "remainingSeconds": 1200, "deadline": "2026-12-16 11:00:00" },
  "availableCount": 1,
  "upcomingCount": 1,
  "publishedResultCount": 2,
  "pendingResultCount": 1,
  "latestResult": { "recordId": 29, "examId": 10, "examTitle": "单元测验", "totalScore": 86.0, "releaseStatus": "PUBLISHED", "submitTime": "2026-12-15 10:20:00" }
}
```

`ongoingExam` 无则 null；`latestResult` 无则 null；`pendingResultCount` 为已交卷但成绩未发布的记录数。

---

## 5. 页面与接口映射矩阵

### 5.1 教师端（Vue）

| 页面（路由） | 主要接口 | 说明 |
|---|---|---|
| 工作台 `/` | `GET /api/teacher/dashboard`、`GET /api/grading/exams`（待办跳转） | 聚合卡片 + 题型分布 + 最近考试表格 + 待办 |
| 课程管理 `/subjects` | `/api/subjects/**`（不变） | 仅视觉统一 |
| 题库管理 `/questions` | `/api/questions/**`（扩展 7 题型字段） | 题型动态表单；列表显示题型/评分方式 |
| 试卷管理 `/papers` | `/api/papers/**`、`GET /api/questions?subjectId=&status=1` | 选题支持 7 题型；显示人工题数与人工总分；预览（A4） |
| 考试管理 `/exams` | `/api/exams/**`、`POST /api/exams/{id}/publish`、`close` | 列表显示人工题信息与阅卷/发布状态 |
| 考试详情 `/exams/:id` | `GET /api/exams/{id}`、`/api/exams/{examId}/records`、`statistics`、`records/export`、`release-results`、`/api/grading/exams` | 概览、考生名单、阅卷进度、批量发布、导出 |
| 主观题阅卷中心 `/grading` | `GET /api/grading/exams`、`/api/exams/{examId}/records?gradingStatus=`、`GET .../records/{recordId}`、`PUT .../answers/{questionId}/grade`、`POST .../release`、`POST .../release-results` | 列表 → 答卷 → 逐题打分 → 发布 |
| 成绩分析 `/grades` | `/api/exams/{examId}/records`、`records/{recordId}`、`statistics`、`records/export` | 复用并适配新字段与 7 题型 |
| 班级与学生管理 `/students` | （B1）`GET /api/teacher/students` 等 | V1.1 不实现，页面设计见 PAGE_REDESIGN_SPEC |

### 5.2 学生端（微信小程序）

| 页面 | 主要接口 | 说明 |
|---|---|---|
| 登录 `pages/login/login` | `POST /api/auth/login` | 不变（文案/视觉优化） |
| 首页 `pages/home/home`（A4 新增） | `GET /api/student/overview`、`GET /api/student/exams`（可选） | 进行中/可参加/最近成绩入口 |
| 考试中心 `pages/hall/hall` | `GET /api/student/exams` | 支持状态筛选/搜索（A4）；卡片显示待阅卷/待发布 |
| 考试详情 `pages/detail/detail` | `GET /api/student/exams/{examId}`、`POST .../start` | 不变 |
| 多题型答题页 `pages/answer/answer` | `GET .../exam-records/{recordId}`、`PUT .../answers`、`POST .../submit` | 按题型渲染 7 种作答；MEDIA/CODE 跳子页 |
| 多媒体作答页 `pages/media-answer/media-answer`（A2 新增） | `POST /api/files`、`DELETE /api/files/{fileKey}`、`GET /api/exam-records/{recordId}`、`PUT .../answers` | 选文件/上传/预览/删除/保存 |
| 代码提交页 `pages/code-answer/code-answer`（A2 新增） | `GET .../exam-records/{recordId}`、`PUT .../answers` | 语言选择 + 代码编辑 + 自动保存 |
| 成绩详情 `pages/result/result` | `GET .../exam-records/{recordId}/result` | 新增待阅卷/待发布状态与客观/主观得分 |
| 成绩中心 `pages/history/history` | `GET /api/student/history` | 列表区分已出分/待阅卷/待发布 |
| 历史答题详情 `pages/review/review` | `GET .../exam-records/{recordId}/review` | 7 题型逐题详情 |
| 错题本 `pages/wrong-book/wrong-book`（B1 新增） | `GET /api/student/wrong-book` | 后续增强 |

---

## 6. 兼容性与测试约束清单

1. 所有既有接口的路径、方法、成功响应字段名与取值保持不变；新增字段只增不改；JSON 中新增可空字段不破坏旧前端（Vue/小程序按需读取）。
2. 旧快照/旧测试数据缺少 `gradingMode/answerConfig/releaseStatus/gradingStatus` 时按兼容默认值处理（见 `MIXED_GRADING_DESIGN.md` 2.2）。
3. `StudentDtoSecurityTest` 继续断言：试卷 DTO 无 `answer/answerConfig/analysis/referenceAnswer/rubric`；result DTO 无逐题答案；review 才允许答案字段。新增字段同样纳入断言。
4. `GradeCsvWriterTest` 既有 5 个用例保持不变；新增含人工题表头/列数的用例。
5. `GradeStatisticsCalculatorTest` 既有 5 个用例在“全部已发布”的输入下结果不变；新增未发布/人工题用例。
6. `PaperSnapshotItem` 增加旧构造器重载，避免既有测试与历史代码编译失败。
7. `QuestionRequest` 的 `answer` 从“Bean Validation 必填”改为“按题型在 Service 校验必填”，确保旧 3 题型缺答案仍返回 400。
8. 新增接口统一使用 `ApiResponse` 包装；CSV/文件下载接口除外（直接返回二进制流）。