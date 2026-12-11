# 考易通 EasyExam - Stage 0 验收报告

- **验收日期**：2026-12-11
- **验收范围**：三端项目骨架 + 数据库初始化 + 本地启动验证
- **工程目录**：`D:\vibe coding\EasyExam`
- **总体结论**：**PARTIAL**
  - 数据库：**PASS**
  - 后端：**PASS**
  - Vue 管理端：**PASS**
  - 微信小程序：**BLOCKED**（开发者工具服务端口未开启）
  - Git：**PASS**

> 说明：Stage 0 未达到整体 PASS，原因是小程序运行验证被微信开发者工具服务端口阻塞。其余子项目均已实际构建、启动并验证，不以“代码已生成”代替运行结果。

---

## 1. 交付物清单

| 交付物 | 路径 | 状态 |
|---|---|---|
| 后端工程 | `easyexam-server/` | 已构建、已启动 |
| Vue 管理端 | `easyexam-web/` | 已构建、已启动、已浏览器验证 |
| 微信小程序 | `easyexam-miniprogram/` | 骨架完成，运行 BLOCKED |
| 数据库建库脚本 | `database/00_create_database.sql` | 已执行 |
| 表结构脚本 | `database/01_schema.sql` | 已执行，9 张表 |
| 演示数据脚本 | `database/02_seed.sql` | 已执行 |
| API 约定 | `docs/API_CONTRACT.md` | 已完成 |
| 数据库设计 | `docs/DATABASE_DESIGN.md` | 已完成 |
| 项目进度 | `docs/PROGRESS.md` | 已完成 |
| 启动脚本 | `scripts/env.ps1`、`run-server.ps1`、`run-web.ps1`、`check-ports.ps1` | 已验证 |
| 管理端截图 | `docs/evidence/stage0-web.png` | 已生成 |
| 项目说明 | `README.md` | 已完成 |

---

## 2. 技术栈与版本

| 项目 | 实测版本 |
|---|---|
| 操作系统 | Windows 10 专业版 10.0.19045，64 位 |
| 运行 JDK | Temurin 21.0.13.1 |
| Java 编译目标 | 17（`maven.compiler.release=17`） |
| Maven | 3.9.16 |
| Spring Boot | 3.5.16 |
| MyBatis-Plus | 3.5.19 |
| Springdoc OpenAPI | 2.8.17 |
| MySQL | 8.0.39 |
| Node.js | 22.23.2 |
| npm | 10.9.8 |
| Vue | 3.5.47 |
| Vite | 8.4.2 |
| Element Plus | 2.14.9 |
| Pinia | 3.0.4 |
| Vue Router | 4.6.3 |
| Axios | 1.22.0 |
| ECharts | 6.1.0 |
| Git | 2.50.1.windows.1 |

---

## 3. 数据库验收

### 3.1 创建结果

| 项目 | 结果 |
|---|---|
| 数据库 | `easyexam` |
| 字符集 | `utf8mb4` / `utf8mb4_0900_ai_ci` |
| 应用账号 | `easyexam_dev`（`localhost` + `127.0.0.1`） |
| 表数量 | 9 |
| 演示数据 | 已写入 |

表清单：

```text
sys_user
subject
question
paper
paper_question
exam
exam_record
answer_record
announcement
```

### 3.2 权限验证

`SHOW GRANTS` 结果：

```text
GRANT USAGE ON *.* TO `easyexam_dev`@`localhost`
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, REFERENCES, INDEX, ALTER ON `easyexam`.* TO `easyexam_dev`@`localhost`
GRANT USAGE ON *.* TO `easyexam_dev`@`127.0.0.1`
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, DROP, REFERENCES, INDEX, ALTER ON `easyexam`.* TO `easyexam_dev`@`127.0.0.1`
```

越权访问验证：

```text
mysql -ueasyexam_dev -e "SELECT COUNT(*) FROM easyread.sys_user;"
ERROR 1142 (42000): SELECT command denied to user 'easyexam_dev'@'localhost' for table 'sys_user'
```

结论：**PASS**。`easyexam_dev` 只能访问 `easyexam`，不能访问既有 `easyread` 库。

### 3.3 演示数据量

| 表 | 行数 |
|---|---:|
| `sys_user` | 2 |
| `subject` | 1 |
| `question` | 5 |
| `paper` | 1 |
| `paper_question` | 5 |
| `exam` | 1 |
| `exam_record` | 1 |
| `answer_record` | 5 |
| `announcement` | 1 |

演示账号：

- 教师：`teacher01`
- 学生：`student01`
- 密码：仅保存在本地 `scripts/.env.local`，未写入报告、README 或 Git

BCrypt 哈希已用 `bcryptjs.compareSync` 验证，教师/学生均为 `true`。

---

## 4. 后端验收

### 4.1 Maven 构建

```text
mvn -B -DskipTests package
...
BUILD SUCCESS
Total time: 01:26 min
```

首次全量构建包含依赖下载，耗时 01:26；配置变更后增量重建耗时 7.561 s。

最终产物：

```text
easyexam-server-0.1.0-SNAPSHOT.jar
35,949,786 bytes
```

### 4.2 Java 17 编译目标

```text
javap -verbose EasyExamApplication.class
major version: 61
```

`major version 61` 对应 Java 17，确认没有把编译目标改成 Java 21。

### 4.3 单元测试

```text
mvn -B test
Tests run: 2, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

### 4.4 启动验证

```text
scripts/run-server.ps1
Tomcat started on port 8080 (http)
Started EasyExamApplication in 6.093 seconds
```

健康检查：

```http
GET http://127.0.0.1:8080/api/health
HTTP 200
{"code":0,"message":"OK","data":{"app":"easyexam-server","status":"UP","version":"0.1.0-stage0","time":"2026-12-11T17:15:07.702822400+08:00"}}
```

数据库检查：

```http
GET http://127.0.0.1:8080/api/health/db
HTTP 200
{"code":0,"message":"OK","data":{"db":"easyexam","version":"8.0.39","current_user_name":"easyexam_dev@127.0.0.1","status":"UP"}}
```

OpenAPI：

```text
GET /v3/api-docs -> HTTP 200
```

鉴权边界：

```text
GET /api/unknown -> HTTP 403
```

CORS 预检：

```text
OPTIONS /api/health (Origin: http://localhost:5173) -> HTTP 200
Access-Control-Allow-Origin: http://localhost:5173
```

结论：**PASS**。后端真实启动、真实连接 MySQL、真实返回业务数据。

---

## 5. Vue 管理端验收

### 5.1 依赖安装

```text
npm install
added 100 packages in 1m
```

已安装版本：

```text
vue@3.5.47
vite@8.4.2
element-plus@2.14.9
pinia@3.0.4
vue-router@4.6.3
axios@1.22.0
echarts@6.1.0
@vitejs/plugin-vue@6.1.1
```

### 5.2 生产构建

```text
npm run build
vite v8.4.2 building client environment for production...
✓ 1666 modules transformed.
dist/index.html                     0.57 kB
dist/assets/index-Be1vUXc7.css    364.50 kB
dist/assets/index-auR-mRa8.js   1,085.62 kB
✓ built in 2.02s
```

存在 `chunk > 500 kB` 警告，原因是 Element Plus 与 ECharts 全量引入；不影响 Stage 0 运行，后续按需引入或代码分割即可。

### 5.3 启动与页面验证

```text
scripts/run-web.ps1
Node v22.23.2 -> ...\node\node.exe
npm 10.9.8
VITE v8.4.2 ready in 1868 ms
Local: http://127.0.0.1:5173/
```

HTTP 验证：

```text
GET http://127.0.0.1:5173/ -> HTTP 200
GET http://127.0.0.1:5173/api/health -> HTTP 200
GET http://127.0.0.1:5173/api/health/db -> HTTP 200
```

Playwright 实际打开页面：

- 页面标题：`系统状态 · 考易通 EasyExam`
- 后端状态：`UP`，应用 `easyexam-server`，版本 `0.1.0-stage0`
- 数据库状态：`UP`，数据库 `easyexam`，MySQL `8.0.39`，账号 `easyexam_dev@127.0.0.1`
- 控制台错误：`0`

截图：

![Stage 0 管理端运行截图](evidence/stage0-web.png)

结论：**PASS**。管理端不是静态占位页，页面数据来自真实后端接口。

> 验收完成后已停止后端（8080）与前端（5173）进程，两个端口均已释放；MySQL 3306 保持运行。重新启动命令见 README 与第 12 节。

---

## 6. 微信小程序验收

### 6.1 已完成

- 原生小程序目录与 `project.config.json`
- `app.js` / `app.json` / `app.wxss` / `sitemap.json`
- 首页 `pages/index/index` 的 WXML / WXSS / JS / JSON
- `utils/request.js` 统一请求封装
- `appid: touristappid`，无需正式 AppID
- `urlCheck: false`，本地调试不校验合法域名
- API 基址：`http://localhost:8080`

静态校验：

```text
app.json: OK
project.config.json: OK
sitemap.json: OK
pages/index/index.json: OK

node --check app.js -> EXIT=0
node --check utils/request.js -> EXIT=0
node --check pages/index/index.js -> EXIT=0
```

请求封装 mock 测试：

```text
CALL GET http://localhost:8080/api/health
RESOLVED {"code":0,"message":"OK","data":{"ok":true}}
```

### 6.2 运行验证：BLOCKED

```text
D:\微信web开发者工具\cli.bat islogin
[error] IDE service port disabled. To use CLI Call, please enter y to confirm enabling CLI capability,
or manually open IDE -> Settings -> Security Settings, and set Service Port On.
[error] 工具的服务端口已关闭。要使用命令行调用工具，请手动打开工具 -> 设置 -> 安全设置，将服务端口开启。
```

结论：**BLOCKED**。小程序代码与静态校验完成，但未在微信开发者工具中真实打开运行，不能标记 PASS。

解除阻塞步骤：

1. 打开微信开发者工具并登录。
2. 设置 → 安全设置 → 开启服务端口。
3. 导入 `easyexam-miniprogram`。
4. 详情 → 本地设置 → 勾选“不校验合法域名、web-view、TLS 版本以及 HTTPS 证书”。
5. 确认首页显示后端 `UP`、数据库 `UP`。

---

## 7. 脚本验收

| 脚本 | 验证 | 结果 |
|---|---|---|
| `scripts/env.ps1` | Windows PowerShell 5.1 下 dot-source | PASS，Node v22.23.2 / npm 10.9.8 |
| `scripts/run-server.ps1` | 实际启动后端 | PASS，8080 |
| `scripts/run-web.ps1` | 实际启动前端 | PASS，5173 |
| `scripts/check-ports.ps1` | 端口检查 | 已生成，命令可用 |

`env.ps1` 会在 Agent 沙箱的 `sandbox_runtime\bases\*\node\node.exe` 中查找 Node 22，并放到 PATH 最前面；不会使用系统 Node 26。

---

## 8. Git 验收

- 已初始化仓库：`D:\vibe coding\EasyExam`
- 仓库级身份：`EasyExam Dev <easyexam@local.dev>`
- 未修改全局 Git 身份
- 未修改系统 PATH，使用 `D:\Git\cmd\git.exe`
- `.gitignore` 已排除：
  - `target/`
  - `node_modules/`
  - `dist/`
  - `logs/`
  - `scripts/.env.local`
  - `application-local.yml`
  - IDE / 系统文件
- 首次提交信息：`chore: initialize EasyExam stage 0 skeleton`
- 首次提交哈希：`1cf22e9`
- 首次提交文件数：46
- 后续文档更新：`docs: record stage 0 acceptance results`

> `scripts/.env.local` 包含数据库密码与演示账号密码，已被 Git 忽略，未进入提交。

---

## 9. 问题与风险

| ID | 问题 | 影响 | 处理 |
|---|---|---|---|
| S1 | 微信开发者工具服务端口关闭 | 小程序运行 BLOCKED | 用户手动开启后补验 |
| S2 | Vite 构建 chunk > 500 kB | 首屏体积偏大 | Stage 0 不阻塞；后续按需引入 Element Plus/ECharts |
| S3 | MySQL root 免密、`bind_address=*` | 本地/局域网安全风险 | 本阶段未修改；应用使用 `easyexam_dev`，后续确认不影响 EasyRead 再加固 |
| S4 | MySQL 与 EasyRead 共用实例/datadir | 实例级操作可能影响既有项目 | 只新建 `easyexam` 库；未重启、未改端口、未改 root |
| S5 | Node 22 来自 Agent 沙箱 | 沙箱清理后 `env.ps1` 可能找不到 Node 22 | 文档记录版本；如失效，安装 Node 22 LTS 并保持 `env.ps1` 逻辑 |
| S6 | 路径含空格 `D:\vibe coding\EasyExam` | 脚本未加引号时可能失败 | 所有脚本路径已使用引号 |

---

## 10. 尚未完成 / 需要用户操作

- [ ] 开启微信开发者工具服务端口，补验小程序运行。
- [ ] 在小程序开发者工具中确认首页显示后端/数据库 `UP`。
- [ ] 确认 Stage 0 验收报告，批准进入 Day 1。

---

## 11. 下一步

Stage 0 整体转 PASS 后，进入 Day 1：

1. 登录与 JWT 权限（教师/学生）。
2. 课程管理。
3. 题库 CRUD（单选/多选/判断）。
4. 试卷管理与分值设置。
5. 考试创建与发布。
6. Vue 管理端对接真实接口。
7. 小程序登录与考试大厅骨架。

保持 P0 范围，不进入 P2（AI 出题、人脸识别、摄像头监考、在线编程判题等）。

---

## 12. 关键命令附录

```powershell
# 检查端口
.\scripts\check-ports.ps1

# 启动后端
.\scripts\run-server.ps1

# 启动管理端
.\scripts\run-web.ps1

# 后端测试
cd easyexam-server
mvn test

# 前端构建
cd easyexam-web
npm run build
```

访问入口：

- 管理端：<http://localhost:5173>
- 后端健康：<http://localhost:8080/api/health>
- 数据库健康：<http://localhost:8080/api/health/db>
- Swagger UI：<http://localhost:8080/swagger-ui.html>
- OpenAPI JSON：<http://localhost:8080/v3/api-docs>
