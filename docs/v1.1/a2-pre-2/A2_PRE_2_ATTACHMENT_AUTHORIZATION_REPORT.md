# A2-PRE-2 教师阅卷 MEDIA 附件授权报告

## 1. 目标与原则

- A1-2 的通用文件下载 `GET /api/files/{fileKey}` 采用**上传者本人访问**策略，本阶段不将其放宽为“教师全局可读”。
- 新增独立的阅卷附件授权路径 `GET /api/grading/attachments/{fileKey}`，由 `ReviewAttachmentAccessService` 完成全链路授权。
- 授权必须同时满足全部条件，任一不满足统一返回 **404 “附件不存在或无权访问”**（不泄露文件/记录是否存在）；角色不符由安全过滤链与服务层分别拒绝。

## 2. 授权链（逐项校验）

1. **身份**：JWT 当前用户存在、`role=TEACHER`（否则 403“仅教师可访问阅卷附件”）；`SecurityConfig` 已对 `/api/grading/**` 要求 `ROLE_TEACHER`。
2. **fileKey 格式**：`FileStorageService.validateFileKeyForReview()` 校验，非法 key 返回受控 400/404。
3. **文件对象**：按 `file_key` 查询 `file_object`，必须存在、`status=BOUND`（TEMP/PENDING_DELETE/DELETED 全部拒绝）、存在 `stored_path`。
4. **答案绑定**：按 `file_id` 查询 `answer_attachment`，绑定必须存在且 `exam_record_id/question_id/answer_record_id` 均非空。
5. **文件绑定一致性**：`file_object.bound_record_id == attachment.exam_record_id` 且 `bound_question_id == attachment.question_id`。
6. **记录状态**：`exam_record.status ∈ {SUBMITTED, TIMEOUT_SUBMITTED}`（已交卷）；阅卷状态为空或属于 `{PENDING_MANUAL, GRADING, COMPLETED}`（允许阅卷中、已阅卷、已发布后复核查看，不允许进行中/异常状态）。
7. **考试归属**：`exam.publisher_id == 当前教师 id`。
8. **题目一致性**：从该记录冻结的 `paper_snapshot` 查找 `question_id`，必须存在且题型为 `MEDIA`。
9. **答案记录状态**：`answer_record` 存在，`exam_record_id/question_id` 与绑定一致，评分状态为空或 `{PENDING_MANUAL, GRADED_MANUAL}`。
10. **受控输出**：`FileDownloadResponseFactory` 输出 `Content-Disposition: attachment`（含安全编码文件名）、`X-Content-Type-Options: nosniff`、由 `FileValidationService` 重新判定安全 `Content-Type` 与内容长度；错误响应不返回服务器路径/异常栈。

## 3. 代码位置

- 控制器：`easyexam-server/src/main/java/com/easyexam/grade/controller/GradingAttachmentController.java`
- 授权服务：`easyexam-server/src/main/java/com/easyexam/grade/service/ReviewAttachmentAccessService.java`
- 下载响应工厂：`easyexam-server/src/main/java/com/easyexam/file/controller/FileDownloadResponseFactory.java`
- 文件打开/Key 校验：`easyexam-server/src/main/java/com/easyexam/file/service/FileStorageService.java`
- 通用文件控制器（保持本人策略）：`easyexam-server/src/main/java/com/easyexam/file/controller/FileController.java`
- 安全规则：`easyexam-server/src/main/java/com/easyexam/config/SecurityConfig.java`（`/api/grading/**` → `hasRole("TEACHER")`）

## 4. 真实 HTTP 验证结果（最终运行）

证据：`docs/evidence/v11-a2-pre-2/http-a2-pre-2.json`、`permission-and-isolation-evidence.json`；测试使用真实后端 8080 与本机 MySQL 开发库，独立测试考试 299 / 记录 700–704 / 独立克隆账号，不触碰历史记录。

| 场景 | 预期 | 实测 |
| --- | --- | --- |
| 本教师查看本考试已绑定 MEDIA 附件（PENDING_MANUAL 阶段） | 200 | 200，字节一致 |
| 本教师查看本考试已绑定 MEDIA 附件（已发布后） | 200 | 200，字节一致 |
| 附件字节与安全响应头 | `image/png`、`attachment`、`nosniff` | 全部满足 |
| 其他教师查看本考试附件 | 404 | 404 |
| 学生（附件所属学生本人 / 其他学生）访问阅卷附件接口 | 403 | 403 |
| 未登录访问阅卷附件接口 | 401 | 401 |
| 未绑定答案的 TEMP 附件 | 404 | 404 |
| 学生删除后的附件 | 404 | 404 |
| 非法 fileKey（`../escape` 编码） | 400/404 受控 | 404 |
| 通用接口本人下载 | 200 | 200，字节一致 |
| 通用接口其他学生访问本考试附件 | 404 | 404 |
| 其他教师访问考试列表/详情/评分/发布/批量发布 | 均 404 | 均 404 |
| 学生调用阅卷/评分/发布/批量发布 | 均 403 | 均 403 |
| 未登录调用阅卷/评分/附件 | 均 401 | 均 401 |

## 5. 单元测试

`ReviewAttachmentAccessServiceTest` 11/11 PASS（`docs/evidence/v11-a2-pre-2/mvn-test.log`），覆盖：本教师下载已绑定 MEDIA 附件允许、其他教师 404、学生 403、匿名 401、TEMP/PENDING_DELETE/DELETED 文件 404、未绑定附件 404、跨考试或绑定不一致 404、进行中记录 404、非 MEDIA 题目 404、自动评分或无答案记录 404、已发布且阅卷完成的记录仍允许阅卷下载。

## 6. 安全结论

- 通用文件访问策略未被放宽，未出现“教师可读任意学生文件”的越权面。
- 教师只能读取自己发布考试中、已绑定在学生 MEDIA 答案上的有效附件；跨教师/跨用户/未绑定/已删除均拒绝。
- 附件下载保留安全响应头与受控错误，无敏感日志输出。
- 本项验收：**PASS**。