# 《考易通》V1.1 / A1-1 验收记录

- 阶段：V1.1 Phase A1-1（题型数据模型与后端基础）
- 执行日期：2026-12-16
- 分支：`feature/v1.1-a1-domain`（基线 `main` = `583f3f400d72a4a40a66259194b6f02ada4aa382`）
- 阶段结论：**PASS**（本阶段任务书要求范围内已实现并通过真实测试；学生新题型作答、人工阅卷等明确留待 A1-2/A1-3，不在本阶段范围内）

## 1. Git 与提交记录

| 顺序 | 提交 | 说明 |
|---|---|---|
| 基线 | `583f3f400d72a4a40a66259194b6f02ada4aa382` | Phase A0 文档提交（`main`） |
| 1 | `15cfc29fa8060acf3ee3b10a34207db1b8aa4d1a` | `feat: add v1.1 question type domain models` |
| 2 | `e7254c4a33b584f99e37a4ec0942082419719462` | `feat: extend paper snapshot for new question types` |
| 3 | `f6367b198503f52193636590bb03bcdd9892fb88` | `test: add v1.1 question model compatibility coverage` |
| 4 | 本次文档提交 | `docs: record v1.1 a1-1 acceptance`（包含本文件与 `docs/evidence/v11-a1/`） |

## 2. 数据库迁移、备份与回滚

- 新增脚本：`database/05_v11_question_types_and_grading.sql`、`database/05_v11_rollback.sql`；未修改 `database/01~04`。
- 迁移前已备份开发库 `easyexam` 到仓库外：`D:\vibe coding\EasyExam-backups\easyexam-pre-v11-a1-1-20261216-105914.sql`（231,582 字节，SHA-256 `23A1143BB4A856AE48B98103EED2B9760D8685F1B4DD58075A05C648B2ECD857`）。
- 隔离临时库 `easyexam_v11_a1_verify` 验证：05 连续执行两次均成功（幂等）；迁移后 11 张表、新增 15 列与 3 个索引、既有 9 表行数不变；回填 46 条已交卷记录为 `AUTO_COMPLETED/PUBLISHED` 且 46/46 `released_at=submit_time`，2 条 `IN_PROGRESS` 为 `NOT_READY`；`question` 全部 `AUTO`；`answer_record` 220 条全部 `AUTO_GRADED`；在临时库插入新题型记录后重跑 05，配置保留且 JSON 合法。回滚脚本连续执行两次成功，回滚前后数据 dump SHA-256 一致（`CE7E0640E580A7A0D4F7F8AB175390236EFAA0392DCEEB38C08FFC542ADA21EE`），列定义与索引定义校验值一致。临时库已删除，回滚未在开发库执行。
- 开发库 `easyexam` 已连续执行 05 两次，退出码均为 0；迁移后行数保持基线：`sys_user=3、subject=4、question=10、paper=4、paper_question=9、exam=44、exam_record=48、answer_record=220、announcement=1`，新表 `file_object=0`、`answer_attachment=0`。未写入任何新题型演示/测试数据。
- 详细证据：`docs/evidence/v11-a1/a1-1-migration-evidence.md`、`docs/evidence/v11-a1/a1-1-dev-db-state.txt`。

## 3. 七种题型与 answerConfig 校验

- 题型编码：保留 V1.0 旧编码 `SINGLE / MULTIPLE / JUDGE`，新增 `FILL / SHORT / MEDIA / CODE`；不接受的别名（如 `FILL_BLANK` 作题型编码）返回 400。产品名映射记录在 `QuestionType` 注释与枚举属性中。
- 阅卷模式：`AUTO` / `MANUAL`。默认按题型：`SINGLE/MULTIPLE/JUDGE/FILL → AUTO`，`SHORT/MEDIA/CODE → MANUAL`；显式传入不一致的 `gradingMode` 返回 400 `gradingMode 与题型不匹配`。
- 新增包 `com.easyexam.question.domain`：`GradingMode`、`QuestionType`、`FillAnswerConfig`、`ShortAnswerConfig`、`MediaAnswerConfig`、`CodeAnswerConfig`、`ValidatedAnswerConfig`、`AnswerConfigValidator`。
- 严格校验：`version` 必须为整数 `1`；根对象与嵌套对象均白名单拒绝未知字段（如 `gradingMode`、`scoreOverride`、`executeCode`）；校验字段类型、必填、长度、范围及跨字段约束；归一化后入库，并由服务端生成兼容摘要写入 `question.answer`（截断 255）。
- 各题型边界：填空 1–10 空且 `no` 从 1 连续、每空 1–10 个可接受答案（去重、非空、≤100 字符）、`ignoreCase` 默认 true、`scoring` 默认 `ALL_OR_NOTHING`、`whitespaceMode` 默认 `TRIM_COLLAPSE`；简答 `referenceAnswer`/`rubric` 不可同时为空、词数 0–5000 且 `maxWords>0` 时 `min≤max`；多媒体 `instruction` 必填、`allowedKinds` 仅 `IMAGE/AUDIO/VIDEO/DOC`、`maxCount` 1–3、`maxFileSizeMb` 1–20 且不超过允许类型的最小全局上限（IMAGE 5/AUDIO 10/VIDEO 20/DOC 10 MB）、`textRequired` 默认 false、`maxTextLength` 1–1000；编程语言白名单 `JAVA/PYTHON/C/CPP/JAVASCRIPT`、`starterCode` 保留原文 ≤2000、`ioExamples` 0–5 条且 `output` 必填、`rubric` 必填 ≤2000、`referenceAnswer` ≤5000。

## 4. QuestionService 与 DTO

- `Question` 新增 `gradingMode`、`answerConfig`；`QuestionRequest` 在 `answer` 后加入 `answerConfig` 并取消注解式 `@NotBlank`（保留 `@Size(max=255)`），在 `type` 后加入 `gradingMode`；`QuestionView` 返回 `gradingMode` 与 `answerConfig`。
- `QuestionService` 支持七种题型的创建、编辑、详情、分页列表与 `type` 筛选；教师归属校验和课程归属校验保持原逻辑。
- 旧三题型：仍强制 `answer` 非空并走原 `QuestionAnswerNormalizer` 规范化；传入 `answerConfig` 返回 400。
- 新四题型：拒绝非空 `options`；由服务端校验配置并生成 `answer` 摘要（忽略客户端传入的 `answer` 内容）；未传 `gradingMode` 时取题型默认值。
- 学生端未开放题库接口，原有权限规则不变；新增配置校验不改变旧题型接口字段语义。

## 5. PaperSnapshot 与 ExamService

- `PaperSnapshotItem` 在末尾追加 `String gradingMode`、`JsonNode answerConfig`，保留旧 9 参数构造器；`effectiveGradingMode()` 在显式值缺失或非法时按题型推导（旧三题型恒 `AUTO`，`FILL→AUTO`，`SHORT/MEDIA/CODE→MANUAL`，未知题型保守 `AUTO`）；`isManualGrading()` 标注 `@JsonIgnore`，避免 Jackson 写出额外 `manualGrading` 字段破坏旧测试的普通 `ObjectMapper` 反序列化。
- `ExamService.publish` 生成快照时校验题型、阅卷模式与 `answerConfig`；异常统一映射为 409（不合法配置/模式/题型阻止发布，草稿状态不变）。快照包含新旧字段；`paper_snapshot` 一经发布会冻结，题库后续编辑不会改变既有考试快照。
- 发布时按本次快照计算 `manualQuestionCount` 与 `manualTotalScore`（`scale=2 HALF_UP`）并写入 `exam`；`ExamView` 返回两字段。重复调用发布不重复计数、不重复写入。历史已发布考试不重写快照、不重算成绩，旧快照缺新字段正常读取，`manual` 两字段回退显示 0。

## 6. 测试与回归

- 命令：`mvn -q -DskipTests=false test`（`easyexam-server`），退出码 0。
- 结果：**16 个测试类、73 个测试，0 failures、0 errors、0 skipped**；其中原有 10 个测试类 44 个测试全部保持通过，新增 6 个测试类 29 个测试。
- 新增测试类：
  - `QuestionTypeTest`（4）：旧编码兼容、新编码与产品名映射、默认阅卷模式与非法模式。
  - `AnswerConfigValidatorTest`（8）：四类新题型合法/非法配置、缺必填、未知/危险字段、版本、语言/附件类型、大小/数量/词数/分值边界。
  - `QuestionServiceTest`（7）：七种样例创建与详情回显、题型切换更新、服务端生成摘要、旧三题型规则与危险配置、分值/难度/状态边界、7 题型列表筛选、教师归属校验。
  - `PaperSnapshotCompatibilityTest`（4）：旧 9 参构造、历史快照无新字段解析、新快照往返、显式/回退阅卷模式。
  - `ExamServiceSnapshotTest`（5）：含 5 类题型混合快照发布与人工题统计（3 题/45.00 分）、重复发布幂等、快照冻结不随题库修改变化、历史快照不重写、非法题型/模式/配置发布 409 且不写入。
  - `PaperServiceV11CompatibilityTest`（1）：七种题型组卷创建与查询，旧三题型选项/答案/分值兼容。
- 原有回归测试（均通过）：`QuestionAnswerNormalizerTest`、`StudentAnswerGraderTest`、`StudentExamTimeoutTest`、`StudentReviewServiceTest`、`GradeStatisticsCalculatorTest`、`GradeCsvWriterTest`、`StudentDtoSecurityTest`、`AuthServiceTest`、`JwtServiceTest`、`ApiResponseTest`。
- 测试汇总证据：`docs/evidence/v11-a1/a1-1-test-summary.txt`。

## 7. 七种题型测试样例

路径：`easyexam-server/src/test/resources/fixtures/v1.1/`（仅测试资源，不写入正式演示库）：

| 文件 | 题型 | 默认阅卷模式 | 覆盖要点 |
|---|---|---|---|
| `single.json` | `SINGLE` | `AUTO` | 旧单选题（选项 + 标准答案） |
| `multiple.json` | `MULTIPLE` | `AUTO` | 旧多选题（多选项答案） |
| `judge.json` | `JUDGE` | `AUTO` | 旧判断题 |
| `fill.json` | `FILL` | `AUTO` | 2 个空、一空多答案、大小写与空格配置 |
| `short.json` | `SHORT` | `MANUAL` | 参考答案、评分细则、min/maxWords |
| `media.json` | `MEDIA` | `MANUAL` | IMAGE/VIDEO、数量 3、单文件 5MB、文字说明必填 |
| `code.json` | `CODE` | `MANUAL` | 5 种语言、模板、2 个输入输出示例、评分说明 |

## 8. 真实接口只读冒烟

- 启动本地 Spring Boot（端口 8080），针对开发库只读调用后关闭服务并确认端口释放。
- 健康检查：`/api/health`、`/api/health/db` 返回 200/UP（MySQL 8.0.39，库 `easyexam`）。
- 教师 `teacher01`：登录与 `/api/auth/me` 200；读取课程 2、题目 9（旧三题型、`gradingMode=AUTO`）、试卷 2、考试 44；考试 53 详情、成绩列表、成绩详情、统计（1 条已交卷记录，平均/最高/最低 45.0，4 题统计）和 CSV 导出（200，`text/csv; charset=UTF-8`，2 行，表头完整）均正常；考试详情 `manualQuestionCount=0`、`manualTotalScore=0.0`、`hasSnapshot=true`。
- 学生 `student01`：登录与 `/api/auth/me` 200；考试大厅 43 条、考试详情 200（演示考试 5 题）、历史 29 条；历史记录 91 的结果 200（总分 45.0）、答题详情 200（4 题）。
- 权限：学生访问 `/api/questions` 返回 403；教师访问 `/api/student/exams` 返回 403。
- 详情证据：`docs/evidence/v11-a1/a1-1-api-smoke-summary.json`（不含令牌、密码或密钥）。

## 9. 未完成事项与后续阶段边界

以下均属于任务书明确不在 A1-1 范围的内容，未在本阶段实现，也未伪造为已完成：

- A1-2/A2：学生端新题型作答页面与交互、`PUT /answers` 支持 `answerText/answerJson/attachmentKeys`、填空自动判分、人工阅卷任务流转、交卷/超时写入混合阅卷状态。
- A1-3：人工阅卷中心接口与页面、成绩发布/批量发布、统计/CSV/review 的 V1.1 口径改造。
- A1 其他任务：文件上传与安全下载基础（A1-05）、教师题库页面七题型表单（A1-06）、API 契约与 PROGRESS 更新（A1-07）。
- 当前教师试卷详情 `PaperQuestionView` 不返回 `gradingMode/answerConfig`（A1-1 任务书未要求改动 `PaperService`/该 DTO）；七题型可组卷、发布快照并正确统计人工题，但学生端尚不能作答新题型，演示时需注意不要用新题型考试走学生答题流程。
- `AnswerConfigValidator` 采用严格白名单，后续如需新增配置字段必须升级 `version` 并同步更新校验器与测试。
- 风险提示：`05_v11_rollback.sql` 为应急回滚脚本，会删除 V1.1 新增列/表及数据，只应在确认已备份且业务回退时使用；A1-1 未对开发库执行回滚，开发库已完成 05 迁移并保留仓库外完整备份。