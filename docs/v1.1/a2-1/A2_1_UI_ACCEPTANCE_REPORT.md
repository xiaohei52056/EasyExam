# 考易通 EasyExam V1.1 A2-1 UI 与视觉验收报告

> 阶段：V1.1 A2-1
> 日期：2026-12-16
> 分支：`feature/v1.1-a2-student-exam`
> 证据：`docs/evidence/v11-a2-1/official-compiler-check.json`、`automated-results.json`、`devtools-blocker.json`
>
> **视觉验收结论：BLOCKED（未完成，不可标记 PASS）**
> - 视觉规范、图标资产、统一状态组件、官方 WXML/WXSS 编译检查：已完成并通过。
> - 微信开发者工具模拟器真实渲染、四档尺寸检查、8 类页面截图：**未完成**。原因：微信开发者工具会话未登录，无法打开项目或启动自动化调试。本报告未伪造任何截图或真机结论。

---

## 1. 视觉方向

按任务书采用「精致、现代、简洁的教育产品风格」：

- 统一品牌蓝 + 浅蓝页面背景；白色圆角卡片 + 轻量阴影。
- 顶部 Hero 卡片使用轻量品牌渐变（`#0b3d91 → #1f6feb → #38bdf8`），不做复杂装饰。
- 避免大面积纯色块堆叠、密集后台表格；信息以卡片/标签/留白分区。
- 五个 Tab 共用 `app.wxss` 中统一的 `.page`、`.hero`、`.card`、`.section-head`、`.badge`、`.btn` 等基础样式。
- 加载、空、错误状态统一使用全局组件 `components/state-view`。

---

## 2. 设计 Token 与统一规范

| 项目 | 规范值 | 定义位置 |
|---|---|---|
| 品牌主色 / 交互蓝 | `#1f6feb` | `app.wxss`、`app.json` tabBar selectedColor |
| 导航深蓝 | `#0b3d91` | `app.json` window、Hero 渐变起点 |
| 页面背景色 | `#eef3fb` | `app.wxss page`、`app.json` window.backgroundColor |
| 卡片背景 | `#ffffff` | `app.wxss .card` |
| 主文字色 | `#101828`（标题）/ `#1f2937`（正文） | `app.wxss` |
| 次级文字色 | `#667085` | `app.wxss`、tabBar color |
| 辅助/弱文字色 | `#98a2b3` | 页面辅助说明 |
| 状态色 | 绿 `state-ready`、蓝 `state-progress`、橙 `state-wait`、灰 `state-done`、红 `state-ended` | `app.wxss` |
| 危险操作 | 文字 `#b42318`、底 `#fee4e2` | `.btn-danger` |
| 卡片圆角 | `22rpx`（Hero `28rpx`） | `app.wxss` |
| 卡片阴影 | `0 10rpx 30rpx rgba(15,23,42,0.06)` | `app.wxss .card` |
| 卡片间距 | `margin-top: 24rpx` | `app.wxss .card` |
| 页面左右边距 | `28rpx` | `app.wxss .page` |
| 标题字号 | Hero `44rpx`；分区 `31rpx`；卡片 `30rpx` | `app.wxss` |
| 内容字号 | 正文 `28rpx`；次要内容 `25rpx` | `app.wxss` |
| 辅助字号 | `22–24rpx` | `app.wxss` 及各页 |
| 按钮尺寸 | 主按钮高 `88rpx`、圆角 `999rpx`；紧凑按钮 `76rpx` | `app.wxss .btn/.btn-compact` |
| 页面底部留白 | 普通页 `60rpx`；Tab 页 `.page-tab` `44rpx` | `app.wxss` |

---

## 3. 统一状态组件 `state-view`

全局注册（`app.json.usingComponents`）：`"state-view": "/components/state-view/state-view"`。

| 属性 | 类型 | 说明 |
|---|---|---|
| `state` | String | `loading` / `empty` / `error` |
| `title` | String | 状态标题 |
| `description` | String | 状态说明/真实错误文案 |
| `show-retry` | Boolean | 是否显示重试按钮 |
| `retry-text` | String | 默认「重新加载」 |
| `bind:retry` | Event | 点击重试回调 |

视觉：

- loading：品牌蓝旋转圈（`.state-spinner`）
- empty：轻量横线空状态符号
- error：红色圆形 `!` 符号 + 错误文案 + 重试按钮
- 使用页面：首页、考试大厅、学习中心、消息中心、考试日历；我的 Tab 使用卡片内加载/错误样式以保留缓存信息。

---

## 4. TabBar 图标规范与验收

### 4.1 规格

| 项目 | 规范 |
|---|---|
| 数量 | 五组，共 10 张 PNG |
| 尺寸 | 81×81 px |
| 格式 | PNG，8-bit RGBA（colorType=6），透明背景 |
| 普通态颜色 | 中性灰 `#667085` |
| 选中态颜色 | 品牌蓝 `#1F6FEB` |
| 风格 | 统一轻量线性图标，圆头线条，线宽约 4.6px |
| 禁止项 | 无文字、无数字、无 emoji 替代、无水印 |
| 对齐 | 视觉中心对齐，成对图标尺寸/线宽一致，普通态与选中态同轮廓 |
| 目录 | `easyexam-miniprogram/assets/tabbar/` |

### 4.2 图标清单

| Tab | 普通态文件 / 字节 | 选中态文件 / 字节 | 图案语义 |
|---|---|---|---|
| 首页 | `home.png` / 1821 B | `home-active.png` / 1891 B | 房屋轮廓 |
| 考试 | `exam.png` / 1312 B | `exam-active.png` / 1319 B | 试卷/答题卡轮廓 |
| 学习 | `learning.png` / 1806 B | `learning-active.png` / 1876 B | 展开书本 |
| 消息 | `messages.png` / 2015 B | `messages-active.png` / 2098 B | 对话气泡 |
| 我的 | `profile.png` / 2555 B | `profile-active.png` / 2615 B | 人物头像与肩部 |

### 4.3 图标验收状态

| 检查项 | 状态 | 证据/说明 |
|---|---|---|
| 10 张文件存在且 tabBar 引用一致 | PASS | `verify-v11-a2-1.js` 测试 3 |
| 81×81、RGBA 透明四角、普通灰/选中蓝、视觉中心 | PASS（程序校验） | `automated-results.json` 测试 3；证据含像素/边界校验结果 |
| 统一线性风格、线宽一致、无文字/emoji | PASS（开发期人工查看预览） | 开发期内部预览 `logs/a2-1-icon-preview.png`（未提交） |
| 3× / 2× / 普通屏幕模拟器实际清晰度 | **未检查（BLOCKED）** | 需 DevTools 模拟器实际渲染 |

生成方式：PowerShell `System.Drawing` 程序化绘制，未引入第三方依赖。

---

## 5. 各页面视觉结构

### 5.1 首页 `pages/home/home`

从上到下：

1. **顶部问候 Hero**：问候语（按当前时段上午好/下午好/晚上好等）、姓名、角色 chip、账号、右上角「个人中心 ›」。
2. **考试概览卡片**：三列等分（可参加/进行中/已交卷）+ 底部分隔线与范围提示「共 N 场考试 · 基于已加载的最近 M 场考试」；卡片内文字允许换行，三列无溢出。
3. **最近考试**：分区标题 + 「考试大厅 ›」；最多 4 张真实考试卡片，含标题、状态 badge、学科·试卷、阅卷/发布状态 badge（仅已交卷）、题量/总分/时长 chip、起止时间与「查看详情 ›」。空列表显示「暂无考试安排」。
4. **常用入口**：2 列 `quick-grid` 卡片（学习中心、成绩记录、考试日历、个人中心），每卡带品牌色小色条、标题、描述、箭头；窄屏宽度 `calc(50% - 16rpx)` 自动两列。
5. **底部提示**：「下拉刷新首页数据」。

状态：首屏加载 `state-view loading`；失败 `state-view error` + 重试；成功后再刷新时保留旧数据仅更新，不闪空屏。

### 5.2 考试大厅 `pages/hall/hall`

- Hero：标题「考试大厅」、问候说明、「历史考试」「刷新」两个 pill。
- 列表：共 N 场考试 + 真实考试卡片（标题/状态/学科试卷/成绩状态/题量总分时长/开始结束时间/操作文案）。
- 操作文案：已交卷 →「查看成绩」；进行中 →「继续答题」；其他 →「查看详情」。
- 状态：loading / error + 重试 / empty「暂无可参加考试」。

### 5.3 学习中心 `pages/learning-center/learning-center`

- Hero：学习中心 + 副标题说明。
- 学习入口卡片：历史考试成绩、历史答题详情（可跳 history）；错题本、学习记录带「功能建设中」badge 并 toast。
- 最近考试记录：`state-view` loading/error/empty；最多 3 张卡片（标题、成绩状态 badge、交卷状态、时间）。
- 底部提示：下拉刷新最近考试记录。

### 5.4 消息中心 `pages/messages/messages`

- Hero：消息中心 + 副标题。
- 「全部消息」分区；`messages.length === 0` 时展示 `state-view empty`：「暂无消息 / 当前版本暂未开放通知与公告功能，后续消息会显示在这里。」
- 预留 `wx:for` 真实消息列表结构；底部注明后续接入真实消息接口后启用。

### 5.5 我的 `pages/profile/profile`

- Hero：首字头像圆块、姓名、角色 chip、账号。
- 账号信息卡片：姓名、用户名、角色、用户编号，使用 `row` 两端对齐 + `word-break` 防溢出；右上角「刷新 / 同步中...」。
- 个人与设置卡片：个人资料、设置与帮助，均带「功能建设中」badge 并 toast。
- 退出登录按钮：`btn-danger`，loading 时显示「正在退出...」且禁用防重复点击；下方说明回到登录页。
- 错误态：保留缓存资料时卡片内 `.alert` 错误 + 「重新加载」按钮。

### 5.6 考试日历 `pages/exam-calendar/exam-calendar`

- Hero：考试日历 + 副标题。
- 范围提示条：部分加载（浅橙提示样式）或全部加载；文字明确数据范围。
- 日历卡片：上一月 / 年月标题 / 下一月；7 列星期头；月格子支持空白格、今日框、选中态、有考试日期圆点标记；图例 + 「本月 N 天有考试」或「本月暂无考试」。
- 当日考试区：未选日期（「本月暂无考试安排」/「请选择日期」）、当天无考试（「当天暂无考试」）、考试卡片列表（点击进详情）。
- 底部说明：仅按真实起止日期标记，不包含未加载数据，不支持订阅/系统日历同步。

---

## 6. 响应式、安全区与长文本处理

代码层已采取的措施：

- 布局单位统一使用 `rpx`；卡片、网格使用 flex 与 `flex-wrap`，不写死屏幕高度。
- 首页快捷入口 `width: calc(50% - 16rpx)` 双列布局，小屏自然换行；概览三列 `flex: 1; min-width: 0` 防挤压溢出。
- 卡片头部 flex + 标题 `min-width: 0` + `word-break: break-word`；badge `flex: none` 不压缩。
- 账号、长标题、时间等使用 `word-break: break-all/break-word`；`app.wxss` 提供 `.ellipsis` 与 `.line-clamp-2` 备用。
- 不使用固定底部悬浮栏；页面内容底部保留 `44rpx`（Tab 页）/`60rpx` 留白，配合原生 TabBar 自带安全区避让，避免全面屏底部遮挡。
- 按钮和链接高度满足触控；页面滚动使用原生页面滚动，无阻塞滚动动画。
- 状态组件宽度自适应父容器，文案 `word-break` 换行，重试按钮自适应。

**未验证部分**：上述均为静态代码与官方编译检查结论；真实模拟器下 375×667 / 390×844 / 430×932 / 768×1024 的排版、安全区、滚动、长文本表现尚未实际查看（BLOCKED）。

---

## 7. 已执行的视觉相关检查

| 检查 | 结果 | 证据 |
|---|---|---|
| `node scripts/check-miniprogram.js`（JSON/WXML/WXSS/JS 结构） | PASS | `automated-results.json` |
| 官方 `wcc.exe` 逐文件编译 14 个 WXML | 14/14 PASS（exit 0） | `official-compiler-check.json` |
| 官方 `wcsc.exe -lc` 逐文件编译 15 个 WXSS | 15/15 PASS（exit 0） | `official-compiler-check.json` |
| 图标文件规格/透明底/颜色/视觉中心程序校验 | PASS | `automated-results.json` |
| 首页/大厅/学习/消息/我的/日历的 WXML 状态结构检查 | PASS | `automated-results.json` 第 29 项 |
| 视觉规范 token 与组件样式存在性（人工核对源码） | PASS | `app.wxss` 及各页 wxss |
| 微信开发者工具模拟器实际渲染 | **BLOCKED** | `devtools-blocker.json` |

说明：`wcc/wcsc` 是微信开发者工具自带独立编译器，不需要 IDE 登录即可验证 WXML/WXSS 可编译；但**不能替代模拟器渲染、布局检查或截图**。

---

## 8. 四档尺寸视觉验收状态

| 尺寸 | 检查内容 | 状态 |
|---|---|---|
| 375×667 | 五 Tab + 首页/大厅/学习/消息/我的/日历、空态、错误态；不溢出、不遮挡 | **未检查（BLOCKED）** |
| 390×844 | 同上 | **未检查（BLOCKED）** |
| 430×932 | 同上 | **未检查（BLOCKED）** |
| 768×1024（开发工具预览参考） | 同上 | **未检查（BLOCKED）** |

---

## 9. 截图清单（真实运行）

截图目录规划：`docs/evidence/v11-a2-1/screenshots/`（当前目录不存在、无截图文件）。

| 序号 | 目标页面/状态 | 文件规划 | 状态 |
|---|---|---|---|
| 1 | 首页（真实登录 + 真实接口数据） | `01-home.png` | **未生成（BLOCKED）** |
| 2 | 考试大厅 | `02-hall.png` | **未生成（BLOCKED）** |
| 3 | 学习中心 | `03-learning-center.png` | **未生成（BLOCKED）** |
| 4 | 消息中心（空状态） | `04-messages.png` | **未生成（BLOCKED）** |
| 5 | 我的（真实用户信息） | `05-profile.png` | **未生成（BLOCKED）** |
| 6 | 考试日历（真实日期标记） | `06-exam-calendar.png` | **未生成（BLOCKED）** |
| 7 | 空状态（列表/日历空状态） | `07-empty-state.png` | **未生成（BLOCKED）** |
| 8 | 网络错误状态（断后端/错误重试） | `08-error-state.png` | **未生成（BLOCKED）** |

四档尺寸截图同样未生成。`logs/` 下的 CLI 日志与 `a2-1-icon-preview.png` 均不是页面运行截图，未作为验收截图提交。

---

## 10. 阻塞原因与恢复验收步骤

阻塞记录：`docs/evidence/v11-a2-1/devtools-blocker.json`。

实际尝试结果：

- `D:\微信web开发者工具\cli.bat islogin` → `{"login":false}`
- `cli open --project "D:\vibe coding\EasyExam\easyexam-miniprogram"` → `code: 10`「需要重新登录」
- `cli auto --project "D:\vibe coding\EasyExam\easyexam-miniprogram" --auto-port 9420` → `APPID_ERROR`「需要重新登录」；9420 未监听

恢复步骤：

1. 打开桌面版微信开发者工具，扫码登录微信账号。
2. 确认 `"D:\微信web开发者工具\cli.bat" islogin` 返回 `{"login":true}`。
3. 启动后端（`127.0.0.1:8080`），获取演示学生账号（见本地 `scripts/.env.local`，不写入公开仓库）。
4. 打开项目 `D:\vibe coding\EasyExam\easyexam-miniprogram`，确认模拟器正常编译渲染。
5. 按 375×667、390×844、430×932、768×1024（或 DevTools 最接近的预览尺寸）检查全部关键页面、空态、错误态、长文本与安全区。
6. 截取第 9 节 8 类截图，保存到 `docs/evidence/v11-a2-1/screenshots/`。
7. 更新本报告、测试报告与验收报告，将视觉验收改为 PASS 后再提交负责人复验。

**当前结论：视觉验收未完成，A2-1 阶段不得标记 PASS。**