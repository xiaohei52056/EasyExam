# 考易通 EasyExam V1.1 A2-3 多媒体附件上传报告

- 适用页面：`pages/answer/answer`（MEDIA 题）
- 复用机制：A2-PRE-1 已验收的后端文件存储与附件绑定规则（未修改）
- 结论：学生端实现图片/音频/视频/文档的选择、预校验、真实上传、状态展示、失败重试、移除/替换、保存绑定与恢复；真实 HTTP 与开发者工具联调通过。

---

## 1. 后端真实协议（未修改）

| 端点 | 协议 |
|---|---|
| `POST /api/files?kind=IMAGE\|AUDIO\|VIDEO\|DOC` | `multipart/form-data`；字段名 `file`；Bearer 鉴权；返回 `fileId/fileKey/kind/originalName/contentType/sizeBytes/sha256/status/url`；初始状态 `TEMP` |
| `GET /api/files/{fileKey}` | 仅上传者本人可读（其他学生/教师 404）；带受控下载响应头 |
| `DELETE /api/files/{fileKey}` | 仅本人 `TEMP` 可删；`BOUND` 已引用返回 409「文件已被作答记录引用，不能删除」；他人/不存在 404 |
| `PUT /api/student/exam-records/{recordId}/answers` | MEDIA 通过 `attachmentKeys[]` 绑定/替换附件；数量、配额、归属、类别由后端校验 |

- 扩展名/类别/单文件上限：`IMAGE` jpg/jpeg/png/webp 5MB；`AUDIO` mp3/m4a/aac 10MB；`VIDEO` mp4/mov 20MB；`DOC` pdf/doc/docx/txt/zip 10MB。
- 全局 HTTP multipart 单文件 25MB / 请求 26MB；超限 413。
- 后端校验扩展名、魔数、MIME 兼容性、`kind` 与内容类别一致性（不匹配 400），并校验归属、重复绑定、跨题复用、单题 `min(maxCount,3)`、单题 60MB、单场记录 200MB。
- 前端预校验不替代后端校验；前端不自行拼接下载路径、不将本地临时路径当 `fileKey`、不输出 Token、不直接 DELETE `BOUND` 附件。

---

## 2. 小程序端实现

### 2.1 选择器拆分（`pages/answer/answer.js`）

| 类别 | API | 参数 | 说明 |
|---|---|---|---|
| 图片/视频 | `wx.chooseMedia` | `count=min(remaining,9)`、`mediaType` 取配置子集（`image`/`video`）、`sourceType:['album','camera']`、`sizeType:['compressed']` | 仅当配置包含 IMAGE/VIDEO 时展示对应按钮 |
| 音频/文档 | `wx.chooseMessageFile` | `count=min(remaining,10)`、`type:'file'`、`extension` 按配置允许类别生成白名单扩展名 | 仅当配置包含 AUDIO/DOC 时展示对应按钮 |

- 两个入口按后端 `allowedKinds` 分开显示（如仅允许 IMAGE 则不显示音频/文档按钮）。
- 选择期间 `_choosing` 互斥，防重复打开；取消选择不提示错误；失败展示受控提示。
- 选择器返回文件进入 `appendChosenFiles`：逐文件执行预校验，超出数量部分拒绝并提示，重复本地路径拒绝并提示“该文件已添加”。

### 2.2 客户端预校验（`utils/answer-media.js`）

顺序与后端保持一致：

1. 必须有扩展名；
2. 解析类别：优先使用选择器 `kind`，否则按扩展名映射；
3. 类别必须在题目 `allowedKinds` 中；
4. 扩展名必须属于该类别白名单；
5. 文件非空；
6. 大小上限取 `min(config.maxFileSizeMb, 类别全局上限)`。

校验失败不发上传请求，提示具体原因（如“不支持的文件类型（.exe）”“本题不允许上传音频文件”“图片大小不能超过 5MB”）。

### 2.3 上传链路（`utils/api.js`）

- `uploadFile(filePath, kind)` 使用 **真实 `wx.uploadFile`**：
  - URL：`{apiBaseUrl}/api/files?kind={KIND}`；
  - `filePath`：选择器返回的临时路径（或模拟器用户目录路径）；
  - `name: 'file'`；
  - 请求头：`Authorization: Bearer <token>`（存在 Token 时）；
  - `timeout: 30000`；
  - 解析字符串/对象响应，仅 `2xx && body.code === 0` 视为成功；错误构造统一 `Error(statusCode, code, businessMessage)`；
  - 401 调用 `auth.handleUnauthorized()`（不重复跳转）；网络失败使用 `buildNetworkError`。
- 成功响应必须有 `fileKey`，否则按上传失败处理。
- 上传成功后暂存为 `uploaded`（`上传成功，待绑定`），随后由自动保存队列以 `attachmentKeys` 调用答案保存接口绑定；绑定成功后保存响应回写为 `bound` 语义并显示“已绑定”，`savedAnswered=true` 后答题卡才显示已作答。

### 2.4 附件状态模型

| 状态 | 文案 | 可否重试 | 可否移除 | 说明 |
|---|---|---|---|---|
| `queued` | 待上传 | 可 | 否（等待上传） | 刚加入队列 |
| `uploading` | 上传中 | 否 | 否 | `_uploading[localId]` 防重复上传同项 |
| `uploaded` | 上传成功，待绑定 | 否 | 可（TEMP 可删） | 已有 `fileKey`，尚未被作答绑定 |
| `bound` | 已绑定 | 否 | 可（通过保存解绑） | 恢复/保存成功后的已绑定附件 |
| `failed` | 上传失败 + 错误原因 | 可 | 可（仅移除本地项） | 不视为有效附件，不参与 `attachmentKeys` |
| `deleting` | 删除中 | 否 | 否 | 正在删除未绑定 TEMP 文件 |

- `activeAttachments` 仅含 `uploaded`/`bound` 且具 `fileKey`；`pending` 含 `queued`/`uploading`；`slot` 含除 `deleting` 外的占位项。
- 上传中或存在失败附件时，`buildSaveDraft` 返回 `invalid`（`blocked`），确保**上传失败/未完成不会被伪装成已提交附件**。

### 2.5 重试、移除与替换

- **失败重试**：点击附件卡片“重试”调用 `retryUpload` → 再次 `uploadAttachment`；`_uploading` 互斥防重复；成功后转入 `uploaded` 并触发保存绑定。
- **移除未绑定 TEMP**：状态为 `uploaded` 且存在 `fileKey` 时调用 `api.deleteFile(fileKey)`（统一 `request` DELETE）；成功或后端返回 404（已不存在）则本地移除；若返回 409（保存请求已抢先绑定）则按已绑定移除处理，通过重新保存全量 key 解绑，**不直接删除 BOUND 附件**。
- **移除已绑定附件**：不调用 DELETE，仅从本地 `attachments` 移除并触发保存 `attachmentKeys`；后端保存时解绑旧附件并回退 TEMP。
- **附件替换**：先添加新附件并上传，保存时提交新全量 `attachmentKeys`；后端解绑旧 key；前端再允许删除已解绑 TEMP 文件。真实 HTTP 已验证“加入文档替换图片/音频、旧附件解绑后可删除、仍引用附件删除 409”。
- **重复绑定保护**：`buildSaveDraft` 对 `fileKey` 去重；真实 HTTP 验证相同 `attachmentKeys` 重复保存不产生重复绑定。

### 2.6 恢复

- 重新进入答题页由 `GET /exam-records/{recordId}` 返回 `answerText`、`attachments[]`（`fileKey/kind/originalName/contentType/sizeBytes`）恢复为 `bound` 状态；不依赖页面本地缓存。
- 恢复后的附件可查看元信息、可移除（通过保存解绑），不重新上传、不自行拼下载 URL。

---

## 3. 真实 HTTP 验证结果

来源：`docs/evidence/v11-a2-3/http-a2-3.json`（59/59 PASS）及 `a2-3-seed.sql`。

| 场景 | 结果 |
|---|---|
| 真实 multipart 上传 PNG / MP3 / MP4 / TXT，初始 `TEMP` | PASS（4 项） |
| 非法扩展名（.exe 等） | 后端 400 PASS |
| 魔数不匹配（伪造扩展名） | 后端 400 PASS |
| >5MB PNG（约 6MB） | 后端 413 PASS |
| `kind` 与内容类别不匹配 | 后端 400 PASS |
| MEDIA 仅文字无附件保存 | 后端 400 PASS |
| 绑定图片+音频+视频三类附件保存 | PASS |
| 删除已绑定引用附件 | 后端 409 PASS |
| 删除未绑定 TEMP 附件后访问 | DELETE 200 / GET 404 PASS |
| 替换：加入文档、解绑图片 | PASS |
| 被替换解绑的旧附件可删除（200）；仍引用附件删除 409 | PASS |
| 替换为单一文档并删除旧音频 | PASS |
| 重复保存相同 `attachmentKeys` 不产生重复绑定 | PASS |
| 其他学生读取/删除本学生附件 | 404/403 PASS |
| 其他学生把自己上传的附件绑定到他人记录 | 被拒绝且数据库不落库 PASS |

---

## 4. 真实微信开发者工具验证与限制

- **已实际跑通**：在 390×844 真实 DevTools 模拟器中，通过页面按钮选择文件、真实 `wx.uploadFile` 请求到 `http://127.0.0.1:8080/api/files`、真实后端保存绑定、恢复与交卷；证据 `ui/ui-flow-390x844.json`、`ui/ui-submit-390x844.json` 与 4 档尺寸截图中的 MEDIA 附件区。
- **测试方式说明（不冒充真机）**：
  - 真实微信模拟器 `wx.uploadFile` 无法读取 Windows 绝对路径（实测 `createUploadTask:fail file not found`）。测试脚本先用 `wx.getFileSystemManager().writeFileSync(wx.env.USER_DATA_PATH + '/a23-xxx', base64, 'base64')` 把真实测试文件写入模拟器用户目录（`http://usr`），再通过 `mp.mockWxMethod('chooseMedia'/'chooseMessageFile', {...})` 注入该本地路径的返回结果。
  - 页面按钮点击、预校验、状态派生、`wx.uploadFile` 上传、后端校验/保存/绑定、移除解绑均走真实代码与真实后端；**原生系统文件选择弹窗本身未在自动化中真实点选，未在真机上验证**。
- 上传失败、重试、非法格式、超数量/超大小、替换、重复绑定、越权绑定、删除被引用附件等分支由页面自动化（`automated-results.json` 第 23–26 项）与真实 HTTP（上述）分别覆盖。