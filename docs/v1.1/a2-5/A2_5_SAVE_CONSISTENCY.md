# A2-5 答案保存一致性与状态机设计

## 1. 保存队列模型

保存队列 `easyexam-miniprogram/utils/answer-saver.js#createAnswerSaver` 保持不变的核心约束并新增一致性保护：

| 参数 / 机制 | 默认 / 行为 |
|---|---|
| 防抖 | `debounceMs = 450`，连续输入只调度最后一次 |
| 并发 | 同一时刻仅允许一个 `PUT /answers` 在途；在途期间新输入进入 `dirty`，待当前请求结束后再调度 |
| 版本号 | 每道题每次草稿更新递增 `versionSeq`；请求记录发送时版本 |
| 自动重试 | 网络/超时/408/429/5xx 最多自动重试 `maxAutoRetries = 2` 次，退避 `retryDelayMs * attempts` |
| 不自动重试 | 400 / 401 / 403 / 404 / 409 直接进入 `error`，由页面处理受控错误 |
| 缺失回显保护 | 响应 `answers` 中缺少该题回显时转为 `error`（`MISSING_SAVED_ITEM`），不伪装保存成功 |
| 空内容同步 | `draft.valid=true` 且 `empty=true` 也会提交，用于清除服务端旧答案；`valid=false` 进入 `blocked`，不发请求 |
| 去重 | 相同 `serialized` 且已有 `dirty/saving/retrying/error` 条目不重复入队 |
| 页面关闭 | `dispose()` 置位后拒绝新草稿，取消定时器；在途响应返回后仍正确清理回调 |

## 2. 状态转换

```
idle --setDraft(valid)--> dirty --(debounce)--> saving
saving --响应包含本题回显且版本未变--> saved(条目移除) --> 页面 applySaved
saving --响应版本已过期(在途再次修改)--> 不处理旧响应，新草稿保持 dirty，随后重新保存
saving --网络/超时/408/429/5xx 且 attempts<2--> retrying --> dirty --> saving
saving --不可重试或超过次数--> error
saving --响应缺失本题回显--> error(MISSING_SAVED_ITEM)
任意 --setDraft(invalid)--> blocked
error / dirty --retryPending()--> dirty(attempts=0, 立即调度)
```

- `onStateChange(questionId, state, info)` 驱动页面答题卡与保存条状态。
- `onSaved(questionId, savedItem, data)` 仅在版本匹配且响应完整时触发，页面才更新 `selectedAnswer`/`savedAnswered`/`answers` 等服务端事实字段。
- `onError(questionId, error)` 驱动页面 `saveState='error'` 与错误提示，草稿仍保留在队列与本地缓存中，不丢失内容。

## 3. 旧响应不覆盖新答案

关键不变量：**响应只能确认「发送时版本」的草稿，不能覆盖发送之后的新修改。**

```js
sent.forEach((sentItem) => {
  const current = entries[sentItem.id]
  if (!current || current.version !== sentItem.version || current.state !== 'saving') {
    // 在途期间用户又修改了该题：旧响应不能覆盖新草稿
    return
  }
  if (!byId[sentItem.id]) { /* 缺失回显 → error */ return }
  delete entries[sentItem.id]
  notify(sentItem.id, 'saved', { saved: byId[sentItem.id], response: data })
})
```

场景验证（`scripts/verify-v11-a2-5.js` 第 8、12 条）：

1. 发送 A 答案请求（版本 v1）在途；
2. 用户改选 B（版本 v2，条目被替换为新的 `dirty` 条目）；
3. v1 响应返回：`current.version !== v1`，忽略该响应，B 保持 `dirty/unsaved`；
4. 页面触发下一次保存（v2），服务端最终为 B，页面 `selectedAnswer` 为 B 且 `savedAnswered=true`。

## 4. 页面状态映射

`pages/answer/answer.js` 中 `onSaveStateChange(questionId, state, info)` 将保存器状态映射到题目 `saveState`，`answer-model.js#cardStateOf` 再映射到答题卡图标。页面在 `setData` 前调用 `decorateQuestion` 保持 `cardMark/cardLabel/cardState` 一致。

| 保存器事件 | 页面 `saveState` | 答题卡（有内容时） |
|---|---|---|
| `dirty` | `dirty` | `↑ 已作答未保存` |
| `retrying` | `retrying` | `↑ 已作答未保存`（等待重试） |
| `saving` | `saving` | `… 保存中` |
| `saved` | `saved`（由 `applySaved` 写服务端事实） | `✓ 已作答` / FILL `◐ 部分作答` |
| `blocked` | `blocked` | `△ 待完善`（MEDIA 失败附件优先 `!`） |
| `error` | `error` | `! 保存失败` |

## 5. 页面级一致性与租约

### 5.1 切题 / 离开 / 隐藏

- 切题（`prev/next/jumpTo`）前调用 `saver.flushNow()`，不丢当前题防抖中的修改。
- `onHide` 清定时器并 `flushNow()`。
- `onUnload` 先尝试 `flushNow()`，若仍有在途或待保存则保留租约，由在途结束回调释放；否则释放租约。
- 关闭页面后响应到达：`_unloaded` 为真时不再 `setData`，但队列正常结束。

### 5.2 同设备多页面实例写入租约

`utils/answer-session.js` 提供按 `u:<ownerId>:<recordId>` 隔离的租约：

| 函数 | 说明 |
|---|---|
| `claimLease(owner, recordId, token)` | 旧租约持有者在途时最多等待 1800ms；随后抢占，token 为页面实例唯一标识 |
| `holdsLease(...)` | 每次发送前与 `onShow` 检查 |
| `setLeaseInFlight(...)` | 页面通过 `onInFlightChange` 同步在途状态 |
| `releaseLease(...)` | 页面卸载且无待保存时释放；仅释放自己的 token |
| `canSend` | 保存器发送前调用 `!superseded && holdsLease()`；租约丢失返回 `WRITER_LOST`，旧页面停止发送、锁定并提示「考试已在其他页面打开」 |

验证：自动化第 22 条模拟双页面实例竞争，旧实例失去租约后不再发保存请求，也不覆盖新页面答案。

### 5.3 服务端冲突与锁定

| 响应 | 页面行为 |
|---|---|
| 200 保存成功 | 仅以服务端回显更新题目，`applySaved` 合并服务端答案、附件、计数 |
| 400 / 403 / 404 | 对应草稿转 `error`，显示服务端信息，不伪装成功；401 由统一请求层处理 |
| 409 保存（已交卷/超时） | 进入锁定态，停止保存，清理临时数据并跳转结果页 |
| 保存响应缺失本题 | 条目转 `error`，答题卡显示保存失败，不将 `savedAnswered` 置真 |

## 6. 重试入口

- 自动重试：仅网络/超时/408/429/5xx，最多 2 次。
- 手动/网络恢复重试：`retryPending()` 将所有 `error` 与 `dirty` 条目重置 `attempts=0`、清除 `error`、发出 `dirty` 通知并 `schedule(0)`；页面 `retrySave()` 与 `wx.onNetworkStatusChange` 恢复回调均改用它。
- `flushAll(maxRounds=8)` 供交卷前等待所有可保存草稿；仍有 `error/dirty` 时返回不 ok，由交卷流程弹出未保存确认，不会静默交卷。

## 7. 本地草稿缓存

页面在每次输入/保存状态变化时调用 `persistDraftCache()` 写入 `session.drafts[questionId]`，内容包含：

- `serverSerialized`：当前服务端答案指纹；
- `draftSerialized`：当前草稿指纹；
- `state`、`patch`、`updatedAt`。

保存器成功回显（`handleSaved` / `applySaved`）后移除该题草稿缓存；缓存仅在 `draftSerialized !== serverSerialized` 时保留，避免无意义写入。恢复阶段如何使用该基线见 `A2_5_RECOVERY_FLOW.md`。