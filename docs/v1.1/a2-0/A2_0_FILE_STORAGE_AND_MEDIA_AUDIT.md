# 考易通 EasyExam V1.1 A2-0 文件存储与多媒体权限审计

> 审计范围：`easyexam-server/src/main/java/com/easyexam/file/**`、`database/05_v11_question_types_and_grading.sql`、`database/06_v11_file_storage.sql`、`application.yml`、A1-2 验收文档与测试。
> 审计时间：2026-12-16。
> 审计原则：基于 A1-2 已验收实现逐项核实；**配置类/接口契约不等于真实云存储已接通**；审计过程未输出任何凭证、Token、密钥或个人信息。

---

## 1. 模块与文件清单（真实存在）

| 组件/文件 | 路径（相对 `easyexam-server/src/main/java/com/easyexam/`） | 当前职责/实现要点 |
|---|---|---|
| `FileController` | `file/controller/FileController.java` | 提供 `POST /api/files`、`GET /api/files/{fileKey}`、`DELETE /api/files/{fileKey}` |
| `FileStorageService` | `file/service/FileStorageService.java` | 上传校验与写元数据、下载权限/流式响应、逻辑删除与物理删除协调、引用保护 |
| `FileAccessPolicy` | `file/service/FileAccessPolicy.java` | 文件可读策略接口（`canRead(FileObject, LoginUser)`） |
| `OwnerFileAccessPolicy` | `file/service/OwnerFileAccessPolicy.java` | 当前唯一实现：`uploaderId == user.id` 才可读；**教师无隐式跨用户读取权限** |
| `FileStorageProvider` | `file/storage/FileStorageProvider.java` | 存储提供者接口（写入/读取/删除等，由实现类承载） |
| `LocalFileStorageProvider` | `file/storage/LocalFileStorageProvider.java` | `providerName=local`；根目录必须在 Git 仓库之外；防路径穿越（safe key）；原子写入 |
| `CloudBaseFileStorageProvider` | `file/storage/CloudBaseFileStorageProvider.java` | `providerName=cloudbase`；构造校验配置非空；委托 `CloudStorageClient`；不自动回退本地 |
| `CloudStorageClient` | `file/storage/CloudStorageClient.java` | 云存储客户端契约接口（upload/download/delete 等抽象） |
| `UnavailableCloudStorageClient` | `file/storage/UnavailableCloudStorageClient.java` | 无真实客户端实现时注入的兜底客户端：所有操作抛 `FileStorageUnavailableException` → HTTP 503 |
| `FileKind` | `file/storage/FileKind.java` | 文件类别与各自全局大小上限：`IMAGE(5MB)`、`AUDIO(10MB)`、`VIDEO(20MB)`、`DOC(10MB)` |
| `FileValidationService` | `file/validation/FileValidationService.java` | 扩展名白名单、空文件、分类大小上限、魔数、声明 MIME、kind 提示一致性、文件名清洗、SHA-256、txt UTF-8 校验 |
| `FileStorageConfiguration` / `FileStorageProviders` | `file/config/FileStorageConfiguration.java`、`file/config/FileStorageProviders.java` | 按 `easyexam.file.storage-type` 装配 provider/client；cloudbase 缺真实 client bean 时构造 `UnavailableCloudStorageClient` |
| `FileStorageProperties` | `file/config/FileStorageProperties.java` | `storageType` 默认 `local`；全局 `maxSize` 默认 20MB；白名单 15 个扩展名；`local.root`、`cloudbase.{envId,bucket,region,secretId,secretKey,endpoint}` |
| `FileObject` / `FileObjectMapper` | `file/entity/FileObject.java`、`file/mapper/FileObjectMapper.java` | 映射 `file_object` 表；状态 `TEMP/BOUND/PENDING_DELETE/DELETED` |
| `AnswerAttachment` / `AnswerAttachmentMapper` | `file/entity/AnswerAttachment.java`、`file/mapper/AnswerAttachmentMapper.java` | 映射 `answer_attachment` 表；**仅空 BaseMapper，当前无任何业务写入/查询调用** |

数据库表（`database/05_v11_question_types_and_grading.sql` 建表，`06_v11_file_storage.sql` 增加 `storage_provider` 列）：

- `file_object`：`id, file_key(uk_file_key), original_name, stored_path, content_type, file_kind, size_bytes, sha256, uploader_id, status, bound_record_id, bound_question_id, storage_provider, created_at, updated_at, deleted`。
- `answer_attachment`：`id, answer_record_id, exam_record_id, question_id, file_id, sort_order, created_at, updated_at`；唯一索引 `uk_answer_attachment(answer_record_id, file_id)`。
- 开发库只读计数：`file_object=0`、`answer_attachment=0`（当前无任何文件业务数据）。

---

## 2. 上传/下载/删除接口真实行为

| 接口 | 方法与鉴权 | 输入/输出 | 真实行为 | 缺口/差异 |
|---|---|---|---|---|
| 上传 | `POST /api/files`，`multipart/form-data`，字段 `file`（必填）与 `kind`（可选）；`/api/files/**` 要求已认证（不限于 STUDENT） | 返回 `ApiResponse<FileUploadResponse>{fileKey, kind, originalName, contentType, sizeBytes, sha256, status, createdAt, url}`；`url` 形如 `/api/files/{fileKey}`（不携带凭证） | `FileStorageService.upload` 取当前登录用户 → `FileValidationService.validate` → `provider.store` → 写 `file_object`（`status=TEMP`、`uploaderId=当前用户`）；元数据插入失败时补偿删除物理对象；`fileKey` 为 `f_` + 32 位 hex 随机值 | 无答题绑定参数（`examRecordId/questionId/answerRecordId`）；任何已登录用户可上传 TEMP 文件；无 TEMP 过期清理 |
| 下载 | `GET /api/files/{fileKey}`（可选 `?download=1`），要求已认证 | 成功 200 流式响应；失败统一 `ApiResponse` 错误 | `FileStorageService.download`：key 正则校验（非法 400“非法文件标识”）→ 查 `file_object` → `OwnerFileAccessPolicy.canRead`（仅上传者本人）且状态为 `TEMP` 或 `BOUND` → 否则 404“文件不存在或无权访问”；物理对象缺失 404；成功返回流与安全响应头 | **`download` 查询参数被忽略**，始终 `Content-Disposition: attachment`（A0 API 文档写的 inline 预览模式未实现）；教师即使业务上需要阅卷也不能读学生文件；小程序尚未实现 `wx.downloadFile` 封装 |
| 删除 | `DELETE /api/files/{fileKey}`，要求已认证 | 返回 `ApiResponse<FileDeleteResponse>` | `FileStorageService.delete` 行锁：非上传者 404“文件不存在或无权访问”；已 `DELETED` 幂等返回；若 `status=BOUND` 或 `boundRecordId/boundQuestionId` 非空 或 `answer_attachment` 存在引用 → 409“文件已被作答记录或题目引用，不能删除”；仅 TEMP 可删：先置 `PENDING_DELETE` → 物理删除（失败保持 PENDING_DELETE 返回 503）→ 置 `DELETED`（更新失败 503） | 删除引用检查逻辑已实现但没有任何绑定数据产生；`PENDING_DELETE` 无后台清理，仅上传者再次 DELETE 时重试 |

下载成功响应头（`FileController` 设置）：

- `Content-Type`：以服务端保存的 `contentType` 为准；
- `Content-Length`：文件大小；
- `Content-Disposition: attachment; filename="sanitized"; filename*=UTF-8''encoded`；
- `X-Content-Type-Options: nosniff`；
- `Cache-Control: no-store, private`。

参数与安全校验（`FileValidationService` + 配置）：

- 扩展名白名单：`jpg/jpeg/png/webp/mp3/m4a/aac/mp4/mov/pdf/doc/docx/txt/zip`。
- 大小上限：`IMAGE 5MB`、`AUDIO 10MB`、`VIDEO 20MB`、`DOC 10MB`；`easyexam.file.max-size` 默认 20MB；Spring multipart：`max-file-size=25MB`、`max-request-size=26MB`、Tomcat `max-swallow-size=32MB`。
- 校验项：空文件/空文件名、大小（400/413）、扩展名白名单、魔数、声明 MIME（空或 `application/octet-stream` 容忍）、`kind` 提示与实际类别匹配、文件名清洗（≤180 字符、去路径/控制/危险字符/前导点）、SHA-256 计算、txt 按 UTF-8 校验。
- 本地存储：`LocalFileStorageProvider` 拒绝根目录位于 Git 仓库内；写路径经 safe key 与规范化路径约束；原子写入。默认本地根目录为用户目录下 `.easyexam/uploads`（实际路径通过本地配置/环境变量提供，审计文档不记录敏感绝对路径）。
- 错误映射：上传 400（参数/文件类型/魔数/MIME/kind/读取失败）、413（超限）、500（元数据失败/删除元数据收敛失败）、503（存储不可用或删除失败）；下载 400/404；删除 404/409/503。

---

## 3. 权限与状态机逐项核实

| 核实问题 | 结论 | 代码/测试证据 |
|---|---|---|
| 上传者本人是否能访问自己的文件 | **是**：`uploaderId == 当前用户` 且状态为 `TEMP/BOUND` 可下载；删除仅限制本人且只允许未绑定 TEMP | `OwnerFileAccessPolicy.canRead`；`FileStorageService.download/delete`；`FileStorageServiceTest` |
| 教师是否仍然不能隐式读取学生附件 | **是**：当前策略只有上传者本人；教师 Token 访问学生文件得到 404；无“考试归属教师可读”策略 | `OwnerFileAccessPolicy`（注释明确“教师没有隐式跨用户读取权限”）；`FileStorageServiceTest.otherStudentAndTeacherCannotDownloadOwnersFile`、`OwnerFileAccessPolicyTest` |
| 学生是否能通过猜测 `fileKey` 访问他人文件 | **否（不可行）**：`fileKey` 为 `f_`+32 hex 随机 128bit；先校验 key 正则；查询后仍按上传者归属校验，非本人一律 404，不区分存在性 | `FileStorageService`、`OwnerFileAccessPolicy`；`FileStorageServiceTest` 越权用例 |
| 文件是否必须绑定到本人答题记录 | **当前未实现**：`file_object.bound_record_id/bound_question_id` 与 `answer_attachment` 表存在，但没有任何上传绑定/解绑 API 或 Service 代码写入；`AnswerAttachmentMapper` 仅 BaseMapper；当前所有上传文件停留在 `TEMP` | 全仓无 `answer_attachment` 插入/查询业务调用；`answer_attachment=0` |
| 文件删除是否检查引用 | **已实现**：`BOUND` 状态、`boundRecordId/boundQuestionId` 非空或 `answer_attachment` 有引用均拒绝删除返回 409；逻辑删除使用 `PENDING_DELETE` 中间态，物理删除后可幂等 | `FileStorageService.prepareDelete/delete`；`FileStorageServiceTest.deleteRejectsBoundMetadataWith409`、`deleteRejectsFileReferencedByAnswerAttachmentWith409` |
| TEMP 文件是否有清理任务 | **未实现**：全仓无 `@Scheduled`/`@EnableScheduling`/cleanup 任务；TEMP 文件可无限期保留 | 静态搜索与源码阅读；无 cleanup 测试 |
| PENDING_DELETE 是否有清理任务 | **未实现**：物理删除失败后停留在 `PENDING_DELETE`，仅上传者再次调用 DELETE 时重试；无定时任务扫描异常残留 | `FileStorageService.delete`；无调度任务 |
| 上传是否支持必要 MIME 和大小限制 | **已实现**：扩展名白名单 + 文件魔数 + 声明 MIME 一致性 + 分类大小 + 全局大小 + 空文件 + 文件名清洗 + SHA-256；txt UTF-8 | `FileValidationServiceTest`（覆盖合法类型、超限 413、魔数/MIME/kind 不匹配 400 等） |
| 下载是否返回安全响应头 | **已实现**（`Content-Disposition: attachment`、`X-Content-Type-Options: nosniff`、`Cache-Control: no-store, private`、`Content-Length`、服务端 Content-Type）；但 `download=1` 的 inline 模式未实现，与 A0 文档 4.9 不一致 | `FileController`；`FileControllerTest` |
| `answer_attachment` 关联是否可靠 | 表结构与唯一索引 `(answer_record_id,file_id)` 已建；无外键约束使用（项目统一逻辑关联）；无业务写入；“文件必须绑定本人答题记录”尚未提供强制 | `database/05_v11_question_types_and_grading.sql`、`AnswerAttachment.java` |
| 通用文件接口的角色边界 | `/api/files/**` 只要求已认证（教师/学生都可调用），权限由 `OwnerFileAccessPolicy` 约束到上传者本人；上传者上传的 TEMP 只能本人使用，A2 绑定阶段需限定 MEDIA 题仅允许上传者本人的 TEMP 文件且类型/数量/大小匹配冻结配置 | `SecurityConfig.securityFilterChain`、`FileStorageService` |

---

## 4. 多媒体学生作答权限设计（建议的最小权限闭环，不在本阶段实现）

目标：A2-3/A2-PRE-1 实现“学生上传 → 绑定本人答题 → 学生本人及授权教师可读 → 未绑定/删除受控”，且不破坏 A1-2 已验收的“教师不能隐式读取任意学生文件”。

```text
学生通过 wx.uploadFile 上传附件
        ↓  POST /api/files（Authorization + kind）
  生成 file_object(status=TEMP, uploaderId=学生本人)
        ↓
  学生在 MEDIA 答案保存（PUT /api/student/exam-records/{recordId}/answers）
  携带 attachmentKeys 与文字说明
        ↓  后端事务内：
  1) 校验 exam_record 归属当前学生（id + student_id）、状态 IN_PROGRESS、未超时；
  2) 校验题目属于本场快照且 type=MEDIA；
  3) 校验每个 attachmentKey：存在、uploaderId=当前学生、status=TEMP 或本答案已绑定的 BOUND、kind 属于冻结 allowedKinds、数量 ≤ maxCount、单文件 ≤ min(配置 maxFileSizeMb, 全局 FileKind 上限)、本题附件合计 ≤ 60MB、单 exam_record 合计 ≤ 200MB、学生 TEMP 文件数 ≤ 50；
  4) 校验文字：textRequired 与 maxTextLength；
  5) 绑定：写 answer_attachment(answer_record_id, exam_record_id, question_id, file_id, sort_order)，并更新 file_object.status=BOUND、bound_record_id、bound_question_id；
  6) 替换/移除附件时，仅解绑不再被任何 answer_attachment 引用的旧文件并回到可删除 TEMP（或按策略清理），不得误删仍被引用文件；事务失败整体回滚，不得静默丢失学生已填写文字。
        ↓
  学生本人查看：GET /api/files/{fileKey}（OwnerFileAccessPolicy 允许上传者本人 TEMP/BOUND）
        ↓
  授权教师阅卷阶段查看：新增 FileAccessPolicy 实现（例如 ExamOwnerFileAccessPolicy）
  规则：当前用户是 TEACHER，且文件已 BOUND 到某 answer_attachment，且该 answer 所属 exam_record 的 exam.publisher_id == 当前教师；
  未绑定文件/非本人考试文件一律 404；不得给教师放开通用的“任意已认证用户可读”。
        ↓
  删除：仅允许未绑定 TEMP；已 BOUND 或存在 answer_attachment 引用的返回 409
  清理：新增定时任务清理超期 TEMP（如创建超过 24h 且未绑定）与残留 PENDING_DELETE（重试有限次数后告警）。
```

补充约束：

1. **A2-3 前端**：上传失败/上传中不得把题目标记为已保存/已答；`media-answer` 必须保留文字与已成功附件列表，失败可重试；提交交卷前若有上传中/保存失败必须阻止或明确提示。
2. **下载**：小程序 `<image>/<video>` 不能携带 Authorization；必须通过 `wx.downloadFile({ header: { Authorization } })` 获取临时路径后预览；学生本人和授权教师都走统一鉴权下载，不暴露公开 URL。
3. **不可信客户端**：类型/大小/kind/数量以服务端冻结配置和 `FileValidationService` 为准；客户端 `wx.getFileSystemManager().getFileInfo` 只用于提前提示。
4. **兼容旧文件**：所有既有逻辑保持 `OwnerFileAccessPolicy` 对未绑定 TEMP 的仅本人可读；新策略只对 `BOUND` 且关联到教师本人考试的文件生效。

> 以上为 A2 设计建议，A2-0 未新增任何绑定接口、策略类或调度任务。

---

## 5. CloudBase 专项结论（务必按事实表述）

| 核实项 | 当前真实状态 | 证据 |
|---|---|---|
| 真实 CloudBase 客户端是否存在 | **不存在**。仅有 `CloudStorageClient` 接口、`CloudBaseFileStorageProvider` 委托实现、`UnavailableCloudStorageClient` 兜底实现；`main` 源码没有真实 SDK/HTTP 客户端实现 `CloudStorageClient` | `file/storage/CloudStorageClient.java`、`CloudBaseFileStorageProvider.java`、`UnavailableCloudStorageClient.java`；`pom.xml` 无云存储 SDK 依赖 |
| 真实云存储读写是否成功 | **未验证、未实现**。`storage-type=cloudbase` 时若未提供真实 `CloudStorageClient` bean，`FileStorageConfiguration` 注入 `UnavailableCloudStorageClient`，所有操作抛 `FileStorageUnavailableException` → 503；不会自动改用本地 | `FileStorageConfiguration`、`UnavailableCloudStorageClient`、`CloudBaseFileStorageProviderTest` |
| 是否具备生产环境配置 | **仅有配置字段与校验契约**：`easyexam.file.cloudbase.env-id/bucket/region/secret-id/secret-key/endpoint` 需非空；本审计未读取或验证任何真实凭证，仓库中无生产配置/密钥 | `FileStorageProperties`、`FileStorageConfiguration` |
| 是否有真实上传、下载、删除测试 | **没有真实云端测试**。`CloudBaseFileStorageProviderTest` 使用内部 `FakeCloudClient` 验证委托/参数/失败传播/禁止回退，以及 `UnavailableCloudStorageClient` 的失败行为 | `CloudBaseFileStorageProviderTest`；A1-2 验收报告 57 项测试均为本地/契约测试 |
| 是否存在本地存储回退 | **不会自动回退**：cloudbase 配置/客户端缺失时 fail-closed 返回 503；默认 `storage-type=local` 是显式本地开发模式；`CloudBaseFileStorageProvider` 与 A1-2 验收明确“不做本地回退” | `FileStorageProviders`/`FileStorageConfiguration`；`CloudBaseFileStorageProviderTest` |
| 真实生产连通验收 | **未完成**：无真实环境上传→下载→删除、并发、断网恢复、权限拒绝、大文件、内容类型回读证据 | A1-2 `ACCEPTANCE.md` 已声明；本轮审计复核 |

**结论表述规范**：可以说“A1-2 已交付本地文件存储 + CloudBase 适配契约与本地 Fake 测试”，**不得**说“CloudBase 云存储已接通/已完成生产级云存储”。当前实际可用存储是本地磁盘 `LocalFileStorageProvider`，仅用于本地运行/演示，不等同于生产级云存储。

---

## 6. 现有测试证据（本轮真实运行）

- `FileValidationServiceTest`：扩展名校验、大小、魔数、MIME、kind 一致性、空文件、文件名清洗、txt UTF-8 等。
- `FileStorageServiceTest`：上传权限与 TEMP 状态、本人下载、学生/教师越权 404、已删除/PENDING_DELETE 不可下载、元数据/物理对象缺失 404、元数据失败补偿、删除非本人 404、删除幂等、删除被绑定元数据/答题附件引用 409、删除物理/元数据失败 503 等。
- `FileControllerTest`：上传/下载/删除 HTTP 状态与响应头、鉴权、参数处理。
- `OwnerFileAccessPolicyTest`：仅上传者可读，教师/其他学生拒绝。
- `LocalFileStorageProviderTest`：本地写读删、根目录 Git 仓库守卫、路径安全与原子性。
- `CloudBaseFileStorageProviderTest`：`FakeCloudClient` 委托、配置缺失/不可用失败、不回退。
- 本轮 Maven 全量：22 类 130 tests 全过（包含上述 A1-2 的 57 项）。

---

## 7. 关键风险与 A2 待办

| 风险/缺口 | 严重度 | 说明 | A2 对应阶段 |
|---|---|---|---|
| 附件未绑定答题记录 | 高 | 所有上传停留在 TEMP；无法实现 MEDIA 作答保存与教师阅卷读取 | A2-PRE-1 / A2-3 |
| 无教师授权读取策略 | 高 | 当前教师读学生附件 404，无法阅卷 MEDIA 附件；需新增按考试归属的 `FileAccessPolicy` | A2-PRE-2 / A2-4A |
| 无 TEMP/PENDING_DELETE 清理任务 | 中 | 磁盘增长/残留 `PENDING_DELETE` 无人收敛 | A2-PRE-1 或独立维护项 |
| `download=1` inline 模式缺失 | 中 | A0 文档写 inline/附件按 `download` 区分，当前恒 `attachment`；小程序预览必须依赖带鉴权下载到临时文件 | A2-3（可接受现行为并更新文档，或评审后实现 inline） |
| 本地存储被误当云存储 | 高（表述风险） | 当前仅本地磁盘可用；CloudBase 只有契约/不可用客户端；验收/演示文档必须如实说明 | 全阶段 |
| 通用 `/api/files/**` 允许任意已认证角色上传 | 中 | 权限靠 Owner policy 限制读取；A2 需在业务绑定阶段校验 MEDIA 题型与学生角色，避免非学生/非 MEDIA 文件被误绑定 | A2-PRE-1 |
| 大文件/弱网/媒体真机未验证 | 高 | A1-2 无小程序上传下载实现；20MB 视频、音频播放、文档预览均未在真机验证 | A2-3 真机验收门禁 |
| 文件路径/凭证泄露 | 中 | 本地存储根目录由配置提供且禁止位于 Git 仓库；审计/验收文档不得记录真实凭证或路径 | 全阶段 |

---

## 8. 结论

- A1-2 已真实交付**本地文件存储与通用文件 REST 接口**，具备严格校验、本人权限、删除引用保护与安全下载头；`answer_attachment`/`file_object` 绑定列已建表但**尚无业务代码使用**。
- **A2-3 的前置阻塞点是“附件绑定 + 授权教师读取 + 失败处理”**，不是 A1-2 的本地存储本身。
- **CloudBase 真实生产连通未完成**，当前只有契约与 Fake 测试；本地磁盘存储不可描述为生产级云存储已完成。
- 本阶段未修改文件存储代码、接口、数据库结构或配置，未执行上传/删除等写操作。