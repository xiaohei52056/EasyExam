# 考易通 EasyExam V1.1 A2-0 后端学生端接口与权限审计

> 审计范围：`easyexam-server/src/main/java/com/easyexam/**`、`easyexam-server/src/test/java/com/easyexam/**`、`database/01_schema.sql`～`06_v11_file_storage.sql` 与开发库只读查询。
> 审计方式：源码阅读 + 现有单元测试真实运行（`mvn -q -DskipTests=false test`）+ 只读 SQL；未修改任何 Java 代码、数据库结构或业务数据。
> 审计时间：2026-12-16。

---

## 1. 总览结论

- **V1.0 旧三题型（SINGLE/MULTIPLE/JUDGE）学生考试闭环完整可用**：登录 → 大厅 → 详情 → 开始/继续 → 恢复 → 保存 → 交卷/超时自动交卷 → 自动判分 → 成绩 → 历史 → 历史答题详情。
- **V1.1 七题型学生作答链路尚未实现**：学生 DTO、保存请求、保存服务、交卷阅卷、成绩返回、历史详情均未接入 FILL/SHORT/MEDIA/CODE。A1-1 只完成了题库领域模型/配置校验/快照字段，A1-2 只完成了通用文件上传/下载/删除（未与答题记录绑定），A1-3 只完成了教师端题库页面。
- **混合阅卷与成绩发布后端尚未实现**：数据库列与表已由 `database/05_v11_question_types_and_grading.sql` 建好，`ExamService.publish` 已统计 `manualQuestionCount/manualTotalScore`，但 `StudentExamService` 不写 `grading_status/release_status/subjective_score/released_at`，没有人工阅卷 Service/Controller，没有发布接口，学生成绩/历史/review 没有发布门槛与脱敏。
- 全量现有后端测试真实运行：**22 个测试类，130 tests，0 failures，0 errors，0 skipped（退出码 0）**（V1.0 44 + A1-1 29 + A1-2 57）；其中学生模块测试只覆盖旧三题型。

---

## 2. 认证与权限基线

| 项 | 实际实现 | 证据 |
|---|---|---|
| 登录接口 | `POST /api/auth/login`，请求 `{username,password}`，返回 token + `user{id,username,realName,role}` | `AuthController.login`、`LoginResponse` |
| 当前用户 | `GET /api/auth/me` | `AuthController.me` → `UserInfo` |
| 退出 | `POST /api/auth/logout` 直接返回成功；无服务端 token 黑名单 | `AuthController.logout` |
| 密码校验 | BCrypt | `SecurityConfig.passwordEncoder()`、`AuthService.login` |
| JWT | `JwtService` 解析/校验过期；默认有效期 `app.jwt.expire-minutes: 120`（可由环境变量覆盖）；未输出密钥 | `application.yml`、`JwtServiceTest` |
| 角色拦截 | `/api/student/**` 要求 `hasRole("STUDENT")`；`/api/subjects/**`、`/api/questions/**`、`/api/papers/**`、`/api/exams/**` 要求 TEACHER；`/api/files/**` 仅要求 authenticated；`/api/auth/login`、`/api/health/**`、swagger 放行 | `SecurityConfig.securityFilterChain` |
| 401 响应 | 无/空/无效/过期 token 由 Filter 返回 HTTP 401 `ApiResponse{code:401,message:"..."}`；Spring Security 未认证入口同样 401 | `JwtAuthenticationFilter.writeUnauthorized`、`RestAuthenticationEntryPoint` |
| 403 响应 | 角色不满足由 `RestAccessDeniedHandler` 返回 HTTP 403；Service 内 `requireStudent()` 也抛 403“仅学生可访问” | `RestAccessDeniedHandler`、`StudentExamService.requireStudent` |
| 静默删用户检查 | Filter 每次按 userId 查 `sys_user`，不存在/status!=1/role 为空返回 401 | `JwtAuthenticationFilter.doFilterInternal` |

---

## 3. V1.0 学生考试接口逐项审计

| 功能 | 实际接口 | Controller 方法 | Service 方法 | 请求/响应 DTO | 权限规则 | 当前状态与缺口 |
|---|---|---|---|---|---|---|
| 登录 | `POST /api/auth/login` | `AuthController.login` | `AuthService.login` | `LoginRequest` → `LoginResponse`（token + `UserInfo`） | `permitAll` | **已实现**；学生/教师共用登录；禁用账号 403、错误密码 401；无 refresh token、无改密接口 |
| 考试大厅列表 | `GET /api/student/exams?page=&size=` | `StudentExamController.exams` | `StudentExamService.listExams` | `PageResult<StudentExamSummary>`：`examId,title,paperTitle,subjectName,startTime,endTime,durationMinutes,totalScore,questionCount,examStatus,state,recordId,recordStatus,deadline,remainingSeconds` | ROLE_STUDENT；仅返回 `exam.status='PUBLISHED'` 的考试；`size` 服务端封顶 50；仅本人 `exam_record` | **已实现（旧三题型）**；无 `gradingStatus/releaseStatus` 字段；对进行中超时记录会在列表读取时自动交卷；不支持状态/关键词筛选（前端只能过滤当前页） |
| 考试详情 | `GET /api/student/exams/{examId}` | `StudentExamController.exam` | `StudentExamService.detail` | `StudentExamDetail`：含 `description`、`serverTime`（其余同 summary，无 recordId 以外新字段） | ROLE_STUDENT；DRAFT 考试且无本人记录返回 404；否则仅本人记录信息 | **已实现**；不下发题目/答案；不包含人工题数量/发布规则字段 |
| 开始/继续考试 | `POST /api/student/exams/{examId}/start` | `StudentExamController.start` | `StudentExamService.start` | 无请求体 → `StudentExamPaper` | ROLE_STUDENT；仅 PUBLISHED、时间窗口内；`uk_exam_record_student(exam_id,student_id)` 保证一人一卷；重复调用返回同一 IN_PROGRESS 卷 | **已实现（旧三题型）**；未开始/已结束/未发布关闭/已交卷/超时均 409；**未显式设置 `releaseStatus=NOT_READY`，依赖数据库默认 `PUBLISHED`（见第 6 节风险）** |
| 恢复答题 | `GET /api/student/exam-records/{recordId}` | `StudentExamController.paper` | `StudentExamService.paper` | `StudentExamPaper`：`recordId,examId,examTitle,paperTitle,startTime,deadline,serverTime,remainingSeconds,questionCount,answeredCount,unansweredCount,totalScore,status,questions[]`；`StudentPaperQuestion` 仅 8 字段：`questionId,type,content,options,score,sortOrder,selectedAnswer,answered` | ROLE_STUDENT；按 `id + student_id` 查询并 `FOR UPDATE`；非本人/不存在 404；已交卷/已超时 409 | **仅旧三题型**；不返回 `gradingMode/answerText/answerJson/attachments` 或 MEDIA/CODE 安全配置；仅读 `answer_record.answer` 作为 `selectedAnswer` |
| 保存答案 | `PUT /api/student/exam-records/{recordId}/answers` | `StudentExamController.saveAnswers` | `StudentExamService.saveAnswers` | `StudentAnswerSaveRequest{answers:[AnswerItem{questionId, answer(@Size max=255)}]}` → `StudentAnswerSaveResult{recordId,answeredCount,unansweredCount,answers:[StudentSavedAnswer{questionId,answer,answered}],serverTime}` | ROLE_STUDENT；`getRecordForUpdate` 本人行锁；仅 IN_PROGRESS 且未超时；超时自动交卷后 409；题目必须属于当前快照；单题不可重复；空串删除作答 | **仅旧三题型**；`StudentAnswerGrader.normalizeForSave` 只支持 SINGLE/MULTIPLE/JUDGE，新四题型传非空 `answer` 抛 400“题目类型不支持”，空串直接返回空；无 `answerText/answerJson/attachmentKeys` 字段，无附件绑定 |
| 答题卡 | 无独立后端接口 | — | — | 由 `GET /api/student/exam-records/{recordId}` 的 `questions[]` 与 `answeredCount/unansweredCount` 派生 | — | **无需新后端接口**；当前小程序答题卡从本地 `questions[].answered` 计算；新题型 `answered` 需后端统一口径 |
| 交卷 | `POST /api/student/exam-records/{recordId}/submit` | `StudentExamController.submit` | `StudentExamService.submit` | 无请求体 → `StudentResult`（旧 13 字段） | ROLE_STUDENT；本人记录行锁；已交卷幂等返回既有结果不重算；超时由 `now.isAfter(deadline)` 写入 TIMEOUT_SUBMITTED | **仅旧三题型**；`gradeAndSubmit` 对每道题调用 `StudentAnswerGrader.isCorrect`；新四题型 `canonical` 默认返回 null → 必然判错/未答；不写 `gradingStatus/releaseStatus/subjectiveScore` |
| 超时交卷 | 由 `paper/saveAnswers/result/history/listExams` 触发 `gradeAndSubmit(record, now, true)` | `StudentExamService.autoSubmitIfExpired` / `getRecordForUpdate` 后检查 `isExpired` | `gradeAndSubmit` | 同交卷 | 同上 | **仅旧三题型**；服务端 `Clock` 判定；`paper/save` 超时后抛 409“考试已超时，系统已自动交卷”；`history/listExams` 主动收敛；无新题型人工题状态处理 |
| 成绩查询 | `GET /api/student/exam-records/{recordId}/result` | `StudentExamController.result` | `StudentExamService.result` | `StudentResult{recordId,examId,examTitle,status,startTime,deadline,submitTime,objectiveScore,totalScore,correctCount,wrongCount,unansweredCount,questionCount}` | ROLE_STUDENT；非本人/不存在 404；IN_PROGRESS 且未超时 409“尚未交卷”；已超时先自动交卷 | **V1.0 旧形态**；无 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`；**无未发布脱敏**，交卷后直接返回 `totalScore` |
| 历史记录 | `GET /api/student/history?page=&size=` | `StudentExamController.history` | `StudentExamService.history` | `PageResult<StudentResult>`（字段同上） | ROLE_STUDENT；只查本人 `SUBMITTED/TIMEOUT_SUBMITTED`，`size` 封顶 50；进入时先收敛超时的 IN_PROGRESS 记录 | **V1.0 旧形态**；无发布状态/主观分/筛选参数；分页按 `submit_time desc, id desc` |
| 历史答题详情 | `GET /api/student/exam-records/{recordId}/review` | `StudentExamController.review` | `StudentExamService.review` | `StudentReviewDetail{recordId,examId,examTitle,studentName,totalScore,earnedScore,correctCount,wrongCount,unansweredCount,questionCount,submitTime,reviewStatus,questions[]}`；`StudentReviewQuestion{questionId,questionNo,questionType,questionContent,options,studentAnswer,correctAnswer,isCorrect,earnedScore,totalScore,analysis,answerStatus}` | ROLE_STUDENT；按本人 `student_id` 查询，非本人/不存在 404；`isReviewReady` 仅检查已交卷 + submitTime/汇总字段非空，否则 409“成绩尚未开放”；readOnly 事务，只读不重算 | **仅旧三题型**；未检查 `releaseStatus=PUBLISHED`；无 `answerText/answerJson/attachments/blankResults/gradingStatus/graderComment/gradedAt`；`StudentReviewQuestion` 字段均为旧结构 |

### 3.1 学生 DTO 真实字段（代码证据）

- `StudentPaperQuestion`：`questionId, type, content, options, score, sortOrder, selectedAnswer, answered`（8 字段；不含标准答案/解析/`gradingMode`/`answerConfig`/`answerText`/`answerJson`/`attachments`）。
- `StudentAnswerSaveRequest`：`answers[]`，`@NotEmpty`、`@Size(max=100)`；每项 `questionId @NotNull`、`answer @Size(max=255)`。
- `StudentSavedAnswer`：`questionId, answer, answered`。
- `StudentAnswerSaveResult`：`recordId, answeredCount, unansweredCount, answers, serverTime`。
- `StudentResult`：`recordId, examId, examTitle, status, startTime, deadline, submitTime, objectiveScore, totalScore, correctCount, wrongCount, unansweredCount, questionCount`。
- `StudentExamSummary` / `StudentExamDetail`：无 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`。
- `StudentReviewDetail` / `StudentReviewQuestion`：旧三题型字段，见上表。

---

## 4. 七题型在后端的当前支持边界（摘要，详见 QUESTION_AND_GRADING_AUDIT）

| 能力 | 当前状态 | 代码证据 |
|---|---|---|
| `QuestionType` / `GradingMode` | 已实现七种编码与 AUTO/MANUAL 绑定 | `question/domain/QuestionType.java`、`GradingMode.java` |
| 题库 `answerConfig` 白名单校验 | 已实现 | `AnswerConfigValidator`、`FillAnswerConfig`、`ShortAnswerConfig`、`MediaAnswerConfig`、`CodeAnswerConfig` |
| 试卷与考试发布快照 | 已扩展：`PaperSnapshotItem` 增加 `gradingMode`、`answerConfig`；`ExamService.publish` 写入 `paperSnapshot`、`manualQuestionCount`、`manualTotalScore`；旧 9 参构造器兼容 | `PaperSnapshotItem`、`ExamService.publish`、`ExamServiceSnapshotTest`、`PaperSnapshotCompatibilityTest` |
| 学生 DTO 暴露新题型字段 | **未实现** | `StudentPaperQuestion` 仅 8 字段 |
| 学生保存新题型答案 | **未实现** | `StudentAnswerGrader.normalizeForSave` default 抛 400；`StudentAnswerSaveRequest` 仅 `answer` |
| FILL 自动判分 | **未实现** | `StudentAnswerGrader.isCorrect` 仅处理 SINGLE/MULTIPLE/JUDGE；`canonical` default null |
| SHORT/MEDIA/CODE 人工题提交与待阅卷 | **未实现** | `StudentExamService.gradeAndSubmit` 无 MANUAL 分支，不写 `PENDING_MANUAL/GRADED_MANUAL` |
| 人工阅卷接口/发布接口 | **未实现** | 无 `ManualGradingService` / 无 `/api/grading/**`；`GradeController` 仅 V1.0 只读成绩管理、统计、CSV 导出 |
| 学生 review 七题型 | **未实现** | `StudentExamService.review` 只映射旧字段 |

---

## 5. 错误码、权限与测试覆盖审计

| 场景 | 真实 HTTP 状态 / 业务码 / 消息 | 处理位置 | 现有测试覆盖 | 结论 |
|---|---|---|---|---|
| 未登录/无 token | HTTP 401，`ApiResponse.code=401`，`RestAuthenticationEntryPoint`（“未登录或登录已过期”类文案） | `SecurityConfig` + `RestAuthenticationEntryPoint` | `JwtServiceTest` 覆盖 token 过期/解析；无 `/api/student/**` Controller Web 集成测试 | 已实现；A2 需补真实 HTTP 回归 |
| 无效/空 Bearer/过期 token | HTTP 401，`code=401`，消息“登录已过期，请重新登录”/“无效的登录凭证”/“账号不存在或已被禁用” | `JwtAuthenticationFilter.writeUnauthorized` | `JwtServiceTest.expiredTokenIsRejected`、`shortSecretIsRejected` | 已实现；缺少 MockMvc 401 断言 |
| 学生访问其他学生记录（paper/result/save/submit/review） | HTTP 404，`code=404`，消息“考试记录不存在” | `StudentExamService.getRecordForUpdate` 按 `id + student_id` 查询；`review` 按 `student_id` 查 | `StudentReviewServiceTest.otherStudentRecordIsReportedAsNotFound`（review）；其余接口仅静态代码，无专门单测 | 已实现（不泄露存在性）；A2 需补全接口专项测试 |
| 教师访问非本人考试/记录 | HTTP 404（`ExamService.getOwned` / `GradeService` 归属校验） | 教师模块 Service | A1/A0 既有测试与 V1.0 回归 | 已实现（教师模块，不是学生 API） |
| 考试未开始 | HTTP 409，`code=409`，“考试尚未开始” | `StudentExamService.start` | 未见直接单测 | 已实现 |
| 考试已结束 | HTTP 409，“考试已结束” | `StudentExamService.start` | `StudentExamTimeoutTest.startCapsDeadlineByExamEndTime` 覆盖 deadline 封顶；结束拦截无直接单测 | 已实现 |
| 考试未发布/已关闭 | HTTP 409，“考试未发布或已关闭”；DRAFT 详情且无记录返回 404 | `StudentExamService.start/detail` | 无直接单测 | 已实现 |
| 考试已交卷（继续答题/保存/开始） | HTTP 409：“本场考试已交卷” / “本场考试已交卷，答案已锁定” | `StudentExamService.paper/saveAnswers/start` | `StudentExamTimeoutTest` 覆盖提交幂等/超时；未交卷后再次 save 无直接单测 | 已实现 |
| 重复交卷 | HTTP 200，幂等返回既有 `StudentResult`，不重算、不改 `submit_time`（秒级截断） | `StudentExamService.submit` + `isSubmitted` | `StudentExamTimeoutTest.repeatedSubmitAfterTimeoutIsIdempotent`、`submitTimeIsTruncatedToSecondsAndIdempotent`；V1.0 Day3-F 18 项脚本 | 已实现 |
| 成绩未发布访问成绩/review | **未实现**：`StudentResult` 无 `releaseStatus`；`result` 直接返回分数；`review` 仅检查旧汇总字段是否非空 → 409“成绩尚未开放” | `StudentExamService.result/review/isReviewReady` | 无发布状态相关测试 | **缺失**，A2-4 必须补 |
| 文件无权访问（非本人/不存在/已删除/PENDING_DELETE） | HTTP 404，`code=404`，“文件不存在或无权访问”/“文件内容不存在或已失效”；删除已绑定文件 409“文件已被作答记录或题目引用，不能删除” | `FileStorageService.download/delete/prepareDelete` | `FileStorageServiceTest.otherStudentAndTeacherCannotDownloadOwnersFile`、`deletedOrPendingFileCannotBeDownloaded`、`deleteRejectsBoundMetadataWith409`、`deleteRejectsFileReferencedByAnswerAttachmentWith409`、`OwnerFileAccessPolicyTest` | 已实现（通用文件模块）；无答题附件绑定 API |
| 非法题型答案（旧三题型） | HTTP 400，`code=400`：单选“单选题答案必须是选项之一”、多选“多选题答案必须是选项之一”、判断“判断题答案只能是 T（正确）或 F（错误）” | `StudentAnswerGrader.normalizeForSave` | `StudentAnswerGraderTest.saveRejectsInvalidOptionAndInvalidJudgeValue` | 已实现 |
| 非法新题型答案 |  HTTP 400，`code=400`，“题目类型不支持”仅因未实现；非按新题型规则校验 | `StudentAnswerGrader.normalizeForSave` default 分支 | 无测试（仅旧三题型测试） | **未实现**，需按 FILL/SHORT/MEDIA/CODE 规则扩展 |
| 请求体参数校验（空答案/超 100 题/answer >255） | HTTP 400（`GlobalExceptionHandler` 统一转换 Bean Validation 与 `BusinessException`） | `StudentAnswerSaveRequest` + `GlobalExceptionHandler` | 无 `/api/student` MockMvc 集成测试；DTO 校验由既有架构统一处理 | 部分实现（旧字段限制）；新字段尚未定义 |
| 附件不存在或已删除（当附件接口使用） | 通用文件下载 404；`answer_attachment` 无绑定/查询 API | `FileStorageService.download/prepareDelete` | `FileStorageServiceTest`、`FileControllerTest` | 绑定与删除校验逻辑未实现，仅有表结构 |
| 重复提交/并发交卷 | 行锁 `SELECT ... FOR UPDATE` + 幂等返回；无重复评分 | `StudentExamService.getRecordForUpdate/submit` | `StudentExamTimeoutTest`；V1.0 Day3-F 幂等脚本 | 已实现（旧三题型） |

---

## 6. 关键代码风险与真实数据库证据

### 6.1 新记录状态默认值风险（高）

- `database/05_v11_question_types_and_grading.sql` 中：
  - `exam_record.release_status` 列默认值为 `'PUBLISHED'`（注释为兼容 V1.0 直插已交卷记录）；
  - 迁移脚本 6.3 仅把**迁移时已存在**的 IN_PROGRESS 记录回填为 `NOT_READY`；
  - `StudentExamService.start()` 新建 `ExamRecord` 时只设置 `status=IN_PROGRESS` 与各分数字段，**未显式设置 `gradingStatus=null` / `releaseStatus=NOT_READY`**；
  - `StudentExamService.gradeAndSubmit()` 提交时 **未设置** `gradingStatus`、`releaseStatus`、`subjectiveScore`、`releasedAt`、`releasedBy`。
- 结果：迁移之后新建的进行中记录默认落成 `release_status='PUBLISHED'`；纯客观新记录交卷后 `grading_status` 仍为 NULL（依赖后续人工/兼容逻辑），不符合 A0 设计要求“新建记录必须显式写值，不依赖默认”。
- 这是 A2-PRE / A2-4 前置必须修复的后端项，A2-0 只记录不修改。

### 6.2 现有开发库只读查询结果（2026-12-16）

```text
sys_user=3, subject=4, question=10, paper=4, paper_question=9,
exam=44, exam_record=48, answer_record=220, announcement=1,
file_object=0, answer_attachment=0

question 按 type/grading_mode：
  JUDGE    AUTO  2
  MULTIPLE AUTO  2
  SINGLE   AUTO  6

exam_record 按 status/grading_status/release_status：
  IN_PROGRESS       grading=NULL            release=NOT_READY   count=2
  SUBMITTED         grading=AUTO_COMPLETED  release=PUBLISHED   count=36
  TIMEOUT_SUBMITTED grading=AUTO_COMPLETED  release=PUBLISHED   count=10

answer_record 按 question_type/grading_status：
  SINGLE   AUTO_GRADED 124
  MULTIPLE AUTO_GRADED 48
  JUDGE    AUTO_GRADED 48

exam.manual_question_count > 0 的考试数：0
file_object=0；answer_attachment=0
exam_record.release_status 列默认值：PUBLISHED
answer_record.grading_status 列默认值：AUTO_GRADED
```

说明：开发库当前全部为 V1.0 旧三题型数据；A1 的迁移列/表已存在但没有新题型/附件/人工阅卷业务数据。A2-0 未写入任何数据库业务数据。

### 6.3 其他缺口

- `StudentExamService.saveAnswers` 在每次保存时对已存在记录把 `isCorrect=0`、`score=0` 重置；仅用于进行中保存，交卷时重算，旧流程可接受；扩展新题型时需确保不影响已保存的 `answer_text/answer_json` 与附件绑定。
- `StudentExamService.review` 注释称“成绩开放”，实际仅用旧汇总字段非空判断，未读 `release_status`；且对旧记录 `reviewStatus` 恒返回 `COMPLETED`。
- `StudentExamService.toResult` 把 `null` 分数转为 `BigDecimal.ZERO` / 计数转 `0`；A2-4 未发布脱敏必须改为原生可空返回（不能用 `@JsonInclude` 掩盖 Service 未脱敏）。
- `GradeController` 仅提供 V1.0 成绩列表/详情/统计/CSV（`grade` 包），不提供人工打分/发布接口。
- 学生接口测试全部是 Mockito 单元测试，没有 `MockMvc` 针对 `/api/student/**` 的 HTTP 集成测试；真实 HTTP 验证主要依赖 `scripts/verify-day2*.ps1` 等 V1.0 脚本（会写数据库，A2-0 未执行）。

---

## 7. 后端改动前置清单（A2 必须完成，A2-0 不实现）

1. **学生作答 DTO/保存扩展**：`StudentPaperQuestion` 增加 `gradingMode/answerText/answerJson/attachments` 与 MEDIA/CODE 安全配置子集；`StudentAnswerSaveRequest` 支持 `answerText/answerJson/attachmentKeys` 并按题型校验；`StudentSavedAnswer` 扩展；`StudentAnswerGrader` 支持 FILL 判分与新题型保存校验。
2. **交卷与状态机**：`StudentExamService.start/gradeAndSubmit` 显式写 `releaseStatus=NOT_READY`、`subjectiveScore=0`、`gradingStatus`（纯客观 `AUTO_COMPLETED` + `PUBLISHED` + `releasedAt=submitTime`；含人工题 `PENDING_MANUAL/COMPLETED` + `NOT_READY/READY`）；对已作答人工题写 `PENDING_MANUAL`，未作答人工题写 `GRADED_MANUAL(0分+系统评语)`。
3. **人工阅卷与发布**：新增 `ManualGradingService`（打分、重算、校验评语、权限/行锁/已发布 409）、发布接口（单份/批量）与教师成绩详情扩展；保证 A0 `MIXED_GRADING_DESIGN` 的可见性矩阵。
4. **学生结果脱敏**：`result/history/review` 根据 `releaseStatus` 显式置空分数/统计或 409；`StudentExamSummary` 增加可空 `gradingStatus/releaseStatus`。
5. **附件绑定**：`saveAnswers` 事务内校验并绑定 `attachmentKeys` 到 `answer_attachment`，更新 `file_object.status=BOUND/bound_record_id/bound_question_id`；校验本人 TEMP、类型、数量、单文件大小、单题合计 ≤60MB、单 record 合计 ≤200MB；对移除/替换附件处理解绑/清理规则。
6. **测试补齐**：七题型 DTO 安全断言（不泄露 `referenceAnswer/rubric`）、FILL 判分边界、人工阅卷、发布幂等与锁、未发布脱敏、附件越权/绑定/删除冲突、重复交卷幂等、旧快照兼容、V1.0 130 项回归。

---

## 8. 结论

- 现有后端是**稳定的 V1.0 三题型考试系统**，A1 层（题库领域/快照/文件基础）具备扩展基础；但不是“七题型学生考试系统”。
- A2 页面开发前必须先完成学生作答后端契约与 FILL 判分/附件绑定（建议 `A2-PRE-1`）；成绩发布与人工阅卷需要独立前置/后端基础（建议 `A2-4A` 或 `A2-PRE-2`），不能只靠小程序页面完成。
- 现有 130 项测试全部通过是必要回归基线，不足以证明七题型学生链路可用；A2 各阶段必须新增真实 HTTP + 数据库验收。