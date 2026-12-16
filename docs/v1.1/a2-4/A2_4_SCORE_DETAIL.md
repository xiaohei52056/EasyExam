# 考易通 EasyExam V1.1 / A2-4 单次考试成绩详情页实现说明（score-detail）

> 文件：`easyexam-miniprogram/pages/score-detail/score-detail.{js,json,wxml,wxss}`（本阶段新增）
> 路由：`pages/score-detail/score-detail?recordId={recordId}`
> 注册：`easyexam-miniprogram/app.json` 的 `pages` 数组已新增 `pages/score-detail/score-detail`
> 接口：复用 `GET /api/student/exam-records/{recordId}/result`；已发布时补充 `GET /api/student/exams/{examId}`；**未新增后端接口**
> 证据：`docs/evidence/v11-a2-4/automated-results.json`、`http-a2-4.json`、`ui/ui-a2-4.json`

## 1. 页面定位与入口

为学生提供单场考试成绩的完整概览：在成绩中心点击已发布记录进入；在已发布结果页点击“查看成绩详情”进入；也可从已发布历史答题详情页的返回链路回到成绩中心。

- 路由仅接收 `recordId`，页面不接收分数、状态或答案参数。
- 同一份代码同时服务纯客观题考试与含人工题考试，且兼容未发布状态。

## 2. 加载与门禁

1. `onLoad` 保存 `recordId`、初始化 `_requestSeq` 与导航锁。
2. `onShow` 校验登录后调用 `loadDetail()`；下拉刷新同样重新请求后端。
3. 先请求 `api.getResult(recordId)`，用 `stageOf(raw)` 判断是否已发布：
   - 已发布且 `raw.examId` 存在：再请求 `api.examDetail(raw.examId)` 补充满分（`examDetail.totalScore`）与考试时间窗（`startTime` / `endTime`）；补充接口失败时降级为不显示满分/时间窗“未提供”，不影响真实总分和分项展示（401 走统一登录跳转）。
   - 未发布：**不调用 `examDetail`**，直接按未发布状态渲染。
4. 后端未发布时 `totalScore/objectiveScore/subjectiveScore/correctCount/wrongCount/unansweredCount` 均为 `null`，前端仅在 `published === true` 时展示这些字段；不使用前端求和/推算。

## 3. 已发布状态展示

| 区块 | 展示项 | 字段来源 | 展示规则 |
|---|---|---|---|
| Hero | 考试名称、总分 / 满分、成绩状态“成绩已发布” | `examTitle`、`totalScore`、`examDetail.totalScore` | 后端提供满分时显示 `/ 满分`；否则只显示总分 |
| 考试信息 | 考试名称 | `examTitle` | 始终展示 |
| 考试信息 | 考试时间 | `examDetail.startTime` 至 `examDetail.endTime` | 真实提供时按 `YYYY-MM-DD HH:mm 至 YYYY-MM-DD HH:mm` 展示；未提供显示“未提供” |
| 考试信息 | 交卷时间 | `submitTime` | 格式化为 `YYYY-MM-DD HH:mm` |
| 考试信息 | 题目数量 | `questionCount` | 后端提供时显示“N 题” |
| 考试信息 | 成绩发布状态 | `releaseStatus` | 徽标“已发布” |
| 成绩概览 | 总分 | `totalScore` | 仅已发布展示，不重新计算 |
| 成绩概览 | 满分 | `examDetail.totalScore` | 补充成功时展示 |
| 成绩概览 | 客观题得分 | `objectiveScore` | 后端提供且已发布时展示 |
| 成绩概览 | 人工题得分 | `subjectiveScore` | 仅 `hasManualQuestions===true` 且数值有效时展示；纯客观考试不出现该行 |
| 成绩概览 | 正确 / 错误 / 未作答 | `correctCount` / `wrongCount` / `unansweredCount` | 各自为有效数字时展示，否则该行隐藏 |
| 成绩说明 | 后端计算说明、混合考试人工评分说明 | 派生 | 纯客观不显示混合说明 |
| 操作 | 查看历史答题详情、返回成绩中心、返回考试大厅 | 路由 | 已发布时显示“查看历史答题详情” |

> 页面不显示教师内部阅卷数据（评分细则、参考答案规则、阅卷人 ID、存储路径等），仅展示后端发布后的学生可见字段。

## 4. 未发布状态展示

| 真实后端条件 | 前端状态 | 页面显示 |
|---|---|---|
| `gradingStatus=PENDING_MANUAL` | `WAITING_MANUAL` | 徽标“待阅卷”，标题“等待教师阅卷”，说明需教师评分后查看 |
| `gradingStatus=GRADING` | `GRADING` | 徽标“阅卷中”，标题“教师正在阅卷”，说明部分主观题已评分 |
| `gradingStatus=COMPLETED` 或 `releaseStatus=READY` | `WAITING_RELEASE` | 徽标“待发布”，标题“阅卷已完成，等待成绩发布”，说明教师尚未开放成绩 |
| 状态缺失/异常 | `NOT_OPEN` | 徽标/标题“成绩尚未开放” |

未发布页面：

- 仅展示考试名称、提交状态、交卷时间、题目数量（后端提供时）、成绩发布状态；
- 以“成绩尚未开放”提示卡明确说明“当前不展示总分、分项得分、标准答案与教师评语”；
- 提供“返回成绩中心 / 返回考试大厅 / 刷新状态”按钮，不提供历史答题详情入口；
- WXML 未发布分支不包含分数/分项/对错统计节点，也无灰色 0 分卡片。

## 5. 错误与交互

- 403：“无权查看该考试成绩详情” + 重新加载 / 返回成绩中心；
- 404：“考试记录不存在或无权访问” + 重新加载 / 返回成绩中心；
- 409：展示后端业务消息（如“尚未交卷”）+ 重新加载 / 返回成绩中心 / 返回考试大厅；
- 网络/5xx：展示错误与重试；
- 401：`utils/request.js` 清会话并 `reLaunch` 登录页，页面停止渲染旧数据；
- 缺 `recordId`：直接显示“缺少考试记录编号”错误态，不发起请求；
- 防重复：页面跳转统一走 `utils/nav.js`（300ms 锁 + complete/fail 释放）；请求序号丢弃过期响应。

## 6. 验证证据

| 验证 | 结果 | 证据 |
|---|---|---|
| 前端自动化 `verify-v11-a2-4.js` score-detail 用例 | 5/5 PASS（已发布混合完整展示与导航、纯客观隐藏人工分项、未发布三状态无分数且不调用 examDetail、404/409/网络/重试、401） | `automated-results.json` |
| 真实 HTTP | D 发布后 result 返回 75.5/客观 30/主观 45.5/题目数 7，examDetail 满分 90 与时间窗；未发布 result 分数 null；越权 404、未登录 401、教师 403 | `http-a2-4.json` checks 27/30/33/36/39–40/54–56 |
| 真实 UI 主流程 | A 详情 30/30、客观 30、无人工分项、3 题；D 详情 75.5/90、客观 30、人工 45.5、7 题、正确 4/错误 3/未作答 0；原生返回结果页与重新进入正常；动态记录发布后详情刷新为真实成绩 | `ui/ui-a2-4.json` checks 13–17、28、39 |
| 四档尺寸 | 已发布详情首屏/底部截图与边界检查 PASS | `ui/ui-size-*.json`、`ui/*/07-score-detail-published.png`、`08-score-detail-bottom.png` |