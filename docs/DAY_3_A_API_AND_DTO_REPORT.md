# Day 3-A 接口与 DTO 说明

- 阶段：Day 3-A
- 代码提交：`914cba5`
- 权限：以下两个接口均要求 `TEACHER`，且考试必须属于当前登录教师
- 统一响应：`com.easyexam.common.ApiResponse<T>`，成功 `{"code":0,"message":"OK","data":...}`
- 分页响应：`com.easyexam.common.PageResult<T>`，字段 `page / size / total / records`

---

## 1. 接口清单

| 方法 | 路径 | 控制器方法 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/exams/{examId}/records` | `GradeController.list` | 教师查看本场考试成绩列表 |
| GET | `/api/exams/{examId}/records/{recordId}` | `GradeController.detail` | 教师查看单份答卷详情 |

源码：

- `easyexam-server/src/main/java/com/easyexam/grade/controller/GradeController.java`
- `easyexam-server/src/main/java/com/easyexam/grade/service/GradeService.java`

---

## 2. 成绩列表接口

### 2.1 请求

```
GET /api/exams/{examId}/records?page=1&size=10&keyword=&status=&minScore=&maxScore=&sortBy=&order=
Authorization: Bearer <teacher_token>
```

| 参数 | 位置 | 类型 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `examId` | path | Long | 是 | — | 考试 ID，必须是当前教师发布 |
| `page` | query | int | 否 | 1 | 页码，小于 1 按 1 处理 |
| `size` | query | int | 否 | 10 | 每页条数，范围 1～100 |
| `keyword` | query | string | 否 | — | 学生姓名/用户名模糊匹配，最长 50 字符 |
| `status` | query | string | 否 | 全部 | `IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED`；`ALL` 等同空 |
| `minScore` | query | decimal | 否 | — | 总分下限，不得为负 |
| `maxScore` | query | decimal | 否 | — | 总分上限，不得小于 `minScore` |
| `sortBy` | query | string | 否 | `submitTime` | `score` / `startTime` / `submitTime` |
| `order` | query | string | 否 | `desc` | `asc` / `desc` |

### 2.2 成功响应（真实数据，exam 22）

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
        "recordId": 23,
        "examId": 22,
        "examTitle": "DAY3-A 成绩验收考试A 153503",
        "studentId": 3,
        "studentName": "王同学",
        "studentUsername": "student02",
        "status": "SUBMITTED",
        "startTime": "2026-12-12 15:35:04",
        "deadline": "2026-12-12 16:35:04",
        "submitTime": "2026-12-12 15:35:04",
        "objectiveScore": 80.0,
        "totalScore": 80.0,
        "correctCount": 4,
        "wrongCount": 1,
        "unansweredCount": 0,
        "questionCount": 5
      },
      {
        "recordId": 22,
        "examId": 22,
        "examTitle": "DAY3-A 成绩验收考试A 153503",
        "studentId": 2,
        "studentName": "李同学",
        "studentUsername": "student01",
        "status": "SUBMITTED",
        "startTime": "2026-12-12 15:35:04",
        "deadline": "2026-12-12 16:35:04",
        "submitTime": "2026-12-12 15:35:04",
        "objectiveScore": 100.0,
        "totalScore": 100.0,
        "correctCount": 5,
        "wrongCount": 0,
        "unansweredCount": 0,
        "questionCount": 5
      }
    ]
  }
}
```

> 列表响应**不包含** `questions`、`correctAnswer`、`analysis`、`paperSnapshot`。

### 2.3 错误响应

| HTTP | code | 场景 | message |
| ---: | ---: | --- | --- |
| 400 | 400 | `status` 非法 | `交卷状态只能是 IN_PROGRESS、SUBMITTED 或 TIMEOUT_SUBMITTED` |
| 400 | 400 | `sortBy` 非法 | `排序字段只能是 score、submitTime 或 startTime` |
| 400 | 400 | 分数为负 | `分数区间不能为负数` |
| 400 | 400 | `minScore > maxScore` | `最低分不能大于最高分` |
| 400 | 400 | 关键字超长 | `搜索关键字不能超过 50 个字符` |
| 401 | — | 未登录/Token 无效 | 由 `RestAuthenticationEntryPoint` 返回 |
| 403 | — | 学生访问 | 由 `RestAccessDeniedHandler` 返回 |
| 404 | 404 | 考试不存在或不属于当前教师 | `考试不存在` |

---

## 3. 成绩详情接口

### 3.1 请求

```
GET /api/exams/{examId}/records/{recordId}
Authorization: Bearer <teacher_token>
```

| 参数 | 位置 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- | --- |
| `examId` | path | Long | 是 | 考试 ID，必须是当前教师发布 |
| `recordId` | path | Long | 是 | 考试记录 ID，必须属于该考试 |

### 3.2 成功响应（真实数据，record 23）

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "recordId": 23,
    "examId": 22,
    "examTitle": "DAY3-A 成绩验收考试A 153503",
    "paperId": 1,
    "paperTotalScore": 100.0,
    "studentId": 3,
    "studentName": "王同学",
    "studentUsername": "student02",
    "status": "SUBMITTED",
    "startTime": "2026-12-12 15:35:04",
    "deadline": "2026-12-12 16:35:04",
    "submitTime": "2026-12-12 15:35:04",
    "objectiveScore": 80.0,
    "totalScore": 80.0,
    "correctCount": 4,
    "wrongCount": 1,
    "unansweredCount": 0,
    "questionCount": 5,
    "questions": [
      {
        "questionId": 1,
        "type": "SINGLE",
        "content": "Vue 3 中用于创建响应式对象的 API 是？",
        "options": [
          {"key": "A", "text": "reactive()"},
          {"key": "B", "text": "ref()"},
          {"key": "C", "text": "computed()"},
          {"key": "D", "text": "watch()"}
        ],
        "studentAnswer": "A",
        "correctAnswer": "B",
        "isCorrect": false,
        "score": 0.00,
        "questionScore": 20.00,
        "sortOrder": 1,
        "analysis": "reactive() 用于创建对象类型的响应式数据；ref() 适合基本类型。"
      }
    ]
  }
}
```

> 为控制篇幅，`questions` 只展示 1 题；实际返回全部 5 题。

### 3.3 状态与字段语义

| status | `isCorrect` | `score` | 说明 |
| --- | --- | --- | --- |
| `SUBMITTED` | true/false | 实际得分 | 正常交卷并已阅卷 |
| `TIMEOUT_SUBMITTED` | true/false | 实际得分 | 超时自动交卷并已阅卷 |
| `IN_PROGRESS` | `null` | `null` | 未交卷，未阅卷；避免默认 0 分被误读 |

- `studentAnswer` 为空字符串表示未作答。
- `correctAnswer`/`analysis` 仅教师端详情返回。
- `paperTotalScore` 由 `paper_snapshot` 分值求和，不受试卷后续修改影响。

### 3.4 错误响应

| HTTP | 场景 | message |
| ---: | --- | --- |
| 404 | 考试不存在/不属于当前教师 | `考试不存在` |
| 404 | 记录不存在或 `record.examId != examId` | `考试记录不存在` |
| 500 | `paper_snapshot` 解析失败 | `试卷快照解析失败` |

---

## 4. DTO 定义

### 4.1 `ExamRecordView`（列表）

源码：`easyexam-server/src/main/java/com/easyexam/grade/dto/ExamRecordView.java`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `recordId` | Long | 考试记录 ID |
| `examId` | Long | 考试 ID |
| `examTitle` | String | 考试标题 |
| `studentId` | Long | 学生用户 ID |
| `studentName` | String | 学生姓名（空则用户名，兜底“未知学生”） |
| `studentUsername` | String | 学生登录名 |
| `status` | String | 交卷状态 |
| `startTime` | LocalDateTime | 开始时间 |
| `deadline` | LocalDateTime | 截止时间 |
| `submitTime` | LocalDateTime | 交卷时间（未交卷为 null） |
| `objectiveScore` | BigDecimal | 客观题得分 |
| `totalScore` | BigDecimal | 总分 |
| `correctCount` | Integer | 答对题数 |
| `wrongCount` | Integer | 答错题数 |
| `unansweredCount` | Integer | 未答题数 |
| `questionCount` | Integer | 题目总数 |

### 4.2 `ExamRecordDetail`（详情）

源码：`.../grade/dto/ExamRecordDetail.java`

在列表字段基础上增加：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `paperId` | Long | 试卷 ID |
| `paperTotalScore` | BigDecimal | 快照试卷总分 |
| `questions` | List\<ExamRecordQuestion\> | 逐题明细 |

### 4.3 `ExamRecordQuestion`（逐题）

源码：`.../grade/dto/ExamRecordQuestion.java`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `questionId` | Long | 题目 ID |
| `type` | String | `SINGLE` / `MULTIPLE` / `JUDGE` |
| `content` | String | 题干（来自快照） |
| `options` | List\<QuestionOption\> | 选项（`key`/`text`） |
| `studentAnswer` | String | 学生答案，未答为空串 |
| `correctAnswer` | String | 标准答案（仅教师端） |
| `isCorrect` | Boolean | 对错；未交卷为 null |
| `score` | BigDecimal | 本题得分；未交卷为 null |
| `questionScore` | BigDecimal | 本题分值 |
| `sortOrder` | Integer | 题目顺序 |
| `analysis` | String | 解析（可能为 null） |

### 4.4 `ExamStatistics` / `ScoreBucket`（D3-B 预留）

源码：`.../grade/dto/ExamStatistics.java`、`.../grade/dto/ScoreBucket.java`

- 本阶段只定义结构，**没有对应接口**。
- 字段：`examId`、`examTitle`、`paperTotalScore`、`recordCount`、`submittedCount`、`timeoutCount`、`inProgressCount`、`avgScore`、`maxScore`、`minScore`、`passRate`、`excellentRate`、`scoreBuckets`。
- D3-B 实现时应复用本阶段“按考试查记录”的服务方法，避免统计与列表口径漂移。

---

## 5. 安全边界

| 边界 | 实现 |
| --- | --- |
| 认证 | JWT（`Authorization: Bearer`），`JwtAuthenticationFilter` |
| 角色 | `/api/exams/**` → `hasRole("TEACHER")` |
| 考试归属 | `exam.publisher_id == SecurityUtils.currentUserId()` |
| 记录归属 | `record.examId == path examId` |
| 前端权限参数 | 不接受 `publisherId` 入参，教师 ID 只从认证上下文取 |
| 答案隔离 | 列表 DTO 无答案字段；详情仅教师路径可访问 |
| 逻辑删除 | MyBatis-Plus 自动过滤 `deleted=1` |

---

## 6. 调用示例

```bash
# 1. 教师登录
curl -s -X POST http://127.0.0.1:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"teacher01","password":"<见 scripts/.env.local>"}'

# 2. 成绩列表（按成绩降序）
curl -s "http://127.0.0.1:8080/api/exams/22/records?page=1&size=10&sortBy=score&order=desc" \
  -H "Authorization: Bearer <token>"

# 3. 姓名筛选 + 分数区间
curl -s "http://127.0.0.1:8080/api/exams/22/records?keyword=%E6%9D%8E&minScore=90&maxScore=100" \
  -H "Authorization: Bearer <token>"

# 4. 单份答卷详情
curl -s "http://127.0.0.1:8080/api/exams/22/records/22" \
  -H "Authorization: Bearer <token>"
```

> 密码不写入文档，统一从 `scripts/.env.local` 读取。

---

## 7. 接口测试覆盖

`scripts/verify-day3a.ps1` 共 46 项断言，覆盖：

- 列表：200、total、行数、姓名/用户名、无答案字段。
- 筛选：姓名、状态、分数区间。
- 排序：成绩升/降序。
- 分页：size=1 两页、记录不重复。
- 详情：逐题数、总分、满分、答案字段、答错统计。
- 状态：`IN_PROGRESS` 的 null 语义、`TIMEOUT_SUBMITTED` 的成绩与交卷时间。
- 权限：401 / 403 / 他人考试 404 / 不存在 404 / 记录不匹配 404。
- 参数：非法状态、倒置区间、非法排序字段均 400。

结果：46 / 46 PASS，详见 `docs/DAY_3_A_SECURITY_TEST_REPORT.md` 与 `docs/evidence/day3a-http.json`。
