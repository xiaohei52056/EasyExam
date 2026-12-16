# EasyExam V1.1 / A3-0 七题型完整业务闭环审计

- 审计范围：SINGLE、MULTIPLE、JUDGE、FILL、SHORT、MEDIA、CODE 从教师创建到学生成绩展示的全链路
- 方法：只读代码审计 + 既有真实证据复核 + 本阶段 `mvn test`（236）与 `npm test`（53）复跑；未新增测试数据、未修改代码
- **总判定：PARTIAL**。四种自动题型（SINGLE/MULTIPLE/JUDGE/FILL）形成完整本地闭环；三种人工题型（SHORT/MEDIA/CODE）在“教师通过界面完成人工阅卷与发布”处断开；MEDIA 另有生产存储与真机未验证。

## 1. 闭环总矩阵

图例：✔ = 有代码且有本地真实证据或充分自动化证据（UI 证据均为 DevTools/浏览器，不是真机）；◐ = 部分完成/有证据缺口；✘ = 未开发或界面不可达；N/A = 按范围不要求。

| 题型 | 教师创建（Vue） | 组卷（后端 / 教师 UI） | 学生作答（小程序） | 保存与恢复 | 阅卷 | 成绩展示（已发布后） | 总判定 |
|---|---|---|---|---|---|---|---|
| SINGLE | ✔ A1-3 表单 + 53 tests + 35 HTTP + 浏览器 | ✔ 后端 / ◐ 旧标签 | ✔ 选项单选 | ✔ 自动保存/恢复，A2-3/A2-5 | ✔ 自动判分，后端完全一致 | ✔ 结果/成绩详情/历史详情 | **已完成（本地）** |
| MULTIPLE | ✔ 同上 | ✔ 后端 / ◐ 旧标签 | ✔ 多选 + 集合标准化 | ✔ 自动保存/恢复 | ✔ 自动判分，集合完全一致 | ✔ 同上 | **已完成（本地）** |
| JUDGE | ✔ 同上 | ✔ 后端 / ◐ 旧标签 | ✔ 正确/错误选择 | ✔ 自动保存/恢复 | ✔ 自动判分，完全一致 | ✔ 同上 | **已完成（本地）** |
| FILL | ✔ 逐空/多答案配置表单 + 校验 | ✔ 后端 / ◐ 旧标签 | ✔ 逐空输入、长度限制 | ✔ `answerJson` 保存/恢复；A2-3/A2-5 | ✔ 自动按空判分 | ✔ 逐空结果/总分 | **已完成（本地）** |
| SHORT | ✔ 字数/参考要点等配置表单 | ✔ 后端 / ◐ 旧标签 | ✔ 文本作答 | ✔ 文本保存/恢复 | ◐ 后端人工阅卷 ✔；**教师 UI ✘** | ◐ 后端发布后展示 ✔；发布操作界面不可达 | **PARTIAL（教师阅卷 UI 断点）** |
| MEDIA | ✔ 允许类型/数量/大小等配置 | ✔ 后端 / ◐ 旧标签 | ◐ DevTools 本地存储 + 合成 PNG 夹具；真机未验证 | ✔ 附件上传/绑定、恢复、移除；A2-5 | ◐ 后端人工阅卷与附件授权 ✔；**教师 UI ✘**；生产存储未接通 | ◐ 发布后展示与附件预览本地通过；真机未验证 | **PARTIAL（UI + 生产存储 + 真机）** |
| CODE | ✔ 语言/模板/长度等配置 | ✔ 后端 / ◐ 旧标签 | ✔ 语言选择、模板插入、纯文本编辑（不执行） | ✔ 文本保存/恢复 | ◐ 后端人工阅卷 ✔；**教师 UI ✘** | ◐ 发布后展示代码作答 ✔；发布操作界面不可达 | **PARTIAL（教师阅卷 UI 断点）** |

## 2. 分阶段证据与缺口

### 2.1 教师创建与配置（七题型）

- 代码：`easyexam-web/src/components/SingleQuestionForm.vue`、`MultipleQuestionForm.vue`、`JudgeQuestionForm.vue`、`FillQuestionForm.vue`、`ShortQuestionForm.vue`、`MediaQuestionForm.vue`、`CodeQuestionForm.vue`、`QuestionForm.vue`、`QuestionDetailDialog.vue`；前端白名单 payload 在 `domain/questionForm.js`，题型枚举在 `domain/questionTypes.js`。
- 后端：`QuestionRequest`、`AnswerConfigValidator`、`ValidatedAnswerConfig`、各题型 `*AnswerConfig`、`QuestionAnswerNormalizer`、`QuestionService`；题型与 `GradingMode`（AUTO/MANUAL）不匹配会被拒绝。
- 证据：A1-3 阶段 Vitest 53/53（本阶段复跑仍 53/53，其中 QuestionView 15 项覆盖创建 FILL、编辑 SHORT/CODE、校验与错误处理）；真实 HTTP 35/35；真实浏览器题库管理验收。
- 缺口：无。

### 2.2 组卷与考试发布

- 后端：`PaperService` 通用接受七题型与题分，校验重复题/跨课程/分值/状态；`ExamService.publish` 校验题型/阅卷模式/配置有效、题目未删，并写入 `exam.paper_snapshot`（`PaperSnapshotItem` 保存题干/选项/题型/题分/答案配置与阅卷模式），之后教师改题库不影响已发布考试；学生开始考试时记录快照保证恢复一致。
- 证据：A2-PRE-1 / A2-PRE-2 真实 HTTP 与 Maven 测试覆盖七题型组卷、混合人工题 count、快照校验。
- 缺口：
  - `PaperView.vue` 的 `typeLabels` 仍只有 SINGLE/MULTIPLE/JUDGE，FILL/SHORT/MEDIA/CODE 在界面显示原始枚举代码（P1-03）。
  - V1.1 发布后没有重新执行教师端“七题型组卷 → 发布考试”的浏览器实测（只有后端 HTTP 与 V1.0 UI 证据）；静态上表单是通用的，但不能把静态推断写成已验证（P1-03）。
  - `PaperView` 选题只加载该课程前 100 题（P2-05）。

### 2.3 学生作答与保存恢复

- SINGLE/MULTIPLE/JUDGE/FILL：`pages/answer` 完整渲染与作答；`utils/answer-model.js` 标准化；`utils/answer-saver.js` 顺序保存/合并/重试；`utils/answer-session.js` 本地草稿 + 服务端恢复；A2-3 前端自动化 49/49、真实 HTTP 59/59；A2-5 前端 26/26、真实 HTTP 63/63、DevTools 20/20。
- SHORT/CODE：文本作答上限 20,000 字符（CODE）；保存/恢复/长度校验通过；CODE 不执行符合冻结范围。
- MEDIA：`wx.chooseMedia`/`wx.chooseMessageFile` → `wx.uploadFile` → 保存附件绑定；`utils/answer-media.js` 限制类型/大小/数量；后端单题 60MB、单场 200MB、最多 3 个硬限制（业务配置更小则以配置为准）；A2-5 真实 HTTP 覆盖上传/绑定/恢复/删除，DevTools 夹具为合成 PNG 头+文本，仅用于自动化。
- 缺口：真机媒体选择/上传/预览/文档打开未验证；弱网大文件上传超时未做真机验证（P1-07）。

### 2.4 阅卷

| 题型 | 模式 | 后端实现与证据 | 教师界面 | 判断 |
|---|---|---|---|---|
| SINGLE | AUTO | `StudentAnswerGrader` 完全一致满分；Maven + HTTP | 无需人工 | 完成 |
| MULTIPLE | AUTO | 集合完全一致满分，否则 0；Maven + HTTP | 无需人工 | 完成 |
| JUDGE | AUTO | 完全一致满分；Maven + HTTP | 无需人工 | 完成 |
| FILL | AUTO | `FillAnswerGrader` 按空标准化比对，多答案匹配；按配置 `ALL_OR_NOTHING` 或 `PER_BLANK` 计分；A2-PRE-1 与 A2-5 验证 | 无需人工 | 完成 |
| SHORT | MANUAL | `ManualGradingService` 0..题分校验、评语、审计、未发布修改、已发布 409；A2-PRE-2 HTTP 79/79；Maven 通过 | **无页面** | **PARTIAL** |
| MEDIA | MANUAL | 同上；附件经 `ReviewAttachmentAccessService` 按考试归属/已交卷/MEDIA 绑定授权；单测 12 项 + HTTP | **无页面、无附件查看** | **PARTIAL** |
| CODE | MANUAL | 同上；评分不执行代码 | **无页面** | **PARTIAL** |

- 混合考试：学生交卷后若含人工题，记录进入 `PENDING_MANUAL`/`GRADING`，人工题全部评分后 `COMPLETED`，再由发布接口将 `release_status` 改为 `PUBLISHED` 并写 `released_at`；后端状态机与幂等均有测试。
- **关键断点**：教师端没有人工阅卷/发布界面（12 项能力全部缺失，见 `TEACHER_AUDIT.md` §3），所以 SHORT/MEDIA/CODE 的闭环只能在 HTTP 脚本层完成，无法在真实教师 UI 中完成。

### 2.5 成绩展示（发布后）

- 后端：`GET /student/exam-records/{recordId}/result` 与 `/review` 在未发布时严格隔离（不泄分/不开放详情）；发布后返回题目快照、学生作答、得分、评语与附件元数据；不返回标准答案。
- 前端：`pages/result`、`pages/score-detail`、`pages/review` 支持七题型，FILL 展示逐空结果，SHORT/CODE 展示文本与得分评语，MEDIA 展示附件并可下载预览（本地已验证）。
- 证据：A2-4 真实 HTTP 62/62、前端自动化 49/49、DevTools 四页验收；A2-5 回归通过。
- 缺口：发布动作本身无教师 UI，实际演示只能用已发布夹具/HTTP 脚本；MEDIA 预览真机未验证；归档/历史查看在 `review` 已完成。

## 3. 七题型逐项结论

1. **SINGLE**：完成（本地）。教师创建 ✓、组卷后端 ✓（UI 标签旧）、学生作答/保存恢复 ✓、自动判分 ✓、成绩展示 ✓。
2. **MULTIPLE**：完成（本地）。同上；多选集合完全一致规则已由测试固定。
3. **JUDGE**：完成（本地）。同上。
4. **FILL**：完成（本地）。逐空配置/作答/自动判分/恢复/结果均闭环；UI 组卷标签仍显示原始 `FILL`。
5. **SHORT**：PARTIAL。除教师人工阅卷与发布 UI 外全部完成；当前学生成绩只能由 HTTP 调用后端完成评分/发布后才可用于演示。
6. **MEDIA**：PARTIAL。除人工阅卷/发布 UI 外，生产存储未接通（CloudBase 为桩，本地存储仅本地可用）、真机上传/预览未验证；附件授权后端单测/HTTP 通过。
7. **CODE**：PARTIAL。除教师人工阅卷/发布 UI 外全部完成；不执行代码符合范围，非缺陷。

## 4. 关闭闭环所需条件（建议 A3-1/A3-2/A3-4）

1. **A3-1**：交付教师人工阅卷 UI 与发布 UI，覆盖待阅卷考试/学生列表、逐题查看 SHORT/MEDIA/CODE、MEDIA 附件下载、得分/评语、进度、单条/批量发布、已发布状态；用真实浏览器完成“教师创建七题型 → 组卷 → 发布 → 学生作答 → 教师阅卷 → 发布成绩 → 学生查看”的完整联调。
2. **A3-2**：接通生产对象存储（推荐 COS 适配）并完成真实上传/下载/删除/授权验收后可关闭 MEDIA 生产存储缺口。
3. **A3-4**：真机验证 MEDIA 选择/上传/预览/文档打开，并保留本地存储离线演示作为兜底。
4. 顺带整改教师端七题型标签、成绩筛选/详情字段与列表 100 条截断（P1-03/P2-05）。

> 在 A3-1 未完成前，任何“七题型完整闭环”或“教师人工阅卷完成”的表述均与事实不符。