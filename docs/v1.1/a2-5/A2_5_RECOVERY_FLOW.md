# A2-5 考试恢复流程设计（含小程序重启）

## 1. 恢复目标

在以下场景下保持作答连续、服务端优先、不重复或丢失答案：

1. 答题页切到后台再回来；
2. 从首页/大厅再次进入同一场进行中考试；
3. 小程序被关闭并重新打开（冷启动）；
4. 网络短暂异常后重试；
5. 考试记录已交卷/已超时/无权/不存在时安全收敛。

## 2. 本地会话缓存结构

模块：`easyexam-miniprogram/utils/answer-session.js`

| 存储键 | 内容 | 版本 |
|---|---|---|
| `easyexam_a2_5_record_v1:u:<ownerId>:<recordId>` | 当前题号、标记、草稿基线、examId、更新时间 | `SESSION_VERSION = 1` |
| `easyexam_a2_5_active_v1:u:<ownerId>` | 最近活跃的进行中记录指针（`recordId` / `examId`） | 1 |
| `easyexam_a2_5_lease_v1:u:<ownerId>:<recordId>` | 同设备页面实例写入租约（token / inFlight） | 1 |

安全边界：

- 只保存过程恢复信息与未保存草稿，**不保存 JWT、密码、标准答案或评分结果**；
- 按标准化 owner（`u:<userId|username>`）+ `recordId` 隔离，切换学生账号不串数据；
- 带 schema 版本；`loadSession()` 对损坏 JSON、版本不符、归属不符做探测并返回 `corrupt:true`，随后清空；
- `auth.clearSession()` 调用 `clearAllTemp()` 清理所有 `easyexam_a2_5_` 前缀键。

## 3. 服务端优先的恢复算法

入口：`pages/answer/answer.js#loadPaper()`，依赖 `GET /api/student/exam-records/{recordId}`。

```
1. 发起 getRecord(recordId)；同一记录并发调用复用 _loadInFlight，只发一次请求
2. 校验 recordId 一致性（RECORD_MISMATCH 受控失败）
3. 若 status 存在且 !== IN_PROGRESS：
     清理本地临时数据 → 跳转结果页（不重新打开为答题状态）
4. 归一化七题型题目（normalizeQuestion），每题的 savedAnswered 等服务端事实保持权威
5. loadSession(owner, recordId, questions) 读取本地缓存
6. 恢复标记：仅对当前试卷内且本地 marks=true 的题目设置 marked=true（不计入答案）
7. 恢复本地未保存草稿（逐题）：
     仅当 cached.serverSerialized === 当前服务端题目指纹 且
            cached.draftSerialized !== 服务端指纹 且
            applyRestorePatch 后重新序列化结果 === cached.draftSerialized
     才应用补丁，saveState='dirty'（已恢复本地未保存草稿，等待自动保存）
     否则丢弃该草稿（不覆盖更新后的服务端答案）
8. 恢复当前位置：currentQuestionId 存在且在当前试卷中优先；否则回退合法 currentIndex；再否则第 0 题
9. applyServerClock(paperData, resetBaseline=true) 按服务端时间/deadline 计算剩余时间
10. setupSaver()；汇总答题卡；将清洗后的会话与当前状态写回本地
11. rememberActive(owner, recordId, examId)：登记活跃记录，供小程序重启后首页恢复
12. setData 渲染答题页；若有恢复草稿，显示「已恢复考试：服务端已保存 N 题，本地未保存草稿 M 题待同步」；
    否则显示「已恢复考试进度与剩余时间（服务端已保存 N 题）」
```

### 3.1 两种恢复结果

| 场景 | 本地草稿基线 | 结果 |
|---|---|---|
| 服务端答案未变，本地有未同步草稿 | 基线一致，草稿指纹不同 | 显示草稿为 `dirty/unsaved`，自动进入保存队列并同步服务端 |
| 服务端答案已被更新（他端/前次保存回显） | 基线不一致 | 丢弃本地旧草稿，完全采用服务端答案 |
| 本地草稿与服务端相同 | 指纹相同 | 不保留草稿，显示服务端状态 |
| 缓存损坏/版本不符/归属不符 | — | 清理并返回空会话（`corrupt:true`），正常从服务端恢复 |
| 本地缓存缺失 | — | 正常从服务端恢复，无报错 |

## 4. 小程序重启恢复入口（首页卡片）

`pages/home/home.js`：

- `onShow()` 在 `loadData()` 完成后调用 `checkResumeExam()`。
- 读取 `session.getActive(owner)`；无活跃指针不请求接口，不显示卡片。
- 有指针时调用 `api.getRecord(active.recordId)` 校验真实状态：
  - `status === IN_PROGRESS`：展示 `.resume-card`（标题、剩余时间、已保存题数/总题数、继续按钮），点击 `goResumeExam()` 进入 `/pages/answer/answer?recordId=...&examId=...`；
  - `status !== IN_PROGRESS`（已交卷/已超时）：`clearRecord(owner, recordId)` 清理会话与活跃指针，不显示卡片；
  - 404/403/409：清理本地上下文，不显示卡片；
  - 401：交给统一登录处理；
  - 网络异常：保留本地指针与草稿，显示「继续上次未结束的考试」离线卡片（剩余 `--:--`），点击进入答题页后再走真实恢复/重试流程。

## 5. 重新进入与切后台同步

- `answer.onShow()`：若已过期/已提交/完成/无试卷直接返回；若租约已丢失转 `handleSuperseded()`；否则重启计时器并调用 `resyncOnShow()`。
- `resyncOnShow()`：重新 `GET /records/{id}` 获取最新服务端状态与剩余时间，更新服务端时钟基准并同步服务端已保存题目（仍遵守服务端答案优先），用于切后台期间其他端保存/交卷后的收敛；403/404/409 走对应收敛分支。
- `retryLoad()`：加载失败后恢复按钮重新抢占租约并重新加载。

## 6. 异常分支收敛表

| 错误 / 状态 | 页面处理 | 本地缓存 |
|---|---|---|
| 401 | 统一登录处理 | 保留（登录失效不等于考试失效） |
| 403 无权访问记录 | 受控错误态「无权访问该考试记录」，返回大厅 | `clearRecord(owner, recordId)` |
| 404 记录不存在 | 受控错误态「考试记录不存在」，返回大厅 | `clearRecord(owner, recordId)` |
| `RECORD_MISMATCH` | 受控错误态「考试记录校验失败」，返回大厅 | `clearRecord(owner, recordId)` |
| `status !== IN_PROGRESS` | 清理并跳转结果页 | `cleanupTemp()` 清理当前记录临时数据与活跃指针 |
| 409（加载/保存） | 进入已交卷/已超时锁定，跳转结果页 | `cleanupTemp()` |
| 网络/超时 | 保留本地草稿，显示网络横幅与重试加载按钮 | 保留 |
| 500 等 | 受控错误态与重试按钮 | 保留 |

## 7. 已交卷后的临时数据清理

`cleanupTemp()` 在以下时点执行：加载返回非进行中状态、409 处理、交卷成功进入结果页、首页发现活跃记录已不在进行中。清理范围包括本地会话、活跃指针、保存器、恢复提示定时器，不影响其他记录。

## 8. 验证对应

- 自动化 `scripts/verify-v11-a2-5.js`：第 4、5、10、13、14、15、16、17、18、23、25、26 条覆盖缓存隔离/损坏、基线校验、服务端优先、草稿恢复、小程序重启恢复入口、异常处理、MEDIA 恢复与清理。
- 真实 UI 主流程 `scripts/verify-v11-a2-5-ui.js`：第 3–7、14–19 条覆盖真实服务端恢复、标记、答题卡跳题、首页恢复卡片与点击返回；截图 01–07。
- 证据：`docs/evidence/v11-a2-5/automated-results.json`、`docs/evidence/v11-a2-5/ui/ui-a2-5.json`。