# A3-1 发布前后状态对比（脱敏证据）

本文件汇总两套独立真实验收数据的发布前后状态，仅列记录 ID、状态、分数与计数，不含密码、JWT、账号 Token 或真实个人隐私。原始证据见 `http-a3-1.json`、`browser-a3-1.json`、`ui-fixtures.json` 与 MySQL 终态直查（2026-12-17）。

## 1. 真实 HTTP + MySQL 验收（考试 #614，试卷 #468，试卷满分 80 分）

- 题目：#614 SINGLE 10、#615 MULTIPLE 10、#616 FILL 10、#617 SHORT 15、#618 MEDIA 15、#619 CODE 20；人工题 3 道共 50 分，客观题部分 30 分。
- 记录：#770（学生1）、#771（学生2）、#772（学生3）；独立克隆教师2 #1108、学生2 #1109、学生3 #1110 仅用于权限/隔离验证。

| 记录 | 交卷后（发布前） | 评分过程 | 发布动作 | 最终数据库状态 | 最终分 |
|---|---|---|---|---|---|
| #770 学生1 | `SUBMITTED / PENDING_MANUAL / NOT_READY`，客观 30.00 | SHORT 12.5→修改 11.5，MEDIA 13.25，CODE 18.75；全部人工题完成后后端确认 `COMPLETED / READY`，总分 73.5 | 单份发布 | `COMPLETED / PUBLISHED`，已写入发布人/发布时间 | 73.5（客观 30 + 人工 43.5） |
| #771 学生2 | `SUBMITTED / PENDING_MANUAL / NOT_READY`，客观 30.00 | SHORT 10，MEDIA 12，CODE 15；后端确认 `COMPLETED / READY`，总分 67 | 整场批量发布本次发布 | `COMPLETED / PUBLISHED` | 67（客观 30 + 人工 37） |
| #772 学生3 | `SUBMITTED / PENDING_MANUAL / NOT_READY`，客观 30.00 | 仅 SHORT 9，仍 `GRADING / NOT_READY`，总分 39 | 整场批量发布跳过（未就绪） | `GRADING / NOT_READY`，未发布 | 39（客观 30 + 人工 9） |

工作台概览终态（HTTP 证据 `artifacts.final.summary`）：`submittedCount=3`、`pendingManualCount=0`、`gradingCount=1`、`completedCount=2`、`readyToReleaseCount=0`、`publishedCount=2`、`unreleasedCount=1`。

整场批量发布返回（HTTP 证据 `artifacts.final.batchResult`）：`submittedCount=3`、`releasedCount=1`、`alreadyPublishedCount=1`、`skippedPendingCount=1`；`releasedRecordIds=[771]`、`alreadyPublishedRecordIds=[770]`、`skippedRecordIds=[772]`。再次执行返回本次发布 0、此前已发布 2、跳过 1（幂等）。

学生端可见性（HTTP 检查）：发布前学生1 result 分数为 null、review 409；发布后学生1 result 可见 73.5；学生2 发布后可见 67；学生3 未就绪总分仍为 null。

## 2. 真实浏览器验收（考试 #834，考试标题“A3-1 UI真实阅卷验收考试 678923”）

- 试卷 #688，七题型：#899 SINGLE 10、#900 MULTIPLE 10、#901 JUDGE 5、#902 FILL 10、#903 SHORT 15、#904 MEDIA 15、#905 CODE 20；总分 85，人工题 3 道共 50 分，客观题部分 35 分。
- 记录：#803（学生1，初始待阅卷 `PENDING_MANUAL`）、#804（学生2，初始待发布 `READY` 72 分）、#805（隔离克隆学生3，初始阅卷中 `GRADING` 44 分）。

### 2.1 初始状态（`ui-fixtures.json` 的 `initialOverview`）

| 记录 | 状态（阅卷/发布） | 自动分 | 人工分 | 总分展示 |
|---|---|---|---|---|
| #803 学生1 | `PENDING_MANUAL / NOT_READY` | 35 | `—`（未评） | `—`（未完成阅卷） |
| #804 学生2 | `COMPLETED / READY` | 35 | 37 | 72（仅教师可见，未发布） |
| #805 学生3 | `GRADING / NOT_READY` | 35 | 9 | 44（过程分，未发布） |

初始概览：`submittedCount=3`、`pendingManualCount=1`、`gradingCount=1`、`completedCount=1`、`readyToReleaseCount=1`、`publishedCount=0`、`unreleasedCount=3`。

### 2.2 浏览器真实操作后的状态变化

| 步骤 | 记录 | 操作 | 操作后服务端/页面状态 |
|---|---|---|---|
| 1 | #803 | SHORT 12.5 分保存 | `GRADING / NOT_READY`，进度 1/3，总分仍遮蔽 |
| 2 | #803 | MEDIA 13.5 分保存（授权附件预览/下载后） | `GRADING / NOT_READY`，进度 2/3，总分仍遮蔽 |
| 3 | #803 | CODE 18.5 分保存 | 后端确认 `COMPLETED / READY`，人工 44.5，总分 79.5，进度 3/3 |
| 4 | #803 | 单份发布确认 | `COMPLETED / PUBLISHED`，列表显示已发布 79.5，数据库写入发布人 |
| 5 | #804 | 发布中心勾选 READY 批量发布（逐份单份接口） | 发布成功（服务端 `PUBLISHED`），数据库 72.00 已发布 |
| 6 | #805 | 发布中心整场批量发布 | 被跳过（未就绪），保持 `GRADING / NOT_READY`，44.00 未发布 |

整场批量发布结果弹窗（浏览器检查）：`submittedCount=3`、`releasedCount=0`、`alreadyPublishedCount=2`、`skippedPendingCount=1`，列出学生1/学生2 已发布、学生3 跳过。

### 2.3 终态（数据库直查，2026-12-17）

| 记录 | status | grading_status | release_status | objective_score | subjective_score | total_score | 已写 release 信息 |
|---|---|---|---|---|---|---|---|
| #803 学生1 | SUBMITTED | COMPLETED | PUBLISHED | 35.00 | 44.50 | 79.50 | 是 |
| #804 学生2 | SUBMITTED | COMPLETED | PUBLISHED | 35.00 | 37.00 | 72.00 | 是 |
| #805 学生3 | SUBMITTED | GRADING | NOT_READY | 35.00 | 9.00 | 44.00 | 否 |

终态概览计数：`submittedCount=3`、`pendingManualCount=0`、`gradingCount=1`、`completedCount=2`、`readyToReleaseCount=0`、`publishedCount=2`、`unreleasedCount=1`。

### 2.4 联动页面一致性

- `/grades?examId=834` 真实显示 3 条：学生1 79.5 已发布、学生2 72 已发布、学生3 总分 `—` / 阅卷中 / 未就绪；刷新后仍一致
- 成绩详情：学生1 自动 35 + 人工 44.5 = 总分 79.5，七题型逐题明细、CODE 转义只读、MEDIA 附件名与人工评语可见，已发布只读
- 统计面板：ECharts 两张图真实渲染（2 个非空 canvas），显示“不区分发布状态/过程分”口径说明
- CSV 导出：真实下载文件（479 bytes，4 行 = 表头 + 3 名学生）