# 考易通 EasyExam - Day 2-F-R1 微信小程序真实运行补验报告

执行时间：2026-12-11 18:54 ~ 19:08  
执行人：豆包桌面端 AI Agent  
工程目录：`D:\vibe coding\EasyExam`  
前置状态：Day 2 PARTIAL，小程序真实运行 BLOCKED  
本次范围：只解除微信开发者工具运行阻断，完成小程序真实编译、页面运行和考试闭环补验；未重做 Day 2 业务模块。

## 1. 结论

**小程序真实运行已达到可用状态，核心考试闭环 PASS。**

- 微信开发者工具真实启动、登录、服务端口开启、项目导入、CLI 自动化连接均成功。
- 学生 `student01` 使用真实密码登录小程序，完成考试大厅 → 考试详情 → 开始考试 → 单选/多选/判断作答 → 自动保存 → 退出恢复 → 答题卡 → 交卷 → 自动阅卷 → 成绩 → 历史考试。
- 真实考试数据：`examId=8`、`recordId=7`；交卷成绩 15 分，正确 2、错误 2、未答 0。
- 真实 HTTP 回归：**17 PASS / 0 FAIL**。
- 真实数据库：`exam_record` 1 条、`answer_record` 4 条，答案与分值快照匹配。
- 无正确答案泄露、无跨学生越权、无重复交卷改分、无交卷后修改。

需要保留的限制：

1. `wx.showModal` 交卷确认弹窗已真实渲染并截图；当前 DevTools 3.18.2 下 `miniprogram-automator.native().confirmModal()` 无法点击该原生弹窗，最终用测试脚本 mock 返回 `confirm:true` 驱动确认动作。**提交接口、评分、数据库和成绩页均为真实结果，未把原生按钮点击虚报为 PASS。**
2. 本次没有在 R1 中现场等待 60 分钟制造一次新的实时超时；使用的是 Day 2 已产生的真实超时记录 `recordId=6`（`TIMEOUT_SUBMITTED`，12 分），并复用 D2 的超时边界证据。该项标记 PARTIAL，不冒充本轮实时超时。

## 2. 运行环境与解阻过程

| 项目 | 实际结果 |
|---|---|
| 微信开发者工具进程 | PID 10620，窗口标题 `easyexam-miniprogram` |
| 服务端口 | 用户已在“设置 → 安全设置”开启；`.ide=59562` |
| CLI | `cli.bat islogin` 返回 `IDE server has started, listening on http://127.0.0.1:59562`、`{"login":true}`、`√ islogin` |
| 项目导入 | `cli open --project ...` 返回 `√ open` |
| 自动化端口 | `cli auto --auto-port 9420` 返回 `√ auto`，`{"autoPort":9420}` |
| 自动化 SDK | `miniprogram-automator`，连接 `ws://127.0.0.1:9420` |
| 模拟器 | `platform=devtools`、机型 `iPhone 14/15 Pro Max`、SDK `3.18.2` |
| 后端 | `http://127.0.0.1:8080`，健康版本 `0.3.0-day2` |
| 数据库 | MySQL 8.0.39，数据库 `easyexam` |
| 小程序 API 基址 | `http://127.0.0.1:8080`（将原 `localhost` 改为回环地址，规避模拟器解析差异） |

运行信息文件：`docs/evidence/day2f-r1-runtime.json`。  
CLI 日志：`logs/day2f-r1-cli.log`（Git 忽略）。

## 3. 真实页面运行

| 页面 | 路径 | 真实验证 | 截图 |
|---|---|---|---|
| 登录 | `pages/login/login` | `student01` 登录成功，进入大厅 | `docs/evidence/day2f-r1-login.png` |
| 考试大厅 | `pages/hall/hall` | 加载 10 场考试，显示状态/时间/题数/分值 | `docs/evidence/day2f-r1-hall.png` |
| 考试详情 | `pages/detail/detail` | 打开考试 8，显示服务端时间、可参加状态、开始按钮 | `docs/evidence/day2f-r1-detail.png` |
| 在线答题 | `pages/answer/answer` | `recordId=7`，4 题、45 分、倒计时 59:57 | `docs/evidence/day2f-r1-answer.png` |
| 单选题 | 同上 | 选择 A 后显示“已保存” | `docs/evidence/day2f-r1-answer-single.png` |
| 多选题 | 同上 | 选择 A/B/C 后显示“已保存” | `docs/evidence/day2f-r1-answer-multiple.png` |
| 判断题 | 同上 | 选择“正确”后显示“已保存” | `docs/evidence/day2f-r1-answer-judge.png` |
| 第二道单选 | 同上 | 选择 B 后 4/4 已答 | `docs/evidence/day2f-r1-answer-single2.png` |
| 答题卡 | 同上 | 4 题全部蓝色已答，可跳题 | `docs/evidence/day2f-r1-answer-card.png` |
| 退出恢复 | 同上 | 重进后 4 题已答、答案 A / A,B,C / T / B 全部恢复 | `docs/evidence/day2f-r1-resume.png` |
| 交卷确认 | 同上 | `wx.showModal` 真实显示“确认交卷” | `docs/evidence/day2f-r1-submit-confirm.png` |
| 成绩 | `pages/result/result` | 15 分、答对 2、答错 2、未答 0 | `docs/evidence/day2f-r1-result.png` |
| 历史考试 | `pages/history/history` | 5 条本人已交卷记录，首条为 record 7 | `docs/evidence/day2f-r1-history.png` |
| 超时成绩 | `pages/result/result` | 打开 record 6，状态“超时交卷”，12 分 | `docs/evidence/day2f-r1-timeout-result.png` |

## 4. 真实考试闭环数据

### 4.1 开始与作答

- 考试：`DAY2 安全隔离验收考试 182649`，`examId=8`，试卷 4 题 / 45 分 / 60 分钟。
- 开始考试：页面从详情进入答题页，`recordId=7`，服务端剩余 `3597` 秒。
- 作答：
  - 第 1 题单选：`6:A`
  - 第 2 题多选：`7:A,B,C`
  - 第 3 题判断：`8:T`
  - 第 4 题单选：`10:B`
- 自动保存：每次选择后 400ms 合并保存，页面显示“已保存 18:57:38 / 18:57:41 / 18:57:44 / 18:57:47”。

### 4.2 退出恢复

- 退出到大厅后重新进入考试，考试状态变为 `IN_PROGRESS`，`recordId=7`。
- 答题页恢复 4/4 已答，未答 0，答案与退出前完全一致。
- 答题卡 4 个题号全部为已答状态，倒计时继续按服务端剩余时间递减。

### 4.3 交卷与成绩

- 交卷后成绩页：**15 分**，答对 2、答错 2、未答 0，状态“已交卷”。
- 交卷时间：`2026-12-11 18:59:43`。
- 后端重复交卷返回同一成绩和同一交卷时间，证明幂等。
- 成绩计算依据 `exam_record.paper_snapshot`，不是前端传入分值。

### 4.4 数据库落库

真实 MySQL 查询结果：

```text
id  exam_id  student_id  status     total_score  objective_score  correct_count  wrong_count  unanswered_count  question_count  submit_time           has_snapshot
7   8        2           SUBMITTED  15.00        15.00            2              2            0                 4               2026-12-11 18:59:43   1

answer_rows  saved_answers
4            6:A | 7:A,B,C | 8:T | 10:B

records_for_student_exam
1
```

唯一键 `uk_exam_record_student(exam_id, student_id)` 保证同一学生同一考试只有一份记录。

## 5. 真实 HTTP 回归（17 PASS / 0 FAIL）

脚本：`scripts/verify-day2f-r1.ps1`  
证据：`docs/evidence/day2f-r1-api.md`、`docs/evidence/day2f-r1-api.json`

| 检查项 | 结果 | 证据摘要 |
|---|---|---|
| 后端健康检查 | PASS | HTTP 200，`0.3.0-day2` |
| 学生01查询本人成绩 | PASS | HTTP 200，15 分，正确 2 / 错误 2 / 未答 0 |
| 历史考试包含本次记录 | PASS | HTTP 200，total=5 |
| 重复交卷幂等 | PASS | HTTP 200，15 分，交卷时间不变 |
| 交卷后修改答案 | PASS | HTTP 409，答案已锁定 |
| 已交卷考试重新开始 | PASS | HTTP 409，本场考试已交卷 |
| 学生02查看学生01成绩 | PASS | HTTP 404，考试记录不存在 |
| 学生02修改学生01答案 | PASS | HTTP 404，考试记录不存在 |
| 未登录访问学生接口 | PASS | HTTP 401 |
| 教师访问学生接口 | PASS | HTTP 403 |
| 教师冒充学生开始考试 | PASS | HTTP 403 |
| 不存在的考试 | PASS | HTTP 404 |
| 学生答题响应禁止字段扫描 | PASS | `forbidden=NONE` |
| 扫描记录可正常交卷 | PASS | HTTP 200 |
| record 7 落库且快照存在 | PASS | 15.00 分，`has_snapshot=1` |
| record 7 答题记录落库 | PASS | 4 条 |
| 同一学生同一考试唯一记录 | PASS | 1 条 |

禁止字段扫描覆盖 `correctAnswer`、`standardAnswer`、`referenceAnswer`、`analysis`、`paperSnapshot`、`correct_answer`、`answer_key`；扫描结果 `NONE`。学生 DTO 只包含题目 ID、题型、题干、选项、分值、排序、已选答案和已答状态。

## 6. 网络中断恢复

1. 在 `recordId=11` 的答题页先作答并保存成功。
2. 停止后端进程，模拟网络/服务中断。
3. 继续作答，页面显示“保存失败，正在重试...”；重试结束后显示“保存失败，请检查网络后继续答题”。
4. 恢复后端，再次作答触发待保存队列，页面显示“已保存 19:04:46”，答案没有丢失。
5. 结束后正常交卷，记录进入 `SUBMITTED`。

证据截图：

- `docs/evidence/day2f-r1-network-fail.png`
- `docs/evidence/day2f-r1-network-recovered.png`

说明：恢复不是“无限自动重试”；当前实现最多重试 3 次，超过后在用户继续作答或交卷前会保留待保存答案。这个行为符合当前 MVP 的自动保存策略，但不应描述为“网络恢复后无需任何操作自动补传”。

## 7. 超时与服务端时间

- 本次真实答题页的 `remainingSeconds` 来自开始/恢复接口，页面倒计时只做展示；服务端 `deadline` 为 `2026-12-11 19:56:56`。
- 打开 Day 2 已产生的真实超时记录 `recordId=6`：状态 `TIMEOUT_SUBMITTED`，12 分，正确 1、错误 2、未答 1，截图 `docs/evidence/day2f-r1-timeout-result.png`。
- Day 2 的 `verify-day2-edge.ps1` 已验证：超时后答题页 409、自动交卷、超时后不能重新开始。
- 本次 R1 **未重新现场等待 60 分钟制造新超时**，因此“本轮实时超时自动交卷”标记为 PARTIAL，不伪造为 PASS。

## 8. 测试记录与数据保留

本次真实验收新增了以下演示/测试记录，均未物理删除：

- `recordId=7`：`student01` / `examId=8`，完整四题作答并交卷，成绩 15。
- `recordId=11`：`student01` / `examId=4`，网络中断恢复测试，已交卷。
- `recordId=12`：`student01` / `examId=5`，确认弹窗与清理测试，已交卷。
- 安全扫描探针：`student02` 的 `recordId=8`、`9`、`10`，均已交卷清理；用于真实响应字段扫描，不删除历史数据。

## 9. 状态汇总

| 项目 | 状态 | 说明 |
|---|---|---|
| 开发者工具进程与服务端口 | PASS | `.ide=59562`，`islogin` 成功 |
| CLI 打开项目与自动化 | PASS | `open`、`auto`、`9420` 均成功 |
| 小程序真实编译与页面加载 | PASS | SDK 3.18.2，模拟器真实运行 |
| 学生登录 | PASS | `student01` 真实密码登录 |
| 考试大厅 / 详情 | PASS | 真实接口数据 |
| 开始考试 / 考试记录 | PASS | `recordId=7`，服务端时间 |
| 单选 / 多选 / 判断 | PASS | 三类题目真实作答 |
| 自动保存 / 退出恢复 | PASS | 4 条答案落库并恢复 |
| 答题卡 | PASS | 4 题状态正确 |
| 交卷 / 自动阅卷 / 成绩 | PASS | 15 分，2/2/0 |
| 历史考试 | PASS | record 7 位于列表首条 |
| 答案隔离 | PASS | 禁止字段 `NONE` |
| 越权隔离 | PASS | 404/401/403 |
| 重复交卷 / 交卷后修改 | PASS | 幂等 / 409 |
| 网络中断恢复 | PASS（有策略说明） | 失败提示 + 恢复后再次保存成功 |
| 原生确认弹窗按钮点击 | PARTIAL | 弹窗真实显示；自动化工具无法点击，使用 mock confirm 驱动 |
| 本轮实时 60 分钟超时 | PARTIAL | 未现场等待；复用真实超时记录 6 与 D2 边界证据 |
| Day 2-F-R1 核心闭环 | PASS | 真实后端、真实 MySQL、真实模拟器 |
| Stage 0 | PARTIAL | 按负责人决定保持历史结论，不追改 |

## 10. 最终回答

- **教师端是否已经能够真实发布考试？** 是，Day 1 已 PASS，本次未回退。
- **后端是否完全使用真实数据库？** 是，record 7 的考试记录、4 条答题记录、成绩均由 MySQL 实际落库。
- **Vue 是否已经接入真实接口？** 是，Day 1 已验证；本次未改动 Vue 业务。
- **小程序是否已经真实运行？** 是，微信开发者工具 3.18.2 + 真实后端 + 真实 MySQL 已完成页面运行和考试闭环。
- **是否存在尚未解决的权限或数据安全问题？** 未发现新的权限或答案泄露问题；已实测 401/403/404、答案隔离、重复交卷幂等和交卷后锁定。
- **Day 2 是否具备启动条件？** Day 2 已完成；本次只做 F-R1 补验，不进入 Day 3。等待负责人验收。
- **是否可以进入 Day 3？** 未经负责人明确批准不进入。

## 11. 交付物

- 真实页面截图：`docs/evidence/day2f-r1-*.png`
- 运行环境：`docs/evidence/day2f-r1-runtime.json`
- HTTP/数据库证据：`docs/evidence/day2f-r1-api.md`、`docs/evidence/day2f-r1-api.json`
- 回归脚本：`scripts/verify-day2f-r1.ps1`
- CLI 日志：`logs/day2f-r1-cli.log`（Git 忽略）
- 进度记录：`docs/PROGRESS.md`
- 本报告：`docs/DAY2_F_R1_REPORT.md`
