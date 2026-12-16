# 考易通 EasyExam V1.1 多媒体作答与编程题可行性方案

- 适用阶段：V1.1 Phase A0（方案设计）；A1 实现上传基础；A2 实现小程序作答；A3 实现人工阅卷
- 结论适用范围：基于现有 Spring Boot 3.5.16 + MySQL 8.0.39 + 微信原生小程序技术栈的工程可行性评估
- **状态声明**：本阶段只做了代码与依赖级评估，没有编写实现代码，也没有在微信开发者工具/真机执行上传与预览验证。下文标注“可行”的部分均为设计结论，必须在 A1/A2 按验收项实测后才能记为 PASS。

---

## 1. 结论摘要

| 能力 | 结论 | 说明 |
|---|---|---|
| 图片/音频/视频/文档上传 | **可行** | 后端新增受认证的 multipart 上传接口与本地磁盘存储；不引入 OSS/MinIO 等第三方服务；`uploads/` 已在 `.gitignore` |
| 附件安全下载与权限隔离 | **可行** | 数据库存元数据与绑定关系，文件不放 Web 静态目录，经 Controller 鉴权后流式输出 |
| 小程序选择/上传附件 | **可行，需 A2 实测** | 图片/视频用 `wx.chooseMedia` + `wx.uploadFile`；文档/音频用 `wx.chooseMessageFile` + `wx.uploadFile` |
| 小程序预览/播放附件 | **可行，需 A2 实测** | 用 `wx.downloadFile` 携带 Authorization 头下载到临时路径，再 `wx.previewImage` / `<image>` / `<video>` / `InnerAudioContext` / `wx.openDocument` |
| 教师 Web 查看附件 | **可行** | Axios 以 blob 拉取，生成 `URL.createObjectURL` 预览；图片/PDF/视频/音频/下载按钮 |
| 代码文本保存与教师查看 | **可行** | 复用 `answer_text MEDIUMTEXT`；Web 使用等宽字体 `<pre>` 纯文本渲染；小程序使用 `<textarea>` |
| 代码在线运行/判题 | **不可行且明确不做** | 任务书 P2 禁止“在线编程判题”，且禁止 Docker，无安全沙箱；V1.1 为纯人工阅卷 |
| 纯本地部署下的大视频（>20MB） | **有风险，限额规避** | 限制单视频 ≤20MB、≤60 秒，客户端压缩；真机上传耗时与内存需 A2 实测 |

**总体结论**：7 种题型在当前技术栈内可行；`MEDIA` 与 `CODE` 的复杂度主要在“文件生命周期 + 权限 + 小程序端兼容”，不涉及新中间件与新依赖，适合作为 V1.1 的增量能力实现。

---

## 2. 现有基础与约束

### 2.1 现有可用基础

- 后端已有 Spring Security + JWT，可在上传/下载接口直接复用当前用户上下文。
- `.gitignore` 已忽略 `uploads/`，本地文件存储目录不会进入 Git。
- `answer_record` 已有唯一键 `(exam_record_id, question_id)`，可稳定关联附件与作答。
- 小程序已有 `utils/request.js` 统一鉴权思路，可扩展 `utils/upload.js` 封装上传。

### 2.2 硬约束

- 不使用 Docker、Redis、微服务、WebSocket、OSS/MinIO 等第三方服务；不新增不必要的 Maven/npm 依赖。
- 本地运行：后端 `http://localhost:8080`，微信开发者工具需关闭合法域名校验；生产域名备案/HTTPS 不在 V1.1 范围。
- 学生接口不得泄露标准答案与评分要点；附件也不得跨学生访问。

---

## 3. 文件存储方案

### 3.1 存储选型对比

| 方案 | 结论 | 理由 |
|---|---|---|
| 本地磁盘 + `file_object` 元数据表 + 鉴权下载接口 | **采用** | 无第三方依赖、易备份、支持流式下载与权限校验；符合本地演示部署 |
| 存 MySQL BLOB | 不采用 | 备份膨胀、流式读取差、与现有轻量表结构不符 |
| 对象存储 OSS/MinIO | 不采用 | 引入外部服务与密钥配置，超出 V1.1 与本地部署约束 |
| 直接放 Web 静态目录 | 不采用 | 无法按学生/教师身份鉴权，容易被枚举下载 |

### 3.2 存储目录与文件命名

- 根目录配置：`easyexam.storage.root`，默认 `./uploads`（相对后端工作目录，位于仓库根 `uploads/` 或 `easyexam-server/uploads/`，已在 `.gitignore` 内，实现时固定到仓库根下 `uploads/`）。
- 目录分片：`{root}/{yyyy}/{MM}/{uuid}.{ext}`，不使用原始文件名做路径，杜绝路径穿越。
- 原始文件名只保存在数据库 `original_name`，下载时经清理后写入 `Content-Disposition`（RFC 5987 编码）。
- 每个文件计算 SHA-256 存 `sha256`，用于完整性校验与去重分析（V1.1 不做秒传）。

### 3.3 数据库表（新增 2 张，A1 迁移）

**`file_object`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK AUTO_INCREMENT | 主键 |
| `file_key` | VARCHAR(64) NOT NULL UNIQUE | 对外暴露的随机键（如 `f_` + UUID），接口只传 `fileKey`，不暴露自增 ID |
| `original_name` | VARCHAR(255) NOT NULL | 清理后的原始文件名 |
| `stored_path` | VARCHAR(500) NOT NULL | 相对存储根目录的路径，如 `2026/12/uuid.mp4` |
| `content_type` | VARCHAR(100) NOT NULL | 服务端识别出的 MIME |
| `file_kind` | VARCHAR(20) NOT NULL | `IMAGE` / `AUDIO` / `VIDEO` / `DOC` |
| `size_bytes` | BIGINT NOT NULL | 字节数 |
| `sha256` | CHAR(64) NOT NULL | 文件摘要 |
| `uploader_id` | BIGINT NOT NULL | 上传学生 ID（FK→sys_user） |
| `status` | VARCHAR(20) NOT NULL DEFAULT 'TEMP' | `TEMP`（临时）/ `BOUND`（已绑定答卷）/ `DELETED`（逻辑删除） |
| `bound_record_id` | BIGINT NULL | 绑定的 `exam_record.id` |
| `bound_question_id` | BIGINT NULL | 绑定的题目 ID |
| `created_at` / `updated_at` | DATETIME | 统一时间字段 |

索引：`uk_file_key(file_key)`、`idx_file_uploader_status(uploader_id, status)`、`idx_file_bound(bound_record_id, bound_question_id)`。

**`answer_attachment`**

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK AUTO_INCREMENT | 主键 |
| `answer_record_id` | BIGINT NOT NULL | 作答记录 ID（FK→answer_record） |
| `exam_record_id` | BIGINT NOT NULL | 考试记录 ID（冗余便于权限校验与查询） |
| `question_id` | BIGINT NOT NULL | 题目 ID |
| `file_id` | BIGINT NOT NULL | `file_object.id`（FK） |
| `sort_order` | INT NOT NULL DEFAULT 0 | 展示顺序 |
| `created_at` / `updated_at` | DATETIME | 统一时间字段 |

唯一键：`uk_answer_attachment(answer_record_id, file_id)`；索引：`idx_answer_attachment_exam_record(exam_record_id)`、`idx_answer_attachment_file(file_id)`。

### 3.4 文件生命周期

```text
学生上传 → file_object.status=TEMP（仅上传者可用）
   │
   ├─ 24 小时未绑定 → 定时/惰性清理：逻辑删除 + 删除磁盘文件
   │
   └─ 保存答案时校验并绑定 → status=BOUND，写入 answer_attachment
          │
          ├─ 学生在截止前修改/删除附件 → 解绑（不再被引用的 TEMP/BOUND 文件删除）
          ├─ 交卷后 → 附件随答卷锁定，学生不可改
          └─ 教师阅卷与成绩发布后的 review → 按权限读取
```

- 清理任务：用 Spring `@Scheduled` 定时（如每日 03:00）扫描 `status='TEMP'` 且 `created_at < now-24h` 的文件；A2 实现，A1 可先不启用定时任务但接口需保证清理逻辑可单测。
- 逻辑删除：`status='DELETED'`；数据库保留元数据便于审计，磁盘文件物理删除。
- 配额：每个 `exam_record` 绑定附件总大小上限 200MB；每个学生 `TEMP` 文件数上限 50；超限返回 400/413。

---

## 4. 上传、下载与鉴权设计

### 4.1 接口

| 方法与路径 | 角色 | 说明 |
|---|---|---|
| `POST /api/files` | STUDENT | `multipart/form-data`：`file`（必填）+ `kind`（可选，服务端会按扩展名/内容重新判定）。返回 `{fileKey, kind, originalName, contentType, sizeBytes, url}`；`url` 为逻辑路径 `/api/files/{fileKey}` |
| `GET /api/files/{fileKey}` | STUDENT（本人 TEMP 或本人答卷已绑定）/ TEACHER（仅自己考试答卷已绑定） | 流式返回文件；查询参数 `download=1` 强制附件下载；默认图片/PDF/音视频 inline，DOC 类 attachment |
| `DELETE /api/files/{fileKey}` | STUDENT（本人且 TEMP/未锁定） | 取消上传，逻辑删除并删磁盘文件；A2 使用，A1 可先提供 |

- 上传请求限制：`spring.servlet.multipart.max-file-size` 与 `max-request-size` 提升到 25MB（覆盖最大单文件 20MB + multipart 开销）；「已绑定附件」总大小限制由业务层校验。
- 上传前校验：大小 → 扩展名白名单 → `Content-Type` → 文件头魔数（JPEG `FF D8 FF`、PNG `89 50 4E 47`、WEBP `RIFF....WEBP`、PDF `%PDF`、ZIP/DOCX `PK`、MP4 `ftyp`、MOV 常见 `ftypqt`、MP3 `ID3` 或帧同步、M4A `ftyp`）；不信任客户端文件名与 MIME。
- 错误码：未登录 401；非学生上传 403；超大 413（`ApiResponse.code=413`）；类型不支持 400 或 415（统一用 400 + 明确文案“不支持的文件类型”）；磁盘写入失败 500；非本人/非本人考试 404。

### 4.2 权限矩阵

| 访问者 | TEMP 文件 | 已绑定到学生本人答卷 | 已绑定到其他学生答卷 |
|---|---|---|---|
| 上传学生本人 | 可读可删 | 阅卷前可读；交卷后只读；成绩发布后 review 可读 | 不可见（404） |
| 其他学生 | 404 | 404 | 404 |
| 考试所属教师 | 不可见（404） | 可读（用于阅卷/成绩详情） | 非本人考试 404 |
| 未登录 | 401 | 401 | 401 |

- 下载响应头：`Content-Type` 取服务端判定值；`Content-Disposition` 清理文件名（复用 CSV 文件名清理思路，去除 CR/LF/引号/路径分隔符）；`X-Content-Type-Options: nosniff`；`Cache-Control: private, no-store`。
- 任何情况下不把 `uploads/` 映射为静态资源目录。

---

## 5. 微信小程序兼容性分析

### 5.1 能力与 API 对应

| 场景 | 小程序 API | 说明与注意点 | A2 验证方式 |
|---|---|---|---|
| 选图片 | `wx.chooseMedia({mediaType:['image'], count:3, sizeType:['compressed']})` | 返回临时路径；上传前可展示缩略图/删除 | 开发者工具 + 真机 |
| 选视频 | `wx.chooseMedia({mediaType:['video'], maxDuration:60, sourceType:['album','camera']})` | 体积可能超 20MB，需先读文件大小判断并提示；压缩依赖 `sizeType` | 开发者工具 + 真机 |
| 选音频 | `wx.chooseMessageFile({count:1, type:'file', extension:['mp3','m4a','aac']})` | 音频文件需从聊天记录选择；V1.1 不做现场录音 | 开发者工具（模拟聊天文件） |
| 选文档 | `wx.chooseMessageFile({count:3, type:'file', extension:['pdf','doc','docx','txt','zip']})` | 同样来自聊天记录；选完展示文件名/大小 | 开发者工具 |
| 上传 | `wx.uploadFile({url, filePath, name:'file', header:{Authorization}, formData:{kind}})` | 返回字符串 `data` 需 `JSON.parse`；401 统一回登录；失败可重试 | 开发者工具网络面板 |
| 下载 | `wx.downloadFile({url, header:{Authorization}})` | 返回 `tempFilePath`；注意 200 也可能是业务错误 JSON | 开发者工具 |
| 图片预览 | `wx.previewImage({urls:[tempFilePath]})` 或 `<image src="{{tempFilePath}}">` | 需先下载为本地临时路径 | 开发者工具 |
| 视频播放 | `<video src="{{tempFilePath}}" controls>` | 需先下载；大视频下载耗时提示 | 真机 |
| 音频播放 | `wx.createInnerAudioContext(); ctx.src = tempFilePath; ctx.play()` | 页面卸载需 `destroy()` | 真机 |
| 文档预览 | `wx.openDocument({filePath, fileType})` | 支持 pdf/doc/docx 等；txt/zip 可能不支持，降级为提示“请用电脑端查看”或下载后转发 | 真机 |
| 代码编辑 | `<textarea maxlength="-1" auto-height>` + 语言 `picker` | 小程序 textarea 原生组件层级高，弹层需注意遮挡；不做语法高亮 | 开发者工具 |

### 5.2 限制与规避

1. **小程序请求超时**：`wx.uploadFile` 超时默认较长，但 20MB 视频在慢网络下仍可能失败；上传前先校验大小并提示，失败允许重试，不阻塞其他题作答。
2. **合法域名**：本地开发需在开发者工具勾选“不校验合法域名、web-view、TLS 版本以及 HTTPS 证书”；生产部署需 HTTPS 备案域名，不在 V1.1 范围。
3. **`<image>`/`<video>` 不支持自定义请求头**：因此必须走 `wx.downloadFile` 带 Authorization 头下载到临时路径再展示，不能直接把 `/api/files/{fileKey}` 塞给 `src`。
4. **临时文件清理**：小程序临时路径在重启后失效，每次进入页面都按 `attachmentKeys` 重新拉取；已保存到服务端的附件不依赖本地缓存。
5. **并发与失败**：多媒体作答页逐个上传，维护 `uploading / uploaded / failed` 状态；未上传成功的附件不允许“保存成功”；页面返回答题页时触发一次保存，失败按原有 3 次重试策略。
6. **存储权限**：仅使用小程序临时文件与网络能力，不写入用户相册；不申请额外隐私接口（`chooseMedia` 的相册/相机授权由微信按系统规则处理）。

### 5.3 教师 Web 端展示

- 附件列表显示类型图标（用文字标签“图/音/视/档”）、原始文件名、大小、状态。
- 图片：`<el-image>` 使用 blob URL；PDF：`<iframe>` 或“新窗口打开” blob URL；音频：`<audio controls>`；视频：`<video controls>`；DOC/ZIP：下载按钮。
- 所有 blob URL 在组件卸载时 `URL.revokeObjectURL` 释放。
- 下载走 `axios.get(url, {responseType:'blob', headers:{Authorization}})`，不在地址栏暴露 Token。

---

## 6. 编程题（CODE）专项可行性

### 6.1 定位

- **只做提交与人工阅卷**：学生选择语言、编写/粘贴代码、自动保存、交卷；教师在阅卷中心查看语言与代码、对照参考实现/评分要点打分并写评语。
- **不做**：编译、运行、单元测试、沙箱、判题机、查重、AI 评分、代码高亮库（避免新增依赖）。

### 6.2 支持语言

- V1.1 支持集合：`JAVA`、`PYTHON`、`C`、`CPP`、`JAVASCRIPT`。
- 每道题在 `answerConfig.languages` 中声明允许语言（非空子集）；学生只能从允许语言中选择。
- 语言仅作元数据保存，服务端不解析、不执行。

### 6.3 小程序代码提交页交互

1. 进入页面：显示题号、题目分值、题干、参考/提示（不显示参考答案）、倒计时（只读展示）；若本地有草稿（`wx.getStorageSync('easyexam_code_draft_{recordId}_{questionId}')`）则恢复草稿并提示“已恢复本地草稿”。
2. 语言选择：`picker` 仅列出该题允许语言；切换语言时提示将保留当前代码文本。
3. 编辑器：`<textarea>`，等宽字体样式，`maxlength="-1"`，右上角显示已输入字符数 / 20000；超出时禁止继续保存并提示。
4. 自动保存：文本变化 800ms 防抖 + 页面隐藏/返回时立即保存；调用现有 `PUT /api/student/exam-records/{recordId}/answers`，提交 `{questionId, codeLanguage, code}`；保存成功更新“已保存 HH:mm:ss”。
5. 返回答题页：`wx.navigateBack()`，答题页 `onShow` 时刷新当前题状态（已答/未答）。
6. 超时/交卷：页面 `onShow` 先检查本地倒计时结束时间；若已到 deadline，提示并回到答题页触发自动交卷；服务端仍以 deadline 为准（超时保存返回 409，页面跳成绩/大厅）。
7. 安全：`textarea` 不解析 HTML/脚本；不在日志打印代码正文。

### 6.4 教师端查看与打分

- 阅卷中心答卷详情展示：语言标签、代码文本 `<pre class="code-block">`（`white-space: pre-wrap`、等宽字体、可横向滚动）、字符数、参考实现/评分要点、得分输入（0–题目分值，步进 0.5，支持两位小数）、评语输入（未满分必填）。
- 禁止 `v-html`；复制按钮使用 `navigator.clipboard.writeText`（失败降级提示）。

### 6.5 安全边界

- 不执行学生代码，因此不存在服务端 RCE 风险面；仍需防范：
  - 超长文本：20000 字符上限 + 请求体大小限制；
  - 存储型 XSS：Web 端只通过文本插值渲染，不拼 HTML；
  - 注入：MyBatis-Plus 参数化写入 `MEDIUMTEXT`，无 SQL 拼接；
  - 越权：代码只随本人 `exam_record` 返回；教师仅可看自己考试的答卷；review 仅成绩发布后本人可见。

---

## 7. 落地阶段与验收项

| 阶段 | 内容 | 验收证据 |
|---|---|---|
| A1 | `file_object`/`answer_attachment` 表、`POST /api/files`、`GET /api/files/{fileKey}`、类型/大小/魔数校验、归属校验、单元测试 | 单测证据（合法/非法类型、超大、他人文件 404）、`mvn test` 通过 |
| A2 | 多媒体作答页、代码提交页、附件绑定/解绑、TEMP 清理、小程序上传/下载/预览真机验证、并发与失败重试 | 开发者工具/真机截图或录屏、接口证据 JSON、回归报告 |
| A3 | 教师阅卷中心查看附件与代码、人工打分、成绩发布后 review 展示附件/代码 | 真实 HTTP 证据、review 响应样例、越权测试 |

### 7.1 A2 必须在真机/开发者工具确认的风险点

1. 20MB 以内 MP4 在开发者工具与至少一台真机上的 `wx.uploadFile` 耗时、成功率与 `<video>` 播放；
2. `wx.downloadFile` 携带 Authorization 头下载后的临时路径在 `<image>/<video>/InnerAudioContext` 中可正常使用；
3. `wx.openDocument` 对 pdf/doc/docx 的预览，以及对 txt/zip 的降级提示；
4. `<textarea>` 在小程序原生组件层级下与底部按钮/弹层的遮挡问题；
5. Spring multipart 限制与 Tomcat 连接超时在实际 20MB 上传下的表现。

以上任一风险未通过时，按“先缩小限制（如视频降到 10MB）保证主链路可演示，再记录问题”的策略处理，不阻塞 P0 考试闭环。

---

## 8. 明确不纳入 V1.1 的能力

- 题干图片/音频附件（教师端题目富媒体）：牵动快照、学生展示、导出与小程序渲染，后续版本评估。
- 现场录音/拍照直传之外的复杂媒体处理（转码、压缩、封面、时长探测）。
- 对象存储、CDN、断点续传、秒传。
- 代码在线运行、在线判题、代码查重、AI 评分。
- 文档在线编辑/Office 高保真预览。