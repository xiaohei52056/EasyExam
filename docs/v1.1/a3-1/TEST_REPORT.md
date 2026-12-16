# EasyExam V1.1 / A3-1 测试报告

- 测试日期：2026-12-17（Asia/Shanghai；证据 JSON 内 UTC 时间对应 2026-12-16 17:54 / 18:11）
- 工程目录：`D:\vibe coding\EasyExam`
- 分支：`feature/v1.1-a2-student-exam`
- 开工基线：`1e50a32d115167b6861fa2c984c61d0bbdadcb62`（A3-0 审计提交）
- 范围：仅教师端人工阅卷与成绩发布 UI 及展示联动；后端业务/迁移 01–07/学生端/核心依赖均未修改
- 结论：**PASS**（前端自动化、生产构建、后端全量回归、真实 HTTP + MySQL、真实浏览器全部通过）

## 1. 测试结果总览

| 测试项 | 命令/方式 | 结果 | 证据 |
|---|---|---|---|
| 前端自动化测试 | `npm run test`（Vitest） | **PASS**：10 个测试文件 / 86 tests 全部通过（既有 53 + 新增 33） | `frontend-test.log` |
| 前端生产构建 | `npm run build`（Vite 8.4.2） | **PASS**：2295 modules，3.09 s；仅有 >500 kB chunk 警告 | `frontend-build.log` |
| 后端全量回归 | `mvn test`（236 tests） | **PASS**：236 tests，0 failures，0 errors，0 skipped，BUILD SUCCESS | `maven-test.log` |
| 真实 HTTP + MySQL | `node scripts/verify-v11-a3-1-http.js` | **PASS 38/38** | `http-a3-1.json`、`a3-1-seed.sql` |
| 真实浏览器（Chrome CDP） | `node scripts/prepare-v11-a3-1-ui-fixture.js` + `node scripts/verify-v11-a3-1-ui.js` | **PASS 36/36**，16 张截图，2 个真实下载，0 控制台错误 | `browser-a3-1.json`、`ui-fixtures.json`、`screenshots/`、`ui-downloads/` |

## 2. 前端自动化测试

执行日志：`docs/evidence/v11-a3-1/frontend-test.log`

```
Test Files  10 passed (10)
Tests       86 passed (86)
Duration    108.72s
```

### 2.1 新增 7 个测试文件（33 tests）

| 测试文件 | 用例数 | 覆盖点 |
|---|---:|---|
| `src/domain/__tests__/grading.spec.js` | 14 | 7 类工作台状态映射与汇总、标签映射、空值/过程分遮蔽、旧数据兼容、评分校验边界（空/负数/超满分/三位小数/HTML/超长评语）、七题型答案格式化、answerConfig/answerJson 解析、人工/自动题状态、筛选参数映射、格式化函数 |
| `src/views/__tests__/GradingWorkbenchView.spec.js` | 3 | 真实接口加载、汇总卡片/状态列/课程截止时间、关键词与状态筛选、跳转答卷列表与发布中心、失败重试与空状态 |
| `src/views/__tests__/GradingRecordsView.spec.js` | 5 | 概览+答卷接口真实调用与空值语义、单份发布确认/成功刷新/失败弹窗错误、勾选批量仅 READY 逐份调用与逐项结果、整场批量 released/already/skipped 明细与错误保留、服务端筛选分页与失败重试 |
| `src/views/__tests__/GradingDetailView.spec.js` | 4 | 真实答卷加载、七题型导航、MEDIA 附件、CODE 只读复制、评分成功以后端响应为准/失败保留输入、READY 仅以后端字段为准、PUBLISHED 锁定全部控件、加载失败重试 |
| `src/components/grading/__tests__/MediaAttachmentPanel.spec.js` | 3 | 无附件空状态不发请求、图片/音频/视频/文档 Blob 加载与 ObjectURL 释放、失败提示与重新加载 |
| `src/views/__tests__/GradesView.spec.js` | 3 | 成绩列表未发布总分空值/旧数据兼容/阅卷与发布状态列、成绩详情七题型标签/READY 提示/只读明细/跳转阅卷、CSV 导出不携带阅卷/发布状态参数 |
| `src/components/__tests__/GradeStatisticsPanel.spec.js` | 1 | 统计口径说明、七题型标签与主观题“暂无正确率”ECharts 配置 |

既有测试文件 3 个共 53 tests 继续全部通过：`QuestionForm.spec.js` 13、`QuestionView.spec.js` 15、`questionForm.spec.js` 25。

### 2.2 任务书 9.1 覆盖映射

| 任务书要求 | 覆盖测试 |
|---|---|
| 阅卷工作台加载 | GradingWorkbenchView 用例 1–3；domain 汇总/状态 |
| 考试列表筛选 | GradingWorkbenchView 用例 2；domain 工作台状态 |
| 学生答卷列表 | GradingRecordsView 用例 1、5 |
| 逐题阅卷 | GradingDetailView 用例 1；domain 答案/配置解析 |
| SHORT 评分 | GradingDetailView 用例 2；domain 校验 |
| MEDIA 附件展示 | MediaAttachmentPanel 3 项；GradingDetailView 用例 1 |
| CODE 文本展示 | GradingDetailView 用例 1（只读文本、复制） |
| 评分保存成功 | GradingDetailView 用例 2 |
| 评分保存失败 | GradingDetailView 用例 2（保留输入、错误提示） |
| 防重复提交 | GradingDetailView 保存守卫；GradingRecordsView 发布按钮 loading/disabled |
| READY 状态展示 | GradingDetailView 用例 3；domain READY 判定 |
| 单份发布 | GradingRecordsView 用例 2 |
| 批量发布 | GradingRecordsView 用例 3、4 |
| 已发布锁定 | GradingDetailView 用例 3 |
| 未发布成绩空值 | domain 多项用例；GradesView 用例 1；GradingRecordsView 用例 1 |
| 旧成绩页面兼容 | GradesView 用例 1；domain 旧数据兼容 |

## 3. 前端生产构建

日志：`docs/evidence/v11-a3-1/frontend-build.log`

- `vite v8.4.2 building client environment for production...`
- 2295 modules transformed；`✓ built in 3.09s`
- `dist/index.html` 0.57 kB（gzip 0.38 kB）
- `dist/assets/index-Crhw8bGl.css` 399.96 kB（gzip 55.64 kB）
- `dist/assets/index-CLNW0Q_q.js` 1,804.82 kB（gzip 580.53 kB）
- 唯一提示：Vite 官方 chunk >500 kB 警告（既有非阻塞项，未在 A3-1 引入新依赖或拆包改造）

## 4. 后端全量回归

日志：`docs/evidence/v11-a3-1/maven-test.log`

- 最终汇总：`Tests run: 236, Failures: 0, Errors: 0, Skipped: 0`，`BUILD SUCCESS`
- 覆盖既有认证/权限、七题型领域、考试快照、学生作答与超时、人工阅卷/评分校验/发布状态机/审计/附件授权、CSV 与统计等
- 本阶段未修改 `easyexam-server/**`、`database/01–07` 迁移、`easyexam-miniprogram/**` 与依赖清单

## 5. 真实 HTTP + MySQL 验收

- 脚本：`scripts/verify-v11-a3-1-http.js`（50,093 bytes），调用真实 8080 后端与 MySQL，读取 `scripts/.env.local` 测试账号，证据脱敏
- 结果：**PASS 38/38**（`http-a3-1.json`）
- 独立夹具：考试 #614、试卷 #468、题目 #614–#619、记录 #770/#771/#772；克隆账号仅用于跨教师/学生隔离；seed SQL 为 `a3-1-seed.sql`；历史记录与 V1 基线未改变

### 5.1 检查项分组

| 分组 | 检查数 | 关键结果 |
|---|---:|---|
| 健康与夹具准备 | 3 | 健康检查 200/DB 可用；独立写入且不改历史；五类账号真实登录成功 |
| 权限与越权隔离 | 4 | 匿名 401；学生 403；其他教师访问列表/详情/评分/单份发布/整场批量均 404；附件本人教师 200/匿名 401/学生 403/其他教师 404 |
| 工作台与列表筛选 | 3 | 概览只返回教师本人考试；答卷列表真实字段与关键字/状态筛选；非法阅卷状态 400；分页/排序生效 |
| 学生作答与交卷 | 4 | 开始不泄露评分标准/答案；MEDIA 临时上传；保存六题型与绑定；交卷 `SUBMITTED/PENDING_MANUAL/NOT_READY`，客观分写入 30.00 |
| 详情与参数校验 | 2 | 6 道题快照与未评分空值；评分空/负/越界/精度/自动题/HTML/未知字段全部拒绝且不产生评分 |
| 评分/修改/幂等 | 6 | SHORT 12.5 首次 → `GRADING/NOT_READY` 42.5；重复幂等不新增审计；修改 11.5 → 41.5 且审计保留 2 条；MEDIA 13.25 → 54.75；未全评发布 409；CODE 18.75 → 后端确认 `COMPLETED/READY` 73.5 |
| READY 隔离与单份发布 | 5 | READY 列表可筛且学生 result 空/review 409；单份发布写入发布人时间；重复发布幂等 `releasedAt` 不变；发布后评分 409 且 DB 不变；发布后学生可见 73.5（客观 30 + 主观 43.5） |
| 多学生与批量发布 | 6 | 学生2/学生3 独立交卷；学生2 全评 `READY` 67；学生3 仅 1 题 `GRADING`；列表筛选联动；整场批量返回 released=[771]、already=[770]、skipped=[772]；重复批量幂等 0/2/1 |
| 发布后一致性 | 5 | 数据库与概览终态一致；学生2 可见 67、学生3 未就绪 null；统计接口与 CSV 可用并含 3 名已交卷学生；历史与 V1 基线未变；脱敏输出 |

### 5.2 数据终态

考试 #614 终态：`#770 COMPLETED/PUBLISHED/73.50`、`#771 COMPLETED/PUBLISHED/67.00`、`#772 GRADING/NOT_READY/39.00`。完整发布前后对比见 `STATE_COMPARISON.md`，逐题评分记录见 `SANITIZED_SCORING_RECORDS.md`。

### 5.3 调试中修正的测试脚本问题（非产品缺陷）

- 交卷响应 DTO 不返回 `objectiveScore`，脚本改为核对数据库客观分 30.00
- 学生2/3 作答满足 SHORT `minWords` 与 MEDIA 至少上传 1 个附件
- 证据输出过滤 token/password/secret/authorization 并替换 JWT 形态字符串，确保脱敏

## 6. 真实浏览器验收

详见 `BROWSER_ACCEPTANCE_REPORT.md`：**PASS 36/36**，覆盖真实登录、工作台、答卷列表、SHORT/MEDIA/CODE 逐题评分、MEDIA 授权附件真实加载/下载、CODE 安全转义与剪贴板、单份发布、勾选批量、整场批量、发布后锁定、成绩列表/统计/详情/CSV、刷新持久化与 1440/1366/1024/390 四档视口；`consoleErrors=[]`、`requestErrors=[]`。

## 7. 敏感信息与工作区检查

- 新增/修改业务代码不包含数据库密码、JWT 或测试账号明文；真实 HTTP/浏览器脚本从 `scripts/.env.local` 或环境变量读取账号
- `docs/evidence/v11-a3-1/` JSON 仅保存 ID、状态、计数、分数与脱敏文案，不含 Token/密码/真实个人隐私
- 提交前执行 `git diff --check`、敏感关键字扫描与 `git status` 检查，结果记录在 `A3_1_FINAL_ACCEPTANCE.md`
- 未修改后端、迁移 01–07、学生端、`package.json`/lock；未合并 main、未 push、未 rebase