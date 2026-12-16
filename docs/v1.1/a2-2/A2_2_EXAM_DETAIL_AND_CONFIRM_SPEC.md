# 考易通 EasyExam V1.1 A2-2 考试详情与确认页规格说明

- 适用页面：`pages/detail/detail`、`pages/exam-confirm/exam-confirm`
- 共享逻辑：`utils/exam-flow.js`、`utils/api.js`、`utils/request.js`、`utils/auth.js`、`utils/format.js`
- 原则：状态以真实后端 `StudentExamDetail.state` 为准；前端提示不替代后端校验。

---

## 1. 考试详情页 `pages/detail/detail`

### 1.1 路由与数据加载

- 路由：`/pages/detail/detail?examId={examId}`（保留历史入口与 `examId` 参数名，兼容旧版 `examId` 传入方式）。
- `onLoad` 校验 `examId`（缺失/非法转受控参数错误）；统一 `requireLogin()` 登录守卫。
- 调用真实 `GET /api/student/exams/{examId}` → `StudentExamDetail`。
- `onShow` 静默刷新当前考试状态：失败时保留已加载详情并在页面内显示 `refreshError` 与重试，不清空已展示内容。
- 已交卷（`SUBMITTED`）且存在真实 `recordId` 时，调用既有 `GET /api/student/exam-records/{recordId}/result` **仅读取** `releaseStatus/gradingStatus`；不展示具体分数、不在未发布时把入口写成查分。

### 1.2 页面内容

- Hero：考试名称、真实状态标签、所属课程 · 试卷。
- 状态卡：当前状态标题、说明文字、状态左侧色条（wait/ready/progress/done/ended）。IN_PROGRESS 时展示后端返回的剩余时间与答题截止时间。
- 考试信息：所属课程、试卷名称、开始时间、截止时间、考试时长、答题截止（后端 `deadline`，未生成时显示「未生成」）、题目数量、试卷总分、服务端时间。字段缺失时显示明确缺省（如「时长未提供」「题量未提供」「总分未提供」「课程信息未提供」），不虚构。
- 考试说明：后端 `description`，为空时展示受控缺省文案。
- 考试规则：静态规则列表，明确服务端时间为准、每人一份有效答卷、答题截止计算、答案保存在服务端、交卷/超时锁定、成绩由后端计算与发布规则。
- 底部提示：当前状态仅作提示，是否可开始/超时/成绩开放均由后端真实规则校验。
- **不展示题型分布**：后端详情 DTO 不提供可靠题型分布字段，前端不自行推断题目内容。

### 1.3 详情页状态与操作矩阵

| 后端真实状态 | 状态卡标题 | 主按钮 | 次按钮 | 行为 |
|---|---|---|---|---|
| `NOT_STARTED` | 尚未开始 | 尚未开始（禁用） | 刷新考试状态 | 展示开考时间；不提供进入确认/开始入口 |
| `AVAILABLE` | 当前允许参加 | 前往考试确认（可用） | 无 | `navigateTo /pages/exam-confirm/exam-confirm?examId=`；**不直接调用 start** |
| `IN_PROGRESS` | 考试进行中 | 继续答题（有 recordId 可用；无 recordId 禁用「答题记录异常」） | 刷新考试状态 | `recordId` 存在时 `navigateTo /pages/answer/answer?recordId=&examId=` |
| `SUBMITTED` 且 `resultStatusChecked` 且 `isPublished` | 已交卷 | 查看结果（recordId 存在；否则「查看历史记录」） | 查看历史记录 | 主按钮进 `result?recordId=`，次按钮进 `history` |
| `SUBMITTED` 且已核对但未发布（待阅卷/待发布） | 已交卷 | 成绩尚未开放/待阅卷/待发布（禁用） | 查看历史记录 | 不显示分数；不提供可查分入口 |
| `SUBMITTED` 且结果状态读取失败 | 已交卷 | 查看成绩状态（recordId 存在则可用） | 查看历史记录 | 说明“成绩开放状态暂无法确认，可进入结果页由后端按发布规则展示” |
| `SUBMITTED` 且结果状态核对中 | 已交卷 | 已交卷（禁用） | 查看历史记录 | 文案“正在核对成绩开放状态” |
| `ENDED` | 考试已结束 | 考试已结束（禁用） | 返回考试大厅 | 显示结束时间与不可参加原因 |
| 未知状态 | 当前不可参加 | 不可参加（禁用） | 刷新考试状态 | 受控提示 |

- 所有跳转前仍由后端在实际请求时校验权限与状态；例如 409 冲突时确认页按真实错误展示。
- 详情加载失败：`buildLoadError` 统一建模。404「考试不存在或不可见」/403 无权访问不可重试；其他网络/5xx 可重试；错误页提供「返回考试大厅」（移动端与平板均完整显示按钮文字，见 A2-2-UI-02）。

---

## 2. 考试确认页 `pages/exam-confirm/exam-confirm`

### 2.1 路由与内容

- 路由：`/pages/exam-confirm/exam-confirm?examId={examId}`；缺 `examId` 时展示受控错误「缺少考试参数」而不是崩溃或发请求。
- `onLoad` 统一 `requireLogin()`；调用真实 `GET /api/student/exams/{examId}` 获取最新详情，不依赖详情页缓存状态。
- 页面内容：
  1. Hero：考试确认、考试名称、课程 · 试卷 · 当前状态。
  2. 状态卡：同详情状态语义（确认页文案针对“确认/开始/恢复”）。
  3. 考试信息：所属课程、试卷名称、开始时间、截止时间、考试时长、答题截止、服务端时间、题目数量、试卷总分。
  4. 考试须知：服务端时间校验、一份有效答卷/恢复原记录、截止时间取「开始 + 时长」与结束时间较早者、服务端保存/超时锁定、后端计算与发布规则。
  5. 重要操作提示：点击才会调用后端开始接口、使用后端记录编号进入答题、连点仅一次有效开始；结果不确定时不视为开始，显式重试由后端恢复已有记录、不重复创建。
  6. 操作区与底部提示（以服务端返回的答题截止时间为准）。

### 2.2 状态与按钮（确认页）

| 后端真实状态 | 主按钮 | 次按钮 | 行为 |
|---|---|---|---|
| `NOT_STARTED` | 尚未开始（禁用） | 重新核对状态 | 重新拉取详情；不调用 start |
| `AVAILABLE` | 确认并开始考试 | 返回考试详情 | 主按钮触发唯一开始流程 |
| `IN_PROGRESS` | 继续答题 | 返回考试详情 | 点击后仍调用真实 `startExam`，由后端恢复同一 `recordId`（不是前端伪造跳转） |
| `SUBMITTED` 已发布 | 查看结果 | 返回考试大厅 | 跳 `result?recordId=`；不调用 start |
| `SUBMITTED` 未发布 | 成绩尚未开放（禁用） | 返回考试大厅 | 不显示分数 |
| `SUBMITTED` 读取失败/核对中 | 查看成绩状态 / 已交卷（禁用） | 返回考试大厅 | 由结果页后端规则兜底 |
| `ENDED` | 考试已结束（禁用） | 返回考试大厅 | 不调用 start |
| 未知 | 不可参加（禁用） | 返回考试大厅 | 受控提示 |

### 2.3 开始考试流程

1. 用户点击主按钮 → `confirmStart()`。
2. **连点锁**：`if (this._submitLock || this.data.submitting) return`；同步设置 `_submitLock = true` 与 `submitting = true`，按钮进入 loading/禁用。
3. 仅调用一次真实 `api.startExam(this.data.examId)`（`POST /api/student/exams/{examId}/start`，无请求体）。
4. 成功响应校验后端真实 `data.recordId`（与 `data.examId`）：
   - 不自行生成 `recordId`；
   - 设置 `getApp().globalData.examListDirty = true`（通知大厅/分类页下次显示刷新）；
   - `wx.redirectTo('/pages/answer/answer?recordId={recordId}&examId={examId}')`，替换确认页栈，防止返回重复提交；
   - 缺少有效 `recordId` 时不跳转，展示受控错误。
5. 失败：清 `_submitLock` 与 `submitting`，按 `classifyStartError` 分支展示错误卡，不跳转、不误报成功。
6. **不自动重试、不自动重复创建**：断网/超时/5xx 时不静默重发；用户可显式点击「重试开始考试」，后端对已有进行中记录幂等返回同一 `recordId`；或点击「返回考试详情」重新核对状态。
7. 已交卷记录不会再命中 start 成功分支；若页面状态过期（例如外部已交卷）则由后端 409 兜底，前端展示真实冲突并允许重新核对，不创建新记录。

### 2.4 异常分支矩阵

| 错误 | 判定依据 | 展示/操作 |
|---|---|---|
| 401 | `statusCode=401` | 由 `utils/request.js` 统一清会话并单次 `reLaunch` 登录；页面仅收尾 loading/submitting，不重复弹错、不跳答题 |
| 403 | `statusCode=403` | 错误卡「无权访问该考试 / 无权参加」，不可重试；可返回大厅；不展示考试数据 |
| 404 | `statusCode=404`（详情） | 「考试不存在或不可见」受控错误；不可重试；返回大厅 |
| 409 尚未开始 | 后端消息包含「尚未开始」 | 分类 `not_started`：展示「无法开始考试：考试尚未开始」；允许重新核对状态与返回大厅 |
| 409 已结束 | 消息包含「已结束」 | 分类 `ended`：展示后端消息；允许重新核对/返回 |
| 409 已交卷 | 消息包含「已交卷」 | 分类 `submitted`：展示「本场考试已交卷」；提供重新核对状态；若已有 recordId 且成绩开放可查看结果；不自动新建记录 |
| 409 超时自动交卷 | 消息包含「超时」或「自动交卷」 | 分类 `timeout`：展示「考试已超时，系统已自动交卷」；可查看结果/刷新核对/返回；不继续答题 |
| 409 其他（未发布/已关闭/快照缺失/无题目） | 其余 409 | 分类 `closed/snapshot/empty/conflict`：展示后端真实消息；允许重新核对与返回大厅 |
| 5xx | `statusCode>=500` | 分类 `server`：「服务暂不可用」+ 显式重试入口；不自动跳转 |
| 断网/请求失败 | `error.network` 且非超时 | 分类 `network`：说明「开始结果未确认」+ 显式重试开始/返回详情；不误报成功 |
| 超时 | `error.timeout` | 分类 `timeout_request`（请求超时）：说明网络超时、开始结果未确认；提供显式重试/返回；不自动重复创建 |
| 400/参数错误 | 其他 4xx/参数校验 | 分类 `bad_request/unknown`：受控错误 + 返回大厅；记录错误日志 |
| redirect 失败 | `wx.redirectTo` fail | 受控错误提示，不重复调用 start |

---

## 3. 时间与状态边界测试矩阵（依据真实后端规则）

| 场景 | 预期行为 | 验证结果 |
|---|---|---|
| 开考前（`now < startTime`） | 列表 `NOT_STARTED`；详情/确认禁用；真实 start 409「考试尚未开始」且不创建记录 | HTTP 18/18 含真实未开始 start 409；真实 UI 详情/确认 83 禁用；页面自动化 PASS |
| 到达开考时间（`startTime <= now < endTime`） | `AVAILABLE`；详情只进确认页；确认真实 start 200 并返回真实 recordId | HTTP 测试数据 85 最初 `AVAILABLE`；真实 UI 首次开始生成 recordId=663 并进 answer；自动化 PASS |
| 考试进行中（有 `IN_PROGRESS` 未超时） | 列表/详情/确认显示「进行中」；点击继续答题调用 start 恢复同一记录 | 真实 UI 85 从确认页开始后详情转 `IN_PROGRESS`；84 修复回归 start 恢复同一 recordId=664；HTTP 验证同记录不重复创建 |
| 到达截止时间（`now > deadline`） | 后端 `deadline=min(start+duration,end)`；paper/save/start 自动交卷并 409「考试已超时，系统已自动交卷」 | 后端既有 `StudentExamTimeoutTest` 覆盖（未改后端）；前端 409 timeout 分支由页面自动化构造真实语义覆盖；真实 UI 未篡改系统时钟 |
| 已交卷（`SUBMITTED`/`TIMEOUT_SUBMITTED`） | 详情/确认不调用 start；只读 result 发布状态；未发布不显示分数 | 真实 UI examId=1 已发布：主按钮查看结果且无分数泄漏；examId=84 外部交卷后旧确认页触发 409 并重新核对显示已发布；自动化覆盖未发布/读取失败 |
| 考试结束（无记录且 `now >= endTime`） | `ENDED`；详情/确认禁用并说明不可参加；start 409「考试已结束」 | HTTP 真实已结束 start 409；四档尺寸截图 examId=83 未开始、既有已结束考试截图/列表分类；自动化 PASS |
| 考试不存在/不可见 | detail 404 受控错误；确认页参数缺失/404 受控错误 | 真实 UI examId=999999 详情/确认 404；缺 examId 受控错误；自动化 PASS |
| 无权限 | 教师 Token 调学生接口 403，确认页/大厅显示无权/错误，不泄露考试数据 | 真实 UI 403 场景 PASS；HTTP 403 PASS |
| 成绩未开放 | result 200 但分数字段 null；review 409；详情/确认只显示待阅卷/待发布/成绩尚未开放，不显示分数 | 页面自动化覆盖 DTO 形态；既有 A2-PRE-1 后端真实 HTTP 证据沿用；真实库当前无人工题待发布记录（已在验收报告如实说明） |

---

## 4. 旧页面兼容要求与结果

- `pages/detail/detail` 继续接受 `examId`；旧入口（首页、学习中心、考试日历、历史列表等）行为保持可用。
- `pages/answer/answer` 未改动，仅依赖 `recordId` 恢复；确认页多传 `examId` 不影响现有逻辑。
- `pages/result/result`、`review`、`history` 未改动；真实 UI 使用 recordId=664（result 0 分）、recordId=1（result 80 分 / review 5 题）、recordId=663（answer 进行中）、history 29 条验证兼容，结果与 HTTP 对齐。
- 清除本地会话后未登录访问 `exam-confirm`、`exam-category`、`detail` 均被统一守卫重定向到登录页，页面栈为 `[login]`；重新真实登录后进入大厅 20/46，无路由循环。