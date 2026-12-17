# 教师端工作台整改与公网演示数据报告

- 日期：2026-12-17
- 分支：`feature/teacher-workbench`（基线 `e5bcc76`）
- 公网入口：`http://134.175.132.41/`

## 1. 整改背景

负责人检查公网教师后台后提出：

1. 工作台仍显示“Stage 0 启动验证”、`localhost:8080` 等开发文案；
2. 线上测试数据只有 1 门课程、5 道题、1 份试卷、1 场考试，无法展示教师端完整能力；
3. 询问管理员账号、用户管理体系、项目当前阶段与上线条件。

## 2. 本次完成内容

### 2.1 教师工作台重写

`easyexam-web/src/views/DashboardView.vue` 由健康检查占位页重写为真实教学工作台：

- 6 张指标卡：课程总数、题库题目、试卷总数、考试总数、待阅卷学生、待发布成绩；数据来自 `/api/subjects`、`/api/questions`、`/api/papers`、`/api/exams`、`/api/grading/exams` 真实接口；
- 最近考试：展示最近 5 场考试的标题、课程·试卷、状态、时间窗，并提供成绩/阅卷/管理入口；
- 阅卷待办：按待阅卷、阅卷中、待发布汇总前 4 场考试，支持直接进入答卷列表或发布中心；
- 快捷入口：管理课程、添加题目、创建试卷、发布考试、人工阅卷、成绩管理；
- 服务状态胶囊：保留 `/api/health` 与 `/api/health/db` 检查，但不再暴露 `localhost`、`本地开发` 等开发文案；
- 处理部分接口失败与全部核心接口失败两种异常状态，支持重试。

`easyexam-web/src/views/LoginView.vue` 移除“演示账号见本地 scripts/.env.local / 本地开发环境”提示，改为正式教师端文案。

### 2.2 教师端公网演示数据

新增 `scripts/generate-teacher-demo-seed.mjs` 与 `database/08_teacher_demo_seed.sql`：

- 新增 6 个学生账号（`student03`～`student08`），密码哈希从 `student01` 克隆，不写明文；
- 新增 4 门课程：数据库原理与应用、软件工程基础、Java 程序设计、计算机网络基础；
- 新增 30 道题，覆盖 SINGLE / MULTIPLE / JUDGE / FILL / SHORT / MEDIA / CODE，既有题目合计 35 道；
- 新增 5 份试卷、6 场考试（含 1 场草稿、5 场已发布），合计 5 门课程、6 份试卷、7 场考试；
- 新增 33 条考试记录，覆盖：已发布、待发布、待阅卷、阅卷中、纯客观自动发布；
- 合计 34 条考试记录、211 条答题记录、27 条评分审计，工作台将显示 5 名待阅卷学生、2 名阅卷中、1 名待发布；
- 所有新数据归属 `teacher01`，使用固定主键 + `INSERT IGNORE`，不删除或覆盖既有数据；导入前已在服务器 `/opt/easyexam/backups/` 备份数据库；
- 条件更新 Stage 0 旧公告文案，并新增 2 条教学公告。

### 2.3 教师端成绩统计修复

教师端成绩统计接口此前仅以 `answer_record.answer` 判断是否作答，导致 FILL / SHORT / MEDIA 等 V1.1 题型在逐题统计中显示“已作答 0”。本次修改：

- `GradeStatisticsCalculator` 增加 `isAnswered`：兼容 `answer`、`answer_text`、`answer_json` 中的 FILL `blanks` 与 MEDIA `attachmentKeys`；
- 新增 `GradeStatisticsCalculatorTest.v11QuestionTypesUseStructuredAnswersForAnsweredCount` 覆盖 FILL / SHORT / MEDIA；
- 公网复核：考试 #101 的 FILL 题已作答 6、答对 4，SHORT 题已作答 6。

## 3. 验证结果

| 验证项 | 结果 |
|---|---|
| 前端单测 `npm run test` | 11 files / 89 tests PASS |
| 前端构建 `npm run build` | PASS（2296 modules，主 JS 1,811.83 kB / gzip 582.55 kB） |
| 后端单测 `mvn test` | 31 suites / 237 tests / 0 failures / 0 errors |
| 后端打包 | PASS |
| 公网 `/`、`/login`、新静态资源 | 均 200，index 已引用新 JS/CSS |
| 公网 `/api/health` | UP（0.3.0-day2） |
| 公网教师接口 | 5 门课程、35 道题、6 份试卷、7 场考试、5 场阅卷汇总 |
| 容器状态 | 3 个容器均 healthy |
| 资源占用 | 约 328 MiB（mysql 126.6 / server 196.2 / web 5.15），可用内存约 2.6 GiB，磁盘剩余 35G |

证据见 `docs/evidence/teacher-polish/public-verification.json`。

## 4. 管理员账号与用户管理体系说明

当前系统**没有管理员账号**，也没有管理员角色或用户管理页面：

- `sys_user` 只有 `TEACHER` 和 `STUDENT` 两种有效角色；`AuthService.login` 只接受这两种角色；
- 教师端注册路由守卫只允许 `role === 'TEACHER'` 进入；
- 后端接口权限按角色与数据归属双重控制：`/api/subjects/**`、`/api/questions/**`、`/api/papers/**`、`/api/exams/**`、`/api/grading/**` 要求 `TEACHER`，并按 `teacher_id`/`publisher_id` 校验归属；`/api/student/**` 要求 `STUDENT`；
- 学生账号当前由数据库初始化脚本创建，没有教师后台“新增学生/重置密码”页面；
- 这是原任务书“教师/学生两种角色”的设计范围，不属于本次教师工作台整改的自动扩展项。

如需管理员/用户管理能力，建议单独立项：新增 `ADMIN` 角色、用户列表/启停/重置密码/批量导入学生接口与页面，并同步收紧各接口权限；不要直接改数据库角色枚举绕过权限校验。

## 5. 当前阶段与上线判断

- V1.0 Day1–Day3 已 PASS；
- V1.1 已推进 A1、A2、A3-0、A3-1，A3-2（COS 生产对象存储适配）未开工；
- 本次是 A3-1 之后、应负责人检查公网教师端提出的增量整改，未自动进入 A3-2；
- 结论：**教师端核心教学考试闭环可公网演示与内测**，但不是正式生产上线；
- 正式上线仍缺：备案域名 + HTTPS（当前仅 `http://134.175.132.41`）、生产对象存储、数据库备份/重置与账号最小权限、公网安全加固（诊断端点/OpenAPI 暴露、登录限流）、小程序合法域名与真机验证等（详见 `docs/v1.1/a3-0/RELEASE_GAP_LIST.md`）。