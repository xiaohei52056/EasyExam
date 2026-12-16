# A2-5 MEDIA 附件恢复设计

## 1. 目标

MEDIA 题在重新进入答题页 / 小程序重启后，只恢复**服务端已确认绑定**的附件与文字说明；任何本地临时文件路径、未上传完成项、失败项不得被误认为「已绑定附件」，避免出现「界面显示有附件但服务端未绑定」的虚假完成状态。

## 2. 数据来源与归一化

### 2.1 服务端响应

`GET /api/student/exam-records/{recordId}` 返回题目内：

- `selectedAnswer` / `answerText`：已保存文字说明；
- `attachments[]`：已绑定附件列表（`fileKey`、`kind`、`originalName`、`contentType`、`sizeBytes` 等）；
- `answerConfig`：`allowedKinds`、`maxCount`、`maxFileSizeMb`、`textRequired`、`maxTextLength`、`referenceAnswer` 不返回给学生。

### 2.2 `normalizeAttachments` 过滤规则

`easyexam-miniprogram/utils/answer-model.js`：

```js
function normalizeAttachments(rawAttachments) {
  if (!Array.isArray(rawAttachments)) return []
  // 仅保留带非空 fileKey 的附件；强制 status='bound'，localId 由 fileKey 生成；localPath=''、serverUrl=''
}
```

规则：

1. 无 `fileKey` 的项直接丢弃；
2. 所有恢复附件 `status = 'bound'`，`statusLabel` 使用统一 `media.STATUS_LABELS.bound`；
3. `localId = 'bound-' + fileKey + '-' + index`，与本地新选文件的临时 `localId` 命名空间隔离；
4. `localPath = ''`、`serverUrl = ''`，页面不渲染本地路径，下载/预览仍走鉴权文件接口；
5. 保留 `kind`、`originalName`、`contentType`、`sizeBytes` 用于说明与列表展示。

## 3. 页面恢复逻辑

`pages/answer/answer.js`：

- `loadPaper()` 将服务端题目经 `normalizeQuestion` 归一化，MEDIA 的 `attachments` 仅来自服务端 `attachments[]`；`mediaText` 来自服务端 `answerText`。
- 本地草稿缓存（`session.drafts`）中的 `patch` 只包含可恢复的交互补丁；**不会**把 `localPath` 临时文件写入共享缓存作为已绑定附件。缓存中只保留本地文件 `fileKey`（若上传已完成且已在服务端保存，`applySaved` 会按服务端回显键将其标为 `bound`）。
- 首页恢复卡片点击进入 `/pages/answer/answer` 后同样走 `loadPaper()` 完整服务端恢复，不直接使用本地附件视图。

## 4. 附件状态机与展示

MEDIA 附件状态由 `utils/media.js` 统一提供标签与类名，A2-5 沿用并强化恢复约束：

| 状态 | 含义 | 是否可保存绑定 |
|---|---|---|
| `selected` / `uploading` / `uploaded` | 本地选择、上传中、上传成功但尚未随答案保存 | 否（`buildSaveDraft` 仅提交 `bound` 附件的 `fileKey`） |
| `bound` | 服务端已保存绑定（响应回显或恢复得到） | 是 |
| `failed` | 上传/删除/保存失败 | 否，答题卡可显示「保存失败」 |
| `removed` / 被移除 | 用户解除绑定，调用 `DELETE /api/files/{fileKey}`（仅当符合条件） | 否 |

`answer-model.js#buildSaveDraft` 对 MEDIA 只收集 `attachments.filter(status==='bound' && fileKey)` 的键；`valid` 判定按 `answerConfig`（如 `textRequired`、至少一个附件或文字等）。未绑定附件不会出现在 `attachmentKeys`。

## 5. MEDIA 恢复链路（真实 UI 验证）

`docs/evidence/v11-a2-5/ui-fixtures.json` 准备夹具时：

- `student01` 开始考试，获得 `recordId`；
- `PUT /answers` 保存 MEDIA 题：`answerText = "UI 夹具：服务端已绑定附件与文字说明"`，`attachmentKeys = [上传得到的 fileKey]`；
- 真实 UI 重新进入答题页后断言：
  - `questions[5]`（MEDIA）`attachments.length === 1`；
  - `attachments[0].status === 'bound'`；
  - 页面不展示本地临时路径；
  - 答题卡状态为已作答（`answered`），可正常继续作答与保存。

截图：`docs/evidence/v11-a2-5/ui/05-media-recovered.png`（390×844 主流程）；尺寸验收 `ui/375x667`、`ui/430x932`、`ui/768x1024` 的恢复首屏同样包含该 MEDIA 题布局审计。

## 6. 安全边界

后端既有限制（A2-PRE-1/A2-PRE-2 已实现并由 A2-5 回归 HTTP 复核）：

- 上传附件先为 `TEMP`，只能被本人绑定；保存答案时只接受本人、未删除且状态合法的附件；
- 已绑定到答案的附件删除返回 409；解除绑定后的旧附件才可删除；
- 其他学生不可读取/绑定/删除本学生附件（404/403）；
- 重复保存相同 `attachmentKeys` 不重复生成绑定记录；
- 恢复只信任服务端响应的 `attachments[]` 与 `answerText`，不在前端推断其他学生的 `fileKey` 或拼接下载 URL。

## 7. 验证对应

- 自动化 `scripts/verify-v11-a2-5.js` 第 23 条：MEDIA 恢复只认服务端已绑定附件，本地临时路径不会成为已绑定附件。
- 真实 HTTP `http-a2-5.json` 第 18–39、45、63 条：真实 multipart 上传（PNG/MP3/MP4/TXT）、非法上传拒绝、附件绑定/替换/删除保护、越权访问拒绝、恢复返回绑定附件。
- 真实 UI `ui-a2-5.json` 第 6、14、15 条：真实 DevTools MEDIA 恢复、布局无溢出。