# 考易通 EasyExam - 数据库设计（Stage 0 + Day 1）

## 1. 基本信息

| 项目 | 值 |
|---|---|
| 数据库 | `easyexam` |
| 字符集 | `utf8mb4` |
| 排序规则 | `utf8mb4_0900_ai_ci` |
| 存储引擎 | InnoDB |
| MySQL | 8.0.39 |
| 应用账号 | `easyexam_dev`（仅 `easyexam.*` 权限） |
| 表数量 | 9 张核心表 |

初始化顺序：

```text
database/00_create_database.sql   创建数据库与专用账号（模板）
database/01_schema.sql            创建 9 张核心表
database/02_seed.sql              写入演示用户、课程、题目、试卷、考试、成绩
database/03_day1_migration.sql    Day 1 增量：exam.paper_snapshot 与已发布考试快照回填
database/04_day2_migration.sql    Day 2 增量：exam_record.wrong_count / unanswered_count
```

## 2. 设计约定

1. 主键统一为 `BIGINT` 自增。
2. 业务表统一包含 `created_at`、`updated_at`。
3. 用户、课程、题目、试卷、考试、公告使用 `deleted` 逻辑删除，不物理删除重要数据。
4. 考试记录与答题记录不提供物理删除接口。
5. 关联关系使用外键约束，删除策略为 `RESTRICT`（默认）。
6. 数据库字段使用 `snake_case`，Java/JSON 使用 `camelCase`。
7. 题型仅支持 `SINGLE`、`MULTIPLE`、`JUDGE`。
8. 分数统一使用 `DECIMAL`，避免浮点误差。

## 3. 实体关系

```text
sys_user (教师) 1 ─── n subject
sys_user (教师) 1 ─── n question
sys_user (教师) 1 ─── n paper
sys_user (教师) 1 ─── n exam
sys_user (学生) 1 ─── n exam_record

subject 1 ─── n question
subject 1 ─── n paper
subject 1 ─── n exam

paper 1 ─── n paper_question n ─── 1 question
paper 1 ─── n exam

exam 1 ─── n exam_record
exam_record 1 ─── n answer_record n ─── 1 question

sys_user (教师) 1 ─── n announcement
```

## 4. 表结构说明

### 4.1 `sys_user` 用户表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `username` | VARCHAR(50) | 登录名，唯一 |
| `password` | VARCHAR(100) | BCrypt 哈希 |
| `real_name` | VARCHAR(50) | 姓名 |
| `role` | VARCHAR(20) | `TEACHER` / `STUDENT` |
| `status` | TINYINT | 1 启用，0 禁用 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |
| `deleted` | TINYINT | 逻辑删除 |

索引：`uk_sys_user_username(username)`、`idx_sys_user_role(role)`。

### 4.2 `subject` 课程表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `name` | VARCHAR(100) | 课程名称 |
| `code` | VARCHAR(50) | 课程编码，唯一 |
| `description` | VARCHAR(500) | 描述 |
| `teacher_id` | BIGINT FK | 授课教师 |
| `status` | TINYINT | 1 启用，0 停用 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |
| `deleted` | TINYINT | 逻辑删除 |

索引：`uk_subject_code(code)`、`idx_subject_teacher(teacher_id)`。

### 4.3 `question` 题库表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `subject_id` | BIGINT FK | 所属课程 |
| `type` | VARCHAR(20) | `SINGLE` / `MULTIPLE` / `JUDGE` |
| `content` | TEXT | 题干 |
| `options` | JSON | 选项数组 |
| `answer` | VARCHAR(255) | 标准答案 |
| `analysis` | TEXT | 解析 |
| `difficulty` | TINYINT | 难度 1–5 |
| `default_score` | DECIMAL(5,2) | 默认分值 |
| `creator_id` | BIGINT FK | 创建教师 |
| `status` | TINYINT | 1 启用，0 停用 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |
| `deleted` | TINYINT | 逻辑删除 |

索引：`idx_question_subject`、`idx_question_type`、`idx_question_creator`。

答案格式：

- 单选：`A`
- 多选：`A,C`
- 判断：`T` / `F`

### 4.4 `paper` 试卷表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `subject_id` | BIGINT FK | 所属课程 |
| `title` | VARCHAR(200) | 试卷标题 |
| `description` | VARCHAR(500) | 说明 |
| `total_score` | DECIMAL(6,2) | 总分 |
| `question_count` | INT | 题目数量 |
| `duration_minutes` | INT | 考试时长 |
| `creator_id` | BIGINT FK | 创建教师 |
| `status` | VARCHAR(20) | `DRAFT` / `PUBLISHED` / `CLOSED` |
| `created_at` / `updated_at` | DATETIME | 时间戳 |
| `deleted` | TINYINT | 逻辑删除 |

索引：`idx_paper_subject`、`idx_paper_creator`、`idx_paper_status`。

### 4.5 `paper_question` 试卷题目关联表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `paper_id` | BIGINT FK | 试卷 |
| `question_id` | BIGINT FK | 题目 |
| `score` | DECIMAL(5,2) | 本卷分值 |
| `sort_order` | INT | 题目顺序 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |

唯一键：`uk_paper_question(paper_id, question_id)`，防止同一题重复加入同一试卷。

### 4.6 `exam` 考试表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `paper_id` | BIGINT FK | 试卷 |
| `subject_id` | BIGINT FK | 课程 |
| `title` | VARCHAR(200) | 考试标题 |
| `description` | VARCHAR(500) | 说明 |
| `paper_snapshot` | JSON | 发布考试时冻结的题目、选项、答案、分值与排序 |
| `start_time` | DATETIME | 允许开始时间 |
| `end_time` | DATETIME | 最晚结束时间 |
| `duration_minutes` | INT | 考试时长 |
| `status` | VARCHAR(20) | `DRAFT` / `PUBLISHED` / `CLOSED` |
| `publisher_id` | BIGINT FK | 发布教师 |
| `published_at` | DATETIME | 发布时间 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |
| `deleted` | TINYINT | 逻辑删除 |

索引：`idx_exam_paper`、`idx_exam_subject`、`idx_exam_status`、`idx_exam_time(start_time, end_time)`。

快照策略：发布考试时把试卷题目、选项、答案、分值和排序写入 `exam.paper_snapshot`；学生开始考试时再把该快照复制到 `exam_record.paper_snapshot`。这样教师后续修改题库或试卷不会影响已发布考试。

### 4.7 `exam_record` 考试记录表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `exam_id` | BIGINT FK | 考试 |
| `student_id` | BIGINT FK | 学生 |
| `paper_id` | BIGINT FK | 试卷 |
| `paper_snapshot` | JSON | 开考时的题目与分值快照 |
| `status` | VARCHAR(20) | `IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED` |
| `start_time` | DATETIME | 服务端开始时间 |
| `deadline` | DATETIME | 服务端截止时间 |
| `submit_time` | DATETIME | 交卷时间 |
| `objective_score` | DECIMAL(6,2) | 客观题得分 |
| `total_score` | DECIMAL(6,2) | 总得分 |
| `correct_count` | INT | 答对题数 |
| `wrong_count` | INT | 答错题数（Day 2 新增） |
| `unanswered_count` | INT | 未答题数（Day 2 新增） |
| `question_count` | INT | 题目总数 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |
| `deleted` | TINYINT | 逻辑删除 |

唯一键：`uk_exam_record_student(exam_id, student_id)`，保证同一学生同一考试只有一份有效答卷。

快照策略：开始考试时把试卷题目、选项、分值、排序写入 `paper_snapshot`。阅卷与恢复答题优先使用快照，避免教师后续修改题库影响已发布考试。

### 4.8 `answer_record` 答题记录表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `exam_record_id` | BIGINT FK | 考试记录 |
| `question_id` | BIGINT FK | 题目 |
| `question_type` | VARCHAR(20) | 题型快照 |
| `answer` | VARCHAR(255) | 学生答案 |
| `is_correct` | TINYINT | 1 正确，0 错误 |
| `score` | DECIMAL(5,2) | 本题得分 |
| `question_score` | DECIMAL(5,2) | 本题分值快照 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |

唯一键：`uk_answer_record(exam_record_id, question_id)`，保证一题一条答案。

### 4.9 `announcement` 公告表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 主键 |
| `title` | VARCHAR(200) | 标题 |
| `content` | TEXT | 内容 |
| `publisher_id` | BIGINT FK | 发布人 |
| `status` | TINYINT | 1 发布，0 草稿 |
| `published_at` | DATETIME | 发布时间 |
| `created_at` / `updated_at` | DATETIME | 时间戳 |
| `deleted` | TINYINT | 逻辑删除 |

索引：`idx_announcement_status`、`idx_announcement_published`。

## 5. 演示数据

`02_seed.sql` 写入：

| 数据 | 内容 |
|---|---|
| 教师 | `teacher01` / 张老师 |
| 学生 | `student01` / 李同学 |
| 课程 | Vue 与微信小程序开发（`VUE-MP-001`） |
| 题目 | 5 题：2 单选 + 1 多选 + 1 判断 + 1 单选 |
| 试卷 | Vue 与小程序期末考试卷（演示），100 分，5 题，60 分钟 |
| 考试 | 2026 秋季期末考试（演示），已发布 |
| 考试记录 | student01 已完成，80 分，答对 4/5 |
| 答题记录 | 5 条，其中第 4 题答错 |
| 公告 | 1 条欢迎公告 |

演示账号密码只保存在本地 `scripts/.env.local`，Git 不提交真实密码。

## 6. 权限与安全

- `easyexam_dev` 仅拥有 `easyexam.*` 的 `SELECT/INSERT/UPDATE/DELETE/CREATE/ALTER/INDEX/DROP/REFERENCES` 权限。
- 已验证：`easyexam_dev` 访问 `easyread.sys_user` 被拒绝（ERROR 1142）。
- 不修改 root 密码、端口、bind-address、datadir 或 EasyRead 配置。
- 重要业务数据通过逻辑删除保留；考试记录与答题记录不做物理删除。

## 7. Day 2 增量与考试数据流

### 7.1 `04_day2_migration.sql`

已实际执行，幂等增加：

```sql
ALTER TABLE exam_record
  ADD COLUMN wrong_count INT NOT NULL DEFAULT 0 AFTER correct_count,
  ADD COLUMN unanswered_count INT NOT NULL DEFAULT 0 AFTER wrong_count;
```

`01_schema.sql` 已同步这两列，保证全新初始化与增量迁移结果一致。迁移脚本对已存在的 `SUBMITTED` / `TIMEOUT_SUBMITTED` 记录回填答错和未答数量。

### 7.2 开始考试的数据写入

1. 校验考试为 `PUBLISHED`，服务端时间在考试窗口内。
2. 同一学生同一考试只允许一条 `exam_record`，由 `uk_exam_record_student(exam_id, student_id)` 兜底。
3. `start_time` 使用服务端时间，`deadline = min(start_time + duration_minutes, exam.end_time)`。
4. 将 `exam.paper_snapshot` 复制到 `exam_record.paper_snapshot`，保证本场考试与后续题库修改隔离。
5. 按快照逐题创建空的 `answer_record`，唯一键 `uk_answer_record(exam_record_id, question_id)` 防止重复。

### 7.3 保存与阅卷

- 保存答案只更新 `answer_record.answer`，同时更新 `exam_record.updated_at`。
- 空答案删除对应 `answer_record`；非空答案 upsert。
- 提交时在事务内按 `paper_snapshot` 逐题评分，写入 `answer_record.is_correct`、`answer_record.score`，并汇总 `exam_record.objective_score`、`total_score`、`correct_count`、`wrong_count`、`unanswered_count`、`question_count`。
- 手动交卷状态 `SUBMITTED`；服务端判定超时交卷状态 `TIMEOUT_SUBMITTED`。
- 重复提交直接返回已保存成绩，不重复评分。

### 7.4 当前本地验证数据

| 数据 | 说明 |
|---|---|
| `exam_record` id=1 | 种子数据，exam 1 / student 2，SUBMITTED，80 分，正确 4，错误 1，未答 0 |
| `exam_record` id=2 | exam 2 / student 2，SUBMITTED，45 分，正确 4，错误 0，未答 0 |
| `exam_record` id=3 | 首轮 D2-P0 安全隔离测试，exam 4 / student 3，SUBMITTED，12 分，正确 1，错误 1，未答 2 |
| `exam_record` id=4 | 首轮超时测试，exam 6 / student 2，TIMEOUT_SUBMITTED，12 分，正确 1，错误 2，未答 1 |
| `exam_record` id=5 | 重启后 D2-P0 复测，exam 8 / student 3，SUBMITTED，12 分，正确 1，错误 1，未答 2 |
| `exam_record` id=6 | 重启后超时复测，exam 10 / student 2，TIMEOUT_SUBMITTED，12 分，正确 1，错误 2，未答 1 |

`student02`（id=3，王同学）是 Day 2 跨学生越权测试 fixture，当前只存在于本地数据库，尚未写入 `02_seed.sql`。后续可决定正式加入演示数据，或让测试脚本自建并在结束后清理。

## 8. 后续扩展

Day 1–Day 3 在不改变核心表的前提下补充：

- 考试统计查询索引（如 `exam_record(exam_id, total_score)`）。
- 成绩导出所需的查询视图或聚合 SQL。
- 如需性能优化，再根据真实慢查询增加索引，不预先堆索引。
