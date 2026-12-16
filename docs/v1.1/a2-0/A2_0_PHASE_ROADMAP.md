# 考易通 EasyExam V1.1 A2 开发基线与阶段路线图

> 依据：`A2_0_AUDIT_REPORT.md` 及 5 份专项审计文档（Git、小程序、后端 API、题型与阅卷、文件与多媒体）。
> 编制时间：2026-12-16。
> 说明：本文件是开发计划，不代表任何功能已实现；阶段编号在任务书 A2-1～A2-5 基础上增加两个**后端前置阶段**（`A2-PRE-1`、`A2-PRE-2`），避免把后端状态机和附件绑定硬塞进小程序页面开发。

---

## 0. 基线与总原则

- **推荐集成基线**：`14ccf47f314d95e1f736094460dd9ea869bcf1a6`（`feature/v1.1-a1-teacher-question-ui` HEAD，A1-3 最终验收提交；A2-0 文档提交后以验收后的 A2-0 HEAD 为准）。
- **推荐开发分支**：`feature/v1.1-a2-student-exam`（从 A2-0 验收后的基线创建；本阶段未创建）。
- **是否需要独立集成阶段**：不需要 merge 型集成阶段；历史为单线，已验收提交均在 HEAD 祖先链。`main` 是否快进到验收 HEAD 由负责人决定，非阻塞项。
- **总原则**：
  1. 后端先定契约、状态机与权限，再开发对应小程序页面；不得用前端假状态掩盖后端未实现。
  2. 每个阶段完成必须：`mvn test`（或阶段相关子集→最终全量）+ `node scripts/check-miniprogram.js` + 真实 HTTP/数据库验收 + 小程序开发者工具/真机（涉及 UI/能力时）+ 文档与提交。
  3. 不新增依赖（Maven/npm/小程序）除非负责人单独批准；不引入 WebSocket/Redis/Docker/微服务。
  4. 旧 V1.0 八页面路径和旧三题型考试保持兼容；旧考试快照 `gradingMode` 为空按旧规则处理。
  5. 媒体/代码题不执行用户代码；不泄露 `referenceAnswer`/`rubric`/`acceptAnswers` 给作答中的学生。

---

## 1. 阶段依赖总览

```text
A2-0（本阶段，审计+基线）
  └─ A2-1 五 Tab 主框架与首页
        └─ A2-2 考试大厅与考试详情
              └─ A2-3 七题型学生作答  ← 依赖 A2-PRE-1（后端作答/FILL/附件绑定）
                    └─ A2-4 交卷/人工阅卷/成绩发布 ← 依赖 A2-PRE-2/A2-4A（后端人工阅卷/发布/脱敏）
                          └─ A2-5 答题卡/恢复/历史详情（答题卡/恢复基础可提前到 A2-3）
```

可选并行：`A2-PRE-1` 可与 A2-1/A2-2 并行开发，但必须在 A2-3 开始/验收前完成；`A2-PRE-2/A2-4A` 可与 A2-3 并行或在其后、A2-4 前完成。若要求单线串行，则顺序为：A2-1 → A2-2 → A2-PRE-1 → A2-3 → A2-PRE-2/A2-4A（含 A2-4B 教师最小阅卷页）→ A2-4 → A2-5。

---

## 2. A2-1 具体开发范围与前置条件（先明确）

### A2-1：学生端五 Tab 主框架与首页

- **目标**：完成原生 `tabBar` 五 Tab 可运行骨架、登录后默认首页、首页真实数据摘要、全局登录态/401 路由整理，为后续页面提供统一导航壳。
- **页面范围**：
  - 新增 `pages/home/home`（首页，Tab 根）；
  - 改造 `pages/hall/hall` 为“考试”Tab 根页（保留 V1.0 列表行为作为基座，详细筛选放 A2-2）；
  - 新增 `pages/learning-center/learning-center`（学习 Tab，仅用真实 history 聚合/入口）；
  - 新增 `pages/messages/messages`（消息 Tab，诚实空态/功能准备中，不造假消息/假红点）；
  - 新增 `pages/profile/profile`（我的 Tab，展示 `/api/auth/me` 真实信息、退出登录、设置/关于/历史考试入口）；
  - 新增 `pages/exam-calendar/exam-calendar`（考试日历入口页，复用 `GET /api/student/exams` 前端按日期分组）；
  - 保留 `pages/login/login`、`pages/index/index`（旧路径兼容重定向到首页/登录）；现有 detail/answer/result/review/history 保留不动。
- **API 范围**：
  - `POST /api/auth/login`（复用）；
  - `GET /api/auth/me`（复用；A2-1 新增小程序 API 封装）；
  - `GET /api/student/exams?page=1&size=20`（首页/日历/考试 Tab 复用）；
  - `GET /api/student/history?page=1&size=50`（首页/学习 Tab 真实聚合）；
  - **不调用未实现的 `/api/student/overview`**；首页过渡方案采用客户端聚合现有接口真实数据（待考试中/即将开始/最近成绩），不虚构统计、不展示后端未返回的“待阅卷/消息未读”等字段。
- **后端改动范围**：**无**（若负责人要求独立的 `/api/student/overview` 或消息/公告接口，应另开后端任务并确认契约，不得在 A2-1 私自扩展；A2-1 先用现有接口聚合）。
- **小程序改动范围**：
  - `app.json` 增加 `tabBar`（5 项，原生；需新增 5 组普通/选中 PNG 图标，本地 81×81 或微信规范尺寸）、注册新增页面、`entryPagePath`/启动逻辑适配；
  - `app.js`：保留 `apiBaseUrl` 配置方式；引入全局会话事件/路由辅助；
  - `utils/auth.js`：补充 `getUser()`、`saveSession()`、`clearSession()` 统一清理；保留 token/user key 兼容；
  - `utils/request.js`：统一 401 处理（清会话 + 单次 `reLaunch` 登录，防并发重复跳转）、网络错误统一结构、可选 timeout 常量；不新增第三方库；
  - `utils/api.js`：新增 `getMe()`、`logout()`（可调用 `POST /api/auth/logout` 后清本地会话；`AuthController.logout` 无服务端失效，但保持真实接口调用），复用现有接口；
  - 新增 `utils/constants.js`（可选）统一状态文案/路由；如需公共空态/加载/错误组件，可建立 `components/`（原生自定义组件，不引入 npm）；
  - 新增页面：home/learning-center/messages/profile/exam-calendar；改造 hall 的头部/退出入口/跳转（退出移到 profile，或过渡期保留但统一调用 `api.logout` + 清会话）；index/login 登录成功 `reLaunch` 或 `switchTab` 到首页（注意 `reLaunch` 到 Tab 页也可，或 `switchTab`）；
  - 保留 `pages/history/history`、`pages/result/result`、`pages/review/review`、`pages/detail/detail`、`pages/answer/answer` 旧路径可达（从大厅/学习/我的进入）。
- **数据库是否需要迁移**：否。
- **测试范围**：
  - 静态：`node scripts/check-miniprogram.js` 通过（新增页面四件套齐全）；
  - 微信开发者工具：冷启动、登录跳首页、五 Tab 切换、每 Tab 下拉/刷新、旧入口 `pages/index/index` 兼容、`pages/hall/hall` 仍能进入 detail/history、登录过期 401 回登录、退出登录回登录且本地会话清空；
  - 真机（至少 Android/iOS 各一台）：原生 tabBar 图标/选中态/安全区显示；低端机切换无明显卡顿；
  - 后端：`GET /api/auth/me`、`GET /api/student/exams`、`GET /api/student/history` 真实响应用于页面（不造假）；A2-1 不要求改后端测试，但需跑现有 `mvn test` 回归。
- **验收条件**：
  1. 登录后进入首页 Tab，五 Tab 均可打开且页面标题/图标正确；
  2. 首页/学习/我的只展示真实接口数据或诚实空态，无任何硬编码假数据/假红点/假待办；
  3. 401 统一清会话并回登录页，不出现半登录状态；
  4. 旧 8 页面路径仍可访问或兼容重定向（旧三题型演示路径不回归）；
  5. 工作区 clean，提交记录与验收证据（命令输出、页面截图/工具运行记录）齐全；无前后端业务回归（`mvn test` 130 项通过，`check-miniprogram.js` 通过）。
- **上游依赖**：A2-0 验收；负责人确认 A2-1 首页聚合使用现有接口方案（不新建 overview）；准备 5 组 Tab 图标资源；确认从 A2-0 验收 HEAD 创建 `feature/v1.1-a2-student-exam`。
- **不做事项**：不做 A2-2 大厅筛选/分类/详情确认页；不做七题型作答；不做媒体上传/下载/预览；不做消息/公告/错题本后端；不做教师端改动；不引入自定义 tabBar；不改数据库。

### A2-1 开始前置条件汇总

| 条件 | 状态/说明 |
|---|---|
| A2-0 审计验收 | 待负责人验收本阶段交付 |
| 分支基线确认 | 从 A2-0 验收后的 HEAD 创建 `feature/v1.1-a2-student-exam`（推荐） |
| 首页聚合方案确认 | 推荐：现有 `exams` + `history` 客户端聚合，不新增 `/api/student/overview`；若负责人要求 overview，则列为独立后端前置并调整 A2-1 |
| Tab 图标资源 | A2-1 需要 5 组普通/选中 PNG（真实可控素材）；未就绪会阻塞原生 tabBar 显示 |
| 本地运行环境 | 后端 `8080` 可启动、MySQL 可连接、微信开发者工具可打开 `easyexam-miniprogram`；真机演示需局域网/HTTPS 可达地址（真机不能访问 `127.0.0.1`） |
| 冻结约束 | 不新增依赖；保留旧页面路径兼容；不造假数据；不破坏 A0/A1 成果 |

---

## 3. A2-2：考试大厅与考试详情

- **目标**：将 hall 升级为考试 Tab 根页：状态筛选 chips（全部/可参加/进行中/已交卷/已结束，前端基于真实 `state` 过滤当前数据，必要时加载更多）；新增考试分类页与考试确认页；详情页完善状态校验和 409/时间边界处理。
- **页面范围**：`pages/hall/hall`（升级）、新增 `pages/exam-category/exam-category`（分类/筛选列表，非 Tab 页，`switchTab` 限制下用子页承载 query）、`pages/detail/detail`（详情升级：服务端时间、考试规则、含人工题提示等待后端字段/不伪造）、新增 `pages/exam-confirm/exam-confirm`（开始/继续确认页，展示规则/时长/题数/开始与截止时间，防重复点击，409 后回详情/大厅）。
- **API 范围**：复用 `GET /api/student/exams?page=&size=`、`GET /api/student/exams/{examId}`、`POST /api/student/exams/{examId}/start`；无新增后端接口。
- **后端改动范围**：无（`StudentExamSummary/Detail` 的 `gradingStatus/releaseStatus` 等待 A2-4 后端统一扩展；A2-2 不显示不存在的“待阅卷/待发布”子状态，不伪造字段）。
- **小程序改动范围**：hall 卡片/筛选/加载更多/错误重试/空态；新增 exam-category、exam-confirm 及其 json/wxml/wxss/js；detail 按钮跳转改为 exam-confirm（可用/进行中）而不是直接 start；统一 409/401/网络错误提示；保留 A2-1 导航与 401 封装。
- **数据库是否需要迁移**：否。
- **测试范围**：
  - 静态检查；开发者工具：大厅筛选、分类页、详情页、确认页开始考试/继续答题/关闭/防重、开始成功后跳 answer；未开始/已结束按钮状态；模拟 409（时间边界/已交卷）展示；登录过期 401 回登录；断网错误态与重试；
  - 后端：复用 V1.0 时间边界/超时单测回归，不新增后端测试需求（如发现 start 409 message 不清晰可记录后续）。
- **验收条件**：大厅筛选/分类/详情/确认页真实接口驱动；所有跳转链路（首页→大厅→详情→确认→答题）可回退且无死循环；409 不导致白屏；无假状态；`check-miniprogram.js` + `mvn test` 回归通过；提交与证据完整。
- **上游依赖**：A2-1 完成。
- **不做事项**：不做七题型作答 UI；不做答题卡/成绩页改造；不做后端新接口；不做消息/公告；不做自定义 tabBar。

---

## 4. A2-PRE-1：七题型学生作答后端基础（A2-3 前置，纯后端）

- **目标**：补齐七题型学生 DTO、答案保存、恢复、交卷、FILL 自动判分、MEDIA 附件绑定、状态显式写入，让学生端 A2-3 有真实可用的后端契约。
- **页面范围**：无（纯后端；可用现有 HTTP 脚本/Swagger 验证）。
- **API 范围**：
  - 扩展 `GET /api/student/exam-records/{recordId}`（或 `POST /api/student/exams/{examId}/start` 返回的 paper）：`StudentPaperQuestion` 增加 `gradingMode`、`answerText`、`answerJson`、`attachments` 以及 MEDIA/CODE 安全配置子集（MEDIA `instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength`；CODE `languages/starterCode/ioExamples`）；**绝不返回 `referenceAnswer`、`rubric`、FILL `acceptAnswers`**；
  - 扩展 `PUT /api/student/exam-records/{recordId}/answers`：`StudentAnswerSaveRequest.AnswerItem` 支持 `answerText`、`answerJson`、`attachmentKeys`，保留旧 `answer` 兼容；按题型校验（SINGLE/MULTIPLE/JUDGE 旧规则；FILL `answerJson.blanks`；SHORT `answerText`；MEDIA `answerText + attachmentKeys`；CODE `answerJson.language + answerText`）；返回扩展后的 `StudentAnswerSaveResult/StudentSavedAnswer`；
  - 扩展 `POST .../submit`、`GET .../result`、`GET /api/student/history` 返回结构（本阶段先写入并扩展必要状态字段；未发布脱敏与人工阅卷完整语义在 A2-PRE-2/A2-4A 收口；若提前加入字段，必须按 A0 规则显式语义化，不能返回未定义假状态）；
  - 复用 A1-2 `POST /api/files` 上传 TEMP 附件；A2-PRE-1 在答题保存内部完成绑定，不新增独立公开绑定接口。
- **后端改动范围**：
  1. DTO：`StudentPaperQuestion`、`StudentAnswerSaveRequest`、`StudentSavedAnswer`、`StudentAnswerSaveResult`、`StudentExamPaper`（如附件列表需要）扩展；增加对应安全子集 DTO/映射并加 `StudentDtoSecurityTest` 断言；
  2. 判分：`StudentAnswerGrader` 增加 FILL 规范化/判分（`whitespaceMode`、`ignoreCase`、`acceptAnswers`、`ALL_OR_NOTHING/PER_BLANK`、两位小数 `HALF_UP`）和四类新题型保存校验；旧三题型逻辑保持不变；
  3. `StudentExamService.buildPaper/saveAnswers/gradeAndSubmit/submit/start`：
     - `start` 显式写 `gradingStatus=null`、`releaseStatus=NOT_READY`、`subjectiveScore=0`；
     - 保存持久化 `answer_text`、`answer_json`、`answer`（旧三）与附件绑定；清除作答时同步清理字段/解绑（遵守引用保护）；
     - 交卷按快照 `gradingMode` 分流：AUTO（SINGLE/MULTIPLE/JUDGE/FILL）自动判分；MANUAL（SHORT/MEDIA/CODE）已作答置 `answer_record.grading_status=PENDING_MANUAL`、未作答置 `GRADED_MANUAL`/0 分+系统评语；按 A0 计算 `objectiveScore/subjectiveScore/totalScore/gradingStatus/releaseStatus`（纯客观自动 `AUTO_COMPLETED/PUBLISHED/releasedAt=submitTime`；含人工题 `PENDING_MANUAL/COMPLETED + NOT_READY/READY`，具体按 A0 表实现）；
     - 提交幂等/超时仍保持行锁和单份有效答卷；
  4. 附件绑定：在保存事务中校验 `attachmentKeys` 归属当前学生、`status=TEMP`（或本题已绑定 BOUND 的保持）、题目类型 MEDIA、冻结配置允许的 `allowedKinds`（`IMAGE/AUDIO/VIDEO/DOC`）、`maxCount`、单文件 `min(maxFileSizeMb, FileKind 全局上限)`、单题合计 ≤60MB、单 record 合计 ≤200MB、学生 TEMP 文件数 ≤50、`textRequired/maxTextLength`；写 `answer_attachment`，更新 `file_object.status=BOUND`、`bound_record_id`、`bound_question_id`；替换/移除时按引用安全释放；
  5. 旧数据兼容：旧快照 `gradingMode` 为空按 AUTO 旧三题型处理；旧 `answer_record.answer` 读取兼容；不修改旧 V1.0 数据。
- **小程序改动范围**：无（本阶段不写小程序页面；A2-3 消费本契约）。
- **数据库是否需要迁移**：**预计无需 DDL**（`database/05` 已有 `answer_text/answer_json/answer_attachment/file_object` 绑定列/索引与状态列；`06` 已有 `storage_provider`）。如实现中发现需补索引/约束，必须单列迁移脚本并走负责人评审，禁止 A2-0 或业务阶段私自改库。
- **测试范围**：
  - 七题型 DTO 序列化/安全断言（不含答案/解析/参考/细则/acceptAnswers；MEDIA/CODE 安全子集仅允许字段）；
  - 保存校验矩阵：旧三回归、FILL 各空白/大小写/异常空号、SHORT 空/长度、MEDIA 缺文本/超数量/超大小/非法 kind/非本人文件/非 TEMP/已绑定到别题、CODE 非法语言/超长文本/不执行代码；
  - FILL 判分矩阵：每空正确/部分正确（ALL_OR_NOTHING=0；PER_BLANK 比例分）、空白模式、ignoreCase、多可接受答案、两位小数；
  - 交卷状态：纯客观自动发布、含人工题待阅卷/未作答人工题 0 分、显式 `releaseStatus`（修复数据库默认 PUBLISHED 风险）、幂等交卷、超时交卷、旧三考试回归；
  - 附件绑定：`answer_attachment` 记录生成、`file_object` 状态 BOUND/重新保存不变、删除已绑定文件 409、他人文件不可绑定、事务失败回滚不丢失答案；
  - 测试：`mvn test` 全量通过（现有 130 项不得回归）+ 新增单测/MockMvc（或真实 HTTP 隔离库脚本）；真实 HTTP + 数据库断言证据保存至 `docs/evidence/`。
- **验收条件**：以上 API 在真实运行后端 + 数据库（隔离测试数据）中通过；数据库状态字段断言正确；旧 130 项测试全过；接口文档/字段契约与代码一致；无新依赖；无数据破坏。
- **上游依赖**：A2-0 验收；A2-1/A2-2 不阻塞后端开发，但 A2-3 开始前必须完成本阶段验收。
- **不做事项**：不做人工阅卷打分/发布接口（归 A2-PRE-2/A2-4A）；不做教师端页面；不做 CloudBase 真实接入；不做 TEMP 清理任务（可列为后续维护）；不做代码执行/判题；不新增数据库表/列（除非单独评审迁移）。

---

## 5. A2-3：七题型学生作答（依赖 A2-PRE-1）

- **目标**：学生在 `pages/answer` 及 `media-answer`/`code-answer` 中完成七种题型作答、保存、恢复基础、附件上传/绑定/预览，且失败不静默丢失作答。
- **页面范围**：
  - `pages/answer/answer` 升级为七题型容器：旧三题型保持现有交互；FILL 动态空位输入（按 `blanks` 数量生成输入框，提交 `answerJson.blanks`，本地标记未答空）；SHORT 行内多行 `<textarea>`（`maxlength="-1"` 或按 `maxWords` 显示计数/限制，`answerText`）；MEDIA/CODE 展示摘要卡（题干/配置安全子集/已上传附件数或已写代码字数/“去作答”按钮）跳转独立作答页；保存时按题型构造 `answer/answerJson(answerText/attachmentKeys)`；`dirtyQuestionId` 标记、防抖保存、失败重试/手动重试、本地草稿（按学生+record 隔离）、返回刷新同步；答题卡基础同步（为 A2-5 留扩展点）；
  - 新增 `pages/media-answer/media-answer`：展示 `instruction`、`allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength`；选择图片/视频（`wx.chooseMedia`）、音频/文档（`wx.chooseMessageFile`）；逐文件 `wx.uploadFile` 带 `Authorization` + `kind`；展示上传中/成功/失败的附件列表、大小、类型、重试/删除（仅 TEMP 可删或按后端解绑规则）；文字说明输入；保存 MEDIA 答案（含 `attachmentKeys`）；上传中/失败禁止静默丢失文本和已成功附件；返回答题页前强制同步/保存失败明确提示；
  - 新增 `pages/code-answer/code-answer`：语言 `<picker>`（后端 `languages` 真实枚举：`JAVA/PYTHON/C/CPP/JAVASCRIPT`）、`<textarea maxlength="-1">` 等宽字体编辑区、字符计数（≤20000）、展示 `starterCode` 填入编辑框（可编辑）与 `ioExamples` 只读示例；保存 `answerJson.language + answerText`；**不执行/不编译/不运行代码**，不展示“运行/判题/通过”按钮，不引入 Web 编辑器依赖；
  - `pages/answer` 交卷前检查：有上传中/保存失败/未初始化题型时阻止或明确确认；交卷仍走后端幂等，成功后跳 result。
- **API 范围**：
  - `GET /api/student/exam-records/{recordId}`（扩展后的七题型 paper）；
  - `PUT /api/student/exam-records/{recordId}/answers`（扩展请求/响应）；
  - `POST /api/student/exam-records/{recordId}/submit`；
  - `POST /api/files`（上传）、`DELETE /api/files/{fileKey}`（上传者删除 TEMP）、`GET /api/files/{fileKey}`（本人查看/预览鉴权下载）；其中学生本人查看已绑定附件通过 `wx.downloadFile` 带 Authorization。
- **后端改动范围**：本阶段原则上不再改后端；若联调发现 A2-PRE-1 契约缺陷，按缺陷修复流程在独立提交中加固并补测试，禁止把新功能塞回后端。
- **小程序改动范围**：`utils/request.js` 增加上传/下载/401 统一（或新增 `utils/file.js`）；`utils/api.js` 增加文件上传/删除/下载封装；新增 `utils/media.js`/草稿工具；新增 components（可选：attachment-list、question-shell）；`app.json` 注册 media-answer/code-answer；`answer.js/wxml/wxss` 重构；新增 `media-answer`、`code-answer` 四件套；wxml 中使用 `wx:if` 按 `gradingMode/type` 渲染；所有 `<textarea>` 处理 `cursor-spacing`/`adjust-position`/键盘遮挡；`project.config.json` 确认基础库版本。
- **数据库是否需要迁移**：否（复用 A2-PRE-1 结论；如新增索引需单独评审）。
- **测试范围**：
  - 开发者工具：七题型逐一渲染、作答、保存、刷新/重新进入恢复；FILL 多空/修改/清空；MEDIA 上传图片/视频/音频/文档（工具模拟）→ 绑定 → 重新进入显示附件 → 预览（`downloadFile`+临时路径）；上传失败/断网/401/413 提示与重试；CODE 语言切换/长文本/不执行；每题保存状态/答题卡同步；交卷；
  - 真机 Android/iOS：`wx.chooseMedia`、`wx.chooseMessageFile`、`wx.uploadFile` 20MB 视频/文档、`wx.downloadFile` 带 Authorization、`wx.previewImage`、`AudioContext` 播放/销毁、`<video>` 播放、`wx.openDocument` pdf/doc/docx 与 txt/zip 降级、`textarea` 键盘遮挡/滚动/返回；弱网/断网/上传失败；大文件时长；
  - 后端（依赖 A2-PRE-1 测试 + 本阶段真实 HTTP 闭环）：真实考试发布→学生作答七题型→保存/恢复→交卷→查 DB 状态；旧三题型考试回归；
  - 证据：真实运行日志/HTTP 响应/DTO 断言/数据库只读断言/小程序真机清单与截图（如环境允许）。
- **验收条件**：七题型在真实后端 + 真实小程序端全部能完成“展示→作答→保存→退出恢复→再次进入核对→交卷”；FILL 得分由后端计算且与用例一致；SHORT/MEDIA/CODE 交卷后 state 进入待人工（按 A2-PRE-1 状态）；MEDIA 附件绑定成功且上传失败不静默丢失文字；CODE 无任何执行能力/入口；旧三题型与 V1.0 页面路径无回归；真机能力清单逐项有结论（通过/受限/失败记录），不得未做真机写成 PASS。
- **上游依赖**：`A2-PRE-1` 验收 + A2-2 完成（大厅/详情/确认跳转）+ A2-1。
- **不做事项**：不做人工阅卷教师页面/成绩发布（归 A2-PRE-2/A2-4）；不做答题卡独立页完整版（A2-5，基础弹层/同步可在本阶段保留）；不做代码运行/判题/语法高亮；不做录音、不做拍照 OCR、不做云存储接入；不篡改旧数据。

---

## 6. A2-PRE-2 / A2-4A：人工阅卷、成绩发布与学生结果脱敏后端（A2-4 前置，纯后端）

- **目标**：实现混合阅卷状态机的教师侧写接口和发布门槛、学生结果三态脱敏，以及教师阅卷所需的最小答卷读取能力。
- **页面范围**：无（后端；教师端最小阅卷页面如果纳入 A2-4，可另设 A2-4B 教师页面任务，本阶段先完成接口验收）。
- **API 范围**（按 A0 `API_DATA_MAPPING.md` 4.7/4.8，以最终评审为准）：
  - 教师阅卷接口：
    - `PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`（逐题打分 + 评语）；
    - `POST /api/exams/{examId}/records/{recordId}/release`（单份发布）；
    - `POST /api/exams/{examId}/release-results`（按考试批量发布，可带 recordIds 或全部已完成）；
    - 教师答卷/待阅卷列表与详情查询接口（按 A0 设计：`/api/grading/exams` 或 `/api/exams/{examId}/records` 等，需在实现前冻结具体路径/DTO，不在本审计凭空定为已实现）。
  - 学生结果扩展：
    - `StudentResult` 增加 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`；未发布返回 200 但分数/统计字段为 null（显式脱敏，而非前端隐藏）；
    - `StudentExamSummary` 增加可空 `gradingStatus/releaseStatus`（供大厅/历史展示待阅卷/待发布副状态，若 A2-2 已完成可后续兼容增加）；
    - `StudentReviewDetail/Question` 增加 `gradingStatus/releaseStatus`、`blankResults`、`graderComment`、`gradedAt`、`attachments`、主观分/人工分与教师评语等；仅 `PUBLISHED` 可访问，未发布 409；`reviewStatus` 按真实状态返回。
- **后端改动范围**：
  1. 新增 `ManualGradingService`（及 Controller/DTO/Mapper 查询）：
     - 权限：仅 TEACHER 且为考试归属教师（`exam.publisher_id == teacherId`，不满足 404），学生不可访问；
     - 事务与行锁：锁 `exam_record`，校验已交卷且未发布（已发布 409 锁定，不允许改分）；
     - 校验题目属于快照且 `gradingMode=MANUAL`；分数 `0 ≤ score ≤ questionScore`、两位小数；未满分/需要时评语必填规则按 A0 冻结；写 `answer_record.score/is_correct/grading_status=GRADED_MANUAL/graded_by/graded_at/grader_comment`；
     - 重算 `objectiveScore/subjectiveScore/totalScore/correctCount/wrongCount/unansweredCount`（注意人工题不计入客观对错统计口径需按 A0 固定并测试）；全部人工题已打分则 `exam_record.grading_status=COMPLETED`、`release_status=READY`，否则保持 `PENDING_MANUAL`/`GRADING` 与 `NOT_READY`；纯客观无人工题保持自动流程；
  2. 发布服务：
     - 单份发布：仅 `READY`（且 `COMPLETED`）可发布；置 `PUBLISHED`、`released_at`、`released_by`；重复发布幂等；未完成 409；已发布不重复改分；
     - 批量发布：按考试归属校验；逐份判断；返回成功/跳过/失败计数与明细；幂等；事务边界明确；
  3. 学生读路径改造：
     - `StudentExamService.result/history` 按 `releaseStatus`（含旧记录 `null` 视为 `PUBLISHED` 兼容）决定是否脱敏；`NOT_READY/READY` 不返回分数/统计（置 null 或明确字段契约）；`review` 仅 `PUBLISHED` 否则 409“成绩尚未开放”；
     - 学生 DTO 响应不得泄露答案/评分细则给未发布 review；
  4. 旧数据兼容：旧 V1.0 记录 `AUTO_COMPLETED/PUBLISHED` 正常展示；旧快照 `gradingMode` 空按 AUTO；`releaseStatus=null` 兼容 PUBLISHED；旧三题型成绩与 review 回归不变。
- **小程序改动范围**：无（A2-4 消费接口）。
- **数据库是否需要迁移**：预计无需新 DDL（05 已建 `subjective_score/grading_status/release_status/released_at/released_by/grader_comment/graded_by/graded_at` 及索引）；若需新增字段/约束由实现评审单列迁移。
- **测试范围**：
  - 权限：非教师 403、非本人考试教师 404、学生访问教师阅卷接口 403；
  - 阅卷：分数范围/精度、评语规则、未作答人工题、重复打分覆盖（发布前允许/规则明确）、发布后改分 409、行锁并发（并发打分/发布不产生不一致状态）；
  - 状态机：纯客观自动发布、含人工题 `PENDING_MANUAL/NOT_READY` → 全部打分 `COMPLETED/READY` → 发布 `PUBLISHED`；部分完成不可发布 409；重复发布幂等；批量发布部分完成处理；
  - 学生读：未发布 `result` 200 但分数/统计为 null；`review` 409；发布后 result 含客观/主观/总分，review 含评语/附件/七题型字段；越权查询他人记录 404；旧记录回归；
  - 旧三题型与 130 项全量测试回归；真实 HTTP + 数据库状态断言。
- **验收条件**：上述状态机与权限/脱敏在真实运行后端 + 数据库可验证；旧数据与 130 项测试全过；接口文档冻结并与实现一致；无新依赖；未破坏 A1-2 文件策略（教师读取附件需通过新增 `FileAccessPolicy` 且仅限考试归属教师 + 已绑定附件）。
- **上游依赖**：`A2-PRE-1`（题目快照/状态字段/附件绑定）完成；可在 A2-3 期间或之后并行。
- **不做事项**：不做前端页面（A2-4 做学生页，教师端最小阅卷页可另列 A2-4B）；不做撤回发布/申诉/复核（V1.1 范围外）；不做 AI 评分/代码执行；不做 CloudBase；不修改旧数据（除实现所需的非破坏性状态读取兼容）。

---

## 7. A2-4：交卷、人工阅卷和成绩发布（学生端 + 最小教师端闭环）

- **目标**：学生端完整感知交卷、待阅卷/待发布/已发布三态；教师端具备最小可用的阅卷与发布入口（若 A2-PRE-2 仅后端，则 A2-4B 补教师端最小页面）；学生 `result/history/review` 展示真实发布后成绩与评语/附件。
- **页面范围**：
  - 学生端：`pages/result/result` 三态改造（NOT_READY/READY 不显示分数统计，展示“待阅卷/待发布”真实状态与说明；PUBLISHED 展示总分、客观分、主观分、对错/未答统计、交卷时间；仅 PUBLISHED 可进 review/显示“查看答题详情”）；`pages/history/history` 改造（未发布不显示分数/统计，状态筛选/掩码，进入 result）；`pages/review/review` 改造（仅 PUBLISHED 可打开，后端 409 兜底；七题型展示：FILL 逐空对错与得分、SHORT 学生答案/参考要点/教师评语/得分、MEDIA 文字+附件鉴权下载预览+评语、CODE 语言+纯文本代码+示例/评语+得分；旧三题型展示保持）；`pages/answer` 交卷确认/提交状态（交卷后锁定；上传中/未保存禁止直接交卷；超时自动交卷提示）；
  - 教师端（若列 A2-4B）：最小阅卷/发布页面（待阅卷列表、答卷逐题打分/评语、单份/批量发布），不得扩展为完整教师工作台；若无页面验收要求，则本阶段至少保证后端真实接口 + 学生端闭环可测。
- **API 范围**：A2-PRE-2 冻结的教师阅卷/发布/答卷查询接口 + 学生扩展的 `result/history/review/exam-records`；无其他新接口。
- **后端改动范围**：无（消费 A2-PRE-2）；联调缺陷修复需补测试且单独提交。
- **小程序改动范围**：result/history/review 三页大改；answer 交卷前状态与自动交卷处理；新增附件下载预览工具（`wx.downloadFile` + `Authorization`、临时路径预览图片/音频/视频/文档）；状态文案常量；`utils/api.js` 新接口封装；旧三题型/旧考试展示回归。
- **数据库是否需要迁移**：否。
- **测试范围**：
  - 学生端：纯客观考试交卷后直接 PUBLISHED 出分并 review 正常；含 SHORT/MEDIA/CODE 考试交卷后 result 显示待阅卷/待发布且分数为“待公布”且无泄漏（检查页面/网络响应）；教师打分完成后 READY 仍不显示分数；发布后学生刷新 result 显示真实分数、history 同步、review 可看七题型详情/评语/附件；未发布时直接访问 review 得 409 友好提示；旧三题型历史记录/旧考试正常；登录过期/断网/刷新；
  - 教师端（如 A2-4B）：登录教师→待阅卷→逐题打分/评语→发布→重复发布/发布后改分 409；非本人考试 404；学生 Token 访问教师接口 403；
  - 安全：学生网络响应不包含未发布分数/答案/参考/细则；附件必须带 Authorization 下载，不可直接拼 URL；`mvn test` 全量、`check-miniprogram.js`、真实 HTTP 闭环证据。
- **验收条件**：完成一次含全部七题型的真实考试：学生作答提交→状态 PENDING_MANUAL/NOT_READY→教师逐题人工评分→READY→发布 PUBLISHED→学生 result/history/review 显示正确分数/评语/附件；纯客观考试仍自动出分；未发布状态无分数泄露；幂等/锁定/权限测试通过；旧 V1.0 回归通过。
- **上游依赖**：A2-PRE-2/A2-4A 验收 + A2-3 验收（七题型作答与附件上传已可用）；A2-4B（若做）还依赖教师端基线。
- **不做事项**：不做撤回发布/复核/申诉；不做 AI 自动评分；不执行代码；不开放学生互评；不新增 CloudBase；不改题库/试卷/考试发布教师端既有范围（仅增加最小阅卷页，必要时保持路由隔离）。

---

## 8. A2-5：答题卡、恢复与历史详情

- **目标**：将答题卡从临时弹层升级为可用的独立/全屏答题卡组件或页面（题型分组统计、已答/未答/当前题、跳题、交卷入口）；完善考试中断/切后台/断网/重新进入的恢复与进度同步；完善历史答题详情对已发布七题型、旧考试与评语的展示。
- **页面范围**：新增 `pages/answer-card/answer-card` 或 `components/answer-card`（规划允许独立页或全屏组件；若独立页通过 `navigateTo`/`navigateBack` 传回跳题索引需避免复杂跨页状态，也可全屏 `showCard` 组件保留在 answer 页，具体在 A2-5 开工前按真机体验二选一）；`pages/answer/answer` 恢复/同步/计时校准增强；`pages/review/review` 历史详情收尾；`pages/history/history` 已发布详情入口与旧考试兼容展示。
- **API 范围**：复用 `GET /api/student/exam-records/{recordId}`、`PUT .../answers`、`POST .../submit`、`GET .../result`、`GET .../review`、`GET /api/student/history`；除非发现必要小字段（如 `serverTime` 已有），不新增 API。
- **后端改动范围**：原则无；若历史详情/答题卡统计需补充 DTO 字段，走缺陷/小改动并补测试（或前置回 A2-PRE-2 契约评审）。
- **小程序改动范围**：
  - 答题卡：按题型分组（/题号网格）、已答/未答/当前高亮、保存状态（保存中/失败待重试/已保存提示）、跳题、交卷入口；与 `questions[].answered` + 本地 dirty 状态一致；
  - 恢复：`onHide`/`onUnload` 安全冲刷未保存作答（使用异步可等待/本地草稿兜底），`dirtyQuestionId` 防重复；从 media-answer/code-answer 返回时同步局部状态；断网时本地草稿暂存、恢复网络重试并按后端为准；进入 answer 以服务端 `remainingSeconds` 校准倒计时，避免本地漂移；超时自动交卷与服务端 409 一致；
  - 历史详情：七题型已发布展示细化（FILL 逐空、SHORT 参考/评语、MEDIA 附件下载预览、CODE 文本+评语），旧考试旧快照展示旧三题型，不报字段缺失错误；
  - 旧兼容：旧记录 `releaseStatus` 空按已发布；旧三题型字段不变。
- **数据库是否需要迁移**：否。
- **测试范围**：
  - 答题卡：七题型混合卷已答/未答统计与跳题；保存中/失败状态；交卷前未保存提醒；
  - 恢复：作答中杀死/退出/切后台/返回重进继续；断网保存失败后恢复；媒体子页返回局部刷新；超时后进入提示已交卷；倒计时与服务端校准；旧三题型恢复回归；
  - 历史详情：已发布七题型/旧三题型/含评语/附件预览；未发布仍 409/隐藏；旧记录无分组字段兼容；
  - 真机：不同屏幕尺寸（小屏/大屏）、键盘遮挡、长列表滚动、返回手势；`check-miniprogram.js`；`mvn test` 回归。
- **验收条件**：考试中途退出/重进不丢答案；答题卡状态与后端一致；超时不可改答案；已发布七题型历史详情可读，旧考试兼容；真机清单逐项有记录；工作区 clean、提交与证据齐全。
- **上游依赖**：A2-3（七题型作答状态）与 A2-4（发布后 review）；答题卡/恢复的基础版本可提前到 A2-3（依赖：不依赖人工阅卷/发布字段，可先用现有 `questions[].answered` 与保存接口；提前时需明确 A2-5 仅做增强收尾并保持旧三题型兼容）。
- **不做事项**：不做错题本；不做消息/公告；不做跨设备同步草稿（仅本地草稿+服务端答案恢复）；不做离线交卷（断网必须恢复网络后提交，避免重复/伪造）；不新增未冻结接口。

---

## 9. 阶段验收门禁与版本控制

| 阶段 | 核心门禁 | 关键回归 |
|---|---|---|
| A2-0 | 8 份审计文档提交；工作区 clean；无业务代码/数据库/依赖修改；未进入 A2-1 | 现有 130 后端测试、`check-miniprogram.js`（只读运行，不作为代码改动） |
| A2-1 | 五 Tab 真实跳转/登录态/401/旧页面兼容；无假数据；截图/工具证据 | `check-miniprogram.js`、`mvn test` 130 |
| A2-2 | 大厅/分类/详情/确认页真实接口链路；409/401 处理 | `check-miniprogram.js`、后端回归 |
| A2-PRE-1 | 七题型 DTO/保存/FILL 判分/交卷状态/附件绑定测试与真实 HTTP/DB 断言 | `mvn test`（新增+130） |
| A2-3 | 七题型真实小程序作答闭环；FILL 后端得分；MEDIA 绑定/上传失败保护；CODE 不执行；真机能力记录 | `check-miniprogram.js`、`mvn test`、V1.0 旧三题型回归 |
| A2-PRE-2/A2-4A | 人工阅卷/发布状态机/脱敏/权限/幂等/锁定测试与真实 HTTP/DB 断言 | `mvn test`（新增+130） |
| A2-4 | 全七题型考试→人工阅卷→发布→学生 result/history/review 闭环；未发布不泄露；旧考试兼容 | 后端全量、`check-miniprogram.js`、真实 HTTP |
| A2-5 | 答题卡/恢复/历史详情/屏幕/键盘/断网真机验收 | 后端全量、`check-miniprogram.js`、V1.0 回归 |

- 每个阶段独立里程碑提交（信息描述实际变更）；不覆盖无关文件；每次提交前 `git status --short`、`git diff --check`、`git diff --stat` 确认只包含该阶段范围；不擅自 merge/rebase/cherry-pick/reset 已验收分支。
- 阶段报告统一使用 PASS / PARTIAL / FAIL / BLOCKED；未真机验证的能力不得标 PASS（最多 PARTIAL 并注明人工验证待办）。

---

## 10. 建议的下一步（供负责人拍板）

1. 验收 A2-0 审计报告与 8 份文档，确认是否接受“A2-PRE-1 + A2-PRE-2/A2-4A 两个后端前置阶段”。
2. 确认 A2-1 首页数据方案：推荐“现有 `exams + history` 客户端聚合”，暂不新增 `/api/student/overview`；如要求 overview，则调整 A2-1 增加后端子任务。
3. 确认 A2 开发分支从 A2-0 验收后 HEAD 创建 `feature/v1.1-a2-student-exam`；以及是否将 `main` 快进到 A1-3/A2-0 验收提交（非阻塞）。
4. 提供 5 组 Tab 图标资源（或授权 A2-1 生成/制作本地 PNG 图标）。
5. 负责人验收后，先开始 A2-1（或按拍板顺序先做 A2-PRE-1），不得越过验收门禁直接堆功能。