# EasyExam V1.1 / A3-0 教师端（Vue 3 管理端）审计

- 审计对象：`easyexam-web/`
- 技术栈实况：Vue 3.5.47、Vite 8.4.2、Element Plus 2.14.9、Vue Router 4.6.3、Pinia 3.0.4、Axios 1.22.0、ECharts 6.1.0
- 路由/页面：7 个视图 `LoginView`、`DashboardView`、`SubjectView`、`QuestionView`、`PaperView`、`ExamView`、`GradesView`；无独立人工阅卷视图
- 本阶段复跑：Vitest **53/53 PASS**；`npm run build` 成功（单 JS chunk 1,737.13 kB / gzip 563.31 kB，Vite >500 kB 警告）
- 结论：**教师端 PARTIAL**。基础课程/题库/试卷/考试/成绩页面真实接通后端，但 V1.1 人工阅卷与发布 UI 完全缺失，成绩页仍按旧三题型展示，工作台仍是 Stage 0 健康检查页。

## 1. 路由、菜单与 API 封装

| 菜单 | 路由组件 | 实际 API 封装 | 真实接通判断 |
|---|---|---|---|
| 登录 `/login` | `LoginView.vue` | `api/auth.js`：`login`、`me`、`logout` | 真实接通（Token 存 `localStorage`，401 跳登录） |
| 工作台 `/` | `DashboardView.vue` | `stores/app.js` 调 `/api/health`、`/api/health/db` | 真实接通，但只是 Stage 0 健康检查，不是业务工作台 |
| 课程管理 `/subjects` | `SubjectView.vue` | `api/subjects.js`：list/create/update/delete | 真实接通（Day 1 HTTP 验证） |
| 题库管理 `/questions` | `QuestionView.vue` + 七题型表单 | `api/questions.js`：list/create/get/update/status/delete | 真实接通；A1-3 真实 HTTP 35/35、Vitest 53、浏览器验收 |
| 试卷管理 `/papers` | `PaperView.vue` | `api/papers.js`：list/get/create/update/delete | 真实接通（Day 1 验证；V1.1 新题型 UI 仅静态核实，见 §2） |
| 考试管理 `/exams` | `ExamView.vue` | `api/exams.js`：list/get/create/update/publish/close | 真实接通（Day 1 验证；V1.1 缺新 UI 实测） |
| 成绩管理 `/grades` | `GradesView.vue` + `GradeStatisticsPanel.vue` | `api/grades.js`：listExamRecords、getExamRecord、getExamStatistics、exportExamRecords | 真实接通（列表/详情/统计/CSV），**无阅卷/发布 API 封装** |
| —（缺失） | 无人工阅卷路由/菜单/视图 | 无 `grading` API 文件或方法 | **未开发：P1-01** |

### 1.1 教师端对后端 API 的调用覆盖

- 教师端 `src/api/*.js` 实际封装 6 个模块：`auth`、`subjects`、`questions`、`papers`、`exams`、`grades`。
- `grades.js` 只有 4 个函数：`listExamRecords`、`getExamRecord`、`getExamStatistics`、`exportExamRecords`。
- 未封装的教师端后端能力（5 个）：`GET /api/grading/exams`、`PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`、`POST /api/exams/{examId}/records/{recordId}/release`、`POST /api/exams/{examId}/release-results`、`GET /api/grading/attachments/{fileKey}`。
- 全仓库 `easyexam-web/src` 搜索未发现 `grading/exams`、`release-results`、`/grade`、`grading/attachments` 调用或路由；教师端没有调用不存在的后端接口。

## 2. 已有功能核查（不只看页面是否存在）

| 功能 | 状态 | 真实 API / 交互核查 | 证据与缺口 |
|---|---|---|---|
| 登录 / 登出 / 路由守卫 | ✔ 已完成 | `POST /auth/login`、`GET /auth/me`、`POST /auth/logout`；Axios 请求带 Bearer，401 清会话跳登录；`localStorage` 保存 token/user | Day 1 / A1-3；未做生产 HTTPS/安全 Cookie 方案 |
| 工作台 | ◐ 部分完成 | 仅调用 `/api/health` 与 `/api/health/db` 展示服务/数据库状态、服务端时间、版本；无考试/待阅卷/成绩/学生等业务概览 | 页面标题仍是“Stage 0 启动验证”，并显示 `http://localhost:8080`、本地开发标签（P2-02） |
| 课程管理 | ✔ 已完成 | 列表/新增/编辑/删除真实调用 `/api/subjects`；分页/筛选/空态/错误提示有实现 | Day 1 HTTP 验证；无 V1.1 变动 |
| 题库管理 | ✔ 已完成 | 列表/筛选/分页、七题型动态表单（Single/Multiple/Judge/Fill/Short/Media/Code）、详情、创建、编辑、启停、删除真实调用 `/api/questions` | A1-3 Vitest 53/53（QuestionView 15 项）；真实 HTTP 35/35；浏览器真实 UI 验收；前端不发送/不展示答案给非必要场景，列表不泄露答案/评分细则 |
| 七题型创建和编辑 | ✔ 已完成 | 7 个表单组件 + `QuestionForm.vue` + `questionForm.js` 白名单 payload；FILL/MEDIA/CODE/SHORT 配置校验；错误定位与未保存保护 | A1-3；`npm test` 2026-12-17 复跑 53/53 |
| 试卷管理 | ◐ 部分完成（V1.0 通过，V1.1 待补） | 列表/新增/编辑/删除真实调用 `/api/papers`；题目选择来自 `listQuestions({page:1,size:100})` 并通用提交题型/题分，后端支持七题型；但 `typeLabels` 只有 SINGLE/MULTIPLE/JUDGE，FILL/SHORT/MEDIA/CODE 在界面显示原始枚举代码；每科最多加载前 100 题（P2-05）；无 A1-3 之后的 V1.1 新题型组卷浏览器实测 | 后端真实 HTTP 已覆盖新题型组卷（A2-PRE-1），UI 层仅静态审计 |
| 考试创建和发布 | ◐ 部分完成（V1.0 通过，V1.1 待补） | 新建/编辑/发布/关闭真实调用 `/api/exams`；发布后状态与快照由后端保证；无人工题数/人工总分在表单/列表的专门提示；无 A1-3 之后 V1.1 七题型考试发布 UI 实测 | Day 1 + A2-PRE-1/PRE-2 后端验证；UI 层旧版本证据 |
| 考试管理 | ◐ 部分完成 | 考试列表、状态筛选/分页、发布/关闭可用；与后端 V1.1 返回字段（manualQuestionCount 等）兼容性未做浏览器验证 | 同上 |
| 成绩列表 | ◐ 部分完成 | `GradesView` 真实调用 `/api/exams/{examId}/records`；仅有 keyword、status、minScore、maxScore、sortBy、order 筛选；未提供 `gradingStatus`、`releaseStatus` 筛选与列；`typeLabels` 只有旧三题型；详情弹窗只展示选项/解析/题干/学生答案/正确答案/判定/得分，**不展示 FILL 逐空、`answerText`、附件、评语、阅卷人/时间、人工题待阅状态** | 后端支持筛选/新 DTO，前端未接入（P1-03） |
| 成绩统计 | ✔ 已完成（本地证据） | `GradeStatisticsPanel.vue` + ECharts 调用 `/api/exams/{examId}/statistics`，展示汇总、分数段、逐题统计 | Day 3-B 57/57；Maven；本阶段未重跑浏览器 |
| CSV 导出 | ✔ 已完成（本地证据） | `exportExamRecords` → `GET /api/exams/{examId}/records/export`，responseType blob，60s timeout，UTF-8 中文文件名解码 | Day 3-C 43/43 + 公式注入 21/21；无 V1.1 新字段导出 UI 验证 |
| 人工阅卷 | ✘ **未开发（页面层）** | 后端 API 存在且 A2-PRE-2 已验证；教师端无入口、无视图、无 API 封装、无任何评分/发布交互 | **P1-01：阻止教师完整业务闭环** |

## 3. 人工阅卷 UI 缺口逐项核查（重点）

后端已提供：`GET /api/grading/exams`、单题 `PUT .../grade`、单条 `POST .../release`、批量 `POST .../release-results`、阅卷附件 `GET /api/grading/attachments/{fileKey}`。但教师端 UI 核查结果如下：

| # | 能力要求 | 后端支撑 | 教师端 UI | 结论 | 证据 |
|---:|---|---|---|---|---|
| 1 | 查看待阅卷考试（含待阅卷数/进度） | ✔ `GET /grading/exams` | ✘ 无页面/无调用 | **缺失** | `easyexam-web/src` 无 `grading` 路由/API/视图；`App.vue` 菜单无阅卷入口 |
| 2 | 查看待阅卷学生记录（按考试筛选待阅/已阅） | ✔ `GET /exams/{examId}/records?gradingStatus=` | ✘ 无 `gradingStatus` 查询参数/筛选控件 | **缺失** | `GradesView.vue` `query` 仅 9 个旧字段；`api/grades.js` 无 grading 参数 |
| 3 | 逐题查看 SHORT、MEDIA、CODE 学生作答 | ✔ `GET /exams/{examId}/records/{recordId}` 返回 `answerText`/附件/判分状态 | ✘ 详情弹窗只渲染旧字段（`studentAnswer`/`correctAnswer`/`isCorrect`/`score`），无 `answerText`、CODE 内容、逐题人工状态 | **缺失** | `GradesView.vue` 详情表格列；无 `answerText`/`gradingStatus` 引用 |
| 4 | 查看 MEDIA 附件（图片/视频/音频/文档） | ✔ `GET /grading/attachments/{fileKey}`（教师归属校验） | ✘ 无附件下载/预览/播放，无该 API 封装 | **缺失** | 同上；`api/grades.js` 无附件方法 |
| 5 | 录入得分（0–题分校验） | ✔ 单题评分 API，`ManualGradingService` 校验 0..题目分值 | ✘ 无输入控件、无提交动作 | **缺失** | 无 `ManualGradeRequest` 前端调用 |
| 6 | 填写评语 | ✔ `ManualGradeRequest.comment`，服务端校验/归一化 | ✘ 无评语输入/展示 | **缺失** | 同上 |
| 7 | 修改未发布成绩（重评留审计） | ✔ 未发布可重复评分，写 `grading_audit` 前后值 | ✘ 无重评 UI，无法看到审计状态 | **缺失** | 同上 |
| 8 | 查看阅卷进度（整卷已完成题/待阅题） | ✔ 后端返回 `gradingStatus`、`releaseStatus` 与记录详情；列表支持筛选 | ✘ 无进度条/状态标签/筛选统计 | **缺失** | `GradesView.vue` 无 grading/release 引用 |
| 9 | 完成整份记录阅卷（人工题全部给分后 COMPLETED） | ✔ 服务端在最后一题给分后置 `COMPLETED` | ✘ 无逐题评分入口，无法完成 | **缺失** | 后端单测/HTTP 通过，但 UI 不可达 |
| 10 | 发布单条成绩 | ✔ `POST /exams/{examId}/records/{recordId}/release` | ✘ 无发布按钮/确认/状态刷新 | **缺失** | 无 API 封装 |
| 11 | 批量发布 | ✔ `POST /exams/{examId}/release-results` 返回 `BatchReleaseResult` | ✘ 无批量发布按钮、无结果汇总弹窗 | **缺失** | 无 API 封装 |
| 12 | 看到已发布状态（并禁止再改） | ✔ `releaseStatus=PUBLISHED`、已发布再评分 409 | ✘ 成绩列表/详情无发布状态列/标签 | **缺失** | `GradesView.vue` 无 `releaseStatus` 引用 |

**判定**：教师人工阅卷功能**未完成**。不能因为后端 A2-PRE-2 PASS 就认定教师端具备人工阅卷能力；当前教师只能通过脚本/HTTP 工具间接操作，不是可交付的界面能力。该项为 **P1-01**，建议在 A3-1 优先补齐。

## 4. 视觉与易用性审计

| 检查项 | 审计结果 | 说明 |
|---|---|---|
| 菜单结构 | ◐ | 顶部 6 个菜单（工作台/课程/题库/试卷/考试/成绩），清晰但缺少“人工阅卷”；`App.vue` 副标题仍为“教师管理端 · Day 1” |
| 页面一致性 | ◐ | 各管理页使用 Element Plus 表格/弹窗/分页；`GradesView` 样式与布局基本一致；未统一状态标签（待阅/已阅/待发布/已发布） |
| 表格和表单 | ◐ | 课程/题库/试卷/考试表单完整；成绩详情表仍按旧三题型设计，新题型字段展示缺失（P1-03） |
| 分页和筛选 | ◐ | 各页有 `el-pagination`；成绩页仅旧筛选；PaperView 下拉只加载前 100 条，其他管理页下拉也采用首屏加载（P2-05） |
| 错误反馈 | ✔ | `http.js` 统一处理 `code !== 0`/401/超时；题库表单有 `questionApiError.js` + `FieldError.vue` 字段定位；列表保留错误提示 |
| 空状态 | ✔ | 各管理页使用 `el-empty`/提示文案；`GradesView` 无详情时 `el-empty` |
| 加载状态 | ✔ | 按钮 loading、表格 `v-loading`、`detailLoading` 等已实现 |
| 窄屏兼容 | ◐ | `styles.css` 有 `@media (max-width: 900px / 720px)` 与横向滚动；未在 V1.1 重新执行窄屏浏览器验收，不能声称无溢出/无遮挡 |
| 浏览器控制台错误 | — | 本阶段未重跑真实浏览器；Vitest stderr 中有 Vue Router 测试环境“无 active route record”警告（测试挂载 Context 导致，非生产必然错误），不能下结论“0 console error” |
| 构建体积与性能警告 | ⚠ | `npm run build` 通过；主 JS `1,737.13 kB`（gzip `563.31 kB`）、CSS `383.38 kB`；Vite >500 kB 警告；路由未做 dynamic import 拆分（P2-03） |
| 工作台/品牌展示 | ⚠ | `DashboardView.vue` 出现“Stage 0 启动验证”“本地开发”；`App.vue` footer 仍写“本地开发环境 · 后端 http://localhost:8080 · 前端 http://localhost:5173”（P2-02） |

## 5. 测试与证据核查

- 本阶段复跑：`npm test` 53/53 PASS；`npm run build` 成功；无新增教师端测试。
- 既有证据：A1-3 覆盖题库七题型（Vitest + 真实 HTTP 35/35 + 真实浏览器）；Day 1 覆盖 V1.0 教师端登录/课程/试卷/考试/成绩；Day 3 覆盖统计/CSV/成绩查询接口。
- 缺口：无人工阅卷 UI 测试；无 V1.1 七题型组卷/发布浏览器实测；无成绩页新题型/筛选/发布状态浏览器实测；无窄屏/控制台错误 V1.1 证据。

## 6. 结论

1. 教师端基础管理（课程、七题型题库）与成绩查看/统计/CSV 的真实 API 接通成立。
2. **人工阅卷/成绩发布 UI 全部 12 项均缺失**，这是 V1.1 教师端最严重的功能缺口（P1-01）。
3. 试卷/考试/成绩页面仍停留在 V1.0 三题型展示与筛选假设，不能完整呈现 V1.1 七题型人工阅卷场景（P1-03）。
4. 工作台仍是 Stage 0 健康检查页并残留本地开发文案（P2-02），主包体积超 500 kB 警告（P2-03）。
5. 建议 A3-1 以“教师端 V1.1 阅卷与发布闭环”为范围：先补人工阅卷 UI，再同步升级成绩页/试卷页七题型与状态展示，并完成真实浏览器验收。