# EasyExam V1.1 / A3-0 发布差距清单（Release Gap List）

- 审计基线：HEAD `a5e02ea0bbe768f442d6b59e3a71bafc10b738f2`，工作区 clean
- 问题总数：**22**（**P0 = 2，P1 = 7，P2 = 8，P3 = 5**）
- 优先级口径：P0 = 阻止公网部署的红线/入口阻断；P1 = 上线前必须完成，阻止完整业务或稳定演示；P2 = 影响使用体验/可维护性；P3 = 后续优化。
- 所有“阻断上线”的 P0/P1 项解决前，**不批准 V1.1 公网发布**。

## P0：阻止公网部署（2）

### P0-01 小程序生产网络配置缺失（apiBaseUrl 写死本地 HTTP）
- **所属模块**：微信小程序 / 配置与网络
- **具体表现**：`app.js` 的 `globalData.apiBaseUrl = 'http://127.0.0.1:8080'` 写死；无环境切换/构建注入；`project.config.json` 设置 `urlCheck: false`；`utils/request.js` 与 `utils/api.js` 的请求、`uploadFile`、`downloadFile` 全部依赖该地址；无 HTTPS、无合法域名配置说明，无隐私合规说明。
- **复现方式**：读 `easyexam-miniprogram/app.js`、`utils/request.js`、`utils/api.js`、`project.config.json`；DevTools 关闭“不校验合法域名”或使用真机/体验版访问 → 请求失败；真机上 `127.0.0.1` 指向手机自身。
- **证据位置**：`easyexam-miniprogram/app.js`、`utils/request.js`、`utils/api.js`、`project.config.json`；`DEPLOYMENT_AUDIT.md` §3。
- **影响范围**：学生端全部接口（登录、考试、作答、上传/下载、成绩）；真机与公网完全不可用。
- **优先级**：**P0**
- **推荐修复阶段**：A3-3（配置与部署）+ A3-4（真机/体验版验证）
- **是否阻止上线**：**是**

### P0-02 三端生产部署配置与公网入口缺失
- **所属模块**：后端 / Vue 教师端 / 部署网络
- **具体表现**：后端仅有 `application.yml`，无 `application-prod.yml`/环境校验模板；CORS 仅允许 `http://localhost:5173`/`127.0.0.1:5173`；Vite `server.host=127.0.0.1`、`port=5173`、proxy `/api → http://127.0.0.1:8080` 写死；`http.js baseURL='/api'` 依赖同源反代但仓库无 Nginx/HTTPS/history fallback 配置；无生产 profile 时 springdoc 与诊断端点默认开启；JDBC `useSSL=false&allowPublicKeyRetrieval=true`；`app.version=0.3.0-day2`；README/仓库无生产部署脚本或 HTTPS 方案。
- **复现方式**：检查 `application.yml`、`SecurityConfig.java`、`easyexam-web/vite.config.js`、`src/api/http.js`、`router/index.js`；将 Vue 构建产物以非根路径或前后端分域部署 → 路由/API/CORS 失败；直接公网暴露 8080 → 仅 HTTP 且 OpenAPI/健康检查公开。
- **证据位置**：`easyexam-server/src/main/resources/application.yml`、`config/SecurityConfig.java`、`easyexam-web/vite.config.js`、`easyexam-web/src/api/http.js`、`README.md`；`DEPLOYMENT_AUDIT.md` §1–§4。
- **影响范围**：教师端与后端公网访问、HTTPS、跨域、生产启动安全；当前不具备可重复的公网部署路径。
- **优先级**：**P0**
- **推荐修复阶段**：A3-3
- **是否阻止上线**：**是**

## P1：上线前必须完成 / 阻止完整业务演示（7）

### P1-01 教师人工阅卷与成绩发布 UI 完全缺失
- **所属模块**：教师端 Vue / 人工阅卷
- **具体表现**：教师端 7 个视图中无阅卷页面/路由/菜单；`src/api/grades.js` 仅 4 个成绩函数，无 `grading/exams`、单题评分、单条发布、批量发布、阅卷附件封装；12 项阅卷能力（待阅卷考试、待阅卷学生列表、逐题查看 SHORT/MEDIA/CODE、MEDIA 附件查看、录入得分、填写评语、修改未发布成绩、查看进度、完成整份阅卷、发布单条、批量发布、查看已发布状态）全部缺失。
- **复现方式**：打开教师端 `/grades`，只能看到旧的列表/详情/统计/导出；搜索 `easyexam-web/src` 中 `grading/exams`、`release-results`、`answers/.*/grade`、`grading/attachments` 均无结果；`App.vue` 菜单无阅卷入口。
- **证据位置**：`TEACHER_AUDIT.md` §1–§3；`easyexam-web/src/views/GradesView.vue`、`src/api/grades.js`、`src/App.vue`、`src/router/index.js`；后端接口见 `API_INVENTORY.md` #41–#45。
- **影响范围**：SHORT/MEDIA/CODE 人工阅卷与成绩发布只能通过脚本/HTTP 完成；教师无法完成完整业务闭环，无法支撑课程答辩中的“人工阅卷”环节。
- **优先级**：**P1**
- **推荐修复阶段**：**A3-1（最高优先）**
- **是否阻止上线**：**是**

### P1-02 生产文件存储未接通（CloudBase 为契约桩，默认仅本地磁盘）
- **所属模块**：后端文件存储 / CloudBase / MEDIA 附件
- **具体表现**：无可用的 CloudStorageClient 生产 Bean/SDK/凭证；`FILE_STORAGE_TYPE` 默认 `local`，cloudbase 环境变量全空；`FileStorageConfiguration` 无真实客户端时注入 `UnavailableCloudStorageClient`，cloudbase 模式下上传/下载/删除均返回 503；无临时授权/预签名；无云端持久化与生命周期清理；本地存储位于服务器 `${user.home}/.easyexam/uploads`。
- **复现方式**：阅读 `application.yml` 与 `file/config/*`、`file/storage/*`；设置 `FILE_STORAGE_TYPE=cloudbase` 并配置占位环境变量后调用 `POST /api/files` → 文件存储不可用；`CloudBaseFileStorageProviderTest` 仅使用 Mock 客户端。
- **证据位置**：`CLOUDBASE_AND_STORAGE_AUDIT.md` §1–§2；`easyexam-server/.../file/storage/UnavailableCloudStorageClient.java`、`FileStorageConfiguration.java`；`CloudBaseFileStorageProviderTest.java`。
- **影响范围**：MEDIA 题型生产上传/下载/预览、所有附件持久化；公网服务器重装/迁移会丢文件。
- **优先级**：**P1**
- **推荐修复阶段**：A3-2（推荐 COS 适配；CloudBase 仅作需负责人确认的备选）
- **是否阻止上线**：**是**

### P1-03 教师端 V1.1 七题型与成绩状态集成不完整
- **所属模块**：教师端 Vue / 试卷、考试、成绩页面
- **具体表现**：`GradesView.vue` `typeLabels` 仅 SINGLE/MULTIPLE/JUDGE，FILL/SHORT/MEDIA/CODE 显示原始枚举；`query` 未包含 `gradingStatus`/`releaseStatus`，页面无阅卷/发布状态列与筛选；详情弹窗仅展示 `studentAnswer`/`correctAnswer`/`isCorrect`/`score`，不展示 FILL 逐空、`answerText`、附件、评语、阅卷人/时间/审计；`PaperView.vue` 题型标签同样只有旧三型；`ExamView` 缺人工题/人工总分提示；V1.1 无教师端“七题型组卷→发布→成绩详情”的浏览器实测证据。
- **复现方式**：以教师身份打开试卷页/成绩页或查看 `GradesView.vue`、`PaperView.vue` 模板；后端已返回 V1.1 字段但前端未渲染/未传参。
- **证据位置**：`TEACHER_AUDIT.md` §2、§4；`easyexam-web/src/views/GradesView.vue`（`typeLabels`、`query`、详情表格）、`PaperView.vue`（`typeLabels`）、`api/grades.js`。
- **影响范围**：教师无法在界面完整查看/筛选人工题型与阅卷状态；答辩展示出现原始代码/不完整成绩详情。
- **优先级**：**P1**
- **推荐修复阶段**：A3-1（与 P1-01 同步整改）
- **是否阻止上线**：**是**（阻止完整教师业务演示）

### P1-04 演示数据污染，缺清洁演示种子与快速重置方案
- **所属模块**：数据库 / 演示运维
- **具体表现**：唯一开发库 `easyexam` 累积 160 场考试、150 条考试记录、786 条答题记录、183 道题（有效 182）、8 个用户，约 125 场考试标题粗筛带 A2/测试/回归/HTTP/验证/fixture 字样；`announcement` 留有 1 条 Stage 0 旧公告；无 V1.1 统一演示种子 SQL、无隔离 `easyexam_demo`、无一键备份/重置脚本；`database/02_seed.sql` 为 V1.0 旧种子，A2-5 seed 为测试夹具而非演示包。
- **复现方式**：只读查询 `SELECT COUNT(*) FROM exam/exam_record/answer_record;` 与标题关键词筛选；查看 `database/` 与 `scripts/` 无演示重置脚本；打开教师端考试/成绩列表可见大量测试数据。
- **证据位置**：`docs/evidence/v11-a3-0/db-readonly-snapshot.json`；`SECURITY_AND_STABILITY_AUDIT.md` §1.2；`DEMO_READINESS_AUDIT.md` §3；`database/` 文件清单。
- **影响范围**：讲师/学生演示环境不干净，结果不可重复；换机或答辩重演需手工准备；误清理有数据风险。
- **优先级**：**P1**
- **推荐修复阶段**：A3-4（先备份，后建独立 demo 库/种子/重置脚本）
- **是否阻止上线**：**是**（阻止稳定、可重复的正式演示/验收）

### P1-05 生产数据库迁移可移植性、备份恢复与账号权限未就绪
- **所属模块**：数据库 / 部署运维
- **具体表现**：无 Flyway/Liquibase 或 `schema_history`，迁移全靠手工；`07_v11_manual_grading_audit.sql` 硬编码 `USE easyexam;`（生产库名不同时会失败/误用）；`README.md` 只描述 00–04 的初始化，未覆盖 05–07 顺序与校验；仅 A1-1 迁移前备份与临时库回滚验证，无例行 `mysqldump`/定时备份/异地保存/恢复演练脚本；应用默认账号 `easyexam_dev` 具有 `CREATE/DROP/ALTER/INDEX/REFERENCES` 等 DDL 权限；JDBC URL `useSSL=false&allowPublicKeyRetrieval=true`。
- **复现方式**：查看 `database/07_v11_manual_grading_audit.sql` 首部、`README.md` 初始化章节、`scripts/` 无备份脚本；MySQL `SHOW GRANTS FOR 'easyexam_dev'@'localhost'`。
- **证据位置**：`database/07_v11_manual_grading_audit.sql`、`README.md`、`scripts/`；`docs/evidence/v11-a3-0/db-readonly-snapshot.json`（`appAccountGrants`）；`SECURITY_AND_STABILITY_AUDIT.md` §1。
- **影响范围**：生产建库/迁移易出错；数据丢失时无 RPO/RTO 保障；应用账号权限过大放大被攻击后的破坏面。
- **优先级**：**P1**
- **推荐修复阶段**：A3-3
- **是否阻止上线**：**是**

### P1-06 公网安全加固缺口（诊断端点/OpenAPI 暴露、JWT 无吊销、无限流）
- **所属模块**：后端安全 / 运维
- **具体表现**：`GET /api/health/db` 未鉴权返回 `db/version/current_user_name/status`（实测 200）；`/v3/api-docs`（约 45.7 KB）与 `/swagger-ui/index.html` 未鉴权 200；`/api/auth/logout` 无状态、无 Token 黑名单/版本号（JWT 默认 120 分钟）；无登录失败限流/锁定；无 HTTPS 安全响应头/CSP；日志未结构化脱敏。未发现真实密码/JWT/云密钥入库或核心越权缺陷。
- **复现方式**：匿名请求 `http://127.0.0.1:8080/api/health/db`、`/v3/api-docs`、`/swagger-ui/index.html` 均为 200；读 `SecurityConfig`、`JwtService`、`AuthController`、`GlobalExceptionHandler`。
- **证据位置**：`docs/evidence/v11-a3-0/public-endpoint-probes.json`；`BACKEND_AUDIT.md` §3.4、§4；`SECURITY_AND_STABILITY_AUDIT.md` §2。
- **影响范围**：公网暴露内部数据库元信息、完整 API 契约与文档，增加攻击面；Token 泄露窗口无主动失效；登录可被暴力尝试。
- **优先级**：**P1**
- **推荐修复阶段**：A3-3（诊断端点限制/关闭、OpenAPI 仅 dev 启用、网关限流、可选 Token 黑名单/缩短有效期）
- **是否阻止上线**：**是**

### P1-07 真实环境验证与小程序合规/真机缺口
- **所属模块**：测试 / 小程序合规 / 运维
- **具体表现**：无 Android/iOS 真机证据；无公网 HTTPS 域名/证书/合法域名验收；`app.json` 无隐私声明配置，`wx.chooseMedia`/`wx.chooseMessageFile` 所需《用户隐私保护指引》未准备；MEDIA DevTools 夹具为合成 PNG 头+文本，真机相机/相册/文件选择、20MB 上传、音频播放、文档预览未验证；手动交卷 `wx.showModal` 原生确认点击自 Day 2 起历史 PARTIAL，A2-5 主流程以超时自动交卷收尾；无跨端教师 UI+学生端一条龙联调。
- **复现方式**：检索 `docs/evidence` 无真机/公网/HTTPS/真实媒体文件上传证据；阅读 `STUDENT_AUDIT.md` §4、`TEST_COVERAGE_AUDIT.md` §3；在真机/体验版运行会因 P0-01 直接失败。
- **证据位置**：`STUDENT_AUDIT.md` §4.1、§4.4；`TEST_COVERAGE_AUDIT.md` §1、§3；`DEMO_READINESS_AUDIT.md` §1–§3。
- **影响范围**：正式发布/答辩真机演示存在未知失败风险；微信审核与隐私合规可能受阻；MEDIA 真实用户体验未证实。
- **优先级**：**P1**
- **推荐修复阶段**：A3-4（依赖 A3-2、A3-3 完成；合规配置可提前在 A3-3 准备）
- **是否阻止上线**：**是**

## P2：影响使用体验 / 可维护性（8）

### P2-01 学生端多个规划页面占位或未开发
- **所属模块**：小程序 / 功能页面
- **具体表现**：消息中心为空态（无后端 API）；消息详情、通知公告详情未开发（`announcement` 表有 1 条 Stage 0 数据无 API）；错题本/错题详情/错题练习未开发（学习中心“功能建设中”占位）；学习记录/学习进度无真实内容；个人中心资料编辑/设置与帮助按钮仅 toast；账号安全未开发；无独立成绩中心页（由历史/结果页分散承担）。
- **复现方式**：打开小程序消息 Tab、学习中心、我的，点击占位入口；源码 `messages.js:5`、`learning-center.js:203`、`profile.js:84/88`、`learning-center.wxml:30/37`、`profile.wxml:58/65`。
- **证据位置**：`STUDENT_AUDIT.md` §2、§3；`easyexam-miniprogram/app.json`。
- **影响范围**：完整 App 功能体验不完整；答辩若展示这些入口会看到“功能建设中”，但不阻断核心考试闭环。
- **优先级**：P2
- **推荐修复阶段**：A3-5（核心发布后）或 A3-1 之外的非核心迭代
- **是否阻止上线**：否（不阻止核心考试业务上线，但需在发布说明中明示范围）

### P2-02 教师端工作台与全局壳层仍为 Stage 0 / Day 1 本地开发文案
- **所属模块**：教师端 Vue / 工作台与布局
- **具体表现**：`DashboardView.vue` 标题“Stage 0 启动验证”、仅健康检查；显示后端地址 `http://localhost:8080`、标签“本地开发”；`App.vue` 副标题“教师管理端 · Day 1”、footer“本地开发环境 · 后端 http://localhost:8080 · 前端 http://localhost:5173”；无业务工作台概览（待阅卷/考试数/学生数/快捷入口）。
- **复现方式**：登录教师端查看工作台与页面底部；查看 `DashboardView.vue`、`App.vue`。
- **证据位置**：`TEACHER_AUDIT.md` §4；`easyexam-web/src/views/DashboardView.vue`、`src/App.vue`。
- **影响范围**：答辩/交付第一印象差，暴露开发阶段；不含业务决策信息。
- **优先级**：P2
- **推荐修复阶段**：A3-1 或 A3-4（建议与教师端整改同步）
- **是否阻止上线**：否（但影响演示质量）

### P2-03 教师端构建主包过大（Vite >500 kB 警告）
- **所属模块**：教师端 Vue / 性能
- **具体表现**：`npm run build` 成功但单 JS `1,737.13 kB`（gzip `563.31 kB`），CSS `383.38 kB`（gzip `52.89 kB`）；无路由懒加载/手动分包；Vite 提示 “Some chunks are larger than 500 kB after minification”。
- **复现方式**：`cd easyexam-web; npm run build` 查看输出。
- **证据位置**：`docs/evidence/v11-a3-0/audit-environment.json`；`TEST_COVERAGE_AUDIT.md` §4。
- **影响范围**：首屏加载变慢，弱网体验差；不影响功能正确性。
- **优先级**：P2
- **推荐修复阶段**：A3-1 收尾或 A3-4
- **是否阻止上线**：否

### P2-04 临时文件无生命周期清理与未绑定上传配额
- **所属模块**：后端文件存储 / 稳定性
- **具体表现**：无 `@Scheduled`/清理任务处理 `TEMP` 与 `PENDING_DELETE`（当前 TEMP 28、PENDING_DELETE 0、DELETED 36）；任何认证用户可无限上传未绑定 TEMP（单文件 20MB 上限，无用户/总量配额、无限流）；本地模式会持续占用服务器磁盘；无管理员清理接口或 COS 生命周期配置。
- **复现方式**：全仓库搜索 `@Scheduled`/cleanup 无结果；查询 `file_object` 状态计数；阅读 `FileController`/`FileStorageService`。
- **证据位置**：`SECURITY_AND_STABILITY_AUDIT.md` §3；`docs/evidence/v11-a3-0/db-readonly-snapshot.json` `fileObjectStatus`；`FileController.java`、`FileStorageService.java`。
- **影响范围**：长期运行磁盘被未绑定文件耗尽（DoS/成本），孤儿元数据增长。
- **优先级**：P2
- **推荐修复阶段**：A3-2（对象存储生命周期/配额）+ A3-3
- **是否阻止上线**：否（建议上线前处理配额/清理；不属核心越权）

### P2-05 管理端下拉仅加载前 100 条，无远端搜索分页
- **所属模块**：教师端 Vue / 试卷、考试、成绩页面
- **具体表现**：`PaperView.vue` 选题/课程下拉、`ExamView.vue` 试卷下拉、`GradesView.vue` 考试下拉等使用 `size:100` 首屏加载，无远端搜索/滚动分页；题库超过 100 题或考试/试卷超过 100 条时，后面的数据无法在界面选择。
- **复现方式**：阅读 `PaperView.vue` 等页面 `listQuestions`/`listPapers`/`listExams` 调用参数；构造 >100 条数据可见截断。
- **证据位置**：`TEACHER_AUDIT.md` §2、§4；`easyexam-web/src/views/PaperView.vue`、`ExamView.vue`、`GradesView.vue`。
- **影响范围**：中大规模课程使用受限；当前演示数据量（有效题 182、考试 160）已超过 100 门槛，存在实际选中风险。
- **优先级**：P2
- **推荐修复阶段**：A3-1（教师端整改时一并做远端搜索）
- **是否阻止上线**：否

### P2-06 小程序考试分类/搜索/日历仅基于已加载第一页数据
- **所属模块**：小程序 / 考试浏览
- **具体表现**：分类页/搜索/日历以 `listExams` 已加载的列表为数据源（页面有口径提示），不是服务端全量分类/日历查询；当考试数量超过一次加载范围或分页未加载完时，分类、搜索结果和日历标记可能不完整。
- **复现方式**：阅读 `pages/exam-category`、`exam-calendar`、`components/exam-browser` 与 `utils/exam-list.js`；接口只有 `GET /student/exams` 分页，无分类/日历专用查询。
- **证据位置**：`STUDENT_AUDIT.md` §1、§2；`easyexam-miniprogram/utils/calendar.js`、`pages/exam-calendar/exam-calendar.js`、`pages/exam-category/exam-category.js`。
- **影响范围**：大规模考试列表下信息不完整；当前课程规模可接受。
- **优先级**：P2
- **推荐修复阶段**：A3-5 或后续增强
- **是否阻止上线**：否

### P2-07 可观测性不足（日志/追踪/健康检查/告警）
- **所属模块**：后端运维
- **具体表现**：仅 `logging.level.com.easyexam: INFO`；无日志文件/滚动/保留、无请求 ID/traceId、无访问日志、无指标/告警；健康检查仅返回整体 UP，`/api/health/db` 泄漏内部信息而非受控探针；`GlobalExceptionHandler` 对未预期异常记录原始异常消息（畸形请求体可能带入片段）；无请求体脱敏策略。
- **复现方式**：查看 `application.yml` 与 `GlobalExceptionHandler.java`；运行脚本依赖控制台重定向到 `logs/`；无 Actuator/Micrometer 依赖。
- **证据位置**：`BACKEND_AUDIT.md` §1、§3.4；`SECURITY_AND_STABILITY_AUDIT.md` §2、§3；`application.yml`、`GlobalExceptionHandler.java`。
- **影响范围**：生产故障定位慢、无告警、审计困难；日志脱敏风险。
- **优先级**：P2
- **推荐修复阶段**：A3-3
- **是否阻止上线**：否

### P2-08 本地草稿明文、同设备租约与倒计时客户端前拨限制
- **所属模块**：小程序 / 本地会话
- **具体表现**：A2-5 本地草稿/标记以微信本地存储明文保存（按账号+recordId 隔离，登出/交卷/失效清理，不含 JWT/标准答案/成绩）；写入租约为同设备机制、非跨设备分布式锁；前端倒计时对本地时钟回拨有单调保护，但用户主动前拨本地时钟可能提前触发前端交卷（后端以服务端 deadline 判定，提前交卷按普通提交处理，不破坏评分正确性）。
- **复现方式**：查看 `utils/answer-session.js`、`utils/answer-saver.js`、`docs/v1.1/a2-5/A2_5_LIMITATIONS.md`。
- **证据位置**：`docs/v1.1/a2-5/A2_5_LIMITATIONS.md`；`STUDENT_AUDIT.md` §4.3。
- **影响范围**：共享设备本地草稿可见；多设备同时答题无分布式互斥；作弊防护非目标（P2 禁止范围），属已知非阻断限制。
- **优先级**：P2
- **推荐修复阶段**：A3-4 评估（可选加密/服务端租约）；不进入复杂防作弊
- **是否阻止上线**：否

## P3：后续优化（5）

### P3-01 成绩统计与学习数据可视化扩展
- **所属模块**：教师端 / 学生端统计
- **具体表现**：已有 ECharts 基础统计（总分/均分/及格率/分数段/逐题）；缺课程维度、班级/学生趋势、错题知识点分布、成绩对比等扩展分析；学生端学习中心无学习趋势。
- **证据位置**：`TEACHER_AUDIT.md` §2；`STUDENT_AUDIT.md` §2。
- **优先级**：P3｜**推荐阶段**：A3-5｜**是否阻止上线**：否

### P3-02 品牌视觉、动效与无障碍 polish
- **所属模块**：三端 UI
- **具体表现**：教师端仍为 Element Plus 默认风格 + Stage 0 文案；小程序五 Tab 基础完善但缺统一品牌元素、过渡动效、深浅色/无障碍细节（对比度、focus 态、aria 标注等）；答辩展示质感可提升。
- **证据位置**：`TEACHER_AUDIT.md` §4；`STUDENT_AUDIT.md` §1。
- **优先级**：P3｜**推荐阶段**：A3-4/A3-5｜**是否阻止上线**：否

### P3-03 自动化测试接入 CI 与部署流水线
- **所属模块**：工程化
- **具体表现**：测试均为本机脚本（Maven/Vitest/verify-v11-*.js/DevTools 自动化），仓库无 `.github/workflows` 或其他 CI 配置；无自动构建产物校验、无镜像/部署流水线；回归依赖人工串行执行。
- **证据位置**：仓库根目录与 `scripts/`；`TEST_COVERAGE_AUDIT.md` §1。
- **优先级**：P3｜**推荐阶段**：A3-4 后｜**是否阻止上线**：否

### P3-04 旧 V1.0 兼容代码与过时测试脚本清理
- **所属模块**：后端/测试脚本维护
- **具体表现**：存在 V1.0 兼容构造器/旧 DTO 兼容路径与旧 A2-3 前端测试脚本；A2-5 回归时旧 A2-3 23/36（13 项旧契约断言过时，已留证）；继续保留会增加维护认知成本。
- **证据位置**：`docs/v1.1/a2-5/A2_5_FINAL_ACCEPTANCE.md` §测试；`TEST_COVERAGE_AUDIT.md`；`scripts/verify-v11-a2-3*.js`。
- **优先级**：P3｜**推荐阶段**：A3-4/A3-5｜**是否阻止上线**：否

### P3-05 大规模考试与数据归档优化
- **所属模块**：后端/数据库
- **具体表现**：批量发布单事务加载整场已交卷记录（A2-PRE-2 限制文档已注明）；`answer_record`/`grading_audit` 无归档/分区；无读写分离/缓存（当前约束无 Redis）；适合当前课程规模，不适合超大并发/多年积累。
- **证据位置**：`docs/v1.1/a2-pre-2/A2_PRE_2_ACCEPTANCE.md` §7；`SECURITY_AND_STABILITY_AUDIT.md` §1.2、§3。
- **优先级**：P3｜**推荐阶段**：后续版本｜**是否阻止上线**：否

## 统计与最严重五项

| 优先级 | 数量 | 编号 |
|---|---:|---|
| P0 | 2 | P0-01、P0-02 |
| P1 | 7 | P1-01 ~ P1-07 |
| P2 | 8 | P2-01 ~ P2-08 |
| P3 | 5 | P3-01 ~ P3-05 |
| 合计 | 22 | — |

**当前最严重五项（答辩/发布视角）**：

1. **P0-01**：小程序写死 `http://127.0.0.1:8080`，真机/公网完全不可用。
2. **P0-02**：无生产 profile、HTTPS、反向代理/跨域与安全公网入口，后端/教师端不能安全上线。
3. **P1-01**：教师人工阅卷与成绩发布 UI 完全缺失，七题型混合闭环在教师端断开。
4. **P1-02**：CloudBase 未接通，生产 MEDIA/附件存储无着落。
5. **P1-04 + P1-06 + P1-07**：演示数据污染无重置、公网安全加固不足、真机/公网验证空白，导致“能稳定演示、能可信上线”的证据链仍不完整。