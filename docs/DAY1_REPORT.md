# 考易通 EasyExam — Day 1 阶段验收报告

- 验收日期：2026-12-11
- 阶段：Day 1（教师端核心业务闭环）
- 工程目录：`D:\vibe coding\EasyExam`
- 总体结论：**Day 1 PASS**
- 前置阶段：Stage 0 整体仍为 **PARTIAL**，微信小程序真实运行 **BLOCKED**；本报告不改变该状态。

## 1. 验收结论

| 范围 | 状态 | 说明 |
|---|---|---|
| D1-A 登录与权限 | **PASS** | BCrypt、JWT、Spring Security、Vue 登录与路由守卫全部真实运行 |
| D1-B 课程管理 | **PASS** | 课程 CRUD、启停、删除保护已通过 Vue + 真实 API + MySQL 验证 |
| D1-C 题库管理 | **PASS** | 单选、多选、判断 CRUD，答案解析与引用保护已验证 |
| D1-D 试卷管理 | **PASS** | 手动组卷、分值调整、后端总分计算与校验已验证 |
| D1-E 考试发布 | **PASS** | 草稿、发布、快照冻结、关闭、时间校验已验证 |
| 教师端核心闭环 | **PASS** | 登录 → 课程 → 题库 → 试卷 → 发布考试，真实数据落库 |
| 微信小程序真实运行 | **BLOCKED** | 微信开发者工具服务端口未开启，属于用户手动处理项 |
| Stage 0 整体 | **PARTIAL** | 数据库、后端、Vue、Git 已通过；小程序运行仍未通过 |
| Day 2 启动条件 | **CONDITIONAL PASS** | 后端与 Vue 已具备条件；小程序需先开启服务端口 |

## 2. 运行基线

| 项 | 实际值 |
|---|---|
| 后端 | Spring Boot 3.5.16，`http://localhost:8080` |
| 健康检查 | `/api/health` 返回 `0.2.0-day1` |
| 教师端 | Vue 3 + Vite，`http://localhost:5173` |
| 数据库 | MySQL 8.0.39，数据库 `easyexam`，账号 `easyexam_dev` |
| 编译目标 | Java 17（`maven.compiler.release=17`），运行 JDK 21.0.13.1 |
| Node | 22.23.2 / npm 10.9.8 |
| 教师账号 | `teacher01`（张老师，TEACHER） |
| 学生账号 | `student01`（李同学，STUDENT） |
| 密码 | 只存放在 Git 忽略的 `scripts/.env.local`，本报告不展示 |

## 3. 模块验收明细

### D1-A 登录与权限

- 后端实现 BCrypt 密码校验、JJWT 0.12.6 签发与校验、120 分钟有效期、无状态 Security 过滤链。
- 未登录访问受保护接口返回 401；学生访问教师接口返回 403；教师访问学生区域返回 403；过期 Token 返回 401。
- Vue 实现登录页、Axios Token 注入、401 清理跳转、Pinia 登录状态、localStorage 恢复、路由守卫、退出登录。
- 真实接口结果：教师登录 200、错误密码 401、`/api/auth/me` 200、无 Token 401、过期 Token 401、学生访问课程 403、教师访问学生区域 403。
- 浏览器实测：登录成功、刷新后保持登录、退出后访问 `/exams` 被重定向到 `/login?redirect=/exams`。
- 证据截图：`docs/evidence/day1-d1a-dashboard.png`、`docs/evidence/day1-logout-guard.png`。

### D1-B 课程管理

- 后端支持分页、关键词、状态筛选、新增、详情、编辑、逻辑删除、启停、编码大写归一化与唯一校验。
- 课程与教师关联；删除前统计题库、试卷、考试引用，存在引用返回 409。
- Vue 页面支持搜索、状态筛选、分页、新增/编辑弹窗、删除确认、状态开关。
- 真实数据：创建 `DAY1-CORE-001` / `Day1 核心闭环课程（已编辑）`，数据库 id=3，teacher_id=1；当前有效课程 2 门。
- 已验证重复编码 409、删除被引用 seed 课程 409、删除新建空课程成功。
- 证据截图：`docs/evidence/day1-d1b-subjects.png`。

### D1-C 题库管理

- 后端支持单选、多选、判断三种题型，选项 JSON、答案标准化、课程归属、难度、分值、解析、启停。
- 多选题答案统一为去重排序后的 `A,C` 形式；单选只允许单个选项；判断题统一 `T/F`。
- 被试卷引用题目删除返回 409；学生访问题库接口 403。
- Vue 支持课程/题型/状态筛选、三题型动态表单、选项编辑、答案选择、难度与分值、解析、状态开关。
- 真实数据：课程 3 下题目 id=6（单选，6 分）、id=7（多选，8 分）、id=8（判断，4 分，已停用）、id=10（UI 新增，7 分）；临时题 id=9 已逻辑删除。
- 证据截图：`docs/evidence/day1-d1c-questions.png`、`docs/evidence/day1-d1c-question-dialog.png`。

### D1-D 试卷管理

- 后端支持分页筛选、新建、详情、修改、逻辑删除、手动选题、题目分值设置。
- 校验重复题目、题目是否属于试卷课程、分值是否大于 0、试卷是否为空。
- 总分和题目数量由后端计算，不信任前端传入值；只有 `DRAFT` 可编辑/删除，被发布考试引用返回 409。
- Vue 支持课程/状态/标题筛选、列表、详情、新建/编辑组卷、题库勾选、已选题目分值调整、后端总分展示。
- 真实数据：试卷 id=2，4 题，数据库总分 45.00，question_count=4，duration=90，状态 PUBLISHED；`paper_question` 分值 12/18/5/10。
- 已验证重复题目 400、跨课程题目 400、空试卷 400、临时试卷删除成功。
- 证据截图：`docs/evidence/day1-d1d-papers.png`、`docs/evidence/day1-d1d-paper-editor.png`。

### D1-E 考试发布

- 数据库新增 `exam.paper_snapshot JSON NULL`，`database/03_day1_migration.sql` 幂等加列并回填已有 PUBLISHED/CLOSED 考试快照。
- 后端支持考试列表/详情、创建草稿、修改、发布、关闭。
- 服务端校验：开始时间早于结束时间、时长 1–600 分钟、时长不超过时间窗口、发布时结束时间晚于当前服务端时间。
- 发布时把题目、选项、答案、分值、排序写入 `exam.paper_snapshot`，同时把试卷置为 `PUBLISHED`；发布后修改考试 409，修改已发布试卷 409，关闭后不能重新发布。
- 真实数据：考试 id=2 `DAY1-E 核心闭环考试`，状态 PUBLISHED，发布时间 `2026-12-11 18:00:56`，快照 4 项，题目 `[6,7,8,10]`，答案 `["B","A,C","T","B"]`，分值 `[12,18,5,10]`。
- UI 实测：新建 `DAY1-E UI 发布验收` 草稿、发布成功、详情显示“试卷快照已冻结”、关闭成功；该考试最终状态 CLOSED。
- 证据截图：`docs/evidence/day1-d1e-exams.png`、`docs/evidence/day1-d1e-exam-detail.png`。

## 4. 端到端真实操作

| 验收动作 | 实际结果 | 证据 |
|---|---|---|
| 教师使用账号密码登录 | 200，返回 TEACHER 与 7200 秒有效期 | `day1-api-evidence.md`、`day1-d1a-dashboard.png` |
| 创建课程 | 创建 `DAY1-CORE-001`，数据库 id=3，teacher_id=1 | `day1-db-evidence.md`、`day1-d1b-subjects.png` |
| 创建三种题型 | 单选 id=6、多选 id=7、判断 id=8 均落库 | `day1-db-evidence.md`、`day1-d1c-questions.png` |
| 编辑和查询题目 | 题干、分值、状态修改后刷新页面仍保持 | `day1-d1c-question-dialog.png`、`day1-api-evidence.md` |
| 创建试卷并选择题目 | 试卷 id=2，4 题，后端总分为 45.00 | `day1-d1d-papers.png`、`day1-d1d-paper-editor.png` |
| 检查试卷总分 | 12+18+5+10=45，与后端返回和数据库一致 | `day1-db-evidence.md` |
| 创建考试并发布 | 考试 id=2 从 DRAFT 变为 PUBLISHED，快照 4 项 | `day1-d1e-exam-detail.png`、`day1-api-evidence.md` |
| 刷新页面后数据仍存在 | 课程、题目、试卷、考试刷新后均保持 | 各模块截图与 API 证据 |
| 退出登录后无法访问受保护页面 | 访问 `/exams` 被重定向到 `/login?redirect=/exams` | `day1-logout-guard.png` |
| 后端重启后数据仍存在 | 课程 id=3、题目 6/7/8 在 D1-D/D1-E 多次重启后仍存在；最终数据库查询再次确认 | `day1-db-evidence.md` |

## 5. API 请求与响应证据

完整证据见 `docs/evidence/day1-api-evidence.md`，采集脚本为 `scripts/verify-day1.ps1`。脚本只读取本地 `.env.local`，不输出密码、Token 或 JWT 密钥。

关键结果：

| 请求 | HTTP | 结果 |
|---|---:|---|
| 教师登录 | 200 | role=TEACHER，expiresIn=7200 |
| 错误密码登录 | 401 | 拒绝 |
| 携带 Token 查询 `/api/auth/me` | 200 | 当前教师身份 |
| 无 Token 查询 `/api/subjects` | 401 | 拒绝 |
| 过期 Token 查询 `/api/subjects` | 401 | 拒绝 |
| 学生 Token 查询 `/api/subjects` | 403 | 拒绝 |
| 教师 Token 查询 `/api/student/exams` | 403 | 拒绝 |
| 教师课程列表 | 200 | total=2 |
| 教师题库（课程 3） | 200 | total=4 |
| 教师试卷列表 | 200 | total=2 |
| 试卷 2 详情 | 200 | 45 分 / 4 题 / PUBLISHED |
| 教师考试列表 | 200 | total=3，已发布 id=2、1 |
| 考试 2 详情 | 200 | PUBLISHED，hasSnapshot=true，45 分 / 4 题 |
| 学生 Token 查询教师考试 | 403 | 拒绝 |

## 6. 数据库查询证据

完整输出见 `docs/evidence/day1-db-evidence.md`，使用 `easyexam_dev` 账号查询 `easyexam`，未输出密码。

关键记录：

- `subject`：id=1 seed 课程、id=3 Day 1 核心闭环课程，均为有效状态。
- `question`：课程 3 下 id=6 单选 6 分、id=7 多选 8 分、id=8 判断 4 分（停用）、id=10 单选 7 分；id=9 逻辑删除。
- `paper`：id=2 总分 45.00、4 题、90 分钟、PUBLISHED；临时试卷 id=3、id=4 逻辑删除。
- `paper_question`：试卷 2 的 4 条关联分值 12/18/5/10，排序 1–4。
- `exam`：id=2 PUBLISHED，快照 4 项；id=3 CLOSED，快照 4 项。
- `exam2_snapshot`：题目 `[6,7,8,10]`、答案 `["B","A,C","T","B"]`、分值 `[12.0,18.0,5.0,10.0]`，证明发布快照已冻结。

## 7. 自动化测试与构建

### 后端测试

```text
Tests run: 13, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

覆盖：

- `ApiResponseTest`：2
- `QuestionAnswerNormalizerTest`：4
- `JwtServiceTest`：3
- `AuthServiceTest`：4

日志：`logs/day1-final-test.log`。

### 后端打包

```text
mvn -B -DskipTests package
BUILD SUCCESS
```

产物：`easyexam-server/target/easyexam-server-0.1.0-SNAPSHOT.jar`（约 38.8 MB）。日志：`logs/day1-final-package.log`。

### 前端生产构建

```text
✓ built in 2.74s
dist/index.html                     0.57 kB
dist/assets/index-KUi1Nj_D.css    370.00 kB
dist/assets/index-BOv1-szU.js   1,136.09 kB
```

构建成功，但存在单个 JS chunk 超过 500 kB 的 Vite 警告，属于后续优化项，不影响 Day 1 验收。日志：`logs/day1-final-web-build.log`。

## 8. Git 记录

仓库级身份：`EasyExam Dev <easyexam@local.dev>`。Git 可执行文件：`D:\Git\cmd\git.exe`。

| 提交 | 内容 |
|---|---|
| `cb8ac8b` | D1-A JWT 教师登录与路由守卫 |
| `3d8dd47` | D1-B 课程管理 |
| `3eeadce` | D1-C 三题型题库管理 |
| `8f5d76d` | D1-D 手动组卷与后端总分 |
| `0563e05` | D1-E 考试发布与试卷快照 |

`README.md`、Day 1 报告、API/数据库证据与 `scripts/verify-day1.ps1` 在收尾提交中入库。

## 9. 权限与数据安全评估

已落地：

- 密码使用 BCrypt 哈希，数据库中不保存明文。
- JWT 使用 HS512 签名，包含签发/过期时间；过期 Token 实测 401。
- Security 使用无状态过滤链；教师接口要求 `ROLE_TEACHER`，学生区域要求 `ROLE_STUDENT`。
- 教师/学生双向越权访问均返回 403；无 Token 返回 401。
- 课程、题目、试卷、考试均执行教师归属校验；学生不能读取教师数据。
- 删除使用逻辑删除；被引用的课程/题目/试卷有 409 保护。
- 试卷总分由后端计算；考试发布快照由后端生成。
- 考试发布/详情接口不返回快照答案；题库答案接口仅教师角色可访问，学生访问教师接口返回 403。
- 密码、JWT 密钥只存在于 Git 忽略的 `.env.local`，未写入报告、日志或提交。

剩余风险（不阻塞 Day 1，但需在 Day 2/Day 3 处理）：

- JWT 保存在 localStorage，存在 XSS 场景下的 Token 读取风险；当前为本地演示 MVP，后续可评估 HttpOnly Cookie 或更严格的 CSP。
- 登录接口暂无失败次数限制/验证码，公网部署前需要增加限流与锁定策略。
- `exam.paper_snapshot` 内含标准答案；Day 2 学生接口必须从快照中剥离答案后再返回，禁止直接序列化整个快照。
- 前端单包体积较大，后续可按路由拆分 chunk。
- 教师端工作台首页仍保留 Stage 0 状态展示，尚未改造为统计/快捷入口工作台；不影响 Day 1 闭环，属于 Day 3 UI 与统计任务。
- 微信小程序运行仍 BLOCKED，需用户先开启开发者工具服务端口。

## 10. 必须回答的问题

1. **教师端是否已经能够真实发布考试？**
   是。考试 id=2 已通过真实后端接口和 Vue 页面发布为 PUBLISHED，数据库存在 4 项试卷快照，试卷 id=2 同步变为 PUBLISHED。

2. **后端是否完全使用真实数据库？**
   是。所有业务接口使用 MySQL `easyexam`，未使用 H2、内存库或前端静态数据；数据库证据见 `day1-db-evidence.md`。

3. **Vue 是否已经接入真实接口？**
   是。登录、课程、题库、试卷、考试页面均通过 Axios 调用 `/api`，Vite 代理到 8080；没有用前端 mock 数据冒充业务结果。

4. **是否存在尚未解决的权限或数据安全问题？**
   Day 1 教师端范围内未发现可复现的越权或答案泄露问题；BCrypt、JWT、401/403、教师归属校验、逻辑删除和快照机制均已实测。仍存在 JWT localStorage、登录限流、快照答案剥离等加固项，已列入 Day 2/Day 3 风险清单。

5. **Day 2 是否具备启动条件？**
   后端与 Vue 已具备 Day 2 开发条件；微信小程序开发需用户先开启微信开发者工具服务端口。若端口仍未开启，可先开发后端考试记录、答题保存、提交与自动阅卷接口，但小程序端不得标记运行验收通过。

## 11. 结论与下一步

Day 1 的教师端核心闭环已经完成并通过真实运行验证。当前系统可以完成：

**教师登录 → 创建课程 → 创建三类题目 → 编辑题目 → 手动组卷 → 创建考试 → 发布考试 → 数据持久化。**

本阶段到此停止，不自动进入 Day 2。建议 Day 2 按以下顺序开始：

1. 后端 `exam_record` / `answer_record`：开始考试、保存答案、恢复答题、提交、幂等、自动阅卷。
2. 学生端登录与考试大厅、考试详情、在线答题、答题卡、倒计时。
3. 学生成绩查询与历史考试。
4. 微信开发者工具服务端口开启后，完成小程序真实运行验收。

## 12. 交付物索引

- 环境审计：`docs/PRE_0_ENVIRONMENT_AUDIT.md`
- Stage 0 验收：`docs/STAGE_0_ACCEPTANCE.md`
- API 契约：`docs/API_CONTRACT.md`
- 数据库设计：`docs/DATABASE_DESIGN.md`
- 进度记录：`docs/PROGRESS.md`
- Day 1 API 证据：`docs/evidence/day1-api-evidence.md`
- Day 1 数据库证据：`docs/evidence/day1-db-evidence.md`
- 截图目录：`docs/evidence/`
- 证据采集脚本：`scripts/verify-day1.ps1`
