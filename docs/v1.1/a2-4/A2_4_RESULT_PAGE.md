# 考易通 EasyExam V1.1 / A2-4 考试结果页实现说明（result）

> 文件：`easyexam-miniprogram/pages/result/result.{js,json,wxml,wxss}`
> 路由：`pages/result/result?recordId={recordId}`
> 接口：`GET /api/student/exam-records/{recordId}/result`；仅已发布时补充 `GET /api/student/exams/{examId}`
> 证据：`docs/evidence/v11-a2-4/automated-results.json`、`http-a2-4.json`、`ui/ui-a2-4.json`

## 1. 页面定位与入口

学生交卷后进入结果页；成绩中心中点击未发布记录进入本页查看真实处理进度。页面只接受 `recordId` 路由参数，**不读取路由、缓存或客户端存储中的任何分数**，所有展示均来自后端最新响应。

- 交卷成功后携带 `recordId` 跳转本页（`pages/answer` 交卷流程）。
- 成绩中心未发布记录 → `pages/result/result?recordId=`。
- 已发布记录的“查看成绩详情” → `pages/score-detail/score-detail?recordId=`；“查看答题详情” → `pages/review/review?recordId=`。

## 2. 数据加载流程

1. `onLoad` 记录 `recordId`，初始化请求序号 `_requestSeq` 与导航防重锁 `_navLocks`。
2. `onShow` 校验登录后调用 `loadResult()`；`onPullDownRefresh()` 重新调用并结束下拉动画。
3. 每次加载先清空 `result` 与旧错误，再请求 `api.getResult(recordId)`。
4. 用 `utils/score.js` 的 `stageOf(raw)` 判定发布状态：
   - 仅当 `releaseStatus === 'PUBLISHED'` 且 `totalScore` 为有效数字时视为已发布；
   - 已发布且存在 `examId` 时再请求 `api.examDetail(examId)` 补充满分与考试时间窗；该补充请求失败时降级为不展示满分，不影响真实总分展示（401 由统一层处理）；
   - 未发布时**不请求 `examDetail`**。
5. 请求序号不一致的过期响应直接丢弃，避免快速切换或重入时旧响应覆盖新状态。

## 3. 四种成绩状态与保守分支

| 前端状态 | 后端真实条件 | 页面展示 | 明确不展示 |
|---|---|---|---|
| 状态 A `PUBLISHED_PURE` | `releaseStatus=PUBLISHED`、`hasManualQuestions=false`、分数有效 | 考试名称；总分 / 满分；成绩状态“已发布”；交卷时间；后端提供时展示正确题数；成绩说明；查看答题详情、查看成绩详情、返回考试大厅、返回成绩中心 | 人工题得分等未返回分项 |
| 状态 B `WAITING_MANUAL` | `releaseStatus!=PUBLISHED`、`gradingStatus=PENDING_MANUAL` | 考试名称；提交状态（已交卷/超时交卷）；交卷时间；徽标“待阅卷”；标题“等待教师阅卷”；说明“主观题需要教师评分，完成后才能查看成绩。”；返回考试大厅、返回成绩中心、刷新状态 | 总分 0、满分推算、未评分题得分、标准答案、教师评语、正确率、答题详情入口、成绩详情入口 |
| 阅卷中 `GRADING` | `releaseStatus!=PUBLISHED`、`gradingStatus=GRADING`（部分人工题已评分） | 状态“阅卷中”、标题“教师正在阅卷”、说明部分题已评分需完成全部阅卷并发布后查看；其余同上 | 同上（不泄漏已评客观分/部分主观分） |
| 状态 C `WAITING_RELEASE` | `releaseStatus!=PUBLISHED` 且 `gradingStatus=COMPLETED` 或 `releaseStatus=READY` | 徽标“待发布”；标题“阅卷已完成，等待成绩发布”；说明“教师尚未开放成绩，请稍后查看。”；其余同上 | 总分、人工题得分、标准答案、教师评语、答题详情/成绩详情入口 |
| 状态 D `PUBLISHED_MIXED` | `releaseStatus=PUBLISHED`、`hasManualQuestions=true`、分数有效 | 真实总分 / 满分；已发布；交卷时间；后端提供时展示正确题数；混合考试说明；查看答题详情、查看成绩详情、返回按钮 | 无 |
| `NOT_OPEN`（保守分支） | 未发布但状态字段缺失/异常，或 `PUBLISHED` 但 `totalScore` 缺失 | 统一显示“成绩尚未开放”，不展示任何分数与详情入口 | 分数、答案、评语 |

> 页面 WXML 使用 `wx:if="{{result.published}}"` 双分支渲染：未发布分支模板中不存在 `.result-score` / `.result-full` 元素，也不渲染正确题数行。

## 4. 交互与跳转

- 已发布：`openReview()`、`openScoreDetail()` 均先校验 `canViewReview` / `canViewScoreDetail`，再经 `utils/nav.js` 的 `nav.navigateTo` 防重复点击。
- 返回：`goHall()` 使用 `switchTab` 回考试大厅；`goLearningCenter()` 回学习中心（成绩中心）。
- 未发布：仅提供返回考试大厅、返回成绩中心与“刷新状态”（重新请求后端并清空旧视图）。
- 错误态：按 HTTP 状态显示受控文案并给出“重新加载 / 返回考试大厅 / 返回成绩中心”：
  - 403：“无权查看该考试记录”；
  - 404：“考试记录不存在或无权访问”；
  - 409：展示后端业务消息（如“尚未交卷”）；
  - 网络/5xx：展示加载失败并允许重试；
  - 401：由 `utils/request.js` 清理会话并 `reLaunch` 登录页，页面不展示旧数据。

## 5. 兼容性与安全约束

- 兼容 V1.0 纯客观题记录、V1.1 纯客观题与 V1.1 含人工题记录：响应结构一致，差异仅由 `hasManualQuestions`、`gradingStatus`、`releaseStatus` 与分数字段驱动。
- 未发布不请求 `examDetail`，不将 `null` 转为 `0`，不显示灰色 0 分卡片。
- 页面重新进入（`onShow`）重新请求后端，不用客户端旧成绩覆盖最新状态（真实 UI 已用动态记录验证 待阅卷 → 待发布 → 已发布）。
- 不展示教师内部字段；后端保证未发布时 `totalScore/objectiveScore/subjectiveScore/correctCount/...` 返回 `null`。

## 6. 验证证据

| 验证 | 结果 | 证据 |
|---|---|---|
| 前端自动化 `verify-v11-a2-4.js` result 用例 | 7/7 PASS（A 加载与满分补充、onShow 重载、B 不调用 examDetail、C 无分数、D 混合、403/404/409/网络/缺参、401 跳转） | `automated-results.json` |
| 真实 HTTP 状态隔离 | B/G/C/READY/U 的 result 分数字段均 null 且无答案评语泄漏；D 发布后 75.5/90、A 30/30 | `http-a2-4.json` checks 27/30/33/36/39/53 |
| 真实 UI 主流程 | 待阅卷、阅卷中、待发布无分数 DOM；A/D 已发布结果正确；原生返回与重新加载正常 | `ui/ui-a2-4.json` checks 7–17、33–41 |
| 四档尺寸 | 375×667 / 430×932 / 768×1024 结果页待阅卷、待发布、已发布截图与边界检查均 PASS | `ui/ui-size-*.json`、`ui/{375x667,430x932,768x1024}/` |