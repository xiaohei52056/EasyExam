# 考易通 EasyExam V1.1 题型体系规范（QUESTION_TYPE_SPEC）

- 适用阶段：V1.1 Phase A0（设计定稿）；A1 起按本规范实现
- 文档性质：数据契约与业务规则规范，不是实现完成声明
- 目标：在不破坏 V1.0 三种客观题与既有成绩口径的前提下，把题型体系扩展为 7 种，并明确每种题型的配置、作答、存储、判分与展示规则

---

## 1. 设计原则

1. **七种题型、两类评卷方式**：客观自动题型 4 种（`SINGLE`、`MULTIPLE`、`JUDGE`、`FILL`），人工阅卷题型 3 种（`SHORT`、`MEDIA`、`CODE`）。
2. **向后兼容**：V1.0 已有 `question`、`paper_snapshot`、`answer_record`、`exam_record` 数据不改语义；新增字段可空或带兼容默认值；旧 3 题型校验、判分、响应、CSV、测试保持不变。
3. **配置与答案分离**：客观题的 `answer` 继续保存机器可判定的规范答案；复杂题型（填空/简答/多媒体/代码）的权威配置统一放 `answerConfig`，`answer` 仅保留 ≤255 字符的兼容展示摘要。
4. **服务端权威**：答案规范化、判分、得分、正确/错误统计全部由后端完成；客户端只提交原始作答内容，禁止提交得分、判分结果或最终成绩。
5. **答案不进学生作答接口**：除成绩发布后的 `review` 接口外，任何学生接口不得返回 `answer`、`answerConfig`、`analysis`、参考答案或评分要点。
6. **不执行代码**：`CODE` 题型 V1.1 只做“代码文本提交 + 教师人工阅卷”，不引入在线编译、运行、沙箱或判题机。
7. **不单独开发排序题/连线题**：用 `SINGLE`（排序位置选择）或 `MULTIPLE`（匹配集合选择）在题干中说明即可替代。

---

## 2. 七种题型总表

| 类型码 | 中文名 | 评卷方式 | 判分 | 学生作答形态 | V1.1 阶段 |
|---|---|---|---|---|---|
| `SINGLE` | 单选题 | `AUTO` | 自动 | 单选一个选项（A–H） | V1.0 已有，保持 |
| `MULTIPLE` | 多选题 | `AUTO` | 自动 | 多选选项集合 | V1.0 已有，保持 |
| `JUDGE` | 判断题 | `AUTO` | 自动 | 正确 / 错误 | V1.0 已有，保持 |
| `FILL` | 填空题 | `AUTO` | 自动 | 1–10 个空，每空文本 | A1 配置与题库；A2 作答与判分 |
| `SHORT` | 简答题 / 论述题 | `MANUAL` | 人工 | 长文本（≤5000 字符） | A1 配置与题库；A2/A3 作答与阅卷 |
| `MEDIA` | 多媒体作答 | `MANUAL` | 人工 | 附件 1–3 个 + 可选文字说明 | A1 上传基础；A2 作答；A3 阅卷 |
| `CODE` | 编程代码提交 | `MANUAL` | 人工 | 选择语言 + 代码文本（≤20000 字符） | A1 配置与题库；A2 作答；A3 阅卷 |

补充规则：

- `gradingMode` 由题型唯一决定，服务端强制校验，前端不可自由指定为相反值：AUTO 集合 = `{SINGLE, MULTIPLE, JUDGE, FILL}`；MANUAL 集合 = `{SHORT, MEDIA, CODE}`。
- 题型码使用大写英文枚举字符串，数据库 `question.type VARCHAR(20)`、`answer_record.question_type VARCHAR(20)` 长度足够，无需改列类型。
- 题型只允许以上 7 个值；其他任何值（如 `FILL_BLANK`、`ESSAY`、`CODING`）一律返回 400“不支持的题型”。

---

## 3. 公共数据契约

### 3.1 `question` 表扩展（A1 迁移）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `grading_mode` | `VARCHAR(20)` | NOT NULL DEFAULT `'AUTO'` | `AUTO` / `MANUAL`；由题型推导并冗余存储，便于查询 |
| `answer_config` | `JSON` | NULL | 复杂题型结构化配置；旧 3 题型为 NULL |

既有字段保持不变：`answer VARCHAR(255) NOT NULL`、`options JSON NULL`、`content TEXT`、`analysis TEXT`、`difficulty`、`default_score DECIMAL(5,2)`。

`answer` 字段的统一用法：

| 题型 | `answer` 列内容 | 权威来源 |
|---|---|---|
| `SINGLE` | 单个选项键，如 `B` | `answer` |
| `MULTIPLE` | 去重排序后的逗号串，如 `A,C` | `answer` |
| `JUDGE` | `T` 或 `F` | `answer` |
| `FILL` | 服务端生成的可读摘要（≤255，超长截断），如 `1:reactive|响应式对象; 2:setup` | `answerConfig.blanks` |
| `SHORT` | 参考答案前 255 字符摘要（可为空串） | `answerConfig.referenceAnswer` |
| `MEDIA` | 固定说明文本“多媒体作答，按评分要点人工阅卷” | `answerConfig` |
| `CODE` | 固定说明文本“代码人工阅卷，无唯一答案” | `answerConfig` |

### 3.2 接口与快照中的 `answerConfig`

- 接口请求/响应与 `paper_snapshot` 中，`answerConfig` 是 **JSON 对象**（不是转义字符串）；数据库中 `question.answer_config` 为 MySQL `JSON` 列。
- `paper_snapshot` 每个题目快照项新增两个字段：`gradingMode`（字符串）与 `answerConfig`（JSON 对象或 null）。
- 旧快照缺失这两个字段时：`gradingMode` 按题型推导（旧 3 题型恒为 `AUTO`），`answerConfig` 视为 null；保证 V1.0 已发布考试可继续读取。

### 3.3 学生作答存储（`answer_record` 扩展）

| 字段 | 类型 | 说明 |
|---|---|---|
| `answer` | `VARCHAR(255)`（既有） | 旧 3 题型规范答案；新题型保留空串 |
| `answer_text` | `MEDIUMTEXT NULL` | `SHORT` 正文、`CODE` 源代码、`MEDIA` 文字说明 |
| `answer_json` | `JSON NULL` | `FILL` 各空答案、`CODE` 所选语言、`MEDIA` 附件键列表 |
| `grading_status` | `VARCHAR(20)` NOT NULL DEFAULT `'AUTO_GRADED'` | `AUTO_GRADED`（客观自动）/ `PENDING_MANUAL`（待人工）/ `GRADED_MANUAL`（人工完成） |
| `graded_by` | `BIGINT NULL` | 人工阅卷教师 ID；未作答系统自动计 0 时为 NULL |
| `graded_at` | `DATETIME NULL` | 人工阅卷/自动计 0 时间 |
| `grader_comment` | `VARCHAR(1000) NULL` | 教师评语；未作答自动计 0 时写入系统说明 |

各题型存储映射：

| 题型 | `answer` | `answer_text` | `answer_json` |
|---|---|---|---|
| SINGLE / MULTIPLE / JUDGE | 规范答案（如 `B`、`A,C`、`T`） | NULL | NULL |
| FILL | `''` | NULL | `{"blanks":[{"no":1,"value":"reactive"},{"no":2,"value":"setup"}]}` |
| SHORT | `''` | 学生正文 | NULL |
| MEDIA | `''` | 文字说明（可空串） | `{"attachmentKeys":["f_xxx","f_yyy"]}` |
| CODE | `''` | 源代码 | `{"language":"JAVA"}` |

> 空答案约定：学生清空某题时，旧 3 题型沿用 V1.0 的“删除该 `answer_record` 行”策略；新 4 题型保留行但把对应内容置空，`grading_status` 回到初始值（AUTO 题为 `AUTO_GRADED`，人工题为 `PENDING_MANUAL`），以便恢复答题与统计题数稳定。

---

## 4. 逐题型规范

### 4.1 `SINGLE` 单选题（保持 V1.0）

- 评卷：`AUTO`；`answerConfig = null`。
- 校验：选项 2–8 个，键为 A–H 且不重复，文本非空（沿用 `QuestionAnswerNormalizer`）；`answer` 必须是其中一个选项键，统一大写。
- 作答：一个选项键；空视为未作答。
- 判分：`studentAnswer == answer` 得满分，否则 0 分；未作答 0 分。
- 兼容：完全沿用现有实现与测试。

### 4.2 `MULTIPLE` 多选题（保持 V1.0）

- 评卷：`AUTO`；`answerConfig = null`。
- 校验：选项 2–8 个；`answer` 至少 2 个、均在选项内，服务端去重排序为 `A,C` 形式。
- 作答：可接受 `A,C`、`c,a`、`A C` 等写法，规范化去重排序；空视为未作答。
- 判分：选项集合完全一致得满分，**否则 0 分，无部分分**（保持 V1.0 规则）。
- 兼容：完全沿用现有实现与测试。

### 4.3 `JUDGE` 判断题（保持 V1.0）

- 评卷：`AUTO`；`answerConfig = null`；不需要选项（`options` 为 null 或空数组）。
- 校验：`answer` 统一为 `T` 或 `F`。
- 作答：接受 `T/TRUE/正确/1` 与 `F/FALSE/错误/0`，统一为 `T/F`。
- 判分：完全一致得满分，否则 0 分。

### 4.4 `FILL` 填空题

- 评卷：`AUTO`。
- `answerConfig` 结构：

```json
{
  "blanks": [
    { "no": 1, "acceptAnswers": ["reactive", "响应式对象"], "ignoreCase": true },
    { "no": 2, "acceptAnswers": ["setup"], "ignoreCase": true }
  ],
  "scoring": "ALL_OR_NOTHING"
}
```

- 配置校验：
  - `blanks` 数量 1–10；`no` 从 1 连续递增且不重复；每个空 `acceptAnswers` 1–10 项，单项 trim 后 1–100 字符，不允许空字符串；
  - `ignoreCase` 可选，默认 `true`；
  - `scoring` 仅允许 `ALL_OR_NOTHING`（默认）或 `PER_BLANK`；
  - `answer` 摘要由服务端生成并截断到 255 字符，不参与判分。
- 学生作答（`answerJson`）：

```json
{ "blanks": [ { "no": 1, "value": "reactive" }, { "no": 2, "value": "" } ] }
```

  - 服务端按题目的 `blanks` 重建完整空列表；忽略多余空号；单空值 ≤200 字符。
  - 题干中必须展示空位编号提示（前端按题干原样展示，学生按“第 n 空”填写）。
  - 所有空都为空视为未作答（`answered=false`，`unansweredCount` 计入未答）。
- 文本规范化（每个空、每个可接受答案相同处理）：
  1. Unicode NFKC 归一化（全角字母/数字/标点转半角）；
  2. 去除首尾空白，连续空白折叠为一个半角空格；
  3. 若该空 `ignoreCase=true`，转小写比较。
- 判分：
  - 某空规范化后与任一 `acceptAnswers` 规范化结果完全相等即该空正确；
  - `ALL_OR_NOTHING`：全部空正确得题目满分，否则 0 分；
  - `PER_BLANK`：得分 = `题目分值 × 正确空数 ÷ 总空数`，按 `HALF_UP` 保留 2 位小数，且不超过题目分值；
  - `is_correct`：仅当全部空正确时为 1；部分正确时 `is_correct=0` 但 `score>0`；
  - `correctCount` 只统计满分题；`wrongCount` 统计“已作答但未得满分”题（含部分得分题）；`unansweredCount` 统计未作答题。
- 展示：`review` 中逐空返回“我的答案/是否匹配/可接受答案”；学生作答页仅返回已填答案，不返回可接受答案。

### 4.5 `SHORT` 简答题 / 论述题

- 评卷：`MANUAL`。
- `answerConfig` 结构：

```json
{
  "referenceAnswer": "参考答案或评分要点全文，可为空串",
  "rubric": "分档给分说明，可空",
  "minWords": 0,
  "maxWords": 2000
}
```

- 配置校验：`referenceAnswer` ≤5000 字符；`rubric` ≤2000 字符；`minWords`、`maxWords` 为 0–5000 整数，`maxWords=0` 表示不限制，否则 `minWords ≤ maxWords`。
- 学生作答：`answerText`，trim 后 1–5000 字符；未填视为未作答。
- 判分：交卷时不自动给分，`grading_status=PENDING_MANUAL`；教师在阅卷中心输入 `score`（0 ≤ score ≤ 题目分值，最多 2 位小数）与 `comment`；`is_correct = score 等于题目满分`。
- 评语规则：`score < 题目满分` 时 `comment` 必填（1–1000 字符）；满分时可选。未作答的 `SHORT` 在交卷时自动计 0 分（`grading_status=GRADED_MANUAL`、`graded_by=NULL`、`graded_at=交卷时间`、`grader_comment='未作答，系统自动计 0 分'`）。

### 4.6 `MEDIA` 多媒体作答

- 评卷：`MANUAL`。
- `answerConfig` 结构：

```json
{
  "instruction": "请上传一段演示视频，并简要说明设计思路",
  "allowedKinds": ["IMAGE", "VIDEO"],
  "maxCount": 3,
  "referenceAnswer": "参考要点，可空",
  "rubric": "评分要点，可空"
}
```

- 配置校验：`instruction` ≤1000 字符；`allowedKinds` 为 `IMAGE/AUDIO/VIDEO/DOC` 的非空子集；`maxCount` 1–3，且 `maxCount ≤ 3`；`referenceAnswer` ≤2000 字符；`rubric` ≤2000 字符。
- 学生作答：`answerText` 文字说明（≤1000 字符，可空）+ `attachmentKeys` 1–`maxCount` 个；至少 1 个附件且附件类型都在 `allowedKinds` 内。
- 附件大小上限（服务端全局上限，`answerConfig` 只能收紧不能放宽）：`IMAGE` ≤5MB（jpg/jpeg/png/webp）、`AUDIO` ≤10MB（mp3/m4a/aac）、`VIDEO` ≤20MB（mp4/mov）、`DOC` ≤10MB（pdf/doc/docx/txt/zip）；单题附件合计 ≤60MB。
- 判分：同 `SHORT`，教师需查看全部附件后给分；未作答（无附件且说明为空）交卷时自动计 0 分，规则同 `SHORT`。
- 存储：附件元数据存 `file_object`，绑定关系存 `answer_attachment`；`answerJson` 保存 `{"attachmentKeys":[...]}`。

### 4.7 `CODE` 编程代码提交

- 评卷：`MANUAL`；**不执行代码**。
- `answerConfig` 结构：

```json
{
  "languages": ["JAVA", "PYTHON"],
  "starterCode": "可选的初始代码模板，≤2000 字符",
  "referenceAnswer": "参考实现或评分要点，≤5000 字符",
  "rubric": "评分要点，≤2000 字符"
}
```

- 配置校验：`languages` 为 `JAVA / PYTHON / C / CPP / JAVASCRIPT` 的非空子集且不重复；`starterCode` ≤2000 字符；`referenceAnswer` ≤5000 字符；`rubric` ≤2000 字符。
- 学生作答：`answerJson = {"language":"JAVA"}`（必须在 `languages` 内）；`answerText` 为代码源文本，trim 后 1–20000 字符；不校验语法、不编译、不运行。
- 判分：教师查看语言与源代码后人工输入得分和评语，规则同 `SHORT`；未作答（无代码）交卷时自动计 0 分。
- 安全：代码只作为纯文本渲染（Web 端使用 `pre` 文本节点并转义，禁止 `v-html`；小程序直接绑定文本）；不写入日志正文；不执行、不 eval。

---

## 5. 统一判分与计分口径

1. 所有分值使用 `BigDecimal`，结果 `scale=2`、`RoundingMode.HALF_UP`。
2. 单题得分范围 `0.00 ≤ score ≤ question_score`；超出范围返回 400。
3. 交卷时的自动部分：
   - 4 种 AUTO 题型逐题判分并写入 `score`、`is_correct`、`grading_status='AUTO_GRADED'`；
   - 3 种 MANUAL 题型：有作答 → `score=0`、`is_correct=0`、`grading_status='PENDING_MANUAL'`；未作答 → `score=0`、`is_correct=0`、`grading_status='GRADED_MANUAL'`、`graded_by=NULL`、`graded_at=交卷时间`、`grader_comment='未作答，系统自动计 0 分'`。
4. 试卷总得分 = 所有题目 `score` 之和；`objective_score` = 4 种 AUTO 题型得分之和；`subjective_score` = 3 种 MANUAL 题型得分之和；`total_score = objective_score + subjective_score`。
5. 统计口径（成绩发布后）：
   - `correct_count`：`is_correct=1` 的题目数（仅满分题；多选/填空部分分不算答对）；
   - `wrong_count`：`is_correct=0` 且已作答的题目数；
   - `unanswered_count`：未作答题数；
   - 三者之和 = `question_count`。
6. 既有 V1.0 记录的兼容解释：旧记录没有人工题，自动满足 `objective_score = total_score`、`subjective_score = 0`、`grading_status = AUTO_COMPLETED`、`release_status = PUBLISHED`；旧 3 题型判分结果完全不变。

---

## 6. 校验错误码与提示（统一 400）

| 场景 | 提示信息（示例） |
|---|---|
| 不支持的题型 | `不支持的题型` |
| 题型与评分方式不匹配 | `gradingMode 与题型不匹配` |
| 填空题空位/答案配置非法 | `填空题至少需要 1 个空`、`第 2 空的可接受答案不能为空`、`scoring 只能是 ALL_OR_NOTHING 或 PER_BLANK` |
| 简答题字数限制非法 | `maxWords 不能小于 minWords` |
| 多媒体允许类型为空 | `多媒体题至少允许一种附件类型` |
| 多媒体 maxCount 越界 | `多媒体题附件数量只能为 1-3` |
| 编程语言不支持 | `不支持的编程语言` |
| 学生提交字段与题型不符 | `该题不允许提交此作答字段` |
| 附件不属于当前学生或已绑定其他答卷 | `附件不存在或无权使用` |
| 人工打分越界 | `得分必须在 0 到题目分值之间` |
| 非客观给分时缺少评语 | `未给满分时请填写评语` |
| 非人工题型调用打分接口 | `该题不支持人工阅卷` |

---

## 7. 明确不做的题型与替代方案

| 不做的类型 | 原因 | 替代方案 |
|---|---|---|
| 排序题 | 新增拖拽交互与判分模型，超出 V1.1 范围 | 用 `SINGLE`/`MULTIPLE`，在题干中写明序号或顺序，选项为排列组合 |
| 连线题 | 小程序连线画布与判分配对模型复杂 | 用 `MULTIPLE` 按匹配关系分组命制，或拆成多道 `SINGLE` |
| 完形填空 | 本质是多空填空题的可视化包装 | 用 `FILL` 多空题或拆题 |
| 编程题自动判题 | 违反任务书 P2 禁止项（在线编程判题），且需要沙箱/容器 | `CODE` 仅代码文本提交 + 人工阅卷 |
| 文件/图片作为题干（教师端题干附件） | V1.1 仅支持学生作答附件；题干附件会牵动快照、学生端展示、导出等更多链路 | 题干预留文字描述；如需插图可在 `content` 中用文字说明，题干附件放到后续增强评估 |

---

## 8. 测试要点（A1/A2 实现时补齐）

1. 校验：7 种题型合法/非法配置全覆盖；旧 3 题型原有 4 个规范化测试不变。
2. 判分：`FILL` 的 ALL_OR_NOTHING / PER_BLANK、NFKC、大小写、空白折叠、全空未作答、部分分舍入；`SHORT/MEDIA/CODE` 未作答自动 0；人工打分边界 0/满分/越界/小数位。
3. 安全：学生试卷 DTO 不含 `answerConfig/referenceAnswer/rubric`；仅 `review` 成功后返回参考答案与评分要点。
4. 兼容：V1.0 旧快照（无 `gradingMode/answerConfig`）可正常开始、保存、交卷、统计、review。
5. 存储：`answer_text`/`answer_json` 读写、附件绑定与权限、重复保存幂等。