# 《考易通》V1.1 A1-3 教师端七题型题库页面 验收报告

> 阶段编号：V1.1 — A1-3  
> 范围：教师端 `QuestionView.vue` 七种题型动态配置、题库列表筛选、创建/编辑/详情回显、真实 API 集成、错误处理、自动化测试与真实 HTTP + 浏览器验收  
> 生成日期：2026-12-16  
> 说明：本报告所有结论均基于实际执行的构建、测试、真实 HTTP 请求、无头 Chrome 浏览器操作、数据库直查与截图证据；截图与原始输出来自隔离数据库 `easyexam_a1_3_test`（验收后已删除），开发库 `easyexam` 数据计数未变化。

---

## 1. 阶段结论

**PASS（A1-3 任务书范围内）**

已完成并通过验证：

- 教师端题库页面保留原有课程/关键词/分页能力，新增课程、七题型、状态筛选与题型筛选，列表展示题型标签、内容摘要、所属课程、分值、AUTO/MANUAL 阅卷模式、创建时间、状态开关、详情/编辑/删除入口，不展示标准答案、`answerConfig` 或评分细则。
- 基于统一动态容器 `QuestionForm.vue` 拆分 7 个题型子表单，真实对接后端七种题型的创建、编辑、详情、列表接口。
- 新四题型（FILL/SHORT/MEDIA/CODE）按 A1-1 后端真实 DTO 生成白名单 `answerConfig`，含 `version: 1`，不发送 `gradingMode` 到 `answerConfig` 内部、不发送 `scoreOverride`/`executeCode` 等未知字段。
- 旧三题型（SINGLE/MULTIPLE/JUDGE）保持 V1.0 接口语义（使用 `options`/`answer`，不发送 `answerConfig`）。
- 后端 400 字段错误解析并定位到具体字段，401/403/404/409/网络/超时/500 均有安全、清晰提示；失败时保留表单输入；保存中防重复提交；未保存离开有确认保护。
- 前端自动化测试 **53 项全部通过**；生产构建成功。
- 后端全量回归 `mvn -q -DskipTests=false test` 退出码 0，**130 项全部通过（0 fail / 0 error / 0 skip，22 个测试类）**，未删除或跳过既有测试。
- 真实 HTTP 验收 **35/35 通过**；浏览器 UI 断言 **15/15 为 true**；生成 **30 张**真实截图；隔离库持久化、权限边界、非法配置真实 400、真实后端 400 字段定位、小视口布局均通过。

**明确边界：**

- 本阶段仅实现教师端题库，不包含学生作答页面、题目附件上传、学生代码执行/沙箱/在线判题、人工阅卷中心、成绩发布、错题本、消息中心、考试日历、CloudBase 部署。
- 任务书与 A1-1 真实代码存在若干契约差异，均以真实后端 DTO/Validator 为准，详见第 5、6 节与第 13 节。

---

## 2. 分支、基线与最终 HEAD

| 项目 | 值 |
|---|---|
| 仓库 | `D:\vibe coding\EasyExam` |
| 当前分支 | `feature/v1.1-a1-teacher-question-ui` |
| 开发起点 / A1-2 验收提交 | `efb59b72cb82d0cd907ab3dc4f5b6616051b1468`（`docs: record v1.1 a1-2 acceptance`） |
| 上游线性关系 | `main` `583f3f400d72a4a40a66259194b6f02ada4aa382` → A1-1 `3a617e8a97438c05ed55fa982a623188c2ac57f5` → PAGE-PLAN `319de832f9d3685a5069fd7a9b48f6271448def6` → A1-2 `efb59b72cb82d0cd907ab3dc4f5b6616051b1468` |
| A1-1 / PAGE-PLAN / A1-2 集成情况 | 三者均已在当前基线线性历史中，无需 merge / cherry-pick；原分支起始工作区 clean |
| 最终 HEAD | 本报告所在 `docs: record v1.1 a1-3 acceptance` 提交（完整哈希见最终交付执行报告，或 `git log -1`） |

---

## 3. 完整提交列表

| 顺序 | 完整提交哈希 | 提交信息 | 主要内容 |
|---|---|---|---|
| 1 | `dc6914970f4b84485097705b9d1526fe68eab9d3` | `feat: add teacher fill and short question forms` | 题型领域定义、表单模型/白名单序列化/校验、通用字段错误组件、FILL 与 SHORT 子表单 |
| 2 | `c6cb8a9a88ec11e56fcbcb6c863f6bda5ec6f678` | `feat: add teacher media and code question forms` | MEDIA 附件规则子表单、CODE 语言/模板/示例子表单 |
| 3 | `3b29e610a19edcc8a4dd5abbde3fa7f53a19f9f4` | `feat: integrate seven question types with question api` | SINGLE/MULTIPLE/JUDGE 子表单、统一动态容器 `QuestionForm`、详情弹窗、`QuestionView` 重写、错误解析、`getQuestion` API、HTTP 错误对象增强、样式 |
| 4 | `2dc40a7be664a6759aa65bbc86e9ccc9b8a5b38c` | `test: add teacher question form coverage` | Vitest 配置/依赖、3 个测试文件 53 项前端测试、真实 HTTP + Chrome CDP 验收脚本 |
| 5 | 本报告所在提交 | `docs: record v1.1 a1-3 acceptance` | 验收报告、全部测试输出、HTTP/UI/数据库证据与 30 张截图 |

---

## 4. 修改文件清单

### 4.1 修改的既有文件

- `easyexam-web/package.json`：新增 `npm test`（`vitest run`）及测试 devDependencies（vitest 4.1.12、@vue/test-utils 2.4.6、jsdom 27.4.0）
- `easyexam-web/package-lock.json`：依赖锁定
- `easyexam-web/src/api/http.js`：请求错误对象保留 `status`、`code`、`backendMessage`、`isNetworkError`
- `easyexam-web/src/api/questions.js`：新增 `getQuestion(id)`（`GET /api/questions/{id}`）
- `easyexam-web/src/views/QuestionView.vue`：升级为七题型题库列表、筛选、分页、详情、创建/编辑/删除与状态开关

### 4.2 新增前端源码

- `easyexam-web/vitest.config.js`
- `easyexam-web/src/test/setup.js`
- `easyexam-web/src/domain/questionTypes.js`：七题型编码、AUTO/MANUAL 映射、MEDIA 类型、CODE 语言、FILL 计分/空格选项
- `easyexam-web/src/domain/questionForm.js`：默认表单、编辑回显、字段校验、白名单 `answerConfig` 序列化、FILL 空位增删/编号整理、SHORT 评分项解析与序列化
- `easyexam-web/src/domain/questionApiError.js`：Bean Validation 字段路径解析、400 字段错误映射、401/403/404/409/网络/超时/500 安全提示
- `easyexam-web/src/components/question/FieldError.vue`
- `easyexam-web/src/components/question/SingleQuestionForm.vue`
- `easyexam-web/src/components/question/MultipleQuestionForm.vue`
- `easyexam-web/src/components/question/JudgeQuestionForm.vue`
- `easyexam-web/src/components/question/FillQuestionForm.vue`
- `easyexam-web/src/components/question/ShortQuestionForm.vue`
- `easyexam-web/src/components/question/MediaQuestionForm.vue`
- `easyexam-web/src/components/question/CodeQuestionForm.vue`
- `easyexam-web/src/components/question/QuestionForm.vue`
- `easyexam-web/src/components/question/QuestionDetailDialog.vue`
- `easyexam-web/src/components/question/question-forms.css`

### 4.3 新增测试与验收脚本

- `easyexam-web/src/domain/__tests__/questionForm.spec.js`（25 tests）
- `easyexam-web/src/components/question/__tests__/QuestionForm.spec.js`（13 tests）
- `easyexam-web/src/views/__tests__/QuestionView.spec.js`（15 tests）
- `scripts/verify-v11-a1-3.js`（真实 HTTP + Chrome CDP 浏览器验收脚本；不依赖额外 npm 包，运行时从 `scripts/.env.local` 读取演示账号，不输出密码）

### 4.4 新增文档与证据

- `docs/v1.1/a1-3/ACCEPTANCE.md`（本报告）
- `docs/evidence/v11-a1-3/`：`http-acceptance.json`、`http-acceptance-summary.txt`、`ui-acceptance.json`、`db-verification.txt`、`frontend-tests.txt`、`frontend-build.txt`、`backend-tests.txt`、30 张 PNG 截图

### 4.5 未修改

- `database/01_schema.sql` 至 `06_v11_file_storage.sql` 未改动
- 后端 Java 业务代码、数据库结构未改动
- 小程序端、成绩/阅卷/发布相关页面未改动

---

## 5. 七种题型的字段与配置映射

### 5.1 题型编码与阅卷模式

| 题型 | 编码 | 阅卷模式 | 请求载荷字段 | 主要表单字段 |
|---|---|---|---|---|
| 单选题 | `SINGLE` | `AUTO` | 通用字段 + `options` + `answer`，`answerConfig` 为空/不发送 | 题干、选项（≥2，A–H 最多 8）、标准答案（1 个有效选项）、分值、所属课程 |
| 多选题 | `MULTIPLE` | `AUTO` | 通用字段 + `options` + `answer`，`answerConfig` 为空/不发送 | 题干、选项（≥2）、标准答案（≥2 个选项）、分值、所属课程 |
| 判断题 | `JUDGE` | `AUTO` | 通用字段 + `answer`（`T`/`F`），`answerConfig` 为空/不发送 | 题干、正确答案（正确/错误）、分值、所属课程 |
| 填空题 | `FILL` | `AUTO` | 通用字段 + `answerConfig`，不发送 `options`/`answer` | 题干、空位 1–10 个（编号连续、可增删自动重编号）、每空 1–10 个可接受答案（单个 ≤100 字符、不可重复）、每空大小写敏感、计分方式、空格处理规则、分值、所属课程 |
| 简答题 | `SHORT` | `MANUAL` | 通用字段 + `answerConfig`，不发送 `options`/`answer` | 题干、多行参考答案、多行评分项（评价点 + 分值，可增删）、最低/最高词数、分值、所属课程 |
| 多媒体题 | `MEDIA` | `MANUAL` | 通用字段 + `answerConfig`，不发送 `options`/`answer` | 题干、允许附件类型（IMAGE/AUDIO/VIDEO/DOC）、最大附件数量 1–3、单文件大小上限（按所选类型最小全局上限收紧）、是否需要文字说明、最大文字长度、作答说明 `instruction`（必填）、评分参考/评分要点、分值、所属课程 |
| 编程题 | `CODE` | `MANUAL` | 通用字段 + `answerConfig`，不发送 `options`/`answer` | 题干、允许语言多选（JAVA/PYTHON/C/CPP/JAVASCRIPT，至少 1 个）、代码模板 `starterCode`（保留原始空白，≤2000 字符）、输入输出示例 0–5 组（input/output/explanation）、评分说明 `rubric`（必填，≤2000 字符）、可选参考答案、分值、所属课程 |

### 5.2 `answerConfig` 实际提交结构（与 A1-1 后端一致）

| 题型 | `version` | `answerConfig` 顶层白名单键 | 说明 |
|---|---|---|---|
| SINGLE / MULTIPLE / JUDGE | 无 | 不发送（后端要求为空） | 仅使用 `options` / `answer` |
| FILL | `1` | `version, blanks, scoring, whitespaceMode` | `blanks[]` = `{no, acceptAnswers[], ignoreCase}`；`scoring` ∈ `ALL_OR_NOTHING`（默认）/`PER_BLANK`；`whitespaceMode` ∈ `TRIM_COLLAPSE`（默认）/`TRIM`/`EXACT` |
| SHORT | `1` | `version, referenceAnswer, rubric, minWords, maxWords` | `referenceAnswer` ≤5000；`rubric` ≤2000；`minWords`/`maxWords` 可选且 `maxWords >= minWords`；参考答案与评分细则不可同时为空 |
| MEDIA | `1` | `version, allowedKinds, instruction, maxCount, maxFileSizeMb, textRequired, maxTextLength, referenceAnswer, rubric` | `allowedKinds` 枚举 `IMAGE/AUDIO/VIDEO/DOC`；`maxCount` 1–3；`maxFileSizeMb` 1–所选类型最小全局上限（IMAGE 5 / AUDIO 10 / VIDEO 20 / DOC 10 MB）；`instruction` 必填 ≤1000；`maxTextLength` 1–2000；`referenceAnswer`/`rubric` 可选 ≤2000 |
| CODE | `1` | `version, languages, starterCode, ioExamples, referenceAnswer, rubric` | `languages` 至少 1 个；`ioExamples[]` = `{input, output, explanation}` 0–5 组；`rubric` 必填 ≤2000；`starterCode` 保留原始空白且 ≤2000；不执行代码 |

### 5.3 与任务书表述的契约差异（以真实后端代码为准）

1. **MEDIA 附件类型枚举**：任务书写 `DOCUMENT`，A1-1 后端真实枚举为 `DOC`。前端使用 `IMAGE/AUDIO/VIDEO/DOC`；真实非法请求 `DOCUMENT` 返回 400 `不支持的附件类型：DOCUMENT`。
2. **分值字段名**：任务书泛称 `score`，`QuestionRequest` 真实字段为 `defaultScore`（列表/详情展示 `defaultScore`）；前端不发送 `score`。
3. **SHORT 评分细则**：后端 `ShortAnswerConfig.rubric` 是单个字符串（≤2000），且后端没有“评分项合计必须等于题目分值”的规则。前端提供多条 `{point, score}` 评分项行，序列化为 `1. 评价点（4分）\n...` 写入 `rubric`，并在前端校验合计等于题目分值；编辑回显兼容自由文本（无法解析为评分项时保留原始文本在评分细则输入中，不丢内容）。
4. **MEDIA/CODE 额外必填字段**：MEDIA 后端要求 `instruction` 必填，并支持 `textRequired/maxTextLength/referenceAnswer/rubric`；CODE 后端要求 `rubric` 必填并支持可选 `referenceAnswer`。前端已全部按真实结构实现。
5. **`gradingMode` 规则**：由题型决定（SINGLE/MULTIPLE/JUDGE/FILL=AUTO，SHORT/MEDIA/CODE=MANUAL），前端提交对应值；发送不匹配值被后端 400 `gradingMode 与题型不匹配` 拒绝。

---

## 6. 前后端 API 契约

| 方法 | 路径 | 权限 | 用途 | 前端使用位置 |
|---|---|---|---|---|
| `GET` | `/api/questions` | TEACHER | 分页列表，参数 `page,size,subjectId,type,status,keyword` | 题库列表加载、课程/题型/状态/关键词筛选、分页 |
| `GET` | `/api/questions/{id}` | TEACHER（仅本人题目） | 题目详情（含 `answerConfig`） | 详情弹窗、编辑前回显（真实调用 `getQuestion`） |
| `POST` | `/api/questions` | TEACHER | 创建题目 | `QuestionForm` 提交 |
| `PUT` | `/api/questions/{id}` | TEACHER（仅本人题目） | 编辑题目 | `QuestionForm` 编辑提交 |
| `DELETE` | `/api/questions/{id}` | TEACHER（仅本人题目） | 删除/逻辑删除题目 | 列表删除确认（保留原确认与 409 提示） |
| `PATCH`（沿用现有状态接口） | 状态启停 | TEACHER | 题目启停 | 列表状态开关（保留原有机制） |

**请求 DTO（`QuestionRequest` 真实字段）**：`subjectId, type, gradingMode, content, options, answer, answerConfig, analysis, difficulty, defaultScore, status`。

- 通用校验：`content` 必填、`defaultScore > 0`、`subjectId` 归属当前教师。
- 旧三题型：`options`（SINGLE/MULTIPLE）与 `answer` 必填且符合答案规则；`answerConfig` 不得非空。
- 新四题型：`options` 必须为空；不发送 `answer`（由服务端生成摘要）；`answerConfig` 必填且通过白名单校验。
- 前端 payload 构造只挑选白名单字段，不把 UI 临时字段（如 `rubricItems`）发给后端。

**错误响应与前端处理：**

- `400`：解析 Bean Validation 的 `field: message; ...` 与业务消息，映射到具体字段错误（支持 `answerConfig.blanks[0].acceptAnswers`、`answerConfig.ioExamples[0].output` 等路径）；顶部显示“后端校验未通过，请检查标红字段后重试”，不清空输入；非字段级消息显示在后端消息区。
- `401`：提示登录失效并引导重新登录；`403`：无权访问/无教师权限提示；`404`：课程或题目不存在（保持列表、编辑前 404 不打开弹窗）；`409`：题目被引用或状态冲突时显示后端原因并保留列表；网络异常/超时提示重试；500 不暴露堆栈。
- 列表状态数据经 `toListRow` 主动剥离 `answer/answerConfig/analysis/options`，页面不渲染标准答案或评分细则。

---

## 7. 前端自动化测试统计

- 测试命令：`npm test`（`vitest run`，在 `easyexam-web` 执行）
- 结果：**3 个测试文件通过，53 tests passed，0 failed**（退出码 0，耗时 65.32s）
- 证据：`../../evidence/v11-a1-3/frontend-tests.txt`

| 测试文件 | 用例数 | 覆盖点 |
|---|---|---|
| `src/domain/__tests__/questionForm.spec.js` | 25 | 七题型编码/阅卷模式映射、旧三题型 payload 不含 `answerConfig`、新四题型白名单 `answerConfig`、FILL 空位校验与编号整理、多答案去重、SHORT 评分项解析/序列化/合计校验、MEDIA 枚举/数量/大小上限收紧、CODE 语言/示例/模板、字段级校验错误、未知字段不产生 |
| `src/components/question/__tests__/QuestionForm.spec.js` | 13 | 七题型配置切换与 AUTO/MANUAL 展示、切换题型保留输入并提示配置变化、编辑切换题型提示、FILL 多空增删/重编号/每空多答案、字段级错误定位、SHORT 多条评分项与 MANUAL、MEDIA 类型/大小提示且无上传入口、CODE 五语言/模板/多示例且声明不执行代码、saving 状态禁用控件 |
| `src/views/__tests__/QuestionView.spec.js` | 15 | 真实列表 API 与表格列、不泄露答案/评分细则、课程/题型/状态/关键词筛选与分页、详情调用 `getQuestion`、空状态、创建 SINGLE/FILL 真实 payload 与刷新、编辑 FILL 回显、编辑 SHORT/CODE 详情回显、前端校验阻止提交并保留输入、400 保留输入与字段定位、500 安全提示、404 编辑提示、409 删除冲突提示、保存防重、未保存关闭确认 |

- 生产构建：`npm run build` 成功（2286 modules，3.90s；仅既有大 chunk 提示），证据 `../../evidence/v11-a1-3/frontend-build.txt`。
- 已知非失败告警：`QuestionView.spec.js` 挂载独立组件时 Vue Router 对 `onBeforeRouteLeave` 提示无 active route record，不影响断言通过；不屏蔽断言或跳过测试。

---

## 8. 后端全量测试统计

- 命令：`mvn -q -DskipTests=false test`（在 `easyexam-server` 执行）
- 结果：**退出码 0；22 个测试类，130 tests，0 failures，0 errors，0 skipped**
- 构成：V1.0 44 项 + A1-1 29 项 + A1-2 57 项 = 130 项；无测试删除、跳过或放宽断言。
- 证据：`../../evidence/v11-a1-3/backend-tests.txt`（逐类 Surefire 统计与总计）。

---

## 9. 真实 HTTP 与浏览器验收证据

### 9.1 运行环境

- 隔离数据库：由开发库 `easyexam` 通过 `mysqldump` 克隆为 `easyexam_a1_3_test`；创建第二教师 `teacher02_a13`（同演示密码的 BCrypt 哈希，用于越权验收）。
- 后端：Spring Boot 连接隔离库，`127.0.0.1:8080`；文件根目录使用临时目录 `$TEMP\easyexam-a1-3-uploads`。
- 前端：Vite 开发服务器 `127.0.0.1:5173`，代理 `/api` 到 8080。
- 浏览器：本机 Chrome headless（CDP 专用 profile，端口 9223；Node 22 原生 WebSocket，无额外依赖），验收视口 1366×768，并额外检查 1024×768、768×600。
- 执行脚本：`scripts/verify-v11-a1-3.js`；最终输出：HTTP **35/35 PASS**，UI 检查 **15/15 true**。
- 证据：`../../evidence/v11-a1-3/http-acceptance-summary.txt`、`http-acceptance.json`、`ui-acceptance.json`、`db-verification.txt`。

### 9.2 HTTP 验收 35 项摘要

- 健康检查、三账号登录（演示教师、演示学生、隔离库第二教师）通过（Token 不写入证据）。
- 隔离测试课程：教师1 id=5 `[A1-3 验收] 七题型隔离测试课程`；第二教师 id=6 `[A1-3 验收] 非本人课程`，私有题 id=11。
- 跨教师访问全部 404：创建课程/查看题目/修改题目/删除题目；教师1 列表不包含他人课程题目（total=0）。
- 学生访问 `/api/questions` 列表/创建均 403；无 Token、坏 Token 均 401。
- 13 个非法配置均真实返回 400：`gradingMode` 与题型不匹配、旧题型带 `answerConfig`、FILL 空位编号不连续/重复可接受答案/未知字段 `executeCode`、SHORT 参考答案与评分细则同时为空/`maxWords < minWords`、MEDIA `DOCUMENT` 非法枚举/`maxCount=4`/超过全局大小上限、CODE 空语言/示例输出为空/未知字段 `executeCode`。
- 浏览器 UI 创建并编辑的七题型记录逐项核对通过（含 `answerConfig` 白名单与数据库持久化），非法表单未落库（隔离课程仍为 7 条）。

### 9.3 浏览器 UI 验收 15 项（全部 true）

`realTeacherLoginAndOpenQuestionPage`、`isolatedTestCourseFilter`、`listHasSevenRows`、`listHasSevenTypeLabels`、`listShowsAutoAndManual`、`listHasNoAnswerOrRubricLeak`、`listShowsSubjectAndTime`、`allSevenTypeFiltersWork`、`persistedAfterReload`、`modesAfterReload`、`sevenTypeEditUiFlow`、`sevenTypeDetailUiVerified`、`realBackend400RejectedInterceptedPayload`、`realBackend400FieldLocalized`、`smallerViewportsKeepActionButtonsVisible`。

### 9.4 浏览器真实流程

1. 真实教师账号登录 → 打开题库 → 选择隔离测试课程筛选。
2. 依次创建七种题型并截图：
   - SINGLE：选项 A `reactive`、B `defineComponent`，答案 A；
   - MULTIPLE：3 个选项，答案 A/B；
   - JUDGE：答案 F；
   - FILL：2 个空、每空 2 个可接受答案，`scoring=PER_BLANK`，`whitespaceMode=TRIM`；
   - SHORT：分值 10，多行参考答案，2 条评分项（4 分 + 6 分），词数 50–300；
   - MEDIA：IMAGE+VIDEO，最多 2 个附件，单文件 5 MB，文字说明必填、最大 300 字；
   - CODE：JAVA+PYTHON，代码模板，2 组输入输出示例，评分说明。
3. 列表截图与敏感信息无泄漏断言；七种题型逐项筛选均精确返回 1 行且 AUTO/MANUAL 正确。
4. 整页刷新后重新筛选课程，7 行数据仍在，题型与阅卷模式保持。
5. 七种题型逐一编辑并保存（SINGLE 修改选项 B 文案；MULTIPLE 增加答案 C；JUDGE 答案改 T；FILL 第 1 空增加第 3 个可接受答案 `ES6 Proxy`；SHORT 修订参考答案与第 1 评分点；MEDIA 增加 AUDIO、maxCount=3、maxTextLength=400；CODE 增加 C 语言与第 3 组示例）。
6. 七种题型逐一打开详情弹窗，核对回显并截图。
7. 真实后端 400：通过 CDP `Fetch.enable` 拦截 UI 保存请求并篡改请求体加入 `answerConfig.executeCode=true`，真实后端返回 400；弹窗保持打开，顶部 banner 为“后端校验未通过，请检查标红字段后重试”，字段错误为“包含不允许的字段：executeCode”，输入保留且未落库；截图 `backend-400-error.png` 后确认放弃关闭。
8. 视口 1024×768 与 768×600 下打开 CODE 编辑弹窗，保存/取消按钮均完整处于视口内且不被遮挡。

### 9.5 数据库证据（`db-verification.txt`）

- 开发库基线计数未变：`sys_user=3, subject=4, question=10, paper=4, paper_question=9, exam=44, exam_record=48, answer_record=220, announcement=1, file_object=0, answer_attachment=0`；开发库 `[A1-3 验收]` 课程/题目均为 0。
- 隔离库教师1 七题 id=12–18，对应 SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE，编辑后题干均带“（已编辑）”。
- `answer_config` 顶层键严格匹配白名单：FILL `blanks,scoring,version,whitespaceMode`；SHORT `maxWords,minWords,referenceAnswer,rubric,version`；MEDIA `allowedKinds,instruction,maxCount,maxFileSizeMb,maxTextLength,referenceAnswer,rubric,textRequired,version`；CODE `ioExamples,languages,referenceAnswer,rubric,starterCode,version`；旧三题型 `answer_config` 为空。
- 禁止字段计数：`executeCode=0 scoreOverride=0 gradingModeInside=0`。
- 验收结束后已停止隔离后端与 Vite、关闭 Chrome/CDP、删除隔离库 `easyexam_a1_3_test` 及临时上传目录（当前仅剩 `easyexam`）。

---

## 10. 七种题型截图

全部截图位于 `docs/evidence/v11-a1-3/`（共 30 张，Chrome headless 1366×768；布局检查另含 1024×768、768×600）。

| 题型 | 创建界面 | 编辑界面 | 详情回显 | 专项配置截图 |
|---|---|---|---|---|
| SINGLE | `create-single.png` | `edit-single.png` | `detail-single.png` | — |
| MULTIPLE | `create-multiple.png` | `edit-multiple.png` | `detail-multiple.png` | — |
| JUDGE | `create-judge.png` | `edit-judge.png` | `detail-judge.png` | — |
| FILL | `create-fill.png` | `edit-fill.png` | `detail-fill.png` | `fill-multiblank.png`（多空配置） |
| SHORT | `create-short.png` | `edit-short.png` | `detail-short.png` | `short-rubric.png`（评分细则） |
| MEDIA | `create-media.png` | `edit-media.png` | `detail-media.png` | `media-config.png`（附件规则） |
| CODE | `create-code.png` | `edit-code.png` | `detail-code.png` | `code-config.png`（语言与示例） |

其他截图：`question-list.png`（七题型列表）、`question-list-filter-code.png`（题型筛选）、`backend-400-error.png`（真实后端 400 字段定位）、`layout-1024x768.png`、`layout-768x600.png`（小视口按钮可见性）。

示例（FILL 多空配置）：

![FILL 多空配置](../../evidence/v11-a1-3/fill-multiblank.png)

示例（SHORT 评分细则）：

![SHORT 评分细则](../../evidence/v11-a1-3/short-rubric.png)

示例（MEDIA 配置）：

![MEDIA 配置](../../evidence/v11-a1-3/media-config.png)

示例（CODE 配置）：

![CODE 配置](../../evidence/v11-a1-3/code-config.png)

---

## 11. 旧三题型兼容验证

- 请求结构：SINGLE/MULTIPLE/JUDGE 仅发送 `options`/`answer`，不发送 `answerConfig`；前端域测试与视图测试均断言旧三题型 payload 不含 `answerConfig`。
- 真实浏览器验证：SINGLE/MULTIPLE/JUDGE 创建、筛选、刷新持久化、编辑、详情回显全部通过；数据库 `answer_config` 为空。
- 真实后端回归：对旧题型携带 `answerConfig` 被 400 `该题型不支持 answerConfig` 拒绝；旧三题型原有 V1.0 测试与 A1-1/A1-2 回归 130 项全部通过。
- 列表与详情展示：旧三题型仍显示题型标签、AUTO 自动阅卷、分值和课程/时间，编辑回显与 V1.0 语义一致（选项、标准答案、判断题 T/F）。

---

## 12. 权限验证结果

| 场景 | 预期 | 实测 |
|---|---|---|
| 学生列表 `/api/questions` | 403 | PASS（403） |
| 学生创建题目 `/api/questions` | 403 | PASS（403） |
| 无 Token / 篡改 Token 访问 | 401 | PASS（401） |
| 第二教师访问他人课程下创建题目 | 404（不泄露存在性） | PASS（404 `课程不存在`） |
| 第二教师查看/编辑/删除他人题目 | 404 | PASS（404 `题目不存在`） |
| 教师1 列表筛选本人课程 | 不包含第二教师题目 | PASS（total=0） |
| 学生端数据暴露面 | 学生端不得看到 `answerConfig` | 本阶段未改学生端；学生访问教师题库接口 403；教师列表状态主动剥离 `answerConfig/answer/analysis/options`，真实列表无泄漏断言通过 |
| 删除被引用题目 | 409 状态冲突并保留列表 | 前端自动化测试覆盖；后端既有规则保留 |

---

## 13. 未完成事项与风险

- **未完成事项**：无 A1-3 范围内未完成项。学生新题型作答页面、附件上传流程、学生代码答题页、人工阅卷中心、成绩发布等均明确不在本阶段范围，未启动。
- **契约差异风险（已按真实后端落地）**：
  - MEDIA 真实枚举为 `DOC`，与任务书 `DOCUMENT` 不一致；若后续需求确需 `DOCUMENT`，需先修改后端枚举与迁移，不应在前端别名绕过。
  - SHORT 评分细则在后端仍是单个字符串，前端“评分项 + 分值合计等于题目分值”是前端增强校验，后端不强制该合计规则；其他调用方（如直接 API）可提交自由文本。评分项文本包含“（x分）”格式，编辑时自动解析，非标准格式会安全降级为原始文本。
- **已知非失败告警**：前端组件测试出现 Vue Router `onBeforeRouteLeave` 无 active route record 提示；生产构建有 chunk >500KB 提示（V1.0 已有，本阶段未做代码分包重构）。
- **验收脚本使用限制**：`scripts/verify-v11-a1-3.js` 需自行准备隔离库、8080 后端（连隔离库）与 5173 前端，并会创建隔离测试课程/题目及第二教师 fixture；不要直接对正式开发库执行。脚本不打印账号密码/Token。
- **证据可重现性**：隔离库在验收后已删除；截图与 JSON/TXT 证据已提交到仓库，可在需要时按相同步骤重建隔离库复跑。

---

## 14. Git 工作区状态

- 分支：`feature/v1.1-a1-teacher-question-ui`
- 提交前检查：
  - 未提交测试附件/上传二进制文件；`docs/evidence/v11-a1-3/*.png` 为验收截图证据。
  - `scripts/.env.local`、`logs/`、`target/`、`node_modules/`、`dist/`、临时上传目录均被 `.gitignore` 忽略，未进入仓库；仓库无 Token/密钥/数据库密码。
  - 未修改 `database/01_schema.sql` 至 `06_v11_file_storage.sql`，未改无关业务代码，旧三题型兼容保留。
- 本报告与共 30 张截图、7 份文本/JSON 证据随第 5 个提交 `docs: record v1.1 a1-3 acceptance` 提交；提交后 `git status --short` 为空（clean）。