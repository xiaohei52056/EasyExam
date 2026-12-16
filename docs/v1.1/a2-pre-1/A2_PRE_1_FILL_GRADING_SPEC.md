# 考易通 EasyExam V1.1 A2-PRE-1 FILL 自动判分规范

> 实现：`com.easyexam.student.service.FillAnswerGrader`
> 配置来源：试卷快照 `PaperSnapshotItem.answerConfig` 解析出的 `FillAnswerConfig`（经 `AnswerConfigValidator` 校验）
> 测试：`FillAnswerGraderTest`（19 项）、`StudentExamServiceV11Test` 相关项、真实 HTTP T08/T09

---

## 1. 判分输入与隔离

- 判分只读取**试卷快照中冻结**的 `FillAnswerConfig` 与学生提交的 `answerJson.blanks`，不查询当前题库，教师后续修改题库不影响已发布考试。
- 仅 `FILL` 题型进入本判分器；旧三题型（SINGLE/MULTIPLE/JUDGE）继续使用 V1.0 判分，不映射为 FILL。
- `answerJson` 中缺失的空按空字符串参与；忽略未知结构（保存阶段已做严格校验，存储值为规范结构）。

---

## 2. 配置默认值与受控异常

| 配置项 | 缺失/为空时默认 | 非法条件 |
|---|---|---|
| `scoring` | `ALL_OR_NOTHING` | 非枚举值（由配置解析 409 拦截） |
| `whitespaceMode` | `TRIM_COLLAPSE` | 非枚举值（由配置解析 409 拦截） |
| `blanks` | 无默认 | 为 null/空；任一 blank 为 null、`no<=0`、`acceptAnswers` 为 null/空 |
| 题目分值 | `0.00`（null 时） | 负数 |

受控异常（HTTP 409，不静默按 0 分处理）：

- 配置缺失/非法：`BusinessException(409, "填空题配置异常，无法自动判分")`；
- 分值为负：`BusinessException(409, "填空题分值配置异常，无法自动判分")`；
- 外层配置解析/题型不匹配：`StudentQuestionConfigService` 抛 409「题目配置异常，请联系教师」。

---

## 3. 文本规范化顺序

对每个空的学生值与每个 `acceptAnswers` 候选值使用**同一套**规范化：

1. **Unicode NFKC**（`Normalizer.normalize(text, Form.NFKC)`）：全角字母/数字/标点转半角等；
2. **空白模式**：
   - `EXACT`：不裁剪、不折叠，保留原始空白；
   - `TRIM`：仅去除首尾 Unicode 空白；
   - `TRIM_COLLAPSE`：去除首尾 Unicode 空白后，将内部连续空白折叠为单个 ASCII 空格 `U+0020`；
3. **大小写**：该空 `ignoreCase=true` 时，使用 `toLowerCase(Locale.ROOT)` 转小写。

Unicode 空白定义：`Character.isWhitespace(codePoint) || Character.isSpaceChar(codePoint)`，覆盖普通空格、制表/换行、全角空格 `U+3000`、不换行空格 `NBSP U+00A0` 等。

空作答判定：原始值经 NFKC 后去除首尾 Unicode 空白为空串，即该空未填。

匹配：

- 仅在学生值非空时参与匹配；
- 学生值规范化后与任一 `acceptAnswers` 候选规范化结果**完全相等**（`String.equals`）即该空正确；
- 多个可接受答案任一命中即正确；`acceptAnswers` 不排序、不模糊匹配、不做同义词推断。

---

## 4. 计分规则

设题目满分 `F`（`questionScore` 以 HALF_UP 保留 2 位；null 视为 0.00），总空数 `T`，正确空数 `C`。

| 模式 | 规则 |
|---|---|
| `ALL_OR_NOTHING` | 仅当全部空正确（`C == T`）得 `F`，否则 `0.00` |
| `PER_BLANK` | `C <= 0` 得 `0.00`；否则 `score = round_half_up(F × C ÷ T, 2)`，再做封顶 `min(score, F)`，最终保留 2 位小数 |

- 小数分配采用 `BigDecimal.divide(..., 2, RoundingMode.HALF_UP)`；总分精度为 2 位小数。
- 未答（所有空为空）时：`answered=false`，两种模式均得 `0.00`。
- 部分正确时：`is_correct` 仅全部空正确时为 `true`；部分分场景后端将 `answer_record.is_correct` 记为 `0`，`score` 记录按上述公式计算的部分分。
- 交卷汇总：FILL 分数计入 `objective_score` 与 `total_score`；`correct_count/wrong_count/unanswered_count` 按题目是否全对/有作答非全对/未作答统计。

---

## 5. 边界样例

| 场景 | 配置 | 学生输入 | 结果 |
|---|---|---|---|
| 全部正确 | ALL_OR_NOTHING / TRIM_COLLAPSE | 两空均匹配 | 满分，`is_correct=true` |
| 全部错误 | ALL_OR_NOTHING | 两空均错 | 0.00，`is_correct=0` |
| 部分正确 | ALL_OR_NOTHING | 一对一错 | 0.00，`is_correct=0` |
| 部分正确 | PER_BLANK，满分 20，2 空 | 一对一错 | 10.00，`is_correct=0`（HTTP T09 实证） |
| 小数分值 | PER_BLANK，满分 10，3 空，对 2 空 | — | 6.67（HALF_UP） |
| 未答/全空 | 任意 | 空串/未提交/仅空白 | 0.00，`answered=false` |
| 空白差异 | TRIM_COLLAPSE | `" spring   boot "` 对 `"Spring Boot"`（ignoreCase） | 正确 |
| 首尾空白 | TRIM | `"  自动阅卷  "` 对 `"自动阅卷"` | 正确 |
| 连续空白 | EXACT | `"a  b"` 对 `"a b"` | 错误 |
| 全角/NBSP | 任意 | 全角空格与 `U+00A0` 首尾/内部 | 按 Unicode 空白处理 |
| 大小写 | `ignoreCase=false` | `spring` 对 `Spring` | 错误 |
| NFKC | 任意 | 全角字母/数字 | 规范化为半角后比较 |
| 多答案 | 任意 | 命中 `acceptAnswers[1]` | 该空正确 |
| 配置缺失/空 blanks | — | — | 409 受控异常 |
| 负分 | — | — | 409 受控异常 |

---

## 6. 测试覆盖（`FillAnswerGraderTest`，19 项全部通过）

覆盖：全对/部分/全错/未答、三种空白模式 × 两种计分模式组合、Unicode 空白（含 U+3000、NBSP）、`ignoreCase`、NFKC、多 `acceptAnswers`、小数分值 HALF_UP、封顶、负分与缺配置 409、默认配置回退。

真实 HTTP 验证：

- **T08**：混合考试 FILL 全部正确（原始值含多重空白与大小写差异）内部得 5.00、`is_correct=1`、状态 `AUTO_GRADED`。
- **T09**：纯客观考试 FILL `PER_BLANK` 两空对一空，满分 20 得 10.00、`is_correct=0`；整卷 30.00，`correct=1/wrong=1/unanswered=0`；已发布 review 返回 `blankResults` 逐空正确性。