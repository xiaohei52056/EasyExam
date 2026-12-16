# EasyExam V1.1 / A3-1 人工阅卷工作台设计

- 路由：`/grading`（路由名 `grading-workbench`，标题“人工阅卷工作台”）
- 组件：`easyexam-web/src/views/GradingWorkbenchView.vue`
- 领域逻辑：`easyexam-web/src/domain/grading.js`
- 入口：顶部导航新增“人工阅卷”；登录后路由守卫要求 `TEACHER` 角色；无权限或未登录跳转登录页
- 数据来源：`GET /api/grading/exams`（`listGradingExams`），不使用 mock 或本地推算数据

## 1. 数据与接口

后端 `GradingExamSummary` 仅返回当前 JWT 教师本人发布、且包含人工题的考试，并由 `exam_record` 真实记录聚合以下字段：

`examId`、`examTitle`、`subjectName`、`status`（考试状态）、`endTime`、`manualQuestionCount`、`manualTotalScore`、`recordCount`、`submittedCount`、`pendingManualCount`、`gradingCount`、`completedCount`、`readyToReleaseCount`、`publishedCount`、`unreleasedCount`。

页面加载、刷新、重试均重新调用该接口；接口失败时清空列表并展示错误信息与“重试”按钮，不保留过期数据冒充成功。

## 2. 页面结构

### 2.1 顶部汇总卡片

由 `summarizeWorkbench(exams)` 对接口返回的当前教师考试列表汇总，不使用前端伪造统计：

| 卡片 | 计算口径 | 说明 |
|---|---|---|
| 待阅卷考试数 | `pendingManualCount + gradingCount > 0` 的考试数 | 含“待阅卷”和“阅卷中” |
| 待阅卷学生人数 | 各考试 `pendingManualCount` 之和 | 提示另有阅卷中人数（`gradingCount` 之和） |
| 已完成阅卷人数 | 各考试 `completedCount` 之和 | 全部人工题已评分的记录 |
| 待发布成绩人数 | 各考试 `readyToReleaseCount` 之和 | 服务端 `READY` 且未发布 |
| 已发布人数 | 各考试 `publishedCount` 之和 | 学生端已可查看成绩 |

### 2.2 考试列表

表格每行展示：

- 考试名称、考试 ID、人工题数量与人工题总分
- 所属课程（`subjectName`）
- 截止时间（`endTime`）与考试状态（`DRAFT/PUBLISHED/CLOSED` 中文映射）
- 参加人数（`submittedCount`，附 `recordCount`）
- 待阅卷、阅卷中、已完成阅卷、待发布、已发布计数
- 当前阅卷状态标签与操作入口

操作入口：

- **查看答卷**：进入 `/grading/exams/:examId/records`
- **去阅卷**：仅 `pendingManualCount > 0` 时显示，进入答卷列表并预置 `?gradingStatus=PENDING_MANUAL`
- **发布中心**：进入 `/grading/exams/:examId/publish`

## 3. 筛选、状态与分页

### 3.1 筛选条件

因 `GET /api/grading/exams` 不接收查询参数（GAP-01），页面在真实接口返回的完整列表上执行客户端筛选，并在界面注明口径：

| 筛选项 | 实现 |
|---|---|
| 考试名称搜索 | 对 `examTitle` 大小写不敏感包含匹配 |
| 课程筛选 | 使用列表中去重后的 `subjectName` 选项 |
| 阅卷状态 | 使用 `resolveWorkbenchStatus(exam)` 派生展示状态后过滤 |
| 考试时间 | 接口无 `startTime`，按 `endTime` 截止日期范围过滤（`YYYY-MM-DD`）并在页面明确标注“截止时间” |

筛选条件变化时页码回到第 1 页；总页数变化导致当前页越界时自动修正到最后一页；支持“重置筛选”。

### 3.2 工作台展示状态

`resolveWorkbenchStatus` 严格以真实计数按固定优先顺序派生，仅用于展示和筛选，不改写后端数据：

| 状态 key | 显示标签 | 判定条件（按顺序） |
|---|---|---|
| `NO_TASK` | 暂无人工阅卷任务 | `submittedCount <= 0` |
| `ALL_PUBLISHED` | 全部发布 | `publishedCount >= submittedCount` |
| `PARTIALLY_PUBLISHED` | 部分发布 | `publishedCount > 0` |
| `READY_TO_RELEASE` | 待发布 | 无待阅卷/阅卷中，`completedCount >= submittedCount` 且 `readyToReleaseCount > 0` |
| `GRADING_COMPLETED` | 全部阅卷完成 | 无待阅卷/阅卷中且 `completedCount >= submittedCount` |
| `PENDING` | 待阅卷 | 待阅卷 > 0、阅卷中 = 0、已完成 = 0 |
| `GRADING` | 阅卷中 | 其余存在待阅卷或阅卷中的情况 |

颜色语义：待阅卷橙、阅卷中/全部阅卷完成蓝、待发布/部分发布紫、全部发布绿、无任务灰。

### 3.3 分页与页面状态

- 客户端分页：默认 10 条/页，可选 10 / 20 / 50
- 加载状态：`v-loading` 覆盖表格区域
- 空状态：无任何人工阅卷考试显示“暂无可人工阅卷的考试”；筛选无结果显示“当前筛选条件下没有匹配的考试”
- 错误状态：错误 Alert + 重试按钮
- 响应式：汇总卡片在窄屏自动折叠，筛选条与操作列可换行，390×844 无水平溢出（浏览器验收覆盖 1024×768 与 390×844）

## 4. 权限与安全

- 页面只渲染服务端返回数据，不直接读取数据库或本地缓存绕过后端权限
- 所有后续操作路由继续受路由守卫保护；接口权限由后端 JWT + `requireTeacher` + `requireOwnedExam` 强制执行，其他教师访问返回 404
- 工作台不返回学生答案、标准答案或附件内容，仅展示计数与操作入口