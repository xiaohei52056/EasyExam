# 考易通 EasyExam V1.1 A2-0 微信小程序现状审计

> 审计对象：`D:\vibe coding\EasyExam\easyexam-miniprogram`
> 审计方式：只读阅读 `app.json`、`app.js`、`app.wxss`、8 个页面（js/json/wxml/wxss）、`utils/*`、`project.config.json`，并执行现有只读静态检查 `node scripts/check-miniprogram.js`
> 审计时间：2026-12-16
> 状态声明：本文只描述当前真实代码与静态可确认事实。未在微信开发者工具/真机运行小程序；所有“真机兼容性”均为待验证风险，不构成 PASS。

---

## 1. 工程结构

| 项 | 实际路径/内容 | 结论 |
|---|---|---|
| 小程序根目录 | `easyexam-miniprogram/` | 真实存在 |
| 全局配置 | `app.json`、`app.js`、`app.wxss`、`sitemap.json` | 存在；`app.json` 注册 8 个页面，**无 `tabBar`** |
| 页面目录 | `pages/login`、`index`、`hall`、`detail`、`answer`、`result`、`review`、`history` | 每个页面为同名 `.js/.json/.wxml/.wxss` 四件套 |
| 工具目录 | `utils/request.js`、`utils/auth.js`、`utils/api.js`、`utils/format.js` | 仅 4 个工具模块 |
| 组件目录 | **不存在** `components/` | 无自定义组件 |
| 服务/API 层 | **不存在** `services/`、`api/` 目录；接口集中在 `utils/api.js` | 单一 API 封装 |
| 工程配置 | `project.config.json`（compileType=`miniprogram`，es6=true，minified=true，postcss=true，urlCheck=false）；`project.private.config.json` 被 `.gitignore` 忽略 | 本地开发配置 |
| 基础库版本 | `project.config.json` 未显式填写 `libVersion` | 依赖开发者工具默认基础库，A2 需在真机/工具中冻结验证版本 |
| 全局请求地址 | `app.js` `globalData.apiBaseUrl = 'http://127.0.0.1:8080'` | 仅本机模拟器/开发者工具可用；真机无法访问 PC 的 `127.0.0.1` |
| 现有静态检查 | `node scripts/check-miniprogram.js` → `{"status":"PASS"}`（js 13 / json 12 / wxml 8 / wxss 9；exit 0） | 仅语法/结构静态检查，不等同于真实运行验收 |
| 开发者工具 | 本机检测到 `D:\微信web开发者工具\cli.bat` | A2-0 未调用工具/未做真机验证；工具支持情况不能据此判 PASS |

---

## 2. 页面逐页审计

### 2.1 页面清单（`app.json` 顺序）

`pages/login/login` → `pages/hall/hall` → `pages/detail/detail` → `pages/answer/answer` → `pages/result/result` → `pages/review/review` → `pages/history/history` → `pages/index/index`。

### 2.2 页面现状矩阵

| 页面 | 是否存在 | 当前功能 | 调用接口（经 `utils/api.js`） | 是否真实可用 | A2 改造建议 |
|---|---|---|---|---|---|
| `pages/login/login`（学生登录） | 是 | 账号密码登录，默认用户名 `student01`；校验 `user.role === 'STUDENT'`；保存 token/user 到本地；已有 token 时 `reLaunch` 到 `hall`；按钮 loading 防重；错误文案展示 | `POST /api/auth/login` | 是（V1.0 真实接口） | 登录落地改 `pages/home/home`；保留学生角色校验；A2-1 接入统一 401/路由封装；密码非空校验已有；未调用 `/api/auth/me` 刷新用户信息 |
| `pages/index/index`（旧入口） | 是 | 仅按本地 token 重定向：有 token → `hall`，无 token → `login` | 无 | 是（重定向页） | 保留旧路径兼容；A2-1 将目标改为学生首页（Tab），未登录仍去登录 |
| `pages/hall/hall`（考试大厅） | 是 | `onShow` 校验登录并 `listExams(1,20)`；卡片展示考试名/课程/试卷/题数/总分/时长/起止时间/状态；按 `state` 跳转 answer/result/detail；下拉刷新；空态“暂无可参加考试”；错误文字；`退出` 二次确认后仅清本地 storage 并 `reLaunch` 登录 | `GET /api/student/exams?page=1&size=20` | 是（仅 V1.0 旧三题型场景；仅取第一页 20 条） | A2-1/A2-2：切为“考试”Tab 根页面；增加筛选 chips（全部/可参加/进行中/已结束等，前端过滤现有 `state`）、分页/加载更多、错误重试、待阅卷/待发布副状态（需后端补充 DTO 字段后再显示）；退出登录移到“我的/设置” |
| `pages/detail/detail`（考试详情） | 是 | `onLoad`/`onShow` 拉取详情；展示时间、题数、总分、时长、服务端时间、说明与须知；根据 `state` 显示按钮：可用→“开始考试”（调 `startExam` 后 `navigateTo answer`）；进行中→“继续答题”；已交卷→“查看成绩”；未开始/已结束按钮 disabled；start 失败 `showModal` 后重新加载 | `GET /api/student/exams/{examId}`、`POST /api/student/exams/{examId}/start` | 是（仅旧三题型考试；无独立考试确认页） | A2-2：增加考试确认页（或全屏确认层），展示规则/时长/题数/含人工题说明（字段未就绪前不显示假信息）；`start` 的 `actionLoading` 防重已存在，但 401 未统一跳登录，需修复 |
| `pages/answer/answer`（在线答题） | 是 | 仅渲染 `SINGLE`（radio）、`MULTIPLE`（checkbox）、`JUDGE`（T/F）；倒计时（基于服务端 `remainingSeconds`）；选择答案 400ms 防抖批量保存；保存失败自动重试最多 3 次（间隔 1500ms）后提示；`onHide` 尝试冲刷未保存答案；简单答题卡弹层（全部题号、已答/未答/当前题、点击跳题）；手动交卷 `showModal` 确认；到点自动交卷；409 自动跳结果页；提交按钮 loading | `GET /api/student/exam-records/{recordId}`、`PUT /api/student/exam-records/{recordId}/answers`、`POST /api/student/exam-records/{recordId}/submit` | **仅旧三题型可用**；新四题型不能作答（后端亦未支持） | A2-3：重构为七题型容器：SINGLE/MULTIPLE/JUDGE 保持；FILL 逐空输入；SHORT 多行文本；MEDIA/CODE 摘要卡跳转 `pages/media-answer/media-answer`、`pages/code-answer/code-answer`；增加 `dirtyQuestionId`、本地草稿、保存失败重试入口、答题卡题型分组/统计；修复 `onHide` 与 `onUnload` 保存时序及 401 统一处理；交卷确认页/全屏层 |
| `pages/result/result`（考试成绩） | 是 | 展示 `totalScore`、题数、答对/错/未答、起止/交卷时间；“查看答题详情”跳 review；返回大厅/历史；无未发布三态；错误仅文字无重试 | `GET /api/student/exam-records/{recordId}/result` | 是（V1.0 旧客观题交卷即出分） | A2-4：接入 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions` 三态：未发布不显示分数与统计、隐藏/禁用答题详情；已发布显示客观/主观分与最终总分；仅 `PUBLISHED` 开放 review；错误重试与返回首页 |
| `pages/review/review`（历史答题详情） | 是 | 只读逐题详情：仅 `TYPE_LABELS` 支持 SINGLE/MULTIPLE/JUDGE；展示选项对错、答案文本、得分、解析；加载失败时 404→“无权访问…”，409→“成绩尚未开放…”；下拉刷新；空态“暂无可展示的题目” | `GET /api/student/exam-records/{recordId}/review` | **仅旧三题型可用**；发布门槛由后端旧字段判断（见后端审计） | A2-4：仅 `PUBLISHED` 可见（后端 409 兜底）；支持七题型：FILL 逐空、SHORT 正文/参考/评语、MEDIA 说明+附件预览（鉴权下载）、CODE 语言+代码纯文本+评语；409/404 错误态保持；不直接拼接 `/api/files/{fileKey}` 到 `<image>` |
| `pages/history/history`（历史考试） | 是 | `onShow` 拉取 `history(1,30)`；卡片展示考试名、交卷状态、总分、对错统计、交卷时间；空态“暂无历史考试”；下拉刷新；点击进 result | `GET /api/student/history?page=1&size=30` | 是（仅旧三题型、无发布状态、仅第一页 30 条） | A2-5/A2-4：成绩中心升级；增加状态筛选（全部/已出分/待公布，待后端字段）；未发布掩码显示“待阅卷/待发布”；分页/加载更多；错误重试；进入学习 Tab 或从学习中心进入 |

### 2.3 入口、返回、登录态与恢复行为核对

| 检查点 | 当前实际行为 | 问题/缺口 |
|---|---|---|
| 页面入口/跳转 | 登录成功 `wx.reLaunch('/pages/hall/hall')`；hall 进入 detail/answer/result/history；detail 可开始/继续/看成绩；answer 提交后 `wx.redirectTo('/pages/result/result?recordId=...')`；result→review/history；无 tabBar | 无五 Tab；无考试确认页、答题卡独立页、考试分类页、首页、学习/消息/我的；返回上一页在 redirect 后会被栈截断 |
| 返回行为 | answer 页 `onHide` 时如果未交卷且有 pending 保存会尝试 `flushPendingSaves(1)`；`onUnload` 仅清计时器，不强制冲刷；答题页没有"退出前确认" | 直接返回可能在上一次保存请求未完成时离开；A2 需 `dirtyQuestionId`+本地草稿+确认/强制保存；`onUnload` 不能仅清 timer |
| 登录态丢失 | `utils/request.js` 在 HTTP 401 时只执行 `wx.removeStorageSync('easyexam_token')` / `easyexam_user` 并 reject；hall/detail.load/answer.loadPaper/result/review/history 的 load 流程会 `wx.reLaunch` 登录；但 answer 的保存/交卷、detail 的 `startExam`、登录页外的 403 未统一跳转 | 401 行为分散且不一致；A2-1 需统一全局 401 单次重定向（防抖、防死循环）；页面缓存数据/草稿需按账号隔离或清理 |
| 考试中途退出恢复 | 重新进入 hall 点击“继续答题”或 detail 点“继续答题” → `answer?recordId=`；`loadPaper` 调用 `GET /api/student/exam-records/{recordId}` 恢复 `selectedAnswer` 与题目 | 仅旧三题型字段；新题型服务端未保存；恢复时 `currentIndex` 固定为 0；无本地草稿恢复 |
| 答题数据刷新后的恢复 | 服务端保存成功后更新 `answeredCount/unansweredCount`；刷新页面从 `getRecord` 重新取整卷；`onShow` 只重启计时器不重新拉取 paper | `onShow` 不刷新试卷（例如其他设备/返回子页后变更可能不同步）；A2-3 需在子页返回/重新展示时同步当前题作答状态与倒计时 |
| 答题卡与答题页同步 | 当前为 answer.wxml 内 `showCard` 弹层，读取 `questions[].answered` 与 `currentIndex`；选择答案更新 `questions[index]` 并重算已答数；跳题调用 `jumpTo(index)` | 仅全部题号列表，无题型分组/各题型数量；新题型需统一计算 answered（FILL 各空、SHORT/MEDIA/CODE 是否有内容/附件）并由后端 `answered` 字段与本地 pending 状态共同维护 |
| 成绩未发布展示 | `StudentResult` DTO 和页面均无 `gradingStatus/releaseStatus`；交卷后结果页直接显示 `totalScore/correctCount/...`；review 后端仅以旧汇总字段是否非空作为 `isReviewReady` | 当前不存在“待阅卷/待发布”三态，也不能阻止未发布成绩泄露（后端未实现发布状态门槛）；A2-4 必须由后端先实现脱敏/发布门槛，前端只按字段展示 |
| 空态/错误页 | hall/history/review 有空态；hall/detail/result 等错误以文字 `alert` 展示；多数无“重试”按钮；review 404/409 有专门文案 | A2-1 统一错误组件/重试按钮、加载态、空态；网络异常保留筛选/输入；不在错误中泄露内部信息 |

---

## 3. 登录与请求封装审计

### 3.1 现状

- **Token 保存位置**：`utils/auth.js` 使用 `wx.setStorageSync('easyexam_token', token)`、`wx.setStorageSync('easyexam_user', user)` 存于本地 storage（同步、明文）。没有刷新 token 机制。
- **Token 注入**：`utils/request.js` 读取 `getToken()`，在 `header.Authorization = 'Bearer ' + token` 中注入；JSON 请求带 `Content-Type: application/json`。
- **成功判定**：HTTP 2xx 且响应体 `body.code === 0` 才 resolve；业务错误创建 `Error(body.message)` 并挂 `error.statusCode`、`error.code`。
- **401 处理**：request.js 仅清本地 `easyexam_token/easyexam_user`，不统一跳转；各页面分别判断（登录页/答题页 load/hall/detail load/result/review/history 有 `reLaunch`；save/submit/start 请求的 catch 未统一）。
- **403 / 404 / 409 处理**：
  - 登录页检查 role，不是 STUDENT 直接提示“该账号不是学生账号”。
  - 403 接口返回只在通用错误文案中展示（无统一无权限页）。
  - 404：review 专门文案“无权访问该考试记录，或记录不存在”；其他页面展示后端 message。
  - 409：answer 保存/提交遇到 409 直接 `goResult()`；review 409 显示“成绩尚未开放，暂不能查看答题详情”；detail start 409 弹窗展示后端 message 并刷新。
- **超时与重试**：`wx.request` 未传 `timeout`，使用微信默认超时；无统一超时配置；仅答题页 `flushPendingSaves` 对保存失败做最多 3 次、间隔 1500ms 重试；交卷/开始/登录等无自动重试（交卷失败弹窗提示用户自行重试）。
- **网络异常**：`fail` 回调创建 `error.network = true`（`err.errMsg`），页面展示 `error.message` 或默认提示；无统一离线提示/重试封装。
- **上传携带 Authorization**：当前 `utils/request.js` 仅支持 JSON `wx.request`；**不存在** `wx.uploadFile` 封装，也没有上传接口调用。“上传时能携带 Authorization”目前只是 A0 设计建议，尚未实现/验证。
- **下载携带 Authorization**：**不存在** `wx.downloadFile` 封装或调用；当前无附件下载/预览实现。A0 方案要求 `wx.downloadFile({ header: { Authorization } })` 下载到临时路径后预览，A2-3 需新增并真机验证。
- **请求封装数量**：仅 `utils/request.js` 一处；`utils/api.js` 是接口函数表（login/listExams/examDetail/startExam/getRecord/saveAnswers/submitExam/getResult/getReview/history），无重复封装。
- **安全注意**：审计未读取/输出任何真实 token 或密码；`wx.setStorageSync` 属本地明文存储，属小程序常规做法，需避免在日志/页面错误泄露 token。

### 3.2 A2-1 建议

1. 保留 `easyexam_token` / `easyexam_user` key 兼容，但集中管理登录态；增加统一请求错误类型（含 `statusCode/code/network/timeout`）。
2. 401 统一清理会话并 `reLaunch('/pages/login/login')`，使用锁避免并发请求重复跳转；清理页面相关草稿/临时上传队列可见性。
3. 403/404/409 提供统一错误文案映射，同时保留页面特定提示（如 review 409）。
4. A2-3 新增 `utils/upload.js` 或扩展 `utils/request.js`：`wx.uploadFile` 带 `header: { Authorization: Bearer ... }`，解析字符串 `data` 为 JSON 并检查 `code`；`wx.downloadFile` 带 Authorization，检查 HTTP 状态后再展示/播放/打开文档。

---

## 4. 五 Tab 框架可行性

### 4.1 现状核查

- `app.json` **没有 `tabBar` 字段**，8 个页面全部为普通页面；当前启动页是 `pages/login/login`。
- 现有 `pages/hall/hall` 登录后落地；`pages/history/history` 通过 hall 内“历史考试”进入；无个人中心/学习/消息/首页。
- 规划（`STUDENT_MINIPROGRAM_PAGE_PLAN.md`）五 Tab：首页（`pages/home/home`）、考试（`pages/hall/hall` 作为考试大厅根页）、学习（`pages/learning-center/learning-center`）、消息（`pages/messages/messages`）、我的（`pages/profile/profile`）；26 个产品页面 + login/index 辅助页。

### 4.2 原生 tabBar 是否适合

**适合作为首选**：

- 微信原生 `tabBar.list` 允许 2–5 项，正好支持 5 个 Tab；无需自绘复杂导航，开发成本低、性能/系统手势兼容更稳。
- 五个根页面放在一级页面路径；子页面通过 `navigateTo` 打开；`wx.switchTab` 切换；`wx.reLaunch` 可跳转任意带/不带参数页面。
- 限制：`switchTab` 不能携带 query 参数；Tab 页不能作为 `navigateTo` 目标；Tab 根页面无返回按钮。因此带筛选条件的“考试分类列表”应作为非 Tab 子页（`pages/exam-category/exam-category`）或通过全局状态传筛选值。
- 原生 tabBar 需要本地 PNG 图标（普通+选中两套，建议 81×81px 或符合微信规范）；当前仓库无 Tab 图标资源，A2-1 需新增/设计资源并验证包体大小。

### 4.3 自定义 tabBar 是否有必要

**不必要（A2-1 不建议）**：

- 当前无品牌强定制底栏、无动态角标实时数据需求（消息功能尚未有后端，A0 明确不做假红点）。
- 自定义 tabBar 会增加双写选中态、页面栈同步、iPhone 安全区、原生组件层级遮挡等复杂度，对低配置设备/真机验证不利。
- 若后续必须做品牌化底栏，可在五 Tab 稳定后单独立项评估；A2-1 先用原生 `tabBar`。

### 4.4 建议路由结构

| Tab | 根页面（一级） | 现有/新增 | 普通子页面（`navigateTo`） |
|---|---|---|---|
| 首页 | `pages/home/home` | 新增 | `pages/exam-calendar/exam-calendar`、`pages/announcement/announcement`（后端未就绪前不展示假公告） |
| 考试 | `pages/hall/hall` | 现有，升级为 Tab 根页 | `pages/exam-category/exam-category`、`pages/detail/detail`、`pages/exam-confirm/exam-confirm`、`pages/answer/answer`、`pages/media-answer/media-answer`、`pages/code-answer/code-answer`、`pages/result/result` |
| 学习 | `pages/learning-center/learning-center` | 新增 | `pages/history/history`、`pages/review/review`（错题本等 B1 未就绪不展示假数据） |
| 消息 | `pages/messages/messages` | 新增（先空态/说明） | `pages/message-detail/message-detail`（后端未建前不创建虚构消息） |
| 我的 | `pages/profile/profile` | 新增 | `pages/settings/settings`、`pages/history/history`；个人资料/账号安全因后端未就绪先只展示真实 `/api/auth/me` 信息 |

保留兼容页面：`pages/login/login`（非 Tab，统一鉴权入口）；`pages/index/index`（非 Tab，重定向到首页或登录）；现有 `pages/history/history` 保留为子页（可由学习/我的/结果进入）。

### 4.5 登录后默认首页与未登录访问 Tab 页

- **登录后默认首页**：`pages/home/home`（五 Tab 上线后）；`pages/index/index` 及 `pages/login/login` 已有 token 时改为 `wx.switchTab('/pages/home/home')`。
- **未登录访问 Tab 页**：每个 Tab 根页面在 `onShow` 检查 `auth.getToken()`；无 token 统一 `wx.reLaunch('/pages/login/login')`；请求层收到 401 清会话并同样跳登录，使用防重标志避免多个并发 401 反复 reLaunch。
- **Tab 切换页面状态保持**：原生 Tab 页切换时实例通常保留但不保证 `onShow` 重新加载；建议在 `onShow` 轻量刷新关键数据（如 `hall.onShow` 已拉取列表），答题中的 `answer` 是普通子页不属于 Tab，切后台回前台继续由 `answer.onShow` 维护计时器；若审核/低内存回收需从服务端恢复（`getRecord`）并显示 loading 占位。

---

## 5. 微信原生能力兼容性审计

### 5.1 当前代码使用情况

`easyexam-miniprogram` 当前仅使用：`wx.request`、`wx.reLaunch`、`wx.navigateTo`、`wx.redirectTo`、`wx.showModal`、`wx.showToast`、`wx.getStorageSync`/`setStorageSync`/`removeStorageSync`、`wx.stopPullDownRefresh`。
**未出现**：`wx.chooseMedia`、`wx.chooseMessageFile`、`wx.uploadFile`、`wx.downloadFile`、`wx.getFileSystemManager`、`wx.previewImage`、`wx.createInnerAudioContext`、`wx.openDocument`、`<video>`、`<textarea>`、`<picker>` 等能力。因此以下均为 A2 待实现项与待验证风险，不能凭静态文档判定真机可用。

### 5.2 能力矩阵（设计目标 vs 当前事实）

| 能力 | A2 计划用途 | 当前代码 | 微信开发者工具支持情况 | 真机测试要求 | 可能的系统版本限制 | 需提前验证的风险 |
|---|---|---|---|---|---|---|
| `wx.chooseMedia` | 选择图片/视频（`mediaType:['image'/'video']`，`count` ≤ 题目 `maxCount`，视频 `maxDuration` ≤ 60s，`sizeType:['compressed']`） | 无 | 设计文档标注“可行，需实测”；A2-0 未运行 | 必须 Android/iOS 至少各一台真机；相册/相机授权、压缩后大小、数量上限 | 旧基础库/旧系统对 `sizeType`/webp/视频压缩表现可能不同；需在 `project.config.json` 或文档约定最低基础库 | 选完先读文件大小/类型，不接受超限；视频可能超 20MB；临时路径生命周期 |
| `wx.chooseMessageFile` | 选择音频（mp3/m4a/aac）与文档（pdf/doc/docx/txt/zip） | 无 | 设计文档标注“开发者工具模拟”；A2-0 未运行 | 必须真机从聊天文件选择；开发者工具模拟聊天文件 | 用户须先把文件发到聊天/文件传输助手；不同微信版本 `extension` 过滤表现可能不同 | 文件名特殊字符/超长；文件大小限制；zip/txt 预览能力有限 |
| `wx.uploadFile` | 上传附件到 `POST /api/files`，带 `Authorization` 头与 `formData.kind` | 无（无封装） | 需在开发者工具网络面板验证 multipart、401/413 JSON 解析；A2-0 未运行 | 必须真机测试弱网、失败重试、大文件耗时、切后台 | 本地 `http://127.0.0.1:8080` 在真机不可达；需局域网地址或 HTTPS 合法域名；上传大小受服务端/网关限制 | 返回 `data` 为字符串需 `JSON.parse`；401 统一回登录；图片/视频/文档上传失败不丢作答文本；上传成功前不能保存成功 |
| `wx.downloadFile` | 带 `Authorization` 头下载受保护附件到临时路径后预览 | 无（无封装） | 需验证临时路径、header 透传；A2-0 未运行 | 必须真机下载图片/视频/音频/文档 | 临时路径重启/清理后失效；大视频下载耗时；`<image>/<video>` 不支持自定义请求头 | 不能把 `/api/files/{fileKey}` 直接绑定给 `src`；200 也可能是业务错误 JSON；下载失败需重试/提示 |
| `wx.getFileSystemManager` | 读取文件大小/校验（`getFileInfo`/`stat` 等） | 无 | 需实测；A2-0 未运行 | 真机验证大小获取与临时路径读取 | 不同机型/基础库对临时文件 `stat` 行为可能有差异 | 客户端校验仅辅助，最终以服务端 `FileValidationService` 为准 |
| `wx.previewImage` | 预览已下载的图片临时路径 | 无 | 需实测；A2-0 未运行 | 真机验证多图预览、返回 | — | 需先鉴权下载；预览临时路径可能过期 |
| `wx.createInnerAudioContext` | 播放音频附件 | 无 | 需实测；A2-0 未运行 | 真机播放、切后台、来电/耳机中断、页面卸载 `destroy()` | 不同系统音频格式支持（mp3/m4a/aac）有差异 | 必须页面卸载销毁实例，避免后台继续播放/内存泄漏 |
| 视频预览（`<video>`） | 播放视频附件 | 无 | 需实测；A2-0 未运行 | 真机播放 20MB 内 MP4/MOV、全屏、切后台 | 编码格式/分辨率/机型性能差异 | 大视频下载耗时与内存；需显示下载进度/失败重试 |
| 文档预览（`wx.openDocument`） | 打开 pdf/doc/docx；txt/zip 降级提示 | 无 | 需实测；A2-0 未运行 | 真机打开各类文档 | 部分格式/系统不支持内嵌预览 | 不支持类型降级为“请用电脑端查看/下载”；文件名编码问题 |
| `textarea` 原生层级 | SHORT 简答输入、CODE 代码编辑区（`maxlength="-1"`，等宽字体） | 无（当前只有 radio/checkbox/button/view） | 需实测；A2-0 未运行 | 必须真机验证键盘弹起、长文本滚动、与底部按钮/答题卡弹层/交卷确认层遮挡 | 原生组件层级高，`textarea` 可能盖住弹窗/固定底栏；不同机型键盘高度不同 | 需设置 `cursor-spacing`、`adjust-position`、`show-confirm-bar`、底部安全区；长代码 20000 字符性能；不用 HTML/语法高亮，纯文本渲染 |
| 代码编辑器方案 | 原生 `<textarea>` + 语言 `<picker>`，等宽字体，不做语法高亮/在线运行；显示字符数 `当前/20000`；不提供运行/编译按钮 | 无 | 静态可行，需真机验证输入性能/键盘遮挡 | 真机输入长代码、粘贴、切换语言保留文本、底部按钮可见 | 无 WebView 编辑器依赖，降低兼容风险 | 绝不能执行/编译用户代码；不引入 CodeMirror/Monaco 等 Web 依赖；代码正文不写日志 |

### 5.3 明确未验证项

- A2-0 **没有**在微信开发者工具中编译/预览当前小程序，也没有 Android/iOS 真机运行记录。
- 因此 `wx.chooseMedia`、`wx.chooseMessageFile`、`wx.uploadFile`、`wx.downloadFile`、`wx.previewImage`、`InnerAudioContext`、视频预览、原生 `textarea` 层级等**全部属于 A2 待实现且必须真机验收的风险项**，不得在本阶段报告为已支持或已通过。

---

## 6. 关键差异与风险

| 差异/风险 | 证据 | 影响 |
|---|---|---|
| 规划 26 页 vs 实际 8 页 | `app.json` 注册 8 页；`STUDENT_MINIPROGRAM_PAGE_PLAN.md` 规划 26 页 | A2-1~A2-5 需分阶段新增页面，不能一次宣称 26 页已完成 |
| 无 tabBar | `app.json` 无 `tabBar` 字段 | 五 Tab 是 A2-1 的核心改造；需补图标资源与登录落地切换 |
| 仅旧三题型作答 | `pages/answer/answer.wxml` 仅 `SINGLE/MULTIPLE/JUDGE` 三个分支；`pages/review/review.js` `TYPE_LABELS` 仅三题型 | 七题型学生端不可用；需先完成后端 DTO/保存/判分（见 A2-0 后端审计） |
| 请求封装无上传/下载 | `utils/request.js` 仅 JSON `wx.request`；`utils/api.js` 无文件接口 | MEDIA 附件与 review 附件预览无法工作；A2-3 需新增统一上传/下载工具并真机验证 |
| 401 处理分散 | `utils/request.js` 仅清 storage；多个页面各自 `reLaunch`，answer 保存/交卷与 detail.start 未统一 | 登录失效可能产生半登录态/错误弹窗；A2-1 需集中修复 |
| 缺少发布三态 | `result.wxml` 始终展示 `totalScore` 等；`StudentResult` 无 `releaseStatus` | 未发布成绩可能泄露；依赖后端 A2-4 先实现状态字段与脱敏 |
| 真机能力未验证 | 小程序无任何媒体/文件/textarea 代码；无真机证据 | 不能提前宣称多媒体/代码题真机可用；A2-3 必须列真机验收门禁 |
| `project.config.json` `libVersion` 为空 | 工程配置未固定基础库版本 | A2-1 需明确最低基础库版本并固定，避免真机 API 不可用 |
| `apiBaseUrl` 本地回环 | `app.js` `http://127.0.0.1:8080` | 真机无法直连；A2 演示需配置真机可访问地址，不能当生产配置 |

---

## 7. 审计结论

- 当前小程序为 **V1.0 旧三题型完整闭环**：登录 → 大厅 → 详情 → 开始/恢复 → 旧三题型作答 → 自动保存/重试 → 交卷/超时 → 成绩 → 历史 → 旧三题型 review，8 页路径真实存在且静态检查通过。
- **尚未实现**：五 Tab、首页/学习/消息/我的、考试确认页、考试分类页、答题卡独立页、新四题型作答、附件上传下载预览、成绩发布三态、历史七题型详情、统一 401/网络重试封装。
- 五 Tab 采用**原生 `tabBar`** 可行且优先；自定义 tabBar 不必要。
- 媒体/代码题的微信原生能力当前代码**完全未接入**，A2-3 必须在微信开发者工具 + Android/iOS 真机上验证，不能以静态代码或文档结论替代真实运行验收。