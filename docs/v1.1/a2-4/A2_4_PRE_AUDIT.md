# 考易通 EasyExam V1.1 / A2-4 执行前审计报告

- 阶段：V1.1 / A2-4「学生成绩结果与详情页面」
- 审计日期：2026-12-16
- 分支：`feature/v1.1-a2-student-exam`
- 开工基线 HEAD：`51e80cbbba6451b5d6e8643bbc91fb84235bf1c4`（工作区 clean）
- 上游基线：A2-1、A2-2、A2-3、A2-PRE-1、A2-PRE-2 均 PASS
- 审计方式：只读核对 A2-0/A2-PRE-1/A2-PRE-2/A2-1~A2-3 文档、小程序现有页面与工具层、后端学生 Controller/Service/DTO、A2-PRE-2 真实 HTTP 证据，并对本机 8080 后端做只读 HTTP 字段核对；未修改后端与数据库结构。

---

## 1. 审计资料

| 资料 | 关键结论 |
|---|---|
| `docs/v1.1/a2-pre-2/A2_PRE_2_ACCEPTANCE.md` | 状态机：纯客观 `AUTO_COMPLETED/PUBLISHED`；混合交卷 `PENDING_MANUAL/NOT_READY`；部分评分 `GRADING/NOT_READY`；全部人工题完成 `COMPLETED/READY`；发布 `PUBLISHED`。未发布 result/history 分数与计数为 `null`、review 409；发布后可见。 |
| `docs/v1.1/a2-pre-2/A2_PRE_2_API_CONTRACT.md` / HTTP 证据 | 学生 result/history/review 真实字段与 79/79 真实 HTTP 结论。 |
| `docs/v1.1/a2-pre-1/A2_PRE_1_API_CONTRACT.md` | `StudentResult`、`StudentReviewDetail`、`StudentReviewQuestion` 安全白名单、七题型 review 结构、MEDIA 附件 `fileKey` 二次鉴权、404/409 语义。 |
| `docs/v1.1/a2-0/A2_0_STUDENT_MINIPROGRAM_AUDIT.md`、`A2_0_BACKEND_API_AUDIT.md` | 旧版 result/review/history 仅三题型、无下载封装、无发布三态；A2-4 需接入发布隔离与七题型详情。 |
| `docs/v1.1/a2-1/A2_1_ACCEPTANCE.md`、`a2-2/A2_2_ACCEPTANCE.md`、`a2-3/A2_3_ACCEPTANCE.md` | 五 Tab（含学习中心）、旧 result/review/history 兼容、A2-3 待阅卷结果页与评分隔离已有基础。 |
| `docs/v1.1/STUDENT_MINIPROGRAM_PAGE_PLAN.md` | 学习 Tab 为 `pages/learning-center/learning-center`，成绩详情作为普通子页面；继续沿用现有视觉规范。 |
| 小程序源码 | `utils/api.js`、`utils/request.js`、`utils/auth.js`、`utils/format.js`；`pages/result/*`、`pages/review/*`、`pages/learning-center/*`、`pages/history/*`；`app.json`、`app.wxss`。 |
| 后端源码 | `StudentExamController`、`StudentExamService`、`StudentResult`、`StudentReviewDetail`、`StudentReviewQuestion`、`StudentExamDetail`、`PageResult`、`FileController`、`OwnerFileAccessPolicy`。 |
| 真实后端只读核对 | 使用演示学生账号读取现有 record 700 / 703 / 704 的 result/review；使用克隆学生 `a2pre2_student4` 读取 record 703 七题型真实 review 响应（未输出任何密码/Token）。 |

---

## 2. 任务书“审计必须回答”逐项结论

### 2.1 `result` 页面目前调用哪个接口？
- `pages/result/result.js`：`api.getResult(recordId)` → `GET /api/student/exam-records/{recordId}/result`（学生 JWT，服务端校验记录归属与状态）。
- 现有页面只识别 `releaseStatus === 'PUBLISHED' && totalScore != null`，未细分“等待阅卷 / 阅卷中（部分评分）/ 阅卷完成待发布”；错误态无明确 403/404/409 分支；无单次成绩详情入口。

### 2.2 成绩中心目前调用哪个接口？
- `pages/learning-center/learning-center.js`：`api.history(1, 3)` → `GET /api/student/history?page=1&size=3`，前端又 `.slice(0, 3)`；仅展示最近 3 条，无真实分页、加载更多和下拉刷新数据重取；点击记录统一进入 `pages/result/result?recordId=...`。
- `pages/history/history.js`：`api.history(1, 30)`，单页 30 条无分页。本阶段保留该页面兼容，不把它另建为重复成绩中心；成绩中心落在学习 Tab `pages/learning-center/learning-center`。

### 2.3 `history` 接口是否返回已发布成绩？
- 返回。`GET /api/student/history?page=&size=` 返回 `ApiResponse<PageResult<StudentResult>>`，其中 `records[]` 按 `submitTime desc, id desc` 排序。
- 已发布记录 `releaseStatus=PUBLISHED` 且 `totalScore/objectiveScore/subjectiveScore/correctCount/wrongCount/unansweredCount` 为真实数值；
- 未发布记录仍出现在列表中，但上述分数字段为 `null`，同时带 `gradingStatus/releaseStatus/hasManualQuestions` 用于区分状态。

### 2.4 `review` 接口发布前是否返回 409？
- 是。`StudentReviewService` / `StudentExamService.review` 要求本人记录已交卷且 `releaseStatus=PUBLISHED`；未交卷返回 `409 尚未交卷`，已交卷但未阅卷/评分中/READY 未发布返回 `409 成绩尚未开放`，响应 `data=null`，不返回题目/答案/解析/评语。
- 非本人或不存在记录返回 `404 考试记录不存在`；未登录 401；教师访问 `/api/student/**` 403。

### 2.5 `review` 发布后是否返回人工题评分、评语、标准答案？
- 是。仅发布后 `GET /api/student/exam-records/{recordId}/review` 返回：
  - `StudentReviewDetail`：`totalScore`（试卷满分）、`earnedScore`（学生最终得分）、`correctCount/wrongCount/unansweredCount/questionCount/submitTime`、`reviewStatus`（实际返回 `COMPLETED`）、`subjectiveScore/gradingStatus/releaseStatus`、`questions[]`。
  - `StudentReviewQuestion`：题目题干/选项/`studentAnswer`/`correctAnswer`/`isCorrect`/`earnedScore`/`totalScore`/`analysis`/`answerStatus`/`gradingMode`/`answerText`/`answerJson`/`attachments`/`blankResults`/`gradingStatus`/`graderComment`/`gradedAt`。
  - 真实抽查 record 703（混合七题型）返回人工题 `earnedScore/graderComment/gradedAt/correctAnswer`、FILL `blankResults`、MEDIA 附件元数据（`fileKey/kind/originalName/contentType/sizeBytes`）、CODE `answerJson.language` 与完整代码文本；`releaseStatus=PUBLISHED`。

### 2.6 学生接口是否会泄漏教师阅卷字段？
- 未发布阶段：result/history 除 `gradingStatus/releaseStatus/hasManualQuestions` 外，所有分数与对错计数为 `null`；review 直接 409，无题目答案、无评语、无评分规则。
- 已发布阶段：review 中学生可见的评分与评语是产品要求的成绩反馈（人工得分、教师评语、参考答案/解析）；响应不包含 `gradedBy`、评分审计、内部 rubric、`referenceAnswer` 原字段、附件 `storedPath`/上传者/存储桶等内部字段（附件仅白名单投影）。
- 前端仍做二次防线：仅当 `releaseStatus === 'PUBLISHED'` 且 `review.releaseStatus === 'PUBLISHED'` 时渲染成绩/详情；装饰层只按白名单挑字段生成视图模型，未发布状态分数文案全部为空，不透传原始分数对象。

### 2.7 分数、题目满分、题目类型、人工评分状态的真实字段名称？
- 考试级（`StudentResult`）：`totalScore`（学生总分，未发布 null）、`objectiveScore`、`subjectiveScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount`、`hasManualQuestions`、`gradingStatus`（`PENDING_MANUAL/GRADING/COMPLETED/AUTO_COMPLETED`）、`releaseStatus`（`NOT_READY/READY/PUBLISHED`）。
- 成绩详情/复盘概览（`StudentReviewDetail`）：`totalScore` = **试卷满分**；`earnedScore` = **学生最终得分**；`subjectiveScore`；`gradingStatus/releaseStatus/reviewStatus`；`submitTime`。
- 逐题（`StudentReviewQuestion`）：`questionType`（`SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE`）、`totalScore` = **题目满分**、`earnedScore` = **题目得分**、`isCorrect`、`answerStatus`（`CORRECT/WRONG/UNANSWERED`，以真实响应为准）、`gradingMode`（`AUTO/MANUAL`）、`gradingStatus`（`AUTO_GRADED/PENDING_MANUAL/GRADED_MANUAL`）、`graderComment`、`gradedAt`。
- 标注：`StudentReviewDetail.totalScore` 与 `StudentResult.totalScore` 同名不同义（前者满分、后者得分），前端必须在独立装饰函数中消费，不得混用。

### 2.8 纯客观题考试和含人工题考试的响应结构是否一致？
- `StudentResult` 结构一致（同一 DTO）。纯客观题：`hasManualQuestions=false, gradingStatus=AUTO_COMPLETED, releaseStatus=PUBLISHED, subjectiveScore=0`，`totalScore` 等数值直接可见；含人工题未发布：`hasManualQuestions=true, releaseStatus=NOT_READY`，分数字段为 `null`；已发布：`hasManualQuestions=true, gradingStatus=COMPLETED, releaseStatus=PUBLISHED`，`subjectiveScore` 含人工题得分。
- `StudentReviewDetail` / `StudentReviewQuestion` 结构一致；旧 V1.0 记录缺少新字段时后端补默认值（如 `gradingMode` 推导、`attachments=[]`、`blankResults=null`、`graderComment=null`）。
- `StudentExamDetail` 为考试详情原有结构，含 `totalScore`（试卷满分）、`startTime/endTime`（考试时间窗）、`title`、`questionCount`。

### 2.9 是否需要新增成绩详情接口？
- **不需要新增后端接口，也不修改后端**。最小复用方案：
  1. `GET /api/student/exam-records/{recordId}/result`：成绩状态、总分、客观/主观分、题目数量、交卷时间、发布状态唯一来源；
  2. `GET /api/student/exams/{examId}`：仅在 result 已判定已发布后调用，补充试卷满分（`totalScore`）与考试时间窗（`startTime/endTime`）；失败（非 401）时降级不展示满分/时间窗，不影响成绩有效性且绝不伪造；
  3. `GET /api/student/history?page=&size=`：成绩中心分页列表；
  4. `GET /api/student/exam-records/{recordId}/review`：历史答题详情（七题型），发布门禁 409；
  5. `GET /api/files/{fileKey}`（携带 `Authorization`）：MEDIA 附件鉴权下载，现有 `OwnerFileAccessPolicy` 仅上传者本人可读；附件 `fileKey` 只来自本人已发布 review 的绑定附件列表，不拼接公共 URL、不暴露存储路径。
- 现有 API 不提供 `releasedAt` 与列表级“单条试卷满分”：本阶段不在列表伪造满分、不展示发布日期，仅展示后端真实提供的字段（在 `A2_4_LIMITATIONS.md` 记录）。

---

## 3. 现有页面与后端能力差异清单

| 区域 | 现状 | A2-4 需要补齐 |
|---|---|---|
| `result` | 仅区分已发布/未发布；未发布仅读 `format.scoreState`；无细分“阅卷中/待发布”；无成绩详情入口；无重试；错误仅文字；`onLoad` 加载 | 四状态（A 纯客观已发布 / B 待阅卷含部分评分 / C 阅卷完成待发布 / D 混合已发布）；未发布绝对不渲染任何分数/统计/详情入口；重新进入重载；403/404/409 受控；按钮防重；返回大厅/成绩中心/查看成绩详情/查看答题详情 |
| `learning-center` | 只拉最近 3 条；无分页/加载更多；未展示已发布具体分数；点击统一 result | 真实分页（10/页）与加载更多、下拉刷新、空/错/重试/分页失败；保留未发布记录并区分待阅卷/阅卷中/待发布；已发布显示真实 `totalScore`；已发布点击进 `score-detail`，未发布点击进 `result`；保留原有学习入口 |
| `score-detail`（新增） | 不存在 | 已发布：考试名称、考试时间窗、提交时间、总分/满分、客观题得分、人工题得分（含人工题时）、题目数量、发布状态、查看历史答题详情、返回成绩中心；未发布：成绩尚未开放 + 对应待阅卷/阅卷中/待发布状态，无任何分数/分项；直接访问未授权/不存在/未交卷按后端响应处理；重新进入重载 |
| `review` | 仅三题型；`numberText(null)` 回落 `'0'`；409 错误未清空旧 review；无教师评语/人工得分/FILL 逐空/MEDIA 附件/CODE 代码块；返回历史页 | 七题型独立展示；FILL 逐空对应；SHORT/MEDIA/CODE 人工得分/评语/参考答案/解析；MEDIA 附件仅展示绑定元数据并经鉴权下载/预览/明确失败提示；CODE 纯文本保留换行缩进且不执行；409 清空 review 且整页不渲染旧数据；返回成绩中心 |
| `utils/api.js` | 有 `getResult/getReview/history/examDetail/uploadFile`，无鉴权下载封装 | 新增 `downloadFile(fileKey)`：`wx.downloadFile` + `Authorization` 头 + HTTP 状态校验 + 401 统一处理 + 明确错误文案；不拼接 URL token |
| 公共逻辑 | `format.js` 保留兼容 | 新增 `utils/score.js` 纯函数装饰层：状态判定、结果/列表/详情/七题型 review 视图模型、附件元数据格式化；便于自动化测试与防止未发布泄漏 |

---

## 4. 后端只读核对发现（不改业务规则）

1. 真实 `review` 的 `reviewStatus` 为 `COMPLETED`（旧文档示例中曾写 `PUBLISHED`），前端不依赖该字段判断是否已发布，改用 `releaseStatus === 'PUBLISHED'`。
2. 真实 `StudentReviewDetail.totalScore` 是试卷满分、`earnedScore` 是学生总分；`StudentResult.totalScore` 是学生总分。前端已按上下文区分。
3. `StudentResult` 没有 `releasedAt`，也没有试卷满分字段；通过已有 `GET /api/student/exams/{examId}` 补充满分与考试时间窗，未新增接口。
4. `GET /api/files/{fileKey}` 为上传者本人策略，学生本人 MEDIA 附件可带 JWT 下载；其他学生/教师访问 404，教师阅卷走独立 `/api/grading/attachments/{fileKey}`，本阶段不扩大通用文件访问策略。
5. 未发现需要修改已验收后端业务规则的缺陷。

---

## 5. 审计结论

- 现有 result/history/review 与 examDetail 接口足够支撑 A2-4 四个页面，**后端零修改、数据库 01–07 迁移零修改**。
- 需要新增 1 个前端页面 `pages/score-detail/score-detail`，升级 `result`、`learning-center`、`review` 三个页面及 `utils/api.js`、`app.json`，并新增公共工具 `utils/score.js`。
- 测试数据侧可在开发库用新账号/新考试构造四状态与七题型夹具，不修改或删除既有 A2-1~A2-PRE-2 证据记录。