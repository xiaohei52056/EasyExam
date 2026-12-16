# EasyExam V1.1 / A3-0 API 清单与覆盖核查

- 基线：`a5e02ea0bbe768f442d6b59e3a71bafc10b738f2`
- 统计：**11 个 Controller，48 个 HTTP 端点**（不含 springdoc 的 `/v3/api-docs`、`/swagger-ui/**`）
- 统一包装：成功 `ApiResponse<T>{code:0,message:"OK",data:T}`；失败由 `GlobalExceptionHandler` 统一输出对应 HTTP 状态与 `{code,message,data:null}`。文件下载为二进制流（非 JSON）。
- 权限：`PUBLIC` = 匿名允许；`AUTH` = 已认证任意角色；`TEACHER` = `ROLE_TEACHER`；`STUDENT` = `ROLE_STUDENT`。
- 测试覆盖缩写：
  - **M** = 已由 `mvn test`（31 suites / 236 tests，2026-12-17 复跑通过）覆盖或相关服务单测/安全测试覆盖；
  - **H-1** = A1-3 真实 HTTP 35/35 + 浏览器/前端 53 tests；**H-P1** = A2-PRE-1 真实 HTTP；**H-P2** = A2-PRE-2 真实 HTTP 79/79；**H-23** = A2-3 HTTP 59/59；**H-24** = A2-4 HTTP 62/62；**H-25** = A2-5 HTTP 63/63；
  - **D2/D3** = Day 2 / Day 3 阶段真实 HTTP/安全回归脚本证据；
  - **UI-25** = A2-5 真实 DevTools 主流程 20/20 + 四档尺寸回归；**UI-24** = A2-4 DevTools 四页成绩/历史验收；**UI-21/22** = A2-1 五 Tab/首页与 A2-2 大厅/详情/确认 DevTools 验收；**UI-13** = A1-3 真实浏览器题库管理验收；
  - **—** = 无独立自动化证据，仅有代码/静态核实或仅作为回归组成部分。

  说明：H-22 为 A2-2 HTTP 验收；所有 `UI-xx` 均为微信开发者工具模拟器，不是真机。

> 重要：多数 H-xx 是连接本机 `easyexam` 开发库或隔离本地库的真实 HTTP，不是公网、HTTPS、真机或生产库验证。

## 1. 健康检查与认证（5）

| # | 方法与路径 | 权限 | 请求 | 响应 | 主要错误码 | 页面 / 调用方 | 测试覆盖 |
|---:|---|---|---|---|---|---|---|
| 1 | `GET /api/health` | PUBLIC | 无 | `{app,version,serverTime,...}`（实际返回 3 字段级对象，含 `0.3.0-day2`） | 200 | 教师端工作台 `stores/app.js` | 本地未鉴权探测 200；D2 |
| 2 | `GET /api/health/db` | PUBLIC | 无 | `{db,version,current_user_name,status}` | 200 / 503（数据库不可用） | 教师端工作台 | 本地未鉴权探测 200（**信息暴露风险 P1-06**） |
| 3 | `POST /api/auth/login` | PUBLIC | `LoginRequest{username,password}` | `LoginResponse{token,expiresIn,user:UserInfo}` | 400 参数；401 账密错误；403 账号禁用/角色无效 | 教师端登录页；小程序登录页 | M；H-1/H-P1/H-P2/H-25；D2 安全 |
| 4 | `GET /api/auth/me` | AUTH（实际返回当前角色） | Bearer Token | `UserInfo` | 401 Token 缺失/过期 | 教师端 auth store；小程序 `profile` | M；D2；H-25；小程序 A2-1 |
| 5 | `POST /api/auth/logout` | AUTH | Bearer Token | `Void`（无状态，仅返回成功；客户端丢弃 Token，服务端不吊销） | 401 | 教师端 `App.vue`；小程序 `profile` | D2；小程序 A2-1；注意无 Token 黑名单 |

## 2. 课程、题库、试卷、考试（教师端，22）

| # | 方法与路径 | 角色 | 请求 | 响应 | 主要错误码 | 页面 / 调用方 | 测试覆盖 |
|---:|---|---|---|---|---|---|---|
| 6 | `GET /api/subjects` | TEACHER | 分页/筛选 query（关键词、状态等） | `PageResult<SubjectView>` | 400；401；403 | `SubjectView`、`QuestionView`、`PaperView`、`ExamView` 下拉 | D1；H-1（课程列表） |
| 7 | `POST /api/subjects` | TEACHER | `SubjectRequest` | `SubjectView` | 400 参数/重名；401；403；409 冲突 | `SubjectView` 新增 | D1；H-1 |
| 8 | `GET /api/subjects/{id}` | TEACHER | 路径 id | `SubjectView` | 404；401；403 | **无前端调用**（保留详情接口） | M/—（无独立前端证据） |
| 9 | `PUT /api/subjects/{id}` | TEACHER | `SubjectRequest` | `SubjectView` | 400；404；409 | `SubjectView` 编辑 | D1；H-1 |
| 10 | `DELETE /api/subjects/{id}` | TEACHER | 路径 id | `Void` | 404；409 已被引用/关联 | `SubjectView` 删除 | D1；H-1 |
| 11 | `GET /api/questions` | TEACHER | 分页 + 课程/题型/状态/关键词 | `PageResult<QuestionView>` | 400；401；403 | `QuestionView`、`PaperView` 选题（仅前 100 条，见 P2-05） | M；H-1；H-1 HTTP 35/35；Vitest 53 |
| 12 | `POST /api/questions` | TEACHER | `QuestionRequest`（含七题型 `answerConfig`/`options`/`answer`/`analysis`/`score`/`gradingMode`） | `QuestionView` | 400 字段/配置校验；404 课程；409 状态 | `QuestionView` 新增七题型表单 | M；H-1；UI-13 |
| 13 | `GET /api/questions/{id}` | TEACHER | 路径 id | `QuestionView`（教师可见答案与配置） | 404；401；403 | `QuestionView` 编辑/详情弹窗 | M；H-1；UI-13 |
| 14 | `PUT /api/questions/{id}` | TEACHER | `QuestionRequest` | `QuestionView` | 400；404；409 状态/已被引用不可改 | `QuestionView` 编辑 | M；H-1；UI-13 |
| 15 | `PATCH /api/questions/{id}/status?status=` | TEACHER | 路径 id + query `status`（ENABLED/DISABLED） | `QuestionView` | 400；404；409 | `QuestionView` 启停 | M；H-1；UI-13 |
| 16 | `DELETE /api/questions/{id}` | TEACHER | 路径 id | `Void` | 404；409 已被试卷/考试引用 | `QuestionView` 删除 | M；H-1；UI-13 |
| 17 | `GET /api/papers` | TEACHER | 分页 + 课程/状态/关键词（按实现） | `PageResult<PaperView>` | 400；401；403 | `PaperView`、`ExamView` 下拉 | D1；M；H-P1（新题型组卷） |
| 18 | `POST /api/papers` | TEACHER | `PaperRequest`（标题、课程、总分配置、`questions[]`） | `PaperView` | 400 重复题/跨课程/分值；404；409 | `PaperView` 新增 | D1；M；H-P1 |
| 19 | `GET /api/papers/{id}` | TEACHER | 路径 id | `PaperView`（含 `questions[]` 与题分） | 404；401；403 | `PaperView` 详情/编辑；`ExamView` | D1；M |
| 20 | `PUT /api/papers/{id}` | TEACHER | `PaperRequest` | `PaperView` | 400；404；409 已发布/被引用 | `PaperView` 编辑 | D1；M |
| 21 | `DELETE /api/papers/{id}` | TEACHER | 路径 id | `Void` | 404；409 已被考试引用/已发布 | `PaperView` 删除 | D1；M |
| 22 | `GET /api/exams` | TEACHER | 分页 + 状态/关键词（按实现） | `PageResult<ExamView>` | 400；401；403 | `ExamView`、`GradesView` 下拉 | D1；M |
| 23 | `POST /api/exams` | TEACHER | `ExamRequest`（试卷、标题、起止、时长等） | `ExamView` | 400 时间/时长；404 试卷/课程；409 试卷状态 | `ExamView` 新增 | D1；M；H-P1 |
| 24 | `GET /api/exams/{id}` | TEACHER | 路径 id | `ExamView`（含快照摘要、人工题统计等） | 404；401；403 | `ExamView` 详情/编辑 | D1；M |
| 25 | `PUT /api/exams/{id}` | TEACHER | `ExamRequest` | `ExamView` | 400；404；409 已发布/已关闭不可改 | `ExamView` 编辑 | D1；M |
| 26 | `POST /api/exams/{id}/publish` | TEACHER | 路径 id | `ExamView`（状态 PUBLISHED，写快照） | 400 空卷/时间；404；409 配置/题目/状态 | `ExamView` 发布 | D1；M；H-P1；H-P2 |
| 27 | `POST /api/exams/{id}/close` | TEACHER | 路径 id | `ExamView`（状态 CLOSED） | 404；409 草稿/状态 | `ExamView` 关闭 | D1；M |

## 3. 学生端考试与作答（9）

| # | 方法与路径 | 角色 | 请求 | 响应 | 主要错误码 | 页面 / 调用方 | 测试覆盖 |
|---:|---|---|---|---|---|---|---|
| 28 | `GET /api/student/exams` | STUDENT | 分页 query（page/size 等） | `PageResult<StudentExamSummary>` | 400；401；403 | 小程序首页、大厅、分类、日历 | H-P1；H-22；H-25；UI-21/25 |
| 29 | `GET /api/student/exams/{examId}` | STUDENT | 路径考试 id | `StudentExamDetail`（不含答案；含状态/记录 id/是否已发布结果等） | 404 不存在/不可见；401；403 | 小程序详情、确认页 | H-P1；H-22；UI-22 |
| 30 | `POST /api/student/exams/{examId}/start` | STUDENT | 路径考试 id | `StudentExamPaper`（快照题、剩余秒数、已保存答案/附件；**无标准答案**） | 400 时间窗口/已结束；404；409 已交卷/已开始冲突等 | 小程序确认页、答题页 | M；H-P1；H-23；H-25；UI-25 |
| 31 | `GET /api/student/exam-records/{recordId}` | STUDENT | 路径记录 id | `StudentExamPaper`（服务端恢复；已交卷/超时后返回锁定状态） | 404 非本人/不存在；401；403；409 超时已自动交卷时返回 `TIMEOUT_SUBMITTED` 语义 | 小程序答题页恢复、首页恢复入口 | M；H-P1；H-23；H-25；UI-25 |
| 32 | `PUT /api/student/exam-records/{recordId}/answers` | STUDENT | `StudentAnswerSaveRequest{answers:[{questionId, answer/answerText/answerJson/attachments}]}` | `StudentAnswerSaveResult`（保存时间、已保存项等） | 400 题型/格式/字符/附件配额；404；409 已交卷/已超时/已锁定；503 存储不可用 | 小程序答题页自动保存/手动保存、附件绑定 | M；H-P1；H-23；H-25；UI-25 |
| 33 | `POST /api/student/exam-records/{recordId}/submit` | STUDENT | 路径记录 id（无成绩字段） | `StudentResult`（服务端计算；已发布才可看分） | 404；409 超时由后端自动交卷返回 `TIMEOUT_SUBMITTED`；401；403 | 小程序答题页手动/超时交卷 | M；H-P1；H-23；H-25；UI-25（超时路径） |
| 34 | `GET /api/student/exam-records/{recordId}/result` | STUDENT | 路径记录 id | `StudentResult`（未发布返回待阅卷/已交卷状态，不泄分） | 404 非本人；401；403；409 未发布（按约定不泄漏） | 小程序结果页、单次成绩详情、详情页状态 | M；H-P1；H-P2；H-24；UI-24/25 |
| 35 | `GET /api/student/exam-records/{recordId}/review` | STUDENT | 路径记录 id | `StudentReviewDetail`（按七题型返回作答/得分/评语/附件元数据；不返回标准答案） | 404 非本人；401；403；409 未发布/未完成 | 小程序历史答题详情 | M；H-P1；H-P2；H-24；UI-24 |
| 36 | `GET /api/student/history` | STUDENT | 分页 query | `PageResult<StudentResult>` | 400；401；403 | 小程序历史考试、学习中心、首页 | H-P1；H-24；UI-24 |

## 4. 成绩、人工阅卷与附件（教师端，9）

| # | 方法与路径 | 角色 | 请求 | 响应 | 主要错误码 | 页面 / 调用方 | 测试覆盖 |
|---:|---|---|---|---|---|---|---|
| 37 | `GET /api/exams/{examId}/records` | TEACHER | query：page/size/keyword/status/minScore/maxScore/sortBy/order/**gradingStatus/releaseStatus** | `PageResult<ExamRecordView>` | 400 非法状态/排序；404 非本人考试；401；403 | 教师端 `GradesView`（**前端只传旧筛选，未传 grading/release**，P1-03） | M；D3-A/F；H-24；未做 V1.1 浏览器实测 |
| 38 | `GET /api/exams/{examId}/records/export` | TEACHER | query 同 #37（实际导出筛选） | CSV 二进制流（`text/csv` + attachment） | 400；401；403；404 | `GradesView` 导出按钮 | M；D3-C（含公式注入 21/21）；H-P2 |
| 39 | `GET /api/exams/{examId}/records/{recordId}` | TEACHER | 路径 | `ExamRecordDetail`（快照题、答案、得分、`answerText`、附件、评语等） | 404 非本人/不存在；401；403 | `GradesView` 详情弹窗；**未来阅卷 UI** | M；D3-A/F；无 V1.1 详情 UI 实测 |
| 40 | `GET /api/exams/{examId}/statistics` | TEACHER | 路径 examId | `ExamStatistics`（汇总、分数段、逐题统计） | 404；401；403 | `GradeStatisticsPanel.vue`（ECharts） | M；D3-B 57/57；无 V1.1 浏览器实测 |
| 41 | `GET /api/grading/exams` | TEACHER | 无 | `List<GradingExamSummary>`（待/已阅卷统计） | 401；403 | **无教师端页面/API 封装** | M（ManualGradingServiceTest）；H-P2 79/79 |
| 42 | `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade` | TEACHER | `ManualGradeRequest{score,comment}` | `ExamRecordDetail` | 400 分值/评语非法；404 非本人/题型不符/无作答；409 已发布/进行中/自动题 | **无教师端页面/API 封装** | M；H-P2 79/79 |
| 43 | `POST /api/exams/{examId}/records/{recordId}/release` | TEACHER | 路径 | `ExamRecordDetail` | 404；409 尚有未阅完或被跳题；幂等成功 | **无教师端页面/API 封装** | M；H-P2 79/79 |
| 44 | `POST /api/exams/{examId}/release-results` | TEACHER | 路径 examId | `BatchReleaseResult{released,alreadyReleased,skipped,...}` | 404；409 非法状态；401；403 | **无教师端页面/API 封装** | M；H-P2 79/79 |
| 45 | `GET /api/grading/attachments/{fileKey}` | TEACHER | 路径 fileKey | 二进制流（附件） | 401 匿名；403 学生；404 非归属教师/未交卷/未绑定/非 MEDIA/非人工题；503 存储不可用 | **无教师端页面/API 封装** | M（ReviewAttachmentAccessServiceTest 12 项）；H-P2 79/79 |

## 5. 文件接口（3）

| # | 方法与路径 | 权限 | 请求 | 响应 | 主要错误码 | 页面 / 调用方 | 测试覆盖 |
|---:|---|---|---|---|---|---|---|
| 46 | `POST /api/files`（multipart） | AUTH（学生/教师） | `file` 分片 + `kind`/`kindHint`（按实现） | `FileUploadResponse{fileKey,originalName,contentType,size,...}` | 400 缺失/类型非法/魔数不符；401；413 超限；503 存储不可用 | 小程序答题页 MEDIA 上传（`uploadFile`）；教师端无上传 UI | M（FileValidation/Storage/Controller 等）；H-23；H-25 |
| 47 | `GET /api/files/{fileKey}` | AUTH + Owner（教师走阅卷附件专用端点） | 路径 fileKey | 二进制流（`Content-Disposition`、`X-Content-Type-Options: nosniff` 等安全头） | 401；403/404 非本人/TEMP/已删；503 | 小程序复习/下载附件（`downloadFile`）；教师端未调用 | M（OwnerFileAccessPolicy 等）；H-23/H-25 |
| 48 | `DELETE /api/files/{fileKey}` | AUTH + Owner | 路径 fileKey | `FileDeleteResponse`（解绑/删除/待清理结果） | 401；403/404 非本人/不可删；409 已绑定/已交卷；503 | 小程序答题页移除附件/放弃上传 | M；H-23/H-25（附件删除与绑定） |

## 6. 非业务/框架公开端与核查结论

| 路径 | 认证 | 实测 | 风险 |
|---|---|---|---|
| `GET /v3/api-docs` | PUBLIC | HTTP 200，约 45.7 KB JSON | 公网暴露完整接口契约，生产应关闭或限流/内网访问（P1-06） |
| `GET /swagger-ui/index.html` | PUBLIC | HTTP 200 | 同上 |
| `GET /api/health/db` | PUBLIC | HTTP 200，返回 `db/version/current_user_name/status` | 数据库元信息暴露（P1-06） |
| `GET /api/student/exams`（匿名） | 应 401 | HTTP 401 | 认证边界正常 |

核查结论：

1. **无重复路径实现**；所有前端 API 封装路径在后端均存在。
2. **未被教师端使用的业务接口 5 个**（#41–#45），全部对应人工阅卷/发布/阅卷附件，是 P1-01 的直接证据。
3. **未发现生产环境残留 `/api/test` 测试接口**；测试脚本中的 `/api/test` 是负向探测。
4. **主要权限与答案隔离由既有真实 HTTP 与 Maven 测试覆盖**；但教师人工阅卷 UI 无任何前端调用与浏览器证据。
5. **所有“真实 HTTP”证据均来自本地或本地隔离库**，无公网/HTTPS/真机/真实云存储证据。