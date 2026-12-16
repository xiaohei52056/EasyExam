# 考易通 EasyExam V1.1 / A2-4 接口映射与字段契约

> 本阶段不改后端；以下均为真实已存在接口。统一响应 `{code,message,data}`；学生端 JWT `Authorization: Bearer <token>` 由 `utils/request.js` 注入；401 统一清会话并 `reLaunch` 登录页。

---

## 1. 页面 → 接口映射

| 页面 | 行为 | 接口 | 复用/新增 |
|---|---|---|---|
| `pages/result/result` | 加载考试成绩状态与分数；下拉刷新/重新进入重载 | `GET /api/student/exam-records/{recordId}/result` | 复用 `api.getResult` |
| `pages/result/result` | 已发布时补充试卷满分（满分展示） | `GET /api/student/exams/{examId}` | 复用 `api.examDetail`；失败降级不影响成绩展示 |
| `pages/learning-center/learning-center` | 成绩中心分页列表（10/页）、下拉刷新、加载更多 | `GET /api/student/history?page=&size=10` | 复用 `api.history` |
| `pages/score-detail/score-detail`（新增） | 单次成绩详情：状态、总分/满分、客观/主观分、题数、考试时间窗/提交时间 | `GET /api/student/exam-records/{recordId}/result` + 已发布时 `GET /api/student/exams/{examId}` | 复用，零新增后端接口 |
| `pages/score-detail/score-detail` | 已发布时进入历史答题详情 | `pages/review/review?recordId=` | 页面路由 |
| `pages/review/review` | 已发布逐题详情（七题型） | `GET /api/student/exam-records/{recordId}/review` | 复用 `api.getReview` |
| `pages/review/review` | MEDIA 附件鉴权下载 | `GET /api/files/{fileKey}`（Header 携带 JWT） | 新增前端封装 `api.downloadFile`，复用现有后端文件下载 |

**不新增后端接口、不改 Controller/Service/DTO/SecurityConfig。** `examDetail` 只用于已发布成绩的满分/时间窗补充，避免引入重复成绩详情接口。

---

## 2. `StudentResult`（result / history / submit）

真实字段：

| 字段 | 类型 | 说明 | A2-4 使用 |
|---|---|---|---|
| `recordId` | number | 考试记录 ID | 路由/防重/查看详情 |
| `examId` | number | 考试 ID | 补充 examDetail 满分与时间窗 |
| `examTitle` | string | 考试名称 | 卡片/结果页/详情页标题 |
| `status` | string | `SUBMITTED` / `TIMEOUT_SUBMITTED` 等 | 展示交卷状态 |
| `startTime` / `deadline` | string | 作答开始/截止时间 | result 可展示开始时间 |
| `submitTime` | string | 交卷时间 | 列表/结果页/详情页 |
| `questionCount` | number | 题目数量 | 详情页（后端提供） |
| `hasManualQuestions` | boolean | 是否含人工题 | 区分纯客观/混合；决定是否展示人工题得分 |
| `gradingStatus` | string | `PENDING_MANUAL` / `GRADING` / `COMPLETED` / `AUTO_COMPLETED` | 未发布分状态 |
| `releaseStatus` | string | `NOT_READY` / `READY` / `PUBLISHED` | 发布门禁 |
| `objectiveScore` | number \| null | 客观题得分；未发布 `null` | 仅已发布展示 |
| `subjectiveScore` | number \| null | 人工题得分；未发布 `null` | 仅已发布且含人工题展示 |
| `totalScore` | number \| null | 学生总分；未发布 `null` | 仅已发布展示 |
| `correctCount` / `wrongCount` / `unansweredCount` | number \| null | 对错统计；未发布 `null` | 仅已发布展示 |

**发布判定**：`releaseStatus === 'PUBLISHED' && totalScore !== null && totalScore !== undefined && totalScore !== ''`（与后端状态机一致，同时前端防御性判断）。若 `releaseStatus=PUBLISHED` 但分数异常缺失，保守按“成绩尚未开放”处理，不显示 0 分。

**未发布三分支**（无任何分数/统计）：

| 真实条件 | 状态码（前端） | 展示标签 | 标题/说明 |
|---|---|---|---|
| `hasManualQuestions=true` 且 `gradingStatus=PENDING_MANUAL` | `WAITING_MANUAL` | 待阅卷 | 等待教师阅卷；主观题需要教师评分，完成后才能查看成绩 |
| `gradingStatus=GRADING` | `GRADING` | 阅卷中 | 教师正在阅卷；部分主观题已评分，完成全部阅卷并发布成绩后才能查看 |
| `gradingStatus=COMPLETED` 或 `releaseStatus=READY` | `WAITING_RELEASE` | 待发布 | 阅卷已完成，等待成绩发布；教师尚未开放成绩，请稍后查看 |
| 其他/状态不完整 | `NOT_OPEN` | 成绩尚未开放 | 成绩尚未发布，请稍后查看（保守，不推测） |

**已发布两分支**：`hasManualQuestions === false` → `PUBLISHED_PURE`（纯客观状态 A）；`hasManualQuestions === true` → `PUBLISHED_MIXED`（混合状态 D）。

---

## 3. `PageResult<StudentResult>`（history）

- 请求：`GET /api/student/history?page={page}&size={size}`，`size` 使用 10，服务端封顶 50。
- 响应 `data`：分页对象含 `records[]`、页码、每页大小、总数（以真实返回为准）。前端按 `records.length` 累加、按 `recordId` 去重，依据分页响应计算是否还有下一页；若当前页为空或累计达到总数则 `hasMore=false`。
- 未发布记录**保留在列表**，不排除；`scoreText` 为空字符串，不将 `null` 转 0。

---

## 4. `StudentReviewDetail`（review，仅已发布）

- 未交卷：`409 尚未交卷`；未发布/评分中/待发布：`409 成绩尚未开放`；非本人/不存在：`404 考试记录不存在`；未登录 401；教师 403。
- 成功响应关键字段：

| 字段 | 说明 | A2-4 使用 |
|---|---|---|
| `recordId/examId/examTitle/studentName` | 基本信息 | Hero 概览 |
| `totalScore` | **试卷满分** | `earnedScore / totalScore 分` 的分母 |
| `earnedScore` | **学生最终得分** | 分子 |
| `correctCount/wrongCount/unansweredCount/questionCount` | 统计 | 概览 |
| `submitTime` | 交卷时间 | 概览 |
| `reviewStatus` | 真实返回 `COMPLETED`（不以它做发布判定） | 不用于门禁 |
| `gradingStatus/releaseStatus` | 发布状态；必须 `releaseStatus==='PUBLISHED'` 才渲染 | 前端二次门禁 |
| `subjectiveScore` | 人工题总分 | 可由后端提供时展示（本阶段概览沿用总分结构） |
| `questions[]` | `StudentReviewQuestion` | 逐题详情 |

### `StudentReviewQuestion`

| 字段 | 说明 |
|---|---|
| `questionId` / `questionNo` | 题目 ID / 序号 |
| `questionType` | `SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE` |
| `questionContent` | 题干 |
| `options` | `[{key,text}]`；客观选择/判断题使用 |
| `studentAnswer` / `correctAnswer` | 学生答案文本 / 标准答案文本（仅发布后返回） |
| `isCorrect` / `answerStatus` | 对错 / `CORRECT/WRONG/UNANSWERED` |
| `earnedScore` / `totalScore` | 题目得分 / 题目满分 |
| `analysis` | 题目解析 |
| `gradingMode` | `AUTO` / `MANUAL` |
| `answerText` | SHORT/MEDIA/CODE 的学生文本（MARKDOWN/代码按纯文本展示） |
| `answerJson` | FILL `{blanks:[{no,value}]}`；MEDIA `{attachmentKeys}`；CODE `{language}` |
| `blankResults` | FILL `[{no,studentValue,correct,acceptedAnswers[]}]` |
| `attachments` | MEDIA `[{fileKey,kind,originalName,contentType,sizeBytes}]`（无存储路径/上传者） |
| `gradingStatus` | `AUTO_GRADED` / `PENDING_MANUAL` / `GRADED_MANUAL` |
| `graderComment` / `gradedAt` | 教师评语 / 评分时间（仅人工题发布后） |

---

## 5. MEDIA 附件下载

- 前端新增 `api.downloadFile(fileKey)`：校验 `fileKey` 非空，`encodeURIComponent(fileKey)` 拼到 `/api/files/{fileKey}`，**不携带 URL token**，通过 `wx.downloadFile` 的 `header.Authorization = 'Bearer ' + token` 鉴权。
- 响应处理：
  - HTTP 200 → resolve `res.tempFilePath`；
  - 401 → 清会话并统一 `auth.handleUnauthorized()`；
  - 403 → 附件下载失败：无权访问该附件；
  - 404 → 附件不存在或无权访问；
  - 其他非 2xx/网络失败/超时 → 明确中文提示，临时路径不落库、不暴露。
- 下载成功：
  - IMAGE：页面内 `<image>` 显示下载后的临时路径，点击可 `wx.previewImage` 放大；
  - VIDEO：`wx.previewMedia`（存在时）播放；
  - DOC：`wx.openDocument`（showMenu）打开；
  - AUDIO：`wx.createInnerAudioContext` 播放，`onUnload` 销毁。
  - 不支持类型或 API 不可用时提示“当前环境不支持预览该类型附件，已下载到临时文件”。
- 下载失败：卡片内显示 `errorText` 并 `wx.showToast` 明确提示，按钮恢复可重试，不改变其他附件状态。
- 安全边界：附件列表只来自当前学生本人 review；不使用 `<image src="/api/files/...">` 或公共 URL 绕过 Header 鉴权；不展示 `storedPath`。

---

## 6. 错误码与页面处理

| HTTP/场景 | result | learning-center | score-detail | review |
|---|---|---|---|---|
| 401 | request.js 统一清会话并 reLaunch 登录页，页面静默停止 | 同左 | 同左 | 同左 |
| 403 | “无权查看该考试记录” + 返回大厅/成绩中心 | 列表加载失败错误态 + 重试 | 同 result + 返回成绩中心 | “无权查看该答题详情” + 返回成绩中心 |
| 404 | “考试记录不存在或无权访问” + 重试/返回 | 列表错误态 + 重试 | 同 result | 清空 review；“考试记录不存在或无权访问” |
| 409 | 展示后端消息（如“尚未交卷”）+ 重试/返回大厅 | 列表无特殊 409 | 展示后端消息；清空分数视图 + 返回 | **清空 review**；专属“成绩尚未开放”阻断卡（不渲染任何题目/答案/评语）+ 返回成绩中心/查看当前进度 |
| 网络错误/5xx | 错误卡 + 重试 | 首屏错误卡 + 重试；加载更多失败保留已加载记录并可重试 | 错误卡 + 重试 | 错误卡 + 重试 |
| 空数据 | — | 空态“暂无成绩记录” | — | “暂无可展示的题目” |