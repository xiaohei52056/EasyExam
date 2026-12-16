# EasyExam V1.1 / A3-0 学生端（微信原生小程序）审计

- 审计对象：`easyexam-miniprogram/`
- 基线：微信原生小程序（WXML/WXSS/JS），未使用 uni-app；注册页面 16 个（`app.json`），`appid=wxa4c6d651463a521f`（项目配置固定）
- 静态检查：`node scripts/check-miniprogram.js` PASS（JS 32 / JSON 22 / WXML 18 / WXSS 19）
- 结论：**核心考试主链路在本地后端 + 微信开发者工具模拟器下真实可用；规划页面约三分之一为占位或未开发；当前不可真机/公网使用**（`apiBaseUrl` 写死 `http://127.0.0.1:8080`、`urlCheck:false`、生产域名与隐私合规未配置）。

## 1. 实际页面与真实 API 接入

`utils/api.js` 实际封装的真实接口：`login`、`getMe`、`logout`、`listExams`、`examDetail`、`startExam`、`getRecord`、`saveAnswers`、`submitExam`、`getResult`、`getReview`、`history`、`deleteFile`、`uploadFile`、`downloadMessage`、`downloadFile`。

| 实际页面 | 标题 | 真实 API / 行为 | 状态 |
|---|---|---|---|
| `pages/login/login` | 学生登录 | `POST /auth/login` → 本地 token；账号角色校验；A2-1 验证 | 已完成（本地） |
| `pages/home/home` | 首页 | `listExams`、`history`、`getRecord`（恢复）、`getMe`；有考试/成绩/恢复入口 | 已完成（DevTools 验证，A2-5 重启恢复） |
| `pages/hall/hall` + `components/exam-browser` | 考试大厅 | `listExams` 分页/下拉刷新/搜索；跳转详情 | 已完成 |
| `pages/exam-calendar/exam-calendar` | 考试日历 | 基于 `listExams` 返回的考试起止时间生成月历标记与当日考试 | 已完成（仅基于已加载真实列表，P2-06） |
| `pages/exam-category/exam-category` + `exam-browser` | 考试分类 | `listExams` 的真实列表按分类/状态筛选 | 已完成（同上口径限制） |
| `pages/detail/detail` | 考试详情 | `GET /student/exams/{id}`；已交卷追加 `getResult` 决定展示状态；`exam-flow.js` 驱动主/次按钮 | 已完成 |
| `pages/exam-confirm/exam-confirm` | 考试确认 | `examDetail` + `POST /student/exams/{id}/start`；已开始/已交卷进入对应页 | 已完成 |
| `pages/answer/answer` | 在线答题 | `getRecord`（恢复）→ `saveAnswers` 自动/手动保存 → `submitExam`；`uploadFile`/`deleteFile`；`getResult` | 已完成（DevTools；真机未验证） |
| `pages/result/result` | 考试成绩 | `getResult`；未发布显示待阅卷/已交卷状态，不泄分；可跳转成绩详情/答题详情 | 已完成（A2-4） |
| `pages/score-detail/score-detail` | 成绩详情 | `getResult` 展示总分/得分率/题型分布/逐题得分 | 已完成（A2-4） |
| `pages/history/history` | 历史考试 | `history` 分页；跳转结果/成绩 | 已完成（A2-4） |
| `pages/review/review` | 历史答题详情 | `getReview`；按七题型展示作答/得分/评语/附件；带 Authorization 下载附件并预览 | 已完成（DevTools；MEDIA 真机未验证） |
| `pages/learning-center/learning-center` | 学习中心 | 学习记录区调用 `history` 真实数据；错题本/学习进度卡片为“功能建设中” | **部分完成** |
| `pages/messages/messages` | 消息 | 无 API 调用；`state-view` 空态“当前版本暂未开放通知与公告功能”；源码注释明确不填充伪造数据 | **占位空态** |
| `pages/profile/profile` | 我的 | `getMe` 展示用户信息；`logout` 真实登出；个人资料编辑/设置与帮助按钮仅 `wx.showToast('功能建设中')` | **部分完成** |
| `pages/index/index` | 考易通·学生端 | 旧入口/兼容页（非 Tab），保留跳转 | 兼容入口 |
| 五 Tab 配置 | 首页/考试/学习/消息/我的 | `tabBar` 图标资源齐全；无独立“成绩”Tab（成绩在首页/考试/我的入口） | 已完成 |

## 2. 规划页面逐项对照（26 项）

状态定义：**已完成并接入真实 API** / **已完成但空状态或占位** / **仅有页面规划（未开发）** / **已内嵌实现（无独立页面）**。

| # | 规划页面 | 实际落地 | 状态 | 说明 |
|---:|---|---|---|---|
| 1 | 首页 | `pages/home` | 已完成并接入真实 API | 首页聚合、恢复卡片、快捷入口（A2-1/A2-5） |
| 2 | 考试日历 | `pages/exam-calendar` | 已完成并接入真实 API | 真实 `listExams`；仅覆盖已加载考试 |
| 3 | 考试大厅 | `pages/hall` | 已完成并接入真实 API | `exam-browser` 分页/刷新 |
| 4 | 考试分类 | `pages/exam-category` | 已完成并接入真实 API | 同上 |
| 5 | 考试详情 | `pages/detail` | 已完成并接入真实 API | 状态机 + 主次按钮 |
| 6 | 考试确认 | `pages/exam-confirm` | 已完成并接入真实 API | 开始考试真实调用 |
| 7 | 在线答题 | `pages/answer` | 已完成并接入真实 API | 七题型、自动保存、倒计时、提交 |
| 8 | 多媒体作答 | `pages/answer` 的 MEDIA 区域 | 已内嵌实现（无独立页） | `wx.chooseMedia`/`wx.chooseMessageFile` → `wx.uploadFile` → 保存绑定；另有 `answer-media.js` 限制；DevTools 合成 PNG 夹具通过，真机未验证 |
| 9 | 编程答题 | `pages/answer` 的 CODE 区域 | 已内嵌实现（无独立页） | 语言选择、模板插入、纯文本编辑、保存/恢复；按范围不执行代码；DevTools/HTTP 验证 |
| 10 | 答题卡 | `pages/answer` 全屏/面板 | 已内嵌实现（无独立页） | 七题型分组、已答/未答/标记、跳题、状态由 `answer-session.js` 维护；A2-5 UI 验证 |
| 11 | 交卷确认 | `pages/answer` 原生 `wx.showModal` | 已实现（交互验证有缺口） | 手动交卷弹窗逻辑真实调用 `submitExam`；超时自动交卷已实测；原生弹窗确认按钮的 DevTools 自动点击自 Day 2 起为历史 PARTIAL，本阶段未手工点击复验 |
| 12 | 考试结果 | `pages/result` | 已完成并接入真实 API | 未发布/已发布状态分流（A2-4） |
| 13 | 成绩中心 | 无独立页面；由 `pages/history` + `pages/result` 承担 | 部分完成（功能分散） | 学生可查历史与单次结果，无专门“成绩中心”页；不影响主链路 |
| 14 | 单次成绩详情 | `pages/score-detail` | 已完成并接入真实 API | A2-4 四页验收 |
| 15 | 历史答题详情 | `pages/review` | 已完成并接入真实 API | 七题型详情/附件；未发布不可见 |
| 16 | 学习中心 | `pages/learning-center` | 已完成但含占位 | 学习记录（真实 `history`）+ 错题本/学习进度占位卡片 |
| 17 | 错题本 | 无页面 | 仅有页面规划 | 学习中心占位“功能建设中”+ toast |
| 18 | 错题详情 | 无页面 | 仅有页面规划 | 无路由/无 API |
| 19 | 错题练习 | 无页面 | 仅有页面规划 | 无路由/无 API |
| 20 | 消息中心 | `pages/messages` | 已完成但空状态 | 合法空态，明确“暂未开放通知与公告”，不伪造数据；无后端消息 API |
| 21 | 消息详情 | 无页面 | 仅有页面规划 | 无路由/无 API |
| 22 | 通知公告详情 | 无页面 | 仅有页面规划 | 数据库 `announcement` 有 1 条 Stage 0 旧记录，无 Controller/API/小程序调用 |
| 23 | 个人中心 | `pages/profile` | 部分完成 | `getMe`/`logout` 真实；资料编辑/设置占位 |
| 24 | 个人资料 | 无页面 | 仅有页面规划 | 个人中心按钮仅 toast“个人资料编辑功能建设中” |
| 25 | 账号安全 | 无页面 | 仅有页面规划 | 无入口/无页面/无 API |
| 26 | 设置与帮助 | 无页面 | 仅有页面规划 | 个人中心按钮仅 toast“设置与帮助功能建设中” |

统计（按本表 26 项）：已完成并接入真实 API 或内嵌真实实现 13 项（#1–#10、#12、#14、#15）；已实现但交互自动化证据有缺口 1 项（#11 交卷确认）；部分完成 3 项（#13 成绩中心分散、#16 学习中心、#23 个人中心）；占位空状态 1 项（#20 消息中心）；未开发/仅规划 8 项（#17–#19、#21–#22、#24–#26：错题本、错题详情、错题练习、消息详情、通知公告详情、个人资料、账号安全、设置与帮助）。

## 3. 按钮真实性、虚假数据与未完成后端支撑

| 检查点 | 结果 | 证据 |
|---|---|---|
| 是否存在看似可点但无功能按钮 | 存在但明确标注“功能建设中”并 toast，不伪装成功 | `learning-center.js:203`、`profile.js:84/88`、`learning-center.wxml:30/37`、`profile.wxml:58/65` |
| 是否存在虚假数据 | 未发现伪造业务数据；消息页使用空状态；学生页面数据均来自 `utils/api.js` 真实请求 | `messages.js:5` 注释；各页 API 调用清单 |
| 是否存在没有后端支撑的页面 | 消息中心目前无后端 API，仅空态；学习中心错题本区域无 API，仅占位 | 上表 #16/#20/#21/#22 |
| 是否存在未完成页面入口 | 无死链可直接崩溃：占位入口统一 toast；但个人资料/设置按钮对用户呈现为可点击菜单项 | `profile.wxml` 按钮 + `profile.js` toast |
| 五 Tab 是否都能打开 | 是；消息 Tab 为空态页、学习中心含占位但历史记录真实、我的可查看账号与登出 | A2-1 五 Tab 验收 |

## 4. 重点风险逐项核查

### 4.1 七题型兼容

- `pages/answer` + `utils/answer-model.js` + `utils/answer-session.js` 覆盖 SINGLE/MULTIPLE/JUDGE/FILL/SHORT/MEDIA/CODE。
- 单选/多选/判断：选项渲染、选择、保存、恢复；多选答案集合标准化由前端与后端共同约束。
- FILL：逐空输入、空数/长度限制、保存/恢复；自动评分与逐空结果展示在 A2-3/A2-4 HTTP 与 UI 证据中通过。
- SHORT：textarea 文本、字数限制、自动保存、恢复；待人工状态展示。
- MEDIA：选择媒体/文件 → 上传 → 绑定保存 → 移除/删除；恢复时展示已绑定附件；预览在 review/review 页面。**问题**：仅在 DevTools + 本地存储 + 合成 PNG 夹具验证；真机 `wx.chooseMedia`/`wx.chooseMessageFile`、20MB 文件、音频播放、文档预览未验证；生产存储未接通（P1-02/P1-07）。
- CODE：语言选择、插入 starter code、textarea 编辑、保存/恢复；不执行代码符合冻结范围；无真机长文本/键盘遮挡验证。

### 4.2 未发布成绩隔离

- 学生端不自行计算成绩；`result`/`score-detail`/`review` 依赖后端 `getResult`/`getReview`。
- 未发布时后端返回待阅卷/不可查看语义，A2-4 HTTP 62/62 与 A2-5 HTTP 63/63 有未发布隔离断言；`review` 在未发布时被服务端拒绝，前端只显示锁定/待发布提示。
- 未发现前端缓存泄分逻辑；本地草稿只保存当前作答，不含标准答案/成绩（A2-5 限制文档）。

### 4.3 考试恢复与边界路径

- A2-5 已实现：服务端优先恢复（`GET /exam-records/{recordId}` 返回剩余秒数与已保存答案/附件）、本地草稿兜底、写入租约、重复提交锁、超时自动交卷、`TIMEOUT_SUBMITTED` 409 `noRollbackFor` 持久化修复。
- 前端自动化 26/26、真实 HTTP 63/63、DevTools 20/20 四档尺寸验证；旧 A2-3 脚本 13 项旧契约断言失败仅为契约过时，已记录。
- 未验证：真实弱网/断网重连 4G 切换、真实手机锁屏/杀进程恢复、跨设备同时作答（本地租约仅同设备）、时钟前拨（服务端 deadline 兜底，前端提前交卷属普通提交）。这些属于 P1-07/P2-08。

### 4.4 MEDIA 真机兼容问题

- `utils/answer-media.js` 对允许类型/大小/数量做前端提示；上传使用 `wx.uploadFile` 带 Authorization；下载通过 `wx.downloadFile` + header。
- **未验证**：iOS/Android 微信真机上的 `wx.chooseMedia` 相机/相册授权、`wx.chooseMessageFile` 文件选择、上传大文件超时与重试、`downloadFile` 后的预览/打开文档兼容性；`app.json` 无隐私声明配置；`project.config.json` `urlCheck:false` 仅对 DevTools 有效。
- 结论：MEDIA 前端/后端协议在本地 DevTools 闭环成立，真机兼容性为**未验证风险**，不得把模拟器结果写成真机验证。

## 5. 网络与配置风险（与 DEPLOYMENT_AUDIT 交叉）

- `app.js`：`globalData.apiBaseUrl = 'http://127.0.0.1:8080'`，无环境切换。
- `project.config.json`：`urlCheck: false`；无生产 HTTPS/合法域名配置；`project.private.config.json` 被忽略（本地 IDE 配置，不入库）。
- 真机访问 `127.0.0.1` 会指向手机自身，必然无法连接本机后端；公网需 HTTPS 且配置 request/uploadFile/downloadFile 合法域名，并完成小程序隐私保护指引。
- 结论：**P0-01**；也说明为什么当前只能在 DevTools 本地演示。

## 6. 结论

- 学生端核心闭环（登录 → 大厅/详情 → 七题型作答 → 自动保存/恢复 → 交卷 → 结果/历史/答题详情）已在本地真实后端 + DevTools 模拟器下验证通过。
- 规划页面未全部完成：消息/公告、错题本系列、个人资料/账号安全/设置仍为空状态或未开发（P2-01），需在答辩说明中如实呈现，不可包装为已完成。
- 阻断发布的关键问题：小程序生产网络配置（P0-01）、MEDIA 生产存储（P1-02）、真实环境/真机/隐私合规验证（P1-07）。