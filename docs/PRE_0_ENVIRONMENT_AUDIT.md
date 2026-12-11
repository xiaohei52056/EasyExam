# 《考易通 EasyExam》PRE-0 环境核验与开发就绪审计报告

- **审计时间**：2026-12-11 16:40–16:52（UTC+08:00）
- **审计环境**：Windows 10 专业版 10.0.19045，64 位
- **审计方式**：本机 PowerShell 7.6.4 实际执行命令；未使用模拟结果
- **工程目录**：`D:\vibe coding\EasyExam`
- **审计结论**：**CONDITIONAL PASS（有条件通过）**

> 本阶段未执行：创建数据库、创建项目账号、初始化 Git、安装/升级软件、启动业务工程、编写业务代码。
> 所有标记为 PASS 的项目均有本次实际命令输出作为依据；未实测的项目明确标记为 PARTIAL / NOT TESTED。

---

## 1. 结论摘要

当前机器具备开发《考易通 EasyExam》的基础条件，未发现硬性阻塞项，但存在 5 个需要用户确认或手动完成的条件：

1. **未发现 JDK 17**：当前默认 JDK 为 21.0.13.1，`D:\jdk` 实际是 JRE 8（无 `javac`）。JDK 21 可用 `--release 17` 编译（已实测通过），但“技术栈锁定 Java 17”是否需要严格安装 JDK 17，需要确认。
2. **MySQL 项目库和账号尚未创建**：`easyexam` 数据库、`easyexam_dev` 账号均不存在。已生成初始化 SQL 模板，等待确认后执行。
3. **微信开发者工具服务端口关闭**：工具已安装（0.54.1），CLI 可执行，但 `islogin` 提示服务端口未开启，需在 GUI 中手动开启后才能用 CLI 调试。
4. **Git 未加入 PATH 且未配置提交身份**：Git 2.50.1 安装在 `D:\Git`，`git` 命令当前不可直接调用；全局 `user.name` / `user.email` 为空。
5. **目录命名方案存在冲突**：V1.0 总控任务书写的是 `easyexam-server / easyexam-web / easyexam-miniprogram`，PRE-0 任务书写的是 `backend / admin-web / miniprogram`，需要确认后统一。

**是否具备启动条件**：具备，按 CONDITIONAL PASS 进入 Stage 0；上述条件解决后即可开始正式开发。

---

## 2. 环境检查总表

| 检查项 | 要求 | 实测结果 | 判定 |
|---|---|---|---|
| 操作系统 | Windows 64 位 | Windows 10 专业版 10.0.19045，64 位 | PASS |
| JDK | Java 17 | 默认 JDK 21.0.13.1（Temurin）；未发现 JDK 17 | CONDITIONAL |
| javac | 可用，且为 JDK 而非 JRE | `javac 21.0.13.1`；`--release 17` 编译运行通过 | CONDITIONAL |
| Maven | 3.6.3+，可调用 | Apache Maven 3.9.16 | PASS |
| Node.js | 18+ / 20+ | Agent 终端 22.23.2；系统安装 26.15.0 | PASS |
| npm | 正常可用 | Agent 终端 10.9.8；系统 11.21.3 | PASS |
| MySQL | 8.x | MySQL 8.0.39 | PASS |
| MySQL 服务 | 正在运行 | `MySQL80` Running / Auto | PASS |
| MySQL 登录 | 可登录 | `root@localhost` 免密登录成功 | PASS |
| 项目数据库 | `easyexam` | 不存在 | CONDITIONAL |
| 项目账号 | `easyexam_dev` | 不存在 | CONDITIONAL |
| 端口 8080 | Spring Boot 可用 | 空闲 | PASS |
| 端口 5173 | Vite 可用 | 空闲 | PASS |
| 端口 3306 | MySQL | 监听中，PID 3308，`mysqld.exe` | PASS |
| npm 仓库 | 可访问 | `registry.npmmirror.com`，PONG 305 ms | PASS |
| Maven 镜像 | 可访问 | 阿里云镜像 HTTP 200；真实下载测试成功 | PASS |
| 工程目录 | 存在且可写 | 审计开始时 0 个条目；写入测试通过 | PASS |
| 磁盘空间 | 充足 | D: 剩余 87.8 GB | PASS |
| Git | 可用 | 2.50.1，位于 `D:\Git\cmd\git.exe`，未加入 PATH | CONDITIONAL |
| Git 仓库 | 已初始化或可初始化 | 当前不是 Git 仓库 | CONDITIONAL |
| 微信开发者工具 | 已安装、可启动 | 0.54.1，CLI 可执行；服务端口关闭 | PARTIAL |
| 小程序本地调试 | 可配置本地 API | 需手动关闭域名校验；本阶段未实测 | NOT TESTED |

---

## 3. 软件版本与命令实录

### 3.1 Java / JDK

```text
> java -version
openjdk version "21.0.13.1" 2026-11-17 LTS
OpenJDK Runtime Environment Temurin-21.0.13.1+2 (build 21.0.13.1+2-LTS)
OpenJDK 64-Bit Server VM Temurin-21.0.13.1+2 (build 21.0.13.1+2-LTS, mixed mode, sharing)

> javac -version
javac 21.0.13.1

> echo %JAVA_HOME%
D:\jdk21
```

JDK 17 排查结果：

| 位置 | 实测 | 说明 |
|---|---|---|
| `D:\jdk` | Java 1.8.0_401，`javac.exe` 不存在 | 只有 JRE 8，不是 JDK 17 |
| `D:\jdk21` | JDK 21.0.13.1，含 `javac.exe` | 当前默认 JDK |
| 注册表 `HKLM\SOFTWARE\JavaSoft\JDK` | 仅 `21.0.13.1` | 未发现 17 |
| `C:\Program Files` 常见 Java 目录 | 未发现 JDK 17 | — |

**兼容性实测**：用 JDK 21 的 `javac --release 17` 编译并运行一个最小类，结果：

```text
JAVAC_EXIT=0
release17-ok
JAVA_EXIT=0
```

结论：JDK 21 可以生成 Java 17 字节码，满足 Spring Boot 3.5.x 的最低 Java 17 要求；但“运行环境是否需要严格为 JDK 17”需要确认。

### 3.2 Maven

```text
> mvn -version
Apache Maven 3.9.16 (2bdd9fddda4b155ebf8000e807eb73fd829a51d5)
Maven home: D:\maven\apache-maven-3.9.16
Java version: 21.0.13.1, vendor: Eclipse Adoptium, runtime: D:\jdk21
Default locale: zh_CN, platform encoding: UTF-8
OS name: "windows 10", version: "10.0", arch: "amd64", family: "windows"
```

Maven 用户配置：

- 本地仓库：`D:\maven-repo`（审计开始时不存在，依赖解析测试后已创建）
- 镜像：`aliyunmaven` → `https://maven.aliyun.com/repository/public`，`mirrorOf=*`
- 代理：全局 `settings.xml` 中的 `proxy.host.net` 段落在注释内，未启用；用户 `settings.xml` 无代理配置

### 3.3 Node.js / npm

```text
> node -v
v22.23.2

> npm -v
10.9.8
```

当前 Agent 终端实际调用的是沙箱运行时：

```text
node -> C:\Users\Administrator\AppData\Local\Doubao\User Data\sandbox_runtime\bases\...\node\node.exe
npm  -> C:\Users\Administrator\AppData\Local\Doubao\User Data\sandbox_runtime\bases\...\node\npm.ps1
```

系统另有一套 Node.js：

```text
D:\nodejs\node.exe -> v26.15.0
D:\nodejs\npm.cmd  -> 11.21.3
```

Vite 8.4.2 的 engines 要求为 `^20.19.0 || >=22.12.0`，Node 22.23.2 与 Node 26.15.0 均满足。但两套 Node 混用会造成构建结果和依赖缓存不一致，Stage 0 必须固定一套。

### 3.4 MySQL

```text
> mysql --version
D:\mysql-8.0.39\bin\mysql.exe  Ver 8.0.39 for Win64 on x86_64 (MySQL Community Server - GPL)
```

### 3.5 Git

```text
> git --version
git: The term 'git' is not recognized as a name of a cmdlet, function, script file, or executable program.

> D:\Git\cmd\git.exe --version
git version 2.50.1.windows.1
```

结论：Git 已安装且可用，但 `D:\Git\cmd` 不在 PATH 中，直接执行 `git` 会失败。

---

## 4. MySQL 环境核验

### 4.1 服务与配置

| 项目 | 实测 |
|---|---|
| 服务名 | `MySQL80` |
| 状态 / 启动方式 | Running / Auto |
| 服务命令行 | `D:\mysql-8.0.39\bin\mysqld.exe --defaults-file=D:\mysql-8.0.39\my.ini MySQL80` |
| 数据目录 | `D:/easyread-mysql` |
| 端口 | 3306 |
| 字符集 | `utf8mb4` / `utf8mb4_0900_ai_ci` |
| 认证插件 | `caching_sha2_password` |
| `lower_case_table_names` | 1（表名大小写不敏感） |
| `max_connections` | 151 |
| `bind_address` | `*`（监听所有网卡） |
| 会话时区 | `SYSTEM`，UTC 偏移 `+08:00` |
| 系统时区 | China Standard Time（UTC+08:00） |

`my.ini` 关键内容：

```ini
[mysqld]
basedir=D:/mysql-8.0.39
datadir=D:/easyread-mysql
port=3306
character-set-server=utf8mb4
default_authentication_plugin=caching_sha2_password

[client]
port=3306
default-character-set=utf8mb4
```

### 4.2 登录与数据库

使用 `root@localhost` 免密登录成功：

```text
version  charset  tz      utc_offset
8.0.39   utf8mb4  SYSTEM  08:00:00
```

现有数据库：

```text
easyread
information_schema
mysql
performance_schema
sys
```

- **不存在** `easyexam`。
- **不存在** `easyexam_dev` 业务账号；在本次过滤结果中仅存在 `root@localhost`（MySQL 内置系统账号未逐一列出）。
- `easyread` 是既有项目数据库，本阶段未读取、未修改、未删除。
- 该 MySQL 实例的 datadir 是 `D:/easyread-mysql`，与 EasyRead 项目共用；任何实例级操作（改端口、改 root 密码、改 bind-address、重启）都可能影响 EasyRead，必须先确认。

### 4.3 MySQL 风险提示

1. `root@localhost` 当前可免密登录。本机任意进程都能访问数据库；本阶段未修改 root 密码，因为 EasyRead 可能依赖当前登录方式。建议后续为 EasyExam 单独使用 `easyexam_dev`，并在确认不影响 EasyRead 后再加固 root。
2. `bind_address=*` 表示 MySQL 监听所有网卡，局域网内其他机器可能访问 3306。建议用 Windows 防火墙限制，或后续改为 `127.0.0.1`（需重启 MySQL，先确认 EasyRead 不受影响）。
3. `lower_case_table_names=1`，后续表名统一使用小写 `snake_case`，避免跨平台大小写问题。
4. `sql_mode` 包含 `ONLY_FULL_GROUP_BY`、`STRICT_TRANS_TABLES`，后端 SQL 必须按标准分组、严格字段类型编写。

---

## 5. 端口检查

| 端口 | 用途 | 实测 | 判定 |
|---|---|---|---|
| 8080 | Spring Boot | FREE | PASS |
| 5173 | Vue Vite | FREE | PASS |
| 3306 | MySQL | LISTEN，PID 3308，`mysqld.exe`，路径 `D:\mysql-8.0.39\bin\mysqld.exe` | PASS |

未发现端口冲突；本阶段未结束任何进程，也未修改任何端口配置。

---

## 6. 网络与依赖检查

### 6.1 npm

```text
> npm config get registry
https://registry.npmmirror.com

> npm ping
npm notice PING https://registry.npmmirror.com/
npm notice PONG 305ms
```

```text
> npm view vue version
3.5.47

> npm view vite version
8.4.2
```

- npm 代理：`null`，未配置异常代理。
- 系统 Node 的 npm 也指向 `https://registry.npmmirror.com`，PONG 285 ms。
- 结论：npm 源可访问，元数据查询正常。

### 6.2 Maven

| 检查 | 结果 |
|---|---|
| Maven Central HEAD | HTTP 200 |
| 阿里云镜像 metadata | HTTP 200 |
| Spring Boot 3.5.x 可用版本 | 3.5.0 – 3.5.16 |
| `spring-boot-starter-web:3.5.16` POM | HTTP 200 |
| `mysql-connector-j:9.4.0` POM | HTTP 200 |
| 真实依赖下载测试 | 成功；`slf4j-api:2.0.17` 已下载到 `D:\maven-repo` |

真实下载测试记录：

```text
mvn -B org.apache.maven.plugins:maven-dependency-plugin:3.8.1:get \
  "-Dartifact=org.slf4j:slf4j-api:2.0.17" "-Dtransitive=false"

BUILD SUCCESS
Total time: 36.575 s
jar exists: True
```

补充说明：在空目录直接使用 `dependency:get` 前缀时，Maven 因没有 POM/插件版本管理而报“无法解析插件版本”；显式指定 `maven-dependency-plugin:3.8.1` 后成功。这不是网络故障，Stage 0 的正式 POM 会固定插件版本。

### 6.3 代理

- 用户环境变量中没有 `HTTP_PROXY` / `HTTPS_PROXY` 异常代理。
- 存在 `DOUBAO_OFFICE_CLI_FORWARD_PROXY`、`DOUBAO_OFFICE_FORWARD_PROXY`，这是豆包办公 CLI 的内部转发变量，不影响 npm/Maven。
- Maven 全局 `settings.xml` 的 `proxy.host.net` 段落在注释内，未启用。

### 6.4 依赖缓存风险

- `D:\maven-repo` 在审计开始时不存在；本次测试后已创建，当前缓存约 17.4 MB（仅基础插件与 `slf4j-api`，不含 Spring Boot 全量依赖）。
- 首次正式 `mvn` 构建需要下载 Spring Boot 3.5.16、Spring Security、MyBatis-Plus、Springdoc 等依赖，预计是本阶段最耗时的网络操作。
- npm 缓存当前位于 `C:\Users\Administrator\AppData\Local\Doubao\User Data\sandbox_runtime\.cache\node\npm-cache`，属于 Agent 沙箱缓存；系统 npm 也会受当前环境变量影响。项目依赖以 `node_modules` 为准，缓存丢失只影响重装速度。

---

## 7. 微信小程序调试环境

### 7.1 安装情况

| 项目 | 实测 |
|---|---|
| 安装目录 | `D:\微信web开发者工具` |
| 主程序 | `微信开发者工具.exe` 存在 |
| CLI | `D:\微信web开发者工具\cli.bat` 存在 |
| 版本文件 | `latestNw: 0.54.1`，`previousNw: 0.49.3` |
| 当前进程 | 审计时未运行 |

### 7.2 CLI 实测

```text
> D:\微信web开发者工具\cli.bat --help
cli
Commands:
  cli cloud            CloudBase commands
  cli open             Open IDE / IDE project
  cli login            re-login IDE
  cli islogin          #islogin-desc
  cli preview          preview
  ...
```

CLI 本身可以执行。继续检查登录状态：

```text
> D:\微信web开发者工具\cli.bat islogin
[error] IDE service port disabled. To use CLI Call, please enter y to confirm enabling CLI capability,
or manually open IDE -> Settings -> Security Settings, and set Service Port On.
[error] 工具的服务端口已关闭。要使用命令行调用工具，请手动打开工具 -> 设置 -> 安全设置，将服务端口开启。
```

结论：**工具安装正常，但 CLI 服务端口处于关闭状态**。这不影响手动打开 GUI 开发，但会影响后续用 CLI 自动化打开项目、预览、构建 npm。

### 7.3 需要手动完成的设置

1. 打开微信开发者工具并登录（扫码）。
2. 进入 **设置 → 安全设置 → 服务端口**，开启服务端口。
3. 进入项目后，在 **详情 → 本地设置**（部分版本为 **设置 → 项目设置**）勾选：
   - 不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书
4. 本地 API 地址使用 `http://localhost:8080` 或 `http://127.0.0.1:8080`；真机调试时才需要局域网 IP 和防火墙放行。
5. 当前不要求正式 AppID；可使用测试号/游客模式先开发，具体以当前工具版本为准。

本阶段未启动 GUI、未创建小程序项目，因此“能创建/打开本地项目”标记为 **NOT TESTED**，不做虚报。

---

## 8. 工程目录检查

| 项目 | 实测 |
|---|---|
| 目录 | `D:\vibe coding\EasyExam` |
| 是否存在 | 是 |
| 条目数 | 0（审计开始时为空） |
| 写入权限 | 通过（创建并删除临时文件成功） |
| 磁盘 | D: 已用 80.3 GB，剩余 87.8 GB |
| 上级目录 | `D:\vibe coding`，含 EasyRead、GarbageDevourer、Rebirth 等其他项目 |

本阶段已在目录下创建：

```text
EasyExam/
├── docs/
│   └── PRE_0_ENVIRONMENT_AUDIT.md
├── database/
│   └── 00_create_database.sql
└── .gitignore
```

未创建 `backend/`、`admin-web/`、`miniprogram/` 等业务工程目录，避免在命名方案未确认前产生错误结构。

### 8.1 目录命名冲突

| 来源 | 约定 |
|---|---|
| V1.0 总控任务书 | `easyexam-server` / `easyexam-web` / `easyexam-miniprogram` |
| PRE-0 任务书 | `backend` / `admin-web` / `miniprogram` |

两者只能选一套。建议采用 **V1.0 总控任务书**的命名，因为它是项目级锁定约定，后续 README、启动脚本、文档都以此为基准；PRE-0 的写法是“建议结构”，可作为可选项。需要用户确认。

---

## 9. Git 检查

| 项目 | 实测 |
|---|---|
| Git 版本 | 2.50.1.windows.1 |
| 安装路径 | `D:\Git\cmd\git.exe` |
| 是否在 PATH | 否；`git` 命令直接调用失败 |
| 工程目录是否 Git 仓库 | 否，`fatal: not a git repository` |
| 全局 `user.name` | 空 |
| 全局 `user.email` | 空 |

### 9.1 建议初始化方案

1. 确认目录命名后，在 `D:\vibe coding\EasyExam` 执行 `git init`。
2. 配置仓库级身份（不修改全局配置）：
   ```powershell
   git config user.name "EasyExam Dev"
   git config user.email "easyexam@local.dev"
   ```
   或使用用户指定的姓名/邮箱。
3. 使用已生成的 `.gitignore` 排除 `node_modules`、`target`、`dist`、日志、`.env`、`application-local.yml`、密钥和个人 IDE 配置。
4. 首次提交内容：`.gitignore`、`README.md`、`docs/PRE_0_ENVIRONMENT_AUDIT.md`、`database/00_create_database.sql`，以及 Stage 0 的三个工程骨架。
5. 首次提交时间点：Stage 0 三个工程都能启动后，做一次 `chore: initialize project skeleton` 提交。
6. 不覆盖任何现有仓库、不删除历史记录；当前目录没有 `.git`，不存在覆盖风险。

本阶段**未执行** `git init`，等待命名方案与提交身份确认。

---

## 10. 问题清单与解决方案

| ID | 问题 | 影响 | 解决方案 | 是否阻塞 |
|---|---|---|---|---|
| R1 | 未发现 JDK 17，默认 JDK 21 | 与“技术栈锁定 Java 17”表述不一致 | 方案 A（推荐）：用 JDK 21 + `maven.compiler.release=17`，已实测可编译 Java 17 字节码；方案 B：另装 JDK 17 并切换 `JAVA_HOME` | 需确认，不硬阻塞 |
| R2 | `easyexam` / `easyexam_dev` 不存在 | 后端无法连接项目库 | 审核并执行 `database/00_create_database.sql`（先替换密码） | 需确认后执行 |
| R3 | 微信开发者工具服务端口关闭 | CLI 自动化不可用 | GUI：设置 → 安全设置 → 开启服务端口 | 手动，不阻塞 GUI 开发 |
| R4 | Git 不在 PATH，提交身份为空 | `git` 命令失败、无法提交 | 脚本中使用 `D:\Git\cmd\git.exe` 或把 `D:\Git\cmd` 加入 PATH；配置仓库级身份 | 需配置，不硬阻塞 |
| R5 | Maven 本地仓库缺少 Spring Boot 全量依赖 | 首次构建下载量大、耗时长 | Stage 0 先做一次依赖预热构建；不要在 Day 1 才首次下载 | 时间风险 |
| R6 | MySQL root 免密、`bind_address=*` | 本地/局域网安全风险 | 应用改用 `easyexam_dev`；确认不影响 EasyRead 后再加固 root、限制 bind | 风险项，暂不改 |
| R7 | MySQL 与 EasyRead 共用实例/datadir | 实例级操作可能影响既有项目 | 只新建 `easyexam` 库；不重启、不改端口、不改 root 密码；不碰 `easyread` | 约束项 |
| R8 | 两套 Node（22.23.2 / 26.15.0） | 构建结果、缓存、lockfile 可能不一致 | Stage 0 固定一套（建议系统 Node 26.15.0，Vite 8 已声明支持）；脚本显式设置 PATH | 需规范 |
| R9 | 路径含空格 `D:\vibe coding\EasyExam` | 脚本未加引号时可能失败 | 所有 PowerShell/批处理路径统一加双引号 | 低风险 |
| R10 | Vite 8.4.2 为最新大版本 | 生态兼容性需验证 | 锁定具体版本；Stage 0 先跑最小 `npm run dev` 验证，不追 latest | 低风险 |

---

## 11. 尚需用户手动完成的事项

请按顺序确认/执行：

- [ ] **确认 JDK 方案**：A. 使用现有 JDK 21 + `release 17`（推荐，零安装）；B. 安装 JDK 17 并切换 `JAVA_HOME`。
- [ ] **确认数据库账号创建**：审阅 `database/00_create_database.sql`，替换 `__EASYEXAM_DB_PASSWORD__` 为强密码，授权执行；或由用户自行在 MySQL 中执行。
- [ ] **开启微信开发者工具服务端口**：打开工具 → 登录 → 设置 → 安全设置 → 服务端口开启。
- [ ] **关闭小程序域名校验**：项目 → 详情 → 本地设置 → 不校验合法域名、web-view、TLS 及 HTTPS 证书。
- [ ] **配置 Git 提交身份**：提供 `user.name` / `user.email`，或同意使用仓库级默认值 `EasyExam Dev <easyexam@local.dev>`。
- [ ] **确认目录命名**：采用 V1.0 的 `easyexam-server / easyexam-web / easyexam-miniprogram`（推荐），还是 PRE-0 的 `backend / admin-web / miniprogram`。
- [ ] **可选：批准 Maven 依赖预热**：Stage 0 首次构建会下载 Spring Boot 3.5.16 等依赖，预计占用数百 MB、耗时数分钟。

---

## 12. 最终判定

### 12.1 当前能否正式开始考易通开发？

**可以，但属于 CONDITIONAL PASS。** 机器具备 JDK、Maven、Node、MySQL、Git、微信开发者工具和足够磁盘空间；没有发现硬性 FAIL。必须先确认 JDK 方案、数据库账号、微信服务端口、Git 身份和目录命名，才能进入 Stage 0 的正式脚手架与联调。

### 12.2 还有哪些必须由用户完成的操作？

见第 11 节清单。最关键的是：

1. JDK 方案确认（推荐 JDK 21 + release 17）。
2. 数据库账号 SQL 审核与执行授权。
3. 微信开发者工具服务端口开启。
4. Git 提交身份确认。
5. 目录命名确认。

### 12.3 是否存在影响 72 小时工期的环境风险？

存在，但可控：

- **Maven 首次下载**：本地仓库目前只有约 17.4 MB 基础构件，缺少 Spring Boot 3.5.x 全量依赖；首次构建可能占用 10–30 分钟，建议 Stage 0 预热，避免占用 Day 1 开发时间。
- **JDK 版本偏差**：若坚持 JDK 17 而临时安装/切换，可能引入 IDE、Maven、环境变量不一致；建议直接用 JDK 21 + release 17。
- **微信工具手动配置**：服务端口、域名校验、登录扫码都需要人工；未完成会影响 CLI 自动化和小程序联调。
- **MySQL 共用实例**：与 EasyRead 共用 datadir，任何实例级改动都可能影响既有项目；本项目只新建 `easyexam` 库，风险可控。
- **Node 双版本**：Agent 沙箱 Node 22 与系统 Node 26 并存，Stage 0 必须固定一套，否则可能出现“Agent 能跑、用户终端跑不起来”。

### 12.4 建议下一阶段从哪里开始？

**Stage 0：工程骨架与三端启动验证**，顺序建议：

1. 确认目录命名，创建 `easyexam-server` / `easyexam-web` / `easyexam-miniprogram`（或用户确认的另一套）。
2. 执行数据库初始化 SQL，创建 `easyexam` 与 `easyexam_dev`，验证账号连接。
3. 创建 Spring Boot 3.5.16 最小工程，配置 Java `release 17`，验证 `mvn spring-boot:run` 启动 8080。
4. 创建 Vue 3 + Vite 最小工程，验证 `npm run dev` 启动 5173。
5. 创建微信原生小程序最小工程，验证开发者工具能打开并显示页面。
6. 写入 `docs/PROGRESS.md`，记录 Stage 0 的 PASS/PARTIAL 结果。
7. 首次 Git 提交。

Stage 0 通过后再进入 Day 1 的登录、课程、题库、试卷、考试发布与 Vue 管理端开发。

---

## 13. 本阶段生成的文件

| 文件 | 用途 |
|---|---|
| `docs/PRE_0_ENVIRONMENT_AUDIT.md` | 本审计报告 |
| `database/00_create_database.sql` | 数据库与最小权限账号初始化模板（未执行） |
| `.gitignore` | Git 忽略规则，排除依赖、构建产物、日志、密钥和本地配置 |

## 14. 本阶段未执行的操作（声明）

- 未创建 `easyexam` 数据库，未创建 `easyexam_dev` 账号。
- 未修改 MySQL 的 root 密码、端口、bind-address、字符集或任何现有数据库。
- 未初始化 Git，未创建提交，未修改全局 Git 配置。
- 未安装、升级或卸载任何软件。
- 未启动 Spring Boot、Vue 或微信小程序业务工程。
- 未编写任何业务功能代码。
- 未结束任何未知进程，未修改端口配置。

---

**审计结论：CONDITIONAL PASS。等待用户确认第 11 节事项后，进入 Stage 0。**
