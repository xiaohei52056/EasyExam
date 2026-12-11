# Day 2-F-R2 回归报告

- 执行时间：2026-12-11 22:47 – 22:53（Asia/Shanghai）
- 结论：**PASS** —— HTTP 回归 30/30，超时单测 6/6，真实超时 4/4，教师端无回退

## 一、HTTP 回归（30 项，全部通过）

脚本：`scripts/verify-day2f-r2.ps1`，证据：`docs/evidence/day2f-r2-regression.json`（exam 21 / record 21）。

| # | 检查项 | 结果 |
|---|---|---|
| 1 | 健康检查 | HTTP 200，version=0.3.0-day2 |
| 2 | 未登录访问学生接口被拒绝 | HTTP 401 |
| 3 | 非法 Token 被拒绝 | HTTP 401 |
| 4 | 教师不能访问学生接口 | HTTP 403 |
| 5 | 学生不能访问教师接口 | HTTP 403 |
| 6 | 教师课程列表 | HTTP 200，total=2 |
| 7 | 教师题库列表 | HTTP 200，total=9 |
| 8 | 试卷 2 结构（4 题 45 分） | totalScore=45，questionCount=4 |
| 9 | 教师创建考试 | HTTP 200，examId=21，DRAFT |
| 10 | 教师发布考试 | HTTP 200，PUBLISHED |
| 11 | 发布后冻结试卷快照 | hasSnapshot=true，questionCount=4 |
| 12 | 学生大厅显示可参加考试 | state=AVAILABLE |
| 13 | 学生考试详情不含标准答案 | HTTP 200，禁止字段命中 0 |
| 14 | 开始考试生成答卷且不泄漏答案 | recordId=21，remaining=1800s |
| 15 | 重复开始返回同一答卷 | recordId 一致 |
| 16 | 保存四道题答案 | answeredCount=4 |
| 17 | 重新进入恢复答案且不泄漏答案 | restored=4，禁止字段 0 |
| 18 | 学生 2 不能读取学生 1 的答卷 | HTTP 404 |
| 19 | 学生 2 不能修改学生 1 的答案 | HTTP 404 |
| 20 | 交卷并自动阅卷（45 分） | SUBMITTED，45 分，correct=4 |
| 21 | 重复交卷幂等（成绩与交卷时间不变） | 两次 submitTime 均为 22:50:43 |
| 22 | 交卷后禁止修改答案 | HTTP 409 |
| 23 | 交卷后禁止重新进入答题 | HTTP 409 |
| 24 | 交卷后不能重新开始考试 | HTTP 409 |
| 25 | 成绩查询与交卷结果一致 | 45 分 |
| 26 | 历史考试包含本次记录 | 命中且 45 分 |
| 27 | 学生 2 不能查看学生 1 成绩 | HTTP 404 |
| 28 | 数据库考试记录与接口一致 | `SUBMITTED｜45.00｜4` |
| 29 | 数据库答题明细 4 题正确 | is_correct=1 共 4 行 |
| 30 | 考试表保存 4 题快照 | `JSON_LENGTH(paper_snapshot)=4` |

说明：脚本首次运行时“教师题库列表”阈值写成 `>=10`，而演示库实际 9 题，属于脚本判定错误，已改为 `>=9`；“重复交卷幂等”首次比较时两侧类型不一致导致误判，已改为字符串比较并输出两侧时间，第二次运行 30/30。

## 二、超时边界

### 2.1 可控时钟单测（6/6）

`StudentExamTimeoutTest`：`Tests run: 6, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 5.128 s`。
覆盖：时长与考试结束时间取小、恰好到点可保存、超时 1 秒自动交卷、恰好到点交卷记为正常提交、超时后重复交卷幂等。

### 2.2 真实挂钟（4/4）

脚本：`scripts/verify-day2f-r2-timeout.ps1`，证据：`docs/evidence/day2f-r2-timeout.json`（exam 19 / record 19）。

| 检查项 | 结果 |
|---|---|
| 超时后保存被拒绝 | HTTP 409「考试已超时，系统已自动交卷」（22:48:47，截止 22:48:42） |
| 超时后状态 | `TIMEOUT_SUBMITTED` |
| 超时后成绩由后端计算 | 45.00 分（4 题全对） |
| 超时后不能重新进入答题 | HTTP 409「本场考试已交卷」 |

## 三、教师端无回退

| 检查 | 方式 | 结果 |
|---|---|---|
| 页面可访问 | `GET http://127.0.0.1:5173/` | HTTP 200，标题「考易通 EasyExam 管理端」 |
| 入口脚本可加载 | `GET /src/main.js` | HTTP 200，3567 字节 |
| 代理登录 | `POST /api/auth/login`（经 Vite 代理） | code=0，role=TEACHER |
| 代理业务接口 | `GET /api/subjects`（经代理） | code=0，total=2 |
| SPA 路由 | `/subjects`、`/questions`、`/papers`、`/exams` | 均 HTTP 200 且返回应用挂载点 |
| 真实渲染 | Playwright 打开工作台 | 标题「教师工作台」，后端 UP、版本 0.3.0-day2、MySQL 8.0.39 |
| 真实渲染 | Playwright 打开考试管理 | 标题「考试管理」，共 21 场考试，状态/操作列正常，截图 `day2f-r2-web-exams.png` |

证据汇总：`docs/evidence/day2f-r2-web.json`。

## 四、未覆盖项（如实声明）

- 教师端「成绩管理」页面尚未开发（Day 3 任务），本轮不涉及，不能算回退。
- 小程序未做真机回归，仅开发者工具模拟器。
- 本轮未重新跑 Day 1 的 30 项历史脚本，回归范围限定在 R2 直接影响的链路与教师端主流程。

## 五、复现

```powershell
pwsh -NoProfile -File .\scripts\verify-day2f-r2.ps1
pwsh -NoProfile -File .\scripts\verify-day2f-r2-timeout.ps1
cd easyexam-server; mvn -q -Dtest=StudentExamTimeoutTest test
```
