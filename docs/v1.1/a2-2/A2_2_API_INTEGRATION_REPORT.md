# 考易通 EasyExam V1.1 A2-2 API 接入报告

- 后端基础：本机 `http://127.0.0.1:8080`，Spring Boot + MySQL；A2-2 **未修改任何后端 Java、SQL、POM、接口或数据库结构**，**未新增 API**。
- 前端请求层：直接复用 `easyexam-miniprogram/utils/api.js` 与 `utils/request.js`（统一 `Authorization`、10s 超时、401 清会话单次 `reLaunch`、统一错误对象 `statusCode/code/network/timeout/message`）。
- 本报告不记录任何账号密码、Token 或 `JWT_SECRET`；本地演示凭据仅保存在未入库的 `scripts/.env.local` 与测试账号约定中。

---

## 1. 接口使用清单

| 接口 | 方法 | 请求参数 / 体 | 使用位置 | 真实响应字段（A2-2 使用） |
|---|---|---|---|---|
| `/api/auth/login` | POST | `{username,password}` | 登录页（未改）；真实验收登录 | `token`、`user{id,username,realName,role}` |
| `/api/auth/me` | GET | 无（Bearer Token） | 首页/我的（未改）；HTTP 校验 | `id,username,realName,role` |
| `/api/student/exams` | GET | `page`（默认1）、`size`（前端固定20；后端夹取1..50）；无状态/关键词参数 | 大厅、独立分类页（经 `exam-browser` 统一调用）；首页/日历/学习中心沿用原调用 | `{page,size,total,records[]}`；record：`examId,title,paperTitle,subjectName,startTime,endTime,durationMinutes,totalScore,questionCount,examStatus,state,recordId,recordStatus,deadline,remainingSeconds,gradingStatus,releaseStatus` |
| `/api/student/exams/{examId}` | GET | path `examId` | 详情页、确认页 | `examId,title,description,paperTitle,subjectName,startTime,endTime,durationMinutes,totalScore,questionCount,examStatus,state,recordId,recordStatus,deadline,remainingSeconds,serverTime` |
| `/api/student/exams/{examId}/start` | POST | path `examId`；无请求体 | **仅确认页 `confirmStart()` 调用**；详情页不再直接调用 | `recordId,examId,examTitle,paperTitle,startTime,deadline,serverTime,remainingSeconds,questionCount,answeredCount,unansweredCount,totalScore,status,questions[]` |
| `/api/student/exam-records/{recordId}` | GET | path `recordId` | 既有 `answer` 页（未改）；确认开始成功后进入 | `StudentExamPaper` |
| `/api/student/exam-records/{recordId}/result` | GET | path `recordId` | 详情/确认已交卷仅读取发布状态；既有 `result` 页（未改） | `releaseStatus,gradingStatus,totalScore,objectiveScore,subjectiveScore,status` 等；未发布时分数与统计为 `null` |
| `/api/student/exam-records/{recordId}/review` | GET | path `recordId` | 既有 `review` 页（未改）；真实 UI 兼容验证 | `StudentReviewDetail`（5 题、80 分）；未发布返回 409「成绩尚未开放」 |
| `/api/student/history` | GET | `page,size` | 既有 `history` 页（未改）；真实 UI 兼容验证 | `PageResult<StudentResult>` |
| `/api/student/exam-records/{recordId}/submit` | POST | path `recordId` | 仅验收脚本用作**真实外部交卷**制造 409 冲突；产品页面未新增调用 | `StudentResult` |

接口契约依据：`docs/v1.1/a2-0/` 学生端 API 审计、`docs/v1.1/a2-pre-1/A2_PRE_1_API_CONTRACT.md` 与真实源码/真实响应；A2-2 没有改变 A2-PRE-1 已验收的发布状态安全与文件安全机制。

---

## 2. 关键字段与状态对齐

- 学生列表/详情响应只包含学生本人状态；**学生接口不返回标准答案**，确认页 start 成功后才由既有 `answer` 页拉取答题详情（A2-2 未改动）。
- 后端状态严格 5 种映射：
  - `NOT_STARTED` → 未开始 → 详情/确认禁用
  - `AVAILABLE` → 可参加 → 详情进确认；确认页调用 start
  - `IN_PROGRESS` → 进行中 → 详情进 answer（带真实 recordId）；确认页继续答题仍调用 start 恢复
  - `SUBMITTED` → 已交卷 → 读取既有 result 的发布状态；PUBLISHED 展示查看结果，否则展示待阅卷/待发布/成绩尚未开放，不显示分数
  - `ENDED` → 已结束 → 展示不可参加原因
- 时间规则：后端返回 `serverTime`、`deadline`、`remainingSeconds`；详情/确认页直接展示，不在前端计算或篡改权限；`deadline = min(startTime + durationMinutes, endTime)` 由后端判定。
- 分页规则：后端 `size` 限制 1..50；前端固定 `size=20`，依据真实 `total` 与已加载记录数决定 `hasMore`；所有分类计数和搜索结论附范围提示「仅基于已加载数据」。

---

## 3. 错误语义与前端映射

| 真实后端语义 | 前端处理位置 | 接入结果 |
|---|---|---|
| 401 未登录/无效/过期 Token | `utils/request.js` 统一清本地会话并单次 `reLaunch` 登录；新页面 `onLoad` 统一 `requireLogin()` | 真实 UI 无效 Token 401 后清会话跳登录，页面栈 `[login]`；并发 401 沿用 A2-1 已验收的请求层单次跳转保护机制（本轮未在真实 UI 另行制造并发 401） |
| 403 非学生访问学生接口（教师 Token） | 详情/确认错误态；确认页展示「无权访问该考试」；大厅错误态 | 真实 UI 用教师 Token 触发真实 403，受控展示，不泄露考试数据 |
| 404 考试不存在/不可见 | 详情 `buildLoadError` 不可重试；确认页受控 404 / 缺参数错误 | 真实 UI examId=999999 详情与确认、缺 examId 确认均受控 |
| 409 业务冲突 | 确认页 `classifyStartError` 按后端真实 message 细分 | 真实 UI：外部 HTTP 交卷 recordId=664 后，旧确认页点击继续答题触发 409「本场考试已交卷」，展示错误卡「无法开始考试」；再次 HTTP start 仍 409；点击重新核对恢复 SUBMITTED 已发布并进 result，无新记录 |
| 409 尚未开始/已结束 | 自动化 + 真实 HTTP 校验 | HTTP：examId=83 开考前 start 409「考试尚未开始」且不生成记录；既有已结束考试 start 409「考试已结束」 |
| 5xx | `classifyStartError` server 分支 + 重试入口；详情错误可重试 | 仅页面自动化 mock 覆盖；未在真实 UI 制造真实 5xx（如实记录，不宣称实测） |
| 断网/请求失败 | `error.network` → 确认页未确认错误态 + 显式重试/返回；列表错误态 + 重试；刷新失败保留旧数据 | 真实停止本机后端产生 ECONNREFUSED：大厅/确认/分类页错误态；重启后端后刷新恢复 |
| 请求超时 | `error.timeout` → 「网络连接超时，请检查网络后重试」，开始结果未确认，不自动跳转 | 真实本地 TCP 黑洞（`127.0.0.1:18080`）触发真实请求超时，从 reLaunch 起 12614ms 显示错误；还原配置后刷新恢复 |
| 成绩未开放 | result 200 + 分数字段 null；review 409「成绩尚未开放」 | 详情/确认仅用 `releaseStatus/gradingStatus` 展示状态，不展示分数；页面自动化覆盖未发布场景 |

---

## 4. 真实 HTTP 联调结果（`docs/evidence/v11-a2-2/http-a2-2.json`）

- 脚本：`scripts/verify-v11-a2-2-http.js`；连接真实 `http://127.0.0.1:8080` 与真实 MySQL 数据。
- 结果：**PASS，18/18 checks**。覆盖：
  1. 学生账号真实登录成功；
  2. 教师账号真实登录成功（仅用于角色权限验证，凭据不写入证据）；
  3. 学生 `/api/auth/me` 返回真实用户；
  4. 通过教师真实接口创建并发布验收考试数据；
  5. 学生列表真实分页 `total` 与首屏排序正确；
  6. 首屏分类/搜索数据包含真实 `AVAILABLE` 与既有 `SUBMITTED/ENDED` 考试；
  7. 真实分页可加载到未开始考试（`NOT_STARTED` 位于靠后页，证明分页真实性）；
  8. `GET /api/student/exams/{id}` 返回未开始真实详情且不泄露答案；
  9. 开考前真实 start 返回 409「考试尚未开始」且不生成记录；
  10. 冲突验收考试初始真实状态为 `AVAILABLE`；
  11. 可参加验收考试详情字段真实完整（课程/试卷/时间/时长/总分/题量/服务端时间）；
  12. 既有 `SUBMITTED` 考试真实结果接口返回发布状态；
  13. 已结束考试真实 start 返回 409「考试已结束」；
  14. 不存在考试详情返回 404 受控错误；
  15. 未携带 Token 访问学生接口返回 401；
  16. 无效 Token 返回 401；
  17. 教师 Token 访问学生接口返回 403（角色权限真实校验）；
  18. 学生分页 `size` 由后端限制到 1..50（`size=100` 返回 `size=50`）。

### 4.1 通过真实接口创建的验收数据（`test-data.json`）

| 别名 | examId | 名称 | 开考时间 | 截止时间 | 时长 | 用途与最终状态 |
|---|---|---|---|---|---|---|
| 未开始 | 83 | A2-2 未开始验收考试 | 2026-12-18 09:00:00 | 2026-12-18 11:00:00 | 60 分钟 | 开考 409、未开始详情/确认禁用、靠后分页；全程未开始 |
| 冲突 | 84 | A2-2 冲突验收考试 | 2026-12-09 07:00:00 | 2026-12-31 23:59:00 | 60 分钟 | 可参加→真实 UI 点击开始→外部 HTTP 交卷制造 409；最终 `SUBMITTED`，recordId=664，成绩已发布（0 分） |
| 可参加 | 85 | A2-2 可参加验收考试 | 2026-12-09 08:00:00 | 2026-12-31 23:59:00 | 90 分钟 | 可参加→详情→确认→真实开始→answer；最终 `IN_PROGRESS`，recordId=663，答题截止 2026-12-16 19:15:55（证据采集时未过期） |

> 注意：`verify-v11-a2-2-http.js` 依赖 83/84/85 初始状态（尤其 84/85 尚未开始记录），在 83/84/85 已变更后不要随意重跑；证据以已落盘的 `http-a2-2.json` 与 `test-data.json` 为准。

---

## 5. 接入结论

A2-2 全部页面均通过既有统一请求层访问真实后端接口；列表、详情、确认开始、状态刷新、成绩发布状态读取和异常分支均使用真实字段与真实错误语义。未新增接口、未改后端、未在学生端引入标准答案或客户端成绩计算。