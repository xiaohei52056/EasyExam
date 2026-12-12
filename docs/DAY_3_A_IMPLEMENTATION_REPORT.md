# Day 3-A 教师成绩管理实现报告

- 项目：考易通 EasyExam（`D:\vibe coding\EasyExam`）
- 阶段：Day 3-A（教师成绩管理）
- 前置基线：`462c109`（Day 3-0 审计文档提交）
- 本阶段代码提交：`914cba5`（`Day 3-A: 教师成绩管理接口、成绩页与安全回归`）
- 状态：**PASS**
- 范围约束：仅实现 D3-A；未开发 ECharts 统计、CSV 导出、学生历史答题详情；未修改数据库结构；未修改自动阅卷规则。

---

## 1. 交付摘要

| 交付项 | 结果 |
| --- | --- |
| 教师按考试查询成绩列表 | 已实现（分页 + 姓名/分数/状态筛选 + 成绩/时间排序） |
| 教师查看单份答卷详情 | 已实现（逐题、学生答案、标准答案、解析、得分） |
| 教师考试归属校验 | 已实现（`exam.publisher_id` = 当前登录教师，否则 404） |
| 未交卷 / 超时 / 正常交卷 | 已分别处理，未交卷不显示为正常成绩 |
| 独立 DTO | 列表 / 详情 / 统计 DTO 分离，未返回 Entity |
| 前端成绩管理页 | 已实现，含加载、空、错误状态 |
| HTTP 安全与功能测试 | 46 / 46 PASS |
| Day 2 核心回归 | 30 / 30 PASS |
| 后端单元测试 | 27 / 27 PASS |
| 数据库一致性 | 3 项校验异常均为 0 |
| 真实截图 | 5 张（列表、详情、入口、空状态、错误状态） |

---

## 2. 实现范围

### 2.1 已实现

1. `GET /api/exams/{examId}/records`：教师成绩列表。
2. `GET /api/exams/{examId}/records/{recordId}`：教师成绩详情。
3. 教师只能访问自己发布的考试（服务端校验，不接受前端传入 publisherId）。
4. 前端 `/grades` 页面、顶部导航“成绩管理”、考试管理页“成绩”入口。
5. 安全测试、回归测试、运行截图与 4 份阶段文档。

### 2.2 明确未做

- D3-B：ECharts 统计接口与图表（仅预留 `ExamStatistics` / `ScoreBucket` DTO，无接口）。
- D3-C：CSV 导出（未实现）。
- D3-D：学生历史答题详情（未实现）。
- 未新增数据库表、字段、索引或迁移脚本。
- 未修改 `StudentExamService.gradeAndSubmit`、`StudentAnswerGrader`、`ExamService.publish` 等已验收逻辑。
- 未安装任何新依赖（前端 ECharts 仍未启用）。

---

## 3. 文件变更清单

### 3.1 后端新增（7 个文件，481 行）

| 文件 | 行数 | 职责 |
| --- | ---: | --- |
| `easyexam-server/src/main/java/com/easyexam/grade/controller/GradeController.java` | 48 | `/api/exams/{examId}/records` 列表与详情 |
| `easyexam-server/src/main/java/com/easyexam/grade/service/GradeService.java` | 311 | 归属校验、查询、排序、快照解析、DTO 映射 |
| `.../grade/dto/ExamRecordView.java` | 27 | 成绩列表 DTO |
| `.../grade/dto/ExamRecordDetail.java` | 31 | 成绩详情 DTO |
| `.../grade/dto/ExamRecordQuestion.java` | 26 | 逐题明细 DTO |
| `.../grade/dto/ExamStatistics.java` | 24 | 统计 DTO（D3-B 预留，未使用） |
| `.../grade/dto/ScoreBucket.java` | 14 | 分数段 DTO（D3-B 预留） |

### 3.2 前端新增/修改

| 文件 | 变更 | 说明 |
| --- | --- | --- |
| `easyexam-web/src/api/grades.js` | 新增（9 行） | `listExamRecords`、`getExamRecord` |
| `easyexam-web/src/views/GradesView.vue` | 新增（456 行） | 成绩管理页 + 详情弹窗 |
| `easyexam-web/src/router/index.js` | +7 行 | 新增 `/grades` 路由 |
| `easyexam-web/src/App.vue` | +1 行 | 顶部导航“成绩管理” |
| `easyexam-web/src/views/ExamView.vue` | +13 / -5 行 | 操作列“成绩”入口；调整列宽避免遮挡 |

### 3.3 脚本与证据

| 文件 | 说明 |
| --- | --- |
| `scripts/verify-day3a.ps1` | 46 项 HTTP 验收脚本（自动创建考试/答卷、越权、参数校验） |
| `scripts/capture-day3a.js` | Chrome CDP 真实渲染截图（无新增 npm 依赖） |
| `docs/evidence/day3a-http.json` | 46 项测试结果与 fixtures |
| `docs/evidence/day3a-ui.json` | 页面渲染断言结果 |
| `docs/evidence/day3a-grades.png` | 成绩列表截图 |
| `docs/evidence/day3a-grade-detail.png` | 成绩详情截图 |
| `docs/evidence/day3a-exams-entry.png` | 考试管理页“成绩”入口截图 |
| `docs/evidence/day3a-grades-empty.png` | 空状态截图 |
| `docs/evidence/day3a-grades-error.png` | 错误状态截图 |
| `docs/evidence/day3a-day2-regression.json` | Day 2 回归复测结果（30/30） |

### 3.4 未修改（重要）

- `database/**`：零改动。
- `easyexam-server/src/main/java/com/easyexam/student/service/StudentExamService.java`：零改动。
- `easyexam-server/src/main/java/com/easyexam/exam/service/ExamService.java`：零改动。
- `easyexam-server/src/main/java/com/easyexam/config/SecurityConfig.java`：零改动（新接口复用 `/api/exams/**` 的 TEACHER 规则）。
- `easyexam-web/package.json`：零改动。

---

## 4. 后端实现说明

### 4.1 路由与权限

```java
@RestController
@RequestMapping("/api/exams/{examId}")
public class GradeController {
    @GetMapping("/records") ...
    @GetMapping("/records/{recordId}") ...
}
```

- 路径位于现有 `/api/exams/**` 下，`SecurityConfig` 第 62-63 行的 `hasRole("TEACHER")` 自动生效。
- 未新增安全配置，未使用 `publisher_id` 请求参数。
- 当前教师 ID 一律来自 `SecurityUtils.currentUserId()`。

### 4.2 归属校验

`GradeService.requireOwnedExam(examId)`：

```java
Exam exam = examMapper.selectById(examId);
if (exam == null || !SecurityUtils.currentUserId().equals(exam.getPublisherId())) {
    throw new BusinessException(404, "考试不存在");
}
```

- 与 `ExamService.getOwned`（`ExamService.java:252-259`）同规则、同错误码，避免暴露“考试是否存在”。
- 详情再校验 `record.examId == examId`，防止用其他考试的 `recordId` 拼接访问。

### 4.3 列表查询

- 查询主体：`exam_record`（MyBatis-Plus 自动附加 `deleted=0`）。
- 条件：
  - `exam_id = {examId}`
  - `status`（`IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED`，空或 `ALL` 不过滤）
  - `keyword`：先查 `sys_user`（`role=STUDENT`，`real_name LIKE` 或 `username LIKE`），再用学生 ID 过滤；无匹配直接返回空页
  - `minScore` / `maxScore`：`total_score` 区间
- 排序：`score` / `startTime` / `submitTime`，`asc|desc`，默认 `submitTime desc`，同分按 `id desc`。
- 分页：`page>=1`，`1<=size<=100`。
- 学生姓名批量查询（`selectBatchIds`），避免 N+1。
- 列表 DTO 只含汇总字段，不含题目、标准答案、解析。

### 4.4 详情查询

- 先做考试归属校验，再取 `exam_record`。
- 逐题内容来自 `exam_record.paper_snapshot`（开考时冻结），不读可能已被修改的 `question` 表。
- `answer_record` 按 `exam_record_id` 一次性查出，按 `questionId` 合并。
- 逐题按 `sortOrder` 升序、`questionId` 升序排列。
- 状态处理：
  - `SUBMITTED` / `TIMEOUT_SUBMITTED`：返回 `isCorrect`、`score`。
  - `IN_PROGRESS`：`isCorrect=null`、`score=null`，避免把默认 0 分误报为真实成绩。
- `paperTotalScore` 由快照分值求和，避免试卷后续被修改导致口径变化。

### 4.5 DTO 隔离

| DTO | 用途 | 是否含标准答案 |
| --- | --- | --- |
| `ExamRecordView` | 列表行 | 否 |
| `ExamRecordDetail` | 教师单份答卷 | 是（教师是考试所有者） |
| `ExamRecordQuestion` | 教师逐题明细 | 是 |
| `ExamStatistics` / `ScoreBucket` | D3-B 预留 | 否 |

- 未直接返回 `ExamRecord` / `AnswerRecord` 实体，避免泄露 `paperSnapshot` 原始 JSON 与内部字段。

---

## 5. 前端实现说明

### 5.1 入口

- 顶部导航新增“成绩管理”，路由 `/grades`。
- 考试管理页每行新增“成绩”按钮，跳转 `/grades?examId={id}`。
- 成绩页顶部可切换当前教师发布的考试（调用现有 `/api/exams`）。

### 5.2 页面能力

- 查询：考试、学生姓名/用户名、交卷状态、最低分/最高分。
- 排序：交卷时间 / 成绩 / 开始时间，升序/降序。
- 列表：学生姓名+用户名、状态标签、开始/交卷时间、总分、答对/答错/未答、题数。
- 未交卷行总分显示“—”，不显示 0。
- 详情弹窗：考试/学生/状态/时间/得分/对错统计 + 逐题表格；展开行显示选项与解析。
- 状态处理：`v-loading` 加载、`el-empty` 空状态、`el-alert` 错误状态。
- 错误文案统一：网络类错误转为“成绩加载失败，请稍后重试”，不直接显示 `Network Error`。

### 5.3 样式

- 复用 `styles.css` 的 `page-heading`、`page-card`、`toolbar`、`pagination-row`。
- 成绩页工具栏拆为“筛选行 + 排序行”，避免 1180px 容器下拥挤换行。
- 考试管理页操作列由 190px 调整为 260px，并取消 `fixed="right"`，避免遮挡状态列。

---

## 6. 数据库与真实数据证据

### 6.1 结构

- 本阶段**未执行任何 DDL**。
- 使用表：`exam`、`exam_record`、`answer_record`、`sys_user`。
- 依赖约束：`uk_exam_record_student (exam_id, student_id)`、`uk_answer_record (exam_record_id, question_id)`。

### 6.2 本阶段真实数据

| record_id | exam_id | student_id | status | total_score | correct | wrong | unanswered | question_count |
| ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 22 | 22 | 2（李同学） | SUBMITTED | 100.00 | 5 | 0 | 0 | 5 |
| 23 | 22 | 3（王同学） | SUBMITTED | 80.00 | 4 | 1 | 0 | 5 |
| 24 | 23 | 3（王同学） | IN_PROGRESS | 0.00 | 0 | 0 | 5 | 5 |
| 25 | 24 | 2（李同学） | SUBMITTED | 45.00 | 4 | 0 | 0 | 4 |

> 22/23 为 Day 3-A 自动验收创建；24 为“未交卷”场景；25 为 Day 2 回归脚本复测创建。

### 6.3 一致性校验（全库）

| 校验 | 异常数 |
| --- | ---: |
| `question_count = COUNT(answer_record)` | 0 |
| `total_score = SUM(answer_record.score)` | 0 |
| `correct_count = COUNT(is_correct=1)` | 0 |

查询方式：`D:\mysql-8.0.39\bin\mysql.exe`，账号来自 `scripts/.env.local`（未在文档中记录密码）。

---

## 7. 构建与测试

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 后端编译 | `mvn -q -DskipTests compile` | 通过 |
| 后端单测 | `mvn -q test` | 27 / 27 通过 |
| 前端构建 | `npm run build` | 通过（Vite 8.4.2） |
| Day 3-A HTTP | `scripts/verify-day3a.ps1` | 46 / 46 通过 |
| Day 2 回归 | `scripts/verify-day2f-r2.ps1` | 30 / 30 通过 |
| 页面渲染 | `scripts/capture-day3a.js` | 11 项断言全部 true |

前端构建告警：主 chunk 约 1.15 MB（Element Plus 全量引入的历史现状），本阶段未新增依赖，未扩大该问题。

---

## 8. Git

- 代码与证据提交：`914cba5`
- 提交内容：22 个文件，+2002 / -5
- 提交后工作区：仅剩本阶段文档待提交（见收尾提交）
- 未提交 `scripts/.env.local`、`logs/`、`dist/`、临时 Chrome profile。

---

## 9. 已知限制与风险

1. **未交卷记录的过期结算**：教师查看 `IN_PROGRESS` 记录不会触发学生侧超时结算；该记录仍显示“进行中”，直到学生下次访问或交卷。这是 Day 2 既有行为，本阶段未修改核心流程。
2. **教师可看进行中答卷的标准答案**：教师是考试所有者，详情接口返回 `correctAnswer`/`analysis`；学生端接口仍完全隔离。
3. **关键字筛选仅覆盖学生姓名/用户名**，不支持按考试标题搜索（考试已选定）。
4. **成绩排序按 `total_score`**，未按百分比折算；不同总分试卷之间不可横向比较（符合当前“按考试查看”口径）。
5. **测试数据留存**：exam 22/23/24、record 22-25 留在本地演示库，已在报告中标注，未删除。
6. **未做分页总数缓存**：每次查询实时 `COUNT`，当前数据量无性能问题。

---

## 10. 结论

Day 3-A 的 P0 目标全部完成：

- 教师可按考试查看成绩、筛选、排序、分页、查看逐题详情；
- 教师只能访问自己发布的考试；
- 未交卷、超时交卷、正常交卷状态与成绩展示正确；
- 成绩仍由既有后端阅卷结果提供，未重复实现阅卷；
- 数据库结构零变更，核心考试流程零修改；
- 46 项 HTTP、30 项回归、27 项单测、11 项页面断言全部通过。

本阶段为 **PASS**，停止在此，等待负责人验收后再进入 D3-B。
