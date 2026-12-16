# 考易通 EasyExam V1.1 A2-3 实施前审计

- 阶段：V1.1 / A2-3「七题型学生答题体验」
- 工程路径：`D:\vibe coding\EasyExam`
- 审计日期：2026-12-16
- 分支：`feature/v1.1-a2-student-exam`
- 开工基线：`98c20221933c8e2b86fdb8352b58b2fc08f5bbce`（A2-2 PASS）
- 工作区状态：clean
- 结论：后端已具备七题型学生作答、保存、恢复、附件绑定、交卷与成绩隔离能力；A2-3 不需要修改后端代码、数据库结构、API 契约或依赖。前端主要工作量集中在 `pages/answer` 及辅助模块，另需补齐 `result`/`history` 对未发布人工题的展示。

---

## 1. 上游基线与文档核对

| 项目 | 核对结果 |
|---|---|
| 当前分支 | `feature/v1.1-a2-student-exam` |
| HEAD | `98c20221933c8e2b86fdb8352b58b2fc08f5bbce`（`docs: complete v1.1 a2-2 acceptance`） |
| 工作区 | `git status --short --branch` 仅分支行，clean |
| A2-2 验收 | `docs/v1.1/a2-2/A2_2_ACCEPTANCE.md`：**A2-2 PASS**，保留五 Tab、大厅、分类、详情、确认页，未进入 A2-3 |
| A2-PRE-1 作答规范 | `docs/v1.1/a2-pre-1/A2_PRE_1_QUESTION_ANSWER_SPEC.md` 已核对 |
| A2-PRE-1 填空判分 | `docs/v1.1/a2-pre-1/A2_PRE_1_FILL_GRADING_SPEC.md` 已核对 |
| A2-PRE-1 媒体附件安全 | `docs/v1.1/a2-pre-1/A2_PRE_1_MEDIA_ATTACHMENT_SECURITY.md` 已核对 |
| A2-PRE-1 API 合约 | `docs/v1.1/a2-pre-1/A2_PRE_1_API_CONTRACT.md` 已核对 |
| 后端现状 | 七题型 DTO、保存协议、FILL 判分、MEDIA 绑定、人工题 `PENDING_MANUAL/NOT_READY`、未发布成绩脱敏均已实现并有 200 项单测与真实 HTTP 证据 |

---

## 2. 现有答题页与可复用能力

页面目录：`easyexam-miniprogram/pages/answer/`（`answer.js`、`answer.wxml`、`answer.wxss`、`answer.json`）。

`answer.js` 当前仅支持旧三题型：

| 能力 | 现状 | A2-3 处理 |
|---|---|---|
| 路由参数 | `recordId`（`detail`/`exam-confirm`/`exam-browser` 均传 `recordId`，部分附 `examId`） | 保留 `recordId` 与原有入口，不新增页面 |
| 数据加载 | `GET /api/student/exam-records/{recordId}` 真实返回 `StudentExamPaper` | 复用并扩展七题型装饰 |
| 旧三题型 | 单选/多选/判断渲染与保存，判断值 `T/F` | 保留逻辑与字段 `answer` |
| 倒计时 | 基于 `remainingSeconds` 本地 tick，到 0 自动交卷 | 保留；服务端仍为权限与超时权威 |
| 自动保存 | 400ms 定时、`pendingSaves` 按题合并、失败重试 3 次、`saving` 串行锁 | 替换为可测试的队列模块，增加版本号防旧响应覆盖新输入、按题状态与手动重试 |
| 交卷 | 手动确认、自动超时、`submitting` 防重、409 跳结果 | 保留，增加已答/未答/未保存/MEDIA 上传中提醒、结果不确定时的 result 查询确认 |
| 异常 | 401 由 `utils/request.js` 统一清理会话并跳登录；409 跳结果；网络失败保留页面 | 保留并扩展到保存、上传、提交 |
| 答题卡 | 仅“已答/未答 + 当前”两态颜色 | 升级为五态（未作答、已作答、保存中、保存失败、当前题），颜色 + 符号/文字双编码 |
| 无 `utils/api.js` 上传能力 | 仅有请求封装，无 `wx.uploadFile` 封装 | 在 `utils/api.js` 增加 `uploadFile`、`deleteFile`，复用 Token 与错误语义 |

`utils/request.js`：

- 统一 `Authorization: Bearer <token>`；401 调用 `auth.handleUnauthorized()` 并清理 `easyexam_token/easyexam_user`、防重复 `reLaunch`；
- 422/400 等业务错误会透传后端 `message` 到 `error.message`；
- 网络失败区分超时/连接失败；不输出 Token。

`utils/auth.js`：统一储存键、登录守卫与 401 跳转，A2-3 不改动。

---

## 3. 真实学生试卷 DTO（`StudentPaperQuestion`）

来源：`easyexam-server/src/main/java/com/easyexam/student/dto/StudentPaperQuestion.java`，真实字段：

`questionId, type, content, options, score, sortOrder, selectedAnswer, answered, gradingMode, answerConfig, answerText, answerJson, attachments, gradingStatus`。

`StudentAttachmentView`：`fileKey, kind, originalName, contentType, sizeBytes`（无存储路径、上传者内部字段）。

### 3.1 七题型字段与恢复方式

| 题型 | `gradingMode` | `answerConfig` 真实字段 | 已保存恢复字段 | 保存请求体（`answers[]` 条目） |
|---|---|---|---|---|
| `SINGLE` | `AUTO` | `null` | `selectedAnswer` | `{questionId, answer:"B"}` |
| `MULTIPLE` | `AUTO` | `null` | `selectedAnswer`（逗号分隔） | `{questionId, answer:"B,C"}` |
| `JUDGE` | `AUTO` | `null` | `selectedAnswer`（`T`/`F`） | `{questionId, answer:"T"}` |
| `FILL` | `AUTO` | `version, blankCount, blanks:[{no, ignoreCase}], scoring, whitespaceMode` | `answerJson.blanks:[{no, value}]` | `{questionId, answerJson:{blanks:[{no, value}]}}` |
| `SHORT` | `MANUAL` | `version, minWords, maxWords, maxLength:5000` | `answerText` | `{questionId, answerText:"..."}` |
| `MEDIA` | `MANUAL` | `version, instruction, allowedKinds, maxCount, maxFileSizeMb, textRequired, maxTextLength` | `answerText`、`answerJson.attachmentKeys`、`attachments[]` | `{questionId, answerText:"...", attachmentKeys:["fileKey", ...]}` |
| `CODE` | `MANUAL` | `version, languages, starterCode, ioExamples:[{input,output,explanation}], maxLength:20000` | `answerText`、`answerJson.language` | `{questionId, answerJson:{language:"JAVA"}, answerText:"..."}` |

关键核实：

- `answerConfig` 是 `StudentQuestionConfigService.projectSafeConfig` 白名单投影，**不含** `acceptAnswers/referenceAnswer/rubric/存储路径`，学生端不得据此推断或展示标准答案。
- 配置解析异常时投影为 `null`；此时保存会返回 409「题目配置异常，请联系教师」。前端遇到 `answerConfig=null` 的新题型应禁用编辑并显示配置异常提示，不能伪装可作答。
- 旧 V1.0 三题型的 `answerConfig` 为 `null`，`gradingMode` 为 `null`，按题型编码继续走旧逻辑。
- 判断值前端沿用 `T/F`；`StudentAnswerGrader.normalizeJudgeOrNull` 接受 `T/TRUE/正确/1` 与 `F/FALSE/错误/0`。
- 多选题前端按字母序 `sort` 后以 `,` 连接。
- `StudentExamPaper.answeredCount/unansweredCount` 为后端已保存口径；页面用保存响应更新。

### 3.2 FILL 空格与判分

- 空格数量与编号来自 `answerConfig.blanks`（`no` 为整数从 1 开始；`blankCount` 为总空数）；每空有 `ignoreCase`。
- 保存请求 `answerJson.blanks` 每项严格仅 `no` 与 `value`；`no` 必须是整数，`value` 必须是字符串且单空 ≤200 字符；不允许数字/null 替代；后端不 trim 保存原始字符串，并按配置补齐全部空。
- 全部空为空或空白时后端删除作答记录，`answered=false`。
- 判分完全由后端 `FillAnswerGrader` 在交卷时执行，支持 `ALL_OR_NOTHING/PER_BLANK`、`EXACT/TRIM/TRIM_COLLAPSE`、NFKC、`ignoreCase`、`acceptAnswers` 多答案。**前端不实现任何判分规则**，仅按原格式提交并回显。
- 前端不得在保存阶段计算对错或分数。

### 3.3 SHORT

- 后端 `stripEdges(answerText)` 后：空串删除作答（`answered=false`）；≤5000；`maxWords>0` 时长度 ≤`maxWords`；`minWords>0` 时长度 ≥`minWords`，否则 400。
- 保存成功题目状态 `PENDING_MANUAL`，无自动分数、无对错。
- 前端长度按 Java `String.length` 同口径的 JS UTF-16 `length` 展示；输入框 `maxlength` 取 `min(5000, maxWords>0?maxWords:5000)`。
- 低于 `minWords` 或超出上限属于本地可预判的校验失败：显示明确提示并暂不提交该题，不把它伪装成已保存；完成输入后再自动保存。

### 3.4 MEDIA

- 后端配置：`allowedKinds`（`IMAGE/AUDIO/VIDEO/DOC` 子集）、`maxCount`（后端实际上限 `min(config.maxCount,3)`）、`maxFileSizeMb`、`textRequired`、`maxTextLength`。
- 保存规则：
  - 只接受 `answerText + attachmentKeys`；不得传 `answer`/`answerJson`；
  - 附件 key 必须是本人经 `POST /api/files` 上传得到的 `fileKey`；数量 1..`min(maxCount,3)`；不得重复、不得跨题复用；
  - 有文字无附件 → 400「多媒体作答题至少需要上传 1 个附件」；`textRequired=true` 且无文字 → 400「多媒体题必须填写文字说明」；
  - 无附件且无文字 → 清除作答并释放绑定；
  - 成功保存 `answer_json={"attachmentKeys":[...]}`、`answer_text=trimmed|null`、`PENDING_MANUAL`；旧附件若不再使用回退 `TEMP` 并清空绑定字段；
  - 文件删除保护：`BOUND` 文件删除返回 409「文件已被作答记录引用，不能删除」。
- 恢复：`StudentPaperQuestion.attachments` 返回已绑定附件视图，`answerJson.attachmentKeys` 返回 key 顺序；页面以 `attachments` 元数据恢复状态为“已绑定”，不能仅凭 key 数组虚构文件名。

### 3.5 CODE

- 语言枚举真实值：`JAVA、PYTHON、C、CPP、JAVASCRIPT`（`CodeAnswerConfig.CodeLanguage`）。
- 学生端只展示配置 `languages` 中的语言；后端校验 `language` 必须精确匹配枚举大写值，前端不得补充配置之外的语言。
- 保存：`answerJson` 严格仅 `language`；`answerText` strip 后 1–20000 字符；代码非空时必须选语言；清空则 `answered=false`；不编译、不执行、不测试代码。
- 恢复：`answerText` + `answerJson.language`；若历史值不在当前允许语言内，前端不得静默伪造，置空并要求重新选择。
- 后端返回 `ioExamples` 与 `starterCode` 仅作展示/辅助填入，不作为已作答。

### 3.6 自动判分与人工阅卷响应差异

| 场景 | 答题页 DTO | 保存后 `gradingStatus` | 交卷后记录 | result/history 分数 |
|---|---|---|---|---|
| SINGLE/MULTIPLE/JUDGE/FILL | `gradingMode=AUTO` | `AUTO_GRADED` | 纯客观 `AUTO_COMPLETED/PUBLISHED` | 立即返回真实分数/计数 |
| SHORT/MEDIA/CODE | `gradingMode=MANUAL` | `PENDING_MANUAL` | `PENDING_MANUAL/NOT_READY` | 分数与计数均为 `null`，`hasManualQuestions=true` |

- 保存接口 `StudentAnswerSaveResult` 返回 `recordId/status/savedCount/answeredCount/answers[]`；`answers[]` 项含 `questionId/selectedAnswer/answered/type/answerText/answerJson/attachmentKeys`，不含分数、对错或标准答案。
- 当前 `pages/result` 与 `pages/history` 仍按 V1.0 假设展示 `totalScore`/计数，对 `null` 会显示空分或误导性自动判分说明；这是 A2-3 需要在本阶段补齐的展示缺口（不改后端）。

---

## 4. 接口与权限核实

### 4.1 学生答题相关端点（无新增）

| 方法与路径 | 用途 | 关键行为 |
|---|---|---|
| `GET /api/student/exam-records/{recordId}` | 加载/恢复试卷 | 本人记录；非本人 404；七题型扩展 DTO 与附件视图 |
| `PUT /api/student/exam-records/{recordId}/answers` | 保存答案 | 事务；同值幂等；旧三题型与七题型协议；已交卷/超时 409；未知字段 400；MEDIA 绑定校验 |
| `POST /api/student/exam-records/{recordId}/submit` | 交卷 | 幂等；含人工题 `PENDING_MANUAL/NOT_READY`；超时后端状态机；重复交卷返回既有结果 |
| `GET /api/student/exam-records/{recordId}/result` | 交卷结果 | 未发布分数/计数 `null`；用于提交结果不确定时核对 |
| `POST /api/student/exams/{examId}/start` | 确认页开始/恢复 | 已有进行中记录恢复返回既有 `recordId`，不重复创建 |

保存接口幂等：重复保存相同答案结果一致；失败事务回滚不改既有答案与附件。保存接口不是“补丁式”，每个条目按题型整题覆盖；因此前端应对每题提交完整当前答案（FILL 全部空、MEDIA 全量 key、CODE 语言+全文）。

### 4.2 文件上传/下载/删除真实规则

来源：`FileController`、`FileStorageService`、`FileValidationService`、`FileKind`、`application.yml`。

| 端点 | 真实协议与限制 |
|---|---|
| `POST /api/files?kind=KIND` | `multipart/form-data`，字段名 `file`；`kind` 可省略但建议传；成功返回 `ApiResponse<FileUploadResponse>`：`fileId/fileKey/kind/originalName/contentType/sizeBytes/sha256/status/url`。当前登录用户为上传者；初始 `TEMP` |
| `GET /api/files/{fileKey}` | 仅上传者本人可读（其他学生/教师均 404）；响应带 `Content-Disposition: attachment`、`X-Content-Type-Options: nosniff`、`no-store` |
| `DELETE /api/files/{fileKey}` | 仅本人 TEMP 可删；BOUND 已引用返回 409「文件已被作答记录引用，不能删除」；他人/不存在 404 |

上传安全与配额：

- 扩展名白名单与类别：`IMAGE` = jpg/jpeg/png/webp（单文件 5MB）；`AUDIO` = mp3/m4a/aac（10MB）；`VIDEO` = mp4/mov（20MB）；`DOC` = pdf/doc/docx/txt/zip（10MB）。
- 全局配置单文件上限 20MB，multipart 单文件 25MB、请求 26MB；超限返回 413。
- 后端校验扩展名、魔数、MIME 兼容性、类别提示；前端预校验不能替代后端。
- 绑定配额：MEDIA 单题附件 1..min(`config.maxCount`,3)，本题总字节 ≤60MB，本场记录 ≤200MB。
- 上传响应 `url` 是受控下载地址；**学生端不得自行拼接存储路径**，只能使用后端返回的 `fileKey` 绑定；恢复出的附件视图无 URL，页面不自行拼接下载地址。
- 前端不得把 `wx` 本地临时路径当 `fileKey`；不得输出 Token 到日志；不得删除仍被答案引用的附件（BOUND 仅通过重新保存解除绑定，不直接调用 DELETE）。

### 4.3 前端上传能力

- `utils/api.js` 无上传函数；`utils/request.js` 仅 `wx.request`。A2-3 将新增基于 `wx.uploadFile` 的 `uploadFile(filePath, kind)`（带 `Authorization`，不打印 Token）与基于统一 `request` 的 `deleteFile(fileKey)`。
- 微信小程序选择能力边界：
  - 图片/视频：`wx.chooseMedia`（`mediaType:['image'|'video']`，`sourceType:['album','camera']`）。
  - 音频/文档及其他本地文件：`wx.chooseMessageFile`（从聊天文件选择，`extension` 按白名单限定）。
  - 两者不可互相替代；“所有类型同一个 API”不成立。
  - 开发者工具模拟器中的原生文件选择框与真机能力不同，真实 UI 验收需明确记录使用了哪种方式与工具环境，不能伪造真机结论。

---

## 5. 交卷后与成绩边界

- 交卷成功后后端锁定答卷，继续保存返回 409「本场考试已交卷，答案已锁定」；前端 `submitting/expired` 锁输入并在成功后 `redirectTo` 结果页。
- 纯客观卷（旧三题型或加 FILL）交卷即 `PUBLISHED`，结果页展示真实分数；含 SHORT/MEDIA/CODE 的交卷记录为 `PENDING_MANUAL/NOT_READY`，`result`/`history` 返回 200 且分数与计数为 `null`；`review` 返回 409「成绩尚未开放」。
- 前端不得将 `null` 显示为 0 分，不得在待阅卷时展示“自动判分完成/自动计算”文案；结果页与历史页须按 `releaseStatus/gradingStatus` 显示“待教师阅卷/成绩尚未发布”，隐藏分数与答题详情入口（或点击后由后端 409 受控提示）。
- A2-3 不实现人工阅卷与成绩发布接口/页面。

---

## 6. 本阶段需要修改/新增的文件

### 6.1 前端代码（仅小程序）

| 文件 | 变更 |
|---|---|
| `utils/answer-model.js`（新增） | 七题型元数据、DTO 装饰/恢复、空值与作答判定、保存请求序列化与本地预校验、答题卡状态计算、文件类型标签与格式化 |
| `utils/answer-saver.js`（新增） | 自动保存队列：防抖、按题版本号、串行 flush、旧响应不覆盖新输入、有限重试、失败保留、手动重试、flushAll |
| `utils/answer-media.js`（新增） | 客户端附件预校验（扩展名/类别/大小/数量/重复）、上传状态与文案、picker 参数、附件元数据装饰 |
| `utils/api.js` | 新增 `uploadFile(filePath, kind)`（`wx.uploadFile`）与 `deleteFile(fileKey)` |
| `pages/answer/answer.js` | 七题型加载/渲染数据/输入/上传/保存/恢复/交卷编排；保留倒计时与 401/409 处理 |
| `pages/answer/answer.wxml` | 七题型渲染分支、附件列表/按钮、升级答题卡图例与状态 |
| `pages/answer/answer.wxss` | 现代教育产品风格、七题型输入区、附件卡片、五态答题卡、四档响应式 |
| `pages/result/result.js` / `.wxml` / `.wxss` | 未发布人工题展示“待教师阅卷/成绩尚未发布”，不显示 0 分/空分/自动判分说明 |
| `pages/history/history.js` / `.wxml` / `.wxss` | 未发布记录不显示空分或 null 计数，展示“待阅卷/待发布” |
| `scripts/check-miniprogram.js` | 不改；新增文件由全量扫描覆盖 |

### 6.2 不需要修改

- 后端 Java 代码、POM、配置、数据库 schema/migration、API 契约、文件安全机制、A2-1/A2-2 已验收页面（大厅/分类/详情/确认/五 Tab）均不改。
- 不新增页面路由；`app.json` 不改。

### 6.3 测试与证据（新增）

- `scripts/verify-v11-a2-3.js`：纯逻辑 + 页面 mock 自动化（七题型、MEDIA 专项、CODE 专项、自动保存/恢复/交卷/旧三题型兼容）。
- `scripts/verify-v11-a2-3-compiler.js`：官方 wcc/wcsc 全量编译。
- `scripts/verify-v11-a2-3-http.js`：真实后端/MySQL HTTP 联调，使用开发库独立测试考试数据（不修改 A2-2 数据）。
- 真实 DevTools 采集脚本（保存在 `logs/`，不入库）：390×844 交互全流程与四档尺寸截图/布局审计。
- 证据目录 `docs/evidence/v11-a2-3/`。

---

## 7. 是否需要后端修改

**不需要。** 经代码核对：

- 七题型 DTO、白名单配置、FILL 自动判分、SHORT/MEDIA/CODE 待人工、MEDIA 绑定/替换/配额/删除保护、未发布成绩隔离均已存在并通过 200 项后端测试；
- 文件上传/删除端点与权限规则完整，无需新增接口；
- 现有 `start` 幂等恢复与 `submit` 幂等满足前端恢复/防重复交卷需要；
- 唯一发现的前端缺口是 `result`/`history` 对 `null` 未发布分数的展示，属于小程序端 A2-3 范围。

如真实联调发现后端缺陷，将先记录问题报告与复现，不擅自修改后端。

---

## 8. 测试矩阵

### 8.1 题型与保存协议

| 题型 | 渲染 | 输入/恢复 | 自动保存载荷 | 边界 |
|---|---|---|---|---|
| SINGLE | 选项单选 | `selectedAnswer` | `{answer}` | 空清除 |
| MULTIPLE | 多选 | `selectedAnswer` 逗号 | `{answer}` 排序逗号 | 空清除 |
| JUDGE | 正确/错误 | `T/F` | `{answer:"T"/"F"}` | 空清除 |
| FILL | 动态多空输入、逐空状态 | `answerJson.blanks` 按 no 回显 | `{answerJson:{blanks:[{no,value}]}}` 全量字符串 | 全空清除、部分填写、200 字符、空白保留 |
| SHORT | 多行文本、字数 | `answerText` | `{answerText}` | 空清除、minWords/maxWords/5000、长度提示 |
| MEDIA | 文本 + 附件列表/上传/重试/移除 | `answerText` + `attachments` | `{answerText,attachmentKeys}` | 无附件仅文字阻止、textRequired、数量、类型、大小、上传中/失败、替换、重复绑定 |
| CODE | 语言选择 + 等宽多行编辑 | `answerText` + `answerJson.language` | `{answerJson:{language},answerText}` | 5 语言、非法语言、空清除、20000 字符、缩进换行特殊字符 |

### 8.2 自动保存、恢复与状态

- 防抖 400–500ms，不逐键请求；并发修改只保留最新版本；旧响应不覆盖新输入；答案按题状态：idle/dirty/saving/saved/error/blocked；网络失败有限重试并保留草稿；手动重试；`flushAll` 用于交卷前。
- 恢复：重新进入 `pages/answer` 只从 `GET /exam-records/{id}` 回显，不依赖页面缓存；七题型答案、MEDIA 绑定的 fileKey/元数据、CODE 语言与代码、答题卡状态、倒计时按后端 `remainingSeconds`。
- 答题卡：未作答 ○、已作答 ✓、保存中 …、保存失败 !、当前题外圈/“当前”角标；文字与颜色双编码；点击跳题；MEDIA 仅在保存成功绑定后 `savedAnswered=true` 才显示已作答。

### 8.3 交卷与状态

- 手动交卷弹窗展示已答/未答/未保存/MEDIA 上传状态，确认后先 flush 再提交；提交锁防连点；网络超时提交后通过 `result` 确认状态，不误报；409 跳既有结果页；交卷成功跳 `result`。
- 纯客观记录结果正常展示；含人工题记录 `result/history` 显示待教师阅卷/成绩未发布，不显示 0 分/空分，`review` 入口按未开放处理。

### 8.4 兼容与异常回归

- 旧三题型 `answer` 载荷、旧快照、旧已交卷记录、超时由后端状态机处理、重复交卷幂等、401 统一跳登录、409 业务冲突；
- A2-1 五 Tab、A2-2 大厅/分类/详情/确认页入口与既有证据不被覆盖；`answer` 仍接受 `recordId`（可带 `examId`）。

### 8.5 真实运行与四档视觉

- 真实微信开发者工具 + 后端 8080 + 真实七题型测试考试：七题型切换、输入、自动保存、离开后恢复、答题卡跳题、MEDIA 选择与上传（图片/音频/视频/文档可用性按工具实际能力记录）、CODE 输入、交卷、纯客观与含人工题两种结果。
- 四档尺寸 375×667、390×844、430×932、768×1024：真实截图与布局边界审计，检查横向滚动、底部遮挡、卡片溢出、文字截断/重叠、输入区与按钮可点击、答题卡弹层滚动、安全区。