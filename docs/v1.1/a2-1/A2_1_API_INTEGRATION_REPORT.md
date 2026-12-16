# 考易通 EasyExam V1.1 A2-1 API 接入报告

> 阶段：V1.1 A2-1
> 分支：`feature/v1.1-a2-student-exam`
> 证据：`docs/evidence/v11-a2-1/http-aggregation.json`、`automated-results.json`
> 结论：接口接入符合任务书允许范围；**未新增后端 API**；未调用 `/api/student/overview`、公告/消息等不存在接口；真实后端联调已执行并通过，真实小程序 UI 联调因微信开发者工具未登录而 BLOCKED。

---

## 1. 本阶段接入的接口

| 方法 | 路径 | 调用位置 | 用途 | 备注 |
|---|---|---|---|---|
| GET | `/api/auth/me` | `home.loadData()`、`profile.loadMe()` / 刷新 | 获取当前登录学生真实信息 | 返回字段以真实 DTO 为准：`id`、`username`、`realName`、`role` |
| POST | `/api/auth/logout` | `profile.logout()` | 退出登录接口确认 | 无状态 JWT，不代表服务端即时失效；本地会话由客户端清理 |
| GET | `/api/student/exams?page=1&size=20` | `home.loadData()`、`hall.loadExams()`、`exam-calendar.loadExams()` | 考试列表、概览聚合、日历日期标记 | 仅第一页 20 条；不伪造全部数据 |
| GET | `/api/student/history?page=1&size=30` | `home.loadData()` | 历史记录总数摘要（首页成绩记录入口） | 只读取 `total`，页面展示「共 N 条历史记录」 |
| GET | `/api/student/history?page=1&size=3` | `learning-center.loadRecent()` | 学习中心最近 3 条考试记录 | 展示真实记录并跳 `result?recordId=` |
| GET | `/api/student/exams/{examId}` | 旧 `detail` 等既有页面 | 原考试详情 | 未改路径与参数 |
| POST | `/api/student/exams/{examId}/start` | 旧 `detail` 等既有页面 | 原开始考试 | 未改 |
| GET | `/api/student/exam-records/{recordId}` | 旧 `answer` 等既有页面 | 原恢复答题 | 未改 |
| PUT | `/api/student/exam-records/{recordId}/answers` | 旧 `answer` 等既有页面 | 原保存答案 | 保留原重试队列；401 不再重试 |
| POST | `/api/student/exam-records/{recordId}/submit` | 旧 `answer` 等既有页面 | 原提交答卷 | 未改幂等协议 |
| GET | `/api/student/exam-records/{recordId}/result` | 旧 `result` 等既有页面 | 原成绩查询 | 未改 |
| GET | `/api/student/exam-records/{recordId}/review` | 旧 `review` 等既有页面 | 原答题详情 | 未改 |
| POST | `/api/auth/login` | `login` | 现有登录 | 未改路径与响应协议 |

请求封装统一位于 `utils/request.js`，接口集中在 `utils/api.js`；未新建第二个请求层，页面未散落手动 Token 注入或直接 `wx.request`。

---

## 2. 明确未调用/未新增的接口

| 接口/能力 | 本阶段处理 |
|---|---|
| `GET /api/student/overview` | **未调用、未新增**；`verify-v11-a2-1.js` 静态检查确认小程序无该请求 |
| 消息/公告列表接口 | 后端当前无此 API；消息 Tab 不调用任何接口，仅空状态 |
| 新增任何后端 Controller/端点 | 无；后端未修改 |
| 前端自行计算/提交成绩 | 无；成绩仍由后端计算并返回，前端只展示真实字段 |

---

## 3. 首页数据聚合与真实性边界

首页 `loadData()` 并行发起三个允许的接口：

```js
Promise.all([
  api.getMe(),          // GET /api/auth/me
  api.listExams(1, 20), // GET /api/student/exams?page=1&size=20
  api.history(1, 30)    // GET /api/student/history?page=1&size=30
])
```

### 3.1 展示字段与来源

| 首页元素 | 来源 | 计算/展示规则 | 真实性边界 |
|---|---|---|---|
| 问候语/姓名/角色/账号 | `me` 接口 + 本地缓存 | `realName || username || '同学'`；角色用 `format.roleLabel(role)`；账号显示 `账号 {username}` | 不使用假用户数据；缓存先展示、接口刷新回写 |
| 考试概览：可参加 | `exams.records` | `state === 'AVAILABLE'` 计数 | 只统计已加载第一页 20 条，不冒充全部 |
| 考试概览：进行中 | `exams.records` | `state === 'IN_PROGRESS'` 计数 | 同上 |
| 考试概览：已交卷 | `exams.records` | `state === 'SUBMITTED'` 计数 | 同上 |
| 概览范围提示 | `exams.total` + `exams.records.length` | 「共 {total} 场考试 · 基于已加载的最近 N 场考试」 | 明确已加载范围，若为 0 条显示「当前暂无已加载的考试」 |
| 最近考试列表 | `exams.records` | 取前 4 条；标题/学科试卷/题量/总分/时长/开始结束时间/状态均来自后端 | 无本地假考试；空列表显示「暂无考试安排」 |
| 已交卷阅卷/发布状态 | `exam.gradingStatus` / `exam.releaseStatus` | `format.examScoreState`：PUBLISHED→已出分；PENDING_MANUAL→待阅卷；GRADING→阅卷中；READY/NOT_READY→待发布；其他不显示 | 不展示分数、正确率或对错统计；未发布状态只显示状态文字 |
| 成绩记录快捷入口说明 | `history.total` | 有记录显示「共 N 条历史记录」；为 0 显示「暂无历史记录」 | 仅总数，不计算不存在的平均分等 |
| 考试日历日期标记 | `exams.records` 的 `startTime`/`endTime` | 按开始日期到结束日期（含首尾，最长 366 天）标记；跨月拆到对应日期 | 只来自真实考试的起止时间 |
| 日历范围提示 | `exams.total` 与 `records.length` | total > length 时显示「当前仅加载最近 N 场考试（共 total 场），未加载的考试不会显示在日历中。」；否则「已加载全部 N 场考试。」 | 不暗示已加载全部；不生成虚假考试日期 |

### 3.2 明确不显示的指标

以下指标在现有允许接口中不足或不属于本阶段范围，因此**不计算、不展示、不填 0 冒充**：

- 平均分、正确率、学习时长、连续学习天数
- 待考数量（后端考试状态无独立“待考”字段，首页只展示真实的可参加/进行中/已交卷）
- 成绩排名、错题数量、掌握程度、学习统计
- 未发布成绩的分数/对错/排名

### 3.3 失败不静默显示 0

- `Promise.all` 任一请求失败进入 `catch`：`loading=false`，写入 `error`，页面显示 `state-view error` + 真实错误文案 + 重试按钮；不会继续显示虚假的 0 概览。
- 401 时 `request` 层已清理会话并跳登录，页面只收尾 `loading`。
- 首页下拉刷新调用 `loadData()` 并在 `finally` 中 `wx.stopPullDownRefresh()`。

---

## 4. 真实后端联调证据

联调对象：本机 Spring Boot 后端 `http://127.0.0.1:8080`，使用仓库 `scripts/.env.local` 中的演示学生账号（证据中不包含密码或 Token）。实测时间：`2026-12-16T15:08:21+08:00`。

证据文件：`docs/evidence/v11-a2-1/http-aggregation.json`。

| 检查项 | 实测结果 |
|---|---|
| `POST /api/auth/login` | 登录成功（token 已省略） |
| `GET /api/auth/me` | `id=2`、`username=student01`、`realName=李同学`、`role=STUDENT`；返回字段集合 `["id","username","realName","role"]` |
| `GET /api/student/exams?page=1&size=20` | `total=43`、`loadedRecords=20`、`partiallyLoaded=true`；已加载状态统计 `ENDED=4`、`SUBMITTED=16`、`AVAILABLE=0`、`IN_PROGRESS=0`；开始日期范围 `2026-12-10` ~ `2026-12-11`，结束日期范围 `2026-12-11` ~ `2027-01-10` |
| `GET /api/student/history?page=1&size=30` | `total=29`、`loadedRecords=29`、`releaseStatusCounts.PUBLISHED=29` |
| `POST /api/auth/logout` | `code=0`、`message=OK`（仅接口确认） |
| `GET /api/auth/me`（无效 Bearer Token） | HTTP `401` |

### 4.1 用该真实数据推导的首页/日历表现

- 首页（student01）真实显示概览：可参加 `0`、进行中 `0`、已交卷 `16`；范围提示「共 43 场考试 · 基于已加载的最近 20 场考试」；最近考试前 4 条来自真实接口（含 examId 1/7/11/2，标题、时间、状态均为真实返回）；成绩记录入口显示「共 29 条历史记录」。
- 学习中心真实显示最近 3 条历史记录（`history(1,3)`）。
- 考试日历以真实 `2026-12-10` 17:08:03 ~ `2027-01-10` 17:08:03 等考试时间生成 12 月/1 月跨月标记，并显示部分加载提示「当前仅加载最近 20 场考试（共 43 场）…」。
- 以上是真实后端数据，不代表每个演示账号都会有可参加/进行中考试；如需验证对应 UI 状态，应由教师在真实后端创建/发布考试。

---

## 5. 统一请求与错误映射

统一封装：`utils/request.js`（导出 `request`、`DEFAULT_TIMEOUT`、`STATUS_MESSAGES`、`fallbackMessage`、`buildHttpError`、`buildNetworkError`）。

| 场景 | 判定 | 默认文案（后端 `body.message` 存在时优先业务文案） | 页面/封装行为 |
|---|---|---|---|
| 成功 | HTTP 2xx 且 `body.code === 0` | — | resolve 整个响应体 |
| 400 | HTTP 400 | 请求参数有误，请检查后重试 | reject，error.statusCode=400 |
| 401 | HTTP 401 | 登录已失效，请重新登录 | 标记 `handled401`；`auth.handleUnauthorized()` 清会话 + 单次 `reLaunch` 登录页；页面只收尾状态 |
| 403 | HTTP 403 | 无权访问该内容 | reject |
| 404 | HTTP 404 | 请求的内容不存在 | reject |
| 409 | HTTP 409 | 当前操作与业务状态冲突 | reject；旧答题页保留原 409 业务处理 |
| 5xx | HTTP >= 500（含 500/502/503/504） | 服务器开小差了，请稍后重试 | reject |
| 超时 | `errMsg` 匹配 `timeout` | 网络连接超时，请检查网络后重试 | reject，`network=true, timeout=true` |
| 断网/连接失败 | 其他 `wx.request fail` | 网络连接失败，请检查网络或服务是否可用 | reject，`network=true` |

其他封装约定：

- 默认超时 10000ms，可由请求项 `timeout` 覆盖。
- 请求头默认 `Content-Type: application/json`，有 token 时统一加 `Authorization: Bearer <token>`。
- 401 并发防抖：`utils/auth.js` 的模块级 `redirectingToLogin` + `isLoginPage()`，`reLaunch.complete` 后 300ms 释放；多个并发请求同时 401 只触发一次 `reLaunch`。
- 登录页自身不重复重定向：`isLoginPage()` 命中时 `redirectToLogin()` 直接返回 false。
- 旧 `answer` 保存重试逻辑兼容：保存失败 401 时写入 `saveStatus` 并直接 return，不进入重试队列；start/submit 401 不弹业务错误弹窗；409 仍按原逻辑跳转/标记超时。

---

## 6. 我的 Tab 用户信息与退出登录

- 数据来源优先级：先用 `auth.getUser()` 缓存展示 → `onShow` 调 `getMe()` 刷新 → 成功 `auth.setUser(user)` 回写缓存并更新视图。
- `buildUserView` 展示：`realName`（缺省「未填写」）、`username`、`roleLabel`、`id`（用户编号字符串）；不展示 password、token、密钥等敏感字段。
- 刷新接口失败：保留已有缓存信息，同时展示错误提示 + 「重新加载」按钮；401 由统一层跳登录。
- 退出登录：
  1. `loggingOut` 锁 + 按钮 `disabled` 防止重复点击；
  2. 调用现有 `POST /api/auth/logout`；
  3. 不论成功、业务失败还是网络失败，都调用 `auth.clearSession()` 清理 `easyexam_token` / `easyexam_user`，重置用户状态，并 `redirectToLogin()` 回登录页；
  4. 401 时 request 层已统一清理并跳转，catch 仅兜底清理与复位。
- 服务端 logout 语义：JWT 无状态，接口返回成功仅作确认，**不会让已签发 JWT 在服务端即时失效**；安全性依赖短期有效期，客户端退出时必须清理本地会话。本说明在实现报告、页面注释与验收文档中均有记录。

---

## 7. 后端与依赖边界

- 未修改任何 `easyexam-server/` 源文件、POM、数据库 SQL/迁移。
- 未新增 Maven/npm/小程序依赖。
- 后端回归 `mvn -q -DskipTests=false test`：200 tests / 27 classes，0 failures / 0 errors / 0 skipped。
- 未调用任何未实现 API 并在页面上伪造成功结果；消息、错题本、学习记录、个人资料编辑等无后端支持的能力均以明确空态或「功能建设中」占位。

---

## 8. 尚未完成的真实小程序联调

本报告的接口逻辑、错误映射与真实后端 HTTP 已验证；但**小程序页面在微信开发者工具中真实请求真实后端**这一层尚未执行，原因是 CLI 未登录（`islogin=false`、open code 10、auto `APPID_ERROR`）。恢复后需重点复测：

1. 登录后首页并行三接口真实返回与渲染；
2. 我的 Tab 缓存 → 刷新 → 退出；
3. Token 失效/篡改后并发 401 只出现一次登录页；
4. 停后端或断网时首页/大厅/学习/日历/我的错误态与重试；
5. 日历部分加载范围提示与跨月日期标记；
6. 旧 `detail/answer/result/review/history` 真实接口调用与 401 行为。