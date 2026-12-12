# Day 3-D 实施报告：学生历史答题详情

## 1. 阶段信息

| 项 | 内容 |
|---|---|
| 项目 | 考易通 EasyExam |
| 阶段 | Day 3-D |
| 基线 | 代码 `6b525e3`，文档 `a7e6bab` |
| D3-D 代码提交 | `c5dc4fd`（文档提交见 `git log` 最新一条） |
| 前置阶段 | Day 3-A PASS、Day 3-B PASS、Day 3-C PASS |
| 实施日期 | 2026-12-12 |
| 结论 | **PASS（D3-D 核心功能）**；Day 2 回归保留既有 29/30 PARTIAL |

## 2. 目标与边界

本阶段实现：学生本人已交卷、自动阅卷完成、成绩开放后，查看本次考试的题目内容、题型、本人答案、标准答案、对错、本题得分、题目总分、解析和未作答状态。

严格保持以下边界：

- 不修改自动阅卷算法。
- 不修改学生考试核心流程、计时和超时规则。
- 不修改 D3-A 成绩查询语义、D3-B 统计口径、D3-C CSV 导出规则。
- 不引入人工阅卷、人工发布成绩工作流。
- 不新增数据库表或字段。
- 不引入新依赖。
- 不进入 Day 3-F。

## 3. 开发前审计结论

审计文档：`docs/DAY_3_D_PRE_IMPLEMENTATION_AUDIT.md`。

现有数据已足够支持答题详情：

| 数据 | 来源 |
|---|---|
| 题目顺序、题干、题型、选项 | `exam_record.paper_snapshot` |
| 标准答案、解析、题目分值 | `exam_record.paper_snapshot` |
| 学生答案、判题结果、本题得分 | `answer_record.answer/is_correct/score` |
| 试卷总分、学生总分、对/错/未答/题数 | `exam_record.total_score/correct_count/wrong_count/unanswered_count/question_count` |
| 交卷时间 | `exam_record.submit_time` |

现有 `StudentResult` 只有成绩汇总，`StudentExamPaper`/`StudentPaperQuestion` 只在答题过程中使用，刻意不返回标准答案和解析。为避免把答案字段混入进行中答题接口，本阶段新增独立只读接口，而不是扩展 `/result`。

任务书建议路径为 `/api/student/records/{recordId}/review`。项目现有学生接口统一使用 `/api/student/exam-records/{recordId}/...`，因此最终采用：

```text
GET /api/student/exam-records/{recordId}/review
```

没有创建两个语义相同的别名接口。

## 4. 后端实现

### 4.1 接口

| 项 | 内容 |
|---|---|
| 方法/路径 | `GET /api/student/exam-records/{recordId}/review` |
| 权限 | `STUDENT` |
| 身份来源 | JWT，当前登录学生 |
| 事务 | `@Transactional(readOnly = true)` |
| 成功 | HTTP 200，`ApiResponse<StudentReviewDetail>` |
| 不存在/他人记录 | HTTP 404，`考试记录不存在` |
| 进行中/阅卷未完成 | HTTP 409，`成绩尚未开放` |
| 教师调用 | HTTP 403 |
| 未登录 | HTTP 401 |

### 4.2 DTO

新增 `StudentReviewDetail`：

`recordId`、`examId`、`examTitle`、`studentName`、`totalScore`、`earnedScore`、`correctCount`、`wrongCount`、`unansweredCount`、`questionCount`、`submitTime`、`reviewStatus`、`questions`。

新增 `StudentReviewQuestion`：

`questionId`、`questionNo`、`questionType`、`questionContent`、`options`、`studentAnswer`、`correctAnswer`、`isCorrect`、`earnedScore`、`totalScore`、`analysis`、`answerStatus`。

DTO 均为专用响应对象，不直接返回 Entity，不返回 `paper_snapshot` 原始对象或 `answer_record` 原始对象。

### 4.3 查询与组装

`StudentExamService.review(recordId)`：

1. 从 JWT 取当前学生。
2. 使用 `id = recordId AND student_id = 当前学生` 查询，不使用前端传入的 `studentId`。
3. 记录不存在或属于他人，统一返回 404，避免泄露记录是否存在。
4. 校验成绩开放条件，不满足返回 409。
5. 按 `paper_snapshot` 原顺序遍历题目。
6. 从 `answer_record` 读取学生答案、`is_correct`、`score`。
7. 从快照读取标准答案、解析、题目分值、选项。
8. 组装逐题 DTO 和汇总 DTO。

不重新调用 `StudentAnswerGrader`，不重新计算分数；题目得分直接读取 `answer_record.score`。

### 4.4 成绩开放判断

项目当前没有独立 `review_status` 字段，也没有人工阅卷/人工发布成绩流程。正常交卷时 `gradeAndSubmit()` 在同一事务内写入交卷时间、状态和汇总字段。

`isReviewReady(record)` 的判断条件：

- 状态为 `SUBMITTED` 或 `TIMEOUT_SUBMITTED`；
- `submit_time`、`objective_score`、`total_score`、`correct_count`、`wrong_count`、`unanswered_count`、`question_count` 均非空。

满足以上条件视为自动阅卷完成、成绩已开放。已交卷但 `submit_time` 为空等异常记录返回 409，不返回答案。

### 4.5 逐题状态

| 场景 | `studentAnswer` | `isCorrect` | `earnedScore` | `answerStatus` |
|---|---|---|---|---|
| 答对 | 学生答案 | `true` | 阅卷得分 | `CORRECT` |
| 答错 | 学生答案 | `false` | 阅卷得分 | `WRONG` |
| 未作答 | 空字符串 | `null` | 0 | `UNANSWERED` |

未作答不伪造成答错；`isCorrect` 为 `null` 而不是 `false`。

单选题、多选题、判断题均使用已有阅卷结果。多选答案顺序由已有 `QuestionAnswerNormalizer` 在阅卷时处理，本阶段不重新判题。

## 5. 小程序前端

### 5.1 页面

新增：

- `pages/review/review.js`
- `pages/review/review.wxml`
- `pages/review/review.wxss`
- `pages/review/review.json`

页面结构：

- 成绩概览：考试名称、总分、实际得分、正确/错误/未答、交卷时间、开放状态。
- 逐题卡片：题号、题型、题干、选项、我的答案、正确答案、对错文字、本题得分/题目总分、解析。
- 选项高亮：`selected` 表示“我的选择”，`correct` 表示“正确答案”，同时显示文字标签，不只依赖颜色。
- 未作答：显示“未作答”，不伪造答错。

### 5.2 入口与请求

- `pages/result/result` 增加“查看答题详情”按钮，跳转 `/pages/review/review?recordId=...`。
- `app.json` 注册 `pages/review/review`。
- `utils/api.js` 增加 `getReview(recordId)`，复用统一请求封装和 JWT。

### 5.3 页面状态

页面已处理：

- 加载中。
- 加载失败（显示后端错误信息）。
- 无权访问（404 文案）。
- 成绩尚未开放（409 文案）。
- 正常展示。
- 题目数量为零或 `questions.length !== questionCount` 时显示数据不完整提示。

标准答案和解析只来自本次 review 接口响应，不写入前端静态配置、页面初始数据或本地缓存。

## 6. 变更文件

后端：

- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentReviewDetail.java`
- `easyexam-server/src/main/java/com/easyexam/student/dto/StudentReviewQuestion.java`
- `easyexam-server/src/main/java/com/easyexam/student/service/StudentExamService.java`
- `easyexam-server/src/main/java/com/easyexam/student/controller/StudentExamController.java`
- `easyexam-server/src/test/java/com/easyexam/student/dto/StudentDtoSecurityTest.java`
- `easyexam-server/src/test/java/com/easyexam/student/service/StudentReviewServiceTest.java`

小程序：

- `easyexam-miniprogram/pages/review/review.js`
- `easyexam-miniprogram/pages/review/review.wxml`
- `easyexam-miniprogram/pages/review/review.wxss`
- `easyexam-miniprogram/pages/review/review.json`
- `easyexam-miniprogram/pages/result/result.js`
- `easyexam-miniprogram/pages/result/result.wxml`
- `easyexam-miniprogram/app.json`
- `easyexam-miniprogram/utils/api.js`

测试与证据：

- `scripts/verify-day3d.ps1`
- `scripts/verify-day3d-ui.js`
- `docs/evidence/day3d-http.json`
- `docs/evidence/day3d-review-student01.json`
- `docs/evidence/day3d-review-student02.json`
- `docs/evidence/day3d-ui.json`
- `docs/evidence/day3d-*.png`

数据库：

- 无 DDL、无迁移、无新表、无新字段。

## 7. 验证结果

| 验证 | 结果 |
|---|---|
| 后端单测 | **42/42 PASS**（10 个测试套件；本阶段新增 6 个） |
| 真实 HTTP/权限/泄漏/只读 | **98/98 PASS**（`docs/evidence/day3d-http.json`） |
| 小程序真实页面 | **phase DONE**，10 个步骤，7 张截图（`docs/evidence/day3d-ui.json`） |
| D3-C HTTP/文件回归 | **43/43 PASS** |
| D3-C 页面下载回归 | **21/21 全 true** |
| D3-B 统计回归 | **57/57 PASS** |
| D3-A 成绩管理回归 | **46/46 PASS** |
| Day 2 核心回归 | **29/30**，既有重复交卷时间 +1 秒问题 |
| 数据库清理 | D3-D 测试 exam 54、记录 92–96、临时账号 prefix 已删除 |

Day 2 失败项：

```text
重复交卷幂等（成绩与交卷时间不变）
score=45 first=2026-12-12 18:35:50 second=2026-12-12 18:35:51
```

分数不变，交卷时间多 1 秒。根因与 Day 3-C 已记录的问题一致：首次交卷 `LocalDateTime` 含纳秒，JSON 截断后 MySQL `DATETIME(0)` 四舍五入到下一秒。本阶段未修改学生核心流程，未隐藏该问题。

## 8. 已知限制

1. 数据库没有独立 `review_status`。当前以“已交卷 + 交卷时间 + 汇总字段完整”判断成绩开放；这是对现有模型的兼容实现，不是新增人工阅卷状态。
2. 如果数据库被人工写入一条“状态已交卷、汇总字段齐全、但答题记录不完整”的异常记录，review 会按现有答题记录展示，可能显示未作答和 0 分。正常业务事务不会产生该状态。
3. UI 自动化真实验证覆盖正常详情和他人记录无权访问；409 未开放分支由真实 HTTP 验收覆盖，页面错误分支已实现但未单独截图。

## 9. 结论

D3-D 核心功能完成：

- 学生本人可查看已开放成绩的完整答题详情。
- 进行中、未开放、他人、不存在、教师越权均被后端拦截。
- 标准答案和解析只出现在 review 响应中。
- 原有学生答题、自动阅卷、D3-A/B/C 语义未被修改。
- 数据库无变更。

最终结论：**D3-D PASS**；Day 2 回归 **PARTIAL（29/30，既有时间精度问题）**。停在 D3-D 验收点，未进入 Day 3-F。

## 10. 复现命令

```powershell
# 后端单测
cd D:\vibe coding\EasyExam\easyexam-server
$env:JAVA_HOME='D:\jdk21'
D:\maven\apache-maven-3.9.16\bin\mvn.cmd -q test

# 真实 HTTP/权限/泄漏验收
cd D:\vibe coding\EasyExam
.\scripts\verify-day3d.ps1

# 小程序真实 UI 验收（需后端 8080、开发者工具自动化端口 9420）
$env:NODE_PATH='D:\vibe coding\EasyExam\logs\mp-auto\node_modules'
node .\scripts\verify-day3d-ui.js

# D3-C 页面下载回归（需前端 5173；脚本使用现有考试夹具）
node .\scripts\capture-day3c.js
```
