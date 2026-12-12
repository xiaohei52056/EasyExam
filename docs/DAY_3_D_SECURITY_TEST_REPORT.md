# Day 3-D 安全测试报告：学生历史答题详情

## 1. 测试范围

本报告覆盖：

- 学生历史答题详情接口的身份、归属和状态权限。
- 标准答案、解析、判题结果、逐题得分是否只在成绩开放后返回。
- 进行中答题、恢复考试、自动保存、交卷前、交卷后未开放等响应是否泄漏答案。
- 教师、其他学生、匿名用户、不存在记录的越权行为。
- review DTO 与原有学生 DTO 的字段隔离。
- 查询是否只读、是否重复评分。

不覆盖：

- 人工阅卷、人工发布成绩（本阶段不开发）。
- 题库管理、教师成绩导出等非学生 review 接口的业务安全。
- 生产环境 HTTPS、网关、WAF 等部署层安全。

## 2. 测试对象

| 项 | 内容 |
|---|---|
| 新接口 | `GET /api/student/exam-records/{recordId}/review` |
| 权限 | `STUDENT` |
| 身份来源 | JWT |
| 归属条件 | `exam_record.id = recordId AND exam_record.student_id = 当前学生` |
| 数据库变更 | 无 |
| 新依赖 | 无 |

## 3. 权限矩阵与实际结果

使用真实学生、教师和临时学生账号，对真实后端和 MySQL 执行：

| 场景 | 预期 | 实际 |
|---|---|---|
| 学生查看本人已交卷、阅卷完成记录 | 200 + 答案/解析 | **200** |
| 学生查看本人超时交卷、阅卷完成记录 | 200 + 答案/解析 | **200** |
| 学生查看其他学生记录 | 404 | **404** |
| 学生修改 `recordId` 指向他人记录 | 404 | **404** |
| 学生查看不存在的记录 | 404 | **404** |
| 未登录访问 | 401 | **401** |
| 教师调用学生 review 接口 | 403 | **403** |
| 本人记录仍在进行中 | 409 | **409** |
| 本人记录已交卷但阅卷未完成 | 409 | **409** |
| 他人进行中记录 | 404（先归属过滤，不暴露存在性） | **404** |

关键实现：

```java
ExamRecord record = examRecordMapper.selectOne(Wrappers.<ExamRecord>lambdaQuery()
        .eq(ExamRecord::getId, recordId)
        .eq(ExamRecord::getStudentId, student.id())
        .last("LIMIT 1"));
if (record == null) {
    throw new BusinessException(404, "考试记录不存在");
}
```

- 不接受前端 `studentId`。
- 不存在和他人记录统一 404，避免枚举记录。
- 先做归属过滤，再判断状态；他人进行中记录不会返回 409 而泄露存在性。

## 4. 成绩开放判断

当前模型没有独立 `review_status` 字段。`isReviewReady()` 同时要求：

- `status` 为 `SUBMITTED` 或 `TIMEOUT_SUBMITTED`；
- `submit_time` 非空；
- `objective_score`、`total_score`、`correct_count`、`wrong_count`、`unanswered_count`、`question_count` 均非空。

不满足时统一返回：

```text
HTTP 409
成绩尚未开放
```

测试用临时记录将 `status` 设为 `SUBMITTED`、`submit_time` 设为 `NULL`，真实请求返回 409，响应体不含答案、解析、判题或逐题得分字段。

## 5. 字段隔离

### 5.1 review 专用 DTO

`StudentReviewDetail` 和 `StudentReviewQuestion` 是专用 DTO，不是 Entity，也不包含 `paperSnapshot` 或 `answerRecord` 原始对象。

允许出现的敏感业务字段：

- `correctAnswer`
- `analysis`
- `isCorrect`
- `earnedScore`
- 题目级 `totalScore`

以上字段只允许出现在 review 成功响应中。

### 5.2 原有 DTO

`StudentDtoSecurityTest` 验证：

- `StudentExamPaper` 不包含 `answer`、`correctAnswer`、`analysis`、`isCorrect`、`earnedScore`。
- `StudentResult` 只包含成绩汇总，不包含标准答案、解析、逐题判题或逐题得分。
- `StudentReviewDetail` 才包含标准答案、解析、判题和逐题得分。

后端单测结果：**42/42 PASS**，其中本阶段新增 6 个（5 个 review service 测试 + 1 个 DTO 序列化安全测试）。

## 6. 全链路答案泄漏扫描

真实 HTTP 验收脚本对非 review 响应扫描以下 JSON 字段：

```text
correctAnswer, analysis, paperSnapshot, standardAnswer,
referenceAnswer, answerKey, isCorrect, earnedScore
```

`totalScore` 不作为禁止字段，因为成绩汇总接口允许返回总分；逐题得分使用 `earnedScore` 单独识别。

扫描结果：

| 接口/场景 | HTTP | 命中字段 |
|---|---:|---|
| 考试大厅 `GET /api/student/exams` | 200 | 0 |
| 考试详情 `GET /api/student/exams/{examId}` | 200 | 0 |
| 开始考试 `POST /api/student/exams/{examId}/start` | 200 | 0 |
| 进行中答题/恢复考试 `GET /api/student/exam-records/{recordId}` | 200 | 0 |
| 自动保存答案 `PUT /api/student/exam-records/{recordId}/answers` | 200 | 0 |
| 交卷前再次进入答题 | 200 | 0 |
| 交卷 `POST /api/student/exam-records/{recordId}/submit` | 200 | 0 |
| 学生历史考试 `GET /api/student/history` | 200 | 0 |
| 已交卷未阅卷的成绩 `GET /result` | 200 | 0 |
| 已交卷未阅卷的 review | 409 | 0 |

补充验证：

- review 成功响应包含 `correctAnswer`，证明答案只在开放后的专用接口出现。
- review 响应不包含 `paperSnapshot`、`answerRecord`、`studentId`、`password`。
- 学生本人 review 响应不包含其他学生姓名。
- 非 review 响应均未出现 `correctAnswer`、`analysis`、`isCorrect`、`earnedScore`。

## 7. 数据正确性与只读性

真实 HTTP 验收覆盖：

- 单选题答错：学生答案 `A`，标准答案 `B`，`isCorrect=false`，本题 0 分。
- 多选题答错：学生答案 `A,B`，标准答案 `A,B,D`，本题 0 分。
- 多选题答对：答案集合完全一致，20 分。
- 判断题答对：`F` 对 `F`，20 分。
- 未作答：`studentAnswer=""`、`isCorrect=null`、`earnedScore=0`、`answerStatus=UNANSWERED`。
- 超时交卷：与正常交卷相同的详情展示规则，100 分可查看。
- 题目顺序：与 `paper_snapshot` 一致，题号从 1 开始。
- 选项顺序：A/B/C/D 与快照一致。
- 逐题得分之和：student01 为 80，student02 为 60，与汇总成绩一致。
- 解析：与快照文本一致且非空。

只读验证：

- `review()` 使用 `@Transactional(readOnly = true)`。
- 不调用阅卷器，不更新 `exam_record` 或 `answer_record`。
- 同一记录连续两次查询，答题记录数量、分数合计、考试记录状态、总分、交卷时间均不变。
- 两次响应题目内容和成绩完全一致。

## 8. 前端安全

- 小程序不缓存标准答案、解析或 review 数据。
- review 数据只通过 `api.getReview(recordId)` 从后端实时获取。
- 页面路由参数只传 `recordId`，不传 `studentId`。
- 前端不参与权限判断；即使手工构造页面路径，后端仍按 JWT 和归属校验拦截。
- 越权访问真实页面显示“无权访问该考试记录，或记录不存在”，不渲染任何题目答案。

## 9. 测试结果汇总

| 测试 | 结果 |
|---|---|
| 真实 HTTP/权限/泄漏/只读 | **98/98 PASS** |
| 后端单测 | **42/42 PASS** |
| D3-D 新增单测 | **6/6 PASS** |
| 小程序静态检查 | PASS |
| D3-C HTTP/文件回归 | 43/43 PASS |
| D3-C 页面下载回归 | 21/21 true |
| D3-B 统计回归 | 57/57 PASS |
| D3-A 成绩管理回归 | 46/46 PASS |
| Day 2 核心回归 | 29/30，既有时间精度问题 |

证据：

- `docs/evidence/day3d-http.json`
- `docs/evidence/day3d-review-student01.json`
- `docs/evidence/day3d-review-student02.json`
- `docs/evidence/day3d-ui.json`
- `docs/evidence/day3d-review-denied.png`

## 10. 残余风险

1. 没有独立 `review_status`，成绩开放依赖状态和汇总字段完整性。正常交卷事务不会产生半完成状态，但数据库人工改写可能绕过该判断。
2. 如果快照与答题记录被外部直接破坏，review 只按现有数据展示，不会重新阅卷修正。本阶段按“不重新阅卷”约束处理。
3. UI 自动化覆盖正常和越权 404；409 未开放分支由真实 HTTP 覆盖，页面错误分支已实现但未单独截图。
4. 以上风险均不影响正常业务链路的安全边界：非开放状态不会返回标准答案和解析。

## 11. 安全结论

**PASS。**

- 学生只能查看本人已开放成绩的记录。
- 他人、不存在、进行中、未阅卷、教师、匿名均被正确拦截。
- 标准答案、解析、判题、逐题得分只出现在开放后的 review 成功响应。
- 原有学生接口未因本阶段修改而泄漏答案。
- 未修改自动阅卷、计时、超时和 D3-A/B/C 语义。
