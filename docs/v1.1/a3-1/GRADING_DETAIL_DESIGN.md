# EasyExam V1.1 / A3-1 逐题阅卷页面设计

- 路由：`/grading/records/:recordId?examId=...`（路由名 `grading-detail`，标题“逐题阅卷”）
- 组件：`easyexam-web/src/views/GradingDetailView.vue`
- 子组件：`easyexam-web/src/components/grading/MediaAttachmentPanel.vue`
- 领域逻辑：`easyexam-web/src/domain/grading.js`
- 数据来源：`GET /api/exams/{examId}/records/{recordId}`（详情）、`PUT /api/exams/{examId}/records/{recordId}/answers/{questionId}/grade`（评分）、`GET /api/grading/attachments/{fileKey}`（教师授权附件）

## 1. 加载与上下文校验

- `recordId` 从路由参数、`examId` 从 query 解析，必须均为正整数；缺失时显示错误并提示“请从学生答卷列表进入逐题阅卷页”，不发接口
- 进入/路由变化时调用 `getExamRecord(examId, recordId)`；成功后默认选中第 1 题，路由刷新时尽量保留原选中题
- 详情加载失败展示后端可读错误、重试与返回答卷列表按钮；不回退本地假数据
- 顶部操作：刷新、返回答卷列表；仅服务端判定 READY 时显示“前往发布中心”

## 2. 顶部摘要区

- 学生姓名、账号、提交时间
- 状态标签：阅卷状态（`gradingStatus`）、发布状态（`releaseStatus`）、记录状态（`status`）
- 服务端确认 `COMPLETED + READY` 时显示“后端已确认 READY · 待发布”
- `releaseStatus=PUBLISHED` 时显示“成绩已发布”
- 四格分数条：
  - **自动评分部分**：`status=IN_PROGRESS` 显示 `—`，否则 `formatScore(objectiveScore)`
  - **人工评分部分**：`displayDetailManualScore`——全部人工题都未评分时显示 `—`，已评至少 1 题显示 `subjectiveScore`，无人工题显示 `—`
  - **总分 / 试卷满分**：`displayDetailTotalScore`——有人工题且 `gradingStatus != COMPLETED` 时显示 `—` 与“未完成阅卷，暂不显示最终总分”；完成时显示后端 `totalScore / paperTotalScore`
  - **阅卷完成比例**：`manualQuestionProgress`，`total = manualQuestionCount`，`pending = pendingManualCount`，`graded = total - pending`，百分比按已评/总数四舍五入，展示 `已评 / 总` 与进度条

## 3. 布局与响应式

- 桌面三栏：左侧题目导航 232px、中间题目与学生答案自适应、右侧评分区 336px；两侧栏 `position: sticky; top: 16px`
- `≤1180px`：两栏（导航 + 题目），评分区换到整行；摘要分数条变 2 列；侧栏取消 sticky
- `≤760px`：单栏纵向排列，自动评分答案格变 1 列
- `≤480px`：摘要分数条 1 列，缩小题干内边距
- 390×844 实际浏览器验收无水平溢出；长题干、答案、代码、评语均设置 `overflow-wrap: anywhere` 或内部滚动

## 4. 题目导航（按快照原始顺序）

- 每题显示序号、题型中文标签（七题型）、评分状态、当前题标记
- 人工题（SHORT/MEDIA/CODE）：`gradingStatus=GRADED_MANUAL` 显示“已评分”蓝色，否则“待阅卷”橙色
- 自动题：有 `score` 显示“自动评分”蓝色，否则灰色
- 保存请求期间导航按钮禁用，防止并发切换导致上下文错乱；切换题目时重置保存错误/成功状态并从当前题同步评分表单

## 5. 七题型内容展示

| 题型 | 中间区展示 | 评分区 |
|---|---|---|
| SINGLE / MULTIPLE / JUDGE | 题干、选项、学生答案（多选用顿号连接、判断 T/F 中文映射）、正确答案、自动评分、判定、解析 | 只读提示“自动阅卷题型，不支持人工修改”+ 答案与得分摘要，不提供输入/保存 |
| FILL | 同上，并额外展示 `answerJson.blanks` 逐空作答 | 只读，同自动题型 |
| SHORT | 题干、分值、rubric、参考答案（仅教师可见）、学生原始答案 | 可评分/评语 |
| MEDIA | 题干、作答说明（`answerConfig.instruction`）、rubric、参考答案、学生文字说明、`MediaAttachmentPanel` 授权附件 | 可评分/评语 |
| CODE | 题干、学生选择语言（`answerJson.language` 中文映射+代码）、题目允许语言（`answerConfig.languages`）、rubric、参考答案、`ioExamples` 输入/输出/说明示例、学生提交代码 | 可评分/评语 |

说明：

- 自动题正确答案来自教师详情 DTO（仅教师端可见），学生端接口不包含标准答案
- CODE 原文只使用 `<pre><code>{{ selectedCodeText }}</code></pre>` 文本插值，**不使用 `v-html`、不执行学生代码**；带“复制代码”按钮，优先 `navigator.clipboard.writeText`，不可用时回退隐藏 textarea + `execCommand('copy')`，成功后显示“代码已复制”
- 页面仅展示当前评语、评分时间；后端无历史评语查询接口（GAP-06），不伪造历史

## 6. MEDIA 授权附件面板

`MediaAttachmentPanel.vue`：

- 输入为详情里的 `attachments` 元数据（`fileKey`、`originalName`、`contentType`、`sizeBytes`、`kind`）
- 类型识别：优先 `kind`（IMAGE/AUDIO/VIDEO/DOC），缺失时按 `contentType` 推断，未知归 DOC
- 每个附件通过 `getGradingAttachment(fileKey)` 携带教师 Bearer Token 获取 Blob，`URL.createObjectURL` 生成临时地址；不拼接猜测 URL、不使用学生 Token、不直接访问文件存储
- 按类型渲染：
  - IMAGE：`<img>` 预览 + “下载图片”
  - AUDIO：原生 `<audio controls>` + “下载音频”
  - VIDEO：原生 `<video controls>` + “下载视频”
  - DOC：提示安全下载 + “下载文档”
- 下载使用 `<a download>` + 经 `safeFileName` 清理的文件名（去除 `<>:"/\|?*` 与控制字符）
- 状态：无附件显示“学生未上传附件”；加载中显示 spinner；失败显示明确错误 Alert（不伪装不存在）与“重新加载”
- 请求序号 `loadSeq` 防止题目切换后旧响应覆盖；卸载或重载时 `URL.revokeObjectURL` 释放

## 7. 评分表单与交互

只对 SHORT / MEDIA / CODE 开放评分：

- 得分输入（`inputmode=decimal`，提示最多两位小数）
- 评语输入（可选，最多 1000 字，`show-word-limit`）
- 当前已保存得分/评语/最近评分时间
- “保存评分”按钮：保存中 loading + disabled，`saveGrade` 入口 `saving` 守卫防止重复提交

### 7.1 前端校验（`validateGradeInput`）

- 必填；仅接受非负数字且最多两位小数
- `0 <= score <= questionScore`（题分为 `questionScore`）
- 评语 ≤1000 字符，禁止包含 HTML/脚本标签（含 `<!--`）
- 校验失败：显示可读错误并 `ElMessage.warning`，保留用户输入，不发请求

### 7.2 保存流程

1. 已发布时直接拒绝并提示“成绩已发布，评分已锁定，不能修改”
2. 请求体仅 `{ score: Number(...), comment: trim }`
3. 成功后以服务端返回的完整 `ExamRecordDetail` 替换本地详情，重新同步表单与题目状态；`saveSuccess=true` 并提示“评分已保存（以服务端返回为准）”
4. 失败时保留输入、`saveSuccess=false`、展示错误 Alert 与 `ElMessage.error`，不显示已保存
5. READY 状态只读取服务端 `gradingStatus=COMPLETED && releaseStatus=READY`，前端不改写状态；全部人工题完成由后端返回

### 7.3 发布后锁定

- `isPublished` 为真时：页面顶部/评分区显示“成绩已发布，评分已锁定”横幅；得分、评语输入与保存按钮全部 disabled
- 后端评分接口对已发布记录返回 409，前端禁用只是交互层保护，不替代服务端校验