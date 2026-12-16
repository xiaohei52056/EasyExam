# EasyExam V1.1 / A3-0 数据库、安全与稳定性审计

- 审计方法：只读代码/配置/迁移 SQL 审计 + 只读 MySQL 查询 + 本地未鉴权 HTTP 探测 + 既有测试证据复核；未修改数据库、未改 JWT/账号密码、未删除数据
- 结论：**开发库结构与业务安全不变量基本可靠；生产数据库运维、最小权限、TLS、备份恢复与公网安全加固尚未就绪**。

## 1. 数据库审计

### 1.1 版本、字符集、时区、连接池

| 检查项 | 实际值 / 配置 | 判定 |
|---|---|---|
| MySQL 版本 | 8.0.39（MySQL Community Server） | 符合 MySQL 8.x |
| 默认字符集/排序规则 | `easyexam`：`utf8mb4` / `utf8mb4_0900_ai_ci`；客户端/连接/结果 `utf8mb4` | 良好 |
| 应用时区 | `TimeConfig`：`Clock.system(Asia/Shanghai)`；Jackson `Asia/Shanghai`；JDBC `serverTimezone=Asia/Shanghai` | 良好（服务端时间口径统一） |
| MySQL 时区 | `@@global.time_zone=SYSTEM`、`@@session.time_zone=SYSTEM`；本地 `NOW()` 与 `UTC_TIMESTAMP()` 相差 8 小时（CST） | 当前一致；生产建议显式设 `time_zone='+08:00'` 或统一 UTC 并核实运维脚本 |
| 连接池 | Hikari `maximum-pool-size:10`、`minimum-idle:2`、`connection-timeout:10000`、`auto-commit:true` | 课程规模合适；未压测 |
| 数据库账号 | 默认 `easyexam_dev@localhost`，`SHOW GRANTS`：`SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, REFERENCES, INDEX, ALTER ON easyexam.*` | **开发账号含 DDL 权限，禁止用于生产（P1-05）** |
| JDBC 安全 | URL 含 `useSSL=false&allowPublicKeyRetrieval=true` | **不适用于公网/生产（P0-02/P1-05）**；生产应在同 VPC/内网或启用 TLS |

### 1.2 表、迁移与数据

开发库共 12 张表：`sys_user`、`subject`、`question`、`paper`、`paper_question`、`exam`、`exam_record`、`answer_record`、`announcement`、`file_object`、`answer_attachment`、`grading_audit`。`exam_record.paper_snapshot`、`question.answer_config`、`grading_status`、`release_status` 等 V1.1 列与 05/06/07 新表均已存在。

| 迁移文件 | 作用 | 执行情况/风险 |
|---|---|---|
| `00_create_database.sql` | 创建库与开发账号（模板） | 开发库已执行 |
| `01_schema.sql` | V1.0 基础表/索引/FK | 已应用；无自动 schema version 记录 |
| `02_seed.sql` | 初始演示数据（旧三题型/Stage 0 公告等） | 已应用；`announcement` 留有 1 条 Stage 0 旧记录（“欢迎使用考易通演示系统”） |
| `03_day1_migration.sql` | Day 1 补充表/列 | 已应用 |
| `04_day2_migration.sql` | Day 2 快照等字段 | 已应用 |
| `05_v11_question_types_and_grading.sql` + `05_v11_rollback.sql` | V1.1 七题型、评卷状态/发布字段、附件与审计表等；回滚脚本 | 已应用；A1-1 在隔离库验证连续两次幂等与回滚前后哈希一致；开发库未回滚 |
| `06_v11_file_storage.sql` + `06_v11_rollback.sql` | `file_object.storage_provider` 等文件存储字段 | 已应用；有回滚脚本 |
| `07_v11_manual_grading_audit.sql` + `07_v11_rollback.sql` | 人工阅卷审计、发布索引等；**文件头部硬编码 `USE easyexam;`** | 已应用；**迁移到非 `easyexam` 库会失败或误操作，必须改造成不写死库名（P1-05）** |

- **迁移顺序/工具**：无 Flyway/Liquibase，`pom.xml` 无迁移依赖；README 只写 00–04 的初始化步骤（V1.0 Day 1 文档），未覆盖 05–07 的执行顺序与校验方法（**文档过时，P1-05**）。
- **回滚策略**：05/06/07 有独立 rollback SQL；01–04 无回滚（基线建库脚本，可重建但会丢数据，生产必须用备份恢复）。A1-1 验证了迁移前备份与临时库回滚，但没有生产例行备份/恢复演练。
- **备份恢复**：A1-1 前开发库备份在仓库外（`EasyExam-backups/`，不随仓库）；仓库 `scripts/` 无例行 `mysqldump` 备份/校验/恢复脚本、无定时任务、无异地保存、无云数据库备份策略。**P1-05**。
- **测试/正式隔离**：当前仅开发库 `easyexam`，累积 160 场考试 / 150 条考试记录 / 786 条答题记录；按标题关键词粗筛约 125 场带 A2/测试/回归/HTTP/验证/fixture 字样，测试数据与可能演示数据混存；没有生产库或独立清洁演示库；A2-PRE-1 曾用隔离库验证。**P1-04/P1-05**。
- **索引与约束**（只读 `information_schema`）：外键 26 个；关键唯一约束 `exam_record(exam_id,student_id)`、`answer_record(exam_record_id,question_id)`、`answer_attachment(answer_record_id,file_id)`、`file_object(file_key)`；成绩/发布/人工筛选索引 `exam_record(exam_id,grading_status)`、`exam_record(exam_id,release_status)`、`answer_record(exam_record_id,grading_status)`、`file_object(uploader_id,status)`、`grading_audit(exam_record_id,question_id,id)` 存在。当前规模足够。
- **大表增长风险**：`answer_record` 随考生数×题量线性增长（当前 786 行）；`grading_audit` 随评分修改增长（103 行）；`file_object` 只增不减（121 行：BOUND 57 / TEMP 28 / DELETED 36）。批量发布在单事务一次性加载整场已交卷记录，超大规模考试有内存/锁风险（当前课程规模可接受，P3-05）。无归档/分区策略。

### 1.3 只读数据一致性抽查

- `release_status='PUBLISHED'` 且 `grading_status IN ('COMPLETED','GRADING')` 但 `released_at IS NULL`：**0 行**。
- `grading_status='GRADED_MANUAL'` 且 `graded_at IS NULL`：**0 行**。
- `answer_attachment` 对应 `file_object` 缺失、非 BOUND 或绑定记录不一致：**0 行**。
- `exam_record` 状态：SUBMITTED 112、TIMEOUT_SUBMITTED 29、IN_PROGRESS 9；9 条进行中且人工题记录为 PENDING_MANUAL，符合 `start()` 预置人工阅卷状态的设计，不是脏数据。
- 当前数据仅用于开发/测试，不能代表生产数据质量。

## 2. 安全审计

| 检查项 | 实况 | 判定 |
|---|---|---|
| JWT 密钥与过期 | 空/短于 32 字节启动失败；默认过期 120 分钟可 env 调整；不写仓库；未发现硬编码 | 通过（本地）；无轮换/吊销 |
| Token 吊销/登出 | `/api/auth/logout` 无状态，仅返回成功；服务端无黑名单/版本号；泄露 Token 在有效期内可用 | P2（无 refresh，缩短有效期/可加 jti 黑名单） |
| 密码哈希 | `AuthService` 使用 `PasswordEncoder`（SecurityConfig 为 BCrypt），校验失败统一“用户名或密码错误”；开发账号密码仅在本地 `.env.local` | 通过 |
| 登录防爆破 | 无失败锁定/限流/验证码；无 IP/账号级速率限制 | P1-06（公网前需网关限流或应用限流） |
| 教师/学生权限隔离 | 路径级 `hasRole` + Service 归属校验；真实 HTTP 与 Maven 覆盖（学生访问教师接口 403、跨教师 404/403） | 通过 |
| 考试归属检查 | `requireOwnedExam` 在试卷/考试/成绩/统计/导出/人工阅卷/附件服务中调用；非归属返回 404 | 通过 |
| 学生答案隔离 | 学生 DTO（详情/试卷/保存/结果/复习）不返回标准答案；`StudentExamService` 只允许操作本人 record；越权 404 | 通过（A2-PRE-1/A2-4/A2-5 HTTP + 单测） |
| 未发布成绩隔离 | 未发布成绩/复习接口不返回分数/详情，返回待阅卷/409；已发布才可见；A2-PRE-2/A2-4 验证 | 通过 |
| 文件下载权限 | Owner 策略 + 教师阅卷附件策略；匿名 401、学生 403、跨教师/未绑定/TEMP/非 MEDIA/未交卷 404；本地存储 key 正则与路径校验 | 通过（本地）；真实云存储待做 |
| MEDIA 附件授权 | `ReviewAttachmentAccessService` 12 项单测 + A2-PRE-2 HTTP 79/79；两阶段删除防正在绑定文件被删 | 通过（本地） |
| CSV 公式注入防护 | `GradeCsvWriter` 对 `= + - @` 及前导空白后的公式前缀做转义/防护；Day 3-C 安全补测 21/21 | 通过 |
| SQL 注入 | Mapper 全部 MyBatis-Plus Wrapper/参数绑定，无手写拼接 SQL；排序字段通过 `normalizeSortBy` 白名单；未发现 `${}` SQL 拼接 | 通过（静态） |
| XSS | Vue 使用插值自动转义，无 `v-html`/`innerHTML`；小程序 WXML 文本绑定自动转义；人工评语服务端拒绝 HTML/script 等；问题题干/选项为纯文本 | 基本通过；无 CSP/响应头加固 |
| 敏感信息日志泄漏 | 全局搜索未发现打印密码/JWT/云密钥；`scripts/.env.local` 被忽略；`git ls-files` 未包含 env/private config；`git grep` 未发现 Token/私钥/AKID。风险点：`GlobalExceptionHandler` 对未预期异常记录异常消息，畸形 JSON 异常可能包含请求片段 | 基本通过；建议日志脱敏（P2-07） |
| 默认账号和测试账号 | 开发库 `sys_user` 8 条（教师/学生测试账号）；README 仅写用户名并引用 `.env.local`，不写明文密码；生产不可沿用 | 通过（本地）；演示与生产账号需分离 |
| 生产环境调试端点 | `/api/health/db` 未鉴权返回 `db/version/current_user_name`；`/v3/api-docs` 45.7 KB 未鉴权 200；`/swagger-ui/index.html` 200 | **P1-06** |
| 越权/IDOR | URL 使用数值 ID 但 Service 做归属校验；文件 key 随机不可枚举且权限策略校验；未发现绕过 | 通过（有测试）；无速率限制/枚举防护 |
| HTTPS/传输安全 | 后端仅 HTTP；无 HSTS/CSP/安全响应头配置（仅文件下载有 `nosniff`）；JDBC 关闭 SSL | **P0-02/P1-05** |

## 3. 稳定性审计

| 检查项 | 实况 | 判定 |
|---|---|---|
| 后端异常处理 | `GlobalExceptionHandler` 统一处理业务异常、校验异常、认证/鉴权、参数格式、上传超限、未知异常；错误数据不泄堆栈 | 基本通过；需日志脱敏/告警 |
| 数据库连接失败 | 连接失败会导致健康检查 DOWN/请求 500；无降级页/重试提示；Hikari 10s 超时 | 可接受但生产需监控/告警 |
| 文件存储故障 | `FileStorageService` 失败记录 ERROR 并清理/补偿；存储不可用抛 503；CloudBase 无真实客户端统一 503；元数据保存失败有补偿删除测试 | 本地良好；生产存储未接通 |
| 自动保存重试 | 小程序 `answer-saver.js` 顺序写、失败重试（手动/自动）、本地草稿兜底；A2-5 自动化 26/26 + UI 验证 | 通过（DevTools） |
| 考试交卷幂等 | 重复提交返回已有结果，不重复评分；超时自动交卷 `ExamTimeoutSubmittedException` + `@Transactional(noRollbackFor=...)` 保证 409 时持久化；Maven 与 HTTP 验证 | 通过 |
| 并发阅卷/发布 | `ManualGradingService` 事务 + 重复相同评分幂等 + 已发布 409 + 审计；A2-PRE-2 已为评分/发布引入 `exam_record` 行锁 + `READ_COMMITTED` 防并发覆盖，并验证并发重复评分仅 1 条审计、并发不同题评分无覆盖、并发发布幂等且 `releasedAt` 一致 | 通过（并发专项 18/18 与 A2-PRE-2 证据；当前单教师/课程规模足够） |
| 服务重启状态恢复 | 服务端 `exam_record`/`answer_record`/deadline 持久化；重启后恢复答题由 `GET /exam-records/{id}` 返回；A2-5 验证的是客户端重启/恢复，不是后端进程重启演练 | 部分证据 |
| 日志定位能力 | 仅控制台日志，无文件滚动、无 traceId、无请求日志；现场排查依赖外部重定向日志 | 不足（P2-07） |
| 定时任务/清理 | 无 `@Scheduled`/清理任务；TEMP 文件 28 个未清理；`PENDING_DELETE` 无后台补偿扫描 | 缺口（P2-04） |
| 单点与备份 | 本机 MySQL + 本地磁盘 + 单后端进程，无高可用；开发库备份在仓库外但无例行备份/恢复脚本与演练 | P1-05 |

## 4. 结论

- 业务层安全不变量（角色隔离、归属校验、学生答案隔离、未发布成绩隔离、文件权限、CSV 注入防护、交卷幂等）**经代码审计与既有测试证据支持，未发现核心越权/答案泄漏缺陷**。
- 生产红线缺口集中在：无生产配置/TLS/HTTPS（P0-02）、诊断端点和 Swagger 公网暴露、JWT 无吊销/无限流（P1-06）、数据库账号 DDL 权限/无备份恢复演练/07 迁移写死库名（P1-05）、文件生命周期清理（P2-04）、日志可观测性（P2-07）。
- 在上述 P0/P1 项解决前，不应将当前服务直接暴露公网。