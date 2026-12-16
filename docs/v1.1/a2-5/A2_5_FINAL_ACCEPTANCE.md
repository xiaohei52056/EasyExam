# 考易通 EasyExam V1.1 / A2-5 最终验收报告

## 1. 验收结论

**阶段状态：PASS**

V1.1 / A2-5「答题卡与考试恢复能力完善」已完成实现、自动化、官方编译器检查、Maven 全量回归、真实 HTTP + MySQL + JWT、真实微信开发者工具 UI 主流程与四档真实尺寸验收。阶段目标已形成完整闭环：

**七题型答题卡保存状态 + 跳题 + 本地标记 → 一致的高可靠答案保存 → 服务端优先的考试恢复（含小程序重启首页入口）→ MEDIA 附件恢复 → 服务端时钟倒计时恢复 → 超时自动交卷幂等与持久化 → 结果页。**

本阶段完成后停止，等待负责人验收，不进入后续阶段。

## 2. 基线与边界

| 项 | 结果 |
|---|---|
| 分支 | `feature/v1.1-a2-student-exam` |
| 开工 HEAD | `a0c6d35079abd42d294649d95e306b370af699ed`（A2-4 PASS，工作区 clean） |
| 接口变更 | 无新增接口、无新增请求/响应字段 |
| 数据库迁移 | 无新增迁移；01–07 未修改；未改写历史记录 |
| 后端改动 | 仅超时自动交卷 409 的事务提交修复（新增 `ExamTimeoutSubmittedException`；`StudentExamService` 三处 `noRollbackFor`；新增 1 项单测）；未改评分/阅卷/发布规则 |
| 小程序改动 | `utils/answer-session.js`（新增）、`answer-model.js`、`answer-saver.js`、`auth.js`、`pages/answer/*`、`pages/home/*` |
| 教师端 / 其他页面 | 未修改；范围冻结遵守 |
| 旧证据 | `docs/evidence/v11-a2-3/`、`docs/evidence/v11-a2-4/`、`docs/v1.1/a2-3/`、`docs/v1.1/a2-4/` 只读未覆盖 |

## 3. 交付内容

### 3.1 代码

| 交付 | 路径 | 说明 |
|---|---|---|
| 本地会话/租约模块（新增） | `easyexam-miniprogram/utils/answer-session.js` | 版本化会话缓存、活跃记录指针、题目标记、草稿基线、损坏/版本/归属探测、页面写入租约、登出清理入口 |
| 答题模型 | `easyexam-miniprogram/utils/answer-model.js` | 7 状态图标与 `cardStateOf`、服务端附件过滤、恢复补丁、服务端答案指纹 |
| 保存队列 | `easyexam-miniprogram/utils/answer-saver.js` | 防抖/串行/版本保护 + `canSend`/`onInFlightChange`/缺失回显保护/`retryPending()` |
| 认证清理 | `easyexam-miniprogram/utils/auth.js` | `clearSession` 清理 A2-5 临时缓存 |
| 答题页 | `easyexam-miniprogram/pages/answer/answer.{js,wxml,wxss}` | 服务端优先恢复、答题卡八图例/七题型状态/标记/跳题、服务端时钟倒计时、超时自动交卷幂等、错误收敛、MEDIA 恢复 |
| 首页 | `easyexam-miniprogram/pages/home/home.{js,wxml,wxss}` | 继续未结束考试恢复卡片（小程序重启入口） |
| 后端超时异常 | `easyexam-server/src/main/java/com/easyexam/common/ExamTimeoutSubmittedException.java` | 超时自动交卷 409 专用业务异常 |
| 后端服务 | `easyexam-server/src/main/java/com/easyexam/student/service/StudentExamService.java` | 三处 `@Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)` |
| 后端测试 | `easyexam-server/src/test/java/com/easyexam/student/service/StudentExamServiceV11Test.java` | 新增 `timeoutAutoSubmitUsesNoRollbackException` |

### 3.2 验证脚本（`scripts/`）

- `verify-v11-a2-5.js`（前端自动化 26 项）
- `verify-v11-a2-5-http.js`（真实 HTTP + MySQL 63 项）
- `prepare-v11-a2-5-ui-fixture.js`（真实 UI 夹具准备，输出不含密码/JWT）
- `verify-v11-a2-5-ui.js`（真实 DevTools 主流程 20 项）
- `verify-v11-a2-5-ui-size.js`（真实 DevTools 尺寸验收，每档 6 项）
- 临时回归副本 `scripts/_a25_*.js` 在产出独立证据后已清理，未提交。

### 3.3 文档（`docs/v1.1/a2-5/`，共 11 份）

1. `A2_5_PRE_AUDIT.md` — 执行前基线审计
2. `A2_5_ANSWER_CARD_DESIGN.md` — 答题卡七题型保存状态设计
3. `A2_5_SAVE_CONSISTENCY.md` — 保存状态机与一致性
4. `A2_5_RECOVERY_FLOW.md` — 考试恢复流程（含小程序重启）
5. `A2_5_COUNTDOWN_DESIGN.md` — 倒计时恢复与超时交卷
6. `A2_5_MEDIA_RECOVERY.md` — MEDIA 附件恢复
7. `A2_5_API_MAPPING.md` — 接口与字段映射
8. `A2_5_TEST_REPORT.md` — 测试报告
9. `A2_5_REAL_UI_ACCEPTANCE.md` — 真实 UI 与四档尺寸验收
10. `A2_5_LIMITATIONS.md` — 遗留问题与限制
11. `A2_5_FINAL_ACCEPTANCE.md` — 本最终验收报告

### 3.4 证据（`docs/evidence/v11-a2-5/`）

- `automated-results.json`（26/26 PASS）
- `official-compiler-check.json`（wcc 18/18、wcsc 19/19）
- `mvn-test-summary.json`、`mvn-test.log`（236 tests，0 failure/error/skipped）
- `http-a2-5.json`、`a2-5-seed.sql`（63/63 PASS）
- `ui/ui-a2-5.json` + 9 张主流程截图
- `ui/ui-size-375x667.json`、`ui-size-430x932.json`、`ui-size-768x1024.json` + 三档各 2 张截图
- `ui-fixtures.json`、`ui/ui-fixtures-main-390x844.json`
- `regression-pre-1/`、`regression-pre-2/`、`regression-a2-3-http/`、`regression-a2-4-auto/`、`regression-a2-4-http/`（全部 PASS）
- `regression-a2-3/`（旧 A2-3 前端脚本 23/36，13 项旧契约断言失败证据，如实保留）
- 已扫描：证据中无 JWT 明文（`eyJhbGci` 命中 0）与密码明文

## 4. 验收标准逐项核对

| 验收标准 | 结果 | 依据 |
|---|---|---|
| 七题型答题卡保存状态完整 | PASS | `CARD_MARKS` 7 状态 + `cardStateOf` 映射；自动化第 1–3、11 条；主流程 UI 第 10 条（8 图例、7 题、汇总） |
| 答题卡跳题与本地标记 | PASS | 答题卡题号跳转 FILL、保留标记（UI 第 12–13 条，截图 03/04）；标记不改变答案与计数（自动化第 11 条、UI 第 8 条，截图 02） |
| 保存状态机与旧响应不覆盖新答案 | PASS | 保存器版本保护 + 在途再次修改忽略旧响应（自动化第 7–9、12 条）；缺失回显不伪装成功（第 6、9 条）；`retryPending` 网络恢复重试（第 13 条） |
| 服务端答案优先的恢复 | PASS | 自动化第 10、14、15 条（基线不一致丢弃本地旧草稿；一致时恢复未保存草稿）；真实 UI 第 3–7、19 条；真实 HTTP 第 61 条 |
| 小程序重启恢复（首页入口） | PASS | `home.checkResumeExam()` + UI 第 17–19 条（截图 06/07：重启后首页显示继续卡片，点击返回答题页恢复标记/位置/服务端答案）；自动化第 16、25、26 条 |
| MEDIA 附件恢复 | PASS | 仅 `bound` + 非空 `fileKey`；自动化第 23 条；主流程 UI 第 6、14 条（截图 05）；真实 HTTP 第 18–39、45 条 |
| 倒计时恢复与超时不重复 | PASS | 服务端 `serverTime/deadline` 基准、回拨不延长（自动化第 19 条）；归零单次交卷（第 20–21 条）；真实 UI 第 16、20 条（记录 762 初始余 11 秒、约 13.0 秒后 `TIMEOUT_SUBMITTED`，DB 一致）；真实 HTTP 第 63 条；后端事务修复 + Maven 236 通过 |
| 兼容 V1.0 / V1.1 | PASS | Maven 236/236；真实 HTTP 63/63（含 V1.0 旧考试/旧记录回归）；A2-PRE-1 12/12、A2-PRE-2 79/79、A2-3 HTTP 59/59、A2-4 前端 49/49、A2-4 HTTP 62/62 |
| 真实后端 / MySQL / JWT | PASS | `http-a2-5.json` 与 `a2-5-seed.sql`；UI 夹具由真实后端登录与保存创建 |
| 真实微信开发者工具验收 | PASS | DevTools Stable 2.02.2609250；主流程 20/20、9 截图、0 布局问题；390×844 运行时尺寸校验通过 |
| 四档真实尺寸 | PASS | 375×667 6/6、390×844 主流程、430×932 6/6、768×1024 6/6；各档运行时尺寸校验 + 版面边界 0 问题；430/768 经 DevTools 原生「机型」菜单选择 |
| 证据真实、无占位/硬编码成绩 | PASS | 所有断言基于真实接口响应、数据库状态与运行时 `mp.systemInfo()`；成绩/状态由后端返回并落在 MySQL；无静态预览替代 |
| Git 按功能拆分并 clean | PASS | 6 个功能提交（见第 6 节）；最终提交后核验工作区 clean |
| 文档 11 份与证据齐全 | PASS | 本文档所在目录 11 份全部落盘；证据目录 37 个文件全部纳入 Git（`mvn-test.log` 强制纳入） |

## 5. 测试结果汇总

| 测试 | 结果 |
|---|---|
| 前端自动化 A2-5（`verify-v11-a2-5.js`） | PASS 26/26 |
| 官方编译器 | PASS：wcc 18/18、wcsc 19/19 |
| 后端全量 Maven（`mvn.cmd -q test`） | PASS：236 tests，0 failure，0 error，0 skipped，31 suites |
| 真实 HTTP A2-5（`verify-v11-a2-5-http.js`） | PASS 63/63 |
| 真实 UI 主流程 390×844 | PASS 20/20，9 截图，0 layoutIssues |
| 真实 UI 尺寸 375×667 | PASS 6/6，2 截图，0 溢出 |
| 真实 UI 尺寸 430×932 | PASS 6/6，2 截图，0 溢出 |
| 真实 UI 尺寸 768×1024 | PASS 6/6，2 截图，0 溢出 |
| 回归 A2-PRE-1 / A2-PRE-2 | PASS 12/12 / 79/79 |
| 回归 A2-3 HTTP | PASS 59/59 |
| 回归 A2-4 前端 / HTTP | PASS 49/49 / 62/62 |
| 旧 A2-3 前端自动化（只读契约对照） | 23/36；13 项旧契约断言失败，已保留证据并在测试报告/限制文档说明 |

## 6. Git 提交汇总

| 提交 | 说明 |
|---|---|
| `51762537100987f8a9088ecd43dbd5a4bf564e5c` | `fix(server): persist timeout auto-submit when returning 409`（后端超时事务修复 + 单测） |
| `11b1695275eac5620b09e4864c60f56486023971` | `feat(miniprogram): complete A2-5 answer card states and exam recovery`（A2-5 小程序实现 10 文件） |
| `53cc1f7f5f1839d84b597d749c941eae84b5e0b1` | `test(a2-5): add automated http and devtools ui verification scripts`（5 个验证脚本） |
| `aa274ee49a9bae43283ffdbca27fe242a5fbd446` | `test(a2-5): add v1.1 a2-5 verification evidence`（37 个证据文件） |
| `12a962c1fbbcc5800d2ab400b5685859bc9a0978` | `docs(a2-5): add audit design test and limitations reports`（前 10 份文档 + `docs/PROGRESS.md`） |
| 本文件提交（最终 HEAD） | `docs(a2-5): add final acceptance report`（本文件；提交后工作区 clean） |

> 未覆盖 A2-3、A2-4、A2-PRE-1、A2-PRE-2 既有提交与原始验收证据。

## 7. 遗留问题

无阻断性遗留问题。非阻断限制完整记录于 `A2_5_LIMITATIONS.md`，主要包括：

- 旧 A2-3 前端自动化 13 项旧契约断言失败（状态语义已升级，保留失败证据）；
- 本地草稿以微信本地存储明文保存（按账号+记录隔离，登出/交卷/失效清理，不含 JWT/标准答案）；
- 同设备写入租约非跨设备分布式锁（跨设备遵循后端单一记录与幂等语义）；
- 倒计时可见值对本地时钟回拨做单调保护，但最终超时仍由后端判定；
- UI 自动化依赖本机 DevTools 与 `logs/mp-auto`，430/768 需通过原生「机型」菜单实际选择（脚本以运行时 `mp.systemInfo()` 校验）；
- MEDIA UI 夹具为合成 PNG 头+文本；
- dev 库多轮验证累积历史数据（A2-PRE-1 使用独立隔离库）。

## 8. 停止声明

**A2-5 验收通过（PASS）。开发与验证已停止，等待负责人验收，未进入后续阶段。**