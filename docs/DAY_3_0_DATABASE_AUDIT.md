# Day 3-0 数据库现状审计

- 数据库：MySQL 8.0.39（本机服务 `MySQL80`，端口 3306）
- 库名：`easyexam`，字符集 `utf8mb4`，排序规则 `utf8mb4_0900_ai_ci`
- 建表脚本：`database/01_schema.sql`（200 行，9 张表）
- 初始化脚本：`database/00_create_database.sql`
- 演示数据：`database/02_seed.sql`
- 迁移脚本：`database/03_day1_migration.sql`、`database/04_day2_migration.sql`
- 审计方式：只读查询（`information_schema` + `SELECT COUNT/聚合`），未执行任何 DDL/DML
- 审计基线：Git `ac6fb88`

---

## 1. 表清单与数据量（实测）

| 表 | 行数（`COUNT(*)`） | 说明 |
| --- | ---: | --- |
| `sys_user` | 3 | 1 名教师 + 2 名学生 |
| `subject` | 4 | 课程 |
| `question` | 10 | 题目（subject 1 有 5 题，subject 3 有 5 题） |
| `paper` | 4 | 试卷 |
| `paper_question` | 9 | 试卷题目关联 |
| `exam` | 21 | 考试（含 Day 1/2 验收产生的历史考试） |
| `exam_record` | 21 | 考试记录（每场 0～1 条居多） |
| `answer_record` | 91 | 答题明细 |
| `announcement` | 1 | 公告 |

> 结论：数据量很小，但结构完整、关联真实。Day 3 的统计与导出按“可扩展但不过度设计”的方式实现即可。

---

## 2. 核心表结构审计

### 2.1 `sys_user`（用户）

| 字段 | 类型 | 约束/说明 |
| --- | --- | --- |
| `id` | BIGINT | PK，自增 |
| `username` | VARCHAR(50) | NOT NULL，`uk_sys_user_username` 唯一 |
| `password` | VARCHAR(100) | NOT NULL，BCrypt 哈希 |
| `real_name` | VARCHAR(50) | NOT NULL DEFAULT '' |
| `role` | VARCHAR(20) | NOT NULL，`TEACHER` / `STUDENT`，`idx_sys_user_role` |
| `status` | TINYINT | 1 启用 / 0 禁用 |
| `created_at` / `updated_at` | DATETIME | 默认当前时间 / ON UPDATE |
| `deleted` | TINYINT | 逻辑删除 |

- **无班级字段、无学号字段、无邮箱/手机号字段。**
- 成绩列表需要展示学生姓名 → 只能取 `real_name`（`StudentResult` 未含姓名，需新 DTO join/批量查 `sys_user`）。

### 2.2 `subject`（课程）

`id`、`name`、`code`（唯一）、`description`、`teacher_id`（FK→`sys_user`）、`status`、时间戳、`deleted`。
索引：`uk_subject_code`、`idx_subject_teacher`。

### 2.3 `question`（题库）

| 字段 | 说明 |
| --- | --- |
| `subject_id` | FK→`subject`，`idx_question_subject` |
| `type` | `SINGLE` / `MULTIPLE` / `JUDGE`，`idx_question_type` |
| `content` | TEXT 题干 |
| `options` | JSON 选项数组 |
| `answer` | VARCHAR(255) 标准答案（明文） |
| `analysis` | TEXT 解析 |
| `difficulty` | 1–5 |
| `default_score` | DECIMAL(5,2) 默认分值 |
| `creator_id` | FK→`sys_user`，`idx_question_creator` |
| `status` | 1 启用 / 0 停用 |
| `deleted` | 逻辑删除 |

- 标准答案为明文，未加密。**教师端可读；学生端任何接口都不得返回。**

### 2.4 `paper` / `paper_question`（试卷）

- `paper`：`subject_id`、`title`、`description`、`total_score` DECIMAL(6,2)、`question_count`、`duration_minutes`、`creator_id`、`status`（`DRAFT/PUBLISHED/CLOSED`）、时间戳、`deleted`。
- `paper_question`：`paper_id`、`question_id`、`score` DECIMAL(5,2)、`sort_order`；`uk_paper_question (paper_id, question_id)` 防重复组卷；双向 FK。
- 试卷总分与题目数是冗余汇总字段，组卷时由服务层维护。

### 2.5 `exam`（考试）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paper_id` | BIGINT | FK→`paper` |
| `subject_id` | BIGINT | FK→`subject` |
| `title` | VARCHAR(200) | 考试名称 |
| `description` | VARCHAR(500) | 说明 |
| `paper_snapshot` | JSON NULL | **发布时冻结**的题目与分值快照 |
| `start_time` / `end_time` | DATETIME | 允许作答窗口 |
| `duration_minutes` | INT | 考试时长 |
| `status` | VARCHAR(20) | `DRAFT` / `PUBLISHED` / `CLOSED` |
| `publisher_id` | BIGINT | FK→`sys_user`，MySQL 自动建索引 `fk_exam_publisher` |
| `published_at` | DATETIME NULL | 发布时间 |
| 时间戳 / `deleted` | — | 统一字段 |

索引：`idx_exam_paper`、`idx_exam_subject`、`idx_exam_status`、`idx_exam_time(start_time,end_time)`、`fk_exam_publisher(publisher_id)`。

### 2.6 `exam_record`（考试记录 / 成绩主表）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `exam_id` | BIGINT | FK→`exam` |
| `student_id` | BIGINT | FK→`sys_user` |
| `paper_id` | BIGINT | FK→`paper` |
| `paper_snapshot` | JSON NOT NULL | **开考时再次冻结**，防教师改题 |
| `status` | VARCHAR(20) | `IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED` |
| `start_time` / `deadline` | DATETIME | 服务端时间 |
| `submit_time` | DATETIME NULL | 交卷时间 |
| `objective_score` | DECIMAL(6,2) | 客观题得分 |
| `total_score` | DECIMAL(6,2) | 总得分 |
| `correct_count` / `wrong_count` / `unanswered_count` | INT | 对/错/未答 |
| `question_count` | INT | 题目总数 |
| 时间戳 / `deleted` | — | 统一字段 |

索引与约束：

- `UNIQUE KEY uk_exam_record_student (exam_id, student_id)`：**一场考试一名学生只能一份记录**，数据库层兜底。
- `KEY idx_exam_record_student (student_id)`：学生历史查询。
- `KEY idx_exam_record_status (status)`：状态筛选。
- `fk_exam_record_paper (paper_id)`、`fk_exam_record_exam (exam_id)`、`fk_exam_record_student (student_id)`。

### 2.7 `answer_record`（答题明细）

| 字段 | 说明 |
| --- | --- |
| `exam_record_id` | FK→`exam_record` |
| `question_id` | FK→`question` |
| `question_type` | 题型快照（SINGLE/MULTIPLE/JUDGE） |
| `answer` | VARCHAR(255)，学生答案 |
| `is_correct` | TINYINT，1 正确 / 0 错误 |
| `score` | DECIMAL(5,2)，本题得分 |
| `question_score` | DECIMAL(5,2)，本题分值快照 |

- `UNIQUE KEY uk_answer_record (exam_record_id, question_id)`：一题一条。
- `KEY idx_answer_record_question (question_id)`。
- **无 `deleted` 字段**（明细随主记录生命周期）。
- **无题干/选项/标准答案快照字段** → 详情必须回读 `exam_record.paper_snapshot`。
- 注意：`is_correct` 为 `NOT NULL DEFAULT 0`，未作答题目也会落一条 0 分记录（`answer=''`）。

### 2.8 `announcement`（公告）

`title`、`content`、`publisher_id`、`status`、`published_at`、时间戳、`deleted`。Day 3 不使用。

---

## 3. 实际数据分布（用于验证统计实现）

### 3.1 用户与课程

| 角色 | 数量 |
| --- | ---: |
| TEACHER | 1 |
| STUDENT | 2 |

课程 4 门；题目 10 道，集中在 subject 1 与 subject 3，各 5 道；试卷 4 份：

| paper_id | 标题 | 总分 | 题数 | 课程 |
| ---: | --- | ---: | ---: | ---: |
| 1 | Vue 与小程序期末考试卷（演示） | 100.00 | 5 | 1 |
| 2 | DAY1-D 核心闭环试卷（已更新） | 45.00 | 4 | 3 |
| 3 | DAY1-D 临时删除试卷 | 10.00 | 1 | 3 |
| 4 | DAY1-D UI 组卷验收 | 24.00 | 3 | 3 |

### 3.2 考试与记录（最近 12 场实测）

| exam_id | 标题（截断） | 状态 | 记录数 | SUBMITTED | TIMEOUT | 平均分 |
| ---: | --- | --- | ---: | ---: | ---: | ---: |
| 21 | DAY2-F-R2 回归考试 225041 | PUBLISHED | 1 | 1 | 0 | 45.00 |
| 20 | DAY2-F-R2 回归考试 225005 | PUBLISHED | 1 | 1 | 0 | 45.00 |
| 19 | DAY2-F-R2 真实超时等待考试 224741 | PUBLISHED | 1 | 0 | 1 | 45.00 |
| 18 | DAY2-F-R2 真实超时等待考试 224619 | PUBLISHED | 1 | 0 | 1 | 45.00 |
| 17 | DAY2-F-R2 原生交卷弹窗验收考试 224136 | PUBLISHED | 1 | 1 | 0 | 80.00 |
| 16 | DAY2-F-R2 原生交卷验收考试 223541 | PUBLISHED | 1 | 1 | 0 | 80.00 |
| 15 | DAY2-F-R2 原生交卷最终验收考试 222727 | PUBLISHED | 1 | 1 | 0 | 80.00 |
| 14 | DAY2-F-R2 原生交卷验收考试 220453 | PUBLISHED | 1 | 0 | 1 | 0.00 |
| 13 | DAY2-F-R2 超时边界验证考试 200100 | PUBLISHED | 0 | 0 | 0 | NULL |
| 12 | DAY2-F-R2 真实交互验收考试 200100 | PUBLISHED | 1 | 1 | 0 | 80.00 |
| 11 | DAY2 已结束验收 182658 | PUBLISHED | 0 | 0 | 0 | NULL |
| 10 | DAY2 超时验收 182658 | PUBLISHED | 1 | 0 | 1 | 12.00 |

**对 Day 3-B 的直接影响：**

- 存在 0 条记录的考试（exam 11、13）→ 平均分/最高分/最低分/分布必须处理空集。
- 存在仅 1 条记录的考试（多数）→ 标准差、分布图会退化，不能写死“至少 2 条”。
- 存在 0 分记录（exam 14）与 12 分记录（exam 10）→ 分布桶必须包含 `[0,60)` 段。
- 同一考试最多 2 名学生（Day 2 只有 2 个学生账号）→ 分页 `size` 默认 10 足够，但接口仍应按分页实现。

---

## 4. 数据一致性抽查（实测结果）

对 21 条 `exam_record` 执行以下校验：

| 校验项 | SQL 口径 | 异常数 |
| --- | --- | ---: |
| 记录题数 = 答题明细条数 | `question_count <> COUNT(answer_record)` | **0** |
| 记录总分 = 明细得分之和 | `total_score <> SUM(answer_record.score)` | **0** |
| 记录答对数 = 明细 `is_correct=1` 条数 | 计数比对 | **0** |
| 已交卷记录必须有 `submit_time` | `status<>'IN_PROGRESS' AND submit_time IS NULL` | **0** |
| 进行中记录数 | `status='IN_PROGRESS'` | **0** |
| 被逻辑删除的考试 | `exam.deleted=1` | **0** |

结论：现有阅卷写库一致，Day 3 的统计可直接信任 `exam_record` 汇总字段，不必每次重算；但详情页仍应以 `answer_record` 为准展示逐题结果。

---

## 5. 快照机制审计（对 D3-D 最关键）

存在两份快照：

1. `exam.paper_snapshot`：发布考试时由 `ExamService.publish()`（第 134 行）调用 `buildSnapshot()`（第 221 行）生成，元素为 `PaperSnapshotItem`。
2. `exam_record.paper_snapshot`：学生开考时由 `StudentExamService.start()`（第 126 行）复制并冻结，用于本场阅卷。

`PaperSnapshotItem` 字段：

```
questionId, type, content, options, answer, analysis, difficulty, score, sortOrder
```

含义：

- 题目内容、选项、标准答案、解析、分值全部在 JSON 内，**不依赖 `question` 表现状**。
- `answer_record` 只有 `questionId`、学生答案、对错、得分，没有题干。
- 因此 D3-D 的正确实现是：读 `exam_record.paper_snapshot` → 解析为 `List<PaperSnapshotItem>` → 按 `questionId` 与 `answer_record` 合并 → 组装详情 DTO。
- 风险：若历史快照 JSON 结构升级，需要兼容旧结构；当前只有一种结构（`PaperSnapshotItem`），暂无版本字段。

---

## 6. 索引适配性分析（针对 Day 3 查询）

| 计划查询 | 命中索引 | 评价 |
| --- | --- | --- |
| 教师按考试列记录：`exam_record WHERE exam_id=? AND deleted=0` | `uk_exam_record_student(exam_id, student_id)` 前缀 | 可用，范围扫描 |
| 教师按考试+状态筛选 | `uk(exam_id, student_id)` + 回表过滤 `status` | 小数据量可接受；数据量大时可选加 `(exam_id, status)` 组合索引 |
| 按分数排序 | 无索引，filesort | 单场最多几十条，可接受 |
| 统计 `AVG/MAX/MIN/COUNT` by `exam_id` | 同上 | 可用 |
| 答题详情：`answer_record WHERE exam_record_id=?` | `uk_answer_record(exam_record_id, question_id)` 前缀 | 完全覆盖 |
| 教师归属校验：`exam WHERE id=? AND publisher_id=?` | PK + 过滤 | 完全覆盖 |
| 学生历史：`exam_record WHERE student_id=?` | `idx_exam_record_student` | 完全覆盖 |
| 学生单条：`exam_record WHERE id=? AND student_id=?` | PK + 过滤 | 完全覆盖 |

**结论：Day 3 现有索引足够，不需要新增索引。** 若后续单场考试记录数上千，再考虑 `(exam_id, status)` 与 `(exam_id, total_score)`，本阶段不做。

---

## 7. 缺失结构评估

| 可能需求 | 现状 | 是否必须新增 | 结论 |
| --- | --- | --- | --- |
| 班级维度筛选成绩 | 无 `class` 表、无 `student.class_id` | 否（可放弃该维度） | 若负责人坚持，需要新表+迁移，超出 Day 3-0 约束 |
| 成绩汇总表 | 无 | 否 | `exam_record` 已是汇总，实时聚合足够 |
| 统计快照表 | 无 | 否 | 数据量小，实时计算 |
| 导出任务表 | 无 | 否 | 同步导出即可 |
| 题目内容快照表 | 无（存在 JSON 快照） | 否 | 解析 JSON 即可 |
| 答卷版本/重考 | 唯一键限制一生一考 | 否 | 业务规则已定“一场一份” |

**最终结论：Day 3 四个模块（D3-A/B/C/D）均不需要修改数据库结构，不需要新增迁移脚本。** 唯一可选项是性能索引，本阶段与 Day 3 首版都不建议加。

---

## 8. 数据安全审计

| 项 | 现状 | 评价 |
| --- | --- | --- |
| 密码存储 | BCrypt（`sys_user.password` VARCHAR(100)） | 合规 |
| 标准答案 | `question.answer` 明文；快照 JSON 内明文 | 教师可见；学生接口绝不返回（现有 `StudentPaperQuestion` 无 answer 字段） |
| 学生答案 | `answer_record.answer` 明文 | 仅本人与教师可见 |
| 越权读取 | 学生接口全部带 `student_id` 过滤；教师接口全部带 `publisher_id` 过滤 | 范式正确，新接口必须沿用 |
| 逻辑删除 | 业务表有 `deleted`；`answer_record` 无 | 查记录需带 `deleted=0` |
| 外键 | 全表有 FK | 防脏数据；删除受约束 |
| 事务 | `StudentExamService` 阅卷/交卷使用 `@Transactional` | 合规 |

---

## 9. 未确认事项

1. 是否接受“成绩只按考试维度，不做班级维度”（现状无班级数据）。
2. 是否需要为历史考试补录学生姓名/学号展示字段（当前 `sys_user` 无学号）。
3. 导出文件是否需要包含逐题明细（会显著增加列数与泄露面），还是仅汇总行。
4. 统计是否需要“课程维度跨考试汇总”（当前 `exam.subject_id` 可支持，但需求未明确）。

---

## 10. 审计证据

- 建表脚本全文：`database/01_schema.sql`
- 表行数：`information_schema.tables` + 各表 `COUNT(*)`
- 索引：`information_schema.statistics`（含 FK 自动索引 `fk_exam_publisher`）
- 分布：`exam LEFT JOIN exam_record` 聚合，最近 12 场
- 一致性：5 条校验 SQL，异常均为 0
- 快照：`exam/service/ExamService.java:134/221`、`student/service/StudentExamService.java:126`、`exam/dto/PaperSnapshotItem.java`
