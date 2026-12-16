# 考易通 EasyExam V1.1 A2-PRE-1 实施报告

> 阶段：V1.1 A2-PRE-1（学生端七题型后端基础能力）
> 实施日期：2026-12-16
> 工程路径：`D:\vibe coding\EasyExam`
> 开发分支：`feature/v1.1-a2-student-exam`（基线 `c23ec594c2e5d2f663b784dd6725de05e2610c62`）
> 范围：仅后端；未开发小程序页面，未实现教师人工阅卷接口，未进入 A2-1。

---

## 1. 阶段结论

**PASS**：任务书 P0 要求的学生端七题型 DTO、统一答案保存协议、FILL 自动判分、SHORT/MEDIA/CODE 待人工阅卷保存、MEDIA 附件绑定与权限闭环、发布状态安全修复、未发布成绩脱敏、旧考试兼容均已实现，并通过 200 项 Maven 单元测试与 12 项隔离库真实 HTTP 验收。

- 未新增数据库迁移：现有 `05_v11_question_types_and_grading.sql`、`06_v11_file_storage.sql` 字段足够；`release_status` 数据库默认值风险通过应用层显式赋值解决。
- 未修改 01–06 迁移文件，未改动开发库 `easyexam`。
- 学生接口没有新增 URL；在既有 4 个端点及文件接口上扩展字段、协议与权限行为（详见 `A2_PRE_1_API_CONTRACT.md`）。

---

## 2. 实现内容

### 2.1 发布状态安全与交卷状态机（`StudentExamService`）

- `start()`：根据快照中是否含人工题（SHORT/MEDIA/CODE）显式写入：
  - 纯客观：`grading_status=AUTO_COMPLETED`、`release_status=PUBLISHED`、`released_at=null`、`released_by=null`、`subjective_score=0.00`。
  - 含人工题：`grading_status=PENDING_MANUAL`、`release_status=NOT_READY`、`released_at=null`、`released_by=null`、`subjective_score=0.00`。
- `paper()` 与恢复 `start()` 路径：对已存在的 `IN_PROGRESS` 旧记录执行 `ensureInProgressStateSafe()`，若含人工题且仍为 `PUBLISHED` 则纠正为 `NOT_READY + PENDING_MANUAL`，防止历史创建路径遗漏。
- 每道题的作答记录在创建时即写入题型阅卷状态：SINGLE/MULTIPLE/JUDGE/FILL 为 `AUTO_GRADED`；SHORT/MEDIA/CODE 为 `PENDING_MANUAL`。
- `gradeAndSubmit()`：
  - 客观题（单选/多选/判断）+ FILL 自动判分；SHORT/MEDIA/CODE 统一 `PENDING_MANUAL`、`score=0.00`、`is_correct=0`，按其是否作答计入统计。
  - 纯客观：`AUTO_COMPLETED + PUBLISHED + released_at=submitTime`。
  - 含人工题：`PENDING_MANUAL + NOT_READY + released_at=null`，内部客观分与主观分（0.00）落库，但最终成绩不对外公开。
  - 提交时间截断到秒，保持 V1.0 精度规则；重复提交直接返回既有结果，不重复阅卷/写库。
- 超时自动交卷（`history`/`detail`/`listExams` 等触发路径）先对记录 `FOR UPDATE` 加锁并重查状态，避免并发重复交卷；超时后禁止继续保存答案。
- 旧记录兼容：`release_status/grading_status` 为空且快照无人工题时按 `PUBLISHED/AUTO_COMPLETED` 处理；含人工题空值保守视为 `NOT_READY`。

### 2.2 学生端 DTO 白名单投影

- `StudentPaperQuestion` 新增 `gradingMode/answerConfig/answerText/answerJson/attachments/gradingStatus`，保留旧构造器。
- `StudentQuestionConfigService` 按题型生成安全配置白名单（不直接序列化题库实体或快照）：
  - FILL：`blankCount`、`blanks[{no, ignoreCase}]`、`scoring`、`whitespaceMode`；
  - SHORT：`version`、`minWords`、`maxWords`、`maxLength: 5000`；
  - MEDIA：`version`、`instruction`、`allowedKinds`、`maxCount`、`maxFileSizeMb`、`textRequired`、`maxTextLength`；
  - CODE：`version`、`languages`、`starterCode`、`ioExamples`、`maxLength: 20000`。
- 严禁输出 `acceptAnswers`、`referenceAnswer`、`rubric`、`storedPath` 等机密字段；配置非法时投影返回 `null`，需要判分的路径抛 409「题目配置异常，请联系教师」。
- 新增 `StudentAttachmentView`（`fileKey/kind/originalName/contentType/sizeBytes`），不暴露 `storedPath/uploaderId`。
- `StudentResult`、`StudentExamSummary`、`StudentReviewDetail` 新增 `gradingStatus/releaseStatus`（`StudentResult`/`StudentReviewDetail` 另含 `subjectiveScore`/`hasManualQuestions`），均保留 V1.0 兼容构造器。

### 2.3 答案保存协议

- `StudentAnswerSaveRequest.AnswerItem` 扩展 `answer/answerText/answerJson/attachmentKeys`；顶层与条目均通过 `@JsonAnySetter` 拒绝未知字段（含 `score/gradingStatus/correctAnswer/gradedBy/isCorrect` 等）。
- 校验：`answers` 非空且 ≤100；`answer` ≤255；`answerText` ≤20000；`attachmentKeys` ≤10；同题重复 400；题目不属于快照 400。
- 旧三题型只接受 `answer`，其余新字段冲突时 400；`StudentAnswerGrader` 对多选重复选项返回 400。
- FILL：仅接受 `answerJson.blanks[]`，严格对象、仅 `no/value`、整数空号、范围 1..N、不重复、值必须字符串且 ≤200 字符；保存时按快照配置补齐完整空列表，全空视为清空；不 trim 原始值。
- SHORT：仅接受 `answerText`，Unicode strip 后落 `answer_text`，长度 ≤min(5000, maxWords 若 >0)，且满足 `minWords`；无自动判分。
- CODE：仅接受 `answerJson={"language":"..."}`（严格仅 language 字段）+ `answerText`；语言必须在配置 `languages`；文本 strip 后 1–20000 字符；只存文本不执行。
- MEDIA：仅接受 `answerText + attachmentKeys`；拒绝 `answer` 非空、`answerJson`；文字按 `textRequired` 与 `maxTextLength` 校验；无附件但只有文字 400；空附件+空文字清除作答；保存后 `answer_json={"attachmentKeys":[...]}`、`answer_text=trimmed|null`。
- 保存失败不修改已有答案与绑定（MEDIA 先完成全部校验与文件锁定预检，再执行释放与重建）。

### 2.4 FILL 自动判分（`FillAnswerGrader`）

- 仅使用快照冻结的 `FillAnswerConfig`，不读取当前题库；旧三题型不映射为 FILL。
- 顺序：Unicode NFKC → `whitespaceMode`（`TRIM_COLLAPSE`/`TRIM`/`EXACT`）→ 按空 `ignoreCase` 使用 `Locale.ROOT` 小写；多 `acceptAnswers` 任一匹配即正确。
- Unicode 空白使用 `Character.isWhitespace || Character.isSpaceChar`，覆盖 U+3000 全角空格与 NBSP。
- 计分：`ALL_OR_NOTHING` 全对得满分否则 0；`PER_BLANK` 为 `fullScore × 正确空数 ÷ 总空数`，HALF_UP 两位小数并封顶题目分值。
- `is_correct` 仅全对为 true；部分分场景 `is_correct=0`；未答/全空按 0 分处理且不计已答。
- 配置缺失/非法/负分抛 409 受控业务异常（`填空题配置异常，无法自动判分` / `填空题分值配置异常，无法自动判分`），不静默 0 分。

### 2.5 MEDIA 附件绑定与权限（`FileStorageService`）

- 新增能力：按答题记录列出/汇总已绑定附件、锁定本人 TEMP 文件、事务化 `syncAnswerAttachments`、`releaseAttachment`、`sumBoundBytesForExamRecordExcludingAnswer`。
- 校验：本人上传且 TEMP/可幂等沿用；kind ∈ `allowedKinds`；单文件 ≤ 配置 `maxFileSizeMb` 且 ≤ `FileKind` 全局上限（IMAGE 5MB / AUDIO 10MB / VIDEO 20MB / DOC 10MB）；本题合计 ≤60MB；同 `exam_record` 其他题+本题合计 ≤200MB；数量 ≤min(`maxCount`,3)；key 不重复；同请求跨题复用同一 key 拒绝。
- 替换策略：仅解绑**当前 answer_record** 不再使用的附件并回退 `TEMP`、清空 `bound_record_id/bound_question_id`，不删除物理文件、不影响其他题目。
- 修复 MyBatis-Plus `updateById` 忽略 null 导致绑定字段无法清空的问题：`FileObjectMapper.releaseBindingToTemp` 以显式 `@Update` 将 `status='TEMP', bound_record_id=NULL, bound_question_id=NULL`；`AnswerRecord.answerText/answerJson` 增加 `@TableField(updateStrategy = FieldStrategy.ALWAYS)` 确保仅附件无文字时旧文字被清空。
- 权限保持：学生本人可读自己的附件；其他学生 404；教师读学生附件仍为 404（授权策略留 A2-PRE-2）；绑定后学生删除返回 409。

### 2.6 学生结果安全与历史详情

- `result`/`history`：含人工题未发布时返回 200，但 `objectiveScore/totalScore/subjectiveScore/correctCount/wrongCount/unansweredCount` 全部为 `null`，仅保留状态、阅卷状态、发布状态、题目数与 `hasManualQuestions`。
- `review`：校验已提交、阅卷汇总完整且已发布，否则 409「成绩尚未开放」，不查询/返回答题详情。
- 已发布时按七题型装配 `StudentReviewQuestion`：FILL 提供 `blankResults`（逐空学生值/正确性/acceptedAnswers），MEDIA 提供安全附件视图与 `answerJson`，人工题提供 `gradingStatus/graderComment/gradedAt`；旧记录（无 `releaseStatus`、快照无人工题）按已发布兼容。

---

## 3. 修改文件清单

### 3.1 后端主代码（`easyexam-server/src/main/java/com/easyexam/`）

| 文件 | 变更 |
|---|---|
| `student/service/StudentExamService.java` | 重写核心状态机、七题型保存/判分/脱敏/附件同步；9 参构造注入 `FileStorageService`、`StudentQuestionConfigService`、`ObjectMapper`、`Clock` |
| `student/service/FillAnswerGrader.java` | 新增 FILL 判分器 |
| `student/service/StudentQuestionConfigService.java` | 新增配置解析/409 包装/安全白名单投影 |
| `student/service/StudentAnswerGrader.java` | 多选重复选项受控 400 |
| `student/dto/StudentAnswerSaveRequest.java` | 扩展五字段与未知字段拒绝 |
| `student/dto/StudentSavedAnswer.java` | 扩展回显字段与旧构造器 |
| `student/dto/StudentPaperQuestion.java` | 扩展安全配置/作答/附件/状态字段 |
| `student/dto/StudentAttachmentView.java` | 新增安全附件 DTO |
| `student/dto/StudentFillBlankResult.java` | 新增逐空结果 DTO |
| `student/dto/StudentResult.java` | 扩展阅卷/发布/主观分/人工题标记 |
| `student/dto/StudentExamSummary.java` | 扩展阅卷/发布状态 |
| `student/dto/StudentReviewDetail.java` | 扩展主观分/阅卷/发布状态 |
| `student/dto/StudentReviewQuestion.java` | 扩展七题型详情字段与 `blankResults` |
| `student/entity/AnswerRecord.java` | `answerText/answerJson` 始终更新（支持清空） |
| `file/mapper/AnswerAttachmentMapper.java` | 新增排除当前答题记录的已绑定字节汇总 |
| `file/mapper/FileObjectMapper.java` | 新增 `@Update releaseBindingToTemp` 显式清空绑定字段 |
| `file/service/FileStorageService.java` | 新增附件列表/汇总/锁定/同步/释放能力；`sync` 先全量校验再释放，避免部分解绑 |

### 3.2 测试（`easyexam-server/src/test/java/com/easyexam/`）

- 修改：`student/service/StudentExamTimeoutTest.java`、`student/service/StudentReviewServiceTest.java`（仅适配新增依赖构造器，旧断言保留未降）。
- 新增：`student/dto/StudentAnswerSaveRequestJsonTest.java`（5）、`student/dto/StudentV11DtoSecurityTest.java`（8）、`student/service/FillAnswerGraderTest.java`（19）、`student/service/StudentExamServiceV11Test.java`（27）、`file/service/FileStorageServiceAttachmentTest.java`（11），合计 70 项新测试。

### 3.3 脚本与证据

- `scripts/verify-v11-a2-pre-1.js`：隔离库真实 HTTP 验收脚本（T01–T12）。
- `docs/evidence/v11-a2-pre-1/http-results.json`：真实 HTTP 验收结果证据。
- 隔离种子脚本 `logs/a2pre1-seed.sql` 为运行期临时文件，位于被忽略的 `logs/`，不纳入 Git。

---

## 4. 关键取舍与风险提示

1. **含人工题开始即写 `PENDING_MANUAL/NOT_READY`**：任务书 4.1 明确要求开始考试时设置待阅卷状态；与 A0 文档中“进行中 `grading_status` 为 NULL”的描述不同，本阶段以任务书为准，且该状态仅表示整场待人工阅卷，不影响 `IN_PROGRESS` 作答。
2. **未发布成绩的响应形态**：任务书要求 `result`/`history` 不返回最终分数并使用受控状态响应；实现选择返回 200 + 分数字段 `null`（保留网页/小程序列表渲染所需状态与标题），`review` 明确 409「成绩尚未开放」。该差异已写入 API 合约。
3. **不新增迁移**：`exam_record.release_status` 的 DB 默认值仍为 `PUBLISHED`；所有新建路径都在应用层显式赋值，测试与真实 HTTP 已核实。若后续有绕过 `StudentExamService` 的新建路径，必须同样显式赋值。
4. **教师读取学生附件**：按任务书本阶段保持禁止（404），待 A2-PRE-2 人工阅卷阶段增加明确授权策略。
5. **人工题打分与发布闭环**：本阶段不实现，含人工题记录会保持 `PENDING_MANUAL/NOT_READY`，这是预期行为而非缺陷。