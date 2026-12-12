# Day 3 实施方案（D3-A ～ D3-D）

- 编制依据：`DAY_3_0_PROJECT_AUDIT.md`、`DAY_3_0_DATABASE_AUDIT.md`、`DAY_3_0_TECH_STACK_AUDIT.md`、`DAY_3_0_MODULE_FEASIBILITY.md`
- 基线：Git `ac6fb88`
- 状态：**方案待验收，未开工**。本文件不代表已进入 Day 3-A。
- 原则：不改已验收的考试核心流程；成绩继续由后端计算；不新增数据库表；不引入不必要依赖；每个模块独立可回滚。

---

## 0. 开工前置条件

1. Day 3-0 五份文档通过负责人验收。
2. 负责人对第 9 节“待拍板事项”给出结论（至少第 1～3 项）。
3. 工作区干净，HEAD 为 Day 3-0 文档提交。
4. MySQL80 正常运行；后端 8080、前端 5173 可启动。
5. 本机重任务串行执行（构建/启动/测试一次只跑一个），避免与残留进程冲突。

---

## 1. 范围冻结

### 1.1 本期实现

| 模块 | 内容 | 优先级 |
| --- | --- | --- |
| D3-A | 教师成绩管理：按考试查看成绩列表、单份答卷详情 | P0 |
| D3-B | 考试成绩统计 + ECharts 可视化 | P1 |
| D3-C | 成绩导出（首版 CSV，Excel 可直接打开） | P1 |
| D3-D | 学生历史答题详情 | P1 |

### 1.2 明确不做

- 不新增班级表、不做班级/院系维度。
- 不做 AI 出题、智能组卷、人脸识别、摄像头监考、编程判题。
- 不改 `StudentExamService` 的阅卷规则、超时规则、幂等逻辑。
- 不改数据库表结构；不新增迁移脚本（除非负责人另行批准索引）。
- 不做 WebSocket、Redis、Docker、微服务。
- 不做多教师协作/共享考试。
- 不做导出异步任务、导出历史记录。

---

## 2. 总体技术方案

### 2.1 后端新增结构

建议新增包 `com.easyexam.grade`：

```
grade/
├── controller/GradeController.java          // /api/exams/{examId} 下的 records/statistics/export
├── service/GradeService.java                // 归属校验、列表、详情、统计、CSV
├── dto/ExamRecordView.java                  // 列表行
├── dto/ExamRecordDetail.java                // 教师详情
├── dto/ExamRecordQuestion.java              // 详情逐题
├── dto/ExamStatistics.java                  // 统计
├── dto/ScoreBucket.java                     // 分数段
└── dto/ExamRecordQuery.java                 // 列表/导出共用查询参数（可选）
```

学生详情：

```
student/
├── controller/StudentExamController.java    // 增加 GET /exam-records/{recordId}/answers
├── service/StudentAnswerDetailService.java  // 新服务，避免 StudentExamService 继续膨胀
└── dto/StudentAnswerDetail.java
    dto/StudentAnswerItem.java
```

说明：

- `GradeController` 的类级映射建议 `@RequestMapping("/api/exams/{examId}")`，方法映射 `/records`、`/records/{recordId}`、`/statistics`、`/records/export`。
- 该路径落在现有 `SecurityConfig` 的 `/api/exams/**` → `hasRole("TEACHER")` 保护内，**无需改安全配置**。
- 学生详情路径 `/api/student/**` 已在 `hasRole("STUDENT")` 保护内，**无需改安全配置**。

### 2.2 统一约束

- 所有响应沿用 `ApiResponse<T>`；列表用 `PageResult<T>`。
- 业务错误用 `BusinessException(status, message)`：越权统一 404（不暴露资源存在性）或 403，二选一后全项目一致；建议 404。
- 时间字段统一 `LocalDateTime`，依赖全局 Jackson `yyyy-MM-dd HH:mm:ss`。
- 查询必须带逻辑删除条件（MyBatis-Plus 自动）。
- 详情与统计必须复用同一个“按考试取记录”的私有方法，保证口径一致。
- 不返回 `paper_snapshot` 原始 JSON。

### 2.3 前端新增结构

```
easyexam-web/src/
├── api/grades.js                 // 列表、详情、统计、导出
├── views/GradesView.vue          // 成绩管理（考试选择 + 列表 + 图表 + 导出）
└── components/ScoreDistributionChart.vue  // 可选，ECharts 封装
```

- 路由：`/grades`（name `grades`），`meta.requiresAuth`，守卫已统一限制 TEACHER。
- 导航：`App.vue` 增加“成绩管理”。
- 入口：`ExamView.vue` 操作列增加“查看成绩”，跳 `/grades?examId=...`。
- `GradesView` 顶部用 `el-select` 选择本人考试（调用现有 `listExams`），默认选中路由 `examId` 或最近一场。

小程序：

```
easyexam-miniprogram/pages/record-detail/record-detail.{js,json,wxml,wxss}
```

- `app.json` 注册页面。
- `pages/history/history` 列表项增加点击跳转；`pages/result/result` 增加“查看答题详情”。
- 复用现有 `utils/request.js`，在 `utils/api.js` 增加 `answerDetail(recordId)`。

---

## 3. API 契约草案

### 3.1 D3-A 成绩列表

```
GET /api/exams/{examId}/records?page=1&size=10&keyword=&status=
权限：TEACHER（且 exam.publisher_id = 当前用户）
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| examId | path Long | 是 | 考试 ID |
| page | int | 否 | 默认 1 |
| size | int | 否 | 默认 10，最大 100 |
| keyword | string | 否 | 学生姓名/用户名模糊 |
| status | string | 否 | `SUBMITTED` / `TIMEOUT_SUBMITTED` / `IN_PROGRESS`；空为全部 |

响应：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "page": 1,
    "size": 10,
    "total": 2,
    "records": [
      {
        "recordId": 17,
        "examId": 15,
        "examTitle": "DAY2-F-R2 原生交卷最终验收考试 222727",
        "studentId": 2,
        "studentName": "李同学",
        "studentUsername": "student01",
        "status": "SUBMITTED",
        "startTime": "2026-12-10 22:27:30",
        "deadline": "2026-12-10 22:57:30",
        "submitTime": "2026-12-10 22:43:12",
        "objectiveScore": 80.00,
        "totalScore": 80.00,
        "correctCount": 4,
        "wrongCount": 1,
        "unansweredCount": 0,
        "questionCount": 5
      }
    ]
  }
}
```

错误：

- 404：考试不存在或不属于当前教师。
- 400：`status` 非法。
- 403：非 TEACHER。

### 3.2 D3-A 成绩详情

```
GET /api/exams/{examId}/records/{recordId}
权限：TEACHER（考试归属 + 记录属于该考试）
```

响应 `data`：

```json
{
  "recordId": 17,
  "examId": 15,
  "examTitle": "...",
  "studentId": 2,
  "studentName": "李同学",
  "studentUsername": "student01",
  "status": "SUBMITTED",
  "startTime": "...",
  "deadline": "...",
  "submitTime": "...",
  "objectiveScore": 80.00,
  "totalScore": 80.00,
  "correctCount": 4,
  "wrongCount": 1,
  "unansweredCount": 0,
  "questionCount": 5,
  "questions": [
    {
      "questionId": 1,
      "type": "SINGLE",
      "content": "...",
      "options": [{"key": "A", "text": "..."}],
      "studentAnswer": "A",
      "correctAnswer": "A",
      "isCorrect": true,
      "score": 20.00,
      "questionScore": 20.00,
      "sortOrder": 1,
      "analysis": "..."
    }
  ]
}
```

### 3.3 D3-B 统计

```
GET /api/exams/{examId}/statistics
权限：TEACHER（考试归属）
```

响应 `data`：

```json
{
  "examId": 15,
  "examTitle": "...",
  "paperTotalScore": 45.00,
  "recordCount": 1,
  "submittedCount": 1,
  "timeoutCount": 0,
  "inProgressCount": 0,
  "avgScore": 80.00,
  "maxScore": 80.00,
  "minScore": 80.00,
  "passRate": 1.0,
  "scoreBuckets": [
    {"label": "0-59", "min": 0, "max": 59.99, "count": 0},
    {"label": "60-69", "min": 60, "max": 69.99, "count": 0},
    {"label": "70-79", "min": 70, "max": 79.99, "count": 0},
    {"label": "80-89", "min": 80, "max": 89.99, "count": 1},
    {"label": "90-100", "min": 90, "max": 100, "count": 0}
  ]
}
```

计算口径：

- `recordCount` = 该考试全部记录数（含 `IN_PROGRESS`）。
- `submittedCount` / `timeoutCount` / `inProgressCount` 按 `status` 计数。
- 平均分、最高分、最低分、分数段、及格率**只统计已出分记录**（`SUBMITTED` + `TIMEOUT_SUBMITTED`）；`IN_PROGRESS` 不计入。
- 及格线 = `paperTotalScore * 0.6`，按百分制折算分桶；`passRate = 及格人数 / 已出分人数`。
- 空考试或全部 `IN_PROGRESS`：`avgScore/maxScore/minScore/passRate = null`，`scoreBuckets` 全 0，前端显示“暂无数据”。

### 3.4 D3-C 导出

```
GET /api/exams/{examId}/records/export?keyword=&status=
权限：TEACHER（考试归属）
响应：text/csv; charset=UTF-8，附件下载
```

- 列：序号、学生姓名、用户名、状态、开始时间、交卷时间、总分、客观题得分、答对、答错、未答、题目数。
- UTF-8 BOM（`\uFEFF`）。
- `Content-Disposition: attachment; filename*=UTF-8''<encoded>`。
- 行序与列表默认排序一致（交卷时间/记录 ID 倒序，实施时定一种并写进测试）。
- 空考试只输出表头。

### 3.5 D3-D 学生答卷详情

```
GET /api/student/exam-records/{recordId}/answers
权限：STUDENT（record.student_id = 当前用户）
```

响应 `data`：

```json
{
  "recordId": 17,
  "examId": 15,
  "examTitle": "...",
  "status": "SUBMITTED",
  "submitTime": "...",
  "totalScore": 80.00,
  "objectiveScore": 80.00,
  "correctCount": 4,
  "wrongCount": 1,
  "unansweredCount": 0,
  "questions": [
    {
      "questionId": 1,
      "type": "SINGLE",
      "content": "...",
      "options": [{"key": "A", "text": "..."}],
      "studentAnswer": "A",
      "correctAnswer": "A",
      "isCorrect": true,
      "score": 20.00,
      "questionScore": 20.00,
      "sortOrder": 1,
      "analysis": "..."
    }
  ]
}
```

- 未交卷：409，提示“考试尚未交卷，不能查看答案详情”。
- 非本人：404。
- `correctAnswer`/`analysis` 是否下发给学生，按负责人拍板；若不发，字段返回 `null`，DTO 不变。

---

## 4. 分阶段实施计划

### 阶段 D3-A1：后端成绩查询（预计 3～4h）

改动：

- 新增 `grade/controller/GradeController.java`（先只做 records 两个接口）。
- 新增 `grade/service/GradeService.java`：
  - `getOwnedExam(examId)`：`ExamService.getOwned` 当前为 `private`（`ExamService.java:252`），需在 `ExamService` 增加一个 public 包装方法委托给它，或在 `GradeService` 内按同一规则校验（`exam == null || !currentUserId.equals(exam.publisherId)` → 404“考试不存在”）。**建议加 public 包装方法，避免复制归属规则。**
  - `listRecords(examId, page, size, keyword, status)`。
  - `recordDetail(examId, recordId)`。
  - `loadStudents(records)` 批量查 `sys_user`。
  - `parseSnapshot(record)` 解析 `paperSnapshot`。
- 新增 DTO：`ExamRecordView`、`ExamRecordDetail`、`ExamRecordQuestion`。
- 测试：`src/test/java/com/easyexam/grade/service/GradeServiceTest.java`（Mockito 或 `@SpringBootTest`，按现有测试风格）。

验收：

- `GET /api/exams/15/records` 返回 exam 15 的记录。
- 教师访问不存在/他人考试 → 404。
- 学生 token → 403。
- 分页 total 与 SQL 一致。
- 编译通过、单测通过。

### 阶段 D3-A2：前端成绩页（预计 3～4h）

改动：

- `src/api/grades.js`：`listExamRecords`、`getExamRecord`。
- `src/views/GradesView.vue`：考试选择、查询栏、表格、详情对话框/抽屉。
- `src/router/index.js`：`/grades` 路由。
- `App.vue`：导航“成绩管理”。
- `ExamView.vue`：操作列“查看成绩”。

验收：

- 教师可从导航与考试页两个入口进入。
- 表格列与接口字段一致，分页可用。
- 详情弹窗逐题展示，得分合计正确。
- 浏览器刷新后仍可用（路由直达）。
- Playwright 截图存档：`docs/evidence/day3-grades.png`。

### 阶段 D3-B1：后端统计（预计 1～2h）

改动：

- `GradeController` 增加 `GET /statistics`。
- `GradeService.statistics(examId)`：基于已查记录计算。
- DTO：`ExamStatistics`、`ScoreBucket`。
- 单测：空考试、单条、多条、全 0 分、满分。

验收：

- 与 SQL 手算一致（人数、平均、最高、最低、及格率、分桶）。
- 0 条记录不抛异常。

### 阶段 D3-B2：前端图表（预计 2～3h）

改动：

- `src/api/grades.js` 增加 `getExamStatistics`。
- `GradesView.vue` 增加统计卡片 + 图表区。
- `components/ScoreDistributionChart.vue`：按需引入 `echarts/core`、`BarChart`、`PieChart`、`GridComponent`、`TooltipComponent`、`LegendComponent`、`CanvasRenderer`。
- `window.resize` 监听并 `dispose`。

验收：

- 图表用真实接口数据渲染。
- 空考试显示“暂无数据”。
- 切换考试后图表更新、无残留实例。
- 截图：`docs/evidence/day3-statistics.png`。

### 阶段 D3-C1：后端 CSV 导出（预计 1～2h）

改动：

- `GradeController` 增加 `GET /records/export`，返回 `ResponseEntity<byte[]>`。
- 注意 `/records/export` 与 `/records/{recordId}` 的映射：Spring 精确路径优先；`recordId` 声明为 `Long`，即使误匹配也会以 400 暴露，不会串接口。
- `GradeService.exportCsv(examId, keyword, status)`：复用列表查询，写 BOM、表头、行、转义。
- 文件名 RFC 5987 编码。
- 测试：行数、BOM、中文、逗号/引号转义。

验收：

- `curl` 下载文件可被 Excel 打开。
- 行数 = 列表 total。
- 空考试仅表头。

### 阶段 D3-C2：前端下载（预计 1～2h）

改动：

- `http.js` 增加 `download(url, params)`：
  - `responseType: 'blob'`；
  - 若 `Blob.type` 含 `application/json`，读文本解析错误并 reject；
  - 从 `Content-Disposition` 解析文件名；
  - `createObjectURL` + `a.click` + `revokeObjectURL`。
- `api/grades.js` 增加 `exportExamRecords`。
- `GradesView.vue` 增加“导出成绩”按钮与 loading。

验收：

- 点击导出得到正确文件。
- token 过期时提示“登录已过期”，不下载损坏文件。
- 连续点击不产生重复文件/内存泄漏。

### 阶段 D3-D1：后端学生答卷详情（预计 2～3h）

改动：

- `StudentExamController` 增加 `GET /exam-records/{recordId}/answers`。
- 新增 `student/service/StudentAnswerDetailService.java`。
- DTO：`StudentAnswerDetail`、`StudentAnswerItem`。
- 复用 `StudentExamService` 的归属/状态校验（必要时抽公共方法，不改阅卷逻辑）。

验收：

- 本人已交卷记录可查。
- 未交卷 409。
- 他人记录 404。
- 教师 token 403。
- 题目顺序与 `sortOrder` 一致，得分合计 = 总分。

### 阶段 D3-D2：小程序详情页（预计 2～3h）

改动：

- 新增 `pages/record-detail/*`。
- `app.json` 注册。
- `pages/history/history` 点击跳转。
- `pages/result/result` 增加入口。
- 新请求方法（沿用现有 `request` 封装）。

验收：

- 模拟器中从历史/成绩页进入详情。
- 逐题展示题干、选项、我的答案、正确答案、解析、得分。
- 未交卷记录入口不出现或提示不可查看。
- 截图：`docs/evidence/day3-record-detail.png`。

### 阶段 D3-E：回归、文档与交付（预计 3～4h）

- 执行 Day 2 的 30 项 HTTP 回归脚本，确认核心链路未回归。
- 执行 Day 3 新增接口回归（见第 5 节）。
- 更新 `docs/PROGRESS.md`（阶段 PASS/PARTIAL/FAIL/BLOCKED）。
- 新增/更新 `docs/API.md`（若已有则追加）。
- 新增 `docs/DAY_3_ACCEPTANCE_REPORT.md`。
- 更新 `README.md` 启动说明（如新增路由/页面）。
- Git 提交，记录提交号。

---

## 5. 测试计划

### 5.1 后端单元/集成测试

| 测试 | 内容 |
| --- | --- |
| `GradeServiceTest` | 列表分页、关键字、状态筛选、详情逐题合并、快照解析失败 |
| `GradeStatisticsTest` | 空集、单条、多条、0 分、满分、及格率、分桶边界（59.99/60/89.99/90） |
| `GradeExportTest` | BOM、表头、行数、逗号/引号/换行转义、空考试 |
| `StudentAnswerDetailTest` | 本人/他人、已交卷/未交卷、排序、得分合计 |

### 5.2 HTTP 回归脚本（新增 `scripts/verify-day3.ps1`）

1. 教师登录拿 token。
2. `GET /api/exams/{id}/records` → 200，字段完整。
3. `GET /api/exams/{id}/records/{recordId}` → 200，逐题数 = `questionCount`。
4. `GET /api/exams/{id}/statistics` → 200，`recordCount` 与列表 total 一致。
5. `GET /api/exams/{id}/records/export` → 200，`Content-Type: text/csv`，BOM 存在。
6. 学生 token 调 2～5 → 403。
7. 不存在 examId → 404。
8. 学生本人 `GET /api/student/exam-records/{recordId}/answers` → 200。
9. 学生他人 recordId → 404。
10. 未交卷记录 → 409。
11. 教师 token 调学生详情 → 403。
12. 重复导出两次，文件行数一致。

### 5.3 越权专项

- 需要一个“第二教师”账号验证教师间隔离。方案：
  - 测试脚本用 SQL 临时插入 `teacher02`（BCrypt 复用 teacher01 密码哈希），登录后访问 teacher01 的考试，断言 404；
  - 测试结束删除该账号（物理删除仅限测试账号，需在脚本中明确并记录）。
- 或者：单元测试直接 mock `SecurityUtils.currentUserId()` 返回不同 ID。优先单元测试，HTTP 层作为补充。

### 5.4 前端/小程序验证

- Playwright：成绩页加载、分页、详情弹窗、图表渲染、导出按钮。
- 微信开发者工具：历史 → 详情 → 返回；未交卷不可查看。
- 截图存档到 `docs/evidence/`。

### 5.5 回归

- 重跑 `scripts/verify-day2f-r2.ps1`（30 项），结果写入 Day 3 验收报告。
- 重跑 `StudentExamTimeoutTest`（6 项）。
- 手工走一遍：教师发布 → 学生考试 → 交卷 → 教师看成绩 → 学生看详情。

---

## 6. Git 与进度管理

### 6.1 提交计划

| 提交 | 内容 |
| --- | --- |
| `Day 3-A: 教师成绩查询接口与成绩页` | 后端接口、DTO、单测、前端页面、路由、导航 |
| `Day 3-B: 考试成绩统计与ECharts图表` | 统计接口、图表组件、截图 |
| `Day 3-C: 成绩CSV导出与下载封装` | 导出接口、下载封装、测试 |
| `Day 3-D: 学生历史答题详情` | 学生接口、小程序页面 |
| `Day 3: 回归、文档与验收` | PROGRESS、验收报告、回归结果 |

- 每个提交前：`git status` 确认只含本阶段文件；不提交 `scripts/.env.local`、日志、临时截图。
- 不使用 `git reset --hard`、不强推。

### 6.2 进度记录

`docs/PROGRESS.md` 每阶段追加：

```
### D3-A 教师成绩管理
- 状态：PASS / PARTIAL / FAIL / BLOCKED
- 已完成：...
- 测试：命令 + 结果
- 遗留：...
```

---

## 7. 风险与回滚

| 风险 | 影响 | 应对 | 回滚 |
| --- | --- | --- | --- |
| 教师越权 | 数据泄露 | 统一 `getOwnedExam` + 记录归属校验 + 越权测试 | 回滚该接口提交 |
| 学生答案泄露 | 考试公平性 | 仅本人、仅交卷后；DTO 分离 | 回滚 D3-D |
| 统计口径不一致 | 数据可信度 | 统计与列表共用查询方法；单测对拍 SQL | 回滚 D3-B |
| 导出行数不一致 | 教师投诉 | 复用同一查询；测试断言行数 | 回滚 D3-C |
| 下载封装破坏现有请求 | 全站请求异常 | 新增独立 `download()`，不改现有拦截器主路径 | 回滚 `http.js` 改动 |
| POI 联网失败 | 导出延期 | 首版 CSV，不引入 POI | 无需回滚 |
| 快照解析异常 | 详情 500 | 捕获 `JsonProcessingException` → `BusinessException(500/409)` + 日志 | 回滚详情接口 |
| 小程序页面注册遗漏 | 白屏 | `app.json` 注册 + 模拟器验证 | 回滚页面 |

---

## 8. 验收标准（Day 3 整体）

1. 教师端新增“成绩管理”，可按考试查看成绩列表、详情、统计图表、导出 CSV。
2. 学生端可从历史记录查看本人已交卷答卷的逐题详情。
3. 所有新增接口有权限校验，越权测试全部通过。
4. 学生接口不泄露他人数据；未交卷不泄露答案。
5. 成绩继续由后端 `exam_record` 产生，前端只读，不接受客户端提交成绩。
6. Day 2 核心链路回归通过（30 项 + 超时单测）。
7. 数据库无结构变更；无新增表。
8. 文档齐全：PROGRESS、API 说明、Day 3 验收报告、证据截图。
9. 三个端可启动，演示流程可完整走通。

---

## 9. 待负责人拍板事项（开工前必须确认）

1. **成绩维度**：确认不做班级维度，仅按“考试”查看（现状无班级数据）。
2. **D3-D 答案展示**：学生交卷后是否展示标准答案与解析？
   - 选项 A：展示（教学价值高）；
   - 选项 B：只展示对错与得分，不展示答案；
   - 选项 C：可配置（增加字段/开关，工作量+）。
3. **导出格式**：CSV（零依赖，推荐）还是必须 `.xlsx`（需联网新增 POI，存在失败风险）？
4. **统计入口**：仅在成绩页内展示，还是同时改造首页 `DashboardView` 为数据看板？
5. **导出内容**：仅汇总行（推荐），还是包含逐题明细？
6. **是否需要第二教师账号**用于越权测试（可临时创建，测试后删除）。

> 未确认前不进入 D3-A。

---

## 10. 工作量估算

| 阶段 | 估算 |
| --- | --- |
| D3-A1 后端成绩查询 | 3～4h |
| D3-A2 前端成绩页 | 3～4h |
| D3-B1 后端统计 | 1～2h |
| D3-B2 前端图表 | 2～3h |
| D3-C1 后端 CSV | 1～2h |
| D3-C2 前端下载 | 1～2h |
| D3-D1 后端学生详情 | 2～3h |
| D3-D2 小程序详情页 | 2～3h |
| D3-E 回归、文档、验收 | 3～4h |
| **合计** | **18～27h** |

按串行执行、每日有效开发 8～10h 估算，可在 Day 3 内完成 P0（D3-A）与大部分 P1；若时间紧张，优先保证 D3-A + D3-B，D3-C/D 顺延但不影响考试核心闭环。
