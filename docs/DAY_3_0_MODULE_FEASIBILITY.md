# Day 3-0 四模块可行性分析

- 模块：D3-A 教师成绩管理、D3-B ECharts 成绩统计、D3-C Excel 成绩导出、D3-D 学生历史答题详情
- 基线：Git `ac6fb88`
- 结论：四个模块**均可在现有数据库结构上实现，不需要改表**；差异在于新增接口数量、前端页面数量与依赖风险。
- 本文件只做可行性分析，不包含实施动作。

---

## 0. 总览

| 模块 | 后端新增接口 | 前端新增页面 | 数据库变更 | 新增依赖 | 难度 | 建议优先级 |
| --- | --- | --- | --- | --- | --- | --- |
| D3-A 教师成绩管理 | 2（列表 + 详情） | 1（成绩管理页） | 无 | 无 | 中 | P0，最先做 |
| D3-B ECharts 统计 | 1（统计聚合） | 复用成绩页/新增图表区 | 无 | 无（echarts 已装） | 中低 | P0，依赖 D3-A |
| D3-C Excel 导出 | 1（导出） | 成绩页按钮 | 无 | 无（CSV 方案） | 中 | P1，依赖 D3-A |
| D3-D 学生历史详情 | 1（学生答卷详情） | 1（小程序详情页） | 无 | 无 | 中 | P1，可并行 |

---

## 1. D3-A 教师成绩管理

### 1.1 现状与可复用代码

| 可复用项 | 位置 | 复用方式 |
| --- | --- | --- |
| 教师归属过滤 | `exam/service/ExamService.java:81`（`eq(Exam::getPublisherId, currentUserId)`）、`:252-259`（`getOwned`，private，越权抛 404“考试不存在”） | 新服务需在 `ExamService` 增加 public 包装方法，或在 `GradeService` 内按同一规则校验（`exam.publisherId == currentUserId`，否则 404） |
| 分页结构 | `common/PageResult.java` | 列表接口直接返回 `PageResult<ExamRecordView>` |
| 分页查询范式 | `exam/service/ExamService.java:66-100` | 复制查询构造 + 批量补充关联数据的写法 |
| 考试记录实体 | `student/entity/ExamRecord.java` | 直接作为查询主体 |
| 学生姓名 | `sys_user.real_name` | 批量 `selectBatchIds` 后组装，避免 N+1 |
| 前端表格范式 | `views/ExamView.vue`（查询栏 + `el-table` + `el-pagination` + 操作列） | 新建 `GradesView.vue` 照此实现 |
| 请求封装 | `src/api/http.js`、`src/api/exams.js` | 新增 `src/api/grades.js`，沿用 `http` |

**不可复用：** 学生侧 `StudentExamService.result()/history()` 硬编码 `studentId`，且返回 DTO 不含学生姓名与考试归属，不能直接给教师端使用。

### 1.2 缺少的后端接口

| 方法 | 建议路径 | 说明 |
| --- | --- | --- |
| GET | `/api/exams/{examId}/records` | 教师查看本场考试全部记录，分页 + 关键字（学生姓名/用户名）+ 状态筛选 |
| GET | `/api/exams/{examId}/records/{recordId}` | 教师查看单份答卷详情（含逐题作答、对错、得分；是否含标准答案由教师端决定，可含） |

设计理由：

- 路径挂在 `/api/exams/**` 下，直接继承 `SecurityConfig` 的 `hasRole("TEACHER")`，**无需修改安全配置**。
- `{examId}` 在路径上强制先做 `exam.publisher_id` 校验，再校验 `record.exam_id = examId`，双重防越权。
- 不建议做成 `/api/exam-records/**`：会新增一个需要单独配置权限的顶级前缀，且容易漏掉归属校验。

建议 DTO：

```
ExamRecordView(
  recordId, examId, examTitle,
  studentId, studentName, studentUsername,
  status, startTime, deadline, submitTime,
  objectiveScore, totalScore,
  correctCount, wrongCount, unansweredCount, questionCount
)
```

- **列表 DTO 不含任何题目内容与标准答案**，只含汇总成绩。
- 详情 DTO 另建 `ExamRecordDetail`，包含 `List<ExamRecordQuestion>`；教师端可含 `correctAnswer`/`analysis`。

### 1.3 缺少的前端页面

- 新建 `src/views/GradesView.vue`（建议命名，最终以实施为准）。
- 修改 `src/router/index.js` 增加 `/grades` 或 `/exams/:examId/records`。
- 修改 `App.vue` 顶部导航增加入口。
- 建议交互：从考试管理页“查看成绩”按钮跳转，携带 `examId`；成绩页顶部展示考试标题、试卷、总分、参考人数；表格列：学生、状态、交卷时间、总分、对/错/未答、操作（查看详情）。

### 1.4 数据库是否需要变化

**不需要。** `exam_record` 已包含全部汇总字段；`sys_user.real_name` 提供姓名；`uk_exam_record_student` 保证一生一记录。

可选（非必须）：为 `(exam_id, status)` 加组合索引。当前 21 条记录，无必要。

### 1.5 权限风险

| 风险 | 说明 | 控制 |
| --- | --- | --- |
| 教师读取他人考试 | 只按 `examId` 查记录 | 先 `getOwned(examId)`，再查记录 |
| 记录与考试不匹配 | 用他人 `recordId` 拼接 | 校验 `record.examId == examId` |
| 学生访问教师接口 | 路径在 `/api/exams/**` | SecurityConfig 已限制 TEACHER |
| 逻辑删除记录 | `exam_record.deleted=1` | 查询自动带 `deleted=0`（MyBatis-Plus 逻辑删除） |

### 1.6 答案泄露风险

- 列表接口：**低**（DTO 不含题目字段）。
- 详情接口：教师是试卷所有者，展示标准答案可接受；但必须确保该接口不会被学生端调用（路径权限已隔离）。
- 禁止把 `paper_snapshot` 原始 JSON 直接塞进响应（体积大且包含全部答案），必须映射为明确字段。

### 1.7 实施难度

**中。** 后端 2 个接口 + 1 个服务方法族（列表、详情、DTO 映射、批量查学生）；前端 1 个页面 + 路由 + 导航。无新技术点。

### 1.8 验收标准

1. 教师登录后能从考试管理进入“成绩管理”，只看到自己发布的考试。
2. 成绩列表分页正确，`total` 与数据库 `COUNT(*)` 一致。
3. 学生姓名、状态、交卷时间、总分、对/错/未答显示正确。
4. 教师 A 访问教师 B 的 `examId` 返回 403/404，不返回数据。
5. 用学生 token 调用教师成绩接口返回 403。
6. 空考试（如 exam 13）显示空列表，不报错。
7. `IN_PROGRESS` 记录不出现在“已交卷”筛选中（或明确标识）。
8. 详情页逐题得分之和等于总分，答对题数一致。

---

## 2. D3-B ECharts 成绩统计

### 2.1 现状与可复用代码

| 可复用项 | 位置 | 说明 |
| --- | --- | --- |
| ECharts 6.1.0 | `easyexam-web/package.json`、`node_modules/echarts` | 已安装，零引用；可按需引入 |
| 成绩数据 | D3-A 的 `exam_record` 列表 | 统计可直接复用查询结果 |
| 页面容器 | `GradesView.vue`（D3-A 新建） | 在成绩页顶部/侧边放图表区，不新增路由 |
| 样式 | `src/styles.css` | 卡片、间距可复用 |

### 2.2 缺少的后端接口

| 方法 | 建议路径 | 返回 |
| --- | --- | --- |
| GET | `/api/exams/{examId}/statistics` | `ExamStatistics` |

建议 `ExamStatistics`：

```
recordCount, submittedCount, timeoutCount, inProgressCount,
avgScore, maxScore, minScore,
passRate,            // 及格率，阈值可配置（默认 60% 或试卷总分 60%）
questionCount,
scoreBuckets: [ { label, min, max, count } ]
```

- 计算位置：**后端服务层用 Java Stream 计算**（数据量小、避免 SQL 维护、保证与列表口径一致）。
- 空集：`recordCount=0` 时 `avgScore/maxScore/minScore/passRate` 返回 `null` 或 0，`scoreBuckets` 返回全 0 桶，前端显示“暂无数据”。
- 分布桶建议：`[0,60)`、`[60,70)`、`[70,80)`、`[80,90)`、`[90,100]`（按百分制折算，试卷总分不同需换算）。

### 2.3 缺少的前端页面

- 不新增独立页面，在 `GradesView.vue` 内增加图表区：
  - 柱状图：分数段分布；
  - 饼图/环形图：已交卷 / 超时交卷 / 进行中；
  - 统计卡片：参考人数、平均分、最高分、最低分、及格率。
- 若负责人要求“首页数据看板”，则改造 `DashboardView.vue`（当前是健康检查页），属于额外范围。

### 2.4 数据库是否需要变化

**不需要。** 统计全部来自 `exam_record` 汇总字段。

### 2.5 权限风险

- 与 D3-A 相同：必须先校验考试归属。
- 统计接口只返回聚合值，不含学生个人明细，泄露面更小。

### 2.6 答案泄露风险

**无。** 统计 DTO 不含题目、答案、学生答案。

### 2.7 实施难度

**中低。** 后端一个只读接口；前端 ECharts 按需引入 + 两三个图表配置。主要工作量在空数据处理与容器自适应（`resize`）。

### 2.8 验收标准

1. 有记录的考试：参考人数、平均分、最高分、最低分与 SQL 手算一致（允许 0.01 舍入误差）。
2. 0 条记录的考试：图表显示“暂无数据”，不出现 `NaN`/`Infinity`。
3. 1 条记录的考试：最高=最低=平均，图表正常渲染。
4. 分数段人数之和等于 `recordCount`。
5. 图表在窗口缩放后自适应，不溢出。
6. 学生 token 调用统计接口返回 403；教师访问他人考试返回 403/404。

---

## 3. D3-C Excel 成绩导出

### 3.1 现状与可复用代码

| 可复用项 | 位置 | 说明 |
| --- | --- | --- |
| 成绩查询 | D3-A 服务方法 | 导出复用同一查询条件，避免口径漂移 |
| 教师归属校验 | `ExamService.getOwned` | 导出前必须校验 |
| 统一异常 | `GlobalExceptionHandler` | 导出失败返回统一错误（但需注意二进制响应） |

**不可复用：** 无任何导出代码、无下载封装、无 Excel 依赖。

### 3.2 缺少的后端接口

| 方法 | 建议路径 | 说明 |
| --- | --- | --- |
| GET | `/api/exams/{examId}/records/export` | 导出本场成绩，支持与列表相同的筛选条件 |

实现建议（首版）：

- 服务端生成 **CSV（UTF-8 BOM）**，`Content-Type: text/csv; charset=UTF-8`，`Content-Disposition: attachment; filename="..."`。
- 文件名：`成绩_{考试标题}_{yyyyMMddHHmm}.csv`，中文名需 RFC 5987 编码（`filename*=UTF-8''...`）。
- 列：序号、学生姓名、用户名、状态、开始时间、交卷时间、总分、客观题得分、答对、答错、未答、题目数。
- 复用 D3-A 的查询方法（不分页或大 `size`），保证行数与列表一致。

可选增强（P1，需负责人拍板）：

- 后端 POI 生成真 `.xlsx`（需联网新增依赖，本机 `D:\maven-repo` 无缓存）。
- 前端 SheetJS 生成（不推荐，数据全量下发）。

### 3.3 缺少的前端页面

- 成绩页工具栏增加“导出成绩”按钮。
- 新增 `src/api/grades.js` 的 `exportRecords(examId, params)`，使用 `responseType: 'blob'`。
- 需要在 `http.js` 增加独立下载封装（见 `DAY_3_0_TECH_STACK_AUDIT.md` 第 2.3 节），处理：
  - Blob 成功 → `createObjectURL` + `a.download`；
  - Blob 内是 JSON 错误 → 读文本 → 抛错提示；
  - 文件名从 `Content-Disposition` 解析。

### 3.4 数据库是否需要变化

**不需要。** 导出是查询的另一种输出格式。

### 3.5 权限风险

| 风险 | 控制 |
| --- | --- |
| 导出他人考试成绩 | 复用 D3-A 归属校验 |
| 下载请求不带 token | 必须走 Axios blob，不能用 `window.open` |
| 导出条件与列表不一致 | 复用同一服务方法，参数同源 |

### 3.6 答案泄露风险

- 首版导出仅汇总列，**不含题目与标准答案**，风险低。
- 若后续增加“逐题明细”列，必须单独评估（教师端可接受，但文件易扩散）。

### 3.7 实施难度

**中。** 后端 CSV 生成简单；主要复杂度在前端下载封装与错误处理。若改 POI，难度升为“中高”，且引入联网依赖风险。

### 3.8 验收标准

1. 点击导出得到文件，Excel/WPS 打开中文不乱码。
2. 行数 = 当前筛选条件下的记录数（与列表 `total` 一致）。
3. 分数、时间、状态列内容与页面一致。
4. 教师 A 导出教师 B 的考试返回 403/404。
5. 学生 token 调用导出接口返回 403。
6. 空考试导出仅表头，不报错。
7. 下载失败（如 token 过期）能弹出可读错误，而不是下载一个损坏文件。

---

## 4. D3-D 学生历史答题详情

### 4.1 现状与可复用代码

| 可复用项 | 位置 | 说明 |
| --- | --- | --- |
| 考试记录 | `student/entity/ExamRecord` | 含 `paperSnapshot`（题目、选项、标准答案、解析） |
| 答题明细 | `student/entity/AnswerRecord` | 含学生答案、对错、得分、题目分值 |
| 学生归属校验 | `StudentExamService` 中 `eq(ExamRecord::getStudentId, student.id())` | 直接复用范式 |
| 成绩页 | `easyexam-miniprogram/pages/result/result` | 已有总分展示，可加入口 |
| 历史页 | `easyexam-miniprogram/pages/history/history` | 已列出历史考试，可点击进入详情 |
| 快照 DTO | `exam/dto/PaperSnapshotItem` | 可直接反序列化复用 |

**不可复用：** 学生 `result` 接口只返回汇总，不含逐题；`answer_record` 无题干字段，必须回读快照。

### 4.2 缺少的后端接口

| 方法 | 建议路径 | 说明 |
| --- | --- | --- |
| GET | `/api/student/exam-records/{recordId}/answers` | 学生查看自己某份已交卷答卷的逐题详情 |

规则：

- 校验 `record.studentId = 当前学生`，否则 403/404。
- 仅 `SUBMITTED` / `TIMEOUT_SUBMITTED` 可查看；`IN_PROGRESS` 返回 409 或空。
- 解析 `record.paperSnapshot` 为 `List<PaperSnapshotItem>`，按 `questionId` 与 `answer_record` 合并。
- 响应 DTO 建议：

```
StudentAnswerDetail(
  recordId, examId, examTitle, status, submitTime,
  totalScore, objectiveScore, correctCount, wrongCount, unansweredCount,
  questions: [ StudentAnswerItem(
     questionId, type, content, options, score, questionScore,
     studentAnswer, correctAnswer, isCorrect, analysis
  ) ]
)
```

- **是否返回 `correctAnswer` / `analysis`：待负责人拍板**（见未确认事项）。若不返回，字段置空即可，DTO 结构不变。

### 4.3 缺少的前端页面

- 新增小程序页面 `pages/record-detail/record-detail`（命名待定），在 `app.json` 注册。
- `pages/history/history` 列表项增加点击跳转；`pages/result/result` 增加“查看答题详情”按钮。
- 页面结构：顶部成绩摘要 + 逐题卡片（题干、选项、我的答案、正确答案、解析、得分、对错标识）。
- 请求封装：`utils/request.js`（底层 `wx.request`）+ `utils/api.js`（接口方法集合）；新增 `api.answerDetail(recordId)` 即可，沿用 `/api/student/**`，无需改权限。

### 4.4 数据库是否需要变化

**不需要。** 全部数据已存在：`exam_record.paper_snapshot` + `answer_record`。

风险：快照 JSON 解析失败或历史结构变更。当前只有一种 `PaperSnapshotItem` 结构，暂无版本字段；建议解析失败时返回明确错误而非 500。

### 4.5 权限风险

| 风险 | 控制 |
| --- | --- |
| 学生查看他人答卷 | 校验 `record.studentId` |
| 学生查看未交卷答卷 | 校验 `status` |
| 教师误用学生接口 | 路径 `/api/student/**` 仅 STUDENT |
| 通过 recordId 遍历 | 每个请求都校验归属，不依赖前端隐藏 |

### 4.6 答案泄露风险

**这是四个模块中唯一需要严格设计答案展示的模块。**

- 未交卷时绝不能返回标准答案（否则学生可提前查答案后继续作答）。
- 交卷后返回标准答案属于教学设计选择，需负责人确认。
- 即使返回，也必须仅限本人、仅限已交卷记录。
- 建议默认：**交卷后展示标准答案与解析**（教学价值高），但作为可配置口径，先由负责人拍板。

### 4.7 实施难度

**中。** 后端一个新接口 + 快照解析 + 合并逻辑；小程序一个新页面 + 两个入口。无新依赖。

### 4.8 验收标准

1. 学生在历史列表点击任一已交卷考试，能看到逐题详情。
2. 题干、选项、我的答案、得分、对错与数据库一致。
3. 未交卷记录无法查看详情（接口拒绝）。
4. 学生 A 用学生 B 的 `recordId` 请求返回 403/404。
5. 教师 token 调用返回 403。
6. 快照解析异常时返回业务错误，不抛 500 堆栈。
7. 若开启标准答案展示：仅已交卷可见，且与 `paper_snapshot.answer` 一致。

---

## 5. 模块依赖与实施顺序分析

### 5.1 依赖关系

```
D3-A 成绩查询（列表 + 详情）
  ├── D3-B 统计（复用同一查询与归属校验）
  ├── D3-C 导出（复用同一查询条件）
  └── （教师端详情与 D3-D 结构相似，但权限与字段暴露不同，不能共用 DTO）

D3-D 学生历史详情（独立，仅依赖快照 + answer_record）
```

### 5.2 关键判断

1. **成绩管理必须先于统计与导出。** 统计和导出都需要“按考试查记录”的服务方法；若先做统计，会重复实现查询与权限校验，后续再重构，违反“不大量重复代码”。
2. **统计不依赖导出。** 两者可并行，但共用 D3-A 服务，建议 A → B → C 串行，减少冲突。
3. **导出应复用统一成绩查询服务，而不是另写 SQL。** 否则筛选条件（状态、关键字）容易漂移，出现“页面 5 条、导出 6 条”。
4. **历史答题详情需要独立 DTO。** 教师详情可含学生姓名与标准答案；学生详情必须隐藏他人信息，且受“是否交卷”限制。复用同一 DTO 会强迫前端做字段裁剪，容易泄露。
5. **教师端答案与学生端答案隔离边界：**
   - 教师端：`/api/exams/**`（TEACHER），可含标准答案。
   - 学生端：`/api/student/**`（STUDENT），仅本人、仅交卷后。
   - 两侧 DTO 不复用，字段命名可不同，避免“教师 DTO 直接序列化给小程序”。
6. **不建议为 Day 3 拆出“统计服务层”独立微服务/模块。** 现有单体分层足够，新增 `grade` 包（controller/service/dto）即可。

### 5.3 建议阶段拆分（详见 `DAY_3_IMPLEMENTATION_PLAN.md`）

| 阶段 | 内容 | 依赖 |
| --- | --- | --- |
| D3-A1 | 后端成绩列表 + 详情接口 | 无 |
| D3-A2 | 前端成绩页 + 路由 + 导航 | D3-A1 |
| D3-B1 | 后端统计接口 | D3-A1 |
| D3-B2 | 前端 ECharts 图表 | D3-B1、D3-A2 |
| D3-C1 | 后端 CSV 导出 | D3-A1 |
| D3-C2 | 前端下载封装 + 导出按钮 | D3-C1 |
| D3-D1 | 后端学生答卷详情接口 | 无 |
| D3-D2 | 小程序详情页 + 入口 | D3-D1 |

---

## 6. 汇总风险矩阵

| 风险 | D3-A | D3-B | D3-C | D3-D |
| --- | --- | --- | --- | --- |
| 越权访问 | 高（必须校验 publisher） | 高（同左） | 高（同左） | 高（必须校验 student） |
| 答案泄露 | 中（详情含答案） | 无 | 低 | **高（未交卷绝不能给答案）** |
| 空数据/边界 | 低 | 中（除零） | 低 | 低 |
| 依赖风险 | 无 | 无 | 中（xlsx 需联网） | 无 |
| 口径漂移 | 低 | 中（统计与列表） | 中（导出行数） | 低 |
| 快照兼容 | 无 | 无 | 无 | 中（JSON 解析） |

---

## 7. 未确认事项（需负责人拍板）

1. 成绩列表是否需要“班级”维度（当前无班级数据，建议放弃）。
2. D3-D 交卷后是否展示标准答案与解析。
3. D3-C 交付 CSV 还是必须 `.xlsx`（后者需联网新增 POI）。
4. D3-B 是否需要“首页数据看板”，还是只在成绩页内展示。
5. 导出是否包含逐题明细（建议首版不含）。
