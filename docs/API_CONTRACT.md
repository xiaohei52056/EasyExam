# 考易通 EasyExam - API 约定（Stage 0 / Day 1 / Day 2 v0.3 / Day 3-A / Day 3-B / Day 3-C v0.6）

## 1. 基础约定

| 项目 | 约定 |
|---|---|
| 后端地址 | `http://localhost:8080` |
| API 前缀 | `/api` |
| 请求体 | `application/json` |
| 字符集 | UTF-8 |
| 时间格式 | `yyyy-MM-dd HH:mm:ss`，例如 `2026-12-11 17:11:04` |
| 时区 | `Asia/Shanghai`（UTC+08:00） |
| JSON 字段 | `camelCase` |
| 数据库字段 | `snake_case` |
| 认证方式 | `Authorization: Bearer <JWT>`（Day 1 接入） |

开发环境下，Vue 通过 Vite 代理 `/api` 到 `http://127.0.0.1:8080`；小程序直接请求 `http://localhost:8080`，并在开发者工具中关闭合法域名校验。

## 2. 统一响应结构

所有业务接口统一返回：

```json
{
  "code": 0,
  "message": "OK",
  "data": {}
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `code` | int | `0` 表示成功，非 `0` 表示失败 |
| `message` | string | 提示信息，成功时为 `OK` |
| `data` | any | 业务数据，失败时可为 `null` |

### 2.1 业务码预留

| code | 含义 |
|---|---|
| `0` | 成功 |
| `400` | 参数校验失败 |
| `401` | 未登录或 Token 失效 |
| `403` | 无权限 |
| `404` | 资源不存在 |
| `409` | 状态冲突（交卷后修改答案、进行中/未开放详情、未交卷成绩等） |
| `500` | 服务器内部错误 |

## 3. 分页约定

列表接口统一使用：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "page": 1,
    "size": 10,
    "total": 0,
    "records": []
  }
}
```

请求参数：`page`（从 1 开始）、`size`（默认 10，最大 100）。

## 4. Stage 0 已实现接口

### 4.1 服务健康检查

`GET /api/health`

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "app": "easyexam-server",
    "status": "UP",
    "version": "0.1.0-stage0",
    "time": "2026-12-11T17:11:04.931784700+08:00"
  }
}
```

### 4.2 数据库健康检查

`GET /api/health/db`

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "db": "easyexam",
    "version": "8.0.39",
    "current_user_name": "easyexam_dev@127.0.0.1",
    "status": "UP"
  }
}
```

## 5. P0 业务接口规划（Day 1–Day 3）

> Stage 0 已实现基础接口；Day 1 起按本契约实现教师端业务接口。字段和路径保持稳定；如需调整，先更新本文件。

### 5.1 认证与用户

| 方法 | 路径 | 说明 | 角色 |
|---|---|---|---|
| POST | `/api/auth/login` | 登录，返回 JWT 与用户信息 | 公开 |
| GET | `/api/auth/me` | 当前登录用户 | 登录用户 |
| POST | `/api/auth/logout` | 退出（前端清 Token，后端可选黑名单） | 登录用户 |

登录响应：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "token": "<jwt>",
    "user": {
      "id": 1,
      "username": "teacher01",
      "realName": "张老师",
      "role": "TEACHER"
    }
  }
}
```

### 5.2 课程管理（教师）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/subjects` | 课程列表（分页） |
| POST | `/api/subjects` | 新建课程 |
| GET | `/api/subjects/{id}` | 课程详情 |
| PUT | `/api/subjects/{id}` | 修改课程 |
| DELETE | `/api/subjects/{id}` | 逻辑删除课程 |

列表参数：`page`（默认 1）、`size`（默认 10，最大 100）、`keyword`（名称/编码模糊）、`status`（0 停用 / 1 启用）。

请求体：

```json
{
  "name": "Day1 核心闭环课程",
  "code": "DAY1-CORE-001",
  "description": "Day 1 教师端核心业务闭环验收课程",
  "status": 1
}
```

响应字段：`id`、`name`、`code`、`description`、`teacherId`、`status`、`createdAt`、`updatedAt`。课程编码服务端统一转为大写；同一教师下编码唯一，重复返回 HTTP 409。课程仅允许创建者本人查询和修改，越权按不存在处理（HTTP 404）。课程下存在未删除的题目、试卷或考试时，删除返回 HTTP 409，应改为停用。课程 `status=0` 停用后，禁止在该课程下新建或修改题目、试卷、考试，并禁止发布草稿考试；已发布或已关闭的考试继续运行（关闭、重新开放不受影响），详见第 17 节。

### 5.3 题库管理（教师）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/questions` | 题目列表（按课程、题型、关键词、状态、难度筛选） |
| POST | `/api/questions` | 新建题目 |
| GET | `/api/questions/{id}` | 题目详情（教师可见答案） |
| PUT | `/api/questions/{id}` | 修改题目 |
| PATCH | `/api/questions/{id}/status?status=1` | 启用/停用题目 |
| DELETE | `/api/questions/{id}` | 逻辑删除题目 |

题型仅支持：`SINGLE`、`MULTIPLE`、`JUDGE`。

列表参数：`page`、`size`、`subjectId`、`type`、`keyword`（题干模糊）、`status`、`difficulty`。

请求体：

```json
{
  "subjectId": 3,
  "type": "MULTIPLE",
  "content": "以下哪些属于 Vue 3 Composition API？",
  "options": [
    { "key": "A", "text": "ref" },
    { "key": "B", "text": "reactive" },
    { "key": "C", "text": "computed" },
    { "key": "D", "text": "document.querySelector" }
  ],
  "answer": "A,C",
  "analysis": "A、B、C 均为 Composition API。",
  "difficulty": 3,
  "defaultScore": 8,
  "status": 1
}
```

规则：

- 单选题：2–8 个选项，选项标识 A–H 且不重复，答案必须是其中一个选项。
- 多选题：答案至少 2 个选项，服务端去重、排序后保存为 `A,C`。
- 判断题：不需要选项，答案统一为 `T` 或 `F`。
- 题目必须属于当前教师负责的课程；跨教师访问按不存在处理（HTTP 404）。
- 题目被 `paper_question` 引用时删除返回 HTTP 409，应改为停用。
- 教师接口返回标准答案；学生考试接口必须使用独立 DTO 且默认不返回答案，唯一例外是第 15 节成绩开放后的历史答题详情。

### 5.4 试卷管理（教师）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/papers` | 试卷列表（按课程、标题、状态筛选） |
| POST | `/api/papers` | 新建试卷并手动选题 |
| GET | `/api/papers/{id}` | 试卷详情（含题目、分值、教师可见答案） |
| PUT | `/api/papers/{id}` | 修改试卷基本信息与题目分值 |
| DELETE | `/api/papers/{id}` | 逻辑删除试卷 |

请求体：

```json
{
  "subjectId": 3,
  "title": "DAY1-D 核心闭环试卷",
  "description": "D1-D 手动组卷验收",
  "durationMinutes": 60,
  "questions": [
    { "questionId": 6, "score": 12 },
    { "questionId": 7, "score": 18 },
    { "questionId": 8, "score": 5 }
  ]
}
```

规则：

- 题目必须属于试卷所选课程，且属于当前教师；重复题目返回 HTTP 400。
- `totalScore` 与 `questionCount` 由后端按题目分值重新计算，不信任前端传入值。
- 新建试卷状态为 `DRAFT`；只有草稿试卷可以编辑或删除。
- 试卷已被发布考试引用时，编辑/删除返回 HTTP 409。
- 删除试卷时同步删除 `paper_question` 关联；试卷本身逻辑删除。

### 5.5 考试管理（教师）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/exams` | 考试列表（按课程、标题、状态筛选） |
| POST | `/api/exams` | 从试卷创建考试草稿 |
| GET | `/api/exams/{id}` | 考试详情 |
| PUT | `/api/exams/{id}` | 修改草稿考试 |
| POST | `/api/exams/{id}/publish` | 发布考试并冻结试卷快照 |
| POST | `/api/exams/{id}/close` | 关闭已发布考试 |
| GET | `/api/exams/{id}/records` | 成绩列表（Day 3 计划） |
| GET | `/api/exams/{id}/statistics` | 成绩统计（Day 3 计划） |

请求体：

```json
{
  "paperId": 2,
  "title": "DAY1-E 核心闭环考试",
  "description": "Day 1 教师发布考试验收",
  "startTime": "2026-12-11 18:10:55",
  "endTime": "2026-12-13 18:00:55",
  "durationMinutes": 60
}
```

规则：

- 时间格式统一为 `yyyy-MM-dd HH:mm:ss`，以服务端 `Asia/Shanghai` 时间为准。
- 开始时间必须早于结束时间，考试时长必须小于等于时间窗口，且为 1–600 分钟。
- 新建考试状态为 `DRAFT`；只有草稿可以修改，已发布/已关闭考试修改返回 HTTP 409。
- 发布时校验结束时间晚于当前服务端时间；把试卷题目、选项、答案、分值与排序写入 `exam.paper_snapshot`，同时把试卷状态置为 `PUBLISHED`。
- 发布后试卷锁定，不能继续编辑或删除；已发布考试可以关闭。已关闭考试在结束时间仍晚于当前服务端时间时，可通过发布接口重新开放，保留原试卷快照、发布时间、答卷与成绩；已过结束时间返回 HTTP 400，需新建考试。
- 学生账号访问教师考试接口返回 HTTP 403。

### 5.6 学生考试

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/student/exams` | 可参加的考试大厅 |
| GET | `/api/student/exams/{examId}` | 考试详情（不含标准答案与题目） |
| POST | `/api/student/exams/{examId}/start` | 开始考试，创建或返回 exam_record |
| GET | `/api/student/exam-records/{recordId}` | 恢复答题（题目快照 + 已保存答案） |
| PUT | `/api/student/exam-records/{recordId}/answers` | 批量保存答案 |
| POST | `/api/student/exam-records/{recordId}/submit` | 提交答卷并自动阅卷 |
| GET | `/api/student/history` | 我的历史考试（已交卷） |
| GET | `/api/student/exam-records/{recordId}/result` | 我的成绩 |
| GET | `/api/student/exam-records/{recordId}/review` | 成绩开放后的历史答题详情 |

### 5.7 公告

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/announcements` | 公告列表 |
| POST | `/api/announcements` | 发布公告（教师） |

## 6. 安全与数据边界

1. 学生端接口默认**不返回** `question.answer`、`question.analysis` 等标准答案字段；唯一例外是成绩开放后的历史答题详情接口 `GET /api/student/exam-records/{recordId}/review`，见第 15 节。
2. 学生只能访问自己的 `exam_record`；后端必须用当前 JWT 用户 ID 校验归属。
3. 成绩由后端计算，客户端不得提交最终成绩。
4. 提交接口必须幂等：已提交的 `exam_record` 再次提交返回 `200` 和同一业务结果，不得重复评分、不得修改首次交卷时间或成绩。
5. 同一学生同一考试只能有一条有效 `exam_record`，由数据库唯一键兜底。
6. 超时后由服务端判定并锁定答案，客户端时间不可信。
7. 教师接口必须校验 `TEACHER` 角色；学生接口必须校验 `STUDENT` 角色。
8. JWT 具有有效期；密码使用 BCrypt 存储。

## 7. 开发联调约定

- 后端端口：`8080`
- 前端端口：`5173`
- 前端代理：`/api` → `http://127.0.0.1:8080`
- 小程序 API 基址：`http://localhost:8080`
- 小程序本地调试：开发者工具中关闭“合法域名、web-view、TLS、HTTPS 证书”校验。
- 所有新增接口先更新本文件，再实现后端与前端，避免字段漂移。

## 8. 变更记录

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-11 | v0.1 | Stage 0 初始化：统一响应、健康检查、P0 接口规划 |
| 2026-12-11 | v0.2 | Day 1 D1-A：登录、JWT、当前用户、角色边界；时间格式统一为 `yyyy-MM-dd HH:mm:ss` |

## 9. Day 1 认证接口（已实现）

### 9.1 登录

`POST /api/auth/login`（公开）

请求：

```json
{
  "username": "teacher01",
  "password": "******"
}
```

响应：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "token": "<jwt>",
    "tokenType": "Bearer",
    "expiresIn": 7200,
    "user": {
      "id": 1,
      "username": "teacher01",
      "realName": "张老师",
      "role": "TEACHER"
    }
  }
}
```

错误：

| HTTP | code | 场景 |
|---|---|---|
| 401 | 401 | 用户名不存在或密码错误 |
| 403 | 403 | 账号被禁用或角色无效 |
| 400 | 400 | 用户名为空、密码为空等参数错误 |

### 9.2 当前用户

`GET /api/auth/me`（需要 Bearer Token）

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "id": 1,
    "username": "teacher01",
    "realName": "张老师",
    "role": "TEACHER"
  }
}
```

### 9.3 退出

`POST /api/auth/logout`（需要 Bearer Token）

后端 JWT 无状态，退出由前端清除本地 Token；接口返回成功，便于前端统一调用。

### 9.4 JWT 与权限边界

- Token 放在 `Authorization: Bearer <jwt>`。
- JWT 使用 `JWT_SECRET` 签名，`JWT_EXPIRE_MINUTES` 控制有效期，默认 120 分钟。
- Token 过期、签名无效、用户被禁用或不存在时返回 HTTP 401。
- 学生账号不能访问教师接口：`/api/subjects/**`、`/api/questions/**`、`/api/papers/**`、`/api/exams/**` 要求 `ROLE_TEACHER`，否则返回 HTTP 403。
- 教师账号不能访问学生接口：`/api/student/**` 要求 `ROLE_STUDENT`。
- `scripts/.env.local` 保存真实 `JWT_SECRET` 与演示密码，禁止提交到 Git 或写入报告。

## 10. Day 2 学生考试接口（已实现）

所有 `/api/student/**` 接口要求 `ROLE_STUDENT`。教师访问返回 HTTP 403，未登录返回 HTTP 401，Token 过期返回 HTTP 401。服务层还会再次校验当前 JWT 用户是否为记录所属学生，越权按资源不存在处理（HTTP 404）。

### 10.1 考试大厅

`GET /api/student/exams`

返回当前学生可见的 `PUBLISHED` 考试。`state` 取值：

| state | 含义 |
|---|---|
| `NOT_STARTED` | 未到开始时间 |
| `AVAILABLE` | 可开始，尚未创建记录 |
| `IN_PROGRESS` | 已有进行中的考试记录 |
| `SUBMITTED` | 已交卷（含超时交卷） |
| `ENDED` | 考试已结束且本人没有记录 |

条目字段：`examId`、`title`、`paperTitle`、`subjectName`、`startTime`、`endTime`、`durationMinutes`、`totalScore`、`questionCount`、`state`、`recordId`、`deadline`、`remainingSeconds`。

### 10.2 考试详情

`GET /api/student/exams/{examId}`

返回考试基本信息与服务端当前时间；不返回题目，不返回 `answer`、`analysis`、`paperSnapshot`。草稿考试返回 404；已关闭且本人没有记录的考试返回 404。

### 10.3 开始考试

`POST /api/student/exams/{examId}/start`

规则：

- 只允许 `PUBLISHED` 考试，且服务端当前时间必须在 `[startTime, endTime]` 内。
- 同一学生同一考试只创建一条 `exam_record`；重复开始返回同一条记录。
- 已交卷返回 409；已超时则先自动交卷，再返回 409。
- 开始时间以服务端为准；`deadline = min(开始时间 + 时长, 考试结束时间)`。
- 把 `exam.paper_snapshot` 复制到 `exam_record.paper_snapshot`，按快照题生成空的 `answer_record`。

响应：`recordId`、`examId`、`examTitle`、`paperTitle`、`startTime`、`deadline`、`serverTime`、`remainingSeconds`、`questionCount`、`totalScore`、`status`。

### 10.4 恢复答题

`GET /api/student/exam-records/{recordId}`

只允许记录所属学生。返回：

```json
{
  "recordId": 2,
  "examId": 2,
  "examTitle": "DAY1-E 核心闭环考试",
  "paperTitle": "DAY1-D 核心闭环试卷",
  "startTime": "2026-12-11 18:10:55",
  "deadline": "2026-12-11 19:10:55",
  "serverTime": "2026-12-11 18:20:00",
  "remainingSeconds": 3055,
  "questionCount": 4,
  "answeredCount": 2,
  "unansweredCount": 2,
  "totalScore": 45,
  "status": "IN_PROGRESS",
  "questions": [
    {
      "questionId": 6,
      "type": "SINGLE",
      "content": "题干",
      "options": [{ "key": "A", "text": "选项 A" }],
      "score": 12,
      "sortOrder": 1,
      "selectedAnswer": "B",
      "answered": true
    }
  ]
}
```

学生题目 DTO 只有：`questionId`、`type`、`content`、`options`、`score`、`sortOrder`、`selectedAnswer`、`answered`。**没有** `answer`、`correctAnswer`、`analysis`、`paperSnapshot`、`standardAnswer`、`referenceAnswer`。

已交卷返回 409；超时则自动交卷并返回 409。

### 10.5 保存答案

`PUT /api/student/exam-records/{recordId}/answers`

请求：

```json
{
  "answers": [
    { "questionId": 6, "answer": "B" },
    { "questionId": 7, "answer": "A,C" },
    { "questionId": 8, "answer": "T" }
  ]
}
```

规则：

- 每次最多 100 题；同一请求不能重复 `questionId`。
- `questionId` 必须属于当前考试记录的试卷快照。
- 单选题答案必须是选项之一；多选题接受 `A,C`、`c,a`、`A C` 等写法，服务端去重排序统一为 `A,C`；判断题接受 `T/TRUE/正确/1` 与 `F/FALSE/错误/0`，统一为 `T/F`。
- 空答案视为清除该题答案。
- 只接受 `questionId` 与 `answer`，不接受分值、正确答案或成绩字段。
- 每次保存都校验记录归属、`IN_PROGRESS` 状态和服务端 `deadline`。

响应：`recordId`、`answeredCount`、`unansweredCount`、`answers`（已保存答案）、`serverTime`。

### 10.6 提交与阅卷

`POST /api/student/exam-records/{recordId}/submit`

规则：

- 使用 `SELECT ... FOR UPDATE` 行锁，重复提交返回已有成绩，不重复评分。
- 交卷时间在写库前统一截断到秒（`ChronoUnit.SECONDS`）；首次响应、数据库值和重复提交读取值必须一致。
- 已交卷再次提交返回 HTTP 200 和首次业务结果；不重新阅卷，不修改 `submit_time`、总分、正确/错误/未答数，不新增 `answer_record`。
- 并发重复提交由行锁串行化，只产生一次有效交卷结果。
- 手动交卷状态为 `SUBMITTED`；超过服务端 `deadline` 自动交卷状态为 `TIMEOUT_SUBMITTED`。
- 事务内逐题阅卷，更新 `answer_record` 和 `exam_record`。
- 单选题、判断题答案完全匹配得满分；多选题选项集合完全一致得满分，否则 0 分；未答 0 分。
- 成绩只依据 `exam_record.paper_snapshot` 计算，不信任客户端分数或答案。

响应：`recordId`、`examId`、`examTitle`、`status`、`startTime`、`deadline`、`submitTime`、`objectiveScore`、`totalScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount`。

### 10.7 成绩查询与历史考试

`GET /api/student/exam-records/{recordId}/result`

只允许记录所属学生。未交卷且未超时返回 409；已超时则自动交卷后返回成绩。响应字段与提交响应一致。

`GET /api/student/history?page=1&size=20`

只返回当前学生的 `SUBMITTED` / `TIMEOUT_SUBMITTED` 记录，分页结构遵循统一分页约定。

### 10.8 学生接口安全边界

1. 学生详情、开始考试、恢复答题、保存答案、提交、成绩、历史响应均经过 DTO 层，绝不包含标准答案、解析或快照原文。
2. 学生只能读取和修改自己的 `exam_record`；跨学生访问统一返回 404。
3. 教师不能调用学生接口（403）；学生不能调用教师接口（403）。
4. 交卷后答案锁定；再次保存返回 409。
5. 超时判定只使用服务端时间，客户端倒计时仅用于展示。
6. 唯一例外：成绩开放后的历史答题详情 `GET /api/student/exam-records/{recordId}/review` 允许返回标准答案、解析、判题和逐题得分，见第 15 节。
7. 进行中记录的成绩/详情返回 409；已交卷但未阅卷的详情返回 409，均不返回答案字段。

### 10.9 Day 3-F 幂等与时间精度补充

- `exam_record.submit_time` 数据库类型为 `DATETIME(0)`，业务精度为秒。
- 交卷 Service 在所有自动/手动交卷入口复用同一 `gradeAndSubmit`，写库前截断到秒。
- 首次交卷、立即重复、间隔数秒重复、多次重复、超时重复、并发重复均返回同一秒级 `submitTime` 和同一成绩。
- 重复提交不会改变 `objectiveScore`、`totalScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount`。
- Day 3-F 真实 HTTP/MySQL 证据见 `docs/evidence/day3f-idempotency.json`。

## 11. 变更记录（Day 2）

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-11 | v0.3 | Day 2：新增学生考试大厅、详情、开始、恢复、保存、提交、成绩、历史接口；学生 DTO 剥离标准答案 |

## 12. 教师成绩管理（Day 3-A）

> 权限：`TEACHER`，且考试必须属于当前登录教师。教师 ID 只从 JWT 认证上下文读取，不接受 `publisherId` 参数。完整 DTO 与响应示例见 `docs/DAY_3_A_API_AND_DTO_REPORT.md`。

### 12.1 成绩列表

`GET /api/exams/{examId}/records`

| 参数 | 位置 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `examId` | path | 是 | — | 考试 ID，必须属于当前教师 |
| `page` | query | 否 | 1 | 页码 |
| `size` | query | 否 | 10 | 每页 1～100 |
| `keyword` | query | 否 | — | 学生姓名/用户名模糊匹配 |
| `status` | query | 否 | 全部 | `IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED` |
| `minScore` | query | 否 | — | 总分下限 |
| `maxScore` | query | 否 | — | 总分上限，不得小于 `minScore` |
| `sortBy` | query | 否 | `submitTime` | `score` / `startTime` / `submitTime` |
| `order` | query | 否 | `desc` | `asc` / `desc` |

响应：统一分页结构，`records` 为 `ExamRecordView`：`recordId`、`examId`、`examTitle`、`studentId`、`studentName`、`studentUsername`、`status`、`startTime`、`deadline`、`submitTime`、`objectiveScore`、`totalScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount`。

列表**不包含** `questions`、`correctAnswer`、`analysis`、`paperSnapshot`。

`IN_PROGRESS` 记录 `submitTime=null`、`totalScore` 不参与排序作为有效成绩展示（前端显示“—”）。

### 12.2 成绩详情

`GET /api/exams/{examId}/records/{recordId}`

- 校验考试归属，再校验 `record.examId == examId`。
- 逐题内容来自 `exam_record.paper_snapshot`，不读取当前题库。
- 返回 `ExamRecordDetail`：在列表字段上增加 `paperId`、`paperTotalScore`、`questions`。
- `ExamRecordQuestion`：`questionId`、`type`、`content`、`options`、`studentAnswer`、`correctAnswer`、`isCorrect`、`score`、`questionScore`、`sortOrder`、`analysis`。
- `SUBMITTED` / `TIMEOUT_SUBMITTED` 返回真实对错与得分；`IN_PROGRESS` 时 `isCorrect`、`score` 均为 `null`。

### 12.3 错误

| HTTP | 场景 |
|---|---|
| 400 | 非法 `status` / `sortBy`、分数为负、`minScore > maxScore`、关键字超 50 字 |
| 401 | 未登录或 Token 失效 |
| 403 | 学生访问 |
| 404 | 考试不存在、不属于当前教师、记录不属于该考试 |

### 12.4 学生成绩接口边界（不变）

`GET /api/student/exam-records/{recordId}/result` 仍只返回汇总成绩字段，不包含 `correctAnswer`、`analysis`、`questions`。Day 3-A 未修改任何学生 DTO。

### 12.5 变更记录（Day 3-A）

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-12 | v0.4 | Day 3-A：新增教师成绩列表、成绩详情接口；统计 DTO 预留但未开放接口；数据库无变更 |

## 13. 教师成绩统计（Day 3-B）

### 13.1 接口

`GET /api/exams/{examId}/statistics`

- 权限：`TEACHER`，且考试 `publisher_id` 必须等于当前登录教师。
- 无查询参数、无请求体；教师身份只从 JWT 读取。
- 不存在考试或不属于当前教师统一返回 404“考试不存在”。
- 学生 403、未登录 401。

### 13.2 响应

`data` 为 `ExamStatistics`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `examId` / `examTitle` | Long / String | 考试 |
| `paperTotalScore` | decimal | 快照试卷总分 |
| `recordCount` | int | 参考人数（全部考试记录） |
| `submittedCount` | int | 已交卷（SUBMITTED + TIMEOUT_SUBMITTED） |
| `unsubmittedCount` | int | 未交卷 |
| `timeoutCount` | int | 超时交卷 |
| `avgScore` / `maxScore` / `minScore` | decimal/null | 仅有效成绩 |
| `passScore` | decimal | 试卷总分 × 60% |
| `excellentScore` | decimal | 试卷总分 × 85% |
| `passRate` / `excellentRate` | decimal/null | 百分制；分母 0 为 null |
| `scoreBuckets` | array | 5 段：label/min/max/count |
| `questions` | array | 题号、题型、答题人数、正确人数、正确率 |

`scoreBuckets`：`0-59%`、`60-69%`、`70-79%`、`80-89%`、`90-100%`，按实际总分折算，不假定 100。

`questions`：只含 `questionId`、`questionNo`、`type`、`answeredCount`、`correctCount`、`correctRate`；不含题干、选项、标准答案、解析、学生答案。未作答不计入 `answeredCount`；多选沿用 `answer_record.is_correct`。

### 13.3 示例

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "examId": 25,
    "examTitle": "DAY3-B 统计验收考试A 155315",
    "paperTotalScore": 100.0,
    "recordCount": 2,
    "submittedCount": 2,
    "unsubmittedCount": 0,
    "timeoutCount": 0,
    "avgScore": 80.0,
    "maxScore": 100.0,
    "minScore": 60.0,
    "passScore": 60.0,
    "excellentScore": 85.0,
    "passRate": 100.0,
    "excellentRate": 50.0,
    "scoreBuckets": [
      { "label": "60-69%", "min": 60, "max": 70, "count": 1 },
      { "label": "90-100%", "min": 90, "max": 100, "count": 1 }
    ],
    "questions": [
      { "questionId": 3, "questionNo": 3, "type": "MULTIPLE", "answeredCount": 2, "correctCount": 1, "correctRate": 50.0 }
    ]
  }
}
```

> 示例省略空分数段与其余题目，完整结构见 `docs/DAY_3_B_STATISTICS_API_DTO.md`。

### 13.4 变更记录（Day 3-B）

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-12 | v0.5 | Day 3-B：新增教师统计接口 `GET /api/exams/{examId}/statistics`；数据库无变更 |

## 14. 教师成绩 CSV 导出（Day 3-C）

### 14.1 接口

`GET /api/exams/{examId}/records/export`

- 权限：`TEACHER`，且 `exam.publisher_id` 必须等于当前登录教师。
- 不接收 `page`、`size`；始终导出当前筛选/排序下的全部匹配记录。
- 请求参数与 12.1 成绩列表一致，只少分页参数：

| 参数 | 位置 | 必填 | 默认 | 说明 |
|---|---|---|---|---|
| `examId` | path | 是 | — | 考试 ID，必须属于当前教师 |
| `keyword` | query | 否 | — | 学生姓名/用户名模糊匹配，最多 50 字 |
| `status` | query | 否 | 全部 | `IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED` |
| `minScore` | query | 否 | — | 总分下限，不得为负 |
| `maxScore` | query | 否 | — | 总分上限，不得为负且不得小于 `minScore` |
| `sortBy` | query | 否 | `submitTime` | `score` / `startTime` / `submitTime` |
| `order` | query | 否 | `desc` | `asc` / `desc` |

### 14.2 响应

成功时不是 JSON，而是 CSV 文件：

```http
HTTP/1.1 200 OK
Content-Type: text/csv;charset=UTF-8
Content-Disposition: attachment; filename="exam-scores-20261212.csv"; filename*=UTF-8''%E8%80%83%E8%AF%95%E6%88%90%E7%BB%A9_...csv
X-Content-Type-Options: nosniff
```

CSV 规范：

- UTF-8 + BOM（`EF BB BF`）。
- CRLF 行尾。
- RFC 4180 转义：逗号、双引号、CR、LF 加引号；内部双引号双写。
- 文本字段首个非空白字符为 `=`、`+`、`-`、`@`、`\t`、`\r`、`\n` 时前置单引号，防公式注入；前导空格、Tab、换行不能绕过。
- 文件名 `考试成绩_<清理后的考试名>_yyyyMMdd_HHmmss.csv`；Windows 非法字符替换为 `_`。

固定表头：

```text
考试名称,学生姓名,学生成绩,试卷总分,正确题数,错误题数,未答题数,考试状态,开始时间,交卷时间
```

字段规则：

- 学生成绩：`IN_PROGRESS` 为空；已交卷/超时交卷为实际总分。
- 考试状态：`SUBMITTED` → 已交卷，`TIMEOUT_SUBMITTED` → 超时交卷，`IN_PROGRESS` → 进行中。
- 时间：`yyyy-MM-dd HH:mm:ss`，空值输出空。
- 试卷总分：优先考试记录 `paper_snapshot`，为空回退 `exam.paper_snapshot`。
- 无匹配记录：仍返回 200、BOM、表头和 0 数据行。

CSV **不包含**标准答案、解析、题干、选项、学生逐题作答、快照原文、密码、JWT、手机号或邮箱。

### 14.3 示例

```csv
考试名称,学生姓名,学生成绩,试卷总分,正确题数,错误题数,未答题数,考试状态,开始时间,交卷时间
DAY3-B 统计验收考试A 155315,李同学,100,100,5,0,0,已交卷,2026-12-12 15:53:16,2026-12-12 15:53:17
```

> 真实文件带 BOM；上例不显示 BOM。完整规范见 `docs/DAY_3_C_CSV_FORMAT_SPEC.md`。

### 14.4 错误

| HTTP | 场景 |
|---|---|
| 400 | 非法 `status` / `sortBy`、分数为负、`minScore > maxScore`、关键字超 50 字 |
| 401 | 未登录或 Token 失效 |
| 403 | 学生访问 |
| 404 | 考试不存在、不属于当前教师 |

### 14.5 变更记录（Day 3-C）

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-12 | v0.6 | Day 3-C：新增教师成绩 CSV 导出接口 `GET /api/exams/{examId}/records/export`；数据库无变更；未引入 POI |

### 14.6 Day 3-F CSV 安全补测

- 采用真实导出验证 505 条记录，跨过 500 条分批边界。
- 覆盖 `=SUM(1,1)`、`+SUM(1,1)`、`-1+2`、`@SUM(1,1)`、前导空格、前导 Tab、前导换行后跟危险字符。
- 所有危险文本单元格均以单引号开头；可信数字成绩和试卷总分保持纯数字。
- 导出 505 行无重复、无遗漏，UTF-8 BOM 和固定表头保留。
- 证据：`docs/evidence/day3f-csv.json`、`docs/evidence/day3f-csv-export.csv`。

## 15. 学生历史答题详情（Day 3-D）

### 15.1 接口

| 项 | 内容 |
|---|---|
| 方法/路径 | `GET /api/student/exam-records/{recordId}/review` |
| 角色 | `STUDENT` |
| 身份 | JWT 当前学生，不接受前端 `studentId` |
| 事务 | 只读 |
| 成功 | HTTP 200，`ApiResponse<StudentReviewDetail>` |
| 记录不存在/他人记录 | HTTP 404，`考试记录不存在` |
| 进行中/阅卷未完成 | HTTP 409，`成绩尚未开放` |
| 教师 | HTTP 403 |
| 未登录 | HTTP 401 |

路径沿用现有学生接口的 `/api/student/exam-records/{recordId}/...` 命名，没有另建 `/api/student/records/...` 别名。

### 15.2 汇总字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `recordId` | Long | 考试记录 ID |
| `examId` | Long | 考试 ID |
| `examTitle` | String | 考试名称 |
| `studentName` | String | 当前学生姓名；只允许本人 |
| `totalScore` | Number | 试卷总分，按快照题目分值合计 |
| `earnedScore` | Number | 后端已落库成绩 |
| `correctCount` | Integer | 答对题数 |
| `wrongCount` | Integer | 答错题数 |
| `unansweredCount` | Integer | 未作答题数 |
| `questionCount` | Integer | 题目数量 |
| `submitTime` | String | 交卷时间 |
| `reviewStatus` | String | 当前固定 `COMPLETED` |
| `questions` | Array | 逐题详情，按试卷快照顺序 |

`reviewStatus=COMPLETED` 表示当前记录已满足自动阅卷完成和成绩开放条件。项目没有独立的人工阅卷状态字段。

### 15.3 逐题字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `questionId` | Long | 题目 ID |
| `questionNo` | Integer | 题号，从 1 开始 |
| `questionType` | String | `SINGLE` / `MULTIPLE` / `JUDGE` |
| `questionContent` | String | 题干 |
| `options` | Array | `{key,text}`，顺序与快照一致 |
| `studentAnswer` | String | 学生答案；未作答为空字符串 |
| `correctAnswer` | String | 标准答案 |
| `isCorrect` | Boolean/null | 答对 true，答错 false，未作答 null |
| `earnedScore` | Number | 真实阅卷得分，不重新计算 |
| `totalScore` | Number | 题目分值 |
| `analysis` | String | 题目解析 |
| `answerStatus` | String | `CORRECT` / `WRONG` / `UNANSWERED` |

未作答约定：

```json
{
  "studentAnswer": "",
  "correctAnswer": "C",
  "isCorrect": null,
  "earnedScore": 0,
  "totalScore": 20,
  "answerStatus": "UNANSWERED"
}
```

### 15.4 成绩开放条件

满足以下全部条件才返回 200：

1. 状态为 `SUBMITTED` 或 `TIMEOUT_SUBMITTED`。
2. `submit_time` 非空。
3. `objective_score`、`total_score`、`correct_count`、`wrong_count`、`unanswered_count`、`question_count` 均非空。

进行中、已交卷但 `submit_time` 为空等记录返回 409，不返回任何题目答案或解析。

### 15.5 响应示例

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "recordId": 92,
    "examId": 54,
    "examTitle": "DAY3-D 历史答题详情验收 184537",
    "studentName": "李同学",
    "totalScore": 100,
    "earnedScore": 80,
    "correctCount": 4,
    "wrongCount": 1,
    "unansweredCount": 0,
    "questionCount": 5,
    "submitTime": "2026-12-12 18:45:34",
    "reviewStatus": "COMPLETED",
    "questions": [
      {
        "questionId": 1,
        "questionNo": 1,
        "questionType": "SINGLE",
        "questionContent": "Vue 3 中用于创建响应式对象的 API 是？",
        "options": [
          { "key": "A", "text": "ref" },
          { "key": "B", "text": "reactive" },
          { "key": "C", "text": "computed" },
          { "key": "D", "text": "watch" }
        ],
        "studentAnswer": "A",
        "correctAnswer": "B",
        "isCorrect": false,
        "earnedScore": 0,
        "totalScore": 20,
        "analysis": "reactive 用于创建对象类型的响应式数据；ref 更适合基础类型。",
        "answerStatus": "WRONG"
      }
    ]
  }
}
```

### 15.6 安全边界

- 只允许本人记录；不存在和他人记录统一 404。
- 教师调用学生 review 接口返回 403。
- 进行中和未阅卷返回 409，响应不含答案、解析、判题或逐题得分。
- 标准答案、解析、`isCorrect`、`earnedScore` 只允许出现在 review 成功响应中。
- 考试大厅、考试详情、开始考试、恢复答题、保存答案、交卷、成绩、历史响应均不包含上述字段。
- review 不重新阅卷，不修改 `exam_record` 或 `answer_record`。

### 15.7 变更记录（Day 3-D）

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-12 | v0.7 | Day 3-D：新增学生历史答题详情 `GET /api/student/exam-records/{recordId}/review`；数据库无变更；未新增依赖 |

## 16. 变更记录（Day 3-F）

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-12 | v0.8 | Day 3-F：交卷时间统一秒级、重复提交严格幂等；CSV 文本字段前导空白后的公式前缀防护；数据库结构无变更 |

## 17. 课程停用业务约束（2026-12-17）

课程 `status=0`（停用）后，后端在原有归属校验之外执行以下约束，违反返回 HTTP 409：

| 场景 | 行为 |
|---|---|
| 新建/修改题目（含启停题目状态、移动课程） | 拒绝：`课程已停用，不能在该课程下新建或修改题目`；原课程或目标课程任一停用即拒绝 |
| 新建/修改试卷（含调整题目、分值、所属课程） | 拒绝：`课程已停用，不能在该课程下新建或修改试卷`；原课程或目标课程任一停用即拒绝 |
| 新建/修改草稿考试 | 拒绝：`课程已停用，不能在该课程下新建或修改考试`；原课程或目标试卷所属课程任一停用即拒绝 |
| 发布草稿考试 | 拒绝：`课程已停用，不能发布该课程下的考试，请先启用课程` |
| 查看题目/试卷/考试详情、列表与成绩统计 | 不受影响 |
| 已发布考试运行、关闭，已关闭考试重新开放 | 不受影响 |
| 删除未被引用的题目，或删除草稿试卷 | 不受影响（沿用原引用与状态限制） |

前端：课程停用开关增加确认提示；题目/试卷表单中的已停用课程选项显示“（已停用）”并禁止选择；新建考试时已停用课程下的试卷不可选。

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-17 | v0.9 | 课程停用真正生效：禁止在停用课程下新建/修改题目、试卷、考试及发布草稿考试；不改变既有表结构与已发布考试运行 |

## 18. 标准答案更正重算、人工阅卷导航与考试复制/安全删除（2026-12-17）

### 18.1 标准答案更正并重算

`PUT /api/questions/{id}/answer`（权限：`TEACHER`，且题目属于当前教师）

请求体：

```json
{ "answer": "B" }
```

- 仅支持 `SINGLE`、`MULTIPLE`、`JUDGE` 客观题；`FILL` 与人工题（`SHORT` / `MEDIA` / `CODE`）返回 HTTP 400。
- 校验规则与新建题目一致：单选答案必须为选项之一；多选至少 2 个选项，统一去重排序为 `A,C`；判断统一为 `T` / `F`。
- 课程停用返回 HTTP 409；题目不属于当前教师返回 HTTP 404。
- 只更新 `question.answer`，不改题干、选项、解析、难度、分值，也不自动改变其他编辑行为（普通编辑仍不传播到旧快照）。
- 同步重写该教师所有包含该题的 `exam.paper_snapshot` 与 `exam_record.paper_snapshot`（含 `IN_PROGRESS` 记录）。
- 对已交卷记录（`SUBMITTED` / `TIMEOUT_SUBMITTED`）重算该题 `answer_record`（`isCorrect` / `score` / `GRADED_AUTO`），并按完整快照重算 `objectiveScore`、`subjectiveScore`、`totalScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount` 与阅卷状态；保留原 `status`、`releaseStatus`、`releasedAt`、`releasedBy`，已发布成绩同步更新分数但不改变发布状态；人工阅卷评分与评语不受影响。
- `IN_PROGRESS` 记录只更新快照标准答案，不评分；后续交卷按新答案判卷。

响应：

```json
{
  "questionId": 133,
  "oldAnswer": "A",
  "newAnswer": "B",
  "affectedExamCount": 1,
  "affectedRecordCount": 1,
  "regradedRecordCount": 1,
  "changedRecordCount": 1
}
```

### 18.2 考试复制为新草稿

`POST /api/exams/{id}/copy`（权限：`TEACHER`，本人考试）

- 任意状态（`DRAFT` / `PUBLISHED` / `CLOSED`）均可复制为新的 `DRAFT` 考试。
- 复制 `paperId`、`subjectId`、`description`、`startTime`、`endTime`、`durationMinutes`；标题追加“（副本）”并截断至 200 字以内。
- 不复制 `paper_snapshot`、`publishedAt`、答卷、成绩、阅卷记录；新草稿无快照，可编辑后重新发布。
- 课程停用返回 HTTP 409（`课程已停用，不能在该课程下新建或修改考试`）。

### 18.3 安全删除考试

`DELETE /api/exams/{id}`（权限：`TEACHER`，本人考试）

- `PUBLISHED` 考试拒绝删除（HTTP 409，须先关闭）。
- 仅允许删除无任何学生答卷或考试记录（`exam_record`，含进行中记录）的考试，否则返回 HTTP 409：`该考试已有学生答卷或考试记录，不能删除`。
- 删除为逻辑删除；不物理删除历史数据。

### 18.4 人工阅卷导航

`GradingDetailView` 的题目导航只展示人工阅卷题型（`SHORT` / `MEDIA` / `CODE`），自动评分题（`SINGLE` / `MULTIPLE` / `JUDGE` / `FILL`）不再出现在导航中；导航标题改为“人工阅卷导航”，计数为人工题数量，题号仍保留全卷原题号；默认选中首道人工题，全部为自动题时显示“本场考试没有需要人工阅卷的题目”。逐题内容与成绩详情仍可展示自动题标准答案。

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-17 | v1.0 | 新增 `PUT /api/questions/{id}/answer` 客观题标准答案更正与全量重算、`POST /api/exams/{id}/copy` 复制草稿、`DELETE /api/exams/{id}` 无答卷安全删除；人工阅卷导航仅保留人工题；数据库无结构变更 |
