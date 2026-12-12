# Day 3-C 安全与验收测试报告

- 项目：考易通 EasyExam
- 日期：2026-12-12
- 接口：`GET /api/exams/{examId}/records/export`
- 代码/证据提交：`6b525e3`
- 结论：**D3-C 安全与功能验收 43/43 PASS；UI/真实下载 21/21 PASS；Day 2 回归 29/30（既有时间精度问题）**

## 1. 测试环境

| 项目 | 值 |
|---|---|
| 操作系统 | Windows |
| 后端 | Spring Boot 3.5.16，JDK 21.0.13.1，编译 release 17，`http://127.0.0.1:8080` |
| 前端 | Vue 3 + Vite，`http://127.0.0.1:5173` |
| 数据库 | MySQL 8.0.39，`easyexam` |
| 浏览器 | Chrome（真实下载与截图） |
| 后端单测 | Maven Surefire |
| 测试脚本 | `scripts/verify-day3c.ps1`、`scripts/capture-day3c.js` |

测试账号只使用演示账号 `teacher01`、`student01`、`student02` 与临时学生；密码放在 `scripts/.env.local`，不写入本报告、代码或公开仓库。

## 2. 测试数据

- 主验收考试：`exam=36`，标题 `DAY3-C 导出验收,"特殊"考试 165942`，12 条考试记录。
  - 正常交卷 2 条（student01 100 分、student02 60 分）。
  - 超时交卷 1 条（赵 同学 70 分）。
  - 进行中 1 条（钱同学，成绩为空）。
  - 其余为筛选/排序/特殊姓名数据。
- 空考试：`exam=37`，无考试记录。
- 特殊姓名：`王,同学`、`李"同学`、`=SUM(1,1)同学`、`导出甲/乙/丙/丁`、`孙同学`、`王同学`。
- 临时用户前缀：`d3c165942`。
- 清理：`exam=36,37`、对应 `exam_record`/`answer_record`、临时用户已删除。
- UI 使用 D3-B 的 `exam=25`（李同学 100、王同学 60），未修改其数据。

## 3. HTTP/文件验收：43/43

完整逐项结果见 `docs/evidence/day3c-http.json`，以下为覆盖范围。

### 3.1 登录与业务数据

| 检查 | 结果 |
|---|---|
| 教师/学生账号取得 JWT | PASS |
| 创建并发布主考试与空考试 | PASS |
| student01 真实交卷得 100 | PASS |
| student02 真实交卷得 60 | PASS |
| 数据库 12 条记录、1 进行中、1 超时 | PASS |

### 3.2 响应与文件格式

| 检查 | 实际 |
|---|---|
| HTTP 状态 | 200 |
| Content-Type | `text/csv; charset=UTF-8` |
| BOM | `239,187,191` |
| 数据行 | 12 行（大于默认单页 10 行） |
| 表头顺序 | 10 列完全匹配 |
| 中文文件名 | `考试成绩_DAY3-C 导出验收,_特殊_考试 165942_20261212_165943.csv` |
| 文件名非法字符 | 无 `<>:"/\|?*` |
| CRLF | 14 个 CRLF 段（表头 + 12 数据 + 结束） |
| 答案/解析/逐题字段扫描 | 0 命中 |

### 3.3 数据正确性

| 检查 | 实际 |
|---|---|
| student01 | 100 / 已交卷 |
| student02 | 60 / 已交卷 |
| 超时学生 | 70 / 超时交卷 |
| 进行中学生 | 成绩空 / 进行中 |
| 试卷总分 | 100 |
| 公式注入姓名 | `'=SUM(1,1)同学` |
| 逗号姓名 | `王,同学` 正确回读 |
| 引号姓名 | `李"同学` 正确回读 |
| 考试名特殊字符 | `DAY3-C 导出验收,"特殊"考试 165942` 正确回读 |

### 3.4 筛选、排序与导出范围

| 检查 | 结果 |
|---|---|
| `score desc` 导出行顺序与成绩列表完全一致 | PASS（李同学、导出甲、李"同学、导出乙、王,同学、导出丙、赵 同学、导出丁、孙同学、王同学、=SUM(1,1)同学、钱同学） |
| 姓名筛选 `导出甲` | 200，1 行，命中导出甲 |
| 状态筛选超时 | 200，1 行，命中赵 同学 |
| 分数区间 80–100 | 200，5 行 |
| 导出不受分页限制 | 12 行 > 默认 10 行 |
| 导出参数不接收 page/size | 接口契约中无这两个参数 |

### 3.5 空结果

| 检查 | 结果 |
|---|---|
| 空考试 HTTP | 200 |
| 数据行 | 0 |
| BOM 与表头 | 仍存在，文件 134 bytes |

### 3.6 权限

| 场景 | 期望 | 实际 |
|---|---|---|
| 未登录 | 401 | 401 |
| 学生角色 | 403 | 403 |
| 其他教师访问 | 404 | 404 |
| 不存在的考试 | 404 | 404 |
| 修改 `examId` 越权 | 404，不泄露考试是否存在 | 404 |

### 3.7 参数校验

| 场景 | 期望 | 实际 |
|---|---|---|
| `minScore=-1` | 400 | 400 |
| `sortBy=unknown` | 400 | 400 |

### 3.8 清理

| 检查 | 结果 |
|---|---|
| 测试考试 36/37、记录、临时账号删除 | PASS |
| 后续数据库查询 `d3c%` 用户 | 0 |
| 后续数据库查询 `DAY3-C%` 考试 | 0 |

## 4. UI 与真实浏览器下载：21/21

完整结果见 `docs/evidence/day3c-ui.json`。

| 分组 | 检查 | 结果 |
|---|---|---|
| 初始页 | 页面加载、导出按钮可见、考试 25 已选、李同学/王同学列表、无错误 | 6/6 |
| 筛选 | 共 1 条、仅李同学、导出按钮仍可见 | 3/3 |
| 下载 | 文件已下载、UTF-8 BOM、表头正确、1 数据行、姓名/分数正确、中文文件名、无标准答案 | 8/8 |
| 成功提示 | “成绩 CSV 已开始下载” | 1/1 |
| 错误 | 阻断导出接口后显示“成绩导出失败，请稍后重试”、列表仍可见、按钮恢复 | 3/3 |

真实下载文件：

- 文件名：`考试成绩_DAY3-B 统计验收考试A 155315_20261212_170408.csv`
- 大小：243 bytes
- 内容：表头 + 1 行 `DAY3-B 统计验收考试A 155315,李同学,100,100,5,0,0,已交卷,...`
- 固定副本：`docs/evidence/day3c-ui-download.csv`

截图：

- `docs/evidence/day3c-export-page.png`：正常成绩页 + 导出按钮。
- `docs/evidence/day3c-export-filtered.png`：筛选李同学 + 共 1 条。
- `docs/evidence/day3c-export-error.png`：阻断导出后的错误提示，列表仍展示。

## 5. 安全分析

### 5.1 越权与数据隔离

- 导出接口位于 `/api/exams/**`，Spring Security 要求 `TEACHER`。
- 服务层先执行 `requireOwnedExam`，只允许 `exam.publisher_id == 当前 JWT 用户`。
- 其他教师和不存在的考试统一 404，不能通过响应差异判断考试是否存在。
- 学生调用返回 403；未登录 401。
- 导出查询始终带 `exam_id = examId`，不存在跨考试读取。
- CSV 只含当前考试记录，不含其他学生私有数据以外的字段。

### 5.2 答案与敏感信息隔离

- `GradeCsvExportService` 只调用 `GradeService.toView` 读取 `exam_record` 汇总字段，不读取 `answer_record`。
- CSV 白名单固定 10 列，不包含 `correctAnswer`、`analysis`、`content`、`options`、`studentAnswer`、`paperSnapshot`。
- 验收脚本对 CSV 文本做答案/解析/逐题字段扫描，0 命中。
- 不导出密码、JWT、手机号、邮箱。
- 响应头不含 token 或数据库连接信息。

### 5.3 CSV/Excel 注入

- 考试名称、学生姓名等文本字段首字符为 `= + - @ \t \r` 时前置单引号。
- `=SUM(1,1)同学` 实际导出为 `'=SUM(1,1)同学`，测试 PASS。
- 分数、题数等数值字段不加前缀，保持可计算。
- 逗号、双引号、CR/LF 按 RFC 4180 加引号并双写引号。
- 文件名替换 Windows 非法字符，避免路径片段进入下载名。
- 当前只检查首字符；前导空格 + `=` 的变体未单独覆盖，已在实施报告记录。

### 5.4 SQL 与查询安全

- 查询使用 MyBatis-Plus `LambdaQueryWrapper`，姓名匹配通过参数绑定，不拼接原始 SQL。
- `keyword` 最长 50 字；`status`、`sortBy` 白名单归一化；分数非负且上下限有序。
- 本轮没有专门构造 SQL 注入 payload；安全性依据参数化查询和字段白名单，未把它虚报为注入测试 PASS。

### 5.5 数据一致性

- 导出为只读操作，不更新 `exam_record`、`answer_record` 或 `exam`。
- 不调用自动阅卷，不改变成绩。
- 试卷总分从快照计算，教师后续修改题库不影响已发布考试。
- 导出使用 `searchCount=false` 的分页读取，不一次性加载全部 Entity。

## 6. 回归

| 回归 | 结果 | 证据 |
|---|---|---|
| Day 3-A 教师成绩列表/详情 | 46/46 PASS | `docs/evidence/day3c-day3a-regression.json` |
| Day 3-B 统计接口/页面 | 57/57 PASS | `docs/evidence/day3c-day3b-regression.json` |
| Day 2 考试闭环 | **29/30，连续两次** | `day3c-day2-regression-run1.json`、`run2.json`、`day3c-day2-regression.json` |

Day 2 失败项固定为“重复交卷幂等（成绩与交卷时间不变）”：

- run1：`score=45 first=2026-12-12 17:01:36 second=2026-12-12 17:01:37`
- run2：`score=45 first=2026-12-12 17:01:53 second=2026-12-12 17:01:54`
- 数据库：记录 66 `submit_time=17:01:37, updated_at=17:01:36`；记录 67 `submit_time=17:01:54, updated_at=17:01:53`。
- 分数均为 45，未重复阅卷；重复提交走 `isSubmitted` 分支直接返回已有结果。
- 根因：首次交卷 `LocalDateTime.now(clock)` 含纳秒，JSON 响应按秒截断；MySQL `DATETIME(0)` 落库四舍五入到下一秒。不是 D3-C 引入，也不是成绩重复计算。
- 按 D3-C 边界未修改学生核心流程，因此如实记录 29/30，不写成 30/30。

## 7. 残余风险

1. Day 2 重复交卷时间断言仍为 29/30，需要后续单独决定是否统一时间精度（例如交卷前截断到秒或数据库列改 `DATETIME(3)`）。
2. 公式注入只覆盖首字符危险前缀；带前导空格的变体未专门覆盖。
3. 未做 500+ 条真实数据压力测试；分批逻辑已实现，但本轮验收数据为 12 条。
4. 流式响应在已提交后发生数据库异常时无法改写成 JSON 错误体；当前先校验再写响应头降低概率。
5. 错误页截图中顶部 toast 与导航存在视觉层叠，功能断言通过，属于展示层小问题。

## 8. 证据索引

- `docs/evidence/day3c-http.json`
- `docs/evidence/day3c-export.csv`
- `docs/evidence/day3c-ui.json`
- `docs/evidence/day3c-ui-download.csv`
- `docs/evidence/day3c-export-page.png`
- `docs/evidence/day3c-export-filtered.png`
- `docs/evidence/day3c-export-error.png`
- `docs/evidence/day3c-day3a-regression.json`
- `docs/evidence/day3c-day3b-regression.json`
- `docs/evidence/day3c-day2-regression-run1.json`
- `docs/evidence/day3c-day2-regression-run2.json`
- `docs/evidence/day3c-day2-regression.json`
