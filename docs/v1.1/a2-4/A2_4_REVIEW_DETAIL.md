# 考易通 EasyExam V1.1 / A2-4 历史答题详情页实现说明（review）

> 文件：`easyexam-miniprogram/pages/review/review.{js,json,wxml,wxss}`
> 路由：`pages/review/review?recordId={recordId}`
> 接口：`GET /api/student/exam-records/{recordId}/review`；MEDIA 附件 `GET /api/files/{fileKey}`（JWT Header，不走公共 URL）
> 证据：`docs/evidence/v11-a2-4/automated-results.json`、`http-a2-4.json`、`ui/ui-a2-4.json`

## 1. 页面定位与发布门禁

学生查看**已发布**考试的逐题答题情况。页面同时执行两层发布隔离：

1. **接口层门禁**：未交卷返回 `409 尚未交卷`；待阅卷/阅卷中/待发布（含 READY）返回 `409 成绩尚未开放`；404 非本人或不存在；401 未登录；403 教师/非学生角色。
2. **前端二次门禁**：成功响应后仍校验 `raw.releaseStatus === 'PUBLISHED'`；若 409 或返回非发布数据，立即清空 `review: null` 并进入整页阻断态，不渲染任何旧缓存题目、答案、评语或得分。

`loadReview()` 每次进入（`onShow`）和下拉刷新都会先清空旧 `review`、阻断状态与错误，再请求后端；请求序号丢弃过期响应。

## 2. 阻断态（409 / 未发布）

- 标题：“成绩尚未开放”；
- 说明：优先展示后端业务消息（`blockedMessage`），默认“成绩尚未开放，暂不能查看答题详情。”；
- 补充提示：“未发布成绩不展示题目答案、得分与教师评语，请等待教师完成阅卷并发布成绩。”；
- 提供“返回成绩中心”与“查看当前进度”（跳转 `pages/result/result?recordId=`）按钮；
- 页面不加载旧本地缓存；`review` 状态为 `null`，整个题目区不渲染。

## 3. 已发布概览

| 项目 | 字段来源 | 展示 |
|---|---|---|
| 考试名称 / 学生姓名 | `examTitle` / `studentName` | Hero |
| 实际得分 / 试卷总分 | `earnedScore` / `totalScore` | 明确标注“实际得分”“试卷总分”；注意 review 的 `totalScore` 是试卷满分，与 result 的 `totalScore`（学生得分）同名不同义 |
| 人工题得分 | `subjectiveScore` | 后端为有效数字时展示 |
| 答对 / 答错 / 未作答 | `correctCount` / `wrongCount` / `unansweredCount` | 缺失显示 `-` |
| 题目数量 | `questionCount` | 若与 `questions.length` 不一致显示数据不完整提示 |
| 交卷时间 | `submitTime` | 格式化展示 |
| 成绩状态 | `releaseStatus` | 仅 PUBLISHED 才进入本区，显示“成绩已发布” |

> 概览不使用 `reviewStatus` 做发布判定（后端真实返回 `COMPLETED`）。

## 4. 七题型逐题展示

公共结构：题号、题型标签、人工阅卷标记（如为人工题）、题干、题目得分 `earnedScore / totalScore`、对错标签（`answerStatus`：CORRECT/WRONG/UNANSWERED）、题目解析（后端提供时）。

| 题型 | 页面展示行为 | 真实 UI/HTTP 夹具核对值 |
|---|---|---|
| `SINGLE` 单选题 | 列出选项 key/text，标记“我的选择”与“标准答案”；展示“我的答案”和“标准答案”格式化文本（选项文本匹配）、得分、对错、解析 | 4 选项，我的选择 A，标准答案 A，10/10，正确，解析可见 |
| `MULTIPLE` 多选题 | 列出选项并分别标记被选/标准答案；答案按 `,`/空白拆分为多选 token 并匹配选项文本；集合判定由后端完成，前端仅展示 | 4 选项，我的选择 A,C，标准答案 A,C，10/10，正确 |
| `JUDGE` 判断题 | 列出“正确/错误”选项，标记我的选择/标准答案；将 T/TRUE/1/正确 归一为“正确”，F/FALSE/0/错误 归一为“错误” | 我的答案 正确，标准答案 正确，10/10，正确 |
| `FILL` 填空题 | 按 `blankResults[]` 逐空展示“第 N 空”、学生填写值（空字符串显示“未作答”，纯空白显示“（空白字符）”）、该空对错、可接受答案 `acceptedAnswers`（`/` 分隔）；不使用整题拼接答案替代逐空对应 | 2 空：第 1 空 Tomcat 正确，第 2 空 8081 错误；标准答案 Spring Boot 与 8080；0/10 |
| `SHORT` 简答题 | 展示 `answerText` 主观答案（`white-space: pre-wrap` 保留换行缩进）、人工得分、`GRADED_MANUAL` 状态、评语、评分时间、参考答案/解析（后端返回时作为题目答案/解析展示） | 得分 12.5/15，教师评语“要点完整，表述清晰（A2-4 验收）”，状态错误，解析/参考含后端返回内容 |
| `MEDIA` 多媒体题 | 展示文字说明（`answerText`，空显示“未作答”）、已绑定附件列表（`attachments[]`：`kind` 图片/视频/音频/文档、`originalName`、`contentType`、`sizeBytes` 格式化）、人工得分与评语；附件经鉴权下载，见第 5 节 | 1 个图片附件 `f_6c95f74660f04b868ad7e112cd0c6ee4`、`a2-4-media-状态D.png`、image/png、31 B；人工 15/15；评语“附件已核验，说明完整（A2-4 验收）” |
| `CODE` 编程题 | 仅展示代码文本 `answerText`（等宽字体、`white-space: pre-wrap` 保留换行与 4 空格缩进）、语言标签（`answerJson.language` 归一为 Python 等）、人工得分与评语；页面有明确“仅展示文本，不运行、不执行、不编译”说明；不调用任何代码执行/编译能力 | Python，`def add(a, b):\n    return a + b` 换行与 4 空格缩进保留，人工 18/20，评语“实现正确，缩进规范（A2-4 验收）”，状态错误 |

> 人工题展示字段：`gradingMode`/题型判定为人工题时展示 `.manual-box`：得分、评分状态（教师已评分/教师待评分）、评分时间、教师评语（仅非空时渲染，不伪造）；`analysis` 仅在非空时展示。

## 5. MEDIA 附件安全与下载交互

- 前端新增 `api.downloadFile(fileKey)`（`utils/api.js`）：
  - 校验 `fileKey` 非空并使用 `encodeURIComponent` 编码，请求 `GET /api/files/{fileKey}`；
  - 使用 `wx.downloadFile` 并在 `header.Authorization = 'Bearer ' + token` 注入 JWT，**不拼接 URL query token、不使用公共文件 URL、不展示物理存储路径**；
  - HTTP 200 resolve `tempFilePath`；401 清会话并 `auth.handleUnauthorized()`；403 → “附件下载失败：无权访问该附件”；404 → “附件不存在或无权访问”；其他非 2xx/网络失败/超时 → 明确中文错误提示。
- 页面行为：
  - 附件卡片仅展示后端 review 返回的本场本人已绑定附件白名单元数据，不展示 `storedPath`/上传者；
  - 初始按钮“下载查看”；点击后进入 `downloading`（按钮 disabled/loading，防重复点击），成功后 `downloaded=true`、保存本地临时路径、按钮变“已下载”（图片）或“打开附件”（其他），显示状态文案；
  - 图片：内联 `<image src="{{localPath}}">` + 点击 `wx.previewImage` 放大；视频 `wx.previewMedia`；文档 `wx.openDocument`；音频 `wx.createInnerAudioContext`（页面 `onUnload` 销毁）；未支持类型给出降级提示；
  - 下载失败：卡片内展示明确 `errorText` 并 `wx.showToast`，按钮恢复“重新下载”可重试，不影响其他附件。

## 6. 错误处理与返回

| 状态 | 展示 | 操作 |
|---|---|---|
| 401 | `request.js` 清会话并 `reLaunch` 登录页 | 页面停止旧数据展示 |
| 403 | “无权查看该考试答题详情” | 重新加载 / 返回成绩中心 |
| 404 | “考试记录不存在或无权访问” | 重新加载 / 返回成绩中心 |
| 409 | 整页阻断“成绩尚未开放”，`review=null` | 返回成绩中心 / 查看当前进度 |
| 网络/5xx | 加载失败错误态 + 重试 | 重新加载 / 返回成绩中心 |
| 空题目 | “暂无可展示的题目” | 返回按钮仍可用 |

返回按钮统一通过 `nav.switchTab` / `nav.navigateTo` 防重；返回成绩中心回学习中心 Tab，返回大厅回考试大厅 Tab。

## 7. 验证证据

| 验证 | 结果 | 证据 |
|---|---|---|
| 前端自动化 `verify-v11-a2-4.js` review 相关用例 | 18/18 PASS（视图模型 7 项：七题型视图模型与字段白名单、客观/填空/主观/MEDIA/CODE 展示、缺失不伪造；页面逻辑 11 项：七题型加载与 onShow 刷新、409 清空旧数据阻断、后端异常未发布二次阻断、尚未交卷 409、404/403/网络重试、401、附件鉴权下载/连点防重/失败重试/下载封装、返回按钮防重与路径） | `automated-results.json` |
| 真实 HTTP | B/G/C/READY 的 review 均为 409 且响应无题目/答案/评语/评分规则；D 发布后返回七题型、75.5/90、逐题得分评语与附件元数据，原始响应不含 storedPath/gradedBy/rubric/referenceAnswer/password/token；附件本人带 JWT 下载字节一致、其他学生/教师 404、学生访问教师阅卷接口 403 | `http-a2-4.json` checks 28/31/34/37/41–47/53–59 |
| 真实 UI 主流程 | 七题型逐题断言、MEDIA 真实下载并 base64 字节校验一致、CODE 换行/4 空格缩进/不执行声明、409 整页阻断无任何题目渲染 | `ui/ui-a2-4.json` checks 18–32 |
| 四档尺寸 | review 顶部、MEDIA、CODE 截图与边界检查 PASS | `ui/ui-size-*.json`、`ui/*/09-review-top.png`、`10-review-media.png`、`11-review-code.png` |