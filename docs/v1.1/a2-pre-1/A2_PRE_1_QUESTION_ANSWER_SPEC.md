# 考易通 EasyExam V1.1 A2-PRE-1 七题型作答规范

> 对应实现：`StudentExamService`、`StudentAnswerSaveRequest`、`StudentQuestionConfigService`、`StudentQuestionConfigService.projectSafeConfig`
> 对应合约：`A2_PRE_1_API_CONTRACT.md`

---

## 1. 题型总表

| 题型 | 编码 | gradingMode | 学生可见 `answerConfig` | 保存字段 | 保存后题目状态 | 自动判分 |
|---|---|---|---|---|---|---|
| 单选 | `SINGLE` | `AUTO` | `null`（沿用 `options`） | `answer` | `AUTO_GRADED` | 是（全对满分） |
| 多选 | `MULTIPLE` | `AUTO` | `null`（沿用 `options`） | `answer` | `AUTO_GRADED` | 是（集合完全一致满分） |
| 判断 | `JUDGE` | `AUTO` | `null`（沿用 `options`） | `answer` | `AUTO_GRADED` | 是（一致满分） |
| 填空 | `FILL` | `AUTO` | `{version,blankCount,blanks:[{no,ignoreCase}],scoring,whitespaceMode}` | `answerJson.blanks[]` | `AUTO_GRADED` | 是（见 FILL 规范） |
| 简答 | `SHORT` | `MANUAL` | `{version,minWords,maxWords,maxLength:5000}` | `answerText` | `PENDING_MANUAL` | 否 |
| 媒体 | `MEDIA` | `MANUAL` | `{version,instruction,allowedKinds,maxCount,maxFileSizeMb,textRequired,maxTextLength}` | `answerText + attachmentKeys` | `PENDING_MANUAL` | 否 |
| 编程 | `CODE` | `MANUAL` | `{version,languages,starterCode,ioExamples,maxLength:20000}` | `answerJson.language + answerText` | `PENDING_MANUAL` | 否 |

- 阅卷模式由**题型领域规则**决定：`SINGLE/MULTIPLE/JUDGE/FILL` 恒为 `AUTO`；`SHORT/MEDIA/CODE` 恒为 `MANUAL`，不依赖快照中的旧字段。
- `StudentPaperQuestion` 仅承载学生作答所需字段；标准答案、参考答案、rubric、存储路径、教师备注一律不进入学生 DTO。

---

## 2. 配置白名单投影（`StudentPaperQuestion.answerConfig`）

### FILL
- 只输出空格数量、每空编号与是否忽略大小写、计分模式、空白模式。
- **不输出** `acceptAnswers`（标准答案集合）。
- 配置解析失败时投影返回 `null`；保存/交卷需要配置时抛 409「题目配置异常，请联系教师」。

### SHORT
- 输出 `version/minWords/maxWords/maxLength=5000`。
- **不输出** `referenceAnswer`、`rubric`。

### MEDIA
- 输出 `version/instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength`。
- **不输出**任何存储路径、桶名、内部文件 ID。

### CODE
- 输出 `version/languages/starterCode/ioExamples[{input,output,explanation}]/maxLength=20000`。
- **不输出** `referenceAnswer`、隐藏用例、评分细则。

### 旧三题型
- `answerConfig` 固定为 `null`，不把旧题错误映射为新题型配置。

---

## 3. 请求级公共校验

| 项 | 规则 | 失败结果 |
|---|---|---|
| `answers` | 非空、≤100 条 | 参数校验 400 / 「答案列表不能为空」 |
| `questionId` | 非空，必须属于当前考试快照 | 「题目 ID 不能为空」/「题目不属于当前考试」 |
| 同一题重复 | 同一请求中 `questionId` 不可重复 | 400「同一道题不能重复提交答案」 |
| 未知字段 | 顶层、条目、FILL blank、CODE answerJson 严格白名单，`@JsonAnySetter` 拒绝 | 400「请求体格式错误」或具体业务消息 |
| 教师控制字段 | `score/totalScore/gradingStatus/correctAnswer/gradedBy/isCorrect` 等一律未知字段拒绝 | 400 |
| `answer` | ≤255 | 参数校验 400 |
| `answerText` | ≤20000（SHORT 另限 ≤5000） | 参数校验 400 / 业务 400 |
| `attachmentKeys` | ≤10 | 参数校验 400 |
| 幂等/失败安全 | 同值重复保存结果一致；任何校验失败不修改既有答案与附件 | — |

---

## 4. 分题型作答规则

### 4.1 SINGLE
- 仅允许 `answer`，取值必须是该题选项合法 key。
- 空白作答视为清除。
- `answerText/answerJson/attachmentKeys` 任一非空 → 400「客观选择题仅支持 answer 字段」。

### 4.2 MULTIPLE
- 仅允许 `answer`，逗号分隔的合法选项集合；必须属于该题选项。
- 重复选项 → 400「多选题答案不能包含重复选项」。
- 判分：选项集合完全一致得满分，否则 0。

### 4.3 JUDGE
- 仅允许 `answer`，合法判断值。
- 判分：与标准判断值一致得满分，否则 0。

### 4.4 FILL
- 仅接受 `answerJson.blanks`；`answer`/`answerText`/`attachmentKeys` 任一非空 → 400（如「填空题请使用 answerJson.blanks 提交，不能同时提交 answer」）。
- 严格结构：
  - `answerJson` 必须是对象，仅允许 `blanks` 字段；
  - `blanks` 必须是数组；每项必须是对象且仅允许 `no`、`value`；
  - `no` 必须为整数（不接受字符串/小数/布尔），范围 `1..blankCount`，不得重复；
  - `value` 必须为字符串，单空 ≤200 字符；不 trim，保留原始输入。
- 保存时按配置补齐全部空（缺失空按空字符串写入），保证回显结构完整；全部为空视为清除作答。
- 不读取/不返回 `acceptAnswers`。

### 4.5 SHORT
- 仅接受 `answerText`；`answer` 非空 400「简答题请使用 answerText 提交，不能同时提交 answer」；`answerJson` 非空 400；`attachmentKeys` 非空 400。
- Unicode strip 后存储；空串清除。
- 长度：≤5000；`maxWords>0` 时长度不得超过 `maxWords`；`minWords>0` 时长度不得小于 `minWords`。
- 保存即 `PENDING_MANUAL`，不自动判分。

### 4.6 MEDIA
- 仅接受 `answerText + attachmentKeys`；拒绝 `answer` 非空、`answerJson`。
- 文字：`answerText` strip 后作为 `answer_text`（全空白存 `null`）；长度 ≤`maxTextLength`；`textRequired=true` 时不得为空。
- 附件：
  - 必须为本人上传的 `fileKey`；不得提交本地路径、URL、存储路径；
  - 数量 1..min(`maxCount`,3)；`attachmentKeys` 最多 10（DTO 层）；
  - key 不重复；同请求多题不得复用同一 key；
  - 无附件且无文字 → 清除作答；
  - 有文字但 0 附件 → 400「多媒体作答题至少需要上传 1 个附件」。
- 成功保存：`answer_json={"attachmentKeys":[...]}`；`answer_text=trimmed|null`；题目状态 `PENDING_MANUAL`。
- 详细绑定安全见 `A2_PRE_1_MEDIA_ATTACHMENT_SECURITY.md`。

### 4.7 CODE
- 仅接受 `answerJson={"language":"..."}` + `answerText`；拒绝 `answer`、`attachmentKeys`。
- `answerJson` 必须为对象且严格仅 `language` 字段；`language` 必须为字符串且属于配置 `languages`。
- `answerText` strip 后 1–20000 字符；`answerText` 与 `answerJson` 同时为空视为清除；只给了语言无代码或只给代码无语言 → 400。
- 仅保存文本，不编译、不执行、不运行；保存后 `PENDING_MANUAL`。

---

## 5. 状态与回显

- 保存接口返回 `StudentSavedAnswer`：保留 `questionId/selectedAnswer/answered`，新增 `type/answerText/answerJson/attachmentKeys`；只回显学生自己的作答，不含判分结果或标准答案。
- `answered` 判定：旧三题型与 FILL 以是否有非空作答为准；SHORT/CODE 以 strip 后非空为准；MEDIA 以有附件或非空文字为准。
- 保存不修改 `exam_record` 的提交/发布状态；已交卷记录保存返回 409「本场考试已交卷，答案已锁定」。
- FILL 保存阶段不计算分数；分数只在交卷时由后端计算落库。

---

## 6. 旧客户端兼容

- V1.0 三题型请求体 `{ "answers": [ { "questionId": 1, "answer": "A" } ] }` 完全兼容。
- V1.0 记录/旧快照缺少 `answerConfig`、`gradingMode` 等扩展字段时，按题型编码与旧规则处理，不映射为 FILL。
- 旧 DTO 构造器保留，新字段在旧数据场景为 `null` 或空列表。