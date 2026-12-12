# Day 3-C 教师成绩 CSV 导出实施报告

- 项目：考易通 EasyExam
- 日期：2026-12-12
- 基线：Day 3-B（代码/证据 `057def6`，文档/进度 `59aa744`）
- 代码、测试与证据提交：`6b525e3`
- 状态：**PASS（D3-C 功能验收 43/43；Day 2 回归 29/30，见第 7 节）**

## 1. 范围与约束

本阶段只实现教师端成绩 CSV 导出，不进入 D3-D，不修改数据库结构、自动阅卷和学生考试核心流程。

明确未做：

- 未引入 Apache POI、EasyExcel 或任何新的 Excel/CSV 依赖。
- 未修改 `sys_user`、`exam`、`exam_record`、`answer_record` 等表结构。
- 未修改学生开始考试、保存答案、提交、超时交卷、成绩查询逻辑。
- 未修改 D3-A 成绩列表查询语义，未修改 D3-B 统计逻辑。
- 未导出标准答案、解析、题干、选项、学生逐题作答或任何账号敏感信息。
- 未实现 D3-D 学生历史答题详情。

## 2. 交付物

| 类型 | 文件 | 说明 |
|---|---|---|
| 后端接口 | `easyexam-server/src/main/java/com/easyexam/grade/controller/GradeController.java` | 新增 `GET /api/exams/{examId}/records/export` |
| 导出编排 | `easyexam-server/src/main/java/com/easyexam/grade/service/GradeCsvExportService.java` | 归属校验、批次读取、响应头、快照总分 |
| CSV 写出 | `easyexam-server/src/main/java/com/easyexam/grade/service/GradeCsvWriter.java` | BOM、表头、RFC 4180、公式防护、文件名 |
| 查询复用 | `easyexam-server/src/main/java/com/easyexam/grade/service/GradeService.java` | 抽取 `buildRecordQuery`，包内可见复用 |
| 单元测试 | `easyexam-server/src/test/java/com/easyexam/grade/service/GradeCsvWriterTest.java` | 4 项写出器测试 |
| 前端 API | `easyexam-web/src/api/grades.js` | `exportExamRecords`，`responseType: 'blob'` |
| Axios 封装 | `easyexam-web/src/api/http.js` | Blob 原始响应与错误体解析 |
| 页面交互 | `easyexam-web/src/views/GradesView.vue` | “导出 CSV”按钮、真实下载、成功/失败提示 |
| HTTP 验收 | `scripts/verify-day3c.ps1` | 43 项自动化断言 |
| UI 验收 | `scripts/capture-day3c.js` | 真实浏览器下载与 3 张截图 |
| 接口契约 | `docs/API_CONTRACT.md` 第 14 节 | 导出接口参数、响应头、字段与错误 |

## 3. 后端实现

### 3.1 接口

`GET /api/exams/{examId}/records/export`

查询参数与成绩列表完全一致：

- `keyword`：学生姓名/用户名模糊匹配，最多 50 字。
- `status`：`IN_PROGRESS` / `SUBMITTED` / `TIMEOUT_SUBMITTED`。
- `minScore` / `maxScore`：总分区间，不得为负，且 `minScore <= maxScore`。
- `sortBy`：`score` / `startTime` / `submitTime`，默认 `submitTime`。
- `order`：`asc` / `desc`，默认 `desc`。

不接收 `page`、`size`。导出始终覆盖当前筛选/排序下的全部匹配记录，不受页面分页影响。

权限链路：

1. Spring Security 要求 JWT 且角色为 `TEACHER`；未登录 401，学生 403。
2. `GradeService.requireOwnedExam(examId)` 校验 `exam.publisher_id == SecurityUtils.currentUserId()`。
3. 考试不存在或属于其他教师统一返回 404“考试不存在”，避免通过修改 `examId` 探测他人考试。

### 3.2 导出编排

`GradeCsvExportService.export(...)`：

1. 先做归属校验，再构造查询，避免未授权请求触发出数据读取。
2. 复用 `GradeService.buildRecordQuery(...)`，与成绩列表共用姓名、状态、分数、排序参数校验。
3. 设置响应头：
   - `Content-Type: text/csv;charset=UTF-8`
   - `Content-Disposition: attachment; filename="exam-scores-yyyyMMdd.csv"; filename*=UTF-8''...`
   - `X-Content-Type-Options: nosniff`
4. 写入 UTF-8 BOM 和固定表头。
5. 按 `BATCH_SIZE = 500` 分页读取：
   - `new Page<>(current, 500, false)`，关闭 count 查询。
   - 每批通过 `loadStudents` 批量加载学生姓名，避免逐行查用户。
   - `toView` 只读取考试记录已有汇总字段，不读取 `answer_record`，避免导出触发逐题查询。
   - 不在内存中一次性加载全部考试记录 Entity。
6. 试卷总分优先取 `exam_record.paper_snapshot` 的题目分值之和；为空或合计为 0 时回退 `exam.paper_snapshot`；按快照字符串缓存，避免每条记录重复解析。
7. 姓名筛选无匹配时，`buildRecordQuery` 返回 `null`，接口仍返回 BOM + 表头，不返回 500。
8. 不重新阅卷，不修改任何成绩或考试记录。

### 3.3 CSV 写出器

`GradeCsvWriter` 是纯写出器，不依赖 Spring 或数据库：

- `open()` 先写 `\uFEFF`，保证 Excel 正确识别 UTF-8 中文。
- `writeHeader()` 写固定 10 列表头。
- `writeRecord()` 写单行，行尾固定 CRLF。
- 文本字段含逗号、双引号、CR、LF 时按 RFC 4180 加双引号，内部双引号双写。
- 文本字段首字符为 `=`、`+`、`-`、`@`、`\t`、`\r` 时前置单引号，防止 CSV/Excel 公式注入。
- 分数、试卷总分、题数等可信数值不加公式前缀；`BigDecimal` 使用 `stripTrailingZeros().toPlainString()`，避免科学计数法。
- `IN_PROGRESS` 的学生成绩强制空字符串，不伪造成 0。
- 状态映射：`SUBMITTED` → 已交卷，`TIMEOUT_SUBMITTED` → 超时交卷，`IN_PROGRESS` → 进行中。
- 文件名格式：`考试成绩_<清理后的考试名>_yyyyMMdd_HHmmss.csv`。
- 文件名清理：替换 `<>:"/\|?*` 与控制字符，压缩空白，去掉尾部点和空格，空标题回退“未命名考试”，最长 60 字符。
- `Content-Disposition` 同时给出 ASCII fallback 和 RFC 5987 的 `filename*=UTF-8''...`，兼容不同浏览器。

### 3.4 GradeService 重构

从 `list()` 中抽取 `buildRecordQuery(...)`，统一：

- 状态、排序参数归一化；
- 负分、区间倒置、关键字长度校验；
- 姓名匹配为空时返回 `null`；
- 分数区间与排序条件。

`requireOwnedExam`、`loadStudents`、`parseSnapshot`、`toView` 改为包内可见，仅供同包导出服务复用。列表接口的返回结构、分页和业务语义未改变，D3-A 回归 46/46 通过。

## 4. 前端实现

- `grades.js` 新增 `exportExamRecords(examId, params)`：`responseType: 'blob'`、超时 60 秒。
- `http.js`：
  - 响应拦截器在 `responseType === 'blob'` 时返回完整 Axios response，保留 `headers`。
  - 错误拦截器改为 async；若错误体是 Blob，读取文本并尝试解析后端 JSON `message`，避免把 Blob 直接展示成 `[object Blob]`。
  - 401 清理 token、跳转登录的既有逻辑保持不变。
- `GradesView.vue`：
  - 抽出 `buildListParams(includePage)`，列表和导出共用筛选/排序；导出时去掉 `page`/`size`。
  - 新增“导出 CSV”按钮，`type="success" plain`，`:loading="exporting"`，未选择考试时禁用。
  - 从 `Content-Disposition` 优先解析 `filename*=UTF-8''`，回退 `filename`；解析失败使用当前考试名 + 时间的兜底文件名。
  - 通过 object URL + 临时 `<a>` 触发真实浏览器下载，下载后释放 URL。
  - 成功提示“成绩 CSV 已开始下载”；失败提示“成绩导出失败，请稍后重试”；`finally` 恢复按钮状态。
  - 导出不改变当前列表分页、筛选、排序或统计。

## 5. 数据与安全边界

- 数据库零变更；无新表、无新字段、无迁移脚本。
- CSV 只含 10 个固定汇总字段，不含答案、解析、题干、选项、逐题作答、密码、JWT、手机号等。
- 所有学生数据读取均先经过考试归属校验；其他教师无法通过修改 `examId` 导出。
- 导出不调用阅卷逻辑，不修改 `exam_record` / `answer_record`。
- 文本字段做 RFC 4180 转义和公式前缀防护。
- 文件名做 Windows 非法字符清理和 UTF-8 percent-encoding。

## 6. 验证结果

| 项目 | 命令/方式 | 结果 |
|---|---|---|
| 后端编译 | `mvn -q -DskipTests compile` | PASS |
| 后端单测 | `mvn -q test` | PASS，36/36（D3-B 32 + 新增 4） |
| 前端构建 | `npm run build` | PASS，仅有 chunk 体积警告 |
| D3-C HTTP/文件验收 | `scripts/verify-day3c.ps1` | PASS，43/43 |
| D3-C UI/真实下载 | `scripts/capture-day3c.js` | PASS，21 项断言全 true |
| D3-A 回归 | `scripts/verify-day3a.ps1` | PASS，46/46 |
| D3-B 回归 | `scripts/verify-day3b.ps1` | PASS，57/57 |
| Day 2 回归 | `scripts/verify-day2f-r2.ps1` | **29/30，连续两次**，见第 7 节 |

证据：

- `docs/evidence/day3c-http.json`（43/43 明细）
- `docs/evidence/day3c-export.csv`（12 行真实导出，含 BOM、中文、逗号/引号姓名、公式前缀）
- `docs/evidence/day3c-ui.json`（21 项 UI/下载断言）
- `docs/evidence/day3c-ui-download.csv`（浏览器真实下载固定副本，243 bytes）
- `docs/evidence/day3c-export-page.png`
- `docs/evidence/day3c-export-filtered.png`
- `docs/evidence/day3c-export-error.png`
- `docs/evidence/day3c-day3a-regression.json`
- `docs/evidence/day3c-day3b-regression.json`
- `docs/evidence/day3c-day2-regression.json`、`...-run1.json`、`...-run2.json`

## 7. 已知风险与未覆盖项

1. **Day 2 重复交卷时间断言 29/30（既有问题，不是 D3-C 引入）**
   - 两次运行均为 29/30，失败项固定为“重复交卷幂等（成绩与交卷时间不变）”。
   - `score` 均为 45，未重复阅卷；`submit_time` 比首次响应展示时间大 1 秒。
   - 数据库证据：`exam_record` 66/67 的 `submit_time` 分别为 17:01:37、17:01:54，`updated_at` 分别为 17:01:36、17:01:53。
   - 根因是首次交卷时 `LocalDateTime.now(clock)` 含纳秒，响应序列化截断到秒，而 MySQL `DATETIME(0)` 落库四舍五入到下一秒；重复提交走 `isSubmitted` 分支直接返回，分数未变化。
   - 按 D3-C 任务边界未修改学生核心流程，因此本轮不把它报成 30/30。
2. **公式防护口径**：只检查文本首字符是否为危险前缀，符合任务书“以危险字符开头”的要求；带前导空格再跟 `=` 的变体未单独覆盖。
3. **大数据量**：代码使用 500 条分批和关闭 count，但没有构造 500+ 条真实数据做压力测试；本轮验收数据为 12 条。
4. **错误响应**：流式响应一旦已提交，后续数据库异常无法再改成 JSON 错误体；当前接口先做归属与参数校验，再写响应头，降低该风险。
5. **测试数据与回归数据**：D3-C 测试考试 36/37 和临时账号已清理；D3-A/D3-B/Day 2 回归脚本自身创建的考试仍保留，数据库总量因此高于 D3-B 报告，详见运行验收报告。

## 8. Git

- 代码、测试、脚本、证据：`6b525e3`（`feat(day3c): export teacher exam grades as csv`）
- 文档与进度：本文件所在收尾提交（`git log` 最新一条）。
- D3-C 完成后停止，不进入 D3-D。
