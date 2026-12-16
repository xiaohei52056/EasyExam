# 考易通 EasyExam V1.1 A2-3 阶段验收报告

- 阶段：V1.1 / A2-3「七题型学生答题体验」
- 分支：`feature/v1.1-a2-student-exam`
- 开工基线：`98c20221933c8e2b86fdb8352b58b2fc08f5bbce`（A2-2 PASS）
- 完成日期：2026-12-16
- 最终结论：**A2-3 PASS**
- 停止要求：本阶段完成后立即停止，不进入 A2-PRE-2/A2-4，不提前开发教师人工阅卷/成绩发布。

---

## 1. 验收范围与完成情况

| 验收项 | 状态 | 摘要 |
|---|---|---|
| 执行前审计 | PASS | `A2_3_PRE_IMPLEMENTATION_AUDIT.md`：基线、现有答题页、DTO、七题型协议、FILL 判分、MEDIA 安全、CODE 语言、真实异常语义、测试矩阵 |
| 七题型渲染与答题页升级 | PASS | 保留 `pages/answer/answer` 与 `recordId` 兼容；SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE 独立渲染分支与输入事件；人工/自动提示、分值、配置异常受控 |
| FILL 多空作答 | PASS | 动态空格、原样字符串、部分/全部状态、切题保留、全空清除；不实现前端判分；真实 HTTP 验证 ALL_OR_NOTHING/PER_BLANK/NFKC/ignoreCase/TRIM 结果 20 分/5 分 |
| SHORT 简答题 | PASS | 多行文本、字数/上下限提示、空答清除、待人工状态、不显示虚假对错/分数 |
| MEDIA 多媒体题 | PASS | 图片/视频 `chooseMedia` 与音频/文档 `chooseMessageFile` 拆分；真实 `wx.uploadFile` 上传、状态/重试/移除/替换/恢复；绑定协议与 A2-PRE-1 安全一致 |
| CODE 编程题 | PASS | 仅允许配置语言；多行缩进/换行/特殊字符保存与恢复；清空/模板；明确不执行、不编译、待人工评分 |
| 答题卡 | PASS | 五态（未作答/已作答/保存中/保存失败/当前题）颜色+符号双编码；MEDIA 仅在保存绑定后计已作答；点击跳题与保留输入 |
| 自动保存与恢复 | PASS | 450ms 防抖、单请求串行、版本号防旧响应覆盖、自动重试 2 次、失败保留与手动重试、离开 flush；只从后端 DTO 恢复七题型与附件 |
| 交卷处理 | PASS | 交卷前已答/未答/未保存/MEDIA 上传提醒；等待上传与 `flushAll`；连点锁；超时自动交卷；网络不确定先查真实 result；409 跳既有结果页 |
| 成绩隔离展示 | PASS | `result`/`history` 对未发布人工题显示待阅卷/待发布，不显示 0 分/空分/答题详情；已发布记录保持原分数 |
| 自动化与官方编译 | PASS | 静态全量检查 PASS；页面自动化 **36/36**；官方 `wcc` 17/17、`wcsc` 18/18 |
| 后端回归 | PASS | `mvn test` **200 tests / 0 failures / 0 errors / BUILD SUCCESS**；后端、数据库、API 零修改 |
| 真实 HTTP 联调 | PASS | **59/59 checks PASS**；真实后端 + MySQL；覆盖七题型保存/恢复/交卷/成绩隔离、附件上传/安全/替换/越权、FILL 判分、权限与 409 |
| 微信开发者工具真实 UI | PASS | 390×844 全流程 27 checks / 交卷 5 checks PASS；四档尺寸 375×667、390×844、430×932、768×1024 各 14 截图、layoutIssues 0；共 77 张真实截图 |
| 禁止事项检查 | PASS | 未开发教师人工阅卷/成绩发布；未执行学生代码；未改数据库/后端 API/依赖；未改 A2-PRE-1 安全机制；未改 A2-1/A2-2 页面与证据；未合并/重置分支 |
| 文档与证据 | PASS | `docs/v1.1/a2-3/` 10 份文档；`docs/evidence/v11-a2-3/` 自动化、编译、HTTP、Maven、UI 截图/JSON/数据库核对 |
| Git 记录 | PASS | 分支保持 `feature/v1.1-a2-student-exam`；按逻辑拆分 4 个代码/测试提交 + 文档/证据提交；最终工作区 clean（最终 HEAD 见交付回复） |

**明确未做 / 未扩大范围**：未实现教师人工阅卷中心、成绩发布页面与接口；未修改数据库结构、后端 Java/POM/配置/既有 API；未执行学生代码/接入在线编译器；未改 A1-2/A2-PRE-1 文件安全机制；未改 A2-1/A2-2 页面；未进入 A2-4。

---

## 2. 核心验收数据

| 验证 | 结果 | 证据 |
|---|---|---|
| `node scripts/check-miniprogram.js` | PASS：JS 28 / JSON 21 / WXML 17 / WXSS 18；15 页 | `docs/evidence/v11-a2-3/check-miniprogram.log` |
| `node scripts/verify-v11-a2-3.js` | **PASS 36/36** | `docs/evidence/v11-a2-3/automated-results.json` |
| `node scripts/verify-v11-a2-3-compiler.js` | **PASS**：wcc 17/17，wcsc 18/18 | `docs/evidence/v11-a2-3/official-compiler-check.json` |
| `mvn -B test` | **PASS**：Tests run 200，Failures 0，Errors 0，Skipped 0；22.766s | `docs/evidence/v11-a2-3/mvn-test.log` |
| `node scripts/verify-v11-a2-3-http.js` | **PASS 59/59**；suffix 475144 种子题目 105–112 / 试卷 69–70 / 考试 165–169 | `docs/evidence/v11-a2-3/http-a2-3.json`、`a2-3-seed.sql` |
| UI 390×844 全流程 | **PASS**：27/27 checks，17 张截图；recordId=681 | `docs/evidence/v11-a2-3/ui/ui-flow-390x844.json` |
| UI 390×844 交卷待阅卷 | **PASS**：5/5 checks，4 张截图；record 681 `PENDING_MANUAL/NOT_READY`，`totalScore=null` | `docs/evidence/v11-a2-3/ui/ui-submit-390x844.json` |
| UI 四档尺寸 | **PASS**：375×667 / 390×844 / 430×932 / 768×1024 各 4/4 checks、14 张截图、layoutIssues 0 | `docs/evidence/v11-a2-3/ui/ui-size-*.json` 与各档目录 |
| UI 数据库核对 | **PASS**：677/680/681 状态与发布隔离一致 | `docs/evidence/v11-a2-3/ui/ui-records-db.txt` |

---

## 3. 微信开发者工具验收摘要

- 环境：Windows 真实微信开发者工具 2.02.2609250，基础库 3.18.2，`miniprogram-automator` ws 9420，真实后端 8080，账号 `student01`。
- **390×844（iPhone 12/13 (Pro)）**：
  - 详情“可参加” → 确认页 7 题 90 分 → 真实 start 进入七题型；
  - SINGLE B、MULTIPLE A/C、JUDGE 正确、FILL 两空（部分/全部）、SHORT 多行、MEDIA 文字+图片/文档附件真实上传绑定、CODE Python + 多行缩进/特殊字符代码文本保存；
  - 答题卡 7 题全已作答、点击第 4 题跳转并保留输入；
  - `reLaunch` 离开后重进 `pages/answer/answer?recordId=681`，后端恢复七题型答案、MEDIA 附件与答题卡状态；
  - 交卷后结果页显示待阅卷/待发布、无分数、无答题详情入口；历史页无虚假 0 分；重进答题页被 409 引导回结果页。
- **四档尺寸**：真实设备模型与逻辑宽高逐档核对通过；各档 14 张截图、布局边界审计 0 问题；人工复核关键截图，视觉延续 A2-1/A2-2 品牌蓝卡片风格，无横向溢出/重叠。
- **真实性限制**：MEDIA 原生选择弹窗通过 mock 注入写入模拟器 `http://usr` 的真实测试文件路径，页面选择按钮/后续预校验/上传/绑定为真实执行；未在真机点选原生选择器，不宣称真机选择器 PASS。详见 `A2_3_UI_ACCEPTANCE_REPORT.md`。

---

## 4. 实施中发现并记录的真实后端语义（未改后端）

1. 不存在/未发布/关闭考试 `start` 返回 **409**「考试未发布或已关闭」，不是 404。
2. `StudentAnswerSaveResult` 真实字段为 `recordId, answeredCount, unansweredCount, answers[], serverTime`（无 `savedCount/status`）。
3. CODE/SHORT/MEDIA `answerText` 经后端 `stripEdges` 去首尾 Unicode 空白，内部换行/缩进/特殊字符保留。
4. FILL `PER_BLANK` 部分得分时 `totalScore` 可大于 0，但题级 `correctCount` 仅全对计 correct。
5. 考试列表 `size` 最大 50；真实 HTTP 脚本改用详情接口定位测试考试，不影响 A2-2 大厅分页。

以上属于对真实后端行为的适配与测试断言修正；未发现需要修改后端或数据库的缺陷，未扩大范围。

---

## 5. 交付物清单

### 5.1 文档（`docs/v1.1/a2-3/`，共 10 份）

1. `A2_3_PRE_IMPLEMENTATION_AUDIT.md`（实施前审计）
2. `A2_3_IMPLEMENTATION_REPORT.md`（实现报告）
3. `A2_3_QUESTION_RENDERING_SPEC.md`（七题型题目渲染规格）
4. `A2_3_ANSWER_PROTOCOL_REPORT.md`（答案协议报告）
5. `A2_3_MEDIA_UPLOAD_REPORT.md`（多媒体附件上传报告）
6. `A2_3_AUTOSAVE_AND_RECOVERY_REPORT.md`（自动保存与恢复报告）
7. `A2_3_SUBMISSION_AND_RELEASE_REPORT.md`（交卷与成绩展示报告）
8. `A2_3_TEST_REPORT.md`（测试报告）
9. `A2_3_UI_ACCEPTANCE_REPORT.md`（真实 UI 验收报告）
10. `A2_3_ACCEPTANCE.md`（本文件）

### 5.2 证据（`docs/evidence/v11-a2-3/`）

- 根目录：`automated-results.json`、`official-compiler-check.json`、`http-a2-3.json`、`a2-3-seed.sql`、`mvn-test.log`、`check-miniprogram.log`。
- `fixtures/`：`ui-image.png`、`ui-video.mp4`、`ui-doc.txt`。
- `ui/`：
  - 390×844 主流程 17 张（`01-detail-available.png`～`17-answer-card-restored.png`）+ `ui-flow-390x844.json`；
  - 390×844 交卷 4 张（`18-answer-submit-zone.png`～`21-history-pending.png`）+ `ui-submit-390x844.json`；
  - 四档尺寸目录 `375x667/`、`390x844/`、`430x932/`、`768x1024/` 各 14 张 + `ui-size-*.json`；
  - `ui-records-db.txt`（record 677/680/681 数据库核对）。
- 本地 `logs/` 保留 UI 采集脚本与开发调试记录（未纳入 Git；证据以 `docs/evidence/v11-a2-3/` 为准）。

### 5.3 代码与测试

- 新增：`easyexam-miniprogram/utils/answer-model.js`、`utils/answer-media.js`、`utils/answer-saver.js`。
- 修改：`easyexam-miniprogram/utils/api.js`、`pages/answer/*`、`pages/result/*`、`pages/history/*`。
- 测试脚本：`scripts/verify-v11-a2-3.js`、`scripts/verify-v11-a2-3-compiler.js`、`scripts/verify-v11-a2-3-http.js`。
- 未修改：`easyexam-server/`、`database/`、`easyexam-web/`、`app.json`、A2-1/A2-2 页面与证据。

---

## 6. Git 记录

- 分支：`feature/v1.1-a2-student-exam`（未合并、未重置历史；A2-1/A2-2 验收提交保持）。
- 开工基线：`98c20221933c8e2b86fdb8352b58b2fc08f5bbce`。
- 提交列表：

| 提交 | 说明 |
|---|---|
| `62b2467` | feat: add seven type answer model and upload api |
| `e975395` | feat: support seven type answering with autosave and attachments |
| `647f29b` | fix: guard unpublished manual results in student views |
| `de09135` | test: add v1.1 a2-3 student answer coverage |
| 文档/证据提交 | docs: complete v1.1 a2-3 acceptance（本文件、其余 9 份文档与 `docs/evidence/v11-a2-3/`；最终 HEAD 见交付回复） |

提交后 `git status --short --branch` 仅显示分支行（工作区 clean）；最终 HEAD 与完整提交列表以交付回复和 `git log` 为准。

---

## 7. 已知限制（如实记录）

1. 模拟器原生文件选择弹窗无法由自动化点选，使用 `mockWxMethod` 注入 `http://usr` 本地测试文件路径；页面按钮、真实 `wx.uploadFile` 与后端绑定链路真实执行；未验证真机原生选择器。
2. 未在真机验证软键盘弹起遮挡；四档模拟器布局与输入区边界审计通过。
3. MEDIA 超 `maxCount` 的真实 HTTP 绑定拒绝未单独发起（前端自动化覆盖超数量提示/拒绝；后端配额由 A2-PRE-1 测试覆盖）。
4. 真实 UI 未制造真实 5xx/断网/倒计时归零；由页面自动化与既有 A2-2/后端测试覆盖。
5. 开发库保留多批 A2-3 测试数据（HTTP 165–169、UI 170–174 等），未物理删除；均为可识别测试标题，不覆盖用户数据与既有证据。
6. 微信开发者工具真实 UI 截图尺寸受工具显示比例影响（逻辑尺寸已由 runtime 精确校验）。

---

## 8. 最终判定

**A2-3 PASS。**

理由：七题型学生答题、自动保存、离开恢复、答题卡、MEDIA 附件上传/重试/替换/恢复、CODE 文本提交、交卷与人工题待阅卷展示均已落地并通过自动化 36/36、官方 wcc/wcsc 全量编译、`mvn test` 200 项、真实 HTTP 59/59、真实微信开发者工具 390×844 全流程/交卷与四档视觉验收；文档与证据齐全，Git 逻辑提交完成且工作区 clean。未修改后端/数据库/API/安全机制，未进入下一阶段。本阶段到此停止，等待负责人验收。