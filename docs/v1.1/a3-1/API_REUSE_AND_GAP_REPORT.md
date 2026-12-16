# EasyExam V1.1 / A3-1 API 复用与差距报告

- 复核时间：2026-12-17
- 复核基线：分支 `feature/v1.1-a2-student-exam`，HEAD `1e50a32d115167b6861fa2c984c61d0bbdadcb62`（与 A3-0 审计提交一致），工作区 clean
- 复核源码：`ManualGradingController`、`GradeController`、`GradingAttachmentController`、`ManualGradingService`、`GradeService`、`GradingScoreCalculator`、`GradeCsvExportService`、`GradeCsvWriter`、`GradingExamSummary`、`ExamRecordDetail`、`ExamRecordView`、`ExamRecordQuestion`、`ManualGradeRequest`、`BatchReleaseResult`、`ExamStatistics`、`StudentAttachmentView`；前端 `easyexam-web/src/api/grades.js`、`views/GradesView.vue`、`PaperView.vue`；A3-0 `API_INVENTORY.md`；历史真实 HTTP 脚本 `scripts/verify-v11-a2-pre-2-http.js`
- 结论：**现有后端接口覆盖 A3-1 全部核心业务能力，不需要修改后端业务代码、DTO、数据库迁移 01–07 或学生端。** 存在若干字段/筛选/批量语义差距，均可通过前端显式映射或逐项调用既有接口实现，不在前端伪造数据、不修改学生可见性规则。

## 1. 核心能力复核结果

| 业务能力 | 真实接口 | 复核结论 | A3-1 使用方式 |
|---|---|---|---|
| 待阅卷考试列表 | `GET /api/grading/exams` → `ApiResponse<List<GradingExamSummary>>` | 仅返回当前 JWT 教师的考试；只含有人工题的考试；统计从真实 `exam_record` 计算 | 工作台直接调用，无前端造数 |
| 学生答卷列表 | `GET /api/exams/{examId}/records`（`page,size,keyword,status,minScore,maxScore,sortBy,order,gradingStatus,releaseStatus`）→ `PageResult<ExamRecordView>` | 支持服务端分页、姓名/账号关键字、阅卷状态、发布状态筛选；仅考试归属教师可访问 | 答卷列表/发布中心调用；状态筛选映射到 `gradingStatus`/`releaseStatus` |
| 答卷详情 | `GET /api/exams/{examId}/records/{recordId}` → `ExamRecordDetail` | 返回冻结快照题目、标准答案（教师视角）、`answerText`、`answerJson`、`answerConfig`、附件元数据、逐题 `score`/`gradingStatus`/`graderComment`/`gradedAt`、整卷 `gradingStatus`/`releaseStatus`/`pendingManualCount`/`manualQuestionCount` | 逐题阅卷页直接读取，刷新即服务端状态 |
| MEDIA 附件 | `GET /api/grading/attachments/{fileKey}`（二进制流，教师授权） | 仅归属教师、已交卷、MEDIA 已绑定附件可读；匿名 401、学生 403、跨教师/未绑定/TEMP/非 MEDIA 404 | 前端通过封装函数携带 Bearer 获取 Blob，用 ObjectURL 预览/播放/下载；不改 URL、不猜 fileKey、不用学生 Token |
| 逐题评分 | `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`，请求 `ManualGradeRequest{score,comment}` → `ExamRecordDetail` | 仅 SHORT/MEDIA/CODE；服务端校验 `0..题分`、最多两位小数、评语 ≤1000、禁止 HTML/控制字符；已发布返回 409；重复相同评分幂等；返回最新整卷详情 | 保存成功后整体替换为服务端返回详情；失败保留输入并展示错误 |
| 阅卷完成 READY | 由服务端在全部人工题 `GRADED_MANUAL` 后设置 `gradingStatus=COMPLETED`、`releaseStatus=READY`，并在单份/批量发布前再次校验 | 前端不得自行把状态置为 READY，也不得仅靠前端计数判断可发布 | 仅展示服务端返回的 `gradingStatus`/`releaseStatus`；`READY` 标签与发布按钮严格由服务端字段驱动 |
| 单份发布 | `POST /api/exams/{examId}/records/{recordId}/release` → `ExamRecordDetail` | 仅 READY 可发布；未就绪 409；已发布幂等返回；发布后 `releasedAt`/`releasedBy` 由服务端写入；评分修改被 409 锁定 | 确认框展示学生、考试、最终成绩与可见性说明，成功后重新拉取服务端数据 |
| 批量发布 | `POST /api/exams/{examId}/release-results` → `BatchReleaseResult{examId,submittedCount,releasedCount,alreadyPublishedCount,skippedPendingCount,releasedRecordIds,alreadyPublishedRecordIds,skippedRecordIds}` | 单事务处理**整场考试全部已交卷记录**，不接收 recordIds；返回 released/already/skipped 明细 | 页面明确区分两种批量动作：①“批量发布选中（READY）”逐份调用单份发布接口并逐项展示成功/失败；②“发布本场全部 READY”调用真实批量接口并展示 released/already/skipped 明细 |
| 发布状态 | `gradingStatus` 枚举：`AUTO_COMPLETED` / `PENDING_MANUAL` / `GRADING` / `COMPLETED`；`releaseStatus` 枚举：`NOT_READY` / `READY` / `PUBLISHED` | `ExamRecordDetail` 与 `ExamRecordView` 均返回规范化后的状态；`IN_PROGRESS` 记录 `gradingStatus` 为空、`releaseStatus=NOT_READY` | 表单/表格按后端枚举显示，不自造改变业务含义的状态 |
| 成绩详情/列表/统计/导出 | `GET /api/exams/{examId}/records/{recordId}`、`GET /api/exams/{examId}/records`、`GET /api/exams/{examId}/statistics`、`GET /api/exams/{examId}/records/export` | 列表已支持 `gradingStatus`/`releaseStatus`；统计按 `GradeStatisticsCalculator` 现有口径；CSV 仍为 V1.0 固定 10 列 | 扩展 `GradesView` 展示与筛选；不改统计/CSV 后端逻辑 |

## 2. 已确认的接口差距与前端处理（均不阻断 A3-1）

| 编号 | 差距 | 证据 | 影响 | 前端处理（不伪造、不改后端） | 后续建议 |
|---|---|---|---|---|---|
| GAP-01 | `GradingExamSummary` 无 `subjectId`、无考试 `startTime`、无分页/筛选参数，仅返回 `subjectName`、`endTime` 与历史 `status` | `GradingExamSummary.java` 字段；`ManualGradingService.listGradingExams()` 返回完整 List | 工作台不能服务端分页/按开始时间筛选/按课程 ID 筛选 | 工作台对 `GET /api/grading/exams` 真实结果做客户端筛选与分页；课程按 `subjectName` 去重筛选；“考试时间”按 `endTime` 截止日期范围筛选并在界面标明“截止时间” | 如需服务端分页/开始时间筛选，可后续在 DTO 增加 `subjectId`/`startTime` 及 query 参数 |
| GAP-02 | 无考试级“阅卷工作台状态”字段，只有后端聚合计数 `pendingManualCount/gradingCount/completedCount/readyToReleaseCount/publishedCount/submittedCount` | `GradingExamSummary.java`、`ManualGradingService.listGradingExams()` | 需求要求 7 类阅卷状态标签 | 使用真实计数按固定映射派生展示状态（见下），不改变任何后端状态；全部 7 类选项均提供筛选：`暂无人工阅卷任务`（无已交卷记录）、`待阅卷`（仅有未开始评分记录）、`阅卷中`（存在部分评分/混合待阅）、`待发布`（全部阅卷完成且无已发布、存在 READY）、`部分发布`、`全部发布`，保留 `全部阅卷完成` 作为无 READY 时全部阅完的兜底显示 | 若需状态机单一事实源，可在后端返回聚合枚举 |
| GAP-03 | 批量发布 API 不支持选择 recordIds，且是整场考试单事务 | `ManualGradingService.releaseAll(Long examId)`；`BatchReleaseResult` 无请求体 | 无法用该接口精确发布“选中的多份 READY 答卷” | 选中批量：仅勾选 `releaseStatus=READY`，二次确认后逐份调用既有单份发布 API，逐项展示成功/失败并重新拉取列表；全场批量：单独按钮调用 `POST /release-results`，完整展示 `BatchReleaseResult` 的 released/already/skipped 明细 | 如需原子批量选择发布，可新增支持 recordIds 的接口 |
| GAP-04 | `ExamRecordView` 列表不含 `manualQuestionCount/manualTotalScore/pendingManualCount`，且 `subjectiveScore` 在 `PENDING_MANUAL` 时被规范化为 `0.00` | `GradeService.toView()`、`ExamRecordList` 相关 DTO | 若直接展示会把未评分显示成 0 分，且列表无法显示人工题总分 | 列表在 `IN_PROGRESS`/`PENDING_MANUAL` 时人工评分列显示 `—`，总分仅在服务端 `gradingStatus=COMPLETED`/`AUTO_COMPLETED` 且非空时显示；完整进度与人工满分从 `ExamRecordDetail`/`GradingExamSummary` 读取 | 列表可补 `manualQuestionCount` 等字段以便更精确进度 |
| GAP-05 | `ExamRecordDetail.subjectiveScore` 在无人工评分时返回 `0.00`；`totalScore` 在待阅卷时仍可能是客观题过程分（如 30.00） | `GradeService.detail()` 默认值；A2-PRE-2 HTTP 记录 30+0=30、`PENDING_MANUAL` | 学生端未发布已隔离为 null，但教师端若直接显示会被误读为最终分 | 教师详情中：已评人工题数 = `manualQuestionCount - pendingManualCount`；已评 0 题时人工评分显示 `—`；`gradingStatus` 非 `COMPLETED`/`AUTO_COMPLETED` 时总分显示 `—` 并提示“未完成阅卷”；READY/PUBLISHED 状态只取自服务端字段 | 教师详情可增加 `finalScore`/`gradedManualCount` 语义字段 |
| GAP-06 | `ExamRecordQuestion` 未提供历史评语列表，仅有当前 `graderComment` 与 `grading_audit` 后台审计表（无教师端查询接口） | `ExamRecordQuestion.java`、`GradingAudit` 无查询 Controller | 需求“历史评语（如果 API 提供）”只能显示当前评语 | 显示当前评语、评分时间、评分人 ID；文档记录历史评语接口缺失 | 后续可提供脱敏审计历史接口 |
| GAP-07 | `ExamRecordQuestion` 无独立 CODE 语言字段；语言位于 `answerJson.language`（学生提交）与 `answerConfig.languages`（题目允许列表） | `ExamRecordQuestion.java`、`PaperSnapshotItem`、学生保存协议 | 需展示编程语言 | 优先显示 `answerJson.language` 对应中文名，其次“未选择/未配置”；同时展示题目允许语言列表；只读文本、不执行 | 可补 `language` 顶层字段（非必需） |
| GAP-08 | CSV 导出接口不接受 `gradingStatus`/`releaseStatus` 过滤参数，CSV 固定列不含阅卷/发布状态 | `GradeController.export()` 签名；`GradeCsvWriter.HEADER` | 从成绩页按阅卷/发布状态筛选后导出，导出文件与当前筛选的行范围可能不同；CSV 总分取 `totalScore` 原始字段（`IN_PROGRESS` 为空） | `GradesView` 导出只沿用后端支持的 keyword/status/minScore/maxScore/sortBy/order；界面保留说明；验收时校验 CSV 与后端同一查询口径的记录一致，不伪称 CSV 含发布状态列 | 在后续后端阶段为导出增加 grading/release 参数及列（需兼容旧格式评估） |
| GAP-09 | `ExamStatistics` 只按现有口径统计：`submitted` 且 `totalScore` 非空的记录（含未发布/待阅卷过程分），不区分待阅卷/READY/PUBLISHED，也没有发布状态过滤 | `GradeStatisticsCalculator`；`ExamStatistics.java` | 统计数字对“仅已发布成绩”的直觉口径可能不同 | 统计面板按真实接口数据显示，并明确说明口径；不改后端；验收确认统计接口与数据库/列表口径一致；学生端发布前隔离由既有学生接口保证 | 后续可增加发布维度统计/筛选 |
| GAP-10 | `GradingAttachment` 只返回二进制流；文件类型/名称取详情中的 `StudentAttachmentView`；无显式 `download` 参数 | `GradingAttachmentController`、`StudentAttachmentView` | 前端需自行按 blob 类型展示 | 用详情元数据（`kind/originalName/contentType/sizeBytes`）判别图片/音频/视频/文档；统一通过授权接口获取 Blob 后预览/播放/下载；失败显式报错 | 非阻断 |

## 3. 权限与安全复核

- `ManualGradingController` 与 `GradeController` 均依赖 JWT 当前教师；`ManualGradingService.requireTeacher()` 限制 TEACHER，`requireOwnedExam()` 对不存在/非本人统一 404，避免枚举。
- `GET /api/grading/attachments/{fileKey}` 走 `ReviewAttachmentAccessService`：仅当前教师本人考试、已交卷、MEDIA 绑定附件可读；TEMP/DELETED/未绑定/跨教师/非 MEDIA 均 404。
- `ManualGradeRequest` 以 `@JsonAnySetter` 拒绝未知字段，防止前端传入成绩/状态篡改；评语做 HTML/控制字符校验。
- 评分/发布事务对 `exam_record` 行加 `SELECT ... FOR UPDATE`（`READ_COMMITTED`），评分全量重算、重复相同评分幂等、修改写 `grading_audit`；发布后评分修改 409。
- 学生端 `result/review/history` 在未发布时不返回任何分数字段（A2-PRE-2 HTTP 79/79 已覆盖，本次验收再次回归）。

## 4. 结论

- **A3-1 无需后端代码、数据库迁移或学生端修改。**
- 前端将新增 5 个 API 封装函数（`listGradingExams`、`gradeAnswer`、`releaseExamRecord`、`releaseExamResults`、`getGradingAttachment`），复用现有 axios `http`（自动携带 Bearer、统一错误与 401 跳转）。
- 所有真实 API 数据展示均遵守“空值不伪装 0 分、未发布不向学生暴露、READY 与锁定以服务端字段为准、批量结果逐项展示”的原则。