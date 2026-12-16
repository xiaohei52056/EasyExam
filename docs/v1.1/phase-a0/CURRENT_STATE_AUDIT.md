# 考易通 EasyExam V1.1 Phase A0 现状审计报告

- 审计日期：2026-12-16
- 仓库路径：`D:\vibe coding\EasyExam`
- 当前分支：`main`
- 审计基线提交：`d03be8fe813cb5830a6f529674cd5d4e01737847`（2026-12-12 19:29:21 +0800，`docs: record day 3-f final commits`）
- 审计方式：逐文件读取三端源码、数据库脚本与文档；执行只读查询与构建/测试命令取证；未修改任何业务代码、数据库结构、依赖或既有测试。
- 说明：本报告是 V1.0（Day 3-F 交付）的现状基线，所有结论均来自仓库真实文件或本次实际命令输出；历史验收数据来自 `docs/` 既有报告，本次未重新执行其外部回归脚本。

---

## 1. 工程总览

### 1.1 目录结构

```text
EasyExam/
├── easyexam-server/          Spring Boot 3.5.16 后端（Java 17 编译目标，本机 JDK 21 运行）
├── easyexam-web/             Vue 3 + Vite 8.4.2 + Element Plus 教师管理端
├── easyexam-miniprogram/     微信原生小程序学生端（8 个页面）
├── database/                 00_create_database / 01_schema / 02_seed / 03_day1_migration / 04_day2_migration
├── docs/                     历史交付报告、API_CONTRACT.md、KNOWN_ISSUES.md、evidence/（119 个证据文件）
├── scripts/                  启动、环境与 Day1~Day3 验收脚本；.env.local 为本机密钥（已 gitignore）
├── logs/                     运行日志（已 gitignore）
└── README.md
```

### 1.2 版本与技术栈（来自 `pom.xml`、`package.json`、`project.config.json`）

| 工程 | 关键依赖/配置 |
|---|---|
| easyexam-server | Spring Boot 3.5.16、Spring Web、Spring Security、JJWT 0.12.6、MyBatis-Plus、MySQL Connector/J、Springdoc OpenAPI、Jakarta Validation；Java 17 编译目标；`app.version=0.3.0-day2` |
| easyexam-web | Vue 3、Vite 8.4.2、Element Plus、Vue Router、Pinia、Axios、ECharts；开发端口 5173，`/api` 代理到 `http://127.0.0.1:8080` |
| easyexam-miniprogram | 微信原生小程序（WXML/WXSS/JS/JSON），AppID `wxa4c6d651463a521f`，`apiBaseUrl=http://127.0.0.1:8080`，无 tabBar，入口页 `pages/login/login` |
| database | MySQL 8.0.39，库名 `easyexam`，应用账号 `easyexam_dev@127.0.0.1`；9 张业务表 |

---

## 2. 教师端（Vue 管理端）现状

### 2.1 路由与页面清单

路由文件：`easyexam-web/src/router/index.js`。共 7 个业务路由（登录 + 6 个业务页，另有 `/:pathMatch(.*)*` 兜底重定向到 `/`），全部为静态导入，无路由懒加载。

| 路由 | 组件 | 页面名称 | 实际能力 |
|---|---|---|---|
| `/login` | `views/LoginView.vue` | 登录 | 账号密码登录，保存 JWT 与用户信息；教师角色进入管理端 |
| `/` | `views/DashboardView.vue` | 首页 | **仍是 Stage 0 启动验证页**：只展示 `/api/health`、`/api/health/db` 状态和“下一步 Day1”占位文案，不是教学工作台 |
| `/subjects` | `views/SubjectView.vue` | 课程管理 | 列表分页、按关键字/状态筛选、新建/编辑/删除弹窗、停用启用 |
| `/questions` | `views/QuestionView.vue` | 题库管理 | 列表分页，按课程/题型（仅 SINGLE、MULTIPLE、JUDGE）/关键字/状态/难度筛选；新建/编辑/删除/启停；动态选项编辑器（单选/多选/判断） |
| `/papers` | `views/PaperView.vue` | 试卷管理 | 列表分页、按课程/状态/标题筛选；新建/编辑试卷、手动选题与配分、总分与题数由后端计算；仅 DRAFT 可编辑删除 |
| `/exams` | `views/ExamView.vue` | 考试管理 | 列表分页、按课程/状态/标题筛选；从试卷创建考试草稿、编辑草稿、发布（冻结快照）、关闭已发布考试；内嵌成绩列表/详情抽屉、统计面板与 CSV 导出入口 |
| `/grades` | `views/GradesView.vue` | 成绩管理 | 成绩查询页：选择考试、筛选成绩、查看统计面板、查看答卷详情、导出 CSV |

### 2.2 全局外壳（`src/App.vue`）

- 顶栏副标题固定为“教师管理端 · Day 1”，页脚固定为“本地开发环境 · 后端 localhost:8080 · 前端 localhost:5173”，属于开发期文案。
- 侧边/顶部导航只有 6 项：首页、课程管理、题库管理、试卷管理、考试管理、成绩管理。
- 没有教师头像下拉、修改密码、退出登录之外的账户中心；没有待阅卷提醒；没有独立的工作台聚合接口。
- 全局样式集中在 `src/styles.css`；API 封装集中在 `src/api/{http,auth,subjects,questions,papers,exams,grades}.js`；Pinia store 为 `stores/auth.js` 与 `stores/app.js`。

### 2.3 已有页面缺口（与 V1.1 页面改版直接相关）

1. 首页是占位页，没有课程/题库/试卷/考试/待阅卷的聚合数据。
2. 没有独立“考试详情”页：考试列表只能完成发布/关闭与简单抽屉，缺少考试概览、考生名单、阅卷进度、成绩发布状态。
3. 没有“主观题阅卷中心”：当前只支持全自动客观题，不存在人工打分入口。
4. 题库只支持 3 种客观题型，不支持填空、简答、多媒体作答、编程题。
5. 页面文案仍保留“Stage 0 / Day 1 / localhost”等开发调试痕迹。
6. 没有班级与学生管理、公告管理、试卷预览等能力。

---

## 3. 学生端（微信小程序）现状

### 3.1 页面与导航清单

`app.json` 注册 8 个页面，无 tabBar，首页为登录页；登录后 `wx.reLaunch` 到考试大厅；各页之间使用 `wx.navigateTo / redirectTo / reLaunch` 跳转。

| 页面路径 | 名称 | 实际能力与跳转 |
|---|---|---|
| `pages/login/login` | 学生登录 | 测试账号登录；校验角色必须为 STUDENT；保存 `easyexam_token`、`easyexam_user` |
| `pages/hall/hall` | 考试大厅 | 拉取 `/api/student/exams`，展示考试卡片、状态（未开始/可参加/进行中/已交卷/已结束）、剩余时间；进入详情或继续答题 |
| `pages/detail/detail` | 考试详情 | 拉取考试详情（不含题目与答案）；显示时间窗口、时长、题数、总分；点击“开始考试”调用 start 接口并跳转答题页 |
| `pages/answer/answer` | 在线答题 | 恢复答卷（`GET /api/student/exam-records/{recordId}`）；仅渲染 SINGLE（radio）/ MULTIPLE（checkbox）/ JUDGE（正确/错误按钮）；400ms 防抖批量自动保存、失败重试 3 次（间隔 1.5s）、交卷前冲刷；本地倒计时展示，`remainingSeconds<=300` 变警示；答题卡弹层；手动交卷确认；倒计时归零自动交卷；409 跳成绩页 |
| `pages/result/result` | 成绩页 | 展示总分、答对/答错/未答、交卷/开始时间、成绩说明；入口：查看答题详情、返回考试大厅、查看历史考试 |
| `pages/history/history` | 历史考试 | 分页加载已交卷记录（size=30），展示分数与对错统计，点击进入成绩页；下拉刷新 |
| `pages/review/review` | 历史答题详情 | 调用 review 接口；展示概览、逐题选项对错标记、我的答案、正确答案、解析；只处理 SINGLE/MULTIPLE/JUDGE 的答案展示 |
| `pages/index/index` | 入口页 | 存在但未在主导航流程中使用（登录页为第一页） |

### 3.2 工具与本地存储（`utils/`）

| 文件 | 职责 |
|---|---|
| `utils/request.js` | 封装 `wx.request`：拼接 `apiBaseUrl`、附带 `Authorization: Bearer <token>`、统一解包 `{code,message,data}`、401 清理登录态并回登录页、超时与错误消息处理 |
| `utils/api.js` | 封装学生端全部接口：login、listExams、getExam、startExam、getRecord、saveAnswers、submitExam、getResult、history、getReview |
| `utils/auth.js` | Token/用户信息读写（`easyexam_token`、`easyexam_user`）、`requireLogin()`、退出清理 |
| `utils/format.js` | 时间格式、剩余时间 `mm:ss`、状态中文标签（含 `TIMEOUT_SUBMITTED` 显示“超时交卷”） |

### 3.3 学生端缺口

1. 没有首页（登录后直接进考试大厅），缺少“进行中的考试、可参加考试、最近成绩”的聚合入口。
2. 答题页只认识 3 种客观题，没有任何长文本、多空、附件、代码输入组件。
3. 交卷只弹出“确认交卷”，没有未答题提醒、题目标记、题型导航。
4. 成绩页只处理“已出分”状态，没有“待人工阅卷 / 待发布”状态。
5. 历史答题详情只按 A/B/C 选项渲染，不能展示多空答案、参考要点、附件或代码。
6. 没有错题本。

---

## 4. 后端现状

### 4.1 分层与模块

包根：`easyexam-server/src/main/java/com/easyexam`。按业务域分包：`user`、`subject`、`question`、`paper`、`exam`、`student`、`grade`、`common`、`config`、`security`。每个域内包含 `controller / service / dto`，实体与 Mapper 位于对应域下；统一响应 `ApiResponse<T>`、分页 `PageResult<T>`、业务异常 `BusinessException`、全局异常处理 `GlobalExceptionHandler`。

### 4.2 Controller 与接口清单（全部已实现）

| Controller | 方法与路径 | 角色 | 说明 |
|---|---|---|---|
| `HealthController` | `GET /api/health`、`GET /api/health/db` | 公开 | 服务与数据库健康检查 |
| `AuthController` | `POST /api/auth/login` | 公开 | 校验用户名/BCrypt 密码，返回 JWT（默认 120 分钟）与用户信息 |
| | `GET /api/auth/me` | 登录用户 | 当前用户信息 |
| | `POST /api/auth/logout` | 登录用户 | 无状态退出（前端清 Token） |
| `SubjectController` | `GET/POST /api/subjects`、`GET/PUT/DELETE /api/subjects/{id}` | TEACHER | 课程分页/详情/增改/逻辑删除；按教师归属隔离，跨教师 404；有关联数据删除返回 409 |
| `QuestionController` | `GET/POST /api/questions`、`GET/PUT/DELETE /api/questions/{id}`、`PATCH /api/questions/{id}/status` | TEACHER | 题库 CRUD；仅支持 SINGLE/MULTIPLE/JUDGE；答案规范化；模板选项 A–H；被试卷引用禁止删除；跨教师 404 |
| `PaperController` | `GET/POST /api/papers`、`GET/PUT/DELETE /api/papers/{id}` | TEACHER | 试卷列表/详情/新建/修改/逻辑删除；仅 DRAFT 可改删；总分与题数由后端重算；题目须属于同课程且属于当前教师；重复题 400；被考试引用 409 |
| `ExamController` | `GET/POST /api/exams`、`GET/PUT /api/exams/{id}`、`POST /api/exams/{id}/publish`、`POST /api/exams/{id}/close` | TEACHER | 考试草稿/编辑/发布/关闭；发布时校验结束时间晚于服务端当前时间，冻结 `paper_snapshot`，试卷状态置 PUBLISHED；关闭后不可重发 |
| `GradeController` | `GET /api/exams/{examId}/records`、`GET /api/exams/{examId}/records/{recordId}`、`GET /api/exams/{examId}/records/export`、`GET /api/exams/{examId}/statistics` | TEACHER | 成绩分页筛选排序、答卷逐题详情、CSV 导出、统计（5 段分布 + 单题正确率） |
| `StudentExamController` | `GET /api/student/exams`、`GET /api/student/exams/{examId}`、`POST /api/student/exams/{examId}/start`、`GET /api/student/exam-records/{recordId}`、`PUT /api/student/exam-records/{recordId}/answers`、`POST /api/student/exam-records/{recordId}/submit`、`GET /api/student/exam-records/{recordId}/result`、`GET /api/student/history`、`GET /api/student/exam-records/{recordId}/review` | STUDENT | 考试大厅/详情/开始/恢复/保存/提交/成绩/历史/历史答题详情；全部校验记录归属，跨学生 404 |

### 4.3 认证与权限（`config/SecurityConfig.java`、`security/`）

- Spring Security 无状态会话；关闭 CSRF；仅允许开发源 CORS（Vue 本地 5173）。
- JWT：HS256（JJWT 0.12.6），密钥来自环境变量 `JWT_SECRET`（要求不少于 32 字节，测试 `JwtServiceTest.shortSecretIsRejected` 覆盖），有效期由 `JWT_EXPIRE_MINUTES` 控制，默认 120 分钟（登录响应 `expiresIn=7200`）。
- JWT 过滤器每次请求解析 Token、校验签名/过期/用户状态，并把当前用户放入 SecurityContext；Token 过期、签名无效、用户禁用或不存在返回 401。
- 路径级授权：`/api/auth/login`、`/api/health/**` 公开；`/api/auth/me`、`/api/auth/logout` 需登录；`/api/subjects/**`、`/api/questions/**`、`/api/papers/**`、`/api/exams/**` 需 `ROLE_TEACHER`；`/api/student/**` 需 `ROLE_STUDENT`。
- 服务层二次校验：课程/题目/试卷/考试按当前教师 ID 过滤归属，越权按 404 处理；考试记录按当前学生 ID 校验归属，越权按 404 处理；学生 DTO 与教师 DTO 分离。
- 密码：BCrypt 存储；`sys_user.password` 为 BCrypt 哈希；演示账号密码保存在本机 `scripts/.env.local`（gitignore）。

### 4.4 核心 Service 与判分逻辑

| 类 | 现状职责 |
|---|---|
| `QuestionService` / `QuestionAnswerNormalizer` | 题型白名单仅 `SINGLE/MULTIPLE/JUDGE`；单选 2–8 选项 A–H，答案必须在选项中；多选答案去重排序（`A,C`）；判断答案兼容 `T/TRUE/正确/1` 与 `F/FALSE/错误/0`，统一为 T/F；解析 ≤2000 字，题干 ≤5000 字 |
| `PaperService` | 组卷校验、重复题检测、分值与总分重算、DRAFT 状态机、发布后锁定 |
| `ExamService` | 考试草稿/发布/关闭；`buildSnapshot()` 把题目类型、题干、选项、答案、解析、难度、分值、顺序写入 `exam.paper_snapshot`；发布同时把试卷置为 PUBLISHED |
| `StudentExamService` | 大厅状态计算（NOT_STARTED/AVAILABLE/IN_PROGRESS/SUBMITTED/ENDED）；开始考试创建唯一 `exam_record` 与空 `answer_record`；`deadline=min(开始时间+时长, 考试结束时间)`；保存答案规范化并校验状态/归属/deadline；提交用 `SELECT ... FOR UPDATE` 行锁 + 幂等；超时自动交卷状态 `TIMEOUT_SUBMITTED`；交卷时间截断到秒；成绩/历史/review DTO 组装 |
| `StudentAnswerGrader` | 仅 3 题型：单选/判断完全一致得满分；多选集合完全一致得满分，否则 0 分；空答 0 分 |
| `GradeStatisticsCalculator` | 仅基于已交卷/超时交卷记录计算：参考人数、已交卷/未交卷/超时数、均分/最高/最低、及格线（总分×60%）、优秀线（总分×85%）、及格率/优秀率、5 段分布（0-59/60-69/70-79/80-89/90-100%）、单题作答人数与正确率；无数据返回 null，不拿 0 冒充 |
| `GradeService` | 教师成绩列表筛选排序（keyword/status/minScore/maxScore/sortBy/order）、答卷详情（读取记录快照而非当前题库）、统计接口 |
| `GradeCsvExportService` / `GradeCsvWriter` | 无 POI 的流式 CSV：UTF-8 BOM、CRLF、RFC 4180 转义、公式注入防护（含前导空白绕过防护）、固定 10 列表头、文件名清理与 RFC 5987 编码；`IN_PROGRESS` 成绩留空 |

### 4.5 关键 DTO/VO（与 V1.1 扩展直接相关）

- `exam/dto/PaperSnapshotItem`：`questionId, type, content, options, answer, analysis, difficulty, score, sortOrder`（9 个字段，无 `gradingMode/answerConfig`）。
- `question/dto/QuestionRequest`：`subjectId, type, content, options, answer(@NotBlank,@Size<=255), analysis, difficulty, defaultScore, status`。
- `question/dto/QuestionView`：`id, subjectId, subjectName, type, content, options, answer, analysis, difficulty, defaultScore, creatorId, status, createdAt, updatedAt`。
- `student/dto/StudentPaperQuestion`：`questionId, type, content, options, score, sortOrder, selectedAnswer, answered`（刻意不含答案/解析）。
- `student/dto/StudentResult`：`recordId, examId, examTitle, status, startTime, deadline, submitTime, objectiveScore, totalScore, correctCount, wrongCount, unansweredCount, questionCount`。
- `student/dto/StudentReviewDetail / StudentReviewQuestion`：review 专用 DTO，含标准答案、解析、判题与得分；`reviewStatus` 当前固定 `COMPLETED`；项目不存在独立人工阅卷状态字段。
- `grade/dto/ExamRecordView / ExamRecordDetail / ExamRecordQuestion`：教师成绩列表/详情/逐题明细；`IN_PROGRESS` 时 `isCorrect/score` 为 null。
- `grade/dto/ExamStatistics / QuestionStatistics / ScoreBucket`：统计输出。

### 4.6 后端缺口

1. 题型白名单、校验、判分、DTO 全部硬编码为 3 种客观题。
2. 无人工阅卷、无阅卷状态、无成绩发布状态、无主观题得分拆分。
3. 无文件上传/下载/附件绑定能力（代码检索 `MultipartFile|upload|OSS|MinIO` 无业务实现）。
4. 无教师工作台聚合接口、无学生首页概览接口、无班级/学生管理接口、无错题本接口。
5. 数据库已有 `announcement` 表与 1 条种子数据，但后端无公告模块（代码检索 `announcement|Announcement` 为 0 处）。
6. `application.yml` 中 `app.version` 仍为 `0.3.0-day2`；`OpenApiConfig` 描述仍为“教师端与管理端 Day 1 接口”、版本 `0.2.0-day1`（开发期遗留文案）。

---

## 5. 数据库现状（`database/01_schema.sql` 与本次只读查询）

### 5.1 表清单与关键字段

| 表 | 主键/唯一键 | 关键字段 | 索引/外键 | 说明 |
|---|---|---|---|---|
| `sys_user` | PK `id`；UK `username` | `password`(BCrypt)、`real_name`、`role`(TEACHER/STUDENT)、`status`、`deleted` | `idx_sys_user_role` | 无班级、无邮箱/手机号字段 |
| `subject` | PK `id`；UK `code` | `name`、`code`、`description`、`teacher_id`、`status`、`deleted` | `idx_subject_teacher`；FK→sys_user | 课程编码全局唯一 |
| `question` | PK `id` | `subject_id`、`type` VARCHAR(20)、`content` TEXT、`options` JSON、`answer` VARCHAR(255)、`analysis` TEXT、`difficulty`、`default_score` DECIMAL(5,2)、`creator_id`、`status`、`deleted` | `idx_question_subject/type/creator`；FK→subject、sys_user | 无 `answer_config`、无 `grading_mode`；`answer` 为 NOT NULL 255 字符 |
| `paper` | PK `id` | `subject_id`、`title`、`description`、`total_score` DECIMAL(6,2)、`question_count`、`duration_minutes`、`creator_id`、`status`(DRAFT/PUBLISHED/CLOSED)、`deleted` | `idx_paper_subject/creator/status`；FK→subject、sys_user | — |
| `paper_question` | PK `id`；UK `(paper_id, question_id)` | `score` DECIMAL(5,2)、`sort_order` | `idx_paper_question_paper/question`；FK→paper、question | 纯关联，无题型冗余字段 |
| `exam` | PK `id` | `paper_id`、`subject_id`、`title`、`description`、`paper_snapshot` JSON、`start_time`、`end_time`、`duration_minutes`、`status`、`publisher_id`、`published_at`、`deleted` | `idx_exam_paper/subject/status/time`；FK→paper、subject、sys_user | 无人工题统计字段 |
| `exam_record` | PK `id`；UK `(exam_id, student_id)` | `paper_id`、`paper_snapshot` JSON、`status`(IN_PROGRESS/SUBMITTED/TIMEOUT_SUBMITTED)、`start_time`、`deadline`、`submit_time` DATETIME、`objective_score` DECIMAL(6,2)、`total_score` DECIMAL(6,2)、`correct_count`、`wrong_count`、`unanswered_count`、`question_count`、`deleted` | `idx_exam_record_student/status`；FK→exam、sys_user、paper | 无 `subjective_score`、`grading_status`、`release_status` |
| `answer_record` | PK `id`；UK `(exam_record_id, question_id)` | `question_type` VARCHAR(20)、`answer` VARCHAR(255) NOT NULL DEFAULT ''、`is_correct` TINYINT、`score` DECIMAL(5,2)、`question_score` DECIMAL(5,2) | `idx_answer_record_question`；FK→exam_record、question | `answer` 仅 255 字符，无法承载长文本/代码/附件 |
| `announcement` | PK `id` | `title`、`content`、`publisher_id`、`status`、`published_at`、`deleted` | `idx_announcement_status/published`；FK→sys_user | 仅建表与种子数据，无后端/前端使用 |

### 5.2 本次只读查询实测数据（2026-12-16）

- MySQL：`8.0.39`，库 `easyexam`，连接用户 `easyexam_dev@127.0.0.1`，9 张表与脚本一致。
- 表行数：`sys_user=3`、`subject=4`、`question=10`、`paper=4`、`paper_question=9`、`exam=44`、`exam_record=48`、`answer_record=220`、`announcement=1`。
- 有效数据分布（`deleted=0`）：用户 TEACHER=1、STUDENT=2；题目 SINGLE=5、MULTIPLE=2、JUDGE=2（其余 1 条为逻辑删除）；课程 2 条有效；考试 CLOSED=1、PUBLISHED=43；考试记录 IN_PROGRESS=2、SUBMITTED=36、TIMEOUT_SUBMITTED=10。

### 5.3 迁移脚本现状

- `00_create_database.sql`、`01_schema.sql`、`02_seed.sql`、`03_day1_migration.sql`、`04_day2_migration.sql` 均已存在；种子脚本包含演示账号、课程、题目、试卷、考试与 1 条公告。
- 尚无 `05_*` V1.1 迁移脚本；数据库变更需新增独立脚本并保持 01–04 原样可重放。

---

## 6. 构建、测试与环境取证（本次实际执行）

| 检查项 | 命令 | 结果 |
|---|---|---|
| 运行时版本 | `git --version` / `java -version` / `mvn -version` / `node --version` / `npm --version` / `mysql --version` | Git 2.50.1、OpenJDK 21.0.13.1（Temurin）、Maven 3.9.16、Node v22.23.2、npm 10.9.8、MySQL 8.0.39 |
| 端口状态 | `Get-NetTCPConnection -State Listen` | 3306 监听（MySQL）；8080、5173 未监听 |
| 后端单元测试 | `easyexam-server` 下 `mvn -q -DskipTests=false test` | **退出码 0**；10 个测试类、**44/44 通过**（0 failures / 0 errors / 0 skipped）；surefire 报告时间 2026-12-16 10:17:04 |
| Vue 生产构建 | `easyexam-web` 下 `npm run build` | **退出码 0**；Vite 8.4.2，2272 模块，2.60s；产物 `dist/assets/index-Cc8XpmWB.js` 1,665.10 kB（gzip 543.89 kB，超过 500 kB 警告）、`index-D3uoTIJL.css` 372.82 kB |
| 小程序静态检查 | `node .\scripts\check-miniprogram.js` | **PASS**；JS 13 / JSON 12 / WXML 8 / WXSS 9；8 个页面文件齐全且入口页为 `pages/login/login` |
| MySQL 只读查询 | `mysql --execute`（从 `scripts/.env.local` 读取本机凭据，未输出密码） | 成功，结果见 5.2 |
| 小程序真机/开发者工具运行 | 未在本轮执行 | 本轮仅做静态检查；历史真实运行证据位于 `docs/evidence/`（119 个文件，含 Day2-F-R1、Day3-D 截图与 JSON） |
| 后端运行时启动 | 未在本轮执行 | 本轮未启动 8080 服务；历史验收证据见既有报告 |

### 6.1 已有测试覆盖主题（用于评估 V1.1 回归影响）

- `ApiResponseTest`(2)：统一响应。
- `AuthServiceTest`(4)：登录成功、密码错误 401、禁用 403、用户不存在 401。
- `JwtServiceTest`(3)：签发解析、过期拒绝、短密钥拒绝。
- `QuestionAnswerNormalizerTest`(4)：选项规范化、单选/多选/判断答案规范化。
- `StudentAnswerGraderTest`(6)：3 种题型判分与保存校验。
- `StudentExamTimeoutTest`(7)：deadline 计算、边界保存/提交、超时自动阅卷、重复提交幂等、秒级截断。
- `StudentDtoSecurityTest`(3)：学生试卷/结果/review DTO 字段暴露边界。
- `StudentReviewServiceTest`(5)：review 得分/未答状态、跨学生 404、进行中 409、已交卷未阅卷 409、教师 403。
- `GradeStatisticsCalculatorTest`(5)：实际总分折算、分数段边界、空数据 null、未作答不计入正确率、null 分数不计入分母。
- `GradeCsvWriterTest`(5)：BOM/CRLF、转义与公式注入、前导空白绕过防护、进行中留空、文件名清理。

### 6.2 Git 工作区状态（审计开始时）

- `git status --short` 仅有 2 个未跟踪文件：`docs/小程序演示文档.docx`、`docs/小程序用户手册.docx`（此前交付物，不属于 V1.0 源码）。
- 无已修改的受跟踪文件；`target/`、`dist/`、`logs/`、`scripts/.env.local` 均在 `.gitignore` 内。

---

## 7. 现状结论

1. **主链路完整**：教师登录 → 课程 → 3 题型题库 → 试卷 → 考试发布 → 学生小程序开始/保存/交卷/超时 → 后端自动阅卷 → 教师成绩列表/详情/统计/CSV → 学生成绩/历史/review 均已实现并通过既有单元测试。
2. **能力边界清晰**：系统完全建立在“3 种客观题 + 全自动阅卷 + 交卷即出分”的假设上，题型、判分、DTO、统计、导出、小程序页面均围绕该假设硬编码。
3. **V1.1 的主矛盾**：教师反馈“功能和页面单薄”的根因是——首页为占位页、缺少考试详情/阅卷中心/班级学生管理，且题型体系仅 3 种客观题，无法承载主观题、多媒体作答与编程代码提交。
4. **扩展风险集中点**：`question.answer` 255 字符限制、`answer_record.answer` 255 字符限制、`PaperSnapshotItem` 9 字段结构、`StudentAnswerGrader` 3 题型分支、`GradeStatisticsCalculator` 对“已交卷=已出分”的假设、固定 10 列 CSV 表头、现有 44 个单元测试的构造器/断言兼容性。
5. **结论**：V1.0 基线健康，可作为 V1.1 Phase A1 的起点；V1.1 必须走“增量、兼容、回归不破”的路线，先扩展数据模型与题型基础设施，再改学生答题与教师阅卷，最后做页面门面与全链路验收。