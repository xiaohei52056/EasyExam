# 考易通 EasyExam V1.1 A2-2 真实 UI 补充验收记录

- 记录日期：2026-12-16
- 阶段：V1.1 / A2-2；分支 `feature/v1.1-a2-student-exam`；开工基线 `7a1ce138226a7171e9fe842f67c0116ae6bbf683`
- 目的：在真实微信开发者工具中补充记录 A2-2 大厅、独立分类页、详情、确认页、409/异常、旧页面兼容与四档尺寸的人工可追溯验收过程，作为 `A2_2_UI_ACCEPTANCE_REPORT.md` 的补充说明。
- 说明：本记录中的交互均由真实模拟器执行并截图；截图未使用浏览器模拟、代码绘制或合成图。

---

## 1. 执行前检查

| 检查项 | 实际结果 |
|---|---|
| 分支 / HEAD | `feature/v1.1-a2-student-exam`；开工时 `7a1ce138226a7171e9fe842f67c0116ae6bbf683`，工作区 clean；A2-1 文档和证据已提交且保持不动 |
| 工作区 | 开工 clean；A2-2 新增代码、测试脚本、文档与证据均未提交前先完成本轮验证 |
| A2-1 提交链 | `86a2110 → 3c5efa4 → 808e175 → 34e8365 → 7a1ce13` |
| 微信开发者工具 CLI | `D:\微信web开发者工具\cli.bat islogin` → `{"login":true}`；IDE server 20000；自动化端口 9420 |
| 后端 | `http://127.0.0.1:8080` 正常；验收过程中真实停止 PID 13664 后由脚本真实重启为 PID 9852（startupMs 21574），最终仍在监听 |
| 项目打开 | 微信开发者工具打开 `D:\vibe coding\EasyExam\easyexam-miniprogram`；AppID `wxa4c6d651463a521f`；SDK 3.18.2 |
| 真实账号 | 学生演示账号登录后页面显示「李同学 / student01 / 学生」；教师账号仅用于真实 403 权限测试；密码仅存在本地未入库的 `scripts/.env.local`，本文不记录 |

---

## 2. 真实运行环境

- 操作系统：Windows 本机（PowerShell 7.6.4 执行命令）；Node.js v22.23.2 用于自动化与证据采集。
- 微信开发者工具：真实桌面窗口最大化、显示比例 100%；通过真实机型菜单切换设备；`omni_device_use` 的 AX 元素确认设备栏文本变化。
- 后端：`easyexam-server` 运行中（最终 PID 9852），真实 MySQL 演示库；A2-2 未修改后端/数据库。
- 测试数据：通过教师真实 API 创建并发布 83/84/85 三场考试（`test-data.json`），不通过 SQL 伪造记录；83 全程未开始，84 经真实 UI 开始并由外部真实 HTTP 交卷（recordId=664，最终 SUBMITTED 已发布 0 分），85 经真实 UI 开始（recordId=663，采集时 IN_PROGRESS，截止 2026-12-16 19:15:55）。

### 2.1 四档尺寸与输出

| 尺寸 | DevTools 设备 | 逻辑窗口 | DPR / 状态栏 / 安全区 | PNG | 采集脚本 |
|---|---|---|---|---|---|
| 375×667 | Mac 13-inch and below | 375×599 | 2 / 20 / bottom 667 | 373×663 ×23 | `logs/a2-2-ui-size.js 375 667 375x667`（修复后重采） |
| 390×844 | iPhone 12/13 (Pro) | 390×753 | 3 / 47 / bottom 844 | 307×663 ×52 | `a2-2-ui-online/rest/conflict/errors/fix-regression/fix-390/tabs-compat` |
| 430×932 | iPhone 14/15 Pro Max | 430×834 | 3 / 54 / bottom 898 | 306×663 ×23 | `logs/a2-2-ui-size.js 430 932 430x932`（修复后重采） |
| 768×1024 | A2-1 768x1024（自定义） | 768×956 | 2 / 20 / bottom 1024 | 498×663 ×23 | `logs/a2-2-ui-size.js 768 1024 768x1024`（修复后重采） |

> 四档切换时模拟器会重新加载并回到登录页/首页；脚本检测真实存储 token，不存在时通过真实登录表单输入本地 env 凭据登录，不绕过登录。375/430/768 修复后重采时均为真实登录会话，页面显示「李同学」。

---

## 3. 390×844 真实交互验收记录

### 3.1 大厅、分类与搜索

- 登录成功进入首页 → 切到「考试」Tab 大厅：真实加载 20/46，首屏概览当时 available 2 / inProgress 0 / submitted 14 / ended 4；概览与范围提示基于真实数据，不展示伪造统计。
- 点击「可参加」chip：列表 2 场（84、85）；切回全部后再翻页加载到 40、46；加载第 3 页后「未开始」分类出现 examId=83（只在靠后分页数据中，证明分类基于已加载真实数据且范围提示无误）。
- 搜索「可参加」→ 1 场；搜索无匹配词 → 筛选空态与清空按钮。
- 并发双击加载更多：自动化计数仅一次请求生效；真实 UI 列表无重复卡片。
- 真实调用 `onPullDownRefresh`：重新加载第 1 页并 `stopPullDownRefresh` 1 次。
- 点击「更多分类 ›」进入独立分类页 `category=available&title=可参加考试`：展示 2 场、范围提示、返回大厅可用。

### 3.2 详情、确认与开始

- 详情 85：状态「当前允许参加」，主按钮「前往考试确认」→ 进入确认页；确认页只展示核对信息与须知，未提前调用 start。
- 确认页 85：连续两次触发主按钮，`_submitLock` 生效，只创建 1 条记录；`redirectTo` 进入既有 `answer` 页（recordId=663，5 题，倒计时 1:29:59），HTTP 校验该考试转为 `IN_PROGRESS` 且记录唯一。
- 返回详情：`onShow` 静默刷新为「考试进行中」，主按钮「继续答题」、次按钮「刷新考试状态」。
- 返回独立分类页：发现 examId=85 仍显示过期可参加卡片 → 记录 **A2-2-UI-01**。
- 修复后复测（`fix-regression`）：分类页「可参加」进入 84 确认页 → 真实开始 → answer（recordId=664，5 题，HTTP IN_PROGRESS）→ 返回详情 IN_PROGRESS → 返回分类页自动刷新 available 0 / inProgress 2，旧卡片消失，dirty 仍 true；返回大厅消费 dirty=false 并刷新 20/46。

### 3.3 状态覆盖与旧页面

- 83 未开始：详情/确认均「尚未开始」，主按钮禁用；详情说明开考时间；确认页不调用 start。
- examId=1 已交卷已发布：详情主按钮「查看结果」，不泄漏分数；result 显示 80 分、review 5 题 80 分，与 HTTP 一致。
- recordId=664 已发布 0 分结果、663 进行中恢复 5 题、history 29 条均正常；旧页面路由/参数未破坏。
- 404：examId=999999 的详情与确认均为受控错误；确认缺 examId 展示参数错误。
- 清会话访问 exam-confirm / exam-category / detail → 全部跳登录，页面栈 `[login]`；重新真实登录进入大厅 20/46，无路由循环。
- 五 Tab 其余页面与日历（`tabs-compat-390x844.json`）：学习中心、消息中心、我的、考试日历均真实打开；我的显示真实用户「李同学 / student01」与退出入口；日历显示「当前仅加载最近 20 场考试（共 46 场）」与有考试圆点，点击日期/详情入口由页面实现与自动化覆盖。

### 3.4 409 冲突（真实外部交卷）

1. 确认页 84 初始 `IN_PROGRESS(recordId=664)`，主按钮「继续答题」。
2. 外部真实 HTTP `POST /api/student/exam-records/664/submit` 成功交卷。
3. 页面不刷新点击「继续答题」→ 真实 start 返回 409「本场考试已交卷」→ 停留确认页，错误卡标题「无法开始考试」，展示后端真实消息；未进入答题页。
4. 额外 HTTP start 仍返回 409，未产生新记录。
5. 点击「重新核对考试状态」→ 重新拉取详情为 `SUBMITTED` 已发布，主按钮「查看结果」→ 进入 result 同 recordId 664，无新记录。

### 3.5 真实异常与恢复

- **401**：写入无效 token 后触发真实学生接口 401；请求层清本地会话并跳登录，页面栈 `[login]`，无循环。
- **403**：使用真实教师 token 调学生接口得到 403；大厅显示错误态，确认页显示「无权访问该考试」，不展示考试数据。
- **后端不可用**：真实停止 8080 监听进程 PID 13664；大厅、确认页、分类页发起真实请求得到 ECONNREFUSED，显示网络错误与重试。通过 `lib.startBackend` 真实重启（PID 9852，startupMs 21574）后，在原错误页刷新恢复大厅 20/46，84/85 状态正确。
- **请求超时**：临时把 `apiBaseUrl` 指向本地 TCP 黑洞 `127.0.0.1:18080`（真实接受连接 1 次但不回包）；从 reLaunch 起 12614ms 显示「网络连接超时，请检查网络后重试」，未误报成功。还原 8080 并关闭黑洞后刷新恢复。
- **未纳入真实 UI 实测**：5xx（仅自动化 mock）、物理断开网卡、真实 UI 并发 401、真实未发布人工题成绩记录；均已在验收报告限制中如实说明。

---

## 4. 四档尺寸视觉检查记录

### 4.1 采集内容（每档 23 张，390 另含流程/异常/兼容共 52 张）

每档 23 张固定序列：`01-home-top`、`02-home-bottom`、`03-hall-top`、`04-hall-bottom`、`05-hall-filter-inprogress`、`06-category-inprogress-top`、`07-category-inprogress-bottom`、`08-detail-85-inprogress-top/bottom`、`10-confirm-85-inprogress-top/bottom`、`12-detail-84-submitted-top/bottom`、`14-confirm-84-submitted-top/bottom`、`16-detail-83-notstarted-top/bottom`、`18-confirm-83-notstarted-top/bottom`、`20-answer-663`、`21-result-664`、`22-review-664`、`23-history`。

程序对页面与 `#examBrowser` 组件节点执行布局边界检查：

| 尺寸 | 审计次数 | 检查元素 | 越界 | 结果 |
|---|---|---|---|---|
| 375×667 | 23 | 412 | 0 | PASS |
| 430×932 | 23 | 412 | 0 | PASS |
| 768×1024 | 23 | 412 | 0 | PASS |
| 390×844 | 60（既有流程可计数） | 640 | 0 | PASS |

### 4.2 人工查看结论

- **375×667**：小屏布局紧凑但无横向滚动；顶部/底部卡片完整；TabBar 不遮挡；空态组件居中；底部「加载更多」长文案折两行但完整可见，作为观察项保留。
- **390×844**：常规手机布局留白合理，详情状态卡/须知/按钮清晰；409 错误卡可读且按钮可点；五 Tab 与日历正常。
- **430×932**：大屏顶部状态栏/安全区正常，卡片与按钮空间充足；禁用主按钮修复后浅蓝底深蓝字清晰。
- **768×1024**：平板布局横向空间利用合理但暴露微信默认 button 宽度问题：确认页「返回考试详情」截断为「返回考试」、详情页「刷新考试状态/查看历史记录」等 6 字按钮截断、大厅分页按钮折成两行（**A2-2-UI-02**）；修复后 23 张全部重采并人工复查，文字完整、无重叠、按钮可点。
- 统一发现未开始页禁用主按钮「尚未开始」几乎白字白底（**A2-2-UI-03**）；修复后在 375/390/430/768 均清晰可读。

---

## 5. 发现问题与修复记录

| 编号 | 复现步骤 | 根因 | 修复与提交 | 回归结果 |
|---|---|---|---|---|
| A2-2-UI-01 | 390：分类页「可参加」→ 确认 85 → 连续点开始 → 进 answer → 返回详情 IN_PROGRESS → 返回分类页；页面仍显示 85 可参加 | 分类页 `syncBrowserOnShow` 只 `ensureLoaded()`，未检查 `examListDirty` | `pages/exam-category/exam-category.js` 检测 `examListDirty` 时 `browser.refresh()` 且不消费清标记；提交 `0c5f6c7` | 390 修复回归从分类页真实开始 84 后返回自动刷新（available 0 / inProgress 2）；大厅消费 dirty；自动化新增断言，44/44 PASS；编译器 PASS |
| A2-2-UI-02 | 768：打开确认页 85 滚动到底部，次按钮显示「返回考试」而非「返回考试详情」；详情页 6 字动作按钮截断；大厅底部分页文字两行 | 微信 `button:not([size='mini'])` 默认固定宽度 184px，768 下 rpx 字号放大后 6-7 字超出；`.pager-btn` 同因被默认宽度压过 | `@media (min-width:600px)` 重设详情/确认操作区 flex 居中、按钮 `width:auto; min-width:368rpx; nowrap`，回退与分页按钮占可用宽度；提高选择器优先级；提交 `5fda964` | 768 重采 23 张人工确认文字完整；23 次审计/412 元素/0 越界；自动化 44/44；官方编译 PASS |
| A2-2-UI-03 | 375/390/430/768：打开未开始考试 83 详情/确认页滚动到底部，禁用主按钮「尚未开始」白字近白底，几乎不可读 | `.btn[disabled]{opacity}` 未覆盖微信 UA `button[disabled]` 的背景/文字色 | `.detail-page .btn[disabled]`、`.confirm-page .btn[disabled]` 显式 `color:#3d67b5; background:#d6e4fb; opacity:1`；提交 `5fda964` | 375/430/768 重采 23 张/档；390 重采 4 张（`fix-size-390x844.json`，2 checks PASS）；人工确认清晰；自动化 44/44；官方编译 PASS |

修复前对照截图均保存在 `docs/evidence/v11-a2-2/ui/defects/`（9 张）。

### 5.1 验收脚本自身问题（非产品缺陷）

- 首轮 `online-390x844` 最后等待「85 开始后仍留在可参加筛选」超时：因 85 已真实变成 IN_PROGRESS，属脚本条件过期；拆分为修复回归与其余在线流程两脚本后完成。
- `fix-regression-390x844` 末尾写未初始化的 `evidence.regression.layout` 触发 TypeError：所有产品断言与截图已先完成，不影响结论；大厅消费验证另由 `fix-regression-hall-390x844.json` 独立通过。

---

## 6. 证据索引

- 主 UI 证据：`docs/evidence/v11-a2-2/ui/`（12 份 JSON、121 张主截图、`defects/` 9 张对照）。
- 关键 JSON：`size-375x667.json`、`size-430x932.json`、`size-768x1024.json`、`online-390x844.json`、`fix-regression-390x844.json`、`fix-regression-hall-390x844.json`、`online-rest-390x844.json`、`conflict-409-390x844.json`、`errors-390x844.json`、`fix-size-390x844.json`、`tabs-compat-390x844.json`。
- 自动化/编译/HTTP/后端证据：`automated-results.json`、`official-compiler-check.json`、`http-a2-2.json`、`test-data.json`、`mvn-test-summary.json`。
- 逐图说明与八类必需截图映射：`A2_2_SCREENSHOT_INDEX.md`。

---

## 7. 补充验收结论

**PASS。** 真实微信开发者工具中的主要交互、业务冲突、真实本地故障与恢复、旧页面兼容和四档视觉验收均已完成并留证；3 项缺陷均已修复、重跑自动化/编译器并在受影响尺寸重采复核；限制项已如实记录。A2-2 可以申请 PASS，完成后停止，不进入 A2-3。