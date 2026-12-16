# EasyExam V1.1 / A3-0 后端整体能力审计

- 审计对象：`easyexam-server/` 全部 Controller、Service、Mapper、DTO、Entity、配置、资源与测试
- 基线：HEAD `a5e02ea0bbe768f442d6b59e3a71bafc10b738f2`，工作区 clean
- 方法：静态只读审计 + 复跑 `mvn -q test` + 只读 MySQL 查询 + 本地未鉴权端点探测；未修改任何后端文件或数据库
- 结论：**后端业务能力基本完整，可作为 V1.1 业务内核；但生产配置、生产存储、公网安全加固与可运维性尚未就绪**

## 1. 技术栈与启动配置实况

| 项目 | 实际配置 | 风险判断 |
|---|---|---|
| Spring Boot / Java | `pom.xml`：Spring Boot 3.5.16，Java 17；本机实际运行 JDK 21.0.13.1 | 兼容，目标版本符合 |
| 主要依赖 | spring-web、validation、security、jdbc、mybatis-plus-spring-boot3-starter + jsqlparser、jjwt、mysql-connector-j、springdoc-openapi-starter-webmvc-ui、test/security-test | 无多余微服务/Redis/Docker 依赖 |
| 端口 | `server.port: 8080`（Spring Boot 可被 `SERVER_PORT` 覆盖，但仓库未声明生产 profile/端口规范） | 仅满足本地 |
| 数据源 | `jdbc:mysql://${DB_HOST:localhost}:${DB_PORT:3306}/${DB_NAME:easyexam}?...&serverTimezone=Asia/Shanghai&useSSL=false&allowPublicKeyRetrieval=true`；`DB_USERNAME:easyexam_dev`；`DB_PASSWORD:` 默认空 | 地址/库/用户可注入，但默认本地开发值且禁用 TLS；生产必须覆盖 |
| 连接池 | Hikari max 10 / min idle 2 / connection-timeout 10s | 课程规模够用，未做生产容量评估 |
| 上传限制 | `multipart.max-file-size: 25MB`，`max-request-size: 26MB`；业务 `EASYEXAM_FILE_MAX_SIZE:20MB` | 两处硬编码，环境可调性有限 |
| 逻辑删除 | MyBatis-Plus `logic-delete-field: deleted`，1 删除/0 正常 | 与迁移一致；`answer_record` 无 `deleted` 列（进行中清除答案走物理删除） |
| OpenAPI | `springdoc` 默认开启 `/v3/api-docs`、`/swagger-ui.html` | **未按环境关闭，实测未鉴权可访问** |
| JWT | `app.jwt.secret: ${JWT_SECRET:}`；`expire-minutes: ${JWT_EXPIRE_MINUTES:120}` | 空密钥启动 fail-fast；密钥/过期可注入；无刷新/吊销机制 |
| 文件存储 | `easyexam.file.storage-type: ${FILE_STORAGE_TYPE:local}`；本地根 `${EASYEXAM_FILE_ROOT:${user.home}/.easyexam/uploads}`；cloudbase env-id/bucket/region/secret-id/secret-key/endpoint 全部默认空 | **默认 local；cloudbase 仅契约桩，见专项文档** |
| 时间 | `TimeConfig` 使用 `Clock.system(Asia/Shanghai)`；Jackson 时区 Asia/Shanghai | 应用层服务端时间统一 |
| 配置 Profile | `resources/` 只有 `application.yml`，无 `application-prod.yml` / `application-dev.yml` | **无生产 profile** |
| 日志 | `logging.level.com.easyexam: INFO`；未配置日志文件、滚动、请求 ID、脱敏策略 | 生产可观测性不足 |
| 全局响应 | `ApiResponse{code,message,data}`；分页 `PageResult` | 统一 |

## 2. 已有业务模块逐项核查

标记：**✔ 已完成且有真实证据** / **◐ 已完成但缺少真实验证或仅部分完成** / **✘ 未开发** / **⚠ 存在发布风险**

| # | 模块 | 状态 | 核实事实与证据 |
|---:|---|---|---|
| 1 | 用户登录与身份认证 | ✔ | `AuthController`、`AuthService`、`JwtService`、`JwtAuthenticationFilter`；BCrypt 校验；JWT 空/过短密钥 fail-fast；登录/me/logout 在 A2-PRE-1/A2-PRE-2/A2-5 真实 HTTP 中反复验证；`mvn test` 236 项通过 |
| 2 | 教师和学生角色权限 | ✔（本地） | `SecurityConfig` 对 `/api/student/**` 要求 `STUDENT`，对管理/阅卷路径要求 `TEACHER`，`/api/files/**` 仅要求已认证并叠加 Owner/Review 访问策略；Maven 权限用例与 A2-PRE-2 真实 HTTP 越权校验通过 |
| 3 | 课程管理 | ✔ | `SubjectController` 5 个端点；Day 1 真实 HTTP、A1-3 真实 HTTP 验证；仅教师可访问 |
| 4 | 题库管理 | ✔ | `QuestionController` 6 个端点；七题型动态 DTO、`AnswerConfigValidator`、`QuestionAnswerNormalizer`；A1-3 53 项 Vitest + 真实 HTTP 35/35 + 浏览器验收 |
| 5 | 七种题型创建、编辑、查询 | ✔ | 枚举 `SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE`；题型与 `GradingMode` 绑定校验；A1-3 与后续 236 项 Maven 回归均覆盖 |
| 6 | 试卷创建与组卷 | ✔（后端） | `PaperController` 5 端点；`PaperRequest`/`PaperQuestionRequest`；跨课程/重复题/分值/状态校验；A2-PRE-1/A2-PRE-2 真实 HTTP 覆盖新题型组卷；教师端 V1.1 UI 表现见 `TEACHER_AUDIT.md` |
| 7 | 考试发布 | ✔ | `ExamController` 发布/关闭接口；发布时校验试卷非空、题未删、题型/阅卷模式/配置有效，并生成不可变 `paper_snapshot`；Day 1 与 A2-PRE-1 HTTP 验证 |
| 8 | 学生考试大厅 | ✔ | `GET /api/student/exams` 只返回已发布且属于当前学生的可见考试；A2-1/A2-2/A2-5 HTTP 与 UI 验证 |
| 9 | 开始考试 | ✔ | `POST /api/student/exams/{examId}/start` 在事务内生成唯一 `exam_record`、快照、服务端 deadline；A2-PRE-1/A2-5 HTTP 与 Maven 验证；唯一索引 `(exam_id, student_id)` 防重复 |
| 10 | 七题型答案保存 | ✔ | `PUT /api/student/exam-records/{recordId}/answers`；服务端按题型校验（选项/逐空/文本/附件/代码长度），只保存答题不返回标准答案；A2-3/A2-5 真实 HTTP 验证 |
| 11 | 自动保存与考试恢复 | ✔ | 后端返回服务端剩余秒数与已保存答案/附件；A2-5 前端自动保存、草稿与恢复、超时提交 `noRollbackFor` 持久化均由真实 HTTP 63/63 与 DevTools 20/20 验证 |
| 12 | 答题卡相关业务 | ✔（支撑能力） | 答题卡为前端状态模型；后端保存/恢复当前答案与题型分组所需数据，A2-5 验证保存一致性；无独立答题卡后端接口 |
| 13 | 自动阅卷 | ✔ | `StudentAnswerGrader`/`FillAnswerGrader`：单选/判断完全一致、多选集合完全一致、填空按空与多答案；全部在服务端计算；A2-PRE-1 与 A2-5 验证 |
| 14 | 人工阅卷 | ✔（仅后端） | `ManualGradingService` + `ManualGradingController`：仅 SHORT/MEDIA/CODE 可人工评分；校验分值 0–题分、评语、归属、状态；写 `grading_audit`；A2-PRE-2 真实 HTTP 79/79 与 Maven 通过；**教师端无 UI，见 P1-01** |
| 15 | 成绩计算 | ✔ | 自动分 + 人工分汇总与题分校验由 `GradingScoreCalculator`/统计服务计算；客户端不可提交最终成绩；单测/HTTP 覆盖 |
| 16 | 成绩发布 | ✔（仅后端） | 单条 `POST .../release`、批量 `POST /api/exams/{examId}/release-results`；要求 `grading_status=COMPLETED` 且未发布；重复发布幂等；发布后写 `released_at`；A2-PRE-2 验证；**无教师 UI，见 P1-01** |
| 17 | 成绩统计 | ✔ | `GET /api/exams/{examId}/statistics`；`GradeStatisticsCalculator` 输出总分/均分/最高/最低/及格率/分数段/逐题正确率等；Day 3-B 专项与 Maven 通过 |
| 18 | CSV 导出 | ✔ | `GET /api/exams/{examId}/records/export`；`GradeCsvWriter` 对 `= + - @` 等公式前缀做防护；Day 3-C 专项与 A2-PRE-2 安全回归通过；导出字段不含人工评语/附件 |
| 19 | 历史答题详情 | ✔ | `GET /api/student/exam-records/{recordId}/review`；仅本人、已发布、非进行中；按七题型返回快照、作答、得分、评语与附件元数据；不返回标准答案（仅客观题发布后可给判分信息）；A2-4/A2-5 真实 HTTP 与 UI 验证 |
| 20 | 文件上传、下载、删除 | ◐（本地存储完成，生产未接通） | `FileController` 3 端点；`FileValidationService` 后缀 + 魔数 + 大小 + 类型校验；`LocalFileStorageProvider` 完成；`CloudBaseFileStorageProvider` 无真实客户端；A1-2/A2-3/A2-5 本地 HTTP 与 Maven 通过 |
| 21 | MEDIA 附件授权 | ✔（本地） | `OwnerFileAccessPolicy` 仅上传者/绑定所有者可读写删除；`ReviewAttachmentAccessService` 仅考试归属教师可下载已交卷 MEDIA 绑定附件，跨教师 404、学生 403、匿名 401、未交卷/未绑定/TEMP/删除 404；A2-PRE-2 79/79 与 `ReviewAttachmentAccessServiceTest` 通过 |

## 3. Controller / Service / Mapper / DTO 结构检查

### 3.1 控制器汇总（48 个 HTTP 端点）

| Controller | 端点数 | 主要职责 |
|---|---:|---|
| `HealthController` | 2 | `/api/health`、`/api/health/db` |
| `AuthController` | 3 | login / me / logout |
| `SubjectController` | 5 | 课程 CRUD + 详情 |
| `QuestionController` | 6 | 题库列表/新增/详情/修改/状态/删除 |
| `PaperController` | 5 | 试卷列表/新增/详情/修改/删除 |
| `ExamController` | 6 | 考试列表/新增/详情/修改/发布/关闭 |
| `StudentExamController` | 9 | 学生大厅/详情/开始/取卷/保存/交卷/结果/详情/历史 |
| `FileController` | 3 | 上传/下载/删除 |
| `GradeController` | 4 | 成绩列表/导出/详情/统计 |
| `ManualGradingController` | 4 | 待阅卷考试列表/单题评分/单条发布/批量发布 |
| `GradingAttachmentController` | 1 | 教师阅卷附件下载 |
| **合计** | **48** | 全部在 `API_INVENTORY.md` 逐项列出 |

说明：该 48 项不含 springdoc 的 `/v3/api-docs`、`/swagger-ui/**` 与静态资源。

### 3.2 分层与复用

- Controller 只做参数绑定与调用 Service；业务校验、归属校验、事务在 Service；Mapper 均继承 MyBatis-Plus `BaseMapper`，无 XML 手写 SQL（降低 SQL 注入面）。
- DTO 与 Entity 分离；学生接口返回 `StudentExamPaper`/`StudentSavedAnswer` 等专用 DTO，不直接暴露 `Question` 实体或 `answer`/`analysis` 字段。
- 人工阅卷使用独立 `ManualGradingService` + `GradingAudit` 审计实体；成绩查询使用 `GradeService` + 计算器；职责边界总体清楚。
- 未发现同一路径/方法重复实现；未发现主代码中的 `/api/test` 测试控制器（脚本中的 `/api/test` 为负向断言目标）。

### 3.3 接口使用情况与遗漏

- **教师端未调用的后端能力（5 个端点）**：`GET /api/grading/exams`、`PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`、`POST /api/exams/{examId}/records/{recordId}/release`、`POST /api/exams/{examId}/release-results`、`GET /api/grading/attachments/{fileKey}` → 教师人工阅卷与发布 UI 缺失（P1-01）。
- **前端未使用但保留的端点**：`GET /api/subjects/{id}`（教师端只用列表/新增/编辑/删除；用于详情或外部调用，无重复实现）。
- **前端调用但后端不存在**：在 Vue `src/api/*.js` 与小程序 `utils/api.js` 中未发现调用不存在路径；所有封装路径均能对应到 Controller。
- **测试/调试端点**：`/api/health/db` 返回数据库名、MySQL 版本与当前数据库账号，且匿名可访问，属于调试诊断端点上生产暴露（P1-06）。无 `/api/test` 业务接口。
- **重复实现**：`GET /api/exams/{examId}/records/{recordId}` 同时承担教师成绩详情与人工阅卷前查看，复用合理；无重复评分接口。

### 3.4 异常处理与响应

- `GlobalExceptionHandler` 统一包装 `BusinessException`、参数校验、权限/认证、上传超限与未预期异常；未预期异常对外返回通用 500 文案，不返回堆栈。
- 主要业务错误码：400（参数/业务校验/状态非法）、401（未认证/登录失败/Token 失效）、403（角色越权/账号禁用）、404（不存在或无权查看资源，部分越权用 404 隐藏存在性）、409（状态冲突/重复/已锁定/未发布访问）、413（上传超限）、500（内部错误）、503（文件存储不可用）。
- **日志风险**：`GlobalExceptionHandler` 对未预期异常 `log.error("...", ex)`；对 `HttpMessageNotReadableException` 等可能记录包含请求片段的异常消息。当前未发现 JWT/密码进日志的代码，但缺少显式脱敏策略与结构化日志（P2-07）。

## 4. 安全与发布配置审计摘要

| 检查项 | 结论 | 详见 |
|---|---|---|
| 密码与 JWT | BCrypt；JWT 至少 32 字节强校验；默认 120 分钟；无刷新/吊销；角色以数据库当前角色为准而非仅信任 Token claim | `SECURITY_AND_STABILITY_AUDIT.md` |
| 越权防护 | 课程/试卷/考试/成绩/阅卷均 `requireOwnedExam` 或教师角色；学生只可访问本人 record；文件 Owner/Review 策略；真实 HTTP 与 Maven 覆盖 | 同上 |
| 答案与未发布隔离 | 学生作答 DTO 不含标准答案；未发布成绩/详情/复习接口返回 409/不返回分数；A2-PRE-1/A2-PRE-2/A2-4/A2-5 回归通过 | 同上 |
| CORS | 仅允许 `http://localhost:5173`、`http://127.0.0.1:5173`；无生产域名注入 | `DEPLOYMENT_AUDIT.md` |
| 生产配置 | 无 prod profile；storage 默认 local；cloudbase 配置空白；OpenAPI 默认开启；`useSSL=false`；无 HTTPS/反向代理配置；`app.version: 0.3.0-day2` 仍为开发版本标识 | 同上 |
| 文件生产化 | 本地存储路径 `~/.easyexam/uploads` 在服务器用户目录；TEMP/PENDING_DELETE 无生命周期清理；未绑定上传无配额；CloudBase 未实现 | `CLOUDBASE_AND_STORAGE_AUDIT.md` |

## 5. 审计结论与建议

- **可用部分**：V1.1 后端已完整实现教师管理、七题型学生作答、自动阅卷、人工阅卷 API、发布、统计、CSV、历史详情与本地文件授权，并具备当前阶段最充分的自动化与本地真实 HTTP 证据。
- **不能直接上线的原因**：生产配置文件缺失、CloudBase/COS 未接通、公开诊断端点、数据库 TLS/最小权限/备份恢复与生产数据隔离未落实、日志与配额/清理未生产化。
- **建议**：保持后端业务代码冻结，先进入 A3-1 补教师阅卷 UI；A3-2 按 `CLOUDBASE_AND_STORAGE_AUDIT.md` 的建议选择对象存储并补真实适配；A3-3 再做 prod profile、反向代理/HTTPS、安全关闭 OpenAPI/诊断端点、数据库账号/备份与部署验证。