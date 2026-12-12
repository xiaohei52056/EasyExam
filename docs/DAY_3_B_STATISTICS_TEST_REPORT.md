# Day 3-B 统计测试报告

- 阶段：Day 3-B
- 代码提交：`057def6`
- 测试时间：2026-12-12 15:53 ～ 16:00（UTC+8）
- 后端：Spring Boot 3.5.16 / `http://127.0.0.1:8080`
- 前端：Vite 8.4.2 / `http://127.0.0.1:5173`
- 数据库：MySQL 8.0.39 / `easyexam`
- 结论：**PASS**
  - 统计 HTTP：57 / 57 PASS
  - 统计单元测试：5 / 5 PASS（全量 32 / 32）
  - UI/图表断言：28 / 28 PASS
  - Day 3-A 回归：46 / 46 PASS
  - Day 2 回归：复跑 30 / 30 PASS
  - 数据库核对：6 / 6 PASS
  - 已知既有风险：Day 2 首次 29/30，`submitTime` 秒级四舍五入，见第 7 节

---

## 1. 测试范围

| 类别 | 内容 |
| --- | --- |
| 统计口径 | 参考/已交卷/未交卷、平均/最高/最低、及格率/优秀率、实际总分比例 |
| 分布 | 5 个百分比区间、边界值、总分非 100 |
| 题目正确率 | 题号顺序、题型、答题人数、正确人数、多选、未答不计分母 |
| 空数据 | 无记录、全部进行中、分母 0、NaN/Infinity |
| 权限 | 教师本人、其他教师、学生、未登录、不存在考试、修改 examId |
| 答案隔离 | 标准答案/解析/学生答案/快照字段扫描 |
| 数据库 | 记录数、已交卷数、平均/最高/最低、第 3 题答题/正确人数 |
| 前端 | 真实渲染、2 个 canvas、响应式、空状态、错误状态、重进不重复建图 |
| 回归 | Day 3-A 46 项、Day 2 30 项 |

---

## 2. 测试夹具

| 夹具 | 数据 |
| --- | --- |
| 考试 A | id=25，`DAY3-B 统计验收考试A 155315`，试卷 1（5 题 / 100 分） |
| 考试 B | id=26，`DAY3-B 统计验收考试B 155315`，student02 进行中 |
| 考试 C | id=27，`DAY3-B 统计验收考试C 155315`，无任何记录 |
| record 26 | student01，SUBMITTED，100 分，5 对 |
| record 27 | student02，SUBMITTED，60 分，3 对 / 1 错 / 1 未答 |
| record 28 | student02，IN_PROGRESS，0 分，5 未答 |
| 临时教师 | `teacher02`，测试中创建、finally 删除 |

student02 的答案设计：

- 第 1 题正确、第 2 题正确；
- 第 3 题多选只选 `A,B`，标准答案 `A,B,D`，判错；
- 第 4 题正确；
- 第 5 题未保存答案，交卷后 `answer_record.answer=''`，`is_correct=0`。

因此：得分 60（恰好 60% 及格），答对 3、答错 1、未答 1；第 5 题答题人数只算 1 人。

---

## 3. 统计 HTTP 明细（57 项）

| # | 断言 | 实测 | 结果 |
| ---: | --- | --- | --- |
| 1 | 登录：教师/学生账号可用 | 三账号均取得 JWT | PASS |
| 2 | 创建并发布 A/B/C 三场考试 | A=25, B=26, C=27 | PASS |
| 3 | 考试A：两名学生开局 | record 26、27 | PASS |
| 4 | 考试A：student01 得分 100 | 100 | PASS |
| 5 | 考试A：student02 得分 60 | 60 | PASS |
| 6 | 考试A：student02 未答 1 题 | 1 | PASS |
| 7 | 考试B：student02 开局未交卷 | record 28 | PASS |
| 8 | 统计A：HTTP 200 | 200 | PASS |
| 9 | 统计A：试卷总分 100 | 100 | PASS |
| 10 | 统计A：参考人数 2 | 2 | PASS |
| 11 | 统计A：已交卷 2 | 2 | PASS |
| 12 | 统计A：未交卷 0 | 0 | PASS |
| 13 | 统计A：平均分 80 | 80 | PASS |
| 14 | 统计A：最高分 100 | 100 | PASS |
| 15 | 统计A：最低分 60 | 60 | PASS |
| 16 | 统计A：及格线 60 | 60 | PASS |
| 17 | 统计A：优秀线 85 | 85 | PASS |
| 18 | 统计A：及格率 100%（60 分恰好及格） | 100 | PASS |
| 19 | 统计A：优秀率 50% | 50 | PASS |
| 20 | 统计A：五个分数段 | 0-59%,60-69%,70-79%,80-89%,90-100% | PASS |
| 21 | 统计A：分数段人数 0,1,0,0,1 | 0,1,0,0,1 | PASS |
| 22 | 统计A：题目数 5 | 5 | PASS |
| 23 | 统计A：第1题答题2人正确2人 | 2/2 | PASS |
| 24 | 统计A：第1题正确率 100% | 100 | PASS |
| 25 | 统计A：第3题多选答题2人正确1人 | 2/1 | PASS |
| 26 | 统计A：第3题多选正确率 50% | 50 | PASS |
| 27 | 统计A：第5题未答不计入分母 | 1/1 | PASS |
| 28 | 统计A：第5题正确率 100% | 100 | PASS |
| 29 | 统计A：不含标准答案/解析/学生答案字段 | 字段扫描 0 命中 | PASS |
| 30 | 统计A：无 NaN/Infinity | 序列化正常 | PASS |
| 31 | 统计B：HTTP 200 | 200 | PASS |
| 32 | 统计B：参考人数 1 | 1 | PASS |
| 33 | 统计B：已交卷 0 | 0 | PASS |
| 34 | 统计B：未交卷 1 | 1 | PASS |
| 35 | 统计B：平均分 null | null | PASS |
| 36 | 统计B：及格率 null | null | PASS |
| 37 | 统计B：五个分数段全 0 | 0,0,0,0,0 | PASS |
| 38 | 统计B：无 NaN/Infinity | 序列化正常 | PASS |
| 39 | 统计C：HTTP 200 | 200 | PASS |
| 40 | 统计C：记录数 0 | 0 | PASS |
| 41 | 统计C：平均分 null | null | PASS |
| 42 | 统计C：最高/最低分 null | null / null | PASS |
| 43 | 统计C：及格率/优秀率 null | null / null | PASS |
| 44 | 统计C：五个分数段全 0 | 0,0,0,0,0 | PASS |
| 45 | 统计C：题目正确率均为 null | 5 题均 null | PASS |
| 46 | 统计C：无 NaN/Infinity | 序列化正常 | PASS |
| 47 | 权限：未登录 401 | 401 | PASS |
| 48 | 权限：学生访问 403 | 403 | PASS |
| 49 | 权限：不存在考试 404 | 404 | PASS |
| 50 | 权限：其他教师 404（修改 examId 无法越权） | 404 | PASS |
| 51 | 数据库：考试A记录数 2 | 2 | PASS |
| 52 | 数据库：考试A已交卷 2 | 2 | PASS |
| 53 | 数据库：考试A平均分 80 | 80.00 | PASS |
| 54 | 数据库：考试A最高分 100 | 100.00 | PASS |
| 55 | 数据库：考试A最低分 60 | 60.00 | PASS |
| 56 | 数据库：第3题答题2人 | 2 | PASS |
| 57 | 数据库：第3题正确1人 | 1 | PASS |

**合计：57 PASS / 0 FAIL。**
证据：`docs/evidence/day3b-http.json`。

---

## 4. 任务书安全项对照

| 要求 | 测试 | 结果 |
| --- | --- | --- |
| 教师访问自己考试统计：允许 | #8-#30，teacher01 访问 exam 25 | PASS |
| 教师访问他人考试统计：404 | #50，teacher02 访问 exam 25 → 404 | PASS |
| 未登录：401 | #47 | PASS |
| 学生角色访问：拒绝 | #48 → 403 | PASS |
| 不存在的考试：正确响应 | #49 → 404 | PASS |
| 空考试：不出现 NaN/Infinity | #39-#46 | PASS |
| 答案字段泄漏扫描：0 命中 | #29 | PASS |
| 修改 examId：无法越权 | #50，其他教师 + 他人 examId | PASS |

---

## 5. 单元测试（5 项新增）

文件：`easyexam-server/src/test/java/com/easyexam/grade/service/GradeStatisticsCalculatorTest.java`

| 用例 | 断言重点 | 结果 |
| --- | --- | --- |
| `overviewUsesActualPaperTotalAndOnlyGradedRecords` | 200 分制、6 条记录含 1 条进行中、平均 149.80、及格线 120、优秀线 170、及格率 80%、优秀率 40%、5 段各 1 人 | PASS |
| `percentageBoundariesUseActualPaperTotal` | 59.99/60/69.99/70/79.99/80/89.99/90/100 九个数落入 `1,2,2,2,2`；及格率 88.89%、优秀率 33.33% | PASS |
| `emptyExamReturnsNullRatesAndZeroBuckets` | 0 记录、平均/最高/最低/比率 null、5 段全 0、逐题正确率 null | PASS |
| `questionAccuracySkipsUnansweredAndIgnoresInProgressRecords` | 多选 2 人作答 1 人正确 = 50%；进行中记录不参与；无人答题率 null | PASS |
| `nullScoreIsNotUsedInRateDenominator` | 1 条 totalScore=null 不进入比率分母；平均 80；及格率 100%、优秀率 0% | PASS |

全量 `mvn -q test`：**32 tests / 0 failures / 0 errors**。

---

## 6. UI / ECharts 断言（28 项）

执行：`node scripts/capture-day3b.js`（Chrome headless + CDP）

### 6.1 正常统计页（16 项）

| 断言 | 结果 |
| --- | --- |
| 页面标题“成绩管理” | true |
| “考试统计” | true |
| “参考人数” | true |
| “已交卷” | true |
| “未交卷” | true |
| “平均分” | true |
| “及格率” | true |
| “优秀率” | true |
| “成绩分布” | true |
| “题目正确率” | true |
| 平均分 80 | true |
| 优秀率 50% | true |
| 李同学 | true |
| 王同学 | true |
| 至少 2 个 canvas | true（2） |
| 两个 canvas 均有像素 | true（dataURL 长度 20102 / 26798） |

### 6.2 响应式（2 项）

- 缩窄视口到 1200 后仍保持 2 个图表：true。
- canvas 宽度发生变化且 >0：true。

### 6.3 进行中考试（3 项）

- 显示未交卷 1：true。
- 分布图空状态“暂无已交卷的有效成绩”：true。
- 题目图空状态“暂无已交卷答卷”：true。

### 6.4 空考试（3 项）

- 分布图空状态：true。
- 题目图空状态：true。
- 页面无 NaN/Infinity：true。

### 6.5 错误状态（2 项）

- 阻断统计接口后显示“统计数据加载失败，请稍后重试”：true。
- 成绩列表仍显示李同学、王同学：true。

### 6.6 重进不重复建图（2 项）

- 恢复接口后重新进入统计页，概览/图表重新加载：true。
- canvas 仍为 2 个，且父容器唯一：true。

**合计 28 / 28 true。**
证据：`docs/evidence/day3b-ui.json`。

---

## 7. 回归测试

### 7.1 Day 3-A（46/46）

执行 `scripts/verify-day3a.ps1`：

```
=== 结果：46 PASS / 0 FAIL ===
```

覆盖成绩列表、筛选、排序、分页、详情、未交卷、超时交卷、401/403/404、参数校验。
结果另存：`docs/evidence/day3b-day3a-regression.json`；原 `docs/evidence/day3a-http.json` 已还原，未被覆盖。

### 7.2 Day 2（复跑 30/30；首次 29/30）

- 首次执行：29 PASS / 1 FAIL。
- 失败项：`重复交卷幂等（成绩与交卷时间不变）`。
- 证据：`score=45 first=2026-12-12 15:55:52 second=2026-12-12 15:55:53`。
- 数据库核对 record 32：

| 字段 | 值 |
| --- | --- |
| `status` | SUBMITTED |
| `total_score` | 45.00 |
| `submit_time` | 2026-12-12 15:55:53 |
| `updated_at` | 2026-12-12 15:55:52 |

- 根因：MySQL `DATETIME`（无小数秒）对应用层 `LocalDateTime` 的小数秒进行四舍五入。首次响应使用内存值 52 秒，落库变为 53 秒；第二次读取数据库返回 53 秒。成绩与阅卷结果未变化。
- 复跑结果：30 PASS / 0 FAIL（`docs/evidence/day3b-day2-regression.json`）。
- 首次失败证据保留：`docs/evidence/day3b-day2-regression-run1.json`。
- 状态：**既有风险，非 Day 3-B 改动引入**；本阶段按要求未修改学生考试核心流程。

---

## 8. 数据库核对

考试 A（exam 25）：

| 核对项 | SQL 结果 | API 结果 | 一致 |
| --- | ---: | ---: | --- |
| 记录数 | 2 | 2 | 是 |
| 已交卷 | 2 | 2 | 是 |
| 平均分 | 80.00 | 80.0 | 是 |
| 最高分 | 100.00 | 100.0 | 是 |
| 最低分 | 60.00 | 60.0 | 是 |
| 第 3 题答题人数 | 2 | 2 | 是 |
| 第 3 题正确人数 | 1 | 1 | 是 |

逐题核对条件：

```sql
SELECT COUNT(*), SUM(ar.is_correct = 1)
FROM answer_record ar
JOIN exam_record er ON er.id = ar.exam_record_id
WHERE er.exam_id = 25
  AND er.status IN ('SUBMITTED', 'TIMEOUT_SUBMITTED')
  AND ar.question_id = 3
  AND ar.answer <> '';
```

结果：`2, 1`，与统计接口一致。

---

## 9. 答案隔离扫描

统计响应原文扫描以下字段，命中数 0：

- `correctAnswer`
- `analysis`
- `studentAnswer`
- `paperSnapshot`

统计 DTO 本身也不包含题干、选项、标准答案、解析、学生个人答案。教师查看单份答卷详情仍走 D3-A 的 `/records/{recordId}`，与统计接口隔离。

---

## 10. 结论与遗留风险

- Day 3-B 统计接口、图表和页面状态全部通过真实 HTTP、真实数据库与真实浏览器验证。
- 空数据、边界值、多选、未答不计分母、教师越权均覆盖。
- 未发现答案泄漏、NaN/Infinity、NaN 图表或前端白屏。
- 遗留风险：
  1. 既有 `submitTime` 秒级四舍五入导致 Day 2 幂等时间断言偶发 +1 秒；分数不变、未重复阅卷。
  2. 统计为实时聚合，数据量大时需再评估索引/缓存；当前数据量无问题。
  3. 前端 bundle 因 ECharts 增至约 1.66 MB，未做路由懒加载。

**Day 3-B 测试结论：PASS。**
