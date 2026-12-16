# A2-5 接口与页面字段映射

## 1. 范围说明

A2-5 **不新增后端 HTTP 接口、不新增请求/响应 DTO 字段、不新增数据库表或迁移**。学生答题页与首页恢复卡片复用 A2-PRE-1/A2-PRE-2 与 A2-4 已有接口；唯一后端变更是超时自动交卷 409 的事务回滚修复（`ExamTimeoutSubmittedException` + `noRollbackFor`），接口路径与状态码语义保持不变。

## 2. 页面 → 接口映射

| 页面 / 触发 | 接口 | 方法 | 前端封装 | 关键响应字段 |
|---|---|---|---|---|
| 首页 `checkResumeExam()` | `/api/student/exam-records/{recordId}` | GET | `api.getRecord(recordId)` | `recordId`、`examId`、`examTitle`、`paperTitle`、`status`、`remainingSeconds`、`answeredCount`、`questionCount`、`deadline`、`serverTime`、`questions[]` |
| 答题页 `loadPaper()` / `resyncOnShow()` | `/api/student/exam-records/{recordId}` | GET | `api.getRecord(recordId)` | 同上 + 七题型 `questions[].savedAnswered`、`selectedAnswer`、`answerText`、`answerJson`、`attachments[]`、`answerConfig`（已脱敏） |
| 保存答案 `saver.flushOnce()` | `/api/student/exam-records/{recordId}/answers` | PUT | `api.saveAnswers(recordId, answers)` | `data.answers[]`：每题 `questionId`、`answered`、`selectedAnswer`、`answerText`、`answerJson`、`attachmentKeys`、`attachments[]`（服务端回显） |
| 手动/超时提交 `doSubmit()` | `/api/student/exam-records/{recordId}/submit` | POST | `api.submitExam(recordId)` | 成功返回交卷后的结果/状态；重复提交幂等；后端判定状态为 `SUBMITTED` 或 `TIMEOUT_SUBMITTED` |
| 交卷结果确认 / 跳转结果页 | `/api/student/exam-records/{recordId}/result` | GET | `api.getResult(recordId)` | `status`（`SUBMITTED`/`TIMEOUT_SUBMITTED` 等）、`totalScore`、`releasedAt`、待发布时为 `null` 字段（A2-4 约定） |
| MEDIA 上传 | `/api/files?kind=IMAGE|AUDIO|VIDEO|DOC` | POST (multipart) | `api.uploadFile(filePath, kind)` | `fileKey`、`kind`、状态 `TEMP` |
| MEDIA 解绑删除 | `/api/files/{fileKey}` | DELETE | `api.deleteFile(fileKey)` | 已绑定拒绝 409；临时/解绑成功 200 |
| 登录 / 登出 | `/api/auth/login` 等 | POST | 既有 auth 模块 | JWT（仅在内存/既有登录存储，不写入 A2-5 临时缓存） |

## 3. 答题页字段映射

### 3.1 服务端字段 → 归一化题目字段（`answer-model.js#normalizeQuestion`）

| 服务端字段 | 前端字段 | 用途 |
|---|---|---|
| `questionId` | `questionId` / `localId` | 题目标识与保存协议 |
| `type` | `type` | SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE |
| `options[]` | `options[{key,text,checked}]` | 选择/判断题 |
| `selectedAnswer` | `selectedAnswer` / `selectedKeys` | 已选答案 |
| `answerConfig` | `fillBlanks` / `shortMaxLength` / `codeLanguages` / `mediaConfig` 等 | 题型交互配置（不含标准答案） |
| `savedAnswered` | `savedAnswered` | **服务端事实**：是否已保存有效答案 |
| `fillPartial` | `fillPartial` | 服务端 FILL 是否部分作答 |
| `attachments[]` | `attachments[]` | 恢复为 `status:'bound'`（见 MEDIA 文档） |
| `marked` | `marked` | 本地标记（非服务端字段） |
| 无 | `saveState` / `saveReason` / `saveError` | A2-5 保存状态 |
| 无 | `serverSerialized` | A2-5 服务端答案指纹（仅前端计算） |
| 无 | `cardState` / `cardLabel` / `cardMark` | 由 `cardStateOf` 派生 |

### 3.2 保存请求条目（`buildSaveDraft`）

| 题型 | 请求字段 |
|---|---|
| SINGLE / JUDGE | `{ questionId, answer: "A" | "T" | "F" | "" }` |
| MULTIPLE | `{ questionId, answer: "A,B,C" }`（大写、去重、排序；空为 `""`） |
| FILL | `{ questionId, answerJson: { blanks: [{ no, value }] } }` |
| SHORT | `{ questionId, answerText }`（空为 `""`，超过上限本地 `blocked`） |
| MEDIA | `{ questionId, answerText, attachmentKeys: [fileKey...] }`（仅 `bound` 附件） |
| CODE | `{ questionId, answerJson: { language }, answerText }`（空代码清空语言） |

请求体整体为 `{ answers: [条目...] }`；与 A2-PRE-1/A2-PRE-2 后端契约一致，A2-5 未新增字段。

## 4. 错误码映射

| HTTP / 业务错误 | 触发场景 | 前端处理 |
|---|---|---|
| 401 | 未登录/JWT 过期 | 统一登录处理，不清理考试本地缓存 |
| 403 | 学生访问非本人记录/角色不符 | 答题页显示无权访问错误态并 `clearRecord`；保存/加载不重试 |
| 404 | 记录不存在、其他学生记录 | 答题页清除本地上下文并显示「考试记录不存在」 |
| 400 | 非法答案、附件配置不合法等 | 保存条目进入 `error`，显示服务端业务信息，不自动重试、不覆盖本地草稿内容 |
| 409（保存） | 已交卷 / 已超时自动交卷后继续保存 | 锁定答卷、清理临时数据、跳转结果页 |
| 409（加载记录） | 记录已交卷或已超时（含后端本次自动交卷） | 同上，跳转结果页 |
| 409（开始考试） | 未开始/已结束/未发布等 | 考试大厅/详情页既有处理；A2-5 未改 |
| 408 / 429 / 5xx / 网络 / 超时 | 临时故障 | 保存队列自动重试最多 2 次；网络恢复 `retryPending()`；加载显示网络异常 + 重试按钮 |
| `WRITER_LOST`（前端错误码） | 同设备另一页面实例接管租约 | 旧页面停止发送，显示「考试已在其他页面打开」并提供重新进入/接管入口 |
| `MISSING_SAVED_ITEM`（前端错误码） | 保存响缺少该题回显 | 该题转 `error`（保存失败），不伪装成功 |
| `RECORD_MISMATCH`（前端错误码） | 响应 recordId 与请求不一致 | 清理本地记录并显示受控错误 |

## 5. 后端超时事务映射（唯一后端变更）

| 场景 | 旧行为 | 新行为 |
|---|---|---|
| `start()` 命中已超时进行中记录 | 事务内自动交卷后抛 `BusinessException(409)` → 事务回滚，状态未落库 | 抛 `ExamTimeoutSubmittedException(409)`；`@Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)` 提交 `TIMEOUT_SUBMITTED` 与阅卷结果；响应仍为 409 |
| `paper()` 同上 | 同上 | 同上 |
| `saveAnswers()` 同上 | 同上 | 同上 |
| 正常手工交卷 / 未超时 | `gradeAndSubmit(..., false)` → `SUBMITTED` | 不变 |
| 重复提交 / 重复 GET 已超时记录 | 已交卷幂等返回 | 不变；不重复评分、不重复写记录 |

## 6. 数据库读写范围

| 表 | A2-5 相关操作 | 是否结构变更 |
|---|---|---|
| `exam_record` | 读取记录/状态/deadline/剩余时间；超时或提交时更新状态、成绩、`submit_time`；行锁防并发 | 否 |
| `answer_record` | `PUT /answers` 按题 upsert；恢复时读取已保存答案与附件绑定 | 否 |
| `question` / `paper_snapshot` | 学生端仅读取试卷快照与脱敏配置 | 否 |
| 附件绑定表（既有） | 绑定/解绑/查询本人附件；删除保护 | 否 |
| `sys_user` | 既有登录/角色校验 | 否 |

## 7. V1.0 / V1.1 兼容性

- V1.0 学生考试记录：只含单选/多选/判断，`answerConfig` 可为空；`normalizeQuestion` 对非 FILL/SHORT/MEDIA/CODE 不要求 `answerConfig`，`cardStateOf` 仍正确给出已答/未答/未保存状态。
- V1.1 七题型记录：A2-PRE-1/A2-PRE-2/A2-3/A2-4 契约不变；A2-5 真实 HTTP 回归（`regression-a2-3-http` 59/59、`regression-a2-4-http` 62/62、`regression-pre-2` 79/79、`regression-pre-1` 12/12）与 Maven 236 项测试全部通过。
- 未发布成绩仍由后端返回 `null` 分数，不在前端计算成绩，不在学生试卷响应返回标准答案。