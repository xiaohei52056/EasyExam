# 考易通 EasyExam V1.1 学生端小程序页面规划

- 文档性质：**产品规划基线文档，不是功能实现或验收完成声明**
- 编制日期：2026-12-16
- 适用项目：`easyexam-miniprogram`（微信原生小程序）
- 当前基线：分支 `feature/v1.1-a1-domain`，HEAD `3a617e8a97438c05ed55fa982a623188c2ac57f5`（V1.0 + V1.1 Phase A1-1 已完成）
- 设计基线：`docs/v1.1/phase-a0/` 下的页面、题型、阅卷、API 与可行性设计文档，以及 `docs/v1.1/a1-1/ACCEPTANCE.md`
- 本文范围：仅整理学生端产品规划；不修改任何业务代码、数据库、接口或小程序页面；不进入 A1-2 或后续开发阶段

---

## 1. 阅读说明与状态图例

### 1.1 为什么区分“规划”与“已实现”

当前仓库实际完成到 **V1.1 Phase A1-1（题型数据模型与后端基础）**。A1-1 已经让数据库、题型枚举、配置校验、试卷快照和发布统计具备七题型基础，但**学生端接口、学生端 DTO 和小程序页面仍然停留在 V1.0 的三题型形态**。因此本文所有页面、字段、接口必须按下面四类状态标注，禁止把规划内容描述为已经上线：

| 状态标签 | 含义 | 典型例子 |
|---|---|---|
| `[已有]` | 当前 V1.0 或 A1-1 已真实存在并可调用的后端能力或页面能力 | `POST /api/auth/login`、`GET /api/student/exams`、`GET /api/student/exam-records/{recordId}`、现有登录/考试/历史/详情页 |
| `[部分就绪]` | 数据库字段、表结构、配置模型或旧接口已存在，但学生端接口、DTO 或页面还没有完成对应扩展 | `exam_record.grading_status/release_status` 字段已建，但 `StudentResult` 还没有返回；`file_object/answer_attachment` 表已建，但无文件 API |
| `[待开发]` | 已有 A0/A1 阶段的明确规划，但当前代码尚未实现，需要 A1-2、A1-3、A2、A3、A4 或后续任务完成 | `PUT /answers` 扩展新题型字段、文件上传 API、人工阅卷与成绩发布、`GET /api/student/overview`、`POST /api/auth/change-password` |
| `[规划中]` | 尚无已冻结后端表/接口，仅有产品规划或建议命名，需要负责人确认排期与接口契约后再开发 | 消息中心、站内通知表、公告 API、错题本详情/练习、学习统计、个人资料编辑、班级字段 |

> 说明：本文中的“建议路径”“建议接口”均表示实施建议，不代表当前工程已有对应文件或控制器。尤其要注意：`announcement` 表有 1 条演示数据，但当前没有公告控制器/API；`notification`（消息）表当前不存在。

### 1.2 已冻结、本文不得改变的设计结论

本文只做页面规划，以下 A0 与 A1-1 已确定的设计事实保持不变：

1. 七种题型：`SINGLE / MULTIPLE / JUDGE / FILL / SHORT / MEDIA / CODE`；四类自动题型 `SINGLE/MULTIPLE/JUDGE/FILL`，三类人工题型 `SHORT/MEDIA/CODE`。
2. 原有三题型规则不变：单选完全一致得分；多选选项集合完全一致才得分（无部分分）；判断完全一致得分；成绩全部由后端计算。
3. 填空题为自动题型，按 `answerConfig.blanks` 与服务端规则判分；如果采用 `PER_BLANK`，部分正确时可按空得分，但只有全部空正确才计为“答对”。
4. 简答、多媒体、编程题均为人工阅卷；未作答的人工题交卷时由系统自动计 0 分并写明系统评语。
5. 纯客观题考试交卷后自动完成阅卷并立即 `PUBLISHED`（保持 V1.0“交卷即出分”）；含人工题的考试交卷后不得自动发布，必须经过教师阅卷完成 `COMPLETED` 后再由教师发布。
6. 成绩发布前，学生接口不得返回分数、对错统计、标准答案、解析、参考答案或评分要点；`review` 仅在 `PUBLISHED` 后可访问。
7. 编程题只做代码文本提交与人工阅卷，**不编译、不运行、不判题、不做语法校验、不执行学生代码**。
8. 学生端保持微信小程序原生栈（WXML/WXSS/JavaScript），不引入 uni-app；保留 JWT 鉴权，不引入 Redis、WebSocket、微服务等额外架构。
9. 第一版消息优先站内消息，不强制接入微信订阅消息。
10. 不开发 AI 出题、AI 组卷、人脸识别、摄像头监考、在线编程判题、多学校管理、复杂防作弊等 P2 禁止项。

### 1.3 当前真实后端基线（必须先看）

| 能力 | 当前真实状态 | 依据 |
|---|---|---|
| 登录与当前用户 | `[已有]` `POST /api/auth/login`、`GET /api/auth/me`、`POST /api/auth/logout`；`UserInfo` 仅返回 `id/username/realName/role` | `AuthController`、`UserInfo`、`LoginResponse` |
| 学生端考试接口 | `[已有]` 10 个 V1.0 接口：列表、详情、开始、恢复答题、保存答案、交卷、成绩、历史、答题详情等；字段为 V1.0 形态 | `StudentExamController` 与 `student/dto/*` |
| 学生答题字段 | `[部分就绪]` `StudentPaperQuestion` 仍只有 8 个字段；`StudentAnswerSaveRequest` 仍只接受 `questionId` 与 `answer`（≤255 字符） | `StudentPaperQuestion.java`、`StudentAnswerSaveRequest.java` |
| 学生成绩字段 | `[部分就绪]` `StudentResult` 与 `StudentExamSummary` 尚未包含 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions` | 学生 DTO 现状；A1-1 未改 `StudentExamService` |
| 数据库基础 | `[已有/部分就绪]` 05 迁移已建七题型字段、混合阅卷状态字段、`file_object`、`answer_attachment`；旧记录已回填 | `05_v11_question_types_and_grading.sql`、A1-1 验收记录 |
| 文件上传/下载 | `[待开发]` 表已建，但当前没有 `/api/files` 控制器/接口；A1-05/A1-2 尚未完成 | A1-1 验收记录第 9 节 |
| 人工阅卷与发布 | `[待开发]` 后端阅卷中心、打分、发布、学生三态成绩均未实现 | A1-1 验收记录第 9 节；A1-3/A3 规划 |
| 首页聚合与修改密码 | `[待开发]` `GET /api/student/overview`、`POST /api/auth/change-password` 为 A4 规划，当前未实现 | A0 `API_DATA_MAPPING.md` |
| 公告/消息/错题本/班级 | `[规划中]` `announcement` 表存在但无 API；无消息表/API、无错题本表/API、无班级表/API、无个人资料修改 API | 迁移表清单与控制器清单 |
| 当前小程序页面 | `[已有]` `app.json` 注册 8 个页面，无 `tabBar`：login、hall、detail、answer、result、review、history、index | `easyexam-miniprogram/app.json` |
| 权限规则 | `[已有]` `/api/student/**` 仅 `STUDENT`；`/api/subjects/**`、`/api/questions/**`、`/api/papers/**`、`/api/exams/**` 仅 `TEACHER`；其余仅要求已登录 | `SecurityConfig` |

> **重要提醒**：A1-1 允许教师创建七题型题目和发布含七题型的试卷，但学生端尚不能作答新题型、保存新题型答案或走混合阅卷三态。因此在 A1-2/A1-3 完成前，含新题型的考试不得用于学生端正式演示或验收；旧三题型考试流程保持可用。

---

## 2. 产品目标与信息架构

### 2.1 产品目标

在保留 V1.0 完整考试闭环（登录 → 查考试 → 详情 → 开始 → 答题 → 保存/恢复 → 交卷 → 成绩 → 历史/答题详情）的基础上，将学生端从单一考试工具升级为“五 Tab 学习与考试入口”，解决教师反馈的“功能与页面单薄”：

- **首页 Tab**：告诉学生“现在要做什么、最近考得怎么样、有什么通知”。
- **考试 Tab**：承载完整考试流程与七题型作答入口。
- **学习 Tab**：承载成绩中心、历史答题详情、学习中心与后续错题本/错题练习。
- **消息 Tab**：承载站内考试通知、提醒、公告与成绩发布消息（后续阶段，后端待建）。
- **我的 Tab**：承载个人中心、个人资料、账号安全与设置帮助。

### 2.2 五 Tab 导航结构图

```mermaid
flowchart LR
  LOGIN["登录页<br/>五 Tab 外·全局入口"]
  subgraph TABBAR["底部五 Tab（tabBar 规划；当前 app.json 尚未配置）"]
    T1["首页 Tab<br/>根页面：1 学生首页"]
    T2["考试 Tab<br/>根页面：4 考试大厅"]
    T3["学习 Tab<br/>根页面：14 学习中心"]
    T4["消息 Tab<br/>根页面：21 消息中心"]
    T5["我的 Tab<br/>根页面：23 个人中心"]
  end
  LOGIN --> T1
  T1 --> P2["2 考试日历"]
  T1 --> P3["3 通知公告详情"]
  T2 --> P5["5 考试分类列表"]
  T2 --> P6["6 考试详情"]
  P6 --> P7["7 考试确认页"]
  P7 --> P8["8 在线答题页"]
  P8 --> P9["9 多媒体作答页"]
  P8 --> P10["10 编程答题页"]
  P8 --> P11["11 答题卡页面"]
  P8 --> P12["12 交卷确认页"]
  P12 --> P13["13 考试结果页"]
  T3 --> P15["15 成绩中心"]
  T3 --> P18["18 错题本"]
  T3 --> P14["14 学习中心（含学习概览/成绩变化）"]
  P15 --> P16["16 单次考试成绩详情"]
  P16 --> P17["17 历史答题详情"]
  P18 --> P19["19 错题详情"]
  P18 --> P20["20 错题练习"]
  T4 --> P22["22 消息详情"]
  P22 --> P3
  T5 --> P24["24 个人资料"]
  T5 --> P25["25 账号与安全"]
  T5 --> P26["26 设置与帮助"]
```

**Tab 根页面与页面数量核对：**

| Tab | 根页面 | 包含页面编号 | 数量 |
|---|---|---|---:|
| 首页 | 1 学生首页 | 1、2、3 | 3 |
| 考试 | 4 考试大厅 | 4、5、6、7、8、9、10、11、12、13 | 10 |
| 学习 | 14 学习中心 | 14、15、16、17、18、19、20 | 7 |
| 消息 | 21 消息中心 | 21、22 | 2 |
| 我的 | 23 个人中心 | 23、24、25、26 | 4 |
| **合计** | — | **1–26 连续编号** | **26** |

五 Tab 之外保留两个全局/兼容页面：

- `pages/login/login`：登录页，不属于 26 个产品页面，是所有需登录功能的统一鉴权入口。
- `pages/index/index`：V1.0 旧入口，只做兼容重定向，不纳入 26 个产品页面。

### 2.3 底部 Tab 配置建议（后续实现时再改 `app.json`）

| Tab 顺序 | 文案 | 根页面建议路径 | 图标/角标建议 |
|---:|---|---|---|
| 1 | 首页 | `pages/home/home` | 普通线性图标；有进行中考试时可后续加红点（角标依赖数据聚合） |
| 2 | 考试 | `pages/hall/hall` | 普通线性图标；待参加考试数量可作为后续角标 |
| 3 | 学习 | `pages/learning-center/learning-center` | 普通线性图标；错题本/成绩中心入口在页内 |
| 4 | 消息 | `pages/messages/messages` | 普通线性图标；未读消息数需消息后端支持，未实现前不显示假角标 |
| 5 | 我的 | `pages/profile/profile` | 普通线性图标；无角标 |

> 当前 `app.json` 没有 `tabBar`，以上只是规划。微信 `tabBar.list` 只允许 2–5 项，正好对应五个 Tab；五个根页面必须均为一级页面。真正开发时需补充图标资源、选中色（建议 `#1f6feb`）与未选中色（建议 `#667085`）。本任务不修改 `app.json`。

---

## 3. 页面关系与导航流

### 3.1 26 页面关系图

```mermaid
flowchart TD
  LOGIN["登录页<br/>pages/login/login（Tab 外）"]
  INDEX["旧入口<br/>pages/index/index（Tab 外，重定向）"]

  subgraph S_HOME["首页 Tab"]
    P1["1 学生首页"]
    P2["2 考试日历"]
    P3["3 通知公告详情"]
  end

  subgraph S_EXAM["考试 Tab"]
    P4["4 考试大厅"]
    P5["5 考试分类列表"]
    P6["6 考试详情"]
    P7["7 考试确认页"]
    P8["8 在线答题页"]
    P9["9 多媒体作答页"]
    P10["10 编程答题页"]
    P11["11 答题卡页面"]
    P12["12 交卷确认页"]
    P13["13 考试结果页"]
  end

  subgraph S_LEARN["学习 Tab"]
    P14["14 学习中心"]
    P15["15 成绩中心"]
    P16["16 单次考试成绩详情"]
    P17["17 历史答题详情"]
    P18["18 错题本"]
    P19["19 错题详情"]
    P20["20 错题练习"]
  end

  subgraph S_MSG["消息 Tab"]
    P21["21 消息中心"]
    P22["22 消息详情"]
  end

  subgraph S_ME["我的 Tab"]
    P23["23 个人中心"]
    P24["24 个人资料"]
    P25["25 账号与安全"]
    P26["26 设置与帮助"]
  end

  INDEX --> LOGIN
  INDEX --> P1
  LOGIN --> P1

  P1 --> P2
  P1 --> P3
  P1 --> P5
  P1 --> P6
  P1 --> P15
  P1 --> P23
  P1 --> P21
  P1 --> P4

  P2 --> P6
  P3 --> P1

  P4 --> P5
  P4 --> P6
  P5 --> P6
  P6 --> P7
  P6 --> P8
  P6 --> P13
  P7 --> P8
  P8 --> P9
  P8 --> P10
  P8 --> P11
  P8 --> P12
  P9 --> P8
  P10 --> P8
  P11 --> P8
  P12 --> P8
  P12 --> P13
  P13 --> P17
  P13 --> P15
  P13 --> P1

  P14 --> P15
  P14 --> P18
  P14 --> P16
  P15 --> P16
  P16 --> P17
  P18 --> P19
  P18 --> P20
  P19 --> P20
  P20 --> P18

  P21 --> P22
  P22 --> P3
  P22 --> P6
  P22 --> P16

  P23 --> P24
  P23 --> P25
  P23 --> P26
  P23 --> P15
  P24 --> P23
  P25 --> P23
  P26 --> P23
  P26 --> LOGIN
```

### 3.2 关键导航流与返回规则

1. **登录与落地**
   - 应用启动页仍为 `pages/login/login`；学生登录成功后，目标落地页为**首页 `pages/home/home`**（五 Tab 上线后）；若首页尚未实现，可临时保持 V1.0 的 `hall` 落地逻辑，但需在进度文档标记为过渡状态。
   - 旧入口 `pages/index/index` 只负责按本地登录态重定向：有 token → 首页（过渡期 hall），无 token → 登录页。
   - 教师账号（`role !== 'STUDENT'`）登录时提示“该账号不是学生账号”，不进入学生端，不保存为可用学生会话。
   - 任意接口返回 401：清理 `easyexam_token` / `easyexam_user`，统一 `wx.reLaunch('/pages/login/login')`，不保留上一个账号的答题草稿和成绩页数据在可见页面。

2. **Tab 间切换**
   - 底部 Tab 切换使用 `wx.switchTab`，目标只能是五个根页面之一；`switchTab` 不支持 query 参数，因此带筛选条件的列表（如首页快捷入口进入“可参加考试”）应进入**非 Tab 页 #5 考试分类列表**并携带 query，或通过全局状态传递筛选值，不能假设 `switchTab` 能带参数。
   - 五个 Tab 根页面使用 `onShow` 刷新关键数据（如返回后成绩变化/待参加考试变化），避免重复创建页面栈。

3. **考试主链路（核心闭环）**
   - `首页/考试大厅/考试日历/考试分类列表` → `#6 考试详情` → 若 `state=AVAILABLE` → `#7 考试确认页` → 调用 `POST /api/student/exams/{examId}/start` → `wx.redirectTo` 进入 `#8 在线答题页`（携带 `recordId`）。
   - 若 `state=IN_PROGRESS` → `#6` 或列表按钮 → `#8 在线答题页`（恢复答题，调用 `GET /api/student/exam-records/{recordId}`）。
   - 若 `state=SUBMITTED`/`TIMEOUT_SUBMITTED` → `#6` 或列表按钮 → `#13 考试结果页`（携带 `recordId`）。
   - 若 `state=NOT_STARTED`/`ENDED` → 详情页只展示状态与时间，禁用开始按钮；不发送开始请求。

4. **答题页与子页面**
   - `#8 在线答题页` 通过 `wx.navigateTo` 进入 `#9 多媒体作答页` 或 `#10 编程答题页`，携带 `recordId` 与 `questionId`（必要时带 `examId` 做页面展示）。
   - 子页完成保存后 `wx.navigateBack()` 返回 #8；#8 在 `onShow` 只刷新 `dirtyQuestionId` 对应题目数据（`answerText/answerJson/attachments/answered`），不整卷重载，避免输入丢失与页面跳动。
   - `#11 答题卡页面`：可做成独立页面（`navigateTo` 进入，选择题目后返回）或 #8 内全屏模板/组件；无论哪种实现，产品语义均为“查看全部题号状态并按题型跳转”，且跳转后 #8 定位到指定题号。
   - `#12 交卷确认页`：可从 #8 进入独立页面，或使用 #8 内全屏确认层；确认后提交，使用 `wx.redirectTo` 进入 `#13 考试结果页`，防止用户返回到已锁定答卷。
   - 倒计时归零 → 自动调用交卷接口 → 跳转 #13（显示“超时交卷”）。服务端返回 409 表示已交卷/已超时：提示后跳 #13 或刷新当前状态，不继续改答案。
   - 交卷后所有答题入口只读；重复进入 #8 应被服务端拒绝（409）并引导至 #13。

5. **成绩链路**
   - 成绩中心 #15 → 单次成绩详情 #16 → 历史答题详情 #17（仅在成绩已发布时可进入，否则提示“成绩尚未开放”）。
   - 考试结果 #13 → 查看答题详情 → #17；返回可回 #13 或进 #15；返回首页使用 `wx.switchTab('/pages/home/home')`。
   - 若 #13 与 #16 复用同一个 `result` 页面模板/组件，建议通过参数区分入口模式（例如 `mode=result` / `mode=score-detail`），但两者产品语义与入口保持分开；具体路径在实施任务中确认。

6. **学习、消息、我的链路**
   - 学习中心 #14 → 成绩中心 #15 / 错题本 #18；错题本 #18 → 错题详情 #19 / 错题练习 #20；练习完成后回 #18。
   - 消息中心 #21 → 消息详情 #22 → 关联公告 #3、考试详情 #6 或成绩详情 #16；无关联对象时只展示正文。
   - 个人中心 #23 → 个人资料 #24 / 账号与安全 #25 / 设置与帮助 #26 / 成绩入口 #15；设置页退出登录 → 清空本地登录态并 `wx.reLaunch` 到登录页。

7. **返回与页面栈原则**
   - 非 Tab 页优先 `wx.navigateBack`；若页面栈为空或从外部直接进入，返回按钮回退到所属 Tab 根页面（`switchTab`）。
   - 答题流程使用 `redirectTo` 替代连续 `navigateTo`，避免页面栈超过微信 10 层限制；进入子页只保留必要的一层。
   - 从结果页返回不得回到已交卷的答题页；从登录页进入后不保留旧账号的页面栈。

---

## 4. 现有 8 个小程序页面与新规划页面的映射

当前 `easyexam-miniprogram/app.json` 注册 8 个页面且没有 `tabBar`。这 8 个页面不是 26 个规划页面的一一对应，映射关系如下：

| 序号 | 现有页面路径 | 当前主要功能 | 新规划映射 | 改造/复用建议 | 状态与阶段 |
|---:|---|---|---|---|---|
| 1 | `pages/login/login` | 学生测试账号登录；只允许 STUDENT；已有 token 直接 `reLaunch('/pages/hall/hall')`；默认账号提示 `student01` | 五 Tab 外全局登录页（不计入 26 页） | 保留登录接口与本地 token key；A4/后续统一视觉、文案、错误提示；登录成功改去 #1 学生首页；图片/Logo 与帮助说明可微调 | `[已有]`，落地页切换需随 #1 上线 |
| 2 | `pages/index/index` | 旧入口，仅按 token 重定向到 hall 或 login | 五 Tab 外兼容重定向页（不计入 26 页） | 保留兼容；未来优先跳 #1 学生首页，未登录跳登录页；不新增业务 | `[已有]`，仅改跳转目标 |
| 3 | `pages/hall/hall` | 登录后落地页；调用 `listExams(1,20)`；展示考试列表；按 state 跳转 result/answer/detail；有“历史考试”和退出登录 | **#4 考试大厅**（主映射）；同时其列表卡片/状态计算可作为 **#5 考试分类列表** 的共享组件基础 | 更名“考试大厅/考试中心”并升级视觉；增加筛选 chips、下拉刷新、空态、错误重试；已交卷副状态待 A1-3 扩展；去掉/调整退出登录到 #23/#26 | `[已有]`，A4/后续改造；#5 为规划新增或共享筛选视图 |
| 4 | `pages/detail/detail` | 调用 `examDetail`；按 state 展示开始/继续/查看成绩/禁用按钮；展示状态标签与服务器时间 | **#6 考试详情**；同时通过“开始考试”衔接 **#7 考试确认页**（新增） | 保留详情主体；增加“参加条件/考试规则摘要”；开始考试前先进入 #7 确认再调 start（或确认页直接调 start）；已交卷三态副文案待 A1-3 | `[已有]`，小幅升级 |
| 5 | `pages/answer/answer` | 仅支持旧三题型；倒计时、400ms 防抖保存、重试 3 次、超时交卷、答题卡弹层（仅题号列表）、`showModal` 简单交卷确认 | **#8 在线答题页**（主映射）；内部答题卡弹层映射 **#11 答题卡页面**（当前部分能力）；简单确认映射 **#12 交卷确认页**（当前部分能力）；并承载 **#9/#10** 的入口摘要卡 | 升级为多题型容器：旧三题型保持；新增 FILL/SHORT 行内作答；MEDIA/CODE 只展示摘要并跳 #9/#10；答题卡按题型分组/显示已答未答当前；交卷前完整确认页；新增 `dirtyQuestionId` 返回刷新 | `[已有]` 旧三题型；七题型升级依赖 A1-2/A2 |
| 6 | `pages/result/result` | 调用 result 接口；展示 V1.0 的 `StudentResult` 字段；提供查看 review/历史入口 | **#13 考试结果页** 与 **#16 单次考试成绩详情** 的现有雏形（两者可复用同一模板/组件） | 升级三态（待阅卷/待发布/已发布）；未发布隐藏分数与答题详情入口；已发布显示客观/主观分、对错统计；增加返回首页/成绩中心；具体“成绩发布时间”字段见待确认事项 | `[已有]` V1.0；三态依赖 A1-3/A3 |
| 7 | `pages/history/history` | 调用 history(1,30)；列表卡片 + 下拉刷新；点击进 result | **#15 成绩中心** | 保留列表/刷新；增加全部/已出分/待公布筛选、状态副标签、未发布掩码展示、空态/错误重试；加入学习 Tab 或从学习中心进入 | `[已有]`，A3/后续改造 |
| 8 | `pages/review/review` | 调用 review 接口；仅支持旧三题型渲染；展示本人答案/标准答案/对错/得分/解析；409/404 处理 | **#17 历史答题详情** | 保留只读逐题详情；扩展七题型渲染（逐空、长文本、附件、代码、评语）；仅 PUBLISHED 可看；409 跳转提示+返回成绩中心；附件下载依赖文件 API | `[已有]` 旧三题型；七题型依赖 A1-3/A3 |

**未在现有 8 页中出现的规划页面**：`#1 学生首页`、`#2 考试日历`、`#3 通知公告详情`、`#5 考试分类列表`、`#7 考试确认页`、`#9 多媒体作答页`、`#10 编程答题页`、`#14 学习中心`、`#18 错题本`、`#19 错题详情`、`#20 错题练习`、`#21 消息中心`、`#22 消息详情`、`#23 个人中心`、`#24 个人资料`、`#25 账号与安全`、`#26 设置与帮助`；其中 `#9/#10` 的路径 `pages/media-answer/media-answer`、`pages/code-answer/code-answer` 已在 A0 页面规范中预列，其余多为本规划新增或组件复用页面。

> 文件复用原则：页面数量不等于同等独立文件。`#4` 与 `#5` 可共享考试卡片列表组件；`#13` 与 `#16` 可共享成绩结果模板；`#11`/`#12` 可先以全屏组件/模板实现；但不同业务流程（如在线答题与错题练习、考试确认与交卷确认）不能为了省页面强行揉成一页，避免状态污染和误交卷。

---

## 5. 26 个页面详细规划

> 以下每页均列出：主要功能、核心数据、入口与返回、接口依赖与当前状态、优先级。接口未实现时均明确标注。

### 5.1 首页 Tab（3 页：#1–#3）

| 编号 | 页面（建议路径） | 优先级 / 阶段 | 主要功能 | 核心数据 | 入口与返回 | 接口依赖与当前状态 |
|---:|---|---|---|---|---|---|
| 1 | 学生首页 `pages/home/home`（A0 预列路径） | P0 / A4 起 | 学习概览；进行中考试卡片与“继续答题”；待参加考试/最近考试成绩；考试提醒；快捷入口（考试中心、成绩中心、错题本/学习中心等按可用性显示）；最近学习动态；空态引导“去考试大厅看看” | 学生称呼（`displayName`/`realName` 可回退 username）；进行中考试（examId/recordId/examTitle/remainingSeconds/deadline）；可参加数量、即将开始数量；已出分/待公布数量；最近成绩（recordId/examId/examTitle/totalScore 或发布状态/submitTime）；最近动态（来自真实历史/消息，无则空态） | 入口：登录成功后落地、底部首页 Tab、其他页返回首页；返回：返回按钮不适用（Tab 根页）；快捷入口分别 `switchTab` 或 `navigateTo` 到 #4/#5/#15/#18/#21/#23；点击进行中考试 → #8；点击最近成绩 → #16 | `[待开发]` `GET /api/student/overview`（A0/A4 规划，尚未实现）。过渡方案（需评审）：使用现有 `GET /api/student/exams` 与 `GET /api/student/history` 做只读客户端聚合，但不得造假数据；考试提醒/最近动态如无消息/公告接口则显示空态或隐藏，不展示虚构内容 |
| 2 | 考试日历 `pages/exam-calendar/exam-calendar` | P2 / 后续 | 按日期分组展示考试安排；区分待参加、进行中、已结束；显示考试名称、时间窗口、状态；点击进入考试详情；支持按日期浏览/回到今天（前端能力）；空态提示 | 考试 `examId/title/subjectName/startTime/endTime/durationMinutes/state/recordId`（来自学生考试列表）；日期分组由前端按服务端返回时间处理；当前无独立日历统计接口 | 入口：首页“考试日历”快捷入口、考试大厅/分类列表入口（规划）；返回：`navigateBack` 回首页；点击条目 → #6 考试详情 | `[已有接口 + 前端聚合]` 复用 `GET /api/student/exams`（V1.0 已有）；无专用日历 API；页面本身为规划新增；日期文案统一按服务端时间展示，不自行计算考试有效性 |
| 3 | 通知公告详情 `pages/announcement/announcement` | P3 / 后续（公告后端未设计） | 展示公告标题、正文、发布时间；支持长文换行；从首页或消息中心点击进入；已读状态由消息模块或本地访问记录按需处理；404/无权限提示 | 公告 `id/title/content/publishedAt`；关联消息 `messageId/readStatus`（若从消息进入） | 入口：首页公告卡片/通知入口、消息详情 #22 的关联公告；返回：`navigateBack` 回首页或消息中心；关联考试时可按需跳 #6 | `[规划中]` 数据库 `announcement` 表存在且有一条演示数据，但当前**没有任何公告控制器/API**；需后续新增公告列表/详情 API（建议命名，未冻结）后才能上线；不得用静态假公告冒充真实数据 |

**#1 学生首页产品要点：**

- 顶部 Hero：问候语 + 姓名/账号 + 当前日期（服务端或本地合理时间展示均可，但不得显示伪成绩）。
- 区块顺序建议：进行中考试 → 考试提醒 → 快捷入口 → 最近考试成绩 → 最近学习动态 → 空态引导。
- 进行中考试：展示剩余时间（以服务端 `remainingSeconds/deadline` 为准，本地倒计时仅展示），点击“继续答题”进入 #8（携带 `recordId`）。
- 快捷入口：至少包含“考试大厅”（显示可参加/即将开始数量，数据来自 `overview` 或现状接口聚合）与“成绩中心”（已出分/待公布数量）；其余入口（错题本、消息、学习中心）在后端能力未就绪时不显示假数量，可显示“功能准备中”或不展示。
- 数据不可用时：保留页面骨架并显示错误重试卡片；不能悄悄回退到写死演示数据。

---

### 5.2 考试 Tab（10 页：#4–#13）

| 编号 | 页面（建议路径） | 优先级 / 阶段 | 主要功能 | 核心数据 | 入口与返回 | 接口依赖与当前状态 |
|---:|---|---|---|---|---|---|
| 4 | 考试大厅 `pages/hall/hall`（现有） | P0 / V1.1 核心 | 保留现有考试列表与状态入口并升级视觉布局；展示可参加考试及全部考试概览；顶部筛选 chips（全部/进行中/可参加/未开始/已交卷/已结束）；卡片展示考试名、课程、时间窗口、时长、题数/总分、状态；已交卷显示待阅卷/待发布/已出分副状态（待后端扩展）；下拉刷新、空态、错误重试；点击卡片按状态进入 #6/#8/#13 | 分页 `StudentExamSummary`：`examId/title/paperTitle/subjectName/startTime/endTime/durationMinutes/totalScore/questionCount/examStatus/state/recordId/recordStatus/deadline/remainingSeconds`；后续新增可空 `gradingStatus/releaseStatus`（A1-3 规划，当前 DTO 没有） | 入口：底部考试 Tab 根页；登录过渡期落地页；首页/其他页跳转；返回：Tab 根页无返回；列表卡片 → #5 分类视图/筛选、#6 详情、#8 继续答题、#13 已交卷结果 | `[部分就绪]` `GET /api/student/exams?page=&size=` 已存在；筛选按 `state/recordStatus` 前端过滤即可；待阅卷/待发布副状态依赖 `StudentExamSummary` 新增 `gradingStatus/releaseStatus`（A1-3/后续），当前不显示假状态 |
| 5 | 考试分类列表 `pages/exam-category/exam-category`（可与 #4 共享组件） | P0 / V1.1 核心 | 按“待参加 / 进行中 / 已结束”分类展示考试；支持分类切换与空态提示；点击进入 #6 详情；接收筛选 query（如 `filter=AVAILABLE/UPCOMING/ONGOING/ENDED`）；保持与 #4 卡片一致 | 同上 `StudentExamSummary`；分类映射：待参加=`AVAILABLE`，进行中=`IN_PROGRESS`，已结束/历史=`ENDED/SUBMITTED`；具体以服务端 `state` 为准，前端不做与后端冲突的判断 | 入口：首页快捷入口（可带筛选参数）、考试大厅分类入口、考试日历关联；返回：`navigateBack` 回来源页或 `switchTab` 回考试 Tab；点击条目 → #6（已交卷可直达 #13，按入口定义） | `[已有接口 + 前端分组]` 复用 `GET /api/student/exams`，无需新增独立接口；页面为规划新增或共享 #4 列表组件；筛选仅使用已有 `state/recordStatus` 字段，不假设服务端支持分类查询参数 |
| 6 | 考试详情 `pages/detail/detail`（现有） | P0 / V1.1 核心 | 展示考试名称、说明、考试时间、时长、总分、题数、状态、考试规则摘要与参加条件；按状态提供主按钮：可参加“开始考试”（进 #7 确认）、进行中“继续答题”（进 #8）、已交卷“查看成绩”（进 #13）、未开始/已结束禁用并说明原因；显示服务器时间/截止时间 | `StudentExamDetail`：`examId/title/description/paperTitle/subjectName/startTime/endTime/durationMinutes/totalScore/questionCount/examStatus/state/recordId/recordStatus/deadline/remainingSeconds/serverTime`；后续可补充发布状态展示（不在此接口泄露分数） | 入口：考试大厅/分类列表/考试日历/首页/消息关联；返回：`navigateBack` 回列表或首页；主按钮 → #7（可参加）/#8（进行中）/#13（已交卷） | `[已有]` `GET /api/student/exams/{examId}`；开始/继续使用 `POST /api/student/exams/{examId}/start` 或 `GET /api/student/exam-records/{recordId}`；不需要新接口；按钮状态严格按服务端 `state` |
| 7 | 考试确认页 `pages/exam-confirm/exam-confirm` | P1 / V1.1 题型扩展配套 | 展示考试规则与注意事项（时长、题数、总分、倒计时规则、自动保存、超时自动交卷、交卷后不可修改、含人工题的成绩发布说明）；确认“开始考试”；若已在进行中则提示继续考试；开始中按钮禁用防重复 | `examId/title/durationMinutes/questionCount/totalScore/startTime/endTime/state/recordId`（可从 #6 传入或重新拉详情）；是否含人工题/发布规则说明可根据 `manualQuestionCount>0` 等后续安全摘要字段展示，当前未对学生 DTO 下发的字段不得假定 | 入口：仅当 #6 状态为 `AVAILABLE` 可进入；返回：`navigateBack` 回 #6；确认 → 调用 start → `redirectTo` #8（携带 `recordId`） | `[已有接口，页面新增]` `POST /api/student/exams/{examId}/start` 已存在且支持继续/开始语义；确认页本身无新后端接口；含人工题说明若需要精确展示，待 A1-2/A1-3 确认安全字段 |
| 8 | 在线答题页 `pages/answer/answer`（现有，升级） | P0 / V1.1 核心（FILL/SHORT 等扩展属 P1） | 承载考试作答主流程：Sticky 顶栏（考试名、倒计时、已答/总题数、答题卡按钮、保存状态）；按题型渲染作答区；题目切换（上一题/下一题/答题卡跳转）；自动保存与失败重试；页面隐藏/卸载冲刷保存；断线恢复；超时自动交卷；409 处理；交卷入口跳 #12；MEDIA/CODE 显示摘要卡并跳 #9/#10 | `StudentExamPaper`：`recordId/examId/examTitle/paperTitle/startTime/deadline/serverTime/remainingSeconds/questionCount/answeredCount/unansweredCount/totalScore/status/questions[]`；题目既有 8 字段 `questionId/type/content/options/score/sortOrder/selectedAnswer/answered`；A1-2 规划新增 `gradingMode/answerText/answerJson/attachments` 及安全展示配置子集（见第 8、9 节）；本地保存状态、当前题号、`dirtyQuestionId` | 入口：详情继续/开始成功后进入、首页进行中卡片、考试大厅继续按钮、考试结果返回禁止；返回：交卷前可 `navigateBack` 回详情/列表（已开始考试仍可继续）；交卷确认 → #12；子页 #9/#10 返回触发局部刷新；超时/交卷 → `redirectTo` #13 | `[部分就绪]` `GET /api/student/exam-records/{recordId}`、`PUT .../answers`、`POST .../submit` 均已存在，但仅支持旧三题型的 `answer` 字段；FILL/SHORT/MEDIA/CODE 的保存、恢复、判分和提交结果扩展属 A1-2/A2 **待开发**；不得把新题型描述成当前可作答 |
| 9 | 多媒体作答页 `pages/media-answer/media-answer`（A0 预列） | P1 / 题型扩展 | 查看题干与 `answerConfig.instruction`、允许类型与数量上限；选择图片/视频/音频/文档；校验大小和类型；逐个上传并显示“上传中/成功/失败”；已上传附件列表、删除、预览/播放/下载；填写文字说明（≤1000 或配置上限，`textRequired` 时必填）；保存并返回；失败重试；离开前未保存提示；截止/409 处理 | 题目安全展示配置子集（`instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength`，由 A1-2 确认下发，绝不返回 `referenceAnswer/rubric`）；本地附件列表（fileKey/kind/originalName/contentType/sizeBytes/上传状态/本地临时路径）；`answerText`；`attachmentKeys`；剩余时间/截止时间；`recordId/questionId` | 入口：仅从 #8 的 MEDIA 题摘要卡“前往作答/修改”进入（携带 recordId/questionId）；返回：保存成功 `navigateBack` 回 #8；未保存返回弹确认；截止/409 提示考试已结束并回 #8 触发交卷 | `[待开发]` 依赖 A1-05/A1-2：`POST /api/files`、`GET /api/files/{fileKey}`、`DELETE /api/files/{fileKey}` 当前**不存在**；`GET exam-records/{recordId}` 需返回 MEDIA 安全配置与已保存附件；`PUT .../answers` 需支持 `answerText/attachmentKeys`（均 A1-2 待开发）；当前无法上传/保存 MEDIA 题 |
| 10 | 编程答题页 `pages/code-answer/code-answer`（A0 预列） | P1 / 题型扩展 | 展示题干、语言选择（仅 `answerConfig.languages`）、可折叠参考代码模板 `starterCode`、输入输出示例 `ioExamples`（若教师配置）、字符统计；纯文本代码编辑；800ms 本地草稿与自动保存；保存状态提示（已保存/保存中/失败点击重试）；保存并返回；截止/409 处理；**不显示参考答案/评分要点，不执行代码** | 安全展示配置子集（`languages/starterCode/ioExamples`，绝不返回 `referenceAnswer/rubric`；需 A1-2 确认下发）；`answerJson.language`；`answerText` 源代码（trim 后 1–20000 字符）；本地草稿 key `easyexam_code_draft_{recordId}_{questionId}`；`recordId/questionId`；倒计时 | 入口：仅从 #8 的 CODE 题摘要卡“编写代码/继续编写”进入；返回：保存成功清草稿并 `navigateBack` 回 #8；未保存可提示；409 提示考试结束并回 #8 交卷；语言切换保留当前代码文本 | `[待开发]` 当前 `GET exam-records/{recordId}` 不返回 CODE 安全配置与代码答案，`PUT .../answers` 不接受 `answerJson/answerText`；均待 A1-2/A2；无任何编译/运行/判题 API，且 V1.1 明确不做 |
| 11 | 答题卡页面 `pages/answer-card/answer-card`（或 #8 内全屏组件） | P0 / V1.1 核心 | 展示全部题号网格；区分已答/未答/当前题；按题型分组或显示题型标签；显示各类题数统计（总题数、已答、未答、各题型数量）；点击题号跳转并定位到对应题目；交卷入口（若从答题页打开）；题号状态以答题页实时状态为准 | 题目列表（`questionId/type/answered/selectedAnswer` 及新题型作答摘要）；当前题号；作答统计；无独立后端新数据 | 入口：在线答题页顶部/底部“答题卡”按钮；返回：选择题目后 `navigateBack` 返回 #8 并携带目标题号（可通过页面栈/全局事件/本地状态传递，避免重复加载）；或关闭全屏组件回到 #8 | `[部分已有]` 当前 #8 内已有简单题号弹层（仅全部题目列表，无题型分组/无统计）；升级为分组+状态统计依赖 A1-2 对新题型作答状态的统一计算；后端无新接口 |
| 12 | 交卷确认页 `pages/submit-confirm/submit-confirm`（或全屏确认层） | P1 / 题型扩展 | 汇总已答数量与未答数量；列出未答题号；提示交卷风险（交卷后不可修改、超时交卷规则、若含人工题成绩需教师阅卷并发布后才能查看）；检查是否存在上传中/保存失败的附件或保存失败答案，存在时禁止直接交卷并引导处理；确认交卷/返回继续作答；提交中禁用按钮防重复 | 本地答题状态与保存状态：`recordId/examId`、总题数、已答数、未答数、未答题号列表、附件上传状态、最近保存状态；提交结果返回后透传 `gradingStatus/releaseStatus/subjectiveScore`（A1-2/A1-3 规划字段，当前未返回） | 入口：在线答题页“交卷”按钮；返回：`navigateBack` 回 #8；确认 → 调用 `POST /api/student/exam-records/{recordId}/submit` → 成功后 `redirectTo` #13；失败按 400/409/网络错误提示 | `[部分就绪]` `POST .../submit` 已存在且幂等；新题型未保存检查、混合阅卷返回字段属 A1-2/A1-3 待开发；当前等价能力仅为 #8 的 `wx.showModal` 简单确认 |
| 13 | 考试结果页 `pages/result/result`（现有，升级） | P1 / 成绩详情升级 | 交卷后/超时交卷后结果页；目标三态：`NOT_READY` 显示“阅卷中/待发布”不显示任何分数；`READY` 显示“待发布/阅卷已完成等待教师发布”；`PUBLISHED` 显示最终总分、客观题得分、主观题得分（有主观题时）、答对/答错/未答、开始/交卷时间；显示 `SUBMITTED/TIMEOUT_SUBMITTED` 标签；提供“查看答题详情”（仅 PUBLISHED 后开放，未发布隐藏或提示不可用）、“返回首页”、“查看成绩中心”入口 | `StudentResult` 现有字段：`recordId/examId/examTitle/status/startTime/deadline/submitTime/objectiveScore/totalScore/correctCount/wrongCount/unansweredCount/questionCount`；A1-3 目标新增 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`；未发布时分数与统计按服务端置 null，前端不得自行计算/展示 | 入口：交卷成功/超时自动交卷后 `redirectTo` 进入（携带 recordId）；考试大厅/详情已交卷入口；返回：返回首页/成绩中心；查看答题详情 → #17（仅 PUBLISHED）；不提供返回已锁定答题页 | `[部分就绪]` `GET /api/student/exam-records/{recordId}/result` 已存在但当前只返回 V1.0 形态；三态与掩码依赖 A1-3/A3 **待开发**；A1-3 前含主观题考试不得走本页对外展示成绩；纯旧客观题 V1.0 行为不变 |

**#4/#5 考试列表与分类产品要点：**

- `state` 取值沿用 V1.0：`NOT_STARTED`（未开始）、`AVAILABLE`（可参加）、`IN_PROGRESS`（进行中）、`SUBMITTED`（已交卷）、`ENDED`（已结束）。前端只展示服务端状态，不自行根据本地时间篡改状态。
- 卡片主操作：`AVAILABLE` → “开始考试/查看详情”；`IN_PROGRESS` → “继续答题”；`SUBMITTED` → “查看成绩/结果”；`NOT_STARTED` → “查看详情”（禁用开始）；`ENDED` → “查看详情”或已结束只读提示。
- 已交卷副状态：`gradingStatus/releaseStatus` 扩展前，不显示“待阅卷/待发布/已出分”假标签；扩展后按 `releaseStatus` 映射（`NOT_READY`→待阅卷/阅卷中、`READY`→待发布、`PUBLISHED`→已出分）。
- #5 可由 #4 的列表组件复用实现，分类筛选只对真实接口数据做本地过滤，分页场景需继续拉取或明确筛选范围，避免“局部数据被误认为全部”。

**#6/#7 考试详情与确认页产品要点：**

- 参加条件展示：未到 `startTime` 显示“考试尚未开始”；超过 `endTime` 或已关闭显示“考试已结束”；已交卷显示“已交卷/查看成绩”；进行中提示“剩余时间”。
- #7 确认页是产品流程护栏：明确说明开始后生成唯一有效答卷、倒计时开始、自动保存、超时自动交卷、交卷后锁定；页面上“开始考试”按钮请求期间禁用，避免双击重复创建（后端 start 本身支持继续/幂等式返回，前端仍不得重复触发）。
- 若从 #6 直接进入考试（兼容旧流程），也必须经过 #7 或等价确认交互，不能无提示直接跳转答题页。

**#8 在线答题页详细设计：**

1. **Sticky 顶部条**：考试名（过长省略）、倒计时（`≤300s` 警示色，归零自动交卷）、进度“已答 x / 共 N”、答题卡按钮、保存状态行（`已保存 HH:mm:ss` / `保存中…` / `保存失败，点击重试`）。
2. **题目卡头部**：第 n 题、题型标签、评分方式标签（自动/人工）、分值；题干保留换行与长文本换行。
3. **作答区按 `current.type` 渲染**：
   - `SINGLE`：radio 选项列表（沿用 V1.0 交互与选项键）。
   - `MULTIPLE`：checkbox 多选（沿用 V1.0，提交规范化由后端处理；多选全对才得分，无部分分）。
   - `JUDGE`：正确/错误两个按钮（沿用 V1.0，提交 `T/F`）。
   - `FILL`：按题干空位编号显示“第 1 空…第 n 空”输入框（`input`，单空 ≤200 字符），本地状态按 `answerJson.blanks[{no,value}]` 维护；输入触发防抖保存；全部空为空视为未作答。
   - `SHORT`：`textarea`（≤5000 字符，显示字数统计，建议结合 `answerConfig.minWords/maxWords` 显示提示；`maxWords=0` 表示不限制但服务端仍以 5000 字符为作答上限）；自动保存 400ms 防抖，输入时不闪烁。
   - `MEDIA`：只显示摘要卡（已上传 N 个附件/文字说明摘要/保存状态）+“前往作答/修改”按钮 → #9；不在 #8 内直接上传文件，避免复杂状态与页面膨胀。
   - `CODE`：只显示摘要卡（已选语言/代码行数/字符数）+“编写代码/继续编写”按钮 → #10。
4. **底部操作条**：上一题 / 答题卡 / 下一题；交卷按钮固定在页面底部安全区上方或顶部操作区，避免遮挡；`textarea` 原生组件层级较高，弹层/底部栏需在真机验证遮挡问题（见第 9 节）。
5. **自动保存**：沿用 400ms 防抖批量保存、失败重试 3 次（1.5s 间隔）、页面隐藏/卸载冲刷未保存内容；代码题子页按 800ms 本地草稿与保存策略；交卷前最多 3 轮冲刷；每次最多 100 题（服务端规则）。
6. **断线恢复**：重新进入 #8 通过 `GET /api/student/exam-records/{recordId}` 恢复已保存答案、已绑定附件与当前进度；恢复以服务端数据为准，本地未保存输入不得静默覆盖服务端已保存内容（可提示本地草稿）。
7. **子页返回同步**：从 #9/#10 返回时，`onShow` 只刷新 `dirtyQuestionId` 对应题目的 `answerText/answerJson/attachments/answered`，不整卷重载；如果接口暂不支持单题局部查询，可以重新拉取整卷但保留当前题号与未保存草稿，避免页面跳动或输入丢失。
8. **超时/交卷冲突**：本地倒计时到 0 自动调用交卷；服务端返回 409（已结束/已交卷/超时）提示并跳 #13 或刷新状态；交卷后拒绝继续修改答案。

**#11/#12 答题卡与交卷确认产品要点：**

- 答题卡题目状态：已答（蓝）、未答（灰）、当前题（描边/高亮）；按题型分组统计如“单选 x、多选 x、判断 x、填空 x、简答 x、多媒体 x、编程 x”；无新题型时只渲染存在题型。
- 交卷确认必须显式展示未答数量与题号；存在未完成上传、上传失败未删除、保存失败未处理时，**禁止直接交卷**并给出返回处理按钮；确认交卷后按钮 loading 且禁用，防止重复提交；服务端仍以幂等交卷为最终保障。

**#13 考试结果页产品要点：**

- 错误与状态：加载中骨架、网络错误重试、409（仍在进行中/未交卷）引导返回答题、404 记录不存在或无权。不得显示“假分数”或把客观题部分分提前展示给未发布的主观题考试。
- 纯客观题旧记录（V1.0 已回填 `PUBLISHED`）保持原有“交卷即出分”体验，不让老用户突然看到“待发布”。

---

### 5.3 学习 Tab（7 页：#14–#20）

| 编号 | 页面（建议路径） | 优先级 / 阶段 | 主要功能 | 核心数据 | 入口与返回 | 接口依赖与当前状态 |
|---:|---|---|---|---|---|---|
| 14 | 学习中心 `pages/learning-center/learning-center` | P2 / 学习体验增强 | 学习概览（已交卷/已出分/待公布数量）；考试完成情况；成绩变化趋势（仅在真实已发布记录足够时展示，不足时文案说明）；错题本入口；最近学习记录（最近考试/成绩/答题）；空态引导去考试大厅 | 来自真实历史数据：`StudentResult[]` 的 `examTitle/status/submitTime/releaseStatus/totalScore/objectiveScore/subjectiveScore`（新字段待 A1-3）；错题数量（B1 规划）；无独立学习统计接口时前端只做真实数据聚合，不生成假趋势 | 入口：底部学习 Tab 根页；返回：Tab 根页无返回；点击成绩 → #15/#16；错题本 → #18；空态 → `switchTab` 考试大厅 | `[部分就绪/待开发]` `GET /api/student/history` 已有但新状态字段待 A1-3；`GET /api/student/overview` 为 A4 规划；错题本接口为 B1 规划；无专门学习统计/趋势 API，不能把趋势图写成已有能力 |
| 15 | 成绩中心 `pages/history/history`（现有，升级） | P0 / V1.1 核心 | 展示历史考试成绩；筛选 chips：全部 / 已出分 / 待公布；排序（建议按交卷/考试时间倒序，后端未支持排序参数时前端仅对当前页合理排序并标注）；卡片显示考试名、状态标签（已交卷/超时交卷）、已发布大数字总分或“待阅卷/待发布”、客观/主观/对错统计（仅已发布）、交卷时间；下拉刷新、加载更多、空态、错误重试；点击进 #16 | 分页 `StudentResult`：现有 `recordId/examId/examTitle/status/startTime/deadline/submitTime/objectiveScore/totalScore/correctCount/wrongCount/unansweredCount/questionCount`；A1-3 规划新增 `gradingStatus/releaseStatus/subjectiveScore`；未发布时分数/统计为 null | 入口：学习中心 #14、个人中心 #23、考试结果 #13“成绩中心”、首页快捷入口；返回：`navigateBack` 回来源或 `switchTab` 回学习 Tab；点击卡片 → #16 | `[部分就绪]` `GET /api/student/history?page=&size=` 已存在（当前 10 条/页默认，现有页面用 size=30）；待公布/已出分筛选与掩码展示依赖 A1-3 字段扩展，当前不要伪造发布状态 |
| 16 | 单次考试成绩详情 `pages/result/result?mode=score-detail`（或独立 `pages/score-detail/score-detail`，复用结果组件） | P1 / 成绩详情升级 | 展示考试信息（名称、课程/时间、交卷时间）；总分及各部分得分（客观/主观）；阅卷状态与成绩发布状态；成绩发布时间（若后端提供 `releasedAt`，见待确认事项）；已发布时显示答对/答错/未答与“查看答题详情”；未发布时仅显示状态与说明，不显示分数、不开放答题详情；超时交卷标识 | `StudentResult` 扩展字段同 #13；`releasedAt`/发布时间目前不在 A0 `StudentResult` 字段清单中，需 A1-3 任务书确认是否补充；`hasManualQuestions` 用于决定是否显示主观题得分栏 | 入口：成绩中心 #15 卡片、首页最近成绩（已发布时）、消息详情关联成绩、考试结果页；返回：`navigateBack` 回 #15/来源页；查看答题详情 → #17（仅 PUBLISHED） | `[部分就绪]` `GET /api/student/exam-records/{recordId}/result` 已存在但仅 V1.0 字段；三态与主观分待 A1-3/A3；成绩发布时间字段需补契约，未确认前不展示假时间；可与 #13 共用模板 |
| 17 | 历史答题详情 `pages/review/review`（现有，升级） | P1 / 成绩详情升级 | 概览考试名、学生、交卷时间、最终得分/总分、答对/错/未答；逐题只读详情：旧三题型选项对错标记；FILL 逐空显示我的答案/是否正确/可接受答案；SHORT 展示我的长文本/参考答案/教师评语；MEDIA 展示文字说明+附件预览/下载+参考要点+教师评语；CODE 展示语言+我的代码文本+参考实现（如有）+教师评语；通用解析 `analysis`；仅成绩 `PUBLISHED` 可看；409 未开放/404 无权或不存在 | 现有 `StudentReviewDetail/Question` 字段；A1-3 规划新增：`subjectiveScore/gradingStatus/releaseStatus`、`gradingMode/answerText/answerJson/attachments/blankResults/gradingStatus/graderComment/gradedAt`；`correctAnswer` 按题型展示；附件需下载鉴权 | 入口：成绩中心 #15 → #16 → #17；考试结果 #13 → #17；返回：`navigateBack` 回 #16/#13；409 提示“成绩尚未开放，暂不能查看答题详情”并提供返回成绩中心按钮 | `[部分就绪]` `GET /api/student/exam-records/{recordId}/review` 已存在，但当前仅支持旧三题型渲染与 V1.0 字段；七题型详情、附件和人工评语依赖 A1-3/A3 及文件下载 API **待开发**；权限与发布门槛由后端保证，前端不得缓存绕过 |
| 18 | 错题本 `pages/wrong-book/wrong-book` | P2 / 学习体验增强（依赖后续） | 展示错题数量统计；按题型/科目/考试筛选；错题卡片显示题干摘要、题型、来源考试与时间、错误答案/正确答案摘要、解析入口；点击进入错题详情；点击练习进入错题练习；空态提示“完成考试并发布成绩后，错题会自动收录”；**仅已发布成绩中的错题可进入** | 题目摘要（questionId/type/content 摘要）、我的错误答案/正确答案摘要、解析、来源考试（examId/examTitle/submitTime）、题型/科目；掌握状态（若实施本地/后续后端）；无对应数据库表和接口 | 入口：学习中心 #14、首页/个人中心快捷入口（待能力就绪）、成绩/答题详情页的错题入口（规划）；返回：`navigateBack` 回学习中心；点击卡片 → #19；点击练习 → #20 | `[规划中]` A0 将错题本标为 B1 后续增强，规划接口 `GET /api/student/wrong-book` 尚未实现；当前无错题本表/API，不能假设数据可用；需 A1-3/A3 成绩发布与 review 稳定后再排期 |
| 19 | 错题详情 `pages/wrong-question/wrong-question` | P2 / 学习体验增强 | 展示错题完整题干、题型、我的错误答案、正确答案、解析、来源考试与时间、可接受答案（FILL）或参考要点/教师评语（若来自已发布 review）；提供“开始练习”入口；无权限/记录不存在提示 | 题目详情字段来自错题本详情数据（规划建议接口，未定义）；复用已发布 review 的数据结构时也必须遵守“仅 PUBLISHED”的可见性前提；来源 `recordId/questionId` | 入口：错题本 #18 点击卡片；返回：`navigateBack` 回 #18；开始练习 → #20 | `[规划中]` 当前无后端表/API；“错题详情接口”在 A0 未冻结，需后续确认是独立接口还是复用已发布 review 数据；不能直接调用当前 `review` 以外的新假设接口 |
| 20 | 错题练习 `pages/wrong-practice/wrong-practice` | P2 / 学习体验增强 | 从错题本选择题目重新作答；支持客观题即时显示结果与解析（仅针对已发布错题数据）；主观题提供参考答案/要点对照或提示需自评（不进入正式阅卷/成绩）；练习完成显示本轮正确数/错误数；更新掌握状态（建议首版仅本地存储，不回写正式成绩，不修改后端 `exam_record/answer_record`） | 选题列表（questionId/type/content/options/score/正确答案/解析，仅已发布错题）；用户练习作答；练习结果；掌握状态本地 key（建议 `easyexam_wrong_mastery_{questionId}` 或按账号隔离） | 入口：错题本 #18“练习”按钮、错题详情 #19；返回：`navigateBack` 回 #18 或练习结果页；退出练习提示是否放弃本轮 | `[规划中]` 无错题练习后端 API；A0 预设为本地自测、不回写成绩；掌握状态如要跨设备同步需后续后端表/API，当前不承诺后端保存；练习功能不得调用正式交卷接口，不得影响已发布成绩 |

**#14 学习中心数据边界：**

- “学习概览/考试完成情况/成绩变化/最近学习记录”必须来自真实接口：当前可用的只有 V1.0 `history`（V1.0 全量成绩记录）与考试列表；A1-3 后才有发布状态与主观分；`overview`（A4）和错题本（B1）未实现前，不展示虚假的“学习时长/排名/掌握率”。
- 成绩趋势仅在至少 2 条已发布记录时绘制；只有待公布记录时显示空态说明“成绩发布后可查看成绩变化”；图表可在后续接入 ECharts 小程序适配方案，但不作为本阶段必做。

**#15/#16/#17 成绩与详情产品要点：**

- 成绩中心筛选“待公布”包括 `NOT_READY` 与 `READY`；已出分对应 `PUBLISHED`；旧记录字段缺失时兼容规则仅在 A1-3 后端实现后由后端返回明确状态，前端不自行猜测。
- 未发布成绩一律不显示任何部分分数（包括客观题得分），防止学生把客观分误当最终分；`READY` 只显示“阅卷已完成，等待教师发布成绩”，不显示分数与对错。
- 历史答题详情的标准答案/解析/附件仅在 `PUBLISHED` 后展示；接口返回 409 时页面必须清除上一次展示内容，避免残影泄露。

---

### 5.4 消息 Tab（2 页：#21–#22）

| 编号 | 页面（建议路径） | 优先级 / 阶段 | 主要功能 | 核心数据 | 入口与返回 | 接口依赖与当前状态 |
|---:|---|---|---|---|---|---|
| 21 | 消息中心 `pages/messages/messages` | P2 / 后续 | 展示站内消息列表；消息类型区分：新考试通知、考试提醒、时间调整、成绩发布、公告通知、阅卷完成通知；支持未读/已读标识、按类型筛选或全部；点击进入消息详情；下拉刷新/加载更多/空态/错误重试；第一版优先站内消息，不强制微信订阅消息 | 消息 `id/type/title/summary/publishedAt/readStatus/relatedType/relatedId`（规划字段）；未读数量；账号维度隔离 | 入口：底部消息 Tab 根页；返回：Tab 根页无返回；点击消息 → #22；空态引导去考试大厅 | `[规划中]` 当前无消息表、无消息 API、无订阅消息配置；需要后续新增后端消息模块与接口（建议 `GET /api/student/messages`、未读数接口等，均未冻结/未实现）；未实现前本页不得展示模拟消息或写死红点 |
| 22 | 消息详情 `pages/message-detail/message-detail` | P2 / 后续 | 展示消息标题、正文、发布时间、类型标签、已读状态；展示关联对象入口（关联考试 → #6 或 #13；关联成绩 → #16；关联公告 → #3）；进入详情后标记已读（由后端接口支持时）；无关联对象只展示正文；不存在/无权提示 | 消息详情 `id/type/title/content/publishedAt/readStatus/relatedType/relatedId`；关联考试或公告标识；本地已读缓存仅作降级，不替代后端已读状态 | 入口：消息中心 #21 列表；首页公告/通知入口（若配置）；返回：`navigateBack` 回 #21；点击关联考试/公告 → 对应页面 | `[规划中]` 依赖后续消息后端（建议 `GET /api/student/messages/{id}`、`POST /api/student/messages/{id}/read`，未冻结/未实现）；当前不能构建真实消息详情；公告详情见 #3 的 `announcement` 无 API 现状 |

**消息类型与来源规划（仅规划，均未实现）：**

| 消息类型 | 触发来源（后续后端） | 关联跳转 |
|---|---|---|
| 新考试通知 | 教师发布考试后生成站内消息 | #6 考试详情 |
| 考试提醒 | 开考前定时任务或教师操作 | #6 考试详情 |
| 时间调整 | 教师修改考试时间（需先确认现有考试编辑规则是否允许调整） | #6 考试详情 |
| 成绩发布 | 教师单份/批量发布成绩后生成 | #16 成绩详情 |
| 公告通知 | 教师发布公告后生成（依赖公告管理后端） | #3 通知公告详情 |
| 阅卷完成通知 | 答卷 `COMPLETED` 后（是否发送需后续产品确认） | #16 成绩结果（仍需已发布才能看分） |

> 第一版消息只做站内消息，不强制接入微信订阅消息；消息正文与状态不得泄露未发布成绩、标准答案或他人信息。

---

### 5.5 我的 Tab（4 页：#23–#26）

| 编号 | 页面（建议路径） | 优先级 / 阶段 | 主要功能 | 核心数据 | 入口与返回 | 接口依赖与当前状态 |
|---:|---|---|---|---|---|---|
| 23 | 个人中心 `pages/profile/profile` | P0 / V1.1 核心 | 展示头像与基本信息（真实姓名、账号）；学习数据概览（已完成考试/已出分/待公布，按真实数据，未就绪隐藏或空态）；成绩入口（→ #15）；个人资料入口（→ #24）；账号与安全入口（→ #25）；设置与帮助入口（→ #26）；可显示当前角色标识“学生” | `GET /api/auth/me` 现有字段：`id/username/realName/role`；无头像字段，使用默认本地头像占位；学习数据来自 history/overview（后者待实现），不造假 | 入口：底部我的 Tab 根页；返回：Tab 根页无返回；点击各入口跳 #15/#24/#25/#26；退出登录若放此页需二次确认 | `[部分就绪]` `GET /api/auth/me` 已存在；头像/学号/班级/学习数据概览无接口；基础信息展示可用，扩展信息待后续 |
| 24 | 个人资料 `pages/profile-edit/profile-edit` | P3 / 完善体验 | 展示姓名/学号或账号；所属班级在“后续班级模块支持后展示”，无班级模块时不伪造班级；预留其他可编辑资料（如邮箱/手机号）但当前无字段/接口不开放编辑；账号只读；保存按钮仅在接口可用时显示 | `id/username/realName/role`（现有只读）；学号当前无字段，可用 username 作为登录账号展示，但不得冒充“学号”；班级字段无表/无接口；可编辑字段尚无后端契约 | 入口：个人中心 #23；返回：`navigateBack` 回 #23；保存成功返回并刷新个人中心（待接口实现后） | `[规划中/部分只读]` 当前仅能只读展示 `/api/auth/me`；无个人资料更新 API、无头像上传、无学号/班级字段；如老师要求编辑资料，需先补后端表/字段与接口（建议 `GET/PUT /api/student/profile`，未冻结/未实现） |
| 25 | 账号与安全 `pages/security/security` | P3 / 完善体验 | 展示当前账号、角色、登录状态；修改密码（旧密码+新密码+确认，前后端校验，前后端都不得保存明文；当前后端接口未实现）；退出登录；登录状态管理：由于当前是无状态 JWT、无服务端 token 黑名单/设备列表，只能展示当前登录状态并支持退出登录，不能展示/踢出其他设备（除非后续新增会话管理） | 当前账号 `username/realName/role`；修改密码表单字段（旧密码/新密码/确认密码，仅内存/提交使用，不持久化明文）；JWT 有效期信息当前登录响应有 `expiresIn`，但不能据此展示精确多设备会话 | 入口：个人中心 #23；返回：`navigateBack` 回 #23；修改密码成功建议清登录态重新登录（后续约定）；退出登录 → 清本地 token/user → `wx.reLaunch` 登录页 | `[部分就绪/规划中]` `POST /api/auth/logout` 已存在；`POST /api/auth/change-password` 为 A4 规划，当前未实现；无设备/会话管理接口；修改密码页在接口未实现前不得做成假提交 |
| 26 | 设置与帮助 `pages/settings/settings` | P3 / 完善体验 | 使用说明（考生操作步骤）；常见问题（登录、倒计时、自动保存、断线恢复、超时交卷、多媒体上传、成绩发布、错题本说明）；关于考易通（版本号/简介，版本从配置读取）；退出登录（二次确认） | 本地静态帮助文案（后续可配置化，但不得包含答案/内部密钥）；`app.js` 版本信息；当前登录账号；退出登录调用现有接口并清本地 `easyexam_token`、`easyexam_user` | 入口：个人中心 #23；返回：`navigateBack` 回 #23；说明/FAQ 为页内展开或子区块；退出登录 → `wx.reLaunch` 登录页 | `[已有/本地静态]` 退出登录复用 `POST /api/auth/logout` 与现有 auth 清理逻辑；帮助/关于为本地静态内容，无后端接口；若后续需要公告式帮助内容，需后端支持 |

**#23/#24/#25 产品注意事项：**

- 个人中心不要展示虚构的“排名、积分、学习时长、班级”等无数据来源信息；学习数据概览必须等真实聚合接口/历史接口具备相应字段后再展示。
- 修改密码必须旧密码校验 + 新密码强度/一致性校验，服务端 BCrypt 重新哈希；前端不记录明文密码到 storage、日志或错误上报。
- 账号与安全中的“登录状态管理”在本项目当前架构（无状态 JWT、无 Redis/会话表）下范围应明确为“当前账号信息 + 退出登录”；若要做设备列表/强制下线，需要新增后端会话/令牌失效机制，超出当前范围，另行评审。

---

## 6. 页面与后端 API 映射总表

### 6.1 当前真实可用接口清单（V1.0 + A1-1）

| 方法 | 路径 | 角色 | 当前用途 | 使用页面 / 状态 |
|---|---|---|---|---|
| POST | `/api/auth/login` | 公开 | 登录，返回 `token/tokenType/expiresIn/user` | 登录页 `[已有]` |
| GET | `/api/auth/me` | 登录用户 | 当前用户 `id/username/realName/role` | #23/#24/#25 `[已有]` |
| POST | `/api/auth/logout` | 登录用户 | 退出登录（当前无服务端 token 失效列表，前端清本地态） | #23/#25/#26 `[已有]` |
| GET | `/api/student/exams?page=&size=` | STUDENT | 学生考试列表/大厅，分页 `StudentExamSummary` | #4/#5/#2/#14 过渡 `[已有]` |
| GET | `/api/student/exams/{examId}` | STUDENT | 考试详情 `StudentExamDetail`（不含题目/答案） | #6 `[已有]` |
| POST | `/api/student/exams/{examId}/start` | STUDENT | 开始或继续考试，返回 `StudentExamPaper` 与 `recordId` | #6/#7 `[已有]` |
| GET | `/api/student/exam-records/{recordId}` | STUDENT | 恢复答题 `StudentExamPaper`（本人记录校验） | #8/#9/#10/#11 `[已有，仅旧三题型字段]` |
| PUT | `/api/student/exam-records/{recordId}/answers` | STUDENT | 批量保存答案（当前请求仅 `questionId/answer`，≤100 题/次） | #8/#9/#10 `[已有，扩展待 A1-2]` |
| POST | `/api/student/exam-records/{recordId}/submit` | STUDENT | 提交答卷（行锁+幂等；当前返回 V1.0 `StudentResult`） | #8/#12/#13 `[已有，混合阅卷返回待扩展]` |
| GET | `/api/student/exam-records/{recordId}/result` | STUDENT | 成绩汇总 `StudentResult` | #13/#16 `[已有，三态待扩展]` |
| GET | `/api/student/exam-records/{recordId}/review` | STUDENT | 历史答题详情 `StudentReviewDetail`（当前仅旧三题型字段；未完成/未发布返回 409） | #17 `[已有，七题型待扩展]` |
| GET | `/api/student/history?page=&size=` | STUDENT | 历史考试分页 `StudentResult[]` | #15/#14/#23 `[已有，状态字段待扩展]` |

> 以上接口的路径、角色与字段均已按当前源码与 A1-1 验收记录核对。A1-1 未改变 `StudentExamController`、`StudentExamService` 与学生 DTO，因此不要假设 `StudentExamSummary/StudentResult/StudentPaperQuestion` 已带 V1.1 新字段。

### 6.2 页面 → 接口映射矩阵（逐页列出）

| 页面编号 | 页面 | 主要接口 / 数据来源 | 已有状态 | 待开发 / 待确认 |
|---:|---|---|---|---|
| 1 | 学生首页 | `GET /api/student/overview`（规划）；过渡可组合 `GET /api/student/exams`、`GET /api/student/history`；消息/公告/动态需后续接口 | `[待开发]`（A4 规划）；现状接口可作受限聚合 | 首页聚合接口、考试提醒、最近动态、消息/公告数据源；过渡方案需负责人确认 |
| 2 | 考试日历 | `GET /api/student/exams` | `[已有接口 + 前端分组]` | 无专用日历接口；页面新增 |
| 3 | 通知公告详情 | 建议 `GET /api/student/announcements/{id}`（未冻结/未实现） | `[规划中]` | `announcement` 表已有但无 API；需公告列表/详情接口与权限 |
| 4 | 考试大厅 | `GET /api/student/exams` | `[已有]` 基础列表；筛选可前端过滤 | `StudentExamSummary` 增 `gradingStatus/releaseStatus`（A1-3）；新视觉/筛选改造 |
| 5 | 考试分类列表 | `GET /api/student/exams` | `[已有接口 + 前端分类]` | 页面新增或共享 #4 组件；无需新接口 |
| 6 | 考试详情 | `GET /api/student/exams/{examId}`；`POST /exams/{examId}/start` | `[已有]` | 参加条件/规则摘要前端展示；不泄露答案 |
| 7 | 考试确认页 | `POST /api/student/exams/{examId}/start` | `[已有接口，页面新增]` | 若展示人工题阅卷说明，可能需要安全摘要字段（待确认） |
| 8 | 在线答题页 | `GET /exam-records/{recordId}`、`PUT .../answers`、`POST .../submit` | `[部分就绪]` 旧三题型可用 | A1-2：七题型作答恢复/保存/提交扩展；FILL 判分；`StudentPaperQuestion` 扩展字段 |
| 9 | 多媒体作答页 | `POST /api/files`、`GET /api/files/{fileKey}`、`DELETE /api/files/{fileKey}`、`GET record`、`PUT .../answers` | `[待开发]` 文件 API 未实现；表已建 | A1-05/A1-2：上传/下载/删除接口、答案绑定、安全配置子集、大小校验、清理策略 |
| 10 | 编程答题页 | `GET record`、`PUT .../answers` | `[待开发]` 仅旧字段 | A1-2：CODE 安全配置子集（languages/starterCode/ioExamples）、answerJson/answerText 保存；无编译/运行接口 |
| 11 | 答题卡页面 | 无新增后端接口；使用 #8 实时状态 | `[部分已有]` 现有简单弹层 | A1-2 新题型作答状态与题型分组统计；前端升级 |
| 12 | 交卷确认页 | `POST .../submit` | `[部分就绪]` 提交接口已有 | A1-2/A1-3：提交返回 `gradingStatus/releaseStatus/subjectiveScore`；附件上传/保存状态检查为前端依赖 |
| 13 | 考试结果页 | `GET .../result`、`POST .../submit` | `[部分就绪]` V1.0 字段 | A1-3/A3：`gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`；未发布掩码 |
| 14 | 学习中心 | `GET /api/student/history`（聚合）；`GET /api/student/overview`（规划）；`GET /api/student/wrong-book`（B1 规划） | `[部分就绪/规划中]` | 学习统计/趋势可先基于真实 history 聚合；真实数据不足时只显示空态 |
| 15 | 成绩中心 | `GET /api/student/history` | `[部分就绪]` 列表已有 | A1-3：状态字段与未发布掩码、筛选展示 |
| 16 | 单次考试成绩详情 | `GET .../result` | `[部分就绪]` | A1-3：三态/主观分；`releasedAt`（成绩发布时间）需契约确认 |
| 17 | 历史答题详情 | `GET .../review`、`GET /api/files/{fileKey}`（附件） | `[部分就绪]` 旧三题型可用 | A1-3：七题型字段、逐空结果、附件、评语；仅 PUBLISHED 可访问 |
| 18 | 错题本 | 建议 `GET /api/student/wrong-book`（A0 B1 规划，未实现） | `[规划中]` | 无错题表/API；需 A1-3 稳定后设计错题去重规则、筛选参数 |
| 19 | 错题详情 | 建议 `GET /api/student/wrong-book/{questionId}` 或复用已发布 review 数据（均未冻结） | `[规划中]` | 后端接口形态与权限需确认 |
| 20 | 错题练习 | 无后端练习接口；建议本地自测、不回写正式成绩 | `[规划中]` | 掌握状态是否仅本地或需后端持久化待负责人确认；不得写 `exam_record/answer_record` |
| 21 | 消息中心 | 建议 `GET /api/student/messages`、未读数接口（未冻结/未实现） | `[规划中]` | 消息表/接口/已读机制/与考试发布联动全部待后端 |
| 22 | 消息详情 | 建议 `GET /api/student/messages/{id}`、`POST /api/student/messages/{id}/read`（未冻结/未实现） | `[规划中]` | 同上；关联公告 #3 还依赖公告 API |
| 23 | 个人中心 | `GET /api/auth/me`；成绩/学习数据来自 history 或后续 overview | `[部分就绪]` | 头像/学号/班级无字段；学习概览聚合待接口 |
| 24 | 个人资料 | 当前仅 `GET /api/auth/me` 只读；建议 `PUT /api/student/profile`（未冻结/未实现） | `[规划中/部分只读]` | 可编辑字段、学号、班级、头像上传均无后端 |
| 25 | 账号与安全 | `POST /api/auth/logout`（已有）；`POST /api/auth/change-password`（A4 规划） | `[部分就绪/规划中]` | 修改密码接口待 A4；无多设备会话管理 |
| 26 | 设置与帮助 | `POST /api/auth/logout`（已有）；帮助/关于本地静态 | `[已有接口 + 本地静态]` | 无后端内容接口；无需新增接口即可展示静态说明 |

### 6.3 规划接口清单（当前均未实现，禁止当作已有能力）

> 下表接口名称除已在 A0 文档列出的外，其余为建议命名，需在对应阶段任务书中冻结。当前仓库没有这些控制器。

| 阶段 | 接口（规划/建议） | 用途 | 关联页面 | 依赖/备注 |
|---|---|---|---|---|
| A1-05 / A1-2 | `POST /api/files` | 上传附件（multipart：`file`、可选 `kind`），返回 `fileKey/kind/originalName/contentType/sizeBytes/url` | #9 多媒体作答 | 当前无实现；需文件大小/扩展名/魔数/归属校验 |
| A1-05 / A1-2 | `GET /api/files/{fileKey}` | 鉴权下载/预览附件（`download=1` 强制附件） | #9/#17 | 当前无实现；学生仅本人 TEMP/已绑定，教师仅本人考试已绑定；不得静态暴露 uploads |
| A1-05 / A1-2 | `DELETE /api/files/{fileKey}` | 删除未绑定临时附件 | #9 | 当前无实现；已绑定/交卷后不可删 |
| A1-2 / A2 | 扩展 `PUT /api/student/exam-records/{recordId}/answers` | 支持 `answerText/answerJson/attachmentKeys`，按题型校验并绑定附件 | #8/#9/#10/#12 | 当前仅 `questionId/answer`（≤255 字符） |
| A1-2 / A2 | 扩展 `GET /api/student/exam-records/{recordId}` | 返回新题型安全作答字段、已保存答案/附件、判分模式与安全展示配置子集 | #8/#9/#10/#11 | 当前只有 8 字段题目与旧答案；安全配置子集需确认 |
| A1-2 / A2 | 扩展 `POST /api/student/exam-records/{recordId}/submit` | 七题型自动/待人工分流，返回 `gradingStatus/releaseStatus/subjectiveScore`（未发布掩码） | #8/#12/#13 | 当前返回 V1.0 `StudentResult` |
| A1-3 / A3 | `GET /api/grading/exams`（教师） | 主观题阅卷中心考试列表与进度 | 教师端，非学生端直接调用 | 当前未实现；学生端仅间接依赖发布状态 |
| A1-3 / A3 | 扩展 `GET /api/student/exam-records/{recordId}/result` | 返回 `gradingStatus/releaseStatus/subjectiveScore/hasManualQuestions`，未发布掩码分数/统计 | #13/#16 | 当前返回 V1.0 字段；`releasedAt` 是否返回待确认 |
| A1-3 / A3 | 扩展 `GET /api/student/history` | 列表增加 `gradingStatus/releaseStatus/subjectiveScore`（未发布掩码） | #15/#14/#23 | 当前仅 V1.0 字段 |
| A1-3 / A3 | 扩展 `GET /api/student/exam-records/{recordId}/review` | 仅 `PUBLISHED` 可看；七题型逐题详情、逐空结果、附件、人工评语 | #17 | 当前仅旧三题型且字段简短；未发布 409 |
| A1-3 / A3 | 扩展 `GET /api/student/exams` 返回字段 | `StudentExamSummary` 增加可空 `gradingStatus/releaseStatus` | #4/#5 | 当前 DTO 没有 |
| A4 | `GET /api/student/overview` | 学生首页聚合：进行中考试、可参加/即将开始数量、已出分/待公布数量、最近成绩等 | #1 | A0 已规划字段；当前未实现；具体字段以 A4 任务书为准 |
| A4 | `POST /api/auth/change-password` | 旧密码校验 + BCrypt 重新哈希修改密码 | #25 | 当前未实现 |
| B1 / 后续 | `GET /api/student/wrong-book` | 错题本列表（仅已发布成绩错题，支持筛选） | #18 | A0 B1 规划；当前无表/API；需先完成 A1-3 并确认错题去重规则 |
| B1 / 后续 | 建议 `GET /api/student/wrong-book/{questionId}` | 错题详情（或复用已发布 review 数据，未冻结） | #19 | 方案待定；不得在未发布时泄露答案 |
| 后续（建议） | 建议 `GET/POST /api/student/messages`、`GET .../{id}`、`POST .../{id}/read` | 站内消息列表/详情/已读 | #21/#22 | 无表、无接口，需完整消息模块设计；第一版可用站内消息，不强制订阅消息 |
| 后续（建议） | 建议 `GET /api/student/announcements`、`GET .../{id}` | 学生公告列表/详情 | #3/#22 | `announcement` 表存在但无 API；需公告管理端配套或种子数据来源 |
| 后续（建议） | 建议 `GET/PUT /api/student/profile` | 个人资料读取/编辑；头像、学号、班级字段需后端表结构确认 | #24 | 当前无字段/无接口；班级模块不存在 |
| 后续（建议） | 无后端接口（首版本地存储）或建议 `PUT /api/student/wrong-book/{questionId}/mastery` | 错题练习掌握状态 | #20 | 首版建议仅本地自测，不回写成绩；后端持久化另行评审 |

### 6.4 学生作答请求/存储字段映射（规划目标，待 A1-2 实现）

> 当前 `StudentAnswerSaveRequest` 仍只有 `questionId` 与 `answer`（≤255 字符）；下表是 A0/A1-1 已确定的七题型目标映射，不能描述为现在已支持。

| 题型 | 评卷方式 | 保存字段（目标） | 校验/边界（目标） | 判分/可见性（目标） |
|---|---|---|---|---|
| `SINGLE` | AUTO | `answer`（选项键） | 必须是选项键之一 | 完全一致得满分；交卷即自动出分（纯客观卷） |
| `MULTIPLE` | AUTO | `answer`（规范化去重排序如 `A,C`） | 选项集合 | 集合完全一致得满分，否则 0 分，无部分分 |
| `JUDGE` | AUTO | `answer`（`T/F`） | 规范化为 T/F | 一致得满分，否则 0 分 |
| `FILL` | AUTO | `answerJson.blanks[{no,value}]` | 空号合法；单空 ≤200 字符；全空视为未作答；忽略多余空号、服务端重建完整空列表 | ALL_OR_NOTHING 或 PER_BLANK；全部空正确才 `isCorrect=true`；部分正确可有分但计 WRONG；作答页不返回可接受答案 |
| `SHORT` | MANUAL | `answerText` | trim 后 1–5000 字符；空串=清除作答 | 交卷不自动给分，待人工阅卷；未作答自动 0 分并写系统评语；发布后 review 才显示参考答案/评语 |
| `MEDIA` | MANUAL | `answerText`（可空，受 `textRequired/maxTextLength` 约束）+ `attachmentKeys[]` | 至少 1 个附件；1–`maxCount` 个；kind 在 `allowedKinds` 内；归属 TEMP 且未绑定他处；总大小 ≤60MB；`answerText` 上限 ≤1000（以配置 `maxTextLength` 为准） | 交卷不自动给分，待人工阅卷；未作答自动 0 分；发布后才可下载附件查看参考要点/评语 |
| `CODE` | MANUAL | `answerJson.language` + `answerText` | `language` 必须在 `answerConfig.languages` 白名单 `JAVA/PYTHON/C/CPP/JAVASCRIPT` 内；代码 trim 后 1–20000 字符；空串=清除作答 | 交卷不自动给分，待人工阅卷；未作答自动 0 分；不编译、不运行、不判题；发布后 review 才显示代码与参考实现/评语 |

**保存通用规则（目标，待 A1-2 实现）：** 每次最多 100 项、`questionId` 不重复且必须属于当前 `exam_record.paper_snapshot`；题目题型与提交字段不匹配返回 400；仅 `IN_PROGRESS` 且未过服务端 `deadline` 可保存，超时/已交卷返回 409；客户端不得提交分数或标准答案，服务端计算成绩。

### 6.5 安全与数据隔离硬约束

1. 学生作答接口（`GET exam-records/{recordId}`、`POST start` 等）绝不返回 `answer/answerConfig/analysis/referenceAnswer/rubric`；`answerConfig` 若需下发展示子集，必须使用单独安全 DTO，只含 `instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength` 或 `languages/starterCode/ioExamples`，且经过 `StudentDtoSecurityTest` 断言。
2. 学生成绩/历史接口不得返回逐题正确答案；`review` 仅在成绩 `PUBLISHED` 后可访问，未发布返回 409 且不泄露任何答案/解析/分数。
3. 所有 `recordId` 查询必须校验归属当前 JWT 学生，越权统一 404/无权，不泄露他人记录是否存在。
4. 图片/附件下载必须带 Authorization 鉴权；不得把 `uploads/` 映射为静态目录，不得在 URL query 中携带 token。
5. 密码只在登录/修改密码时传输，服务端 BCrypt 加密；前端不保存数据库密码、JWT 密钥或明文密码。
6. 前端不得计算或提交最终成绩、单题得分；判分、汇总、状态流转全由后端事务完成；交卷接口幂等。

---

## 7. 题型扩展与成绩展示规则

### 7.1 七题型页面渲染与优先级

| 题型 | 作答入口 | 主要页面 | 优先级 | 当前可作答性 |
|---|---|---|---|---|
| SINGLE | 单选列表 | #8 在线答题页 | P0（V1.0 已有） | 当前可用 |
| MULTIPLE | 多选列表 | #8 在线答题页 | P0（V1.0 已有） | 当前可用 |
| JUDGE | 正确/错误按钮 | #8 在线答题页 | P0（V1.0 已有） | 当前可用 |
| FILL | 按空输入框 | #8 在线答题页 | P1（随在线答题升级） | 待 A1-2 |
| SHORT | 长文本 textarea | #8 在线答题页 | P1（随在线答题升级） | 待 A1-2 |
| MEDIA | 附件上传+文字说明 | #9 多媒体作答页 | P1 | 待 A1-2 + 文件 API |
| CODE | 语言选择+代码文本框 | #10 编程答题页 | P1 | 待 A1-2；不执行代码 |

### 7.2 成绩未发布展示规则（核心）

> 当前 A1-1 现状：数据库 `exam_record` 已有 `grading_status/release_status/subjective_score/released_at` 等字段且旧记录已回填，但 `StudentResult/StudentExamSummary/StudentExamService` 仍是 V1.0 形态，学生 API 暂不返回这些字段。以下规则是 **A1-3/A3 目标行为**，在实现并验收前不得宣称已生效。

**状态枚举：**

| 维度 | 枚举值 | 含义 |
|---|---|---|
| `gradingStatus`（答卷阅卷状态） | `AUTO_COMPLETED` | 纯客观/全自动阅卷完成 |
| | `PENDING_MANUAL` | 含人工题且尚无人打分（待阅卷） |
| | `GRADING` | 人工题已部分打分，仍有待阅 |
| | `COMPLETED` | 全部题目阅卷完成 |
| `releaseStatus`（成绩发布状态） | `NOT_READY` | 阅卷未完成，不可发布 |
| | `READY` | 阅卷完成，等待教师发布 |
| | `PUBLISHED` | 已发布，学生可见成绩与答题详情 |

**学生可见性矩阵（A1-3 目标，依据 A0 MIXED_GRADING_DESIGN 第 4 节）：**

| 接口/页面 | `NOT_READY` | `READY` | `PUBLISHED` |
|---|---|---|---|
| `GET /api/student/exams`（列表/大厅/分类） | 可返回考试状态，但不得暴露分数；扩展后返回 `gradingStatus/releaseStatus` 用于副标签 | 同左，副标签“待发布” | 同左，副标签“已出分”；不返回题目答案 |
| `GET /api/student/exam-records/{recordId}/result`（#13/#16） | HTTP 200：返回 `gradingStatus/releaseStatus/hasManualQuestions/questionCount/status/startTime/deadline/submitTime`；`objectiveScore/subjectiveScore/totalScore/correctCount/wrongCount/unansweredCount` 全部为 `null`；页面显示“阅卷中/待发布”，不显示分数与对错 | HTTP 200：同样隐藏分数，显示“待发布/阅卷已完成，等待教师发布成绩” | 返回完整成绩：总分、客观分、主观分、对错未答；页面正常展示并开放答题详情 |
| `POST .../submit`（#12/#13） | 返回状态与掩码字段，不返回未发布分数/统计 | 同左 | 返回完整结果（旧纯客观卷交卷即 `PUBLISHED`） |
| `GET /api/student/history`（#15/#14） | 记录存在，分数与统计字段为 `null`，页面显示“待阅卷/待发布” | 同左 | 正常返回分数与统计 |
| `GET .../review`（#17） | **409**“成绩尚未开放”，不返回任何答案/解析/逐题详情 | **409**“成绩尚未开放” | 200，按题型返回本人答案、参考答案/评分要点、逐题得分、解析、人工评语、附件元数据（仅本人） |
| 页面入口控制 | 隐藏/禁用“查看答题详情”；如用户从旧缓存进入 #17，409 后清除内容并提示返回成绩中心 | 同左 | 显示“查看答题详情”入口 |

**前端展示规则：**

1. 未发布（`NOT_READY`/`READY`）时，不得显示任何形式的分数、百分比、客观题小计、对错数量、排名或“部分得分”；不得用“0 分”代替 `null`，也不得前端从其他接口拼凑。
2. 文案映射：`gradingStatus=PENDING_MANUAL` → “待阅卷”；`GRADING` → “阅卷中”；`releaseStatus=READY` → “待发布/阅卷已完成，等待教师发布成绩”；`PUBLISHED` → “已出分”；纯客观卷 `AUTO_COMPLETED + PUBLISHED` 保持立即出分。
3. 已发布后 `totalScore` 为最终成绩（客观分 + 主观分，`scale=2 HALF_UP`）；`hasManualQuestions=false` 时不显示主观题得分栏；旧 V1.0 记录缺少新字段时按兼容默认值（已交卷且汇总非空 → `AUTO_COMPLETED/PUBLISHED`）由后端处理，前端按拿到的新字段展示。
4. 成绩发布时间：A0 的 `StudentResult` 规划字段清单没有 `releasedAt`，但本文 #16 规划要求展示“成绩发布时间”。建议 A1-3 任务书确认是否在 `StudentResult` 增加 `releasedAt`（字符串/时间），或明确页面以“交卷时间”替代并改文案；在契约确认前，不得把 `submitTime` 冒充“成绩发布时间”，也不得展示假时间。
5. 旧记录兼容：V1.0 已交卷 46 条在 A1-1 迁移中已回填 `AUTO_COMPLETED/PUBLISHED`；前端回归测试必须覆盖旧客观卷快速出分、旧历史详情、旧快照缺 `gradingMode/answerConfig` 时正常展示。

---

## 8. 多媒体作答的微信小程序兼容性风险

> 当前状态：文件上传/下载/删除 API 尚未实现（A1-05/A1-2 待开发），所以下面所有页面交互都需要在这些接口交付并完成真机验证后才能算 PASS；本节作为实现与测试的风险清单，不代表已实现。

### 8.1 能力与 API 对应

| 场景 | 小程序 API（建议） | 关键限制/风险 | 验证要求 |
|---|---|---|---|
| 选图片 | `wx.chooseMedia({mediaType:['image'], count, sizeType:['compressed']})` | 返回临时路径；`count` 受当前题目 `maxCount` 与微信版本限制；压缩后仍可能超过单文件 5MB；部分格式（如 webp）在旧系统/组件兼容性差异 | 开发者工具 + 真机；选后先读文件大小/类型，不合格先提示，不直接上传 |
| 选视频 | `wx.chooseMedia({mediaType:['video'], maxDuration:60, sourceType:['album','camera']})` | 20MB 上限下手机视频很容易超限；压缩受 `sizeType` 与机型影响；上传耗时长，弱网易失败 | 真机至少一台 Android/iOS；测试接近 20MB 的 MP4/MOV 上传与播放 |
| 选音频 | `wx.chooseMessageFile({count:1, type:'file', extension:['mp3','m4a','aac']})` | **只能从微信聊天记录选择**，用户需先把音频发到文件传输助手/聊天；V1.1 不做现场录音；不同微信版本对 `extension` 过滤表现可能不同 | 开发者工具模拟 + 真机从聊天文件选择 |
| 选文档 | `wx.chooseMessageFile({count:3, type:'file', extension:['pdf','doc','docx','txt','zip']})` | 同样依赖聊天文件；文件大小 10MB 上限；文件名可能含特殊字符/超长；用户可能选到微信无法预览的 zip/txt | 真机选文件、校验大小类型、保存后从 review 再打开验证 |
| 上传 | `wx.uploadFile({url, filePath, name:'file', header:{Authorization}, formData:{kind}})` | 单文件串行上传；返回 `data` 是字符串，需 `JSON.parse` 并检查业务 `code`；超时/弱网/中断失败；401 要回登录；413/400 要明确提示；并发控制与状态管理复杂 | 开发者工具网络面板 + 真机弱网；逐个上传失败重试；确认上传成功前不可保存成功 |
| 下载/预览 | `wx.downloadFile({url, header:{Authorization}})` 后再 `wx.previewImage` / `<image>` / `<video>` / `wx.createInnerAudioContext` / `wx.openDocument` | `<image>`/`<video>` 不能自定义请求头，不能直接绑定需鉴权的 `/api/files/{fileKey}`；`downloadFile` 返回 200 也可能是错误 JSON；临时文件重启后失效；大视频下载耗时 | 真机下载后预览图片/播放音视频/打开 PDF/DOC/DOCX；TXT/ZIP 降级提示 |
| 代码编辑 | `<textarea maxlength="-1">` + 语言 `picker` | 小程序原生 `textarea` 层级高，可能与底部按钮/弹层重叠；不做语法高亮/自动缩进；长文本输入性能与键盘遮挡需验证 | 真机输入 20000 字符边界、长代码滚动、底部按钮遮挡 |
| 本地文件校验 | `wx.getFileSystemManager().getFileInfo`/`stat` 或选择结果字段 | 部分机型临时文件大小获取行为差异；需要以服务端最终校验为准 | 真机检查大文件提示与上传失败回退 |

### 8.2 配置与业务限制（A1-1 已冻结配置 + A1-2 待实现规则）

- `MediaAnswerConfig`（version=1）已包含：`instruction`、`allowedKinds`（`IMAGE/AUDIO/VIDEO/DOC` 非空子集）、`maxCount`（1–3）、`maxFileSizeMb`（1–20，且不超过允许类型的最小全局上限）、`textRequired`、`maxTextLength`（1–1000）、`referenceAnswer`、`rubric`。
- 服务端全局单文件上限：`IMAGE 5MB`（jpg/jpeg/png/webp）、`AUDIO 10MB`（mp3/m4a/aac）、`VIDEO 20MB`（mp4/mov）、`DOC 10MB`（pdf/doc/docx/txt/zip）；题目配置只能收紧不能放宽；A0/A2 规划单题附件合计 ≤60MB、每个 `exam_record` 绑定总大小 ≤200MB、每个学生 TEMP 文件数 ≤50（具体以 A1-2 任务书为准）。
- 学生作答页/接口只能拿到展示必需的安全配置子集（如允许类型、数量、单文件大小上限、文字说明要求与上限、`instruction`），**绝对不得返回 `referenceAnswer/rubric`**；注意 A0 `StudentPaperQuestion` 4.3 字段清单尚未明确列出该安全配置子集，需在 A1-2 契约中补充确认。
- 上传前校验大小/扩展名/类型；上传成功后附件先为 TEMP，保存答案时后端校验并绑定；保存失败保留本地状态允许重试；有上传中/失败附件禁止直接交卷；取消未绑定临时文件通过 `DELETE /api/files/{fileKey}`（接口待实现）。

### 8.3 真机验证强制项（未通过不得报 PASS）

1. 20MB 以内 MP4 在开发者工具与至少一台真机上的 `wx.uploadFile` 耗时、成功率、超时提示与 `<video>` 播放。
2. `wx.downloadFile` 携带 `Authorization` 头下载得到的临时路径能正常用于 `<image>`、`<video>`、`InnerAudioContext` 与文档预览。
3. `wx.openDocument` 对 pdf/doc/docx 的预览效果，以及对 txt/zip 不支持时的降级提示（如“请用电脑端查看/下载”）。
4. 原生 `<textarea>` 在小程序原生组件层级下与底部操作条、答题卡弹层、交卷确认层的遮挡/滚动问题。
5. 弱网/断网下上传失败重试、退出页面再进入后按服务端 `attachmentKeys` 恢复附件列表、临时路径失效后重新下载。
6. Spring multipart 配置（建议 25MB 上限）与 Tomcat 连接超时在真实 20MB 上传下的表现。
7. 本地开发 `apiBaseUrl` 当前为 `http://127.0.0.1:8080`：开发者工具需按现有流程勾选“不校验合法域名、web-view、TLS 版本以及 HTTPS 证书”；真机无法访问电脑的 `127.0.0.1`，演示需使用真机可访问的局域网地址或部署 HTTPS 合法域名，且不得把开发配置当生产配置。
8. 若真机验证发现视频上传不稳定，按 A0 可行性文档策略先缩小限制（例如视频上限降为 10MB）保障 P0 主链路演示，并记录问题与后续修复，不静默放开限制。

---

## 9. 编程答题文本提交边界

### 9.1 产品定位与明确不做

- V1.1 的 `CODE` 题只做：**语言选择 + 代码文本编写/粘贴 + 自动保存 + 文本提交 + 教师人工阅卷**。
- 明确不做：编译、运行、单元测试、沙箱、在线判题、代码查重、AI 评分、语法高亮/语言服务、依赖安装、终端交互。
- 因此编程答题页不展示“运行结果/通过率/隐藏用例”等字段，也不存在任何执行接口；教师端与后端同样不得执行学生代码。

### 9.2 页面边界与字段

| 项目 | 规划规则 | 当前状态 |
|---|---|---|
| 语言白名单 | `JAVA / PYTHON / C / CPP / JAVASCRIPT`，且只能从题目 `answerConfig.languages` 中选择 | A1-1 已支持题库配置；学生页面待 A1-2 |
| 参考代码模板 | 进入页面可折叠查看 `starterCode`（≤2000 字符）；不是参考答案 | 题库配置已有；学生接口安全下发待 A1-2 |
| 输入输出示例 | 若教师配置 `ioExamples`（0–5 条，含 `input/output/explanation`）可展示为示例说明，不执行、不判题 | 题库配置已有；学生接口安全下发待 A1-2 |
| 参考答案/评分要点 | `referenceAnswer/rubric` 绝不在学生答题接口返回；仅教师阅卷与成绩 `PUBLISHED` 后 `review` 按规则展示参考实现/评语 | 依赖 A1-2 安全 DTO 与 A1-3 review |
| 代码输入 | 原生 `<textarea maxlength="-1">`，等宽字体最小高度约 46vh；右上角字符数 `当前/20000`；超限禁止保存并提示 | 待 A1-2 |
| 代码保存 | `{questionId, answerJson:{language}, answerText:code}`；trim 后 1–20000 字符；空串视为清除作答；不校验语法、不执行 | 当前 `PUT /answers` 不支持，待 A1-2 |
| 本地草稿 | key `easyexam_code_draft_{recordId}_{questionId}`；800ms 防抖写入；进入无服务端答案且有草稿时恢复并提示；保存成功/交卷成功后清理 | 待 A1-2 |
| 自动保存 | 800ms 防抖；保存成功显示“已保存 HH:mm:ss”；失败显示重试入口并保留本地草稿；页面隐藏/返回时冲刷 | 待 A1-2 |
| 超时/409 | 页面 `onShow` 检查本地截止时间；超时或服务端 409 提示考试已结束并回 #8 触发交卷/跳 #13 | 依赖答题页超时逻辑与 A1-2 |
| 展示安全 | 代码仅作为纯文本渲染，不解析 HTML/脚本；不写入日志正文；不 `eval`；复制/长按选择按微信文本能力降级处理 | 实现时验证 |
| 当前可作答性 | 当前后端仍只接受 `answer`（≤255 字符），**CODE 作答尚不可用**；不得在现网演示中假设可用 | 待 A1-2/A2 完成 |

> 说明：A0 `StudentPaperQuestion` 4.3 字段清单未明确列出 CODE 的安全展示配置（`languages/starterCode/ioExamples`），但页面规范要求使用这些字段；需在 A1-2 契约中明确安全下发字段与 DTO 断言，不能把完整 `answerConfig`（含 `referenceAnswer/rubric`）直接透传给学生端。

---

## 10. 全局状态与异常处理设计

### 10.1 状态矩阵

| 状态 | 触发场景 | 页面表现 | 用户可执行动作 | 数据安全/实现要求 |
|---|---|---|---|---|
| 加载中 | 首屏、下拉刷新、提交、上传 | 首屏骨架/加载文案；按钮禁用并显示 loading；下拉刷新使用系统态；上传逐项状态 | 可返回（不丢已填内容），避免重复点击 | 不闪现空态或假数据；保留已有输入 |
| 网络失败/超时 | 请求失败、断网、服务端 5xx、上传失败 | 错误卡片 + 原因 + 重试按钮；答题页保留本地输入与草稿；上传项显示失败可重试/删除 | 重试；留在本页；返回安全页 | 不自动丢弃输入；不将未保存内容当已保存；不显示假成功 |
| 空数据 | 无考试、无历史、无错题、无消息、无公告、无日历安排 | 各页空态插画/图标 + 一句说明 + 下一步按钮（如“去考试大厅”“去找考试”） | 跳转空态引导入口；刷新 | 不使用假数据填充；空成绩不显示 0 分假成绩 |
| 未登录/401 | 无 token、token 过期、接口 401 | 清理 `easyexam_token/easyexam_user`，统一 `wx.reLaunch('/pages/login/login')`；提示登录已过期 | 重新登录 | 清空当前账号页面内存态/草稿可见性；不继续请求受保护接口 |
| 角色权限不足/403 | 教师账号尝试进入学生功能；学生访问教师接口 | 登录时提示“该账号不是学生账号”；接口 403 展示“无权限”并引导返回 | 返回上一页/重新登录 | 前端不绕过；后端 Security 拦截为准 |
| 404 / 无权记录 | recordId 不存在或属于其他学生；消息/公告不存在 | 统一“记录不存在或无权访问”提示 + 返回按钮，不区分“存在但无权”与不存在 | 返回列表/首页 | 不在错误文案泄露资源存在性；不渲染其他学生数据 |
| 409 业务冲突 | 考试已结束/超时/已交卷/重复交卷；未发布查看 review；并发操作 | 展示服务端 `message` 的可理解文案（如“考试已结束，不能继续答题”“成绩尚未开放”）；成功后刷新或跳转结果页/成绩中心 | 查看结果/返回成绩中心/重新加载 | 交卷幂等由后端行锁保证；前端不重复评分/不继续改答案 |
| 400 参数/校验错误 | 登录字段为空、文件类型/大小不符、填空/代码超限、保存字段不匹配 | 表单行内错误或 toast，保留用户输入；文件错误明确指出哪个文件不合格 | 修改后重试；删除失败附件 | 前后端双重校验；文件名安全展示（不拼接 HTML） |
| 413 文件过大 | 上传超过单文件/合计限制 | 明确提示大小上限（如“图片不能超过 5MB”），上传前拦截优先，服务端兜底 | 重新选择更小文件 | 不静默压缩或绕过限制 |
| 按钮防重复 | 开始考试、保存、上传、交卷、提交、修改密码 | 请求中按钮 `disabled/loading`；交卷后跳转结果页并锁定 | 等待完成 | 后端 start/submit 仍须幂等/行锁，不能只依赖前端 |
| 页面隐藏/卸载 | 切换应用、返回、跳子页 | 冲刷未保存答案/代码草稿；记录 `dirtyQuestionId`；进入 #9/#10 前保存当前状态 | 返回自动恢复 | 网络失败时保留本地输入并提示，不丢答案 |

### 10.2 分页面空态/错误引导建议

- **首页**：无进行中考试 → 不显示空卡片，直接显示“去考试大厅看看”；无成绩 → “完成考试后这里会展示最近成绩”；接口失败 → 整页错误重试卡片。
- **考试大厅/分类/日历**：无考试 → “暂无可参加的考试，请等待老师发布”；筛选无结果 → “当前筛选条件下没有考试”+“查看全部”；网络失败 → 保留筛选条件并重试。
- **考试详情/确认**：考试不存在或不属于当前学生可见范围 → 提示并返回列表；未开始/已结束禁用主按钮并解释原因。
- **在线答题/子页**：保存失败 → 顶部状态行“保存失败，点击重试”，不阻断继续答题但交卷前必须处理；上传中/失败 → 禁止直接交卷；超时 → 自动交卷提示；服务端 409 → 跳结果/刷新。
- **成绩/历史/答题详情**：无历史 → “还没有交卷记录，去考试大厅看看”；成绩待发布 → 状态说明 + 返回；review 409 → 清空旧内容 + “成绩尚未开放，暂不能查看答题详情”+ 返回成绩中心；404 → 无权/不存在。
- **错题本/练习**：无错题 → “暂无错题，完成考试并等待成绩发布后再来看看”；练习无选题 → 返回错题本。
- **消息/公告**：无消息/无公告 → “暂时没有新消息/公告”；消息不存在 → 返回消息中心；未读接口未实现时不做假红点。
- **个人资料/安全/设置**：接口不可用 → 静态展示当前真实账号信息并隐藏编辑入口；保存失败保留表单并提示。

### 10.3 状态文案与常量集中管理

后续实现时建议新增小程序端常量模块（例如 `utils/constants.js`，本任务不创建代码），集中维护：

- 七题型中文标签与颜色：`SINGLE 单选`、`MULTIPLE 多选`、`JUDGE 判断`、`FILL 填空`、`SHORT 简答`、`MEDIA 多媒体`、`CODE 编程`；
- `gradingStatus` 中文标签：待阅卷/阅卷中/阅卷完成/自动完成；
- `releaseStatus` 中文标签：待发布/待发布（阅卷完成）/已出分；严格按照 `NOT_READY → 待阅卷/阅卷中`、`READY → 待发布`、`PUBLISHED → 已出分` 的映射，不各页硬编码；
- 考试状态 `NOT_STARTED/AVAILABLE/IN_PROGRESS/SUBMITTED/ENDED`、答卷状态 `SUBMITTED/TIMEOUT_SUBMITTED`、题型评分方式 `AUTO/MANUAL`、附件 kind `IMAGE/AUDIO/VIDEO/DOC`。

---

## 11. 页面视觉统一规范建议

### 11.1 现有视觉基调（来自当前 `app.wxss`）

| 视觉项 | 现有值/建议 | 说明 |
|---|---|---|
| 页面背景/文字 | 背景 `#eef3fb`；正文 `#1f2937`；字体 `PingFang SC / Microsoft YaHei` | 保持现有蓝系清爽风格，不引入高饱和杂色 |
| 顶部 Hero | 渐变 `linear-gradient(120deg, #0b3d91 0%, #1f6feb 60%, #38bdf8 100%)`，圆角约 `28rpx` | 用于 Tab 根页面/关键概览页顶部；内边距与字号统一 |
| 白色卡片 | 白底、圆角约 `22rpx`、轻阴影/间距 | 题目卡、列表卡、结果卡统一圆角与留白；长文本自动换行 |
| 主按钮/次按钮 | 主按钮 `#1f6feb` 白字、圆角 `999rpx`；次按钮描边 | 主操作每屏不超过 1 个视觉主按钮；危险操作（交卷/退出）可加二次确认，不滥用红色 |
| 导航栏 | `navigationBarBackgroundColor: #0b3d91`，白字，背景 `#eef3fb` | 保持默认导航栏；若后续改自定义导航需评估状态栏适配与返回胶囊兼容 |
| 状态色 | `ready #067647/#d1fadf`；`progress #0b3d91/#e8f1ff`；`wait #93370d/#fef0c7`；`done #475467/#f2f4f7`；`ended #b42318/#fee4e2`；错误 `.alert #b42318/#fee4e2` | 沿用现有状态标签配色；未发布/待阅卷用 `wait`，已发布/成功用 `ready`，进行中用 `progress`，已结束/错误用 `ended` |
| 间距/安全区 | 页面左右边距建议 `28rpx`，卡片间距 `24rpx`；底部按钮适配 `env(safe-area-inset-bottom)` | 答题页底部操作条、交卷按钮、多媒体附件操作按钮均需避开安全区 |
| 触控与可读性 | 可点击区域建议不小于 `88rpx` 高；正文不小于 `28rpx`，最小辅助文字约 `24rpx`；长题干/代码/文件名允许换行或等宽字体 | 小学条款可读性；按钮文字不截断；代码/长答案 `white-space: pre-wrap` + 等宽字体，不横向溢出 |

### 11.2 七题型颜色映射建议（后续集中常量维护）

| 题型 | 建议主色/底色（与 A0 语义一致） | 使用位置 |
|---|---|---|
| `SINGLE` 单选 | 蓝 `#1f6feb / #e8f1ff` | 题型标签、答题卡分组 |
| `MULTIPLE` 多选 | 紫 `#7c3aed / #f3e8ff` | 题型标签、答题卡分组 |
| `JUDGE` 判断 | 青 `#0891b2 / #cffafe` | 题型标签、答题卡分组 |
| `FILL` 填空 | 绿 `#067647 / #d1fadf` | 题型标签、逐空输入提示 |
| `SHORT` 简答 | 橙 `#c2410c / #ffedd5` | 题型标签、人工标记 |
| `MEDIA` 多媒体 | 粉 `#be185d / #fce7f3` | 题型标签、附件类型标签 |
| `CODE` 编程 | 灰蓝 `#475467 / #e2e8f0` | 题型标签、代码块头 |

> 颜色为设计建议，实施时以统一常量文件维护，不散落硬编码；需保证文字与底色对比度满足可读性。

### 11.3 页面骨架模式

1. **Tab 根页面**（#1/#4/#14/#21/#23）：顶部 Hero（标题/问候/副标题）+ 白色圆角卡片内容区；首页/个人中心可加统计卡；列表页支持下拉刷新；设置/关于类子页不加 Hero 渐变，避免视觉过重。
2. **列表卡片**：左主信息（标题、元信息标签）+ 右状态标签/操作；长标题两行省略并在详情展示全文；状态标签颜色集中管理；空态与错误态占满内容区并给出重试/下一步按钮。
3. **答题类页面**：Sticky 顶部信息条 + 题目卡 + 底部操作条；交互状态（已选、未选、禁用、保存中、保存失败、已保存）全部有明确视觉反馈；倒计时 `≤300s` 用警示色（`#b42318`/`#93370d` 语义），归零自动交卷。
4. **表单/资料/安全页**：标签在上或左对齐，错误文案在字段下方行内提示；保存按钮底部固定或表单底部，提交时 loading 禁用；输入框不保存明文密码到 storage。
5. **图片/附件**：使用缩略图/类型标签 + 文件名 + 大小 + 上传状态（上传中/成功/失败/删除）；预览操作有明确按钮，图标与文本同时出现，避免只靠颜色区分状态。

### 11.4 五 Tab `tabBar` 视觉建议（后续实现）

- 顺序与文案：首页 / 考试 / 学习 / 消息 / 我的；每项配普通+选中两套图标（本地 PNG，建议 81×81px 或按微信规范尺寸）。
- 选中色 `#1f6feb`，未选中 `#667085`，背景 `#ffffff`，上边框浅灰；与页面主色一致。
- 未读/待办角标仅在真实后端数据可用时显示，数量为 0 不显示；消息未读接口未实现时不显示假红点。

---

## 12. 开发优先级、阶段依赖与实施建议

### 12.1 26 个页面优先级总表

| 优先级 | 页面编号与名称 | 页面数 | 主要后端依赖 | 实施前检查/验收重点 |
|---|---|---:|---|---|
| **P0 V1.1 核心页面** | 1 学生首页、4 考试大厅、5 考试分类列表、6 考试详情、8 在线答题页（升级）、11 答题卡页面、15 成绩中心、23 个人中心 | 8 | #1 依赖 A4 `overview`（或确认过渡聚合）；#4/#5/#6/#15/#23 复用现有学生/认证接口；#8/#11 旧三题型已有基础，新题型扩展看 P1；#15 新状态依赖 A1-3 | 五 Tab 外壳与视觉统一；旧三题型 V1.0 全流程回归通过；未发布/新题型不得用假数据；#1 不造假统计；#23 只展示真实账号信息 |
| **P1 V1.1 题型扩展** | 7 考试确认页、9 多媒体作答页、10 编程答题页、12 交卷确认页、13 考试结果页、16 单次考试成绩详情、17 历史答题详情（另 #8 的 FILL/SHORT 部分属 P1） | 7 | #7 复用 start；#9/#10 依赖文件 API + A1-2 作答扩展；#12/#13/#16/#17 依赖 A1-2 提交与 A1-3 三态/review | 七题型作答/保存/恢复/提交；多媒体真机上传/预览/重试；代码仅文本提交不执行；交卷确认拦截未答/上传中；未发布三态掩码与 409 文案；人工评语/附件仅发布后可见 |
| **P2 学习体验增强** | 2 考试日历、14 学习中心、18 错题本、19 错题详情、20 错题练习、21 消息中心、22 消息详情 | 7 | #2 复用 `/api/student/exams`；#14 复用 history（真实数据聚合），overview/wrong-book 规划；#18–#20 依赖 B1/后续后端；#21–#22 依赖消息模块后端 | 日历前端分组不改变服务端状态；学习中心只用真实数据、不足时显示空态；错题本/消息后端未获批前只保留规划不开发；错题练习本地自测不回写成绩；站内消息不强制订阅消息 |
| **P3 完善体验** | 3 通知公告详情、24 个人资料、25 账号与安全、26 设置与帮助 | 4 | #3 依赖公告 API（未建）；#24 依赖资料/班级字段（未建）；#25 依赖 A4 修改密码接口（未实现）；#26 本地静态+已有 logout | 公告无 API 不上线假内容；个人资料只展示真实字段，不伪造学号/班级；修改密码不做假提交；设置/帮助说明与实际功能一致，退出登录清理本地态 |

### 12.2 阶段依赖与推进顺序（仅规划，本任务不执行）

1. **前置契约冻结（A1-2 任务开始前/并行评审）**
   - 确认学生作答 DTO 安全扩展字段：`StudentPaperQuestion` 新增 `gradingMode/answerText/answerJson/attachments` 以及 MEDIA/CODE 安全配置子集（`instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength` 或 `languages/starterCode/ioExamples`），并纳入 `StudentDtoSecurityTest`，禁止透传 `referenceAnswer/rubric`。
   - 确认 `PUT answers` 七题型请求体、`POST submit` 返回的 `gradingStatus/releaseStatus/subjectiveScore`（未发布掩码）与 `GET record` 恢复字段。
   - 确认文件 API（A1-05/A1-2）及上传限制/清理策略。
2. **P0 基础体验（可先于后端新题型完成的部分）**
   - 五 Tab 壳与 `tabBar` 配置、登录落地页切换；#4/#5/#6 详情与列表升级；#8 旧三题型回归与答题卡/#11、#12 骨架；#15 现有历史页保留回归；#23 基础信息展示；#1 页面结构和错误/空态框架可先做，但数据接入必须等 `overview` 或经批准的过渡聚合。
   - 保持 V1.0 旧三题型流程可用是硬前提；A1-1 的改动不得被小程序页面改动破坏。
3. **P1 七题型闭环（依赖 A1-2/A1-3）**
   - A1-2 完成后：FILL/SHORT 在 #8 行内作答；#9 多媒体上传/预览/保存；#10 编程文本提交；#11/#12 完整答题卡与交卷确认；提交后 #13 初版。
   - A1-3/A3 完成后：成绩中心 #15 状态筛选、结果 #13/#16 三态、#17 七题型详情与附件/评语；严格用真实 HTTP+MySQL 验证未发布掩码、409、越权与幂等。
4. **P2/P3 后端能力确认后再开发**
   - 错题本/错题详情/错题练习需先完成 A1-3 并确认错题去重规则/接口，A0 已标 B1；消息中心/公告详情需先补消息与公告后端；个人资料编辑/班级需后端字段/模块；修改密码待 A4。
   - 不为凑页面数量开发无真实数据支撑的功能；P2/P3 未获批前保持规划状态。

### 12.3 验收门禁建议

- 任何页面标记“完成/通过”前，必须有真实接口联调证据（请求/响应 JSON 不含敏感信息）、开发者工具运行记录；多媒体/代码输入涉及真机能力的，必须提供真机验证记录，不能只凭静态检查或截图。
- 每次阶段回归必须覆盖：旧三题型全链路、旧快照/旧成绩兼容、学生 DTO 不泄露答案、未发布成绩不泄露、越权 recordId 返回 404/无权、重复交卷幂等、超时自动交卷、401 清理登录态。
- 任何 P2/P3 页面若后端未完成，前端只能展示“暂无/功能准备中”或不提供入口，不能用静态假数据冒充。

---

## 13. 兼容性、安全与待确认事项

### 13.1 兼容性约束

1. **V1.0 接口兼容**：已有接口路径、方法、字段名与语义保持不变；新增字段只增不改；新增可空字段需旧客户端可忽略（小程序发版需兼容字段为 `null`/缺失）。
2. **旧快照/旧数据兼容**：旧快照缺少 `gradingMode/answerConfig` 时按题型推导默认值（旧三题型恒 `AUTO`，`answerConfig=null`）；旧成绩缺少 `gradingStatus/releaseStatus` 时由后端按“已交卷且汇总非空 → `AUTO_COMPLETED/PUBLISHED`”处理；旧三题型判分/主流程不变。
3. **页面路径兼容**：现有 8 个页面路径保持不变；`pages/index/index` 保留重定向；新页面只能新增，不在未评估前删除旧页面；旧 `pages/hall/hall`、`pages/history/history` 等被同一路径升级时需回归旧入口。
4. **小程序基础库/真机差异**：多媒体选择/预览/上传、长文本输入、`textarea` 层级、音频播放等必须在真机验证；开发者工具默认“不校验合法域名”仅本地开发使用。
5. **本地服务地址**：当前 `app.js` 使用 `http://127.0.0.1:8080`；小规模演示若用真机需确保手机能访问服务地址（局域网/HTTPS 合法域名），该配置不在本规划任务中修改。
6. **不引入额外架构**：不引入 uni-app、不引入新第三方服务、不把扫码/音视频处理等复杂能力加入 V1.1 必需范围；状态管理使用原生小程序能力与现有 utils 封装，避免重造轮子。

### 13.2 后端/产品待确认事项（不阻塞本文交付，但阻塞后续实现）

| 序号 | 待确认问题 | 影响页面/阶段 | 当前处理 |
|---:|---|---|---|
| 1 | 阶段命名与范围：A1-1 验收文档写“A1-2/A2、A1-3”，A0 页面规范用“A2/A3/A4”；后续正式任务书以哪套编号为准 | 全部阶段依赖 | 本文同时标注“A1-2/A2”“A1-3/A3”“A4”与 A0 对应关系，实施以负责人任务书为准 |
| 2 | `StudentPaperQuestion` 的 MEDIA/CODE 安全配置子集字段未在 A0 4.3 明确列出，页面需要 `instruction/allowedKinds/maxCount/maxFileSizeMb/textRequired/maxTextLength`、`languages/starterCode/ioExamples` | #9/#10/A1-2 | 需 A1-2 契约冻结并加安全断言；未下发前页面无法完整展示配置，不得用完整 answerConfig 透传 |
| 3 | #16 要求“成绩发布时间”，但 A0 的 `StudentResult` 扩展字段未包含 `releasedAt` | #13/#16/A1-3 | 建议 A1-3 确认是否返回 `releasedAt`，或页面改用“交卷时间”并调整文案；未确认前不展示假发布时间 |
| 4 | 首页 `GET /api/student/overview` 是 A4 规划，但 #1 被列为 P0；若 A4 晚于 P0，是否允许用现有 `exams/history` 做受限聚合过渡 | #1/P0 | 需负责人确认过渡方案；不允许假数据；未确认前首页只做真实接口已有数据或空态 |
| 5 | 公告/消息后端未设计：`announcement` 表有但无 API，无消息表/API；是否排期开发、接口命名与字段 | #3/#21/#22/后续 | 本文仅规划列表/详情/已读能力并标“建议接口未实现”；第一版站内消息，不强制订阅消息 |
| 6 | 错题本接口只有 A0 B1 的 `GET /api/student/wrong-book`；错题详情、错题练习、掌握状态持久化接口尚未定义；练习是否仅本地 | #18/#19/#20/后续 | 首版建议本地自测、不回写正式成绩、掌握状态本地存储；后端持久化另行评审 |
| 7 | 个人资料字段：无学号/班级/头像字段/编辑接口，班级模块不存在；修改密码接口是 A4 规划 | #24/#25/后续 | 只展示现有 `/api/auth/me` 字段；资料编辑/班级/头像待后端字段与接口确认；修改密码不做假提交 |
| 8 | #5 考试分类列表与 #4 考试大厅是否合并为同一路由的筛选视图，还是保留独立页面路径；#13/#16、#11/#12 的文件复用形式 | 前端实施 | 本文按产品语义分列 26 页，允许合理复用组件/模板；具体文件路径由实施任务确认，本任务不新增页面文件 |
| 9 | 考试日历是否需要独立 API 或仅前端按 `/api/student/exams` 聚合 | #2 | 当前按复用现有列表接口设计；不新增后端负担；若后续考试数量很大需分页/按月查询再评审 |
| 10 | 消息“阅卷完成通知”是否发送、何时发送，以及考试时间调整规则 | #21/#22/消息后端 | 后续消息模块设计时与教师端联动确认；当前不实现 |

### 13.3 文档自检清单

- [x] 五个 Tab 导航结构图已给出，Tab 根页面与数量（3+10+7+2+4=26）明确。
- [x] 26 个页面全部覆盖，编号 1–26 连续、无重复、无遗漏。
- [x] 页面关系图、入口与返回路径、关键导航流与返回规则已给出。
- [x] 现有 8 个小程序页面与新规划页面映射已逐页列出，并说明 `login/index` 不属于 26 个产品页面。
- [x] 每页均列出主要功能、核心数据、入口与返回、接口依赖及当前状态。
- [x] 明确区分 `[已有]`、`[部分就绪]`、`[待开发]`、`[规划中]`，未把新题型作答、文件上传、人工阅卷、成绩三态、首页聚合、消息/公告/错题本等规划功能写成已实现。
- [x] 保留 A0/A1-1 已冻结的题型、阅卷、成绩发布、安全设计，未修改任何业务代码/数据库/接口/小程序页面。
- [x] 已包含多媒体作答小程序兼容性风险与真机验证项、编程题文本提交边界、成绩未发布展示规则、加载/网络失败/空数据/未登录/权限不足等状态设计、视觉统一规范建议。
- [x] 已列出后端/产品待确认事项，避免后续实施把未冻结接口当成现有能力。

---

*本文档为 V1.1 学生端小程序产品规划基线；后续页面实现、接口扩展、数据库变更与验收均需按阶段任务书单独执行并留存真实测试证据。*