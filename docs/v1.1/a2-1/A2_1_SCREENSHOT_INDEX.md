# 考易通 EasyExam V1.1 A2-1 真实截图索引

> 日期：2026-12-16
> 分支：`feature/v1.1-a2-student-exam`
> 基线：`34e8365`
> 截图来源：微信开发者工具真实模拟器运行 `easyexam-miniprogram`，由 `miniprogram-automator` 的 `mp.screenshot()` 捕获原始 PNG；**未使用代码绘图、浏览器模拟截图或任何伪造图片**。
> 保存根目录：`docs/evidence/v11-a2-1/ui/`
> 截图总数：**73 张 PNG**（390×844：28；375×667：15；430×932：15；768×1024：15），另附 9 份运行证据 JSON。

## 1. 规格与阅读说明

| 验收尺寸（CSS px） | 设备/型号 | PNG 输出尺寸 | 张数 |
|---|---|---|---|
| 390×844 | iPhone 12/13 (Pro)，DPR 3 | 307×663 | 28 |
| 375×667 | Mac 13-inch and below，DPR 2 | 373×663 | 15 |
| 430×932 | iPhone 14/15 Pro Max，DPR 3 | 306×663 | 15 |
| 768×1024 | 自定义 `A2-1 768x1024`，DPR 2 | 498×663 | 15 |

每张截图的 `file / width / height / page / size / state / result / note` 元数据同时保存在对应 `size-*.json` 或阶段 JSON 的 `shots/screenshots` 字段中。所有截图均人工查看后记录为 PASS。

## 2. 八类必需截图覆盖对照

| 必需类别 | 覆盖文件（四档尺寸均具备） | 状态 |
|---|---|---|
| 1. 首页完整页面 | 各尺寸 `01-home-top.png` + `01-home-bottom.png`（首屏与滚动到底，合并覆盖完整首页） | PASS |
| 2. 五 Tab 导航状态 | 各尺寸 `01-home-top.png`（首页选中）、`02-tab-hall.png`（考试选中）、`03-learning.png`（学习选中）、`04-messages.png`（消息选中）、`05-profile.png`（我的选中） | PASS |
| 3. 考试大厅 | 各尺寸 `02-tab-hall.png`、`02-tab-hall-bottom.png` | PASS |
| 4. 学习中心 | 各尺寸 `03-learning.png`、`03-learning-bottom.png`；390 另含 `03-learning-toast.png` | PASS |
| 5. 消息中心 | 各尺寸 `04-messages.png`；390 另含 `08-offline-messages-empty.png` | PASS |
| 6. 我的页面 | 各尺寸 `05-profile.png`、`05-profile-bottom.png`；390 另含离线状态 | PASS |
| 7. 考试日历 | 各尺寸 `06-calendar.png`、`06-calendar-bottom.png`；390 另含下一月/选中日期/空月份/离线/恢复 | PASS |
| 8. 旧页面兼容运行 | 各尺寸 `07-detail.png`、`07-result.png`、`07-review.png`、`07-history.png`；390 另含 `07-answer-409.png` | PASS |

---

## 3. 390×844（iPhone 12/13 (Pro)，28 张，PNG 307×663）

| 文件（`ui/390x844/`） | 页面 / 状态 | 验收结果与说明 |
|---|---|---|
| `00-login.png` | 登录页默认态 | PASS：学生端登录页、默认用户名 student01、密码为空、真实入口 |
| `01-home-top.png` | 首页顶部（首页 Tab 选中） | PASS：李同学/学生/账号 student01、概览 0/0/16、43 场与最近 20 场口径、最近考试卡片 |
| `01-home-bottom.png` | 首页滚动到底 | PASS：最近考试末尾、常用入口 4 卡片、下拉刷新提示完整可见 |
| `02-tab-hall.png` | 考试大厅（考试 Tab 选中） | PASS：共 43 场考试、首张已交卷考试卡片与五 Tab 导航 |
| `03-learning.png` | 学习中心（学习 Tab 选中） | PASS：学习入口 4 项、最近考试记录卡片 |
| `03-learning-toast.png` | 学习中心占位提示 | PASS：点击错题本展示「功能建设中」toast，仍停留学习页 |
| `04-messages.png` | 消息中心（消息 Tab 选中） | PASS：真实空状态「暂无消息」，无伪造消息 |
| `05-profile.png` | 我的（我的 Tab 选中） | PASS：真实用户信息与账号信息、个人设置、退出登录 |
| `06-calendar.png` | 考试日历默认月 | PASS：2026 年 12 月、22 个考试日标记、选中 12-10、范围提示与当日考试 |
| `06-calendar-next-month.png` | 考试日历下一月 | PASS：2027 年 1 月、10 个考试日标记、日期切换正常 |
| `06-calendar-selected.png` | 考试日历点击日期 | PASS：选中 2026-12-11，显示当日 20 场考试卡片 |
| `06-calendar-empty-month.png` | 考试日历空月份 | PASS：2027 年 2 月无考试，显示「本月暂无考试安排」空态与底部说明 |
| `07-detail.png` | 旧页面 detail?examId=1 | PASS：考试详情、已交卷状态、查看成绩按钮 |
| `07-result.png` | 旧页面 result?recordId=1 | PASS：后端成绩 80 分、统计项与操作按钮 |
| `07-review.png` | 旧页面 review?recordId=1 | PASS：答题详情 5 题、实际得分 80、选项与判分展示 |
| `07-history.png` | 旧页面 history | PASS：29 条历史记录与成绩卡片 |
| `07-answer-409.png` | 旧页面 answer?recordId=1 真实 409 | PASS：错误「本场考试已交卷」+ 原生弹窗「无法继续答题 / 确定」，真实点击确定后回大厅 |
| `08-offline-home-error.png` | 首页·后端不可用错误态 | PASS：真实 ECONNREFUSED，错误文案 + 重新加载，无概览/统计卡片 |
| `08-offline-hall-error.png` | 考试大厅·后端不可用错误态 | PASS：错误卡片 + 重新加载，不渲染考试卡片/计数 |
| `08-offline-learning-error.png` | 学习中心·后端不可用错误态 | PASS：学习入口保留，最近记录区错误卡片 + 重新加载 |
| `08-offline-messages-empty.png` | 消息中心·后端不可用 | PASS：本地空态正常显示，不受后端停机影响 |
| `08-offline-profile-error.png` | 我的·后端不可用 | PASS：保留缓存用户信息，同时显示错误卡片与重新加载 |
| `08-offline-calendar-error.png` | 考试日历·后端不可用错误态 | PASS：不渲染日历/空态，仅显示错误与重新加载 |
| `08-timeout-home-error.png` | 首页·真实 10 秒请求超时 | PASS：TCP 黑洞触发 10934 ms 超时，显示「网络连接超时，请检查网络后重试」 |
| `09-recovered-calendar.png` | 后端恢复后日历重试 | PASS：原错误页重试成功，恢复 22 个考试日与 43 场口径提示 |
| `09-recovered-hall.png` | 后端恢复后考试大厅 | PASS：重新请求成功，恢复 20 张卡片/共 43 场 |
| `09-recovered-home.png` | 后端恢复后首页 | PASS：恢复概览 0/0/16、43/29 数据口径、4 张最近考试卡片 |
| `09-recovered-after-timeout.png` | 超时错误页重试恢复 | PASS：apiBaseUrl 还原后原错误页重试成功，恢复真实首页数据 |

---

## 4. 375×667（Mac 13-inch and below，15 张，PNG 373×663）

| 文件（`ui/375x667/`） | 页面 / 状态 | 验收结果 |
|---|---|---|
| `01-home-top.png` | 首页顶部（首页 Tab 选中） | PASS：小屏无挤压、概览 0/0/16、最近考试首卡片 |
| `01-home-bottom.png` | 首页滚动到底 | PASS：常用入口两列、下拉刷新提示完整可见，无 TabBar 遮挡 |
| `02-tab-hall.png` | 考试大厅（考试 Tab 选中） | PASS：共 43 场、考试卡片与长标题换行正常 |
| `02-tab-hall-bottom.png` | 考试大厅滚动到底 | PASS：列表末尾与提示完整可见 |
| `03-learning.png` | 学习中心（学习 Tab 选中） | PASS：学习入口完整、最近记录首条 |
| `03-learning-bottom.png` | 学习中心滚动到底 | PASS：3 条最近记录与底部提示可见，无遮挡 |
| `04-messages.png` | 消息中心（消息 Tab 选中） | PASS：空状态卡片居中 |
| `05-profile.png` | 我的（我的 Tab 选中） | PASS：真实用户与账号信息，页面可滚动 |
| `05-profile-bottom.png` | 我的滚动到底 | PASS：退出登录按钮与说明完整可见 |
| `06-calendar.png` | 考试日历 | PASS：2026-12、22 个标记、口径提示、日历卡片无溢出 |
| `06-calendar-bottom.png` | 考试日历滚动到底 | PASS：当日考试卡片与底部说明完整可见 |
| `07-detail.png` | 旧页面 detail | PASS：考试详情与按钮，标题正常换行 |
| `07-result.png` | 旧页面 result | PASS：80 分与成绩卡片，按钮可滚动查看 |
| `07-review.png` | 旧页面 review | PASS：答题详情首屏正常 |
| `07-history.png` | 旧页面 history | PASS：历史考试卡片正常 |

---

## 5. 430×932（iPhone 14/15 Pro Max，15 张，PNG 306×663）

| 文件（`ui/430x932/`） | 页面 / 状态 | 验收结果 |
|---|---|---|
| `01-home-top.png` | 首页顶部（首页 Tab 选中） | PASS：大屏布局、安全区/刘海正常、概览与最近考试 |
| `01-home-bottom.png` | 首页滚动到底 | PASS：常用入口与刷新提示完整可见 |
| `02-tab-hall.png` | 考试大厅（考试 Tab 选中） | PASS：大屏卡片与横向空间协调 |
| `02-tab-hall-bottom.png` | 考试大厅滚动到底 | PASS：列表末尾与提示完整可见 |
| `03-learning.png` | 学习中心（学习 Tab 选中） | PASS：学习入口与最近记录首屏 |
| `03-learning-bottom.png` | 学习中心滚动到底 | PASS：3 条记录与底部提示完整可见 |
| `04-messages.png` | 消息中心（消息 Tab 选中） | PASS：空状态居中 |
| `05-profile.png` | 我的（我的 Tab 选中） | PASS：真实用户信息、退出按钮首屏完整可见 |
| `05-profile-bottom.png` | 我的滚动到底 | PASS：退出按钮与说明完整可见 |
| `06-calendar.png` | 考试日历 | PASS：22 个标记、范围提示、当日考试 |
| `06-calendar-bottom.png` | 考试日历滚动到底 | PASS：底部说明完整可见且位于安全区上方 |
| `07-detail.png` | 旧页面 detail | PASS：考试详情与按钮正常 |
| `07-result.png` | 旧页面 result | PASS：80 分成绩页与三个操作按钮正常 |
| `07-review.png` | 旧页面 review | PASS：答题详情正常 |
| `07-history.png` | 旧页面 history | PASS：历史考试列表正常 |

---

## 6. 768×1024（自定义平板尺寸，15 张，PNG 498×663）

| 文件（`ui/768x1024/`） | 页面 / 状态 | 验收结果 |
|---|---|---|
| `01-home-top.png` | 首页顶部（首页 Tab 选中） | PASS：平板宽度下内容铺满、页边距一致、无溢出 |
| `01-home-bottom.png` | 首页滚动到底 | PASS：常用入口两列与刷新提示完整可见 |
| `02-tab-hall.png` | 考试大厅（考试 Tab 选中） | PASS：卡片横向空间利用合理、文字正常 |
| `02-tab-hall-bottom.png` | 考试大厅滚动到底 | PASS：列表末尾与提示完整可见 |
| `03-learning.png` | 学习中心（学习 Tab 选中） | PASS：入口与记录卡片正常、五等分 TabBar 正常显示 |
| `03-learning-bottom.png` | 学习中心滚动到底 | PASS：3 条记录与底部提示完整可见 |
| `04-messages.png` | 消息中心（消息 Tab 选中） | PASS：空状态居中、宽屏留白合理 |
| `05-profile.png` | 我的（我的 Tab 选中） | PASS：真实用户信息、账号信息卡片正常 |
| `05-profile-bottom.png` | 我的滚动到底 | PASS：退出按钮与说明完整可见 |
| `06-calendar.png` | 考试日历 | PASS：宽屏下日历格子、范围提示、导航按钮布局正常 |
| `06-calendar-bottom.png` | 考试日历滚动到底 | PASS：底部说明完整可见、不被遮挡 |
| `07-detail.png` | 旧页面 detail | PASS：详情卡片与长文本正常 |
| `07-result.png` | 旧页面 result | PASS：成绩页正常 |
| `07-review.png` | 旧页面 review | PASS：答题详情正常 |
| `07-history.png` | 旧页面 history | PASS：历史列表正常 |

---

## 7. 运行证据 JSON 索引（`ui/`）

| 文件 | 关键内容 | 状态 |
|---|---|---|
| `online-phase-390x844.json` | 真实登录、首页数据/口径、五 Tab、旧页面、日历、409、已登录访问 login、退出登录（7 项检查 PASS） | PASS |
| `guard-and-401-390x844.json` | 无效 token 401 + 首页三并发 401 单次跳登录；退出后无 token 进入 detail/home/index 跳登录（2 项 PASS） | PASS |
| `login-for-offline-390x844.json` | 离线前真实登录首页 loaded 与 token 存在 | PASS |
| `offline-390x844.json` | 真实停后端下首页/大厅/学习/消息/我的/日历错误态与重试（6 项 PASS） | PASS |
| `recovery-390x844.json` | 真实重启后端后日历重试与各 Tab 重新请求成功（2 项 PASS） | PASS |
| `timeout-390x844.json` | 真实 TCP 黑洞 10s 超时（10934 ms、3 TCP 连接）与重试恢复（2 项 PASS） | PASS |
| `size-375x667.json` | 375×667 运行环境、页面数据、230 元素边界检查（0 issues）、15 张截图元数据 | PASS |
| `size-430x932.json` | 430×932 运行环境、页面数据、230 元素边界检查（0 issues）、15 张截图元数据 | PASS |
| `size-768x1024.json` | 768×1024 运行环境、页面数据、230 元素边界检查（0 issues）、15 张截图元数据 | PASS |

旧阻塞证据 `docs/evidence/v11-a2-1/devtools-blocker.json` 与既有自动化证据 `automated-results.json`、`official-compiler-check.json`、`http-aggregation.json` 原样保留，未被覆盖或删除。