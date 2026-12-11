# Day 1 API 验证证据

采集时间：2026-12-11 18:06:25

说明：所有请求均发往本地真实 Spring Boot（8080）与 MySQL；未记录密码、Token 或 JWT 密钥。

| 检查项 | HTTP | 结果摘要 |
|---|---:|---|
| 教师登录 | 200 | role=TEACHER, expiresIn=7200 |
| 错误密码登录 | 401 | 应拒绝 |
| 携带 Token 查询 me | 200 | 当前教师身份 |
| 无 Token 查询课程 | 401 | 应拒绝 |
| 过期 Token 查询课程 | 401 | 应拒绝 |
| 学生 Token 查询教师课程 | 403 | 应拒绝 |
| 教师 Token 查询学生区域 | 403 | 应拒绝 |
| 教师课程列表 | 200 | total=2, records=3:DAY1-CORE-001, 1:VUE-MP-001 |
| 教师题库（课程 3） | 200 | total=4, ids=10, 8, 7, 6 |
| 教师试卷列表 | 200 | total=2 |
| 试卷 2 详情 | 200 | DAY1-D 核心闭环试卷（已更新）, totalScore=45, questionCount=4, status=PUBLISHED |
| 教师考试列表 | 200 | total=3, publishedIds=2, 1 |
| 考试 2 详情 | 200 | DAY1-E 核心闭环考试, status=PUBLISHED, hasSnapshot=True, totalScore=45, questionCount=4 |
| 学生 Token 查询教师考试 | 403 | 应拒绝 |

## 复现方式

```powershell
.\scripts\verify-day1.ps1
```
