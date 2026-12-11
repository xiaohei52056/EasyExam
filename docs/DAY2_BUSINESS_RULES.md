# 考易通 EasyExam - Day 2 答题与阅卷业务说明

## 1. 考试状态

学生考试大厅的 `state` 由后端根据考试状态、服务端时间和本人 `exam_record` 计算：

| 条件 | state |
|---|---|
| 服务端时间早于 `exam.start_time` | `NOT_STARTED` |
| 在考试窗口内，本人没有记录 | `AVAILABLE` |
| 本人存在 `IN_PROGRESS` 记录 | `IN_PROGRESS` |
| 本人记录为 `SUBMITTED` / `TIMEOUT_SUBMITTED` | `SUBMITTED` |
| 服务端时间晚于 `exam.end_time`，本人没有记录 | `ENDED` |

考试详情不返回题目；答题页才返回题目，且不返回标准答案。

## 2. 开始考试

1. 只允许 `PUBLISHED` 考试。
2. 服务端当前时间必须在 `[start_time, end_time]` 内。
3. 同一学生同一考试只能有一条 `exam_record`，数据库唯一键 `uk_exam_record_student(exam_id, student_id)` 兜底。
4. 重复开始返回已有记录，不新建。
5. 已交卷返回 409；已超时先自动交卷，再返回 409。
6. `deadline = min(服务端开始时间 + duration_minutes, exam.end_time)`。
7. 把 `exam.paper_snapshot` 复制到 `exam_record.paper_snapshot`，并按快照生成空的 `answer_record`。

## 3. 答案保存

请求只接受 `questionId` 与 `answer`：

- 单选题：答案必须是选项 key 之一，服务端转大写并去空格。
- 多选题：接受 `A,C`、`c,a`、`A C` 等写法，服务端去重、排序并统一为 `A,C`；保存时允许只选 1 项，但阅卷必须与标准答案集合完全一致才算对。
- 判断题：接受 `T`、`TRUE`、`正确`、`1` 与 `F`、`FALSE`、`错误`、`0`，统一存为 `T/F`。
- 空答案：删除该题 `answer_record`，视为未答。
- 同一请求不允许重复 `questionId`；`questionId` 必须存在于当前考试记录的 `paper_snapshot`。
- 每次保存都校验记录归属、`IN_PROGRESS`、服务端 `deadline`。
- 小程序端对 400ms 内的连续作答按题目合并为一次批量保存；失败最多重试 3 次，交卷前会先冲刷待保存队列。
- 不接收客户端分值、正确答案或成绩字段。

## 4. 交卷与超时

- 手动交卷：状态 `SUBMITTED`。
- 服务端判定超过 `deadline`：状态 `TIMEOUT_SUBMITTED`。
- 提交使用行锁 `SELECT ... FOR UPDATE`，重复提交返回已有成绩，不重复评分。
- 交卷后答案锁定，再次保存返回 409。
- 前端倒计时仅用于展示，最终以服务端时间和 `deadline` 为准。

## 5. 自动阅卷

所有评分在 Spring Boot 后端事务内完成，依据 `exam_record.paper_snapshot`：

| 题型 | 得分规则 |
|---|---|
| 单选 | 答案完全匹配得该题满分，否则 0 分 |
| 判断 | 答案完全匹配得该题满分，否则 0 分 |
| 多选 | 选项集合完全一致得该题满分，否则 0 分；不采用部分得分 |
| 未答 | 0 分 |

汇总字段：

- `objective_score`：客观题得分
- `total_score`：总得分
- `correct_count`：答对题数
- `wrong_count`：答错题数
- `unanswered_count`：未答题数
- `question_count`：题目总数

## 6. 数据隔离

- 学生题目 DTO 不含 `answer`、`correctAnswer`、`analysis`、`paperSnapshot`、`standardAnswer`、`referenceAnswer`。
- 学生只能读取和修改自己的 `exam_record`；跨学生统一返回 404。
- 教师不能调用学生接口；学生不能调用教师接口。
- 标准答案只存在于服务端 `exam.paper_snapshot` / `exam_record.paper_snapshot` 与教师 DTO。

## 7. 验证覆盖

真实 HTTP 已覆盖：大厅、详情、开始、重复开始、保存、恢复、提交、重复提交、交卷后修改、跨学生读取/修改、教师冒充、未登录、过期 Token、未开始、已结束、超时、多选部分匹配、判断题错误、未答。

证据文件：

- `docs/evidence/day2-security-evidence.md`
- `docs/evidence/day2-edge-evidence.md`
- `docs/evidence/day2-db-evidence.md`
