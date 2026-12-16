# 考易通 EasyExam V1.1 / A2-4 系统测试报告

> 阶段：V1.1 / A2-4 学生成绩结果与详情页面
> 分支：`feature/v1.1-a2-student-exam`；开工基线：`51e80cbbba6451b5d6e8643bbc91fb84235bf1c4`
> 原则：所有结论以本机真实运行结果为准；后端业务代码、01–07 数据库迁移与既有验收证据均未修改。

## 1. 测试环境

| 项 | 实际环境 |
|---|---|
| 操作系统 | Windows 10/11（PowerShell 7.6） |
| 后端 | Spring Boot 3.5.x / Java 21 运行（`easyexam-server-0.1.0-SNAPSHOT.jar`），`http://127.0.0.1:8080`，`/api/health` 200 UP |
| 数据库 | MySQL 8.0.39 本机 `easyexam`，A2-4 专用夹具写入独立账号与记录 |
| 小程序 | 微信原生小程序，微信开发者工具 Stable 2.02.2609250，基础库 3.18.2，appid `wxa4c6d651463a521f` |
| 自动化 | Node.js + 本机 `miniprogram-automator`（`logs/mp-auto/node_modules`，未纳入 Git） |
| 官方编译 | 微信开发者工具自带 `wcc.exe` / `wcsc.exe` 对全部 WXML/WXSS 独立编译 |

## 2. 测试结果总览

| 层级 | 执行脚本/命令 | 结果 | 证据 |
|---|---|---|---|
| 前端自动化（视图模型 + 页面逻辑 + 静态约束） | `node scripts/verify-v11-a2-4.js` | **PASS 49/49**，failed 0 | `docs/evidence/v11-a2-4/automated-results.json` |
| 官方编译器检查 | `node scripts/verify-v11-a2-4-compiler.js` | **PASS**：wcc 18/18，wcsc 19/19，failed 0 | `docs/evidence/v11-a2-4/official-compiler-check.json` |
| 后端全量 Maven 测试 | `mvn -B test` | **PASS**：Tests run 235, Failures 0, Errors 0, Skipped 0，BUILD SUCCESS | `docs/evidence/v11-a2-4/mvn-test.log` |
| 真实 HTTP（真实后端 + MySQL + JWT） | `node scripts/verify-v11-a2-4-http.js` | **PASS 62/62**，failed 0 | `docs/evidence/v11-a2-4/http-a2-4.json`、`a2-4-fixtures.json`、`a2-4-seed.sql` |
| 微信开发者工具真实 UI 主流程（390×844） | `node scripts/verify-v11-a2-4-ui.js` | **PASS 41/41**，29 张截图，layoutIssues 0 | `docs/evidence/v11-a2-4/ui/ui-a2-4.json` 与 29 张 PNG |
| 真实 UI 尺寸 375×667 | `node scripts/verify-v11-a2-4-ui-size.js 375 667` | **PASS 8/8**，11 张截图，157 个元素边界检查，0 溢出 | `docs/evidence/v11-a2-4/ui/ui-size-375x667.json`、`ui/375x667/` |
| 真实 UI 尺寸 430×932 | `node scripts/verify-v11-a2-4-ui-size.js 430 932` | **PASS 8/8**，11 张截图，157 个元素边界检查，0 溢出 | `docs/evidence/v11-a2-4/ui/ui-size-430x932.json`、`ui/430x932/` |
| 真实 UI 尺寸 768×1024 | `node scripts/verify-v11-a2-4-ui-size.js 768 1024` | **PASS 8/8**，11 张截图，157 个元素边界检查，0 溢出 | `docs/evidence/v11-a2-4/ui/ui-size-768x1024.json`、`ui/768x1024/` |

> 390×844 由主流程脚本完整覆盖并同时做布局边界检查；其余三档由尺寸脚本覆盖相同核心页面集合（成绩中心、待阅卷结果、待发布结果、已发布结果、成绩详情、历史答题详情顶部/MEDIA/CODE）。

## 3. 前端自动化 49 项（`automated-results.json`）

覆盖四类：

- **视图模型/字段白名单（17 项）**：四状态判定、未发布不暴露任何分数（含后端异常带分数防御）、PUBLISHED 但分数缺失按未开放、成绩详情仅用后端分项不在前端求和、纯客观隐藏人工分项、未发布详情无总分/分项/满分、成绩列表 null 不转 0、review 七题型视图模型与字段白名单、选项标记与答案格式化、FILL 逐空、SHORT 换行与评语、MEDIA 文字/附件元数据/人工评分、CODE 换行缩进/语言/不执行、缺失评语/解析不伪造。
- **result 页面（7 项）**：状态 A 加载与满分补充、onShow 重载、B 不调用 examDetail 且无分数/禁止详情入口、C 待发布无分数无答案入口、D 混合已发布、403/404/409/网络错误/缺参受控、401 真实 request 跳登录。
- **score-detail 页面（5 项）**：已发布混合完整展示、纯客观隐藏人工分项、未发布三状态不调用 examDetail 且无分项、404/409/网络/重试、401 跳登录。
- **learning-center 页面（8 项）**：分页加载去重与结束、下拉刷新重新请求并替换数据、刷新失败保留旧数据并提示、空列表/首屏网络错误重试、加载更多失败保留已加载并可重试、点击已发布/未发布分别进详情/结果页且连点防重、onShow 重载并重置分页、401 跳登录。
- **review 页面（11 项）**：七题型加载与 onShow 刷新、409 清空旧数据整页阻断、后端异常未发布数据二次整页阻断、409 尚未交卷保留后端消息并阻断、404/403/网络错误与重试、401、MEDIA 附件鉴权下载成功与显示临时路径、附件下载连点防重、下载失败明确提示可重试成功、附件实际鉴权下载封装（Header/状态码/401/URL 编码）、返回按钮防重与路径正确。
- **静态检查（1 项）**：新页面已注册、`app.json` 路由存在、无新增后端接口、无未授权公共 URL/代码执行。

## 4. 后端回归（`mvn-test.log`）

- 全量 `mvn -B test`：235 个测试全部通过（0 failure / 0 error / 0 skipped），BUILD SUCCESS。
- 包含 A2-PRE-1 学生七题型作答协议、A2-PRE-2 人工阅卷与发布隔离、旧 V1.0 纯客观题兼容等既有测试。
- 本阶段未修改 `easyexam-server/` 任何源码或测试；`database/` 迁移 01–07 零修改。
- 真实 HTTP 回归进一步覆盖：健康检查、教师/学生登录、A2-4 独立种子、A2 状态流转、V1.0 旧记录（record 1、704）与历史记录 703/704 未被改写。

## 5. 真实 HTTP 62 项（`http-a2-4.json`）

测试对象：真实运行后端 + MySQL + JWT；夹具 `a2-4-fixtures.json`（suffix `911268`）：

- 账号：`a2_4_student`、`a2_4_other`（克隆对照学生）；密码来自 `scripts/.env.local`，不写入仓库。
- 考试：A=320（纯客观，30 分）、B=321（七题型待阅卷）、G=322（部分评分）、C=323（READY 待发布）、D=324（七题型已发布）、U=325（未交卷）。
- 记录：A=705、B=706、G=707、C=708、D=709、U=710；既有记录 703/704 不改写。

关键断言分组：

| 分组 | 覆盖 | 结果 |
|---|---|---|
| 状态 A 纯客观 | 开始→保存→交卷自动 AUTO_COMPLETED/PUBLISHED 30 分；result 真实总分/满分 30；review 三题型标准答案/解析 30/30 | 9 项 PASS |
| 状态 B 待阅卷 | 交卷 PENDING_MANUAL/NOT_READY 分数 null；result 全部分数统计 null 无泄漏；review 409 无题目/答案/评语/规则 | 通过 |
| 部分评分 G | 教师评 SHORT 后 GRADING/NOT_READY；result 分数 null；review 409 无泄漏 | 通过 |
| 状态 C 待发布 | 全部人工题评分后 COMPLETED/READY 内部总分 75.50；result 分数 null；review 409 无泄漏 | 通过 |
| 状态 D 混合已发布 | 发布前 READY 隔离；教师发布单份成绩；result 75.5/客观 30/主观 45.5/7 题；examDetail 满分 90 与时间窗；review 七题型、总分 75.5/满分 90、附件元数据、人工得分评语；原始响应不含教师内部字段（storedPath/gradedBy/rubric/referenceAnswer/password/token） | 通过 |
| 七题型细节 | SINGLE/MULTIPLE/JUDGE 答案与解析；FILL 两空逐空（Tomcat 对 / 8081 错）；SHORT 多行文本/12.5/15/评语；MEDIA 附件白名单/15/15/评语；CODE Python 文本/18/20/评语未执行 | 通过 |
| 幂等与锁定 | 重复交卷不重复评分；学生非 GET 提交最终成绩被拒且 DB 保持 75.5；锁定后再次保存答案 409 | 通过 |
| history 分页 | 本人 5 条 A/B/G/C/D，未交卷 U 不出现；未发布记录保留且分数 null；`page/size` 生效且页间不重复 | 通过 |
| 未交卷/权限边界 | U result/review 409；其他学生访问本人记录 404；未登录 result/review/history/附件 401；教师访问学生端点 403 | 通过 |
| MEDIA 附件权限 | 本人带 JWT 下载成功且字节一致；其他学生/教师通用文件接口 404；学生访问教师阅卷接口 403；本教师阅卷接口 200；元数据不含物理路径/上传者/公共 URL | 通过 |
| V1.0 兼容与数据库一致性 | record 1、704 已发布成绩仍可用；DB 中 A/B/G/C/D/U 评分与发布状态正确，既有 703/704 未被改写 | 通过 |

## 6. 官方编译器（`official-compiler-check.json`）

- `wcc.exe`：18 个 WXML 全部编译通过（18/18，exitCode 0）。
- `wcsc.exe`：19 个 WXSS 全部编译通过（19/19，exitCode 0）。
- 说明：仅验证语法与官方编译通过，不等同于模拟器渲染；真实渲染由下方微信开发者工具验收覆盖。

## 7. 真实 UI 与四档尺寸

详见 `A2_4_REAL_UI_ACCEPTANCE.md`。摘要：

- 390×844 主流程 41/41 PASS，29 张截图，0 布局问题；覆盖真实登录、成绩中心 5 条真实记录、待阅卷/阅卷中/待发布/已发布结果页与详情页、七题型 review、MEDIA 附件真实下载与 base64 字节一致、409 整页阻断、原生返回、动态刷新（待阅卷→READY 待发布→PUBLISHED 已发布）。
- 375×667、430×932、768×1024 各 8/8 PASS、11 张截图、157 个元素边界检查、0 溢出；连同 390×844 共四档尺寸全部通过。

## 8. 执行说明与限制

- 旧 A2-3 自动化脚本 (如 `verify-v11-a2-3.js`) 会覆盖 A2-3 原始证据且断言旧 result 内部字段，因此本阶段未运行它，避免修改既有验收证据；A2-3 行为兼容性由 A2-4 新自动化、Maven 回归与真实 UI 流程覆盖。
- 微信开发者工具真实 UI 自动化依赖本机 `logs/mp-auto/node_modules/miniprogram-automator`（`logs/` 不入 Git）；自动化入口为 `cli.bat auto --auto-port 9420`。375×667/430×932 使用本地存储设备切换脚本；768×1024 自定义平板在开发者工具“机型”菜单中选中 `A2-1 768x1024` 后启动 automator，设备探测结果为 `A2-1 768x1024, 768×1024, dpr 2`。
- 所有测试失败排查与重跑记录仅保存在本机 `logs/`，未作为交付证据；交付证据为 `docs/evidence/v11-a2-4/` 下上述 JSON、SQL 与截图。
- 未修改任何后端安全逻辑、自动/人工评分规则、七题型作答规则、01–07 数据库迁移或历史考试记录。