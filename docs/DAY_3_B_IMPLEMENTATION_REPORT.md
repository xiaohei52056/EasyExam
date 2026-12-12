# Day 3-B 教师成绩统计实现报告

- 项目：考易通 EasyExam（`D:\vibe coding\EasyExam`）
- 阶段：Day 3-B（教师成绩页面 ECharts 统计）
- 承接基线：Day 3-A 代码 `914cba5`，Day 3-A 文档 `0735389`，Day 3-0 审计 `462c109`
- 本阶段代码/证据提交：`057def6`（20 个文件，+2603 / -14）
- 状态：**PASS（核心功能与验收全部通过；1 项既有时间精度风险见第 8 节）**
- 范围：只开发成绩统计；未开发 CSV 导出、学生历史答题详情，未改造教师首页，未增加班级维度。

---

## 1. 交付摘要

| 交付项 | 结果 |
| --- | --- |
| 教师统计接口 | 已实现 `GET /api/exams/{examId}/statistics` |
| 成绩概览 | 参考/已交卷/未交卷/平均/最高/最低/及格率/优秀率，全部真实聚合 |
| 成绩分布 | 按实际试卷总分折算百分比，5 个区间柱状图 |
| 题目正确率 | 按快照顺序输出题号、题型、答题人数、正确人数、正确率柱状图 |
| 权限 | JWT 教师身份 + `publisher_id` 归属校验；学生 403、未登录 401、他人考试 404 |
| 答案隔离 | 不返回标准答案、解析、题干、学生答案、快照原文 |
| 无数据 | 分母为 0 时返回 `null`，无 `NaN` / `Infinity`，不伪造 0% |
| 前端 | 成绩页新增统计区，真实接口、loading、空、错误、重试、考试切换刷新 |
| 图表生命周期 | 单实例 `setOption` 更新、`ResizeObserver` 响应式、卸载 dispose、无重复 canvas |
| 单元测试 | 32 / 32 PASS（新增统计测试 5 项，覆盖 200 分制、边界、空数据、多选、空成绩） |
| 统计 HTTP 验收 | 57 / 57 PASS |
| Day 3-A 回归 | 46 / 46 PASS |
| Day 2 回归 | 复跑 30 / 30 PASS（首次 29/30，原因见第 8 节） |
| 真实截图 | 4 张（正常、进行中、空考试、统计接口错误） |

---

## 2. 实现范围

### 2.1 已实现

1. 新增统计服务与纯计算器，复用 `exam` 快照、`exam_record` 阅卷结果、`answer_record` 逐题结果。
2. 新增 `ExamStatistics`、`QuestionStatistics` DTO，保留 `ScoreBucket`。
3. 新增统计接口，挂载在既有 `/api/exams/**` TEACHER 权限下。
4. 前端新增 `GradeStatisticsPanel.vue`，在成绩管理页顶部展示概览与两张图。
5. 考试切换时统计与成绩列表同步刷新；统计失败不影响成绩列表使用。
6. 统计、安全、回归、截图证据与 4 份文档。

### 2.2 明确未做

- 未实现 D3-C CSV 导出。
- 未实现 D3-D 学生历史答题详情。
- 未改造教师工作台首页。
- 未增加班级/院系维度。
- 未修改自动阅卷、学生考试核心流程、数据库表结构。
- 未安装任何新依赖（ECharts 6.1.0 为既有依赖）。

---

## 3. 文件变更清单

### 3.1 后端新增

| 文件 | 行数 | 职责 |
| --- | ---: | --- |
| `easyexam-server/src/main/java/com/easyexam/grade/service/GradeStatisticsCalculator.java` | 215 | 纯统计计算：概览、分布、题目正确率 |
| `.../grade/dto/QuestionStatistics.java` | 16 | 单题统计 DTO |

### 3.2 后端修改

| 文件 | 变更 | 说明 |
| --- | --- | --- |
| `.../grade/dto/ExamStatistics.java` | 改 | 增加未交卷、及格线、优秀线、题目统计；比率/分数统一字段语义 |
| `.../grade/service/GradeService.java` | +30 行 | 新增 `statistics(examId)`，3 次批量查询，无 N+1 |
| `.../grade/controller/GradeController.java` | +6 行 | 新增 `GET /statistics` |

### 3.3 前端新增/修改

| 文件 | 变更 | 说明 |
| --- | --- | --- |
| `easyexam-web/src/components/GradeStatisticsPanel.vue` | 新增 465 行 | 概览卡片 + ECharts 分布图/题目正确率图 |
| `easyexam-web/src/api/grades.js` | +4 行 | `getExamStatistics` |
| `easyexam-web/src/views/GradesView.vue` | +71 / -14 行 | 新增统计卡片；考试选择移到统计区顶部 |

### 3.4 测试脚本与证据

| 文件 | 说明 |
| --- | --- |
| `easyexam-server/src/test/java/com/easyexam/grade/service/GradeStatisticsCalculatorTest.java` | 5 个统计单测 |
| `scripts/verify-day3b.ps1` | 57 项 HTTP 验收（含数据库核对） |
| `scripts/capture-day3b.js` | Chrome CDP 截图 + 响应式/图表复用断言 |
| `docs/evidence/day3b-http.json` | 57 项结果与夹具 |
| `docs/evidence/day3b-ui.json` | 28 项页面/图表断言 |
| `docs/evidence/day3b-statistics.png` | 正常统计页截图 |
| `docs/evidence/day3b-statistics-inprogress.png` | 进行中考试空统计截图 |
| `docs/evidence/day3b-statistics-empty.png` | 空考试统计截图 |
| `docs/evidence/day3b-statistics-error.png` | 统计接口失败、列表仍可用截图 |
| `docs/evidence/day3b-day3a-regression.json` | Day 3-A 46/46 |
| `docs/evidence/day3b-day2-regression.json` | Day 2 复跑 30/30 |
| `docs/evidence/day3b-day2-regression-run1.json` | Day 2 首次 29/30（保留原始失败证据） |

### 3.5 未修改

- `database/**`：零改动。
- `StudentExamService.java`、`StudentAnswerGrader.java`：零改动。
- `ExamService.java`、`SecurityConfig.java`：零改动。
- `easyexam-web/package.json`：零改动。

---

## 4. 后端实现说明

### 4.1 接口与权限

```java
@GetMapping("/statistics")
public ApiResponse<ExamStatistics> statistics(@PathVariable Long examId) {
    return ApiResponse.ok(gradeService.statistics(examId));
}
```

- 复用 `/api/exams/**` 的 `hasRole("TEACHER")`。
- `GradeService.statistics` 首先调用既有 `requireOwnedExam`，规则与 D3-A 列表/详情一致：
  `exam.publisherId == SecurityUtils.currentUserId()`，否则 404“考试不存在”。
- 不接受前端 `publisherId`，不从请求体读取角色。

### 4.2 查询策略（避免 N+1）

`GradeService.statistics` 只执行 3 类查询：

1. `examMapper.selectById(examId)`：考试与发布快照。
2. `examRecordMapper.selectList(eq examId)`：全部记录（含进行中）。
3. `answerRecordMapper.selectList(in recordIds)`：一次取回该场考试全部答题记录。

随后全部计算在内存完成：

- 不逐学生查询成绩；
- 不逐题查询答题记录；
- 不访问当前题库（题目顺序与分值来自快照）；
- 不重新阅卷。

数据量为 0 时跳过第 3 步，返回合法空统计。

### 4.3 快照选择

- 优先使用 `exam.paperSnapshot`（发布时冻结）。
- 若考试快照为空，回退到该场第一条考试记录的 `paperSnapshot`。
- 题目按 `sortOrder` 升序、`questionId` 升序排列，题号 `questionNo` 从 1 开始。

### 4.4 计算器

`GradeStatisticsCalculator` 是无数据库依赖的 `@Component`，输入：

- `examId`、`examTitle`
- `List<PaperSnapshotItem>` 快照
- `List<ExamRecord>` 全部记录
- `List<AnswerRecord>` 全部逐题记录

输出统一 `ExamStatistics`。该拆分使统计口径可以在不启动 Spring/MySQL 的情况下单测。

### 4.5 统计公式

| 指标 | 口径 |
| --- | --- |
| 参考人数 `recordCount` | 该考试全部 `exam_record` 数量（含进行中） |
| 已交卷 `submittedCount` | `status ∈ {SUBMITTED, TIMEOUT_SUBMITTED}` |
| 未交卷 `unsubmittedCount` | `recordCount - submittedCount` |
| 超时交卷 `timeoutCount` | `status = TIMEOUT_SUBMITTED` |
| 有效成绩 | 已交卷且 `total_score IS NOT NULL` |
| 平均分 | `SUM(valid.total_score) / COUNT(valid)`，保留 2 位，HALF_UP |
| 最高/最低分 | 有效成绩的最大/最小值，保留 2 位 |
| 试卷总分 | 快照中所有题目分值求和，不假定 100 |
| 及格线 | `paperTotalScore × 0.60` |
| 优秀线 | `paperTotalScore × 0.85` |
| 及格率 | `COUNT(score×100 ≥ paperTotal×60) / COUNT(valid) × 100` |
| 优秀率 | `COUNT(score×100 ≥ paperTotal×85) / COUNT(valid) × 100` |
| 分母为 0 | 平均/最高/最低/及格率/优秀率返回 `null` |

### 4.6 成绩分布

固定 5 个区间，按百分比而非固定分数：

| 标签 | 实际边界 |
| --- | --- |
| `0-59%` | `score×100 < paperTotal×60` |
| `60-69%` | `60 ≤ percent < 70` |
| `70-79%` | `70 ≤ percent < 80` |
| `80-89%` | `80 ≤ percent < 90` |
| `90-100%` | `percent ≥ 90` |

- 使用整数乘法比较，避免百分比除法精度误差。
- 只统计有效成绩。
- 59.99% 落 `0-59%`，60.00% 落 `60-69%`，89.99% 落 `80-89%`，90.00% 落 `90-100%`。

### 4.7 题目正确率

- 只遍历 `SUBMITTED` / `TIMEOUT_SUBMITTED` 记录的答题数据。
- `answeredCount`：该题学生答案非空白的已交卷记录数。
- `correctCount`：其中 `is_correct = 1` 的数量。
- `correctRate = correctCount / answeredCount × 100`，分母 0 返回 `null`。
- **未作答不进分母**，因此不会把空白答案算作答错。
- 多选题不重新判分，直接使用阅卷写入的 `is_correct`，与现有“选项集合完全一致才得分”规则一致。
- 返回字段只有题号、题型、人数、正确率，不含题干、选项、标准答案、解析、学生答案。

---

## 5. 前端实现说明

### 5.1 页面结构

成绩管理页顺序：

1. 页面标题。
2. **考试统计卡片**：考试选择 + 8 个概览卡片 + 成绩分布 + 题目正确率。
3. **成绩列表卡片**：姓名/状态/分数筛选、排序、分页、详情。

原考试选择从列表工具栏移到统计卡片顶部，切换考试时统计和列表同步刷新，避免两个选择器状态不一致。

### 5.2 概览卡片

8 张卡片：参考人数、已交卷、未交卷、平均分、最高分、最低分、及格率、优秀率。

- 人数为真实 0 时显示 `0 人`。
- 无有效成绩时平均/最高/最低/及格率/优秀率显示 `—`，副标题“暂无有效成绩”。
- 及格/优秀卡片显示实际分数线，例如“≥ 60 分（总分 60%）”。
- 平均分副标题显示实际试卷满分。

### 5.3 ECharts

- 使用既有 `echarts@6.1.0`，按需引入 `BarChart`、`GridComponent`、`LegendComponent`、`TooltipComponent`、`CanvasRenderer`。
- 未安装任何新依赖。
- 成绩分布：单柱系列、人数 Y 轴、图例、tooltip、柱顶数值。
- 题目正确率：Y 轴 0–100%、柱顶百分比、tooltip 展示题号/题型/答题人数/正确人数/正确率。
- 未作答题目柱值为 0，柱顶显示“暂无”，tooltip 显示“暂无作答”；不使用 NaN。
- 无有效成绩时用 `el-empty` 替代图表，不渲染空坐标系。

### 5.4 生命周期与响应式

- 每个图表只创建一个 ECharts 实例；统计更新用 `setOption(option, true)`。
- 考试切换或重试时先 `dispose()` 旧实例，防止挂在已卸载 DOM 上。
- `ResizeObserver` 监听统计面板宽度，变化时 `resize()`。
- `onBeforeUnmount` 断开 observer、递增请求序号、dispose 两个实例。
- 请求序号防止快速切换考试时旧响应覆盖新数据。

### 5.5 状态

| 状态 | 实现 |
| --- | --- |
| loading | 统计面板 `v-loading` |
| 空考试 | 概览 0 人、比率 `—`、两个图表空状态 |
| 接口错误 | 红色 alert + “重试”按钮；成绩列表不受影响 |
| 无考试 | “请选择考试查看统计” |
| 切换考试 | 清空旧统计、重新请求、重新渲染 |

---

## 6. 真实数据

本阶段 HTTP 验收创建：

| 考试 | id | 记录 | 内容 |
| --- | ---: | --- | --- |
| `DAY3-B 统计验收考试A 155315` | 25 | 26、27 | student01 100 分；student02 60 分（多选错、第 5 题未答） |
| `DAY3-B 统计验收考试B 155315` | 26 | 28 | student02 进行中，未交卷 |
| `DAY3-B 统计验收考试C 155315` | 27 | 无 | 空考试，试卷 5 题 100 分 |

考试 A 真实统计：

- 参考 2、已交卷 2、未交卷 0、平均 80、最高 100、最低 60。
- 及格线 60（60 分恰好及格）、优秀线 85。
- 及格率 100%、优秀率 50%。
- 分布：`60-69% = 1`、`90-100% = 1`，其余 0。
- 题目：第 1/2/4 题 2/2；第 3 题多选 2 人作答 1 人正确（50%）；第 5 题仅 1 人作答且正确（100%，未答不计分母）。

---

## 7. 构建与测试

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 后端编译 | `mvn -q -DskipTests compile` | PASS |
| 后端单测 | `mvn -q test` | 32 / 32 PASS |
| 前端生产构建 | `npm run build` | PASS（Vite 8.4.2，4.14 s） |
| 统计 HTTP | `scripts/verify-day3b.ps1` | 57 / 57 PASS |
| UI 渲染 | `scripts/capture-day3b.js` | 28 项断言全部 true |
| Day 3-A | `scripts/verify-day3a.ps1` | 46 / 46 PASS |
| Day 2 | `scripts/verify-day2f-r2.ps1` | 复跑 30 / 30 PASS |

前端产物：`index-B4myFJuO.js` 1,663.63 kB（gzip 543.23 kB）。ECharts 引入使 bundle 从约 1.15 MB 增至 1.66 MB，仅有既有 chunk 体积警告，无构建错误。

---

## 8. 已知问题与风险

1. **既有时间精度问题（非本阶段引入）**：Day 2 回归首次为 29/30，失败项“重复交卷幂等（成绩与交卷时间不变）”。实测 record 32：
   - 首次交卷响应 `submitTime=15:55:52`；
   - 数据库 `submit_time=15:55:53`，`updated_at=15:55:52`；
   - 原因是 MySQL `DATETIME`（秒精度）对应用层小数秒四舍五入；
   - 分数仍为 45，未重复阅卷；复跑 30/30。
   - 本阶段按要求未修改学生考试核心流程，故只记录风险，不修时间精度。
2. **进行中记录不主动结算**：教师查看统计不会触发学生超时交卷；超时记录要等学生下次访问或交卷后才进入已交卷口径。与 Day 2 行为一致。
3. **统计为实时聚合**：每次查看重新查询，当前数据量无性能问题；未做缓存。
4. **题目正确率分母是答题人数**：未答不计分母，因此“正确率”不表示“全体交卷学生正确率”；页面副标题已明确“未答不计入答题人数”。
5. **前端 bundle 增大**：ECharts 引入导致主包约 1.66 MB；后续可按路由懒加载优化，本阶段未扩大范围。
6. **测试数据留存**：exam 25/26/27、record 26/27/28 留在本地演示库，供统计演示；未删除。

---

## 9. 结论

Day 3-B 要求的三块能力全部落地并有真实数据和截图：

- 成绩概览严格按“参考/已交卷/未交卷/有效成绩”口径计算；
- 成绩分布按实际试卷总分折百分比；
- 题目正确率按快照顺序、未答不计分母、多选沿用既有阅卷结果；
- 统计接口权限、答案隔离、空数据、边界值均通过测试；
- 未修改数据库、自动阅卷和学生考试核心流程。

状态 **PASS**，停止在 Day 3-B，等待负责人验收；未进入 D3-C / D3-D。
