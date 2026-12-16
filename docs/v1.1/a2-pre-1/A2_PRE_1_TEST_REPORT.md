# 考易通 EasyExam V1.1 A2-PRE-1 测试报告

> 测试日期：2026-12-16
> 工程：`D:\vibe coding\EasyExam`
> 分支：`feature/v1.1-a2-student-exam`
> 隔离测试库：`easyexam_a2pre1_20261216d`（独立于开发库 `easyexam`，后者未被写入）
> 证据文件：`docs/evidence/v11-a2-pre-1/http-results.json`

---

## 1. 测试结论

| 测试层 | 结果 | 说明 |
|---|---|---|
| 后端 Maven 单元测试全量回归 | **PASS** | `mvn -q -DskipTests=false test` 退出码 0；27 个测试类，**200 tests，0 failures，0 errors，0 skipped** |
| 新增/扩展单测 | **PASS** | 5 个新测试类共 70 项；2 个既有测试类适配构造器后全部断言保留通过 |
| 隔离库真实 HTTP 验收 | **PASS** | 12/12 场景通过（T01–T12），基于重新打包 jar 与真实 MySQL 8 隔离库 |
| 数据库迁移 | **PASS（无需新增）** | 05/06 结构足够，未修改 01–06，未对开发库执行任何 DDL/DML |
| 旧 V1.0 兼容 | **PASS** | 旧记录 1 的 history/result/review 真实 HTTP 通过；旧测试未删未降 |
| 真实微信小程序 / Vue 页面 | **不适用** | 本阶段明确仅后端；未改前端代码 |

---

## 2. 单元测试明细

命令：`cd "D:\vibe coding\EasyExam\easyexam-server"; mvn -q -DskipTests=false test`（Java 17，Spring Boot 3.5.16，MyBatis-Plus 3.5.19；未引入 H2）。

### 2.1 新增测试类

| 测试类 | 数量 | 覆盖重点 |
|---|---|---|
| `StudentAnswerSaveRequestJsonTest` | 5 | 七题型字段反序列化；顶层/条目嵌套未知字段拒绝；`score/correctAnswer/gradingStatus/gradedBy/isCorrect` 拒绝；旧 `{questionId, answer}` payload 兼容 |
| `FillAnswerGraderTest` | 19 | 全对/部分/全错/未答；3 种 `WhitespaceMode` × 2 种 `Scoring` 组合；Unicode 空白含 U+3000/NBSP；`ignoreCase`；NFKC；多 `acceptAnswers`；小数分值 HALF_UP；封顶；负分/缺配置 409；默认配置回退 |
| `StudentV11DtoSecurityTest` | 8 | 七题型安全投影；非法配置投影为 null；DTO 序列化不含 `SECRET_*`/`acceptAnswers`/`referenceAnswer`/`rubric`/`storedPath`/`"answer":`；旧构造器兼容 |
| `StudentExamServiceV11Test` | 27 | 新纯客观/含人工题 start 状态；`paper` 状态归一化；FILL 保存/非法/清空/缺配置；旧三题型回归；重复题/外题；SHORT/CODE/MEDIA 保存与非法输入；附件复用/他人/重复/类型/大小/200MB；混合人工题交卷脱敏；纯客观 FILL 发布部分分；未答 FILL；缺配置交卷 409；重复交卷幂等；超时人工题自动交卷；未发布 result/history 脱敏与 review 409；旧记录 review 兼容；跨学生 404 |
| `FileStorageServiceAttachmentTest` | 11 | 锁定本人 TEMP；非法 key 400；他人/不存在 404 同文案；DELETED/BOUND/已引用 409；sync 绑定/幂等/替换释放/**预校验失败不部分解绑**/重复 fileId 400/归属不符 409；clear 回退 TEMP；BOUND 删除 409；教师不可读 |
| **合计** | **70** | — |

### 2.2 既有测试适配（未删除、未降低断言）

| 测试类 | 适配内容 | 结果 |
|---|---|---|
| `StudentExamTimeoutTest` | 构造器注入 mock `FileStorageService`、`StudentQuestionConfigService` | 原 7 项全通过 |
| `StudentReviewServiceTest` | 同上 | 原 5 项全通过 |

> 除上述构造器适配外未修改既有测试断言；全量 200 项包含 A1-1、A1-2、A1-3 及 V1.0 全部回归（130 项既有 + 70 项新增）。

---

## 3. 隔离库真实 HTTP 验收

### 3.1 环境与步骤

1. 用本任务专用库名创建隔离库 `easyexam_a2pre1_20261216d`。
2. 按 `01_schema.sql → 02_seed.sql → 03_day1_migration.sql → 04_day2_migration.sql → 05_v11_question_types_and_grading.sql → 06_v11_file_storage.sql` 顺序初始化；03/04 中 `USE easyexam;` 仅在 `%TEMP%` 临时副本替换为测试库名，仓库脚本未改。
3. 载入临时种子 `logs/a2pre1-seed.sql`：题 101–107（七题型，含 `SECRET_*` 安全标记）、试卷 101/102、考试 101（七题型混合，3 道人工题，总分 50）与 102（纯客观 SINGLE 20 + FILL 20 PER_BLANK，总分 40）；旧 record 1 保持完整。
4. `mvn -q -DskipTests package` 重新打包，以环境变量连接隔离库、本地文件存储启动 `easyexam-server-0.1.0-SNAPSHOT.jar` 于 `http://127.0.0.1:8080`。
5. 执行 `node scripts/verify-v11-a2-pre-1.js`（Node v22.23.2），结果写入 `docs/evidence/v11-a2-pre-1/http-results.json`。

> 首次运行 9/12 通过，3 项失败均为脚本自身问题（MySQL CLI 输出 `\r` 未清理导致字段比较失败、答卷 review 字段名笔误 `type` 应为 `questionType`），并因首次运行已消耗一次性状态需重置隔离库。修正脚本后新建隔离库 `...d` 并重新启动后端，全量 12/12 通过，未修改业务代码绕过失败。

### 3.2 结果明细（T01–T12）

| 编号 | 场景 | 结果 | 关键证据 |
|---|---|---|---|
| T01 | 学生/教师真实登录与角色边界 | PASS | teacher01/student01/student02 登录成功；教师访问学生接口 403 |
| T02 | 旧 V1.0 考试历史、成绩与详情兼容 | PASS | 旧记录总分 80、`releaseStatus=PUBLISHED`、review 5 题 |
| T03 | 七题型读取/开始、DTO 白名单、初始发布状态 | PASS | record=2；7 题型齐全；DB `[PENDING_MANUAL, NOT_READY, NULL, 0.00]`；题目状态客观 `AUTO_GRADED` / 人工 `PENDING_MANUAL` |
| T04 | 学生不能读取/修改他人记录 | PASS | paper/result/review/save 均 404 |
| T05 | 七题型保存落库 + MEDIA 绑定 TEMP→BOUND | PASS | answered=7；`answer_attachment=[106, 11, BOUND, 2, 106, 2]`；回显附件元数据不含存储路径 |
| T06 | 非法答案受控 400 且不破坏已存答案 | PASS | 12 类非法请求全部 400（字段混用/未知字段 score/重复空号/越界空号/顶层 totalScore/SHORT 附件/CODE 禁语言/MEDIA 无附件或重复 key 等）；原 FILL 答案与附件计数保持不变 |
| T07 | 跨学生绑定、附件读取/删除、替换策略 | PASS | 跨用户绑 key1 404；本人读 200/他人 404/教师 404；删已绑定 409；替换后旧 key1 `[TEMP,NULL,NULL]`，关联仅 key2 `[BOUND,2,106]` |
| T08 | 含人工题交卷、内部客观分、脱敏、review 409 | PASS | DB `[SUBMITTED,PENDING_MANUAL,NOT_READY,NULL,20.00,0.00,20.00,4,3,0]`；result `totalScore/objectiveScore/correctCount=null`；人工题行 `PENDING_MANUAL/0.00/0`；FILL 5.00/正确；review 409「成绩尚未开放」 |
| T09 | 纯客观 FILL+选择交卷、自动发布、部分分 | PASS | 开始态 `AUTO_COMPLETED/PUBLISHED`；总分 30.00、correct=1/wrong=1/unanswered=0；FILL 10.00/`is_correct=0`；`released_at == submit_time`；review 200 含 `blankResults` |
| T10 | 重复交卷幂等 | PASS | 两次提交均 40.00；前后 DB 行（含 `updated_at`）完全一致；answer_record 仍 2 行且分数不变 |
| T11 | 已交卷后保存锁定 | PASS | 409「本场考试已交卷，答案已锁定」 |
| T12 | 最终隔离库审计 | PASS | `exam_record` 汇总 `4/2/2`（总4、已交2、进行中2）；`file_object` 2 个（1 TEMP、1 BOUND），无开发库写入 |

---

## 4. 未覆盖面与说明

1. **真实 HTTP 并发交卷**：脚本 T10 仅顺序重复交卷；并发幂等已由单测覆盖（重复提交不重复写库），超时路径行锁由单测覆盖。未额外编写多线程 HTTP 并发脚本，建议后续在集成阶段补充压测。
2. **真实 HTTP 超时保存/自动交卷**：单测已覆盖超时后保存 409、超时自动交卷及人工题超时状态；HTTP 脚本未单独构造超时窗口（避免修改系统时间）。
3. **教师读取学生附件**：按任务书本阶段禁止，HTTP T07 验证为 404；A2-PRE-2 需新增授权策略与测试。
4. **CloudBase 真实连通**：本阶段使用本地文件存储验证，CloudBase 仍为 A1-2 契约/Fake 层，不在本阶段范围。
5. **小程序/Vue**：本阶段不改前端；小程序七题型页面留待 A2-1 及后续阶段。