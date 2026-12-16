# 考易通 EasyExam V1.1 A2-2 测试报告

- 执行日期：2026-12-16
- 分支：`feature/v1.1-a2-student-exam`；开工基线：`7a1ce138226a7171e9fe842f67c0116ae6bbf683`
- 运行环境：Windows 本机；微信开发者工具真实模拟器（SDK 3.18.2）；后端 `http://127.0.0.1:8080`（最终监听 PID 9852）；MySQL 8.x 演示库。
- 总体结论：**自动化、官方编译器、后端 `mvn test`、真实 HTTP、真实微信开发者工具 UI 与四档尺寸视觉验收全部执行并通过；A2-2 无未关闭产品缺陷。** 未覆盖边界均在“限制与说明”中如实列出。

---

## 1. 静态检查与官方编译

| 项目 | 命令 | 结果 | 证据 |
|---|---|---|---|
| 小程序静态检查 | `node scripts/check-miniprogram.js` | **PASS**：JS 25、JSON 21、WXML 17、WXSS 18；页面 15 个（含新增 `exam-category`、`exam-confirm`） | 终端输出 / 自动化首项 |
| A2-2 自动化 | `node scripts/verify-v11-a2-2.js` | **PASS 44/44**（0 failed），2026-12-16T10:21:05Z–10:21:10Z | `docs/evidence/v11-a2-2/automated-results.json` |
| 微信官方 WXML 编译 | `node scripts/verify-v11-a2-2-compiler.js`（`wcc.exe`） | **PASS 17/17** | `docs/evidence/v11-a2-2/official-compiler-check.json` |
| 微信官方 WXSS 编译 | 同上（`wcsc.exe`） | **PASS 18/18** | `docs/evidence/v11-a2-2/official-compiler-check.json` |
| 后端全量回归 | `mvn test`（`easyexam-server`） | **PASS**：Tests run 200，Failures 0，Errors 0，Skipped 0；BUILD SUCCESS，23.798s | `logs/a2-2-mvn-test.log`、`docs/evidence/v11-a2-2/mvn-test-summary.json` |

说明：上述静态/自动化/官方编译命令在最终 CSS 修复后（18:21）重新完整执行并通过；`mvn test` 在 18:14 执行，A2-2 未修改任何后端文件。

---

## 2. 页面自动化覆盖（44 项）

`scripts/verify-v11-a2-2.js` 以 Node 严格断言覆盖静态结构、纯逻辑、组件/页面逻辑与旧页面兼容，不依赖伪造运行截屏：

| 范围 | 覆盖要点 |
|---|---|
| 静态文件与注册 | `check-miniprogram.js` 通过；新页面四件套存在；`app.json` 注册分类/确认页且保留五 Tab 与旧页面 |
| `utils/exam-list.js` | 6 分类与 5 状态映射；卡片字段缺省；未开放成绩不显示分数；卡片按钮语义（answer/result/detail）；范围提示含 loaded/total；筛选/搜索；分页去重；概览真实计数；非法分类归一化 |
| `utils/exam-flow.js` | 详情/确认 5 状态文案、主次按钮与禁用；已交卷发布状态（已发布/待阅卷/待发布/读取失败/核对中）；`start` 错误分类（401/403/404/409 各子类/5xx/断网/超时/400/未知）；`buildLoadError` 可重试边界 |
| `components/exam-browser` | 首屏加载、真实分页参数、加载更多与去重、并发重复点击只发一次请求、刷新复用 Promise 与过期序号丢弃、刷新失败保留旧列表、加载更多失败独立重试、分类/搜索空态与重置、卡片跳转参数、范围提示 |
| `pages/hall/hall` | 保留 Tab 路由与登录守卫；消费 `examListDirty` 后刷新并清零；下拉刷新 `stopPullDownRefresh`；分类入口 `navigateTo` 传 `category/title` |
| `pages/exam-category/exam-category` | query 归一化；登录守卫；复用 `exam-browser` 配置；返回大厅/刷新/下拉刷新；**`examListDirty` 时 refresh 且不消费清 false**（A2-2-UI-01 断言） |
| `pages/detail/detail` | `examId` 兼容；各状态主次按钮；AVAILABLE 只进确认页不调用 start；IN_PROGRESS 带真实 recordId 进 answer；SUBMITTED 只读 result 发布状态且不展示分数；`onShow` 静默刷新失败保留详情并显示 refreshError；401 交请求层 |
| `pages/exam-confirm/exam-confirm` | 真实详情核对；连续点击 `_submitLock` 只触发一次 start；使用后端 recordId/examId `redirectTo` answer；缺 recordId/redirect 失败受控；401/403/404/409/5xx/断网/超时/400 分支；409 可重新核对；断网超时不自动重试、显式重试依赖后端幂等；脏标记置 true |
| 旧页面兼容 | 未改 `answer/result/review/history`；对比真实参数约定；`result/review` 对 401 与 409 的原有受控错误保持 |

自动化结果：`status=PASS, total=44, passed=44, failed=0`。

---

## 3. 真实 HTTP 联调

`scripts/verify-v11-a2-2-http.js` 对真实后端与真实数据库执行 18 项检查，结果 **18/18 PASS**（详见 `A2_2_API_INTEGRATION_REPORT.md` 与 `http-a2-2.json`）：

- 真实学生/教师登录、`/api/auth/me`；
- 通过教师真实接口创建并发布 83/84/85 三场验收考试；
- 真实分页 total/排序、未开始位于靠后页、size 上限 50；
- 详情真实字段、不泄露答案；
- 开考前 start 409 且不建记录；已结束 start 409；不存在详情 404；
- 未带 Token 401、无效 Token 401、教师 Token 403；
- 既有已交卷 result 返回发布状态。

---

## 4. 微信开发者工具真实 UI 验收

全部真实运行证据位于 `docs/evidence/v11-a2-2/ui/`；主截图 **121 张**（390×844 52 张；375×667、430×932、768×1024 各 23 张），修复前对照 9 张单独存放在 `ui/defects/`。截图由真实 DevTools 模拟器的 `mp.screenshot()` 生成，未使用浏览器模拟或代码绘图。

### 4.1 390×844 真实交互（含异常、409、修复回归）

| 证据 JSON | 结果 | 覆盖 |
|---|---|---|
| `online-390x844.json` / `online-390x844-pre-fix.json` | 14 checks PASS / 16 截图 | 真实登录→大厅 20/46；分类与搜索；分页 20→40→46 与并发双击；下拉刷新；独立分类页；详情 85 AVAILABLE；确认 85；连点保护后仅 1 条记录并 redirect answer（recordId=663，5 题，倒计时 1:29:59）；返回详情静默转 IN_PROGRESS；发现 A2-2-UI-01。脚本末尾等待过期条件超时（非产品缺陷） |
| `fix-regression-390x844.json` | 3 截图 | A2-2-UI-01 修复后：分类页 available 进 84 确认→真实开始→answer（recordId=664，5 题，HTTP IN_PROGRESS）→返回详情 IN_PROGRESS→返回分类页自动刷新 available 0 / inProgress 2，过期卡片移除，dirty 仍 true；脚本末尾自身簿记 TypeError（产品断言已通过，非产品缺陷） |
| `fix-regression-hall-390x844.json` | 1 截图 | 返回大厅消费 dirty=false，大厅刷新 20/46，84/85 均 IN_PROGRESS（recordId 664/663） |
| `online-rest-390x844.json` | 10 checks PASS / 14 截图 | 详情/确认 83 NOT_STARTED 禁用；详情 1 SUBMITTED 已发布主按钮查看结果且无分数泄漏；旧 result（80 分）/review（5 题、80 分）/history（29 条）/answer（663）兼容且与 HTTP 对齐；详情/确认 404；确认缺 examId 受控错误；清会话访问 exam-confirm/exam-category/detail 均跳 login 且栈 `[login]`；重新真实登录后大厅 20/46 无循环 |
| `conflict-409-390x844.json` | 5 checks PASS / 4 截图 | 确认页 84 IN_PROGRESS(664) → 外部真实 HTTP `POST /submit` 成功交卷 → 旧确认页点「继续答题」触发真实 start 409「本场考试已交卷」，停留确认页显示错误卡「无法开始考试」→ 额外 HTTP start 仍 409 → 点「重新核对考试状态」显示 SUBMITTED 已发布，主按钮查看结果并进入 result 同 recordId 664，无新记录 |
| `errors-390x844.json` | 6 checks PASS / 10 截图 | 无效 token 真实 401 清会话跳 login 栈 `[login]`；教师 token 真实 403（大厅错误态、确认页「无权访问该考试」）；真实停止后端 PID 13664 → 8080 ECONNREFUSED，大厅/确认/分类页真实网络错误态；真实重启（PID 9852，startupMs 21574）后刷新恢复 20/46；真实本地 TCP 黑洞 `127.0.0.1:18080`（acceptedConnections=1）触发请求超时「网络连接超时，请检查网络后重试」（从 reLaunch 起 12614ms）；还原 8080 并关闭黑洞后刷新恢复 |
| `fix-size-390x844.json` | 2 checks PASS / 4 截图 | A2-2-UI-03 修复后重采 390 未开始详情/确认页，禁用主按钮文字清晰可读；旧图保存在 `defects/` |
| `tabs-compat-390x844.json` | 4 checks PASS / 4 截图 | 学习中心、消息中心、我的（真实用户李同学/student01）、考试日历真实页面正常打开 |

### 4.2 四档尺寸与布局边界审计

| 尺寸 | 证据 JSON | 最终主截图 | 布局边界审计（口径内） | 结果 |
|---|---|---|---|---|
| 375×667 | `ui/size-375x667.json` | 23 张（373×663） | 23 次 / 412 个元素 / 0 越界 | PASS |
| 390×844 | 上述 390 各阶段 JSON | 52 张（307×663） | 60 次 / 640 个元素 / 0 越界（online 28/397、fix-regression 2/10、hall 2/53、rest 14/105、errors 14/75）；修复后补拍未计入自动计数，已人工核对 | PASS |
| 430×932 | `ui/size-430x932.json` | 23 张（306×663） | 23 次 / 412 个元素 / 0 越界 | PASS |
| 768×1024 | `ui/size-768x1024.json` | 23 张（498×663） | 23 次 / 412 个元素 / 0 越界 | PASS |

> 汇总：四档可计数边界审计 **129 次 / 1876 个元素检查 / 0 越界**（390 按 60/640 计，三档新增尺寸各 23/412）。375/430/768 均在最终代码（含 A2-2-UI-02/03 修复）下重新采集。

---

## 5. 缺陷回归记录

| 缺陷 | 发现方式 | 修复后验证 |
|---|---|---|
| A2-2-UI-01 分类页返回未随开始考试刷新 | 390 真实 UI（online 阶段） | `fix-regression-390x844.json` 真实点击开始→answer→返回详情→分类页自动刷新；`fix-regression-hall-390x844.json` 大厅消费 dirty；自动化新增断言，44/44 PASS |
| A2-2-UI-02 768 平板按钮文字截断/分页折行 | 四档视觉人工查看（放大核对） | 768 重新采集 23 张；人工核对确认页/详情页/大厅分页/未开始禁用按钮文字完整；23 次审计/412 元素/0 越界；自动化 44/44、官方编译 PASS |
| A2-2-UI-03 未开始禁用主按钮低对比 | 四档视觉人工查看 | 375/430/768 重采全部 23 张并人工复查「尚未开始」按钮清晰可读；390 重采 4 张（`fix-size-390x844.json`）；自动化 44/44、官方编译 PASS |

验收脚本自身问题 2 次（均非产品缺陷，已在证据 JSON 保留原始 `error`）：

1. `online-390x844-pre-fix.json`：最后一阶段等待「开始后 examId=85 仍在可参加筛选」超时；因 85 已真实变为 `IN_PROGRESS`，属脚本条件过期，不是页面失败。后续拆分为 `fix-regression` 与 `online-rest` 两个脚本完成验证。
2. `fix-regression-390x844.json`：产品断言全部完成后，脚本写 `evidence.regression.layout` 未初始化导致 TypeError；产品结果不受影响，大厅消费验证另由 `fix-regression-hall-390x844.json` 完成。

---

## 6. 限制与说明（如实记录）

- **5xx**：仅在页面自动化中以构造错误覆盖；未在真实 UI 制造真实 5xx（未修改后端来制造故障），不将其描述为真实网络实测。
- **断网/超时**：真实 UI 采用“停止本机后端（ECONNREFUSED）”与“本地 TCP 黑洞端口触发真实请求超时”两种真实本地故障；未单独物理断开网卡/拔网线。
- **并发 401**：沿用 A2-1 已验收的 `utils/request.js` 单次跳转保护；A2-2 真实 UI 实测了无效 Token 单次 401 清会话跳转，未在真实 UI 另行制造并发多请求 401 场景。
- **成绩未开放**：真实演示库当前没有“含人工题待阅卷/待发布”的已交卷记录；详情/确认未发布分支通过页面自动化构造真实 DTO 形态验证，并结合既有 A2-PRE-1 后端真实 HTTP 证据；未修改数据库来伪造人工题记录。
- **截止时间边界**：后端超时状态机由既有 `StudentExamTimeoutTest` 等单元测试覆盖（本阶段未改后端）；真实 UI 未篡改系统时钟；前端对真实 409 超时语义的展示由自动化覆盖，真实 UI 覆盖了 409 已交卷冲突。
- **`verify-v11-a2-1.js` 未重跑**：A2-2 按任务书升级了大厅与详情，A2-1 旧断言已被取代，且重跑会覆盖 A2-1 证据；A2-1 文档与证据保持原样。A2-2 自身静态、页面自动化、编译器与真实 UI 已全量重跑。
- 375/430/768 的截图在修复后已更新为最终版本；390 仅受影响的两张未开始页底部图因 A2-2-UI-03 重采，其他 390 既有截图反映的是修复前界面，但对应页面区域未受后续 CSS 影响（修复限定在 `detail/exam-confirm/exam-browser` 相关按钮与禁用态，390 按钮布局规则仅在 `min-width:600px` 生效）。

---

## 7. 测试结论

**PASS。** 所有要求的静态检查、官方编译器、`mvn test`、真实 HTTP、真实 DevTools UI 与四档尺寸视觉验收均已实际执行并留证；3 项产品缺陷均修复并回归；未发现未关闭的 A2-2 范围缺陷。