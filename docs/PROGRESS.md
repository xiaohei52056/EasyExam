# 考易通 EasyExam - 项目进度

## 当前阶段

**V1.1 A3-1：教师人工阅卷与成绩发布 UI**

状态：**PASS（前端 86 tests；后端 236 tests；真实 HTTP+MySQL 38/38；真实浏览器 36/36；等待负责人验收，不进入 A3-2）**

**增量任务：腾讯云 Docker 部署已完成（公网入口 <http://134.175.132.41/>，无域名阶段使用 HTTP + IP）**

- [x] 腾讯云 OpenCloudOS 9.6 安装 Docker CE 29.7.2 + Compose 5.4.0；`/opt/easyexam` 部署 MySQL 8.0 + Spring Boot + Nginx 三容器，全部 healthy、开机自启、内存上限合计 1.2 GiB、实际约 360 MiB
- [x] 公网验收 PASS：`/`、`/login`、`/api/health`、`/api/health/db` 均 200；教师/学生真实登录与核心接口正常；公网仅开放 22/80（8080/3306 不暴露）
- [x] 小程序 `apiBaseUrl` 改为 `http://134.175.132.41`，仅用于开发者工具联调（真机/上线仍需备案域名 + HTTPS）；静态检查 PASS
- [x] 部署配置归档 `deploy/`、说明 `docs/DEPLOY_TENCENT_CLOUD.md`、证据 `docs/evidence/deploy/public-verification.json`

- [x] 分支 `feature/v1.1-a2-student-exam`，开工基线 `1e50a32d115167b6861fa2c984c61d0bbdadcb62`（A3-0 审计提交，工作区 clean）
- [x] 新增 `/grading` 人工阅卷工作台、`/grading/exams/:examId/records` 学生答卷管理、`/grading/records/:recordId` 逐题阅卷、`/grading/exams/:examId/publish` 成绩发布中心
- [x] SHORT/MEDIA/CODE 逐题评分、评语、保存/修改、防重复提交；MEDIA 授权附件预览/播放/下载；CODE 只读文本/复制不执行；PUBLISHED 锁定
- [x] 单份发布、勾选 READY 逐份批量、整场批量 `BatchReleaseResult` 明细与幂等；成绩列表/详情/统计/CSV 与七题型标签联动
- [x] 后端业务代码、迁移 01–07、学生端与依赖清单零改动；无真实 API 缺口
- [x] 9 份 A3-1 文档与脱敏证据齐备；阶段完成后停止，不进入 A3-2（详见下文 A3-1 章节）

### V1.0 历史阶段状态（基线记录）

**Day 3-F：最终问题修复、全链路回归与交付收口**

状态：**PASS（Day 2 30/30；D3-A 46/46、D3-B 57/57、D3-C 43/43 + 页面 21/21、D3-D 98/98；后端单测 44/44；安全 22/22；CSV 19/19；数据库一致性 12/12）**

Day 1 已完成（D1-A ~ D1-E 全部 PASS）。Day 2 已完成教师端业务闭环、学生端小程序真实答题与自动阅卷，最终收口 `ac6fb88`。Day 3-0 完成只读审计（`462c109`）。Day 3-A 完成教师成绩列表/详情与成绩页（`914cba5`、文档 `0735389`）。Day 3-B 新增统计接口、成绩页概览与两张 ECharts 图，代码与证据 `057def6`。Day 3-C 完成成绩 CSV 导出（`6b525e3`、文档 `a7e6bab`）。Day 3-D 新增学生历史答题详情（`c5dc4fd`、文档 `20b3b03`）。

Day 3-F 修复重复交卷 `submit_time` 的秒级精度问题：`StudentExamService.gradeAndSubmit()` 在写库前统一 `truncatedTo(ChronoUnit.SECONDS)`，覆盖手动交卷、超时自动交卷、成绩/历史自动交卷等全部入口。真实 HTTP/MySQL 验证首次、立即重复、间隔 2 秒重复、连续多次、超时重复和 5 路并发重复均保持同一成绩和交卷时间，不重复阅卷、不新增答题记录。Day 2 由 29/30 提升到 **30/30**。

Day 3-F 同时修复 CSV 前导空白绕过公式注入防护的问题：`GradeCsvWriter.text()` 先 `stripLeading()`，再检查首个非空白字符；真实导出覆盖 7 类危险输入和 505 行分批读取，全部通过。安全边界复核 22/22、数据库一致性 12/12、D3-D 409 页面真实截图完成。

本阶段提交：代码 `8b2c92d`、`7569246`、`c8ca9f5`；文档 `a232e34`；哈希记录收尾见 `git log`。Stage 0 与 Day 2 原生弹窗自动化的历史 PARTIAL 结论保持不变。

## 已完成

- [x] PRE-0 环境审计，确认 JDK 21 / Maven / Node 22 / MySQL 8 / Git / 微信开发者工具
- [x] 创建 V1.0 目录结构：`easyexam-server`、`easyexam-web`、`easyexam-miniprogram`
- [x] 创建 `easyexam` 数据库与 `easyexam_dev` 专用账号
- [x] 创建 9 张核心表：`sys_user`、`subject`、`question`、`paper`、`paper_question`、`exam`、`exam_record`、`answer_record`、`announcement`
- [x] 写入演示教师、学生、课程、5 道题、1 套试卷、1 场考试、1 条成绩记录、1 条公告
- [x] 验证 `easyexam_dev` 只能访问 `easyexam`，访问 `easyread` 被拒绝
- [x] Spring Boot 3.5.16 后端最小工程，Java 17 编译目标
- [x] 后端 Maven 构建、单元测试、启动、健康检查、数据库检查、OpenAPI
- [x] Vue 3 + Vite + Element Plus + Pinia + Vue Router 管理端最小工程
- [x] 管理端依赖安装、生产构建、开发服务器启动、真实 API 代理
- [x] Playwright 实际打开管理端，确认页面渲染、后端/数据库状态显示、0 控制台错误
- [x] 微信原生小程序骨架、JSON/JS 静态校验、请求封装 mock 测试
- [x] `scripts/env.ps1` 固定 Node 22.23.2，已在 Windows PowerShell 5.1 下验证
- [x] `scripts/run-server.ps1`、`scripts/run-web.ps1` 实际启动验证
- [x] Git 初始化、仓库级身份、`.gitignore`、首次提交（`1cf22e9`）

## 未完成 / 阻塞

- [x] **微信小程序运行验证：已解除 BLOCKED**
  - 用户已手动在开发者工具“设置 → 安全设置”开启服务端口。
  - CLI `islogin` 返回 `IDE server has started, listening on http://127.0.0.1:59562` 与 `{"login":true}`。
  - `cli open` 成功打开 `easyexam-miniprogram`，`cli auto --auto-port 9420` 启动自动化端口。
  - `miniprogram-automator` 已连接真实模拟器，完成页面运行与考试闭环。
- [ ] 小程序正式微信登录 / 生产域名：按 MVP 范围暂不要求；当前为本地开发演示。
- [x] 小程序域名校验豁免：`project.private.config.json` 与 `project.config.json` 均为 `urlCheck:false`，本机已真实请求后端。

## 已运行测试

| 测试 | 命令/方式 | 结果 |
|---|---|---|
| MySQL 专用账号连接 | `mysql -ueasyexam_dev easyexam` | PASS，`easyexam_dev@localhost` |
| 表数量 | `information_schema.tables` | PASS，9 张 |
| 表数据量 | `COUNT(*)` | PASS：用户 2、课程 1、题目 5、试卷 1、试卷题目 5、考试 1、考试记录 1、答题记录 5、公告 1 |
| 越权访问 | `SELECT ... FROM easyread.sys_user` | PASS（被拒绝）：ERROR 1142 |
| 后端构建 | `mvn -B -DskipTests package` | PASS，BUILD SUCCESS，01:26 min |
| 字节码目标 | `javap -verbose ...` | PASS，major version 61（Java 17） |
| 后端单元测试 | `mvn -B test` | PASS，44 tests，0 failures（10 个套件，Day 3-F 最终） |
| 后端启动 | `scripts/run-server.ps1` | PASS，Tomcat 8080，6.093 s |
| 健康接口 | `GET /api/health` | PASS，HTTP 200，code=0 |
| 数据库接口 | `GET /api/health/db` | PASS，HTTP 200，db=easyexam，MySQL 8.0.39 |
| OpenAPI | `GET /v3/api-docs` | PASS，HTTP 200 |
| 未授权接口 | `GET /api/unknown` | PASS（被拒绝），HTTP 403 |
| CORS 预检 | `OPTIONS /api/health` | PASS，Allow-Origin=http://localhost:5173 |
| 前端依赖 | `npm install` | PASS，100 packages |
| 前端构建 | `npm run build` | PASS，2.02 s，有 chunk >500KB 警告 |
| 前端启动 | `scripts/run-web.ps1` | PASS，Vite 5173，1.868 s |
| 前端页面 | Playwright `http://127.0.0.1:5173/` | PASS，标题/状态/数据库信息渲染，0 控制台错误 |
| 前端 API 代理 | `GET http://127.0.0.1:5173/api/health` | PASS，HTTP 200 |
| 小程序 JSON 校验 | `ConvertFrom-Json` | PASS，4 个 JSON 文件 |
| 小程序 JS 语法 | `node --check` | PASS，3 个 JS 文件 |
| 小程序请求封装 | Node mock 调用 | PASS，成功分支返回 code=0 |
| 小程序运行 | 微信开发者工具 CLI | **BLOCKED**，服务端口关闭 |

## 技术验证记录

- 后端 Jar：`easyexam-server-0.1.0-SNAPSHOT.jar`，35,949,786 bytes（最终重建）
- Java 编译目标：`maven.compiler.release=17`，`javap` 显示 `major version: 61`
- 运行 JDK：Temurin 21.0.13.1
- Node：22.23.2 / npm 10.9.8（`scripts/env.ps1` 固定）
- 管理端截图：`docs/evidence/stage0-web.png`
- 当前后端/前端服务：验收时已实际启动，验收后已停止；8080/5173 已释放，MySQL 3306 仍运行
- 重新启动：`scripts/run-server.ps1`、`scripts/run-web.ps1`

## Day 1

### D1-A 登录与 JWT 权限

状态：**PASS**

- [x] 后端 BCrypt 登录、JWT 签发/校验、过期处理
- [x] Spring Security 401/403 JSON 响应
- [x] 教师/学生角色边界：学生访问教师接口返回 403
- [x] Vue 登录页、Axios Token 拦截器、Pinia 登录状态
- [x] 路由保护：未登录访问 `/` 跳转 `/login?redirect=/`
- [x] 刷新页面后登录状态恢复
- [x] 退出登录后清除 Token
- [x] 单元测试 9 个全部通过
- [x] 前端生产构建通过
- [x] 真实接口验证：正确登录、错误密码 401、无 Token 401、篡改 Token 401

证据：`docs/evidence/day1-d1a-dashboard.png`、`logs/day1-d1a-test.log`（日志已忽略）。

### D1-B 课程管理

状态：**PASS**

- [x] 后端课程分页列表、关键词/状态筛选、新增、详情、编辑、逻辑删除、状态启停
- [x] 课程编码大写归一化、唯一校验；课程归属教师校验
- [x] 删除保护：课程下存在题目/试卷/考试时返回 409
- [x] Vue 课程管理页：搜索、状态筛选、分页、新增/编辑弹窗、状态开关、删除确认
- [x] 真实接口验证：创建、列表、更新、重复编码 409、引用课程删除 409、空课程删除
- [x] Playwright 真实 UI：新增 `DAY1-CORE-001`、编辑名称、整页刷新后数据仍在、删除临时课程
- [x] 数据库直查：`DAY1-CORE-001` 已落库（id=3，teacher_id=1），有效课程 2 门
- [x] 后端 `mvn -B test` PASS，9 tests / 0 failures；`mvn -B -DskipTests package` BUILD SUCCESS
- [x] 前端 `npm run build` 成功（1671 modules，3.55 s；存在 >500 KB chunk 警告，不影响运行）
- [x] 证据：`docs/evidence/day1-d1b-subjects.png`

### D1-C 题库管理

状态：**PASS**

- [x] 后端单选、多选、判断题 CRUD；课程归属校验；题型/选项/答案/难度/分值校验
- [x] 选项 JSON 落库；多选答案统一去重排序为 `A,C`；判断题统一 `T/F`
- [x] 题目启用/停用；删除被试卷引用题目返回 409
- [x] Vue 题库管理页：课程/题型/状态筛选、分页、题目表格、三种题型表单、动态选项、答案选择
- [x] 真实接口验证：创建 3 类题目、编辑分值、停用、非法答案/重复选项 400、引用删除 409、学生访问 403
- [x] 数据库直查：题目 6/7/8 已落库，`options` JSON 正确、答案与分值正确
- [x] Playwright 真实 UI：新增题目、编辑题干与分值、刷新后持久化、状态开关、列表真实数据
- [x] 后端 `mvn -B test` PASS，13 tests / 0 failures；前端 `npm run build` 成功
- [x] 证据：`docs/evidence/day1-d1c-questions.png`、`docs/evidence/day1-d1c-question-dialog.png`

### D1-D 试卷管理

状态：**PASS**

- [x] 后端试卷分页/筛选、新建、详情、修改、逻辑删除
- [x] 手动选题、重复题目校验、课程归属校验、每题分值校验
- [x] 后端计算总分与题目数量，不信任前端值
- [x] 已发布试卷禁止编辑/删除；被考试引用时删除返回 409
- [x] Vue 试卷管理页：课程/状态/标题筛选、试卷列表、详情、新建/编辑组卷、已选题目分值调整
- [x] 真实接口验证：创建 4 题/40 分、更新 4 题/45 分、重复题目 400、跨课程题目 400、空试卷 400、临时试卷删除、学生访问 403
- [x] 数据库直查：试卷 id=2 总分 45.00、4 题、状态 DRAFT；`paper_question` 4 条关联与分值正确；临时试卷 id=3 已逻辑删除
- [x] Playwright 真实 UI：勾选 3 题组成 19 分试卷、编辑分值为 24 分、删除临时试卷
- [x] 后端 `mvn -B test` PASS，13 tests / 0 failures；前端 `npm run build` 成功
- [x] 证据：`docs/evidence/day1-d1d-papers.png`、`docs/evidence/day1-d1d-paper-editor.png`

### D1-E 考试发布

状态：**PASS**

- [x] 后端考试分页/筛选、新建草稿、详情、修改、发布、关闭
- [x] 服务端时间校验：开始早于结束、时长不超过时间窗口、发布时结束时间晚于服务端当前时间
- [x] 发布时生成 `exam.paper_snapshot`，冻结题目、选项、答案、分值与排序
- [x] 已发布考试禁止修改；已发布试卷锁定；关闭后不能重新发布
- [x] 数据库增量：`database/03_day1_migration.sql` 新增 `exam.paper_snapshot`，回填已有发布考试快照
- [x] Vue 考试管理页：列表、详情、新建/编辑草稿、发布确认、关闭确认
- [x] 真实接口验证：创建草稿、发布成功（4 题/45 分/快照 4 项）、已发布修改 409、已发布试卷修改 409、时间顺序 400、时长超窗口 400、学生访问 403
- [x] Playwright 真实 UI：新建考试草稿、发布、详情显示“试卷快照已冻结”、关闭考试
- [x] 数据库直查：考试 id=2 状态 PUBLISHED、`paper_snapshot` 4 项、答案 `B/A,C/T/B`、分值 `12/18/5/10`；试卷 id=2 状态 PUBLISHED
- [x] 后端 `mvn -B test` PASS，13 tests / 0 failures；前端 `npm run build` 成功
- [x] 证据：`docs/evidence/day1-d1e-exams.png`、`docs/evidence/day1-d1e-exam-detail.png`

### Day 1 验收报告

状态：**PASS**

- [x] 教师登录、错误密码、无 Token、过期 Token、角色越权实测
- [x] 课程、三类题目、试卷、考试发布真实落库
- [x] 刷新持久化、退出登录路由守卫、后端重启后数据仍存在
- [x] API 证据：`docs/evidence/day1-api-evidence.md`
- [x] 数据库证据：`docs/evidence/day1-db-evidence.md`
- [x] 后端 13 tests / 0 failures；后端 package BUILD SUCCESS；前端生产构建成功
- [x] 阶段报告：`docs/DAY1_REPORT.md`
- [x] Stage 0 整体保持 PARTIAL；小程序运行保持 BLOCKED，未虚报

## Day 2

### D2-P0 学生接口答案隔离与安全基线

状态：**PASS（真实 HTTP 验证）**

- [x] 新增学生专用 DTO：`StudentExamSummary`、`StudentExamDetail`、`StudentPaperQuestion`、`StudentExamPaper`、`StudentSavedAnswer`、`StudentAnswerSaveRequest`、`StudentAnswerSaveResult`、`StudentResult`
- [x] 学生题目 DTO 只含题目 ID、题型、题干、选项、分值、排序、已选答案、是否已答；不含 `answer`、`correctAnswer`、`analysis`、`paperSnapshot`、`standardAnswer`、`referenceAnswer`
- [x] 考试大厅、考试详情、开始考试、恢复答题、保存答案、提交、成绩、历史全部走学生 DTO
- [x] `/api/student/**` 仅允许 `ROLE_STUDENT`；教师访问 403，未登录 401，过期 Token 401
- [x] 跨学生读取记录 404、跨学生读成绩 404、跨学生改答案 404
- [x] 交卷后保存答案 409；重复提交返回相同成绩
- [x] `scripts/verify-day2-security.ps1` 真实 HTTP 检查 17 项 + 6 类响应禁止字段检查，全部 PASS
- [x] 证据：`docs/evidence/day2-security-evidence.md`、`docs/evidence/day2-security-evidence.json`

### D2-A / D2-B 考试大厅、详情、开始考试与记录

状态：**PASS（后端真实接口）**

- [x] 考试大厅只返回 `PUBLISHED` 考试，并按学生记录计算 `NOT_STARTED` / `AVAILABLE` / `IN_PROGRESS` / `SUBMITTED` / `ENDED`
- [x] 考试详情不返回题目；草稿 404；已关闭且无本人记录 404
- [x] 开始考试使用服务端时间；同一学生同一考试只创建一条 `exam_record`
- [x] 重复开始返回同一 `recordId`；已交卷 409；已超时自动交卷后 409
- [x] `deadline = min(start + duration, exam.endTime)`；`exam.paper_snapshot` 复制到 `exam_record.paper_snapshot`
- [x] 未来考试开始 409；已结束考试开始 409；学生列表状态正确
- [x] 证据：`docs/evidence/day2-edge-evidence.md`

### D2-C / D2-D 答题保存、倒计时与交卷

状态：**PASS（后端真实接口）；小程序页面静态完成，真实运行 BLOCKED**

- [x] 单题/批量保存答案，最多 100 题，拒绝同请求重复题目、非快照题目、非法选项/判断格式
- [x] 多选答案统一为 `A,C`；判断题统一为 `T/F`；空答案清除
- [x] 保存校验记录归属、`IN_PROGRESS`、服务端 `deadline`
- [x] 恢复答题返回题目、选项、分值、已选答案、已答/未答统计
- [x] 手动交卷；超时自动交卷；交卷后答案锁定
- [x] 重复提交幂等，不重复评分
- [x] 小程序登录、考试大厅、考试详情、答题页、答题卡、结果页、历史页代码完成
- [x] 小程序静态检查：12 个 JS、10 个 JSON、7 个 WXML、8 个 WXSS，PASS
- [ ] 微信开发者工具真实运行：**BLOCKED**，CLI 仍返回 `IDE service port disabled`

### D2-E 自动阅卷、成绩与历史考试

状态：**PASS（后端真实接口）**

- [x] 单选题完全匹配得分；判断题完全匹配得分；多选题集合完全一致得分，否则 0 分；未答 0 分
- [x] 成绩依据 `exam_record.paper_snapshot` 计算，全部由后端完成
- [x] 事务内写 `answer_record` 评分与 `exam_record` 汇总
- [x] 成绩返回总分、正确数、错误数、未答数、题目数
- [x] 历史考试只返回本人已交卷记录
- [x] 全对测试：45 分 / 正确 4 / 错误 0 / 未答 0
- [x] 部分错误测试：12 分 / 正确 1 / 错误 2 / 未答 1 / TIMEOUT_SUBMITTED
- [x] 数据库证据：`docs/evidence/day2-db-evidence.md`

### D2-F 微信小程序学生端

状态：**PASS（真实运行补验完成；详见 D2-F-R1）**

- [x] 登录页：真实 `/api/auth/login`、学生角色校验、Token 保存
- [x] 考试大厅：真实列表、状态徽章、下拉刷新、进入详情/答题/成绩、历史考试、退出
- [x] 考试详情：真实详情、服务端时间、开始/继续/查看成绩
- [x] 答题页：单选/多选/判断、上一题/下一题、答题卡、自动保存防抖与重试、倒计时、超时自动交卷、手动交卷
- [x] 结果页：真实成绩、正确/错误/未答、交卷时间
- [x] 历史考试页：真实历史记录、下拉刷新
- [x] `scripts/check-miniprogram.js`：JS 语法、JSON 解析、WXML 标签、页面文件完整性，PASS
- [x] 微信开发者工具打开项目并真实走通闭环：**PASS**
  - 服务端口：`59562`；自动化端口：`9420`；SDK：3.18.2
  - 真实截图：`docs/evidence/day2f-r1-*.png`
  - 真实 HTTP 证据：`docs/evidence/day2f-r1-api.md`（17 PASS / 0 FAIL）

### D2-G 真实闭环测试与 Day 2 报告

状态：**PASS（核心闭环）；交卷确认按钮自动化 PARTIAL（详见 D2-F-R1）**

- [x] 后端真实 HTTP 闭环：教师发布考试 → 学生大厅 → 详情 → 开始 → 保存 → 恢复 → 提交 → 阅卷 → 成绩 → 历史
- [x] 安全测试：答案隔离、越权、未登录、教师冒充、过期 Token、重复提交、交卷后修改
- [x] 边界测试：未开始、已结束、超时、多选部分匹配、判断题错误、未答
- [x] 自动化测试：21 tests / 0 failures
- [x] 后端编译：`mvn -B -DskipTests compile` BUILD SUCCESS
- [x] 后端最终打包：`mvn -B -DskipTests package` BUILD SUCCESS
- [x] Vue 生产构建回归：`npm run build` PASS（2.11 s，存在 chunk >500KB 警告）
- [x] 小程序静态检查：PASS（12 JS / 10 JSON / 7 WXML / 8 WXSS）
- [x] Day 2 报告：`docs/DAY2_REPORT.md`
- [x] API 清单：`docs/DAY2_API_LIST.md`
- [x] 业务规则：`docs/DAY2_BUSINESS_RULES.md`
- [x] 数据库变更：`docs/DAY2_DB_CHANGES.md`
- [x] 测试报告：`docs/DAY2_TEST_REPORT.md`
- [x] 小程序真实运行截图与完整闭环：**PASS（D2-F-R1）**
- [x] Day 2 Git 提交：`bbde25a6eca43da29b0e38340462b9820aa52ede`（学生后端、数据库迁移、小程序页面、脚本、文档与证据）

### D2-F-R1 微信小程序真实运行补验

状态：**PASS（核心闭环）；原生确认弹窗自动化点击标记 PARTIAL（工具限制，业务提交真实完成）**

- [x] 开发者工具服务端口：`IDE=59562`、`CLI=3799`、自动化端口 `9420` 监听
- [x] CLI：`islogin` 成功、`open` 成功、`auto` 成功；真实 SDK 3.18.2、机型 iPhone 14/15 Pro Max
- [x] 小程序真实编译并加载：登录 → 大厅 → 详情 → 开始考试 → 答题 → 答题卡 → 退出恢复 → 交卷 → 成绩 → 历史
- [x] 真实答题记录：`examId=8` / `recordId=7`，单选 A、多选 A,B,C、判断 T、单选 B；交卷后 15 分 / 正确 2 / 错误 2 / 未答 0
- [x] 自动保存落库：`answer_record` 4 条，答案 `6:A | 7:A,B,C | 8:T | 10:B`
- [x] 退出大厅再进入后恢复 4 题已答状态，答题卡 4 题全为已答
- [x] 真实后端 HTTP 回归：`scripts/verify-day2f-r1.ps1`，17 PASS / 0 FAIL
- [x] 重复交卷幂等：成绩仍 15、交卷时间不变；交卷后修改 409、重新开始 409
- [x] 越权：学生02读/改学生01记录 404；未登录 401；教师访问/冒充学生 403
- [x] 答案隔离：开始、恢复、保存、成绩、历史响应禁止字段 `NONE`
- [x] 网络中断恢复：停后端后显示“保存失败，正在重试...”；恢复后再次作答触发保存成功“已保存 19:04:46”
- [x] 超时记录：`recordId=6` 状态 `TIMEOUT_SUBMITTED`，成绩 12 分（正确 1 / 错误 2 / 未答 1）
- [x] 真实截图：`docs/evidence/day2f-r1-login.png`、`-hall.png`、`-detail.png`、`-answer-*.png`、`-answer-card.png`、`-resume.png`、`-submit-confirm.png`、`-result.png`、`-history.png`、`-timeout-result.png`、`-network-fail.png`、`-network-recovered.png`
- [x] 运行信息：`docs/evidence/day2f-r1-runtime.json`
- [x] HTTP/数据库证据：`docs/evidence/day2f-r1-api.md`、`docs/evidence/day2f-r1-api.json`
- [ ] 原生确认弹窗按钮的自动化点击：**PARTIAL**
  - `wx.showModal` 已真实渲染并截图（`day2f-r1-submit-confirm.png`）
  - 当前 DevTools 3.18.2 的 `miniprogram-automator.native().confirmModal()` 对 `wx.showModal` 不生效；最终通过测试脚本 mock 返回 `confirm:true` 驱动确认动作，交卷 HTTP、评分、落库、成绩页均为真实结果
  - 该限制不影响业务代码；未把它虚报为“原生按钮点击 PASS”

### D2-F-R2 真实交互补证与最终收口（2026-12-11 22:20–23:05）

状态：**PASS（A/B/C 全部 PASS，未进入 Day 3）**

- [x] 根因定位：模拟器 `request:fail` 不是域名校验，而是后端 Java 进程已退出、8080 无监听；重启后恢复
- [x] 修正闭环脚本：答题页 `paper=null` 竞态加等待；人工确认窗口 300s→600s
- [x] A 原生交卷弹窗：答卷 17，22:42:25 弹窗渲染，22:43:01 真实鼠标点“确定”，同秒落库 80 分（4 对 1 错）
- [x] A 证据：`docs/evidence/day2f-r2-ui.json` + 12 张模拟器截图（含 `day2f-r2-submit-confirm.png`、`day2f-r2-result.png`）
- [x] B1 超时单测：`StudentExamTimeoutTest` 6/6 通过（时长与窗口取小、恰好到点、超时 1 秒、幂等交卷）
- [x] B2 真实挂钟：1 分钟考试 22:48:42 截止，22:48:47 保存返回 409，成绩 `TIMEOUT_SUBMITTED` 45 分
- [x] C HTTP 回归：`scripts/verify-day2f-r2.ps1` 30/30 通过（`docs/evidence/day2f-r2-regression.json`）
- [x] C 教师端：Vite 200、代理登录 TEACHER、4 路由 200、Playwright 渲染工作台与考试管理（21 场，截图 `day2f-r2-web-exams.png`）
- [x] 文档：`DAY_2_F_R2_IMPLEMENTATION_REPORT.md`、`DAY_2_F_R2_REAL_RUNTIME_EVIDENCE.md`、`DAY_2_F_R2_REGRESSION_REPORT.md`、`DAY_2_FINAL_ACCEPTANCE_REPORT.md`
- [x] 业务代码零改动；未改数据库结构；未删除历史数据
- [ ] 教师成绩管理、ECharts 统计、Excel 导出、学生历史答题详情：Day 3 范围，未开工

### Day 3-0 现状审计（2026-12-12 14:30–15:20）

状态：**PASS（只读审计，未改代码/库/接口/依赖）**

- [x] 教师端审计：6 个业务路由、6 个页面，无成绩管理页；API 封装 `src/api/*` 统一 Axios
- [x] 后端审计：70 个主代码类，无 grade/score/statistics/export 包；无教师侧读取 `exam_record` 的接口
- [x] 数据库审计：9 张表；`exam_record` 已有 `total_score/correct_count/wrong_count/unanswered_count/question_count`；`answer_record` 有逐题得分
- [x] 技术栈审计：Vue 3.5.47 / Vite 8.4.2 / ECharts 6.1.0（零引用）；无 Excel/下载依赖；后端无 POI/EasyExcel
- [x] 四模块可行性：D3-A 可直接复用阅卷结果；D3-B 需统计接口；D3-C 走 CSV 即可；D3-D 需独立 DTO
- [x] 文档：`DAY_3_0_PROJECT_AUDIT.md`、`DAY_3_0_DATABASE_AUDIT.md`、`DAY_3_0_TECH_STACK_AUDIT.md`、`DAY_3_0_MODULE_FEASIBILITY.md`、`DAY_3_IMPLEMENTATION_PLAN.md`
- [x] Git 提交：`462c109`（仅 5 份文档；提交后工作区干净）

### Day 3-A 教师成绩管理（2026-12-12 15:20–15:45）

状态：**PASS**

- [x] 后端新增 `com.easyexam.grade`：`GradeController`（2 接口）、`GradeService`（311 行）、5 个 DTO
- [x] `GET /api/exams/{examId}/records`：分页、姓名/状态/分数筛选、成绩/时间排序
- [x] `GET /api/exams/{examId}/records/{recordId}`：逐题明细 + 标准答案 + 解析，逐题按快照顺序
- [x] 归属校验：`exam.publisher_id == SecurityUtils.currentUserId()`，否则 404；不接受前端 `publisherId`
- [x] 未交卷记录：`IN_PROGRESS` 详情 `isCorrect=null`、`score=null`，不误报 0 分
- [x] 前端：`/grades` 路由、顶部导航“成绩管理”、考试管理页“成绩”入口、`GradesView.vue`（456 行）
- [x] DTO 隔离：列表无答案字段；教师详情允许答案；`ExamStatistics`/`ScoreBucket` 为 D3-B 预留（无接口）
- [x] 数据库零变更；未改自动阅卷、未改 Day 2 学生流程、未装新依赖
- [x] HTTP 验收：`scripts/verify-day3a.ps1` 46/46 PASS（`docs/evidence/day3a-http.json`）
- [x] Day 2 回归：30/30 PASS（另存 `docs/evidence/day3a-day2-regression.json`，未覆盖原证据）
- [x] 单元测试：27/27 PASS；后端编译、前端构建均通过
- [x] 页面截图：成绩列表、详情、考试页入口、空状态、错误状态共 5 张（`docs/evidence/day3a-*.png`）
- [x] 数据库一致性：题数/总分/答对数三项校验异常 0
- [x] 文档：`DAY_3_A_IMPLEMENTATION_REPORT.md`、`DAY_3_A_API_AND_DTO_REPORT.md`、`DAY_3_A_SECURITY_TEST_REPORT.md`、`DAY_3_A_RUNTIME_ACCEPTANCE_REPORT.md`
- [x] 代码提交：`914cba5`
- [x] 文档与进度提交：见本文件所在收尾提交（`git log` 最新一条）
- [ ] D3-B ECharts 统计、D3-C CSV 导出、D3-D 学生历史答题详情：按任务书停止，未开工

### Day 3-B 教师成绩统计（2026-12-12 15:50–16:10）

状态：**PASS（含 1 项既有时间精度风险）**

- [x] 后端新增 `GradeStatisticsCalculator`（215 行纯计算器）与 `QuestionStatistics` DTO
- [x] `GET /api/exams/{examId}/statistics`：概览、分布、逐题正确率，统一 `ExamStatistics`
- [x] 归属校验复用 D3-A：JWT 教师 + `exam.publisher_id`，其他教师/不存在考试均 404
- [x] 查询策略：考试 1 次、成绩记录 1 次、答题记录 1 次批量查询，无 N+1，不重新阅卷
- [x] 统计口径：参考=全部记录；已交卷=SUBMITTED/TIMEOUT；有效成绩才参与平均/最高/最低/比率
- [x] 及格线=试卷总分×60%，优秀线=×85%；分母 0 返回 null，不伪造 0%
- [x] 分布按实际总分折百分比：0-59/60-69/70-79/80-89/90-100，边界用整数乘法比较
- [x] 题目正确率：按快照顺序、题号从 1 开始、未答不计入分母、多选沿用阅卷 is_correct
- [x] 不返回标准答案、解析、题干、选项、学生答案、快照原文
- [x] 前端 `GradeStatisticsPanel.vue`（465 行）：8 张概览卡片 + 2 张 ECharts 柱状图
- [x] ECharts 6.1.0 按需引入，无新依赖；单实例 setOption、ResizeObserver、卸载 dispose、请求序号防竞态
- [x] 成绩页考试选择移至统计区顶部，切换考试统计与列表同步刷新；统计失败不影响列表
- [x] 空考试、进行中考试、接口错误、loading、重试、响应式均有真实页面状态
- [x] 统计 HTTP：`scripts/verify-day3b.ps1` 57/57 PASS（`docs/evidence/day3b-http.json`）
- [x] UI/图表：`scripts/capture-day3b.js` 28/28 true（`docs/evidence/day3b-ui.json`）
- [x] 单测：32/32 PASS（新增 5 项统计口径测试）
- [x] Day 3-A 回归：46/46 PASS（另存 `day3b-day3a-regression.json`）
- [x] Day 2 回归：复跑 30/30 PASS（`day3b-day2-regression.json`）
- [x] 数据库核对：记录数/已交卷/平均/最高/最低/第 3 题人数与接口一致
- [x] 真实截图：正常、进行中、空考试、统计错误共 4 张
- [x] 文档：`DAY_3_B_IMPLEMENTATION_REPORT.md`、`DAY_3_B_STATISTICS_API_DTO.md`、`DAY_3_B_STATISTICS_TEST_REPORT.md`、`DAY_3_B_RUNTIME_ACCEPTANCE_REPORT.md`
- [x] 代码/证据提交：`057def6`
- [x] 文档与进度提交：见本文件所在收尾提交（`git log` 最新一条）
- [x] 既有风险已关闭：Day 3-F 在 `StudentExamService.gradeAndSubmit()` 写库前截断到秒（`8b2c92d`），真实 HTTP/MySQL 首次、重复、超时、并发均保持同一 `submitTime` 和成绩；Day 2 最终 30/30
- [x] D3-C CSV 导出、D3-D 学生历史答题详情：后续阶段均已完成，见对应章节

### Day 3-C 教师成绩 CSV 导出（2026-12-12 16:15–17:10）

状态：**PASS（D3-C 功能 43/43 + UI 21/21；Day 2 回归 29/30 为既有时间精度风险）**

- [x] 后端新增 `GradeCsvExportService`：归属校验、复用 `buildRecordQuery`、500 条分批、`searchCount=false`
- [x] 后端新增 `GradeCsvWriter`：UTF-8 BOM、固定表头、CRLF、RFC 4180、公式注入前缀、中文文件名清理
- [x] `GradeController` 新增 `GET /api/exams/{examId}/records/export`，不接收 page/size
- [x] `GradeService` 抽取 `buildRecordQuery`，列表与导出共用筛选/排序/参数校验；列表语义未变
- [x] 试卷总分优先 `exam_record.paper_snapshot`，空则回退 `exam.paper_snapshot`；按快照缓存，不重复解析
- [x] 导出不读 `answer_record`、不重新阅卷、不修改任何成绩；进行中成绩为空、超时状态正确
- [x] 前端 `exportExamRecords` + Axios Blob 响应/错误体解析 + 成绩页“导出 CSV”按钮
- [x] 真实浏览器下载中文文件名 CSV，成功 toast、失败提示、按钮 loading/恢复、筛选后仍可用
- [x] HTTP/文件：`scripts/verify-day3c.ps1` 43/43 PASS（`docs/evidence/day3c-http.json`）
- [x] UI/下载：`scripts/capture-day3c.js` 21 项断言全 true（`docs/evidence/day3c-ui.json`）
- [x] 真实下载：243 bytes、BOM、表头、李同学 100、中文文件名；固定副本 `day3c-ui-download.csv`
- [x] 单测：36/36 PASS（新增 4 项 CSV 写出器测试）；后端编译、前端构建 PASS
- [x] Day 3-A 回归：46/46 PASS（`day3c-day3a-regression.json`）
- [x] Day 3-B 回归：57/57 PASS（`day3c-day3b-regression.json`）
- [x] Day 2 回归：两次均 29/30，失败项为重复交卷时间 +1 秒；score=45 不变，未重复阅卷（`day3c-day2-regression-run1/run2.json`）
- [x] 数据库：D3-C 测试 exam 36/37、临时账号已清理；当前总计 38 考试/41 记录/186 答题，含回归夹具
- [x] 截图：正常页、筛选页、错误页共 3 张（`docs/evidence/day3c-export-*.png`）
- [x] 文档：`DAY_3_C_IMPLEMENTATION_REPORT.md`、`DAY_3_C_CSV_FORMAT_SPEC.md`、`DAY_3_C_SECURITY_TEST_REPORT.md`、`DAY_3_C_RUNTIME_ACCEPTANCE_REPORT.md`
- [x] 代码、测试、脚本、证据提交：`6b525e3`
- [x] 文档与进度提交：见本文件所在收尾提交（`git log` 最新一条）
- [ ] 既有风险：Day 2 回归 29/30，根因是首次交卷 `LocalDateTime` 纳秒被 JSON 截断、MySQL `DATETIME(0)` 四舍五入到下一秒；按 D3-C 边界未改学生核心流程，需后续单独决策
- [ ] D3-D 学生历史答题详情：未获授权，未开工

### Day 3-D 学生历史答题详情（2026-12-12 17:20–18:55）

状态：**PASS（D3-D 功能 98/98 HTTP + 小程序 phase DONE；Day 2 回归 29/30 为既有时间精度风险）**

- [x] 前置审计：`docs/DAY_3_D_PRE_IMPLEMENTATION_AUDIT.md`，确认现有快照和答题记录已足够，无需 DDL
- [x] 新增 `GET /api/student/exam-records/{recordId}/review`，仅 `STUDENT`，沿用现有路径命名
- [x] 新增 `StudentReviewDetail`、`StudentReviewQuestion` 专用 DTO，不返回 Entity/快照原文
- [x] 归属校验：JWT 当前学生 + `id/student_id` 联合过滤；不存在和他人记录统一 404
- [x] 状态校验：`SUBMITTED`/`TIMEOUT_SUBMITTED` 且交卷时间、汇总字段完整才开放；否则 409
- [x] 按快照顺序组装题目；学生答案、判题、得分读 `answer_record`，不重新阅卷、不重新计算
- [x] 未作答：空答案、`isCorrect=null`、0 分、`UNANSWERED`，不伪造成答错
- [x] 小程序新增 `pages/review/review`，成绩页增加“查看答题详情”，`app.json` 注册，`api.js` 增加 `getReview`
- [x] 页面处理加载、失败、无权、未开放、正常、数据不完整；正确答案/我的答案双高亮 + 文字标签
- [x] 小程序静态检查：`node --check` 4 个 JS、`app.json` 8 页、`check-miniprogram.js` PASS
- [x] 后端单测：42/42 PASS；本阶段新增 6 个（5 个 review service + 1 个 DTO 安全测试）
- [x] 真实 HTTP：98/98 PASS（`docs/evidence/day3d-http.json`）
- [x] 泄漏扫描：大厅、详情、开始、恢复、保存、交卷前、交卷、历史、未开放成绩、未开放 review 共 10 个场景 0 命中
- [x] 真实小程序：phase DONE，10 步，7 张截图（`docs/evidence/day3d-ui.json`）
- [x] 小程序实测 record 27：60/100，Q1/Q2/Q4 正确，Q3 多选错误，Q5 未作答，解析非空
- [x] 越权页面：record 26 显示“无权访问该考试记录，或记录不存在”（`day3d-review-denied.png`）
- [x] D3-C 页面下载回归：21/21 true（`day3d-day3c-ui-regression.json`）
- [x] D3-C HTTP/文件回归：43/43 PASS（`day3d-day3c-regression.json`）
- [x] D3-B 回归：57/57 PASS（`day3d-day3b-regression.json`）
- [x] D3-A 回归：46/46 PASS（`day3d-day3a-regression.json`）
- [x] Day 2 回归：29/30，失败项为重复交卷时间 +1 秒；score=45 不变（`day3d-day2-regression.json`）
- [x] 数据库：D3-D 测试 exam 54、记录 92–96、临时账号 prefix `d3d184537` 已清理；回归后总量 44 考试/48 记录/220 答题/3 用户
- [x] 数据库结构零变更；未引入新依赖；未改自动阅卷、计时、超时、D3-A/B/C 语义
- [x] 文档：`DAY_3_D_IMPLEMENTATION_REPORT.md`、`DAY_3_D_SECURITY_TEST_REPORT.md`、`DAY_3_D_RUNTIME_ACCEPTANCE_REPORT.md`
- [x] API 契约：第 6/10.8 节加入 review 例外，新增第 15 节
- [x] 代码、测试、脚本、证据提交：`c5dc4fd`
- [x] 文档与进度提交：见本文件所在收尾提交（`git log` 最新一条）
- [ ] 既有风险：Day 2 回归 29/30，根因是首次交卷 `LocalDateTime` 纳秒被 JSON 截断、MySQL `DATETIME(0)` 四舍五入到下一秒；未改学生核心流程
- [ ] D3-D 页面未单独截图“成绩尚未开放”409 分支；该分支由真实 HTTP 覆盖，页面错误处理已实现

### Day 3-F 最终修复、全量回归与交付收口（2026-12-12 18:55–20:10）

状态：**PASS（Day 2 30/30；D3-A 46/46、D3-B 57/57、D3-C 43/43 + 页面 21/21、D3-D 98/98；后端单测 44/44；幂等 18/18；CSV 19/19；安全 22/22；数据库 12/12）**

- [x] 前置审计：`docs/DAY_3_F_PRE_AUDIT.md`，确认起始 HEAD `20b3b03`、代码基线 `c5dc4fd`、工作区 clean；审计前未改代码
- [x] 根因定位：`submit_time` 先写带纳秒的 `LocalDateTime`，再经 Jackson 秒级序列化和 MySQL `DATETIME(0)` 四舍五入，首次响应与重复提交读取可能差 1 秒
- [x] 修复：`StudentExamService.gradeAndSubmit()` 写库前 `truncatedTo(ChronoUnit.SECONDS)`，覆盖手动/超时/成绩/历史自动交卷；重复提交分支不阅卷、不改时间
- [x] 单测：新增 `StudentExamTimeoutTest.B7` 纳秒时钟用例；后端 44/44 PASS（10 套件）
- [x] 真实 HTTP/MySQL 幂等：`scripts/verify-day3f-idempotency.ps1` 18/18 PASS；首次、立即、间隔 2 秒、连续多次、超时、5 路并发均为同一 `submitTime` 和 45 分；答题记录不增加（`day3f-idempotency.json`）
- [x] Day 2 最终回归：30/30 PASS（`day3f-final-day2.json`）
- [x] D3-A 46/46、D3-B 57/57、D3-C 43/43、D3-C 页面 21/21、D3-D 98/98 全部 PASS；D3-D 小程序 phase DONE、10 步、7 截图
- [x] CSV 修复：`GradeCsvWriter.text()` 对 `stripLeading()` 后首字符检测公式前缀，并支持前导换行；7 类危险输入全部转义，可信数字不误转义
- [x] CSV 真实导出：505 行、59,173 bytes、UTF-8 BOM、无重复/遗漏；`scripts/verify-day3f-csv.ps1` 19/19 PASS（`day3f-csv.json`、`day3f-csv-export.csv`）
- [x] 安全复核：22/22 PASS；学生/教师越权、进行中/未阅卷泄漏、敏感字段扫描全部通过（`day3f-security.json`）
- [x] 409 页面：真实 HTTP 409 + 小程序页面“成绩尚未开放，暂不能查看答题详情”+ 截图（`day3f-ui-409.json`、`day3f-review-409.png`）；夹具已清理
- [x] 数据库一致性：12/12 PASS；基线 exam 44、exam_record 48、answer_record 220、sys_user 3；孤立/重复/快照/归属/汇总均无异常（`day3f-db.json`）
- [x] 前端生产构建 PASS，主 chunk 1,665.10 kB（gzip 543.89 kB），Vite >500 kB 警告记录为非阻塞 P2
- [x] 文档：`DAY_3_F_IDEMPOTENCY_FIX_REPORT.md`、`DAY_3_F_FULL_REGRESSION_REPORT.md`、`DAY_3_F_SECURITY_ACCEPTANCE_REPORT.md`、`DAY_3_F_RUNTIME_ACCEPTANCE_REPORT.md`、`DAY_3_FINAL_ACCEPTANCE_REPORT.md`、`KNOWN_ISSUES.md`、`TEST_GUIDE.md`
- [x] 代码提交：`8b2c92d`（交卷时间）、`7569246`（CSV 公式注入）、`c8ca9f5`（D3-F 验收脚本）
- [x] 文档提交：`a232e34`（D3-F 报告、API 契约、进度和证据）
- [x] 临时服务停止：8080 后端、5173 前端已释放；MySQL 3306 保留
- [ ] 非阻塞：前端 chunk 未拆包；本地演示未配置公网 HTTPS/微信正式域名；考试公告等 P1 增强未在 D3-F 展开

### V1.1 A2-PRE-2 教师人工阅卷与成绩发布后端（2026-12-16）

状态：**PASS（申请负责人验收；等待验收，不进入 A2-4、不开发教师阅卷 UI）**

- [x] 分支 `feature/v1.1-a2-student-exam`，开工基线 `07d53ee5461faee6854b06fed73c390e78239f51`（A2-3 PASS，工作区 clean）
- [x] 执行前审计：`docs/v1.1/a2-pre-2/A2_PRE_2_PRE_IMPLEMENTATION_AUDIT.md`；确认 05/06 已有阅卷/发布/附件字段，唯一缺口为评分审计表
- [x] 新增 07 迁移 `database/07_v11_manual_grading_audit.sql` + `07_v11_rollback.sql`；不改 01–06、不重写历史记录；备份在 `D:\EasyExamBackups\`
- [x] 实现教师阅卷概览、记录列表筛选、快照阅卷详情、SHORT/MEDIA/CODE 评分/修改/评语校验、评分审计、状态机、全量成绩重算、单份/批量发布、独立 MEDIA 附件授权
- [x] 真实 HTTP 测试驱动修复：未评分人工题详情不再显示 0 分；评分/发布改用 `exam_record` 行锁 + `READ_COMMITTED` 防止并发覆盖与旧快照
- [x] 单元测试：`mvn test` **235 tests / 0 failures / 0 errors**（既有 200 + 新增 35；日志 `docs/evidence/v11-a2-pre-2/mvn-test.log`）
- [x] 真实 HTTP：`node scripts/verify-v11-a2-pre-2-http.js` **79/79 PASS**（最终考试 299/300、记录 700–704；证据 `docs/evidence/v11-a2-pre-2/http-a2-pre-2.json`）
- [x] 权限/隔离：未登录 401、学生 403、其他教师 404、未绑定/临时/已删除附件 404、通用文件接口保持本人策略、发布前后学生 result/history/review 脱敏与开放正确
- [x] 并发：并发重复评分仅 1 条审计；并发不同题评分无覆盖；并发发布幂等且 releasedAt 一致
- [x] 数据库一致性：客观分未变、主观分/总分/答案得分之和一致、状态与答案记录一致、审计 13 条（最终运行）、旧记录逐字段未变（`db-consistency-check.txt`）
- [x] 迁移回滚：回滚表消失且业务表 85/425 不变 → 重放 07 两次幂等 → 恢复审计 46 条 → 最终 HTTP 重跑新增 13 条（当前审计 59 条；`migration-rollback-test.log`）
- [x] 提交：`1fd45cb` 主代码+迁移；`d0f851a` 测试+真实 HTTP 脚本；验收文档/证据/进度为收尾提交（`git log -1`）
- [ ] 非阻塞遗留：教师阅卷 UI 不在本阶段范围；未引入发布后改分/REOPENED；A2-PRE-1 独立隔离库脚本未另起后端复跑，由全量单测+最终 HTTP 覆盖

### V1.1 A2-5 答题卡与考试恢复能力完善（2026-12-16）

状态：**PASS（申请负责人验收；等待验收，不进入后续阶段）**

- [x] 分支 `feature/v1.1-a2-student-exam`，开工基线 `a0c6d35079abd42d294649d95e306b370af699ed`（A2-4 PASS，工作区 clean）
- [x] 基线审计：`docs/v1.1/a2-5/A2_5_PRE_AUDIT.md`；确认 A2-5 不新增接口/表/迁移，唯一必要后端变更为超时自动交卷 409 事务提交修复
- [x] 新增 `utils/answer-session.js`（版本化会话缓存、活跃记录指针、同设备页面写入租约、损坏/版本/归属探测）并接入登出清理
- [x] `utils/answer-model.js`：七题型答题卡保存状态（含部分作答/已作答未保存/待完善/保存失败）、本地标记、仅保留服务端 bound 附件的 MEDIA 归一化、服务端答案指纹与恢复补丁
- [x] `utils/answer-saver.js`：保留防抖/串行/版本保护；新增 `canSend`、在途回调、响应缺失回显保护、`retryPending()`；旧响应不覆盖新答案
- [x] `pages/answer/*`：服务端优先恢复、草稿基线校验、答题卡 8 图例/跳题/标记、服务端时钟倒计时（本地回拨不延长）、超时自动交卷幂等、403/404/409/401/网络异常受控处理、MEDIA 恢复
- [x] `pages/home/*`：`onShow` 校验活跃记录并展示「继续未结束的考试」恢复卡片（小程序重启入口），已交卷/失效记录自动清理本地上下文
- [x] 后端最小修复：新增 `ExamTimeoutSubmittedException`，`StudentExamService.start/paper/saveAnswers` 使用 `@Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)`，超时 409 当次即持久化 `TIMEOUT_SUBMITTED`；新增 `timeoutAutoSubmitUsesNoRollbackException` 单测
- [x] 前端自动化：`node scripts/verify-v11-a2-5.js` **26/26 PASS**（证据 `docs/evidence/v11-a2-5/automated-results.json`）
- [x] 官方编译器：`docs/evidence/v11-a2-5/official-compiler-check.json`（wcc 18/18、wcsc 19/19 PASS）
- [x] Maven 后端全量：**236 tests / 0 failure / 0 error / 0 skipped**（31 suites；`docs/evidence/v11-a2-5/mvn-test-summary.json`、`mvn-test.log`）
- [x] 真实 HTTP：`node scripts/verify-v11-a2-5-http.js` **63/63 PASS**（真实后端 8080 + MySQL + JWT；含重复 start 幂等、覆盖保存恢复、非法答案 400 不污染、超时 409 立即持久化且重复获取不重复交卷；`http-a2-5.json`、`a2-5-seed.sql`）
- [x] 回归：A2-PRE-1 12/12（隔离库 + 8081 隔离后端）、A2-PRE-2 79/79、A2-3 HTTP 59/59、A2-4 前端 49/49、A2-4 HTTP 62/62 全部 PASS；旧 A2-3 前端脚本 23/36（13 项为已被 A2-5 新状态契约取代的旧断言，失败证据保留在 `regression-a2-3/`，不改写为 PASS）
- [x] 真实 UI 主流程（390×844）：`node scripts/verify-v11-a2-5-ui.js` **20/20 PASS**，9 张截图，0 layoutIssues；覆盖恢复、标记、改答案保存、答题卡跳题、MEDIA 恢复、重启首页恢复卡片、继续答题、超时自动交卷（recordId 762 约 13 秒后 `TIMEOUT_SUBMITTED` 且数据库一致；`ui/ui-a2-5.json`）
- [x] 四档真实尺寸：375×667、430×932、768×1024 各 **6/6 PASS**，各 2 张截图，0 布局问题（`ui/ui-size-*.json`）；430/768 经 DevTools 原生「机型」菜单实际选中，脚本首先校验运行时 `mp.systemInfo()`；390×844 由主流程覆盖
- [x] 证据安全扫描：`docs/evidence/v11-a2-5/` 无 `eyJhbGci` JWT 明文、无密码变量/明文；临时回归脚本 `scripts/_a25_*.js` 已清理
- [x] Git 按功能拆分提交：后端修复 `5176253`、小程序实现 `11b1695`、验证脚本 `53cc1f7`、验收证据 `aa274ee`、文档与进度（见 `git log`）

### V1.1 A3-0 全项目集成审计与发布准备（2026-12-17）

状态：**PASS（仅审计范围完成；产品当前不可直接公网部署；等待负责人验收，不进入 A3-1）**

- [x] 基线核实：分支 `feature/v1.1-a2-student-exam`，HEAD `a5e02ea0bbe768f442d6b59e3a71bafc10b738f2`（与 A2-5 短 SHA `a5e02ea` 一致），工作区 clean，无未完成 merge/rebase
- [x] 只读审计范围：后端（48 端点）、Vue 教师端（7 视图）、微信小程序（16 注册页 / 26 规划页）、七题型闭环、CloudBase/存储方案、公网部署配置、数据库/安全/稳定性、测试覆盖、答辩演示能力
- [x] 本阶段复跑验证：`mvn -q test` 31 suites / 236 tests / 0 fail / 0 error；`npm test` 3 files / 53 passed；`npm run build` 成功（主 JS 1,737.13 kB / gzip 563.31 kB，>500 kB 警告）；`node scripts/check-miniprogram.js` PASS
- [x] 只读数据库快照：12 表；`exam=160`、`exam_record=150`、`answer_record=786`、有效 `question=182`（七题型齐全）、`file_object=121`、`answer_attachment=57`、`grading_audit=103`；关键一致性异常 0
- [x] 未鉴权端点探测：`/api/health` 200；`/api/health/db` 200（DB 元信息）；`/v3/api-docs` 200；`/swagger-ui/index.html` 200；`/api/student/exams` 401
- [x] 关键结论：教师人工阅卷/发布 UI 12 项能力全部缺失（仅后端 API）；CloudBase 仅契约桩/`UnavailableCloudStorageClient`，未接通；小程序 `apiBaseUrl` 写死 `http://127.0.0.1:8080` + `urlCheck:false`；无生产 profile/HTTPS/CORS 生产来源；七题型仅 4 自动题型闭环，SHORT/MEDIA/CODE 在教师 UI 断点
- [x] 问题登记：共 22 项（P0=2、P1=7、P2=8、P3=5），见 `docs/v1.1/a3-0/RELEASE_GAP_LIST.md`
- [x] 交付：`docs/v1.1/a3-0/` 14 份文档 + `docs/evidence/v11-a3-0/` 3 个脱敏 JSON；未修改任何业务代码、迁移、页面、配置或数据库；未自动进入 A3-1
- [x] 推荐下一阶段：**A3-1 教师人工阅卷与成绩发布 UI（含教师端 V1.1 七题型集成）**，随后 A3-2（推荐 COS 生产存储）→ A3-3（生产配置/HTTPS/部署/备份）→ A3-4（全链路、真机与答辩准备）

### V1.1 A3-1 教师人工阅卷与成绩发布 UI（2026-12-17）

状态：**PASS（申请负责人验收；等待验收，不进入 A3-2）**

- [x] 分支 `feature/v1.1-a2-student-exam`，开工基线 `1e50a32d115167b6861fa2c984c61d0bbdadcb62`（A3-0 PASS，工作区 clean）
- [x] API 复核：`docs/v1.1/a3-1/API_REUSE_AND_GAP_REPORT.md`；现有后端覆盖全部核心能力，GAP-01～GAP-10 均由前端显式映射或记录，无真实 API 缺口需改后端
- [x] 新增前端 API 封装：`listGradingExams`、`gradeAnswer`、`releaseExamRecord`、`releaseExamResults`、`getGradingAttachment`（复用既有 axios http 与教师 Token）
- [x] 新增 `domain/grading.js`：7 类工作台状态映射、汇总、空值/过程分遮蔽、READY/PUBLISHED 判定、评分校验、七题型答案/配置解析、筛选参数映射
- [x] `/grading` 阅卷工作台：`GET /api/grading/exams` 真实数据、5 张汇总卡片、考试行/计数/状态、关键词/课程/状态/截止日期筛选、客户端分页、加载/空/错误重试
- [x] `/grading/exams/:examId/records` 学生答卷管理：服务端分页+关键字+阅卷/发布状态筛选、空值语义、READY 勾选限制、单份发布确认与刷新、逐份批量结果明细
- [x] `/grading/exams/:examId/publish` 发布中心：单份/勾选 READY/整场批量三入口；整场调用 `POST /api/exams/{examId}/release-results` 并展示 released/already/skipped 明细与完全幂等
- [x] `/grading/records/:recordId` 逐题阅卷：三栏→≤1180 两栏→≤760 单栏；七题型导航；自动题型只读；SHORT/MEDIA/CODE 评分/评语；MEDIA 授权附件 Blob 预览/播放/下载；CODE 安全文本与复制；保存防重、失败保留输入、READY 仅由后端确认、PUBLISHED 锁定
- [x] 教师端联动：顶部导航“人工阅卷”；`GradesView` 增加阅卷/发布列与筛选、未发布总分空值、详情七题型只读明细/评分评语、阅卷入口；`GradeStatisticsPanel` 明示统计口径；`PaperView` 等统一七题型标签
- [x] 前端自动化：`npm run test` **10 files / 86 tests PASS**（新增 7 文件 33 tests；`docs/evidence/v11-a3-1/frontend-test.log`）
- [x] 前端构建：`npm run build` PASS，2295 modules，3.09 s；主 JS 1,804.82 kB（gzip 580.53 kB），仅 >500 kB 提示（`frontend-build.log`）
- [x] 后端全量回归：`mvn test` **236 tests / 0 failures / 0 errors / 0 skipped**，BUILD SUCCESS（`maven-test.log`）；后端代码零改动
- [x] 真实 HTTP + MySQL：`node scripts/verify-v11-a3-1-http.js` **38/38 PASS**（考试 #614/试卷 #468/记录 #770–#772；覆盖 401/403/跨教师 404、附件授权、7 类评分校验、评分/修改/幂等、READY 隔离、单份/整场批量幂等、发布后 409、学生可见性、统计/CSV、旧记录与 V1 基线不变；`http-a3-1.json`、`a3-1-seed.sql`）
- [x] 真实浏览器：`node scripts/prepare-v11-a3-1-ui-fixture.js` + `node scripts/verify-v11-a3-1-ui.js` **36/36 PASS**，16 张截图、2 个真实下载、剪贴板一致、0 consoleErrors、0 requestErrors；考试 #834 记录 #803/#804/#805 覆盖七题型真实登录→阅卷→MEDIA 预览下载→CODE 转义复制→单份/勾选/整场发布→锁定→成绩/统计/详情/CSV→刷新持久化→四档视口无溢出→数据库终态（`browser-a3-1.json`、`ui-fixtures.json`、`screenshots/`、`ui-downloads/`）
- [x] 证据补充：`docs/evidence/v11-a3-1/STATE_COMPARISON.md`（发布前后状态对比）、`SANITIZED_SCORING_RECORDS.md`（脱敏评分与发布记录）；证据无 JWT/明文密码/真实个人隐私
- [x] 文档：`docs/v1.1/a3-1/` 9 份（实施计划、API 复用与差距、工作台/答卷列表/逐题阅卷/发布中心设计、测试报告、浏览器验收报告、最终验收报告）
- [x] Git 按功能拆分：`f464e12`（生产代码）、`898350f`（前端测试）、`1f37124`（验收脚本与脱敏证据）、`a071457`（补跟踪测试/构建日志）；文档与进度为收尾提交
- [x] 服务清理：Vite 5173、Chrome CDP 9222、后端 8080 已释放；MySQL 3306 保留运行；工作区 clean（最终 HEAD 见 `git log -1`）
- [x] 非阻断遗留：前端 chunk 未拆包；GAP-01/03/04/05/06/07/08/09/10 的后端能力增强建议已登记在最终验收报告；A3-1 仅验证本地 headless Chrome，不含真机
- [ ] A3-2（COS 生产对象存储适配）：按停止条件未开工，等待负责人验收与下一阶段指令

### 增量任务：腾讯云 Docker 公网部署（2026-12-17）

状态：**PASS（公网可访问；无域名，仅 HTTP + IP；小程序仅开发者工具联调）**

- [x] 服务器：腾讯云 OpenCloudOS 9.6 x86_64、4 核 / 3.6 GiB 内存 / 40 GB 磁盘；公网 `134.175.132.41`，内网 `10.1.0.9`
- [x] 安装 Docker CE 29.7.2（EPOL，`systemctl enable --now docker`）、Docker Compose 5.4.0；配置镜像加速 `https://mirror.ccs.tencentyun.com` 与全局日志轮转 10 MiB × 3
- [x] 部署目录 `/opt/easyexam`：`mysql:8.0`（8.0.46）+ 自建 `easyexam-server:local`（eclipse-temurin:17-jre-jammy + 预构建 JAR）+ `nginx:1.27-alpine`；仅 Nginx 映射 80，后端 8080 / MySQL 3306 仅在 Docker 内部网络
- [x] 资源控制：web 64 MiB / server 512 MiB（`-Xms96m -Xmx256m -XX:+UseSerialGC`、Tomcat 最大线程 32）/ mysql 640 MiB（buffer pool 96M、performance_schema=OFF、max_connections=40、skip-log-bin）；实测三容器约 360 MiB，整机可用约 2.6 GiB、磁盘可用 35 GB
- [x] 数据库：官方镜像初始化自动按序执行 `01`～`07` 迁移脚本，创建 12 张表并写入演示数据（users 3、subjects 1、questions 5、papers 1、exams 1）；`easyexam_dev` 仅拥有 `easyexam.*` 权限；应用密钥在服务器 `/opt/easyexam/.env`（600），未入库
- [x] 公网真实验收：`GET /`、`/login` 200；`/api/health` 200（UP，0.3.0-day2）；`/api/health/db` 200（MySQL 8.0.46，easyexam_dev@%）；教师 `teacher01` 登录成功（subjects 1/questions 5/papers 1/exams 1）；学生 `student01` 登录成功（visible exams 1）；静态资源 gzip + immutable 缓存；公网端口 22/80 开放、443/8080/3306 过滤
- [x] 容错：重启 `server`、重建 `server`、重启 `mysql` 后容器均恢复 healthy，Nginx `/api/health` 与 `/api/health/db` 自动恢复 200
- [x] 小程序：`easyexam-miniprogram/app.js` 的 `apiBaseUrl` 改为 `http://134.175.132.41`；`urlCheck=false`；`node scripts/check-miniprogram.js` PASS（32 JS / 22 JSON / 18 WXML / 19 WXSS，16 页面）；按约定仅用于开发者工具联调，真机/体验版/上线需备案域名 + HTTPS
- [x] 部署文件归档：`deploy/compose.yaml`、`deploy/backend/Dockerfile`、`deploy/backend/healthcheck.sh`、`deploy/nginx/default.conf`、`deploy/.env.example`；说明 `docs/DEPLOY_TENCENT_CLOUD.md`；证据 `docs/evidence/deploy/public-verification.json`
- [ ] 域名 + HTTPS + 小程序合法域名：等后续准备域名并完成 ICP 备案后实施
- [ ] A3-2（COS 生产对象存储适配）：按停止条件未开工，等待负责人验收与下一阶段指令

### 增量任务：教师端工作台整改与公网演示数据（2026-12-17）

状态：**PASS（公网已部署并验证；教师端核心闭环可演示/内测，正式上线仍需域名 HTTPS、对象存储、安全加固等）**

- [x] 分支 `feature/teacher-workbench`（基线 `e5bcc76`，未进入 A3-2）
- [x] `DashboardView.vue` 重写为真实教学工作台：6 张业务指标卡、最近 5 场考试、阅卷待办（待阅卷/阅卷中/待发布）、6 个快捷入口、服务状态与刷新/重试；移除 Stage 0 / localhost / 本地开发文案
- [x] `LoginView.vue` 移除本地脚本提示与本地开发页脚，改为正式教师端文案
- [x] 新增 `DashboardView.spec.js`：覆盖指标、最近考试、阅卷待办、部分失败、核心全失败 3 组用例
- [x] 前端验证：`npm run test` **11 files / 89 tests PASS**；`npm run build` PASS（2296 modules，主 JS 1,811.83 kB / gzip 582.55 kB）
- [x] 新增演示数据生成器 `scripts/generate-teacher-demo-seed.mjs` 与 `database/08_teacher_demo_seed.sql`；新增 6 学生、4 课程、30 题、5 试卷、6 考试（1 草稿 + 5 已发布）、33 条考试记录（已发布/待发布/待阅卷/阅卷中/纯客观自动发布）
- [x] 导入前已备份服务器数据库到 `/opt/easyexam/backups/easyexam_before_teacher_demo_20261217_191031.sql.gz`；导入后公网数据：users 9、subjects 5、questions 35、papers 6、exams 7、exam_records 34、answer_records 211、grading_audit 27；工作台待阅卷 5 人、阅卷中 2 人、待发布 1 人
- [x] 后端统计修复：`GradeStatisticsCalculator.isAnswered` 兼容 `answer_text` 与 `answer_json`（FILL blanks / MEDIA attachmentKeys），新增单元测试；`mvn test` **31 suites / 237 tests / 0 failures / 0 errors**；重新打包并重建 `easyexam-server` 容器，公网 healthy
- [x] 公网部署验证：`/`、`/login`、新 JS/CSS 均 200；`/api/health` UP（0.3.0-day2）；教师接口 5 课程 / 35 题 / 6 试卷 / 7 考试 / 5 场阅卷汇总；考试 #101 的 FILL 题已作答 6、答对 4
- [x] 服务器资源：三容器 healthy，合计约 328 MiB（mysql 126.6 / server 196.2 / web 5.15），整机可用约 2.6 GiB、磁盘剩余 35 GB
- [x] 文档：`docs/TEACHER_POLISH_REPORT.md`、`docs/evidence/teacher-polish/public-verification.json`
- [x] 结论说明：当前无 ADMIN 角色/管理员账号/用户管理页面，仅有 TEACHER 与 STUDENT 两种角色；如需管理员/用户管理应单独立项

### 增量修复：已关闭考试支持重新开放（2026-12-17）

状态：**PASS（公网已部署并验证，考试 #106 已恢复为已发布）**

- [x] 原因：考试状态机原设计为 `DRAFT → PUBLISHED → CLOSED`，`CLOSED` 为终态；前端“发布”按钮仅对 `DRAFT` 启用，后端 `ExamService.publish` 对 `CLOSED` 返回 409“已关闭的考试不能重新发布”
- [x] 后端：`POST /api/exams/{id}/publish` 对 `CLOSED` 考试在结束时间仍晚于当前服务端时间时重新开放为 `PUBLISHED`，保留原试卷快照、发布时间、答卷与成绩；已过结束时间返回 400“考试结束时间已过，不能重新开放，请新建考试”
- [x] 前端：`ExamView.vue` 对已关闭考试显示“重新开放”按钮并增加独立确认文案；对已发布考试禁用“发布”，避免误解
- [x] 测试：新增 `closedExamCanReopenBeforeEndTimeAndKeepsFrozenSnapshot`、`closedExamCannotReopenAfterEndTime`；后端 `mvn package` **PASS（全量测试，237+ 用例）**；前端 `npm run test` **11 files / 89 tests PASS**；`npm run build` PASS（主 JS `index-BUeQ74H5.js` 1,812.15 kB / gzip 582.67 kB）
- [x] 部署：新 JAR 备份旧版到 `/opt/easyexam/backups/easyexam-server-before-reopen.jar`，重建 `easyexam-server` 容器 healthy；上传新前端 `index.html`/JS/CSS
- [x] 公网复核：`POST /api/exams/106/publish` 返回 `status=PUBLISHED`，`publishedAt` 保持 `2026-12-14 19:10:50`；考试 #106 原有 5 条答卷记录（2 已发布 + 3 待阅卷/发布）不变；`/login` 引用新 `assets/index-BUeQ74H5.js` 且 200
- [x] 文档：同步 `docs/API_CONTRACT.md` 考试状态规则

### 增量整改：课程停用业务约束生效（2026-12-17）

状态：**PASS（后端全量测试、前端测试/构建、公网部署与真实接口验证通过）**

- [x] 背景：此前 `subject.status=0` 仅作为状态标记展示，题库、试卷、考试均未校验课程状态
- [x] 后端：停用课程下禁止新建/修改题目（含启停题目状态、移动课程）、新建/修改试卷、新建/修改草稿考试、发布草稿考试，统一返回 HTTP 409 与明确中文提示；原课程或目标课程任一停用均拒绝
- [x] 后端：不影响列表/详情/成绩统计等只读接口；已发布考试可继续运行、关闭；已关闭考试仍可在未过结束时间时重新开放；已发布/已关闭考试不受课程停用影响
- [x] 前端：`SubjectView.vue` 停用开关增加确认提示与页面说明；`QuestionForm.vue`、`PaperView.vue` 课程下拉将停用课程标注“（已停用）”并禁用选择；`ExamView.vue` 新建考试禁用停用课程下的试卷；`QuestionView.vue`/`PaperView.vue` 新建时默认选择启用课程
- [x] 测试：后端新增 3 个单测（`QuestionServiceTest`、`PaperServiceV11CompatibilityTest`、`ExamServiceSnapshotTest`）；`mvn package` PASS（31 suites / 242 tests / 0 failures / 0 errors）；前端 `npm run test` PASS（11 files / 89 tests）；`npm run build` PASS（主 JS `index-4kTQvnLZ.js` 1,812.95 kB / gzip 582.90 kB；CSS `index-CxkZNukl.css` 406.26 kB）
- [x] 部署：旧 JAR 备份 `/opt/easyexam/backups/easyexam-server-before-subject-guard.jar`；上传新 JAR（39,065,360 bytes）与新前端资源，重建 `easyexam-server` 容器 healthy
- [x] 公网真实验证：`/api/health` UP；`/login` 引用新 JS 且资源 200；教师登录成功；临时创建停用课程 #105 后，新建题目返回 409“课程已停用，不能在该课程下新建或修改题目”、新建试卷返回 409“课程已停用，不能在该课程下新建或修改试卷”；临时课程已删除，无残留可见测试数据；考试 #106 只读核验为 `CLOSED`、`hasSnapshot=true`，未改动
- [x] 文档：`docs/API_CONTRACT.md` 新增第 17 节课程停用业务约束；证据 `docs/evidence/teacher-polish/subject-guard-verification.json`
- [ ] 考试关闭后的编辑/删除：本次未改动；当前仅草稿考试可编辑，系统无删除考试接口（保留答卷与成绩）

### 增量整改：标准答案更正重算、人工阅卷导航过滤、考试复制草稿与安全删除（2026-12-17）

状态：**PASS（后端全量测试、前端测试/构建、公网部署与真实接口验收通过）**

- [x] 后端新增 `QuestionAnswerCorrectionService`、`PUT /api/questions/{id}/answer`：仅支持 `SINGLE` / `MULTIPLE` / `JUDGE`，只更新标准答案并同步 `exam.paper_snapshot` 与 `exam_record.paper_snapshot`，对已交卷/已发布记录重算自动题判分与全部成绩字段；保留原发布状态、人工评分与评语；进行中记录只更新快照不评分；课程停用 409、非本人 404、人工题/FILL 400
- [x] 后端 `ExamService` 新增 `POST /api/exams/{id}/copy`：任意状态复制为新 `DRAFT`，不复制快照/发布信息/答卷/成绩，标题追加“（副本）”；停用课程拒绝复制
- [x] 后端新增 `DELETE /api/exams/{id}`：拒绝 `PUBLISHED`（先关闭），仅允许无任何 `exam_record` 的 `DRAFT` / `CLOSED` 考试逻辑删除；有记录返回 409“该考试已有学生答卷或考试记录，不能删除”
- [x] 前端题库 `QuestionView`：客观题行新增“更正答案”按钮与弹窗（展示题干/选项/当前答案、单选/多选/判断输入、二次确认与影响说明），调用 `correctQuestionAnswer` 并展示影响考试/答卷/重算/变化数量；`api/questions.js` 新增封装
- [x] 前端人工阅卷 `GradingDetailView`：导航改为“人工阅卷导航”，仅展示 `SHORT` / `MEDIA` / `CODE`，保留原题号与人工题数量，默认选中首道人工题，全部自动题时显示空提示；自动题不再出现在导航
- [x] 前端考试管理 `ExamView`：新增“复制草稿”与“删除”按钮，已发布考试禁用删除并提示先关闭；`api/exams.js` 新增 `copyExam` 与 `deleteExam`
- [x] 测试：后端 `mvn package` **32 suites / 249 tests / 0 failures / 0 errors / 0 skipped PASS**（新增 `QuestionAnswerCorrectionServiceTest` 4 个测试与 `ExamServiceSnapshotTest` 3 个测试）；前端 `npm run test` **11 files / 91 tests PASS**；`npm run build` PASS（主 JS `index-xAL9tQLp.js` 1,819,653 bytes / gzip 584.44 kB；CSS `index-vEzgOOm7.css` 407,261 bytes）
- [x] 部署：上传新 JAR（39,080,312 bytes）与新前端资源到 `/opt/easyexam`，重建 `easyexam-server` 容器 healthy；公网 `/` 与 `/api/health/db` 200，新 JS/CSS 已生效；容器内存约 mysql 131.5 MiB / server 225.5 MiB / web 11.5 MiB
- [x] 公网真实验收（临时课程 106 / 题目 133 / 试卷 106 / 考试 107 / 记录 134）：学生答 B、初始标准答案 A → 交卷 0 分（wrong 1）；教师更正答案为 B 返回 `affectedExamCount=1, affectedRecordCount=1, regradedRecordCount=1, changedRecordCount=1`；教师详情与学生成绩均变为 totalScore 5、objectiveScore 5、correctCount 1、wrongCount 0，correctAnswer=B、isCorrect=true、score=5；关闭考试后删除返回 409“该考试已有学生答卷或考试记录，不能删除”；复制生成草稿 108（DRAFT，无快照，标题带“（副本）”）；删除草稿 108 返回 200，再查 404；验收临时数据已按精确 ID 清理，7 张表计数归零；学生详情响应不含标准答案
- [x] 文档：`docs/API_CONTRACT.md` 新增第 18 节；证据 `docs/evidence/teacher-polish/answer-correction-copy-delete-verification.json`
- [ ] 备注：`FILL` 填空题标准答案更正暂未支持（本次范围仅 `SINGLE` / `MULTIPLE` / `JUDGE`）；已发布/已关闭考试仍不可直接编辑，需复制为草稿后修改重新发布

### 增量整改：教师端题库字段开发说明清理（2026-12-17）

状态：**PASS（前端测试/构建、公网部署与健康检查通过）**

- [x] 清理范围：七种题型表单（`Single/Multiple/Judge/Fill/Short/Media/CodeQuestionForm.vue`）、`QuestionForm.vue`、`QuestionDetailDialog.vue`、`QuestionView.vue`、`domain/questionTypes.js` 与 `domain/questionForm.js` 校验提示
- [x] 去除 `answerConfig` / `version` / `V1.0` / `旧三题型` / `快照答案` / `后端字段 instruction` / `MediaKind` / 白名单 / 联调步骤 / 全局上限等开发说明；`AUTO`/`MANUAL` 与附件、编程语言原始枚举改为中文或友好名称；移除详情中的 `creatorId` 展示
- [x] 保留必要说明：按题型给出简短填写提示（选项数量、答案要求、评分细则、作答说明、附件限制、代码模板与示例规则等），以及中文阅卷方式（自动阅卷/人工阅卷）
- [x] 测试更新：`QuestionForm.spec.js`、`QuestionView.spec.js` 改为校验新文案，并新增“不包含开发说明”断言；`npm run test` **11 files / 91 tests PASS**
- [x] 构建与部署：`npm run build` PASS（主 JS `index-CSVextDt.js` 1,816,163 bytes；CSS `index-WyIAG896.css` 407,261 bytes）；旧前端备份至 `/opt/easyexam/backups/web-20261217-2045`，上传新资源并清理旧哈希文件
- [x] 公网复核：`/`、新 JS/CSS 均 200，`index.html` 已引用新资源，本地与服务器 SHA-256 一致；`/api/health` 与 `/api/health/db` 均 UP，服务器可用内存约 2.6 GiB、磁盘剩余 34 GB
- [x] 证据：`docs/evidence/teacher-polish/field-copy-cleanup-verification.json`
- [ ] 范围说明：本次清理题目表单/题库/题目详情；其他页面（成绩、阅卷、试卷、工作台）的页面级技术说明尚未改动，如需全站清理可继续安排

### 增量完善：小程序学生端体验与占位功能整改（2026-12-17）

状态：**PASS（静态检查与纯 Node 自动化通过；待负责人在微信开发者工具中预览/真机确认 UI）**

- [x] 登录页：移除默认 `student01` 账号与本地 `.env.local` 提示，改为“请使用教师发放的学生账号登录 / 忘记密码请联系任课教师”
- [x] 学习中心：移除“错题本 / 学习记录 / 功能建设中”假入口，改为历史考试成绩、考试日历、考试大厅、个人中心四个真实入口
- [x] 我的：移除“用户编号”和“功能建设中”，新增使用帮助、清除本地缓存（仅清答题草稿与临时缓存，不退出登录）、关于考易通；移除 `userView.userId` 展示
- [x] 消息中心：由空占位改为真实考试提醒与成绩通知，基于 `listExams(1,20)` 与 `history(1,10)` 聚合；支持进行中/可参加/即将开始排序、成绩已发布/待阅卷/待发布区分、部分失败内联重试、全失败错误态、下拉刷新与 401 静默处理；不伪造公告、不发送系统推送
- [x] 历史考试：重写为分页列表（每页 20 条），支持上拉加载更多、下拉刷新失败保留旧数据、加载更多失败重试、首屏错误态重试、去重与 401 处理
- [x] 答题页与全局可见文案：清理“服务端/后端/本地临时/幂等/同步服务器状态/HTTP 错误码”等开发措辞；填空提示改为“按题目规则判分，请认真填写”；保留“答案锁定、人工阅卷后公布成绩”等必要说明
- [x] 静态检查：`node scripts/check-miniprogram.js` PASS（32 JS / 22 JSON / 18 WXML / 19 WXSS，16 页面）
- [x] 新增专项自动化：`node scripts/verify-miniprogram-polish.js` **10/10 PASS**（消息聚合/部分失败/401、历史分页/异常/刷新、学习中心真实入口、我的帮助/清缓存/关于/退出、WXML 开发措辞扫描）；证据 `docs/evidence/miniprogram-polish/automated-results.json`
- [x] 回归：A2-5 自动化 `26/26 PASS`；A2-4 更新 2 处旧文案断言后 `49/49 PASS`（A2-1/A2-2/A2-3 历史脚本仍断言早期占位/旧文案，未纳入本次回归基线）；本次仅改小程序源码与测试脚本，不涉及后端与服务器部署
- [ ] 待办：微信开发者工具编译/真机 UI 确认；如需教师公告需另立后端接口与页面

### 增量整改：小程序首页/考试/学习中心模块去重（2026-12-23）

状态：**PASS（静态检查、专项自动化与 A2-4/A2-5 回归通过；待重新打包交付并在微信开发者工具中预览）**

- [x] 首页 `pages/home`：重做为个人待办概览（头像欢迎区、继续未结束考试、可参加/进行中/待公布成绩三项统计），仅保留“进入考试大厅”“查看成绩记录”两个主行动按钮；移除最近考试列表、考试概览列表入口、常用入口四宫格与个人中心快捷入口
- [x] 考试 `pages/hall`：定位为“发现与参加考试”，保留考试日历与刷新列表；移除“历史考试”入口及 `goHistory` 方法，避免与学习中心成绩记录重复
- [x] 学习中心 `pages/learning-center`：定位为“成绩记录与答题复盘”，只保留成绩记录分页列表、下拉刷新、加载更多、错误重试与详情跳转；移除常用入口卡片（历史考试成绩、考试日历、考试大厅、个人中心）及 `goHistory`/`goCalendar`/`goHall`/`goProfile` 方法
- [x] 职责边界：首页只做个人概览与主动作引导；考试 Tab 独占考试发现/分类/搜索/考试日历；学习 Tab 独占成绩记录与答题详情入口；消息与我的原有功能不变
- [x] 静态检查：`node scripts/check-miniprogram.js` PASS（32 JS / 22 JSON / 18 WXML / 19 WXSS，16 页面）
- [x] 专项验证：`node scripts/verify-miniprogram-polish.js` **13/13 PASS**（新增首页待办概览与入口、考试大厅独占日历、学习中心去重与无重复方法断言）；证据 `docs/evidence/miniprogram-polish/automated-results.json`
- [x] 回归：A2-4 `49/49 PASS`；A2-5 `26/26 PASS`；未改后端与服务器部署
- [x] 重新打包：更新 `easyexam-miniprogram.zip` 交付最新版小程序源码

## 下一步

教师端工作台整改、已关闭考试重新开放能力、公网演示数据与题库开发说明清理均已部署，等待负责人验收；小程序学生端体验完善与首页/考试/学习中心模块去重已通过静态与自动化验证。V1.1 A3-2（COS 生产对象存储适配）按停止条件未开工。当前无域名，公网入口为 `http://134.175.132.41/`；有域名后再升级 HTTPS 与小程序真机/合法域名配置。管理员/用户管理能力待负责人确认是否立项。
