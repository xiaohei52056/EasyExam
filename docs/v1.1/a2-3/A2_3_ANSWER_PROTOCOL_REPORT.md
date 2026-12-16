# 考易通 EasyExam V1.1 A2-3 学生答案协议报告

- 依据：`docs/v1.1/a2-pre-1/` 已验收协议 + 真实后端代码 + 本阶段真实 HTTP/MySQL 联调
- 结论：A2-3 **未新增或修改后端 API 与数据库结构**；前端按真实 DTO 与 A2-PRE-1 协议接入七题型。

---

## 1. 真实 DTO 字段

### 1.1 `StudentPaperQuestion`（`GET /api/student/exam-records/{recordId}`）

真实字段：`questionId, type, content, options, score, sortOrder, selectedAnswer, answered, gradingMode, answerConfig, answerText, answerJson, attachments, gradingStatus`。

- `StudentAttachmentView`：`fileKey, kind, originalName, contentType, sizeBytes`。
- 学生响应不含标准答案、参考要点、rubric、附件存储路径或 `acceptAnswers`。
- `answerConfig` 为后端白名单投影；FILL/SHORT/MEDIA/CODE 配置异常时可能为 `null`，旧 V1.0 三题型正常为 `null`。

### 1.2 七题型恢复字段与保存载荷

| 题型 | 恢复字段 | `PUT /api/student/exam-records/{recordId}/answers` 的 `answers[]` 条目（严格不传多余字段） |
|---|---|---|
| `SINGLE` | `selectedAnswer`（选项 key） | `{questionId, answer:"B"}` |
| `MULTIPLE` | `selectedAnswer`（逗号分隔） | `{questionId, answer:"A,C"}`（大写、去重、字母序） |
| `JUDGE` | `selectedAnswer`（`T`/`F`） | `{questionId, answer:"T"}` |
| `FILL` | `answerJson.blanks:[{no,value}]` | `{questionId, answerJson:{blanks:[{no:1,value:"springboot"},...]}}`（全部空格、值为字符串） |
| `SHORT` | `answerText` | `{questionId, answerText:"..."}` |
| `MEDIA` | `answerText`、`attachments[]`、`answerJson.attachmentKeys` | `{questionId, answerText:"...", attachmentKeys:["fileKey1","fileKey2"]}` |
| `CODE` | `answerText`、`answerJson.language` | `{questionId, answerJson:{language:"PYTHON"}, answerText:"..."}` |

### 1.3 清空作答

- SINGLE/MULTIPLE/JUDGE：`answer:""`；后端将 `answered=false` 并清除作答。
- FILL：所有空格无有效文本（空串/纯空白）时仍按配置结构提交 `answerJson.blanks`；后端删除作答、`answered=false`。
- SHORT/MEDIA/CODE：提交空文本/空附件列表/空代码；后端清除作答。
- MEDIA 全部解绑时 `attachmentKeys: []` 且 `answerText: ""`，后端释放原 BOUND 附件（回退 `TEMP` 并清绑定字段）。

---

## 2. 保存接口真实响应与幂等

`PUT /api/student/exam-records/{recordId}/answers`

请求体：`{ "answers": [ ... ] }`（一次可提交多题，前端队列按题合并后在途批次发送）。

真实响应 `ApiResponse<StudentAnswerSaveResult>` 的 `data` 字段：

| 字段 | 含义 |
|---|---|
| `recordId` | 考试记录 ID |
| `answeredCount` | 后端已保存作答数 |
| `unansweredCount` | 未作答数 |
| `answers[]` | 本次保存后的题目答案结果，含 `questionId/selectedAnswer/answered/type/answerText/answerJson/attachmentKeys` 等；**不含分数/对错/标准答案** |
| `serverTime` | 服务端时间 |

> 审计阶段预判的 `savedCount/status` 并不存在；实现以真实 `answers[]` 回写单题 `savedAnswered` 与页面计数。真实 HTTP 已验证响应不泄漏判分/对错/分数。

### 2.1 幂等与覆盖语义

- 同值重复保存：幂等；数据库 `answer_record` 同一记录同一题仅一行，不产生重复行。
- 保存为整题覆盖（非补丁）：前端每次发送当前题完整答案（FILL 全空、MEDIA 全量 key 顺序、CODE 语言+全文）。
- 事务：失败回滚，不改既有答案/附件绑定。
- 已交卷后再保存返回 **409**「本场考试已交卷，答案已锁定」。
- 保存阶段不计算分数；`FILL` 自动判分发生在交卷时。

---

## 3. 各题型协议边界

### 3.1 FILL

- `answerConfig`：`version, blankCount, blanks:[{no, ignoreCase}], scoring, whitespaceMode`；不含可接受答案。
- `blanks[].no` 必须为整数且来自配置；`value` 必须为字符串，单空 ≤200 字符。
- 后端保存保留原始字符串，不 trim；`no` 重复、越界/未知空号返回 400。
- 判分由后端 `FillAnswerGrader` 执行，规则与真实 HTTP 验证结果：
  - `ALL_OR_NOTHING` + NFKC 归一化 + `ignoreCase` + `TRIM` 全对：两题合计 **20 分**并发布。
  - 部分空 + 大小写区分：`ALL_OR_NOTHING` 题 0 分；`PER_BLANK` 仅第一空正确得 **5 分**，总体 `totalScore=5`，题级 `correctCount=0/wrongCount=2`（仅全对才计题级 correct）。
- 前端不实现任何判分、NFKC/大小写/空白规则；原样提交并回显。

### 3.2 SHORT

- 配置：`version, minWords, maxWords, maxLength`（最大 5000）。
- 后端 `stripEdges`：空串删除作答；长度受 `maxLength/minWords/maxWords` 限制，不满足返回 400。
- 前端在保存前做同口径预校验（字数/最低字数），不满足记为 `blocked` 不发送；达到条件自动保存。
- 保存后 `gradingStatus=PENDING_MANUAL`，无分数/无对错。

### 3.3 MEDIA

- 配置：`version, instruction, allowedKinds, maxCount, maxFileSizeMb, textRequired, maxTextLength`；后端实际单题附件上限 `min(maxCount,3)`。
- 保存时至少 1 个有效附件（仅文字无附件返回 400）；`textRequired=true` 时必须有文字；附件 key 必须为本人上传得到的 `fileKey` 且不得重复/跨题复用；越权绑定被拒绝且不落库。
- 恢复返回 `attachments[]` 元数据与 `answerJson.attachmentKeys`；前端以 `attachments[]` 恢复“已绑定”，不自行拼接下载 URL。
- 已绑定附件不可直接 DELETE（409）；替换/移除通过重新保存全量 key 解绑后，旧附件回退 TEMP 才可删除。

### 3.4 CODE

- 语言枚举真实值：`JAVA、PYTHON、C、CPP、JAVASCRIPT`。
- 配置：`version, languages, starterCode, ioExamples, maxLength`（≤20000）。
- 非空代码必须带配置允许的语言；`answerJson` 仅含 `language`；`answerText` 经后端 `stripEdges`（首尾空白去掉，内部换行/缩进/特殊字符保留），长度 1..20000。
- 非法语言保存返回 400；空代码清除作答。
- CODE 为 MANUAL：仅代码文本提交，不编译、不执行、不测试，交卷后待教师人工评分。

---

## 4. 业务异常真实语义（本阶段实测）

| HTTP/场景 | 真实语义 | 前端处理 |
|---|---|---|
| 401 | Token 失效/缺失 | `request.js`/`uploadFile` 统一清理会话并由 `auth.handleUnauthorized()` 跳登录；不重复跳转 |
| 403 | 角色/权限不足（如教师访问学生接口） | 受控错误提示 |
| 404 | 非本人记录/不存在/不可见 | 受控错误，不泄露他人信息 |
| 400 | 协议/配置/校验错误（非法空号、非法语言、MEDIA 仅文字、非法文件等） | 保存进入 `error`/`blocked`，保留草稿并可修改/重试；上传失败可重试或移除 |
| 409 | 状态冲突：已交卷、成绩未开放、考试未发布或已关闭、删除被引用附件 | 答题加载/保存/提交冲突跳既有结果页；上传删除 409 转绑定移除；成绩未发布不展示详情 |
| 413 | 上传文件超过大小上限 | 上传失败展示后端消息，可重试/移除 |
| 5xx/超时/断网 | 服务暂不可用或网络不确定 | 保存有限重试后 `error` 可手动重试；交卷先查 `result` 核对，绝不臆造结果 |

补充实测：`POST /api/student/exams/{examId}/start` 对不存在/未发布/已关闭考试返回 **409**「考试未发布或已关闭」，不是 404；A2-2 确认页按 409 语义受控展示。

---

## 5. 交卷与成绩隔离协议

- 交卷：`POST /api/student/exam-records/{recordId}/submit`，幂等；重复提交返回既有结果且不重复评分。
- 七题型混合考试交卷后：客观题（SINGLE/MULTIPLE/JUDGE/FILL）自动判分完成；人工题（SHORT/MEDIA/CODE）保留 `PENDING_MANUAL`，记录 `releaseStatus=NOT_READY`。
- `GET /result` 与 `GET /history` 在未发布时返回 200，但 `totalScore/objectiveScore/correctCount/wrongCount/unansweredCount` 等为 `null`；`getReview` 返回 409「成绩尚未开放」。
- 前端守卫：仅当 `releaseStatus === 'PUBLISHED' && totalScore != null` 时展示分数与答题详情入口；否则显示待阅卷/待发布说明，不把 `null` 显示成 0。
- `ui-records-db.txt` 显示数据库 `exam_record` 内部仍会保存暂定 `objective_score`（如 record 681 为 30），但学生 API 在 `NOT_READY` 时脱敏返回 `null`；前端只按 API 发布状态展示，不直接读库。

---

## 6. 真实 HTTP 验证摘要

脚本：`scripts/verify-v11-a2-3-http.js`，证据：`docs/evidence/v11-a2-3/http-a2-3.json`（**59/59 PASS**），种子 SQL：`a2-3-seed.sql`。

覆盖：七题型保存/恢复/幂等、FILL 全对与部分得分、MEDIA 图片/音频/视频/文档上传与绑定/替换/解绑/删除保护/越权、CODE 允许语言与非法语言、SHORT/MEDIA/CODE 人工待阅卷、交卷幂等、未发布分数全 null、review 409、交卷后保存/取卷 409、跨学生 404、教师 403、开考前/已结束/不存在 start 409、重复 start 同记录幂等。

最新成功批次种子 suffix `475144`：题目 105–112、试卷 69/70、考试 165（混合）/166（FILL 全对）/167（FILL 部分）/168（未开始）/169（已结束）；记录 673（混合已交卷）、674（第二学生）、675（全对）、676（部分）。