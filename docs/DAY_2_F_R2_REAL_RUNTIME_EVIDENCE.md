# Day 2-F-R2 真实运行证据

- 采集时间：2026-12-11 22:20 – 23:05（Asia/Shanghai）
- 采集对象：微信开发者工具模拟器中的 `easyexam-miniprogram`
- 结论：**PASS** —— 真实登录、真实答题、真实原生弹窗、真实点击、真实落库

## 一、运行环境（实测）

| 项 | 值 |
|---|---|
| 开发者工具 | 2.02.2609250 Stable，安装目录 `D:\微信web开发者工具\` |
| 项目 | `D:\vibe coding\EasyExam\easyexam-miniprogram`，AppID `wxa4c6d651463a521f` |
| 基础库 | 3.18.2 |
| 模拟器 | iPhone 12/13 Pro |
| 自动化 | `miniprogram-automator@0.13` 连接 `ws://127.0.0.1:9420` |
| 后端 | Spring Boot 3.5.16，`http://127.0.0.1:8080`，版本 `0.3.0-day2` |
| 数据库 | MySQL 8.0.39，库 `easyexam` |
| 桌面 | 开发者工具运行在独立桌面会话（Session 4），由桌面自动化工具截屏/点击 |

## 二、最终证据链（考试 17 / 答卷 17）

考试：`DAY2-F-R2 原生交卷弹窗验收考试 224136`（试卷 1，5 题，100 分，30 分钟）
学生：`student01`（user id 2）

| 时间 | 步骤 | 证据 |
|---|---|---|
| 22:42:03 | 开始考试，生成答卷 17，截止 23:12:03 | `start-exam` 步骤，`remainingSeconds=1800` |
| 22:42:06 | 第 1 题单选 B，自动保存 | `q1`：`selectedAnswer=B`, `saveStatus=已保存` |
| 22:42:08 | 第 2 题单选 A | `q2` |
| 22:42:09 | 第 3 题多选 A、B、D | `q3`，截图 `day2f-r2-answer-multiple.png` |
| 22:42:11 | 第 4 题判断 F | `q4`，截图 `day2f-r2-answer-judge.png` |
| 22:42:13 | 第 5 题单选 A（正确为 C，故意答错） | `q5`，`answeredCount=5` |
| 22:42:15 | 答题卡 5/5 已完成 | `answer-card`：`count=5, done=5` |
| 22:42:20 | 退出到考试大厅，状态 `IN_PROGRESS` | `hall-after-exit`，`recordId=17` |
| 22:42:21 | 重新进入，直接恢复到答题页且 5 题答案还原 | `resume`：`answeredCount=5`，截图 `day2f-r2-resume.png` |
| 22:42:25 | 点“交卷”，渲染原生 `wx.showModal` 弹窗 | 截图 `day2f-r2-submit-confirm.png`（弹窗标题“确认交卷”，取消/确定） |
| 22:43:01 | 真实鼠标事件点中“确定” | `confirm.method=os-level-mouse-click`，`observedAt=22:43:01` |
| 22:43:01 | 后端落库并自动阅卷 | `submitTime=2026-12-11 22:43:01`，80 分，4 对 1 错 0 未答 |
| 22:43:08 | 成绩页与历史考试 | 截图 `day2f-r2-result.png`、`day2f-r2-history.png`；历史 12 条，首条即答卷 17 |

数据库核对：

```sql
SELECT id, exam_id, student_id, status, submit_time, total_score, correct_count, wrong_count
FROM exam_record WHERE id = 17;
-- 17 | 17 | 2 | SUBMITTED | 2026-12-11 22:43:01 | 80.00 | 4 | 1
```

## 三、同批次的前两次尝试（如实记录）

| 考试 | 结果 | 原因 |
|---|---|---|
| 15（22:27） | 提交成功 80 分，22:34:33 落库 | 首次点击发生在脚本 300 秒观察窗口之后，脚本已判 `CONFIRM_TIMEOUT`；随后点击仍真实生效并落库，说明链路可用但证据时序不干净，未作为最终证据 |
| 16（22:36） | 提交成功 80 分，22:40:58 落库 | 点击生效；但脚本在 `start-exam` 后读到 `paper=null`（页面数据尚未加载），中途报错，证据链不完整 |
| 17（22:42） | **完整通过** | 已修掉数据加载竞态，观察窗口放宽到 600 秒，点击与落库同一秒 |

## 四、关于“不能 mock”的说明

- R1 已证明：`mp.native().confirmModal()` 在本机 IDE 返回 `appservice confirmModal unimplemented`，弹窗不消失、页面不跳转，属于无效路径。
- 本轮也未使用任何“前端直接调用提交接口”的替代方案；提交动作只由弹窗“确定”触发。
- 证据链三要素同时成立：弹窗截图（视觉）、`submit_time` 与点击同秒（后端）、成绩页 80 分（前端结果页 + 数据库）。

## 五、证据文件清单

| 文件 | 内容 |
|---|---|
| `docs/evidence/day2f-r2-ui.json` | 答卷 17 的完整步骤、每步答案、确认元数据、成绩、历史 |
| `docs/evidence/day2f-r2-ui-run1-start.json` | 首轮（考试 12）真实作答与恢复的证据，保留作对照 |
| `docs/evidence/day2f-r2-login.png` | 真实登录页 |
| `docs/evidence/day2f-r2-hall.png` | 考试大厅 |
| `docs/evidence/day2f-r2-answer-single.png` | 单选作答 |
| `docs/evidence/day2f-r2-answer-multiple.png` | 多选作答 |
| `docs/evidence/day2f-r2-answer-judge.png` | 判断作答 |
| `docs/evidence/day2f-r2-answer-final.png` | 5/5 已答 |
| `docs/evidence/day2f-r2-answer-card.png` | 答题卡 5/5 |
| `docs/evidence/day2f-r2-resume.png` | 恢复后答案还原 |
| `docs/evidence/day2f-r2-submit-confirm.png` | 原生“确认交卷”弹窗 |
| `docs/evidence/day2f-r2-result.png` | 成绩页 80 分 |
| `docs/evidence/day2f-r2-history.png` | 历史考试列表 |

## 六、复现方式

```powershell
# 1) 确认后端存活（本轮踩过的坑：后端退出会让模拟器报 request:fail）
Invoke-WebRequest http://127.0.0.1:8080/api/health -UseBasicParsing

# 2) 确认自动化端口
& "D:\微信web开发者工具\cli.bat" auto --auto-port 9420

# 3) 创建一场新考试（教师接口）后运行
node .\scripts\verify-day2f-r2-ui.js <examId>
# 脚本打印 MODAL_VISIBLE 后，在 600 秒内点击模拟器弹窗“确定”
```
