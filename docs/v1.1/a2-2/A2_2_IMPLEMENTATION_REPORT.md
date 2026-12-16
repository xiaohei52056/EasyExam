# 考易通 EasyExam V1.1 A2-2 实现报告

- 阶段：V1.1 / A2-2（考试大厅与考前体验升级）
- 分支：`feature/v1.1-a2-student-exam`
- 开工基线：`7a1ce138226a7171e9fe842f67c0116ae6bbf683`（A2-1 PASS）
- 完成日期：2026-12-16
- 范围结论：仅实现学生端考试大厅、独立分类页、详情页升级、考试确认页与范围修复；**未修改后端业务代码/API/数据库结构，未引入新依赖，未开发七题型答题 UI、人工阅卷或成绩发布页面，未进入 A2-3。**

---

## 1. 实施前审计承接

编码前已完成 `A2_2_PRE_IMPLEMENTATION_AUDIT.md`，基于真实后端源码、学生端 API 契约与 A2-1 现有页面确认：

- 后端 `state` 仅 5 种：`NOT_STARTED / AVAILABLE / IN_PROGRESS / SUBMITTED / ENDED`；不存在“已结束”以外的独立状态，也不存在分类或搜索接口。
- `GET /api/student/exams` 是真实分页（`page/size`，size 夹取 1..50），固定按 `start_time ASC, id DESC`；前端只能在已加载真实数据上做客户端分类、搜索与概览，并必须标注数据范围。
- `POST /api/student/exams/{examId}/start` 是唯一开始入口：后端校验时间、状态、发布状态、记录归属并返回真实 `recordId`；同一学生同一考试只有一份有效记录，已存在 `IN_PROGRESS` 记录时按同一 `recordId` 恢复；对已交卷/已结束/未开始/超时返回 409 及真实业务消息。
- 详情 DTO 不含 `releaseStatus/gradingStatus` 与题型分布；已交卷时的成绩开放状态复用既有 `GET /api/student/exam-records/{recordId}/result` 读取，且不展示分数。
- 现有 `utils/api.js / request.js / auth.js / format.js` 可复用，不新增请求层。

---

## 2. 交付范围与实现摘要

| 任务书要求 | 实现结果 | 主要文件 |
|---|---|---|
| 升级考试大厅 `pages/hall/hall` | 保留五 Tab 路由与登录守卫；Hero 标题/问候/历史与日历入口；状态概览；六类客户端分类；客户端搜索；真实分页加载更多；下拉刷新；卡片字段与操作；空/筛选空/错误/加载更多失败状态；范围提示 | `pages/hall/hall.{js,json,wxml,wxss}`、`components/exam-browser/*`、`utils/exam-list.js` |
| 新增独立分类列表 `pages/exam-category/exam-category` | query `category` + `title` 归一化；复用 `exam-browser`；显示分类数据范围；返回大厅/刷新/下拉刷新；登录守卫；消费 `examListDirty` 自动刷新（A2-2-UI-01 修复） | `pages/exam-category/exam-category.{js,json,wxml,wxss}` |
| 升级考试详情 `pages/detail/detail` | 保留 `examId` 参数兼容；5 状态卡与真实字段；考试说明/规则；按钮分流（AVAILABLE 不再直接 start → 确认页；IN_PROGRESS → answer；SUBMITTED 按发布状态展示查看结果/历史）；静默刷新保留旧数据；错误重试 | `pages/detail/detail.{js,wxml,wxss}`、`utils/exam-flow.js` |
| 新增考试确认页 `pages/exam-confirm/exam-confirm` | 真实详情核对、考试须知、重要操作提示；连点锁；唯一调用 `api.startExam`；使用后端 `recordId/examId` `redirectTo` 既有 `answer`；401/403/404/409/5xx/断网/超时分支；409 刷新核对；不确定结果显式重试依赖后端幂等恢复 | `pages/exam-confirm/exam-confirm.{js,json,wxml,wxss}`、`utils/exam-flow.js` |
| 旧页面兼容 | `detail/answer/result/review/history` 路由与参数保持兼容；`answer` 只依赖 `recordId`，确认页多传 `examId` 不影响；`result/review/history` 未改 | 旧页面文件未改动 |
| 全局注册 | `app.json` 注册两个新页面（共 15 页）；`app.js` 新增 `globalData.examListDirty` | `app.js`、`app.json` |
| 缺陷修复 | A2-2-UI-01 分类页返回不刷新；A2-2-UI-02 768 平板按钮文字截断/分页换行；A2-2-UI-03 禁用按钮低对比 | `exam-category.js`、`detail.wxml/wxss`、`exam-confirm.wxml/wxss`、`exam-browser.wxss` |

---

## 3. 关键设计

### 3.1 共享数据与展示层

- **`utils/exam-list.js`（纯函数）**：分类定义 `all/notStarted/available/inProgress/submitted/ended`；`STATE_TO_CATEGORY` 仅映射后端真实 5 状态；`decorateExam` 只投影真实字段并生成卡片按钮语义；`filterExams` 对已加载列表做分类+关键词过滤；`mergeExamPages` 按 `examId` 去重；`buildScopeNote/buildSearchScope/buildListSummary/buildOverview` 生成统一口径文案。
- **`components/exam-browser`**：大厅、分类页共用的唯一列表实现，内部统一调用 `api.listExams(1, 20)`，不复制请求层。内部状态含 `_refreshing/_refreshPromise/_loadingMore/_seq`，防止快速连点、并发分页与过期响应覆盖；加载更多失败保留现有列表并提供独立 `retryLoadMore`；刷新失败保留旧数据并显示 `refreshError`；支持 `showOverview/showCategoryBar/showSearch` 配置。
- **`utils/exam-flow.js`（纯函数）**：`decorateDetail/decorateConfirm` 统一详情与确认页 5 状态映射；`applyResultStatus` 用既有 result 的 `releaseStatus/gradingStatus` 推导「已出分/待阅卷/待发布/成绩尚未开放」且不显示分数；`classifyStartError` 将 401/403/404/409（细分尚未开始/已结束/已交卷/超时/关闭/快照缺失/无题目）/5xx/断网/超时分类为受控错误模型；`buildLoadError` 仅 403/404 不可重试。

### 3.2 状态与发布规则

- 前端所有状态提示仅用于用户引导，是否允许开始、是否超时、成绩是否开放均由后端决定。
- 未开放成绩不在大厅卡片、详情、确认页泄漏分数；已交卷卡片/详情只使用既有 result 的 `releaseStatus/gradingStatus` 决定入口文案。
- `AVAILABLE` 在详情页只跳转 `pages/exam-confirm/exam-confirm`，唯一 `start` 调用点在确认页；成功入答题页的 `recordId` 必须来自后端 `start` 返回，禁止前端生成。

### 3.3 刷新联动

- 开始考试成功后 `app.globalData.examListDirty = true`。
- 大厅 `onShow` 消费脏标记并刷新列表，随后置 `false`；独立分类页 `onShow` 检测到脏标记时先 `refresh()` 但**不清除**标记，留给大厅 Tab 消费，避免大厅缓存陈旧（A2-2-UI-01 回归修复）。

---

## 4. 缺陷修复记录

| 编号 | 现象与根因 | 修复 | 独立提交 |
|---|---|---|---|
| A2-2-UI-01 | 从独立分类页进入确认页开始考试后返回，分类页仍显示已过期 `AVAILABLE` 卡片；根因分类页 `onShow` 只 `ensureLoaded()`，未检查 `examListDirty` | `pages/exam-category/exam-category.js` 的 `syncBrowserOnShow()` 检测 `examListDirty` 时调用 `browser.refresh()` 且不清标记；自动化增加断言 | `0c5f6c7` |
| A2-2-UI-02 | 768×1024 平板：微信 `button:not([size='mini'])` 默认固定宽度 184px，rpx 字体随 768 放大，导致「返回考试详情/返回考试大厅/刷新考试状态」等被截断；分页按钮长文案折成两行 | `detail/exam-confirm/exam-browser` 增加 `@media (min-width: 600px)` 规则：操作区 flex 居中、按钮 `width:auto; min-width:368rpx; white-space:nowrap`，回退按钮与分页按钮占满可用宽度；提高选择器优先级压过默认 button 宽度 | `5fda964` |
| A2-2-UI-03 | 375/390/430/768 未开始详情/确认页禁用主按钮「尚未开始」几乎白字白底；根因 `.btn[disabled]{opacity}` 未覆盖微信默认 `button[disabled]` 的背景/文字色 | `.detail-page .btn[disabled]`、`.confirm-page .btn[disabled]` 显式设置深蓝文字 `#3d67b5` + 浅蓝底 `#d6e4fb`，`opacity:1` | `5fda964` |

修复后均重新执行全量静态检查、44 项页面自动化、官方 wcc/wcsc 全量编译；受影响尺寸用真实微信开发者工具重新截图，修复前对照保存在 `docs/evidence/v11-a2-2/ui/defects/`。

---

## 5. 变更文件清单

| 类型 | 文件 |
|---|---|
| 新增代码 | `easyexam-miniprogram/utils/exam-list.js`、`utils/exam-flow.js`、`components/exam-browser/*`、`pages/exam-category/*`、`pages/exam-confirm/*` |
| 修改代码 | `easyexam-miniprogram/pages/hall/*`、`pages/detail/*`、`app.js`、`app.json` |
| 未改动 | 后端 Java / SQL / POM、`utils/api.js`、`utils/request.js`、`utils/auth.js`、`pages/answer/*`、`result/review/history`、`exam-calendar`、`home/learning-center/messages/profile`、A2-1 证据与文档、A2-PRE-1 文件安全机制 |
| 测试脚本 | `scripts/verify-v11-a2-2.js`、`verify-v11-a2-2-compiler.js`、`verify-v11-a2-2-http.js` |
| 文档与证据 | `docs/v1.1/a2-2/*`、`docs/evidence/v11-a2-2/*` |

---

## 6. Git 提交记录

| 提交 | 说明 |
|---|---|
| `d2a0d4b` | feat: upgrade student exam hall |
| `981d037` | feat: improve student exam detail |
| `0cda0d7` | feat: add exam category listing |
| `3fc35b4` | feat: add exam confirmation flow |
| `0c5f6c7` | fix: refresh exam category list after starting exam（A2-2-UI-01） |
| `5fda964` | fix: fix tablet button clipping and disabled button contrast（A2-2-UI-02/03） |
| `13b9b31` | test: add v1.1 a2-2 student exam coverage |
| 本文档所在提交 | docs: complete v1.1 a2-2 acceptance（含全部交付文档与真实 UI 证据；最终 HEAD 见交付回复） |

A2-1 基线提交 `7a1ce13` 及其上游提交未被改写、覆盖或合并。

---

## 7. 实施结论

A2-2 计划内的页面升级、新增页面、接口接入、异常处理、真实 DevTools UI 验收与四档尺寸视觉检查全部完成；共记录并修复 3 项 A2-2 范围缺陷，均经自动化与真实 UI 回归。未修改后端和数据库，未进入 A2-3。