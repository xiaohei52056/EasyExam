# 考易通 EasyExam - Day 2 学生端 API 清单

基础地址：`http://localhost:8080`  
认证：`Authorization: Bearer <JWT>`  
响应：统一 `{ code, message, data }`  
角色：下列接口均要求 `ROLE_STUDENT`；教师访问 403，未登录/过期 401。

## 1. 认证

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/auth/login` | 学生登录，返回 JWT 与 `user.role=STUDENT` |
| GET | `/api/auth/me` | 当前登录用户 |
| POST | `/api/auth/logout` | 前端清理 Token |

## 2. 考试大厅与详情

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/student/exams` | 当前学生可见的已发布考试 |
| GET | `/api/student/exams/{examId}` | 考试详情，不含题目与答案 |

大厅状态：`NOT_STARTED`、`AVAILABLE`、`IN_PROGRESS`、`SUBMITTED`、`ENDED`。  
详情字段：`examId`、`title`、`paperTitle`、`subjectName`、`startTime`、`endTime`、`durationMinutes`、`totalScore`、`questionCount`、`state`、`recordId`、`deadline`、`remainingSeconds`、`description`、`serverTime`。

## 3. 考试记录与答题

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/student/exams/{examId}/start` | 开始考试，创建或返回同一 `exam_record` |
| GET | `/api/student/exam-records/{recordId}` | 恢复答题：题目快照 + 已保存答案 |
| PUT | `/api/student/exam-records/{recordId}/answers` | 批量保存答案，最多 100 题 |
| POST | `/api/student/exam-records/{recordId}/submit` | 交卷并自动阅卷 |
| GET | `/api/student/exam-records/{recordId}/result` | 查询本人成绩 |
| GET | `/api/student/history` | 本人已交卷历史，分页 |

保存请求：

```json
{
  "answers": [
    { "questionId": 6, "answer": "B" },
    { "questionId": 7, "answer": "A,C" },
    { "questionId": 8, "answer": "T" }
  ]
}
```

答题 DTO 字段：`questionId`、`type`、`content`、`options`、`score`、`sortOrder`、`selectedAnswer`、`answered`。  
**禁止字段**：`answer`、`correctAnswer`、`analysis`、`paperSnapshot`、`standardAnswer`、`referenceAnswer`。

## 4. 错误与边界

| HTTP | 场景 |
|---|---|
| 400 | 参数错误、重复题目、非快照题目、非法选项/判断格式 |
| 401 | 未登录、Token 失效或过期 |
| 403 | 教师访问学生接口 |
| 404 | 考试不存在、非本人考试记录、跨学生访问 |
| 409 | 考试未开始/已结束、已交卷、超时、重复开始已交卷 |
| 500 | 未预期服务端错误 |

## 5. 真实验证入口

```powershell
.\scripts\verify-day2-security.ps1
.\scripts\verify-day2-edge.ps1
.\scripts\verify-day2-db.ps1
```

证据：

- `docs/evidence/day2-security-evidence.md`
- `docs/evidence/day2-edge-evidence.md`
- `docs/evidence/day2-db-evidence.md`
