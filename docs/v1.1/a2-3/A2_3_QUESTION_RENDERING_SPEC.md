# 考易通 EasyExam V1.1 A2-3 七题型题目渲染规格

- 适用页面：`easyexam-miniprogram/pages/answer/answer`（路由 `pages/answer/answer?recordId=&examId=`）
- 设计基线：延续 A2-1/A2-2 的品牌蓝、圆角卡片、轻阴影与低噪音留白
- 必配尺寸：375×667、390×844、430×932、768×1024

---

## 1. 页面级布局

从上到下：

1. **加载/错误态**：`state-view` 风格加载态；加载失败显示标题、原因和“重新加载/返回大厅”操作；缺 `recordId` 显示受控错误。
2. **考试 Hero 卡**：深蓝到品牌蓝渐变；展示“在线考试”、考试名称、所属试卷/课程文案、右上倒计时（≤5 分钟高亮 `urgent`）；底部四统计：已保存作答 / 未作答 / 试卷总分 / 题目数量。
3. **进度条**：`第 N / M 题`、紧凑倒计时、保存提示（`答案会自动保存` / `已保存 HH:mm:ss` / `正在保存` / 保存失败手动重试）。
4. **当前题目卡**：题型标签、分值、人工/自动阅卷提示、题干、题型输入区。
5. **底部操作条**：上一题、答题卡、下一题；底部交卷按钮与锁定/过期提示。
6. **答题卡弹层**：遮罩 + 居中/底部卡片，含已答/未答统计、五态图例、题号网格、说明文案与关闭按钮。

### 1.1 题目卡头部

- 题型标签：`typeLabel`（单选题/多选题/判断题/填空题/简答题/多媒体题/编程题）。
- 分值：`score`（只读后端 DTO；不计算分数）。
- `gradingHint`：
  - AUTO：`自动判分 · 交卷后由系统判分`（绿色系浅底）。
  - MANUAL：`人工阅卷 · 交卷后待教师评分`（琥珀色浅底）。
- 配置异常：`configError=true` 时显示“题目配置异常，请联系教师”，输入区禁用/不提交。

> 后端学生试卷 DTO 不返回标准答案、参考要点、rubric；页面不显示、不推断任何正确答案。

---

## 2. 七题型渲染分支

WXML 按 `current.type` 分支渲染，不在同一输入函数内堆叠所有题型；JS 输入事件分别落到独立方法。

| 题型 | WXML/交互 | 关键 data 字段 | 状态与提示 |
|---|---|---|---|
| SINGLE | 选项卡片列表，点击 `.option-item` 调 `selectSingle` | `options[].checked`、`selectedAnswer`、`cardState` | 单选高亮；保存后卡片显示“已作答” |
| MULTIPLE | 选项卡片多选，点击 `.option-item` 调 `selectMultiple` | `selectedKeys`、`options[].checked`、`selectedAnswer` | 字母序去重连接；清空全部选项后保存为空答案 |
| JUDGE | 正确/错误两按钮 `.judge-btn`，调 `selectJudge` | `selectedAnswer` 为 `T`/`F` | 单选高亮；空清除 |
| FILL | 按 `fillBlanks[]` 渲染多空输入框 `.fill-input`；每空显示“第 N 空”和 `ignoreCase` 提示（区分/不区分大小写） | `fillBlanks[{no,ignoreCase,value,filled}]`、`fillFilledCount/fillTotalCount/fillPartial/fillFull/fillStatusText` | 未填写/部分填写/全部填写文案如“已填写 1 / 2 空”“已填写 2 / 2 空”；输入不转数字/null |
| SHORT | 多行 `.short-textarea`，显示 `textLength/500` 与 `shortTip` | `textAnswer`、`textLength`、`shortMaxLength`、`shortTip` | 保留换行；显示人工阅卷提示；不显示对错/分数 |
| MEDIA | 说明文字多行输入（`maxlength` 取配置）+ 附件列表 + 两个选择入口按钮 | `mediaText`、`mediaTextLength/maxTextLength`、`attachments[]`、`allowedKindsText`、`mediaMaxCount/mediaMaxFileSizeMb`、`chooseMediaLabel/chooseFileLabel`、`mediaNotice` | 附件状态：待上传/上传中/上传成功，待绑定/已绑定/上传失败/删除中；失败可重试或移除；已绑定通过重新保存解绑，不直接 DELETE |
| CODE | 语言 chips `.lang-chip`（仅配置允许）+ 等宽多行 `.code-textarea`；操作：填入初始模板/清空 | `codeLanguage`、`languageOptions[]`、`codeText`、`codeLength/codeMaxLength`、`ioExamples[]`、`starterCode`、`codeLanguageInvalid` | 明确“仅文本提交，不执行”；隐藏配置外语言；空代码保存为空答案 |

### 2.1 FILL 细节

- 空格数来自 `answerConfig.blanks`；若仅 `blankCount` 则按 1..n 生成缺省定义。
- `buildSaveDraft` 始终提交全部空格 `{no, value}`，即使只填了部分；`value` 始终为字符串。
- 单空超过 200 字符时本地阻止并提示，不发送请求；全空则发送空载荷以清除服务端作答。
- 空格值按输入原样保留，不做前端 trim/NFKC/大小写修改；判分由后端 `FillAnswerGrader` 在交卷时完成。

### 2.2 SHORT 细节

- 字数按 JS UTF-16 `length` 展示，与 Java `String.length` 同口径。
- 最小字数未满足/超出上限为 `blocked`，显示原因且不发送保存请求；达到条件后自动保存。
- 空/纯空白视为清除作答。
- 页面不计算分数、不猜测对错。

### 2.3 MEDIA 细节

- 文字说明允许为空（除非 `textRequired=true`）；仅有文字没有至少 1 个有效附件时本地阻止保存并提示“至少上传 1 个附件后再保存”（与后端 400 语义一致）。
- 附件列表项显示类别字标、原始文件名、大小、状态标签、错误信息、重试/移除按钮。
- 已达到 `maxCount` 时选择按钮禁用并提示先移除；附件上传中/失败时该题进入 `blocked`，不可把未完成附件伪装成已提交。
- 媒体配置异常（`answerConfig=null`）时清空输入与附件，禁用选择与保存。

### 2.4 CODE 细节

- 语言枚举仅来自 `answerConfig.languages`，按 `JAVA、PYTHON、C、CPP、JAVASCRIPT` 顺序映射展示名 Java/Python/C/C++/JavaScript。
- 代码框保留多行文本与缩进；清空按钮用确认弹窗；`starterCode` 仅由用户主动点击填入，不自动算已作答。
- 不尝试编译/运行/测试代码；保存载荷 `answerJson:{language}` + `answerText`。

---

## 3. 答题卡规格

### 3.1 五态

| 状态 | 视觉 | 符号/文字 |
|---|---|---|
| 未作答 | 浅底+浅边框 | `○` 未作答 |
| 已作答 | 品牌蓝底白字/✓ | `✓` 已作答 |
| 保存中 | 琥珀/浅蓝提示 | `…` 保存中 |
| 保存失败 | 红色浅底/红边 | `!` 保存失败 |
| 当前题 | 蓝色描边/“当前”角标 | 题号 + “当前”角标 |

- 颜色与符号/文字双编码，不只依赖颜色。
- `savedAnswered` 为判断“已作答”的唯一依据；MEDIA 只有后端保存成功绑定后 `savedAnswered=true` 才显示 ✓。
- `dirty/saving` 覆盖显示保存中，`error` 覆盖显示保存失败，`blocked` 不显示已作答。
- 答题卡显示 `已作答 X 题 · 未作答 Y 题`；点击题号调用 `jumpTo(index)`，切题前 flush 当前保存；展示 MEDIA 附件绑定说明。

### 3.2 交卷摘要

交卷确认弹窗/摘要由 `buildSubmitSummary` 生成：

- 已作答/未作答题数及未作答题号；
- 尚未保存题数、MEDIA 正在上传/上传失败数量、受阻题数；
- 明确“交卷后答案锁定，不能再次修改”。

---

## 4. 交互状态与异常展示

| 场景 | 展示/行为 |
|---|---|
| 初始加载 | loading 状态，隐藏题目与输入 |
| 加载 401 | 统一认证处理，跳转登录 |
| 加载 403/404/5xx | 受控错误态，显示后端消息；提供重新加载/返回大厅 |
| 加载 409 | 已交卷/超时等冲突：跳转既有结果页 |
| 配置异常 | 题卡提示配置异常，输入与保存禁用 |
| 保存失败 | 题目内保存失败提示 + 顶部保存 banner 手动重试；答题卡 `!` |
| 断网/超时 | 保存保留草稿并可重试；交卷结果不确定先核对 `result`，不误报成功/失败 |
| 交卷锁定/超时 | 输入禁用、保存停止；时间到自动交卷 |
| 退出/返回 | `onHide`/`onUnload` 触发 `flushNow`；再次进入由后端恢复 |

---

## 5. 视觉规范与响应式

- 主色：品牌蓝 `#1f6feb` / 深蓝 `#0b3d91`；背景 `#eef3fb`；卡片白底、圆角、轻阴影。
- 题型标签、人工/自动提示使用不同浅色胶囊，避免与错误红混淆。
- 输入区：FILL/SHORT/MEDIA/CODE 输入框均不小于移动端可点击高度，代码与文本多行区域可滚动，长题干在主卡片内换行/滚动，不横向溢出。
- 页面支持系统安全区：底部提交区保留内边距，不被 iPhone Home Indicator/底部安全区遮挡（390×844、430×932 实测）。
- 宽屏（768×1024）：内容居中约束宽度，不拉伸为后台表格；答题卡保持清晰网格。
- 所有主要按钮（选项、附件选择/重试/移除、语言 chip、代码操作、答题卡题号、上一/下一/交卷）具备 `hover-class` 或按压态反馈。

---

## 6. 兼容与边界

- `recordId` 为唯一必需路由参数；`examId` 可选保留兼容。
- 不新增页面、TabBar 或自定义组件；原 `result/review/history/detail/exam-confirm` 路由与参数保持不变。
- 页面不包含 `eval`、`Function`、`child_process` 或任何代码执行/在线编译调用；已由自动化用例“WXML/JS 不使用前端判分或执行代码能力”静态检查。
- 四档真实运行截图与布局边界审计结果见 `A2_3_UI_ACCEPTANCE_REPORT.md`。