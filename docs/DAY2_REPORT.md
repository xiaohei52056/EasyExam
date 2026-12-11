# 考易通 EasyExam - Day 2 阶段报告

阶段：Day 2（学生端真实考试闭环）  
工程目录：`D:\vibe coding\EasyExam`  
执行模式：单 Agent 顺序开发  
报告时间：2026-12-11  
总体状态：**PARTIAL（Day 2 首次验收时；随后 Day 2-F-R1 已完成真实小程序运行补验）**

> Day 1 保持 PASS，Stage 0 保持 PARTIAL。Day 2 首次验收未虚报小程序运行通过；后续 Day 2-F-R1 已解除微信开发者工具阻断，真实运行结果见 `docs/DAY2_F_R1_REPORT.md`。本报告保留首次验收时的历史状态，不追改当时的 BLOCKED 结论。

## 1. 本阶段结论

Day 2 已完成学生端后端的完整考试业务链：

教师发布考试 → 学生登录 → 考试大厅 → 考试详情 → 开始考试 → 单选/多选/判断答题 → 自动保存 → 退出恢复 → 手动/超时交卷 → 后端自动阅卷 → 成绩查询 → 历史考试。

D2-P0 的正确答案隔离与越权防护已用真实 HTTP JSON 验证，不依赖前端隐藏。小程序登录、大厅、详情、答题、答题卡、结果、历史页面代码与静态检查完成，但微信开发者工具 CLI 仍返回 `IDE service port disabled`，因此小程序真实编译、真实答题和完整闭环截图未完成，状态为 **BLOCKED**，不能标记 PASS。

## 2. 运行环境

| 项目 | 值 |
|---|---|
| JDK | 21.0.13.1（Temurin） |
| Java 编译目标 | 17（`maven.compiler.release=17`） |
| Spring Boot | 3.5.16 |
| MySQL | 8.0.39，数据库 `easyexam`，账号 `easyexam_dev` |
| Node / npm | 22.23.2 / 10.9.8 |
| 后端 | `http://127.0.0.1:8080`，版本 `0.3.0-day2` |
| Vue 管理端 | `http://127.0.0.1:5173`，HTTP 200 |
| 小程序 API 基址 | `http://localhost:8080` |

后端健康检查：

```json
{
  "app": "easyexam-server",
  "status": "UP",
  "version": "0.3.0-day2"
}
```

数据库健康检查：`db=easyexam`、`mysql=8.0.39`、`current_user=easyexam_dev@127.0.0.1`。

## 3. 交付物

| 类型 | 文件 |
|---|---|
| 学生后端 | `easyexam-server/src/main/java/com/easyexam/student/` |
| 学生单测 | `easyexam-server/src/test/java/com/easyexam/student/` |
| 小程序 | `easyexam-miniprogram/pages/login|hall|detail|answer|result|history` |
| 小程序工具 | `easyexam-miniprogram/utils/auth.js|request.js|api.js|format.js` |
| 数据库迁移 | `database/04_day2_migration.sql` |
| 安全验证 | `scripts/verify-day2-security.ps1` |
| 边界验证 | `scripts/verify-day2-edge.ps1` |
| 数据库验证 | `scripts/verify-day2-db.ps1` |
| 小程序静态检查 | `scripts/check-miniprogram.js` |
| API 清单 | `docs/DAY2_API_LIST.md` |
| 业务规则 | `docs/DAY2_BUSINESS_RULES.md` |
| 数据库变更 | `docs/DAY2_DB_CHANGES.md` |
| 测试报告 | `docs/DAY2_TEST_REPORT.md` |

## 4. D2-P0 学生接口数据安全整改

状态：**PASS**

### 4.1 DTO 隔离

学生端使用独立 DTO，不复用教师 DTO：

- `StudentExamSummary`
- `StudentExamDetail`
- `StudentPaperQuestion`
- `StudentExamPaper`
- `StudentSavedAnswer`
- `StudentAnswerSaveRequest`
- `StudentAnswerSaveResult`
- `StudentResult`

学生题目只包含：`questionId`、`type`、`content`、`options`、`score`、`sortOrder`、`selectedAnswer`、`answered`。  
不包含：`answer`、`correctAnswer`、`analysis`、`paperSnapshot`、`standardAnswer`、`referenceAnswer`。

### 4.2 真实 HTTP 验证

`scripts/verify-day2-security.ps1` 通过教师接口真实创建并发布考试，再以学生身份走完整流程。最近一次结果：

- 测试考试 `examId=8`，`recordId=5`
- 17 项检查全部 PASS
- 6 类响应禁止字段检查全部 PASS
- 教师冒充学生开始考试 403
- 未登录 401
- 过期 Token 401
- 跨学生读取记录/成绩/修改答案 404
- 交卷后修改答案 409
- 重复提交返回同一 `submitTime`

证据：`docs/evidence/day2-security-evidence.md`、`docs/evidence/day2-security-evidence.json`。

### 4.3 测试断言

`StudentDtoSecurityTest` 对 DTO 序列化结果做字段检查；`StudentAnswerGraderTest` 覆盖答案归一化与评分边界。

## 5. 学生考试业务

### 5.1 D2-A / D2-B 大厅、详情、开始考试

状态：**PASS（后端真实接口）**

- 大厅只返回 `PUBLISHED` 考试
- 状态：`NOT_STARTED` / `AVAILABLE` / `IN_PROGRESS` / `SUBMITTED` / `ENDED`
- 详情不返回题目；草稿 404；已关闭且无本人记录 404
- 同一学生同一考试只创建一条 `exam_record`
- 重复开始返回同一记录
- 服务端时间校验；未来考试和已结束考试开始均返回 409
- 开始考试复制 `exam.paper_snapshot` 到 `exam_record.paper_snapshot`
- `deadline = min(start + duration, exam.endTime)`

### 5.2 D2-C / D2-D 答题、自动保存、倒计时、交卷

状态：**PASS（后端真实接口）；小程序静态完成，真实运行 BLOCKED**

- 保存答案只接受 `questionId` + `answer`
- 多选统一 `A,C`；判断统一 `T/F`；空答案清除
- 校验记录归属、`IN_PROGRESS`、`deadline`
- 手动交卷 `SUBMITTED`；超时自动交卷 `TIMEOUT_SUBMITTED`
- 交卷后答案锁定
- 提交使用行锁，重复提交幂等
- 小程序答题页支持答题卡、上一题/下一题、倒计时、自动保存队列、超时自动交卷、手动交卷

### 5.3 D2-E 自动阅卷与成绩

状态：**PASS（后端真实接口）**

- 单选完全匹配得分
- 判断完全匹配得分
- 多选集合完全一致得分，否则 0 分
- 未答 0 分
- 成绩全部由后端计算，依据 `exam_record.paper_snapshot`
- 事务内更新 `answer_record` 与 `exam_record`
- 成绩返回总分、正确数、错误数、未答数、题目数

真实结果：

| 场景 | record | 总分 | 正确 | 错误 | 未答 | 状态 |
|---|---:|---:|---:|---:|---:|---|
| 全对 | 2 | 45 | 4 | 0 | 0 | SUBMITTED |
| 部分错误 + 超时 | 6 | 12 | 1 | 2 | 1 | TIMEOUT_SUBMITTED |
| 安全隔离测试 | 5 | 12 | 1 | 1 | 2 | SUBMITTED |
| 种子数据 | 1 | 80 | 4 | 1 | 0 | SUBMITTED |

证据：`docs/evidence/day2-db-evidence.md`。

## 6. D2-F 微信小程序

状态：**PARTIAL（代码与静态检查完成，真实运行 BLOCKED）**

已完成页面：

| 页面 | 文件 | 状态 |
|---|---|---|
| 登录 | `pages/login/*` | 完整，真实 `/api/auth/login` |
| 考试大厅 | `pages/hall/*` | 完整，真实列表/状态/刷新 |
| 考试详情 | `pages/detail/*` | 完整，真实详情/开始/继续/成绩 |
| 在线答题 | `pages/answer/*` | 完整，三类题型/答题卡/倒计时/自动保存/交卷 |
| 成绩 | `pages/result/*` | 完整，真实成绩 |
| 历史考试 | `pages/history/*` | 完整，真实历史 |

静态检查：

```text
status: PASS
js: 12
json: 10
wxml: 7
wxss: 8
pages: login / hall / detail / answer / result / history / index
```

未完成：

- 微信开发者工具真实编译
- 小程序真实登录、答题、自动保存、恢复、交卷、成绩、历史
- 小程序真实运行截图
- 小程序完整闭环证据

阻断原因（实测）：

```text
D:\微信web开发者工具\cli.bat islogin
[error] IDE service port disabled.
[error] 工具的服务端口已关闭。
```

解除方式：打开微信开发者工具 → 登录 → 设置 → 安全设置 → 开启服务端口；导入 `easyexam-miniprogram`，确认 `urlCheck:false`，使用 `student01` 登录。

**不伪造小程序截图，不以静态检查代替真实运行验收。**

## 7. D2-G 真实验证汇总

| 验证 | 方式 | 结果 |
|---|---|---|
| 后端编译 | `mvn -B -DskipTests compile` | PASS |
| 后端单测 | `mvn -B test` | PASS，21 tests / 0 failures |
| 后端打包 | `mvn -B -DskipTests package` | PASS，BUILD SUCCESS |
| Vue 生产构建 | `npm run build` | PASS，2.11 s，有 chunk >500KB 警告 |
| 安全/越权/答案隔离 | 真实 HTTP 脚本 | PASS，17 项 |
| 状态/超时/评分边界 | 真实 HTTP 脚本 | PASS，12 项 |
| 数据库落库 | MySQL 查询 | PASS |
| 小程序静态检查 | Node 脚本 | PASS |
| 小程序真实运行 | 微信开发者工具 CLI | **BLOCKED** |

日志：

- `logs/day2-security-final.log`
- `logs/day2-edge-final.log`
- `logs/day2-db-final.log`
- `logs/day2-test-final.log`
- `logs/day2-package-1.log`
- `logs/day2-web-build.log`
- `logs/day2-miniprogram-static.log`

## 8. 状态统计

| 状态 | 项目 |
|---|---|
| **PASS** | D2-P0 答案隔离与越权；D2-A 大厅/详情；D2-B 开始考试与记录；D2-C/D 后端答题保存/倒计时/交卷；D2-E 自动阅卷/成绩/历史；后端编译、单测、打包；Vue 生产构建；数据库落库 |
| **PARTIAL** | D2-F 小程序（页面与静态检查完成，真实运行未完成）；D2-G 完整闭环（后端真实闭环 PASS，小程序闭环 BLOCKED）；Day 2 整体 |
| **FAIL** | 无 |
| **BLOCKED** | 微信开发者工具服务端口未开启，导致小程序真实编译、真实考试闭环和截图无法完成 |

## 9. 负责人五个问题

### 9.1 教师端是否已经能够真实发布考试？

**是。** Day 1 已验证教师登录 → 课程 → 题库 → 试卷 → 发布考试；Day 2 安全脚本继续通过教师接口真实创建并发布考试 `examId=8`，说明教师端发布链路仍可用。

### 9.2 后端是否完全使用真实数据库？

**是。** 后端连接 `easyexam`（MySQL 8.0.39），账号 `easyexam_dev`；`exam_record`、`answer_record`、`exam.paper_snapshot` 均有真实落库记录。证据见 `docs/evidence/day2-db-evidence.md`。

### 9.3 Vue 是否已经接入真实接口？

**是（Day 1 范围）。** Vue 管理端使用真实 `/api` 代理与 JWT，Day 1 已通过 Playwright 和接口证据验收。Day 2 没有新增 Vue 业务页面；学生端由微信小程序承担。

### 9.4 是否存在尚未解决的权限或数据安全问题？

**未发现新的答案泄露或越权问题。** 已实测：

- 学生详情、开始、恢复、保存、成绩、历史均无标准答案/解析/快照字段
- 跨学生访问 404
- 教师冒充学生 403
- 未登录/过期 Token 401
- 交卷后修改 409
- 重复提交幂等

剩余风险：

- 小程序真实运行未验证，无法确认小程序端在真实网络和页面生命周期下的表现
- `student02` 仅用于本地越权测试，密码与 `student01` 相同，不具备生产安全性
- 当前为本地 HTTP + 测试 AppID，不具备生产部署安全条件

### 9.5 Day 2 是否具备启动条件？

**后端和 Vue 已具备继续开发条件；小程序真实联调尚不具备。**  
建议先由负责人开启微信开发者工具服务端口，再执行小程序真实闭环验收；在此之前 Day 2 不能标记 PASS，也不应进入 Day 3 的最终演示验收。

## 10. Git

Day 1 最后提交：`6c9db97`。  
Day 2 主提交：`bbde25a6eca43da29b0e38340462b9820aa52ede`（学生后端、数据库迁移、小程序页面、脚本、文档与证据）。  
本报告中的 Git 哈希以 `bbde25a` 为准；如后续仅更新报告文字，会另有一条 docs 提交。

## 11. 停止点

按任务书要求，Day 2 完成后停止，等待负责人验收。未进入 Day 3，未增加 AI 出题、人脸识别、摄像头监考、复杂反作弊等非 MVP 功能。
