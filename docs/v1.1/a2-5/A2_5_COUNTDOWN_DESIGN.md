# A2-5 倒计时恢复与超时交卷设计

## 1. 目标

- 倒计时以**服务端时间**为唯一权威：页面刷新、切后台、小程序重启后按 `deadline` 与剩余时间恢复，不重置、不因本地时钟回拨而增加。
- 倒计时归零触发自动交卷，并保证**不重复交卷、不重复评分**；最终是否超时仍由 Spring Boot 后端判定。
- 修复真实 HTTP 排查中发现的「超时自动交卷被事务回滚」后端缺陷。

## 2. 服务端时间校准

页面状态（`pages/answer/answer.js`）：

| 字段 | 含义 |
|---|---|
| `_clockOffsetMs` | 服务端时间戳与本地时间戳之差（`serverTime - Date.now()`） |
| `_deadlineMs` | 服务端截止时间（毫秒时间戳，由 `deadline` 解析；缺失时由 `serverTime + remainingSeconds*1000` 推导） |
| `_lastTickLeft` | 最近一次可见剩余秒数，用于单调不增保护 |
| `_lastTickAt` | 最近一次 tick 的本地时间戳（只作记录） |

核心函数：

- `parseServerTime(value)`：兼容后端日期字符串/时间戳解析，解析失败返回 `null`，不破坏现有基准。
- `applyServerClock(data, resetBaseline)`：加载/重新同步时更新 `_clockOffsetMs`、`_deadlineMs`，计算剩余秒数；`resetBaseline=false` 时若计算值大于 `_lastTickLeft` 则钳制为 `_lastTickLeft`。
- `computeServerRemaining()`：`Math.max(0, Math.ceil((_deadlineMs - (Date.now() + _clockOffsetMs)) / 1000))`。
- `calibrateFromServerTime(serverTime)`：提交/保存等响应携带服务端时间时校准偏移；仅在剩余时间未变大（容差 1 秒）时刷新展示。
- `tick()`：每 1000ms 计算一次；若 `left > _lastTickLeft` 则保持 `_lastTickLeft`（本地时钟回拨/校准抖动不延长可见倒计时）；`left <= 0` 清定时器并调用 `autoSubmit()`。
- 剩余 ≤ 300 秒时 `urgent=true`，页面切换紧急样式。

## 3. 恢复行为

| 场景 | 行为 |
|---|---|
| 首次进入 / 重新进入答题页 | `loadPaper()` 调用 `GET /records/{id}`，`applyServerClock(paperData, true)` 以服务端返回的 `serverTime`、`deadline`、`remainingSeconds` 重置基准，显示真实剩余时间（不重置为考试总时长） |
| 切后台再回来 | `onShow()` 重启 `startTimer()` 并 `resyncOnShow()` 重新同步服务端记录；期间到期的由后端在 GET 时自动超时交卷并返回 409，前端跳结果页 |
| 本地修改系统时间（回拨） | `_lastTickLeft` 单调保护使可见倒计时不增加；即使出现偏差，最终由后端 `deadline` 判定 |
| 本地修改系统时间（前拨） | 可见倒计时可能提前到 0，前端触发交卷；后端若尚未到 deadline 则以普通提交处理，不会错误标记超时 |
| 服务端返回已非 `IN_PROGRESS` | 清理临时数据并跳转结果页，不恢复答题 |

## 4. 超时自动交卷前端流程

```
tick() left <= 0
  → clearTimerOnly()
  → autoSubmit():
       _submitLock = true；expired=true；locked=true；横幅「时间到，正在保存并交卷...」
       prepareAndSubmit(true)
         → waitForUploads(1200ms) 等待在途附件上传（最长 1.2s，超时后继续）
         → saver.flushAll(8) 同步消耗可保存草稿
         → doSubmit(true):
              POST /api/student/exam-records/{id}/submit
              200 → _finished=true → goResult()
              409 → 后端已交卷/自动超时提交（幂等）→ goResult()
              401 → 停止并交给登录处理
              网络/超时 → GET /result 确认：
                  status=SUBMITTED/TIMEOUT_SUBMITTED → 进入结果页
                  未确认/请求失败 → 弹窗提示「交卷结果未确认」，提供「重试交卷」（后端幂等）
```

防重复机制：

1. `_submitLock` 同步置位：`autoSubmit()` 在锁存在时直接返回，重复 tick、重复点击均无效。
2. `doSubmit()` 检查 `_finished` 与 `_superseded`，已完成后不再发请求。
3. 前端收到 409 不视为失败，进入结果页；后端对重复提交/重复自动交卷幂等，不重复评分。
4. 手动交卷 `manualSubmit()` 与自动交卷共用 `prepareAndSubmit/doSubmit`；未保存错误仅在手动交卷时弹确认框，自动交卷超时后直接提交后端已保存答案。

## 5. 后端超时判定与事务修复

### 5.1 既有规则

- `gradeAndSubmit(record, now, timeout)`：`nowAfterDeadline` 为真时状态写 `TIMEOUT_SUBMITTED`，否则 `SUBMITTED`；成绩计算全部在 Spring Boot 内完成。
- 重复交卷/已交卷记录直接返回已有状态，不重新评分。
- 学生每次读取/保存/开始若命中 `deadline < now` 且记录仍 `IN_PROGRESS`，后端先自动交卷再以 409 拒绝继续作答。

### 5.2 A2-5 发现的真实缺陷

真实 HTTP 验证第 63 条发现：首次 `GET /records/{id}` 对已超时记录触发 `gradeAndSubmit(..., true)` 后抛出普通 `BusinessException(409)`，默认 `@Transactional` 对 `RuntimeException` 回滚，导致：

- 首次 GET 返回 409；
- 但数据库状态仍为 `IN_PROGRESS`，直到后续读取 result 才落库。

### 5.3 最小修复

| 文件 | 变更 |
|---|---|
| `easyexam-server/src/main/java/com/easyexam/common/ExamTimeoutSubmittedException.java`（新增） | 继承 `BusinessException`，仅标识「超时自动交卷后返回 409」 |
| `StudentExamService.java` | `start()` / `paper()` / `saveAnswers()` 改为 `@Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)`；三处超时 409 改抛 `ExamTimeoutSubmittedException` |
| `StudentExamServiceV11Test.java` | 新增 `timeoutAutoSubmitUsesNoRollbackException` 回归测试，断言异常类型与 `noRollbackFor` 声明 |

该修复未改变普通业务异常回滚语义、未改变评分规则、未新增迁移；修复后真实 HTTP 第 63 条验证：首次超时 GET 返回 409 后数据库立即为 `TIMEOUT_SUBMITTED`，随后保存被拒、不可重开、重复 GET 不重复交卷。

## 6. 验证对应

- 自动化 `verify-v11-a2-5.js` 第 19–21 条：服务端时间恢复、不因本地回拨增加、归零只交卷一次、重复点击无效、409/网络不确定幂等重查。
- 真实 HTTP `http-a2-5.json` 第 63 条：超时 409 自动交卷并持久化、保存被拒、不可重开、重复获取不重复交卷。
- 真实 UI 主流程（390×844）第 16、20 条与截图 `08-timeout-countdown.png`、`09-timeout-result.png`：真实模拟器倒计时归零 → 结果页 → 数据库 `TIMEOUT_SUBMITTED`、无重复记录。
- Maven 全量 `docs/evidence/v11-a2-5/mvn-test-summary.json`：236 tests / 0 failures / 0 errors。