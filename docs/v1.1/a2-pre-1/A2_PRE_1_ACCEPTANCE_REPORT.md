# 考易通 EasyExam V1.1 A2-PRE-1 最终验收报告

> 阶段：V1.1 A2-PRE-1 学生端七题型后端基础能力
> 验收日期：2026-12-16
> 工程路径：`D:\vibe coding\EasyExam`
> 基线提交：`c23ec594c2e5d2f663b784dd6725de05e2610c62`（A2-0）
> 分支：`feature/v1.1-a2-student-exam`
> 阶段结论：**PASS**（本阶段完成后停止，未进入 A2-1）

---

## 1. 阶段目标完成情况

| 任务书要求 | 状态 | 证据 |
|---|---|---|
| 修复 `release_status` 默认 PUBLISHED 风险 | PASS | 应用层显式赋值；HTTP T03/T08/T09；`A2_PRE_1_RELEASE_STATE_SECURITY.md` |
| 学生端七题型 DTO 扩展 + 安全白名单 | PASS | `StudentPaperQuestion` 等；`StudentV11DtoSecurityTest` 8 项；HTTP T03 |
| 统一答案保存协议（兼容旧三题型、拒绝未知字段） | PASS | `StudentAnswerSaveRequest`；`StudentAnswerSaveRequestJsonTest` 5 项；HTTP T06 |
| FILL 自动判分 | PASS | `FillAnswerGrader`；`FillAnswerGraderTest` 19 项；HTTP T08/T09 |
| SHORT/MEDIA/CODE 保存待人工阅卷 | PASS | `StudentExamServiceV11Test`；HTTP T03/T05/T08 |
| MEDIA 附件绑定、权限与替换策略 | PASS | `FileStorageService`；`FileStorageServiceAttachmentTest` 11 项；HTTP T05/T07 |
| 未发布成绩脱敏与旧考试兼容 | PASS | HTTP T02/T08/T09/T10；单测；`StudentResult`/`StudentReviewDetail` |
| 不新增迁移 / 不改 01–06 | PASS | 未新增迁移文件；05/06 字段满足 |
| 仅后端，禁做页面/教师阅卷/A2-1 | PASS | 改动均在后端与测试/文档；未改 Vue/小程序；未实现教师人工打分/读附件 |

---

## 2. 修改文件清单

### 2.1 主代码（13 修改 + 4 新增）

修改：
- `easyexam-server/src/main/java/com/easyexam/student/service/StudentExamService.java`
- `easyexam-server/src/main/java/com/easyexam/student/service/StudentAnswerGrader.java`
- `easyexam-server/src/main/java/com/easyexam/student/entity/AnswerRecord.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentAnswerSaveRequest.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentSavedAnswer.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentPaperQuestion.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentResult.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentExamSummary.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentReviewDetail.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentReviewQuestion.java`
- `easyexam-server/src/main/java/com/easyexam/file/mapper/AnswerAttachmentMapper.java`
- `easyexam-server/src/main/java/com/easyexam/file/mapper/FileObjectMapper.java`
- `easyexam-server/src/main/java/com/easyexam/file/service/FileStorageService.java`

新增：
- `easyexam-server/src/main/java/com/easyexam/student/service/FillAnswerGrader.java`
- `easyexam-server/src/main/java/com/easyexam/student/service/StudentQuestionConfigService.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentAttachmentView.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentFillBlankResult.java`

### 2.2 测试与脚本（2 修改 + 5 新增 + 1 脚本）

修改：`student/service/StudentExamTimeoutTest.java`、`student/service/StudentReviewServiceTest.java`
新增：`student/dto/StudentAnswerSaveRequestJsonTest.java`、`student/dto/StudentV11DtoSecurityTest.java`、`student/service/FillAnswerGraderTest.java`、`student/service/StudentExamServiceV11Test.java`、`file/service/FileStorageServiceAttachmentTest.java`
脚本：`scripts/verify-v11-a2-pre-1.js`

### 2.3 文档与证据

- `docs/v1.1/a2-pre-1/` 下 7 份交付文档 + 本验收报告；
- `docs/evidence/v11-a2-pre-1/http-results.json`。

---

## 3. 新增接口清单

**本阶段无新增 HTTP 端点。**

扩展的既有端点（9 个学生端点中 8 个有 DTO/协议/行为变化）：
1. `GET /api/student/exams`：摘要新增 `gradingStatus/releaseStatus`。
2. `POST /api/student/exams/{examId}/start`：返回七题型扩展 DTO，显式初始化安全状态。
3. `GET /api/student/exam-records/{recordId}`：七题型 DTO；纠正不安全进行中状态。
4. `PUT /api/student/exam-records/{recordId}/answers`：七题型保存协议、未知字段拒绝、MEDIA 绑定。
5. `POST /api/student/exam-records/{recordId}/submit`：FILL 判分、人工题待阅卷、安全发布、幂等。
6. `GET /api/student/exam-records/{recordId}/result`：未发布分数/计数 `null`。
7. `GET /api/student/exam-records/{recordId}/review`：未发布 409「成绩尚未开放」；已发布扩展七题型详情。
8. `GET /api/student/history`：未发布分数/计数 `null`。

未变签名：`GET /api/student/exams/{examId}`、文件上传/下载/删除端点（内部绑定行为增强）。详见 `A2_PRE_1_API_CONTRACT.md`。

---

## 4. 七题型能力矩阵

| 能力 | SINGLE | MULTIPLE | JUDGE | FILL | SHORT | MEDIA | CODE |
|---|---|---|---|---|---|---|---|
| 学生 DTO 安全白名单 | ✅ | ✅ | ✅ | ✅ 无 acceptAnswers | ✅ 无参考答案 | ✅ 无存储路径 | ✅ 无参考答案/隐藏用例 |
| 保存字段 | `answer` | `answer` | `answer` | `answerJson.blanks[]` | `answerText` | `answerText + attachmentKeys` | `answerJson.language + answerText` |
| 字段冲突/未知字段拒绝 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 自动判分 | ✅ | ✅ | ✅ | ✅ ALL_OR_NOTHING / PER_BLANK | ❌ 待人工 | ❌ 待人工 | ❌ 待人工 |
| 交卷后题目状态 | AUTO_GRADED | AUTO_GRADED | AUTO_GRADED | AUTO_GRADED | PENDING_MANUAL | PENDING_MANUAL | PENDING_MANUAL |
| 纯客观自动发布 | ✅ | ✅ | ✅ | ✅ | — | — | — |
| 含人工题不提前发布 | — | — | — | — | ✅ | ✅ | ✅ |
| 附件能力 | — | — | — | — | — | ✅ 绑定/复用/替换/配额/删除保护 | — |
| 已发布 review 详情 | ✅ | ✅ | ✅ | ✅ blankResults | ✅ 文本/状态 | ✅ 安全附件视图 | ✅ 语言/代码文本 |

---

## 5. 成绩发布安全修复证据

- 风险根因：DB `exam_record.release_status DEFAULT 'PUBLISHED'` 且原 `start()` 未显式赋值。
- 修复：`start()` 与恢复路径显式写 `grading_status/release_status/released_at/released_by/subjective_score`；交卷路径按是否含人工题决定发布/待阅卷；查询路径以 `releaseStatus` 为门禁。
- 证据：
  - 单测 `StudentExamServiceV11Test`（新纯客观/含人工题 start、paper 归一化、交卷、超时、旧兼容、脱敏、review 409 等 27 项）。
  - 真实 HTTP T03：含人工题开始 DB `[PENDING_MANUAL, NOT_READY, NULL, 0.00]`。
  - 真实 HTTP T08：交卷后 DB `PENDING_MANUAL/NOT_READY/released_at NULL`，内部客观分 20.00；result/history 分数计数 null；review 409。
  - 真实 HTTP T09：纯客观开始 `AUTO_COMPLETED/PUBLISHED`；交卷 `released_at == submit_time`；总分 30.00，FILL 部分分 10.00。
  - 真实 HTTP T10：重复交卷 DB 行（含 `updated_at`）完全不变。

---

## 6. FILL 判分测试结果

- `FillAnswerGraderTest` 19 项全部通过（覆盖全对/部分/全错/未答/空串、TRIM_COLLAPSE/TRIM/EXACT × ALL_OR_NOTHING/PER_BLANK、U+3000/NBSP/Unicode 空白、大小写、NFKC、多 acceptAnswers、小数 HALF_UP、封顶、负分与缺配置 409、默认配置）。
- HTTP T08：FILL 原始空白+大小写差异规范化后全对，得 5.00、`is_correct=1`。
- HTTP T09：PER_BLANK 两空对一空得 10.00、`is_correct=0`；review `blankResults` 正确标记逐空对错。
- 配置异常：409 受控错误，不静默 0 分、不映射旧题型。

---

## 7. 附件绑定与权限测试结果

- 单测 `FileStorageServiceAttachmentTest` 11 项全部通过（锁定/归属/状态/预检回滚/幂等/替换释放/清除/删除保护/教师不可读）。
- HTTP T05：MEDIA 绑定 TEMP→BOUND，`answer_attachment` 关联正确，回显附件视图无存储路径。
- HTTP T07：跨学生绑 key 404；本人读 200、他人 404、教师 404；删已绑定 409；替换后旧文件回退 `[TEMP, NULL, NULL]` 且仍本人可读、新绑定不可删、旧文件物理记录保留。
- 关键修复证据：`FileObjectMapper.releaseBindingToTemp` 显式 SQL 清空 `bound_*`，HTTP DB 断言 `oldFileRow=[TEMP,NULL,NULL]`；`AnswerRecord` 更新策略确保仅附件保存时清空旧 `answer_text`。

---

## 8. 旧考试兼容结果

- HTTP T02：旧 V1.0 记录 1 的 history/result/review 正常访问，`releaseStatus=PUBLISHED`、总分 80、review 5 题。
- 单测：旧三题型保存/交卷/判分回归通过；旧快照无 `answerConfig` 不映射 FILL；旧记录 `releaseStatus=null` 且无人工题按已发布兼容。
- 既有测试仅适配新增构造器依赖，未删除测试或降低断言；全量 200 项通过。

---

## 9. 真实 HTTP 测试结果

- 隔离库：`easyexam_a2pre1_20261216d`（01→06 正确顺序 + 七题型种子）；后端 jar 于 `127.0.0.1:8080` 运行连接该库。
- 脚本：`node scripts/verify-v11-a2-pre-1.js`（Node v22.23.2）。
- 结果：**TOTAL 12 / PASS 12 / FAIL 0**；证据 `docs/evidence/v11-a2-pre-1/http-results.json`。
- 首轮 9/12 的 3 项失败均为脚本解析问题（\r 未清理、字段名笔误），修正脚本并重置隔离库后全通过，未修改业务代码规避。

---

## 10. 数据库迁移情况

- **无新增迁移**；未修改 01–06 文件。
- 沿用字段：`exam_record.grading_status/release_status/subjective_score/released_at/released_by`、`answer_record.answer_text/answer_json/grading_status/score/is_correct`、`file_object`、`answer_attachment`。
- 开发库 `easyexam` 未写入；所有真实运行验证仅使用隔离库。

---

## 11. Git 提交记录

基线 `c23ec59 docs: complete v1.1 a2-0 student audit` 之后的功能提交：

| 提交 | 说明 |
|---|---|
| `c058b30` | `feat: bind media attachments to answer records` |
| `a9600ef` | `feat: extend student question and answer contracts` |
| `d51ad7b` | `feat: implement fill answer grading` |
| `80e6d3b` | `feat: support v1.1 student answer protocol and safe release states` |
| `2010a46` | `test: add v1.1 student answer security coverage` |
| 本报告所在提交 | `docs: complete v1.1 a2 pre 1 acceptance`（最终 HEAD，见 `git log -8 --oneline`） |

> 按任务“建议”做功能拆分：状态安全与答案协议同处 `StudentExamService` 一个大文件，为避免拆分同一文件造成不可编译的中间提交，合并为单个 `feat` 提交；其余按附件、DTO 合约、FILL 核心、测试、文档拆分。

---

## 12. 工作区状态与停止条件

- 最终 `git status --short --branch`：clean（仅分支行）。
- 最终 `git log -8 --oneline` 由执行人收尾命令输出并记录在交付说明中。
- 运行中的测试后端进程已停止；隔离库与临时种子属于本任务运行环境，未触碰开发库。
- **本阶段到此停止，不进入 A2-1。**

---

## 13. 未完成事项与风险

| 项 | 性质 | 说明 / 后续 |
|---|---|---|
| 教师人工阅卷接口与成绩发布闭环 | 任务书明确排除 | 留 A2-PRE-2：人工打分、subjective_score 更新、发布后解锁 review |
| 教师读取学生附件授权 | 任务书明确保留 | A2-PRE-2 新增策略；当前教师读返回 404 已验证 |
| 小程序七题型页面/答题卡/倒计时 | 任务书明确排除 | 留 A2-1 及后续，基于本阶段 API 合约 |
| 真实 HTTP 并发交卷压测 | 未单独脚本化 | 已有重复交卷 HTTP 验证与锁/幂等单测；建议集成阶段补并发 HTTP 验证 |
| 真实 HTTP 超时窗口验证 | 未单独脚本化 | 单测已覆盖超时保存 409 与自动交卷；避免改系统时间 |
| `exam_record.release_status` DB 默认值仍为 PUBLISHED | 已知设计取舍 | 未新增迁移，依赖所有新建路径应用层显式赋值；后续若新增创建路径必须遵守并加测试 |
| 含人工题 `start` 即写 `PENDING_MANUAL` | 与 A0 文档描述差异 | 按任务书 4.1 执行；表示整场待人工阅卷，不影响 IN_PROGRESS 作答 |
| 未发布结果 `result/history` 返回 200+掩码 | 任务书允许的统一受控策略 | `review` 明确 409；前端需按 `releaseStatus` 渲染“待阅卷/待发布” |
| `logs/a2pre1-seed.sql` 与隔离库 | 运行期临时资产 | 未纳入 Git，不影响仓库 clean；不触碰开发库 |