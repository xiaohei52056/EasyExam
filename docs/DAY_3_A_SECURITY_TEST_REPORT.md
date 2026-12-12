# Day 3-A 安全与回归测试报告

- 阶段：Day 3-A
- 代码提交：`914cba5`
- 测试时间：2026-12-12 15:33 ～ 15:41（UTC+8）
- 被测服务：`http://127.0.0.1:8080`（Spring Boot 3.5.16）
- 数据库：MySQL 8.0.39 / `easyexam`
- 测试账号：`teacher01`、`student01`、`student02`（密码来自 `scripts/.env.local`，不写入文档）
- 结论：**PASS**（Day 3-A HTTP 46/46、Day 2 回归 30/30、单元测试 27/27）

---

## 1. 测试范围

| 类别 | 内容 |
| --- | --- |
| 功能 | 成绩列表、筛选、排序、分页、详情、未交卷/超时/正常交卷 |
| 权限 | 未登录、学生、其他教师、不存在考试、记录与考试不匹配 |
| 参数 | 非法状态、非法排序字段、分数区间倒置 |
| 数据 | 成绩与 `exam_record` / `answer_record` 一致性 |
| 隔离 | 列表不返回标准答案；学生成绩接口不返回答案 |
| 回归 | Day 1 教师端、Day 2 学生闭环、幂等、超时、越权、答案隔离 |

---

## 2. 测试环境与夹具

`scripts/verify-day3a.ps1` 自动创建：

| 夹具 | 值 | 用途 |
| --- | --- | --- |
| 考试 A | id=22，`DAY3-A 成绩验收考试A 153503` | 两名学生正常交卷：100 分 / 80 分 |
| 考试 B | id=23，`DAY3-A 成绩验收考试B 153503` | student02 开局未交卷 |
| record A1 | 22（student01） | 100 分、5 题全对 |
| record A2 | 23（student02） | 80 分、4 对 1 错 |
| record B | 24（student02） | `IN_PROGRESS` |
| 超时记录 | exam 19 / record 19 | `TIMEOUT_SUBMITTED`、45 分 |
| 临时教师 | `teacher02`（测试中创建，测试后删除） | 验证教师间隔离 |

> 测试数据保留在本地演示库；`teacher02` 已在脚本结束时物理删除。

---

## 3. HTTP 测试明细（46 项）

| # | 断言 | 证据 | 结果 |
| ---: | --- | --- | --- |
| 1 | 登录：教师/学生账号可用 | teacher01/student01/student02 均取得 JWT | PASS |
| 2 | 创建考试A | expected=200, actual=200 | PASS |
| 3 | 发布考试A | expected=200, actual=200 | PASS |
| 4 | 考试A：两名学生开局 | record1=22, record2=23 | PASS |
| 5 | 考试A：student01 交卷得分 100 | expected=100, actual=100 | PASS |
| 6 | 考试A：student02 交卷得分 80 | expected=80, actual=80 | PASS |
| 7 | 创建考试B | expected=200, actual=200 | PASS |
| 8 | 发布考试B | expected=200, actual=200 | PASS |
| 9 | 考试B：student02 开局未交卷 | record=24 | PASS |
| 10 | 成绩列表：HTTP 200 | expected=200, actual=200 | PASS |
| 11 | 成绩列表：考试A共2条 | expected=2, actual=2 | PASS |
| 12 | 成绩列表：返回2行 | expected=2, actual=2 | PASS |
| 13 | 成绩列表：包含学生姓名与用户名 | studentName=王同学, username=student02 | PASS |
| 14 | 成绩列表：不返回题目/标准答案字段 | 列表响应无 correctAnswer/analysis | PASS |
| 15 | 姓名筛选：李 -> 1条 | expected=1, actual=1 | PASS |
| 16 | 姓名筛选：命中 student01 | expected=student01, actual=student01 | PASS |
| 17 | 状态筛选：SUBMITTED -> 2条 | expected=2, actual=2 | PASS |
| 18 | 分数筛选：90-100 -> 1条 | expected=1, actual=1 | PASS |
| 19 | 分数筛选：命中100分 | expected=100, actual=100 | PASS |
| 20 | 成绩升序：首行80 | expected=80, actual=80 | PASS |
| 21 | 成绩降序：首行100 | expected=100, actual=100 | PASS |
| 22 | 分页：size=1 第1页1行 | expected=1, actual=1 | PASS |
| 23 | 分页：size=1 第2页1行 | expected=1, actual=1 | PASS |
| 24 | 分页：两页记录不同 | p1=23, p2=22 | PASS |
| 25 | 成绩详情：HTTP 200 | expected=200, actual=200 | PASS |
| 26 | 成绩详情：逐题数=5 | expected=5, actual=5 | PASS |
| 27 | 成绩详情：总分100 | expected=100, actual=100 | PASS |
| 28 | 成绩详情：满分100 | expected=100, actual=100 | PASS |
| 29 | 成绩详情：包含正确答案与解析字段 | correctAnswer=B | PASS |
| 30 | 成绩详情：student02 总分80 | expected=80, actual=80 | PASS |
| 31 | 成绩详情：student02 答错1题 | expected=1, actual=1 | PASS |
| 32 | 未交卷：列表状态 IN_PROGRESS | expected=IN_PROGRESS, actual=IN_PROGRESS | PASS |
| 33 | 未交卷：详情 isCorrect 为 null | isCorrect=null | PASS |
| 34 | 未交卷：详情 score 为 null | score=null | PASS |
| 35 | 超时交卷：状态 TIMEOUT_SUBMITTED | expected=TIMEOUT_SUBMITTED, actual=TIMEOUT_SUBMITTED | PASS |
| 36 | 超时交卷：成绩45 | expected=45, actual=45 | PASS |
| 37 | 超时交卷：详情有交卷时间 | submitTime=2026-12-11 22:48:47 | PASS |
| 38 | 权限：未登录 401 | expected=401, actual=401 | PASS |
| 39 | 权限：学生访问 403 | expected=403, actual=403 | PASS |
| 40 | 权限：其他教师访问 404 | expected=404, actual=404 | PASS |
| 41 | 权限：不存在考试 404 | expected=404, actual=404 | PASS |
| 42 | 权限：记录不属于该考试 404 | expected=404, actual=404 | PASS |
| 43 | 权限：他人考试详情 404 | expected=404, actual=404 | PASS |
| 44 | 参数：非法状态 400 | expected=400, actual=400 | PASS |
| 45 | 参数：分数区间倒置 400 | expected=400, actual=400 | PASS |
| 46 | 参数：非法排序字段 400 | expected=400, actual=400 | PASS |

**合计：46 PASS / 0 FAIL。**
证据：`docs/evidence/day3a-http.json`。

---

## 4. 任务书安全项逐条对照

| 要求 | 测试/实现 | 结果 |
| --- | --- | --- |
| 教师访问自己发布的考试：允许 | #10-#31，teacher01 访问 exam 22 | PASS |
| 教师访问其他教师的考试：拒绝 | #40、#43，teacher02 访问 exam 22 → 404 | PASS |
| 未登录访问：拒绝 | #38 → 401 | PASS |
| 学生访问教师成绩管理接口：拒绝 | #39 → 403 | PASS |
| 修改考试 ID 越权：拒绝 | #40 他人考试、#41 不存在考试、#42 记录不匹配 | PASS |
| 不存在的考试：正确返回 | #41 → 404“考试不存在” | PASS |
| 未交卷记录：不错误显示为正常成绩 | #32-#34：状态 `IN_PROGRESS`，详情 `isCorrect=null`、`score=null` | PASS |
| 超时交卷记录：状态与成绩一致 | #35-#37：`TIMEOUT_SUBMITTED`、45 分、有交卷时间 | PASS |

---

## 5. 答案隔离验证

### 5.1 教师成绩列表

- 断言 #14：响应原文不包含 `correctAnswer` 与 `analysis`。
- 列表 DTO `ExamRecordView` 只含汇总字段，不含 `questions`、`paperSnapshot`。

### 5.2 学生成绩接口（回归）

- `GET /api/student/exam-records/22/result` 实测响应：

```json
{"code":0,"message":"OK","data":{"recordId":22,"examId":22,"examTitle":"DAY3-A 成绩验收考试A 153503","status":"SUBMITTED","startTime":"2026-12-12 15:35:04","deadline":"2026-12-12 16:35:04","submitTime":"2026-12-12 15:35:04","objectiveScore":100.00,"totalScore":100.00,"correctCount":5,"wrongCount":0,"unansweredCount":0,"questionCount":5}}
```

- 字段扫描：无 `correctAnswer`、无 `analysis`、无 `questions`。
- Day 2 回归 #13、#14、#17 继续验证：学生考试详情、开始考试、恢复答题响应均不含答案字段。

### 5.3 教师详情

- 教师是考试所有者，详情接口返回 `correctAnswer`/`analysis`（断言 #29）。
- 路径 `/api/exams/**` 仅 TEACHER 可访问；学生访问为 403（#39）。

---

## 6. 数据一致性

测试结束后执行 SQL：

| 校验 | 结果 |
| --- | ---: |
| `question_count <> COUNT(answer_record)` | 0 |
| `total_score <> SUM(answer_record.score)` | 0 |
| `correct_count <> COUNT(is_correct=1)` | 0 |

新增记录实测：

| record_id | status | total_score | correct | wrong | unanswered | question_count |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 22 | SUBMITTED | 100.00 | 5 | 0 | 0 | 5 |
| 23 | SUBMITTED | 80.00 | 4 | 1 | 0 | 5 |
| 24 | IN_PROGRESS | 0.00 | 0 | 0 | 5 | 5 |

---

## 7. Day 2 核心回归（30/30）

执行 `scripts/verify-day2f-r2.ps1`，结果：

```
TOTAL 30 / PASS 30 / FAIL 0
```

覆盖：

- 健康检查、未登录/非法 Token 401、教师/学生互访 403。
- 教师课程/题库/试卷结构。
- 创建并发布考试、发布时冻结快照。
- 学生大厅、考试详情、开始考试不泄漏答案。
- 重复开始返回同一答卷。
- 保存 4 题、重新进入恢复 4 题。
- 学生 2 读/改学生 1 答卷 404。
- 交卷自动阅卷 45 分、正确 4 题。
- 重复交卷幂等（分数与交卷时间不变）。
- 交卷后修改/重新进入/重新开始均 409。
- 成绩查询与交卷一致、历史包含记录、学生 2 查学生 1 成绩 404。
- 数据库记录/答题明细/试卷快照一致。

证据：`docs/evidence/day3a-day2-regression.json`（原 Day 2 证据未被覆盖）。

---

## 8. 后端单元测试（27/27）

`mvn -q test`：

| 测试类 | 用例数 | 结果 |
| --- | ---: | --- |
| `ApiResponseTest` | 2 | PASS |
| `QuestionAnswerNormalizerTest` | 4 | PASS |
| `JwtServiceTest` | 3 | PASS |
| `StudentDtoSecurityTest` | 2 | PASS |
| `StudentAnswerGraderTest` | 6 | PASS |
| `StudentExamTimeoutTest` | 6 | PASS |
| `AuthServiceTest` | 4 | PASS |
| **合计** | **27** | **0 失败 / 0 错误** |

---

## 9. 页面渲染断言（11 项）

`scripts/capture-day3a.js` 使用 Chrome CDP（未安装 Playwright）：

| 类别 | 断言 | 结果 |
| --- | --- | --- |
| 成绩页 | 标题“成绩管理” | true |
| 成绩页 | 李同学 | true |
| 成绩页 | 王同学 | true |
| 成绩页 | 100 分 | true |
| 成绩页 | 80 分 | true |
| 详情 | 详情按钮可点击 | true |
| 详情 | “学生成绩详情” | true |
| 详情 | “逐题明细” | true |
| 详情 | “正确答案” | true |
| 考试页 | “成绩”按钮存在 | true |
| 考试页 | “考试管理” | true |
| 空状态 | “暂无符合条件的成绩记录” | true |
| 错误状态 | 可读错误提示 | true |

> 表中 13 行对应 4 组对象；JSON 记录见 `docs/evidence/day3a-ui.json`。

---

## 10. 结论与遗留风险

- 所有任务书要求的安全测试项均通过，无 401/403/404 漏判。
- 未发现越权读取、答案泄漏、成绩与数据库不一致。
- 遗留风险：
  1. 未交卷记录的过期结算仍依赖学生下次访问（Day 2 既有行为），教师端不主动触发结算。
  2. 教师详情可看标准答案（业务允许，非漏洞）。
  3. 临时教师 `teacher02` 已删除；若并发测试中断，脚本可能残留该账号，重跑脚本会自动先删除再创建。
- 本阶段安全与回归结论：**PASS**。
