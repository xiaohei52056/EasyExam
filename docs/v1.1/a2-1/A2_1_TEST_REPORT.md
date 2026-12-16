# 考易通 EasyExam V1.1 A2-1 测试报告

> 阶段：V1.1 A2-1 学生端五 Tab 主框架与首页开发
> 测试日期：2026-12-16
> 分支：`feature/v1.1-a2-student-exam`
> 上游基线：`b0c1c167dc27d4e850f42e6e00e639bd0985e456`（`b0c1c16`）
> 代码提交：`86a2110`、`3c5efa4`；测试与证据提交：`808e175`
>
> **测试结论：自动化/编译/真实后端验证 PASS；微信开发者工具真实运行与视觉测试 BLOCKED（未完成），因此阶段整体不得判定 PASS。**

---

## 1. 测试结论摘要

| 测试类别 | 状态 | 结果摘要 | 证据 |
|---|---|---|---|
| Git 基线核验 | PASS | 分支正确、HEAD 为 `b0c1c16` 完整提交、开工前 clean | 命令输出 |
| 静态检查 `scripts/check-miniprogram.js` | PASS | js=20、json=18、wxml=14、wxss=15；13 页面完整；TabBar 路径与图标存在 | `automated-results.json` |
| 本阶段自动化 `scripts/verify-v11-a2-1.js` | PASS | 29/29 项通过 | `automated-results.json` |
| 官方 WXML 编译器 `wcc.exe` | PASS | 14/14 文件 exit 0 | `official-compiler-check.json` |
| 官方 WXSS 编译器 `wcsc.exe -lc` | PASS | 15/15 文件 exit 0 | `official-compiler-check.json` |
| 真实后端接口聚合联调 | PASS | `me/exams/history/logout/401` 全部符合预期 | `http-aggregation.json` |
| 后端全量回归 `mvn test` | PASS | 200 tests / 27 classes，0 failures / 0 errors / 0 skipped | Maven 输出 |
| 微信开发者工具真实运行 | **BLOCKED** | `islogin=false`；open code 10；auto `APPID_ERROR`；9420 未监听 | `devtools-blocker.json` |
| 15.2 真实页面功能测试 | **未执行（BLOCKED）** | 静态/模拟覆盖通过，真实模拟器交互未跑 | 本报告第 7 节 |
| 15.3 四尺寸视觉与 8 类截图 | **未执行（BLOCKED）** | 0 张真实截图 | `A2_1_UI_ACCEPTANCE_REPORT.md` |

---

## 2. 测试环境

| 项目 | 值 |
|---|---|
| 操作系统 | Windows（本机，完全访问模式） |
| Node.js | v22.23.2（通过 `scripts/env.ps1` 启用） |
| npm | 10.9.8（本阶段未安装新依赖） |
| Java（测试运行时） | OpenJDK 21.0.13.1 LTS（本机现有运行时，未改项目源码/POM） |
| Maven | Apache Maven 3.9.16 |
| 后端服务 | Spring Boot 本地实例 `http://127.0.0.1:8080` |
| 小程序工程 | `D:\vibe coding\EasyExam\easyexam-miniprogram` |
| 微信开发者工具 | `D:\微信web开发者工具`，CLI `cli.bat` |
| 官方独立编译器 | `wcc.exe`（v0.5vv_20211229_syb_scopedata，cli 20230804）；`wcsc.exe`（v0.4me_20200724_db） |
| 演示账号 | 使用本地 `scripts/.env.local` 中现有演示学生账号；报告与证据不包含密码/Token |

---

## 3. Git 基线核验

开工前执行：

```powershell
cd D:\vibe coding\EasyExam
git status --short --branch
git rev-parse HEAD
git log -8 --oneline --decorate
```

结果：

- 分支：`feature/v1.1-a2-student-exam`
- HEAD：`b0c1c167dc27d4e850f42e6e00e639bd0985e456`（`b0c1c16 docs: complete v1.1 a2 pre 1 acceptance`）
- 工作区 clean
- 未执行 merge / rebase / reset

---

## 4. 静态检查

执行命令：

```powershell
. .\scripts\env.ps1
node .\scripts\check-miniprogram.js
```

结果：PASS。

- 检查统计：`checked js=20 json=18 wxml=14 wxss=15`
- 页面注册：13 个页面完整（login/home/hall/learning-center/messages/profile/exam-calendar/detail/answer/result/review/history/index）
- `appJson.pages[0] === 'pages/login/login'` 校验通过
- `tabBar.list` 5 个页面全部存在于 `pages`，10 张图标文件存在
- 页面 JS 语法检查通过；JSON 可解析；WXML/WXSS 基础结构检查通过

证据：`docs/evidence/v11-a2-1/automated-results.json`（`staticChecks` 字段）。

---

## 5. 本阶段自动化脚本（29 项）

执行命令：

```powershell
. .\scripts\env.ps1
node .\scripts\verify-v11-a2-1.js
```

结果：**29 / 29 PASS**。证据：`docs/evidence/v11-a2-1/automated-results.json`。

### 5.1 测试项明细

| # | 测试项 | 结果 |
|---|---|---|
| 1 | 静态检查 `scripts/check-miniprogram.js` 通过 | PASS |
| 2 | `app.json` 注册五 Tab 原生 tabBar 与全部页面 | PASS |
| 3 | 10 张 TabBar 图标存在、81×81、透明底、普通灰/选中蓝且视觉居中 | PASS |
| 4 | 旧页面路由与参数协议保持、无新增伪造 API 或重复请求层 | PASS |
| 5 | `auth.requireLogin`：无 Token 清理会话并跳登录，有 Token 放行 | PASS |
| 6 | auth 并发 401 单次跳登录、登录页不重复重定向 | PASS |
| 7 | `auth.setSession` / `clearSession` 保留原存储键并兼容旧流程 | PASS |
| 8 | request 注入 Token 并解析 `code=0` 响应 | PASS |
| 9 | request 统一错误语义：400/403/404/409/5xx/超时/断网 | PASS |
| 10 | request 401 统一清理本地登录态并跳转登录页 | PASS |
| 11 | 并发 401 不产生重复登录页跳转 | PASS |
| 12 | 登录页自身 401 不重复重定向并保留业务文案 | PASS |
| 13 | `utils/api.js` 复用 request 层且原接口路径/方法保持兼容 | PASS |
| 14 | format 状态映射符合 A2-PRE-1 发布状态约定（不泄露未发布分数） | PASS |
| 15 | calendar 纯逻辑：日期范围标记、月切换、默认月份、日期文案 | PASS |
| 16 | 首页：并行调用 `me/exams(1,20)/history(1,30)`，真实聚合且交互跳转正确 | PASS |
| 17 | 首页：接口失败展示真实错误与重试入口，不静默显示 0 | PASS |
| 18 | 五个 Tab 页面 `onShow` 均校验登录态，未登录跳转登录页 | PASS |
| 19 | 登录页：成功后进入 home、已登录不循环、非学生账号拦截、防重复提交 | PASS |
| 20 | index 旧入口兼容：按登录态跳 home 或 login | PASS |
| 21 | 考试 Tab：保留大厅列表/状态/详情/继续/成绩入口与下拉刷新 | PASS |
| 22 | 考试 Tab：加载失败展示错误重试并可恢复 | PASS |
| 23 | 学习 Tab：接入真实 `history(1,3)` 入口，错题本/学习记录仅建设占位 | PASS |
| 24 | 消息 Tab：不调接口、不伪造消息，展示真实空状态并预留列表结构 | PASS |
| 25 | 我的 Tab：调用 me 展示真实字段、错误重试、退出调用 logout 并可靠清理本地会话 | PASS |
| 26 | 考试日历：真实考试日期标记、月份切换、点击日期/考试、部分加载说明 | PASS |
| 27 | 考试日历：全部考试已加载时显示完整范围说明 | PASS |
| 28 | 考试日历：接口失败可重试；无考试数据时展示正常空状态 | PASS |
| 29 | WXML 页面状态结构检查（首页/大厅/学习/消息/我的/日历） | PASS |

说明：以上页面逻辑测试通过 Node 沙箱 Mock 页面/`wx`/接口运行，属于自动化逻辑测试，**不等同于**微信开发者工具模拟器真实点击测试。

---

## 6. 官方 WXML/WXSS 编译器检查

为在 IDE 未登录条件下尽量验证小程序模板与样式可编译性，直接调用微信开发者工具目录内独立编译器：

- `wcc.exe`：对 `easyexam-miniprogram` 下 14 个 `.wxml`（1 个组件 + 13 个页面）逐文件编译，**14/14 exit 0**
- `wcsc.exe -lc`：对 15 个 `.wxss`（`app.wxss` + 1 个组件 + 13 个页面）逐文件编译，**15/15 exit 0**

证据：`docs/evidence/v11-a2-1/official-compiler-check.json`（含每个文件 exitCode、输出字节数、message）。

边界：仅证明 WXML/WXSS 语法和编译通过，**不证明**模拟器渲染、组件运行、交互或视觉布局正确。

---

## 7. 任务书 15.2 页面功能测试覆盖矩阵

| # | 任务书测试项 | 自动化/静态验证 | 真实 DevTools 验证 | 证据/说明 |
|---|---|---|---|---|
| 1 | 未登录启动进入 login | PASS（auth.requireLogin / login 逻辑 mock） | 未执行（BLOCKED） | 测试 5、18、19；login 为 pages[0] |
| 2 | 登录成功进入首页 | PASS（login.js mock：`switchTab home`） | 未执行（BLOCKED） | 测试 19 |
| 3 | 首页五 Tab 正常切换 | 部分：tabBar 5 项配置与目标页面已校验 | 未执行（BLOCKED） | 测试 2；真实点击切换需模拟器 |
| 4 | 考试 Tab 仍能加载考试列表 | PASS（hall mock 调 `listExams(1,20)`） | 未执行（BLOCKED） | 测试 21、22 |
| 5 | 学习 Tab 能查看真实历史记录入口 | PASS（history 入口 + `history(1,3)` mock） | 未执行（BLOCKED） | 测试 23 |
| 6 | 消息 Tab 空状态正常 | PASS（无接口、`messages=[]`、WXML 空态） | 未执行（BLOCKED） | 测试 24、29 |
| 7 | 我的 Tab 展示真实用户信息 | PASS（mock me + 真实后端 me DTO 字段核对） | 未执行（BLOCKED） | 测试 25；`http-aggregation.json` |
| 8 | 退出登录返回 login | PASS（logout mock + 本地清理 + 跳转逻辑） | 未执行（BLOCKED） | 测试 25 |
| 9 | index 旧入口兼容 | PASS（token → home；无 token → login mock） | 未执行（BLOCKED） | 测试 20 |
| 10 | 旧 detail/answer/result/review/history 路由兼容 | PASS（路由注册、参数与保存重试静态检查） | 未执行（BLOCKED） | 测试 4 |
| 11 | 首页考试卡片能进入 detail | PASS（home mock 点击跳 `detail?examId=`） | 未执行（BLOCKED） | 测试 16 |
| 12 | 首页下拉刷新正常 | PASS（onPullDownRefresh 调用 loadData 并 stopPullDownRefresh 静态/mock） | 未执行（BLOCKED） | 测试 16/17 |
| 13 | 日历月份切换正常 | PASS（calendar 纯逻辑 + 页面 mock） | 未执行（BLOCKED） | 测试 15、26 |
| 14 | 日历点击考试进入详情 | PASS（calendar 页面 mock 跳 detail） | 未执行（BLOCKED） | 测试 26 |
| 15 | Token 失效后统一跳登录 | PASS（request 401 mock + auth 单次跳转） | 未执行（BLOCKED） | 测试 10、11 |
| 16 | 并发 401 不产生多个重复登录页面 | PASS（并发 mock 校验 reLaunch 次数为 1） | 未执行（BLOCKED） | 测试 6、11 |
| 17 | 网络失败时能显示重试 | PASS（首页/大厅/学习/日历/我的错误分支 mock） | 未执行（BLOCKED） | 测试 17、22、25、28 |
| 18 | 小屏幕布局不溢出 | 仅静态样式核对（rpx/flex-wrap/word-break/min-width） | 未执行（BLOCKED） | 需四档尺寸视觉验收 |

汇总：自动化/静态/编译层面能覆盖的项目均通过；**15.2 要求的真实页面交互测试尚未执行**，不能凭 mock 结果宣称真机/模拟器通过。

---

## 8. 真实后端 HTTP 联调

连接真实 Spring Boot 后端 `http://127.0.0.1:8080`，使用演示学生账号（证据不含 token/password）。结果摘要：

| 请求 | 结果 |
|---|---|
| `POST /api/auth/login` | 成功（token 省略） |
| `GET /api/auth/me` | `id=2, username=student01, realName=李同学, role=STUDENT`，返回字段 `id/username/realName/role` |
| `GET /api/student/exams?page=1&size=20` | `total=43`，`records=20`，`partiallyLoaded=true`；`ENDED=4, SUBMITTED=16`；开始日期 2026-12-10 ~ 2026-12-11；结束日期 2026-12-11 ~ 2027-01-10 |
| `GET /api/student/history?page=1&size=30` | `total=29`，`records=29`，`releaseStatusCounts: PUBLISHED=29` |
| `POST /api/auth/logout` | `code=0, message=OK`（无状态 JWT 仅接口确认） |
| `GET /api/auth/me`（无效 token） | HTTP `401` |

证据：`docs/evidence/v11-a2-1/http-aggregation.json`。

---

## 9. 后端回归测试

执行目录：`easyexam-server`；命令：

```powershell
mvn -q -DskipTests=false test
```

结果：`SUREFIRE_SUM run=200 failures=0 errors=0 skipped=0 classes=27`，退出码 `EXIT=0`。

- 本阶段未修改任何后端源码、POM、SQL/迁移文件。
- 回归证明既有 V1.0/V1.1 后端测试未被破坏。

---

## 10. 微信开发者工具真实运行尝试（阻塞记录）

| 步骤 | 命令/动作 | 实际结果 |
|---|---|---|
| 1 | 调用 `D:\微信web开发者工具\cli.bat islogin` | `{"login":false}` |
| 2 | `cli open --project "D:\vibe coding\EasyExam\easyexam-miniprogram"` | `code: 10`「需要重新登录」 |
| 3 | `cli auto --project "D:\vibe coding\EasyExam\easyexam-miniprogram" --auto-port 9420` | `APPID_ERROR`「需要重新登录」 |
| 4 | 检查 `127.0.0.1:9420` | 未监听（automator 无法连接） |

证据：`docs/evidence/v11-a2-1/devtools-blocker.json`；原始日志在 `logs/a2-1-cli-open.log`、`logs/a2-1-cli-auto.log`（运行日志，未纳入交付提交）。

影响：无法在模拟器真实启动小程序，无法执行真实点击交互、无法获取任何运行截图；15.3 视觉验收与 15.2 真实交互测试均标记未完成，未伪造结果。

---

## 11. 未执行/未完成测试清单

1. 微信开发者工具模拟器真实启动与编译运行。
2. 15.2 真实页面功能交互测试（上表「真实 DevTools 验证」列全部未执行）。
3. 375×667、390×844、430×932、768×1024 四档尺寸视觉检查。
4. 8 类关键页面/状态真实截图。
5. 真实停后端/断网场景下的 UI 错误态与重试点击。
6. 真实模拟器 Token 失效并发 401 的页面栈验证。

恢复方式：人工扫码登录微信开发者工具后，启动真实后端与模拟器，按 `A2_1_UI_ACCEPTANCE_REPORT.md` 第 10 节步骤补测并补充证据。

---

## 12. 最终测试状态

- 自动化静态检查：**PASS**
- 官方编译器检查：**PASS**
- 真实后端接口聚合：**PASS**
- 后端回归：**PASS**
- 微信开发者工具真实运行/页面功能/视觉截图：**BLOCKED（未完成）**
- **A2-1 阶段整体测试结论：BLOCKED，待人工登录 DevTools 补测；不得标记阶段 PASS，不得进入 A2-2。**