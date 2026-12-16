# 考易通 EasyExam V1.1 A2-2 考试大厅规格说明

- 适用页面：`pages/hall/hall`、`pages/exam-category/exam-category`
- 共享组件：`components/exam-browser/exam-browser`
- 共享逻辑：`utils/exam-list.js`
- 数据来源：仅真实接口 `GET /api/student/exams?page=&size=20` 与已加载真实数据；无 mock、无假统计、无后端新增接口。

---

## 1. 页面结构

### 1.1 考试大厅（Tab 页）

自上而下：

1. **Hero 区**：标题「考试大厅」与简洁说明；真实登录用户问候（如「李同学」）；真实入口按钮「历史考试」「考试日历」「刷新列表」（`view` 按钮，不新增 TabBar）。
2. **状态概览卡片**（大厅展示，分类页隐藏）：基于已加载数据的可参加 / 进行中 / 已交卷计数；右上角与底部均标明数据范围。
3. **范围说明**：`当前展示已加载的 X 场考试（共 total 场）· 分类与搜索仅基于已加载数据，不代表全部考试。`（单场/全部加载时文案随真实 loaded/total 变化）。
4. **搜索框**：客户端关键词筛选；提示明确「搜索范围：当前已加载的 X 场考试」。
5. **分类筛选条**：横向 `scroll-view` chips，六类 + 「更多分类 ›」独立分类页入口。
6. **列表摘要 + 考试卡片列表**：卡片展示真实字段与操作。
7. **分页区**：加载更多 / 正在加载更多 / 重试加载更多 / 已显示全部 / 无更多；底部提示「下拉刷新将重新加载第一页」。
8. **状态区**：首屏加载 `state-view loading`、首屏失败 `state-view error`（可重试）、空列表、筛选/搜索空态（含「查看全部考试」/「清空搜索」按钮）。
9. **下拉刷新**：`enablePullDownRefresh`，刷新完成或失败均 `wx.stopPullDownRefresh()`。

### 1.2 独立分类页

- 路由：`/pages/exam-category/exam-category?category=<key>&title=<标题>`。
- `onLoad` 归一化 `category`（非法/缺失回退 `all`）与 `title`（缺失按分类 key 取默认标题）；`requireLogin()` 统一登录守卫。
- 复用 `#examBrowser`：`show-overview="{{false}}"`、`show-category-bar="{{false}}"`、`show-search="{{true}}"`。
- 顶部展示分类标题、返回大厅、刷新列表；下方显示范围提示、搜索、列表与分页、空/错状态。
- `onShow` 刷新规则：
  - 若 `getApp().globalData.examListDirty` 为 true：调用 `browser.refresh()`，**不把标记清 false**（留给大厅 Tab 消费）；
  - 否则调用 `browser.ensureLoaded()` 保留已加载列表。
- 从分类 chips 的「更多分类 ›」通过 `navigateTo` 进入，默认标题为「全部考试」。

---

## 2. 分类与筛选口径

| key | 展示标题 | 对应的真实后端 `state` |
|---|---|---|
| `all` | 全部考试 | 不过滤 |
| `notStarted` | 未开始 | `NOT_STARTED` |
| `available` | 可参加 | `AVAILABLE` |
| `inProgress` | 进行中 | `IN_PROGRESS` |
| `submitted` | 已交卷 | `SUBMITTED` |
| `ended` | 已结束 | `ENDED` |

- `STATE_TO_CATEGORY` 只覆盖后端真实 5 状态，不创造后端不存在的状态。
- 分类统计与列表均基于**当前已加载真实数据**；范围提示明确写出加载范围，例如「当前展示已加载的 20 场考试（共 46 场）」，不得描述为全库全量统计。
- 搜索：后端无搜索接口，前端对已加载数据的标题、课程/科目、试卷标题进行关键词包含匹配；空关键词不执行过滤；无结果时显示筛选空态与清空按钮。范围提示始终可见。

---

## 3. 分页、去重与并发保护

- 固定 `pageSize = 20`；首屏 `page=1&size=20`，加载更多依次 `page=2`、`page=3`…；`hasMore` 依据真实 `loaded < total` 与 `records.length > 0`。
- `mergeExamPages` 按 `examId` 去重，避免分页期间数据变化产生重复卡片。
- 并发控制：
  - `_refreshing / _refreshPromise`：重复刷新复用同一 Promise，不重复发请求；
  - `_loadingMore`：加载更多期间再次触发直接返回 `false`；
  - `_seq` 请求序号：刷新/切分类后过期响应被丢弃，不覆盖新状态；
  - 快速双击「加载更多」只生效一次（390 真实 UI 已验证：第一页 20 → 第二次翻页只加载一页到 40，第三次点击到 46）。
- 刷新：下拉刷新与刷新按钮重新加载第 1 页，清空旧列表再设置新结果；刷新失败时保留原有已加载数据并展示内联 `refreshError`，不把页面打空。
- 加载更多失败：保留已加载列表，在分页区显示独立 `moreError` 与「重试加载更多」，可单独重试 `page+1`。
- 空/无更多/失败均为独立状态，不互相覆盖。

---

## 4. 考试卡片

| 字段 | 来源 | 缺失处理 |
|---|---|---|
| 考试名称 | `record.title` | 必有；空则不渲染卡片标题文本 |
| 所属课程 / 试卷 | `subjectName` / `paperTitle` | 存在才展示，组合为副标题；均缺失隐藏副标题 |
| 开始时间 / 截止时间 | `startTime` / `endTime` | 用 `formatTime`；缺失显示「-」 |
| 考试时长 / 题量 / 总分 | `durationMinutes` / `questionCount` / `totalScore` | 存在才生成标签；缺失隐藏该标签，不虚构 |
| 当前状态 | `state` → 5 状态标签 | 按真实状态映射 |
| 成绩状态 | `releaseStatus/gradingStatus`（仅已交卷记录有值） | 未开放只显示「待阅卷 / 待发布 / 成绩尚未开放」，不显示任何分数 |
| 操作按钮 | `scoreAction()` 生成 | 详见下表 |

| 真实状态 | 卡片操作文案 | 跳转 |
|---|---|---|
| 可参加 `AVAILABLE` | 前往确认 | `/pages/detail/detail?examId={id}`（详情再进确认，不在卡片直接 start） |
| 进行中 `IN_PROGRESS` | 继续答题 | `/pages/answer/answer?recordId={recordId}&examId={examId}`（仅当后端返回真实 recordId） |
| 已交卷 `SUBMITTED` 且成绩已发布 | 查看成绩 | `/pages/result/result?recordId={recordId}` |
| 已交卷 `SUBMITTED` 且成绩未开放/无 recordId | 查看详情 | `/pages/detail/detail?examId={id}` |
| 未开始 / 已结束 / 其他 | 查看详情 | `/pages/detail/detail?examId={id}` |

说明：已结束卡片不提供进入考试入口；未开始卡片只进详情；已交卷未开放成绩不展示分数也不显示「查看成绩」误导入口。

---

## 5. 错误与空状态

| 场景 | 展示 | 操作 |
|---|---|---|
| 首屏加载中 | `state-view` loading「正在加载考试列表」 | 无 |
| 首屏失败（401 由请求层统一处理除外） | `state-view` error，标题/说明来自 `buildLoadError`（403/404 不可重试，其余可重试） | 「重新加载」 |
| 已加载但列表为空 | 空态：暂无考试 | 可下拉刷新/刷新按钮 |
| 分类/搜索无匹配（已加载数据无结果） | 筛选空态：无匹配考试 + 说明“仅基于已加载的真实考试” | 「查看全部考试」/「清空搜索」 |
| 刷新失败但已有数据 | 保持旧列表 + 内联错误提示 `refreshError` | 可在刷新按钮/下拉重新刷新 |
| 加载更多失败 | 保持旧列表 + `moreError` | 「重试加载更多」 |
| 无更多数据 | `pager-end`「已显示全部 X 场考试」 | 无 |

---

## 6. 真实运行验收摘录

- 390 真实登录会话下：大厅首屏 20/46，与真实 HTTP 一致；分类「可参加」2 场（84/85）；关键词「可参加」命中 1 场、空关键词显示空态；加载更多 20→40→46，并发双击仅生效一次；`onPullDownRefresh` 重新加载第 1 页并调用 `stopPullDownRefresh` 1 次；独立分类页 `category=available&title=可参加考试` 展示 2 场。
- A2-2-UI-01 修复回归：在分类页把 examId=84 从确认页真实点击开始后，进入 answer（recordId=664，5 题），返回详情显示 `IN_PROGRESS`，返回分类页自动刷新为 `available=0 / inProgress=2`，过期卡片移除且 `examListDirty` 仍为 true；回到大厅后消费标记并刷新 20/46。
- 四档视觉：375/430/768 三档各 23 张真实截图与 23 次布局边界审计（每档 412 个元素检查，0 越界），无横向滚动、TabBar 不遮挡内容、卡片不溢出、空状态居中合理。