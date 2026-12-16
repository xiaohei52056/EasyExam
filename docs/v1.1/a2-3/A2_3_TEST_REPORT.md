# 考易通 EasyExam V1.1 A2-3 测试报告

- 测试日期：2026-12-16
- 环境：Windows 本机；Node v22.23.2；Maven 3.9.16；Java 21（`pom.xml` 锁定 Java 17 编译目标）；MySQL 8.0.39；真实 Spring Boot 后端 `http://127.0.0.1:8080`（PID 9852，存活）；真实微信开发者工具 2.02.2609250；小程序基础库 3.18.2；微信官方 `wcc.exe`/`wcsc.exe`
- 结论：静态检查、官方编译、页面自动化、后端 `mvn test`、真实 HTTP 联调与真实微信开发者工具运行全部 PASS；未修改后端与数据库。

---

## 1. 测试结果总览

| 测试 | 结果 | 关键数字 | 证据 |
|---|---|---|---|
| `node scripts/check-miniprogram.js` | **PASS** | JS 28 / JSON 21 / WXML 17 / WXSS 18；15 页 | `docs/evidence/v11-a2-3/check-miniprogram.log` |
| `node scripts/verify-v11-a2-3.js` | **PASS** | **36/36**，0 failed | `docs/evidence/v11-a2-3/automated-results.json` |
| `node scripts/verify-v11-a2-3-compiler.js` | **PASS** | `wcc` 17/17；`wcsc` 18/18；含 `pages/answer/answer.wxml` | `docs/evidence/v11-a2-3/official-compiler-check.json` |
| `mvn -B test`（easyexam-server） | **PASS** | Tests run **200**，Failures 0，Errors 0，Skipped 0；BUILD SUCCESS（22.766s，19:28:41 +08:00） | `docs/evidence/v11-a2-3/mvn-test.log` |
| `node scripts/verify-v11-a2-3-http.js` | **PASS** | **59/59**，0 failed；真实后端/MySQL | `docs/evidence/v11-a2-3/http-a2-3.json`、`a2-3-seed.sql` |
| 真实 DevTools 390×844 全流程 | **PASS** | 27 checks / 17 张真实截图 | `docs/evidence/v11-a2-3/ui/ui-flow-390x844.json` |
| 真实 DevTools 390×844 交卷待阅卷 | **PASS** | 5 checks / 4 张真实截图 | `docs/evidence/v11-a2-3/ui/ui-submit-390x844.json` |
| 真实 DevTools 四档尺寸 | **PASS** | 4 档 ×（14 张截图 + 4 checks + 0 layoutIssues） | `docs/evidence/v11-a2-3/ui/ui-size-{375x667,390x844,430x932,768x1024}.json` |
| 运行时数据库核对 | **PASS** | 记录 677/680/681 状态与发布隔离一致 | `docs/evidence/v11-a2-3/ui/ui-records-db.txt` |

---

## 2. 静态检查与官方编译

### 2.1 `check-miniprogram.js`

- 全量扫描 15 个页面与组件/工具文件，未跳过新增页面：
  - JS 28、JSON 21、WXML 17、WXSS 18；
  - 页面清单包含 `pages/answer/answer`、新增模块被纳入扫描；
  - 无禁用 API/模板语法错误。
- 日志：`docs/evidence/v11-a2-3/check-miniprogram.log`（EXIT=0）。

### 2.2 官方编译器

- 路径：`D:\微信web开发者工具\resources\app.asar.unpacked\node_modules\wcc-exec\wcc.exe` 与同目录 `wcsc-exec\wcsc.exe`。
- `wcc`：`Wechat WXML Compiler, core version v0.5vv_20211229_syb_scopedata, cli version 20230804`，17/17 文件 exitCode 0；`pages/answer/answer.wxml` stdoutBytes=77331。
- `wcsc`：18/18 文件 exitCode 0。
- 证据：`docs/evidence/v11-a2-3/official-compiler-check.json`。

---

## 3. 页面自动化（36/36 PASS）

脚本：`scripts/verify-v11-a2-3.js`（无微信运行时依赖的模块/pages mock 测试）。全部 36 项：

1. WXML 渲染七种题型分支且绑定对应交互
2. WXML/JS 不使用前端判分或执行代码能力
3. result/history 未发布成绩展示守卫
4. MEDIA 客户端预校验：类型、扩展名、类别、大小上限
5. MEDIA 选择器能力按类别拆分：图片/视频 chooseMedia，音频/文档 chooseMessageFile
6. MEDIA 附件状态派生：slot/active/pending/failed 与文案
7. answer-model 旧三题型（V1.0）恢复与保存协议兼容
8. answer-model FILL：空格恢复、原样空格、部分填写、空答案清除
9. answer-model SHORT：恢复、字数边界、空答案与配置异常
10. answer-model MEDIA：配置/附件恢复、文字与附件绑定约束
11. answer-model CODE：语言枚举、恢复、空代码与非法语言
12. answer-model 答题卡五态映射与本地空题判断
13. answer-saver：防抖合并、串行保存、版本保护旧响应不覆盖新草稿
14. answer-saver：网络/5xx 自动重试两次后转 error，400/409 不重试
15. answer-saver：blocked 不发送、手动重试、flushAll 消耗重试并返回最终状态
16. api.uploadFile：真实 wx.uploadFile 地址、kind 查询参数、鉴权头、响应解析与 401
17. api.deleteFile：统一 request 调用 DELETE /api/files/{fileKey}
18. 答题页加载：七题型恢复（含 FILL 空格、MEDIA 绑定附件、CODE 语言与文本、时间）
19. 答题页 SINGLE/MULTIPLE/JUDGE：输入、防抖、保存、答题卡状态与切题
20. 答题页 FILL：多空独立输入、切题保留、原样空格、部分/全部填写状态、保存与清除
21. 答题页 SHORT：多行输入、字数提示、空答清除、人工题不显示判分
22. 答题页 CODE：五语言选择、缩进/特殊字符保留、清空、模板替换、恢复与保存
23. 答题页 MEDIA：chooseMedia 图片上传 → 保存绑定 → 已作答；chooseMessageFile 音频 → 绑定；移除绑定附件不走 DELETE
24. 答题页 MEDIA：上传失败不伪装已提交、重试成功、未绑定附件移除调用 DELETE
25. 答题页 MEDIA：重复文件拒绝、超出数量/大小拒绝、非法格式提示、配置不含音频/文档禁用选择器
26. 答题页 MEDIA：文字说明输入与纯文字不可保存（需附件）、textRequired 条件、附件配额补充校验
27. 答题卡：五态数据、题号跳转、前后题、当前题标记数据
28. 答题页加载异常：403/404/5xx 受控错误态、重试加载、缺失参数、401、409 已交卷跳转结果
29. 答题页配置异常：answerConfig=null 禁止作答并提示，不发保存请求
30. 答题页保存失败：400 → error 态/答题卡 !/手动重试成功；409 已交卷跳转结果页
31. 交卷：汇总已答/未答提醒、先保存后提交、重复点击只提交一次、成功后跳转结果页
32. 交卷：MEDIA 未上传完成时汇总提醒，并等待在途上传完成后保存绑定再提交
33. 交卷：网络异常先查询真实 result；已提交则跳结果页不重复提交；仍进行中则提示可安全重试
34. 交卷：409 进入结果页；401 交给统一登录处理；超时自动交卷保存并提交
35. 结果页：未发布人工题不展示 0 分/答案入口；已发布记录保持原展示
36. 历史考试页：混合记录分别展示已发布分数与待阅卷提示，不把 null 显示成 0

---

## 4. 后端回归（未修改后端）

- `mvn -B test`（`easyexam-server`）：**Tests run: 200, Failures: 0, Errors: 0, Skipped: 0; BUILD SUCCESS**，耗时 22.766s。
- 原始日志：`docs/evidence/v11-a2-3/mvn-test.log`。
- 覆盖既有 A2-PRE-1 七题型领域模型/配置校验/FILL 判分/文件安全/成绩发布隔离与 V1.0 旧考试流程兼容；本阶段未改后端代码，测试结果与 A2-2 基线一致。

---

## 5. 真实 HTTP 与 MySQL 联调（59/59 PASS）

脚本：`scripts/verify-v11-a2-3-http.js`；证据：`docs/evidence/v11-a2-3/http-a2-3.json`；种子 SQL：`a2-3-seed.sql`。使用动态 suffix 种子避免覆盖既有数据，最新批次 suffix=`475144`：

- 题目 105–112：SINGLE、MULTIPLE、JUDGE、FILL（ALL_OR_NOTHING）、FILL（PER_BLANK）、SHORT、MEDIA、CODE。
- 试卷 69/70；考试 165（七题型混合）、166（FILL 全对）、167（FILL 部分/大小写）、168（未开始）、169（已结束）。
- 记录 673（student01 混合已交卷）、674（student02）、675（全对）、676（部分）。

### 5.1 覆盖分组（59 项）

- **权限与状态**：学生/教师/第二学生真实登录；详情 AVAILABLE；开考前 409、已结束 409、不存在 start 409；真实开始生成 recordId；重复 start 同记录幂等；恢复七题型且排序正确；学生 DTO 无标准答案/参考要点；答案白名单配置正确；跨学生读记录/保存/结果 404；教师访问学生接口 403。
- **文件上传与安全**：真实 multipart PNG/MP3/MP4/TXT 上传 TEMP；非法扩展名 400；魔数不匹配 400；6MB PNG 413；kind 不匹配 400；FILL 非法空号 400；CODE 非法语言 400；MEDIA 仅文字 400；附件绑定 3 类；删除被引用附件 409；删除未绑定 TEMP 200 后 GET 404；替换/解绑/删除旧附件；重复绑定不重复；其他学生读/删附件 404/403；他人附件越权绑定被拒且不落库。
- **保存与恢复**：七题型批量保存成功且响应不含判分/分数；相同答案重复保存幂等且 `answer_record` 每题一行；离开后重新获取试卷完整恢复七题型与 MEDIA 绑定；开始同一考试第二学生生成独立记录。
- **交卷与成绩隔离**：混合卷交卷 PENDING_MANUAL；重复交卷幂等；未发布结果 200 但分数/计数全 null；review 409；交卷后保存 409；交卷后取卷 409；历史包含记录且未发布分数 null；数据库状态与阅卷/发布状态一致；交卷后锁卷行为。
- **FILL 自动判分**：全对场景（NFKC/ignoreCase/TRIM）ALL_OR_NOTHING + PER_BLANK 合计 20 分并发布；部分空/大小写场景 ALL_OR_NOTHING=0、PER_BLANK 仅第一空=5 分且区分大小写生效；题级 correctCount 按是否全对统计。

上述分组共覆盖 59 项独立检查（详见 `http-a2-3.json` 的 `checks` 数组）。

### 5.2 实施中按真实后端校正的断言

- `start` 不存在/未发布/关闭考试实际返回 409 而非 404。
- `StudentAnswerSaveResult` 实际字段为 `recordId, answeredCount, unansweredCount, answers, serverTime`，无 `savedCount/status`。
- CODE/SHORT/MEDIA `answerText` 经后端 `stripEdges` 去首尾 Unicode 空白（内部换行/tab/特殊字符保留）。
- FILL PER_BLANK 部分得分时 `totalScore` 可大于 0，但题级 `correctCount` 仅全对计 correct。
- 考试列表 `GET /api/student/exams?size=` 最大 50；脚本通过详情接口检查目标考试。

---

## 6. 真实微信开发者工具测试

### 6.1 390×844 全流程（27/27 checks，17 截图）

证据：`docs/evidence/v11-a2-3/ui/ui-flow-390x844.json`；运行时 `model=iPhone 12/13 (Pro)`、`screenWidth=390`、`screenHeight=844`、`pixelRatio=3`、SDK 3.18.2；recordId=`681`。

覆盖：详情“可参加/前往考试确认”→确认页 7 题 90 分→真实 `start`→进入七题型；SINGLE 4 选项选 B 保存；MULTIPLE A/C；JUDGE 正确；FILL 2 个空格部分/全部填写；SHORT 多行文本；MEDIA 文字 + 图片/文档附件真实上传绑定并计已作答；CODE 5 语言选择 Python + 多行缩进/特殊字符文本保存且不执行；答题卡 7 题全 answered、点击第 4 题跳转保留输入；`reLaunch` 离开后重进 `answer?recordId=681` 从后端恢复全部七题型答案与 MEDIA 附件、`cardStates` 全 answered。

### 6.2 390×844 交卷与待阅卷（5/5 checks，4 截图）

证据：`docs/evidence/v11-a2-3/ui/ui-submit-390x844.json`。

交卷后进入 result，`scorePublished=false`、待阅卷/待发布、`totalScore=null`、`PENDING_MANUAL/NOT_READY`；无答题详情入口；历史页同记录待阅卷且无 0 分；重新进入答题页被 409 引导回结果页。

### 6.3 四档尺寸视觉与布局（4 档 × 4 checks，56 张）

证据：`ui/ui-size-*.json` 与 `ui/{375x667,390x844,430x932,768x1024}/`。

- 375×667（Mac 13-inch and below，Dpr 2）：14 张，layoutIssues 0，checks 4/4。
- 390×844（iPhone 12/13 (Pro)，Dpr 3）：14 张，layoutIssues 0，checks 4/4。
- 430×932（iPhone 14/15 Pro Max，Dpr 3）：14 张，layoutIssues 0，checks 4/4。
- 768×1024（自定义 `A2-1 768x1024`，Dpr 2）：14 张，layoutIssues 0，checks 4/4。

每档均验证真实 `screenWidth/screenHeight` 匹配目标、恢复 7 题作答与答题卡状态、待阅卷结果页不显示分数、历史页不显示虚假 0 分；详见 `A2_3_UI_ACCEPTANCE_REPORT.md`。

---

## 7. 兼容性回归

| 范围 | 验证方式 | 结果 |
|---|---|---|
| V1.0 SINGLE/MULTIPLE/JUDGE | 自动化 7/19 项 + 真实 HTTP + 真实 UI 四档 | PASS |
| 旧记录/旧快照 | 后端 200 项单测与真实 HTTP 回归；未改 DTO 旧字段 | PASS |
| 已交卷/重复交卷/超时 | 自动化 34 项、HTTP 幂等/409、mvn test | PASS |
| 401 | `request.js`/`uploadFile` 统一认证；自动化 + HTTP | PASS |
| 409 | 加载/保存/交卷/删除附件/成绩未开放多场景 | PASS |
| A2-1 五 Tab / A2-2 大厅、分类、详情、确认 | 未改相关页面/路由/app.json；UI 主流程从详情→确认→答题验证入口 | PASS |
| 配置异常/缺失参数/403/404/5xx | 页面自动化覆盖；HTTP 404/403 真实覆盖 | PASS |

---

## 8. 未覆盖项与限制（如实记录）

1. **原生媒体选择弹窗**：DevTools 模拟器自动化通过 `mockWxMethod` 注入写入 `http://usr` 的真实测试文件，页面后续选择/预校验/上传/绑定/恢复为真实执行；未在真机点选系统文件/照片选择器，不声明真机选择器 PASS。
2. **MEDIA 超 `maxCount` 的真实 HTTP 拒绝**：页面自动化已覆盖超数量拒绝；真实 HTTP 脚本覆盖上传/绑定/替换/删除保护/越权，但未单独发起第 4 个附件绑定请求验证后端 400（该规则属于 A2-PRE-1 后端既有行为与后端测试范围）。
3. **真实 UI 的 5xx/断网/真实倒计时归零**：由页面自动化 mock 覆盖；未在真实 UI 停后端/改时钟复测（A2-2 已完成同类真实异常测试）。
4. **非开发库清理**：开发库累积多批 A2-3 测试考试/记录（HTTP 批次 165–169、UI 考试 170–174 等）；本阶段未做物理删除，避免破坏用户既有数据与证据，全部测试记录均带可识别标题。
5. **自动化证据状态**：`ui-flow-390x844.json` 顶层 `status` 为 `FLOW_COMPLETE_PENDING_SIZE_CAPTURES`（流程脚本完成时四档截图尚待采集），`checks` 27 项全部 PASS、`error=null`；四档采集后续分别输出 PASS JSON。