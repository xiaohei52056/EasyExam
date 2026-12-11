# 考易通 EasyExam - 项目进度

## 当前阶段

**Day 2：学生端真实考试闭环**

状态：**Day 2 后端与小程序静态开发完成，真实小程序运行仍 BLOCKED，等待负责人验收**

Day 1 已完成（D1-A ~ D1-E 全部 PASS）。Stage 0 仍保持 **PARTIAL（小程序运行 BLOCKED，其余 PASS）**，不因 Day 1 / Day 2 推进改为 PASS。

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

- [ ] **微信小程序运行验证：BLOCKED**
  - 原因：微信开发者工具服务端口仍处于关闭状态，`cli islogin` 返回 `IDE service port disabled`。
  - 解除方式：打开微信开发者工具 → 登录 → 设置 → 安全设置 → 开启服务端口。
  - 解除后执行：打开 `easyexam-miniprogram`，确认页面显示后端/数据库状态。
- [ ] 小程序真实 AppID / 正式微信登录：按计划暂不要求，不阻塞开发。
- [ ] 小程序域名校验豁免：需在开发者工具中手动勾选，项目本身已设置 `urlCheck: false`。

## 已运行测试

| 测试 | 命令/方式 | 结果 |
|---|---|---|
| MySQL 专用账号连接 | `mysql -ueasyexam_dev easyexam` | PASS，`easyexam_dev@localhost` |
| 表数量 | `information_schema.tables` | PASS，9 张 |
| 表数据量 | `COUNT(*)` | PASS：用户 2、课程 1、题目 5、试卷 1、试卷题目 5、考试 1、考试记录 1、答题记录 5、公告 1 |
| 越权访问 | `SELECT ... FROM easyread.sys_user` | PASS（被拒绝）：ERROR 1142 |
| 后端构建 | `mvn -B -DskipTests package` | PASS，BUILD SUCCESS，01:26 min |
| 字节码目标 | `javap -verbose ...` | PASS，major version 61（Java 17） |
| 后端单元测试 | `mvn -B test` | PASS，2 tests，0 failures |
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

状态：**PARTIAL（代码与静态检查完成；真实运行 BLOCKED）**

- [x] 登录页：真实 `/api/auth/login`、学生角色校验、Token 保存
- [x] 考试大厅：真实列表、状态徽章、下拉刷新、进入详情/答题/成绩、历史考试、退出
- [x] 考试详情：真实详情、服务端时间、开始/继续/查看成绩
- [x] 答题页：单选/多选/判断、上一题/下一题、答题卡、自动保存防抖与重试、倒计时、超时自动交卷、手动交卷
- [x] 结果页：真实成绩、正确/错误/未答、交卷时间
- [x] 历史考试页：真实历史记录、下拉刷新
- [x] `scripts/check-miniprogram.js`：JS 语法、JSON 解析、WXML 标签、页面文件完整性，PASS
- [ ] 微信开发者工具打开项目并真实走通闭环：**BLOCKED**
  - 原因：CLI `islogin` 仍返回 `IDE service port disabled`
  - 解除：打开微信开发者工具 → 登录 → 设置 → 安全设置 → 开启服务端口
  - 解除后：打开 `easyexam-miniprogram`，确认 `urlCheck:false`，使用 `student01` 登录并完成考试

### D2-G 真实闭环测试与 Day 2 报告

状态：**PARTIAL**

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
- [ ] 小程序真实运行截图与完整闭环：**BLOCKED**
- [x] Day 2 Git 提交：`bbde25a6eca43da29b0e38340462b9820aa52ede`（学生后端、数据库迁移、小程序页面、脚本、文档与证据）

## 下一步

Day 2 后端与小程序静态开发已完成，等待：

1. 用户开启微信开发者工具服务端口，完成小程序真实运行验收。
2. 执行最终 `mvn package`、小程序静态复查、Git 提交。
3. 生成 `docs/DAY2_REPORT.md` 并提交负责人验收。
4. 未经负责人确认，不进入 Day 3。
