# A2-PRE-2 教师人工阅卷后端实现报告

- 分支：`feature/v1.1-a2-student-exam`
- 开工基线：`07d53ee5461faee6854b06fed73c390e78239f51`（A2-3 PASS）
- 范围：仅后端人工阅卷、成绩发布与附件授权；未开发教师阅卷 UI，未修改小程序七题型交互，未进入 A2-4

## 1. 新增模块（`com.easyexam.grade`）

| 文件 | 职责 |
| --- | --- |
| `controller/ManualGradingController.java` | `GET /api/grading/exams`、`PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`、`POST /api/exams/{examId}/records/{recordId}/release`、`POST /api/exams/{examId}/release-results` |
| `controller/GradingAttachmentController.java` | `GET /api/grading/attachments/{fileKey}` 教师阅卷附件下载 |
| `service/ManualGradingService.java` | 权限与归属校验、评分/修改、审计写入、状态派生、最终成绩重算、单份/批量发布 |
| `service/GradingScoreCalculator.java` | 从快照+答案记录计算客观分/主观分/总分、人工题完成情况与作答判定，统一 2 位小数 HALF_UP |
| `service/ReviewAttachmentAccessService.java` | 独立的教师阅卷附件授权链，不改通用文件访问策略 |
| `dto/GradingExamSummary.java` | 阅卷概览 DTO |
| `dto/ManualGradeRequest.java` | 评分请求 DTO（严格拒绝未知字段） |
| `dto/BatchReleaseResult.java` | 批量发布可追溯结果 DTO |
| `entity/GradingAudit.java`、`mapper/GradingAuditMapper.java` | `grading_audit` 审计实体与 Mapper |

## 2. 修改的既有代码

| 文件 | 变更 |
| --- | --- |
| `config/SecurityConfig.java` | `/api/grading/**` 纳入 `hasRole("TEACHER")`；评分/发布路径沿用教师角色保护，服务层再次校验 |
| `grade/dto/ExamRecordView.java` | 追加 `subjectiveScore`、`gradingStatus`、`releaseStatus`、`releasedAt`、`releasedBy`，保留 V1.0 构造器 |
| `grade/dto/ExamRecordDetail.java` | 追加主观分、阅卷/发布状态、发布人时间、人工题统计，保留旧构造器 |
| `grade/dto/ExamRecordQuestion.java` | 追加学生答案文本/JSON、附件元数据、评分状态/教师/时间/评语、`answerConfig`、`answered`；保留旧构造器 |
| `grade/service/GradeService.java` | 列表支持 `gradingStatus/releaseStatus` 筛选；详情从快照组装人工题字段与附件；**未评分人工题 `score/isCorrect` 返回 null** |
| `grade/controller/GradeController.java` | 列表新增两个 query 参数 |
| `file/controller/FileDownloadResponseFactory.java` | 抽出安全下载响应头构造（`Content-Disposition`、`nosniff`、类型/长度）供通用与阅卷下载共用 |
| `file/controller/FileController.java` | 改用下载响应工厂，保留静态 `attachmentDisposition` 兼容 |
| `file/service/FileStorageService.java` | 新增 `openAuthorizedFile(FileObject)`、`validateFileKeyForReview(String)`；本人访问策略不变 |
| `student/service/StudentExamService.java` | `statusInfo()` 发布判定加固为 `PUBLISHED && (!hasManual || gradingStatus=COMPLETED)` |

## 3. 关键实现决策

### 3.1 严格教师归属

- `requireTeacher()` 只读取 `SecurityUtils.currentUser()`，忽略任何客户端身份字段。
- `requireOwnedExam()` 校验 `exam.publisher_id == 当前教师 id`；不存在或非本人统一 `404 "考试不存在"`，避免泄露其它教师考试/记录是否存在。
- `lockRecord(examId, recordId)` 同时按 `id` 与 `exam_id` 查询并 `FOR UPDATE`；记录不属于路径考试返回 404。

### 3.2 评分的原子性与幂等

- 同一事务中：考试归属 → 锁记录行 → 已交卷/未发布检查 → 快照题目与题型检查 → 分数/评语校验 → 锁并读取当前答案 → 写答案与审计 → 读取全部答案重算状态/成绩 → 更新记录。
- 相同 `score` 与规范化 `comment` 的重复请求在锁内直接返回详情，不写审计、不改 `graded_at`。
- 任何写库影响行数非 1 或审计写入失败均抛异常回滚，不会出现“分数已改但审计丢失”。

### 3.3 并发控制（真实 HTTP 验证后加固）

- 评分、单份发布、批量发布使用 `@Transactional(isolation = Isolation.READ_COMMITTED)`，并通过 `exam_record` 行 `SELECT ... FOR UPDATE` 串行化同一记录的写操作。
- 真实并发测试发现并修复两个问题：
  1. **未评分人工题详情误显示 0 分**：`GradeService.toQuestion()` 原先对所有已交卷记录的 `answer.score==null` 回落 `BigDecimal.ZERO`。已改为仅 `GRADED_MANUAL` 的人工题才返回得分/对错，其余返回 `null`。
  2. **并发发布/并发评分返回旧快照**：`REQUIRE`/MySQL 默认 `REPEATABLE READ` 下，事务先读考试后等待行锁，后续普通查询会看到旧版本（并发重复发布返回 `releasedAt=null`，并发评分可能用旧答案重算）。改为 `READ_COMMITTED` 后锁内后续读取均见最新已提交数据；真实 HTTP 并发用例全部通过。

### 3.4 评分审计

- `grading_audit` 字段：`exam_record_id`、`question_id`、`operator_id`、`old_score`（首次 NULL）、`new_score`、`comment_changed`、`comment_summary`（单行化后最多 200 字符）、`created_at`。
- 普通日志仅输出 `examId/recordId/questionId/operatorId/oldScore/newScore`，不输出 Token、密码或完整学生答案。
- 评语落库前 `strip`，空串规范为 NULL；长度 ≤1000；拒绝 HTML/脚本标签、`<!--` 与除 `\n\r\t` 外的控制字符。

### 3.5 批量发布

- `releaseAll()` 单事务一次锁定该考试全部已交卷记录（`ORDER BY id FOR UPDATE`），逐条重新按快照+答案计算就绪条件。
- 已发布 → `alreadyPublishedRecordIds`；就绪 → 发布并记入 `releasedRecordIds`；未就绪 → `skippedRecordIds` 保持原状态。重复执行幂等。
- 无人工题考试记录应已自动发布，批量发布中作为 `alreadyPublished` 处理，不重复发布。

## 4. 未做/范围外

- 未新增教师阅卷页面或小程序页面；未修改任何学生端交互。
- 未引入发布后改分/成绩更正流程；未引入 `REOPENED` 状态。
- 未放宽 `/api/files/{fileKey}` 通用访问策略。
- 未修改 01–06 已验收迁移与历史考试数据。

## 5. 验证结论

- 后端全量单测：`mvn test` 235/235 PASS（`docs/evidence/v11-a2-pre-2/mvn-test.log`）。
- 真实 HTTP：`node scripts/verify-v11-a2-pre-2-http.js` 79/79 PASS（`docs/evidence/v11-a2-pre-2/http-a2-pre-2.json`）。
- 最终验收建议：**PASS**（见 `A2_PRE_2_ACCEPTANCE.md`）。