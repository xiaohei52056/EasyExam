# 考易通 EasyExam V1.1 A2-3 实现报告

- 阶段：V1.1 / A2-3「七题型学生答题体验」
- 分支：`feature/v1.1-a2-student-exam`
- 开工基线：`98c20221933c8e2b86fdb8352b58b2fc08f5bbce`（A2-2 PASS）
- 完成日期：2026-12-16
- 后端/数据库/API 变更：无
- 结论：七题型学生答题、自动保存、离开恢复、附件上传、交卷与待阅卷展示已在现有 `pages/answer/answer` 内实现，并通过自动化、官方编译、`mvn test`、真实 HTTP 与真实微信开发者工具验收（A2-3 PASS）。

---

## 1. 范围执行结果

| 任务书要求 | 实现结果 |
|---|---|
| 保留 `pages/answer/answer`，不另建考试系统 | 完成；路由参数仍为 `recordId`（兼容附带 `examId`），未修改 `app.json` 页面路由 |
| 保留 SINGLE/MULTIPLE/JUDGE 原逻辑 | 保留选项单选/多选/判断与 `answer` 载荷；回归自动化 36/36 中已有专项用例 |
| 支持 FILL 多空输入 | 按 `answerConfig.blanks` 动态渲染空格；每空独立输入、原样保留字符串与空白、部分/全部状态、整卷切题不丢失 |
| 支持 SHORT 多行文本 | 多行输入、长度与最低/最高字数提示、清空后清除作答、人工阅卷标识 |
| 支持 MEDIA 文字与附件 | `chooseMedia`（图片/视频）与 `chooseMessageFile`（音频/文档）分开接入；`wx.uploadFile` 上传、状态展示/重试/移除/替换、恢复绑定元数据 |
| 支持 CODE 编程题文本提交 | 仅展示配置语言（JAVA/PYTHON/C/CPP/JAVASCRIPT）；多行编辑保留换行/缩进；语言与代码全文保存/恢复；不编译、不执行、不测试学生代码 |
| 升级答题卡 | 五态：未作答 ○、已作答 ✓、保存中 …、保存失败 !、当前题外圈/“当前”角标；点击跳题 |
| 自动保存与恢复 | 防抖 450ms、串行在途、版本号防止旧响应覆盖新草稿、有限自动重试、手动重试、交卷前 `flushAll`；恢复只调用 `GET /api/student/exam-records/{recordId}` |
| 交卷处理 | 交卷前汇总已答/未答/未保存/MEDIA 上传中或失败；等待上传、保存后提交；连点锁；超时自动交卷；网络不确定先查 `result`；409 进入既有结果页 |
| 成绩隔离 | `result`/`history` 对 `releaseStatus !== PUBLISHED || totalScore == null` 显示“待阅卷/待发布”，不展示 0 分或答题详情入口 |
| 禁止事项 | 未开发教师人工阅卷/发布页面；未执行学生代码；未改数据库；未新增后端 API；未修改 A1-2/A2-PRE-1 文件安全机制；未改 A2-1/A2-2 页面与证据；未进入 A2-4 |

---

## 2. 代码变更清单

### 2.1 新增小程序模块

| 文件 | 职责 |
|---|---|
| `easyexam-miniprogram/utils/answer-model.js` | 七题型元数据、DTO 恢复装饰、FILL 空格模型、CODE 语言列表、MEDIA 附件模型、本地预校验与严格保存载荷构造、答题卡状态派生、交卷本地提示判定。不依赖 `wx`/`Page`，可单测。前端不计算分数/对错 |
| `easyexam-miniprogram/utils/answer-media.js` | 客户端附件预校验（扩展名→类别→题目允许类别→大小上限）、选择器能力（图片/视频 vs 音频/文档）、附件状态与文案、文件名/字节格式、active/pending/failed/slot 派生。仅预校验，不替代后端安全校验 |
| `easyexam-miniprogram/utils/answer-saver.js` | 自动保存队列：450ms 防抖、同一时刻单请求、每题版本号、相同载荷去重、网络/超时/5xx 最多自动重试 2 次（间隔 1200ms × 次数）、4xx 不自动重试、`blocked` 不发送、手动重试、`flushAll(8)` |

### 2.2 修改文件

| 文件 | 变更 |
|---|---|
| `easyexam-miniprogram/utils/api.js` | 引入 `auth`；新增 `uploadFile(filePath, kind)`：真实 `wx.uploadFile` → `POST /api/files?kind=KIND`，multipart 字段 `file`，Bearer 头，30s 超时，解析 JSON、统一错误对象、401 触发 `auth.handleUnauthorized()`；新增 `deleteFile(fileKey)`：统一 `request` → `DELETE /api/files/{fileKey}`。不打印 Token |
| `easyexam-miniprogram/pages/answer/answer.js` | 重写为七题型编排：加载恢复、输入事件、FILL 空格、SHORT、MEDIA 选择/上传/重试/移除、CODE 语言/模板/清空、保存队列状态与手动重试/重试全部、切题 flush、答题卡、倒计时/自动交卷、交卷确认/等待上传/等待保存/幂等结果核对/409/401/网络异常、配置异常禁用 |
| `easyexam-miniprogram/pages/answer/answer.wxml` | 七题型渲染分支；人工/自动提示与分值；五态答题卡与图例；附件卡片和选择/重试/移除按钮；错误/加载/锁定态 |
| `easyexam-miniprogram/pages/answer/answer.wxss` | 品牌蓝视觉与卡片、七题型输入区、代码等宽编辑区、附件卡片、五态答题卡、底部操作与四档宽度响应式 |
| `easyexam-miniprogram/pages/result/result.js/.wxml/.wxss` | 依据 `releaseStatus === 'PUBLISHED' && totalScore != null` 计算 `scorePublished`；未发布展示待阅卷/待发布说明，隐藏分数、对错统计与答题详情入口；已发布保持原展示 |
| `easyexam-miniprogram/pages/history/history.js/.wxml/.wxss` | 未发布记录显示“待阅卷/待发布”与说明，不显示 null 分数/空分；已发布记录保持原分数展示 |

### 2.3 未修改（范围冻结）

- 后端 `easyexam-server/`、POM、配置、Controller/Service/DTO、单元测试：**零修改**。
- 数据库 schema / 迁移 / Seed：**零修改**。
- A2-1 五 Tab 与 A2-2 大厅/分类/详情/确认页面、`app.json`：**零修改**。
- A2-PRE-1 文件安全/附件绑定/判分逻辑：**零修改**。

---

## 3. 答题页内部结构

```
onLoad(recordId)
  └─ GET /api/student/exam-records/{recordId}
       └─ normalizeQuestion() × N（恢复七题型答案、附件、配置、已保存状态）
            └─ setupSaver() / startTimer()
用户输入
  └─ 更新页面模型 → buildSaveDraft() → saver.setDraft()
       └─ 450ms 防抖 → 单请求 PUT /answers → 按版本回写 savedAnswered/saveState
MEDIA 选择
  └─ chooseMedia / chooseMessageFile → 客户端预校验 → wx.uploadFile → TEMP fileKey
       └─ 保存答案时提交 attachmentKeys → 后端绑定 BOUND → 回显“已作答”
交卷
  └─ 汇总确认 → 等待上传 → saver.flushAll() → POST /submit
       └─ 成功/409 → redirectTo result；网络不确定 → GET /result 核对真实状态
```

### 3.1 恢复语义

- 重新进入页面时只信任 `GET /api/student/exam-records/{recordId}` 返回值，不读取本地缓存草稿、不把本地状态当服务端持久化。
- 恢复内容：SINGLE/MULTIPLE/JUDGE `selectedAnswer`；FILL `answerJson.blanks` 按 `no` 回显；SHORT `answerText`；MEDIA `answerText` + `attachments[]`（`fileKey/kind/originalName/contentType/sizeBytes`）；CODE `answerText` + `answerJson.language` 与配置白名单；`answeredCount`、`remainingSeconds`。
- 恢复时若 CODE 历史语言不在当前配置白名单内，不伪造选项，置空并标记 `codeLanguageInvalid`。
- `answerConfig=null` 的 FILL/SHORT/MEDIA/CODE 标记 `configError`，禁用编辑并提示“题目配置异常，请联系教师”，不发保存请求。

### 3.2 配置异常与旧题型兼容

- 旧 V1.0 三题型 `answerConfig=null` 不视为配置异常，继续按原协议作答。
- 未增加任何前端判分函数；自动判分沿用后端交卷时计算；人工题只展示“人工阅卷 · 交卷后待教师评分”。

---

## 4. 实施过程中发现并校正的真实后端语义

审计阶段基于阅读代码预判的少量细节在真实 HTTP/联调后按实际后端行为修正（仅修正前端与测试预期，未修改后端）：

1. **不存在/未发布考试 `start`**：真实返回 **409**「考试未发布或已关闭」，不是 404；前端仍对 404 显示“考试不存在或不可见”，对 409 显示状态冲突。
2. **保存答案响应**：`StudentAnswerSaveResult` 真实字段为 `recordId, answeredCount, unansweredCount, answers[], serverTime`，没有 `savedCount`/`status`；队列从 `answers[]` 按 `questionId` 回写单题状态。
3. **文本首尾空白**：后端对 CODE/SHORT/MEDIA 的 `answerText` 做 `stripEdges`，首尾 Unicode 空白会被裁剪，内部换行/缩进/特殊字符保留；前端保留编辑原文用于展示与后续保存，以保存响应为准更新“已作答”。
4. **FILL 部分得分题计数**：`PER_BLANK` 部分得分场景 `totalScore` 可大于 0，但 `correctCount/wrongCount` 仅按题目整题是否全对统计（全对计 correct，否则计 wrong）；前端不据此自行计分。
5. **考试列表接口上限**：`GET /api/student/exams` 的 `size` 最大 50；HTTP 验证改为通过详情接口检查测试考试，不影响 A2-2 大厅分页逻辑。

> `A2_3_PRE_IMPLEMENTATION_AUDIT.md` 保持审计时原貌；以上差异以本报告、`A2_3_ANSWER_PROTOCOL_REPORT.md` 和 `A2_3_TEST_REPORT.md` 为准。

---

## 5. 证据索引

| 内容 | 路径 |
|---|---|
| 静态检查日志 | `docs/evidence/v11-a2-3/check-miniprogram.log` |
| 页面/模型自动化 36/36 | `docs/evidence/v11-a2-3/automated-results.json` |
| 官方 wcc/wcsc 编译 | `docs/evidence/v11-a2-3/official-compiler-check.json` |
| 真实 HTTP 59/59 | `docs/evidence/v11-a2-3/http-a2-3.json`、`a2-3-seed.sql` |
| 后端回归 200 tests | `docs/evidence/v11-a2-3/mvn-test.log` |
| UI 主流程 27 checks / 17 截图 | `docs/evidence/v11-a2-3/ui/ui-flow-390x844.json` |
| UI 交卷待阅卷 5 checks / 4 截图 | `docs/evidence/v11-a2-3/ui/ui-submit-390x844.json` |
| 四档尺寸 4×14 截图 | `docs/evidence/v11-a2-3/ui/ui-size-{375x667,390x844,430x932,768x1024}.json` 与同名目录 |
| UI 记录数据库核对 | `docs/evidence/v11-a2-3/ui/ui-records-db.txt` |

---

## 6. 已知限制

1. 微信开发者工具模拟器中的原生文件选择弹窗无法由 `miniprogram-automator` 真实点选；UI 验收通过 `mockWxMethod('chooseMedia'/'chooseMessageFile')` 注入写入模拟器 `wx.env.USER_DATA_PATH`（`http://usr`）的真实测试文件，页面按钮、真实 `wx.uploadFile`、真实后端上传与绑定链路均实际执行。**未声称真机原生选择器 PASS**。
2. MEDIA 单题附件超过 `maxCount` 的 HTTP 拒绝未在真实 HTTP 脚本中单独发起（前端预校验与页面自动化已覆盖；后端配额由 A2-PRE-1 后端测试及本阶段真实 HTTP 上传/绑定/越权测试覆盖）。
3. 未接入在线编译器、代码执行或系统命令；CODE 仅保存代码文本。
4. 未实现教师人工阅卷与成绩发布；含人工题记录在成绩发布前只展示待阅卷/待发布。