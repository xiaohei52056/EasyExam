# EasyExam V1.1 / A3-0 文件上传与 CloudBase / 生产存储审计

- 审计范围：`easyexam-server/.../file/**`、`StudentExamService` 附件绑定、`ReviewAttachmentAccessService`、`application.yml`、`scripts/.env.example`、相关测试与文档
- 结论：**本地磁盘存储路径已实现并经本地 HTTP/单测验证；CloudBase 仅完成接口契约与失败占位，未真正接通，不能用于生产。**

## 1. 当前实现核实

| 项目 | 实际状态 | 证据 |
|---|---|---|
| 存储抽象接口 | 已完成：`FileStorageProvider` / `CloudStorageClient` / `FileStorageService` | `file/storage/*.java` |
| 本地磁盘适配器 | 已完成：`LocalFileStorageProvider`；根目录 `${EASYEXAM_FILE_ROOT:${user.home}/.easyexam/uploads}`；两阶段删除；路径防穿越 | `LocalFileStorageProvider.java`、`FileStorageService.java` |
| CloudBase 适配器契约 | 已完成：`CloudBaseFileStorageProvider` 委托 `CloudStorageClient` 做 put/get/delete/exists 等 | `CloudBaseFileStorageProvider.java` |
| CloudBase 真实客户端 / SDK | **未实现**：主代码中无 `CloudStorageClient` 的生产 Bean，无 SDK 依赖（`pom.xml` 无 CloudBase/COS SDK）；`FileStorageConfiguration` 在缺 Bean 时注入 `UnavailableCloudStorageClient` | `FileStorageConfiguration.java`、`CloudStorageClient.java`、`UnavailableCloudStorageClient.java`；全仓库 `CloudStorageClient` 引用仅契约/占位/单测 |
| CloudBase 环境 ID | **未确定/未配置**：`application.yml` 中 `easyexam.file.cloudbase.env-id` 等全部为 `${...:}` 空默认；`.env.example` 未列任何 CloudBase 变量；README 无配置说明 | `application.yml`、`scripts/.env.example`、`README.md` |
| 凭证管理 | **未建立**：仅有 `secret-id`/`secret-key` 环境变量占位，无密钥管理/轮换/权限策略；本阶段确认仓库无真实云密钥 | 同上下载源；`git grep` 未发现 AKID/私钥/云密钥模式 |
| 存储切换配置 | 已有 `easyexam.file.storage-type: ${FILE_STORAGE_TYPE:local}`（local / cloudbase），未知类型启动失败；cloudbase 配置不合法或缺凭证时启动失败 | `FileStorageProperties.java`、`FileStorageConfiguration.java`；`CloudBaseFileStorageProviderTest`（缺失凭证 fail-fast、无真实客户端不可用、不回退本地、未知类型启动失败） |
| 默认模式 | **默认 local** | `application.yml` |
| 上传校验 | 已完成：扩展名白名单、Content-Type、文件头魔数与大小校验；业务上限 20MB；单题 60MB / 单场 200MB / 单题最多 3 附件硬限制；`FileValidationService` | `FileValidationService.java`、`StudentExamService.java` |
| 下载 / 删除 / 权限 | 本地路径已完成：Owner 访问策略（上传者/绑定所有者）、两阶段删除、`ReviewAttachmentAccessService` 仅考试归属教师可读已交卷 MEDIA 绑定附件；匿名 401、学生 403、跨教师/未交卷/TEMP/删除/未绑定 404 | `OwnerFileAccessPolicy.java`、`ReviewAttachmentAccessServiceTest`（12 项）、A2-PRE-2 HTTP 79/79 |
| 临时授权 | **未实现**：无预签名 URL / 临时凭证 / 前端直传云存储 | 所有上传下载走应用后端转发（`/api/files`、`/api/grading/attachments`） |
| 生产启动 | **不可视为可用**：设置 `FILE_STORAGE_TYPE=cloudbase` 且补齐配置/env 后，Provider 依赖的 `CloudStorageClient` 仍是 `UnavailableCloudStorageClient`，上传/下载/删除均抛 `FileStorageUnavailableException` → HTTP 503；不会自动回退 local | `CloudBaseFileStorageProviderTest.cloudBaseWithoutRealClientIsUnavailableAndNeverFallsBack`、`unavailableClientThrowsForAllOperations` |
| 本地路径泄漏 | 未发现：API 只返回 `fileKey` 与元数据，不返回 `storedPath`；下载走 Controller 流；本地 Provider 校验 key 防路径穿越 | `FileUploadResponse`、`FileDownloadResponseFactory`、静态审计 |
| 文件权限绕过 | 未发现（本地策略）：所有文件接口需认证；Owner 与 Review 策略分别校验；A2-PRE-2 与单测覆盖跨用户/跨教师/跨考试/非 MEDIA/未交卷 | 同上 |
| 真实云存储验收 | **未执行**：无真实上传/下载/删除/临时凭证/权限/断网/失败恢复证据；单测使用内存 Mock 客户端 | `CloudBaseFileStorageProviderTest` 仅验证委托与失败路径 |
| 生命周期与成本 | **缺口**：TEMP / PENDING_DELETE 无定时清理任务；未绑定上传无配额/频控；本地默认目录在服务器用户目录，随实例迁移/重装丢失风险；A2-5 测试夹具为合成 PNG 头+文本 | 全局搜索无 `@Scheduled`/cleanup；`file_object` 现有 TEMP 28、BOUND 57、DELETED 36 |

## 2. 8.1 检查清单逐项回答

| 检查问题 | 回答 |
|---|---|
| CloudBase 环境 ID 是否已确定？ | 否。配置项默认空，仓库和 `.env.example` 均无实际值。 |
| 是否有可用云存储配置？ | 否。只有占位配置键。 |
| 是否有真实 SDK 或客户端实现？ | 否。无 CloudBase/COS SDK 依赖，无真实 `CloudStorageClient` Bean。 |
| 是否支持上传？ | 本地：是；CloudBase：否（503）。 |
| 是否支持下载？ | 本地：是；CloudBase：否（503）。 |
| 是否支持删除？ | 本地：是；CloudBase：否（503）。 |
| 是否有访问凭证管理？ | 否。仅环境变量占位，无密钥托管/轮换。 |
| 是否能处理临时授权？ | 否。 |
| 是否能在生产环境启动？ | 能启动但不可用：cloudbase 模式不成立；local 模式可启动但仅本地盘且无持久化/备份保障。 |
| 是否有本地存储和云存储切换配置？ | 有配置键 `FILE_STORAGE_TYPE`（取值 `local` 或 `cloudbase`）；cloudbase 真实实现缺失，切换后不可用。 |
| 是否存在本地文件路径泄漏？ | 未发现。 |
| 是否存在文件权限绕过？ | 未发现（策略有单测/HTTP 证据）。 |

## 3. 生产存储方案比较（仅评估，不购买、不创建资源）

> 成本为**量级估算（人民币/月，按低配课程/答辩规模，2026 年常见按量/包月区间口径）**，仅用于方案取舍；实际价格以腾讯云官网结算页为准，本阶段未采购。

| 维度 | A. 腾讯云 CloudBase 云开发 | B. 腾讯云 CVM + MySQL + 本地文件存储 | C. 腾讯云 CVM + MySQL + COS 对象存储（推荐） | D. 其他低成本方案 |
|---|---|---|---|---|
| 典型构成 | CloudBase 云托管/静态托管 + 云数据库/云存储（或 CloudBase 存储） | 1 台 CVM/轻量应用服务器，Nginx + Spring Boot + MySQL + 本机磁盘 | CVM/轻量 + MySQL（可同机初版）+ COS 桶 + Nginx HTTPS | 轻量应用服务器/CVM + COS，或 Serverless 容器（SCF/云托管）+ 对象存储；本阶段不选自建 MinIO 集群 |
| 初始成本 | 可能有免费额度/低门槛按量，但云托管与数据库组合需核实；Java/Spring Boot 需容器适配 | 最低（单台服务器复用，无对象存储费） | 低（服务器 + COS 按量，测试/答辩量对象存储费通常为几元到十几元级） | 与 B/C 类似，可能更低或需更多适配 |
| 月度成本量级（估算） | 低–中；Serverless 需看运行时长、流量、DB 规格，流量/请求突发可能高于包月 | 约 30–100 元级（轻量/CVM 最低配，不含域名与 SSL；托管 MySQL 另计） | 约 50–160 元级（CVM/轻量 + 托管 MySQL 或自建 MySQL + COS 按量 + 域名/证书） | 约 30–150 元级；若 Serverless 冷启动/运行时长不可控，答辩峰值成本有不确定性 |
| 部署难度 | 中高：需容器/Serverless 适配、构建发布流程、CloudBase 存储鉴权与 SDK 接入；与当前"无 Docker/单体 Spring Boot + 外部 MySQL"结构差异大 | 低–中：传统单体最直接；需自己维护系统补丁、MySQL 备份、磁盘容量与单点风险 | 中：需写 COS 适配器与凭证注入、配置桶权限/生命周期；但 Nginx+jar 部署模型与当前一致 | 中；Serverless 方案与现结构适配成本类似 A |
| 文件存储 | CloudBase 存储（对象存储能力）；Java 侧需 SDK/签名 | 本机磁盘：最快，但扩容/迁移/多实例/备份弱，磁盘故障即丢文件 | COS：高耐久、可扩容、可设私有读写 + 临时签名/COS SDK，适合 MEDIA 附件 | 对象存储为主 |
| 数据库支持 | CloudBase 提供文档/MySQL 类数据库，但与本项目 MyBatis-Plus + MySQL 8 连接拓扑需核查；不建议为文件存储改造 DB | MySQL 8 可同机或托管；需自己做备份恢复 | MySQL 8 可同机或托管；备份/升级路径清晰 | 同 B/C |
| HTTPS | CloudBase 自带 HTTPS 网关/静态托管 | CVM 需 Nginx + 免费 SSL 证书（如 Let's Encrypt/腾讯云证书） | 同 B；域名可直达后端/前端 | 视方案；需域名备案与证书 |
| 公网访问 | 平台域名/自定义域名，需备案与平台约束 | 需公网 IP、域名备案、安全组 | 需公网 IP、域名备案、安全组、COS 桶私有权限 | 类似 |
| 微信小程序兼容性 | 平台原生友好，但小程序需 HTTPS 合法域名配置；不影响当前小程序接口模式 | 可配置 request 合法域名；需 HTTPS | 可配置 request 合法域名（图片/附件经后端或预签名 HTTPS）；可满足 uploadFile/downloadFile 合法域名 | 需同样满足 HTTPS/合法域名 |
| 后期扩展能力 | 高（平台化），但绑定腾讯云生态与学习成本 | 低–中：单机单点，扩容需升级/拆分 | 高：应用无状态化后可多实例，文件与数据库解耦 | 中–高 |
| 答辩演示稳定性 | 中：依赖云托管冷启动/配额与容器适配，现场风险较大 | 中高：单机简单稳定，但磁盘/数据库不能水平扩展；需演示前备份 | **高**：单体部署与现有代码最接近，COS 高可用，演示可回退本地存储 | 中；Serverless 冷启动与网络需额外验证 |
| 对当前代码改造量 | 大：需 CloudBase Java 客户端/容器部署/配置体系，当前 `CloudBaseFileStorageProvider` 仍无真实 Client | 小（当前 local 已可用）；但生产持久化/备份需补 | **中**：新增 COS 版 `CloudStorageClient`（或对象存储 Provider）+ 环境变量 + 桶私有权限/生命周期，改动集中在 `file/storage` 与配置 | 视选型 |

### 3.1 推荐方案

**推荐：C. 腾讯云 CVM（或轻量应用服务器）+ MySQL 8 + 腾讯云 COS + Nginx HTTPS**；预算更紧且仅短期单机演示时，可先以 **B** 上线（必须配每日 `mysqldump` 导出到本地/异地并演练恢复），但 V1.1 正式发布仍建议 C。

理由：

1. 当前后端是单体 Spring Boot + 外部 MySQL 8；C/B 与现有代码和启动方式最接近，A3-3 改动最小、演示最稳。
2. 文件存储走 COS 可把 MEDIA 附件从服务器磁盘解耦，具备持久性、扩容、生命周期清理、最小权限访问能力，比本地盘可靠，也比把 Spring Boot 迁移到 CloudBase 云托管更可控。
3. CloudBase 更适合作为微信端 BaaS/Serverless 方案；当前项目约束明确不引入 Docker/微服务，且 CloudBase 真实客户端尚未实现。若负责人坚持使用 CloudBase，则至少需先完成真实 Java SDK Client、环境 ID、云存储/云数据库兼容性与冷启动验证，不建议在答辩前切换整栈。
4. 若未来需要预签名直传：可在 COS 方案下新增"后端签发临时上传凭证/预签名 URL"，文件仍经 `/api/files` 权限模型登记；不要在客户端保存永久密钥。

### 3.2 A3-2 最低验收清单（供后续阶段使用，本阶段不执行）

- [ ] 选定方案（建议 COS；CloudBase 仅作备选需负责人确认）。
- [ ] 用环境变量/密钥管理注入 SecretId/SecretKey、bucket、region、endpoint/domain；仓库不出现真实凭证。
- [ ] 新增真实 `CloudStorageClient` 生产 Bean（COS SDK 或 CloudBase SDK），保留 local 适配器用于离线开发/演示。
- [ ] 真实上传、下载、删除、存在性检查、跨用户/跨教师访问拒绝、存储不可用时错误路径与回退保护。
- [ ] 切换开关与缺配置 fail-fast；日志脱敏（不打签名 URL/密钥）。
- [ ] 桶私有读写、CORS（如需直传）、生命周期规则清理 TEMP/PENDING_DELETE、单用户/单次上传配额。
- [ ] 真实网络/公网 HTTPS 下的小程序上传/下载/预览验收，并与本地存储回归对比。
- [ ] 保留本地存储作为本地开发默认，确保同一测试套件对两种 Provider 均可验证。

## 4. 结论

- **CloudBase 没有真正接通**：不能把契约接口、单元测试 Mock、配置键与 `UnavailableCloudStorageClient` 当作云存储能力。
- 本地存储与文件权限/校验链路质量较好，但只适合本地开发和答辩离线兜底，不满足生产持久化要求。
- 建议 A3-2 采用 **COS 对象存储适配**作为 V1.1 正式生产方案；若负责人偏好 CloudBase，必须在 A3-2 决策点单独确认成本与改造范围。