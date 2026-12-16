# EasyExam V1.1 / A3-1 教师人工阅卷与成绩发布 UI 实施计划

- 工程目录：`D:\vibe coding\EasyExam`
- 分支：`feature/v1.1-a2-student-exam`
- 开工基线：`1e50a32d115167b6861fa2c984c61d0bbdadcb62`（A3-0 审计提交，已核对工作区 clean）
- 前置阶段：A3-0 PASS（仅审计范围）；本阶段范围严格限定为教师端 UI 与展示联动，不改后端业务、迁移 01–07、学生端、核心依赖。

## 1. 实施顺序

1. **API 复核与差距登记**：读取当前 Controller/Service/DTO/权限逻辑/CSV/统计/既有 HTTP 脚本与 A3-0 清单，形成 `API_REUSE_AND_GAP_REPORT.md`。
2. **前端基础层**：
   - `src/api/grades.js` 新增 5 个人工阅卷/发布/附件封装函数；
   - `src/domain/grading.js` 集中定义七题型人工阅卷判断、状态/颜色语义、空值展示、工作台状态映射、格式化与进度计算；
   - `src/domain/questionTypes.js` 增加题型标签颜色映射；`PaperView`、`GradesView`、`GradeStatisticsPanel` 统一复用七题型标签。
3. **阅卷工作台 `/grading`**：真实 `GET /api/grading/exams` 数据；统计卡片；考试名称/课程/状态/截止时间筛选；客户端分页；加载/空/错误状态；进入答卷列表与发布中心。
4. **学生答卷列表 `/grading/exams/:examId/records`**：真实 `GET /api/exams/{examId}/records`；服务端分页与关键词/状态筛选；自动分/人工分/总分空值语义；单份发布确认与刷新；勾选 READY 批量发布（逐份调用单份接口并展示逐项结果）；操作入口。
5. **逐题阅卷页 `/grading/records/:recordId?examId=...`**：三栏布局（窄屏自动单栏无横向溢出）；顶部摘要；原顺序题目导航；自动题型只读；SHORT/MEDIA/CODE 人工评分；MEDIA 授权附件 Blob 预览/播放/下载；CODE 安全文本展示与复制；保存防重、成功/失败反馈、失败保留输入；READY 仅由服务端字段驱动；PUBLISHED 锁定全部评分控件。
6. **发布中心 `/grading/exams/:examId/publish`**：复用答卷列表发布能力并提供清晰发布模式；单独提供调用后端全场批量接口 `POST /api/exams/{examId}/release-results` 的入口与 `BatchReleaseResult` 明细细览。
7. **教师端联动**：`GradesView` 增加阅卷/发布筛选、列、空值语义、详情扩展与阅卷入口；`GradeStatisticsPanel` 七题型与统计口径说明；`PaperView` 七题型标签；`App.vue` 增加“人工阅卷”导航并清理 Day 1/本地地址文案；`DashboardView` 清理 Stage 0 文案保持真实健康检查。
8. **前端自动化测试**：新增 domain、工作台、答卷列表/发布、逐题阅卷、MEDIA 附件、成绩页兼容测试，覆盖任务书 9.1 全部条目。
9. **后端回归与真实 HTTP + MySQL 验收**：运行 `mvn test` 全量；新增 `scripts/verify-v11-a3-1-http.js` 完成 15 步真实流程与权限/隔离/一致性断言，输出脱敏证据到 `docs/evidence/v11-a3-1/`。
10. **真实浏览器验收**：启动本地前端（Vite 5173，代理 8080），使用 Chrome CDP 按真实教师流程操作并保存关键截图与脱敏 JSON；覆盖四档视口（1440×900、1366×768、1024×768、390×844）与控制台错误检查。
11. **文档与 Git**：完成 9 份 A3-1 文档、更新 `docs/PROGRESS.md`、检查 diff/敏感信息、按功能拆分提交并确认 clean；停止等待验收，不自动进入 A3-2。

## 2. 文件变更规划

### 新增（待实现）
- `easyexam-web/src/api/grades.js`（扩展 5 个函数）
- `easyexam-web/src/domain/grading.js`
- `easyexam-web/src/components/grading/MediaAttachmentPanel.vue`
- `easyexam-web/src/components/grading/ScoreStatusTag.vue`（如需要，改为公共 CSS class）
- `easyexam-web/src/views/GradingWorkbenchView.vue`
- `easyexam-web/src/views/GradingRecordsView.vue`
- `easyexam-web/src/views/GradingDetailView.vue`
- 前端测试：
  - `src/domain/__tests__/grading.spec.js`
  - `src/components/grading/__tests__/MediaAttachmentPanel.spec.js`
  - `src/views/__tests__/GradingWorkbenchView.spec.js`
  - `src/views/__tests__/GradingRecordsView.spec.js`
  - `src/views/__tests__/GradingDetailView.spec.js`
  - `src/views/__tests__/GradesView.spec.js`
  - `src/views/__tests__/PaperView.spec.js`
- 验收脚本：
  - `scripts/verify-v11-a3-1-http.js`
  - `scripts/prepare-v11-a3-1-ui-fixture.js`
  - `scripts/verify-v11-a3-1-ui.js`
- 文档与证据：`docs/v1.1/a3-1/*`、`docs/evidence/v11-a3-1/*`

### 修改（最小必要）
- `easyexam-web/src/domain/questionTypes.js`（题型标签颜色 helper）
- `easyexam-web/src/views/GradesView.vue`
- `easyexam-web/src/views/PaperView.vue`
- `easyexam-web/src/views/DashboardView.vue`（文案清理）
- `easyexam-web/src/components/GradeStatisticsPanel.vue`
- `easyexam-web/src/router/index.js`
- `easyexam-web/src/App.vue`
- `easyexam-web/src/styles.css`
- `docs/PROGRESS.md`

### 明确不修改
- `easyexam-server/**` 全部后端业务代码/DTO/Mapper/测试
- `easyexam-miniprogram/**` 学生端
- 数据库迁移 `01`–`07` 与任何既有数据（验收只新增独立高 ID 测试夹具）
- `easyexam-web/package.json` / lock 文件与核心依赖版本
- A3-0 文档与历史证据（只读）

## 3. 关键实现规则

- 所有列表/详情/统计/发布均调用真实 API，不使用 mock 完成正式验收；单测中的 mock 仅用于隔离组件逻辑。
- 未评分不显示 `0`：`PENDING_MANUAL` 列表人工分显示 `—`；详情无已评人工题时人工分显示 `—`；自动题型 `score=null` 显示 `—`。
- 未发布成绩教师列表保持空值：`GradesView` 列表总分仅在 `releaseStatus=PUBLISHED` 时显示；详情仍展示自动分、人工分、最终总分与发布状态（只读）。
- READY 与锁定以服务端字段为准：只有后端返回 `gradingStatus=COMPLETED` + `releaseStatus=READY` 才显示待发布；`releaseStatus=PUBLISHED` 时所有评分输入与按钮禁用；前端不直接改写状态标签，保存/发布后均重新请求服务端详情/列表/概览。
- 防重复提交：保存/发布按钮在请求期间 loading + disabled，处理函数入口再加 in-flight 守卫；失败保留用户输入并显示错误，不出现“已保存”反馈。
- MEDIA 附件仅通过 `GET /api/grading/attachments/{fileKey}` 携带教师 Token 获取 Blob；图片 `<img>`、音频/视频原生标签、文档安全下载；加载失败明确提示并可重试。
- CODE 文本仅用 `{{ }}` 插值渲染在 `<pre><code>`，绝不 `v-html`、绝不执行；提供复制。
- 视觉：Element Plus 现有体系；状态语义：待阅卷橙、阅卷中/已评分蓝、待发布紫、已发布绿、错误红；三栏在 ≤1100px 折叠为单栏/两栏，390px 宽度无横向溢出。
- 所有验收/证据脱敏，不含 JWT、明文密码、真实个人隐私。

## 4. 测试与门禁

| 门禁 | 命令/方式 | 通过标准 |
|---|---|---|
| 前端单测 | `npm test`（Vitest） | 新增与既有测试全通过，覆盖 9.1 各项 |
| 前端构建 | `npm run build` | 成功，记录 chunk 大小 |
| 后端回归 | `mvn test`（Java 17 目标，JDK 21 运行） | 全部既有测试通过，后端代码零改动 |
| 真实 HTTP + MySQL | `node scripts/verify-v11-a3-1-http.js` | 15 步全流程 + 权限/隔离/一致性断言 PASS，证据脱敏 |
| 真实浏览器 | `node scripts/verify-v11-a3-1-ui.js` | 加载/路由/API/评分/附件/单份/批量/刷新/控制台/四档视口通过，截图与 JSON 证据保存 |
| Git | `git status` / `git diff` 检查 | 按功能拆分提交，无敏感信息，工作区 clean |

## 5. 风险与应对

- 验收写库数据污染：沿用 A2-PRE-2 模式，为 A3-1 新建独立高 ID 题目/试卷/考试/克隆账号与记录，不修改历史记录；证据只保存脱敏摘要。
- 现有 8080 后端进程为当前仓库构建产物（启动于本次会话前），API 已包含人工阅卷接口；若不匹配，按既有 `run-server.ps1` 方式重启（仅环境操作，不改源码）。
- 浏览器验收需避免重复构建/长时间阻塞：先完成全部代码与单测，再单次构建；启动前端与 Chrome 时串行执行并记录进程，结束后清理自启进程（不动用户已有微信开发者工具进程）。
- 若真实 API 出现与静态复核不一致的阻断缺口：立即停止对应功能，输出 §8 差距并等待负责人确认，不自行改后端。