# Day 3-B 统计接口与 DTO 说明

- 阶段：Day 3-B
- 代码提交：`057def6`
- 接口：`GET /api/exams/{examId}/statistics`
- 权限：`TEACHER`，且考试必须属于当前登录教师
- 统一响应：`ApiResponse<T>`，成功 `{"code":0,"message":"OK","data":...}`

---

## 1. 接口定义

### 1.1 请求

```http
GET /api/exams/{examId}/statistics
Authorization: Bearer <teacher_token>
```

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `examId` | path | Long | 是 | 考试 ID，必须由当前教师发布 |

无查询参数、无请求体。教师身份只从 JWT 认证上下文读取。

### 1.2 成功响应（真实考试 25）

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "examId": 25,
    "examTitle": "DAY3-B 统计验收考试A 155315",
    "paperTotalScore": 100.0,
    "recordCount": 2,
    "submittedCount": 2,
    "unsubmittedCount": 0,
    "timeoutCount": 0,
    "avgScore": 80.0,
    "maxScore": 100.0,
    "minScore": 60.0,
    "passScore": 60.0,
    "excellentScore": 85.0,
    "passRate": 100.0,
    "excellentRate": 50.0,
    "scoreBuckets": [
      { "label": "0-59%", "min": 0, "max": 60, "count": 0 },
      { "label": "60-69%", "min": 60, "max": 70, "count": 1 },
      { "label": "70-79%", "min": 70, "max": 80, "count": 0 },
      { "label": "80-89%", "min": 80, "max": 90, "count": 0 },
      { "label": "90-100%", "min": 90, "max": 100, "count": 1 }
    ],
    "questions": [
      {
        "questionId": 1,
        "questionNo": 1,
        "type": "SINGLE",
        "answeredCount": 2,
        "correctCount": 2,
        "correctRate": 100.0
      },
      {
        "questionId": 2,
        "questionNo": 2,
        "type": "SINGLE",
        "answeredCount": 2,
        "correctCount": 2,
        "correctRate": 100.0
      },
      {
        "questionId": 3,
        "questionNo": 3,
        "type": "MULTIPLE",
        "answeredCount": 2,
        "correctCount": 1,
        "correctRate": 50.0
      },
      {
        "questionId": 4,
        "questionNo": 4,
        "type": "JUDGE",
        "answeredCount": 2,
        "correctCount": 2,
        "correctRate": 100.0
      },
      {
        "questionId": 5,
        "questionNo": 5,
        "type": "SINGLE",
        "answeredCount": 1,
        "correctCount": 1,
        "correctRate": 100.0
      }
    ]
  }
}
```

### 1.3 空考试响应（真实考试 27）

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "examId": 27,
    "examTitle": "DAY3-B 统计验收考试C 155315",
    "paperTotalScore": 100.0,
    "recordCount": 0,
    "submittedCount": 0,
    "unsubmittedCount": 0,
    "timeoutCount": 0,
    "avgScore": null,
    "maxScore": null,
    "minScore": null,
    "passScore": 60.0,
    "excellentScore": 85.0,
    "passRate": null,
    "excellentRate": null,
    "scoreBuckets": [
      { "label": "0-59%", "min": 0, "max": 60, "count": 0 },
      { "label": "60-69%", "min": 60, "max": 70, "count": 0 },
      { "label": "70-79%", "min": 70, "max": 80, "count": 0 },
      { "label": "80-89%", "min": 80, "max": 90, "count": 0 },
      { "label": "90-100%", "min": 90, "max": 100, "count": 0 }
    ],
    "questions": [
      {
        "questionId": 1,
        "questionNo": 1,
        "type": "SINGLE",
        "answeredCount": 0,
        "correctCount": 0,
        "correctRate": null
      }
    ]
  }
}
```

> 空考试仍返回快照中的 5 道题；示例只展开第 1 题。

---

## 2. `ExamStatistics` 字段

源码：`easyexam-server/src/main/java/com/easyexam/grade/dto/ExamStatistics.java`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `examId` | Long | 考试 ID |
| `examTitle` | String | 考试标题 |
| `paperTotalScore` | BigDecimal | 快照试卷总分，不假定 100 |
| `recordCount` | Integer | 参考人数：全部考试记录数 |
| `submittedCount` | Integer | 已交卷：`SUBMITTED` + `TIMEOUT_SUBMITTED` |
| `unsubmittedCount` | Integer | 未交卷：`recordCount - submittedCount` |
| `timeoutCount` | Integer | 超时交卷数，是 `submittedCount` 的子集 |
| `avgScore` | BigDecimal/null | 有效成绩平均分，保留 2 位 |
| `maxScore` | BigDecimal/null | 有效成绩最高分 |
| `minScore` | BigDecimal/null | 有效成绩最低分 |
| `passScore` | BigDecimal | 及格线 = 试卷总分 × 60%，保留 2 位 |
| `excellentScore` | BigDecimal | 优秀线 = 试卷总分 × 85%，保留 2 位 |
| `passRate` | BigDecimal/null | 及格率，百分制，保留 2 位 |
| `excellentRate` | BigDecimal/null | 优秀率，百分制，保留 2 位 |
| `scoreBuckets` | List\<ScoreBucket\> | 固定 5 段 |
| `questions` | List\<QuestionStatistics\> | 按快照顺序的逐题统计 |

### 2.1 比率语义

- `passRate = 100.0` 表示 100%，不是 1.0。
- 分母为 0 返回 `null`，前端显示 `—`。
- 不使用 0 表示“无数据”。

### 2.2 有效成绩

`status ∈ {SUBMITTED, TIMEOUT_SUBMITTED}` 且 `total_score` 非空。

---

## 3. `ScoreBucket` 字段

源码：`.../grade/dto/ScoreBucket.java`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `label` | String | `0-59%` / `60-69%` / `70-79%` / `80-89%` / `90-100%` |
| `min` | BigDecimal | 百分比下界（含） |
| `max` | BigDecimal | 百分比上界（不含；最后一段为 100 含） |
| `count` | Integer | 该区间有效成绩人数 |

边界使用 `score×100` 与 `paperTotal×60/70/80/90` 比较，避免小数百分比误差。

---

## 4. `QuestionStatistics` 字段

源码：`.../grade/dto/QuestionStatistics.java`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `questionId` | Long | 题目 ID |
| `questionNo` | Integer | 题号，从 1 开始，按快照顺序 |
| `type` | String | `SINGLE` / `MULTIPLE` / `JUDGE` |
| `answeredCount` | Integer | 已交卷记录中该题答案非空的人数 |
| `correctCount` | Integer | 其中 `is_correct=1` 的人数 |
| `correctRate` | BigDecimal/null | 正确率 = 正确 / 答题人数 × 100；无人作答为 null |

**不包含**：题干、选项、标准答案、解析、学生答案、试卷快照。

---

## 5. 错误响应

| HTTP | 场景 | message |
| ---: | --- | --- |
| 400 | `examId` 类型错误 | 参数校验失败 |
| 401 | 未登录/Token 无效 | 由 `RestAuthenticationEntryPoint` 返回 |
| 403 | 学生访问 | 由 `RestAccessDeniedHandler` 返回 |
| 404 | 考试不存在 | `考试不存在` |
| 404 | 考试不属于当前教师 | `考试不存在`（不暴露存在性） |
| 500 | 快照 JSON 解析失败 | `试卷快照解析失败` |

---

## 6. 权限与数据边界

| 边界 | 实现 |
| --- | --- |
| 认证 | JWT |
| 角色 | `/api/exams/**` → `hasRole("TEACHER")` |
| 考试归属 | `exam.publisher_id == SecurityUtils.currentUserId()` |
| 前端权限参数 | 不接收 `publisherId` |
| 标准答案 | 统计响应无 `correctAnswer` |
| 解析 | 无 `analysis` |
| 学生答案 | 无 `studentAnswer` |
| 快照原文 | 无 `paperSnapshot` |
| 题干/选项 | 不返回，只返回题号、题型、人数、正确率 |
| 学生个人数据 | 不返回姓名、学号、单份成绩 |

---

## 7. 统计口径

### 7.1 概览

\[
avgScore = \frac{\sum validScore}{validCount}
\]

\[
passScore = paperTotalScore \times 0.60,\quad excellentScore = paperTotalScore \times 0.85
\]

\[
passRate = \frac{count(score \times 100 \ge paperTotal \times 60)}{validCount} \times 100
\]

\[
excellentRate = \frac{count(score \times 100 \ge paperTotal \times 85)}{validCount} \times 100
\]

- `validCount = 0` 时上述四项返回 `null`。
- 60 分在 100 分试卷中达到 60%，算及格；85 分及以上算优秀。

### 7.2 分布

\[
percent = \frac{score}{paperTotalScore} \times 100
\]

| 段 | 条件 |
| --- | --- |
| 0-59% | `percent < 60` |
| 60-69% | `60 ≤ percent < 70` |
| 70-79% | `70 ≤ percent < 80` |
| 80-89% | `80 ≤ percent < 90` |
| 90-100% | `percent ≥ 90` |

### 7.3 题目

\[
correctRate = \frac{correctCount}{answeredCount} \times 100
\]

- `answeredCount` 不含空白答案。
- `correctCount` 直接使用 `answer_record.is_correct`，多选沿用既有阅卷规则。
- `answeredCount = 0` 时 `correctRate = null`。

---

## 8. 调用示例

```bash
# 教师登录
curl -s -X POST http://127.0.0.1:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"teacher01","password":"<见 scripts/.env.local>"}'

# 查询统计
curl -s "http://127.0.0.1:8080/api/exams/25/statistics" \
  -H "Authorization: Bearer <token>"

# 学生访问（应 403）
curl -s -o /dev/null -w "%{http_code}\n" \
  "http://127.0.0.1:8080/api/exams/25/statistics" \
  -H "Authorization: Bearer <student_token>"

# 未登录（应 401）
curl -s -o /dev/null -w "%{http_code}\n" \
  "http://127.0.0.1:8080/api/exams/25/statistics"
```

---

## 9. 与既有接口的关系

- 复用 D3-A 的考试归属校验规则。
- 复用 `exam.paperSnapshot` 与 `answer_record.is_correct`，不重新阅卷。
- 不修改 `GET /api/exams/{examId}/records`、`/records/{recordId}` 的字段与行为。
- 不修改学生成绩接口；学生接口仍不返回答案。
- 统计 DTO 与成绩列表/详情 DTO 完全独立，避免把逐题答案混入统计。

---

## 10. 验收覆盖

`scripts/verify-day3b.ps1` 57 项断言覆盖：

- 正常统计、100 分制、60 分恰好及格；
- 平均/最高/最低/及格率/优秀率；
- 5 个分布区间与计数；
- 题目顺序、答题人数、正确人数、多选正确率、未答不计分母；
- 进行中考试与空考试；
- 401/403/404、他人考试、不存在考试；
- 禁用字段扫描、NaN/Infinity 扫描；
- 数据库记录数、平均/最高/最低、第 3 题答题/正确人数核对。

结果：57 / 57 PASS，详见 `docs/DAY_3_B_STATISTICS_TEST_REPORT.md`。
