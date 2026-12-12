# Day 3-F 安全验收报告

## 1. 结论

**PASS。**

Day 3-F 安全边界最终复核 **22/22 PASS**；D3-D 原有 HTTP/权限/泄漏/只读验收 **98/98 PASS** 保持通过；D3-A 46/46、D3-B 57/57、D3-C 43/43 中的权限断言全部保持通过。

没有发现学生越权读取、标准答案泄漏、教师跨考试访问或敏感信息泄漏。

## 2. 学生端边界

| 检查 | 实际结果 |
|---|---|
| 学生查看他人成绩 | HTTP 404 |
| 学生查看他人答题详情 | HTTP 404 |
| 修改 `recordId` 越权 | HTTP 404 |
| 成绩接口携带他人 `studentId` | HTTP 404 |
| 详情接口携带他人 `studentId` | HTTP 404 |
| 历史接口携带他人 `studentId` | HTTP 200，但只返回当前 JWT 学生记录 |
| 进行中恢复答题 | HTTP 200，响应无 `correctAnswer` / `analysis` / `isCorrect` / `earnedScore` |
| 进行中查看详情 | HTTP 409，无答案字段 |
| 进行中查询成绩 | HTTP 409，无判题字段 |
| 已交卷未阅卷查看详情 | HTTP 409，无答案字段 |
| 本人且成绩开放查看详情 | HTTP 200，允许返回标准答案和解析 |
| 匿名查看详情 | HTTP 401 |
| 教师调用学生详情 | HTTP 403 |

结论：

- 学生接口不信任前端 `studentId`，只使用 JWT 当前用户。
- 只有本人且成绩开放（`SUBMITTED` / `TIMEOUT_SUBMITTED` 且 `submit_time` 和汇总字段完整）的记录允许 review。
- 进行中、未阅卷统一 409，不返回题目答案或解析。

## 3. 教师端边界

| 检查 | 实际结果 |
|---|---|
| 其他教师查看成绩列表 | HTTP 404 |
| 其他教师导出 CSV | HTTP 404 |
| 其他教师查看统计 | HTTP 404 |
| 其他教师查看单条成绩详情 | HTTP 404 |
| 考试所有者查看成绩列表 | HTTP 200 |
| 考试所有者导出 CSV | HTTP 200 |
| 学生访问教师成绩接口 | HTTP 403 |
| 教师调用学生 review 接口 | HTTP 403 |

结论：教师接口按 `exam.publisher_id` 校验归属；修改 `examId` 不能跨教师访问；CSV 导出复用同一归属校验。

## 4. 数据响应泄漏扫描

扫描以下响应：

- 考试大厅
- 考试详情
- 开始考试
- 进行中恢复答题
- 自动保存
- 交卷前/后
- 学生成绩
- 历史考试
- 学生 review 成功响应
- 教师成绩列表
- 成绩统计
- CSV 导出

检查字段：

```text
correctAnswer / standardAnswer / referenceAnswer / answerKey
analysis
isCorrect
earnedScore
paperSnapshot
password / token / jwt / secret / Authorization
```

结果：

- 学生非 review 响应 0 命中答案/解析/判题字段。
- 进行中、未阅卷 409 响应 0 命中。
- 教师成绩列表和 CSV 0 命中密码、Token、密钥。
- 唯一允许出现 `correctAnswer`、`analysis`、`isCorrect`、`earnedScore` 的场景是本人且成绩开放的 review 200 响应。

## 5. CSV 安全

- 公式前缀在文本字段首个非空白字符处检测。
- 前导空格、Tab、换行后跟 `=` 均被转义。
- 505 行导出无公式注入残留。
- CSV 不包含标准答案、解析、学生逐题作答、快照原文、密码或 Token。

详见 `docs/DAY_3_F_FULL_REGRESSION_REPORT.md` 和 `docs/evidence/day3f-csv.json`。

## 6. 409 页面验收

真实小程序页面显示：

```text
无法查看答题详情
成绩尚未开放，暂不能查看答题详情
```

HTTP 接口返回 409：

```json
{"code":409,"message":"成绩尚未开放","data":null}
```

截图：`docs/evidence/day3f-review-409.png`
证据：`docs/evidence/day3f-ui-409.json`

## 7. 证据

- `docs/evidence/day3f-security.json`（22/22）
- `docs/evidence/day3f-final-day3d.json`（98/98）
- `docs/evidence/day3f-final-day3a.json`、`day3f-final-day3b.json`、`day3f-final-day3c.json`
- `docs/evidence/day3f-ui-409.json`

## 8. 结论

学生端、教师端和响应数据的边界均符合任务书。没有发现需要在本阶段修复的 P0 安全问题。
