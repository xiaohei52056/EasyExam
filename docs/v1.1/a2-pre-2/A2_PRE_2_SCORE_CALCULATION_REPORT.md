# A2-PRE-2 最终成绩计算报告

## 1. 计算入口与数据来源

- 实现：`easyexam-server/src/main/java/com/easyexam/grade/service/GradingScoreCalculator.java`
- 每次人工评分/修改成功后，`ManualGradingService.grade()` 在同一事务内读取该 `exam_record` 的全部 `answer_record`，结合该记录冻结的 `paper_snapshot` **全量重算**，不使用增量累加，不信任前端提交的分数。
- 单份发布前再次全量计算并校验；批量发布逐条全量计算并校验。
- 数据来源：
  - 题型、满分、标准答案/参考要点：`exam_record.paper_snapshot`（不使用当前题库最新内容）
  - 自动题得分、人工题得分：`answer_record.score`
  - 人工题是否完成：`answer_record.grading_status = GRADED_MANUAL`

## 2. 计算规则

1. 判定人工题型：`SHORT`、`MEDIA`、`CODE`（`gradingMode=MANUAL` 或题型集合命中）；其余 `SINGLE/MULTIPLE/JUDGE/FILL` 为自动题型。
2. **客观分** `objective_score = Σ 自动题型 answer_record.score`；自动题分数在交卷时由原有自动评分逻辑写入，人工阅卷过程不修改自动题得分。
3. **主观分** `subjective_score = Σ 人工题型 score`；仅统计 `GRADED_MANUAL` 且分数非空的答案记录。
4. **总分** `total_score = objective_score + subjective_score`；不按题型重复累计，不重复计同一题。
5. 统计字段：
   - `correct_count`：`isCorrect=1` 的题数（满分人工题由评分时 `score == 满分` 置 1，否则 0）
   - `wrong_count`：已评分但 `isCorrect!=1` 的题数（含人工题未得满分）
   - `unanswered_count`：按 `GradingScoreCalculator.isAnswered()` 判定为未作答的题数
   - `question_count`：快照题目总数
6. **精度与舍入**：所有参与计算分数使用 `BigDecimal`，统一 `setScale(2, RoundingMode.HALF_UP)`；保持与现有 FILL 判分及数据库 `DECIMAL(6,2)` 一致，不使用 float/double。
7. **边界保护**：
   - 每题得分必须 0 ≤ score ≤ 快照题目满分（评分入口强校验，最多两位小数）
   - 派生结果校验 `total_score ≤ 试卷总分`；计算器遇到异常分数/超出总分抛业务异常，避免错误发布
   - 人工题未全部 `GRADED_MANUAL`：记录派生 `grading_status=GRADING`（部分评分）或 `PENDING_MANUAL`（未评），`release_status=NOT_READY`，不允许发布
   - 全部人工题完成：`COMPLETED / READY`
   - 幂等：同一答案状态下重复调用计算，结果与状态一致；重复相同评分请求不改变分数与审计

## 3. 空白人工题处理

- 交卷时空白人工题（`SHORT` 空文本、`CODE` 空代码、`MEDIA` 无附件等）仍生成 `PENDING_MANUAL`、`score=NULL`，**不自动判 0 分**。
- 教师可显式评为 0 分（允许空评语），此时写入 `GRADED_MANUAL`、`score=0.00`，写审计 `old_score=NULL → new_score=0.00`。
- 未评分前教师详情中该题 `score=null/isCorrect=null`，不会被误显示为 0 分。

## 4. 真实数据验证（最终运行）

测试考试 299，试卷总分 80.00（3 自动题 30.00 + 3 人工题 50.00）。记录 700–704：

| 记录 | 场景 | 客观分 | 主观分 | 总分 | 阅卷/发布状态 | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| 700 | 学生1 全流程 | 30.00 | 43.50 | 73.50 | COMPLETED / PUBLISHED | 简答 12.50→修改 11.50，媒体 13.25，编程 18.75 |
| 701 | 学生2 空白题/低分 | 10.00 | 2.50 | 12.50 | COMPLETED / PUBLISHED | 简答 0（空评语），媒体 2.50，编程 0；“未作答”评语 |
| 702 | 学生3 并发评分未完成 | 30.00 | 25.25 | 55.25 | GRADING / NOT_READY | 简答 10.00，编程 15.25，MEDIA 仍 `PENDING_MANUAL`；不可发布、学生不可见 |
| 703 | 学生4 满分批量发布 | 30.00 | 50.00 | 80.00 | COMPLETED / PUBLISHED | 三题均满分，等于试卷总分 80.00 不越界 |
| 704 | 纯客观题 | 20.00 | 0.00 | 20.00 | AUTO_COMPLETED / PUBLISHED | 2 道自动题，无需人工阅卷 |

数据库核对（`docs/evidence/v11-a2-pre-2/db-consistency-check.txt`）：

- 5 条记录均满足 `总成绩 = 客观分 + 主观分 = answer_record 得分之和`。
- 记录 700 自动题得分在阅卷前后均为 `10.00 / 10.00 / 10.00`，状态保持 `AUTO_GRADED`，无重复累加。
- 记录 702 `answer_record` 状态为 `AUTO_GRADED 3 题 30.00 / GRADED_MANUAL 2 题 25.25 / PENDING_MANUAL 1 题 0.00`，与记录 `GRADING/NOT_READY` 一致。
- 学生 700/701/703/704 发布后 `review` 各题 `earnedScore` 之和分别等于 result 总分。

## 5. 单元测试

- `GradingScoreCalculatorTest` 5/5 PASS：客观/主观分累加、空白人工题与未评分处理、HALF_UP 两位精度、人工题完成状态、超总分保护等。
- `ManualGradingServiceTest` 16/16 PASS：评分上下限、精度、自动题型拒绝、修改/幂等、审计、状态派生、发布前置条件、重复发布、非本人 404 等（Mock 单元测试）。
- 全量 `mvn test` 235/235 PASS（`docs/evidence/v11-a2-pre-2/mvn-test.log`）。

## 6. 结论

最终成绩完全由后端依据快照与答案记录计算，精度统一、可重算、幂等，自动题不重复累加、人工题不漏算、空白人工题不绕过阅卷、未完成阅卷不可发布。本项验收：**PASS**。