# 考易通 EasyExam V1.1 / A2-5 执行前基线审计

> 本文件按 A2-5 开工基线（分支 `feature/v1.1-a2-student-exam`，HEAD `a0c6d35079abd42d294649d95e306b370af699ed`，工作区 clean）整理，记录执行前现状、缺口、约束与验证范围；原始任务与 A2-4 验收证据均保持只读。

## 1. 审计范围与只读基线

| 项 | 基线结果 |
|---|---|
| 工程根 | `D:\vibe coding\EasyExam` |
| Git 分支 / 开工 HEAD | `feature/v1.1-a2-student-exam` / `a0c6d35079abd42d294649d95e306b370af699ed` |
| 既有阶段 | V1.0、V1.1 A1-1–A1-3、A2-0、A2-PRE-1、A2-PRE-2、A2-1–A2-4 均已 PASS |
| 数据库脚本 | `database/01_schema.sql`–`07_v11_manual_grading_audit.sql`；A2-5 不新增迁移 |
| 后端版本 | `easyexam-server` Spring Boot 3.5.x / Java 17 编译目标；本机 JDK 21 |
| 小程序 | 微信原生小程序（WXML / WXSS / JavaScript），微信开发者工具 Stable 2.02.2609250 |
| 证据隔离 | `docs/evidence/v11-a2-3/`、`docs/evidence/v11-a2-4/`、`docs/v1.1/a2-3/`、`docs/v1.1/a2-4/` 只读，不被本阶段覆盖 |

## 2. A2-4 结束时的学生答题现状

| 能力 | A2-4 基线 | A2-5 缺口 |
|---|---|---|
| 七题型作答 | 答题页支持 SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE，及其服务端保存协议 | 无 |
| 答题卡 | 题号、已答/未答及基础状态、跳题 | 缺少「部分作答 / 已作答未保存 / 待完善 / 保存失败」等保存态；缺少本地待检查标记；图例不足 8 项 |
| 自动保存 | 防抖 + 串行 `PUT /answers` | 需要更强的旧响应防护、响应缺失回显保护、写入租约与可重试入口 |
| 考试恢复 | 页面重新进入后 `GET /records/{id}` 恢复服务端已保存答案 | 重启小程序后没有恢复入口；本地草稿缺少基于服务端答案的基线校验；题号/标记不保留 |
| MEDIA 附件 | 保存 `attachmentKeys` 并由服务端返回 `bound` 附件 | 恢复时需要严格丢弃本地临时路径，只接受服务端 `bound` 且有 `fileKey` 的附件 |
| 倒计时 | 基于 `remainingSeconds` 本地递减 | 需要服务端时钟校准、`deadline` 锚点、本地时钟回拨不延长，以及超时不重复交卷 |
| 超时交卷 | 后端在读取/保存/开始时自动 `gradeAndSubmit` | 发现真实后端缺陷：超时自动交卷后抛普通 `BusinessException` 触发 `@Transactional` 回滚，409 当次未持久化交卷 |
| 首页 | 学习数据与最近考试入口 | 缺少「继续未结束的考试」恢复卡片（小程序重启入口） |

## 3. 后端只读审计结论

- 学生端接口（A2-PRE-1/A2-PRE-2 既有）已具备：开始/恢复考试、保存答案、交卷、结果、历史、附件上传与删除；**A2-5 不新增接口、不新增字段/表**。
- 标准答案、评分规则、人工阅卷与发布规则不在 A2-5 修改范围。
- 唯一必要后端修改：`StudentExamService` 的 `start()`、`paper()`、`saveAnswers()` 三处在事务内触发超时自动交卷后，需要向客户端返回 409，同时**提交** `TIMEOUT_SUBMITTED` 及阅卷结果。原代码抛普通 `BusinessException` 会被默认事务回滚，导致「首次 409 后数据库仍未交卷」。A2-5 以最小变更新增 `ExamTimeoutSubmittedException` 并声明 `@Transactional(noRollbackFor = ExamTimeoutSubmittedException.class)`。
- 该修改不改变评分算法、不改变题量/分值、不新增数据库迁移，旧 `SUBMITTED` 与手工交卷路径保持原语义。

## 4. 前端只读审计结论

| 模块 | 处理方式 |
|---|---|
| `utils/answer-model.js` | 扩展七题型答题卡状态（`CARD_MARKS` 与 `cardStateOf`）、附件恢复过滤、`serverSerialized` 指纹与 `buildRestorePatch/applyRestorePatch/serializeServerComparable` |
| `utils/answer-saver.js` | 保留原防抖/串行/版本保护；补充 `canSend`、`onInFlightChange`、响应缺失回显保护、`retryPending()` |
| `utils/answer-session.js`（新增） | 版本化本地会话、草稿基线、当前题号、标记、活跃记录指针、同设备多页面写入租约 |
| `utils/auth.js` | `clearSession()` 时清理 A2-5 临时缓存 |
| `pages/answer/*` | 恢复流程、服务端时钟、答题卡/标记/跳题、租约、超时与 409 处理 |
| `pages/home/*` | `onShow` 时校验活跃记录并展示「继续未结束的考试」卡片 |

## 5. 约束与风险

1. **服务端答案优先**：本地草稿只在服务端答案指纹与草稿基线一致时才恢复为「未保存草稿」，否则丢弃本地旧数据。
2. **不信任本地时钟**：倒计时以服务端 `serverTime` + `deadline` 为准；本地回拨不延长；最终是否超时由后端判定。
3. **不泄漏标准答案**：学生试卷响应与结果响应仍走既有脱敏 DTO；A2-5 不新增答案字段给前端。
4. **证据可复核**：真实后端 8080 + MySQL + JWT、真实微信开发者工具 390×844 主流程与 375×667 / 430×932 / 768×1024 四档尺寸均需有 JSON 与截图证据，不写死结果、不以静态预览替代。
5. **旧测试契约冲突**：旧 A2-3 前端自动化脚本仍断言五态文案与旧 `answer-model` 行为；A2-5 新状态语义会使其部分断言失败，本阶段保留其失败证据并在测试报告说明，不篡改为 PASS。
6. **范围冻结**：不开发教师端、不修改题库/阅卷规则、不新增 P2 能力（AI 出题、监考、防作弊平台等）。

## 6. 执行前验收清单

- 七题型答题卡状态可区分「部分作答 / 已作答未保存 / 待完善 / 保存失败」等保存态与本地「已标记待检查」。
- 保存一致性：旧响应不覆盖新答案、缺失回显不伪装成功、可重试错误自动重试、400/409 不自动重试、网络恢复后可重试。
- 考试恢复：服务端优先、草稿基线匹配才恢复；当前题号/标记保留；小程序重启后首页可继续未结束考试。
- MEDIA：恢复只接受服务端已绑定附件，不出现本地临时路径污染。
- 倒计时：服务端时间偏移校准，重新进入不重置时长，超时只交卷一次并持久化。
- 兼容 V1.0/V1.1：Maven 全量、A2-PRE-1/A2-PRE-2/A2-3/A2-4 回归通过。
- 文档 11 份 + 证据目录齐全，Git 按功能拆分提交且工作区 clean。