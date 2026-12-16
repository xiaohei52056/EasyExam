# EasyExam V1.1 / A3-0 项目状态总览

- 审计日期：2026-12-17
- 工程目录：`D:\vibe coding\EasyExam`
- 当前分支：`feature/v1.1-a2-student-exam`
- 当前 HEAD（审计基线）：`a5e02ea0bbe768f442d6b59e3a71bafc10b738f2`（短 SHA `a5e02ea`，与 A2-5 最终提交一致）；A3-0 文档以独立 `docs(a3-0)` 提交归档，不改变业务代码基线，最终 HEAD 见 `git log -1`
- 工作区：`git status --porcelain=v1 --untracked-files=all` 为空；无未完成 merge/rebase；无未提交业务文件
- 上游基线：A2-5 = PASS
- **A3-0 阶段结论：PASS（仅指审计完整、问题与路线清晰）**
- **产品发布结论：当前不可直接公网部署（NOT RELEASE READY）**

> 本阶段只做只读审计、验证、问题归类和路线规划。未修改任何 Controller / Service / Mapper / DTO / Entity、数据库迁移 01–07、Vue 页面、小程序页面、生产配置；未创建或购买云资源；未清理数据库；未修改 JWT 密钥或测试账号密码；未 automatic 进入 A3-1。

## 1. 执行前检查

| 检查项 | 实际结果 | 判断 |
|---|---|---|
| 工程目录 | `D:\vibe coding\EasyExam` 存在，含三端工程、`database/`、`docs/`、`scripts/` | 正确 |
| 当前分支 | `feature/v1.1-a2-student-exam` | 符合预期 |
| HEAD 与 A2-5 短 SHA 对照 | `a5e02ea0bbe768f442d6b59e3a71bafc10b738f2` 以 `a5e02ea` 开头，提交信息 `docs(a2-5): add final acceptance report` | 一致，无需暂停确认 |
| 工作区 | porcelain 输出为空 | clean |
| 未纳入 Git 的本地文件 | `.gitignore` 忽略 `scripts/.env.local`、`project.private.config.json`、`target/`、`dist/`、`node_modules/`、`logs/` | 均为本地/密钥/构建类，未泄漏入仓库 |
| 合并/变基状态 | `.git` 无 `MERGE_HEAD`、`REBASE_HEAD` 等状态 | 无未完成操作 |
| 本地数据保护 | 数据库只读查询；未执行任何 UPDATE/DELETE/DDL；未改动既有备份与测试证据 | 已遵守 |

## 2. 环境与基线验证

| 项目 | 实际值 / 证据 |
|---|---|
| 执行环境 | Windows 本机 `client:582478:2178551587018216`，PowerShell 7.6.4 |
| 后端编译/运行环境 | OpenJDK 21.0.13.1（`pom.xml` 目标 Java 17）；Maven 3.9.16 |
| 前端环境 | Node 22.23.2，npm 10.9.8，Vite 8.4.2，Vue 3.5.47 |
| 数据库 | MySQL 8.0.39，库 `easyexam`，`utf8mb4` / `utf8mb4_0900_ai_ci` |
| 微信开发者工具 | Stable 2.02.2609250（历史阶段已知；本阶段未重新做 UI 自动化） |
| Git | 2.50.1.windows.1 |
| 当前本机进程 | 8080 `java` 监听、3306 `mysqld` 监听、9420（DevTools）监听；5173 未监听 |
| 本地健康检查 | `GET http://127.0.0.1:8080/api/health` → 200，`version = 0.3.0-day2` |

### 2.1 本阶段实际运行的验证

| 验证 | 结果 |
|---|---|
| `mvn -q test`（JAVA_HOME=`D:\jdk21`） | exit 0；**31 suites / 236 tests / 0 failures / 0 errors / 0 skipped**（Mockito / MockMvc 风格，不等于真实 MySQL 集成测试） |
| `npm test`（`easyexam-web`） | **3 files / 53 tests / 53 passed**（47.16s；API 在测试中使用 mock） |
| `npm run build`（`easyexam-web`） | 成功；`dist` 主 JS `1,737.13 kB`（gzip `563.31 kB`），CSS `383.38 kB`（gzip `52.89 kB`）；Vite 报“>500 kB chunk”警告 |
| `node scripts/check-miniprogram.js` | PASS；JS 32 / JSON 22 / WXML 18 / WXSS 19；注册 16 页 |
| 未鉴权 HTTP 探测 | `/api/health` 200、`/api/health/db` 200、`/v3/api-docs` 200、`/swagger-ui/index.html` 200；`/api/student/exams` 401 |
| 只读数据库快照 | 12 张表；`exam=160`、`exam_record=150`、`answer_record=786`、`question=183`（有效 182）、`file_object=121`、`answer_attachment=57`、`grading_audit=103`；无已发布无 `released_at`、无人工评分无 `graded_at`、无附件绑定不一致 |

完整脱敏证据：`docs/evidence/v11-a3-0/audit-environment.json`、`db-readonly-snapshot.json`、`public-endpoint-probes.json`。

## 3. 八项审计结论速览

| 审计范围 | 结论 | 关键事实 | 详细文档 |
|---|---|---|---|
| 后端整体能力 | 功能面完整；存在发布配置/存储/安全加固缺口 | 48 个 HTTP 端点；七题型、快照、自动/人工阅卷、发布、统计、CSV、附件授权均有实现与本地真实 HTTP/单测证据；CloudBase 只是契约桩 | `BACKEND_AUDIT.md`、`API_INVENTORY.md` |
| 教师端 | **PARTIAL**：基础管理与成绩查看可用；人工阅卷/发布 UI 缺失 | 仅 7 个视图；无 Grading/Grading view/路由；`GradesView` 仍是旧三题型展示；工作台仍是 Stage 0 健康检查页 | `TEACHER_AUDIT.md` |
| 学生端 | 核心考试闭环可演示；若干规划页占位或未开发 | 16 个注册页；首页/大厅/详情/答题/结果/历史/复习均接真实 API；消息 Tab、错题本、个人资料、设置等为占位/未开发 | `STUDENT_AUDIT.md` |
| 七题型闭环 | **PARTIAL**：4 自动题型闭环完成；3 人工题型教师 UI 断点 | SINGLE/MULTIPLE/JUDGE/FILL 全链路完成；SHORT/MEDIA/CODE 后端判分/发布完成，但教师无界面入口，MEDIA 生产存储未接通 | `QUESTION_TYPE_E2E_AUDIT.md` |
| 文件上传与 CloudBase | 本地存储完成；**CloudBase 未真正接通** | `UnavailableCloudStorageClient`；无 SDK/Credential/Client bean；cloudbase 环境变量全空；单测只验证委托与失败快路径 | `CLOUDBASE_AND_STORAGE_AUDIT.md` |
| 公网部署与网络 | **不具备公网部署条件** | 小程序 `apiBaseUrl='http://127.0.0.1:8080'`、`urlCheck:false`；Vue 仅本地代理/同源 `/api` 假设；无 prod profile/Nginx/HTTPS/CORS 生产来源 | `DEPLOYMENT_AUDIT.md` |
| 数据库、安全、稳定性 | 开发库结构完整；生产运维与安全加固未就绪 | 迁移 01–07 在开发库已应用；07 硬编码 `USE easyexam`；无例行备份/恢复演练；`/api/health/db` 与 Swagger 公网可访问；JDBC `useSSL=false`；无临时文件清理任务 | `SECURITY_AND_STABILITY_AUDIT.md` |
| 测试与真实环境 | 本地覆盖较强；**真机/公网/真实云存储为空白** | 有单测/MockMvc/Vitest/真实本地 HTTP/DevTools 模拟器；无真机、无公网 HTTPS、无 CloudBase 真实读写、无跨电脑演示 | `TEST_COVERAGE_AUDIT.md`、`DEMO_READINESS_AUDIT.md` |

## 4. 真实完成度三分法

### 4.1 已经真正完成（有代码 + 本地真实运行/测试证据）

- 用户认证（BCrypt + JWT 有效期 + 角色路由鉴权）与教师/学生权限隔离。
- 课程 CRUD、题库 CRUD 与七题型教师端创建/编辑（A1-3：Vitest 53 项含 15 项 QuestionView；真实 HTTP 35/35；浏览器 UI 验收）。
- 试卷创建、考试创建/发布/关闭、试卷快照防后续改题影响（后端与 V1.0 教师端流程测试）。
- 学生端登录、五 Tab 框架、首页、考试大厅/分类/日历、详情/确认、答题页（七题型容器、答题卡、倒计时、自动保存、草稿/服务端恢复）、交卷（超时自动交卷已实测；手动确认逻辑已有）、结果/单次成绩/历史/历史答题详情（A2-1 至 A2-5 DevTools + 本地真实 HTTP）。
- 自动阅卷（SINGLE/MULTIPLE/JUDGE/FILL）与人工阅卷后端（SHORT/MEDIA/CODE 评分、评语、审计、单条/批量发布、附件授权；A2-PRE-2 真实 HTTP 79/79 与 236 项 Maven 测试）。
- 成绩列表/详情/统计/ECharts/CSV 导出（含公式注入防护）的后端与现有教师端页面（Day 3 各专项测试）。
- 本地磁盘文件存储、上传类型/大小/魔数校验、MEDIA 附件绑定、所有者与教师阅卷附件访问策略、两阶段删除与单场 200MB 配额。

### 4.2 仅在本地开发环境可用（尚未生产化）

- 后端通过 `scripts/run-server.ps1` + `scripts/.env.local` 启动；默认 `easyexam_dev` 数据库账号、JDBC `useSSL=false`；无 `application-prod`、无 HTTPS、CORS 仅 localhost。
- 教师端通过 Vite dev proxy（`/api` → `127.0.0.1:8080`）访问后端；生产构建目前只能依赖同源反向代理，仓库无 Nginx/HTTPS/部署脚本。
- 小程序 `apiBaseUrl` 写死 `http://127.0.0.1:8080`，`project.config.json` `urlCheck:false`；真机无法访问该地址；无 request/uploadFile/downloadFile 合法域名配置。
- MEDIA 上传/下载/删除只在本地磁盘与 DevTools 合成 PNG 夹具下验证；CloudBase 生产存储未接通。
- 演示数据只存在本机 `easyexam` 库（160 场考试、125 条标题含测试关键词的考试粗筛），无可重复执行的清洁演示种子与快速重置脚本；测试账号密码只在本地 `scripts/.env.local`。

### 4.3 尚未开发或仅有规划

- 教师人工阅卷中心页面、待阅卷列表、逐题人工评分/评语录入、MEDIA 附件教师查看、阅卷进度、单条/批量发布、已发布状态展示（**仅后端 API 存在**）。
- 学生端：独立消息中心真实数据（当前空状态）、消息详情、通知公告详情（DB 有 1 条 Stage 0 旧公告、无 API）、错题本/错题详情/错题练习、学习记录/学习进度真实内容、个人资料编辑、账号安全、设置与帮助。
- 生产适配：CloudBase/COS 真实客户端、文件生命周期清理任务、生产配置 Profile/HTTPS/Nginx/CORS/密钥管理、正式数据库备份恢复与演示重置、真机与公网测试。

## 5. 问题统计

| 优先级 | 数量 | 说明 |
|---|---:|---|
| P0（阻止公网部署的红线/入口阻断） | 2 | P0-01 小程序生产网络配置；P0-02 三端生产部署配置与公网入口缺失 |
| P1（上线前必须完成，阻止完整业务/演示） | 7 | 教师阅卷 UI、生产存储、教师端 V1.1 集成、演示数据、数据库运维、公网安全加固、真实环境与合规验证 |
| P2（影响使用体验/可维护性） | 8 | 占位页面、Stage 0 文案、构建体积、文件清理、列表 100 条截断、小程序首屏数据口径、可观测性、本地草稿限制 |
| P3（后续优化） | 5 | 可视化扩展、视觉动效、CI、旧兼容代码清理、大规模优化 |
| **合计** | **22** | 详见 `RELEASE_GAP_LIST.md` |

## 6. 十个关键问题的直接回答

1. **哪些功能已经真正完成？** 后端七题型业务、自动阅卷、人工阅卷 API、发布、统计、CSV、附件授权；教师题库七题型；学生考试主流程与成绩/历史页面均已完成并有本地真实验证。
2. **哪些仅在本地开发环境可用？** 后端无生产 profile/HTTPS、Vite 本地代理、教师端同源假设、小程序 127.0.0.1 HTTP、本地磁盘存储、开发库账号与开发数据；真机与公网均未验证。
3. **哪些尚未开发？** 教师人工阅卷/发布 UI；消息/公告详情、错题本系列、个人资料/账号安全/设置；CloudBase/COS 真实客户端；生产部署与备份/演示重置方案。
4. **能否公网部署？** 否。存在 2 个 P0 发布阻断项与 7 个 P1 上线前必做项，当前代码按现状不能安全、完整地公网运行。
5. **能否在另一台电脑上完成教师和学生完整演示？** 否。需要先重建环境、导入本机数据库快照/配置并修改本地接口地址；且教师无法在 UI 完成人工阅卷与发布，当前只能证明本地 DevTools 演示核心自动题型闭环。
6. **CloudBase 是否已真正接通？** 否。只有接口契约、Provider 委托和 `UnavailableCloudStorageClient`，无真实 SDK/凭证/环境 ID，也无真实上传/下载/删除验收。
7. **教师人工阅卷能否完整操作？** 否。后端 API 具备并已 HTTP 验证，但教师端没有阅卷页面/路由/API 封装，不能从界面查看待阅卷记录、附件、录入得分/评语、查看进度或发布成绩。
8. **七种题型是否真正形成完整闭环？** 否，仅 SINGLE/MULTIPLE/JUDGE/FILL 四种自动题型完整闭环；SHORT/MEDIA/CODE 在教师人工阅卷与发布 UI 处断开（MEDIA 另有生产存储/真机缺口）。
9. **当前最严重五个问题是什么？** ① 小程序写死本地 HTTP 与合法域名缺失（P0-01）；② 三端无生产配置/HTTPS/公网入口（P0-02）；③ 教师人工阅卷与发布 UI 缺失（P1-01）；④ 生产文件存储未接通（P1-02）；⑤ 演示数据污染且无快速重置，叠加真实环境/真机验证空白与公网安全加固缺口（P1-04/P1-05~07）。
10. **距离 V1.1 正式发布还需哪些阶段？** A3-1 教师端人工阅卷与 V1.1 集成补齐 → A3-2 生产对象存储适配 → A3-3 生产配置与部署 → A3-4 全链路回归、真机与答辩准备；非核心页面与性能优化可列入 A3-5。详见 `ROADMAP.md`。

## 7. 交付清单

本阶段已生成 `docs/v1.1/a3-0/` 14 份文档：

`PROJECT_STATUS.md`、`BACKEND_AUDIT.md`、`API_INVENTORY.md`、`TEACHER_AUDIT.md`、`STUDENT_AUDIT.md`、`QUESTION_TYPE_E2E_AUDIT.md`、`CLOUDBASE_AND_STORAGE_AUDIT.md`、`DEPLOYMENT_AUDIT.md`、`SECURITY_AND_STABILITY_AUDIT.md`、`TEST_COVERAGE_AUDIT.md`、`DEMO_READINESS_AUDIT.md`、`RELEASE_GAP_LIST.md`、`ROADMAP.md`、`A3_0_FINAL_ACCEPTANCE.md`。

脱敏证据目录：`docs/evidence/v11-a3-0/`（3 个 JSON，不含 JWT、明文密码、真实用户隐私、云服务密钥）。

## 8. 停止声明

A3-0 审计完成，结论为 **PASS（审计范围）**，产品当前为 **不可公网发布** 状态。本阶段到此停止，等待负责人验收；不自动进入 A3-1，不开始任何开发、数据库或部署操作。