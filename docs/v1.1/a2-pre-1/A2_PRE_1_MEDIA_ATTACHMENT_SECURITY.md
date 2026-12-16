# 考易通 EasyExam V1.1 A2-PRE-1 MEDIA 附件绑定与权限安全

> 实现：`FileStorageService`（`lockUploadedTempFiles` / `syncAnswerAttachments` / `releaseAttachment` / `sumBoundBytesForExamRecordExcludingAnswer`）、`FileObjectMapper.releaseBindingToTemp`、`AnswerAttachmentMapper.sumBoundBytesForExamRecordExcludingAnswer`、`AnswerRecord` 更新策略
> 数据库表：`file_object`、`answer_attachment`（复用 06 迁移，无新增迁移）
> 测试：`FileStorageServiceAttachmentTest`（11 项）、`StudentExamServiceV11Test` MEDIA 相关项、真实 HTTP T05/T06/T07

---

## 1. 绑定流程（单事务）

1. 学生先通过既有 `POST /api/files` 上传文件，得到 `fileKey`，`file_object.uploader_id=当前学生`、`status=TEMP`、`bound_record_id/bound_question_id=NULL`。
2. 学生调用 `PUT /api/student/exam-records/{recordId}/answers` 提交 MEDIA 题 `attachmentKeys`。
3. 服务端校验 `exam_record` 存在且属于当前登录学生（非本人统一 404，不泄露存在性）；已交卷/超时 409。
4. 校验题目属于本场考试快照、题型为 `MEDIA`，并解析快照冻结的 `MediaAnswerConfig`（配置非法 409）。
5. 校验 key 格式合法（非法 400「非法文件标识」）、列表内不重复（400「附件标识不能重复」）、同一请求不得跨题复用同一 key（400）。
6. 锁定并校验附件（全部 desired 先校验通过，再释放旧绑定，避免部分解绑）：
   - 文件存在、`uploader_id = 当前学生`，否则统一 404「附件不存在或无权使用」；
   - `status=DELETED` → 409；`BOUND` 且 `bound_record_id/bound_question_id` 不是当前记录当前题 → 409；
   - 属于本题且已绑定当前 `answer_record` 的文件允许幂等复用。
7. 校验数量、类型、大小与配额（见第 2 节）。
8. 同步 `answer_attachment`：删除当前 `answer_record` 不再使用的旧关联；对 desired 新建关联（幂等，不重复插入）；将文件 `status` 更新为 `BOUND`，写入 `bound_record_id/bound_question_id`。
9. 更新 `answer_record`：`answer_json={"attachmentKeys":[...]}`、`answer_text=trimmed|null`、`grading_status=PENDING_MANUAL`、`score=0.00`、`is_correct=0`。
10. 任一步失败事务回滚，不产生部分绑定。

---

## 2. 限制与错误码

| 校验项 | 规则 | 失败结果 |
|---|---|---|
| key 格式 | 非空、符合 `fileKey` 规范 | 400「非法文件标识」 |
| key 重复 | 列表内不得重复；单请求跨题不得复用 | 400「附件标识不能重复」/「同一附件不能重复提交或绑定到多道题」 |
| 数量 | 1..min(`config.maxCount`, 3)；DTO 层 `attachmentKeys` ≤10 | 400「附件数量不能超过 N 个」/「附件数量不能超过 10 个」 |
| 文字 | strip 后 ≤`maxTextLength`；`textRequired=true` 时必填 | 400 文字超长 /「多媒体题必须填写文字说明」 |
| 无附件有文字 | 至少 1 个附件 | 400「多媒体作答题至少需要上传 1 个附件」 |
| 空附件+空文字 | 清除作答（删除当前答题记录并释放其附件） | — |
| 文件归属 | 必须当前学生上传 | 404「附件不存在或无权使用」 |
| 文件状态 | 仅 `TEMP` 或已绑定本题的 `BOUND` 可用；`DELETED`/他人绑定/他题绑定拒绝 | 409 |
| 文件类型 | `kind ∈ config.allowedKinds` | 400「附件类型不符合题目要求」 |
| 单文件大小 | ≤`config.maxFileSizeMb` 且 ≤ `FileKind` 全局上限：IMAGE 5MB、AUDIO 10MB、VIDEO 20MB、DOC 10MB | 400「附件大小超过题目允许上限」/上传阶段已拦截 |
| 本题合计 | desired 附件总字节 ≤60MB | 400「本题附件总大小不能超过 60MB」 |
| 本场记录合计 | 本记录其他题已绑定总字节 + 本题 desired 总字节 ≤200MB | 400「本场考试附件总大小不能超过 200MB」 |
| 路径注入 | 不接受本地路径/URL/存储路径，仅 `fileKey` | 400 / 404 |

---

## 3. 替换与清除策略

- **替换**：重新保存同一 MEDIA 题的新 key 时，仅解绑当前 `answer_record` 不再使用的旧附件：
  - 删除对应 `answer_attachment` 行；
  - 文件回退为 `TEMP`，并**显式清空** `bound_record_id=NULL`、`bound_question_id=NULL`；
  - 不删除物理文件，学生之后仍可读取/再次使用（TEMP）；
  - 不影响其他题目的绑定。
- **关键修复**：MyBatis-Plus `updateById` 默认忽略 null，原先无法清空 `bound_*`。`FileObjectMapper.releaseBindingToTemp(id, updatedAt)` 使用 `@Update` 显式 SQL 设置 `status='TEMP', bound_record_id=NULL, bound_question_id=NULL`，并已由单测和真实 HTTP 数据库断言验证。
- **仅附件无文字清空文字**：`AnswerRecord.answerText/answerJson` 增加 `@TableField(updateStrategy = FieldStrategy.ALWAYS)`，保证 `answer_text=null`、`answer_json={"attachmentKeys":[...]}` 覆盖写入时旧文字被清空。
- **清除作答**：空 `attachmentKeys` 且无文字时删除当前答题记录并释放当前题绑定（回退 TEMP、清空绑定字段）；不删物理文件。

---

## 4. 授权与访问矩阵

| 操作 | 上传者本人（学生） | 其他学生 | 教师 |
|---|---|---|---|
| 读取本人 TEMP/BOUND 附件（`GET /api/files/{fileKey}`） | 200 | 404 | **404（本阶段不放开）** |
| 将 TEMP 绑定到本人考试 MEDIA 题 | 允许（校验归属/状态/配置） | — | 403（学生接口） |
| 绑定他人文件 key | — | 404，不泄露是否存在 | — |
| 幂等复用已绑定本题的 BOUND 文件 | 允许 | 404 | — |
| 删除 TEMP 未绑定文件 | 允许（既有 V1.0/A1-2 行为） | 404 | 404 |
| 删除 BOUND 已绑定文件 | **409**「文件已被作答记录引用，不能删除」 | 404 | 404 |
| 读取他人考试记录（含附件视图） | — | 404 | 403（学生接口） |

- 教师读取学生附件的授权策略留到 A2-PRE-2 人工阅卷阶段实现；本阶段保持 `OwnerFileAccessPolicy` 仅上传者可读，真实 HTTP T07 `teacherReadStatus=404` 已验证。
- 学生试卷 DTO 中的附件仅返回 `StudentAttachmentView`（`fileKey/kind/originalName/contentType/sizeBytes`），不暴露存储路径与上传者内部字段。

---

## 5. 事务与并发

- `saveAnswers` 方法级事务覆盖记录校验、文件锁定/校验、关联同步与答案更新；失败整体回滚。
- desired 文件先全部校验再执行旧绑定释放（单测覆盖「预校验失败不产生部分解绑」）。
- `answer_record` 保存状态与 `exam_record` 提交状态分离：保存答案不写 `exam_record`，已交卷后保存直接 409，不进入绑定流程。
- 文件删除在既有 `FileStorageService.delete` 中检查 BOUND/关联引用并返回 409，与绑定共享同一事务边界。

---

## 6. 测试证据

### 单元测试（`FileStorageServiceAttachmentTest`，11 项）

- 锁定本人 TEMP 文件成功；非法 key 400；他人/不存在统一 404 同文案；
- DELETED 409 / BOUND 他人 409 / 已被其他记录或题目引用 409；
- `syncAnswerAttachments` 首次绑定、重复保存幂等、替换释放旧文件、**预校验失败不部分解绑**、重复 fileId 400、归属不符 409；
- 清除作答回退 TEMP；BOUND 删除 409；教师不可读。

### 真实 HTTP（隔离库 `easyexam_a2pre1_20261216d`，详见 `docs/evidence/v11-a2-pre-1/http-results.json`）

- **T05**：上传 1×1 PNG 得到 key1，保存七题型答案后 `answer_attachment` 行 `[questionId=106, record=2, BOUND, bound_record=2, bound_question=106, uploader=2]`，试卷回显附件视图（无存储路径）。
- **T06**：12 类非法请求全部 400，原 FILL 答案与附件计数不变（1）。
- **T07**：
  - student02 绑 student01 的 key1 → 404（跨用户）；
  - student01 读本人附件 200；student02 读 404；teacher01 读 404；
  - 删除已绑定 key1 → 409；
  - 上传 key2 替换 MEDIA 答案后：旧 key1 行 `[TEMP, NULL, NULL]`，当前关联仅剩 key2 `[BOUND, record=2, question=106]`；旧文件仍本人可读；新绑定不可删。