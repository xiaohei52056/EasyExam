# 考易通 EasyExam V1.1 A2-2 实施前审计报告

> 阶段：V1.1 / A2-2 考试大厅与考前体验升级
> 审计日期：2026-12-16
> 分支：`feature/v1.1-a2-student-exam`
> 上游基线：A2-1 PASS，HEAD `7a1ce138226a7171e9fe842f67c0116ae6bbf683`（`7a1ce13`）
> 审计依据：真实源码阅读 + 真实后端 `http://127.0.0.1:8080` 只读查询（未修改数据库结构/数据）；未凭页面名称猜测接口行为。
> 审计结论：**现有后端接口与 DTO 足以支撑 A2-2，无需修改后端代码、无需修改数据库结构、无需新增 API。**

---

## 1. 基线与工作区检查

| 检查项 | 实际结果 |
|---|---|
| 当前分支 | `feature/v1.1-a2-student-exam` |
| 当前 HEAD | `7a1ce138226a7171e9fe842f67c0116ae6bbf683`（A2-1 补充验收提交） |
| 工作区 | 审计开始时 clean；A2-1 证据与文档均已在库中，不覆盖、不改写原验收提交 |
| A2-1 提交链 | `86a2110` → `3c5efa4` → `808e175` → `34e8365` → `7a1ce13` |
| 已读验收文档 | `docs/v1.1/a2-0/A2_0_BACKEND_API_AUDIT.md`、`A2_0_STUDENT_MINIPROGRAM_AUDIT.md`；`docs/v1.1/a2-pre-1/A2_PRE_1_API_CONTRACT.md`、`A2_PRE_1_RELEASE_STATE_SECURITY.md`；`docs/v1.1/a2-1/*` 验收文档与 API 接入报告 |
| 后端运行 | 本机 `127.0.0.1:8080` 正在监听（PID 13664）；真实登录 `student01` 成功 |

---

## 2. 现有页面与可复用能力

| 页面/模块 | 现状 | A2-2 复用/改造结论 |
|---|---|---|
| `pages/hall/hall` | 五 Tab 之一；`onShow` 调 `api.listExams(1,20)`；卡片展示标题/学科试卷/状态/题数/总分/时长/起止时间/成绩状态；`openExam` 按 `SUBMITTED`→result、`IN_PROGRESS`→answer、其余→detail；下拉刷新；`state-view` 加载/错误/空态 | **升级**：保留 Tab 路由与 `utils/api.js` 请求层；增加状态概览、六类客户端筛选、客户端搜索、真实分页加载更多、加载更多错误态、刷新失败保留旧数据、数据范围提示；列表与筛选逻辑抽为共享组件/工具 |
| `pages/detail/detail` | `onLoad` 取 `options.examId` 并调 `api.examDetail`；`onShow` 重复拉取；展示标题、学科试卷、题数、总分、时长、起止/截止/服务端时间、说明、静态须知；`action` 对 `AVAILABLE` 直接调 `startExam` 后进 answer；`IN_PROGRESS` 进 answer；`SUBMITTED` 进 result；无重试按钮 | **升级**：保留路由参数 `examId` 与旧入口兼容；不再直接调用 start，`AVAILABLE` 改为进入确认页；完善 NOT_STARTED/AVAILABLE/IN_PROGRESS/SUBMITTED/ENDED 状态提示、已交卷成绩开放状态（调用既有 result 接口读取，不修改后端）、重试、考试规则与字段缺省处理；修复首屏 `onLoad`+`onShow` 双重请求 |
| `pages/answer/answer` | `onLoad` 仅读取 `options.recordId`；调 `GET /api/student/exam-records/{recordId}` 恢复；旧三题型作答、自动保存、交卷、超时自动交卷、答题卡 | **不改**（本阶段不开发七题型答题 UI）；确认页 `redirectTo` 传入 `recordId` 与 `examId`，answer 只依赖 `recordId`，多传 `examId` 不影响现有行为 |
| `pages/result/result`、`review`、`history` | 现有 result/review/history 路由与参数 `recordId` 保留；成绩/历史已兼容后端 `releaseStatus/gradingStatus` 字段与未发布脱敏数据（A2-PRE-1） | 本阶段不重构；detail 仅在真实 `releaseStatus=PUBLISHED` 时提供“查看结果”入口；未发布时不把入口标成可查分 |
| `pages/exam-calendar/exam-calendar` | 调 `api.listExams(1,20)` 只读当前已加载考试；点击考试卡进 `detail?examId=` | 保持兼容；detail 新逻辑对日历入口同样生效 |
| `pages/home/home`、`learning-center`、`messages`、`profile`、`login`、`index` | A2-1 已完成 | 不修改；A2-2 不改 TabBar |
| `components/state-view` | 全局组件，支持 loading/empty/error + retry | 复用 |
| `utils/api.js` | `listExams(page,size)`、`examDetail(examId)`、`startExam(examId)`、`getResult(recordId)` 等统一封装 | **直接复用，不新增请求层** |
| `utils/request.js` | 统一 `Authorization`、10s 超时、401 清会话并单次 `reLaunch` 登录、`statusCode/code/network/timeout/businessMessage` 错误对象 | 直接复用；确认页按 `error.statusCode`、`error.network`、`error.timeout` 分支处理 |
| `utils/auth.js` | `requireLogin()`、`getUser()`、单次 401 跳转防抖 | 新页面 `onLoad` 使用 `requireLogin()` 统一守卫 |
| `utils/format.js` | `stateLabel/stateClass/formatTime/formatRemaining/scoreState/examScoreState` | 复用；新增列表投影/筛选逻辑放在新共享工具模块，不复制请求层 |

---

## 3. 实际接口与请求参数（源码 + 真实响应）

统一响应：`{code:0,message:"OK",data:...}`；错误 `{code:<HTTP>,message:"...",data:null}`；认证 `Authorization: Bearer <JWT>`，`/api/student/**` 仅 `STUDENT`。

| 方法/路径 | 请求参数 | 响应 DTO（真实字段） | 调用位置 |
|---|---|---|---|
| `POST /api/auth/login` | body `{username,password}` | `token`、`user{id,username,realName,role}` | login（未改） |
| `GET /api/student/exams` | query `page`（默认 1）、`size`（默认 10，Service 夹取 1..50）；无状态/关键词参数 | `PageResult<StudentExamSummary>`：`{page,size,total,records[]}`；record：`examId,title,paperTitle,subjectName,startTime,endTime,durationMinutes,totalScore,questionCount,examStatus,state,recordId,recordStatus,deadline,remainingSeconds,gradingStatus,releaseStatus` | hall / exam-category / exam-calendar / home |
| `GET /api/student/exams/{examId}` | path `examId` | `StudentExamDetail`：`examId,title,description,paperTitle,subjectName,startTime,endTime,durationMinutes,totalScore,questionCount,examStatus,state,recordId,recordStatus,deadline,remainingSeconds,serverTime` | detail / exam-confirm |
| `POST /api/student/exams/{examId}/start` | path `examId`；**无请求体** | `StudentExamPaper`：`recordId,examId,examTitle,paperTitle,startTime,deadline,serverTime,remainingSeconds,questionCount,answeredCount,unansweredCount,totalScore,status,questions[]` | exam-confirm（唯一调用点）；detail 不再直接调用 |
| `GET /api/student/exam-records/{recordId}` | path `recordId` | `StudentExamPaper`（恢复答题，answer 使用） | answer（未改） |
| `PUT /api/student/exam-records/{recordId}/answers` | body `{answers[]}` | `StudentAnswerSaveResult` | answer（未改） |
| `POST /api/student/exam-records/{recordId}/submit` | path | `StudentResult` | answer（未改） |
| `GET /api/student/exam-records/{recordId}/result` | path | `StudentResult`：`recordId,examId,examTitle,status,startTime,deadline,submitTime,objectiveScore,totalScore,correctCount,wrongCount,unansweredCount,questionCount,gradingStatus,releaseStatus,subjectiveScore,hasManualQuestions`；未发布时分数/统计为 `null` | detail 已交卷时读取开放状态（不展示分数）；旧 result 页（未改） |
| `GET /api/student/history` | query `page,size`（默认 1/10，最大 50） | `PageResult<StudentResult>` | home / learning / history（未改） |
| `GET /api/student/exam-records/{recordId}/review` | path | `StudentReviewDetail`；未发布 409「成绩尚未开放」 | review（未改） |

### 3.1 排序、分页与字段缺口

- 后端 `listExams` 查询条件固定 `exam.status = 'PUBLISHED'`，排序 `start_time ASC, id DESC`；分页参数是**真实服务端分页**；`PageResult` 的当前页字段名为 `page`（不是 MyBatis-Plus 原始的 `current`）。
- 后端**没有**考试分类筛选接口，也**没有**学生端关键词搜索接口；前端只能对“已加载的真实考试数据”进行客户端筛选/搜索，并必须展示数据范围（已加载 X 场 / 共 total 场），不得描述为全库全量统计。
- `StudentExamSummary` 对已交卷记录返回 `gradingStatus/releaseStatus`；未交卷/无记录时二者为空。`StudentExamDetail` **不含** `gradingStatus/releaseStatus`、题型分布或得分；因此：
  - 详情页不展示“得分”“题型分布”等无可靠字段的内容，不从前端推断题目内容/题型；
  - 已交卷详情进入后调用既有 `GET /exam-records/{id}/result`，只读取 `releaseStatus/gradingStatus` 决定“成绩已开放/成绩尚未开放/待发布”提示与按钮，不显示结果分数；该方案复用现有 API，不需要改后端 DTO。
- 真实只读查询（`student01`）：`GET /api/student/exams?page=1&size=50` 返回 `total=43`、43 条：`SUBMITTED=29`（含 `recordStatus=TIMEOUT_SUBMITTED`）、`ENDED=14`、`AVAILABLE=0`、`IN_PROGRESS=0`、`NOT_STARTED=0`。`page=1&size=20` 返回 20 条（`SUBMITTED=16`、`ENDED=4`）。说明演示库当前没有可开始/未开始/进行中记录；A2-2 真实 UI 验收时需通过**教师真实接口**创建并发布测试考试（真实后端数据，非前端伪造），并记录测试数据。

---

## 4. 考试状态枚举与真实转换

### 4.1 `state`（`StudentExamService.resolveState`，仅 5 种）

| 后端 `state` | 触发条件（按顺序） | 客户端分类 key | 展示文案 |
|---|---|---|---|
| `SUBMITTED` | 有本人记录且 `status` 为 `SUBMITTED` 或 `TIMEOUT_SUBMITTED`；或 `IN_PROGRESS` 但已超时（列表读取会自动收敛为 `SUBMITTED`） | `submitted` | 已交卷 |
| `IN_PROGRESS` | 有本人 `IN_PROGRESS` 记录且 `now <= deadline` | `inProgress` | 进行中 |
| `NOT_STARTED` | 无记录且 `now < exam.startTime` | `notStarted` | 未开始 |
| `ENDED` | 无记录且 `now >= exam.endTime` | `ended` | 已结束 |
| `AVAILABLE` | 无记录且 `startTime <= now < endTime` | `available` | 可参加 |

> 任务书要求的六类客户端分类（全部考试/未开始/可参加/进行中/已交卷/已结束）一一映射真实 `state`；不创造后端不存在的状态。`recordStatus` 另有 `IN_PROGRESS / SUBMITTED / TIMEOUT_SUBMITTED`，仅用于辅助展示，不另造“超时交卷”分类。

### 4.2 记录状态与阅卷/发布状态

- `exam_record.status`：`IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED`。
- `gradingStatus`：纯客观（SINGLE/MULTIPLE/JUDGE/FILL）新记录 `AUTO_COMPLETED`；含人工题（SHORT/MEDIA/CODE）新记录 `PENDING_MANUAL`；未发布时 `StudentResult` 分数与统计字段为 `null`。
- `releaseStatus`：纯客观 `PUBLISHED`；含人工题 `NOT_READY`（待人工阅卷与发布，本阶段不开发人工阅卷/发布页面）。
- `exam.status`：`DRAFT / PUBLISHED / CLOSED`。学生列表只查 `PUBLISHED`；详情对 DRAFT 或无本人记录的未发布考试返回 404；有本人记录的已关闭考试仍可查详情。

---

## 5. 开考时间、截止时间与超时规则

1. **服务端时钟**：`StudentExamService` 全部用注入的 `Clock` 取 `LocalDateTime.now(clock)`；客户端时间仅用于展示，不作为权限依据。
2. **开考**：`start` 拒绝 `now.isBefore(exam.startTime)`；允许 `now >= startTime` 且 `now < endTime`，即到达开考时间后可开始。
3. **考试窗口结束**：`!now.isBefore(exam.endTime)`（即 `now >= endTime`）时新开始返回 409「考试已结束」。
4. **答卷截止**：新建记录时 `deadline = min(record.startTime + exam.durationMinutes, exam.endTime)`（`calculateDeadline`），即时长与考试结束时间双封顶；单场考试结束早于时长时按结束时间截断。
5. **超时判定**：`isExpired = deadline != null && now.isAfter(deadline)`（严格晚于 deadline 才过期；恰好等于 deadline 当刻尚未触发，下一次服务端时间推进后触发）。列表/详情读取时对超时 `IN_PROGRESS` 记录执行 `FOR UPDATE` 加锁重查后自动交卷（`TIMEOUT_SUBMITTED`）；`paper`/`saveAnswers` 超时自动交卷并返回 409「考试已超时，系统已自动交卷」；`start` 对已有超时记录同样自动交卷后返回该 409。
6. **提交**：`submit` 若 `now.isAfter(record.deadline)` 按超时交卷写 `TIMEOUT_SUBMITTED`；重复提交幂等，不重算；仅纯客观且自动完成才发布，含人工题保持 `PENDING_MANUAL / NOT_READY`。
7. **客户端倒计时边界**：detail/confirm 不实现以客户端倒计时作为开考/截止权限；detail 展示服务端返回的 `remainingSeconds` 静态提示与截止时间，实际允许/拒绝始终由后端 `detail/start/paper` 决定。未开始状态展示开考时间与静态提示（任务书允许“倒计时或静态提示”）。

---

## 6. `start` 接口真实行为与幂等语义

源码：`StudentExamService.start(Long examId)`（`@Transactional`）。实际执行顺序：

1. 校验当前用户为学生（否则 403「仅学生可访问」）。
2. `exam == null || !"PUBLISHED".equals(exam.status)` → **409**「考试未发布或已关闭」（注意：考试不存在时 `start` 返回 409，不是 404）。
3. `now < exam.startTime` → **409**「考试尚未开始」。
4. `now >= exam.endTime` → **409**「考试已结束」。
5. `paperSnapshot` 为空 → **409**「考试试卷快照缺失，请联系教师」。
6. 查本人该考试记录：
   - 已存在且 `SUBMITTED/TIMEOUT_SUBMITTED` → **409**「本场考试已交卷」；
   - 已存在且已超时 → 自动交卷后 **409**「考试已超时，系统已自动交卷」；
   - 已存在 `IN_PROGRESS` 且未超时 → 加锁重查、`ensureInProgressStateSafe` 纠正状态后，**返回同一份 `StudentExamPaper`（同一 recordId）**，不新建记录、不改开始时间/截止时间。
7. 不存在记录：解析快照为空 → **409**「考试试卷没有题目」；否则创建唯一 `exam_record`（数据库唯一约束 `uk_exam_record_student(exam_id, student_id)` 作为最终并发兜底），同时为快照每题创建 `answer_record`，显式写入状态字段后返回 `StudentExamPaper`，其中 `recordId` 为后端自增主键。
8. 成功响应 `data.recordId` 是进入 `pages/answer/answer?recordId=...` 的唯一可信标识；前端不得生成或伪造 `recordId`。

**请求结果不确定时的重试结论**：后端对同一学生同一考试只有一条记录，`start` 的“已存在未超时 IN_PROGRESS”分支幂等返回同一 `recordId`。因此确认页：
- 点击开始时用同步 `submitting` 锁阻止连续点击/并发重复请求；
- 网络超时/断网失败时不自动静默重试、不跳转答题页、不误报成功；展示“开始结果未确认”错误态，由用户显式点击“重试开始考试”（后端幂等保证不会重复建卷）或返回详情重新核对；
- 5xx 同理提供显式重试入口；409 按真实业务消息展示并刷新状态。

---

## 7. 401/403/404/409/5xx 与权限的真实语义

| 场景 | 真实 HTTP/业务码/消息 | 处理位置 | 确认页/详情页处理方案 |
|---|---|---|---|
| 未登录/无效/过期 Token | 401，`code=401`（message 如「无效的登录凭证」/「登录已过期，请重新登录」） | `JwtAuthenticationFilter` / `RestAuthenticationEntryPoint` | 由 `utils/request.js` 统一清会话并单次 `reLaunch` 登录；页面只收尾 `submitting/loading`，不重复弹错 |
| 非学生访问 `/api/student/**`（如教师 Token） | 403「仅学生可访问」或 Spring Security AccessDenied | `SecurityConfig` / `RestAccessDeniedHandler` / `requireStudent()` | 确认页展示“无权参加该考试”；详情页展示无权限错误 + 返回大厅（不展示考试数据） |
| 考试不存在/不可见 | `detail`：404「考试不存在」；`start`：409「考试未发布或已关闭」；`paper/result/review` 非本人/不存在：404「考试记录不存在」 | `detail()` / `start()` / `getRecordForUpdate()` / `review()` | 详情 404 标题“考试不存在或不可见”；确认页 404 展示考试不存在；start 返回 409 时展示后端真实消息；非本人记录由后端 404 不泄露存在性 |
| 考试尚未开始 | 409「考试尚未开始」 | `start()` | 确认页展示“无法开始考试：考试尚未开始”+ 刷新状态/返回；不进入答题 |
| 考试已结束 | 409「考试已结束」 | `start()` | 展示后端消息 + 刷新状态/返回大厅 |
| 已交卷 | 409「本场考试已交卷」 | `start()` | 展示后端消息；如有 recordId 提供查看结果（遵守成绩开放）；不重复建卷 |
| 答卷超时自动交卷 | 409「考试已超时，系统已自动交卷」 | `start()`/`paper()`/`saveAnswers()` | 展示「考试已超时，系统已自动交卷」+ 刷新状态/查看成绩/返回；不继续答题 |
| 考试未发布/已关闭/快照缺失/无题目 | 409 对应业务消息 | `start()` | 展示真实消息 + 刷新状态/返回大厅 |
| 成绩尚未开放 | 已交卷但 `releaseStatus != PUBLISHED`：`result` 返回 200 + 分数字段 `null`；`review` 返回 409「成绩尚未开放」 | `toResult()` / `review()` | 详情通过既有 `result` 读取开放状态：未发布只显示“成绩尚未开放/待阅卷/待发布”，不显示分数，不把“查看结果”展示为可查分；历史记录仍可进 |
| 5xx | HTTP 500/502/503/504，`code` 对应，common message | `GlobalExceptionHandler` / 网关 | 确认页“服务暂不可用”+ 重试入口；详情错误态 + 重试 |
| 网络超时/失败 | `wx.request` fail → `error.network=true`，`timeout=true` 时「网络连接超时，请检查网络后重试」，否则「网络连接失败，请检查网络或服务是否可用」 | `utils/request.js` | 不跳转答题、不报成功；确认页展示未确认错误态与显式重试/返回详情；详情保留已加载数据或错误重试 |

**安全结论**：学生接口列表/详情/摘要均不返回标准答案或他人记录；`StudentExamDetail` 不返回答案；`StudentPaper` 的题目安全投影由 A2-PRE-1 保证，A2-2 不改动。

---

## 8. 本阶段计划修改/新增文件

| 动作 | 文件 | 用途 |
|---|---|---|
| 新增 | `easyexam-miniprogram/utils/exam-list.js` | 纯函数：分类定义/映射、考试卡片投影（真实字段、缺省隐藏/`-`）、客户端筛选/关键词搜索、去重分页合并、范围提示、状态概览计数；可 Node 单测 |
| 新增 | `easyexam-miniprogram/components/exam-browser/exam-browser.{js,json,wxml,wxss}` | 共享考试列表组件：首屏加载、真实分页“加载更多”、防重复请求/去重、刷新保留旧数据、筛选 chips/搜索/概览开关、数据范围提示、空态/筛选空态/错误态/加载更多状态；通过事件向 hall 同步概览 |
| 新增 | `easyexam-miniprogram/pages/exam-category/exam-category.{js,json,wxml,wxss}` | 独立分类路由 `?category=&title=`，复用 `exam-browser` 与统一请求层；说明分类范围、返青大厅、空/错状态、统一登录守卫 |
| 新增 | `easyexam-miniprogram/pages/exam-confirm/exam-confirm.{js,json,wxml,wxss}` | 考前确认页：真实详情核对、须知、开始按钮防重、真实 `start` 调用、recordId 跳转 answer、401/403/404/409/5xx/断网/超时分支、状态重载与幂等重试 |
| 升级 | `easyexam-miniprogram/pages/hall/hall.{js,json,wxml,wxss}` | 大厅升级：Hero 标题说明/动作、使用共享组件、下拉刷新、首次加载/回显状态、分类独立页入口、保留登录态与路由 |
| 升级 | `easyexam-miniprogram/pages/detail/detail.{js,json,wxml,wxss}` | 详情升级：状态提示、真实字段、考试规则、按钮分流（AVAILABLE→确认页；IN_PROGRESS→答题；SUBMITTED→按发布状态开放结果/历史；NOT_STARTED/ENDED 静态说明）、已交卷读 result 开放状态、错误重试 |
| 修改 | `easyexam-miniprogram/app.json` | 注册 `pages/exam-category/exam-category`、`pages/exam-confirm/exam-confirm` |
| 修改 | `easyexam-miniprogram/app.js` | `globalData` 增加 `examListDirty`（开考成功后通知大厅下次 onShow 刷新；不持久化敏感信息） |
| 不改 | `pages/answer/*`、`result/review/history`、`exam-calendar`、后端 Java/SQL/POM、`A2-PRE-1` 文件机制 | 保持旧流程与已验收机制；answer 只依赖 `recordId`，确认页传入 `recordId`+`examId` |
| 新增测试/证据 | `scripts/verify-v11-a2-2.js`、`docs/evidence/v11-a2-2/*`、`docs/v1.1/a2-2/*` | 静态/逻辑自动化、真实 HTTP、真实 DevTools UI 验收与八份文档 |

---

## 9. 是否需要后端修改及必要性

**结论：不需要修改后端。**

| 需求 | 现有后端能力 | 是否缺口 | 处理 |
|---|---|---|---|
| 大厅列表、分页、状态、待阅卷/待发布 | `GET /api/student/exams` 真实分页 + 17 字段摘要 | 无 | 直接接入；客户端筛选/搜索基于已加载数据并标注范围 |
| 分类筛选/关键词搜索 | 无后端筛选/搜索参数 | 不修改后端，任务书明确允许客户端筛选已加载数据 | 客户端筛选/搜索，范围提示写清“仅基于已加载数据” |
| 详情字段/状态 | `GET /api/student/exams/{id}` 17 字段 + 5 状态 | 无；不含 releaseStatus/题型分布 | 不展示无可靠数据来源的题型分布；已交卷时复用既有 result 接口读取发布状态，不展示分数 |
| 开始考试/幂等/时间边界 | `POST /api/student/exams/{id}/start` 完整状态机 + 唯一约束 + 行锁 | 无 | 确认页唯一调用 `startExam`，使用后端 `recordId` |
| 401/403/404/409/5xx | 现有统一异常与安全链完整 | 无 | 前端按真实语义展示与重试 |
| 成绩未开放 | 后端 result 脱敏（null）、review 409、摘要/历史带 releaseStatus | 无 | 大厅/详情只显示“待阅卷/待发布/已出分/成绩尚未开放”，不显示未公开分数 |

不新增 API、不修改 DTO/Service/数据库、不修改混合阅卷流程与 A2-PRE-1 文件安全机制；后端仅运行既有 `mvn test` 回归。

---

## 10. 边界测试矩阵（依据真实后端实现）

| 场景 | 真实后端规则 | 预期前端/接口行为 | 验证方式 |
|---|---|---|---|
| 开考前（`now < startTime`） | 无记录，detail `state=NOT_STARTED`；start 409「考试尚未开始」 | 大厅分类未开始；卡片“查看详情”；详情显示尚未开始/开考时间，无开始按钮；确认页不提供开考按钮或展示 409 | 自动化 + 真实测试考试（未来开考）+ 真实 `start` HTTP 409 |
| 到达开考时间（`startTime <= now < endTime`） | detail `AVAILABLE`；start 200 创建记录 | 卡片“前往确认”/查看详情；详情“前往考试确认”；确认页真实 start 成功 → answer?recordId=&examId= | 教师真实创建/发布 AVAILABLE 测试考试，DevTools 真实点击开始进入答题页 |
| 考试进行中（有 IN_PROGRESS 且未过 deadline） | detail `IN_PROGRESS`；start 200 返回同一 recordId | 大厅分类进行中；卡片“继续答题”；详情继续答题；确认页（若访问）显示已有进行中记录，按后端 start 恢复同一卷 | 真实启动后返回大厅/详情/再次 start 验证同 recordId；HTTP 幂等测试 |
| 到达截止时间（`now > deadline`） | `deadline=min(start+duration, end)`；paper/save/start 触发自动交卷并 409「考试已超时，系统已自动交卷」 | 不继续答题；错误提示真实 409；大厅/详情下一轮加载显示已交卷 | 后端边界由 `StudentExamTimeoutTest` 等既有单测覆盖；HTTP 对已结束/已交卷边界验证；前端 409 分支自动化 + 真实 UI 展示（不篡改后端时钟） |
| 已交卷 | start 409「本场考试已交卷」；列表/详情 `SUBMITTED` | 不新建记录；卡片“查看成绩/查看详情”；详情仅 PUBLISHED 提供“查看结果”，NOT_READY 提示“成绩尚未开放”，不显示分数 | 真实已交卷考试详情/结果/历史；重复 start HTTP 409 且记录数不变 |
| 考试结束（`now >= endTime` 且无记录） | detail `ENDED`；start 409「考试已结束」 | 大厅分类已结束；卡片“查看详情”；详情显示已结束/不可参加原因，无开始按钮 | 真实 ENDED 考试（演示库现有 14 场） |
| 考试不存在 | detail 404「考试不存在」；start 409「考试未发布或已关闭」 | 详情/确认页受控错误与返回；不崩溃、不泄露 | 真实 HTTP + 页面参数（如 examId=999999）真实验证 |
| 无权限/他人记录 | 非学生 403；他人记录 404「考试记录不存在」；未发布他人考试不可见 | 403 展示无权参加；404 不泄露存在性；学生接口只返回本人状态 | 真实 HTTP：教师 Token 调学生接口 403；不存在/跨身份 404/不可见；401 统一跳登录 |
| 成绩未开放 | `releaseStatus=NOT_READY/PENDING_MANUAL`：result 200 且分数字段 null；review 409「成绩尚未开放」 | 大厅/详情仅显示待阅卷/待发布或“成绩尚未开放”，不显示分数；不提供可查分入口；后端脱敏为准 | 后端既有 A2-PRE-1 HTTP 证据沿用 + 页面逻辑自动化（构造真实 DTO 形态）；真实库当前无人工题待发布记录（说明） |

---

## 11. 审计结论

1. 现有 A2-1 五 Tab、统一请求层、认证守卫、状态组件与旧页面路由可直接复用。
2. 后端学生考试接口（列表/详情/start/result）已具备 A2-2 所需全部真实能力，**无需后端及数据库改动**；唯一字段缺口（详情无 releaseStatus/题型分布）按“不虚构 + 复用既有 result 开放状态”处理。
3. `start` 的真实幂等语义（同一学生同一考试唯一记录，重复调用返回同一 IN_PROGRESS 卷）支持确认页在用户显式重试时安全恢复，但前端仍必须禁止连续点击、不得在结果不确定时自动创建/重复提交或误报成功。
4. 审计完成，进入 A2-2 前端实现；严格在任务书范围内，不开发七题型答题页、人工阅卷、成绩发布页，不进入 A2-3。