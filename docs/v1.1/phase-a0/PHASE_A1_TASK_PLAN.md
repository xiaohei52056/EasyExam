# 考易通 EasyExam V1.1 Phase A1 实施任务计划

- 文档阶段：V1.1 Phase A0（计划输出）
- **状态声明**：截至本文件生成，A1 的代码、数据库迁移、页面改造与测试**均未开始**（全部为 NOT_STARTED）；本文件是待执行计划，不构成任何“已完成”声明。
- 基线：`main@d03be8f`，V1.0 后端单测 44/44、Vue 构建通过、小程序静态检查 PASS
- 上游依据：`CURRENT_STATE_AUDIT.md`、`QUESTION_TYPE_SPEC.md`、`MULTIMEDIA_AND_CODE_FEASIBILITY.md`、`MIXED_GRADING_DESIGN.md`、`API_DATA_MAPPING.md`、`PAGE_REDESIGN_SPEC.md`、`QUESTION_UPGRADE_IMPACT.md`

---

## 1. V1.1 总体阶段划分

| 阶段 | 目标 | 主要产出 | 状态 |
|---|---|---|---|
| A0 | 现状审计与页面/题型/阅卷设计定稿 | 本目录 8 份文档 + Git 提交 | 本次执行 |
| **A1** | 数据模型、7 题型题库基础设施、快照扩展、文件上传基础、教师题库页面 | `05_*` 迁移、7 题型后端校验/CRUD、快照字段、`/api/files` 基础、`QuestionView.vue` 改造、新增单测 | **待执行** |
| A2 | 学生 7 题型作答链路 + 小程序多媒体/代码子页 + 教师试卷/考试页面适配 | 保存/恢复/交卷自动判分流、FILL 判分、附件绑定、`answer`/`media-answer`/`code-answer`、`PaperView`/`ExamView` 改造 | 待执行 |
| A3 | 人工阅卷、混合阅卷状态、成绩发布、统计/导出/review 适配 | `GradingCenterView`、打分/发布接口、学生三态成绩页、统计与 CSV 扩展 | 待执行 |
| A4 | 教师工作台、考试详情、学生首页/考试中心、整体门面与回归 | `DashboardView` 重写、`ExamDetailView`、`pages/home`、路由懒加载、全链路验收 | 待执行 |
| B1 | 后续增强：班级与学生管理、错题本、公告、题库导入/试卷预览等 | 单独评估与排期 | 不纳入 V1.1 验收 |

> 说明：V1.0 原任务书“72 小时”是 V1.0 的交付约束；V1.1 是老师反馈后的增量改版，工作量明显大于初始化，**不得为了赶时间跳过回归或把计划写成已完成**。建议按阶段评审、阶段提交、阶段验收推进。

---

## 2. Phase A1 目标与边界

### 2.1 A1 一句话目标

在不改变 V1.0 纯客观考试任何行为的前提下，让系统“**能存下 7 种题型、能冻结进快照、能上传并安全下载附件**”，教师可以在题库页面创建/编辑 7 种题型；为 A2 的学生作答与 A3 的人工阅卷打好数据与接口地基。

### 2.2 A1 纳入范围（必做）

1. 数据库迁移 `05`：`question`、`exam`、`exam_record`、`answer_record` 增量字段 + `file_object`、`answer_attachment` 两张新表 + 旧数据回填 + 索引；提供回滚脚本。
2. 后端题型体系：7 种题型枚举/校验/规范化/`answerConfig` 校验；`QuestionService` 与 `QuestionRequest/QuestionView` 扩展；题库列表 `type` 筛选支持 7 种。
3. 试卷/快照基础：`PaperSnapshotItem` 增 `gradingMode/answerConfig`（保留旧 9 参构造器）；`ExamService.buildSnapshot` 写入新字段；发布时写 `exam.manual_question_count`、`exam.manual_total_score`；`ExamView` 增这两个字段；试卷/考试的校验允许 7 种题型。
4. 文件上传基础：`POST /api/files`、`GET /api/files/{fileKey}`、`DELETE /api/files/{fileKey}`；本地磁盘存储、大小/类型/魔数校验、上传者权限、临时文件状态；**A1 不做答案绑定**（绑定逻辑与 `answer_attachment` 写入在 A2 接入，但表在 A1 建好）。
5. 教师端 `QuestionView.vue` 改造：7 种题型动态表单、列表/筛选/详情展示。
6. 文档更新：`docs/API_CONTRACT.md` 增补 A1 接口（新版本号），`docs/PROGRESS.md` 记录 A1 实际进度；新增测试证据归档到 `docs/evidence/v11-a1/`。
7. 单元测试：既有 44 个全部保持通过 + 新增题型/配置/快照兼容/文件校验测试。

### 2.3 A1 明确不做（留给后续阶段）

| 不做项 | 所属阶段 |
|---|---|
| 学生答题页新题型渲染；多媒体/代码作答子页 | A2 |
| `PUT .../answers` 支持 `answerText/answerJson/attachmentKeys` 与附件绑定 | A2 |
| `FILL` 自动判分、`StudentAnswerGrader` 扩展 | A2 |
| 交卷/超时自动交卷写入混合阅卷状态；学生 result/history 三态 | A2/A3 |
| 人工阅卷接口与阅卷中心页面 | A3 |
| 成绩发布接口与批量发布 | A3 |
| 统计/CSV/review 的 V1.1 口径改造 | A3 |
| 教师工作台、考试详情、学生首页/考试中心改造 | A4 |
| 班级与学生管理、错题本、公告模块、题干附件 | B1 / 不纳入 |
| 代码执行/判题、AI 出题/组卷、人脸识别、摄像头监考等 P2 禁止项 | 永远不做 |

---

## 3. 进入条件（A1 开始前必须满足）

1. A0 的 8 份文档已提交到 `docs/v1.1/phase-a0/`，且 `git status` clean。
2. 确认当前分支 `main`、HEAD 为 A0 提交（A1 开始前记录）。
3. MySQL 8.0.39 服务在线；`scripts/.env.local` 可用（禁止在输出/日志中打印密钥）。
4. 备份数据库 `easyexam` 到仓库外（建议 `D:\vibe coding\EasyExam-backups\easyexam-pre-v11-YYYYMMDD-HHmmss.sql`），并记录基线行数：`sys_user=3、subject=4、question=10、paper=4、paper_question=9、exam=44、exam_record=48、answer_record=220、announcement=1`。
5. 运行一次基线检查并保存输出：`mvn test`（44/44）、`npm run build`、`node scripts/check-miniprogram.js`。

---

## 4. 任务分解（WBS）

> 编号用于进度跟踪；每个任务完成必须留下“可复现命令 + 实际输出/证据”，不得只写“已完成”。

### A1-01 数据库迁移与回滚脚本

- **产出文件**：
  - `database/05_v11_question_types_and_grading.sql`（幂等增量迁移 + 回填 + 索引 + 新表）
  - `database/05_v11_rollback.sql`（应急回滚，手工执行）
  - 可选：`database/05_v11_demo_seed.sql`（仅开发演示用 7 题型示例题目，默认不自动执行，避免污染正式基线）
- **依据**：`QUESTION_UPGRADE_IMPACT.md` 第 15 节字段清单；`MULTIMEDIA_AND_CODE_FEASIBILITY.md` 3.3 表结构。
- **实施要点**：
  - 用 `information_schema.COLUMNS/TABLES` 判断后再 `ALTER/CREATE`，保证脚本可重复执行；
  - 回填旧 `exam_record` 时使用 `grading_status IS NULL` 条件避免覆盖 V1.1 运行数据；
  - 不改 `01~04` 任何文件；不删数据、不改列类型。
- **验收**：
  - 在备份后的开发库执行 `05` 成功；再执行一次仍成功（幂等）；
  - `SHOW COLUMNS` / `SHOW TABLES` 结果与文档一致；
  - 基线行数不变；旧记录状态回填符合 `MIXED_GRADING_DESIGN.md` 2.2（抽 1 条 SUBMITTED、1 条 IN_PROGRESS 验证）；
  - 证据保存为 `docs/evidence/v11-a1/migration-*.txt/json`。

### A1-02 题型枚举、配置校验与兼容规范化

- **产出文件**（建议路径，沿用现有分包）：
  - `easyexam-server/src/main/java/com/easyexam/question/support/QuestionType.java`（7 值枚举 + 中文名 + 是否人工 + 是否自动）
  - `.../question/support/GradingMode.java`（AUTO/MANUAL）
  - `.../question/support/QuestionConfigValidator.java`（按 `QUESTION_TYPE_SPEC.md` 第 4 节校验 `answerConfig`，返回规范化后的配置或抛 `BusinessException(400, ...)`）
  - `.../question/service/QuestionAnswerNormalizer.java`（保留旧 3 题型逻辑，接入新题型分派或由 Validator 调用）
- **实施要点**：
  - 旧 3 题型规范化规则一字不改（单选/多选/判断）；
  - 新 4 题型校验错误信息使用规范第 6 节文案；
  - `answerConfig` 序列化为 JSON 字符串入库；`answer` 摘要由服务端生成并截断 255。
- **验收**：单元测试覆盖 7 种题型合法/非法配置（空位、连续编号、长度、`scoring`、语言集合、maxCount 等），旧 4 项 `QuestionAnswerNormalizerTest` 不改仍通过。

### A1-03 题库 CRUD 扩展（7 种题型）

- **涉及文件**：
  - `question/entity/Question.java`（+ `gradingMode`、`answerConfig`）
  - `question/dto/QuestionRequest.java`（+ `gradingMode`、`answerConfig`；`answer` 改为按题型校验）
  - `question/dto/QuestionView.java`（+ `gradingMode`、`answerConfig`）
  - `question/service/QuestionService.java`（7 题型保存/更新/查询/筛选）
  - `easyexam-web/src/api/questions.js`（如需透传新字段；路径不变）
- **实施要点**：
  - `GET /api/questions?type=FILL` 等 7 种筛选生效；非法 `type` 返回 400；
  - 创建/更新返回 `QuestionView` 含 `gradingMode/answerConfig`；
  - 课程归属、重复/引用删除 409、跨教师 404 等既有规则保持不变；
  - 题目 `answer` 必填校验从注解迁移到 Service，保证旧 3 题型空答案仍 400。
- **验收**：
  - 通过真实 HTTP（教师登录）依次创建 7 种题型题目并查询回显正确；
  - 非法配置返回 400 且数据库无脏数据；
  - 旧 3 题型 Day1 题库 CRUD 回归通过。

### A1-04 试卷/快照/考试发布扩展

- **涉及文件**：
  - `exam/dto/PaperSnapshotItem.java`（+ `gradingMode`、`answerConfig`；保留旧 9 参构造器）
  - `exam/service/ExamService.java`（`buildSnapshot` 写入新字段；发布时统计并写入 `exam.manual_question_count/manual_total_score`）
  - `exam/dto/ExamView.java`（+ 两个人工题统计字段）
  - `exam/entity/Exam.java`（+ 两字段）
  - `paper/service/PaperService.java`（确认 7 题型可组卷、重复/归属校验不变）
- **验收**：
  - 用含 7 种题型的试卷发布考试后，查 `exam.paper_snapshot` 每条含 `gradingMode/answerConfig`，且 `exam.manual_question_count` = 人工题数、`manual_total_score` = 人工题分值和；
  - 旧考试快照反序列化正常，旧考试列表/详情字段兼容；
  - `PaperSnapshotItem` 旧 9 参构造可用，既有测试不改编译通过。

### A1-05 文件上传与安全下载基础

- **涉及文件**（新增 `file` 模块）：
  - `file/controller/FileController.java`
  - `file/service/FileStorageService.java`、`file/service/FileValidationService.java`（可合并）
  - `file/entity/FileObject.java`、`file/entity/AnswerAttachment.java`、对应 Mapper
  - `file/dto/FileUploadResult.java`
  - `config/StorageProperties.java` 或 `@Value` 配置
  - `easyexam-server/src/main/resources/application.yml`（multipart 限制、存储根目录）
  - `config/SecurityConfig.java`（`/api/files/**` 需认证，方法内校验角色与归属）
- **实施要点**：
  - `POST /api/files` 仅 `STUDENT`；扩展名白名单 + Content-Type + 魔数校验；单文件大小按 `MULTIMEDIA_AND_CODE_FEASIBILITY.md` 第 3/5 节（IMAGE 5MB、AUDIO 10MB、VIDEO 20MB、DOC 10MB）；磁盘路径 `{root}/{yyyy}/{MM}/{uuid}.{ext}`；
  - `GET /api/files/{fileKey}`：本人 TEMP 可读；教师仅在文件已绑定其考试答卷时可读（A1 阶段尚无绑定数据时按 404 处理即可）；非本人 404；`download=1` 强制附件；安全响应头；
  - `DELETE /api/files/{fileKey}`：仅本人 TEMP；
  - 写操作放 `@Transactional` 与失败清理（DB 失败删文件/文件失败不写 DB）；
  - 不映射静态资源目录。
- **验收**：
  - 真实 HTTP：上传合法 PNG 成功并返回 `fileKey`；下载内容与上传一致（SHA-256 比对）；
  - 上传 `.exe/.jsp`、伪造扩展名（内容与扩展不符）→ 400；超 5MB 图片 → 413；
  - 学生 A 上传的文件，学生 B 访问 → 404；教师未绑定前访问 → 404；未登录 → 401；教师调用上传 → 403；
  - 证据保存到 `docs/evidence/v11-a1/files-*.json`。

### A1-06 教师题库页面改造（QuestionView.vue）

- **涉及文件**：`easyexam-web/src/views/QuestionView.vue`（及必要的 `src/api/questions.js`、样式）。
- **实施要点**：按 `PAGE_REDESIGN_SPEC.md` 2.4 实现：7 题型下拉、动态表单（选项编辑器 / 空位编辑器 / 简答配置 / 多媒体配置 / 代码配置）、题型标签与“自动/人工”小标、筛选 7 题型、编辑回填、切换题型确认清空配置；保持现有 Element Plus 组件风格。
- **验收**：
  - `npm run build` 通过；
  - 浏览器/接口联调：7 种题型均可新建、编辑、回显、删除（被引用 409）；
  - 旧 3 种题型交互不回归（选项增删、正确答案设置）；
  - 截图证据保存到 `docs/evidence/v11-a1/question-form-*.png`。

### A1-07 契约与文档更新

- 更新 `docs/API_CONTRACT.md`：新增 A1 章节（题目扩展字段、快照字段、文件接口、错误码、`answerConfig` 结构示例），版本号递增并记录日期与变更。
- 更新 `docs/PROGRESS.md`：记录 A1 各任务状态（PASS/PARTIAL/FAIL/BLOCKED）、已运行命令与结果。
- 本目录文档若与实现偏差，先改文档再改代码（或同提交更新），保证契约唯一。

### A1-08 回归与新增测试

- **必须运行并保存证据**（串行执行，不并行重任务）：
  1. `easyexam-server`: `mvn -q -DskipTests=false test` → 既有 44 项 + A1 新增单测全部通过（0 failures/errors）；读取 `target/surefire-reports/*.txt` 汇总总数。
  2. `easyexam-web`: `npm run build` → 退出码 0（记录 chunk 大小，A4 再做懒加载优化）。
  3. `node scripts/check-miniprogram.js` → PASS（A1 不改小程序，应保持）。
  4. 真实接口冒烟：启动后端（`scripts/run-server.ps1` 或 `mvn spring-boot:run`）→ 教师登录 → 创建 7 题型 → 组卷 → 发布 → 检查 `exam`/`paper_snapshot`；上传/下载/越权/413 用例；结束后关闭后端进程并记录证据。
- **新增单测建议清单**：
  - `QuestionConfigValidatorTest`：7 题型配置边界（≥15 用例）；
  - `QuestionServiceTypeTest`：新旧题型保存/更新/筛选/非法配置；
  - `PaperSnapshotCompatibilityTest`：旧快照反序列化 + 新快照字段写入 + 旧 9 参构造；
  - `FileValidationServiceTest`：扩展名/MIME/魔数/大小/文件名清理（≥8 用例）；
  - `FileStorageServiceTest`：保存/读取/删除/越权（Mock 或临时目录）。
- **回归硬约束**：现有 44 个测试不得删除、不得放宽断言；新增测试独立命名；若必须调整旧测试构造参数，优先通过重载构造器/兼容默认值避免改旧测试。

---

## 5. 执行顺序与里程碑

```text
M0 进入检查（备份 + 基线 44/44 + clean）              ── 必须最先
  │
M1 A1-01 迁移脚本 + 幂等验证 + 回填抽查
  │
M2 A1-02 题型枚举/校验 + A1-03 题库 CRUD（后端可建 7 题型）
  │
M3 A1-04 快照/发布扩展（含 7 题型试卷可发布冻结）
  │
M4 A1-05 文件上传/下载基础
  │
M5 A1-06 QuestionView 动态表单 + 前后端联调
  │
M6 A1-08 回归（单测 + 构建 + 静态检查 + 真实接口冒烟）+ A1-07 文档
  │
M7 Git 提交（仅 A1 实际改动文件）→ 更新 PROGRESS.md → 进入 A2
```

每个里程碑完成后：记录实际命令与输出；失败先定位根因再修复；不跳过、不并跑重任务。

---

## 6. A1 退出标准（Exit Criteria）

全部满足才可标记 A1 = PASS：

1. `database/05_v11_question_types_and_grading.sql` 已执行且重复执行幂等；`05_v11_rollback.sql` 存在；迁移前后基线行数不变；旧记录状态回填正确。
2. 教师可通过真实 API 与 QuestionView 页面创建/编辑/查询/删除 7 种题型；旧 3 题型行为不变；非法配置 400。
3. 含 7 种题型的试卷可创建并发布，`paper_snapshot` 含 `gradingMode/answerConfig`，`exam.manual_question_count/manual_total_score` 正确；旧考试读取正常。
4. `/api/files` 上传/下载/删除通过合法、非法类型、超限 413、跨用户 404、未登录 401、角色 403 验证；文件未暴露静态路径。
5. 后端 `mvn test`：既有 44 项 + 新增测试全部 PASS（0 failures/errors/skipped 为 0）；Vue `npm run build` 退出码 0；`check-miniprogram.js` PASS。
6. 真实接口冒烟证据与页面截图归档在 `docs/evidence/v11-a1/`；`docs/API_CONTRACT.md`、`docs/PROGRESS.md` 已更新。
7. Git 提交仅包含 A1 范围内的实际改动，提交信息描述真实变更；提交后 `git status` clean（临时/构建产物不提交）。

---

## 7. 验证命令清单（A1 逐项执行）

```powershell
# 1) 后端单元测试
Set-Location 'D:\vibe coding\EasyExam\easyexam-server'
mvn -q -DskipTests=false test
# 汇总 target\surefire-reports\*.txt 的 Tests run / Failures / Errors / Skipped

# 2) 前端构建
Set-Location 'D:\vibe coding\EasyExam\easyexam-web'
npm run build

# 3) 小程序静态检查（A1 不改小程序，必须保持 PASS）
Set-Location 'D:\vibe coding\EasyExam'
node .\scripts\check-miniprogram.js

# 4) 数据库迁移（执行前先备份；密码从 scripts\.env.local 读取，不打印）
mysql --host=127.0.0.1 --user=<DB_USERNAME> --password=<DB_PASSWORD> --database=easyexam < database\05_v11_question_types_and_grading.sql
# 幂等复跑一次，并执行 SHOW COLUMNS / SHOW TABLES / 行数核对

# 5) 后端启动与真实接口冒烟（单独执行，结束后关闭进程）
.\scripts\run-server.ps1
# 使用验收脚本或 curl/Invoke-RestMethod 完成 A1 冒烟，结果写入 docs\evidence\v11-a1\
```

> 约束：密码、JWT 密钥只从 `scripts/.env.local` 读取到进程环境变量，不写入命令历史/文档/截图。

---

## 8. 风险、回滚与变更控制（A1）

| 风险 | 触发信号 | 应对 |
|---|---|---|
| 迁移脚本执行失败 | MySQL 报错/列已存在 | 先 `SHOW CREATE TABLE` 核对；脚本幂等化；必要时用备份还原后重跑 |
| 旧测试编译/断言失败 | `mvn test` 红灯 | 优先加兼容重载/默认值，不改旧断言；逐个定位，不跳过 |
| 旧快照反序列化失败 | 旧考试详情/发布报 JSON 异常 | 检查 `PaperSnapshotItem` 字段可空与 Jackson 忽略未知/缺失；保留旧构造器 |
| 文件校验误杀合法文件 | 合法 PNG/PDF 上传 400 | 核对魔数与 MIME 映射，修校验规则并补测试；不关闭校验 |
| 上传路径/文件名导致安全问题 | 路径穿越/非法字符 | 只用 UUID 存盘，原始名仅展示；响应头清理 CR/LF |
| 页面改动破坏旧 3 题型录入 | 旧题型编辑回填异常 | 保留旧表单分支；联调覆盖旧 3 题型回归用例 |
| 范围蔓延 | 开始顺手做 A2/A3 功能 | 严格按 2.3“不做清单”拒绝；新需求记入 `docs/PROGRESS.md` 待办 |

**回滚方案**：
- 代码：A1 按里程碑提交，可 `git revert` 对应提交（不执行强推/重置）。
- 数据库：执行迁移前必须有完整备份；仅在没有 V1.1 新数据时允许执行 `05_v11_rollback.sql`；已有新数据时禁止直接回滚，改为前向修复迁移（`06_*`）。

---

## 9. 后续阶段预告（非本次执行）

| 阶段 | 关键任务 | 进入条件 |
|---|---|---|
| A2 | 学生答题保存/恢复支持 7 题型；`FILL` 自动判分；附件绑定与解绑；小程序 `answer` 改造 + `media-answer`、`code-answer` 新页；`PaperView/ExamView` 题型展示 | A1 PASS 且 A1 提交后 |
| A3 | `ManualGradingService`、打分/发布接口、`GradingCenterView`；`exam_record` 混合状态、学生结果三态、review 7 题型、统计与 CSV 扩展 | A2 PASS（学生能提交含人工题的答卷） |
| A4 | `DashboardView` 重写 + `/api/teacher/dashboard`、`ExamDetailView`、`/api/student/overview`、`pages/home`、考试中心/成绩中心视觉统一、路由懒加载、全量回归与演示数据 | A3 PASS |
| B1 | 班级与学生管理、错题本、公告、题库导入、试卷预览增强 | V1.1 验收通过后按需求确认排期 |

---

## 10. 需要用户确认的事项

1. **是否现在开始执行 A1**：A0 只交付设计与审计文档；确认后按本计划从 M0 开始实施，不自动跨阶段。
2. **A1 演示数据**：是否需要额外生成 7 种题型的演示题目/试卷（`05_v11_demo_seed.sql`），还是仅保留现有演示数据由验收时临时创建？默认不自动写入演示数据。
3. **提交节奏**：是否按“一个阶段一次提交”（A1 完成后提交一次），还是“里程碑一提交”？建议按阶段提交，便于回滚与评审。