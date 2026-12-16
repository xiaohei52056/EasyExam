# EasyExam V1.1 / A3-0 公网部署与网络配置审计

- 审计对象：`application.yml`、`SecurityConfig`、Vite 配置、Axios 封装、`app.js`、`request.js`、`project.config.json`、`app.json`、README 与 scripts
- 结论：**当前不具备公网部署条件（2 个 P0：P0-01 小程序生产网络配置；P0-02 三端生产配置与公网入口缺失）**。本地运行配置清楚可用，但所有端都仍按"本机地址 / 本地开发"假设运行。

## 1. 后端公网部署检查

| 检查项 | 实况 | 判定 |
|---|---|---|
| `127.0.0.1` / `localhost` 是否写死 | `application.yml` 数据源默认 `${DB_HOST:localhost}`、用户名默认 `easyexam_dev`、密码默认空；服务未显式写 `server.address`（默认绑定全部网卡，由 Spring Boot 决定）；健康探测地址 `127.0.0.1:8080` 只存在于脚本/前端 | 地址可通过 `DB_HOST` 等覆盖，但默认值是本地开发值；生产必须显式注入 |
| 数据库地址可配置 | 是：`DB_HOST/DB_PORT/DB_NAME/DB_USERNAME/DB_PASSWORD` 环境变量占位 | 通过，但默认值不是生产安全值 |
| 端口可配置 | `server.port: 8080` 固定；Spring Boot 允许 `SERVER_PORT` 环境覆盖，但仓库未声明/未验证生产端口策略 | 部分 |
| JWT 密钥安全注入 | `${JWT_SECRET:}`；`JwtService` 校验至少 32 字节，空/过短启动失败；`scripts/.env.local` 被忽略；`git grep` 未发现仓库内真实 JWT | 通过（fail-fast），但无密钥轮换/托管方案 |
| 生产 Profile | 无：`resources/` 只有 `application.yml`，无 `application-prod.yml`、无 profile 文档、无生产启动脚本 | **缺失（P0-02）** |
| 健康检查 | 有：`/api/health`、`/api/health/db`（均 PUBLIC） | 有，但 `/api/health/db` 泄漏数据库元信息且不适合暴露公网（P1-06）；无 liveness/readiness 区分 |
| 日志配置 | `logging.level.com.easyexam: INFO`；无文件路径/滚动/保留天数；无访问日志/请求 ID；运行脚本靠重定向输出 | 不足（P2-07） |
| 错误脱敏 | `GlobalExceptionHandler` 返回统一文案，不返回堆栈；但异常日志可能含原始消息；生产需确认不记录请求体/凭证 | 基本通过 / 需日志审计 |
| CORS | `SecurityConfig` 仅允许 `http://localhost:5173`、`http://127.0.0.1:5173`（及对应本地来源）；未提供生产域名环境变量 | **生产跨域不可用；同源反代可绕过但需配置（P0-02）** |
| HTTPS 终止 | 无 Nginx/Caddy/CLB 配置、无证书说明、无 `server.forward-headers-strategy` 配置；应用只监听 HTTP 8080 | **缺失（P0-02）** |
| 调试配置 / 危险默认值 | `springdoc` 默认开启 `/v3/api-docs` 与 `/swagger-ui.html`（实测未鉴权 200）；`/api/health/db` 未鉴权 200；`app.version=0.3.0-day2`；Jackson/时区正确；`useSSL=false&allowPublicKeyRetrieval=true` | **存在生产风险（P0-02/P1-06）** |
| 上传限制 | multipart 25MB/26MB、业务 20MB 硬编码于 yml（业务上限可通过 `EASYEXAM_FILE_MAX_SIZE`；multipart 不可 env 覆盖）；Tomcat `max-swallow-size:32MB` | 基本可用；生产需统一调优 |
| 反向代理 / 静态资源 | 仓库无 Nginx 示例、无 systemd/Windows 服务注册脚本、无部署脚本；`scripts/run-server.ps1` 仅本地启动 | 缺失（P0-02） |

## 2. 教师端（Vue）公网部署检查

| 检查项 | 实况 | 判定 |
|---|---|---|
| API Base URL 是否支持生产配置 | 否：`src/api/http.js` `baseURL: '/api'`；无 `VITE_API_BASE_URL`/`loadEnv`；只有相对路径假设 | 需同源 Nginx 反代 `/api`；若前后端分域部署则会跨域失败（P0-02） |
| Vite 构建区分环境 | 否：`vite.config.js` 无 `loadEnv`/mode 分支；`server.host: '127.0.0.1'`、`port: 5173`、`strictPort: true`、`proxy: {'/api': 'http://127.0.0.1:8080'}` 全部写死开发值 | **缺失（P0-02）** |
| 静态资源路径 | 默认 `base: '/'`，未配置子路径；构建产物 `dist/index.html` 引用 `/assets/*`；只适合部署在域名根路径 | 若挂子目录需改 `base` |
| 公网部署后刷新路由 | 使用 Vue Router history 模式（由 `router/index.js` 配置）；仓库无 Nginx `try_files $uri $uri/ /index.html` 配置；未配置静态服务器 fallback 时刷新子路由 404 | **待 A3-3 配置（P0-02）** |
| 跨域问题 | 见后端 CORS；同源反代可解，前后端不同域需后端 CORS 生产来源 + 预检 | 未验证 |
| 401 / token 处理 | `http.js` 将 token 存 `localStorage`，请求带 Bearer；401 清 `easyexam_token`/`easyexam_user` 并跳 `/login?redirect=...`（绝对根路径，子路径部署会失效） | 可用（根路径部署） |
| 构建验证 | `npm run build` 通过；主 JS 1.74MB/gzip 563KB、CSS 383KB，>500KB 警告 | 可运行，性能待优化（P2-03） |
| 工作台/页脚本地文案 | 仍显示 Stage 0 / 本地开发 / `http://localhost:8080` 等 | 演示前需清理（P2-02） |

## 3. 微信小程序公网部署检查

| 检查项 | 实况 | 判定 |
|---|---|---|
| `apiBaseUrl` | `easyexam-miniprogram/app.js`：`globalData.apiBaseUrl = 'http://127.0.0.1:8080'` 写死 | **P0-01** |
| 是否支持生产 HTTPS 域名 | 否：无环境配置/构建变量；`utils/request.js` 直接取 `globalData.apiBaseUrl`，`utils/api.js` 的 upload/download 使用同一 baseUrl | **P0-01** |
| request 合法域名 | 微信公众平台后台未在仓库体现配置；当前 `project.config.json` 设置 `urlCheck: false`，仅关闭开发者工具校验；体验版/正式版会校验 HTTPS 合法域名 | **必须配置（P0-01）** |
| uploadFile 合法域名 | 同上；MEDIA 上传 `wx.uploadFile` 走同一域名，需单独在后台配置 uploadFile 合法域名 | **必须配置（P0-01）** |
| downloadFile 合法域名 | 同上；附件下载 `wx.downloadFile` 需配置 downloadFile 合法域名 | **必须配置（P0-01）** |
| 业务域名 / 隐私合规 | `app.json` 无 `web-view` 业务域名诉求；但 `wx.chooseMedia`、`wx.chooseMessageFile` 等隐私接口需在微信公众平台配置《用户隐私保护指引》并完成隐私声明；仓库无隐私合规文档/截图证据 | **待准备（P1-07）** |
| 开发者工具 / 本地调试 / 真机 / 正式版分离 | 未分离：单一 `apiBaseUrl`；`project.private.config.json` 被忽略（本地 IDE 设置）、`project.config.json` 固定 `appid` 与 `urlCheck:false`；无 dev/experience/prod 三套配置说明 | **P0-01 / P1-07** |
| 代码包与页面 | `app.json` 16 页；`check-miniprogram.js` PASS；无分包配置；小程序包体未测（当前文件量小，风险低） | 可用（本地） |
| 真机访问前提 | 真机访问 `127.0.0.1` 指向手机自身；需公网 HTTPS 域名且已备案（中国大陆主机）、证书有效、TLS 版本合规 | **P0-01** |
| 本地调试现状 | DevTools 通过 `urlCheck:false` + 本机 8080 可调试；A2 阶段所有 UI 证据均为 DevTools 模拟器，不是真机 | 仅本地可演示 |

## 4. 本地 / 生产配置隔离矩阵

| 配置项 | 本地现状 | 生产需要 | 当前差距 |
|---|---|---|---|
| 后端 Profile | 仅 `application.yml` | `application-prod.yml` 或等价环境变量模板，禁用 OpenAPI/诊断端点 | 缺失 |
| 数据库 | `localhost:3306/easyexam`，`easyexam_dev`（含 DDL 权限），`useSSL=false` | 独立生产库/账号（最小权限）、TLS/内网、备份 | 缺失 |
| JWT | `.env.local` 注入，120 分钟 | 密钥托管/轮换，明确过期与失效策略 | 部分 |
| 文件存储 | local `~/.easyexam/uploads` | COS/CloudBase 真实实现 + 生命周期 + 私有桶 | 缺失 |
| 前端 API | Vite dev proxy `/api` → `127.0.0.1:8080` | 生产反向代理 `/api` 同源，history fallback，HTTPS | 缺失 |
| 小程序 API | `http://127.0.0.1:8080`，`urlCheck:false` | `https://api.<domain>`，请求/上传/下载合法域名，隐私指引，体验版/正式版分离 | 缺失 |
| HTTPS | 无 | 域名备案 + 证书 + 80→443 + Nginx/CLB | 缺失 |
| 监控/日志 | 控制台日志 | 文件/集中日志、滚动、告警、健康检查 | 缺失 |
| 部署脚本 | `run-server.ps1`/`run-web.ps1` 本地脚本 | 可重复部署脚本/服务托管、启动检查、回滚 | 缺失 |

## 5. 严禁事项复核与建议

- 本审计未在仓库发现明文密码、JWT、云密钥被提交；`scripts/.env.local` 与 `project.private.config.json` 均被忽略。生产配置必须继续通过环境变量/密钥管理注入，禁止为了方便演示把真实数据库密码、JWT_SECRET、COS/CloudBase SecretKey 写入仓库或 `docs/evidence`。
- 建议 A3-3 的最小生产拓扑：`域名 → Nginx(HTTPS, 80→443) → Vue 静态 dist + /api 反代到 127.0.0.1:8080 Spring Boot → 私有 MySQL（内网/TLS 或同机最小权限账号）+ COS 私有桶`。
- 小程序端：A3-3 引入 `env.js`/构建注入（或至少明确 `config.js` 环境切换），生产为 `https://api.<domain>`，开发/体验/正式三套说明；在微信公众平台配置 request/uploadFile/downloadFile 合法域名与隐私保护指引；真机用体验版做一次完整上传/下载/恢复验证。
- 上述工作完成前，不对公网开放后端 8080、不将开发者工具 `urlCheck:false` 配置用于体验版/正式版。