# 考易通 EasyExam V1.1 A2-0 七题型与混合阅卷审计

> 审计范围：`easyexam-server` 的 `question/domain`、`question/dto`、`question/service`、`paper`、`exam`、`student`、`grade` 模块；`database/05_v11_question_types_and_grading.sql`、`06_v11_file_storage.sql`；V1.1 A0/A1 设计文档与验收记录；开发库只读查询。
> 审计时间：2026-12-16。
> 核心原则：**以当前代码和真实数据库为准，A0 设计不等于已实现，A1 教师配置完成不等于学生端可作答/可判分。**
> 状态标记：`已实现`＝有真实代码并可通过既有测试/源码路径验证；`未实现`＝代码不存在或显式拦截；`不适用`＝设计上不由该环节处理。

---

## 1. 七题型领域与配置现状（A1-1 / A1-3 已实现边界）

| 题型编码 | 中文 | 阅卷模式 | 教师配置 | 试卷/考试快照 | 学生 DTO | 学生作答接口 | 自动判分 | 人工阅卷 |
|---|---|---|---|---|---|---|---|---|
| `SINGLE` | 单选题 | `AUTO` | **已实现**（选项 + 正确答案；A1-3 表单） | **已实现**（`PaperSnapshotItem` 保存 type/options/answer/score 等） | **已实现（旧）**：`StudentPaperQuestion` 8 字段 | **已实现**：`answer` 保存选项；`StudentAnswerGrader.normalizeForSave` 校验选项 | **已实现**：答案完全一致得满分（`StudentAnswerGrader.isCorrect`） | 不适用 |
| `MULTIPLE` | 多选题 | `AUTO` | **已实现** | **已实现** | **已实现（旧）** | **已实现**：`answer` 保存选项集合（规范排序）；完全匹配才得分 | **已实现**：集合完全一致得满分，否则 0 分 | 不适用 |
| `JUDGE` | 判断题 | `AUTO` | **已实现** | **已实现** | **已实现（旧）** | **已实现**：`answer` 为 `T/F`（兼容输入归一化） | **已实现**：一致满分否则 0 分 | 不适用 |
| `FILL` | 填空题 | `AUTO`（设计） | **已实现**：`AnswerConfigValidator` 校验 `FillAnswerConfig`（`blanks[].no/acceptAnswers/ignoreCase`、`scoring=ALL_OR_NOTHING|PER_BLANK`、`whitespaceMode=TRIM_COLLAPSE|TRIM|EXACT`）；A1-3 动态表单 | **已实现**：冻结 `gradingMode` + `answerConfig` 到快照 | **未实现**：无逐空作答结构字段，无安全配置子集 | **未实现**：传非空 `answer` 会被 `normalizeForSave` 抛 400“题目类型不支持”；无 `answerJson.blanks` | **未实现**：`StudentAnswerGrader` 无 FILL 分支与 `acceptAnswers`/空白/大小写/计分规则 | 不适用（设计为 AUTO） |
| `SHORT` | 简答题 | `MANUAL` | **已实现**：`ShortAnswerConfig`（`referenceAnswer`、`rubric`、`minWords`、`maxWords`，参考要点/评分细则至少一项）；A1-3 表单多评分项序列化到 `rubric` | **已实现** | **未实现**：无 `answerText`、`gradingMode` | **未实现**：无文本提交；`answerRecord.answer_text` 列未使用 | 不适用 | **未实现**：无 `PENDING_MANUAL` 写入、无人工打分接口、无教师阅卷页面、无成绩发布 |
| `MEDIA` | 多媒体作答题 | `MANUAL` | **已实现**：`MediaAnswerConfig`（`instruction` 必填、`allowedKinds` 取值 `IMAGE/AUDIO/VIDEO/DOC`、`maxCount`、`maxFileSizeMb`、`textRequired`、`maxTextLength`、`referenceAnswer`、`rubric`）；A1-3 表单 | **已实现** | **未实现**：无 `answerText`/`attachments`，无安全配置子集（不得下发 `referenceAnswer`/`rubric`） | **未实现**：无 `attachmentKeys` 保存、无答题绑定；仅有通用 `POST /api/files` 上传得到 TEMP 文件（见文件审计） | 不适用 | **未实现**：无人工阅卷、无教师按考试归属读取附件策略 |
| `CODE` | 编程题 | `MANUAL` | **已实现**：`CodeAnswerConfig`（`languages` 取值 `JAVA/PYTHON/C/CPP/JAVASCRIPT`、`starterCode`、`ioExamples[].input/output/explanation`、`referenceAnswer`、`rubric`）；A1-3 表单 | **已实现** | **未实现**：无 `answerJson.language/answerText`，无安全配置子集 | **未实现**：无代码文本提交接口 | 不适用（**明确不判分、不执行用户代码**） | **未实现**：无人工阅卷；A1-1 领域注释与 A0 均明确只文本提交+人工阅卷 |

### 1.1 证据与边界说明

- **题型枚举与模式**：`com.easyexam.question.domain.QuestionType`（七种）、`GradingMode`（AUTO/MANUAL）；`AnswerConfigValidator` 对四类新题型配置做白名单/范围校验。
- **教师端七题型表单**：A1-3 已验收，`docs/v1.1/a1-3/ACCEPTANCE.md` 记录前端 53 项测试、真实 HTTP 35 项通过；但这仅代表教师创建题目/组卷/发布可用。
- **快照**：`PaperSnapshotItem` 含 `gradingMode`、`answerConfig`，旧 9 参数构造器保留兼容；`ExamService.publish` 冻结快照并统计 `manualQuestionCount/manualTotalScore`；测试 `ExamServiceSnapshotTest`、`PaperSnapshotCompatibilityTest`、`PaperServiceV11CompatibilityTest` 覆盖。**旧 V1.0 考试快照无新字段，必须继续兼容（`gradingMode` 为空时按旧三题型默认规则读取）**。
- **学生 DTO 证据**：`student/dto/StudentPaperQuestion.java` 只有 `questionId,type,content,options,score,sortOrder,selectedAnswer,answered`；无任何新题型字段。
- **保存证据**：`StudentAnswerSaveRequest.AnswerItem` 仅 `questionId + answer(@Size(max=255))`；`StudentAnswerGrader.normalizeForSave` 对非 `SINGLE/MULTIPLE/JUDGE` 的非空答案抛 `BusinessException(400,"题目类型不支持")`；`isCorrect`/`canonical` 无 FILL 分支。
- **FILL 特别说明**：`FillAnswerConfig` 类注释明确“第一版仅完成结构化配置与服务端校验，不在此阶段实现最终自动判分”；A2-3 必须实现可靠自动判分（见第 2 节）。
- **MEDIA 枚举差异**：实际后端 `MediaAnswerConfig.MediaKind` 为 `DOC`（不是 `DOCUMENT`），A2 文档/前端字段必须按真实枚举对齐。
- **CODE 安全边界**：全仓 `easyexam-server/src/main/java` 搜索 `ProcessBuilder|Runtime.getRuntime|javac|ScriptEngine|executeCode|code/run|sandbox|Docker` 结果 0 条；后端不存在代码编译/执行/判题能力；A2 只能做纯文本提交与人工评分，不得引入执行器。

---

## 2. FILL 自动判分（A2 待实现规格，基于已冻结配置）

当前状态：**未实现**。A2-PRE-1/A2-3 需要按以下真实配置字段实现并由后端计算成绩：

| 配置字段（真实） | 判分规则建议 |
|---|---|
| `FillAnswerConfig.blanks[]`（`no`, `acceptAnswers`, `ignoreCase`） | 按空号逐空比对；学生 `answerJson.blanks` 每空只能提交一个字符串；任一空缺失/空串按未作答该空；`acceptAnswers` 任一完全匹配即该空正确（`ignoreCase=true` 时不区分大小写，使用固定 Locale，如 `Locale.ROOT`） |
| `whitespaceMode`（`TRIM_COLLAPSE`/`TRIM`/`EXACT`） | 判分前先按模式规范化：`TRIM_COLLAPSE` 去首尾空白并把连续空白折叠为单个半角空格；`TRIM` 仅去首尾空白；`EXACT` 保留空白；学生答案与每个 `acceptAnswers` 都做相同规范化后再比较 |
| `scoring`（`ALL_OR_NOTHING`/`PER_BLANK`） | `ALL_OR_NOTHING`：全部空正确得题目满分，否则 0 分；`PER_BLANK`：按正确空比例计算（`题目分值 × 正确空数 / 总空数`），保留两位小数、`HALF_UP`；总分/客观分汇总精度与现有 `BigDecimal` 字段一致 |
| 提交校验 | 未知/多余空号拒绝 400；空白长度/类型（非字符串）拒绝 400；不允许通过提交额外字段影响判分；服务端只读取冻结快照中的 `answerConfig`，不读当前题库 |
| 兼容 | 旧快照无 `answerConfig` 的题型不进入 FILL 分支；旧三题型判分逻辑不得改变（V1.0 回归必须保持 130 项测试通过） |

> 以上为 A2 设计与测试依据，A2-0 未写实现代码。

---

## 3. 混合阅卷状态机逐项核实

A0 设计目标（`docs/v1.1/phase-a0/MIXED_GRADING_DESIGN.md`）：`exam_record.status` 保持 `IN_PROGRESS/SUBMITTED/TIMEOUT_SUBMITTED`；新增 `grading_status`（进行中 `NULL`，交卷后 `AUTO_COMPLETED/PENDING_MANUAL/GRADING/COMPLETED`）；`release_status`（`NOT_READY/READY/PUBLISHED`）；`answer_record.grading_status`（`AUTO_GRADED/PENDING_MANUAL/GRADED_MANUAL`）；纯客观交卷自动完成并可发布/已发布，含人工题交卷进入待人工阅卷，教师逐题打分并发布；未发布成绩学生不可见分数，发布后锁定。

| 核实项 | 真实代码/数据库证据 | 当前状态 | 缺口 / 风险 |
|---|---|---|---|
| `exam_record.status` 原有三态 | `ExamRecord` 实体、`StudentExamService.start` 写 `IN_PROGRESS`，`gradeAndSubmit` 写 `SUBMITTED/TIMEOUT_SUBMITTED` | **已实现** | 无 |
| `grading_status` 列与取值 | `database/05_v11_question_types_and_grading.sql` 增列 `VARCHAR(20) NULL COMMENT 'AUTO_COMPLETED / PENDING_MANUAL / GRADING / COMPLETED；进行中为 NULL'`，索引 `idx_exam_record_grading(exam_id,grading_status)` | 数据库结构**已存在**；业务写入**未实现** | `StudentExamService.start` 未显式写 NULL；`gradeAndSubmit` 未写 `AUTO_COMPLETED/PENDING_MANUAL/COMPLETED`；新记录依赖默认值 |
| `release_status` 列与取值 | 05 增列 `NOT NULL DEFAULT 'PUBLISHED'`（注释兼容 V1.0 直插已交卷）；索引 `idx_exam_record_release(exam_id,release_status)`；迁移时把旧 IN_PROGRESS 回填 `NOT_READY` | 数据库结构**已存在**；业务写入**未实现** | **新 `start()` 记录不显式写 NOT_READY，落库默认 PUBLISHED（高风险）**；`gradeAndSubmit` 不写 PUBLISHED/READY/NOT_READY |
| 是否存在人工题交卷状态 | `StudentExamService.gradeAndSubmit` 只按旧 `isCorrect` 给分，不读取 `item.gradingMode`；`ExamRecord` 虽有 `gradingStatus` 字段但从未 set | **未实现** | 含 SHORT/MEDIA/CODE 的考试交卷后不会进入 `PENDING_MANUAL`/`NOT_READY`，学生仍能立即拿到总分 |
| 客观题/主观题分数是否分别存储 | `ExamRecord` 有 `objectiveScore/subjectiveScore/totalScore` 列；`gradeAndSubmit` 只写 `objectiveScore=total`、`totalScore=total`，不写 `subjectiveScore` | 列**已存在**；逻辑**未实现** | 新记录 `subjective_score` 为空/0；人工打分后无重算服务 |
| 人工阅卷接口是否存在 | 无 `ManualGradingService`；`GradeController` 只有 V1.0 教师成绩列表/详情/统计/CSV；全仓无 `/api/grading/**` 或打分路径 | **未实现** | A0 设计的 `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`、`POST .../release`、`POST /api/exams/{examId}/release-results` 均不存在 |
| 是否存在教师阅卷权限校验 | 当前不存在阅卷接口，因此无阅卷权限校验；现有教师接口通过 `ExamService.getOwned` 等归属校验，`/api/exams/**` 要求 TEACHER | **未实现（无接口）** | A2 新增阅卷/发布接口时须校验考试归属教师（非本人 404）与角色 TEACHER |
| 是否有逐题评分 | `answer_record.score/question_score/answer_text/answer_json` 列存在；无逐题人工打分写入代码 | **未实现** | SHORT/MEDIA/CODE 无人工得分入口 |
| 是否有评语 | `answer_record.grader_comment` 列存在（05 迁移）；当前 `gradeAndSubmit` 不写、无接口读取/展示 | 列**已存在**；逻辑**未实现** | 无评语字段校验（如未满分必须填写评语的规则未实现） |
| 是否有完成阅卷判断 | 无完成阅卷逻辑、无 `PENDING_MANUAL -> COMPLETED` 转换 | **未实现** | 缺“全部人工题已打分才可置 READY/COMPLETED”的判断 |
| 是否有成绩发布接口 | 无发布接口 | **未实现** | 无单个 record 发布、无按考试批量发布、无幂等、无发布后锁定 |
| 学生未发布时是否能够获取成绩 | `StudentExamService.result` 直接返回 `StudentResult`（含 `totalScore/correctCount` 等）；`history` 同；`review` 仅按旧 `isReviewReady`（汇总字段非空）放行 | **未实现保护** | 未检查 `releaseStatus`；没有“未发布置 null / review 409”的脱敏；对旧记录有兼容问题（旧 `releaseStatus` 在迁移后为 PUBLISHED，需视为已发布） |
| 发布后是否限制修改成绩 | 无人工阅卷/改分接口，故无锁定逻辑 | **未实现** | A2 人工打分接口必须在 `releaseStatus=PUBLISHED` 时返回 409；重复发布幂等 |
| 旧数据兼容 | 05 迁移把旧 `SUBMITTED/TIMEOUT_SUBMITTED` 回填 `AUTO_COMPLETED + PUBLISHED`，旧 IN_PROGRESS 回填 NULL+NOT_READY；A0 要求读取时 `releaseStatus==null` 视为 PUBLISHED（新建必须显式写值） | 数据回填**已执行**；代码读取兼容**未实现** | `StudentExamService` 当前既不读 `releaseStatus`，也没有 null→PUBLISHED 兼容分支 |
| 开发库当前数据 | 只读查询：IN_PROGRESS/NULL/NOT_READY=2；SUBMITTED/AUTO_COMPLETED/PUBLISHED=36；TIMEOUT_SUBMITTED/AUTO_COMPLETED/PUBLISHED=10；`exam.manual_question_count>0` 的考试=0 | 事实记录 | 开发库无人工题考试/无待阅卷数据，不能证明新链路 |

### 3.1 结论

- **数据库迁移与 `ExamRecord`/`AnswerRecord` 实体字段已准备好，但业务代码只停留在 V1.0 自动全客观题模型。**
- 混合阅卷的**所有写路径（开始、保存、交卷、人工打分、完成判断、发布）与读路径（result/history/review 脱敏/409/评语/附件）都未实现**。
- 任何 A2 学生端“交卷后待阅卷/待发布/成绩发布后可见”的页面，**必须以后端先完成状态机与发布门槛为前提**；在此之前前端不能伪造 `PENDING_MANUAL`/`NOT_READY` 状态，也不能仅靠前端隐藏分数掩盖后端仍返回分数的问题。

---

## 4. 七题型配置字段（A2 服务端校验/前端展示需对齐的真实契约）

| 题型 | 真实配置类与关键字段 | 不得下发给学生的字段（安全） |
|---|---|---|
| FILL | `FillAnswerConfig.version`、`blanks[].no/acceptAnswers/ignoreCase`、`scoring`、`whitespaceMode` | `acceptAnswers`（正确答案）只能留在服务端；学生 DTO 只下发空数、每空序号、题干（以及如有需要只下发显隐规则如大小写/空白模式，但不得含可接受答案集合） |
| SHORT | `ShortAnswerConfig.version/referenceAnswer/rubric/minWords/maxWords` | `referenceAnswer`、`rubric` 不得在学生作答阶段下发；仅 review 发布后按设计展示参考/评语 |
| MEDIA | `MediaAnswerConfig.version/instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength/referenceAnswer/rubric`；`MediaKind` 实际枚举 `IMAGE(5)/AUDIO(10)/VIDEO(20)/DOC(10)` | `referenceAnswer`、`rubric` 不下发；学生只允许拿到 `instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength` 安全子集 |
| CODE | `CodeAnswerConfig.version/languages/starterCode/ioExamples/referenceAnswer/rubric`；`CodeLanguage`：`JAVA/PYTHON/C/CPP/JAVASCRIPT` | `referenceAnswer`、`rubric` 不下发；作答阶段可下发 `languages/starterCode/ioExamples` 作为可见题面配置，`ioExamples` 仅展示示例，不执行 |
| SINGLE/MULTIPLE/JUDGE | 旧 `Question`/`PaperSnapshotItem` 字段（选项、answer、analysis 等） | `answer`/`analysis` 不得出现在 `StudentPaperQuestion`；仅提交后 review 在发布且允许时返回 |

---

## 5. 测试现状与缺口

| 测试类别 | 现有覆盖 | 缺口 |
|---|---|---|
| 领域/配置校验 | `QuestionTypeTest`、`AnswerConfigValidatorTest`、`QuestionAnswerNormalizerTest`、`QuestionServiceTest` | 无“服务端判分读取冻结 `answerConfig`”测试（因未实现） |
| 快照兼容 | `PaperSnapshotCompatibilityTest`、`ExamServiceSnapshotTest`、`PaperServiceV11CompatibilityTest` | 无学生作答/交卷在旧快照与新快照下的混合回归（新题型不存在） |
| 学生 DTO/安全 | `StudentDtoSecurityTest`（仅旧三题型断言无标准答案）、`StudentAnswerGraderTest`（旧三保存校验/判分）、`StudentExamTimeoutTest`（超时/幂等/时间截断）、`StudentReviewServiceTest`（旧快照 review） | **无**七题型 DTO 安全断言、**无** FILL 判分矩阵、**无** SHORT/MEDIA/CODE 文本/附件保存与人工待阅卷、**无**人工阅卷/发布/脱敏/越权/重复发布测试、**无** `/api/student/**` MockMvc/HTTP 集成测试 |
| 全量回归 | 本轮 `mvn -q -DskipTests=false test`：22 类 130 tests 全过 | 只能证明 V1.0+A1 配置/文件层未回归，不能证明 A2 七题型链路 |

---

## 6. A2 必须补齐的后端能力清单（按依赖顺序）

1. **学生作答契约扩展**（A2-PRE-1，A2-3 前置）：`StudentPaperQuestion` 扩展七题型字段与安全子集；`StudentAnswerSaveRequest` 支持 `answerText`、`answerJson`、`attachmentKeys` 并按题型校验；`StudentAnswerGrader` 增加 FILL 判分、新题型保存规范化；`StudentExamService.buildPaper/saveAnswers` 读写 `answer_text/answer_json` 与附件绑定。
2. **交卷与状态机显式写入**（A2-PRE-1）：`start` 显式 `releaseStatus=NOT_READY`；`gradeAndSubmit` 判断快照中的 `gradingMode`；纯客观 `AUTO_COMPLETED + PUBLISHED + releasedAt`；含人工题：AUTO 题自动判分、已作答 MANUAL 题 `answer_record.grading_status=PENDING_MANUAL`、未作答 MANUAL 题 `GRADED_MANUAL`（0 分+系统评语），record `grading_status=PENDING_MANUAL/COMPLETED`、`release_status=NOT_READY/READY`；客观/主观/总分重算。
3. **人工阅卷与发布**（A2-PRE-2 / A2-4A）：`ManualGradingService` + Controller；权限（仅考试归属教师）、行锁、逐题分数范围与两位小数、评语规则、完成判据、发布单份/批量、幂等、发布后锁定 409；教师答卷详情 DTO 含答案/附件/配置（教师可见参考与细则）。
4. **学生结果三态与脱敏**（A2-PRE-2 / A2-4A）：`StudentResult`、`StudentExamSummary`、`StudentReviewDetail` 增加状态字段；`result` 未发布返回 200 但分数/统计字段为 null；`review` 未发布 409；发布后 review 返回主观分/评语/附件/七题型详情；旧数据 `releaseStatus==null` 视为 PUBLISHED 的兼容。
5. **附件绑定与授权读取**（A2-PRE-1 + 文件模块）：详见 `A2_0_FILE_STORAGE_AND_MEDIA_AUDIT.md` 第 4 节最小权限闭环。
6. **测试**：上述每一路径均需 JUnit + `MockMvc`/真实 HTTP + 数据库断言，保留 130 项回归。

---

## 7. 结论

- **七题型配置与快照已由 A1-1/A1-3 准备就绪；学生作答、FILL 判分、主观题人工阅卷、成绩发布全部未实现。**
- **状态机代码实现度为 0**（仅数据库列/回填脚本与实体字段存在）；`release_status` 默认 `PUBLISHED` 对新记录存在真实配置风险，必须在 A2 前置阶段显式修复。
- A2 路线图必须设置后端前置阶段（`A2-PRE-1` 作答/FILL/附件绑定；`A2-PRE-2` 人工阅卷/发布/脱敏），并在学生端 A2-3/A2-4 之前完成验收，不能把状态机和人工阅卷塞进小程序页面开发中。