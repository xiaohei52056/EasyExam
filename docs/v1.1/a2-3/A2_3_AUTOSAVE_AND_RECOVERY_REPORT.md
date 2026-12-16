# 考易通 EasyExam V1.1 A2-3 自动保存与恢复报告

- 核心模块：`easyexam-miniprogram/utils/answer-saver.js`、`pages/answer/answer.js`、`utils/answer-model.js`
- 结论：自动保存、切题/离开前 flush、失败重试、新旧请求防覆盖、真实离开恢复与倒计时均已实现并通过自动化、真实 HTTP 与真实微信开发者工具验证。

---

## 1. 自动保存队列（`answer-saver.js`）

### 1.1 参数

| 参数 | 值 | 说明 |
|---|---|---|
| `debounceMs` | 450ms | 连续输入合并为一次保存，不逐键请求 |
| `maxAutoRetries` | 2 | 仅网络/超时/408/429/5xx 自动重试，最多 2 次 |
| `retryDelayMs` | 1200ms × attempt | 退避间隔 |
| 可重试判定 | `network`/`timeout`/408/429/≥500 | 400/401/403/404/409 等 4xx 不自动重试 |
| 并发模型 | 全局单请求在途（`inFlight`） | 同一时刻最多一个 `PUT /answers` 请求 |
| 版本保护 | 每题全局递增 `version` | 请求发出时记录 `sentVersion`；返回时若题目已有新版本，旧响应不覆盖新草稿、不把它标成已保存 |
| 去重 | 同题相同 `serialized` 且仍为 dirty/saving/retrying/error | 不重复入队，避免无效请求 |
| 最终兜底 | `retryQuestion` / `retryFailed` / `flushAll(maxRounds=8)` | 手动重试与交卷前等待所有可保存草稿 |

### 1.2 状态机

- 页面模型保存态：`idle` → `dirty` → `saving` →（成功）`saved` / `idle` 或（失败）`retrying` → `dirty`/`error`；本地校验不通过为 `blocked`；过期/锁定不发请求。
- 答题卡显示态（`cardStateOf`）：
  - `saving`/`dirty` → 保存中 `…`（优先于已作答）
  - `error` → 保存失败 `!`（优先于已作答）
  - `savedAnswered=true` → 已作答 `✓`
  - 否则 → 未作答 `○`
  - `blocked` 保持未作答（或未保存）不伪装已作答。
- 保存成功仅依据后端 `answers[]` 中该题 `answered` 更新 `savedAnswered`；不以本地输入推测服务端已保存。

### 1.3 页面接入

- 每次输入/语言选择/附件状态变化 → `model.decorateQuestion()` → `buildSaveDraft()` → `saver.setDraft(qid, draft)`。
- `onHide`：停止本地计时，若未交卷/未过期则 `saver.flushNow()`，尽量避免离开时丢最后输入。
- `onUnload`：标记 `_unloaded`、停止计时、未锁定则 `flushNow()`，随后 `saver.dispose()`。
- 切题 `jumpTo`/上一题/下一题/答题卡跳题：当前题有草稿则 `flushNow()` 后切换，不丢失输入。
- 保存状态回调更新顶部 banner：
  - 空闲：`答案会自动保存`
  - 保存成功：`已保存 HH:mm:ss`（`saveBannerState='saved'`）
  - 保存中/重试：`正在保存...`/`保存失败，正在自动重试...`
  - 失败：展示“保存失败”与“重试保存/全部重试”入口；不把失败显示成已保存。
- 网络失败保留本地草稿；恢复网络后可手动重试或重新输入触发保存。
- 400 本地可修正错误（如 SHORT 字数不足、FILL 超长、MEDIA 仅文字）转 `blocked`，展示具体原因而不发送请求。

---

## 2. 恢复设计

- 页面只通过 `GET /api/student/exam-records/{recordId}` 恢复，无本地草稿缓存兜底。
- 恢复映射：

| 数据 | 恢复来源 | 页面字段 |
|---|---|---|
| 旧三题型 | `selectedAnswer` | `options[].checked`、`selectedAnswer` |
| FILL | `answerJson.blanks` 按 `no` 匹配 | `fillBlanks[].value`、`fillFilledCount/fillFull/fillPartial/fillStatusText` |
| SHORT | `answerText` | `textAnswer`、`textLength`、`shortTip` |
| MEDIA | `answerText`、`attachments[]`、`answerJson.attachmentKeys` | `mediaText`、`attachments[]`（状态 `bound`）、`mediaActiveCount` |
| CODE | `answerText`、`answerJson.language` | `codeText`、`codeLanguage`（校验白名单）、`languageOptions[]` |
| 进度 | `answeredCount/unansweredCount` | 顶部统计与答题卡状态 |
| 时间 | `remainingSeconds` | `countdownEndAt = Date.now()+remaining*1000`，重新 tick |

- 恢复后自动启动倒计时；重新进入时按后端剩余时间计算，不沿用上次页面时间。
- 已交卷/超时记录重新进入答题页：后端返回 409 或 status 非 `IN_PROGRESS`，前端禁用输入并跳转既有结果页。
- CODE 历史语言不在当前允许列表时置空并标记 `codeLanguageInvalid`，避免提交非法语言或伪造选项。

---

## 3. 倒计时与超时

- 本地每秒 tick 更新 `remainingSeconds/countdownText/urgent`（≤300 秒高亮）。
- `onHide` 停止本地 interval，`onShow` 在未过期/未提交时重启；`onUnload` 清理。
- 本地到 0 触发 `autoSubmit`：设置过期/锁定、停止计时、等待在途上传（1.2s）、`flushAll`、调用真实提交接口；即使自动提交失败也锁定输入并由后端状态机最终裁决。
- 倒计时仅作为 UI 提示，服务端截止时间/权限为最终权威；后端超时提交由既有 `mvn test` 与 HTTP 兼容回归覆盖。

---

## 4. 验证证据

| 验证 | 结果 | 证据 |
|---|---|---|
| `answer-saver` 防抖合并、串行保存、版本保护 | PASS | `automated-results.json` 第 13 项 |
| 网络/5xx 自动重试 2 次后 error，400/409 不重试 | PASS | 第 14 项 |
| blocked 不发送、手动重试、flushAll 消耗重试 | PASS | 第 15 项 |
| 答题页加载恢复七题型（含 FILL/MEDIA/CODE/时间） | PASS | 第 18 项 |
| SINGLE/MULTIPLE/JUDGE 保存与切题状态 | PASS | 第 19 项 |
| FILL 切题保留、原样空格、部分/全部状态、保存与清除 | PASS | 第 20 项 |
| SHORT 字数提示、空答清除、人工题不显示判分 | PASS | 第 21 项 |
| CODE 语言/缩进/特殊字符/清空/恢复/保存 | PASS | 第 22 项 |
| 真实 HTTP：真实离开后重新获取试卷恢复七题型答案与 MEDIA 绑定 | PASS | `http-a2-3.json` |
| 真实 HTTP：重复保存幂等（answer_record 每题一行） | PASS | `http-a2-3.json` |
| 真实 DevTools 390×844：离开 `reLaunch` 后重进 `answer?recordId=681`，七题型答案、附件、答题卡全部恢复 | PASS | `ui/ui-flow-390x844.json` 第 26–27 项、`15-answer-restored-single.png`～`17-answer-card-restored.png` |
| 四档尺寸：恢复 7 题作答与答题卡全 answered | PASS（4/4 档） | `ui/ui-size-*.json` |

---

## 5. 边界与限制

- 自动保存不会把本地输入直接标记为服务端成功；所有展示的“已保存/已作答”来自真实保存响应。
- 交卷前 `flushAll(8)` 仅同步消耗自动重试并等待在途批次；若仍存在失败/阻塞，手动交卷会弹出二次确认，自动交卷则按后端已保存答案提交并锁定。
- 真实 UI 未物理断开网卡/篡改系统时钟；网络异常、重试与超时分支由自动化 mock 覆盖，真实 HTTP 覆盖服务端 409/超时状态机兼容。
- 未引入本地离线队列或 IndexedDB 持久化；断网后页面内草稿保留，退出页面后以服务端已保存数据为准。