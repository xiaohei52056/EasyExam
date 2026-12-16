# 考易通 EasyExam V1.1 / A2-4 成绩中心实现说明（learning-center）

> 文件：`easyexam-miniprogram/pages/learning-center/learning-center.{js,json,wxml,wxss}`
> 路由：`pages/learning-center/learning-center`（底部 Tab：学习）
> 接口：`GET /api/student/history?page={page}&size=10`（复用 `api.history`，零新增接口）
> 证据：`docs/evidence/v11-a2-4/automated-results.json`、`http-a2-4.json`、`ui/ui-a2-4.json`

## 1. 页面定位

沿用已有“学习中心”页面，不新建重复的成绩列表页。顶部 Hero（标题“学习中心”与副标题）和“学习入口”区保留，新增/完善“成绩中心”区块展示学生本人历史考试成绩。

- 入口：首页“学习中心”快捷入口、底部 Tab“学习”、结果页/详情页“返回成绩中心”。
- 数据全部来自真实 `history` 接口；不读取本地缓存成绩，不做客户端成绩推算。
- 学生只能看到本人交卷后的记录：未交卷（`IN_PROGRESS`）记录不会由 `history` 返回；未发布记录保留在列表中。

## 2. 列表展示内容

| 区块 | 数据源字段 | 说明 |
|---|---|---|
| 考试名称 | `examTitle` | 卡片标题，缺省为“考试记录” |
| 状态徽标 | `releaseStatus` + `gradingStatus` + `totalScore` | 经 `utils/score.js` `stageOf()` 判定，见第 3 节 |
| 交卷时间 | `submitTime` 格式化 `YYYY-MM-DD HH:mm` | 标签为“交卷时间”；缺失显示 `-` |
| 题目数量 | `questionCount` | 后端提供时显示“· N 题” |
| 已发布成绩 | `totalScore` | 仅 `releaseStatus==='PUBLISHED'` 且分数为有效数字时显示“N 分 · 成绩已发布” |
| 未发布提示 | 状态派生 | 不展示分数，改为状态标题 + 说明（如“等待教师阅卷”“阅卷已完成，等待成绩发布”） |
| 操作入口 | 派生 `actionLabel` | 已发布“查看成绩详情 ›”；未发布“查看处理进度 ›” |

> 满分与单条记录发布时间当前 `StudentResult` 未提供，列表不展示满分（不通过前端拼接）；单场详情页在已发布时可通过 `examDetail` 补充满分，见 `A2_4_SCORE_DETAIL.md`。

## 3. 后端状态 → 页面展示

| 后端状态 | 前端阶段码 | 徽标 | 卡片内容 | 点击去向 |
|---|---|---|---|---|
| `releaseStatus=PUBLISHED` 且 `totalScore` 有效、`hasManualQuestions=false` | `PUBLISHED_PURE` | 已发布（`state-ready`） | 真实总分 + 成绩已发布 + 查看成绩详情 | `pages/score-detail/score-detail?recordId=` |
| `releaseStatus=PUBLISHED` 且 `totalScore` 有效、`hasManualQuestions=true` | `PUBLISHED_MIXED` | 已发布 | 同上 | `pages/score-detail/score-detail?recordId=` |
| `releaseStatus!=PUBLISHED`、`gradingStatus=PENDING_MANUAL` | `WAITING_MANUAL` | 待阅卷（`state-wait`） | 等待教师阅卷 + 主观题需评分说明，无分数 | `pages/result/result?recordId=` |
| `releaseStatus!=PUBLISHED`、`gradingStatus=GRADING` | `GRADING` | 阅卷中（`state-progress`） | 部分主观题已评分，无分数 | `pages/result/result?recordId=` |
| `releaseStatus!=PUBLISHED` 且 `gradingStatus=COMPLETED` 或 `releaseStatus=READY` | `WAITING_RELEASE` | 待发布（`state-progress`） | 阅卷已完成，等待成绩发布，无分数 | `pages/result/result?recordId=` |
| 其他未发布/状态缺失，或 `PUBLISHED` 但分数缺失 | `NOT_OPEN` | 成绩尚未开放（`state-wait`） | 保守提示“成绩尚未发布，请稍后查看”，不显示 0 分 | `pages/result/result?recordId=` |

> 后端若不能区分待阅卷与待发布（`gradingStatus` 缺失），前端按 `NOT_OPEN` 保守显示“成绩尚未开放”，不自行推测。

## 4. 分页、刷新与状态处理

- 分页大小固定 10（`PAGE_SIZE = 10`），请求 `api.history(page, 10)`。
- 首屏/重新进入：`onShow` 调用 `loadFirst({ keepData: false })`，显示 loading；成功后以第 1 页结果**替换** `records`，重置 `page=1`、`total`、`hasMore`。
- 下拉刷新：`onPullDownRefresh` 调用 `loadFirst({ keepData: true })`，成功后替换数据；失败且已有数据时保留旧列表并 `wx.showToast('刷新失败，请稍后重试')`；无数据时进入首屏错误态。
- 加载更多：`onReachBottom` 或按钮触发 `loadMore()`；请求下一页并按 `recordId` 去重合并；依据 `pageData.total` 与累计条数（或返回条数与 `size`）计算 `hasMore`，当前页为空或累计达到总数即结束。
- 加载更多失败：保留已加载记录，显示错误文案与“重试加载”按钮，可再次重试。
- 空列表：展示 `state-view` 空态“暂无成绩记录”，说明未发布成绩也会保留记录。
- 首屏错误：展示错误态与重试按钮；401 由 `utils/request.js` 统一清会话并跳登录。
- 过期响应：通过 `_requestSeq` 丢弃非当前请求的结果，避免下拉刷新与加载更多互相覆盖。

## 5. 点击与防重复

`openRecord(event)` 读取 `data-id` 找到记录：

- 已发布 → `nav.navigateTo(this, 'record-' + recordId, '/pages/score-detail/score-detail?recordId=...')`；
- 未发布 → `nav.navigateTo(this, 'record-' + recordId, '/pages/result/result?recordId=...')`。

`utils/nav.js` 对同一 `key` 在 300ms 内加锁并在完成/失败回调后释放，覆盖快速连点与返回路径。

## 6. 视觉与兼容

- 状态徽标颜色：`state-ready`（已发布，绿）、`state-progress`（阅卷中/待发布，蓝）、`state-wait`（待阅卷/未开放，灰黄）；未发布不使用灰色 0 分卡片。
- 页面使用既有全局样式与 `state-view` 组件，无横向溢出；四档尺寸截图与边界检查均 PASS。
- 保留原有历史入口与“错题本/学习记录”占位入口，不扩展 A2-5 范围。

## 7. 验证证据

| 验证 | 结果 | 证据 |
|---|---|---|
| 前端自动化 `verify-v11-a2-4.js` learning-center 用例 | 8/8 PASS（分页去重、加载更多、下拉刷新替换、刷新失败保留、空态、首屏错误重试、加载更多失败重试、点击分流与防重、onShow 重置、401） | `automated-results.json` |
| 真实 HTTP | 学生本人 history 返回 A/B/G/C/D 共 5 条，未交卷 U 不出现，未发布记录保留且分数 null；分页 `page/size` 生效且页间不重复；其他学生/教师/未登录权限边界正确 | `http-a2-4.json` checks 51–52、54–56、60–62 |
| 真实 UI 主流程 | 5 条真实记录；A/D 显示真实分数，B/G/C 显示空串而非 0；区分待阅卷/阅卷中/待发布；已发布进成绩详情，未发布进结果页 | `ui/ui-a2-4.json` checks 4–6、13、29、40 |
| 四档尺寸 | 成绩中心 5 条真实记录展示与布局检查 PASS | `ui/ui-size-*.json`、`ui/*/01-learning-center-scores.png` |