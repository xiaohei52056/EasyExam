# 考易通 EasyExam V1.1 A2-0 学生端现状审计与开发基线总报告

> 阶段：V1.1 A2-0（只读审计 + 开发计划制定）
> 审计日期：2026-12-16
> 工程路径：`D:\vibe coding\EasyExam`
> 配套文档：`A2_0_GIT_BRANCH_TOPOLOGY.md`、`A2_0_STUDENT_MINIPROGRAM_AUDIT.md`、`A2_0_BACKEND_API_AUDIT.md`、`A2_0_QUESTION_AND_GRADING_AUDIT.md`、`A2_0_FILE_STORAGE_AND_MEDIA_AUDIT.md`、`A2_0_PHASE_ROADMAP.md`、`A2_0_TEST_PLAN.md`（均位于 `docs/v1.1/a2-0/`）

---

## 1. 阶段结论

- **阶段结论：PASS** —— 本阶段规定的只读技术审计、基线核实、差异识别、A2 阶段拆分与测试计划均已真实执行并形成 8 份交付文档；未修改任何 Java / 微信小程序 / Vue 业务代码，未修改数据库结构或业务数据，未新增依赖，未执行分支整合，未进入 A2-1。
- **A2 开发就绪度：PARTIAL** ——
  - A1-1（七题型领域/配置校验/快照）、A1-2（本地文件存储 + CloudBase 适配契约）、A1-3（教师端七题型题库页面）均已验收且在当前线性历史中；
  - **学生端七题型作答、FILL 自动判分、SHORT/MEDIA/CODE 人工阅卷、成绩发布、学生结果未发布脱敏、附件与答题记录绑定均未实现**；
  - **CloudBase 真实生产连通未完成**，当前只有契约与 Fake 测试，实际可用的是本地磁盘存储；
  - 依据审计结果，A2 开发需要增加两个后端前置阶段（`A2-PRE-1`、`A2-PRE-2/A2-4A`），不能直接进入页面开发后即宣称七题型闭环可用。

---

## 2. 当前代码与分支基线

| 项 | 事实 |
|---|---|
| 当前分支 | `feature/v1.1-a1-teacher-question-ui` |
| 当前 HEAD | `14ccf47f314d95e1f736094460dd9ea869bcf1a6`（`docs: record v1.1 a1-3 acceptance`） |
| 工作区状态 | clean（`git status --short --branch` 无文件行） |
| 已验收提交核实 | 全部存在且均为 HEAD 线性祖先：A1-3 `14ccf47...`；A1-2 `efb59b72...`；A1-1 `3a617e8a...`；PAGE-PLAN `319de832...`；A0/V1.0 基线 `583f3f40...` |
| 祖先关系 | A1-3 包含 A1-2；A1-2 包含 A1-1；PAGE-PLAN 在 A1-1 之后、A1-2 之前，历史线正确 |
| 未整合分支 | 无（`git branch --no-merged HEAD` 为空）；`feature/v1.1-a1-domain`、`feature/v1.1-a1-file-storage` 是当前 HEAD 祖先上的检查点分支 |
| `main` 状态 | `main` 指向 `583f3f4`，落后 HEAD **15 个提交**（未包含 A1-1/PAGE-PLAN/A1-2/A1-3） |
| 远程仓库 | 未配置 remote（`git remote -v` 为空），无“未推送提交”可判定；全部提交在本地仓库 |
| 推荐 A2 集成基线 | `14ccf47f314d95e1f736094460dd9ea869bcf1a6`（A2-0 文档提交验收后以 A2-0 HEAD 为起点） |
| 推荐 A2 开发分支 | `feature/v1.1-a2-student-exam`（本阶段未创建） |
| 是否需要独立集成阶段 | **不需要**；历史为单线，所有已验收提交已在同一 HEAD 链上。可选：经负责人确认后把 `main` 快进到验收 HEAD（非阻塞，A2-0 未执行） |

详细拓扑与全提交哈希见 `A2_0_GIT_BRANCH_TOPOLOGY.md`。

---

## 3. 本阶段实际执行的验证（只读/无业务写入）

| 验证 | 实际结果 |
|---|---|
| Git 审计命令（`status --short --branch`、`branch -avv`、`log --graph --all -30`、`rev-parse HEAD`、`remote -v`、`merge-base --is-ancestor`、`branch --no-merged`、`cat-file -t`） | 全部执行；基线与祖先关系核实如上 |
| 后端全量现有测试 `mvn -q -DskipTests=false test`（`easyexam-server`） | **退出码 0；22 个测试类，130 tests，0 failures，0 errors，0 skipped** |
| 小程序静态检查 `node scripts\check-miniprogram.js` | **退出码 0；PASS（js 13 / json 12 / wxml 8 / wxss 9；8 个页面）** |
| 开发库只读 SQL（`easyexam`） | `sys_user=3, subject=4, question=10, paper=4, paper_question=9, exam=44, exam_record=48, answer_record=220, announcement=1, file_object=0, answer_attachment=0`；`question` 仅旧三题型（SINGLE 6 / MULTIPLE 2 / JUDGE 2，均 AUTO）；`exam.manual_question_count>0` 为 0；`exam_record`：IN_PROGRESS/NULL/NOT_READY=2、SUBMITTED/AUTO_COMPLETED/PUBLISHED=36、TIMEOUT_SUBMITTED/AUTO_COMPLETED/PUBLISHED=10；`answer_record` 全部旧三题型 AUTO_GRADED（SINGLE 124 / MULTIPLE 48 / JUDGE 48）；`file_object=0`、`answer_attachment=0` |
| 微信开发者工具/真机 | **未执行**（A2-0 无小程序业务改动，所有真机能力列为 A2 待验证风险） |
| V1.0 真实 HTTP/UI 回归脚本 | **未执行**（脚本会写数据库且依赖本地演示账号；A2 各阶段在隔离测试库按需执行，见测试计划） |
| 数据库写入/DDL/迁移 | **未执行** |
| 依赖变更 | **无** |

---

## 4. 设计文档审阅矩阵

所有重点文档均真实存在且已审阅（只读）：

| 文档 | 是否存在 | 是否已审阅 | 对 A2 的影响 |
|---|---|---|---|
| `docs/v1.1/STUDENT_MINIPROGRAM_PAGE_PLAN.md` | 是 | 是 | 定义 26 个产品页面与五 Tab（首页/考试/学习/消息/我的）规划、现有 8 页映射、P0/P1/P2/P3 优先级；明确 `answer` 当前仅旧三题型、文件/消息/公告/错题本/overview 等未实现不得造假；首页 overview 过渡聚合需负责人确认 |
| `docs/v1.1/phase-a0/PAGE_REDESIGN_SPEC.md` | 是 | 是 | 约束学生端改版页面清单：login 微调、home 新增、hall 改造、detail 保留升级、answer 升级、media-answer/code-answer 新增、result/history/review 改造、index 兼容重定向；定义三态成绩与 MEDIA/CODE 作答规范 |
| `docs/v1.1/phase-a0/API_DATA_MAPPING.md` | 是 | 是 | 定义 V1.0 学生接口、A1 文件接口、A2 学生 DTO 扩展（`gradingMode/answerText/answerJson/attachments`、保存 `answerText/answerJson/attachmentKeys`、结果三态字段）、A3 人工阅卷/发布/review 字段（仅 PUBLISHED 可看、评语/逐空/附件）；4.9 的 `download=1` inline/attachment 语义与当前实现不一致（真实始终 attachment） |
| `docs/v1.1/phase-a0/PHASE_A1_TASK_PLAN.md` | 是 | 是 | 规划 A1-01~A1-08 边界；原 A1-05 曾写教师绑定本人考试后可读文件，与 A1-2 实际 `OwnerFileAccessPolicy`（仅上传者可读、教师不能隐式读）不一致；A2 必须尊重已验收实现并在人工阅卷阶段新增明确策略 |
| `docs/v1.1/phase-a0/MIXED_GRADING_DESIGN.md` | 是 | 是 | 定义混合阅卷状态机（`grading_status`、`release_status`、`answer_record.grading_status`）、纯客观自动发布/人工题待阅卷/发布后锁定、未发布 result 分数置 null、review 仅 PUBLISHED、`releaseStatus==null` 旧兼容；**当前业务代码实现度为 0**，A2 必须补齐 |
| `docs/v1.1/phase-a0/MULTIMEDIA_AND_CODE_FEASIBILITY.md` | 是 | 是 | 定义微信原生媒体 API 方案（`wx.chooseMedia`/`chooseMessageFile`/`uploadFile`/`downloadFile`/`previewImage`/`InnerAudioContext`/`openDocument`/`textarea`）、文件类型与大小上限（IMAGE 5MB、AUDIO 10MB、VIDEO 20MB、DOC 10MB；单题≤60MB、单 record≤200MB、TEMP≤50）、CODE 仅文本不执行；真机风险清单是本阶段 A2-3/A2-5 的验收依据 |
| `docs/v1.1/phase-a0/QUESTION_TYPE_SPEC.md` | 是 | 是 | 定义七题型编码、阅卷模式（AUTO/MANUAL）、字段与安全约束；A2 需按真实枚举对齐（MEDIA 实际为 `DOC` 非 `DOCUMENT`） |
| `docs/v1.1/phase-a0/QUESTION_UPGRADE_IMPACT.md` | 是 | 是 | 分析升级对题库/试卷/考试快照/学生 DTO/前端的影响面；A2 以真实代码复核为准 |
| `docs/v1.1/a1-1/ACCEPTANCE.md` | 是 | 是 | 确认 A1-1 只交付七题型领域模型、`AnswerConfigValidator`、快照扩展与兼容测试（44 项），明确不包含学生作答/判分实现 |
| `docs/v1.1/a1-2/ACCEPTANCE.md` | 是 | 是 | 确认 A1-2 交付本地存储、通用文件接口、权限/删除保护、CloudBase 适配契约（57 项测试）；明确 CloudBase 未做真实生产连通，教师不能隐式读取学生附件 |
| `docs/v1.1/a1-3/ACCEPTANCE.md` | 是 | 是 | 确认 A1-3 交付教师端七题型表单与 API 集成（前端 53、后端 130、真实 HTTP 35、UI 15、30 截图）；仅教师端，不代表学生端可用 |

---

## 5. 已实现能力 vs 未实现能力

### 5.1 已实现且可依赖（有代码/测试证据）

| 能力 | 证据（类/方法/接口/测试） |
|---|---|
| V1.0 旧三题型学生闭环 | `StudentExamController`、`StudentExamService`、`AuthController/AuthService`、`StudentAnswerGrader`；接口：`POST /api/auth/login`、`GET /api/student/exams`、`GET /api/student/exams/{id}`、`POST .../start`、`GET /api/student/exam-records/{id}`、`PUT .../answers`、`POST .../submit`、`GET .../result`、`GET .../review`、`GET /api/student/history`；测试：`StudentAnswerGraderTest`、`StudentExamTimeoutTest`、`StudentReviewServiceTest`、`StudentDtoSecurityTest`、`JwtServiceTest`、`AuthServiceTest` |
| JWT 认证、BCrypt、角色拦截、401/403 统一响应 | `SecurityConfig.securityFilterChain`（`/api/student/**`→STUDENT、教师接口→TEACHER、`/api/files/**`→authenticated）、`JwtAuthenticationFilter`、`RestAuthenticationEntryPoint`、`RestAccessDeniedHandler`、`JwtService` |
| 七题型领域模型与配置校验 | `QuestionType`、`GradingMode`、`AnswerConfigValidator`、`FillAnswerConfig`、`ShortAnswerConfig`、`MediaAnswerConfig`（`MediaKind`=`IMAGE/AUDIO/VIDEO/DOC`）、`CodeAnswerConfig`（`CodeLanguage`=`JAVA/PYTHON/C/CPP/JAVASCRIPT`）；测试 `QuestionTypeTest`、`AnswerConfigValidatorTest`、`QuestionAnswerNormalizerTest`、`QuestionServiceTest` |
| 试卷/考试发布快照支持七题型与新配置 | `PaperSnapshotItem`（含 `gradingMode/answerConfig`、旧 9 参构造器兼容）、`ExamService.publish`（冻结快照并统计 `manualQuestionCount/manualTotalScore`）；测试 `ExamServiceSnapshotTest`、`PaperSnapshotCompatibilityTest`、`PaperServiceV11CompatibilityTest` |
| 教师端七题型题库配置 | A1-3 Vue 页面与 API 集成；后端题库服务/校验；A1-3 验收记录 |
| 通用文件上传/下载/删除（本地存储） | `FileController`（`POST /api/files`、`GET /api/files/{fileKey}`、`DELETE /api/files/{fileKey}`）、`FileStorageService`、`LocalFileStorageProvider`、`FileValidationService`、`OwnerFileAccessPolicy`；测试 `FileValidationServiceTest`、`FileStorageServiceTest`、`FileControllerTest`、`OwnerFileAccessPolicyTest`、`LocalFileStorageProviderTest` |
| 文件删除引用保护与安全头 | `FileStorageService.delete/prepareDelete`（BOUND/answer_attachment 引用→409；PENDING_DELETE 中间态；仅 TEMP 可删）、`FileController`（`Content-Disposition: attachment`、`X-Content-Type-Options: nosniff`、`Cache-Control: no-store, private`） |
| 旧三题型及已有测试基线 | 本轮 `mvn -q -DskipTests=false test` 130/130；`node scripts/check-miniprogram.js` PASS |

### 5.2 未实现/缺失（A2 必须补齐）

| 能力 | 当前真实状态 | 关键证据 |
|---|---|---|
| 五 Tab 与首页/学习/消息/我的 | **未实现**；小程序 `app.json` 仅 8 页且无 `tabBar` | `easyexam-miniprogram/app.json` |
| 考试分类页、考试确认页、答题卡独立页/组件 | **未实现** | `easyexam-miniprogram/pages/` 无对应目录 |
| 小程序上传/下载与媒体预览封装 | **未实现**；`utils/request.js` 仅 `wx.request`，`utils/api.js` 无文件接口 | 源码静态检查无 `uploadFile/downloadFile/chooseMedia/...` |
| 学生七题型 DTO/作答/恢复 | **未实现**；`StudentPaperQuestion` 仅 8 字段；`StudentAnswerSaveRequest.AnswerItem` 仅 `questionId+answer(@Size 255)`；新题型非空保存 400“题目类型不支持”；`buildPaper` 只读 `answer_record.answer` | `StudentPaperQuestion`、`StudentAnswerSaveRequest`、`StudentAnswerGrader.normalizeForSave`、`StudentExamService.buildPaper/saveAnswers` |
| FILL 自动判分 | **未实现**；`StudentAnswerGrader` 无 FILL 分支；`FillAnswerConfig` 注释声明本阶段不做最终自动判分 | `StudentAnswerGrader.isCorrect/canonical`、`FillAnswerConfig` |
| SHORT/MEDIA/CODE 人工题提交与待阅卷 | **未实现**；`gradeAndSubmit` 不读 `gradingMode`，不写 `answer_text/answer_json/answer_attachment`，不设置 `PENDING_MANUAL/GRADED_MANUAL` | `StudentExamService.gradeAndSubmit` |
| 人工阅卷与发布接口 | **未实现**；无 `ManualGradingService`，无 `/api/grading/**`/打分/发布接口；`GradeController` 仅旧成绩查询/统计/CSV | 源码阅读；`GradeController` |
| 混合阅卷读路径/未发布脱敏 | **未实现**；`StudentResult` 无 `releaseStatus/subjectiveScore/gradingStatus`；`result/history` 直接返回分数；`review` 仅旧 `isReviewReady`，无发布门槛 | `StudentExamService.result/history/review/isReviewReady`、`StudentResult`、`StudentReviewDetail` |
| `start/gradeAndSubmit` 显式写状态 | **未实现**；新建记录未显式写 `releaseStatus=NOT_READY`，依赖 DB 默认 `PUBLISHED`；提交未写 `gradingStatus/releaseStatus/subjectiveScore` | `StudentExamService.start/gradeAndSubmit`、`database/05_v11_question_types_and_grading.sql` |
| 附件与答题记录绑定/授权教师读取 | **未实现**；`answer_attachment` 无业务写入代码，`AnswerAttachmentMapper` 仅空 BaseMapper；无绑定/解绑 API；`OwnerFileAccessPolicy` 仅上传者可读，教师阅卷无法读学生附件 | `AnswerAttachmentMapper`、`OwnerFileAccessPolicy`、`AnswerAttachment`、`FileStorageService` |
| TEMP / PENDING_DELETE 清理任务 | **未实现**；无 `@Scheduled`/`@EnableScheduling`/cleanup | 源码静态检查 |
| CloudBase 真实云存储 | **未实现/未验证**；仅 `CloudStorageClient` 接口、`CloudBaseFileStorageProvider` 委托、`UnavailableCloudStorageClient` 兜底（返回 503，不回退本地）；无真实 SDK/客户端/凭证/真实读写测试 | `CloudStorageClient`、`CloudBaseFileStorageProvider`、`UnavailableCloudStorageClient`、`CloudBaseFileStorageProviderTest` |
| 学生端成绩未发布展示/历史七题型详情 | **未实现**；result 始终展示分数；review `TYPE_LABELS`/`formatAnswer` 仅旧三题型 | `pages/result/result.*`、`pages/review/review.js` |
| A2 自动化测试覆盖 | **缺失**；无七题型学生 DTO/保存/交接/人工阅卷/发布/附件绑定/越权/脱敏测试；无 `/api/student/**` MockMvc Web 集成测试；小程序无自动化测试代码 | 现有 22 测试类清单（130 项均为 V1.0+A1-1/A1-2） |

### 5.3 七题型真实支持矩阵（汇总，详见 `A2_0_QUESTION_AND_GRADING_AUDIT.md`）

| 题型 | 教师配置 | 考试快照 | 学生 DTO | 学生作答接口 | 自动判分 | 人工阅卷 |
|---|---|---|---|---|---|---|
| SINGLE | 已实现 | 已实现 | 已实现（旧） | 已实现 | 已实现 | 不适用 |
| MULTIPLE | 已实现 | 已实现 | 已实现（旧） | 已实现 | 已实现 | 不适用 |
| JUDGE | 已实现 | 已实现 | 已实现（旧） | 已实现 | 已实现 | 不适用 |
| FILL | 已实现（配置校验+表单） | 已实现 | 未实现 | 未实现 | 未实现 | 不适用（设计 AUTO） |
| SHORT | 已实现 | 已实现 | 未实现 | 未实现 | 不适用 | 未实现 |
| MEDIA | 已实现 | 已实现 | 未实现（无安全子集/附件） | 未实现 | 不适用 | 未实现 |
| CODE | 已实现 | 已实现 | 未实现 | 未实现 | 不适用（不执行代码） | 未实现 |

---

## 6. 设计文档与实际代码差异（关键清单）

1. **学生七题型 DTO 未实现**：A0 `API_DATA_MAPPING.md` 规划 `StudentPaperQuestion` 增加 `gradingMode/answerText/answerJson/attachments` 及 MEDIA/CODE 安全配置子集；真实 `StudentPaperQuestion` 仅 8 字段（`questionId,type,content,options,score,sortOrder,selectedAnswer,answered`），无任何新字段。
2. **保存请求未扩展**：规划 `StudentAnswerSaveRequest` 项支持 `answerText/answerJson/attachmentKeys`；真实 `AnswerItem` 仅 `questionId` 与 `answer(@Size(max=255))`；新题型非空 `answer` 被 `StudentAnswerGrader.normalizeForSave` 抛 400“题目类型不支持”。
3. **FILL 判分未实现**：A1-1 的 `FillAnswerConfig` 已可配置/校验/入快照，但 `StudentAnswerGrader` 没有 FILL 判分分支；`FillAnswerConfig` 注释明确“第一版仅完成结构化配置与服务端校验，不在此阶段实现最终自动判分”。
4. **交卷状态机未实现**：A0 `MIXED_GRADING_DESIGN.md` 设计 `grading_status/release_status/subjective_score/人工题待阅卷/发布锁定`；真实 `StudentExamService.gradeAndSubmit` 只按旧三题型统一判对错，写 `objectiveScore=totalScore=total`，**未设置** `subjectiveScore/gradingStatus/releaseStatus/releasedAt/releasedBy`；`start` 未显式写 `NOT_READY`，而 `database/05` 的 `release_status` 列默认值为 `PUBLISHED`（迁移只回填旧记录，不约束新 INSERT）→ 新 IN_PROGRESS 记录默认 PUBLISHED 风险。
5. **人工阅卷/发布接口不存在**：A0 规划的打分/单份发布/批量发布接口/`ManualGradingService` 与教师待阅卷列表均未实现；现有 `GradeController` 只是 V1.0 成绩列表/详情/统计/CSV，不是人工阅卷。
6. **结果/历史/review 无发布门槛与脱敏**：规划 `StudentResult` 增加 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions` 且未发布分数置 null、review 仅 PUBLISHED 可看；真实 `StudentResult` 仅旧 13 字段，`result/history` 直接返回分数，`review` 仅按旧 `isReviewReady`（已交卷+汇总字段非空）判断。
7. **附件绑定不存在**：`database/05` 已建 `answer_attachment` 与 `file_object` 绑定列，但全仓无业务写入/解绑/校验代码；所有文件停留在 TEMP；`AnswerAttachmentMapper` 只是空 BaseMapper。
8. **教师不能读学生附件 vs A0 阅卷需要**：`OwnerFileAccessPolicy` 真实仅上传者可读；`A1-2 ACCEPTANCE` 明确教师不能隐式读学生附件；A2-4 人工阅卷必须新增按考试归属的 `FileAccessPolicy`，不能复用当前策略或放宽为“任意已认证可读”。
9. **A0 文件接口 `download=1` 语义未实现**：`API_DATA_MAPPING.md` 4.9 写按 `download` 区分 inline/附件；真实 `FileController`/`FileStorageService` 忽略 `download` 参数，成功下载始终返回 `Content-Disposition: attachment`（安全头齐全）。
10. **A1-05 文档与 A1-2 实现差异**：`PHASE_A1_TASK_PLAN.md` 曾写教师绑定本人考试后可读文件；实际 A1-2 仅本人可读，且 `FileStorageServiceTest.otherStudentAndTeacherCannotDownloadOwnersFile` 验证教师 404；A2 不能把旧计划描述成已实现。
11. **规划 26 页面 vs 实际 8 页面/无 tabBar**：`STUDENT_MINIPROGRAM_PAGE_PLAN.md` 规划五 Tab+26 页；`app.json` 仅注册 login/hall/detail/answer/result/review/history/index 且无 `tabBar`；五 Tab、首页、学习/消息/我的、exam-confirm/category/media-answer/code-answer 等均未创建。
12. **微信媒体/代码能力未接入**：`MULTIMEDIA_AND_CODE_FEASIBILITY.md` 的全部原生 API（`wx.chooseMedia`、`chooseMessageFile`、`uploadFile`、`downloadFile`、`previewImage`、`InnerAudioContext`、`<video>`、`openDocument`、原生 `textarea`）当前小程序代码均未使用；不是“已兼容”，是“待实现+待真机验证”。
13. **字段/枚举细节差异**：真实 MEDIA 枚举为 `MediaKind.DOC`（非 `DOCUMENT`）；SHORT 后端配置 `rubric` 是单字符串（A1-3 前端把多条评分项序列化）；MEDIA 配置 `instruction` 必填；CODE `rubric` 必填；A2 学生安全子集与页面必须按真实类型对齐。
14. **FILL 配置完成不代表判分完成**；SHORT/MEDIA/CODE 配置完成不代表学生提交和教师阅卷闭环完成；CODE 全仓无 `ProcessBuilder/Runtime.getRuntime/javac/ScriptEngine` 等执行逻辑，A2 只允许文本提交与人工阅卷。

---

## 7. 关键风险

| 风险 | 等级 | 证据 | 缓解/归属 |
|---|---|---|---|
| 新记录 `release_status` 默认 `PUBLISHED` | 高 | `database/05` 默认值 + 迁移仅回填旧记录；`StudentExamService.start/gradeAndSubmit` 未显式 set | A2-PRE-1 首个后端修复项：显式写 `NOT_READY`/状态机，并加 DB 断言测试 |
| 未发布成绩可能对学生暴露 | 高 | `StudentResult` 无发布字段；`result/history` 直接返回分数；`review` 无 `releaseStatus` 检查 | A2-PRE-2/A2-4A 后端置空/409 + 真实响应断言；前端只按后端字段展示 |
| 七题型学生链路整体缺失 | 高 | DTO/保存/判分/人工阅卷/附件绑定均未实现 | A2-PRE-1、A2-PRE-2/A2-4A、A2-3、A2-4 分阶段补齐 |
| MEDIA 附件与答题记录未绑定 | 高 | `answer_attachment` 无写入代码；`file_object` 全为 TEMP；无教师授权读取策略 | A2-PRE-1 实现绑定闭环；A2-PRE-2 新增考试归属教师可读策略；A2-3 真机验收 |
| CloudBase 被误表述为已接通 | 高（交付表述风险） | 无真实 `CloudStorageClient` 实现/SDK/凭证；默认 `UnavailableCloudStorageClient` 503 且不回退本地；仅 Fake 测试 | 所有报告/验收如实写“本地文件存储可用，CloudBase 仅契约未生产验收”；本审计已明确 |
| 小程序原生能力真机不兼容风险 | 高 | 当前代码完全未使用媒体/文件/textarea API；`project.config.json` 未固定 `libVersion`；`apiBaseUrl=http://127.0.0.1:8080` 真机不可达 | A2-3/A2-5 真机验收门禁（Android/iOS、弱网、大文件、键盘遮挡、音频/视频/文档）；固定基础库版本；配置真机可达地址 |
| A2 改动面跨后端/小程序/教师端 | 中 | 状态机、DTO、附件绑定、发布与多页面联动 | 严格按 `A2_0_PHASE_ROADMAP.md` 前置阶段与验收门禁，禁止把后端状态机塞进页面开发 |
| 现有测试不覆盖新链路 | 中 | 130 项测试仅 V1.0+A1 配置/文件层；无学生七题型 MockMvc/附件绑定/发布测试 | 每阶段新增 JUnit/MockMvc + 隔离库真实 HTTP/DB 断言；保留 130 项回归 |
| 文件清理任务缺失 | 中 | 无 `@Scheduled`/cleanup；TEMP 无过期、PENDING_DELETE 仅再次 DELETE 重试 | A2-PRE-1 或独立维护项增加清理策略与测试 |
| 大文件/视频/音频弱网体验 | 中 | A1-2 仅有后端校验/本地存储，无小程序端上传下载验证 | A2-3 明确单文件/单题/单 record 上限，上传失败不丢作答，真机耗时/失败重试验收 |
| `main` 落后 15 个提交 | 低（流程风险） | `git rev-list --count main..HEAD` = 15 | 记录在案；A2 从 A1-3/A2-0 验收 HEAD 切分支；是否快进 `main` 由负责人决定 |

---

## 8. A2 推荐分支、集成顺序与独立集成阶段判断

1. **推荐基线**：`14ccf47f314d95e1f736094460dd9ea869bcf1a6`（A2-0 文档提交验收后以 A2-0 提交为新起点）。
2. **推荐开发分支**：`feature/v1.1-a2-student-exam`（尚未创建）。
3. **是否需要独立集成阶段**：**不需要合并型集成阶段**。所有验收提交已在单线历史中，无未整合功能分支；只需从验收 HEAD 切出 A2 分支即可。
4. **推荐开发/集成顺序**：
   - `A2-1` 五 Tab 主框架与首页（无后端改动）
   - `A2-2` 考试大厅与考试详情（无后端改动）
   - `A2-PRE-1` 七题型学生作答后端基础（A2-3 前置，纯后端；可与 A2-1/A2-2 并行，但 A2-3 前必须验收）
   - `A2-3` 七题型学生作答（小程序）
   - `A2-PRE-2 / A2-4A` 人工阅卷、成绩发布与学生结果脱敏后端（A2-4 前置，纯后端；可并行）
   - `A2-4` 交卷、人工阅卷、成绩发布（学生端 result/history/review + 如有需要 A2-4B 最小教师阅卷页）
   - `A2-5` 答题卡、恢复与历史详情（答题卡/恢复基础可提前到 A2-3，但需说明依赖；完整收尾在 A2-5）
5. **可选仓库动作**：经负责人确认可将 `main` 非破坏性快进到 A1-3/A2-0 验收提交；本阶段未执行。

详细每阶段目标/页面/API/后端改动/小程序改动/DB 迁移/测试/验收/依赖/不做事项见 `A2_0_PHASE_ROADMAP.md`。

---

## 9. A2-1 具体开发范围与开始前置条件

### 9.1 A2-1 开发范围摘要

- **页面**：新增 `pages/home/home`（首页 Tab）、`pages/learning-center/learning-center`（学习 Tab）、`pages/messages/messages`（消息 Tab，诚实空态）、`pages/profile/profile`（我的 Tab，真实 `/api/auth/me`+退出）、`pages/exam-calendar/exam-calendar`（日历入口）；`pages/hall/hall` 改为“考试”Tab 根页（保留现有列表作为基座）；保留 login/index 兼容重定向与现有 detail/answer/result/review/history 路径。
- **API**：复用 `POST /api/auth/login`、`GET /api/auth/me`、`POST /api/auth/logout`（小程序新增封装）、`GET /api/student/exams`、`GET /api/student/history`；**不调用未实现的 `/api/student/overview`**，首页/学习用现有接口真实客户端聚合，不造假数据/假红点。
- **后端改动**：无（若负责人要求单独 overview/消息/公告接口，另立后端任务）。
- **小程序改动**：`app.json` 原生 `tabBar` 5 项 + 5 组普通/选中 PNG 图标 + 新页面注册；`utils/auth.js`/`request.js` 统一 401 清会话+单次跳登录；`utils/api.js` 增 `getMe/logout`；新增页面与公共空态/错误/重试样式或组件；登录成功/`index` 跳转改为首页；保留旧页可达。
- **数据库迁移**：否。
- **测试/验收**：`node scripts/check-miniprogram.js`；开发者工具冷启动/五 Tab/登录过期 401/退出/旧入口兼容/无假数据；至少一台真机验证 tabBar 显示与安全区；`mvn test` 130 项回归；证据与提交完整。

### 9.2 A2-1 开始前置条件

1. 负责人验收 A2-0 审计文档与“前置后端阶段”路线图；
2. 负责人确认 A2-1 首页聚合方案（推荐现有 `exams + history` 客户端聚合，暂不新增 `/api/student/overview`）；
3. 确认从 A2-0 验收 HEAD 创建 `feature/v1.1-a2-student-exam`（或明确继续当前分支）；
4. 准备 5 组 Tab 图标 PNG 资源（或授权制作）；
5. 本地后端 8080、MySQL 可运行，微信开发者工具可打开 `easyexam-miniprogram`；真机演示需可达的网络地址（真机不能访问 `127.0.0.1`）；
6. 遵守：不新增依赖、不改数据库、不消耗已验收 A1/A0 成果、不造假数据、不提前进入 A2-2 页面。

---

## 10. A2 阶段路线图摘要

| 阶段 | 目标 | 主要范围 | 上游依赖 | DB 迁移 |
|---|---|---|---|---|
| **A2-PRE-1** | 七题型学生作答后端基础（前置，纯后端） | 扩展学生 DTO/保存请求与返回；FILL 自动判分；SHORT/MEDIA/CODE 保存与人工待阅卷状态；MEDIA 附件绑定；显式状态机写入（修复 `release_status` 默认 PUBLISHED）；旧三回归 | A2-0 验收（可与 A2-1/A2-2 并行） | 预计无需（复用 05/06 列/表；若补索引单独评审） |
| **A2-1** | 五 Tab 主框架与首页 | 原生 tabBar 5 项、首页/学习/消息/我的/考试日历、hall 作为考试 Tab、统一 401/会话、真实数据/诚实空态 | A2-0 验收 + 负责人确认首页聚合/图标 | 否 |
| **A2-2** | 考试大厅与考试详情 | 大厅筛选/分类页、详情升级、考试确认页、时间/状态/409 校验 | A2-1 | 否 |
| **A2-3** | 七题型学生作答 | answer 七题型容器、FILL 逐空、SHORT 文本、media-answer（上传/绑定/预览）、code-answer（纯文本不执行）、保存/恢复基础/失败保护/真机验收 | A2-PRE-1 + A2-2 | 否 |
| **A2-PRE-2 / A2-4A** | 人工阅卷、成绩发布与学生结果脱敏后端（前置，纯后端） | `ManualGradingService`、逐题打分/评语、完成判断、单份/批量发布、发布锁定、权限、学生 `result/history/review` 三态与脱敏、教师附件授权读取策略 | A2-PRE-1（可与 A2-3 并行） | 预计无需 |
| **A2-4** | 交卷、人工阅卷与成绩发布（学生端 + 最小教师闭环） | result/history/review 三态改造、未发布不泄露、发布后七题型详情/评语/附件；answer 交卷状态；如做 A2-4B 教师最小阅卷页 | A2-PRE-2/A2-4A + A2-3 | 否 |
| **A2-5** | 答题卡、恢复与历史详情 | 答题卡题型分组/状态/跳题；恢复/断网/草稿/计时校准；历史详情收尾与旧考试兼容；不同屏幕/键盘真机验收（答题卡/恢复基础可提前到 A2-3） | A2-3 + A2-4 | 否 |

---

## 11. 本阶段交付与停止条件

- 已新增本目录 8 份文档（仅 `docs/v1.1/a2-0/`），未触碰任何业务代码、配置、数据库迁移或业务数据；
- 文档提交信息：`docs: complete v1.1 a2-0 student audit`；提交前已执行 `git status --short`、`git diff --check`、`git diff --stat` 核对仅新增 `docs/v1.1/a2-0/`；提交后工作区 clean，无分支整合；
- **本阶段到此停止，等待负责人验收 A2-0；未进入 A2-1，未实现任何 A2 页面或后端改动。**

下一步需负责人拍板的事项：

1. 验收 A2-0 审计报告及 7 份专项文档；
2. 是否接受“A2-PRE-1 + A2-PRE-2/A2-4A”两个后端前置阶段；
3. A2-1 首页采用现有接口客户端聚合，还是单独立项新增 `/api/student/overview`；
4. A2 分支命名与是否将 `main` 快进到验收 HEAD；
5. 五 Tab 图标资源来源确认。