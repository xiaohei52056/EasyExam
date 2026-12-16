# 《考易通》V1.1 A1-2 文件上传与安全存储基础 验收报告

> 阶段编号：V1.1 — A1-2  
> 范围：后端文件基础设施（存储抽象、本地适配器、CloudBase 生产适配配置契约、文件元数据、上传/下载/删除 API、权限与安全校验、补偿机制、测试与文档）  
> 生成日期：2026-12-16  
> 本报告所有结论均基于实际执行的命令、测试输出与隔离环境验收结果；不将规划能力描述为已实现。

---

## 1. 阶段结论

**PASS（A1-2 任务书范围内）**

已完成并通过验证的内容：

- 可替换的文件存储抽象 `FileStorageProvider`；
- 本地开发/验收适配器 `LocalFileStorageProvider`；
- CloudBase 生产适配器 `CloudBaseFileStorageProvider` 与可注入的 `CloudStorageClient` 配置契约；
- 文件元数据持久化（复用既有 `file_object`、`answer_attachment`，新增幂等迁移 `06_v11_file_storage.sql`）；
- 认证后的文件上传、受控下载、删除 API；
- 扩展名白名单、魔数识别、MIME 兼容、类别与大小校验、原始文件名清理、SHA-256 计算；
- 权限控制（当前仅上传者本人可读写；非本人统一 404）；
- 删除的引用保护与两阶段补偿（`TEMP -> PENDING_DELETE -> DELETED`）；
- 上传数据库失败时补偿删除已写入的物理对象；
- 自动化测试 130 项全部通过（A1-1/V1.0 回归 73 项 + A1-2 新增 57 项）；
- 隔离数据库 + 隔离存储根目录下的真实 HTTP 验收 35 项全部通过；
- 演示开发库数据零变化（仅 06 新增列），01–05 迁移脚本未修改。

**明确边界与未验收项：**

- **CloudBase 生产适配器真实连通未验收**：本机没有 CloudBase 环境参数、真实凭证与云存储 SDK 依赖。已完成接口、配置契约、缺少配置启动失败、配置齐备但无真实客户端时返回 503 且不回退本地的验证；未伪造任何云端连通结果。生产启用前需接入真实 `CloudStorageClient` 并完成云端实测。
- 本阶段未实现学生多媒体作答流程、答案绑定、阅卷、教师/学生页面（属于后续阶段，不在 A1-2 范围内）。
- 具体未完成事项与风险见第 15 节。

---

## 2. 分支与 HEAD

- 仓库：`D:\vibe coding\EasyExam`
- 当前分支：`feature/v1.1-a1-file-storage`
- 分支基线上游 HEAD：`319de832f9d3685a5069fd7a9b48f6271448def6`（包含 A1-1 提交 `3a617e8a97438c05ed55fa982a623188c2ac57f5`）
- `main` 未被修改、未重写历史。
- 本阶段全部提交完成后，`git status --short` 为空（clean）。

---

## 3. 全部提交哈希

| 顺序 | 提交哈希 | 提交信息 | 主要内容 |
|---|---|---|---|
| 1 | `c3de004e7964010030d5b6f2678c2a5e7cf33c3c` | `feat: add file storage abstraction` | 存储接口、本地适配器、CloudBase 适配器与工厂、验证服务、配置项、06 迁移脚本 |
| 2 | `545937d076748f6f9ba8fa2db553c9f1b88a28ac` | `feat: implement authenticated file upload and download` | 文件实体/Mapper/DTO、上传与下载服务及接口、安全配置、multipart 异常处理 |
| 3 | `a4133aea70ab863881360d9f83de925dc1c84fd6` | `feat: add file deletion and reference protection` | 两阶段删除、引用/绑定保护、幂等删除、补偿失败收敛 |
| 4 | `61626d69f2e8503b296f41d54a09c1c313999bd8` | `test: add file security and storage coverage` | 6 个测试类、57 项 A1-2 自动化测试 |
| 5 | 本报告所在提交 | `docs: record v1.1 a1-2 acceptance` | 验收报告、测试与 HTTP 验收证据；最终 HEAD 哈希见交付执行报告 |

---

## 4. 存储架构图

```text
客户端（教师 / 学生，Authorization: Bearer <JWT>）
                    │
                    ▼
        FileController  (/api/files)
        ├── POST   /api/files            (multipart file + 可选 kind)
        ├── GET    /api/files/{fileKey}  (受控流式下载)
        └── DELETE /api/files/{fileKey}  (两阶段删除)
                    │
                    ▼
          FileStorageService
            ├── FileValidationService ── 扩展名白名单 / 魔数 / MIME / 类别 / 大小 / 文件名清理 / SHA-256
            ├── FileAccessPolicy ─────── OwnerFileAccessPolicy（当前仅上传者本人）
            ├── FileObjectMapper ─────── MySQL file_object（元数据 + storage_provider）
            ├── AnswerAttachmentMapper ─ MySQL answer_attachment（引用检查）
            └── FileStorageProvider
                  ├── LOCAL ──► LocalFileStorageProvider
                  │              根目录校验 / 禁止 Git 仓库内 / storageKey 路径校验 / 临时文件原子写入
                  └── CLOUDBASE ──► CloudBaseFileStorageProvider
                                      └── CloudStorageClient
                                            ├── 真实云存储客户端（后续接入）
                                            └── UnavailableCloudStorageClient（当前默认，显式 503）
```

**存储抽象接口职责（`FileStorageProvider`）：**

| 方法 | 说明 |
|---|---|
| `providerName()` | 返回 `LOCAL` 或 `CLOUDBASE`，写入 `file_object.storage_provider` |
| `store(storageKey, content, sizeBytes, contentType)` | 写入对象；失败抛出受控 `FileStorageException` |
| `open(storageKey)` | 打开输入流；对象不存在抛出 `notFound=true` 的受控异常 |
| `delete(storageKey)` | 删除对象，返回是否实际删除；不存在返回 `false`（幂等） |
| `exists(storageKey)` | 判断对象是否存在 |

业务层只依赖随机 `storageKey` 与抽象接口，不接触物理路径、不依赖任何云厂商 SDK。

---

## 5. 本地存储实现

实现类：`com.easyexam.file.storage.LocalFileStorageProvider`

- 根目录配置：`easyexam.file.local.root`（环境变量 `EASYEXAM_FILE_ROOT`），默认 `${user.home}/.easyexam/uploads`，位于仓库外。
- 根目录安全校验：
  - 配置为空或不可写时启动失败；
  - 根目录或其任一上级目录存在 `.git`（目录或文件）时拒绝启动，禁止把上传文件写进 Git 仓库。
- `storageKey` 格式：`yyyy/MM/<32位随机UUID>.<校验后的扩展名>`；随机文件名不沿用原始文件名，避免路径注入与文件名碰撞。
- 路径校验：拒绝空值、反斜杠、绝对路径、`..`、`.`、连续斜杠、非法字符；规范化后必须仍位于根目录内。
- 写入方式：先创建目标父目录，写入临时文件 `.upload-*.tmp`，校验写入字节数与预期一致后再原子移动到目标文件；失败清理临时文件。
- 删除：`Files.deleteIfExists`，文件本来不存在返回 `false`（删除接口据此幂等收敛为 `DELETED`）。
- `.gitignore` 补充 `.easyexam-uploads/`、`easyexam-uploads/` 防护规则（原有 `uploads/`、`temp/`、`tmp/` 保留）。

---

## 6. CloudBase / 对象存储适配与真实连通情况

### 6.1 接口与适配器

- `CloudStorageClient`：最小对象存储客户端契约（`putObject/getObject/deleteObject/objectExists`），以独立 Spring Bean 注入。
- `CloudBaseFileStorageProvider`：
  - `providerName()` 返回 `CLOUDBASE`；
  - 通过 `CloudStorageClient` 执行桶内对象操作，不直接依赖任何云厂商 SDK；
  - 配置缺失或非法时直接启动失败，绝不回退本地磁盘。
- `UnavailableCloudStorageClient`：当前仓库无真实 CloudBase SDK/凭证时的默认实现，所有操作抛出 `FileStorageUnavailableException`，由业务层映射为受控 HTTP 503。

### 6.2 配置契约（环境变量 → `application.yml`）

| 配置项 | 环境变量 | 必填 | 说明 |
|---|---|---|---|
| `easyexam.file.storage-type` | `FILE_STORAGE_TYPE` | 是（默认 `local`） | 仅支持 `local` / `cloudbase`；其他值启动失败 |
| `easyexam.file.cloudbase.env-id` | `CLOUDBASE_ENV_ID` | `cloudbase` 模式必填 | CloudBase 环境 ID |
| `easyexam.file.cloudbase.bucket` | `CLOUDBASE_BUCKET` | `cloudbase` 模式必填 | 对象存储桶名 |
| `easyexam.file.cloudbase.region` | `CLOUDBASE_REGION` | `cloudbase` 模式必填 | 区域 |
| `easyexam.file.cloudbase.secret-id` | `CLOUDBASE_SECRET_ID` | `cloudbase` 模式必填 | 访问凭据 ID，仅通过环境注入，不写入仓库 |
| `easyexam.file.cloudbase.secret-key` | `CLOUDBASE_SECRET_KEY` | `cloudbase` 模式必填 | 访问密钥，仅通过环境注入，不写入仓库 |
| `easyexam.file.cloudbase.endpoint` | `CLOUDBASE_ENDPOINT` | 否 | 自定义访问端点 |

### 6.3 已执行的验证（非真实连通）

1. **缺少配置启动失败**：以 `FILE_STORAGE_TYPE=cloudbase` 且不提供任何 `CLOUDBASE_*` 启动打包后的 JAR，进程退出码 1，日志明确输出 `CloudBase 存储配置缺失: easyexam.file.cloudbase.env-id，禁止回退到本地存储`，且本地根目录未被创建。证据：`docs/evidence/v11-a1-2/cloudbase-missing-config-failfast.txt`。
2. **配置齐备但无真实客户端**：使用完整合成测试配置（非生产凭证）启动服务（端口 18082），教师登录后上传合法文件，返回 HTTP 503 / 业务码 503 / `文件存储服务暂时不可用`；`file_object` 行数上传前后均为 4，未落库；本地回退目录未被创建。证据：`docs/evidence/v11-a1-2/cloudbase-unavailable-contract.txt`。
3. **单元测试**：`CloudBaseFileStorageProviderTest` 6 项通过（委托 fake `CloudStorageClient`、缺失配置失败、无客户端 503、未知类型失败等）。

### 6.4 真实 CloudBase 连通结论

**未验收 / NOT ACCEPTED**：当前环境没有 CloudBase 环境与真实凭据，也没有接入云厂商 SDK 依赖。本报告不声称已完成真实 CloudBase 读写验证。后续接入真实 `CloudStorageClient` 后，必须重新执行上传、下载、删除、权限与隔离环境的云端验收，并将证据补充到单独验收记录。

---

## 7. 数据库字段与迁移

### 7.1 既有表复用与新增字段

`file_object`（A1-1 已建，本阶段新增 1 列）：

| 字段 | 说明 |
|---|---|
| `id` | 自增主键 |
| `file_key` | 随机对外标识 `f_<32位十六进制>`，唯一键 `uk_file_key` |
| `original_name` | 清理后的原始文件名 |
| `stored_path` | 存储键（本地为相对路径 / 云端为 objectKey） |
| `content_type` | 服务端校验后的规范 MIME 类型 |
| `file_kind` | `IMAGE` / `AUDIO` / `VIDEO` / `DOC` |
| `size_bytes` | 字节数 |
| `sha256` | 小写十六进制 SHA-256 |
| `uploader_id` | 上传者用户 ID（外键 `sys_user`） |
| `status` | `TEMP` / `PENDING_DELETE` / `BOUND` / `DELETED` |
| `bound_record_id` | 绑定的考试记录 ID（外键 `exam_record`，可空） |
| `bound_question_id` | 绑定的题目 ID（外键 `question`，可空） |
| `storage_provider` | **本阶段新增**：`VARCHAR(32) NOT NULL DEFAULT 'LOCAL'`，记录 `LOCAL` / `CLOUDBASE` |
| `created_at` / `updated_at` | 创建/更新时间 |

`answer_attachment`（A1-1 已建，本阶段未改结构，用于删除引用检查）：`id, answer_record_id, exam_record_id, question_id, file_id, sort_order, created_at, updated_at`。

### 7.2 迁移脚本

- 新增：`database/06_v11_file_storage.sql`
  - 仅做增量变更：`ALTER TABLE file_object ADD COLUMN storage_provider VARCHAR(32) NOT NULL DEFAULT 'LOCAL' COMMENT '存储提供者：LOCAL / CLOUDBASE' AFTER updated_at`；
  - 通过 `information_schema.columns` + 动态 SQL 实现幂等，可重复执行；
  - 不写死 `USE` 数据库。
- 新增回滚：`database/06_v11_rollback.sql`
  - 仅在列存在时删除 `storage_provider`；脚本注释明确警告会丢失列数据、执行前须再次备份。
- **01–05 迁移脚本零修改**（`git diff --name-only -- database/01_schema.sql ... database/05_v11_rollback.sql` 输出为空）。

### 7.3 迁移验证结果

证据：`docs/evidence/v11-a1-2/migration-validation.txt`

- 隔离克隆库 `easyexam_a1_2_test` 上：06 迁移连续执行两次成功（幂等）；回滚脚本连续执行两次成功（幂等），列存在数为 0；回滚后重新执行 06 成功，列恢复存在（数量 1）；
- 开发库 `easyexam`：06 迁移连续执行两次成功；`storage_provider` 列存在；所有业务表行数与迁移前基线完全一致；
- 备份：执行迁移前已完成开发库备份 `D:\vibe coding\EasyExam-backups\easyexam-pre-v11-a1-2-20261216-120346.sql`，大小 `249470` 字节，SHA-256 `17D490EF13B481E1383C4BD58319CE98858F5B69D5F49EBD108E7066BD4DD889`（备份位于仓库外，不提交）。

---

## 8. API 请求响应示例

统一鉴权：`Authorization: Bearer <JWT>`；除 `POST /api/auth/login`、`/api/health/**`、Swagger 相关路径外均需登录，`/api/files/**` 要求已认证（教师、学生均可访问，访问范围由所有者策略控制）。

### 8.1 上传文件

```http
POST /api/files
Authorization: Bearer <JWT>
Content-Type: multipart/form-data

file=<binary>   （必填，表单字段名 file）
kind=DOC        （可选：IMAGE / AUDIO / VIDEO / DOC；提供时必须与识别结果一致）
```

真实隔离验收响应示例（教师上传 `教师演示.pdf`）：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "fileId": "f_eb2ea60b8d674472ab7c074ba5bd7501",
    "fileKey": "f_eb2ea60b8d674472ab7c074ba5bd7501",
    "kind": "DOC",
    "originalName": "教师演示.pdf",
    "contentType": "application/pdf",
    "sizeBytes": 78,
    "sha256": "64a08ce63e6ad8d4d68cc790f31aaee2e2ae2d2f1af8648a8b011aac885e886d",
    "status": "TEMP",
    "uploadedAt": "2026-12-16 12:16:29",
    "url": "/api/files/f_eb2ea60b8d674472ab7c074ba5bd7501"
  }
}
```

说明：

- `fileId` 与 `fileKey` 为同一随机文件标识（`f_` + 32 位十六进制），供后续答题绑定引用；
- 响应不包含 `storedPath`、`storageProvider`、物理路径或永久公开 URL；
- `url` 为受控接口相对地址，访问仍需登录鉴权与所有者校验。

### 8.2 下载文件

```http
GET /api/files/{fileKey}
Authorization: Bearer <JWT>
```

成功响应：HTTP 200，二进制流；真实验收响应头：

```http
Content-Type: application/pdf
Content-Disposition: attachment; filename="____.pdf"; filename*=UTF-8''%E6%95%99%E5%B8%88%E6%BC%94%E7%A4%BA.pdf
X-Content-Type-Options: nosniff
Cache-Control: no-store, private
```

- 默认强制附件下载，不内联渲染；
- 中文/非 ASCII 文件名通过 RFC 5987 `filename*=UTF-8''...` 编码；ASCII 回退文件名经过字符白名单清理；
- 下载内容与上传内容的 SHA-256 已实测一致。

### 8.3 删除文件

```http
DELETE /api/files/{fileKey}
Authorization: Bearer <JWT>
```

成功响应示例（真实验收）：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "fileId": "f_eb2ea60b8d674472ab7c074ba5bd7501",
    "fileKey": "f_eb2ea60b8d674472ab7c074ba5bd7501",
    "status": "DELETED"
  }
}
```

### 8.4 典型错误响应

| 场景 | HTTP 状态 | 业务码 | 消息示例 |
|---|---|---|---|
| 缺少 `file` 表单字段 | 400 | 400 | `缺少上传文件` |
| 文件为空 | 400 | 400 | `文件不能为空` |
| 不支持的扩展名 | 400 | 400 | `不支持的文件类型` |
| 文件内容与扩展名不匹配（魔数伪造） | 400 | 400 | `文件内容与扩展名不匹配` |
| MIME 与内容不匹配 | 400 | 400 | `文件 MIME 类型与内容不匹配` |
| `kind` 与识别结果不匹配 | 400 | 400 | `文件类别与内容不匹配` |
| 单类大小超限（如 5MB+1 图片） | 413 | 413 | `图片大小不能超过 5MB` |
| multipart / 全局大小超限 | 413 | 413 | `文件大小超过允许上限` |
| 非法 `fileKey` | 400 | 400 | `非法文件标识` |
| 未登录 | 401 | 401 | 未认证统一响应 |
| 文件不存在、非本人文件、已删除/待删除 | 404 | 404 | `文件不存在或无权访问` |
| 物理对象缺失 | 404 | 404 | `文件内容不存在或已失效` |
| 文件已被绑定或作答记录引用，拒绝删除 | 409 | 409 | `文件已被作答记录或题目引用，不能删除` / `文件已被作答记录引用，不能删除` |
| 存储服务不可用（无真实 CloudBase 客户端或 IO 故障） | 503 | 503 | `文件存储服务暂时不可用` / `文件删除失败，请稍后重试` |

---

## 9. 类型与大小限制

| 文件类别 `FileKind` | 允许扩展名 | 规范 MIME | 单类大小上限 |
|---|---|---|---|
| `IMAGE` | `jpg`, `jpeg`, `png`, `webp` | `image/jpeg`, `image/png`, `image/webp` | 5 MB |
| `AUDIO` | `mp3`, `m4a`, `aac` | `audio/mpeg`, `audio/mp4`, `audio/aac` | 10 MB |
| `VIDEO` | `mp4`, `mov` | `video/mp4`, `video/quicktime` | 20 MB |
| `DOC` | `pdf`, `doc`, `docx`, `txt`, `zip` | `application/pdf`, `application/msword`, OOXML Word, `text/plain`, `application/zip` | 10 MB |

校验链路（`FileValidationService`）：

1. 空文件 / `size <= 0` → 400；
2. 全局上限 `easyexam.file.max-size`（默认 20MB，可由 `EASYEXAM_FILE_MAX_SIZE` 配置）→ 超限 413；
3. 原始文件名清理：去除路径部分（`\`、`/` 前内容）、控制字符、引号与非法文件名字符、前导点；限制长度 180 并保留扩展名；
4. 扩展名转小写并对照白名单（支持由 `easyexam.file.allowed-types` 配置，但只允许映射到内置白名单类型）；
5. 按扩展名检查单类大小上限 → 超限 413；
6. 读取字节后再次检查大小；
7. 文件头/魔数校验（扩展名与真实内容不符 400）；
8. 声明 MIME 兼容性校验（缺失或 `application/octet-stream` 可接受，其余必须在类型白名单内，否则 400）；
9. 可选 `kind` 提示校验（非法类别或与识别类别不一致 400）；
10. 计算小写十六进制 SHA-256。

其他配置：

- `spring.servlet.multipart.max-file-size: 25MB`；
- `spring.servlet.multipart.max-request-size: 26MB`；
- `server.tomcat.max-swallow-size: 32MB`（确保超过 multipart 上限的请求能稳定返回 413 JSON，而不是连接被提前重置）；
- `GlobalExceptionHandler` 新增 `MaxUploadSizeExceededException`（413）、`MissingServletRequestPartException`（400）、`MultipartException`（400）处理。

---

## 10. 权限矩阵

| 操作 | 主体 / 状态 | 结果 | 验证方式 |
|---|---|---|---|
| 上传 | 未登录 | 401 | 真实 HTTP（无 token 上传） |
| 上传 | 教师 / 学生本人 | 200，生成 `TEMP` 元数据，`uploader_id` 为当前用户 | 真实 HTTP（教师、student01、student02） |
| 下载 | 上传者本人，状态 `TEMP` / `BOUND` | 200，返回二进制流与受控响应头 | 真实 HTTP + 单元测试 |
| 下载 | 其他学生 | 404（不泄露存在性） | 真实 HTTP（student02 访问 student01；student01 访问教师） |
| 下载 | 教师访问学生文件（未建立绑定授权） | 404 | 真实 HTTP（教师访问 student01 文件） |
| 下载 | 上传者本人，状态 `PENDING_DELETE` / `DELETED` | 404 | 真实 HTTP（删除后）+ 单元测试 |
| 下载 | 未登录 | 401 | 真实 HTTP |
| 下载 | `fileKey` 非法（路径穿越/格式错误） | 400 | 单元测试（服务层）+ 真实控制器错误映射 |
| 下载 | 物理对象缺失 | 404 `文件内容不存在或已失效` | 真实 HTTP（删除物理文件后下载）+ 单元测试 |
| 删除 | 未登录 | 401（由 `/api/files/**` authenticated 安全配置覆盖；本轮实跑未登录上传/下载 401） | SecurityConfig + 真实 HTTP（上传/下载 401） |
| 删除 | 上传者本人，`TEMP` | 200，两阶段置为 `DELETED`，DB 与存储一致 | 真实 HTTP + 单元测试 |
| 删除 | 上传者本人，`PENDING_DELETE`（重试） | 200，继续删除并收敛 `DELETED`；物理对象不存在也收敛 | 真实 HTTP（缺失对象流程）+ 单元测试 |
| 删除 | 上传者本人，已 `DELETED` | 200 `DELETED`（幂等，不重复操作） | 真实 HTTP（重复删除）+ 单元测试 |
| 删除 | 上传者本人，状态 `BOUND` / `bound_record_id` / `bound_question_id` 非空 / 存在 `answer_attachment` 引用 | 409，记录与物理对象均保留 | 真实 HTTP（answer_attachment 引用与 BOUND 元数据）+ 单元测试 |
| 删除 | 非本人（其他学生 / 教师） | 404，不删除 | 真实 HTTP + 单元测试 |
| 删除 | `fileKey` 非法 | 400，且不开启事务 | 单元测试 |
| 删除 | 物理存储删除失败 | 503，记录保持 `PENDING_DELETE` 供后续重试 | 单元测试 |
| 删除 | 物理删除成功但元数据最终更新失败 | 503，记录保持 `PENDING_DELETE` 供重试收敛 | 单元测试（事务回滚验证） |

**权限策略扩展点：** `FileAccessPolicy` 接口目前只有 `OwnerFileAccessPolicy` 实现（仅上传者本人可读；教师没有隐式跨用户读取权限）。后续 A1-3 绑定答题附件时，应在该策略中显式增加“上传学生本人 / 授权评阅教师”的访问关系，而不是放宽全局规则。

---

## 11. 测试统计

执行命令：`mvn -q test`（工作目录 `easyexam-server`），最终状态：**全部通过**。

- 测试总数：**130** 项
- 测试类：**22** 个
- 失败：**0**；错误：**0**；跳过：**0**
- A1-1/V1.0 回归：**73** 项 / 16 个测试类，全部通过
- A1-2 新增：**57** 项 / 6 个测试类，全部通过

A1-2 新增测试明细：

| 测试类 | 项数 | 覆盖重点 |
|---|---:|---|
| `LocalFileStorageProviderTest` | 8 | 本地存储读写/删除/幂等、缺失对象受控异常、路径穿越拒绝、字节数不一致清理临时文件、Git 仓库内根目录拒绝、空配置拒绝、工厂显式选择本地 |
| `CloudBaseFileStorageProviderTest` | 6 | 委托 fake 客户端、provider 名称、缺失配置快速失败且不创建本地目录、无真实客户端返回不可用且不回退、未知存储类型失败、默认不可用客户端全部操作抛异常 |
| `FileValidationServiceTest` | 12 | 13 种扩展名样例全部通过、空 MIME/octet-stream 兼容、空文件拒绝、扩展名白名单、魔数伪造拒绝、MIME 不匹配、kind 提示校验、四类大小上限 413、全局大小上限、非法配置拒绝、文件名清理、SHA-256 |
| `FileStorageServiceTest` | 21 | 上传成功元数据与响应、未登录 401、存储 503 映射、元数据写入失败补偿删除、补偿失败仍受控 500；本人下载 TEMP/BOUND、其他学生/教师 404、已删除/待删除 404、元数据/物理对象缺失 404、存储不可用 503、非法 key 400；删除两阶段状态序列、已删除幂等、待删除重试收敛、BOUND 与 `bound_record_id/question_id` 409、`answer_attachment` 引用 409、非本人 404、存储失败保留待删除、最终元数据失败 503、非法 key 不开启事务 |
| `OwnerFileAccessPolicyTest` | 1 | 仅上传者本人可读；其他学生、教师、空用户、空文件均拒绝 |
| `FileControllerTest` | 9 | MockMvc 上传统一响应且不泄露物理字段、缺 part 400、业务异常状态映射；下载字节/受控响应头/CRLF 清理；删除响应与 409；全局 multipart/413 处理器 |

证据：`docs/evidence/v11-a1-2/automated-tests-summary.txt`。

---

## 12. 真实 HTTP 证据

### 12.1 隔离环境

- 服务：打包后的 `easyexam-server-0.1.0-SNAPSHOT.jar`，运行端口 `18080`；
- 数据库：从开发库克隆的隔离库 `easyexam_a1_2_test`（执行 06 迁移），测试结束后已删除；
- 存储根目录：`D:\vibe coding\EasyExam-backups\a1-2-http-storage`（位于 Git 仓库外），测试结束后已清理；
- 测试文件：独立生成在仓库外测试夹具目录，不关联正式演示记录；测试结束后已清理；
- 账号：使用 `.env.local` 中的演示教师、student01 凭据，student02 与 seed 约定同 student01 密码；所有 token 仅在内存使用，不写入证据。

### 12.2 结果总览

**35 项真实 HTTP 检查全部 PASS**，完整逐项输出见：`docs/evidence/v11-a1-2/http-acceptance-summary.txt`。

关键验证结果：

1. 教师登录后上传合法 PDF：HTTP 200，返回安全响应字段；数据库元数据 `uploader_id=1, status=TEMP, storage_provider=LOCAL`；存储目录存在相同 SHA-256 文件；
2. 教师本人下载：HTTP 200，响应内容与上传 SHA-256 完全一致（`64a08ce6...e886d`）；响应头 `attachment`、`filename*=UTF-8''...`、`nosniff`、`no-store, private` 全部正确；
3. 无 token 下载：HTTP 401；
4. student01/student02 下载教师文件：HTTP 404；student01 下载教师文件：HTTP 404；
5. student01 登录后上传合法 TXT：HTTP 200；元数据 `uploader_id=2, status=TEMP, provider=LOCAL`；物理文件 SHA-256 与响应一致（`5684ca76...1e5805`）；本人下载 200 且 SHA 一致；
6. student02 下载 student01 文件：404；教师下载 student01 文件（无绑定）：404；
7. student02 删除 student01 文件：404，student01 文件仍为 `TEMP` 且物理存在；教师删除学生文件：404；student01 删除教师文件：404；
8. 向 `answer_attachment` 插入对 student01 文件的真实引用后，student01 删除返回 409，元数据仍 `TEMP` 且物理存在；清理引用后删除成功；
9. 教师上传第二份 PDF，数据库置为 `BOUND` 并绑定 `exam_record/question` 后删除返回 409，状态仍 `BOUND` 且物理存在；
10. 未登录上传返回 401；`.exe` 扩展名返回 400；文本伪装 `.jpg` 返回 400（魔数不匹配）；MIME 不匹配返回 400；`kind=VIDEO` 与 PNG 不符返回 400；
11. 5MB+1 字节 PNG 返回 413 `图片大小不能超过 5MB`；27MB 文本超过 multipart 请求上限返回 413 `文件大小超过允许上限`；所有非法上传未新增任何 `file_object` 记录；
12. student02 上传文本后手动移除磁盘物理对象：下载返回 404 `文件内容不存在或已失效`；删除返回 200 `DELETED`（收敛元数据），重复删除返回 200 `DELETED`；
13. 教师删除自己的 PDF：HTTP 200 `DELETED`，DB 状态 `DELETED`，物理文件不存在；重复删除 200 `DELETED`；删除后再下载 404；
14. student01 删除自己的 TXT：HTTP 200 `DELETED`，DB 状态 `DELETED`，物理文件不存在；重复删除 200 `DELETED`；
15. 隔离库最终 `file_object` 4 行：1 行 `BOUND`、3 行 `DELETED`，均为 `LOCAL`；测试结束已停止服务、删除隔离库、清理临时存储与夹具；确认无残留 Java 服务进程监听 18080/18081/18082。

### 12.3 CloudBase 配置契约运行证据

- 缺配置启动失败：退出码 1，配置错误包含“禁止回退到本地存储”，本地目录未创建。证据：`docs/evidence/v11-a1-2/cloudbase-missing-config-failfast.txt`。
- 合成配置 + 无真实客户端：上传 HTTP 503 / 业务码 503，`file_object` 行数 4 → 4，本地回退目录未创建。证据：`docs/evidence/v11-a1-2/cloudbase-unavailable-contract.txt`。
- **真实 CloudBase 连通未验收**（见第 6.4 与第 15 节）。

---

## 13. V1.0 / A1-1 回归

- A1-1 原有 73 项自动化测试（16 个测试类）全部通过；总测试 130 项全部通过；
- 未修改 A0/A1-1 已确定的题型模型、阅卷规则、成绩计算与发布、安全设计；
- 未修改 `database/01_schema.sql` 至 `database/05_v11_rollback.sql` 任何文件；
- 后端变更边界仅限：
  - 新增 `com.easyexam.file.*` 包；
  - `SecurityConfig` 增加 `/api/files/**` 显式认证规则（不改变既有角色规则）；
  - `GlobalExceptionHandler` 增加 multipart 相关异常处理；
  - `application.yml` 增加 multipart、Tomcat swallow、`easyexam.file.*` 配置；
  - `.gitignore` 增加本地存储防御性忽略规则；
  - 新增 `06_v11_file_storage.sql`、`06_v11_rollback.sql`。
- 未改动前端（Vue、小程序）任何文件，未改动 A1-1 业务接口行为。

---

## 14. 演示库数据一致性

迁移前后对开发库 `easyexam` 逐表计数比对（证据保存在仓库外 `D:\vibe coding\EasyExam-backups\a1-2-db-before.txt` 与 `a1-2-db-after-all.txt`）：

| 表名 | 迁移前 | 全部验收完成后 | 是否一致 |
|---|---:|---:|---|
| `sys_user` | 3 | 3 | 是 |
| `subject` | 4 | 4 | 是 |
| `question` | 10 | 10 | 是 |
| `paper` | 4 | 4 | 是 |
| `paper_question` | 9 | 9 | 是 |
| `exam` | 44 | 44 | 是 |
| `exam_record` | 48 | 48 | 是 |
| `answer_record` | 220 | 220 | 是 |
| `announcement` | 1 | 1 | 是 |
| `file_object` | 0 | 0 | 是 |
| `answer_attachment` | 0 | 0 | 是 |

- 开发库唯一结构变化：按 06 迁移新增 `file_object.storage_provider` 列（默认 `LOCAL`）；
- 演示数据行数、内容与迁移前一致；`data_rows_unchanged=True`；
- 所有真实 HTTP 上传/删除/引用测试都在隔离库与隔离存储目录执行，没有写入开发库或仓库内；
- 隔离数据库 `easyexam_a1_2_test` 已删除，`SHOW DATABASES LIKE 'easyexam%'` 仅剩 `easyexam`。

---

## 15. 未完成事项与后续风险

1. **CloudBase 真实连通未验收（高优先级）**
   - 当前无真实 CloudBase 环境参数、凭证、SDK；`CloudBaseFileStorageProvider` 仅通过注入的 `CloudStorageClient` 契约及默认不可用客户端验证。生产部署前必须提供真实客户端 Bean 并完成云端上传/下载/删除、权限与隔离环境验收；在此之前任何 `CLOUDBASE` 模式读写均返回 503，不会回退本地。
2. **临时/待删除孤儿文件自动清理未实现**
   - 上传成功但长期未绑定 `TEMP` 文件、删除时存储失败后遗留的 `PENDING_DELETE` 记录，目前只能通过再次调用 `DELETE /api/files/{fileKey}` 重试收敛；尚无定时清理任务与运维告警。后续应增加定时任务/人工清理流程并记录审计日志。
3. **答题绑定与多媒体作答流程不在本阶段**
   - `answer_attachment` 写入、绑定状态切换、学生答题页与教师阅卷页均未实现；当前 `FileAccessPolicy` 仅允许上传者本人读取，教师读取学生附件（评分/复核）需在 A1-3 通过显式授权策略扩展，并补充越权测试。
4. **内容安全深度检查未实现**
   - 目前依赖扩展名白名单 + 魔数 + 声明 MIME + 大小限制 + 受控附件下载；没有杀毒引擎、图片重编码、压缩包解压检查、恶意文档检测。`txt` 按纯文本 UTF-8/常见文本控制字符校验，不解析 HTML；下载强制 `attachment` + `nosniff` 降低风险，但生产仍建议增加病毒扫描/内容安全服务（作为后续安全加固项，不违反 A1-2 范围）。
5. **上传内存占用**
   - 当前 `MultipartFile.getBytes()` 在内存中校验并计算 SHA-256，默认上限 20MB（multipart 25MB）；A1-2 范围可接受，但高并发大文件上传存在堆内存压力，后续可改为流式校验/临时文件摘要。
6. **本地磁盘单机存储运维限制**
   - `LOCAL` 仅适用于开发与演示，无多节点共享、无副本与备份生命周期；生产必须切换到真实对象存储并完成验收。
7. **元数据状态治理**
   - `file_object` 无逻辑删除列，删除通过 `status` 状态机保留记录；长期会产生 `DELETED` 历史数据，后续需制定归档/清理与审计策略。
8. **代理/网关限制对齐**
   - 为稳定返回 413 已配置 Tomcat `max-swallow-size: 32MB`；若部署在 Nginx 等反向代理后，需要同步配置客户端 body 限制与超时，否则代理层可能先行截断请求，影响错误响应一致性。

---

## 16. Git 工作区状态

- 分支：`feature/v1.1-a1-file-storage`
- 基线：`319de832f9d3685a5069fd7a9b48f6271448def6`
- 提交本验收报告与 `docs/evidence/v11-a1-2/` 后执行 `git status --short`，输出为空（工作区 clean）。
- 未提交任何上传文件、测试夹具、密钥、`.env.local` 或数据库备份文件。
- 受保护迁移文件 `database/01_schema.sql` ~ `database/05_v11_rollback.sql` 的 `git diff` 为空。
- 最终 HEAD 哈希见交付执行报告。

---

## 附录：证据文件清单

| 文件 | 内容 |
|---|---|
| `docs/evidence/v11-a1-2/automated-tests-summary.txt` | 全量 130 项测试分测试类统计（73 回归 + 57 新增） |
| `docs/evidence/v11-a1-2/http-acceptance-summary.txt` | 隔离环境真实 HTTP 35 项 PASS 逐项记录、最终状态分布与脱敏响应示例 |
| `docs/evidence/v11-a1-2/migration-validation.txt` | 06 迁移幂等、回滚脚本幂等、隔离库与开发库迁移验证摘要 |
| `docs/evidence/v11-a1-2/cloudbase-missing-config-failfast.txt` | CloudBase 缺少配置时启动失败、不回退本地的证据 |
| `docs/evidence/v11-a1-2/cloudbase-unavailable-contract.txt` | 合成 CloudBase 配置下无真实客户端返回 503、不落库、不回退本地的证据 |