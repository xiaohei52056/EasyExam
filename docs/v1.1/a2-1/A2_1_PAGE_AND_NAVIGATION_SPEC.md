# 考易通 EasyExam V1.1 A2-1 页面与导航规格

> 阶段：V1.1 A2-1
> 分支：`feature/v1.1-a2-student-exam`
> 适用范围：`easyexam-miniprogram/` 学生端小程序
> 说明：本规格描述的是代码中已实现的页面、路由、TabBar 与导航行为；真实模拟器点击行为受微信开发者工具未登录阻塞，尚未在模拟器逐项点击验证。

---

## 1. 页面注册清单

`app.json` 的 `pages` 顺序如下（保留 `pages/login/login` 为首页面，兼容现有 `scripts/check-miniprogram.js` 校验；存在 token 时登录页 `onLoad` 会自动进入首页）：

| # | 路径 | 类型 | 登录保护 | 参数 | 说明 |
|---|---|---|---|---|---|
| 1 | `pages/login/login` | 首页面 / 登录页 | 反向保护：有 token 不进登录页 | 无 | 登录成功进入首页；已有 token 直接 `switchTab` 首页 |
| 2 | `pages/home/home` | 原生 Tab（首页） | `auth.requireLogin()` | 无 | 五 Tab 默认首页 |
| 3 | `pages/hall/hall` | 原生 Tab（考试） | `auth.requireLogin()` | 无 | 考试大厅 |
| 4 | `pages/learning-center/learning-center` | 原生 Tab（学习） | `auth.requireLogin()` | 无 | 学习中心 |
| 5 | `pages/messages/messages` | 原生 Tab（消息） | `auth.requireLogin()` | 无 | 消息中心（空态） |
| 6 | `pages/profile/profile` | 原生 Tab（我的） | `auth.requireLogin()` | 无 | 我的 |
| 7 | `pages/exam-calendar/exam-calendar` | 普通页面 | `auth.requireLogin()` | 无 | 考试日历（从首页进入） |
| 8 | `pages/detail/detail` | 普通页面（保留） | 依赖 request 401 统一处理 | `examId` | 考试详情 |
| 9 | `pages/answer/answer` | 普通页面（保留） | 依赖 request 401 统一处理 | `recordId` | 在线答题 |
| 10 | `pages/result/result` | 普通页面（保留） | 依赖 request 401 统一处理 | `recordId` | 成绩 |
| 11 | `pages/review/review` | 普通页面（保留） | 依赖 request 401 统一处理 | `recordId` | 答题详情 |
| 12 | `pages/history/history` | 普通页面（保留） | 依赖 request 401 统一处理 | 无 | 历史考试 |
| 13 | `pages/index/index` | 兼容入口（保留） | 分流 | 无 | 有 token → 首页；无 token → 登录页 |

未删除旧页面，未修改旧页面参数名。

---

## 2. 原生 TabBar 配置

- 使用 `app.json` 原生 `tabBar`，**不使用自定义 TabBar**（无 `"custom": true`，无 `custom-tab-bar/` 目录）。
- 全局配置：

```json
"tabBar": {
  "color": "#667085",
  "selectedColor": "#1f6feb",
  "backgroundColor": "#ffffff",
  "borderStyle": "white",
  "list": [
    { "pagePath": "pages/home/home", "text": "首页",
      "iconPath": "assets/tabbar/home.png", "selectedIconPath": "assets/tabbar/home-active.png" },
    { "pagePath": "pages/hall/hall", "text": "考试",
      "iconPath": "assets/tabbar/exam.png", "selectedIconPath": "assets/tabbar/exam-active.png" },
    { "pagePath": "pages/learning-center/learning-center", "text": "学习",
      "iconPath": "assets/tabbar/learning.png", "selectedIconPath": "assets/tabbar/learning-active.png" },
    { "pagePath": "pages/messages/messages", "text": "消息",
      "iconPath": "assets/tabbar/messages.png", "selectedIconPath": "assets/tabbar/messages-active.png" },
    { "pagePath": "pages/profile/profile", "text": "我的",
      "iconPath": "assets/tabbar/profile.png", "selectedIconPath": "assets/tabbar/profile-active.png" }
  ]
}
```

- Tab 顺序与页面路径经 `scripts/verify-v11-a2-1.js` 精确校验；选中态由原生 TabBar 自动与实际页面同步。
- 普通态灰 `#667085`、选中态蓝 `#1f6feb`，与图标颜色一致。

---

## 3. 登录态与启动/跳转流程

### 3.1 启动与登录

```text
冷启动 → pages/login/login
  ├─ 已有 token → wx.switchTab('/pages/home/home')
  │                → home.onShow → auth.requireLogin() 通过 → 拉取真实数据
  │                → 若 token 已失效：request 401 → handleUnauthorized → 清会话 → reLaunch login
  │                → login.onLoad 发现无 token → 停留登录页（不死循环）
  └─ 无 token → 停留登录页
                → 输入学生账号密码 → api.login()
                → 非 STUDENT 角色：显示「该账号不是学生账号」，不写入会话
                → 成功：auth.setSession(response.data) → wx.switchTab('/pages/home/home')
```

- 登录按钮在 `loading` 时直接忽略重复点击（防重复提交）。
- `auth.setSession` 缺少 `token` 时抛出「登录响应缺少令牌」，不写入半成品会话。
- 登录页自身 `onLoad` 仅在有 token 时跳首页；清除会话后再次进入登录页不会触发循环重定向。

### 3.2 旧入口 `pages/index/index`

```text
index.onLoad
  ├─ auth.getToken() 为真 → wx.switchTab('/pages/home/home')
  └─ 否则 → wx.reLaunch('/pages/login/login')
```

### 3.3 五个 Tab 的登录保护

`pages/home/home`、`pages/hall/hall`、`pages/learning-center/learning-center`、`pages/messages/messages`、`pages/profile/profile` 均在 `onShow` 首先调用 `auth.requireLogin()`：

- 有 token：返回 `true`，页面继续加载；
- 无 token：清理会话并 `redirectToLogin()`，返回 `false`，页面不继续执行数据加载。

未登录用户不能停留在受保护 Tab 页面；`redirectToLogin()` 使用 `wx.reLaunch`，清空页面栈后落到登录页。

### 3.4 统一 401 与并发防抖

- `utils/request.js` 任一请求收到 HTTP 401：
  1. 标记 `error.handled401 = true`；
  2. 调用 `auth.handleUnauthorized()`：清除 `easyexam_token` 与 `easyexam_user`；
  3. 调用 `redirectToLogin()`。
- `redirectToLogin()` 内部：
  - 当前页面已是 `pages/login/login` → 返回 `false`，不重复跳转；
  - 模块级 `redirectingToLogin === true` → 返回 `false`，并发 401 只触发一次 `wx.reLaunch`；
  - `wx.reLaunch.complete` 后延迟 300ms 释放标志，确保页面栈切换完成。
- 页面侧在 catch 中遇到 401 只收尾自身 loading/保存状态，不再各自 `wx.reLaunch`。
- `answer` 页面保存重试遇到 401 不再重试，避免失效会话反复打请求。
- 退出登录或重新登录成功时调用 `auth.resetRedirectState()` 释放旧锁。

### 3.5 退出登录流程（我的 Tab）

```text
点击「退出登录」
  ├─ loggingOut 已为 true → 直接返回（防重复点击；按钮同时 disabled）
  ├─ setData({ loggingOut: true })
  ├─ api.logout()  POST /api/auth/logout
  ├─ 成功 / 业务失败 / 网络失败 → finishLocalLogout()
  │     → auth.clearSession()（移除 token + 用户缓存）
  │     → 重置页面用户状态
  │     → auth.redirectToLogin() → 回到 pages/login/login
  └─ HTTP 401 → request 层已清会话并统一跳登录；catch 兜底 clearSession 并复位 loading
```

注意：`POST /api/auth/logout` 是无状态 JWT 体系下的接口确认，**不代表服务端 JWT 即时失效**；本地会话清理由客户端保证。

---

## 4. 页面间导航关系

### 4.1 首页入口

| 触发元素 | 行为 | 目标 |
|---|---|---|
| 顶部「个人中心 ›」 | `wx.switchTab` | `pages/profile/profile` |
| 「全部考试 ›」「考试大厅 ›」 | `wx.switchTab` | `pages/hall/hall` |
| 最近考试卡片 | `wx.navigateTo` | `pages/detail/detail?examId={examId}` |
| 快捷入口「学习中心」 | `wx.switchTab` | `pages/learning-center/learning-center` |
| 快捷入口「成绩记录」 | `wx.navigateTo` | `pages/history/history` |
| 快捷入口「考试日历」 | `wx.navigateTo` | `pages/exam-calendar/exam-calendar` |
| 快捷入口「个人中心」 | `wx.switchTab` | `pages/profile/profile` |
| 下拉刷新 | `onPullDownRefresh` | 重新加载首页数据，结束后 `wx.stopPullDownRefresh()` |

### 4.2 考试 Tab（`hall`）

点击考试卡片时保持原有参数兼容：

| 考试状态 | 条件 | 目标 |
|---|---|---|
| `SUBMITTED` 且有 `recordId` | 已交卷 | `pages/result/result?recordId={recordId}` |
| `IN_PROGRESS` 且有 `recordId` | 进行中 | `pages/answer/answer?recordId={recordId}` |
| 其他（`AVAILABLE`/`NOT_STARTED`/`ENDED` 等） | — | `pages/detail/detail?examId={examId}` |
| 「历史考试」pill | — | `pages/history/history` |
| 「刷新」pill | — | 重新加载考试列表 |

### 4.3 学习 Tab

| 触发元素 | 行为 | 目标 |
|---|---|---|
| 最近记录卡片 | `wx.navigateTo` | `pages/result/result?recordId={recordId}` |
| 「历史考试成绩」「历史答题详情」「全部记录 ›」 | `wx.navigateTo` | `pages/history/history` |
| 「错题本」「学习记录」 | toast「功能建设中」 | 不跳转（占位） |

### 4.4 我的 Tab

| 触发元素 | 行为 |
|---|---|
| 「刷新」/ 加载失败「重新加载」 | `getMe()` 重新拉取真实用户信息 |
| 「个人资料」 | toast「个人资料编辑功能建设中」 |
| 「设置与帮助」 | toast「设置与帮助功能建设中」 |
| 「退出登录」 | 走 3.5 流程回登录页 |

### 4.5 考试日历

| 触发元素 | 行为 |
|---|---|
| 「‹ 上一月」「下一月 ›」 | `calendar.shiftMonth(year, month, ±1)` 后刷新月视图、自动选中该月首个有考试日期 |
| 点击日期格 | 更新选中日期与当天考试列表；无考试显示「当天暂无考试」 |
| 点击当日考试卡片 | `wx.navigateTo('/pages/detail/detail?examId=' + examId)` |
| 下拉刷新 | 重新拉取 `listExams(1, 20)` 并重建日期标记 |
| 空月份 | 显示「本月暂无考试安排」，提示切换月份 |

### 4.6 从旧页面返回

- `detail/answer/result/review/history/exam-calendar` 均以 `navigateTo` 打开（非 Tab 页），从这些页面返回时原 Tab 页面栈保留，不会破坏五 Tab 导航。
- `answer/result/history` 的返回大厅动作已从旧 `wx.reLaunch('/pages/hall/hall')` 改为 `wx.switchTab('/pages/hall/hall')`，避免 reLaunch 破坏原生 TabBar。
- `detail` 进入 `answer` 等原有参数传递未改变。

---

## 5. 各页面状态机约定

| 页面 | 加载态 | 空态 | 错误态 | 刷新 |
|---|---|---|---|---|
| 首页 | `state-view loading`（仅首屏未加载时） | 最近考试为空显示卡内空态「暂无考试安排」 | `state-view error` + 重试按钮；不静默显示 0 | 下拉刷新 + 重试按钮 |
| 考试大厅 | `state-view loading` | `state-view empty`「暂无可参加考试」 | `state-view error` + 重试 | 下拉刷新 + 刷新 pill + 重试 |
| 学习中心 | `state-view loading` | `state-view empty`「暂无考试记录」 | `state-view error` + 重试 | 下拉刷新 + 重试 |
| 消息中心 | 无异步加载 | `state-view empty`「暂无消息」 | 无请求故无网络错误态 | 无 |
| 我的 | 首次无缓存时显示「正在加载个人信息...」；有缓存先显示缓存 | 无用户信息时仅显示入口与菜单 | 卡内 `.alert` 错误 + 「重新加载」 | 下拉刷新 + 刷新链接 + 重试 |
| 考试日历 | `state-view loading` | 月空态「本月暂无考试安排」；日空态「当天暂无考试」 | `state-view error` + 重试 | 下拉刷新 + 重试 |

---

## 6. 兼容性核对

| 旧能力 | 兼容结论 | 依据 |
|---|---|---|
| 旧 `login` 账号密码登录 | 兼容，登录成功目标由 hall 改为 home（按 A2-1 任务书） | `pages/login/login.js` |
| 旧 `detail?examId=` | 路由、参数不变 | `pages/detail/detail.js` |
| 旧 `answer?recordId=` | 路由、参数、保存重试/提交逻辑不变 | `pages/answer/answer.js` |
| 旧 `result?recordId=` | 路由、参数不变；仅 401 与 goHall 调整 | `pages/result/result.js` |
| 旧 `review?recordId=` | 路由、参数不变 | `pages/review/review.js` |
| 旧 `history` | 路由不变；仅 401 与 goHall 调整 | `pages/history/history.js` |
| 旧 `index` | 保留路由，改为登录态分流 | `pages/index/index.js` |
| 旧 `hall` 考试入口 | 保留状态/详情/继续/成绩跳转逻辑 | `pages/hall/hall.js` |
| 旧三题型答题页 | 未改业务逻辑，仅 401 处理 | 后端 200/200 测试通过 + 静态检查 |

---

## 7. 未验证项（阻塞）

以下项目代码已实现但尚未在真实微信开发者工具中运行验证：

- 五 Tab 真实点击切换与页面选中态显示
- 登录成功实际落到 home、已登录进 login 的实际表现
- 旧页面真实返回后 Tab 栏状态
- 真实 401 并发下的实际页面栈与跳转次数
- 下拉刷新在模拟器中的实际交互
- 小屏与大屏布局

阻塞原因与恢复步骤见 `A2_1_UI_ACCEPTANCE_REPORT.md` 与 `docs/evidence/v11-a2-1/devtools-blocker.json`。