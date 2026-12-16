# 考易通 EasyExam V1.1 A2-2 真实截图索引

- 阶段：V1.1 / A2-2（考试大厅与考前体验升级）
- 分支：`feature/v1.1-a2-student-exam`；基线：`7a1ce138226a7171e9fe842f67c0116ae6bbf683`（A2-1 PASS）
- 采集时间：2026-12-16（Asia/Shanghai）；全部主截图来自**真实微信开发者工具**中 `miniprogram-automator` 的 `mp.screenshot()`，不是浏览器模拟、代码绘图或合成图。
- 主证据目录：`docs/evidence/v11-a2-2/ui/`；修复前对照截图单独保存在 `ui/defects/`，不覆盖、不删除。

## 1. 规格与阅读说明

| 尺寸 | 设备（DevTools） | 逻辑屏幕 / 窗口 | DPR / 状态栏 | PNG 像素 | 主截图数 |
|---|---|---|---|---|---|
| 375×667 | Mac 13-inch and below | 375×667 / 375×599 | 2 / 20 | 373×663 | 23 |
| 390×844 | iPhone 12/13 (Pro) | 390×844 / 390×753 | 3 / 47 | 307×663 | 52 |
| 430×932 | iPhone 14/15 Pro Max | 430×932 / 430×834 | 3 / 54 | 306×663 | 23 |
| 768×1024 | A2-1 768x1024（自定义平板） | 768×1024 / 768×956 | 2 / 20 | 498×663 | 23 |

- DevTools 截图会按当前设备高度自适应缩放，因此 PNG 像素尺寸小于逻辑屏幕尺寸；交互与布局以 `systemInfo/windowInfo` 的逻辑像素为准（各尺寸 JSON 的 `runtime` 字段）。
- 390×844 包含：首轮在线流程 16 张（含缺陷 A2-2-UI-01 发现截图）、修复回归 4 张、其余在线流程 14 张、409 冲突 4 张、真实异常 10 张；另有修复后重采 4 张（覆盖同名旧图，旧图在 `defects/`）与五 Tab/日历兼容 4 张。
- 375/430/768 三档各 23 张为最终版代码在修复 A2-2-UI-02/03 后重新采集；390 的既有流程截图采集于修复前，仅禁用按钮对比度与 768 平板按钮布局发生变化，受影响的两张未开始页底部截图已用真实 DevTools 重采（见 `fix-size-390x844.json`），其余页面样式未改动。

## 2. 八类必需截图覆盖对照

| 必需类别 | 覆盖截图（示例） | 说明 |
|---|---|---|
| 首页完整页面 | `768x1024/01-home-top.png`、`768x1024/02-home-bottom.png`；四档同名文件 | 真实用户、考试概览、口径提示、最近考试与快捷入口；顶/底两屏防止漏拍 |
| 五 Tab 导航状态 | 四档 `01-home-top.png`（首页）、`03-hall-top.png`（考试）；390 `10-learning-center.png`（学习）、`11-messages.png`（消息）、`12-profile.png`（我的） | 五个 Tab 选中态与底部导航均来自真实截图；390 另含 `13-exam-calendar.png` |
| 考试大厅 | 四档 `03-hall-top.png`、`04-hall-bottom.png`、`05-hall-filter-inprogress.png`；390 首轮 `02-hall-*.png` 8 张 | 概览、范围提示、搜索、分类条、卡片、加载更多、刷新 |
| 学习中心 | `390x844/10-learning-center.png` | 学习 Tab 真实页面；A2-1 已验收，A2-2 回归确认路由/渲染正常 |
| 消息中心 | `390x844/11-messages.png` | 消息 Tab 空态居中合理，底部导航正常 |
| 我的页面 | `390x844/12-profile.png` | 真实登录用户「李同学 / student01」与退出登录入口 |
| 考试日历 | `390x844/13-exam-calendar.png` | 月份切换、有考试日期圆点、最近 20 场范围提示与当日考试卡片 |
| 旧页面兼容运行 | `390x844/07-result.png`、`07-review.png`、`07-history.png`、`07-answer-in-progress.png`；四档 `20-answer-663.png`、`21-result-664.png`、`22-review-664.png`、`23-history.png` | 真实参数（recordId/examId）进入，数据与 HTTP 对齐 |

## 3. 390×844（iPhone 12/13 (Pro)，52 张，PNG 307×663）

| # | 相对路径 `ui/` | 页面 | 状态/参数 | 尺寸 | 验收说明 |
|---|---|---|---|---|---|
| 1 | `390x844/02-exam-category-after-return.png` | 考试分类页 exam-category（从答题返回后） | after-return | 390x844 | 从答题/详情返回独立分类页：页面实例与已加载数据保留；同时记录该列表在返回瞬间是否刷新为最新状态 |
| 2 | `390x844/02-exam-category-after-start-fixed.png` | 考试分类页 exam-category（修复后：从开始考试返回） | after-return-refreshed | 390x844 | A2-2-UI-01 修复验证：开始考试后返回独立分类页，分类列表按 examListDirty 自动刷新：可参加 0、进行中 2，过期卡片被移除，显示筛选空态与可加载更多提示 |
| 3 | `390x844/02-exam-category-available.png` | 考试分类页 exam-category（可参加） | top | 390x844 | 独立分类路由 pages/exam-category/exam-category?category=available：标题「可参加考试」、无概览/分类条、2 场可参加考试与数据范围说明 |
| 4 | `390x844/02-hall-after-fix-regression.png` | 考试大厅 hall（修复验证后返回） | after-return-refreshed | 390x844 | 返回考试大厅 Tab：大厅消费 examListDirty 后刷新真实列表，examId=84 与 85 均显示「进行中」，无过期可参加状态 |
| 5 | `390x844/02-hall-after-refresh.png` | 考试大厅 hall（下拉刷新后） | after-pull-refresh | 390x844 | 真实 onPullDownRefresh 重新加载第一页：列表回到已加载 20 / 共 46 场并重新出现加载更多，wx.stopPullDownRefresh 已调用 |
| 6 | `390x844/02-hall-all-loaded.png` | 考试大厅 hall（三页全部加载） | all-loaded-bottom | 390x844 | 连续加载三页后已加载 46 / 共 46 场：底部显示“已展示全部已加载的 46 场考试”，无重复考试卡片 |
| 7 | `390x844/02-hall-all-not-started.png` | 考试大厅 hall（加载全部后：未开始） | filtered-all-loaded | 390x844 | 加载全部 46 场后分类「未开始」筛出 A2-2 未开始验收考试（examId=83），说明分类基于已加载 46 场 |
| 8 | `390x844/02-hall-bottom-page1.png` | 考试大厅 hall（第一页底部） | scrolled-bottom | 390x844 | 第一页 20 条末尾：加载更多按钮显示已加载 20 / 共 46 场，底部提示不被 TabBar 遮挡 |
| 9 | `390x844/02-hall-category-available.png` | 考试大厅 hall（分类：可参加） | filtered | 390x844 | 分类「可参加」筛选：当前已加载 20 场中筛出 2 场（冲突验收/可参加验收），概览计数仍按已加载 20 场口径 |
| 10 | `390x844/02-hall-search-empty.png` | 考试大厅 hall（搜索无结果） | filter-empty | 390x844 | 关键词无匹配：展示筛选空态与「加载更多」引导，不将当前已加载数据的空结果误写为全部考试为空 |
| 11 | `390x844/02-hall-search-keyword.png` | 考试大厅 hall（搜索：可参加） | search-result | 390x844 | 关键词「可参加」仅在已加载 20 场中匹配 1 场（A2-2 可参加验收考试），并展示搜索范围提示 |
| 12 | `390x844/02-hall-top.png` | 考试大厅 hall（顶部） | top | 390x844 | 首页登录后进入考试大厅：真实用户李同学、考试概览、数据口径提示、搜索框、分类 chip 与首批考试卡片 |
| 13 | `390x844/03-detail-404.png` | 考试详情 detail（真实 404） | error-404 | 390x844 | 真实请求 examId=999999 返回 404：受控错误卡片「考试不存在或不可见」，不可重试并保留返回大厅入口 |
| 14 | `390x844/03-detail-available-bottom.png` | 考试详情 detail（可参加，底部） | scrolled-bottom | 390x844 | 详情底部：考试规则、主按钮「前往考试确认」与后端规则提示，全部可见可点击 |
| 15 | `390x844/03-detail-available.png` | 考试详情 detail（可参加） | top | 390x844 | 考试 85 真实详情：页面标题、可参加状态卡片、课程/试卷/起止时间/时长/题量/总分，主按钮为「前往考试确认」而非直接开始 |
| 16 | `390x844/03-detail-in-progress.png` | 考试详情 detail（进行中） | top | 390x844 | 从答题页返回详情：onShow 静默刷新为「考试进行中」，主按钮变为「继续答题」，recordId 与开始记录一致 |
| 17 | `390x844/03-detail-not-started-bottom.png` | 考试详情 detail（未开始，底部） | scrolled-bottom | 390x844 | A2-2-UI-03 修复后重采：禁用主按钮「尚未开始」为浅蓝底深蓝字，文字清晰可读；次按钮「刷新考试状态」完整 |
| 18 | `390x844/03-detail-not-started.png` | 考试详情 detail（未开始） | top | 390x844 | 修复后重采：未开始详情顶部；真实会话登录后访问考试 83 |
| 19 | `390x844/03-detail-submitted.png` | 考试详情 detail（已交卷/已发布） | top | 390x844 | 考试 1 已交卷记录：详情依据结果接口真实发布状态展示「已交卷/已出分」语义与「查看结果」，不展示分数与答案 |
| 20 | `390x844/04-confirm-404.png` | 考试确认页 exam-confirm（真实 404） | error-404 | 390x844 | 确认页请求不存在考试返回 404：显示「考试不存在或不可见」，无开始按钮，提供返回考试大厅 |
| 21 | `390x844/04-confirm-available-bottom.png` | 考试确认页 exam-confirm（可参加，底部） | scrolled-bottom | 390x844 | 确认页底部：考试须知、重要操作提示与「确认并开始考试」主按钮完整可见 |
| 22 | `390x844/04-confirm-available.png` | 考试确认页 exam-confirm（可参加） | top | 390x844 | 确认页顶部：考试名称、可参加状态、课程/试卷/时间/时长/题量/总分核对信息，来源为真实详情接口 |
| 23 | `390x844/04-confirm-missing-id.png` | 考试确认页 exam-confirm（缺少 examId） | error-missing-param | 390x844 | 缺少 examId 参数：受控错误提示，不调用开始接口、不生成 recordId |
| 24 | `390x844/04-confirm-not-started-bottom.png` | 考试确认页 exam-confirm（未开始，底部） | scrolled-bottom | 390x844 | A2-2-UI-03 修复后重采：禁用主按钮「尚未开始」浅蓝底深蓝字清晰可读；次按钮「重新核对状态」完整；未触发开始接口 |
| 25 | `390x844/04-confirm-not-started.png` | 考试确认页 exam-confirm（未开始） | top | 390x844 | 修复后重采：未开始确认页顶部；真实详情数据 |
| 26 | `390x844/05-confirm-409-submitted.png` | 考试确认页 exam-confirm（真实 409 业务冲突） | error-409-submitted | 390x844 | 旧确认页点击「继续答题」触发真实 start 409：后端提示「本场考试已交卷」，展示「无法开始考试」错误卡片、真实语义说明与「重新核对考试状态 / 返回考试大厅」，未进入答题页 |
| 27 | `390x844/05-confirm-after-conflict-result.png` | 结果页 result（来自 409 冲突后重新核对的记录） | result | 390x844 | 从冲突后确认页点击「查看结果」进入旧结果页：展示同一 recordId 的真实成绩，未重复创建考试记录 |
| 28 | `390x844/05-confirm-in-progress-before-conflict.png` | 考试确认页 exam-confirm（提交前：进行中） | in-progress-before-conflict | 390x844 | 真实 409 冲突前置状态：确认页 84 读取到 IN_PROGRESS，主按钮为「继续答题」，准备通过真实 HTTP 提交该记录制造过期状态 |
| 29 | `390x844/05-confirm-reloaded-submitted.png` | 考试确认页 exam-confirm（冲突后重新核对：已交卷已发布） | reloaded-submitted | 390x844 | 点击「重新核对考试状态」后重新读取真实详情与结果发布状态：显示已交卷、成绩已开放、recordId 保持 664，主按钮为「查看结果」 |
| 30 | `390x844/06-answer-started.png` | 答题页 answer（考试 85 已真实开始） | top | 390x844 | 确认页调用真实 start 后 redirectTo 进入既有答题页：recordId 与后端返回/HTTP 详情一致，真实试卷题目与倒计时可见 |
| 31 | `390x844/07-answer-in-progress.png` | 旧页面 answer（recordId=663&examId=85） | top | 390x844 | 旧 answer 路由参数 recordId+examId 兼容：进行中记录恢复答题页，真实试卷、倒计时与第 1 题正常显示 |
| 32 | `390x844/07-history.png` | 旧页面 history | top | 390x844 | 旧历史考试页：真实历史记录首条与 HTTP 对齐，参数与列表状态兼容 |
| 33 | `390x844/07-result.png` | 旧页面 result（recordId=1） | top | 390x844 | 从新版详情点击「查看结果」进入旧结果页：后端真实成绩与题量展示正常，无标准答案/题目明细泄露 |
| 34 | `390x844/07-review.png` | 旧页面 review（recordId=1） | top | 390x844 | 从结果页进入旧答题详情页：真实题目数、得分与解析展示正常，参数 recordId=1 兼容 |
| 35 | `390x844/08-401-login.png` | 登录页（无效 Token 触发真实 401） | 401-redirect | 390x844 | 写入无效 Token 后访问大厅，真实后端返回 401；统一请求层清理本地会话并重定向登录页，页面栈仅 [login]，无循环 |
| 36 | `390x844/08-category-offline.png` | 考试分类页 exam-category（真实后端不可用） | error-offline | 390x844 | 后端不可用时独立分类页显示加载失败与重试入口，不显示分类考试卡片 |
| 37 | `390x844/08-confirm-403-role.png` | 考试确认页 exam-confirm（真实 403：教师角色） | error-403-role | 390x844 | 教师角色会话打开确认页：真实详情接口 403，页面显示「无权访问该考试」且不显示开始按钮/考试信息 |
| 38 | `390x844/08-confirm-offline.png` | 考试确认页 exam-confirm（真实后端不可用） | error-offline | 390x844 | 后端不可用时打开确认页：显示加载失败、网络连接失败说明与重试/返回大厅入口，不显示开始按钮，不误报开始成功 |
| 39 | `390x844/08-guard-login.png` | 登录页（未登录访问受保护页面被守卫拦截） | guard-redirect | 390x844 | 清除本地会话后访问 exam-confirm?examId=85 被统一认证守卫重定向到登录页，页面栈稳定为单个登录页，无路由循环 |
| 40 | `390x844/08-hall-403-role.png` | 考试大厅 hall（真实 403：教师角色访问学生接口） | error-403-role | 390x844 | 使用真实教师账号会话访问学生考试列表：后端返回 403，页面显示受控错误态，不渲染考试卡片/统计，不泄露数据 |
| 41 | `390x844/08-hall-offline.png` | 考试大厅 hall（真实后端不可用） | error-offline | 390x844 | 真实停止 8080 后端后访问大厅：显示「网络连接失败，请检查网络或服务是否可用」错误态与重试入口，不渲染考试卡片与统计 |
| 42 | `390x844/08-hall-timeout.png` | 考试大厅 hall（真实 10 秒请求超时） | error-timeout | 390x844 | 真实本地 TCP 黑洞（accept 后不回包）触发 wx.request 超时：约 10 秒后显示「网络连接超时，请检查网络后重试」错误态，不渲染统计与卡片 |
| 43 | `390x844/08-relogin-hall.png` | 考试大厅（退出后重新登录） | relogin | 390x844 | 重新通过真实登录页登录 student01 后切回大厅：真实数据加载正常（20/46），无路由循环 |
| 44 | `390x844/09-confirm-recovered.png` | 考试确认页 exam-confirm（后端恢复后） | recovered | 390x844 | 后端恢复后重新打开确认页：真实读取到进行中状态、继续答题按钮与 recordId 663 |
| 45 | `390x844/09-hall-recovered-after-timeout.png` | 考试大厅 hall（超时后恢复重试） | recovered-after-timeout | 390x844 | 还原真实 apiBaseUrl 后原超时错误页执行重试：恢复 20/46 场考试与概览数据，错误状态清除 |
| 46 | `390x844/09-hall-recovered.png` | 考试大厅 hall（后端恢复后重试） | recovered | 390x844 | 真实重启后端后原错误页执行重试刷新：恢复 20/46 场真实考试，状态与后端一致（84 已交卷、85 进行中） |
| 47 | `390x844/10-learning-center.png` | 学习中心 learning-center | tab-selected | 390x844 | 学习 Tab 选中状态，真实登录会话下页面正常渲染，五 Tab 底部导航完整可见 |
| 48 | `390x844/11-messages.png` | 消息中心 messages | tab-selected | 390x844 | 消息 Tab 选中状态，真实登录会话下页面正常渲染，五 Tab 底部导航完整可见 |
| 49 | `390x844/12-profile.png` | 我的 profile | tab-selected | 390x844 | 我的 Tab 选中状态，展示真实登录用户信息与退出入口，五 Tab 底部导航完整可见 |
| 50 | `390x844/13-exam-calendar.png` | 考试日历 exam-calendar | loaded | 390x844 | 考试日历真实页面：原有入口仍可打开，数据来自真实考试列表接口（最近 20 场范围） |
| 51 | `390x844/fix-regression-answer-84.png` | 答题页 answer（examId=84 开始后） | top | 390x844 | A2-2-UI-01 回归：点击「确认并开始考试」后进入既有答题页，recordId 与后端详情一致 |
| 52 | `390x844/fix-regression-confirm-84.png` | 考试确认页 exam-confirm（examId=84） | top | 390x844 | A2-2-UI-01 回归：从独立分类页进入 examId=84 确认页，真实状态 AVAILABLE，准备开始考试以触发 examListDirty |

## 4. 375×667（Mac 13-inch and below，23 张，PNG 373×663）

| # | 相对路径 `ui/` | 页面 | 状态/参数 | 尺寸 | 验收说明 |
|---|---|---|---|---|---|
| 1 | `375x667/01-home-top.png` | home (首页) | top | 375x667 逻辑 px | 真实登录态首页顶部：用户、考试概览、口径提示、底部五 Tab 导航（首页选中） |
| 2 | `375x667/02-home-bottom.png` | home (首页) | scrolled-bottom | 375x667 逻辑 px | 首页滚动到底部：最近考试末尾、快捷入口与底部提示完整可见，无横向溢出、不被 TabBar 遮挡 |
| 3 | `375x667/03-hall-top.png` | hall (考试大厅) | top | 375x667 逻辑 px | 考试大厅首屏：hero、真实概览（基于已加载 20 场）、口径提示、搜索、分类条、首张考试卡片与五 Tab（考试选中） |
| 4 | `375x667/04-hall-bottom.png` | hall (考试大厅) | scrolled-bottom | 375x667 逻辑 px | 考试大厅滚动到底部：考试卡片列表末尾与分页/加载更多区域、底部 TabBar 可见且不遮挡内容 |
| 5 | `375x667/05-hall-filter-inprogress.png` | hall (考试大厅) | filter=inProgress | 375x667 逻辑 px | 分类筛选切换为「进行中」：基于已加载 20 场的真实筛选结果 1 场（examId=85） |
| 6 | `375x667/06-category-inprogress-top.png` | exam-category (独立分类页) | category=inProgress | 375x667 逻辑 px | 独立分类页「进行中」：标题、数据范围说明、真实筛选结果 1 场，可返回大厅 |
| 7 | `375x667/07-category-inprogress-bottom.png` | exam-category (独立分类页) | scrolled-bottom | 375x667 逻辑 px | 独立分类页滚动到底部：分页区、下拉刷新提示与数据口径说明完整可见，无横向溢出 |
| 8 | `375x667/08-detail-85-inprogress-bottom.png` | detail (考试详情) | examId=85 IN_PROGRESS(85) scrolled-bottom | 375x667 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 9 | `375x667/08-detail-85-inprogress-top.png` | detail (考试详情) | examId=85 IN_PROGRESS(85) | 375x667 逻辑 px | 真实详情：IN_PROGRESS(85)；状态卡片 进行中，主按钮「继续答题」（可用） |
| 10 | `375x667/10-confirm-85-inprogress-bottom.png` | exam-confirm (考试确认) | examId=85 IN_PROGRESS(85) scrolled-bottom | 375x667 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 11 | `375x667/10-confirm-85-inprogress-top.png` | exam-confirm (考试确认) | examId=85 IN_PROGRESS(85) | 375x667 逻辑 px | 真实确认页：IN_PROGRESS(85)；状态 进行中，主按钮「继续答题」（可用） |
| 12 | `375x667/12-detail-84-submitted-bottom.png` | detail (考试详情) | examId=84 SUBMITTED(84) scrolled-bottom | 375x667 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 13 | `375x667/12-detail-84-submitted-top.png` | detail (考试详情) | examId=84 SUBMITTED(84) | 375x667 逻辑 px | 真实详情：SUBMITTED(84)；状态卡片 已交卷，主按钮「查看结果」（可用） |
| 14 | `375x667/14-confirm-84-submitted-bottom.png` | exam-confirm (考试确认) | examId=84 SUBMITTED(84) scrolled-bottom | 375x667 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 15 | `375x667/14-confirm-84-submitted-top.png` | exam-confirm (考试确认) | examId=84 SUBMITTED(84) | 375x667 逻辑 px | 真实确认页：SUBMITTED(84)；状态 已交卷，主按钮「查看结果」（可用） |
| 16 | `375x667/16-detail-83-notstarted-bottom.png` | detail (考试详情) | examId=83 NOT_STARTED(83) scrolled-bottom | 375x667 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 17 | `375x667/16-detail-83-notstarted-top.png` | detail (考试详情) | examId=83 NOT_STARTED(83) | 375x667 逻辑 px | 真实详情：NOT_STARTED(83)；状态卡片 未开始，主按钮「尚未开始」（禁用） |
| 18 | `375x667/18-confirm-83-notstarted-bottom.png` | exam-confirm (考试确认) | examId=83 NOT_STARTED(83) scrolled-bottom | 375x667 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 19 | `375x667/18-confirm-83-notstarted-top.png` | exam-confirm (考试确认) | examId=83 NOT_STARTED(83) | 375x667 逻辑 px | 真实确认页：NOT_STARTED(83)；状态 未开始，主按钮「尚未开始」（禁用） |
| 20 | `375x667/20-answer-663.png` | answer (在线答题，既有页面) | recordId=663 IN_PROGRESS | 375x667 逻辑 px | 既有 answer 页兼容：真实进行中记录 663 加载，倒计时/题目/操作区布局正常 |
| 21 | `375x667/21-result-664.png` | result (考试成绩，既有页面) | recordId=664 SUBMITTED | 375x667 逻辑 px | 既有 result 页兼容：真实已交卷记录 664 结果展示与操作按钮布局正常 |
| 22 | `375x667/22-review-664.png` | review (答题详情，既有页面) | recordId=664 SUBMITTED | 375x667 逻辑 px | 既有 review 页兼容：真实已交卷记录 664 历史答题详情与选项展示正常 |
| 23 | `375x667/23-history.png` | history (历史考试，既有页面) | top | 375x667 逻辑 px | 既有 history 页兼容：历史考试列表首屏（30 条）布局正常 |

## 5. 430×932（iPhone 14/15 Pro Max，23 张，PNG 306×663）

| # | 相对路径 `ui/` | 页面 | 状态/参数 | 尺寸 | 验收说明 |
|---|---|---|---|---|---|
| 1 | `430x932/01-home-top.png` | home (首页) | top | 430x932 逻辑 px | 真实登录态首页顶部：用户、考试概览、口径提示、底部五 Tab 导航（首页选中） |
| 2 | `430x932/02-home-bottom.png` | home (首页) | scrolled-bottom | 430x932 逻辑 px | 首页滚动到底部：最近考试末尾、快捷入口与底部提示完整可见，无横向溢出、不被 TabBar 遮挡 |
| 3 | `430x932/03-hall-top.png` | hall (考试大厅) | top | 430x932 逻辑 px | 考试大厅首屏：hero、真实概览（基于已加载 20 场）、口径提示、搜索、分类条、首张考试卡片与五 Tab（考试选中） |
| 4 | `430x932/04-hall-bottom.png` | hall (考试大厅) | scrolled-bottom | 430x932 逻辑 px | 考试大厅滚动到底部：考试卡片列表末尾与分页/加载更多区域、底部 TabBar 可见且不遮挡内容 |
| 5 | `430x932/05-hall-filter-inprogress.png` | hall (考试大厅) | filter=inProgress | 430x932 逻辑 px | 分类筛选切换为「进行中」：基于已加载 20 场的真实筛选结果 1 场（examId=85） |
| 6 | `430x932/06-category-inprogress-top.png` | exam-category (独立分类页) | category=inProgress | 430x932 逻辑 px | 独立分类页「进行中」：标题、数据范围说明、真实筛选结果 1 场，可返回大厅 |
| 7 | `430x932/07-category-inprogress-bottom.png` | exam-category (独立分类页) | scrolled-bottom | 430x932 逻辑 px | 独立分类页滚动到底部：分页区、下拉刷新提示与数据口径说明完整可见，无横向溢出 |
| 8 | `430x932/08-detail-85-inprogress-bottom.png` | detail (考试详情) | examId=85 IN_PROGRESS(85) scrolled-bottom | 430x932 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 9 | `430x932/08-detail-85-inprogress-top.png` | detail (考试详情) | examId=85 IN_PROGRESS(85) | 430x932 逻辑 px | 真实详情：IN_PROGRESS(85)；状态卡片 进行中，主按钮「继续答题」（可用） |
| 10 | `430x932/10-confirm-85-inprogress-bottom.png` | exam-confirm (考试确认) | examId=85 IN_PROGRESS(85) scrolled-bottom | 430x932 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 11 | `430x932/10-confirm-85-inprogress-top.png` | exam-confirm (考试确认) | examId=85 IN_PROGRESS(85) | 430x932 逻辑 px | 真实确认页：IN_PROGRESS(85)；状态 进行中，主按钮「继续答题」（可用） |
| 12 | `430x932/12-detail-84-submitted-bottom.png` | detail (考试详情) | examId=84 SUBMITTED(84) scrolled-bottom | 430x932 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 13 | `430x932/12-detail-84-submitted-top.png` | detail (考试详情) | examId=84 SUBMITTED(84) | 430x932 逻辑 px | 真实详情：SUBMITTED(84)；状态卡片 已交卷，主按钮「查看结果」（可用） |
| 14 | `430x932/14-confirm-84-submitted-bottom.png` | exam-confirm (考试确认) | examId=84 SUBMITTED(84) scrolled-bottom | 430x932 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 15 | `430x932/14-confirm-84-submitted-top.png` | exam-confirm (考试确认) | examId=84 SUBMITTED(84) | 430x932 逻辑 px | 真实确认页：SUBMITTED(84)；状态 已交卷，主按钮「查看结果」（可用） |
| 16 | `430x932/16-detail-83-notstarted-bottom.png` | detail (考试详情) | examId=83 NOT_STARTED(83) scrolled-bottom | 430x932 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 17 | `430x932/16-detail-83-notstarted-top.png` | detail (考试详情) | examId=83 NOT_STARTED(83) | 430x932 逻辑 px | 真实详情：NOT_STARTED(83)；状态卡片 未开始，主按钮「尚未开始」（禁用） |
| 18 | `430x932/18-confirm-83-notstarted-bottom.png` | exam-confirm (考试确认) | examId=83 NOT_STARTED(83) scrolled-bottom | 430x932 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 19 | `430x932/18-confirm-83-notstarted-top.png` | exam-confirm (考试确认) | examId=83 NOT_STARTED(83) | 430x932 逻辑 px | 真实确认页：NOT_STARTED(83)；状态 未开始，主按钮「尚未开始」（禁用） |
| 20 | `430x932/20-answer-663.png` | answer (在线答题，既有页面) | recordId=663 IN_PROGRESS | 430x932 逻辑 px | 既有 answer 页兼容：真实进行中记录 663 加载，倒计时/题目/操作区布局正常 |
| 21 | `430x932/21-result-664.png` | result (考试成绩，既有页面) | recordId=664 SUBMITTED | 430x932 逻辑 px | 既有 result 页兼容：真实已交卷记录 664 结果展示与操作按钮布局正常 |
| 22 | `430x932/22-review-664.png` | review (答题详情，既有页面) | recordId=664 SUBMITTED | 430x932 逻辑 px | 既有 review 页兼容：真实已交卷记录 664 历史答题详情与选项展示正常 |
| 23 | `430x932/23-history.png` | history (历史考试，既有页面) | top | 430x932 逻辑 px | 既有 history 页兼容：历史考试列表首屏（30 条）布局正常 |

## 6. 768×1024（自定义平板 A2-1 768x1024，23 张，PNG 498×663）

| # | 相对路径 `ui/` | 页面 | 状态/参数 | 尺寸 | 验收说明 |
|---|---|---|---|---|---|
| 1 | `768x1024/01-home-top.png` | home (首页) | top | 768x1024 逻辑 px | 真实登录态首页顶部：用户、考试概览、口径提示、底部五 Tab 导航（首页选中） |
| 2 | `768x1024/02-home-bottom.png` | home (首页) | scrolled-bottom | 768x1024 逻辑 px | 首页滚动到底部：最近考试末尾、快捷入口与底部提示完整可见，无横向溢出、不被 TabBar 遮挡 |
| 3 | `768x1024/03-hall-top.png` | hall (考试大厅) | top | 768x1024 逻辑 px | 考试大厅首屏：hero、真实概览（基于已加载 20 场）、口径提示、搜索、分类条、首张考试卡片与五 Tab（考试选中） |
| 4 | `768x1024/04-hall-bottom.png` | hall (考试大厅) | scrolled-bottom | 768x1024 逻辑 px | 考试大厅滚动到底部：考试卡片列表末尾与分页/加载更多区域、底部 TabBar 可见且不遮挡内容 |
| 5 | `768x1024/05-hall-filter-inprogress.png` | hall (考试大厅) | filter=inProgress | 768x1024 逻辑 px | 分类筛选切换为「进行中」：基于已加载 20 场的真实筛选结果 1 场（examId=85） |
| 6 | `768x1024/06-category-inprogress-top.png` | exam-category (独立分类页) | category=inProgress | 768x1024 逻辑 px | 独立分类页「进行中」：标题、数据范围说明、真实筛选结果 1 场，可返回大厅 |
| 7 | `768x1024/07-category-inprogress-bottom.png` | exam-category (独立分类页) | scrolled-bottom | 768x1024 逻辑 px | 独立分类页滚动到底部：分页区、下拉刷新提示与数据口径说明完整可见，无横向溢出 |
| 8 | `768x1024/08-detail-85-inprogress-bottom.png` | detail (考试详情) | examId=85 IN_PROGRESS(85) scrolled-bottom | 768x1024 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 9 | `768x1024/08-detail-85-inprogress-top.png` | detail (考试详情) | examId=85 IN_PROGRESS(85) | 768x1024 逻辑 px | 真实详情：IN_PROGRESS(85)；状态卡片 进行中，主按钮「继续答题」（可用） |
| 10 | `768x1024/10-confirm-85-inprogress-bottom.png` | exam-confirm (考试确认) | examId=85 IN_PROGRESS(85) scrolled-bottom | 768x1024 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 11 | `768x1024/10-confirm-85-inprogress-top.png` | exam-confirm (考试确认) | examId=85 IN_PROGRESS(85) | 768x1024 逻辑 px | 真实确认页：IN_PROGRESS(85)；状态 进行中，主按钮「继续答题」（可用） |
| 12 | `768x1024/12-detail-84-submitted-bottom.png` | detail (考试详情) | examId=84 SUBMITTED(84) scrolled-bottom | 768x1024 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 13 | `768x1024/12-detail-84-submitted-top.png` | detail (考试详情) | examId=84 SUBMITTED(84) | 768x1024 逻辑 px | 真实详情：SUBMITTED(84)；状态卡片 已交卷，主按钮「查看结果」（可用） |
| 14 | `768x1024/14-confirm-84-submitted-bottom.png` | exam-confirm (考试确认) | examId=84 SUBMITTED(84) scrolled-bottom | 768x1024 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 15 | `768x1024/14-confirm-84-submitted-top.png` | exam-confirm (考试确认) | examId=84 SUBMITTED(84) | 768x1024 逻辑 px | 真实确认页：SUBMITTED(84)；状态 已交卷，主按钮「查看结果」（可用） |
| 16 | `768x1024/16-detail-83-notstarted-bottom.png` | detail (考试详情) | examId=83 NOT_STARTED(83) scrolled-bottom | 768x1024 逻辑 px | 详情滚动到底部：考试规则、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 17 | `768x1024/16-detail-83-notstarted-top.png` | detail (考试详情) | examId=83 NOT_STARTED(83) | 768x1024 逻辑 px | 真实详情：NOT_STARTED(83)；状态卡片 未开始，主按钮「尚未开始」（禁用） |
| 18 | `768x1024/18-confirm-83-notstarted-bottom.png` | exam-confirm (考试确认) | examId=83 NOT_STARTED(83) scrolled-bottom | 768x1024 逻辑 px | 确认页滚动到底部：考试须知、重要操作提示、操作按钮与提示完整可见，不被底部/安全区遮挡 |
| 19 | `768x1024/18-confirm-83-notstarted-top.png` | exam-confirm (考试确认) | examId=83 NOT_STARTED(83) | 768x1024 逻辑 px | 真实确认页：NOT_STARTED(83)；状态 未开始，主按钮「尚未开始」（禁用） |
| 20 | `768x1024/20-answer-663.png` | answer (在线答题，既有页面) | recordId=663 IN_PROGRESS | 768x1024 逻辑 px | 既有 answer 页兼容：真实进行中记录 663 加载，倒计时/题目/操作区布局正常 |
| 21 | `768x1024/21-result-664.png` | result (考试成绩，既有页面) | recordId=664 SUBMITTED | 768x1024 逻辑 px | 既有 result 页兼容：真实已交卷记录 664 结果展示与操作按钮布局正常 |
| 22 | `768x1024/22-review-664.png` | review (答题详情，既有页面) | recordId=664 SUBMITTED | 768x1024 逻辑 px | 既有 review 页兼容：真实已交卷记录 664 历史答题详情与选项展示正常 |
| 23 | `768x1024/23-history.png` | history (历史考试，既有页面) | top | 768x1024 逻辑 px | 既有 history 页兼容：历史考试列表首屏（30 条）布局正常 |

## 7. 修复前对照截图（`ui/defects/`，9 张，不计入主交付截图）

| # | 文件 | 对应缺陷 | 说明 |
|---|---|---|---|
| 1 | `defects/375-confirm-disabled-low-contrast-before.png` | A2-2-UI-03 | 375 确认页（未开始）底部修复前对照 |
| 2 | `defects/390-confirm-disabled-low-contrast-before.png` | A2-2-UI-03 | 390 确认页（未开始）底部：禁用主按钮被微信默认 disabled 样式覆盖，白字近白底，几乎不可读 |
| 3 | `defects/390-detail-disabled-low-contrast-before.png` | A2-2-UI-03 | 390 详情页（未开始）底部：同样存在禁用主按钮低对比 |
| 4 | `defects/430-confirm-disabled-low-contrast-before.png` | A2-2-UI-03 | 430 确认页（未开始）底部修复前对照 |
| 5 | `defects/768-confirm-button-clipped-before.png` | A2-2-UI-02 | 768 确认页底部：次按钮「返回考试详情」被截断为「返回考试」 |
| 6 | `defects/768-confirm-button-clipped-zoom.png` | A2-2-UI-02 | 上图的 2× 放大核对图（便于人工确认截断） |
| 7 | `defects/768-detail-before.png` | A2-2-UI-02 | 768 详情页顶部修复前对照 |
| 8 | `defects/768-detail-bottom-before.png` | A2-2-UI-02 | 768 详情页底部修复前对照（「刷新考试状态」等 6 字按钮被截断） |
| 9 | `defects/768-hall-pager-before.png` | A2-2-UI-02 | 768 大厅底部：分页按钮「加载更多（已加载 20 / 共 46 场）」因默认 184px 宽度折成两行 |

## 8. 截图元数据与运行证据 JSON

| JSON 文件（`docs/evidence/v11-a2-2/` 下） | 用途 |
|---|---|
| `automated-results.json` | 44 项页面自动化与静态检查结果（PASS 44/44） |
| `official-compiler-check.json` | 微信官方 `wcc.exe` 17/17、`wcsc.exe` 18/18 编译结果 |
| `http-a2-2.json` | 18 项真实 HTTP 接口联调结果（PASS 18/18） |
| `test-data.json` | 通过教师真实接口创建/发布的 83/84/85 三场验收考试信息（不含任何账号密码/Token） |
| `mvn-test-summary.json` | 后端 `mvn test` 回归摘要（200 tests，0 失败，BUILD SUCCESS） |
| `ui/online-390x844.json`、`ui/online-390x844-pre-fix.json` | 390 首轮在线流程（14 checks/16 截图；保留缺陷发现现场） |
| `ui/fix-regression-390x844.json` | A2-2-UI-01 修复后分类页自动刷新回归（3 张，真实点击开始→答题→返回） |
| `ui/fix-regression-hall-390x844.json` | 返回大厅消费 `examListDirty` 后刷新（1 张） |
| `ui/online-rest-390x844.json` | 未开始/已交卷/旧页面/404/登录守卫/重新登录（10 checks/14 张） |
| `ui/conflict-409-390x844.json` | 真实外部交卷后旧确认页触发后端 409 与重新核对（5 checks/4 张） |
| `ui/errors-390x844.json` | 真实 401、403、后端停止、重启恢复、TCP 黑洞超时与恢复（6 checks/10 张） |
| `ui/fix-size-390x844.json` | 390 禁用按钮对比度修复后重采（2 checks/4 张） |
| `ui/tabs-compat-390x844.json` | 学习/消息/我的/考试日历兼容截图（4 checks/4 张） |
| `ui/size-375x667.json`、`size-430x932.json`、`size-768x1024.json` | 四档中三档重采后的 23 张截图元数据与 23 次布局边界审计（412 个元素，0 越界） |

> 核对：390 主截图 52 张；375/430/768 各 23 张；主截图合计 121 张；缺陷对照 9 张。元数据缺失：390=0，375=0，430=0，768=0。
