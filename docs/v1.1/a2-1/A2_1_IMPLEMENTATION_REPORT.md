# 考易通 EasyExam V1.1 A2-1 实现报告

> 阶段：V1.1 A2-1 学生端五 Tab 主框架与首页开发
> 日期：2026-12-16
> 分支：`feature/v1.1-a2-student-exam`
> 上游验收基线：`b0c1c167dc27d4e850f42e6e00e639bd0985e456`（`b0c1c16`，A2-PRE-1）
> 代码提交：`86a2110`（统一认证/请求处理）、`3c5efa4`（五 Tab 主框架与页面）
> 测试与证据提交：`808e175`
> 文档提交：`docs: complete v1.1 a2-1 acceptance`（本文件所在提交）
> 实现范围：仅 `easyexam-miniprogram/`、`scripts/verify-v11-a2-1.js`、`docs/evidence/v11-a2-1/`、`docs/v1.1/a2-1/`
>
> **阶段状态：BLOCKED（未整体验收通过）**
> - 代码实现、静态检查、官方 WXML/WXSS 编译器检查、自动化脚本、真实后端接口联调、后端回归：**PASS**
> - 微信开发者工具真实运行、15.2 真实页面交互、四档尺寸视觉验收、真实页面截图：**BLOCKED**
>   原因：本机微信开发者工具会话未登录（`cli islogin` 返回 `{"login":false}`；`cli open` 返回 code 10「需要重新登录」；`cli auto` 返回 `APPID_ERROR / 需要重新登录`），需人工扫码重新登录后才能继续。本阶段未伪造任何截图或运行结论。

---

## 1. 开工前 Git 基线核验

开工前在 `D:\vibe coding\EasyExam` 执行：

```powershell
git status --short --branch
git rev-parse HEAD
git log -8 --oneline --decorate
```

核验结果：

- 当前分支：`feature/v1.1-a2-student-exam`
- 当前 HEAD：`b0c1c167dc27d4e850f42e6e00e639bd0985e456`，即 A2-PRE-1 验收提交 `b0c1c16`
- 工作区：clean
- 未执行 merge / rebase / reset；未修改此前任何验收提交

---

## 2. 本阶段改动范围

严格限定在小程序代码、测试脚本、证据与 `docs/v1.1/a2-1/` 文档：

| 范围 | 是否修改 | 说明 |
|---|---|---|
| `easyexam-miniprogram/` | 是 | 五 Tab、首页、学习/消息/我的、考试日历、认证与请求、视觉规范、图标 |
| 后端 `easyexam-server/` | 否 | 无任何后端改动，无新增 API |
| 数据库 / 迁移脚本 | 否 | 未修改任何 SQL 或迁移文件 |
| Vue 管理端 | 否 | 未改动 |
| 依赖清单（Maven/npm/小程序） | 否 | 未新增任何依赖 |
| 已验收文档（a1-*、a2-0、a2-pre-1） | 否 | 未改动 |
| 测试 / 证据 / 文档 | 新增 | `scripts/verify-v11-a2-1.js`、`docs/evidence/v11-a2-1/`、`docs/v1.1/a2-1/` |

---

## 3. 新增页面

所有页面均为微信原生小程序页面（`.js/.json/.wxml/.wxss` 四件套）：

| 页面 | 路径 | 类型 | 职责 |
|---|---|---|---|
| 首页 | `pages/home/home` | 原生 Tab（首页） | 五 Tab 默认首页；真实聚合用户、考试、历史记录；快捷入口；下拉刷新 |
| 学习中心 | `pages/learning-center/learning-center` | 原生 Tab（学习） | 历史成绩/答题详情入口；错题本与学习记录占位；最近 3 条真实记录 |
| 消息中心 | `pages/messages/messages` | 原生 Tab（消息） | 无消息 API 的诚实空状态；预留列表结构，不伪造通知 |
| 我的 | `pages/profile/profile` | 原生 Tab（我的） | 真实用户信息（`/api/auth/me`）、刷新、退出登录、建设中占位入口 |
| 考试日历 | `pages/exam-calendar/exam-calendar` | 普通页面（非 Tab） | 真实考试日期标记、月份切换、按日查看考试、跳详情 |

另新增：

- 全局状态组件：`components/state-view/state-view.{js,json,wxml,wxss}`（loading / empty / error + 重试）
- 日历工具：`utils/calendar.js`
- Tab 图标：`assets/tabbar/*.png` 共 10 张

---

## 4. 改造页面

| 页面 | 路径 | 改造内容 |
|---|---|---|
| 考试大厅 | `pages/hall/hall` | 保留原列表/状态/详情/开始或继续/成绩入口和下拉刷新；适配原生 TabBar 与统一视觉、加载/空/错误状态；`hall.json` 未改 |
| 登录 | `pages/login/login` | 登录成功默认 `wx.switchTab('/pages/home/home')`；已有 token 进入 login 时直接去首页；保留学生角色校验与防重复提交 |
| 旧入口 | `pages/index/index` | 改为按登录态分流：有 token → 首页；无 token → `reLaunch` 登录页 |
| 考试详情 | `pages/detail/detail` | 仅调整 401 处理（不再自行 `reLaunch`，由 request 统一处理）；路由和 `examId` 参数不变 |
| 在线答题 | `pages/answer/answer` | 仅调整 401 处理和返回大厅方式（`switchTab`）；保留原有保存重试/提交幂等逻辑与 `recordId` 参数 |
| 成绩页 | `pages/result/result` | 仅调整 401 处理与返回大厅方式（`switchTab`）；路由和 `recordId` 参数不变 |
| 答题详情 | `pages/review/review` | 仅调整 401 处理；路由和 `recordId` 参数不变 |
| 历史记录 | `pages/history/history` | 仅调整 401 处理与返回大厅方式（`switchTab`）；路由不变 |

未删除任何旧页面；旧页面参数协议保持不变。

---

## 5. 页面路由（`app.json`）

`pages` 注册顺序共 13 个：

1. `pages/login/login`（保留为 `pages[0]`，现有 `scripts/check-miniprogram.js` 强制校验；登录态存在时 `onLoad` 自动进首页）
2. `pages/home/home`
3. `pages/hall/hall`
4. `pages/learning-center/learning-center`
5. `pages/messages/messages`
6. `pages/profile/profile`
7. `pages/exam-calendar/exam-calendar`
8. `pages/detail/detail`
9. `pages/answer/answer`
10. `pages/result/result`
11. `pages/review/review`
12. `pages/history/history`
13. `pages/index/index`

全局组件注册：

```json
"usingComponents": {
  "state-view": "/components/state-view/state-view"
}
```

---

## 6. 原生 TabBar 配置

采用微信原生 `tabBar`（未设置 `custom: true`，未新增 `custom-tab-bar`）：

| Tab | 页面路径 | 标题 | 普通态图标 | 选中态图标 |
|---|---|---|---|---|
| 首页 | `pages/home/home` | 首页 | `assets/tabbar/home.png` | `assets/tabbar/home-active.png` |
| 考试 | `pages/hall/hall` | 考试 | `assets/tabbar/exam.png` | `assets/tabbar/exam-active.png` |
| 学习 | `pages/learning-center/learning-center` | 学习 | `assets/tabbar/learning.png` | `assets/tabbar/learning-active.png` |
| 消息 | `pages/messages/messages` | 消息 | `assets/tabbar/messages.png` | `assets/tabbar/messages-active.png` |
| 我的 | `pages/profile/profile` | 我的 | `assets/tabbar/profile.png` | `assets/tabbar/profile-active.png` |

颜色：`color=#667085`、`selectedColor=#1f6feb`、`backgroundColor=#ffffff`、`borderStyle=white`。

---

## 7. 图标清单

保存目录：`easyexam-miniprogram/assets/tabbar/`（小程序真实根目录是 `easyexam-miniprogram/`，未使用 `miniprogram/`）。

| 文件 | 尺寸 | 模式 | 大小 |
|---|---|---|---|
| `home.png` | 81×81 | 8-bit RGBA，透明底 | 1821 B |
| `home-active.png` | 81×81 | 8-bit RGBA，透明底 | 1891 B |
| `exam.png` | 81×81 | 8-bit RGBA，透明底 | 1312 B |
| `exam-active.png` | 81×81 | 8-bit RGBA，透明底 | 1319 B |
| `learning.png` | 81×81 | 8-bit RGBA，透明底 | 1806 B |
| `learning-active.png` | 81×81 | 8-bit RGBA，透明底 | 1876 B |
| `messages.png` | 81×81 | 8-bit RGBA，透明底 | 2015 B |
| `messages-active.png` | 81×81 | 8-bit RGBA，透明底 | 2098 B |
| `profile.png` | 81×81 | 8-bit RGBA，透明底 | 2555 B |
| `profile-active.png` | 81×81 | 8-bit RGBA，透明底 | 2615 B |

规格：普通态中性灰 `#667085`，选中态品牌蓝 `#1F6FEB`；统一圆头线性图标（线宽约 4.6px）；无文字、数字、emoji、水印；视觉中心对齐。由 PowerShell `System.Drawing` 程序化绘制，未引入新依赖。

说明：`logs/a2-1-icon-preview.png` 只是开发期放大查看的内部预览图，**不是**微信开发者工具截图，也未作为交付产物提交。

---

## 8. 统一认证、请求与工具改动

### 8.1 `utils/auth.js`

保留原存储键 `easyexam_token`、`easyexam_user` 及原有导出，新增：

- 常量：`LOGIN_ROUTE`、`LOGIN_URL`、`HOME_URL`
- `setUser(user)`：回写用户缓存
- `getCurrentRoute()` / `isLoginPage()`
- `resetRedirectState()`：清理重定向锁
- `redirectToLogin()`：模块级 `redirectingToLogin` 标志 + `isLoginPage()` 防并发重复 `wx.reLaunch`；`reLaunch.complete` 后延迟 300ms 释放
- `handleUnauthorized()`：清除本地会话并触发统一跳登录
- `requireLogin()`：无 token 时清会话并跳登录

### 8.2 `utils/request.js`

- 复用单一 `request()` 请求封装；集中注入 `Authorization: Bearer <token>`，页面不再散落 Token 逻辑。
- 默认超时 `DEFAULT_TIMEOUT = 10000` ms。
- 统一错误字段：`statusCode`、`code`、`businessMessage`、`message`、`network`、`timeout`、`rawMessage`、`handled401`。
- 统一错误文案：
  - 400：请求参数有误，请检查后重试
  - 401：登录已失效，请重新登录
  - 403：无权访问该内容
  - 404：请求的内容不存在
  - 409：当前操作与业务状态冲突
  - 5xx：服务器开小差了，请稍后重试
  - 超时：网络连接超时，请检查网络后重试
  - 断网：网络连接失败，请检查网络或服务是否可用
  - 若后端响应带 `body.message`，优先保留业务文案。
- 401：统一调用 `auth.handleUnauthorized()`，页面不再各自 `reLaunch`。

### 8.3 `utils/api.js`

- 保留原有全部函数、路径、HTTP 方法。
- 新增 `getMe()` → `GET /api/auth/me`
- 新增 `logout()` → `POST /api/auth/logout`

### 8.4 `utils/format.js`

保留原有导出，新增 `roleLabel`、`gradingLabel`、`releaseLabel`、`scoreState`、`examScoreState`；`examScoreState` 只对已交卷记录返回状态标签，不携带任何分数字段；未发布成绩不显示分数或对错统计。

### 8.5 `utils/calendar.js`

纯函数：`pad`、`parseDateTime`、`dateKey`、`monthPrefix`、`monthLabel`、`formatDateLabel`、`buildMarkedMap`、`firstMarkedDateInMonth`、`buildMonthCells`、`shiftMonth`、`pickDefaultMonth`。按真实 `startTime`/`endTime` 首尾日期标记（每场最多展开 366 天），支持跨月与日期合法性校验。

### 8.6 `pages/answer/answer.js` 兼容

- 401 时保存 catch 不再重试，start/submit catch 不再弹业务错误弹窗。
- 原有保存重试队列、提交幂等、`recordId` 参数协议保持不变。

---

## 9. 页面实现摘要

### 9.1 首页

- 并行调用 `Promise.all([api.getMe(), api.listExams(1, 20), api.history(1, 30)])`。
- 概览 3 项：`可参加` / `进行中` / `已交卷`，基于已加载的最近 20 场考试按真实 `state` 统计，并显示「共 {examsTotal} 场考试 · 基于已加载的最近 {exams.length} 场考试」。
- 最近考试展示前 4 条，状态使用 `format.stateLabel/stateClass`；已交卷记录展示阅卷/发布状态（待阅卷/阅卷中/待发布/已出分），不展示未发布分数。
- 快捷入口：学习中心（切学习 Tab）、成绩记录（进 history）、考试日历（进 exam-calendar）、个人中心（切我的 Tab）；「全部考试 / 考试大厅」切考试 Tab。
- 考试卡片点击进 `pages/detail/detail?examId=...`。
- 支持下拉刷新；加载/错误重试/无考试空态均实现；接口失败时展示错误和重试，不静默显示 0。

### 9.2 考试 Tab（`pages/hall/hall`）

- 保留原 `listExams(1, 20)`、考试卡片、状态标签、详情/成绩/继续答题入口逻辑与下拉刷新。
- 适配统一视觉和 `state-view` 加载/空/错误重试状态；筛选、分类、复杂分页按任务书留待 A2-2。

### 9.3 学习 Tab

- `history(1, 3)` 加载最近 3 条真实记录，点击记录进 `pages/result/result?recordId=...`。
- 「历史考试成绩」「历史答题详情」进入 `pages/history/history`。
- 「错题本」「学习记录」显示「功能建设中」占位并 toast，不展示伪造的错题数量、掌握程度或学习统计。

### 9.4 消息 Tab

- 不调用任何接口，不新增/伪造公告接口。
- 保留 `messages: []` 数据与 `wx:for` 列表结构供后续接入真实接口。
- 空状态：「暂无消息 / 当前版本暂未开放通知与公告功能，后续消息会显示在这里。」

### 9.5 我的 Tab

- 优先展示缓存用户，并调用 `getMe()` 刷新真实信息，成功后 `auth.setUser(user)` 回写缓存。
- 展示真实字段：姓名、用户名、角色、用户编号（来自真实 DTO：`id/username/realName/role`）。
- 不展示密码、Token 或其他敏感字段。
- 加载失败保留缓存并显示错误与重试。
- 「个人资料」「设置与帮助」为建设中占位 toast。
- 退出登录：`loggingOut` + 按钮 `disabled` 防重复点击；调用 `api.logout()`（`POST /api/auth/logout`）；无论成功、业务失败还是网络失败均清理本地会话并回登录页；401 时由 request 统一处理并兜底清理。页面注释与文档均说明：服务端 logout 仅接口确认，JWT 无状态不会即时失效。

### 9.6 考试日历

- 读取 `listExams(1, 20)`，按真实 `startTime`/`endTime` 生成日期标记；默认当前月（当前月无考试时取最近有考试月份），支持上一月/下一月。
- 点击日期显示当天考试；点击考试进 `pages/detail/detail?examId=...`；无考试日期与空月份有正常空态。
- 明确显示加载范围：部分加载时「当前仅加载最近 N 场考试（共 total 场），未加载的考试不会显示在日历中。」；全部加载时「已加载全部 N 场考试。」
- 不实现日程订阅/系统日历同步。

---

## 10. 自动化验证结果

| 验证项 | 结果 | 摘要 | 证据 |
|---|---|---|---|
| 静态检查 `node scripts/check-miniprogram.js` | PASS | js=20、json=18、wxml=14、wxss=15；13 个页面完整；tabBar 路径与 10 张图标存在 | `automated-results.json` |
| 本阶段自动化 `node scripts/verify-v11-a2-1.js` | PASS | 29/29 项通过 | `automated-results.json` |
| 官方 WXML 编译器 `wcc.exe` | PASS | 14/14 文件 exit 0 | `official-compiler-check.json` |
| 官方 WXSS 编译器 `wcsc.exe -lc` | PASS | 15/15 文件 exit 0 | `official-compiler-check.json` |
| 后端全量回归 `mvn -q -DskipTests=false test` | PASS | 200 tests / 27 classes，0 failures / 0 errors / 0 skipped | 命令输出（见测试报告） |
| 真实后端 HTTP 聚合（`me/exams/history/logout/401`） | PASS | 详见 API 报告与证据 | `http-aggregation.json` |
| 微信开发者工具真实运行 | **BLOCKED** | `islogin false`；open code 10；auto `APPID_ERROR` 需要重新登录；9420 未监听 | `devtools-blocker.json` |

---

## 11. 微信开发者工具真实运行结果

**状态：BLOCKED / 未完成。**

已实际尝试：

1. 定位并调用 `D:\微信web开发者工具\cli.bat`。
2. `cli islogin` 返回 `{"login":false}`。
3. `cli open --project "D:\vibe coding\EasyExam\easyexam-miniprogram"` 返回 `code: 10`「需要重新登录」。
4. `cli auto --project "D:\vibe coding\EasyExam\easyexam-miniprogram" --auto-port 9420` 返回 `APPID_ERROR`「需要重新登录」，端口 `9420` 未监听。

因此无法完成：

- 小程序在微信开发者工具模拟器中的真实启动与页面渲染
- 15.2 中的真实点击/跳转/下拉刷新/退出登录/并发 401 UI 行为
- 375×667、390×844、430×932、768×1024 四档尺寸视觉检查
- 任何真实页面截图

> 仅使用微信开发者工具自带的独立编译器 `wcc.exe` / `wcsc.exe` 做了 WXML/WXSS 语法与编译检查（不需要 IDE 登录），该结果不能替代模拟器运行，也不代表视觉验收通过。

恢复步骤（需人工）：

1. 打开桌面版微信开发者工具并扫码登录。
2. 确认 `"D:\微信web开发者工具\cli.bat" islogin` 输出 `{"login":true}`。
3. 启动后端（监听 127.0.0.1:8080，测试账号见本地 `scripts/.env.local`）。
4. 执行 `cli open` / `cli auto --auto-port 9420`，重新进行 15.2/15.3 验收并保存真实截图。

---

## 12. 截图清单

以下为任务书要求的截图清单，**当前全部未生成（BLOCKED）**：

| 序号 | 截图 | 状态 |
|---|---|---|
| 1 | 首页 | 未生成 |
| 2 | 考试大厅 | 未生成 |
| 3 | 学习中心 | 未生成 |
| 4 | 消息中心 | 未生成 |
| 5 | 我的 | 未生成 |
| 6 | 考试日历 | 未生成 |
| 7 | 空状态 | 未生成 |
| 8 | 网络错误状态 | 未生成 |

四档尺寸（375×667 / 390×844 / 430×932 / 768×1024）截图均未生成、未检查。

---

## 13. 已知问题

1. **微信开发者工具未登录**：本阶段真实 UI 验收与截图全部阻塞；必须在人工重新登录后补做，当前不得标记阶段 PASS。
2. **真实模拟器渲染未验证**：虽然官方 `wcc/wcsc` 编译通过、静态/模拟逻辑通过，但真实模拟器中的样式、字体折行、安全区、小屏溢出尚未实际运行验证。
3. **演示学生账号当前数据分布**：实测 `student01` 的 `/api/student/exams` 第一页 20 条中 `ENDED=4`、`SUBMITTED=16`，无 `AVAILABLE/IN_PROGRESS` 状态；首页会真实显示概览 `0/0/16`，并显示总计 43 场、基于已加载 20 场。这是真实数据而非错误；如需验证可参加/进行中样式，需由教师在真实后端发布相应考试，不得用假数据填充。
4. **日历仅覆盖已加载数据**：`listExams(1,20)` 只加载 20/43，日历明确提示未加载的考试不会显示；若需完整学期日历，后续阶段需后端/分页扩展（本阶段不扩大范围）。
5. **logout 无服务端即时失效**：`POST /api/auth/logout` 返回成功仅作接口确认，JWT 仍可能在过期前有效；客户端已可靠清理本地会话，服务端黑名单/短过期不在本阶段范围。
6. **消息中心无后端接口**：当前仅空状态与预留结构，未接入任何假通知。
7. **图标真实显示未验证**：图标尺寸/颜色/透明底/视觉中心已通过程序与自动化校验、开发期预览已人工查看，但在模拟器实际缩放下尚未运行验证。

---

## 14. 未实现功能（按任务书范围，未进入 A2-2/A2-3）

- A2-2 的考试筛选、分类、复杂分页、完整考试流程增强
- A2-3 的完整成绩/答题详情扩展（历史页面保留现有能力）
- 真实消息/公告系统与接口
- 错题本、学习记录业务与统计
- 个人资料编辑、账号安全修改
- 考试日历日程订阅、系统日历同步、完整学期分页
- 后端任何改动或新 API（本阶段任务书要求）

---

## 15. 本阶段 Git 提交记录

在基线 `b0c1c16` 之后：

| 提交 | 说明 |
|---|---|
| `86a2110` | `fix: unify student authentication and request handling` |
| `3c5efa4` | `feat: add student five tab navigation`（含五 Tab 页面、首页、考试日历、图标与视觉规范；因 `app.json` 需原子注册全部页面，合并为一个功能提交） |
| `808e175` | `test: add student navigation and home coverage` |
| 当前文档提交 | `docs: complete v1.1 a2-1 acceptance` |

提交仅包含本阶段允许修改范围；文档提交后工作区 clean（最终核验见交付回复与验收报告）。

---

## 16. 下一步

1. 人工扫码登录微信开发者工具。
2. 在模拟器真实运行并完成 15.2 功能测试、15.3 四尺寸视觉验收与 8 类截图。
3. 若真实运行发现问题，在 A2-1 范围内修复并补测。
4. 更新 `A2_1_UI_ACCEPTANCE_REPORT.md`、`A2_1_TEST_REPORT.md`、`A2_1_ACCEPTANCE.md` 后重新提交验收。
5. 负责人验收通过前，不进入 A2-2。