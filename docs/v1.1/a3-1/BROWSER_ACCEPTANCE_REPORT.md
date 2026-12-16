# EasyExam V1.1 / A3-1 真实浏览器验收报告

- 验收日期：2026-12-17（Asia/Shanghai；证据 JSON 内 UTC 时间 `2026-12-16T18:11Z` 左右）
- 验收脚本：`scripts/prepare-v11-a3-1-ui-fixture.js` + `scripts/verify-v11-a3-1-ui.js`
- 浏览器环境：Windows 本地真实 Chrome（`C:\Program Files\Google\Chrome\Application\chrome.exe`），headless 模式 + CDP `9222`，独立临时 profile `logs/chrome-v11-a3-1-profile`（每轮重建，结束后 `Browser.close` + 进程清理）
- 前端环境：Vite 开发服务器 `http://127.0.0.1:5173`，通过真实代理访问 `http://127.0.0.1:8080`
- 后端与数据库：真实 Spring Boot 后端 + MySQL 8.0.39（未 mock 接口、未使用静态假数据）
- 结果：**PASS 36/36**；16 张截图；2 个真实下载文件；0 控制台错误；0 业务网络请求错误
- 证据：`docs/evidence/v11-a3-1/browser-a3-1.json`、`docs/evidence/v11-a3-1/ui-fixtures.json`、`screenshots/`、`ui-downloads/`

## 1. 浏览器验收夹具

由 `prepare-v11-a3-1-ui-fixture.js` 每次执行前通过真实后端 API 创建独立考试与答卷（仅保存 ID/元信息，证据中无密码/JWT）：

- 考试：`examId=834`，标题“A3-1 UI真实阅卷验收考试 678923”，试卷 `paperId=688`，所属课程“Vue 与微信小程序开发”
- 七题型与分值：SINGLE #899（10）、MULTIPLE #900（10）、JUDGE #901（5）、FILL #902（10）、SHORT #903（15）、MEDIA #904（15）、CODE #905（20）；总分 85，人工题 3 道共 50 分，客观题部分 35 分
- 三名学生答卷：
  - `#803` 学生1：初始 `PENDING_MANUAL / NOT_READY`（待阅卷）
  - `#804` 学生2：初始 `COMPLETED / READY`，总分 72（待发布）
  - `#805` 隔离克隆学生3：初始 `GRADING / NOT_READY`，总分 44（阅卷中）
- MEDIA 附件为脚本生成并上传的有效 320×180 PNG（真实文件对象）；CODE 原文含 `<script>window.__a3xssExecuted = true</script>` 作为安全转义测试串
- 初始概览（`ui-fixtures.json`）：`submittedCount=3`、`pendingManualCount=1`、`gradingCount=1`、`completedCount=1`、`readyToReleaseCount=1`、`publishedCount=0`、`unreleasedCount=3`

## 2. 验收检查项（36/36 PASS）

### 2.1 登录与工作台（4 项）

1. 在真实登录页输入教师账号登录成功并持久化会话
2. `/grading` 工作台真实展示目标考试行及待阅卷/阅卷中/已完成/待发布/已发布计数
3. 工作台关键字筛选可命中，并可通过“重置筛选”清空
4. 点击“去阅卷”进入 `/grading/exams/834/records?gradingStatus=PENDING_MANUAL`，列表仅显示待阅卷学生（学生1）

### 2.2 逐题阅卷基础、自动题与 SHORT（5 项）

5. 逐题阅卷页初次加载真实七题型导航、初始状态与未完成分数遮蔽（自动 35 / 人工 `—` / 总分 `—` / 进度 0/3）
6. 自动阅卷题型（SINGLE / MULTIPLE / JUDGE / FILL）只读展示学生答案与正确答案，不出现人工评分表单
7. SHORT 展示题目 rubric、参考答案与原始答案
8. 评分区前端校验拦截超满分（输入 99），展示可读错误并保留输入 99
9. SHORT 保存 12.5 分成功：后端返回 `GRADING`，进度 1/3，总分仍遮蔽

### 2.3 MEDIA 多媒体题（3 项）

10. 展示作答说明/rubric/学生文字说明；授权附件以 Blob 图片真实加载，`naturalWidth=320, naturalHeight=180`
11. 点击“下载图片”触发真实浏览器下载并得到非空 PNG（18,526 bytes）
12. MEDIA 保存 13.5 分成功：进度 2/3，仍为 `GRADING` 且总分遮蔽

### 2.4 CODE 编程题（3 项）

13. CODE 仅以 `<pre><code>` 只读文本展示原文：`<script>` 在 DOM 中为转义文本 `&lt;script&gt;` 且未执行；语言显示“Java（JAVA）”；rubric 与输入输出示例齐全
14. 点击“复制代码”反馈“代码已复制”，剪贴板读取内容与原文一致（Windows 剪贴板 CRLF 归一化为 LF 后 143 字符一致）
15. CODE 保存 18.5 分后后端返回 `COMPLETED / READY`：总分 79.5（自动 35 + 人工 44.5），进度 3/3，显示待发布提示

### 2.5 单份发布与发布后锁定（5 项）

16. 返回答卷列表后，学生1 行显示“待发布”且可“发布成绩”
17. 单份发布确认弹窗展示学生姓名、最终成绩 79.5、发布后可见性与评分锁定说明
18. 确认发布成功：行状态变“已发布”、总分 79.5；数据库 `COMPLETED | PUBLISHED | 79.50` 且写入发布人
19. 已发布详情页显示已发布徽标、锁定横幅，得分/评语输入与保存按钮全部禁用，总分只读 79.5
20. 1366×768 已发布逐题阅卷页无水平溢出

### 2.6 批量发布与发布中心（3 项）

21. `/grading/exams/834/publish` 勾选 READY 学生2执行“批量发布选中”：结果表展示“王同学（记录 #804） 发布成功（服务端状态：PUBLISHED）”；数据库学生2 变为已发布 72.00
22. 整场批量发布（“发布本场全部 READY”）：结果弹窗显示提交记录数=3、本次发布=0、此前已发布=2、跳过（未就绪）=1，并列出学生1/2 已发布、学生3 跳过
23. 1024×768 整场批量发布结果弹窗无水平溢出

### 2.7 成绩管理联动（6 项）

24. `/grades?examId=834` 真实展示 3 条：学生1 79.5、学生2 72 为已发布；学生3 总分 `—`、阅卷中、未就绪；筛选与导出控件齐全
25. 统计面板展示“不区分发布状态/过程分；未发布成绩在成绩列表中仍保持空值”口径说明；ECharts 真实渲染 2 个非空 canvas
26. 点击“导出 CSV”触发真实浏览器下载，文件含表头与 3 名学生记录（4 行、479 bytes）
27. 成绩详情弹窗展示已发布只读提示、最终总分 79.5（人工 44.5 / 自动 35）与七题型逐题明细
28. 成绩详情展开 CODE 原文（转义且未执行）、MEDIA 附件名 `A3-1-UI-A3-1待阅卷学生-附件.png`、人工评语，判定列显示“已评分/待评分”语义
29. 刷新成绩管理页后仍从真实接口恢复发布结果 79.5/72 与未就绪遮蔽

### 2.8 响应式、控制台与数据库终态（7 项）

30. 1366×768 学生答卷管理页展示 3 条记录且无水平溢出
31. 1024×768 人工阅卷工作台无水平溢出
32. 390×844 人工阅卷工作台无水平溢出且渲染汇总卡片与考试行
33. 390×844 逐题阅卷页无水平溢出并可切换七题型与评分区
34. 390×844 成绩管理与统计面板无水平溢出
35. 全程控制台 `consoleErrors=[]`、业务网络 `requestErrors=[]`（无未捕获异常、console.error、业务 4xx/5xx 或资源加载失败）
36. 最终数据库核对：学生1/学生2 已发布（79.50 / 72.00），学生3 保持 `GRADING / NOT_READY / 44.00` 未被误发布

## 3. 截图证据（16 张）

目录：`docs/evidence/v11-a3-1/screenshots/`

| 文件名 | 视口 | 内容 | 尺寸/溢出 |
|---|---|---|---|
| `01-1440-workbench.png` | 1440×900 | 人工阅卷工作台（汇总卡片、筛选、考试行） | 全页高 1501，scrollWidth=1440 |
| `02-1440-detail-short.png` | 1440×900 | 逐题阅卷-简答题与评分区 | 全页高 1113，scrollWidth=1440 |
| `03-1440-detail-media.png` | 1440×900 | 逐题阅卷-多媒体题与授权附件 | 全页高 1540，scrollWidth=1440 |
| `04-1440-detail-code.png` | 1440×900 | 逐题阅卷-编程题只读代码与语言/rubric | 全页高 1224，scrollWidth=1440 |
| `05-1440-detail-ready.png` | 1440×900 | 三道人工题完成后 READY 状态（79.5、3/3） | 全页高 1301，scrollWidth=1425 |
| `06-1440-single-release-dialog.png` | 1440×900 | 单份发布确认弹窗 | 视口截图，scrollWidth=1440 |
| `07-1366-detail-published-lock.png` | 1366×768 | 已发布详情锁定横幅/禁用控件 | 全页高 1215，scrollWidth=1366 |
| `08-1440-batch-selected-result.png` | 1440×900 | 勾选批量发布逐项结果表 | 视口截图，scrollWidth=1440 |
| `09-1024-publish-all-result.png` | 1024×768 | 整场批量发布结果弹窗 | scrollWidth=1009 |
| `10-1440-grades.png` | 1440×900 | 成绩管理（统计图 + 3 条记录） | 全页高 1950，scrollWidth=1440 |
| `11-1440-grades-detail.png` | 1440×900 | 成绩详情弹窗（七题型明细） | 视口截图，scrollWidth=1440 |
| `12-1366-records.png` | 1366×768 | 学生答卷管理（3 条记录） | scrollWidth=1351 |
| `13-1024-workbench.png` | 1024×768 | 人工阅卷工作台平板视口 | scrollWidth=1009 |
| `14-390-workbench.png` | 390×844 | 人工阅卷工作台窄屏 | scrollWidth=390 |
| `15-390-detail.png` | 390×844 | 逐题阅卷窄屏（导航/题目/评分区） | scrollWidth=390 |
| `16-390-grades.png` | 390×844 | 成绩管理与统计窄屏 | scrollWidth=390 |

## 4. 真实下载与剪贴板

`docs/evidence/v11-a3-1/ui-downloads/`：

- MEDIA 附件图片：`A3-1-UI-A3-1待阅卷学生-附件.png`，18,526 bytes
- 成绩 CSV：`考试成绩_A3-1 UI真实阅卷验收考试 678923_20261217_021154.csv`，479 bytes，4 行

剪贴板（`browser-a3-1.json.clipboardChecks`）：`feedback="代码已复制"`、`clipboardReadMatches=true`、`clipboardReadLength=148`、`crlfNormalizedLength=143`。

## 5. 结论与边界

- 真实 Chrome 浏览器中完成教师登录 → 阅卷工作台 → 答卷列表 → SHORT/MEDIA/CODE 逐题阅卷 → MEDIA 授权附件预览/下载 → CODE 安全转义/复制 → 单份发布 → 勾选批量 → 整场批量 → 发布后锁定 → 成绩列表/统计/详情/CSV → 刷新的完整真实流程
- 所有数据来自 8080 后端与 MySQL；浏览器脚本未拦截篡改业务响应
- 未覆盖范围：物理移动设备/微信小程序端（不在 A3-1 范围；学生端隔离由真实 HTTP 验收覆盖）；未做真实弱网与多浏览器兼容矩阵（H2 非阻断）
- 失败截图与临时浏览器 profile 已清理，最终证据仅保留成功轮次 16 张截图与 2 个下载文件