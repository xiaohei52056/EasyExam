# 考易通 EasyExam - API 约定（Stage 0 / v0.1）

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
| `409` | 状态冲突（重复交卷、重复开始等） |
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

响应字段：`id`、`name`、`code`、`description`、`teacherId`、`status`、`createdAt`、`updatedAt`。课程编码服务端统一转为大写；同一教师下编码唯一，重复返回 HTTP 409。课程仅允许创建者本人查询和修改，越权按不存在处理（HTTP 404）。课程下存在未删除的题目、试卷或考试时，删除返回 HTTP 409，应改为停用。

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
- 教师接口返回标准答案；后续学生考试接口必须使用独立 DTO，不返回答案。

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
- 发布后试卷锁定，不能继续编辑或删除；已发布考试可以关闭，关闭后不能重新发布。
- 学生账号访问教师考试接口返回 HTTP 403。

### 5.6 学生考试

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/student/exams` | 可参加的考试大厅 |
| GET | `/api/student/exams/{id}` | 考试详情（不含标准答案） |
| POST | `/api/student/exams/{id}/start` | 开始考试，创建 exam_record |
| GET | `/api/student/records/{recordId}` | 恢复答题（题目快照 + 已保存答案） |
| PUT | `/api/student/records/{recordId}/answers` | 保存单题/批量答案 |
| POST | `/api/student/records/{recordId}/submit` | 提交答卷并自动阅卷 |
| GET | `/api/student/records` | 我的历史考试 |
| GET | `/api/student/records/{recordId}/result` | 我的成绩与答题详情 |

### 5.7 公告

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/announcements` | 公告列表 |
| POST | `/api/announcements` | 发布公告（教师） |

## 6. 安全与数据边界

1. 学生端接口**绝不返回** `question.answer`、`question.analysis` 等标准答案字段。
2. 学生只能访问自己的 `exam_record`；后端必须用当前 JWT 用户 ID 校验归属。
3. 成绩由后端计算，客户端不得提交最终成绩。
4. 提交接口必须幂等：已提交的 `exam_record` 再次提交返回 `409`，不得重复评分。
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
