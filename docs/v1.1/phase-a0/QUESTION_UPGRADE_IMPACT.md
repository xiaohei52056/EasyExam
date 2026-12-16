# 考易通 EasyExam V1.1 题型升级影响分析（QUESTION_UPGRADE_IMPACT）

- 适用阶段：V1.1 Phase A0（影响评估与兼容策略）；A1~A4 分阶段实施
- 评估基线：`main@d03be8f`（V1.0 Day 3-F）
- 说明：本文件列出的“需修改文件”是设计评估结论，A0 未改动任何业务代码；实际改动以 A1~A4 各自验收为准

---

## 0. 影响总览

| # | 影响面 | 影响等级 | 是否改变 V1.0 行为 | 主要阶段 |
|---|---|---|---|---|
| 1 | 题目数据结构与题库 CRUD | 高 | 否（增量字段 + 新题型） | A1 |
| 2 | 试卷与快照 | 高 | 否（快照增字段，旧快照兼容） | A1/A2 |
| 3 | 学生答案存储 | 高 | 否（旧 3 题型仍用 `answer` 列） | A1/A2 |
| 4 | 自动保存与恢复答题 | 中 | 否 | A2 |
| 5 | 提交与重复提交 | 中 | 纯客观卷不变；含人工题分流 | A2/A3 |
| 6 | 自动阅卷 | 中 | 旧 3 题型规则不变；新增 FILL | A2 |
| 7 | 人工阅卷 | 高 | 新增能力 | A3 |
| 8 | 混合阅卷状态 | 高 | 新增状态字段，兼容默认值 | A3 |
| 9 | 成绩发布 | 高 | 纯客观卷保持“交卷即出分”；含人工题需发布 | A3 |
| 10 | 成绩统计与 CSV 导出 | 中 | 纯客观卷完全不变；含人工题扩展列/口径 | A3 |
| 11 | 学生历史成绩与答题详情 | 中 | 纯客观卷不变；未发布记录脱敏/409 | A3 |
| 12 | 文件存储与附件权限 | 高 | 新增能力 | A1/A2 |
| 13 | 微信小程序兼容性 | 中 | 新增子页与组件；旧页面业务保留 | A2 |
| 14 | 现有回归测试 | 高 | 目标是全部保持通过（必要时兼容重载） | A1~A4 |

---

## 1. 题目数据结构

### 现状
- `question` 表：`type VARCHAR(20)`、`content TEXT`、`options JSON`、`answer VARCHAR(255) NOT NULL`、`analysis TEXT`、`difficulty`、`default_score`、`creator_id`、`status`、`deleted`。
- 代码硬编码 3 种题型：`QuestionService`、`QuestionAnswerNormalizer`、`QuestionRequest`（`answer @NotBlank @Size(max=255)`）、`QuestionView`、前端 `QuestionView.vue` 动态表单。
- `answer_config` 与 `grading_mode` 不存在；`Question` 实体/Mapper 未映射新字段。

### 需要的变化
- 迁移新增 `question.grading_mode VARCHAR(20) NOT NULL DEFAULT 'AUTO'`、`question.answer_config JSON NULL`（纯增量）。
- 新增题型枚举/常量：`SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE`；`gradingMode` 由类型推导并校验一致。
- `QuestionRequest`：`answer` 从 Bean Validation 必填改为 Service 按题型校验；新增可空 `gradingMode` 与 `answerConfig`（按题型校验，见 `QUESTION_TYPE_SPEC.md`）。
- `QuestionView`：新增 `gradingMode`、`answerConfig`；`answer` 返回兼容摘要。
- `QuestionService`：`list` 的 `type` 参数放开到 7 种；保存/更新按题型规范化与校验；生成 `answer` 兼容摘要；删除/引用校验不变；逻辑删除不变。
- `Question` 实体与 Mapper：增加 `gradingMode`、`answerConfig` 字段映射（JSON 列以 String 或 JacksonTypeHandler 读写；保持与 `paper_snapshot` 一致的 JSON 处理方式）。
- 前端 `QuestionView.vue`：题型下拉 7 项、动态表单（选项/空位/长文本配置/附件限制/语言配置）、表格题型列与筛选、编辑回填。`api/questions.js` 无需改路径，只传新字段。

### 兼容策略
- 旧行：`grading_mode` 默认 `AUTO`、`answer_config` 为 NULL；旧 3 题型校验逻辑原样保留（`QuestionAnswerNormalizer` 既有 4 个测试继续通过）。
- 旧客户端不传 `gradingMode/answerConfig` 时，服务端按旧 3 题型处理；新题型缺少必要配置返回 400。

### 回归风险
- `QuestionRequest` 去掉 `@NotBlank answer` 后，如果 Service 未对旧 3 题型补校验，会出现“空答案可保存”的安全回退 → 在 Service 层强制校验并新增测试。
- 前端题型切换未清空旧配置可能导致提交非法 `answerConfig` → 抽屉内切换题型时重置配置并做前端校验。

---

## 2. 试卷与快照

### 现状
- `paper`、`paper_question` 只记录题目 ID、分值、顺序；`PaperService` 校验题目归属与重复，重算总分/题数；DRAFT 才可改删。
- `ExamService.buildSnapshot()` 生成 `List<PaperSnapshotItem>`，字段：`questionId,type,content,options,answer,analysis,difficulty,score,sortOrder`，序列化存入 `exam.paper_snapshot`；开始考试时复制到 `exam_record.paper_snapshot`。
- `PaperQuestionView` 返回题目信息（教师视角）；`PaperService` 题型校验通过 `QuestionService`/题型常量。

### 需要的变化
- `PaperSnapshotItem` 新增 `gradingMode`（String）与 `answerConfig`（JSON 对象/null）；`ExamService.buildSnapshot()` 从题目读取并写入；`ExamService.publish()` 统计人工题数量与人工总分，写入 `exam.manual_question_count`、`exam.manual_total_score`（迁移新增字段，默认 0）。
- `ExamView` 增加 `manualQuestionCount`、`manualTotalScore`，供考试列表/详情展示；`PaperView` 增加同口径统计（可由题目列表聚合，后端返回或前端计算，以接口返回为准）。
- `PaperService` 校验允许 7 种题型；保存/详情返回 `gradingMode/answerConfig`（教师可见）；发布后锁定规则不变。
- 前端 `PaperView.vue`：选题列表展示题型/人工题标记，汇总人工题数量和总分；A4 增加只读预览。

### 兼容策略
- **旧快照**（`exam`、`exam_record` 中已存在的 JSON）没有新字段：Jackson 反序列化为 null；Service 通过 `resolveGradingMode(item)`：`gradingMode != null ? gradingMode : (type in {SINGLE,MULTIPLE,JUDGE} ? AUTO : MANUAL)`，`answerConfig` 为 null 时旧 3 题型判分不受影响。
- **测试兼容**：`PaperSnapshotItem` 新增 11 参规范构造器时，同时保留旧 9 参重载构造器（默认 `gradingMode=null`、`answerConfig=null`），使 `GradeStatisticsCalculatorTest`、`StudentExamTimeoutTest`、`StudentReviewServiceTest` 等现有 `new PaperSnapshotItem(...)` 不改即可编译。
- 数据库 `paper_snapshot` 为 JSON 列，无需 ALTER；`exam` 两个新字段默认 0，旧考试无需回填真实人工题数（旧题均为 AUTO，0 正确）。

### 回归风险
- 任何直接按 `PaperSnapshotItem` 字段顺序/构造参数写死的代码或测试（见上）；快照序列化新增字段可能改变 JSON 字符串长度，但无接口直接暴露快照原文。
- `ExamService` 发布统计人工题时若把已逻辑删除题目算入/漏算：快照构建基于 `paper_question` 关联的题目，沿用现有查询逻辑并在构建快照时同步累加。

---

## 3. 学生答案存储

### 现状
- `answer_record`：`(exam_record_id, question_id)` 唯一；`answer VARCHAR(255) NOT NULL DEFAULT ''`、`is_correct`、`score`、`question_score`、`question_type`。
- 长文本、代码、多空、附件均无存储位置；V1.0 空答案会删除 `answer_record` 行。

### 需要的变化（A1 迁移 + A2 使用）
- `answer_record` 新增：`answer_text MEDIUMTEXT NULL`、`answer_json JSON NULL`、`grading_status VARCHAR(20) NOT NULL DEFAULT 'AUTO_GRADED'`、`graded_by BIGINT NULL`、`graded_at DATETIME NULL`、`grader_comment VARCHAR(1000) NULL`。
- 新增 `file_object`、`answer_attachment` 两张表（见 `MULTIMEDIA_AND_CODE_FEASIBILITY.md` 3.3）。
- 实体 `AnswerRecord` 增加对应字段；`StudentExamService` 读写按题型映射（见 `QUESTION_TYPE_SPEC.md` 3.3）。
- 空答案策略：旧 3 题型保持删除行；新 4 题型保留行并清空内容（`answer_text=NULL`、`answer_json=NULL`、解除附件绑定、重置 `grading_status`）。

### 兼容策略
- 旧数据默认 `AUTO_GRADED`、其他新列 NULL；旧 3 题型不读写新列；`answer` 列语义不变。
- 迁移只 `ADD COLUMN`，不修改/缩短任何既有列；`VARCHAR(255)` 不改类型。

### 回归风险
- 恢复答题接口需要为 7 种题型拼装 `StudentPaperQuestion`；旧 3 题型 `selectedAnswer/answered` 语义必须完全保持不变，小程序旧题渲染分支不变。
- 大文本保存性能与请求体大小：单次最多 100 题，`SHORT` ≤5000 字、`CODE` ≤20000 字；需设置合理的请求体上限与校验，避免一次提交超大 payload（可在 DTO 校验中限制总字符数或依靠单题上限）。

---

## 4. 自动保存与恢复答题

### 现状
- 小程序 `answer.js`：400ms 防抖合并 `pendingSaves`，`PUT .../answers` 批量保存，失败回填重试 3 次（1.5s），`onHide` 冲刷，交卷前最多 3 轮冲刷；倒计时基于服务端 `remainingSeconds` 本地递减；答题卡弹层；仅 3 题型 UI。
- 服务端 `saveAnswers`：校验归属、状态、deadline，逐题规范化并 upsert/删除，返回 `answeredCount/unansweredCount/answers/serverTime`。

### 需要的变化
- 服务端：
  - `StudentAnswerSaveRequest.AnswerItem` 新增 `answerText`、`answerJson`、`attachmentKeys`；
  - `StudentExamService.saveAnswers` 按快照题型分派校验与持久化；附件绑定校验（归属、TEMP、类型、数量、大小、未绑定其他记录）；
  - `StudentAnswerSaveResult` / `StudentSavedAnswer` 扩展返回新题型字段；
  - 恢复接口 `getPaper` 组装 `answerText/answerJson/attachments/gradingMode`。
- 小程序：
  - `answer.js` 增加 FILL/SHORT 内联作答与保存 payload 构造；MEDIA/CODE 只展示摘要并跳转子页；
  - 子页返回 `onShow` 局部刷新该题；
  - 交卷前检查未上传/保存失败状态；答题卡记录题型/未答状态。
  - `utils/api.js` 的 `saveAnswers` 无需改路径，payload 结构扩展。

### 兼容策略
- 服务端对旧 3 题型请求（只有 `questionId + answer`）完全沿用旧逻辑。
- 小程序旧 3 题型分支代码保留，仅新增 `wx:if` 分支；`selectedAnswer` 字段继续用于旧题型。

### 回归风险
- 自动保存 payload 变大后，400ms 防抖期间的旧请求覆盖新状态：沿用现有 `saving` 互斥与 `pendingSaves` 合并策略，子页保存要等主页面保存队列空闲或由服务端按字段合并（同一 `questionId` 后写覆盖前写）。
- 附件上传异步完成后保存：若此时已超时，服务端返回 409，子页需跳转成绩页/触发交卷，不能静默丢文件。

---

## 5. 提交与重复提交

### 现状
- `submit`：`SELECT ... FOR UPDATE` 锁记录 → 已提交直接返回已有结果（幂等）→ 超时判定 → 逐题 `StudentAnswerGrader` 自动判分 → 更新 `answer_record` 与 `exam_record` 汇总 → `submit_time` 截断到秒。
- 手动交卷状态 `SUBMITTED`，超时 `TIMEOUT_SUBMITTED`；响应含总分/对错统计。

### 需要的变化
- 交卷判分分流：AUTO 题自动判分；MANUAL 题有作答→`PENDING_MANUAL`，未作答→`GRADED_MANUAL`（0 分，系统评语，`graded_by=NULL`）。
- 汇总新口径：`objective_score`、`subjective_score`、`total_score`、`correct_count`、`wrong_count`、`unanswered_count`（见 `MIXED_GRADING_DESIGN.md` 3.1）。
- 状态写入：无人工题→`AUTO_COMPLETED + PUBLISHED`；含人工题→`PENDING_MANUAL/GRADING/COMPLETED` 与 `NOT_READY/READY`；写 `released_at=submitTime`（仅自动发布时）。
- 响应新增 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`；未发布时按掩码规则隐藏分数与统计（同 result）。首次提交与重复提交返回一致。

### 兼容策略
- 旧考试（快照无人工题）提交路径与 V1.0 完全一致，仅多写新状态字段（默认值兼容）。
- 重复提交幂等逻辑不变，仍不重算、不改 `submit_time`。

### 回归风险
- 幂等测试（Day 3-F 98 项含并发/超时重复提交）依赖响应字段；新增字段为增量，不改旧字段名与值。纯客观卷重复提交仍必须返回同一秒级 `submitTime` 与同一成绩。
- 超时自动交卷发生在 `saveAnswers`/`getResult` 中：需保证同样写全 `grading_status/release_status`，不能只在新 `submit` 方法写。

---

## 6. 自动阅卷

### 现状
- `StudentAnswerGrader`：SINGLE/MULTIPLE/JUDGE 三分支；空答案为错；`StudentAnswerGraderTest` 6 个用例。
- 自动判分只在提交事务内调用（含超时自动交卷）。

### 需要的变化
- `StudentAnswerGrader` 按 `gradingMode` 分流：AUTO 题型扩展 FILL（解析 `answerJson.blanks` + 题目 `answerConfig.blanks` 规范化匹配；`ALL_OR_NOTHING` / `PER_BLANK` 计分）；MANUAL 题型不在此处判分（由提交服务写入待阅卷/自动 0）。
- 抽取/新增 `FillAnswerNormalizer`（NFKC、trim、空白折叠、可选忽略大小写）与 `FillGrader`，便于单测。
- `StudentAnswerGraderTest` 原 6 个用例保持通过；新增 FILL 用例（全对/全错/部分分/空答/全角字符/大小写/多可接受答案）。

### 兼容策略
- 旧 3 题型判分函数签名与返回值不变；`is_correct` 口径不变（完全正确才 1）。
- `paper_snapshot` 缺失 `gradingMode` 时按题型推导。

### 回归风险
- `BigDecimal` 舍入与比较：统一 `scale=2 HALF_UP`；`PER_BLANK` 分数封顶题目分值，防止舍入超出。
- FILL `PER_BLANK` 部分得分时 `is_correct=0`、`score>0`；统计中正确率按满分计（文档已明确，需测试固化）。

---

## 7. 人工阅卷

### 现状
- 无任何人工阅卷表、状态、接口或页面；`StudentReviewDetail.reviewStatus` 固定 `COMPLETED`；`GradeService.detail` 以 `status != IN_PROGRESS` 判断已阅卷。

### 需要的变化
- 新增 `ManualGradingService` / Controller（或并入 `GradeController`）：
  - `GET /api/grading/exams` 列表统计；
  - `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade` 打分；
  - `POST /api/exams/{examId}/records/{recordId}/release`、`POST /api/exams/{examId}/release-results`；
  - 扩展 `GET /api/exams/{examId}/records` 筛选与 `GET .../records/{recordId}` 详情字段。
- 新增 VO/DTO：`GradingExamSummary`、`GradeRequest`（score, comment）；扩展 `ExamRecordView/Detail/Question`。
- 前端新增 `GradingCenterView.vue` 与 `api/grading.js`；`ExamDetailView.vue` 接入批量发布。
- `answer_record.graded_by/graded_at/grader_comment/grading_status` 与 `exam_record.grading_status/release_status` 落库。

### 兼容策略
- 教师权限校验沿用 `exam.publisher_id == 当前教师`；非本人 404。
- 旧记录无人工题，不进入阅卷中心列表（`manualQuestionCount=0` 且无 `PENDING_MANUAL/GRADING` 记录），教师端看到的行为与 V1.0 一致。

### 回归风险
- `GradeService.detail` 对 `IN_PROGRESS` 记录返回 `isCorrect/score=null` 的规则必须保留；已交卷未发布记录教师端可见真实分数，学生端不可见，需要严格区分 DTO。
- 事务边界：单题打分与记录汇总必须同一事务 + 行锁；批量发布需明确跳过未完成记录并幂等。

---

## 8. 混合阅卷状态

### 现状
- 只有 `exam_record.status`（IN_PROGRESS/SUBMITTED/TIMEOUT_SUBMITTED）；`answer_record.is_correct/score` 无“是否已阅”概念；`reviewStatus` 是 DTO 派生值。

### 需要的变化
- `exam_record.grading_status`（`AUTO_COMPLETED/PENDING_MANUAL/GRADING/COMPLETED`，IN_PROGRESS 时 NULL）、`release_status`（`NOT_READY/READY/PUBLISHED`）、`released_at/released_by`、`subjective_score`。
- `answer_record.grading_status`（`AUTO_GRADED/PENDING_MANUAL/GRADED_MANUAL`）、`graded_by/graded_at/grader_comment`。
- 迁移回填（只做一次、可重复执行安全）：已交卷/超时交卷记录→`grading_status='AUTO_COMPLETED'`、`release_status='PUBLISHED'`、`subjective_score=0`、`released_at=submit_time`；进行中记录→`grading_status=NULL`、`release_status='NOT_READY'`；全部既有 `answer_record`→`grading_status='AUTO_GRADED'`。

### 兼容策略
- Service 层将 `releaseStatus == null` 视为 `PUBLISHED`、`gradingStatus == null` 且已交卷且汇总字段完整视为 `AUTO_COMPLETED`，保证历史测试夹具（只设置旧字段）继续通过。
- 新记录一律显式写状态；不在业务代码依赖数据库默认值做分支判断。

### 回归风险
- 旧测试/旧脚本直接插入 `exam_record`（如 Day3 验收脚本的测试夹具）可能不带新列 → 数据库默认值必须保证“像 V1.0 一样可读”：`release_status` 默认 `PUBLISHED`、`subjective_score` 默认 0、`grading_status` 默认 NULL 且兼容规则兜底。若夹具插入的是已交卷记录，Service 兼容规则按 `AUTO_COMPLETED + PUBLISHED` 处理。
- `StudentReviewServiceTest.submittedButNotReviewedRecordIsRejected` 通过“汇总字段为 null”模拟未阅卷，必须在新增状态判断后仍返回 409（保留原有非空校验作为附加条件）。

---

## 9. 成绩发布

### 现状
- 学生交卷后可立即查成绩与 review；没有发布动作。

### 需要的变化
- `release_status` 三态；单份发布、批量发布接口；教师端阅卷中心/考试详情发布入口；学生 result/history/review 按发布状态门控。
- 纯客观卷自动发布（`PUBLISHED`），不增加教师操作；含人工题需教师发布。
- 发布幂等；发布后禁止改分。

### 兼容策略
- 旧记录全部 `PUBLISHED`；旧学生端流程（交卷→成绩页→review）完全不变。
- `StudentResult` 未发布时字段置 null 而非 409（已交卷学生可以查看“待阅卷/待发布”状态）；review 仍用 409（与 V1.0 “成绩尚未开放”语义一致）。

### 回归风险
- API 契约与旧前端：`result` 响应新增字段为增量；旧前端字段读取保持；小程序 `result.js` 需要处理 `totalScore` 为 null（A3 同步改）。
- 批量发布接口若在一个事务内处理多份记录，需保证部分失败回滚或逐条事务策略明确（设计为单事务，失败整体回滚并返回明确错误）。

---

## 10. 成绩统计和 CSV 导出

### 现状
- `GradeStatisticsCalculator`：分母为已交卷（SUBMITTED/TIMEOUT_SUBMITTED）记录；5 段分布、均分、及格/优秀率；单题正确率跳过未作答与进行中记录；`null` 分数不计入分母。
- `GradeService.statistics` 将考试快照与全部记录传入计算器。
- `GradeCsvWriter` 固定 10 列表头；`GradeCsvExportService` 导出当前筛选全部记录；已有 505 条分批与公式注入回归证据。

### 需要的变化
- 统计：
  - 传入计算器前按 `releaseStatus` 区分：仅 `PUBLISHED` 的已交卷记录参与分数指标；新增 `publishedCount/pendingGradingCount/readyToReleaseCount/manualQuestionCount`；
  - 单题统计只统计已发布记录；`questions[].type` 支持 7 种；`correctCount` 按 `is_correct=1`。
- CSV：
  - 纯客观考试（`manual_question_count == 0`）走原逻辑与 10 列表头，输出不变；
  - 含人工题考试使用 14 列表头（追加 客观题得分、主观题得分、阅卷状态、成绩发布状态），未发布记录学生成绩/正确/错误/未答留空；公式注入防护覆盖新增文本列。
- 前端 `GradeStatisticsPanel.vue`、`GradesView.vue`、`ExamView.vue` 适配新字段与 7 题型图例，并显示“仅统计已发布”提示。

### 兼容策略
- `GradeStatisticsCalculatorTest` 5 个用例的输入等价于“全部已发布”，期望结果不变；只需让未传 `releaseStatus` 的记录按兼容默认 `PUBLISHED` 处理。
- `GradeCsvWriterTest` 5 个用例不动，新表头用新方法/新常量，不改旧 `HEADER`。

### 回归风险
- 统计口径变化若直接改 `submittedCount` 分母，会破坏 Day3-B 的 57 项既有断言 → 保持旧字段定义不变，只新增字段并让分数指标默认基于已发布集合（全发布时两者一致）。
- CSV 列数变化仅发生在含人工题考试；纯客观卷 Day3-C 的 43+21 项断言不受影响；新增列需要新增测试覆盖。

---

## 11. 学生历史成绩与答题详情

### 现状
- `StudentResult` 仅汇总分数；`history` 返回已交卷记录分页；`review` 需 `status` 已交卷 + 汇总字段非空；`StudentReviewQuestion` 按选项渲染；`reviewStatus` 固定 `COMPLETED`。
- 学生 DTO 安全测试 3 项：试卷/结果/review 的字段暴露边界。

### 需要的变化
- `StudentResult`：新增 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`，未发布时分数与统计置 null；`history` 行同样带状态并掩码。
- `review` 门控增加 `releaseStatus == PUBLISHED`（兼容 null 视为 PUBLISHED）与 `gradingStatus in (AUTO_COMPLETED, COMPLETED)`；成功响应扩展逐题字段（`answerText/answerJson/attachments`、FILL 的 `blankResults`、`graderComment/gradedAt` 等），`reviewStatus` 仍返回 `COMPLETED`。
- `StudentReviewDetail`/`StudentReviewQuestion` 扩展；`StudentDtoSecurityTest` 增加新字段断言（试卷/结果不得含答案、参考答案、评分要点、他人附件等）。
- 小程序 `result.js`、`history.js`、`review.js` 适配三态与 7 题型渲染。

### 兼容策略
- 旧记录 `PUBLISHED`、旧 3 题型 review 响应字段不变；新增字段为增量。
- 旧学生 DTO 不含 `answerConfig`；新增 DTO 也不得含 `answerConfig` 中的 `referenceAnswer/rubric` 直到 review 成功。

### 回归风险
- `StudentReviewServiceTest` 5 个用例（尤其“已交卷但未阅卷拒绝”）必须继续通过；`StudentDtoSecurityTest` 的反射字段检查需更新为新 DTO 字段集合并保持“无答案字段”断言。
- review 成功响应新增 `attachments` 附件键，下载仍需二次鉴权，防止 JSON 泄露不等于文件可下载。

---

## 12. 文件存储和附件权限

### 现状
- 无上传/下载能力；`.gitignore` 已忽略 `uploads/`；无 `MultipartFile` 相关配置。

### 需要的变化
- `application.yml`：新增 `spring.servlet.multipart.max-file-size/max-request-size` 与 `easyexam.storage.root`；不新增第三方依赖。
- 新增 `file` 模块：`FileController`（`POST /api/files`、`GET /api/files/{fileKey}`、`DELETE /api/files/{fileKey}`）、`FileStorageService`（校验/落盘/读取/删除/清理）、`FileObject`/`AnswerAttachment` 实体与 Mapper、DTO。
- `SecurityConfig`：`/api/files/**` 要求已登录（方法内区分 STUDENT/TEACHER 权限与归属；或在 matcher 中放行登录用户，Controller 校验角色）。
- 清理任务：`@Scheduled` 清理 24h 未绑定 TEMP 文件（A2 启用）。
- A2 `saveAnswers` 绑定/解绑附件；A3 教师阅卷与 review 返回附件元数据。

### 兼容策略
- 纯新增模块，不影响 V1.0 接口；`uploads/` 已在 `.gitignore`，无需改忽略规则。
- 不改变数据库既有表的删除策略。

### 回归风险
- 路径安全：禁止使用原始文件名拼接路径；下载响应头防止 CRLF 注入；文件类型校验不信任扩展名。
- 磁盘空间：单题 ≤60MB、单记录 ≤200MB 配额；清理任务失败不阻塞业务，但要记录日志并可在下次调度重试。
- 备份：本地演示需连同 `uploads/` 一起备份；文档需说明。

---

## 13. 微信小程序兼容性

### 现状
- 8 个页面，无 tabBar；`utils/request.js` 封装 `wx.request`；`app.json` 无新页面；无上传/下载工具；`wx.chooseMedia`/`wx.uploadFile`/`wx.downloadFile` 未使用。
- 静态检查脚本 `scripts/check-miniprogram.js` 校验 JS 语法、JSON、WXML 标签闭合与页面四件套齐全。

### 需要的变化
- `app.json` 新增页面：`pages/home/home`、`pages/media-answer/media-answer`、`pages/code-answer/code-answer`（B1 再加 `pages/wrong-book/wrong-book`）；登录成功跳转首页。
- `utils/upload.js`（或并入 `api.js`）：`uploadFile(filePath, kind)` 封装 `wx.uploadFile`（带 Token、解析 JSON、401 处理、错误映射）；`downloadFile(fileKey)` 封装 `wx.downloadFile`（带 Token）返回临时路径。
- `utils/api.js` 新增 `overview`、文件上传/删除等；`saveAnswers` 支持新 payload。
- 页面改造/新增：见 `PAGE_REDESIGN_SPEC.md` 第 3 节。
- 兼容性风险点：自定义 Header 下载、原生 textarea 层级、大视频上传、`wx.openDocument` 支持类型——A2 必须在开发者工具与真机（或至少开发者工具 + 明确记录真机未测项）验证。

### 兼容策略
- 保留旧页面路径 `pages/hall/hall`、`pages/result/result`、`pages/history/history` 等，避免深链失效；仅新增首页与子页。
- `scripts/check-miniprogram.js` 需继续 PASS（新增页面四件套齐全、入口页仍为 `pages/login/login` 或按设计更新检查规则——保持入口登录页不变）。

### 回归风险
- WXML 不支持复杂表达式/函数调用：题型判断与文案拼接放到 JS 的 `decorate` 函数中（沿用现有 `review.js` 做法）。
- 小程序包体积：新增页面与工具无第三方库，预计增量很小；不引入图标字体库，图标用文字/内置符号。

---

## 14. 现有 Day1~Day3 回归测试

### 14.1 本轮实测基线（2026-12-16）

- 后端单元测试：**44/44 PASS**（10 个测试类，`mvn test` 退出码 0）。
- Vue 生产构建：**PASS**（Vite 8.4.2，`npm run build` 退出码 0，存在 1.665MB 单 chunk 警告）。
- 小程序静态检查：**PASS**（JS 13 / JSON 12 / WXML 8 / WXSS 9）。
- 历史验收（来自既有文档，本次未重跑外部脚本）：Day 2 核心回归 30/30、Day 3-A 46/46、Day 3-B 57/57、Day 3-C 43/43 + 页面下载 21/21、Day 3-D 98/98、Day 3-F 幂等/CSV/安全补测通过、演示版 mock 自测 40/40（独立演示工程，不在本仓库）。

### 14.2 受影响测试与应对

| 测试/脚本 | 影响点 | 应对 |
|---|---|---|
| `QuestionAnswerNormalizerTest`(4) | 题型白名单扩大、`answer` 校验迁移到 Service | 原 4 项不改；新增 FILL/新题型校验测试 |
| `StudentAnswerGraderTest`(6) | 判分器增加 FILL 分支、MANUAL 分流 | 原 6 项不改；新增 FILL/人工分流测试 |
| `StudentDtoSecurityTest`(3) | DTO 构造器新增字段；新增安全检查字段 | DTO 增加重载构造器或更新测试构造；追加“无答案/无评分要点”断言 |
| `StudentExamTimeoutTest`(7) | 提交/超时写入新状态字段；`PaperSnapshotItem` 构造 | 保留旧构造重载；断言旧字段结果不变，新增状态断言 |
| `StudentReviewServiceTest`(5) | review 门控增加发布状态 | 兼容默认（null→PUBLISHED）；保留原 5 项通过 |
| `GradeStatisticsCalculatorTest`(5) | 统计口径增加已发布过滤 | 旧测试输入无状态字段→按 PUBLISHED 处理；结果不变 |
| `GradeCsvWriterTest`(5) | 新表头 | 旧常量与旧方法不动；新增 14 列测试 |
| Day1~Day3 验收脚本（`scripts/verify-*.ps1/js`） | 响应 JSON 新增字段、`exam_record` 新列、CSV 纯客观卷不变 | 纯客观卷接口/CSV 全部保持兼容；A1~A4 每阶段重跑相关脚本；若脚本采用严格字段集合断言，仅做“增量字段白名单”兼容更新并记录 |
| 小程序 `check-miniprogram.js` | 新页面、入口页、四件套 | A2 起持续运行；新增页面需补齐四件套 |

### 14.3 不允许的“修复”

- 不允许为了让新代码通过而删除/跳过既有测试或放宽旧断言（如“多选改部分分”会改变 V1.0 计分规则，禁止）。
- 不允许修改 V1.0 迁移脚本 `01~04`；新增迁移独立编号 `05_*`。
- 不允许关闭 Spring Security 校验或把学生答案字段直接塞进旧 DTO。

---

## 15. 数据库迁移与回滚策略（A1 执行）

### 15.1 迁移脚本 `database/05_v11_question_types_and_grading.sql`（纯增量）

1. `ALTER TABLE question ADD COLUMN grading_mode VARCHAR(20) NOT NULL DEFAULT 'AUTO'`, `ADD COLUMN answer_config JSON NULL`（若列已存在则跳过，保持幂等，沿用既有迁移脚本写法）。
2. `ALTER TABLE exam ADD COLUMN manual_question_count INT NOT NULL DEFAULT 0`, `ADD COLUMN manual_total_score DECIMAL(6,2) NOT NULL DEFAULT 0.00`。
3. `ALTER TABLE exam_record ADD COLUMN subjective_score DECIMAL(6,2) NOT NULL DEFAULT 0.00`, `grading_status VARCHAR(20) NULL`, `release_status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED'`, `released_at DATETIME NULL`, `released_by BIGINT NULL`；新增索引 `idx_exam_record_grading(exam_id, grading_status)`、`idx_exam_record_release(exam_id, release_status)`。
4. `ALTER TABLE answer_record ADD COLUMN answer_text MEDIUMTEXT NULL`, `answer_json JSON NULL`, `grading_status VARCHAR(20) NOT NULL DEFAULT 'AUTO_GRADED'`, `graded_by BIGINT NULL`, `graded_at DATETIME NULL`, `grader_comment VARCHAR(1000) NULL`；索引 `idx_answer_record_grading(exam_record_id, grading_status)`。
5. `CREATE TABLE IF NOT EXISTS file_object (...)`、`answer_attachment (...)`（字段与索引见 `MULTIMEDIA_AND_CODE_FEASIBILITY.md` 3.3）。
6. 回填：
   - `UPDATE exam_record SET grading_status='AUTO_COMPLETED', subjective_score=0, release_status='PUBLISHED', released_at=submit_time WHERE status IN ('SUBMITTED','TIMEOUT_SUBMITTED') AND release_status='PUBLISHED' AND grading_status IS NULL;`（仅回填首次迁移的旧记录，使用 `grading_status IS NULL` 条件保证可重复执行不覆盖新数据）
   - `UPDATE exam_record SET release_status='NOT_READY' WHERE status='IN_PROGRESS' AND release_status='PUBLISHED';`
   - `UPDATE answer_record SET grading_status='AUTO_GRADED' WHERE grading_status IS NULL OR grading_status='';`（默认值下为空操作，作兜底）
7. 不修改 `01~04` 脚本；不删除任何数据；不改列类型/长度。

### 15.2 回滚脚本 `database/05_v11_rollback.sql`（仅应急手工执行）

- 新表 `answer_attachment`、`file_object` 可 `DROP TABLE`（确认无业务数据依赖后）；
- 新增列可 `DROP COLUMN`；
- 回滚前必须先备份数据库；A1 执行迁移前用 `mysqldump` 备份 `easyexam` 并记录基线行数（sys_user=3、subject=4、question=10、paper=4、paper_question=9、exam=44、exam_record=48、answer_record=220、announcement=1）。
- 一旦已有 V1.1 人工阅卷/附件数据，禁止直接执行回滚脚本，需先导出新数据。

### 15.3 执行前检查清单（A1）

1. 确认 MySQL 服务在线、记录基线行数；
2. 备份 SQL 文件保存到仓库外（含时间戳）；
3. 在开发库执行 05 迁移，重复执行一次验证幂等；
4. 验证旧数据默认值：随机查询 1 条 SUBMITTED、1 条 IN_PROGRESS 记录状态符合 2.2 表；
5. 执行 `mvn test` 44/44 通过后再开始 A1 编码。

---

## 16. 风险清单（按优先级）

| 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|
| 改动破坏 V1.0 纯客观卷链路 | 中 | 高 | 增量字段 + 兼容默认值；每阶段重跑 44 单测与相关 Day 验收脚本 |
| 旧测试因 DTO/构造器签名变化编译失败 | 高 | 中 | 保留旧构造重载 / 更新测试构造参数并逐项核对 |
| `answer_record.answer` 255 字符被误用于长文本 | 中 | 高 | 新题型强制走 `answer_text/answer_json`；代码评审检查写入点 |
| 未发布成绩泄露给学生 | 低 | 高 | 学生 DTO 显式置 null；Security DTO 测试断言；review 409 门控 |
| 附件越权/路径穿越 | 中 | 高 | 随机 fileKey + UUID 存储名 + 控制器鉴权 + 无静态目录映射 |
| 小程序上传/预览不兼容 | 中 | 中 | A2 以开发者工具 + 真机验证；限制大小；失败重试；必要时缩小视频上限 |
| 统计口径变化导致既有测试失败 | 中 | 中 | 旧字段语义不变、新字段增量；旧测试按全部已发布处理 |
| 迁移脚本重复执行报错 | 低 | 中 | 幂等写法（information_schema 判断）；执行两次验证 |
| 本地 20MB 上传慢/超时 | 中 | 中 | 限制 20MB/60s、前端压缩、超时提示可重试；必要时降到 10MB |
| 教师端页面工作量膨胀 | 中 | 中 | A1~A4 分阶段；班级/学生管理与错题本明确放 B1，不阻塞 V1.1 验收 |

---

## 17. 结论

1. V1.1 的题型升级是**全链路改动但可增量实施**：数据库只增列/增表，旧 3 题型与纯客观考试的所有既有行为保持不变。
2. 最关键的三个兼容支点是：**`question.answer` 与 `question.answer_config` 的职责分离**、**`PaperSnapshotItem` 的旧构造器/旧快照默认值兼容**、**`exam_record.release_status` 旧记录默认 `PUBLISHED`**。
3. 最大新增复杂度在人工阅卷与成绩发布门控，其次是多媒体附件的上传/权限/小程序兼容；编程题只做文本提交与人工阅卷，不引入执行沙箱。
4. A1 先落数据库迁移、7 题型题库与后端校验、快照字段、文件上传基础与题库页面，并确保 44 个既有单测与构建继续通过，再进入 A2 的学生作答链路改造。