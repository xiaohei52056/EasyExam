# EasyExam V1.1 / A3-1 学生答卷管理与发布中心列表设计

- 路由：
  - `/grading/exams/:examId/records`（路由名 `grading-records`，标题“学生答卷管理”）
  - `/grading/exams/:examId/publish`（路由名 `grading-publish`，标题“成绩发布中心”，`meta.publishMode=true`）
- 组件：`easyexam-web/src/views/GradingRecordsView.vue`（两个路由复用同一真实数据与发布能力，通过 `publishMode` 切换标题、提示与整场批量发布入口）
- 数据来源：`GET /api/exams/{examId}/records`、`GET /api/grading/exams`、单份发布与整场批量发布接口

## 1. 页面数据与加载

- `examId` 从路由参数解析，必须为正整数；无效时显示错误且不发请求
- 列表：`listExamRecords(examId, params)`，服务端分页与筛选，固定 `sortBy=submitTime&order=desc`
- 概览：`listGradingExams()` 后按 `examId` 找到当前考试，生成 7 项摘要条（人工题/已交卷/待阅卷/阅卷中/已完成阅卷/待发布/已发布）与发布中心 `readyCount`
- 概览请求失败不阻断答卷列表：页面仍以答卷列表接口结果为准，概览区域不渲染伪造数字
- `reloadAll()` 并行刷新概览与列表；单份发布、勾选批量发布、整场批量发布成功后均调用

## 2. 筛选、分页与空值语义

### 2.1 服务端筛选参数

| 界面筛选 | 传给后端的参数 |
|---|---|
| 学生姓名 / 账号关键字 | `keyword`（回车、清除或点击“查询”触发） |
| 待阅卷 | `gradingStatus=PENDING_MANUAL` |
| 阅卷中 | `gradingStatus=GRADING` |
| 已完成 | `gradingStatus=COMPLETED` |
| 待发布 | `releaseStatus=READY` |
| 已发布 | `releaseStatus=PUBLISHED` |
| 分页 | `page`、`size`（10 / 20 / 50） |

映射集中在 `resolveRecordListFilter`；支持从路由 query 预置筛选（`filterValueFromRouteQuery`），例如工作台“去阅卷”跳转后只显示待阅卷学生。监听 `route.params.examId` 变化时重置筛选并重新加载。

### 2.2 空值与兼容语义（`src/domain/grading.js`）

- `IN_PROGRESS`：自动分、人工分、总分均显示 `—`
- `PENDING_MANUAL`：人工分为 `—`（后端 `subjectiveScore=0.00` 也不显示 0），总分 `—` 并标注“未完成阅卷”
- `GRADING`：人工分展示已产生的部分得分，总分 `—` 并标注“未完成阅卷”
- `COMPLETED`：展示自动分、人工分与总分
- 旧 V1.0 记录无 `gradingStatus/releaseStatus` 时按原 `totalScore` 兼容展示
- `releaseStatus` 为空按“未就绪”展示；`PUBLISHED` 显示“已发布”绿色标签

### 2.3 表格列

学生（姓名 + 账号）、交卷时间（+ 记录状态标签：已交卷/超时交卷）、自动评分、人工评分、总分、阅卷状态、发布状态、操作。

操作列：

- **进入阅卷 / 查看已发布答卷**：进入逐题阅卷页 `/grading/records/:recordId?examId=...`
- **发布成绩**：仅 `gradingStatus=COMPLETED && releaseStatus=READY` 时显示，打开单份发布确认框
- 已发布记录显示绿色“已发布”文字，不提供发布按钮

## 3. 批量选择规则

- 勾选列 `:selectable="isSelectableForRelease"`：仅已交卷且 `releaseStatus=READY` 可选
- `handleSelectionChange` 再次过滤非 READY 行，保证 `selectedRows` 只含 READY
- 工具栏始终显示“已选择 n 份 READY 答卷”与“批量发布选中（n）”按钮（0 份时禁用）
- 分页、筛选、刷新后清空勾选，避免跨页误发布旧选中项

## 4. 发布交互

### 4.1 单份发布

确认框展示学生姓名、考试名称、最终成绩（`formatScore(totalScore)`）、发布后学生可见性说明、发布后评分锁定说明。

确认后：

1. 按钮 loading + disabled + 入口 in-flight 守卫，禁止重复提交
2. 调用 `POST /api/exams/{examId}/records/{recordId}/release`
3. 成功：关闭弹窗、成功提示、`reloadAll()` 重新请求服务端状态
4. 失败：在弹窗内展示后端真实错误，并刷新列表同步最新状态；不通过前端改写状态标签

### 4.2 勾选批量发布（“批量发布选中”）

- 仅针对勾选的 READY 答卷，二次确认弹窗显示数量与逐名学生/最终成绩清单
- 因后端整场批量接口不接收 `recordIds`（GAP-03），前端逐份调用既有单份发布接口
- 每一份独立捕获成功/失败；状态在提交前发生变化（非 READY）直接记为失败“状态已变更，仅 READY 答卷可发布”
- 完成后弹出结果表：学生（姓名 + 记录 ID）、成功/失败标签、服务端状态或失败说明
- 部分失败以 warning 提示“成功 x 份，失败 y 份”，不伪装全部成功；全部成功再 success 提示
- 结果展示后刷新概览与列表

### 4.3 整场批量发布（仅发布中心）

- 发布中心显示“发布本场全部 READY（n）”按钮与二次确认弹窗，说明该接口在单事务中处理本场全部已交卷记录
- 调用 `POST /api/exams/{examId}/release-results`（无请求体）
- 结果弹窗展示 `BatchReleaseResult` 全量字段：`submittedCount`、`releasedCount`、`alreadyPublishedCount`、`skippedPendingCount`、考试 ID、执行方式，以及 `releasedRecordIds`、`alreadyPublishedRecordIds`、`skippedRecordIds` 对应学生标签（列表中找不到时回退 `#recordId`）
- 重复执行由后端保证幂等：本次发布 0、此前已发布 n、跳过未就绪 m
- 错误时保留弹窗并展示真实错误，刷新页面数据

## 5. 页面状态与视觉

- 顶部面包屑返回阅卷工作台；右上角提供刷新、成绩管理（跳转 `/grades?examId=...`）、进入发布中心/返回答卷列表
- 模式提示 Alert：普通模式说明仅 READY 可发布、勾选批量逐份调用；发布模式说明单份/勾选/整场三种方式的边界
- 加载、错误（带重试）、空状态“当前考试暂无符合条件的学生答卷”
- 对话框均禁用点击遮罩关闭，提交中禁用关闭；结果弹窗宽度 720px，内部 ID 标签自动换行
- 响应式：工具栏/按钮可换行，≤760px 搜索与状态下拉占满宽度，1024×768 与 1366×768 无水平溢出

## 6. 权限与一致性

- 列表、发布均由后端校验考试归属：其他教师访问列表/发布统一 404，未登录 401，学生 403
- 未发布成绩不会通过教师端操作泄漏给学生端；发布后学生端方可查看最终成绩
- 发布后成绩列表（`/grades`）、统计接口与 CSV 导出均读取同一数据库真实状态；具体验收见 `TEST_REPORT.md` 与 `BROWSER_ACCEPTANCE_REPORT.md`