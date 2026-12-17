# 《考易通 EasyExam》腾讯云 Docker 部署说明（2026-12-17）

## 1. 当前访问入口

- 教师管理端（公网）：<http://134.175.132.41/>
- 登录页：<http://134.175.132.41/login>
- 后端 API（经 Nginx 同源代理）：<http://134.175.132.41/api/>
- 健康检查：<http://134.175.132.41/api/health>、<http://134.175.132.41/api/health/db>
- 当前**无域名**，所以暂时只提供公网 IP + HTTP；后端 `8080` 与 MySQL `3306` 只存在于 Docker 内部网络，未对公网暴露（公网仅开放 TCP 22/80）。

演示账号与本地一致（见本机 `scripts/.env.local`，未写入仓库）：教师 `teacher01`，学生 `student01` / `student02`。账号密码仅用于本地/演示环境。

> 注意：HTTP 为明文传输，仅适合当前演示；正式公开使用前应绑定已备案域名并启用 HTTPS，同时修改演示账号密码、建议为服务器启用 SSH 密钥登录。

## 2. 服务器环境

| 项目 | 实际值 |
|---|---|
| 公网 / 内网 IP | `134.175.132.41` / `10.1.0.9` |
| 系统 | OpenCloudOS 9.6 x86_64 |
| 资源 | 4 vCPU / 3.6 GiB RAM / 40 GB 系统盘（无 Swap） |
| Docker | Docker CE `29.7.2`（EPOL，已 `systemctl enable --now docker`） |
| Docker Compose | `5.4.0` |
| 镜像加速 | `https://mirror.ccs.tencentyun.com` |
| 防火墙 | 腾讯云控制台已放行 TCP 80、22、ICMP；443 暂未放行 |

## 3. 部署架构与目录

```text
浏览器（教师端）
   │  http://134.175.132.41:80
   ▼
easyexam-web (nginx:1.27-alpine, 端口 80)
   ├── /assets/*、/  → /opt/easyexam/web（Vue 3 构建产物，SPA history fallback）
   └── /api/*        → http://server:8080（Docker 内部 DNS 动态解析）
                         │
easyexam-server (easyexam-server:local, JRE 17, 内部 8080)
   └── mysql:3306（Docker 内部网络，不暴露公网）
easyexam-mysql (mysql:8.0 / 8.0.46, 数据目录 /opt/easyexam/data/mysql)
```

服务器部署目录 `/opt/easyexam`：

```text
/opt/easyexam
├── compose.yaml                 # Docker Compose 编排（仓库 deploy/compose.yaml）
├── .env                         # 服务器随机密钥，权限 600，不入库
├── backend/
│   ├── Dockerfile               # eclipse-temurin:17-jre-jammy + 预构建 JAR
│   ├── healthcheck.sh
│   └── easyexam-server-0.1.0-SNAPSHOT.jar
├── web/                         # easyexam-web/dist 构建产物
├── nginx/default.conf           # 静态站点 + /api 反向代理
├── mysql-init/                  # 01_schema.sql ～ 07_v11_manual_grading_audit.sql
└── data/
    ├── mysql/                   # MySQL 持久化数据（bind mount）
    └── uploads/                 # 后端本地文件存储 EASYEXAM_FILE_ROOT
```

- `.env` 仅保存在服务器（`chmod 600`），包含随机生成的 `MYSQL_ROOT_PASSWORD`、`DB_PASSWORD`、`JWT_SECRET`；仓库只提供 `deploy/.env.example` 模板，不含任何真实密码。
- 三个容器均 `restart: unless-stopped`，Docker 服务已设置开机启动；重启服务器后容器自动恢复。
- 应用数据库账号 `easyexam_dev` 由 MySQL 官方镜像创建，仅拥有 `easyexam.*` 权限；Docker 初始化时按序执行 `01`～`07` SQL，创建 12 张表并写入演示数据（`sys_user` 3、`subject` 1、`question` 5、`paper` 1、`exam` 1）。

## 4. 资源控制（面向同机其他网站/小游戏）

服务器内存仅 3.6 GiB，已做以下限制，避免 EasyExam 抢占其他项目资源：

| 容器 | 内存硬上限 | CPU 上限 | PIDs 上限 | 当前稳定占用（2026-12-17） |
|---|---|---|---|---|
| `easyexam-web` | 64 MiB | 0.5 | 128 | 约 5 MiB |
| `easyexam-server` | 512 MiB | 1.5 | 256 | 约 210 MiB |
| `easyexam-mysql` | 640 MiB | 1.0 | 256 | 约 146 MiB |
| 合计 | ≤ 1.2 GiB（硬上限） | — | — | 约 360 MiB（实际） |

专项调优：

- JVM：`-Xms96m -Xmx256m -XX:+UseSerialGC -XX:MaxMetaspaceSize=128m`，Tomcat 最大工作线程 32、最小空闲 4，Hikari 连接池沿用默认上限 10。
- MySQL：`innodb_buffer_pool_size=96M`、单 buffer pool 实例、`performance_schema=OFF`、`max_connections=40`、`skip-log-bin`、`innodb_log_buffer_size=8M`，时区 `+08:00`，字符集 `utf8mb4`。
- Docker 全局日志轮转：`json-file`，单文件 10 MiB、最多 3 个。
- 实测整机内存已用约 1.0 GiB、**可用约 2.6 GiB**；系统盘 40 GB 已用 5.7 GB、可用 35 GB，给后续网站/小游戏留足余量。

## 5. 微信小程序联调配置

- 已把 `easyexam-miniprogram/app.js` 的 `globalData.apiBaseUrl` 从 `http://127.0.0.1:8080` 改为 `http://134.175.132.41`。
- `project.config.json` 中 `setting.urlCheck=false` 保持开启“不校验合法域名”；在微信开发者工具中打开项目即可通过公网 IP 直接联调学生端（登录、考试大厅等接口已通过公网 HTTP 验证）。
- **限制**：微信小程序真机体验版/正式版要求已备案域名 + HTTPS 合法请求域名，不能直接使用 IP。本轮按约定仅做开发者工具联调；以后购买域名并完成 ICP 备案后，再将 `apiBaseUrl` 改为 `https://你的域名`，并在微信公众平台配置 `request` 合法域名。

## 6. 常用运维命令

在服务器执行：

```bash
ssh root@134.175.132.41
cd /opt/easyexam

# 状态与日志
docker compose ps
docker stats --no-stream
docker compose logs -f --tail=100 server
docker compose logs -f --tail=100 mysql
docker compose logs -f --tail=100 web

# 启停与重启
docker compose up -d --no-build
docker compose restart server
docker compose restart web
docker compose stop
docker compose start
# 不删除 data/ 目录；不要手工删除 /opt/easyexam/data/mysql 与 data/uploads

# 修改配置后校验
docker compose config >/dev/null && echo OK
docker exec easyexam-web nginx -t && docker exec easyexam-web nginx -s reload
```

### 更新前端

本地重新构建后，将 `easyexam-web/dist/` 内容覆盖到 `/opt/easyexam/web/`（可继续用 `scripts` 外的 SFTP 工具或 `scp -r`）；`index.html` 已设置 `no-cache`，哈希静态资源缓存 30 天并启用 gzip，无需重启容器。

### 更新后端

1. 本地重新生成 JAR：`easyexam-server/target/easyexam-server-0.1.0-SNAPSHOT.jar`
2. 上传覆盖 `/opt/easyexam/backend/easyexam-server-0.1.0-SNAPSHOT.jar`
3. 服务器执行：

```bash
cd /opt/easyexam
docker compose build server
docker compose up -d --no-build --force-recreate server
```

Nginx 使用 Docker 内部 DNS `resolver 127.0.0.11 valid=10s` 动态解析 `server`，后端容器重建后无需手动重启 Nginx。若涉及数据库变更，请按既有迁移编号新增 SQL 并先备份 `data/mysql`，不要修改已执行的 01–07 迁移。

### 备份建议

```bash
cd /opt/easyexam
set -a; . ./.env; set +a
mkdir -p backups
docker exec -e MYSQL_PWD="$MYSQL_ROOT_PASSWORD" easyexam-mysql \
  mysqldump -uroot --single-transaction --routines --triggers easyexam \
  > backups/easyexam_$(date +%Y%m%d_%H%M%S).sql
# 上传文件目录：/opt/easyexam/data/uploads（可打包归档）
```

## 7. 公网验收记录（2026-12-17）

- `GET http://134.175.132.41/` → `200`（575 bytes，Vue 入口）；`GET /login` → `200`（SPA 回退正常）
- `GET http://134.175.132.41/api/health` → `200`，`status=UP`，`version=0.3.0-day2`
- `GET http://134.175.132.41/api/health/db` → `200`，`db=easyexam`，MySQL `8.0.46`，`current_user_name=easyexam_dev@%`，`status=UP`
- 公网真实教师登录：`teacher01` 角色 `TEACHER`，`/api/subjects` 1 条、`/api/questions` 5 条、`/api/papers` 1 条、`/api/exams` 1 条
- 公网真实学生登录：`student01` 角色 `STUDENT`，`/api/student/exams` 可见 1 场考试
- 静态资源：`/assets/index-CLNW0Q_q.js` → `200`，`Content-Encoding: gzip`，`Cache-Control: public, max-age=2592000, immutable`
- 容器健康：`mysql=running/healthy`、`server=running/healthy`、`web=running/healthy`（重启 `server` 容器、重启 `mysql` 容器后均自动恢复，`api/health/db` 返回 200）
- 公网端口扫描：22 OPEN、80 OPEN；443/8080/3306 CLOSED/FILTERED
- 小程序静态检查：`node scripts/check-miniprogram.js` → PASS（32 JS / 22 JSON / 18 WXML / 19 WXSS，16 页面）
- 机器可读摘要：`docs/evidence/deploy/public-verification.json`

## 8. 后续有域名后的升级步骤（待办）

1. 购买域名并完成 ICP 备案，DNS A 记录指向 `134.175.132.41`。
2. 腾讯云防火墙放行 TCP 443。
3. 为域名申请/签发 SSL 证书（腾讯云免费证书或 acme.sh），在 Nginx 增加 443 server 块并将 80 跳转 HTTPS。
4. 将小程序 `apiBaseUrl` 改为 `https://你的域名`，微信公众平台配置 request 合法域名后再做真机/体验版。
5. 修改演示账号密码，关闭公网 HTTP 明文登录，收紧 SSH 访问（建议仅密钥登录）。