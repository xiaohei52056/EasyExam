# Day 3-0 项目现状审计（教师端 / 后端）

- 项目：考易通 EasyExam
- 审计日期：2026-12-11
- 审计基线：Git `ac6fb88`（`Day 2-F-R2: 原生交卷弹窗真实点击、超时边界双层验证与30项回归`）
- 审计范围：`easyexam-web`（Vue 管理端）、`easyexam-server`（Spring Boot）、现有页面/接口/权限
- 审计性质：只读审计。本阶段未修改任何业务代码、数据库结构、接口和页面，未安装依赖，未启动 Day 3-A。
- 结论口径：所有“现状”结论均给出源码路径与关键行号，未经验证的内容一律列入“未确认事项”。

---

## 0. 审计结论摘要

1. **教师端只有 6 个页面，不存在任何成绩管理、统计分析、导出页面**；`src/views` 下仅有 `DashboardView / ExamView / LoginView / PaperView / QuestionView / SubjectView`，路由 6 条，无 `grades`/`scores` 路由。
2. **后端没有成绩查询、统计、导出相关的包、类或接口**。`easyexam-server/src/main/java` 共 70 个类，包结构为 `common / config / controller / exam / paper / question / security / student / subject / user`，没有 `grade`、`score`、`statistics`、`export`。
3. **当前成绩数据只能由学生本人读取**：`StudentExamService` 的 `result()`、`history()` 全部硬编码 `studentId = 当前登录用户`，教师侧没有任何读取考试记录的接口。
4. **阅卷链路已经完整可用且可复用**：`StudentExamService.gradeAndSubmit()` 在交卷/超时/查询时统一结算，成绩写回 `exam_record` 与 `answer_record`，Day 2 实测 21 条考试记录、91 条答题记录，成绩与答案明细一致性 0 异常。
5. **教师数据隔离已有成熟范式**：`ExamService.list()` 用 `eq(Exam::getPublisherId, SecurityUtils.currentUserId())` 做归属过滤，`getOwned()` 做单条归属校验，可直接复用到成绩查询。
6. **数据库不需要为 Day 3 四个模块改表**：成绩字段、答题明细、试卷快照、唯一约束、外键全部已具备；当前缺少的只是“查询与服务层”，不是“存储”。
7. **ECharts 6.1.0 已安装但全仓库 0 引用**，D3-B 不需要新增前端依赖。
8. **Excel 导出无任何现成能力**：前端无 `xlsx/exceljs/file-saver`，后端无 POI/EasyExcel，`http.js` 也没有二进制下载封装，是 Day 3 唯一需要新增依赖（或改用零依赖 CSV）的模块。
9. **答案泄露边界当前是干净的**：学生端 DTO `StudentPaperQuestion` 不含 `answer`/`analysis` 字段，标准答案只存在于 `exam.paper_snapshot` 与 `exam_record.paper_snapshot` 的 JSON 中。

---

## 1. 教师端现状（A 部分）

### 1.1 工程与构建

| 项 | 实际值 | 证据 |
| --- | --- | --- |
| 框架 | Vue 3.5.47 | `easyexam-web/package.json` |
| 构建 | Vite 8.4.2 + `@vitejs/plugin-vue` 6.1.1 | `easyexam-web/package.json`、`easyexam-web/vite.config.js` |
| UI | Element Plus 2.14.9（全量注册） | `easyexam-web/src/main.js` `app.use(ElementPlus)` |
| 状态 | Pinia 3.0.4 | `src/stores/app.js`、`src/stores/auth.js` |
| 路由 | Vue Router 4.6.3 | `src/router/index.js` |
| 请求 | Axios 1.22.0 | `src/api/http.js` |
| 图表 | ECharts 6.1.0（已安装，未使用） | `package.json`；`src` 内 `echarts` 命中 0 次 |
| 全局样式 | `src/styles.css`（7340 字节） | 目录实测 |
| 开发代理 | `/api` → `http://127.0.0.1:8080` | `vite.config.js` |

### 1.2 路由与权限

`easyexam-web/src/router/index.js` 注册 6 条业务路由 + 1 条兜底路由：

| 路径 | 组件 | 菜单名 |
| --- | --- | --- |
| `/login` | `views/LoginView.vue` | 登录 |
| `/` | `views/DashboardView.vue` | 工作台 |
| `/subjects` | `views/SubjectView.vue` | 课程管理 |
| `/questions` | `views/QuestionView.vue` | 题库管理 |
| `/papers` | `views/PaperView.vue` | 试卷管理 |
| `/exams` | `views/ExamView.vue` | 考试管理 |

- 全局前置守卫 `router.beforeEach`：无 token 跳 `/login?redirect=...`；已登录但 `role !== 'TEACHER'` 时清空登录态并回登录页。
- 兜底路由 `/:pathMatch(.*)*` 重定向 `/`。
- 顶部导航硬编码在 `App.vue`，共 5 个入口（工作台/课程管理/题库管理/试卷管理/考试管理），副标题仍为“教师管理端 · Day 1”。
- **结论：新增成绩页需要同时改 `router/index.js` 与 `App.vue` 导航，属于前端结构改动，不是纯新增文件。**

### 1.3 页面清单与职责

| 文件 | 行数 | 现状职责 | 数据来源 |
| --- | --- | --- | --- |
| `views/DashboardView.vue` | 132 | Stage 0 启动验证页（后端/数据库健康状态卡片） | `/api/health`、`/api/health/db` |
| `views/LoginView.vue` | 102 | 教师登录 | `/api/auth/login` |
| `views/SubjectView.vue` | 272 | 课程 CRUD | `/api/subjects` |
| `views/QuestionView.vue` | 546 | 题库 CRUD（含选项编辑、答案解析） | `/api/questions` |
| `views/PaperView.vue` | 550 | 组卷、题目分值、试卷 CRUD | `/api/papers`、`/api/questions` |
| `views/ExamView.vue` | 487 | 考试 CRUD、发布、关闭、查看详情 | `/api/exams`、`/api/papers`、`/api/subjects` |

- 所有页面统一 `script setup` + `reactive/ref` + `ElMessage/ElMessageBox`，列表页直接调用 API 模块，不经过 Pinia。
- `DashboardView` 仍是启动自检页，**不是统计看板**，Day 3-B 若要做“首页统计”需要改造该页或新建页面。

### 1.4 API 封装

`easyexam-web/src/api` 共 6 个模块：

| 模块 | 导出方法 |
| --- | --- |
| `http.js` | Axios 实例（`baseURL: '/api'`、`timeout: 10000`） |
| `auth.js` | `login`、`me`、`logout` |
| `subjects.js` | `listSubjects`、`getSubject`、`createSubject`、`updateSubject`、`deleteSubject` |
| `questions.js` | `listQuestions`、`getQuestion`、`createQuestion`、`updateQuestion`、`deleteQuestion` |
| `papers.js` | `listPapers`、`getPaper`、`createPaper`、`updatePaper`、`deletePaper` |
| `exams.js` | `listExams`、`getExam`、`createExam`、`updateExam`、`publishExam`、`closeExam` |

**不存在 `grades.js` / `scores.js` / `statistics.js` / `export.js`。**

### 1.5 请求拦截与响应解包（对 Day 3-C 有直接影响）

`src/api/http.js` 的实际行为：

1. 请求拦截器：登录接口以外，自动注入 `Authorization: Bearer <token>`（token 存 `localStorage.easyexam_token`）。
2. 响应拦截器：直接返回 `response.data`，即后端 `ApiResponse` 信封 `{ code, message, data }`；业务码非 0 时 `Promise.reject`。
3. 401：清 `easyexam_token` / `easyexam_user`，跳 `/login?redirect=...`。
4. **没有 `responseType: 'blob'` 分支，没有 `createObjectURL`/`a.download` 代码**。若后端返回二进制流，当前拦截器会把 Blob 当普通 body 返回，虽然不会崩，但错误处理（后端返回 JSON 错误）会失效。Day 3-C 必须新增独立下载通道，不能直接复用现有 `http` 实例的默认行为。

页面解包方式统一为 `body.data.records` / `body.data`（例：`views/ExamView.vue:102-103`）。

### 1.6 UI 组件库与组件结构

- 全量注册 Element Plus，未做按需引入。
- 实际使用的组件标签（全量 grep 结果）：`el-alert`、`el-button`、`el-card`、`el-checkbox`、`el-checkbox-group`、`el-col`、`el-date-picker`、`el-descriptions`、`el-descriptions-item`、`el-dialog`、`el-divider`、`el-form`、`el-form-item`、`el-input`、`el-input-number`、`el-option`、`el-pagination`、`el-radio`、`el-radio-group`、`el-row`、`el-select`、`el-switch`、`el-table`、`el-table-column`、`el-tag`。
- **没有使用 `el-tabs`、`el-drawer`、`el-progress`、`el-empty`、`el-statistic`**。Day 3-A 若要用抽屉/标签页展示成绩，需要新引入这些组件（Element Plus 已全量注册，无需装包，但属于新 UI 范式）。
- 列表页范式（`ExamView.vue`）：查询栏（`el-form inline`）+ `el-table` + `el-pagination` + 操作列按钮 + `el-dialog` 表单。成绩页可直接照此范式实现。

### 1.7 是否已有成绩相关页面/组件

- 全库搜索 `成绩|score|grade`：命中全部是“试卷总分/默认分值”类字段与登录页宣传文案（`LoginView.vue:46` “课程、题库、试卷、考试发布与成绩管理，一套系统完成”），**没有任何成绩业务实现**。
- 结论：D3-A / D3-B / D3-C 在前端都是**从零新建**，可复用的只有页面骨架与请求范式。

---

## 2. 后端现状（B 部分）

### 2.1 工程与包结构

| 项 | 实际值 | 证据 |
| --- | --- | --- |
| Spring Boot | 3.5.16 | `easyexam-server/pom.xml:10` |
| Java | 编译目标 17 | `pom.xml:21-22`、`maven.compiler.release=17` |
| 持久层 | MyBatis-Plus 3.5.19 | `pom.xml:46-54` |
| 安全 | Spring Security + JJWT 0.12.6 | `pom.xml:38-71` |
| 文档 | Springdoc 2.8.17 | `pom.xml:77-81` |
| 端口 | 8080 | `src/main/resources/application.yml` `server.port` |
| 应用版本 | `0.3.0-day2` | `application.yml` `app.version` |
| JWT 有效期 | 默认 120 分钟 | `app.jwt.expire-minutes` |
| 逻辑删除 | `deleted`（1 删除 / 0 正常） | `application.yml` `mybatis-plus.global-config` |

- 主代码 70 个 `.java`，测试 7 个 `.java`（含 `StudentExamTimeoutTest` 6 个用例）。
- 包结构：`common`、`config`、`controller`（仅 `HealthController`）、`exam`、`paper`、`question`、`security`、`student`、`subject`、`user`。
- **无 `grade`、`score`、`statistics`、`export` 包；无 Mapper XML；无 `@Select` 自定义聚合 SQL。**

### 2.2 现有接口全清单

| 方法 | 路径 | 控制器 | 权限 |
| --- | --- | --- | --- |
| GET | `/api/health` | `controller/HealthController` | 匿名 |
| GET | `/api/health/db` | `controller/HealthController` | 匿名 |
| POST | `/api/auth/login` | `user/controller/AuthController` | 匿名 |
| GET | `/api/auth/me` | `user/controller/AuthController` | 登录 |
| POST | `/api/auth/logout` | `user/controller/AuthController` | 登录 |
| GET/POST | `/api/subjects` | `subject/controller/SubjectController` | TEACHER |
| GET/PUT/DELETE | `/api/subjects/{id}` | 同上 | TEACHER |
| GET/POST | `/api/questions` | `question/controller/QuestionController` | TEACHER |
| GET/PUT/DELETE | `/api/questions/{id}` | 同上 | TEACHER |
| GET/POST | `/api/papers` | `paper/controller/PaperController` | TEACHER |
| GET/PUT/DELETE | `/api/papers/{id}` | 同上 | TEACHER |
| GET | `/api/exams` | `exam/controller/ExamController` | TEACHER |
| POST | `/api/exams` | 同上 | TEACHER |
| GET/PUT | `/api/exams/{id}` | 同上 | TEACHER |
| POST | `/api/exams/{id}/publish` | 同上 | TEACHER |
| POST | `/api/exams/{id}/close` | 同上 | TEACHER |
| GET | `/api/student/exams` | `student/controller/StudentExamController` | STUDENT |
| GET | `/api/student/exams/{examId}` | 同上 | STUDENT |
| POST | `/api/student/exams/{examId}/start` | 同上 | STUDENT |
| GET | `/api/student/exam-records/{recordId}` | 同上 | STUDENT |
| PUT | `/api/student/exam-records/{recordId}/answers` | 同上 | STUDENT |
| POST | `/api/student/exam-records/{recordId}/submit` | 同上 | STUDENT |
| GET | `/api/student/exam-records/{recordId}/result` | 同上 | STUDENT |
| GET | `/api/student/history` | 同上 | STUDENT |

**教师侧没有任何读取 `exam_record` / `answer_record` 的接口。** 这是 D3-A 的核心缺口。

`ExamController.list` 查询参数：`page`（默认 1）、`size`（默认 10）、`subjectId`、`keyword`、`status`。

### 2.3 关键领域模型

| 类 | 表 | 关键字段 |
| --- | --- | --- |
| `student/entity/ExamRecord` | `exam_record` | `id`、`examId`、`studentId`、`paperId`、`paperSnapshot`、`status`、`startTime`、`deadline`、`submitTime`、`objectiveScore`、`totalScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount`、`deleted` |
| `student/entity/AnswerRecord` | `answer_record` | `id`、`examRecordId`、`questionId`、`questionType`、`answer`、`isCorrect`、`score`、`questionScore` |
| `exam/entity/Exam` | `exam` | `id`、`paperId`、`subjectId`、`title`、`paperSnapshot`、`startTime`、`endTime`、`durationMinutes`、`status`、`publisherId`、`publishedAt` |
| `user/entity/SysUser` | `sys_user` | `id`、`username`、`password`(BCrypt)、`realName`、`role`、`status` |
| `student/dto/StudentResult` | — | `recordId`、`examId`、`examTitle`、`status`、`startTime`、`deadline`、`submitTime`、`objectiveScore`、`totalScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount` |
| `exam/dto/ExamView` | — | `id`、`paperId`、`paperTitle`、`subjectId`、`subjectName`、`title`、`description`、`startTime`、`endTime`、`durationMinutes`、`status`、`publisherId`、`publishedAt`、`paperTotalScore`、`paperQuestionCount`、`hasSnapshot`、`createdAt`、`updatedAt` |
| `exam/dto/PaperSnapshotItem` | — | `questionId`、`type`、`content`、`options`、`answer`、`analysis`、`difficulty`、`score`、`sortOrder` |

**关键事实：`AnswerRecord` 没有题干、选项、标准答案的快照字段。** Day 3-D 的“历史答题详情”只能从 `exam_record.paper_snapshot`（JSON）解析题目内容，再与 `answer_record` 按 `questionId` 合并；不能依赖 `question` 表（教师可能已改题或逻辑删除）。

### 2.4 阅卷与成绩产出（可复用核心）

`student/service/StudentExamService.java`（607 行）是唯一成绩产出方：

| 方法 | 行号 | 作用 |
| --- | --- | --- |
| `start(Long examId)` | 126 | 开考，生成 `exam_record`，写入 `paper_snapshot` |
| `paper(Long recordId)` | 185 | 取答题纸；若已超时先结算 |
| `saveAnswers(Long recordId, request)` | 203 | 保存答案；超时先结算 |
| `submit(Long recordId)` | 264 | 手动交卷，幂等 |
| `result(Long recordId)` | 279 | 学生本人成绩 |
| `history()` | 297 | 学生本人历史 |
| `gradeAndSubmit(record, now, timeout)` | 328 | 统一阅卷：逐题比对快照答案，写 `exam_record` + `answer_record` |
| `calculateDeadline(start, exam)` | 507 | 服务端计算截止时间 |
| `isExpired(record, now)` | 512 | `now.isAfter(deadline)` 严格大于 |
| `getRecordForUpdate(...)` | 531 | `LIMIT 1 FOR UPDATE` 行锁，保证并发幂等 |

- 阅卷规则：`StudentAnswerGrader.isCorrect(type, raw, item.answer())`，单选/判断完全一致得分，多选集合完全一致得分，否则 0 分。
- 所有学生侧查询都带 `eq(ExamRecord::getStudentId, student.id())`，**没有教师侧入口**。
- 结论：D3-A 只需新增“教师查询 + 归属校验”，**不需要重写或复制阅卷逻辑**；成绩必须继续由后端计算，前端只读。

### 2.5 权限与数据隔离

`config/SecurityConfig.java:53-65`：

- `OPTIONS /**` 放行；
- 白名单：`/api/auth/login`、`/api/health/**`、`/v3/api-docs/**`、`/swagger-ui/**`、`/swagger-ui.html`、`/error`；
- `/api/subjects/**`、`/api/questions/**`、`/api/papers/**`、`/api/exams/**` → `hasRole("TEACHER")`；
- `/api/student/**` → `hasRole("STUDENT")`；
- 其余 `authenticated()`。
- CORS 仅允许 `http://localhost:5173` 与 `http://127.0.0.1:5173`。
- 角色来源：`security/JwtAuthenticationFilter` + `security/JwtService` + `security/LoginUser`；`security/SecurityUtils.currentUserId()` 取当前用户 ID。

教师归属校验范式（`exam/service/ExamService.java`）：

- `list()` 第 81 行：`.eq(Exam::getPublisherId, SecurityUtils.currentUserId())`
- `getOwned(id)` 第 254 行：`exam.getPublisherId()` 不等于当前用户即抛 404/403 类业务异常
- `publish()` 第 134 行、`buildSnapshot()` 第 221 行：发布时把 `PaperSnapshotItem` 列表序列化进 `exam.paper_snapshot`

**Day 3 所有教师成绩接口必须复用同一范式：先校验 `exam.publisher_id = 当前教师`，再查记录。** 不能只按 `examId` 查，否则教师可越权读取他人考试。

### 2.6 统计与导出能力

- 无统计服务、无聚合 SQL、无定时任务、无缓存。
- 无 `ResponseEntity<byte[]>`、无 `OutputStream`、无文件下载实现。
- `spring-boot-starter-web` 已具备返回二进制流的能力，但需要新写 Controller 方法。
- 无 Excel 依赖（详见 `DAY_3_0_TECH_STACK_AUDIT.md`）。

### 2.7 统一响应与异常

- `common/ApiResponse<T>`：`{code, message, data}`，`ok()` 固定 `code=0`。
- `common/PageResult<T>`：`{page, size, total, records}`。
- `common/GlobalExceptionHandler`：业务异常按 `BusinessException.status` 返回；参数校验 400；请求体不可读 400“请求体格式错误”；唯一键/外键冲突 409；兜底 500。
- **Day 3 新接口必须沿用 `ApiResponse` + `PageResult`，错误统一走 `BusinessException`，不得自定义响应结构。**

---

## 3. 端到端链路现状

已验收的真实链路（Day 2 PASS）：

```
教师登录 → 创建课程 → 录题 → 组卷 → 发布考试
   → 学生登录 → 考试大厅 → 开始考试（生成 exam_record + 快照）
   → 答题保存（answer_record）→ 交卷/超时 → gradeAndSubmit 自动阅卷
   → 学生 result/history 查成绩
```

缺口：

```
教师查看本场考试成绩（无接口、无页面）
教师查看成绩分布/统计（无接口、无图表）
教师导出成绩（无接口、无依赖、无下载封装）
学生查看历史答题详情（无接口、无页面，只有总分）
```

---

## 4. 审计发现的风险

| 编号 | 风险 | 说明 | 影响模块 |
| --- | --- | --- | --- |
| R1 | 教师越权读取他人考试 | 若新接口只按 `examId` 查询、不校验 `publisherId`，教师可读任意考试记录 | D3-A/B/C |
| R2 | 标准答案泄露 | `paper_snapshot` 内含 `answer`/`analysis`；若成绩列表 DTO 直接复用快照对象，会把答案发给前端（教师端可接受，但学生端绝不可） | D3-A/D |
| R3 | 学生越权读他人答卷 | 新详情接口必须校验 `exam_record.student_id = 当前学生`，不能只按 `recordId` | D3-D |
| R4 | 未交卷记录被提前展示 | `IN_PROGRESS` 记录不应出现在成绩列表的“已出分”口径中，也不应展示答案 | D3-A/B |
| R5 | 空考试/单条记录导致统计异常 | 实测 exam 13、exam 11 无任何记录；exam 21/20 仅 1 条。除零、`max/min` 空集必须处理 | D3-B |
| R6 | 导出行数与列表不一致 | 导出若另写一套查询条件，容易与列表筛选口径漂移 | D3-C |
| R7 | 前端拦截器吞掉二进制错误 | `http.js` 默认按 JSON 解包，导出失败时无法提示后端错误信息 | D3-C |
| R8 | 快照与题库漂移 | `answer_record` 无题目内容快照，详情必须读 `exam_record.paper_snapshot`；若快照损坏则无法还原 | D3-D |
| R9 | 逻辑删除记录混入 | `exam_record.deleted=1` 的记录必须排除；`answer_record` 无 `deleted` 字段 | D3-A/D |
| R10 | 时间格式 | Jackson 全局 `yyyy-MM-dd HH:mm:ss`，新接口时间字段必须沿用，不能用 ISO `T` | 全部 |

---

## 5. 未确认事项（需负责人拍板）

1. **成绩列表维度**：当前数据库无班级表、无学生-班级关联。成绩只能按“考试 → 学生记录”展示。若必须按班级筛选，需要新增表结构（本阶段禁止），需负责人明确是否放弃班级维度。
2. **D3-D 是否展示标准答案与解析**：涉及教学口径。可选：只显示对错与得分；或提交后显示正确答案+解析。
3. **Excel 导出格式**：真 `.xlsx`（需新增后端 POI/EasyExcel 依赖，本机 Maven 仓库无缓存，需联网下载）还是 `.csv`（UTF-8 BOM，零依赖，Excel 可直接打开）。
4. **首页统计范围**：是改造现有 `DashboardView`（当前为健康检查页），还是新增独立“数据看板”路由。
5. **成绩列表是否需要分页 + 关键字搜索**：当前单场考试最多 2 条记录，但接口设计应按可分页实现，避免后续返工。

---

## 6. 审计方法与证据来源

- Git：`D:\Git\cmd\git.exe log --oneline -1`、`git status --short`
- 前端：`package.json`、`vite.config.js`、`src/main.js`、`src/router/index.js`、`src/App.vue`、`src/api/*.js`、`src/views/*.vue`（逐文件行数统计）
- 后端：`pom.xml`、`application.yml`、`src/main/java/com/easyexam/**`（70 个类）、`src/test/java/**`（7 个类）
- 数据库：`database/01_schema.sql`、`information_schema.tables`、各表 `COUNT(*)`、一致性 SQL（详见 `DAY_3_0_DATABASE_AUDIT.md`）
- 关键词检索：`echarts`、`xlsx|exceljs|file-saver|createObjectURL|responseType`、`成绩|score|grade`、`@GetMapping|@PostMapping|...`
- 本阶段未启动服务、未改代码；数据库查询均为只读 `SELECT`。
