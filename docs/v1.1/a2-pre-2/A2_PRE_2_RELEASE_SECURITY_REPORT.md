# A2-PRE-2 成绩发布安全与学生隔离报告

## 1. 发布前置校验（服务端强制）

`ManualGradingService.release()` 在 `READ_COMMITTED` 事务中对记录行 `SELECT ... FOR UPDATE` 后依次校验：

1. JWT 当前用户为 `TEACHER`；否则 403。
2. `exam.publisher_id == 当前教师 id`；考试不存在或非本人 404。
3. 记录存在且 `exam_id` 与路径一致；否则 404。
4. 记录已交卷（`SUBMITTED` 或 `TIMEOUT_SUBMITTED`）；否则 409。
5. 已发布则直接返回当前详情（幂等 200，不改 `released_at`）。
6. 从答案记录全量重算并校验：
   - 无人工题 → 409（纯客观题应由交卷自动发布，不走人工发布）
   - `pendingManualCount > 0` 或 `gradedManualCount < manualQuestionCount` → 409“仍有主观题未完成阅卷，不能发布”
   - 存储/派生 `grading_status != COMPLETED` → 409
   - 存储/派生 `release_status != READY` → 409
7. 全部满足后写 `release_status=PUBLISHED`、`released_at`（服务端时间，截断到秒）、`released_by=当前教师id`。

不读取任何客户端提交的分数、状态、教师 ID；不存在绕过发布状态的发布入口。

## 2. 批量发布安全

- `releaseAll()` 仅处理当前教师名下考试，其他教师 404。
- 单事务锁定考试全部已交卷记录，逐条校验就绪状态；就绪发布、已发布计入幂等、未就绪跳过并显式返回 `skippedRecordIds`。
- 重复批量发布不会重复写 `released_at` 或产生副作用。
- 真实测试：考试 299 批量发布返回 `submittedCount=4, releasedCount=1(记录703), alreadyPublishedCount=2(记录700/701), skippedPendingCount=1(记录702)`；第二次调用变为 `released=0, already=3, skipped=1`。

## 3. 发布后冻结

- `grade()` 读取记录并判定 `release_status == PUBLISHED` 后立即返回 409“成绩已发布，不能修改”，不进入评分写库分支。
- 发布后普通评分请求不改变答案记录、成绩、状态、审计；重复发布仍幂等。
- 本阶段未引入发布后改分/成绩更正流程。

## 4. 学生成绩隔离（发布前后）

`StudentExamService.statusInfo()` 发布判定：

```text
published = (release_status == PUBLISHED)
            && (!hasManualQuestions || grading_status == COMPLETED)
```

即使数据库出现异常状态（`release_status=PUBLISHED` 但人工题未完成），学生端仍按未发布脱敏。

| 阶段 | result | history | review |
| --- | --- | --- | --- |
| 交卷后尚未人工阅卷 | 200，`totalScore/objectiveScore/subjectiveScore/correctCount/wrongCount/unansweredCount=null`，`gradingStatus=PENDING_MANUAL`、`releaseStatus=NOT_READY` | 该记录总分/统计 null | 409 |
| 部分人工题已评分（GRADING） | 200，全部分数字段 null，`releaseStatus=NOT_READY` | 该记录总分 null | 409 |
| 全部人工题完成但未发布（COMPLETED/READY） | 200，全部分数字段 null，`releaseStatus=READY` | 该记录总分 null | 409 |
| 已发布（COMPLETED/PUBLISHED） | 200，真实总分/客观分/主观分/统计 | 真实总分 | 200，返回题目、学生答案、标准答案/参考、解析、人工题得分与评语、附件元数据 |
| 纯客观题交卷 | `AUTO_COMPLETED/PUBLISHED`，直接显示成绩 | 显示总分 | 200 |
| 旧 V1.0 记录 | 兼容原值正常读取 | 正常 | 正常 |

跨学生隔离：其他学生访问该记录 `result` / `review` 均 404；通用文件接口跨用户访问附件 404。

真实 HTTP 验证（`http-a2-pre-2.json` 79/79 PASS）覆盖：

- 未发布/READY 未发布阶段 result 分数全 null、history 总分 null、原始响应扫描无 `SECRET_` / `referenceAnswer` / `rubric` / `graderComment` 泄漏
- 未发布 review 409；发布后 review 200 且包含标准答案/参考、评语、解析与人工题得分
- 发布后其他学生 review 仍 404
- 批量发布跳过的记录 702 仍 `NOT_READY`、总分 null
- 纯客观题考试 704 自动发布且学生可见 20.00
- 旧 V1.0 记录 id=1 结果与答题详情回归正常，且数据库逐字段前后一致

## 5. 发布顺序与并发安全

- 单份发布/评分/批量发布统一使用 `exam_record` 行锁 + `READ_COMMITTED`，锁内重新读取最新答案与状态。
- 并发重复发布同一记录（记录701）：两个并发请求均 200，`releasedAt` 一致、数据库仅一次发布；修复前因 REPEATABLE READ 旧快照导致响应 `releasedAt` 不一致，修复后验证通过。
- 并发相同评分（记录702 SHORT）：两个请求均 200，仅 1 条审计、分数 9.50、状态不变。
- 并发修改 SHORT 与评分 CODE（记录702）：无覆盖，最终 SHORT=10.00、CODE=15.25、MEDIA 仍 `PENDING_MANUAL`，总分 55.25 正确。
- 发布后教师仍可通过专用阅卷附件接口查看已绑定有效附件；其他教师/学生仍被拒绝。

## 6. 日志与敏感信息

- 评分/发布日志仅含 `examId/recordId/questionId/operatorId/oldScore/newScore` 与批量计数，不含 JWT、密码、完整学生答案。
- 本阶段真实 HTTP 证据不记录账号密码与 Token（脚本统一过滤）。

## 7. 结论

未发现成绩泄漏、越权发布、未阅卷发布、重复发布副作用或并发覆盖。本项验收：**PASS**。