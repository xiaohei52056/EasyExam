# 考易通 EasyExam

面向 Vue 与微信小程序课程期末考试的在线考试管理系统。项目由三个独立工程组成：

- `easyexam-server`：Spring Boot 3.5.16 后端
- `easyexam-web`：Vue 3 + Vite 教师管理端
- `easyexam-miniprogram`：微信原生小程序学生端

当前进度：**Day 3-F 最终修复与交付收口完成（等待负责人验收）**。Day 2 核心回归 **30/30**；D3-A 46/46、D3-B 57/57、D3-C 43/43 + 页面下载 21/21、D3-D 98/98；后端单测 44/44。重复交卷已严格幂等，交卷时间统一为秒级；CSV 前导空白公式注入已修复并通过 505 行真实导出。Stage 0 按负责人决定保持 **PARTIAL**。

Day 3-F 证据与报告：

- `docs/DAY_3_F_PRE_AUDIT.md`
- `docs/DAY_3_F_IDEMPOTENCY_FIX_REPORT.md`
- `docs/DAY_3_F_FULL_REGRESSION_REPORT.md`
- `docs/DAY_3_F_SECURITY_ACCEPTANCE_REPORT.md`
- `docs/DAY_3_F_RUNTIME_ACCEPTANCE_REPORT.md`
- `docs/DAY_3_FINAL_ACCEPTANCE_REPORT.md`
- `docs/KNOWN_ISSUES.md`、`docs/TEST_GUIDE.md`

## 1. 技术栈与版本

| 层 | 技术 | 版本 |
|---|---|---|
| 后端 | Java（编译目标） | 17 |
| 后端 | JDK（本机运行） | 21.0.13.1 |
| 后端 | Spring Boot | 3.5.16 |
| 后端 | MyBatis-Plus | 3.5.19 |
| 后端 | Springdoc OpenAPI | 2.8.17 |
| 数据库 | MySQL | 8.0.39 |
| 前端 | Node.js | 22.23.2 |
| 前端 | npm | 10.9.8 |
| 前端 | Vue | 3.5.47 |
| 前端 | Vite | 8.4.2 |
| 前端 | Element Plus | 2.14.9 |
| 前端 | Pinia | 3.0.4 |
| 前端 | Vue Router | 4.6.3 |
| 前端 | Axios | 1.22.0 |
| 前端 | ECharts | 6.1.0 |

> Node 版本固定为 22.23.2 / npm 10.9.8。`scripts/env.ps1` 会把当前 Agent 沙箱中的 Node 22 放到 PATH 最前面，避免误用系统 Node 26。

## 2. 目录结构

```text
EasyExam/
├── easyexam-server/          Spring Boot 后端
├── easyexam-web/             Vue 3 管理端
├── easyexam-miniprogram/     微信原生小程序
├── database/
│   ├── 00_create_database.sql
│   ├── 01_schema.sql
│   ├── 02_seed.sql
│   ├── 03_day1_migration.sql
│   └── 04_day2_migration.sql
├── docs/
│   ├── PRE_0_ENVIRONMENT_AUDIT.md
│   ├── API_CONTRACT.md
│   ├── DATABASE_DESIGN.md
│   ├── PROGRESS.md
│   └── STAGE_0_ACCEPTANCE.md
├── scripts/
│   ├── env.ps1
│   ├── run-server.ps1
│   ├── run-web.ps1
│   ├── check-ports.ps1
│   ├── .env.example
│   └── .env.local            # 本地密钥，Git 忽略
├── logs/                     # 本地日志，Git 忽略
├── .gitignore
└── README.md
```

## 3. 数据库初始化

本机已经创建：

- 数据库：`easyexam`
- 应用账号：`easyexam_dev`
- 9 张核心表与演示数据

如需在另一台机器复现：

1. 复制 `scripts/.env.example` 为 `scripts/.env.local`，填写强密码。
2. 将 `database/00_create_database.sql` 中的 `__EASYEXAM_DB_PASSWORD__` 替换为同一密码后执行。
3. 执行表结构与演示数据：

```powershell
mysql -uroot easyexam < database/01_schema.sql
mysql -ueasyexam_dev -p easyexam < database/02_seed.sql
mysql -ueasyexam_dev -p easyexam < database/03_day1_migration.sql
mysql -ueasyexam_dev -p easyexam < database/04_day2_migration.sql
```

> `easyexam_dev` 只拥有 `easyexam.*` 权限，不授予全局权限。不要修改 root 密码、MySQL 端口、bind-address 或 EasyRead 配置。

## 4. 启动后端

```powershell
.\scripts\run-server.ps1
```

脚本会读取 `scripts/.env.local`，把 `DB_*`、`JWT_SECRET`、`JWT_EXPIRE_MINUTES` 注入当前进程，然后执行 `mvn spring-boot:run`。`JWT_SECRET` 必须是至少 32 字节的随机值，只写入本地 `.env.local`。

- 健康检查：<http://localhost:8080/api/health>
- 数据库检查：<http://localhost:8080/api/health/db>
- OpenAPI：<http://localhost:8080/v3/api-docs>
- Swagger UI：<http://localhost:8080/swagger-ui.html>

Java 编译目标为 17（`maven.compiler.release=17`），运行使用本机 JDK 21。已通过 `javap` 验证字节码 `major version 61`。

## 5. 启动 Vue 管理端

```powershell
.\scripts\run-web.ps1
```

- 访问：<http://localhost:5173>
- 登录页：<http://localhost:5173/login>
- Vite 会把 `/api` 代理到 `http://127.0.0.1:8080`
- 教师登录后可使用：工作台、课程管理、题库管理、试卷管理、考试管理、成绩管理
- 前端 Token 持久化在浏览器 localStorage，401 会自动清理并跳转登录页

### Day 1 教师端入口

| 页面 | 地址 | 说明 |
|---|---|---|
| 登录 | `/login` | 教师账号密码登录，BCrypt + JWT |
| 工作台 | `/` | 登录后首页 |
| 课程管理 | `/subjects` | 课程 CRUD、启停、删除保护 |
| 题库管理 | `/questions` | 单选/多选/判断 CRUD、答案与解析 |
| 试卷管理 | `/papers` | 手动选题组卷、后端计算总分 |
| 考试管理 | `/exams` | 创建草稿、发布、关闭、快照冻结 |
| 成绩管理 | `/grades` | 成绩列表/详情、ECharts 统计、CSV 导出 |

### Day 2 学生端接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/student/exams` | 考试大厅 |
| GET | `/api/student/exams/{examId}` | 考试详情（不含题目/答案） |
| POST | `/api/student/exams/{examId}/start` | 开始考试 |
| GET | `/api/student/exam-records/{recordId}` | 恢复答题 |
| PUT | `/api/student/exam-records/{recordId}/answers` | 保存答案 |
| POST | `/api/student/exam-records/{recordId}/submit` | 交卷与自动阅卷 |
| GET | `/api/student/exam-records/{recordId}/result` | 成绩 |
| GET | `/api/student/exam-records/{recordId}/review` | 已开放成绩的历史答题详情 |
| GET | `/api/student/history` | 历史考试 |

学生端 DTO 默认不返回 `answer`、`analysis`、`paperSnapshot` 等内部字段；唯一例外是成绩开放后的 review 接口，它按专用 DTO 返回标准答案、解析、判题和逐题得分。详细字段见 `docs/API_CONTRACT.md` 第 10、15 节。

## 6. 运行微信小程序

1. 打开微信开发者工具并登录。
2. 导入项目目录：`easyexam-miniprogram`。
3. 在 **设置 → 安全设置** 开启服务端口（需要 CLI 调试时）。
4. 在 **详情 → 本地设置** 勾选“不校验合法域名、web-view、TLS 版本以及 HTTPS 证书”。
5. `project.config.json` 当前使用本机开发者工具已登录的 AppID（`wxa4c6d651463a521f`）；如无正式 AppID，可改回 `touristappid` 后重新打开。本地 API 基址为 `http://127.0.0.1:8080`。

学生端页面：

| 页面 | 路径 | 说明 |
|---|---|---|
| 登录 | `pages/login/login` | 学生账号登录，校验 STUDENT 角色 |
| 考试大厅 | `pages/hall/hall` | 可参加考试、状态、历史考试、退出 |
| 考试详情 | `pages/detail/detail` | 时间、状态、开始/继续/查看成绩 |
| 在线答题 | `pages/answer/answer` | 单选/多选/判断、答题卡、倒计时、自动保存、交卷 |
| 成绩 | `pages/result/result` | 总分、正确/错误/未答、交卷时间、查看答题详情 |
| 历史答题详情 | `pages/review/review` | 成绩开放后逐题查看我的答案、标准答案、对错、得分和解析 |
| 历史考试 | `pages/history/history` | 本人已交卷记录 |

静态检查：

```powershell
node .\scripts\check-miniprogram.js
```

当前微信开发者工具服务端口已开启，真实运行补验已完成：CLI `islogin` 成功，`cli auto` 自动化端口 `9420` 可用，已使用真实后端与 MySQL 走通登录、考试大厅、详情、开始考试、单选/多选/判断作答、自动保存、退出恢复、答题卡、交卷、自动阅卷、成绩与历史考试。Day 3-D 又完成历史成绩 → 查看答题详情 → 逐题答案/标准答案/解析/得分/未作答 → 他人记录无权访问的真实页面验收，证据见 `docs/evidence/day3d-ui.json` 与 `docs/evidence/day3d-*.png`。Day 2 真实截图与 HTTP 证据见 `docs/evidence/day2f-r1-*`；阶段报告见 `docs/DAY2_F_R1_REPORT.md`。

## 7. 测试账号

| 角色 | 用户名 | 密码位置 |
|---|---|---|
| 教师 | `teacher01` | `scripts/.env.local` 中的 `DEMO_TEACHER_PASSWORD` |
| 学生 | `student01` | `scripts/.env.local` 中的 `DEMO_STUDENT_PASSWORD` |
| 学生（越权测试） | `student02` | 同上，密码与 `student01` 相同 |

真实密码只保存在本地 Git 忽略文件中，不写入 README、报告或提交记录。

## 8. Git

- Git 可执行文件：`D:\Git\cmd\git.exe`（未修改系统 PATH）
- 仓库级身份：`EasyExam Dev <easyexam@local.dev>`
- 首次提交：Stage 0 骨架与验证材料
- `scripts/.env.local`、`target/`、`node_modules/`、`dist/`、`logs/` 均已忽略

## 9. 常用命令

```powershell
# 检查端口
.\scripts\check-ports.ps1

# 后端测试
cd easyexam-server
mvn test

# 前端构建
cd easyexam-web
npm run build
```

## 10. 验收状态

- Stage 0：**PARTIAL**（按负责人决定保持；小程序运行阻断已由 Day 2-F-R1 解除，但不追改 Stage 0 历史结论）。
- Day 1：**PASS**，教师端登录 → 课程 → 题库 → 试卷 → 考试发布闭环完成。详见 `docs/DAY1_REPORT.md` 与 `docs/PROGRESS.md`。
- Day 2：**PASS（核心闭环）**，学生端后端真实闭环、答案隔离与越权测试 PASS；小程序真实运行与完整考试闭环已在 Day 2-F-R1 完成。交卷确认弹窗的真实按钮点击受 DevTools 自动化能力限制，标记 PARTIAL；详见 `docs/DAY2_F_R1_REPORT.md`。
- Day 1 真实证据：`docs/evidence/` 下的截图，API/数据库证据见 `docs/evidence/day1-api-evidence.md`、`docs/evidence/day1-db-evidence.md`。
- Day 2 真实证据：`docs/evidence/day2-security-evidence.md`、`docs/evidence/day2-edge-evidence.md`、`docs/evidence/day2-db-evidence.md`。
- Day 2-F-R1 真实证据：`docs/evidence/day2f-r1-api.md`、`docs/evidence/day2f-r1-api.json`、`docs/evidence/day2f-r1-runtime.json` 及 `docs/evidence/day2f-r1-*.png`。
- Day 3-A：**PASS**，教师成绩列表/详情与成绩页，46/46 HTTP；详见 `docs/DAY_3_A_IMPLEMENTATION_REPORT.md`。
- Day 3-B：**PASS（含既有时间精度风险）**，统计接口与两张 ECharts 图，57/57 HTTP；详见 `docs/DAY_3_B_IMPLEMENTATION_REPORT.md`。
- Day 3-C：**PASS（Day 2 回归 29/30）**，CSV 导出 43/43 HTTP、21/21 页面下载；详见 `docs/DAY_3_C_IMPLEMENTATION_REPORT.md`。
- Day 3-D：**PASS（Day 2 回归 29/30）**，学生历史答题详情 98/98 HTTP、10 步真实小程序运行、7 张截图；详见 `docs/DAY_3_D_IMPLEMENTATION_REPORT.md`、`docs/DAY_3_D_SECURITY_TEST_REPORT.md`、`docs/DAY_3_D_RUNTIME_ACCEPTANCE_REPORT.md`。
- Day 3-D 真实证据：`docs/evidence/day3d-http.json`、`docs/evidence/day3d-ui.json`、`docs/evidence/day3d-review-*.json`、`docs/evidence/day3d-*.png`。

## 11. 腾讯云 Docker 部署（2026-12-17）

- 公网入口（无域名，HTTP + IP）：<http://134.175.132.41/>；后端同源 API：`http://134.175.132.41/api/`
- 架构：Docker Compose 管理 `easyexam-mysql`（mysql:8.0）+ `easyexam-server`（JRE 17）+ `easyexam-web`（nginx:1.27-alpine），仅暴露 80，后端 8080 / MySQL 3306 不暴露公网；三容器内存上限合计 1.2 GiB，实测约 360 MiB
- 部署配置模板：`deploy/compose.yaml`、`deploy/backend/`、`deploy/nginx/default.conf`、`deploy/.env.example`（真实密钥只在服务器 `/opt/easyexam/.env`，不入库）
- 完整部署说明、运维命令、资源限制与后续域名/HTTPS/小程序升级步骤见 `docs/DEPLOY_TENCENT_CLOUD.md`
- 验收摘要：`docs/evidence/deploy/public-verification.json`
- 微信小程序当前 `apiBaseUrl` 指向 `http://134.175.132.41`，仅用于微信开发者工具“不校验合法域名”联调；真机/体验版/正式版需后续备案域名 + HTTPS。
