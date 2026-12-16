# A2-5 答题卡与七题型保存状态设计

## 1. 目标

答题卡不再只区分「已答/未答」，而是反映每道题在本地与服务端的真实保存状态，并提供本地待检查标记、题号跳转、前后题与当前题滚动定位。答题卡不参与成绩计算，也不改变服务端答案。

## 2. 七题型范围

| 题型 | 作答控件 | 已保存判定来源 | 部分作答判定 |
|---|---|---|---|
| SINGLE | 单选选项 | 服务端返回 `answer` 非空 | 无 |
| MULTIPLE | 多选选项 | 服务端返回非空选项集合 | 无（选中不足/全选均属完整输入） |
| JUDGE | 对/错 | 服务端返回 `answer` 非空 | 无 |
| FILL | 逐空输入框 | 所有空均有有效内容 | 至少一个空有效、仍有空为空 |
| SHORT | 多行文本 | 服务端 `savedAnswered=true` | 无 |
| MEDIA | 附件 + 文字说明 | 服务端保存成功（至少一个已绑定附件或文字说明满足服务端规则） | 无 |
| CODE | 语言选择 + 代码文本 | 服务端保存成功（非空代码） | 无 |

题型实现位于 `easyexam-miniprogram/utils/answer-model.js`，题型常量与 `normalizeQuestion` 未改变后端协议，仅扩展前端状态推导与本地恢复补丁。

## 3. 答题卡状态机（卡片图标）

`CARD_MARKS` 定义 7 个状态图标：

| 状态 key | 图标 | 文案 | 触发条件（按优先级从上到下） |
|---|---|---|---|
| `error` | `!` | 保存失败 | `saveState === 'error'`；或 `saveState === 'blocked'` 且 MEDIA 存在失败附件 |
| `blocked` | `△` | 待完善 | `saveState === 'blocked'`（如 MEDIA 必填条件未满足、题目配置缺失等本地无法提交） |
| `saving` | `…` | 保存中 | `saveState === 'saving'` |
| `unsaved` | `↑` | 已作答未保存 | `saveState` 为 `dirty/retrying` 且当前题目有可提交内容（`coarseMeaningful`）；或未保存且本地已有内容但尚未进入保存状态 |
| `saving` | `…` | 待保存 | `saveState` 为 `dirty/retrying`，但当前无有效作答内容（空内容待同步清除） |
| `partial` | `◐` | 部分作答 | 已保存（`savedAnswered=true`）且题型为 FILL 且 `fillPartial=true` |
| `answered` | `✓` | 已作答 | 已保存（`savedAnswered=true`），含 MEDIA/CODE/SHORT 已保存 |
| `unanswered` | `○` | 未作答 | 无服务端保存且本地无有效内容 |

> 说明：`dirty/retrying` 且本地有内容时显示「已作答未保存」而不是「保存中」，避免和真实请求在途混淆；请求实际在途时由保存器通知 `saveState='saving'`，显示「保存中」。

## 4. 答题卡八项图例

`pages/answer/answer.wxml` 的 `.card-legend` 固定渲染 8 个 `.legend-item`：

1. `✓` 已作答
2. `◐` 部分作答
3. `↑` 已作答未保存
4. `…` 保存中
5. `!` 保存失败
6. `△` 待完善
7. `○` 未作答
8. `⚑` 已标记待检查

答题卡按钮同时展示该状态图标 `.card-mark`，若该题被标记则额外显示 `.card-marked-tag`（`⚑`）。

## 5. 题目标记（本地辅助）

- 标记是**本地过程辅助信息**，不进入服务端答案、不计分、不随答案保存请求发送。
- 题头 `.q-mark-btn` 点击调用 `toggleMark()`，文案在「⚐ 标记」与「⚑ 已标记」之间切换，样式类 `marked` 控制高亮。
- 标记只改变 `marked` 布尔值，不改变答案内容、`answeredCount`、`unansweredCount` 或保存状态。
- 标记保存在 A2-5 会话缓存（`marks` 字段），按学生与 `recordId` 隔离；`answer-model.js` 的 `normalizeQuestion` 保留 `marked` 布尔字段；登出（`auth.clearSession`）或考试结束清理临时数据时移除。

## 6. 跳题与滚动定位

- 题号点击：答题卡每个 `.card-item` 绑定 `jump`，`jumpTo(index)` 先 `flushNow()` 保存当前题草稿，再切换 `currentIndex` 并更新 `current`。
- 前后题：`prev()` / `next()` 复用同一路径，在首尾禁用。
- 重新打开答题卡：`cardScrollId = 'card-item-' + currentIndex`，WXML `scroll-view` 使用 `scroll-into-view="{{cardScrollId}}"` 自动滚动到当前题；从缓存恢复当前题时同时恢复 `currentQuestionId` 与 `currentIndex`。
- 答题卡汇总 `.card-sub-text` 由 `buildCardSummary(questions)` 统一生成（已保存 / 部分作答 / 未作答 / 已标记计数文案），页面不自行拼接。

## 7. 七题型恢复补丁

为支持本地草稿与服务端答案一致性比较，`answer-model.js` 新增并导出：

| 函数 | 作用 |
|---|---|
| `serializeServerComparable(q)` | 生成仅包含可提交答案字段的稳定字符串指纹（忽略标记、保存态、临时附件路径） |
| `buildRestorePatch(q)` | 提取当前题目可恢复的答案交互补丁（选项/空值/文本/CODE 语言/附件键等） |
| `applyRestorePatch(q, patch)` | 把补丁应用到服务端题目，不直接修改 `savedAnswered` 等服务端事实字段 |
| `normalizeAttachments(list)` | 仅保留 `status === 'bound'` 且 `fileKey` 非空的服务端附件 |

## 8. 兼容性

- 未改变 `GET /api/student/exam-records/{recordId}`、`PUT /api/student/exam-records/{recordId}/answers` 的请求字段与响应字段。
- V1.0 题型（仅单选/多选/判断）在 `cardStateOf` 下仍得到 `answered`/`unanswered`/`unsaved` 等状态，不依赖 FILL/MEDIA/CODE 专属字段。
- 旧答题页交互入口（选择、填空、上传、交卷）保持原绑定名与主要 DOM 类，仅扩展状态展示与恢复逻辑。