# 考易通 EasyExam V1.1 A2-3 交卷与成绩展示报告

- 适用范围：`pages/answer/answer`、`pages/result/result`、`pages/history/history`
- 后端沿用：`POST /api/student/exam-records/{recordId}/submit`、`GET /result`、`GET /history`、`GET /review`（未修改）
- 结论：七题型手动交卷、超时自动交卷、重复点击保护、结果不确定核对、已交卷锁定与人工题待阅卷展示均已真实跑通。

---

## 1. 交卷前汇总与确认

`buildSubmitSummary()` 基于页面真实状态生成确认弹窗文案：

- 已作答题数（`savedAnswered=true`）与未作答题数；
- 未作答题号（仅本地也无有效内容的题）；
- 尚在保存队列中的题数（dirty/saving/error）；
- MEDIA 正在上传附件数、上传失败附件数；MEDIA 仅文字无附件会被标记为受阻；
- 本地校验 blocked 但已有输入内容的题数；
- 固定提示：交卷后答案锁定，不能再次修改。

手动交卷流程：

1. `manualSubmit` 先检查 `submitting/_submitLock/_finished`，防重复触发；
2. `wx.showModal` 标题“确认交卷”，用户确认后立即置 `_submitLock=true` 并停止计时；
3. `prepareAndSubmit(false)`：
   - 先等待在途上传，最长 4 秒（`waitForUploads(4000)`）；
   - 再 `saver.flushAll(8)` 保存所有可保存草稿（自动重试已同步消耗）；
   - 若仍有保存失败/脏数据，弹出二次确认“仍有答案未保存”，用户可“返回检查”或“仍要交卷”；
   - 最后 `doSubmit(false)` 调用真实 `POST /submit`。

## 2. 超时自动交卷

- 倒计时到 0 调用 `autoSubmit`：`_submitLock=true`，设置 `expired=true/locked=true`，停止计时；
- `prepareAndSubmit(true)` 等待上传最多 1.2 秒并 `flushAll(8)`，随后调用真实提交；
- 自动提交不弹手动确认；若网络失败，保留锁定状态并提示“重试交卷”，由后端幂等/超时状态机裁决；
- 超时后输入事件均被 `editableCurrent/editableMedia` 与锁定状态拦截。

## 3. 提交防重与幂等处理

| 场景 | 前端处理 | 后端语义（实测/既有测试） |
|---|---|---|
| 连续点击交卷/重复调用 | `_submitLock` + `data.submitting` 双锁；锁设置后第二次点击直接返回 | 前端只发一次有效请求 |
| 重复提交（如网络重试/多端） | 不主动重复创建记录；失败弹窗点击“重试交卷”按幂等重试 | 后端幂等返回既有结果，不重复评分、不改变状态（真实 HTTP 已验证） |
| 返回 409 | 设置 `_finished=true`、锁定并 `redirectTo` 结果页 | 已交卷/超时等冲突进入既有结果页 |
| 返回 401 | 交由统一认证处理（`request.js` 清理会话并跳登录） | Token 失效语义 |
| 成功 2xx | `_finished=true`，`redirectTo /pages/result/result?recordId=` | 状态落库；返回后答题页再次进入被 409 拦到结果页 |
| 网络/超时导致结果不确定 | **不直接报成功或失败**：先 `GET /result` 查询真实状态；若 `SUBMITTED/TIMEOUT_SUBMITTED` 则进入结果页；仍进行中则显示“交卷结果未确认，可按幂等重试” | 避免重复提交/重复评分 |

- 交卷成功后 `_finished=true`、`expired/locked` 锁定，返回/重进答题页被后端 409 引导至结果页，不能继续修改答案。
- 不修改后端考试记录生命周期；不使用客户端生成 `recordId`。

---

## 4. 交卷后成绩与待阅卷展示

### 4.1 真实状态

- 纯客观卷（SINGLE/MULTIPLE/JUDGE/FILL）：交卷后自动判分，`releaseStatus=PUBLISHED`，结果立即显示真实分数与统计。
- 含人工题卷（SHORT/MEDIA/CODE）：交卷后记录为 `gradingStatus=PENDING_MANUAL`、`releaseStatus=NOT_READY`；客观题已自动判分，人工题待教师阅卷；未发布前学生接口返回 `totalScore=null`、计数等为 `null`；`GET /review` 返回 409「成绩尚未开放」。

### 4.2 前端守卫

`result.js` 与 `history.js`：

```js
const scorePublished = raw.releaseStatus === 'PUBLISHED'
  && raw.totalScore !== null && raw.totalScore !== undefined
```

- `result`：
  - `scorePublished=false`：显示“待阅卷/待发布”标题、状态行（成绩状态/阅卷状态/发布状态）、成绩说明；隐藏分数、对错统计、答题详情入口（页面仅有“返回考试大厅/查看历史考试”）。
  - `scorePublished=true`：保持 A2-1/A2-2 原有分数与答题详情展示。
- `history`：
  - `scorePublished=false`：展示“待阅卷/待发布”标签与说明（`含人工阅卷题，待教师阅卷后发布成绩` 或 `成绩尚未发布，请等待教师发布`），不显示分数/空分/假 0 分；
  - 已发布记录正常展示分数与对错统计。
- 不将 `null` 渲染成 0 分；不展示虚假“自动判分完成”文案；不实现人工阅卷接口/页面/成绩发布接口。

---

## 5. 真实运行与数据库证据

### 5.1 真实 HTTP（`http-a2-3.json`，59/59 PASS）

- 七题型混合卷交卷成功：自动题完成、人工题待阅卷；重复交卷幂等。
- 未发布结果接口返回 200，但分数/对错计数全为 `null`；`review` 409。
- 交卷后保存答案 409、交卷后重新获取答题试卷 409。
- 历史考试包含已交卷记录且未发布分数为 `null`。
- 数据库 `exam_record` 状态与 `grading_status/release_status` 一致。
- FILL 全对 20 分发布；FILL 部分得分 5 分发布（题级 correctCount=0/wrongCount=2）。

### 5.2 真实微信开发者工具（390×844）

- `ui/ui-submit-390x844.json`（5/5 PASS）：recordId=681 交卷后跳转 `pages/result/result`；结果页 `scorePublished=false`、`pendingTitle=待阅卷`、`gradingText=待阅卷`、`releaseText=待发布`、`totalScore=null`、`gradingStatus=PENDING_MANUAL`、`releaseStatus=NOT_READY`；无“查看答题详情”按钮；历史页显示待阅卷且 `totalScore=null`；重新进入答题页被 409 引导至结果页。
- 截图：`18-answer-submit-zone.png`、`19-result-pending-top.png`、`20-result-pending-bottom.png`、`21-history-pending.png`。
- 四档尺寸均验证待阅卷结果页与历史页不展示分数（`ui/ui-size-*.json` 每档对应 3 张截图）。

### 5.3 数据库记录核对（`ui/ui-records-db.txt`）

| recordId | examId | 状态 | grading/release | DB 内部 objective/total | 学生接口表现 |
|---|---|---|---|---|---|
| 677 | 171（HTTP 创建待阅卷考试） | SUBMITTED | PENDING_MANUAL / NOT_READY | 10.00 / 10.00 | totalScore=null、待阅卷 |
| 680 | 173（UI 四档恢复用进行中考试） | IN_PROGRESS | PENDING_MANUAL / NOT_READY | 0.00 / 0.00 | 答题页可恢复 7 题与附件 |
| 681 | 174（UI 主流程交卷考试） | SUBMITTED | PENDING_MANUAL / NOT_READY | 30.00 / 30.00 | totalScore=null、待阅卷 |

> 表中 DB 内部字段仅用于证明后端落库一致；学生端 API 在 `NOT_READY` 时返回 `null`，前端绝不展示内部暂定分。

---

## 6. 限制与说明

- 未实现教师人工阅卷与成绩发布，相关能力属于后续阶段；本阶段不提前展示人工题分数。
- 真实 UI 的交卷确认弹窗通过 `mockWxMethod('showModal', {confirm:true,cancel:false})` 自动确认；重复点击保护与未保存二次确认由页面自动化（第 31–34 项）覆盖。
- 真实 UI 未篡改系统时钟触发真实倒计时归零；超时自动交卷由页面自动化覆盖，后端超时状态机由既有 `mvn test` 与回归保证。