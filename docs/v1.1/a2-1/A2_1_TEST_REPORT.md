# 考易通 EasyExam V1.1 A2-1 测试报告

> 阶段：V1.1 A2-1 学生端五 Tab 主框架与首页开发（含 2026-12-16 补充真实 UI 验收）
> 测试日期：2026-12-16
> 分支：`feature/v1.1-a2-student-exam`
> 原始开发基线：`b0c1c167dc27d4e850f42e6e00e639bd0985e456`（`b0c1c16`）
> 补充验收入口基线：`34e836510f804cc1d1a9722572041a4b2c3aae17`（`34e8365`）
> 相关提交：`86a2110`、`3c5efa4`、`808e175`、`34e8365`；本轮补充验收仅提交文档与真实 UI 证据，无源码改动
>
> **最终测试结论：PASS**
> - 静态检查、29 项自动化逻辑测试、官方编译器、后端 200 项测试、真实 HTTP 聚合：**PASS**
> - 微信开发者工具真实运行、页面交互、异常/网络恢复、真实 10 秒超时、409 冲突与四档尺寸视觉：**PASS**（补充验收完成，解除原 BLOCKED）

---

## 1. 测试结论摘要

| 测试类别 | 状态 | 结果摘要 | 证据 |
|---|---|---|---|
| Git 基线与范围核验 | PASS | 分支 `feature/v1.1-a2-student-exam`，补充验收开工 HEAD `34e8365`，工作区 clean，未改源码 | 命令输出 |
| 静态检查 `scripts/check-miniprogram.js` | PASS | 补充验收再次执行通过：js=20、json=18、wxml=14、wxss=15，13 页面完整，TabBar 图标存在 | 命令输出；`automated-results.json` |
| 本阶段自动化 `scripts/verify-v11-a2-1.js` | PASS | 29/29 项通过（前阶段提交证据；本轮无源码改动，未覆盖原证据） | `docs/evidence/v11-a2-1/automated-results.json` |
| 官方 WXML 编译器 `wcc.exe` | PASS | 14/14 文件 exit 0 | `official-compiler-check.json` |
| 官方 WXSS 编译器 `wcsc.exe -lc` | PASS | 15/15 文件 exit 0 | `official-compiler-check.json` |
| 真实后端 HTTP 聚合 | PASS | me/exams/history/logout/401 全部符合预期；补充验收再次核对 me/exams/history 与真实界面一致 | `http-aggregation.json`、`ui/*.json` |
| 后端全量回归 `mvn test` | PASS | 200 tests / 27 classes，0 failures / 0 errors / 0 skipped（前阶段执行，本轮未改后端） | Maven 输出记录 |
| DevTools 真实登录与运行 | PASS | `cli islogin={"login":true}`；项目真实打开并 `auto --auto-port 9420` 成功 | 补充验收命令/证据 |
| 390×844 在线真实交互 | PASS | 7/7 检查通过：登录/首页、五 Tab、旧页面、日历、409、已登录访问 login、退出登录 | `ui/online-phase-390x844.json` |
| 401 与未登录守卫 | PASS | 2/2 检查通过：无效 token 三并发 401 单次跳登录；无 token 进入 detail/home/index 跳登录 | `ui/guard-and-401-390x844.json` |
| 后端不可用错误态与重试 | PASS | 6/6 检查通过：首页/大厅/学习/消息/我的/日历真实停后端错误态与重试 | `ui/offline-390x844.json` |
| 网络恢复重试 | PASS | 2/2 检查通过：真实重启后端后日历重试 668 ms 成功，各 Tab 重新请求成功 | `ui/recovery-390x844.json` |
| 真实 10 秒请求超时 | PASS | 2/2 检查通过：TCP 黑洞 3 连接、10934 ms 超时、还原后 342 ms 重试恢复 | `ui/timeout-390x844.json` |
| 四档尺寸视觉与截图 | PASS | 375×667 / 390×844 / 430×932 / 768×1024 逐张人工核对；73 张真实 PNG；边界检查 0 溢出 | `ui/size-*.json`、`A2_1_SCREENSHOT_INDEX.md` |

---

## 2. 测试环境

| 项目 | 值 |
|---|---|
| 操作系统 | Windows 本机，完全访问模式 |
| Node.js / npm | v22.23.2 / 10.9.8（通过 `scripts/env.ps1` 启用） |
| Java（后端运行时） | OpenJDK 21.0.13.1 LTS（本机现有运行时，未改项目 POM） |
| Maven | Apache Maven 3.9.16 |
| 后端服务 | Spring Boot 本地实例 `http://127.0.0.1:8080`；在线阶段 PID 6552；离线阶段真实停止后恢复为 PID 13664 |
| 小程序工程 | `D:\vibe coding\EasyExam\easyexam-miniprogram`（AppID `wxa4c6d651463a521f`） |
| 微信开发者工具 | `D:\微信web开发者工具`，CLI `cli.bat`，已扫码登录；自动化端口 9420，IDE server 20000 |
| 模拟器基础库 | SDKVersion 3.18.2 |
| 四档设备 | Mac 13-inch and below (375×667, DPR2)；iPhone 12/13 (Pro) (390×844, DPR3)；iPhone 14/15 Pro Max (430×932, DPR3)；自定义 `A2-1 768x1024` (768×1024, DPR2) |
| 演示账号 | 使用本地 `scripts/.env.local` 中现有演示学生账号 `student01`；报告与证据不包含密码/Token |
| 真实截图 | 73 张 `mp.screenshot()` PNG，位于 `docs/evidence/v11-a2-1/ui/{390x844,375x667,430x932,768x1024}/` |

---

## 3. Git 基线核验

### 3.1 原始开发基线（历史记录）

- 分支：`feature/v1.1-a2-student-exam`；HEAD：`b0c1c16`；开工前 clean；未执行 merge/rebase/reset。

### 3.2 补充验收入口基线

```powershell
git rev-parse --abbrev-ref HEAD   # feature/v1.1-a2-student-exam
git rev-parse HEAD                # 34e836510f804cc1d1a9722572041a4b2c3aae17
git status --short --branch      # 开工前 clean
```

- HEAD `34e8365` 包含 A2-1 原有提交：`86a2110`（认证/请求统一）、`3c5efa4`（五 Tab/首页/组件/图标）、`808e175`（自动化测试与证据）、`34e8365`（六份 A2-1 文档）。
- 补充验收期间未修改任何 `easyexam-miniprogram/`、后端、数据库或依赖文件；最终仅提交 `docs/evidence/v11-a2-1/ui/` 与更新/新增的五份验收文档。

---

## 4. 静态检查与自动化回归

| 命令/测试 | 执行情况 | 结果 |
|---|---|---|
| `node scripts/check-miniprogram.js` | 补充验收再次执行（只读检查） | PASS：`checked js=20 json=18 wxml=14 wxss=15`；13 个页面注册完整；tabBar 五页面与 10 张图标存在 |
| `node scripts/verify-v11-a2-1.js` | 前阶段执行并写入 `automated-results.json`（29 项） | 29/29 PASS；本轮未改动源码，沿用原证据，未覆盖文件 |
| `wcc.exe` 逐文件编译 14 个 WXML | 前阶段执行 | 14/14 exit 0 |
| `wcsc.exe -lc` 逐文件编译 15 个 WXSS | 前阶段执行 | 15/15 exit 0 |
| `mvn -q -DskipTests=false test`（`easyexam-server`） | 前阶段执行 | `run=200 failures=0 errors=0 skipped=0 classes=27`，exit 0 |
| 真实后端 HTTP 聚合 | 前阶段 + 补充验收页面核对 | `me`：id=2/student01/李同学/STUDENT；`exams` total=43、前 20 条；`history` total=29；`logout` code=0；无效 token 401 |

自动化 29 项测试项明细（1–29）沿用 `docs/evidence/v11-a2-1/automated-results.json`，覆盖 app.json/五 Tab、Tab 图标规格、旧页面路由协议、auth/request 401 并发、错误语义、api/format、日历逻辑、首页/大厅/学习/消息/我的/日历页面逻辑与 WXML 状态结构。

---

## 5. 补充真实验收测试项与结果

### 5.1 在线核心交互（390×844，7 项 PASS）

证据：`docs/evidence/v11-a2-1/ui/online-phase-390x844.json`。

| # | 检查项 | 关键实际结果 | 结果 |
|---|---|---|---|
| 1 | 真实登录与首页数据/口径/渲染核对 | 真实 UI 登录 `student01`；首页显示李同学/学生/账号 student01；概览 0/0/16；口径「共 43 场考试 · 基于已加载的最近 20 场考试」；「共 29 条历史记录」；4 张最近考试卡片；与真实 HTTP 一致；`fakeStatsKeys=[]`；本地 user 无 password/token | PASS |
| 2 | 五 Tab 切换、选中态、状态保留与重复点击 | 首页→考试→学习→消息→我的切换成功；学习记录 3 条匹配 history 前 3；消息空态；我的真实字段且不泄露 token/password；首页返回后 webviewId 49 不变、scrollTop 634→634、数据保留；同 Tab 重复切换栈长 1、页面实例不变；占位 toast 停留当前页 | PASS |
| 3 | 旧页面 detail/result/review/history 参数、数据与返回链 | detail?examId=1 已交卷/查看成绩 → result?recordId=1 80 分与 HTTP 一致且不泄露答案 → review?recordId=1 5 题/80 分 → 返回链 back to `[home]`；history 29 条、首条 recordId 91，进 result 返回状态保留 | PASS |
| 4 | 考试日历月切换、标记、日期点击、口径与空月 | 2026-12 22 个标记、自动选 12-10；下一月 2027-01 10 个标记；2027-02 空态「本月暂无考试安排」；返回 2026-12 点 2026-12-11 显示 20 场；进 detail 返回保持选中/列表；口径提示正确 | PASS |
| 5 | 旧 answer 页面真实 409 与返回大厅 | HTTP `/api/student/exam-records/1` 409「本场考试已交卷」；answer?recordId=1 显示错误+原生弹窗；真实桌面鼠标点击确定 → hall，栈 `[hall]` | PASS |
| 6 | 已登录状态进入登录页无路由循环 | 已登录 `reLaunch` login → `login.onLoad` `switchTab` home；最终栈 `[home]`、稳定无循环 | PASS |
| 7 | 退出登录清会话并返回登录页 | profile 点击 `#profile-logout` → login，栈 `[login]`；token/user 清空；随后重新登录成功停在首页 | PASS |

### 5.2 401 与未登录守卫（2 项 PASS）

证据：`docs/evidence/v11-a2-1/ui/guard-and-401-390x844.json`。

| # | 检查项 | 关键实际结果 | 结果 |
|---|---|---|---|
| 1 | Token 失效与首页三并发 401 | 无效 token `invalid-a2-1-token` HTTP `/api/auth/me` 返回 401「无效的登录凭证」；写入后首页 `Promise.all(getMe,listExams,history)` 三并发 401；最终落地 login、栈 `[login]`、token/user 清空，无重复页/循环 | PASS |
| 2 | 退出后无 token 进入受保护页/旧 index | 无 token 进入 `detail?examId=1`、`home`、`pages/index/index` 均自动跳转 login，栈稳定 `[login]`、无循环 | PASS |

### 5.3 后端不可用 / 离线错误态（6 项 PASS）

证据：`docs/evidence/v11-a2-1/ui/offline-390x844.json`、`login-for-offline-390x844.json`。

真实操作：真实停止后端 PID 6552，确认 8080 无监听、连接被拒绝（ECONNREFUSED）；token 保持有效；未 mock `wx.request`。

| # | 页面/检查 | 关键实际结果 | 结果 |
|---|---|---|---|
| 1 | 首页离线错误态与重试 | error=`网络连接失败，请检查网络或服务是否可用`；hasLoaded=false；`.overview-card` 0、`.recent-exam-card` 0，DOM 根文本仅 Hero+错误卡片与「重新加载」；调用 onRetry 仍失败（2231 ms）；token 保留 | PASS |
| 2 | 考试大厅 | 错误态显示，`.exam-card` 0、`.hall-count` 0，不渲染旧数据 | PASS |
| 3 | 学习中心 | 学习入口保留，最近记录错误态，`.learning-record-card` 0 | PASS |
| 4 | 消息中心 | 本地空态正常，不依赖后端、无伪造消息 | PASS |
| 5 | 我的页面 | 保留缓存用户李同学/student01/学生/用户编号 2；`.profile-error-card`=1、`.profile-info`=1、退出按钮=1；真实点击「重新加载」仍失败（2587 ms）并保留错误卡片 | PASS |
| 6 | 考试日历 | 错误态显示，`.calendar-card` 0、`.cal-empty-state` 0 | PASS |

### 5.4 网络恢复重试（2 项 PASS）

证据：`docs/evidence/v11-a2-1/ui/recovery-390x844.json`。

真实操作：真实重启后端（新 PID 13664，8080 监听，未认证 `/api/auth/me` 返回 401 证明服务恢复，登录接口 200）。

| # | 检查项 | 关键实际结果 | 结果 |
|---|---|---|---|
| 1 | 日历原错误页重试 | onRetry 触发真实重新请求，668 ms 成功；error=''、loaded=true、exams=20、total=43、markedDayCount=22、monthLabel=2026年12月、selectedDate=2026-12-10；恢复口径提示 | PASS |
| 2 | 各 Tab 重新请求 | 大厅 20/43；学习 3 条；我的 error=''、错误卡片 0、信息卡 1；首页 hasLoaded=true、summary 0/0/16、examsTotal 43、historyTotal 29、recent 4、overviewCard 1、4 张卡片 | PASS |

### 5.5 真实请求超时（2 项 PASS）

证据：`docs/evidence/v11-a2-1/ui/timeout-390x844.json`。

真实操作：Node 进程启动真实 TCP 黑洞 `127.0.0.1:18080`（accept 后永不回包）；运行时临时把 `getApp().globalData.apiBaseUrl` 指向该地址；`wx.request` 发生真实 10 秒超时；未 mock `wx.request`。

| # | 检查项 | 关键实际结果 | 结果 |
|---|---|---|---|
| 1 | 首页真实 10s 超时 | 3 个并发请求建立 3 条 TCP 连接；10934 ms 后失败；error=`网络连接超时，请检查网络后重试`、loading=false、hasLoaded=false；概览/最近卡片为 0；token 保留 | PASS |
| 2 | 超时后恢复 | 还原 `apiBaseUrl=http://127.0.0.1:8080`、关闭黑洞 server；原错误页 onRetry 342 ms 成功；error=''、hasLoaded=true、student01、summary 0/0/16、examsTotal 43、recent 4、overviewCard 1 | PASS |

### 5.6 四档尺寸布局与视觉（全部 PASS）

证据：`ui/size-375x667.json`、`ui/size-430x932.json`、`ui/size-768x1024.json` 及 390 各阶段 JSON；73 张真实截图逐张人工查看（索引见 `A2_1_SCREENSHOT_INDEX.md`）。

| 尺寸 | 截图数 | 边界检查元素数 | 越界/溢出 | 人工视觉检查 | 结果 |
|---|---|---|---|---|---|
| 375×667 | 15 | 230 | 0 | 小屏无溢出、无 TabBar 遮挡；文字换行、底部提示/退出按钮滚动后完整可见 | PASS |
| 390×844 | 28 | 130（在线）+ 状态截图核对 | 0 | 五 Tab、首页、日历、旧页面、离线/超时/恢复全部正常，安全区正常 | PASS |
| 430×932 | 15 | 230 | 0 | 大屏留白协调，卡片/按钮完整，底部说明在安全区上方 | PASS |
| 768×1024 | 15 | 230 | 0 | 平板横向空间利用充分，TabBar 五等分、滚动正常、无溢出 | PASS |

---

## 6. 任务书 15.2 页面功能测试覆盖矩阵（更新）

| # | 任务书测试项 | 自动化/静态验证 | 真实 DevTools 验证 | 证据/说明 |
|---|---|---|---|---|
| 1 | 未登录启动进入 login | PASS | **PASS** | 默认登录页截图；无 token 守卫真实跳登录 |
| 2 | 登录成功进入首页 | PASS | **PASS** | 真实输入登录 → home loaded、student01 |
| 3 | 首页五 Tab 正常切换 | PASS | **PASS** | 真实 switchTab 四切换 + 四档截图选中态 |
| 4 | 考试 Tab 仍能加载考试列表 | PASS | **PASS** | 真实加载 20 条/共 43 场 |
| 5 | 学习 Tab 能查看真实历史记录入口 | PASS | **PASS** | 真实 history(1,3)，3 条记录匹配 |
| 6 | 消息 Tab 空状态正常 | PASS | **PASS** | 真实空态，无接口/无伪造消息，四档截图 |
| 7 | 我的 Tab 展示真实用户信息 | PASS | **PASS** | 李同学/student01/学生/2；不泄露 token/password |
| 8 | 退出登录返回 login | PASS | **PASS** | 真实点击退出，清 token/user，栈 `[login]`；可再次登录 |
| 9 | index 旧入口兼容 | PASS | 部分真实：无 token 进入真实跳 login；有 token 逻辑自动化 PASS | 守卫真实跳转 + 原测试 20 |
| 10 | 旧 detail/answer/result/review/history 路由兼容 | PASS | **PASS** | detail/result/review/history 真实打开与返回链；answer 409 真实弹窗+返回大厅；无 token 身份校验 |
| 11 | 首页考试卡片能进入 detail | PASS | **PASS** | 首页首卡 → detail?examId=1 |
| 12 | 首页下拉刷新正常 | PASS（自动化） | 本轮未做真机手势下拉；真实错误态重试/恢复重新请求已验证刷新逻辑 | 测试 16/17；`A2_1_MANUAL_UI_SUPPLEMENT.md` 3.5 |
| 13 | 日历月份切换正常 | PASS | **PASS** | 2026-12 → 2027-01 → 2027-02 真实切换 |
| 14 | 日历点击考试进入详情 | PASS | **PASS** | 点 2026-12-11 → 卡片 → detail → 返回保留状态 |
| 15 | Token 失效后统一跳登录 | PASS | **PASS** | 无效 token 真实 401 → login |
| 16 | 并发 401 不产生多个重复登录页面 | PASS | **PASS** | 首页三并发真实 401，单页栈 `[login]` |
| 17 | 网络失败时能显示重试 | PASS | **PASS** | 真实停后端 ECONNREFUSED 错误态/重试；真实 TCP 黑洞 10s 超时；恢复后重试成功 |
| 18 | 小屏幕布局不溢出 | PASS（静态） | **PASS** | 四档真实截图与 820+ 元素边界检查，0 溢出 |

---

## 7. 官方 WXML/WXSS 编译器与后端回归（沿用证据）

- `wcc.exe` 编译 14 个 WXML：14/14 exit 0；`wcsc.exe -lc` 编译 15 个 WXSS：15/15 exit 0；证据 `official-compiler-check.json`。
- 后端 `mvn -q -DskipTests=false test`：`run=200 failures=0 errors=0 skipped=0 classes=27`，exit 0。本轮未修改后端、POM、SQL/迁移文件。

---

## 8. 微信开发者工具真实运行记录（原阻塞已解除）

| 阶段 | 动作 | 实际结果 |
|---|---|---|
| 历史阻塞（保留） | `cli islogin` / `cli open` / `cli auto` | `{"login":false}` / code 10 / `APPID_ERROR`；9420 未监听（`devtools-blocker.json`） |
| 补充验收登录 | `cli islogin` | `{"login":true}` |
| 真实运行 | `cli open --project ...`、`cli auto --project ... --auto-port 9420` | 项目真实打开并编译，9420 自动化为可连接状态 |
| 真实交互 | 390×844 模拟器逐页操作 | 在线 7 项、守卫/401 2 项、离线 6 项、恢复 2 项、超时 2 项全部 PASS（共 19 项检查） |
| 异常网络 | 真实停止后端、真实重启后端、真实 TCP 黑洞 | 错误态/重试/超时/恢复均按预期，未 mock `wx.request` |
| 视觉截图 | 四档真实设备/自定义设备 `mp.screenshot()` | 73 张 PNG，逐张人工核对，无横向溢出/TabBar 遮挡/卡片溢出/文字截断 |

---

## 9. 未执行/边界说明

1. **物理断网（禁用系统网络）未单独执行**：本机通过 `127.0.0.1` 回环访问后端，禁用外部网卡不能等价阻断回环且会影响当前工作环境；未将模拟测试冒充物理断网。已用真实停止后端（ECONNREFUSED）与真实 TCP 黑洞 10 秒超时覆盖真实网络失败分支。
2. **首页下拉刷新手势未单独在模拟器中执行**：前阶段自动化逻辑通过，本轮已真实验证错误态重试与后端恢复后的重新请求；视觉提示与滚动正常。
3. **`answer` 页面未新开始一场进行中的考试**：以已交卷记录 `recordId=1` 真实验证 409、原生弹窗确认、返回大厅与身份守卫；未扩大范围修改考试业务。
4. **768×1024 为自定义 DevTools 预览设备**（原内置预设无该精确尺寸），已在 `size-768x1024.json` 记录 DPR=2、标题栏/状态栏开启。
5. 未进入 A2-2，未开发后续页面。

---

## 10. 最终测试状态

- 静态检查：**PASS**
- 29 项自动化逻辑测试：**PASS**（29/29，原证据保留）
- 官方编译器检查：**PASS**（wcc 14/14，wcsc 15/15）
- 真实后端 HTTP 聚合：**PASS**
- 后端回归：**PASS**（200/200）
- 微信开发者工具真实运行/页面功能：**PASS**（19 项真实交互/异常检查）
- 四档尺寸视觉与 8 类真实截图：**PASS**（73 张真实 PNG，逐张核对，0 布局越界）
- **A2-1 阶段整体测试结论：PASS。可申请阶段验收通过；完成后停止，不进入 A2-2。**